-- PA-02 part D: Aidar and a provider hold two values (Data Design 09, A calendar or task change, rule 6).
-- The comparison is made at each opening from the present values and the last reading. It is no stored state, so no order of decisions and
-- reports can lose it. A person settles it, and nothing of the event changes by itself.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text constant text := pg_get_functiondef(p_function);
begin
  if p_was = p_now or array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception 'the text must occur once in %', p_function using errcode = '22023'; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What was read last
------------------------------------------------------------------------------------------------------------------------

-- The last reading with everything that it showed. A report and a check write only the values of their own change into the target, and the
-- next list takes the rest, so what the operator read since then lies over it. Null while nothing was read.
create function life.seen(t life.external_target) returns jsonb language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v jsonb;
  r record;
begin
  if t.last_read_at is not null then v := coalesce(t.last_reading, '{}') || jsonb_build_object('at', t.last_read_at); end if;
  for r in select x.reading, x.at from (
      select f.provider_readback as reading, f.read_at as at, f.attempted_action ->> 'scope' as scope from life.effect f where f.external_target_id = t.external_target_id and f.read_at is not null
      -- A check of a change that ended names no time of its own reading.
      union all select k.readback, k.checked_at, f.attempted_action ->> 'scope' from life.effect f join life.effect_check k on k.effect_id = f.effect_id
        where f.external_target_id = t.external_target_id and f.ended_at is not null and k.outcome = 'different' and k.checked_at is not null) x
    where x.at >= coalesce(t.last_read_at, '-infinity') and jsonb_typeof(x.reading -> 'present') = 'boolean'
      -- What belongs to another entry, or to the whole series, says nothing about this one.
      and not (x.reading -> 'present' = 'true' and (t.provider_object_ref is null or t.series_ref is not null and x.scope = 'series'))
    order by x.at loop
    v := coalesce(v, '{}') - '{completed_at,now,now_at,unknown,ended}'::text[] || r.reading || jsonb_build_object('at', r.at);
  end loop;
  return v;
end $$;

-- A reading that shows another value than the one before it is later than what a person or a source said (The value before the change).
create function life.follow_reading() returns trigger language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_was constant jsonb := life.provider_side(old);
  c_now constant jsonb := life.provider_side(new);
  g     text;
begin
  for g in select k from jsonb_object_keys(new.base_value) k where k in ('time', 'title', 'state') loop
    if life.side_part(c_now, g) is not null and not life.same_part(g, life.side_part(c_now, g), life.side_part(c_was, g)) then
      new.base_value := new.base_value || jsonb_build_object(g, jsonb_build_object('value', life.side_part(c_now, g), 'at', new.last_read_at, 'origin', 'reading', 'by', 'provider'));
    end if;
  end loop;
  return new;
end $$;
create trigger follow_reading before update of last_reading on life.external_target for each row
  when (new.base_value <> '{}' and new.last_reading is distinct from old.last_reading and new.last_reading -> 'present' = 'true' and new.last_reading -> 'unknown' is distinct from 'true') execute function life.follow_reading();

------------------------------------------------------------------------------------------------------------------------
-- The comparison
------------------------------------------------------------------------------------------------------------------------

