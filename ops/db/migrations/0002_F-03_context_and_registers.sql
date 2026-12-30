-- Migration set 2, part 1: schemas, time source, signed request context, export register, change capture.
-- The runner opens one transaction per file, sets the role aidar_ddl and runs the deployment check at the end.

-- No function is ever executable by PUBLIC, whichever owner creates it.
alter default privileges revoke execute on functions from public;
set local role aidar_ctx;
alter default privileges revoke execute on functions from public;
set local role aidar_census;
alter default privileges revoke execute on functions from public;
set local role aidar_ddl;

create schema ops;
create schema access;
create schema source;
create schema life;
create schema health;
create schema family;
create schema knowledge;
create schema report;
create schema api;

grant usage on schema access, source, life, health, family, knowledge, report, ops to aidar_app, aidar_export, aidar_census;
grant usage on schema api to aidar_app;
grant usage on schema access, ops to aidar_ctx, aidar_migrator;

-- Time source (section 03). A test database replaces the body. The release check compares it with this one.
create function ops.clock_now() returns timestamptz
language sql volatile set search_path = pg_catalog, ops, pg_temp
as $$ select clock_timestamp() $$;
grant execute on function ops.clock_now() to aidar_ctx, aidar_app, aidar_export, aidar_census;

create table ops.schema_migration (
  name       text primary key,
  checksum   text not null check (checksum ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz not null default ops.clock_now(),
  applied_by name not null default session_user
);
grant select on ops.schema_migration to aidar_migrator;

------------------------------------------------------------------------------------------------------------------------
-- Request context (section 05)
------------------------------------------------------------------------------------------------------------------------

create table access.signing_key (
  key_id     smallint primary key,
  secret     bytea not null check (octet_length(secret) = 32),
  created_at timestamptz not null default ops.clock_now(),
  retired_at timestamptz
);
alter table access.signing_key enable row level security;
alter table access.signing_key force row level security;
create policy ddl_all on access.signing_key to aidar_ddl using (true) with check (true);
create policy ctx_read on access.signing_key for select to aidar_ctx using (true);
grant select on access.signing_key to aidar_ctx;
insert into access.signing_key (key_id, secret) values (1, ext.gen_random_bytes(32));

grant create on schema access, ops to aidar_ctx;
set local role aidar_ctx;

-- The signature is compared before any value of the payload is used, so a forged payload is never interpreted.
create function access.ctx() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  payload text := current_setting('aidar.ctx', true);
  sig     text := current_setting('aidar.sig', true);
  kid     text;
  c       jsonb;
  k       bytea;
begin
  if coalesce(payload, '') = '' or coalesce(sig, '') = '' then return null; end if;
  begin
    kid := payload::jsonb ->> 'kid';
  exception when others then
    return null;
  end;
  if kid is null or kid !~ '^[0-9]{1,4}$' then return null; end if;
  select s.secret into k from access.signing_key s where s.key_id = kid::smallint;
  if k is null
     or sig is distinct from encode(ext.hmac(convert_to(payload, 'utf8'), k, 'sha256'), 'hex')
  then return null; end if;
  c := payload::jsonb;
  if (c ->> 'pid')::int is distinct from pg_backend_pid()
     or (c ->> 'xts')::bigint is distinct from (extract(epoch from transaction_timestamp()) * 1000000)::bigint
     or coalesce((c ->> 'expires')::timestamptz <= ops.clock_now(), false)
  then return null; end if;
  return c;
end $$;

grant execute on function access.ctx() to aidar_ddl, aidar_app, aidar_export, aidar_census, aidar_migrator;

set local role aidar_ddl;

create function access.ctx_tenant() returns uuid language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select (access.ctx() ->> 'tenant')::uuid $$;
create function access.ctx_kind() returns text language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select access.ctx() ->> 'kind' $$;
create function access.ctx_actor() returns uuid language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select (access.ctx() ->> 'actor')::uuid $$;
create function access.ctx_principal() returns uuid language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select (access.ctx() ->> 'principal')::uuid $$;
create function access.ctx_epoch() returns bigint language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select (access.ctx() ->> 'epoch')::bigint $$;
create function access.ctx_allows(p_purpose text) returns boolean language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(access.ctx() -> 'purposes' ? p_purpose, false) $$;
create function access.ctx_subjects(p_purpose text) returns uuid[] language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx() -> 'subjects' -> p_purpose))::uuid[], '{}') $$;
create function access.ctx_spaces() returns uuid[] language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx() -> 'spaces'))::uuid[], '{}') $$;

