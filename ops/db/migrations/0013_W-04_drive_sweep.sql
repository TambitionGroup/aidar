-- W-04: the sweep of a drive. One recurring job for each selected root, a fenced lease, pages that are stored together with
-- their continuation, and one receipt for each revision of a file. Also finding N4: a job acts for one person, and what it
-- may do ends with the rights of that person.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- Jobs act for a person (finding N4)
------------------------------------------------------------------------------------------------------------------------

-- The account that a request acts for: the person behind a session, a client or a job.
create function access.ctx_account() returns uuid language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(access.ctx() ->> 'account', access.ctx() ->> 'actor')::uuid $$;
grant execute on function access.ctx_account() to aidar_app;

alter table ops.job
  add column account_id uuid not null default access.ctx_account() references access.account,
  add column object_id uuid,                                -- the record that a recurring job looks after
  add column recurring boolean not null default false,      -- claimed again and again, always with the rights of today
  add check (not recurring or object_id is not null);
create unique index job_recurring on ops.job (tenant_id, kind, object_id) where recurring;
create index job_account on ops.job (account_id);
grant select (account_id, object_id, recurring), insert (account_id, object_id, recurring) on ops.job to aidar_app;
grant select (account_id, object_id, recurring) on ops.job to aidar_export;
grant update (due_at, grant_epoch) on ops.job to aidar_ctx;

drop policy own_scope on ops.job;
create policy own_scope on ops.job as restrictive for insert to aidar_app
  with check (state = 'queued' and grant_epoch = (select access.ctx_epoch()) and account_id = (select access.ctx_account())
    and access.ctx_covers(scope));

drop function ops.claim_jobs(integer, integer);
grant create on schema access, ops to aidar_ctx;
set local role aidar_ctx;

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

-- Fenced leases, as before, with the kind of the job. A recurring job gets the epoch of now, because its scope is cut to
-- the rights of now at every request. It waits while its person or its workspace is suspended. Any other job is blocked
-- when authority changed after it was created. The oldest job of every workspace comes before the second one of any.
create function ops.claim_jobs(p_limit integer, p_lease_seconds integer)
returns table (job_id uuid, kind text, lease_secret text, lease_expires_at timestamptz)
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
    with due as (
      select d.tenant_id, d.job_id, d.due_at, t.grant_epoch, h.active, row_number() over (partition by d.tenant_id order by d.due_at, d.job_id) as place
      from ops.job d join access.tenant t on t.tenant_id = d.tenant_id
      cross join lateral (select t.state = 'active' and exists (
        select 1 from access.membership m join access.account a on a.account_id = m.account_id and a.state = 'active'
        where m.tenant_id = d.tenant_id and m.account_id = d.account_id and m.state = 'active') as active) h
      where (d.state = 'queued' and d.due_at <= v_now or d.state = 'leased' and d.lease_expires_at <= v_now)
        and (h.active or not d.recurring)
    )
    select q.tenant_id, q.job_id, not q.recurring and (q.grant_epoch <> due.grant_epoch or not due.active) as stale, due.grant_epoch as epoch
    from due join ops.job q on q.tenant_id = due.tenant_id and q.job_id = due.job_id
    where q.state = 'queued' and q.due_at <= v_now or q.state = 'leased' and q.lease_expires_at <= v_now
    order by due.place, due.due_at, q.job_id
    limit least(greatest(p_limit, 0), 50)
    for update of q skip locked
  loop
    if j.stale then
      update ops.job q set state = 'blocked', error_class = 'STALE_EPOCH', lease_verifier = null, lease_expires_at = null
      where q.tenant_id = j.tenant_id and q.job_id = j.job_id;
      continue;
    end if;
    v_secret := ext.gen_random_bytes(32);
    update ops.job q set state = 'leased', attempt = q.attempt + 1, lease_generation = q.lease_generation + 1, grant_epoch = j.epoch,
        lease_verifier = sha256(v_secret), lease_expires_at = v_now + make_interval(secs => least(greatest(p_lease_seconds, 1), 900))
    where q.tenant_id = j.tenant_id and q.job_id = j.job_id
    returning q.job_id, q.kind, encode(v_secret, 'hex'), q.lease_expires_at into job_id, kind, lease_secret, lease_expires_at;
    return next;
  end loop;
end $$;

