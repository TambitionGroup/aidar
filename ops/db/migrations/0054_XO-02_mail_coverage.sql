-- XO-02: the coverage of mail (Data Design 08, rules 4 and 6). A notification that names no message has a line of its own,
-- which only a range that saw the message can close. The end of a range is taken before the reading begins. After a lost
-- position the source says that moved older mail may be missing.

set local role aidar_ddl;

alter table ops.exception
  add column trigger_ref text check (char_length(trigger_ref) between 1 and 200),
  add check (trigger_ref is null or source_ref is null and connection_id is not null);
create unique index exception_trigger on ops.exception (tenant_id, connection_id, object_kind, trigger_ref)
  where state = 'open' and trigger_ref is not null;
select ops.open_columns('ops.exception', '{trigger_ref}');
grant insert (first_seen) on ops.exception to aidar_app;

-- unbroken_since: the start of the last range that moved the boundary and did not begin at a stored position. What came
-- into the folder before is not proven to be read by any later range.
alter table source.coverage
  add column moved_mail_unknown boolean not null default false,
  add column unbroken_since timestamptz;
select ops.open_columns('source.coverage', '{moved_mail_unknown, unbroken_since}');
grant update (moved_mail_unknown, unbroken_since) on source.coverage to aidar_app;

/* Replaces a text that stands exactly once in a function. */
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

select ops.swap_text('api.report_coverage(jsonb)', $was$  v_attempt integer :=$was$, $now$  v_trigger text := i -> 'report' ->> 'trigger_ref';
  v_started timestamptz := (i -> 'report' ->> 'read_started_at')::timestamptz;
  v_attempt integer :=$now$);
select ops.swap_text('api.report_coverage(jsonb)', $was$  if v_end > v_read or v_end < v_start then$was$, $now$  if v_started > v_read then return ops.issue('["report", "read_started_at"]', 'issue.out_of_range'); end if;
  -- What comes in during the reading lies behind the end and belongs to the next range.
  if v_end > coalesce(v_started, v_read) or v_end < v_start then$now$);
select ops.swap_text('api.report_coverage(jsonb)', $was$  if v_outcome = 'completed' and v_range and v_end is null then$was$, $now$  if v_trigger is not null then
    if v.mode <> 'event' or v_id is not null then return ops.issue('["report", "trigger_ref"]', 'issue.not_allowed'); end if;
    if v_outcome <> 'held' then return ops.issue('["outcome"]', 'issue.not_allowed'); end if;
  end if;
  if v_outcome = 'completed' and v_range and v_end is null then$now$);

-- Lines of messages and lines of notifications stand apart.
select ops.swap_text('api.report_coverage(jsonb)', $was$  if v.mode = 'event' and not (v_id is not null and v_range) then
    if v_outcome$was$, $now$  if v.mode = 'event' and v_id is null and (v_trigger is not null or v_range and v_outcome <> 'completed') then
    -- A notification without a message, or the range of one that was not read to its end. No message is known that could be
    -- read again. The line says when the notification was there.
    v_trigger := coalesce(v_trigger, v_ref);
    update ops.exception x set last_seen = v_now where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.trigger_ref = v_trigger;
    if not found and not exists (select 1 from ops.exception x where x.connection_id = c.connection_id and x.object_kind = v.folder_class
        and x.trigger_ref = v_trigger and x.closed_reason = 'completed_later' and x.closed_at >= v_read) then
      insert into ops.exception (tenant_id, kind, object_kind, connection_id, trigger_ref, reason, next_action, health_subject_id, first_seen)
        values (access.ctx_tenant(), v_outcome || '_read', v.folder_class, c.connection_id, v_trigger, 'message_not_named', 'read_again', c.health_subject_id, least(v_read, v_now));
    end if;
  elsif v.mode = 'event' and not v_range then
    if v_outcome$now$);

select ops.swap_text('api.report_coverage(jsonb)', $was$range_marker = i -> 'report' ->> 'end_position'
    where$was$, $now$range_marker = i -> 'report' ->> 'end_position',
      unbroken_since = case when v_from is null then coalesce(v_started, v_read) else x.unbroken_since end,
      -- A position is lost when the range did not begin at the stored one, or left none behind.
      moved_mail_unknown = x.folder_class <> 'calendar' and case
        when i -> 'report' ->> 'end_position' is null or x.range_marker is not null and v_from is null then true
        when v_from is not null then false else x.moved_mail_unknown end
    where$now$);
select ops.swap_text('api.report_coverage(jsonb)', $was$    v_moved := found;
  end if;$was$, $now$    v_moved := found;
    -- This range holds every notification that came before it began, since the positions are without a break.
    if v_from is not null then
      update ops.exception x set state = 'resolved', closed_at = v_now, closed_reason = 'completed_later'
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.trigger_ref is not null
        and x.first_seen <= v_started and coalesce(x.first_seen > v.unbroken_since, true);
    end if;
  end if;$now$);

-- A notification is no message to read again.
select ops.swap_text('source.open_messages(uuid, text)', $was$'partial_read')$was$, $now$'partial_read') and x.trigger_ref is null$now$);
create function source.open_triggers(p_connection uuid, p_folder text) returns bigint
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select count(*) from ops.exception x
  where x.state = 'open' and x.connection_id = p_connection and x.object_kind = p_folder and x.trigger_ref is not null
$$;
grant execute on function source.open_triggers(uuid, text) to aidar_app;
select ops.swap_text('api.get_context(jsonb)', $was$source.open_messages(c.connection_id, v.folder_class) end)$was$, $now$source.open_messages(c.connection_id, v.folder_class) end,
      'open_triggers', case when v.mode = 'event' then source.open_triggers(c.connection_id, v.folder_class) end)$now$);
select ops.swap_text('api.get_context(jsonb)', $was$start_from,open_messages}$was$, $now$start_from,open_messages,open_triggers}$now$);

-- Several notifications of one folder are one thing that is missing.
select ops.swap_text('api.close_run(jsonb)', $was$    select c.connection_id as binding,$was$, $now$    select distinct c.connection_id as binding,$now$);
select ops.swap_text('source.close_request(jsonb)', $was$      select c.connection_id as binding,$was$, $now$      select distinct c.connection_id as binding,$now$);

select ops.swap_text('source.describe_source(source.connection, timestamptz)', $was$'open_failures', v.open_failures,$was$, $now$'open_failures', v.open_failures, 'moved_mail_unknown', v.moved_mail_unknown,$now$);

drop function ops.swap_text(regprocedure, text, text);
