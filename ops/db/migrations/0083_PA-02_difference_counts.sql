-- PA-02 part D: what an open difference does to the lists (Data Design 09, A calendar or task change, rule 6).
-- Until a person says which value stands, the earlier one holds for Today, the agenda, the lists and the reminder, and what is cancelled on
-- one side only still stands. The event is one member of the processing failures until the later of its two days has passed.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text constant text := pg_get_functiondef(p_function);
begin
  if p_was = p_now or array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception 'the text must occur once in %', p_function using errcode = '22023'; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The open differences
------------------------------------------------------------------------------------------------------------------------

-- One open difference at one target. starts_at, ends_at, day and last are the earlier value of the other side, and null when the value of
-- Aidar is the earlier one. stands: it is cancelled here and not there, so it still counts. until is the later last day of both.
create type life.gap as (target uuid, event_id uuid, item_id uuid, covers text[], stands boolean, earlier boolean, starts_at timestamptz, ends_at timestamptz, day date, last date, own_day date, until date);

-- The last day of a time
create function life.part_last(p_part jsonb) returns date language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((x.part ->> 'last')::date, (x.part ->> 'first')::date,
    -- An entry that ends at midnight does not last into the next day.
    greatest((x.part ->> 'start')::timestamptz at time zone z.zone, (x.part ->> 'end')::timestamptz at time zone z.zone - interval '1 microsecond')::date)
  from (select life.time_as(life.time_part(p_part), 'calendar') as part) x, (select access.ctx_zone() as zone) z
$$;

