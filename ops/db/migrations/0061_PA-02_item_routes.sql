-- PA-02: the open items and dated rows that a person sees, what they do with one, and the route that marks a record as
-- somebody's health (Data Design 09, State of an open item; 05, When a marker is set later). API 05A, 05C. BRD ACT-01, ACT-02,
-- ACT-05, DATE-01, VOC-12, VOC-16, VOC-17.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) / length(p_was) <> 1 then raise exception '% does not hold this text once: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- A change of an item can put it into a marked case, so it takes the marker lock alone.
select ops.swap_text('access.marking_routes()', $q$array['rest:setHealthMarker']$q$, $q$array['rest:setHealthMarker', 'rest:changeItem']$q$);

------------------------------------------------------------------------------------------------------------------------
-- The version of a record that somebody marked
------------------------------------------------------------------------------------------------------------------------

-- The kinds of record that a person marks, and the table of each.
create function life.marked_kinds() returns table (kind text, table_name text)
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  values ('event', 'life.event'), ('case', 'life.event'), ('deadline', 'life.obligation'), ('case_experience', 'knowledge.experience'), ('expense', 'life.expense'),
    ('odometer', 'life.odometer_reading'), ('points_balance', 'life.reward_statement'), ('membership', 'life.membership_plan'), ('contact', 'life.contact'),
    ('contract', 'life.contract'), ('invoice', 'life.invoice'), ('vehicle', 'life.vehicle'), ('trip_purpose', 'life.trip')
$$;

-- Setting or clearing a marker is a change of the record, so it gets a version with the same words. Every caller of
-- ops.mark_health and ops.clear_health writes it when the persons of the record changed, and no other version is written in
-- the same step. It is no material change, so the log of the day has no line. Without p_operation the caller writes the audit
-- row. The answer is the new version.
create function life.keep_marked(p_table regclass, p_record uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_name    constant text := ops.full_name(p_table);
  v_kind    text;
  v_item    uuid;
  v_read    text;
  v_row     jsonb;
  v_version integer;
begin
  if c_name in ('life.event', 'knowledge.case') then
    select e.for_item_id, case e.kind when 'case' then 'case' else 'event' end into strict v_item, v_kind from life.event e where e.event_id = p_record;
    -- The event that was made for an item is no record of its own.
    if v_item is not null then return life.keep_marked('life.obligation', v_item, p_receipt, p_operation); end if;
    update life.event e set row_version = e.row_version + 1 where e.event_id = p_record returning e.row_version into strict v_version;
    insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
    select v.tenant_id, v.event_id, v_version, v.title, v.state, v.starts_at, v.ends_at, v.source_zone, v.due_on, v.next_reminder_on, v.fields, 'event.classified',
      access.ctx_actor(), access.ctx_kind(), p_receipt
    from life.event_version v where v.event_id = p_record and v.version_no = v_version - 1;
    if not found then raise exception 'event % has no version %', p_record, v_version - 1 using errcode = '55000'; end if;
  elsif c_name = 'life.obligation' then
    v_kind := 'deadline';
    perform life.keep_first(p_record);
    update life.obligation o set row_version = o.row_version + 1 where o.obligation_id = p_record returning o.row_version into strict v_version;
    perform life.keep_item(p_record, 'classified', null, null, p_receipt);
  else
    select k.kind into strict v_kind from life.marked_kinds() k where k.table_name = c_name;
    v_read := format('select %s from %s t where t.%I = $1', ops.row_json(p_table), p_table, ops.key_column(p_table));
    execute v_read into strict v_row using p_record;
    v_version := (v_row ->> 'row_version')::integer;
    if not exists (select 1 from life.record_version v where v.record_kind = v_kind and v.record_id = p_record and v.version_no = v_version) then
      perform life.keep_version(p_table, v_kind, v_row, 'found', null, null);
    end if;
    v_version := v_version + 1;
    execute format('update %s t set row_version = $2 where t.%I = $1', p_table, ops.key_column(p_table)) using p_record, v_version;
    execute v_read into strict v_row using p_record;
    perform life.keep_version(p_table, v_kind, v_row || '{"evidence_id": null}', 'classified', null, p_receipt);
  end if;
  if p_operation is not null then
    perform ops.audit(p_operation, v_kind, p_record, 'committed', 'classified', (select (ops.marker_at(c_name, access.ctx_tenant(), p_record)).persons[1]));
  end if;
  return v_version;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Records that may be the same (Data Design 09, Records that a person enters, rule 2)
------------------------------------------------------------------------------------------------------------------------

-- Names compare without case, accents and spaces.
create function life.plain_name(p_text text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select regexp_replace(normalize(lower(p_text), NFKD), '[\u0300-\u036f\s]+', '', 'g')
$$;
-- How alike two plain names are: 3 the same, 2 one holds the other, otherwise what the trigram search says when that reaches
-- the threshold. Null: not alike. One character alone is in too many names. The body is bound when it is made, because
-- aidar_app may run the search and not look into its schema.
create function life.alike(p_name text, p_other text, p_threshold real) returns real
language sql immutable set search_path = pg_catalog, life, pg_temp
return case when p_name = '' or p_other = '' then null when p_name = p_other then 3
  when least(length(p_name), length(p_other)) > 1 and (strpos(p_name, p_other) > 0 or strpos(p_other, p_name) > 0) then 2
  when ext.similarity(p_name, p_other) >= p_threshold then ext.similarity(p_name, p_other) end;
create function life.name_threshold() returns real
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select (c.value #>> '{}')::real from ops.config c where c.tenant_id = access.ctx_tenant() and c.key = 'similar.name_threshold'
    and c.account_id is null and c.device_class is null and c.scope_ref is null), 0.5)
$$;

-- What supports an item: a document, the word of a person, or nothing that is known.
create function life.item_support(p_item uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when exists (select 1 from source.evidence s where s.evidence_id = any (life.item_sources(p_item)) and s.kind <> 'user_statement') then 'document'
    when life.item_worded(p_item) then 'statement' else 'none' end
$$;

-- The name of a case. Words about somebody's health stand on the Health pages only. Those of an item come from life.item_words.
create function life.case_title(p_title text, p_persons uuid[]) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_persons = '{}' then jsonb_build_object('text', p_title) else '{"neutral_key": "title.health_follow_up"}'::jsonb end
$$;

-- The open items with a name like this one, the best first. An item of another person is none, and neither is the one before or
-- after p_but. p_persons: whose health the new words concern.
create function life.similar_items(p_title text, p_but uuid, p_persons uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'deadline', 'id', s.obligation_id, 'title', w.title, 'date', s.day, 'amount', w.amount,
      'evidence', life.item_support(s.obligation_id)) order by s.alike desc, s.day nulls last, s.obligation_id), '[]')
  from (select o.obligation_id, life.local_day(o.due_on, o.due_at) as day, a.alike
    from (select life.plain_name(p_title) as name, life.name_threshold() as threshold) n, life.item o cross join lateral (select life.alike(life.plain_name(o.title), n.name, n.threshold) as alike) a
    where o.state in ('open', 'waiting', 'pending_approval') and o.kind <> 'writeback' and a.alike is not null
      and (p_but is null or o.obligation_id <> p_but and o.previous_id is distinct from p_but
        and not exists (select 1 from life.item b where b.obligation_id = p_but and b.previous_id = o.obligation_id))
      and (p_persons = '{}' or o.health_subject_id is null or ops.marker_key(o.health_subject_id, o.health_also) && p_persons)
    order by a.alike desc, life.local_day(o.due_on, o.due_at) nulls last, o.obligation_id limit 5) s cross join lateral life.item_words(s.obligation_id) w
$$;

------------------------------------------------------------------------------------------------------------------------
-- Changes that no provider has yet
------------------------------------------------------------------------------------------------------------------------

