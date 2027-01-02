-- PA-02, Data Design 09, "Correcting and withdrawing": the page of a record that a person entered or stated, its next version, and
-- what becomes of the dates that it gave. As in 0076 the functions of schema life ask for no route, no receipt and no browser.
-- A log entry and a case are corrected with PATCH /events/{id}, in the next file. They are withdrawn here.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- The purpose of a trip is withdrawn, and the trip stays. What documents say about the trip itself does not stand against that.
select ops.swap_text('life.write_version(regclass, text, uuid, integer, jsonb, text, text, uuid, uuid, text)', $q$case p_action when 'withdrawn' then$q$,
  $q$case when p_action = 'withdrawn' and p_kind <> 'trip_purpose' then$q$);
select ops.swap_text('life.refuse_change(regclass, text, uuid, integer, jsonb, text, text)', $q$if p_action = 'withdrawn' and ($q$, $q$if p_action = 'withdrawn' and p_kind <> 'trip_purpose' and ($q$);
-- A word of Aidar for why an item ended is no reason that a person gave.
select ops.swap_text('life.item_versions(uuid, boolean, boolean)', $q$k.reason = 'reopened'$q$, $q$k.reason in ('reopened', 'record_changed')$q$);

------------------------------------------------------------------------------------------------------------------------
-- What a record says now
------------------------------------------------------------------------------------------------------------------------

/* The fields of the contract that a row fills: life.entry_values backwards. What is not recorded is left out. */
create function life.present_fields(p_kind text, r jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_object_agg(x.field, x.value), '{}') from (select m.field, case m.form
      when 'money' then case when r ->> m.name is not null then jsonb_build_object('amount', life.money_text((r ->> m.name)::numeric), 'currency', r -> 'currency') end
      when 'number' then to_jsonb(case m.field when 'tax' then life.money_text((r ->> m.name)::numeric) else trim_scale((r ->> m.name)::numeric)::text end)
      when 'signed_number' then to_jsonb(trim_scale((r ->> m.name)::numeric)::text)
      when 'birthday' then case when r ->> 'birth_month' is not null then jsonb_strip_nulls(jsonb_build_object('month', r -> 'birth_month', 'day', r -> 'birth_day', 'year', r -> 'birth_year')) end
      when 'rows' then nullif(r -> m.name, '[]')
      else nullif(r -> m.name, 'null') end as value
    from life.entry_map(p_kind) m) x where x.value is not null
$$;

/* An entry of the log, or a case: what a person said was written with its first version. */
create function life.is_entered(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = 1
      join life.event_evidence x on x.event_id = e.event_id and x.receipt_id = v.receipt_id join source.evidence s on s.evidence_id = x.evidence_id and s.kind = 'user_statement'
    where e.event_id = p_event and e.for_item_id is null and e.kind in ('event', 'decision', 'review', 'experience', 'case'))
$$;
/* Whether a document stands beside the words of the person, also one that is out of scope for a time. */
create function life.has_document(p_event uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id
    where x.event_id = p_event and s.kind <> 'user_statement' and s.availability <> 'suppressed')
$$;
create function life.event_fields(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('what', v.title, 'when', coalesce(to_jsonb(v.starts_at), v.fields -> 'first'), 'person', e.subject_id, 'service', e.service_code,
    'note', v.fields -> 'note', 'case', l.case_id, 'case_part', l.part))
  from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  left join lateral (select k.case_id, k.part from knowledge.case_link k where k.event_id = e.event_id and k.decision = 'confirmed' order by k.recorded_at desc, k.case_link_id limit 1) l on true
  where e.event_id = p_event
$$;

/* A record that a field names, with its title. Without one when nothing that the caller may read says it any more. */
create function life.named_record(p_kind text, p_id uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  r        record;
  v_stands boolean := true;
begin
  select * into r from life.find_record(p_kind, p_id::text);
  if found and p_kind <> 'case' then
    execute format('select life.fact_support(t.evidence_id, t.support) is not null from %s t where t.%I = $1', r.table_name, ops.key_column(r.table_name)) into v_stands using p_id;
  end if;
  return jsonb_build_object('kind', p_kind, 'id', p_id, 'title',
    case when r.id is not null and v_stands then life.case_title(left(life.record_title(p_kind, p_id), 500), r.persons) else '{"neutral_key": "title.source_unavailable"}' end);
end $$;

/* The value of a field of the contract as a page shows it. p_fields: all of them, because a balance takes its unit from its neighbour. */
create function life.field_value(p_kind text, p_field text, p_fields jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when v is null then null
    when p_field = 'when' then jsonb_build_object(case when v #>> '{}' ~ '^\d{4}-\d\d-\d\d$' then 'on' else 'at' end, v)
    when p_field = 'person' then (select jsonb_build_object('record', jsonb_build_object('kind', 'person', 'id', s.subject_id, 'title', jsonb_build_object('text', s.display_alias)))
      from access.subject s where s.subject_id = (v #>> '{}')::uuid)
    when p_field in ('case', 'vehicle', 'contract') then jsonb_build_object('record', life.named_record(p_field, (v #>> '{}')::uuid))
    when p_field = 'trip' then jsonb_build_object('record', life.named_record('trip_purpose', (v #>> '{}')::uuid))
    when p_field = 'note' then jsonb_build_object('text', v)
    when p_field = 'service' then jsonb_build_object('service', v)
    when p_field = 'case_part' then jsonb_build_object('word', v)
    else case m.form
      when 'text' then jsonb_build_object('text', v) when 'day' then jsonb_build_object('on', v) when 'word' then jsonb_build_object('word', v) when 'yes' then jsonb_build_object('yes', v)
      when 'money' then v when 'birthday' then jsonb_build_object('birthday', '{"year": null}' || v)
      when 'year' then jsonb_build_object('number', v #>> '{}', 'unit', null)
      when 'rows' then jsonb_build_object('rows', (select jsonb_agg(jsonb_build_object('text', null, 'amount', x -> 'amount', 'on', x -> 'on') order by n) from jsonb_array_elements(v) with ordinality e (x, n)))
      else jsonb_build_object('number', v, 'unit', case p_field when 'km' then 'km' when 'balance' then p_fields ->> 'unit' end) end end
  from (select nullif(p_fields -> p_field, 'null')) one (v) left join life.entry_map(p_kind) m on m.field = p_field
$$;

/* The page of a record, or null when there is none for the caller. */
create function life.record_page(p_kind text, p_id text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_event    constant boolean := p_kind in ('event', 'case');
  r          record;
  v_kind     text := p_kind;
  v_row      jsonb;
  v_state    text;
  v_support  text;
  v_now      jsonb;
  v_said     jsonb := '{}';
  v_order    text[];
  v_document text[] := '{}';        -- the fields that a document decides
  v_kept     boolean;               -- a document supports it, so no person withdraws it
  v_may      boolean;
  v_versions jsonb;
  l          record;
begin
  select * into r from life.find_record(p_kind, p_id);
  if not found then return null; end if;
  if c_event then
    if not life.is_entered(r.id) then return null; end if;
    select e.kind, case e.state when 'withdrawn' then 'withdrawn' else 'entered' end into v_kind, v_state from life.event e where e.event_id = r.id;
    select case when bool_or(s.kind <> 'user_statement') then 'document' when count(*) > 0 then 'statement' end into v_support
    from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id and s.availability in ('available', 'unverified') where x.event_id = r.id;
    v_now := life.event_fields(r.id);
    v_order := '{what,when,person,service,note}'::text[] || case v_kind when 'case' then '{}' else '{case,case_part}' end::text[];
    v_kept := life.has_document(r.id);
    if v_kept then v_document := '{person,service}'; end if;
  else
    execute format('select %s, life.fact_support(t.evidence_id, %s) from %s t where t.%I = $1', ops.row_json(r.table_name), case p_kind when 'odometer' then $q$'{}'$q$ else 't.support' end,
      r.table_name, ops.key_column(r.table_name)) into v_row, v_support using r.id;
    v_state := v_row ->> 'state';
    v_now := life.present_fields(p_kind, v_row);
    v_order := array(select m.field from life.entry_map(p_kind) m order by m.place);
    v_document := array(select m.field from life.entry_map(p_kind) m where m.form = 'key' or v_row -> 'support' ? m.name
      or v_row ->> 'evidence_status' <> 'no_receipt' and m.field not in ('paid_by', 'service'));
    v_kept := coalesce(v_row -> 'support', '{}') <> '{}' or coalesce(v_row ->> 'evidence_status', 'no_receipt') <> 'no_receipt';
    if p_kind = 'trip_purpose' then
      if not exists (select 1 from life.record_version x where x.record_kind = p_kind and x.record_id = r.id) and not v_now ?| '{purpose,class}' then return null; end if;
      if not v_now ?| '{purpose,class}' then v_state := 'withdrawn'; end if;
      v_kept := v_document && '{purpose,class}';
    end if;
  end if;
  if v_support is null then return null; end if;
  v_may := v_state = 'entered' and r.persons <@ ops.full_rights() and access.ctx_allows('life.write');

  -- What was said beside the values, the newest word for each field.
  if c_event then
    for l in select x.fields -> 'said' as said from life.event_version x where x.event_id = r.id and x.change_key = 'event.linked' order by x.version_no loop v_said := v_said || l.said; end loop;
  else
    for l in execute format('select life.present_fields($1, to_jsonb(jsonb_populate_record(null::%s, life.entry_values($1, x.fields -> ''said'')))) as now, x.fields -> ''said'' as said
        from life.record_version x where x.record_kind = $1 and x.record_id = $2 and x.action = ''linked'' order by x.version_no', r.table_name) using p_kind, r.id loop
      v_said := v_said || (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(l.now) k where l.said ? k.key);
    end loop;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('row_version', x.no, 'action', x.action, 'recorded_at', x.recorded_at, 'actor', x.actor_kind,
      'self', x.actor_kind <> 'job' and x.actor = access.ctx_actor(), 'reason', x.reason) order by x.no desc), '[]') into v_versions
  from (select * from (
      select v.version_no as no, case v.change_key when 'event.created' then 'entered' else substr(v.change_key, 7) end as action, v.recorded_at, v.actor, v.actor_kind, v.reason
      from life.event_version v where c_event and v.event_id = r.id
      union all
      select v.version_no, case v.action when 'found' then 'entered' else v.action end, v.recorded_at, v.actor, v.actor_kind, v.reason
      from life.record_version v where not c_event and v.record_kind = p_kind and v.record_id = r.id) y
    where y.action in ('entered', 'linked', 'corrected', 'withdrawn', 'confirmed') order by y.no desc limit 50) x;

  return jsonb_build_object('kind', p_kind, 'id', r.id, 'row_version', r.row_version, 'title', life.case_title(left(life.record_title(p_kind, r.id), 500), r.persons), 'state', v_state,
    'fact_state', case v_support when 'document' then 'supported' else 'stated' end, 'said_through', null,
    'fields', (select jsonb_agg(jsonb_build_object('field', o.field, 'value', f.now, 'by', case when f.now is null then null when o.field = any (v_document) then 'document' else 'person' end,
        'other', case when f.said is distinct from f.now then f.said end) order by o.no)
      from unnest(v_order) with ordinality o (field, no) cross join lateral (select life.field_value(v_kind, o.field, v_now) as now, life.field_value(v_kind, o.field, v_said) as said) f),
    'similar', case when v_state = 'entered' then life.similar_records(v_kind, v_now, r.persons, r.id) else '[]' end,
    'conflict', p_kind = 'odometer' and life.odometer_conflict(r.id),
    'steps', jsonb_build_object('correct', v_may, 'withdraw', v_may and not v_kept, 'confirm', false), 'versions', v_versions);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What a change is refused for
------------------------------------------------------------------------------------------------------------------------

/* The columns that these fields would really change, with their new values. */
create function life.changed_values(p_kind text, p_row jsonb, p_changes jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_set constant jsonb := life.entry_values(p_kind, p_changes);
  v_new jsonb;
begin
  execute format('select to_jsonb(jsonb_populate_record(null::%s, $1))', life.table_of(p_kind)) into v_new using c_set;
  return (select coalesce(jsonb_object_agg(k, v_new -> k), '{}') from jsonb_object_keys(c_set) k where v_new -> k is distinct from p_row -> k);
end $$;

/* The fields as they would stand. A record that was named before and is not changed is left out, because it may be withdrawn or hidden by now. */
create function life.fields_after(p_kind text, p_row jsonb, p_changes jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(life.present_fields(p_kind, p_row) || p_changes) - array(select m.field from life.entry_map(p_kind) m
    where m.form = 'record' and not life.changed_values(p_kind, p_row, p_changes) ? m.name)
$$;

/* Locks the record. Null, or why it cannot be changed in this way. A path starts inside the fields, or with id or action. */
create function life.refuse_record_change(p_kind text, p_id uuid, p_expected integer, p_action text, p_changes jsonb, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_word    constant text := life.kind_word(p_kind);
  c_table   constant regclass := life.table_of(p_kind);
  c_written constant text := case p_action when 'withdraw' then 'withdrawn' else 'corrected' end;
  r         record;
  v_version integer;
  v_answer  jsonb;
  v_row     jsonb;
  v_set     jsonb;
begin
  if p_kind in ('deadline', 'case_experience') then raise exception 'a % has functions of its own', p_kind using errcode = '22023'; end if;
  if p_action not in ('correct', 'withdraw') then return ops.issue('["action"]', 'issue.not_allowed'); end if;
  select * into r from life.find_record(c_word, p_id::text);
  if not found then return '{"outcome": "not_found"}'; end if;
  if c_word in ('event', 'case') then
    if life.record_page(c_word, p_id::text) is null then return '{"outcome": "not_found"}'; end if;
    select e.row_version into v_version from life.event e where e.event_id = p_id for update;
    if not found then return ops.not_changeable(p_operation, c_word); end if;
    if v_version <> p_expected then return ops.stale(v_version, '{}'); end if;
    if exists (select 1 from life.event e where e.event_id = p_id and e.state = 'withdrawn') then return ops.issue('["id"]', 'issue.withdrawn'); end if;
    if p_action = 'withdraw' and life.has_document(p_id) then return ops.issue('["id"]', 'issue.document_linked'); end if;
    return case when p_action = 'correct' then ops.issue('["action"]', 'issue.not_allowed') end;
  end if;

  v_answer := life.refuse_change(c_table, p_kind, p_id, p_expected, '{}', c_written, p_operation);
  -- The names of columns are no words of the contract.
  if v_answer ->> 'outcome' = 'stale_version' then return ops.stale((v_answer #>> '{current,row_version}')::integer, '{}'); end if;
  if v_answer is not null then return v_answer; end if;
  execute format('select %s from %s t where t.%I = $1', ops.row_json(c_table), c_table, ops.key_column(c_table)) into strict v_row using p_id;
  if p_kind = 'trip_purpose' then
    if num_nonnulls(v_row ->> 'purpose', v_row ->> 'verified_class') = 0 then return ops.issue('["id"]', 'issue.withdrawn'); end if;
    if p_action = 'withdraw' and v_row -> 'support' ?| '{purpose,verified_class}' then return ops.issue('["id"]', 'issue.document_linked'); end if;
    if (p_changes ->> 'trip')::uuid <> p_id then return ops.issue('["trip"]', 'issue.not_allowed'); end if;
  end if;
  if p_action = 'withdraw' then return null; end if;

  v_set := life.changed_values(p_kind, v_row, p_changes);
  if v_set = '{}' then return null; end if;
  v_answer := life.refuse_change(c_table, p_kind, p_id, p_expected, v_set, c_written, p_operation);
  if v_answer is not null then
    return ops.issue(jsonb_build_array((select m.field from life.entry_map(p_kind) m where p_changes ? m.field
      and life.entry_values(p_kind, jsonb_build_object(m.field, p_changes -> m.field)) ? (v_answer #>> '{issues,0,path,0}') order by m.place limit 1)), v_answer #>> '{issues,0,reason}');
  end if;
  v_answer := life.refuse_fields(p_kind, life.fields_after(p_kind, v_row, p_changes), r.persons, p_id);
  return case when v_answer ->> 'outcome' = 'denied' then ops.not_changeable(p_operation, p_kind) else v_answer end;
end $$;

/* What may be the same as the record with its new values. Empty when no field changes by which such records are found. */
create function life.similar_after(p_kind text, p_id uuid, p_changes jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_table constant regclass := life.table_of(p_kind);
  c_found constant text[] := case p_kind when 'expense' then '{amount,currency,purchased_on}' when 'odometer' then '{vehicle_id,read_on}' when 'points_balance' then '{program,holder,as_of}'
    when 'membership' then '{issuer,program}' when 'contact' then '{name}' when 'contract' then '{counterparty,starts_on}' when 'invoice' then '{counterparty,invoice_number,issued_on,amount,currency}'
    when 'vehicle' then '{make,model,model_year,tag}' else '{}' end;
  r       record;
  v_row   jsonb;
begin
  select * into strict r from life.find_record(p_kind, p_id::text);
  execute format('select %s from %s t where t.%I = $1', ops.row_json(c_table), c_table, ops.key_column(c_table)) into strict v_row using p_id;
  if not life.changed_values(p_kind, v_row, p_changes) ?| c_found then return '[]'; end if;
  return life.similar_records(p_kind, jsonb_strip_nulls(life.present_fields(p_kind, v_row) || p_changes), r.persons, p_id);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The dates of a record that changed (Facts, rule 6)
------------------------------------------------------------------------------------------------------------------------

/* The reminders of an item as the rule for its date asks for them. One that was sent for this date stays sent. */
create function life.remind_by_rule(p_item uuid, p_type text, p_due date, p_leads integer[]) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare c_days constant date[] := life.reminders_before(p_type, p_due, p_leads);
begin
  update life.reminder r set state = 'cancelled' where r.obligation_id = p_item and r.state = 'active' and (r.for_date is distinct from p_due or r.remind_on is null or r.remind_on <> all (c_days));
  insert into life.reminder as r (tenant_id, obligation_id, for_date, lead_days, remind_on) select access.ctx_tenant(), p_item, p_due, p_due - x, x from unnest(c_days) x
  on conflict (tenant_id, coalesce(obligation_id, event_id), for_date, lead_days) where for_date is not null do update set state = 'active', remind_on = excluded.remind_on where r.state = 'cancelled';
end $$;

/* Points that another statement of the same program names too are its own now. */
create function life.hand_over_points(p_id uuid, p_row jsonb, p_days date[], p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_day date;
  s     record;
begin
  foreach v_day in array p_days loop
    select x.reward_statement_id as id, x.evidence_id, ops.marker_key(x.health_subject_id, x.health_also) as persons, jsonb_build_object('program', x.program, 'holder', x.holder, 'expiries', x.expiries) as fields into s
    from life.reward_statement x where x.state = 'entered' and x.reward_statement_id <> p_id and life.plain_name(x.program) = life.plain_name(p_row ->> 'program')
      and life.plain_name(x.holder) is not distinct from life.plain_name(p_row ->> 'holder') and exists (select 1 from jsonb_array_elements(x.expiries) e where (e ->> 'on')::date = v_day)
      and ops.marker_key(x.health_subject_id, x.health_also) <@ ops.full_rights() and life.fact_support(x.evidence_id, x.support) is not null
    order by x.as_of desc, x.reward_statement_id limit 1;
    if found then perform life.make_dates('points_balance', s.id, s.fields, s.persons, s.evidence_id, p_receipt, array['points' || v_day]); end if;
  end loop;
end $$;

/* Ends the open items that a record made. Those that are done stay. Gives their days. */
create function life.end_dates(p_id uuid, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns date[]
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_days date[] := '{}';
  o      record;
begin
  for o in select x.obligation_id as id, life.local_day(x.due_on, x.due_at) as due from life.item x where x.made_from_id = p_id and x.state in ('open', 'waiting', 'pending_approval') order by x.due_on, x.obligation_id loop
    perform life.withdraw_item(o.id, p_reason, p_evidence, p_receipt, p_operation);
    v_days := v_days || o.due;
  end loop;
  return v_days;
end $$;

/* Brings the open items of a record to its new values. Only those move whose day, words or amount changed. What is done stays, and another day is then a new item.
   One ends only when the record names it no more. When its day has passed, it stays as it is: a renewal that is owed is overdue until the person says what became of it.
   Points are told apart by their day. Every other record has one date of each type. Gives the items that moved and those that were made. */
create function life.keep_dates(p_kind text, p_id uuid, p_was jsonb, p_now jsonb, p_persons uuid[], p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_points constant boolean := p_kind = 'points_balance';
  v_answer jsonb := '[]';
  v_new    text[] := '{}';
  v_ended  date[] := '{}';
  v_item   uuid;
  v_set    jsonb;
  v_rule   boolean;
  d        record;
begin
  for d in
    with was as (select x.*, c_points and exists (select 1 from life.fact_dates(p_kind, p_now) y where y.due = x.due) as stays from life.fact_dates(p_kind, p_was) x),
      now as (select x.*, c_points and exists (select 1 from life.fact_dates(p_kind, p_was) y where y.due = x.due) as stays from life.fact_dates(p_kind, p_now) x)
    select coalesce(n.type, w.type) as type, w.due as was_due, w.title as was_title, w.amount as was_amount, w.currency as was_currency, w.leads as was_leads, w.first_on as was_first,
      n.due, n.title, n.amount, n.currency, n.leads, n.first_on
    from (select x.*, case when x.stays then x.due::text else row_number() over (partition by x.type, x.stays order by x.due)::text end as place from was x) w
    full join (select x.*, case when x.stays then x.due::text else row_number() over (partition by x.type, x.stays order by x.due)::text end as place from now x) n
      on n.type = w.type and n.stays = w.stays and n.place = w.place
    where (w.due, w.title, w.amount, w.currency, w.leads, w.first_on) is distinct from (n.due, n.title, n.amount, n.currency, n.leads, n.first_on)
    order by coalesce(w.due, n.due), coalesce(n.type, w.type)
  loop
    v_item := null;
    if d.was_due is not null then
      select o.obligation_id into v_item from life.item o where o.made_from_id = p_id and o.kind = d.type and o.state in ('open', 'waiting', 'pending_approval')
        and (not c_points or life.local_day(o.due_on, o.due_at) = d.was_due) order by o.due_on, o.obligation_id limit 1;
    end if;
    if v_item is null then
      if d.due is not null and (d.was_due, d.was_first) is distinct from (d.due, d.first_on) then v_new := v_new || (d.type || d.due); end if;
      continue;
    end if;
    if d.due is null then
      perform life.withdraw_item(v_item, coalesce(p_reason, 'record_changed'), p_evidence, p_receipt, p_operation);
      v_ended := v_ended || d.was_due;
      continue;
    end if;
    -- The reminders follow the rule, unless the person set another day for the item or took the reminder away.
    v_rule := (d.was_due, d.was_leads) is distinct from (d.due, d.leads) and d.type <> 'birthday' and d.due >= life.today()
      and exists (select 1 from life.reminder r where r.obligation_id = v_item and r.state <> 'cancelled')
      and not exists (select 1 from life.reminder r where r.obligation_id = v_item and r.state = 'active' and coalesce(r.lead_days <> all (d.was_leads), true)
        and not exists (select 1 from life.record_version x where x.record_kind = 'deadline' and x.record_id = v_item and (x.recorded_at at time zone access.ctx_zone())::date = r.remind_on));
    v_set := case when d.was_title <> d.title then jsonb_build_object('title', d.title) else '{}' end
      || case when (d.was_amount, d.was_currency) is distinct from (d.amount, d.currency) then jsonb_build_object('amount', d.amount, 'currency', d.currency) else '{}' end
      || case when (d.was_due, d.was_first) is distinct from (d.due, d.first_on) then jsonb_build_object('due_on', d.due)
           || case when d.first_on is not null then jsonb_build_object('repeat_anchor', d.first_on) else '{}' end else '{}' end;
    perform life.change_item(v_item, v_set, 'corrected', p_reason, p_evidence, p_receipt, p_operation);
    if v_rule then perform life.remind_by_rule(v_item, d.type, d.due, d.leads); end if;
    if c_points then v_ended := v_ended || array_remove(array[nullif(d.was_due, d.due)], null); end if;
    v_answer := v_answer || (select jsonb_build_object('id', v_item, 'type', d.type, 'due', life.local_day(o.due_on, o.due_at), 'made', true) from life.item o where o.obligation_id = v_item);
  end loop;
  if v_new <> '{}' then v_answer := v_answer || life.make_dates(p_kind, p_id, p_now, p_persons, p_evidence, p_receipt, v_new); end if;
  if c_points then perform life.hand_over_points(p_id, p_was, v_ended, p_receipt); end if;
  return v_answer;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The next version
------------------------------------------------------------------------------------------------------------------------

/* The withdrawal of a log entry or of a case is its next version. The line of the log says so, and nothing else ends with it. */
create function life.withdraw_event(p_kind text, p_id uuid, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_version integer;
  v_person  uuid;
begin
  update life.event e set state = 'withdrawn', row_version = e.row_version + 1 where e.event_id = p_id returning e.row_version, e.health_subject_id into strict v_version, v_person;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, reason, receipt_id)
  select v.tenant_id, p_id, v_version, v.title, 'withdrawn', v.starts_at, v.ends_at, v.source_zone, v.due_on, null, v.fields - 'said', 'event.withdrawn', access.ctx_actor(), access.ctx_kind(), p_reason, p_receipt
  from life.event_version v where v.event_id = p_id and v.version_no = v_version - 1;
  insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), p_id, p_evidence, 'support', p_receipt);
  update life.reminder r set state = 'cancelled' where r.event_id = p_id and r.state = 'active';
  perform report.log_change('event', p_id, v_version, 'event.withdrawn', ops.clock_now(), v_person);
  perform ops.audit(p_operation, p_kind, p_id, 'committed', 'withdrawn', v_person);
  return v_version;
end $$;

/* Writes the next version of a record: correct with the fields that change, or withdraw. Checks it first. What may be the same is the matter of the caller. */
create function life.change_record(p_kind text, p_id uuid, p_expected integer, p_action text, p_changes jsonb, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_word     constant text := life.kind_word(p_kind);
  c_table    constant regclass := life.table_of(p_kind);
  c_read     constant text := format('select %s from %s t where t.%I = $1', ops.row_json(c_table), c_table, ops.key_column(c_table));
  r          record;
  v_answer   jsonb;
  v_was      jsonb;
  v_now      jsonb;
  v_set      jsonb;
  v_persons  uuid[];
  v_person   uuid;
  v_evidence uuid;
  v_version  integer := p_expected;
  v_dates    jsonb := '[]';
  v_days     date[];
begin
  v_answer := life.refuse_record_change(p_kind, p_id, p_expected, p_action, p_changes, p_operation);
  if v_answer is not null then return v_answer; end if;
  select * into strict r from life.find_record(c_word, p_id::text);
  v_persons := r.persons;
  if c_word not in ('event', 'case') then execute c_read into strict v_was using p_id; end if;

  if p_action = 'withdraw' then
    v_evidence := coalesce(p_evidence, life.state_it(p_id, v_persons));
    if c_word in ('event', 'case') then
      v_version := life.withdraw_event(c_word, p_id, p_reason, v_evidence, p_receipt, p_operation);
    else
      v_version := life.write_version(c_table, p_kind, p_id, p_expected, case p_kind when 'trip_purpose' then '{"purpose": null, "verified_class": null}' else '{}' end::jsonb,
        'withdrawn', p_reason, v_evidence, p_receipt, p_operation);
      v_days := life.end_dates(p_id, p_reason, v_evidence, p_receipt, p_operation);
      if p_kind = 'points_balance' then perform life.hand_over_points(p_id, v_was, v_days, p_receipt); end if;
    end if;
  else
    v_set := life.changed_values(p_kind, v_was, p_changes);
    if v_set <> '{}' then
      -- The record concerns the persons of what it names now. It is marked before it names it, and its rows with it.
      v_persons := array(select x::uuid from jsonb_array_elements_text(life.entry_persons(p_kind, life.fields_after(p_kind, v_was, p_changes), r.persons) -> 'persons') x);
      foreach v_person in array v_persons loop
        continue when v_person = any (r.persons);
        if ops.mark_health(c_table, p_id, v_person) ->> 'outcome' <> 'done' then raise exception 'record % was not marked', p_id using errcode = '42501'; end if;
      end loop;
      execute c_read into strict v_was using p_id;
      begin
        v_evidence := coalesce(p_evidence, life.state_it(p_id, v_persons));
        v_version := life.write_version(c_table, p_kind, p_id, (v_was ->> 'row_version')::integer, v_set, 'corrected', p_reason, v_evidence, p_receipt, p_operation);
      exception when unique_violation then
        return ops.issue(jsonb_build_array(case p_kind when 'vehicle' then 'tag' else (select m.field from life.entry_map(p_kind) m where m.place = 1) end), 'issue.held_already');
      end;
      -- Now that is a record which this one names, so the marker is taken from it.
      foreach v_person in array v_persons loop
        if v_person <> all (r.persons) then perform ops.mark_health(c_table, p_id, v_person); end if;
      end loop;
      execute c_read into strict v_now using p_id;
      v_dates := life.keep_dates(p_kind, p_id, v_was, v_now, v_persons, p_reason, v_evidence, p_receipt, p_operation);
    end if;
  end if;
  return jsonb_build_object('kind', c_word, 'id', p_id, 'row_version', v_version, 'disposition', case p_action when 'withdraw' then 'withdrawn' else 'corrected' end, 'differs', '[]'::jsonb,
    'dates', v_dates, 'conflict', p_kind = 'odometer' and life.odometer_conflict(p_id));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The routes
------------------------------------------------------------------------------------------------------------------------

/* p: kind, id. */
create function api.get_record(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare v_page jsonb;
begin
  perform access.require_route('rest:getRecord');
  v_page := life.record_page(p ->> 'kind', p ->> 'id');
  return case when v_page is null then '{"outcome": "not_found"}' else ops.frame(ops.clock_now(), v_page) end;
end $$;

/* p: request_key, fingerprint, kind, id, action, expected_version, changes (kind, fields), similar_seen, reason. */
create function api.change_record(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'change_record';
  c_kind      constant text := p ->> 'kind';
  c_action    constant text := p ->> 'action';
  c_expected  constant integer := (p ->> 'expected_version')::integer;
  c_changes   constant jsonb := coalesce(p #> '{changes,fields}', '{}');
  c_receipt   constant uuid := gen_random_uuid();
  v_id        uuid;
  v_answer    jsonb;
  v_similar   jsonb;
begin
  perform access.require_route('rest:changeRecord');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return life.record_answer(v_answer); end if;
  select r.id into v_id from life.find_record(c_kind, p ->> 'id') r;
  if not found then return '{"outcome": "not_found"}'; end if;
  -- An entry that was said in an AI client counts at once from part C of this step on. Until then there is nothing to confirm.
  if c_action = 'confirm' then return ops.issue('["action"]', 'issue.not_allowed'); end if;
  if p #>> '{changes,kind}' <> c_kind then return ops.issue('["changes", "kind"]', 'issue.not_allowed'); end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('records', access.ctx_tenant(), life.kind_word(c_kind))::text, 0));
  v_answer := life.refuse_record_change(c_kind, v_id, c_expected, c_action, c_changes, c_operation);
  if v_answer is null then
    if c_action = 'correct' then
      v_similar := life.similar_after(c_kind, v_id, c_changes);
      if exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
        return ops.stale(c_expected, jsonb_build_object('similar', v_similar));
      end if;
    end if;
    v_answer := life.change_record(c_kind, v_id, c_expected, c_action, c_changes, p ->> 'reason', null, c_receipt, c_operation);
  end if;
  if v_answer ? 'outcome' then return life.at_path(v_answer, '["changes", "fields"]'); end if;
  return life.record_answer(ops.keep_receipt(c_operation, p, c_receipt, 'committed', life.kept_answer(v_answer) || '{"ended_changes": []}',
    (select r.persons[1] from life.find_record(c_kind, v_id::text) r)));
end $$;

select ops.swap_text('access.marking_routes()', $q$'rest:createRecord'$q$, $q$'rest:createRecord', 'rest:changeRecord'$q$);

grant execute on function life.present_fields(text, jsonb), life.is_entered(uuid), life.has_document(uuid), life.event_fields(uuid), life.named_record(text, uuid), life.field_value(text, text, jsonb),
  life.record_page(text, text), life.changed_values(text, jsonb, jsonb), life.fields_after(text, jsonb, jsonb), life.refuse_record_change(text, uuid, integer, text, jsonb, text),
  life.similar_after(text, uuid, jsonb), life.remind_by_rule(uuid, text, date, integer[]), life.hand_over_points(uuid, jsonb, date[], uuid), life.end_dates(uuid, text, uuid, uuid, text),
  life.keep_dates(text, uuid, jsonb, jsonb, uuid[], text, uuid, uuid, text), life.withdraw_event(text, uuid, text, uuid, uuid, text),
  life.change_record(text, uuid, integer, text, jsonb, text, uuid, uuid, text), api.get_record(jsonb), api.change_record(jsonb) to aidar_app;

drop function ops.swap_text(regprocedure, text, text);
