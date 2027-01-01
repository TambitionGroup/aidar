-- Step XO-01: what an operator learns before it reads and when its run is over (External Operator Contracts 03, API 07,
-- Data Design 05 Source state behind a count and 08 Who writes a coverage row).
-- 1. get_context names the messages that were not read, with the number of the next attempt, the place where a first
--    range starts, and the folders that a client may claim from.
-- 2. A first range moves the boundary only when it starts at the time at which the source was connected, or earlier.
-- 3. close_run says what is missing. A source that lost its connection counts as missing.
-- 4. A count is judged by the folder classes that it rests on. A calendar that nobody reads leaves the mail count alone.

------------------------------------------------------------------------------------------------------------------------
-- Columns and rows
------------------------------------------------------------------------------------------------------------------------

alter table ops.exception add column last_attempt integer check (last_attempt >= 1);     -- of a message that was not read
grant insert (last_attempt), update (last_attempt) on ops.exception to aidar_app;
grant select (last_attempt) on ops.exception to aidar_export;

-- From when on a source must have been read. A row that was made without it takes the time at which its source was
-- connected. Forced row security would hide the rows of every workspace from this statement.
alter table source.connection no force row level security;
alter table source.coverage no force row level security;
update source.coverage v set slots_from = c.state_since
from source.connection c
where (c.tenant_id, c.connection_id) = (v.tenant_id, v.connection_id) and c.kind in ('mail', 'calendar')
  and v.mode <> 'not_connected' and v.slots_from is null;
alter table source.coverage force row level security;
alter table source.connection force row level security;

-- A client that may only add to a person's health finds the folder that it claims from: the row names a place, a kind and
-- that person. The source, the selected folder and every file stay closed to it.
create policy own_destination on source.folder_binding for select to aidar_app
  using (tenant_id = (select access.ctx_tenant()) and (select access.ctx_kind()) = 'client' and (select access.ctx_allows('source.read'))
    and state = 'active' and health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[]));

------------------------------------------------------------------------------------------------------------------------
-- The state of the sources
------------------------------------------------------------------------------------------------------------------------

drop function source.expected_sources(timestamptz, text);