-- Every write of a job starts here. The row of the job stays locked until the end of the transaction, so nobody can take
-- the job over in between. A runner whose lease went to another one is refused, also when its request began before.
create function ops.hold_lease() returns void
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform 1 from ops.job j where j.tenant_id = access.ctx_tenant() and j.job_id = access.ctx_principal() and access.ctx_kind() = 'job'
    and j.state = 'leased' and j.lease_generation = (access.ctx() ->> 'lease')::bigint for update;
  if not found then raise exception 'lease lost' using errcode = 'AD001'; end if;
end $$;

-- Ends the lease of the caller and sets the next instant. A job that failed waits longer each time, from 50 minutes, so
-- that the next hourly sweep finds it due, up to 400. Returns that instant.
create function ops.release_lease(p_due timestamptz, p_error text) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare v_due timestamptz;
begin
  perform ops.hold_lease();
  update ops.job j set state = 'queued', lease_verifier = null, lease_expires_at = null, error_class = p_error,
      attempt = case when p_error is null then 0 else j.attempt end,
      due_at = case when p_error is null then p_due else ops.clock_now() + interval '50 minutes' * 2 ^ least(greatest(j.attempt, 1) - 1, 3) end
  where j.tenant_id = access.ctx_tenant() and j.job_id = access.ctx_principal() returning j.due_at into v_due;
  return v_due;
end $$;
grant execute on function ops.claim_jobs(integer, integer), ops.hold_lease(), ops.release_lease(timestamptz, text) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, ops from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The job of a drive root and its position
------------------------------------------------------------------------------------------------------------------------

create table source.scan_checkpoint (               -- the position inside one root. Never read for a count.
  tenant_id         uuid not null,
  drive_binding_id  uuid not null,
  cursor            text check (char_length(cursor) between 1 and 4000), -- opaque. Null: the first page
  run_id            uuid,                           -- the sweep that is under way, over several hours if need be
  started_at        timestamptz,
  verified_at       timestamptz,                    -- start of the latest sweep that read every page
  last_outcome      text check (last_outcome in ('completed', 'partial', 'failed')),
  last_outcome_at   timestamptz,
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, drive_binding_id),
  foreign key (tenant_id, drive_binding_id) references source.drive_binding,
  foreign key (tenant_id, run_id) references ops.run,
  check ((run_id is null) = (started_at is null)),
  check (cursor is null or run_id is not null)
);
create index scan_checkpoint_run on source.scan_checkpoint (tenant_id, run_id);
select ops.register_table('source.scan_checkpoint', 'exported', p_restricting => '{health_subject_id}');
select ops.add_root_policies('source.scan_checkpoint', 'source', true, true);
grant select, insert (tenant_id, drive_binding_id, health_subject_id),
  update (cursor, run_id, started_at, verified_at, last_outcome, last_outcome_at) on source.scan_checkpoint to aidar_app;

-- A selected root brings its job. The job acts for the person who authorized the source, so nobody else can select a root
-- of that source, and it holds only what a sweep needs.
create function source.add_sweep() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare v_scope jsonb := '{"purposes": ["source.read", "source.write", "ops.read", "ops.write"]}';
begin
  if new.health_subject_id is not null then
    v_scope := v_scope || jsonb_build_object('subjects', jsonb_build_object('health.read', jsonb_build_array(new.health_subject_id),
      'health.write', jsonb_build_array(new.health_subject_id)));
  end if;
  insert into ops.job (tenant_id, kind, object_id, recurring, account_id, scope, due_at, grant_epoch, health_subject_id)
  select new.tenant_id, 'drive_sweep', new.drive_binding_id, true, c.owner_account_id, v_scope, ops.clock_now(),
         coalesce(access.ctx_epoch(), 1), new.health_subject_id      -- each claim sets the epoch of its time
  from source.connection c where c.tenant_id = new.tenant_id and c.connection_id = new.connection_id;
  insert into source.scan_checkpoint (tenant_id, drive_binding_id, health_subject_id)
  values (new.tenant_id, new.drive_binding_id, new.health_subject_id);
  return null;
end $$;
create trigger add_sweep after insert on source.drive_binding for each row execute function source.add_sweep();

-- The first slot of a folder class after an instant. Without a slot, a day later.
create function source.next_slot(p_connection uuid, p_class text, p_after timestamptz) returns timestamptz
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce((select min(s.at) from source.coverage v cross join unnest(v.slot_times) t
      cross join generate_series(0, 2) d cross join lateral (
        select ((p_after at time zone access.ctx_zone())::date + d + t) at time zone access.ctx_zone() as at) s
    where v.connection_id = p_connection and v.folder_class = p_class and v.mode = 'slot' and s.at > p_after),
    p_after + interval '1 day')
$$;

