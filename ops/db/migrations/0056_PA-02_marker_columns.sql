-- Step PA-02, order 3a of Data Design 16, part 1: the columns that a marker set later needs (Data Design 05, When a marker is set later).
-- 1. Every root table of class T has health_also, and its policies ask for the right to every person of the row.
-- 2. health_taken, person_wrote, key_row, marked_seq, the names of a revision, and how an open item points to its case and its event.
-- 3. A business key ends with the marker and key_row, so that marking never fails because another row has the same key.

-- 1. The second marker column. Folder tables and sources hold one person each, and have the column for one rule everywhere.
do $$
declare t regclass;
begin
  foreach t in array array['knowledge.decision', 'knowledge.node', 'knowledge.suppression', 'knowledge.typed_edge', 'life.event', 'life.meeting_claim',
    'life.obligation', 'life.proposal', 'ops.audit_event', 'ops.exception', 'ops.job', 'ops.outbox', 'ops.receipt', 'ops.run', 'report.daily_log',
    'source.connection', 'source.coverage', 'source.drive_binding', 'source.drive_item', 'source.evidence', 'source.folder_binding',
    'source.meeting_binding', 'source.meeting_revision', 'source.read_request', 'source.scan_checkpoint', 'source.source_event', 'source.upload']::regclass[]
  loop
    execute format('alter table %s add column health_also uuid[], add constraint marker_shape check (health_also is null or (health_subject_id is not null
      and cardinality(health_also) > 0 and array_position(health_also, null) is null and health_subject_id <> all (health_also)))', t);
    perform ops.open_columns(t, '{health_also}');
    update ops.export_object set restricting_columns = restricting_columns || '{health_also}' where table_name = t;
  end loop;
end $$;

-- Every policy of the runtime role that asks for the first person asks for the others in the same way. access has tables of its own rules.
do $$
declare
  c_named constant text := $r$((?:[a-z_]+\.)?)health_subject_id = ANY \(\( SELECT access\.ctx_subjects\('(health\.(?:read|write))'::text\) AS ctx_subjects\)::uuid\[\]\)$r$;
  c_every constant text := $r$\1health_subject_id = ANY ((SELECT access.ctx_subjects('\2'::text))::uuid[])) AND (COALESCE(\1health_also, '{}'::uuid[]) <@ (SELECT access.ctx_subjects('\2'::text))::uuid[]$r$;
  r record;
begin
  for r in select q.*, p.polname, p.polrelid::regclass as table_name from pg_policy p join pg_class c on c.oid = p.polrelid
      cross join lateral (select pg_get_expr(p.polqual, p.polrelid) as was, pg_get_expr(p.polwithcheck, p.polrelid) as checks) q
      where p.polroles = array['aidar_app'::regrole::oid] and c.relnamespace <> 'access'::regnamespace
        and concat(q.was, q.checks) ~ 'health_subject_id' and concat(q.was, q.checks) !~ 'health_also' loop
    if regexp_count(concat(r.was, r.checks), 'health_subject_id = ') <> regexp_count(concat(r.was, r.checks), c_named) then
      raise exception '% of %: an unknown rule about the marker', r.polname, r.table_name;
    end if;
    execute format('alter policy %I on %s', r.polname, r.table_name)
      || coalesce(' using (' || regexp_replace(r.was, c_named, c_every, 'g') || ')', '')
      || coalesce(' with check (' || regexp_replace(r.checks, c_named, c_every, 'g') || ')', '');
  end loop;
end $$;

-- 2. Whose marker is its own. Only these tables keep the marker of another person (Data Design 05, rule 4). The server sets the column.
-- for_item_id has no foreign key: an item names a case, a case its event, and the closure needs an order in which they can be deleted.
alter table life.event add column health_taken boolean not null default false, add column person_wrote boolean not null default false,
  add column for_item_id uuid, add constraint one_event_for_an_item unique (tenant_id, for_item_id);
alter table life.obligation add column health_taken boolean not null default false,
  add column case_id uuid, add foreign key (tenant_id, case_id) references knowledge."case",
  add column beside_event_id uuid, add foreign key (tenant_id, beside_event_id) references life.event,
  add column priority text check (priority in ('high', 'medium', 'low')),
  add column done_on date,
  add column repeat_every integer check (repeat_every between 1 and 1000),
  add column repeat_unit text check (repeat_unit in ('day', 'week', 'month', 'year')),
  add column repeat_from text check (repeat_from in ('due', 'done')),
  add column repeat_anchor date,
  add column repeat_evidence_id uuid, add foreign key (tenant_id, repeat_evidence_id) references source.evidence,
  add constraint repetition check (num_nulls(repeat_every, repeat_unit, repeat_from, repeat_anchor, repeat_evidence_id) in (0, 5)),
  add column previous_id uuid, add foreign key (tenant_id, previous_id) references life.obligation;
alter table life.expense add column health_taken boolean not null default false;
alter table life.odometer_reading add column health_taken boolean not null default false;
alter table life.invoice add column health_taken boolean not null default false;
alter table life.proposal add column health_taken boolean not null default false;
alter table ops.tenant_clock add column marked_seq bigint not null default 0;
-- The record that a statement of a person was written for. The statement holds its words, so it always has its marker.
alter table source.evidence add column written_for uuid, add constraint statement_only check (written_for is null or kind = 'user_statement');

-- Every ID that a document names, whatever its place in it. A typed column would miss the next kind of content.
create function ops.ids_in(p jsonb) returns uuid[]
language sql immutable parallel safe set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(distinct m[1]::uuid order by m[1]::uuid), '{}')
  from regexp_matches(p::text, '"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"', 'gi') m
