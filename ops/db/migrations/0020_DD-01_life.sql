-- Migration set 3, second part (step DD-01): helpers for the tables of this step, and the remaining tables of schema life
-- (Data Design sections 02, 05 and 09). The first migration of PA-02 adds the columns and the role of a marker that is set
-- later: health_taken, key_row, person_wrote, names, marked_seq, marker_path, case_id and for_item_id (order 3a).

------------------------------------------------------------------------------------------------------------------------
-- The health marker of the new tables: one person in health_subject_id, any further person in health_also
------------------------------------------------------------------------------------------------------------------------

-- Every person of a marker once, in one order. The last part of a unique business key, because two nulls are never equal.
create function ops.marker_key(p_subject uuid, p_also uuid[]) returns uuid[]
language sql immutable parallel safe set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(distinct x order by x), '{}') from unnest(array_append(p_also, p_subject)) x where x is not null
$$;
grant execute on function ops.marker_key(uuid, uuid[]) to aidar_app;

create function ops.has_column(p_table regclass, p_column text) returns boolean
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select exists (select 1 from pg_attribute where attrelid = p_table and attname = p_column and attnum > 0 and not attisdropped)
$$;

create function ops.add_marker(p_table regclass) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute format('alter table %s add column health_subject_id uuid, add column health_also uuid[],
    add constraint marker_shape check (health_also is null or (health_subject_id is not null and cardinality(health_also) > 0
      and array_position(health_also, null) is null and health_subject_id <> all (health_also)))', p_table);
  if ops.has_column(p_table, 'domain') then
    execute format('alter table %s add constraint marker_domain check (domain is distinct from %L or health_subject_id is not null)',
      p_table, 'health');
  end if;
  if ops.has_column(p_table, 'service_code') then
    execute format('alter table %s add constraint marker_service check (service_code is distinct from %L or health_subject_id is not null)',
      p_table, 'SVC-05');
  end if;
end $$;

-- As before, and every person of health_also must be permitted too, where the table or its parent has that column.
create or replace function ops.add_root_policies(p_table regclass, p_namespace text, p_insert boolean, p_update boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_rule text := $r$tenant_id = (select access.ctx_tenant())
    and (select access.ctx_allows(%1$L))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects(%2$L))::uuid[]))$r$
    || case when ops.has_column(p_table, 'health_also')
         then $r$ and coalesce(health_also, '{}'::uuid[]) <@ (select access.ctx_subjects(%2$L))::uuid[]$r$ else '' end;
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

create or replace function ops.add_child_policies(p_table regclass, p_parents regclass[], p_namespace text, p_insert boolean, p_update boolean)
returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_parent regclass;
  v_key    text;
  v_child  text := (select relname from pg_class where oid = p_table);
  v_read   text[] := '{}';
  v_write  text[] := '{}';
  v_rule   text;
