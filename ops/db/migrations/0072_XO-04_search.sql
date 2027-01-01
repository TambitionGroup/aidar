-- XO-04: the reading of records for an external author (API 07, search_records). It gives what is open, what falls into a
-- window of days and what changed since a moment, each with the version to name in publish_brief. Words come with KD-07.

set local role aidar_ddl;

-- Every record of the caller that is open, or that changed since the given moment. first_day is the day it is known by, and
-- last_day the end of it. A record that could not stand in a brief is not in the list.
create function report.candidates(p_at timestamptz, p_zone text, p_kinds text[], p_since timestamptz)
  returns table(kind text, id uuid, days date[], first_day date, over boolean, changed_at timestamptz)
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with day as (select (p_at at time zone p_zone)::date as today),
  logged as materialized (
    select l.object_kind, l.object_id, max(l.recorded_at) as at from report.daily_log l
    where p_since is not null and l.business_date >= (p_since at time zone 'UTC')::date - 1 and l.recorded_at >= p_since group by 1, 2
  ), reminder as materialized (
    select r.obligation_id, r.event_id, array_agg(coalesce(r.remind_on, (r.remind_at at time zone p_zone)::date)) as days
    from life.reminder r where r.state = 'active' group by 1, 2
  ), record as (
    select 'event' as kind, e.event_id as id, v.due_on as due, (v.starts_at at time zone p_zone)::date as starts, (coalesce(v.ends_at, v.starts_at) at time zone p_zone)::date as ends,
      null::date as looks, e.state in ('cancelled', 'done') as over, v.recorded_at as changed_at
    from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.state <> 'withdrawn'
    union all
    select 'obligation', o.obligation_id, coalesce(o.due_on, (o.due_at at time zone p_zone)::date), null, null, o.next_review_on, o.state not in ('open', 'waiting', 'pending_approval'),
      greatest(o.created_at, v.recorded_at)
    from life.obligation o left join life.event e on e.event_id = o.event_id left join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    union all
    select 'proposal', x.proposal_id, (x.expires_at at time zone p_zone)::date, null, null, null, x.state <> 'proposed' or coalesce(x.expires_at <= p_at, false),
      greatest(x.first_proposed_at, r.made_at, (select max(d.decided_at) from life.proposal_decision d where d.proposal_id = x.proposal_id))
    from life.proposal x join life.proposal_revision r on r.proposal_id = x.proposal_id and r.revision_no = x.current_revision_no where x.state <> 'withdrawn'
    union all
    select 'claim', c.claim_id, c.due_on, null, null, c.review_on, c.state <> 'proposed', greatest(c.created_at, c.decided_at, c.observed_at)
    from life.readable_claim c where c.state <> 'superseded'
    union all
    select 'exception', f.exception_id, null, null, null, null, f.state <> 'open', greatest(f.last_seen, f.closed_at) from ops.exception f
    where f.kind in ('failed_read', 'held_read', 'partial_read', 'marked_urgent_unplaced', 'unknown_location', 'held_message')
      and (f.kind = 'marked_urgent_unplaced' or not source.on_hold(array[f.evidence_id]))
  )
  select r.kind, r.id, array_remove(array[r.due, r.looks] || m.days || array(select d::date from generate_series(r.starts, least(r.ends, r.starts + 366), interval '1 day') d), null),
    coalesce(r.due, r.starts, r.looks), r.over or coalesce(r.due is null and r.ends < day.today, false), greatest(r.changed_at, l.at)
  from day, record r
  left join logged l on l.object_kind = r.kind and l.object_id = r.id
  left join lateral (select array_agg(x) as days from reminder m, unnest(m.days) x where case r.kind when 'event' then m.event_id = r.id when 'obligation' then m.obligation_id = r.id end) m on true
  where r.kind = any (p_kinds)
$$;

