-- Step PA-04: an amount that waits for a person (Data Design 09, An amount that waits for a person; row A-75).
-- 1. The time of the source decides which amount stands. Where no time can decide, the amount waits and a person is asked.
-- 2. What waits is one row of life.event_evidence with the role waiting. The question is one line of ops.exception.
-- 3. A held submission says why, and whether the operator may send the one message again with its time.

------------------------------------------------------------------------------------------------------------------------
-- What is stored
------------------------------------------------------------------------------------------------------------------------

-- The table only grows. A message that waits has a row for each reading that said something else, and the newest one counts.
-- It is answered when the same message gets a row as quote or support with that amount.
alter table life.event_evidence
  drop constraint event_evidence_role_check,
  add constraint event_evidence_role_check check (role in ('notice', 'term', 'quote', 'payment', 'support', 'waiting')),
  drop constraint event_evidence_tenant_id_event_id_evidence_id_role_key,
  add column reason     text check (reason ~ '^[a-z_]{1,64}$'),    -- why the amount waits
  add column decided_at timestamptz,                               -- when a person chose
  add column decided_by uuid,
  add check ((role = 'waiting') = (reason is not null)),
  add check (role <> 'waiting' or num_nulls(amount, revision_no) = 0),
  add check ((decided_at is null) = (decided_by is null)),
  add check (decided_at is null or role in ('quote', 'support'));
select ops.open_columns('life.event_evidence', '{reason,decided_at,decided_by}');
-- One message can be known with two amounts after a choice, and never twice with the same one.
create unique index event_evidence_amount on life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency) nulls not distinct
  where role <> 'waiting';
create unique index event_evidence_reading on life.event_evidence (tenant_id, event_id, evidence_id, revision_no) where role = 'waiting';

------------------------------------------------------------------------------------------------------------------------
-- Which amount stands
------------------------------------------------------------------------------------------------------------------------

-- Every amount that a source gives for the event, or that a person typed. named_at is the time of a mail. Everything else
-- is only known to be not later than the moment at which Aidar first stored it.
create function life.named_amounts(p_event uuid) returns table (
  event_evidence_id uuid, evidence_id uuid, role text, amount numeric, currency text, revision_no integer, linked_at timestamptz,
  decided_at timestamptz, usable boolean, mail_at timestamptz, not_after timestamptz, drive_item_id uuid, file_revision integer)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select x.event_evidence_id, x.evidence_id, x.role, x.amount, x.currency, x.revision_no, x.linked_at,
    coalesce(x.decided_at, case when s.kind = 'user_statement' then x.linked_at end), s.availability in ('available', 'unverified'),
    t.mail_at, coalesce(t.mail_at, s.observed_at), r.drive_item_id, r.revision_no
  from life.event_evidence x
  join source.evidence s on s.tenant_id = x.tenant_id and s.evidence_id = x.evidence_id
  left join source.item_revision r on r.tenant_id = s.tenant_id and r.item_revision_id = s.item_revision_id
  cross join lateral (select case when s.kind = 'mail_reference' then s.source_at end as mail_at) t
  where x.event_id = p_event and x.role in ('quote', 'support') and x.amount is not null
$$;

-- One amount stands per currency: the quote that was taken last. When its source was withdrawn, the latest amount that is
-- left stands, without those that a person turned down.
create function life.standing_amounts(p_event uuid) returns table (currency text, event_evidence_id uuid, evidence_id uuid, amount numeric)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select distinct on (n.currency) n.currency, n.event_evidence_id, n.evidence_id, n.amount
  from (select a.*, first_value(a.event_evidence_id) over (partition by a.currency
          order by a.role = 'quote' desc, a.linked_at desc, a.revision_no desc nulls last, a.event_evidence_id) as taken_last
        from life.named_amounts(p_event) a) n
  where n.usable and not (n.role = 'support' and n.decided_at is not null)
  order by n.currency, n.event_evidence_id = n.taken_last desc, n.not_after desc, n.linked_at desc, n.revision_no desc nulls last
$$;

-- The place of another amount than the one that stands, by the time of its source (Data Design 09, rules 1 to 3): quote,
-- support or waiting.
create function life.place_amount(p_event uuid, p_evidence uuid, p_amount numeric, p_currency text) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with new as (
    select case when s.kind = 'mail_reference' then s.source_at end as mail_at, r.drive_item_id, r.revision_no
    from source.evidence s left join source.item_revision r on r.tenant_id = s.tenant_id and r.item_revision_id = s.item_revision_id
    where s.evidence_id = p_evidence
  ), named as materialized (
    select * from life.named_amounts(p_event) a where a.currency = p_currency
  ), known as (
    select * from named a where a.usable and a.evidence_id <> p_evidence
  ), choice as (
    select max(a.decided_at) as at from named a
  ), standing as (
    select s.amount from life.standing_amounts(p_event) s where s.currency = p_currency
  )
  select case
    when not exists (select 1 from known) then 'quote'
    when exists (select 1 from known k, standing s where k.amount = s.amount and k.mail_at > new.mail_at) then 'support'
    when exists (select 1 from known k where k.drive_item_id = new.drive_item_id and k.file_revision > new.revision_no) then 'support'
    when new.mail_at > coalesce(choice.at, '-infinity') and not exists (select 1 from known k
      where k.amount <> p_amount and k.not_after >= new.mail_at and not coalesce(k.linked_at <= choice.at, false)) then 'quote'
    when new.drive_item_id is not null and choice.at is null and not exists (select 1 from known k
      where (k.drive_item_id = new.drive_item_id and k.file_revision < new.revision_no) is not true) then 'quote'
    else 'waiting' end
  from new, choice
$$;

