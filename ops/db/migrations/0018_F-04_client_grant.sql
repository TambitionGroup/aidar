-- Step F-04, follow-up: the access of an external AI client (Data Design 06, rows A-22 to A-26 and A-35 of the
-- architecture track). Two lists of people instead of one, how the client was identified, one answer for each request,
-- and a present access that ends only when its successor connects.

alter table access.client_grant
  add column identified_by text check (identified_by in ('registered', 'metadata_document', 'self_registered')),
  add column client_address text,
  add column redirect_host text,
  add column only_this_device boolean,
  add column health_read_subject_ids uuid[] not null default '{}',
  add column health_write_subject_ids uuid[] not null default '{}',
  add column replaces uuid,
  add column connected_at timestamptz;

-- Rows from before this step stand in test databases only. Each came from the configuration of Aidar, and its code still
-- names the place that received the answer. One that breaks a rule below ends and keeps the basic scope only.
alter table access.client_grant no force row level security;
alter table access.client_token no force row level security;
update access.client_grant g set
  identified_by = 'registered',
  redirect_host = c.host,
  client_address = 'https://' || c.host,
  only_this_device = c.host ~ '^(localhost|127\.0\.0\.1|\[::1\])(:|$)',
  connected_at = case when exists (select 1 from access.client_token k where (k.tenant_id, k.client_grant_id) = (g.tenant_id, g.client_grant_id)
                                     and k.kind <> 'code') then g.created_at end
from (select o.tenant_id, o.client_grant_id, coalesce((select lower(substring(k.redirect_uri from '^https?://([^/?#]+)'))
        from access.client_token k where (k.tenant_id, k.client_grant_id) = (o.tenant_id, o.client_grant_id) and k.kind = 'code'
        order by k.created_at desc limit 1), 'unknown.invalid') as host from access.client_grant o) c
where (c.tenant_id, c.client_grant_id) = (g.tenant_id, g.client_grant_id);
update access.client_grant set
  health_read_subject_ids = case when 'aidar.health.read' = any (scopes) then health_subject_ids else '{}' end,
  health_write_subject_ids = case when 'aidar.health.write' = any (scopes) then health_subject_ids else '{}' end
where cardinality(health_subject_ids) > 0;
update access.client_grant set revoked_at = coalesce(revoked_at, ops.clock_now()), scopes = '{aidar.context}',
  health_read_subject_ids = '{}', health_write_subject_ids = '{}'
where 'aidar.health.read' = any (scopes) and cardinality(health_read_subject_ids) = 0
   or 'aidar.health.write' = any (scopes) and cardinality(health_write_subject_ids) = 0
   or 'aidar.review' = any (scopes) and 'aidar.health.read' <> all (scopes);
alter table access.client_grant force row level security;
alter table access.client_token force row level security;

drop trigger journal_narrowed on access.client_grant; -- a grant is never changed, only ended
alter table access.client_grant
  drop column health_subject_ids,
  alter column identified_by set not null,
  alter column redirect_host set not null,
  alter column only_this_device set not null,
  add foreign key (tenant_id, replaces) references access.client_grant,
  add constraint client_address_known check ((client_address is null) = (identified_by = 'self_registered')),
  add constraint read_scope_has_people check (('aidar.health.read' = any (scopes)) = (cardinality(health_read_subject_ids) > 0)),
  add constraint write_scope_has_people check (('aidar.health.write' = any (scopes)) = (cardinality(health_write_subject_ids) > 0)),
  add constraint review_needs_reading check ('aidar.review' <> all (scopes) or 'aidar.health.read' = any (scopes));
create index client_grant_replaces on access.client_grant (tenant_id, replaces) where replaces is not null;
grant select (identified_by, client_address, redirect_host, only_this_device, health_read_subject_ids,
  health_write_subject_ids, replaces, connected_at) on access.client_grant to aidar_export;
grant update (connected_at) on access.client_grant to aidar_ctx;
update ops.export_object set restricting_columns = '{revoked_at}',
  reason = 'What one answer of a person gave is never changed, only ended' where table_name = 'access.client_grant'::regclass;

alter table access.consent_event add column reason text check (reason ~ '^[a-z_]{1,40}$');
grant select (reason) on access.consent_event to aidar_export;

