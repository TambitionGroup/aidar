-- Step W-07: the brief before a meeting and the page of a subject (TA 08B and 14C, Data Design section 10). Both are
-- computed for each request from rows that the caller may see now. Nothing is stored and no model is called.

------------------------------------------------------------------------------------------------------------------------
-- Parts that both share
------------------------------------------------------------------------------------------------------------------------

-- Where a statement comes from, as a line under it shows it. Null when the evidence cannot be opened any more.
create function source.reference(p_evidence uuid) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('kind', e.kind, 'evidence', e.evidence_id, 'source_alias', c.account_alias,
    'revision', coalesce(i.revision_no, m.revision_no), 'at', coalesce(e.source_at, e.observed_at))
  from source.evidence e
  left join source.connection c on c.connection_id = e.connection_id
  left join source.item_revision i on i.item_revision_id = e.item_revision_id
  left join source.meeting_revision m on m.evidence_id = e.evidence_id
  where e.evidence_id = p_evidence and e.availability = 'available' and e.health_subject_id is null
$$;

-- One line of a brief or a page. A line without its own record names its evidence or its fact.
create function life.line(p_kind text, p_text text, p_state text, p_record uuid default null, p_fact jsonb default null,
  p_since date default null, p_party text default null, p_due jsonb default null, p_review_on date default null, p_sources jsonb default '[]') returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('kind', p_kind, 'record_id', p_record, 'fact', p_fact, 'text', p_text, 'state', p_state, 'since', p_since,
    'party', p_party, 'due', p_due, 'review_on', p_review_on, 'sources', p_sources)
$$;

-- The meetings and entries of one project or one series. An entry about health is never one of them.
create function life.linked_events(p_project uuid, p_series text, p_known timestamptz)
returns table (event_id uuid, title text, state text, starts_at timestamptz, series_ref text, fields jsonb)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select e.event_id, v.title, e.state, v.starts_at, v.fields ->> 'series_ref', v.fields from life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  where e.health_subject_id is null and e.created_at <= p_known
    and (v.fields ->> 'series_ref' = p_series or v.fields ->> 'project_id' = p_project::text)
$$;

-- What is open and what is awaited for these entries, as it stands now, without what was written down later than p_known.
create function life.open_work(p_events uuid[], p_known timestamptz, p_zone text) returns table (kind text, place bigint, line jsonb)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select w.kind, row_number() over (partition by w.kind order by coalesce(o.due_at, o.due_on::timestamp at time zone p_zone) nulls last,
      o.waiting_since nulls last, o.created_at, o.obligation_id),
    life.line(w.kind, o.title, o.state, o.obligation_id, p_since => coalesce(o.waiting_since, (o.created_at at time zone p_zone)::date),
      p_party => o.waiting_on, p_due => coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)), p_review_on => o.next_review_on)
  from life.obligation o cross join lateral (select case when o.waiting_on is null then 'obligation' else 'waiting' end as kind) w
  where o.event_id = any (p_events) and o.health_subject_id is null and o.state in ('open', 'waiting', 'pending_approval') and o.created_at <= p_known
$$;

-- The files of these entries with a revision after p_after: the latest one that was known at p_known.
create function life.changed_files(p_events uuid[], p_after timestamptz, p_known timestamptz) returns table (kind text, place bigint, line jsonb)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select 'document', row_number() over (order by f.at desc, f.drive_item_id), life.line('document', f.name_label,
    case when f.revision_no > 1 then 'changed' else 'new' end, p_sources => jsonb_build_array(source.reference(f.evidence_id)))
  from (select distinct on (d.drive_item_id) d.drive_item_id, r.name_label, r.revision_no, e.evidence_id, coalesce(r.modified_at, r.observed_at) as at
        from life.event_evidence x
        join source.evidence e on e.evidence_id = x.evidence_id and e.availability = 'available' and e.health_subject_id is null
        join source.item_revision r on r.item_revision_id = e.item_revision_id
        join source.drive_item d on d.drive_item_id = r.drive_item_id and d.removed_at is null
        where x.event_id = any (p_events) and x.linked_at <= p_known and r.observed_at <= p_known
        order by d.drive_item_id, r.revision_no desc) f
  where p_after is null or f.at > p_after
$$;