-- What waits: the newest reading of a message whose amount was not answered. Nothing waits for a source that a person
-- withdrew or that is on hold, or for a renewal that was withdrawn.
create function life.waiting_amounts(p_event uuid) returns setof life.event_evidence
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select w.* from life.event_evidence w
  join source.evidence s on s.tenant_id = w.tenant_id and s.evidence_id = w.evidence_id and s.availability in ('available', 'unverified')
  join life.event e on e.tenant_id = w.tenant_id and e.event_id = w.event_id and e.state <> 'withdrawn'
  where w.event_id = p_event and w.role = 'waiting' and not exists (
    select 1 from life.event_evidence x where x.tenant_id = w.tenant_id and x.event_id = w.event_id and x.evidence_id = w.evidence_id
      and case when x.role = 'waiting' then x.revision_no > w.revision_no else (x.amount, x.currency) = (w.amount, w.currency) end)
$$;
grant execute on function life.named_amounts(uuid), life.standing_amounts(uuid), life.place_amount(uuid, uuid, numeric, text),
  life.waiting_amounts(uuid) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The question and its end
------------------------------------------------------------------------------------------------------------------------

-- The lines that ask about one message and one renewal. One message can name several. A line of a message that fits no
-- single renewal is known by the digest of what the message says.
create function life.open_questions(p_evidence uuid, p_event uuid, p_business bytea default null) returns setof ops.exception
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select x.* from ops.exception x
  where x.kind = 'held_message' and x.state = 'open' and x.evidence_id = p_evidence
    and case when x.object_id is null then x.business_key = p_business else x.object_id = p_event end
$$;

create function life.close_questions(p_evidence uuid, p_event uuid, p_business bytea, p_reason text, p_by uuid default null) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = p_reason, closed_by = p_by
  where x.exception_id in (select q.exception_id from life.open_questions(p_evidence, p_event, p_business) q)
$$;

-- One line for one message, however often it is sent. It is a question at the event when an amount waits there. Without one
-- it only says that the message waits, and a person closes it.
create function life.ask_person(p_source jsonb, p_evidence uuid, p_event uuid, p_business bytea, p_reason text, p_marker uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_kind text := case when exists (select 1 from life.waiting_amounts(p_event) w where w.evidence_id = p_evidence) then 'event' else 'message' end;
begin
  update ops.exception x set last_seen = ops.clock_now(), reason = p_reason, next_action = 'review.' || p_reason
  where x.exception_id in (select q.exception_id from life.open_questions(p_evidence, p_event, p_business) q
    where q.object_kind = v_kind and q.object_id is not distinct from p_event);
  if found then return; end if;
  perform life.close_questions(p_evidence, p_event, p_business, 'replaced');
  insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision, evidence_id, business_key,
                             reason, next_action, health_subject_id)
  values (access.ctx_tenant(), 'held_message', v_kind, p_event, (p_source ->> 'binding')::uuid, p_source ->> 'message_ref',
          p_source ->> 'revision', p_evidence, p_business, p_reason, 'review.' || p_reason, p_marker)
  -- Two renewals of one message, and neither fits one event: one line stands for both.
  on conflict (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision) where state = 'open' and source_ref is not null
  do update set last_seen = ops.clock_now();
end $$;

-- What a person withdrew or forgot asks nothing any more. A source that is only out of scope ends nothing (folder rule 16).
create function life.end_questions() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'source_unavailable'
  where x.tenant_id = new.tenant_id and x.kind = 'held_message' and x.state = 'open'
    and case tg_table_name when 'event' then x.object_id = (to_jsonb(new) ->> 'event_id')::uuid
                           else x.evidence_id = (to_jsonb(new) ->> 'evidence_id')::uuid end;
  return null;
end $$;
create trigger end_questions after update of availability on source.evidence for each row
  when (old.availability <> 'suppressed' and new.availability = 'suppressed') execute function life.end_questions();
create trigger end_questions after update of state on life.event for each row
  when (old.state <> 'withdrawn' and new.state = 'withdrawn') execute function life.end_questions();
grant execute on function life.open_questions(uuid, uuid, bytea), life.close_questions(uuid, uuid, bytea, text, uuid),
  life.ask_person(jsonb, uuid, uuid, bytea, text, uuid) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- A submission
------------------------------------------------------------------------------------------------------------------------