-- The root that the job of this request looks after, with its connection and position. Both rows stay as they are until
-- the end of the transaction: a source that is withdrawn in this moment is withdrawn before the page or after it.
create type source.sweep as (connection_id uuid, binding_id uuid, folder_class text, active boolean, marker uuid,
  provider text, drive_ref text, root_item_ref text);
create function source.current_sweep() returns source.sweep
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare s source.sweep;
begin
  perform ops.hold_lease();
  select c.connection_id, b.drive_binding_id, case when b.knowledge_enabled then 'drive_knowledge' else 'drive_inbox' end,
         c.state = 'active' and b.state = 'active', b.health_subject_id, c.provider, b.drive_ref, b.root_item_ref into strict s
  from ops.job j join source.drive_binding b on b.drive_binding_id = j.object_id
  join source.connection c on c.connection_id = b.connection_id
  where j.job_id = access.ctx_principal() for share of b, c;
  return s;
end $$;

-- Writes the result of one root and from it the state of its folder class: the class is as complete as its least complete
-- root (Data Design section 08, rule 5). A change that a person can see moves the change number.
create function source.settle_sweep(s source.sweep, p_outcome text, p_verified timestamptz) returns void
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_before text;
  v_after  text;
begin
  select v.last_outcome into v_before from source.coverage v
  where v.connection_id = s.connection_id and v.folder_class = s.folder_class for update;
  update source.scan_checkpoint k set last_outcome = p_outcome, last_outcome_at = ops.clock_now(), verified_at = coalesce(p_verified, k.verified_at)
  where k.drive_binding_id = s.binding_id;
  update source.coverage v set last_outcome = r.outcome, last_outcome_at = ops.clock_now(),
      verified_through = greatest(v.verified_through, r.verified)
  from (select case when bool_and(k.last_outcome is not distinct from 'completed') then 'completed'
                    when bool_or(k.last_outcome = 'failed') then 'failed' else 'partial' end as outcome,
               case when bool_and(k.verified_at is not null) then min(k.verified_at) end as verified
        from source.drive_binding b join source.scan_checkpoint k using (tenant_id, drive_binding_id)
        where b.connection_id = s.connection_id and b.state = 'active'
          and b.knowledge_enabled = (s.folder_class = 'drive_knowledge')) r
  where v.connection_id = s.connection_id and v.folder_class = s.folder_class and v.mode = 'slot'
  returning v.last_outcome into v_after;
  if v_after is distinct from v_before then
    perform ops.audit('sweep', 'drive_binding', s.binding_id, 'committed', v_after, s.marker);
  end if;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The calls of the scheduled handler
------------------------------------------------------------------------------------------------------------------------

