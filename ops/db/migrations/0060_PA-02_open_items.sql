-- PA-02: an open item has a life of its own (Data Design 09, State of an open item, and The case and the event of an open
-- item; 08, When a later document names the next date). BRD ACT-01, ACT-02, ACT-05, DATE-01.
--
-- The functions are the one way to write an item, a reminder of it and its versions. Routes call them for a person, and the
-- reports of an operator for a client. They check no right of the caller, apart from what the row policies check.

------------------------------------------------------------------------------------------------------------------------
-- The columns
------------------------------------------------------------------------------------------------------------------------

alter table life.obligation drop constraint obligation_state_check,
  add constraint obligation_state_check check (state in ('open', 'waiting', 'pending_approval', 'done', 'cancelled', 'withdrawn')),
  add column amount numeric(18, 4) check (amount >= 0),
  add column currency text check (currency ~ '^[A-Z]{3}$'),
  add constraint amount_with_currency check ((amount is null) = (currency is null)),
  -- The item that stands for the same task now (08, Reading a task list, rule 4).
  add column replaced_by_id uuid, add foreign key (tenant_id, replaced_by_id) references life.obligation;
create index obligation_replaced on life.obligation (tenant_id, replaced_by_id) where replaced_by_id is not null;
create index obligation_case on life.obligation (tenant_id, case_id) where case_id is not null;
-- A next item that was withdrawn is no longer the one next item.
drop index life.obligation_next;
create unique index obligation_next on life.obligation (tenant_id, previous_id) where previous_id is not null and state <> 'withdrawn';
select ops.open_columns('life.obligation', '{amount,currency,replaced_by_id}');
grant select (amount, currency, replaced_by_id), update (kind, event_id, beside_event_id, case_id, amount, currency, priority, done_on, previous_id, replaced_by_id,
  repeat_every, repeat_unit, repeat_from, repeat_anchor, repeat_evidence_id) on life.obligation to aidar_app;
select ops.open_to_closure('life.obligation');
drop trigger take_marker on life.obligation;
drop policy marker_read on life.obligation;
drop policy marker_write on life.obligation;
select ops.set_marker_path('life.obligation', '{"form": "keeps", "refs": ["event_id", "case_id", "beside_event_id", "previous_id", "repeat_evidence_id", "replaced_by_id"],
  "not": {"closure_evidence_id": "what closed it. The row holds the state only"}}');

-- A reminder belongs to one value of the date. Its day is so many days before it.
alter table life.reminder add column for_date date;
select ops.open_columns('life.reminder', '{for_date}');
grant select (for_date), insert (state), update (for_date, lead_days) on life.reminder to aidar_app;
alter table life.reminder no force row level security;
alter table life.obligation no force row level security;
alter table life.event no force row level security;
alter table life.event_version no force row level security;
with day as (
  select r.tenant_id, r.reminder_id, r.lead_days, coalesce(r.remind_on, (r.remind_at at time zone t.zone)::date) as day,
    case when r.obligation_id is null then coalesce(v.due_on, (v.starts_at at time zone t.zone)::date) else coalesce(o.due_on, (o.due_at at time zone t.zone)::date) end as due
  from life.reminder r join access.tenant t on t.tenant_id = r.tenant_id
  left join life.obligation o on o.tenant_id = r.tenant_id and o.obligation_id = r.obligation_id
  left join life.event e on e.tenant_id = r.tenant_id and e.event_id = r.event_id
  left join life.event_version v on v.tenant_id = e.tenant_id and v.event_id = e.event_id and v.version_no = e.row_version
), once as (
  select d.*, row_number() over (partition by d.tenant_id, r.obligation_id, r.event_id, d.due, d.day order by r.state, r.reminder_id) as n
  from day d join life.reminder r on r.tenant_id = d.tenant_id and r.reminder_id = d.reminder_id
)
update life.reminder r set for_date = x.due, lead_days = case when x.due >= x.day then x.due - x.day end
from once x where x.tenant_id = r.tenant_id and x.reminder_id = r.reminder_id and x.due is not null and x.n = 1;
alter table life.reminder force row level security;
alter table life.obligation force row level security;
alter table life.event force row level security;
alter table life.event_version force row level security;
-- One without for_date is of a record without a date, or a second one for a day that has one already.
create unique index reminder_once on life.reminder (tenant_id, coalesce(obligation_id, event_id), for_date, lead_days) nulls not distinct where for_date is not null;

-- One call can write up to 100 items, and its receipt names them all. So the receipt may come last.
do $$
declare r record;
begin
  for r in select c.conrelid::regclass as tbl, c.conname from pg_constraint c where c.contype = 'f' and c.confrelid = 'ops.receipt'::regclass
      and c.conrelid in ('life.event_version'::regclass, 'life.event_evidence'::regclass, 'life.obligation'::regclass, 'life.record_version'::regclass,
        'life.proposal'::regclass, 'life.proposal_decision'::regclass, 'life.effect'::regclass, 'life.effect_check'::regclass, 'source.source_event'::regclass) loop
    execute format('alter table %s alter constraint %I deferrable initially deferred', r.tbl, r.conname);
  end loop;
end $$;

-- What an item says, as every function reads it. beside_event_id is no part of it: no answer shows that column.
create view life.item with (security_invoker = true, security_barrier = true) as
  select o.tenant_id, o.obligation_id, o.event_id, o.case_id, o.domain, o.kind, o.service_code, o.title, o.state, o.due_at, o.due_on, o.amount, o.currency,
    o.priority, o.waiting_on, o.waiting_since, o.next_review_on, o.last_check_at, o.done_on, o.closure_evidence_id, o.repeat_every, o.repeat_unit,
    o.repeat_from, o.repeat_anchor, o.repeat_evidence_id, o.previous_id, o.replaced_by_id, o.row_version, o.created_at, o.health_subject_id, o.health_also
  from life.obligation o;
grant select on life.item to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The marker of an item that names another row later
------------------------------------------------------------------------------------------------------------------------

-- The next item has the marker of the one before it, and how it came to it (Data Design 09, State of an open item, rule 6).
create function life.take_previous() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  select o.health_taken into new.health_taken from life.obligation o where o.tenant_id = new.tenant_id and o.obligation_id = new.previous_id
    and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(new.health_subject_id, new.health_also);
  new.health_taken := coalesce(new.health_taken, true);
  return new;
end $$;
grant execute on function life.take_previous() to aidar_app;
create trigger take_previous before insert on life.obligation for each row when (new.previous_id is not null) execute function life.take_previous();

-- An update passes by take_marker. So a row that an item names later must concern nobody whom the item does not name. The
-- caller marks the item first (ops.mark_health). What another item with the same marker, or with less, names already can be
-- handed on, also by a client that may not read a case.
create function life.check_named() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_own constant uuid[] := ops.marker_key(new.health_subject_id, new.health_also);
  r record;
begin
  for r in select x.name, x.col, x.id from (values ('life.event', 'event_id', new.event_id, old.event_id), ('knowledge.case', 'case_id', new.case_id, old.case_id),
      ('life.obligation', 'previous_id', new.previous_id, old.previous_id), ('life.obligation', 'replaced_by_id', new.replaced_by_id, old.replaced_by_id),
      ('source.evidence', 'repeat_evidence_id', new.repeat_evidence_id, old.repeat_evidence_id)) x (name, col, id, was) where x.id is not null and x.id is distinct from x.was loop
    if (ops.marker_at(r.name, new.tenant_id, r.id)).persons <@ c_own is not true and not exists (select 1 from life.obligation o
        where o.tenant_id = new.tenant_id and o.obligation_id <> new.obligation_id and ops.marker_key(o.health_subject_id, o.health_also) <@ c_own
          and r.id = case r.col when 'case_id' then o.case_id when 'repeat_evidence_id' then o.repeat_evidence_id end) then
      raise exception 'an item names a row of % that is marked for somebody else', r.name using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