-- One row for each source, as before. What it feeds depends on its folder classes, and each part is judged by its own:
-- the calendar class decides the agenda, every other class the mail or the files. gap is null only when every part is
-- verified, and gap_affects is what the gap leaves unknown.
create function source.expected_sources(p_at timestamptz, p_zone text)
returns table (connection_id uuid, source_alias text, kind text, gap text, unverified_since timestamptz,
  flips_at timestamptz, verified_through timestamptz, event_only boolean, last_event_at timestamptz, affects text[],
  gap_affects text[], calendar_through timestamptz)
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with slot as (
    select v.connection_id, v.folder_class, s.at, s.at + make_interval(mins => v.grace_minutes) as ends
    from source.coverage v
    cross join generate_series((p_at at time zone p_zone)::date - 3, (p_at at time zone p_zone)::date + 1, interval '1 day') d
    cross join unnest(v.slot_times) t
    cross join lateral (select (d::date + t) at time zone p_zone as at) s
    where v.mode = 'slot' and s.at >= v.slots_from
  ), tested as (
    select v.connection_id, v.folder_class = 'calendar' as calendar, v.mode, v.verified_through, v.last_event_at,
      case when v.last_outcome is null then 'never_checked'
           when v.last_outcome <> 'completed' or v.open_failures > 0 then 'delayed'
           when v.mode = 'slot' and exists (select 1 from slot s
             where s.connection_id = v.connection_id and s.folder_class = v.folder_class and s.ends <= p_at
               and (v.verified_through is null or s.at > v.verified_through)) then 'delayed' end as gap,
      (select min(s.ends) from slot s
       where s.connection_id = v.connection_id and s.folder_class = v.folder_class and s.ends > p_at
         and (v.verified_through is null or s.at > v.verified_through)) as flips_at
    from source.coverage v where v.mode in ('slot', 'event')
  ), part as (                                     -- what a source feeds, also when no row of it is tested
    select c.connection_id, false as calendar, case c.kind when 'mail' then array['processing_failures', 'needs_attention', 'mail']
      else array['processing_failures', 'needs_attention'] || case when exists (
        select 1 from source.coverage i where i.connection_id = c.connection_id and i.folder_class = 'drive_inbox')
        then array['inbox'] else '{}' end end as affects
    from source.connection c where c.kind in ('mail', 'drive')
    union all
    select c.connection_id, true, array['agenda_today', 'next_appointment'] from source.connection c
    where c.kind = 'calendar' or c.kind = 'mail' and exists (select 1 from source.coverage i
      where i.connection_id = c.connection_id and i.folder_class = 'calendar' and i.mode <> 'not_connected')
  ), judged as (
    select p.connection_id, p.calendar, p.affects,
      case when c.state = 'suspended' then 'not_permitted' when c.state = 'unverified' then 'never_checked' when c.state <> 'active' then c.state
           when count(t.connection_id) = 0 then 'never_checked' when bool_or(t.gap = 'delayed') then 'delayed'
           when bool_or(t.gap = 'never_checked') then 'never_checked' end as gap,
      min(t.verified_through) as verified_through, min(t.flips_at) as flips_at,
      coalesce(bool_and(t.mode = 'event'), false) as event_only, max(t.last_event_at) as last_event_at
    from part p join source.connection c on c.connection_id = p.connection_id
    left join tested t on t.connection_id = p.connection_id and t.calendar = p.calendar
    group by p.connection_id, p.calendar, p.affects, c.state
  )
  select c.connection_id, c.account_alias, c.kind,
    case when bool_or(j.gap = 'delayed') then 'delayed' else min(j.gap) end,
    case when bool_and(j.gap is null) then null when c.state <> 'active' then c.state_since
         else min(j.verified_through) filter (where j.gap is not null) end,
    min(j.flips_at) filter (where j.gap is null),
    min(j.verified_through), coalesce(bool_or(j.event_only) filter (where not j.calendar), false), max(j.last_event_at),
    (select array_agg(x.a) from part p cross join unnest(p.affects) x (a) where p.connection_id = c.connection_id),
    (select coalesce(array_agg(x.a), '{}') from judged g cross join unnest(g.affects) x (a) where g.connection_id = c.connection_id and g.gap is not null),
    min(j.verified_through) filter (where j.calendar and j.gap is null)
  from source.connection c join judged j on j.connection_id = c.connection_id
  where c.state <> 'removed' and c.kind in ('mail', 'calendar', 'drive')
  group by c.connection_id, c.account_alias, c.kind, c.state, c.state_since
$$;

create or replace function source.expected_json(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('ref', e.connection_id, 'alias', e.source_alias, 'kind', e.kind, 'gap', e.gap,
    'since', e.unverified_since, 'affects', e.affects, 'gap_affects', e.gap_affects, 'event_only', e.event_only, 'last_event_at', e.last_event_at,
    'flips_at', e.flips_at, 'verified_through', e.verified_through, 'calendar_through', e.calendar_through)), '[]')
  from source.expected_sources(p_at, p_zone) e
$$;
grant execute on function source.expected_sources(timestamptz, text) to aidar_app;

-- The functions that read these rows take the part that the gap is about, no longer the whole source.
do $$
declare
  r record;
  v_text text;
begin
  for r in select * from (values
      ('source.coverage_of(jsonb)', $q$x -> 'affects' as affects$q$, $q$x -> 'gap_affects' as affects$q$),
      ('source.coverage_of(jsonb)', $q$s.event_only and s.gap is null$q$, $q$s.event_only and not s.affects ? 'mail'$q$),
      ('source.count_of(bigint, text, jsonb)', $q$x -> 'affects' ? p_bucket and x ->> 'gap' is not null$q$, $q$x -> 'gap_affects' ? p_bucket$q$),
      ('life.next_appointment(timestamptz, text, jsonb)', $q$bool_and(x ->> 'gap' is null and x ->> 'verified_through' is not null) then min((x ->> 'verified_through')::timestamptz)$q$,
        $q$bool_and(x ->> 'calendar_through' is not null) then min((x ->> 'calendar_through')::timestamptz)$q$),
      ('life.next_appointment(timestamptz, text, jsonb)', $q$where x ->> 'kind' = 'calendar'$q$, $q$where x -> 'affects' ? 'next_appointment'$q$)) x (name, was, becomes) loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '%: the text is not in one place', r.name; end if;
    execute replace(v_text, r.was, r.becomes);
  end loop;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What a run has not read