-- An approved change that is under way carries exactly this value.
create function life.is_carried(p_target uuid, p_group text, p_value jsonb) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.approved_change c where c.proposal_id in (select f.proposal_id from life.effect f where f.external_target_id = p_target) and c.external_target_id = p_target
    and c.ended_at is null and c.state in ('prepared', 'hold', 'uncertain')
    and case p_group when 'state' then c.attempted_action ->> 'action' = case p_value #>> '{}' when 'cancelled' then 'cancel' when 'completed' then 'complete' else 'create' end
      when 'time' then c.attempted_action -> 'set' ?| '{start,first,day}' and life.same_part('time', life.time_part(c.attempted_action -> 'set'), p_value)
      else c.attempted_action -> 'set' ? 'title' and life.same_part('title', c.attempted_action #> '{set,title}', p_value) end)
$$;

-- What differs at one target, or null. a and o are the values of Aidar and the other ones, for time, title and state. A start with its
-- end and its zone is one value. covers names the values that an answer settles, kept those that were answered before.
create function life.compare(t life.external_target) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_seen   constant jsonb := life.seen(t);
  e        life.event;
  i        life.item;
  v_side   jsonb;
  v_read   jsonb;
  v_ended  boolean;
  v_basis  text := 'read';
  v_at     timestamptz := (c_seen ->> 'at')::timestamptz;
  v_all    text[] := '{}';
  v_asked  text[];
  v_open   text[] := '{}';
  v_way    text[] := '{}';
  v_kept   text[] := '{}';
  v_a      jsonb := '{}';
  v_o      jsonb := '{}';
  v_base   jsonb := '{}';
  v_state  text;
  v_does   text;
  v_lost   boolean;
  v_send   boolean;
  g        text;
begin
  if t.state <> 'active' then return null; end if;
  select * into e from life.event x where x.event_id = t.event_id;
  if not found then return null; end if;
  select * into i from life.item x where x.obligation_id = life.side_item(t.event_id, t.purpose);
  -- An entry in a calendar for something that is done asks nothing any more.
  if t.purpose = 'calendar' and i.state = 'done' then return null; end if;
  v_side := life.aidar_side(t.event_id, t.purpose);
  if t.intended_title is not null then v_side := v_side || jsonb_build_object('title', t.intended_title); end if;
  v_ended := v_side ->> 'state' <> 'stands';
  t.last_reading := c_seen;
  v_read := life.provider_side(t);

  if c_seen -> 'unknown' = 'true' or v_read is not null and t.purpose = 'task' and t.occurrence_on is not null and (v_read ->> 'day')::date is distinct from t.occurrence_on then
    -- The provider has moved on, and nobody knows what became of this occurrence.
    if v_ended then return null; end if;
    v_all := '{state}';
    v_o := '{"state": "unknown"}';
  elsif v_read is not null then
    if v_read ->> 'state' = 'cancelled' then
      if v_ended then return null; end if;
      v_all := '{state}';
    else
      if v_ended then v_all := '{state}'; end if;
      if not life.same_part('time', life.side_part(v_side, 'time'), life.side_part(v_read, 'time')) then v_all := v_all || 'time'::text; end if;
      if v_read ? 'title' and not life.same_part('title', v_side -> 'title', v_read -> 'title') then v_all := v_all || 'title'::text; end if;
    end if;
    select coalesce(jsonb_object_agg(x, life.side_part(v_read, x)), '{}') into v_o from unnest(v_all) x;
  elsif v_ended then
    return null;                                                           -- an entry that is not there fits an event that is cancelled
  elsif c_seen ->> 'completed_at' is not null then
    v_all := '{state}';
    v_o := '{"state": "completed"}';
  elsif exists (select 1 from life.effect f where f.external_target_id = t.external_target_id and f.state = 'verified' and f.attempted_action ->> 'action' = 'cancel' and f.read_at >= t.last_read_at) then
    v_all := '{state}';
    v_o := '{"state": "cancelled"}';
  elsif t.base_value ? 'made' then
    v_basis := 'before_change';
    v_at := t.recorded_at;
    v_all := array_remove(array[case when v_side ? 'title' then 'title' end, case when life.side_part(v_side, 'time') is not null then 'time' end], null);
  else
    foreach g in array '{title,time}'::text[] loop
      if jsonb_typeof(t.base_value -> g) = 'object' and coalesce(jsonb_typeof(t.written -> g), 'null') <> 'null' then
        if life.same_part(g, t.written -> g, life.side_part(v_side, g)) and not life.same_part(g, nullif(t.base_value #> array[g, 'value'], 'null'), life.side_part(v_side, g)) then
          v_all := v_all || g;
          v_o := v_o || jsonb_build_object(g, t.base_value #> array[g, 'value']);
          v_base := v_base || jsonb_build_object(g, t.base_value -> g);
        end if;
      end if;
    end loop;
    if v_all <> '{}' then
      v_basis := 'before_change';
      select max((x.value ->> 'at')::timestamptz) into v_at from jsonb_each(v_base) x;
    elsif c_seen is null then
      return null;
    else
      v_all := '{state}';                                                  -- it stands here, and there is no entry
    end if;
  end if;
  if v_all = '{}' then return null; end if;
  select jsonb_object_agg(x, life.side_part(v_side, x)) into v_a from unnest(v_all) x;

  -- Whether it stands decides about the rest.
  v_asked := case when 'state' = any (v_all) then '{state}' else v_all end;
  foreach g in array v_asked loop
    if life.is_carried(t.external_target_id, g, v_a -> g) then
      v_way := v_way || g;
    elsif t.answer -> 'aidar' ? g and life.same_part(g, nullif(t.answer #> array['aidar', g], 'null'), nullif(v_a -> g, 'null')) and life.same_part(g, nullif(t.answer #> array['other', g], 'null'), nullif(v_o -> g, 'null')) then
      v_kept := v_kept || g;
    else
      v_open := v_open || g;
    end if;
  end loop;
  v_state := case when v_open <> '{}' then 'open' when v_way <> '{}' then 'on_the_way' else 'answered' end;
  if v_state = 'open' and v_asked <> '{state}' then v_all := v_open; end if;
  if v_state <> 'open' then v_kept := '{}'; end if;
  select jsonb_object_agg(x, v_a -> x), coalesce(jsonb_object_agg(x, v_o -> x) filter (where v_o ? x), '{}') into v_a, v_o from unnest(v_all) x;

  v_lost := case when i.obligation_id is not null then life.item_withheld(i.obligation_id) else life.event_withheld(t.event_id) end;
  v_does := case when v_o ->> 'state' = 'unknown' then null
    when v_o ->> 'state' = 'cancelled' then 'cancels'
    when v_o ->> 'state' = 'completed' then case when life.item_needs(i.kind, i.state) is null then 'completes' end
    when v_ended then case when i.obligation_id is null or i.state in ('done', 'cancelled') and not exists (select 1 from life.item x where x.event_id = i.event_id and x.state in ('open', 'waiting', 'pending_approval')) then 'reopens' end
    when v_basis = 'before_change' and t.base_value ? 'made' then 'withdraws'
    when v_all <> '{state}' then 'takes' end;
  v_send := coalesce(source.write_target(t.target_ref::uuid), false) and case when v_o ->> 'state' in ('unknown', 'completed') then false
    when v_ended then v_read is not null
    when v_read is null then not v_lost and v_side ? 'title' and (t.purpose = 'task' or life.side_part(v_side, 'time') is not null)
    when v_o ->> 'state' = 'cancelled' then false
    else not ('title' = any (v_all) and v_lost) and ('time' <> all (v_all) or life.side_part(v_side, 'time') is not null) end;
  return jsonb_build_object('target', t.external_target_id, 'event', t.event_id, 'item', i.obligation_id, 'purpose', t.purpose,
    'version', e.row_version + coalesce((select x.row_version from life.item x where x.obligation_id = life.item_of(t.event_id)), 0),
    'basis', v_basis, 'at', v_at, 'no_entry', v_read is null and v_o ->> 'state' is distinct from 'unknown', 'state', v_state, 'answered_at', case when v_state = 'answered' then t.answer -> 'at' end,
    'covers', v_all, 'kept', v_kept, 'a', v_a, 'o', v_o, 'base', v_base, 'completed_at', c_seen -> 'completed_at', 'repeats', coalesce(c_seen -> 'repeats', 'false'), 'lost', v_lost, 'does', v_does,
    'answers', case when v_state = 'on_the_way' then '[]' else to_jsonb(array_remove(array[case when v_does is not null then 'provider' end, 'aidar', case when v_send then 'send' end], null)) end);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The page
------------------------------------------------------------------------------------------------------------------------

create function life.shown_part(p_part jsonb, p_end boolean) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_end then case when x.part ->> 'end' is not null then jsonb_build_object('at', life.utc_text((x.part ->> 'end')::timestamptz)) when x.part ->> 'last' is not null then jsonb_build_object('on', x.part -> 'last') end
    when x.part ->> 'start' is not null then jsonb_build_object('at', life.utc_text((x.part ->> 'start')::timestamptz)) when x.part ->> 'first' is not null then jsonb_build_object('on', x.part -> 'first') end
  from (select life.time_as(p_part, 'calendar') as part) x
$$;
create function life.state_word(p_state jsonb, p_purpose text) returns text language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_state #>> '{}' when 'stands' then case p_purpose when 'task' then 'open' else 'stands' end when 'completed' then 'done' else p_state #>> '{}' end
$$;
create function life.part_start(p_part jsonb) returns timestamptz language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((x.part ->> 'start')::timestamptz, (x.part ->> 'first')::date::timestamp at time zone access.ctx_zone()) from (select life.time_as(p_part, 'calendar') as part) x
$$;

-- One difference as the page shows it
create function life.show_difference(t life.external_target, d jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_lost   constant jsonb := case when (d ->> 'lost')::boolean then '{"word": "withheld"}' end;
  k        source.connection;
  v_fields jsonb := '[]';
  v_mine   jsonb;
  v_their  jsonb;
  v_a      jsonb;
  v_o      jsonb;
  g        text;
begin
  select * into k from source.connection c where c.connection_id::text = t.target_ref;
  foreach g in array '{state,title,time}'::text[] loop
    continue when not d -> 'covers' ? g;
    v_a := nullif(d #> array['a', g], 'null');
    v_o := nullif(d #> array['o', g], 'null');
    v_mine := case when g = 'title' and t.intended_title is not null then jsonb_build_object('by', 'user', 'at', (select max(f.recorded_at) from life.effect f where f.external_target_id = t.external_target_id and f.attempted_action #>> '{set,title}' = t.intended_title))
      else coalesce((select jsonb_build_object('by', s -> 'by', 'at', s -> 'at') from life.said_since(t.event_id, t.purpose, g, v_a) s), '{"by": null, "at": null}') end;
    v_their := case when v_o is null then '{"by": null, "at": null}' when d ->> 'basis' = 'read' then jsonb_build_object('by', 'provider', 'at', d -> 'at')
      else jsonb_build_object('by', d #> array['base', g, 'by'], 'at', d #> array['base', g, 'at']) end;
    if g = 'state' then
      v_fields := v_fields || jsonb_build_object('field', 'state', 'aidar', v_mine || jsonb_build_object('value', jsonb_build_object('word', life.state_word(v_a, t.purpose))),
        'other', v_their || jsonb_build_object('value', case when v_o is not null then jsonb_build_object('word', life.state_word(v_o, t.purpose)) end), 'reminder_uses', null);
    elsif g = 'title' then
      v_fields := v_fields || jsonb_build_object('field', 'what', 'aidar', v_mine || jsonb_build_object('value', coalesce(c_lost, jsonb_build_object('text', v_a))),
        'other', v_their || jsonb_build_object('value', case when v_o is not null then coalesce(c_lost, jsonb_build_object('text', v_o)) end), 'reminder_uses', null);
    else
      v_fields := v_fields || jsonb_build_object('field', case t.purpose when 'task' then 'due' else 'when' end, 'aidar', v_mine || jsonb_build_object('value', life.shown_part(v_a, false)),
        'other', v_their || jsonb_build_object('value', life.shown_part(v_o, false)), 'reminder_uses', case when d ->> 'state' = 'open' and life.part_start(v_o) < coalesce(life.part_start(v_a), 'infinity') then 'other' else 'aidar' end);
      if life.shown_part(v_a, true) is distinct from life.shown_part(v_o, true) and (v_a ? 'end' or v_o ? 'end' or v_a ->> 'last' <> v_a ->> 'first' or v_o ->> 'last' <> v_o ->> 'first') then
        v_fields := v_fields || jsonb_build_object('field', 'ends', 'aidar', v_mine || jsonb_build_object('value', life.shown_part(v_a, true)), 'other', v_their || jsonb_build_object('value', life.shown_part(v_o, true)), 'reminder_uses', null);
      end if;
      if v_a ->> 'zone' <> v_o ->> 'zone' then
        v_fields := v_fields || jsonb_build_object('field', 'zone', 'aidar', v_mine || jsonb_build_object('value', jsonb_build_object('text', v_a -> 'zone')), 'other', v_their || jsonb_build_object('value', jsonb_build_object('text', v_o -> 'zone')), 'reminder_uses', null);
      end if;
    end if;
  end loop;
  return jsonb_build_object('target', t.external_target_id, 'version', d -> 'version', 'source', k.connection_id, 'source_alias', k.account_alias,
    'provider', case when k.provider like 'todoist%' then 'todoist' when k.provider like 'g%' then 'google' else 'microsoft' end, 'basis', d -> 'basis',
    'read_at', case when d ->> 'basis' = 'read' then d -> 'at' end, 'base_at', case when d ->> 'basis' <> 'read' then d -> 'at' end, 'no_entry', d -> 'no_entry', 'state', d -> 'state',
    'answered_on', ((d ->> 'answered_at')::timestamptz at time zone access.ctx_zone())::date, 'provider_does', case when d ->> 'state' <> 'on_the_way' then d -> 'does' end, 'fields', v_fields, 'answers', d -> 'answers');
end $$;

create index event_for_item on life.event (tenant_id, for_item_id) where for_item_id is not null;
-- The events whose differences the page of an event or of an open item shows. An approval can have made an event of its own for an item.
create function life.page_events(p_id uuid) returns setof uuid language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with item as (select o.obligation_id, o.event_id from life.item o where o.obligation_id in (p_id, (select e.for_item_id from life.event e where e.event_id = p_id)) or o.event_id = p_id)
  select e.event_id from life.event e where e.event_id = p_id
  union select i.event_id from item i where i.event_id is not null
  union select e.event_id from life.event e join item i on e.for_item_id = i.obligation_id
$$;
create function life.differences(p_id uuid) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(life.show_difference(t, x.d) order by t.purpose, t.recorded_at, t.external_target_id), '[]')
  from life.external_target t cross join lateral (select life.compare(t) as d offset 0) x where t.event_id in (select life.page_events(p_id)) and t.state = 'active' and x.d is not null
$$;

------------------------------------------------------------------------------------------------------------------------
-- The answer
------------------------------------------------------------------------------------------------------------------------

-- The event, its items with those that came after them, its entries, then the proposals about them: the order of every decision
create function life.lock_event(p_event uuid) returns boolean
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  perform 1 from life.event e where e.event_id = p_event for update;
  if not found then return false; end if;
  perform 1 from life.obligation o where o.obligation_id in (with recursive items (id) as (
      select x.obligation_id from life.item x where x.event_id = p_event or x.obligation_id = (select e.for_item_id from life.event e where e.event_id = p_event)
      union select x.obligation_id from items i join life.item x on x.previous_id = i.id) select id from items) order by o.obligation_id for update;
  perform 1 from life.external_target t where t.event_id = p_event and t.state = 'active' order by t.external_target_id for update;
  perform 1 from life.proposal q where q.proposal_id in (select f.proposal_id from life.effect f join life.external_target t on t.external_target_id = f.external_target_id where t.event_id = p_event) order by q.proposal_id for update;
  return true;
end $$;

-- An answer closes a failed change that carries one of its fields, and clears the mark of every change of this event that was verified.
create function life.close_answered(t life.external_target, p_groups jsonb, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c    record;
  v_no integer;
begin
  for c in select x.proposal_id, x.revision_no, x.effect_id from life.approved_change x where x.external_target_id = t.external_target_id and x.writeback_kind is null and x.ended_at is null and x.state = 'failed'
      and (x.attempted_action ->> 'action' = 'create' or p_groups ? 'state' and x.attempted_action ->> 'action' in ('cancel', 'complete') or p_groups ? 'title' and x.attempted_action -> 'set' ? 'title'
        or p_groups ? 'time' and x.attempted_action -> 'set' ?| '{start,first,day}') order by x.proposal_id loop
    v_no := life.note_decision(c.proposal_id, c.revision_no, 'close', null, null, p_receipt);
    perform life.end_changes(array[c.effect_id], 'closed', v_no, p_receipt);
    perform life.move_proposal(c.proposal_id, life.state_of_changes(c.proposal_id), null, 'proposal.closed');
  end loop;
  update life.effect f set late_open = false where f.late_open and f.state = 'verified' and f.external_target_id in (select x.external_target_id from life.external_target x where x.event_id = t.event_id);
end $$;

-- send: a proposal with the values of Aidar, which a person approves like every other. The same one is not written twice.
create function life.send_ours(t life.external_target, d jsonb, p_receipt uuid) returns uuid
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_kind    constant text := case t.purpose when 'task' then 'task_change' else 'calendar_change' end;
  c_persons constant uuid[] := (select ops.marker_key(e.health_subject_id, e.health_also) from life.event e where e.event_id = t.event_id);
  c_action  constant text := case when (d ->> 'no_entry')::boolean then 'create' when d #>> '{a,state}' = 'cancelled' then 'cancel' when d #>> '{a,state}' = 'completed' then 'complete' else 'change' end;
  -- Words about health go to a provider only when a person typed them for it.
  c_text    constant text := case when t.intended_title is not null then t.intended_title when c_persons <> '{}' then life.neutral_word(t.purpose) else life.aidar_side(t.event_id, t.purpose) ->> 'title' end;
  v_time    jsonb := life.time_as(nullif(d #> '{a,time}', 'null'), 'calendar');
  v_content jsonb;
  v_id      uuid;
begin
  v_content := jsonb_strip_nulls(jsonb_build_object('action', c_action, 'target', t.target_ref,
    'record', coalesce((select jsonb_build_object('kind', 'deadline', 'id', o.obligation_id, 'version', o.row_version) from life.item o where o.obligation_id = (d ->> 'item')::uuid and o.event_id = t.event_id),
      (select jsonb_build_object('kind', 'event', 'id', e.event_id, 'version', e.row_version) from life.event e where e.event_id = t.event_id)),
    'scope', case when c_action <> 'create' and (t.series_ref is not null or (d ->> 'repeats')::boolean) then 'one' end,
    'after', case when c_action = 'change' and d -> 'covers' ? 'time' then jsonb_build_object('start', coalesce(v_time -> 'start', v_time -> 'first'), 'end', coalesce(v_time -> 'end', v_time -> 'last'), 'zone', v_time -> 'zone') end,
    'text', case when c_action = 'create' and (t.intended_title is not null or c_persons <> '{}') or c_action = 'change' and d -> 'covers' ? 'title' then c_text end));
  select q.proposal_id into v_id from life.proposal q join life.proposal_revision r on r.proposal_id = q.proposal_id and r.revision_no = q.current_revision_no
  where q.state = 'proposed' and q.kind = c_kind and coalesce(q.expires_at > ops.clock_now(), true) and r.content = v_content order by q.first_proposed_at limit 1;
  return coalesce(v_id, (life.say_proposal(c_kind, null, c_text, v_content, c_persons, null, p_receipt)).proposal_id);
end $$;

-- The other value becomes the one of Aidar, with the person as actor. Returns a next item that stays because somebody changed it.
create function life.take_theirs(t life.external_target, d jsonb, p_receipt uuid) returns uuid
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_does    constant text := d ->> 'does';
  c_item    constant uuid := (d ->> 'item')::uuid;
  c_zone    constant text := access.ctx_zone();
  c_refused constant text := ops.issue('["answer"]', 'issue.other_evidence_needed')::text;
  v_was     jsonb := life.aidar_side(t.event_id, t.purpose);
  v_time    jsonb := nullif(d #> '{o,time}', 'null');
  v_title   text := case when t.intended_title is null then d #>> '{o,title}' end;
  v_changes jsonb;
  e         life.event;
  o         record;
  u         record;
  v_answer  jsonb;
  v_kept    uuid;
  v_said    uuid;
begin
  select * into strict e from life.event x where x.event_id = t.event_id;
  if c_does = 'withdraws' then
    for o in select x.obligation_id from life.item x where x.event_id = t.event_id and x.state in ('open', 'waiting', 'pending_approval') order by x.obligation_id loop
      perform life.withdraw_item(o.obligation_id, 'not_at_provider', life.item_statement(o.obligation_id), p_receipt, null);
    end loop;
    perform life.withdraw_event('event', t.event_id, 'not_at_provider', life.state_it(t.event_id, ops.marker_key(e.health_subject_id, e.health_also)), p_receipt, null);
    return null;
  elsif c_does = 'cancels' then
    if c_item is null then
      perform life.next_version(t.event_id, '{"state": "cancelled"}', 'event.taken_from_provider', p_receipt);
      update life.reminder x set state = 'cancelled' where x.event_id = t.event_id and x.state = 'active';
    end if;
    for o in select x.obligation_id from life.item x where (x.obligation_id = c_item or c_item is null and x.event_id = t.event_id) and x.state in ('open', 'waiting', 'pending_approval') order by x.obligation_id loop
      v_answer := life.end_item(o.obligation_id, 'cancelled', null, null, life.item_statement(o.obligation_id), p_receipt, null, true);
      if v_answer ->> 'outcome' <> 'cancelled' then raise exception 'the item needs another evidence' using errcode = 'AD409', detail = c_refused; end if;
    end loop;
    return null;
  elsif c_does = 'completes' then
    v_answer := life.end_item(c_item, 'done', least(((d ->> 'completed_at')::timestamptz at time zone c_zone)::date, life.today()), null, life.item_statement(c_item), p_receipt, null, false);
    if v_answer ->> 'outcome' <> 'done' then raise exception 'the item needs another evidence' using errcode = 'AD409', detail = c_refused; end if;
    return null;
  end if;

  v_changes := jsonb_strip_nulls(coalesce(v_time, '{}') || jsonb_build_object('title', v_title));
  if c_does = 'reopens' and e.state in ('cancelled', 'withdrawn') then
    perform life.next_version(t.event_id, '{"state": "confirmed"}' || case when c_item is null then v_changes else '{}' end, 'event.taken_from_provider', p_receipt);
  elsif c_item is null and v_changes <> '{}' then
    perform life.next_version(t.event_id, v_changes, 'event.taken_from_provider', p_receipt);
  end if;
  if c_does = 'reopens' then
    -- Those that the approval had ended stand again, unless something else happened to them since then.
    select f.undo, f.receipt_id into u from life.effect f where f.external_target_id = t.external_target_id and f.undo ? 'items' order by f.recorded_at desc, f.effect_id limit 1;
    for o in select x.obligation_id from life.item x where x.state in ('done', 'cancelled') and (x.obligation_id = c_item or u.undo -> 'items' ? x.obligation_id::text
        and u.receipt_id = (select r.receipt_id from life.record_version r where r.record_kind = 'deadline' and r.record_id = x.obligation_id order by r.version_no desc limit 1)) order by x.obligation_id = c_item desc, x.obligation_id loop
      v_said := life.item_statement(o.obligation_id);
      if life.reopen_item(o.obligation_id, v_said, p_receipt, null) ->> 'outcome' = 'reopened' then
        v_kept := coalesce(v_kept, (life.take_back_next(o.obligation_id, v_said, p_receipt, null) ->> 'id')::uuid);
      end if;
    end loop;
  end if;
  if c_item is null and v_time is not null then
    perform life.follow_dates(t.event_id, life.reading_day(v_was, c_zone), life.reading_day(v_time, c_zone), (v_was ->> 'start')::timestamptz, (v_time ->> 'start')::timestamptz);
  elsif c_item is not null and d -> 'covers' ?| '{time,title}' then
    v_time := life.time_as(v_time, 'calendar');
    perform life.change_item(c_item, jsonb_strip_nulls(jsonb_build_object('title', v_title)) || case when not d -> 'covers' ? 'time' then '{}' when v_time ? 'start' then jsonb_build_object('due_at', v_time -> 'start')
      else jsonb_build_object('due_on', v_time -> 'first') end, 'corrected', null, life.item_statement(c_item), p_receipt, null);
  end if;
  -- A reminder of the event itself that an approval had ended for this day, also when the other day had no place for one
  v_was := life.aidar_side(t.event_id, 'calendar');
  update life.reminder x set state = 'active' where x.event_id = t.event_id and x.state = 'cancelled' and coalesce(x.for_date = life.reading_day(v_was, c_zone), true) and life.local_day(x.remind_on, x.remind_at) >= life.today()
    and exists (select 1 from life.effect f where f.external_target_id = t.external_target_id and f.undo -> 'reminders' ? x.reminder_id::text);
  return v_kept;
end $$;

-- What the answer writes. The caller holds the locks and has compared the version and the time.
create function life.settle_difference(p_target uuid, d jsonb, p_side text, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_covers   constant text[] := array(select jsonb_array_elements_text(d -> 'covers'));
  t          life.external_target;
  v_kept     uuid;
  v_proposal uuid;
  v_answer   jsonb;
begin
  select * into strict t from life.external_target x where x.external_target_id = p_target;
  if p_side = 'send' then
    v_proposal := life.send_ours(t, d, p_receipt);
  else
    if p_side = 'provider' then
      v_kept := life.take_theirs(t, d, p_receipt);
      v_answer := case when d ->> 'basis' <> 'read' and d ->> 'does' <> 'withdraws' and t.last_read_at is not null
          -- There is no entry, and that question is answered with this.
          then jsonb_build_object('side', 'provider', 'aidar', '{"state": "stands"}'::jsonb, 'other', '{"state": null}'::jsonb, 'at', ops.clock_now(), 'by', access.ctx_actor())
        when t.answer is not null then t.answer || jsonb_build_object('aidar', (t.answer -> 'aidar') - c_covers, 'other', (t.answer -> 'other') - c_covers) end;
    else
      v_answer := jsonb_build_object('side', 'aidar', 'at', ops.clock_now(), 'by', access.ctx_actor()) || (select jsonb_build_object('aidar', coalesce(jsonb_object_agg(g, t.answer #> array['aidar', g]), '{}') || (d -> 'a'),
          'other', coalesce(jsonb_object_agg(g, t.answer #> array['other', g]), '{}') || (select jsonb_object_agg(x, d #> array['o', x]) from unnest(c_covers) x)) from jsonb_array_elements_text(d -> 'kept') g);
    end if;
    update life.external_target x set answer = v_answer, written = case when p_side = 'provider' then x.written - c_covers else x.written end, row_version = x.row_version + 1,
      intended_title = case when p_side = 'provider' and x.intended_title is not null and 'title' = any (c_covers) then d #>> '{o,title}' else x.intended_title end
    where x.external_target_id = p_target;
    perform life.close_answered(t, d -> 'covers', p_receipt);
    if p_side = 'provider' then perform life.end_stale(t.event_id, p_receipt); end if;
  end if;
  return jsonb_build_object('event_id', t.event_id, 'row_version', (select e.row_version from life.event e where e.event_id = t.event_id), 'disposition', p_side, 'item', life.item_of(t.event_id), 'kept_next', v_kept, 'proposal', v_proposal);
end $$;

-- The receipt holds identifiers only. Days and words are read for the answer.
create function life.difference_answer(p_kept jsonb) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_kept || jsonb_build_object('reminder_on', life.event_reminder((p_kept ->> 'event_id')::uuid),
    'item', (select jsonb_build_object('id', o.obligation_id, 'state', case o.state when 'pending_approval' then 'open' else o.state end, 'due', life.local_day(o.due_on, o.due_at)) from life.item o where o.obligation_id::text = p_kept ->> 'item'),
    'kept_next', (select jsonb_build_object('id', o.obligation_id, 'title', (select w.title from life.item_words(o.obligation_id) w)) from life.item o where o.obligation_id::text = p_kept ->> 'kept_next'),
    'ended_changes', life.ended_by((p_kept ->> 'receipt_id')::uuid))
$$;

-- Whether the page showed this version and this time
create function life.page_knows(d jsonb, p jsonb) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((p ->> 'event_version')::integer = (d ->> 'version')::integer and (d ->> 'at')::timestamptz = (p ->> case d ->> 'basis' when 'read' then 'read_at' else 'base_at' end)::timestamptz, false)
$$;

create function api.answer_difference(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'answer_difference';
  c_side      constant text := p ->> 'answer';
  v_receipt   constant uuid := gen_random_uuid();
  v_answer    jsonb;
  t           life.external_target;
  d           jsonb;
  v_persons   uuid[];
  v_health    uuid;
begin
  perform access.require_route('rest:answerDifference');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return jsonb_set(v_answer, '{data}', life.difference_answer(v_answer -> 'data')); end if;
  select * into t from life.external_target x where x.external_target_id::text = p ->> 'target' and x.state = 'active'
    and x.event_id in (select life.page_events((p ->> 'id')::uuid));
  if not found or not exists (select 1 from life.event e where e.event_id = t.event_id) then return '{"outcome": "not_found"}'; end if;
  if not life.lock_event(t.event_id) then return ops.not_changeable(c_operation, 'event'); end if;
  select * into strict t from life.external_target x where x.external_target_id = t.external_target_id;
  d := life.compare(t);
  if d is null or not life.page_knows(d, p) then
    return ops.stale(coalesce((d ->> 'version')::integer, (select e.row_version from life.event e where e.event_id = t.event_id)), jsonb_build_object('difference', life.differences(t.event_id)));
  end if;
  if not d -> 'answers' ? c_side then return ops.issue('["answer"]', 'issue.not_allowed'); end if;
  select e.health_subject_id into v_health from life.event e where e.event_id = t.event_id;
  begin
    v_answer := life.settle_difference(t.external_target_id, d, c_side, v_receipt);
  exception when sqlstate 'AD409' then
    get stacked diagnostics v_answer = pg_exception_detail;
    return v_answer;
  end;
  perform ops.audit(c_operation, 'event', t.event_id, 'committed', c_side, v_health);
  v_answer := ops.keep_receipt(c_operation, p, v_receipt, 'committed', v_answer, v_health);
  return jsonb_set(v_answer, '{data}', life.difference_answer(v_answer -> 'data'));
end $$;

-- An answer together with the withdrawal or the closing covers what differs once the change has ended.
select ops.swap_text('life.withdraw_event(text, uuid, text, uuid, uuid, text)', $q$  perform ops.audit(p_operation, p_kind, p_id, 'committed', 'withdrawn', v_person);$q$,
  $q$  if p_operation is not null then perform ops.audit(p_operation, p_kind, p_id, 'committed', 'withdrawn', v_person); end if;$q$);
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$  v_no       integer;
begin$q$, $q$  v_no       integer;
  c_keep     constant jsonb := nullif(p -> 'keep', 'null');
  t          life.external_target;
  d          jsonb;
begin$q$);
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$  if p ->> 'keep' is not null then return ops.issue('["keep"]', 'issue.not_allowed'); end if;                        -- it comes with the calendar, in part D
$q$, $q$  if c_keep is not null then
    select x.* into t from life.external_target x where x.state = 'active' and x.external_target_id = (select c.external_target_id from life.approved_change c where c.proposal_id = q.proposal_id and c.writeback_kind is null);
    if not found or v_decision not in ('withdraw', 'close') then return ops.issue('["keep"]', 'issue.not_allowed'); end if;
    if not life.page_knows(life.compare(t), c_keep) then return life.stale_proposal(q, 'record_changed', jsonb_build_object('difference', life.differences(t.event_id))); end if;
  end if;
$q$);
select ops.swap_text('life.decide_changes(life.proposal, jsonb, uuid)', $q$ when 'close' then 'proposal.closed' end);
$q$, $q$ when 'close' then 'proposal.closed' end);
  if c_keep is not null then
    select * into strict t from life.external_target x where x.external_target_id = t.external_target_id;
    d := life.compare(t);
    if d is not null and not d -> 'answers' ? (c_keep ->> 'side') then return ops.issue('["keep", "side"]', 'issue.not_allowed'); end if;
    if d ->> 'state' = 'open' then perform life.settle_difference(t.external_target_id, d, c_keep ->> 'side', p_receipt); end if;
  end if;
$q$);
select ops.swap_text('api.decide_proposal(jsonb)', $q$'difference_open', false)$q$, $q$'difference_open', q.changes_provider and life.leaves_open(q.proposal_id))$q$);

create function life.leaves_open(p_proposal uuid) returns boolean language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.external_target t where t.external_target_id in (select f.external_target_id from life.effect f where f.proposal_id = p_proposal) and life.compare(t) ->> 'state' = 'open')
$$;

-- GET /events/{id}: only a person settles it, so only a person gets it.
select ops.swap_text('api.get_event(jsonb)', $q$  v_data jsonb;
begin$q$, $q$  v_data jsonb;
  v_two  jsonb;
begin$q$);
select ops.swap_text('api.get_event(jsonb)', $q$  v_id := coalesce((select e.for_item_id from life.event e where e.event_id = v_id), v_id);
$q$, $q$  if access.ctx_kind() = 'user' then v_two := life.differences(v_id); end if;
  v_id := coalesce((select e.for_item_id from life.event e where e.event_id = v_id), v_id);
$q$);
select ops.swap_text('api.get_event(jsonb)', $q$  if v_data is null then return '{"outcome": "not_found"}'; end if;
$q$, $q$  if v_data is null then return '{"outcome": "not_found"}'; end if;
  if v_two <> '[]' then v_data := v_data || jsonb_build_object('difference', v_two); end if;
$q$);
select ops.swap_text('access.marking_routes()', $q$'rest:correctEvent'$q$, $q$'rest:correctEvent', 'rest:answerDifference'$q$);

grant execute on function api.answer_difference(jsonb) to aidar_app;
do $$
declare f text;
begin
  foreach f in array '{seen,is_carried,compare,shown_part,state_word,part_start,show_difference,page_events,differences,lock_event,close_answered,send_ours,take_theirs,settle_difference,difference_answer,page_knows,leaves_open}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_app';
  end loop;
  foreach f in array '{time_part,side_part,same_time,same_part,provider_side,follow_reading}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_ctx';
  end loop;
end $$;
drop function ops.swap_text(regprocedure, text, text);
