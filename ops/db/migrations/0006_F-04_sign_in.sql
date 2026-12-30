-- Step F-04: sign-in, sessions and the connection of external AI clients, on the tables of migration set 2.
-- Every argument is one JSON object. Every credential arrives as its SHA-256 verifier in hexadecimal. A function that
-- must keep what it did when it refuses, for example the end of a grant, returns an outcome and raises no error.

create policy ctx_read on ops.tenant_clock for select to aidar_ctx using (true);
grant select on ops.tenant_clock to aidar_ctx;
create policy ctx_read on ops.receipt for select to aidar_ctx using (true);
create policy ctx_insert on ops.receipt for insert to aidar_ctx with check (true);
grant select, insert on ops.receipt to aidar_ctx;
grant execute on function access.require_route(text[]) to aidar_ctx;
grant usage on schema api to aidar_ctx;

grant create on schema access, api to aidar_ctx;
set local role aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- Before a context exists: the Worker has validated the ID token, or the tag of the presented code or token
------------------------------------------------------------------------------------------------------------------------

-- Finds or creates the account by issuer and subject, creates the private workspace once, and issues the session.
-- account_limit is the number of open accounts up to which a new person may register. Zero keeps registration closed.
create function access.complete_sign_in(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  v_now     timestamptz := ops.clock_now();
  v_account uuid;
  v_tenant  uuid;
  v_created boolean := false;
begin
  if coalesce(p ->> 'issuer', '') = '' or coalesce(p ->> 'subject', '') = '' then
    raise exception 'no identity' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p ->> 'issuer', p ->> 'subject')::text, 0));
  select i.account_id into v_account from access.identity i
  where i.issuer = p ->> 'issuer' and i.subject = p ->> 'subject';

  if v_account is null then
    -- One at a time, so that the limit holds when several people arrive at the same moment.
    perform pg_advisory_xact_lock(hashtextextended('aidar.registration', 0));
    if (select count(*) from access.account a where a.state <> 'closed') >= coalesce((p ->> 'account_limit')::bigint, 0) then
      return jsonb_build_object('outcome', 'registration_closed');
    end if;
    perform v_now at time zone (p ->> 'zone');  -- refuses a zone that this server does not know
    v_created := true;
    v_account := gen_random_uuid();
    v_tenant := gen_random_uuid();
    insert into access.account (account_id) values (v_account);
    insert into access.identity (issuer, subject, account_id) values (p ->> 'issuer', p ->> 'subject', v_account);
    insert into access.tenant (tenant_id, owner_account_id, zone, locale, currency)
      values (v_tenant, v_account, p ->> 'zone', p ->> 'locale', p ->> 'currency');
    insert into access.membership (tenant_id, account_id, role) values (v_tenant, v_account, 'owner');
    insert into access.subject (tenant_id, kind, display_alias, managed_by_account_id)
      values (v_tenant, 'self', case when p ->> 'locale' like 'zh%' then '我' else 'Me' end, v_account);
    insert into ops.tenant_clock (tenant_id) values (v_tenant);
  else
    select m.tenant_id into v_tenant from access.tenant t
    join access.membership m on m.tenant_id = t.tenant_id and m.account_id = t.owner_account_id and m.state = 'active'
    join access.account a on a.account_id = t.owner_account_id and a.state = 'active'
    where t.owner_account_id = v_account and t.state = 'active'
    order by t.created_at limit 1;
    if v_tenant is null then return jsonb_build_object('outcome', 'not_active'); end if;
  end if;

  -- Rotation: the session that this browser held before ends with the new one.
  update access.session s set revoked_at = v_now
  where s.verifier = decode(p ->> 'previous', 'hex') and s.revoked_at is null;
  insert into access.session (tenant_id, account_id, verifier, last_used_at, idle_expires_at, absolute_expires_at)
    values (v_tenant, v_account, decode(p ->> 'session', 'hex'), v_now, v_now + interval '7 days', v_now + interval '30 days');
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    values (v_tenant, v_account, 'user', 'sign_in', 'account', v_account, 'committed',
            case when v_created then 'account_created' end);
  return jsonb_build_object('outcome', 'signed_in', 'created', v_created);
end $$;

-- Ends one client grant with all its tokens. The journal triggers record it for a restore.
create function access.end_client_grant(p_tenant uuid, p_grant uuid, p_actor uuid, p_reason text) returns timestamptz
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare
  v_now    timestamptz := ops.clock_now();
  v_scopes text[];
