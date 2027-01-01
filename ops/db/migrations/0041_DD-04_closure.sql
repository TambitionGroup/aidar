-- Step DD-04: a person closes the workspace (Data Design 05, 06 "What a closure does", 13 rule 10, API 05D).
-- 1. The owner asks for it and can cancel it for 14 days. Until then everything works as before.
-- 2. The job gets its right from the request alone, in ops.claim_jobs and in access.resolve_credential. No list, no epoch
--    and no state counts for this kind, and its context reads nothing.
-- 3. access.begin_closure ends every right in one transaction. access.erase_workspace (0040) deletes the rows afterwards.

------------------------------------------------------------------------------------------------------------------------
-- What aidar_ctx needs for it. Each right has a policy of its own.
------------------------------------------------------------------------------------------------------------------------

-- How long the owner can cancel (PAR-41). After a restore an open request waits that long again.
create function access.closure_wait() returns interval
language sql immutable set search_path = pg_catalog, access, pg_temp as $$ select interval '14 days' $$;
-- The account that closes with the workspace, and nothing outside the job of a closure.
create function access.erasing_account() returns uuid
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select t.owner_account_id from access.tenant t where t.tenant_id = access.erasing_tenant()
$$;
-- Whether a request lets its job run now.
create function access.closure_due(p_tenant uuid, p_request uuid, p_now timestamptz) returns boolean
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select exists (select 1 from access.closure_request r where r.tenant_id = p_tenant and r.request_id = p_request
    and (r.state = 'running' or r.state = 'requested' and r.cancel_until <= p_now))
$$;
-- The closure that is open, as the owner sees it (API 05D).
create function access.open_closure(p_tenant uuid) returns jsonb
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select jsonb_build_object('state', r.state, 'requested_at', r.requested_at, 'cancel_until', r.cancel_until,
    'last_day', (r.cancel_until at time zone t.zone)::date, 'may_cancel', r.state = 'requested' and r.cancel_until > ops.clock_now())
  from access.closure_request r join access.tenant t on t.tenant_id = r.tenant_id
  where r.tenant_id = p_tenant and r.state in ('requested', 'running')
$$;
grant execute on function access.closure_wait(), access.erasing_tenant(), access.erasing_account(),
  access.closure_due(uuid, uuid, timestamptz), access.open_closure(uuid) to aidar_ctx;

grant select (tenant_id, request_id, requested_by, requested_at, cancel_until, state, closed_at),
  insert (tenant_id, request_id, requested_by, requested_at, cancel_until), update (state, closed_at) on access.closure_request to aidar_ctx;
create policy ctx_read on access.closure_request for select to aidar_ctx using (true);
create policy ctx_request on access.closure_request for insert to aidar_ctx with check (state = 'requested'
  and tenant_id = (select access.ctx_tenant()) and requested_by = (select access.ctx_actor())
  and (select access.ctx_kind()) = 'user' and (select access.ctx_role()) = 'owner');
create policy ctx_cancel on access.closure_request for update to aidar_ctx
  using (state = 'requested' and tenant_id = (select access.ctx_tenant()) and (select access.ctx_kind()) = 'user' and (select access.ctx_role()) = 'owner')
  with check (state = 'cancelled' and tenant_id = (select access.ctx_tenant()) and (select access.ctx_kind()) = 'user' and (select access.ctx_role()) = 'owner');
create policy ctx_begin on access.closure_request for update to aidar_ctx
  using (state = 'requested' and tenant_id = (select access.erasing_tenant()))
  with check (state = 'running' and tenant_id = (select access.erasing_tenant()));

grant insert (tenant_id, kind, object_id, account_id, scope, due_at, grant_epoch) on ops.job to aidar_ctx;
create policy ctx_closure on ops.job for insert to aidar_ctx with check (kind = 'closure' and object_id is not null
  and tenant_id = (select access.ctx_tenant()) and (select access.ctx_kind()) = 'user' and (select access.ctx_role()) = 'owner');
create unique index job_closure on ops.job (tenant_id) where kind = 'closure' and state in ('queued', 'leased');

grant update (state, closed_at) on access.account to aidar_ctx;
create policy ctx_close on access.account for update to aidar_ctx
  using (account_id = (select access.erasing_account())) with check (account_id = (select access.erasing_account()) and state = 'closed');
grant update (state) on access.tenant to aidar_ctx;
-- aidar_ctx raises the epoch of every workspace, and policies add up. So the state has a guard of its own.
create function access.guard_closing() returns trigger
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
begin
  if current_user = 'aidar_ctx' and (new.state <> 'closed' or new.tenant_id is distinct from access.erasing_tenant()) then
    raise exception 'only the closure of this workspace closes it' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_closing before update of state on access.tenant for each row when (old.state is distinct from new.state)
  execute function access.guard_closing();