-- One record as an author reads it. Who may not read a name has a neutral title.
create function report.found_json(p_kind text, p_id uuid, p_buckets text[], p_changed timestamptz, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  s record;
  r record;
  v_health boolean;
  v_lost   boolean;
begin
  select * into s from report.record_state(p_kind, p_id);
  if not found or not s.current then return null; end if;
  v_health := s.person is not null;
  -- The words of an open item go with its last source, unless a person wrote or approved them. Its type and its day stay.
  v_lost := p_kind = 'obligation' and s.lost is not null and not exists (select 1 from life.obligation o join life.event_version v on v.event_id = o.event_id
    where o.obligation_id = p_id and v.actor_kind = 'user');
  if p_kind = 'event' then
    select e.kind as type, e.service_code as service, e.state, v.title, to_jsonb(v.due_on) as due, v.starts_at, v.ends_at, null::text as waiting_on into strict r
    from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_id;
  elsif p_kind = 'obligation' then
    select o.kind as type, o.service_code as service, o.state, o.title, coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)) as due, null::timestamptz as starts_at, null::timestamptz as ends_at, o.waiting_on into strict r
    from life.obligation o where o.obligation_id = p_id;
  elsif p_kind = 'proposal' then
    select x.kind as type, x.service_code as service, x.state, v.title, to_jsonb(x.expires_at) as due, null::timestamptz as starts_at, null::timestamptz as ends_at, null::text as waiting_on into strict r
    from life.proposal x join life.proposal_revision v on v.proposal_id = x.proposal_id and v.revision_no = x.current_revision_no where x.proposal_id = p_id;
  elsif p_kind = 'claim' then
    select c.kind as type, null::text as service, c.state, c.statement as title, to_jsonb(c.due_on) as due, null::timestamptz as starts_at, null::timestamptz as ends_at, null::text as waiting_on into strict r
    from life.readable_claim c where c.claim_id = p_id;
  else
    select f.kind as type, null::text as service, f.state, null::text as title, null::jsonb as due, null::timestamptz as starts_at, null::timestamptz as ends_at, null::text as waiting_on into strict r
    from ops.exception f where f.exception_id = p_id;
  end if;
  return jsonb_build_object('record', jsonb_build_object('kind', p_kind, 'id', p_id, 'version', s.version),
    'title', case when p_kind = 'exception' then jsonb_build_object('neutral_key', case r.type when 'held_message' then 'title.message_waits' else 'title.processing_failure' end)
      when v_lost and not v_health then '{"neutral_key": "title.source_unavailable"}' when not v_health then jsonb_build_object('text', r.title) when p_kind = 'event' then life.neutral_title(p_id)
      when p_kind = 'proposal' then '{"neutral_key": "title.health_change"}' else '{"neutral_key": "title.health_follow_up"}' end,
    'type', r.type, 'service', r.service, 'state', r.state, 'buckets', to_jsonb(coalesce(p_buckets, '{}')), 'due', r.due, 'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'remind_on', (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
      where m.state = 'active' and case p_kind when 'event' then m.event_id = p_id when 'obligation' then m.obligation_id = p_id end),
    'waiting_on', case when not v_health and not v_lost then r.waiting_on end,
    'facts', case when p_kind = 'event' then (select coalesce(jsonb_agg(f - 'state' - 'evidence' order by n), '[]')
      from jsonb_array_elements(life.event_detail(p_id, p_at, p_zone) -> 'facts') with ordinality x (f, n) where f ->> 'state' in ('current', 'missing')) else '[]' end,
    'changed_at', p_changed, 'people', to_jsonb(array_remove(array[s.person], null)),
    'evidence', (select coalesce(jsonb_agg(x.evidence_id order by x.at desc, x.evidence_id), '[]') from (
      select e.evidence_id, coalesce(e.source_at, e.observed_at) as at from source.evidence e where e.evidence_id = any (s.evidence) order by 2 desc, 1 limit 20) x),
    'sources', (select coalesce(jsonb_agg(distinct c.account_alias), '[]') from source.evidence e join source.connection c on c.connection_id = e.connection_id where e.evidence_id = any (s.evidence)));
end $$;

