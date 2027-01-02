-- PA-02, PATCH /events/{id} (Data Design 09, "Correcting and withdrawing", rules 1, 3 and 6): a person corrects an entry of the log or
-- a case, and the dates and the state of an event that a source made. As in 0077 the functions of schema life ask for no route.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- Whom an entry concerns and its service are values of the event. Only the functions below change them, and never what a document says.
grant update (subject_id, service_code) on life.event to aidar_app;

/* The day of what was said as a day or as an instant. */
create function life.said_day(p_when text) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when length(p_when) > 10 then (p_when::timestamptz at time zone access.ctx_zone())::date else p_when::date end
$$;

/* Brings an entry into another case, to another part of its case, or out of it. A link that an assistant only proposed stays a proposal. */
create function life.move_entry(p_event uuid, p_set jsonb) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  l      knowledge.case_link;
  v_case uuid;
  v_part text;
begin
  select * into l from knowledge.case_link k where k.event_id = p_event and k.decision = 'confirmed' order by k.recorded_at desc, k.case_link_id limit 1;
  v_case := case when p_set ? 'case' then (p_set ->> 'case')::uuid else l.case_id end;
  v_part := coalesce(p_set ->> 'case_part', case when not p_set ? 'case_part' then l.part end, (select case e.kind when 'decision' then 'decision' else 'timeline' end from life.event e where e.event_id = p_event));
  update knowledge.case_link k set decision = 'rejected', row_version = k.row_version + 1 where k.event_id = p_event and k.decision = 'confirmed' and k.case_id is distinct from v_case;
  if v_case is null then return; end if;
  update knowledge.case_link k set decision = 'confirmed', part = v_part, row_version = k.row_version + 1 where k.event_id = p_event and k.case_id = v_case;
  if not found then
    insert into knowledge.case_link (tenant_id, case_id, part, event_id, relation) values (access.ctx_tenant(), v_case, v_part, p_event, 'entry');
  end if;
end $$;

/* The next day on which the event or one of its open items reminds. */
create function life.event_reminder(p_event uuid) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select min(life.local_day(r.remind_on, r.remind_at)) from life.reminder r
  where r.state = 'active' and (r.event_id = p_event or r.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = p_event))
$$;

