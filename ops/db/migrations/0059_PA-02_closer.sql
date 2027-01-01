-- PA-02: the end of a source has a role of its own (Data Design 04, aidar_closer and its rules 1 to 5).
--
-- Three functions read and end rows that the person who ends a source may not see: source.withdraw, source.end_folders
-- and source.count_evidence. They belonged to aidar_ctx, which answers for every request of every workspace. They move to
-- aidar_closer, which reaches one workspace, writes nothing but an end, and owns nothing else. aidar_ctx loses, in this
-- same transaction, every right on these tables that none of its other functions uses.

------------------------------------------------------------------------------------------------------------------------
-- Who may end what rests on a source
------------------------------------------------------------------------------------------------------------------------

-- The person whose source it is, the sweep of a folder, and the closure of the workspace. Everybody else is refused, and
-- also a request whose context ran out on the way: an end that leaves its evidence open must not go through. Only a login
-- that is not the application, such as the restore, has no context at all. The policies show it no row, so nothing ends
-- here, and the restore computes the scope itself when everything is back (rule 6).
create function source.check_end(p_tenant uuid, p_connection uuid) returns void
language plpgsql stable set search_path = pg_catalog, source, pg_temp as $$
declare
  c constant jsonb := access.ctx();
begin
  if c is null and session_user <> 'aidar_app' then return; end if;
  if (c ->> 'tenant')::uuid is distinct from p_tenant or not coalesce(
       c ->> 'kind' = 'job' and c ->> 'route' in ('job:drive_sweep', 'job:closure')
       or c ->> 'kind' = 'user' and exists (select 1 from source.connection x where x.tenant_id = p_tenant and x.connection_id = p_connection
            and x.owner_account_id = access.ctx_actor()), false) then
    raise exception 'only the owner of a source, its sweep and a closure end what rests on it' using errcode = '42501';
  end if;
end $$;

-- A change of the state of a source takes nothing from the scope unless the source ended. Until now every change of it
-- called for the withdrawal, also that of a mail operator whose sign-in ran out.
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) is distinct from 2 then raise exception '%: % is not in one place', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;
select ops.swap_text('source.follow_policy()',
  $q$if tg_table_name <> 'scope_rule' then perform source.withdraw$q$,
  $q$if tg_table_name in ('drive_binding', 'folder_binding') or tg_table_name = 'connection' and v_row ->> 'state' in ('disconnected', 'removed') then
    perform source.withdraw$q$);
drop function ops.swap_text(regprocedure, text, text);

------------------------------------------------------------------------------------------------------------------------
-- The role: identifiers, references and states of one workspace, and the columns that an end writes
------------------------------------------------------------------------------------------------------------------------

grant usage on schema access, source, ops to aidar_closer;
grant execute on function access.ctx_tenant(), access.ctx_actor(), ops.clock_now(), source.check_end(uuid, uuid), source.classes_of(uuid, uuid, text, boolean), source.set_classes(uuid, uuid, text[]), source.places(uuid, uuid),
  source.look_elsewhere(uuid, uuid) to aidar_closer;

grant select (tenant_id, connection_id, owner_account_id, state, row_version, row_xid), update (row_version) on source.connection to aidar_closer;
grant select (tenant_id, connection_id, drive_binding_id, kind, drive_ref, target_ref, ended_at), update (ended_at) on source.scope_rule to aidar_closer;
grant select (tenant_id, connection_id, drive_binding_id, drive_ref, root_item_ref, root_chain, root_gone_at, stopped_by, state, knowledge_enabled),
  update (state, knowledge_enabled) on source.drive_binding to aidar_closer;
grant select (tenant_id, connection_id, drive_binding_id, state), update (state, state_since) on source.folder_binding to aidar_closer;
grant select (tenant_id, connection_id, drive_item_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, removed_at, last_seen_at),
  update (last_seen_at) on source.drive_item to aidar_closer;
grant select (tenant_id, item_revision_id, drive_item_id) on source.item_revision to aidar_closer;
grant select (tenant_id, connection_id, item_revision_id, availability), update (availability) on source.evidence to aidar_closer;
grant select (tenant_id, drive_binding_id, run_id),
  update (cursor, folder_ref, waiting, run_id, started_at, last_outcome, last_outcome_at, verified_at) on source.scan_checkpoint to aidar_closer;
