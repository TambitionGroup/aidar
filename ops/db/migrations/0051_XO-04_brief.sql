-- XO-04: the Morning Brief (BRD BRIEF-01 to BRIEF-05; Data Design 14, The Morning Brief; API 05A, 05D and 07; Operator
-- Contracts R3). An external author writes one edition for a person and a day. Aidar checks every record that it names,
-- computes what the sources were worth at the cutoff, and freezes the text. Nothing here writes a brief by itself.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- What an edition keeps beside its text
------------------------------------------------------------------------------------------------------------------------

alter table report.brief
  add column cutoff_xid   xid8,                     -- the lowest transaction that was open at the cutoff. Null: an inherited edition
  add column lead_records jsonb not null default '[]' check (jsonb_typeof(lead_records) = 'array');      -- entries as in source_manifest
select ops.open_columns('report.brief', '{cutoff_xid, lead_records}');
comment on column report.brief.coverage is 'at_cutoff: what Aidar had verified then. author: what the author says that it read';

alter table report.brief_section
  alter column body drop not null,
  add column state      text not null default 'written' check (state in ('written', 'nothing', 'gap')),
  add column reason     text check (char_length(reason) between 1 and 500),
  add column records    jsonb not null default '[]' check (jsonb_typeof(records) = 'array'),             -- what the running text rests on
  add column unverified text[] not null default '{}',                                                    -- sources behind it, at the cutoff
  add constraint brief_section_gap check ((state = 'gap') = (reason is not null)),
  add constraint brief_section_text check (case state when 'written' then body is not null or items <> '[]'
                                                      else body is null and items = '[]' and records = '[]' end);
select ops.open_columns('report.brief_section', '{state, reason, records, unverified}');
comment on column report.brief_section.source_manifest is 'each named record once: kind, id, version, and the evidence that it had when the edition was published';

grant create on schema access to aidar_ctx;          -- only until the functions are there
set local role aidar_ctx;
-- Whose edition the caller reads and writes: null is the owner of the workspace. An account without a person here has none.
create function access.edition_subject() returns uuid
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select case when t.owner_account_id is distinct from access.ctx_actor() then coalesce((
      select s.subject_id from access.subject s where s.tenant_id = t.tenant_id and s.kind = 'self' and s.state = 'active'
        and s.managed_by_account_id = access.ctx_actor()), '00000000-0000-0000-0000-000000000000') end
  from access.tenant t where t.tenant_id = access.ctx_tenant()
$$;
create function access.ctx_locale() returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select t.locale from access.tenant t where t.tenant_id = access.ctx_tenant()
$$;
/* The name of an AI client of the caller. */
create function access.own_client_name(p_grant uuid) returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select g.client_name from access.client_grant g
  where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_grant_id = p_grant
$$;
revoke all on function access.edition_subject(), access.ctx_locale(), access.own_client_name(uuid) from public;
grant execute on function access.edition_subject(), access.ctx_locale(), access.own_client_name(uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

create policy own_edition on report.brief as restrictive for all to aidar_app
  using (subject_id is not distinct from (select access.edition_subject()));
create policy with_brief on report.monitor_result as restrictive for all to aidar_app
  using (brief_id is null or exists (select 1 from report.brief b where b.tenant_id = monitor_result.tenant_id and b.brief_id = monitor_result.brief_id));

------------------------------------------------------------------------------------------------------------------------
-- The moment of the brief
------------------------------------------------------------------------------------------------------------------------

create function report.brief_due(p_date date, p_zone text) returns timestamptz
language sql immutable set search_path = pg_catalog, report, pg_temp as $$ select (p_date + time '06:00') at time zone p_zone $$;

create function report.cutoff_digest(p_date date) returns text
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select left(encode(sha256(convert_to(jsonb_build_array('brief', access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), p_date)::text, 'utf8')), 'hex'), 16)
$$;

-- The time, the lowest open transaction, and the sources that were not verified. The Worker seals it, so no client reads
-- or builds one. A change whose transaction was open now is later than the brief, whatever time it carries.
create function report.make_cutoff(p_at timestamptz, p_zone text) returns text
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select concat_ws('.', report.cutoff_digest((p_at at time zone p_zone)::date), (extract(epoch from p_at) * 1000000)::bigint,
    pg_snapshot_xmin(pg_current_snapshot()),
    (select string_agg(case when g.n <= 30 then g.ref else '*' end, '.' order by g.n) from (
       select left(x ->> 'ref', 8) as ref, row_number() over (order by x ->> 'ref') as n
       from jsonb_array_elements(source.expected_json(p_at, p_zone)) x where x ->> 'gap' is not null) g where g.n <= 31))
$$;

-- The sources as they stood at the cutoff. One that was not verified then counts so, also when it was read since.
create function report.cutoff_sources(p_at timestamptz, p_zone text, p_named text[]) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(x || jsonb_build_object('person', c.health_subject_id) || case when x ->> 'gap' is null and (left(x ->> 'ref', 8) = any (p_named) or '*' = any (p_named))
      then jsonb_build_object('gap', 'delayed', 'since', x -> 'verified_through', 'gap_affects', x -> 'affects') else '{}' end), '[]')
  from jsonb_array_elements(source.expected_json(p_at, p_zone)) x join source.connection c on c.connection_id = (x ->> 'ref')::uuid
$$;