begin
  foreach v_parent in array p_parents loop
    select key_columns[2] into strict v_key from ops.export_object where table_name = v_parent and cardinality(key_columns) = 2;
    v_rule := format('exists (select 1 from %s p where p.tenant_id = %I.tenant_id and p.%I = %I.%I', v_parent, v_child, v_key, v_child, v_key);
    v_read := v_read || (v_rule || ')');
    v_write := v_write || (v_rule || ' and (p.health_subject_id is null
      or p.health_subject_id = any ((select access.ctx_subjects(''health.write''))::uuid[]))'
      || case when ops.has_column(v_parent, 'health_also')
           then ' and coalesce(p.health_also, ''{}''::uuid[]) <@ (select access.ctx_subjects(''health.write''))::uuid[]' else '' end || ')');
  end loop;
  execute format('create policy t_child_read on %s for select to aidar_app
    using (tenant_id = (select access.ctx_tenant()) and (%s))', p_table, array_to_string(v_read, ' or '));
  v_rule := format('tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows(%L)) and (%s)',
                   p_namespace || '.write', array_to_string(v_write, ' or '));
  if p_insert then
    execute format('create policy t_child_insert on %s for insert to aidar_app with check (%s)', p_table, v_rule);
  end if;
  if p_update then
    execute format('create policy t_child_update on %s for update to aidar_app using (%s) with check (%s)', p_table, v_rule, v_rule);
  end if;
end $$;

-- The runtime role reads the table, inserts every column that the server does not set itself, and updates only the named ones.
create function ops.grant_app(p_table regclass, p_update text[] default '{}', p_server text[] default '{}') returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  if p_update && array['tenant_id', 'health_subject_id', 'health_also', 'row_xid'] then
    raise exception 'the runtime role never changes the workspace, the marker or the stamp of %', p_table;
  end if;
  execute format('grant select, insert (%s) on %s to aidar_app',
    (select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute where attrelid = p_table and attnum > 0
       and not attisdropped and attgenerated = '' and attname <> all (array['row_xid', 'recorded_at', 'created_at'] || p_server)), p_table);
  if cardinality(p_update) > 0 then
    execute format('grant update (%s) on %s to aidar_app', (select string_agg(quote_ident(x), ', ') from unnest(p_update) x), p_table);
  end if;
end $$;

-- The business columns of a record: every column but its key, its marker and what the server sets. p_fixed never changes either.
create function ops.record_columns(p_table regclass, p_fixed text[] default '{}') returns text[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select array_agg(a.attname::text order by a.attnum) from pg_attribute a
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and a.attname <> all (array['tenant_id', 'health_subject_id', 'health_also', 'recorded_at', 'created_at', 'row_xid'] || p_fixed)
    and not exists (select 1 from pg_index i where i.indrelid = p_table and i.indisprimary and a.attnum = any (i.indkey))
$$;

-- A class T root table and a class T child table in one call: marker, register, policies and grants.
create function ops.open_root(p_table regclass, p_namespace text, p_update text[] default '{}', p_treatment text default 'exported',
  p_reason text default 'its state describes the record and takes no right away') returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.add_marker(p_table);
  perform ops.register_table(p_table, p_treatment, p_restricting => '{health_subject_id,health_also}', p_reason => p_reason);
  perform ops.add_root_policies(p_table, p_namespace, true, cardinality(p_update) > 0);
  perform ops.grant_app(p_table, p_update);
end $$;

create function ops.open_child(p_table regclass, p_parents regclass[], p_namespace text, p_update text[] default '{}') returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.register_table(p_table, 'exported', p_reason => 'its state describes the record. The marker is that of its root row.');
  perform ops.add_child_policies(p_table, p_parents, p_namespace, true, cardinality(p_update) > 0);
  perform ops.grant_app(p_table, p_update);
end $$;

-- A row names who wrote it, and the runtime role can name only the caller.
create function ops.add_own_actor(p_table regclass) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute format('create policy own_actor on %s as restrictive for insert to aidar_app
    with check (actor = (select access.ctx_actor()) and actor_kind = (select access.ctx_kind()))', p_table);
end $$;

-- The columns that every record of a person, a document or both carries (section 09, Facts that a person states). support
-- names for each field the evidence of the document that supports it. Such a field is not changed by a statement.
create function ops.add_record_columns(p_table regclass) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute format($f$alter table %1$s
    add column fact_state  text not null default 'stated' check (fact_state in ('stated', 'supported')),
    add column support     jsonb not null default '{}' check (jsonb_typeof(support) = 'object'),
    add column state       text not null default 'entered' check (state in ('entered', 'withdrawn')),
    add column evidence_id uuid not null,
    add column row_version integer not null default 1 check (row_version >= 1),
    add column recorded_at timestamptz not null default ops.clock_now(),
    add foreign key (tenant_id, evidence_id) references source.evidence,
    add check (fact_state = 'stated' or support <> '{}')$f$, p_table);
  execute format('create index %I on %s (tenant_id, evidence_id)',
    (select relname from pg_class where oid = p_table) || '_evidence', p_table);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- A calendar or task change and other changes at a provider
------------------------------------------------------------------------------------------------------------------------

-- What the proposal became, and the only account that sees and decides an entry or a rule that started in a conversation.
-- The tables can hold rows of every workspace, and their owner sees none under forced row security. It is lifted here only.
alter table life.proposal no force row level security;
alter table access.account no force row level security;
alter table life.proposal
  add column record_kind      text check (record_kind ~ '^[a-z_]{1,64}$'),
  add column record_id        uuid,
  add column owner_account_id uuid references access.account,
  add constraint proposal_record check ((record_kind is null) = (record_id is null)),
  add constraint proposal_owner check ((kind in ('entry', 'rule')) = (owner_account_id is not null));
alter table life.proposal force row level security;
alter table access.account force row level security;
create index proposal_owner_account on life.proposal (owner_account_id) where owner_account_id is not null;
grant select (record_kind, record_id, owner_account_id) on life.proposal to aidar_export;
grant select, insert (owner_account_id), update (record_kind, record_id) on life.proposal to aidar_app;
create policy own_entry on life.proposal as restrictive for all to aidar_app
  using (owner_account_id is null or owner_account_id = (select access.ctx_actor()))
  with check (owner_account_id is null or owner_account_id = (select access.ctx_actor()));

create table life.proposal_item (                  -- one line of a list proposal, in one revision
  tenant_id      uuid not null,
  proposal_id    uuid not null,
  revision_no    integer not null,
  item_no        integer not null check (item_no >= 1),
  writeback_kind text not null check (writeback_kind in ('original_copy', 'case_addition', 'living_file_update', 'refused_update', 'junk_restoration')),
  object_kind    text not null check (object_kind ~ '^[a-z_]{1,64}$'),
  object_id      uuid,
  object_ref     text check (char_length(object_ref) between 1 and 200),
  record_version integer check (record_version >= 1),
  waiting_since  date,
  content        jsonb not null check (jsonb_typeof(content) = 'object'),
  row_xid        xid8 not null,
  primary key (tenant_id, proposal_id, revision_no, item_no),
  foreign key (tenant_id, proposal_id, revision_no) references life.proposal_revision (tenant_id, proposal_id, revision_no),
  check (num_nonnulls(object_id, object_ref) >= 1)
);
select ops.open_child('life.proposal_item', '{life.proposal}', 'life');

create table life.proposal_decision (              -- every decision on a proposal, on the whole or on some lines
  tenant_id   uuid not null,
  proposal_id uuid not null,
  decision_no integer not null check (decision_no >= 1),
  revision_no integer not null,
  item_nos    integer[] check (cardinality(item_nos) > 0 and array_position(item_nos, null) is null),  -- null: the whole
  decision    text not null check (decision in ('approve', 'correct', 'reject', 'decline', 'drop', 'check', 'retry', 'withdraw', 'close')),
  reason      text check (char_length(reason) between 1 and 500),
  actor       uuid not null,
  actor_kind  text not null check (actor_kind in ('user', 'client', 'job')),
  decided_at  timestamptz not null default ops.clock_now(),
  receipt_id  uuid not null,
  row_xid     xid8 not null,
  primary key (tenant_id, proposal_id, decision_no),
  foreign key (tenant_id, proposal_id, revision_no) references life.proposal_revision (tenant_id, proposal_id, revision_no),
  foreign key (tenant_id, receipt_id) references ops.receipt
);
create index proposal_decision_revision on life.proposal_decision (tenant_id, proposal_id, revision_no);
create index proposal_decision_receipt on life.proposal_decision (tenant_id, receipt_id);
select ops.open_child('life.proposal_decision', '{life.proposal}', 'life');
revoke insert (decided_at) on life.proposal_decision from aidar_app;
select ops.add_own_actor('life.proposal_decision');

-- Where an event stands at a provider. What Aidar last read there and the answer to a difference come with row A-65.
create table life.external_target (
  tenant_id           uuid not null references access.tenant,
  external_target_id  uuid not null default gen_random_uuid(),
  event_id            uuid not null,
  purpose             text not null check (purpose ~ '^[a-z_]{1,64}$'),
  provider            text not null check (provider ~ '^[a-z_]{1,64}$'),
  target_ref          text check (char_length(target_ref) between 1 and 200),           -- the calendar, list or folder
  provider_object_ref text check (char_length(provider_object_ref) between 1 and 200),  -- null until it is written
  intended_version    integer check (intended_version >= 1),
  state               text not null default 'active' check (state in ('active', 'ended')),
  row_version         integer not null default 1 check (row_version >= 1),
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, external_target_id),
  foreign key (tenant_id, event_id) references life.event
);
create unique index external_target_active on life.external_target (tenant_id, event_id, purpose, provider, target_ref)
  nulls not distinct where state = 'active';
create index external_target_event on life.external_target (tenant_id, event_id);
create index external_target_object on life.external_target (tenant_id, provider, provider_object_ref) where provider_object_ref is not null;
select ops.open_root('life.external_target', 'life', '{provider_object_ref,intended_version,state,row_version}');

create table life.effect (                         -- one attempt of one approved change
  tenant_id          uuid not null references access.tenant,
  effect_id          uuid not null default gen_random_uuid(),
  external_target_id uuid,
  proposal_id        uuid,
  revision_no        integer,
  item_no            integer not null default 0 check (item_no >= 0),                    -- 0: the change is no line of a list
  attempt_no         integer not null default 1 check (attempt_no >= 1),
  writeback_kind     text check (writeback_kind in ('original_copy', 'case_addition', 'living_file_update', 'refused_update', 'junk_restoration')),
  before_state       jsonb check (jsonb_typeof(before_state) = 'object'),
  attempted_action   jsonb not null check (jsonb_typeof(attempted_action) = 'object'),
  provider_readback  jsonb check (jsonb_typeof(provider_readback) = 'object'),
  state              text not null default 'prepared' check (state in ('prepared', 'verified', 'uncertain', 'hold', 'failed')),
  error_class        text check (error_class ~ '^[a-z_]{1,64}$'),
  error_note         text check (char_length(error_note) between 1 and 500),
  receipt_id         uuid,
  legacy_sheet       text check (char_length(legacy_sheet) between 1 and 200),           -- a refused update of the present system
  legacy_row_key     text check (char_length(legacy_row_key) between 1 and 200),
  legacy_column      text check (char_length(legacy_column) between 1 and 200),
  legacy_value       text check (char_length(legacy_value) between 1 and 4000),
  legacy_refusal     text check (char_length(legacy_refusal) between 1 and 500),
  ended_at           timestamptz,
  ended_as           text check (ended_as in ('withdrawn', 'closed', 'moved')),
  ended_decision_no  integer check (ended_decision_no >= 1),
  late_open          boolean not null default false,                                     -- a report came after the end
  recorded_at        timestamptz not null default ops.clock_now(),
  row_xid            xid8 not null,
  primary key (tenant_id, effect_id),
  unique nulls not distinct (tenant_id, proposal_id, revision_no, item_no, attempt_no, external_target_id),
  foreign key (tenant_id, external_target_id) references life.external_target,
  foreign key (tenant_id, proposal_id, revision_no) references life.proposal_revision (tenant_id, proposal_id, revision_no),
  foreign key (tenant_id, proposal_id, ended_decision_no) references life.proposal_decision (tenant_id, proposal_id, decision_no),
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check (num_nonnulls(external_target_id, proposal_id) >= 1),
  check ((proposal_id is null) = (revision_no is null)),
  check (item_no = 0 or proposal_id is not null),
  check (writeback_kind is not null or external_target_id is not null),
  check (state <> 'failed' or error_class is not null),
  check (state <> 'verified' or provider_readback is not null),
  check ((ended_at is null) = (ended_as is null)),
  check (ended_at is not null or (ended_decision_no is null and not late_open)),
  check (writeback_kind is not distinct from 'refused_update'
         or num_nonnulls(legacy_sheet, legacy_row_key, legacy_column, legacy_value, legacy_refusal) = 0)
);
create index effect_target on life.effect (tenant_id, external_target_id) where external_target_id is not null;
create index effect_decision on life.effect (tenant_id, proposal_id, ended_decision_no) where ended_decision_no is not null;
create index effect_receipt on life.effect (tenant_id, receipt_id) where receipt_id is not null;

create table life.effect_check (                   -- a read at the provider that says whether an attempt was written
  tenant_id  uuid not null,
  effect_id  uuid not null,
  check_no   integer not null check (check_no >= 1),
  asked_at   timestamptz not null default ops.clock_now(),
  checked_at timestamptz,
  outcome    text check (outcome in ('absent', 'present', 'different', 'unavailable')),
  readback   jsonb check (jsonb_typeof(readback) = 'object'),
  receipt_id uuid,
  row_xid    xid8 not null,
  primary key (tenant_id, effect_id, check_no),
  foreign key (tenant_id, effect_id) references life.effect,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check ((checked_at is null) = (outcome is null)),
  check (outcome is not null or readback is null)
);
create index effect_check_receipt on life.effect_check (tenant_id, receipt_id) where receipt_id is not null;

select ops.register_table('life.effect', 'exported', p_reason => 'state is progress. The marker is that of its target and its proposal.');
select ops.register_table('life.effect_check', 'exported');
select ops.grant_app('life.effect', '{provider_readback,state,error_class,error_note,receipt_id,ended_at,ended_as,ended_decision_no,late_open}');
select ops.grant_app('life.effect_check', '{checked_at,outcome,readback,receipt_id}');
revoke insert (asked_at) on life.effect_check from aidar_app;

-- An effect can hang under two roots. Every one that it names must be readable, and for a write writable: one of them alone
-- would show or change what the other one protects.
do $$
declare
  c_target   constant text := 'exists (select 1 from life.external_target p where p.tenant_id = e.tenant_id and p.external_target_id = e.external_target_id%s)';
  c_proposal constant text := 'exists (select 1 from life.proposal p where p.tenant_id = e.tenant_id and p.proposal_id = e.proposal_id%s)';
  c_mark     constant text := ' and (p.health_subject_id is null or p.health_subject_id = any ((select access.ctx_subjects(''health.write''))::uuid[]))';
  c_also     constant text := ' and coalesce(p.health_also, ''{}''::uuid[]) <@ (select access.ctx_subjects(''health.write''))::uuid[]';
  v_read  text := format('(e.external_target_id is null or %s) and (e.proposal_id is null or %s)', format(c_target, ''), format(c_proposal, ''));
  v_write text := format('(select access.ctx_allows(''life.write'')) and (e.external_target_id is null or %s) and (e.proposal_id is null or %s)',
                         format(c_target, c_mark || c_also), format(c_proposal, c_mark));
  v_own   constant text := 'effect.tenant_id = (select access.ctx_tenant()) and ';
  v_check constant text := 'effect_check.tenant_id = (select access.ctx_tenant()) and exists (select 1 from life.effect e
    where e.tenant_id = effect_check.tenant_id and e.effect_id = effect_check.effect_id and %s)';
begin
  execute format('create policy t_child_read on life.effect for select to aidar_app using (%s)', v_own || regexp_replace(v_read, '\me\.', 'effect.', 'g'));
  execute format('create policy t_child_insert on life.effect for insert to aidar_app with check (%s)', v_own || regexp_replace(v_write, '\me\.', 'effect.', 'g'));
  execute format('create policy t_child_update on life.effect for update to aidar_app using (%1$s) with check (%1$s)', v_own || regexp_replace(v_write, '\me\.', 'effect.', 'g'));
  execute format('create policy t_child_read on life.effect_check for select to aidar_app using (%s)', format(v_check, 'true'));
  execute format('create policy t_child_insert on life.effect_check for insert to aidar_app with check (%s)', format(v_check, v_write));
  execute format('create policy t_child_update on life.effect_check for update to aidar_app using (%1$s) with check (%1$s)', format(v_check, v_write));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Memberships, offers, points, contracts, invoices, contacts
------------------------------------------------------------------------------------------------------------------------

create table life.membership_plan (                -- one row per issuer, program or service, holder and account instance
  tenant_id          uuid not null references access.tenant,
  membership_plan_id uuid not null default gen_random_uuid(),
  category           text check (char_length(category) between 1 and 64),             -- a value of the installed register
  issuer             text not null check (char_length(issuer) between 1 and 200),
  program            text not null check (char_length(program) between 1 and 200),
  holder             text check (char_length(holder) between 1 and 200),
  account_instance   text check (char_length(account_instance) between 1 and 200),
  account_mask       text check (char_length(account_mask) between 1 and 3),          -- the last characters, never the number
  unresolved         boolean generated always as (holder is null or account_instance is null) stored,
  service_code       text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  tier               text check (char_length(tier) between 1 and 200),
  fee                numeric(18, 4) check (fee >= 0),
  currency           text check (currency ~ '^[A-Z]{3}$'),
  fee_facts          jsonb not null default '[]' check (jsonb_typeof(fee_facts) = 'array'),  -- advertised, posted, waived, rebated: each with its amount, date and source
  renews_on          date,
  expires_on         date,
  benefits           text check (char_length(benefits) between 1 and 2000),
  how_to_cancel      text check (char_length(how_to_cancel) between 1 and 2000),
  row_xid            xid8 not null,
  primary key (tenant_id, membership_plan_id),
  check ((fee is null) = (currency is null))
);
select ops.add_record_columns('life.membership_plan');
select ops.open_root('life.membership_plan', 'life', ops.record_columns('life.membership_plan'));
create unique index membership_plan_key on life.membership_plan
  (tenant_id, issuer, program, holder, account_instance, ops.marker_key(health_subject_id, health_also))
  where state = 'entered' and holder is not null and account_instance is not null;

create table life.offer (
  tenant_id       uuid not null references access.tenant,
  offer_id        uuid not null default gen_random_uuid(),
  provider_ref    text check (char_length(provider_ref) between 1 and 200),           -- the identifier of the provider
  issuer          text not null check (char_length(issuer) between 1 and 200),
  program         text not null check (char_length(program) between 1 and 200),
  core_terms      text not null check (char_length(core_terms) between 1 and 2000),
  terms_key       text generated always as (coalesce(provider_ref, md5(issuer || chr(31) || program || chr(31) || core_terms))) stored,
  holder          text check (char_length(holder) between 1 and 200),
  service_code    text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  relevance       text check (char_length(relevance) between 1 and 500),              -- why it matters to this person
  expires_on      date,
  expiry_state    text not null default 'unknown' check (expiry_state in ('verified', 'unknown')),
  milestones      jsonb not null default '[]' check (jsonb_typeof(milestones) = 'array'),
  closed_on       date,
  closure_reason  text check (char_length(closure_reason) between 1 and 500),
  row_xid         xid8 not null,
  primary key (tenant_id, offer_id),
  check (expiry_state = 'unknown' or expires_on is not null),
  check ((closed_on is null) = (closure_reason is null))
);
select ops.add_record_columns('life.offer');
select ops.open_root('life.offer', 'life', ops.record_columns('life.offer'));
create unique index offer_key on life.offer
  (tenant_id, terms_key, holder, ops.marker_key(health_subject_id, health_also)) nulls not distinct where state = 'entered';

create table life.reward_statement (               -- the balance of one program on one day. Another day is the next statement.
  tenant_id           uuid not null references access.tenant,
  reward_statement_id uuid not null default gen_random_uuid(),
  program             text not null check (char_length(program) between 1 and 200),
  holder              text check (char_length(holder) between 1 and 200),
  member_mask         text check (char_length(member_mask) between 1 and 3),
  balance             numeric(18, 4) not null,
  unit                text not null check (char_length(unit) between 1 and 64),
  tier                text check (char_length(tier) between 1 and 200),
  as_of               date not null,
  expiries            jsonb not null default '[]' check (jsonb_typeof(expiries) = 'array'),  -- lots: amount and date
  service_code        text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  row_xid             xid8 not null,
  primary key (tenant_id, reward_statement_id)
);
select ops.add_record_columns('life.reward_statement');
select ops.open_root('life.reward_statement', 'life', ops.record_columns('life.reward_statement'));
-- What a person said and what the provider printed for the same day stand side by side.
create unique index reward_statement_key on life.reward_statement
  (tenant_id, program, holder, as_of, fact_state, ops.marker_key(health_subject_id, health_also)) nulls not distinct where state = 'entered';

create table life.contract (
  tenant_id        uuid not null references access.tenant,
  contract_id      uuid not null default gen_random_uuid(),
  counterparty     text not null check (char_length(counterparty) between 1 and 200),
  subject_matter   text check (char_length(subject_matter) between 1 and 500),
  service_code     text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  starts_on        date,
  ends_on          date,
  rate             numeric(18, 4) check (rate >= 0),
  currency         text check (currency ~ '^[A-Z]{3}$'),
  rate_unit        text check (char_length(rate_unit) between 1 and 64),
  notice_period    text check (char_length(notice_period) between 1 and 200),
  signed           text not null default 'not_said' check (signed in ('yes', 'no', 'not_said')),
  document_missing boolean not null default true,
  row_xid          xid8 not null,
  primary key (tenant_id, contract_id),
  check ((rate is null) = (currency is null)),
  check (ends_on >= starts_on)
);
select ops.add_record_columns('life.contract');
select ops.open_root('life.contract', 'life', ops.record_columns('life.contract'));
create unique index contract_key on life.contract
  (tenant_id, counterparty, starts_on, subject_matter, ops.marker_key(health_subject_id, health_also)) nulls not distinct where state = 'entered';

create table life.invoice (                        -- issued by the person. A bill to pay is a deadline.
  tenant_id              uuid not null references access.tenant,
  invoice_id             uuid not null default gen_random_uuid(),
  issuer                 text check (char_length(issuer) between 1 and 200),
  counterparty           text not null check (char_length(counterparty) between 1 and 200),
  invoice_number         text check (char_length(invoice_number) between 1 and 64),
  issued_on              date not null,
  due_on                 date,
  amount                 numeric(18, 4) not null check (amount >= 0),
  tax                    numeric(18, 4) check (tax >= 0),
  amount_owed            numeric(18, 4) check (amount_owed >= 0),                      -- after a part payment, null when not known
  currency               text not null check (currency ~ '^[A-Z]{3}$'),
  contract_id            uuid,
  service_code           text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  payment_state          text not null default 'unverified' check (payment_state in ('unverified', 'part_paid', 'settled')),
  settlement_evidence_id uuid,
  row_xid                xid8 not null,
  primary key (tenant_id, invoice_id),
  foreign key (tenant_id, contract_id) references life.contract,
  foreign key (tenant_id, settlement_evidence_id) references source.evidence,
  check (payment_state = 'unverified' or settlement_evidence_id is not null)           -- a statement settles nothing
);
create index invoice_contract on life.invoice (tenant_id, contract_id) where contract_id is not null;
create index invoice_settlement on life.invoice (tenant_id, settlement_evidence_id) where settlement_evidence_id is not null;
select ops.add_record_columns('life.invoice');
select ops.open_root('life.invoice', 'life', ops.record_columns('life.invoice'));
create unique index invoice_key on life.invoice
  (tenant_id, issuer, counterparty, invoice_number, ops.marker_key(health_subject_id, health_also)) nulls not distinct
  where state = 'entered' and invoice_number is not null;

-- Two people with the same name stay two rows until a reviewed merge, so the name is no key.
create table life.contact (
  tenant_id           uuid not null references access.tenant,
  contact_id          uuid not null default gen_random_uuid(),
  name                text not null check (char_length(name) between 1 and 200),
  relation            text check (char_length(relation) between 1 and 200),
  birth_month         integer check (birth_month between 1 and 12),
  birth_day           integer check (birth_day between 1 and 31),
  birth_year          integer check (birth_year between 1850 and 2200),
  keep_in_touch       boolean not null default false,
  cadence_days        integer not null default 90 check (cadence_days between 1 and 3660),
  last_exchange_on    date,
  phone               text check (char_length(phone) between 1 and 64),
  mail_address        text check (char_length(mail_address) between 1 and 320),
  merged_into         uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, contact_id),
  foreign key (tenant_id, merged_into) references life.contact,
  check (merged_into <> contact_id),
  check ((birth_month is null) = (birth_day is null))
);
create index contact_name on life.contact (tenant_id, lower(name));
create index contact_merged on life.contact (tenant_id, merged_into) where merged_into is not null;
select ops.add_record_columns('life.contact');
select ops.open_root('life.contact', 'life', ops.record_columns('life.contact'));

