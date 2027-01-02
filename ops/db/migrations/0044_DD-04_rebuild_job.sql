-- Step DD-04: the job that builds the projections of a workspace again (Data Design 07, Generations of a projection, rules
-- 4 to 6; N255).
-- 1. Each workspace has one. It acts for the owner with the rights that the owner has when it runs.
-- 2. A projection is built at once when none is shown for the present epoch, and otherwise when something was written since
--    and what is shown is more than twelve hours old.
-- 3. No generation is opened beside five others that nobody removed yet, and none is shown an hour after its start.

create function ops.rebuild_scope() returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select '{"purposes": ["life.read", "source.read", "report.read", "report.write", "ops.read", "ops.write"], "subjects": "present"}'::jsonb
$$;
grant execute on function ops.rebuild_scope() to aidar_ctx, aidar_app;

-- The workspace is made before anybody has a context in it, so the job comes from aidar_ctx. A person cannot make one,
-- because access.ctx_covers reads a list of persons and refuses the word.
grant insert (recurring) on ops.job to aidar_ctx;
create policy ctx_rebuild on ops.job for insert to aidar_ctx
  with check (kind = 'rebuild' and recurring and object_id = tenant_id and scope = ops.rebuild_scope() and state = 'queued');

grant create on schema ops, access to aidar_ctx;
set local role aidar_ctx;
create function ops.add_rebuild() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  insert into ops.job (tenant_id, kind, object_id, recurring, account_id, scope, due_at, grant_epoch)
  values (new.tenant_id, 'rebuild', new.tenant_id, true, new.owner_account_id, ops.rebuild_scope(), ops.clock_now(), new.grant_epoch);
  return null;
end $$;
grant execute on function ops.add_rebuild() to aidar_ddl;
insert into ops.job (tenant_id, kind, object_id, recurring, account_id, scope, due_at, grant_epoch)
select t.tenant_id, 'rebuild', t.tenant_id, true, t.owner_account_id, ops.rebuild_scope(), ops.clock_now(), t.grant_epoch
from access.tenant t where t.state = 'active';

do $$
declare
  v_text text := pg_get_functiondef('ops.claim_jobs'::regproc);
  v_new  text;