-- Which requests were answered, for one day. The digest is unique alone, so the first answer wins over every account.
create table access.client_request (
  request_digest  bytea primary key check (octet_length(request_digest) = 32),
  tenant_id       uuid not null,
  account_id      uuid not null,
  answer          text not null check (answer in ('approved', 'refused')),
  answered_at     timestamptz not null default ops.clock_now(),
  client_grant_id uuid,
  foreign key (tenant_id, account_id) references access.membership,
  foreign key (tenant_id, client_grant_id) references access.client_grant deferrable initially deferred,
  check ((answer = 'approved') = (client_grant_id is not null))
);
create index client_request_answered on access.client_request (answered_at);
create index client_request_grant on access.client_request (tenant_id, client_grant_id);
create index client_request_account on access.client_request (tenant_id, account_id);
select ops.register_table('access.client_request', 'excluded', p_reason => 'Pending authorization state, kept for one day');
create policy ctx_read on access.client_request for select to aidar_ctx using (true);
create policy ctx_insert on access.client_request for insert to aidar_ctx with check (true);
create policy ctx_expire on access.client_request for delete to aidar_ctx using (answered_at < ops.clock_now() - interval '1 day');
grant select, insert, delete on access.client_request to aidar_ctx;
grant execute on function ops.issue(jsonb, text) to aidar_ctx;

grant create on schema access, api to aidar_ctx;
set local role aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The credential at each call
------------------------------------------------------------------------------------------------------------------------

create or replace function access.resolve_credential(p_kind text, p_verifier bytea, p_route text) returns jsonb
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
    select j.tenant_id, j.job_id, j.account_id, j.scope, j.lease_expires_at, j.lease_generation, t.grant_epoch into s
    from ops.job j join access.tenant t on t.tenant_id = j.tenant_id
    where j.lease_verifier = p_verifier and j.state = 'leased' and j.lease_expires_at > v_now and t.grant_epoch = j.grant_epoch;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.job_id;
  elsif p_kind = 'user' then
    select x.tenant_id, x.account_id, x.session_id, x.last_used_at, x.idle_expires_at, x.absolute_expires_at into s
    from access.session x
    where x.verifier = p_verifier and x.revoked_at is null
      and x.idle_expires_at > v_now and x.absolute_expires_at > v_now;
    if not found then return null; end if;
    v_tenant := s.tenant_id; v_actor := s.account_id; v_principal := s.account_id;
    v_session := s.session_id;
    v_expires := least(s.idle_expires_at, s.absolute_expires_at);
  elsif p_kind = 'client' then
    select g.tenant_id, g.account_id, g.client_grant_id, g.scopes, g.health_read_subject_ids, g.health_write_subject_ids,
      g.last_used_at, k.expires_at into s
    from access.client_token k
    join access.client_grant g on g.tenant_id = k.tenant_id and g.client_grant_id = k.client_grant_id
    where k.verifier = p_verifier and k.kind = 'access' and k.revoked_at is null and k.expires_at > v_now
      and g.connected_at is not null and g.revoked_at is null and k.grant_epoch = g.epoch;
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

  -- A job acts for one person. It holds what was handed to it, and of that only what the person still holds now.
  if p_kind = 'job' then
    return jsonb_build_object('kind', 'job', 'tenant', v_tenant, 'actor', v_principal, 'principal', v_principal, 'account', v_actor,
      'purposes', (select coalesce(jsonb_agg(x.p), '[]') from jsonb_array_elements_text(s.scope -> 'purposes') x(p) where x.p = any (v_purposes)),
      'subjects', (select coalesce(jsonb_object_agg(k.key, (select coalesce(jsonb_agg(x.id), '[]') from jsonb_array_elements_text(k.value) x(id)
          where x.id::uuid = any (case k.key when 'health.read' then v_read when 'health.write' then v_write else '{}' end))), '{}')
        from jsonb_each(s.scope -> 'subjects') k),
      'spaces', '[]'::jsonb, 'epoch', v_epoch, 'expires', s.lease_expires_at, 'lease', s.lease_generation);
  end if;

  if p_kind = 'user' then
    v_subjects := jsonb_build_object('health.read', to_jsonb(v_read), 'health.write', to_jsonb(v_write));
  elsif p_kind = 'client' then
    v_purposes := array(select unnest(v_purposes) intersect select unnest(access.scope_purposes(v_scopes)) order by 1);
    -- A CHECK of the table joins each list with its scope. One list never serves the other right.
    v_subjects := jsonb_build_object(
      'health.read', to_jsonb(array(select unnest(v_read) intersect select unnest(s.health_read_subject_ids))),
      'health.write', to_jsonb(array(select unnest(v_write) intersect select unnest(s.health_write_subject_ids))));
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

