-- Step W-03: the run protocol of an external operator over MCP. Context, submission, coverage, closing and receipts, the
-- scope of every tool, the designated writer of each function, and findings N3 and N5 of the foundation review.

------------------------------------------------------------------------------------------------------------------------
-- Tools, scopes and writers
------------------------------------------------------------------------------------------------------------------------

-- The tool catalogue of the API contract, section 07. ready is false until the step that builds the tool.
create function access.tools() returns table (tool text, scope text, writes boolean, ready boolean)
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  values
    ('get_context', 'aidar.context', false, true), ('get_receipt', 'aidar.context', false, true),
    ('get_event', 'aidar.context', false, true), ('search_records', 'aidar.search', false, false),
    ('knowledge_search', 'aidar.search', false, false), ('knowledge_expand', 'aidar.search', false, false),
    ('get_evidence_bundle', 'aidar.search', false, false), ('get_history', 'aidar.search', false, false),
    ('memory_recall', 'aidar.search', false, false), ('report_coverage', 'aidar.events.write', true, true),
    ('submit_event', 'aidar.events.write', true, true), ('memory_propose', 'aidar.events.write', true, false),
    ('claim_intake', 'aidar.intake', true, false), ('submit_findings', 'aidar.intake', true, false),
    ('submit_health_revision', 'aidar.health.write', true, false), ('list_pending_actions', 'aidar.effects', false, false),
    ('report_effect', 'aidar.effects', true, false), ('publish_brief', 'aidar.brief.write', true, false),
    ('close_run', 'aidar.brief.write', true, true), ('submit_meeting_claims', 'aidar.meetings.write', true, false),
    ('claim_review', 'aidar.review', true, false), ('get_review_evidence', 'aidar.review', false, false),
    ('submit_review_sections', 'aidar.review', true, false)
$$;
grant execute on function access.tools() to aidar_app, aidar_ctx;

-- The signed route decides as before. In addition a client needs the scope of the tool: a purpose that another scope
-- brings along opens no tool.
create or replace function access.require_route(variadic p_routes text[]) returns void language plpgsql stable
  set search_path = pg_catalog, access, pg_temp as $$
declare
  c       jsonb := access.ctx();
  v_route text := c ->> 'route';
begin
  if v_route is null then raise exception 'no request context' using errcode = 'AD001'; end if;
  if v_route <> all (p_routes) then raise exception 'route not served' using errcode = '42501'; end if;
  if c ->> 'kind' = 'client' and v_route <> 'mcp:connect' and not exists (
      select 1 from access.tools() t where 'mcp:' || t.tool = v_route and c -> 'scopes' ? t.scope) then
    raise exception 'scope not granted' using errcode = '42501';
  end if;
end $$;

-- One client for each function (TA MCP-03). The functions are the kinds of run in the contract.
create table access.writer_role (
  tenant_id       uuid not null,
  role            text not null check (role in ('mail_event', 'mail_slot', 'morning_brief')),
  client_grant_id uuid not null,
  assigned_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, role),
  foreign key (tenant_id, client_grant_id) references access.client_grant
);
create index writer_role_client on access.writer_role (tenant_id, client_grant_id);
select ops.register_table('access.writer_role', 'exported', p_reason => 'role names a function, not a right');
create policy ctx_read on access.writer_role for select to aidar_ctx using (true);
create policy ctx_insert on access.writer_role for insert to aidar_ctx with check (true);
create policy ctx_update on access.writer_role for update to aidar_ctx using (true) with check (true);
grant select, insert (tenant_id, role, client_grant_id, assigned_at), update (client_grant_id, assigned_at)
  on access.writer_role to aidar_ctx;

grant create on schema access, ops, api to aidar_ctx;
set local role aidar_ctx;

