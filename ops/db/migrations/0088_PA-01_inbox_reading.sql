-- PA-01: an AI client takes one file to read it, and says what it found (API contract 07, One named original; Data Design
-- 08, A file that waits in a general Inbox, rules 2 to 5 and 7).

set local role aidar_ddl;

-- A client may hold the right to write for a person without the right to read. It then works with the rows of that person,
-- and no answer names anything of them.
alter table access.write_route no force row level security;
insert into access.write_route (route) values ('mcp:claim_intake');
alter table access.write_route force row level security;

grant insert (tenant_id, drive_item_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id, owner_account_id, last_seen_at, row_xid)
  on source.drive_item to aidar_ctx;
create policy inbox_insert on source.drive_item for insert to aidar_ctx with check (tenant_id = (select access.ctx_tenant()));
grant create on schema source to aidar_ctx;     -- only until the functions are there
set local role aidar_ctx;

/* Whether Aidar knows this file in an account of the caller. The caller has found that it may not see it. */
create function source.knows_file(p_ref text) returns boolean
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from source.drive_item d join source.connection c on c.tenant_id = d.tenant_id and c.connection_id = d.connection_id
    where d.tenant_id = access.ctx_tenant() and c.owner_account_id = access.ctx_account() and d.native_item_ref = p_ref and d.kind = 'file' and d.removed_at is null)
$$;

/* The open question about a file that this client named itself. It may not see the file, and gets the same answer again. */
create function source.named_question(p_intake text, p_ref text) returns uuid
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select i.intake_id from source.intake i join source.item_revision r on r.tenant_id = i.tenant_id and r.item_revision_id = i.item_revision_id
  join source.drive_item d on d.tenant_id = r.tenant_id and d.drive_item_id = r.drive_item_id
  join source.connection c on c.tenant_id = d.tenant_id and c.connection_id = d.connection_id
  where i.tenant_id = access.ctx_tenant() and i.named_by = access.ctx_principal() and i.question = 'whose' and c.owner_account_id = access.ctx_account()
    and d.removed_at is null and (i.intake_id::text = p_intake or d.native_item_ref = p_ref)
$$;

/*
 * The entry of a file that somebody names, for its current revision. The caller sees the file. A file in no Inbox about which
 * nobody has said anything waits for its person, with the marker of the owner of the account on the entry alone: the file was
 * open to everybody before.
 */
create function source.name_file(p_item uuid, p_person uuid) returns source.intake
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  d record;
  i source.intake;
  v source.intake;                                     -- the last entry of an earlier revision
  v_inbox uuid;
  v_asks  boolean;
  v_state text := 'waiting_for_processor';
begin
  select x.current_revision_id, x.health_subject_id, x.health_also, x.drive_binding_id, r.name_label into strict d
  from source.drive_item x join source.connection c on c.tenant_id = x.tenant_id and c.connection_id = x.connection_id and c.owner_account_id = access.ctx_account()
  join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.current_revision_id
  where x.tenant_id = c_tenant and x.drive_item_id = p_item for update of x;
  select * into i from source.intake x where x.tenant_id = c_tenant and x.item_revision_id = d.current_revision_id for update;
  if i.intake_id is not null and (i.state <> 'closed' or i.closed_as <> 'skipped' or i.declined_at is not null) then
    i.lease_verifier := null;
    return i;
  end if;
  select x.* into v from source.intake x join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.item_revision_id
  where x.tenant_id = c_tenant and r.drive_item_id = p_item and x.item_revision_id <> d.current_revision_id order by x.state = 'closed', r.revision_no desc limit 1 for update of x;
  select f.folder_binding_id into v_inbox from source.folder_binding f
  where f.tenant_id = c_tenant and f.drive_binding_id = d.drive_binding_id and f.state = 'active';
  v_asks := v_inbox is null and d.health_subject_id is null and coalesce(i.subject_id, v.subject_id) is null and not source.is_filed(p_item);
  if exists (select 1 from source.filing y where y.tenant_id = c_tenant and y.item_revision_id = d.current_revision_id)
      or exists (select 1 from source.evidence e join life.event_evidence y on y.tenant_id = e.tenant_id and y.evidence_id = e.evidence_id
                 where e.tenant_id = c_tenant and e.item_revision_id = d.current_revision_id) then v_state := 'closed';
  elsif v.question in ('whose', 'moved') or v_asks or d.name_label ~* '\.(zip|zipx|rar|7z|tar|gz|tgz|bz2|xz)$' then v_state := 'hold'; end if;
  perform source.end_entries(p_item, null);
  insert into source.intake as n (tenant_id, folder_binding_id, item_revision_id, state, held_reason, closed_as, question, moved_to, subject_id, named_by, named_at, health_subject_id, health_also)
  values (c_tenant, v_inbox, d.current_revision_id, v_state, case when v_state = 'hold' then case when v.question in ('whose', 'moved') or v_asks then 'owner_needed' else 'archive' end end,
    case when v_state = 'closed' then 'filed' end, case when v_state = 'hold' then case when v.question in ('whose', 'moved') then v.question when v_asks then 'whose' end end,
    v.moved_to, v.subject_id, case when v_state = 'hold' then coalesce(v.named_by, case when v_asks then access.ctx_principal() end) end,
    case when v_state = 'hold' then coalesce(v.named_at, case when v_asks then ops.clock_now() end) end,
    coalesce(d.health_subject_id, case when v_asks then p_person end), d.health_also)
  on conflict (tenant_id, item_revision_id) do update set folder_binding_id = excluded.folder_binding_id, state = excluded.state, held_reason = excluded.held_reason, closed_as = excluded.closed_as,
    question = excluded.question, moved_to = coalesce(n.moved_to, excluded.moved_to), subject_id = coalesce(n.subject_id, excluded.subject_id), named_by = excluded.named_by, named_at = excluded.named_at,
    health_subject_id = excluded.health_subject_id, health_also = excluded.health_also, row_version = n.row_version + 1
  returning n.* into i;
  return i;