grant execute on function life.check_named() to aidar_app;
create trigger check_named before update of event_id, case_id, previous_id, replaced_by_id, repeat_evidence_id on life.obligation for each row
  when (current_user = 'aidar_app') execute function life.check_named();

------------------------------------------------------------------------------------------------------------------------
-- Dates
------------------------------------------------------------------------------------------------------------------------

create function life.local_day(p_on date, p_at timestamptz) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(p_on, (p_at at time zone access.ctx_zone())::date)
$$;
create function life.today() returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select (ops.clock_now() at time zone access.ctx_zone())::date
$$;

-- One step after a day. A month without that day takes its last one, and p_day holds again for the next step.
create function life.next_date(p_from date, p_every integer, p_unit text, p_day integer) returns date
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_unit when 'day' then p_from + p_every when 'week' then p_from + 7 * p_every
    else (select m.first + least(p_day, extract(day from m.first + interval '1 month' - interval '1 day')::integer) - 1
      from (select (date_trunc('month', p_from::timestamp) + make_interval(months => p_every * case p_unit when 'year' then 12 else 1 end))::date as first) m) end
$$;

-- What is missing when the word of a person is not enough (State of an open item, rule 2).
create function life.item_needs(p_kind text, p_state text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_state = 'pending_approval' then 'decision' when p_kind = 'vehicle_care' then 'vehicle_care' when p_kind = 'invoice' then 'settlement'
    when p_kind = 'writeback' then 'pending_writeback' end
$$;

------------------------------------------------------------------------------------------------------------------------
-- Reminders
------------------------------------------------------------------------------------------------------------------------

-- active: it stands. done: it was sent, its day had passed when it was made, or its item ended. cancelled: another date or
-- another day took its place. So the rows that are not cancelled say how many days before the date the person is reminded.

-- The record has another date now, or none. An open reminder for the earlier date ends, and the new date gets one of its own,
-- as many days before, when that day is not past. The same date again finds its row: one that was sent stays sent.
create function life.move_reminders(p_item uuid, p_event uuid, p_now date) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_zone  constant text := access.ctx_zone();
  c_today constant date := life.today();
  v_day   date;
  r       record;
begin
  for r in select x.reminder_id, x.obligation_id, x.event_id, x.for_date, x.lead_days, x.state, x.remind_at, life.local_day(x.remind_on, x.remind_at) as day
      from life.reminder x where (x.obligation_id = p_item or x.event_id = p_event) and x.state <> 'cancelled' and (x.for_date is null or x.for_date is distinct from p_now)
      order by x.state, x.for_date desc nulls last, x.reminder_id for update loop
    if p_now is null or r.lead_days is null then
      -- Nobody said how many days before, so the day itself stands.
      if r.state = 'active' then
        update life.reminder x set for_date = p_now, lead_days = case when p_now >= r.day then p_now - r.day end
        where x.reminder_id = r.reminder_id and not exists (select 1 from life.reminder y where y.reminder_id <> x.reminder_id and y.for_date = p_now
          and (y.obligation_id = p_item or y.event_id = p_event) and y.lead_days is not distinct from case when p_now >= r.day then p_now - r.day end);
        if not found then update life.reminder x set state = 'cancelled' where x.reminder_id = r.reminder_id; end if;
      end if;
      continue;
    end if;
    v_day := p_now - r.lead_days;
    insert into life.reminder as x (tenant_id, reminder_id, obligation_id, event_id, for_date, lead_days, remind_on, remind_at, state)
    values (access.ctx_tenant(), gen_random_uuid(), r.obligation_id, r.event_id, p_now, r.lead_days, case when r.remind_at is null then v_day end,
      case when r.remind_at is not null then (v_day + (r.remind_at at time zone c_zone)::time) at time zone c_zone end, case when v_day >= c_today then 'active' else 'done' end)
    on conflict (tenant_id, coalesce(obligation_id, event_id), for_date, lead_days) where for_date is not null
    do update set state = excluded.state where x.state = 'cancelled';
    if r.state = 'active' then update life.reminder x set state = 'cancelled' where x.reminder_id = r.reminder_id; end if;
  end loop;
end $$;

-- A person names the day, or none. It takes the place of every other reminder of the item.
create function life.set_reminder(p_item uuid, p_due date, p_day date) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_lead  integer := case when p_due >= p_day then p_due - p_day end;
  v_state text := case when p_day >= life.today() then 'active' else 'done' end;
  v_id    uuid;
begin
  if p_day is not null then
    select x.reminder_id into v_id from life.reminder x where x.obligation_id = p_item and x.for_date is not distinct from p_due and life.local_day(x.remind_on, x.remind_at) = p_day
    order by x.state, x.reminder_id limit 1 for update;
  end if;
  update life.reminder x set state = 'cancelled' where x.obligation_id = p_item and x.state <> 'cancelled' and x.reminder_id is distinct from v_id;
  if v_id is not null then
    update life.reminder x set state = v_state where x.reminder_id = v_id and x.state <> v_state;
  elsif p_day is not null then
    insert into life.reminder (tenant_id, reminder_id, obligation_id, for_date, lead_days, remind_on, state)
    values (access.ctx_tenant(), gen_random_uuid(), p_item, p_due, v_lead, p_day, v_state);
  end if;
end $$;

-- Another item is reminded as many days before its own date as this one.
create function life.copy_reminders(p_from uuid, p_to uuid, p_due date) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into life.reminder (tenant_id, reminder_id, obligation_id, for_date, lead_days, remind_on, remind_at, state)
  select access.ctx_tenant(), gen_random_uuid(), p_to, p_due, l.lead_days, case when l.time is null then p_due - l.lead_days end,
    (p_due - l.lead_days + l.time) at time zone access.ctx_zone(), case when p_due - l.lead_days >= life.today() then 'active' else 'done' end
  from (select r.lead_days, min((r.remind_at at time zone access.ctx_zone())::time) as time from life.reminder r
    where r.obligation_id = p_from and r.state <> 'cancelled' and r.lead_days is not null group by 1) l
  where p_due is not null
$$;

create function life.next_reminder(p_item uuid) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select min(life.local_day(r.remind_on, r.remind_at)) from life.reminder r where r.obligation_id = p_item and r.state = 'active'
$$;

------------------------------------------------------------------------------------------------------------------------
-- Versions, the event made for an item, and the log
------------------------------------------------------------------------------------------------------------------------

-- One version of an item holds its values and its next reminder. 'found' is what it said before its first change, when nobody
-- had kept that.
create function life.keep_item(p_item uuid, p_action text, p_reason text, p_evidence uuid, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_row jsonb;
begin
  execute format('select %s from life.obligation t where t.obligation_id = $1', ops.row_json('life.obligation')) into strict v_row using p_item;
  insert into life.record_version (tenant_id, record_kind, record_id, version_no, action, fields, reason, evidence_id, actor, actor_kind, receipt_id, health_subject_id, health_also)
  select access.ctx_tenant(), 'deadline', p_item, r.row_version, p_action,
    (select jsonb_object_agg(f.key, f.value) from jsonb_each(v_row || jsonb_build_object('remind_on', life.next_reminder(p_item))) f
     where f.key = 'remind_on' or f.key = any (ops.record_columns('life.obligation', '{row_version,evidence_id}'))),
    p_reason, p_evidence, access.ctx_actor(), access.ctx_kind(), p_receipt, r.health_subject_id, r.health_also
  from jsonb_to_record(v_row) r(row_version integer, health_subject_id uuid, health_also uuid[]);
end $$;
create function life.keep_first(p_item uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  if not exists (select 1 from life.obligation o join life.record_version v on v.record_kind = 'deadline' and v.record_id = o.obligation_id and v.version_no = o.row_version
                 where o.obligation_id = p_item) then
    perform life.keep_item(p_item, 'found', null, null, null);
  end if;
end $$;

-- The event that was made for an item holds its text and its times, and is no entry of its own (rules 3 and 4).
create function life.item_fields(o life.item) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when o.due_at is null then '{}'::jsonb else jsonb_build_object('due_at', o.due_at) end
$$;
create function life.write_item_event(p_item uuid, p_change text, p_evidence uuid, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o         life.item;
  v_event   uuid;
  v_version integer;
  v_state   text;
begin
  select * into strict o from life.item x where x.obligation_id = p_item;
  v_state := case when o.state = 'withdrawn' then 'withdrawn' else 'confirmed' end;
  update life.event e set state = v_state, row_version = e.row_version + 1 where e.for_item_id = p_item returning e.event_id, e.row_version into v_event, v_version;
  if not found then return; end if;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, due_on, fields, change_key, actor, actor_kind, receipt_id)
  values (access.ctx_tenant(), v_event, v_version, o.title, v_state, life.local_day(o.due_on, o.due_at), life.item_fields(o), p_change, access.ctx_actor(), access.ctx_kind(), p_receipt);
  if p_evidence is not null and not exists (select 1 from life.event_evidence x where x.event_id = v_event and x.evidence_id = p_evidence) then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), v_event, p_evidence, 'support', p_receipt);
  end if;
end $$;

-- A change of an item, as the log of the day and the audit keep it.
create function life.say_change(p_item uuid, p_action text, p_occurred timestamptz, p_operation text) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare o record;
begin
  select x.row_version, x.health_subject_id into strict o from life.item x where x.obligation_id = p_item;
  perform report.log_change('obligation', p_item, o.row_version, 'item.' || p_action, p_occurred, o.health_subject_id);
  if p_operation is not null then perform ops.audit(p_operation, 'deadline', p_item, 'committed', p_action, o.health_subject_id); end if;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Making an item
------------------------------------------------------------------------------------------------------------------------

-- p_values: title, kind, domain, service_code, due_on or due_at, remind_on, amount, currency, priority, waiting_on, waiting_since,
-- next_review_on, case_id, event_id, previous_id, repeat_every, repeat_unit, repeat_from, repeat_evidence_id, and quiet, which
-- leaves out the log line. Without remind_on there is no reminder. p_receipt may name a receipt that the same transaction
-- writes later.
create function life.make_item(p_values jsonb, p_marker uuid[], p_evidence uuid, p_receipt uuid) returns uuid
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_marker constant uuid[] := ops.marker_key(null, p_marker);
  v_id     uuid := gen_random_uuid();
  v_beside uuid;
  v_due    date;
  v record;
begin
  perform ops.require_columns('life.obligation', p_values, '{title,kind,domain,service_code,due_on,due_at,remind_on,amount,currency,priority,waiting_on,waiting_since,next_review_on,case_id,event_id,previous_id,repeat_every,repeat_unit,repeat_from,repeat_evidence_id,quiet}');
  select * into v from jsonb_to_record(p_values) x(title text, kind text, domain text, service_code text, due_on date, due_at timestamptz, remind_on date, amount numeric, currency text,
    priority text, waiting_on text, waiting_since date, next_review_on date, case_id uuid, event_id uuid, previous_id uuid, repeat_every integer, repeat_unit text, repeat_from text,
    repeat_evidence_id uuid, quiet boolean);
  v_due := life.local_day(v.due_on, v.due_at);
  for i in 1..2 loop
    insert into life.obligation (tenant_id, obligation_id, event_id, beside_event_id, case_id, domain, kind, service_code, title, state, due_on, due_at, amount, currency, priority,
      waiting_on, waiting_since, next_review_on, repeat_every, repeat_unit, repeat_from, repeat_anchor, repeat_evidence_id, previous_id, created_by_receipt, health_subject_id, health_also)
    values (access.ctx_tenant(), v_id, v.event_id, v_beside, v.case_id, case when c_marker <> '{}' then 'health' else coalesce(v.domain, 'personal') end, coalesce(v.kind, 'follow_up'),
      v.service_code, v.title, case when v.waiting_on is null then 'open' else 'waiting' end, v.due_on, v.due_at, v.amount, v.currency, v.priority,
      v.waiting_on, case when v.waiting_on is not null then coalesce(v.waiting_since, life.today()) end, v.next_review_on,
      v.repeat_every, v.repeat_unit, v.repeat_from, case when v.repeat_every is not null then v_due end,
      case when v.repeat_every is not null then coalesce(v.repeat_evidence_id, p_evidence) end, v.previous_id, p_receipt, c_marker[1], nullif(c_marker[2:], '{}'))
    on conflict (tenant_id, event_id) where event_id is not null and state in ('open', 'waiting', 'pending_approval') do nothing;
    exit when found;
    -- An open item of this event exists. When the caller may read it, they had to ask for it first. When not, no answer shows it,
    -- and this item stands without the event.
    if exists (select 1 from life.item o where o.event_id = v.event_id and o.state in ('open', 'waiting', 'pending_approval')) then
      raise exception 'this event has an open item' using errcode = '23505';
    end if;
    v_beside := v.event_id;
    v.event_id := null;
  end loop;
  if v.remind_on is not null then perform life.set_reminder(v_id, v_due, v.remind_on); end if;
  perform life.keep_item(v_id, case when access.ctx_kind() = 'user' and v.previous_id is null then 'entered' else 'recorded' end, null, p_evidence, p_receipt);
  if v.quiet is not true then
    perform life.say_change(v_id, case when access.ctx_kind() = 'user' and v.previous_id is null then 'entered' else 'recorded' end, ops.clock_now(), null);
  end if;
  return v_id;
end $$;

-- The event of an item that has none, for a change at a provider or the reference of a task there.
create function life.item_event(p_item uuid, p_evidence uuid, p_receipt uuid) returns uuid
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o       life.item;
  v_event uuid := gen_random_uuid();
begin
  perform 1 from life.obligation x where x.obligation_id = p_item for update;
  if not found then return null; end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  if o.event_id is not null then return o.event_id; end if;
  insert into life.event (tenant_id, event_id, domain, kind, service_code, state, for_item_id, health_subject_id, health_also)
  values (access.ctx_tenant(), v_event, o.domain, 'open_item', o.service_code, 'confirmed', p_item, o.health_subject_id, o.health_also);
  insert into life.event_version (tenant_id, event_id, version_no, title, state, due_on, fields, change_key, actor, actor_kind, receipt_id)
  values (access.ctx_tenant(), v_event, 1, o.title, 'confirmed', life.local_day(o.due_on, o.due_at), life.item_fields(o), 'event.created', access.ctx_actor(), access.ctx_kind(), p_receipt);
  if p_evidence is not null then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), v_event, p_evidence, 'notice', p_receipt);
  end if;
  update life.obligation x set event_id = v_event where x.obligation_id = p_item;
  return v_event;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Changing an item
