-- XO-03: a calendar is read as a state (Data Design 08, Reading a calendar). An operator lists the whole window that
-- get_context names, and Aidar compares the list with what it holds. Nothing is read from a position of changes.

set local role aidar_ddl;

-- listing: what Aidar has received of the list that stands: its time, slot, window and parts, and whether it is done. It
-- shows a part that is missing, a part that comes twice and a second run of one slot.
alter table source.coverage
  add column near_until date,
  add column full_verified_through timestamptz,
  add column full_until date,
  add column listing jsonb check (jsonb_typeof(listing) = 'object'),
  add constraint full_list check ((full_verified_through is null) = (full_until is null)),
  add constraint list_of_calendar check (folder_class = 'calendar' or num_nonnulls(near_until, full_verified_through, full_until, listing) = 0);
select ops.open_columns('source.coverage', '{near_until, full_verified_through, full_until, listing}');
grant update (near_until, full_verified_through, full_until, listing) on source.coverage to aidar_app;

-- One connection is one calendar or one list. The first list that is read says which.
alter table source.connection
  add column list_ref text check (char_length(list_ref) between 1 and 200),
  add column list_name text check (char_length(list_name) between 1 and 200),
  add constraint one_list check ((list_ref is null) = (list_name is null) and (list_ref is null or kind in ('calendar', 'tasks')));
select ops.open_columns('source.connection', '{list_ref, list_name}');
grant update (list_ref, list_name) on source.connection to aidar_app;

-- gone_at: a reading said that there is no such entry, and it was not applied yet. first_read_at: the list that made the row.
alter table life.external_target
  add column occurrence_on date,
  add column series_ref text check (char_length(series_ref) between 1 and 200),
  add column entry_ref text check (char_length(entry_ref) between 1 and 200),
  add column last_reading jsonb check (jsonb_typeof(last_reading) = 'object'),
  add column last_read_at timestamptz,
  add column first_read_at timestamptz,
  add column gone_at timestamptz,
  add constraint reading_time check ((last_reading is null) = (last_read_at is null)),
  add constraint occurrence_of_series check (series_ref is null or occurrence_on is not null and provider_object_ref = series_ref);
select ops.open_columns('life.external_target', '{occurrence_on, series_ref, entry_ref, last_reading, last_read_at, first_read_at, gone_at}');
grant update (occurrence_on, series_ref, entry_ref, last_reading, last_read_at, gone_at) on life.external_target to aidar_app;
-- One event for one entry of a provider, whoever may read it.
create unique index external_target_entry on life.external_target (tenant_id, provider, target_ref, provider_object_ref, occurrence_on)
  nulls not distinct where state = 'active' and provider_object_ref is not null;
create index external_target_reading on life.external_target (tenant_id, target_ref, entry_ref) where state = 'active' and entry_ref is not null;

-- detail: the numbers, days and times of a kind that needs them, never a word of a source.
alter table ops.exception add column detail jsonb check (jsonb_typeof(detail) = 'object');
select ops.open_columns('ops.exception', '{detail}');
grant update (detail) on ops.exception to aidar_app;

-- A provider allows longer titles than Aidar has had so far.
alter table life.event_version drop constraint event_version_title_check, add constraint event_version_title_check check (char_length(title) between 1 and 300);

-- A version without a receipt of its own finds its source by the time at which both were written. One call writes up to 100
-- events, and its receipt comes last, so the link has to repeat the time of the version.
select ops.open_columns('life.event_evidence', '{linked_at}');

/* Replaces a text that stands exactly once in a function. */
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- 1. The window, and which days are verified.

