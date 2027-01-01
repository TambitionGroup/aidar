-- KD-01: what may be read of an account. Selected folders, their purposes, and exclusions that always win (Data Design
-- section 08, Technical Architecture 10A and 10B). A policy change, the end of the running sweeps and the withdrawal of
-- what it no longer allows are one transaction, whoever writes it, because triggers do them.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------------------------------------------------

-- kind exclude: never entered, listed or counted, for the whole account, and stronger than any other row. include: the
-- answer of a person to a special location, which may be read. selected: a selected folder, kept by Aidar itself. It is
-- the boundary that the sweep of a folder around it sees, also when the inner folder belongs to somebody's health and
-- its own row is hidden from that sweep.
create table source.scope_rule (
  tenant_id        uuid not null,
  scope_rule_id    uuid not null default gen_random_uuid(),
  connection_id    uuid not null,
  drive_binding_id uuid,                            -- the selected folder that the row stands for or was entered for
  kind             text not null check (kind in ('include', 'exclude', 'selected')),
  drive_ref        text not null check (char_length(drive_ref) between 1 and 200),
  target_ref       text not null check (char_length(target_ref) between 1 and 200), -- the stable identity, never a name
  reason           text check (reason in ('personal_vault', 'private', 'photo_collection', 'mobile_sync', 'former_folder', 'other')),
  note             text check (char_length(note) between 1 and 200),                -- what the person typed, if anything
  effective_from   timestamptz not null default ops.clock_now(),
  ended_at         timestamptz,
  row_xid          xid8 not null,
  primary key (tenant_id, scope_rule_id),
  foreign key (tenant_id, connection_id) references source.connection,
  foreign key (tenant_id, drive_binding_id) references source.drive_binding,
  check ((kind = 'exclude') = (reason is not null)),
  check (kind <> 'selected' or drive_binding_id is not null),
  check (target_ref <> drive_ref),
  check (kind = 'exclude' or note is null),
  check (ended_at is null or reason is distinct from 'personal_vault')              -- a mandatory exclusion never ends
);
create unique index scope_rule_active on source.scope_rule (tenant_id, connection_id, drive_ref, target_ref, kind) where ended_at is null;
create index scope_rule_binding on source.scope_rule (tenant_id, drive_binding_id);

-- The Inbox purpose of a selected folder: where a document that is put there belongs. The knowledge purpose is
-- drive_binding.knowledge_enabled. A folder with neither is not read.
create table source.folder_binding (
  tenant_id           uuid not null,
  folder_binding_id   uuid not null default gen_random_uuid(),
  connection_id       uuid not null,
  drive_binding_id    uuid not null,
  logical_destination text not null check (logical_destination in ('personal', 'vehicle', 'health', 'exchange_b')),
  subject_id          uuid,                         -- the one member of a health destination
  state               text not null default 'active' check (state in ('active', 'removed')),
  state_since         timestamptz not null default ops.clock_now(),
  health_subject_id   uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, folder_binding_id),
  foreign key (tenant_id, connection_id) references source.connection,
  foreign key (tenant_id, drive_binding_id) references source.drive_binding,
  foreign key (tenant_id, subject_id) references access.subject,
  check (logical_destination <> 'health' or subject_id is not null and health_subject_id is not null and subject_id = health_subject_id)
);
create unique index folder_binding_active on source.folder_binding (tenant_id, drive_binding_id) where state = 'active';
create index folder_binding_root on source.folder_binding (tenant_id, drive_binding_id);
create index folder_binding_connection on source.folder_binding (tenant_id, connection_id);
create index folder_binding_subject on source.folder_binding (tenant_id, subject_id);

-- The intake of step DD-01 waited for this table. Its rows are tested by their owner, whom forced row security would hide
-- them from (Slice note 140). It is lifted here only.
alter table source.intake no force row level security;
alter table source.folder_binding no force row level security;
alter table source.intake add foreign key (tenant_id, folder_binding_id) references source.folder_binding;
alter table source.intake force row level security;
alter table source.folder_binding force row level security;

-- Never a whole drive. A folder that was removed can be selected again with a row of its own.
alter table source.drive_binding
  add column root_chain text[],                     -- the folders above it, as last verified. Null: never verified
  add column root_gone_at timestamptz,              -- the provider said that the folder itself is deleted or in the trash
  add check (root_item_ref <> drive_ref),
  drop constraint drive_binding_tenant_id_connection_id_drive_ref_root_item_r_key;
create unique index drive_binding_root on source.drive_binding (tenant_id, connection_id, drive_ref, root_item_ref) where state <> 'removed';
alter table source.connection add column row_version integer not null default 1 check (row_version >= 1);

-- Where an item lies, so that an excluded folder takes everything below it along. Null: directly in the selected folder.
alter table source.drive_item add column parent_ref text check (char_length(parent_ref) between 1 and 200);
create index drive_item_parent on source.drive_item (tenant_id, connection_id, drive_ref, parent_ref);

alter table source.scan_checkpoint
  add column folder_ref text check (char_length(folder_ref) between 1 and 200), -- the folder that is read. Null: the root
  add column waiting    text[] not null default '{}',       -- folders below the root that were seen and not read yet
  add check (run_id is not null or folder_ref is null and waiting = '{}');