------------------------------------------------------------------------------------------------------------------------

-- Answers the new version, or null when nothing differs or the item is closed. p_changes: title, kind, due_on or due_at, remind_on,
-- amount, currency, priority, waiting_on, waiting_since, next_review_on, last_check_at, repeat_every, repeat_unit, repeat_from,
-- repeat_evidence_id, case_id. The event that was made for the item, and the reminder, follow.
create function life.change_item(p_item uuid, p_changes jsonb, p_action text, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o     life.item;
  n     life.item;
  v_was date;
  v_due date;
begin
  perform ops.require_columns('life.obligation', p_changes, '{title,kind,due_on,due_at,remind_on,amount,currency,priority,waiting_on,waiting_since,next_review_on,last_check_at,repeat_every,repeat_unit,repeat_from,repeat_evidence_id,case_id}');
  perform 1 from life.obligation x where x.obligation_id = p_item and x.state in ('open', 'waiting', 'pending_approval') for update;
  if not found then return null; end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  n := jsonb_populate_record(o, p_changes - 'remind_on');
  if p_changes ? 'due_on' and not p_changes ? 'due_at' then n.due_at := null; end if;
  if p_changes ? 'due_at' and not p_changes ? 'due_on' then n.due_on := null; end if;
  if p_changes ? 'waiting_on' then
    if n.waiting_on is null then
      n.waiting_since := null;
      n.next_review_on := null;
    elsif o.waiting_on is null then
      n.waiting_since := coalesce(n.waiting_since, life.today());
    end if;
    if o.state <> 'pending_approval' then n.state := case when n.waiting_on is null then 'open' else 'waiting' end; end if;
  end if;
  v_was := life.local_day(o.due_on, o.due_at);
  v_due := life.local_day(n.due_on, n.due_at);
  -- A repetition counts from a date, so it ends with the date. Another date or another repetition is the new beginning.
  if n.repeat_every is null or v_due is null then
    n.repeat_every := null; n.repeat_unit := null; n.repeat_from := null; n.repeat_anchor := null; n.repeat_evidence_id := null;
  elsif v_due is distinct from v_was or (n.repeat_every, n.repeat_unit, n.repeat_from) is distinct from (o.repeat_every, o.repeat_unit, o.repeat_from) then
    n.repeat_anchor := v_due;
    if (n.repeat_every, n.repeat_unit, n.repeat_from) is distinct from (o.repeat_every, o.repeat_unit, o.repeat_from) and not p_changes ? 'repeat_evidence_id' then
      n.repeat_evidence_id := p_evidence;
    end if;
  end if;
  if to_jsonb(n) = to_jsonb(o) and (not p_changes ? 'remind_on' or (p_changes ->> 'remind_on')::date is not distinct from life.next_reminder(p_item)) then return null; end if;
  perform life.keep_first(p_item);
  update life.obligation x set title = n.title, kind = n.kind, state = n.state, due_on = n.due_on, due_at = n.due_at, amount = n.amount, currency = n.currency, priority = n.priority,
    waiting_on = n.waiting_on, waiting_since = n.waiting_since, next_review_on = n.next_review_on, last_check_at = n.last_check_at, case_id = n.case_id, repeat_every = n.repeat_every,
    repeat_unit = n.repeat_unit, repeat_from = n.repeat_from, repeat_anchor = n.repeat_anchor, repeat_evidence_id = n.repeat_evidence_id, row_version = o.row_version + 1
  where x.obligation_id = p_item;
  if v_due is distinct from v_was then perform life.move_reminders(p_item, null, v_due); end if;
  if p_changes ? 'remind_on' then perform life.set_reminder(p_item, v_due, (p_changes ->> 'remind_on')::date); end if;
  if (n.title, n.due_on, n.due_at) is distinct from (o.title, o.due_on, o.due_at) then
    perform life.write_item_event(p_item, 'event.corrected', p_evidence, p_receipt);
  end if;
  perform life.keep_item(p_item, p_action, p_reason, p_evidence, p_receipt);
  perform life.say_change(p_item, p_action, ops.clock_now(), p_operation);
  return o.row_version + 1;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The next date of an item that repeats
------------------------------------------------------------------------------------------------------------------------

-- The events that an item and the items before it belong to.
create function life.chain_events(p_item uuid) returns table (event_id uuid, kind text, issuer text, instance_ref text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with recursive chain (id, previous_id, event_id) as (
    select o.obligation_id, o.previous_id, o.event_id from life.item o where o.obligation_id = p_item
    union select o.obligation_id, o.previous_id, o.event_id from chain c join life.item o on o.obligation_id = c.previous_id
  )
  select e.event_id, e.kind, e.issuer, e.instance_ref from chain c join life.event e on e.event_id = c.event_id where e.for_item_id is null
$$;

-- Whether two dates can be the same one of a repetition: half a step apart at most, and 30 days.
create function life.same_period(p_due date, p_other date, p_every integer, p_unit text) returns boolean
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select abs(p_due - p_other) <= 30 and 2 * abs(p_due - p_other) <= life.next_date(p_due, p_every, p_unit, extract(day from p_due)::integer) - p_due
$$;

-- The next items that wait for a document, and that this document fits (08, When a later document names the next date, rule 1).
create function life.waiting_next(p_kind text, p_issuer text, p_instance text, p_due date, p_marker uuid[]) returns uuid[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(array_agg(o.obligation_id order by o.created_at, o.obligation_id), '{}') from life.item o
  where p_instance is not null and o.previous_id is not null and o.event_id is null and o.state in ('open', 'waiting') and o.repeat_every is not null
    and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(null, p_marker)
    and life.same_period(life.local_day(o.due_on, o.due_at), p_due, o.repeat_every, o.repeat_unit)
    and exists (select 1 from life.chain_events(o.obligation_id) e where e.kind = p_kind and e.issuer is not distinct from p_issuer and e.instance_ref = p_instance)
$$;

-- Makes the next item, or says why there is none. The event belongs to the item that is done, and nobody has said the next amount.
create function life.make_next(p_item uuid, p_evidence uuid, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_zone constant text := access.ctx_zone();
  o      life.item;
  x      life.item;
  v_due  date;
  v_ids  uuid[];
  v_id   uuid := gen_random_uuid();
begin
  select * into strict o from life.item i where i.obligation_id = p_item;
  if o.repeat_every is null then return '{"next_item": null, "no_next_item": "does_not_repeat"}'; end if;
  -- The provider moves a task that repeats by itself, and its next list brings the next date (08, Reading a task list, rule 3).
  if exists (select 1 from life.external_target t where t.event_id = o.event_id and t.purpose = 'task' and t.state = 'active') then
    return '{"next_item": null, "no_next_item": "at_provider"}';
  end if;
  select * into x from life.item i where i.previous_id = p_item and i.state <> 'withdrawn';
  if found then return jsonb_build_object('next_item', jsonb_build_object('id', x.obligation_id, 'due', life.local_day(x.due_on, x.due_at)), 'no_next_item', 'already_there'); end if;
  v_due := case o.repeat_from when 'due' then life.next_date(life.local_day(o.due_on, o.due_at), o.repeat_every, o.repeat_unit, extract(day from o.repeat_anchor)::integer)
    else life.next_date(coalesce(o.done_on, life.today()), o.repeat_every, o.repeat_unit, extract(day from coalesce(o.done_on, life.today()))::integer) end;
  -- The document for the next date came first. It has an item already, and that one is the next (08, rule 5).
  v_ids := array(select i.obligation_id from life.item i join life.event e on e.event_id = i.event_id and e.for_item_id is null
    where i.obligation_id <> p_item and i.previous_id is null and i.state in ('open', 'waiting', 'pending_approval') and e.instance_ref is not null
      and ops.marker_key(i.health_subject_id, i.health_also) = ops.marker_key(o.health_subject_id, o.health_also)
      and life.same_period(v_due, life.local_day(i.due_on, i.due_at), o.repeat_every, o.repeat_unit)
      and exists (select 1 from life.chain_events(p_item) c where c.event_id <> e.event_id and c.kind = e.kind and c.issuer is not distinct from e.issuer and c.instance_ref = e.instance_ref));
  if cardinality(v_ids) = 1 then
    perform life.keep_first(v_ids[1]);
    update life.obligation i set previous_id = p_item, row_version = i.row_version + 1,
      repeat_every = coalesce(i.repeat_every, o.repeat_every), repeat_unit = coalesce(i.repeat_unit, o.repeat_unit), repeat_from = coalesce(i.repeat_from, o.repeat_from),
      repeat_anchor = coalesce(i.repeat_anchor, life.local_day(i.due_on, i.due_at)), repeat_evidence_id = coalesce(i.repeat_evidence_id, o.repeat_evidence_id)
    where i.obligation_id = v_ids[1];
    perform life.keep_item(v_ids[1], 'joined', null, p_evidence, p_receipt);
    select * into strict x from life.item i where i.obligation_id = v_ids[1];
    return jsonb_build_object('next_item', jsonb_build_object('id', x.obligation_id, 'due', life.local_day(x.due_on, x.due_at)), 'no_next_item', 'already_there');
  end if;
  insert into life.obligation (tenant_id, obligation_id, case_id, domain, kind, service_code, title, state, due_on, due_at, priority, repeat_every, repeat_unit, repeat_from, repeat_anchor,
    repeat_evidence_id, previous_id, created_by_receipt, health_subject_id, health_also)
  values (access.ctx_tenant(), v_id, o.case_id, o.domain, o.kind, o.service_code, o.title, 'open', case when o.due_at is null then v_due end,
    (v_due + (o.due_at at time zone c_zone)::time) at time zone c_zone, o.priority, o.repeat_every, o.repeat_unit, o.repeat_from, o.repeat_anchor, o.repeat_evidence_id, p_item, p_receipt,
    o.health_subject_id, o.health_also);
  perform life.copy_reminders(p_item, v_id, v_due);
  perform life.keep_item(v_id, 'recorded', null, p_evidence, p_receipt);
  return jsonb_build_object('next_item', jsonb_build_object('id', v_id, 'due', v_due), 'no_next_item', null);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The end of an item, and its return
------------------------------------------------------------------------------------------------------------------------

-- outcome: done or cancelled with row_version, next_item and no_next_item. other_evidence_needed with needs, item_closed and
-- not_found write nothing. p_next false makes no next item, because the whole series ends or a provider brings the next date.
create function life.end_item(p_item uuid, p_state text, p_day date, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text, p_next boolean) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o       life.item;
  v_needs text;
  v_next  jsonb := '{"next_item": null, "no_next_item": null}';
begin
  if p_state not in ('done', 'cancelled') then raise exception 'an item ends as done or cancelled' using errcode = '22023'; end if;
  perform 1 from life.obligation x where x.obligation_id = p_item for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  if o.state not in ('open', 'waiting', 'pending_approval') then return '{"outcome": "item_closed"}'; end if;
  v_needs := life.item_needs(o.kind, o.state);
  if v_needs is not null and (p_state = 'done' or v_needs in ('pending_writeback', 'decision')) then
    return jsonb_build_object('outcome', 'other_evidence_needed', 'needs', v_needs);
  end if;
  perform life.keep_first(p_item);
  update life.obligation x set state = p_state, done_on = case p_state when 'done' then coalesce(p_day, life.today()) end, closure_evidence_id = p_evidence, row_version = o.row_version + 1
  where x.obligation_id = p_item;
  if p_next then v_next := life.make_next(p_item, p_evidence, p_receipt); end if;
  update life.reminder r set state = 'done' where r.obligation_id = p_item and r.state = 'active';
  perform life.keep_item(p_item, p_state, p_reason, p_evidence, p_receipt);
  perform life.say_change(p_item, p_state, case when p_state = 'cancelled' or coalesce(p_day, life.today()) = life.today() then ops.clock_now() end, p_operation);
  return jsonb_build_object('outcome', p_state, 'row_version', o.row_version + 1) || v_next;
end $$;

-- A done or cancelled item is open again with its old due date, and waits for nobody. outcome: reopened, item_open, other_item with
-- its id, or not_found. The next item is not touched: life.take_back_next does that for the person who reopens.
create function life.reopen_item(p_item uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o       life.item;
  v_other uuid;
begin
  perform 1 from life.obligation x where x.obligation_id = p_item for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  if o.state not in ('done', 'cancelled') then return '{"outcome": "item_open"}'; end if;
  select x.obligation_id into v_other from life.item x where x.event_id = o.event_id and x.state in ('open', 'waiting', 'pending_approval');
  if found then return jsonb_build_object('outcome', 'other_item', 'id', v_other); end if;
  perform life.keep_first(p_item);
  -- Another open item of this event that the caller may not read: no answer shows it, and this one stands without the event.
  begin
    update life.obligation x set state = 'open' where x.obligation_id = p_item;
  exception when unique_violation then
    update life.obligation x set state = 'open', event_id = null, beside_event_id = o.event_id where x.obligation_id = p_item;
  end;
  update life.obligation x set waiting_on = null, waiting_since = null, next_review_on = null, done_on = null, closure_evidence_id = null, replaced_by_id = null,
    row_version = o.row_version + 1 where x.obligation_id = p_item;
  update life.reminder r set state = 'active' where r.obligation_id = p_item and r.state = 'done' and r.for_date is not distinct from life.local_day(o.due_on, o.due_at)
    and life.local_day(r.remind_on, r.remind_at) >= life.today();
  perform life.keep_item(p_item, 'reopened', null, p_evidence, p_receipt);
  perform life.say_change(p_item, 'reopened', ops.clock_now(), p_operation);
  return jsonb_build_object('outcome', 'reopened', 'row_version', o.row_version + 1);
end $$;

-- An item that should not be there, with its reminder and the event that was made for it. It is no completion.
create function life.withdraw_item(p_item uuid, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_version integer;
begin
  perform life.keep_first(p_item);
  update life.obligation x set state = 'withdrawn', row_version = x.row_version + 1 where x.obligation_id = p_item and x.state <> 'withdrawn' returning x.row_version into v_version;
  if not found then return null; end if;
  update life.reminder r set state = 'cancelled' where r.obligation_id = p_item and r.state = 'active';
  perform life.write_item_event(p_item, 'event.withdrawn', null, p_receipt);
  perform life.keep_item(p_item, 'withdrawn', p_reason, p_evidence, p_receipt);
  perform life.say_change(p_item, 'withdrawn', ops.clock_now(), p_operation);
  return v_version;
end $$;

-- The next item that a done or a cancel made goes again as long as nobody changed it. Otherwise it stays, and the answer names it.
create function life.take_back_next(p_item uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare x life.item;
begin
  select * into x from life.item i where i.previous_id = p_item and i.state <> 'withdrawn';
  if not found then return null; end if;
  perform 1 from life.obligation i where i.obligation_id = x.obligation_id and i.row_version = 1 and i.state = 'open' and i.event_id is null for update;
  if not found then return jsonb_build_object('id', x.obligation_id, 'due', life.local_day(x.due_on, x.due_at)); end if;
  perform life.withdraw_item(x.obligation_id, 'reopened', p_evidence, p_receipt, p_operation);
  return null;
end $$;

-- Two items stand for one task at a provider (08, Reading a task list, rule 4). The earlier one ends as cancelled and names the other
-- one, which takes over what it does not have itself: the reminder, the priority, the waiting state and the case.
create function life.replace_item(p_item uuid, p_by uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o     life.item;
  b     life.item;
  v_set jsonb;
begin
  perform 1 from life.obligation x where x.obligation_id in (p_item, p_by) order by x.obligation_id for update;
  select * into o from life.item x where x.obligation_id = p_item;
  select * into b from life.item x where x.obligation_id = p_by;
  if o.obligation_id is null or b.obligation_id is null or p_item = p_by then return '{"outcome": "not_found"}'; end if;
  if o.state not in ('open', 'waiting') then return '{"outcome": "item_closed"}'; end if;
  if b.state in ('open', 'waiting') then
    if not exists (select 1 from life.reminder r where r.obligation_id = p_by and r.state <> 'cancelled') then
      perform life.copy_reminders(p_item, p_by, life.local_day(b.due_on, b.due_at));
    end if;
    v_set := case when b.priority is null and o.priority is not null then jsonb_build_object('priority', o.priority) else '{}' end
      || case when b.waiting_on is null and o.waiting_on is not null then jsonb_build_object('waiting_on', o.waiting_on, 'waiting_since', o.waiting_since, 'next_review_on', o.next_review_on) else '{}' end
      -- The case of an item about other persons is not handed on, because the other item would have to be marked for them.
      || case when b.case_id is null and o.case_id is not null and ops.marker_key(o.health_subject_id, o.health_also) <@ ops.marker_key(b.health_subject_id, b.health_also)
         then jsonb_build_object('case_id', o.case_id) else '{}' end;
    if v_set <> '{}' then perform life.change_item(p_by, v_set, 'joined', null, p_evidence, p_receipt, p_operation); end if;
  end if;
  perform life.keep_first(p_item);
  update life.obligation x set state = 'cancelled', replaced_by_id = p_by, closure_evidence_id = p_evidence, row_version = o.row_version + 1 where x.obligation_id = p_item;
  update life.reminder r set state = 'done' where r.obligation_id = p_item and r.state = 'active';
  perform life.keep_item(p_item, 'cancelled', null, p_evidence, p_receipt);
  perform life.say_change(p_item, 'cancelled', ops.clock_now(), p_operation);
  return jsonb_build_object('outcome', 'cancelled', 'row_version', o.row_version + 1);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- A document that names the date of a next item (08, When a later document names the next date, rules 2 to 4)
------------------------------------------------------------------------------------------------------------------------

-- The item belongs to the event from now on. Its date becomes that of the source, unless a person set or corrected it. The
-- repetition still counts from its first day.
create function life.join_next(p_item uuid, p_event uuid, p_due date, p_evidence uuid, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  o      life.item;
  v_set  boolean;
begin
  perform 1 from life.obligation x where x.obligation_id = p_item for update;
  select * into strict o from life.item x where x.obligation_id = p_item;
  perform life.keep_first(p_item);
  select coalesce(bool_or(v.actor_kind = 'user' and v.action = 'corrected' and v.due is distinct from v.was), false) into v_set
  from (select x.actor_kind, x.action, x.fields -> 'due_on' || (x.fields -> 'due_at') as due,
      lag(x.fields -> 'due_on' || (x.fields -> 'due_at')) over (order by x.version_no) as was
    from life.record_version x where x.record_kind = 'deadline' and x.record_id = p_item) v;
  v_set := v_set or life.local_day(o.due_on, o.due_at) = p_due;
  update life.obligation x set event_id = p_event, row_version = o.row_version + 1, due_on = case when v_set then o.due_on else p_due end,
    due_at = case when v_set then o.due_at end where x.obligation_id = p_item;
  if not v_set then perform life.move_reminders(p_item, null, p_due); end if;
  perform life.keep_item(p_item, 'joined', null, p_evidence, p_receipt);
end $$;

-- Where the words of an item come from: the documents of its event and the reports that made or changed it, and those of the
-- items before it. What a person said about it is no source that could be taken away.
create function life.item_sources(p_item uuid) returns uuid[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with recursive chain (id, previous_id, event_id) as (
    select o.obligation_id, o.previous_id, o.event_id from life.item o where o.obligation_id = p_item
    union select o.obligation_id, o.previous_id, o.event_id from chain c join life.item o on o.obligation_id = c.previous_id
  )
  select array(select x.evidence_id from chain c join life.event_evidence x on x.event_id = c.event_id
    union select v.evidence_id from chain c join life.record_version v on v.record_kind = 'deadline' and v.record_id = c.id
      join source.evidence s on s.evidence_id = v.evidence_id and s.kind <> 'user_statement'
    where v.action not in ('done', 'cancelled', 'reopened', 'withdrawn') order by 1)
$$;
-- Whether a person entered, corrected or confirmed an event, or chose its amount. Taking it back or marking it says nothing about its words.
create function life.event_worded(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.event_version v where v.event_id = p_event and v.actor_kind = 'user' and v.change_key not in ('event.withdrawn', 'event.classified'))
$$;
-- The same for an item. Its priority and what it waits for are no words of its source. A next item that came with the done of a
-- person has the words of the one before.
create function life.item_worded(p_item uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with recursive chain (id, previous_id, event_id) as (
    select o.obligation_id, o.previous_id, o.event_id from life.item o where o.obligation_id = p_item
    union select o.obligation_id, o.previous_id, o.event_id from chain c join life.item o on o.obligation_id = c.previous_id
  )
  select exists (select 1 from chain c join life.event e on e.event_id = c.event_id and e.for_item_id is null where life.event_worded(e.event_id))
    or exists (select 1 from chain c join life.record_version v on v.record_kind = 'deadline' and v.record_id = c.id
      where v.actor_kind = 'user' and (v.action in ('entered', 'corrected', 'confirmed') or v.action = 'recorded' and c.previous_id is null))
$$;

-- An event that has sources of which none can be used is in no list and no count (Data Design 08, folder rule 16). Its page stays,
-- without its words unless they are those of a person.
create function life.event_held(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.event_evidence x where x.event_id = p_event)
    and not exists (select 1 from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id where x.event_id = p_event and s.availability in ('available', 'unverified'))
$$;
create function life.event_withheld(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select life.event_held(p_event) and not life.event_worded(p_event)
$$;
-- An open item is never on hold, because its day does not go away with a file. Without any source its words are withheld, unless a
-- person gave them.
create function life.item_withheld(p_item uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select s.ids <> '{}' and not exists (select 1 from source.evidence e where e.evidence_id = any (s.ids) and e.availability in ('available', 'unverified')) and not life.item_worded(p_item)
  from (select life.item_sources(p_item) as ids) s
$$;
-- The words of an open item. Every reading takes them from here: its page and its list, Home, the log, the brief and search. What
-- is about somebody's health stands on the Health pages only. Whom a person said that it waits for is the word of that person.
create function life.item_words(p_item uuid, out title jsonb, out party text, out amount jsonb, out withheld boolean) returns record
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when x.health then '{"neutral_key": "title.health_follow_up"}'::jsonb when x.lost then '{"neutral_key": "title.source_unavailable"}' else jsonb_build_object('text', x.title) end,
    case when not x.health and (not x.lost or exists (select 1 from life.record_version v where v.record_kind = 'deadline' and v.record_id = p_item and v.actor_kind = 'user'
      and v.action = 'waiting' and v.fields ->> 'waiting_on' = x.waiting_on)) then x.waiting_on end,
    case when not x.health and not x.lost and x.amount is not null then jsonb_build_object('amount', life.money_text(x.amount), 'currency', x.currency) end, x.lost
  from (select o.title, o.waiting_on, o.amount, o.currency, o.health_subject_id is not null as health, life.item_withheld(o.obligation_id) as lost from life.item o
    where o.obligation_id = p_item offset 0) x
$$;

------------------------------------------------------------------------------------------------------------------------
-- The functions that exist
------------------------------------------------------------------------------------------------------------------------

create function ops.swap_text(p_function regprocedure, p_was text, p_now text, p_places integer default 1) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) is distinct from p_places + 1 then raise exception '%: % is not in % places', p_function, p_was, p_places; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- A submission can come from a source about two people. Their event, item, question and source carry both.
select ops.swap_text('life.record_event(jsonb)', x.was, x.now, x.places) from (values
  (1, 1, $q$  v_marker   uuid;
$q$, $q$  v_marker   uuid;
  v_also     uuid[];
  v_next     uuid[] := '{}';                           -- the next items of a repetition that this document fits
$q$),
  (2, 2, 'select x.evidence_id, x.health_subject_id into v_evidence, v_marker from', 'select x.evidence_id, x.health_subject_id, x.health_also into v_evidence, v_marker, v_also from'),
  (3, 1, '  v_marker := coalesce(v_marker, c.health_subject_id);', $q$  if v_marker is null then
    v_marker := c.health_subject_id;
    v_also := c.health_also;
  end if;$q$),
  (4, 1, $q$v_marker is not null and v_marker <> all (access.ctx_subjects('health.write'))$q$, $q$not ops.marker_key(v_marker, v_also) <@ access.ctx_subjects('health.write')$q$),
  (5, 1, $q$message_ref, message_revision, source_at, health_subject_id)
      values$q$, $q$message_ref, message_revision, source_at, health_subject_id, health_also)
      values$q$),
  (6, 1, $q$v_source ->> 'revision', v_received, v_marker)$q$, $q$v_source ->> 'revision', v_received, v_marker, v_also)$q$),
  (7, 1, 'and x.health_subject_id is not distinct from v_marker order by x.created_at);', $q$and ops.marker_key(x.health_subject_id, x.health_also) = ops.marker_key(v_marker, v_also) order by x.created_at);
  if v_ids = '{}' then
    v_next := life.waiting_next(v_new ->> 'kind', null, v_new ->> 'instance_ref', (v_new ->> 'term_end')::date, ops.marker_key(v_marker, v_also));
  end if;$q$),
  (8, 1, $q$when cardinality(v_ids) > 1 then 'several_matches'$q$, $q$when cardinality(v_ids) > 1 or cardinality(v_next) > 1 then 'several_matches'$q$),
  (9, 1, $q$instance_ref, term_end, state, health_subject_id)
      values (access.ctx_tenant(), v_id, 'personal', v_new ->> 'kind', 'SVC-04', v_new ->> 'instance_ref', (v_new ->> 'term_end')::date, v_state,
              v_marker);$q$, $q$instance_ref, term_end, state, health_subject_id, health_also)
      values (access.ctx_tenant(), v_id, 'personal', v_new ->> 'kind', 'SVC-04', v_new ->> 'instance_ref', (v_new ->> 'term_end')::date, v_state,
              v_marker, v_also);$q$),
  (10, 1, $q$event_id, receipt_id, health_subject_id)
    values$q$, $q$event_id, receipt_id, health_subject_id, health_also)
    values$q$),
  (11, 1, $q$32), v_id, v_receipt, v_marker)$q$, $q$32), v_id, v_receipt, v_marker, v_also)$q$),
  (12, 1, $q$  -- One open item stands for the decision.$q$, $q$  -- The next item of a repetition waited for this document.
  if cardinality(v_next) = 1 then perform life.join_next(v_next[1], v_id, (v_new ->> 'term_end')::date, v_evidence, v_receipt); end if;
  -- One open item stands for the decision.$q$),
  (13, 1, $q$title, state, due_on, health_subject_id)
      values$q$, $q$title, state, due_on, health_subject_id, health_also)
      values$q$),
  (14, 1, $q$else 'open' end, (v_new ->> 'term_end')::date, v_marker);$q$, $q$else 'open' end, (v_new ->> 'term_end')::date, v_marker, v_also);$q$),
  (15, 1, $q$    and x.health_subject_id is not distinct from v_marker;$q$, $q$    and ops.marker_key(x.health_subject_id, x.health_also) = ops.marker_key(v_marker, v_also);$q$)) x (no, places, was, now) order by x.no;