-- The sources behind a section that were not verified. "-" says that none is connected. So nothing never reads as an empty day.
create function report.unverified_behind(p_code text, p_sources jsonb, p_person uuid) returns text[]
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  with need as (select t.topic from (values
      ('mail', '{MB-01,MB-02,MB-04,MB-05,MB-07,MB-08,MB-10,MB-12}'::text[]), ('calendar', '{MB-01,MB-02,MB-03,MB-10,MB-11}'),
      ('drive', '{MB-05,MB-07,MB-08,MB-10}')) t (topic, codes) where p_code = any (t.codes)),
  feeds as (
    select x ->> 'alias' as alias, t.topic, x ->> 'gap' is not null and (t.topic = 'drive' or x -> 'gap_affects' ? t.word) as missing
    from jsonb_array_elements(p_sources) x
    join (values ('mail', 'mail'), ('calendar', 'agenda_today'), ('drive', null)) t (topic, word) on case t.topic when 'drive' then x ->> 'kind' = 'drive' else x -> 'affects' ? t.word end
    where x ->> 'person' is null or (x ->> 'person')::uuid = p_person)
  select case when exists (select 1 from need) and not exists (select 1 from feeds f join need using (topic)) then '{-}'::text[]
    else array(select distinct f.alias from feeds f join need using (topic) where f.missing order by 1) end
$$;

------------------------------------------------------------------------------------------------------------------------
-- The records that a text names
------------------------------------------------------------------------------------------------------------------------

-- Evidence that still carries a record. A claim and a fact need it whole.
create function report.is_usable(e source.evidence, p_kind text) returns boolean
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  select e.availability = 'available' or e.availability = 'unverified' and p_kind not in ('claim', 'fact')
$$;

-- A record as the caller may read it now: its version, the person whose health it is about, and the evidence that stands.
-- lost is the last change of its evidence when none is left. current is false for what was withdrawn or replaced, and for
-- what names sources of which none can be used (folder rule 16). Three stand without: an open item, because its day stays,
-- a proposal that a person approved, and an urgent mark. What names no source stands.
create function report.record_state(p_kind text, p_id uuid) returns table(version integer, person uuid, evidence uuid[], lost xid8, current boolean)
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with r as (
    select e.row_version as version, e.health_subject_id as person, e.state <> 'withdrawn' as current,
      array(select x.evidence_id from life.event_evidence x where x.event_id = e.event_id) as evidence
    from life.event e where p_kind = 'event' and e.event_id = p_id
    union all
    select o.row_version, o.health_subject_id, true,
      array(select x.evidence_id from life.event_evidence x where x.event_id = o.event_id)
    from life.obligation o where p_kind = 'obligation' and o.obligation_id = p_id
    union all
    select x.row_version, x.health_subject_id, x.state <> 'withdrawn', life.proposal_sources(x.proposal_id)
    from life.proposal x where p_kind = 'proposal' and x.proposal_id = p_id and life.is_shown(x)
    union all
    select c.row_version, c.health_subject_id, c.state <> 'superseded', array[c.evidence_id] from life.readable_claim c where p_kind = 'claim' and c.claim_id = p_id
    union all
    select f.row_version, f.health_subject_id, true, case when f.kind <> 'marked_urgent_unplaced' then array_remove(array[f.evidence_id], null) else '{}' end from ops.exception f where p_kind = 'exception' and f.exception_id = p_id
    union all
    -- A fact that a person decided stands by that decision. Any other stands by its evidence.
    select null, e.health_subject_id, v.superseded_at is null and v.state in ('confirmed', 'disputed') and (v.written_by_decision is not null
        or jsonb_array_length(knowledge.support_of(v.edge_version_id, 'supports')) > 0),
      case when v.written_by_decision is null then array(select b.evidence_id from knowledge.edge_basis b where b.edge_version_id = v.edge_version_id and b.role = 'supports') else '{}' end
    from knowledge.edge_version v join knowledge.typed_edge e on e.edge_id = v.edge_id where p_kind = 'fact' and v.edge_version_id = p_id
  )
  select r.version, r.person, u.evidence,
    case when u.evidence = '{}' then (select s.row_xid from source.evidence s where s.evidence_id = any (r.evidence) order by s.row_xid desc limit 1) end,
    r.current and (r.evidence = '{}' or u.evidence <> '{}' or p_kind = 'obligation'
      or p_kind = 'proposal' and exists (select 1 from life.proposal_decision d where d.proposal_id = p_id and d.decision = 'approve' and d.actor_kind = 'user'))
  from r cross join lateral (select array(select distinct s.evidence_id from source.evidence s where s.evidence_id = any (r.evidence) and report.is_usable(s, p_kind) order by 1) as evidence) u
$$;

-- Every record that an edition names, with its place in the call and the person of its part. The lead comes first.
create function report.named_records(i jsonb) returns table(place jsonb, rank integer[], kind text, id uuid, version integer, person uuid)
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  with part as (
    select jsonb_build_array('sections', s.n - 1, 'general') as path, array[1, s.n, 0]::integer[] as rank, null::uuid as person, s.x -> 'general' as part
    from jsonb_array_elements(i -> 'sections') with ordinality s (x, n)
    union all
    select jsonb_build_array('sections', s.n - 1, 'health', h.n - 1, 'part'), array[1, s.n, h.n], (h.x ->> 'person')::uuid, h.x -> 'part'
    from jsonb_array_elements(i -> 'sections') with ordinality s (x, n), jsonb_array_elements(s.x -> 'health') with ordinality h (x, n)
  ), list as (
    select '["lead", "records"]'::jsonb as path, '{0}'::integer[] as rank, null::uuid as person, i -> 'lead' -> 'records' as records
    union all
    select path || '["records"]', rank || 0, person, part -> 'records' from part
    union all
    select p.path || jsonb_build_array('items', t.n - 1, 'records'), p.rank || t.n::integer, p.person, t.x -> 'records'
    from part p, jsonb_array_elements(p.part -> 'items') with ordinality t (x, n)
  )
  select l.path || jsonb_build_array(r.n - 1, r.x ->> 'id'), l.rank || r.n::integer, r.x ->> 'kind', (r.x ->> 'id')::uuid, (r.x ->> 'version')::integer, l.person
  from list l, jsonb_array_elements(l.records) with ordinality r (x, n)
$$;

