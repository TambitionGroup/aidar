-- XO-05: where Aidar may have something written, the task lists that an operator reads, and the changes that it carries
-- out (Data Design 08, Reading a task list, and 09, Carrying out an approved change).

set local role aidar_ddl;

-- Changes one place of a function. It goes with the end of this migration.
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- 1. Where Aidar may have something written.

-- Off until the owner of the source sets it. A connection that ends loses it, so that a new one does not bring it back.
alter table source.connection
  add column write_allowed boolean not null default false,
  add constraint writable check (not write_allowed or (list_ref is not null and state not in ('disconnected', 'removed')));
-- At most one calendar of an account, also where one of them cannot be seen by the person just now.
create unique index one_calendar on source.connection (tenant_id, owner_account_id) where kind = 'calendar' and write_allowed;
select ops.open_columns('source.connection', '{write_allowed}');
grant update (write_allowed) on source.connection to aidar_app;
update ops.export_object set restricting_columns = restricting_columns || '{write_allowed}' where table_name = 'source.connection'::regclass;

create function source.end_write() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  new.write_allowed := false;
  return new;
end $$;
create trigger end_write before update on source.connection for each row
  when (new.write_allowed and new.state in ('disconnected', 'removed')) execute function source.end_write();
create trigger journal_narrowed after update on source.connection for each row
  when (old.write_allowed and not new.write_allowed) execute function ops.journal_revocation('connection', 'connection_id', 'write_off');
drop trigger keep on source.connection;
create trigger keep before update on source.connection for each row
  when ((old.account_alias, old.state, old.write_allowed) is distinct from (new.account_alias, new.state, new.write_allowed))
  execute function source.keep_version();

/* Whether an approved change may be written there now, for the person or the operator of the person who owns the source. */
create function source.write_target(p_connection uuid) returns boolean
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from source.connection c where c.connection_id = p_connection and c.owner_account_id = access.ctx_actor()
    and c.state = 'active' and c.write_allowed)
$$;

create function api.set_write_target(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_earlier jsonb;
  v_on      boolean := (p ->> 'on')::boolean;
  c         source.connection;
begin
  perform access.require_route('rest:setWriteTarget');
  v_earlier := ops.earlier_receipt('set_write_target', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select * into c from source.connection x where x.connection_id::text = p ->> 'id' and x.owner_account_id = access.ctx_actor()
    and x.state <> 'removed' for update;
  if not found then
    perform 1 from source.connection x where x.connection_id::text = p ->> 'id' and x.owner_account_id = access.ctx_actor() and x.state <> 'removed';
    return case when found then ops.not_changeable('set_write_target', 'connection') else '{"outcome": "not_found"}' end;
  end if;
  if c.row_version <> (p ->> 'expected_version')::integer then
    return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', c.row_version, 'fields', '{}'::jsonb));
  end if;
  if v_on then
    if c.kind not in ('calendar', 'tasks') or c.state = 'disconnected' then return ops.issue('["on"]', 'issue.not_allowed'); end if;
    -- The person sees by its name which one it is. Only a complete list has named it.
    if c.list_ref is null or not exists (select 1 from source.coverage k where k.connection_id = c.connection_id and k.folder_class = c.kind
        and case c.kind when 'calendar' then k.near_until is not null else k.verified_through is not null end) then
      return ops.issue('["on"]', 'issue.list_unknown');
    end if;
  end if;
  begin
    update source.connection x set write_allowed = v_on where x.connection_id = c.connection_id and x.write_allowed <> v_on;
  exception when unique_violation then
    return ops.issue('["on"]', 'issue.other_calendar');
  end;
  select x.row_version into c.row_version from source.connection x where x.connection_id = c.connection_id;
  perform ops.audit('set_write_target', 'connection', c.connection_id, 'committed', null, c.health_subject_id);
  return ops.keep_receipt('set_write_target', p, gen_random_uuid(), 'committed',
    jsonb_build_object('source_id', c.connection_id, 'write_allowed', v_on, 'row_version', c.row_version), c.health_subject_id);
end $$;

do $$
begin
  perform ops.swap_text('source.describe_source(source.connection, timestamptz)', $t$'list_name', c.list_name,$t$,
    $t$'write_target', case when c.kind in ('calendar', 'tasks') then jsonb_build_object('list_name', c.list_name, 'write_allowed', c.write_allowed) end,$t$);
end $$;

-- 2. A task list is read as a state, like a calendar, but it has no window.

alter table source.coverage drop constraint coverage_folder_class_check,
  add constraint coverage_folder_class_check check (folder_class in ('inbox', 'sent', 'junk', 'drafts', 'archive', 'other', 'calendar', 'tasks',
    'drive_inbox', 'drive_knowledge'));

drop function ops.swap_text(regprocedure, text, text);
grant execute on function source.write_target(uuid), api.set_write_target(jsonb) to aidar_app;
