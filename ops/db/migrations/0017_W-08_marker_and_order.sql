-- Fixes of the independent review of the slice (W-08, round 1): the health marker of a submission, the order of messages
-- that are processed late, and the time of the calendar on Home.

------------------------------------------------------------------------------------------------------------------------
-- The marker follows the content (Data Design 05, rules 1, 3 and 4)
------------------------------------------------------------------------------------------------------------------------

-- The function that writes a row sets its marker. This guard stands behind every one of them, also behind a later one: a
-- row that hangs on a marked connection, event or piece of evidence is refused when it does not carry the marker. A row
-- of a marked connection may name another person, when its folder or its classification does.
create function ops.keep_marker() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_row    jsonb := to_jsonb(new);
  v_marker uuid := (v_row ->> 'health_subject_id')::uuid;
  v_event  uuid := coalesce(v_row ->> 'event_id', case v_row ->> 'object_kind' when 'event' then v_row ->> 'object_id' end)::uuid;
begin
  if tg_table_name = 'event_evidence' then                       -- it has no marker of its own and is read with its event
    select x.health_subject_id into v_marker from life.event x where x.tenant_id = new.tenant_id and x.event_id = v_event;
    if exists (select 1 from source.evidence x where x.tenant_id = new.tenant_id and x.evidence_id = (v_row ->> 'evidence_id')::uuid
               and x.health_subject_id is not null and x.health_subject_id is distinct from v_marker) then
      raise exception 'marked evidence needs an event with the same marker' using errcode = '23514';
    end if;
  elsif v_marker is null and exists (select 1 from source.connection x where x.tenant_id = new.tenant_id
          and x.connection_id = (v_row ->> 'connection_id')::uuid and x.health_subject_id is not null)
     or exists (select 1 from life.event x where x.tenant_id = new.tenant_id and x.event_id = v_event
          and x.health_subject_id is not null and x.health_subject_id is distinct from v_marker) then
    raise exception 'a row of % lacks the health marker of what it comes from', tg_table_name using errcode = '23514';
  end if;
  return new;
end $$;
create trigger keep_marker before insert on source.evidence for each row execute function ops.keep_marker();
create trigger keep_marker before insert on source.source_event for each row execute function ops.keep_marker();
create trigger keep_marker before insert on life.event_evidence for each row execute function ops.keep_marker();
create trigger keep_marker before insert on life.obligation for each row execute function ops.keep_marker();
create trigger keep_marker before insert on life.proposal for each row execute function ops.keep_marker();
create trigger keep_marker before insert on report.daily_log for each row execute function ops.keep_marker();

-- What a health source says stands in an event of its own. The same policy may therefore stand once for each marker, and
-- a caller who cannot see the marked one does not meet it as a violated key either.
drop index life.event_business_key;
create unique index event_business_key on life.event (tenant_id, kind, instance_ref, term_end, issuer, health_subject_id)
  nulls not distinct where instance_ref is not null;

-- As before, with the marker of the write that was refused.
drop function ops.refuse_write(text, jsonb, text, bytea);
create function ops.refuse_write(p_operation text, p jsonb, p_reason text, p_business_key bytea, p_health uuid default null) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.audit(p_operation, 'request', null, case p_reason when 'held' then 'held' else 'denied' end, p_reason, p_health);
  if access.ctx_kind() = 'user' and p_reason <> 'held' then return; end if;
  insert into ops.exception (tenant_id, kind, object_kind, source_ref, source_revision, next_action, business_key,
                             health_subject_id)
  values (access.ctx_tenant(), 'refused_write', p_operation, p ->> 'request_key', access.ctx_principal()::text, 'review.' || p_reason, p_business_key,
          p_health)
  on conflict (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision) where state = 'open' and source_ref is not null
  do update set last_seen = ops.clock_now(), next_action = excluded.next_action;
end $$;
grant execute on function ops.refuse_write(text, jsonb, text, bytea, uuid) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- One submission
------------------------------------------------------------------------------------------------------------------------

