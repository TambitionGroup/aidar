-- Migration set 2, part 4: from a verifier to a signed request context, and fenced job leases (sections 05 and 07).

-- The routes on which a caller with health.write alone may find the earlier version of a record (section 05, Write without
-- read). Only a migration fills it. No read route and no route that changes or decides on an existing record belongs here.
create table access.write_route (route text primary key check (route ~ '^(rest|mcp):[A-Za-z_]+$'));
insert into access.write_route (route) values
  ('mcp:submit_event'), ('rest:submitEvent'), ('mcp:submit_findings'), ('mcp:submit_health_revision'),
  ('rest:recordUrgentNotice');
select ops.register_table('access.write_route', 'excluded', p_reason => 'Rebuilt by the migrations');
create policy ctx_read on access.write_route for select to aidar_ctx using (true);
grant select on access.write_route to aidar_ctx;

-- What each principal kind may call. The Worker refuses a wrong kind first (EDGE-09). This is the second layer.
create function access.route_allowed(p_kind text, p_route text) returns boolean
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(case p_kind
    when 'user'        then p_route like 'rest:%'
    when 'client'      then p_route like 'mcp:%'
    when 'widget'      then p_route = 'widget:summary'
    when 'device'      then p_route in ('device:batches', 'device:sync_status')
    when 'job'         then p_route like 'job:%'
    when 'job_service' then p_route = 'service:claim_jobs'
    when 'export'      then p_route = 'service:export'
  end, false)
$$;

-- The database purposes behind each tool scope of the API contract, section 06. Health scopes are not listed: they
-- become permitted subjects, never a purpose. The two health and review write scopes reach the control tables only.
create function access.scope_purposes(p_scopes text[]) returns text[]
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(array_agg(distinct p order by p), '{}') from (values
    ('aidar.context',        '{life.read,ops.read}'),
    ('aidar.search',         '{life.read,source.read,knowledge.read,report.read}'),
    ('aidar.events.write',   '{life.read,life.write,source.read,source.write,knowledge.write,report.write,ops.read,ops.write}'),
    ('aidar.intake',         '{source.read,source.write,life.write,ops.read,ops.write}'),
    ('aidar.effects',        '{life.read,ops.read,ops.write}'),
    ('aidar.brief.write',    '{report.read,report.write,ops.read,ops.write}'),
    ('aidar.meetings.write', '{source.read,source.write,life.write,ops.read,ops.write}'),
    ('aidar.health.write',   '{ops.read,ops.write}'),
    ('aidar.review',         '{ops.read,ops.write}')) as m(scope, purposes), unnest(m.purposes::text[]) p
  where m.scope = any (p_scopes)
$$;

grant execute on function access.route_allowed(text, text), access.scope_purposes(text[]) to aidar_ctx;

grant create on schema access, ops to aidar_ctx;
set local role aidar_ctx;

-- The health rights of one account inside one workspace, now. The own subject needs no grant. Every other subject needs
-- an active grant. A grant that is limited to record types does not open the whole subject: until a step reads those
-- limits row by row, it opens nothing. The two rights stay apart as granted: a grant to append facts opens no reading.
create function access.health_rights(p_tenant uuid, p_account uuid, p_now timestamptz)
returns table (subject_id uuid, can_read boolean, can_write boolean)
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select s.subject_id,
         s.kind = 'self' and s.managed_by_account_id = p_account or coalesce(g.can_read, false),
         s.kind = 'self' and s.managed_by_account_id = p_account or coalesce(g.can_write, false)
  from access.subject s
  left join lateral (
    select bool_or(x.purpose = 'health.read') as can_read, bool_or(x.purpose = 'health.write') as can_write
    from access.grant x
    where x.tenant_id = s.tenant_id and x.subject_id = s.subject_id and x.grantee_account_id = p_account
      and x.state = 'active' and x.valid_from <= p_now and coalesce(x.valid_to, 'infinity') > p_now
      and x.record_types is null) g on true
  where s.tenant_id = p_tenant and s.state = 'active'
    and (s.kind = 'self' and s.managed_by_account_id = p_account or g.can_read or g.can_write)