-- A rule is seen by everybody who sees its connection, also when a folder of it belongs to somebody's health: an
-- exclusion that a caller cannot see would not count.
select ops.register_table('source.scope_rule', 'exported', p_restricting => '{ended_at}', p_journaled => true);
select ops.register_table('source.folder_binding', 'exported', p_restricting => '{state,health_subject_id}', p_journaled => true);
select ops.add_child_policies('source.scope_rule', '{source.connection}', 'source', true, true);
select ops.add_root_policies('source.folder_binding', 'source', true, true);
grant select, insert (tenant_id, scope_rule_id, connection_id, drive_binding_id, kind, drive_ref, target_ref, reason, note),
  update (ended_at) on source.scope_rule to aidar_app;
grant select, insert (tenant_id, folder_binding_id, connection_id, drive_binding_id, logical_destination, subject_id, health_subject_id),
  update (state, state_since) on source.folder_binding to aidar_app;
grant insert (parent_ref), update (parent_ref) on source.drive_item to aidar_app;
grant update (folder_ref, waiting) on source.scan_checkpoint to aidar_app;
grant update (row_version, account_alias) on source.connection to aidar_app;
grant insert (root_chain), update (root_chain, root_gone_at) on source.drive_binding to aidar_app;
grant select (row_version) on source.connection to aidar_export;
grant select (root_chain, root_gone_at) on source.drive_binding to aidar_export;
grant select (parent_ref) on source.drive_item to aidar_export;
grant select (folder_ref, waiting) on source.scan_checkpoint to aidar_export;

create trigger journal after insert on source.scope_rule
  for each row when (new.kind = 'exclude') execute function ops.journal_revocation('scope_rule', 'scope_rule_id', 'excluded');
create trigger journal_ended after update on source.scope_rule
  for each row when (new.kind <> 'exclude' and old.ended_at is null and new.ended_at is not null)
  execute function ops.journal_revocation('scope_rule', 'scope_rule_id', 'withdrawn');
create trigger journal after update on source.folder_binding
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('folder_binding', 'folder_binding_id', 'withdrawn');

------------------------------------------------------------------------------------------------------------------------
-- What a policy allows
------------------------------------------------------------------------------------------------------------------------

-- The folder classes that a selected folder serves. None: nothing of it is read.
create function source.classes_of(p_tenant uuid, p_binding uuid, p_state text, p_knowledge boolean) returns text[]
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select case when p_state = 'removed' then '{}' else array_remove(array[case when p_knowledge then 'drive_knowledge' end,
    case when exists (select 1 from source.folder_binding f where f.tenant_id = p_tenant and f.drive_binding_id = p_binding
                      and f.state = 'active') then 'drive_inbox' end], null) end
$$;

-- The active rules of one kind for one drive.
create function source.ruled(p_tenant uuid, p_connection uuid, p_drive text, p_kind text) returns text[]
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(array_agg(r.target_ref order by r.target_ref), '{}') from source.scope_rule r
  where r.tenant_id = p_tenant and r.connection_id = p_connection and r.drive_ref = p_drive and r.kind = p_kind and r.ended_at is null
$$;

-- One coverage row for each folder class that a drive serves (section 08, Who writes a coverage row, rule 1). A class
-- with a new folder has no outcome until each of its folders was read. A class without a folder is not connected.
create function source.set_classes(p_tenant uuid, p_connection uuid, p_new text[]) returns void
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_class text;
begin
  foreach v_class in array array['drive_inbox', 'drive_knowledge'] loop
    if exists (select 1 from source.drive_binding b where b.tenant_id = p_tenant and b.connection_id = p_connection
               and v_class = any (source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled))) then
      insert into source.coverage as v (tenant_id, connection_id, folder_class, mode, slot_times, slots_from, health_subject_id)
      select c.tenant_id, c.connection_id, v_class, 'slot',
             -- The hourly sweep inside the active window, and the first one of the day (TA JOB-05).
             array(select make_time(h, 0, 0) from generate_series(6, case v_class when 'drive_inbox' then 22 else 6 end) h),
             ops.clock_now(), c.health_subject_id
      from source.connection c where c.tenant_id = p_tenant and c.connection_id = p_connection
      on conflict (tenant_id, connection_id, folder_class) do update set mode = 'slot', slot_times = excluded.slot_times,
        slots_from = excluded.slots_from where v.mode <> 'slot';
      update source.coverage v set last_outcome = null, last_outcome_at = null
      where v.tenant_id = p_tenant and v.connection_id = p_connection and v.folder_class = v_class and v_class = any (p_new);
    else
      update source.coverage v set mode = 'not_connected', slot_times = '{}', slots_from = null, verified_through = null,
        last_outcome = null, last_outcome_at = null
      where v.tenant_id = p_tenant and v.connection_id = p_connection and v.folder_class = v_class and v.mode = 'slot';
    end if;
  end loop;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What ends a right ends it for every row
------------------------------------------------------------------------------------------------------------------------

