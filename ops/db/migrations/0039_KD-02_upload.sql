-- KD-02: a file from the browser into an Inbox of Google Drive (Data Design section 08, source.upload; API contract 05C,
-- An upload from the browser). Aidar never holds the file. It keeps the address of the session at the provider, encrypted,
-- for the one person who opened it, and stores the file by the same function as a sweep.

set local role aidar_ddl;

create table source.upload (                         -- no name of the file: the name belongs to the revision
  tenant_id         uuid not null references access.tenant,
  upload_id         uuid not null default gen_random_uuid(),
  account_id        uuid not null references access.account,
  folder_binding_id uuid not null,
  health_subject_id uuid,
  mime_type         text not null check (char_length(mime_type) between 1 and 200),
  size              bigint not null check (size > 0),
  state             text not null default 'opening' check (state in ('opening', 'open', 'completed', 'expired')),
  encrypted_address bytea check (octet_length(encrypted_address) between 1 and 4000), -- class C
  key_no            smallint check (key_no >= 1),
  started_at        timestamptz not null default ops.clock_now(),
  expires_at        timestamptz not null,
  ended_at          timestamptz,                     -- of one that expired: when that was, not when it was noticed
  item_revision_id  uuid,
  primary key (tenant_id, upload_id),
  foreign key (tenant_id, folder_binding_id) references source.folder_binding,
  foreign key (tenant_id, item_revision_id) references source.item_revision,
  check (expires_at > started_at and expires_at <= started_at + interval '24 hours'),
  check ((state = 'open') = (encrypted_address is not null) and (encrypted_address is null) = (key_no is null)),
  check ((state in ('completed', 'expired')) = (ended_at is not null)),
  check ((state = 'completed') = (item_revision_id is not null))
);
create index upload_account on source.upload (account_id);
create index upload_folder on source.upload (tenant_id, folder_binding_id);
create index upload_revision on source.upload (tenant_id, item_revision_id) where item_revision_id is not null;
select ops.register_table('source.upload', 'excluded', p_reason => 'An open upload holds a credential. What came of it is in the receipts.');
select ops.add_root_policies('source.upload', 'source', true, true);
create policy own_upload on source.upload as restrictive for all to aidar_app
  using (account_id = (select access.ctx_actor())) with check (account_id = (select access.ctx_actor()));
grant select (tenant_id, upload_id, account_id, folder_binding_id, health_subject_id, mime_type, size, state, started_at, expires_at,
    ended_at, item_revision_id),
  insert (tenant_id, upload_id, account_id, folder_binding_id, health_subject_id, mime_type, size, started_at, expires_at),
  update (state, encrypted_address, key_no, started_at, expires_at, ended_at, item_revision_id) on source.upload to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The address, and the end of an upload with its folder, its source or its workspace
------------------------------------------------------------------------------------------------------------------------

create policy ctx_read on source.upload for select to aidar_ctx using (true);
create policy ctx_end on source.upload for update to aidar_ctx using (true) with check (state = 'expired');
grant select (tenant_id, upload_id, account_id, folder_binding_id, state, encrypted_address, key_no, expires_at),
  update (state, encrypted_address, key_no, ended_at) on source.upload to aidar_ctx;
grant create on schema source to aidar_ctx;          -- only until the functions are there
set local role aidar_ctx;