grant select (tenant_id, connection_id, folder_class, mode),
  update (mode, slot_times, slots_from, verified_through, last_outcome, last_outcome_at) on source.coverage to aidar_closer;
grant select (tenant_id, run_id), update (ended_at, status) on ops.run to aidar_closer;
grant select (tenant_id, kind, object_id, state), update (state, closed_at, closed_reason) on ops.exception to aidar_closer;

-- One policy to read and one to end for each table. What a policy accepts as the new row is an end, and nothing else.
do $$
declare
  r record;
  c_rule constant text := 'tenant_id = (select access.ctx_tenant())';
begin
  for r in select * from (values
      ('source.connection', $q$state in ('disconnected', 'removed')$q$), ('source.scope_rule', 'ended_at is not null'),
      ('source.drive_binding', $q$state = 'removed' and not knowledge_enabled$q$), ('source.folder_binding', $q$state = 'removed'$q$),
      ('source.drive_item', 'last_seen_at is null'), ('source.item_revision', null),
      ('source.evidence', $q$availability in ('revoked', 'suppressed')$q$), ('source.scan_checkpoint', 'run_id is null'),
      ('source.coverage', $q$mode = 'not_connected'$q$), ('ops.run', 'ended_at is not null'), ('ops.exception', $q$state = 'resolved'$q$)) t (name, is_end) loop
    execute format('create policy closer_read on %s for select to aidar_closer using (%s)', r.name, c_rule);
    if r.is_end is not null then
      execute format('create policy closer_end on %s for update to aidar_closer using (%s) with check (%s and %s)', r.name, c_rule, c_rule, r.is_end);
    end if;
  end loop;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What aidar_ctx keeps: for the access list, the gaps of a run, the order of the sweeps, the uploads and failed jobs
------------------------------------------------------------------------------------------------------------------------

set local role aidar_ctx;
grant execute on function access.ctx(), ops.hasten_sweeps(uuid[]) to aidar_closer;
drop function source.withdraw(uuid, uuid), source.end_folders(uuid, uuid), source.count_evidence(uuid, text[]);
set local role aidar_ddl;
revoke execute on function source.set_classes(uuid, uuid, text[]), source.look_elsewhere(uuid, uuid), source.places(uuid, uuid) from aidar_ctx;

do $$
declare r record;
begin
  for r in select p.polname, p.polrelid::regclass as name from pg_policy p join pg_class c on c.oid = p.polrelid
           where p.polroles = array['aidar_ctx'::regrole::oid] and p.polname in ('ctx_read', 'ctx_end')
             and (c.relnamespace = 'source'::regnamespace or p.polrelid in ('ops.run'::regclass, 'ops.exception'::regclass)) loop
    execute format('drop policy %I on %s', r.polname, r.name);
  end loop;
end $$;
revoke all on source.connection, source.scope_rule, source.drive_binding, source.folder_binding, source.drive_item, source.item_revision, source.evidence,
  source.scan_checkpoint, source.coverage, source.upload, ops.run, ops.exception from aidar_ctx;

-- Of a source, its account, kind and state, in all workspaces. access.job_listed asks whether the owner of the source of a
-- job is on the access list, before there is a context, and ops.claim_jobs orders the sweeps of everybody. Fewer rows would
-- let a job run whose owner was taken from the list. access.run_gaps reads the sources of its own workspace there.
grant select (tenant_id, connection_id, owner_account_id, kind, state, health_subject_id) on source.connection to aidar_ctx;
grant select (tenant_id, drive_binding_id, connection_id, state, knowledge_enabled) on source.drive_binding to aidar_ctx;
create policy ctx_read on source.connection for select to aidar_ctx using (true);
create policy ctx_read on source.drive_binding for select to aidar_ctx using (true);
-- The rest of the order of the sweeps, and of the gaps of a run.
grant select (tenant_id, drive_binding_id, state) on source.folder_binding to aidar_ctx;
grant select (tenant_id, drive_binding_id, turn_at) on source.scan_checkpoint to aidar_ctx;
create policy ctx_read on source.folder_binding for select to aidar_ctx using ((select access.ctx_kind()) = 'job_service');
create policy ctx_read on source.scan_checkpoint for select to aidar_ctx using ((select access.ctx_kind()) = 'job_service');
grant select (tenant_id, connection_id, folder_class, mode, slot_times, slots_from, verified_through, slot_outcome, slot_outcome_at, open_failures)
  on source.coverage to aidar_ctx;