create function api.search_records(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page   constant integer := 50;
  f        jsonb := p -> 'filter';
  v_at     timestamptz := ops.clock_now();
  v_zone   text;
  v_from   date := (f ->> 'from')::date;
  v_to     date := (f ->> 'to')::date;
  v_since  timestamptz := (f ->> 'changed_since')::timestamptz;
  v_kinds  text[] := '{event,obligation,proposal,claim,exception}';
  v_digest text;
  v_mark   text[];
  v_rows   jsonb;
  v_next   text;
  v_cover  jsonb;
begin
  perform access.require_route('mcp:search_records');
  -- An empty list would say that there is nothing.
  if p ->> 'query' is not null or f ->> 'kind' not in ('records', 'brief') then return '{"outcome": "capability_blocked"}'; end if;
  v_zone := access.ctx_zone();
  v_cover := source.coverage_of(source.expected_json(v_at, v_zone));
  if f ->> 'kind' = 'brief' then
    return ops.frame(v_at, '{"kind": "brief"}'::jsonb || report.brief_day((f ->> 'date')::date, v_at, v_zone), v_cover);
  end if;
  if f -> 'kinds' is not null then select array_agg(x) into v_kinds from jsonb_array_elements_text(f -> 'kinds') x; end if;
  -- A cursor belongs to one client, one question and one day.
  v_digest := left(encode(sha256(convert_to(jsonb_build_array('search', access.ctx_principal(), (v_at at time zone v_zone)::date, v_from, v_to, v_since,
    (select jsonb_agg(x order by x) from unnest(v_kinds) x))::text, 'utf8')), 'hex'), 16);
  if p ->> 'cursor' is not null then
    v_mark := regexp_match(p ->> 'cursor', '^r1\.([0-9a-f]{16})\.(\d{4}-\d\d-\d\d|infinity)\.([a-z]{1,20})\.([0-9a-f-]{36})$');
    if v_mark is null or v_mark[1] <> v_digest or not pg_input_is_valid(v_mark[2], 'date') or not pg_input_is_valid(v_mark[4], 'uuid') then return '{"outcome": "stale_cursor"}'; end if;
  end if;

  with hit as materialized (
    select c.kind, c.id, coalesce(c.first_day, 'infinity') as day, c.changed_at from report.candidates(v_at, v_zone, v_kinds, v_since) c
    where (v_since is null or c.changed_at >= v_since)
      -- What is over stands only in an answer about changes or about the past.
      and (not c.over or v_since is not null or v_from is not null and c.kind = 'event')
      and (v_from is null and (v_to is null or c.days = '{}') or exists (select 1 from unnest(c.days) d where (v_from is null or d >= v_from) and (v_to is null or d <= v_to)))
      and (v_mark is null or (coalesce(c.first_day, 'infinity'), c.kind, c.id) > (v_mark[2]::date, v_mark[3], v_mark[4]::uuid))
    order by 3, 1, 2 limit c_page + 1
  ), page as materialized (select h.*, row_number() over (order by h.day, h.kind, h.id) as n from hit h),
  bucket as materialized (select m.object_kind, m.object_id, array_agg(m.bucket order by m.bucket) as buckets from life.bucket_members(v_at, v_zone) m group by 1, 2)
  select coalesce(jsonb_agg(j.row order by x.n) filter (where j.row is not null), '[]'),
    case when max(x.n) is not null and (select count(*) from page) > c_page then (select format('r1.%s.%s.%s.%s', v_digest, l.day, l.kind, l.id) from page l where l.n = c_page) end
  into v_rows, v_next
  from (select * from page where n <= c_page) x left join bucket b on b.object_kind = x.kind and b.object_id = x.id
  cross join lateral (select report.found_json(x.kind, x.id, b.buckets, x.changed_at, v_at, v_zone) as row) j;
  return ops.frame(v_at, jsonb_build_object('kind', 'records', 'rows', v_rows), v_cover) || jsonb_build_object('next_cursor', v_next);
end $$;
grant execute on function report.candidates(timestamptz, text, text[], timestamptz), report.found_json(text, uuid, text[], timestamptz, timestamptz, text),
  api.search_records(jsonb) to aidar_app;

do $$
declare
  v_text text := pg_get_functiondef('access.tools()'::regprocedure);
  c_was constant text := '(''search_records'', ''aidar.search'', false, false)';
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'access.tools() has another text than expected'; end if;
  execute replace(v_text, c_was, '(''search_records'', ''aidar.search'', false, true)');
end $$;
