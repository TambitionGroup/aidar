-- Step PA-04: the Daily Log (BRD LOG-01, LOG-02; API 05A, GET /daily-log).
-- 1. What is unfinished, sorted into the six outcomes of the evening. It uses the lists of Home, so both say the same.
-- 2. The entries of one day. A stored entry is never changed: what rests on a withdrawn source is left out when it is read.
-- 3. The summary of the log on Home.

------------------------------------------------------------------------------------------------------------------------
-- What is unfinished
------------------------------------------------------------------------------------------------------------------------

-- One row for each open object of Home and each open item that rests, with its outcome and what happens next.
-- Deferred is what comes back on a later day: an item whose next reminder is still to come, and a statement that was put off.
create function life.unfinished(p_at timestamptz, p_zone text)
  returns table(object_kind text, object_id uuid, event_id uuid, buckets text[], outcome text, next jsonb, place bigint)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with day as (select (p_at at time zone p_zone)::date as today),
  work as materialized (select * from life.work_list(p_at, p_zone)),
  object as (
    select w.object_kind, w.object_id, w.buckets, w.place, false as urgent from work w
    union all
    select 'exception', (u ->> 'exception_id')::uuid, '{processing_failures}', 0, true from jsonb_array_elements(ops.unfiled_urgent()) u
    union all
    select 'obligation', o.obligation_id, '{}', 1000000 + row_number() over (order by coalesce(o.due_on, o.due_at::date) nulls last, o.created_at, o.obligation_id), false
    from life.obligation o where o.state in ('open', 'waiting', 'pending_approval')
      and not exists (select 1 from work w where w.object_kind = 'obligation' and w.object_id = o.obligation_id)
    union all
    select 'claim', c.claim_id, '{}', 2000000 + row_number() over (order by c.review_on, c.created_at, c.claim_id), false
    from day, life.readable_claim c where c.state = 'proposed' and c.disposition = 'defer' and c.review_on > day.today
  ), known as (
    select x.*, o.event_id as of_event, o.waiting_on, o.next_review_on, o.health_subject_id, coalesce(o.due_on, (o.due_at at time zone p_zone)::date) as due,
      case when x.object_kind = 'claim' then (select c.review_on from life.meeting_claim c where c.claim_id = x.object_id and x.buckets = '{}')
           when not x.buckets && '{overdue,due_today,active_reminders}' then (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date))
             from life.reminder m where m.obligation_id = x.object_id and m.state = 'active') end as back_on,
      exists (select 1 from ops.exception f where f.exception_id = x.object_id and f.kind <> 'held_message') and not x.urgent as plain_failure
    from object x left join life.obligation o on x.object_kind = 'obligation' and o.obligation_id = x.object_id
  )
  select k.object_kind, k.object_id, case k.object_kind when 'event' then k.object_id else k.of_event end, k.buckets, s.outcome,
    case s.outcome
      when 'failed' then case when k.plain_failure then '{"key": "next.stays_open"}' else '{"key": "next.your_answer"}' end::jsonb
      when 'approval' then '{"key": "next.your_decision"}'
      when 'waiting' then case when k.next_review_on is not null then jsonb_build_object('key', 'next.look_again', 'params', jsonb_build_object('date', k.next_review_on))
        when k.health_subject_id is null then jsonb_build_object('key', 'next.waits_for', 'params', jsonb_build_object('party', k.waiting_on)) else '{"key": "next.waits"}' end
      when 'deferred' then jsonb_build_object('key', case k.object_kind when 'claim' then 'next.look_again' else 'next.remind' end, 'params', jsonb_build_object('date', k.back_on))
      else case when k.object_kind = 'claim' then '{"key": "next.your_answer"}' when k.due is null then '{"key": "next.stays_open"}'
        else jsonb_build_object('key', 'next.due', 'params', jsonb_build_object('date', k.due)) end end, k.place
  from known k cross join day
  cross join lateral (select case when 'processing_failures' = any (k.buckets) then 'failed' when 'approval_needed' = any (k.buckets) then 'approval'
    when 'waiting_on_others' = any (k.buckets) then 'waiting' when k.back_on > day.today then 'deferred' else 'pending' end as outcome) s
  where k.buckets <> '{agenda_today}'                                     -- an appointment of today is no work that is left
