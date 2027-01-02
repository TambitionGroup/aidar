-- PA-02, Data Design 09, "Facts that a person states", rule 6 (N315): each date of a stated fact is an open item that names
-- its record. Only a renewal is owed. The others are dates: they lapse and are in no count overdue, keeping in touch is in no
-- count of Home, and a birthday comes again each year without anybody closing it.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The record of a date
------------------------------------------------------------------------------------------------------------------------

-- No foreign key, because the kind says which table it is. Only life.make_item and life.make_next set it, and nothing changes it.
alter table life.obligation add column made_from_id uuid, add column made_from_kind text check (made_from_kind ~ '^[a-z_]{1,64}$'),
  add constraint made_from check ((made_from_id is null) = (made_from_kind is null));
-- Whom an item concerns when its event does not say it: a deadline that was entered names a person without being about their
-- health. The new key is checked over the rows of every workspace, so forced row security is lifted for it.
alter table life.obligation no force row level security;
alter table access.subject no force row level security;
alter table life.obligation add column subject_id uuid, add foreign key (tenant_id, subject_id) references access.subject (tenant_id, subject_id);
alter table access.subject force row level security;
alter table life.obligation force row level security;
create index obligation_made_from on life.obligation (tenant_id, made_from_id) where made_from_id is not null;
select ops.open_columns('life.obligation', '{made_from_id,made_from_kind,subject_id}');
grant select (made_from_id, made_from_kind, subject_id) on life.obligation to aidar_app;
select ops.open_to_closure('life.obligation');
drop trigger take_marker on life.obligation;
drop policy marker_read on life.obligation;
drop policy marker_write on life.obligation;
select ops.set_marker_path('life.obligation', '{"form": "keeps", "refs": ["event_id", "case_id", "beside_event_id", "previous_id", "repeat_evidence_id", "replaced_by_id", "made_from_id"],
  "not": {"closure_evidence_id": "what closed it. The row holds the state only", "subject_id": "whom it concerns. That is not about the health of this person"}}');
select ops.swap_text('ops.take_marker()', $q$'repeat_evidence_id', o.repeat_evidence_id))$q$, $q$'repeat_evidence_id', o.repeat_evidence_id, 'made_from_id', o.made_from_id))$q$);
select ops.swap_text('ops.take_marker()', $q$array_agg(b.key) into v_same$q$, $q$coalesce(array_agg(b.key), '{}') into v_same$q$);
-- A column that is no key names its record by ID alone, so the trigger looks for it in every table. The next item names the one before it.
select ops.swap_text('ops.take_marker()', $q$unnest(string_to_array(tg_argv[3], ',')) c));$q$, $q$unnest(string_to_array(tg_argv[3], ',')) c where c <> all (v_same)));$q$);

------------------------------------------------------------------------------------------------------------------------
-- The day of an item, for every reading and count
------------------------------------------------------------------------------------------------------------------------

-- The next day from p_today on that has the month and the day of p_first. In a year without a 29th of February it is the 28th.
create function life.yearly_day(p_first date, p_today date) returns date
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select min(d.day) from generate_series(extract(year from p_today)::integer, extract(year from p_today)::integer + 1) y
  cross join lateral (select make_date(y, extract(month from p_first)::integer, 1) as first) m
  cross join lateral (select m.first + least(extract(day from p_first)::integer, extract(day from m.first + interval '1 month' - interval '1 day')::integer) - 1 as day) d
  where d.day >= p_today
$$;
-- The day of an item that a fact made. That of a birthday is computed, so no timer moves it.
create function life.item_day(p_kind text, p_due date, p_first date) returns date
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_kind = 'birthday' and p_first is not null then life.yearly_day(p_first, life.today()) else p_due end
$$;
grant execute on function life.yearly_day(date, date), life.item_day(text, date, date) to aidar_app;

-- owed: a person has to do it, so after its day it is overdue. A date of a fact is owed only when it is a renewal.
create or replace view life.item with (security_invoker = true, security_barrier = true) as
  select o.tenant_id, o.obligation_id, o.event_id, o.case_id, o.domain, o.kind, o.service_code, o.title, o.state, o.due_at,
    case when o.made_from_kind is null then o.due_on else life.item_day(o.kind, o.due_on, o.repeat_anchor) end as due_on, o.amount, o.currency,
    o.priority, o.waiting_on, o.waiting_since, o.next_review_on, o.last_check_at, o.done_on, o.closure_evidence_id, o.repeat_every, o.repeat_unit,
    o.repeat_from, o.repeat_anchor, o.repeat_evidence_id, o.previous_id, o.replaced_by_id, o.row_version, o.created_at, o.health_subject_id, o.health_also,
    o.made_from_id, o.made_from_kind, o.made_from_kind is null or o.kind = 'bill' as owed, o.subject_id
  from life.obligation o;

