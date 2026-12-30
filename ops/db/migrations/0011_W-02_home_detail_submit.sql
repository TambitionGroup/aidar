-- Step W-02: the counts and what is behind them, one record, its original, one examination, and the two writes of the
-- slice. Every function here runs with the rights of its caller, so the row policies decide what is seen and counted.

-- The zone of the workspace. access.tenant is closed to the application role.
grant create on schema access to aidar_ctx;
set local role aidar_ctx;
create function access.ctx_zone() returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp
as $$ select t.zone from access.tenant t where t.tenant_id = access.ctx_tenant() $$;
grant execute on function access.ctx_zone() to aidar_ddl, aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The state of the sources (Data Design section 05, Source state behind a count)
------------------------------------------------------------------------------------------------------------------------

-- One row for each source that a count may wait for: every connection that is not removed and that the caller may know
-- of, of a kind that feeds a count. gap is null when the source is verified. flips_at is the instant at which a verified
-- source stops being one, unless a later slot is reported before.
create function source.expected_sources(p_at timestamptz, p_zone text)
returns table (connection_id uuid, source_alias text, kind text, gap text, unverified_since timestamptz,
  flips_at timestamptz, verified_through timestamptz, event_only boolean, last_event_at timestamptz, affects text[])
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with slot as (
    select v.connection_id, v.folder_class, s.at, s.at + make_interval(mins => v.grace_minutes) as ends
    from source.coverage v
    cross join generate_series((p_at at time zone p_zone)::date - 3, (p_at at time zone p_zone)::date + 1, interval '1 day') d
    cross join unnest(v.slot_times) t
    cross join lateral (select (d::date + t) at time zone p_zone as at) s
    where v.mode = 'slot' and s.at >= v.slots_from
  ), tested as (
    select v.connection_id, v.mode, v.verified_through, v.last_event_at,
      case when v.last_outcome is null then 'never_checked'
           when v.last_outcome <> 'completed' or v.open_failures > 0 then 'delayed'
           when v.mode = 'slot' and exists (select 1 from slot s
             where s.connection_id = v.connection_id and s.folder_class = v.folder_class and s.ends <= p_at
               and (v.verified_through is null or s.at > v.verified_through)) then 'delayed' end as gap,
      (select min(s.ends) from slot s
       where s.connection_id = v.connection_id and s.folder_class = v.folder_class and s.ends > p_at
         and (v.verified_through is null or s.at > v.verified_through)) as flips_at
    from source.coverage v where v.mode in ('slot', 'event')
  ), of_source as (
    select t.connection_id,
      case when bool_or(t.gap = 'delayed') then 'delayed' when bool_or(t.gap = 'never_checked') then 'never_checked' end as gap,
      min(t.verified_through) as verified_through, min(t.flips_at) as flips_at,
      bool_and(t.mode = 'event') as event_only, max(t.last_event_at) as last_event_at
    from tested t group by t.connection_id
  )
  select c.connection_id, c.account_alias, c.kind, g.gap,
    case when g.gap is null then null
         when c.state <> 'active' then c.state_since
         else o.verified_through end,
    case when g.gap is null then o.flips_at end,
    o.verified_through, coalesce(o.event_only, false), o.last_event_at,
    case c.kind when 'calendar' then array['agenda_today', 'next_appointment']
                when 'mail' then array['processing_failures', 'needs_attention', 'mail']
                else array['processing_failures', 'needs_attention'] || case when exists (
                  select 1 from source.coverage i where i.connection_id = c.connection_id and i.folder_class = 'drive_inbox')
                  then array['inbox'] else '{}' end end
  from source.connection c
  left join of_source o on o.connection_id = c.connection_id
  cross join lateral (select case c.state
      when 'active' then case when o.connection_id is null then 'never_checked' else o.gap end
      when 'suspended' then 'not_permitted' when 'unverified' then 'never_checked' else c.state end as gap) g
  where c.state <> 'removed' and c.kind in ('mail', 'calendar', 'drive')
$$;

-- The coverage of an answer. Without any expected source it is partial, never complete.
create function source.coverage_of(p_sources jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  with s as (
    select x ->> 'ref' as ref, x ->> 'alias' as alias, x ->> 'gap' as gap, x -> 'since' as since, x -> 'affects' as affects,
           (x ->> 'event_only')::boolean as event_only, x -> 'last_event_at' as last_event_at
    from jsonb_array_elements(p_sources) x
  )
  select case when jsonb_array_length(p_sources) = 0 then '{"complete": false, "sources_verified": 0, "sources_total": 0, "gaps": [
      {"ref": "none.mail", "source_alias": "-", "state": "never_checked", "unverified_since": null, "affects": ["processing_failures", "needs_attention", "mail"]},
      {"ref": "none.calendar", "source_alias": "-", "state": "never_checked", "unverified_since": null, "affects": ["agenda_today", "next_appointment"]}]}'::jsonb
    else jsonb_build_object('complete', not exists (select 1 from s where s.gap is not null),
      'sources_verified', (select count(*) from s where s.gap is null), 'sources_total', jsonb_array_length(p_sources),
      'gaps', (select coalesce(jsonb_agg(jsonb_build_object('ref', s.ref, 'source_alias', s.alias, 'state', s.gap,
          'unverified_since', s.since, 'affects', s.affects) order by s.alias), '[]') from s where s.gap is not null),
      'event_only', (select coalesce(jsonb_agg(jsonb_build_object('source_alias', s.alias, 'last_event_at', s.last_event_at)
          order by s.alias), '[]') from s where s.event_only and s.gap is null)) end
$$;

create function source.expected_json(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('ref', e.connection_id, 'alias', e.source_alias, 'kind', e.kind, 'gap', e.gap,
    'since', e.unverified_since, 'affects', e.affects, 'event_only', e.event_only, 'last_event_at', e.last_event_at,
    'flips_at', e.flips_at, 'verified_through', e.verified_through)), '[]')
  from source.expected_sources(p_at, p_zone) e
$$;

