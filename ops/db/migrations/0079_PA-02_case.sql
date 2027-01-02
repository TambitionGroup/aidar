-- PA-02, Data Design 09, "Closing a case and what it taught": a person closes a case, corrects the closing or opens the case again,
-- and keeps what it taught. As in 0077 the functions of schema life ask for no route, no receipt and no browser.
-- The version that a page names is the one of the event. knowledge.case has its own versions beside it, one for each closing.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The case
------------------------------------------------------------------------------------------------------------------------

/* The open and waiting items of a case that the caller may read. */
create function life.case_items(p_case uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.obligation_id, 'title', (select w.title from life.item_words(x.obligation_id) w),
    'state', case x.state when 'waiting' then 'waiting' else 'open' end, 'due', x.due) order by x.due nulls last, x.created_at, x.obligation_id), '[]')
  from (select o.obligation_id, o.state, o.created_at, life.local_day(o.due_on, o.due_at) as due from life.item o
    where o.case_id = p_case and o.kind <> 'writeback' and o.state in ('open', 'waiting', 'pending_approval') order by due nulls last, o.created_at, o.obligation_id limit 200) x
$$;

/* The next version of the event of a case, for a step that changes none of the values of the event itself. */
create function life.next_case_version(p_case uuid, p_change text, p_reason text, p_evidence uuid, p_receipt uuid) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_version integer;
  v_person  uuid;
begin
  update life.event e set row_version = e.row_version + 1 where e.event_id = p_case returning e.row_version, e.health_subject_id into strict v_version, v_person;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, reason, receipt_id)
  select v.tenant_id, p_case, v_version, v.title, v.state, v.starts_at, v.ends_at, v.source_zone, v.due_on, v.next_reminder_on, v.fields - 'said', p_change, access.ctx_actor(), access.ctx_kind(), p_reason, p_receipt
  from life.event_version v where v.event_id = p_case and v.version_no = v_version - 1;
  if p_evidence is not null then
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), p_case, p_evidence, 'support', p_receipt);
  end if;
  perform report.log_change('event', p_case, v_version, p_change, ops.clock_now(), v_person);
  return v_version;
end $$;