-- A newly connected client becomes the writer of each function that its scopes cover and that no connected client holds.
-- It never takes a function away from another client.
create function access.assign_writer(p_tenant uuid, p_grant uuid) returns void
language sql volatile set search_path = pg_catalog, access, pg_temp as $$
  with taken as (
    insert into access.writer_role as w (tenant_id, role, client_grant_id)
      select g.tenant_id, r.role, g.client_grant_id from access.client_grant g
      join (values ('mail_event', 'aidar.events.write'), ('mail_slot', 'aidar.events.write'),
                   ('morning_brief', 'aidar.brief.write')) r (role, scope) on r.scope = any (g.scopes)
      where g.tenant_id = p_tenant and g.client_grant_id = p_grant and g.revoked_at is null order by r.role
    on conflict (tenant_id, role) do update set client_grant_id = excluded.client_grant_id, assigned_at = ops.clock_now()
      where exists (select 1 from access.client_grant g where g.tenant_id = w.tenant_id
                      and g.client_grant_id = w.client_grant_id and g.revoked_at is not null)
    returning w.tenant_id, w.role, w.client_grant_id)
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    select t.tenant_id, g.account_id, 'user', 'writer_assigned', 'client_grant', t.client_grant_id, 'committed', t.role
    from taken t join access.client_grant g on g.tenant_id = t.tenant_id and g.client_grant_id = t.client_grant_id
$$;

create function access.ctx_writer_roles() returns text[]
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(array_agg(w.role order by w.role), '{}') from access.writer_role w
  where access.ctx_kind() = 'client' and w.tenant_id = access.ctx_tenant() and w.client_grant_id = access.ctx_principal()
$$;
grant execute on function access.ctx_writer_roles() to aidar_ddl, aidar_app;

create function access.ctx_role() returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp
as $$ select access.ctx() ->> 'role' $$;
grant execute on function access.ctx_role() to aidar_ddl, aidar_app;

-- Finding N3: an approval that is repeated ends the codes that the earlier answers carried, so one code is live.
create or replace function api.approve_connection(p jsonb) returns jsonb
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
    update access.client_token k set revoked_at = v_now
    where k.tenant_id = access.ctx_tenant() and k.client_grant_id = v_grant and k.kind = 'code' and k.revoked_at is null;
  else
    insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
      values (access.ctx_tenant(), access.ctx_actor(), p ->> 'client_ref', p ->> 'client_name', v_scopes, v_subjects)
      returning client_grant_id into v_grant;
    insert into access.consent_event (tenant_id, client_grant_id, action, scopes, actor)
      values (access.ctx_tenant(), v_grant, 'granted', v_scopes, access.ctx_actor());
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
      values (access.ctx_tenant(), access.ctx_actor(), 'user', 'client_connected', 'client_grant', v_grant, 'committed');
    perform access.assign_writer(access.ctx_tenant(), v_grant);
    perform access.keep_receipt('decideConnection', p, jsonb_build_object('client_grant_id', v_grant));
  end if;
  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, redirect_uri, code_challenge, expires_at)
    select access.ctx_tenant(), v_grant, 'code', decode(p ->> 'code', 'hex'), p ->> 'resource', g.epoch,
           p ->> 'redirect_uri', p ->> 'code_challenge', v_now + interval '2 minutes'
    from access.client_grant g where g.tenant_id = access.ctx_tenant() and g.client_grant_id = v_grant;
  return '{"outcome": "approved"}';
end $$;

-- Finding N5 (TA SAFE-02): every token that is issued, refused or revoked leaves an audit row, as long as it is known to
-- which workspace it belongs. The reason says which kind of value was presented, never the value.
create function access.audit_token(g access.client_grant, p_action text, p_kind text) returns void
language sql volatile set search_path = pg_catalog, access, pg_temp as $$
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
  values (g.tenant_id, g.account_id, 'client', p_action, 'client_grant', g.client_grant_id,
          case p_action when 'token_refused' then 'denied' else 'committed' end, p_kind)
$$;

create or replace function access.issue_tokens(p jsonb, p_kind text, p_verifier text, p_refresh text) returns jsonb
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

  insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at) values
    (g.tenant_id, g.client_grant_id, 'access', decode(p ->> 'access', 'hex'), k.resource, g.epoch, v_now + interval '1 hour'),
    (g.tenant_id, g.client_grant_id, 'refresh', decode(p_refresh, 'hex'), k.resource, g.epoch, v_now + interval '30 days');
  perform access.audit_token(g, 'token_issued', p_kind);
  return jsonb_build_object('outcome', 'issued', 'scopes', to_jsonb(g.scopes));
end $$;