begin
  update access.client_grant g set revoked_at = v_now
  where g.tenant_id = p_tenant and g.client_grant_id = p_grant and g.revoked_at is null
  returning g.scopes into v_scopes;
  if not found then return null; end if;
  update access.client_token k set revoked_at = v_now
  where k.tenant_id = p_tenant and k.client_grant_id = p_grant and k.revoked_at is null;
  insert into access.consent_event (tenant_id, client_grant_id, action, scopes, actor)
    values (p_tenant, p_grant, 'revoked', v_scopes, p_actor);
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    values (p_tenant, p_actor, case when p_reason = 'user' then 'user' else 'client' end, 'client_revoked', 'client_grant',
            p_grant, 'committed', p_reason);
  return v_now;
end $$;

-- Takes a code or a refresh token out of circulation and issues the next pair. One rule for both: a second use of a
-- value that was good for one use means that somebody else holds it, so the whole grant ends.
create function access.issue_tokens(p jsonb, p_kind text, p_verifier text, p_refresh text) returns jsonb
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare
  c_invalid constant jsonb := '{"outcome": "invalid_grant"}';
  v_now timestamptz := ops.clock_now();
  g access.client_grant;
  k access.client_token;
begin
  -- The grant first, then the token, in every function. Two uses at the same moment therefore follow each other.
  select x.* into g from access.client_grant x where (x.tenant_id, x.client_grant_id) = (
    select t.tenant_id, t.client_grant_id from access.client_token t
    where t.verifier = decode(p_verifier, 'hex') and t.kind = p_kind) for update;
  if not found then return c_invalid; end if;
  select t.* into strict k from access.client_token t where t.verifier = decode(p_verifier, 'hex');

  if k.used_at is not null then
    perform access.end_client_grant(g.tenant_id, g.client_grant_id, g.account_id, p_kind || '_reused');
    return c_invalid;
  end if;
  if g.client_ref is distinct from p ->> 'client_ref' then return c_invalid; end if;
  update access.client_token t set used_at = v_now where t.tenant_id = k.tenant_id and t.token_id = k.token_id;
  if k.revoked_at is not null or k.expires_at <= v_now or g.revoked_at is not null or k.grant_epoch <> g.epoch
     or k.resource is distinct from p ->> 'resource'
     or p_kind = 'code' and (k.redirect_uri is distinct from p ->> 'redirect_uri'
                             or k.code_challenge is distinct from p ->> 'code_challenge')
     or not exists (select 1 from access.membership m
                    join access.account a on a.account_id = m.account_id and a.state = 'active'
                    join access.tenant t on t.tenant_id = m.tenant_id and t.state = 'active'
                    where m.tenant_id = g.tenant_id and m.account_id = g.account_id and m.state = 'active')
  then return c_invalid; end if;

  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at) values
    (g.tenant_id, g.client_grant_id, 'access', decode(p ->> 'access', 'hex'), k.resource, g.epoch, v_now + interval '1 hour'),
    (g.tenant_id, g.client_grant_id, 'refresh', decode(p_refresh, 'hex'), k.resource, g.epoch, v_now + interval '30 days');
  return jsonb_build_object('outcome', 'issued', 'scopes', to_jsonb(g.scopes));
end $$;

create function access.exchange_code(p jsonb) returns jsonb
language sql volatile security definer set search_path = pg_catalog, access, pg_temp
as $$ select access.issue_tokens(p, 'code', p ->> 'code', p ->> 'refresh') $$;

create function access.rotate_refresh(p jsonb) returns jsonb
language sql volatile security definer set search_path = pg_catalog, access, pg_temp
as $$ select access.issue_tokens(p, 'refresh', p ->> 'refresh', p ->> 'next') $$;

