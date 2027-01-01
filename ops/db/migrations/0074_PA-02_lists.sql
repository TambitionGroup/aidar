-- PA-02 part C: write-back lists, the one standing item for changes that wait to be written, and two rows that were missing: the
-- drop of an appointment that nobody confirmed, and the opening of an original (Data Design 09, A list, Ending a change, and The
-- standing write-back obligation). BRD ACT-06, ACT-09 to ACT-11.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) <> length(p_was) then raise exception '% does not hold this text once: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The standing item
------------------------------------------------------------------------------------------------------------------------

-- One row for the workspace. How many changes wait, since when and whether that is long are read from the changes each time, so
-- the row never disagrees with them: it stays open, and a page shows it only while the count is above zero.
create unique index obligation_writeback on life.obligation (tenant_id) where kind = 'writeback' and state <> 'withdrawn';
-- Its lock is taken before that of any list, so that two runs never place one item twice.
create function life.hold_lists() returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  for i in 1..2 loop
    perform 1 from life.obligation o where o.kind = 'writeback' and o.state <> 'withdrawn' for update;
    exit when found;
    insert into life.obligation (tenant_id, domain, kind, title, state) values (access.ctx_tenant(), 'personal', 'writeback', 'Changes that wait to be written', 'open')
    on conflict (tenant_id) where kind = 'writeback' and state <> 'withdrawn' do nothing;
  end loop;
end $$;
select ops.swap_text('api.list_tasks(jsonb)', $q$(select o.priority from life.item o
        where o.kind = 'writeback' and o.state in ('open', 'waiting') order by o.created_at, o.obligation_id limit 1)$q$,
  $q$case when (min(c.since) at time zone v_zone)::date < (v_at at time zone v_zone)::date - 7 then 'high' else (select o.priority from life.item o where o.kind = 'writeback' and o.state <> 'withdrawn') end$q$);
-- It is no record that somebody looks for.
select ops.swap_text('report.candidates(timestamptz, text, text[], timestamptz)', $q$v.version_no = e.row_version where o.state <> 'withdrawn'$q$, $q$v.version_no = e.row_version where o.state <> 'withdrawn' and o.kind <> 'writeback'$q$);

------------------------------------------------------------------------------------------------------------------------
-- What may be placed in a list
------------------------------------------------------------------------------------------------------------------------