$$;
grant execute on function ops.ids_in(jsonb) to aidar_app, aidar_export, aidar_ctx;
-- The records that a person was only shown as similar are not named by what was entered.
alter table life.proposal_revision add column names uuid[] not null generated always as (ops.ids_in(content - 'similar_seen')) stored;
alter table ops.receipt add column names uuid[] not null generated always as (ops.ids_in(result)) stored;
alter table report.brief_section add column names uuid[] not null generated always as (ops.ids_in(items) || ops.ids_in(source_manifest)) stored;
alter table report.kept_edition add column names uuid[] not null generated always as (ops.ids_in(records) || ops.ids_in(figures) || ops.ids_in(pieces)) stored;
alter table report.period_summary add column names uuid[] not null generated always as (ops.ids_in(sections) || ops.ids_in(cited)) stored;

do $$
declare r record;
begin
  for r in select * from (values ('life.event', '{for_item_id}', '{health_taken,person_wrote}'),
      ('life.obligation', '{case_id,beside_event_id,priority,done_on,repeat_every,repeat_unit,repeat_from,repeat_anchor,repeat_evidence_id,previous_id}', '{health_taken}'),
      ('life.expense', null, '{health_taken}'), ('life.odometer_reading', null, '{health_taken}'), ('life.invoice', null, '{health_taken}'),
      ('life.proposal', null, '{health_taken}'), ('source.evidence', '{written_for}', null), ('ops.tenant_clock', null, '{marked_seq}'),
      ('life.proposal_revision', null, '{names}'), ('ops.receipt', null, '{names}'), ('report.brief_section', null, '{names}'),
      ('report.kept_edition', null, '{names}'), ('report.period_summary', null, '{names}')) t (name, given, kept) loop
    if r.given is not null then perform ops.open_columns(r.name::regclass, r.given::text[]); end if;
    if r.kept is not null then
      execute format('grant select (%s) on %s to aidar_export', (select string_agg(quote_ident(c), ', ') from unnest(r.kept::text[]) c), r.name);
    end if;
  end loop;
end $$;
select ops.open_to_closure('life.obligation');

-- Once a person has written an entry, it stays so.
create function life.keep_person_wrote() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  if tg_table_schema || '.' || tg_table_name = 'life.event_version' then
    update life.event e set person_wrote = true where e.tenant_id = new.tenant_id and e.event_id = new.event_id and not e.person_wrote;
  else
    new.person_wrote := old.person_wrote or new.person_wrote;
  end if;
  return new;
end $$;
grant execute on function life.keep_person_wrote() to aidar_app;
grant update (person_wrote) on life.event to aidar_app;
-- A person who answers a question about an emptied calendar decides about its entries and writes none of them. Who says that
-- an entry concerns somebody's health writes none of its words either.
create trigger person_wrote after insert on life.event_version for each row
  when (new.actor_kind = 'user' and new.change_key not like 'event.calendar\_%' and new.change_key <> 'event.classified') execute function life.keep_person_wrote();