-- The newer word against an answer, or a word that cannot be placed in time. The history of the fact tells what it is.
create function knowledge.in_doubt(p_edge uuid, p_origin uuid, p_effective timestamptz, p_known timestamptz) returns boolean
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select knowledge.support_of(p_origin, 'contradicts') <> '[]' or exists (
    select 1 from knowledge.assertion_supported o join knowledge.edge_version a on a.edge_version_id = p_origin
    where o.edge_id = p_edge and o.recorded_at <= p_known and o.recorded_at > a.recorded_at
      and (o.state = 'disputed' or o.state = 'confirmed' and 'unknown' in (o.valid_from_state, o.valid_to_state))
      and (o.valid_from is null or o.valid_from <= p_effective) and (o.valid_to is null or p_effective < o.valid_to))
$$;

-- The facts of one subject at two clocks, each with where it comes from and with its value of today.
create function knowledge.statements(p_node uuid, p_effective timestamptz, p_known timestamptz, p_now timestamptz, p_zone text)
returns table (place bigint, doubt boolean, statement jsonb)
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select row_number() over (order by e.predicate, r.value_text, r.origin_version_id), d.doubt,
    jsonb_build_object('predicate', e.predicate, 'label_key', 'fact.' || e.predicate, 'value', knowledge.value_json(r.value_text, r.value_norm, r.object_node_id),
      'effective', knowledge.interval_json(r.valid_from, r.valid_to, r.valid_precision, p_zone),
      'known', jsonb_build_object('recorded_at', r.recorded_at, 'superseded_at', (select h.superseded_at from knowledge.history(e.edge_id, p_now) h
        where h.origin_version_id = r.origin_version_id and h.recorded_at = r.recorded_at
          and (h.valid_from, h.valid_to) is not distinct from (r.valid_from, r.valid_to))),
      'version_id', knowledge.version_of(e.edge_id, r), 'label', case when d.doubt then 'disputed' else 'source_confirmed' end,
      'current', (select knowledge.value_json(c.value_text, c.value_norm, c.object_node_id) from knowledge.resolve(e.edge_id, p_now, p_now) c
        where c.value_key = r.value_key limit 1),
      'decided_at', (select k.decided_at from knowledge.decision k where k.decision_id = a.written_by_decision),
      'sources', (select coalesce(jsonb_agg(s.ref order by s.ref ->> 'at', s.ref ->> 'evidence'), '[]') from (
        select source.reference((x.item ->> 'evidence')::uuid) as ref from jsonb_array_elements(knowledge.support_of(r.origin_version_id, 'supports')) x (item)
        where x.item ? 'evidence') s where s.ref is not null))
  from knowledge.typed_edge e cross join lateral knowledge.resolve(e.edge_id, p_effective, p_known) r
  join knowledge.edge_version a on a.edge_version_id = r.origin_version_id
  cross join lateral (select knowledge.in_doubt(e.edge_id, r.origin_version_id, p_effective, p_known) as doubt) d
  where e.from_node_id = p_node and e.health_subject_id is null
$$;

-- The people that an entry names, with what tells two of the same name apart. Whom the caller may not see is left out.
create function life.people_of(p_fields jsonb, p_effective timestamptz, p_known timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('entity_id', n.node_id, 'name', v.label, 'role', x.person ->> 'role', 'distinguishing_fact',
      (select r.value_text from knowledge.typed_edge e cross join lateral knowledge.resolve(e.edge_id, p_effective, p_known) r
       where e.from_node_id = n.node_id and e.predicate = 'relation' and e.health_subject_id is null limit 1)) order by x.no), '[]')
  from jsonb_array_elements(case when jsonb_typeof(p_fields -> 'people') = 'array' then p_fields -> 'people' else '[]' end) with ordinality x (person, no)
  join knowledge.node n on n.node_id::text = x.person ->> 'entity_id' and n.health_subject_id is null
  cross join lateral (select w.label from knowledge.node_version w where w.node_id = n.node_id order by w.version_no desc limit 1) v
$$;

------------------------------------------------------------------------------------------------------------------------
-- The brief before a meeting
------------------------------------------------------------------------------------------------------------------------

-- The days of history that a provider of notes still hands out. Older notes cannot be read, which is not a deletion.
create function source.note_history_days() returns integer
language sql immutable set search_path = pg_catalog, source, pg_temp as $$ select 30 $$;