-- The owner of a source may end what it reads, also in a folder about the health of somebody whose records the owner can
-- no longer see or write. Row security would hide exactly those rows from the change, and it would seem to be done. So the
-- two functions that end something run as aidar_ctx. It may read references and states here and no marker, name, label,
-- amount or text, and the policies let it write nothing but an end. Each function does only what the stored policy says
-- already, whoever calls it.
grant usage on schema source, life, knowledge to aidar_ctx;
-- access.run_is_whole of step DD-01 reads two of these tables too, until now whole and of one workspace. It keeps the
-- columns that it uses, the marker of a source among them.
revoke select on source.connection, source.coverage from aidar_ctx;
drop policy ctx_read on source.connection;
drop policy ctx_read on source.coverage;
grant select (owner_account_id, kind, health_subject_id) on source.connection to aidar_ctx;
grant select (slot_times, slots_from, verified_through, last_outcome, last_outcome_at, open_failures) on source.coverage to aidar_ctx;
grant select (tenant_id, connection_id, state, row_version, row_xid) on source.connection to aidar_ctx;
grant select (tenant_id, connection_id, drive_binding_id, drive_ref, target_ref, kind, reason, ended_at) on source.scope_rule to aidar_ctx;
grant select (tenant_id, connection_id, drive_binding_id, drive_ref, root_item_ref, root_chain, root_gone_at, state, knowledge_enabled) on source.drive_binding to aidar_ctx;
grant select (tenant_id, connection_id, drive_binding_id, state) on source.folder_binding to aidar_ctx;
grant select (tenant_id, connection_id, drive_item_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, removed_at) on source.drive_item to aidar_ctx;
grant select (tenant_id, item_revision_id, drive_item_id) on source.item_revision to aidar_ctx;
grant select (tenant_id, evidence_id, connection_id, item_revision_id, availability) on source.evidence to aidar_ctx;
grant select (tenant_id, drive_binding_id, run_id) on source.scan_checkpoint to aidar_ctx;
grant select (tenant_id, connection_id, folder_class, mode) on source.coverage to aidar_ctx;
grant select (tenant_id, run_id) on ops.run to aidar_ctx;
grant select (tenant_id, kind, object_id, state) on ops.exception to aidar_ctx;
grant select (tenant_id, proposal_id, current_revision_no, state, row_version, created_by_receipt) on life.proposal to aidar_ctx;
grant select (tenant_id, proposal_id, revision_no, evidence_id) on life.proposal_revision to aidar_ctx;
grant select (tenant_id, decision_id, receipt_id) on knowledge.decision to aidar_ctx;
grant select (tenant_id, decision_id, evidence_id, role) on knowledge.edge_basis to aidar_ctx;
grant update (row_version) on source.connection to aidar_ctx;
grant update (ended_at) on source.scope_rule to aidar_ctx;
grant update (state, knowledge_enabled) on source.drive_binding to aidar_ctx;
grant update (state, state_since) on source.folder_binding to aidar_ctx;
grant update (availability) on source.evidence to aidar_ctx;
grant update (cursor, folder_ref, waiting, run_id, started_at, last_outcome, last_outcome_at, verified_at) on source.scan_checkpoint to aidar_ctx;
grant update (mode, slot_times, slots_from, verified_through, last_outcome, last_outcome_at) on source.coverage to aidar_ctx;
grant update (ended_at, status) on ops.run to aidar_ctx;
grant update (state, closed_at, closed_reason) on ops.exception to aidar_ctx;
grant update (state, row_version) on life.proposal to aidar_ctx;
do $$
declare r record;
begin
  for r in select * from (values
      ('source.connection', $q$state in ('disconnected', 'removed')$q$), ('source.scope_rule', 'ended_at is not null'),
      ('source.drive_binding', $q$state = 'removed' and not knowledge_enabled$q$), ('source.folder_binding', $q$state = 'removed'$q$),
      ('source.evidence', $q$availability = 'revoked'$q$), ('source.scan_checkpoint', 'run_id is null'),
      ('source.coverage', $q$mode = 'not_connected'$q$), ('ops.run', 'ended_at is not null'), ('ops.exception', $q$state = 'resolved'$q$),
      ('life.proposal', $q$state = 'withdrawn'$q$), ('source.drive_item', null), ('source.item_revision', null),
      ('life.proposal_revision', null), ('knowledge.decision', null), ('knowledge.edge_basis', null)) t (name, ends) loop
    execute format('create policy ctx_read on %s for select to aidar_ctx using (true)', r.name);
    if r.ends is not null then
      execute format('create policy ctx_end on %s for update to aidar_ctx using (true) with check (%s)', r.name, r.ends);
    end if;
  end loop;
end $$;
grant execute on function source.classes_of(uuid, uuid, text, boolean), source.set_classes(uuid, uuid, text[]) to aidar_ctx;
grant create on schema source, access to aidar_ctx;                       -- only until the functions are there
set local role aidar_ctx;

-- The policies above let this role see every workspace, so the closing of a run names its own.
do $$
declare
  v_text text := pg_get_functiondef('access.run_is_whole(text, timestamptz, time, jsonb)'::regprocedure);
  c_was constant text := 'c.owner_account_id = access.ctx_actor()';
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 3 then raise exception 'access.run_is_whole: the owner is not in two places'; end if;
  execute replace(v_text, c_was, 'c.tenant_id = access.ctx_tenant() and ' || c_was);
end $$;

-- Takes the authority from everything that the policy of now does not allow: a source that ended, a folder that is no
-- longer selected or has no purpose, and whatever lies in an excluded folder or in one that is gone. It never gives any
-- authority back. That is done by a sweep, which finds the same revision again in a folder that is allowed.
-- Without the compiler of the planner, which takes longer here than the statement itself.
create function source.withdraw(p_tenant uuid, p_connection uuid) returns void
language sql security definer set search_path = pg_catalog, source, pg_temp set jit = off as $$
  with recursive closed (drive_ref, ref) as (
    (select r.drive_ref, r.target_ref from source.scope_rule r
     where r.tenant_id = p_tenant and r.connection_id = p_connection and r.kind = 'exclude' and r.ended_at is null
     union
     select i.drive_ref, i.native_item_ref from source.drive_item i
     where i.tenant_id = p_tenant and i.connection_id = p_connection and i.kind = 'folder' and i.removed_at is not null)
    union
    select i.drive_ref, i.native_item_ref from closed c join source.drive_item i
      on i.tenant_id = p_tenant and i.connection_id = p_connection and i.drive_ref = c.drive_ref and i.parent_ref = c.ref
  ), shut as (                                      -- selected folders of which nothing counts any more
    select b.drive_binding_id from source.drive_binding b
    where b.tenant_id = p_tenant and b.connection_id = p_connection
      and (b.state = 'removed' or b.root_gone_at is not null or source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) = '{}'
           or exists (select 1 from closed c where c.drive_ref = b.drive_ref and c.ref = any (b.root_chain || b.root_item_ref)))
  )
  update source.evidence e set availability = 'revoked'
  where e.tenant_id = p_tenant and e.connection_id = p_connection and e.availability in ('available', 'unverified')
    and (exists (select 1 from source.connection c where c.tenant_id = p_tenant and c.connection_id = p_connection
                 and c.state in ('disconnected', 'removed'))
      or exists (select 1 from source.item_revision r join source.drive_item i on i.tenant_id = r.tenant_id and i.drive_item_id = r.drive_item_id
                 where r.tenant_id = p_tenant and r.item_revision_id = e.item_revision_id
                   and (i.drive_binding_id in (select s.drive_binding_id from shut s)
                        or (i.drive_ref, i.native_item_ref) in (select c.drive_ref, c.ref from closed c))))
