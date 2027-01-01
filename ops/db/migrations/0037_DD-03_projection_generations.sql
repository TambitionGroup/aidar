-- Step DD-03: projections are rebuilt into a new generation, checked, and switched in one transaction (Data Design 05 class
-- P, 14 and 16; Technical Architecture RET-08 and POL-03).
-- 1. report.generation says which generation of a projection is shown. A projection never says it itself.
-- 2. A rebuild reads facts and writes only projections and their history. No receipt, audit row, outbox row, reminder,
--    proposal or exception comes from it, and the change number stays.
-- 3. The records of each person stand in a part of their own, with the marker of that person. All parts that the builder
--    may write are switched together or not at all.
-- 4. What was built under an earlier epoch is not shown until it is built again.
-- The first projection is the event index of GET /series. Another one adds its line in report.projection_kind.

create table report.generation (
  tenant_id         uuid not null references access.tenant,
  generation_id     uuid not null default gen_random_uuid(),
  kind              text not null check (kind ~ '^[a-z_]{1,64}$'),
  generation        bigint not null check (generation >= 1),
  state             text not null default 'building' check (state in ('building', 'live', 'retired', 'refused')),
  built_from        bigint not null check (built_from >= 0),          -- the change number of the workspace
  grant_epoch       bigint not null,
  started_at        timestamptz not null default ops.clock_now(),
  ended_at          timestamptz,                                      -- since then it is not shown any more, or never will be
  validation_result text check (validation_result ~ '^[a-z_]{1,64}$'),
  primary key (tenant_id, generation_id),
  check ((state in ('retired', 'refused')) = (ended_at is not null)),
  check ((state = 'building') = (validation_result is null))
);
select ops.open_root('report.generation', 'report', '{state,ended_at,validation_result}', 'rebuilt', 'it names projections, which are built again');
create unique index generation_number on report.generation (tenant_id, kind, generation, ops.marker_key(health_subject_id, health_also));
create unique index generation_live on report.generation (tenant_id, kind, ops.marker_key(health_subject_id, health_also)) where state = 'live';

-- One row per verified event (matrix row BF-PAA-155). It holds no title and no text of the event.
create table report.event_index (
  tenant_id      uuid not null references access.tenant,
  event_index_id uuid not null default gen_random_uuid(),
  generation     bigint not null check (generation >= 1),
  event_id       uuid not null,
  event_version  integer not null check (event_version >= 1),
  domain         text not null,
  kind           text not null,
  service_code   text,
  business_date  date,                                                -- null when the event names no day
  sources        integer not null check (sources >= 1),
  primary key (tenant_id, event_index_id)
);
select ops.open_root('report.event_index', 'report', p_treatment => 'rebuilt', p_reason => 'built again from the events');
create unique index event_index_key on report.event_index (tenant_id, generation, event_id, ops.marker_key(health_subject_id, health_also));

-- The projections that are built here: what a caller must be allowed to read, the function that fills a generation, and
-- the one that compares it with the facts by another way.
create function report.projection_kind(p_kind text, out reads text[], out fill text, out compare text)
language plpgsql immutable set search_path = pg_catalog, report, pg_temp as $$
begin
  select k.reads, k.fill, k.compare into reads, fill, compare from (values
    ('event_index', '{report.read,life.read,source.read}'::text[], 'report.fill_event_index', 'report.compare_event_index')
  ) k (kind, reads, fill, compare) where k.kind = p_kind;
  if not found then raise exception 'no projection of this kind' using errcode = '22023'; end if;
end $$;

-- A projection is never wider than what it was made from.
create function report.may_read(p_kind text) returns boolean
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select bool_and(access.ctx_allows(r)) from unnest((report.projection_kind(p_kind)).reads) r
$$;

grant create on schema ops to aidar_ctx;                                      -- only until the function is there
set local role aidar_ctx;
-- Holds the clock of the workspace until the end of the transaction. A write raises it as its last act, so no write is
-- committed meanwhile, and everything that was committed before is visible to the next statement.
create function ops.hold_clock(out change_seq bigint, out grant_epoch bigint)
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  select c.change_seq into strict change_seq from ops.tenant_clock c where c.tenant_id = access.ctx_tenant() for update;
  select t.grant_epoch into strict grant_epoch from access.tenant t where t.tenant_id = access.ctx_tenant();
end $$;
grant execute on function ops.hold_clock() to aidar_app;
set local role aidar_ddl;
revoke create on schema ops from aidar_ctx;

-- Starts a generation with one part about nobody and one for each person whose records the caller may read and write. A
-- part is there even when it is empty, so that a missing part can be told from one without records.
create function report.open_generation(p_kind text) returns bigint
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
  -- The history stays when the generations are gone, after a restore for example, and its numbers are not given again.
  select coalesce(max(x.generation), 0) + 1 into v_next from (
    select g.generation from report.generation g where g.kind = p_kind
    union all select h.generation from report.projection_history h where h.kind = p_kind) x;
  insert into report.generation (tenant_id, kind, generation, built_from, grant_epoch, health_subject_id)
  select access.ctx_tenant(), p_kind, v_next, v_clock.change_seq, v_clock.grant_epoch, s.subject
  from (select null::uuid as subject
        union all select unnest(access.ctx_subjects('health.read')) intersect select unnest(access.ctx_subjects('health.write'))) s;
  return v_next;
