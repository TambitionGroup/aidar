-- Step F-04, follow-up: the designated writer of a function (Data Design 06, rows A-38 and A-39 of the architecture track).
-- A function belongs to one account. The person names its writer, moves it or leaves it open, and a move is complete when it
-- is answered. A run belongs to the client that made it.

alter table access.writer_role rename column role to function;
alter table access.writer_role rename column assigned_at to set_at;
alter table access.writer_role no force row level security;
alter table access.client_grant no force row level security;
alter table access.membership no force row level security;     -- the check of the new foreign key reads it as the owner
alter table access.writer_role
  add column account_id uuid,
  add column left_open boolean not null default false,
  add column row_version integer not null default 1,
  add column set_by text not null default 'connection' check (set_by in ('person', 'connection')),
  alter column client_grant_id drop not null,
  drop constraint writer_role_role_check,
  add constraint writer_function check (function in ('mail_event', 'mail_slot', 'morning_brief', 'effects'));
update access.writer_role w set account_id = g.account_id, client_grant_id = case when g.revoked_at is null then g.client_grant_id end
from access.client_grant g where (g.tenant_id, g.client_grant_id) = (w.tenant_id, w.client_grant_id);
alter table access.writer_role
  drop constraint writer_role_pkey,
  add primary key (tenant_id, account_id, function),
  add foreign key (tenant_id, account_id) references access.membership,
  add constraint left_open_has_no_writer check (not left_open or client_grant_id is null);
alter table access.writer_role force row level security;
alter table access.client_grant force row level security;
alter table access.membership force row level security;
-- The key changed, and the register and the trigger of deleted rows name it.
update ops.export_object set key_columns = '{tenant_id,account_id,function}' where table_name = 'access.writer_role'::regclass;
drop trigger bury on access.writer_role;
create trigger bury after delete on access.writer_role for each row execute function ops.bury_row('tenant_id', 'account_id', 'function');
grant insert (account_id, left_open, row_version, set_by), update (left_open, row_version, set_by) on access.writer_role to aidar_ctx;
grant select (account_id, left_open, row_version, set_by) on access.writer_role to aidar_export;

-- The run of an operator names its account and its client. Two accounts, or two clients one after the other, never share one.
alter table ops.run
  add column owner_account_id uuid,
  add column client_grant_id uuid,
  add foreign key (tenant_id, owner_account_id) references access.membership,
  add foreign key (tenant_id, client_grant_id) references access.client_grant;
create index run_client on ops.run (tenant_id, client_grant_id) where client_grant_id is not null;
create index run_owner on ops.run (tenant_id, owner_account_id) where owner_account_id is not null;
drop index ops.run_identity;
create unique index run_identity on ops.run (tenant_id, client_grant_id, kind, slot_local_date, slot_local_time) nulls not distinct
  where origin = 'operator' and client_grant_id is not null;
grant select (owner_account_id, client_grant_id), insert (owner_account_id, client_grant_id) on ops.run to aidar_app;
grant select (owner_account_id, client_grant_id) on ops.run to aidar_export;

-- The scope of close_run follows the function of the run, so either scope opens the tool and the writer rule decides.
create or replace function access.tools() returns table (tool text, scope text, writes boolean, ready boolean)
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  values
    ('get_context', 'aidar.context', false, true), ('get_receipt', 'aidar.context', false, true),
    ('get_event', 'aidar.context', false, true), ('search_records', 'aidar.search', false, false),
    ('knowledge_search', 'aidar.search', false, false), ('knowledge_expand', 'aidar.search', false, false),
    ('get_evidence_bundle', 'aidar.search', false, false), ('get_history', 'aidar.search', false, true),
    ('memory_recall', 'aidar.search', false, false), ('report_coverage', 'aidar.events.write', true, true),
    ('submit_event', 'aidar.events.write', true, true), ('memory_propose', 'aidar.events.write', true, false),
    ('claim_intake', 'aidar.intake', true, false), ('submit_findings', 'aidar.intake', true, false),
    ('submit_health_revision', 'aidar.health.write', true, false), ('list_pending_actions', 'aidar.effects', false, false),
    ('report_effect', 'aidar.effects', true, false), ('publish_brief', 'aidar.brief.write', true, false),
    ('close_run', 'aidar.events.write', true, true), ('close_run', 'aidar.brief.write', true, true),
    ('submit_meeting_claims', 'aidar.meetings.write', true, false),
    ('claim_review', 'aidar.review', true, false), ('get_review_evidence', 'aidar.review', false, false),
    ('submit_review_sections', 'aidar.review', true, false)
$$;

grant create on schema access, api to aidar_ctx;
set local role aidar_ctx;