$$;

create function access.resolve_credential(p_kind text, p_verifier bytea, p_route text) returns jsonb
language plpgsql volatile set search_path = pg_catalog, access, pg_temp as $$
declare
  v_now       timestamptz := ops.clock_now();
  v_tenant    uuid;
  v_actor     uuid;
  v_principal uuid;
  v_client    uuid;
  v_expires   timestamptz;
  v_role      text;
  v_epoch     bigint;
  v_purposes  text[] := '{}';
  v_scopes    text[];
  v_subjects  jsonb := '{}';
  v_read      uuid[];
  v_write     uuid[];
  v_only      jsonb;
  v_session   uuid;
  s record;
begin
  if p_verifier is null or octet_length(p_verifier) <> 32
     or not access.route_allowed(p_kind, p_route) then
    return null;
  end if;

  -- Credentials that are not a person's. The login role must be the one the credential was issued for.
  if p_kind in ('job_service', 'export') then
    perform 1 from access.service_credential c
    where c.verifier = p_verifier and c.kind = p_kind and c.state = 'active' and c.session_role = session_user;
    if not found then return null; end if;
    return jsonb_build_object('kind', p_kind, 'purposes', '[]'::jsonb, 'subjects', '{}'::jsonb, 'spaces', '[]'::jsonb);
  end if;
  if session_user <> 'aidar_app' then return null; end if;

  if p_kind = 'job' then
    select j.tenant_id, j.job_id, j.scope, j.lease_expires_at, j.lease_generation, t.grant_epoch into s
    from ops.job j join access.tenant t on t.tenant_id = j.tenant_id
    where j.lease_verifier = p_verifier and j.state = 'leased' and j.lease_expires_at > v_now
      and t.state = 'active' and t.grant_epoch = j.grant_epoch;
    if not found then return null; end if;
    return jsonb_build_object('kind', 'job', 'tenant', s.tenant_id, 'actor', s.job_id, 'principal', s.job_id,
      'purposes', coalesce(s.scope -> 'purposes', '[]'), 'subjects', coalesce(s.scope -> 'subjects', '{}'),
      'spaces', '[]'::jsonb, 'epoch', s.grant_epoch, 'expires', s.lease_expires_at, 'lease', s.lease_generation);
  end if;

  if p_kind = 'user' then
    select x.tenant_id, x.account_id, x.session_id, x.last_used_at, x.idle_expires_at, x.absolute_expires_at into s
    from access.session x
    where x.verifier = p_verifier and x.revoked_at is null
      and x.idle_expires_at > v_now and x.absolute_expires_at > v_now;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.account_id;
    v_session := s.session_id;
    v_expires := least(s.idle_expires_at, s.absolute_expires_at);
  elsif p_kind = 'client' then
    select g.tenant_id, g.account_id, g.client_grant_id, g.scopes, g.health_subject_ids, g.last_used_at, k.expires_at into s
    from access.client_token k
    join access.client_grant g on g.tenant_id = k.tenant_id and g.client_grant_id = k.client_grant_id
    where k.verifier = p_verifier and k.kind = 'access' and k.revoked_at is null and k.expires_at > v_now
      and g.revoked_at is null and k.grant_epoch = g.epoch;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.client_grant_id; v_client := s.client_grant_id;
    v_expires := s.expires_at; v_scopes := s.scopes;
  elsif p_kind = 'widget' then
    select w.tenant_id, w.account_id, w.widget_grant_id, w.health_subject_id, w.last_used_at, w.expires_at into s
    from access.widget_grant w
    where w.verifier = p_verifier and w.revoked_at is null and w.expires_at > v_now;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.widget_grant_id; v_expires := s.expires_at;
  elsif p_kind = 'device' then
    select d.tenant_id, d.account_id, d.binding_id, d.subject_id, d.last_used_at, d.expires_at into s
    from access.device_binding d
    where d.verifier = p_verifier and d.revoked_at is null and d.expires_at > v_now;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.binding_id; v_expires := s.expires_at;
  else
    return null;
  end if;

  -- The person behind the credential, as things stand now. Suspended counts as absent.
  select m.role, t.grant_epoch into v_role, v_epoch
  from access.membership m
  join access.account a on a.account_id = m.account_id and a.state = 'active'
  join access.tenant t on t.tenant_id = m.tenant_id and t.state = 'active'
  where m.tenant_id = v_tenant and m.account_id = v_actor and m.state = 'active';
  if not found then return null; end if;

  select coalesce(array_agg(h.subject_id) filter (where h.can_read), '{}'),
         coalesce(array_agg(h.subject_id) filter (where h.can_write), '{}') into v_read, v_write
  from access.health_rights(v_tenant, v_actor, v_now) h;

  -- The owner holds every namespace of the private workspace. What another member may read is decided by the step that
  -- shares a workspace. Until then a membership other than owner opens nothing by itself.
  if v_role = 'owner' then
    v_purposes := '{access.read,access.write,life.read,life.write,source.read,source.write,knowledge.read,'
               || 'knowledge.write,report.read,report.write,ops.read,ops.write}';
  end if;

  if p_kind = 'user' then
    v_subjects := jsonb_build_object('health.read', to_jsonb(v_read), 'health.write', to_jsonb(v_write));
  elsif p_kind = 'client' then
    v_purposes := array(select unnest(v_purposes) intersect select unnest(access.scope_purposes(v_scopes)) order by 1);
    v_subjects := jsonb_build_object(
      'health.read', case when 'aidar.health.read' = any (v_scopes)
        then to_jsonb(array(select unnest(v_read) intersect select unnest(s.health_subject_ids))) else '[]'::jsonb end,
      'health.write', case when 'aidar.health.write' = any (v_scopes)
        then to_jsonb(array(select unnest(v_write) intersect select unnest(s.health_subject_ids))) else '[]'::jsonb end);
  elsif p_kind = 'widget' then
    v_purposes := case when v_role = 'owner' then '{life.count}'::text[] else '{}'::text[] end;
    if s.health_subject_id = any (v_read) then
      v_purposes := v_purposes || 'health.due_count'::text;
      v_subjects := jsonb_build_object('health.due_count', jsonb_build_array(s.health_subject_id));
    end if;
  elsif p_kind = 'device' then
    if s.subject_id is null or not s.subject_id = any (v_write) then return null; end if;
    v_purposes := '{health.batch}';
    v_subjects := jsonb_build_object('health.batch', jsonb_build_array(s.subject_id));
  end if;

  -- An append must find the earlier version and recognize a replay. So on a write route, for this one transaction, the
  -- subjects held for health.write alone join the read list, and write_only names them. The answer shows none of it.
  if p_kind in ('user', 'client') and exists (select 1 from access.write_route w where w.route = p_route) then
    v_only := (select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(v_subjects -> 'health.write') x
               where not (v_subjects -> 'health.read') @> x);
    v_subjects := jsonb_set(v_subjects, '{health.read}', (v_subjects -> 'health.read') || v_only);
  end if;

  -- Last use and the idle limit move at most every five minutes, so that a read does not become a write each time.
  -- A concurrent request may have moved them already: that is a success, not an error.
  if s.last_used_at is null or s.last_used_at < v_now - interval '5 minutes' then
    begin
      if p_kind = 'user' then
        update access.session x set last_used_at = v_now, idle_expires_at = v_now + interval '7 days'
        where x.verifier = p_verifier and x.revoked_at is null;
      elsif p_kind = 'client' then
        update access.client_grant g set last_used_at = v_now
        where g.tenant_id = v_tenant and g.client_grant_id = v_principal;
      elsif p_kind = 'widget' then
        update access.widget_grant w set last_used_at = v_now
        where w.tenant_id = v_tenant and w.widget_grant_id = v_principal;
      else
        update access.device_binding d set last_used_at = v_now
        where d.tenant_id = v_tenant and d.binding_id = v_principal;
      end if;
    exception when serialization_failure or lock_not_available or deadlock_detected then null;
    end;
  end if;

  return jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'tenant', v_tenant, 'actor', v_actor,
    'principal', v_principal, 'client', v_client, 'role', v_role, 'purposes', to_jsonb(v_purposes),
    'subjects', v_subjects, 'write_only', v_only, 'spaces', '[]'::jsonb, 'scopes', to_jsonb(v_scopes), 'epoch', v_epoch,
    'expires', v_expires, 'credential', v_session));
