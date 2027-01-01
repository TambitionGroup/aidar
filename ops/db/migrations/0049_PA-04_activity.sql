-- Step PA-04: Activity (BRD REL-03, REL-05, FAM-04, PUB-03; API 05A, GET /activity).
-- 1. What ran, what stayed open, what was committed and who did it: kinds, times and results. No content, no value and no
--    identifier of a record, apart from the links of a line that a person has to answer.
-- 2. What belongs to one person alone is shown to this person alone: the runs of their clients, signing in and out, their
--    clients and writers, and what was refused to them.
-- 3. An audit row that refers to a withdrawn source is kept and not shown (Data Design, DD-O2).
-- 4. A request no longer compiles its plans. The plans are large and the work is small: compiling took nine tenths of the
--    time of Home and of the Daily Log.

grant create on schema access to aidar_ctx;
set local role aidar_ctx;
-- The names of the clients of this person, also of those whose access has ended.
create function access.own_clients() returns table(client_grant_id uuid, client_name text)
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select g.client_grant_id, g.client_name from access.client_grant g
  where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor()
$$;
grant execute on function access.own_clients() to aidar_app;

do $do$
declare
  c_first constant text := e'\nbegin\n';
  v_text  text := pg_get_functiondef('access.begin_request(text, bytea, text, bytea[])'::regprocedure);
begin
  if array_length(string_to_array(v_text, c_first), 1) <> 2 then raise exception 'begin_request is not as expected'; end if;
  execute replace(v_text, c_first, c_first || e'  perform set_config(\'jit\', \'off\', true);  -- until the end of this transaction\n');
end $do$;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

create index receipt_time on ops.receipt (tenant_id, committed_at);

------------------------------------------------------------------------------------------------------------------------
-- Runs
------------------------------------------------------------------------------------------------------------------------

create function ops.run_origin(r ops.run) returns text
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select case when r.origin in ('scheduled', 'event', 'manual', 'synthetic') then r.origin
              when r.trigger = 'schedule' then 'scheduled' when r.trigger = 'event' then 'event' else 'manual' end
$$;
grant execute on function ops.run_origin(ops.run) to aidar_app;

create function ops.run_day(r ops.run, p_zone text) returns date
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(r.slot_local_date, (r.started_at at time zone p_zone)::date)
$$;
grant execute on function ops.run_day(ops.run, text) to aidar_app;

-- Nobody can say that a run was whole when its client never closed it. Until its day ends it may still go on.
create function ops.run_state(r ops.run, p_today date) returns text
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select case when r.status = 'running' and r.origin = 'operator' and r.slot_local_date < p_today then 'partial' else r.status end
$$;
grant execute on function ops.run_state(ops.run, date) to aidar_app;

-- The figures of a run: those that it had when it was moved here, those of a sweep, and the sums over the folders of a mailbox.
-- The pages of a provider say nothing to a person.
create function ops.run_counts(r ops.run) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(jsonb_object_agg(t.key, t.n), '{}') from (
    select x.key, sum(x.value::text::numeric)::bigint as n from (
      select c.key, c.value from jsonb_each(r.counts) c
      union all select c.key, c.value from jsonb_each(r.coverage) c where c.key <> 'pages'
      union all select k.key, k.value from jsonb_each(r.coverage) c
        cross join lateral jsonb_each(case jsonb_typeof(c.value) when 'object' then c.value end) k) x
    where jsonb_typeof(x.value) = 'number' and x.key ~ '^[a-z_]{1,64}$' group by x.key) t
$$;
grant execute on function ops.run_counts(ops.run) to aidar_app;

create function ops.run_json(r ops.run, p_today date) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('id', r.run_id, 'label', r.legacy_id, 'domain', r.domain, 'kind', r.kind, 'origin', ops.run_origin(r),
    'slot', case when r.slot_local_date is not null then
      jsonb_build_object('date', r.slot_local_date, 'time', to_char(r.slot_local_time, 'HH24:MI'), 'zone', r.zone) end,
    'started_at', r.started_at, 'ended_at', r.ended_at, 'state', ops.run_state(r, p_today), 'scope', r.scope,
    'coverage', (select coalesce(jsonb_agg(f.line order by f.alias, f.folder), '[]') from (
      select c.account_alias as alias, split_part(e.key, '/', 2) as folder, jsonb_build_object('source_alias', c.account_alias,
        'folder_class', split_part(e.key, '/', 2), 'outcome', e.value ->> 'outcome') as line
      from jsonb_each(r.coverage) e join source.connection c on c.connection_id::text = split_part(e.key, '/', 1)
      where jsonb_typeof(e.value) = 'object' and e.value ? 'outcome' order by 1, 2 limit 50) f),
    'counts', ops.run_counts(r), 'rule_version', r.rule_version, 'summary', r.summary, 'next_step', r.next_step,
    'next_review_on', r.next_review_on)