create trigger keep_person_wrote before update of person_wrote on life.event for each row execute function life.keep_person_wrote();

-- A case is never the event of an open item. Each of its items has a life of its own (Data Design 09, The case and the event of an open item).
create function life.refuse_case_event() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  if exists (select 1 from life.event e where e.tenant_id = new.tenant_id and e.event_id = new.event_id and e.kind = 'case') then
    raise exception 'an open item names its case in case_id' using errcode = '23514';
  end if;
  return new;
end $$;
grant execute on function life.refuse_case_event() to aidar_app;
create trigger refuse_case_event before insert or update of event_id on life.obligation for each row when (new.event_id is not null)
  execute function life.refuse_case_event();

-- No answer can show the event that an item stands beside. So the table has no right to all its columns any more.
revoke select on life.obligation from aidar_app;
do $$
begin
  execute format('grant select (%s) on life.obligation to aidar_app', (select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute
    where attrelid = 'life.obligation'::regclass and attnum > 0 and not attisdropped and attname <> 'beside_event_id'));
end $$;

-- 3. The rows that exist.
alter table life.event no force row level security;
alter table life.event_version no force row level security;
alter table life.obligation no force row level security;
alter table life.proposal no force row level security;
alter table life.expense no force row level security;
alter table life.odometer_reading no force row level security;
alter table life.invoice no force row level security;
alter table life.vehicle no force row level security;
alter table knowledge."case" no force row level security;
alter table knowledge.case_link no force row level security;
alter table source.evidence no force row level security;
update life.event e set person_wrote = true where exists (select 1 from life.event_version v
  where v.tenant_id = e.tenant_id and v.event_id = e.event_id and v.actor_kind = 'user');
update life.event e set health_taken = true where e.health_subject_id is not null and e.person_wrote and exists (select 1 from knowledge.case_link l
  join knowledge."case" c on c.tenant_id = l.tenant_id and c.case_id = l.case_id
  where l.tenant_id = e.tenant_id and l.event_id = e.event_id and c.health_subject_id = e.health_subject_id);
-- An item of a case names its case and no longer the event of the case. Without the row of the case it stands beside the event.
update life.obligation o set case_id = c.case_id, event_id = null, beside_event_id = case when c.case_id is null then o.event_id end
from life.event e left join knowledge."case" c on c.tenant_id = e.tenant_id and c.case_id = e.event_id
where e.tenant_id = o.tenant_id and e.event_id = o.event_id and e.kind = 'case';
-- An event has one open item. A second one that an earlier release let in stands beside it from now on.
with twice as (select o.tenant_id, o.obligation_id, row_number() over (partition by o.tenant_id, o.event_id order by o.created_at, o.obligation_id) as n
  from life.obligation o where o.event_id is not null and o.state in ('open', 'waiting', 'pending_approval'))
update life.obligation o set beside_event_id = o.event_id, event_id = null from twice t
where t.tenant_id = o.tenant_id and t.obligation_id = o.obligation_id and t.n > 1;
update life.obligation o set health_taken = true from life.event e
where e.tenant_id = o.tenant_id and e.event_id in (o.event_id, o.case_id, o.beside_event_id) and e.health_subject_id = o.health_subject_id;
update life.proposal p set health_taken = true from life.event e
where e.tenant_id = p.tenant_id and e.event_id in (p.event_id, p.record_id) and e.health_subject_id = p.health_subject_id;
update life.expense x set health_taken = true where x.health_subject_id is not null and (
  exists (select 1 from knowledge."case" c where c.tenant_id = x.tenant_id and c.case_id = x.case_id and c.health_subject_id = x.health_subject_id)
  or exists (select 1 from life.vehicle v where v.tenant_id = x.tenant_id and v.vehicle_id = x.vehicle_id and v.health_subject_id = x.health_subject_id));
update life.odometer_reading x set health_taken = true from life.vehicle v
where v.tenant_id = x.tenant_id and v.vehicle_id = x.vehicle_id and v.health_subject_id = x.health_subject_id;
update life.invoice x set health_taken = true from life.contract c
where c.tenant_id = x.tenant_id and c.contract_id = x.contract_id and c.health_subject_id = x.health_subject_id;
alter table life.event force row level security;
alter table life.event_version force row level security;
alter table life.obligation force row level security;
alter table life.proposal force row level security;
alter table life.expense force row level security;
alter table life.odometer_reading force row level security;
alter table life.invoice force row level security;
alter table life.vehicle force row level security;
alter table knowledge."case" force row level security;
alter table knowledge.case_link force row level security;
alter table source.evidence force row level security;

