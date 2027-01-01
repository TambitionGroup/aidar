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

-- 2. A task list is read as a state, like a calendar, but it has no window. An occurrence is a date with its time of day.

alter table source.coverage drop constraint coverage_folder_class_check,
  add constraint coverage_folder_class_check check (folder_class in ('inbox', 'sent', 'junk', 'drafts', 'archive', 'other', 'calendar', 'tasks',
    'drive_inbox', 'drive_knowledge')),
  drop constraint list_of_calendar,
  add constraint list_of_calendar check (folder_class = 'calendar' or num_nonnulls(near_until, full_verified_through, full_until) = 0
    and (listing is null or folder_class = 'tasks'));
alter table life.external_target add column occurrence_time time,
  add constraint time_of_occurrence check (occurrence_time is null or occurrence_on is not null);
select ops.open_columns('life.external_target', '{occurrence_time}');
grant update (occurrence_time, first_read_at) on life.external_target to aidar_app;
drop index life.external_target_entry;
create unique index external_target_entry on life.external_target (tenant_id, provider, target_ref, provider_object_ref, occurrence_on, occurrence_time)
  nulls not distinct where state = 'active' and provider_object_ref is not null;

-- Who else names the event of an item, the item itself left out. And an entry that is hidden can also be a task.
grant select (obligation_id) on life.obligation to aidar_ctx;
grant create on schema access to aidar_ctx;     -- only until the functions are there
grant execute on function ops.swap_text(regprocedure, text, text) to aidar_ctx;
set local role aidar_ctx;
/* Another open item, a case, a meeting, a mail or a proposal that was not refused names the event of this item. */
create function access.event_is_named(p_event uuid, p_but_item uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select exists (select 1 from life.obligation o where o.tenant_id = access.ctx_tenant() and o.event_id = p_event and o.obligation_id <> p_but_item and o.state in ('open', 'waiting', 'pending_approval'))
    or exists (select 1 from life.proposal o where o.tenant_id = access.ctx_tenant() and o.event_id = p_event and o.state in ('proposed', 'approved'))
    or exists (select 1 from knowledge.case_link l where l.tenant_id = access.ctx_tenant() and l.event_id = p_event and l.decision <> 'rejected')
    or exists (select 1 from source.meeting_revision m where m.tenant_id = access.ctx_tenant() and m.occurrence_event_id = p_event)
    or exists (select 1 from source.source_event s where s.tenant_id = access.ctx_tenant() and s.event_id = p_event)
$$;
select ops.swap_text('access.entry_is_hidden(uuid, text, text, text)', $t$and t.purpose = 'calendar' and ($t$, $t$and t.purpose in ('calendar', 'task') and ($t$);
grant execute on function access.event_is_named(uuid, uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

/* The address of a task, when its host is one of this provider. */
create function life.task_link(p_provider text, p_link text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select p_link where p_link ~ case
    when p_provider like 'todoist%' then '^https://(app\.)?todoist\.com/[!-~]+$'
    when p_provider like 'g%' then '^https://tasks\.google\.com/[!-~]+$'
    when p_provider like 'outlook%' or p_provider like 'm%' then '^https://(to-do\.office\.com|to-do\.live\.com|to-do\.microsoft\.com)/[!-~]+$' end
$$;

/* One reading of one task. due_at is in UTC, so that two readings can be compared as texts. */
create function life.task_reading(e jsonb, p_provider text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('present', true, 'title', life.clean_words(e ->> 'title', 300), 'day', d -> 'day', 'time', d -> 'time', 'zone', d -> 'zone',
    'due_at', to_char(((d ->> 'day')::date + (d ->> 'time')::time) at time zone coalesce(d ->> 'zone', access.ctx_zone()) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'repeats', jsonb_typeof(e -> 'repeats') = 'object', 'words', life.clean_words(e -> 'repeats' ->> 'words', 200), 'link', life.task_link(p_provider, e ->> 'link'))
  from (select nullif(e -> 'due', 'null') as d) x
$$;

/* The occurrence as one text: a date, a date with its time, or nothing. For a task that does not repeat it is its due date as last read. */
create function life.place_text(p_day date, p_time time) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(to_char(p_day, 'YYYY-MM-DD') || coalesce(to_char(p_time, ' HH24:MI'), ''), '')
$$;
create function life.reading_place(r jsonb) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select life.place_text((r ->> 'day')::date, (r ->> 'time')::time)
$$;
create function life.task_place(t life.external_target) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when t.occurrence_on is not null then life.place_text(t.occurrence_on, t.occurrence_time) else life.reading_place(t.last_reading) end
$$;

/* The item that an event belongs to, the open one before one that has ended. */
create function life.item_of(p_event uuid) returns uuid
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select e.for_item_id from life.event e where e.event_id = p_event),
    (select o.obligation_id from life.obligation o where o.event_id = p_event order by o.state in ('open', 'waiting', 'pending_approval') desc, o.created_at desc, o.obligation_id limit 1))
$$;

/* One writer at a time for one task of a list. A report of a change takes the same lock. */
create function life.lock_reference(p_connection uuid, p_ref text) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended(p_connection || '/' || p_ref, 0))
$$;

/* Only the list supports this item: no person wrote or changed it, it has no case and no other source, and nothing else names it. */
create function life.list_only(p_event uuid, p_item uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.event e join life.obligation o on o.obligation_id = p_item where e.event_id = p_event and e.for_item_id = p_item and not e.person_wrote and o.case_id is null)
    and not access.event_is_named(p_event, p_item)
    and not exists (select 1 from life.event_version v where v.event_id = p_event and v.actor_kind = 'user')
    and not exists (select 1 from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id where x.event_id = p_event and s.kind <> 'operator_readback')
    -- A correction of the type, the priority or the reminder is a version of the item alone. What the item said before its first
    -- change is no change, and the answer of a person about tasks that are gone rests on the list.
    and not exists (select 1 from life.record_version v left join source.evidence s on s.evidence_id = v.evidence_id
      where v.record_kind = 'deadline' and v.record_id = p_item and v.action <> 'found' and (v.actor_kind = 'user' or s.kind is not null) and s.kind is distinct from 'operator_readback')
$$;

/* Takes the reading of a task that is there. The item follows its title or its due date only where it had the value of the
   reading before, or none at all. So what a person wrote stays, and the two values are an open difference. An item that the
   list ended opens again. One that a person or the provider finished does not. */
create function life.take_task(p_target uuid, p_reading jsonb, p_read_at timestamptz, p_receipt uuid) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_last  jsonb;
  v_item  uuid;
  v_state text;
  v_title text;
  v_due   text;
  v_new   jsonb := '{}';
  v_word  text := 'same';
  t life.external_target;
begin
  -- The item is locked before its target, in the same order as by an approval.
  select life.item_of(x.event_id) into v_item from life.external_target x where x.external_target_id = p_target;
  select o.state into v_state from life.obligation o where o.obligation_id = v_item for update;
  select * into t from life.external_target x where x.external_target_id = p_target and x.state = 'active' for update;
  if not found or t.last_read_at > p_read_at then return 'same'; end if;
  v_last := t.last_reading;
  if v_state = 'cancelled' and t.last_reading -> 'ended' = 'true' then
    if exists (select 1 from life.external_target x join life.obligation o on o.obligation_id = life.item_of(x.event_id) where x.target_ref = t.target_ref and x.purpose = 'task'
        and x.state = 'active' and x.provider_object_ref = t.provider_object_ref and x.external_target_id <> p_target and o.state in ('open', 'waiting', 'pending_approval')) then
      p_reading := p_reading || '{"ended": true}';              -- at most one open item that the list keeps
    else
      perform life.reopen_item(v_item, life.calendar_evidence(t.target_ref::uuid, p_read_at, t.health_subject_id, t.health_also), p_receipt, 'report_tasks');
      v_word := 'changed';
    end if;
  end if;
  update life.external_target x set last_reading = p_reading || case when x.last_reading -> 'joined' = 'true' then '{"joined": true}'::jsonb else '{}' end, last_read_at = p_read_at, gone_at = null,
    first_read_at = coalesce(x.first_read_at, p_read_at), row_version = x.row_version + 1 where x.external_target_id = p_target;
  select o.state, nullif(o.title, '(No title)'), coalesce(to_char(o.due_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), o.due_on::text) into v_state, v_title, v_due
    from life.obligation o where o.obligation_id = v_item;
  if v_state not in ('open', 'waiting') then return v_word; end if;
  if v_title is distinct from p_reading ->> 'title' and (case when v_last ? 'title' then v_title is not distinct from v_last ->> 'title' else v_title is null end) then
    v_new := jsonb_build_object('title', coalesce(p_reading ->> 'title', '(No title)'));
  end if;
  if v_due is distinct from coalesce(p_reading ->> 'due_at', p_reading ->> 'day')
      and (case when v_last ? 'day' then v_due is not distinct from coalesce(v_last ->> 'due_at', v_last ->> 'day') else v_due is null end) then
    v_new := v_new || jsonb_build_object('due_at', p_reading -> 'due_at', 'due_on', case when p_reading ->> 'due_at' is null then p_reading -> 'day' end);
  end if;
  if v_new = '{}' then return v_word; end if;
  perform life.change_item(v_item, v_new, 'list_changed', null, life.calendar_evidence(t.target_ref::uuid, p_read_at, t.health_subject_id, t.health_also), p_receipt, 'report_tasks');
  return 'changed';
end $$;

/* The marker that a task gets, or null when this client may not store it. */
create function life.task_marker(c source.connection, t life.external_target, p_ref text, r jsonb) returns uuid[]
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare v uuid[];
begin
  if t.external_target_id is null and access.entry_is_hidden(c.connection_id, p_ref, null, r ->> 'title') then return null; end if;
  v := life.entry_marker(c, t, p_ref, r ->> 'title', (r ->> 'about')::boolean);
  if not (v <@ access.ctx_subjects('health.read') and v <@ access.ctx_subjects('health.write')) then return null; end if;
  return v;
end $$;

/* The target of a task that exists, marked first where its new words need it, or null when this client may not store them. */
create function life.task_target(c source.connection, t life.external_target, p_ref text, r jsonb, p_receipt uuid) returns life.external_target
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v uuid[] := life.task_marker(c, t, p_ref, r);
begin
  return case when v is not null then life.mark_target(t, v, p_receipt) end;
end $$;

/* The target of this occurrence. A task that began or stopped to repeat at the same date and time is still the same one. */
create function life.find_task(p_connection uuid, p_ref text, r jsonb) returns life.external_target
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select t from life.external_target t cross join (select r -> 'repeats' = 'true' and r ->> 'day' is not null as repeats) w
  where t.target_ref = p_connection::text and t.purpose = 'task' and t.state = 'active' and t.provider_object_ref = p_ref
    and (life.task_place(t) = life.reading_place(r) or not w.repeats and t.occurrence_on is null)
  order by (t.occurrence_on is not null) = w.repeats desc limit 1
$$;

/* Gives a target the occurrence of a reading, and then the reading. */
create function life.move_task(p_target uuid, r jsonb, p_read_at timestamptz, p_receipt uuid) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_repeats boolean := r -> 'repeats' = 'true' and r ->> 'day' is not null;
begin
  update life.external_target x set occurrence_on = case when v_repeats then (r ->> 'day')::date end, occurrence_time = case when v_repeats then (r ->> 'time')::time end
  where x.external_target_id = p_target and coalesce(x.last_read_at <= p_read_at, true)
    and (x.occurrence_on, x.occurrence_time) is distinct from (case when v_repeats then (r ->> 'day')::date end, case when v_repeats then (r ->> 'time')::time end);
  return life.take_task(p_target, r, p_read_at, p_receipt);
end $$;

/* Places a task as it stands now: at the target of its occurrence, beside another occurrence that is still open, at an item
   that fits, or at a new item. new, changed, same, held, or waits: then only the look-up of the other occurrence says whether
   this is the next one or the same one moved. p_after: the occurrence whose look-up was just answered.
   joined stays in the reading of an item that Aidar had before, and the list never ends such an item. */
create function life.place_task(c source.connection, p_ref text, r jsonb, p_read_at timestamptz, p_quiet boolean, p_receipt uuid, p_after uuid default null) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_repeats boolean := r -> 'repeats' = 'true' and r ->> 'day' is not null;
  v_marker  uuid[];
  v_hits    uuid[];
  v_proof   uuid;
  v_item    uuid;
  v_event   uuid;
  v_target  uuid;
  t life.external_target;
begin
  if life.marked_enough() then return 'same'; end if;
  t := life.find_task(c.connection_id, p_ref, r);
  if t.external_target_id is not null then
    t := life.task_target(c, t, p_ref, r, p_receipt);
    if t.external_target_id is null then return 'held'; end if;
    return life.move_task(t.external_target_id, r, p_read_at, p_receipt);
  end if;
  select x.* into t from life.external_target x join life.obligation o on o.obligation_id = life.item_of(x.event_id)
  where x.target_ref = c.connection_id::text and x.purpose = 'task' and x.state = 'active' and x.provider_object_ref = p_ref and x.last_reading -> 'present' = 'true'
    and o.state in ('open', 'waiting', 'pending_approval') and (p_after is null or x.external_target_id <> p_after and x.last_reading -> 'unknown' is distinct from 'true')
  order by x.first_read_at desc, x.external_target_id limit 1;
  if t.external_target_id is not null then
    t := life.task_target(c, t, p_ref, r, p_receipt);
    if t.external_target_id is null then return 'held'; end if;
    update life.external_target x set last_reading = x.last_reading || jsonb_build_object('now', r, 'now_at', p_read_at) where x.external_target_id = t.external_target_id;
    return 'waits';
  end if;
  v_target := access.coming_target(c.connection_id, r);
  if v_target is not null then
    -- An approved new task with exactly these values. A client that may not see it leaves it to the report of the change.
    select * into t from life.external_target x where x.external_target_id = v_target;
    if t.external_target_id is null or not (ops.marker_key(t.health_subject_id, t.health_also) <@ access.ctx_subjects('health.write')) then return 'waits'; end if;
    update life.external_target x set provider_object_ref = p_ref, entry_ref = p_ref, row_version = x.row_version + 1 where x.external_target_id = v_target and x.provider_object_ref is null;
    return life.move_task(v_target, r, p_read_at, p_receipt);
  end if;
  v_marker := life.task_marker(c, null, p_ref, r);
  if v_marker is null then return 'held'; end if;

  if r ->> 'title' is not null and r ->> 'day' is not null then
    -- An approved new task is on its way to this list.
    v_hits := array(select x.external_target_id from life.external_target x join life.obligation o on o.obligation_id = life.item_of(x.event_id)
      where x.target_ref = c.connection_id::text and x.purpose = 'task' and x.state = 'active' and x.provider_object_ref is null
        and ops.marker_key(x.health_subject_id, x.health_also) = ops.marker_key(v_marker[1], nullif(v_marker[2:], '{}'))
        and o.state in ('open', 'waiting') and life.same_task(o.title, o.due_on, o.due_at, r));
    if cardinality(v_hits) = 1 then
      update life.external_target x set provider_object_ref = p_ref, entry_ref = p_ref, first_read_at = p_read_at, last_reading = '{"joined": true}', last_read_at = p_read_at,
        row_version = x.row_version + 1 where x.external_target_id = v_hits[1];
      return life.move_task(v_hits[1], r, p_read_at, p_receipt);
    end if;
    v_hits := array(select o.obligation_id from life.obligation o where o.state in ('open', 'waiting') and life.same_task(o.title, o.due_on, o.due_at, r)
      and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(v_marker[1], nullif(v_marker[2:], '{}'))
      and not exists (select 1 from life.external_target x where x.event_id = o.event_id and x.purpose = 'task' and x.state = 'active'));
  end if;
  begin
    v_proof := life.calendar_evidence(c.connection_id, p_read_at, v_marker[1], nullif(v_marker[2:], '{}'));
    if cardinality(v_hits) = 1 then
      v_item := v_hits[1];
    else
      v_item := life.make_item(jsonb_build_object('title', coalesce(r ->> 'title', '(No title)'), 'kind', 'task', 'domain', case when cardinality(v_marker) = 0 then 'personal' else 'health' end,
        'quiet', p_quiet) || case when r ->> 'due_at' is not null then jsonb_build_object('due_at', r -> 'due_at') when r ->> 'day' is not null then jsonb_build_object('due_on', r -> 'day') else '{}' end,
        v_marker, v_proof, p_receipt);
    end if;
    v_event := life.item_event(v_item, v_proof, p_receipt);
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role) select c.tenant_id, v_event, v_proof, 'notice'
      where not exists (select 1 from life.event_evidence x where x.event_id = v_event and x.evidence_id = v_proof);
    insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref, provider_object_ref, entry_ref, occurrence_on, occurrence_time, first_read_at, last_reading, last_read_at, health_subject_id, health_also)
      values (c.tenant_id, v_event, 'task', c.provider, c.connection_id::text, p_ref, p_ref, case when v_repeats then (r ->> 'day')::date end, case when v_repeats then (r ->> 'time')::time end,
              p_read_at, case when cardinality(v_hits) = 1 then '{"joined": true}'::jsonb else '{}' end, p_read_at, v_marker[1], nullif(v_marker[2:], '{}')) returning external_target_id into v_target;
  exception when unique_violation then
    return 'held';                                               -- a task of a person whom this client may not read
  end;
  perform life.take_task(v_target, r, p_read_at, p_receipt);
  return case when cardinality(v_hits) = 1 then 'same' else 'new' end;
end $$;

/* The title is the same, and the due date. Two times have to be the same too. One that only one side has is no other date. */
create function life.same_task(p_title text, p_due_on date, p_due_at timestamptz, r jsonb) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_title = r ->> 'title' and coalesce(p_due_on, (p_due_at at time zone access.ctx_zone())::date) = coalesce(((r ->> 'due_at')::timestamptz at time zone access.ctx_zone())::date, (r ->> 'day')::date)
    and coalesce(p_due_at = (r ->> 'due_at')::timestamptz, true)
$$;

/* Notes that a task is not there any more. The values of the last reading stay beside it. */
create function life.task_left(p_target uuid, p_read_at timestamptz, p_more jsonb default '{}') returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  update life.external_target x set last_reading = coalesce(x.last_reading, '{}') - '{now,now_at,unknown,ended}'::text[] || '{"present": false}' || p_more, last_read_at = p_read_at, gone_at = null,
    row_version = x.row_version + 1 where x.external_target_id = p_target
$$;

/* A task that is gone. An item that only the list supports is cancelled. Every other one stays, with the difference. */
create function life.end_gone_task(t life.external_target, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_item uuid := life.item_of(t.event_id);
  v_ends boolean := exists (select 1 from life.obligation o where o.obligation_id = v_item and o.state in ('open', 'waiting')) and t.last_reading -> 'joined' is distinct from 'true' and life.list_only(t.event_id, v_item);
begin
  perform 1 from life.obligation o where o.obligation_id = v_item for update;
  perform life.task_left(t.external_target_id, t.gone_at, case when v_ends then '{"ended": true}'::jsonb else '{}' end);
  if v_ends then
    perform life.end_item(v_item, 'cancelled', null, null, life.calendar_evidence(t.target_ref::uuid, t.gone_at, t.health_subject_id, t.health_also), p_receipt, 'report_tasks', false);
  end if;
end $$;

/* The tasks that the standing list does not have and nobody has looked up yet. With p_listed only those whose reference stands
   in the list for another occurrence. */
create function life.missing_tasks(v source.coverage) returns table (external_target_id uuid, task_ref text, place text, listed boolean)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select t.external_target_id, t.provider_object_ref, life.task_place(t),
    coalesce((t.last_reading ->> 'now_at')::timestamptz = l.read_at, false) or exists (select 1 from life.external_target x where x.target_ref = t.target_ref and x.purpose = 'task'
      and x.state = 'active' and x.provider_object_ref = t.provider_object_ref and (x.last_read_at = l.read_at or (x.last_reading ->> 'now_at')::timestamptz = l.read_at))
  from (select (v.listing ->> 'read_at')::timestamptz as read_at) l, life.external_target t
  where t.target_ref = v.connection_id::text and t.purpose = 'task' and t.state = 'active' and t.last_reading -> 'present' = 'true'
    and t.first_read_at < l.read_at and t.last_read_at < l.read_at and t.gone_at is null
$$;
create function life.missing_tasks_json(v source.coverage, p_listed_only boolean default false) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with m as materialized (select x.*, row_number() over (order by x.listed desc, nullif(x.place, '') nulls last, x.external_target_id) as n from life.missing_tasks(v) x)
  select jsonb_build_object('total', (select count(*) from m), 'tasks', coalesce((select jsonb_agg(jsonb_build_object('task_ref', m.task_ref, 'occurrence_on', nullif(left(m.place, 10), ''),
    'occurrence_time', nullif(substr(m.place, 12), '')) order by m.n) from m where m.n <= 50 and (m.listed or not p_listed_only)), '[]'))
$$;

/* Applies every reading of this list that says that a task is gone, unless it is too much to be believed. True when a person
   has to be asked first. A list has no window, so a later complete list answers the question when it stays within the limits. */
create function life.settle_gone_tasks(v source.coverage, p_force boolean, p_receipt uuid) returns boolean
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_now  timestamptz := ops.clock_now();
  v_all  integer := (v.listing ->> 'held_base')::integer;
  v_left integer;
  v_gone integer;
  v_detail jsonb;
  t life.external_target;
  c source.connection;
begin
  select count(*) into v_left from life.external_target x where x.target_ref = v.connection_id::text and x.purpose = 'task' and x.state = 'active' and x.gone_at is not null;
  if v_left = 0 then return false; end if;
  v_gone := v_left + coalesce((v.listing ->> 'applied')::integer, 0);
  if not p_force and (v_gone > 10 or v_all >= 4 and v_gone * 2 > v_all) then
    select * into strict c from source.connection x where x.connection_id = v.connection_id;
    select jsonb_build_object('held', v_all, 'listed', v.listing -> 'listed', 'read_at', v.listing -> 'read_at', 'would_end', v_left,
        'which', md5(string_agg(x.external_target_id::text, ',' order by x.external_target_id))) into v_detail
      from life.external_target x where x.target_ref = v.connection_id::text and x.purpose = 'task' and x.state = 'active' and x.gone_at is not null;
    update ops.exception x set last_seen = v_now, detail = v_detail
      where x.state = 'open' and x.kind = 'calendar_emptied' and x.connection_id = v.connection_id;
    if not found then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, next_action, health_subject_id, detail)
        values (c.tenant_id, 'calendar_emptied', 'tasks', c.connection_id, c.connection_id, c.owner_account_id, 'say_if_removed', c.health_subject_id, v_detail);
    end if;
    return true;
  end if;
  for t in select * from life.external_target x where x.target_ref = v.connection_id::text and x.purpose = 'task' and x.state = 'active' and x.gone_at is not null order by x.external_target_id loop
    perform life.end_gone_task(t, p_receipt);
  end loop;
  update source.coverage x set listing = x.listing || jsonb_build_object('applied', v_gone) where x.connection_id = v.connection_id and x.folder_class = v.folder_class;
  return false;
end $$;

/* What was found for one missing occurrence (rule 4). changed, same or held. */
create function life.answer_task(c source.connection, t life.external_target, x jsonb, p_read_at timestamptz, p_quiet boolean, p_receipt uuid) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  f       jsonb := x -> 'found';
  v_ref   text := t.provider_object_ref;
  v_item  uuid := life.item_of(t.event_id);
  v_open  boolean := exists (select 1 from life.obligation o where o.obligation_id = v_item and o.state in ('open', 'waiting', 'pending_approval'));
  v_present jsonb := case when (t.last_reading ->> 'now_at')::timestamptz = p_read_at then t.last_reading -> 'now' end;      -- as the list shows it
  v_now   jsonb := nullif(coalesce(f -> 'now', case when f ? 'task_ref' then f end), 'null');                            -- as the look-up found it
  v_word  text := 'same';
  v_proof uuid;
  n life.external_target;
begin
  if life.marked_enough() then return 'same'; end if;
  if v_now ->> 'task_ref' = v_ref then
    v_now := life.task_reading(v_now, c.provider) || jsonb_build_object('about', v_now ->> 'about_health' = 'yes');
    n := life.find_task(c.connection_id, v_ref, v_now);
  elsif not f ? 'completed_at' then
    v_now := null;                                               -- not the task that was asked about
  end if;

  if f ? 'completed_at' then
    v_proof := life.calendar_evidence(c.connection_id, (f ->> 'completed_at')::timestamptz, t.health_subject_id, t.health_also);
    if v_open and life.end_item(v_item, 'done', ((f ->> 'completed_at')::timestamptz at time zone access.ctx_zone())::date, null, v_proof, p_receipt, 'report_tasks', false) ->> 'outcome' = 'done' then
      v_word := 'changed';
    end if;
    perform life.task_left(t.external_target_id, p_read_at, jsonb_build_object('completed_at', f -> 'completed_at'));
    v_present := coalesce(case when v_now ->> 'present' is not null then v_now end, v_present);
  elsif v_now is not null and (f ? 'not_completed' or n.external_target_id = t.external_target_id) then
    t := life.task_target(c, t, v_ref, v_now, p_receipt);
    if t.external_target_id is null then return 'held'; end if;
    if not v_open and n.external_target_id is distinct from t.external_target_id then
      perform life.task_left(t.external_target_id, p_read_at);   -- it was finished here, and the task is at another date now
      v_present := v_now;
    elsif coalesce(n.external_target_id, t.external_target_id) = t.external_target_id then
      return life.move_task(t.external_target_id, v_now, p_read_at, p_receipt);
    else
      -- After an earlier cannot_read both have an item. The task is one, so the earlier item gives way.
      n := life.task_target(c, n, v_ref, v_now, p_receipt);
      if n.external_target_id is null then return 'held'; end if;
      perform life.replace_item(v_item, life.item_of(n.event_id), life.calendar_evidence(c.connection_id, p_read_at, t.health_subject_id, t.health_also), p_receipt, 'report_tasks');
      perform life.task_left(t.external_target_id, p_read_at);
      update life.external_target o set state = 'ended' where o.external_target_id = t.external_target_id;
      perform life.move_task(n.external_target_id, v_now, p_read_at, p_receipt);
      return 'changed';
    end if;
  elsif f = '"gone"' and not (select m.listed from life.missing_tasks((select v from source.coverage v where v.connection_id = c.connection_id and v.folder_class = 'tasks')) m
      where m.external_target_id = t.external_target_id) then
    if v_open then update life.external_target o set gone_at = p_read_at where o.external_target_id = t.external_target_id;
    else perform life.task_left(t.external_target_id, p_read_at); end if;
    return 'same';
  elsif v_open then
    update life.external_target o set last_reading = o.last_reading - '{now,now_at}'::text[] || '{"unknown": true}' where o.external_target_id = t.external_target_id;
  elsif v_present is not null then
    perform life.task_left(t.external_target_id, p_read_at, '{"unknown": true}');
  end if;
  if v_present is not null and life.place_task(c, v_ref, v_present, p_read_at, p_quiet, p_receipt, t.external_target_id) = 'held' then return 'held'; end if;
  return v_word;
end $$;

/* What is wrong with the due date of a task, as path and reason, or null. */
create function life.task_issue(e jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when e -> 'due' ->> 'zone' is not null and not ops.is_zone(e -> 'due' ->> 'zone') then '[["due", "zone"], "issue.bad_format"]'::jsonb end
$$;

/* The tasks of a list, and the answers about the missing ones. Each part writes its tasks at once. Only the last part of a list
   that holds every task moves what is verified, and only then something can be missing. */
create function api.report_tasks(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_tasks';
  i         jsonb := p -> 'input';
  r         jsonb := i -> 'report';
  v_now     timestamptz := ops.clock_now();
  v_read    timestamptz := (r ->> 'read_started_at')::timestamptz;
  v_date    date := (i -> 'slot' ->> 'local_date')::date;
  v_time    time := (i -> 'slot' ->> 'local_time')::time;
  v_slot    timestamp := v_date + v_time;
  v_list    boolean := r ->> 'mode' = 'list';
  v_part    integer := (r ->> 'part')::integer;
  v_last    jsonb := nullif(r -> 'last', 'null');
  v_items   jsonb := coalesce(r -> 'tasks', r -> 'answers');
  v_receipt uuid := gen_random_uuid();
  v_state   jsonb;                                               -- what is known of this list
  v_old     boolean;
  v_same_list boolean;
  v_outcome text;
  v_done    boolean := false;
  v_question boolean := false;
  v_counts  jsonb := '{"new": 0, "changed": 0, "same": 0}';
  v_held    jsonb := '[]';
  v_links   jsonb := '[]';
  v_word    text;
  v_result  jsonb;
  v_earlier jsonb;
  v_have    bigint;
  v_reading jsonb;
  x         record;
  c source.connection;
  v source.coverage;
  t life.external_target;
begin
  perform access.require_route('mcp:report_tasks');
  if 'mail_slot' <> all (access.ctx_writer_roles()) or not access.hold_writer('mail_slot') then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  select * into c from source.connection k where k.connection_id::text = i ->> 'binding' and k.state <> 'removed' and k.owner_account_id = access.ctx_actor();
  select * into v from source.coverage k where k.connection_id = c.connection_id and k.folder_class = 'tasks' and k.mode = 'slot' for update;
  -- Again, because another report can have named the list while this one waited.
  select * into c from source.connection k where k.connection_id = c.connection_id and k.state <> 'removed';
  if v_earlier is not null then
    -- The missing tasks are never stored. Who sends the last part again gets those that are still missing.
    if v_last is not null and (v.listing ->> 'read_at')::timestamptz = v_read and v.listing -> 'complete' = 'true' then
      v_earlier := jsonb_set(v_earlier, '{data,missing}', life.missing_tasks_json(v));
    end if;
    return v_earlier;
  end if;

  if c.connection_id is null then
    perform ops.audit(c_operation, 'connection', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  elsif c.kind <> 'tasks' then
    return ops.issue('["binding"]', 'issue.not_allowed');
  elsif c.state <> 'active' or v.connection_id is null then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  elsif c.list_ref <> i ->> 'list_ref' then
    return ops.issue('["list_ref"]', 'issue.other_list');
  end if;
  if v_time <> all (v.slot_times) or v_slot at time zone access.ctx_zone() not between v.slots_from and v_now then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
  if v_read > v_now + interval '5 minutes' then return ops.issue('["report", "read_started_at"]', 'issue.out_of_range'); end if;

  v_state := v.listing;
  v_old := coalesce((v_state ->> 'read_at')::timestamptz > v_read, false);
  v_same_list := coalesce((v_state ->> 'read_at')::timestamptz = v_read, false);
  if v_list and v_same_list then
    if (v_state ->> 'slot')::timestamp <> v_slot then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
    if v_state -> 'done' = 'true' or v_state -> 'parts' @> to_jsonb(v_part)
        or v_last is not null and v_part < (select max(n::integer) from jsonb_array_elements_text(v_state -> 'parts') n) then
      return ops.issue('["report", "part"]', 'issue.not_allowed');
    end if;
  elsif v_list and not v_old then
    if (v_state ->> 'slot')::timestamp >= v_slot then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
    v_state := jsonb_build_object('read_at', v_read, 'slot', v_slot, 'parts', '[]'::jsonb, 'held', 0, 'left', 0, 'done', false);
  end if;
  for x in select n - 1 as at, life.task_issue(case when v_list then k when k -> 'found' ? 'now' then k -> 'found' -> 'now' else k -> 'found' end) as issue,
        case when v_list then '[]' when k -> 'found' ? 'now' then '["found", "now"]' else '["found"]' end::jsonb as path, (k -> 'found' ->> 'completed_at')::timestamptz as completed
      from jsonb_array_elements(v_items) with ordinality a (k, n) order by n loop
    if x.issue is not null then return ops.issue(jsonb_build_array('report', case when v_list then 'tasks' else 'answers' end, x.at) || x.path || (x.issue -> 0), x.issue ->> 1); end if;
    if x.completed > v_now + interval '5 minutes' then return ops.issue(jsonb_build_array('report', 'answers', x.at, 'found', 'completed_at'), 'issue.out_of_range'); end if;
  end loop;

  update source.connection k set list_ref = i ->> 'list_ref', list_name = i ->> 'list_name'
  where k.connection_id = c.connection_id and (k.list_ref, k.list_name) is distinct from (i ->> 'list_ref', i ->> 'list_name');
  perform life.lock_reference(c.connection_id, k.ref) from (select distinct e ->> 'task_ref' as ref from jsonb_array_elements(v_items) e order by 1) k;

  -- A task that was moved is taken before one that was done, and both before the rest: so the present occurrence finds its item.
  for x in select n as at, k as item from jsonb_array_elements(v_items) with ordinality a (k, n)
      order by case when k -> 'found' ? 'not_completed' then 0 when k -> 'found' ? 'completed_at' then 1 else 2 end, n loop
    v_word := 'same';
    if v_list then
      if x.item ->> 'link' is not null and life.task_link(c.provider, x.item ->> 'link') is null then v_links := v_links || to_jsonb(x.at); end if;
      if not v_old then
        v_reading := life.task_reading(x.item, c.provider);
        v_reading := v_reading || jsonb_build_object('about', x.item ->> 'about_health' = 'yes');
        v_word := life.place_task(c, x.item ->> 'task_ref', v_reading, v_read, v.verified_through is null, v_receipt);
        if v_word = 'waits' then
          v_state := v_state || jsonb_build_object('left', (v_state ->> 'left')::integer + 1);
          v_word := 'same';
        end if;
      end if;
    elsif v_same_list and v_state -> 'complete' = 'true' then
      -- An answer holds only for an occurrence that is still missing.
      select * into t from life.external_target o where o.target_ref = c.connection_id::text and o.purpose = 'task' and o.state = 'active' and o.provider_object_ref = x.item ->> 'task_ref'
        and life.task_place(o) = life.place_text((x.item ->> 'occurrence_on')::date, (x.item ->> 'occurrence_time')::time)
        and o.last_read_at < v_read and o.gone_at is null and o.last_reading -> 'present' = 'true' order by o.external_target_id limit 1;
      if found then v_word := life.answer_task(c, t, x.item, v_read, v.verified_through is null, v_receipt); end if;
    end if;
    if v_word = 'held' then v_held := v_held || jsonb_build_object('entry', x.at, 'reason', 'no_health_right');
    else v_counts := jsonb_set(v_counts, array[v_word], to_jsonb((v_counts ->> v_word)::integer + 1)); end if;
  end loop;
  if v_held <> '[]' then
    update ops.exception k set last_seen = v_now where k.state = 'open' and k.kind = 'calendar_held' and k.connection_id = c.connection_id;
    if not found then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, reason, next_action, health_subject_id)
        values (c.tenant_id, 'calendar_held', 'tasks', c.connection_id, c.connection_id, c.owner_account_id, 'no_health_right', 'allow_health', c.health_subject_id);
    end if;
  end if;

  if v_list and not v_old then
    v_state := v_state || jsonb_build_object('parts', v_state -> 'parts' || to_jsonb(v_part), 'held', (v_state ->> 'held')::integer + jsonb_array_length(v_held));
  end if;
  if v_list and v_last is not null then
    v_outcome := v_last ->> 'outcome';
    if v_outcome = 'completed' and not v_old then
      select count(*) into v_have from life.external_target o where o.target_ref = c.connection_id::text and o.purpose = 'task' and o.state = 'active' and o.last_read_at = v_read;
      if v_state -> 'held' <> '0' then v_outcome := 'held';
      elsif (v_last ->> 'total')::bigint > 500 or jsonb_array_length(v_state -> 'parts') <> v_part
          or v_have + (v_state ->> 'left')::bigint <> (v_last ->> 'total')::bigint then v_outcome := 'partial'; end if;
    end if;
    v_done := v_outcome = 'completed' and not v_old;
    if not v_old then
      v_state := v_state || jsonb_build_object('done', true, 'complete', v_done, 'applied', 0) || case when v_done then jsonb_build_object('listed', v_last -> 'total',
        'held_base', (select count(*) from life.external_target o join life.obligation b on b.obligation_id = life.item_of(o.event_id) where o.target_ref = c.connection_id::text and o.purpose = 'task'
          and o.state = 'active' and o.last_reading -> 'present' = 'true' and o.first_read_at < v_read and b.state in ('open', 'waiting', 'pending_approval'))) else '{}' end;
    end if;
  end if;
  if not v_old and v_list then
    update source.coverage k set listing = v_state, verified_through = case when v_done then v_read else k.verified_through end
    where k.connection_id = c.connection_id and k.folder_class = v.folder_class;
  end if;
  if v_list and v_last is not null then
    update source.coverage k set
      last_outcome = case when k.last_outcome_at > v_read then k.last_outcome else v_outcome end, last_outcome_at = greatest(k.last_outcome_at, v_read),
      slot_outcome = case when k.slot_outcome_at > v_read then k.slot_outcome else v_outcome end, slot_outcome_at = greatest(k.slot_outcome_at, v_read)
    where k.connection_id = c.connection_id and k.folder_class = v.folder_class;
    -- A source of one person's health is left out, because the row of the run is shared by all sources.
    if c.health_subject_id is null then
      insert into ops.run (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
        values (c.tenant_id, access.ctx_actor(), access.ctx_principal(), 'personal', 'mail_slot', 'schedule', 'operator', v_date, v_time, access.ctx_zone()) on conflict do nothing;
      update ops.run k set coverage = coalesce(k.coverage, '{}') || jsonb_build_object(c.connection_id || '/tasks',
        jsonb_build_object('outcome', v_outcome, 'read_at', v_read, 'entries', (v_last ->> 'total')::bigint))
      where k.origin = 'operator' and k.client_grant_id = access.ctx_principal() and k.kind = 'mail_slot' and k.slot_local_date = v_date and k.slot_local_time = v_time;
    end if;
  end if;
  select * into v from source.coverage k where k.connection_id = c.connection_id and k.folder_class = 'tasks';
  if v_done then
    v_result := life.missing_tasks_json(v);
    if (select count(*) from life.missing_tasks(v) m where not m.listed) > 50 then
      -- Nobody looks up so many. The person is asked at once. A task that stands in the list at another date is still looked up.
      v_result := life.missing_tasks_json(v, true);
      update life.external_target o set gone_at = v_read where o.external_target_id in (select m.external_target_id from life.missing_tasks(v) m where not m.listed);
    end if;
  end if;
  if v_done or not v_list and v_same_list and v_state -> 'complete' = 'true' then v_question := life.settle_gone_tasks(v, false, v_receipt); end if;
  if v_done then
    update ops.exception k set state = 'resolved', closed_at = v_now, closed_reason = case k.kind when 'calendar_held' then 'seen_again' else 'replaced' end
    where k.state = 'open' and k.connection_id = c.connection_id and (k.kind = 'calendar_held' or k.kind = 'calendar_emptied' and not v_question);
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', coalesce(v_outcome, 'completed'), c.health_subject_id);
  v_earlier := ops.keep_receipt(c_operation, p, v_receipt, 'committed', v_counts || jsonb_build_object('held', v_held, 'links_left_out', v_links, 'verified_through', v.verified_through)
    || case when v_question then '{"question": true}' else '{}'::jsonb end, c.health_subject_id);
  return case when v_result is null then v_earlier else jsonb_set(v_earlier, '{data,missing}', v_result) end;
end $$;

/* removed_there applies what the readings said, where no later one says something else. reading_wrong drops it, and then the
   calendar or the list is not verified until the next complete list. */
create or replace function life.answer_emptied(p_connection uuid, p_removed boolean) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v source.coverage;
begin
  select * into strict v from source.coverage x where x.connection_id = p_connection and x.folder_class in ('calendar', 'tasks') for update;
  if p_removed and v.folder_class = 'tasks' then
    perform life.settle_gone_tasks(v, true, null);
  elsif p_removed then
    perform life.settle_gone(v, true);
  else
    update life.external_target x set gone_at = null where x.target_ref = p_connection::text and x.purpose in ('calendar', 'task') and x.state = 'active' and x.gone_at is not null;
    update source.coverage x set near_until = null, full_verified_through = null, full_until = null, listing = x.listing || '{"complete": false, "wrong": true}'
    where x.connection_id = p_connection and x.folder_class = v.folder_class;
  end if;
end $$;

-- 3. The approved changes (Carrying out an approved change, rules 4, 6, 7 and 8; Operator Contracts R4).

-- When the operator last asked for a change directly before its write, the time of the reading that decided, and whether anything
-- was written at all. Nothing was when the intended state stood there already.
alter table life.effect add column asked_at timestamptz, add column read_at timestamptz, add column wrote boolean;
select ops.open_columns('life.effect', '{asked_at,read_at,wrote}');

-- Who held a function before, and until when. A change that this client received may still be on its way.
alter table access.writer_role add column held_by uuid, add column held_until timestamptz,
  add constraint held_by_one check ((held_by is null) = (held_until is null));
grant select (held_by, held_until) on access.writer_role to aidar_ctx, aidar_export;
create function access.keep_former_writer() returns trigger
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
begin
  new.held_by := old.client_grant_id;
  new.held_until := ops.clock_now();
  return new;
end $$;
create trigger former before update on access.writer_role for each row
  when (old.client_grant_id is not null and old.client_grant_id is distinct from new.client_grant_id) execute function access.keep_former_writer();

/* Every wanted value stands in this reading. Instants are compared and not their texts, and a zone counts only when it is all
   that was wanted. A day without a time is compared as a day. */
create function life.values_stand(p_want jsonb, r jsonb) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(bool_and(case
    when w.key in ('start', 'end') then w.value::timestamptz is not distinct from (r ->> w.key)::timestamptz
    when w.key in ('first', 'last') then w.value::date is not distinct from (r ->> w.key)::date
    when w.key in ('day', 'time') and p_want ->> 'day' is not null and p_want ->> 'time' is not null and r ->> 'due_at' is not null then
      ((p_want ->> 'day')::date + (p_want ->> 'time')::time) at time zone coalesce(p_want ->> 'zone', access.ctx_zone()) = (r ->> 'due_at')::timestamptz
    when w.key = 'day' then w.value::date is not distinct from (r ->> 'day')::date
    when w.key = 'time' then w.value::time is not distinct from (r ->> 'time')::time
    when w.key = 'zone' then p_want - 'zone' <> '{}' or w.value is not distinct from r ->> 'zone'
    when w.key = 'title' then life.clean_words(w.value, 300) is not distinct from r ->> 'title'
    when w.key = 'place' then life.clean_words(w.value, 200) is not distinct from r ->> 'place'
    else false end), true)
  from jsonb_each_text(p_want) w
$$;

/* What a reading shows of a change. present: the intended state. absent: what stood there before. different: neither. */
create function life.change_seen(a jsonb, r jsonb) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case a ->> 'action'
    when 'create' then case when not x.there then 'absent' when life.values_stand(a -> 'set', r) then 'present' else 'different' end
    when 'change' then case when not x.there then 'different' when life.values_stand(a -> 'set', r) then 'present'
      when life.values_stand(a -> 'expect', r) then 'absent' else 'different' end
    -- The provider has its own record of a completion. A task that is only gone is none. One that stands at the same date again is none
    -- of this date.
    when 'complete' then case when r ? 'completed_at' then case when x.now is null or life.reading_place(x.now) <> x.place then 'present' else 'absent' end
      when x.there and life.reading_place(r) = x.place and life.values_stand(a -> 'expect', r) then 'absent' else 'different' end
    when 'cancel' then case when r ? 'completed_at' then 'different' when not x.there or r ->> 'state' = 'cancelled' then 'present'
      when life.values_stand(a -> 'expect', r) then 'absent' else 'different' end end
  from (select r -> 'present' = 'true' as there, nullif(r -> 'now', 'null') as now,
    case when a ->> 'action' = 'complete' then case when jsonb_typeof(a -> 'occurrence') = 'object'
      then life.place_text((a -> 'occurrence' ->> 'on')::date, (a -> 'occurrence' ->> 'time')::time) else life.reading_place(a -> 'expect') end end as place) x
$$;

/* One reading of a report in the shape of Aidar: an entry, a task, a completed task with what is left of it, or nothing there. */
create function life.found_reading(f jsonb, p_provider text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when f ? 'entry_ref' then life.calendar_reading(f, p_provider) || jsonb_build_object('about', f ->> 'about_health' = 'yes')
    when f ? 'task_ref' then life.task_reading(f, p_provider) || jsonb_build_object('about', f ->> 'about_health' = 'yes')
    when f ? 'completed_at' then jsonb_build_object('present', false, 'completed_at', f -> 'completed_at',
      'now', case when jsonb_typeof(f -> 'now') = 'object' then life.task_reading(f -> 'now', p_provider) || jsonb_build_object('about', f -> 'now' ->> 'about_health' = 'yes') end)
    else '{"present": false}' end
$$;

/* What is wrong with one reading of a report, as path and reason, or null. */
create function life.found_issue(f jsonb, p_kind text, p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when jsonb_typeof(f) = 'string' then null
    when (f ? 'entry_ref') <> (p_kind = 'calendar') then '[[], "issue.not_allowed"]'::jsonb
    when f ? 'entry_ref' then life.entry_issue(f)
    when f ? 'task_ref' then life.task_issue(f)
    when (f ->> 'completed_at')::timestamptz > p_now + interval '5 minutes' then '[["completed_at"], "issue.out_of_range"]'
    when jsonb_typeof(f -> 'now') = 'object' then jsonb_set(life.task_issue(f -> 'now'), '{0}', '["now"]'::jsonb || (life.task_issue(f -> 'now') -> 0)) end
$$;

/* Whether a reading is about the entry or the task of this change. An occurrence is known by its series and its date, because
   its own reference can change. A new one has no reference yet. */
create function life.found_here(t life.external_target, f jsonb, a jsonb) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when jsonb_typeof(f) = 'string' or a ->> 'action' = 'create' or t.provider_object_ref is null then true
    when f ? 'task_ref' then f ->> 'task_ref' = t.provider_object_ref
    when f ? 'completed_at' then coalesce(f -> 'now' ->> 'task_ref' = t.provider_object_ref, true)
    when t.series_ref is not null and f ->> 'series_ref' is not null then f ->> 'series_ref' = t.series_ref and (a ->> 'scope' = 'series' or life.occurrence_day(f) = t.occurrence_on)
    else f ->> 'entry_ref' = coalesce(t.entry_ref, t.provider_object_ref) or a ->> 'scope' = 'series' and f ->> 'entry_ref' = t.series_ref end
$$;

/* One entry or task without words that say something new about somebody's health at a record without a marker. */
create function life.known_part(t life.external_target, r jsonb, a jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when t.health_subject_id is null and r -> 'about' = 'true' and not coalesce(
      (r ->> 'title' is null or r ->> 'title' in (a -> 'set' ->> 'title', a -> 'expect' ->> 'title', t.last_reading ->> 'title'))
      and (r ->> 'place' is null or r ->> 'place' in (a -> 'set' ->> 'place', a -> 'expect' ->> 'place', t.last_reading ->> 'place')), false)
    then r - '{title,place,words,link}'::text[] else r end
$$;

/* A reading without such words, also in what is left of a completed task. The next list marks the record first and writes them
   then. */
create function life.known_words(t life.external_target, r jsonb, a jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select life.known_part(t, r, a) || case when jsonb_typeof(r -> 'now') = 'object' then jsonb_build_object('now', life.known_part(t, r -> 'now', a)) else '{}' end
$$;

-- The client that carries changes out holds no right to write a life record, and a report must not be lost because its client may
-- not read the record. So these functions read and write for it, and only what belongs to the sources of its own account.
do $$
declare r record;
begin
  for r in select * from (values
      ('life.effect', 'effect_id, external_target_id, proposal_id, revision_no, item_no, attempt_no, writeback_kind, before_state, attempted_action, provider_readback, state, error_class, ended_at, late_open, receipt_id, recorded_at, asked_at, read_at, wrote',
        'before_state, provider_readback, state, error_class, receipt_id, late_open, asked_at, read_at, wrote'),
      ('life.effect_check', 'effect_id, check_no, asked_at, checked_at, outcome', 'checked_at, outcome, readback, receipt_id')) t (name, reads, writes) loop
    execute format('create policy ctx_named on %s for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()))', r.name);
    execute format('create policy ctx_report on %s for update to aidar_ctx using (tenant_id = (select access.ctx_tenant())) with check (tenant_id = (select access.ctx_tenant()))', r.name);
    execute format('grant select (tenant_id, %s), update (%s) on %s to aidar_ctx', r.reads, r.writes, r.name);
  end loop;
end $$;
create policy ctx_report on life.external_target for update to aidar_ctx using (tenant_id = (select access.ctx_tenant())) with check (tenant_id = (select access.ctx_tenant()));
grant select on life.external_target to aidar_ctx;
grant update (provider_object_ref, entry_ref, series_ref, occurrence_on, occurrence_time, first_read_at, last_reading, last_read_at, row_version) on life.external_target to aidar_ctx;
grant select (proposal_id, health_subject_id, health_also, current_revision_no, state) on life.proposal to aidar_ctx;
grant select (provider, health_also, list_ref, list_name, write_allowed) on source.connection to aidar_ctx;
grant select on life.open_change to aidar_ctx;
grant execute on function life.values_stand(jsonb, jsonb), life.change_seen(jsonb, jsonb), life.found_reading(jsonb, text), life.found_issue(jsonb, text, timestamptz),
  life.found_here(life.external_target, jsonb, jsonb), life.known_part(life.external_target, jsonb, jsonb), life.known_words(life.external_target, jsonb, jsonb), life.clean_words(text, integer), life.entry_link(text, text), life.calendar_reading(jsonb, text), life.task_link(text, text), life.task_reading(jsonb, text),
  life.entry_issue(jsonb), life.task_issue(jsonb), life.occurrence_day(jsonb), life.place_text(date, time), life.reading_place(jsonb), life.lock_reference(uuid, text), ops.is_zone(text),
  ops.earlier_receipt(text, jsonb) to aidar_ctx;
grant execute on function life.values_stand(jsonb, jsonb) to aidar_app;
grant create on schema access to aidar_ctx;
set local role aidar_ctx;

/* The changes that this client may carry out now, and the checks that it is asked for. A change about the health of somebody whom
   the client may not read and write is not told at all. With an effect ID only this one, and only once in two minutes. */
create function access.pending_changes(p_effect text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  c_page  constant integer := 50;
  v_now   timestamptz := ops.clock_now();
  v_from  timestamptz;
  v_rights uuid[] := array(select unnest(access.ctx_subjects('health.read')) intersect select unnest(access.ctx_subjects('health.write')));
  v_work  jsonb;
  v_actions jsonb;
  v_checks jsonb;
begin
  select w.held_until + interval '10 minutes' into v_from from access.writer_role w
  where w.tenant_id = access.ctx_tenant() and w.account_id = access.ctx_actor() and w.function = 'effects' and w.held_by <> access.ctx_principal()
    and w.held_until > v_now - interval '10 minutes';
  with work as (
    select o.effect_id, null::integer as check_no, o.recorded_at as at from life.open_change o
    where o.tenant_id = access.ctx_tenant() and o.state = 'prepared' and v_from is null and (p_effect is null or o.effect_id::text = p_effect)
    union all
    select k.effect_id, k.check_no, k.asked_at from life.effect_check k
    where k.tenant_id = access.ctx_tenant() and k.checked_at is null and k.asked_at > v_now - interval '30 days' and p_effect is null
  ), known as (
    select w.check_no, w.at, e.effect_id, row_number() over (partition by w.check_no is null order by w.at, e.effect_id) as n,
      jsonb_build_object('effect_id', e.effect_id, 'attempt', e.attempt_no, 'revision', e.revision_no, 'intended_version', t.intended_version,
        'target', jsonb_build_object('binding', c.connection_id, 'provider', c.provider, 'kind', c.kind, 'list_ref', c.list_ref, 'list_name', c.list_name),
        'entry', case when t.provider_object_ref is not null then jsonb_build_object('object_ref', t.provider_object_ref, 'series_ref', t.series_ref,
          'entry_ref', coalesce(t.entry_ref, t.provider_object_ref)) end,
        'action', a.a -> 'action', 'scope', a.a -> 'scope', 'occurrence', a.a -> 'occurrence', 'set', a.a -> 'set', 'expect', a.a -> 'expect', 'notice_to_others', a.a -> 'notice_to_others')
      || case when w.check_no is null then jsonb_build_object('approved_at', w.at) else jsonb_build_object('check', w.check_no, 'asked_at', w.at) end as line
    from work w
    join life.effect e on e.tenant_id = access.ctx_tenant() and e.effect_id = w.effect_id and e.writeback_kind is null and (w.check_no is null or e.state <> 'verified')
    cross join lateral (select e.attempted_action as a) a
    join life.external_target t on t.tenant_id = e.tenant_id and t.external_target_id = e.external_target_id and t.purpose in ('calendar', 'task') and t.state = 'active'
    join life.proposal p on p.tenant_id = e.tenant_id and p.proposal_id = e.proposal_id and (w.check_no is not null or p.state = 'approved')
    join source.connection c on c.tenant_id = e.tenant_id and c.connection_id::text = t.target_ref and c.owner_account_id = access.ctx_actor() and c.state = 'active'
      and c.list_ref is not null and (c.write_allowed or w.check_no is not null)
    where array_remove(array[t.health_subject_id, p.health_subject_id, c.health_subject_id] || t.health_also || p.health_also || c.health_also, null) <@ v_rights
  )
  select coalesce(jsonb_agg(k.line order by k.n) filter (where k.check_no is null and k.n <= c_page), '[]'),
      coalesce(jsonb_agg(k.line order by k.n) filter (where k.check_no is not null and k.n <= c_page), '[]'),
      jsonb_build_object('more', coalesce(max(k.n) > c_page, false)) into v_actions, v_checks, v_work from known k;
  if p_effect is not null and v_actions <> '[]' then
    -- Two runs of the same client do not write the same change at the same time.
    update life.effect e set asked_at = v_now where e.tenant_id = access.ctx_tenant() and e.effect_id::text = p_effect and e.state = 'prepared' and e.ended_at is null
      and coalesce(e.asked_at <= v_now - interval '2 minutes', true);
    if not found then v_actions := '[]'; end if;
  end if;
  return jsonb_build_object('changes_from', v_from, 'actions', v_actions, 'checks', v_checks) || v_work;
end $$;

/* Stores what an operator found and did. What counts is the reading: verified needs one that shows the intended state, from after
   the approval or the question. verified is final, and every other state gives way to a later reading. Each report stands in the
   audit trail. The target takes only the values of this change from the reading. The next list takes the rest, so that the
   event follows what somebody else changed. The receipt has the marker of the record, so it is written and found again here: its
   client may not be allowed to read it. */
create function access.take_effect_report(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  i         constant jsonb := p -> 'input';
  v_receipt constant uuid := gen_random_uuid();
  v_answer  jsonb;
  c_operation constant text := 'report_effect';
  c_time  constant text[] := '{start,end,zone,first,last,day,time,due_at}';
  r       jsonb := i -> 'report';
  v_now   timestamptz := ops.clock_now();
  v_check integer := (r ->> 'check')::integer;
  v_did   text := coalesce(r ->> 'did', r ->> 'outcome');
  v_part  text;
  v_issue jsonb;
  v_floor timestamptz;
  v_at    timestamptz;
  v_found jsonb;                                                 -- the reading that decides, as it was sent
  v_read  jsonb;                                                 -- and in the shape of Aidar
  v_seen  text;
  v_state text;
  v_error text;
  v_late  boolean;
  v_set   jsonb;
  v_known boolean;
  v_takes boolean := false;
  v_ref   text;
  v_on    date;
  v_time  time;
  v_marker uuid[];
  f record;
  v_asked timestamptz;
  v_answered boolean;
  e record;
  t life.external_target;
begin
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return v_answer; end if;
  select x.effect_id, x.external_target_id, c.connection_id, c.kind, c.provider, c.list_ref into f from life.effect x
    join life.external_target o on o.tenant_id = x.tenant_id and o.external_target_id = x.external_target_id and o.purpose in ('calendar', 'task')
    join source.connection c on c.tenant_id = x.tenant_id and c.connection_id::text = o.target_ref and c.owner_account_id = access.ctx_actor()
  where x.tenant_id = access.ctx_tenant() and x.effect_id::text = i ->> 'effect_id' and x.writeback_kind is null;
  if not found then return '{"outcome": "not_found"}'; end if;
  if f.list_ref is distinct from i ->> 'list_ref' then return ops.issue('["list_ref"]', 'issue.other_list'); end if;
  if v_did in ('refused', 'not_possible') and r ->> 'why' is null then return ops.issue('["report", "why"]', 'issue.missing'); end if;
  foreach v_part in array array['before', 'readback'] loop
    continue when jsonb_typeof(r -> v_part) is distinct from 'object';
    if (r -> v_part ->> 'read_at')::timestamptz > v_now + interval '5 minutes' then return ops.issue(jsonb_build_array('report', v_part, 'read_at'), 'issue.out_of_range'); end if;
    v_issue := life.found_issue(r -> v_part -> 'found', f.kind, v_now);
    if v_issue is not null then return ops.issue(jsonb_build_array('report', v_part, 'found') || (v_issue -> 0), v_issue ->> 1); end if;
  end loop;

  -- A list that is read at the same time waits, or this report does.
  perform life.lock_reference(f.connection_id, x.ref) from (select '' as ref where f.kind = 'calendar'
    union select r -> side -> 'found' ->> 'task_ref' from unnest('{before,readback}'::text[]) side where r -> side -> 'found' ->> 'task_ref' is not null
    union select r -> side -> 'found' -> 'now' ->> 'task_ref' from unnest('{before,readback}'::text[]) side where r -> side -> 'found' -> 'now' ->> 'task_ref' is not null order by 1) x;
  select * into strict t from life.external_target o where o.tenant_id = access.ctx_tenant() and o.external_target_id = f.external_target_id for update;
  select x.effect_id, x.attempted_action as a, x.state, x.error_class, x.recorded_at, x.read_at, x.wrote, x.ended_at is not null as ended, x.late_open, x.before_state, x.provider_readback into strict e
    from life.effect x where x.tenant_id = access.ctx_tenant() and x.effect_id = f.effect_id for update;
  foreach v_part in array array['before', 'readback'] loop
    if jsonb_typeof(r -> v_part) = 'object' and life.found_here(t, r -> v_part -> 'found', e.a) is not true then
      return ops.issue(jsonb_build_array('report', v_part, 'found'), 'issue.not_allowed');
    end if;
  end loop;
  if v_check is not null then
    select x.asked_at, x.checked_at is not null into v_asked, v_answered from life.effect_check x where x.tenant_id = access.ctx_tenant() and x.effect_id = e.effect_id and x.check_no = v_check for update;
    if not found then return ops.issue('["report", "check"]', 'issue.not_allowed'); end if;
  end if;

  -- The reading that decides. After a write only what was read after it, otherwise also what stood there before.
  v_floor := case when v_check is null then e.recorded_at else v_asked end;
  v_part := case when jsonb_typeof(r -> 'readback') = 'object' then 'readback' when v_did in ('already_there', 'different', 'refused', 'not_possible') and jsonb_typeof(r -> 'before') = 'object' then 'before' end;
  v_at := (r -> v_part ->> 'read_at')::timestamptz;
  if v_at >= v_floor - interval '2 minutes' then
    v_at := least(greatest(v_at, v_floor), v_now);
    v_found := r -> v_part -> 'found';
    v_read := life.found_reading(v_found, f.provider);
    v_seen := life.change_seen(e.a, v_read);
  else
    v_at := null;
  end if;

  v_set := e.a -> 'set';
  v_read := life.known_words(t, v_read, e.a);
  v_state := e.state;
  v_error := e.error_class;
  if v_check is null then
    v_takes := e.state = 'prepared' or e.state <> 'verified' and (v_seen = 'present' or v_at is not null and coalesce(v_at > e.read_at, true));
    if v_takes then
      v_state := case when v_seen = 'present' then 'verified' when v_did in ('refused', 'different') then 'failed' when v_did = 'not_possible' then 'hold'
        when v_did <> 'no_answer' and v_seen = 'different' then 'failed' else 'uncertain' end;
      v_error := case when v_state = 'verified' then null when v_did in ('refused', 'not_possible') then r ->> 'why' when v_state = 'failed' then 'target_changed'
        when v_did = 'no_answer' then 'no_answer' else 'not_confirmed' end;
    end if;
  else
    v_did := coalesce(v_seen, 'unavailable');
    v_takes := e.state <> 'verified' and (v_seen = 'present' or not v_answered and v_seen = 'different' and not (e.ended and e.state = 'prepared') and coalesce(v_at > e.read_at, true));
    if v_takes then
      v_state := case when v_seen = 'present' then 'verified' else 'failed' end;
      v_error := case when v_seen <> 'present' then 'target_changed' end;
    end if;
    if not v_answered and not (v_did = 'unavailable' and e.ended and e.state = 'prepared') then
      update life.effect_check x set checked_at = v_now, outcome = v_did, readback = v_read, receipt_id = v_receipt
      where x.tenant_id = access.ctx_tenant() and x.effect_id = e.effect_id and x.check_no = v_check;
    end if;
  end if;
  -- After its end a change stays open while the provider holds it or may hold it.
  v_late := e.ended and case when v_takes then v_state in ('verified', 'uncertain') when v_check is not null and v_seen = 'absent' and not v_answered then false else e.late_open end;
  if e.state <> 'verified' then
    update life.effect x set state = v_state, error_class = v_error, late_open = v_late,
      before_state = coalesce(x.before_state, case when jsonb_typeof(r -> 'before') = 'object' then life.known_words(t, life.found_reading(r -> 'before' -> 'found', f.provider), e.a) end),
      provider_readback = case when v_takes then coalesce(v_read, x.provider_readback) else x.provider_readback end,
      read_at = case when v_takes then coalesce(v_at, x.read_at) else x.read_at end, receipt_id = case when v_takes then v_receipt else x.receipt_id end,
      wrote = case when v_check is null and v_did = 'written' then true when v_check is null and v_did = 'already_there' and x.state = 'prepared' then false else x.wrote end
    where x.tenant_id = access.ctx_tenant() and x.effect_id = e.effect_id;
  end if;

  if t.state = 'active' and v_at is not null then
    if v_read -> 'present' = 'true' then
      v_ref := coalesce(v_found ->> 'entry_ref', v_found ->> 'task_ref');
      v_on := case when f.kind = 'calendar' then life.occurrence_day(v_found) when v_read -> 'repeats' = 'true' then (v_read ->> 'day')::date end;
      v_time := case when f.kind = 'tasks' and v_on is not null then (v_read ->> 'time')::time end;
      v_known := true;
      if e.a ->> 'action' = 'create' and t.provider_object_ref is null then
        v_known := v_seen = 'present' or v_did = 'written';
      elsif e.a ->> 'action' = 'create' then
        v_known := t.entry_ref = v_ref;
      elsif f.kind = 'calendar' then
        -- Of a whole series only the occurrence of this record has its times. It can stand on another date after the change.
        v_known := v_ref is distinct from t.series_ref and (t.series_ref is null or v_on = t.occurrence_on or v_seen = 'present');
        if t.series_ref is null then v_on := t.occurrence_on; end if;
      elsif t.occurrence_on is null or v_seen is distinct from 'present' then
        v_on := t.occurrence_on;
        v_time := t.occurrence_time;
      end if;
      if v_known then
        begin
          update life.external_target o set entry_ref = v_ref, series_ref = case when o.provider_object_ref is null then v_found ->> 'series_ref' else o.series_ref end,
            provider_object_ref = case when o.provider_object_ref is null then coalesce(v_found ->> 'series_ref', v_ref) when o.series_ref is null then v_ref else o.provider_object_ref end,
            occurrence_on = v_on, occurrence_time = v_time, first_read_at = coalesce(o.first_read_at, v_at), row_version = o.row_version + 1,
            last_reading = case when coalesce(o.last_read_at < v_at, true) then coalesce(o.last_reading, '{}') || '{"present": true}' || coalesce((select jsonb_object_agg(x.key, x.value)
              from jsonb_each(v_read) x where v_set ? x.key or x.key = any (c_time) and v_set ?| c_time), '{}') else o.last_reading end,
            last_read_at = case when coalesce(o.last_read_at < v_at, true) then v_at else o.last_read_at end
          where o.tenant_id = access.ctx_tenant() and o.external_target_id = t.external_target_id;
        exception when unique_violation then
          null;                                                  -- a list gave this entry to another event before. Nobody is joined here
        end;
      end if;
    elsif e.a ->> 'action' in ('cancel', 'complete') and v_seen = 'present' and coalesce(t.last_read_at < v_at, true) then
      update life.external_target o set last_reading = coalesce(o.last_reading, '{}') - '{now,now_at,unknown,ended}'::text[] || '{"present": false}'
          || case when v_read ? 'completed_at' then jsonb_build_object('completed_at', v_read -> 'completed_at') else '{}' end,
        last_read_at = v_at, first_read_at = coalesce(o.first_read_at, v_at), row_version = o.row_version + 1
      where o.tenant_id = access.ctx_tenant() and o.external_target_id = t.external_target_id;
    end if;
  end if;

  v_marker := ops.marker_key(t.health_subject_id, t.health_also);
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code, health_subject_id, health_also)
    values (access.ctx_tenant(), access.ctx_actor(), access.ctx_kind(), c_operation, 'effect', e.effect_id, 'committed', v_did, v_marker[1], nullif(v_marker[2:], '{}'));
  v_answer := jsonb_build_object('effect_id', e.effect_id, 'state', v_state, 'error_class', v_error, 'ended', e.ended);
  insert into ops.receipt (tenant_id, receipt_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, health_subject_id, health_also)
    values (access.ctx_tenant(), v_receipt, access.ctx_kind(), access.ctx_principal(), c_operation, p ->> 'request_key', decode(p ->> 'fingerprint', 'hex'), 'committed', v_answer,
      v_marker[1], nullif(v_marker[2:], '{}')) returning committed_at into v_at;
  return jsonb_build_object('outcome', 'committed', 'data', v_answer || jsonb_build_object('receipt_id', v_receipt, 'committed_at', v_at));
end $$;

/* The target of an approved new entry that was not reported yet, when this reading has exactly its values. So a list that comes
   before the report makes no second event, also when the calendar got the neutral word. */
create function access.coming_target(p_connection uuid, r jsonb) returns uuid
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select t.external_target_id from life.external_target t join life.effect e on e.tenant_id = t.tenant_id and e.external_target_id = t.external_target_id
  where t.tenant_id = access.ctx_tenant() and t.target_ref = p_connection::text and t.state = 'active' and t.provider_object_ref is null and t.purpose in ('calendar', 'task')
    and e.state in ('prepared', 'uncertain') and e.ended_at is null and e.attempted_action ->> 'action' = 'create' and life.values_stand(e.attempted_action -> 'set', r)
  order by e.recorded_at, t.external_target_id limit 1
$$;

/* Why the client of this account that carries out changes would not carry out one about these persons, or null. */
create function access.effect_writer(p_persons uuid[]) returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select case
    when w.client_grant_id is null then 'no_writer'
    when g.revoked_at is not null or g.connected_at is null or 'aidar.effects' <> all (g.scopes) or not exists (select 1 from access.client_token k
      where k.tenant_id = g.tenant_id and k.client_grant_id = g.client_grant_id and k.kind in ('access', 'refresh') and k.grant_epoch = g.epoch and k.revoked_at is null and k.used_at is null
        and k.expires_at > ops.clock_now()) then 'client_paused'
    when not (p_persons <@ g.health_read_subject_ids and p_persons <@ g.health_write_subject_ids and p_persons <@ access.ctx_subjects('health.read')
      and p_persons <@ access.ctx_subjects('health.write')) then 'no_health_right' end
  from (select 1) one
  left join access.writer_role w on w.tenant_id = access.ctx_tenant() and w.account_id = access.ctx_actor() and w.function = 'effects'
  left join access.client_grant g on g.tenant_id = w.tenant_id and g.client_grant_id = w.client_grant_id
$$;
grant execute on function access.pending_changes(text), access.take_effect_report(jsonb), access.coming_target(uuid, jsonb), access.effect_writer(uuid[]) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

/* Whether an approved change would be carried out there, and the first reason why not (rule 4). The screen says it before the
   approval. p_persons are those of the marker. */
create function life.operator_available(p_connection uuid, p_persons uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('available', x.reason is null, 'reason', x.reason)
  from (select coalesce(access.effect_writer(coalesce(p_persons, '{}')), case when not source.write_target(p_connection) then 'target_not_allowed' end) as reason) x
$$;

/* Only the client that carries out changes gets them. */
create function api.list_pending_actions(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare c_operation constant text := 'list_pending_actions';
begin
  perform access.require_route('mcp:list_pending_actions');
  if 'effects' <> all (access.ctx_writer_roles()) or not access.hold_writer('effects') then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  return ops.frame(ops.clock_now(), access.pending_changes(p ->> 'effect_id'));
end $$;

/* Every client of the account may report, because a report writes nothing at a provider and the truth must not be lost. */
create function api.report_effect(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_effect';
  v_answer jsonb;
begin
  perform access.require_route('mcp:report_effect');
  v_answer := access.take_effect_report(p);
  if v_answer ->> 'outcome' = 'conflict_key' then perform ops.refuse_write(c_operation, p, 'conflict_key', null); end if;
  if v_answer ->> 'outcome' = 'not_found' then perform ops.audit(c_operation, 'effect', null, 'denied', 'not_found'); end if;
  return v_answer;
end $$;

do $$
begin
  -- A question about entries or tasks that would end is a new version of its line as soon as it is about more, fewer or other ones.
  -- So an answer to the earlier question is stale and ends nothing.
  perform ops.swap_text('ops.guard_exception()', $t$(old.state, old.closed_reason, old.closed_note) then
    return new;$t$, $t$(old.state, old.closed_reason, old.closed_note) then
    if old.detail ? 'would_end' and (new.detail -> 'would_end', new.detail -> 'which') is distinct from (old.detail -> 'would_end', old.detail -> 'which') then
      new.row_version := old.row_version + 1;
    end if;
    return new;$t$);
  -- A reading of a calendar locks the event before its target, in the same order as an approval. It compares each field with the
  -- last reading of this field, because the report of a change brings only the fields of the change.
  perform ops.swap_text('life.take_reading(uuid, jsonb, timestamptz, uuid)', $t$begin
  select * into t from life.external_target x where$t$, $t$begin
  perform 1 from life.event x where x.event_id = (select o.event_id from life.external_target o where o.external_target_id = p_target) for update;
  select * into t from life.external_target x where$t$);
  perform ops.swap_text('life.take_reading(uuid, jsonb, timestamptz, uuid)', $t$last_read_at = p_read_at, gone_at = null, row_version$t$,
    $t$last_read_at = p_read_at, first_read_at = coalesce(x.first_read_at, p_read_at), gone_at = null, row_version$t$);
  perform ops.swap_text('life.take_reading(uuid, jsonb, timestamptz, uuid)', $t$case when t.last_reading ? 'title' then t.last_reading end$t$, 't.last_reading');
  perform ops.swap_text('life.take_reading(uuid, jsonb, timestamptz, uuid)', $t$case when v_last is not null then$t$, $t$case when v_last ?| v_keys then$t$);
  perform ops.swap_text('life.join_target(uuid, uuid)', $t$  select * into strict t from life.external_target x where x.external_target_id = p_target and x.state = 'active' for update;
  select * into strict e from life.event x where x.event_id = t.event_id for update;
  perform 1 from life.event x where x.event_id = p_event for update;$t$, $t$  select x.* into strict e from life.event x join life.external_target o on o.event_id = x.event_id where o.external_target_id = p_target for update of x;
  perform 1 from life.event x where x.event_id = p_event for update;
  select * into strict t from life.external_target x where x.external_target_id = p_target and x.state = 'active' for update;$t$);
  -- An entry that an approved change announces takes the target of that change, or waits for its report.
  perform ops.swap_text('life.take_entry(source.connection, jsonb, timestamptz, uuid)', $t$  if t.external_target_id is null and access.entry_is_hidden($t$, $t$  if t.external_target_id is null then
    v_id := access.coming_target(c.connection_id, r);
    if v_id is not null then
      select * into t from life.external_target o where o.external_target_id = v_id;
      if t.external_target_id is null or not (ops.marker_key(t.health_subject_id, t.health_also) <@ access.ctx_subjects('health.write')) then return 'waits'; end if;
      update life.external_target o set provider_object_ref = coalesce(v_series, v_ref), series_ref = v_series, occurrence_on = v_on, entry_ref = v_ref, row_version = o.row_version + 1
      where o.external_target_id = v_id and o.provider_object_ref is null returning o.* into t;
    end if;
  end if;
  if t.external_target_id is null and access.entry_is_hidden($t$);
  perform ops.swap_text('api.report_calendar(jsonb)', $t$        v_word := life.take_entry(c, x.entry, v_read);$t$, $t$        v_word := life.take_entry(c, x.entry, v_read);
        if v_word = 'waits' then
          v_state := v_state || jsonb_build_object('left', (v_state ->> 'left')::integer + 1);
          v_word := 'same';
        end if;$t$);
  -- The report of a change waits while this calendar is read, and the other way round.
  perform ops.swap_text('api.report_calendar(jsonb)', $t$  update source.connection k set list_ref = i ->> 'list_ref'$t$, $t$  perform life.lock_reference(c.connection_id, '');
  update source.connection k set list_ref = i ->> 'list_ref'$t$);
  perform ops.swap_text('life.entry_marker(source.connection, life.external_target, text, text, boolean)', $t$x.purpose = 'calendar' and x.series_ref = p_series and$t$,
    $t$(x.purpose = 'calendar' and x.series_ref = p_series or x.purpose = 'task' and x.provider_object_ref = p_series) and$t$);
  perform ops.swap_text('access.marking_routes()', $t$'mcp:report_calendar'$t$, $t$'mcp:report_calendar', 'mcp:report_tasks'$t$);
  perform ops.swap_text('life.mark_target(life.external_target, uuid[], uuid)', $t$'mcp:report_calendar'$t$, $t$'mcp:report_calendar', 'mcp:report_tasks'$t$);
  perform ops.swap_text('access.tools()', $t$('report_calendar', 'aidar.events.write', true, true)$t$,
    $t$('report_calendar', 'aidar.events.write', true, true), ('report_tasks', 'aidar.events.write', true, true)$t$);
  perform ops.swap_text('access.tools()', $t$('list_pending_actions', 'aidar.effects', false, false)$t$, $t$('list_pending_actions', 'aidar.effects', false, true)$t$);
  perform ops.swap_text('access.tools()', $t$('report_effect', 'aidar.effects', true, false)$t$, $t$('report_effect', 'aidar.effects', true, true)$t$);
  perform ops.swap_text('api.get_context(jsonb)', $t$'position', case when c.kind <> 'calendar'$t$, $t$'position', case when c.kind = 'mail'$t$);
  perform ops.swap_text('api.get_context(jsonb)', $t$v.verified_through is null and c.kind <> 'calendar'$t$, $t$v.verified_through is null and c.kind = 'mail'$t$);
  perform ops.swap_text('api.get_context(jsonb)', $t$c.kind in ('mail', 'calendar')$t$, $t$c.kind in ('mail', 'calendar', 'tasks')$t$);
  perform ops.swap_text('api.get_context(jsonb)', $t$when 'report_calendar' then$t$, $t$when 'list_pending_actions' then 'effects' = any (v_roles) when 'report_tasks' then 'mail_slot' = any (v_roles) when 'report_calendar' then$t$);
  perform ops.swap_text('api.report_coverage(jsonb)', $t$c.kind in ('mail', 'calendar')$t$, $t$c.kind in ('mail', 'calendar', 'tasks')$t$);
  perform ops.swap_text('api.report_coverage(jsonb)', $t$c.kind not in ('mail', 'calendar')$t$, $t$c.kind not in ('mail', 'calendar', 'tasks')$t$);
  perform ops.swap_text('api.report_coverage(jsonb)', $t$v.folder_class = 'calendar' and v_outcome <> 'failed'$t$, $t$v.folder_class in ('calendar', 'tasks') and v_outcome <> 'failed'$t$);
  perform ops.swap_text('api.report_coverage(jsonb)', $t$moved_mail_unknown = x.folder_class <> 'calendar'$t$, $t$moved_mail_unknown = x.folder_class not in ('calendar', 'tasks')$t$);
  -- Open items come from a task list, so a list that was not read leaves the count of what needs attention unverified.
  perform ops.swap_text('source.expected_sources(timestamptz, text)', $t$           when v.mode = 'slot' and exists ($t$,
    $t$           when v.folder_class = 'tasks' and v.listing -> 'wrong' = 'true' then 'delayed'
           when v.mode = 'slot' and exists ($t$);
  perform ops.swap_text('source.expected_sources(timestamptz, text)', $t$    from source.connection c where c.kind in ('mail', 'drive')
    union all$t$, $t$    from source.connection c where c.kind in ('mail', 'drive')
    union all
    select c.connection_id, false, array['needs_attention'] from source.connection c where c.kind = 'tasks' and exists (select 1 from source.coverage i
      where i.connection_id = c.connection_id and i.folder_class = 'tasks' and i.mode <> 'not_connected')
    union all$t$);
  perform ops.swap_text('source.expected_sources(timestamptz, text)', $t$c.kind in ('mail', 'calendar', 'drive')$t$, $t$c.kind in ('mail', 'calendar', 'tasks', 'drive')$t$);
end $$;
grant create on schema access to aidar_ctx;
set local role aidar_ctx;
select ops.swap_text('access.run_gaps(text, timestamptz, time, jsonb)', $t$c.kind in ('mail', 'calendar')$t$, $t$c.kind in ('mail', 'calendar', 'tasks')$t$);
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

drop function ops.swap_text(regprocedure, text, text);
grant execute on function source.write_target(uuid), api.set_write_target(jsonb), life.task_link(text, text), life.task_reading(jsonb, text), life.place_text(date, time), life.reading_place(jsonb),
  life.task_place(life.external_target), life.item_of(uuid), life.lock_reference(uuid, text), life.list_only(uuid, uuid), life.take_task(uuid, jsonb, timestamptz, uuid),
  life.task_marker(source.connection, life.external_target, text, jsonb), life.task_target(source.connection, life.external_target, text, jsonb, uuid), life.find_task(uuid, text, jsonb), life.move_task(uuid, jsonb, timestamptz, uuid),
  life.place_task(source.connection, text, jsonb, timestamptz, boolean, uuid, uuid), life.same_task(text, date, timestamptz, jsonb), life.task_left(uuid, timestamptz, jsonb),
  life.end_gone_task(life.external_target, uuid), life.missing_tasks(source.coverage), life.missing_tasks_json(source.coverage, boolean),
  life.settle_gone_tasks(source.coverage, boolean, uuid), life.answer_task(source.connection, life.external_target, jsonb, timestamptz, boolean, uuid), life.task_issue(jsonb),
  api.report_tasks(jsonb), life.operator_available(uuid, uuid[]), api.list_pending_actions(jsonb), api.report_effect(jsonb) to aidar_app;