------------------------------------------------------------------------------------------------------------------------

-- The messages of one folder that wait for another attempt, the one that waited longest first. The number names all.
create function source.open_messages(p_connection uuid, p_folder text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with line as (
    select x.source_ref, x.first_seen, x.last_seen, coalesce(x.last_attempt, 1) + 1 as next from ops.exception x
    where x.state = 'open' and x.connection_id = p_connection and x.object_kind = p_folder and x.kind in ('failed_read', 'held_read', 'partial_read')
  )
  select jsonb_build_object('total', (select count(*) from line), 'messages', (select coalesce(jsonb_agg(jsonb_build_object(
      'message_ref', l.source_ref, 'first_seen', l.first_seen, 'last_attempt_at', l.last_seen, 'next_attempt', l.next) order by l.last_seen, l.source_ref), '[]')
    from (select * from line order by last_seen, source_ref limit 50) l))
$$;
grant execute on function source.open_messages(uuid, text) to aidar_app;

-- Every folder of the account of the caller that a run had to read and did not, also of a source that the caller may not
-- see. A source with a health marker gives a row without its name, and so does a run that cannot be judged. No row means
-- that the run is whole. A source that is expired, paused or not verified was not read. One that was disconnected is not
-- expected any more.
drop function access.run_is_whole(text, timestamptz, time, jsonb);
grant create on schema access to aidar_ctx;
set local role aidar_ctx;
create function access.run_gaps(p_kind text, p_slot timestamptz, p_slot_time time, p_coverage jsonb)
returns table (connection_id uuid, folder_class text, messages boolean)
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select case when s.health_subject_id is null then s.connection_id end, case when s.health_subject_id is null then s.folder_class end, g.messages
  from (select c.state, c.health_subject_id, v.connection_id, v.folder_class, v.mode, v.slot_times, v.slots_from, v.verified_through,
          v.last_outcome, v.last_outcome_at, v.open_failures
        from source.coverage v
        join source.connection c on (c.tenant_id, c.connection_id) = (v.tenant_id, v.connection_id)
        where c.tenant_id = access.ctx_tenant() and c.owner_account_id = access.ctx_actor() and c.kind in ('mail', 'calendar')
          and c.state not in ('disconnected', 'removed')) s
  cross join lateral (
    -- Each folder has a completed report for this slot, and nothing before the slot is left unread. The report of a health
    -- source is not in the run, so its own row answers: a later report that failed leaves the slot with gaps.
    select false as messages where p_kind = 'mail_slot' and s.mode = 'slot' and p_slot_time = any (s.slot_times) and s.slots_from <= p_slot
      and (s.state <> 'active' or coalesce(s.verified_through < p_slot, true)
        or coalesce(p_coverage -> (s.connection_id || '/' || s.folder_class) ->> 'outcome', '') <> 'completed'
          and (s.health_subject_id is null or s.last_outcome is distinct from 'completed' or coalesce(s.last_outcome_at < p_slot, true)))
    union all
    select false where p_kind = 'mail_event' and s.mode = 'event' and s.state <> 'active'
    union all
    select true where p_kind = 'mail_event' and s.mode = 'event' and s.open_failures > 0) g
  where access.ctx_allows('source.read')
  union all
  select null, null, false where not access.ctx_allows('source.read') or p_kind not in ('mail_slot', 'mail_event')
$$;
grant execute on function access.run_gaps(text, timestamptz, time, jsonb) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The tools
------------------------------------------------------------------------------------------------------------------------

create or replace function api.get_context(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now    timestamptz := ops.clock_now();
  v_zone   text;
  v_scopes jsonb;
  v_roles  text[];
  v_rules  jsonb;
  v_places jsonb := '[]';
begin
  perform access.require_route('mcp:get_context');
  v_zone := access.ctx_zone();
  select coalesce(jsonb_agg(s order by s), '[]') into v_scopes from jsonb_array_elements_text(access.ctx() -> 'scopes') s;
  v_roles := access.ctx_writer_roles();
  -- The sources that this client reads for Aidar. Aidar reads a drive itself.
  select coalesce(jsonb_agg(jsonb_build_object('binding', c.connection_id, 'source_alias', c.account_alias, 'folder_class', v.folder_class,
      'verified_through', v.verified_through, 'position', v.range_marker, 'mode', v.mode, 'slots', v.slot_times, 'from', v.slots_from,
      'grace', v.grace_minutes,
      'last_outcome', v.last_outcome, 'start_from', case when v.verified_through is null then v.slots_from end,
      'open_messages', case when v.mode = 'event' then source.open_messages(c.connection_id, v.folder_class) end) order by c.account_alias, v.folder_class), '[]') into v_rules
  from source.connection c join source.coverage v on v.connection_id = c.connection_id
  where c.state = 'active' and c.owner_account_id = access.ctx_actor() and c.kind in ('mail', 'calendar') and v.mode <> 'not_connected' and source.operator_role(c.connection_id) = any (v_roles);
  if v_scopes ? 'aidar.intake' then
    select coalesce(jsonb_agg(jsonb_build_object('id', f.folder_binding_id, 'kind', f.logical_destination, 'person', f.health_subject_id)
      order by f.logical_destination, f.folder_binding_id), '[]') into v_places from source.folder_binding f
    where f.state = 'active' and (f.health_subject_id is null or f.health_subject_id = any (access.ctx_subjects('health.write')));
  end if;
  return ops.frame(v_now, jsonb_build_object(
    'contract', 'aidar.v1', 'actor_role', case access.ctx_role() when 'owner' then 'owner' else 'member' end, 'scopes', v_scopes, 'zone', v_zone,
    'subjects', (select coalesce(jsonb_agg(distinct s order by s), '[]') from unnest(access.ctx_subjects('health.read') || access.ctx_subjects('health.write')) s),
    -- It changes with every rule that the client works by, and never with progress.
    'policy_digest', encode(sha256(convert_to(jsonb_build_array(v_zone, v_scopes, v_roles, access.ctx_subjects('health.read'), access.ctx_subjects('health.write'), v_places,
      (select jsonb_agg(x - '{verified_through,position,last_outcome,start_from,open_messages}'::text[]) from jsonb_array_elements(v_rules) x))::text, 'utf8')), 'hex'),
    'capabilities', (select jsonb_object_agg(t.tool, case when t.ready and case t.tool
        when 'submit_event' then v_roles && '{mail_event,mail_slot}' when 'report_coverage' then v_roles && '{mail_event,mail_slot}'
        when 'close_run' then v_roles && '{mail_event,mail_slot,morning_brief}' else true end then 'available' else 'blocked' end)
      from (select x.tool, bool_or(x.ready and v_scopes ? x.scope) as ready from access.tools() x group by x.tool) t),
    'writer_roles', v_roles,
    'expected_slots', (select coalesce(jsonb_agg(jsonb_build_object('slot', format('mail_slot:%s:%s', (v_now at time zone v_zone)::date, s.at),
        'local_time', s.at, 'zone', v_zone) order by s.at), '[]')
      from (select distinct left(t, 5) as at from jsonb_array_elements(v_rules) x, jsonb_array_elements_text(x -> 'slots') t) s),
    'boundaries', (select coalesce(jsonb_agg(x - '{mode,slots,from,grace}'::text[]), '[]') from jsonb_array_elements(v_rules) x),
    'destinations', v_places));
end $$;

create or replace function api.report_coverage(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_coverage';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_outcome text := i ->> 'outcome';
  v_read    timestamptz := (i ->> 'read_at')::timestamptz;
  v_start   timestamptz := (i -> 'interval' ->> 'start')::timestamptz;
  v_end     timestamptz := (i -> 'interval' ->> 'end')::timestamptz;
  v_range   boolean := i -> 'report' ->> 'mode' = 'range';
  v_from    text := i -> 'report' ->> 'start_position';
  v_date    date := (i -> 'trigger' -> 'slot' ->> 'local_date')::date;
  v_time    time := (i -> 'trigger' -> 'slot' ->> 'local_time')::time;
  v_ref     text := coalesce(i -> 'report' ->> 'message_ref', i -> 'trigger' ->> 'event_ref');
  v_attempt integer := (i -> 'report' ->> 'attempt')::integer;
  v_earlier jsonb;
  v_entry   jsonb;
  v_key     text;
  c source.connection;
  v source.coverage;
begin
  perform access.require_route('mcp:report_coverage');
  if not access.ctx_writer_roles() && '{mail_event,mail_slot}' then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  select * into c from source.connection x where x.account_alias = i ->> 'source_alias' and x.state <> 'removed'
    and x.owner_account_id = access.ctx_actor();                -- a function belongs to one account
  if c.kind in ('mail', 'calendar') and not access.hold_writer(source.operator_role(c.connection_id)) then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  elsif c.kind not in ('mail', 'calendar') then
    return ops.issue('["source_alias"]', 'issue.not_allowed');   -- Aidar itself reports what it read in a drive
  elsif c.state <> 'active' then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  end if;
  select * into v from source.coverage x where x.connection_id = c.connection_id and x.folder_class = i ->> 'folder_class'
    and x.mode <> 'not_connected' for update;
  if not found then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;

  v_zone := access.ctx_zone();
  -- A boundary in the future would hide the slots that nobody has read yet.
  if v_read > v_now + interval '5 minutes' then return ops.issue('["read_at"]', 'issue.out_of_range'); end if;
  if v_end > v_read or v_end < v_start then return ops.issue('["interval", "end"]', 'issue.out_of_range'); end if;
  if v_time is not null and (v.mode <> 'slot' or v_time <> all (v.slot_times)
      or (v_date + v_time) at time zone v_zone not between v.slots_from and v_now) then
    return ops.issue('["trigger", "slot"]', 'issue.not_allowed');
  end if;
  if v_outcome = 'completed' and v_range and v_end is null then return ops.issue('["interval"]', 'issue.missing'); end if;
  if v_outcome = 'completed' and not v_range and i -> 'report' ->> 'message_ref' is null then
    return ops.issue('["report", "message_ref"]', 'issue.missing');
  end if;

  -- A message that was not read is one open line with the number of its last attempt. The report of an earlier attempt that
  -- arrives late neither closes the line nor opens it again.
  if v.mode = 'event' then
    if v_outcome = 'completed' then
      update ops.exception x set state = 'resolved', closed_at = v_now, closed_reason = 'completed_later', last_attempt = coalesce(v_attempt, x.last_attempt)
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read') and coalesce(v_attempt >= x.last_attempt, true);
    else
      update ops.exception x set last_seen = v_now, last_attempt = greatest(x.last_attempt, v_attempt)
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read');
      if not found and not exists (select 1 from ops.exception x where x.connection_id = c.connection_id and x.object_kind = v.folder_class
          and x.source_ref = v_ref and x.closed_reason = 'completed_later' and x.last_attempt >= v_attempt) then
        insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, next_action, health_subject_id, last_attempt)
          values (access.ctx_tenant(), v_outcome || '_read', v.folder_class, c.connection_id, v_ref, 'read_again', c.health_subject_id, v_attempt);
      end if;
    end if;
  end if;

  -- The boundary moves only when nothing can lie between it and what was read (Data Design 08, rule 6): the first range
  -- starts when the source was connected or earlier, and a later one starts at the stored position. A range of a mail
  -- folder without a position, because the provider no longer accepts the stored one, starts in time at or before the
  -- boundary. Of a calendar such a range says nothing about older entries that changed, so there it moves nothing.
  if v_outcome = 'completed' and v_range and (case
      when v_from is not null then v_from = v.range_marker
      when v.verified_through is null then v_start <= v.slots_from
      else v.folder_class <> 'calendar' and v_start <= v.verified_through end) then
    update source.coverage x set verified_through = greatest(x.verified_through, v_end), range_marker = i -> 'report' ->> 'end_position'
    where x.connection_id = c.connection_id and x.folder_class = v.folder_class;
  end if;
  update source.coverage x set
    last_outcome = case when x.last_outcome_at > v_read then x.last_outcome else v_outcome end,
    last_outcome_at = greatest(x.last_outcome_at, v_read),
    last_event_at = case when v.mode = 'event' then greatest(x.last_event_at, v_read) else x.last_event_at end
  where x.connection_id = c.connection_id and x.folder_class = v.folder_class returning * into v;

  -- What the run has read so far: the latest report of each folder of a slot, or the sums of the single messages of a day.
  -- A source of one person's health is left out, because the row of the run is shared by all sources.
  if c.health_subject_id is null then
    v_key := c.connection_id || '/' || v.folder_class;
    insert into ops.run as r (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
      values (access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), 'personal', case when v_time is null then 'mail_event' else 'mail_slot' end,
              case when v_time is null then 'event' else 'schedule' end, 'operator', coalesce(v_date, (v_read at time zone v_zone)::date), v_time, v_zone)
      on conflict do nothing;
    select coalesce(r.coverage -> v_key, '{}') into v_entry from ops.run r where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time for update;
    if v_time is null then
      select v_entry || jsonb_object_agg(k.key, k.value::bigint + coalesce((v_entry ->> k.key)::bigint, 0))
          || jsonb_build_object('reports', coalesce((v_entry ->> 'reports')::bigint, 0) + 1) into v_entry from jsonb_each_text(i -> 'counts') k;
    else
      v_entry := i -> 'counts' || jsonb_build_object('outcome', v_outcome, 'read_at', v_read);
    end if;
    update ops.run r set coverage = coalesce(r.coverage, '{}') || jsonb_build_object(v_key, v_entry) where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time;
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', v_outcome, c.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('source_alias', c.account_alias,
    'folder_class', v.folder_class, 'verified_through', v.verified_through, 'last_outcome', v.last_outcome, 'open_failures', v.open_failures), c.health_subject_id);