create or replace function life.record_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_operation constant text := 'submit_event';
  v_source   jsonb := p -> 'input' -> 'source';
  v_new      jsonb := p -> 'input' -> 'event';
  v_quote    numeric := (v_new -> 'quote' ->> 'amount')::numeric;
  v_currency text := v_new -> 'quote' ->> 'currency';
  v_business bytea := sha256(convert_to(jsonb_build_array(v_new ->> 'kind', v_new ->> 'instance_ref', v_new ->> 'term_end')::text, 'utf8'));
  v_receipt  uuid := gen_random_uuid();
  v_earlier  jsonb;
  v_ids      uuid[];
  v_id       uuid;
  v_version  integer;
  v_state    text;
  v_change   text;
  v_standing numeric;                                  -- the amount that stands in this currency
  v_named    boolean;                                  -- the message is known with this amount
  v_renamed  boolean;                                  -- the message was read before with another amount
  v_known    boolean := false;                         -- the message says nothing that Aidar did not take from it before
  v_place    text;                                     -- quote, support or waiting. Null: nothing new to keep
  v_reason   text;                                     -- why the submission is held
  v_received timestamptz := (v_source ->> 'received_at')::timestamptz;
  v_evidence uuid;
  v_usable   boolean;
  v_timed    boolean;
  v_marker   uuid;
  v_result   jsonb;
  c source.connection;
  e life.event;
  v life.event_version;
  o life.obligation;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  -- The marker comes first, so that also a refusal carries it. The evidence names it, else the connection.
  select * into c from source.connection x where x.connection_id::text = v_source ->> 'binding';
  if c.kind = 'mail' then
    -- One message is one source, however often it is read. The revision only counts its readings.
    perform pg_advisory_xact_lock(hashtextextended('message/' || c.connection_id || '/' || (v_source ->> 'message_ref'), 0));
    select x.evidence_id, x.health_subject_id into v_evidence, v_marker from source.evidence x
    where x.connection_id = c.connection_id and x.message_ref = v_source ->> 'message_ref' order by x.observed_at, x.evidence_id limit 1;
  elsif c.kind = 'drive' then
    -- A file is known from the sweep of its drive. A submission cannot introduce one.
    select x.evidence_id, x.health_subject_id into v_evidence, v_marker from source.drive_item i
    join source.item_revision r on r.drive_item_id = i.drive_item_id and r.revision_ref = v_source ->> 'revision'
    join source.evidence x on x.item_revision_id = r.item_revision_id
    where i.connection_id = c.connection_id and i.native_item_ref = v_source ->> 'message_ref' and i.removed_at is null;
  end if;
  v_marker := coalesce(v_marker, c.health_subject_id);

  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', v_business, v_marker);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;

  if c.connection_id is null or c.state = 'removed' then
    perform ops.audit(c_operation, 'connection', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  elsif c.state <> 'active' then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active', v_marker);
    return '{"outcome": "denied"}';
  elsif c.kind not in ('mail', 'drive') then
    return ops.issue('["source", "binding"]', 'issue.not_allowed');
  elsif v_received is not null and c.kind <> 'mail' then
    return ops.issue('["source", "received_at"]', 'issue.not_allowed');           -- a file has no time that Aidar could trust
  elsif v_received > ops.clock_now() + interval '5 minutes' then
    return ops.issue('["source", "received_at"]', 'issue.out_of_range');          -- it would stand above every later message
  end if;

  if v_evidence is null and c.kind = 'mail' then
    insert into source.evidence (tenant_id, kind, connection_id, message_ref, message_revision, source_at, health_subject_id)
      values (access.ctx_tenant(), 'mail_reference', c.connection_id, v_source ->> 'message_ref', v_source ->> 'revision', v_received, v_marker)
      returning evidence_id into v_evidence;
  end if;
  if v_evidence is null then
    perform ops.audit(c_operation, 'evidence', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;
  -- A message that came without its time can be sent again with it. A time once given stays.
  update source.evidence x set source_at = v_received
  where x.evidence_id = v_evidence and x.source_at is null and v_received is not null;
  select x.availability = 'available', x.source_at is not null into v_usable, v_timed from source.evidence x where x.evidence_id = v_evidence;

  -- Only an event with the same marker is taken: one event never joins sources with different markers.
  -- Two first submissions of one renewal follow each other from here on, whatever their request keys are.
  perform pg_advisory_xact_lock(hashtextextended(access.ctx_tenant() || encode(v_business, 'hex'), 0));
  v_ids := array(select x.event_id from life.event x where x.kind = v_new ->> 'kind' and x.instance_ref = v_new ->> 'instance_ref'
    and x.term_end = (v_new ->> 'term_end')::date and x.health_subject_id is not distinct from v_marker order by x.created_at);
  v_id := case cardinality(v_ids) when 1 then v_ids[1] end;
  if v_id is not null then
    select * into e from life.event x where x.event_id = v_id for update;
    select * into strict v from life.event_version x where x.event_id = v_id and x.version_no = e.row_version;
    select s.amount into v_standing from life.standing_amounts(v_id) s where s.currency = v_currency;
    select coalesce(bool_or(x.role <> 'waiting' and (x.amount, x.currency) = (v_quote, v_currency)), false),
           coalesce(bool_or((x.amount, x.currency) <> (v_quote, v_currency)), false),
           coalesce(bool_or(x.role <> 'waiting' and v_quote is null), false)
      into v_named, v_renamed, v_known
    from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence;
    v_known := v_known or v_named;
  end if;
  v_place := case
    when v_quote is null or v_named then null
    when v_standing = v_quote then case when not v_renamed then 'support' end
    when v_renamed then 'waiting'
    when v_id is null then 'quote'
    else life.place_amount(v_id, v_evidence, v_quote, v_currency) end;
  -- A decision that is awaited stays awaited when an older message arrives late.
  v_state := case when e.state = 'awaiting_decision' then e.state else v_new ->> 'state' end;
  v_reason := case
    when not v_usable then 'source_unavailable'
    when cardinality(v_ids) > 1 then 'several_matches'
    when e.state not in ('proposed', 'awaiting_decision') then 'decided'
    when access.ctx_kind() <> 'user' and v_state <> e.state and exists (select 1 from life.event_version x
           where x.event_id = v_id and x.change_key = 'event.corrected') then 'corrected_by_person'
    when v_place = 'waiting' then case when v_renamed then 'other_amount_in_message' else 'order_unknown' end end;
  -- What was taken from this very message before the decision or the correction is no news.
  if v_known and v_reason in ('decided', 'corrected_by_person') then
    v_reason := null;
    v_state := e.state;
  end if;

  if v_reason is not null then
    perform ops.audit(c_operation, case when v_id is null then 'request' else 'event' end, v_id, 'held', v_reason, v_marker);
    v_result := ops.keep_receipt(c_operation, p, v_receipt, 'held', jsonb_build_object('event_id', v_id, 'row_version', e.row_version,
      'disposition', 'held', 'reason', v_reason,
      'resend', case when v_reason = 'order_unknown' and c.kind = 'mail' and not v_timed then 'with_received_at' end), v_marker);
    if v_reason = 'source_unavailable' then return v_result; end if;
    if v_id is not null and v_quote is not null and v_quote is distinct from v_standing then
      insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, revision_no, receipt_id, reason)
      select access.ctx_tenant(), v_id, v_evidence, 'waiting', v_quote, v_currency,
        (select coalesce(max(x.revision_no), 0) + 1 from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence and x.role = 'waiting'),
        v_receipt, v_reason
      where not exists (select 1 from life.waiting_amounts(v_id) w
        where w.evidence_id = v_evidence and (w.amount, w.currency, w.reason) = (v_quote, v_currency, v_reason));
    end if;
    perform life.ask_person(v_source, v_evidence, v_id, v_business, v_reason, v_marker);
    return v_result;
  end if;

  v_change := case when v_id is null then 'event.created'
    when v_place = 'quote' and v_standing is null then 'event.quote_added'
    when v_place = 'quote' then 'event.quote_revised'
    when v_state <> e.state then 'event.' || v_state end;
  v_version := coalesce(e.row_version, 0) + (v_change is not null)::int;
  v_result := jsonb_build_object('row_version', v_version,
    'disposition', case when v_id is null then 'created' when v_change is null then 'unchanged' else 'revised' end);
  if v_id is null then
    v_id := gen_random_uuid();
    insert into life.event (tenant_id, event_id, domain, kind, service_code, instance_ref, term_end, state, health_subject_id)
      values (access.ctx_tenant(), v_id, 'personal', v_new ->> 'kind', 'SVC-04', v_new ->> 'instance_ref', (v_new ->> 'term_end')::date, v_state,
              v_marker);
  elsif v_change is not null then
    update life.event x set state = v_state, row_version = v_version where x.event_id = v_id;
  end if;
  v_result := ops.keep_receipt(c_operation, p, v_receipt, 'committed', jsonb_build_object('event_id', v_id) || v_result, v_marker);

  if v_change is not null then
    insert into life.event_version (tenant_id, event_id, version_no, title, state, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
      values (access.ctx_tenant(), v_id, v_version, coalesce(v.title, 'Policy renewal'), v_state, coalesce(v.due_on, (v_new ->> 'term_end')::date),
              v.next_reminder_on, coalesce(v.fields, '{}'), v_change, access.ctx_actor(), access.ctx_kind(), v_receipt);
    insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance,
                                  health_subject_id)
      values (access.ctx_tenant(), 'event', v_id, v_version, v_change, ops.clock_now(), (ops.clock_now() at time zone access.ctx_zone())::date,
              access.ctx_zone(), access.ctx_actor(), case access.ctx_kind() when 'user' then 'user' else 'operator' end, v_marker);
  end if;
  -- A quote is a figure of its own only when it says something new. Otherwise the message supports what is known, and its
  -- amount stays with it for the order of the messages that follow.
  if v_place is not null then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, revision_no, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, v_place, v_quote, v_currency,
              case v_place when 'quote' then life.next_quote_no(v_id) end, v_receipt);
  elsif not exists (select 1 from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence) then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, 'notice', v_receipt);
  end if;
  insert into source.source_event (tenant_id, connection_id, message_ref, message_revision, occurrence, event_id, receipt_id, health_subject_id)
    values (access.ctx_tenant(), c.connection_id, v_source ->> 'message_ref', v_source ->> 'revision', left(encode(v_business, 'hex'), 32), v_id, v_receipt, v_marker)
    on conflict do nothing;

  -- One open item stands for the decision. A renewal whose item was closed does not get a second one.
  select * into o from life.obligation x where x.event_id = v_id and x.state in ('open', 'waiting', 'pending_approval') order by x.created_at limit 1 for update;
  if found then
    if v_state = 'awaiting_decision' and o.state = 'open' then
      update life.obligation x set state = 'pending_approval', row_version = x.row_version + 1 where x.obligation_id = o.obligation_id;
    end if;
  elsif not exists (select 1 from life.obligation x where x.event_id = v_id) then
    insert into life.obligation (tenant_id, event_id, domain, kind, service_code, title, state, due_on, health_subject_id)
      values (access.ctx_tenant(), v_id, 'personal', 'follow_up', 'SVC-04', 'Decide on the policy renewal',
              case v_state when 'awaiting_decision' then 'pending_approval' else 'open' end, (v_new ->> 'term_end')::date, v_marker);
  end if;
  update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'committed_later'
  where x.state = 'open' and x.kind = 'refused_write' and x.business_key = v_business
    and x.health_subject_id is not distinct from v_marker;
  if not exists (select 1 from life.waiting_amounts(v_id) w where w.evidence_id = v_evidence) then
    perform life.close_questions(v_evidence, v_id, v_business, 'settled');
  end if;
  perform ops.audit(c_operation, 'event', v_id, 'committed', v_change, v_marker);
  return v_result;