-- A count as it may be shown. An unverified zero is unknown, and any other unverified number is a lower bound.
create function source.count_of(p_value bigint, p_bucket text, p_sources jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select case when g.refs = '[]' then jsonb_build_object('value', p_value, 'verified', true, 'gap_refs', g.refs)
              when p_value = 0 then jsonb_build_object('value', null, 'verified', false, 'gap_refs', g.refs)
              else jsonb_build_object('value', p_value, 'verified', false, 'at_least', true, 'gap_refs', g.refs) end
  from (select case
      when p_bucket not in ('processing_failures', 'needs_attention', 'agenda_today') then '[]'::jsonb
      when not exists (select 1 from jsonb_array_elements(p_sources) x where x -> 'affects' ? p_bucket)
        then jsonb_build_array(case p_bucket when 'agenda_today' then 'none.calendar' else 'none.mail' end)
      else (select coalesce(jsonb_agg(x -> 'ref' order by x ->> 'alias'), '[]') from jsonb_array_elements(p_sources) x
            where x -> 'affects' ? p_bucket and x ->> 'gap' is not null) end as refs) g
$$;

------------------------------------------------------------------------------------------------------------------------
-- What is in a bucket (Data Design section 09, What feeds a bucket)
------------------------------------------------------------------------------------------------------------------------

-- Every membership at one instant. An object may be in several buckets. The counts and the lists read this and nothing
-- else, so a list holds exactly what was counted.
create function life.bucket_members(p_at timestamptz, p_zone text)
returns table (object_kind text, object_id uuid, bucket text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with day as (
    select d.today, d.today::timestamp at time zone p_zone as starts, (d.today + 1)::timestamp at time zone p_zone as ends
    from (select (p_at at time zone p_zone)::date as today) d
  ), item as (
    select o.*, b.* from day, life.obligation o
    cross join lateral (select o.due_at < p_at or o.due_on < day.today as overdue,
                               o.due_at >= p_at and o.due_at < day.ends or o.due_on = day.today as due_today,
                               o.waiting_on is not null as waits, o.state = 'pending_approval' as asks) b
    where o.state in ('open', 'waiting', 'pending_approval')
  )
  select 'obligation', i.obligation_id, x.bucket from item i
  cross join lateral (values ('overdue', i.overdue), ('due_today', i.due_today), ('waiting_on_others', i.waits),
    ('approval_needed', i.asks), ('open_undated', i.due_at is null and i.due_on is null and not i.waits and not i.asks)) x (bucket, holds)
  where x.holds
  union all
  select 'proposal', p.proposal_id, x.bucket from life.proposal p
  cross join lateral (values ('approval_needed', true), ('pending_writeback', p.changes_provider)) x (bucket, holds)
  where p.state = 'proposed' and (p.expires_at is null or p.expires_at > p_at) and x.holds
  union all
  select 'exception', e.exception_id, 'processing_failures' from ops.exception e
  where e.state = 'open' and e.kind in ('failed_read', 'held_read', 'partial_read', 'marked_urgent_unplaced')
  union all
  -- A reminder is active from its day on. A deferred one is in no count before.
  select distinct case when r.event_id is null then 'obligation' else 'event' end, coalesce(r.event_id, r.obligation_id), 'active_reminders'
  from day, life.reminder r
  left join item i on i.obligation_id = r.obligation_id
  left join life.event e on e.event_id = r.event_id
  where r.state = 'active' and (r.remind_on <= day.today or r.remind_at < day.ends)
    and (i.obligation_id is not null or e.state not in ('cancelled', 'done', 'withdrawn'))
  union all
  select 'event', e.event_id, 'agenda_today' from day, life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  where e.state = 'confirmed' and v.starts_at < day.ends and (v.starts_at >= day.starts or v.ends_at > day.starts)
$$;

-- One row for each object with its place in the order: by risk, then by deadline, then by how long it has waited.
-- A line for an item marked urgent that could not be filed is not one of them. It stands before every other row.
create function life.work_list(p_at timestamptz, p_zone text)
returns table (object_kind text, object_id uuid, buckets text[], attention boolean, place bigint)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with object as (
    select m.object_kind, m.object_id, array_agg(m.bucket order by array_position(array['overdue', 'due_today', 'processing_failures',
      'approval_needed', 'waiting_on_others', 'pending_writeback', 'active_reminders', 'agenda_today', 'open_undated'], m.bucket)) as buckets
    from life.bucket_members(p_at, p_zone) m group by 1, 2
  )
  select x.object_kind, x.object_id, x.buckets,
    x.buckets && '{overdue,due_today,processing_failures,approval_needed,waiting_on_others}',
    row_number() over (order by case
        when 'overdue' = any (x.buckets) then 1
        when x.buckets @> '{due_today,approval_needed}' then 2
        when 'due_today' = any (x.buckets) then 3
        when 'processing_failures' = any (x.buckets) then 4
        when 'approval_needed' = any (x.buckets) then 5
        when 'waiting_on_others' = any (x.buckets) then 6 else 7 end,
      t.deadline nulls last, t.since nulls last, x.object_kind, x.object_id)
  from object x
  cross join lateral (
    select coalesce(o.due_at, (o.due_on + 1)::timestamp at time zone p_zone) as deadline,
           coalesce(o.waiting_since::timestamp at time zone p_zone, o.created_at) as since
    from life.obligation o where x.object_kind = 'obligation' and o.obligation_id = x.object_id
    union all
    select p.expires_at, p.first_proposed_at from life.proposal p where x.object_kind = 'proposal' and p.proposal_id = x.object_id
    union all
    select v.starts_at, e.created_at from life.event e
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    where x.object_kind = 'event' and e.event_id = x.object_id
    union all
    select null, f.first_seen from ops.exception f
    where x.object_kind = 'exception' and f.exception_id = x.object_id and f.kind <> 'marked_urgent_unplaced') t
$$;

-- One row as the screen shows it. A row about somebody's health carries a neutral title, no party and no words.
create function life.describe_item(p_kind text, p_id uuid, p_buckets text[], p_rank bigint, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_status constant jsonb := '{"overdue": "overdue", "due_today": "due_today", "processing_failures": "failed", "approval_needed": "approval_needed",
    "waiting_on_others": "waiting", "pending_writeback": "pending", "active_reminders": "reminder", "agenda_today": "planned", "open_undated": "open"}';
  v_top    text := p_buckets[1];
  v_health boolean;
  v_why    text;
  v_action text := 'action.open';
  v_params jsonb := '{}';
  r        record;
  o        life.obligation;
begin
  if p_kind = 'obligation' then
    select * into strict o from life.obligation x where x.obligation_id = p_id;
    v_health := o.health_subject_id is not null;
    v_why := case
      when v_top = 'overdue' then case when o.waiting_on is null or v_health then 'why.overdue' else 'why.overdue_waiting' end
      when v_top = 'due_today' then case when o.state = 'pending_approval' then 'why.due_today_approval' else 'why.due_today' end
      when v_top = 'approval_needed' then 'why.approval'
      when v_top = 'waiting_on_others' then case when v_health then 'why.waiting'
        when o.next_review_on is null then 'why.waiting_on' else 'why.waiting_on_review' end
      when v_top = 'active_reminders' then 'why.reminder'
      else 'why.undated' end;
    if v_why in ('why.overdue_waiting', 'why.waiting_on', 'why.waiting_on_review') then v_params := jsonb_build_object('party', o.waiting_on); end if;
    if v_why = 'why.waiting_on_review' then v_params := v_params || jsonb_build_object('review_on', o.next_review_on); end if;
    v_action := case
      when v_health then 'action.open_in_health'
      when o.waiting_on is not null then 'action.check_response'
      when o.state = 'pending_approval' then case when exists (select 1 from life.event_evidence q
        where q.event_id = o.event_id and q.role = 'quote') then 'action.compare_and_decide' else 'action.decide' end
      else v_action end;
    select coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)) as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at,
      o.service_code, o.title, case when v_health then null else o.waiting_on end as party,
      (select count(*) from life.event_evidence x join source.evidence e on e.evidence_id = x.evidence_id
       where x.event_id = o.event_id and e.availability in ('available', 'unverified')) as evidence,
      (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
       where m.obligation_id = o.obligation_id and m.state = 'active') as remind_on into r;
  elsif p_kind = 'proposal' then
    v_why := 'why.proposed_change';
    v_action := 'action.review_change';
    select to_jsonb(p.expires_at) as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at, p.service_code, v.title,
      null::text as party, (select count(*) from source.evidence e where e.evidence_id = v.evidence_id
                              and e.availability in ('available', 'unverified')) as evidence,
      null::date as remind_on, p.health_subject_id is not null as health
    into strict r from life.proposal p
    join life.proposal_revision v on v.proposal_id = p.proposal_id and v.revision_no = p.current_revision_no where p.proposal_id = p_id;
    v_health := r.health;
  elsif p_kind = 'event' then
    v_why := case v_top when 'agenda_today' then 'why.agenda' else 'why.reminder' end;
    select to_jsonb(v.due_on) as deadline, v.starts_at, v.ends_at, e.service_code, v.title, null::text as party,
      (select count(*) from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id
       where x.event_id = e.event_id and s.availability in ('available', 'unverified')) as evidence,
      (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
       where m.event_id = e.event_id and m.state = 'active') as remind_on, e.health_subject_id is not null as health
    into strict r from life.event e
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_id;
    v_health := r.health;
    if v_health then v_action := 'action.open_in_health'; end if;
  else
    v_why := 'why.processing_failure';
    v_action := 'action.open_failure';
    select null::jsonb as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at, null::text as service_code,
      null::text as title, null::text as party, (f.evidence_id is not null)::int::bigint as evidence, null::date as remind_on
    into strict r from ops.exception f where f.exception_id = p_id;
    v_health := false;
  end if;
  return jsonb_build_object('record_id', p_id, 'rank', p_rank,
    'title', case when p_kind = 'exception' then '{"neutral_key": "title.processing_failure"}'::jsonb
                  when not v_health then jsonb_build_object('text', r.title)
                  when p_kind = 'event' then '{"neutral_key": "title.health_appointment"}'
                  when p_kind = 'proposal' then '{"neutral_key": "title.health_change"}'
                  else '{"neutral_key": "title.health_follow_up"}' end,
    'service', r.service_code, 'buckets', to_jsonb(array_remove(p_buckets, 'open_undated')), 'status', c_status ->> v_top,
    'deadline', r.deadline, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'remind_on', r.remind_on,
    'reason', jsonb_build_object('key', v_why) || case when v_params = '{}' then '{}'::jsonb else jsonb_build_object('params', v_params) end,
    'next_action', jsonb_build_object('label_key', v_action, 'kind', replace(v_action, 'action.', '')),
    'secondary_action', null, 'evidence_count', r.evidence, 'waiting_party', r.party);