/* Locks the case. Null, or why the step cannot be taken. p_values: closed_on, result, outcome, open_items_seen. */
create function life.refuse_case_change(p_id uuid, p_expected integer, p_action text, p_values jsonb, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  e       life.event;
  k       knowledge."case";
  v_items jsonb;
begin
  if p_action not in ('close', 'correct', 'reopen') then raise exception 'unknown step of a case' using errcode = '22023'; end if;
  perform 1 from life.event x where x.event_id = p_id and x.kind = 'case';
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into e from life.event x where x.event_id = p_id for update;
  if not found then return ops.not_changeable(p_operation, 'case'); end if;
  if e.row_version <> p_expected then return ops.stale(e.row_version, '{}'); end if;
  if e.state = 'withdrawn' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  -- An item that joins the case meanwhile waits for this lock.
  select * into strict k from knowledge."case" x where x.case_id = p_id for update;
  if p_action = 'close' and k.state = 'closed' then return ops.issue('["action"]', 'issue.case_closed'); end if;
  if p_action <> 'close' and k.state = 'open' then return ops.issue('["action"]', 'issue.case_open'); end if;
  if p_action = 'reopen' then return null; end if;

  if (p_values ->> 'closed_on')::date > life.today() then return ops.issue('["closed_on"]', 'issue.date_in_future'); end if;
  if (p_values ->> 'closed_on')::date < k.opened_on then return ops.issue('["closed_on"]', 'issue.out_of_range'); end if;
  if btrim(p_values ->> 'outcome') = '' then return ops.issue('["outcome"]', 'issue.missing'); end if;
  if char_length(p_values ->> 'outcome') > 2000 then return ops.issue('["outcome"]', 'issue.out_of_range'); end if;
  if p_action = 'close' then
    v_items := life.case_items(p_id);
    if exists (select 1 from jsonb_array_elements(v_items) x where not coalesce(p_values -> 'open_items_seen', '[]') ? (x ->> 'id')) then
      return ops.stale(e.row_version, jsonb_build_object('because', 'open_items', 'open_items', (select jsonb_agg(x.v - 'state' order by x.no) from jsonb_array_elements(v_items) with ordinality x (v, no))));
    end if;
  end if;
  return null;
end $$;

/* Closes a case, corrects its closing or opens it again. It ends no item, no reminder and no proposal. Only a person decides this. */
create function life.change_case(p_id uuid, p_expected integer, p_action text, p_values jsonb, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_written constant text := case p_action when 'close' then 'closed' when 'correct' then 'corrected' else 'reopened' end;
  k          knowledge."case";
  n          knowledge."case";
  v_answer   jsonb;
  v_persons  uuid[];
  v_evidence uuid;
  v_version  integer := p_expected;
  v_row      jsonb;
begin
  if access.ctx_kind() <> 'user' then raise exception 'only a person decides about a case' using errcode = '42501'; end if;
  v_answer := life.refuse_case_change(p_id, p_expected, p_action, p_values, p_operation);
  if v_answer is not null then return v_answer; end if;
  select * into strict k from knowledge."case" x where x.case_id = p_id;
  n := k;
  n.state := case p_action when 'reopen' then 'open' else 'closed' end;
  n.closed_on := case when p_action <> 'reopen' then coalesce((p_values ->> 'closed_on')::date, k.closed_on) end;
  n.result := case when p_action <> 'reopen' then coalesce(p_values ->> 'result', k.result) end;
  n.outcome := case when p_action <> 'reopen' then coalesce(p_values ->> 'outcome', k.outcome) end;
  if n is distinct from k then
    v_persons := ops.marker_key(k.health_subject_id, k.health_also);
    v_evidence := coalesce(p_evidence, life.state_it(p_id, v_persons));
    update knowledge."case" x set state = n.state, closed_on = n.closed_on, result = n.result, outcome = n.outcome, row_version = k.row_version + 1 where x.case_id = p_id;
    execute format('select %s from knowledge."case" t where t.case_id = $1', ops.row_json('knowledge."case"')) into strict v_row using p_id;
    perform life.keep_version('knowledge."case"', 'case', v_row || jsonb_build_object('evidence_id', v_evidence), c_written, p_reason, p_receipt);
    v_version := life.next_case_version(p_id, case p_action when 'correct' then 'event.closing_corrected' else 'event.' || c_written end, p_reason, v_evidence, p_receipt);
    perform ops.audit(p_operation, 'case', p_id, 'committed', c_written, v_persons[1]);
  end if;
  return jsonb_build_object('id', p_id, 'row_version', v_version, 'disposition', c_written,
    'experience', case when p_action <> 'reopen' then (select x.experience_id from knowledge.experience x where x.case_id = p_id and x.state = 'active') end);
end $$;

/* p: request_key, fingerprint, id, expected_version, action, closed_on, result, outcome, open_items_seen, changes, reason. */
create function api.change_case(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'change_case';
  c_action    constant text := p ->> 'action';
  c_receipt   constant uuid := gen_random_uuid();
  v_answer    jsonb;
  v_id        uuid;
begin
  perform access.require_route('rest:changeCase');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return v_answer; end if;
  select e.event_id into v_id from life.event e where e.event_id::text = p ->> 'id' and e.kind = 'case';
  if not found then return '{"outcome": "not_found"}'; end if;
  v_answer := life.change_case(v_id, (p ->> 'expected_version')::integer, c_action, case c_action when 'correct' then p -> 'changes' else p end, p ->> 'reason', null, c_receipt, c_operation);
  if v_answer ? 'outcome' then return life.at_path(v_answer, case c_action when 'correct' then '["changes"]' else '[]' end::jsonb); end if;
  return ops.keep_receipt(c_operation, p, c_receipt, 'committed', v_answer, (select e.health_subject_id from life.event e where e.event_id = v_id));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What a case taught
------------------------------------------------------------------------------------------------------------------------

select ops.swap_text('life.entry_map(text)', $q$    -- Their text has the limits$q$, $q$    -- Its triggers are written by life.keep_triggers.
    ('case_experience', 1, 'case', 'case_id', 'record', null), ('case_experience', 2, 'procedure', 'procedure', 'text', 2000), ('case_experience', 3, 'lead_times', 'lead_times', 'text', 2000),
    ('case_experience', 4, 'lessons', 'lessons', 'text', 2000), ('case_experience', 5, 'warnings', 'warnings', 'text', 2000), ('case_experience', 6, 're_verify_on', 're_verify_on', 'day', null),
    -- Their text has the limits$q$);

/* The triggers as a person said them, without what they made. */
create function life.said_triggers(p_triggers jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('words', t.v -> 'words', 'on', t.v -> 'on')) order by t.no), '[]')
  from jsonb_array_elements(coalesce(nullif(p_triggers, 'null'), '[]')) with ordinality t (v, no)
$$;

/* Why the fields of an experience cannot stand, or null. p_was: its triggers and its day so far. A day that stood already may have
   passed. */
create function life.refuse_experience(p_fields jsonb, p_was jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_was constant jsonb := life.said_triggers(p_was -> 'triggers');
  v     jsonb := life.refuse_sizes('case_experience', p_fields);
  t     record;
begin
  if v is not null then return v; end if;
  if num_nonnulls(p_fields ->> 'procedure', p_fields ->> 'lead_times', p_fields ->> 'lessons', p_fields ->> 'warnings') = 0 then return ops.issue('["procedure"]', 'issue.missing'); end if;
  if jsonb_array_length(life.said_triggers(p_fields -> 'triggers')) > 10 then return ops.issue('["triggers"]', 'issue.out_of_range'); end if;
  for t in select x.v, x.no - 1 as at from jsonb_array_elements(life.said_triggers(p_fields -> 'triggers')) with ordinality x (v, no) order by x.no loop
    if coalesce(btrim(t.v ->> 'words'), '') = '' then return ops.issue(jsonb_build_array('triggers', t.at, 'words'), 'issue.missing'); end if;
    if char_length(t.v ->> 'words') > 500 then return ops.issue(jsonb_build_array('triggers', t.at, 'words'), 'issue.out_of_range'); end if;
    if (t.v ->> 'on')::date < life.today() and not c_was @> jsonb_build_array(t.v) then return ops.issue(jsonb_build_array('triggers', t.at, 'on'), 'issue.date_passed'); end if;
  end loop;
  if (p_fields ->> 're_verify_on')::date < life.today() and p_fields ->> 're_verify_on' is distinct from p_was ->> 're_verify_on' then return ops.issue('["re_verify_on"]', 'issue.out_of_range'); end if;
  return null;
end $$;

/* Why a case takes no experience with these fields, or null. Whom the case concerns was checked before. */
create function life.refuse_new_experience(p_fields jsonb, p_persons uuid[]) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare k knowledge."case";
begin
  select * into strict k from knowledge."case" x where x.case_id = (p_fields ->> 'case')::uuid;
  -- It has the marker of its case. Whoever wants another one marks the case.
  if not ops.marker_key(null, p_persons) <@ ops.marker_key(k.health_subject_id, k.health_also) then return ops.issue('["case"]', 'issue.not_allowed'); end if;
  if k.state = 'open' then return ops.issue('["case"]', 'issue.case_open'); end if;
  if k.result = 'given_up' then return ops.issue('["case"]', 'issue.no_outcome'); end if;
  return life.refuse_experience(p_fields, '{}');
end $$;

/* The active experience of a case, in the form of a similar record. */
create function life.similar_experience(p_case uuid, p_but uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'case_experience', 'id', x.experience_id, 'title', life.case_title(life.record_title('case', p_case), ops.marker_key(x.health_subject_id, x.health_also)),
    'date', (x.recorded_at at time zone access.ctx_zone())::date, 'amount', null, 'evidence', 'statement')), '[]')
  from knowledge.experience x where x.case_id = p_case and x.state = 'active' and x.experience_id is distinct from p_but
