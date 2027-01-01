-- PA-01: what a person says about a file of an Inbox (API contract 05B, Data Design 08, A file that waits in a general
-- Inbox, rules 3, 4 and 6, and Folders, rule 12), and the list of the files that wait.

set local role aidar_ddl;

-- The answer "health" marks the file and what rests on it, so the route takes the lock of the markers alone from the start.
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;
select ops.swap_text('access.marking_routes()', $q$array['rest:setHealthMarker', $q$, $q$array['rest:setHealthMarker', 'rest:decideIntake', 'mcp:submit_findings', $q$);
drop function ops.swap_text(regprocedure, text, text);

/* The state of an entry as a person reads it. */
create function source.entry_state(p_state text, p_reason text, p_until timestamptz, p_now timestamptz) returns text
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select case when p_state = 'closed' then 'complete' when p_state = 'partial' then 'partly_read'
    when p_state = 'claimed' and p_until > p_now then 'processing'
    when p_state = 'hold' then case when p_reason in ('owner_needed', 'generated_file') then 'needs_answer' else 'failed' end
    else 'received' end
$$;

grant execute on function ops.clock_now() to aidar_ctx;
grant create on schema source to aidar_ctx;     -- only until the function is there
set local role aidar_ctx;

/*
 * The answer about a file, for a row that the caller has read and may write. p_subject: whose the file is. A reading that
 * runs ends, because the rights for the file may be others now. What could not be read, or only in part, stays so.
 */
create function source.answer_entry(p_intake uuid, p_answer text, p_subject uuid) returns source.intake
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  i source.intake;
  v_item  uuid;
  v_inbox uuid;
  v_state text;
begin
  if access.ctx_kind() is distinct from 'user' then raise exception 'only a person answers' using errcode = '42501'; end if;
  select * into strict i from source.intake x where x.tenant_id = c_tenant and x.intake_id = p_intake for update;
  select r.drive_item_id into strict v_item from source.item_revision r where r.tenant_id = c_tenant and r.item_revision_id = i.item_revision_id;
  if p_answer = 'not_to_read' then
    update source.intake x set state = 'closed', closed_as = 'skipped', declined_at = ops.clock_now(), held_reason = null, question = null,
      lease_verifier = null, lease_expires_at = null, leased_by = null, row_version = x.row_version + 1
    where x.tenant_id = c_tenant and x.intake_id = p_intake returning * into i;
    return i;
  end if;
  v_state := case when i.state = 'claimed' or i.question is not null and (p_answer = 'original') = (i.question = 'original') then 'waiting_for_processor' else i.state end;
  if p_answer = 'sort' then
    -- A health folder does not ask again about a file that a person sorted.
    select f.folder_binding_id into v_inbox from source.folder_binding f
    where f.tenant_id = c_tenant and f.folder_binding_id = i.folder_binding_id and f.health_subject_id is not null;
    perform source.own_file(v_item, null);
  end if;
  update source.intake x set subject_id = coalesce(p_subject, x.subject_id), moved_to = coalesce(x.moved_to, v_inbox), state = v_state,
    question = case when v_state = 'hold' then x.question end, held_reason = case when v_state = 'hold' then x.held_reason end,
    lease_verifier = null, lease_expires_at = null, leased_by = null, row_version = x.row_version + 1
  where x.tenant_id = c_tenant and x.intake_id = p_intake returning * into i;
  if i.state = 'waiting_for_processor' and exists (select 1 from source.filing y where y.tenant_id = c_tenant and y.item_revision_id = i.item_revision_id) then
    update source.intake x set state = 'closed', closed_as = 'filed' where x.tenant_id = c_tenant and x.intake_id = p_intake returning * into i;
  end if;
  return i;
end $$;
revoke all on function source.answer_entry(uuid, text, uuid) from public;
grant execute on function source.answer_entry(uuid, text, uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema source from aidar_ctx;

grant execute on function ops.full_rights() to aidar_app;
create function api.decide_intake(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'decide_intake';
  c_answer    constant text := p -> 'input' ->> 'answer';
  c_subject   constant uuid := (p -> 'input' ->> 'subject')::uuid;
  c_health    constant boolean := (p -> 'input' ->> 'health')::boolean;
  v_earlier jsonb;
  v_marked  jsonb;
  v_persons uuid[];
  v_item    uuid;
  v_folder  uuid;
  m record;
  i source.intake;
begin
  perform access.require_route('rest:decideIntake');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select n.intake_id, n.row_version, n.state, n.closed_as, n.question, n.item_revision_id, n.health_subject_id, n.health_also
    into i.intake_id, i.row_version, i.state, i.closed_as, i.question, i.item_revision_id, i.health_subject_id, i.health_also
  from source.intake n where n.intake_id::text = p ->> 'id' for update;
  if not found then
    perform 1 from source.intake n where n.intake_id::text = p ->> 'id';
    if found then return ops.not_changeable(c_operation, 'intake'); end if;
    return '{"outcome": "not_found"}';
  end if;
  if i.row_version <> (p -> 'input' ->> 'expected_version')::integer then
    return ops.stale(i.row_version, '{}');     -- the page reads the list again
  end if;
  -- A named file that everybody saw before has the marker on its entry alone.
  select d.drive_item_id, d.drive_binding_id, ops.marker_key(null, array_remove(d.health_subject_id || d.health_also || i.health_subject_id || i.health_also, null)) into v_item, v_folder, v_persons
  from source.item_revision r join source.drive_item d on d.drive_item_id = r.drive_item_id where r.item_revision_id = i.item_revision_id;
  if exists (select 1 from source.item_revision r join source.item_revision o on o.item_revision_id = i.item_revision_id
      join source.intake n on n.item_revision_id = r.item_revision_id where r.drive_item_id = v_item and r.revision_no > o.revision_no) then
    return ops.issue('["id"]', 'issue.not_allowed');                -- a newer revision stands for the file
  end if;

  if c_answer = 'not_to_read' then
    if i.state = 'closed' then return ops.issue('["answer"]', 'issue.no_question'); end if;
  elsif c_answer = 'original' then
    if i.question is distinct from 'original' then return ops.issue('["answer"]', 'issue.no_question'); end if;
  else
    if c_subject is null then return ops.issue('["subject"]', 'issue.owner_needed'); end if;
    if c_health is null then return ops.issue('["health"]', 'issue.owner_needed'); end if;
    if not exists (select 1 from access.subject s where s.subject_id = c_subject) then return ops.issue('["subject"]', 'issue.not_allowed'); end if;
    -- Both rights for everybody whom the file concerns now, so that nothing is changed in part.
    if not v_persons <@ ops.full_rights() then return ops.not_changeable(c_operation, 'intake'); end if;
    if c_health then
      if i.health_subject_id is not null then perform ops.mark_health('source.intake', i.intake_id, c_subject, true); end if;
      v_marked := ops.mark_health('source.drive_item', v_item, c_subject, true);
      if v_marked ->> 'outcome' <> 'done' then return ops.not_changeable(c_operation, 'intake'); end if;
    else
      -- The evidence and the entries of a file are the file itself. A record that was made from it keeps its marker until a person clears that one.
      for m in select t.name, t.id, x.person from unnest(v_persons) x (person) cross join lateral (
          select 1 as n, 'source.drive_item'::regclass as name, d.drive_item_id as id from source.drive_item d
            where d.drive_item_id = v_item and x.person = any (d.health_subject_id || d.health_also)
          union all select 2, 'source.evidence', e.evidence_id from source.evidence e join source.item_revision r on r.item_revision_id = e.item_revision_id
            where r.drive_item_id = v_item and x.person = any (e.health_subject_id || e.health_also)
          union all select 3, 'source.intake', n.intake_id from source.intake n join source.item_revision r on r.item_revision_id = n.item_revision_id
            where r.drive_item_id = v_item and x.person = any (n.health_subject_id || n.health_also)) t order by x.person, t.n loop
        v_marked := ops.clear_health(m.name, m.id, m.person);
        if v_marked ->> 'outcome' <> 'done' then raise exception 'the marker of a file was not taken away: %', v_marked ->> 'outcome'; end if;
      end loop;
    end if;
  end if;
  i := source.answer_entry(i.intake_id, c_answer, c_subject);
  -- After the answer about a move the newer revisions of the file are read at once, not at the next slot.
  if c_answer = 'sort' and v_folder is not null then perform ops.hasten_sweeps(array[v_folder, (select f.drive_binding_id from source.folder_binding f where f.folder_binding_id = i.moved_to)]); end if;
  perform ops.audit(c_operation, 'intake', i.intake_id, 'committed', c_answer, i.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('intake_id', i.intake_id, 'row_version', i.row_version,
    'disposition', case c_answer when 'sort' then 'sorted' else c_answer end, 'state', source.entry_state(i.state, i.held_reason, i.lease_expires_at, ops.clock_now()),
    'concerns_health_of', i.health_subject_id), i.health_subject_id);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The list
------------------------------------------------------------------------------------------------------------------------

/* What a file ended as: the event that it made, or else the filed document. Only what the caller may read. */
create function source.filed_as(p_item uuid) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(
    (select jsonb_build_object('kind', 'event', 'id', x.event_id) from source.item_revision r join source.evidence e on e.item_revision_id = r.item_revision_id
      join life.event_evidence x on x.evidence_id = e.evidence_id where r.drive_item_id = p_item order by r.revision_no desc, x.event_id limit 1),
    (select jsonb_build_object('kind', 'document', 'id', f.filing_id) from source.item_revision r join source.filing f on f.item_revision_id = r.item_revision_id
      where r.drive_item_id = p_item order by r.revision_no desc limit 1))
$$;

/* The folders into which a file can be put, and whether that can be done now. */
create function source.inbox_folders(p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('folder_binding_id', f.folder_binding_id, 'row_version', c.row_version,
      'label', case when o.own then b.label end, 'source_alias', case when o.own then c.account_alias end, 'provider', c.provider,
      'destination', f.logical_destination, 'person', f.health_subject_id, 'state', case when c.state in ('disconnected', 'expired') then 'suspended' when c.state <> 'active' then c.state else b.state end,
      'stopped_by', b.stopped_by,
      'unverified_since', case when c.state <> 'active' then coalesce(k.verified_at, c.state_since)
        when k.last_outcome is distinct from 'completed' or k.verified_at < s.due then coalesce(k.verified_at, c.state_since) end,
      'last_check', case when k.last_outcome is not null then jsonb_build_object('at', k.last_outcome_at, 'outcome', k.last_outcome,
        'new_files', (select count(*) from source.intake i where i.folder_binding_id = f.folder_binding_id and i.recorded_at between k.started_at and k.last_outcome_at)) end,
      'upload', case when not o.own or c.provider <> 'google_drive' then 'provider'
        when f.health_subject_id <> all (access.ctx_subjects('health.write')) then 'no_health_right'
        when c.state = 'paused' or b.state = 'paused' then 'paused'
        when c.state <> 'active' or b.state <> 'active' or b.stopped_by is not null or (b.root_item_ref || b.root_chain) && source.ruled(c.tenant_id, c.connection_id, b.drive_ref, 'exclude') then 'stopped'
        else 'available' end,
      'open_uploads', (select count(*) from source.upload u where u.folder_binding_id = f.folder_binding_id and u.account_id = access.ctx_actor()
        and u.state in ('opening', 'open') and u.expires_at > p_now))
    order by not o.own, f.logical_destination, b.label collate "C", f.folder_binding_id), '[]')
  from source.folder_binding f join source.drive_binding b on b.drive_binding_id = f.drive_binding_id join source.connection c on c.connection_id = f.connection_id
  cross join lateral (select c.owner_account_id = access.ctx_actor() as own) o
  left join source.scan_checkpoint k on k.drive_binding_id = b.drive_binding_id
  cross join lateral (                                 -- the last planned reading whose time to spare is over
    select max(t.at) as due from source.coverage v cross join generate_series(-2, 0) d cross join unnest(v.slot_times) x
    cross join lateral (select ((p_now at time zone access.ctx_zone())::date + d + x) at time zone access.ctx_zone() as at) t
    where v.connection_id = c.connection_id and v.folder_class = 'drive_inbox' and v.mode = 'slot' and t.at >= v.slots_from and t.at + make_interval(mins => v.grace_minutes) <= p_now) s
  where f.state = 'active' and b.state <> 'removed' and c.state <> 'removed' and f.logical_destination <> 'exchange_b'
$$;

create function api.get_inbox(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_now   constant timestamptz := ops.clock_now();
  c_today constant date := (c_now at time zone access.ctx_zone())::date;
  c_from  constant timestamptz := (c_today - 6)::timestamp at time zone access.ctx_zone();
  c_size  constant integer := 50;
  c_open  constant boolean := p ->> 'group' = 'open';
  c_file  constant uuid := (select r.drive_item_id from source.intake i join source.item_revision r on r.item_revision_id = i.item_revision_id where i.intake_id::text = p ->> 'intake_id');
  v_rows  jsonb;
  v_count jsonb;
  v_next  text;
  v_known boolean;
begin
  perform access.require_route('rest:getInbox');
  with entry as materialized (                         -- the newest entry of each file, and only what the caller may see
    select distinct on (d.drive_item_id) i.intake_id, d.drive_item_id, source.entry_state(i.state, i.held_reason, i.lease_expires_at, c_now) as state
    from source.intake i join source.item_revision r on r.item_revision_id = i.item_revision_id join source.drive_item d on d.drive_item_id = r.drive_item_id
    where d.removed_at is null
    order by d.drive_item_id, r.revision_no desc
  ), seen as materialized (
    select e.state, e.drive_item_id, i.intake_id, i.row_version, i.folder_binding_id, i.held_reason, i.question, i.moved_to, i.named_by, i.named_at, i.owner_account_id,
      i.health_subject_id, i.closed_as, i.closed_at, i.recorded_at, r.revision_no, r.name_label, r.digest, c.state as source_state, v.evidence_id
    from entry e join source.intake i on i.intake_id = e.intake_id join source.item_revision r on r.item_revision_id = i.item_revision_id
    join source.drive_item d on d.drive_item_id = e.drive_item_id join source.connection c on c.connection_id = d.connection_id
    left join source.evidence v on v.item_revision_id = i.item_revision_id and v.availability = 'available'
    where c.state <> 'removed' and (v.evidence_id is not null or c.state <> 'active')
  ), after as (                                        -- the cursor names the last file, also when somebody answered it in between
    select s.intake_id, s.recorded_at, s.closed_at from seen s where 'i1.' || s.intake_id = p ->> 'cursor' and (c_open or s.closed_at is not null)
  ), page as (
    select s.*, count(*) over () as total from seen s left join after a on true
    where case when p ->> 'intake_id' is not null then s.drive_item_id = c_file when c_open then s.state <> 'complete' else s.state = 'complete' and s.closed_at >= c_from end
      and (a.intake_id is null or case when c_open then (s.recorded_at, s.intake_id) > (a.recorded_at, a.intake_id)
        else s.closed_at < a.closed_at or s.closed_at = a.closed_at and s.intake_id > a.intake_id end)
    order by case when c_open then s.recorded_at end, s.closed_at desc, s.intake_id limit c_size
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('intake_id', s.intake_id, 'row_version', s.row_version, 'name', s.name_label,
        'folder_binding_id', s.folder_binding_id, 'destination', f.logical_destination, 'person', s.health_subject_id,
        'unsorted', s.owner_account_id is not null or s.question = 'whose' is true, 'private', s.owner_account_id is not null,
        'state', s.state, 'held_reason', s.held_reason,
        'next_step', case when s.state = 'complete' then 'none' when s.source_state <> 'active' then 'source' when s.state = 'received' then 'ask_assistant'
          when s.state = 'processing' then 'wait' when s.state = 'partly_read' then 'read_rest' when s.state = 'failed' then 'open_file' else 'answer' end,
        'question', case s.question when 'original' then '{"kind": "original"}'::jsonb
          when 'whose' then jsonb_build_object('kind', 'whose', 'named_by', access.own_client_name(s.named_by), 'named_at', s.named_at)
          when 'moved' then (select jsonb_build_object('kind', 'moved', 'to_folder', b.label, 'to_person', m.health_subject_id)
            from source.folder_binding m join source.drive_binding b on b.drive_binding_id = m.drive_binding_id where m.folder_binding_id = s.moved_to) end,
        'evidence', s.evidence_id, 'revision', s.revision_no,
        'duplicate_of', case when s.closed_as = 'duplicate' then (select jsonb_build_object('intake_id', o.intake_id, 'name', r.name_label)
          from source.item_revision r join source.intake o on o.item_revision_id = r.item_revision_id
          where r.digest = s.digest and r.drive_item_id <> s.drive_item_id and o.closed_as in ('filed', 'event_entry', 'open_item', 'no_action') order by o.recorded_at limit 1) end,
        'filed_as', case when s.closed_as in ('filed', 'event_entry', 'open_item') then source.filed_as(s.drive_item_id) end,
        'received_at', s.recorded_at)
      order by case when c_open then s.recorded_at end, s.closed_at desc, s.intake_id), '[]')
    from page s left join source.folder_binding f on f.folder_binding_id = s.folder_binding_id),
    (select jsonb_build_object('from', c_today - 6, 'to', c_today, 'counts', jsonb_object_agg(k, (select count(*) from seen s where s.state = k and s.recorded_at >= c_from)))
      from unnest('{received, processing, needs_answer, partly_read, failed, complete}'::text[]) k),
    (select 'i1.' || (array_agg(s.intake_id order by case when c_open then s.recorded_at end desc, s.closed_at, s.intake_id desc))[1] from page s having max(s.total) > c_size),
    p ->> 'cursor' is null or exists (select 1 from after)
  into v_rows, v_count, v_next, v_known;
  if not v_known then return '{"outcome": "stale_cursor"}'; end if;
  return ops.frame(c_now, jsonb_build_object('group', p ->> 'group', 'items', v_rows, 'period_counts', v_count, 'bindings', source.inbox_folders(c_now))) || jsonb_build_object('next_cursor', v_next);
end $$;

/* The page of one Inbox folder at its provider, for the owner of its source. */
create function api.open_inbox(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'open_inbox';
  v_folder uuid;
  v_person uuid;
  r record;
begin
  perform access.require_route('rest:openInbox');
  select f.folder_binding_id as id, f.health_subject_id as person, ops.marker_key(f.health_subject_id, f.health_also) as persons,
    c.state, c.provider, b.root_item_ref as ref, b.stopped_by into r
  from source.folder_binding f join source.drive_binding b on b.drive_binding_id = f.drive_binding_id join source.connection c on c.connection_id = f.connection_id
  where f.folder_binding_id::text = p ->> 'id' and f.state = 'active' and f.logical_destination <> 'exchange_b' and b.state <> 'removed' and c.state <> 'removed'
    and c.owner_account_id = access.ctx_actor();
  if not found then
    perform ops.audit(c_operation, 'folder_binding', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;
  -- Who may only read the health of this person writes nothing about it, so that row names no folder.
  if r.persons <@ ops.full_rights() then v_folder := r.id; v_person := r.person; end if;
  if r.state in ('disconnected', 'expired') then
    perform ops.audit(c_operation, 'folder_binding', v_folder, 'denied', 'disconnected', v_person);
    return '{"outcome": "disconnected"}';
  elsif r.stopped_by = 'root_gone' then
    perform ops.audit(c_operation, 'folder_binding', v_folder, 'denied', 'moved', v_person);
    return '{"outcome": "moved"}';
  end if;
  perform ops.audit(c_operation, 'folder_binding', v_folder, 'committed', null, v_person);
  return jsonb_build_object('outcome', 'open', 'provider', r.provider, 'ref', r.ref);
end $$;

revoke all on function source.entry_state(text, text, timestamptz, timestamptz), source.filed_as(uuid), source.inbox_folders(timestamptz), api.decide_intake(jsonb), api.get_inbox(jsonb), api.open_inbox(jsonb) from public;
grant execute on function source.entry_state(text, text, timestamptz, timestamptz), source.filed_as(uuid), source.inbox_folders(timestamptz), api.decide_intake(jsonb), api.get_inbox(jsonb), api.open_inbox(jsonb) to aidar_app;