end $$;

create function access.begin_request(p_kind text, p_verifier bytea, p_route text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  c jsonb;
  k access.signing_key;
  payload text;
begin
  c := access.resolve_credential(p_kind, p_verifier, p_route);
  if c is null then                          -- unknown, expired, revoked or not allowed on this route
    perform set_config('aidar.ctx', '', true);
    perform set_config('aidar.sig', '', true);
    return null;
  end if;
  select * into strict k from access.signing_key where retired_at is null order by key_id desc limit 1;
  c := c || jsonb_build_object(
         'kid', k.key_id,
         'route', p_route,
         'pid', pg_backend_pid(),
         'xts', (extract(epoch from transaction_timestamp()) * 1000000)::bigint);
  payload := c::text;
  perform set_config('aidar.ctx', payload, true);
  perform set_config('aidar.sig',
          encode(ext.hmac(convert_to(payload, 'utf8'), k.secret, 'sha256'), 'hex'), true);
  return c - 'kid' - 'pid' - 'xts';
end $$;
grant execute on function access.begin_request(text, bytea, text) to aidar_app, aidar_export;

-- Fenced leases. Only the scheduled handler's service credential opens it. The raw lease secret is created here and
-- returned once. The table keeps its verifier.
create function ops.claim_jobs(p_limit integer, p_lease_seconds integer)
returns table (job_id uuid, lease_secret text, lease_expires_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_now timestamptz := ops.clock_now();
  j record;
  v_secret bytea;
begin
  if access.ctx_kind() is distinct from 'job_service' then
    raise exception 'no request context' using errcode = 'AD001';
  end if;
  for j in
    select q.tenant_id, q.job_id, q.grant_epoch, t.grant_epoch as current_epoch, t.state as tenant_state
    from ops.job q join access.tenant t on t.tenant_id = q.tenant_id
    where (q.state = 'queued' and q.due_at <= v_now) or (q.state = 'leased' and q.lease_expires_at <= v_now)
    order by q.due_at, q.job_id
    limit least(greatest(p_limit, 0), 50)
    for update of q skip locked
  loop
    if j.grant_epoch <> j.current_epoch or j.tenant_state <> 'active' then
      -- Authority changed after the job was created. It is never run under the old scope.
      update ops.job q set state = 'blocked', error_class = 'STALE_EPOCH', lease_verifier = null, lease_expires_at = null
      where q.tenant_id = j.tenant_id and q.job_id = j.job_id;
      continue;
    end if;
    v_secret := ext.gen_random_bytes(32);
    update ops.job q set state = 'leased', attempt = q.attempt + 1, lease_generation = q.lease_generation + 1,
        lease_verifier = sha256(v_secret), lease_expires_at = v_now + make_interval(secs => least(greatest(p_lease_seconds, 1), 900))
    where q.tenant_id = j.tenant_id and q.job_id = j.job_id
    returning q.job_id, encode(v_secret, 'hex'), q.lease_expires_at into job_id, lease_secret, lease_expires_at;
    return next;
  end loop;
end $$;
grant execute on function ops.claim_jobs(integer, integer) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, ops from aidar_ctx;