/* What the next list has to hold: near while a complete full list is younger than 24 hours, otherwise full. */
create function source.calendar_window(v source.coverage, p_at timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('kind', w.kind, 'first_day', d.day, 'last_day', d.day + case w.kind when 'full' then 30 else 8 end)
  from (select (p_at at time zone p_zone)::date as day) d,
    (select case when v.full_verified_through > p_at - interval '24 hours' then 'near' else 'full' end as kind) w
$$;

/* When a day of a calendar was verified, or null. */
create function source.day_verified(v source.coverage, p_day date) returns timestamptz
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select case when p_day <= v.near_until then v.verified_through when p_day <= v.full_until then v.full_verified_through end
$$;

/* The zone exists. */
create function ops.is_zone(p_zone text) returns boolean
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform now() at time zone p_zone;
  return true;
exception when invalid_parameter_value then
  return false;
end $$;

-- 2. An entry as a reading.

/* Words of a provider as plain text: no control, direction or invisible character. */
create function life.clean_words(p_text text, p_max integer) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select nullif(btrim(left(btrim(regexp_replace(p_text, U&'[\0001-\0020\007F-\00A0\00AD\034F\061C\115F\1160\17B4\17B5\180B-\180F\2000-\200F\2028-\202F\205F-\206F\2800\3000\3164\FE00-\FE0F\FEFF\FFA0\FFF9-\FFFB\+0E0000-\+0E0FFF]+', ' ', 'g')), p_max)), '')
$$;

/* The address of an entry, when its host is one of this provider. */
create function life.entry_link(p_provider text, p_link text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select p_link where p_link ~ case
    when p_provider like 'outlook%' then '^https://(outlook\.office365\.com|outlook\.office\.com|outlook\.live\.com)/[!-~]+$'
    when p_provider like 'g%' then '^https://(www\.google\.com/calendar|calendar\.google\.com)/[!-~]+$' end
$$;

/* One reading of one entry. Instants are in UTC, so that two readings can be compared as texts. */
create function life.calendar_reading(e jsonb, p_provider text) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('present', true, 'title', life.clean_words(e ->> 'title', 300), 'place', life.clean_words(e ->> 'place', 200),
    'start', to_char((t ->> 'start')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'end', to_char((t ->> 'end')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'zone', t -> 'zone',
    'first', t -> 'first_day', 'last', t -> 'last_day', 'state', e -> 'status', 'availability', e -> 'availability', 'response', e -> 'response',
    'organized_by_other', e -> 'organized_by_other', 'other_people', e -> 'other_people', 'link', life.entry_link(p_provider, e ->> 'link'))
  from (select e -> 'time' as t) x
$$;

/* What a version of an event says, in the shape of a reading. */
create function life.version_reading(v life.event_version) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('title', nullif(v.title, '(No title)'), 'place', v.fields -> 'place',
    'start', to_char(v.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'end', to_char(v.ends_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'zone', v.source_zone, 'first', v.fields -> 'first', 'last', v.fields -> 'last',
    'state', case (v.fields ->> 'tentative')::boolean when true then 'tentative' when false then 'confirmed' end,
    'availability', v.fields -> 'availability', 'response', v.fields -> 'response',
    'organized_by_other', v.fields -> 'organized_by_other', 'other_people', v.fields -> 'other_people')
$$;

/* The values of some fields of a reading, those without a value as null. */
create function life.reading_part(p_reading jsonb, p_keys text[]) returns text[]
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select array_agg(p_reading ->> k.key order by k.n) from unnest(p_keys) with ordinality k (key, n)
$$;

/* The day on which an entry begins, in the zone of the workspace. */
create function life.reading_day(p_reading jsonb, p_zone text) returns date
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((p_reading ->> 'first')::date, ((p_reading ->> 'start')::timestamptz at time zone p_zone)::date)
$$;

/* An entry belongs to the days from p_first to p_last when it ends after their start and begins before their end. */
create function life.in_days(p_reading jsonb, p_first date, p_last date, p_zone text) returns boolean
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_reading ->> 'first' is not null then (p_reading ->> 'first')::date <= p_last and (p_reading ->> 'last')::date >= p_first
    else (p_reading ->> 'start')::timestamptz < (p_last + 1)::timestamp at time zone p_zone
      and greatest((p_reading ->> 'end')::timestamptz, (p_reading ->> 'start')::timestamptz + interval '1 second') > p_first::timestamp at time zone p_zone end
$$;

-- 3. Who else names an event. The caller may not read every such row, so the answer is one word and names nothing.
do $$
declare r record;
begin
  for r in select * from (values ('life.obligation', 'event_id, state'), ('life.proposal', 'event_id, state'), ('knowledge.case_link', 'event_id, decision'),
      ('source.meeting_revision', 'occurrence_event_id'), ('source.source_event', 'event_id'), ('life.external_target', 'event_id, state, purpose, target_ref, series_ref, entry_ref, last_reading, health_subject_id, health_also')) t (name, columns) loop
    execute format('create policy ctx_named on %s for select to aidar_ctx using (tenant_id = (select access.ctx_tenant()))', r.name);
    execute format('grant select (tenant_id, %s) on %s to aidar_ctx', r.columns, r.name);
  end loop;
end $$;
grant usage on schema life, knowledge, source to aidar_ctx;
grant execute on function ops.marker_key(uuid, uuid[]) to aidar_ctx;
grant create on schema access to aidar_ctx;     -- only until the functions are there
set local role aidar_ctx;
/* An open item, a case, a meeting, a mail or a proposal that was not refused names this event. */
create function access.event_is_named(p_event uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select exists (select 1 from life.obligation o where o.tenant_id = access.ctx_tenant() and o.event_id = p_event and o.state in ('open', 'waiting', 'pending_approval'))
    or exists (select 1 from life.proposal o where o.tenant_id = access.ctx_tenant() and o.event_id = p_event and o.state in ('proposed', 'approved'))
    or exists (select 1 from knowledge.case_link l where l.tenant_id = access.ctx_tenant() and l.event_id = p_event and l.decision <> 'rejected')
    or exists (select 1 from source.meeting_revision m where m.tenant_id = access.ctx_tenant() and m.occurrence_event_id = p_event)
    or exists (select 1 from source.source_event s where s.tenant_id = access.ctx_tenant() and s.event_id = p_event)
$$;
/* Aidar holds this entry, or an entry of its series with the same title, about the health of somebody whom this client may not read. */
create function access.entry_is_hidden(p_calendar uuid, p_entry text, p_series text, p_title text) returns boolean
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select exists (select 1 from life.external_target t where t.tenant_id = access.ctx_tenant() and t.target_ref = p_calendar::text and t.state = 'active'
    and t.purpose = 'calendar' and (t.entry_ref = p_entry or t.series_ref = p_series and t.last_reading ->> 'title' is not distinct from p_title)
    and not ops.marker_key(t.health_subject_id, t.health_also) <@ access.ctx_subjects('health.read'))
$$;
/* The person of the signed-in account itself, also for a client that may read nobody's health. */
create function access.own_person() returns uuid
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select s.subject_id from access.subject s where s.tenant_id = access.ctx_tenant() and s.kind = 'self' and s.managed_by_account_id = access.ctx_actor()
$$;
grant execute on function access.own_person(), access.event_is_named(uuid), access.entry_is_hidden(uuid, text, text, text) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

-- 4. What a reading writes (rules 6 to 8).

/* Only calendars support this event: no person wrote it, no other source is behind it, and nothing else names it. */
create function life.calendar_only(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select not access.event_is_named(p_event)
    and not exists (select 1 from life.event_version v where v.event_id = p_event and v.actor_kind = 'user' and v.change_key not like 'event.calendar\_%')
    and not exists (select 1 from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id
                    where x.event_id = p_event and s.kind <> 'operator_readback')
$$;

/* The reminders that count back from the day of an event, and an open item that was due on it, move with it. A reminder that
   was sent for the earlier day stays sent, and the later day gets one of its own unless its day is past. An event can have a
   date of its own beside its time, so a reminder that belongs to another date stays. The item of a repetition has the date of
   the repetition, and one occurrence that moves does not change that. */
create function life.follow_dates(p_event uuid, p_from date, p_to date, p_start timestamptz default null, p_new_start timestamptz default null) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_zone  constant text := access.ctx_zone();
  v_today date := (ops.clock_now() at time zone c_zone)::date;
  v_one   boolean := exists (select 1 from life.external_target t where t.event_id = p_event and t.purpose = 'calendar' and t.state = 'active' and t.series_ref is not null);
  v_item  uuid;
  r life.reminder;
begin
  if p_from <> p_to then
    for r in select * from life.reminder x where x.event_id = p_event and x.state <> 'cancelled' and x.lead_days is not null
        and coalesce(x.for_date, life.local_day(x.remind_on, x.remind_at) + x.lead_days) = p_from order by x.state, x.reminder_id for update loop
      if r.state = 'active' then update life.reminder x set state = 'cancelled' where x.reminder_id = r.reminder_id; end if;
      continue when p_to - r.lead_days < v_today;
      insert into life.reminder as x (tenant_id, event_id, for_date, lead_days, remind_on, remind_at)
        values (access.ctx_tenant(), p_event, p_to, r.lead_days, case when r.remind_at is null then p_to - r.lead_days end,
          (p_to - r.lead_days + (r.remind_at at time zone c_zone)::time) at time zone c_zone)
        on conflict (tenant_id, coalesce(obligation_id, event_id), for_date, lead_days) where for_date is not null
        do update set state = 'active' where x.state = 'cancelled';
    end loop;
  end if;
  for v_item in select o.obligation_id from life.obligation o where o.event_id = p_event and o.state in ('open', 'waiting') and not (v_one and o.repeat_every is not null)
      and (o.due_on = p_from or o.due_at = p_start or p_start is null and life.local_day(null, o.due_at) = p_from) order by o.obligation_id for update loop
    perform life.keep_first(v_item);
    update life.obligation o set row_version = o.row_version + 1, due_on = case when o.due_on is not null then p_to end,
      due_at = case when o.due_at is not null then coalesce(p_new_start, (p_to + (o.due_at at time zone c_zone)::time) at time zone c_zone) end,
      repeat_anchor = case when o.repeat_every is not null then p_to end
    where o.obligation_id = v_item;
    if p_from <> p_to then perform life.move_reminders(v_item, null, p_to); end if;
    perform life.keep_item(v_item, 'corrected', null, null, null);
  end loop;
end $$;

/* One source row for a reading of an entry. */
create function life.calendar_evidence(p_connection uuid, p_read_at timestamptz, p_marker uuid, p_also uuid[] default null) returns uuid
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into source.evidence (tenant_id, kind, connection_id, source_at, health_subject_id, health_also)
    values (access.ctx_tenant(), 'operator_readback', p_connection, p_read_at, p_marker, p_also) returning evidence_id
$$;

/* The next version of an event from a reading, with the reading as its source. Fields that no calendar names stay. */
create function life.write_reading(e life.event, p_values jsonb, p_state text, p_key text, p_read_at timestamptz, p_evidence uuid, p_logged boolean, p_reason text default null)
returns void language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_fields jsonb := jsonb_strip_nulls(jsonb_build_object('place', p_values -> 'place', 'first', p_values -> 'first', 'last', p_values -> 'last',
    'tentative', p_values ->> 'state' = 'tentative', 'availability', p_values -> 'availability', 'response', p_values -> 'response',
    'organized_by_other', p_values -> 'organized_by_other', 'other_people', p_values -> 'other_people', 'series_ref', p_values -> 'series_ref'));
  v_no     integer;
  v_at     timestamptz;
begin
  select max(v.version_no) into v_no from life.event_version v where v.event_id = e.event_id;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields,
                                  change_key, actor, actor_kind, reason)
    select e.tenant_id, e.event_id, coalesce(v_no, 0) + 1, coalesce(p_values ->> 'title', '(No title)'), p_state, (p_values ->> 'start')::timestamptz,
      (p_values ->> 'end')::timestamptz, p_values ->> 'zone', v.due_on, v.next_reminder_on,
      coalesce(v.fields, '{}') - '{place,first,last,tentative,availability,response,organized_by_other,other_people}'::text[] || v_fields,
      p_key, access.ctx_actor(), access.ctx_kind(), p_reason
    from (select 1) one left join life.event_version v on v.event_id = e.event_id and v.version_no = v_no returning recorded_at into v_at;
  if v_no is not null then
    update life.event x set state = p_state, row_version = v_no + 1 where x.event_id = e.event_id;
  end if;
  insert into life.event_evidence (tenant_id, event_id, evidence_id, role, linked_at) values (e.tenant_id, e.event_id, p_evidence, 'notice', v_at)
    on conflict do nothing;
  if p_logged then perform report.log_change('event', e.event_id, coalesce(v_no, 0) + 1, p_key, p_read_at, e.health_subject_id); end if;
end $$;

/* Takes one reading of one entry. The event follows a field only where it had the value of the reading before, or none at
   all. So a value that a person, a document or an approved change wrote stays, and the two values are an open difference.
   older: a later reading stands. same: as the last one. kept: only the reading was noted. changed: the event followed. */
create function life.take_reading(p_target uuid, p_reading jsonb, p_read_at timestamptz, p_evidence uuid default null) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_time  constant text[] := '{start,end,first,last}';
  v_zone  text := access.ctx_zone();
  v_last  jsonb;
  v_is    jsonb;
  v_new   jsonb;
  v_keys  text[];
  v_moved boolean := false;
  v_noted boolean := false;      -- a change that the log of the day names
  v_key   text;
  t life.external_target;
  e life.event;
  v life.event_version;
begin
  select * into t from life.external_target x where x.external_target_id = p_target and x.state = 'active' for update;
  if not found or t.last_read_at > p_read_at then return 'older'; end if;
  -- A reading that the entry is gone keeps the values of the one before, so that an event that stays follows when it is listed again.
  update life.external_target x set last_reading = case when p_reading -> 'present' = 'false' then coalesce(x.last_reading, '{}') || p_reading else p_reading end,
    last_read_at = p_read_at, gone_at = null, row_version = x.row_version + 1
  where x.external_target_id = p_target;
  select * into strict e from life.event x where x.event_id = t.event_id for update;
  select * into strict v from life.event_version x where x.event_id = e.event_id and x.version_no = e.row_version;
  v_is := life.version_reading(v);
  v_last := case when t.last_reading ? 'title' then t.last_reading end;

  if p_reading -> 'present' = 'false' then
    if t.last_reading -> 'present' = 'false' then return 'same'; end if;
    -- Another calendar can still list it.
    if e.state in ('cancelled', 'withdrawn', 'done') or not life.calendar_only(e.event_id) or exists (select 1 from life.external_target x
        where x.event_id = e.event_id and x.external_target_id <> p_target and x.state = 'active' and x.last_reading -> 'present' = 'true') then return 'kept'; end if;
    perform life.write_reading(e, v_is, 'cancelled', 'event.calendar_cancelled', p_read_at,
      coalesce(p_evidence, life.calendar_evidence(t.target_ref::uuid, p_read_at, e.health_subject_id, e.health_also)), true);
    update life.reminder x set state = 'cancelled' where x.event_id = e.event_id and x.state = 'active';
    return 'changed';
  elsif e.state = 'cancelled' and v.change_key = 'event.calendar_cancelled' then
    perform life.write_reading(e, p_reading, 'confirmed', 'event.calendar_confirmed', p_read_at,
      coalesce(p_evidence, life.calendar_evidence(t.target_ref::uuid, p_read_at, e.health_subject_id, e.health_also)), true);
    -- The reminders that ended with it count again, those of a day that is past only after a move.
    update life.reminder x set state = 'active' where x.event_id = e.event_id and x.state = 'cancelled' and x.lead_days is not null
      and coalesce(x.remind_on, (x.remind_at at time zone v_zone)::date) = life.reading_day(v_is, v_zone) - x.lead_days
      and (life.reading_day(v_is, v_zone) <> life.reading_day(p_reading, v_zone) or life.reading_day(v_is, v_zone) - x.lead_days >= (ops.clock_now() at time zone v_zone)::date);
    perform life.follow_dates(e.event_id, life.reading_day(v_is, v_zone), life.reading_day(p_reading, v_zone), v.starts_at, (p_reading ->> 'start')::timestamptz);
    return 'changed';
  end if;

  v_new := v_is;
  if e.state not in ('cancelled', 'withdrawn', 'done') then
    foreach v_keys slice 1 in array array[c_time, '{zone,null,null,null}', '{title,null,null,null}', '{place,null,null,null}', '{state,null,null,null}',
        '{availability,null,null,null}', '{response,null,null,null}', '{organized_by_other,null,null,null}', '{other_people,null,null,null}'] loop
      v_keys := array_remove(v_keys, null);
      continue when life.reading_part(p_reading, v_keys) = life.reading_part(v_is, v_keys);
      if (case when v_last is not null then life.reading_part(v_last, v_keys) = life.reading_part(v_is, v_keys)
              -- Nobody has compared the two before. A field that the event leaves empty takes the value, also the end of a known start.
              else num_nonnulls(variadic life.reading_part(v_is, v_keys)) = 0
                or v_keys = c_time and v_is ->> 'end' is null and v_is ->> 'start' = p_reading ->> 'start' end) then
        v_new := v_new || (select jsonb_object_agg(k, p_reading -> k) from unnest(v_keys) k);
        v_moved := v_moved or v_keys = c_time;
        v_noted := v_noted or v_keys[1] in ('start', 'title', 'place', 'state');
      end if;
    end loop;
  end if;
  if v_new = v_is then return case when v_last - 'link' = p_reading - 'link' then 'same' else 'kept' end; end if;
  v_key := case when v_moved then 'event.calendar_moved' else 'event.calendar_changed' end;
  perform life.write_reading(e, v_new, e.state, v_key, p_read_at,
    coalesce(p_evidence, life.calendar_evidence(t.target_ref::uuid, p_read_at, e.health_subject_id, e.health_also)), v_noted);
  if v_moved then
    perform life.follow_dates(e.event_id, life.reading_day(v_is, v_zone), life.reading_day(v_new, v_zone), v.starts_at, (v_new ->> 'start')::timestamptz);
  end if;
  return 'changed';
end $$;

-- 5. Which entry it is (rule 5).

/* Gives the reading of one calendar entry to another event, and withdraws the event that only the calendar had made. A target
   that this event has in the same calendar takes the references. Otherwise the event gets a target of its own, without a
   reading before, so that only its empty fields take a value. */
create function life.join_target(p_target uuid, p_event uuid) returns uuid
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_id  uuid;
  v_source uuid;
  t life.external_target;
  e life.event;
begin
  select * into strict t from life.external_target x where x.external_target_id = p_target and x.state = 'active' for update;
  select * into strict e from life.event x where x.event_id = t.event_id for update;
  perform 1 from life.event x where x.event_id = p_event for update;
  update life.external_target x set state = 'ended', row_version = x.row_version + 1 where x.external_target_id = p_target;
  update life.external_target x set provider_object_ref = t.provider_object_ref, occurrence_on = t.occurrence_on, series_ref = t.series_ref, entry_ref = t.entry_ref,
    row_version = x.row_version + 1
  where x.event_id = p_event and x.state = 'active' and x.purpose = 'calendar' and x.target_ref = t.target_ref returning x.external_target_id into v_id;
  if v_id is null then
    insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref, provider_object_ref, occurrence_on, series_ref, entry_ref, first_read_at,
                                      health_subject_id, health_also)
      values (t.tenant_id, p_event, 'calendar', t.provider, t.target_ref, t.provider_object_ref, t.occurrence_on, t.series_ref, t.entry_ref, t.first_read_at,
              t.health_subject_id, t.health_also) returning external_target_id into v_id;
  end if;
  -- The calendar is a source of this event from now on.
  select x.evidence_id into v_source from life.event_evidence x where x.event_id = e.event_id order by x.linked_at desc, x.evidence_id limit 1;
  if v_source is not null and not exists (select 1 from life.event_evidence x where x.event_id = p_event and x.evidence_id = v_source) then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role) values (t.tenant_id, p_event, v_source, 'notice');
  end if;
  perform life.take_reading(v_id, t.last_reading, t.last_read_at, v_source);
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, fields, change_key, actor, actor_kind, reason)
    select v.tenant_id, v.event_id, v.version_no + 1, v.title, 'withdrawn', v.starts_at, v.ends_at, v.source_zone, v.due_on, v.fields, 'event.withdrawn',
      access.ctx_actor(), access.ctx_kind(), 'same_as'
    from life.event_version v where v.event_id = e.event_id and v.version_no = e.row_version;
  update life.event x set state = 'withdrawn', row_version = e.row_version + 1 where x.event_id = e.event_id;
  return v_id;
end $$;

/* Aidar joins an entry with an unknown reference to an event that it holds, when exactly one fits and the list has exactly one
   such entry. Asked once for each entry that no complete list has shown before. */
create function life.join_listed(p_connection uuid, p_read_at timestamptz, p_before timestamptz) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_same constant text[] := '{title,start,end,first,last}';
  v_hits  uuid[];
  v_count integer := 0;
  t life.external_target;
begin
  -- Two equal entries in one list are two appointments, and neither can say which one was meant. The cheap comparisons of a
  -- text stand before the functions below, because a calendar of a month has hundreds of entries.
  for t in with listed as materialized (
        select x.external_target_id, count(*) over (partition by life.reading_part(x.last_reading, c_same)) as alike from life.external_target x
        where x.target_ref = p_connection::text and x.purpose = 'calendar' and x.state = 'active' and x.last_read_at = p_read_at)
      select x.* from life.external_target x join listed l on l.external_target_id = x.external_target_id and l.alike = 1
      where x.first_read_at > coalesce(p_before, '-infinity') order by x.external_target_id loop
    continue when not life.calendar_only(t.event_id);
    -- An approved new entry is on its way to this calendar.
    v_hits := array(select e.event_id from (select o.event_id from life.external_target o where o.target_ref = t.target_ref and o.purpose = 'calendar' and o.state = 'active'
          and o.provider_object_ref is null and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(t.health_subject_id, t.health_also) offset 0) o
      join life.event e on e.event_id = o.event_id and e.state not in ('withdrawn', 'cancelled')
      join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      where v.title = t.last_reading ->> 'title' and life.reading_part(life.version_reading(v), '{title,start,first}') = life.reading_part(t.last_reading, '{title,start,first}') limit 2);
    if cardinality(v_hits) = 0 then
      -- The provider gave an entry of this calendar another reference.
      v_hits := array(select o.event_id from life.external_target o where o.target_ref = t.target_ref and o.purpose = 'calendar' and o.state = 'active'
        and o.last_read_at < p_read_at and o.last_reading -> 'present' = 'true' and o.external_target_id <> t.external_target_id
        and o.last_reading -> 'title' = t.last_reading -> 'title' and o.last_reading -> 'start' is not distinct from t.last_reading -> 'start'
        and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(t.health_subject_id, t.health_also)
        and life.reading_part(o.last_reading, c_same) = life.reading_part(t.last_reading, c_same) limit 2);
    end if;
    if cardinality(v_hits) = 0 then
      -- An event that came from elsewhere and stands in no calendar yet. The versions of this title and time are found first.
      v_hits := array(select e.event_id from (select * from life.event_version x
          where (x.starts_at = (t.last_reading ->> 'start')::timestamptz or x.starts_at is null and t.last_reading ->> 'start' is null)
            and x.title = t.last_reading ->> 'title' and x.event_id <> t.event_id offset 0) v
        join life.event e on e.event_id = v.event_id and e.row_version = v.version_no and e.state not in ('withdrawn', 'cancelled', 'done')
        where ops.marker_key(e.health_subject_id, e.health_also) = ops.marker_key(t.health_subject_id, t.health_also)
          and life.reading_part(life.version_reading(v::life.event_version), c_same) = life.reading_part(t.last_reading, c_same)
          and not exists (select 1 from life.external_target o where o.event_id = e.event_id and o.purpose = 'calendar' and o.state = 'active') limit 2);
    end if;
    if cardinality(v_hits) = 1 then
      perform life.join_target(t.external_target_id, v_hits[1]);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

-- 6. Entries that are missing (rule 8).

/* The entries of this calendar that Aidar holds for the days of a list, the ones that were there before it. */
create function life.held_entries(p_connection uuid, p_first date, p_last date, p_before timestamptz) returns setof life.external_target
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select t.* from life.external_target t where t.target_ref = p_connection::text and t.purpose = 'calendar' and t.state = 'active'
    and t.last_reading -> 'present' = 'true' and t.first_read_at < p_before and life.in_days(t.last_reading, p_first, p_last, access.ctx_zone())
$$;

/* The entries that the standing list does not have, and that nobody has looked up yet. */
create function life.missing_entries(v source.coverage) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with m as materialized (
    select t.entry_ref, t.series_ref, t.occurrence_on, t.last_reading, row_number() over (order by life.reading_day(t.last_reading, access.ctx_zone()), t.last_reading ->> 'start' nulls first, t.external_target_id) as n
    from life.held_entries(v.connection_id, (v.listing ->> 'first')::date, (v.listing ->> 'until')::date, (v.listing ->> 'read_at')::timestamptz) t
    where t.last_read_at < (v.listing ->> 'read_at')::timestamptz and t.gone_at is null)
  select jsonb_build_object('total', (select count(*) from m), 'entries', coalesce((select jsonb_agg(jsonb_build_object('entry_ref', m.entry_ref,
    'series_ref', m.series_ref, 'occurrence_on', m.occurrence_on, 'start', coalesce(m.last_reading ->> 'start', m.last_reading ->> 'first')) order by m.n) from m where m.n <= 50), '[]'))
$$;

/* An entry of this day was missing in the last complete list, and nobody knows yet where it is. */
create function life.not_seen(p_connection uuid, p_through timestamptz, p_day date, p_zone text) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.external_target t where t.target_ref = p_connection::text and t.purpose = 'calendar' and t.state = 'active'
    and t.last_reading -> 'present' = 'true' and t.last_read_at < p_through and life.in_days(t.last_reading, p_day, p_day, p_zone))
$$;

/* The calendar that an event was read from: the one read last that still holds it, otherwise the one that it was told from. */
create function life.calendar_of(p_event uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(
    (select c.account_alias from life.external_target t join source.connection c on c.connection_id::text = t.target_ref
     where t.event_id = p_event and t.purpose = 'calendar' and t.state = 'active' and t.last_reading -> 'present' = 'true'
     order by t.last_read_at desc, c.account_alias limit 1),
    (select c.account_alias from source.source_event s join source.connection c on c.connection_id = s.connection_id
     where s.event_id = p_event and c.kind = 'calendar' order by s.recorded_at desc limit 1))
$$;

/* Applies every reading of this calendar that says that an entry is gone, unless it is too much to be believed. True when a
   person has to be asked first. A question about a day that this list does not hold, before it or after it, stays open: the list
   says nothing about that day. */
create function life.settle_gone(v source.coverage, p_force boolean default false) returns boolean
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_now  timestamptz := ops.clock_now();
  v_gone integer;
  v_all  integer := (v.listing ->> 'held_base')::integer;
  v_left integer;
  v_line uuid;
  v_wide boolean;
  t life.external_target;
  c source.connection;
begin
  select count(*) into v_left from life.external_target x where x.target_ref = v.connection_id::text and x.purpose = 'calendar' and x.state = 'active' and x.gone_at is not null;
  if v_left = 0 then return false; end if;
  v_gone := v_left + coalesce((v.listing ->> 'applied')::integer, 0);
  select x.exception_id, (x.detail ->> 'first')::date < (v.listing ->> 'first')::date or (x.detail ->> 'last')::date > (v.listing ->> 'until')::date into v_line, v_wide
    from ops.exception x where x.state = 'open' and x.kind = 'calendar_emptied' and x.connection_id = v.connection_id;
  if not p_force and (v_wide or v_gone > 10 or v_all >= 4 and v_gone * 2 > v_all) then
    select * into strict c from source.connection x where x.connection_id = v.connection_id;
    if v_line is null then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, next_action, health_subject_id)
        values (access.ctx_tenant(), 'calendar_emptied', 'calendar', c.connection_id, c.connection_id, c.owner_account_id, 'say_if_removed', c.health_subject_id)
        returning exception_id into v_line;
    end if;
    update ops.exception x set last_seen = v_now, detail = case when v_wide then x.detail else jsonb_build_object('first', v.listing -> 'first', 'last', v.listing -> 'until',
      'held', v_all, 'listed', v.listing -> 'listed', 'read_at', v.listing -> 'read_at') end || jsonb_build_object('would_end', v_left) where x.exception_id = v_line;
    return true;
  end if;
  for t in select * from life.external_target x where x.target_ref = v.connection_id::text and x.purpose = 'calendar' and x.state = 'active' and x.gone_at is not null
      order by x.external_target_id loop
    perform life.take_reading(t.external_target_id, '{"present": false}', t.gone_at);
  end loop;
  update source.coverage x set listing = x.listing || jsonb_build_object('applied', v_gone) where x.connection_id = v.connection_id and x.folder_class = v.folder_class;
  return false;
end $$;

-- 7. Health (rule 9). about_health says yes also when a word of the health vocabulary stands in the title or the place: the Worker asks that.

/* Whose health an entry is about: nobody, or the persons of the marker that it gets. The answer of a person about an entry, or
   about its series under the same title, stands until the title changes. */
create function life.entry_marker(c source.connection, t life.external_target, p_series text, p_title text, p_about boolean) returns uuid[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when c.health_subject_id is not null then c.health_subject_id || coalesce(c.health_also, '{}')
    when t.health_subject_id is not null then t.health_subject_id || coalesce(t.health_also, '{}')
    when t.external_target_id is not null and t.last_reading ->> 'title' is not distinct from p_title and t.last_reading -> 'about' = 'true' then '{}'
    when s.known then case when s.subject is null then case when p_about and not s.about then array[access.own_person()] else '{}' end else s.subject || coalesce(s.also, '{}') end
    when p_about then array[access.own_person()] else '{}' end
  from (select 1) one left join lateral (select true as known, x.health_subject_id as subject, x.health_also as also, x.last_reading -> 'about' = 'true' as about
      from life.external_target x where x.target_ref = c.connection_id::text and x.purpose = 'calendar' and x.series_ref = p_series and x.state = 'active'
        and x.external_target_id is distinct from t.external_target_id and x.last_reading ->> 'title' is not distinct from p_title
      order by x.health_subject_id is null, x.last_read_at desc limit 1) s on true
$$;

/* Marking goes through every table that can name a record, so one call marks no more than 25. What is left is not read then: the
   list is partial, and the next one goes on. */
create function life.marked_enough() returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(nullif(current_setting('aidar.marked', true), '')::integer, 0) >= 25
$$;

/* The record of an entry or a task that exists gets the persons whom its new words are about, before these words are written.
   The record is the item when the event only stands for it. The target as it is then, or null when this client may not mark it. */
create function life.mark_target(t life.external_target, p_marker uuid[], p_receipt uuid) returns life.external_target
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_item   uuid;
  v_table  regclass;
  v_person uuid;
begin
  perform access.require_route('mcp:report_calendar');
  if p_marker <@ ops.marker_key(t.health_subject_id, t.health_also) then return t; end if;
  select e.for_item_id into v_item from life.event e where e.event_id = t.event_id;
  v_table := case when v_item is null then 'life.event' else 'life.obligation' end;
  foreach v_person in array p_marker loop
    continue when v_person = any (ops.marker_key(t.health_subject_id, t.health_also));
    if ops.mark_health(v_table, coalesce(v_item, t.event_id), v_person) ->> 'outcome' <> 'done' then return null; end if;
  end loop;
  perform life.keep_marked(v_table, coalesce(v_item, t.event_id), p_receipt, split_part(access.ctx() ->> 'route', ':', 2));
  perform set_config('aidar.marked', (coalesce(nullif(current_setting('aidar.marked', true), '')::integer, 0) + 1)::text, true);
  select * into strict t from life.external_target x where x.external_target_id = t.external_target_id;
  return t;
end $$;

-- 8. One entry, and the whole call.

/* What is wrong with the times of an entry, as path and reason, or null. */
create function life.entry_issue(e jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when t ? 'zone' and not ops.is_zone(t ->> 'zone') then '[["time", "zone"], "issue.bad_format"]'
    when o ? 'zone' and not ops.is_zone(o ->> 'zone') then '[["original_start", "zone"], "issue.bad_format"]'
    when (t ->> 'end')::timestamptz < (t ->> 'start')::timestamptz or (t ->> 'last_day')::date < (t ->> 'first_day')::date then '[["time"], "issue.out_of_range"]'
    when e ->> 'series_ref' is not null and jsonb_typeof(o) = 'null' then '[["original_start"], "issue.missing"]'
    when e ->> 'series_ref' is null and jsonb_typeof(o) <> 'null' then '[["original_start"], "issue.not_allowed"]' end::jsonb
  from (select e -> 'time' as t, e -> 'original_start' as o) x
$$;

/* The day on which an occurrence stood in the pattern of its series, read from the wall clock of the entry. */
create function life.occurrence_day(e jsonb) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when e ->> 'series_ref' is not null then coalesce((e -> 'original_start' ->> 'day')::date,
    ((e -> 'original_start' ->> 'at')::timestamptz at time zone (e -> 'original_start' ->> 'zone'))::date) end
$$;

/* Takes one entry of a list, or the answer about one target. new, changed, same, or held when this client may not write it. */
create function life.take_entry(c source.connection, e jsonb, p_read_at timestamptz, p_target uuid default null) returns text
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_series text := e ->> 'series_ref';
  v_on     date := life.occurrence_day(e);
  v_ref    text := e ->> 'entry_ref';
  r        jsonb := life.calendar_reading(e, c.provider);
  v_about  boolean;
  v_marker uuid[];
  v_id     uuid;
  t life.external_target;
  x life.event;
begin
  if life.marked_enough() then return 'same'; end if;
  v_about := e ->> 'about_health' = 'yes';
  r := r || jsonb_build_object('about', v_about);
  if p_target is not null then
    select * into strict t from life.external_target o where o.external_target_id = p_target;
  else
    -- Its own reference, unless it stands for another occurrence now, and then the series and the date.
    select * into t from life.external_target o where o.target_ref = c.connection_id::text and o.purpose = 'calendar' and o.state = 'active' and o.entry_ref = v_ref
      and (o.series_ref is null or v_series is null or (o.series_ref, o.occurrence_on) = (v_series, v_on)) order by o.series_ref is null limit 1;
    if not found and v_series is not null then
      select * into t from life.external_target o where o.target_ref = c.connection_id::text and o.purpose = 'calendar' and o.state = 'active'
        and o.series_ref = v_series and o.occurrence_on = v_on;
      if t.last_read_at = p_read_at and t.entry_ref <> v_ref then
        -- The series has two occurrences on this date, so each one has its own reference alone.
        update life.external_target o set provider_object_ref = o.entry_ref, series_ref = null, occurrence_on = null, row_version = o.row_version + 1
        where o.external_target_id = t.external_target_id;
        v_series := null;
        v_on := null;
        t := null;
      end if;
    end if;
  end if;
  if t.external_target_id is null and access.entry_is_hidden(c.connection_id, v_ref, v_series, r ->> 'title') then return 'held'; end if;
  v_marker := life.entry_marker(c, t, v_series, r ->> 'title', v_about);
  if not (v_marker <@ access.ctx_subjects('health.read') and v_marker <@ access.ctx_subjects('health.write')) then return 'held'; end if;

  if t.external_target_id is not null then
    if t.last_read_at > p_read_at then return 'same'; end if;
    t := life.mark_target(t, v_marker, null);
    if t.external_target_id is null then return 'held'; end if;
    if t.entry_ref is distinct from v_ref then
      update life.external_target o set entry_ref = v_ref, provider_object_ref = case when o.series_ref is null then v_ref else o.provider_object_ref end
      where o.external_target_id = t.external_target_id;
    end if;
    return case life.take_reading(t.external_target_id, r, p_read_at) when 'changed' then 'changed' else 'same' end;
  end if;
  begin
    insert into life.event (tenant_id, domain, kind, state, health_subject_id, health_also)
      values (c.tenant_id, case when cardinality(v_marker) = 0 then 'personal' else 'health' end, 'calendar_entry', 'confirmed', v_marker[1], nullif(v_marker[2:], '{}')) returning * into x;
    insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref, provider_object_ref, occurrence_on, series_ref, entry_ref, last_reading, last_read_at,
                                      first_read_at, health_subject_id, health_also)
      values (c.tenant_id, x.event_id, 'calendar', c.provider, c.connection_id::text, coalesce(v_series, v_ref), v_on, v_series, v_ref, r, p_read_at, p_read_at,
              v_marker[1], nullif(v_marker[2:], '{}'));
  exception when unique_violation then
    return 'held';                                               -- an entry of a person whom this client may not read
  end;
  perform life.write_reading(x, r || jsonb_build_object('series_ref', e -> 'series_ref'), 'confirmed', 'event.created', p_read_at,
    life.calendar_evidence(c.connection_id, p_read_at, v_marker[1], nullif(v_marker[2:], '{}')), false);
  return 'new';
end $$;

/* The entries of a list, and the answers about the missing ones. Each part writes its entries at once. Only the last part of a
   list that holds every entry moves what is verified, and only then something can be missing or belong together. */
create function api.report_calendar(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_calendar';
  i         jsonb := p -> 'input';
  r         jsonb := i -> 'report';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_read    timestamptz := (r ->> 'read_started_at')::timestamptz;
  v_date    date := (i -> 'slot' ->> 'local_date')::date;
  v_time    time := (i -> 'slot' ->> 'local_time')::time;
  v_slot    timestamp := v_date + v_time;
  v_list    boolean := r ->> 'mode' = 'list';
  v_part    integer := (r ->> 'part')::integer;
  v_last    jsonb := nullif(r -> 'last', 'null');
  v_items   jsonb := coalesce(r -> 'entries', r -> 'answers');
  v_until   date;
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
  v_issue   jsonb;
  v_result  jsonb;
  v_earlier jsonb;
  v_target  uuid;
  v_have    bigint;
  x         record;
  c source.connection;
  v source.coverage;
begin
  perform access.require_route('mcp:report_calendar');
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
  select * into v from source.coverage k where k.connection_id = c.connection_id and k.folder_class = 'calendar' and k.mode = 'slot' for update;
  -- Again, because another report can have named the calendar while this one waited.
  select * into c from source.connection k where k.connection_id = c.connection_id and k.state <> 'removed';
  if v_earlier is not null then
    -- The missing entries are never stored. Who sends the last part again gets those that are still missing.
    if v_last is not null and (v.listing ->> 'read_at')::timestamptz = v_read and v.listing -> 'complete' = 'true' then
      v_earlier := jsonb_set(v_earlier, '{data,missing}', life.missing_entries(v));
    end if;
    return v_earlier;
  end if;

  if c.connection_id is null then
    perform ops.audit(c_operation, 'connection', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  elsif c.kind <> 'calendar' then
    return ops.issue('["binding"]', 'issue.not_allowed');
  elsif c.state <> 'active' or v.connection_id is null then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  elsif c.list_ref <> i ->> 'list_ref' then
    return ops.issue('["list_ref"]', 'issue.other_list');
  end if;
  v_zone := access.ctx_zone();
  if v_time <> all (v.slot_times) or v_slot at time zone v_zone not between v.slots_from and v_now then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
  if v_read > v_now + interval '5 minutes' then return ops.issue('["report", "read_started_at"]', 'issue.out_of_range'); end if;

  v_state := v.listing;
  v_old := coalesce((v_state ->> 'read_at')::timestamptz > v_read, false);
  v_same_list := coalesce((v_state ->> 'read_at')::timestamptz = v_read, false);
  if v_list then
    v_until := coalesce((v_last ->> 'until_day')::date, (r -> 'window' ->> 'last_day')::date);
    if v_same_list then
      if (v_state ->> 'slot')::timestamp <> v_slot then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
      if v_state -> 'window' <> r -> 'window' then return ops.issue('["report", "window"]', 'issue.not_allowed'); end if;
      if v_state -> 'done' = 'true' or v_state -> 'parts' @> to_jsonb(v_part)
          or v_last is not null and v_part < (select max(n::integer) from jsonb_array_elements_text(v_state -> 'parts') n) then
        return ops.issue('["report", "part"]', 'issue.not_allowed');
      end if;
    else
      if not v_old and (v_state ->> 'slot')::timestamp >= v_slot then return ops.issue('["slot"]', 'issue.not_allowed'); end if;
      -- The full list that was due while this one began is taken by the next one.
      if (source.calendar_window(v, v_read, v_zone) || jsonb_build_object('kind', 'full', 'last_day', (v_read at time zone v_zone)::date + 30) <> r -> 'window')
          and (source.calendar_window(v, v_read - interval '1 hour', v_zone) ->> 'kind' <> 'near'
            or source.calendar_window(v, v_read, v_zone) || jsonb_build_object('kind', 'near', 'last_day', (v_read at time zone v_zone)::date + 8) <> r -> 'window') then
        return ops.issue('["report", "window"]', 'issue.not_allowed');
      end if;
      if not v_old then
        v_state := jsonb_build_object('read_at', v_read, 'slot', v_slot, 'window', r -> 'window', 'first', r -> 'window' -> 'first_day', 'parts', '[]'::jsonb, 'held', 0, 'left', 0, 'done', false);
      end if;
    end if;
    if v_until not between (r -> 'window' ->> 'first_day')::date and (r -> 'window' ->> 'last_day')::date then
      return ops.issue('["report", "last", "until_day"]', 'issue.out_of_range');
    end if;
  end if;
  for x in select n - 1 as at, life.entry_issue(case when v_list then k else k -> 'found' end) as issue, v_list as listed
      from jsonb_array_elements(v_items) with ordinality a (k, n) where v_list or jsonb_typeof(k -> 'found') = 'object' order by n loop
    if x.issue is not null then
      return ops.issue(case when v_list then jsonb_build_array('report', 'entries', x.at) else jsonb_build_array('report', 'answers', x.at, 'found') end || (x.issue -> 0), x.issue ->> 1);
    end if;
  end loop;

  update source.connection k set list_ref = i ->> 'list_ref', list_name = i ->> 'list_name'
  where k.connection_id = c.connection_id and (k.list_ref, k.list_name) is distinct from (i ->> 'list_ref', i ->> 'list_name');

  for x in select n as at, k as item, case when v_list then k when jsonb_typeof(k -> 'found') = 'object' then k -> 'found' end as entry
      from jsonb_array_elements(v_items) with ordinality a (k, n) order by n loop
    v_word := 'same';
    v_target := null;
    if x.entry ->> 'link' is not null and life.entry_link(c.provider, x.entry ->> 'link') is null then v_links := v_links || to_jsonb(x.at); end if;
    if v_list and not v_old then
      if not life.in_days(life.calendar_reading(x.entry, c.provider), (r -> 'window' ->> 'first_day')::date, (r -> 'window' ->> 'last_day')::date, v_zone) then
        v_state := v_state || jsonb_build_object('left', (v_state ->> 'left')::integer + 1);      -- it belongs to no day of this list
      elsif x.entry ->> 'status' = 'cancelled' then
        update life.external_target t set gone_at = v_read where t.external_target_id = (select o.external_target_id from life.external_target o
          where o.target_ref = c.connection_id::text and o.purpose = 'calendar' and o.state = 'active' and o.last_reading -> 'present' = 'true' and (o.entry_ref = x.entry ->> 'entry_ref'
            and (o.series_ref is null or x.entry ->> 'series_ref' is null or (o.series_ref, o.occurrence_on) = (x.entry ->> 'series_ref', life.occurrence_day(x.entry)))
            or o.series_ref = x.entry ->> 'series_ref' and o.occurrence_on = life.occurrence_day(x.entry) and o.last_read_at < v_read)
          order by o.entry_ref <> x.entry ->> 'entry_ref' limit 1);
        if not found then v_state := v_state || jsonb_build_object('left', (v_state ->> 'left')::integer + 1); end if;
      else
        v_word := life.take_entry(c, x.entry, v_read);
      end if;
    elsif not v_list and v_same_list and v_state -> 'complete' = 'true' then
      -- An answer holds only for an entry that is still missing in the days of this list, and only when it is about this entry.
      select t.external_target_id into v_target from life.external_target t where t.target_ref = c.connection_id::text and t.purpose = 'calendar' and t.state = 'active'
        and (t.entry_ref, t.series_ref, t.occurrence_on) is not distinct from (x.item ->> 'entry_ref', x.item ->> 'series_ref', (x.item ->> 'occurrence_on')::date)
        and t.last_read_at < v_read and t.gone_at is null and t.last_reading -> 'present' = 'true'
        and life.in_days(t.last_reading, (v_state ->> 'first')::date, (v_state ->> 'until')::date, v_zone) for update;
      if v_target is null or x.item -> 'found' = '"cannot_read"' then null;
      elsif x.entry is not null and (case when x.item ->> 'series_ref' is null then x.entry ->> 'entry_ref' <> x.item ->> 'entry_ref'
          else (x.entry ->> 'series_ref', life.occurrence_day(x.entry)) is distinct from (x.item ->> 'series_ref', (x.item ->> 'occurrence_on')::date) end) then null;
      elsif x.entry is null or x.entry ->> 'status' = 'cancelled' then
        update life.external_target t set gone_at = v_read where t.external_target_id = v_target;
      else
        v_word := life.take_entry(c, x.entry, v_read, v_target);
      end if;
    end if;
    if v_word = 'held' then v_held := v_held || jsonb_build_object('entry', x.at, 'reason', 'no_health_right');
    else v_counts := jsonb_set(v_counts, array[v_word], to_jsonb((v_counts ->> v_word)::integer + 1)); end if;
  end loop;
  if v_held <> '[]' then
    update ops.exception k set last_seen = v_now where k.state = 'open' and k.kind = 'calendar_held' and k.connection_id = c.connection_id;
    if not found then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, owner_account_id, reason, next_action, health_subject_id)
        values (c.tenant_id, 'calendar_held', 'calendar', c.connection_id, c.connection_id, c.owner_account_id, 'no_health_right', 'allow_health', c.health_subject_id);
    end if;
  end if;

  if v_list and not v_old then
    v_state := v_state || jsonb_build_object('parts', v_state -> 'parts' || to_jsonb(v_part), 'held', (v_state ->> 'held')::integer + jsonb_array_length(v_held));
  end if;
  if v_list and v_last is not null then
    v_outcome := v_last ->> 'outcome';
    if v_outcome = 'completed' and not v_old then
      select count(*) into v_have from life.external_target t where t.target_ref = c.connection_id::text and t.purpose = 'calendar' and t.state = 'active'
        and v_read in (t.last_read_at, t.gone_at);
      if v_state -> 'held' <> '0' then v_outcome := 'held';
      elsif jsonb_array_length(v_state -> 'parts') <> v_part or v_have + (v_state ->> 'left')::bigint <> (v_last ->> 'total')::bigint then v_outcome := 'partial'; end if;
    end if;
    v_done := v_outcome = 'completed' and not v_old;
    if not v_old then
      v_state := v_state || jsonb_build_object('done', true, 'complete', v_done, 'until', v_until, 'applied', 0);
    end if;
  end if;
  if v_done then
    perform life.join_listed(c.connection_id, v_read, v.verified_through);
    -- An entry that appears on a day that was read before is news. One of a day that is read for the first time is not.
    perform report.log_change('event', e.event_id, e.row_version, 'event.created', v_read, e.health_subject_id)
    from (select t.event_id from life.external_target t
        where t.target_ref = c.connection_id::text and t.purpose = 'calendar' and t.state = 'active' and t.last_read_at = v_read and t.first_read_at > v.verified_through
          and life.reading_day(t.last_reading, v_zone) <= greatest(v.near_until, v.full_until) and life.calendar_only(t.event_id) offset 0) t
      join life.event e on e.event_id = t.event_id;
    v_state := v_state || jsonb_build_object('held_base', (select count(*) from life.held_entries(c.connection_id, (v_state ->> 'first')::date, v_until, v_read)),
      'listed', (select count(*) from life.external_target t where t.target_ref = c.connection_id::text and t.purpose = 'calendar' and t.state = 'active' and t.last_read_at = v_read));
  end if;
  if not v_old and v_list then
    update source.coverage k set listing = v_state,
      verified_through = case when v_done then v_read else k.verified_through end,
      near_until = case when v_done then v_until else k.near_until end,
      full_verified_through = case when v_done and r -> 'window' ->> 'kind' = 'full' then v_read else k.full_verified_through end,
      full_until = case when v_done and r -> 'window' ->> 'kind' = 'full' then v_until else k.full_until end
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
        values (c.tenant_id, access.ctx_actor(), access.ctx_principal(), 'personal', 'mail_slot', 'schedule', 'operator', v_date, v_time, v_zone) on conflict do nothing;
      update ops.run k set coverage = coalesce(k.coverage, '{}') || jsonb_build_object(c.connection_id || '/calendar',
        jsonb_build_object('outcome', v_outcome, 'read_at', v_read, 'entries', (v_last ->> 'total')::bigint))
      where k.origin = 'operator' and k.client_grant_id = access.ctx_principal() and k.kind = 'mail_slot' and k.slot_local_date = v_date and k.slot_local_time = v_time;
    end if;
  end if;
  select * into v from source.coverage k where k.connection_id = c.connection_id and k.folder_class = 'calendar';
  if v_done then
    v_result := life.missing_entries(v);
    if (v_result ->> 'total')::bigint > 50 then
      -- Nobody looks up so many. The person is asked at once.
      update life.external_target t set gone_at = v_read where t.external_target_id in (select h.external_target_id
        from life.held_entries(c.connection_id, (v_state ->> 'first')::date, v_until, v_read) h where h.last_read_at < v_read and h.gone_at is null);
      v_result := v_result || '{"entries": []}';
    end if;
  end if;
  -- The limits are those of the complete list that stands. An answer about an earlier one has none, so it ends nothing.
  if v_done or not v_list and v_same_list and v_state -> 'complete' = 'true' then v_question := life.settle_gone(v); end if;
  if v_done then
    update ops.exception k set state = 'resolved', closed_at = v_now, closed_reason = case k.kind when 'calendar_held' then 'seen_again' else 'replaced' end
    where k.state = 'open' and k.connection_id = c.connection_id and (k.kind = 'calendar_held' or k.kind = 'calendar_emptied' and not v_question);
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', coalesce(v_outcome, 'completed'), c.health_subject_id);
  v_earlier := ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', v_counts || jsonb_build_object('held', v_held, 'links_left_out', v_links,
    'verified_through', v.verified_through, 'near_until', v.near_until, 'full_until', v.full_until)
    || case when v_question then '{"question": true}' else '{}'::jsonb end, c.health_subject_id);
  return case when v_result is null then v_earlier else jsonb_set(v_earlier, '{data,missing}', v_result) end;
end $$;

-- 9. What was there before.
do $$
begin
  perform ops.swap_text('access.marking_routes()', $t$'rest:setHealthMarker'$t$, $t$'rest:setHealthMarker', 'mcp:report_calendar'$t$);
  -- An answer of the person about a missing entry, or a joining, writes what the calendar says. That is no word of the person.
  perform ops.swap_text('life.event_worded(uuid)', $t$not in ('event.withdrawn', 'event.classified')$t$, $t$not in ('event.withdrawn', 'event.classified') and v.change_key not like 'event.calendar\_%'$t$);
  perform ops.swap_text('access.tools()', $t$('submit_event', 'aidar.events.write', true, true)$t$,
    $t$('submit_event', 'aidar.events.write', true, true), ('report_calendar', 'aidar.events.write', true, true)$t$);
  -- A calendar has no position. Its window and the list that it is are named instead.
  perform ops.swap_text('api.get_context(jsonb)', $t$'position', v.range_marker,$t$, $t$'position', case when c.kind <> 'calendar' then v.range_marker end,$t$);
  perform ops.swap_text('api.get_context(jsonb)', $t$'start_from', case when v.verified_through is null then v.slots_from end,$t$,
    $t$'start_from', case when v.verified_through is null and c.kind <> 'calendar' then v.slots_from end,
      'calendar_window', case when c.kind = 'calendar' then source.calendar_window(v, v_now, v_zone) end, 'list_ref', c.list_ref,$t$);
  perform ops.swap_text('api.get_context(jsonb)', '{verified_through,position,last_outcome,start_from,open_messages,open_triggers}',
    '{verified_through,position,last_outcome,start_from,open_messages,open_triggers,calendar_window,list_ref}');
  perform ops.swap_text('api.get_context(jsonb)', $t$when 'claim_mail_read' then$t$, $t$when 'report_calendar' then 'mail_slot' = any (v_roles) when 'claim_mail_read' then$t$);
end $$;

-- What a calendar holds is said by its lists. This report only says that nothing could be listed.
do $$
begin
  perform ops.swap_text('api.report_coverage(jsonb)', $t$  v_zone := access.ctx_zone();
$t$, $t$  if v.folder_class = 'calendar' and v_outcome <> 'failed' then return ops.issue('["outcome"]', 'issue.not_allowed'); end if;

  v_zone := access.ctx_zone();
$t$);
  -- A day of a calendar is verified by a complete list that holds it, and not while an entry of this day was missing in the last one.
  perform ops.swap_text('source.expected_sources(timestamptz, text)', $t$           when v.mode = 'slot' and exists ($t$, $t$           when v.folder_class = 'calendar' and (source.day_verified(v, (p_at at time zone p_zone)::date) is null
             or life.not_seen(v.connection_id, v.verified_through, (p_at at time zone p_zone)::date, p_zone)) then 'delayed'
           when v.mode = 'slot' and exists ($t$);
  perform ops.swap_text('life.record_buckets(timestamptz, text)', $t$  where e.state = 'confirmed' and v.starts_at < day.ends and (v.starts_at >= day.starts or v.ends_at > day.starts)$t$,
    $t$  where e.state = 'confirmed' and v.fields ->> 'response' is distinct from 'declined'
    and (v.starts_at < day.ends and (v.starts_at >= day.starts or v.ends_at > day.starts)
      -- An entry of whole days has its days and no time.
      or v.starts_at is null and e.kind = 'calendar_entry' and to_char(day.today, 'YYYY-MM-DD') collate "C" between v.fields ->> 'first' and v.fields ->> 'last')$t$);
  perform ops.swap_text('life.record_buckets(timestamptz, text)', $t$'marked_urgent_unplaced', 'unknown_location') and$t$,
    $t$'marked_urgent_unplaced', 'unknown_location', 'calendar_held', 'calendar_emptied') and$t$);
  perform ops.swap_text('life.next_appointment(timestamptz, text, jsonb)', $t$'source_alias', (select c.account_alias from source.source_event s join source.connection c on c.connection_id = s.connection_id
                     where s.event_id = t.event_id and c.kind = 'calendar' order by s.recorded_at desc limit 1),$t$,
    $t$'source_alias', life.calendar_of(t.event_id),$t$);
  -- The same appointment in two calendars is no conflict.
  perform ops.swap_text('life.next_appointment(timestamptz, text, jsonb)', 'where o.event_id <> t.event_id and',
    'where o.event_id <> t.event_id and (o.title, o.starts_at, o.ends_at) is distinct from (t.title, t.starts_at, t.ends_at) and');
  perform ops.swap_text('source.describe_source(source.connection, timestamptz)', $t$'state_since', c.state_since,$t$, $t$'state_since', c.state_since, 'list_name', c.list_name,$t$);
  perform ops.swap_text('source.describe_source(source.connection, timestamptz)', $t$'moved_mail_unknown', v.moved_mail_unknown,$t$,
    $t$'moved_mail_unknown', v.moved_mail_unknown, 'near_until', v.near_until, 'full_until', v.full_until, 'full_verified_through', v.full_verified_through,$t$);
  perform ops.swap_text('ops.exception_json(ops.exception)', $t$when x.kind = 'unknown_location' then 'location'$t$,
    $t$when x.kind = 'unknown_location' then 'location' when x.kind = 'calendar_emptied' then 'emptied_calendar'$t$);
  perform ops.swap_text('ops.exception_json(ops.exception)', $t$'reason', x.reason,$t$, $t$'reason', x.reason,
    'entries', x.detail -> 'would_end',$t$);
end $$;

-- The question about an emptied calendar has two answers, and no other line takes them.
do $$
begin
  perform ops.swap_text('api.close_exception(jsonb)', $t$    return ops.issue('["id"]', 'issue.not_allowed');
  end if;
  if p ->> 'sender_counts'$t$, $t$    return ops.issue('["id"]', 'issue.not_allowed');
  elsif (x.kind = 'calendar_emptied') <> (p ->> 'reason' in ('removed_there', 'reading_wrong')) then
    return ops.issue('["reason"]', 'issue.not_allowed');
  elsif x.kind = 'calendar_emptied' then
    if x.state = 'resolved' then return ops.issue('["id"]', 'issue.not_allowed'); end if;
    perform life.answer_emptied(x.connection_id, p ->> 'reason' = 'removed_there');
  end if;
  if p ->> 'sender_counts'$t$);
end $$;

/* removed_there applies what the readings said, where no later one says something else. reading_wrong drops it, and then no day
   of this calendar is verified until the next complete list. */
create function life.answer_emptied(p_connection uuid, p_removed boolean) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v source.coverage;
begin
  select * into strict v from source.coverage x where x.connection_id = p_connection and x.folder_class = 'calendar' for update;
  if p_removed then
    perform life.settle_gone(v, true);
  else
    update life.external_target x set gone_at = null where x.target_ref = p_connection::text and x.purpose = 'calendar' and x.state = 'active' and x.gone_at is not null;
    update source.coverage x set near_until = null, full_verified_through = null, full_until = null, listing = x.listing || '{"complete": false}'
    where x.connection_id = p_connection and x.folder_class = v.folder_class;
  end if;
end $$;

drop function ops.swap_text(regprocedure, text, text);
grant execute on function source.calendar_window(source.coverage, timestamptz, text), source.day_verified(source.coverage, date), ops.is_zone(text),
  life.clean_words(text, integer), life.entry_link(text, text), life.calendar_reading(jsonb, text), life.version_reading(life.event_version),
  life.reading_part(jsonb, text[]), life.reading_day(jsonb, text), life.in_days(jsonb, date, date, text), life.calendar_only(uuid),
  life.follow_dates(uuid, date, date, timestamptz, timestamptz), life.calendar_evidence(uuid, timestamptz, uuid, uuid[]),
  life.write_reading(life.event, jsonb, text, text, timestamptz, uuid, boolean, text), life.take_reading(uuid, jsonb, timestamptz, uuid),
  life.join_target(uuid, uuid), life.join_listed(uuid, timestamptz, timestamptz), life.held_entries(uuid, date, date, timestamptz),
  life.missing_entries(source.coverage), life.not_seen(uuid, timestamptz, date, text), life.calendar_of(uuid), life.settle_gone(source.coverage, boolean), life.answer_emptied(uuid, boolean),
  life.entry_marker(source.connection, life.external_target, text, text, boolean), life.marked_enough(), life.mark_target(life.external_target, uuid[], uuid), life.entry_issue(jsonb), life.occurrence_day(jsonb),
  life.take_entry(source.connection, jsonb, timestamptz, uuid), api.report_calendar(jsonb) to aidar_app;
