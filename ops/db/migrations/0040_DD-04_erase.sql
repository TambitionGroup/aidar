-- Step DD-04: what a closure deletes, in which order, and by whom (Data Design 04, 06 "What a closure does" and 14).
-- 1. The register says for each table whether its rows go with a closure, or why they stay. A table that is added later
--    gets its entry, its rights and its policies with ops.register_table, so none can be forgotten.
-- 2. aidar_eraser deletes, and reads only keys and columns that name another row. It sees one workspace, and only in the
--    job of a closure. It owns access.erase_workspace and, from migration 0042 on, ops.expire_rows.
-- 3. The order comes from the foreign keys themselves, so a new key needs no list to be kept.

alter table ops.export_object add column erase text;
grant usage on schema access, source, life, health, family, knowledge, report, ops to aidar_eraser;
grant select (table_name, key_columns, erase) on ops.export_object to aidar_eraser;

-- The time of the closure. From then on nobody reads the workspace, and its rows are deleted in parts.
alter table access.closure_request add column closed_at timestamptz;
alter table access.closure_request no force row level security;
update access.closure_request set closed_at = cancel_until where state in ('running', 'done');
alter table access.closure_request force row level security;
alter table access.closure_request add check ((state in ('running', 'done')) = (closed_at is not null));
select ops.open_columns('access.closure_request', '{closed_at}');

-- A family space that goes with the closure carries the ID of the request.
alter table family.shared_space add column ended_with uuid;
select ops.open_columns('family.shared_space', '{ended_with}');
create index shared_space_ended_with on family.shared_space (ended_with) where ended_with is not null;

-- The workspace of a closure that runs in this transaction, and nothing in any other context.
create function access.erasing_tenant() returns uuid
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select (c ->> 'tenant')::uuid from access.ctx() c where c ->> 'kind' = 'job' and c ->> 'route' = 'job:closure'
$$;
create function access.erasing_request() returns uuid
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select r.request_id from access.closure_request r where r.tenant_id = access.erasing_tenant() and r.state = 'running'
$$;
create function access.erasing_spaces() returns setof uuid
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select s.space_id from family.shared_space s where s.ended_with = access.erasing_request()
$$;
set local role aidar_ctx;
grant execute on function access.ctx() to aidar_eraser;
set local role aidar_ddl;
grant execute on function access.ctx_principal(), access.erasing_tenant(), access.erasing_request(), access.erasing_spaces(),
  ops.clock_now() to aidar_eraser;

grant select (tenant_id, request_id, state, closed_at), update (state) on access.closure_request to aidar_eraser;
create policy erase_read on access.closure_request for select to aidar_eraser using (tenant_id = (select access.erasing_tenant()));
create policy erase_end on access.closure_request for update to aidar_eraser
  using (tenant_id = (select access.erasing_tenant()) and state = 'running')
  with check (tenant_id = (select access.erasing_tenant()) and state = 'done');

-- The columns that the eraser may read: the key, each column that names another row, and what a row of the same table, or of
-- a table that refers back, is named by.
create function ops.erase_columns(p_table regclass) returns text[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), '{}') from pg_attribute a
  where a.attrelid = p_table and a.attnum > 0 and (a.attname = 'ended_with' or a.attnum in (
    select unnest(i.indkey) from pg_index i where i.indrelid = p_table and i.indisprimary
    union select unnest(c.conkey) from pg_constraint c where c.conrelid = p_table and c.contype = 'f'
    union select unnest(c.confkey) from pg_constraint c where c.conrelid = p_table and c.confrelid = p_table and c.contype = 'f'
    union select unnest(b.confkey) from pg_constraint c join pg_constraint b on b.conrelid = c.confrelid and b.confrelid = p_table and b.contype = 'f'
      where c.conrelid = p_table and c.contype = 'f'))
$$;

-- Which rows of a table belong to the closure. A family table holds rows of a space, by whomever they were contributed.
create function ops.erase_scope(p_table regclass) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select case
    when p_table = 'family.shared_space'::regclass then 'ended_with = (select access.erasing_request())'
    when exists (select 1 from pg_attribute where attrelid = p_table and attname = 'tenant_id' and not attisdropped)
      then 'tenant_id = (select access.erasing_tenant())'
    when exists (select 1 from pg_attribute where attrelid = p_table and attname = 'space_id' and not attisdropped)
      then 'space_id in (select access.erasing_spaces())' end
