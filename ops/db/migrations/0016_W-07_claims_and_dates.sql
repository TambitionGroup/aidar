-- Step W-07, for the screens: a claim names the fact that it would change, and the note of one claim can be listed.
-- The first day of a decision in a brief was the day before in every zone west of Greenwich.

-- The first day of an effective time as the contract writes it: a date, or an instant when the time of day matters.
create function knowledge.first_day(p_effective jsonb, p_zone text) returns date
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select case when length(p_effective ->> 'from') = 10 then (p_effective ->> 'from')::date
    else ((p_effective ->> 'from')::timestamptz at time zone p_zone)::date end
$$;
grant execute on function knowledge.first_day(jsonb, text) to aidar_app;

create or replace function api.list_claims(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page constant integer := 50;
  v_at   timestamptz := ops.clock_now();
  v_zone text;
  v_day  date;
  v_from bigint := 0;
  v_rows jsonb;
  v_next text;
begin
  perform access.require_route('rest:listClaims');
  v_zone := access.ctx_zone();
  v_day := (v_at at time zone v_zone)::date;
  -- The cursor names the last claim, so an answer given in between moves no other claim out of the pages.
  with claim as materialized (
    select c.*, row_number() over (order by c.meeting_start desc, c.note_ref, c.revision_no desc, c.claim_no, c.claim_id) as no from life.readable_claim c
  ), last as (
    select case when p ->> 'cursor' is null then 0 else (select c.no from claim c where 'c1.' || c.claim_id = p ->> 'cursor') end as no
  ), page as (
    select c.*, count(*) over () as total from claim c, last l
    where c.no > l.no and case
      when p ->> 'note_revision_id' is not null then c.meeting_revision_id::text = p ->> 'note_revision_id'
      when p ->> 'claim_id' is not null then c.meeting_revision_id = (select x.meeting_revision_id from claim x where x.claim_id::text = p ->> 'claim_id')
      when p ->> 'event_id' is not null then c.occurrence_event_id::text = p ->> 'event_id'
      else c.state = 'proposed' and (c.review_on is null or c.review_on <= v_day) end
    order by c.no limit c_page
  )
  select l.no, (select coalesce(jsonb_agg(jsonb_build_object('claim_id', c.claim_id, 'kind', c.kind, 'text', c.statement, 'owner', c.owner,
        'due_on', c.due_on, 'value', c.value_text, 'effective_on', c.effective_on, 'state', c.state, 'row_version', c.row_version,
        'review_on', c.review_on, 'undo_available', c.undo_available,
        'latest', case when c.disposition is not null then
          jsonb_build_object('disposition', c.disposition, 'decided_at', c.decided_at, 'corrected', c.corrected) end,
        'became', case when c.became_id is not null then
          jsonb_build_object('kind', c.became_kind, 'id', c.became_id, 'version', life.became_version(c.became_version)) end,
        'confirmed', case when c.predicate is not null then knowledge.shown_from(c.entity_node_id, c.predicate,
          coalesce(c.effective_on, v_day)::timestamp at time zone v_zone, v_zone) end,
        'fact', case when c.predicate is not null then jsonb_build_object('entity_id', c.entity_node_id, 'predicate', c.predicate, 'label_key', 'fact.' || c.predicate) end,
        'note', jsonb_build_object('revision_id', c.meeting_revision_id, 'revision_no', c.revision_no, 'observed_at', c.observed_at, 'evidence', c.evidence_id),
        'locator', (select jsonb_build_object('id', x.locator_id, 'position', coalesce(x.position, x.label)) from source.locator x where x.locator_id = c.locator_id),
        'meeting', (select jsonb_build_object('event_id', e.event_id, 'title', v.title, 'starts_at', v.starts_at) from life.event e
          join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = c.occurrence_event_id)) order by c.no), '[]') from page c),
    (select 'c1.' || (array_agg(c.claim_id order by c.no desc))[1] from page c having max(c.total) > c_page)
  into v_from, v_rows, v_next from last l;
  if v_from is null then return '{"outcome": "stale_cursor"}'; end if;
  return ops.frame(v_at, jsonb_build_object('claims', v_rows)) || jsonb_build_object('next_cursor', v_next);
end $$;

create or replace function api.meeting_brief(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_lines constant integer := 20;                   -- of one kind. The counts are exact.
  v_at        timestamptz := ops.clock_now();
  v_effective timestamptz := coalesce((p ->> 'effective_at')::timestamptz, v_at);
  v_known     timestamptz := least(coalesce((p ->> 'known_at')::timestamptz, v_at), v_at);
  v_zone      text;
  v_event     record;
  v_project   record;
  v_last      record;
  v_until     uuid[];                               -- the entries up to this meeting, and those before it
  v_before    uuid[];
  v_people    jsonb;
  v_counts    jsonb;
  v_lines     jsonb;
  v_hints     jsonb;
begin
  perform access.require_route('rest:prepareBrief');
  v_zone := access.ctx_zone();
  select e.event_id, e.state, v.title, v.starts_at, v.ends_at, v.fields, v.fields ->> 'series_ref' as series into v_event
  from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  where e.event_id::text = p ->> 'event_id' and e.kind = 'calendar_entry' and e.health_subject_id is null and v.starts_at is not null;
  if not found then return '{"outcome": "not_found"}'; end if;

  select n.node_id, (select w.label from knowledge.node_version w where w.node_id = n.node_id order by w.version_no desc limit 1) as name into v_project
  from knowledge.node n
  where n.node_id::text = coalesce(p ->> 'project_id', v_event.fields ->> 'project_id') and n.kind = 'project' and n.health_subject_id is null;
  if not found and p ->> 'project_id' is not null then return '{"outcome": "not_found"}'; end if;

  with linked as materialized (select l.* from life.linked_events(v_project.node_id, v_event.series, v_known) l where l.starts_at < v_event.starts_at)
  select (select coalesce(array_agg(l.event_id), '{}') from linked l) into v_before;
  v_until := v_before || v_event.event_id;
  select l.event_id, l.starts_at into v_last from life.linked_events(null, v_event.series, v_known) l
  where l.starts_at < v_event.starts_at and l.state = 'confirmed' order by l.starts_at desc, l.event_id limit 1;

  with claim as (                                   -- only of notes that may be read now, and never of this meeting itself
    select c.*, case c.kind when 'question' then 'question' else 'obligation' end as line_kind from life.readable_claim c
    join source.meeting_binding b on b.meeting_binding_id = c.meeting_binding_id and b.state = 'active'
    join source.connection s on s.connection_id = b.connection_id and s.state = 'active'
    join source.meeting_revision r on r.meeting_revision_id = c.meeting_revision_id and r.binding_epoch = b.epoch
    where c.occurrence_event_id = any (v_before) and c.health_subject_id is null and c.observed_at <= v_known
      and (c.kind = 'question' and c.state in ('proposed', 'confirmed') or c.kind = 'action' and c.state = 'proposed')
  ), line as materialized (
    select 1 as part, 'decision' as kind, s.place, life.line('decision', s.statement -> 'value' ->> 'text', case when s.doubt then 'disputed' else 'confirmed' end,
      p_fact => jsonb_build_object('entity_id', v_project.node_id, 'predicate', s.statement -> 'predicate', 'label_key', s.statement -> 'label_key'),
      p_since => knowledge.first_day(s.statement -> 'effective', v_zone), p_sources => s.statement -> 'sources') as line
    from knowledge.statements(v_project.node_id, v_effective, v_known, v_at, v_zone) s
    union all
    select 2, w.kind, w.place, w.line from life.open_work(v_until, v_known, v_zone) w
    union all
    select 3, c.line_kind, row_number() over (order by c.meeting_start desc, c.claim_no, c.claim_id),
      life.line(c.line_kind, c.statement, case c.kind when 'question' then 'unresolved' else 'pending_review' end, c.claim_id,
        p_since => (c.meeting_start at time zone v_zone)::date, p_party => c.owner, p_due => to_jsonb(c.due_on), p_review_on => c.review_on,
        p_sources => jsonb_build_array(source.reference(c.evidence_id)))
    from claim c
    union all
    select 4, f.kind, f.place, f.line from life.changed_files(v_until, v_last.starts_at, v_known) f
  ), numbered as (
    select l.*, array_position('{decision,obligation,waiting,question,document}'::text[], l.kind) as section,
      row_number() over (partition by l.kind order by l.part, l.place) as no from line l
  )
  select (select jsonb_object_agg(k.kind, (select count(*) from line l where l.kind = k.kind))
      from unnest('{decision,obligation,waiting,question,document}'::text[]) k (kind)),
    (select coalesce(jsonb_agg(n.line order by n.section, n.no), '[]') from numbered n where n.no <= c_lines),
    -- A rule makes each suggestion from one recorded gap, and the reason names it.
    (select coalesce(jsonb_agg(h.hint order by h.place, h.no), '[]') from (
      select 1 as place, n.no, jsonb_build_object('record_id', n.line -> 'record_id',
        'text', jsonb_build_object('key', 'suggest.ask_before', 'params', jsonb_build_object('party', n.line -> 'party')),
        'reason', jsonb_build_object('key', 'suggest.since', 'params', jsonb_build_object('since', n.line -> 'since'))) as hint
      from numbered n where n.kind = 'waiting' and v_event.starts_at > v_at
      union all
      select 2, n.no, jsonb_build_object('record_id', n.line -> 'record_id',
        'text', jsonb_build_object('key', 'suggest.set_date', 'params', jsonb_build_object('title', n.line -> 'text')),
        'reason', '{"key": "suggest.no_date"}'::jsonb)
      from numbered n where n.kind = 'obligation' and n.line ->> 'state' = 'open' and n.line ->> 'due' is null
      order by 1, 2 limit 5) h)
  into v_counts, v_lines, v_hints;
  v_people := life.people_of(v_event.fields, v_effective, v_known);

  return ops.frame(v_at, jsonb_build_object(
    'occurrence', jsonb_build_object('event_id', v_event.event_id, 'title', v_event.title, 'state', v_event.state, 'starts_at', v_event.starts_at,
      'ends_at', v_event.ends_at, 'project', case when v_project.node_id is not null then
        jsonb_build_object('entity_id', v_project.node_id, 'name', v_project.name) end),
    'prepared_at', v_at, 'clocks_used', jsonb_build_object('effective_at', v_effective, 'known_at', v_known),
    'last_meeting', case when v_last.event_id is not null then jsonb_build_object('event_id', v_last.event_id, 'starts_at', v_last.starts_at) end,
    'counts', v_counts || jsonb_build_object('people', jsonb_array_length(v_people)), 'items', v_lines, 'people', v_people,
    'coverage', source.brief_coverage(v_at, v_zone, v_last.starts_at), 'suggestions', v_hints),
    source.coverage_of(source.expected_json(v_at, v_zone)));
end $$;