grant update (source_at) on source.evidence to aidar_app;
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
  v_held     boolean;
  v_order    integer;                                  -- 1: newer than what is known, -1: older, null: not known
  v_received timestamptz := (v_source ->> 'received_at')::timestamptz;
  v_evidence uuid;
  v_usable   boolean;
  v_marker   uuid;
  v_result   jsonb;
  c source.connection;
  e life.event;
  v life.event_version;
  q life.event_evidence;
  o life.obligation;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  -- The marker comes first, so that also a refusal carries it. The evidence names it, else the connection.
  select * into c from source.connection x where x.connection_id::text = v_source ->> 'binding';
  if c.kind = 'mail' then
    select x.evidence_id, x.availability = 'available', x.health_subject_id into v_evidence, v_usable, v_marker from source.evidence x
    where x.connection_id = c.connection_id and x.message_ref = v_source ->> 'message_ref' and x.message_revision = v_source ->> 'revision';
  elsif c.kind = 'drive' then
    -- A file is known from the sweep of its drive. A submission cannot introduce one.
    select x.evidence_id, x.availability = 'available', x.health_subject_id into v_evidence, v_usable, v_marker from source.drive_item i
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
    return ops.issue('["source", "received_at"]', 'issue.not_allowed');           -- Aidar read the time of a file itself
  elsif v_received > ops.clock_now() + interval '5 minutes' then
    return ops.issue('["source", "received_at"]', 'issue.out_of_range');          -- it would stand above every later message
  end if;

  if v_evidence is null and c.kind = 'mail' then
    insert into source.evidence (tenant_id, kind, connection_id, message_ref, message_revision, source_at, health_subject_id)
      values (access.ctx_tenant(), 'mail_reference', c.connection_id, v_source ->> 'message_ref', v_source ->> 'revision', v_received, v_marker)
      on conflict do nothing;
    select x.evidence_id, x.availability = 'available' into v_evidence, v_usable from source.evidence x
    where x.connection_id = c.connection_id and x.message_ref = v_source ->> 'message_ref' and x.message_revision = v_source ->> 'revision';
  end if;
  if v_evidence is null then
    perform ops.audit(c_operation, 'evidence', null, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;
  -- A message that came without its time can be sent again with it. A time once given stays.
  update source.evidence x set source_at = v_received
  where x.evidence_id = v_evidence and x.source_at is null and v_received is not null;

  -- Only an event with the same marker is taken: one event never joins sources with different markers.
  -- Two first submissions of one renewal follow each other from here on, whatever their request keys are.
  perform pg_advisory_xact_lock(hashtextextended(access.ctx_tenant() || encode(v_business, 'hex'), 0));
  v_ids := array(select x.event_id from life.event x where x.kind = v_new ->> 'kind' and x.instance_ref = v_new ->> 'instance_ref'
    and x.term_end = (v_new ->> 'term_end')::date and x.health_subject_id is not distinct from v_marker order by x.created_at);
  v_id := case cardinality(v_ids) when 1 then v_ids[1] end;
  if v_id is not null then
    select * into e from life.event x where x.event_id = v_id for update;
    select * into strict v from life.event_version x where x.event_id = v_id and x.version_no = e.row_version;
    select * into q from life.event_evidence x where x.event_id = v_id and x.role = 'quote' and x.currency = v_currency
      and exists (select 1 from source.evidence s where s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified'))
    order by x.linked_at desc, x.revision_no desc nulls last limit 1;
  end if;
  -- Messages are processed in any order. What counts is the time that the source gives, not the time of the call: the new
  -- word is compared with every message and file that named an amount. Inside one file the revision decides.
  if q.event_evidence_id is null then
    v_order := 1;
  else
    select case when n.revision_no < k.revision_no then -1
                when n.revision_no > k.revision_no and l.at is null then 1
                when k.revision_no is null and known.source_at is null then null
                else sign(extract(epoch from new.source_at - l.at))::integer end into v_order
    from source.evidence new
    left join source.item_revision n on n.item_revision_id = new.item_revision_id
    join source.evidence known on known.evidence_id = q.evidence_id
    left join source.item_revision k on k.item_revision_id = known.item_revision_id and k.drive_item_id = n.drive_item_id
    cross join lateral (select max(s.source_at) as at from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id
      left join source.item_revision r on r.item_revision_id = s.item_revision_id
      where x.event_id = v_id and x.role in ('quote', 'support') and x.currency = v_currency and s.availability in ('available', 'unverified')
        and (n.drive_item_id is null or r.drive_item_id is distinct from n.drive_item_id)) l
    where new.evidence_id = v_evidence;
    v_order := nullif(v_order, 0);
  end if;
  -- A decision that is awaited stays awaited when an older message arrives late.
  v_state := case when e.state = 'awaiting_decision' then e.state else v_new ->> 'state' end;
  v_held := cardinality(v_ids) > 1                                            -- which of them is meant is not known
    or not v_usable                                                           -- the source of the message was withdrawn
    or e.state not in ('proposed', 'awaiting_decision')                       -- decided already
    or v.change_key = 'event.corrected' and access.ctx_kind() <> 'user' and v_state <> e.state -- a person has corrected it
    or v_quote is not null and exists (select 1 from life.event_evidence x    -- the same message with another amount
         where x.event_id = v_id and x.evidence_id = v_evidence and x.role in ('quote', 'support') and x.amount is not null
           and (x.amount, x.currency) is distinct from (v_quote, v_currency))
    or q.amount <> v_quote and v_order is null                                -- which amount is the later one is not known
       and not exists (select 1 from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence and x.amount is not null);
  if v_held then
    perform ops.refuse_write(c_operation, p, 'held', v_business, v_marker);
    return ops.keep_receipt(c_operation, p, v_receipt, 'held',
      jsonb_build_object('event_id', v_id, 'row_version', e.row_version, 'disposition', 'held'), v_marker);
  end if;

  v_change := case when v_id is null then 'event.created'
    when v_quote is not null and q.event_evidence_id is null then 'event.quote_added'
    when v_quote is not null and q.amount <> v_quote and v_order = 1 and not exists (select 1 from life.event_evidence x
           where x.event_id = v_id and x.evidence_id = v_evidence and x.amount is not null) then 'event.quote_revised'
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
  if v_quote is not null and v_change in ('event.created', 'event.quote_added', 'event.quote_revised') then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, revision_no, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, 'quote', v_quote, v_currency,
              (select coalesce(max(x.revision_no), 0) + 1 from life.event_evidence x where x.event_id = v_id and x.role = 'quote'), v_receipt);
  elsif not exists (select 1 from life.event_evidence x where x.event_id = v_id and x.evidence_id = v_evidence) then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, amount, currency, receipt_id)
      values (access.ctx_tenant(), v_id, v_evidence, case when v_quote is null then 'notice' else 'support' end, v_quote, v_currency, v_receipt);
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
  perform ops.audit(c_operation, 'event', v_id, 'committed', v_change, v_marker);
  return v_result;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The next appointment