-- RFC 7009. A refresh token takes its grant with it. An access token ends alone. The answer never says which it was.
create function access.revoke_token(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare s record;
begin
  select g.tenant_id, g.client_grant_id, g.account_id, k.token_id, k.kind into s
  from access.client_token k
  join access.client_grant g on g.tenant_id = k.tenant_id and g.client_grant_id = k.client_grant_id
  where k.verifier = decode(p ->> 'token', 'hex') and g.client_ref = p ->> 'client_ref';
  if s.kind = 'refresh' then
    perform access.end_client_grant(s.tenant_id, s.client_grant_id, s.account_id, 'client');
  elsif s.kind = 'access' then
    update access.client_token t set revoked_at = ops.clock_now()
    where t.tenant_id = s.tenant_id and t.token_id = s.token_id and t.revoked_at is null;
  end if;
  return '{}';
end $$;

grant execute on function access.complete_sign_in(jsonb), access.exchange_code(jsonb), access.rotate_refresh(jsonb),
  access.revoke_token(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- With a user session
------------------------------------------------------------------------------------------------------------------------

-- The receipt of an earlier call with this key, or null. The lock makes a repetition at the same moment wait.
-- Returns {"conflict": true} when the key was used for something else.
create function access.earlier_receipt(p_operation text, p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare r ops.receipt;
begin
  perform pg_advisory_xact_lock(hashtextextended(
    jsonb_build_array(access.ctx_principal(), p_operation, p ->> 'request_key')::text, 0));
  select x.* into r from ops.receipt x
  where x.tenant_id = access.ctx_tenant() and x.principal_id = access.ctx_principal()
    and x.operation = p_operation and x.request_key = p ->> 'request_key';
  if not found then return null; end if;
  if r.fingerprint <> decode(p ->> 'fingerprint', 'hex') then return '{"conflict": true}'; end if;
  return r.result || jsonb_build_object('receipt_id', r.receipt_id);
end $$;

create function access.keep_receipt(p_operation text, p jsonb, p_result jsonb) returns uuid
language sql volatile set search_path = pg_catalog, access, pg_temp as $$
  insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result)
  values (access.ctx_tenant(), access.ctx_kind(), access.ctx_principal(), p_operation, p ->> 'request_key',
          decode(p ->> 'fingerprint', 'hex'), 'committed', p_result)
  returning receipt_id
$$;

-- The people of the workspace as the caller may know them: all for its owner, otherwise only those with a health right.
create function access.visible_people() returns jsonb
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.subject_id, 'kind', s.kind, 'name', s.display_alias,
           'health', jsonb_build_object('read', r.can_read, 'write', r.can_write)) order by s.kind <> 'self', s.created_at, s.subject_id), '[]')
  from access.subject s
  cross join lateral (select s.subject_id = any (access.ctx_subjects('health.read')) as can_read,
                             s.subject_id = any (access.ctx_subjects('health.write')) as can_write) r
  where s.tenant_id = access.ctx_tenant() and s.state = 'active'
    and (access.ctx_allows('access.read') or r.can_read or r.can_write)
$$;

create function access.read_frame(p_data jsonb) returns jsonb
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select jsonb_build_object('as_of', ops.clock_now(), 'data', p_data,
    'change_seq', (select c.change_seq from ops.tenant_clock c where c.tenant_id = access.ctx_tenant()))
$$;