create or replace function access.revoke_token(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  g access.client_grant;
  k access.client_token;
begin
  select t.* into k from access.client_token t where t.verifier = decode(p ->> 'token', 'hex');
  select x.* into g from access.client_grant x
  where x.tenant_id = k.tenant_id and x.client_grant_id = k.client_grant_id and x.client_ref = p ->> 'client_ref';
  if g.client_grant_id is null then return '{}'; end if;
  if k.kind = 'refresh' then
    perform access.end_client_grant(g.tenant_id, g.client_grant_id, g.account_id, 'client');
  elsif k.kind = 'access' then
    update access.client_token t set revoked_at = ops.clock_now()
    where t.tenant_id = k.tenant_id and t.token_id = k.token_id and t.revoked_at is null;
    if found then perform access.audit_token(g, 'token_revoked', 'access'); end if;
  end if;
  return '{}';
end $$;

-- A refusal ends its transaction, and an audit row in it would go with it. So the Worker reports the refusal of a known
-- caller in a second one. p: action, the name of the route or tool as the contract knows it.
create function api.record_denial(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('rest:checkOnly', 'mcp:connect');
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, outcome, reason_code)
    values (access.ctx_tenant(), access.ctx_actor(), access.ctx_kind(), 'access_denied', p ->> 'action', 'denied', 'forbidden');
  return '{}';
end $$;
grant execute on function api.record_denial(jsonb) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, ops, api from aidar_ctx;

-- Tokens come and go every hour and a refused call changes nothing, so neither ends a snapshot that a person looks at.
drop trigger advance_clock on ops.audit_event;
create constraint trigger advance_clock after insert on ops.audit_event deferrable initially deferred for each row
  when (new.action not in ('token_issued', 'token_refused', 'token_revoked', 'access_denied'))
  execute function ops.advance_clock();

------------------------------------------------------------------------------------------------------------------------
-- Sources and runs
------------------------------------------------------------------------------------------------------------------------

-- Which function reads a source: a source that announces each message belongs to the event operator, any other to the
-- slot operator. Null when the caller may not know of the source.
create function source.operator_role(p_connection uuid) returns text
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select case when exists (select 1 from source.coverage v where v.connection_id = c.connection_id and v.mode = 'event')
    then 'mail_event' else 'mail_slot' end
  from source.connection c where c.connection_id = p_connection and c.state <> 'removed'
$$;

-- A failed message of an event source is one open line, and the number on the source is the number of those lines. So it
-- falls when the message is read later and also when a person closes the line. The folder class is the object kind.
-- The row is locked in a statement of its own, so that the count sees what the writer before has committed.
create function source.count_failures() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  perform 1 from source.coverage v where v.tenant_id = new.tenant_id and v.connection_id = new.connection_id
    and v.folder_class = new.object_kind for update;
  update source.coverage v set open_failures = (select count(*) from ops.exception e where e.tenant_id = v.tenant_id
    and e.connection_id = v.connection_id and e.object_kind = v.folder_class and e.state = 'open' and e.kind in ('failed_read', 'held_read', 'partial_read'))
  where v.tenant_id = new.tenant_id and v.connection_id = new.connection_id and v.folder_class = new.object_kind and v.mode = 'event';
  return null;
end $$;
create trigger count_failures after insert or update of state on ops.exception for each row
  when (new.connection_id is not null and new.kind in ('failed_read', 'held_read', 'partial_read'))
  execute function source.count_failures();

alter table ops.run add column outputs jsonb;               -- the delivery evidence that the closing named
create unique index run_identity on ops.run (tenant_id, kind, slot_local_date, slot_local_time) nulls not distinct
  where origin = 'operator';
grant update (outputs) on ops.run to aidar_app;
grant select (outputs) on ops.run to aidar_export;

-- One problem of one input field, in the shape of the contract.
create function ops.issue(p_path jsonb, p_reason text) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('outcome', 'invalid', 'issues', jsonb_build_array(jsonb_build_object('path', p_path, 'reason', p_reason)))
$$;

------------------------------------------------------------------------------------------------------------------------
-- The tools
------------------------------------------------------------------------------------------------------------------------

create function api.get_context(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now    timestamptz := ops.clock_now();
  v_zone   text;
  v_scopes jsonb;
  v_roles  text[];
  v_rules  jsonb;
begin
  perform access.require_route('mcp:get_context');
  v_zone := access.ctx_zone();
  select coalesce(jsonb_agg(s order by s), '[]') into v_scopes from jsonb_array_elements_text(access.ctx() -> 'scopes') s;
  v_roles := access.ctx_writer_roles();
  -- The sources that this client reads for Aidar. Aidar reads a drive itself.
  select coalesce(jsonb_agg(jsonb_build_object('binding', c.connection_id, 'source_alias', c.account_alias, 'folder_class', v.folder_class,
      'verified_through', v.verified_through, 'position', v.range_marker, 'mode', v.mode, 'slots', v.slot_times, 'from', v.slots_from,
      'grace', v.grace_minutes) order by c.account_alias, v.folder_class), '[]') into v_rules
  from source.connection c join source.coverage v on v.connection_id = c.connection_id
  where c.state = 'active' and c.kind in ('mail', 'calendar') and v.mode <> 'not_connected' and source.operator_role(c.connection_id) = any (v_roles);
  return ops.frame(v_now, jsonb_build_object(
    'contract', 'aidar.v1', 'actor_role', case access.ctx_role() when 'owner' then 'owner' else 'member' end, 'scopes', v_scopes,
    'subjects', (select coalesce(jsonb_agg(distinct s order by s), '[]') from unnest(access.ctx_subjects('health.read') || access.ctx_subjects('health.write')) s),
    -- It changes with every rule that the client works by, and never with progress.
    'policy_digest', encode(sha256(convert_to(jsonb_build_array(v_zone, v_scopes, v_roles, access.ctx_subjects('health.read'), access.ctx_subjects('health.write'),
      (select jsonb_agg(x - 'verified_through' - 'position') from jsonb_array_elements(v_rules) x))::text, 'utf8')), 'hex'),
    'capabilities', (select jsonb_object_agg(t.tool, case when t.ready and v_scopes ? t.scope and case t.tool
        when 'submit_event' then v_roles && '{mail_event,mail_slot}' when 'report_coverage' then v_roles && '{mail_event,mail_slot}'
        when 'close_run' then cardinality(v_roles) > 0 else true end then 'available' else 'blocked' end) from access.tools() t),
    'writer_roles', v_roles,
    'expected_slots', (select coalesce(jsonb_agg(jsonb_build_object('slot', format('mail_slot:%s:%s', (v_now at time zone v_zone)::date, s.at),
        'local_time', s.at, 'zone', v_zone) order by s.at), '[]')
      from (select distinct left(t, 5) as at from jsonb_array_elements(v_rules) x, jsonb_array_elements_text(x -> 'slots') t) s),
    'boundaries', (select coalesce(jsonb_agg(x - '{mode,slots,from,grace}'::text[]), '[]') from jsonb_array_elements(v_rules) x)));
end $$;

-- p: lookup with request_key or receipt_id. Only what this client itself has written.
create function api.get_receipt(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare r ops.receipt;
begin
  perform access.require_route('mcp:get_receipt');
  select * into r from ops.receipt x where x.tenant_id = access.ctx_tenant() and x.principal_id = access.ctx_principal()
    and (x.request_key = p -> 'lookup' ->> 'request_key' or x.receipt_id::text = p -> 'lookup' ->> 'receipt_id')
  order by x.committed_at desc limit 1;
  if not found then return '{"outcome": "not_found"}'; end if;
  return ops.frame(ops.clock_now(), jsonb_build_object('receipt_id', r.receipt_id, 'request_key', r.request_key, 'operation', r.operation,
    'code', upper(r.outcome), 'committed_at', r.committed_at, 'result', r.result));
end $$;

-- The submission itself is unchanged. In front of it stands the rule that one client writes for each function.
alter function api.submit_event(jsonb) set schema life;
alter function life.submit_event(jsonb) rename to record_event;
alter function life.record_event(jsonb) set search_path = pg_catalog, life, pg_temp;
create function api.submit_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_roles text[];
  v_role  text;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  if access.ctx_kind() = 'client' then
    v_roles := access.ctx_writer_roles();
    select source.operator_role(c.connection_id) into v_role from source.connection c where c.connection_id::text = p -> 'input' -> 'source' ->> 'binding';
    if not v_roles && '{mail_event,mail_slot}' or v_role <> all (v_roles) then
      perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
      return '{"outcome": "denied"}';
    end if;
  end if;
  return life.record_event(p);
end $$;

-- p: request_key, fingerprint, input. What an operator read in one folder class, also when the read failed.
create function api.report_coverage(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_coverage';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_roles   text[];
  v_outcome text := i ->> 'outcome';
  v_read    timestamptz := (i ->> 'read_at')::timestamptz;
  v_start   timestamptz := (i -> 'interval' ->> 'start')::timestamptz;
  v_end     timestamptz := (i -> 'interval' ->> 'end')::timestamptz;
  v_range   boolean := i -> 'report' ->> 'mode' = 'range';
  v_from    text := i -> 'report' ->> 'start_position';
  v_date    date := (i -> 'trigger' -> 'slot' ->> 'local_date')::date;
  v_time    time := (i -> 'trigger' -> 'slot' ->> 'local_time')::time;
  v_ref     text := coalesce(i -> 'report' ->> 'message_ref', i -> 'trigger' ->> 'event_ref');
  v_earlier jsonb;
  v_entry   jsonb;
  v_key     text;
  c source.connection;
  v source.coverage;
begin
  perform access.require_route('mcp:report_coverage');
  v_roles := access.ctx_writer_roles();
  if not v_roles && '{mail_event,mail_slot}' then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  select * into c from source.connection x where x.account_alias = i ->> 'source_alias' and x.state <> 'removed';
  if c.kind in ('mail', 'calendar') and source.operator_role(c.connection_id) <> all (v_roles) then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  elsif c.kind not in ('mail', 'calendar') then
    return ops.issue('["source_alias"]', 'issue.not_allowed');   -- Aidar itself reports what it read in a drive
  elsif c.state <> 'active' then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  end if;
  select * into v from source.coverage x where x.connection_id = c.connection_id and x.folder_class = i ->> 'folder_class'
    and x.mode <> 'not_connected' for update;
  if not found then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;

  v_zone := access.ctx_zone();
  -- A boundary in the future would hide the slots that nobody has read yet.
  if v_read > v_now + interval '5 minutes' then return ops.issue('["read_at"]', 'issue.out_of_range'); end if;
  if v_end > v_read or v_end < v_start then return ops.issue('["interval", "end"]', 'issue.out_of_range'); end if;
  if v_time is not null and (v.mode <> 'slot' or v_time <> all (v.slot_times)
      or (v_date + v_time) at time zone v_zone not between v.slots_from and v_now) then
    return ops.issue('["trigger", "slot"]', 'issue.not_allowed');
  end if;
  if v_outcome = 'completed' and v_range and v_end is null then return ops.issue('["interval"]', 'issue.missing'); end if;
  if v_outcome = 'completed' and not v_range and i -> 'report' ->> 'message_ref' is null then
    return ops.issue('["report", "message_ref"]', 'issue.missing');
  end if;

  if v.mode = 'event' then
    if v_outcome = 'completed' then
      update ops.exception x set state = 'resolved', closed_at = v_now, closed_reason = 'completed_later'
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read');
    else
      update ops.exception x set last_seen = v_now
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read');
      if not found then
        insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, next_action, health_subject_id)
          values (access.ctx_tenant(), v_outcome || '_read', v.folder_class, c.connection_id, v_ref, 'read_again', c.health_subject_id);
      end if;
    end if;
  end if;

  -- The boundary moves only when nothing can lie between it and what was read: the range starts at the stored position,
  -- or it has no position and starts in time at or before the boundary, or it is the first one.
  if v_outcome = 'completed' and v_range and (v.verified_through is null and v.range_marker is null
      or v_from = v.range_marker or v_from is null and v_start <= v.verified_through) then
    update source.coverage x set verified_through = greatest(x.verified_through, v_end), range_marker = i -> 'report' ->> 'end_position'
    where x.connection_id = c.connection_id and x.folder_class = v.folder_class;
  end if;
  update source.coverage x set
    last_outcome = case when x.last_outcome_at > v_read then x.last_outcome else v_outcome end,
    last_outcome_at = greatest(x.last_outcome_at, v_read),
    last_event_at = case when v.mode = 'event' then greatest(x.last_event_at, v_read) else x.last_event_at end
  where x.connection_id = c.connection_id and x.folder_class = v.folder_class returning * into v;

  -- What the run has read so far: the latest report of each folder of a slot, or the sums of the single messages of a day.
  -- A source of one person's health is left out, because the row of the run is shared by all sources.
  if c.health_subject_id is null then
    v_key := c.connection_id || '/' || v.folder_class;
    insert into ops.run as r (tenant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
      values (access.ctx_tenant(), 'personal', case when v_time is null then 'mail_event' else 'mail_slot' end,
              case when v_time is null then 'event' else 'schedule' end, 'operator', coalesce(v_date, (v_read at time zone v_zone)::date), v_time, v_zone)
      on conflict do nothing;
    select coalesce(r.coverage -> v_key, '{}') into v_entry from ops.run r where r.origin = 'operator'
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time for update;
    if v_time is null then
      select v_entry || jsonb_object_agg(k.key, k.value::bigint + coalesce((v_entry ->> k.key)::bigint, 0))
          || jsonb_build_object('reports', coalesce((v_entry ->> 'reports')::bigint, 0) + 1) into v_entry from jsonb_each_text(i -> 'counts') k;
    else
      v_entry := i -> 'counts' || jsonb_build_object('outcome', v_outcome, 'read_at', v_read);
    end if;
    update ops.run r set coverage = coalesce(r.coverage, '{}') || jsonb_build_object(v_key, v_entry) where r.origin = 'operator'
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time;
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', v_outcome, c.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('source_alias', c.account_alias,
    'folder_class', v.folder_class, 'verified_through', v.verified_through, 'last_outcome', v.last_outcome, 'open_failures', v.open_failures), c.health_subject_id);
end $$;

-- p: request_key, fingerprint, input. A run is closed once. What is missing stays visible in its state.
create function api.close_run(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'close_run';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_kind    text := i -> 'run' ->> 'kind';
  v_date    date := (i -> 'run' ->> 'local_date')::date;
  v_time    time := (i -> 'run' ->> 'local_time')::time;
  v_earlier jsonb;
  v_whole   boolean;
  r ops.run;
begin
  perform access.require_route('mcp:close_run');
  if v_kind <> all (access.ctx_writer_roles()) then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  v_zone := access.ctx_zone();
  if v_kind = 'mail_slot' and v_time is null then return ops.issue('["run", "local_time"]', 'issue.missing'); end if;
  if (v_date + coalesce(v_time, '00:00')) at time zone v_zone > v_now then return ops.issue('["run", "local_date"]', 'issue.out_of_range'); end if;
  if v_kind = 'mail_slot' and access.ctx_allows('source.read') and not exists (
      select 1 from source.coverage v where v.mode = 'slot' and v_time = any (v.slot_times)) then
    return ops.issue('["run", "local_time"]', 'issue.not_allowed');
  end if;
  if exists (select 1 from jsonb_each_text(i -> 'evidence') e where e.value::timestamptz > v_now + interval '5 minutes') then
    return ops.issue('["evidence"]', 'issue.out_of_range');
  end if;

  insert into ops.run (tenant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
    values (access.ctx_tenant(), 'personal', v_kind, case v_kind when 'mail_event' then 'event' else 'schedule' end, 'operator', v_date, v_time, v_zone)
    on conflict do nothing;
  select * into strict r from ops.run x where x.origin = 'operator' and x.kind = v_kind and x.slot_local_date = v_date
    and x.slot_local_time is not distinct from v_time for update;
  if r.ended_at is not null then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;

  -- Without the right to see the sources nothing shows that all of them were read.
  v_whole := access.ctx_allows('source.read') and case v_kind
    when 'mail_slot' then not exists (select 1 from source.coverage v join source.connection c on c.connection_id = v.connection_id
      where c.state = 'active' and c.kind in ('mail', 'calendar') and v.mode = 'slot' and v_time = any (v.slot_times)
        and r.coverage -> (c.connection_id || '/' || v.folder_class) ->> 'outcome' is distinct from 'completed')
    when 'mail_event' then not exists (select 1 from source.coverage v where v.mode = 'event' and v.open_failures > 0)
    else false end;                                          -- PA-03 stores the edition that a brief is closed against
  update ops.run x set ended_at = v_now, status = case when v_whole then 'complete' else 'partial' end, outputs = i -> 'evidence' where x.run_id = r.run_id;
  perform ops.audit(c_operation, 'run', r.run_id, 'committed', v_kind);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('run_id', r.run_id, 'state', case when v_whole then 'closed' else 'closed_with_gaps' end));
end $$;

grant execute on function source.operator_role(uuid), source.count_failures(), ops.issue(jsonb, text), life.record_event(jsonb),
  api.get_context(jsonb), api.get_receipt(jsonb), api.submit_event(jsonb), api.report_coverage(jsonb), api.close_run(jsonb) to aidar_app;