$$;

/* Ends what a trigger made, as long as it is open. */
create function life.end_trigger(p_made jsonb, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  if p_made ->> 'kind' = 'reminder' then
    update life.reminder r set state = 'cancelled' where r.reminder_id = (p_made ->> 'id')::uuid and r.state = 'active';
  else
    perform life.end_item((p_made ->> 'id')::uuid, 'cancelled', null, coalesce(p_reason, 'record_changed'), p_evidence, p_receipt, p_operation, false);
  end if;
end $$;

/* Makes, moves and ends what the triggers of an experience make: a reminder on the case for a day more than 30 days away, else an open
   item of the case. What was done stays done. Gives the triggers with the ID of what each made. */
create function life.keep_triggers(p_case uuid, p_was jsonb, p_now jsonb, p_persons uuid[], p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_left  jsonb := coalesce(nullif(p_was, 'null'), '[]');     -- the earlier triggers that no present one continues
  v_from  jsonb := '{}';                                       -- the place of a present trigger -> the earlier one
  v_all   jsonb := '[]';
  v_old   jsonb;
  v_made  jsonb;
  v_day   date;
  v_want  text;
  v_open  boolean;
  v_id    uuid;
  v_set   jsonb;
  v_place integer;
  i       integer;
  t       record;
begin
  -- The same trigger first, then the same words with another day, then the same day with other words.
  for i in 1..3 loop
    for t in select x.no, x.v from jsonb_array_elements(life.said_triggers(p_now)) with ordinality x (v, no) where not v_from ? x.no::text order by x.no loop
      select o.no - 1, o.v into v_place, v_old from jsonb_array_elements(v_left) with ordinality o (v, no)
      where case i when 1 then o.v ->> 'words' = t.v ->> 'words' and o.v ->> 'on' is not distinct from t.v ->> 'on' when 2 then o.v ->> 'words' = t.v ->> 'words' else o.v ->> 'on' = t.v ->> 'on' end
      order by o.no limit 1;
      if found then
        v_from := v_from || jsonb_build_object(t.no, v_old);
        v_left := v_left - v_place;
      end if;
    end loop;
  end loop;
  for t in select x.v from jsonb_array_elements(v_left) x (v) loop perform life.end_trigger(t.v -> 'made', p_reason, p_evidence, p_receipt, p_operation); end loop;

  for t in select x.no, x.v from jsonb_array_elements(life.said_triggers(p_now)) with ordinality x (v, no) order by x.no loop
    v_old := v_from -> t.no::text;
    v_made := v_old -> 'made';
    v_day := (t.v ->> 'on')::date;
    v_want := case when v_day > life.today() + 30 then 'reminder' else 'item' end;
    if v_old is null or v_old ->> 'on' is distinct from t.v ->> 'on' or v_old ->> 'words' <> t.v ->> 'words' then
      v_id := (v_made ->> 'id')::uuid;
      v_open := case v_made ->> 'kind' when 'reminder' then exists (select 1 from life.reminder r where r.reminder_id = v_id and r.state = 'active')
        else exists (select 1 from life.item o where o.obligation_id = v_id and o.state in ('open', 'waiting', 'pending_approval')) end;
      if v_old is not null and v_old ->> 'on' is not distinct from t.v ->> 'on' then
        -- Other words for the same day. A reminder holds none.
        if v_open and v_made ->> 'kind' = 'item' then perform life.change_item(v_id, jsonb_build_object('title', t.v -> 'words'), 'corrected', p_reason, p_evidence, p_receipt, p_operation); end if;
      elsif v_open and v_made ->> 'kind' = v_want then
        if v_want = 'reminder' then
          update life.reminder r set remind_on = v_day where r.reminder_id = v_id;
        else
          perform life.change_item(v_id, jsonb_build_object('due_on', t.v -> 'on'), 'corrected', p_reason, p_evidence, p_receipt, p_operation);
        end if;
      else
        if v_open then perform life.end_trigger(v_made, p_reason, p_evidence, p_receipt, p_operation); end if;
        if v_want = 'reminder' then
          v_id := gen_random_uuid();
          insert into life.reminder (tenant_id, reminder_id, event_id, remind_on, state) values (access.ctx_tenant(), v_id, p_case, v_day, 'active');
        else
          v_id := life.make_item(jsonb_build_object('title', t.v -> 'words', 'due_on', t.v -> 'on', 'case_id', p_case, 'quiet', true), p_persons, p_evidence, p_receipt);
        end if;
        v_made := jsonb_build_object('kind', v_want, 'id', v_id);
      end if;
    end if;
    v_all := v_all || jsonb_build_array(t.v || jsonb_build_object('made', v_made));
  end loop;
  return v_all;
end $$;

/* Writes what a closed case taught. A case has one active experience. */
create function life.enter_experience(p_fields jsonb, p_persons uuid[], p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_case     constant uuid := (p_fields ->> 'case')::uuid;
  v_id       uuid := gen_random_uuid();
  v_answer   jsonb;
  v_evidence uuid;
  x          record;
begin
  perform 1 from life.event e where e.event_id = c_case for update;
  if not found then return '{"outcome": "denied"}'; end if;
  perform 1 from knowledge."case" k where k.case_id = c_case for update;
  select e.experience_id, e.row_version into x from knowledge.experience e where e.case_id = c_case and e.state = 'active';
  if found then return ops.stale(x.row_version, jsonb_build_object('similar', life.similar_experience(c_case, null))); end if;
  v_answer := life.refuse_new_experience(p_fields, p_persons);
  if v_answer is not null then return v_answer; end if;
  v_evidence := coalesce(p_evidence, life.state_it(v_id, p_persons));
  perform life.write_version('knowledge.experience', 'case_experience', v_id, null, life.entry_values('case_experience', p_fields) || jsonb_build_object('health_subject_id', p_persons[1],
    'health_also', nullif(p_persons[2:], '{}'), 'triggers', life.keep_triggers(c_case, '[]', p_fields -> 'triggers', p_persons, null, v_evidence, p_receipt, p_operation)),
    'entered', null, v_evidence, p_receipt, p_operation);
  perform life.next_case_version(c_case, 'event.experience_added', null, null, p_receipt);
  return jsonb_build_object('kind', 'case_experience', 'id', v_id, 'row_version', 1, 'disposition', 'created', 'differs', '[]'::jsonb, 'dates', '[]'::jsonb, 'conflict', false);
end $$;

/* The fields of an experience as the contract names them. */
create function life.experience_fields(x knowledge.experience) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('procedure', x.procedure, 'lead_times', x.lead_times, 'lessons', x.lessons, 'warnings', x.warnings,
    'triggers', case when x.triggers <> '[]' then life.said_triggers(x.triggers) end, 're_verify_on', x.re_verify_on))
$$;

/* Corrects or withdraws an experience. Both work also while its case is open again. */
create function life.change_experience(p_id uuid, p_expected integer, p_action text, p_changes jsonb, p_reason text, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_written constant text := case p_action when 'withdraw' then 'withdrawn' else 'corrected' end;
  x          knowledge.experience;
  v_case     uuid;
  v_state    text;
  v_was      jsonb;
  v_now      jsonb;
  v_set      jsonb := '{}';
  v_answer   jsonb;
  v_persons  uuid[];
  v_evidence uuid;
  v_version  integer := p_expected;
begin
  if p_action not in ('correct', 'withdraw') then raise exception 'unknown step of an experience' using errcode = '22023'; end if;
  select e.case_id into v_case from knowledge.experience e where e.experience_id = p_id;
  if not found then return '{"outcome": "not_found"}'; end if;
  select e.state into v_state from life.event e where e.event_id = v_case for update;
  if not found then return ops.not_changeable(p_operation, 'case_experience'); end if;
  select * into x from knowledge.experience e where e.experience_id = p_id for update;
  if not found then return ops.not_changeable(p_operation, 'case_experience'); end if;
  if x.row_version <> p_expected then return ops.stale(x.row_version, '{}'); end if;
  if x.state = 'withdrawn' or v_state = 'withdrawn' and p_action = 'correct' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  v_persons := ops.marker_key(x.health_subject_id, x.health_also);

  if p_action = 'correct' then
    if (p_changes ->> 'case')::uuid is distinct from v_case and p_changes ? 'case' then return ops.issue('["case"]', 'issue.not_allowed'); end if;
    v_was := life.experience_fields(x);
    v_now := jsonb_strip_nulls(v_was || (p_changes - 'case') || case when p_changes ? 'triggers' then jsonb_build_object('triggers', nullif(life.said_triggers(p_changes -> 'triggers'), '[]')) else '{}' end);
    if v_now <> v_was then
      v_answer := life.refuse_experience(v_now, v_was);
      if v_answer is not null then return v_answer; end if;
      select jsonb_object_agg(k, v_now -> k) into v_set from unnest('{procedure,lead_times,lessons,warnings,triggers,re_verify_on}'::text[]) k where v_now -> k is distinct from v_was -> k;
    end if;
  end if;
  if p_action = 'withdraw' or v_set <> '{}' then
    v_evidence := coalesce(p_evidence, life.state_it(p_id, v_persons));
    if p_action = 'withdraw' then
      perform life.keep_triggers(v_case, x.triggers, '[]', v_persons, p_reason, v_evidence, p_receipt, p_operation);
    elsif v_set ? 'triggers' then
      v_set := v_set || jsonb_build_object('triggers', life.keep_triggers(v_case, x.triggers, v_set -> 'triggers', v_persons, p_reason, v_evidence, p_receipt, p_operation));
    end if;
    v_version := life.write_version('knowledge.experience', 'case_experience', p_id, p_expected, v_set, c_written, p_reason, v_evidence, p_receipt, p_operation);
    perform life.next_case_version(v_case, 'event.experience_' || c_written, p_reason, null, p_receipt);
  end if;
  return jsonb_build_object('id', p_id, 'row_version', v_version, 'disposition', c_written);
end $$;

/* p: request_key, fingerprint, id, expected_version, action, changes, reason. */
create function api.change_experience(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'change_experience';
  c_receipt   constant uuid := gen_random_uuid();
  v_answer    jsonb;
  v_id        uuid;
  v_case      uuid;
begin
  perform access.require_route('rest:changeExperience');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  select x.experience_id, x.case_id into v_id, v_case from knowledge.experience x where x.experience_id::text = coalesce(v_answer #>> '{data,id}', p ->> 'id');
  if not found then return '{"outcome": "not_found"}'; end if;
  if v_answer is null then
    v_answer := life.change_experience(v_id, (p ->> 'expected_version')::integer, p ->> 'action', p -> 'changes', p ->> 'reason', null, c_receipt, c_operation);
    if v_answer ? 'outcome' then return life.at_path(v_answer, '["changes"]'); end if;
    v_answer := ops.keep_receipt(c_operation, p, c_receipt, 'committed', v_answer, (select x.health_subject_id from knowledge.experience x where x.experience_id = v_id));
  end if;
  -- Where it is read, for the address of the answer.
  return v_answer || jsonb_build_object('case', v_case);
end $$;

select ops.swap_text('life.refuse_fields(text, jsonb, uuid[], uuid)', $q$  if p_kind = 'deadline' then$q$, $q$  if p_kind = 'case_experience' then return life.refuse_new_experience(f, p_persons); end if;
  if p_kind = 'deadline' then$q$);
select ops.swap_text('life.similar_records(text, jsonb, uuid[], uuid)', $q$  if p_kind = 'deadline' then return$q$, $q$  if p_kind = 'case_experience' then return life.similar_experience((f ->> 'case')::uuid, p_but); end if;
  if p_kind = 'deadline' then return$q$);
select ops.swap_text('life.enter_record(text, jsonb, uuid[], uuid, uuid, uuid, text)', $q$  if p_link is not null then return$q$, $q$  if p_kind = 'case_experience' then
    if p_link is not null then return ops.issue('["link_to"]', 'issue.not_allowed'); end if;
    return life.enter_experience(f, v_persons, p_evidence, p_receipt, p_operation);
  end if;
  if p_link is not null then return$q$);

-- A case is withdrawn with the words of a log entry, and is a case in the answer.
select ops.swap_text('api.change_record(jsonb)', $q$  c_kind      constant text := p ->> 'kind';$q$, $q$  c_kind      constant text := case when p ->> 'kind' = 'event' and p ->> 'action' = 'withdraw'
    and exists (select 1 from life.find_record('case', p ->> 'id')) then 'case' else p ->> 'kind' end;$q$);
-- What a case taught stays when the case is withdrawn, and so do its reminders.
select ops.swap_text('life.withdraw_event(text, uuid, text, uuid, uuid, text)', $q$where r.event_id = p_id and r.state = 'active';$q$, $q$where r.event_id = p_id and r.state = 'active'
    and not exists (select 1 from knowledge.experience x where x.case_id = p_id and x.state = 'active' and x.triggers @> jsonb_build_array(jsonb_build_object('made', jsonb_build_object('id', r.reminder_id))));$q$);

------------------------------------------------------------------------------------------------------------------------
-- Reading a case, and the reminders of what it taught
------------------------------------------------------------------------------------------------------------------------

/* The part of the page of an event for a case. */
create function life.case_detail(p_case uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  e        life.event;
  k        knowledge."case";
  x        knowledge.experience;
  v_closed timestamptz;
  v_state  text;
  v_may    boolean;
begin
  select * into strict e from life.event y where y.event_id = p_case;
  select * into strict k from knowledge."case" y where y.case_id = p_case;
  select * into x from knowledge.experience y where y.case_id = p_case and y.state = 'active';
  v_state := case e.state when 'withdrawn' then 'withdrawn' else k.state end;
  v_may := v_state <> 'withdrawn' and ops.marker_key(e.health_subject_id, e.health_also) <@ ops.full_rights() and access.ctx_allows('life.write');
  if k.state = 'closed' then
    select max(v.recorded_at) into v_closed from life.record_version v where v.record_kind = 'case' and v.record_id = p_case and v.action = 'closed';
  end if;
  return jsonb_build_object('state', v_state, 'opened_on', k.opened_on,
    'closed', case when k.state = 'closed' then jsonb_build_object('on', k.closed_on, 'result', k.result, 'outcome', k.outcome) end,
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'part', n.part, 'title', life.case_title(n.title, n.persons), 'on', n.day, 'late', coalesce(n.added > v_closed, false))
        order by n.day nulls last, n.added, n.id), '[]')
      from (select * from (
          select i.event_id as id, i.kind, l.part, v.title, ops.marker_key(i.health_subject_id, i.health_also) as persons, life.entry_day(i.kind, v, access.ctx_zone()) as day, l.recorded_at as added
          from knowledge.case_link l join life.event i on i.event_id = l.event_id join life.event_version v on v.event_id = i.event_id and v.version_no = i.row_version
          where l.case_id = p_case and l.decision = 'confirmed' and i.state <> 'withdrawn' and i.for_item_id is null
          union all
          select y.expense_id, 'expense', 'timeline', y.description, ops.marker_key(y.health_subject_id, y.health_also), y.purchased_on, y.recorded_at
          from life.expense y where y.case_id = p_case and y.state <> 'withdrawn' and life.fact_support(y.evidence_id, y.support) is not null) a
        order by a.day nulls last, a.added, a.id limit 200) n),
    'open_items', life.case_items(p_case),
    'experience', case when x.experience_id is not null then life.experience_fields(x) || jsonb_build_object('id', x.experience_id, 'row_version', x.row_version,
      'mark', case when v_state = 'withdrawn' then 'case_withdrawn' when v_state = 'open' then 'case_reopened' end) end,
    'steps', jsonb_build_object('close', v_may and v_state = 'open', 'correct', v_may and v_state = 'closed', 'reopen', v_may and v_state = 'closed',
      'add_experience', v_may and v_state = 'closed' and k.result <> 'given_up' and x.experience_id is null));
end $$;

select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $q$'receipt_id', v.receipt_id);$q$, $q$'receipt_id', v.receipt_id)
    || case when e.kind = 'case' and access.ctx_kind() = 'user' then jsonb_build_object('case', life.case_detail(e.event_id)) else '{}' end;$q$);