-- True when a stored scope {"purposes": [...], "subjects": {purpose: [...]}} asks for no more than the current context
-- holds. Work that is handed to a job can therefore never widen the authority of the request that creates it. A subject
-- that a write route added to the read list for one transaction (write_only) does not count as readable here.
create function access.ctx_covers(p_scope jsonb) returns boolean language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$
    select coalesce(
      jsonb_typeof(p_scope) = 'object'
      and not exists (select 1 from jsonb_object_keys(p_scope) k where k not in ('purposes', 'subjects'))
      and coalesce(p_scope -> 'purposes', '[]') <@ (c -> 'purposes')
      and not exists (
        select 1 from jsonb_each(coalesce(p_scope -> 'subjects', '{}')) s
        where not (s.value <@ coalesce(c -> 'subjects' -> s.key, '[]'))
          or s.key = 'health.read' and exists (
            select 1 from jsonb_array_elements_text(coalesce(c -> 'write_only', '[]')) w where s.value ? w)), false)
    from (select access.ctx() as c) x
  $$;

-- First call of every function in schema api, with the routes that it serves. The signed route decides, so a read function
-- never runs with the wider list of a write route, also when the Worker pairs the two statements wrongly.
create function access.require_route(variadic p_routes text[]) returns void language plpgsql stable
  set search_path = pg_catalog, access, pg_temp as $$
declare v_route text := access.ctx() ->> 'route';
begin
  if v_route is null then raise exception 'no request context' using errcode = 'AD001'; end if;
  if v_route <> all (p_routes) then raise exception 'route not served' using errcode = '42501'; end if;
end $$;

grant execute on function access.require_route(text[]) to aidar_app;
grant execute on function
  access.ctx_tenant(), access.ctx_kind(), access.ctx_actor(), access.ctx_principal(), access.ctx_epoch(),
  access.ctx_allows(text), access.ctx_subjects(text), access.ctx_spaces(), access.ctx_covers(jsonb)
  to aidar_ctx, aidar_app;
grant execute on function access.ctx_kind() to aidar_export, aidar_census, aidar_migrator;

------------------------------------------------------------------------------------------------------------------------
-- Change capture and the export register (section 14)
------------------------------------------------------------------------------------------------------------------------

create table ops.export_object (
  table_name          regclass primary key,
  treatment           text not null check (treatment in ('exported', 'rebuilt', 'excluded')),
  key_columns         text[] not null,
  excluded_columns    text[] not null default '{}',
  journaled           boolean not null default false,
  restricting_columns text[] not null default '{}',
  reason              text,
  check (treatment = 'exported' or reason is not null)
);
grant select on ops.export_object to aidar_census, aidar_export, aidar_migrator;

create table ops.tombstone (
  tombstone_id uuid primary key default gen_random_uuid(),
  table_name   text not null,
  row_key      jsonb not null,
  deleted_at   timestamptz not null default ops.clock_now(),
  row_xid      xid8 not null
);

create table ops.revocation_journal (
  entry_id     uuid primary key default gen_random_uuid(),
  tenant_id    uuid,                       -- null for an account, which belongs to no workspace
  object_kind  text not null,
  object_id    uuid not null,
  new_state    text not null,
  effective_at timestamptz not null default ops.clock_now(),
  recorded_at  timestamptz not null default ops.clock_now(),
  row_xid      xid8 not null
);

create function ops.stamp_row() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin new.row_xid := pg_current_xact_id(); return new; end $$;

set local role aidar_ctx;

create function ops.bury_row() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  insert into ops.tombstone (table_name, row_key)
  select tg_table_schema || '.' || tg_table_name, jsonb_object_agg(k, to_jsonb(old) -> k)
  from unnest(tg_argv) k;
  return old;
end $$;

create function ops.journal_revocation() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  insert into ops.revocation_journal (tenant_id, object_kind, object_id, new_state)
  values ((to_jsonb(new) ->> 'tenant_id')::uuid, tg_argv[0],
          (to_jsonb(new) ->> tg_argv[1])::uuid, tg_argv[2]);
  return new;
end $$;

grant execute on function ops.bury_row(), ops.journal_revocation() to aidar_ddl;

set local role aidar_ddl;

-- One call per new table, in the migration that creates it: row security, export policies, triggers, register row.
create function ops.register_table(
  p_table regclass, p_treatment text, p_excluded text[] default '{}', p_restricting text[] default '{}',
  p_journaled boolean default false, p_reason text default null) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_keys    text[];
  v_columns text;