create function access.writer_functions() returns table (n integer, function text, scope text)
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  values (1, 'mail_event', 'aidar.events.write'), (2, 'mail_slot', 'aidar.events.write'),
         (3, 'morning_brief', 'aidar.brief.write'), (4, 'effects', 'aidar.effects')
$$;

-- A client that has just connected takes each function that it covers and that nobody holds. It never takes one from
-- another client, and never one that the person left open.
create or replace function access.assign_writer(p_tenant uuid, p_grant uuid) returns void
language sql volatile set search_path = pg_catalog, access, pg_temp as $$
  with taken as (
    insert into access.writer_role as w (tenant_id, account_id, function, client_grant_id)
      select g.tenant_id, g.account_id, f.function, g.client_grant_id
      from access.client_grant g join access.writer_functions() f on f.scope = any (g.scopes)
      where g.tenant_id = p_tenant and g.client_grant_id = p_grant and g.connected_at is not null and g.revoked_at is null
      order by f.function
    on conflict (tenant_id, account_id, function) do update
      set client_grant_id = excluded.client_grant_id, row_version = w.row_version + 1, set_by = 'connection', set_at = ops.clock_now()
      where w.client_grant_id is null and not w.left_open
    returning w.tenant_id, w.account_id, w.function, w.client_grant_id)
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    select t.tenant_id, t.account_id, 'user', 'writer_assigned', 'client_grant', t.client_grant_id, 'committed', t.function from taken t
$$;

-- Whatever ends an access frees its functions in the same transaction.
create function access.free_writer() returns trigger
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
begin
  perform 1 from access.writer_role w where w.tenant_id = new.tenant_id and w.client_grant_id = new.client_grant_id
    order by w.function for update;
  update access.writer_role w set client_grant_id = null, row_version = w.row_version + 1, set_by = 'connection', set_at = ops.clock_now()
    where w.tenant_id = new.tenant_id and w.client_grant_id = new.client_grant_id;
  return null;
end $$;
grant execute on function access.free_writer() to aidar_ddl;   -- who makes the trigger

create or replace function access.ctx_writer_roles() returns text[]
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select coalesce(array_agg(w.function order by w.function), '{}') from access.writer_role w
  where access.ctx_kind() = 'client' and w.tenant_id = access.ctx_tenant() and w.client_grant_id = access.ctx_principal()
$$;

-- In front of every write of a function. The share lock lets a move wait for this write, and this write for a move.
create function access.hold_writer(p_function text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog, access, pg_temp as $$
begin
  perform 1 from access.writer_role w
  where access.ctx_kind() = 'client' and w.tenant_id = access.ctx_tenant() and w.account_id = access.ctx_actor()
    and w.function = p_function and w.client_grant_id = access.ctx_principal() for share;
  return found;
end $$;
grant execute on function access.hold_writer(text) to aidar_app;

create function access.writers() returns jsonb
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select jsonb_agg(jsonb_build_object('function', f.function, 'client', w.client_grant_id, 'left_open', coalesce(w.left_open, false),
      'since', w.set_at, 'version', coalesce(w.row_version, 0), 'can_write', (
        select coalesce(jsonb_agg(g.client_grant_id order by g.client_grant_id), '[]') from access.client_grant g
        where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.connected_at is not null
          and g.revoked_at is null and f.scope = any (g.scopes))) order by f.n)
  from access.writer_functions() f
  left join access.writer_role w on w.tenant_id = access.ctx_tenant() and w.account_id = access.ctx_actor() and w.function = f.function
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
      and g.revoked_at is null),
    'writers', access.writers()));
end $$;