end $$;

create function report.fill_generation(p_kind text, p_generation bigint) returns void
language plpgsql set search_path = pg_catalog, report, pg_temp as $$
begin
  execute format('select %s($1)', (report.projection_kind(p_kind)).fill) using p_generation;
end $$;

-- Compares every part with the facts and switches to it, or keeps what is shown. Nothing is switched when something was
-- written since the generation was opened, when a newer one is shown already, or when one part does not hold.
create function report.switch_generation(p_kind text, p_generation bigint) returns jsonb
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
             and (g.built_from, g.grant_epoch) is distinct from (v_clock.change_seq, v_clock.grant_epoch)) then
    v_reason := 'changed';
  elsif exists (select 1 from report.generation g join report.generation l on l.kind = g.kind and l.state = 'live' and l.generation > g.generation
                  and l.health_subject_id is not distinct from g.health_subject_id
                where g.kind = p_kind and g.generation = p_generation) then
    v_reason := 'older';
  else
    execute format($q$select jsonb_agg(jsonb_build_object('subject', c.subject, 'counts', c.counts, 'result',
        case when c.denied > 0 then 'denied_row' when c.built <> c.expected then 'count_mismatch' else 'valid' end)) from %s($1) c$q$,
      (report.projection_kind(p_kind)).compare) into v_parts using p_generation;
    v_reason := (select min(x ->> 'result') filter (where x ->> 'result' = 'denied_row') from jsonb_array_elements(v_parts) x);
    v_reason := coalesce(v_reason, (select min(x ->> 'result') filter (where x ->> 'result' <> 'valid') from jsonb_array_elements(v_parts) x));
    v_covered := (source.coverage_of(source.expected_json(ops.clock_now(), access.ctx_zone())) ->> 'complete')::boolean;
    -- A line of the history is kept when it says something new.
    insert into report.projection_history (tenant_id, kind, scope_key, generation, built_at, counts, coverage_complete, validation_result, health_subject_id)
    select access.ctx_tenant(), p_kind, 'workspace', p_generation, g.started_at, x.counts, v_covered, x.result, x.subject
    from jsonb_to_recordset(v_parts) x (subject uuid, counts jsonb, result text)
    join report.generation g on g.kind = p_kind and g.generation = p_generation and g.health_subject_id is not distinct from x.subject
    where (v_reason is null or x.result <> 'valid') and (x.counts, v_covered, x.result) is distinct from (
      select (h.counts, h.coverage_complete, h.validation_result) from report.projection_history h
      where h.kind = p_kind and h.scope_key = 'workspace' and h.health_subject_id is not distinct from x.subject
      order by h.generation desc, h.recorded_at desc limit 1);
  end if;
  if v_reason is not null then
    update report.generation g set state = 'refused', validation_result = v_reason, ended_at = ops.clock_now()
    where g.kind = p_kind and g.generation = p_generation and g.state = 'building';
    return c_answer || jsonb_build_object('outcome', 'refused', 'reason', v_reason);
  end if;
  update report.generation l set state = 'retired', ended_at = ops.clock_now() from report.generation g
  where g.kind = p_kind and g.generation = p_generation and l.kind = p_kind and l.state = 'live'
    and l.health_subject_id is not distinct from g.health_subject_id;
  update report.generation g set state = 'live', validation_result = 'valid'
  where g.kind = p_kind and g.generation = p_generation and g.state = 'building';
  return c_answer || jsonb_build_object('outcome', 'switched', 'counts', (select jsonb_object_agg(t.key, t.n) from (
    select c.key, sum(c.value::bigint) as n from jsonb_array_elements(v_parts) x, jsonb_each_text(x -> 'counts') c group by c.key) t));
end $$;

create function report.rebuild(p_kind text) returns jsonb
language plpgsql set search_path = pg_catalog, report, pg_temp as $$
declare v_generation bigint := report.open_generation(p_kind);
begin
  perform report.fill_generation(p_kind, v_generation);
  return report.switch_generation(p_kind, v_generation);
end $$;

