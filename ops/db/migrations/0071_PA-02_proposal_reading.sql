-- PA-02 part C: GET /proposals and GET /proposals/{id} (API 05A and 05B; Data Design 09, Proposals, revisions and lists; An
-- entry that starts in an AI client; A calendar or task change).

------------------------------------------------------------------------------------------------------------------------
-- The typed fields of an entry, as the sheet has them
------------------------------------------------------------------------------------------------------------------------

-- The fields of each kind in the order of the sheet. A mark stands behind one that the sheet requires. One list with
-- recordFields of the contract, and a test compares them.
create function life.sheet_fields(p_kind text) returns table (place integer, field text, required boolean)
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select w.n::integer, rtrim(w.x, '!'), w.x like '%!' from regexp_split_to_table(case
    when p_kind in ('event', 'decision', 'review', 'experience') then 'what! when person service note case case_part'
    when p_kind = 'case' then 'what! when person service note'
    when p_kind = 'case_experience' then 'case! procedure lead_times lessons warnings triggers re_verify_on'
    when p_kind = 'deadline' then 'what! type due person remind_on amount case repeats'
    when p_kind = 'expense' then 'what! on! amount! tax paid_by service case'
    when p_kind = 'odometer' then 'vehicle! km! on!'
    when p_kind = 'points_balance' then 'program! holder balance! unit! as_of! tier reference expiries'
    when p_kind = 'membership' then 'issuer! program! holder category tier fee renews_on expires_on how_to_cancel reference'
    when p_kind = 'contact' then 'name! relation birthday keep_in_touch telephone mail'
    when p_kind = 'contract' then 'counterparty! what starts_on ends_on rate notice_period signed'
    when p_kind = 'invoice' then 'counterparty! number issued_on! due_on amount! tax contract'
    when p_kind = 'vehicle' then 'make! model! year tag'
    when p_kind = 'trip_purpose' then 'trip! purpose! class!' end, ' ') with ordinality w (x, n)
$$;