-- What a text rests on: each record once, with the evidence that it has now.
create function report.manifest(p_records jsonb, p_states jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(u.x || jsonb_build_object('evidence', p_states -> ((u.x ->> 'kind') || ':' || (u.x ->> 'id')) -> 'evidence') order by u.x), '[]')
  from (select distinct x from jsonb_array_elements(p_records) x) u
$$;

-- The records of a manifest that are lost for the caller: gone, or without any of the evidence that the text came from.
create function report.lost_of(p_entries jsonb) returns text[]
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(array_agg((x ->> 'kind') || ':' || (x ->> 'id')), '{}') from jsonb_array_elements(p_entries) x
  where not exists (select 1 from report.record_state(x ->> 'kind', (x ->> 'id')::uuid))
    or x -> 'evidence' <> '[]' and not exists (select 1 from source.evidence e where report.is_usable(e, x ->> 'kind')
      and e.evidence_id in (select v::uuid from jsonb_array_elements_text(x -> 'evidence') v))
$$;
create function report.without_lost(p_records jsonb, p_lost text[]) returns jsonb
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(x order by n), '[]') from jsonb_array_elements(p_records) with ordinality r (x, n)
  where (x ->> 'kind') || ':' || (x ->> 'id') <> all (p_lost)
$$;

------------------------------------------------------------------------------------------------------------------------
-- The monitors of an edition
------------------------------------------------------------------------------------------------------------------------

-- The form of a monitor in its rule: a name and a type, the measured items, the limits, and the weekdays when it is not
-- for every day (1 is Monday). A limit in another unit than its item is kept as it is, and its state is unknown.
create function ops.is_term(t jsonb) returns boolean
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select t is null or t = 'null' or coalesce(jsonb_typeof(t) = 'object' and t ?& '{value,unit,source,checked_on}' and char_length(t ->> 'unit') between 1 and 200
    and coalesce(jsonb_typeof(t -> 'value') = 'string' and t ->> 'value' ~ '^-?\d{1,18}(\.\d{1,9})?$', t -> 'value' = 'null')
    and coalesce(char_length(t ->> 'source') between 1 and 2000, true) and coalesce(t ->> 'checked_on' ~ '^\d{4}-\d\d-\d\d$', true), false)
$$;
create function ops.is_monitor(m jsonb) returns boolean
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select case when jsonb_typeof(m) is distinct from 'object' or jsonb_typeof(m -> 'items') is distinct from 'array' or jsonb_typeof(m -> 'limits') is distinct from 'array'
      or jsonb_typeof(coalesce(m -> 'days', '[1]')) <> 'array' then false
    else coalesce(m ->> 'type' in ('financial_product', 'exchange_rate', 'market_index', 'other') and char_length(m ->> 'name') between 1 and 200
      and coalesce(m -> 'days' <> '[]' and m -> 'days' <@ '[1, 2, 3, 4, 5, 6, 7]', true)
      and jsonb_array_length(m -> 'items') between 1 and 10 and jsonb_array_length(m -> 'limits') <= 20
      and (select count(distinct x ->> 'key') = count(*) and bool_and(coalesce(x ->> 'key' ~ '^[A-Za-z0-9_.-]{1,40}$' and char_length(x ->> 'name') between 1 and 200
          and char_length(x ->> 'unit') between 1 and 200 and char_length(x ->> 'source_address') <= 2000
          and x ->> 'source_address' ~ '^https://[^\s"<>@/]{3,250}(/[^\s"<>]*)?$', false)) from jsonb_array_elements(m -> 'items') x)
      and (select count(distinct x ->> 'key') = count(*) and coalesce(bool_and(coalesce(x ->> 'key' ~ '^[A-Za-z0-9_.-]{1,40}$' and x ->> 'side' in ('lower', 'upper')
          and m -> 'items' @> jsonb_build_array(jsonb_build_object('key', x -> 'item')) and ops.is_term(x -> 'limit') and ops.is_term(x -> 'close_band')
          and coalesce((x -> 'close_band' ->> 'value') !~ '^(-|[0.]+$)', true), false)), true) from jsonb_array_elements(m -> 'limits') x), false) end
$$;
alter table ops.rules add constraint rules_monitor_shape check (monitor is null or ops.is_monitor(monitor));
-- A person checked the source on a day. Without that the value is not used.
create function ops.is_checked(t jsonb) returns boolean
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select t ->> 'value' is not null and t ->> 'source' is not null and t ->> 'checked_on' is not null
$$;

-- A result keeps the name and the type that the rule had. An inherited one can be without them.
alter table report.monitor_result
  add column name text check (char_length(name) between 1 and 200),
  add column monitor_type text check (monitor_type in ('financial_product', 'exchange_rate', 'market_index', 'other')),
  add constraint monitor_result_named check ((name is null) = (monitor_type is null));
select ops.open_columns('report.monitor_result', '{name, monitor_type}');

-- The monitors that belong in the edition of a day.
create function report.monitors_of(p_date date) returns setof ops.rules
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select r.* from ops.rules r where r.kind = 'monitor' and r.status = 'active' and r.health_subject_id is null
    and coalesce(r.monitor -> 'days' @> to_jsonb(extract(isodow from p_date)::integer), true)
  order by r.activated_at, r.rule_id limit 50             -- more than fifty can come only by a transfer
$$;
create function report.due_monitors(p_date date) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('monitor_id', r.rule_id, 'name', r.monitor -> 'name', 'type', r.monitor -> 'type', 'items',
      (select jsonb_agg(jsonb_build_object('item', x -> 'key', 'name', x -> 'name', 'unit', x -> 'unit', 'source_address', x -> 'source_address') order by n)
       from jsonb_array_elements(r.monitor -> 'items') with ordinality i (x, n))) order by r.monitor ->> 'name', r.rule_id), '[]')
  from report.monitors_of(p_date) r
$$;

