-- PA-02 part C: POST /proposals/{id}/decisions (API 05C; Data Design 09, Proposals, revisions and lists; Ending a change; An
-- entry that starts in an AI client). BRD ACT-04, ACT-06, ACT-09 to ACT-11, LOG-02.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) / length(p_was) <> 1 then raise exception '% does not hold this text once: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

-- An approval and a correction can say whose health a proposal concerns, so the route takes the marker lock alone.
select ops.swap_text('access.marking_routes()', $q$select array[$q$, $q$select array['rest:decideProposal', $q$);

------------------------------------------------------------------------------------------------------------------------
-- One function for a step with an open item, for its own route and for the approval of a change
------------------------------------------------------------------------------------------------------------------------

-- p holds changes, similar_seen, reason, note, done_on and scope, as the route has them. The answer is the refusal, or done with
-- what the receipt keeps. It writes the statement of the person, and no receipt.
create function life.change_open_item(p_item uuid, p_expected integer, p_action text, p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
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
  perform 1 from life.obligation x where x.obligation_id = p_item for update;
  if not found then return ops.not_changeable(p_operation, 'deadline'); end if;
  select * into strict o from life.item x where x.obligation_id = p_item;
  if o.row_version <> p_expected then
    return ops.stale(o.row_version, jsonb_build_object('state', case o.state when 'pending_approval' then 'open' else o.state end, 'due', coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at))));
  end if;
  if o.state = 'withdrawn' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  v_open := o.state in ('open', 'waiting', 'pending_approval');
  v_needs := case when v_open then life.item_needs(o.kind, o.state) end;
  -- An item that was said in an AI client counts at once from part C of this step on. Until then there is nothing to confirm.
  if p_action = 'confirm' or o.kind = 'writeback' and p_action = 'reopen' then return ops.issue('["action"]', 'issue.not_allowed'); end if;
  if p_action in ('correct', 'done', 'cancel') and not v_open then return ops.issue('["action"]', 'issue.item_closed'); end if;
  if v_needs is not null and (p_action = 'done' or p_action in ('cancel', 'withdraw') and v_needs in ('pending_writeback', 'decision')) then
    return ops.issue('["action"]', 'issue.other_evidence_needed');
  end if;

  if p_action = 'correct' then
    v_new := life.new_changes(p_item, p -> 'changes');
    v_answer := life.refuse_changes(p_item, v_new);
    if v_answer is not null then return v_answer; end if;
    if v_new ? 'what' then
      v_similar := life.similar_items(v_new ->> 'what', p_item, ops.marker_key(o.health_subject_id, o.health_also));
      if exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
        return ops.stale(o.row_version, jsonb_build_object('similar', v_similar));
      end if;
    end if;
    v_version := coalesce(life.correct_item(p_item, v_new, p ->> 'reason', p_receipt), o.row_version);
  elsif p_action = 'done' then
    if (p ->> 'done_on')::date > life.today() then return ops.issue('["done_on"]', 'issue.date_in_future'); end if;
    v_done := life.end_item(p_item, 'done', (p ->> 'done_on')::date, p ->> 'note', life.item_statement(p_item), p_receipt, p_operation, true);
  elsif p_action = 'cancel' then
    if o.repeat_every is not null and p ->> 'scope' is null then return ops.issue('["scope"]', 'issue.scope_needed'); end if;
    if o.repeat_every is null and p ->> 'scope' is not null then return ops.issue('["scope"]', 'issue.not_allowed'); end if;
    v_done := life.end_item(p_item, 'cancelled', null, p ->> 'reason', life.item_statement(p_item), p_receipt, p_operation, p ->> 'scope' is distinct from 'all');
  elsif p_action = 'reopen' then
    if v_open then return ops.issue('["action"]', 'issue.item_open'); end if;
    select x.obligation_id, (select w.title from life.item_words(x.obligation_id) w) as title into v_other from life.item x
    where x.event_id = o.event_id and x.obligation_id <> p_item and x.state in ('open', 'waiting', 'pending_approval');
    if found then return ops.stale(o.row_version, jsonb_build_object('open_item', jsonb_build_object('id', v_other.obligation_id, 'title', v_other.title))); end if;
    v_evidence := life.item_statement(p_item);
    v_done := life.reopen_item(p_item, v_evidence, p_receipt, p_operation);
    v_kept := life.take_back_next(p_item, v_evidence, p_receipt, p_operation);
  elsif p_action = 'withdraw' then
    if not life.item_own(p_item) then return ops.issue('["action"]', 'issue.belongs_to_event'); end if;
    v_version := life.withdraw_item(p_item, p ->> 'reason', life.item_statement(p_item), p_receipt, p_operation);
  else
    raise exception 'unknown action of an item' using errcode = '22023';
  end if;
  v_version := coalesce(v_version, (v_done ->> 'row_version')::integer);
  if v_version is null then raise exception 'item % was not changed: %', p_item, v_done ->> 'outcome' using errcode = '55000'; end if;
  return jsonb_build_object('outcome', 'done', 'result', jsonb_build_object('id', p_item, 'row_version', v_version,
    'disposition', case p_action when 'correct' then 'corrected' when 'done' then 'done' when 'cancel' then 'cancelled' when 'reopen' then 'reopened' else 'withdrawn' end,
    'next_item', case when v_done ->> 'no_next_item' is null then v_done #> '{next_item,id}' end, 'no_next_item', v_done -> 'no_next_item', 'next_item_kept', v_kept -> 'id'));
end $$;

create or replace function api.change_item(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'change_item';
  v_receipt constant uuid := gen_random_uuid();
  v_answer  jsonb;
  v_id      uuid;
begin
  perform access.require_route('rest:changeItem');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return jsonb_set(v_answer, '{data}', life.item_answer(v_answer -> 'data')); end if;
  select x.obligation_id into v_id from life.item x where x.obligation_id::text = p ->> 'id';
  if not found then return '{"outcome": "not_found"}'; end if;
  v_answer := life.change_open_item(v_id, (p ->> 'expected_version')::integer, p ->> 'action', p, v_receipt, c_operation);
  if v_answer ->> 'outcome' <> 'done' then return v_answer; end if;
  v_answer := ops.keep_receipt(c_operation, p, v_receipt, 'committed', v_answer -> 'result', (select x.health_subject_id from life.item x where x.obligation_id = v_id));
  return jsonb_set(v_answer, '{data}', life.item_answer(v_answer -> 'data'));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What every decision writes
------------------------------------------------------------------------------------------------------------------------

-- A revision is never changed, so each one has the next free number, also after a correction that was rejected.
create function life.add_revision(p_proposal uuid, p_title text, p_content jsonb, p_evidence uuid) returns integer
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into life.proposal_revision (tenant_id, proposal_id, revision_no, title, content, evidence_id, digest, made_by)
  select access.ctx_tenant(), p_proposal, (select coalesce(max(r.revision_no), 0) + 1 from life.proposal_revision r where r.proposal_id = p_proposal), p_title, p_content, p_evidence,
    sha256(convert_to(jsonb_build_array(p_title, p_content)::text, 'utf8')), access.ctx_actor()
  returning revision_no
$$;
create function life.note_decision(p_proposal uuid, p_revision integer, p_decision text, p_items integer[], p_reason text, p_receipt uuid) returns integer
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into life.proposal_decision (tenant_id, proposal_id, decision_no, revision_no, item_nos, decision, reason, actor, actor_kind, receipt_id)
  select access.ctx_tenant(), p_proposal, (select coalesce(max(d.decision_no), 0) + 1 from life.proposal_decision d where d.proposal_id = p_proposal), p_revision, p_items, p_decision, p_reason,
    access.ctx_actor(), access.ctx_kind(), p_receipt
  returning decision_no
$$;
-- The next version of a proposal, and its line in the Daily Log.
create function life.move_proposal(p_proposal uuid, p_state text, p_revision integer, p_change text) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare p life.proposal;
begin
  -- The first approval ends the time limit for good.
  update life.proposal x set state = p_state, current_revision_no = coalesce(p_revision, x.current_revision_no), row_version = x.row_version + 1,
    expires_at = case when p_state = 'approved' then null else x.expires_at end
  where x.proposal_id = p_proposal returning * into strict p;
  if p_change is not null then perform report.log_change('proposal', p_proposal, p.row_version, p_change, ops.clock_now(), p.health_subject_id); end if;
end $$;

-- Ends changes of an approved revision. A client can have received one that was prepared for a calendar or a task list, so the
-- same transaction asks for one check of it (Carrying out an approved change, rule 8).
create function life.end_changes(p_effects uuid[], p_as text, p_decision integer, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  insert into life.effect_check (tenant_id, effect_id, check_no, receipt_id)
  select f.tenant_id, f.effect_id, (select coalesce(max(k.check_no), 0) + 1 from life.effect_check k where k.effect_id = f.effect_id), p_receipt
  from life.effect f where f.effect_id = any (p_effects) and f.ended_at is null and f.state = 'prepared' and f.external_target_id is not null;
  update life.effect f set ended_at = ops.clock_now(), ended_as = p_as, ended_decision_no = p_decision, late_open = false where f.effect_id = any (p_effects);
end $$;
-- The state of a proposal after some of its changes ended.
create function life.state_of_changes(p_proposal uuid) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when bool_and(coalesce(c.ended_as = 'withdrawn', false)) then 'withdrawn' when bool_and(c.ended_at is not null) then 'closed' else 'approved' end
  from life.approved_change c where c.proposal_id = p_proposal
$$;

------------------------------------------------------------------------------------------------------------------------
-- A person corrects or withdraws a record, and a change that waits to be written is out of date (Ending a change, rule 6)
------------------------------------------------------------------------------------------------------------------------

create index proposal_item_object on life.proposal_item (tenant_id, object_id) where object_id is not null;
-- It stands on the versions, so every way to correct a record has it. The record is locked already, then come the proposals.
create function life.end_outdated() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_kind    text;
  v_id      uuid;
  v_no      integer;
  v_numbers integer[];
  v_effects uuid[];
  q         record;
begin
  if tg_table_name = 'event_version' then
    v_id := new.event_id;
    select case e.kind when 'case' then 'case' else 'event' end into v_kind from life.event e where e.event_id = v_id;
  else
    v_id := new.record_id;
    v_kind := new.record_kind;
  end if;
  for q in select p.proposal_id, life.approved_revision(p.proposal_id) as revision_no from life.proposal p where p.state = 'approved'
      and p.proposal_id in (select i.proposal_id from life.proposal_item i where i.object_id = v_id and i.object_kind = v_kind) order by p.proposal_id for update of p loop
    select array_agg(c.item_no order by c.item_no), array_agg(c.effect_id order by c.effect_id) into v_numbers, v_effects
    from life.approved_change c join life.proposal_item i on i.proposal_id = c.proposal_id and i.revision_no = c.revision_no and i.item_no = c.item_no
    where c.proposal_id = q.proposal_id and i.object_id = v_id and i.object_kind = v_kind and c.ended_at is null and c.state in ('prepared', 'hold')
      and life.changed_since(v_kind, v_id, i.record_version, new.version_no, i.content -> 'carries');
    continue when v_numbers is null;
    v_no := life.note_decision(q.proposal_id, q.revision_no, 'withdraw', v_numbers, 'record_version:' || new.version_no, new.receipt_id);
    perform life.end_changes(v_effects, 'withdrawn', v_no, new.receipt_id);
    perform life.move_proposal(q.proposal_id, life.state_of_changes(q.proposal_id), null, 'proposal.withdrawn');
  end loop;
  return null;
end $$;
grant execute on function life.end_outdated() to aidar_app;
create trigger end_outdated after insert on life.record_version for each row when (new.actor_kind = 'user' and new.receipt_id is not null and new.action <> 'classified') execute function life.end_outdated();
create trigger end_outdated after insert on life.event_version for each row when (new.actor_kind = 'user' and new.receipt_id is not null and new.version_no > 1 and new.change_key is distinct from 'event.classified')
  execute function life.end_outdated();

-- The changes that one correction ended, read from the decisions that carry its receipt.
create function life.ended_by(p_receipt uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('proposal', x.proposal_id, 'item', x.item_no, 'title', case when x.marked then '{"neutral_key": "title.health_change"}' else jsonb_build_object('text', x.title) end)
    order by x.proposal_id, x.item_no), '[]')
  from (select d.proposal_id, n.item_no, p.health_subject_id is not null as marked, coalesce(i.content ->> 'title', i.object_ref, r.title) as title
    from life.proposal_decision d join life.proposal p on p.proposal_id = d.proposal_id join life.proposal_revision r on r.proposal_id = d.proposal_id and r.revision_no = d.revision_no
    left join lateral unnest(d.item_nos) n (item_no) on true left join life.proposal_item i on i.proposal_id = d.proposal_id and i.revision_no = d.revision_no and i.item_no = n.item_no
    where d.receipt_id = p_receipt and d.decision = 'withdraw' and d.reason like 'record_version:%' order by 1, 2 limit 50) x
$$;
select ops.swap_text('life.item_answer(jsonb)', $q$'ended_changes', '[]'::jsonb$q$, $q$'ended_changes', life.ended_by((p_kept ->> 'receipt_id')::uuid)$q$);

------------------------------------------------------------------------------------------------------------------------
-- Refusals
------------------------------------------------------------------------------------------------------------------------

-- Another revision, another state, or something else that the page did not show yet.
create function life.stale_proposal(q life.proposal, p_because text, p_more jsonb default '{}') returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select ops.stale(q.row_version, jsonb_build_object('revision', q.current_revision_no, 'state', case p_because when 'dropped' then 'dropped' else q.state end)
    || case when p_because is not null then jsonb_build_object('because', p_because) else '{}' end || p_more)
$$;
-- The refusal of the function that writes the record, with the names that the page of the proposal knows.
create function life.refusal_of_record(q life.proposal, p_answer jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_answer ->> 'outcome' when 'stale_version' then life.stale_proposal(q, case when f.x ? 'similar' then 'similar_exists' when f.x ? 'open_items' then 'open_items' else 'record_changed' end, f.x - 'state')
    when 'invalid' then jsonb_set(p_answer, '{issues}', (select jsonb_agg(jsonb_set(i, '{path}', case when i #>> '{path,0}' in ('id', 'action', 'expected_version', 'decision') then '["decision"]'
        when i #>> '{path,0}' in ('scope', 'activate', 'link_to', 'open_items_seen') then i -> 'path'
        else '["changes", "entry", "fields"]'::jsonb || case i #>> '{path,0}' when 'changes' then (i -> 'path') - 0 else i -> 'path' end end)) from jsonb_array_elements(p_answer -> 'issues') i))
    else p_answer end
  from (select p_answer #> '{current,fields}' as x) f
$$;
-- Every field that is missing, each with its name.
create function life.missing_fields(p_path jsonb, p_fields text[]) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('outcome', 'invalid', 'issues', jsonb_agg(jsonb_build_object('path', p_path || to_jsonb(f), 'reason', 'issue.missing') order by n)) from unnest(p_fields) with ordinality x (f, n)
$$;

-- The records that a decision changes, locked before the proposal: events, then items, then the others, each in the order of their
-- ID. The revision that the page showed names them. Another revision is refused later.
create function life.lock_named(p_proposal uuid, p_revision integer) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare x record;
begin
  for x in select distinct f.table_name, f.id, case f.table_name::text when 'life.event' then 0 when 'life.obligation' then 1 else 2 end as place, f.table_name::text as name from (
      select r.content #>> '{record,kind}' as kind, r.content #>> '{record,id}' as id from life.proposal_revision r where r.proposal_id = p_proposal and r.revision_no = p_revision
      union select i.object_kind, i.object_id::text from life.proposal_item i where i.proposal_id = p_proposal and i.revision_no = p_revision and i.object_id is not null
      union select 'event', p.event_id::text from life.proposal p where p.proposal_id = p_proposal and p.event_id is not null) n
    join life.marked_kinds() k on k.kind = n.kind cross join lateral life.find_record(n.kind, n.id) f order by place, name, f.id loop
    execute format('select 1 from %s t where t.%I = $1 for update', x.table_name, ops.key_column(x.table_name)) using x.id;
  end loop;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Whose health it concerns
------------------------------------------------------------------------------------------------------------------------

-- Marks the proposal with all its revisions, and the record that it changes, before anything else is written. Null, or the
-- refusal. A marker is never taken away and no second person is added from here (Proposals, rule 2).
create function life.mark_proposal(q life.proposal, r life.proposal_revision, p_person uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_has  constant uuid[] := ops.marker_key(q.health_subject_id, q.health_also);
  f      record;
  v_done jsonb;
begin
  if q.kind = 'writeback_list' then return ops.issue('["concerns_health_of"]', 'issue.not_allowed'); end if;
  if v_has <> '{}' then return case when p_person <> all (v_has) then ops.issue('["concerns_health_of"]', 'issue.other_person') end; end if;
  if q.kind = 'rule' and coalesce(r.content ->> 'action', 'new') <> 'new' then return ops.issue('["concerns_health_of"]', 'issue.not_allowed'); end if;
  select * into f from life.find_record(r.content #>> '{record,kind}', r.content #>> '{record,id}') where q.entry_type = 'change' and r.content #>> '{record,id}' is not null;
  if f.persons <> '{}' and f.persons <> array[p_person] then return ops.issue('["concerns_health_of"]', 'issue.other_person'); end if;
  v_done := ops.mark_health('life.proposal', q.proposal_id, p_person);
  if v_done ->> 'outcome' <> 'done' then return '{"outcome": "denied"}'; end if;
  if f.persons = '{}' then
    v_done := ops.mark_health(f.table_name, f.id, p_person);
    if v_done ->> 'outcome' <> 'done' then return '{"outcome": "denied"}'; end if;
    perform life.keep_marked(f.table_name, f.id, p_receipt, p_operation);
  end if;
  return null;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- approve
------------------------------------------------------------------------------------------------------------------------

-- A new record of any kind of the sheet. The function of the sheet writes it, so there is no other way from a proposal to a record.
create function life.approve_entry(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_kind    constant text := case q.kind when 'task' then 'deadline' else q.entry_type end;
  v_fields  constant jsonb := jsonb_strip_nulls(coalesce(r.content -> 'fields', '{}'));
  v_persons constant uuid[] := ops.marker_key(q.health_subject_id, q.health_also);
  v_answer  jsonb;
  v_similar jsonb;
begin
  v_answer := life.refuse_entry(v_kind, v_fields, v_persons);
  if v_answer is not null then return life.refusal_of_record(q, v_answer); end if;
  v_similar := life.similar_records(v_kind, v_fields, v_persons);
  if p ->> 'link_to' is not null then
    if not exists (select 1 from jsonb_array_elements(v_similar) s where s ->> 'id' = p ->> 'link_to') then return ops.issue('["link_to"]', 'issue.not_allowed'); end if;
  elsif exists (select 1 from jsonb_array_elements(v_similar) s where not coalesce(p -> 'similar_seen', '[]') ? (s ->> 'id')) then
    return life.stale_proposal(q, 'similar_exists', jsonb_build_object('similar', v_similar));
  end if;
  -- An entry is stated by the person who approves it here. A task that was found keeps the source where it was found.
  v_answer := life.enter_record(v_kind, v_fields, v_persons, (p ->> 'link_to')::uuid, case q.kind when 'task' then r.evidence_id end, p_receipt, p_operation);
  if v_answer ? 'outcome' then return life.refusal_of_record(q, v_answer); end if;
  return jsonb_build_object('outcome', 'done', 'became', jsonb_build_object('kind', v_kind, 'id', v_answer -> 'id', 'row_version', v_answer -> 'row_version'));
end $$;

-- The next version of a record that Aidar holds, by the function that corrects it on its page.
create function life.approve_change(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_kind    constant text := r.content #>> '{record,kind}';
  v_id      constant uuid := (r.content #>> '{record,id}')::uuid;
  v_action  constant text := coalesce(r.content ->> 'action', 'correct');
  v_fields  constant jsonb := coalesce(r.content -> 'fields', '{}');
  v_reason  constant text := coalesce(r.content ->> 'reason', case when r.content ->> 'action' = 'withdraw' then r.title end);          -- a withdrawn record always has one
  v_version integer;
  v_answer  jsonb;
begin
  -- The version was compared with the one of the proposal before. A marker that this approval has just set made the next one.
  select f.row_version into v_version from life.find_record(v_kind, v_id::text) f;
  if not found then return '{"outcome": "not_found"}'; end if;
  if v_kind = 'deadline' then
    v_answer := life.change_open_item(v_id, v_version, v_action, jsonb_build_object('changes', v_fields, 'reason', v_reason, 'note', v_reason, 'done_on', v_fields -> 'done_on',
      'scope', p -> 'scope', 'similar_seen', coalesce(p -> 'similar_seen', '[]')), p_receipt, p_operation);
  elsif p ->> 'scope' is not null then
    return ops.issue('["scope"]', 'issue.not_allowed');
  elsif v_kind = 'case' then
    v_answer := life.change_case(v_id, v_version, v_action, v_fields || jsonb_strip_nulls(jsonb_build_object('open_items_seen', p -> 'open_items_seen')), v_reason, null, p_receipt, p_operation);
  elsif v_kind = 'case_experience' then
    v_answer := life.change_experience(v_id, v_version, v_action, v_fields, v_reason, null, p_receipt, p_operation);
  else
    v_answer := life.change_record(v_kind, v_id, v_version, v_action, v_fields, v_reason, null, p_receipt, p_operation);
  end if;
  if v_answer ->> 'outcome' <> 'done' then return life.refusal_of_record(q, v_answer); end if;
  v_answer := coalesce(v_answer -> 'result', v_answer);
  return jsonb_build_object('outcome', 'done', 'became', jsonb_build_object('kind', v_kind, 'id', v_id, 'row_version', v_answer -> 'row_version'));
end $$;

create function life.approve_rule(q life.proposal, r life.proposal_revision, p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_action constant text := coalesce(r.content ->> 'action', 'new');
  v_rule   constant uuid := (r.content #>> '{rule,id}')::uuid;
  v_known  constant integer := (r.content #>> '{rule,version}')::integer;
  v_fields jsonb := jsonb_strip_nulls(coalesce(r.content -> 'fields', '{}'));
  v_answer jsonb;
begin
  if v_action <> 'new' and p ? 'activate' then return ops.issue('["activate"]', 'issue.not_allowed'); end if;
  if p ? 'checked_on' then
    if not v_fields ? 'limits' then return ops.issue('["checked_on"]', 'issue.not_allowed'); end if;
    if (p ->> 'checked_on')::date > life.today() then return ops.issue('["checked_on"]', 'issue.date_in_future'); end if;
    v_fields := jsonb_set(v_fields, '{limits}', (select jsonb_agg(l || jsonb_build_object('checked_on', p -> 'checked_on') order by n) from jsonb_array_elements(v_fields -> 'limits') with ordinality x (l, n)));
  end if;
  v_answer := case v_action
    when 'new' then ops.new_rule(v_fields ->> 'what', coalesce(v_fields -> 'scope', '{"kind": "everything"}'), q.health_subject_id, coalesce((p ->> 'activate')::boolean, false))
    when 'change' then ops.change_rule(v_rule, v_known, v_fields || jsonb_strip_nulls(jsonb_build_object('reason', r.content -> 'reason')))
    else ops.decide_rule(v_rule, v_known, case v_action when 'pause' then 'pause' when 'resume' then 'activate' when 'retire' then 'end' end, r.content ->> 'reason') end;
  -- A rule that nothing carries out yet cannot be switched on here either.
  if v_answer ->> 'outcome' = 'capability_blocked' then return ops.issue('["decision"]', 'issue.not_allowed'); end if;
  if v_answer ->> 'outcome' <> 'done' then return life.refusal_of_record(q, v_answer); end if;
  return jsonb_build_object('outcome', 'done', 'became', jsonb_build_object('kind', 'rule', 'id', v_answer #> '{result,rule_id}', 'row_version', v_answer #> '{result,row_version}'));
end $$;

-- A confirmed appointment: its event, one open item, and one reminder seven days before, or one day before when that is closer
-- (PAR-06). An entry at a provider comes only with a target, in part D.
create function life.approve_appointment(q life.proposal, r life.proposal_revision, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_persons constant uuid[] := ops.marker_key(q.health_subject_id, q.health_also);
  v_domain  constant text := case when v_persons = '{}' then 'personal' else 'health' end;
  v_timed   constant boolean := r.content ->> 'start' like '%T%';
  v_zone    constant text := coalesce(r.content ->> 'zone', access.ctx_zone());
  v_start   constant timestamptz := case when v_timed then (r.content ->> 'start')::timestamptz end;
  v_first   constant date := case when not v_timed then (r.content ->> 'start')::date end;
  v_day     constant date := life.local_day(v_first, v_start);
  v_id      uuid;
begin
  insert into life.event (tenant_id, domain, kind, service_code, state, health_subject_id, health_also)
  values (access.ctx_tenant(), v_domain, 'calendar_entry', q.service_code, 'confirmed', v_persons[1], nullif(v_persons[2:], '{}')) returning event_id into v_id;
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, fields, change_key, actor, actor_kind, receipt_id)
  values (access.ctx_tenant(), v_id, 1, r.title, 'confirmed', v_start, case when v_timed then (r.content ->> 'end')::timestamptz end, case when v_timed then v_zone end,
    case when v_timed then '{}' else jsonb_build_object('first', v_first, 'last', coalesce(r.content ->> 'end', v_first::text)) end, 'event.created', access.ctx_actor(), access.ctx_kind(), p_receipt);
  insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id)
  select access.ctx_tenant(), v_id, s, 'notice', p_receipt from unnest(life.proposal_sources(q.proposal_id)) s;
  perform report.log_change('event', v_id, 1, 'event.created', ops.clock_now(), v_persons[1]);
  perform life.make_item(jsonb_strip_nulls(jsonb_build_object('title', r.title, 'domain', v_domain, 'service_code', q.service_code, 'event_id', v_id, 'due_on', v_first, 'due_at', v_start, 'quiet', true,
    'remind_on', case when v_day - 7 >= life.today() then v_day - 7 when v_day - 1 >= life.today() then v_day - 1 else v_day end)), v_persons, r.evidence_id, p_receipt);
  return jsonb_build_object('outcome', 'done', 'event', jsonb_build_object('id', v_id, 'row_version', 1));
end $$;

create function life.approve_proposal(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_block   text;
  v_missing text[];
  v_answer  jsonb;
  k         text;
begin
  if q.state <> 'proposed' then return life.stale_proposal(q, null); end if;
  -- What the page sends with one kind of proposal only
  foreach k in array case when q.kind = 'rule' then '{scope,link_to,target}' when q.kind = 'entry' and q.entry_type = 'change' then '{activate,checked_on,link_to,target}'
      when q.kind in ('entry', 'task') then '{activate,checked_on,scope,target}' else '{activate,checked_on,scope,link_to,target,concerns_health_of}' end::text[] loop
    if p ->> k is not null then return ops.issue(jsonb_build_array(k), 'issue.not_allowed'); end if;
  end loop;
  v_block := life.proposal_block(q, r);
  if v_block = 'target_not_allowed' then return ops.issue('["decision"]', 'issue.target_not_allowed'); end if;
  if v_block = 'text_needed' then return life.stale_proposal(q, 'text_needed'); end if;
  if v_block is not null then
    return life.stale_proposal(q, 'record_changed', case when q.kind = 'writeback_list' then jsonb_build_object('items', (select jsonb_agg(i.item_no order by i.item_no) from life.proposal_item i
      where i.proposal_id = q.proposal_id and i.revision_no = r.revision_no and life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries'))) else '{}' end);
  end if;
  v_missing := life.proposal_missing(q, r.content);
  if v_missing <> '{}' then return life.missing_fields(case q.kind when 'appointment' then '["changes", "change"]' else '["changes", "entry", "fields"]' end::jsonb, v_missing); end if;
  if p ->> 'concerns_health_of' is not null then
    v_answer := life.mark_proposal(q, r, (p ->> 'concerns_health_of')::uuid, p_receipt, p_operation);
    if v_answer is not null then return v_answer; end if;
    select * into strict q from life.proposal x where x.proposal_id = q.proposal_id;
  end if;

  -- The words of a marked proposal go only where all its people stand too, or somebody with the right for fewer could read them.
  -- A rule has room for one person. What is not there any more is answered below.
  if q.health_subject_id is not null and not ops.marker_key(q.health_subject_id, q.health_also) <@ coalesce(case
      when q.kind = 'rule' and coalesce(r.content ->> 'action', 'new') = 'new' then array[q.health_subject_id]
      when q.kind = 'rule' then (select x.people from ops.every_rule() x where x.rule_id::text = r.content #>> '{rule,id}')
      when q.kind = 'entry' and q.entry_type = 'change' then (select f.persons from life.find_record(r.content #>> '{record,kind}', r.content #>> '{record,id}') f) end,
      ops.marker_key(q.health_subject_id, q.health_also)) then
    return ops.issue('["decision"]', 'issue.other_person');
  end if;

  if q.kind = 'rule' then v_answer := life.approve_rule(q, r, p);
  elsif q.kind = 'entry' and q.entry_type = 'change' then v_answer := life.approve_change(q, r, p, p_receipt, p_operation);
  elsif q.kind in ('entry', 'task') then v_answer := life.approve_entry(q, r, p, p_receipt, p_operation);
  elsif q.kind = 'appointment' then v_answer := life.approve_appointment(q, r, p_receipt);
  elsif q.kind = 'writeback_list' then
    insert into life.effect (tenant_id, proposal_id, revision_no, item_no, writeback_kind, attempted_action, receipt_id)
    select i.tenant_id, i.proposal_id, i.revision_no, i.item_no, i.writeback_kind, i.content - '{title,carries}'::text[], p_receipt from life.proposal_item i
    where i.proposal_id = q.proposal_id and i.revision_no = r.revision_no;
    if not found then raise exception 'list % has no item', q.proposal_id using errcode = '55000'; end if;
    v_answer := '{"outcome": "done"}';
  else
    raise exception 'a proposal of the kind % has no approval', q.kind using errcode = '0A000';
  end if;
  if v_answer ->> 'outcome' <> 'done' then return v_answer; end if;
  update life.proposal x set event_id = coalesce((v_answer #>> '{event,id}')::uuid, x.event_id), record_kind = v_answer #>> '{became,kind}', record_id = (v_answer #>> '{became,id}')::uuid
  where x.proposal_id = q.proposal_id and v_answer ?| '{event,became}';
  perform life.note_decision(q.proposal_id, r.revision_no, 'approve', null, null, p_receipt);
  perform life.move_proposal(q.proposal_id, 'approved', null, 'proposal.approved');
  return v_answer;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- correct, reject and decline
------------------------------------------------------------------------------------------------------------------------

-- The title of an entry follows its fields.
create function life.entry_title(p_kind text, p_fields jsonb, p_else text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(left(nullif(btrim(case
    when p_kind = 'odometer' then p_fields ->> 'km' || ' km' when p_kind in ('points_balance', 'membership') then p_fields ->> 'program' when p_kind = 'contact' then p_fields ->> 'name'
    when p_kind in ('contract', 'invoice') then concat_ws(', ', p_fields ->> 'counterparty', p_fields ->> 'what') when p_kind = 'vehicle' then concat_ws(' ', p_fields ->> 'make', p_fields ->> 'model')
    when p_kind = 'trip_purpose' then p_fields ->> 'purpose' else p_fields ->> 'what' end), ''), 500), p_else)
$$;

-- The corrected title and content, or the refusal. Null in a field empties it.
create function life.corrected_entry(q life.proposal, r life.proposal_revision, p_entry jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_change constant boolean := q.entry_type is not distinct from 'change';
  v_kind   constant text := case when q.kind = 'task' then 'deadline' when v_change then r.content #>> '{record,kind}' else q.entry_type end;
  v_fields jsonb := coalesce(r.content -> 'fields', '{}') || (p_entry -> 'fields');
  v_id     constant text := r.content #>> '{record,id}';
  v_now    jsonb;
  f        record;
begin
  if p_entry ->> 'type' is distinct from v_kind then return ops.issue('["changes", "entry", "type"]', 'issue.not_allowed'); end if;
  if not v_change then
    v_fields := jsonb_strip_nulls(v_fields);
    return jsonb_build_object('outcome', 'done', 'title', life.entry_title(v_kind, v_fields, r.title), 'content', r.content || jsonb_build_object('fields', v_fields));
  end if;
  -- A step such as done or withdraw has no field to correct. A field that the record has already is no change, and null empties one.
  if coalesce(r.content ->> 'action', 'correct') <> 'correct' then return ops.issue('["changes"]', 'issue.not_allowed'); end if;
  select * into f from life.find_record(v_kind, v_id);
  if not found then return '{"outcome": "not_found"}'; end if;
  if life.version_fields(v_kind, f.id, f.row_version) ->> 'state' = 'withdrawn' then return ops.issue('["decision"]', 'issue.withdrawn'); end if;
  v_now := life.present_fields(v_kind, f.id);
  return jsonb_build_object('outcome', 'done', 'title', r.title, 'content', r.content || jsonb_build_object('fields', v_fields, 'record', jsonb_build_object('kind', v_kind, 'id', f.id, 'version', f.row_version),
    'before', (select coalesce(jsonb_object_agg(n, v_now -> n), '{}') from jsonb_object_keys(v_fields) n where v_now ? n)));
end $$;
create function life.corrected_appointment(r life.proposal_revision, p_change jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_start text := coalesce(p_change ->> 'start', r.content ->> 'start');
  v_end   text := case when p_change ? 'end' then p_change ->> 'end' else r.content ->> 'end' end;
  k       text;
begin
  foreach k in array '{scope,notice_to_others,occurrence}'::text[] loop
    if p_change ? k then return ops.issue(jsonb_build_array('changes', 'change', k), 'issue.not_allowed'); end if;
  end loop;
  if p_change ->> 'target' is not null then return ops.issue('["changes", "change", "target"]', 'issue.target_not_allowed'); end if;
  -- An end that the person did not name leaves with the kind of the start: a day has no end at a time.
  if not p_change ? 'end' and (v_end like '%T%') <> (v_start like '%T%') then v_end := null; end if;
  if v_end is not null and ((v_end like '%T%') <> (v_start like '%T%') or v_start is null or case when v_end like '%T%' then v_end::timestamptz <= v_start::timestamptz else v_end::date < v_start::date end) then
    return ops.issue('["changes", "change", "end"]', 'issue.out_of_range');
  end if;
  return jsonb_build_object('outcome', 'done', 'title', coalesce(p_change ->> 'text', r.title), 'content', r.content || jsonb_build_object('start', v_start, 'end', v_end)
    || case when p_change ? 'zone' then jsonb_build_object('zone', p_change -> 'zone', 'zone_assumed', false) else '{}' end);
end $$;

create function life.correct_proposal(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_changes constant jsonb := p -> 'changes';
  v_takes   constant text := case q.kind when 'entry' then 'entry' when 'task' then 'entry' when 'writeback_list' then 'left_out' when 'rule' then null else 'change' end;
  v_old     constant integer := r.revision_no;
  v_left    integer[];
  v_numbers integer[];
  v_answer  jsonb;
  v_no      integer;
begin
  if q.state = 'approved' and q.kind not in ('entry', 'rule') then
    -- Two versions of one change must never reach a provider (Proposals, rule 8).
    if q.kind = 'writeback_list' or not exists (select 1 from life.approved_change c where c.proposal_id = q.proposal_id and 'correct' = any (life.change_decisions(c, true, true, false, ops.clock_now()))) then
      return ops.issue('["decision"]', 'issue.not_allowed');
    end if;
  elsif q.state <> 'proposed' then
    return life.stale_proposal(q, null);
  end if;
  if v_changes is null and p ->> 'concerns_health_of' is null then return ops.issue('["changes"]', 'issue.missing'); end if;
  if v_changes is not null and (v_takes is null or not v_changes ? v_takes) then return ops.issue('["changes"]', 'issue.not_allowed'); end if;
  if q.kind in ('calendar_move', 'calendar_change', 'task_move', 'task_change') then return ops.issue('["decision"]', 'issue.target_not_allowed'); end if;
  if p ->> 'concerns_health_of' is not null then
    v_answer := life.mark_proposal(q, r, (p ->> 'concerns_health_of')::uuid, p_receipt, p_operation);
    if v_answer is not null then return v_answer; end if;
    select * into strict q from life.proposal x where x.proposal_id = q.proposal_id;
  end if;

  if v_takes = 'left_out' then
    v_left := array(select distinct x::integer from jsonb_array_elements_text(v_changes -> 'left_out') x);
    v_numbers := array(select i.item_no from life.proposal_item i where i.proposal_id = q.proposal_id and i.revision_no = v_old order by i.item_no);
    if not v_left <@ v_numbers then return ops.issue('["changes", "left_out"]', 'issue.not_allowed'); end if;
    if v_numbers <@ v_left then return ops.issue('["changes", "left_out"]', 'issue.out_of_range'); end if;
  elsif v_changes is not null then
    v_answer := case v_takes when 'entry' then life.corrected_entry(q, r, v_changes -> 'entry') else life.corrected_appointment(r, v_changes -> 'change') end;
    if v_answer ->> 'outcome' <> 'done' then return v_answer; end if;
    r.title := v_answer ->> 'title';
    r.content := v_answer -> 'content';
  elsif q.entry_type = 'change' and r.content #>> '{record,id}' is not null then
    -- Only the marker was set, and it made the next version of the record.
    r.content := jsonb_set(r.content, '{record,version}', (select to_jsonb(f.row_version) from life.find_record(r.content #>> '{record,kind}', r.content #>> '{record,id}') f));
  end if;
  v_no := life.add_revision(q.proposal_id, r.title, r.content, null);
  insert into life.proposal_item (tenant_id, proposal_id, revision_no, item_no, writeback_kind, object_kind, object_id, object_ref, record_version, waiting_since, content)
  select i.tenant_id, i.proposal_id, v_no, i.item_no, i.writeback_kind, i.object_kind, i.object_id, i.object_ref, i.record_version, i.waiting_since, i.content from life.proposal_item i
  where i.proposal_id = q.proposal_id and i.revision_no = v_old and i.item_no <> all (v_left);
  perform life.note_decision(q.proposal_id, v_old, 'correct', null, p ->> 'reason', p_receipt);
  perform life.move_proposal(q.proposal_id, 'proposed', v_no, 'proposal.corrected');
  return '{"outcome": "done"}';
end $$;

-- Ends a proposal, or only the correction of one that a person approved before. Then the approved revision counts again.
create function life.reject_proposal(q life.proposal, r life.proposal_revision, p jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_decision constant text := p ->> 'decision';
  v_before   constant integer := life.approved_revision(q.proposal_id);
begin
  if q.state <> 'proposed' then return life.stale_proposal(q, null); end if;
  if (v_decision = 'decline') <> (q.kind = 'appointment' and v_before is null) then return ops.issue('["decision"]', 'issue.not_allowed'); end if;
  perform life.note_decision(q.proposal_id, r.revision_no, v_decision, null, p ->> 'reason', p_receipt);
  perform life.move_proposal(q.proposal_id, case when v_before is not null then 'approved' when v_decision = 'decline' then 'declined' else 'rejected' end, v_before,
    case v_decision when 'decline' then 'proposal.declined' else 'proposal.rejected' end);
  return '{"outcome": "done"}';
end $$;

------------------------------------------------------------------------------------------------------------------------
-- check, retry, withdraw and close
------------------------------------------------------------------------------------------------------------------------

-- All named items take the decision, or none. The refusal names those that prevent it.
create function life.decide_changes(q life.proposal, p jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_decision constant text := p ->> 'decision';
  v_list     constant boolean := q.kind = 'writeback_list';
  v_revision constant integer := life.approved_revision(q.proposal_id);
  v_persons  constant uuid[] := ops.marker_key(q.health_subject_id, q.health_also);
  v_now      constant timestamptz := ops.clock_now();
  v_numbers  integer[];
  v_effects  uuid[];
  v_issues   jsonb;
  v_text     boolean;
  v_old      jsonb;
  v_no       integer;
begin
  if q.kind in ('entry', 'rule') or q.state = 'proposed' or v_revision is null then return ops.issue('["decision"]', 'issue.not_allowed'); end if;
  if p ->> 'keep' is not null then return ops.issue('["keep"]', 'issue.not_allowed'); end if;                        -- it comes with the calendar, in part D
  if not v_list and p ? 'items' then return ops.issue('["items"]', 'issue.not_allowed'); end if;
  if v_list and not p ? 'items' and v_decision <> 'withdraw' then return ops.issue('["items"]', 'issue.item_required'); end if;
  with change as materialized (
    select c.item_no, c.effect_id, c.ended_at, c.state, c.outcome, life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries') as old,
      r.made_under = v_persons as same_marker, life.change_decisions(c, false, true, false, v_now) as allowed
    from life.approved_change c join life.proposal_revision r on r.proposal_id = c.proposal_id and r.revision_no = c.revision_no
    left join life.proposal_item i on i.proposal_id = c.proposal_id and i.revision_no = c.revision_no and i.item_no = c.item_no where c.proposal_id = q.proposal_id
  ), named as (
    select distinct on (n.no) n.no, n.place, c.*, coalesce(v_decision = any (c.allowed), false) as fits from (
      select x.value::integer as no, x.ordinality - 1 as place from jsonb_array_elements_text(p -> 'items') with ordinality x
      union all select c.item_no, null from change c where not p ? 'items' and (not v_list or v_decision = any (c.allowed))) n
    left join change c on c.item_no = n.no order by n.no, n.place)
  select array_agg(n.no order by n.no), array_agg(n.effect_id order by n.effect_id),
    jsonb_agg(jsonb_build_object('path', case when v_list then jsonb_build_array('items', n.place) else '["decision"]' end, 'reason',
      case when v_decision = 'retry' and n.ended_at is null and n.state in ('failed', 'uncertain') then 'issue.check_needed' else 'issue.not_allowed' end) order by n.no) filter (where not n.fits),
    bool_or(v_decision = 'retry' and not n.same_marker), jsonb_agg(n.no order by n.no) filter (where v_decision = 'retry' and n.old)
  into v_numbers, v_effects, v_issues, v_text, v_old from named n;
  if v_numbers is null then return ops.issue('["decision"]', 'issue.not_allowed'); end if;
  if v_issues is not null then return jsonb_build_object('outcome', 'invalid', 'issues', v_issues); end if;
  if v_text then return life.stale_proposal(q, 'text_needed'); end if;
  if v_old is not null then return life.stale_proposal(q, 'record_changed', case when v_list then jsonb_build_object('items', v_old) else '{}' end); end if;

  v_no := life.note_decision(q.proposal_id, v_revision, v_decision, case when v_list then v_numbers end, p ->> 'reason', p_receipt);
  if v_decision = 'check' then
    insert into life.effect_check (tenant_id, effect_id, check_no, receipt_id)
    select access.ctx_tenant(), e, (select coalesce(max(k.check_no), 0) + 1 from life.effect_check k where k.effect_id = e), p_receipt from unnest(v_effects) e;
  elsif v_decision = 'retry' then
    insert into life.effect (tenant_id, external_target_id, proposal_id, revision_no, item_no, attempt_no, writeback_kind, before_state, attempted_action, receipt_id)
    select f.tenant_id, f.external_target_id, f.proposal_id, f.revision_no, f.item_no, f.attempt_no + 1, f.writeback_kind, f.before_state, f.attempted_action, p_receipt
    from life.effect f where f.effect_id = any (v_effects);
  else
    perform life.end_changes(v_effects, case v_decision when 'withdraw' then 'withdrawn' else 'closed' end, v_no, p_receipt);
  end if;
  -- A check changes nothing that anybody would read in the log of the day.
  perform life.move_proposal(q.proposal_id, life.state_of_changes(q.proposal_id), null, case v_decision when 'withdraw' then 'proposal.withdrawn' when 'close' then 'proposal.closed' end);
  return '{"outcome": "done"}';
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The route
------------------------------------------------------------------------------------------------------------------------

-- A receipt holds identifiers. The titles of the changes that the decision ended are read each time.
create function life.decision_answer(p_kept jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_kept || jsonb_build_object('ended_changes', life.ended_by((p_kept ->> 'receipt_id')::uuid))
$$;

create function api.decide_proposal(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'decide_proposal';
  v_decision constant text := p ->> 'decision';
  v_receipt  constant uuid := gen_random_uuid();
  v_answer   jsonb;
  q          life.proposal;
  r          life.proposal_revision;
begin
  perform access.require_route('rest:decideProposal');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return jsonb_set(v_answer, '{data}', life.decision_answer(v_answer -> 'data')); end if;
  select * into q from life.proposal x where x.proposal_id::text = p ->> 'id';
  if not found or life.proposal_hidden(q) then return '{"outcome": "not_found"}'; end if;
  perform life.lock_named(q.proposal_id, (p ->> 'revision')::integer);
  select * into q from life.proposal x where x.proposal_id = q.proposal_id for update;
  if not found then return ops.not_changeable(c_operation, 'proposal'); end if;
  if q.current_revision_no <> (p ->> 'revision')::integer then return life.stale_proposal(q, 'newer_revision'); end if;
  if v_decision in ('approve', 'correct', 'reject', 'decline') and (q.state = 'dropped' or q.state = 'proposed' and q.expires_at <= ops.clock_now()) then
    return life.stale_proposal(q, 'dropped');
  end if;
  select * into strict r from life.proposal_revision x where x.proposal_id = q.proposal_id and x.revision_no = q.current_revision_no;
  -- A refusal that comes late leaves nothing behind, neither a marker nor a statement.
  begin
    v_answer := case when v_decision = 'approve' then life.approve_proposal(q, r, p, v_receipt, c_operation) when v_decision = 'correct' then life.correct_proposal(q, r, p, v_receipt, c_operation)
      when v_decision in ('reject', 'decline') then life.reject_proposal(q, r, p, v_receipt) else life.decide_changes(q, p, v_receipt) end;
    if v_answer ->> 'outcome' <> 'done' then raise exception 'the decision is refused' using errcode = 'AD409', detail = v_answer::text; end if;
  exception when sqlstate 'AD409' then
    get stacked diagnostics v_answer = pg_exception_detail;
    return case v_answer ->> 'outcome' when 'denied' then ops.not_changeable(c_operation, 'proposal') else v_answer end;
  end;
  select * into strict q from life.proposal x where x.proposal_id = q.proposal_id;
  perform ops.audit(c_operation, 'proposal', q.proposal_id, 'committed', v_decision, q.health_subject_id);
  v_answer := ops.keep_receipt(c_operation, p, v_receipt, 'committed', jsonb_build_object('proposal_id', q.proposal_id, 'row_version', q.row_version, 'revision', q.current_revision_no, 'decision', v_decision,
    'stage', (select s.stage from life.proposal_states(ops.clock_now(), array[q.proposal_id]) s), 'became', v_answer -> 'became', 'event', v_answer -> 'event',
    'only_task_changes', false, 'difference_open', false), q.health_subject_id);
  return jsonb_set(v_answer, '{data}', life.decision_answer(v_answer -> 'data'));
end $$;
grant execute on function api.decide_proposal(jsonb) to aidar_app;

do $$
declare f text;
begin
  foreach f in array '{change_open_item,add_revision,note_decision,move_proposal,end_changes,state_of_changes,ended_by,stale_proposal,refusal_of_record,missing_fields,lock_named,mark_proposal,approve_entry,approve_change,approve_rule,approve_appointment,approve_proposal,entry_title,corrected_entry,corrected_appointment,correct_proposal,reject_proposal,decide_changes,decision_answer}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_app';
  end loop;
end $$;
drop function ops.swap_text(regprocedure, text, text);
