-- PA-02 part D: a person approves a change of a calendar or a task list (Data Design 09, A calendar or task change, rules 1, 2, 4, 5
-- and 6; Proposals, rule 3; Ending a change, rules 5 and 6; API 05C). BRD ACT-04 to ACT-06, CAL-04.
-- The event of Aidar, its reminder and its open item follow at the approval. The operator gets exactly what was approved.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) / length(p_was) <> 1 then raise exception '% does not hold this text once: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- base_value: per group of fields (time, title, state) the value before the change with its time and where it came from, or made: true for
-- an event that the approval of a create made. written: per group the value that only an approval wrote, until a reading shows it.
-- intended_title: the text that Aidar means for the provider when it is not the title of the event.
alter table life.external_target
  add column intended_title text check (char_length(intended_title) between 1 and 500),
  add column base_value jsonb not null default '{}' check (jsonb_typeof(base_value) = 'object'),
  add column written jsonb not null default '{}' check (jsonb_typeof(written) = 'object'),
  add column answer jsonb check (jsonb_typeof(answer) = 'object');
-- What an answer for the value of the provider brings back: the reminders and the items that the approval ended, and the item it made.
alter table life.effect add column undo jsonb check (jsonb_typeof(undo) = 'object');
select ops.open_columns('life.external_target', '{intended_title, base_value, written, answer}');
select ops.open_columns('life.effect', '{undo}');
grant update (intended_title, base_value, written, answer) on life.external_target to aidar_app;
grant update (changes_provider) on life.proposal to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The two sides of an entry, in the keys of a reading: title, place, start, end, zone or first, last, for a task day, time, zone, and state
------------------------------------------------------------------------------------------------------------------------

create function life.utc_text(p_at timestamptz) returns text language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;

-- What a provider gets in the place of words about health (API 06, as for the calendar proposals of Health)
create function life.neutral_word(p_purpose text) returns text language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_purpose when 'task' then 'Reminder' else 'Appointment' end
$$;

create function life.time_part(s jsonb) returns jsonb language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when s ->> 'start' is not null then jsonb_strip_nulls(jsonb_build_object('start', s -> 'start', 'end', s -> 'end', 'zone', s -> 'zone'))
    when s ->> 'first' is not null then jsonb_strip_nulls(jsonb_build_object('first', s -> 'first', 'last', s -> 'last'))
    when s ->> 'day' is not null then jsonb_strip_nulls(jsonb_build_object('day', s -> 'day', 'time', s -> 'time', 'zone', s -> 'zone')) else '{}' end
$$;

create function life.side_part(s jsonb, p_group text) returns jsonb language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_group when 'time' then nullif(life.time_part(s), '{}') else nullif(s -> p_group, 'null') end
$$;

-- The zone of an entry is no difference of its own. An end counts only when both sides have one.
create function life.same_time(a jsonb, b jsonb) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when a ->> 'start' is not null and b ->> 'start' is not null then (a ->> 'start')::timestamptz = (b ->> 'start')::timestamptz
      and coalesce((a ->> 'end')::timestamptz = (b ->> 'end')::timestamptz, true)
    when a ->> 'first' is not null and b ->> 'first' is not null then (a ->> 'first')::date = (b ->> 'first')::date and coalesce((a ->> 'last')::date = (b ->> 'last')::date, true)
    when a ->> 'day' is not null and b ->> 'day' is not null then case when a ->> 'time' is null or b ->> 'time' is null
        then (a ->> 'day')::date = (b ->> 'day')::date and num_nonnulls(a ->> 'time', b ->> 'time') = 0
      else ((a ->> 'day')::date + (a ->> 'time')::time) at time zone coalesce(a ->> 'zone', access.ctx_zone())
        = ((b ->> 'day')::date + (b ->> 'time')::time) at time zone coalesce(b ->> 'zone', access.ctx_zone()) end
    else num_nonnulls(a ->> 'start', a ->> 'first', a ->> 'day', b ->> 'start', b ->> 'first', b ->> 'day') = 0 end
$$;

create function life.same_part(p_group text, a jsonb, b jsonb) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_group = 'time' then life.same_time(coalesce(a, '{}'), coalesce(b, '{}'))
    when p_group = 'title' then life.clean_words(a #>> '{}', 300) is not distinct from life.clean_words(b #>> '{}', 300) else a is not distinct from b end
$$;

-- A time in the keys of the other kind of target
create function life.time_as(p_part jsonb, p_purpose text) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when p_purpose = 'task' and p_part ? 'start' then jsonb_build_object('day', to_char(x.local, 'YYYY-MM-DD'), 'time', to_char(x.local, 'HH24:MI'), 'zone', x.zone)
    when p_purpose = 'task' and p_part ? 'first' then jsonb_build_object('day', p_part -> 'first')
    when p_purpose <> 'task' and p_part ? 'time' then jsonb_build_object('start', life.utc_text(((p_part ->> 'day')::date + (p_part ->> 'time')::time) at time zone x.zone), 'zone', x.zone)
    when p_purpose <> 'task' and p_part ? 'day' then jsonb_build_object('first', p_part -> 'day', 'last', p_part -> 'day') else p_part end
  from (select z.zone, (p_part ->> 'start')::timestamptz at time zone z.zone as local from (select coalesce(p_part ->> 'zone', access.ctx_zone()) as zone) z) x
$$;

create function life.item_side(o life.item, p_purpose text) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('title', o.title,
      'state', case when o.state in ('cancelled', 'withdrawn') then 'cancelled' when o.state = 'done' and p_purpose = 'task' then 'completed' else 'stands' end))
    || coalesce(life.time_as(case when o.due_at is not null then jsonb_build_object('start', life.utc_text(o.due_at), 'zone', access.ctx_zone())
      when o.due_on is not null then jsonb_build_object('first', o.due_on, 'last', o.due_on) end, p_purpose), '{}')
$$;

-- The open item whose values are those of the event, when the event has no time of its own. A task is always about an item.
create function life.side_item(p_event uuid, p_purpose text) returns uuid language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_purpose = 'task' or e.for_item_id is not null or v.starts_at is null and v.fields ->> 'first' is null then life.item_of(e.event_id) end
  from life.event e left join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_event
$$;

create function life.version_side(v life.event_version) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(life.version_reading(v) - '{state,availability,response,organized_by_other,other_people}'::text[])
    || jsonb_build_object('state', case when v.state in ('cancelled', 'withdrawn') then 'cancelled' else 'stands' end)
$$;

create function life.aidar_side(p_event uuid, p_purpose text) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select life.item_side(o, p_purpose) from life.item o where o.obligation_id = life.side_item(p_event, p_purpose)), life.version_side(v), '{}')
    || case when e.state in ('cancelled', 'withdrawn') then '{"state": "cancelled"}' else '{}' end::jsonb
  from life.event e left join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_event
$$;

-- What was last read there. Null while nothing was read, or when the entry is not there.
create function life.provider_side(t life.external_target) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('title', t.last_reading -> 'title', 'place', t.last_reading -> 'place')) || life.time_part(t.last_reading)
    || jsonb_build_object('state', case t.last_reading ->> 'state' when 'cancelled' then 'cancelled' else 'stands' end)
  where t.provider_object_ref is not null and t.last_reading -> 'present' = 'true'
$$;

-- The item of one date of an event. A next item has no event of its own, so the function follows the items that came after the first.
create function life.item_on(p_event uuid, p_day date) returns uuid language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with recursive chain (id, n) as (select life.item_of(p_event), 1 union all select x.obligation_id, c.n + 1 from chain c join life.item x on x.previous_id = c.id where c.n < 500)
  select o.obligation_id from chain c join life.item o on o.obligation_id = c.id
  where o.state <> 'withdrawn' and life.local_day(o.due_on, o.due_at) is not distinct from p_day order by c.n desc limit 1
$$;

