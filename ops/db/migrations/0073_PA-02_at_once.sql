-- PA-02 part C: what a person says in an AI client, the three switches, and what counts at once (Data Design 09, An entry that
-- starts in an AI client, rules 1 to 12; API 04, PUT /clients/{id}/entry-switches; API 05A, counted_at_once). BRD KNOW-08.
-- The tool propose_entry itself comes with KD-09: its scope, its limit of 50 a day and its fields.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) / length(p_was) <> 1 then raise exception '% does not hold this text once: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

grant create on schema access to aidar_ctx;
set local role aidar_ctx;
-- An own client, also one whose access has ended. Its access cannot end before this transaction does.
create function access.hold_client(p_client text) returns table (client_grant_id uuid, ended boolean, may_search boolean)
language sql volatile security definer set search_path = pg_catalog, access, pg_temp as $$
  select g.client_grant_id, g.revoked_at is not null, 'aidar.search' = any (g.scopes) from access.client_grant g
  where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_grant_id::text = p_client and g.connected_at is not null for share
$$;
-- The name of the client through which a thing was said. Whoever may read the thing sees the name, also another member.
create function access.client_name(p_client uuid) returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select g.client_name from access.client_grant g where g.tenant_id = access.ctx_tenant() and g.client_grant_id = p_client
$$;
-- What api.list_clients answered until now. The route adds the switches and the counts, read with the rights of the person.
create function access.connected_clients() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, access, pg_temp as $$
begin
  perform access.require_route('rest:listClients');
  return access.read_frame(jsonb_build_object('clients', (
    select coalesce(jsonb_agg(jsonb_build_object('id', g.client_grant_id, 'name', g.client_name, 'address', g.client_address,
        'identified_by', g.identified_by, 'only_this_device', g.only_this_device, 'scopes', g.scopes,
        'health', access.health_access(g.health_read_subject_ids, g.health_write_subject_ids),
        'connected_at', g.connected_at, 'last_used_at', g.last_used_at)
      order by g.connected_at desc, g.client_grant_id), '[]')
    from access.client_grant g
    where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.connected_at is not null and g.revoked_at is null),
    'writers', access.writers()));
end $$;
revoke execute on function access.hold_client(text), access.client_name(uuid), access.connected_clients() from public;
grant execute on function access.hold_client(text), access.client_name(uuid), access.connected_clients() to aidar_app;
drop function api.list_clients(jsonb);
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The switches
------------------------------------------------------------------------------------------------------------------------

alter table ops.config drop constraint config_check2;                                  -- entry.becomes_record, which no row ever held
alter table ops.config add constraint config_entry_switch check (key !~ '^entry\.' or
  key in ('entry.fact.enabled', 'entry.date.enabled', 'entry.open_item.enabled') and account_id is not null and device_class is null and scope_ref is not null and health_subject_id is null);
-- A switch belongs to one signed-in person. No client, device or job writes one, whatever else it may write here.
create policy entry_switch_insert on ops.config as restrictive for insert to aidar_app
  with check (key !~ '^entry\.' or (select access.ctx_kind()) = 'user' and account_id = (select access.ctx_actor()));
create policy entry_switch_update on ops.config as restrictive for update to aidar_app
  using (key !~ '^entry\.' or (select access.ctx_kind()) = 'user' and account_id = (select access.ctx_actor()))
  with check (key !~ '^entry\.' or (select access.ctx_kind()) = 'user' and account_id = (select access.ctx_actor()));

create function ops.entry_switch(p_client uuid, p_kind text) returns ops.config
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select c from ops.config c where c.tenant_id = access.ctx_tenant() and c.account_id = access.ctx_actor() and c.scope_ref = p_client::text and c.key = 'entry.' || p_kind || '.enabled'
$$;