-- One row for each item of a proposal whose newest attempt has not ended and is not verified. A change without a proposal stands
-- for itself. since: the first attempt.
create view life.open_change with (security_invoker = true, security_barrier = true) as
  select c.tenant_id, c.proposal_id, c.revision_no, c.item_no, c.effect_id, c.external_target_id, c.attempt_no, c.writeback_kind, c.state, c.attempted_action, c.recorded_at, c.since
  from (select f.tenant_id, f.proposal_id, f.revision_no, f.item_no, f.effect_id, f.external_target_id, f.attempt_no, f.writeback_kind, f.state, f.attempted_action, f.recorded_at, f.ended_at, row_number() over w as newest, min(f.recorded_at) over (partition by f.tenant_id, coalesce(f.proposal_id, f.effect_id), f.revision_no, f.item_no) as since
    from life.effect f window w as (partition by f.tenant_id, coalesce(f.proposal_id, f.effect_id), f.revision_no, f.item_no order by f.attempt_no desc, f.effect_id)) c
  where c.newest = 1 and c.ended_at is null and c.state <> 'verified';
grant select on life.open_change to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The list of items and dates (API 05A, GET /tasks)
------------------------------------------------------------------------------------------------------------------------

-- What a dated row is about (VOC-17).
create function life.date_types() returns text[]
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select '{compliance,identity_document,warranty,return,bill,contract,health,appointment,birthday,contact,points}'::text[]
$$;
create function life.date_type(p_item_kind text, p_event_kind text, p_health boolean) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_health then 'health' when p_item_kind = any (life.date_types()) then p_item_kind
    when p_event_kind = 'policy_renewal' then 'contract' when p_event_kind = 'calendar_entry' then 'appointment' end
$$;

-- The day of an entry: its due date, its start, or the first day of one that lasts whole days.
create function life.entry_day(p_kind text, v life.event_version, p_zone text) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(v.due_on, (v.starts_at at time zone p_zone)::date, case when p_kind = 'calendar_entry' then (v.fields ->> 'first')::date end)
$$;

-- Every row that the person may see, with what sorts and counts it. kind item: an open item, or one that is done or cancelled.
-- kind date: an entry with a date or a reminder and without any item. An appointment leaves with its end. Another date that
-- has passed stays 30 days as lapsed, because nobody said that it is done. The standing write-back obligation is no row here.
create function life.task_set(p_at timestamptz) returns table (kind text, id uuid, day date, due_at timestamptz, rank integer, made_at timestamptz, closed_on date, closed_at timestamptz,
  overdue boolean, due_30 boolean, waits boolean, closed boolean)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with t as (select access.ctx_zone() as zone, (p_at at time zone access.ctx_zone())::date as day),
  item as materialized (
    select o.obligation_id, o.event_id, o.priority, o.waiting_on is not null as waits, o.due_on, o.due_at, o.done_on, o.created_at, o.state in ('done', 'cancelled') as closed
    from life.item o where o.state <> 'withdrawn' and o.kind <> 'writeback' offset 0
  ), row as (
    select 'item' as kind, i.obligation_id as id, coalesce(i.due_on, (i.due_at at time zone t.zone)::date) as day, i.due_at, i.priority, i.created_at as made_at,
      case when i.closed then coalesce(i.done_on, (coalesce(v.recorded_at, i.created_at) at time zone t.zone)::date) end as closed_on,
      case when i.closed then coalesce(v.recorded_at, i.created_at) end as closed_at, not i.closed and (i.due_at < p_at or i.due_on < t.day) as overdue, i.waits and not i.closed as waits, i.closed
    from t, item i left join lateral (select x.recorded_at from life.record_version x where i.closed and x.record_kind = 'deadline' and x.record_id = i.obligation_id
      and x.action in ('done', 'cancelled') order by x.version_no desc limit 1) v on true
    union all
    select 'date', d.event_id, d.day, d.starts_at, null, d.created_at, null, null, false, false, false
    from t, lateral (select e.event_id, e.created_at, life.entry_day(e.kind, v, t.zone) as day, v.due_on, v.starts_at, coalesce(v.ends_at, v.starts_at) as ends_at, (v.fields ->> 'last')::date as last
      from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      where e.for_item_id is null and e.kind <> 'case' and e.state not in ('withdrawn', 'cancelled', 'done') and not exists (select 1 from item i where i.event_id = e.event_id)
        and (v.due_on is not null or exists (select 1 from life.reminder r where r.event_id = e.event_id and r.state <> 'cancelled')) offset 0) d
    where case when d.due_on is not null or d.day is null then coalesce(d.day, t.day) >= t.day - 30 when d.starts_at is not null then d.ends_at >= p_at else coalesce(d.last, d.day) >= t.day end
      and not life.event_held(d.event_id)
  )
  select r.kind, r.id, r.day, r.due_at, case r.priority when 'high' then 1 when 'medium' then 2 when 'low' then 4 else 3 end, r.made_at, r.closed_on, r.closed_at,
    coalesce(r.overdue, false), not r.closed and r.day between t.day and t.day + 30, r.waits, r.closed
  from row r, t
$$;