begin
  -- A claim writes its epoch on the job. Another one since then makes the rebuild due, whatever its time.
  v_new := replace(v_text, 'd.state = ''queued'' and d.due_at <= v_now',
    'd.state = ''queued'' and (d.due_at <= v_now or d.kind = ''rebuild'' and d.grant_epoch <> t.grant_epoch)');
  v_new := replace(v_new, 'q.state = ''queued'' and q.due_at <= v_now or q.state = ''leased'' and q.lease_expires_at <= v_now' || chr(10),
    $q$(q.state = 'queued' and (q.due_at <= v_now or q.kind = 'rebuild' and q.grant_epoch <> due.grant_epoch)
        or q.state = 'leased' and q.lease_expires_at <= v_now)
      and (q.kind <> 'rebuild' or due.nth <= 2)        -- so that they never take the run of the folders
$q$);
  v_new := replace(v_new, 'd.due_at, d.job_id) as place,', $q$d.due_at, d.job_id) as place,
        row_number() over (partition by d.kind order by d.due_at, d.job_id) as nth,$q$);
  if v_new not like '%as nth%d.grant_epoch <> t.grant_epoch%q.grant_epoch <> due.grant_epoch%due.nth <= 2%' then
    raise exception 'ops.claim_jobs: a text is not in its place';
  end if;
  execute v_new;

  v_text := pg_get_functiondef('access.resolve_credential'::regproc);
  v_new := replace(v_text, '      ''subjects'', (select coalesce(jsonb_object_agg(k.key,',
    $q$      'subjects', case when s.scope ->> 'subjects' = 'present'
        then jsonb_build_object('health.read', to_jsonb(v_read), 'health.write', to_jsonb(v_write)) else (select coalesce(jsonb_object_agg(k.key,$q$);
  v_new := replace(v_new, 'from jsonb_each(s.scope -> ''subjects'') k),', 'from jsonb_each(s.scope -> ''subjects'') k) end,');
  if v_new not like '%''present''%jsonb_each(s.scope -> ''subjects'') k) end,%' then
    raise exception 'access.resolve_credential: a text is not in its place';
  end if;
  execute v_new;
end $$;
set local role aidar_ddl;
revoke create on schema ops, access from aidar_ctx;
create trigger add_rebuild after insert on access.tenant for each row execute function ops.add_rebuild();

create function report.kinds() returns text[]
language sql immutable set search_path = pg_catalog, report, pg_temp as $$ select '{event_index}'::text[] $$;

-- A number counts by its part about nobody, which every builder of the workspace sees.
create function report.at_limit(p_kind text) returns boolean
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select count(*) >= 5 from report.generation g where g.kind = p_kind and g.health_subject_id is null and g.health_also is null and g.state <> 'live'
$$;

do $$
declare
  v_text text := pg_get_functiondef('report.open_generation'::regproc);
  v_new  text := replace(v_text, '  -- The history stays when the generations are gone,', $q$  if report.at_limit(p_kind) then
    raise exception 'five generations of % wait for the daily run', p_kind using errcode = '54000';
  end if;
  -- The history stays when the generations are gone,$q$);
begin
  if v_new = v_text then raise exception 'report.open_generation: a text is not in its place'; end if;
  execute v_new;
  v_text := pg_get_functiondef('report.switch_generation'::regproc);
  v_new := replace(v_text, 'is distinct from (v_clock.change_seq, v_clock.grant_epoch)) then',
    $q$is distinct from (v_clock.change_seq, v_clock.grant_epoch))
     or exists (select 1 from report.generation g where g.kind = p_kind and g.generation = p_generation and g.state = 'building'
                and g.started_at < ops.clock_now() - interval '1 hour') then$q$);
  if v_new = v_text then raise exception 'report.switch_generation: a text is not in its place'; end if;
  execute v_new;
end $$;

-- Since when this projection should be built again, over the parts that the caller may build. 'infinity' while nothing was
-- written since.
create function report.build_at(p_kind text) returns timestamptz
language sql stable set search_path = pg_catalog, report, pg_temp as $$
  select case when bool_or(g.generation_id is null) then '-infinity'
              when bool_or(g.built_from <> c.change_seq) then min(g.started_at) + interval '12 hours' else 'infinity' end
  from (select null::uuid as subject
        union all select unnest(access.ctx_subjects('health.read')) intersect select unnest(access.ctx_subjects('health.write'))) s
  cross join (select x.change_seq from ops.tenant_clock x where x.tenant_id = access.ctx_tenant()) c
  left join report.generation g on g.kind = p_kind and g.state = 'live' and g.grant_epoch = access.ctx_epoch()
    and g.health_subject_id is not distinct from s.subject
$$;
grant execute on function report.kinds(), report.at_limit(text), report.build_at(text) to aidar_app;

-- One run of the job. At the limit of generations it stops before it has touched the lease: the handler then calls the
-- daily run once and asks again with last. Each answer but that one gives the job back to the queue.
create function api.rebuild(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_kind   text;
  v_built  text[] := '{}';
  v_result jsonb;
  v_next   timestamptz;
begin
  perform access.require_route('job:rebuild');
  perform ops.hold_lease();
  foreach v_kind in array report.kinds() loop
    continue when report.build_at(v_kind) > ops.clock_now();
    if report.at_limit(v_kind) then
      if coalesce((p ->> 'last')::boolean, false) then
        insert into ops.exception (tenant_id, kind, object_kind, object_id, reason, next_action, owner_account_id)
        values (access.ctx_tenant(), 'job_failed', 'job', access.ctx_principal(), 'rebuild', 'review_job', access.ctx_account())
        on conflict do nothing;
        perform ops.release_lease(null, 'GENERATION_LIMIT');
      end if;
      return jsonb_build_object('outcome', 'limit', 'kind', v_kind);
    end if;
    v_result := report.rebuild(v_kind);
    if v_result ->> 'outcome' <> 'switched' then
      perform ops.release_lease(null, 'PROJECTION_REFUSED');
      return jsonb_build_object('outcome', 'refused', 'kind', v_kind, 'reason', v_result ->> 'reason');
    end if;
    v_built := v_built || v_kind;
  end loop;
  -- A build holds the clock of the workspace until the end, so nothing was written since, and every note is settled by it.
  if v_built <> '{}' and not exists (select 1 from unnest(report.kinds()) k where report.build_at(k) < 'infinity') then
    update ops.outbox o set state = 'done' where o.kind = 'invalidate' and o.state = 'pending';
  end if;
  select greatest(min(g.started_at) + interval '12 hours', ops.clock_now() + interval '50 minutes') into v_next
  from report.generation g where g.state = 'live' and g.kind = any (report.kinds()) and g.health_subject_id is null;
  perform ops.release_lease(v_next, null);
  return jsonb_build_object('outcome', 'done', 'built', to_jsonb(v_built));
end $$;
revoke execute on function api.rebuild(jsonb) from public;
grant execute on function api.rebuild(jsonb) to aidar_app;