create table life.household (                      -- school and household administration: one row per person and occurrence
  tenant_id     uuid not null references access.tenant,
  household_id  uuid not null default gen_random_uuid(),
  subject_id    uuid,                              -- the person it is about, null for the whole household
  topic         text not null check (char_length(topic) between 1 and 200),
  title         text not null check (char_length(title) between 1 and 500),
  occurs_on     date,
  event_id      uuid,
  note          text check (char_length(note) between 1 and 2000),
  row_xid       xid8 not null,
  primary key (tenant_id, household_id),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, event_id) references life.event
);
create index household_subject on life.household (tenant_id, subject_id) where subject_id is not null;
create index household_event on life.household (tenant_id, event_id) where event_id is not null;
select ops.add_record_columns('life.household');
select ops.open_root('life.household', 'life', ops.record_columns('life.household'));
create unique index household_key on life.household
  (tenant_id, subject_id, topic, title, occurs_on, ops.marker_key(health_subject_id, health_also)) nulls not distinct where state = 'entered';

------------------------------------------------------------------------------------------------------------------------
-- Vehicles, trips, expenses, maintenance
------------------------------------------------------------------------------------------------------------------------

create table life.vehicle (                        -- no column for an identification number or a plate
  tenant_id     uuid not null references access.tenant,
  vehicle_id    uuid not null default gen_random_uuid(),
  make          text not null check (char_length(make) between 1 and 100),
  model         text not null check (char_length(model) between 1 and 100),
  model_year    integer check (model_year between 1880 and 2200),
  tag           text check (char_length(tag) between 1 and 40),                        -- the short name that the person uses
  recall_status text not null default 'unverified' check (recall_status in ('unverified', 'not_affected', 'affected_not_repaired', 'affected_repaired')),
  row_xid       xid8 not null,
  primary key (tenant_id, vehicle_id)
);
select ops.add_record_columns('life.vehicle');
select ops.open_root('life.vehicle', 'life', ops.record_columns('life.vehicle'));
create unique index vehicle_tag on life.vehicle (tenant_id, lower(tag), ops.marker_key(health_subject_id, health_also))
  where state = 'entered' and tag is not null;