drop index life.obligation_open;
create unique index obligation_open on life.obligation (tenant_id, event_id) where event_id is not null and state in ('open', 'waiting', 'pending_approval');
create unique index obligation_next on life.obligation (tenant_id, previous_id) where previous_id is not null;

-- 4. The last part of a business key. It is null when the row is made, and its own ID once its marker was written.
do $$
declare
  c_none constant text := $r$, COALESCE(key_row, '00000000-0000-0000-0000-000000000000'::uuid))$r$;
  r record;
  v_text text;
begin
  for r in select i.indrelid::regclass as table_name, i.indexrelid::regclass as index_name, pg_get_indexdef(i.indexrelid) as was from pg_index i
      where i.indexrelid::regclass::text in ('life.membership_plan_key', 'life.offer_key', 'life.reward_statement_key', 'life.contract_key', 'life.invoice_key',
        'life.household_key', 'life.vehicle_tag', 'life.trip_drive_key', 'life.trip_journey_key', 'life.expense_source_key', 'life.maintenance_key',
        'life.vehicle_notice_key', 'life.urgent_notice_key', 'life.event_business_key', 'knowledge.case_link_key', 'knowledge.experience_active',
        'knowledge.issue_key', 'knowledge.wiki_subject_key', 'knowledge.memory_entry_key', 'knowledge.search_document_key', 'knowledge.vector_key',
        'ops.rules_legacy', 'ops.version_history_record', 'report.brief_section_place', 'report.monitor_result_edition', 'report.period_summary_key',
        'report.event_index_key', 'source.filing_legacy') order by 2 loop
    execute format('alter table %s add column if not exists key_row uuid', r.table_name);
    execute format('grant select (key_row) on %s to aidar_export', r.table_name);
    v_text := regexp_replace(r.was, 'issuer, health_subject_id\)', 'issuer, ops.marker_key(health_subject_id, health_also))');   -- the event, made before the key
    v_text := regexp_replace(v_text, '(ops\.marker_key\(health_subject_id, health_also\))\)', '\1' || c_none);
    if v_text !~ 'key_row' then raise exception '% has no marker at its end', r.index_name; end if;
    execute format('drop index %s', r.index_name);
    execute v_text;
  end loop;
end $$;

-- 5. Four functions read whole rows of life.obligation. They name their columns now. The version of a rule keeps no key_row.
do $$
declare
  c_item constant text := 'x.obligation_id, x.event_id, x.domain, x.kind, x.service_code, x.title, x.state, x.due_at, x.due_on, x.waiting_on, x.waiting_since, '
    'x.next_review_on, x.row_version, x.created_at, x.health_subject_id';
  r record;
  v_text text;
begin
  for r in select * from (values
      ('life.describe_record(text,uuid,text[],bigint,timestamptz,text)', 'o        life\.obligation;', 'o        record;'),
      ('life.describe_record(text,uuid,text[],bigint,timestamptz,text)', 'select \* into strict o from life\.obligation x', 'select ' || c_item || ' into strict o from life.obligation x'),
      ('life.record_detail(uuid,text)', 'o life\.obligation;', 'o record;'),
      ('life.record_detail(uuid,text)', 'select \* into o from life\.obligation x', 'select ' || c_item || ' into o from life.obligation x'),
      ('life.record_event(jsonb)', 'o life\.obligation;', 'o record;'),
      ('life.record_event(jsonb)', 'select \* into o from life\.obligation x', 'select x.obligation_id, x.state into o from life.obligation x'),
      ('life.record_buckets(timestamptz,text)', 'select o\.\*, b\.\* from day, life\.obligation o',
        'select o.obligation_id, o.event_id, o.due_at, o.due_on, o.created_at, b.* from day, life.obligation o'),
      ('ops.write_rule(text,uuid,boolean,uuid,text,jsonb)', 'health_subject_id,health_also}', 'health_subject_id,health_also,key_row}')) t (name, was, becomes) loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if regexp_count(v_text, r.was) <> 1 then raise exception '%: % is not in one place', r.name, r.was; end if;
    execute regexp_replace(v_text, r.was, r.becomes);
  end loop;