-- The persons of a row by name, for a page that only somebody with their right sees.
create function life.person_label(p_persons uuid[]) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select string_agg(s.display_alias, ', ' order by s.display_alias, s.subject_id) from access.subject s where s.subject_id = any (p_persons)
$$;
-- The task that a provider holds for the item of this event.
create function life.item_provider(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('source_alias', coalesce(c.account_alias, x.provider), 'task_open', true, 'last_read_at', null)
  from life.external_target x left join source.connection c on c.connection_id::text = x.target_ref
  where x.event_id = p_event and x.purpose = 'task' and x.state = 'active' order by x.recorded_at desc, x.external_target_id limit 1
$$;
-- The one amount of an entry, when there is one and no more.
create function life.one_amount(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when count(*) = 1 then jsonb_build_object('amount', life.money_text(min(a.amount)), 'currency', min(a.currency)) end from life.standing_amounts(p_event) a where a.amount is not null
$$;
-- The reminders of a date. reached: the first day for this date has come, also when that one was sent. next: the next one that
-- stands.
create function life.reminder_days(p_item uuid, p_event uuid, p_day date, p_today date, out reached boolean, out next date)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(min(d.day) filter (where d.for_date is null or d.for_date = p_day) <= p_today, false), min(d.day) filter (where d.state = 'active' and d.day >= p_today)
  from (select r.for_date, r.state, life.local_day(r.remind_on, r.remind_at) as day from life.reminder r
    where (r.obligation_id = p_item or r.event_id = p_event) and r.state <> 'cancelled') d
$$;

-- Another item for the same period that waits for its document, when the number of the contract is not known on one side (Data
-- Design 08, When a later document names the next date, rule 2).
create function life.possibly_same(p_event uuid, p_day date, p_persons uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('id', n.obligation_id, 'title', (select w.title from life.item_words(n.obligation_id) w))
  from life.event e, life.item n
  where e.event_id = p_event and e.for_item_id is null and e.issuer is not null and p_day is not null
    and n.previous_id is not null and n.event_id is null and n.state in ('open', 'waiting') and n.repeat_every is not null and ops.marker_key(n.health_subject_id, n.health_also) = p_persons
    and life.same_period(life.local_day(n.due_on, n.due_at), p_day, n.repeat_every, n.repeat_unit)
    and exists (select 1 from life.chain_events(n.obligation_id) c where c.kind = e.kind and c.issuer = e.issuer and (c.instance_ref is null or e.instance_ref is null))
    and not exists (select 1 from life.chain_events(n.obligation_id) c where c.event_id = p_event)
  order by abs(life.local_day(n.due_on, n.due_at) - p_day), n.created_at, n.obligation_id limit 1
$$;

create function life.item_row(p_item uuid, p_at timestamptz) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_zone    constant text := access.ctx_zone();
  c_today   constant date := (p_at at time zone c_zone)::date;
  o         life.item;
  e         record;
  m         record;
  w         record;
  v_persons uuid[];
  v_health  boolean;
  v_open    boolean;
  v_day     date;
  v_late    boolean;
  v_amount  jsonb;
  v_waits   boolean;
  v_quote   boolean;
  v_action  text;
begin
  select * into strict o from life.item x where x.obligation_id = p_item;
  -- The event that a document, a mail or an appointment gave. One that was made for the item says nothing of its own.
  select x.event_id, x.kind, x.subject_id into e from life.event x where x.event_id = o.event_id and x.for_item_id is null;
  v_persons := ops.marker_key(o.health_subject_id, o.health_also);
  v_health := v_persons <> '{}';
  v_open := o.state in ('open', 'waiting', 'pending_approval');
  v_day := coalesce(o.due_on, (o.due_at at time zone c_zone)::date);
  v_late := v_open and coalesce(o.due_at < p_at or o.due_on < c_today, false);
  m := life.reminder_days(o.obligation_id, e.event_id, v_day, c_today);
  w := life.item_words(o.obligation_id);
  v_amount := case when not v_health and not w.withheld then coalesce(w.amount, life.one_amount(e.event_id)) end;
  v_waits := v_open and exists (select 1 from life.waiting_amounts(e.event_id));
  v_quote := o.state = 'pending_approval' and exists (select 1 from life.event_evidence q where q.event_id = e.event_id and q.role = 'quote');
  v_action := case when not v_open then null when v_health then 'open_in_health' when v_waits then 'choose_amount' when o.waiting_on is not null then 'check_response'
    when v_quote then 'compare_and_decide' when o.state = 'pending_approval' then 'decide' else 'open' end;
  return jsonb_build_object('id', o.obligation_id, 'kind', 'item', 'record_id', e.event_id, 'row_version', o.row_version, 'title', w.title,
    'type', life.date_type(o.kind, e.kind, v_health), 'service', o.service_code, 'person', life.person_label(case when v_health then v_persons else array[e.subject_id] end),
    'store', case when o.case_id is not null then 'case' when e.event_id is not null then 'record' else 'open_item' end,
    'state', case when o.state = 'pending_approval' then 'open' else o.state end,
    'date_state', case when v_day is null then null when o.state = 'done' then 'done' when not v_open then 'retired' when v_late then 'lapsed' when m.reached then 'reminder' else 'watching' end,
    'priority', o.priority, 'due', coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)), 'days_left', v_day - c_today, 'overdue', v_late,
    'due_within_30_days', coalesce(v_day between c_today and c_today + 30, false), 'in_lead_window', coalesce(m.reached and v_day >= c_today, false), 'remind_on', case when v_open then m.next end,
    'amount', v_amount, 'amount_waits', v_waits,
    'waiting', case when o.waiting_on is not null then jsonb_build_object('on', w.party, 'since', o.waiting_since, 'next_review_on', o.next_review_on,
      'last_check_at', o.last_check_at) end,
    'repeats', case when o.repeat_every is not null then jsonb_build_object('every', o.repeat_every, 'unit', o.repeat_unit, 'from', o.repeat_from, 'stated', (
      select jsonb_build_object('by', case s.kind when 'user_statement' then 'person' else 'document' end, 'on', (coalesce(s.source_at, s.observed_at) at time zone c_zone)::date)
      from source.evidence s where s.evidence_id = o.repeat_evidence_id)) end,
    'case', (select jsonb_build_object('id', c.event_id, 'title', life.case_title(v.title, ops.marker_key(c.health_subject_id, c.health_also))) from life.event c
      join life.event_version v on v.event_id = c.event_id and v.version_no = c.row_version where c.event_id = o.case_id),
    'provider', life.item_provider(o.event_id), 'difference_open', false, 'possibly_same', case when v_open then life.possibly_same(e.event_id, v_day, v_persons) end,
    'closed', case when not v_open then (select jsonb_build_object('on', coalesce(case o.state when 'done' then o.done_on end, (coalesce(x.recorded_at, o.created_at) at time zone c_zone)::date),
        'by', coalesce(x.actor_kind, 'job'), 'self', coalesce(x.actor = access.ctx_actor() and x.actor_kind <> 'job', false), 'reason', case when not v_health and (x.actor_kind = 'user' or not w.withheld) then x.reason end,
        'evidence', (select s.evidence_id from source.evidence s where s.evidence_id = o.closure_evidence_id and s.kind <> 'user_statement'))
      from (select 1) one left join lateral (select y.recorded_at, y.actor, y.actor_kind, case when y.action = 'withdrawn' and y.reason = 'reopened' then null else y.reason end as reason
        from life.record_version y where y.record_kind = 'deadline' and y.record_id = o.obligation_id and y.action = o.state order by y.version_no desc limit 1) x on true) end,
    'said_through', null, 'next_action', case when v_action is not null then jsonb_build_object('label_key', 'action.' || v_action, 'kind', v_action) end)
    || case when not v_open then '{}' else jsonb_build_object('opens', case when v_waits and not v_health then jsonb_build_object('kind', 'amount', 'id', e.event_id)
      when v_quote and not v_health then jsonb_build_object('kind', 'renewal', 'id', e.event_id) else jsonb_build_object('kind', 'item', 'id', o.obligation_id) end) end;
end $$;

-- A dated row without an open item. Null: the entry has no date and no reminder, or is no entry of this kind.
create function life.date_row(p_event uuid, p_at timestamptz) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_zone    constant text := access.ctx_zone();
  c_today   constant date := (p_at at time zone c_zone)::date;
  e         record;
  m         record;
  v_persons uuid[];
  v_health  boolean;
  v_over    boolean;
begin
  select x.event_id, x.kind, x.subject_id, x.service_code, x.state, x.row_version, ops.marker_key(x.health_subject_id, x.health_also) as persons, v.title, v.due_on, v.starts_at,
      life.entry_day(x.kind, v, c_zone) as day, coalesce(v.ends_at, v.starts_at) as ends_at, (v.fields ->> 'last')::date as last into e
  from life.event x join life.event_version v on v.event_id = x.event_id and v.version_no = x.row_version
  where x.event_id = p_event and x.for_item_id is null and x.kind <> 'case' and x.state <> 'withdrawn' and not life.event_held(x.event_id)
    and (v.due_on is not null or exists (select 1 from life.reminder r where r.event_id = x.event_id and r.state <> 'cancelled'));
  if not found then return null; end if;
  v_health := e.persons <> '{}';
  v_over := coalesce(case when e.due_on is not null then e.due_on < c_today when e.starts_at is not null then e.ends_at < p_at else coalesce(e.last, e.day) < c_today end, false);
  m := life.reminder_days(null, e.event_id, e.day, c_today);
  return jsonb_build_object('id', e.event_id, 'kind', 'date', 'record_id', e.event_id, 'row_version', e.row_version,
    'title', case when v_health then life.neutral_title(e.event_id) else jsonb_build_object('text', e.title) end, 'type', life.date_type(null, e.kind, v_health),
    'service', e.service_code, 'person', life.person_label(case when v_health then e.persons else array[e.subject_id] end), 'store', 'date', 'state', null,
    'date_state', case when e.day is null then null when e.state = 'done' then 'done' when e.state = 'cancelled' then 'retired' when v_over then 'lapsed' when m.reached then 'reminder' else 'watching' end,
    'priority', null, 'due', coalesce(to_jsonb(e.due_on), to_jsonb(e.starts_at), to_jsonb(e.day)), 'days_left', e.day - c_today, 'overdue', false,
    'due_within_30_days', coalesce(e.day between c_today and c_today + 30, false), 'in_lead_window', coalesce(m.reached and e.day >= c_today, false), 'remind_on', m.next,
    'amount', case when not v_health then life.one_amount(e.event_id) end, 'amount_waits', exists (select 1 from life.waiting_amounts(e.event_id)), 'waiting', null, 'repeats', null, 'case', null,
    'provider', null, 'difference_open', false, 'possibly_same', null, 'closed', null, 'said_through', null, 'next_action', null);
end $$;

create function api.list_tasks(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page  constant integer := 50;
  v_at    timestamptz := ops.clock_now();
  v_zone  text;
  v_group text := coalesce(p ->> 'group', 'all');
  v_from  bigint;
  v_data  jsonb;
  v_next  text;
begin
  perform access.require_route('rest:listTasks');
  v_zone := access.ctx_zone();
  -- The cursor names the last row, so a row that was closed in between moves no other one out of the pages.
  with task as materialized (select * from life.task_set(v_at)
  ), part as materialized (
    select t.kind, t.id, row_number() over (order by case when v_group = 'closed' then t.closed_on end desc nulls last, case when v_group = 'closed' then t.closed_at end desc nulls last,
      t.day nulls last, t.rank, t.due_at nulls last, t.made_at, t.id) as no
    from task t where case v_group when 'due_30' then t.due_30 when 'overdue' then t.overdue when 'waiting' then t.waits when 'closed' then t.closed else not t.closed end
  ), last as (
    select case when p ->> 'cursor' is null then 0 else (select x.no from part x where 't1.' || x.id = p ->> 'cursor') end as no
  ), page as (
    select x.*, count(*) over () as total from part x, last l where x.no > l.no order by x.no limit c_page
  )
  select l.no, jsonb_build_object('group', v_group,
      'numbers', (select jsonb_build_object('all', count(*) filter (where not t.closed), 'due_30', count(*) filter (where t.due_30), 'overdue', count(*) filter (where t.overdue),
        'waiting', count(*) filter (where t.waits), 'closed', count(*) filter (where t.closed)) from task t),
      'writeback', (select case when count(*) > 0 then jsonb_build_object('count', count(*), 'oldest_on', (min(c.since) at time zone v_zone)::date, 'priority', (select o.priority from life.item o
        where o.kind = 'writeback' and o.state in ('open', 'waiting') order by o.created_at, o.obligation_id limit 1)) end from life.open_change c),
      'rows', (select coalesce(jsonb_agg(case x.kind when 'item' then life.item_row(x.id, v_at) else life.date_row(x.id, v_at) end order by x.no), '[]') from page x)),
    (select 't1.' || (array_agg(x.id order by x.no desc))[1] from page x having max(x.total) > c_page)
  into v_from, v_data, v_next from last l;
  if v_from is null then return '{"outcome": "stale_cursor"}'; end if;
  return ops.frame(v_at, v_data) || jsonb_build_object('next_cursor', v_next);
end $$;
grant execute on function api.list_tasks(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- One item with its steps and its versions (API 05A, GET /tasks/{id})
------------------------------------------------------------------------------------------------------------------------

-- What a version says about the item, as its page compares two of them. A repetition is "12 month due": the number, the unit and
-- what it counts from. The type, the priority and the state are words of the contract.
create function life.version_facts(p_fields jsonb) returns table (place integer, label_key text, value text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select * from (values (1, 'fact.title', p_fields ->> 'title'), (2, 'fact.type', life.date_type(p_fields ->> 'kind', null, false)),
    (3, 'fact.due', coalesce(p_fields ->> 'due_on', p_fields ->> 'due_at')), (4, 'fact.reminder', p_fields ->> 'remind_on'),
    (5, 'fact.amount', life.money_text((p_fields ->> 'amount')::numeric) || ' ' || (p_fields ->> 'currency')), (6, 'fact.priority', p_fields ->> 'priority'),
    (7, 'fact.waiting_on', p_fields ->> 'waiting_on'), (8, 'fact.waiting_since', p_fields ->> 'waiting_since'), (9, 'fact.next_review', p_fields ->> 'next_review_on'),
    (10, 'fact.repeats', (p_fields ->> 'repeat_every') || ' ' || (p_fields ->> 'repeat_unit') || ' ' || (p_fields ->> 'repeat_from')),
    (11, 'fact.case', (select life.case_title(v.title, ops.marker_key(c.health_subject_id, c.health_also)) ->> 'text' from life.event c
      join life.event_version v on v.event_id = c.event_id and v.version_no = c.row_version where c.event_id = (p_fields ->> 'case_id')::uuid)),
    (12, 'fact.state', case p_fields ->> 'state' when 'pending_approval' then 'open' else p_fields ->> 'state' end), (13, 'fact.done_on', p_fields ->> 'done_on')) f (place, label_key, value)
$$;

-- The newest 50 versions, each against the one before it. What an item said before its first change is how it was recorded. Words
-- about somebody's health stand on the Health pages only, and those of a source that is gone nowhere.
create function life.item_versions(p_item uuid, p_health boolean, p_withheld boolean) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with kept as (
    select v.version_no, v.recorded_at, v.actor, v.actor_kind, v.action, v.reason, v.fields, lag(v.fields) over (order by v.version_no) as was, row_number() over (order by v.version_no desc) as no
    from life.record_version v where v.record_kind = 'deadline' and v.record_id = p_item
  )
  select coalesce(jsonb_agg(jsonb_build_object('row_version', k.version_no,
      'recorded_at', case when k.action = 'found' and k.version_no = 1 then (select o.created_at from life.item o where o.obligation_id = p_item) else k.recorded_at end,
      'actor', case k.action when 'found' then 'job' else k.actor_kind end, 'self', k.action <> 'found' and k.actor_kind <> 'job' and k.actor is not distinct from access.ctx_actor(),
      'change', jsonb_build_object('key', 'item.' || case k.action when 'found' then 'recorded' else k.action end),
      'fields', case when p_health or k.was is null then '[]' else (select coalesce(jsonb_agg(jsonb_build_object('label_key', n.label_key, 'before', w.value, 'after', n.value) order by n.place), '[]')
        from life.version_facts(k.fields) n join life.version_facts(k.was) w on w.place = n.place where n.value is distinct from w.value and not (p_withheld and n.label_key in ('fact.title', 'fact.amount', 'fact.waiting_on'))) end,
      'reason', case when not p_health and not (p_withheld and k.actor_kind <> 'user') and not (k.action = 'withdrawn' and k.reason = 'reopened') then k.reason end) order by k.version_no desc),
    (select jsonb_build_array(jsonb_build_object('row_version', o.row_version, 'recorded_at', o.created_at, 'actor', 'job', 'self', false, 'change', '{"key": "item.recorded"}'::jsonb,
      'fields', '[]'::jsonb, 'reason', null)) from life.item o where o.obligation_id = p_item))
  from kept k where k.no <= 50
$$;

-- What the person may do with an item. Its own event says nothing, so the record of another one corrects the item.
create function life.item_own(p_item uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select not exists (select 1 from life.item o join life.event e on e.event_id = o.event_id where o.obligation_id = p_item and e.for_item_id is null)
$$;
create function life.item_steps(p_item uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('correct', jsonb_build_object('allowed', s.may and s.own and s.open and not s.standing), 'priority', jsonb_build_object('allowed', s.may and s.open),
    'waiting', jsonb_build_object('allowed', s.may and s.state in ('open', 'waiting') and not s.standing),
    'done', jsonb_build_object('allowed', s.may and s.open and s.needs is null, 'needs', case when s.open then s.needs end),
    'cancel', jsonb_build_object('allowed', s.may and s.open and s.needs is distinct from 'pending_writeback' and s.needs is distinct from 'decision', 'scope_needed', s.open and s.repeats),
    'reopen', jsonb_build_object('allowed', s.may and s.state in ('done', 'cancelled') and not s.standing),
    'withdraw', jsonb_build_object('allowed', s.may and s.own and s.state <> 'withdrawn' and not s.standing and not (s.open and s.needs is not distinct from 'decision')),
    'confirm', jsonb_build_object('allowed', false))
  from (select o.state, o.state in ('open', 'waiting', 'pending_approval') as open, o.kind = 'writeback' as standing, o.repeat_every is not null as repeats, life.item_needs(o.kind, o.state) as needs,
      life.item_own(o.obligation_id) as own, ops.marker_key(o.health_subject_id, o.health_also) <@ ops.full_rights() as may from life.item o where o.obligation_id = p_item) s
$$;

create function api.get_task(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_none constant jsonb := '{"allowed": false}';
  v_at   timestamptz := ops.clock_now();
  v_item uuid;
  v_row  jsonb;
begin
  perform access.require_route('rest:getTask');
  -- The ID of an item, of the event that was made for it, or of the record that it belongs to.
  select x.id into v_item from (select o.obligation_id as id, 1 as place, null::timestamptz as made from life.item o where o.obligation_id::text = p ->> 'id'
    union all select e.for_item_id, 2, null from life.event e where e.event_id::text = p ->> 'id' and e.for_item_id is not null
    union all select o.obligation_id, case when o.state in ('done', 'cancelled') then 4 else 3 end, o.created_at from life.item o
      where o.event_id::text = p ->> 'id' and o.state <> 'withdrawn' and o.kind <> 'writeback') x order by x.place, x.made desc, x.id limit 1;
  if v_item is null then
    v_row := (select life.date_row(e.event_id, v_at) from life.event e where e.event_id::text = p ->> 'id');
    if v_row is null then return '{"outcome": "not_found"}'; end if;
    return ops.frame(v_at, jsonb_build_object('row', v_row, 'steps', jsonb_build_object('correct', c_none, 'priority', c_none, 'waiting', c_none, 'done', c_none || '{"needs": null}',
      'cancel', c_none || '{"scope_needed": false}', 'reopen', c_none, 'withdraw', c_none, 'confirm', c_none), 'versions', '[]'::jsonb, 'earlier', null, 'next', null));
  end if;
  return ops.frame(v_at, (select jsonb_build_object('row', life.item_row(o.obligation_id, v_at), 'steps', life.item_steps(o.obligation_id),
      'versions', life.item_versions(o.obligation_id, o.health_subject_id is not null, life.item_withheld(o.obligation_id)),
      'earlier', (select jsonb_build_object('id', b.obligation_id, 'due', coalesce(to_jsonb(b.due_on), to_jsonb(b.due_at))) from life.item b where b.obligation_id = o.previous_id),
      'next', (select jsonb_build_object('id', n.obligation_id, 'due', coalesce(to_jsonb(n.due_on), to_jsonb(n.due_at))) from life.item n
        where n.previous_id = o.obligation_id and n.state <> 'withdrawn')) from life.item o where o.obligation_id = v_item));
end $$;
grant execute on function api.get_task(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- POST /records/deadline/{id}/versions (API 05C, Data Design 09, State of an open item)
------------------------------------------------------------------------------------------------------------------------

-- What the signed-in person said about an item, as the evidence of it. It has the marker of the item.
create function life.item_statement(p_item uuid) returns uuid
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into source.evidence (tenant_id, kind, stated_by, source_at, health_subject_id, health_also, written_for)
  select access.ctx_tenant(), 'user_statement', access.ctx_actor(), ops.clock_now(), o.health_subject_id, o.health_also, o.obligation_id from life.item o where o.obligation_id = p_item
  returning evidence_id
$$;

-- The changes that a person sent, without those that the item has already. Only what is left is checked, and is written.
create function life.new_changes(p_item uuid, p_changes jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_object_agg(c.key, c.value), '{}')
  from life.item o, jsonb_each(p_changes) c
  where o.obligation_id = p_item and case c.key
    when 'what' then c.value #>> '{}' <> o.title
    when 'type' then c.value #>> '{}' is distinct from life.date_type(o.kind, null, o.health_subject_id is not null)
    when 'due' then (c.value #>> '{}')::date is distinct from life.local_day(o.due_on, o.due_at)
    -- A new due date moves the reminder, so the day that the person names beside it counts.
    when 'remind_on' then (c.value #>> '{}')::date is distinct from life.next_reminder(p_item)
      or p_changes ? 'due' and (p_changes ->> 'due')::date is distinct from life.local_day(o.due_on, o.due_at)
    when 'amount' then ((c.value ->> 'amount')::numeric, c.value ->> 'currency') is distinct from (o.amount, o.currency)
    when 'priority' then c.value #>> '{}' is distinct from o.priority
    when 'waiting' then (c.value ->> 'on', coalesce((c.value ->> 'since')::date, o.waiting_since), coalesce((c.value ->> 'next_review_on')::date, life.today() + 7))
      is distinct from (o.waiting_on, o.waiting_since, o.next_review_on) and (c.value <> 'null' or o.waiting_on is not null)
    -- The same repetition is news as long as only a document says it.
    when 'repeats' then ((c.value ->> 'every')::integer, c.value ->> 'unit', c.value ->> 'from') is distinct from (o.repeat_every, o.repeat_unit, o.repeat_from)
      or c.value <> 'null' and not exists (select 1 from source.evidence s where s.evidence_id = o.repeat_evidence_id and s.kind = 'user_statement')
    when 'case' then (c.value #>> '{}')::uuid is distinct from o.case_id else true end
$$;

-- What speaks against these changes, or null. The checks of every field come before the first write.
create function life.refuse_changes(p_item uuid, p_new jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_today   constant date := life.today();
  o         life.item;
  v_own     boolean := life.item_own(p_item);
  v_persons uuid[];
  v_due     date;
  v_key     text;
  v_amount  numeric;
  c         record;
begin
  select * into strict o from life.item x where x.obligation_id = p_item;
  v_persons := ops.marker_key(o.health_subject_id, o.health_also);
  v_due := case when p_new ? 'due' then (p_new ->> 'due')::date else life.local_day(o.due_on, o.due_at) end;
  for v_key in select k from unnest('{what,type,due,remind_on,amount,priority,waiting,repeats,case}'::text[]) with ordinality u(k, no) where p_new ? k order by no loop
    if o.kind = 'writeback' and v_key <> 'priority' or o.state = 'pending_approval' and v_key = 'waiting' then return ops.issue(jsonb_build_array('changes', v_key), 'issue.not_allowed'); end if;
    if not v_own and v_key not in ('priority', 'waiting') then return ops.issue(jsonb_build_array('changes', v_key), 'issue.belongs_to_event'); end if;
  end loop;
  -- Health is no type that a person gives or takes here. The marker says it, with the right to do so.
  if p_new ? 'type' then
    if p_new ->> 'type' = 'health' or v_persons <> '{}' then return ops.issue('["changes", "type"]', 'issue.use_health'); end if;
    -- The type would take away what has to show that the item is done.
    if life.item_needs(o.kind, 'open') is not null then return ops.issue('["changes", "type"]', 'issue.not_allowed'); end if;
  end if;
  if p_new ? 'due' and v_due is null and o.repeat_every is not null and p_new -> 'repeats' is distinct from 'null' then return ops.issue('["changes", "due"]', 'issue.due_needed'); end if;
  if p_new ->> 'remind_on' is not null and ((p_new ->> 'remind_on')::date > v_due
      or (p_new ->> 'remind_on')::date < c_today and (p_new ->> 'remind_on')::date is distinct from life.next_reminder(p_item)) then
    return ops.issue('["changes", "remind_on"]', 'issue.out_of_range');
  end if;
  if p_new ->> 'amount' is not null then
    v_amount := (p_new #>> '{amount,amount}')::numeric;
    if v_amount < 0 or v_amount >= 1e14 or v_amount <> round(v_amount, 4) then return ops.issue('["changes", "amount", "amount"]', 'issue.out_of_range'); end if;
  end if;
  if p_new ->> 'waiting' is not null then
    if (p_new #>> '{waiting,since}')::date > c_today then return ops.issue('["changes", "waiting", "since"]', 'issue.date_in_future'); end if;
    if (p_new #>> '{waiting,next_review_on}')::date < c_today and (p_new #>> '{waiting,next_review_on}')::date is distinct from o.next_review_on then
      return ops.issue('["changes", "waiting", "next_review_on"]', 'issue.out_of_range');
    end if;
  end if;
  if p_new ->> 'repeats' is not null and v_due is null then return ops.issue('["changes", "repeats"]', 'issue.due_needed'); end if;
  if p_new ->> 'case' is not null then
    select e.state, ops.marker_key(e.health_subject_id, e.health_also) as persons into c
    from life.event e join knowledge."case" k on k.case_id = e.event_id where e.event_id = (p_new ->> 'case')::uuid and e.kind = 'case';
    if not found then return '{"outcome": "not_found"}'; end if;
    if c.state = 'withdrawn' then return ops.issue('["changes", "case"]', 'issue.withdrawn'); end if;
    if not c.persons <@ v_persons then
      if v_persons <> '{}' and not c.persons && v_persons then return ops.issue('["changes", "case"]', 'issue.two_persons'); end if;
      if not (c.persons || v_persons) <@ ops.full_rights() then return ops.not_changeable('change_item', 'deadline'); end if;
    end if;
  end if;
  return null;
end $$;

-- The next version with the changes of a person. Null when nothing is new.
create function life.correct_item(p_item uuid, p_new jsonb, p_reason text, p_receipt uuid) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o          life.item;
  v_persons  uuid[] := '{}';
  v_person   uuid;
  v_evidence uuid;
  v_set      jsonb := '{}';
  v_action   text;
  v_version  integer;
begin
  if p_new = '{}' then return null; end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  if p_new ->> 'case' is not null then
    v_persons := (select ops.marker_key(e.health_subject_id, e.health_also) from life.event e where e.event_id = (p_new ->> 'case')::uuid);
  end if;
  -- The item concerns the persons of its case. It is marked before it names the case, and its rows with it.
  foreach v_person in array v_persons loop
    if ops.mark_health('life.obligation', p_item, v_person) ->> 'outcome' <> 'done' then raise exception 'item % was not marked', p_item using errcode = '42501'; end if;
  end loop;
  v_evidence := life.item_statement(p_item);
  if p_new ? 'what' then v_set := v_set || jsonb_build_object('title', p_new ->> 'what'); end if;
  if p_new ? 'type' then v_set := v_set || jsonb_build_object('kind', coalesce(p_new ->> 'type', 'follow_up')); end if;
  if p_new ? 'due' then v_set := v_set || jsonb_build_object('due_on', p_new ->> 'due'); end if;
  if p_new ? 'remind_on' then v_set := v_set || jsonb_build_object('remind_on', p_new ->> 'remind_on'); end if;
  if p_new ? 'amount' then v_set := v_set || jsonb_build_object('amount', (p_new #>> '{amount,amount}')::numeric, 'currency', p_new #>> '{amount,currency}'); end if;
  if p_new ? 'priority' then v_set := v_set || jsonb_build_object('priority', p_new ->> 'priority'); end if;
  if p_new ->> 'waiting' is not null then
    v_set := v_set || jsonb_build_object('waiting_on', p_new #>> '{waiting,on}', 'waiting_since', coalesce((p_new #>> '{waiting,since}')::date,
      case when o.waiting_on = p_new #>> '{waiting,on}' then o.waiting_since end, life.today()), 'next_review_on', coalesce((p_new #>> '{waiting,next_review_on}')::date, life.today() + 7));
  elsif p_new ? 'waiting' then
    v_set := v_set || '{"waiting_on": null}';
  end if;
  if p_new ? 'repeats' then
    v_set := v_set || jsonb_build_object('repeat_every', p_new #> '{repeats,every}', 'repeat_unit', p_new #> '{repeats,unit}', 'repeat_from', p_new #> '{repeats,from}',
      'repeat_evidence_id', case when p_new ->> 'repeats' is not null then v_evidence end);
  end if;
  if p_new ? 'case' then v_set := v_set || jsonb_build_object('case_id', p_new ->> 'case'); end if;
  v_action := case when p_new - 'priority' = '{}' then 'priority_changed' when p_new - 'priority' - 'waiting' <> '{}' then 'corrected' when p_new ->> 'waiting' is null then 'not_waiting' else 'waiting' end;
  v_version := life.change_item(p_item, v_set, v_action, p_reason, v_evidence, p_receipt, 'change_item');
  if v_version is null then raise exception 'item % did not change', p_item using errcode = '55000'; end if;
  -- Now the case is a record that the item names, so the marker is taken from it.
  foreach v_person in array v_persons loop perform ops.mark_health('life.obligation', p_item, v_person); end loop;
  return v_version;
end $$;

-- A receipt holds identifiers. The dates and the titles of its answer are read each time, for who may read them.
create function life.item_answer(p_kept jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_kept || jsonb_build_object(
    'next_item', (select jsonb_build_object('id', n.obligation_id, 'due', life.local_day(n.due_on, n.due_at)) from life.item n where n.obligation_id::text = p_kept ->> 'next_item'),
    'next_item_kept', (select jsonb_build_object('id', n.obligation_id, 'due', life.local_day(n.due_on, n.due_at)) from life.item n where n.obligation_id::text = p_kept ->> 'next_item_kept'),
    'ended_changes', '[]'::jsonb,
    'provider_task', (select jsonb_build_object('source_alias', x.task -> 'source_alias', 'title', x.title) from (
      select life.item_provider(o.event_id) as task, (select w.title from life.item_words(o.obligation_id) w) as title from life.item o
      where o.obligation_id::text = p_kept ->> 'id' and p_kept ->> 'disposition' in ('done', 'cancelled', 'withdrawn')) x where x.task is not null))
$$;

create function api.change_item(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'change_item';
  v_action  constant text := p ->> 'action';
  v_receipt constant uuid := gen_random_uuid();
  v_earlier jsonb;
  v_id      uuid;
  o         life.item;
  v_open    boolean;
  v_needs   text;
  v_new     jsonb;
  v_answer  jsonb;
  v_similar jsonb;
  v_other   record;
  v_version integer;
  v_done    jsonb := '{}';
  v_kept    jsonb;
  v_evidence uuid;
begin
  perform access.require_route('rest:changeItem');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_set(v_earlier, '{data}', life.item_answer(v_earlier -> 'data')); end if;
  select x.obligation_id into v_id from life.item x where x.obligation_id::text = p ->> 'id';
  if not found then return '{"outcome": "not_found"}'; end if;
  perform 1 from life.obligation x where x.obligation_id = v_id for update;
  if not found then return ops.not_changeable(c_operation, 'deadline'); end if;
  select * into strict o from life.item x where x.obligation_id = v_id;
  if o.row_version <> (p ->> 'expected_version')::integer then
    return ops.stale(o.row_version, jsonb_build_object('state', case o.state when 'pending_approval' then 'open' else o.state end, 'due', coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at))));
  end if;
  if o.state = 'withdrawn' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  v_open := o.state in ('open', 'waiting', 'pending_approval');
  v_needs := case when v_open then life.item_needs(o.kind, o.state) end;
  -- An item that was said in an AI client counts at once from part C of this step on. Until then there is nothing to confirm.
  if v_action = 'confirm' or o.kind = 'writeback' and v_action = 'reopen' then return ops.issue('["action"]', 'issue.not_allowed'); end if;
  if v_action in ('correct', 'done', 'cancel') and not v_open then return ops.issue('["action"]', 'issue.item_closed'); end if;
  if v_needs is not null and (v_action = 'done' or v_action in ('cancel', 'withdraw') and v_needs in ('pending_writeback', 'decision')) then
    return ops.issue('["action"]', 'issue.other_evidence_needed');
  end if;

  if v_action = 'correct' then
    v_new := life.new_changes(v_id, p -> 'changes');
    v_answer := life.refuse_changes(v_id, v_new);
    if v_answer is not null then return v_answer; end if;
    if v_new ? 'what' then
      v_similar := life.similar_items(v_new ->> 'what', v_id, ops.marker_key(o.health_subject_id, o.health_also));
      if exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
        return ops.stale(o.row_version, jsonb_build_object('similar', v_similar));
      end if;
    end if;
    v_version := coalesce(life.correct_item(v_id, v_new, p ->> 'reason', v_receipt), o.row_version);
  elsif v_action = 'done' then
    if (p ->> 'done_on')::date > life.today() then return ops.issue('["done_on"]', 'issue.date_in_future'); end if;
    v_done := life.end_item(v_id, 'done', (p ->> 'done_on')::date, p ->> 'note', life.item_statement(v_id), v_receipt, c_operation, true);
  elsif v_action = 'cancel' then
    if o.repeat_every is not null and p ->> 'scope' is null then return ops.issue('["scope"]', 'issue.scope_needed'); end if;
    if o.repeat_every is null and p ->> 'scope' is not null then return ops.issue('["scope"]', 'issue.not_allowed'); end if;
    v_done := life.end_item(v_id, 'cancelled', null, p ->> 'reason', life.item_statement(v_id), v_receipt, c_operation, p ->> 'scope' is distinct from 'all');
  elsif v_action = 'reopen' then
    if v_open then return ops.issue('["action"]', 'issue.item_open'); end if;
    select x.obligation_id, (select w.title from life.item_words(x.obligation_id) w) as title into v_other from life.item x
    where x.event_id = o.event_id and x.obligation_id <> v_id and x.state in ('open', 'waiting', 'pending_approval');
    if found then return ops.stale(o.row_version, jsonb_build_object('open_item', jsonb_build_object('id', v_other.obligation_id, 'title', v_other.title))); end if;
    v_evidence := life.item_statement(v_id);
    v_done := life.reopen_item(v_id, v_evidence, v_receipt, c_operation);
    v_kept := life.take_back_next(v_id, v_evidence, v_receipt, c_operation);
  elsif v_action = 'withdraw' then
    if not life.item_own(v_id) then return ops.issue('["action"]', 'issue.belongs_to_event'); end if;
    v_version := life.withdraw_item(v_id, p ->> 'reason', life.item_statement(v_id), v_receipt, c_operation);
  else
    raise exception 'unknown action of an item' using errcode = '22023';
  end if;
  v_version := coalesce(v_version, (v_done ->> 'row_version')::integer);
  if v_version is null then raise exception 'item % was not changed: %', v_id, v_done ->> 'outcome' using errcode = '55000'; end if;
  v_answer := ops.keep_receipt(c_operation, p, v_receipt, 'committed', jsonb_build_object('id', v_id, 'row_version', v_version,
    'disposition', case v_action when 'correct' then 'corrected' when 'done' then 'done' when 'cancel' then 'cancelled' when 'reopen' then 'reopened' else 'withdrawn' end,
    'next_item', case when v_done ->> 'no_next_item' is null then v_done #> '{next_item,id}' end, 'no_next_item', v_done -> 'no_next_item', 'next_item_kept', v_kept -> 'id'),
    (select x.health_subject_id from life.item x where x.obligation_id = v_id));
  return jsonb_set(v_answer, '{data}', life.item_answer(v_answer -> 'data'));
end $$;
grant execute on function api.change_item(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- GET /session names the providers with which the account signs in, and no identifier of them
------------------------------------------------------------------------------------------------------------------------

grant create on schema api to aidar_ctx;
grant execute on function ops.swap_text(regprocedure, text, text) to aidar_ctx;
set local role aidar_ctx;
select ops.swap_text('api.get_session(jsonb)', $q$      'capabilities', '{}'::jsonb) || coalesce$q$,
  $q$      'sign_in_with', (select coalesce(jsonb_agg(distinct x.provider order by x.provider), '[]') from (
          select case when i.issuer = 'https://accounts.google.com' then 'google' when i.issuer like 'https://login.microsoftonline.com/%' then 'microsoft' end as provider
          from access.identity i where i.account_id = m.account_id) x where x.provider is not null),
      'capabilities', '{}'::jsonb) || coalesce$q$);
set local role aidar_ddl;
revoke create on schema api from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- POST /records/{kind}/{id}/health-marker (API 05C, Data Design 05, When a marker is set later)
------------------------------------------------------------------------------------------------------------------------

-- The kind under which a person knows this row, or null when it is a part of another record: an event that was made for an item
-- is its item, and the row of a case is its event.
create function life.record_kind(p_table text, p_id uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case p_table when 'life.event' then (select case when e.for_item_id is not null then null when e.kind = 'case' then 'case' else 'event' end from life.event e where e.event_id = p_id)
    else (select k.kind from life.marked_kinds() k where k.table_name = p_table) end
$$;
-- One record of a kind, as the caller may read it.
create function life.find_record(p_kind text, p_id text) returns table (table_name regclass, id uuid, row_version integer, persons uuid[])
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare v_table regclass;
begin
  select k.table_name::regclass into strict v_table from life.marked_kinds() k where k.kind = p_kind;
  return query execute format('select $1, t.%1$I, t.row_version, ops.marker_key(t.health_subject_id, t.health_also) from %2$s t where t.%1$I::text = $2 and life.record_kind($3, t.%1$I) = $4',
    ops.key_column(v_table), v_table) using v_table, p_id, ops.full_name(v_table), p_kind;
end $$;
-- The words by which a person knows a record, for somebody who chooses among marked ones and holds the rights for them.
create function life.record_title(p_kind text, p_id uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when p_kind in ('event', 'case') then (select v.title from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_id)
    when p_kind = 'case_experience' then (select life.record_title('case', x.case_id) from knowledge.experience x where x.experience_id = p_id)
    when p_kind = 'deadline' then (select o.title from life.item o where o.obligation_id = p_id)
    when p_kind = 'expense' then (select x.description from life.expense x where x.expense_id = p_id)
    when p_kind = 'odometer' then (select concat_ws(' ', x.km, 'km', x.read_on) from life.odometer_reading x where x.reading_id = p_id)
    when p_kind = 'points_balance' then (select x.program from life.reward_statement x where x.reward_statement_id = p_id)
    when p_kind = 'membership' then (select x.program from life.membership_plan x where x.membership_plan_id = p_id)
    when p_kind = 'contact' then (select x.name from life.contact x where x.contact_id = p_id)
    when p_kind = 'contract' then (select concat_ws(', ', x.counterparty, x.subject_matter) from life.contract x where x.contract_id = p_id)
    when p_kind = 'invoice' then (select concat_ws(', ', x.counterparty, x.invoice_number) from life.invoice x where x.invoice_id = p_id)
    when p_kind = 'vehicle' then (select concat_ws(' ', x.make, x.model, x.model_year) from life.vehicle x where x.vehicle_id = p_id)
    when p_kind = 'trip_purpose' then (select concat_ws(', ', x.starts_on, x.destination, x.purpose) from life.trip x where x.trip_id = p_id) end
$$;
-- The approved changes of a record that no provider has yet. Their text was made before the marker.
create function life.unwritten_changes(p_kind text, p_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('proposal', x.proposal_id, 'text', x.title) order by x.since, x.proposal_id), '[]') from (
    select c.proposal_id, r.title, min(c.since) as since from life.open_change c join life.proposal p using (proposal_id)
      join life.proposal_revision r on r.proposal_id = c.proposal_id and r.revision_no = c.revision_no
    where (p.record_kind = p_kind and p.record_id = p_id or p.event_id = case when p_kind in ('event', 'case') then p_id when p_kind = 'deadline' then (select o.event_id from life.item o where o.obligation_id = p_id) end)
    group by 1, 2 order by since, c.proposal_id limit 50) x
$$;
-- The answer with what its receipt does not hold. case: where an experience is read, for the address of the answer.
create function life.marker_answer(p_answer jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_answer || jsonb_build_object('case', (select x.case_id from knowledge.experience x where k.kept ->> 'kind' = 'case_experience' and x.experience_id::text = k.kept ->> 'id'),
    'data', k.kept || jsonb_build_object(
      'unwritten', case when k.kept -> 'left' = 'null' then life.unwritten_changes(k.kept ->> 'kind', (k.kept ->> 'id')::uuid) else '[]' end,
      'left', case when k.kept -> 'left' <> 'null' then jsonb_set(k.kept -> 'left', '{rows}', (
        select coalesce(jsonb_agg(r.value || jsonb_build_object('title', case when r.lost then '{"neutral_key": "title.source_unavailable"}' else jsonb_build_object('text', r.title) end)
          order by r.ordinality), '[]')
        from (select x.value, x.ordinality, life.record_title(x.value ->> 'kind', (x.value ->> 'id')::uuid) as title,
            case x.value ->> 'kind' when 'deadline' then life.item_withheld((x.value ->> 'id')::uuid) when 'event' then life.event_withheld((x.value ->> 'id')::uuid) else false end as lost
          from jsonb_array_elements(k.kept #> '{left,rows}') with ordinality x) r
        where r.title is not null)) end))
  from (select p_answer -> 'data' as kept) k
$$;

-- Takes the person from the record and from the rows that the person named with it. A row that another one of them still names
-- waits for that one. A refusal of any row raises it as the detail of AD409, so that nothing of the others stays.
create function life.clear_records(p_kind text, p_id uuid, p_subject uuid, p_rows jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_wait  jsonb;
  v_after jsonb;
  v_rows  jsonb := '[]';
  v_one   jsonb;
  v_path  jsonb;
  w       jsonb;
  r       record;
begin
  v_wait := (select jsonb_build_array(jsonb_build_object('kind', p_kind, 'id', p_id)) || coalesce(jsonb_agg(x.value || jsonb_build_object('no', x.ordinality - 1) order by x.ordinality), '[]')
    from jsonb_array_elements(p_rows) with ordinality x);
  loop
    v_after := '[]';
    for w in select value from jsonb_array_elements(v_wait) loop
      select * into strict r from life.find_record(w ->> 'kind', w ->> 'id');
      v_one := ops.clear_health(r.table_name, r.id, p_subject);
      if v_one ->> 'outcome' = 'done' then
        perform life.keep_marked(r.table_name, r.id, p_receipt, null);
        perform ops.audit('set_health_marker', w ->> 'kind', r.id, 'committed', 'classified', p_subject);
        v_rows := v_rows || (v_one -> 'rows');
      elsif v_one ->> 'outcome' = 'still_named' and w ? 'no' then
        v_after := v_after || w;
      else
        v_path := case when w ? 'no' then jsonb_build_array('rows', w -> 'no') else '["subject"]' end;
        raise exception 'the marker stays' using errcode = 'AD409',
          detail = case when v_one ->> 'outcome' in ('still_named', 'not_marked') then ops.issue(v_path, 'issue.' || (v_one ->> 'outcome')) else v_one end::text;
      end if;
    end loop;
    exit when v_after = '[]';
    if jsonb_array_length(v_after) = jsonb_array_length(v_wait) then
      raise exception 'the marker stays' using errcode = 'AD409', detail = ops.issue(jsonb_build_array('rows', v_after #> '{0,no}'), 'issue.still_named')::text;
    end if;
    v_wait := v_after;
  end loop;
  return v_rows;
end $$;

create function api.set_health_marker(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'set_health_marker';
  v_kind    constant text := p ->> 'kind';
  v_subject constant uuid := (p ->> 'subject')::uuid;
  v_rows    constant jsonb := coalesce(p -> 'rows', '[]');
  v_receipt constant uuid := gen_random_uuid();
  v_answer  jsonb;
  r         record;
  x         record;
  v_left    jsonb;
  v_marked  integer := 0;
  v_held    integer;
begin
  perform access.require_route('rest:setHealthMarker');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return life.marker_answer(v_answer); end if;
  select * into r from life.find_record(v_kind, p ->> 'id');
  if not found then return '{"outcome": "not_found"}'; end if;
  execute format('select 1 from %s t where t.%I = $1 for update', r.table_name, ops.key_column(r.table_name)) using r.id;
  get diagnostics v_held = row_count;
  if v_held = 0 then return ops.not_changeable(c_operation, v_kind); end if;
  select * into strict r from life.find_record(v_kind, p ->> 'id');
  if r.row_version <> (p ->> 'expected_version')::integer then return ops.stale(r.row_version, '{}'); end if;
  -- The changes that wait to be written are one row for the whole workspace, and it says nothing about anybody.
  if v_kind = 'deadline' and exists (select 1 from life.item o where o.obligation_id = r.id and o.kind = 'writeback') then return ops.issue('["id"]', 'issue.not_allowed'); end if;

  if p ->> 'action' = 'set' then
    v_answer := ops.mark_health(r.table_name, r.id, v_subject, true);
    if v_answer ->> 'outcome' <> 'done' then return ops.not_changeable(c_operation, v_kind); end if;
    if ops.ids_in(v_answer -> 'persons') <> r.persons then perform life.keep_marked(r.table_name, r.id, v_receipt, null); end if;
    perform ops.audit(c_operation, v_kind, r.id, 'committed', 'classified', v_subject);
    select count(*) into v_marked from (select distinct life.record_kind(q.value ->> 'table', (q.value ->> 'id')::uuid) as kind, q.value ->> 'id' as id from jsonb_array_elements(v_answer -> 'rows') q) y
    where y.kind is not null;
  else
    for x in select q.value, f.row_version from jsonb_array_elements(v_rows) q left join lateral life.find_record(q.value ->> 'kind', q.value ->> 'id') f on true loop
      if x.row_version is null then return '{"outcome": "not_found"}'; end if;
      if x.row_version <> (x.value ->> 'version')::integer then return ops.stale(r.row_version, '{}'); end if;
    end loop;
    begin
      v_answer := life.clear_records(v_kind, r.id, v_subject, v_rows, v_receipt);
    exception when sqlstate 'AD409' then
      get stacked diagnostics v_answer = pg_exception_detail;
      return case v_answer ->> 'outcome' when 'denied' then ops.not_changeable(c_operation, v_kind) else v_answer end;
    end;
    -- Some of these rows were cleared after the first answer named them.
    with q as (
      select distinct a.value ->> 'table' as name, (a.value ->> 'id')::uuid as id from jsonb_array_elements(v_answer) a), named as (
      select life.record_kind(q.name, q.id) as kind, q.id from q where q.id <> r.id and v_subject = any ((ops.marker_at(q.name, access.ctx_tenant(), q.id)).persons)), held as (
      select n.kind, n.id, f.row_version as version, row_number() over (order by n.kind, n.id) as no from named n cross join lateral life.find_record(n.kind, n.id::text) f where n.kind is not null)
    select jsonb_build_object('total', count(*), 'rows', coalesce(jsonb_agg(jsonb_build_object('kind', h.kind, 'id', h.id, 'version', h.version) order by h.no) filter (where h.no <= 50), '[]')) into v_left from held h;
  end if;
  select * into strict r from life.find_record(v_kind, p ->> 'id');
  return life.marker_answer(ops.keep_receipt(c_operation, p, v_receipt, 'committed',
    jsonb_build_object('kind', v_kind, 'id', r.id, 'row_version', r.row_version, 'persons', to_jsonb(r.persons), 'marked', v_marked, 'left', v_left), v_subject));
end $$;
grant execute on function api.set_health_marker(jsonb) to aidar_app;

grant execute on function life.marked_kinds(), life.keep_marked(regclass, uuid, uuid, text), life.plain_name(text), life.alike(text, text, real), life.name_threshold(),
  life.item_support(uuid), life.case_title(text, uuid[]), life.similar_items(text, uuid, uuid[]), life.date_types(), life.date_type(text, text, boolean),
  life.entry_day(text, life.event_version, text), life.task_set(timestamptz), life.person_label(uuid[]), life.item_provider(uuid), life.one_amount(uuid),
  life.reminder_days(uuid, uuid, date, date), life.possibly_same(uuid, date, uuid[]), life.item_row(uuid, timestamptz), life.date_row(uuid, timestamptz), life.version_facts(jsonb),
  life.item_versions(uuid, boolean, boolean), life.item_own(uuid), life.item_steps(uuid), life.item_statement(uuid),
  life.new_changes(uuid, jsonb), life.refuse_changes(uuid, jsonb), life.correct_item(uuid, jsonb, text, uuid), life.item_answer(jsonb),
  life.record_kind(text, uuid), life.find_record(text, text), life.record_title(text, uuid), life.unwritten_changes(text, uuid), life.marker_answer(jsonb),
  life.clear_records(text, uuid, uuid, jsonb, uuid), ops.full_rights(), ops.full_name(regclass) to aidar_app;
drop function ops.swap_text(regprocedure, text, text);