grant delete on access.identity, access.session, access.widget_grant, access.client_token to aidar_ctx;
create policy ctx_close on access.identity for delete to aidar_ctx using (account_id = (select access.erasing_account()));
create policy ctx_close on access.session for delete to aidar_ctx
  using (tenant_id = (select access.erasing_tenant()) or account_id = (select access.erasing_account()));
create policy ctx_close on access.widget_grant for delete to aidar_ctx
  using (tenant_id = (select access.erasing_tenant()) or account_id = (select access.erasing_account()));
create policy ctx_close on access.client_token for delete to aidar_ctx using (tenant_id = (select access.erasing_tenant()));

-- A delivery of health data names the phone that sent it, so the row of a phone waits for the deletion. Its verifier goes.
grant update (verifier) on access.device_binding to aidar_ctx;

grant select (tenant_id, connector_id, state), update (state, encrypted_token_ref) on access.connector to aidar_ctx;
create policy ctx_closing on access.connector for select to aidar_ctx using (tenant_id = (select access.erasing_tenant()));
create policy ctx_close on access.connector for update to aidar_ctx using (tenant_id = (select access.erasing_tenant()))
  with check (tenant_id = (select access.erasing_tenant()) and state = 'revoked' and encrypted_token_ref is null);

------------------------------------------------------------------------------------------------------------------------
-- The right of the job
------------------------------------------------------------------------------------------------------------------------

grant create on schema access, ops, api to aidar_ctx;
set local role aidar_ctx;

do $$
declare
  v_text text := pg_get_functiondef('access.resolve_credential'::regproc);
  v_new  text;
begin
  v_new := replace(v_text, E'  if p_kind = \'job\' then\n    select j.tenant_id, j.job_id, j.account_id,', $q$  if p_kind = 'job' and p_route = 'job:closure' then
    -- The job of a closure has its right from its request alone. Nobody reads anything with its context.
    select j.tenant_id, j.job_id, j.lease_expires_at, j.lease_generation, t.grant_epoch into s
    from ops.job j join access.tenant t on t.tenant_id = j.tenant_id
    where j.lease_verifier = p_verifier and j.state = 'leased' and j.lease_expires_at > v_now and j.kind = 'closure'
      and access.closure_due(j.tenant_id, j.object_id, v_now);
    if not found then return null; end if;
    return jsonb_build_object('kind', 'job', 'tenant', s.tenant_id, 'actor', s.job_id, 'principal', s.job_id, 'purposes', '[]'::jsonb,
      'subjects', '{}'::jsonb, 'spaces', '[]'::jsonb, 'epoch', s.grant_epoch, 'expires', s.lease_expires_at, 'lease', s.lease_generation);
  end if;
  if p_kind = 'job' then
    select j.tenant_id, j.job_id, j.account_id,$q$);
  v_new := replace(v_new, 'and t.grant_epoch = j.grant_epoch;', E'and t.grant_epoch = j.grant_epoch\n      and j.kind <> \'closure\';');
  if v_new not like '%p_route = ''job:closure''%and j.kind <> ''closure'';%' then
    raise exception 'access.resolve_credential: a text is not in its place';
  end if;
  execute v_new;

  v_text := pg_get_functiondef('ops.claim_jobs'::regproc);
  v_new := replace(v_text, $q$        and (h.active or not d.recurring)
        and access.job_listed(d.tenant_id, d.account_id, d.object_id, p_allowed)$q$,
    $q$        and case when d.kind = 'closure'
          -- After three lost leases in a row the next try waits a day.
          then access.closure_due(d.tenant_id, d.object_id, v_now) and (d.state = 'queued' or d.attempt < 3 or d.lease_expires_at <= v_now - interval '1 day')
          else (h.active or not d.recurring) and access.job_listed(d.tenant_id, d.account_id, d.object_id, p_allowed) end$q$);
  v_new := replace(v_new, 'not q.recurring and (q.grant_epoch', 'not q.recurring and q.kind <> ''closure'' and (q.grant_epoch');
  if v_new not like '%access.closure_due(%q.kind <> ''closure'' and (q.grant_epoch%' then
    raise exception 'ops.claim_jobs: a text is not in its place';
  end if;
  execute v_new;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The request and its cancellation
------------------------------------------------------------------------------------------------------------------------