end $$;

-- No version of a record shows how its marker came, the key that marking gave it, or the event that an item stands beside.
create or replace function ops.record_columns(p_table regclass, p_fixed text[] default '{}') returns text[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select array_agg(a.attname::text order by a.attnum) from pg_attribute a
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    and a.attname <> all (array['tenant_id', 'health_subject_id', 'health_also', 'recorded_at', 'created_at', 'row_xid',
      'health_taken', 'person_wrote', 'key_row', 'beside_event_id'] || p_fixed)
    and not exists (select 1 from pg_index i where i.indrelid = p_table and i.indisprimary and a.attnum = any (i.indkey))
$$;
-- The row t of a table as far as the caller may read it, as an expression.
create function ops.row_json(p_table regclass) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select format('(select to_jsonb(r) from (select %s) r)', string_agg(format('t.%I', a.attname), ', ' order by a.attnum)) from pg_attribute a
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and has_column_privilege(p_table, a.attnum, 'SELECT')
$$;
grant execute on function ops.row_json(regclass) to aidar_app;
do $$
declare r record; v_text text;
begin
  for r in select * from (values ('life.refuse_change(regclass,text,uuid,integer,jsonb,text,text)', $r$format\('select to_jsonb\(t\) from %s t where t.%I = \$1', p_table,$r$, 1,
        $r$format('select %s from %s t where t.%I = $1', ops.row_json(p_table), p_table,$r$),
      ('life.write_version(regclass,text,uuid,integer,jsonb,text,text,uuid,uuid,text)', $r$format\('select to_jsonb\(t\) from %s t where %s', p_table,$r$, 2,
        $r$format('select %s from %s t where %s', ops.row_json(p_table), p_table,$r$)) t (name, was, times, becomes) loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if regexp_count(v_text, r.was) <> r.times then raise exception '%: % is not there % times', r.name, r.was, r.times; end if;
    execute regexp_replace(v_text, r.was, r.becomes, 'g');
  end loop;
end $$;

-- 6. A row that takes the marker of its source takes every person of it.
create or replace function source.inherit_marker() returns trigger language plpgsql
  set search_path = pg_catalog, source, pg_temp as $$
begin
  if tg_table_name = 'meeting_revision' then
    select b.health_subject_id, b.health_also into new.health_subject_id, new.health_also from source.meeting_binding b
    where b.tenant_id = new.tenant_id and b.meeting_binding_id = new.meeting_binding_id;
  else
    select r.health_subject_id, r.health_also into new.health_subject_id, new.health_also from source.meeting_revision r
    where r.tenant_id = new.tenant_id and r.meeting_revision_id = new.meeting_revision_id;
  end if;
  if not found then raise exception 'the note is not open to the caller' using errcode = '42501'; end if;
  return new;
end $$;

create or replace function knowledge.mark_edge() returns trigger language plpgsql
  set search_path = pg_catalog, knowledge, pg_temp as $$
declare
  v_seen integer;
  v_ends jsonb;                                                  -- the persons of each end that has some, each list once
  v_own  uuid[] := ops.marker_key(new.health_subject_id, new.health_also);
  v_all  uuid[];
begin
  select count(*), jsonb_agg(distinct to_jsonb(ops.marker_key(n.health_subject_id, n.health_also))) filter (where n.health_subject_id is not null)
    into v_seen, v_ends from knowledge.node n where n.tenant_id = new.tenant_id and n.node_id in (new.from_node_id, new.to_node_id);
  if v_seen < (case when new.to_node_id is null or new.to_node_id = new.from_node_id then 1 else 2 end) then
    raise exception 'an end of the fact is not open to the caller' using errcode = '42501';
  end if;
  v_all := array(select x::uuid from jsonb_array_elements_text(v_ends -> 0) x order by 1);
  if jsonb_array_length(v_ends) > 1 or v_ends is not null and not v_own <@ v_all then
    raise exception 'a fact cannot join the health of two persons' using errcode = '23514';
  elsif v_ends is not null then
    new.health_subject_id := coalesce(new.health_subject_id, v_all[1]);
    new.health_also := nullif(array_remove(v_all, new.health_subject_id), '{}');
  end if;
  return new;
end $$;