-- A withdrawn item is in no search, list or brief. Its page and its history stay. The event that was made for an item is no
-- entry beside it.
select ops.swap_text('report.record_state(text, uuid)', $q$select o.row_version, o.health_subject_id, true,
      array(select x.evidence_id from life.event_evidence x where x.event_id = o.event_id)$q$, $q$select o.row_version, o.health_subject_id, o.state <> 'withdrawn', life.item_sources(o.obligation_id)$q$);
select ops.swap_text('report.found_json(text, uuid, text[], timestamptz, timestamptz, text)', x.was, x.now, x.places) from (values
  (1, 1, $q$      when v_lost and not v_health then '{"neutral_key": "title.source_unavailable"}' when not v_health$q$,
    $q$      when p_kind = 'obligation' then (select w.title from life.item_words(p_id) w) when not v_health$q$),
  (2, 1, $q$'waiting_on', case when not v_health and not v_lost then r.waiting_on end$q$, $q$'waiting_on', (select w.party from life.item_words(p_id) w where p_kind = 'obligation')$q$),
  (3, 1, $q$  -- The words of an open item go with its last source, unless a person wrote or approved them. Its type and its day stay.
  v_lost := p_kind = 'obligation' and s.lost is not null and not exists (select 1 from life.obligation o join life.event_version v on v.event_id = o.event_id
    where o.obligation_id = p_id and v.actor_kind = 'user');
$q$, ''),
  (4, 1, $q$
  v_lost   boolean;$q$, '')) x (no, places, was, now) order by x.no;