end $$;

/*
 * A new file that a client names, inside the folders that Aidar reads and in no Inbox. Nobody has said whose it is, so it has
 * the marker of the owner of the account, and only that person sees it. Null when Aidar knows the file already.
 */
create function source.register_named(p_connection uuid, p_binding uuid, p_drive text, p_folder text, p_person uuid, i jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  c_owner  constant uuid := access.ctx_account();
  v_item     uuid;
  v_revision uuid;
  v_evidence uuid;
  v_intake   uuid;
begin
  perform 1 from source.connection c where c.tenant_id = c_tenant and c.connection_id = p_connection and c.owner_account_id = c_owner and c.kind = 'drive' and c.state = 'active';
  if not found then raise exception 'a file of another account' using errcode = '42501'; end if;
  insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id, owner_account_id, last_seen_at)
  values (c_tenant, p_connection, p_binding, p_drive, i ->> 'ref', 'file', p_folder, p_person, c_owner, ops.clock_now()) on conflict do nothing returning drive_item_id into v_item;
  if v_item is null then return null; end if;
  insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
  values (c_tenant, v_item, 1, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest', (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200)) returning item_revision_id into v_revision;
  insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id, owner_account_id)
  values (c_tenant, 'item_revision', p_connection, v_revision, (i ->> 'modified_at')::timestamptz, p_person, c_owner) returning evidence_id into v_evidence;
  update source.drive_item d set current_revision_id = v_revision where d.tenant_id = c_tenant and d.drive_item_id = v_item;
  insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, health_subject_id)
  values (c_tenant, access.ctx_kind(), access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
    jsonb_build_object('drive_item_id', v_item, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', 1), p_person);
  insert into source.intake (tenant_id, item_revision_id, state, held_reason, question, named_by, named_at, health_subject_id, owner_account_id)
  values (c_tenant, v_revision, 'hold', 'owner_needed', 'whose', access.ctx_principal(), ops.clock_now(), p_person, c_owner) returning intake_id into v_intake;
  return v_intake;
end $$;

/* Gives the reading of a file to the calling client until p_until, for a row that the caller may write. Null: it is a copy of a file that was read, so its entry ended. */
create function source.lease_intake(p_intake uuid, p_verifier bytea, p_until timestamptz) returns integer
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  i record;
begin
  if access.ctx_kind() is distinct from 'client' then raise exception 'only a client reads' using errcode = '42501'; end if;
  select x.state, x.question, x.lease_expires_at, x.lease_generation, x.owner_account_id, r.drive_item_id, r.digest into strict i
  from source.intake x join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.item_revision_id
  where x.tenant_id = c_tenant and x.intake_id = p_intake for update of x;
  if i.question is not null or i.state = 'closed' or i.state = 'claimed' and i.lease_expires_at > ops.clock_now() then raise exception 'this file is not free' using errcode = '55000'; end if;
  if i.state in ('waiting_for_processor', 'claimed') and source.read_before(i.drive_item_id, i.digest, i.owner_account_id) then
    update source.intake x set state = 'closed', closed_as = 'duplicate', lease_verifier = null, lease_expires_at = null, leased_by = null, row_version = x.row_version + 1
    where x.tenant_id = c_tenant and x.intake_id = p_intake;
    return null;
  end if;
  update source.intake x set state = 'claimed', held_reason = null, lease_verifier = p_verifier, lease_expires_at = p_until, lease_generation = x.lease_generation + 1,
    leased_by = access.ctx_principal(), row_version = x.row_version + 1
  where x.tenant_id = c_tenant and x.intake_id = p_intake;
  return i.lease_generation + 1;
end $$;

/* Another lease for the same reading, because the client did not get the first one. Null when that reading is over. */
create function source.renew_lease(p_intake uuid, p_generation integer, p_verifier bytea) returns timestamptz
language sql security definer set search_path = pg_catalog, source, pg_temp as $$
  update source.intake x set lease_verifier = p_verifier
  where x.tenant_id = access.ctx_tenant() and x.intake_id = p_intake and x.state = 'claimed' and x.lease_generation = p_generation and x.leased_by = access.ctx_principal()
    and x.lease_expires_at > ops.clock_now() returning x.lease_expires_at
$$;

create function source.holds_lease(p_intake uuid, p_verifier bytea) returns boolean
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from source.intake x where x.tenant_id = access.ctx_tenant() and x.intake_id = p_intake and x.state = 'claimed' and x.lease_verifier = p_verifier
    and x.leased_by = access.ctx_principal() and x.lease_expires_at > ops.clock_now())
$$;

/* The reading has ended. Everybody sees a file from which something was recorded. */
create function source.end_reading(p_intake uuid, p_state text, p_reason text, p_closed_as text, p_question text, p_pages jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  i record;
begin
  update source.intake x set state = p_state, held_reason = p_reason, closed_as = p_closed_as, question = p_question, page_coverage = p_pages,
    named_by = null, named_at = null, lease_verifier = null, lease_expires_at = null, leased_by = null, row_version = x.row_version + 1
  from source.item_revision r where x.tenant_id = c_tenant and x.intake_id = p_intake and x.state = 'claimed' and x.leased_by = access.ctx_principal()
    and r.tenant_id = x.tenant_id and r.item_revision_id = x.item_revision_id returning x.row_version, r.drive_item_id into strict i;
  if p_closed_as in ('filed', 'event_entry', 'open_item') then perform source.own_file(i.drive_item_id, null); end if;
  return i.row_version;
end $$;

/* An event was made from a file by another way than the reading of its entry. Nobody has to read it any more. */
create function source.event_from_file(p_evidence uuid) returns void
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare v_item uuid;
begin
  update source.intake x set state = 'closed', closed_as = 'event_entry', held_reason = null, lease_verifier = null, lease_expires_at = null, leased_by = null, row_version = x.row_version + 1
  from source.evidence e join source.item_revision r on r.tenant_id = e.tenant_id and r.item_revision_id = e.item_revision_id
  where e.tenant_id = access.ctx_tenant() and e.evidence_id = p_evidence and x.tenant_id = e.tenant_id and x.item_revision_id = e.item_revision_id
    and x.state <> 'closed' and x.question is null returning r.drive_item_id into v_item;
  if v_item is not null then perform source.own_file(v_item, null); end if;
end $$;

revoke all on function source.knows_file(text), source.named_question(text, text), source.name_file(uuid, uuid), source.register_named(uuid, uuid, text, text, uuid, jsonb),
  source.lease_intake(uuid, bytea, timestamptz), source.renew_lease(uuid, integer, bytea), source.holds_lease(uuid, bytea),
  source.end_reading(uuid, text, text, text, text, jsonb), source.event_from_file(uuid) from public;
grant execute on function source.knows_file(text), source.named_question(text, text), source.name_file(uuid, uuid), source.register_named(uuid, uuid, text, text, uuid, jsonb),
  source.lease_intake(uuid, bytea, timestamptz), source.renew_lease(uuid, integer, bytea), source.holds_lease(uuid, bytea),
  source.end_reading(uuid, text, text, text, text, jsonb), source.event_from_file(uuid) to aidar_app;
grant execute on function access.own_person() to aidar_marker;
set local role aidar_ddl;
revoke create on schema source from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- A reading found that a file is about health
------------------------------------------------------------------------------------------------------------------------

grant create on schema ops to aidar_marker;     -- only until the function is there
set local role aidar_marker;

/*
 * Nobody has said whose health a file concerns that the calling client is reading. Until a person does, it has the marker of
 * the owner of the account, with everything that rests on it. The client needs no right for that person, because the marker
 * only closes: ops.mark_health is for those who know whose it is.
 */
create function ops.hold_for_person(p_intake uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_person constant uuid := access.own_person();
  v_item uuid;
begin
  if access.ctx_kind() is distinct from 'client' or access.ctx() ->> 'route' <> 'mcp:submit_findings' then raise exception 'only a reading asks' using errcode = '42501'; end if;
  perform ops.lock_markers(true);
  select d.drive_item_id into v_item from source.intake i join source.item_revision r on r.tenant_id = i.tenant_id and r.item_revision_id = i.item_revision_id
  join source.drive_item d on d.tenant_id = r.tenant_id and d.drive_item_id = r.drive_item_id
  where i.tenant_id = access.ctx_tenant() and i.intake_id = p_intake and d.health_subject_id is null;
  if v_item is null or c_person is null then return null; end if;
  perform ops.set_marker('source.drive_item', v_item, array[c_person], false);
  perform ops.spread_marker(array[v_item], c_person, '{}', true);
  return c_person;
end $$;
revoke all on function ops.hold_for_person(uuid) from public;
grant execute on function ops.hold_for_person(uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema ops from aidar_marker;

------------------------------------------------------------------------------------------------------------------------
-- Claiming
------------------------------------------------------------------------------------------------------------------------

create function source.new_token() returns text
language sql volatile set search_path = pg_catalog, source, pg_temp as $$ select encode(sha256(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid())), 'hex') $$;

/* What a client gets with a lease. Name, folder and an earlier record only when it may read the health of the person. */
create function source.tell_lease(p_intake uuid, p_generation integer, p_until timestamptz, p_token text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('intake_id', i.intake_id, 'disposition', 'leased', 'lease', p_token, 'lease_generation', p_generation, 'lease_until', p_until,
      'expected_revision', i.item_revision_id, 'source_id', d.connection_id, 'provider_ref', d.native_item_ref, 'filed_as', case when m.told then source.filed_as(d.drive_item_id) ->> 'id' end)
    || case when m.told then jsonb_build_object('name', r.name_label, 'folder', b.label) else '{}' end
  from source.intake i join source.item_revision r on r.item_revision_id = i.item_revision_id join source.drive_item d on d.drive_item_id = r.drive_item_id
  left join source.drive_binding b on b.drive_binding_id = d.drive_binding_id
  cross join lateral (select ops.marker_key(d.health_subject_id, d.health_also || case when i.owner_account_id is not null then access.own_person() end) <@ ops.read_rights() as told) m
  where i.intake_id = p_intake
$$;

/* A part of an account that Aidar cannot read now. */
create function source.reads_everything() returns boolean
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select not exists (select 1 from source.connection c where c.kind = 'drive' and c.owner_account_id = access.ctx_account() and c.state <> 'removed' and (c.state <> 'active'
    or exists (select 1 from source.drive_binding b where b.connection_id = c.connection_id and b.state <> 'removed' and (b.state <> 'active' or b.stopped_by is not null))))
$$;

/* p_found: what the Worker read about one file at the provider. Registers it, and answers with the file, the entry that waits for a person, or the outcome. */
create function source.register_found(p_found jsonb, out item uuid, out asks uuid, out outcome text)
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  c_drive constant text := p_found ->> 'drive_ref';
  v_chain constant text[] := array(select x from jsonb_array_elements_text(p_found -> 'chain') with ordinality t (x, n) order by n);
  v_path  text[];
  v_root  integer;
  c record;
  b record;
begin
  outcome := 'not_found';
  select x.tenant_id, x.connection_id into c from source.connection x
  where x.connection_id = (p_found ->> 'connection_id')::uuid and x.kind = 'drive' and x.state = 'active' and x.owner_account_id = access.ctx_account();
  if not found then return; end if;
  v_path := array_prepend(p_found -> 'file' ->> 'ref', v_chain);
  select min(t.n) into v_root from unnest(v_chain) with ordinality t (x, n) where t.x = any (source.ruled(c.tenant_id, c.connection_id, c_drive, 'selected'));
  if v_root is null or v_path && source.ruled(c.tenant_id, c.connection_id, c_drive, 'exclude') then return; end if;
  -- The nearest selected folder decides. When the caller may not see it, the file is not there for them.
  select x.drive_binding_id, x.health_subject_id, x.health_also, x.state, x.stopped_by, x.root_gone_at, source.classes_of(x.tenant_id, x.drive_binding_id, x.state, x.knowledge_enabled) as classes into b
  from source.drive_binding x where x.connection_id = c.connection_id and x.drive_ref = c_drive and x.root_item_ref = v_chain[v_root] and x.state <> 'removed';
  if not found or b.state <> 'active' or b.stopped_by is not null or b.root_gone_at is not null or b.classes = '{}' then return; end if;
  if not ops.marker_key(b.health_subject_id, b.health_also) <@ access.ctx_subjects('health.write') then
    outcome := 'denied';
    return;
  end if;
  insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
  select c.tenant_id, c.connection_id, b.drive_binding_id, c_drive, v_chain[n], 'folder', v_chain[n + 1], b.health_subject_id from generate_series(1, v_root - 1) n on conflict do nothing;
  if b.health_subject_id is null and 'drive_inbox' <> all (b.classes) then
    asks := source.register_named(c.connection_id, b.drive_binding_id, c_drive, v_chain[1], access.own_person(), p_found -> 'file');
  end if;
  if asks is null then item := (source.register_item(c.connection_id, b.drive_binding_id, c_drive, v_chain[1], b.health_subject_id, p_found -> 'file', null)).drive_item_id; end if;
  if num_nonnulls(asks, item) > 0 then outcome := null; end if;
end $$;

/*
 * p: request_key, fingerprint, input, and found when the Worker looked for the file at the provider (null: not there).
 * The outcome look says that it has to. A lease is told once and stands in no receipt.
 */
create function api.claim_intake(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'claim_intake';
  c_in      constant jsonb := p -> 'input';
  c_now     constant timestamptz := ops.clock_now();
  c_until   constant timestamptz := c_now + interval '30 minutes';
  c_write   constant uuid[] := access.ctx_subjects('health.write');
  c_account constant uuid := access.ctx_account();
  c_name    constant text := lower(c_in ->> 'name');
  v_token   constant text := source.new_token();
  v_earlier jsonb;
  v_state   text;
  v_until   timestamptz;
  v_no      integer;
  v_intake  uuid;
  v_asks    uuid;                                      -- the entry that waits for a person
  v_found   record;
  v_many    jsonb;
  f record;
  d record;
  i source.intake;
begin
  perform access.require_route('mcp:claim_intake');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier -> 'data' ->> 'disposition' = 'held' then return v_earlier; end if;
  if v_earlier is not null then
    v_intake := (v_earlier -> 'data' ->> 'intake_id')::uuid;
    v_no := (v_earlier -> 'data' ->> 'lease_generation')::integer;
    v_until := source.renew_lease(v_intake, v_no, sha256(convert_to(v_token, 'utf8')));
    if v_until is null then return ops.issue('["request_key"]', 'issue.lease_ended'); end if;
    return v_earlier || jsonb_build_object('data', v_earlier -> 'data' || source.tell_lease(v_intake, v_no, v_until, v_token));
  end if;

  if c_in ? 'destination' then
    select x.folder_binding_id, ops.marker_key(x.health_subject_id, x.health_also) as persons, c.state = 'active' and b.state = 'active' and b.stopped_by is null as open into f
    from source.folder_binding x join source.drive_binding b on b.drive_binding_id = x.drive_binding_id join source.connection c on c.connection_id = x.connection_id
    where x.folder_binding_id::text = c_in ->> 'destination' and x.state = 'active' and b.state <> 'removed' and c.state <> 'removed' and c.owner_account_id = c_account;
    if not found then
      perform ops.audit(c_operation, 'folder_binding', null, 'denied', 'not_found');
      return '{"outcome": "not_found", "incomplete": false}';
    elsif not f.persons <@ c_write then
      perform ops.audit(c_operation, 'folder_binding', null, 'denied', 'no_health_right');
      return '{"outcome": "denied"}';
    elsif not f.open then return '{"outcome": "not_found", "incomplete": true}'; end if;
    loop
      select n.intake_id, n.health_subject_id into i.intake_id, i.health_subject_id
      from source.intake n join source.item_revision r on r.item_revision_id = n.item_revision_id
      join source.drive_item x on x.drive_item_id = r.drive_item_id and x.current_revision_id = n.item_revision_id and x.removed_at is null
      where n.folder_binding_id = f.folder_binding_id and (n.state = 'waiting_for_processor' or n.state = 'claimed' and n.lease_expires_at <= c_now)
        and ops.marker_key(n.health_subject_id, n.health_also) <@ c_write
        and exists (select 1 from source.evidence e where e.item_revision_id = n.item_revision_id and e.availability = 'available')
      order by n.lease_generation > 0, n.recorded_at, n.intake_id limit 1 for update of n skip locked;
      if not found then return ops.frame(c_now, '{"intake_id": null, "because": "nothing_waits", "filed_as": null}'); end if;
      v_no := source.lease_intake(i.intake_id, sha256(convert_to(v_token, 'utf8')), c_until);
      exit when v_no is not null;                      -- otherwise it was a copy
    end loop;
  else
    if c_in ? 'name' then
      with fits as materialized (
        select x.drive_item_id, x.native_item_ref, r.name_label, source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) as classes,
          (select n.intake_id from source.intake n where n.item_revision_id = r.item_revision_id) as intake_id
        from source.drive_item x join source.item_revision r on r.item_revision_id = x.current_revision_id join source.connection c on c.connection_id = x.connection_id
        join source.drive_binding b on b.drive_binding_id = x.drive_binding_id
        where x.kind = 'file' and x.removed_at is null and c.owner_account_id = c_account and c.state <> 'removed' and b.state <> 'removed'
          and ops.marker_key(x.health_subject_id, x.health_also) <@ ops.read_rights() and c_name in (lower(r.name_label), lower(regexp_replace(r.name_label, '\.[^.]{1,10}$', '')))
      ), exact as (select * from fits where lower(name_label) = c_name),
      taken as (select * from exact union all select * from fits where not exists (select 1 from exact))
      select count(*), (array_agg(t.drive_item_id))[1], (select jsonb_agg(jsonb_build_object('intake_id', y.intake_id, 'provider_ref', y.native_item_ref, 'name', y.name_label,
          'folder_class', case when 'drive_inbox' = any (y.classes) then 'drive_inbox' else 'drive_knowledge' end) order by y.name_label collate "C", y.native_item_ref)
          from (select * from taken z order by z.name_label collate "C", z.native_item_ref limit 5) y)
        into v_no, v_intake, v_many from taken t;      -- v_intake holds the file until it is read below
      if v_no > 1 then return ops.issue('["name"]', 'issue.several_items') || jsonb_build_object('candidates', v_many); end if;
    elsif c_in ? 'intake_id' then
      select r.drive_item_id into v_intake from source.intake n join source.item_revision r on r.item_revision_id = n.item_revision_id
      join source.drive_item x on x.drive_item_id = r.drive_item_id and x.removed_at is null where n.intake_id::text = c_in ->> 'intake_id';
    else
      select x.drive_item_id into v_intake from source.drive_item x join source.connection c on c.connection_id = x.connection_id
      where x.native_item_ref = c_in ->> 'provider_ref' and x.kind = 'file' and x.removed_at is null and c.owner_account_id = c_account and c.state <> 'removed' order by c.connection_id limit 1;
    end if;
    if v_intake is null then
      v_asks := source.named_question(c_in ->> 'intake_id', c_in ->> 'provider_ref');
      if v_asks is null and c_in ? 'provider_ref' and not source.knows_file(c_in ->> 'provider_ref') then
        if not p ? 'found' then
          return jsonb_build_object('outcome', 'look', 'connections', (select coalesce(jsonb_agg(jsonb_build_object('connection_id', c.connection_id, 'provider', c.provider) order by c.connection_id), '[]')
            from source.connection c where c.kind = 'drive' and c.state = 'active' and c.owner_account_id = c_account));
        elsif jsonb_typeof(p -> 'found') = 'object' and p -> 'found' -> 'file' ->> 'ref' = c_in ->> 'provider_ref' then
          v_found := source.register_found(p -> 'found');
          if v_found.outcome = 'denied' then
            perform ops.audit(c_operation, 'request', null, 'denied', 'no_health_right');
            return '{"outcome": "denied"}';
          end if;
          v_intake := v_found.item;
          v_asks := v_found.asks;
        end if;
      end if;
    end if;

    if v_asks is null then
      select x.drive_item_id, ops.marker_key(x.health_subject_id, x.health_also) as persons, e.availability,
        c.state = 'active' and b.state = 'active' and b.stopped_by is null as open into d
      from source.drive_item x join source.connection c on c.connection_id = x.connection_id and c.owner_account_id = c_account and c.state <> 'removed'
      left join source.drive_binding b on b.drive_binding_id = x.drive_binding_id left join source.evidence e on e.item_revision_id = x.current_revision_id
      where x.drive_item_id = v_intake;
      if not found then
        perform ops.audit(c_operation, 'intake', null, 'denied', 'not_found');
        return jsonb_build_object('outcome', 'not_found', 'incomplete', not source.reads_everything());
      elsif not d.persons <@ c_write then
        perform ops.audit(c_operation, 'intake', null, 'denied', 'no_health_right');
        return '{"outcome": "denied"}';
      end if;
      i := source.name_file(d.drive_item_id, access.own_person());
      if i.state = 'claimed' and i.lease_expires_at > c_now then
        return ops.frame(c_now, jsonb_build_object('intake_id', i.intake_id, 'because', 'being_read', 'filed_as', null));
      elsif i.state <> 'closed' and not (i.state = 'hold' and i.held_reason in ('owner_needed', 'archive', 'generated_file')) then
        if d.open is not true or d.availability is distinct from 'available' then i.held_reason := 'source_unavailable';
        else
          v_no := source.lease_intake(i.intake_id, sha256(convert_to(v_token, 'utf8')), c_until);
          i.held_reason := null;
          if v_no is null then i.state := 'closed'; end if;
        end if;
      end if;
      if i.state = 'closed' then
        return ops.frame(c_now, jsonb_build_object('intake_id', i.intake_id, 'because', case when i.closed_as = 'no_action' or i.declined_at is not null then 'closed' else 'already_filed' end,
          'filed_as', case when d.persons <@ ops.read_rights() then source.filed_as(d.drive_item_id) ->> 'id' end));
      end if;
    else
      i.intake_id := v_asks;
      i.held_reason := 'owner_needed';
    end if;
    if i.held_reason is not null then
      -- The receipt says no more than that somebody has to answer, so it has no marker that the client could not read.
      perform ops.audit(c_operation, 'intake', i.intake_id, 'held', i.held_reason);
      return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'held', jsonb_build_object('intake_id', i.intake_id, 'disposition', 'held', 'reason', i.held_reason,
        'address', '/inbox/' || i.intake_id));
    end if;
  end if;

  perform ops.audit(c_operation, 'intake', i.intake_id, 'committed', 'leased', i.health_subject_id);
  v_earlier := ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('intake_id', i.intake_id, 'disposition', 'leased', 'lease_generation', v_no), i.health_subject_id);
  return v_earlier || jsonb_build_object('data', v_earlier -> 'data' || source.tell_lease(i.intake_id, v_no, c_until, v_token));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What was read
------------------------------------------------------------------------------------------------------------------------

/* p: request_key, fingerprint, input, and health_words: the findings, counted from 0, whose title has a word of the health vocabulary. */
create function api.submit_findings(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'submit_findings';
  c_in     constant jsonb := p -> 'input';
  c_pages  constant jsonb := c_in -> 'pages';
  -- A file without pages has one, so a count of none says that nothing was read.
  c_part   constant boolean := coalesce((c_pages ->> 'total')::integer not between 1 and (c_pages ->> 'read')::integer, true);
  v_earlier jsonb;
  v_source jsonb;                                      -- the file, as life.record_event wants a source
  v_wrong  jsonb;
  v_answer jsonb;
  v_marks  jsonb[] := '{}';                            -- what became of each mark, by the place of its finding
  v_lines  jsonb := '[]';
  v_state  text := 'closed';
  v_reason text;                                       -- why the file waits
  v_kept   text;                                       -- the same in the entry
  v_closed text;
  v_health boolean;
  v_events uuid[] := '{}';
  v_held   boolean := false;
  v_filing uuid;
  v_no     integer;
  n        integer;
  f        jsonb;
  i record;
  o record;
begin
  perform access.require_route('mcp:submit_findings');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select x.intake_id, x.row_version, x.item_revision_id, x.subject_id, d.health_subject_id, ops.marker_key(d.health_subject_id, d.health_also) as persons, d.drive_item_id,
    d.native_item_ref, d.connection_id, r.revision_ref, c.state as source_state, e.availability into i
  from source.intake x join source.item_revision r on r.item_revision_id = x.item_revision_id join source.drive_item d on d.drive_item_id = r.drive_item_id
  join source.connection c on c.connection_id = d.connection_id join source.evidence e on e.item_revision_id = x.item_revision_id
  where x.intake_id::text = c_in ->> 'intake_id' for update of x;
  if not found or not source.holds_lease(i.intake_id, sha256(convert_to(c_in ->> 'lease', 'utf8'))) then return ops.issue('["lease"]', 'issue.lease_ended'); end if;
  if i.item_revision_id::text <> c_in ->> 'expected_revision' then return ops.issue('["expected_revision"]', 'issue.not_allowed'); end if;

  v_source := jsonb_build_object('binding', i.connection_id, 'message_ref', i.native_item_ref, 'revision', i.revision_ref);
  for n, f in select t.n - 1, t.f from jsonb_array_elements(c_in -> 'findings') with ordinality t (f, n) order by t.n loop
    if f ? 'urgent_mark' then
      v_wrong := life.check_mark(jsonb_build_object('source', v_source, 'urgent_mark', f -> 'urgent_mark'), 'drive');
      if v_wrong is not null then return ops.issue(jsonb_build_array('findings', n) || (v_wrong -> 'issues' -> 0 -> 'path'), v_wrong -> 'issues' -> 0 ->> 'reason'); end if;
    end if;
    continue when f ->> 'kind' = 'urgent_mark';
    if coalesce(f -> 'locator', '{}') = '{}' then return ops.issue(jsonb_build_array('findings', n, 'locator'), 'issue.missing'); end if;
    if f -> 'document' ->> 'domain' = 'health' and i.persons = '{}' and i.subject_id is not null then
      return ops.issue(jsonb_build_array('findings', n, 'document', 'domain'), 'issue.sorted_by_person');
    end if;
  end loop;

  if i.source_state <> 'active' or i.availability <> 'available' then
    v_reason := 'source_unavailable';
  else
    for n, f in select t.n - 1, t.f from jsonb_array_elements(c_in -> 'findings') with ordinality t (f, n) where t.f ? 'urgent_mark' order by t.n loop
      v_marks[n] := life.record_event(source.finding_as_event(p, n, 'mark', jsonb_build_object('source', v_source, 'urgent_mark', f -> 'urgent_mark')));
      if v_marks[n] ->> 'outcome' not in ('committed', 'held') then raise exception 'a mark was not taken: %', v_marks[n] ->> 'outcome'; end if;
    end loop;
    v_health := i.persons = '{}' and i.subject_id is null and (coalesce((c_in ->> 'health_found')::boolean, false) or jsonb_array_length(coalesce(p -> 'health_words', '[]')) > 0
      or exists (select 1 from jsonb_array_elements(c_in -> 'findings') t (f) where t.f -> 'document' ->> 'domain' = 'health'));
    if v_health then
      v_reason := case when access.ctx_subjects('health.write') = '{}' then 'no_health_right' else 'owner_needed' end;
      v_state := 'hold';
      v_kept := 'owner_needed';
    elsif c_in ? 'cannot_read' then
      v_reason := 'cannot_read';
      v_state := 'hold';
      v_kept := c_in ->> 'cannot_read';
    elsif c_part then
      v_reason := 'pages_missing';
      v_state := 'partial';
    end if;
  end if;

  if v_reason is null then
    for n, f in select t.n - 1, t.f from jsonb_array_elements(c_in -> 'findings') with ordinality t (f, n) where t.f ->> 'kind' = 'event' order by t.n loop
      v_answer := life.record_event(source.finding_as_event(p, n, 'event', jsonb_build_object('source', v_source, 'event', f -> 'event')));
      if v_answer ->> 'outcome' not in ('committed', 'held') then raise exception 'an event was not taken: %', v_answer ->> 'outcome'; end if;
      v_marks[100 + n] := v_answer;
      if v_answer ->> 'outcome' = 'held' then v_held := true; else v_events := v_events || (v_answer -> 'data' ->> 'event_id')::uuid; end if;
    end loop;
    for f in select t.f from jsonb_array_elements(c_in -> 'findings') t (f) where t.f ->> 'kind' = 'document' loop
      -- One record for each filed revision. What a person or an earlier reading said about the file goes on.
      select y.* into o from source.filing y join source.item_revision r on r.item_revision_id = y.item_revision_id where r.drive_item_id = i.drive_item_id order by r.revision_no desc limit 1;
      insert into source.filing (tenant_id, item_revision_id, document_date, document_date_precision, service_code, domain_class, sub_class, sensitivity, counterparty_contact_id, subject_id,
        title_label, event_id, health_subject_id)
      values (access.ctx_tenant(), i.item_revision_id, (f -> 'document' ->> 'on')::date, f -> 'document' ->> 'precision', o.service_code, f -> 'document' ->> 'domain',
        case when o.domain_class = f -> 'document' ->> 'domain' then o.sub_class end, o.sensitivity, o.counterparty_contact_id, coalesce(i.subject_id, o.subject_id),
        f -> 'document' ->> 'title', case when cardinality(v_events) = 1 then v_events[1] else o.event_id end, i.health_subject_id) returning filing_id into v_filing;
      v_answer := jsonb_build_object('kind', 'document', 'disposition', case when o.filing_id is null then 'filed' else 'revised' end, 'id', v_filing);
    end loop;
    v_closed := case when cardinality(v_events) > 0 then 'event_entry' when v_filing is not null then 'filed' when v_held then 'open_item' else 'no_action' end;
  end if;

  -- A mark has a line of its own before its finding.
  for n, f in select t.n - 1, t.f from jsonb_array_elements(c_in -> 'findings') with ordinality t (f, n) order by t.n loop
    if f ? 'urgent_mark' then
      v_lines := v_lines || case when v_marks[n] is null or v_marks[n] ->> 'outcome' = 'held' then
          jsonb_build_object('kind', 'urgent_mark', 'disposition', 'held', 'id', null, 'reason', coalesce(v_marks[n] -> 'data' ->> 'reason', v_reason))
        else jsonb_build_object('kind', 'urgent_mark', 'disposition', 'noted', 'id', null) || jsonb_strip_nulls(jsonb_build_object('notice_id', v_marks[n] -> 'data' -> 'notice_id')) end;
    end if;
    continue when f ->> 'kind' = 'urgent_mark';
    v_lines := v_lines || case when v_reason is not null then jsonb_build_object('kind', f -> 'kind', 'disposition', 'held', 'id', null, 'reason', v_reason)
      when f ->> 'kind' = 'document' then v_answer
      else jsonb_build_object('kind', 'event', 'disposition', v_marks[100 + n] -> 'data' -> 'disposition', 'id', v_marks[100 + n] -> 'data' -> 'event_id')
        || jsonb_strip_nulls(jsonb_build_object('reason', v_marks[100 + n] -> 'data' -> 'reason')) end;
  end loop;

  if v_health then perform ops.hold_for_person(i.intake_id); end if;
  if v_reason is distinct from 'source_unavailable' then
    v_no := source.end_reading(i.intake_id, v_state, v_kept, v_closed, case when v_health then 'whose' end, c_pages);
  end if;
  perform ops.audit(c_operation, 'intake', i.intake_id, case when v_reason is null then 'committed' else 'held' end, coalesce(v_reason, v_closed), i.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), case when v_reason is null then 'committed' else 'held' end,
    jsonb_build_object('intake_id', i.intake_id, 'row_version', coalesce(v_no, i.row_version), 'results', v_lines,
      'disposition', case when v_reason is not null then 'held' when v_closed = 'no_action' then 'nothing_to_record' else 'filed' end)
    || case when v_reason is null then '{}' else jsonb_build_object('reason', v_reason) end, i.health_subject_id);
end $$;

/* One finding as the input of life.record_event, with a key of its own that stays the same when the findings come again. */
create function source.finding_as_event(p jsonb, p_no integer, p_part text, p_input jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('request_key', encode(sha256(convert_to(concat_ws(':', 'submit_findings', p ->> 'request_key', p_no, p_part), 'utf8')), 'hex'),
    'fingerprint', encode(sha256(convert_to(p_input::text, 'utf8')), 'hex'), 'input', p_input)
$$;

grant execute on function ops.read_rights() to aidar_app;
revoke all on function source.new_token(), source.tell_lease(uuid, integer, timestamptz, text), source.reads_everything(), source.register_found(jsonb),
  source.finding_as_event(jsonb, integer, text, jsonb), api.claim_intake(jsonb), api.submit_findings(jsonb) from public;
grant execute on function source.new_token(), source.tell_lease(uuid, integer, timestamptz, text), source.reads_everything(), source.register_found(jsonb),
  source.finding_as_event(jsonb, integer, text, jsonb), api.claim_intake(jsonb), api.submit_findings(jsonb) to aidar_app;

/* Replaces a text that stands exactly once in a function. */
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;
-- A finding can be an event, and that function first looks for the one that Aidar has. So this scope works on the same kinds
-- of rows as aidar.events.write. What a client gets to read is a matter of its tools, and these two tell nothing of them.
select ops.swap_text('access.scope_purposes(text[])', $s$('aidar.intake',         '{source.read,source.write,life.write,ops.read,ops.write}')$s$,
    $s$('aidar.intake',         '{life.read,life.write,source.read,source.write,knowledge.write,report.write,ops.read,ops.write}')$s$),
  ops.swap_text('access.tools()', $s$('claim_intake', 'aidar.intake', true, false), ('submit_findings', 'aidar.intake', true, false)$s$,
    $s$('claim_intake', 'aidar.intake', true, true), ('submit_findings', 'aidar.intake', true, true)$s$),
  -- A client claims from the accounts of its own person alone, so another member's folder is no destination for it.
  ops.swap_text('api.get_context(jsonb)', $s$'[]') into v_places from source.folder_binding f
    where f.state = 'active' and ($s$, $s$'[]') into v_places from source.folder_binding f join source.connection c on c.connection_id = f.connection_id
    where f.state = 'active' and c.state = 'active' and c.owner_account_id = access.ctx_account() and ($s$),
  ops.swap_text('life.record_event(jsonb)', $s$access.require_route('rest:submitEvent', 'mcp:submit_event')$s$, $s$access.require_route('rest:submitEvent', 'mcp:submit_event', 'mcp:submit_findings')$s$),
  ops.swap_text('life.record_event(jsonb)', E'  perform ops.audit(c_operation, ''event'', v_id, ''committed'', v_change, v_marker);\n',
    E'  if c.kind = ''drive'' and access.ctx() ->> ''route'' <> ''mcp:submit_findings'' then perform source.event_from_file(v_evidence); end if;\n'
    '  perform ops.audit(c_operation, ''event'', v_id, ''committed'', v_change, v_marker);\n');
drop function ops.swap_text(regprocedure, text, text);