$$;

-- Ends every folder of a source that ended, in both of its purposes. A new connection starts with no folder.
create function source.end_folders(p_tenant uuid, p_connection uuid) returns void
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
begin
  if not exists (select 1 from source.connection c where c.tenant_id = p_tenant and c.connection_id = p_connection
                 and c.state in ('disconnected', 'removed')) then return; end if;
  update source.drive_binding b set state = 'removed', knowledge_enabled = false
  where b.tenant_id = p_tenant and b.connection_id = p_connection and b.state <> 'removed';
  update source.folder_binding f set state = 'removed', state_since = ops.clock_now()
  where f.tenant_id = p_tenant and f.connection_id = p_connection and f.state <> 'removed';
end $$;

-- How many pieces of evidence of a source are in one of these states, all of them, as the owner of the source is told
-- before and after a change (API contract 05C, withdraws). A number and nothing else.
create function source.count_evidence(p_connection uuid, p_states text[]) returns bigint
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select count(*) from source.evidence e
  where e.tenant_id = access.ctx_tenant() and e.connection_id = p_connection and e.availability = any (p_states)
$$;
grant execute on function source.withdraw(uuid, uuid), source.end_folders(uuid, uuid), source.count_evidence(uuid, text[]) to aidar_app;
set local role aidar_ddl;
revoke create on schema source, access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- A change of the policy and what follows from it
------------------------------------------------------------------------------------------------------------------------

-- The version of a source for the person who changes it (API 05C): one step for each transaction that changes its alias,
-- its state, a folder or a rule.
create function source.keep_version() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  if old.row_xid <> pg_current_xact_id() then new.row_version := old.row_version + 1; end if;
  return new;
end $$;
create trigger keep before update on source.connection for each row
  when ((old.account_alias, old.state) is distinct from (new.account_alias, new.state)) execute function source.keep_version();

create function source.keep_binding() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  new.policy_epoch := old.policy_epoch + 1;
  if new.state = 'active' then new.root_gone_at := null; end if;       -- a person has looked, and a sweep says what is there
  if new.state = 'removed' then new.knowledge_enabled := false; end if; -- a folder that is selected again has no purpose yet
  if new.state in ('removed', 'unverified') and old.state <> new.state then -- a later sweep starts at the root again
    update ops.run r set ended_at = ops.clock_now(), status = 'failed' from source.scan_checkpoint k
    where k.tenant_id = new.tenant_id and k.drive_binding_id = new.drive_binding_id and r.tenant_id = k.tenant_id and r.run_id = k.run_id;
    update source.scan_checkpoint k set cursor = null, folder_ref = null, waiting = '{}', run_id = null, started_at = null,
      last_outcome = null, last_outcome_at = null, verified_at = null
    where k.tenant_id = new.tenant_id and k.drive_binding_id = new.drive_binding_id;
  end if;
  return new;
end $$;
create trigger keep before update on source.drive_binding for each row
  when (old.state is distinct from new.state or old.knowledge_enabled is distinct from new.knowledge_enabled)
  execute function source.keep_binding();

-- Each selected folder has its boundary. When it ends inside another selected one, an exclusion takes the place of the
-- boundary, so that the outer sweep never starts to read it by itself. Without a verified way up nobody knows where it
-- lies, and then it is excluded as well.
create function source.keep_boundary() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  if new.state = 'removed' then
    update source.scope_rule r set ended_at = ops.clock_now()
    where r.tenant_id = new.tenant_id and r.drive_binding_id = new.drive_binding_id and r.kind = 'selected' and r.ended_at is null;
    if exists (select 1 from source.drive_binding b where b.tenant_id = new.tenant_id and b.connection_id = new.connection_id
               and b.drive_ref = new.drive_ref and b.state <> 'removed' and coalesce(b.root_item_ref = any (new.root_chain), true))
       and not exists (select 1 from source.drive_binding b where b.tenant_id = new.tenant_id and b.connection_id = new.connection_id
                       and b.drive_ref = new.drive_ref and b.root_item_ref = new.root_item_ref and b.state <> 'removed') then -- not selected again at once
      insert into source.scope_rule (tenant_id, connection_id, drive_binding_id, kind, drive_ref, target_ref, reason)
      values (new.tenant_id, new.connection_id, new.drive_binding_id, 'exclude', new.drive_ref, new.root_item_ref, 'former_folder')
      on conflict do nothing;
    end if;
  else
    insert into source.scope_rule (tenant_id, connection_id, drive_binding_id, kind, drive_ref, target_ref)
    values (new.tenant_id, new.connection_id, new.drive_binding_id, 'selected', new.drive_ref, new.root_item_ref) on conflict do nothing;
    insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, health_subject_id)
    values (new.tenant_id, new.connection_id, new.drive_binding_id, new.drive_ref, new.root_item_ref, 'folder', new.health_subject_id)
    on conflict do nothing;
  end if;
  if new.state in ('active', 'removed') then
    update ops.exception e set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'source_reviewed'
    where e.tenant_id = new.tenant_id and e.kind = 'unknown_location' and e.object_id = new.drive_binding_id and e.state = 'open';
  end if;
  return null;
