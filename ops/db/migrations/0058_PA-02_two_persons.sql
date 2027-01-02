-- PA-02, part A: a record that concerns two persons, in the functions that were written when a row had one (Data Design 05,
-- "When a marker is set later", and 07, Generations of a projection, rule 8). A part of a projection belongs to exactly
-- one set of persons, and two markers are the same when ops.marker_key gives the same value.
create index event_of_two on life.event (tenant_id) where health_also is not null;
create index generation_of_two on report.generation (tenant_id, kind) where health_also is not null;

drop function report.projection_kind(text);
-- marked is the table whose rows a kind copies. Its markers say which parts a build needs.
create function report.projection_kind(p_kind text, out reads text[], out fill text, out compare text, out marked regclass)
language plpgsql immutable set search_path = pg_catalog, report, pg_temp as $$
begin
  select k.reads, k.fill, k.compare, k.marked into reads, fill, compare, marked from (values
    ('event_index', '{report.read,life.read,source.read}'::text[], 'report.fill_event_index', 'report.compare_event_index', 'life.event'::regclass)
  ) k (kind, reads, fill, compare, marked) where k.kind = p_kind;
  if not found then raise exception 'no projection of this kind' using errcode = '22023'; end if;
end $$;

-- The parts of a kind for these persons: nobody, each of them alone, and every set of two or more that stands in the facts.
create function report.parts_of(p_kind text, p_people uuid[]) returns setof uuid[]
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
begin
  return query select '{}'::uuid[] union select array[x] from unnest(p_people) x;
  return query execute format('select distinct ops.marker_key(t.health_subject_id, t.health_also) from %s t
    where t.health_also is not null and ops.marker_key(t.health_subject_id, t.health_also) <@ $1', (report.projection_kind(p_kind)).marked) using p_people;
end $$;

-- The persons that the caller may read and write. A builder makes their parts and no other.
create function report.builds_for() returns uuid[]
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select array(select unnest(access.ctx_subjects('health.read')) intersect select unnest(access.ctx_subjects('health.write')))
$$;

create or replace function report.open_generation(p_kind text) returns bigint
language plpgsql set search_path = pg_catalog, report, pg_temp as $$
declare
  v_clock record;
  v_next  bigint;
begin
  if not (report.may_read(p_kind) and access.ctx_allows('report.write')) then
    raise exception 'no right to build this projection' using errcode = '42501';
  end if;
  select * into v_clock from ops.hold_clock();
  if v_clock.grant_epoch <> access.ctx_epoch() then raise exception 'rights have changed' using errcode = '40001'; end if;
  if report.at_limit(p_kind) then
    raise exception 'five generations of % wait for the daily run', p_kind using errcode = '54000';
  end if;
  -- The history stays when the generations are gone, after a restore for example, and its numbers are not given again.
  select coalesce(max(x.generation), 0) + 1 into v_next from (
    select g.generation from report.generation g where g.kind = p_kind
    union all select h.generation from report.projection_history h where h.kind = p_kind) x;
  insert into report.generation (tenant_id, kind, generation, built_from, grant_epoch, health_subject_id, health_also)
  select access.ctx_tenant(), p_kind, v_next, v_clock.change_seq, v_clock.grant_epoch, s.persons[1], nullif(s.persons[2:], '{}')
  from report.parts_of(p_kind, report.builds_for()) s (persons);
  return v_next;
end $$;

create or replace function report.fill_event_index(p_generation bigint) returns void
language sql set search_path = pg_catalog, report, pg_temp as $$
  insert into report.event_index (tenant_id, generation, event_id, event_version, domain, kind, service_code, business_date, sources, health_subject_id, health_also)
  select e.tenant_id, p_generation, e.event_id, e.row_version, e.domain, e.kind, e.service_code,
         coalesce(report.local_day(v.starts_at, v.source_zone), v.due_on), s.n, e.health_subject_id, e.health_also
  from life.event e
  join report.generation g on g.kind = 'event_index' and g.generation = p_generation and g.state = 'building'
    and ops.marker_key(g.health_subject_id, g.health_also) = ops.marker_key(e.health_subject_id, e.health_also)
  join life.event_version v on v.tenant_id = e.tenant_id and v.event_id = e.event_id and v.version_no = e.row_version
  cross join lateral (select count(distinct x.evidence_id)::integer as n from life.event_evidence x
    join source.evidence a on a.tenant_id = x.tenant_id and a.evidence_id = x.evidence_id and a.availability = 'available'
    where x.tenant_id = e.tenant_id and x.event_id = e.event_id) s
  where e.state <> 'withdrawn' and s.n > 0
$$;

drop function report.compare_event_index(bigint);
create function report.compare_event_index(p_generation bigint)
returns table (persons uuid[], counts jsonb, built bigint, expected bigint, denied bigint)
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with sourced as materialized (
    select distinct x.event_id from source.evidence a join life.event_evidence x on x.tenant_id = a.tenant_id and x.evidence_id = a.evidence_id
    where a.availability = 'available'
  ), fact as materialized (
    select e.event_id, e.row_version, e.domain, e.kind, e.service_code, ops.marker_key(e.health_subject_id, e.health_also) as persons
    from sourced s join life.event e on e.event_id = s.event_id where e.state <> 'withdrawn'
  ), part as materialized (
    select ops.marker_key(g.health_subject_id, g.health_also) as persons from report.generation g where g.kind = 'event_index' and g.generation = p_generation
  ), built as materialized (
    -- A row that belongs to no part of this number counts against the part about nobody, which every build has.
    select coalesce(p.persons, '{}') as persons, count(*) as built, count(*) filter (where f.event_id is null or p.persons is null) as denied
    from (select x.*, ops.marker_key(x.health_subject_id, x.health_also) as persons from report.event_index x where x.generation = p_generation) i
    left join part p on p.persons = i.persons
    left join fact f on f.event_id = i.event_id and f.persons = i.persons
      and (i.event_version, i.domain, i.kind, i.service_code) is not distinct from (f.row_version, f.domain, f.kind, f.service_code)
    group by 1
  )
  select p.persons, jsonb_build_object('events', coalesce(b.built, 0)), coalesce(b.built, 0),
         (select count(*) from fact f where f.persons = p.persons), coalesce(b.denied, 0)
  from part p left join built b on b.persons = p.persons
$$;

create or replace function report.switch_generation(p_kind text, p_generation bigint) returns jsonb
language plpgsql set search_path = pg_catalog, report, pg_temp as $$
declare
  c_answer constant jsonb := jsonb_build_object('generation', p_generation);
  v_clock   record;
  v_reason  text;
  v_parts   jsonb;
  v_covered boolean;
begin
  select * into v_clock from ops.hold_clock();
  if not exists (select 1 from report.generation g where g.kind = p_kind and g.generation = p_generation and g.state = 'building') then
    raise exception 'this generation is not being built' using errcode = '55000';
  end if;
  if exists (select 1 from report.generation g where g.kind = p_kind and g.generation = p_generation and g.state = 'building'
             and ((g.built_from, g.grant_epoch) is distinct from (v_clock.change_seq, v_clock.grant_epoch)
                  or g.started_at < ops.clock_now() - interval '1 hour')) then
    v_reason := 'changed';
  elsif exists (select 1 from report.generation g join report.generation l on l.kind = g.kind and l.state = 'live' and l.generation > g.generation
                  and ops.marker_key(l.health_subject_id, l.health_also) = ops.marker_key(g.health_subject_id, g.health_also)
                where g.kind = p_kind and g.generation = p_generation) then
    v_reason := 'older';
  else
    execute format($q$select jsonb_agg(jsonb_build_object('persons', c.persons, 'counts', c.counts, 'result',
        case when c.denied > 0 then 'denied_row' when c.built <> c.expected then 'count_mismatch' else 'valid' end)) from %s($1) c$q$,
      (report.projection_kind(p_kind)).compare) into v_parts using p_generation;
    v_reason := (select min(x ->> 'result') filter (where x ->> 'result' = 'denied_row') from jsonb_array_elements(v_parts) x);
    v_reason := coalesce(v_reason, (select min(x ->> 'result') filter (where x ->> 'result' <> 'valid') from jsonb_array_elements(v_parts) x));
    v_covered := (source.coverage_of(source.expected_json(ops.clock_now(), access.ctx_zone())) ->> 'complete')::boolean;
    -- A line of the history is kept when it says something new.
    insert into report.projection_history (tenant_id, kind, scope_key, generation, built_at, counts, coverage_complete, validation_result,
        health_subject_id, health_also)
    select access.ctx_tenant(), p_kind, 'workspace', p_generation, g.started_at, x.counts, v_covered, x.result, g.health_subject_id, g.health_also
    from jsonb_to_recordset(v_parts) x (persons uuid[], counts jsonb, result text)
    join report.generation g on g.kind = p_kind and g.generation = p_generation and ops.marker_key(g.health_subject_id, g.health_also) = x.persons
    where (v_reason is null or x.result <> 'valid') and (x.counts, v_covered, x.result) is distinct from (
      select (h.counts, h.coverage_complete, h.validation_result) from report.projection_history h
      where h.kind = p_kind and h.scope_key = 'workspace' and ops.marker_key(h.health_subject_id, h.health_also) = x.persons
      order by h.generation desc, h.recorded_at desc limit 1);
  end if;
  if v_reason is not null then
    update report.generation g set state = 'refused', validation_result = v_reason, ended_at = ops.clock_now()
    where g.kind = p_kind and g.generation = p_generation and g.state = 'building';
    return c_answer || jsonb_build_object('outcome', 'refused', 'reason', v_reason);
  end if;
  update report.generation l set state = 'retired', ended_at = ops.clock_now() from report.generation g
  where g.kind = p_kind and g.generation = p_generation and l.kind = p_kind and l.state = 'live'
    and ops.marker_key(l.health_subject_id, l.health_also) = ops.marker_key(g.health_subject_id, g.health_also);
  update report.generation g set state = 'live', validation_result = 'valid'
  where g.kind = p_kind and g.generation = p_generation and g.state = 'building';
  return c_answer || jsonb_build_object('outcome', 'switched', 'counts', (select jsonb_object_agg(t.key, t.n) from (
    select c.key, sum(c.value::bigint) as n from jsonb_array_elements(v_parts) x, jsonb_each_text(x -> 'counts') c group by c.key) t));
end $$;

-- A part of two persons that no record needs any more is not built again. It stays what it was and is no reason to build.
create or replace function report.build_at(p_kind text) returns timestamptz
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case when bool_or(g.generation_id is null) then '-infinity'
              when bool_or(g.built_from <> c.change_seq) then min(g.started_at) + interval '12 hours' else 'infinity' end
  from report.parts_of(p_kind, report.builds_for()) s (persons)
  cross join (select x.change_seq from ops.tenant_clock x where x.tenant_id = access.ctx_tenant()) c
  left join report.generation g on g.kind = p_kind and g.state = 'live' and g.grant_epoch = access.ctx_epoch()
    and ops.marker_key(g.health_subject_id, g.health_also) = s.persons
$$;

-- What the caller sees is complete when every part is there that the caller may see, all of one build.
create or replace function report.projection_state(p_kind text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with shown as (
    select g.*, ops.marker_key(g.health_subject_id, g.health_also) as persons from report.generation g
    where g.kind = p_kind and g.state = 'live' and g.grant_epoch = access.ctx_epoch() and report.may_read(p_kind)
  ), part as (select x.persons from report.parts_of(p_kind, access.ctx_subjects('health.read')) x (persons)),
  needed as (select s.* from part p join shown s on s.persons = p.persons)
  select jsonb_build_object(
    'state', case when not report.may_read(p_kind) then 'not_available'
                  when exists (select 1 from shown s where s.persons = '{}') then 'ready' else 'not_built' end,
    'complete', not exists (select 1 from part p where not exists (select 1 from shown s where s.persons = p.persons))
                and (select count(distinct n.generation) from needed n) <= 1,
    'behind', coalesce((select bool_or(n.built_from <> c.change_seq) from needed n, ops.tenant_clock c where c.tenant_id = access.ctx_tenant()), false),
    'built_at', (select min(n.started_at) from needed n))
$$;
grant execute on function report.projection_kind(text), report.parts_of(text, uuid[]), report.builds_for(), report.compare_event_index(bigint) to aidar_app;

-- What a page reads, as before, with the whole marker of the event.
create or replace view report.event_index_live with (security_invoker = true) as
  select i.* from report.event_index i
  join report.generation g on g.tenant_id = i.tenant_id and g.kind = 'event_index' and g.state = 'live' and g.generation = i.generation
    and ops.marker_key(g.health_subject_id, g.health_also) = ops.marker_key(i.health_subject_id, i.health_also)
  join life.event e on e.tenant_id = i.tenant_id and e.event_id = i.event_id
    and ops.marker_key(e.health_subject_id, e.health_also) = ops.marker_key(i.health_subject_id, i.health_also) and e.state <> 'withdrawn'
  where g.grant_epoch = (select access.ctx_epoch()) and (select report.may_read('event_index'))
    and exists (select 1 from life.event_evidence x
      join source.evidence a on a.tenant_id = x.tenant_id and a.evidence_id = x.evidence_id and a.availability = 'available'
      where x.tenant_id = e.tenant_id and x.event_id = e.event_id);

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) <> length(p_was) then
    raise exception 'the text does not stand once in %: %', p_function, p_was;
  end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- A line about two persons is closed by somebody who may write for both.
select ops.swap_text('ops.exception_json(ops.exception)',
  $q$when x.health_subject_id is null or x.health_subject_id = any (access.ctx_subjects('health.write')) then 'close'$q$,
  $q$when ops.marker_key(x.health_subject_id, x.health_also) <@ access.ctx_subjects('health.write') then 'close'$q$);

-- A source supports a fact when the fact carries every person of it. What a person states for a fact belongs to that fact.
select ops.swap_text('knowledge.confirm_correction(jsonb)',
  'and (e.health_subject_id is null or e.health_subject_id = v_node.health_subject_id)',
  'and ops.marker_key(e.health_subject_id, e.health_also) <@ ops.marker_key(v_node.health_subject_id, v_node.health_also)');
select ops.swap_text('knowledge.confirm_correction(jsonb)',
  $q$insert into source.evidence (tenant_id, kind, stated_by, source_at, health_subject_id)
        values (access.ctx_tenant(), 'user_statement', access.ctx_actor(), v_at, v_edge.health_subject_id)$q$,
  $q$insert into source.evidence (tenant_id, kind, stated_by, source_at, health_subject_id, written_for)
        values (access.ctx_tenant(), 'user_statement', access.ctx_actor(), v_at, v_edge.health_subject_id, v_edge.edge_id)$q$);
select ops.swap_text('knowledge.stamp_version()', 'e.health_subject_id is not distinct from n.health_subject_id',
  'ops.marker_key(e.health_subject_id, e.health_also) = ops.marker_key(n.health_subject_id, n.health_also)');
drop function ops.swap_text(regprocedure, text, text);