$$;
grant execute on function ops.run_json(ops.run, date) to aidar_app;

-- The seven days up to p_last with their runs by end state. A run can begin on the day after its slot.
create function ops.week_of_runs(p_last date, p_today date, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  with run as materialized (
    select ops.run_day(r, p_zone) as day, ops.run_state(r, p_today) as state from ops.run r
    where r.started_at >= (p_last - 7)::timestamp at time zone p_zone and r.started_at < (p_last + 2)::timestamp at time zone p_zone
      and (r.owner_account_id is null or r.owner_account_id = access.ctx_actor()))
  select jsonb_agg(d.line order by d.day) from (
    select g.at::date as day, jsonb_build_object('date', g.at::date) || jsonb_object_agg(s.state,
      (select count(*) from run where run.day = g.at::date and run.state = s.state)) as line
    from generate_series((p_last - 6)::timestamp, p_last::timestamp, interval '1 day') g (at)
    cross join unnest('{running,complete,partial,blocked,failed}'::text[]) s (state) group by g.at) d
$$;
grant execute on function ops.week_of_runs(date, date, text) to aidar_app;

-- Complete scheduled passes in a row, for each kind of run of the last five weeks.
create function ops.unattended(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  with pass as materialized (
    select r.kind, r.started_at, r.ended_at, ops.run_state(r, (p_at at time zone p_zone)::date) = 'complete' as complete
    from ops.run r where r.started_at > p_at - interval '35 days' and ops.run_origin(r) = 'scheduled'
      and (r.owner_account_id is null or r.owner_account_id = access.ctx_actor())
      and ops.run_state(r, (p_at at time zone p_zone)::date) <> 'running'
  ), broken as (select p.kind, max(p.started_at) filter (where not p.complete) as at from pass p group by p.kind)
  select coalesce(jsonb_agg(jsonb_build_object('kind', k.kind, 'passes', k.n, 'required', 3, 'last_pass_at', k.last) order by k.kind), '[]')
  from (select p.kind, count(*) filter (where p.complete and (b.at is null or p.started_at > b.at)) as n,
          max(p.ended_at) filter (where p.complete) as last
        from pass p join broken b using (kind) group by p.kind) k
$$;
grant execute on function ops.unattended(timestamptz, text) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Exceptions
------------------------------------------------------------------------------------------------------------------------

-- The way in which a line is answered follows api.close_exception.
create function ops.exception_json(x ops.exception) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('id', x.exception_id, 'row_version', x.row_version, 'kind', x.kind, 'object_kind', x.object_kind,
    'record_id', (select e.event_id from life.event e where x.object_kind = 'event' and e.event_id = x.object_id),
    'source_alias', (select c.account_alias from source.connection c where c.connection_id = x.connection_id),
    'evidence', (select e.evidence_id from source.evidence e where e.evidence_id = x.evidence_id and e.availability in ('available', 'unverified')),
    'reason', x.reason, 'first_seen', x.first_seen, 'last_seen', x.last_seen, 'state', x.state,
    'next_action', case when x.next_action like '%.%' then x.next_action else 'next.' || x.next_action end,
    'answer', case when x.state <> 'open' then null when x.kind = 'unknown_location' then 'location'
                   when x.kind = 'held_message' and x.object_kind = 'event' then 'waiting_amount'
                   when x.health_subject_id is null or x.health_subject_id = any (access.ctx_subjects('health.write')) then 'close' end,
    'closed', case when x.state <> 'open' then
      jsonb_build_object('at', x.closed_at, 'reason', x.closed_reason, 'by_person', x.closed_by is not null, 'note', x.closed_note) end)
$$;
grant execute on function ops.exception_json(ops.exception) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Receipts and audit
------------------------------------------------------------------------------------------------------------------------

-- Who acted. p_client is the client, when the row names it.
create function ops.who(p_kind text, p_self boolean, p_client uuid) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('kind', p_kind, 'self', p_self,
    'name', (select c.client_name from access.own_clients() c where p_kind = 'client' and c.client_grant_id = p_client))
$$;
grant execute on function ops.who(text, boolean, uuid) to aidar_app;

-- What concerns the access of one person and nobody else.
create function ops.is_personal(p_action text) returns boolean
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select p_action in ('sign_in', 'sign_out', 'logout', 'access_denied', 'decideConnection', 'revokeClient', 'setWriter')
    or p_action like 'client\_%' or p_action like 'token\_%' or p_action like 'writer\_%'
$$;
grant execute on function ops.is_personal(text) to aidar_app;

-- Whether a source of the object was withdrawn and none is left that carries it. What the caller may not see counts as such.
create function ops.is_withdrawn(p_kind text, p_object uuid) returns boolean
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select case p_kind
    when 'evidence' then not exists (select 1 from source.evidence e where e.evidence_id = p_object and e.availability in ('available', 'unverified'))
    when 'event' then not exists (select 1 from life.event e where e.event_id = p_object)
      or (select not bool_or(e.availability in ('available', 'unverified')) from life.event_evidence x
          join source.evidence e on e.evidence_id = x.evidence_id where x.event_id = p_object)
    when 'claim' then not exists (select 1 from life.meeting_claim c join source.meeting_revision m on m.meeting_revision_id = c.meeting_revision_id
      join source.evidence e on e.evidence_id = m.evidence_id where c.claim_id = p_object and e.availability in ('available', 'unverified'))
    when 'exception' then exists (select 1 from ops.exception x join source.evidence e on e.evidence_id = x.evidence_id
      where x.exception_id = p_object and e.availability in ('revoked', 'suppressed')) end
$$;
grant execute on function ops.is_withdrawn(text, uuid) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The route
------------------------------------------------------------------------------------------------------------------------

-- p: group, until, cursor. until is the last local day that is shown. A cursor belongs to one group and one until, and names
-- the last row that was given: whether it was open, its time and its ID.
create function api.activity(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page  constant integer := 50;
  v_at    timestamptz := ops.clock_now();
  v_group text := p ->> 'group';
  v_until date := (p ->> 'until')::date;
  v_zone  text;
  v_today date;
  v_end   timestamptz;
  v_mark  text[];
  v_time  timestamptz;
  v_id    uuid;
  v_data  jsonb := jsonb_build_object('group', p ->> 'group');
  v_hits  jsonb;
  v_last  jsonb;
begin
  perform access.require_route('rest:getActivity');
  v_zone := access.ctx_zone();
  v_today := (v_at at time zone v_zone)::date;
  v_end := coalesce((v_until + 1)::timestamp at time zone v_zone, 'infinity');
  if p ->> 'cursor' is not null then
    v_mark := regexp_match(p ->> 'cursor', '^a1\.([a-z]+)\.(\d{4}-\d\d-\d\d|now)\.([01])\.(\d{1,17})\.([0-9a-f-]{36})$');
    if v_mark is null or (v_mark[1], v_mark[2]) is distinct from (v_group, coalesce(v_until::text, 'now')) or not pg_input_is_valid(v_mark[5], 'uuid') then
      return '{"outcome": "stale_cursor"}';
    end if;
  end if;
  v_time := coalesce(timestamptz 'epoch' + v_mark[4]::bigint * interval '1 microsecond', 'infinity');
  v_id := coalesce(v_mark[5]::uuid, 'ffffffff-ffff-ffff-ffff-ffffffffffff');

  if v_group = 'runs' then
    v_data := v_data || jsonb_build_object('days', ops.week_of_runs(coalesce(v_until, v_today), v_today, v_zone), 'unattended', ops.unattended(v_at, v_zone));
    select jsonb_agg(jsonb_build_object('row', ops.run_json(h.r, v_today), 'at', (h.r).started_at, 'id', (h.r).run_id) order by h.n) into v_hits from (
      select r, row_number() over (order by r.started_at desc, r.run_id desc) as n from ops.run r
      where (r.started_at, r.run_id) < (v_time, v_id) and r.started_at < v_end + interval '1 day' and (v_until is null or ops.run_day(r, v_zone) <= v_until)
        and (r.owner_account_id is null or r.owner_account_id = access.ctx_actor())
      order by n limit c_page + 1) h;
  elsif v_group = 'exceptions' then
    v_data := v_data || jsonb_build_object('open', (select count(*) from ops.exception x where x.state = 'open'));
    select jsonb_agg(jsonb_build_object('row', ops.exception_json(h.x), 'open', (h.x).state = 'open', 'at', (h.x).first_seen, 'id', (h.x).exception_id) order by h.n)
    into v_hits from (
      select x, row_number() over (order by x.state = 'open' desc, x.first_seen desc, x.exception_id desc) as n from ops.exception x
      where (x.state = 'open', x.first_seen, x.exception_id) < (coalesce(v_mark[3] = '1', true), v_time, v_id) and x.first_seen < v_end
      order by n limit c_page + 1) h;
  elsif v_group = 'receipts' then
    -- That Home was seen is no action. Here and below the rows come in order first, so that no more than a page is looked at.
    select jsonb_agg(jsonb_build_object('at', h.committed_at, 'id', h.receipt_id, 'row', jsonb_build_object('id', h.receipt_id, 'who', ops.who(h.principal_kind, h.self, h.principal_id),
      'operation', lower(regexp_replace(h.operation, '([A-Z])', '_\1', 'g')), 'code', upper(h.outcome), 'committed_at', h.committed_at)) order by h.committed_at desc, h.receipt_id desc)
    into v_hits from (
      select r.*, m.self from (select x.* from ops.receipt x where (x.committed_at, x.receipt_id) < (v_time, v_id) and x.committed_at < v_end
        order by x.committed_at desc, x.receipt_id desc offset 0) r
      cross join lateral (select case r.principal_kind when 'user' then r.principal_id = access.ctx_actor()
        when 'client' then exists (select 1 from access.own_clients() c where c.client_grant_id = r.principal_id) else false end as self) m
      where (m.self or not ops.is_personal(r.operation)) and not (r.operation = 'change_settings' and r.result ? 'last_visit_at')
      order by r.committed_at desc, r.receipt_id desc limit c_page + 1) h;
  else
    -- A token is renewed every hour, which says nothing new. A refused route is a request and not an object.
    select jsonb_agg(jsonb_build_object('at', h.occurred_at, 'id', h.audit_id, 'row', jsonb_build_object('id', h.audit_id,
      'who', ops.who(h.principal_kind, h.principal_kind in ('user', 'client') and h.actor = access.ctx_actor(), case h.object_kind when 'client_grant' then h.object_id end),
      'action', h.action, 'object_kind', case h.action when 'access_denied' then 'request' else h.object_kind end, 'outcome', h.outcome,
      'reason', case when h.outcome <> 'committed' or h.action = 'client_revoked' then h.reason_code end, 'occurred_at', h.occurred_at)) order by h.occurred_at desc, h.audit_id desc)
    into v_hits from (
      select e.* from (select x.* from ops.audit_event x where (x.occurred_at, x.audit_id) < (v_time, v_id) and x.occurred_at < v_end
        order by x.occurred_at desc, x.audit_id desc offset 0) e
      where e.action <> 'token_issued' and (e.actor = access.ctx_actor() or not ops.is_personal(e.action))
        and not coalesce(ops.is_withdrawn(e.object_kind, e.object_id), false)
      order by e.occurred_at desc, e.audit_id desc limit c_page + 1) h;
  end if;

  v_last := case when jsonb_array_length(v_hits) > c_page then v_hits -> (c_page - 1) end;
  return ops.frame(v_at, v_data || jsonb_build_object('rows', (select coalesce(jsonb_agg(x.hit -> 'row' order by x.n), '[]')
      from jsonb_array_elements(v_hits) with ordinality x (hit, n) where x.n <= c_page)), source.coverage_of(source.expected_json(v_at, v_zone)))
    || jsonb_build_object('next_cursor', case when v_last is not null then format('a1.%s.%s.%s.%s.%s', v_group, coalesce(v_until::text, 'now'),
      case when coalesce((v_last ->> 'open')::boolean, true) then 1 else 0 end, (extract(epoch from (v_last ->> 'at')::timestamptz) * 1000000)::bigint, v_last ->> 'id') end);
end $$;
grant execute on function api.activity(jsonb) to aidar_app;
