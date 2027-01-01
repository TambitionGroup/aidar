-- PA-01: a person has one Inbox folder read now (API contract 05B, POST /inbox/{id}/check; TA 16, JOB-06). The Worker reads it
-- inside the request, as the sweep of the schedule does, with the lease of the same job. So the two never read it at once.
set local role aidar_ddl;

grant create on schema ops to aidar_ctx;     -- only until the function is there
set local role aidar_ctx;

/* The lease of the sweep of one folder for the owner of its source, for five minutes. busy: a sweep has it now. Null: no sweep belongs to it. */
create function ops.lease_sweep(p_binding uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_now    constant timestamptz := ops.clock_now();
  c_secret constant bytea := ext.gen_random_bytes(32);
  v_job    uuid;
  v_busy   boolean;
begin
  if access.ctx_kind() is distinct from 'user' then raise exception 'no request context' using errcode = 'AD001'; end if;
  select j.job_id, j.state = 'leased' and j.lease_expires_at > c_now into v_job, v_busy
  from ops.job j join source.drive_binding b on b.tenant_id = j.tenant_id and b.drive_binding_id = j.object_id
  join source.connection c on c.tenant_id = b.tenant_id and c.connection_id = b.connection_id and c.owner_account_id = access.ctx_account()
  where j.tenant_id = access.ctx_tenant() and j.kind = 'drive_sweep' and j.recurring and j.object_id = p_binding and j.state in ('queued', 'leased') for update of j;
  if not found then return null; end if;
  if v_busy then return '{"busy": true}'; end if;
  update ops.job j set state = 'leased', attempt = j.attempt + 1, lease_generation = j.lease_generation + 1, lease_verifier = sha256(c_secret),
    lease_expires_at = c_now + interval '5 minutes', grant_epoch = (select t.grant_epoch from access.tenant t where t.tenant_id = j.tenant_id)
  where j.tenant_id = access.ctx_tenant() and j.job_id = v_job;
  return jsonb_build_object('job_id', v_job, 'kind', 'drive_sweep', 'lease_secret', encode(c_secret, 'hex'));
end $$;
revoke all on function ops.lease_sweep(uuid) from public;
grant execute on function ops.lease_sweep(uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema ops from aidar_ctx;

/* The Inbox folder of the caller, or the outcome that ends the request. */
create function source.folder_to_check(p_id text, out binding uuid, out person uuid, out refused jsonb)
language plpgsql stable set search_path = pg_catalog, source, pg_temp as $$
declare f record;
begin
  select b.drive_binding_id, x.health_subject_id, c.state = 'active' and (b.state = 'active' or b.stopped_by in ('root_gone', 'excluded', 'incomplete_ancestry')) as open into f
  from source.folder_binding x join source.drive_binding b on b.drive_binding_id = x.drive_binding_id join source.connection c on c.connection_id = x.connection_id
  where x.folder_binding_id::text = p_id and x.state = 'active' and b.state <> 'removed' and c.state <> 'removed' and c.owner_account_id = access.ctx_account();
  if not found then refused := '{"outcome": "not_found"}';
  elsif f.health_subject_id <> all (access.ctx_subjects('health.write')) then refused := '{"outcome": "denied"}';
  elsif f.open is not true then refused := ops.issue('["id"]', 'issue.folder_not_ready'); end if;
  binding := f.drive_binding_id;
  person := f.health_subject_id;
end $$;

create function source.entered_since(p_folder text, p_since timestamptz) returns bigint
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select count(*) from source.intake i where i.folder_binding_id::text = p_folder and i.recorded_at >= p_since
$$;

/* p: request_key, fingerprint, id. The outcome lease gives the Worker the job, and since when to count. */
create function api.start_check(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'check_inbox';
  v_earlier jsonb;
  v_job     jsonb;
  f record;
begin
  perform access.require_route('rest:checkInbox');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  f := source.folder_to_check(p ->> 'id');
  if f.refused is not null then return f.refused; end if;
  v_job := ops.lease_sweep(f.binding);
  if v_job is null then return ops.issue('["id"]', 'issue.folder_not_ready'); end if;
  if v_job ? 'busy' then
    return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('folder_binding_id', p ->> 'id', 'outcome', 'running', 'new_files', 0), f.person);
  end if;
  return jsonb_build_object('outcome', 'lease', 'job', v_job, 'since', ops.clock_now(), 'known', source.entered_since(p ->> 'id', ops.clock_now()));
end $$;

/*
 * p: request_key, fingerprint, id, since and known as they were told, and how the reading ended: complete when every page was
 * stored, failed, or open when its rest follows with the next sweep.
 */
create function api.finish_check(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'check_inbox';
  c_receipt constant uuid := gen_random_uuid();
  v_earlier jsonb;
  v_outcome text;
  f record;
begin
  perform access.require_route('rest:checkInbox');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  f := source.folder_to_check(p ->> 'id');
  if f.refused ->> 'outcome' <> 'invalid' then return f.refused; end if;     -- a folder that this reading stopped still has its answer
  select case p ->> 'ended' when 'complete' then k.last_outcome when 'failed' then 'failed' end into v_outcome from source.scan_checkpoint k where k.drive_binding_id = f.binding;
  perform ops.audit(c_operation, 'folder_binding', (p ->> 'id')::uuid, 'committed', null, f.person);
  return ops.keep_receipt(c_operation, p, c_receipt, 'committed', jsonb_build_object('folder_binding_id', p ->> 'id', 'outcome', coalesce(v_outcome, 'partial'),
    'new_files', greatest(source.entered_since(p ->> 'id', (p ->> 'since')::timestamptz) - (p ->> 'known')::bigint, 0)), f.person);
end $$;

revoke all on function source.folder_to_check(text), source.entered_since(text, timestamptz), api.start_check(jsonb), api.finish_check(jsonb) from public;
grant execute on function source.folder_to_check(text), source.entered_since(text, timestamptz), api.start_check(jsonb), api.finish_check(jsonb) to aidar_app;