select ops.swap_text('report.candidates(timestamptz, text, text[], timestamptz)', $q$v.version_no = e.row_version where e.state <> 'withdrawn'
$q$, $q$v.version_no = e.row_version where e.state <> 'withdrawn' and e.for_item_id is null
$q$);
select ops.swap_text('report.candidates(timestamptz, text, text[], timestamptz)', $q$v.event_id = e.event_id and v.version_no = e.row_version
    union all
    select 'proposal'$q$, $q$v.event_id = e.event_id and v.version_no = e.row_version where o.state <> 'withdrawn'
    union all
    select 'proposal'$q$);
select ops.swap_text('report.fill_event_index(bigint)', $q$where e.state <> 'withdrawn' and s.n > 0$q$, $q$where e.state <> 'withdrawn' and e.for_item_id is null and s.n > 0$q$);
select ops.swap_text('report.compare_event_index(bigint)', $q$where e.state <> 'withdrawn'
$q$, $q$where e.state <> 'withdrawn' and e.for_item_id is null
$q$);
-- The entry of a report in the log goes with the source of that report.
select ops.swap_text('report.entry_sources(report.daily_log)', $q$    select o.closure_evidence_id from life.obligation o$q$, $q$    select v.evidence_id from life.record_version v where l.object_kind = 'obligation' and v.record_kind = 'deadline' and v.record_id = l.object_id
      and v.version_no = l.material_revision
    union
    select o.closure_evidence_id from life.obligation o$q$);
