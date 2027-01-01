-- PA-02 part A, correction: 0056 and 0060 fill columns of rows that stood before them, and read life.contract and access.tenant
-- for it. Both tables have forced row security, which shows no row to the role that migrates. So a database with rows kept its
-- reminders without the day they are for, and its invoices without the word that their marker came from the contract. Such a
-- reminder would not move with its item. A migration that reads a table for a fill has to lift its row security as well.

alter table access.tenant no force row level security;
alter table life.contract no force row level security;
alter table life.invoice no force row level security;
alter table life.reminder no force row level security;
alter table life.obligation no force row level security;
alter table life.event no force row level security;
alter table life.event_version no force row level security;

-- The same statement as in 0060, for rows that still have no day. A second one for a day that has one already stays without.
with day as (
  select r.tenant_id, r.reminder_id, r.obligation_id, r.event_id, r.state, r.for_date, coalesce(r.remind_on, (r.remind_at at time zone t.zone)::date) as day,
    case when r.obligation_id is null then coalesce(v.due_on, (v.starts_at at time zone t.zone)::date) else coalesce(o.due_on, (o.due_at at time zone t.zone)::date) end as due
  from life.reminder r join access.tenant t on t.tenant_id = r.tenant_id
  left join life.obligation o on o.tenant_id = r.tenant_id and o.obligation_id = r.obligation_id
  left join life.event e on e.tenant_id = r.tenant_id and e.event_id = r.event_id
  left join life.event_version v on v.tenant_id = e.tenant_id and v.event_id = e.event_id and v.version_no = e.row_version
), once as (
  select d.*, row_number() over (partition by d.tenant_id, d.obligation_id, d.event_id, d.due, d.lead order by d.state, d.day, d.reminder_id) as n
  from (select x.*, case when x.due >= x.day then x.due - x.day end as lead from day x) d where d.for_date is null and d.due is not null
)
update life.reminder r set for_date = x.due, lead_days = x.lead
from once x where x.tenant_id = r.tenant_id and x.reminder_id = r.reminder_id and x.n = 1 and not exists (
  select 1 from life.reminder k where k.tenant_id = x.tenant_id and coalesce(k.obligation_id, k.event_id) = coalesce(x.obligation_id, x.event_id) and k.for_date = x.due and k.lead_days is not distinct from x.lead);

update life.invoice x set health_taken = true from life.contract c
where c.tenant_id = x.tenant_id and c.contract_id = x.contract_id and c.health_subject_id = x.health_subject_id and not x.health_taken;

alter table access.tenant force row level security;
alter table life.contract force row level security;
alter table life.invoice force row level security;
alter table life.reminder force row level security;
alter table life.obligation force row level security;
alter table life.event force row level security;
alter table life.event_version force row level security;