create function life.gap_at(t life.external_target) returns setof life.gap language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select t.external_target_id, t.event_id, (d ->> 'item')::uuid, array(select jsonb_array_elements_text(d -> 'covers')), x.stands, y.earlier,
    case when y.earlier then (x.there ->> 'start')::timestamptz end, case when y.earlier then (x.there ->> 'end')::timestamptz end,
    case when y.earlier then (life.part_start(x.there) at time zone access.ctx_zone())::date end, case when y.earlier then life.part_last(x.there) end,
    (life.part_start(x.own) at time zone access.ctx_zone())::date, greatest(life.part_last(x.own), life.part_last(x.there))
  from (select life.compare(t) as d offset 0) c
  cross join lateral (select coalesce(d #>> '{a,state}' = 'cancelled', false) as stands, life.side_part(life.aidar_side(t.event_id, t.purpose), 'time') as own,
    life.time_as(case when d -> 'covers' ? 'time' then nullif(d #> '{o,time}', 'null') when d #>> '{a,state}' = 'cancelled' then nullif(life.time_part(life.seen(t)), '{}') end, 'calendar') as there offset 0) x
  cross join lateral (select coalesce(life.part_start(x.there) < coalesce(life.part_start(x.own), 'infinity'), false) as earlier) y
  where d ->> 'state' = 'open'
$$;

-- The open differences that still count on a day. The comparison is dear, so an entry that plainly agrees and one of the past are left out first.
create function life.open_gaps(p_today date) returns setof life.gap language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select g.* from life.external_target t
  join life.event e on e.event_id = t.event_id
  left join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  cross join lateral (select t.last_reading as now, t.base_value = '{}' and t.written = '{}' and t.answer is null and t.intended_title is null and e.state not in ('cancelled', 'withdrawn')
    and t.last_reading -> 'present' = 'true' and not t.last_reading ? 'unknown' and t.last_reading ->> 'state' is distinct from 'cancelled' as calm) r
  cross join lateral (select case when not coalesce(r.calm, false) then false
    when t.purpose = 'calendar' then v.title = r.now ->> 'title' and case when v.starts_at is not null then v.starts_at = (r.now ->> 'start')::timestamptz and v.ends_at is not distinct from (r.now ->> 'end')::timestamptz
      else v.fields ->> 'first' = r.now ->> 'first' and v.fields ->> 'last' is not distinct from r.now ->> 'last' end
    else (t.occurrence_on is null or t.occurrence_on::text = r.now ->> 'day') and (select count(*) = 1 and bool_and(o.title = r.now ->> 'title' and o.due_on::text is not distinct from case when r.now ->> 'time' is null then r.now ->> 'day' end
        and o.due_at is not distinct from (r.now ->> 'due_at')::timestamptz) from life.item o where (o.event_id = e.event_id or o.obligation_id = e.for_item_id) and o.state in ('open', 'waiting', 'pending_approval')) end as agrees) c
  cross join lateral (select * from life.gap_at(t) where case when coalesce(c.agrees, false) then false else
    coalesce(greatest(life.part_last(life.aidar_side(t.event_id, t.purpose)), life.part_last(r.now), life.part_last(t.base_value #> '{time,value}'),
      (select max(life.part_last(f.provider_readback)) from life.effect f where f.external_target_id = t.external_target_id and f.provider_readback is not null)) >= p_today, true) end) g
  where t.state = 'active' and coalesce(g.until >= p_today, true)
$$;

-- Those of one event, and of the events that an approval made for an open item, whatever the day.
create function life.gaps_of(p_event uuid, p_item uuid) returns setof life.gap language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select g.* from life.external_target t cross join lateral life.gap_at(t) g
  where t.state = 'active' and t.event_id in (select p_event union all select e.event_id from life.event e where e.for_item_id = p_item)
$$;

-- The dates that hold for an open item: its own, or the earlier one of an open difference. The item of an appointment follows it only
-- when it has its day, and keeps to days when it has no time.
create function life.item_gap(p_item uuid, p_event uuid, p_on date, p_at timestamptz) returns setof life.gap language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select g.target, g.event_id, g.item_id, g.covers, g.stands, g.earlier, case when g.item_id is not null or p_on is null then g.starts_at end, g.ends_at, g.day, g.last, g.own_day, g.until
  from life.gaps_of(p_event, p_item) g where g.item_id = p_item or g.item_id is null and g.covers && '{time,state}' and g.own_day = life.local_day(p_on, p_at) order by g.earlier desc, g.day, g.target limit 1
$$;
create function life.event_gap(p_event uuid) returns setof life.gap language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select * from life.gaps_of(p_event, null) g where g.event_id = p_event order by g.earlier desc, g.day, g.target limit 1
$$;

-- The reminder of the earlier value, beside the one that the value of Aidar has. It has the same lead days.
create function life.gap_reminder(g life.gap) returns date language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select min(x.day - r.lead_days) from (select coalesce(g.day, case when g.stands then g.own_day end) as day) x, life.reminder r
  where (r.event_id = g.event_id or r.obligation_id = coalesce(g.item_id, life.item_of(g.event_id))) and r.lead_days is not null and x.day is not null
    and (r.state <> 'cancelled' or r.for_date in (x.day, g.own_day))
$$;

------------------------------------------------------------------------------------------------------------------------
-- Home and the lists
------------------------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION life.record_buckets(p_at timestamp with time zone, p_zone text)
 RETURNS TABLE(object_kind text, object_id uuid, bucket text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'life', 'pg_temp'
AS $function$
  with day as (
    select d.today, d.today::timestamp at time zone p_zone as starts, (d.today + 1)::timestamp at time zone p_zone as ends
    from (select (p_at at time zone p_zone)::date as today) d
  ), gap as materialized (
    select g.* from day, life.open_gaps(day.today) g
  ), early as materialized (
    select distinct on (o.obligation_id) o.obligation_id as item_id, g.stands and g.item_id is not null as stands, g.earlier, case when g.item_id is not null or o.due_on is null then g.starts_at end as starts_at, g.day from gap g
    join life.item o on o.obligation_id = g.item_id or g.item_id is null and o.event_id = g.event_id and life.local_day(o.due_on, o.due_at) = g.own_day
    where g.earlier or g.stands order by o.obligation_id, g.earlier desc, g.day
  ), item as (
    select o.obligation_id, o.event_id, o.due_at, o.due_on, o.created_at, b.* from day, (select x.obligation_id, x.event_id, x.owed, x.kind, x.state, x.waiting_on, x.created_at, coalesce(g.stands and x.state <> 'done', false) as stands,
        case when g.earlier then g.starts_at else x.due_at end as due_at, case when g.earlier then case when g.starts_at is null then g.day end else x.due_on end as due_on
      from life.item x left join early g on g.item_id = x.obligation_id) o
    cross join lateral (select o.owed and (o.due_at < p_at or o.due_on < day.today) as overdue,
                               o.due_at >= p_at and o.due_at < day.ends or o.due_on = day.today as due_today,
                               o.waiting_on is not null as waits, o.state = 'pending_approval' as asks) b
    where (o.state in ('open', 'waiting', 'pending_approval') or o.stands) and (o.owed or o.kind <> 'contact' and o.due_on >= day.today)
  )
  select 'obligation', i.obligation_id, x.bucket from item i
  cross join lateral (values ('overdue', i.overdue), ('due_today', i.due_today), ('waiting_on_others', i.waits),
    ('approval_needed', i.asks), ('open_undated', i.due_at is null and i.due_on is null and not i.waits and not i.asks)) x (bucket, holds)
  where x.holds
  union all
  select 'proposal', p.proposal_id, x.bucket from life.proposal p
  cross join lateral (values ('approval_needed', true), ('pending_writeback', p.changes_provider)) x (bucket, holds)
  where p.state = 'proposed' and (p.expires_at is null or p.expires_at > p_at) and x.holds and not life.is_held(p)
  union all
  -- An approved change that nobody ended, and one that the provider may hold although it was ended. A list is one object, and
  -- one change is in one of the two counts only.
  select 'proposal', c.proposal_id, case when bool_or(c.late_open or c.state = 'failed') then 'processing_failures' else 'pending_writeback' end
  from life.approved_change c join life.proposal p on p.proposal_id = c.proposal_id
  where p.state <> 'proposed' and (c.late_open or p.state = 'approved' and c.ended_at is null and c.state <> 'verified') group by c.proposal_id
  union all
  select 'exception', e.exception_id, 'processing_failures' from ops.exception e
  where e.state = 'open' and e.kind in ('failed_read', 'held_read', 'partial_read', 'marked_urgent_unplaced', 'unknown_location', 'calendar_held', 'calendar_emptied') and (e.kind = 'marked_urgent_unplaced' or not source.on_hold(array[e.evidence_id]))
  union all
  -- A message that waits for a person counts as the open item of its event, else as the event, else as itself. So one renewal
  -- is one object, however many messages wait.
  (select case when i.obligation_id is not null then 'obligation' when v.event_id is not null then 'event' else 'exception' end,
    coalesce(i.obligation_id, v.event_id, e.exception_id), 'processing_failures'
  from ops.exception e
  left join life.event v on v.event_id = e.object_id
  left join lateral (select x.obligation_id from item x where x.event_id = e.object_id order by x.created_at, x.obligation_id limit 1) i on true
  where e.state = 'open' and e.kind = 'held_message' and not source.on_hold(array[e.evidence_id])
  union
  -- So does an event with an open difference, unless a failed change of it is there already.
  select case when x.item_id is null then 'event' else 'obligation' end, coalesce(x.item_id, x.event_id), 'processing_failures'
  from (select g.event_id, coalesce((array_agg(g.item_id) filter (where g.item_id is not null))[1],
      (select i.obligation_id from item i where i.event_id = g.event_id order by i.created_at, i.obligation_id limit 1)) as item_id from gap g group by g.event_id) x
  where not exists (select 1 from life.approved_change c join life.proposal p on p.proposal_id = c.proposal_id join life.external_target t on t.external_target_id = c.external_target_id
    where t.event_id = x.event_id and p.state <> 'proposed' and (c.late_open or p.state = 'approved' and c.ended_at is null and c.state = 'failed')))
  union all
  -- A reminder is active from its day on. A deferred one is in no count before.
  (select case when r.event_id is null then 'obligation' else 'event' end, coalesce(r.event_id, r.obligation_id), 'active_reminders'
  from day, life.item_reminder r
  left join item i on i.obligation_id = r.obligation_id
  left join life.event e on e.event_id = r.event_id
  where r.state = 'active' and (r.remind_on <= day.today or r.remind_at < day.ends)
    and (i.obligation_id is not null or e.state not in ('cancelled', 'done', 'withdrawn') and not life.event_held(e.event_id))
  union
  select case when r.event_id is null then 'obligation' else 'event' end, coalesce(r.event_id, r.obligation_id), 'active_reminders'
  from day, gap g join life.reminder r on r.event_id = g.event_id or r.obligation_id = g.item_id or g.item_id is null and r.obligation_id in (select i.obligation_id from item i where i.event_id = g.event_id)
  left join item i on i.obligation_id = r.obligation_id
  cross join lateral (select coalesce(g.day, case when g.stands then g.own_day end) as day) x
  where (r.event_id is not null and (g.stands or g.item_id is null or exists (select 1 from item n where n.obligation_id = g.item_id)) or i.obligation_id is not null) and r.lead_days is not null
    and (r.state <> 'cancelled' or r.for_date in (x.day, g.own_day)) and x.day - r.lead_days <= day.today and not life.event_held(g.event_id))
  union all
  select 'event', e.event_id, 'agenda_today' from day, life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  left join (select distinct on (x.event_id) x.* from gap x where x.earlier or x.stands order by x.event_id, x.earlier desc, x.day) g on g.event_id = e.event_id
  cross join lateral (select case when g.earlier then g.starts_at else v.starts_at end as starts_at, case when g.earlier then g.ends_at else v.ends_at end as ends_at,
    case when g.earlier then g.day::text else v.fields ->> 'first' end as first, case when g.earlier then g.last::text else v.fields ->> 'last' end as last) w
  where (e.state = 'confirmed' or g.stands) and v.fields ->> 'response' is distinct from 'declined'
    and (w.starts_at < day.ends and (w.starts_at >= day.starts or w.ends_at > day.starts)
      -- An entry of whole days has its days and no time.
      or w.starts_at is null and (e.kind = 'calendar_entry' or g.earlier) and to_char(day.today, 'YYYY-MM-DD') collate "C" between w.first and w.last) and not life.event_held(e.event_id)
$function$;


-- A row names what waits: an amount, a message or the two values.
create or replace function life.why_waits(p_event uuid) returns text language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when exists (select 1 from life.waiting_amounts(p_event)) then 'why.amount_waits' when exists (select 1 from ops.exception e where e.object_id = p_event and e.state = 'open' and e.kind = 'held_message') then 'why.message_waits' else 'why.differs' end
$$;
create function life.answer_gap(p_covers text[]) returns text language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when 'state' = any (p_covers) then 'action.choose_state' when 'time' = any (p_covers) then 'action.choose_day' else 'action.choose_text' end
$$;

CREATE OR REPLACE FUNCTION life.task_set(p_at timestamp with time zone)
 RETURNS TABLE(kind text, id uuid, day date, due_at timestamp with time zone, rank integer, made_at timestamp with time zone, closed_on date, closed_at timestamp with time zone, overdue boolean, due_30 boolean, waits boolean, closed boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'life', 'pg_temp'
AS $function$
  with t as (select access.ctx_zone() as zone, (p_at at time zone access.ctx_zone())::date as day),
  gap as materialized (
    select g.* from t, life.open_gaps(t.day) g where g.earlier or g.stands
  ), early as materialized (
    select distinct on (o.obligation_id) o.obligation_id as item_id, case when g.item_id is not null or o.due_on is null then g.starts_at end as starts_at, g.day from gap g
    join life.item o on o.obligation_id = g.item_id or g.item_id is null and o.event_id = g.event_id and life.local_day(o.due_on, o.due_at) = g.own_day where g.earlier order by o.obligation_id, g.day
  ), item as materialized (
    select o.obligation_id, o.event_id, o.priority, o.waiting_on is not null as waits, case when g.item_id is null then o.due_on when g.starts_at is null then g.day end as due_on, case when g.item_id is null then o.due_at else g.starts_at end as due_at,
      o.done_on, o.created_at, o.owed, o.state in ('done', 'cancelled') as closed
    from t, life.item o left join early g on g.item_id = o.obligation_id where o.state <> 'withdrawn' and o.kind <> 'writeback' and (o.owed or o.kind = 'contact' or o.state in ('done', 'cancelled') or o.due_on >= t.day - 30) offset 0
  ), row as (
    select 'item' as kind, i.obligation_id as id, coalesce(i.due_on, (i.due_at at time zone t.zone)::date) as day, i.due_at, i.priority, i.created_at as made_at,
      case when i.closed then coalesce(i.done_on, (coalesce(v.recorded_at, i.created_at) at time zone t.zone)::date) end as closed_on,
      case when i.closed then coalesce(v.recorded_at, i.created_at) end as closed_at, not i.closed and i.owed and (i.due_at < p_at or i.due_on < t.day) as overdue, i.waits and not i.closed as waits, i.closed
    from t, item i left join lateral (select x.recorded_at from life.record_version x where i.closed and x.record_kind = 'deadline' and x.record_id = i.obligation_id
      and x.action in ('done', 'cancelled') order by x.version_no desc limit 1) v on true
    union all
    select 'date', d.event_id, d.day, d.starts_at, null, d.created_at, null, null, false, false, false
    from t, lateral (select e.event_id, e.created_at, case when g.earlier then g.day else life.entry_day(e.kind, v, t.zone) end as day, v.due_on, case when g.earlier then g.starts_at else v.starts_at end as starts_at,
        case when g.earlier then coalesce(g.ends_at, g.starts_at) else coalesce(v.ends_at, v.starts_at) end as ends_at, case when g.earlier then g.last else (v.fields ->> 'last')::date end as last
      from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      left join (select distinct on (x.event_id) x.* from gap x order by x.event_id, x.earlier desc, x.day) g on g.event_id = e.event_id
      where e.for_item_id is null and e.kind <> 'case' and (e.state not in ('withdrawn', 'cancelled', 'done') or g.stands) and not exists (select 1 from item i where i.event_id = e.event_id)
        and (v.due_on is not null or exists (select 1 from life.reminder r where r.event_id = e.event_id and r.state <> 'cancelled')) offset 0) d
    where case when d.due_on is not null or d.day is null then coalesce(d.day, t.day) >= t.day - 30 when d.starts_at is not null then d.ends_at >= p_at else coalesce(d.last, d.day) >= t.day end
      and not life.event_held(d.event_id)
    union all
    select 'date', r.reminder_id, r.day, null, null, r.made_at, null, null, false, false, false from t, life.trigger_reminders() r where r.day >= t.day - 30
  )
  select r.kind, r.id, r.day, r.due_at, case r.priority when 'high' then 1 when 'medium' then 2 when 'low' then 4 else 3 end, r.made_at, r.closed_on, r.closed_at,
    coalesce(r.overdue, false), not r.closed and r.day between t.day and t.day + 30, r.waits, r.closed
  from row r, t
$function$;

-- The rows behind the counts
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$  v_party  text;
begin$q$, $q$  v_party  text;
  g        life.gap;
begin$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$    v_health := o.health_subject_id is not null;
$q$, $q$    v_health := o.health_subject_id is not null;
    select * into g from life.item_gap(p_id, o.event_id, o.due_on, o.due_at) x where coalesce(x.until >= (p_at at time zone p_zone)::date, true);
    if g.earlier then
      o.due_at := g.starts_at;
      o.due_on := case when g.starts_at is null then g.day end;
    end if;
$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$    v_action := case
      when v_health then$q$, $q$    v_action := case
      when v_why = 'why.differs' then life.answer_gap(g.covers)
      when v_health then$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$       where m.obligation_id = o.obligation_id and m.state = 'active') as remind_on into r;$q$, $q$       where m.obligation_id = o.obligation_id and m.state = 'active') as remind_on into r;
    r.remind_on := least(r.remind_on, life.gap_reminder(g));$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$where e.event_id = p_id;
    v_health := r.health;
    v_action := case when v_health$q$, $q$where e.event_id = p_id;
    v_health := r.health;
    select * into g from life.event_gap(p_id) x where coalesce(x.until >= (p_at at time zone p_zone)::date, true);
    if g.earlier then
      r.starts_at := g.starts_at;
      r.ends_at := g.ends_at;
    end if;
    r.remind_on := least(r.remind_on, life.gap_reminder(g));
    v_action := case when v_why = 'why.differs' then life.answer_gap(g.covers) when v_health$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$'waiting_party', r.party) || life.said_mark(p_kind, p_id);$q$, $q$'waiting_party', r.party) || life.said_mark(p_kind, p_id)
    || case when v_why = 'why.differs' then jsonb_build_object('opens', jsonb_build_object('kind', 'difference', 'id', g.event_id)) else '{}' end;$q$);

CREATE OR REPLACE FUNCTION life.next_appointment(p_at timestamp with time zone, p_zone text, p_sources jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'life', 'pg_temp'
AS $function$
  with today as (
    select e.event_id, v.title, case when g.earlier then g.starts_at else v.starts_at end as starts_at, case when g.earlier then g.ends_at else v.ends_at end as ends_at, e.health_subject_id is not null as health,
      e.health_subject_id is null and e.kind = 'calendar_entry' and v.fields ?| '{series_ref,project_id}' as brief
    from life.bucket_members(p_at, p_zone) m
    join life.event e on e.event_id = m.object_id
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    left join lateral (select * from life.event_gap(e.event_id) x where coalesce(x.until >= (p_at at time zone p_zone)::date, true)) g on true
    where m.bucket = 'agenda_today'
  )
  select jsonb_build_object('record_id', t.event_id, 'starts_at', t.starts_at, 'ends_at', t.ends_at,
    'title', case when t.health then life.neutral_title(t.event_id) else jsonb_build_object('text', t.title) end,
    'source_alias', life.calendar_of(t.event_id),
    'conflict', (select jsonb_build_object('record_id', o.event_id, 'starts_at', x.starts_at, 'ends_at', x.ends_at, 'overlap_minutes', x.minutes,
        'title', case when o.health then life.neutral_title(o.event_id) else jsonb_build_object('text', o.title) end)
      from today o
      cross join lateral (select greatest(o.starts_at, t.starts_at) as starts_at, least(o.ends_at, t.ends_at) as ends_at) y
      cross join lateral (select y.*, floor(extract(epoch from y.ends_at - y.starts_at) / 60)::int as minutes) x
      where o.event_id <> t.event_id and (o.title, o.starts_at, o.ends_at) is distinct from (t.title, t.starts_at, t.ends_at) and o.ends_at is not null and t.ends_at is not null and x.minutes >= 1
      order by o.starts_at, o.event_id limit 1),
    'meeting_brief_available', t.brief,
    'verified_at', (select case when bool_and(x ->> 'calendar_through' is not null) then min((x ->> 'calendar_through')::timestamptz) end
                    from jsonb_array_elements(p_sources) x where x -> 'affects' ? 'next_appointment'))
  from today t where t.starts_at > p_at order by t.starts_at, t.event_id limit 1
$function$;

-- The lists of tasks and dates
drop function life.item_provider(uuid);
create function life.item_provider(p_id uuid) returns jsonb language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('source_alias', coalesce(c.account_alias, x.provider), 'task_open', coalesce((s.now ->> 'present')::boolean, true) and not coalesce(s.now ? 'completed_at', false), 'last_read_at', s.now -> 'at')
  from life.external_target x left join source.connection c on c.connection_id::text = x.target_ref cross join lateral (select life.seen(x) as now offset 0) s
  where x.event_id in (select life.page_events(p_id)) and x.purpose = 'task' and x.state = 'active' order by x.recorded_at desc, x.external_target_id limit 1
$$;
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$  v_action  text;
begin$q$, $q$  v_action  text;
  g         life.gap;
begin$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$  v_open := o.state in ('open', 'waiting', 'pending_approval');
$q$, $q$  v_open := o.state in ('open', 'waiting', 'pending_approval');
  select * into g from life.item_gap(o.obligation_id, o.event_id, o.due_on, o.due_at);
  if g.earlier and coalesce(g.until >= c_today, true) then
    o.due_at := g.starts_at;
    o.due_on := case when g.starts_at is null then g.day end;
  end if;
$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$v_action := case when not v_open then null$q$, $q$v_action := case when g.target is not null and not v_waits then replace(life.answer_gap(g.covers), 'action.', '') when not v_open then null$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$'provider', life.item_provider(o.event_id), 'difference_open', false,$q$, $q$'provider', life.item_provider(o.obligation_id), 'difference_open', g.target is not null,$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$'remind_on', case when v_open then m.next end,$q$, $q$'remind_on', case when v_open then least(m.next, (select x from life.gap_reminder(g) x where x >= c_today)) end,$q$);
select ops.swap_text('life.item_row(uuid, timestamptz)', $q$    || case when not v_open then '{}' else jsonb_build_object('opens',$q$, $q$    || case when g.target is not null and not v_waits then jsonb_build_object('opens', jsonb_build_object('kind', 'difference', 'id', g.event_id)) when not v_open then '{}' else jsonb_build_object('opens',$q$);
select ops.swap_text('life.date_row(uuid, timestamptz)', $q$  v_over    boolean;
begin$q$, $q$  v_over    boolean;
  g         life.gap;
begin$q$);
select ops.swap_text('life.date_row(uuid, timestamptz)', $q$  v_health := e.persons <> '{}';
$q$, $q$  v_health := e.persons <> '{}';
  select * into g from life.event_gap(p_event);
  if g.earlier and coalesce(g.until >= c_today, true) then
    e.due_on := null;
    e.starts_at := g.starts_at;
    e.ends_at := coalesce(g.ends_at, g.starts_at);
    e.day := g.day;
    e.last := g.last;
  end if;
$q$);
select ops.swap_text('life.date_row(uuid, timestamptz)', $q$when e.state = 'cancelled' then 'retired'$q$, $q$when e.state = 'cancelled' and g.stands is not true then 'retired'$q$);
select ops.swap_text('life.date_row(uuid, timestamptz)', $q$'remind_on', m.next,$q$, $q$'remind_on', least(m.next, (select x from life.gap_reminder(g) x where x >= c_today)),$q$);
select ops.swap_text('life.date_row(uuid, timestamptz)', $q$'provider', null, 'difference_open', false, 'possibly_same', null, 'closed', null, 'said_through', null, 'next_action', null);$q$, $q$'provider', null, 'difference_open', g.target is not null, 'possibly_same', null, 'closed', null, 'said_through', null,
    'next_action', case when g.target is not null then jsonb_build_object('label_key', life.answer_gap(g.covers), 'kind', replace(life.answer_gap(g.covers), 'action.', '')) end)
    || case when g.target is not null then jsonb_build_object('opens', jsonb_build_object('kind', 'difference', 'id', g.event_id)) else '{}' end;$q$);

-- The next reminder on the page of a record
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$    or m.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = e.event_id));
$q$, $q$    or m.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = e.event_id));
  v_reminder := least(v_reminder, (select life.gap_reminder(g) from life.event_gap(e.event_id) g));
$q$);

do $$
declare f text;
begin
  foreach f in array '{part_last,gap_at,open_gaps,gaps_of,item_gap,event_gap,gap_reminder,answer_gap,item_provider}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_app';
  end loop;
end $$;
drop function ops.swap_text(regprocedure, text, text);