-- The ID of the event that was made for an item opens the item.
select ops.swap_text('api.get_event(jsonb)', $q$  v_data := life.event_detail(coalesce((select o.event_id from life.obligation o where o.obligation_id = v_id), v_id), v_at, v_zone);$q$,
  $q$  v_id := coalesce((select e.for_item_id from life.event e where e.event_id = v_id), v_id);
  v_data := life.event_detail(coalesce((select o.event_id from life.obligation o join life.event e on e.event_id = o.event_id and e.for_item_id is null
    where o.obligation_id = v_id), v_id), v_at, v_zone);$q$);
-- Home, the log and the page of an item take its words from the one function. An event without a source is in no list of Home.
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', x.was, x.now, x.places) from (values
  (1, 1, $q$  o        record;
begin$q$, $q$  o        record;
  v_title  jsonb;
  v_party  text;
begin$q$),
  (2, 1, $q$    v_health := o.health_subject_id is not null;
$q$, $q$    v_health := o.health_subject_id is not null;
    select w.title, w.party into v_title, v_party from life.item_words(p_id) w;
$q$),
  (3, 1, $q$case when o.waiting_on is null or v_health then 'why.overdue' else$q$, $q$case when v_party is null then 'why.overdue' else$q$),
  (4, 1, $q$then case when v_health then 'why.waiting'$q$, $q$then case when v_party is null then 'why.waiting'$q$),
  (5, 1, $q$jsonb_build_object('party', o.waiting_on)$q$, $q$jsonb_build_object('party', v_party)$q$),
  (6, 1, $q$case when v_health then null else o.waiting_on end as party$q$, $q$v_party as party$q$),
  (7, 1, $q$                  when not v_health then jsonb_build_object('text', r.title)$q$, $q$                  when p_kind = 'obligation' then v_title
                  when not v_health then jsonb_build_object('text', r.title)$q$)) x (no, places, was, now) order by x.no;