-- What a run found: {writeback_kind, object_kind, object_id, object_ref, record_version, waiting_since, content, persons}. content has
-- title, carries (the fields of the record that the change carries, by the names of its versions) and set (their values).
-- A record says itself whose health it concerns, and a field that is carried has its present value, whatever the run read.
-- persons is for an object that is no record.
create function life.list_item(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_item    jsonb := p;
  v_fields  jsonb;
  f         record;
begin
  v_item := v_item || jsonb_build_object('persons', ops.marker_key(null, coalesce(array(select x::uuid from jsonb_array_elements_text(nullif(p -> 'persons', 'null')) x), '{}')));
  if p ->> 'object_id' is null or not exists (select 1 from life.marked_kinds() k where k.kind = p ->> 'object_kind') then return v_item; end if;
  select * into f from life.find_record(p ->> 'object_kind', p ->> 'object_id');
  if not found then return v_item || '{"skip": "not_found"}'; end if;
  v_fields := life.version_fields(p ->> 'object_kind', f.id, f.row_version);
  if v_fields ->> 'state' = 'withdrawn' then return v_item || '{"skip": "withdrawn"}'; end if;
  if v_fields is not null and p #> '{content,carries}' is not null then
    v_item := jsonb_set(v_item, '{content,set}', (select coalesce(jsonb_object_agg(c, v_fields -> c), '{}') from jsonb_array_elements_text(p #> '{content,carries}') c));
  elsif coalesce((p ->> 'record_version')::integer, f.row_version) <> f.row_version then
    return v_item || '{"skip": "out_of_date"}';
  end if;
  return v_item || jsonb_build_object('persons', f.persons, 'record_version', f.row_version);
end $$;

-- Two items are one when the same object is to be written in the same way.
create function life.list_key(p_kind text, p_object_kind text, p_object uuid, p_ref text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select concat_ws('|', p_kind, p_object_kind, coalesce(p_object::text, p_ref))
$$;
-- Where this item stands already, tested from the top. Only listed can take other values: those of the list that waits for a
-- person. What the person left out waits for the next list, and what they did not want comes back with another version only.
create function life.list_place(p_key text, p_version integer, out because text, out proposal_id uuid, out item_no integer)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with same as materialized (
    select i.proposal_id, i.revision_no, i.item_no, i.record_version is not distinct from p_version as same_version, p.state, p.current_revision_no
    from life.proposal_item i join life.proposal p on p.proposal_id = i.proposal_id
    where p.kind = 'writeback_list' and life.list_key(i.writeback_kind, i.object_kind, i.object_id, i.object_ref) = p_key
  )
  select x.because, x.proposal_id, x.item_no from (
    select 1 as place, 'waits' as because, s.proposal_id, s.item_no from same s join life.approved_change c on c.proposal_id = s.proposal_id and c.revision_no = s.revision_no and c.item_no = s.item_no
      where c.late_open or c.ended_at is null and c.state <> 'verified'
    union all select 2, 'listed', s.proposal_id, s.item_no from same s where s.state = 'proposed' and s.revision_no = s.current_revision_no
    union all select 3, 'left_out', s.proposal_id, s.item_no from same s where s.state = 'proposed'
    union all select 4, 'not_wanted', s.proposal_id, s.item_no from same s where s.same_version and s.state = 'rejected' and s.revision_no = s.current_revision_no
    union all select 4, 'not_wanted', s.proposal_id, s.item_no from same s join life.approved_change c on c.proposal_id = s.proposal_id and c.revision_no = s.revision_no and c.item_no = s.item_no
      where s.same_version and c.ended_as = 'withdrawn') x
  order by x.place, x.proposal_id limit 1
$$;

------------------------------------------------------------------------------------------------------------------------
-- The builder
------------------------------------------------------------------------------------------------------------------------

-- The next revision of a list: what it holds, with other values where the record has them, and what was found. A number belongs
-- to one item in every revision.
create function life.extend_list(p_proposal uuid, p_changed jsonb, p_added jsonb) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_old  integer;
  v_last integer;
  v_no   integer;
  r      life.proposal_revision;
begin
  select p.current_revision_no, (select max(i.item_no) from life.proposal_item i where i.proposal_id = p.proposal_id) into strict v_old, v_last from life.proposal p where p.proposal_id = p_proposal;
  select * into strict r from life.proposal_revision x where x.proposal_id = p_proposal and x.revision_no = v_old;
  v_no := life.add_revision(p_proposal, r.title, r.content || jsonb_build_object('items', (select count(*) from life.proposal_item i where i.proposal_id = p_proposal and i.revision_no = v_old) + jsonb_array_length(p_added)), null);
  insert into life.proposal_item (tenant_id, proposal_id, revision_no, item_no, writeback_kind, object_kind, object_id, object_ref, record_version, waiting_since, content)
  select i.tenant_id, i.proposal_id, v_no, i.item_no, i.writeback_kind, i.object_kind, i.object_id, i.object_ref, coalesce((n.x ->> 'record_version')::integer, i.record_version), i.waiting_since,
    coalesce(n.x -> 'content', i.content)
  from life.proposal_item i left join jsonb_array_elements(p_changed) n (x) on (n.x ->> 'item_no')::integer = i.item_no where i.proposal_id = p_proposal and i.revision_no = v_old;
  perform life.add_list_items(p_proposal, v_no, v_last, p_added);
  perform life.move_proposal(p_proposal, 'proposed', v_no, 'proposal.extended');
  return v_no;
end $$;
create function life.add_list_items(p_proposal uuid, p_revision integer, p_last integer, p_items jsonb) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into life.proposal_item (tenant_id, proposal_id, revision_no, item_no, writeback_kind, object_kind, object_id, object_ref, record_version, waiting_since, content)
  select access.ctx_tenant(), p_proposal, p_revision, p_last + n.no, n.x ->> 'writeback_kind', n.x ->> 'object_kind', (n.x ->> 'object_id')::uuid, n.x ->> 'object_ref', (n.x ->> 'record_version')::integer,
    coalesce((n.x ->> 'waiting_since')::date, life.today()), n.x -> 'content'
  from jsonb_array_elements(p_items) with ordinality n (x, no)
$$;

-- Places what was found: into the list that still waits for a person, and into a new one when there is none. A list holds items
-- with the same marker only. Once it was approved it takes nothing more. Answers every list that got something, and what was not
-- placed with the reason.
create function life.build_lists(p_items jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_most    constant integer := 200;                       -- the page names at most so many items in one decision
  v_found   jsonb;
  v_changed jsonb;
  v_added   jsonb;
  v_room    integer;
  v_persons uuid[];
  v_lists   jsonb := '[]';
  q         record;
begin
  perform life.hold_lists();
  perform 1 from life.proposal p where p.kind = 'writeback_list' and p.state = 'proposed' order by p.proposal_id for update;
  -- The same object named twice is one item, and the later one counts.
  select coalesce(jsonb_agg(f.item || jsonb_build_object('place', f.place) order by f.place), '[]') into v_found from (
    select distinct on (k.key) n.place, n.item || case when n.item ? 'skip' then '{}' when w.because = 'listed' and w.content is not distinct from n.item -> 'content' then '{"skip": "listed"}'
        when w.because = 'listed' then jsonb_build_object('proposal', w.proposal_id, 'item_no', w.item_no) when w.because is not null then jsonb_build_object('skip', w.because) else '{}' end as item
    from (select x.place, life.list_item(x.item) as item from jsonb_array_elements(p_items) with ordinality x (item, place) offset 0) n
    cross join lateral (select life.list_key(n.item ->> 'writeback_kind', n.item ->> 'object_kind', (n.item ->> 'object_id')::uuid, n.item ->> 'object_ref') as key) k
    left join lateral (select s.*, i.content from life.list_place(k.key, (n.item ->> 'record_version')::integer) s
      left join life.proposal p on p.proposal_id = s.proposal_id
      left join life.proposal_item i on i.proposal_id = s.proposal_id and i.revision_no = p.current_revision_no and i.item_no = s.item_no) w on true
    order by k.key, n.place desc) f;

  for q in select p.proposal_id, ops.marker_key(p.health_subject_id, p.health_also) as persons,
      (select count(*) from life.proposal_item i where i.proposal_id = p.proposal_id and i.revision_no = p.current_revision_no) as items
    from life.proposal p where p.kind = 'writeback_list' and p.state = 'proposed' order by p.first_proposed_at, p.proposal_id loop
    select coalesce(jsonb_agg(x order by x -> 'item_no'), '[]') into v_changed from jsonb_array_elements(v_found) x where x ->> 'proposal' = q.proposal_id::text;
    select coalesce(jsonb_agg(y.x order by y.no), '[]') into v_added from (select x, no from jsonb_array_elements(v_found) with ordinality n (x, no)
      where not x ?| '{skip,proposal}' and x -> 'persons' = to_jsonb(q.persons) order by no limit greatest(c_most - q.items, 0)) y;
    continue when v_changed = '[]' and v_added = '[]';
    v_lists := v_lists || jsonb_build_object('proposal', q.proposal_id, 'revision', life.extend_list(q.proposal_id, v_changed, v_added));
    select coalesce(jsonb_agg(x order by no), '[]') into v_found from jsonb_array_elements(v_found) with ordinality n (x, no) where not v_changed @> jsonb_build_array(x) and not v_added @> jsonb_build_array(x);
  end loop;

  loop
    select array(select e::uuid from jsonb_array_elements_text(x -> 'persons') e) into v_persons from jsonb_array_elements(v_found) with ordinality n (x, no) where not x ?| '{skip,proposal}' order by no limit 1;
    exit when not found;
    select jsonb_agg(y.x order by y.no) into v_added from (select x, no from jsonb_array_elements(v_found) with ordinality n (x, no)
      where not x ?| '{skip,proposal}' and x -> 'persons' = to_jsonb(v_persons) order by no limit c_most) y;
    insert into life.proposal (tenant_id, kind, changes_provider, created_by_receipt, health_subject_id, health_also)
    values (access.ctx_tenant(), 'writeback_list', true, p_receipt, v_persons[1], nullif(v_persons[2:], '{}')) returning * into strict q;
    perform life.add_revision(q.proposal_id, 'Changes to write back', jsonb_build_object('items', jsonb_array_length(v_added)), null);
    perform life.add_list_items(q.proposal_id, 1, 0, v_added);
    perform report.log_change('proposal', q.proposal_id, q.row_version, 'proposal.proposed', ops.clock_now(), q.health_subject_id);
    v_lists := v_lists || jsonb_build_object('proposal', q.proposal_id, 'revision', 1);
    select coalesce(jsonb_agg(x order by no), '[]') into v_found from jsonb_array_elements(v_found) with ordinality n (x, no) where not v_added @> jsonb_build_array(x);
  end loop;
  return jsonb_build_object('lists', v_lists, 'skipped', (select coalesce(jsonb_agg(jsonb_build_object('place', x -> 'place', 'because', x -> 'skip') order by x -> 'place'), '[]') from jsonb_array_elements(v_found) x));
end $$;

-- What the person left out of a list that they decided about, as the next list. Its records are read again.
create function life.list_left_out(q life.proposal, p_revision integer, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_items jsonb;
begin
  select jsonb_agg(to_jsonb(x) || jsonb_build_object('persons', ops.marker_key(q.health_subject_id, q.health_also)) order by x.item_no) into v_items from (
    select distinct on (i.item_no) i.item_no, i.writeback_kind, i.object_kind, i.object_id, i.object_ref, i.record_version, i.waiting_since, i.content from life.proposal_item i
    where i.proposal_id = q.proposal_id and not exists (select 1 from life.proposal_item k where k.proposal_id = q.proposal_id and k.revision_no = p_revision and k.item_no = i.item_no)
    order by i.item_no, i.revision_no desc) x;
  if v_items is not null then perform life.build_lists(v_items, p_receipt); end if;
end $$;

-- The target of one item was changed by somebody else. The item goes into the next list with what was read there, and its change in
-- this list ends, so that it counts once. For the function that takes the report, which holds the proposal.
create function life.move_change(p_effect uuid, p_found jsonb, p_receipt uuid) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_item jsonb;
  q      life.proposal;
begin
  perform life.hold_lists();
  select to_jsonb(i) - 'item_no' || jsonb_build_object('content', i.content || case when p_found is not null then jsonb_build_object('found', p_found) else '{}' end) into v_item
  from life.approved_change c join life.proposal_item i on i.proposal_id = c.proposal_id and i.revision_no = c.revision_no and i.item_no = c.item_no
  where c.effect_id = p_effect and c.ended_at is null and c.state = 'failed' and c.error_class = 'target_changed';
  if v_item is null then return null; end if;
  select p.* into strict q from life.proposal p where p.proposal_id = (v_item ->> 'proposal_id')::uuid;
  perform life.end_changes(array[p_effect], 'moved', null, p_receipt);
  perform life.move_proposal(q.proposal_id, life.state_of_changes(q.proposal_id), null, null);
  return life.build_lists(jsonb_build_array(v_item || jsonb_build_object('persons', ops.marker_key(q.health_subject_id, q.health_also))), p_receipt);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The decisions of a person
------------------------------------------------------------------------------------------------------------------------

-- A list is decided under the same lock as it is built, and the lock comes first.
select ops.swap_text('api.decide_proposal(jsonb)', $q$  perform life.lock_named(q.proposal_id$q$, $q$  if q.kind = 'writeback_list' then perform life.hold_lists(); end if;
  perform life.lock_named(q.proposal_id$q$);
select ops.swap_text('life.approve_proposal(life.proposal, life.proposal_revision, jsonb, uuid, text)', $q$'approved', null, 'proposal.approved');$q$, $q$'approved', null, 'proposal.approved');
  if q.kind = 'writeback_list' then perform life.list_left_out(q, r.revision_no, p_receipt); end if;$q$);
select ops.swap_text('life.reject_proposal(life.proposal, life.proposal_revision, jsonb, uuid)', $q$'proposal.declined' else 'proposal.rejected' end);$q$, $q$'proposal.declined' else 'proposal.rejected' end);
  if q.kind = 'writeback_list' then perform life.list_left_out(q, r.revision_no, p_receipt); end if;$q$);

------------------------------------------------------------------------------------------------------------------------
-- Appointments that nobody confirmed
------------------------------------------------------------------------------------------------------------------------

-- Every reading shows such a proposal as dropped from its last moment on. The end of a run writes that down, once, with one line
-- in the Daily Log. No word of it is in either.
create function life.drop_expired(p_receipt uuid) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_count integer := 0;
  q       life.proposal;
begin
  if not access.ctx_allows('life.write') then return 0; end if;
  for q in select * from life.proposal p where p.state = 'proposed' and p.expires_at <= ops.clock_now() order by p.proposal_id for update loop
    perform life.note_decision(q.proposal_id, q.current_revision_no, 'drop', null, null, p_receipt);
    perform life.move_proposal(q.proposal_id, 'dropped', null, 'proposal.dropped');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
select ops.swap_text('api.close_run(jsonb)', $q$  r ops.run;
begin$q$, $q$  v_receipt constant uuid := gen_random_uuid();
  r ops.run;
begin$q$);
select ops.swap_text('api.close_run(jsonb)', $q$  return ops.keep_receipt(c_operation, p, gen_random_uuid(), $q$, $q$  perform life.drop_expired(v_receipt);
  return ops.keep_receipt(c_operation, p, v_receipt, $q$);
-- It ended with its last moment, and not with the run that wrote it down.
select ops.swap_text('life.proposal_states(timestamptz, uuid[])', $q$case when s.expired then s.expires_at else$q$, $q$case when s.stage = 'dropped' and s.expires_at is not null then s.expires_at else$q$);

------------------------------------------------------------------------------------------------------------------------
-- The opening of an original
------------------------------------------------------------------------------------------------------------------------

-- One audit row with the ID and the outcome, and no opening without it. It never names the file or its address.
create or replace function api.open_original(p jsonb) returns jsonb
language plpgsql volatile set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'open_original';
  v_id        constant uuid := case when pg_input_is_valid(p ->> 'id', 'uuid') then (p ->> 'id')::uuid end;
  v_outcome   text;
  r           record;
begin
  perform access.require_route('rest:openOriginal');
  select e.evidence_id, e.health_subject_id, e.availability, c.state, c.provider, c.kind, coalesce(e.message_ref, i.native_item_ref) as ref, i.removed_at, b.state as binding into r
  from source.evidence e
  join source.connection c on c.connection_id = e.connection_id
  left join source.item_revision v on v.item_revision_id = e.item_revision_id
  left join source.drive_item i on i.drive_item_id = v.drive_item_id
  left join source.drive_binding b on b.drive_binding_id = i.drive_binding_id
  where e.evidence_id = coalesce((select l.evidence_id from source.locator l where l.locator_id = v_id), v_id) and c.state <> 'removed';
  v_outcome := case when not found then 'not_found' when r.state = 'disconnected' then 'disconnected'
    when r.availability in ('revoked', 'suppressed') or coalesce(r.binding, 'active') <> 'active' or r.state = 'suspended' then 'no_permission'
    when r.state <> 'active' then 'disconnected' when r.removed_at is not null then 'moved' else 'open' end;
  perform ops.audit(c_operation, 'evidence', r.evidence_id, case v_outcome when 'open' then 'committed' else 'denied' end, nullif(v_outcome, 'open'), r.health_subject_id);
  return jsonb_build_object('outcome', v_outcome) || case v_outcome when 'open' then jsonb_build_object('provider', r.provider, 'kind', r.kind, 'ref', r.ref) else '{}' end;
end $$;

grant execute on function life.hold_lists(), life.list_item(jsonb), life.list_key(text, text, uuid, text), life.list_place(text, integer), life.extend_list(uuid, jsonb, jsonb),
  life.add_list_items(uuid, integer, integer, jsonb), life.build_lists(jsonb, uuid), life.list_left_out(life.proposal, integer, uuid), life.move_change(uuid, jsonb, uuid), life.drop_expired(uuid) to aidar_app;
drop function ops.swap_text(regprocedure, text, text);