end $$;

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
  v_missing jsonb;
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
  -- The messages of a day are one run. Each of its runs at the client ends with a closing, and the last one judges the day.
  if r.ended_at is not null and v_kind <> 'mail_event' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;

  -- PA-03 stores the edition that a brief is closed against. What is missing is named to the client that may know the source.
  select count(*) = 0 into v_whole from access.run_gaps(v_kind, (v_date + v_time) at time zone v_zone, v_time, r.coverage);
  select coalesce(jsonb_agg(to_jsonb(m) order by m.source_alias, m.folder_class, m.message_ref nulls first), '[]') into v_missing from (
    select c.connection_id as binding, c.account_alias as source_alias, g.folder_class, x.source_ref as message_ref
    from access.run_gaps(v_kind, (v_date + v_time) at time zone v_zone, v_time, r.coverage) g
    join source.connection c on c.connection_id = g.connection_id
    left join ops.exception x on g.messages and x.state = 'open' and x.connection_id = g.connection_id and x.object_kind = g.folder_class
      and x.kind in ('failed_read', 'held_read', 'partial_read')
    order by 2, 3, 4 nulls first limit 50) m;
  update ops.run x set ended_at = v_now, status = case when v_whole then 'complete' else 'partial' end, outputs = i -> 'evidence' where x.run_id = r.run_id;
  perform ops.audit(c_operation, 'run', r.run_id, 'committed', v_kind);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('run_id', r.run_id, 'state', case when v_whole then 'closed' else 'closed_with_gaps' end, 'missing', v_missing));
end $$;