select ops.swap_text('life.unfinished(timestamptz, text)', $q$when k.health_subject_id is null then jsonb_build_object('key', 'next.waits_for', 'params', jsonb_build_object('party', k.waiting_on)) else '{"key": "next.waits"}' end$q$,
  $q$else coalesce((select jsonb_build_object('key', 'next.waits_for', 'params', jsonb_build_object('party', w.party)) from life.item_words(k.object_id) w where w.party is not null),
          '{"key": "next.waits"}') end$q$);
select ops.swap_text('life.record_buckets(timestamptz, text)', $q$    and (i.obligation_id is not null or e.state not in ('cancelled', 'done', 'withdrawn'))$q$,
  $q$    and (i.obligation_id is not null or e.state not in ('cancelled', 'done', 'withdrawn') and not life.event_held(e.event_id))$q$);
select ops.swap_text('life.record_buckets(timestamptz, text)', $q$and (v.starts_at >= day.starts or v.ends_at > day.starts)$q$,
  $q$and (v.starts_at >= day.starts or v.ends_at > day.starts) and not life.event_held(e.event_id)$q$);
select ops.swap_text('report.entry_json(report.daily_log)', x.was, x.now, x.places) from (values
  (1, 1, $q$  v_title  text;$q$, $q$  v_title  text;
  v_words  jsonb;$q$),
  (2, 1, $q$select o.title into v_title from life.obligation o where o.obligation_id = l.object_id;$q$, $q$select w.title into v_words from life.item_words(l.object_id) w;$q$),
  (3, 1, $q$case when l.health_subject_id is null and v_title is not null then$q$, $q$case when l.health_subject_id is null and v_words is not null then v_words
                  when l.health_subject_id is null and v_title is not null then$q$)) x (no, places, was, now) order by x.no;