-- What was read of each source. A failure is a code and never names or counts what was not read.
create function source.brief_coverage(p_at timestamptz, p_zone text, p_last timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'source_alias', r.alias, 'folder', r.folder, 'state', r.state,
      'first_readable_on', r.first_on, 'read_through', r.through, 'failure', r.failure) order by r.place, r.alias, r.folder), '[]')
  from (
    select 1 as place, 'notes' as kind, c.account_alias as alias, b.folder_ref as folder, case when s.readable then 'partial' else 'unverified' end as state,
      case when s.readable then s.first_on end as first_on, b.last_verified_revision_at as through,
      case when b.state in ('suspended', 'unverified') then 'binding_changed'
           when s.readable and (p_last at time zone p_zone)::date < s.first_on then 'outside_window' end as failure
    from source.meeting_binding b join source.connection c on c.connection_id = b.connection_id
    cross join lateral (select b.state = 'active' and c.state = 'active' and b.last_verified_revision_at is not null as readable,
      greatest(b.earliest_accessible_date, (p_at at time zone p_zone)::date - source.note_history_days()) as first_on) s
    where b.state <> 'removed' and c.state <> 'removed' and b.health_subject_id is null
    union all
    select case e.kind when 'mail' then 2 when 'calendar' then 3 else 4 end, e.kind, e.source_alias, null,
      case when e.gap is null then 'verified' when e.gap = 'delayed' then 'partial' else 'unverified' end, null, e.verified_through, null
    from source.expected_sources(p_at, p_zone) e) r
$$;

-- p: event_id, project_id, effective_at, known_at. Whatever is not a meeting that the caller may see gives one answer.
create function api.meeting_brief(p jsonb) returns jsonb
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
      p_since => ((s.statement -> 'effective' ->> 'from')::timestamptz at time zone v_zone)::date, p_sources => s.statement -> 'sources') as line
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