-- The words of a record, or the neutral ones in their place.
create function life.title_of(p_title text, p_persons uuid[]) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_persons <> '{}' then '{"neutral_key": "title.health_follow_up"}' when p_title is null then '{"neutral_key": "title.source_unavailable"}' else jsonb_build_object('text', p_title) end::jsonb
$$;
create function life.shown_title(p_kind text, p_id uuid, p_persons uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_kind = 'deadline' then (select w.title from life.item_words(p_id) w)
    when p_kind in ('event', 'case') and life.event_withheld(p_id) then life.title_of(null, p_persons) else life.title_of(life.record_title(p_kind, p_id), p_persons) end
$$;
-- A record that a field names, as a link to its page.
create function life.named_record(p_kind text, p_id text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('record', jsonb_build_object('kind', p_kind, 'id', f.id, 'title', life.shown_title(p_kind, f.id, f.persons))) from life.find_record(p_kind, p_id) f
$$;

-- One typed value as a page shows it. Null: it was not said.
create function life.field_value(p_field text, p_fields jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case
    when nullif(v.x, 'null') is null then null
    when p_field in ('when', 'due', 'on', 'remind_on', 're_verify_on', 'as_of', 'renews_on', 'expires_on', 'starts_on', 'ends_on', 'issued_on', 'due_on', 'done_on', 'closed_on', 'checked_on', 'waiting_since', 'next_review_on')
      then case when v.t like '%T%' then jsonb_build_object('at', v.x) else jsonb_build_object('on', v.x) end
    when p_field in ('type', 'case_part', 'class', 'signed', 'state', 'priority', 'result', 'side') then jsonb_build_object('word', v.x)
    when p_field = 'service' then jsonb_build_object('service', v.x)
    when p_field in ('amount', 'fee', 'rate') then jsonb_build_object('amount', v.x ->> 'amount', 'currency', v.x -> 'currency')
    when p_field = 'tax' then jsonb_build_object('amount', v.t, 'currency', p_fields #> '{amount,currency}')
    when p_field = 'km' then jsonb_build_object('number', v.t, 'unit', 'km')
    when p_field = 'balance' then jsonb_build_object('number', v.t, 'unit', p_fields -> 'unit')
    when p_field = 'year' then jsonb_build_object('text', v.t)
    when p_field = 'birthday' then jsonb_build_object('birthday', jsonb_build_object('month', v.x -> 'month', 'day', v.x -> 'day', 'year', v.x -> 'year'))
    when p_field = 'repeats' then jsonb_build_object('repeats', v.x)
    when p_field in ('expiries', 'triggers') then jsonb_build_object('rows', (
      select jsonb_agg(jsonb_build_object('text', e.x -> 'words', 'amount', e.x -> 'amount', 'on', e.x -> 'on') order by e.n) from jsonb_array_elements(v.x) with ordinality e (x, n)))
    when p_field = 'person' then (select jsonb_build_object('record', jsonb_build_object('kind', 'person', 'id', s.subject_id, 'title', jsonb_build_object('text', s.display_alias)))
      from access.subject s where s.subject_id::text = v.t)
    when p_field in ('case', 'vehicle', 'contract', 'trip') then life.named_record(case p_field when 'trip' then 'trip_purpose' else p_field end, v.t)
    when p_field = 'value' then jsonb_build_object('number', v.t, 'unit', p_fields -> 'unit')
    when jsonb_typeof(v.x) = 'boolean' then jsonb_build_object('yes', v.x)
    else jsonb_build_object('text', v.t) end
  from (select p_fields -> p_field as x, p_fields ->> p_field as t) v
$$;
-- What the record holds now, by the names of the sheet. Part B gives the kinds beside an open item.
create function life.present_fields(p_kind text, p_id uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_strip_nulls(jsonb_build_object('what', w.title -> 'text', 'type', life.date_type(o.kind, null, o.health_subject_id is not null), 'due', coalesce(to_jsonb(o.due_on), to_jsonb(o.due_at)),
    'remind_on', life.next_reminder(o.obligation_id), 'amount', w.amount, 'case', o.case_id, 'priority', o.priority, 'waiting_on', w.party, 'waiting_since', o.waiting_since, 'next_review_on', o.next_review_on,
    'repeats', case when o.repeat_every is not null then jsonb_build_object('every', o.repeat_every, 'unit', o.repeat_unit, 'from', o.repeat_from) end,
    'state', case o.state when 'pending_approval' then 'open' else o.state end, 'done_on', o.done_on))
  from life.item o cross join lateral life.item_words(o.obligation_id) w where p_kind = 'deadline' and o.obligation_id = p_id
$$;

-- Records that may be the same as the entry. Part B gives the kinds beside an open item.
create function life.proposal_similar(p life.proposal, c jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when c #>> '{fields,what}' is null then '[]' when p.kind = 'task' or p.entry_type = 'deadline' then life.similar_items(c #>> '{fields,what}', null, ops.marker_key(p.health_subject_id, p.health_also))
    when p.entry_type = 'change' and c #>> '{record,kind}' = 'deadline' then life.similar_items(c #>> '{fields,what}', (c #>> '{record,id}')::uuid, ops.marker_key(p.health_subject_id, p.health_also))
    else '[]' end
$$;

-- The state that the steps of a change lead to. Any other change corrects fields.
create function life.state_after(p_action text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case p_action when 'done' then 'done' when 'cancel' then 'cancelled' when 'reopen' then 'open' when 'withdraw' then 'withdrawn' when 'close' then 'closed' end
$$;

-- What the approval of this revision still needs, by the names of the decision correct.
create function life.proposal_missing(p life.proposal, c jsonb) returns text[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p.kind = 'entry' and p.entry_type = 'change' then case when c #>> '{record,id}' is null then '{record}' else '{}' end::text[]
    when p.kind in ('entry', 'task') then array(select f.field from life.sheet_fields(case p.kind when 'task' then 'deadline' else p.entry_type end) f
        where f.required and nullif(c -> 'fields' -> f.field, 'null') is null order by f.place)
      || case when exists (select 1 from unnest('{amount,fee,rate}'::text[]) m where c #>> array['fields', m, 'amount'] is not null and c #>> array['fields', m, 'currency'] is null) then '{currency}' else '{}' end::text[]
    when p.kind = 'rule' and coalesce(c ->> 'action', 'new') = 'new' and c #>> '{fields,what}' is null then '{what}'
    when p.kind = 'appointment' and c ->> 'start' is null then '{start}' else '{}' end
$$;

-- Every field of a revision. A change of a record that Aidar holds has the present value beside each, and the one from the
-- time when it was said, where the record has changed since.
create function life.proposal_fields(p life.proposal, c jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_kind  text := case when p.kind = 'task' then 'deadline' when p.entry_type = 'change' then c #>> '{record,kind}' else p.entry_type end;
  v_after text := case when p.entry_type = 'change' then life.state_after(c ->> 'action') end;
  v_new   jsonb := coalesce(c -> 'fields', '{}') || case when v_after is not null then jsonb_build_object('state', v_after) else '{}' end;
  v_now   jsonb;
  v_was   jsonb := coalesce(c -> 'before', '{}');
  v_newer boolean;
begin
  if p.health_subject_id is not null or p.kind not in ('entry', 'task', 'rule', 'appointment') then return '[]'; end if;
  if p.entry_type = 'change' then
    v_now := life.present_fields(v_kind, (c #>> '{record,id}')::uuid);
    select f.row_version > (c #>> '{record,version}')::integer into v_newer from life.find_record(v_kind, c #>> '{record,id}') f;
  elsif p.kind = 'rule' and c #>> '{rule,id}' is not null then
    select jsonb_build_object('what', r.words, 'scope', r.scope) into v_now from ops.every_rule() r where r.rule_id::text = c #>> '{rule,id}';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('field', n.field, 'value', life.shown_value(n.field, v_new))
      || case when v_now is null then '{}' else jsonb_build_object('now', life.shown_value(n.field, v_now)) end
      || case when v_newer and v_was ? n.field and v_was -> n.field is distinct from v_now -> n.field then jsonb_build_object('when_said', life.shown_value(n.field, v_was)) else '{}' end
      order by n.place nulls last, n.field), '[]')
    from (select coalesce(s.field, k.key) as field, s.place from (select f.field, f.place from life.sheet_fields(v_kind) f where p.entry_type is distinct from 'change' or v_new ? f.field) s
      full join jsonb_object_keys(v_new) k (key) on k.key = s.field) n);
end $$;
-- The scope of a rule is a fixed word, a service or a source.
create function life.shown_value(p_field text, p_fields jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_field <> 'scope' or p_fields ->> 'scope' is null then life.field_value(p_field, p_fields)
    when s.x = 'everything' then '{"word": "everything"}' when s.x like 'service:%' then jsonb_build_object('service', split_part(s.x, ':', 2))
    else (select jsonb_build_object('record', jsonb_build_object('kind', 'source', 'id', k.connection_id, 'title', jsonb_build_object('text', k.account_alias)))
      from source.connection k where k.connection_id::text = split_part(s.x, ':', 2)) end
  from (select case jsonb_typeof(p_fields -> 'scope') when 'object' then ops.scope_text(p_fields -> 'scope') else p_fields ->> 'scope' end as x) s
$$;

------------------------------------------------------------------------------------------------------------------------
-- What can be decided
------------------------------------------------------------------------------------------------------------------------

-- A record as one of its versions held it, and what made that version.
create function life.version_fields(p_kind text, p_id uuid, p_version integer) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_kind in ('event', 'case') then (select to_jsonb(v) || v.fields from life.event_version v where v.event_id = p_id and v.version_no = p_version)
    else (select v.fields || jsonb_build_object('state', case v.action when 'withdrawn' then v.action else v.fields ->> 'state' end) from life.record_version v
      where v.record_kind = p_kind and v.record_id = p_id and v.version_no = p_version) end
$$;
-- A change is out of date when its record was withdrawn, or when a later version changed a field that the change carries. Without
-- the names of these fields, which are those of the version, every later version counts.
create function life.changed_since(p_kind text, p_id uuid, p_from integer, p_to integer, p_carries jsonb) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_to > p_from and (p_carries is null or n.fields ->> 'state' = 'withdrawn'
    or exists (select 1 from jsonb_array_elements_text(p_carries) c where w.fields -> c is distinct from n.fields -> c))
  from (select life.version_fields(p_kind, p_id, p_to) as fields) n, (select life.version_fields(p_kind, p_id, p_from) as fields) w
$$;
create function life.is_outdated(p_kind text, p_id uuid, p_version integer, p_carries jsonb) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select life.changed_since(p_kind, p_id, p_version, f.row_version, p_carries) from life.find_record(p_kind, p_id::text) f), false)
  where p_id is not null and p_version is not null and p_kind in (select k.kind from life.marked_kinds() k)
$$;

-- The decisions on one change of an approved revision (Ending a change). A check is asked once until a client answers it, and
-- again after 30 days.
create function life.change_decisions(c life.approved_change, p_single boolean, p_same_marker boolean, p_outdated boolean, p_at timestamptz) returns text[]
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select array_remove(array[
    case when p_single and c.ended_at is null and (c.state = 'hold' or c.state = 'failed' and c.outcome in ('absent', 'different')) then 'correct' end,
    case when (c.late_open or case when c.ended_at is null then c.state in ('failed', 'uncertain') else c.state = 'prepared' end)
      and not coalesce(c.checked_at is null and c.asked_at > p_at - interval '30 days', false) then 'check' end,
    case when c.ended_at is null and c.state in ('failed', 'uncertain') and c.outcome = 'absent' and p_same_marker and not coalesce(p_outdated, false) then 'retry' end,
    case when c.ended_at is null and c.state in ('prepared', 'hold') then 'withdraw' end,
    case when c.late_open or c.ended_at is null and (c.state in ('hold', 'failed') or c.state = 'uncertain' and c.outcome = 'absent') then 'close' end], null)
$$;

-- Why this revision cannot be approved. A missing writer stops no approval: the change waits for one. The targets at a provider
-- come with part D.
create function life.proposal_block(p life.proposal, r life.proposal_revision) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p.kind in ('calendar_move', 'calendar_change', 'task_move', 'task_change') or p.kind = 'appointment' and r.content ->> 'target' is not null then 'target_not_allowed'
    when p.changes_provider and r.made_under <> ops.marker_key(p.health_subject_id, p.health_also) then 'text_needed'
    when p.entry_type = 'change' and life.is_outdated(r.content #>> '{record,kind}', (r.content #>> '{record,id}')::uuid, (r.content #>> '{record,version}')::integer, null) then 'out_of_date'
    when p.kind = 'rule' and exists (select 1 from ops.every_rule() x where x.rule_id::text = r.content #>> '{rule,id}' and x.row_version > (r.content #>> '{rule,version}')::integer) then 'out_of_date'
    when exists (select 1 from life.proposal_item i where i.proposal_id = p.proposal_id and i.revision_no = r.revision_no
      and life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries')) then 'out_of_date' end
$$;

-- What the signed-in person can decide now about the whole proposal. The content of a private entry stands on the Health pages
-- only, so nobody approves or corrects it from here.
create function life.proposal_decisions(p life.proposal, r life.proposal_revision, p_stage text, p_block text, p_at timestamptz) returns text[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when access.ctx_kind() <> 'user' or not access.ctx_allows('life.write') or not ops.marker_key(p.health_subject_id, p.health_also) <@ ops.full_rights() then '{}'::text[]
    when p.state = 'proposed' and p_stage <> 'dropped' then array_remove(array[
      case when p_block is null and not x.private then 'approve' end,
      case when p.kind <> 'rule' and not x.private and (p.kind <> 'writeback_list' or x.items > 1) and p_block is distinct from 'target_not_allowed' then 'correct' end,
      case when p.kind = 'appointment' and p_stage <> 'correction_waits' then 'decline' else 'reject' end], null)
    when p.kind in ('entry', 'rule') then '{}'
    else array(select d.name from unnest('{correct,check,retry,withdraw,close}'::text[]) with ordinality d (name, n) where exists (
      select 1 from life.approved_change c left join life.proposal_item i on i.proposal_id = c.proposal_id and i.revision_no = c.revision_no and i.item_no = c.item_no
      where c.proposal_id = p.proposal_id and d.name = any (life.change_decisions(c, p.kind <> 'writeback_list' and p.state = 'approved', x.same_marker,
        life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries'), p_at))) order by d.n) end
  from (select p.kind in ('entry', 'rule') and p.health_subject_id is not null as private,
    (select count(*) from life.proposal_item i where i.proposal_id = p.proposal_id and i.revision_no = r.revision_no) as items,
    (select a.made_under from life.proposal_revision a where a.proposal_id = p.proposal_id and a.revision_no = life.approved_revision(p.proposal_id)) = ops.marker_key(p.health_subject_id, p.health_also) as same_marker) x
$$;

------------------------------------------------------------------------------------------------------------------------
-- One row of the list
------------------------------------------------------------------------------------------------------------------------

create function life.proposal_row(p life.proposal, r life.proposal_revision, p_stage text, p_held_by text, p_drops_at timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('id', p.proposal_id, 'row_version', p.row_version,
    'kind', case p.kind when 'calendar_move' then 'calendar_change' when 'task_move' then 'task_change' else p.kind end,
    'type', case when not x.marked then p.entry_type end, 'title', case when x.marked then '{"neutral_key": "title.health_change"}' else jsonb_build_object('text', r.title) end,
    'stage', p_stage, 'revision', r.revision_no,
    'items', case when p.kind = 'writeback_list' then (select count(*) from life.proposal_item i where i.proposal_id = p.proposal_id and i.revision_no = r.revision_no) end,
    'found_again', greatest(cardinality(x.sources) - 1, 0),
    'source', (select jsonb_build_object('alias', k.account_alias, 'evidence', e.evidence_id) from source.evidence e left join source.connection k on k.connection_id = e.connection_id
      where e.evidence_id = any (x.sources) and e.kind <> 'user_statement' and e.availability in ('available', 'unverified') order by e.observed_at, e.evidence_id limit 1),
    'first_proposed_at', p.first_proposed_at, 'drops_at', p_drops_at,
    'said', (select jsonb_build_object('at', coalesce(e.source_at, v.made_at), 'through', access.own_client_name(e.reported_through)) from life.proposal_revision v
      join source.evidence e on e.evidence_id = v.evidence_id where v.proposal_id = p.proposal_id and e.reported_through is not null and e.stated_by = access.ctx_actor() order by v.revision_no desc limit 1),
    'missing', case when x.waits and not x.marked then to_jsonb(life.proposal_missing(p, r.content)) else '[]' end,
    'similar', case when x.waits and not x.marked then jsonb_array_length(life.proposal_similar(p, r.content)) else 0 end,
    'waits_because', case when x.waits then p.waits_because end, 'not_written_because', p_held_by, 'private', x.marked)
  from (select p.health_subject_id is not null as marked, p.state = 'proposed' and p_stage <> 'dropped' as waits, life.proposal_sources(p.proposal_id) as sources) x
$$;

-- GET /proposals. The numbers and the rows come from one reading. A private entry is in the number of what waits and in
-- private_items, and never a row here.
create function api.list_proposals(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page  constant integer := 50;
  v_at    timestamptz := ops.clock_now();
  v_group text := coalesce(p ->> 'group', 'waiting');
  v_from  bigint;
  v_data  jsonb;
  v_next  text;
begin
  perform access.require_route('rest:listProposals');
  -- The cursor names the last row, so a decision in between moves no other one out of the pages.
  with state as materialized (select * from life.proposal_states(v_at)
  ), part as materialized (
    select s.*, row_number() over (order by case when s.part in ('failed', 'closed') then s.closed_at end desc nulls last, s.decides desc, s.drops_at nulls last, s.since, s.proposal_id) as no
    from state s where not s.private_entry and case v_group when 'said' then s.part = 'waiting' and s.said else s.part = v_group end
  ), last as (
    select case when p ->> 'cursor' is null then 0 else (select x.no from part x where 't1.' || x.proposal_id = p ->> 'cursor') end as no
  ), page as materialized (
    select x.*, count(*) over () as total from part x, last l where x.no > l.no order by x.no limit c_page
  )
  select l.no, jsonb_build_object('group', v_group,
      'numbers', (select jsonb_build_object('waiting', count(*) filter (where s.part = 'waiting'), 'said', count(*) filter (where s.part = 'waiting' and s.said and not s.private_entry),
        'failed', count(*) filter (where s.part = 'failed')) from state s),
      'private_items', (select count(*) from state s where s.part = 'waiting' and s.private_entry),
      'urgent_line', exists (select 1 from state s join life.proposal q on q.proposal_id = s.proposal_id and q.entry_type = 'health_statement'
        join life.proposal_revision r on r.proposal_id = q.proposal_id and r.revision_no = q.current_revision_no
        where s.part = 'waiting' and coalesce(r.content ->> 'severe_or_worse', r.content ->> 'felt_now') in ('yes', 'not_said')),
      'rows', (select coalesce(jsonb_agg(life.proposal_row(q, r, x.stage, x.held_by, x.drops_at) order by x.no), '[]') from page x join life.proposal q on q.proposal_id = x.proposal_id
        join life.proposal_revision r on r.proposal_id = q.proposal_id and r.revision_no = q.current_revision_no)),
    (select 't1.' || (array_agg(x.proposal_id order by x.no desc))[1] from page x having max(x.total) > c_page)
  into v_from, v_data, v_next from last l;
  if v_from is null then return '{"outcome": "stale_cursor"}'; end if;
  return ops.frame(v_at, v_data) || jsonb_build_object('next_cursor', v_next);
end $$;
grant execute on function api.list_proposals(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- One proposal
------------------------------------------------------------------------------------------------------------------------

-- A start and an end as the revision has them: days for a whole day or a task without a time, else times with their zone.
create function life.times_of(t jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when t ->> 'start' is not null or t ->> 'end' is not null then jsonb_build_object('start', t -> 'start', 'end', t -> 'end', 'zone', coalesce(t ->> 'zone', case when x.timed then access.ctx_zone() end),
    'zone_assumed', x.timed and (t ->> 'zone' is null or coalesce((t ->> 'zone_assumed')::boolean, false))) end
  from (select concat(t ->> 'start', t ->> 'end') like '%T%' as timed) x
$$;
-- What changes at a provider. Two kinds of an earlier release hold a day, or a time, before and after. Part D adds the targets,
-- the entries to pick from, what stands at the same time and what the provider would get.
create function life.proposal_change(p life.proposal, c jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('action', case p.kind when 'appointment' then 'create' else coalesce(c ->> 'action', 'change') end, 'scope', case when c ->> 'scope' in ('one', 'series') then c ->> 'scope' end,
    'target', null, 'choices', '[]'::jsonb, 'notice_to_others', c -> 'notice_to_others', 'before', life.times_of(w.before), 'after', life.times_of(w.after),
    'event', (select jsonb_build_object('id', e.event_id, 'row_version', e.row_version, 'title', life.shown_title('event', e.event_id, ops.marker_key(e.health_subject_id, e.health_also)))
      from life.event e where e.event_id = p.event_id),
    'pick_from', '[]'::jsonb, 'occurrence', null, 'sends', null, 'same_time', '[]'::jsonb, 'private_text', p.health_subject_id is not null)
  from (select case when d.day is not null then jsonb_build_object('start', d.day -> 'before', 'zone', c -> 'zone') else c -> 'before' end as before,
      case when d.day is not null then jsonb_build_object('start', d.day -> 'after', 'zone', c -> 'zone') else coalesce(c -> 'after', c) end as after
    from (select coalesce(c -> 'starting_on', c -> 'starts_at') as day) d) w
  where p.kind in ('appointment', 'calendar_move', 'calendar_change', 'task_move', 'task_change') and not (p.owner_account_id is not null and p.health_subject_id is not null)
$$;

create function life.decided_self(p_proposal uuid, p_decision integer) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select d.actor_kind = 'user' and d.actor = access.ctx_actor() from life.proposal_decision d where d.proposal_id = p_proposal and d.decision_no = p_decision), false)
$$;

-- The stages of an approved change. A list has them for each item instead.
create function life.proposal_stages(p life.proposal, c life.approved_change) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('proposed', jsonb_build_object('at', p.first_proposed_at),
    'approved', (select jsonb_build_object('at', d.decided_at, 'self', d.actor_kind = 'user' and d.actor = access.ctx_actor()) from life.proposal_decision d
      where d.proposal_id = p.proposal_id and d.decision = 'approve' order by d.decision_no desc limit 1),
    'sent', case when c.effect_id is not null then jsonb_build_object('at', c.recorded_at, 'attempt', c.attempt_no, 'state', c.state) end,
    'read_back', case when c.state = 'verified' then jsonb_build_object('at', coalesce(c.read_at, c.checked_at, c.recorded_at)) end, 'error', c.error_class,
    'check', case when c.check_no is not null then jsonb_build_object('asked_at', c.asked_at, 'checked_at', c.checked_at, 'outcome', c.outcome,
      'found', case when c.outcome = 'different' and p.health_subject_id is null and c.check_readback is not null then jsonb_build_object('text', c.check_readback -> 'title', 'times', life.times_of(c.check_readback)) end) end,
    'ended', case when c.ended_at is not null then jsonb_build_object('at', c.ended_at, 'as', c.ended_as, 'self', life.decided_self(p.proposal_id, c.ended_decision_no)) end,
    'written_late', coalesce(c.late_open, false))
$$;

-- The items of a list with the result of each. A later revision of an approved list does not exist, so its items are those of the
-- current one.
create function life.proposal_items(p life.proposal, r life.proposal_revision, p_same_marker boolean, p_decides boolean, p_at timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_agg(jsonb_build_object('no', i.item_no, 'writeback_kind', i.writeback_kind,
      'title', case when p.health_subject_id is null then jsonb_build_object('text', coalesce(i.content ->> 'title', i.object_ref, r.title)) else '{"neutral_key": "title.health_change"}' end,
      'waiting_since', coalesce(i.waiting_since, (r.made_at at time zone access.ctx_zone())::date), 'result', c.result, 'reason', case when c.state in ('hold', 'failed') then c.error_class end, 'out_of_date', o.old,
      'ended', case when c.ended_at is not null then jsonb_build_object('at', c.ended_at, 'self', life.decided_self(p.proposal_id, c.ended_decision_no)) end,
      'decisions', case when p_decides and c.effect_id is not null then to_jsonb(life.change_decisions(c, false, p_same_marker, o.old, p_at)) else '[]' end) order by i.item_no)
  from life.proposal_item i cross join lateral (select coalesce(life.is_outdated(i.object_kind, i.object_id, i.record_version, i.content -> 'carries'), false) as old) o
  left join life.approved_change c on c.proposal_id = i.proposal_id and c.revision_no = i.revision_no and c.item_no = i.item_no
  where i.proposal_id = p.proposal_id and i.revision_no = r.revision_no and p.kind = 'writeback_list'
$$;

create function api.get_proposal(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  v_at      timestamptz := ops.clock_now();
  q         life.proposal;
  r         life.proposal_revision;
  a         life.proposal_revision;
  s         record;
  c         life.approved_change;
  v_private boolean;
  v_same    boolean;
  v_block   text;
  v_decides text[];
  v_waits   boolean;
begin
  perform access.require_route('rest:getProposal');
  select * into q from life.proposal x where x.proposal_id::text = p ->> 'id';
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into s from life.proposal_states(v_at, array[q.proposal_id]);
  if not found then return '{"outcome": "not_found"}'; end if;
  select * into strict r from life.proposal_revision x where x.proposal_id = q.proposal_id and x.revision_no = q.current_revision_no;
  select * into a from life.proposal_revision x where x.proposal_id = q.proposal_id and x.revision_no = life.approved_revision(q.proposal_id);
  if q.kind <> 'writeback_list' then select * into c from life.approved_change x where x.proposal_id = q.proposal_id; end if;
  v_private := s.private_entry;
  v_same := a.made_under is not distinct from ops.marker_key(q.health_subject_id, q.health_also);
  v_waits := q.state = 'proposed' and s.stage <> 'dropped';
  v_block := case when v_waits then life.proposal_block(q, r) end;
  v_decides := life.proposal_decisions(q, r, s.stage, v_block, v_at);
  return ops.frame(v_at, jsonb_build_object(
    'row', life.proposal_row(q, r, s.stage, s.held_by, s.drops_at),
    'fields', life.proposal_fields(q, r.content),
    'record', case when q.entry_type = 'change' and not v_private then (select jsonb_build_object('kind', r.content #>> '{record,kind}', 'id', f.id, 'row_version', f.row_version,
        'title', life.shown_title(r.content #>> '{record,kind}', f.id, f.persons), 'newer', f.row_version > (r.content #>> '{record,version}')::integer)
      from life.find_record(r.content #>> '{record,kind}', r.content #>> '{record,id}') f) end,
    'choose_from', '[]'::jsonb,
    'similar', case when v_waits and not v_private then life.proposal_similar(q, r.content) else '[]' end,
    'change', life.proposal_change(q, r.content),
    'list', life.proposal_items(q, r, v_same, access.ctx_allows('life.write') and ops.marker_key(q.health_subject_id, q.health_also) <@ ops.full_rights(), v_at),
    'approved', case when s.stage = 'correction_waits' then jsonb_build_object('revision', a.revision_no, 'fields', life.proposal_fields(q, a.content), 'times', life.proposal_change(q, a.content) -> 'after') end,
    'stages', life.proposal_stages(q, c),
    'waits_for_health_client', q.changes_provider and s.private and s.part = 'waiting',
    'scope_needed', v_waits and q.entry_type = 'change' and r.content ->> 'action' = 'cancel' and r.content #>> '{record,kind}' = 'deadline'
      and exists (select 1 from life.item o where o.obligation_id::text = r.content #>> '{record,id}' and o.repeat_every is not null),
    'may_activate', case when q.kind = 'rule' then ops.may_rule(ops.marker_key(q.health_subject_id, q.health_also)) end,
    'decisions', to_jsonb(v_decides), 'blocked_by', v_block,
    'became', case when q.kind = 'rule' then (select jsonb_build_object('kind', 'rule', 'id', x.rule_id, 'row_version', x.row_version) from ops.every_rule() x where x.rule_id = q.record_id)
      when q.record_id is not null and a.revision_no is not null then (select jsonb_build_object('kind', q.record_kind, 'id', f.id, 'row_version', f.row_version) from life.find_record(q.record_kind, q.record_id::text) f)
      when q.kind = 'appointment' and a.revision_no is not null then (select jsonb_build_object('kind', 'event', 'id', e.event_id, 'row_version', e.row_version) from life.event e where e.event_id = q.event_id) end,
    'closed', case when s.stage in ('rejected', 'declined', 'dropped', 'withdrawn', 'closed') then coalesce(
      (select jsonb_build_object('at', d.decided_at, 'self', d.actor_kind = 'user' and d.actor = access.ctx_actor(), 'reason', case when not s.private and d.reason not like 'record_version:%' then d.reason end)
        from life.proposal_decision d where d.proposal_id = q.proposal_id order by d.decision_no desc limit 1), jsonb_build_object('at', s.closed_at, 'self', false, 'reason', null)) end,
    'revisions', (select jsonb_agg(jsonb_build_object('revision', v.revision_no, 'made_at', v.made_at, 'by', v.maker, 'self', v.maker <> 'job' and v.made_by = access.ctx_actor()) order by v.revision_no desc)
      from (select x.revision_no, x.made_at, x.made_by, case when e.reported_through is not null then 'client' when e.kind = 'user_statement' or x.revision_no > 1 then 'user' else 'job' end as maker
        from life.proposal_revision x left join source.evidence e on e.evidence_id = x.evidence_id where x.proposal_id = q.proposal_id order by x.revision_no desc limit 50) v)));
end $$;
grant execute on function api.get_proposal(jsonb) to aidar_app;

do $$
declare f text;
begin
  foreach f in array '{sheet_fields,title_of,shown_title,named_record,field_value,shown_value,present_fields,proposal_similar,state_after,proposal_missing,proposal_fields,version_fields,changed_since,is_outdated,change_decisions,proposal_block,proposal_decisions,proposal_row,times_of,proposal_change,proposal_stages,decided_self,proposal_items}'::text[] loop
    execute 'grant execute on function ' || (select p.oid::regprocedure from pg_proc p where p.pronamespace = 'life'::regnamespace and p.proname = f) || ' to aidar_app';
  end loop;
end $$;
