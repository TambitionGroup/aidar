-- PA-02, two rules about what a person said and what a source says.
-- 1. Data Design 09, "State of an open item", rule 6: a person can state how every item repeats, also one that a document made.
--    That writes a version of the item and changes nothing in the event.
-- 2. Data Design 09, "An amount that waits for a person", rule 7: an amount whose sources are only out of scope keeps its place and is
--    withheld, and the amount that a person chose needs no source.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- How an item repeats
------------------------------------------------------------------------------------------------------------------------

select ops.swap_text('life.refuse_changes(uuid, jsonb)', $q$if not v_own and v_key not in ('priority', 'waiting') then$q$,
  $q$if not v_own and v_key not in ('priority', 'waiting', 'repeats') then$q$);
-- It says nothing about the words of the item, so it has an action of its own: life.item_worded takes a correction for the word of the person.
select ops.swap_text('life.correct_item(uuid, jsonb, text, uuid)', $q$when p_new - 'priority' - 'waiting' <> '{}' then 'corrected'$q$,
  $q$when p_new - 'priority' - 'waiting' - 'repeats' <> '{}' then 'corrected' when p_new ? 'repeats' then 'repeats_changed'$q$);
select ops.swap_text('life.item_steps(uuid)', $q$o.kind = 'writeback' as standing,$q$,
  $q$o.kind = 'writeback' as standing, coalesce(o.due_on, o.due_at::date) is not null as dated,$q$);
select ops.swap_text('life.item_steps(uuid)', $q$'priority', jsonb_build_object($q$,
  $q$'repeat', jsonb_build_object('allowed', s.may and s.open and s.dated and not s.standing and not s.yearly), 'priority', jsonb_build_object($q$);

------------------------------------------------------------------------------------------------------------------------
-- Which amount stands
------------------------------------------------------------------------------------------------------------------------

drop function life.standing_amounts(uuid);
drop function life.named_amounts(uuid);

-- Every amount that a source gives for the event, or that a person typed, as in 0046. Two columns are new.
-- chosen: the amount that stood after the last answer of a person, also when the answer was to keep it. It needs no source.
-- counts: it takes part in the order. An amount whose source a person withdrew does not, one whose source is out of scope does.
create function life.named_amounts(p_event uuid) returns table (
  event_evidence_id uuid, evidence_id uuid, role text, amount numeric, currency text, revision_no integer, linked_at timestamptz,
  decided_at timestamptz, usable boolean, mail_at timestamptz, not_after timestamptz, drive_item_id uuid, file_revision integer,
  chosen boolean, counts boolean)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with named as (
    select x.event_evidence_id, x.evidence_id, x.role, x.amount, x.currency, x.revision_no, x.linked_at,
      coalesce(x.decided_at, case when s.kind = 'user_statement' then x.linked_at end) as decided_at, s.availability,
      t.mail_at, coalesce(t.mail_at, s.observed_at) as not_after, r.drive_item_id, r.revision_no as file_revision
    from life.event_evidence x
    join source.evidence s on s.tenant_id = x.tenant_id and s.evidence_id = x.evidence_id
    left join source.item_revision r on r.tenant_id = s.tenant_id and r.item_revision_id = s.item_revision_id
    cross join lateral (select case when s.kind = 'mail_reference' then s.source_at end as mail_at) t
    where x.event_id = p_event and x.role in ('quote', 'support') and x.amount is not null
  ), last_answer as (
    select n.currency, max(n.decided_at) as at from named n group by 1
  ), choice as (
    select distinct on (n.currency) n.event_evidence_id from named n join last_answer l on l.currency = n.currency
    where n.role = 'quote' and (n.linked_at <= l.at or n.decided_at = l.at)
    order by n.currency, n.linked_at desc, n.revision_no desc nulls last, n.event_evidence_id
  )
  select n.event_evidence_id, n.evidence_id, n.role, n.amount, n.currency, n.revision_no, n.linked_at, n.decided_at,
    n.availability in ('available', 'unverified'), n.mail_at, n.not_after, n.drive_item_id, n.file_revision,
    c.event_evidence_id is not null, n.availability <> 'suppressed' or c.event_evidence_id is not null
  from named n left join choice c on c.event_evidence_id = n.event_evidence_id
$$;

-- One amount stands per currency: the quote that was taken last, as long as one of its sources is left. When a person withdrew all of
-- them, the amount that the person chose stands, or the latest one that came after the choice, without those that were turned down.
-- withheld: every source of it that is left is out of scope, and no person chose it. It keeps its place and is shown nowhere.
create function life.standing_amounts(p_event uuid) returns table (
  currency text, event_evidence_id uuid, evidence_id uuid, amount numeric, withheld boolean)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with named as materialized (
    select a.*, max(a.decided_at) over (partition by a.currency) as answered_at, bool_or(a.chosen) over (partition by a.currency) as has_choice,
      first_value(a.amount) over (partition by a.currency
        order by a.role = 'quote' desc, a.linked_at desc, a.revision_no desc nulls last, a.event_evidence_id) as taken_last
    from life.named_amounts(p_event) a
  ), left_over as (
    select n.* from named n where n.counts and not (n.role = 'support' and n.decided_at is not null)
  ), stands as (
    select distinct on (n.currency) n.currency, n.amount from left_over n
    where n.amount = n.taken_last or not n.has_choice or n.chosen or n.linked_at > n.answered_at
    order by n.currency, n.amount = n.taken_last desc, case when n.chosen then n.answered_at else n.not_after end desc, n.linked_at desc, n.revision_no desc nulls last
  )
  select distinct on (n.currency) n.currency, n.event_evidence_id, n.evidence_id, n.amount, not n.usable and not n.chosen
  from stands s join left_over n on n.currency = s.currency and n.amount = s.amount
  order by n.currency, n.usable desc, n.chosen desc, n.role = 'quote' desc, n.not_after desc, n.linked_at desc, n.revision_no desc nulls last
$$;
grant execute on function life.named_amounts(uuid), life.standing_amounts(uuid) to aidar_app;

-- A new message is compared with an amount that is out of scope as before.
select ops.swap_text('life.place_amount(uuid, uuid, numeric, text)', $q$where a.usable and a.evidence_id <> p_evidence$q$, $q$where a.counts and a.evidence_id <> p_evidence$q$);

-- The page of an item says how its repetition can be changed, and which record it was made from: that one corrects it.
select ops.swap_text('api.get_task(jsonb)', $q$jsonb_build_object('correct', c_none, 'priority', c_none,$q$, $q$jsonb_build_object('correct', c_none, 'repeat', c_none, 'priority', c_none,$q$);
select ops.swap_text('api.get_task(jsonb)', $q$'versions', '[]'::jsonb, 'earlier', null, 'next', null$q$, $q$'versions', '[]'::jsonb, 'earlier', null, 'next', null, 'made_from', null$q$);
select ops.swap_text('api.get_task(jsonb)', $q$        where n.previous_id = o.obligation_id and n.state <> 'withdrawn'))$q$, $q$        where n.previous_id = o.obligation_id and n.state <> 'withdrawn'),
      'made_from', case when o.made_from_kind is not null then jsonb_build_object('kind', o.made_from_kind, 'id', o.made_from_id) end)$q$);