-- The reminders with the day that they have now. That of a birthday goes with its day and is never used up.
create view life.item_reminder with (security_invoker = true, security_barrier = true) as
  select r.tenant_id, r.reminder_id, r.obligation_id, r.event_id, r.lead_days, r.remind_at, coalesce(b.day, r.for_date) as for_date,
    coalesce(b.day - r.lead_days, r.remind_on) as remind_on, case when b.day is not null and r.state <> 'cancelled' then 'active' else r.state end as state
  from life.reminder r left join lateral (select life.item_day(o.kind, o.due_on, o.repeat_anchor) as day from life.obligation o
    where o.tenant_id = r.tenant_id and o.obligation_id = r.obligation_id and o.made_from_kind is not null and o.kind = 'birthday') b on true;
grant select on life.item_reminder to aidar_app;

-- Keeping in touch is on a list of its own, and a date that lapsed reminds of nothing.
select ops.swap_text('life.record_buckets(timestamptz, text)', 'from day, life.obligation o', 'from day, life.item o');
select ops.swap_text('life.record_buckets(timestamptz, text)', 'select o.due_at < p_at or o.due_on < day.today as overdue', 'select o.owed and (o.due_at < p_at or o.due_on < day.today) as overdue');
select ops.swap_text('life.record_buckets(timestamptz, text)', $q$where o.state in ('open', 'waiting', 'pending_approval')$q$, $q$where o.state in ('open', 'waiting', 'pending_approval') and (o.owed or o.kind <> 'contact' and o.due_on >= day.today)$q$);
select ops.swap_text('life.record_buckets(timestamptz, text)', 'from day, life.reminder r', 'from day, life.item_reminder r');
select ops.swap_text('life.work_list(timestamptz, text)', 'from life.obligation o', 'from life.item o');
-- What nobody owes is no work that is left at the end of a day, unless it is for that day.
select ops.swap_text('life.unfinished(timestamptz, text)', $q$from life.obligation o where o.state in ('open', 'waiting', 'pending_approval')$q$, $q$from life.item o where o.state in ('open', 'waiting', 'pending_approval') and o.owed$q$);
select ops.swap_text('life.unfinished(timestamptz, text)', 'from life.reminder m', 'from life.item_reminder m');
select ops.swap_text('life.unfinished(timestamptz, text)', 'left join life.obligation o', 'left join life.item o');
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', 'from life.obligation x', 'from life.item x');
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$from life.reminder m
       where m.obligation_id$q$, $q$from life.item_reminder m
       where m.obligation_id$q$);
select ops.swap_text('life.reminder_days(uuid, uuid, date, date)', 'from life.reminder r', 'from life.item_reminder r');
select ops.swap_text('life.next_reminder(uuid)', 'from life.reminder r', 'from life.item_reminder r');
select ops.swap_text('report.candidates(timestamptz, text, text[], timestamptz)', 'from life.reminder r', 'from life.item_reminder r');
select ops.swap_text('report.candidates(timestamptz, text, text[], timestamptz)', 'from life.obligation o', 'from life.item o');

select ops.swap_text('life.task_set(timestamptz)', 'o.created_at, o.state in (''done'', ''cancelled'') as closed', 'o.created_at, o.owed, o.state in (''done'', ''cancelled'') as closed');
select ops.swap_text('life.task_set(timestamptz)', 'not i.closed and (i.due_at < p_at or i.due_on < t.day) as overdue', 'not i.closed and i.owed and (i.due_at < p_at or i.due_on < t.day) as overdue');
select ops.swap_text('life.task_set(timestamptz)', $q$from life.item o where o.state <> 'withdrawn' and o.kind <> 'writeback'$q$,
  $q$from life.item o, t where o.state <> 'withdrawn' and o.kind <> 'writeback' and (o.owed or o.kind = 'contact' or o.state in ('done', 'cancelled') or o.due_on >= t.day - 30)$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', 'v_late := v_open and coalesce(', 'v_late := v_open and o.owed and coalesce(');
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$when v_late then 'lapsed'$q$, $q$when v_late or not o.owed and o.kind <> 'contact' and v_day < c_today then 'lapsed'$q$);

------------------------------------------------------------------------------------------------------------------------
-- Writing such an item, and what its record decides
------------------------------------------------------------------------------------------------------------------------

select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'repeat_from,repeat_evidence_id,quiet}', 'repeat_from,repeat_anchor,repeat_evidence_id,made_from_id,made_from_kind,subject_id,quiet}');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'repeat_evidence_id uuid, quiet boolean)', 'repeat_evidence_id uuid, repeat_anchor date, made_from_id uuid, made_from_kind text, subject_id uuid, quiet boolean)');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'previous_id, created_by_receipt, health_subject_id, health_also)', 'previous_id, created_by_receipt, health_subject_id, health_also, made_from_id, made_from_kind, subject_id)');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'case when v.repeat_every is not null then v_due end', 'case when v.repeat_every is not null then coalesce(v.repeat_anchor, v_due) end');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', $q$p_receipt, c_marker[1], nullif(c_marker[2:], '{}'))$q$, $q$p_receipt, c_marker[1], nullif(c_marker[2:], '{}'), v.made_from_id, v.made_from_kind, v.subject_id)$q$);
select ops.swap_text('life.make_next(uuid, uuid, uuid)', $q$created_by_receipt, health_subject_id, health_also)
  values$q$, $q$created_by_receipt, health_subject_id, health_also, made_from_id, made_from_kind, subject_id)
  values$q$);