-- What the author sent for something that is not on the list of this day.
create function report.monitor_issues(p_found jsonb, p_date date) returns table(place jsonb, rank integer[])
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case when r.rule_id is null then jsonb_build_array('monitors', f.n - 1, 'monitor_id') else jsonb_build_array('monitors', f.n - 1, 'readings', g.n - 1, 'item') end,
    array[2, f.n, g.n]::integer[]
  from jsonb_array_elements(p_found) with ordinality f (x, n) left join report.monitors_of(p_date) r on r.rule_id = (f.x ->> 'monitor_id')::uuid,
    jsonb_array_elements(f.x -> 'readings') with ordinality g (x, n)
  where r.rule_id is null and g.n = 1 or r.rule_id is not null and not r.monitor -> 'items' @> jsonb_build_array(jsonb_build_object('key', g.x -> 'item'))
$$;

-- One limit against a value of its item. p_value is null when the value is missing or not verified. Nothing is rounded.
create function report.judge(l jsonb, p_value numeric, p_unit text) returns jsonb
language sql immutable set search_path = pg_catalog, report, pg_temp as $$
  select jsonb_build_object('key', l -> 'key', 'item', l -> 'item', 'side', l -> 'side', 'limit', case when t.known then l -> 'limit' -> 'value' end,
    'close_band', case when t.banded then l -> 'close_band' -> 'value' end, 'unit', case when t.known then l -> 'limit' -> 'unit' end, 'distance', d.distance::text,
    'state', s.state, 'flag', case when s.state in ('reached', 'close') then s.state end)
  from (select ops.is_checked(l -> 'limit') as known, coalesce(ops.is_checked(l -> 'close_band') and l -> 'close_band' ->> 'unit' = p_unit, false) as banded) t,
    lateral (select case when t.known and l -> 'limit' ->> 'unit' = p_unit
      then case l ->> 'side' when 'lower' then p_value - (l -> 'limit' ->> 'value')::numeric else (l -> 'limit' ->> 'value')::numeric - p_value end end as distance) d,
    lateral (select case when d.distance is null then 'unknown' when d.distance <= 0 then 'reached' when not t.banded then 'close_check_not_set'
      when d.distance <= (l -> 'close_band' ->> 'value')::numeric then 'close' else 'clear' end as state) s
$$;

-- One row for each monitor of the day, also for one that nobody looked at. Everything that is computed is stored with it.
create function report.store_monitors(b report.brief, p_found jsonb, p_at timestamptz) returns void
language sql set search_path = pg_catalog, report, pg_temp as $$
  insert into report.monitor_result (tenant_id, rule_id, rule_version, brief_id, observed_at, name, monitor_type, coverage, lead_only, items, limits, reference_figure, published_valuation)
  select b.tenant_id, r.rule_id, r.row_version, b.brief_id, p_at, r.monitor ->> 'name', r.monitor ->> 'type',
    case when c.looked = 0 then 'not_checked' when c.looked < c.items then 'partial' else 'complete' end, c.leads > 0 and c.verified = 0, c.list,
    (select coalesce(jsonb_agg(report.judge(l.x, case when (i.x -> 'value_verified')::boolean then (i.x ->> 'value')::numeric end,
        (select u ->> 'unit' from jsonb_array_elements(r.monitor -> 'items') u where u -> 'key' = l.x -> 'item')) order by l.n), '[]')
     from jsonb_array_elements(r.monitor -> 'limits') with ordinality l (x, n) join jsonb_array_elements(c.list) i (x) on i.x -> 'item' = l.x -> 'item'),
    f.x -> 'reference_figure', f.x -> 'valuation'
  from report.monitors_of(b.local_date) r
  left join lateral (select o.x from jsonb_array_elements(p_found) o (x) where (o.x ->> 'monitor_id')::uuid = r.rule_id) f on true
  cross join lateral (
    select count(*) as items, count(g.x) as looked, count(*) filter (where v.verified) as verified, count(*) filter (where g.x ->> 'value' is not null and not v.verified) as leads,
      jsonb_agg(jsonb_build_object('item', m.x -> 'key', 'name', m.x -> 'name', 'unit', v.unit, 'value', g.x -> 'value', 'value_verified', v.verified,
        'missing_reason', case when g.x is null then 'not_checked' else g.x ->> 'missing_reason' end, 'market_closed', coalesce((g.x -> 'market_closed')::boolean, false),
        'change', case when v.verified then ((g.x ->> 'value')::numeric - (e.x ->> 'value')::numeric)::text end, 'observed_at', coalesce(g.x -> 'observed_at', to_jsonb(p_at)),
        'published_at', g.x -> 'published_at', 'source_address', g.x -> 'source_address', 'previous', e.x) order by m.n) as list
    from jsonb_array_elements(r.monitor -> 'items') with ordinality m (x, n)
    left join lateral (select o.x from jsonb_array_elements(f.x -> 'readings') o (x) where o.x -> 'item' = m.x -> 'key') g on true
    cross join lateral (select coalesce(g.x ->> 'unit', m.x ->> 'unit') as unit, coalesce(g.x ->> 'value' is not null and (g.x -> 'verified')::boolean
      and g.x ->> 'unit' = m.x ->> 'unit' and g.x ->> 'source_address' = m.x ->> 'source_address', false) as verified) v
    -- The latest verified value that an earlier edition of this person showed, in the same unit.
    left join lateral (select jsonb_build_object('value', o.x -> 'value', 'date', k.local_date) as x
      from report.monitor_result q join report.brief k on k.brief_id = q.brief_id, jsonb_array_elements(q.items) o (x)
      where q.rule_id = r.rule_id and k.canonical and k.local_date < b.local_date and o.x -> 'item' = m.x -> 'key' and o.x ->> 'unit' = v.unit and (o.x -> 'value_verified')::boolean
      order by k.local_date desc limit 1) e on true) c
$$;