------------------------------------------------------------------------------------------------------------------------
-- The end of a grant, and the exchange that connects one
------------------------------------------------------------------------------------------------------------------------

-- A grant that waits to take the place of this one ends with it: whoever ends the access ends the addition too.
create or replace function access.end_client_grant(p_tenant uuid, p_grant uuid, p_actor uuid, p_reason text) returns timestamptz
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare
  v_now timestamptz := ops.clock_now();
begin
  perform 1 from access.client_grant g
  where g.tenant_id = p_tenant and g.client_grant_id = p_grant and g.revoked_at is null for update;
  if not found then return null; end if;
  with ended as (
    update access.client_grant g set revoked_at = v_now
    where g.tenant_id = p_tenant and g.revoked_at is null
      and (g.client_grant_id = p_grant or g.replaces = p_grant and g.connected_at is null)
    returning g.client_grant_id, g.scopes),
  tokens as (
    update access.client_token k set revoked_at = v_now from ended e
    where k.tenant_id = p_tenant and k.client_grant_id = e.client_grant_id and k.revoked_at is null),
  consent as (
    insert into access.consent_event (tenant_id, client_grant_id, action, scopes, actor, reason)
      select p_tenant, e.client_grant_id, 'revoked', e.scopes, p_actor, p_reason from ended e)
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    select p_tenant, p_actor, case when p_reason in ('user', 'never_connected') then 'user' else 'client' end, 'client_revoked',
           'client_grant', e.client_grant_id, 'committed', p_reason from ended e;
  return v_now;
end $$;

create or replace function access.issue_tokens(p jsonb, p_kind text, p_verifier text, p_refresh text) returns jsonb
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
declare
  c_invalid constant jsonb := '{"outcome": "invalid_grant"}';
  v_now timestamptz := ops.clock_now();
  g access.client_grant;
  k access.client_token;
begin
  -- The grant first, then the token, in every function. Two uses at the same moment therefore follow each other.
  -- Before a grant that waits to take the place of another one comes that other one, as when the person ends it.
  perform 1 from access.client_grant x where (x.tenant_id, x.client_grant_id) = (
    select n.tenant_id, n.replaces from access.client_token t
    join access.client_grant n on n.tenant_id = t.tenant_id and n.client_grant_id = t.client_grant_id
    where t.verifier = decode(p_verifier, 'hex') and t.kind = p_kind and n.connected_at is null) for update;
  select x.* into g from access.client_grant x where (x.tenant_id, x.client_grant_id) = (
    select t.tenant_id, t.client_grant_id from access.client_token t
    where t.verifier = decode(p_verifier, 'hex') and t.kind = p_kind) for update;
  if not found then return c_invalid; end if;
  select t.* into strict k from access.client_token t where t.verifier = decode(p_verifier, 'hex');

  if k.used_at is not null then
    perform access.end_client_grant(g.tenant_id, g.client_grant_id, g.account_id, p_kind || '_reused');
    perform access.audit_token(g, 'token_refused', p_kind);
    return c_invalid;
  end if;
  if g.client_ref is distinct from p ->> 'client_ref' then
    perform access.audit_token(g, 'token_refused', p_kind);
    return c_invalid;
  end if;
  update access.client_token t set used_at = v_now where t.tenant_id = k.tenant_id and t.token_id = k.token_id;
  if k.revoked_at is not null or k.expires_at <= v_now or g.revoked_at is not null or k.grant_epoch <> g.epoch
     or k.resource is distinct from p ->> 'resource'
     or p_kind = 'code' and (k.redirect_uri is distinct from p ->> 'redirect_uri'
                             or k.code_challenge is distinct from p ->> 'code_challenge')
     or not exists (select 1 from access.membership m
                    join access.account a on a.account_id = m.account_id and a.state = 'active'
                    join access.tenant t on t.tenant_id = m.tenant_id and t.state = 'active'
                    where m.tenant_id = g.tenant_id and m.account_id = g.account_id and m.state = 'active')
  then
    perform access.audit_token(g, 'token_refused', p_kind);
    return c_invalid;
  end if;

  if p_kind = 'code' then
    update access.client_grant x set connected_at = v_now where x.tenant_id = g.tenant_id and x.client_grant_id = g.client_grant_id;
    perform access.end_client_grant(g.tenant_id, g.replaces, g.account_id, 'replaced');
    perform access.assign_writer(g.tenant_id, g.client_grant_id);
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      values (g.tenant_id, g.account_id, 'client', 'client_connected', 'client_grant', g.client_grant_id, 'committed');
  end if;
  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at) values
    (g.tenant_id, g.client_grant_id, 'access', decode(p ->> 'access', 'hex'), k.resource, g.epoch, v_now + interval '1 hour'),
    (g.tenant_id, g.client_grant_id, 'refresh', decode(p_refresh, 'hex'), k.resource, g.epoch, v_now + interval '30 days');
  perform access.audit_token(g, 'token_issued', p_kind);
  return jsonb_build_object('outcome', 'issued', 'scopes', to_jsonb(g.scopes));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What a person sees and decides