end $$;

create function life.next_quote_no(p_event uuid) returns integer
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(max(x.revision_no), 0) + 1 from life.event_evidence x where x.event_id = p_event and x.role = 'quote'
$$;
grant execute on function life.next_quote_no(uuid) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The answer of a person
------------------------------------------------------------------------------------------------------------------------

-- What a stale page needs to know: the amount that stands and the amounts that wait, in each currency.
create function life.present_amounts(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('evidence', x.evidence_id, 'amount', life.money_text(x.amount), 'currency', x.currency, 'state', x.state)
    order by x.currency, x.state, x.at, x.evidence_id), '[]')
  from (select s.evidence_id, s.amount, s.currency, 'current' as state, null::timestamptz as at from life.standing_amounts(p_event) s
        union all select w.evidence_id, w.amount, w.currency, 'waiting', w.linked_at from life.waiting_amounts(p_event) w) x
$$;
grant execute on function life.present_amounts(uuid) to aidar_app;

create function api.choose_amount(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'choose_amount';
  v_use     boolean := p -> 'input' ->> 'answer' = 'use';
  v_receipt uuid := gen_random_uuid();
  v_now     timestamptz := ops.clock_now();
  v_change  text := case when p -> 'input' ->> 'answer' = 'use' then 'event.amount_used' else 'event.amount_kept' end;
  v_earlier jsonb;
  v_current jsonb;
  v_result  jsonb;
  e life.event;
  v life.event_version;
  w life.event_evidence;
begin
  perform access.require_route('rest:chooseAmount');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select * into e from life.event x where x.event_id::text = p ->> 'id' for update;
  if not found then
    perform 1 from life.event x where x.event_id::text = p ->> 'id';
    if found then return ops.not_changeable(c_operation, 'event'); end if;
    return '{"outcome": "not_found"}';
  end if;
  if e.row_version <> (p -> 'input' ->> 'expected_version')::integer then
    return ops.stale(e.row_version, jsonb_build_object('amounts', life.present_amounts(e.event_id)));
  end if;
  select * into w from life.waiting_amounts(e.event_id) x where x.evidence_id::text = p -> 'input' ->> 'evidence';
  if not found then return ops.issue('["evidence"]', 'issue.not_waiting'); end if;
  if v_use and e.state not in ('proposed', 'awaiting_decision') then return ops.issue('["answer"]', 'issue.keep_only'); end if;

  select * into strict v from life.event_version x where x.event_id = e.event_id and x.version_no = e.row_version;
  update life.event x set row_version = e.row_version + 1 where x.event_id = e.event_id;
  select case when v_use then jsonb_build_object('amount', life.money_text(w.amount), 'currency', w.currency)
              else (select jsonb_build_object('amount', life.money_text(s.amount), 'currency', s.currency)
                    from life.standing_amounts(e.event_id) s where s.currency = w.currency) end into v_current;
  v_result := ops.keep_receipt(c_operation, p, v_receipt, 'committed', jsonb_build_object('event_id', e.event_id, 'row_version', e.row_version + 1,
    'disposition', case when v_use then 'used' else 'kept' end, 'current', v_current), e.health_subject_id);
  insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, document_date, revision_no, receipt_id, decided_at, decided_by)
    values (e.tenant_id, e.event_id, w.evidence_id, case when v_use then 'quote' else 'support' end, w.amount, w.currency, w.document_date,
            case when v_use then life.next_quote_no(e.event_id) end, v_receipt, v_now, access.ctx_actor());
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, due_on, next_reminder_on, fields, change_key, actor,
                                  actor_kind, receipt_id)
    values (e.tenant_id, e.event_id, e.row_version + 1, v.title, v.state, v.starts_at, v.ends_at, v.due_on, v.next_reminder_on, v.fields, v_change,
            access.ctx_actor(), access.ctx_kind(), v_receipt);
  insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance,
                                health_subject_id)
    values (e.tenant_id, 'event', e.event_id, e.row_version + 1, v_change, v_now, (v_now at time zone access.ctx_zone())::date, access.ctx_zone(),
            access.ctx_actor(), 'user', e.health_subject_id);
  perform life.close_questions(w.evidence_id, e.event_id, null, case when v_use then 'used' else 'kept' end, access.ctx_actor());
  perform ops.audit(c_operation, 'event', e.event_id, 'committed', v_change, e.health_subject_id);
  return v_result;