create function report.monitor_lines(p_brief uuid) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('monitor_id', r.rule_id, 'rule_version', r.rule_version, 'name', r.name, 'type', r.monitor_type, 'items', r.items,
    'limits', r.limits, 'reference_figure', r.reference_figure, 'valuation', r.published_valuation) order by r.name, r.rule_id), '[]')
  from report.monitor_result r where r.brief_id = p_brief and r.name is not null
$$;
create function report.monitor_states(p_brief uuid) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('monitor_id', r.rule_id, 'limits',
    (select coalesce(jsonb_agg(jsonb_build_object('limit', l.x -> 'key', 'state', l.x -> 'state') order by l.n), '[]') from jsonb_array_elements(r.limits) with ordinality l (x, n)))
    order by r.name, r.rule_id), '[]')
  from report.monitor_result r where r.brief_id = p_brief
$$;

------------------------------------------------------------------------------------------------------------------------
-- The stored edition
------------------------------------------------------------------------------------------------------------------------

-- The edition of the caller for a day.
create function report.edition_of(p_date date) returns report.brief
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select b from report.brief b where b.tenant_id = access.ctx_tenant() and b.local_date = p_date and b.canonical and b.state = 'published'
  order by b.health_subject_id nulls first limit 1
$$;

-- The text never changes. An item that rests only on lost records is withheld, and with it the running text beside it.
create function report.part_json(s report.brief_section, out part jsonb, out withheld boolean)
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_lost  text[] := report.lost_of(s.source_manifest);
  v_items jsonb;
begin
  select coalesce(jsonb_agg(x || jsonb_build_object('records', report.without_lost(x -> 'records', v_lost)) order by n), '[]') into v_items
  from jsonb_array_elements(s.items) with ordinality i (x, n) where x -> 'records' = '[]' or report.without_lost(x -> 'records', v_lost) <> '[]';
  withheld := jsonb_array_length(v_items) < jsonb_array_length(s.items) or report.without_lost(s.records, v_lost) <> s.records;
  part := jsonb_build_object('state', s.state, 'reason', s.reason, 'text', case when not withheld then s.body end,
    'records', case when withheld then '[]' else s.records end, 'items', v_items, 'people', to_jsonb(ops.marker_key(s.health_subject_id, s.health_also)),
    'unverified', to_jsonb(s.unverified));
end $$;

-- Each stage has evidence of its own. None is concluded from another.
create function report.stages(b report.brief) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select jsonb_agg(jsonb_build_object('stage', t.stage, 'at', case t.stage when 'generated' then b.recorded_at when 'closing_watch' then (
      select max(r.ended_at) from ops.run r
      where r.origin = 'operator' and r.kind = 'morning_brief' and r.slot_local_date = b.local_date and r.client_grant_id = b.author_client_grant_id)
    else (select max(d.occurred_at) from report.delivery d where d.brief_id = b.brief_id and d.stage = t.evidence) end) order by t.n)
  from (values (1, 'generated', null), (2, 'archived_and_read_back', 'verified'), (3, 'accepted', 'accepted'), (4, 'delivered', 'delivered'),
    (5, 'device_notification', null), (6, 'closing_watch', null)) t (n, stage, evidence)
$$;

create function report.brief_json(b report.brief) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_sections jsonb;
  v_whole    boolean;
  v_withheld boolean;
  v_lead     boolean := b.lead is not null and report.lost_of(b.lead_records) <> '{}';
begin
  with part as materialized (
    select s.section_code as code, s.ordinal, s.state, j.part, j.withheld from report.brief_section s, report.part_json(s) j where s.brief_id = b.brief_id
  ), section as (
    select c.code, coalesce(jsonb_agg(p.part order by p.ordinal) filter (where p.code is not null), '[]') as parts,
      bool_and(p.state <> 'gap') as whole, bool_or(p.withheld) as withheld
    from (select 'MB-' || lpad(n::text, 2, '0') as code from generate_series(1, 12) n) c left join part p on p.code = c.code group by c.code
  )
  select jsonb_agg(jsonb_build_object('code', s.code, 'parts', s.parts) order by s.code), coalesce(bool_and(s.whole), true), coalesce(bool_or(s.withheld), false)
  into v_sections, v_whole, v_withheld from section s;
  return jsonb_build_object('brief_id', b.brief_id, 'edition', 'original', 'canonical', b.canonical, 'author', access.own_client_name(b.author_client_grant_id),
    'cutoff', b.cutoff, 'published_at', b.recorded_at, 'complete', v_whole, 'shown_in_part', v_withheld or v_lead,
    'lead', case when b.lead is not null and not v_lead then jsonb_build_object('text', b.lead,
      'records', (select coalesce(jsonb_agg(x - 'evidence' order by n), '[]') from jsonb_array_elements(b.lead_records) with ordinality r (x, n))) end,
    'coverage', coalesce(b.coverage -> 'at_cutoff', source.coverage_of('[]')), 'author_coverage', coalesce(b.coverage -> 'author', '[]'),
    'sections', v_sections, 'delivery', report.stages(b), 'monitors', report.monitor_lines(b.brief_id));
end $$;