-- What a page says beside a projection: as of when it is, whether something was written since, and whether every person
-- whose records the caller may read is in it.
create function report.projection_state(p_kind text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with shown as (
    select * from report.generation g where g.kind = p_kind and g.state = 'live' and g.grant_epoch = access.ctx_epoch() and report.may_read(p_kind)
  ), people as (select null::uuid as subject union all select unnest(access.ctx_subjects('health.read')))
  select jsonb_build_object(
    'state', case when not report.may_read(p_kind) then 'not_available'
                  when exists (select 1 from shown s where s.health_subject_id is null) then 'ready' else 'not_built' end,
    'complete', not exists (select 1 from people p where not exists (select 1 from shown s where s.health_subject_id is not distinct from p.subject)),
    'behind', coalesce((select bool_or(s.built_from <> c.change_seq) from shown s, ops.tenant_clock c where c.tenant_id = access.ctx_tenant()), false),
    'built_at', (select min(s.started_at) from shown s))
$$;

------------------------------------------------------------------------------------------------------------------------
-- The event index
------------------------------------------------------------------------------------------------------------------------

-- A zone that the source wrote wrongly does not stop a rebuild: the day is then that of the workspace.
create function report.local_day(p_at timestamptz, p_zone text) returns date
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
begin
  return (p_at at time zone coalesce(p_zone, access.ctx_zone()))::date;
exception when invalid_parameter_value then
  return (p_at at time zone access.ctx_zone())::date;
end $$;

create function report.fill_event_index(p_generation bigint) returns void
language sql set search_path = pg_catalog, report, pg_temp as $$
  insert into report.event_index (tenant_id, generation, event_id, event_version, domain, kind, service_code, business_date, sources, health_subject_id)
  select e.tenant_id, p_generation, e.event_id, e.row_version, e.domain, e.kind, e.service_code,
         coalesce(report.local_day(v.starts_at, v.source_zone), v.due_on), s.n, e.health_subject_id
  from life.event e
  join report.generation g on g.kind = 'event_index' and g.generation = p_generation and g.state = 'building'
    and g.health_subject_id is not distinct from e.health_subject_id
  join life.event_version v on v.tenant_id = e.tenant_id and v.event_id = e.event_id and v.version_no = e.row_version
  cross join lateral (select count(distinct x.evidence_id)::integer as n from life.event_evidence x
    join source.evidence a on a.tenant_id = x.tenant_id and a.evidence_id = x.evidence_id and a.availability = 'available'
    where x.tenant_id = e.tenant_id and x.event_id = e.event_id) s
  where e.state <> 'withdrawn' and s.n > 0
$$;

-- The facts are counted from the side of the sources. A row is denied when its event is not there for the caller, belongs
-- to another part, was withdrawn, has no source left, or looks different now.
create function report.compare_event_index(p_generation bigint)
returns table (subject uuid, counts jsonb, built bigint, expected bigint, denied bigint)
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  with sourced as materialized (
    select distinct x.event_id from source.evidence a join life.event_evidence x on x.tenant_id = a.tenant_id and x.evidence_id = a.evidence_id
    where a.availability = 'available'
  ), fact as materialized (
    select e.event_id, e.row_version, e.domain, e.kind, e.service_code, e.health_subject_id
    from sourced s join life.event e on e.event_id = s.event_id where e.state <> 'withdrawn'
  )
  select g.health_subject_id, jsonb_build_object('events', b.built), b.built,
         (select count(*) from fact f where f.health_subject_id is not distinct from g.health_subject_id), b.denied
  from report.generation g
  cross join lateral (
    select count(*) as built, count(*) filter (where f.event_id is null) as denied from report.event_index i
    left join fact f on f.event_id = i.event_id and f.health_subject_id is not distinct from i.health_subject_id and i.health_also is null
      and (i.event_version, i.domain, i.kind, i.service_code) is not distinct from (f.row_version, f.domain, f.kind, f.service_code)
    where i.generation = p_generation and i.health_subject_id is not distinct from g.health_subject_id) b
  where g.kind = 'event_index' and g.generation = p_generation
$$;

-- What a page reads. An event that was withdrawn, got another marker or lost its last source since leaves at once. A sweep
-- that finds a folder gone changes neither the grant epoch nor the change number, so the sources are looked at here.
create view report.event_index_live with (security_invoker = true) as
  select i.* from report.event_index i
  join report.generation g on g.tenant_id = i.tenant_id and g.kind = 'event_index' and g.state = 'live' and g.generation = i.generation
    and ops.marker_key(g.health_subject_id, g.health_also) = ops.marker_key(i.health_subject_id, i.health_also)
  join life.event e on e.tenant_id = i.tenant_id and e.event_id = i.event_id and e.health_subject_id is not distinct from i.health_subject_id
    and e.state <> 'withdrawn'
  where g.grant_epoch = (select access.ctx_epoch()) and (select report.may_read('event_index'))
    and exists (select 1 from life.event_evidence x
      join source.evidence a on a.tenant_id = x.tenant_id and a.evidence_id = x.evidence_id and a.availability = 'available'
      where x.tenant_id = e.tenant_id and x.event_id = e.event_id);
grant select on report.event_index_live to aidar_app;

grant execute on function report.projection_kind(text), report.may_read(text), report.open_generation(text), report.fill_generation(text, bigint),
  report.switch_generation(text, bigint), report.rebuild(text), report.projection_state(text), report.local_day(timestamptz, text),
  report.fill_event_index(bigint), report.compare_event_index(bigint) to aidar_app;