/* Those of the changes that change something. A time is the same in every zone. */
create function life.event_changes(p_event uuid, p_changes jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_object_agg(c.key, c.value), '{}')
  from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  cross join lateral (select life.event_fields(e.event_id) || jsonb_build_object('due', v.due_on, 'next_reminder', coalesce(v.next_reminder_on, life.event_reminder(e.event_id)), 'state', e.state)) n (fields)
  cross join lateral jsonb_each(p_changes) c
  where e.event_id = p_event and case when c.key = 'when' and length(c.value #>> '{}') > 10 and length(n.fields ->> 'when') > 10
    then (c.value #>> '{}')::timestamptz <> (n.fields ->> 'when')::timestamptz else nullif(c.value, 'null') is distinct from nullif(n.fields -> c.key, 'null') end
$$;

/* The fields of an entry as they would stand. Without its case there is no part. A case that does not change is left out, because it may
   be withdrawn or hidden by now. */
create function life.event_after(p_event uuid, p_set jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_set ? 'case' then case when a ->> 'case' is null and p_set ->> 'case_part' is null then a - 'case_part' else a end
    when a ->> 'case' is not null or p_set ->> 'case_part' is null then a - '{case,case_part}'::text[] else a end
  from (select jsonb_strip_nulls(life.event_fields(p_event) || p_set)) x (a)
$$;

/* Locks the event. Null, or why it cannot be corrected in this way. A path starts inside the changes, or with id. */
create function life.refuse_event_change(p_id uuid, p_expected integer, p_changes jsonb, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_entered constant boolean := life.is_entered(p_id);
  e         life.event;
  v_word    text;
  v_wrong   text;
  v_set     jsonb;
  v_due     date;
  v_after   jsonb;
  v_answer  jsonb;
begin
  select * into e from life.event x where x.event_id = p_id for update;
  if not found then
    perform 1 from life.event x where x.event_id = p_id;
    if not found then return '{"outcome": "not_found"}'; end if;
    return ops.not_changeable(p_operation, 'event');
  end if;
  v_word := case e.kind when 'case' then 'case' else 'event' end;
  if e.row_version <> p_expected then return ops.stale(e.row_version, '{}'); end if;
  if e.for_item_id is not null then return ops.issue('["id"]', 'issue.belongs_to_record'); end if;
  if e.state = 'withdrawn' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  select k into v_wrong from jsonb_object_keys(p_changes) k
  where k <> all (case when not c_entered then '{due,next_reminder,state}' when e.kind = 'case' then '{what,when,person,service,note}' else '{what,when,person,service,note,case,case_part}' end::text[]) order by k limit 1;
  if v_wrong is not null then
    return ops.issue(jsonb_build_array(v_wrong), case when c_entered then 'issue.not_allowed' else 'issue.document_linked' end);
  end if;
  v_set := life.event_changes(p_id, p_changes);
  if v_set = '{}' then return null; end if;

  if not c_entered then
    if v_set ? 'state' and e.state not in ('proposed', 'awaiting_decision') then return ops.issue('["state"]', 'issue.not_allowed'); end if;
    if v_set ? 'next_reminder' then
      if not exists (select 1 from life.obligation o where o.event_id = p_id and o.state in ('open', 'waiting', 'pending_approval')) then return ops.issue('["next_reminder"]', 'issue.not_allowed'); end if;
      select case when v_set ? 'due' then (v_set ->> 'due')::date else v.due_on end into v_due from life.event_version v where v.event_id = p_id and v.version_no = e.row_version;
      if (v_set ->> 'next_reminder')::date < life.today() or (v_set ->> 'next_reminder')::date > v_due then return ops.issue('["next_reminder"]', 'issue.out_of_range'); end if;
    end if;
    return null;
  end if;

  if life.has_document(p_id) and v_set ?| '{person,service}' then
    return ops.issue(jsonb_build_array(case when v_set ? 'person' then 'person' else 'service' end), 'issue.document_linked');
  end if;
  v_after := life.event_after(p_id, v_set);
  if e.kind = 'case' and exists (select 1 from knowledge."case" k where k.case_id = p_id and k.closed_on < life.said_day(v_after ->> 'when')) then return ops.issue('["when"]', 'issue.out_of_range'); end if;
  v_answer := life.refuse_fields(e.kind, v_after, ops.marker_key(e.health_subject_id, e.health_also), p_id);
  return case when v_answer ->> 'outcome' = 'denied' then ops.not_changeable(p_operation, v_word) else v_answer end;
end $$;

/* What may be the same as the entry with its new values. Empty when no field changes by which such entries are found. */
create function life.similar_event_after(p_id uuid, p_changes jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when life.is_entered(p_id) and life.event_changes(p_id, p_changes) ?| '{what,when,person,service}'
    then life.similar_records(e.kind, life.event_after(p_id, life.event_changes(p_id, p_changes)), ops.marker_key(e.health_subject_id, e.health_also), p_id) else '[]' end
  from life.event e where e.event_id = p_id
$$;

/* Writes the next version of an event with the fields that change. Checks it first. What may be the same is the matter of the caller. */
create function life.correct_event(p_id uuid, p_expected integer, p_changes jsonb, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_entered  constant boolean := life.is_entered(p_id);
  e          life.event;
  v          life.event_version;
  v_answer   jsonb;
  v_set      jsonb;
  v_persons  uuid[];
  v_person   uuid;
  v_evidence uuid := p_evidence;
  v_version  integer := p_expected;
  v_row      jsonb;
  o          record;
begin
  v_answer := life.refuse_event_change(p_id, p_expected, p_changes, p_operation);
  if v_answer is not null then return v_answer; end if;
  v_set := life.event_changes(p_id, p_changes);
  select * into strict e from life.event x where x.event_id = p_id;
  select * into strict v from life.event_version x where x.event_id = p_id and x.version_no = e.row_version;
  if v_set <> '{}' then
    v_persons := ops.marker_key(e.health_subject_id, e.health_also);
    if c_entered then
      -- It is marked before it names another person, service or case, and its rows with it.
      foreach v_person in array array(select x::uuid from jsonb_array_elements_text(life.entry_persons(e.kind, life.event_after(p_id, v_set), v_persons) -> 'persons') x) loop
        continue when v_person = any (v_persons);
        if ops.mark_health('life.event', p_id, v_person) ->> 'outcome' <> 'done' then raise exception 'event % was not marked', p_id using errcode = '42501'; end if;
        v_persons := ops.marker_key(null, v_persons || v_person);
      end loop;
    end if;
    v_evidence := coalesce(p_evidence, life.state_it(p_id, v_persons));
    v_version := e.row_version + 1;
    if v_set ? 'when' then
      v.starts_at := case when length(v_set ->> 'when') > 10 then v_set ->> 'when' end;
      v.source_zone := case when v.starts_at is not null then access.ctx_zone() end;
      v.fields := v.fields - '{first,last}'::text[] || case when length(v_set ->> 'when') = 10 then jsonb_build_object('first', v_set -> 'when', 'last', v_set -> 'when') else '{}' end;
    end if;
    if v_set ? 'note' then v.fields := jsonb_strip_nulls(v.fields || jsonb_build_object('note', v_set -> 'note')); end if;
    update life.event x set row_version = v_version, state = coalesce(v_set ->> 'state', x.state),
      subject_id = case when v_set ? 'person' then (v_set ->> 'person')::uuid else x.subject_id end, service_code = case when v_set ? 'service' then v_set ->> 'service' else x.service_code end
    where x.event_id = p_id;
    insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, reason, receipt_id)
    values (v.tenant_id, p_id, v_version, coalesce(v_set ->> 'what', v.title), coalesce(v_set ->> 'state', v.state), v.starts_at, v.ends_at, v.source_zone,
      case when v_set ? 'due' then (v_set ->> 'due')::date else v.due_on end, null, v.fields - 'said', 'event.corrected', access.ctx_actor(), access.ctx_kind(), p_reason, p_receipt);

    if c_entered then
      insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), p_id, v_evidence, 'support', p_receipt);
      if v_set ?| '{case,case_part}' then perform life.move_entry(p_id, v_set); end if;
      if e.kind = 'case' and v_set ? 'when' then
        update knowledge."case" k set opened_on = life.said_day(v_set ->> 'when'), row_version = k.row_version + 1 where k.case_id = p_id and k.opened_on is distinct from life.said_day(v_set ->> 'when');
        if found then
          execute format('select %s from knowledge."case" t where t.case_id = $1', ops.row_json('knowledge."case"')) into strict v_row using p_id;
          perform life.keep_version('knowledge."case"', 'case', v_row || jsonb_build_object('evidence_id', v_evidence), 'corrected', p_reason, p_receipt);
        end if;
      end if;
    else
      if v_set ? 'due' then perform life.move_reminders(null, p_id, (v_set ->> 'due')::date); end if;
      for o in select x.obligation_id as id, life.local_day(x.due_on, x.due_at) is not distinct from v.due_on as same, x.state from life.item x
          where x.event_id = p_id and x.state in ('open', 'waiting', 'pending_approval') order by same desc, x.due_on, x.obligation_id loop
        -- An open item with a date of its own, which another person or the document gave it, keeps that date.
        if o.same or not exists (select 1 from life.item x where x.event_id = p_id and x.obligation_id <> o.id and x.state in ('open', 'waiting', 'pending_approval')) then
          v_row := case when o.same and v_set ? 'due' then jsonb_build_object('due_on', v_set -> 'due') else '{}' end || case when v_set ? 'next_reminder' then jsonb_build_object('remind_on', v_set -> 'next_reminder') else '{}' end;
          if v_row <> '{}' then perform life.change_item(o.id, v_row, 'corrected', p_reason, v_evidence, p_receipt, p_operation); end if;
        end if;
        if v_set ? 'state' and o.state = (case v_set ->> 'state' when 'proposed' then 'pending_approval' else 'open' end) then
          perform life.keep_first(o.id);
          update life.obligation x set state = case when v_set ->> 'state' = 'awaiting_decision' then 'pending_approval' when x.waiting_on is not null then 'waiting' else 'open' end, row_version = x.row_version + 1
          where x.obligation_id = o.id;
          perform life.keep_item(o.id, 'corrected', p_reason, v_evidence, p_receipt);
        end if;
      end loop;
    end if;
    perform report.log_change('event', p_id, v_version, 'event.corrected', ops.clock_now(), v_persons[1]);
    perform ops.audit(p_operation, case e.kind when 'case' then 'case' else 'event' end, p_id, 'committed', 'corrected', v_persons[1]);
  end if;
  return jsonb_build_object('event_id', p_id, 'row_version', v_version, 'disposition', case when v_set = '{}' then 'unchanged' else 'revised' end,
    'due', case when v_set ? 'due' then v_set -> 'due' else to_jsonb(v.due_on) end, 'next_reminder', life.event_reminder(p_id));
end $$;

/* The reminder of that day. */
create function life.event_reminder_id(p_event uuid) returns uuid
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select r.reminder_id from life.reminder r
  where r.state = 'active' and (r.event_id = p_event or r.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = p_event))
  order by life.local_day(r.remind_on, r.remind_at), r.reminder_id limit 1
$$;

/* A receipt holds no value (section 07). It names the version of the event and its next reminder, and the answer reads the two days there. A reminder that moves to another day is another row. */
create function life.event_answer(p_answer jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_set(p_answer, '{data}', (p_answer -> 'data') - 'reminder' || jsonb_build_object(
    'due', (select v.due_on from life.event_version v where v.event_id = (p_answer #>> '{data,event_id}')::uuid and v.version_no = (p_answer #>> '{data,row_version}')::integer),
    'next_reminder', (select life.local_day(r.remind_on, r.remind_at) from life.reminder r where r.reminder_id = (p_answer #>> '{data,reminder}')::uuid)))
$$;

/* p: request_key, fingerprint, id, expected_version, changes, similar_seen, reason. */
create function api.correct_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'correct_event';
  c_expected  constant integer := (p ->> 'expected_version')::integer;
  c_receipt   constant uuid := gen_random_uuid();
  v_answer    jsonb;
  v_similar   jsonb;
  v_id        uuid;
  v_kind      text;
begin
  perform access.require_route('rest:correctEvent');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return life.event_answer(v_answer); end if;
  select e.event_id, e.kind into v_id, v_kind from life.event e where e.event_id::text = p ->> 'id';
  if not found then return '{"outcome": "not_found"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('records', access.ctx_tenant(), life.kind_word(v_kind))::text, 0));
  v_answer := life.refuse_event_change(v_id, c_expected, p -> 'changes', c_operation);
  if v_answer is null then
    v_similar := life.similar_event_after(v_id, p -> 'changes');
    if exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
      return ops.stale(c_expected, jsonb_build_object('similar', v_similar));
    end if;
    v_answer := life.correct_event(v_id, c_expected, p -> 'changes', p ->> 'reason', null, c_receipt, c_operation);
  end if;
  if v_answer ? 'outcome' then return life.at_path(v_answer, '["changes"]'); end if;
  return life.event_answer(ops.keep_receipt(c_operation, p, c_receipt, 'committed', v_answer - '{due,next_reminder}'::text[] || jsonb_build_object('reminder', life.event_reminder_id(v_id), 'ended_changes', '[]'::jsonb),
    (select e.health_subject_id from life.event e where e.event_id = v_id)));
end $$;

select ops.swap_text('access.marking_routes()', $q$'rest:changeRecord'$q$, $q$'rest:changeRecord', 'rest:correctEvent'$q$);

grant execute on function life.said_day(text), life.move_entry(uuid, jsonb), life.event_reminder(uuid), life.event_changes(uuid, jsonb), life.event_after(uuid, jsonb), life.refuse_event_change(uuid, integer, jsonb, text),
  life.similar_event_after(uuid, jsonb), life.correct_event(uuid, integer, jsonb, text, uuid, uuid, text), life.event_reminder_id(uuid), life.event_answer(jsonb), api.correct_event(jsonb) to aidar_app;

drop function ops.swap_text(regprocedure, text, text);
