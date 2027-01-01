-- PA-01: a file waits in an Inbox (Data Design 08, A file that waits in a general Inbox, and Folders, rule 12). How it
-- comes in, who sees it, and how a sweep goes on with a file that has the marker of somebody else.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- The columns
------------------------------------------------------------------------------------------------------------------------

-- owner_account_id: nobody has sorted the file yet, so the account that owns the source sees it alone. The file and its
-- evidence say it too, because a name or a date can be found there as well.
alter table source.drive_item add column owner_account_id uuid references access.account;
alter table source.evidence add column owner_account_id uuid references access.account,
  add constraint owner_of_a_file check (owner_account_id is null or kind = 'item_revision');
alter table source.intake
  add column owner_account_id uuid references access.account,
  add column subject_id uuid,                       -- whose a person said that the file is
  add column question text check (question in ('whose', 'moved', 'original')),
  add column moved_to uuid,                         -- the health folder that the file came into. It stays after the answer, so that nobody is asked twice
  add column named_at timestamptz,
  add column declined_at timestamptz,               -- a person said that it is not to be read
  add column closed_at timestamptz,
  add foreign key (tenant_id, subject_id) references access.subject,
  add foreign key (tenant_id, moved_to) references source.folder_binding,
  add constraint closed_with_a_time check ((state = 'closed') = (closed_at is not null)),
  add constraint declined_is_closed check (declined_at is null or closed_as = 'skipped'),
  add constraint question_waits check (question is null or state = 'hold'),
  add constraint moved_somewhere check (question is distinct from 'moved' or moved_to is not null);
create function source.time_entry() returns trigger language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  if new.state <> 'closed' then
    new.closed_at := null;
    new.declined_at := null;
  elsif new.closed_at is null then new.closed_at := ops.clock_now(); end if;
  return new;
end $$;
create trigger end_time before insert or update of state on source.intake for each row execute function source.time_entry();
create index item_revision_digest on source.item_revision (tenant_id, digest) where digest is not null;
create index drive_item_owner on source.drive_item (owner_account_id) where owner_account_id is not null;
create index evidence_owner on source.evidence (owner_account_id) where owner_account_id is not null;
create index intake_owner on source.intake (owner_account_id) where owner_account_id is not null;
create index intake_subject on source.intake (tenant_id, subject_id) where subject_id is not null;
create index intake_moved on source.intake (tenant_id, moved_to) where moved_to is not null;
create index intake_waits on source.intake (tenant_id, folder_binding_id, recorded_at) where state in ('waiting_for_processor', 'claimed');

select ops.open_columns('source.drive_item', '{owner_account_id}');
select ops.open_columns('source.evidence', '{owner_account_id}');
select ops.open_columns('source.intake', '{owner_account_id, subject_id, question, moved_to, named_at, declined_at, closed_at}');
grant select (owner_account_id) on source.drive_item, source.evidence to aidar_app;
grant select (owner_account_id, subject_id, question, moved_to, named_at, declined_at, closed_at, lease_expires_at, lease_generation) on source.intake to aidar_app;
grant select (owner_account_id) on source.drive_item, source.evidence, source.intake to aidar_marker;
update ops.export_object set marker_path = marker_path || '{"not": {"moved_to": "the folder that asks. The answer decides whose the file is"}}' where table_name = 'source.intake'::regclass;
select ops.open_to_closure(t) from unnest('{source.drive_item, source.evidence, source.intake}'::regclass[]) t;

-- A revision is read through its file, so these three are enough.
create policy own_unsorted on source.drive_item as restrictive for all to aidar_app
  using (owner_account_id is null or owner_account_id = (select access.ctx_account()));
create policy own_unsorted on source.evidence as restrictive for all to aidar_app
  using (owner_account_id is null or owner_account_id = (select access.ctx_account()));
create policy own_unsorted on source.intake as restrictive for all to aidar_app
  using (owner_account_id is null or owner_account_id = (select access.ctx_account()));

------------------------------------------------------------------------------------------------------------------------
-- The entry of a file
------------------------------------------------------------------------------------------------------------------------

