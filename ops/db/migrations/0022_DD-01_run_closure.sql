-- Step DD-01: a run is closed without gaps only when every source of the account was read, also one that carries a health
-- marker (Data Design section 08, Who writes a coverage row, rule 8). Until now the test saw only what the client may see:
-- a client without the right to a health source got "closed" although that source was not read, and one with the right
-- never got it, because the run keeps no trace of such a source.

grant usage on schema source to aidar_ctx;
grant select on source.connection, source.coverage to aidar_ctx;
create policy ctx_read on source.connection for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()));
create policy ctx_read on source.coverage for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()));

grant create on schema access to aidar_ctx;
set local role aidar_ctx;
-- Yes or no over every mail and calendar source of the account of the caller. It names none of them.
create function access.run_is_whole(p_kind text, p_slot timestamptz, p_slot_time time, p_coverage jsonb) returns boolean
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select access.ctx_allows('source.read') and case p_kind
    -- Each folder has a completed report for this slot, and nothing before the slot is left unread. The report of a health
    -- source is not in the run, so its own row answers: a later report that failed leaves the slot with gaps.
    when 'mail_slot' then not exists (
      select 1 from source.coverage v join source.connection c on (c.tenant_id, c.connection_id) = (v.tenant_id, v.connection_id)
      where c.state = 'active' and c.owner_account_id = access.ctx_actor() and c.kind in ('mail', 'calendar')
        and v.mode = 'slot' and p_slot_time = any (v.slot_times) and v.slots_from <= p_slot
        and (coalesce(v.verified_through < p_slot, true)
          or coalesce(p_coverage -> (c.connection_id || '/' || v.folder_class) ->> 'outcome', '') <> 'completed'
            and (c.health_subject_id is null or v.last_outcome is distinct from 'completed' or coalesce(v.last_outcome_at < p_slot, true))))
    when 'mail_event' then not exists (
      select 1 from source.coverage v join source.connection c on (c.tenant_id, c.connection_id) = (v.tenant_id, v.connection_id)
      where c.owner_account_id = access.ctx_actor() and v.mode = 'event' and v.open_failures > 0)
    else false end
$$;
grant execute on function access.run_is_whole(text, timestamptz, time, jsonb) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

create or replace function api.close_run(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'close_run';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_kind    text := i -> 'run' ->> 'kind';
  v_date    date := (i -> 'run' ->> 'local_date')::date;
  v_time    time := (i -> 'run' ->> 'local_time')::time;
  v_earlier jsonb;
  v_whole   boolean;
  r ops.run;
begin
  perform access.require_route('mcp:close_run');
  if not access.hold_writer(v_kind) then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  v_zone := access.ctx_zone();
  if v_kind = 'mail_slot' and v_time is null then return ops.issue('["run", "local_time"]', 'issue.missing'); end if;
  if (v_date + coalesce(v_time, '00:00')) at time zone v_zone > v_now then return ops.issue('["run", "local_date"]', 'issue.out_of_range'); end if;
  if v_kind = 'mail_slot' and access.ctx_allows('source.read') and not exists (
      select 1 from source.coverage v join source.connection c on c.connection_id = v.connection_id
      where c.owner_account_id = access.ctx_actor() and v.mode = 'slot' and v_time = any (v.slot_times)) then
    return ops.issue('["run", "local_time"]', 'issue.not_allowed');
  end if;
  if exists (select 1 from jsonb_each_text(i -> 'evidence') e where e.value::timestamptz > v_now + interval '5 minutes') then
    return ops.issue('["evidence"]', 'issue.out_of_range');
  end if;

  -- What an earlier client of the account began is not this one's to close. It stays without closure and is shown so.
  if exists (select 1 from ops.run x where x.origin = 'operator' and x.kind = v_kind and x.slot_local_date = v_date
        and x.slot_local_time is not distinct from v_time and x.owner_account_id = access.ctx_actor()
      having not bool_or(x.client_grant_id = access.ctx_principal())) then
    perform ops.audit(c_operation, 'run', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;
  insert into ops.run (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
    values (access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), 'personal', v_kind, case v_kind when 'mail_event' then 'event' else 'schedule' end, 'operator', v_date, v_time, v_zone)
    on conflict do nothing;
  select * into strict r from ops.run x where x.origin = 'operator' and x.client_grant_id = access.ctx_principal() and x.kind = v_kind
    and x.slot_local_date = v_date and x.slot_local_time is not distinct from v_time for update;
  if r.ended_at is not null then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;

  v_whole := access.run_is_whole(v_kind, (v_date + v_time) at time zone v_zone, v_time, r.coverage);                                          -- PA-03 stores the edition that a brief is closed against
  update ops.run x set ended_at = v_now, status = case when v_whole then 'complete' else 'partial' end, outputs = i -> 'evidence' where x.run_id = r.run_id;
  perform ops.audit(c_operation, 'run', r.run_id, 'committed', v_kind);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('run_id', r.run_id, 'state', case when v_whole then 'closed' else 'closed_with_gaps' end));
end $$;