-- The brief of a date. A day without one says so, and nothing is built in its place.
create function report.brief_day(p_date date, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare b report.brief := report.edition_of(p_date);
begin
  return jsonb_build_object('date', p_date, 'zone', coalesce(b.zone, p_zone),
    'state', case when b.brief_id is not null then 'published' when p_at < report.brief_due(p_date, p_zone) then 'not_due' else 'missing' end,
    'brief', case when b.brief_id is not null then report.brief_json(b) end);
end $$;

-- The next moment at which a brief is due. The answer then changes without any row that changes.
create function report.brief_turn(p_at timestamptz, p_zone text) returns timestamptz
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case when p_at < report.brief_due(d.today, p_zone) then report.brief_due(d.today, p_zone) else report.brief_due(d.today + 1, p_zone) end
  from (select (p_at at time zone p_zone)::date as today) d
$$;

create function api.get_brief(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_at   timestamptz := ops.clock_now();
  v_zone text;
  v_date date;
begin
  perform access.require_route('rest:getBrief');
  v_zone := access.ctx_zone();
  v_date := coalesce((p ->> 'date')::date, (v_at at time zone v_zone)::date);
  return ops.frame(v_at, report.brief_day(v_date, v_at, v_zone) || (
      select jsonb_build_object('earlier', max(b.local_date) filter (where b.local_date < v_date), 'later', min(b.local_date) filter (where b.local_date > v_date))
      from report.brief b where b.canonical and b.state = 'published'))
    || jsonb_build_object('valid_until', report.brief_turn(v_at, v_zone));
end $$;
grant execute on function api.get_brief(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The author
------------------------------------------------------------------------------------------------------------------------

create function report.brief_work(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select jsonb_build_object('local_date', d.today, 'due_at', report.brief_due(d.today, p_zone), 'locale', access.ctx_locale(), 'state', d.state,
    'cutoff', case d.state when 'open' then report.make_cutoff(p_at, p_zone) end, 'monitors', report.due_monitors(d.today))
  from (select t.today, case when (report.edition_of(t.today)).brief_id is not null then 'published'
        when p_at < report.brief_due(t.today, p_zone) then 'not_due' else 'open' end as state
    from (select (p_at at time zone p_zone)::date as today) t) d
$$;

create function api.publish_brief(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'publish_brief';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_today   date;
  v_earlier jsonb;
  v_mark    text[];
  v_cutoff  timestamptz;
  v_xid     xid8;
  v_sources jsonb;
  v_states  jsonb;
  v_issues  jsonb;
  v_whole   boolean;
  b report.brief;
begin
  perform access.require_route('mcp:publish_brief');
  -- Without the scope for reading, no record could be checked and no source counted.
  if not access.hold_writer('morning_brief') or not access.ctx_allows('source.read') then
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
  v_today := (v_now at time zone v_zone)::date;
  if (i ->> 'local_date')::date <> v_today then return ops.issue('["local_date"]', 'issue.brief_time'); end if;
  v_mark := regexp_match(i ->> 'cutoff', '^([0-9a-f]{16})\.(\d{1,16})\.(\d{1,19})((?:\.(?:[0-9a-f]{8}|\*))*)$');
  if v_mark is not null then
    v_cutoff := timestamptz 'epoch' + v_mark[2]::bigint * interval '1 microsecond';
    v_xid := v_mark[3]::xid8;
  end if;
  if v_mark is null or v_mark[1] <> report.cutoff_digest(v_today) or v_cutoff < report.brief_due(v_today, v_zone) or v_cutoff > v_now then
    return ops.issue('["cutoff"]', 'issue.brief_time');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('brief', access.ctx_tenant(), access.ctx_actor(), v_today)::text, 0));
  if (report.edition_of(v_today)).brief_id is not null then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;

  -- No rule changes from here to the end, so that the check and every line use one version of it.
  perform pg_advisory_xact_lock_shared(hashtextextended(jsonb_build_array('rules', access.ctx_tenant())::text, 0));
  -- Every named record as it is now, in the transaction that stores the text. An open item that lost its
  -- evidence before the cutoff was read without its words. One that lost it since was read with them.
  select coalesce(jsonb_object_agg(n.kind || ':' || n.id, jsonb_build_object('version', s.version, 'person', s.person, 'evidence', to_jsonb(s.evidence),
      'stands', s.current and coalesce(s.lost < v_xid, true))), '{}') into v_states
  from (select distinct x.kind, x.id from report.named_records(i) x) n, report.record_state(n.kind, n.id) s;
  select coalesce(jsonb_agg(jsonb_build_object('path', f.place, 'reason', f.reason) order by f.rank), '[]') into v_issues from (
    select x.* from (
      select jsonb_build_array('sections', s.n - 1, 'health', h.n - 1, 'person') as place, array[1, s.n, h.n, -1]::integer[] as rank, 'issue.not_allowed' as reason
      from jsonb_array_elements(i -> 'sections') with ordinality s (x, n), jsonb_array_elements(s.x -> 'health') with ordinality h (x, n)
      where (h.x ->> 'person')::uuid <> all (access.ctx_subjects('health.read')) or (h.x ->> 'person')::uuid <> all (access.ctx_subjects('health.write'))
      union all
      select n.place, n.rank, case
          when not coalesce((v.state -> 'stands')::boolean, false) or (n.version is null) <> (n.kind = 'fact') or n.version > (v.state ->> 'version')::integer then 'issue.record_gone'
          when v.state ->> 'person' is not null and (v.state ->> 'person')::uuid is distinct from n.person then 'issue.health_part' end
      from report.named_records(i) n, lateral (select v_states -> (n.kind || ':' || n.id) as state) v
      union all
      select m.place, m.rank, 'issue.not_a_monitor' from report.monitor_issues(i -> 'monitors', v_today) m) x
    where x.reason is not null order by x.rank limit 20) f;
  if v_issues <> '[]' then return jsonb_build_object('outcome', 'invalid', 'issues', v_issues); end if;

  v_sources := report.cutoff_sources(v_cutoff, v_zone, string_to_array(ltrim(v_mark[4], '.'), '.'));
  insert into report.brief (tenant_id, subject_id, local_date, zone, cutoff, cutoff_xid, lead, lead_records, coverage, author_client_grant_id)
  values (access.ctx_tenant(), access.edition_subject(), v_today, v_zone, v_cutoff, v_xid, i -> 'lead' ->> 'text',
    report.manifest(coalesce(nullif(i -> 'lead', 'null') -> 'records', '[]'), v_states), jsonb_build_object('author', i -> 'coverage', 'at_cutoff',
      source.coverage_of((select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(v_sources) x where x ->> 'person' is null))), access.ctx_principal())
  returning * into b;
  insert into report.brief_section (tenant_id, brief_id, section_code, ordinal, health_subject_id, state, reason, body, records, items, source_manifest, unverified)
  select b.tenant_id, b.brief_id, g.code, g.ordinal, g.person, g.part ->> 'state', g.part ->> 'reason', g.part ->> 'text', coalesce(g.part -> 'records', '[]'),
    coalesce(g.part -> 'items', '[]'), report.manifest(coalesce(g.part -> 'records', '[]')
      || (select coalesce(jsonb_agg(r), '[]') from jsonb_array_elements(g.part -> 'items') t, jsonb_array_elements(t -> 'records') r), v_states),
    report.unverified_behind(g.code, v_sources, g.person)
  from (
    select s ->> 'code' as code, 1 as ordinal, null::uuid as person, s -> 'general' as part from jsonb_array_elements(i -> 'sections') s
    union all
    select s ->> 'code', 1 + h.n::integer, (h.x ->> 'person')::uuid, h.x -> 'part'
    from jsonb_array_elements(i -> 'sections') s, jsonb_array_elements(s -> 'health') with ordinality h (x, n)) g;
  perform report.store_monitors(b, i -> 'monitors', v_now);

  select bool_and(s.state <> 'gap') into v_whole from report.brief_section s where s.brief_id = b.brief_id;
  perform ops.audit(c_operation, 'brief', b.brief_id, 'committed', null);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('brief_id', b.brief_id, 'local_date', b.local_date, 'complete', v_whole, 'monitors', report.monitor_states(b.brief_id)));
end $$;
grant execute on function api.publish_brief(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The closing Watch
------------------------------------------------------------------------------------------------------------------------

-- Keeps each state for which the author has evidence. True when the edition is whole, archived and read back.
create function report.close_watch(p_date date, p_evidence jsonb) returns boolean
language plpgsql set search_path = pg_catalog, report, pg_temp as $$
declare b report.brief := report.edition_of(p_date);
begin
  if b.brief_id is null or b.author_client_grant_id is distinct from access.ctx_principal() then return false; end if;
  insert into report.delivery (tenant_id, brief_id, stage, occurred_at)
  select b.tenant_id, b.brief_id, left(e.key, -3), e.value::timestamptz from jsonb_each_text(p_evidence) e
  where e.key in ('requested_at', 'accepted_at', 'delivered_at', 'archived_at', 'verified_at') and e.value is not null;
  return p_evidence ->> 'archived_at' is not null and p_evidence ->> 'verified_at' is not null
    and not exists (select 1 from report.brief_section s where s.brief_id = b.brief_id and s.state = 'gap');
end $$;

create function report.watch(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce((
      select jsonb_build_object('state', case r.status when 'complete' then 'closed' else 'closed_with_gaps' end, 'closed_at', r.ended_at) from ops.run r
      where r.origin = 'operator' and r.kind = 'morning_brief' and r.slot_local_date = d.today and r.owner_account_id = access.ctx_actor() and r.ended_at is not null
      order by r.ended_at desc limit 1),
    jsonb_build_object('state', case when (report.edition_of(d.today)).brief_id is not null then 'open'
      when p_at < report.brief_due(d.today, p_zone) then 'not_due' else 'missing' end, 'closed_at', null))
  from (select (p_at at time zone p_zone)::date as today) d
$$;

------------------------------------------------------------------------------------------------------------------------
-- Home
------------------------------------------------------------------------------------------------------------------------

create function report.home_brief(p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_today date := (p_at at time zone p_zone)::date;
  v_day   jsonb := report.brief_day(v_today, p_at, p_zone);
  v_brief jsonb := v_day -> 'brief';
  m report.brief;
begin
  select x.* into m from report.brief x where x.canonical and x.state = 'published' and x.local_date <= v_today
    and exists (select 1 from report.monitor_result r where r.brief_id = x.brief_id) order by x.local_date desc limit 1;
  return jsonb_build_object('brief', jsonb_build_object('date', v_today, 'due_at', report.brief_due(v_today, p_zone), 'state', v_day -> 'state')
      || case when v_day ->> 'state' <> 'published' then '{}' else jsonb_build_object('cutoff', v_brief -> 'cutoff', 'published_at', v_brief -> 'published_at',
        'delivered_at', (select s -> 'at' from jsonb_array_elements(v_brief -> 'delivery') s where s ->> 'stage' = 'delivered'), 'complete', v_brief -> 'complete',
        'shown_in_part', v_brief -> 'shown_in_part', 'lead', v_brief -> 'lead' -> 'text', 'coverage_complete', v_brief -> 'coverage' -> 'complete') end)
    || case when m.brief_id is null then '{}' else jsonb_build_object('monitors', jsonb_build_object('date', m.local_date, 'rows', report.monitor_lines(m.brief_id))) end;
end $$;

-- A change that the brief tells already: the brief names the record, and the change was there when the author began.
create function report.in_brief(l report.daily_log, b report.brief) returns boolean
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select l.recorded_at <= b.cutoff and l.row_xid < b.cutoff_xid and exists (
    select 1 from (select x from jsonb_array_elements(b.lead_records) x
      union all select x from report.brief_section s, jsonb_array_elements(s.source_manifest) x where s.brief_id = b.brief_id) n
    where case l.object_kind when 'edge' then n.x ->> 'kind' = 'fact'
        and exists (select 1 from knowledge.edge_version v where v.edge_version_id = (n.x ->> 'id')::uuid and v.edge_id = l.object_id)
      else n.x ->> 'kind' = l.object_kind and (n.x ->> 'id')::uuid = l.object_id end)
$$;

create function report.change_rows(p_entries uuid[], p_at timestamptz, p_zone text, b report.brief) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e -> 'id', 'observed_at', e -> 'recorded_at', 'change', e -> 'change', 'title', e -> 'title',
      'record_id', e -> 'record_id', 'source_alias', case when e -> 'origin' ->> 'kind' = 'source' then e -> 'origin' ->> 'name' end,
      'next_action', e -> 'next_action')
    || case when b.cutoff_xid is null then '{}'
      else (select jsonb_build_object('in_brief', report.in_brief(l, b)) from report.daily_log l where l.log_id = (e ->> 'id')::uuid) end order by n), '[]')
  from jsonb_array_elements(report.describe_entries(p_entries, p_at, p_zone)) with ordinality x (e, n)
$$;

create or replace function report.changes_since(p_device text, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_last  timestamptz := report.last_visit(p_device);
  v_total bigint;
  v_rows  uuid[];
  v_brief jsonb := '{}';
  b report.brief := report.edition_of((p_at at time zone p_zone)::date);
begin
  if b.cutoff_xid is not null then
    -- A transaction that began before the cutoff can end after it. The author did not see its change, whatever time it carries.
    select count(*), (array_agg(l.log_id order by l.recorded_at desc, l.log_id desc))[1:5] into v_total, v_rows
    from report.daily_log l where l.business_date >= b.local_date - 1 and (l.recorded_at > b.cutoff or l.row_xid >= b.cutoff_xid) and l.recorded_at <= p_at
      and report.is_shown(l) and report.withdrawal(l) is null;
    if v_total > 0 then
      v_brief := jsonb_build_object('since_brief', jsonb_build_object('total', v_total, 'rows', report.change_rows(v_rows, p_at, p_zone, b)));
    end if;
  end if;
  -- business_date has the index. It is the local day of the recording, so it is at most one day away from the day in UTC.
  select count(*), (array_agg(l.log_id order by l.recorded_at desc, l.log_id desc))[1:20] into v_total, v_rows
  from report.daily_log l where l.business_date >= (v_last at time zone 'UTC')::date - 1 and l.recorded_at > v_last and l.recorded_at <= p_at
    and not (l.provenance = 'user' and l.actor = access.ctx_actor()) and report.is_shown(l) and report.withdrawal(l) is null;
  return v_brief || jsonb_build_object('last_visit_at', v_last,
    'since_last_visit', jsonb_build_object('total', v_total, 'rows', report.change_rows(v_rows, p_at, p_zone, b)));
end $$;

-- The functions that other steps change too: only the named lines.
do $$
declare
  v_text text;
  r record;
begin
  for r in select * from (values
      ('access.tools()', '(''publish_brief'', ''aidar.brief.write'', true, false)', '(''publish_brief'', ''aidar.brief.write'', true, true)'),
      ('api.get_context(jsonb)', 'when ''claim_mail_read'' then', 'when ''publish_brief'' then ''morning_brief'' = any (v_roles) and v_scopes ? ''aidar.search''
        when ''claim_mail_read'' then'),
      ('api.get_context(jsonb)', '''destinations'', v_places));', '''destinations'', v_places)
    || case when ''morning_brief'' = any (v_roles) and v_scopes ? ''aidar.search'' then jsonb_build_object(''brief'', report.brief_work(v_now, v_zone)) else ''{}'' end);'),
      ('api.close_run(jsonb)', '  v_zone := access.ctx_zone();
', '  v_zone := access.ctx_zone();
  -- There is one brief for a day, whatever time the run names.
  if v_kind = ''morning_brief'' then v_time := ''06:00''; end if;
'),
      ('api.close_run(jsonb)', '  -- PA-03 stores the edition that a brief is closed against. What is missing', '  -- What is missing'),
      ('api.close_run(jsonb)', '  update ops.run x set ended_at', '  if v_kind = ''morning_brief'' then v_whole := report.close_watch(v_date, i -> ''evidence''); end if;
  update ops.run x set ended_at'),
      ('report.log_summary(timestamptz, text)', 'jsonb_build_object(''date'', d.today,', 'jsonb_build_object(''date'', d.today, ''watch'', report.watch(p_at, p_zone),'),
      ('api.home(jsonb)', '''log_summary'', report.log_summary(v_at, v_zone))', '''log_summary'', report.log_summary(v_at, v_zone))
      || report.home_brief(v_at, v_zone)'),
      ('api.home(jsonb)', 'least(life.valid_until(v_at, v_zone, v_sources),', 'least(life.valid_until(v_at, v_zone, v_sources), report.brief_turn(v_at, v_zone),')
      ) as edit (place, was, now) loop
    v_text := pg_get_functiondef(r.place::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '% has another text than expected: %', r.place, r.was; end if;
    execute replace(v_text, r.was, r.now);
  end loop;
end $$;

grant execute on function report.brief_due(date, text), report.cutoff_digest(date), report.make_cutoff(timestamptz, text), report.cutoff_sources(timestamptz, text, text[]),
  report.unverified_behind(text, jsonb, uuid), report.is_usable(source.evidence, text), report.record_state(text, uuid), report.named_records(jsonb),
  report.manifest(jsonb, jsonb), report.lost_of(jsonb), report.without_lost(jsonb, text[]), ops.is_term(jsonb), ops.is_monitor(jsonb), ops.is_checked(jsonb), report.monitors_of(date), report.due_monitors(date),
  report.monitor_issues(jsonb, date), report.judge(jsonb, numeric, text), report.store_monitors(report.brief, jsonb, timestamptz),
  report.monitor_lines(uuid), report.monitor_states(uuid), report.edition_of(date), report.part_json(report.brief_section), report.stages(report.brief),
  report.brief_json(report.brief), report.brief_day(date, timestamptz, text), report.brief_turn(timestamptz, text), report.brief_work(timestamptz, text),
  report.close_watch(date, jsonb), report.watch(timestamptz, text), report.home_brief(timestamptz, text), report.in_brief(report.daily_log, report.brief),
  report.change_rows(uuid[], timestamptz, text, report.brief) to aidar_app;