-- p: request_key, fingerprint, function, client (a grant, or null to leave the function open), expected_version
create function api.set_writer(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now      timestamptz := ops.clock_now();
  v_function text := p ->> 'function';
  v_client   uuid;
  v_scopes   text[];
  v_earlier  jsonb;
  v_result   jsonb;
  w          access.writer_role;
begin
  perform access.require_route('rest:setWriter');
  v_earlier := access.earlier_receipt('setWriter', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_build_object('outcome', 'replay', 'data', v_earlier); end if;

  if p ->> 'client' is not null then
    -- The grant before the function, as when an access ends.
    select g.client_grant_id, g.scopes into v_client, v_scopes from access.client_grant g
    where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_grant_id::text = p ->> 'client'
      and g.connected_at is not null and g.revoked_at is null for share;
    if not found then return '{"outcome": "not_found"}'; end if;
    if not exists (select 1 from access.writer_functions() f where f.function = v_function and f.scope = any (v_scopes)) then
      return ops.issue('["client"]', 'issue.scope_missing');
    end if;
  end if;
  insert into access.writer_role (tenant_id, account_id, function, row_version)
    values (access.ctx_tenant(), access.ctx_actor(), v_function, 0) on conflict do nothing;
  select * into strict w from access.writer_role x
  where x.tenant_id = access.ctx_tenant() and x.account_id = access.ctx_actor() and x.function = v_function for update;
  if w.row_version <> (p ->> 'expected_version')::integer then
    return jsonb_build_object('outcome', 'stale_version', 'current',
      jsonb_build_object('row_version', w.row_version, 'fields', jsonb_build_object('client', w.client_grant_id)));
  end if;
  update access.writer_role x set client_grant_id = v_client, left_open = v_client is null, row_version = w.row_version + 1,
    set_by = 'person', set_at = v_now
  where x.tenant_id = w.tenant_id and x.account_id = w.account_id and x.function = w.function;
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    values (w.tenant_id, w.account_id, 'user', 'writer_set', 'client_grant', v_client, 'committed', v_function);
  v_result := jsonb_build_object('function', v_function, 'client', v_client, 'version', w.row_version + 1, 'committed_at', v_now);
  return jsonb_build_object('outcome', 'committed',
    'data', v_result || jsonb_build_object('receipt_id', access.keep_receipt('setWriter', p, v_result)));
end $$;
grant execute on function api.set_writer(jsonb) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, api from aidar_ctx;
create trigger free_writer after update of revoked_at on access.client_grant for each row
  when (old.revoked_at is null and new.revoked_at is not null) execute function access.free_writer();

------------------------------------------------------------------------------------------------------------------------
-- The tools of an operator, for the sources of its own account
------------------------------------------------------------------------------------------------------------------------

create or replace function api.get_context(p jsonb) returns jsonb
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
  where c.state = 'active' and c.owner_account_id = access.ctx_actor() and c.kind in ('mail', 'calendar') and v.mode <> 'not_connected' and source.operator_role(c.connection_id) = any (v_roles);
  return ops.frame(v_now, jsonb_build_object(
    'contract', 'aidar.v1', 'actor_role', case access.ctx_role() when 'owner' then 'owner' else 'member' end, 'scopes', v_scopes,
    'subjects', (select coalesce(jsonb_agg(distinct s order by s), '[]') from unnest(access.ctx_subjects('health.read') || access.ctx_subjects('health.write')) s),
    -- It changes with every rule that the client works by, and never with progress.
    'policy_digest', encode(sha256(convert_to(jsonb_build_array(v_zone, v_scopes, v_roles, access.ctx_subjects('health.read'), access.ctx_subjects('health.write'),
      (select jsonb_agg(x - 'verified_through' - 'position') from jsonb_array_elements(v_rules) x))::text, 'utf8')), 'hex'),
    'capabilities', (select jsonb_object_agg(t.tool, case when t.ready and case t.tool
        when 'submit_event' then v_roles && '{mail_event,mail_slot}' when 'report_coverage' then v_roles && '{mail_event,mail_slot}'
        when 'close_run' then v_roles && '{mail_event,mail_slot,morning_brief}' else true end then 'available' else 'blocked' end)
      from (select x.tool, bool_or(x.ready and v_scopes ? x.scope) as ready from access.tools() x group by x.tool) t),
    'writer_roles', v_roles,
    'expected_slots', (select coalesce(jsonb_agg(jsonb_build_object('slot', format('mail_slot:%s:%s', (v_now at time zone v_zone)::date, s.at),
        'local_time', s.at, 'zone', v_zone) order by s.at), '[]')
      from (select distinct left(t, 5) as at from jsonb_array_elements(v_rules) x, jsonb_array_elements_text(x -> 'slots') t) s),
    'boundaries', (select coalesce(jsonb_agg(x - '{mode,slots,from,grace}'::text[]), '[]') from jsonb_array_elements(v_rules) x)));
end $$;

create or replace function api.submit_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_binding constant text := p -> 'input' -> 'source' ->> 'binding';
  v_role    text;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  if access.ctx_kind() = 'client' then
    if not access.ctx_writer_roles() && '{mail_event,mail_slot}' then
      perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
      return '{"outcome": "denied"}';
    end if;
    -- A function belongs to one account. A source of another member is no source of this client.
    if exists (select 1 from source.connection c where c.connection_id::text = v_binding and c.owner_account_id <> access.ctx_actor()) then
      perform ops.audit('submit_event', 'connection', null, 'denied', 'not_found');
      return '{"outcome": "not_found"}';
    end if;
    select source.operator_role(c.connection_id) into v_role from source.connection c where c.connection_id::text = v_binding;
    if v_role is not null and not access.hold_writer(v_role) then
      perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
      return '{"outcome": "denied"}';
    end if;
  end if;
  return life.record_event(p);
end $$;

create or replace function api.report_coverage(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_coverage';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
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
  if not access.ctx_writer_roles() && '{mail_event,mail_slot}' then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  select * into c from source.connection x where x.account_alias = i ->> 'source_alias' and x.state <> 'removed'
    and x.owner_account_id = access.ctx_actor();                -- a function belongs to one account
  if c.kind in ('mail', 'calendar') and not access.hold_writer(source.operator_role(c.connection_id)) then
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
    insert into ops.run as r (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
      values (access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), 'personal', case when v_time is null then 'mail_event' else 'mail_slot' end,
              case when v_time is null then 'event' else 'schedule' end, 'operator', coalesce(v_date, (v_read at time zone v_zone)::date), v_time, v_zone)
      on conflict do nothing;
    select coalesce(r.coverage -> v_key, '{}') into v_entry from ops.run r where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time for update;
    if v_time is null then
      select v_entry || jsonb_object_agg(k.key, k.value::bigint + coalesce((v_entry ->> k.key)::bigint, 0))
          || jsonb_build_object('reports', coalesce((v_entry ->> 'reports')::bigint, 0) + 1) into v_entry from jsonb_each_text(i -> 'counts') k;
    else
      v_entry := i -> 'counts' || jsonb_build_object('outcome', v_outcome, 'read_at', v_read);
    end if;
    update ops.run r set coverage = coalesce(r.coverage, '{}') || jsonb_build_object(v_key, v_entry) where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time;
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', v_outcome, c.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('source_alias', c.account_alias,
    'folder_class', v.folder_class, 'verified_through', v.verified_through, 'last_outcome', v.last_outcome, 'open_failures', v.open_failures), c.health_subject_id);
end $$;

create or replace function api.close_run(p jsonb) returns jsonb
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
  if not access.hold_writer(v_kind) then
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
      select 1 from source.coverage v join source.connection c on c.connection_id = v.connection_id
      where c.owner_account_id = access.ctx_actor() and v.mode = 'slot' and v_time = any (v.slot_times)) then
    return ops.issue('["run", "local_time"]', 'issue.not_allowed');
  end if;
  if exists (select 1 from jsonb_each_text(i -> 'evidence') e where e.value::timestamptz > v_now + interval '5 minutes') then
    return ops.issue('["evidence"]', 'issue.out_of_range');
  end if;

  -- What an earlier client of the account began is not this one's to close. It stays without closure and is shown so.
  if exists (select 1 from ops.run x where x.origin = 'operator' and x.kind = v_kind and x.slot_local_date = v_date
        and x.slot_local_time is not distinct from v_time and x.owner_account_id = access.ctx_actor()
      having not bool_or(x.client_grant_id = access.ctx_principal())) then
    perform ops.audit(c_operation, 'run', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;
  insert into ops.run (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
    values (access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), 'personal', v_kind, case v_kind when 'mail_event' then 'event' else 'schedule' end, 'operator', v_date, v_time, v_zone)
    on conflict do nothing;
  select * into strict r from ops.run x where x.origin = 'operator' and x.client_grant_id = access.ctx_principal() and x.kind = v_kind
    and x.slot_local_date = v_date and x.slot_local_time is not distinct from v_time for update;
  if r.ended_at is not null then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;

  -- Without the right to see the sources nothing shows that all of them were read.
  v_whole := access.ctx_allows('source.read') and case v_kind
    when 'mail_slot' then not exists (select 1 from source.coverage v join source.connection c on c.connection_id = v.connection_id
      where c.state = 'active' and c.owner_account_id = access.ctx_actor() and c.kind in ('mail', 'calendar') and v.mode = 'slot' and v_time = any (v.slot_times)
        and r.coverage -> (c.connection_id || '/' || v.folder_class) ->> 'outcome' is distinct from 'completed')
    when 'mail_event' then not exists (select 1 from source.coverage v join source.connection c on c.connection_id = v.connection_id
      where c.owner_account_id = access.ctx_actor() and v.mode = 'event' and v.open_failures > 0)
    else false end;                                          -- PA-03 stores the edition that a brief is closed against
  update ops.run x set ended_at = v_now, status = case when v_whole then 'complete' else 'partial' end, outputs = i -> 'evidence' where x.run_id = r.run_id;
  perform ops.audit(c_operation, 'run', r.run_id, 'committed', v_kind);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('run_id', r.run_id, 'state', case when v_whole then 'closed' else 'closed_with_gaps' end));
end $$;
