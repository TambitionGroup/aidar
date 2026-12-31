-- Migration set 6, first part (step DD-01): the shared family record (Data Design section 13). Its rows are keyed by space and
-- not by tenant, because a space joins people with workspaces of their own. No row here points into a private health table.

------------------------------------------------------------------------------------------------------------------------
-- The space, who belongs to it, and the links by which a person joins. aidar_app reads the first two and writes none.
------------------------------------------------------------------------------------------------------------------------

create table family.shared_space (
  space_id        uuid primary key default gen_random_uuid(),
  label           text not null check (char_length(label) between 1 and 200),
  owner_tenant_id uuid references access.tenant,    -- its owner is the holder. Null: nobody holds it at present
  folder_provider text check (folder_provider in ('google', 'microsoft')),
  folder_ref      text check (char_length(folder_ref) between 1 and 500),
  row_version     integer not null default 1 check (row_version >= 1),
  created_at      timestamptz not null default ops.clock_now(),
  dropped_at      timestamptz,
  row_xid         xid8 not null,
  check ((folder_provider is null) = (folder_ref is null))
);
create unique index shared_space_folder on family.shared_space (folder_provider, folder_ref) where dropped_at is null;
create index shared_space_owner on family.shared_space (owner_tenant_id);

create table family.visibility (                    -- one row without an end for each space and account
  space_id      uuid not null references family.shared_space,
  visibility_id uuid not null default gen_random_uuid(),
  account_id    uuid not null references access.account,
  role          text not null check (role in ('viewer', 'editor')),
  role_limit    text check (role_limit in ('viewer', 'editor')),                   -- set by the holder
  way           text not null check (way in ('created', 'link', 'folder')),
  grant_source  uuid references access.account,     -- who opened it. Null: the folder
  shown_as      text not null check (char_length(shown_as) between 1 and 100),
  valid_from    timestamptz not null default ops.clock_now(),
  valid_to      timestamptz,
  checked_at    timestamptz,                        -- the last time that the provider confirmed the folder
  suspended     boolean not null default false,     -- after a restore without a capture
  ended_at      timestamptz,
  ended_as      text check (ended_as in ('left', 'ended_by_holder', 'folder_lost', 'workspace_closed')),
  row_xid       xid8 not null,
  primary key (space_id, visibility_id),
  check (way <> 'folder' or checked_at is not null),
  check ((ended_at is null) = (ended_as is null))
);
create unique index visibility_open on family.visibility (space_id, account_id) where ended_at is null;
create index visibility_account on family.visibility (account_id);
create index visibility_grant_source on family.visibility (grant_source) where grant_source is not null;

create table family.join_link (                     -- pending authorization state: never exported, and void after a restore
  space_id           uuid not null references family.shared_space,
  link_id            uuid not null default gen_random_uuid(),
  made_by_account_id uuid not null references access.account,
  role               text not null check (role in ('viewer', 'editor')),
  verifier           bytea not null unique check (octet_length(verifier) = 32),
  created_at         timestamptz not null default ops.clock_now(),
  expires_at         timestamptz not null check (expires_at > created_at),
  used_at            timestamptz,
  used_by_account_id uuid references access.account,
  ended_at           timestamptz,
  primary key (space_id, link_id),
  check ((used_at is null) = (used_by_account_id is null))
);
create index join_link_made_by on family.join_link (made_by_account_id);
create index join_link_used_by on family.join_link (used_by_account_id) where used_by_account_id is not null;

------------------------------------------------------------------------------------------------------------------------
-- The shared summary. Every version is a row, as in the health record: the highest version counts, then its state.
------------------------------------------------------------------------------------------------------------------------