$$;

-- Gives the eraser its rights on one table. After a new foreign key it is called again.
create function ops.open_to_closure(p_table regclass) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_scope text := ops.erase_scope(p_table);
begin
  if v_scope is null then
    raise exception '% belongs to no workspace and no space: say why its rows stay', p_table using errcode = '22023';
  end if;
  execute format('grant delete, select (%s) on %s to aidar_eraser',
    (select string_agg(quote_ident(c), ', ') from unnest(ops.erase_columns(p_table)) c), p_table);
  execute format('drop policy if exists erase_read on %s', p_table);
  execute format('drop policy if exists erase_delete on %s', p_table);
  execute format('create policy erase_read on %s for select to aidar_eraser using (%s)', p_table, v_scope);
  execute format('create policy erase_delete on %s for delete to aidar_eraser using (%s)', p_table, v_scope);
end $$;

-- Every table that exists: its entry, its rights and its policies.
update ops.export_object o set erase = coalesce((select s.why from (values
    ('access.account', 'The state and the dates of a closed account stay. No name stands in them.'),
    ('access.tenant', 'The state and the dates of a closed workspace stay. No content stands in them.'),
    ('access.closure_request', 'It shows that the closure was done, also after a restore.'),
    ('access.identity', 'access.begin_closure deletes the identities of the account.'),
    ('access.signing_key', 'It belongs to no workspace.'),
    ('access.service_credential', 'It belongs to no workspace.'),
    ('access.write_route', 'It belongs to no workspace.'),
    ('ops.schema_migration', 'It belongs to no workspace.'),
    ('ops.export_object', 'It belongs to no workspace.'),
    ('ops.usage_bucket', 'It counts requests and belongs to no workspace.'),
    ('ops.capability', 'It belongs to no workspace.'),
    ('ops.tombstone', 'It shows what was deleted, also after a restore. It holds identifiers and times.'),
    ('ops.revocation_journal', 'It shows what was revoked, also after a restore. It holds identifiers and times.')) s (name, why)
  where s.name::regclass = o.table_name), 'closure');
alter table ops.export_object alter column erase set not null, add check (char_length(erase) >= 15 or erase = 'closure');
select ops.open_to_closure(table_name) from ops.export_object where erase = 'closure';

-- From now on ops.register_table does it for each new table.
do $$
declare
  v_old text := pg_get_functiondef('ops.register_table'::regproc);
  v_new text;
begin
  v_new := replace(v_old, 'p_reason text DEFAULT NULL::text)', 'p_reason text DEFAULT NULL::text, p_erase text DEFAULT ''closure''::text)');
  v_new := replace(v_new, 'restricting_columns, reason)', 'restricting_columns, reason, erase)');
  v_new := replace(v_new, 'p_restricting, p_reason);', E'p_restricting, p_reason, p_erase);\n  if p_erase = ''closure'' then perform ops.open_to_closure(p_table); end if;');
  if v_new not like '%p_erase text DEFAULT%restricting_columns, reason, erase)%p_reason, p_erase);%open_to_closure%' then
    raise exception 'ops.register_table: a text is not in its place';
  end if;
  drop function ops.register_table(regclass, text, text[], text[], boolean, text);
  execute v_new;
  revoke execute on function ops.register_table(regclass, text, text[], text[], boolean, text, text) from public;
end $$;

-- The order of deletion: a table stands before every table that it refers to. Two tables that refer to each other are one
-- step, and the rows of the partner go together with the row that they belong to. A place that is null is an error of the
-- schema, and the release check names it.
create function ops.erase_order() returns table (place integer, table_name regclass, partner regclass)
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_head  oid[];
  v_tail  oid[];
  v_child oid[];
  v_named oid[];
  v_left  oid[];
  v_now   oid[];
  v_place integer := 0;