create policy ctx_read on source.coverage for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()));

-- The address of an open upload for the person who opened it, and its end: with its folder or the workspace, whoever ends
-- them, and after its time in the daily run, which covers all workspaces.
grant select (tenant_id, upload_id, account_id, folder_binding_id, state, encrypted_address, key_no, expires_at),
  update (state, encrypted_address, key_no, ended_at) on source.upload to aidar_ctx;
create policy ctx_read on source.upload for select to aidar_ctx using (true);
create policy ctx_end on source.upload for update to aidar_ctx using (true) with check (state = 'expired');

-- The line of a job that failed, and its end when the job runs again. ctx_failed of 0042 stays for the line itself.
grant insert (tenant_id, kind, object_kind, object_id, reason, next_action, owner_account_id, health_subject_id),
  select (tenant_id, kind, object_kind, object_id, state), update (state, closed_at, closed_reason) on ops.exception to aidar_ctx;
create policy ctx_read on ops.exception for select to aidar_ctx using (kind = 'job_failed' and object_kind = 'job');
create policy ctx_end on ops.exception for update to aidar_ctx using (kind = 'job_failed' and object_kind = 'job')
  with check (kind = 'job_failed' and object_kind = 'job' and state = 'resolved');

------------------------------------------------------------------------------------------------------------------------
-- The three functions
------------------------------------------------------------------------------------------------------------------------

grant create on schema source to aidar_closer;                            -- only until the functions are there
set local role aidar_closer;

-- Takes the authority from everything that is out of scope now. It never gives any back. That is done by a sweep that
-- has seen the file itself. Without the compiler of the planner, which takes longer here than the statement itself. Each
-- "not in" has a list without null and is looked up by its hash, whatever the planner believes about the number of rows.
-- Written as "not exists" it compared every item with every other one.
create function source.withdraw(p_tenant uuid, p_connection uuid) returns void
language sql security definer set search_path = pg_catalog, source, pg_temp set jit = off as $$
  select source.check_end(p_tenant, p_connection);
  with here as materialized (
    select p.drive_item_id from source.places(p_tenant, p_connection) p
  ), unseen as (
    update source.drive_item i set last_seen_at = null
    where i.tenant_id = p_tenant and i.connection_id = p_connection and i.last_seen_at is not null
      and i.drive_item_id not in (select h.drive_item_id from here h)
  )
  update source.evidence e set availability = 'revoked'
  where e.tenant_id = p_tenant and e.connection_id = p_connection and e.availability in ('available', 'unverified')
    and (exists (select 1 from source.connection c where c.tenant_id = p_tenant and c.connection_id = p_connection
                 and c.state in ('disconnected', 'removed'))
      or e.item_revision_id is not null and e.item_revision_id not in (
        select r.item_revision_id from source.item_revision r
        where r.tenant_id = p_tenant and r.drive_item_id in (select h.drive_item_id from here h)))
$$;

-- Ends every folder of a source that ended, in both of its purposes. A new connection starts with no folder.
create function source.end_folders(p_tenant uuid, p_connection uuid) returns void
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
begin
  perform source.check_end(p_tenant, p_connection);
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
  select source.check_end(access.ctx_tenant(), p_connection);
  select count(*) from source.evidence e
  where e.tenant_id = access.ctx_tenant() and e.connection_id = p_connection and e.availability = any (p_states)
$$;
revoke execute on function source.withdraw(uuid, uuid), source.end_folders(uuid, uuid), source.count_evidence(uuid, text[]) from public;
grant execute on function source.withdraw(uuid, uuid), source.end_folders(uuid, uuid), source.count_evidence(uuid, text[]) to aidar_app;
set local role aidar_ddl;
revoke create on schema source from aidar_closer;