------------------------------------------------------------------------------------------------------------------------

-- As before, but the time of the calendar is given only while every calendar source is verified.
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
    'title', case when t.health then '{"neutral_key": "title.health_appointment"}'::jsonb else jsonb_build_object('text', t.title) end,
    'source_alias', (select c.account_alias from source.source_event s join source.connection c on c.connection_id = s.connection_id
                     where s.event_id = t.event_id and c.kind = 'calendar' order by s.recorded_at desc limit 1),
    'conflict', (select jsonb_build_object('record_id', x.event_id, 'overlap_minutes', x.minutes) from (
        select o.event_id, o.starts_at, floor(extract(epoch from least(o.ends_at, t.ends_at) - greatest(o.starts_at, t.starts_at)) / 60)::int as minutes
        from today o where o.event_id <> t.event_id and o.ends_at is not null and t.ends_at is not null) x where x.minutes >= 1 order by x.starts_at, x.event_id limit 1),
    'meeting_brief_available', t.brief,
    'verified_at', (select case when bool_and(x ->> 'gap' is null and x ->> 'verified_through' is not null) then min((x ->> 'verified_through')::timestamptz) end
                    from jsonb_array_elements(p_sources) x where x ->> 'kind' = 'calendar'))
  from today t where t.starts_at > p_at order by t.starts_at, t.event_id limit 1
$$;
