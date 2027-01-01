-- PA-03: the rules that a person gives the assistants, and the limits of a monitor (BRD RULE-05, RULE-06, DOM-10; Data Design
-- 14, Saving a rule; API 04, 05A, 05C, 05D and 07). Only a person saves and decides. A rule says how the work is done. It
-- gives no right and switches no check of Aidar off. The functions in ops are also what an approved proposal calls (PA-02).
-- They raise nothing for a stale version or a refusal. They answer, and the caller hands the answer on.

set local role aidar_ddl;

grant create on schema access to aidar_ctx;          -- only until the function is there
set local role aidar_ctx;
/* The name of another person of the workspace. Null for the caller. */
create function access.member_name(p_account uuid) returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select s.display_alias from access.subject s where s.tenant_id = access.ctx_tenant() and s.kind = 'self' and s.managed_by_account_id = p_account and p_account <> access.ctx_actor()
$$;
revoke all on function access.member_name(uuid) from public;
grant execute on function access.member_name(uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- Reading
------------------------------------------------------------------------------------------------------------------------

-- The general rules and the rules about somebody's health, as far as the caller may read them.
create function ops.every_rule() returns table(rule_id uuid, local boolean, people uuid[], kind text, words text, scope text, how_run text, output text, monitor jsonb, status text,
  implemented boolean, claim_evidence text, dated_on date, activated_by uuid, activated_at timestamptz, retired_on date, row_version integer, made_at timestamptz)
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select r.rule_id, false, case when r.health_subject_id is null then '{}' else r.health_subject_id || coalesce(r.health_also, '{}') end, r.kind, r.rule_text, r.scope, r.how_run,
    r.output, r.monitor, case when r.retired_on is null then r.status else 'ended' end, r.implemented, r.claim_evidence_class, r.dated_on, r.activated_by, r.activated_at, r.retired_on,
    r.row_version, r.recorded_at
  from ops.rules r
  union all
  select l.local_rule_id, true, array[l.subject_id], 'rule', l.rule_text, l.scope, null, null, null, case when l.retired_on is null then l.status else 'ended' end, l.implemented, null,
    (l.added_at at time zone access.ctx_zone())::date, l.activated_by, l.activated_at, l.retired_on, l.row_version, l.added_at
  from ops.local_rules l
$$;
-- The active rules, and which of them the assistants get: the oldest fifty of the general ones and of each person. A monitor
-- is no such rule, its author gets it with the brief, and it has a count of its own.
create function ops.active_rules() returns table(rule_id uuid, people uuid[], is_monitor boolean, given boolean)
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select r.rule_id, r.people, r.kind = 'monitor', row_number() over (partition by r.people, r.kind = 'monitor' order by r.activated_at, r.rule_id) <= 50
  from ops.every_rule() r where r.status = 'active'
$$;
-- The owner decides on the general rules, and who may read and add the health data of a person on the rules about it.
create function ops.may_rule(p_people uuid[]) returns boolean
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select access.ctx_kind() = 'user' and access.ctx_allows('ops.write') and case when p_people = '{}' then access.ctx_role() is not distinct from 'owner'
    else p_people <@ access.ctx_subjects('health.read') and p_people <@ access.ctx_subjects('health.write')
      and not exists (select 1 from jsonb_array_elements_text(access.ctx() -> 'write_only') w where w::uuid = any (p_people)) end
$$;
create function ops.scope_json(p_scope text) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select case when p_scope = 'everything' then '{"kind": "everything"}'
    when p_scope ~ '^service:SVC-(0[1-9]|1[0-3])$' then jsonb_build_object('kind', 'service', 'service', substr(p_scope, 9))
    when p_scope ~ '^source:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then jsonb_build_object('kind', 'source', 'source', substr(p_scope, 8))
    when p_scope is not null then jsonb_build_object('kind', 'words', 'words', p_scope) end
$$;
create function ops.term_json(t jsonb, p_unit text) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('value', t -> 'value', 'unit', coalesce(t ->> 'unit', p_unit), 'source', t -> 'source', 'checked_on', t -> 'checked_on', 'verified', coalesce(ops.is_checked(t), false))
$$;
-- The limits of a monitor with the unit of the item that each is measured on.
create function ops.limits_of(m jsonb) returns table(key text, item text, side text, unit text, at jsonb, band jsonb, n bigint)
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select l.x ->> 'key', l.x ->> 'item', l.x ->> 'side', i.x ->> 'unit', nullif(l.x -> 'limit', 'null'), nullif(l.x -> 'close_band', 'null'), l.n
  from jsonb_array_elements(m -> 'limits') with ordinality l (x, n) join jsonb_array_elements(m -> 'items') i (x) on i.x -> 'key' = l.x -> 'item'
$$;
create function ops.items_json(m jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_agg(jsonb_build_object('item', i.x -> 'key', 'name', i.x -> 'name', 'unit', i.x -> 'unit', 'source_address', i.x -> 'source_address') order by i.n)
  from jsonb_array_elements(m -> 'items') with ordinality i (x, n)
$$;

-- For a client in get_context.
create function ops.context_rules() returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('rules', coalesce(jsonb_agg(jsonb_build_object('rule_id', r.rule_id, 'row_version', r.row_version, 'concerns_health_of', r.people[1],
      'scope', ops.scope_json(r.scope), 'words', r.words, 'activated_at', r.activated_at, 'activated_by', access.member_name(r.activated_by))
      order by r.people[1] nulls first, r.activated_at, r.rule_id) filter (where a.given), '[]'), 'rules_left_out', count(*) filter (where not a.given))
  from ops.active_rules() a join ops.every_rule() r on r.rule_id = a.rule_id where not a.is_monitor
$$;

create function api.list_rules(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:listRules');
  return ops.frame(ops.clock_now(), (
    with active as materialized (select * from ops.active_rules())
    select jsonb_build_object('left_out', (select count(*) from active a where not a.given), 'rules', coalesce(jsonb_agg(jsonb_build_object(
        'rule_id', r.rule_id, 'row_version', r.row_version, 'kind', r.kind, 'concerns_health_of', r.people[1], 'words', r.words, 'scope', ops.scope_json(r.scope),
        'how_run', r.how_run, 'output', r.output, 'status', r.status, 'implemented', r.implemented, 'claim_evidence', r.claim_evidence, 'dated_on', r.dated_on,
        'activated_at', r.activated_at, 'activated_by', access.member_name(r.activated_by), 'retired_on', r.retired_on, 'given_to_assistants', coalesce(r.given, false),
        'may_change', r.may and r.status <> 'ended', 'may_activate', r.may and r.status in ('proposed', 'paused') and r.implemented,
        'monitor', case when r.kind = 'monitor' then jsonb_build_object('items', ops.items_json(r.monitor), 'limits', (
          select coalesce(jsonb_agg(jsonb_build_object('key', l.key, 'item', l.item, 'side', l.side, 'limit', ops.term_json(l.at, l.unit),
            'close_band', case when l.band is not null then ops.term_json(l.band, l.unit) end) order by l.n), '[]') from ops.limits_of(r.monitor) l)) end,
        'revisions', (select coalesce(jsonb_agg(jsonb_build_object('row_version', h.version_no, 'recorded_at', h.recorded_at, 'words', h.fields ->> 'rule_text',
            'status', case when h.fields ->> 'retired_on' is null then h.fields ->> 'status' else 'ended' end, 'reason', left(h.notes, 500)) order by h.version_no desc), '[]')
          from (select * from ops.version_history v where v.record_kind = case when r.local then 'local_rule' else 'rule' end and v.record_id = r.rule_id
                order by v.version_no desc limit 20) h)) order by r.rank, r.made_at desc, r.rule_id), '[]'))
    from (select e.*, a.given, ops.may_rule(e.people) as may, array_position('{proposed,active,paused,ended}', e.status) as rank
          from ops.every_rule() e left join active a on a.rule_id = e.rule_id order by rank, e.made_at desc, e.rule_id limit 500) r));
end $$;

create function api.get_monitor(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare r record;
begin
  perform access.require_route('rest:getMonitor');
  select * into r from ops.every_rule() e where e.rule_id = (p ->> 'id')::uuid and e.kind = 'monitor';
  if not found then return '{"outcome": "not_found"}'; end if;
  return ops.frame(ops.clock_now(), (
    with shown as materialized (       -- the results that the editions of this person stored
      select m.*, b.local_date from report.monitor_result m join report.brief b on b.brief_id = m.brief_id where m.rule_id = r.rule_id and b.canonical
    ), term as (
      select 'limit' as term, 1 as part, l.n, l.key, l.item, l.side, ops.term_json(l.at, l.unit) as t from ops.limits_of(r.monitor) l
      union all select 'close_band', 2, l.n, l.key, l.item, l.side, ops.term_json(l.band, l.unit) from ops.limits_of(r.monitor) l
      union all
      select f.term, 3, f.n, null, null, null, jsonb_build_object('value', f.t -> 'value', 'unit', f.t -> 'unit', 'source', f.t -> 'source_address', 'checked_on', f.t -> 'on', 'verified', f.t -> 'verified')
      from (select 'reference_figure' as term, 1000::bigint as n, (select s.reference_figure from shown s where s.reference_figure is not null order by s.local_date desc limit 1) as t
            union all select 'valuation', 1001, (select s.published_valuation from shown s where s.published_valuation is not null order by s.local_date desc limit 1)) f where f.t is not null
    )
    select jsonb_build_object('monitor_id', r.rule_id, 'row_version', r.row_version, 'name', r.monitor -> 'name', 'type', r.monitor -> 'type', 'status', r.status,
      'may_change', ops.may_rule(r.people) and r.status <> 'ended', 'items', ops.items_json(r.monitor),
      'terms', (select coalesce(jsonb_agg(jsonb_build_object('term', x.term, 'limit', x.key, 'item', x.item, 'side', x.side) || x.t order by x.n, x.part), '[]') from term x),
      'series', (select coalesce(jsonb_agg(jsonb_build_object('date', s.local_date, 'rule_version', s.rule_version, 'item', i.x -> 'item', 'unit', i.x -> 'unit', 'value', i.x -> 'value',
          'value_verified', i.x -> 'value_verified', 'missing_reason', i.x -> 'missing_reason', 'market_closed', i.x -> 'market_closed', 'change', i.x -> 'change',
          'limits', (select coalesce(jsonb_agg(l.x - 'item' order by l.n), '[]') from jsonb_array_elements(s.limits) with ordinality l (x, n) where l.x -> 'item' = i.x -> 'item'))
          order by s.local_date desc, i.n), '[]')
        from (select * from shown x order by x.local_date desc limit 60) s, jsonb_array_elements(s.items) with ordinality i (x, n)))));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Saving and deciding
------------------------------------------------------------------------------------------------------------------------

-- One change of the rules at a time, and none while an edition is stored (publish_brief holds the same lock shared).
create function ops.lock_rules() returns void
language sql set search_path = pg_catalog, ops, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended(jsonb_build_array('rules', access.ctx_tenant())::text, 0))
$$;
-- The stored form of a scope. Null: the source is not one that the caller can read.
create function ops.scope_text(s jsonb) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select case s ->> 'kind' when 'everything' then 'everything' when 'service' then 'service:' || (s ->> 'service')
    when 'source' then (select 'source:' || c.connection_id from source.connection c where c.connection_id = (s ->> 'source')::uuid) end
$$;
create function ops.rules_full(p_people uuid[], p_monitor boolean) returns boolean
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select count(*) >= 50 from ops.active_rules() a where a.people = p_people and a.is_monitor = p_monitor
$$;

-- A new rule in the words of the person. It answers done with the result and the person whose health it concerns.
create function ops.new_rule(p_what text, p_scope jsonb, p_person uuid, p_activate boolean) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_id     uuid := gen_random_uuid();
  v_people uuid[] := array_remove(array[p_person], null);
  v_scope  text := ops.scope_text(p_scope);
  v_now    timestamptz := ops.clock_now();
  v_status text := case when p_activate then 'active' else 'proposed' end;
  v_by     uuid := case when p_activate then access.ctx_actor() end;
  v_at     timestamptz := case when p_activate then v_now end;
begin
  if access.ctx_kind() <> 'user' or not access.ctx_allows('ops.write') then return '{"outcome": "denied"}'; end if;      -- it may not even write an audit row
  if not access.ctx_allows('life.write') or (p_activate or p_person is not null) and not ops.may_rule(v_people) then
    return ops.not_changeable('create_rule', 'rule');
  end if;
  if v_scope is null then return '{"outcome": "not_found"}'; end if;
  perform ops.lock_rules();
  if p_activate and ops.rules_full(v_people, false) then return ops.issue('["activate"]', 'issue.too_many_rules'); end if;
  if p_person is null then
    insert into ops.rules (tenant_id, rule_id, kind, rule_text, scope, status, account_id, dated_on, activated_by, activated_at)
    values (access.ctx_tenant(), v_id, 'rule', p_what, v_scope, v_status, access.ctx_actor(), (v_now at time zone access.ctx_zone())::date, v_by, v_at);
  else
    insert into ops.local_rules (tenant_id, local_rule_id, subject_id, rule_text, scope, status, account_id, added_at, activated_by, activated_at)
    values (access.ctx_tenant(), v_id, p_person, p_what, v_scope, v_status, access.ctx_actor(), v_now, v_by, v_at);
  end if;
  perform ops.audit('create_rule', 'rule', v_id, 'committed', null, p_person);
  return jsonb_build_object('outcome', 'done', 'result', jsonb_build_object('rule_id', v_id, 'row_version', 1, 'status', v_status), 'health', p_person);
end $$;

-- Writes the next version and keeps the one before unchanged. What p_new leaves out stays.
create function ops.write_rule(p_operation text, p_rule uuid, p_local boolean, p_person uuid, p_reason text, p_new jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_apart constant text[] := '{tenant_id,row_xid,health_subject_id,health_also}';
  v_version integer;
  v_status  text;
begin
  if p_local then
    insert into ops.version_history (tenant_id, record_kind, record_id, version_no, fields, notes, actor, actor_kind, health_subject_id)
    select l.tenant_id, 'local_rule', l.local_rule_id, l.row_version, to_jsonb(l) - c_apart, p_reason, access.ctx_actor(), access.ctx_kind(), l.subject_id
    from ops.local_rules l where l.local_rule_id = p_rule;
    update ops.local_rules l set row_version = l.row_version + 1, rule_text = coalesce(p_new ->> 'words', l.rule_text), scope = coalesce(p_new ->> 'scope', l.scope),
      status = coalesce(p_new ->> 'status', l.status), retired_on = (p_new ->> 'retired_on')::date, activated_by = coalesce((p_new ->> 'activated_by')::uuid, l.activated_by),
      activated_at = coalesce((p_new ->> 'activated_at')::timestamptz, l.activated_at)
    where l.local_rule_id = p_rule returning l.row_version, case when l.retired_on is null then l.status else 'ended' end into strict v_version, v_status;
  else
    insert into ops.version_history (tenant_id, record_kind, record_id, version_no, fields, notes, actor, actor_kind, health_subject_id, health_also)
    select r.tenant_id, 'rule', r.rule_id, r.row_version, to_jsonb(r) - c_apart, p_reason, access.ctx_actor(), access.ctx_kind(), r.health_subject_id, r.health_also
    from ops.rules r where r.rule_id = p_rule;
    update ops.rules r set row_version = r.row_version + 1, rule_text = coalesce(p_new ->> 'words', r.rule_text), scope = coalesce(p_new ->> 'scope', r.scope),
      monitor = coalesce(nullif(p_new -> 'monitor', 'null'), r.monitor), status = coalesce(p_new ->> 'status', r.status), retired_on = (p_new ->> 'retired_on')::date,
      activated_by = coalesce((p_new ->> 'activated_by')::uuid, r.activated_by), activated_at = coalesce((p_new ->> 'activated_at')::timestamptz, r.activated_at)
    where r.rule_id = p_rule returning r.row_version, case when r.retired_on is null then r.status else 'ended' end into strict v_version, v_status;
  end if;
  perform ops.audit(p_operation, 'rule', p_rule, 'committed', null, p_person);
  return jsonb_build_object('outcome', 'done', 'result', jsonb_build_object('rule_id', p_rule, 'row_version', v_version, 'status', v_status), 'health', p_person);
end $$;

-- The limits after a change. Each new one gets a key that no earlier limit of this monitor had. It answers with the limits, or
-- with every mistake and its place.
create function ops.changed_limits(m jsonb, p_changes jsonb, p_version integer, p_today date) returns jsonb
language plpgsql immutable set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_limits jsonb := m -> 'limits';
  v_issues jsonb := '[]';
  c        record;
  l        jsonb;
  v_at     integer;
  v_unit   text;
  v_part   text;
  v_term   jsonb;
begin
  for c in select e.x, (e.n - 1)::integer as n, jsonb_build_array('limits', e.n - 1) as path from jsonb_array_elements(p_changes) with ordinality e (x, n) order by e.n loop
    if c.x ? 'key' then
      select o.x, (o.n - 1)::integer into l, v_at from jsonb_array_elements(v_limits) with ordinality o (x, n) where o.x -> 'key' = c.x -> 'key';
      if not found then v_issues := v_issues || jsonb_build_object('path', c.path || '["key"]', 'reason', 'issue.not_allowed'); continue; end if;
      if c.x ? 'removed' then v_limits := v_limits - v_at; continue; end if;
    else
      v_at := jsonb_array_length(v_limits);
      if v_at >= 20 then v_issues := v_issues || jsonb_build_object('path', c.path, 'reason', 'issue.out_of_range'); continue; end if;
      l := jsonb_build_object('key', format('L%s.%s', p_version, c.n + 1));
    end if;
    l := l || (c.x - 'key');
    select i.x ->> 'unit' into v_unit from jsonb_array_elements(m -> 'items') i (x) where i.x -> 'key' = l -> 'item';
    if not found then v_issues := v_issues || jsonb_build_object('path', c.path || '["item"]', 'reason', 'issue.not_a_monitor'); continue; end if;
    foreach v_part in array '{limit,close_band}'::text[] loop
      v_term := nullif(l -> v_part, 'null');
      if v_term is null then l := jsonb_set(l, array[v_part], 'null'); continue; end if;
      if (c.x ? v_part or c.x ? 'item') and v_term ->> 'unit' <> v_unit then
        v_issues := v_issues || jsonb_build_object('path', c.path || case when c.x ? v_part then jsonb_build_array(v_part, 'unit') else '["item"]' end, 'reason', 'issue.unit_differs');
      end if;
      if c.x ? v_part and v_part = 'close_band' and (v_term ->> 'value')::numeric <= 0 then
        v_issues := v_issues || jsonb_build_object('path', c.path || '["close_band", "value"]', 'reason', 'issue.zero_band');
      end if;
      if c.x ? v_part and (v_term ->> 'checked_on')::date > p_today then
        v_issues := v_issues || jsonb_build_object('path', c.path || jsonb_build_array(v_part, 'checked_on'), 'reason', 'issue.day_ahead');
      end if;
      l := jsonb_set(l, array[v_part], jsonb_build_object('value', v_term -> 'value', 'unit', v_term -> 'unit', 'source', v_term -> 'source', 'checked_on', v_term -> 'checked_on'));
    end loop;
    v_limits := case when v_at = jsonb_array_length(v_limits) then v_limits || jsonb_build_array(l) else jsonb_set(v_limits, array[v_at::text], l) end;
  end loop;
  return case when v_issues = '[]' then jsonb_build_object('limits', v_limits) else jsonb_build_object('outcome', 'invalid', 'issues', jsonb_path_query_array(v_issues, '$[0 to 19]')) end;
end $$;

-- Other words, another scope, or other limits. The status stays, so the change of an active rule applies from here on, and it
-- carries the name of who changed it.
create function ops.change_rule(p_rule uuid, p_expected integer, p_change jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  r       record;
  v_scope text;
  v       jsonb;
begin
  perform ops.lock_rules();
  select * into r from ops.every_rule() e where e.rule_id = p_rule;
  if not found then return '{"outcome": "not_found"}'; end if;
  if not ops.may_rule(r.people) then return ops.not_changeable('change_rule', 'rule'); end if;
  if r.row_version <> p_expected then return ops.stale(r.row_version, jsonb_build_object('words', r.words, 'status', r.status)); end if;
  if r.status = 'ended' then return ops.issue('["expected_version"]', 'issue.rule_ended'); end if;
  if p_change ? 'scope' then
    v_scope := ops.scope_text(p_change -> 'scope');
    if v_scope is null then return '{"outcome": "not_found"}'; end if;
  end if;
  if p_change ? 'limits' then
    if r.kind <> 'monitor' then return ops.issue('["limits"]', 'issue.not_a_monitor'); end if;
    v := ops.changed_limits(r.monitor, p_change -> 'limits', r.row_version + 1, (ops.clock_now() at time zone access.ctx_zone())::date);
    if v ? 'issues' then return v; end if;
  end if;
  return ops.write_rule('change_rule', p_rule, r.local, r.people[1], p_change ->> 'reason', jsonb_build_object('words', p_change -> 'what', 'scope', v_scope,
    'monitor', case when v is not null then r.monitor || v end, 'activated_by', case when r.status = 'active' then access.ctx_actor() end));
end $$;

-- activate, reject, pause or retire. A rule that is so already stays as it is.
create function ops.decide_rule(p_rule uuid, p_expected integer, p_decision text, p_reason text) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  r     record;
  v_to  text := case p_decision when 'activate' then 'active' when 'pause' then 'paused' else 'ended' end;
  v_now timestamptz := ops.clock_now();
begin
  perform ops.lock_rules();
  select * into r from ops.every_rule() e where e.rule_id = p_rule;
  if not found then return '{"outcome": "not_found"}'; end if;
  if not ops.may_rule(r.people) then return ops.not_changeable('decide_rule', 'rule'); end if;
  if r.row_version <> p_expected then return ops.stale(r.row_version, jsonb_build_object('words', r.words, 'status', r.status)); end if;
  if r.status = 'ended' then return ops.issue('["decision"]', 'issue.rule_ended'); end if;
  if p_decision = 'reject' and r.status <> 'proposed' then return ops.issue('["decision"]', 'issue.not_proposed'); end if;
  if r.status = v_to then
    return jsonb_build_object('outcome', 'done', 'result', jsonb_build_object('rule_id', p_rule, 'row_version', r.row_version, 'status', r.status), 'health', r.people[1]);
  end if;
  if p_decision = 'activate' then
    if not r.implemented then return '{"outcome": "capability_blocked"}'; end if;
    if ops.rules_full(r.people, r.kind = 'monitor') then return ops.issue('["decision"]', 'issue.too_many_rules'); end if;
  end if;
  return ops.write_rule('decide_rule', p_rule, r.local, r.people[1], p_reason, case v_to
    when 'active' then jsonb_build_object('status', 'active', 'activated_by', access.ctx_actor(), 'activated_at', v_now)
    when 'paused' then '{"status": "paused"}' else jsonb_build_object('status', 'paused', 'retired_on', (v_now at time zone access.ctx_zone())::date) end);
end $$;

-- Hands on the answer of such a function, with a receipt when something was done.
create function ops.keep_rule(p_operation text, p jsonb, v jsonb) returns jsonb
language sql set search_path = pg_catalog, ops, pg_temp as $$
  select case when v ->> 'outcome' = 'done' then ops.keep_receipt(p_operation, p, gen_random_uuid(), 'committed', v -> 'result', (v ->> 'health')::uuid) else v end
$$;
create function api.create_rule(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare v jsonb;
begin
  perform access.require_route('rest:createRule');
  v := ops.earlier_receipt('create_rule', p);
  if v ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v is not null then return v; end if;
  return ops.keep_rule('create_rule', p, ops.new_rule(p ->> 'what', p -> 'scope', (p ->> 'concerns_health_of')::uuid, coalesce((p ->> 'activate')::boolean, false)));
end $$;
create function api.change_rule(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare v jsonb;
begin
  perform access.require_route('rest:changeRule');
  v := ops.earlier_receipt('change_rule', p);
  if v ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v is not null then return v; end if;
  return ops.keep_rule('change_rule', p, ops.change_rule((p ->> 'id')::uuid, (p ->> 'expected_version')::integer, p));
end $$;
create function api.decide_rule(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare v jsonb;
begin
  perform access.require_route('rest:decideRule');
  v := ops.earlier_receipt('decide_rule', p);
  if v ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v is not null then return v; end if;
  return ops.keep_rule('decide_rule', p, ops.decide_rule((p ->> 'id')::uuid, (p ->> 'expected_version')::integer, p ->> 'decision', p ->> 'reason'));
end $$;

grant execute on function ops.every_rule(), ops.active_rules(), ops.may_rule(uuid[]), ops.scope_json(text), ops.term_json(jsonb, text), ops.limits_of(jsonb), ops.items_json(jsonb),
  ops.context_rules(), ops.lock_rules(), ops.scope_text(jsonb), ops.rules_full(uuid[], boolean), ops.new_rule(text, jsonb, uuid, boolean),
  ops.write_rule(text, uuid, boolean, uuid, text, jsonb), ops.changed_limits(jsonb, jsonb, integer, date), ops.change_rule(uuid, integer, jsonb), ops.decide_rule(uuid, integer, text, text),
  ops.keep_rule(text, jsonb, jsonb), api.list_rules(jsonb), api.get_monitor(jsonb), api.create_rule(jsonb), api.change_rule(jsonb), api.decide_rule(jsonb) to aidar_app;

-- Every client gets the rules with its context. They are not part of policy_digest, which says what may be read and written.
do $$
declare
  v_text text := pg_get_functiondef('api.get_context(jsonb)'::regprocedure);
  c_was constant text := '''destinations'', v_places)';
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'api.get_context has another text than expected'; end if;
  execute replace(v_text, c_was, c_was || ' || ops.context_rules()');
end $$;