begin
  select coalesce(array_agg(distinct a.conrelid), '{}') into v_head from pg_constraint a
  where a.contype = 'f' and a.condeferred and a.conrelid <> a.confrelid
    and exists (select 1 from pg_constraint b where b.contype = 'f' and not b.condeferred and b.conrelid = a.confrelid and b.confrelid = a.conrelid);
  v_tail := array(select (select a.confrelid from pg_constraint a where a.contype = 'f' and a.condeferred and a.conrelid = h.id
      and exists (select 1 from pg_constraint b where b.contype = 'f' and b.conrelid = a.confrelid and b.confrelid = a.conrelid))
    from unnest(v_head) with ordinality h (id, i) order by h.i);
  select array_agg(l.child), array_agg(l.named) into v_child, v_named from (
    select distinct coalesce(a.head, c.conrelid) as child, coalesce(b.head, c.confrelid) as named from pg_constraint c
    left join unnest(v_head, v_tail) a (head, tail) on a.tail = c.conrelid
    left join unnest(v_head, v_tail) b (head, tail) on b.tail = c.confrelid
    where c.contype = 'f') l where l.child <> l.named;
  v_left := array(select o.table_name::oid from ops.export_object o where o.erase = 'closure' except select unnest(v_tail));
  while cardinality(v_left) > 0 loop
    v_now := array(select unnest(v_left) except
      select l.named from unnest(v_child, v_named) l (child, named) join unnest(v_left) x (id) on x.id = l.child);
    v_place := v_place + 1;
    return query select case when cardinality(v_now) > 0 then v_place end, x.id::regclass, t.tail::regclass
      from unnest(case when cardinality(v_now) > 0 then v_now else v_left end) x (id)
      left join unnest(v_head, v_tail) t (head, tail) on t.head = x.id order by x.id;
    exit when cardinality(v_now) = 0;
    v_left := array(select unnest(v_left) except select unnest(v_now));
  end loop;
end $$;

-- Deletes rows of one table, at most the budget, and says whether the table is empty for this closure. Runs with the rights
-- of the eraser. The conditions of the policies stand in the statements once more.
create function ops.erase_part(p_table regclass, p_partner regclass, p_job uuid, p_budget integer, out removed integer, out finished boolean)
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_key   text[] := (select o.key_columns from ops.export_object o where o.table_name = p_table);
  v_scope text := 't.' || ops.erase_scope(p_table) || case when p_table = 'ops.job'::regclass then ' and t.job_id <> $2' else '' end;
  v_read  text := (select string_agg(format('t.%I', c), ', ') from unnest(ops.erase_columns(p_table)) c);
  v_same  text := (select string_agg(format('t.%1$I = g.%1$I', k), ' and ') from unnest(v_key) k);
  v_leaf  text;
  v_link  text;
  v_n     integer;