------------------------------------------------------------------------------------------------------------------------

-- Any program on the device, and whoever registers itself, can use the name of another client.
create function access.carries_over(p_identified_by text, p_only_this_device boolean) returns boolean
language sql immutable set search_path = pg_catalog, access, pg_temp
as $$ select p_identified_by in ('registered', 'metadata_document') and not p_only_this_device $$;

-- Reading and adding for each person, as the caller holds these rights now. A person without either is left out.
create function access.health_access(p_read uuid[], p_write uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', s.subject_id, 'read', r.can_read, 'add', r.can_add)
                            order by s.kind <> 'self', s.created_at, s.subject_id), '[]')
  from access.subject s
  cross join lateral (select s.subject_id = any (p_read) and s.subject_id = any (access.ctx_subjects('health.read')) as can_read,
                             s.subject_id = any (p_write) and s.subject_id = any (access.ctx_subjects('health.write')) as can_add) r
  where s.tenant_id = access.ctx_tenant() and s.subject_id = any (p_read || p_write) and (r.can_read or r.can_add)
$$;

create or replace function api.list_clients(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:listClients');
  return access.read_frame(jsonb_build_object('clients', (
    select coalesce(jsonb_agg(jsonb_build_object('id', g.client_grant_id, 'name', g.client_name, 'address', g.client_address,
        'identified_by', g.identified_by, 'only_this_device', g.only_this_device, 'scopes', g.scopes,
        'health', access.health_access(g.health_read_subject_ids, g.health_write_subject_ids),
        'connected_at', g.connected_at, 'last_used_at', g.last_used_at)
      order by g.connected_at desc, g.client_grant_id), '[]')
    from access.client_grant g
    where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.connected_at is not null
      and g.revoked_at is null)));
end $$;

create or replace function api.revoke_client(p jsonb) returns jsonb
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
    and g.connected_at is not null and g.revoked_at is null for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  v_at := access.end_client_grant(access.ctx_tenant(), v_grant, access.ctx_actor(), 'user');
  return jsonb_build_object('outcome', 'revoked', 'revoked_at', v_at, 'receipt_id',
    access.keep_receipt('revokeClient', p, jsonb_build_object('revoked_at', v_at)));
end $$;

-- p: request (digest of the signed request), client {ref, identified_by, only_this_device}, asked (scopes), ended
create or replace function api.describe_connection(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  c     constant jsonb := p -> 'client';
  v_own boolean;
  r     access.client_request;
begin
  perform access.require_route('rest:describeConnection');
  select x.* into r from access.client_request x where x.request_digest = decode(p ->> 'request', 'hex');
  if found then
    v_own := r.tenant_id = access.ctx_tenant() and r.account_id = access.ctx_actor();
    return access.read_frame(case when v_own
      then jsonb_build_object('state', 'answered', 'answered_at', r.answered_at, 'answer', r.answer)
      else '{"state": "ended"}' end);
  end if;
  if (p ->> 'ended')::boolean then return access.read_frame('{"state": "ended"}'); end if;
  return access.read_frame(jsonb_build_object(
    'state', 'open',
    'account', jsonb_build_object('id', access.ctx_actor(), 'name', (select s.display_alias from access.subject s
      where s.tenant_id = access.ctx_tenant() and s.kind = 'self' and s.managed_by_account_id = access.ctx_actor())),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('person', x.one - 'health', 'may_give_read', m.may_read, 'may_give_add', m.may_add)
                                order by x.i), '[]')
      from jsonb_array_elements(access.visible_people()) with ordinality x (one, i)
      cross join lateral (select p -> 'asked' ? 'aidar.health.read' and (x.one #>> '{health,read}')::boolean as may_read,
                                 p -> 'asked' ? 'aidar.health.write' and (x.one #>> '{health,write}')::boolean as may_add) m
      where m.may_read or m.may_add),
    'present', (
      select coalesce(jsonb_agg(jsonb_build_object('id', g.client_grant_id, 'connected_at', g.connected_at,
          'last_used_at', g.last_used_at, 'scopes', g.scopes,
          'health', access.health_access(g.health_read_subject_ids, g.health_write_subject_ids),
          'may_carry_over', access.carries_over(g.identified_by, g.only_this_device)
            and access.carries_over(c ->> 'identified_by', (c ->> 'only_this_device')::boolean))
        order by g.connected_at desc, g.client_grant_id), '[]')
      from access.client_grant g
      where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_ref = c ->> 'ref'
        and g.connected_at is not null and g.revoked_at is null)));
end $$;

-- The one answer of the signed-in person to one request. For an approval it issues the code that the client exchanges.
-- p: request, decision, client {ref, name, identified_by, address, redirect_host, only_this_device}, asked, scopes, health
-- [{person, read, add}], replaces, redirect_uri, code_challenge, resource, code
create or replace function api.approve_connection(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  c          constant jsonb := p -> 'client';
  v_now      timestamptz := ops.clock_now();
  v_tenant   uuid := access.ctx_tenant();
  v_actor    uuid := access.ctx_actor();
  v_approved boolean := p ->> 'decision' = 'approve';
  v_scopes   text[];
  v_read     uuid[];
  v_write    uuid[];
  v_path     jsonb;
  v_earlier  jsonb;
  v_lapsed   uuid;
  v_grant    uuid;
  o          access.client_grant;
begin
  perform access.require_route('rest:decideConnection');
  v_earlier := access.earlier_receipt('decideConnection', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier ->> 'answer' = 'refused' then return '{"outcome": "refused"}'; end if;
  if v_earlier is not null then
    -- The answer with the code was lost. The same grant gets a new code and the earlier ones end, until one was used.
    v_grant := (v_earlier ->> 'client_grant_id')::uuid;
    perform 1 from access.client_grant g
    where g.tenant_id = v_tenant and g.client_grant_id = v_grant and g.connected_at is null and g.revoked_at is null for update;
    if not found then return ops.issue('["request"]', 'issue.request_answered'); end if;
    update access.client_token k set revoked_at = v_now
    where k.tenant_id = v_tenant and k.client_grant_id = v_grant and k.kind = 'code' and k.revoked_at is null;
  else
    if exists (select 1 from access.client_request x where x.request_digest = decode(p ->> 'request', 'hex')) then
      return ops.issue('["request"]', 'issue.request_answered');
    end if;
    if v_approved then
      -- Locked, so that the end of the present access and this answer follow each other.
      if p ->> 'replaces' is not null then
        select g.* into o from access.client_grant g
        where g.tenant_id = v_tenant and g.account_id = v_actor and g.client_grant_id = (p ->> 'replaces')::uuid
          and g.client_ref = c ->> 'ref' and g.connected_at is not null and g.revoked_at is null
          and access.carries_over(g.identified_by, g.only_this_device)
          and access.carries_over(c ->> 'identified_by', (c ->> 'only_this_device')::boolean) for no key update;
        if not found then return ops.issue('["replaces"]', 'issue.not_allowed'); end if;
      end if;
      select array_agg(distinct x) into v_scopes from jsonb_array_elements_text(p -> 'scopes') x;
      if not 'aidar.context' = any (v_scopes) then return ops.issue('["scopes"]', 'issue.missing'); end if;
      -- Nothing outside the request and the access that it takes the place of.
      select jsonb_build_array('scopes', x.i - 1) into v_path
      from jsonb_array_elements_text(p -> 'scopes') with ordinality x (scope, i)
      where not p -> 'asked' ? x.scope and not x.scope = any (coalesce(o.scopes, '{}')) order by x.i limit 1;
      if found then return ops.issue(v_path, 'issue.not_allowed'); end if;
      select jsonb_build_array('health', h.i - 1, w.part) into v_path
      from jsonb_array_elements(p -> 'health') with ordinality h (one, i)
      cross join lateral (values
        (1, 'person', exists (select 1 from jsonb_array_elements(p -> 'health') with ordinality e (one, i)
                              where e.i < h.i and (e.one ->> 'person')::uuid = (h.one ->> 'person')::uuid)),
        (2, 'read', (h.one ->> 'read')::boolean and not p -> 'asked' ? 'aidar.health.read'
                    and not (h.one ->> 'person')::uuid = any (coalesce(o.health_read_subject_ids, '{}'))),
        (3, 'add', (h.one ->> 'add')::boolean and not p -> 'asked' ? 'aidar.health.write'
                   and not (h.one ->> 'person')::uuid = any (coalesce(o.health_write_subject_ids, '{}')))) w (n, part, wrong)
      where w.wrong order by h.i, w.n limit 1;
      if found then return ops.issue(v_path, 'issue.not_allowed'); end if;

      select coalesce(array_agg((h ->> 'person')::uuid) filter (where (h ->> 'read')::boolean), '{}'),
             coalesce(array_agg((h ->> 'person')::uuid) filter (where (h ->> 'add')::boolean), '{}') into v_read, v_write
      from jsonb_array_elements(p -> 'health') h;
      if 'aidar.review' = any (v_scopes) and cardinality(v_read) = 0 then return ops.issue('["health"]', 'issue.missing'); end if;
      if not v_read <@ access.ctx_subjects('health.read') or not v_write <@ access.ctx_subjects('health.write') then
        return '{"outcome": "denied"}';
      end if;
      v_scopes := v_scopes || case when cardinality(v_read) > 0 then '{aidar.health.read}'::text[] else '{}' end
                           || case when cardinality(v_write) > 0 then '{aidar.health.write}'::text[] else '{}' end;
      v_grant := gen_random_uuid();
    end if;

    -- The first answer wins, also over a second tab and another account. The other one waits here and then finds it.
    insert into access.client_request (request_digest, tenant_id, account_id, answer, client_grant_id)
      values (decode(p ->> 'request', 'hex'), v_tenant, v_actor, case when v_approved then 'approved' else 'refused' end, v_grant)
      on conflict do nothing;
    if not found then return ops.issue('["request"]', 'issue.request_answered'); end if;
    delete from access.client_request x where x.answered_at < v_now - interval '1 day';
    -- An access that was allowed and never connected ends when its code has ended and the request with it.
    for v_lapsed in
      select g.client_grant_id from access.client_grant g
      where g.tenant_id = v_tenant and g.account_id = v_actor and g.connected_at is null and g.revoked_at is null
        and g.created_at < v_now - interval '10 minutes'
        and not exists (select 1 from access.client_token k where k.tenant_id = g.tenant_id
          and k.client_grant_id = g.client_grant_id and k.revoked_at is null and k.expires_at > v_now)
      order by g.client_grant_id
    loop
      perform access.end_client_grant(v_tenant, v_lapsed, v_actor, 'never_connected');
    end loop;

    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      select v_tenant, v_actor, 'user', a.action, a.kind, v_grant, 'committed'
      from (values (true, 'client_allowed', 'client_grant'), (false, 'client_refused', 'client_request')) a (approved, action, kind)
      where a.approved = v_approved;
    perform access.keep_receipt('decideConnection', p, jsonb_strip_nulls(jsonb_build_object(
      'answer', case when v_approved then 'approved' else 'refused' end, 'client_grant_id', v_grant)));
    if not v_approved then return '{"outcome": "refused"}'; end if;

    insert into access.client_grant (tenant_id, client_grant_id, account_id, client_ref, client_name, identified_by, client_address,
        redirect_host, only_this_device, scopes, health_read_subject_ids, health_write_subject_ids, replaces)
      values (v_tenant, v_grant, v_actor, c ->> 'ref', c ->> 'name', c ->> 'identified_by', c ->> 'address',
        c ->> 'redirect_host', (c ->> 'only_this_device')::boolean, v_scopes, v_read, v_write, o.client_grant_id);
    insert into access.consent_event (tenant_id, client_grant_id, action, scopes, actor)
      values (v_tenant, v_grant, 'granted', v_scopes, v_actor);
  end if;
  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, redirect_uri, code_challenge, expires_at)
    select v_tenant, v_grant, 'code', decode(p ->> 'code', 'hex'), p ->> 'resource', g.epoch,
           p ->> 'redirect_uri', p ->> 'code_challenge', v_now + interval '2 minutes'
    from access.client_grant g where g.tenant_id = v_tenant and g.client_grant_id = v_grant;
  return '{"outcome": "approved"}';
end $$;

set local role aidar_ddl;
revoke create on schema access, api from aidar_ctx;