select ops.swap_text('life.record_detail(uuid, text)', x.was, x.now, x.places) from (values
  (1, 1, $q$  p life.proposal;$q$, $q$  w record;
  p life.proposal;$q$),
  (2, 1, $q$  if found then
    if o.health_subject_id is null then$q$, $q$  if found then
    select * into strict w from life.item_words(p_id);
    if o.health_subject_id is null then$q$),
  (3, 1, $q$v_facts || life.fact('waiting_on', o.waiting_on, null, 'original', null)$q$,
    $q$v_facts || case when w.party is null then '[]' else jsonb_build_array(life.fact('waiting_on', w.party, null, 'original', null)) end$q$),
  (4, 1, $q$case when o.health_subject_id is null then jsonb_build_object('text', o.title) else '{"neutral_key": "title.health_follow_up"}' end$q$, 'w.title')) x (no, places, was, now) order by x.no;
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', x.was, x.now, x.places) from (values
  (1, 1, $q$  v_health   boolean;$q$, $q$  v_health   boolean;
  v_lost     constant boolean := life.event_withheld(p_event);$q$),
  (2, 1, $q$    v_facts := v_facts || life.fact('issuer', e.issuer, null, 'original', null)
      || life.fact('instance_ref', '•••' || right(e.instance_ref, 3), null, 'original', null)$q$, $q$    if not v_lost then
      v_facts := v_facts || life.fact('issuer', e.issuer, null, 'original', null) || life.fact('instance_ref', '•••' || right(e.instance_ref, 3), null, 'original', null);
    end if;
    v_facts := v_facts$q$),
  (3, 1, $q$case when v_health then life.neutral_title(e.event_id) else$q$, $q$case when v_health then life.neutral_title(e.event_id) when v_lost then '{"neutral_key": "title.source_unavailable"}' else$q$)) x (no, places, was, now) order by x.no;
drop function ops.swap_text(regprocedure, text, text, integer);

grant execute on function life.local_day(date, timestamptz), life.today(), life.next_date(date, integer, text, integer), life.item_needs(text, text),
  life.move_reminders(uuid, uuid, date), life.set_reminder(uuid, date, date), life.copy_reminders(uuid, uuid, date), life.next_reminder(uuid),
  life.keep_item(uuid, text, text, uuid, uuid), life.keep_first(uuid), life.item_fields(life.item), life.write_item_event(uuid, text, uuid, uuid),
  life.say_change(uuid, text, timestamptz, text), life.make_item(jsonb, uuid[], uuid, uuid), life.item_event(uuid, uuid, uuid),
  life.change_item(uuid, jsonb, text, text, uuid, uuid, text), life.chain_events(uuid), life.same_period(date, date, integer, text),
  life.waiting_next(text, text, text, date, uuid[]), life.make_next(uuid, uuid, uuid), life.end_item(uuid, text, date, text, uuid, uuid, text, boolean),
  life.reopen_item(uuid, uuid, uuid, text), life.withdraw_item(uuid, text, uuid, uuid, text), life.take_back_next(uuid, uuid, uuid, text),
  life.replace_item(uuid, uuid, uuid, uuid, text), life.join_next(uuid, uuid, date, uuid, uuid), life.item_sources(uuid), life.event_worded(uuid), life.item_worded(uuid),
  life.event_held(uuid), life.event_withheld(uuid), life.item_withheld(uuid), life.item_words(uuid) to aidar_app;