-- A sweep holds the right for the person of its folder only, and a person may write where nothing may be read. An entry
-- follows its file all the same. So the functions below are of aidar_ctx. They name the workspace and the account of the
-- source themselves, take the marker of the file and answer with IDs.
grant select (tenant_id, drive_item_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, current_revision_id, removed_at, last_seen_at,
    health_subject_id, health_also, owner_account_id),
  update (current_revision_id, removed_at, drive_binding_id, parent_ref, last_seen_at, owner_account_id) on source.drive_item to aidar_ctx;
grant select (tenant_id, item_revision_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, name_label),
  insert (tenant_id, item_revision_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label, row_xid) on source.item_revision to aidar_ctx;
grant select (tenant_id, evidence_id, item_revision_id, availability, owner_account_id), update (availability, owner_account_id),
  insert (tenant_id, evidence_id, kind, connection_id, item_revision_id, source_at, health_subject_id, health_also, owner_account_id, row_xid) on source.evidence to aidar_ctx;
grant select, insert, update on source.intake to aidar_ctx;
grant select (folder_binding_id, connection_id, logical_destination, health_subject_id) on source.folder_binding to aidar_ctx;
grant select (tenant_id, item_revision_id, filing_id) on source.filing to aidar_ctx;
grant select (tenant_id, evidence_id, event_id) on life.event_evidence to aidar_ctx;
grant select (tenant_id, event_id, health_subject_id) on life.event to aidar_ctx;     -- a check of each new evidence reads it
do $$
declare t text;
begin
  foreach t in array '{source.drive_item, source.item_revision, source.evidence, source.intake}'::text[] loop
    execute format('create policy inbox_read on %s for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()))', t);
    if t <> 'source.drive_item' then execute format('create policy inbox_insert on %s for insert to aidar_ctx with check (tenant_id = (select access.ctx_tenant()))', t); end if;
    continue when t = 'source.item_revision';
    execute format('create policy inbox_write on %s for update to aidar_ctx using (tenant_id = (select access.ctx_tenant())) with check (tenant_id = (select access.ctx_tenant()))', t);
  end loop;
  foreach t in array '{source.folder_binding, source.filing, life.event_evidence, life.event}'::text[] loop
    execute format('create policy inbox_read on %s for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()))', t);
  end loop;
end $$;

grant execute on function access.ctx_account() to aidar_ctx;
grant create on schema source to aidar_ctx;     -- only until the functions are there
set local role aidar_ctx;

/* Whether a record already rests on this file: it was filed, or an event names it. */
create function source.is_filed(p_item uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from source.item_revision r where r.tenant_id = access.ctx_tenant() and r.drive_item_id = p_item and (
    exists (select 1 from source.filing f where f.tenant_id = r.tenant_id and f.item_revision_id = r.item_revision_id)
    or exists (select 1 from source.evidence e join life.event_evidence x on x.tenant_id = e.tenant_id and x.evidence_id = e.evidence_id
               where e.tenant_id = r.tenant_id and e.item_revision_id = r.item_revision_id)))
$$;

/* Ends what still waits for a file, except one entry. Nobody declined it: it waits again when the same revision comes back. */
create function source.end_entries(p_item uuid, p_except uuid) returns void
language sql security definer set search_path = pg_catalog, source, pg_temp as $$
  update source.intake x set state = 'closed', closed_as = 'skipped', held_reason = null, question = null, lease_verifier = null, lease_expires_at = null, leased_by = null,
    row_version = x.row_version + 1
  from source.item_revision r where r.tenant_id = access.ctx_tenant() and r.drive_item_id = p_item and x.tenant_id = r.tenant_id and x.item_revision_id = r.item_revision_id
    and x.state <> 'closed' and x.intake_id is distinct from p_except
$$;