------------------------------------------------------------------------------------------------------------------------
-- An amount that is withheld is in no reading
------------------------------------------------------------------------------------------------------------------------

-- Where one amount stands for the whole event, the one in another currency does not take the place either.
select ops.swap_text('life.one_amount(uuid)', $q$case when count(*) = 1 then$q$, $q$case when count(*) = 1 and not bool_or(a.withheld) then$q$);
select ops.swap_text('life.present_amounts(uuid)', $q$from life.standing_amounts(p_event) s$q$, $q$from life.standing_amounts(p_event) s where not s.withheld$q$);
select ops.swap_text('api.choose_amount(jsonb)', $q$from life.standing_amounts(e.event_id) s where s.currency = w.currency$q$,
  $q$from life.standing_amounts(e.event_id) s where s.currency = w.currency and not s.withheld$q$);

-- The page of the event. The amount that a person chose is shown without its source when that is gone.
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$    select x.evidence_id, case when q.event_evidence_id is null$q$,
  $q$    select s.evidence_id, case when q.event_evidence_id is null$q$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$    join source.evidence s on s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified')
    left join source.connection c$q$, $q$    left join source.evidence s on s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified')
    left join source.connection c$q$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$q on q.event_evidence_id = x.event_evidence_id
    where x.event_id = e.event_id) l;$q$, $q$q on q.event_evidence_id = x.event_evidence_id and not q.withheld
    where x.event_id = e.event_id and num_nonnulls(s.evidence_id, q.event_evidence_id) > 0) l;$q$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$'original', array[(l ->> 'evidence_id')::uuid],$q$,
  $q$'original', array_remove(array[(l ->> 'evidence_id')::uuid], null),$q$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$where (l ->> 'current')::boolean and l ->> 'kind' <> 'payment'$q$,
  $q$where (l ->> 'current')::boolean and l ->> 'kind' <> 'payment' and l ->> 'evidence' is not null$q$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$  select min(coalesce(m.remind_on,$q$, $q$  -- The page says that an amount stands and cannot be shown, also when nothing else is known in its currency.
  select coalesce(jsonb_agg(coalesce(c, jsonb_build_object('currency', h.currency, 'lines', '[]'::jsonb, 'payment_evidence', 'missing', 'waiting', '[]'::jsonb, 'difference', null))
      || case when h.currency is not null then '{"withheld": "source_unavailable"}'::jsonb else '{}' end order by coalesce(c ->> 'currency', h.currency)), '[]') into v_compare
  from jsonb_array_elements(v_compare) c full join (select s.currency from life.standing_amounts(e.event_id) s where s.withheld) h on h.currency = c ->> 'currency';

  select min(coalesce(m.remind_on,$q$);

drop function ops.swap_text(regprocedure, text, text);