-- A reference to a relative names the identity that all versions share, so it has no foreign key. The write function tests it.
create table family.family_members (
  space_id               uuid not null references family.shared_space,
  member_id              uuid not null default gen_random_uuid(),
  alias                  text not null check (char_length(alias) between 1 and 200),
  kind                   text check (char_length(kind) between 1 and 200),
  contributing_tenant    uuid,                      -- only this workspace can resolve the reference
  contributing_subject   uuid,
  legacy_instance_ref    text check (char_length(legacy_instance_ref) between 1 and 200),
  birth_date_partial     text check (birth_date_partial ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  recorded_sex           text check (char_length(recorded_sex) between 1 and 64),
  vital_status           text check (char_length(vital_status) between 1 and 64),
  death_date_partial     text check (death_date_partial ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  member_status          text check (char_length(member_status) between 1 and 200),
  consent_basis          text check (char_length(consent_basis) between 1 and 1000),
  consent_scope          text check (char_length(consent_scope) between 1 and 1000),
  check ((contributing_tenant is null) = (contributing_subject is null))
);

create table family.family_relationships (
  space_id           uuid not null references family.shared_space,
  relationship_id    uuid not null default gen_random_uuid(),
  from_member_id     uuid not null,
  to_member_id       uuid not null,
  relationship_type  text not null check (char_length(relationship_type) between 1 and 200),
  biological_status  text not null default 'unknown' check (biological_status in ('yes', 'no', 'unknown')),
  relationship_basis text check (char_length(relationship_basis) between 1 and 1000),
  effective_from     text check (effective_from ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  effective_to       text check (effective_to ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  check (from_member_id <> to_member_id)
);

create table family.family_medical_history (
  space_id                      uuid not null references family.shared_space,
  history_id                    uuid not null default gen_random_uuid(),
  member_id                     uuid not null,
  condition_text                text not null check (char_length(condition_text) between 1 and 1000),
  condition_code                text check (char_length(condition_code) between 1 and 100),
  code_system                   text check (char_length(code_system) between 1 and 200),
  onset_date                    text check (onset_date ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  onset_age                     text check (char_length(onset_age) between 1 and 64),
  diagnosis_date                text check (diagnosis_date ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  diagnosis_age                 text check (char_length(diagnosis_age) between 1 and 64),
  condition_status              text check (char_length(condition_status) between 1 and 200),
  diagnosis_verification_status text check (char_length(diagnosis_verification_status) between 1 and 200),
  contributed_by_member_id      uuid,
  share_scope                   text check (char_length(share_scope) between 1 and 1000),
  revocation_status             text check (char_length(revocation_status) between 1 and 200), -- the word of an inherited row
  original_language             text check (char_length(original_language) between 2 and 35)
);

create table family.family_change_log (             -- one line for each change of the three tables above
  space_id               uuid not null references family.shared_space,
  change_id              uuid not null default gen_random_uuid(),
  target_table           text not null check (char_length(target_table) between 1 and 200),
  target_id              text not null check (char_length(target_id) between 1 and 200),
  change_type            text not null check (char_length(change_type) between 1 and 64),
  field                  text check (char_length(field) between 1 and 200),
  prior_value_ref        text check (char_length(prior_value_ref) between 1 and 200), -- the version before, never its value
  new_value              text check (char_length(new_value) between 1 and 4000),
  basis                  text check (char_length(basis) between 1 and 1000),
  requested_by_member_id uuid,
  changed_at             timestamptz not null default ops.clock_now()
);

-- A space opens with the context, and only an editor of it writes. A row that an editor writes names that editor.
create function ops.add_space_policies(p_table regclass, p_insert boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute format('create policy s_read on %s for select to aidar_app
    using (space_id = any ((select access.ctx_spaces())::uuid[]))', p_table);
  if p_insert then
    execute format($p$create policy s_insert on %1$s for insert to aidar_app with check (
      space_id = any ((select access.ctx_spaces())::uuid[]) and written_by_account_id = (select access.ctx_actor())
      and exists (select 1 from family.visibility v where v.space_id = %2$I.space_id and v.account_id = (select access.ctx_actor())
        and v.ended_at is null and v.role = 'editor' and v.role_limit is distinct from 'viewer'))$p$,
      p_table, (select relname from pg_class where oid = p_table));
  end if;
end $$;

do $$
declare
  v_table text;
  v_key   text;
  v_name  text;
begin
  for v_name, v_key in values ('family_members', 'member_id'), ('family_relationships', 'relationship_id'),
                              ('family_medical_history', 'history_id'), ('family_change_log', 'change_id') loop
    v_table := format('family.%I', v_name);
    execute format($t$alter table %1$s
      add column legacy_instance       text check (char_length(legacy_instance) between 1 and 200),
      add column legacy_id             text check (char_length(legacy_id) between 1 and 200),
      add column row_version           integer not null default 1 check (row_version >= 1),
      add column superseded_by         uuid check (superseded_by <> %2$I),
      add column dedup_key             text check (char_length(dedup_key) between 1 and 200),
      add column source_ref            text check (char_length(source_ref) between 1 and 200),
      add column evidence_class        text check (char_length(evidence_class) between 1 and 200),
      add column verification_status   text not null default 'reported_by_member' check (verification_status in
                                         ('source_supported', 'uncertain_reading', 'conflict', 'entered_in_error', 'reported_by_member')),
      add column state                 text not null default 'active' check (state in ('active', 'withdrawn', 'revoked')),
      add column run_ref               text check (char_length(run_ref) between 1 and 200),
      add column written_by_instance   text not null default 'aidar' check (char_length(written_by_instance) between 1 and 200),
      add column written_by_account_id uuid references access.account, -- null: an inherited row
      add column as_printed            jsonb not null default '{}' check (jsonb_typeof(as_printed) = 'object'),
      add column recorded_at           timestamptz not null default ops.clock_now(),
      add column row_xid               xid8 not null,
      add primary key (space_id, %2$I, row_version),
      add unique (space_id, legacy_instance, legacy_id, row_version),
      add check ((legacy_instance is null) = (legacy_id is null))$t$, v_table, v_key);
    execute format('create index %I on %s (written_by_account_id) where written_by_account_id is not null', v_name || '_written_by', v_table);
    if v_name = 'family_change_log' then
      perform ops.register_table(v_table::regclass, 'exported', p_reason => 'a line of the log takes no right away');
    else
      perform ops.register_table(v_table::regclass, 'exported', p_restricting => '{state}', p_journaled => true);
      execute format($t$create trigger journal after insert on %s for each row when (new.state <> 'active')
        execute function ops.journal_revocation(%L, %L, 'withdrawn')$t$, v_table, v_name, v_key);
      execute format($t$create trigger journal_mark after update on %s for each row when (new.state <> 'active' and old.state = 'active')
        execute function ops.journal_revocation(%L, %L, 'withdrawn')$t$, v_table, v_name, v_key);
      execute format($v$create view family.%1$I with (security_invoker = true, security_barrier = true) as
        select l.* from (select distinct on (r.space_id, r.%3$I) r.* from family.%2$I r order by r.space_id, r.%3$I, r.row_version desc) l
        where l.state = 'active' and l.verification_status <> 'entered_in_error' and l.superseded_by is null$v$,
        v_name || '_current', v_name, v_key);
      execute format('grant select on family.%I to aidar_app', v_name || '_current');
    end if;
    perform ops.add_space_policies(v_table::regclass, true);
    perform ops.grant_app(v_table::regclass, '{}', '{changed_at,legacy_instance,legacy_id,written_by_instance,run_ref}');
  end loop;
end $$;
create index family_relationships_from on family.family_relationships (space_id, from_member_id);
create index family_relationships_to on family.family_relationships (space_id, to_member_id);
create index family_medical_history_member on family.family_medical_history (space_id, member_id);

select ops.register_table('family.shared_space', 'exported', p_restricting => '{owner_tenant_id,dropped_at}', p_journaled => true);
select ops.register_table('family.visibility', 'exported',
  p_restricting => '{role,role_limit,valid_from,valid_to,suspended,ended_at,ended_as}', p_journaled => true);
select ops.register_table('family.join_link', 'excluded', p_reason => 'Pending authorization state. No link works after a restore.');
select ops.add_space_policies('family.shared_space', false);
select ops.add_space_policies('family.visibility', false);
grant select on family.shared_space, family.visibility to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- What the functions of the space need, and the journal of what takes a right away
------------------------------------------------------------------------------------------------------------------------

grant usage on schema family to aidar_ctx;
grant select, insert, update on family.shared_space, family.visibility, family.join_link to aidar_ctx;
do $$
declare
  t text;
begin
  foreach t in array array['shared_space', 'visibility', 'join_link'] loop
    execute format('create policy ctx_read on family.%I for select to aidar_ctx using (true)', t);
    execute format('create policy ctx_insert on family.%I for insert to aidar_ctx with check (true)', t);
    execute format('create policy ctx_update on family.%I for update to aidar_ctx using (true) with check (true)', t);
  end loop;
end $$;

grant create on schema access, ops to aidar_ctx;
set local role aidar_ctx;

-- A row without a workspace of its own belongs to the one that holds its space.
create or replace function ops.journal_revocation() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_new    jsonb := to_jsonb(new);
  v_tenant uuid := coalesce(v_new ->> 'tenant_id', v_new ->> 'owner_tenant_id')::uuid;
begin
  if v_tenant is null and v_new ? 'space_id' then
    select s.owner_tenant_id into v_tenant from family.shared_space s where s.space_id = (v_new ->> 'space_id')::uuid;
  end if;
  insert into ops.revocation_journal (tenant_id, object_kind, object_id, new_state)
  values (v_tenant, tg_argv[0], (v_new ->> tg_argv[1])::uuid, tg_argv[2]);
  return new;
end $$;

-- The spaces of an account as things stand now. An access by a folder counts for 60 minutes after the provider confirmed it.
create function access.family_spaces(p_account uuid, p_now timestamptz) returns setof uuid
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select v.space_id from family.visibility v join family.shared_space s on s.space_id = v.space_id
  where v.account_id = p_account and v.ended_at is null and not v.suspended and s.dropped_at is null
    and v.valid_from <= p_now and (v.valid_to is null or v.valid_to > p_now)
    and (v.way <> 'folder' or v.checked_at > p_now - interval '60 minutes')
$$;

-- As in 0018, and a signed-in person now carries the family spaces.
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
  v_spaces    jsonb := '[]';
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
    v_spaces := (select coalesce(jsonb_agg(x order by x), '[]') from access.family_spaces(v_actor, v_now) x);
  elsif p_kind = 'client' then
    -- A client reads no family space yet: its scope and its list come with the step that builds the family tools.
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
    'subjects', v_subjects, 'write_only', v_only, 'spaces', v_spaces, 'scopes', to_jsonb(v_scopes), 'epoch', v_epoch,
    'expires', v_expires, 'credential', v_session));
end $$;

set local role aidar_ddl;
revoke create on schema access, ops from aidar_ctx;

create trigger journal_end after update on family.visibility for each row
  when (new.ended_at is not null and (old.ended_at is null or new.ended_at < old.ended_at)
    or new.valid_to is not null and (old.valid_to is null or new.valid_to < old.valid_to) or new.suspended and not old.suspended)
  execute function ops.journal_revocation('visibility', 'visibility_id', 'ended');
create trigger journal_role after update on family.visibility for each row
  when (new.role = 'viewer' and old.role = 'editor' or new.role_limit = 'viewer' and old.role_limit is distinct from 'viewer')
  execute function ops.journal_revocation('visibility', 'visibility_id', 'role_lowered');
create trigger journal_holder after update on family.shared_space for each row
  when (new.owner_tenant_id is distinct from old.owner_tenant_id)
  execute function ops.journal_revocation('shared_space', 'space_id', 'holder_changed');
create trigger journal_drop after update on family.shared_space for each row
  when (new.dropped_at is not null and old.dropped_at is null)
  execute function ops.journal_revocation('shared_space', 'space_id', 'dropped');