-- Whether Aidar still has the values that a change carries (Ending a change, rule 5)
create function life.change_holds(a jsonb, p_target uuid) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select case a ->> 'action' when 'cancel' then x.side ->> 'state' = 'cancelled'
      when 'complete' then not exists (select 1 from life.item o where o.obligation_id = life.item_on(t.event_id, (a #>> '{occurrence,on}')::date) and o.state in ('open', 'waiting', 'pending_approval'))
      else x.side ->> 'state' <> 'cancelled' and (not a -> 'set' ?| '{start,first,day}' or life.same_time(x.side, a -> 'set'))
        and (not a -> 'set' ? 'title' or life.same_part('title', coalesce(to_jsonb(t.intended_title), x.side -> 'title'), a #> '{set,title}')) end
    from life.external_target t cross join lateral (select life.aidar_side(t.event_id, t.purpose) as side offset 0) x where t.external_target_id = p_target), false)
$$;

-- Another approved change brings the entry of this target already, or may have brought it.
create function life.entry_comes(p_target uuid, p_but uuid) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.effect f join life.approved_change c on c.proposal_id = f.proposal_id and c.effect_id = f.effect_id
    where f.external_target_id = p_target and f.proposal_id <> p_but and c.attempted_action ->> 'action' = 'create' and c.ended_at is null and c.state in ('prepared', 'hold', 'uncertain'))
$$;

------------------------------------------------------------------------------------------------------------------------
-- What a revision means today
------------------------------------------------------------------------------------------------------------------------

-- The content holds action, scope, target (the connection), notice_to_others, record {kind, id, version}, text and after {start, end, zone,
-- zone_assumed}. An appointment holds its times beside the target. A release before this one named the occurrence and a pair of days.
-- The answer: what the provider would get (set, expect, occurrence), what is missing, whether the target is allowed, and whether the
-- record has newer values than the revision.
create function life.change_frame(q life.proposal, c jsonb, p_title text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_action  text := case when q.kind = 'appointment' then 'create' else coalesce(c ->> 'action', 'change') end;
  c_purpose constant text := case when q.kind in ('task_move', 'task_change') then 'task' else 'calendar' end;
  c_again   constant boolean := life.approved_revision(q.proposal_id) is not null;
  c_pair    constant jsonb := case when jsonb_typeof(c -> 'starting_on') = 'object' then c -> 'starting_on' when jsonb_typeof(c -> 'starts_at') = 'object' then c -> 'starts_at' end;
  v_persons uuid[] := ops.marker_key(q.health_subject_id, q.health_also);
  v_marked  boolean;
  e         life.event;
  o         life.item;
  t         life.external_target;
  k         record;
  v_side    jsonb := '{}';
  v_read    jsonb;
  v_now     jsonb;
  v_there   boolean;
  v_repeats boolean := false;
  v_scope   text;
  v_when    jsonb;
  v_start   text;
  v_end     text;
  v_zone    text;
  v_assumed boolean := false;
  v_time    jsonb;
  v_text    text;
  v_set     jsonb := '{}';
  v_expect  jsonb := '{}';
  v_on      jsonb;
  v_old     boolean := false;
  v_missing text[] := '{}';
begin
  if c #>> '{record,kind}' = 'deadline' then
    select * into o from life.item x where x.obligation_id = (c #>> '{record,id}')::uuid;
  end if;
  select * into e from life.event x where x.event_id = coalesce(q.event_id, case when c #>> '{record,kind}' = 'deadline' then o.event_id else coalesce(c #>> '{record,id}', c ->> 'occurrence_id')::uuid end);
  v_persons := ops.marker_key(null, v_persons || ops.marker_key(e.health_subject_id, e.health_also) || ops.marker_key(o.health_subject_id, o.health_also));
  v_marked := v_persons <> '{}';

  -- The entry of the event: the one of the chosen calendar, or the one that was read and may be written.
  select x.* into t from life.external_target x left join source.connection s on s.connection_id::text = x.target_ref
  where x.event_id = e.event_id and x.purpose = c_purpose and x.state = 'active' and case when v_action = 'create' or c ->> 'target' is not null then x.target_ref = c ->> 'target' else true end
  order by coalesce(x.provider_object_ref is not null and x.last_reading -> 'present' = 'true', false) desc, coalesce(s.write_allowed, false) desc, x.recorded_at, x.external_target_id limit 1;
  select s.connection_id as id, s.kind, s.provider, s.account_alias, s.list_name into k from source.connection s where s.connection_id::text = coalesce(c ->> 'target', t.target_ref);
  v_read := life.provider_side(t);
  v_there := v_read is not null;
  if v_action = 'create' and v_there and c_again then v_action := 'change'; end if;
  if e.event_id is not null then v_side := life.aidar_side(e.event_id, c_purpose); elsif o.obligation_id is not null then v_side := life.item_side(o, c_purpose); end if;
  v_now := life.time_part(coalesce(v_read, v_side));

  if v_action <> 'create' then
    v_repeats := case when c_purpose = 'task' then coalesce(t.last_reading -> 'repeats' = 'true', false) else t.series_ref is not null end;
    v_scope := case when not v_repeats then null when v_action = 'complete' then 'one' when c ->> 'scope' in ('one', 'series') then c ->> 'scope' end;
    if e.event_id is null then v_missing := v_missing || 'record'::text; elsif not v_there then v_missing := v_missing || 'target_values'::text; end if;
    if v_repeats and v_scope is null then v_missing := v_missing || 'scope'::text; end if;
    if c_purpose = 'calendar' and t.last_reading -> 'other_people' = 'true' and c ->> 'notice_to_others' is null then v_missing := v_missing || 'notice_to_others'::text; end if;
    -- The date of the occurrence, as the provider's own record had it
    v_on := case when c_purpose = 'calendar' then case when v_scope = 'one' then jsonb_build_object('on', t.occurrence_on, 'time', null, 'repeats', true) end
      when (v_action = 'complete' or v_scope = 'one') and v_read ->> 'day' is not null then jsonb_build_object('on', coalesce(t.occurrence_on, (v_read ->> 'day')::date),
        'time', case when t.occurrence_on is null then v_read ->> 'time' else to_char(t.occurrence_time, 'HH24:MI') end, 'repeats', v_repeats) end;
    v_expect := coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(t.last_reading) x where x.key in ('title', 'place') or x.key in ('day', 'time', 'zone') and c_purpose = 'task'
      or x.key in ('start', 'end', 'zone', 'first', 'last') and c_purpose = 'calendar' and x.value <> 'null'), '{}');
    if c_purpose = 'task' then v_expect := v_expect - 'place'; end if;
  elsif q.kind <> 'appointment' then
    if e.event_id is null and o.obligation_id is null then v_missing := v_missing || 'record'::text; end if;
    if c ->> 'target' is null then v_missing := v_missing || 'target'::text; end if;
  end if;

  if v_action in ('create', 'change') then
    v_when := case when c_pair is not null then jsonb_build_object('start', c_pair -> 'after', 'zone', c -> 'zone') when q.kind = 'appointment' or c ? 'start' then c when jsonb_typeof(c -> 'after') = 'object' then c -> 'after' else '{}' end;
    v_start := v_when ->> 'start';
    v_end := v_when ->> 'end';
    v_zone := coalesce(v_when ->> 'zone', v_now ->> 'zone', access.ctx_zone());
    if v_start is null and v_action = 'create' and q.kind <> 'appointment' then
      v_time := life.time_part(v_side);                                     -- about a record: its own values
      if c_purpose = 'calendar' and v_time ? 'start' and not v_time ? 'end' and v_end is not null then v_time := v_time || jsonb_build_object('end', life.utc_text(v_end::timestamptz)); end if;
    elsif coalesce(v_start, v_end, v_when ->> 'zone') is not null then
      v_assumed := v_when ->> 'zone' is null and v_now ->> 'zone' is null or coalesce((v_when ->> 'zone_assumed')::boolean, false);
      v_start := coalesce(v_start, v_now ->> 'start', v_now ->> 'first', life.time_as(v_now, 'calendar') ->> 'start', v_now ->> 'day');
      -- An earlier release named a day and meant the entry with its time of day.
      if c_pair is not null and v_start not like '%T%' and life.time_as(v_now, 'calendar') ? 'start' then
        v_start := life.utc_text((v_start::date + ((life.time_as(v_now, 'calendar') ->> 'start')::timestamptz at time zone v_zone)::time) at time zone v_zone);
      end if;
      if v_start like '%T%' then
        v_time := jsonb_build_object('start', life.utc_text(v_start::timestamptz), 'end', case when v_end like '%T%' then life.utc_text(v_end::timestamptz)
          -- The entry keeps its length when only the start was named.
          when v_now ? 'start' and v_now ? 'end' then life.utc_text(v_start::timestamptz + ((v_now ->> 'end')::timestamptz - (v_now ->> 'start')::timestamptz)) end, 'zone', v_zone);
      else
        v_assumed := false;
        v_time := jsonb_build_object('first', v_start, 'last', coalesce(v_end, (v_start::date + ((v_now ->> 'last')::date - (v_now ->> 'first')::date))::text, v_start));
      end if;
      v_time := life.time_as(jsonb_strip_nulls(v_time), c_purpose);
    end if;
    v_time := nullif(v_time, '{}');
    v_text := case when q.kind = 'appointment' and not v_marked then p_title when c ->> 'text' is not null then c ->> 'text' when q.kind = 'appointment' or v_marked and v_action = 'create' then life.neutral_word(c_purpose)
      when v_action = 'create' and not case when e.event_id is not null then life.event_withheld(e.event_id) else life.item_withheld(o.obligation_id) end then v_side ->> 'title' end;
    if v_text is not null then v_set := jsonb_build_object('title', v_text); end if;
    if v_action = 'create' and not v_marked and v_side ->> 'place' is not null and c_purpose = 'calendar' then v_set := v_set || jsonb_build_object('place', v_side -> 'place'); end if;
    if c_purpose = 'task' and (v_time is not null or v_action = 'create') then v_set := v_set || '{"day": null, "time": null, "zone": null}' || coalesce(v_time, '{}');
    elsif v_time is not null then v_set := v_set || v_time; end if;
    if v_action = 'create' and v_text is null then v_missing := v_missing || 'text'::text; end if;
    if v_set = '{}' or v_time is null and v_action = 'create' and c_purpose = 'calendar' then v_missing := v_missing || 'start'::text; end if;
    if c_purpose = 'calendar' and v_time ? 'start' and not v_time ? 'end' and (q.kind <> 'appointment' or k.id is not null) then v_missing := v_missing || 'end'::text; end if;
  end if;

  -- Out of date: the record ended, has an entry there already, or has another value in a field that the change carries.
  v_old := case v_action when 'create' then v_side ->> 'state' <> 'stands' or v_there or life.entry_comes(t.external_target_id, q.proposal_id) when 'change' then v_side ->> 'state' <> 'stands' else false end;
  if not coalesce(v_old, false) and c #>> '{record,version}' is not null and v_set <> '{}' then
    v_old := case when o.obligation_id is not null then o.row_version > (c #>> '{record,version}')::integer and life.changed_since('deadline', o.obligation_id, (c #>> '{record,version}')::integer, o.row_version,
        case when v_set ?| '{start,first,day}' then '["due_on", "due_at"]' else '[]' end::jsonb || case when v_set ? 'title' and not v_marked then '["title"]' else '[]' end::jsonb)
      when e.row_version > (c #>> '{record,version}')::integer then (select v_set ?| '{start,first,day}' and (w.starts_at, w.ends_at, w.due_on, w.fields -> 'due_at', w.fields -> 'first', w.fields -> 'last')
          is distinct from (n.starts_at, n.ends_at, n.due_on, n.fields -> 'due_at', n.fields -> 'first', n.fields -> 'last') or v_set ? 'title' and not v_marked and w.title is distinct from n.title
        from life.event_version n join life.event_version w on w.event_id = n.event_id and w.version_no = (c #>> '{record,version}')::integer
        where n.event_id = e.event_id and n.version_no = e.row_version) end;
  end if;
  return jsonb_build_object('action', v_action, 'purpose', c_purpose, 'event', e.event_id, 'item', o.obligation_id, 'target', t.external_target_id, 'connection', k.id,
    'named', case when k.id is not null then jsonb_build_object('source', k.id, 'alias', k.account_alias, 'provider', case when k.provider like 'todoist%' then 'todoist' when k.provider like 'g%' then 'google' else 'microsoft' end,
      'list', k.list_name) end,
    'allowed', k.id is null or k.kind = case c_purpose when 'task' then 'tasks' else 'calendar' end and source.write_target(k.id),
    'marked', v_marked, 'typed', c ->> 'text' is not null and c ->> 'text' <> life.neutral_word(c_purpose) or q.kind = 'appointment' and not v_marked, 'scope', v_scope,
    'notice', case when v_action in ('change', 'cancel') and c_purpose = 'calendar' then c -> 'notice_to_others' end, 'occurrence', v_on, 'now', v_now, 'time', v_time, 'assumed', v_assumed, 'set', v_set, 'expect', v_expect,
    'text', coalesce(v_text, case when v_marked then life.neutral_word(c_purpose) else coalesce(v_read ->> 'title', v_side ->> 'title') end), 'old', coalesce(v_old, false),
    'missing', case when 'record' = any (v_missing) then '{record}' else array(select m from unnest('{record,target,target_values,text,scope,start,end,notice_to_others}'::text[]) with ordinality x (m, n) where m = any (v_missing) order by n) end);
end $$;

-- A time as a page shows it
create function life.shown_times(p_part jsonb, p_assumed boolean) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_part is null or p_part = '{}' then null
    when p_part ? 'first' or x.part ? 'first' then jsonb_build_object('start', coalesce(p_part -> 'first', x.part -> 'first'), 'end', case when p_part ->> 'last' <> p_part ->> 'first' then p_part -> 'last' end, 'zone', null, 'zone_assumed', false)
    else jsonb_build_object('start', x.part -> 'start', 'end', x.part -> 'end', 'zone', coalesce(x.part ->> 'zone', access.ctx_zone()), 'zone_assumed', p_assumed or x.part ->> 'zone' is null) end
  from (select life.time_as(jsonb_strip_nulls(p_part), 'calendar') as part) x
$$;

create function life.write_choices(p_purpose text) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('source', c.connection_id, 'alias', c.account_alias, 'list', c.list_name) order by c.account_alias, c.list_name, c.connection_id), '[]')
  from (select x.* from source.connection x where x.kind = case p_purpose when 'task' then 'tasks' else 'calendar' end and source.write_target(x.connection_id) order by x.account_alias, x.connection_id limit 50) c
$$;

create or replace function life.proposal_change(p life.proposal, c jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  f        jsonb;
  a        jsonb;       -- what the operator got
  v_title  text;
  v_before jsonb;
  v_after  jsonb;
  v_pair   jsonb := case when jsonb_typeof(c -> 'starting_on') = 'object' then c -> 'starting_on' when jsonb_typeof(c -> 'starts_at') = 'object' then c -> 'starts_at' end;
  v_item   uuid;
begin
  if p.kind not in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') or p.owner_account_id is not null and p.health_subject_id is not null then return null; end if;
  select r.title into v_title from life.proposal_revision r where r.proposal_id = p.proposal_id and r.revision_no = p.current_revision_no;
  f := life.change_frame(p, c, v_title);
  if p.state <> 'proposed' then select x.attempted_action into a from life.approved_change x where x.proposal_id = p.proposal_id and x.external_target_id is not null; end if;
  if a is not null then
    f := f || jsonb_build_object('action', a -> 'action', 'scope', a -> 'scope', 'occurrence', a -> 'occurrence', 'notice', a -> 'notice_to_others', 'now', life.time_part(a -> 'expect'),
      'time', nullif(life.time_part(a -> 'set'), '{}'), 'missing', '[]'::jsonb) || case when a -> 'set' ? 'title' then jsonb_build_object('text', a #> '{set,title}') else '{}' end;
  end if;
  v_before := case when f ->> 'action' = 'create' then null when v_pair is not null then life.times_of(jsonb_build_object('start', v_pair -> 'before', 'zone', c -> 'zone'))
    when jsonb_typeof(c -> 'before') = 'object' then life.times_of(c -> 'before') else life.shown_times(f -> 'now', false) end;
  v_after := case when f ->> 'action' in ('complete', 'cancel') then null when p.kind = 'appointment' then life.times_of(c)
    when v_pair is not null and f ->> 'target' is null then life.times_of(jsonb_build_object('start', v_pair -> 'after', 'zone', c -> 'zone'))
    else life.shown_times(nullif(f -> 'time', 'null'), (f ->> 'assumed')::boolean) end;
  if f ->> 'action' = 'complete' then
    select o.obligation_id into v_item from life.item o where o.obligation_id = life.item_on((f ->> 'event')::uuid, (f #>> '{occurrence,on}')::date) and o.state in ('open', 'waiting', 'pending_approval');
  end if;
  return jsonb_build_object('action', f -> 'action', 'scope', f -> 'scope', 'target', f -> 'named',
    'choices', case when p.state = 'proposed' and f ->> 'action' = 'create' then life.write_choices(f ->> 'purpose') else '[]' end, 'notice_to_others', f -> 'notice', 'before', v_before, 'after', v_after,
    'event', (select jsonb_build_object('id', e.event_id, 'row_version', e.row_version, 'title', life.shown_title('event', e.event_id, ops.marker_key(e.health_subject_id, e.health_also)))
      from life.event e where e.event_id = (f ->> 'event')::uuid),
    'pick_from', '[]'::jsonb,
    'occurrence', case when f ->> 'occurrence' is not null then f -> 'occurrence' || jsonb_build_object('closes', case when v_item is not null then jsonb_build_object('id', v_item, 'title', (select w.title from life.item_words(v_item) w)) end) end,
    'sends', case when f -> 'missing' = '[]' and f ->> 'connection' is not null then jsonb_build_object('text', f -> 'text',
      'times', coalesce(life.shown_times(coalesce(nullif(f -> 'time', 'null'), f -> 'now'), (f ->> 'assumed')::boolean), '{"start": null, "end": null, "zone": null, "zone_assumed": false}')) end,
    'same_time', '[]'::jsonb, 'private_text', (f ->> 'marked')::boolean and not (f ->> 'typed')::boolean);
end $$;

-- Appointments of one day with a name like this one (Duplicate test of one record, for an event)
create function life.similar_events(p_title text, p_day date, p_persons uuid[]) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'event', 'id', s.event_id, 'title', life.shown_title('event', s.event_id, s.persons), 'date', p_day, 'amount', null,
      'evidence', case when s.events_document then 'document' when s.person_wrote then 'statement' else 'none' end) order by s.alike desc, s.event_id), '[]')
  from (select e.event_id, e.person_wrote, ops.marker_key(e.health_subject_id, e.health_also) as persons, a.alike,
      exists (select 1 from life.event_evidence x join source.evidence y on y.evidence_id = x.evidence_id and y.kind <> 'user_statement' and y.availability in ('available', 'unverified') where x.event_id = e.event_id) as events_document
    from (select life.plain_name(p_title) as name, life.name_threshold() as threshold, p_day::timestamp at time zone access.ctx_zone() as since, (p_day + 1)::timestamp at time zone access.ctx_zone() as until) n
    cross join life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    cross join lateral (select case when v.starts_at >= n.since and v.starts_at < n.until or v.fields ->> 'first' = p_day::text then life.alike(life.plain_name(v.title), n.name, n.threshold) end as alike) a
    where e.for_item_id is null and e.kind not in ('case', 'decision', 'review', 'experience') and e.state not in ('cancelled', 'withdrawn', 'done') and a.alike is not null
      and (p_persons = '{}' or e.health_subject_id is null or ops.marker_key(e.health_subject_id, e.health_also) && p_persons)
    order by a.alike desc, e.event_id limit 5) s
$$;

select ops.swap_text('life.proposal_similar(life.proposal, jsonb)', $q$  select case when p.entry_type = 'change'$q$, $q$  select case when p.kind = 'appointment' then case when p.event_id is null and c ->> 'start' is not null
      then life.similar_events((select r.title from life.proposal_revision r where r.proposal_id = p.proposal_id and r.revision_no = p.current_revision_no),
        life.local_day(case when c ->> 'start' not like '%T%' then (c ->> 'start')::date end, case when c ->> 'start' like '%T%' then (c ->> 'start')::timestamptz end), ops.marker_key(p.health_subject_id, p.health_also)) else '[]' end
    when p.entry_type = 'change'$q$);
select ops.swap_text('life.proposal_missing(life.proposal, jsonb)', $q$    when p.kind = 'appointment' and c ->> 'start' is null then '{start}' else '{}' end$q$,
  $q$    when p.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') then array(select jsonb_array_elements_text(life.change_frame(p, c, '-') -> 'missing')) else '{}' end$q$);

create or replace function life.proposal_block(p life.proposal, r life.proposal_revision) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p.changes_provider and r.made_under <> ops.marker_key(p.health_subject_id, p.health_also) then 'text_needed'
    when p.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') then
      (select case when not (x.f ->> 'allowed')::boolean then 'target_not_allowed' when (x.f ->> 'old')::boolean then 'out_of_date' end from (select life.change_frame(p, r.content, r.title) as f offset 0) x)
    when p.entry_type = 'change' and life.is_outdated(r.content #>> '{record,kind}', (r.content #>> '{record,id}')::uuid, (r.content #>> '{record,version}')::integer, null) then 'out_of_date'
    when p.kind = 'rule' and exists (select 1 from ops.every_rule() x where x.rule_id::text = r.content #>> '{rule,id}' and x.row_version > (r.content #>> '{rule,version}')::integer) then 'out_of_date'
    when exists (select 1 from life.proposal_item i where i.proposal_id = p.proposal_id and i.revision_no = r.revision_no
      and life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries')) then 'out_of_date' end
$$;

-- The person can choose another calendar. A change of an entry waits for the permission of its calendar.
select ops.swap_text('life.proposal_decisions(life.proposal, life.proposal_revision, text, text, timestamptz)', $q$ and p_block is distinct from 'target_not_allowed' then 'correct'$q$, $q$ then 'correct'$q$);
select ops.swap_text('life.proposal_decisions(life.proposal, life.proposal_revision, text, text, timestamptz)', $q$        life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries'), p_at))) order by d.n) end$q$,
  $q$        case when c.writeback_kind is null and c.external_target_id is not null then not life.change_holds(c.attempted_action, c.external_target_id)
          else life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries') end, p_at))) order by d.n) end$q$);

-- An approved change whose calendar lost the permission is handed out no more, and says so.
select ops.swap_text('life.proposal_states(timestamptz, uuid[])', $q$max(coalesce(c.ended_at, c.recorded_at)) as last_at$q$, $q$max(coalesce(c.ended_at, c.recorded_at)) as last_at,
      bool_or(c.ended_at is null and c.state = 'prepared' and c.external_target_id is not null and not exists (select 1 from life.external_target t join source.connection k on k.connection_id::text = t.target_ref
        where t.external_target_id = c.external_target_id and k.state = 'active' and k.write_allowed)) as locked$q$);
select ops.swap_text('life.proposal_states(timestamptz, uuid[])', $q$c.held, c.prepared, c.last_at, c.proposal_id is not null$q$, $q$c.held, c.prepared, c.locked, c.last_at, c.proposal_id is not null$q$);
select ops.swap_text('life.proposal_states(timestamptz, uuid[])', $q$access.effect_writer(ops.marker_key(p.health_subject_id, p.health_also))) end as held_by$q$,
  $q$access.effect_writer(ops.marker_key(p.health_subject_id, p.health_also)), case when p.state = 'approved' and c.locked then 'target_not_allowed' end) end as held_by$q$);

------------------------------------------------------------------------------------------------------------------------
-- The value before the change
------------------------------------------------------------------------------------------------------------------------

-- Since when Aidar has this value, whether a person or a source gave it, and who wrote it
create function life.said_since(p_event uuid, p_purpose text, p_group text, p_value jsonb) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(
    (select jsonb_build_object('at', x.at, 'origin', case when x.by = 'user' or x.by is null and life.item_support(i.id) <> 'document' then 'person' else 'source' end,
        'by', case when x.act = 'list_changed' or x.by is null and life.list_only(p_event, i.id) then 'provider' when x.by is not null then x.by when life.item_support(i.id) <> 'document' then 'user' end) from (
      select coalesce(min(v.recorded_at), o.created_at) as at, (array_agg(v.actor_kind order by v.version_no))[1] as by, (array_agg(v.action order by v.version_no))[1] as act from life.item o left join life.record_version v on v.record_kind = 'deadline' and v.record_id = o.obligation_id
        and v.version_no > coalesce((select max(w.version_no) from life.record_version w where w.record_kind = 'deadline' and w.record_id = o.obligation_id
          and case p_group when 'title' then w.fields ->> 'title' is distinct from o.title when 'time' then (w.fields ->> 'due_on')::date is distinct from o.due_on or (w.fields ->> 'due_at')::timestamptz is distinct from o.due_at
            else w.fields ->> 'state' is distinct from o.state end), 0)
      where o.obligation_id = i.id group by o.created_at) x),
    (select jsonb_build_object('at', min(v.recorded_at), 'origin', case when (array_agg(v.actor_kind order by v.version_no))[1] = 'user' then 'person' else 'source' end,
        'by', case when (array_agg(v.change_key order by v.version_no))[1] like 'event.calendar\_%' or (array_agg(v.actor_kind order by v.version_no))[1] = 'client' and (select e.kind from life.event e where e.event_id = p_event) = 'calendar_entry'
          then 'provider' else (array_agg(v.actor_kind order by v.version_no))[1] end) from life.event_version v
      where v.event_id = p_event and v.version_no > coalesce((select max(w.version_no) from life.event_version w where w.event_id = p_event
        and not life.same_part(p_group, life.side_part(life.version_side(w), p_group), p_value)), 0)))
  from (select life.side_item(p_event, p_purpose) as id) i
$$;

-- The last value that a person or a source wrote or chose, or that a reading showed, whichever is later. A value that only an approval
-- wrote is none of these, until a reading shows it. Another entry of the same event knows that too.
create function life.value_before(t life.external_target, p_event uuid, p_purpose text, p_side jsonb, p_group text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_is    constant jsonb := case when p_group = 'title' and t.intended_title is not null then to_jsonb(t.intended_title) else life.side_part(p_side, p_group) end;
  v_read  jsonb := life.side_part(life.provider_side(t), p_group);
  v_wrote jsonb := t.written -> p_group;
  v_value jsonb := nullif(t.base_value -> p_group, 'null');
  v_other life.external_target;
begin
  if v_read is not null then v_read := jsonb_build_object('value', v_read, 'at', t.last_read_at, 'origin', 'reading', 'by', 'provider'); end if;
  if v_read is not null and life.same_part(p_group, v_read -> 'value', v_is) then return v_read; end if;
  if v_wrote is null and v_value is null then
    select * into v_other from life.external_target x where x.event_id = p_event and x.state = 'active' and x.external_target_id is distinct from t.external_target_id and x.written ? p_group
      and life.same_part(p_group, case p_group when 'time' then life.time_as(x.written -> p_group, p_purpose) else x.written -> p_group end, v_is) order by x.recorded_at, x.external_target_id limit 1;
    if found then
      v_wrote := v_is;
      v_value := nullif(v_other.base_value -> p_group, 'null');
      if p_group = 'time' and v_value is not null then v_value := jsonb_set(v_value, '{value}', life.time_as(v_value -> 'value', p_purpose)); end if;
    end if;
  end if;
  if t.answer #>> '{side}' = 'aidar' and t.answer -> 'aidar' ? p_group and life.same_part(p_group, t.answer #> array['aidar', p_group], v_is) then
    v_value := jsonb_build_object('value', v_is, 'at', t.answer -> 'at', 'origin', 'person', 'by', 'user');
  elsif v_wrote is null or not life.same_part(p_group, v_wrote, v_is) then
    v_value := jsonb_build_object('value', v_is) || coalesce(life.said_since(p_event, p_purpose, p_group, v_is), jsonb_build_object('at', ops.clock_now(), 'origin', 'source'));
  end if;
  return case when v_read is not null and coalesce((v_read ->> 'at')::timestamptz > (v_value ->> 'at')::timestamptz, true) then v_read else v_value end;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The approval
------------------------------------------------------------------------------------------------------------------------

-- Ending a change, rule 6: what an approved change carries does not stand in Aidar any more.
create function life.end_stale(p_event uuid, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c    record;
  p    uuid;
  v_no integer;
begin
  for p in select x.proposal_id from life.proposal x where x.state = 'approved' and x.proposal_id in (select f.proposal_id from life.effect f join life.external_target t on t.external_target_id = f.external_target_id
      where t.event_id = p_event and f.proposal_id is not null) order by x.proposal_id for update of x loop
    select x.effect_id, x.revision_no into c from life.approved_change x where x.proposal_id = p and x.external_target_id is not null and x.writeback_kind is null and x.ended_at is null
      and x.state in ('prepared', 'hold') and not life.change_holds(x.attempted_action, x.external_target_id);
    continue when not found;
    v_no := life.note_decision(p, c.revision_no, 'withdraw', null, 'record_version:' || (select e.row_version from life.event e where e.event_id = p_event), p_receipt);
    perform life.end_changes(array[c.effect_id], 'withdrawn', v_no, p_receipt);
    perform life.move_proposal(p, life.state_of_changes(p), null, 'proposal.withdrawn');
  end loop;
end $$;

-- A version of an item concerns the entries of its event, and of the events of the items before it: a next item has none of its own.
select ops.swap_text('life.end_outdated()', $q$  return null;
end$q$, $q$  if v_kind = 'event' then
    perform life.end_stale(v_id, new.receipt_id);
  elsif v_kind = 'deadline' then
    for q in with recursive chain (id, previous_id, event_id) as (select o.obligation_id, o.previous_id, o.event_id from life.item o where o.obligation_id = v_id
        union select o.obligation_id, o.previous_id, o.event_id from chain c join life.item o on o.obligation_id = c.previous_id)
      select c.event_id from chain c where c.event_id is not null order by 1 loop
      perform life.end_stale(q.event_id, new.receipt_id);
    end loop;
  end if;
  return null;
end$q$);

-- The next version of an event with a time of its own. The changes are in the keys of a reading.
create function life.next_version(p_event uuid, p_changes jsonb, p_key text, p_receipt uuid) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  e life.event;
  v life.event_version;
begin
  select * into strict e from life.event x where x.event_id = p_event for update;
  select * into strict v from life.event_version x where x.event_id = p_event and x.version_no = e.row_version;
  if p_changes ?| '{start,first}' then
    v.starts_at := (p_changes ->> 'start')::timestamptz;
    v.ends_at := (p_changes ->> 'end')::timestamptz;
    v.source_zone := p_changes ->> 'zone';
    v.fields := v.fields - '{first,last}'::text[] || jsonb_strip_nulls(jsonb_build_object('first', p_changes -> 'first', 'last', p_changes -> 'last'));
  end if;
  update life.event x set row_version = e.row_version + 1, state = coalesce(p_changes ->> 'state', x.state) where x.event_id = p_event;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
  values (v.tenant_id, p_event, e.row_version + 1, coalesce(p_changes ->> 'title', v.title), coalesce(p_changes ->> 'state', v.state), v.starts_at, v.ends_at, v.source_zone, v.due_on, null,
    v.fields - 'said', p_key, access.ctx_actor(), access.ctx_kind(), p_receipt);
  perform report.log_change('event', p_event, e.row_version + 1, p_key, ops.clock_now(), e.health_subject_id);
  return e.row_version + 1;
end $$;

create function life.approve_external(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c         jsonb := r.content;
  v_title   text := r.title;
  v_made    boolean := false;
  v_similar jsonb;
  v_answer  jsonb;
  f         jsonb;
  t         life.external_target;
  o         life.item;
  v_event   uuid;
  v_item    uuid;
  v_action  text;
  v_purpose text;
  v_set     jsonb;
  v_side    jsonb;
  v_changes jsonb := '{}';
  v_base    jsonb := '{}';
  v_wrote   jsonb := '{}';
  v_undo    jsonb := '{}';
  v_group   text;
  v_only    boolean := false;
  v_ended   uuid[];
  v_zone    constant text := access.ctx_zone();
begin
  if q.kind = 'appointment' and q.event_id is null then
    v_similar := life.proposal_similar(q, c);
    if p ->> 'link_to' is not null then
      -- The appointment that Aidar holds takes the place of the new one, with its own values.
      select (x ->> 'id')::uuid into v_event from jsonb_array_elements(v_similar) x where x ->> 'id' = p ->> 'link_to';
      if not found then return ops.issue('["link_to"]', 'issue.not_allowed'); end if;
      insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id)
      select access.ctx_tenant(), v_event, s, 'support', p_receipt from unnest(life.proposal_sources(q.proposal_id)) s
      where not exists (select 1 from life.event_evidence x where x.event_id = v_event and x.evidence_id = s);
      q.event_id := v_event;
      v_answer := (select jsonb_build_object('outcome', 'done', 'event', jsonb_build_object('id', e.event_id, 'row_version', e.row_version)) from life.event e where e.event_id = v_event);
      if c ->> 'target' is null or exists (select 1 from life.external_target x where x.event_id = v_event and x.purpose = 'calendar' and x.state = 'active'
          and (x.last_reading -> 'present' = 'true' or life.entry_comes(x.external_target_id, q.proposal_id))) then
        return v_answer;
      end if;
      v_side := life.aidar_side(v_event, 'calendar');
      v_title := coalesce(v_side ->> 'title', v_title);
      c := jsonb_build_object('target', c -> 'target', 'text', c -> 'text', 'start', coalesce(v_side -> 'start', v_side -> 'first'), 'zone', v_side -> 'zone', 'end', coalesce(v_side -> 'end', v_side -> 'last',
        case when v_side ? 'start' and c ->> 'end' like '%T%' then to_jsonb(life.utc_text((v_side ->> 'start')::timestamptz + ((c ->> 'end')::timestamptz - (c ->> 'start')::timestamptz))) end));
    elsif exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
      return life.stale_proposal(q, 'similar_exists', jsonb_build_object('similar', v_similar));
    else
      v_answer := life.approve_appointment(q, r, p_receipt);
      if c ->> 'target' is null then return v_answer; end if;
      q.event_id := (v_answer #>> '{event,id}')::uuid;
      v_made := true;
    end if;
  end if;

  f := life.change_frame(q, c, v_title);
  if f -> 'missing' <> '[]' then return life.missing_fields('["changes", "change"]', array(select jsonb_array_elements_text(f -> 'missing'))); end if;
  v_action := f ->> 'action';
  v_purpose := f ->> 'purpose';
  v_set := f -> 'set';
  v_event := (f ->> 'event')::uuid;
  if v_event is null then
    v_event := life.item_event((f ->> 'item')::uuid, life.item_statement((f ->> 'item')::uuid), p_receipt);
  elsif v_action = 'create' and f ->> 'item' is not null and exists (select 1 from life.item x where x.obligation_id = (f ->> 'item')::uuid and x.event_id is null) then
    v_event := life.item_event((f ->> 'item')::uuid, life.item_statement((f ->> 'item')::uuid), p_receipt);
  end if;
  select * into t from life.external_target x where x.external_target_id = (f ->> 'target')::uuid for update;
  v_side := life.aidar_side(v_event, v_purpose);
  v_item := life.side_item(v_event, v_purpose);

  -- The value before the change, from what stood before this approval.
  v_base := coalesce(t.base_value, '{}');
  v_wrote := coalesce(t.written, '{}');
  if v_made then
    v_base := '{"made": true}';
  elsif not (v_base ? 'made' and life.provider_side(t) is null) then
    foreach v_group in array array_remove(array[case when v_set ?| '{start,first,day}' then 'time' end, case when v_set ? 'title' then 'title' end, case when v_action in ('cancel', 'complete') then 'state' end], null) loop
      v_base := v_base || jsonb_build_object(v_group, life.value_before(t, v_event, v_purpose, v_side, v_group));
      if life.same_part(v_group, life.side_part(life.provider_side(t), v_group), life.side_part(v_side, v_group)) then v_wrote := v_wrote - v_group; end if;
    end loop;
  end if;

  -- The record follows. Typed words about health go to the provider only.
  if v_action in ('create', 'change') and not v_made then
    if v_set ?| '{start,first,day}' and not life.same_time(v_side, v_set) then
      v_changes := jsonb_strip_nulls(life.time_part(v_set));
      v_wrote := v_wrote || jsonb_build_object('time', v_changes);
    end if;
    if v_set ? 'title' and not (f ->> 'marked')::boolean and not life.same_part('title', v_side -> 'title', v_set -> 'title') then
      v_changes := v_changes || jsonb_build_object('title', v_set -> 'title');
      v_wrote := v_wrote || jsonb_build_object('title', v_set -> 'title');
    end if;
    if v_changes <> '{}' and v_item is null then
      perform life.next_version(v_event, v_changes, case when v_changes ?| '{start,first}' then 'event.moved' else 'event.corrected' end, p_receipt);
      if v_changes ?| '{start,first}' then
        v_ended := array(select x.reminder_id from life.reminder x where x.event_id = v_event and x.state = 'active');
        perform life.follow_dates(v_event, life.reading_day(v_side, v_zone), life.reading_day(v_changes, v_zone), (v_side ->> 'start')::timestamptz, (v_changes ->> 'start')::timestamptz);
        v_undo := jsonb_build_object('reminders', array(select x.reminder_id from life.reminder x where x.reminder_id = any (v_ended) and x.state = 'cancelled' order by x.reminder_id));
      end if;
    elsif v_changes <> '{}' then
      v_side := life.time_as(v_changes - 'title', 'calendar');
      perform life.change_item(v_item, jsonb_strip_nulls(jsonb_build_object('title', v_changes -> 'title')) || case when v_side ? 'start' then jsonb_build_object('due_at', v_side -> 'start')
        when v_side ? 'first' then jsonb_build_object('due_on', v_side -> 'first') else '{}' end, 'corrected', null, life.item_statement(v_item), p_receipt, null);
    end if;
  elsif v_action = 'cancel' and v_side ->> 'state' <> 'cancelled' then
    v_wrote := v_wrote || '{"state": "cancelled"}';
    if v_item is null then
      perform life.next_version(v_event, '{"state": "cancelled"}', 'event.cancelled', p_receipt);
      v_undo := jsonb_build_object('reminders', array(select x.reminder_id from life.reminder x where x.event_id = v_event and x.state = 'active' order by x.reminder_id));
      update life.reminder x set state = 'cancelled' where x.event_id = v_event and x.state = 'active';
    end if;
    -- An item that ended by another way keeps its end.
    for o in select * from life.item x where (x.obligation_id = v_item or v_item is null and x.event_id = v_event) and x.state in ('open', 'waiting', 'pending_approval') order by x.obligation_id loop
      v_answer := life.end_item(o.obligation_id, 'cancelled', null, null, life.item_statement(o.obligation_id), p_receipt, null, f ->> 'scope' is distinct from 'series');
      if v_answer ->> 'outcome' <> 'cancelled' then return ops.issue('["decision"]', 'issue.other_evidence_needed'); end if;
      v_undo := v_undo || jsonb_build_object('items', coalesce(v_undo -> 'items', '[]') || to_jsonb(o.obligation_id), 'next', coalesce(v_answer #> '{next_item,id}', v_undo -> 'next'));
    end loop;
  elsif v_action = 'complete' then
    -- Rule 4: done for the item of exactly this date. An item that has ended stays as it is, and only the task changes.
    select * into o from life.item x where x.obligation_id = life.item_on(v_event, (f #>> '{occurrence,on}')::date) and x.state in ('open', 'waiting', 'pending_approval');
    v_only := not found;
    if not v_only then
      v_answer := life.end_item(o.obligation_id, 'done', null, null, life.item_statement(o.obligation_id), p_receipt, null, true);
      if v_answer ->> 'outcome' <> 'done' then return ops.issue('["decision"]', 'issue.other_evidence_needed'); end if;
      v_undo := jsonb_build_object('items', jsonb_build_array(o.obligation_id), 'next', v_answer #> '{next_item,id}');
      v_wrote := v_wrote || '{"state": "completed"}';
    end if;
  end if;

  if t.external_target_id is null then
    insert into life.external_target (tenant_id, event_id, purpose, provider, target_ref, intended_version, intended_title, base_value, written, health_subject_id, health_also)
    select e.tenant_id, e.event_id, v_purpose, k.provider, k.connection_id::text, e.row_version, case when (f ->> 'marked')::boolean then v_set ->> 'title' end, v_base, v_wrote, e.health_subject_id, e.health_also
    from life.event e join source.connection k on k.connection_id = (f ->> 'connection')::uuid where e.event_id = v_event returning * into strict t;
  else
    update life.external_target x set intended_version = (select e.row_version from life.event e where e.event_id = v_event), base_value = v_base, written = v_wrote, row_version = x.row_version + 1,
      intended_title = case when v_set ? 'title' then case when (f ->> 'marked')::boolean then v_set ->> 'title' end else x.intended_title end
    where x.external_target_id = t.external_target_id returning * into strict t;
    if v_action = 'create' and t.provider_object_ref is not null then
      -- The entry that stood there before is gone. A new one gets a reference of its own.
      update life.external_target x set provider_object_ref = null, entry_ref = null, series_ref = null, occurrence_on = null, occurrence_time = null, first_read_at = null where x.external_target_id = t.external_target_id;
    end if;
  end if;
  insert into life.effect (tenant_id, external_target_id, proposal_id, revision_no, item_no, attempt_no, attempted_action, undo, receipt_id)
  values (access.ctx_tenant(), t.external_target_id, q.proposal_id, r.revision_no, 0, 1,
    jsonb_build_object('action', v_action, 'scope', f -> 'scope', 'set', v_set, 'expect', f -> 'expect', 'notice_to_others', f -> 'notice', 'occurrence', f -> 'occurrence'), nullif(jsonb_strip_nulls(v_undo), '{}'), p_receipt);
  -- What the dates of an appointment moved without a statement of its own, and a new text for the provider
  perform life.end_stale(v_event, p_receipt);
  return jsonb_build_object('outcome', 'done', 'event', (select jsonb_build_object('id', e.event_id, 'row_version', e.row_version) from life.event e where e.event_id = v_event), 'only_task_changes', v_only);
end $$;

-- The record comes before the entry and the entry before the proposal (Ending a change, rule 7).
select ops.swap_text('life.lock_named(uuid, integer)', $q$  end loop;
end$q$, $q$  end loop;
  -- A change at a provider: the event of its record, its items with those that came after them, then its entries
  for x in with recursive named as (
      select p.event_id, r.content #>> '{record,kind}' as kind, (r.content #>> '{record,id}')::uuid as id, (r.content ->> 'occurrence_id')::uuid as occurrence from life.proposal p join life.proposal_revision r
        on r.proposal_id = p.proposal_id and r.revision_no = p_revision where p.proposal_id = p_proposal and p.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change')
    ), events as materialized (
      select e.event_id from life.event e where e.event_id in (select n.event_id from named n union select n.occurrence from named n union select n.id from named n where n.kind is distinct from 'deadline'
        union select o.event_id from named n join life.item o on o.obligation_id = n.id and n.kind = 'deadline')
    ), items (id) as (
      select o.obligation_id from life.item o where o.event_id in (select e.event_id from events e) or o.obligation_id in (select e.for_item_id from life.event e join events v on v.event_id = e.event_id)
      union select o.obligation_id from items i join life.item o on o.previous_id = i.id
    ) select 'life.event'::regclass as table_name, e.event_id as id, 0 as place from events e union all select 'life.obligation', i.id, 1 from items i
      union all select 'life.external_target', t.external_target_id, 2 from life.external_target t where t.state = 'active' and t.event_id in (select e.event_id from events e) order by 3, 2 loop
    execute format('select 1 from %s t where t.%I = $1 for update', x.table_name, ops.key_column(x.table_name)) using x.id;
  end loop;
end$q$);

select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  k         text;
$q$, $q$  k         text;
  v_version integer;
$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$ when q.kind in ('entry', 'task') then '{activate,checked_on,scope,target}' else$q$,
  $q$ when q.kind in ('entry', 'task') then '{activate,checked_on,scope,target}' when q.kind = 'appointment' and q.event_id is null then '{activate,checked_on,scope,target,concerns_health_of}' else$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  v_missing := life.proposal_missing(q, r.content);
$q$, $q$  v_missing := life.proposal_missing(q, r.content);
  if q.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') then
    if v_missing && '{record,target_values}' then return ops.issue('["target"]', 'issue.target_needed'); end if;
    if v_missing <> '{}' then return life.missing_fields('["changes", "change"]', v_missing); end if;
    -- The version of the event that the page showed
    select e.row_version into v_version from life.event e where e.event_id = (life.change_frame(q, r.content, r.title) ->> 'event')::uuid;
    if found and p ->> 'event_version' is null then return ops.issue('["event_version"]', 'issue.missing'); end if;
    if v_version <> (p ->> 'event_version')::integer then return life.stale_proposal(q, 'record_changed', jsonb_build_object('event_version', v_version)); end if;
  end if;
$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$case q.kind when 'appointment' then '["changes", "change"]' else '["changes", "entry", "fields"]' end::jsonb$q$, $q$'["changes", "entry", "fields"]'$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  elsif q.kind = 'appointment' then v_answer := life.approve_appointment(q, r, p_receipt);
$q$, $q$  elsif q.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') then v_answer := life.approve_external(q, r, p, p_receipt);
$q$);

-- What a person corrects in a change at a provider. The revision names the version of the record that it was made from.
create function life.corrected_change(q life.proposal, r life.proposal_revision, p_change jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c        jsonb := r.content;
  f        constant jsonb := life.change_frame(q, r.content, r.title);
  c_action constant text := f ->> 'action';
  c_create constant boolean := c_action = 'create' or q.kind = 'appointment';
  c_flat   constant boolean := q.kind = 'appointment' or c ? 'start';
  v_word   constant text := life.neutral_word(f ->> 'purpose');
  v_title  text := r.title;
  v_when   jsonb;
  v_start  text;
  v_end    text;
  k        text;
begin
  foreach k in array array_remove(array['occurrence', case when not (c_action in ('change', 'cancel') and f ->> 'target' is not null) then 'scope' end, case when c_action in ('create', 'complete') then 'notice_to_others' end,
      case when not c_create then 'target' end, case when c_action in ('cancel', 'complete') then 'start' end, case when c_action in ('cancel', 'complete') then 'end' end,
      case when c_action in ('cancel', 'complete') then 'zone' end, case when c_action in ('cancel', 'complete') then 'text' end], null) loop
    if p_change ? k then return ops.issue(jsonb_build_array('changes', 'change', k), 'issue.not_allowed'); end if;
  end loop;
  if p_change ->> 'target' is not null and not exists (select 1 from source.connection x where x.connection_id::text = p_change ->> 'target'
      and x.kind = case f ->> 'purpose' when 'task' then 'tasks' else 'calendar' end and source.write_target(x.connection_id)) then
    return ops.issue('["changes", "change", "target"]', 'issue.target_not_allowed');
  end if;

  if p_change ?| '{start,end,zone}' then
    if jsonb_typeof(coalesce(c -> 'starting_on', c -> 'starts_at')) = 'object' then c := c - '{starting_on,starts_at}'::text[] || jsonb_build_object('after', jsonb_strip_nulls(life.shown_times(f -> 'time', false))); end if;
    v_when := case when c_flat then c when jsonb_typeof(c -> 'after') = 'object' then c -> 'after' else '{}' end;
    v_start := coalesce(p_change ->> 'start', v_when ->> 'start', life.shown_times(f -> 'now', false) ->> 'start');
    v_end := case when p_change ? 'end' then p_change ->> 'end' else v_when ->> 'end' end;
    -- An end that the person did not name leaves with the kind of the start: a day has no end at a time.
    if not p_change ? 'end' and (v_end like '%T%') <> (v_start like '%T%') then v_end := null; end if;
    if v_end is not null and (v_start is null or (v_end like '%T%') <> (v_start like '%T%') or case when v_end like '%T%' then v_end::timestamptz <= v_start::timestamptz else v_end::date < v_start::date end) then
      return ops.issue('["changes", "change", "end"]', 'issue.out_of_range');
    end if;
    v_when := jsonb_build_object('start', v_start, 'end', v_end) || case when p_change ? 'zone' then jsonb_build_object('zone', p_change -> 'zone', 'zone_assumed', false)
      when v_when ? 'zone' then jsonb_build_object('zone', v_when -> 'zone', 'zone_assumed', coalesce(v_when -> 'zone_assumed', 'false')) else '{}' end;
    c := c || case when c_flat then v_when else jsonb_build_object('after', v_when) end;
  end if;
  if p_change ? 'text' then
    if q.kind = 'appointment' and (q.health_subject_id is null or c ->> 'target' is null and p_change ->> 'target' is null) then v_title := p_change ->> 'text'; else c := c || jsonb_build_object('text', p_change -> 'text'); end if;
  elsif c ->> 'text' is not null and q.health_subject_id is not null and r.made_under <> ops.marker_key(q.health_subject_id, q.health_also) then
    c := c || jsonb_build_object('text', v_word);                     -- never a text from before the marking
  end if;
  c := c || (select coalesce(jsonb_object_agg(x.key, x.value), '{}') from jsonb_each(p_change) x where x.key in ('target', 'scope', 'notice_to_others'));
  if f ->> 'event' is not null or f ->> 'item' is not null then
    c := c - 'occurrence_id' || jsonb_build_object('record', case when f ->> 'item' is not null then (select jsonb_build_object('kind', 'deadline', 'id', o.obligation_id, 'version', o.row_version) from life.item o where o.obligation_id = (f ->> 'item')::uuid)
      else (select jsonb_build_object('kind', 'event', 'id', e.event_id, 'version', e.row_version) from life.event e where e.event_id = (f ->> 'event')::uuid) end);
  end if;
  return jsonb_build_object('outcome', 'done', 'title', v_title, 'content', c);
end $$;

select ops.swap_text('life.correct_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  if q.kind in ('calendar_move', 'calendar_change', 'task_move', 'task_change') then return ops.issue('["decision"]', 'issue.target_not_allowed'); end if;
$q$, '');
select ops.swap_text('life.correct_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$life.corrected_appointment(r, v_changes -> 'change')$q$, $q$life.corrected_change(q, r, v_changes -> 'change')$q$);
select ops.swap_text('life.correct_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  v_no := life.add_revision(q.proposal_id, r.title, r.content, null);
$q$, $q$  if q.kind = 'appointment' then update life.proposal x set changes_provider = r.content ->> 'target' is not null where x.proposal_id = q.proposal_id and x.changes_provider <> (r.content ->> 'target' is not null); end if;
  v_no := life.add_revision(q.proposal_id, r.title, r.content, null);
$q$);
drop function life.corrected_appointment(life.proposal_revision, jsonb);

-- A retry carries exactly what the attempt before it carried, and only while that stands in Aidar.
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$select c.item_no, c.effect_id, c.ended_at, c.state, c.outcome, life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries') as old,$q$,
  $q$select c.item_no, c.effect_id, c.ended_at, c.state, c.outcome, case when c.writeback_kind is null and c.external_target_id is not null then not life.change_holds(c.attempted_action, c.external_target_id)
      else life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries') end as old,$q$);
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$attempt_no, writeback_kind, before_state, attempted_action, receipt_id)$q$, $q$attempt_no, writeback_kind, before_state, attempted_action, undo, receipt_id)$q$);
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$f.before_state, f.attempted_action, p_receipt$q$, $q$f.before_state, f.attempted_action, f.undo, p_receipt$q$);
select ops.swap_text('api.decide_proposal(jsonb)', $q$'only_task_changes', false$q$, $q$'only_task_changes', coalesce(v_answer -> 'only_task_changes', 'false')$q$);

------------------------------------------------------------------------------------------------------------------------
-- What a proposal about a record names (Entries that start in an AI client, rule 6)
------------------------------------------------------------------------------------------------------------------------

-- An ID is the same one in capital letters. Else the check of the people would not find the record that the approval writes.
select ops.swap_text('life.find_record(text, text)', $q$::text = $2 and$q$, $q$::text = lower($2) and$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$x.rule_id::text = r.content #>> '{rule,id}'$q$, $q$x.rule_id::text = lower(r.content #>> '{rule,id}')$q$);
select ops.swap_text('life.proposal_block(life.proposal, life.proposal_revision)', $q$x.rule_id::text = r.content #>> '{rule,id}'$q$, $q$x.rule_id::text = lower(r.content #>> '{rule,id}')$q$);
select ops.swap_text('life.proposal_fields(life.proposal, jsonb)', $q$r.rule_id::text = c #>> '{rule,id}'$q$, $q$r.rule_id::text = lower(c #>> '{rule,id}')$q$);
select ops.swap_text('api.get_proposal(jsonb)', $q$o.obligation_id::text = r.content #>> '{record,id}'$q$, $q$o.obligation_id::text = lower(r.content #>> '{record,id}')$q$);
-- Only the person answers the question about what stays open, never the proposal.
select ops.swap_text('life.approve_change(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$v_action, v_fields || jsonb_strip_nulls$q$, $q$v_action, v_fields - 'open_items_seen' || jsonb_strip_nulls$q$);

------------------------------------------------------------------------------------------------------------------------
-- The operator gets a text only under the marker that the record has now (Carrying out an approved change, rule 5)
------------------------------------------------------------------------------------------------------------------------

grant select (tenant_id, proposal_id, revision_no, made_under) on life.proposal_revision to aidar_ctx;
create policy ctx_named on life.proposal_revision for select to aidar_ctx using (tenant_id = access.ctx_tenant());
grant create on schema access to aidar_ctx;
grant execute on function ops.swap_text(regprocedure, text, text) to aidar_ctx;
set local role aidar_ctx;
select ops.swap_text('access.pending_changes(text)', $q$    where array_remove(array[t.health_subject_id$q$, $q$    where (w.check_no is not null or exists (select 1 from life.proposal_revision r where r.tenant_id = e.tenant_id and r.proposal_id = e.proposal_id and r.revision_no = e.revision_no
        and r.made_under = ops.marker_key(p.health_subject_id, p.health_also)))
      and array_remove(array[t.health_subject_id$q$);
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

do $$
declare f text;
begin
  foreach f in array '{utc_text,neutral_word,time_part,side_part,same_time,same_part,time_as,item_side,side_item,version_side,aidar_side,provider_side,item_on,change_holds,entry_comes,change_frame,shown_times,write_choices,similar_events,said_since,value_before,end_stale,next_version,approve_external,corrected_change}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_app';
  end loop;
end $$;
drop function ops.swap_text(regprocedure, text, text);