end $$;
create trigger boundary after insert or update of state on source.drive_binding for each row execute function source.keep_boundary();

create function source.follow_policy() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_row jsonb := to_jsonb(new);
  v_new text[] := '{}';
begin
  if tg_table_name = 'connection' then
    if new.state in ('disconnected', 'removed') then           -- a new connection starts with no folder
      perform source.end_folders(new.tenant_id, new.connection_id);
    end if;
  elsif tg_table_name = 'scope_rule' then
    -- For every folder of the account. A folder that waited for the answer about this location is read again.
    update source.drive_binding b set policy_epoch = b.policy_epoch + 1,
      state = case when b.state = 'unverified' and tg_op = 'INSERT' and exists (
        select 1 from ops.exception e where e.tenant_id = b.tenant_id and e.kind = 'unknown_location' and e.state = 'open'
          and e.object_id = b.drive_binding_id and e.source_ref = v_row ->> 'target_ref') then 'active' else b.state end
    where b.tenant_id = new.tenant_id and b.connection_id = new.connection_id and b.state <> 'removed';
  elsif tg_op = 'INSERT' or v_row ->> 'state' = 'active' then
    v_new := array(select unnest(source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled)) from source.drive_binding b
                   where b.tenant_id = new.tenant_id and b.drive_binding_id = (v_row ->> 'drive_binding_id')::uuid);
  end if;
  update source.connection c set row_version = c.row_version + 1
  where c.tenant_id = new.tenant_id and c.connection_id = new.connection_id and c.row_xid <> pg_current_xact_id();
  if tg_table_name in ('drive_binding', 'folder_binding') then
    perform source.set_classes(new.tenant_id, new.connection_id, v_new);
  end if;
  if tg_table_name <> 'scope_rule' then perform source.withdraw(new.tenant_id, new.connection_id); end if;
  return null;
end $$;

-- A choice may bring a hundred rules at once. What they take away is taken once for all of them.
create function source.follow_rules() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  perform source.withdraw(x.tenant_id, x.connection_id)
  from (select distinct r.tenant_id, r.connection_id from changed r where r.kind <> 'selected') x;
  return null;
end $$;

-- Every change of a policy ends the running requests of the jobs, and the next claim works with the policy of then.
create trigger follow after update of state on source.connection for each row when (old.state is distinct from new.state)
  execute function source.follow_policy();
create trigger follow after insert on source.drive_binding for each row execute function source.follow_policy();
create trigger follow_change after update of state, knowledge_enabled on source.drive_binding for each row
  when (old.state is distinct from new.state or old.knowledge_enabled is distinct from new.knowledge_enabled)
  execute function source.follow_policy();
create trigger follow after insert on source.folder_binding for each row execute function source.follow_policy();
create trigger follow_change after update of state on source.folder_binding for each row when (old.state is distinct from new.state)
  execute function source.follow_policy();
create trigger follow after insert or update of ended_at on source.scope_rule for each row when (new.kind <> 'selected')
  execute function source.follow_policy();
create trigger follow_inserted after insert on source.scope_rule referencing new table as changed for each statement
  execute function source.follow_rules();
create trigger follow_updated after update on source.scope_rule referencing new table as changed for each statement
  execute function source.follow_rules();

create trigger epoch after update of state, health_subject_id on source.connection for each row
  when (old.state is distinct from new.state or old.health_subject_id is distinct from new.health_subject_id)
  execute function access.raise_epoch();
create trigger epoch after insert on source.drive_binding for each row execute function access.raise_epoch();
create trigger epoch_change after update of state, knowledge_enabled on source.drive_binding for each row
  when (old.state is distinct from new.state or old.knowledge_enabled is distinct from new.knowledge_enabled)
  execute function access.raise_epoch();
create trigger epoch after insert on source.folder_binding for each row execute function access.raise_epoch();
create trigger epoch_change after update of state on source.folder_binding for each row when (old.state is distinct from new.state)
  execute function access.raise_epoch();
create trigger epoch after insert or update of ended_at on source.scope_rule for each row when (new.kind <> 'selected')
  execute function access.raise_epoch();

------------------------------------------------------------------------------------------------------------------------
-- The sweep of a selected folder and of the folders below it
------------------------------------------------------------------------------------------------------------------------

drop function api.begin_sweep(jsonb), api.record_page(jsonb), api.pause_sweep(jsonb), source.settle_sweep(source.sweep, text, timestamptz),
  source.current_sweep();
drop type source.sweep;

create type source.sweep as (connection_id uuid, binding_id uuid, classes text[], active boolean, marker uuid,
  provider text, drive_ref text, root_item_ref text);
