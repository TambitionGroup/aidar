-- Step PA-04: what changed since the last visit, and the log of today on Home (BRD HOME-03, HOME-06; API 05B, GET /home).
-- 1. The last visit is one marker for each account and kind of device in ops.config. PATCH /settings moves it to the instant of
--    the Home that the screen showed, and never back. GET /home never moves it.
-- 2. The same call keeps the counts of Home when they differ from the ones kept before. The Daily Log shows them.
-- 3. Neither is news for another device, so no audit row is written and the clock of the workspace stands still.

create function life.home_counts(p_at timestamptz, p_zone text, p_sources jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with work as materialized (select * from life.work_list(p_at, p_zone))
  select jsonb_object_agg(t.bucket, source.count_of(t.n, t.bucket, p_sources)) from (
    select b.bucket, case b.bucket when 'needs_attention' then count(*) filter (where w.attention)
                                   else count(*) filter (where b.bucket = any (w.buckets)) end
      + case when b.bucket in ('needs_attention', 'processing_failures') then coalesce(jsonb_array_length(ops.unfiled_urgent()), 0) else 0 end as n
    from unnest('{needs_attention,overdue,due_today,waiting_on_others,approval_needed,active_reminders,agenda_today,pending_writeback,processing_failures}'::text[]) b (bucket)
    left join work w on true group by b.bucket) t
$$;
grant execute on function life.home_counts(timestamptz, text, jsonb) to aidar_app;

-- The marker of one kind of device. Without a kind the latest of all.
create function report.last_visit(p_device text) returns timestamptz
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select max((c.value #>> '{}')::timestamptz) from ops.config c
  where c.key = 'home.last_visit' and c.account_id = access.ctx_actor() and (p_device is null or c.device_class = p_device)
$$;
grant execute on function report.last_visit(text) to aidar_app;

-- What this person changed in Aidar is no news for them. What a client of theirs recorded is.
create function report.changes_since(p_device text, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, report, pg_temp as $$
declare
  v_last  timestamptz := report.last_visit(p_device);
  v_total bigint;
  v_rows  uuid[];
begin
  -- business_date has the index. It is the local day of the recording, so it is at most one day away from the day in UTC.
  select count(*), (array_agg(l.log_id order by l.recorded_at desc, l.log_id desc))[1:20] into v_total, v_rows
  from report.daily_log l where l.business_date >= (v_last at time zone 'UTC')::date - 1 and l.recorded_at > v_last and l.recorded_at <= p_at
    and not (l.provenance = 'user' and l.actor = access.ctx_actor()) and report.is_shown(l) and report.withdrawal(l) is null;
  return jsonb_build_object('last_visit_at', v_last, 'since_last_visit', jsonb_build_object('total', v_total, 'rows', (
    select coalesce(jsonb_agg(jsonb_build_object('id', e -> 'id', 'observed_at', e -> 'recorded_at', 'change', e -> 'change', 'title', e -> 'title',
      'record_id', e -> 'record_id', 'source_alias', case when e -> 'origin' ->> 'kind' = 'source' then e -> 'origin' ->> 'name' end,
      'next_action', e -> 'next_action') order by n), '[]')
    from jsonb_array_elements(report.describe_entries(v_rows, p_at, p_zone)) with ordinality x (e, n))));
end $$;
grant execute on function report.changes_since(text, timestamptz, text) to aidar_app;

create function report.log_summary(p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select jsonb_build_object('date', d.today,
    'entries', (select count(*) from report.daily_log l where l.business_date = d.today and report.is_shown(l) and report.withdrawal(l) is null),
    'outcomes', (select jsonb_object_agg(g ->> 'outcome', g -> 'total') from jsonb_array_elements(report.outcomes(p_at, p_zone, 0)) g))
  from (select (p_at at time zone p_zone)::date as today) d
$$;
grant execute on function report.log_summary(timestamptz, text) to aidar_app;

create or replace function api.home(p jsonb) returns jsonb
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
    select jsonb_build_object(
        'header', jsonb_build_object('scope_key', 'scope.personal', 'local_date', (v_at at time zone v_zone)::date, 'zone', v_zone),
        'counts', life.home_counts(v_at, v_zone, v_sources),
        'attention_rule', 'distinct_union',
        'next_items', (select coalesce(jsonb_agg(life.describe_item(w.object_kind, w.object_id, w.buckets, w.rank, v_at, v_zone) order by w.rank), '[]')
          from (select *, row_number() over (order by place) as rank from life.work_list(v_at, v_zone) where attention order by place limit 3) w),
        'next_appointment', life.next_appointment(v_at, v_zone, v_sources),
        'changes', report.changes_since(p ->> 'device_class', v_at, v_zone),
        'log_summary', report.log_summary(v_at, v_zone))
      || case when v_urgent is null then '{}'::jsonb else jsonb_build_object('unfiled_urgent', v_urgent) end),
    source.coverage_of(v_sources))
    || jsonb_build_object('snapshot', ops.snapshot_ref(v_at), 'valid_until', life.valid_until(v_at, v_zone, v_sources));
end $$;

create function api.change_settings(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now      timestamptz := ops.clock_now();
  v_device   text := p ->> 'device_class';
  v_seen     timestamptz;
  v_earlier  jsonb;
  v_sources  jsonb;
  v_counts   jsonb;
  v_complete boolean;
  h          report.projection_history;
begin
  perform access.require_route('rest:changeSettings');
  v_earlier := ops.earlier_receipt('change_settings', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  -- The snapshot may be of an older state by now. Only its instant counts.
  if p ->> 'last_seen' ~ '^s1\.\d{1,18}\.\d{1,18}\.\d{16}$' then
    v_seen := timestamptz 'epoch' + split_part(p ->> 'last_seen', '.', 4)::bigint * interval '1 microsecond';
  end if;
  if v_seen is null or v_seen > v_now then return ops.issue('["last_seen"]', 'issue.not_allowed'); end if;

  insert into ops.config as c (tenant_id, account_id, device_class, key, value)
  values (access.ctx_tenant(), access.ctx_actor(), v_device, 'home.last_visit', to_jsonb(v_seen))
  on conflict (tenant_id, key, account_id, device_class, scope_ref, ops.marker_key(health_subject_id, health_also)) do update
    set value = excluded.value, row_version = c.row_version + 1, updated_at = v_now where (c.value #>> '{}')::timestamptz < v_seen;

  v_sources := source.expected_json(v_now, access.ctx_zone());
  v_counts := life.home_counts(v_now, access.ctx_zone(), v_sources);
  v_complete := (source.coverage_of(v_sources) ->> 'complete')::boolean;
  select * into h from report.projection_history x where x.kind = 'home' and x.scope_key = report.home_scope() order by x.built_at desc, x.generation desc limit 1;
  if (h.counts, h.coverage_complete) is distinct from (v_counts, v_complete) then
    insert into report.projection_history (tenant_id, kind, scope_key, generation, built_at, counts, coverage_complete, validation_result)
    values (access.ctx_tenant(), 'home', report.home_scope(), coalesce(h.generation, 0) + 1, v_now, v_counts, v_complete, 'as_shown');
  end if;
  return ops.keep_receipt('change_settings', p, gen_random_uuid(), 'committed',
    jsonb_build_object('device_class', v_device, 'last_visit_at', report.last_visit(v_device)));
end $$;
grant execute on function api.change_settings(jsonb) to aidar_app;