/* Says whose unsorted file this is, in the file and in its evidence. Null: everybody who may see its marker sees it. */
create function source.own_file(p_item uuid, p_owner uuid) returns void
language sql security definer set search_path = pg_catalog, source, pg_temp as $$
  update source.drive_item d set owner_account_id = p_owner
  where d.tenant_id = access.ctx_tenant() and d.drive_item_id = p_item and d.owner_account_id is distinct from p_owner;
  update source.evidence e set owner_account_id = p_owner from source.item_revision r
  where r.tenant_id = access.ctx_tenant() and r.drive_item_id = p_item and e.tenant_id = r.tenant_id and e.item_revision_id = r.item_revision_id
    and e.owner_account_id is distinct from p_owner;
  update source.intake i set owner_account_id = p_owner from source.item_revision r
  where r.tenant_id = access.ctx_tenant() and r.drive_item_id = p_item and i.tenant_id = r.tenant_id and i.item_revision_id = r.item_revision_id
    and i.owner_account_id is distinct from p_owner;
$$;

/* A copy of a file whose reading has ended: the same content with the same marker, for the same readers. */
create function source.read_before(p_item uuid, p_digest text, p_owner uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from source.item_revision r join source.drive_item o on o.tenant_id = r.tenant_id and o.drive_item_id = r.drive_item_id
    join source.intake i on i.tenant_id = r.tenant_id and i.item_revision_id = r.item_revision_id
    join source.drive_item d on d.tenant_id = r.tenant_id and d.drive_item_id = p_item
    where r.tenant_id = access.ctx_tenant() and r.digest = p_digest and r.drive_item_id <> p_item and i.closed_as in ('filed', 'event_entry', 'open_item', 'no_action')
      and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(d.health_subject_id, d.health_also) and (i.owner_account_id is null or i.owner_account_id = p_owner))
$$;

/*
 * The entry of the current revision of a file, made when there is none. p_folder: the Inbox in which it lies, or null when it
 * lies in no Inbox. An earlier entry of the file ends, and its question and the answer of a person go on with the new one.
 */