-- The selected folder that the job of this request looks after, with its connection. Both rows stay as they are until
-- the end of the transaction: a source that is withdrawn in this moment is withdrawn before the page or after it.
create function source.current_sweep() returns source.sweep
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare s source.sweep;
begin
  perform ops.hold_lease();
  select c.connection_id, b.drive_binding_id, source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled), c.state = 'active' and b.state = 'active' and source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) <> '{}',
         b.health_subject_id, c.provider, b.drive_ref, b.root_item_ref into strict s
  from ops.job j join source.drive_binding b on b.drive_binding_id = j.object_id
  join source.connection c on c.connection_id = b.connection_id
  where j.job_id = access.ctx_principal() for share of c, b;           -- in the order of a person's change, which locks c first
  return s;
end $$;

-- When the folder is due again: the first slot of any class that it serves.
create function source.next_due(s source.sweep, p_after timestamptz) returns timestamptz
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(min(source.next_slot(s.connection_id, x.class, p_after)), p_after + interval '1 day') from unnest(s.classes) x(class)
$$;

-- Writes the result of one folder and from it the state of each class that it serves: a class is as complete as its least
-- complete folder (Data Design section 08, rule 5). A folder that is paused or stopped still belongs to its class. A
-- change that a person can see moves the change number.
create function source.settle_sweep(s source.sweep, p_outcome text, p_verified timestamptz) returns void
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_class   text;
  v_before  text;
  v_after   text;
  v_changed text;
begin
  update source.scan_checkpoint k set last_outcome = p_outcome, last_outcome_at = ops.clock_now(), verified_at = coalesce(p_verified, k.verified_at)
  where k.drive_binding_id = s.binding_id;
  foreach v_class in array s.classes loop
    select v.last_outcome into v_before from source.coverage v
    where v.connection_id = s.connection_id and v.folder_class = v_class for update;
    update source.coverage v set last_outcome = r.outcome, last_outcome_at = ops.clock_now(),
        verified_through = greatest(v.verified_through, r.verified)
    from (select case when bool_and(k.last_outcome is not distinct from 'completed') then 'completed'
                      when bool_or(k.last_outcome = 'failed') then 'failed' else 'partial' end as outcome,
                 case when bool_and(k.verified_at is not null) then min(k.verified_at) end as verified
          from source.drive_binding b join source.scan_checkpoint k using (tenant_id, drive_binding_id)
          where b.connection_id = s.connection_id and v_class = any (source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled))) r
    where v.connection_id = s.connection_id and v.folder_class = v_class and v.mode = 'slot'
    returning v.last_outcome into v_after;
    if v_after is distinct from v_before then v_changed := v_after; end if;
  end loop;
  if v_changed is not null then
    perform ops.audit('sweep', 'drive_binding', s.binding_id, 'committed', v_changed, s.marker);
  end if;
end $$;

-- Where the sweep goes on, with the folders that it must not enter. A sweep that was interrupted keeps its start and its
-- position.
create function api.begin_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id;
  if k.run_id is null then
    k.run_id := gen_random_uuid();
    insert into ops.run (tenant_id, run_id, domain, kind, trigger, origin, zone, health_subject_id)
    values (access.ctx_tenant(), k.run_id, 'personal', 'drive_sweep', 'schedule', 'aidar', access.ctx_zone(), s.marker);
    update source.scan_checkpoint x set run_id = k.run_id, started_at = ops.clock_now() where x.drive_binding_id = s.binding_id;
  end if;
  return jsonb_build_object('outcome', 'scan', 'connection_id', s.connection_id, 'provider', s.provider, 'drive_ref', s.drive_ref,
    'root_item_ref', s.root_item_ref, 'folder', coalesce(k.folder_ref, s.root_item_ref), 'cursor', k.cursor,
    'denied', to_jsonb(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude')),
    'selected', to_jsonb(array_remove(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'selected'), s.root_item_ref)),
    'allowed', to_jsonb(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'include')));
end $$;