-- The one way to the address: in a request of the person who opened the upload, and while it is open.
create function source.upload_address(p_upload uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('address', encode(u.encrypted_address, 'hex'), 'key_no', u.key_no, 'expires_at', u.expires_at)
  from source.upload u where u.tenant_id = access.ctx_tenant() and u.account_id = access.ctx_actor() and access.ctx_kind() = 'user'
    and u.upload_id = p_upload and u.state = 'open' and u.expires_at > ops.clock_now()
$$;
grant execute on function source.upload_address(uuid) to aidar_app;

-- Whoever ends the folder, and whatever that person may see: nobody can send a file by an address any more that Aidar
-- still holds. A pause ends nothing.
create function source.end_uploads() returns trigger
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
begin
  update source.upload u set state = 'expired', encrypted_address = null, key_no = null, ended_at = least(u.expires_at, ops.clock_now())
  where u.tenant_id = new.tenant_id and u.state in ('opening', 'open')
    and (tg_table_name = 'tenant' or u.folder_binding_id = (to_jsonb(new) ->> 'folder_binding_id')::uuid);
  return null;
end $$;
grant execute on function source.end_uploads() to aidar_ddl;
set local role aidar_ddl;
revoke create on schema source from aidar_ctx;

-- Whoever takes a folder out of the choice or disconnects the source ends the purpose of the folder in the same
-- transaction (0031 and 0032), so the first one sees all of it.
create trigger end_uploads after update of state on source.folder_binding for each row
  when (old.state <> 'removed' and new.state = 'removed') execute function source.end_uploads();
create trigger end_uploads after update of state on access.tenant for each row
  when (old.state is distinct from new.state and new.state <> 'active') execute function source.end_uploads();

------------------------------------------------------------------------------------------------------------------------
-- One file, stored once, by a sweep or by the person who sent it
------------------------------------------------------------------------------------------------------------------------

-- Without a revision: held, because the file lies with the records of somebody else.
create type source.registered as (drive_item_id uuid, item_revision_id uuid, added boolean);

-- i: ref, revision, name, modified_at, size, digest, as the provider gave them. The caller has tested the scope.
create function source.register_item(p_connection uuid, p_binding uuid, p_drive text, p_folder text, p_marker uuid, i jsonb, p_run uuid) returns source.registered
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  d source.drive_item;
  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
  v_added    boolean := false;
begin
  insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
  values (access.ctx_tenant(), p_connection, p_binding, p_drive, i ->> 'ref', 'file', p_folder, p_marker) on conflict do nothing;
  select * into d from source.drive_item x
  where x.connection_id = p_connection and x.drive_ref = p_drive and x.native_item_ref = i ->> 'ref' for update;
  -- A file that moved between a health folder and another one keeps its marker. Until a step decides on the older
  -- revisions, nothing of it is registered, and the sweep says so.
  if not found or d.health_subject_id is distinct from p_marker then return null; end if;
  select r.item_revision_id into v_revision from source.item_revision r
  where r.drive_item_id = d.drive_item_id and r.revision_ref = i ->> 'revision';
  if not found then
    select coalesce(max(r.revision_no), 0) + 1 into v_no from source.item_revision r where r.drive_item_id = d.drive_item_id;
    insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
    values (access.ctx_tenant(), d.drive_item_id, v_no, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest',
            (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200)) returning item_revision_id into v_revision;
    insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id)
    values (access.ctx_tenant(), 'item_revision', p_connection, v_revision, (i ->> 'modified_at')::timestamptz, p_marker)
    returning evidence_id into v_evidence;
    insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, run_id, health_subject_id)
    values (access.ctx_tenant(), access.ctx_kind(), access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
            jsonb_build_object('drive_item_id', d.drive_item_id, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', v_no),
            p_run, p_marker);
    v_added := true;
  end if;
  perform source.see_item(d);
  if d.current_revision_id is distinct from v_revision or d.removed_at is not null or d.drive_binding_id is distinct from p_binding
     or d.parent_ref is distinct from p_folder then
    update source.drive_item x set current_revision_id = v_revision, removed_at = null, drive_binding_id = p_binding, parent_ref = p_folder
    where x.drive_item_id = d.drive_item_id;
  end if;
  return row(d.drive_item_id, v_revision, v_added)::source.registered;
end $$;

-- The sweep uses it too.
do $$
declare
  v_text text := pg_get_functiondef('api.record_page(jsonb)'::regprocedure);
  c_names constant text := '  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
';
  c_from  constant text := '      insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
      values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i ->> ''ref'', ''file''';
  c_to    constant text := '    end loop;

    -- A folder with a marker of somebody else';
  v_from integer := position(c_from in v_text);
  v_to   integer := position(c_to in v_text);
begin
  if array_length(string_to_array(v_text, c_names), 1) <> 2 or array_length(string_to_array(v_text, c_from), 1) <> 2
     or array_length(string_to_array(v_text, c_to), 1) <> 2 or v_from > v_to then
    raise exception 'api.record_page: the file is not in one place';
  end if;
  execute replace(left(v_text, v_from - 1) || $q$      v_item := source.register_item(s.connection_id, s.binding_id, s.drive_ref, v_folder, s.marker, i, k.run_id);
      if v_item.item_revision_id is null then v_held := v_held + 1; elsif v_item.added then v_new := v_new + 1; end if;
$q$ || substr(v_text, v_to), c_names, '  v_item     source.registered;
');
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The two calls of a person
------------------------------------------------------------------------------------------------------------------------

-- What may be sent, with the endings that fit.
create function source.upload_endings(p_type text) returns text[]
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select case p_type
    when 'application/pdf' then '{pdf}'
    when 'image/jpeg' then '{jpg,jpeg}'
    when 'image/png' then '{png}'
    when 'image/heic' then '{heic}'
    when 'image/webp' then '{webp}'
    when 'image/tiff' then '{tif,tiff}'
    when 'text/plain' then '{txt}'
    when 'text/csv' then '{csv}'
    when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '{docx}'
    when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '{xlsx}'
    when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then '{pptx}'
  end::text[]
$$;

-- A limit of the workspace, or null where it has none of its own. A limit can only be stricter than what is built.
create function source.upload_limit(p_name text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select c.value from ops.config c where c.tenant_id = access.ctx_tenant() and c.key = 'upload.' || p_name
    and c.account_id is null and c.device_class is null and c.scope_ref is null
$$;
create function source.may_upload(p_type text) returns boolean
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select source.upload_endings(p_type) is not null and coalesce(source.upload_limit('types') ? p_type, true)
$$;

create type source.inbox as (folder_binding_id uuid, connection_id uuid, drive_binding_id uuid, provider text, drive_ref text, root_ref text,
  destination text, marker uuid, denied text[], ready boolean);

-- An Inbox of the caller, and whether a file may be placed in it now. Locked in the order of a change by a person, which
-- takes the source first: what this request finds ready stays so until its end.
create function source.inbox_of(p_folder uuid) returns source.inbox
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  c source.connection;
  b source.drive_binding;
  f source.folder_binding;
  v_denied text[];
begin
  select * into f from source.folder_binding x where x.folder_binding_id = p_folder;
  select * into c from source.connection x where x.connection_id = f.connection_id and x.owner_account_id = access.ctx_actor() for share;
  if not found then return null; end if;
  -- A row can be locked only by somebody who may write for the person whom it concerns. Everybody else is refused.
  if f.health_subject_id <> all (access.ctx_subjects('health.write')) then
    return row(f.folder_binding_id, null, null, null, null, null, null, f.health_subject_id, null, false)::source.inbox;
  end if;
  select * into strict b from source.drive_binding x where x.drive_binding_id = f.drive_binding_id for share;
  select * into strict f from source.folder_binding x where x.folder_binding_id = p_folder for share;
  v_denied := source.ruled(c.tenant_id, c.connection_id, b.drive_ref, 'exclude');
  return row(f.folder_binding_id, c.connection_id, b.drive_binding_id, c.provider, b.drive_ref, b.root_item_ref, f.logical_destination,
    f.health_subject_id, v_denied, c.state = 'active' and b.state = 'active' and f.state = 'active' and b.stopped_by is null
      and not (b.root_item_ref || b.root_chain) && v_denied)::source.inbox;
end $$;

-- What the Worker has to look at.
create function source.look_at(x source.inbox) returns jsonb
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('outcome', 'look', 'provider', x.provider, 'connection_id', x.connection_id, 'root_ref', x.root_ref, 'drive_ref', x.drive_ref,
    'denied', (select coalesce(jsonb_agg(jsonb_build_object('target_ref', d, 'drive_ref', x.drive_ref)), '[]') from unnest(x.denied) d))
$$;

-- p: request_key, fingerprint, input (folder_binding_id, name, mime_type, size). Answers with look: the Worker then reads
-- the way up of the folder, opens a session at the provider and calls api.keep_upload. Or with replay: the address that is
-- there, or none when the upload has ended. Or with a refusal, which leaves nothing.
create function api.open_upload(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_input  constant jsonb := p -> 'input';
  v_type   constant text := p #>> '{input,mime_type}';
  v_now    constant timestamptz := ops.clock_now();
  x        source.inbox;
  u        source.upload;
  v_before jsonb;
  v_answer jsonb;
  v_id     uuid;
begin
  perform access.require_route('rest:openUpload');
  perform pg_advisory_xact_lock(hashtextextended('upload:' || access.ctx_actor()::text, 0)); -- two at once count each other
  v_before := ops.earlier_receipt('open_upload', p);
  if v_before ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  x := source.inbox_of((v_input ->> 'folder_binding_id')::uuid);
  if x.folder_binding_id is null then return '{"outcome": "not_found"}'; end if;
  if x.marker <> all (access.ctx_subjects('health.write')) then return '{"outcome": "denied"}'; end if;
  update source.upload y set state = 'expired', ended_at = y.expires_at, encrypted_address = null, key_no = null
  where y.account_id = access.ctx_actor() and y.state in ('opening', 'open') and y.expires_at <= v_now;
  if v_before is not null then
    v_id := (v_before #>> '{data,upload_id}')::uuid;
    select y.state into u.state from source.upload y where y.upload_id = v_id;
    if u.state is distinct from 'opening' then
      return v_before || coalesce(source.upload_address(v_id), (select jsonb_build_object('address', null, 'key_no', null, 'expires_at', y.expires_at)
        from source.upload y where y.upload_id = v_id));
    end if;
  end if;

  if x.provider <> 'google_drive' then return '{"outcome": "blocked"}'; end if;
  -- A validated envelope is never placed by hand (TA 09).
  if x.destination = 'exchange_b' then return ops.issue('["folder_binding_id"]', 'issue.not_allowed'); end if;
  if not source.may_upload(v_type) then return ops.issue('["mime_type"]', 'issue.type_not_allowed'); end if;
  if lower(substring(v_input ->> 'name' from '^.+\.([^.]+)$')) = any (source.upload_endings(v_type)) is not true then
    return ops.issue('["name"]', 'issue.not_allowed');
  end if;
  if (v_input ->> 'size')::bigint not between 1 and least(104857600, (source.upload_limit('max_bytes') #>> '{}')::bigint) then
    return ops.issue('["size"]', 'issue.out_of_range');
  end if;
  if not x.ready then return ops.issue('["folder_binding_id"]', 'issue.folder_not_ready'); end if;
  -- One that never got an address counts while the Worker may still be at it.
  if (select count(*) from source.upload y where y.account_id = access.ctx_actor() and y.upload_id is distinct from v_id
      and (y.state = 'open' or y.state = 'opening' and y.started_at > v_now - interval '10 minutes'))
     >= least(20, (source.upload_limit('max_open') #>> '{}')::integer) then
    return ops.issue('[]', 'issue.too_many_open');
  end if;

  if v_id is not null then
    update source.upload y set started_at = v_now, expires_at = v_now + interval '24 hours' where y.upload_id = v_id;
    v_answer := v_before;
  else
    insert into source.upload (tenant_id, account_id, folder_binding_id, health_subject_id, mime_type, size, started_at, expires_at)
    values (access.ctx_tenant(), access.ctx_actor(), x.folder_binding_id, x.marker, v_type, (v_input ->> 'size')::bigint, v_now, v_now + interval '24 hours')
    returning upload_id into v_id;
    perform ops.audit('open_upload', 'upload', v_id, 'committed', null, x.marker);
    v_answer := ops.keep_receipt('open_upload', p, gen_random_uuid(), 'committed', jsonb_build_object('upload_id', v_id), x.marker);
  end if;
  return source.look_at(x) || jsonb_build_object('receipt', v_answer -> 'outcome', 'data', v_answer -> 'data');
end $$;

-- p: upload_id, chain (the folders above the Inbox, as the provider gave them just now), address (encrypted, hex), key_no.
-- Of two that opened a session for one key, both get the address that was kept first.
create function api.keep_upload(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  x    source.inbox;
  v_id constant uuid := (p ->> 'upload_id')::uuid;
  v    jsonb;
begin
  perform access.require_route('rest:openUpload');
  x := source.inbox_of((select u.folder_binding_id from source.upload u where u.upload_id = v_id));
  if x.folder_binding_id is null then raise exception 'there is no such upload' using errcode = 'AD404'; end if;
  if not x.ready or array(select jsonb_array_elements_text(p -> 'chain')) && x.denied then return ops.issue('["folder_binding_id"]', 'issue.folder_not_ready'); end if;
  update source.upload u set state = 'open', encrypted_address = decode(p ->> 'address', 'hex'), key_no = (p ->> 'key_no')::smallint
  where u.upload_id = v_id and u.state = 'opening' and u.expires_at > ops.clock_now();
  v := source.upload_address(v_id);
  if v is null then return ops.issue('["folder_binding_id"]', 'issue.folder_not_ready'); end if;
  return '{"outcome": "kept"}' || v;
end $$;

-- p: id, provider_ref, and found once the provider was asked: file (ref, revision, name, modified_at, size, digest, parent,
-- mime_type, or null when there is none that may be read), chain and failure of the folder. Answers with look before that.
-- Afterwards the file is stored as a sweep stores it, and the receipt is the one of its revision, whoever wrote that.
create function api.complete_upload(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  x     source.inbox;
  u     source.upload;
  r     source.registered;
  f     constant jsonb := p #> '{found,file}';
  v_ref constant text := p ->> 'provider_ref';
  v_id  constant uuid := (p ->> 'id')::uuid;
begin
  perform access.require_route('rest:completeUpload');
  x := source.inbox_of((select y.folder_binding_id from source.upload y where y.upload_id = v_id));
  if x.folder_binding_id is null then return '{"outcome": "not_found"}'; end if;
  if x.marker <> all (access.ctx_subjects('health.write')) then return '{"outcome": "denied"}'; end if;
  select y.state, y.expires_at, y.size, y.item_revision_id into strict u.state, u.expires_at, u.size, u.item_revision_id
  from source.upload y where y.upload_id = v_id for update;
  if u.state <> 'completed' then
    if u.state = 'expired' or u.expires_at <= ops.clock_now() then return ops.issue('["id"]', 'issue.upload_ended'); end if;
    if not x.ready then return ops.issue('["id"]', 'issue.folder_not_ready'); end if;
    if not p ? 'found' then return source.look_at(x); end if;
    if p #>> '{found,failure}' is not null or array(select jsonb_array_elements_text(p #> '{found,chain}')) && x.denied then
      return ops.issue('["id"]', 'issue.folder_not_ready');
    end if;
    if f ->> 'ref' is distinct from v_ref or f ->> 'parent' is distinct from x.root_ref or v_ref = any (x.denied) then
      return ops.issue('["provider_ref"]', 'issue.not_in_folder');
    end if;
    if (f ->> 'size')::bigint is distinct from u.size then return ops.issue('["provider_ref"]', 'issue.size_differs'); end if;
    if not source.may_upload(f ->> 'mime_type') then return ops.issue('["provider_ref"]', 'issue.type_not_allowed'); end if;
    r := source.register_item(x.connection_id, x.drive_binding_id, x.drive_ref, x.root_ref, x.marker, f, null);
    if r.item_revision_id is null then return ops.issue('["provider_ref"]', 'issue.not_in_folder'); end if;
    update source.upload y set state = 'completed', encrypted_address = null, key_no = null, ended_at = ops.clock_now(), item_revision_id = r.item_revision_id
    where y.upload_id = v_id;
    perform ops.audit('complete_upload', 'upload', v_id, 'committed', null, x.marker);
  elsif not exists (select 1 from source.item_revision v join source.drive_item d using (tenant_id, drive_item_id)
                    where v.item_revision_id = u.item_revision_id and d.native_item_ref = v_ref) then
    return ops.issue('["provider_ref"]', 'issue.not_allowed');
  end if;
  -- PostgreSQL 18 skips through the key of the receipts here: the principal in the middle is not known.
  return (select jsonb_build_object('outcome', case u.state when 'completed' then 'replay' else 'committed' end, 'data', jsonb_build_object(
      'receipt_id', t.receipt_id, 'committed_at', t.committed_at, 'item_id', t.result -> 'drive_item_id', 'item_revision_id', t.result -> 'item_revision_id',
      'revision_no', t.result -> 'revision_no', 'intake_id', null))
    from ops.receipt t where t.tenant_id = access.ctx_tenant() and t.operation = 'register_revision'
      and t.request_key = coalesce(r.item_revision_id, u.item_revision_id)::text);
end $$;

grant execute on function source.register_item(uuid, uuid, text, text, uuid, jsonb, uuid), source.upload_endings(text), source.upload_limit(text),
  source.may_upload(text), source.inbox_of(uuid), source.look_at(source.inbox), api.open_upload(jsonb), api.keep_upload(jsonb), api.complete_upload(jsonb) to aidar_app;