/* The reminders that the experiences of cases made, each with the words of its trigger. */
create function life.trigger_reminders() returns table (reminder_id uuid, case_id uuid, words text, day date, made_at timestamptz, row_version integer, persons uuid[])
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select r.reminder_id, x.case_id, t.v ->> 'words', life.local_day(r.remind_on, r.remind_at), x.recorded_at, x.row_version, ops.marker_key(x.health_subject_id, x.health_also)
  from knowledge.experience x cross join lateral jsonb_array_elements(x.triggers) t (v) join life.reminder r on r.event_id = x.case_id and r.reminder_id::text = t.v #>> '{made,id}'
  where x.state = 'active' and r.state <> 'cancelled'
$$;

/* Such a reminder as a row of the list of dates. Its day stays until the person takes the trigger out, and after 30 days it is in no list. */
create function life.trigger_row(p_reminder uuid, p_at timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('id', r.reminder_id, 'kind', 'date', 'record_id', r.case_id, 'row_version', r.row_version, 'title', life.case_title(r.words, r.persons),
    'type', life.date_type(null, 'case', r.persons <> '{}'), 'service', e.service_code, 'person', life.person_label(case when r.persons <> '{}' then r.persons else array[e.subject_id] end),
    'store', 'experience', 'state', null, 'date_state', case when r.day < d.today then 'lapsed' when r.day = d.today then 'reminder' else 'watching' end,
    'priority', null, 'due', r.day, 'days_left', r.day - d.today, 'overdue', false, 'due_within_30_days', r.day between d.today and d.today + 30, 'in_lead_window', r.day = d.today,
    'remind_on', case when r.day >= d.today then r.day end, 'amount', null, 'amount_waits', false, 'waiting', null, 'repeats', null,
    'case', jsonb_build_object('id', r.case_id, 'title', life.case_title(life.record_title('case', r.case_id), r.persons)),
    'provider', null, 'difference_open', false, 'possibly_same', null, 'closed', null, 'said_through', null, 'next_action', null)
  from life.trigger_reminders() r join life.event e on e.event_id = r.case_id cross join (select (p_at at time zone access.ctx_zone())::date as today) d
  where r.reminder_id = p_reminder
$$;

select ops.swap_text('life.date_row(uuid, timestamptz)', $q$  if not found then return null; end if;$q$, $q$  if not found then return life.trigger_row(p_event, p_at); end if;$q$);
select ops.swap_text('life.task_set(timestamptz)', $q$and not life.event_held(d.event_id)$q$, $q$and not life.event_held(d.event_id)
    union all
    select 'date', r.reminder_id, r.day, null, null, r.made_at, null, null, false, false, false from t, life.trigger_reminders() r where r.day >= t.day - 30$q$);

grant execute on function life.case_items(uuid), life.next_case_version(uuid, text, text, uuid, uuid), life.refuse_case_change(uuid, integer, text, jsonb, text),
  life.change_case(uuid, integer, text, jsonb, text, uuid, uuid, text), life.said_triggers(jsonb), life.refuse_experience(jsonb, jsonb), life.refuse_new_experience(jsonb, uuid[]),
  life.similar_experience(uuid, uuid), life.end_trigger(jsonb, text, uuid, uuid, text), life.keep_triggers(uuid, jsonb, jsonb, uuid[], text, uuid, uuid, text),
  life.enter_experience(jsonb, uuid[], uuid, uuid, text), life.experience_fields(knowledge.experience), life.change_experience(uuid, integer, text, jsonb, text, uuid, uuid, text),
  life.case_detail(uuid), life.trigger_reminders(), life.trigger_row(uuid, timestamptz), api.change_case(jsonb), api.change_experience(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- A proposal about a record beside an open item
------------------------------------------------------------------------------------------------------------------------

-- What such a record holds now. Without a source that the caller may read it gives no value, as its own page does.
create function life.present_record(p_kind text, p_id uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_table constant regclass := case when p_kind not in ('event', 'case', 'case_experience') then life.table_of(p_kind) end;
  v_row   jsonb;
begin
  if p_kind in ('event', 'case') then
    return (select case when life.event_withheld(p_id) then '{}' else life.event_fields(p_id) || jsonb_strip_nulls(jsonb_build_object('closed_on', k.closed_on, 'result', k.result, 'outcome', k.outcome,
        'state', case when e.state = 'withdrawn' then e.state else coalesce(k.state, 'entered') end)) end
      from life.event e left join knowledge."case" k on k.case_id = e.event_id where e.event_id = p_id);
  elsif p_kind = 'case_experience' then
    return (select life.experience_fields(x) || jsonb_build_object('case', x.case_id, 'state', x.state) from knowledge.experience x where x.experience_id = p_id);
  end if;
  execute format('select case when life.fact_support(t.evidence_id, %s) is null then ''{}'' else %s end from %s t where t.%I = $1', case p_kind when 'odometer' then $q$'{}'$q$ else 't.support' end,
    ops.row_json(c_table), c_table, ops.key_column(c_table)) into v_row using p_id;
  return life.present_fields(p_kind, v_row) || jsonb_strip_nulls(jsonb_build_object('state', v_row -> 'state'));
end $$;
alter function life.present_fields(text, uuid) rename to present_item;
create function life.present_fields(p_kind text, p_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_kind = 'deadline' then life.present_item(p_kind, p_id) else life.present_record(p_kind, p_id) end
$$;

-- What a correction would make the same as another record. An open item has this question in its own function.
create function life.similar_to_change(p_kind text, p_id uuid, p_changes jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when not exists (select 1 from life.find_record(p_kind, p_id::text)) then '[]' when p_kind in ('event', 'case') then life.similar_event_after(p_id, p_changes)
    when p_kind in ('deadline', 'case_experience') then '[]' else life.similar_after(p_kind, p_id, p_changes) end
$$;
-- Records are compared only with an entry that has what makes two of its kind the same.
select ops.swap_text('life.proposal_similar(life.proposal, jsonb)', $q$  select case when c #>> '{fields,what}' is null then '[]' when p.kind = 'task'$q$,
  $q$  select case when p.entry_type = 'change' and c #>> '{record,kind}' <> 'deadline' then
      case when coalesce(c ->> 'action', 'correct') = 'correct' then life.similar_to_change(c #>> '{record,kind}', (c #>> '{record,id}')::uuid, coalesce(c -> 'fields', '{}')) else '[]' end
    when p.kind = 'entry' and p.entry_type not in ('change', 'deadline') then case when life.proposal_missing(p, c) = '{}'
      then life.similar_records(p.entry_type, jsonb_strip_nulls(c -> 'fields'), ops.marker_key(p.health_subject_id, p.health_also)) else '[]' end
    when c #>> '{fields,what}' is null then '[]' when p.kind = 'task'$q$);
-- A case closes with its day, its result and its outcome.
select ops.swap_text('life.proposal_missing(life.proposal, jsonb)', $q$then '{record}' else '{}' end::text[]$q$, $q$then '{record}'
      when c ->> 'action' = 'close' then array(select f.field from unnest('{closed_on,result,outcome}'::text[]) with ordinality f (field, n) where c -> 'fields' ->> f.field is null order by f.n) else '{}' end::text[]$q$);

-- The approval goes through the same functions, with the same questions, as the page of the record: a log entry and a case are
-- corrected as an event, unless what the closing said is corrected, and a case is withdrawn as a log entry is.
select ops.swap_text('life.approve_change(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  v_answer  jsonb;$q$, $q$  v_answer  jsonb;
  v_similar jsonb;$q$);
select ops.swap_text('life.approve_change(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  elsif v_kind = 'case' then$q$, $q$  elsif v_kind in ('event', 'case') and v_action = 'correct' and not (v_kind = 'case' and v_fields ?| '{closed_on,result,outcome}') then
    v_answer := life.refuse_event_change(v_id, v_version, v_fields, p_operation);
    if v_answer is null then v_similar := life.similar_to_change(v_kind, v_id, v_fields); end if;
    if exists (select 1 from jsonb_array_elements(v_similar) s where not coalesce(p -> 'similar_seen', '[]') ? (s ->> 'id')) then
      return life.stale_proposal(q, 'similar_exists', jsonb_build_object('similar', v_similar));
    end if;
    v_answer := coalesce(v_answer, life.correct_event(v_id, v_version, v_fields, v_reason, null, p_receipt, p_operation));
  elsif v_kind = 'case' and v_action = 'correct' and exists (select 1 from jsonb_object_keys(v_fields) f where f <> all ('{closed_on,result,outcome}')) then
    return ops.issue('["changes", "entry", "fields"]', 'issue.not_allowed');
  elsif v_kind = 'case' and v_action <> 'withdraw' then$q$);
select ops.swap_text('life.approve_change(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$  else
    v_answer := life.change_record($q$, $q$  else
    v_answer := life.refuse_record_change(v_kind, v_id, v_version, v_action, v_fields, p_operation);
    if v_answer is not null then return life.refusal_of_record(q, v_answer); end if;
    if v_action = 'correct' then v_similar := life.similar_to_change(v_kind, v_id, v_fields); end if;
    if exists (select 1 from jsonb_array_elements(v_similar) s where not coalesce(p -> 'similar_seen', '[]') ? (s ->> 'id')) then
      return life.stale_proposal(q, 'similar_exists', jsonb_build_object('similar', v_similar));
    end if;
    v_answer := life.change_record($q$);

-- Two entries of one kind come one after the other, from whatever side: the page, a proposal, or an AI client.
create function life.lock_kind(p_kind text) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended(jsonb_build_array('records', access.ctx_tenant(), life.kind_word(p_kind))::text, 0))
$$;
select ops.swap_text('life.lock_named(uuid, integer)', $q$declare x record;
begin$q$, $q$declare x record;
begin
  perform life.lock_kind(k.kind) from (select case when p.kind = 'task' then 'deadline' when p.entry_type = 'change' then r.content #>> '{record,kind}' else p.entry_type end as kind
    from life.proposal p join life.proposal_revision r on r.proposal_id = p.proposal_id and r.revision_no = p_revision where p.proposal_id = p_proposal and p.kind in ('entry', 'task')) k where k.kind is not null;$q$);
select ops.swap_text('life.say_entry(jsonb, uuid, text)', $q$    perform pg_advisory_xact_lock(hashtextextended('said/' || access.ctx_tenant(), 0));$q$, $q$    perform life.lock_kind(v_entry);$q$);

grant execute on function life.present_record(text, uuid), life.present_fields(text, uuid), life.similar_to_change(text, uuid, jsonb), life.lock_kind(text) to aidar_app;

drop function ops.swap_text(regprocedure, text, text);