end $$;

-- The lines for items that a source marked urgent and that could not be filed, newest first, or null without any.
-- The row policy shows them to the owner of the source only.
create function ops.unfiled_urgent() returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_agg(jsonb_build_object('exception_id', e.exception_id, 'row_version', e.row_version, 'text_key', 'unfiled.marked_urgent',
      'source_alias', c.account_alias, 'evidence', e.evidence_id, 'recorded_at', e.first_seen, 'counted_as', 'processing_failure')
    order by e.first_seen desc, e.exception_id)
  from ops.exception e join source.connection c on c.connection_id = e.connection_id
  where e.state = 'open' and e.kind = 'marked_urgent_unplaced'
$$;

-- The next confirmed appointment of the rest of the day, with the first other one that it overlaps.
-- An appointment without a known end overlaps nothing that can be stated.
create function life.next_appointment(p_at timestamptz, p_zone text, p_sources jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with today as (
    select e.event_id, v.title, v.starts_at, v.ends_at, e.health_subject_id is not null as health
    from life.bucket_members(p_at, p_zone) m
    join life.event e on e.event_id = m.object_id
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    where m.bucket = 'agenda_today'
  )
  select jsonb_build_object('record_id', t.event_id, 'starts_at', t.starts_at, 'ends_at', t.ends_at,
    'title', case when t.health then '{"neutral_key": "title.health_appointment"}'::jsonb else jsonb_build_object('text', t.title) end,
    'source_alias', (select c.account_alias from source.source_event s join source.connection c on c.connection_id = s.connection_id
                     where s.event_id = t.event_id and c.kind = 'calendar' order by s.recorded_at desc limit 1),
    'conflict', (select jsonb_build_object('record_id', x.event_id, 'overlap_minutes', x.minutes) from (
        select o.event_id, o.starts_at, floor(extract(epoch from least(o.ends_at, t.ends_at) - greatest(o.starts_at, t.starts_at)) / 60)::int as minutes
        from today o where o.event_id <> t.event_id and o.ends_at is not null and t.ends_at is not null) x where x.minutes >= 1 order by x.starts_at, x.event_id limit 1),
    'meeting_brief_available', false,
    'verified_at', (select min((x ->> 'verified_through')::timestamptz) from jsonb_array_elements(p_sources) x where x ->> 'kind' = 'calendar'))
  from today t where t.starts_at > p_at order by t.starts_at, t.event_id limit 1
$$;

------------------------------------------------------------------------------------------------------------------------
-- Frames and snapshots
------------------------------------------------------------------------------------------------------------------------

create function ops.frame(p_at timestamptz, p_data jsonb, p_coverage jsonb default '{"complete": true, "gaps": []}') returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('as_of', p_at, 'snapshot', null, 'change_seq', c.change_seq, 'valid_until', null,
    'coverage', p_coverage, 'data', p_data, 'next_cursor', null)
  from ops.tenant_clock c where c.tenant_id = access.ctx_tenant()
$$;

-- A snapshot is an instant at one position of the change sequence. Every count is computed from the stored rows at that
-- instant, so the same position and the same instant give the same sets again, and nothing has to be stored for a read.
create function ops.snapshot_ref(p_at timestamptz) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select format('s1.%s.%s.%s', access.ctx_epoch(), c.change_seq, (extract(epoch from p_at) * 1000000)::bigint)
  from ops.tenant_clock c where c.tenant_id = access.ctx_tenant()
$$;
-- The instant of a snapshot that still holds, or null.
create function ops.snapshot_at(p_ref text) returns timestamptz
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select s.at from (select case when p_ref ~ '^s1\.\d{1,18}\.\d{1,18}\.\d{16}$'
    then timestamptz 'epoch' + split_part(p_ref, '.', 4)::bigint * interval '1 microsecond' end as at) s
  where p_ref = ops.snapshot_ref(s.at) and s.at <= ops.clock_now() and s.at > ops.clock_now() - interval '1 day'
$$;

-- The first instant after p_at at which one of the counts changes although nobody writes anything.
create function life.valid_until(p_at timestamptz, p_zone text, p_sources jsonb) returns timestamptz
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select least(
    ((p_at at time zone p_zone)::date + 1)::timestamp at time zone p_zone,
    -- An item is overdue after its due time, not at it.
    (select min(o.due_at) + interval '1 microsecond' from life.obligation o where o.due_at >= p_at and o.state in ('open', 'waiting', 'pending_approval')),
    (select min(p.expires_at) from life.proposal p where p.expires_at > p_at and p.state = 'proposed'),
    (select min(v.starts_at) from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
     where e.state = 'confirmed' and v.starts_at > p_at),
    (select min((x ->> 'flips_at')::timestamptz) from jsonb_array_elements(p_sources) x))
$$;

------------------------------------------------------------------------------------------------------------------------
-- Reads
------------------------------------------------------------------------------------------------------------------------

create function api.home(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_at      timestamptz := ops.clock_now();
  v_zone    text;
  v_sources jsonb;
  v_urgent  jsonb;
begin
  perform access.require_route('rest:getHome');
  v_zone := access.ctx_zone();
  v_sources := source.expected_json(v_at, v_zone);
  v_urgent := ops.unfiled_urgent();
  return ops.frame(v_at, (
    with work as materialized (select * from life.work_list(v_at, v_zone)),
    tally as (
      select b.bucket, case b.bucket when 'needs_attention' then count(*) filter (where w.attention)
                                     else count(*) filter (where b.bucket = any (w.buckets)) end
        + case when b.bucket in ('needs_attention', 'processing_failures') then coalesce(jsonb_array_length(v_urgent), 0) else 0 end as n
      from unnest('{needs_attention,overdue,due_today,waiting_on_others,approval_needed,active_reminders,agenda_today,pending_writeback,processing_failures}'::text[]) b (bucket)
      left join work w on true group by b.bucket)
    select jsonb_build_object(
        'header', jsonb_build_object('scope_key', 'scope.personal', 'local_date', (v_at at time zone v_zone)::date, 'zone', v_zone),
        'counts', (select jsonb_object_agg(t.bucket, source.count_of(t.n, t.bucket, v_sources)) from tally t),
        'attention_rule', 'distinct_union',
        'next_items', (select coalesce(jsonb_agg(life.describe_item(w.object_kind, w.object_id, w.buckets, w.rank, v_at, v_zone) order by w.rank), '[]')
          from (select *, row_number() over (order by place) as rank from work where attention order by place limit 3) w),
        'next_appointment', life.next_appointment(v_at, v_zone, v_sources))
      || case when v_urgent is null then '{}'::jsonb else jsonb_build_object('unfiled_urgent', v_urgent) end),
    source.coverage_of(v_sources))
    || jsonb_build_object('snapshot', ops.snapshot_ref(v_at), 'valid_until', life.valid_until(v_at, v_zone, v_sources));
end $$;

-- p: snapshot, bucket, cursor. The rows behind one count of the snapshot, page by page.
create function api.list_attention(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page    constant integer := 50;
  v_bucket  text := p ->> 'bucket';
  v_from    integer := 0;
  v_at      timestamptz;
  v_zone    text;
  v_sources jsonb;
  v_urgent  jsonb;
  v_total   integer;
  v_rows    jsonb;
begin
  perform access.require_route('rest:listAttention');
  v_at := ops.snapshot_at(p ->> 'snapshot');
  if p ->> 'cursor' is not null then
    -- A cursor belongs to one snapshot and one bucket.
    if p ->> 'cursor' !~ '~\d{1,9}$' or regexp_replace(p ->> 'cursor', '~\d+$', '') <> (p ->> 'snapshot') || '~' || v_bucket then v_at := null;
    else v_from := substring(p ->> 'cursor' from '\d+$')::integer; end if;
  end if;
  if v_at is null then return '{"outcome": "stale_cursor"}'; end if;
  v_zone := access.ctx_zone();
  v_sources := source.expected_json(v_at, v_zone);
  if v_bucket in ('needs_attention', 'processing_failures') then v_urgent := ops.unfiled_urgent(); end if;
  with hit as materialized (
    select w.*, row_number() over (order by w.place) as rank from life.work_list(v_at, v_zone) w
    where case v_bucket when 'needs_attention' then w.attention else v_bucket = any (w.buckets) end)
  select (select count(*) from hit), (select coalesce(jsonb_agg(life.describe_item(h.object_kind, h.object_id, h.buckets, h.rank, v_at, v_zone)
      order by h.rank), '[]') from hit h where h.rank > v_from and h.rank <= v_from + c_page)
  into v_total, v_rows;
  return ops.frame(v_at, jsonb_build_object('bucket', v_bucket, 'rows', v_rows,
        'counted_in_attention', v_bucket not in ('active_reminders', 'agenda_today', 'pending_writeback', 'open_undated'),
        'total', v_total + coalesce(jsonb_array_length(v_urgent), 0))
      || case when v_urgent is null or v_from > 0 then '{}'::jsonb else jsonb_build_object('unfiled_urgent', v_urgent) end,
    source.coverage_of(v_sources))
    || jsonb_build_object('snapshot', p ->> 'snapshot', 'valid_until', life.valid_until(v_at, v_zone, v_sources), 'next_cursor',
         case when v_total > v_from + c_page then format('%s~%s~%s', p ->> 'snapshot', v_bucket, v_from + c_page) end);
end $$;

-- An amount as a decimal text with at least two places.
create function life.money_text(p_amount numeric) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp
as $$ select round(p_amount, greatest(2, scale(trim_scale(p_amount))))::text $$;

create function life.fact(p_label text, p_value text, p_unit text, p_origin text, p_evidence uuid[], p_state text default null) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('label_key', 'fact.' || p_label, 'value', p_value, 'unit', p_unit, 'origin', p_origin,
    'state', coalesce(p_state, case when p_value is null then 'missing' else 'current' end), 'evidence', to_jsonb(coalesce(p_evidence, '{}')))
$$;

-- One event with its facts, comparison, evidence and history. Evidence that was withdrawn is left out everywhere, with
-- the step of the history that it had caused.
create function life.event_detail(p_event uuid, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  e          life.event;
  v          life.event_version;
  v_health   boolean;
  v_links    jsonb;
  v_compare  jsonb;
  v_facts    jsonb := '[]';
  v_reminder date;
begin
  select * into e from life.event x where x.event_id = p_event;
  if not found then return null; end if;
  select * into strict v from life.event_version x where x.event_id = e.event_id and x.version_no = e.row_version;
  v_health := e.health_subject_id is not null;
  -- Every usable piece. A quote is current when it is the last revision of its document and no later document replaced it.
  select coalesce(jsonb_agg(to_jsonb(l) order by l.linked_at, l.revision_no), '[]') into v_links from (
    select x.evidence_id, x.role, x.amount, x.currency, x.document_date, x.revision_no, x.linked_at, s.kind, r.name_label, r.revision_no as file_revision,
      c.account_alias, coalesce(s.availability = 'available' and c.state = 'active' and i.removed_at is null, false) as available,
      x.amount is not null and x.event_evidence_id = first_value(x.event_evidence_id) over (partition by x.role, x.currency, x.amount is null
        order by x.linked_at desc, x.revision_no desc nulls last, x.event_evidence_id) as current
    from life.event_evidence x
    join source.evidence s on s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified')
    left join source.connection c on c.connection_id = s.connection_id
    left join source.item_revision r on r.item_revision_id = s.item_revision_id
    left join source.drive_item i on i.drive_item_id = r.drive_item_id
    where x.event_id = e.event_id) l;

  select coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'lines', q.lines, 'payment_evidence', q.payment,
      'difference', case when q.term > 0 and q.quote is not null then jsonb_build_object('amount', life.money_text(q.quote - q.term),
        'percent', round((q.quote - q.term) / q.term * 100, 1)::text) end) order by q.currency), '[]') into v_compare
  from (select l ->> 'currency' as currency,
      jsonb_agg(jsonb_build_object('kind', l ->> 'role', 'amount', life.money_text((l ->> 'amount')::numeric), 'document_date', l -> 'document_date',
        'revision', l -> 'revision_no', 'evidence', l -> 'evidence_id', 'current', l -> 'current')
        order by array_position('{term,quote,payment}', l ->> 'role'), l ->> 'linked_at', l -> 'revision_no') as lines,
      max((l ->> 'amount')::numeric) filter (where l ->> 'role' = 'term' and (l ->> 'current')::boolean) as term,
      max((l ->> 'amount')::numeric) filter (where l ->> 'role' = 'quote' and (l ->> 'current')::boolean) as quote,
      case when bool_or(l ->> 'role' = 'payment') then 'present' else 'missing' end as payment
    from jsonb_array_elements(v_links) l
    where l ->> 'amount' is not null and l ->> 'role' in ('term', 'quote', 'payment') group by 1) q;

  select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) into v_reminder from life.reminder m
  where m.state = 'active' and (m.event_id = e.event_id
    or m.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = e.event_id));
  if v.starts_at is not null then v_facts := v_facts || life.fact('starts_at', to_jsonb(v.starts_at) #>> '{}', 'instant', 'original', null); end if;
  if v.ends_at is not null then v_facts := v_facts || life.fact('ends_at', to_jsonb(v.ends_at) #>> '{}', 'instant', 'original', null); end if;
  if e.kind = 'policy_renewal' then
    v_facts := v_facts || life.fact('issuer', e.issuer, null, 'original', null)
      || life.fact('instance_ref', '•••' || right(e.instance_ref, 3), null, 'original', null)
      || life.fact('term_end', e.term_end::text, 'date', 'original',
           array(select (l ->> 'evidence_id')::uuid from jsonb_array_elements(v_links) l where l ->> 'role' = 'notice'));
    select v_facts || coalesce(jsonb_agg(life.fact(case l ->> 'role' when 'term' then 'term_premium' when 'quote' then 'quote' else 'payment' end,
        life.money_text((l ->> 'amount')::numeric), l ->> 'currency', 'original', array[(l ->> 'evidence_id')::uuid],
        case when (l ->> 'current')::boolean then 'current' else 'replaced' end)
      order by array_position('{term,quote,payment}', l ->> 'role'), l -> 'revision_no' desc), '[]') into v_facts
    from jsonb_array_elements(v_links) l where l ->> 'amount' is not null and l ->> 'role' in ('term', 'quote', 'payment');
    select v_facts || coalesce(jsonb_agg(life.fact('premium_difference', c -> 'difference' ->> 'amount', c ->> 'currency', 'computed',
        array(select (l ->> 'evidence')::uuid from jsonb_array_elements(c -> 'lines') l where (l ->> 'current')::boolean and l ->> 'kind' <> 'payment'))), '[]')
      into v_facts from jsonb_array_elements(v_compare) c where c -> 'difference' <> 'null';
    if not exists (select 1 from jsonb_array_elements(v_links) l where l ->> 'role' = 'payment') then
      v_facts := v_facts || life.fact('payment', null, null, 'original', null);
    end if;
  end if;

  return jsonb_build_object('event_id', e.event_id, 'row_version', e.row_version, 'kind', e.kind, 'service', e.service_code,
    'title', case when v_health then '{"neutral_key": "title.health_appointment"}'::jsonb else jsonb_build_object('text', v.title) end,
    'state', e.state, 'due', v.due_on, 'next_reminder', coalesce(v.next_reminder_on, v_reminder), 'facts', v_facts, 'comparison', v_compare,
    'evidence', (select coalesce(jsonb_agg(jsonb_build_object('id', l -> 'evidence_id', 'kind', l -> 'kind', 'name', l -> 'name_label',
        'source_alias', l -> 'account_alias', 'revision', l -> 'file_revision', 'available', l -> 'available')
        order by l ->> 'linked_at' desc, l -> 'file_revision' desc), '[]')
      from jsonb_array_elements(v_links) l where l ->> 'account_alias' is not null),
    'history', (select jsonb_agg(jsonb_build_object('row_version', h.version_no, 'recorded_at', h.recorded_at, 'actor', h.actor_kind,
        'change', jsonb_build_object('key', h.change_key)) order by h.version_no desc)
      from life.event_version h where h.event_id = e.event_id and (h.version_no in (1, e.row_version) or not exists (
        select 1 from life.event_evidence x where x.event_id = e.event_id
          and (x.receipt_id = h.receipt_id or x.receipt_id is null and h.receipt_id is null and x.linked_at = h.recorded_at)
          and not exists (select 1 from source.evidence s where s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified'))))),
    'receipt_id', v.receipt_id);
end $$;

-- An item or a proposal without an event of its own, in the same shape.
create function life.item_detail(p_id uuid, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  o life.obligation;
  p life.proposal;
  r life.proposal_revision;
  v_facts jsonb := '[]';
  v_shape constant jsonb := '{"comparison": [], "evidence": [], "history": [], "receipt_id": null, "due": null, "next_reminder": null}';
begin
  select * into o from life.obligation x where x.obligation_id = p_id;
  if found then
    if o.health_subject_id is null then
      if o.due_at is not null then v_facts := v_facts || life.fact('due', to_jsonb(o.due_at) #>> '{}', 'instant', 'original', null); end if;
      if o.waiting_on is not null then
        v_facts := v_facts || life.fact('waiting_on', o.waiting_on, null, 'original', null)
          || life.fact('waiting_since', o.waiting_since::text, 'date', 'original', null)
          || life.fact('next_review', o.next_review_on::text, 'date', 'decision', null);
      end if;
    end if;
    return v_shape || jsonb_build_object('event_id', o.obligation_id, 'row_version', o.row_version, 'kind', o.kind, 'service', o.service_code,
      'title', case when o.health_subject_id is null then jsonb_build_object('text', o.title) else '{"neutral_key": "title.health_follow_up"}' end,
      'state', o.state, 'due', coalesce(o.due_on, (o.due_at at time zone p_zone)::date), 'facts', v_facts,
      'next_reminder', (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
                        where m.obligation_id = o.obligation_id and m.state = 'active'),
      'history', jsonb_build_array(jsonb_build_object('row_version', 1, 'recorded_at', o.created_at, 'actor', 'job', 'change', '{"key": "item.recorded"}'::jsonb)));
  end if;
  select * into p from life.proposal x where x.proposal_id = p_id;
  if not found then return null; end if;
  select * into strict r from life.proposal_revision x where x.proposal_id = p.proposal_id and x.revision_no = p.current_revision_no;
  if p.health_subject_id is null then
    -- A change is {"field": {"before", "after"}}. Both values stay apart, and the new one is a suggestion.
    select coalesce(jsonb_agg(life.fact('before', c.value ->> 'before', u.unit, 'original', null) order by c.key), '[]')
        || coalesce(jsonb_agg(life.fact('after', c.value ->> 'after', u.unit, 'ai_inference', null) order by c.key), '[]') into v_facts
    from jsonb_each(r.content) c
    cross join lateral (select case when c.key like '%\_at' then 'instant' when c.key like '%\_on' then 'date' end as unit) u
    where jsonb_typeof(c.value) = 'object';
  end if;
  return v_shape || jsonb_build_object('event_id', p.proposal_id, 'row_version', p.row_version, 'kind', p.kind, 'service', p.service_code,
    'title', case when p.health_subject_id is null then jsonb_build_object('text', r.title) else '{"neutral_key": "title.health_change"}' end,
    'state', p.state, 'facts', v_facts, 'history', (select jsonb_agg(jsonb_build_object('row_version', x.revision_no, 'recorded_at', x.made_at,
        'actor', 'job', 'change', jsonb_build_object('key', case x.revision_no when 1 then 'proposal.proposed' else 'proposal.corrected' end))
      order by x.revision_no desc) from life.proposal_revision x where x.proposal_id = p.proposal_id));
end $$;

-- p: id of an event, of an item or of a proposal. An item that belongs to an event opens that event.
create function api.get_event(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_at   timestamptz := ops.clock_now();
  v_zone text;
  v_id   uuid;
  v_data jsonb;
begin
  perform access.require_route('rest:getEvent', 'mcp:get_event');
  if not pg_input_is_valid(p ->> 'id', 'uuid') then return '{"outcome": "not_found"}'; end if;
  v_id := (p ->> 'id')::uuid;
  v_zone := access.ctx_zone();
  v_data := life.event_detail(coalesce((select o.event_id from life.obligation o where o.obligation_id = v_id), v_id), v_at, v_zone);
  if v_data is null then v_data := life.item_detail(v_id, v_zone); end if;
  if v_data is null then return '{"outcome": "not_found"}'; end if;
  -- The coverage names the sources of this record only.
  return ops.frame(v_at, v_data, (select jsonb_build_object('complete', count(*) = 0, 'gaps', coalesce(jsonb_agg(jsonb_build_object(
        'ref', x -> 'ref', 'source_alias', x -> 'alias', 'state', x -> 'gap', 'unverified_since', x -> 'since', 'affects', '["evidence"]'::jsonb)
        order by x ->> 'alias'), '[]'))
    from jsonb_array_elements(source.expected_json(v_at, v_zone)) x
    where x ->> 'gap' is not null and x -> 'alias' in (select d -> 'source_alias' from jsonb_array_elements(v_data -> 'evidence') d)));
end $$;

-- p: id of an evidence row, or of a locator in one. It answers with the reference of the original at the provider. The
-- Worker makes the address from it. Access is tested here at every opening, whatever a screen has shown before.
create function api.open_original(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare r record;
begin
  perform access.require_route('rest:openOriginal');
  if not pg_input_is_valid(p ->> 'id', 'uuid') then return '{"outcome": "not_found"}'; end if;
  select e.availability, c.state, c.provider, c.kind, coalesce(e.message_ref, i.native_item_ref) as ref, i.removed_at, b.state as binding into r
  from source.evidence e
  join source.connection c on c.connection_id = e.connection_id
  left join source.item_revision v on v.item_revision_id = e.item_revision_id
  left join source.drive_item i on i.drive_item_id = v.drive_item_id
  left join source.drive_binding b on b.drive_binding_id = i.drive_binding_id
  where e.evidence_id = coalesce((select l.evidence_id from source.locator l where l.locator_id = (p ->> 'id')::uuid), (p ->> 'id')::uuid)
    and c.state <> 'removed';
  if not found then return '{"outcome": "not_found"}'; end if;
  return case
    when r.availability in ('revoked', 'suppressed') or coalesce(r.binding, 'active') <> 'active' or r.state = 'suspended' then '{"outcome": "no_permission"}'
    when r.state <> 'active' then '{"outcome": "disconnected"}'
    when r.removed_at is not null then '{"outcome": "moved"}'
    else jsonb_build_object('outcome', 'open', 'provider', r.provider, 'kind', r.kind, 'ref', r.ref) end;
end $$;

-- p: subject, id, cursor. The rows of the current revision of the report. A row of another person, unit or test is never
-- a previous value, and a revision that withdrew the report has no rows.
create function api.get_examination(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page constant integer := 50;
  v_from integer := 0;
  v_total integer;
  v_rows jsonb;
  x health.examination;
  d health.diagnostic_reports;
  r health.report_revision;
begin
  perform access.require_route('rest:getExamination');
  if not pg_input_is_valid(p ->> 'id', 'uuid') or not pg_input_is_valid(p ->> 'subject', 'uuid') then return '{"outcome": "not_found"}'; end if;
  select * into x from health.examination e where e.examination_id = (p ->> 'id')::uuid and e.subject_id = (p ->> 'subject')::uuid;
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into d from health.diagnostic_reports e where e.examination_id = x.examination_id and e.subject_id = x.subject_id
  order by e.recorded_at desc, e.report_id limit 1;
  select * into r from health.report_revision e where e.report_revision_id = d.current_revision_id;
  if not found then return '{"outcome": "not_found"}'; end if;
  if p ->> 'cursor' is not null then
    if p ->> 'cursor' !~ '^[0-9a-f-]{36}~\d{1,9}$' or split_part(p ->> 'cursor', '~', 1) <> r.report_revision_id::text then
      return '{"outcome": "stale_cursor"}';
    end if;
    v_from := split_part(p ->> 'cursor', '~', 2)::integer;
  end if;
  with shown as materialized (
    select l.*, row_number() over (order by l.seq, l.result_id) as no from health.lab_results_current l
    where l.subject_id = x.subject_id and l.report_revision_id = r.report_revision_id and r.status not in ('cancelled', 'entered_in_error'))
  select (select count(*) from shown), (select coalesce(jsonb_agg(jsonb_build_object('row_id', s.result_id, 'order', s.no,
      'panel', (select a.original_heading from health.panel a where a.panel_id = s.panel_id), 'test', s.test_label, 'kind', s.value_kind,
      'value', s.value_text, 'comparator', s.comparator, 'unit', s.unit_original, 'reference', s.reference_text, 'source_flag', s.source_flag,
      'missing_reason', s.missing_reason, 'locator', s.locator_id,
      'corrected', exists (select 1 from health.lab_results o join health.report_revision w on w.report_revision_id = o.report_revision_id
        where w.report_id = r.report_id and w.revision_no < r.revision_no and o.subject_id = s.subject_id and o.normalized_test_id = s.normalized_test_id
          and (o.value_kind, o.value_text, o.unit_original) is distinct from (s.value_kind, s.value_text, s.unit_original)),
      'previous', (select jsonb_build_object('value', b.value_text, 'comparator', b.comparator, 'source_flag', b.source_flag, 'collected_at', e.collected_at)
        from health.lab_results_current b
        join health.diagnostic_reports t on t.current_revision_id = b.report_revision_id
        join health.report_revision w on w.report_revision_id = b.report_revision_id and w.status not in ('cancelled', 'entered_in_error')
        join health.examination e on e.examination_id = t.examination_id
        where b.subject_id = s.subject_id and b.normalized_test_id = s.normalized_test_id and b.unit_original is not distinct from s.unit_original
          and b.value_text is not null and e.identity_state = 'verified' and e.collected_at < x.collected_at
        order by e.collected_at desc, b.result_id limit 1)) order by s.no), '[]')
    from shown s where s.no > v_from and s.no <= v_from + c_page)
  into v_total, v_rows;
  return ops.frame(ops.clock_now(), jsonb_build_object('examination_id', x.examination_id, 'facility', x.facility_label, 'collected_at', x.collected_at,
      'performed_on', x.performed_on, 'visit_id', null, 'declared_row_count', r.declared_row_count, 'total_rows', v_total, 'rows', v_rows,
      'report', jsonb_build_object('report_id', d.report_id, 'revision', r.revision_no, 'status', r.status, 'revisions',
        (select jsonb_agg(jsonb_build_object('revision', w.revision_no, 'status', w.status, 'issued_on', w.issued_on) order by w.revision_no desc)
         from health.report_revision w where w.report_id = d.report_id and w.subject_id = d.subject_id))))
    || jsonb_build_object('next_cursor', case when v_total > v_from + c_page then format('%s~%s', r.report_revision_id, v_from + c_page) end);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Writes: receipt, refusal, submission, closure
------------------------------------------------------------------------------------------------------------------------

-- Which record a refused write was about, as a digest. A later write of the same record closes the line.
alter table ops.exception add column business_key bytea check (octet_length(business_key) = 32);
create index exception_business_key on ops.exception (tenant_id, business_key) where state = 'open' and business_key is not null;
grant insert (business_key) on ops.exception to aidar_app;
grant select (business_key) on ops.exception to aidar_export;

-- The receipt of an earlier call of this caller with this key, or null. {"conflict": true} when the key stood for
-- something else. The lock makes a repetition at the same moment wait for the first one.
create function ops.earlier_receipt(p_operation text, p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare r ops.receipt;
begin
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(access.ctx_principal(), p_operation, p ->> 'request_key')::text, 0));
  select * into r from ops.receipt x where x.tenant_id = access.ctx_tenant() and x.principal_id = access.ctx_principal()
    and x.operation = p_operation and x.request_key = p ->> 'request_key';
  if not found then return null; end if;
  if r.fingerprint <> decode(p ->> 'fingerprint', 'hex') then return '{"conflict": true}'; end if;
  return jsonb_build_object('outcome', 'replay', 'data',
    r.result || jsonb_build_object('receipt_id', r.receipt_id, 'committed_at', r.committed_at));
end $$;

create function ops.keep_receipt(p_operation text, p jsonb, p_receipt uuid, p_outcome text, p_result jsonb, p_health uuid default null) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_at timestamptz;
begin
  insert into ops.receipt (tenant_id, receipt_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, health_subject_id)
  values (access.ctx_tenant(), p_receipt, access.ctx_kind(), access.ctx_principal(), p_operation, p ->> 'request_key',
          decode(p ->> 'fingerprint', 'hex'), p_outcome, p_result, p_health) returning committed_at into v_at;
  return jsonb_build_object('outcome', p_outcome, 'data', p_result || jsonb_build_object('receipt_id', p_receipt, 'committed_at', v_at));
end $$;

create function ops.audit(p_action text, p_object_kind text, p_object uuid, p_outcome text, p_reason text, p_health uuid default null) returns void
language sql volatile set search_path = pg_catalog, ops, pg_temp as $$
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code, health_subject_id)
  values (access.ctx_tenant(), access.ctx_actor(), access.ctx_kind(), p_action, p_object_kind, p_object, p_outcome, p_reason, p_health)
$$;

-- A write that Aidar did not carry out for a business reason. It leaves one line for each caller, operation and request
-- key, however often it is repeated, and it changes no fact. A person sees the refusal at once, so only a held write
-- of a person leaves a line.
create function ops.refuse_write(p_operation text, p jsonb, p_reason text, p_business_key bytea) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.audit(p_operation, 'request', null, case p_reason when 'held' then 'held' else 'denied' end, p_reason);
  if access.ctx_kind() = 'user' and p_reason <> 'held' then return; end if;
  insert into ops.exception (tenant_id, kind, object_kind, source_ref, source_revision, next_action, business_key)
  values (access.ctx_tenant(), 'refused_write', p_operation, p ->> 'request_key', access.ctx_principal()::text, 'review.' || p_reason, p_business_key)
  on conflict (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision) where state = 'open' and source_ref is not null
  do update set last_seen = ops.clock_now(), next_action = excluded.next_action;
end $$;

-- p: request_key, fingerprint, input (aidar.event.v1). One transaction: the event with its version, the evidence, the
-- open item, the log entry, the audit row and the receipt.
create function api.submit_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'submit_event';
  v_source   jsonb := p -> 'input' -> 'source';
  v_new      jsonb := p -> 'input' -> 'event';
  v_quote    numeric := (v_new -> 'quote' ->> 'amount')::numeric;
  v_currency text := v_new -> 'quote' ->> 'currency';
  v_business bytea := sha256(convert_to(jsonb_build_array(v_new ->> 'kind', v_new ->> 'instance_ref', v_new ->> 'term_end')::text, 'utf8'));
  v_receipt  uuid := gen_random_uuid();
  v_earlier  jsonb;
  v_ids      uuid[];
  v_id       uuid;
  v_version  integer;
  v_state    text;
  v_change   text;
  v_held     boolean;
  v_older    boolean;
  v_evidence uuid;
  v_usable   boolean;
  v_result   jsonb;
  c source.connection;
  e life.event;
  v life.event_version;
  q life.event_evidence;
  o life.obligation;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', v_business);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  select * into c from source.connection x where x.connection_id::text = v_source ->> 'binding' and x.state <> 'removed';
  if not found then
    perform ops.audit(c_operation, 'connection', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  elsif c.state <> 'active' then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  elsif c.kind not in ('mail', 'drive') then
    return '{"outcome": "invalid", "issues": [{"path": ["source", "binding"], "reason": "issue.not_allowed"}]}';
  end if;

  if c.kind = 'mail' then
    insert into source.evidence (tenant_id, kind, connection_id, message_ref, message_revision)
      values (access.ctx_tenant(), 'mail_reference', c.connection_id, v_source ->> 'message_ref', v_source ->> 'revision') on conflict do nothing;
    select x.evidence_id, x.availability = 'available' into v_evidence, v_usable from source.evidence x
    where x.connection_id = c.connection_id and x.message_ref = v_source ->> 'message_ref' and x.message_revision = v_source ->> 'revision';
  else
    -- A file is known from the sweep of its drive. A submission cannot introduce one.
    select x.evidence_id, x.availability = 'available' into v_evidence, v_usable from source.drive_item i
    join source.item_revision r on r.drive_item_id = i.drive_item_id and r.revision_ref = v_source ->> 'revision'
    join source.evidence x on x.item_revision_id = r.item_revision_id
    where i.connection_id = c.connection_id and i.native_item_ref = v_source ->> 'message_ref' and i.removed_at is null;
  end if;
  if v_evidence is null then
    perform ops.audit(c_operation, 'evidence', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;

  -- Two first submissions of one renewal follow each other from here on, whatever their request keys are.
  perform pg_advisory_xact_lock(hashtextextended(access.ctx_tenant() || encode(v_business, 'hex'), 0));
  v_ids := array(select x.event_id from life.event x where x.kind = v_new ->> 'kind' and x.instance_ref = v_new ->> 'instance_ref'
    and x.term_end = (v_new ->> 'term_end')::date order by x.created_at);
  v_id := case cardinality(v_ids) when 1 then v_ids[1] end;
  if v_id is not null then
    select * into e from life.event x where x.event_id = v_id for update;
    select * into strict v from life.event_version x where x.event_id = v_id and x.version_no = e.row_version;
    select * into q from life.event_evidence x where x.event_id = v_id and x.role = 'quote' and x.currency = v_currency
      and exists (select 1 from source.evidence s where s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified'))
    order by x.linked_at desc, x.revision_no desc nulls last limit 1;
  end if;
  -- An older revision of the file that the current quote stands in. It supports what is known and replaces nothing.
  v_older := exists (select 1 from source.evidence s join source.item_revision r on r.item_revision_id = s.item_revision_id
    join source.item_revision n on n.drive_item_id = r.drive_item_id and n.revision_no < r.revision_no
    join source.evidence x on x.item_revision_id = n.item_revision_id
    where s.evidence_id = q.evidence_id and x.evidence_id = v_evidence);
  -- A decision that is awaited stays awaited when an older message arrives late.
  v_state := case when e.state = 'awaiting_decision' then e.state else v_new ->> 'state' end;
  v_held := cardinality(v_ids) > 1                                            -- which of them is meant is not known
    or not v_usable                                                           -- the source of the message was withdrawn
    or e.state not in ('proposed', 'awaiting_decision')                       -- decided already
    or v.change_key = 'event.corrected' and access.ctx_kind() <> 'user' and v_state <> e.state -- a person has corrected it
    or v_quote is not null and exists (select 1 from life.event_evidence x    -- the same message with another amount
         where x.event_id = v_id and x.evidence_id = v_evidence and x.role = 'quote' and (x.amount, x.currency) is distinct from (v_quote, v_currency));
  if v_held then
    perform ops.refuse_write(c_operation, p, 'held', v_business);
    return ops.keep_receipt(c_operation, p, v_receipt, 'held',
      jsonb_build_object('event_id', v_id, 'row_version', e.row_version, 'disposition', 'held'));
  end if;

  v_change := case when v_id is null then 'event.created'
    when v_quote is not null and q.event_evidence_id is null then 'event.quote_added'
    when v_quote is not null and q.amount <> v_quote and not v_older and not exists (select 1 from life.event_evidence x
           where x.event_id = v_id and x.evidence_id = v_evidence and x.role = 'quote') then 'event.quote_revised'
    when v_state <> e.state then 'event.' || v_state end;
  v_version := coalesce(e.row_version, 0) + (v_change is not null)::int;
  v_result := jsonb_build_object('row_version', v_version,
    'disposition', case when v_id is null then 'created' when v_change is null then 'unchanged' else 'revised' end);
  if v_id is null then
    v_id := gen_random_uuid();
    insert into life.event (tenant_id, event_id, domain, kind, service_code, instance_ref, term_end, state)
      values (access.ctx_tenant(), v_id, 'personal', v_new ->> 'kind', 'SVC-04', v_new ->> 'instance_ref', (v_new ->> 'term_end')::date, v_state);
  elsif v_change is not null then
    update life.event x set state = v_state, row_version = v_version where x.event_id = v_id;
  end if;
  v_result := ops.keep_receipt(c_operation, p, v_receipt, 'committed', jsonb_build_object('event_id', v_id) || v_result);

  if v_change is not null then
    insert into life.event_version (tenant_id, event_id, version_no, title, state, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
      values (access.ctx_tenant(), v_id, v_version, coalesce(v.title, 'Policy renewal'), v_state, coalesce(v.due_on, (v_new ->> 'term_end')::date),
              v.next_reminder_on, coalesce(v.fields, '{}'), v_change, access.ctx_actor(), access.ctx_kind(), v_receipt);
    insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance)
      values (access.ctx_tenant(), 'event', v_id, v_version, v_change, ops.clock_now(), (ops.clock_now() at time zone access.ctx_zone())::date,
              access.ctx_zone(), access.ctx_actor(), case access.ctx_kind() when 'user' then 'user' else 'operator' end);
  end if;
  -- A quote is a figure of its own only when it says something new. Otherwise the message supports what is known.
  if v_quote is not null and v_change in ('event.created', 'event.quote_added', 'event.quote_revised') then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, revision_no, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, 'quote', v_quote, v_currency,
              (select coalesce(max(x.revision_no), 0) + 1 from life.event_evidence x where x.event_id = v_id and x.role = 'quote'), v_receipt);
  elsif not exists (select 1 from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence) then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, case when v_quote is null then 'notice' else 'support' end, v_receipt);
  end if;
  insert into source.source_event (tenant_id, connection_id, message_ref, message_revision, occurrence, event_id, receipt_id)
    values (access.ctx_tenant(), c.connection_id, v_source ->> 'message_ref', v_source ->> 'revision', left(encode(v_business, 'hex'), 32), v_id, v_receipt)
    on conflict do nothing;

  -- One open item stands for the decision. A renewal whose item was closed does not get a second one.
  select * into o from life.obligation x where x.event_id = v_id and x.state in ('open', 'waiting', 'pending_approval') order by x.created_at limit 1 for update;
  if found then
    if v_state = 'awaiting_decision' and o.state = 'open' then
      update life.obligation x set state = 'pending_approval', row_version = x.row_version + 1 where x.obligation_id = o.obligation_id;
    end if;
  elsif not exists (select 1 from life.obligation x where x.event_id = v_id) then
    insert into life.obligation (tenant_id, event_id, domain, kind, service_code, title, state, due_on)
      values (access.ctx_tenant(), v_id, 'personal', 'follow_up', 'SVC-04', 'Decide on the policy renewal',
              case v_state when 'awaiting_decision' then 'pending_approval' else 'open' end, (v_new ->> 'term_end')::date);
  end if;
  update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'committed_later'
  where x.state = 'open' and x.kind = 'refused_write' and x.business_key = v_business;
  perform ops.audit(c_operation, 'event', v_id, 'committed', v_change);
  return v_result;
end $$;

-- p: request_key, fingerprint, id, expected_version, reason, note. Only a person closes a line, and never by filing.
create function api.close_exception(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_earlier jsonb;
  v_version integer;
  x ops.exception;
begin
  perform access.require_route('rest:closeException');
  v_earlier := ops.earlier_receipt('close_exception', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select * into x from ops.exception e where e.exception_id::text = p ->> 'id' for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  if x.state <> 'open' or x.row_version <> (p ->> 'expected_version')::integer then
    return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', x.row_version, 'fields', '{}'::jsonb));
  end if;
  update ops.exception e set state = 'resolved', closed_at = ops.clock_now(), closed_by = access.ctx_actor(),
    closed_reason = p ->> 'reason', closed_note = p ->> 'note' where e.exception_id = x.exception_id returning e.row_version into v_version;
  perform ops.audit('close_exception', 'exception', x.exception_id, 'committed', p ->> 'reason', x.health_subject_id);
  return ops.keep_receipt('close_exception', p, gen_random_uuid(), 'committed',
    jsonb_build_object('exception_id', x.exception_id, 'row_version', v_version, 'disposition', 'closed'), x.health_subject_id);
end $$;

grant execute on function
  source.expected_sources(timestamptz, text), source.coverage_of(jsonb), source.expected_json(timestamptz, text), source.count_of(bigint, text, jsonb),
  life.bucket_members(timestamptz, text), life.work_list(timestamptz, text), life.describe_item(text, uuid, text[], bigint, timestamptz, text),
  life.next_appointment(timestamptz, text, jsonb), life.valid_until(timestamptz, text, jsonb), life.money_text(numeric),
  life.fact(text, text, text, text, uuid[], text), life.event_detail(uuid, timestamptz, text), life.item_detail(uuid, text),
  ops.unfiled_urgent(), ops.frame(timestamptz, jsonb, jsonb), ops.snapshot_ref(timestamptz), ops.snapshot_at(text),
  ops.earlier_receipt(text, jsonb), ops.keep_receipt(text, jsonb, uuid, text, jsonb, uuid), ops.audit(text, text, uuid, text, text, uuid),
  ops.refuse_write(text, jsonb, text, bytea),
  api.home(jsonb), api.list_attention(jsonb), api.get_event(jsonb), api.open_original(jsonb), api.get_examination(jsonb),
  api.submit_event(jsonb), api.close_exception(jsonb) to aidar_app;