begin
  if p_partner is not null then
    -- A row goes with every row of the partner that belongs to it. The first row goes however many these are.
    select string_agg(format('c.%I = t.%I', x.attname, y.attname), ' and ') into strict v_link
    from pg_constraint f, unnest(f.conkey, f.confkey) k (a, b), pg_attribute x, pg_attribute y
    where f.contype = 'f' and f.conrelid = p_partner and f.confrelid = p_table and x.attrelid = p_partner and x.attnum = k.a
      and y.attrelid = p_table and y.attnum = k.b;
    execute format($q$
      with sized as (select %1$s, (select count(*) from %3$s c where %4$s) + 1 as n from %2$s t where %5$s order by %6$s limit $1),
      chosen as (select * from (select s.*, sum(s.n) over (order by %6$s) as total, row_number() over (order by %6$s) as i from sized s) s
        where s.total <= $1 or s.i = 1),
      c as (delete from %3$s c using chosen t where %4$s returning 1),
      p as (delete from %2$s t using chosen g where %7$s returning 1)
      select (select count(*) from c) + (select count(*) from p)$q$,
      v_read, p_table, p_partner, v_link, v_scope, (select string_agg(quote_ident(k), ', ') from unnest(v_key) k), v_same)
    into removed using p_budget, p_job;
    execute format('select not exists (select 1 from %s t where %s)', p_table, v_scope) into finished using p_budget, p_job;
    return;
  end if;

  select string_agg(format('not exists (select 1 from %s r where %s and %s)', p_table,
      (select string_agg(format('r.%I = t.%I', x.attname, y.attname), ' and ') from unnest(f.conkey, f.confkey) k (a, b), pg_attribute x, pg_attribute y
       where x.attrelid = p_table and x.attnum = k.a and y.attrelid = p_table and y.attnum = k.b),
      format('(%s) <> (%s)', (select string_agg(format('r.%I', k), ', ') from unnest(v_key) k), (select string_agg(format('t.%I', k), ', ') from unnest(v_key) k))), ' and ') into v_leaf
  from pg_constraint f where f.contype = 'f' and f.conrelid = p_table and f.confrelid = p_table;
  execute format('select count(*) from (select 1 from %s t where %s limit $1 + 1) x', p_table, v_scope) into v_n using p_budget, p_job;
  finished := v_n <= p_budget;
  if finished or v_leaf is null then
    execute format('delete from %1$s t using (select %2$s from %1$s t where %3$s limit $1) g where %4$s', p_table, v_read, v_scope, v_same)
      using p_budget, p_job;
    get diagnostics removed = row_count;
    return;
  end if;

  -- More rows than one call takes, and they refer to each other: first those that no other one names, layer by layer.
  removed := 0;
  for i in 1 .. 50 loop
    execute format('delete from %1$s t using (select %2$s from %1$s t where %3$s and %4$s limit $1) g where %5$s', p_table, v_read, v_scope, v_leaf, v_same)
      using p_budget - removed, p_job;
    get diagnostics v_n = row_count;
    removed := removed + v_n;
    exit when v_n = 0 or removed >= p_budget;
  end loop;
  if removed = 0 then
    -- Every row is named by another one, so a ring is left: one row with everything that leads to it.
    v_link := (select string_agg('(' || (select string_agg(format('t.%I = g.%I', x.attname, y.attname), ' and ')
        from unnest(f.conkey, f.confkey) k (a, b), pg_attribute x, pg_attribute y
        where x.attrelid = p_table and x.attnum = k.a and y.attrelid = p_table and y.attnum = k.b) || ')', ' or ')
      from pg_constraint f where f.contype = 'f' and f.conrelid = p_table and f.confrelid = p_table);
    execute format('with recursive g as ((select %2$s from %1$s t where %3$s limit 1) union select %2$s from %1$s t join g on %4$s)
      delete from %1$s t using g where %5$s', p_table, v_read, v_scope, v_link, v_same) using p_budget, p_job;
    get diagnostics removed = row_count;
  end if;
end $$;
revoke execute on function ops.erase_part(regclass, regclass, uuid, integer) from public;
grant execute on function ops.erase_columns(regclass), ops.erase_scope(regclass), ops.erase_order(), ops.erase_part(regclass, regclass, uuid, integer)
  to aidar_eraser;
grant execute on function ops.erase_columns(regclass), ops.erase_order() to aidar_migrator;   -- for the release check

-- One part of the deletion, at most 1,000 rows, one transaction. state says done with the call that ends the closure.
grant create on schema access to aidar_eraser;
set local role aidar_eraser;
create function access.erase_workspace() returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  v_tenant  uuid := access.erasing_tenant();
  v_job     uuid := access.ctx_principal();
  v_budget  integer := 1000;
  v_removed integer := 0;
  r record;
  s record;
  p record;
begin
  select x.request_id, x.closed_at into r from access.closure_request x where x.tenant_id = v_tenant and x.state = 'running' for update;
  if not found then raise exception 'no closure of this workspace is running' using errcode = '42501'; end if;
  for s in select o.table_name, o.partner from ops.erase_order() o order by o.table_name = 'ops.job'::regclass, o.place, o.table_name loop
    p := ops.erase_part(s.table_name, s.partner, v_job, v_budget - v_removed);
    v_removed := v_removed + p.removed;
    if not p.finished or v_removed >= v_budget then
      return jsonb_build_object('state', 'running', 'removed', v_removed, 'left', true);
    end if;
  end loop;
  -- A write that had begun before the closure can still be stored after it. None runs for ten minutes.
  if r.closed_at > ops.clock_now() - interval '10 minutes' then
    return jsonb_build_object('state', 'running', 'removed', v_removed, 'left', false, 'not_before', r.closed_at + interval '10 minutes');
  end if;
  update access.closure_request x set state = 'done' where x.tenant_id = v_tenant and x.request_id = r.request_id;
  delete from ops.job j where j.tenant_id = v_tenant and j.job_id = v_job;
  return jsonb_build_object('state', 'done', 'removed', v_removed, 'left', false);
end $$;
revoke execute on function access.erase_workspace() from public;
grant execute on function access.erase_workspace() to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_eraser;