create function source.enter_file(p_item uuid, p_folder uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  c_owner  constant uuid := access.ctx_account();
  d record;
  v source.intake;                                     -- the last entry that was made for the file
  i source.intake;                                     -- the entry of the current revision
  v_open    boolean;
  v_private boolean;
  v_state   text;
  v_reason  text;
  v_closed  text;
begin
  select x.current_revision_id, x.health_subject_id, x.health_also, r.digest, r.name_label into strict d
  from source.drive_item x join source.connection c on c.tenant_id = x.tenant_id and c.connection_id = x.connection_id and c.owner_account_id = c_owner
  join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.current_revision_id
  where x.tenant_id = c_tenant and x.drive_item_id = p_item;
  select x.* into v from source.intake x join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.item_revision_id
  where x.tenant_id = c_tenant and r.drive_item_id = p_item order by x.state = 'closed', r.revision_no desc limit 1 for update of x;
  select * into i from source.intake x where x.tenant_id = c_tenant and x.item_revision_id = d.current_revision_id for update;
  if p_folder is null then
    -- It left the Inbox, so nobody has to read it. What a person is asked about it, and what somebody named, stays.
    if v.folder_binding_id is not null and v.state not in ('closed', 'hold') then
      perform source.end_entries(p_item, null);
      perform source.own_file(p_item, null);
    end if;
    return i.intake_id;
  end if;
  if i.intake_id is not null and (i.state <> 'closed' or i.closed_as <> 'skipped' or i.declined_at is not null) then
    update source.intake x set folder_binding_id = p_folder, row_version = x.row_version + 1
    where x.tenant_id = c_tenant and x.intake_id = i.intake_id and x.folder_binding_id is distinct from p_folder and x.state <> 'closed';
    return i.intake_id;
  end if;

  v_open := coalesce(v.state = 'hold' and v.question in ('whose', 'moved'), false);
  v_private := d.health_subject_id is null and v.subject_id is null and not source.is_filed(p_item);
  perform source.end_entries(p_item, null);
  if exists (select 1 from source.filing y where y.tenant_id = c_tenant and y.item_revision_id = d.current_revision_id)
      or exists (select 1 from source.evidence e join life.event_evidence y on y.tenant_id = e.tenant_id and y.evidence_id = e.evidence_id
                 where e.tenant_id = c_tenant and e.item_revision_id = d.current_revision_id) then v_closed := 'filed';
  elsif v_open then v_reason := 'owner_needed';
  elsif d.name_label ~* '\.(zip|zipx|rar|7z|tar|gz|tgz|bz2|xz)$' then v_reason := 'archive';
  elsif source.read_before(p_item, d.digest, case when v_private then c_owner end) then v_closed := 'duplicate'; end if;
  v_state := case when v_closed is not null then 'closed' when v_reason is not null then 'hold' else 'waiting_for_processor' end;
  v_open := v_open and v_closed is null;
  insert into source.intake as n (tenant_id, folder_binding_id, item_revision_id, state, held_reason, closed_as, question, moved_to, subject_id, named_by, named_at, health_subject_id, health_also)
  values (c_tenant, p_folder, d.current_revision_id, v_state, v_reason, v_closed, case when v_open then v.question end, v.moved_to, v.subject_id,
    case when v_open then v.named_by end, case when v_open then v.named_at end, d.health_subject_id, d.health_also)
  on conflict (tenant_id, item_revision_id) do update set folder_binding_id = excluded.folder_binding_id, state = excluded.state, held_reason = excluded.held_reason,
    closed_as = excluded.closed_as, question = excluded.question, moved_to = excluded.moved_to, subject_id = excluded.subject_id, row_version = n.row_version + 1
  returning n.* into i;
  if v_private then perform source.own_file(p_item, c_owner); end if;
  return i.intake_id;
end $$;

/*
 * A known file with another marker than the folder in which it lies now. In a general Inbox, and in a health folder after a
 * person said whose it is, it goes on with the marker that it has. In a health folder it is held until a person answers, and
 * no revision of it is read. Anywhere else nothing of it is registered, as before.
 */
create function source.register_beside(p_connection uuid, p_binding uuid, p_drive text, p_folder text, p_marker uuid, i jsonb, p_run uuid) returns source.registered
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  v_inbox    uuid;
  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
  v_added    boolean := false;
  v_last     source.intake;
  d record;
begin
  select f.folder_binding_id into v_inbox from source.folder_binding f
  where f.tenant_id = c_tenant and f.drive_binding_id = p_binding and f.state = 'active' and f.connection_id = p_connection;
  if v_inbox is null then return null; end if;
  select x.drive_item_id, x.current_revision_id, x.last_seen_at, x.health_subject_id, x.health_also into d
  from source.drive_item x join source.connection c on c.tenant_id = x.tenant_id and c.connection_id = x.connection_id and c.owner_account_id = access.ctx_account()
  where x.tenant_id = c_tenant and x.connection_id = p_connection and x.drive_ref = p_drive and x.native_item_ref = i ->> 'ref' and x.kind = 'file' for update of x;
  if not found or d.current_revision_id is null then return null; end if;
  select x.* into v_last from source.intake x join source.item_revision r on r.tenant_id = x.tenant_id and r.item_revision_id = x.item_revision_id
  where x.tenant_id = c_tenant and r.drive_item_id = d.drive_item_id order by r.revision_no desc limit 1 for update of x;

  if p_marker is not null and (v_last.question is not null or v_last.moved_to is distinct from v_inbox) then
    if v_last.item_revision_id = d.current_revision_id then
      update source.intake x set state = 'hold', held_reason = 'owner_needed', question = 'moved', moved_to = v_inbox, closed_as = null, lease_verifier = null, lease_expires_at = null,
        leased_by = null, row_version = x.row_version + 1
      where x.tenant_id = c_tenant and x.intake_id = v_last.intake_id and (x.question, x.moved_to) is distinct from ('moved', v_inbox);
    else
      insert into source.intake (tenant_id, folder_binding_id, item_revision_id, state, held_reason, question, moved_to, subject_id, health_subject_id, health_also)
      values (c_tenant, v_inbox, d.current_revision_id, 'hold', 'owner_needed', 'moved', v_inbox, v_last.subject_id, d.health_subject_id, d.health_also);
    end if;
    return null;
  end if;

  if d.last_seen_at is null then                       -- as source.see_item does
    update source.evidence e set availability = 'available' from source.item_revision r
    where r.tenant_id = c_tenant and r.drive_item_id = d.drive_item_id and e.tenant_id = r.tenant_id and e.item_revision_id = r.item_revision_id and e.availability = 'revoked';
  end if;
  select r.item_revision_id into v_revision from source.item_revision r
  where r.tenant_id = c_tenant and r.drive_item_id = d.drive_item_id and r.revision_ref = i ->> 'revision';
  if not found then
    select max(r.revision_no) + 1 into v_no from source.item_revision r where r.tenant_id = c_tenant and r.drive_item_id = d.drive_item_id;
    insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
    values (c_tenant, d.drive_item_id, v_no, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest', (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200))
    returning item_revision_id into v_revision;
    insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id, health_also)
    values (c_tenant, 'item_revision', p_connection, v_revision, (i ->> 'modified_at')::timestamptz, d.health_subject_id, d.health_also) returning evidence_id into v_evidence;
    insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, run_id, health_subject_id, health_also)
    values (c_tenant, access.ctx_kind(), access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
      jsonb_build_object('drive_item_id', d.drive_item_id, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', v_no), p_run, d.health_subject_id, d.health_also);
    v_added := true;
  end if;
  update source.drive_item x set current_revision_id = v_revision, removed_at = null, drive_binding_id = p_binding, parent_ref = p_folder, last_seen_at = ops.clock_now()
  where x.tenant_id = c_tenant and x.drive_item_id = d.drive_item_id;
  perform source.enter_file(d.drive_item_id, v_inbox);
  return row(d.drive_item_id, v_revision, v_added)::source.registered;
end $$;

revoke all on function source.is_filed(uuid), source.end_entries(uuid, uuid), source.read_before(uuid, text, uuid), source.own_file(uuid, uuid), source.enter_file(uuid, uuid),
  source.register_beside(uuid, uuid, text, text, uuid, jsonb, uuid) from public;
grant execute on function source.enter_file(uuid, uuid), source.register_beside(uuid, uuid, text, text, uuid, jsonb, uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema source from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- A sweep and an upload
------------------------------------------------------------------------------------------------------------------------

/* Replaces a text that stands exactly once in a function. */
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

do $$
declare c_register constant regprocedure := 'source.register_item(uuid, uuid, text, text, uuid, jsonb, uuid)';
begin
  perform ops.swap_text(c_register, E'  v_no       integer;\n', E'  v_no       integer;\n  v_inbox    uuid;\n');
  perform ops.swap_text(c_register, E'  -- A file that moved between a health folder and another one keeps its marker. Until a step decides on the older\n  -- revisions, nothing of it is registered, and the sweep says so.\n', '');
  perform ops.swap_text(c_register, 'if not found or d.health_subject_id is distinct from p_marker then return null; end if;',
    E'if not found or d.health_subject_id is distinct from p_marker then\n    return source.register_beside(p_connection, p_binding, p_drive, p_folder, p_marker, i, p_run);\n  end if;');
  perform ops.swap_text(c_register, 'item_revision_id, source_at, health_subject_id)', 'item_revision_id, source_at, health_subject_id, owner_account_id)');
  perform ops.swap_text(c_register, E'(i ->> ''modified_at'')::timestamptz, p_marker)\n', E'(i ->> ''modified_at'')::timestamptz, p_marker, d.owner_account_id)\n');
  perform ops.swap_text(c_register, '  return row(d.drive_item_id, v_revision, v_added)::source.registered;',
    E'  select f.folder_binding_id into v_inbox from source.folder_binding f where f.drive_binding_id = p_binding and f.state = ''active'';\n'
    '  if v_added or d.drive_binding_id is distinct from p_binding or v_inbox is not null and not exists (select 1 from source.intake n where n.item_revision_id = v_revision) then\n'
    '    perform source.enter_file(d.drive_item_id, v_inbox);\n  end if;\n  return row(d.drive_item_id, v_revision, v_added)::source.registered;');
  perform ops.swap_text('api.complete_upload(jsonb)', '''intake_id'', null))',
    '''intake_id'', (select n.intake_id from source.intake n where n.item_revision_id = coalesce(r.item_revision_id, u.item_revision_id))))');
end $$;

drop function ops.swap_text(regprocedure, text, text);