create or replace function api.get_session(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
declare v_closure jsonb;
begin
  perform access.require_route('rest:getSession');
  -- Only the owner learns of a closure. For everybody else the field is absent, which is not the same as null.
  if access.ctx_role() = 'owner' then
    v_closure := jsonb_build_object('closure', access.open_closure(access.ctx_tenant()));
  end if;
  return (select access.read_frame(jsonb_build_object(
      'account_id', m.account_id,
      'display_name', (select s.display_alias from access.subject s where s.tenant_id = t.tenant_id and s.kind = 'self'
                         and s.managed_by_account_id = m.account_id),
      'workspace', jsonb_build_object('id', t.tenant_id, 'role', m.role),
      'subjects', access.visible_people(), 'spaces', '[]'::jsonb, 'locale', t.locale, 'zone', t.zone,
      'capabilities', '{}'::jsonb) || coalesce(v_closure, '{}'))
      || jsonb_build_object('valid_until', v_closure -> 'closure' ->> 'cancel_until')
    from access.tenant t join access.membership m on m.tenant_id = t.tenant_id and m.account_id = access.ctx_actor()
    where t.tenant_id = access.ctx_tenant());
end $$;

-- Asking twice is one request. It is stored together with its job.
create function api.request_closure(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_tenant  uuid := access.ctx_tenant();
  v_now     timestamptz := ops.clock_now();
  v_request uuid := gen_random_uuid();
  v_earlier jsonb;
  v_result  jsonb;
begin
  perform access.require_route('rest:requestClosure');
  if access.ctx_role() is distinct from 'owner' then return '{"outcome": "denied"}'; end if;
  v_earlier := access.earlier_receipt('requestClosure', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_build_object('outcome', 'replay', 'data', v_earlier); end if;
  perform 1 from access.tenant t where t.tenant_id = v_tenant for no key update;
  if access.open_closure(v_tenant) is null then
    insert into access.closure_request (tenant_id, request_id, requested_by, requested_at, cancel_until)
      values (v_tenant, v_request, access.ctx_actor(), v_now, v_now + access.closure_wait());
    insert into ops.job (tenant_id, kind, object_id, account_id, scope, due_at, grant_epoch)
      values (v_tenant, 'closure', v_request, access.ctx_actor(), '{}', v_now + access.closure_wait(), access.ctx_epoch());
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      values (v_tenant, access.ctx_actor(), 'user', 'closure_requested', 'closure_request', v_request, 'committed');
  end if;
  v_result := jsonb_build_object('closure', access.open_closure(v_tenant), 'committed_at', v_now);
  return jsonb_build_object('outcome', 'accepted', 'data',
    v_result || jsonb_build_object('receipt_id', access.keep_receipt('requestClosure', p, v_result)));
end $$;

-- The row of the request decides between a cancellation and the job: both lock it, and both look at the clock afterwards.
create function api.cancel_closure(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_tenant  uuid := access.ctx_tenant();
  v_earlier jsonb;
  v_result  jsonb;
  r         record;
begin
  perform access.require_route('rest:cancelClosure');
  if access.ctx_role() is distinct from 'owner' then return '{"outcome": "denied"}'; end if;
  v_earlier := access.earlier_receipt('cancelClosure', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_build_object('outcome', 'replay', 'data', v_earlier); end if;
  select x.request_id, x.cancel_until into r from access.closure_request x
  where x.tenant_id = v_tenant and x.state = 'requested' for update;
  if found then
    if r.cancel_until <= ops.clock_now() then return ops.issue('[]', 'issue.cancel_ended'); end if;
    update access.closure_request x set state = 'cancelled' where x.tenant_id = v_tenant and x.request_id = r.request_id;
    update ops.job j set state = 'done', lease_verifier = null, lease_expires_at = null
    where j.tenant_id = v_tenant and j.kind = 'closure' and j.object_id = r.request_id and j.state in ('queued', 'leased');
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      values (v_tenant, access.ctx_actor(), 'user', 'closure_cancelled', 'closure_request', r.request_id, 'committed');
  end if;
  v_result := jsonb_build_object('closure', access.open_closure(v_tenant), 'committed_at', ops.clock_now());
  return jsonb_build_object('outcome', 'accepted', 'data',
    v_result || jsonb_build_object('receipt_id', access.keep_receipt('cancelClosure', p, v_result)));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The first part of the closure
------------------------------------------------------------------------------------------------------------------------

-- Ends what the account has in family spaces. A space passes to another editor, stays without a holder, or goes with the
-- closure when nobody is left in it (Data Design 13, rule 10).
create function access.leave_families(p_request uuid, p_now timestamptz) returns void
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare
  v_tenant  uuid := access.erasing_tenant();
  v_account uuid := access.erasing_account();
  s record;
  n record;
begin
  for s in
    select x.space_id, x.owner_tenant_id is not distinct from v_tenant as held, x.dropped_at from family.shared_space x
    where x.owner_tenant_id = v_tenant
       or exists (select 1 from family.visibility v where v.space_id = x.space_id and v.account_id = v_account and v.ended_at is null)
    order by x.space_id for update
  loop
    update family.visibility v set ended_at = p_now, ended_as = 'workspace_closed'
    where v.space_id = s.space_id and v.account_id = v_account and v.ended_at is null;
    update family.join_link l set ended_at = p_now
    where l.space_id = s.space_id and l.ended_at is null and l.used_at is null and (s.held or l.made_by_account_id = v_account);
    if s.held and s.dropped_at is not null or not exists (select 1 from family.visibility v
        where v.space_id = s.space_id and v.ended_at is null and (v.valid_to is null or v.valid_to > p_now)) then
      update family.shared_space x set ended_with = p_request where x.space_id = s.space_id;
      continue;
    end if;
    continue when not s.held;
    -- An editor by the folder is not taken, because a folder that was lost could not be seen.
    select v.visibility_id, t.tenant_id into n
    from family.visibility v join access.account a on a.account_id = v.account_id and a.state = 'active'
    join access.tenant t on t.owner_account_id = v.account_id and t.state = 'active'
    where v.space_id = s.space_id and v.ended_at is null and v.role = 'editor' and v.role_limit is distinct from 'viewer' and not v.suspended
      and v.way in ('created', 'link') and v.valid_from <= p_now and (v.valid_to is null or v.valid_to > p_now)
    order by v.valid_from, v.visibility_id limit 1;
    if found then
      update family.visibility v set way = 'created', role_limit = null where v.space_id = s.space_id and v.visibility_id = n.visibility_id;
      update family.shared_space x set owner_tenant_id = n.tenant_id, row_version = x.row_version + 1 where x.space_id = s.space_id;
    else
      update family.shared_space x set owner_tenant_id = null, row_version = x.row_version + 1 where x.space_id = s.space_id;
    end if;
  end loop;
end $$;

-- True when this call began the closure, false when it runs already. From its commit on nobody reads this workspace.
create function access.begin_closure() returns boolean
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  v_tenant  uuid := access.erasing_tenant();
  v_account uuid := access.erasing_account();
  v_now     timestamptz;
  r         record;
begin
  if v_tenant is null then raise exception 'no closure of this workspace is due' using errcode = '42501'; end if;
  if exists (select 1 from access.closure_request x where x.tenant_id = v_tenant and x.state = 'running') then return false; end if;
  select x.request_id, x.cancel_until into r from access.closure_request x
  where x.tenant_id = v_tenant and x.state = 'requested' for update;
  v_now := ops.clock_now();
  if not found or r.cancel_until > v_now then raise exception 'no closure of this workspace is due' using errcode = '42501'; end if;

  update access.closure_request x set state = 'running', closed_at = v_now where x.tenant_id = v_tenant and x.request_id = r.request_id;
  update ops.job j set state = 'blocked', error_class = 'WORKSPACE_CLOSED', lease_verifier = null, lease_expires_at = null
  where j.tenant_id = v_tenant and j.job_id <> access.ctx_principal() and j.state in ('queued', 'leased');
  perform access.leave_families(r.request_id, v_now);
  delete from access.session x where x.tenant_id = v_tenant or x.account_id = v_account;
  delete from access.widget_grant x where x.tenant_id = v_tenant or x.account_id = v_account;
  delete from access.client_token x where x.tenant_id = v_tenant;
  update access.device_binding x set verifier = ext.gen_random_bytes(32), revoked_at = coalesce(x.revoked_at, v_now)
  where x.tenant_id = v_tenant or x.account_id = v_account;
  update access.connector x set state = 'revoked', encrypted_token_ref = null where x.tenant_id = v_tenant;
  delete from access.identity x where x.account_id = v_account;
  update access.account x set state = 'closed', closed_at = v_now where x.account_id = v_account;
  update access.tenant x set state = 'closed' where x.tenant_id = v_tenant;     -- raises the epoch
  return true;
end $$;
revoke execute on function access.begin_closure(), access.leave_families(uuid, timestamptz), api.request_closure(jsonb),
  api.cancel_closure(jsonb) from public;
grant execute on function access.begin_closure(), api.request_closure(jsonb), api.cancel_closure(jsonb) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, ops, api from aidar_ctx;

-- One step of the closure for the scheduled handler: first the end of every right, then one part of the deletion in a call.
create function api.run_closure(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('job:closure');
  perform ops.hold_lease();
  if access.begin_closure() then return '{"state": "running", "removed": 0, "left": true}'; end if;
  return access.erase_workspace();
end $$;
revoke execute on function api.run_closure(jsonb) from public;
grant execute on function api.run_closure(jsonb) to aidar_app;