create function api.get_session(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:getSession');
  return (select access.read_frame(jsonb_build_object(
      'account_id', m.account_id,
      'display_name', (select s.display_alias from access.subject s where s.tenant_id = t.tenant_id and s.kind = 'self'
                         and s.managed_by_account_id = m.account_id),
      'workspace', jsonb_build_object('id', t.tenant_id, 'role', m.role),
      'subjects', access.visible_people(), 'spaces', '[]'::jsonb, 'locale', t.locale, 'zone', t.zone,
      'capabilities', '{}'::jsonb))
    from access.tenant t join access.membership m on m.tenant_id = t.tenant_id and m.account_id = access.ctx_actor()
    where t.tenant_id = access.ctx_tenant());
end $$;

-- Ends this session and the widgets that were connected from it.
create function api.sign_out(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now     timestamptz := ops.clock_now();
  v_session uuid := (access.ctx() ->> 'credential')::uuid;
begin
  perform access.require_route('rest:logout');
  update access.session s set revoked_at = v_now
  where s.tenant_id = access.ctx_tenant() and s.session_id = v_session and s.revoked_at is null;
  update access.widget_grant w set revoked_at = v_now
  where w.tenant_id = access.ctx_tenant() and w.session_id = v_session and w.revoked_at is null;
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
    values (access.ctx_tenant(), access.ctx_actor(), 'user', 'sign_out', 'session', v_session, 'committed');
  return jsonb_build_object('revoked_at', v_now, 'receipt_id',
    access.keep_receipt('logout', p, jsonb_build_object('revoked_at', v_now)));
end $$;

create function api.list_clients(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:listClients');
  return access.read_frame(jsonb_build_object('clients', (
    select coalesce(jsonb_agg(jsonb_build_object('id', g.client_grant_id, 'name', g.client_name, 'scopes', g.scopes,
        'health_subjects', g.health_subject_ids, 'granted_at', g.created_at, 'last_used_at', g.last_used_at)
      order by g.created_at desc, g.client_grant_id), '[]')
    from access.client_grant g
    where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.revoked_at is null)));
end $$;

create function api.revoke_client(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_earlier jsonb;
  v_grant   uuid;
  v_at      timestamptz;
begin
  perform access.require_route('rest:revokeClient');
  v_earlier := access.earlier_receipt('revokeClient', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier || '{"outcome": "revoked"}'; end if;
  select g.client_grant_id into v_grant from access.client_grant g
  where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_grant_id::text = p ->> 'id'
    and g.revoked_at is null for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  v_at := access.end_client_grant(access.ctx_tenant(), v_grant, access.ctx_actor(), 'user');
  return jsonb_build_object('outcome', 'revoked', 'revoked_at', v_at, 'receipt_id',
    access.keep_receipt('revokeClient', p, jsonb_build_object('revoked_at', v_at)));
end $$;

create function api.describe_connection(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:describeConnection');
  return access.read_frame(jsonb_build_object('subjects', access.visible_people()));
end $$;

-- The approval of the signed-in person. A health scope needs named subjects, and the person must hold that right for
-- each of them (TA MCP-02). It issues the one-time code that the client exchanges.
create function api.approve_connection(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now      timestamptz := ops.clock_now();
  v_scopes   text[] := array(select distinct x from jsonb_array_elements_text(p -> 'scopes') x order by x);
  v_subjects uuid[] := array(select distinct x::uuid from jsonb_array_elements_text(p -> 'health_subjects') x order by 1);
  v_health   boolean;
  v_earlier  jsonb;
  v_grant    uuid;
begin
  perform access.require_route('rest:decideConnection');
  v_health := v_scopes && '{aidar.health.read,aidar.health.write}'::text[];
  if cardinality(v_scopes) = 0 or v_health <> (cardinality(v_subjects) > 0) then return '{"outcome": "invalid"}'; end if;
  if 'aidar.health.read' = any (v_scopes) and not v_subjects <@ access.ctx_subjects('health.read')
     or 'aidar.health.write' = any (v_scopes) and not v_subjects <@ access.ctx_subjects('health.write')
  then return '{"outcome": "denied"}'; end if;

  v_earlier := access.earlier_receipt('decideConnection', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then
    -- The answer with the code was lost. The same grant gets a new code, as long as none was used.
    v_grant := (v_earlier ->> 'client_grant_id')::uuid;
    perform 1 from access.client_grant g
    where g.tenant_id = access.ctx_tenant() and g.client_grant_id = v_grant and g.revoked_at is null for update;
    if not found or exists (select 1 from access.client_token k where k.tenant_id = access.ctx_tenant()
                              and k.client_grant_id = v_grant and k.used_at is not null) then
      return '{"outcome": "conflict_key"}';
    end if;
  else
    insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
      values (access.ctx_tenant(), access.ctx_actor(), p ->> 'client_ref', p ->> 'client_name', v_scopes, v_subjects)
      returning client_grant_id into v_grant;
    insert into access.consent_event (tenant_id, client_grant_id, action, scopes, actor)
      values (access.ctx_tenant(), v_grant, 'granted', v_scopes, access.ctx_actor());
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      values (access.ctx_tenant(), access.ctx_actor(), 'user', 'client_connected', 'client_grant', v_grant, 'committed');
    perform access.keep_receipt('decideConnection', p, jsonb_build_object('client_grant_id', v_grant));
  end if;
  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, redirect_uri, code_challenge, expires_at)
    select access.ctx_tenant(), v_grant, 'code', decode(p ->> 'code', 'hex'), p ->> 'resource', g.epoch,
           p ->> 'redirect_uri', p ->> 'code_challenge', v_now + interval '2 minutes'
    from access.client_grant g where g.tenant_id = access.ctx_tenant() and g.client_grant_id = v_grant;
  return '{"outcome": "approved"}';
end $$;

-- Proves a credential on a route that needs no data, or whose own function comes with a later step. It reads nothing.
create function api.check_credential(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('mcp:connect', 'widget:summary', 'device:batches', 'rest:checkOnly');
  return '{}';
end $$;

grant execute on function api.get_session(jsonb), api.sign_out(jsonb), api.list_clients(jsonb), api.revoke_client(jsonb),
  api.describe_connection(jsonb), api.approve_connection(jsonb), api.check_credential(jsonb) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, api from aidar_ctx;