end $$;
grant execute on function api.choose_amount(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Readings
------------------------------------------------------------------------------------------------------------------------

-- One source of an amount, as the page shows it beside another one.
create function life.amount_source(p_evidence uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('evidence', s.evidence_id, 'source_alias', c.account_alias, 'name', r.name_label,
    'received_at', case when s.kind = 'mail_reference' then s.source_at end, 'first_seen', s.observed_at)
  from source.evidence s
  left join source.connection c on c.connection_id = s.connection_id
  left join source.item_revision r on r.item_revision_id = s.item_revision_id
  where s.evidence_id = p_evidence
$$;
grant execute on function life.amount_source(uuid) to aidar_app;

-- The amounts that wait in one currency, the oldest first, each with its source and with every other source that names one.
create function life.describe_waiting(p_event uuid, p_currency text, p_state text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(life.amount_source(w.evidence_id) || jsonb_build_object('amount', life.money_text(w.amount), 'reason', w.reason,
      'choices', case when p_state in ('proposed', 'awaiting_decision') then '["use", "keep"]' else '["keep"]' end::jsonb,
      'others', (select coalesce(jsonb_agg(life.amount_source(n.evidence_id) || jsonb_build_object('amount', life.money_text(n.amount), 'current', n.stands)
          order by n.stands desc, n.not_after desc, n.event_evidence_id), '[]')
        from (select a.*, a.event_evidence_id in (select s.event_evidence_id from life.standing_amounts(p_event) s) as stands from life.named_amounts(p_event) a
              where a.usable and a.currency = p_currency order by 14 desc, a.not_after desc, a.event_evidence_id limit 50) n))
    order by w.linked_at, w.event_evidence_id), '[]')
  from (select * from life.waiting_amounts(p_event) x where x.currency = p_currency order by x.linked_at, x.event_evidence_id limit 50) w
$$;
grant execute on function life.describe_waiting(uuid, text, text) to aidar_app;

create or replace function life.event_detail(p_event uuid, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  e          life.event;
  v          life.event_version;
  v_health   boolean;
  v_links    jsonb;
  v_compare  jsonb;
  v_facts    jsonb := '[]';
  v_reminder date;
begin
  select * into e from life.event x where x.event_id = p_event;
  if not found then return null; end if;
  select * into strict v from life.event_version x where x.event_id = e.event_id and x.version_no = e.row_version;
  v_health := e.health_subject_id is not null;
  -- Every usable piece. The amount that stands is the current quote, also when only a supporting message is left that says it.
  select coalesce(jsonb_agg(to_jsonb(l) order by l.linked_at, l.revision_no), '[]') into v_links from (
    select x.evidence_id, case when q.event_evidence_id is null then x.role else 'quote' end as role, x.amount, x.currency, x.document_date,
      case when x.role <> 'waiting' then x.revision_no end as revision_no, x.linked_at, s.kind, r.name_label, r.revision_no as file_revision, c.account_alias, coalesce(s.availability = 'available' and c.state = 'active' and i.removed_at is null, false) as available,
      q.event_evidence_id is not null or x.role in ('term', 'payment') and x.amount is not null and x.event_evidence_id = first_value(x.event_evidence_id)
        over (partition by x.role, x.currency, x.amount is null order by x.linked_at desc, x.revision_no desc nulls last, x.event_evidence_id) as current
    from life.event_evidence x
    join source.evidence s on s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified')
    left join source.connection c on c.connection_id = s.connection_id
    left join source.item_revision r on r.item_revision_id = s.item_revision_id
    left join source.drive_item i on i.drive_item_id = r.drive_item_id
    left join life.standing_amounts(e.event_id) q on q.event_evidence_id = x.event_evidence_id
    where x.event_id = e.event_id) l;

  select coalesce(jsonb_agg(jsonb_build_object('currency', q.currency, 'lines', q.lines, 'payment_evidence', q.payment,
      'waiting', life.describe_waiting(e.event_id, q.currency, e.state),
      'difference', case when q.term > 0 and q.quote is not null then jsonb_build_object('amount', life.money_text(q.quote - q.term),
        'percent', round((q.quote - q.term) / q.term * 100, 1)::text) end) order by q.currency), '[]') into v_compare
  from (select l ->> 'currency' as currency,
      coalesce(jsonb_agg(jsonb_build_object('kind', l ->> 'role', 'amount', life.money_text((l ->> 'amount')::numeric), 'document_date', l -> 'document_date',
        'revision', l -> 'revision_no', 'evidence', l -> 'evidence_id', 'current', l -> 'current')
        order by array_position('{term,quote,payment}', l ->> 'role'), l ->> 'linked_at', l -> 'revision_no')
        filter (where l ->> 'role' <> 'waiting'), '[]') as lines,
      max((l ->> 'amount')::numeric) filter (where l ->> 'role' = 'term' and (l ->> 'current')::boolean) as term,
      max((l ->> 'amount')::numeric) filter (where l ->> 'role' = 'quote' and (l ->> 'current')::boolean) as quote,
      case when bool_or(l ->> 'role' = 'payment') then 'present' else 'missing' end as payment
    from jsonb_array_elements(v_links) l
    where l ->> 'amount' is not null and (l ->> 'role' in ('term', 'quote', 'payment')
      or l ->> 'role' = 'waiting' and l ->> 'currency' in (select w.currency from life.waiting_amounts(e.event_id) w)) group by 1) q;

  select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) into v_reminder from life.reminder m
  where m.state = 'active' and (m.event_id = e.event_id
    or m.obligation_id in (select o.obligation_id from life.obligation o where o.event_id = e.event_id));
  if v.starts_at is not null then v_facts := v_facts || life.fact('starts_at', to_jsonb(v.starts_at) #>> '{}', 'instant', 'original', null); end if;
  if v.ends_at is not null then v_facts := v_facts || life.fact('ends_at', to_jsonb(v.ends_at) #>> '{}', 'instant', 'original', null); end if;
  if e.kind = 'policy_renewal' then
    v_facts := v_facts || life.fact('issuer', e.issuer, null, 'original', null)
      || life.fact('instance_ref', '•••' || right(e.instance_ref, 3), null, 'original', null)
      || life.fact('term_end', e.term_end::text, 'date', 'original',
           array(select (l ->> 'evidence_id')::uuid from jsonb_array_elements(v_links) l where l ->> 'role' = 'notice'));
    select v_facts || coalesce(jsonb_agg(life.fact(case l ->> 'role' when 'term' then 'term_premium' when 'quote' then 'quote' else 'payment' end,
        life.money_text((l ->> 'amount')::numeric), l ->> 'currency', 'original', array[(l ->> 'evidence_id')::uuid],
        case when (l ->> 'current')::boolean then 'current' else 'replaced' end)
      order by array_position('{term,quote,payment}', l ->> 'role'), l -> 'revision_no' desc), '[]') into v_facts
    from jsonb_array_elements(v_links) l where l ->> 'amount' is not null and l ->> 'role' in ('term', 'quote', 'payment');
    select v_facts || coalesce(jsonb_agg(life.fact('premium_difference', c -> 'difference' ->> 'amount', c ->> 'currency', 'computed',
        array(select (l ->> 'evidence')::uuid from jsonb_array_elements(c -> 'lines') l where (l ->> 'current')::boolean and l ->> 'kind' <> 'payment'))), '[]')
      into v_facts from jsonb_array_elements(v_compare) c where c -> 'difference' <> 'null';
    if not exists (select 1 from jsonb_array_elements(v_links) l where l ->> 'role' = 'payment') then
      v_facts := v_facts || life.fact('payment', null, null, 'original', null);
    end if;
  end if;

  return jsonb_build_object('event_id', e.event_id, 'row_version', e.row_version, 'kind', e.kind, 'service', e.service_code,
    'title', case when v_health then life.neutral_title(e.event_id) else jsonb_build_object('text', v.title) end,
    'state', e.state, 'due', v.due_on, 'next_reminder', coalesce(v.next_reminder_on, v_reminder), 'facts', v_facts, 'comparison', v_compare,
    'evidence', (select coalesce(jsonb_agg(jsonb_build_object('id', l -> 'evidence_id', 'kind', l -> 'kind', 'name', l -> 'name_label',
        'source_alias', l -> 'account_alias', 'revision', l -> 'file_revision', 'available', l -> 'available')
        order by l ->> 'linked_at' desc, l -> 'file_revision' desc), '[]')
      from (select distinct on (x ->> 'evidence_id') x from jsonb_array_elements(v_links) x where x ->> 'account_alias' is not null
            order by x ->> 'evidence_id', x ->> 'linked_at' desc) o (l)),
    'history', (select jsonb_agg(jsonb_build_object('row_version', h.version_no, 'recorded_at', h.recorded_at, 'actor', h.actor_kind,
        'change', jsonb_build_object('key', h.change_key)) order by h.version_no desc)
      from life.event_version h where h.event_id = e.event_id and (h.version_no in (1, e.row_version) or not exists (
        select 1 from life.event_evidence x where x.event_id = e.event_id
          and (x.receipt_id = h.receipt_id or x.receipt_id is null and h.receipt_id is null and x.linked_at = h.recorded_at)
          and not exists (select 1 from source.evidence s where s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified'))))),
    'receipt_id', v.receipt_id);
end $$;

create or replace function life.record_buckets(p_at timestamptz, p_zone text) returns TABLE(object_kind text, object_id uuid, bucket text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with day as (
    select d.today, d.today::timestamp at time zone p_zone as starts, (d.today + 1)::timestamp at time zone p_zone as ends
    from (select (p_at at time zone p_zone)::date as today) d
  ), item as (
    select o.*, b.* from day, life.obligation o
    cross join lateral (select o.due_at < p_at or o.due_on < day.today as overdue,
                               o.due_at >= p_at and o.due_at < day.ends or o.due_on = day.today as due_today,
                               o.waiting_on is not null as waits, o.state = 'pending_approval' as asks) b
    where o.state in ('open', 'waiting', 'pending_approval')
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
  select 'exception', e.exception_id, 'processing_failures' from ops.exception e
  where e.state = 'open' and e.kind in ('failed_read', 'held_read', 'partial_read', 'marked_urgent_unplaced', 'unknown_location') and (e.kind = 'marked_urgent_unplaced' or not source.on_hold(array[e.evidence_id]))
  union all
  -- A message that waits for a person counts as the open item of its event, else as the event, else as itself. So one renewal
  -- is one object, however many messages wait.
  select distinct case when i.obligation_id is not null then 'obligation' when v.event_id is not null then 'event' else 'exception' end,
    coalesce(i.obligation_id, v.event_id, e.exception_id), 'processing_failures'
  from ops.exception e
  left join life.event v on v.event_id = e.object_id
  left join lateral (select x.obligation_id from item x where x.event_id = e.object_id order by x.created_at, x.obligation_id limit 1) i on true
  where e.state = 'open' and e.kind = 'held_message' and not source.on_hold(array[e.evidence_id])
  union all
  -- A reminder is active from its day on. A deferred one is in no count before.
  select distinct case when r.event_id is null then 'obligation' else 'event' end, coalesce(r.event_id, r.obligation_id), 'active_reminders'
  from day, life.reminder r
  left join item i on i.obligation_id = r.obligation_id
  left join life.event e on e.event_id = r.event_id
  where r.state = 'active' and (r.remind_on <= day.today or r.remind_at < day.ends)
    and (i.obligation_id is not null or e.state not in ('cancelled', 'done', 'withdrawn'))
  union all
  select 'event', e.event_id, 'agenda_today' from day, life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  where e.state = 'confirmed' and v.starts_at < day.ends and (v.starts_at >= day.starts or v.ends_at > day.starts)
$$;

-- Why the renewal is in the list, and what answers it: the choice of an amount, or the line of a message without one.
create function life.why_waits(p_event uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when exists (select 1 from life.waiting_amounts(p_event)) then 'why.amount_waits' else 'why.message_waits' end
$$;
create function life.answer_waits(p_why text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_why when 'why.amount_waits' then 'action.choose_amount' else 'action.close_line' end
$$;
grant execute on function life.why_waits(uuid), life.answer_waits(text) to aidar_app;
create or replace function life.describe_record(p_kind text, p_id uuid, p_buckets text[], p_rank bigint, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_status constant jsonb := '{"overdue": "overdue", "due_today": "due_today", "processing_failures": "failed", "approval_needed": "approval_needed",
    "waiting_on_others": "waiting", "pending_writeback": "pending", "active_reminders": "reminder", "agenda_today": "planned", "open_undated": "open"}';
  v_top    text := p_buckets[1];
  v_health boolean;
  v_why    text;
  v_action text := 'action.open';
  v_params jsonb := '{}';
  v_waits  boolean := p_kind in ('obligation', 'event') and v_top = 'processing_failures';   -- a message waits for an answer
  r        record;
  o        life.obligation;
begin
  if p_kind = 'obligation' then
    select * into strict o from life.obligation x where x.obligation_id = p_id;
    v_health := o.health_subject_id is not null;
    v_why := case
      when v_top = 'overdue' then case when o.waiting_on is null or v_health then 'why.overdue' else 'why.overdue_waiting' end
      when v_top = 'due_today' then case when o.state = 'pending_approval' then 'why.due_today_approval' else 'why.due_today' end
      when v_waits then life.why_waits(o.event_id)
      when v_top = 'approval_needed' then 'why.approval'
      when v_top = 'waiting_on_others' then case when v_health then 'why.waiting'
        when o.next_review_on is null then 'why.waiting_on' else 'why.waiting_on_review' end
      when v_top = 'active_reminders' then 'why.reminder'
      else 'why.undated' end;
    if v_why in ('why.overdue_waiting', 'why.waiting_on', 'why.waiting_on_review') then v_params := jsonb_build_object('party', o.waiting_on); end if;
    if v_why = 'why.waiting_on_review' then v_params := v_params || jsonb_build_object('review_on', o.next_review_on); end if;
    v_action := case
      when v_health then 'action.open_in_health'
      when v_waits then life.answer_waits(v_why)
      when o.waiting_on is not null then 'action.check_response'
      when o.state = 'pending_approval' then case when exists (select 1 from life.event_evidence q
        where q.event_id = o.event_id and q.role = 'quote') then 'action.compare_and_decide' else 'action.decide' end
      else v_action end;
    select coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)) as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at,
      o.service_code, o.title, case when v_health then null else o.waiting_on end as party,
      (select count(distinct x.evidence_id) from life.event_evidence x join source.evidence e on e.evidence_id = x.evidence_id
       where x.event_id = o.event_id and e.availability in ('available', 'unverified')) as evidence,
      (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
       where m.obligation_id = o.obligation_id and m.state = 'active') as remind_on into r;
  elsif p_kind = 'proposal' then
    v_why := 'why.proposed_change';
    v_action := 'action.review_change';
    select to_jsonb(p.expires_at) as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at, p.service_code, v.title,
      null::text as party, (select count(*) from source.evidence e where e.evidence_id = v.evidence_id
                              and e.availability in ('available', 'unverified')) as evidence,
      null::date as remind_on, p.health_subject_id is not null as health
    into strict r from life.proposal p
    join life.proposal_revision v on v.proposal_id = p.proposal_id and v.revision_no = p.current_revision_no where p.proposal_id = p_id;
    v_health := r.health;
  elsif p_kind = 'event' then
    v_why := case when v_waits then life.why_waits(p_id) when v_top = 'agenda_today' then 'why.agenda' else 'why.reminder' end;
    select to_jsonb(v.due_on) as deadline, v.starts_at, v.ends_at, e.service_code, v.title, null::text as party,
      (select count(distinct x.evidence_id) from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id
       where x.event_id = e.event_id and s.availability in ('available', 'unverified')) as evidence,
      (select min(coalesce(m.remind_on, (m.remind_at at time zone p_zone)::date)) from life.reminder m
       where m.event_id = e.event_id and m.state = 'active') as remind_on, e.health_subject_id is not null as health
    into strict r from life.event e
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_id;
    v_health := r.health;
    v_action := case when v_health then 'action.open_in_health' when v_waits then life.answer_waits(v_why) else v_action end;
  else
    v_waits := exists (select 1 from ops.exception f where f.exception_id = p_id and f.kind = 'held_message');
    v_why := case when v_waits then 'why.message_waits' else 'why.processing_failure' end;
    v_action := case when v_waits then 'action.close_line' else 'action.open_failure' end;
    select null::jsonb as deadline, null::timestamptz as starts_at, null::timestamptz as ends_at, null::text as service_code,
      null::text as title, null::text as party, (f.evidence_id is not null)::int::bigint as evidence, null::date as remind_on
    into strict r from ops.exception f where f.exception_id = p_id;
    v_health := false;
  end if;
  return jsonb_build_object('record_id', p_id, 'rank', p_rank,
    'title', case when p_kind = 'exception' then jsonb_build_object('neutral_key', case when v_waits then 'title.message_waits'
                                                   else 'title.processing_failure' end)
                  when not v_health then jsonb_build_object('text', r.title)
                  when p_kind = 'event' then life.neutral_title(p_id)
                  when p_kind = 'proposal' then '{"neutral_key": "title.health_change"}'
                  else '{"neutral_key": "title.health_follow_up"}' end,
    'service', r.service_code, 'buckets', to_jsonb(array_remove(p_buckets, 'open_undated')), 'status', c_status ->> v_top,
    'deadline', r.deadline, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'remind_on', r.remind_on,
    'reason', jsonb_build_object('key', v_why) || case when v_params = '{}' then '{}'::jsonb else jsonb_build_object('params', v_params) end,
    'next_action', jsonb_build_object('label_key', v_action, 'kind', replace(v_action, 'action.', '')),
    'secondary_action', null, 'evidence_count', r.evidence, 'waiting_party', r.party);
end $$;

-- The appointment that overlaps the next one: which one it is, and the part that overlaps.
create or replace function life.next_appointment(p_at timestamptz, p_zone text, p_sources jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with today as (
    select e.event_id, v.title, v.starts_at, v.ends_at, e.health_subject_id is not null as health,
      e.health_subject_id is null and e.kind = 'calendar_entry' and v.fields ?| '{series_ref,project_id}' as brief
    from life.bucket_members(p_at, p_zone) m
    join life.event e on e.event_id = m.object_id
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    where m.bucket = 'agenda_today'
  )
  select jsonb_build_object('record_id', t.event_id, 'starts_at', t.starts_at, 'ends_at', t.ends_at,
    'title', case when t.health then life.neutral_title(t.event_id) else jsonb_build_object('text', t.title) end,
    'source_alias', (select c.account_alias from source.source_event s join source.connection c on c.connection_id = s.connection_id
                     where s.event_id = t.event_id and c.kind = 'calendar' order by s.recorded_at desc limit 1),
    'conflict', (select jsonb_build_object('record_id', o.event_id, 'starts_at', x.starts_at, 'ends_at', x.ends_at, 'overlap_minutes', x.minutes,
        'title', case when o.health then life.neutral_title(o.event_id) else jsonb_build_object('text', o.title) end)
      from today o
      cross join lateral (select greatest(o.starts_at, t.starts_at) as starts_at, least(o.ends_at, t.ends_at) as ends_at) y
      cross join lateral (select y.*, floor(extract(epoch from y.ends_at - y.starts_at) / 60)::int as minutes) x
      where o.event_id <> t.event_id and o.ends_at is not null and t.ends_at is not null and x.minutes >= 1
      order by o.starts_at, o.event_id limit 1),
    'meeting_brief_available', t.brief,
    'verified_at', (select case when bool_and(x ->> 'calendar_through' is not null) then min((x ->> 'calendar_through')::timestamptz) end
                    from jsonb_array_elements(p_sources) x where x -> 'affects' ? 'next_appointment'))
  from today t where t.starts_at > p_at order by t.starts_at, t.event_id limit 1
$$;