create table life.trip (                           -- a drive of one vehicle, or one leg of a booked journey
  tenant_id      uuid not null references access.tenant,
  trip_id        uuid not null default gen_random_uuid(),
  kind           text not null check (kind in ('drive', 'journey')),
  vehicle_id     uuid,
  booking_ref    text check (char_length(booking_ref) between 1 and 64),
  traveller      text check (char_length(traveller) between 1 and 200),
  leg_no         integer check (leg_no >= 1),
  source_key     text check (char_length(source_key) between 1 and 200),                -- the trip in the app or the export
  starts_on      date not null,
  returns_on     date,
  origin_label   text check (char_length(origin_label) between 1 and 200),
  destination    text check (char_length(destination) between 1 and 200),
  distance_km    numeric(12, 3) check (distance_km >= 0),
  app_class      text check (char_length(app_class) between 1 and 100),                 -- as the app says it, never changed
  verified_class text check (verified_class in ('business_candidate', 'commuting', 'business_documented')),
  purpose        text check (char_length(purpose) between 1 and 500),
  row_xid        xid8 not null,
  primary key (tenant_id, trip_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  check (case kind when 'drive' then vehicle_id is not null else num_nonnulls(booking_ref, traveller) >= 1 end),
  check (returns_on >= starts_on),
  check (verified_class is distinct from 'business_documented' or purpose is not null)
);
create index trip_vehicle on life.trip (tenant_id, vehicle_id, starts_on);
select ops.add_record_columns('life.trip');
select ops.open_root('life.trip', 'life', ops.record_columns('life.trip', '{kind,vehicle_id,source_key,app_class}'));
create unique index trip_drive_key on life.trip (tenant_id, vehicle_id, source_key, ops.marker_key(health_subject_id, health_also))
  where state = 'entered' and source_key is not null and vehicle_id is not null;
create unique index trip_journey_key on life.trip
  (tenant_id, booking_ref, traveller, leg_no, ops.marker_key(health_subject_id, health_also)) nulls not distinct
  where state = 'entered' and booking_ref is not null;

create table life.expense (
  tenant_id       uuid not null references access.tenant,
  expense_id      uuid not null default gen_random_uuid(),
  description     text not null check (char_length(description) between 1 and 500),
  category        text not null default 'other' check (category in ('fuel', 'parking', 'other')),
  vehicle_id      uuid,
  case_id         uuid,                            -- knowledge.case, which the next file makes
  service_code    text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  amount          numeric(18, 4),
  tax             numeric(18, 4) check (tax >= 0),
  currency        text check (currency ~ '^[A-Z]{3}$'),
  payer           text check (char_length(payer) between 1 and 200),
  purchased_on    date,
  source_key      text check (char_length(source_key) between 1 and 200),               -- the purchase in the source
  payment_status  text not null default 'unverified' check (payment_status in ('unverified', 'paid', 'refunded', 'void')),
  evidence_status text not null default 'no_receipt' check (evidence_status in ('no_receipt', 'verified', 'unverified', 'duplicate')),
  row_xid         xid8 not null,
  primary key (tenant_id, expense_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  check ((amount is null) = (currency is null)),
  check (tax is null or amount is not null)
);
create index expense_vehicle on life.expense (tenant_id, vehicle_id) where vehicle_id is not null;
create index expense_case on life.expense (tenant_id, case_id) where case_id is not null;
create index expense_day on life.expense (tenant_id, purchased_on);
select ops.add_record_columns('life.expense');
select ops.open_root('life.expense', 'life', ops.record_columns('life.expense', '{source_key}'));
create unique index expense_source_key on life.expense (tenant_id, vehicle_id, source_key, ops.marker_key(health_subject_id, health_also))
  nulls not distinct where state = 'entered' and source_key is not null;

create table life.maintenance (                    -- what is due on a vehicle. The status is of the day of status_as_of.
  tenant_id          uuid not null references access.tenant,
  maintenance_id     uuid not null default gen_random_uuid(),
  vehicle_id         uuid not null,
  component          text not null check (char_length(component) between 1 and 200),
  official_source    text check (char_length(official_source) between 1 and 500),
  interval_km        integer check (interval_km > 0),
  interval_months    integer check (interval_months > 0),
  severe_km          integer check (severe_km > 0),
  severe_months      integer check (severe_months > 0),
  last_done_on       date,
  last_done_km       numeric(12, 1) check (last_done_km >= 0),
  status             text check (status in ('overdue', 'due', 'due_soon', 'upcoming')),
  status_as_of       date,
  status_qualifier   text check (char_length(status_qualifier) between 1 and 500),       -- on what condition it holds
  evidence_class     text check (evidence_class in ('official_requirement', 'vehicle_evidence', 'app_data', 'owner_confirmation',
                                                    'service_recommendation', 'best_practice', 'estimate', 'inference')),
  evidence_status    text check (char_length(evidence_status) between 1 and 100),         -- empty: not established
  row_xid            xid8 not null,
  primary key (tenant_id, maintenance_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  check ((status is null) = (status_as_of is null))
);
select ops.add_record_columns('life.maintenance');
select ops.open_root('life.maintenance', 'life', ops.record_columns('life.maintenance', '{vehicle_id}'));
create unique index maintenance_key on life.maintenance (tenant_id, vehicle_id, component, ops.marker_key(health_subject_id, health_also))
  where state = 'entered';
create index maintenance_vehicle on life.maintenance (tenant_id, vehicle_id);

create table life.vehicle_notice (                 -- raised once: vehicle, component or event, status, threshold, source revision
  tenant_id             uuid not null references access.tenant,
  vehicle_notice_id     uuid not null default gen_random_uuid(),
  vehicle_id            uuid not null,
  notice_key            text not null check (char_length(notice_key) between 1 and 500),
  kind                  text not null check (kind in ('safety_recall', 'service_campaign', 'technical_bulletin', 'dealer_promotion')),
  title                 text not null check (char_length(title) between 1 and 500),
  check_level           text not null check (check_level in ('model', 'vehicle')),
  checked_at            timestamptz not null,
  vehicle_status        text not null default 'unverified' check (vehicle_status in ('unverified', 'not_affected', 'affected_not_repaired', 'affected_repaired')),
  confirmed_on          date,
  reason_raised         text not null check (char_length(reason_raised) between 1 and 500),
  evidence_id           uuid not null,
  duplicate_suppression text not null default 'unverified' check (duplicate_suppression in ('verified', 'unverified')),
  row_version           integer not null default 1 check (row_version >= 1),
  recorded_at           timestamptz not null default ops.clock_now(),
  row_xid               xid8 not null,
  primary key (tenant_id, vehicle_notice_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  foreign key (tenant_id, evidence_id) references source.evidence,
  check ((vehicle_status = 'unverified') = (confirmed_on is null))
);
create index vehicle_notice_vehicle on life.vehicle_notice (tenant_id, vehicle_id);
create index vehicle_notice_evidence on life.vehicle_notice (tenant_id, evidence_id);
select ops.open_root('life.vehicle_notice', 'life', '{checked_at,vehicle_status,confirmed_on,duplicate_suppression,row_version}');
create unique index vehicle_notice_key on life.vehicle_notice (tenant_id, notice_key, ops.marker_key(health_subject_id, health_also));

create table life.odometer_reading (               -- whether a reading is in conflict is computed at each read
  tenant_id   uuid not null references access.tenant,
  reading_id  uuid not null default gen_random_uuid(),
  vehicle_id  uuid not null,
  km          numeric(12, 1) not null check (km >= 0),
  read_on     date not null,
  evidence_id uuid not null,
  state       text not null default 'entered' check (state in ('entered', 'withdrawn')),
  row_version integer not null default 1 check (row_version >= 1),
  recorded_at timestamptz not null default ops.clock_now(),
  row_xid     xid8 not null,
  primary key (tenant_id, reading_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index odometer_reading_vehicle on life.odometer_reading (tenant_id, vehicle_id, read_on);
create index odometer_reading_evidence on life.odometer_reading (tenant_id, evidence_id);
select ops.open_root('life.odometer_reading', 'life', '{km,read_on,evidence_id,state,row_version}');

create table life.record_version (                 -- every version of an entered record, a case, an experience or an open item
  tenant_id   uuid not null references access.tenant,
  record_kind text not null check (record_kind ~ '^[a-z_]{1,64}$'),
  record_id   uuid not null,
  version_no  integer not null check (version_no >= 1),
  action      text not null check (action ~ '^[a-z_]{1,64}$'),                            -- the contract lists the values
  fields      jsonb not null check (jsonb_typeof(fields) = 'object'),
  reason      text check (char_length(reason) between 1 and 500),
  evidence_id uuid,
  actor       uuid not null,
  actor_kind  text not null check (actor_kind in ('user', 'client', 'job')),
  recorded_at timestamptz not null default ops.clock_now(),
  receipt_id  uuid,
  row_xid     xid8 not null,
  primary key (tenant_id, record_kind, record_id, version_no),
  foreign key (tenant_id, evidence_id) references source.evidence,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check (action <> 'withdrawn' or reason is not null)
);
create index record_version_evidence on life.record_version (tenant_id, evidence_id) where evidence_id is not null;
create index record_version_receipt on life.record_version (tenant_id, receipt_id) where receipt_id is not null;
select ops.open_root('life.record_version', 'life');
select ops.add_own_actor('life.record_version');

------------------------------------------------------------------------------------------------------------------------
-- Urgent notices
------------------------------------------------------------------------------------------------------------------------

create table life.urgent_notice (
  tenant_id      uuid not null references access.tenant,
  notice_id      uuid not null default gen_random_uuid(),
  notice_key     text not null check (char_length(notice_key) between 1 and 500),           -- kind, record and its revision
  kind           text not null check (kind in ('critical_result', 'urgent_instruction', 'reported_symptom', 'vehicle_safety')),
  source_words   text check (char_length(source_words) between 1 and 500),                  -- the marked words only
  marked_by_kind text not null check (marked_by_kind ~ '^[a-z_]{1,64}$'),
  marked_by_name text check (char_length(marked_by_name) between 1 and 200),
  evidence_id    uuid not null,
  locator_id     uuid,
  record_kind    text not null check (record_kind ~ '^[a-z_]{1,64}$'),
  record_id      uuid not null,
  issued_at      timestamptz,
  recorded_at    timestamptz not null default ops.clock_now(),
  state          text not null default 'open'
                 check (state in ('open', 'contact_recorded', 'confirmed', 'corrected', 'withdrawn', 'replaced')),
  row_version    integer not null default 1 check (row_version >= 1),
  receipt_id     uuid,
  row_xid        xid8 not null,
  primary key (tenant_id, notice_id),
  foreign key (tenant_id, evidence_id) references source.evidence,
  foreign key (tenant_id, locator_id) references source.locator,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check (state <> 'confirmed' or kind = 'vehicle_safety')
);
select ops.add_marker('life.urgent_notice');
alter table life.urgent_notice add constraint marker_kind check ((kind = 'vehicle_safety') = (health_subject_id is null));
create unique index urgent_notice_key on life.urgent_notice (tenant_id, notice_key, ops.marker_key(health_subject_id, health_also));
create index urgent_notice_open on life.urgent_notice (tenant_id, recorded_at desc, notice_id) where state = 'open';
create index urgent_notice_evidence on life.urgent_notice (tenant_id, evidence_id);
create index urgent_notice_locator on life.urgent_notice (tenant_id, locator_id) where locator_id is not null;
create index urgent_notice_receipt on life.urgent_notice (tenant_id, receipt_id) where receipt_id is not null;
select ops.register_table('life.urgent_notice', 'exported', p_restricting => '{health_subject_id,health_also}',
  p_reason => 'its state describes the record and takes no right away');
select ops.grant_app('life.urgent_notice', '{state,row_version}');

create table life.urgent_notice_event (
  tenant_id    uuid not null,
  notice_id    uuid not null,
  event_no     integer not null check (event_no >= 1),
  kind         text not null check (kind in ('raised', 'contact_recorded', 'confirmed', 'confirmed_affected', 'corrected',
                                             'withdrawn', 'replaced', 'mark_absent')),
  from_state   text check (from_state ~ '^[a-z_]{1,64}$'),                                 -- null when it is raised
  to_state     text not null check (to_state ~ '^[a-z_]{1,64}$'),
  occurred_at  timestamptz,
  recorded_at  timestamptz not null default ops.clock_now(),
  actor        uuid not null,
  actor_kind   text not null check (actor_kind in ('user', 'client', 'job')),
  note         text check (char_length(note) between 1 and 500),
  evidence_id  uuid,
  affected     boolean,
  repaired     boolean,
  repaired_on  date,
  confirmed_on date,
  confirmed_by text check (confirmed_by in ('retailer', 'manufacturer')),
  row_xid      xid8 not null,
  primary key (tenant_id, notice_id, event_no),
  foreign key (tenant_id, notice_id) references life.urgent_notice,
  foreign key (tenant_id, evidence_id) references source.evidence,
  check ((from_state is null) = (kind = 'raised')),
  -- A confirmation says who gave it, on which day and whether this vehicle is affected, and then whether it was repaired.
  check (case when kind in ('confirmed', 'confirmed_affected')
              then num_nulls(affected, confirmed_on, confirmed_by) = 0 and affected = (repaired is not null)
                   and (repaired is true) = (repaired_on is not null)
              else num_nonnulls(affected, repaired, repaired_on, confirmed_on, confirmed_by) = 0 end),
  check (kind <> 'confirmed' or not affected or repaired),
  check (kind <> 'confirmed_affected' or (affected and not repaired))
);
create index urgent_notice_event_evidence on life.urgent_notice_event (tenant_id, evidence_id) where evidence_id is not null;
select ops.register_table('life.urgent_notice_event', 'exported');
select ops.grant_app('life.urgent_notice_event');
select ops.add_own_actor('life.urgent_notice_event');

-- For a row about a person the two subject lists decide alone, so a health client needs no life purpose. A vehicle needs it.
do $$
declare
  c_rule  constant text := $r$%2$stenant_id = (select access.ctx_tenant()) and case when %2$shealth_subject_id is null then (select access.ctx_allows('life.%1$s'))
    else %2$shealth_subject_id = any ((select access.ctx_subjects('health.%1$s'))::uuid[])
     and coalesce(%2$shealth_also, '{}'::uuid[]) <@ (select access.ctx_subjects('health.%1$s'))::uuid[] end$r$;
  c_child constant text := $r$tenant_id = (select access.ctx_tenant()) and exists (select 1 from life.urgent_notice p
    where p.notice_id = urgent_notice_event.notice_id and %s)$r$;
begin
  execute format('create policy t_read on life.urgent_notice for select to aidar_app using (%s)', format(c_rule, 'read', ''));
  execute format('create policy t_insert on life.urgent_notice for insert to aidar_app with check (%s)', format(c_rule, 'write', ''));
  execute format('create policy t_update on life.urgent_notice for update to aidar_app using (%1$s) with check (%1$s)', format(c_rule, 'write', ''));
  execute format('create policy t_child_read on life.urgent_notice_event for select to aidar_app using (%s)', format(c_child, format(c_rule, 'read', 'p.')));
  execute format('create policy t_child_insert on life.urgent_notice_event for insert to aidar_app with check (%s)', format(c_child, format(c_rule, 'write', 'p.')));
end $$;