select ops.swap_text('life.make_next(uuid, uuid, uuid)', $q$    o.health_subject_id, o.health_also);$q$, $q$    o.health_subject_id, o.health_also, o.made_from_id, o.made_from_kind, o.subject_id);$q$);
-- A birthday of the 29th of February keeps that day, also when it is first a 28th.
select ops.swap_text('life.change_item(uuid, jsonb, text, text, uuid, uuid, text)', 'repeat_from,repeat_evidence_id,case_id}', 'repeat_from,repeat_anchor,repeat_evidence_id,case_id}');
select ops.swap_text('life.change_item(uuid, jsonb, text, text, uuid, uuid, text)', 'n.repeat_anchor := v_due;', 'if not p_changes ? ''repeat_anchor'' then n.repeat_anchor := v_due; end if;');

select ops.swap_text('life.refuse_changes(uuid, jsonb)', $q$    if not v_own and v_key not in$q$, $q$    -- The words, the type, the date and the amount of a fact stand in its record. A birthday has nothing else to change than when and how it reminds.
    if o.made_from_kind is not null and (v_key in ('what', 'type', 'due', 'amount') or o.kind = 'birthday' and v_key in ('waiting', 'repeats')) then
      return ops.issue(jsonb_build_array('changes', v_key), 'issue.belongs_to_record');
    end if;
    if not v_own and v_key not in$q$);
select ops.swap_text('life.change_open_item(uuid, integer, text, jsonb, uuid, text)', $q$  if p_action in ('correct', 'done', 'cancel') and not v_open$q$, $q$  if o.made_from_kind is not null and p_action = 'withdraw' then return ops.issue('["action"]', 'issue.belongs_to_record'); end if;
  if o.made_from_kind is not null and o.kind = 'birthday' and p_action in ('done', 'cancel') then return ops.issue('["action"]', 'issue.not_allowed'); end if;
  if p_action in ('correct', 'done', 'cancel') and not v_open$q$);
select ops.swap_text('life.item_steps(uuid)', $q$o.repeat_every is not null as repeats,$q$, $q$o.repeat_every is not null as repeats, o.made_from_kind is not null as of_fact, o.made_from_kind is not null and o.kind = 'birthday' as yearly,$q$);
select ops.swap_text('life.item_steps(uuid)', $q$s.state in ('open', 'waiting') and not s.standing),$q$, $q$s.state in ('open', 'waiting') and not s.standing and not s.yearly),$q$);
select ops.swap_text('life.item_steps(uuid)', $q$s.open and s.needs is null, 'needs'$q$, $q$s.open and s.needs is null and not s.yearly, 'needs'$q$);
select ops.swap_text('life.item_steps(uuid)', $q$'decision', 'scope_needed', s.open and s.repeats)$q$, $q$'decision' and not s.yearly, 'scope_needed', s.open and s.repeats)$q$);
select ops.swap_text('life.item_steps(uuid)', $q$s.may and s.own and s.state <> 'withdrawn'$q$, $q$s.may and s.own and not s.of_fact and s.state <> 'withdrawn'$q$);
-- The person whom an item names for itself comes before the one of its event.
select ops.swap_text('life.item_row(uuid, timestamptz)', 'else array[e.subject_id] end', 'else array[coalesce(o.subject_id, e.subject_id)] end');

------------------------------------------------------------------------------------------------------------------------
-- A search finds the day as the pages show it, and an entry of a day is read where no time was said (N317)
------------------------------------------------------------------------------------------------------------------------

select ops.swap_text('report.found_json(text, uuid, text[], timestamptz, timestamptz, text)', 'from life.obligation o where o.obligation_id = p_id', 'from life.item o where o.obligation_id = p_id');
select ops.swap_text('report.found_json(text, uuid, text[], timestamptz, timestamptz, text)', 'from life.reminder m', 'from life.item_reminder m');
select ops.swap_text('life.entry_day(text, life.event_version, text)', $q$case when p_kind = 'calendar_entry' then$q$,
  $q$case when p_kind in ('calendar_entry', 'event', 'decision', 'review', 'experience', 'case') then$q$);

drop function ops.swap_text(regprocedure, text, text);