-- A brief can be prepared for an appointment that belongs to a series or a project.
create or replace function life.next_appointment(p_at timestamptz, p_zone text, p_sources jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with today as (
    select e.event_id, v.title, v.starts_at, v.ends_at, e.health_subject_id is not null as health,
      e.health_subject_id is null and e.kind = 'calendar_entry' and v.fields ?| '{series_ref,project_id}' as brief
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
    'meeting_brief_available', t.brief,
    'verified_at', (select min((x ->> 'verified_through')::timestamptz) from jsonb_array_elements(p_sources) x where x ->> 'kind' = 'calendar'))
  from today t where t.starts_at > p_at order by t.starts_at, t.event_id limit 1
$$;

------------------------------------------------------------------------------------------------------------------------
-- The page of a subject
------------------------------------------------------------------------------------------------------------------------

-- The latest decision about a fact that still has its source: the value before it and the value that it set.
create function knowledge.last_change(p_node uuid, p_known timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select jsonb_build_object('predicate', x.predicate, 'label_key', 'fact.' || x.predicate, 'change', x.kind, 'decided_at', x.decided_at,
    'effective_from', (x.valid_from at time zone p_zone)::date, 'after', x.after, 'before', (
      select knowledge.value_json(r.value_text, r.value_norm, r.object_node_id)
      from knowledge.resolve(x.edge_id, coalesce(x.valid_from, x.decided_at), x.decided_at - interval '1 microsecond') r limit 1))
  from (select e.edge_id, e.predicate, d.kind, d.decided_at, h.valid_from, knowledge.value_json(h.value_text, h.value_norm, h.object_node_id) as after
        from knowledge.typed_edge e cross join lateral knowledge.history(e.edge_id, p_known) h
        join knowledge.edge_version a on a.edge_version_id = h.origin_version_id and a.recorded_at = h.recorded_at
        join knowledge.decision d on d.decision_id = a.written_by_decision
        where e.from_node_id = p_node and e.single_valued and e.health_subject_id is null and h.polarity
        order by d.decided_at desc, h.valid_from desc nulls last, e.predicate limit 1) x
$$;

-- p: entity_id, effective_at, known_at. A subject of somebody else, one of the health records and none give one answer.
create function api.resolve_page(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_lines constant integer := 50;
  v_at         timestamptz := ops.clock_now();
  v_effective  timestamptz := coalesce((p ->> 'effective_at')::timestamptz, v_at);
  v_known      timestamptz := least(coalesce((p ->> 'known_at')::timestamptz, v_at), v_at);
  v_zone       text;
  v_node       record;
  v_events     uuid[];
  v_statements jsonb;
  v_lines      jsonb;
  v_through    timestamptz;
begin
  perform access.require_route('rest:resolvePage');
  v_zone := access.ctx_zone();
  select n.node_id, n.kind, w.label, w.aliases into v_node from knowledge.node n
  cross join lateral (select v.label, v.aliases from knowledge.node_version v where v.node_id = n.node_id order by v.version_no desc limit 1) w
  where n.node_id::text = p ->> 'entity_id' and n.health_subject_id is null;
  if not found then return '{"outcome": "not_found"}'; end if;

  select coalesce(array_agg(l.event_id), '{}') into v_events from life.linked_events(v_node.node_id, null, v_known) l;
  select coalesce(jsonb_agg(s.statement order by s.place), '[]') into v_statements
  from knowledge.statements(v_node.node_id, v_effective, v_known, v_at, v_zone) s;
  select coalesce(jsonb_agg(x.line order by array_position('{obligation,waiting,claim,document}'::text[], x.kind), x.place), '[]') into v_lines from (
    select w.kind, w.place, w.line from life.open_work(v_events, v_known, v_zone) w
    union all
    select 'claim', row_number() over (order by c.meeting_start desc, c.claim_no, c.claim_id),
      life.line('claim', c.statement, 'pending_review', c.claim_id, p_since => (c.meeting_start at time zone v_zone)::date, p_party => c.owner,
        p_due => to_jsonb(c.due_on), p_review_on => c.review_on, p_sources => jsonb_build_array(source.reference(c.evidence_id)))
    from life.readable_claim c
    where c.state = 'proposed' and c.health_subject_id is null and c.observed_at <= v_known
      and (c.occurrence_event_id = any (v_events) or c.entity_node_id = v_node.node_id)
    union all
    select f.kind, f.place, f.line from life.changed_files(v_events, null, v_known) f) x where x.place <= c_lines;
  select max((s.at #>> '{}')::timestamptz) into v_through from jsonb_path_query(jsonb_build_array(v_statements, v_lines), 'strict $[*][*].sources[*].at') s (at);

  return ops.frame(v_at, jsonb_build_object(
    'subject', jsonb_build_object('entity_id', v_node.node_id, 'kind', v_node.kind, 'name', v_node.label, 'aliases', v_node.aliases),
    'clocks_used', jsonb_build_object('effective_at', v_effective, 'known_at', v_known), 'evidence_through', v_through,
    'statements', v_statements, 'what_changed', knowledge.last_change(v_node.node_id, v_known, v_zone), 'items', v_lines,
    'proposals', (select coalesce(jsonb_agg(jsonb_build_object('proposal_id', x.proposal_id, 'title', r.title, 'state', x.state, 'proposed_at', x.first_proposed_at)
        order by x.first_proposed_at desc, x.proposal_id), '[]')
      from life.proposal x join life.proposal_revision r on r.proposal_id = x.proposal_id and r.revision_no = x.current_revision_no
      where x.state = 'proposed' and (x.expires_at is null or x.expires_at > v_at) and x.health_subject_id is null and x.first_proposed_at <= v_known
        and coalesce(x.event_id::text, r.content ->> 'occurrence_id') = any (v_events::text[])),
    'upcoming', (select jsonb_build_object('event_id', l.event_id, 'title', l.title, 'starts_at', l.starts_at)
      from life.linked_events(v_node.node_id, null, v_known) l where l.starts_at > v_at and l.state = 'confirmed' order by l.starts_at, l.event_id limit 1),
    'people', coalesce((select life.people_of(l.fields, v_effective, v_known) from life.linked_events(v_node.node_id, null, v_known) l
      where l.fields ? 'people' order by l.starts_at desc nulls last, l.event_id limit 1), '[]')), source.coverage_of(source.expected_json(v_at, v_zone)));
end $$;

grant execute on function
  source.reference(uuid), life.line(text, text, text, uuid, jsonb, date, text, jsonb, date, jsonb), life.linked_events(uuid, text, timestamptz),
  life.open_work(uuid[], timestamptz, text), life.changed_files(uuid[], timestamptz, timestamptz), life.people_of(jsonb, timestamptz, timestamptz),
  knowledge.in_doubt(uuid, uuid, timestamptz, timestamptz), knowledge.statements(uuid, timestamptz, timestamptz, timestamptz, text),
  knowledge.last_change(uuid, timestamptz, text), source.note_history_days(), source.brief_coverage(timestamptz, text, timestamptz),
  api.meeting_brief(jsonb), api.resolve_page(jsonb) to aidar_app;