begin
  select array_agg(a.attname::text order by k.i) into strict v_keys
  from pg_index i, unnest(i.indkey) with ordinality k(attnum, i), pg_attribute a
  where i.indrelid = p_table and i.indisprimary and a.attrelid = i.indrelid and a.attnum = k.attnum;

  if p_table not in ('ops.export_object'::regclass, 'ops.schema_migration'::regclass) then
    execute format('alter table %s enable row level security', p_table);
    execute format('alter table %s force row level security', p_table);
  end if;

  if p_treatment = 'exported' then
    select string_agg(quote_ident(attname), ', ' order by attnum) into v_columns
    from pg_attribute where attrelid = p_table and attnum > 0 and not attisdropped and attname <> all (p_excluded);
    execute format('grant select (%s) on %s to aidar_export', v_columns, p_table);
    -- The census counts rows and compares change stamps. It needs no other column.
    execute format('grant select (row_xid) on %s to aidar_census', p_table);
    execute format($p$create policy export_read on %s for select to aidar_export
      using ((select access.ctx_kind()) = 'export')$p$, p_table);
    -- Never using (true): a second function of this owner would then read every tenant.
    execute format($p$create policy census_read on %s for select to aidar_census
      using ((select access.ctx_kind()) = 'export' or session_user = 'aidar_migrator')$p$, p_table);
    execute format('create trigger stamp before insert or update on %s for each row execute function ops.stamp_row()', p_table);
    execute format('create trigger bury after delete on %s for each row execute function ops.bury_row(%s)', p_table,
                   (select string_agg(quote_literal(k), ', ' order by i) from unnest(v_keys) with ordinality u(k, i)));
  end if;

  insert into ops.export_object (table_name, treatment, key_columns, excluded_columns, journaled, restricting_columns, reason)
  values (p_table, p_treatment, v_keys, p_excluded, p_journaled, p_restricting, p_reason);
end $$;

-- The three standard policies of a class T root table: tenant, purpose of the namespace, health marker.
create function ops.add_root_policies(p_table regclass, p_namespace text, p_insert boolean, p_update boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_rule constant text := $r$tenant_id = (select access.ctx_tenant())
    and (select access.ctx_allows(%1$L))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects(%2$L))::uuid[]))$r$;
  v_read  text := format(c_rule, p_namespace || '.read', 'health.read');
  v_write text := format(c_rule, p_namespace || '.write', 'health.write');
begin
  execute format('create policy t_read on %s for select to aidar_app using (%s)', p_table, v_read);
  if p_insert then
    execute format('create policy t_insert on %s for insert to aidar_app with check (%s)', p_table, v_write);
  end if;
  if p_update then
    execute format('create policy t_update on %s for update to aidar_app using (%s) with check (%s)', p_table, v_write, v_write);
  end if;
end $$;

create policy ctx_insert on ops.tombstone for insert to aidar_ctx with check (true);
create policy ctx_insert on ops.revocation_journal for insert to aidar_ctx with check (true);
grant insert on ops.tombstone, ops.revocation_journal to aidar_ctx;

select ops.register_table('ops.export_object', 'excluded', p_reason => 'Rebuilt by the migrations');
select ops.register_table('ops.schema_migration', 'excluded', p_reason => 'Rebuilt by the migrations');
select ops.register_table('access.signing_key', 'excluded', p_reason => 'Never exported. A restore creates a new key.');
select ops.register_table('ops.tombstone', 'exported');
select ops.register_table('ops.revocation_journal', 'exported');

revoke create on schema access, ops from aidar_ctx;

-- The census: counts only, never a row. It runs with the rights of aidar_census, so the policy census_read decides.
grant create on schema ops to aidar_census;
set local role aidar_census;
create function ops.export_census(p_from xid8)
returns table (table_name text, row_count bigint, changed_count bigint)
language plpgsql stable security definer set search_path = pg_catalog, ops, pg_temp as $$
declare o record;
begin
  for o in select n.nspname, c.relname from ops.export_object eo
             join pg_class c on c.oid = eo.table_name join pg_namespace n on n.oid = c.relnamespace
           where eo.treatment = 'exported' order by 1, 2 loop
    -- The name is written as in ops.tombstone: schema.table, whatever the search path is.
    return query execute format(
      'select %L::text, count(*), count(*) filter (where row_xid >= $1) from %I.%I',
      o.nspname || '.' || o.relname, o.nspname, o.relname) using p_from;
  end loop;
end $$;
grant execute on function ops.export_census(xid8) to aidar_export, aidar_migrator;
set local role aidar_ddl;
revoke create on schema ops from aidar_census;