-- p: request_key, fingerprint, client, kind, on, expected_version (0 while it was never set)
create function api.set_entry_switch(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'set_entry_switch';
  v_on     constant boolean := (p ->> 'on')::boolean;
  v_answer jsonb;
  v_was    boolean;
  g        record;
  s        ops.config;
begin
  perform access.require_route('rest:setEntrySwitch');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return v_answer; end if;
  select * into g from access.hold_client(p ->> 'client');
  if not found then return '{"outcome": "not_found"}'; end if;
  if g.ended then return ops.issue('["id"]', 'issue.client_ended'); end if;
  if v_on and not g.may_search then return ops.issue('["on"]', 'issue.search_needed'); end if;
  perform pg_advisory_xact_lock(hashtextextended('entry_switch/' || g.client_grant_id, 0));
  s := ops.entry_switch(g.client_grant_id, p ->> 'kind');
  v_was := coalesce(s.value = 'true', false);
  if coalesce(s.row_version, 0) <> (p ->> 'expected_version')::integer then
    return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', coalesce(s.row_version, 0), 'fields', jsonb_build_object('on', v_was)));
  end if;
  if s.config_id is null then
    insert into ops.config (tenant_id, account_id, key, scope_ref, value) values (access.ctx_tenant(), access.ctx_actor(), 'entry.' || (p ->> 'kind') || '.enabled', g.client_grant_id::text, to_jsonb(v_on))
    returning * into s;
  else
    update ops.config x set value = to_jsonb(v_on), row_version = x.row_version + 1, updated_at = case when v_on = v_was then x.updated_at else ops.clock_now() end
    where x.tenant_id = s.tenant_id and x.config_id = s.config_id returning * into strict s;
  end if;
  perform ops.audit(c_operation, 'client_grant', g.client_grant_id, 'committed', (p ->> 'kind') || case when v_on then '_on' else '_off' end);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('client', g.client_grant_id, 'kind', p ->> 'kind', 'on', v_on, 'version', s.row_version));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What was said, and is not yet the person's own
------------------------------------------------------------------------------------------------------------------------

-- The client through which a record was said, until the person corrects or confirms it, or a document says the same.
create function life.said_through(p_kind text, p_id uuid) returns uuid
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select s.reported_through from life.record_version v join source.evidence s on s.evidence_id = v.evidence_id
  where v.record_kind = p_kind and v.record_id = p_id and s.reported_through is not null and not exists (
    select 1 from life.record_version l left join source.evidence e on e.evidence_id = l.evidence_id
    where l.record_kind = p_kind and l.record_id = p_id and l.version_no > v.version_no
      and (l.actor_kind = 'user' and l.action in ('corrected', 'confirmed') or e.kind <> 'user_statement'))
  order by v.version_no desc limit 1
$$;
create function life.confirm_item(p_item uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_version integer;
begin
  update life.obligation x set row_version = x.row_version + 1 where x.obligation_id = p_item returning x.row_version into strict v_version;
  perform life.keep_item(p_item, 'confirmed', null, p_evidence, p_receipt);
  perform life.say_change(p_item, 'confirmed', ops.clock_now(), p_operation);
  return v_version;
end $$;

select ops.swap_text('life.item_row(uuid, timestamptz)', $q$'said_through', null, 'next_action', case when v_action$q$,
  $q$'said_through', access.client_name(life.said_through('deadline', o.obligation_id)), 'next_action', case when v_action$q$);
select ops.swap_text('life.item_steps(uuid)', $q$'confirm', jsonb_build_object('allowed', false)$q$,
  $q$'confirm', jsonb_build_object('allowed', s.may and s.state <> 'withdrawn' and life.said_through('deadline', p_item) is not null)$q$);
select ops.swap_text('life.change_open_item(uuid, integer, text, jsonb, uuid, text)', x.was, x.now) from (values
  ($q$  -- An item that was said in an AI client counts at once from part C of this step on. Until then there is nothing to confirm.
  if p_action = 'confirm' or o.kind$q$, $q$  if p_action = 'confirm' and life.said_through('deadline', p_item) is null or o.kind$q$),
  ($q$  elsif p_action = 'reopen' then
    if v_open$q$, $q$  elsif p_action = 'confirm' then
    v_version := life.confirm_item(p_item, life.item_statement(p_item), p_receipt, p_operation);
  elsif p_action = 'reopen' then
    if v_open$q$),
  ($q$when 'reopen' then 'reopened' else$q$, $q$when 'reopen' then 'reopened' when 'confirm' then 'confirmed' else$q$)) x (was, now);

-- The same mark for every list that names an item: Home, one list of it, the changes, the outcomes of a day and search_records.
-- It is left out for everything else, so that no reader takes a missing mark for a verified item without looking.
create function life.said_mark(p_kind text, p_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select jsonb_build_object('said_through', access.client_name(s.client)) from (select life.said_through('deadline', p_id) as client) s
    where p_kind = 'obligation' and s.client is not null), '{}')