$$;
grant execute on function life.unfinished(timestamptz, text) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The entries
------------------------------------------------------------------------------------------------------------------------

-- A proposal on hold is on no list. One that ended with its source is not shown either.
create function life.is_shown(p life.proposal) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select not (life.is_held(p) or p.state = 'withdrawn' and exists (select 1 from life.proposal_revision r
    join source.evidence e on e.evidence_id = r.evidence_id and e.availability not in ('available', 'unverified')
    where r.proposal_id = p.proposal_id and r.revision_no = p.current_revision_no))
$$;
grant execute on function life.is_shown(life.proposal) to aidar_app;
create or replace function life.item_detail(p_id uuid, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when not exists (select 1 from life.proposal x where x.proposal_id = p_id and not life.is_shown(x)) then life.record_detail(p_id, p_zone) end
$$;

-- What an entry rests on. An entry of a fact stands for the versions of one receipt: the ones up to its number.
create function report.entry_sources(l report.daily_log) returns table(evidence_id uuid, usable boolean, source_alias text, at timestamptz)
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select e.evidence_id, e.availability = 'available' or e.availability = 'unverified' and l.object_kind not in ('claim', 'edge'), c.account_alias,
    coalesce(e.source_at, e.observed_at)
  from (
    select x.evidence_id from life.event_version v
    join life.event_evidence x on x.event_id = v.event_id
      and (x.receipt_id = v.receipt_id or x.receipt_id is null and v.receipt_id is null and x.linked_at = v.recorded_at)
    where l.object_kind = 'event' and v.event_id = l.object_id and v.version_no = l.material_revision
    union
    select unnest(life.proposal_sources(l.object_id)) where l.object_kind = 'proposal'
    union
    select r.evidence_id from life.meeting_claim m join source.meeting_revision r on r.meeting_revision_id = m.meeting_revision_id
    where l.object_kind = 'claim' and m.claim_id = l.object_id
    union
    select b.evidence_id from (select n.receipt_id from knowledge.edge_version n where n.edge_id = l.object_id and n.origin_version_id is null
        order by n.recorded_at, n.receipt_id offset l.material_revision - 1 limit 1) w
    join knowledge.edge_version v on v.edge_id = l.object_id and v.receipt_id = w.receipt_id
    join knowledge.edge_basis b on b.role = 'supports' and (b.edge_version_id = v.edge_version_id or b.decision_id = v.written_by_decision)
    where l.object_kind = 'edge'
    union
    select o.closure_evidence_id from life.obligation o where l.object_kind = 'obligation' and o.obligation_id = l.object_id and o.closure_evidence_id is not null) s
  join source.evidence e on e.evidence_id = s.evidence_id
  left join source.connection c on c.connection_id = e.connection_id
$$;
grant execute on function report.entry_sources(report.daily_log) to aidar_app;

-- An entry is shown while the caller may see its object and one of its sources is left. An entry without a source rests on
-- the word of the person. A kind of object that is not named here is not shown.
create function report.is_shown(l report.daily_log) returns boolean
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case l.object_kind
      when 'event' then exists (select 1 from life.event e where e.event_id = l.object_id)
      when 'proposal' then exists (select 1 from life.proposal x where x.proposal_id = l.object_id and life.is_shown(x))
      when 'claim' then exists (select 1 from life.meeting_claim c where c.claim_id = l.object_id)
      when 'edge' then exists (select 1 from knowledge.typed_edge e where e.edge_id = l.object_id)
      when 'obligation' then exists (select 1 from life.obligation o where o.obligation_id = l.object_id)
      else false end
    and coalesce((select bool_or(s.usable) from report.entry_sources(l) s), true)
$$;
grant execute on function report.is_shown(report.daily_log) to aidar_app;

-- When the event of an entry was withdrawn after it, and why.
create function report.withdrawal(l report.daily_log) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select jsonb_build_object('at', v.recorded_at, 'reason', v.reason) from life.event_version v
  where l.object_kind = 'event' and v.event_id = l.object_id and v.version_no > l.material_revision and v.change_key = 'event.withdrawn'
  order by v.version_no desc limit 1
$$;
grant execute on function report.withdrawal(report.daily_log) to aidar_app;

create function report.entry_json(l report.daily_log) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_actor  text := case l.provenance when 'user' then 'user' when 'operator' then 'client' else 'job' end;
  v_kind   text := case l.object_kind when 'claim' then 'review' when 'edge' then 'review' else 'event' end;
  v_record uuid := l.object_id;
  v_title  text;
  v_alias  text;
  v_ids    jsonb;
  c        life.meeting_claim;
begin
  if l.object_kind = 'event' then
    select v.title, v.actor_kind, case when e.kind in ('decision', 'review', 'case', 'experience') then e.kind else 'event' end
    into v_title, v_actor, v_kind from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = l.material_revision
    where e.event_id = l.object_id;
  elsif l.object_kind = 'proposal' then
    select v.title into v_title from life.proposal p
    join life.proposal_revision v on v.proposal_id = p.proposal_id and v.revision_no = p.current_revision_no where p.proposal_id = l.object_id;
  elsif l.object_kind = 'obligation' then
    select o.title into v_title from life.obligation o where o.obligation_id = l.object_id;
  elsif l.object_kind = 'claim' then
    select * into strict c from life.meeting_claim x where x.claim_id = l.object_id;
    v_title := c.statement;
    v_record := case when c.became_kind in ('event', 'deadline', 'proposal') then c.became_id end;
  else
    select n.label into v_title from knowledge.typed_edge e join knowledge.node_version n on n.node_id = e.from_node_id
    where e.edge_id = l.object_id order by n.version_no desc limit 1;
    v_record := null;
  end if;
  select (array_agg(s.source_alias order by s.at desc, s.evidence_id))[1], coalesce(jsonb_agg(s.evidence_id order by s.at desc, s.evidence_id) filter (where s.place <= 20), '[]')
  into v_alias, v_ids from (select x.*, row_number() over (order by x.at desc, x.evidence_id) as place from report.entry_sources(l) x where x.usable) s;
  return jsonb_build_object('id', l.log_id, 'kind', v_kind, 'occurred_at', l.occurred_at, 'recorded_at', l.recorded_at, 'record_id', v_record,
    'title', case when l.health_subject_id is null and v_title is not null then jsonb_build_object('text', v_title)
                  when l.object_kind = 'event' then life.neutral_title(l.object_id)
                  when l.object_kind = 'proposal' then '{"neutral_key": "title.health_change"}' else '{"neutral_key": "title.health_follow_up"}' end,
    'change', jsonb_build_object('key', l.change_type), 'actor', v_actor, 'self', v_actor in ('user', 'client') and l.actor = access.ctx_actor(),
    'origin', case when l.provenance = 'user' then '{"kind": "entered", "name": null}'
                   when l.certainty = 'reported' then '{"kind": "through_client", "name": null}' else jsonb_build_object('kind', 'source', 'name', v_alias) end,
    'certainty', l.certainty, 'withdrawn', report.withdrawal(l), 'evidence', v_ids,
    'corrects', (select b.log_id from report.daily_log b where b.log_id = l.supersedes and report.is_shown(b)));
end $$;
grant execute on function report.entry_json(report.daily_log) to aidar_app;

-- The kind under which an entry is listed, as in report.entry_json.
create function report.entry_kind(l report.daily_log) returns text
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case when l.object_kind in ('claim', 'edge') then 'review'
    when l.object_kind = 'event' then coalesce((select e.kind from life.event e where e.event_id = l.object_id and e.kind in ('decision', 'review', 'case', 'experience')), 'event')
    else 'event' end
$$;
grant execute on function report.entry_kind(report.daily_log) to aidar_app;

-- Entries in the given order, each with what became of its record and the next action. That is the open object of the entry
-- itself, or the open item of its event, or what a statement became.
create function report.describe_entries(p_entries uuid[], p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with open as materialized (select * from life.unfinished(p_at, p_zone) where cardinality(p_entries) > 0),
  page as materialized (select report.entry_json(l) as entry, l.object_kind, l.object_id, i.n
    from unnest(p_entries) with ordinality i (log_id, n) join report.daily_log l on l.log_id = i.log_id)
  select coalesce(jsonb_agg(g.entry || jsonb_build_object(
      'outcome', coalesce(u.outcome, (select 'completed' from life.obligation o where g.object_kind = 'obligation' and o.obligation_id = g.object_id and o.state = 'done')),
      'next_action', case when u.object_id is not null then life.describe_item(u.object_kind, u.object_id, u.buckets, 1, p_at, p_zone) -> 'next_action' end)
    order by g.n), '[]')
  from page g left join lateral (select * from open q where q.object_id in (g.object_id, (g.entry ->> 'record_id')::uuid) or q.event_id = g.object_id
    order by q.place limit 1) u on true
$$;
grant execute on function report.describe_entries(uuid[], timestamptz, text) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The outcomes of a day
------------------------------------------------------------------------------------------------------------------------

-- The six groups with their totals and the first p_most of each. An item that is done belongs to the day of its last entry.
create function report.outcomes(p_at timestamptz, p_zone text, p_most integer) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with item as (
    select u.outcome, u.object_kind, u.object_id, u.buckets, u.next, u.place from life.unfinished(p_at, p_zone) u
    union all
    select 'completed', 'obligation', o.obligation_id, '{}', '{"key": "next.nothing"}', row_number() over (order by max(l.recorded_at) desc, o.obligation_id)
    from report.daily_log l join life.obligation o on o.obligation_id = l.object_id and o.state = 'done'
    where l.object_kind = 'obligation' and l.business_date = (p_at at time zone p_zone)::date group by o.obligation_id
  ), placed as (select i.*, row_number() over (partition by i.outcome order by i.place, i.object_id) as rank from item i)
  select jsonb_agg(jsonb_build_object('outcome', g.outcome, 'total', (select count(*) from placed p where p.outcome = g.outcome),
      'items', (select coalesce(jsonb_agg(jsonb_build_object('record_id', p.object_id, 'next', p.next, 'title', d.item -> 'title',
          'next_action', d.item -> 'next_action') order by p.rank), '[]')
        from placed p cross join lateral (select life.describe_item(p.object_kind, p.object_id, p.buckets, p.rank, p_at, p_zone) as item offset 0) d
        where p.outcome = g.outcome and p.rank <= p_most)) order by g.place)
  from unnest('{completed,waiting,failed,deferred,pending,approval}'::text[]) with ordinality g (outcome, place)
$$;
grant execute on function report.outcomes(timestamptz, text, integer) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The counts of Home that were kept
------------------------------------------------------------------------------------------------------------------------

-- What a caller counts depends on the account and on the persons whose health it may read. Counts are given back only to a
-- caller for whom both are the same now.
create function report.home_scope() returns text
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select 'home.' || encode(sha256(convert_to(jsonb_build_array(access.ctx_actor(),
    (select coalesce(jsonb_agg(s order by s), '[]') from unnest(access.ctx_subjects('health.read')) s))::text, 'utf8')), 'hex')
$$;
grant execute on function report.home_scope() to aidar_app;

create function report.kept_counts(p_date date, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', h.built_at, 'counts', h.counts, 'coverage_complete', h.coverage_complete) order by h.built_at, h.generation), '[]')
  from (select * from report.projection_history x where x.kind = 'home' and x.scope_key = report.home_scope()
      and x.built_at >= p_date::timestamp at time zone p_zone and x.built_at < (p_date + 1)::timestamp at time zone p_zone
    order by x.built_at desc, x.generation desc limit 50) h
$$;
grant execute on function report.kept_counts(date, text) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The reading
------------------------------------------------------------------------------------------------------------------------

create function api.daily_log(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page  constant integer := 50;
  v_at    timestamptz := ops.clock_now();
  v_zone  text;
  v_today date;
  v_date  date;
  v_kind  text := p ->> 'kind';
  v_mark  text[];
  v_rows  uuid[];
  v_more  boolean;
  v_last  jsonb;
begin
  perform access.require_route('rest:getDailyLog');
  v_zone := access.ctx_zone();
  v_today := (v_at at time zone v_zone)::date;
  v_date := coalesce((p ->> 'date')::date, v_today);
  if p ->> 'cursor' is not null then
    -- A cursor belongs to one day and one kind, and names the last entry that was given.
    v_mark := regexp_match(p ->> 'cursor', '^d1\.(\d{4}-\d\d-\d\d)\.([a-z]+)\.(\d{1,17})\.([0-9a-f-]{36})$');
    if v_mark is null or (v_mark[1], v_mark[2]) is distinct from (v_date::text, coalesce(v_kind, 'all')) or not pg_input_is_valid(v_mark[4], 'uuid') then
      return '{"outcome": "stale_cursor"}';
    end if;
  end if;

  with hit as materialized (
    select l from report.daily_log l
    where l.business_date = v_date and (v_kind is null or report.entry_kind(l) = v_kind)
      and (v_mark is null or (l.recorded_at, l.log_id) < (timestamptz 'epoch' + v_mark[3]::bigint * interval '1 microsecond', v_mark[4]::uuid))
      and report.is_shown(l)
    order by l.recorded_at desc, l.log_id desc limit c_page + 1
  ), page as (select h.l, row_number() over (order by (h.l).recorded_at desc, (h.l).log_id desc) as n from hit h)
  select bool_or(x.n > c_page), (array_agg((x.l).log_id order by x.n) filter (where x.n <= c_page)),
    (array_agg(jsonb_build_array((extract(epoch from (x.l).recorded_at) * 1000000)::bigint, (x.l).log_id) order by x.n desc) filter (where x.n <= c_page))[1]
  into v_more, v_rows, v_last from page x;

  return ops.frame(v_at, jsonb_build_object('date', v_date, 'zone', v_zone, 'entries', report.describe_entries(v_rows, v_at, v_zone),
      -- In order first: whether an entry is shown is asked until one is, and never for all of them.
      'earlier', (select l.day from (select x.business_date as day, x as entry from report.daily_log x where x.business_date < v_date
        order by x.business_date desc offset 0) l where report.is_shown(l.entry) order by l.day desc limit 1),
      'later', (select l.day from (select x.business_date as day, x as entry from report.daily_log x where x.business_date > v_date
        order by x.business_date offset 0) l where report.is_shown(l.entry) order by l.day limit 1),
      'total', (select count(*) from report.daily_log l where l.business_date = v_date and report.is_shown(l) and report.withdrawal(l) is null),
      'outcomes', case when v_date = v_today then report.outcomes(v_at, v_zone, 20) end, 'counts', report.kept_counts(v_date, v_zone)),
      source.coverage_of(source.expected_json(v_at, v_zone)))
    || jsonb_build_object('next_cursor', case when v_more then format('d1.%s.%s.%s.%s', v_date, coalesce(v_kind, 'all'), v_last ->> 0, v_last ->> 1) end);
end $$;
grant execute on function api.daily_log(jsonb) to aidar_app;