-- p: folder and cursor (the position that the page was read from), path (the folders from that one up to the root of the
-- drive, as the provider gave them just now), items (ref, revision, name, modified_at, size, digest), folders (references
-- only), next. For a folder below the root that this sweep no longer reads: gone: true, when it is not there any more or
-- lies outside, or left: true, when it lies in another selected folder now, whose own sweep reads it. One transaction: the new revisions
-- with their evidence and receipts, and the position after them. So a page is either stored with its continuation or not
-- at all, and a page that is read twice adds nothing. The scope is tested here again. An entry that is excluded leaves no
-- trace, not even in a number.
create function api.record_page(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
  i jsonb;
  d source.drive_item;
  v_folder   text;
  v_path     text[];
  v_root     integer;
  v_denied   text[];
  v_selected text[];
  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
  v_seen     integer := 0;
  v_new      integer := 0;
  v_held     integer := 0;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id for update;
  v_folder := coalesce(k.folder_ref, s.root_item_ref);
  if k.run_id is null or p ->> 'folder' is distinct from v_folder or k.cursor is distinct from p ->> 'cursor' then
    return '{"outcome": "stale_cursor"}';
  end if;

  if p @> '{"gone": true}' and k.folder_ref is not null then
    update source.drive_item x set removed_at = ops.clock_now()
    where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = v_folder and x.removed_at is null;
    perform source.withdraw(access.ctx_tenant(), s.connection_id);
  elsif p @> '{"left": true}' and k.folder_ref is not null then
    null;
  else
    v_path := array(select x from jsonb_array_elements_text(p -> 'path') with ordinality t(x, n) order by n);
    v_root := array_position(v_path, s.root_item_ref);
    v_denied := source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude');
    v_selected := array_remove(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'selected'), s.root_item_ref);
    if v_root is null or v_path[1] is distinct from v_folder or v_path[cardinality(v_path)] is distinct from s.drive_ref
       or v_path && v_denied or v_path[1:v_root - 1] && v_selected then
      return '{"outcome": "out_of_scope"}';
    end if;
    update source.drive_binding x set root_chain = v_path[v_root + 1:cardinality(v_path) - 1] where x.drive_binding_id = s.binding_id
      and x.root_chain is distinct from v_path[v_root + 1:cardinality(v_path) - 1];
    update source.drive_item x set parent_ref = v_path[2], removed_at = null
    where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = v_folder
      and (x.parent_ref is distinct from v_path[2] or x.removed_at is not null);

    -- In one order, so that two roots of a drive that hold the same file never wait for each other in a circle.
    for i in select x from jsonb_array_elements(p -> 'items') x where x ->> 'ref' <> all (v_denied) order by x ->> 'ref' loop
      v_seen := v_seen + 1;
      insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
      values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i ->> 'ref', 'file', v_folder, s.marker) on conflict do nothing;
      select * into d from source.drive_item x
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = i ->> 'ref' for update;
      -- A file that moved between a health folder and another one keeps its marker. Until a step decides on the older
      -- revisions, nothing of it is registered, and the sweep says so.
      if not found or d.health_subject_id is distinct from s.marker then
        v_held := v_held + 1;
        continue;
      end if;
      select r.item_revision_id into v_revision from source.item_revision r
      where r.drive_item_id = d.drive_item_id and r.revision_ref = i ->> 'revision';
      if not found then
        select coalesce(max(r.revision_no), 0) + 1 into v_no from source.item_revision r where r.drive_item_id = d.drive_item_id;
        insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
        values (access.ctx_tenant(), d.drive_item_id, v_no, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest',
                (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200)) returning item_revision_id into v_revision;
        insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id)
        values (access.ctx_tenant(), 'item_revision', s.connection_id, v_revision, (i ->> 'modified_at')::timestamptz, s.marker)
        returning evidence_id into v_evidence;
        insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, run_id, health_subject_id)
        values (access.ctx_tenant(), 'job', access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
                jsonb_build_object('drive_item_id', d.drive_item_id, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', v_no),
                k.run_id, s.marker);
        v_new := v_new + 1;
      else
        -- The same revision, found again where it may be read. What a person withdrew is suppressed and stays so.
        update source.evidence e set availability = 'available' where e.item_revision_id = v_revision and e.availability = 'revoked';
      end if;
      if d.current_revision_id is distinct from v_revision or d.removed_at is not null or d.drive_binding_id is distinct from s.binding_id
         or d.parent_ref is distinct from v_folder then
        update source.drive_item x set current_revision_id = v_revision, removed_at = null, drive_binding_id = s.binding_id, parent_ref = v_folder
        where x.drive_item_id = d.drive_item_id;
      end if;
    end loop;

    -- A folder with a marker of somebody else is not entered either. One that is selected for itself has its own sweep.
    -- Twenty levels below the selected folder are read. A deeper one is a gap.
    for i in select x from jsonb_array_elements(p -> 'folders') x where x #>> '{}' <> all (v_denied) order by x #>> '{}' loop
      if v_root > 20 and i #>> '{}' <> all (v_selected) then
        v_held := v_held + 1;
        continue;
      end if;
      insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
      values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i #>> '{}', 'folder', v_folder, s.marker) on conflict do nothing;
      select * into d from source.drive_item x
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = i #>> '{}' for update;
      if i #>> '{}' = any (v_selected) then
        update source.drive_item x set parent_ref = v_folder, removed_at = null where x.drive_item_id = d.drive_item_id
          and (x.parent_ref is distinct from v_folder or x.removed_at is not null);
      elsif d.drive_item_id is null or d.health_subject_id is distinct from s.marker then
        v_held := v_held + 1;
      else
        update source.drive_item x set parent_ref = v_folder, removed_at = null, drive_binding_id = s.binding_id
        where x.drive_item_id = d.drive_item_id
          and (x.parent_ref, x.drive_binding_id) is distinct from (v_folder, s.binding_id) or x.drive_item_id = d.drive_item_id and x.removed_at is not null;
        if i #>> '{}' <> all (k.waiting) and i #>> '{}' <> all (v_path) then k.waiting := k.waiting || (i #>> '{}'); end if;
      end if;
    end loop;
  end if;

  update ops.run r set coverage = jsonb_build_object('pages', coalesce((r.coverage ->> 'pages')::int, 0) + 1,
      'seen', coalesce((r.coverage ->> 'seen')::int, 0) + v_seen,
      'registered', coalesce((r.coverage ->> 'registered')::int, 0) + v_new, 'held', coalesce((r.coverage ->> 'held')::int, 0) + v_held)
  where r.run_id = k.run_id returning (r.coverage ->> 'held')::int into v_held;
  if v_new > 0 then perform ops.audit('register_revisions', 'drive_binding', s.binding_id, 'committed', null, s.marker); end if;
  if p ->> 'next' is not null or k.waiting <> '{}' then
    if p ->> 'next' is null then
      v_folder := k.waiting[1];
      k.waiting := k.waiting[2:];
    end if;
    update source.scan_checkpoint x set cursor = p ->> 'next', folder_ref = nullif(v_folder, s.root_item_ref), waiting = k.waiting
    where x.drive_binding_id = s.binding_id;
    return jsonb_build_object('outcome', 'continue', 'registered', v_new, 'folder', v_folder, 'cursor', p ->> 'next');
  end if;

  -- Everything that was there when the sweep began has been seen, so the boundary is its start and not its end. Slots that
  -- passed meanwhile are due at once.
  update ops.run r set ended_at = ops.clock_now(), status = case when v_held > 0 then 'partial' else 'complete' end where r.run_id = k.run_id;
  update source.scan_checkpoint x set cursor = null, folder_ref = null, waiting = '{}', run_id = null, started_at = null where x.drive_binding_id = s.binding_id;
  perform source.settle_sweep(s, case when v_held > 0 then 'partial' else 'completed' end, case when v_held = 0 then k.started_at end);
  perform ops.release_lease(source.next_due(s, k.started_at), null);
  return jsonb_build_object('outcome', 'complete', 'registered', v_new);
end $$;

-- p: error. Null: the bound of one sweep was reached, and the next hour goes on. Otherwise the source could not be read:
-- the gap is shown, and the next try waits longer each time. A lost position starts the sweep again from the first page.
-- Or untouched: true, for a job that was claimed and not begun. It keeps its place before the others.
create function api.pause_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  v_error text := p ->> 'error';
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if v_error = 'cursor_expired' then
    update ops.run r set ended_at = ops.clock_now(), status = 'failed'
    where r.run_id = (select x.run_id from source.scan_checkpoint x where x.drive_binding_id = s.binding_id);
    update source.scan_checkpoint x set cursor = null, folder_ref = null, waiting = '{}', run_id = null, started_at = null where x.drive_binding_id = s.binding_id;
  end if;
  if v_error is not null then perform source.settle_sweep(s, 'failed', null); end if;
  perform ops.release_lease(case when p @> '{"untouched": true}'
    then (select j.due_at from ops.job j where j.job_id = access.ctx_principal()) else ops.clock_now() end, v_error);
  return '{"outcome": "paused"}';
end $$;

-- p: reason, with path (the way up as far as it was allowed or found) or location. The selected folder lies in an excluded
-- one, it is gone itself, its way up to the root of the drive cannot be followed, or it holds a special location that nobody decided on.
-- Nothing more of it is read until a person has looked at it. An unknown location is a question to the owner of the source.
create function api.stop_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  v_reason text := p ->> 'reason';
begin
  perform access.require_route('job:drive_sweep');
  if v_reason is null or v_reason not in ('excluded', 'incomplete_ancestry', 'root_gone', 'unknown_location')
     or (v_reason = 'unknown_location') <> (p ->> 'location' is not null) then
    raise exception 'unknown reason' using errcode = '22023';
  end if;
  -- The version of the source changes too, so its row is locked first and in one step.
  perform 1 from source.connection c join source.drive_binding b using (tenant_id, connection_id) join ops.job j on j.object_id = b.drive_binding_id
  where j.job_id = access.ctx_principal() for update of c;
  s := source.current_sweep();
  if s.active then
    if v_reason = 'excluded' then
      update source.drive_binding b set root_chain = array(select x from jsonb_array_elements_text(p -> 'path') with ordinality t(x, n)
        where n > 1 and x <> s.drive_ref order by n) where b.drive_binding_id = s.binding_id;
    elsif v_reason = 'unknown_location' then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, source_ref, next_action, owner_account_id, health_subject_id)
      select access.ctx_tenant(), 'unknown_location', 'drive_binding', s.binding_id, s.connection_id, p ->> 'location', 'review.source_folder',
             c.owner_account_id, s.marker from source.connection c where c.connection_id = s.connection_id
      on conflict do nothing;
    end if;
    -- A folder that is deleted or in the trash takes its files along (rule 8). One that only cannot be followed keeps them.
    update source.drive_binding b set state = 'unverified', root_gone_at = case when v_reason = 'root_gone' then ops.clock_now() end
    where b.drive_binding_id = s.binding_id;
    perform source.settle_sweep(s, 'failed', null);
  end if;
  perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
  return '{"outcome": "stopped"}';