$$;
grant execute on function life.said_mark(text, uuid) to aidar_app;
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$'waiting_party', r.party);$q$, $q$'waiting_party', r.party) || life.said_mark(p_kind, p_id);$q$);
select ops.swap_text('report.found_json(text, uuid, text[], timestamptz, timestamptz, text)', $q$  return jsonb_build_object('record',$q$, $q$  return life.said_mark(p_kind, p_id) || jsonb_build_object('record',$q$);
select ops.swap_text('report.outcomes(timestamptz, text, integer)', $q$'next_action', d.item -> 'next_action')$q$, $q$'next_action', d.item -> 'next_action') || life.said_mark(p.object_kind, p.object_id)$q$);
select ops.swap_text('report.change_rows(uuid[], timestamptz, text, report.brief)', $q$      'next_action', e -> 'next_action')
$q$, $q$      'next_action', e -> 'next_action') || life.said_mark('obligation', (e ->> 'record_id')::uuid)
$q$);

-- A line of the Daily Log about such an item names the client, and is reported and not evidenced.
select ops.swap_text('report.entry_json(report.daily_log)', x.was, x.now) from (values
  (e'  v_ids    jsonb;\n', e'  v_ids    jsonb;\n  v_said   text;\n'),
  ($q$  return jsonb_build_object('id', l.log_id,$q$, $q$  select access.client_name(s.reported_through) into v_said from life.record_version v join source.evidence s on s.evidence_id = v.evidence_id
  where l.object_kind = 'obligation' and v.record_kind = 'deadline' and v.record_id = l.object_id and v.version_no = l.material_revision;
  return jsonb_build_object('id', l.log_id,$q$),
  ($q$when l.certainty = 'reported' then$q$, $q$when v_said is not null then jsonb_build_object('kind', 'through_client', 'name', v_said)
                   when l.certainty = 'reported' then$q$),
  ($q$'certainty', l.certainty,$q$, $q$'certainty', case when v_said is not null then 'reported' else l.certainty end,$q$)) x (was, now);

------------------------------------------------------------------------------------------------------------------------
-- A proposal that starts in an AI client
------------------------------------------------------------------------------------------------------------------------

-- One proposal with its first revision, or the next revision of one that the same client sent and that still waits. Null when
-- p_replaces names no such proposal. The statement is the evidence of its revision, and it says through which client it came.
create function life.say_proposal(p_kind text, p_entry text, p_title text, p_content jsonb, p_persons uuid[], p_replaces uuid, p_receipt uuid) returns life.proposal
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_marker   constant uuid[] := ops.marker_key(null, p_persons);
  v_evidence uuid := gen_random_uuid();
  v_id       uuid := coalesce(p_replaces, gen_random_uuid());
  q          life.proposal;
begin
  if p_replaces is not null then
    select * into q from life.proposal x where x.proposal_id = p_replaces and x.state = 'proposed' and x.kind = p_kind and x.entry_type is not distinct from p_entry
      and ops.marker_key(x.health_subject_id, x.health_also) = c_marker and exists (select 1 from life.proposal_revision r join source.evidence e on e.evidence_id = r.evidence_id
        where r.proposal_id = x.proposal_id and e.reported_through = access.ctx_principal()) for update;
    if not found then return null; end if;
  end if;
  insert into source.evidence (tenant_id, evidence_id, kind, stated_by, source_at, reported_through, written_for, health_subject_id, health_also)
  values (access.ctx_tenant(), v_evidence, 'user_statement', access.ctx_actor(), ops.clock_now(), case when access.ctx_kind() = 'client' then access.ctx_principal() end, v_id, c_marker[1], nullif(c_marker[2:], '{}'));
  if p_replaces is null then
    insert into life.proposal (tenant_id, proposal_id, kind, entry_type, changes_provider, owner_account_id, created_by_receipt, health_subject_id, health_also)
    values (access.ctx_tenant(), v_id, p_kind, p_entry, p_kind in ('calendar_change', 'task_change'), case when p_kind in ('entry', 'rule') then access.ctx_actor() end, p_receipt, c_marker[1], nullif(c_marker[2:], '{}'))
    returning * into strict q;
    perform life.add_revision(q.proposal_id, p_title, p_content, v_evidence);
  else
    perform life.move_proposal(q.proposal_id, 'proposed', life.add_revision(q.proposal_id, p_title, p_content, v_evidence), 'proposal.corrected');
    select * into strict q from life.proposal x where x.proposal_id = p_replaces;
  end if;
  return q;
end $$;

-- True when something that the caller may read has this name or one like it, whatever its date and its state are. A record that
-- was withdrawn does not count, and neither does one whose sources are out of reach, because the answer would name it.
create function life.is_known(p_title text) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with n as materialized (select life.plain_name(p_title) as name, life.name_threshold() as threshold),
  held (kind, id, name) as (
    select 'event', e.event_id, v.title from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.state <> 'withdrawn'
    union all select 'deadline', o.obligation_id, o.title from life.item o where o.state <> 'withdrawn' and o.kind <> 'writeback'
    union all select 'fact', x.expense_id, x.description from life.expense x where x.state <> 'withdrawn'
    union all select 'fact', x.contact_id, x.name from life.contact x where x.state <> 'withdrawn'
    union all select 'fact', x.membership_plan_id, y from life.membership_plan x cross join unnest(array[x.program, x.issuer || ' ' || x.program]) y where x.state <> 'withdrawn'
    union all select 'fact', x.reward_statement_id, x.program from life.reward_statement x where x.state <> 'withdrawn'
    union all select 'fact', x.contract_id, y from life.contract x cross join unnest(array[x.counterparty, x.subject_matter]) y where x.state <> 'withdrawn'
    union all select 'fact', x.invoice_id, x.counterparty from life.invoice x where x.state <> 'withdrawn'
    union all select 'fact', x.vehicle_id, concat_ws(' ', x.make, x.model) from life.vehicle x where x.state <> 'withdrawn'
    union all select 'fact', x.trip_id, y from life.trip x cross join unnest(array[x.purpose, x.destination]) y where x.state <> 'withdrawn'
    union all select 'fact', x.node_id, y from knowledge.node_version x cross join unnest(x.label || x.aliases) y
  ), alike as materialized (select h.kind, h.id from held h, n where life.alike(life.plain_name(h.name), n.name, n.threshold) is not null)
  select exists (select 1 from alike a where a.kind = 'fact' or a.kind = 'event' and not life.event_withheld(a.id) or a.kind = 'deadline' and not life.item_withheld(a.id))
$$;

-- Why an entry waits although the switch of its kind is on: the first condition of Data Design 09, rule 12, that does not hold.
create function life.waits_because(p jsonb, p_fields jsonb) returns text
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
begin
  return case
    when coalesce(p_fields ->> 'type', 'contact') not in ('identity_document', 'warranty', 'return', 'birthday', 'contact') then 'not_covered'
    when p ->> 'replaces' is not null or p_fields ? 'case' then 'changes_record'
    when p ->> 'about_health' is distinct from 'no' or coalesce(p -> 'persons', '[]') <> '[]' or (p #>> '{words,health}')::boolean is not false then 'health'
    when p_fields ? 'amount' or (p #>> '{words,amount}')::boolean is not false then 'amount'
    when (p #>> '{words,completion_rule_or_calendar}')::boolean is not false then 'completion_rule_or_calendar'
    when p_fields ? 'repeats' then 'repeats'
    when not p_fields ? 'what' or (p ->> 'own_words')::boolean is not true or life.refuse_entry('deadline', p_fields, '{}') is not null then 'missing_field'
    when life.is_known(p_fields ->> 'what') then 'similar' end;
end $$;

grant update (waits_because) on life.proposal to aidar_app;
-- p: entry (the type), fields (what was said, in the form of the sheet), persons (whose health), about_health, own_words (the client
-- says that these are the words of the person, and sent no evidence), replaces, words (what the fixed lists found in it: health,
-- amount, completion_rule_or_calendar). The answer is held or committed, with the proposal and, when it counts, what it became.
create function life.say_entry(p jsonb, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_entry   constant text := p ->> 'entry';
  v_fields  constant jsonb := jsonb_strip_nulls(coalesce(p -> 'fields', '{}'));
  v_switch  constant text := case when v_entry = 'deadline' then case when v_fields ? 'due' then 'date' else 'open_item' end end;
  v_because text;
  v_record  jsonb;
  q         life.proposal;
  s         ops.config;
begin
  q := life.say_proposal('entry', v_entry, life.entry_title(v_entry, v_fields, 'Entry'), jsonb_build_object('fields', v_fields),
    array(select x::uuid from jsonb_array_elements_text(coalesce(p -> 'persons', '[]')) x), (p ->> 'replaces')::uuid, p_receipt);
  if q.proposal_id is null then return '{"outcome": "not_found"}'; end if;
  if v_switch is not null and access.ctx_kind() = 'client' then s := ops.entry_switch(access.ctx_principal(), v_switch); end if;
  if s.value = 'true' then
    -- Two entries of one moment are compared with each other as well.
    perform pg_advisory_xact_lock(hashtextextended('said/' || access.ctx_tenant(), 0));
    v_because := life.waits_because(p, v_fields);
    if v_because is null then
      v_record := life.enter_record(v_entry, v_fields, '{}', null, (select r.evidence_id from life.proposal_revision r where r.proposal_id = q.proposal_id and r.revision_no = q.current_revision_no), p_receipt, p_operation);
      if v_record ? 'outcome' then v_because := 'missing_field'; end if;
    end if;
    update life.proposal x set waits_because = v_because, record_kind = case when v_because is null then v_entry end, record_id = case when v_because is null then (v_record ->> 'id')::uuid end
    where x.proposal_id = q.proposal_id;
  end if;
  if s.value = 'true' and v_because is null then
    perform life.note_decision(q.proposal_id, q.current_revision_no, 'approve', null, s.key || '/' || s.row_version, p_receipt);
    perform life.move_proposal(q.proposal_id, 'approved', null, null);                 -- the line of the record says it
    return jsonb_build_object('outcome', 'committed', 'proposal', q.proposal_id, 'revision', q.current_revision_no,
      'became', jsonb_build_object('kind', v_entry, 'id', v_record -> 'id', 'row_version', v_record -> 'row_version'));
  end if;
  if p ->> 'replaces' is null then perform report.log_change('proposal', q.proposal_id, q.row_version, 'proposal.proposed', ops.clock_now(), q.health_subject_id); end if;
  return jsonb_build_object('outcome', 'held', 'proposal', q.proposal_id, 'revision', q.current_revision_no);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What counted: a number for each client, and the list
------------------------------------------------------------------------------------------------------------------------

-- The own entries that counted without a confirmation, with the client and the moment. One whose record the person may no
-- longer read, or that was forgotten, is left out. Facts and notes join with KD-09.
create view life.counted_entry with (security_invoker = true) as
  select p.tenant_id, p.proposal_id, e.reported_through as client_grant_id, split_part(d.reason, '.', 2) as kind, d.decided_at as at, p.record_kind, o.obligation_id as record_id, o.row_version,
    o.title, o.state, life.local_day(o.due_on, o.due_at) as due_on, ops.marker_key(o.health_subject_id, o.health_also) as persons
  from life.proposal p join life.proposal_decision d on d.proposal_id = p.proposal_id and d.decision = 'approve' and d.actor_kind = 'client'
  join life.proposal_revision r on r.proposal_id = p.proposal_id and r.revision_no = d.revision_no join source.evidence e on e.evidence_id = r.evidence_id
  join life.item o on p.record_kind = 'deadline' and o.obligation_id = p.record_id
  where p.kind = 'entry';
grant select on life.counted_entry to aidar_app;

create function life.counted_row(c life.counted_entry) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('id', c.proposal_id, 'kind', c.kind, 'record', jsonb_build_object('kind', c.record_kind, 'id', c.record_id, 'row_version', c.row_version),
    'title', life.shown_title(c.record_kind, c.record_id, c.persons), 'value', case when c.persons = '{}' then c.due_on end,
    'said', jsonb_build_object('at', c.at, 'through', access.client_name(c.client_grant_id)),
    'state', case when c.state = 'withdrawn' then 'withdrawn' when life.said_through(c.record_kind, c.record_id) is not null then 'not_verified'
      when (select v.action from life.record_version v where v.record_kind = c.record_kind and v.record_id = c.record_id and v.actor_kind = 'user' and v.action in ('corrected', 'confirmed') order by v.version_no limit 1)
        = 'corrected' then 'corrected' else 'confirmed' end,
    'similar', case when c.state in ('open', 'waiting', 'pending_approval') then life.similar_items(c.title, c.record_id, c.persons) -> 0 end)
$$;

-- The three switches of a client and the number of its entries that counted.
create function life.at_once(p_client uuid, p_available boolean) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('entry_switches', jsonb_build_object('available', p_available) || jsonb_object_agg(k.kind,
      jsonb_build_object('on', coalesce(s.value = 'true', false), 'version', coalesce(s.row_version, 0), 'since', case when s.value = 'true' then s.updated_at end)),
    'counted', (select count(*) from life.counted_entry c where c.client_grant_id = p_client))
  from unnest('{fact,date,open_item}'::text[]) k (kind) cross join lateral ops.entry_switch(p_client, k.kind) s
$$;

create function api.list_clients(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare v_answer jsonb;
begin
  perform access.require_route('rest:listClients');
  v_answer := access.connected_clients();
  return jsonb_set(v_answer, '{data,clients}', (select coalesce(jsonb_agg(c.one || life.at_once((c.one ->> 'id')::uuid, c.one -> 'scopes' ? 'aidar.search') order by c.n), '[]')
    from jsonb_array_elements(v_answer #> '{data,clients}') with ordinality c (one, n)));
end $$;

select ops.swap_text('api.activity(jsonb)', $q$      order by r.committed_at desc, r.receipt_id desc limit c_page + 1) h;
  else
$q$, $q$      order by r.committed_at desc, r.receipt_id desc limit c_page + 1) h;
  elsif v_group = 'counted_at_once' then
    select jsonb_agg(jsonb_build_object('row', life.counted_row(h.c), 'at', (h.c).at, 'id', (h.c).proposal_id) order by h.n) into v_hits from (
      select c, row_number() over (order by c.at desc, c.proposal_id desc) as n from life.counted_entry c
      where (c.at, c.proposal_id) < (v_time, v_id) and c.at < v_end and (p ->> 'client' is null or c.client_grant_id::text = p ->> 'client')
      order by n limit c_page + 1) h;
  else
$q$);

grant execute on function ops.entry_switch(uuid, text), api.set_entry_switch(jsonb), api.list_clients(jsonb), life.said_through(text, uuid), life.confirm_item(uuid, uuid, uuid, text),
  life.say_proposal(text, text, text, jsonb, uuid[], uuid, uuid), life.is_known(text), life.waits_because(jsonb, jsonb), life.say_entry(jsonb, uuid, text), life.counted_row(life.counted_entry),
  life.at_once(uuid, boolean) to aidar_app;
drop function ops.swap_text(regprocedure, text, text);