create function api.claim_jobs(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('service:claim_jobs');
  return jsonb_build_object('jobs', (select coalesce(jsonb_agg(to_jsonb(j) - 'lease_expires_at'), '[]')
    from ops.claim_jobs((p ->> 'limit')::integer, (p ->> 'lease_seconds')::integer) j));
end $$;

-- Where the sweep goes on. A sweep that was interrupted keeps its start and its position.
create function api.begin_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_slot(s.connection_id, s.folder_class, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id;
  if k.run_id is null then
    k.run_id := gen_random_uuid();
    insert into ops.run (tenant_id, run_id, domain, kind, trigger, origin, zone, health_subject_id)
    values (access.ctx_tenant(), k.run_id, 'personal', 'drive_sweep', 'schedule', 'aidar', access.ctx_zone(), s.marker);
    update source.scan_checkpoint x set run_id = k.run_id, started_at = ops.clock_now() where x.drive_binding_id = s.binding_id;
  end if;
  return jsonb_build_object('outcome', 'scan', 'provider', s.provider, 'drive_ref', s.drive_ref, 'root_item_ref', s.root_item_ref, 'cursor', k.cursor);
end $$;

-- p: cursor (the position that the page was read from), items (ref, revision, name, modified_at, size, digest), next. One
-- transaction: the new revisions with their evidence and receipts, and the position after them. So a page is either stored
-- with its continuation or not at all, and a page that is read twice adds nothing.
create function api.record_page(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
  i jsonb;
  d source.drive_item;
  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
  v_new      integer := 0;
  v_held     integer := 0;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_slot(s.connection_id, s.folder_class, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id for update;
  if k.run_id is null or k.cursor is distinct from p ->> 'cursor' then return '{"outcome": "stale_cursor"}'; end if;

  -- In one order, so that two roots of a drive that hold the same file never wait for each other in a circle.
  for i in select x from jsonb_array_elements(p -> 'items') x order by x ->> 'ref' loop
    insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, health_subject_id)
    values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i ->> 'ref', 'file', s.marker) on conflict do nothing;
    select * into d from source.drive_item x
    where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = i ->> 'ref' for update;
    -- A file that moved between a health folder and another one keeps its marker. Until a step decides on the older
    -- revisions, nothing of it is registered, and the sweep says so.
    if not found or d.health_subject_id is distinct from s.marker then
      v_held := v_held + 1;
      continue;
    end if;
    select r.item_revision_id into v_revision from source.item_revision r
    where r.drive_item_id = d.drive_item_id and r.revision_ref = i ->> 'revision';
    if not found then
      select coalesce(max(r.revision_no), 0) + 1 into v_no from source.item_revision r where r.drive_item_id = d.drive_item_id;
      insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
      values (access.ctx_tenant(), d.drive_item_id, v_no, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest',
              (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200)) returning item_revision_id into v_revision;
      insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id)
      values (access.ctx_tenant(), 'item_revision', s.connection_id, v_revision, (i ->> 'modified_at')::timestamptz, s.marker)
      returning evidence_id into v_evidence;
      insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, run_id, health_subject_id)
      values (access.ctx_tenant(), 'job', access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
              jsonb_build_object('drive_item_id', d.drive_item_id, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', v_no),
              k.run_id, s.marker);
      v_new := v_new + 1;
    end if;
    if d.current_revision_id is distinct from v_revision or d.removed_at is not null or d.drive_binding_id is distinct from s.binding_id then
      update source.drive_item x set current_revision_id = v_revision, removed_at = null, drive_binding_id = s.binding_id
      where x.drive_item_id = d.drive_item_id;
    end if;
  end loop;

  update ops.run r set coverage = jsonb_build_object('pages', coalesce((r.coverage ->> 'pages')::int, 0) + 1,
      'seen', coalesce((r.coverage ->> 'seen')::int, 0) + jsonb_array_length(p -> 'items'),
      'registered', coalesce((r.coverage ->> 'registered')::int, 0) + v_new, 'held', coalesce((r.coverage ->> 'held')::int, 0) + v_held)
  where r.run_id = k.run_id returning (r.coverage ->> 'held')::int into v_held;
  if v_new > 0 then perform ops.audit('register_revisions', 'drive_binding', s.binding_id, 'committed', null, s.marker); end if;
  if p ->> 'next' is not null then
    update source.scan_checkpoint x set cursor = p ->> 'next' where x.drive_binding_id = s.binding_id;
    return jsonb_build_object('outcome', 'continue', 'registered', v_new, 'cursor', p ->> 'next');
  end if;

  -- Everything that was there when the sweep began has been seen, so the boundary is its start and not its end. Slots that
  -- passed meanwhile are due at once.
  update ops.run r set ended_at = ops.clock_now(), status = case when v_held > 0 then 'partial' else 'complete' end where r.run_id = k.run_id;
  update source.scan_checkpoint x set cursor = null, run_id = null, started_at = null where x.drive_binding_id = s.binding_id;
  perform source.settle_sweep(s, case when v_held > 0 then 'partial' else 'completed' end, case when v_held = 0 then k.started_at end);
  perform ops.release_lease(source.next_slot(s.connection_id, s.folder_class, k.started_at), null);
  return jsonb_build_object('outcome', 'complete', 'registered', v_new);
end $$;

-- p: error. Null: the bound of one sweep was reached, and the next hour goes on. Otherwise the source could not be read:
-- the gap is shown, and the next try waits longer each time. A lost position starts the sweep again from the first page.
create function api.pause_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  v_error text := p ->> 'error';
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if v_error = 'cursor_expired' then
    update ops.run r set ended_at = ops.clock_now(), status = 'failed'
    where r.run_id = (select x.run_id from source.scan_checkpoint x where x.drive_binding_id = s.binding_id);
    update source.scan_checkpoint x set cursor = null, run_id = null, started_at = null where x.drive_binding_id = s.binding_id;
  end if;
  if v_error is not null then perform source.settle_sweep(s, 'failed', null); end if;
  perform ops.release_lease(ops.clock_now(), v_error);
  return '{"outcome": "paused"}';
end $$;

grant execute on function source.add_sweep(), source.next_slot(uuid, text, timestamptz), source.current_sweep(),
  source.settle_sweep(source.sweep, text, timestamptz), api.claim_jobs(jsonb), api.begin_sweep(jsonb), api.record_page(jsonb),
  api.pause_sweep(jsonb) to aidar_app;