end $$;

grant execute on function source.classes_of(uuid, uuid, text, boolean), source.ruled(uuid, uuid, text, text),
  source.set_classes(uuid, uuid, text[]), source.keep_version(), source.keep_binding(), source.keep_boundary(), source.follow_policy(),
  source.follow_rules(), source.current_sweep(), source.next_due(source.sweep, timestamptz), source.settle_sweep(source.sweep, text, timestamptz),
  api.begin_sweep(jsonb), api.record_page(jsonb), api.pause_sweep(jsonb), api.stop_sweep(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Readers and answers that know the new states
------------------------------------------------------------------------------------------------------------------------

-- Three functions change in one place each, in the definition that the database holds. A disconnected account now also
-- takes the evidence away, and the answer about an original keeps naming the connection as the reason. An unknown location
-- counts as a processing failure, and its line is answered with a rule and not closed by hand.
do $$
declare
  r record;
  v_text text;
begin
  for r in select * from (values
      ('api.open_original(jsonb)', $q$when r.availability in ('revoked', 'suppressed') or$q$,
       $q$when r.state = 'disconnected' then '{"outcome": "disconnected"}'
    when r.availability in ('revoked', 'suppressed') or$q$),
      ('life.record_buckets(timestamptz, text)', $q$'partial_read', 'marked_urgent_unplaced')$q$, $q$'partial_read', 'marked_urgent_unplaced', 'unknown_location')$q$),
      ('api.close_exception(jsonb)', $q$then return '{"outcome": "not_found"}'; end if;$q$, $q$then return '{"outcome": "not_found"}'; end if;
  if x.kind = 'unknown_location' then return '{"outcome": "invalid", "issues": [{"path": ["id"], "reason": "issue.not_allowed"}]}'; end if;$q$)) x (name, was, becomes)
  loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '%: the text is not in one place', r.name; end if;
    execute replace(v_text, r.was, r.becomes);
  end loop;
end $$;
