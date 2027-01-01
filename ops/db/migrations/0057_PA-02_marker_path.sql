-- Step PA-02, order 3a of Data Design 16, part 2: a marker that is set later reaches every row that holds the words
-- (Data Design 05, When a marker is set later; 04, aidar_marker).
-- 1. ops.export_object.marker_path says for every table of class T and P which of its columns name a record. ops.marker_gaps
--    finds a table without it and a column that it forgot.
-- 2. ops.take_marker gives a row that names a marked record the persons of that record when the row is made.
-- 3. ops.mark_health and ops.clear_health change the marker of rows that exist. They belong to aidar_marker, which reads
--    keys, references and markers in one workspace, and writes nothing else.
-- 4. access.require_route takes the marker lock, so that no row is made while another transaction marks.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- 1. Where a row points
------------------------------------------------------------------------------------------------------------------------

-- form   own      only its own source or a person marks it. refs then name that source
--        follows  it takes the marker of every record that its refs name
--        keeps    the same, but the marker of another person that it has of its own stays (column health_taken)
--        part     it holds words of what its refs name and of nothing else, so its marker always equals theirs
--        child    no marker of its own: it is read through the row that parent names. When a ref of it is taken, that row is
--        none     no marker and no words about a record of a workspace, with the reason
-- refs   columns that name a record, by ID or by a list of IDs
-- part   those refs of another form that make the row a part
-- parent {table: column}, for a child
-- not    {column: why it names no record whose words the row holds}
-- last   nothing refers to these rows, so they are visited once
-- also   a further way in: a condition about the row t and the IDs $1 that were just taken. It reads the columns in uses
-- while  only as long as this is true does a row of the form keeps keep its marker
-- unless rows that never have a marker
-- by     what gives the marker to a new row in place of ops.take_marker
alter table ops.export_object add column marker_path jsonb;

-- Columns of these names never name a record: who did it, in which request, run or source.
create function ops.names_no_record(p_column text) returns boolean
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select p_column in ('tenant_id', 'health_subject_id', 'health_also', 'key_row', 'subject_id', 'actor', 'actor_id', 'principal_id',
    'activated_by', 'answered_by', 'claimed_by', 'closed_by', 'decided_by', 'leased_by', 'made_by', 'named_by', 'stated_by',
    'receipt_id', 'created_by_receipt', 'run_id', 'connection_id', 'connector_id', 'drive_binding_id', 'folder_binding_id')
    or p_column ~ '(^|_)(account|client_grant)_id$'
$$;
create function ops.path_list(p_path jsonb, p_key text) returns text[]
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array(select jsonb_array_elements_text(p_path -> p_key)), '{}')
$$;
-- The refs that make a row a part of what they name.
create function ops.part_columns(p_path jsonb) returns text[]
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select case p_path ->> 'form' when 'part' then ops.path_list(p_path, 'refs') else ops.path_list(p_path, 'part') end
$$;
-- The ID of a row, when it has one of its own.
create function ops.id_column(p_keys text[]) returns text
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$ select case when cardinality(p_keys) = 2 then p_keys[2] end $$;

-- A regclass as text leaves out the schema ops in these functions, because it is in their search path.
create function ops.full_name(p_table regclass) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.oid = p_table
$$;

-- The columns of a table that aidar_marker may read, and those that it may write.
create function ops.marker_reads(p_table regclass) returns text[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), '{}') from ops.export_object o join pg_attribute a on a.attrelid = o.table_name
  where o.table_name = p_table and a.attnum > 0 and not a.attisdropped and o.marker_path ->> 'form' <> 'none' and (
    a.attname = any (o.key_columns || ops.path_list(o.marker_path, 'refs') || ops.path_list(o.marker_path, 'uses')
      || array(select value from jsonb_each_text(o.marker_path -> 'parent')))
    or a.attname in ('tenant_id', 'health_subject_id', 'health_also', 'health_taken', 'owner_account_id'))
$$;
create function ops.marker_writes(p_table regclass) returns text[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), '{}') from ops.export_object o join pg_attribute a on a.attrelid = o.table_name
  where o.table_name = p_table and a.attnum > 0 and not a.attisdropped and o.marker_path ->> 'form' not in ('none', 'child')
    and a.attname in ('health_subject_id', 'health_also', 'health_taken', 'key_row')
$$;

-- What the register lacks. The release check and a test ask this.
create function ops.marker_gaps() returns table(table_name text, detail text)
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  with o as (select x.*, ops.full_name(x.table_name) as name, x.marker_path ->> 'form' as form, ops.path_list(x.marker_path, 'refs') as refs,
      (select array_agg(a.attname::text) from pg_attribute a where a.attrelid = x.table_name and a.attnum > 0 and not a.attisdropped) as columns
    from ops.export_object x where ops.full_name(x.table_name) ~ '^(source|life|knowledge|report|ops)\.')
  select name, 'no marker_path' from o where marker_path is null
  union all
  select name, 'form ' || form || ' does not fit its columns' from o
  where form not in ('own', 'follows', 'keeps', 'part', 'child', 'none')
    or (form in ('child', 'none')) = ('health_subject_id' = any (columns)) or (form = 'keeps') <> ('health_taken' = any (columns))
    or (form = 'child') <> (marker_path ? 'parent') or form in ('follows', 'keeps', 'part') and refs = '{}'
  union all
  select name, 'column ' || a.attname || ' may name a record, and marker_path does not say so' from o join pg_attribute a on a.attrelid = o.table_name
  where form <> 'none' and a.attnum > 0 and not a.attisdropped and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype) and not ops.names_no_record(a.attname)
    and a.attname is distinct from ops.id_column(key_columns) and a.attname <> all (refs) and not coalesce(marker_path -> 'not' ? a.attname, false)
    and a.attname not in (select value from jsonb_each_text(marker_path -> 'parent'))
  union all
  select name, 'marker_path names a column that is not there: ' || c from o, unnest(refs || ops.path_list(marker_path, 'part') || ops.path_list(marker_path, 'uses')
      || array(select jsonb_object_keys(marker_path -> 'not')) || array(select value from jsonb_each_text(marker_path -> 'parent'))) c where c <> all (columns)
  union all
  select name, 'its parent is not in the register: ' || p from o, jsonb_object_keys(marker_path -> 'parent') p where p not in (select name from o)
  union all
  select name, 'a new row does not take the marker of what it names' from o where form not in ('child', 'none') and refs <> '{}' and not marker_path ? 'by'
    and not exists (select 1 from pg_trigger t where t.tgrelid = o.table_name and t.tgfoid = to_regprocedure('ops.take_marker()') and t.tgenabled = 'O')
$$;

-- The persons of the records with these IDs, one row for each ID that the caller may see, and what the row is a part of. A row
-- without a marker of its own answers for the row that it is read through. ops.set_marker_path writes the body again when a
-- table comes in.
create function ops.marked_of(p_tenant uuid, p_ids uuid[]) returns table(id uuid, persons uuid[], part_of uuid[])
language sql stable set search_path = pg_catalog, ops, pg_temp as $$ select null::uuid, null::uuid[], null::uuid[] where false $$;
-- The persons of those records, without the ones that are a part of p_self.
create function ops.persons_of(p_tenant uuid, p_ids uuid[], p_self uuid default null) returns uuid[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(array_agg(distinct x order by x), '{}') from ops.marked_of(p_tenant, p_ids) m, unnest(m.persons) x where (p_self = any (m.part_of)) is not true
$$;

-- The same for one row of a table that is known, for the trigger of every new row. persons is empty when the caller sees no such row.
create function ops.marker_at(p_table text, p_tenant uuid, p_id uuid, out persons uuid[], out part_of uuid[])
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$ begin end $$;

create function ops.write_marked_of() returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_row   constant text := 'x.%I, ops.marker_key(x.health_subject_id, x.health_also), %s from %s x where x.tenant_id = p_tenant and x.%I';
  c_child constant text := 'c.%I, ops.marker_key(x.health_subject_id, x.health_also), ''{}''::uuid[] from %s c join %s x on x.tenant_id = c.tenant_id and x.%I = c.%I '
    'where c.tenant_id = p_tenant and c.%I';
  v_body text;
  v_one  text;
begin
  -- A child with two possible parents has one statement for each, and only one of them finds a row.
  select string_agg('select ' || q.part || ' = any (p_ids)', E'\n  union all ' order by q.name),
    string_agg(format(E'\n  if p_table = %L then select q.persons, q.part_of into persons, part_of from (select %s = p_id) q (id, persons, part_of); if found then return; end if; end if;', q.target, q.part), '' order by q.name)
    into v_body, v_one from (
    select ops.full_name(o.table_name) as name, ops.full_name(o.table_name) as target, format(c_row, ops.id_column(o.key_columns),
        'array[' || coalesce((select string_agg(format('x.%I', c), ', ') from unnest(ops.part_columns(o.marker_path)) c), '') || ']::uuid[]', o.table_name, ops.id_column(o.key_columns)) as part
    from ops.export_object o where o.marker_path ->> 'form' not in ('child', 'none') and not o.marker_path ? 'last' and ops.id_column(o.key_columns) is not null
      -- The runtime role sees nothing of a job or a run that it has no right to read, and no row takes a marker from one.
      and (select has_column_privilege('aidar_app', a.attrelid, a.attnum, 'SELECT') from pg_attribute a where a.attrelid = o.table_name and a.attname = 'health_also')
    union all
    select ops.full_name(o.table_name) || p.key, ops.full_name(o.table_name), format(c_child, ops.id_column(o.key_columns), o.table_name, p.key, ops.id_column(r.key_columns), p.value, ops.id_column(o.key_columns))
    from ops.export_object o cross join lateral jsonb_each_text(o.marker_path -> 'parent') p
      join ops.export_object r on ops.full_name(r.table_name) = p.key and ops.id_column(r.key_columns) is not null and r.marker_path ->> 'form' <> 'child'
    where o.marker_path ->> 'form' = 'child' and ops.id_column(o.key_columns) is not null) q;
  execute format('create or replace function ops.marked_of(p_tenant uuid, p_ids uuid[]) returns table(id uuid, persons uuid[], part_of uuid[])
    language sql stable set search_path = pg_catalog, ops, pg_temp as %L', E'\n  ' || v_body || E'\n');
  execute format('create or replace function ops.marker_at(p_table text, p_tenant uuid, p_id uuid, out persons uuid[], out part_of uuid[])
    language plpgsql stable set search_path = pg_catalog, ops, pg_temp as %L', 'begin' || v_one || E'\nend');
end $$;

------------------------------------------------------------------------------------------------------------------------
-- 2. A new row takes the marker of what it names
------------------------------------------------------------------------------------------------------------------------

-- The arguments: how the table takes a marker, its own ID, the columns with a foreign key, each with its table, the other
-- columns, and whether the row comes last. What was written for the row itself, such as the statement of an entry, is a part
-- of it and gives it nothing. It reads in statements of its own, after access.require_route took the marker lock.
-- A row that goes on from an earlier one (previous_id) has the marker of that one. What both name gives it nothing more.
create function ops.take_marker() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_row   jsonb := to_jsonb(new);
  v_id    uuid := v_row ->> tg_argv[1];
  v_own   uuid[];
  v_taken uuid[] := '{}';
  v_all   uuid[];
  v_found record;
  v_ref   text;
  v_same  text[] := '{}';
begin
  -- aidar_ctx writes about accounts, clients, sources and jobs, and its functions pass the marker of a source.
  if current_user = 'aidar_ctx' then return new; end if;
  if v_row ->> 'previous_id' is not null then
    select array_agg(b.key) into v_same from life.obligation o, jsonb_each_text(jsonb_build_object('case_id', o.case_id, 'repeat_evidence_id', o.repeat_evidence_id)) b
    where o.tenant_id = new.tenant_id and o.obligation_id = (v_row ->> 'previous_id')::uuid and b.value = v_row ->> b.key;
  end if;
  foreach v_ref in array string_to_array(tg_argv[2], ',') loop
    continue when v_row ->> split_part(v_ref, ' ', 1) is null or split_part(v_ref, ' ', 1) = any (v_same);
    v_found := ops.marker_at(split_part(v_ref, ' ', 2), new.tenant_id, (v_row ->> split_part(v_ref, ' ', 1))::uuid);
    if v_found.persons is null and tg_table_schema <> 'ops' then
      raise exception 'a record that a new row of % names is not open to the caller', tg_table_name using errcode = '42501';
    elsif v_found.persons <> '{}' and (v_id = any (v_found.part_of)) is not true then
      v_taken := v_taken || v_found.persons;
    end if;
  end loop;
  v_own := ops.marker_key(new.health_subject_id, new.health_also);
  -- An audit row, a receipt or the like names its record by kind and ID only, and its writer passes the first person of it.
  -- Without one there is nothing to add.
  if tg_argv[3] <> '' and (v_own <> '{}' or tg_argv[4] <> 'last' or tg_table_schema <> 'ops') then
    v_all := ops.ids_in((select jsonb_agg(v_row -> c) from unnest(string_to_array(tg_argv[3], ',')) c));
    if v_all <> '{}' then v_taken := v_taken || ops.persons_of(new.tenant_id, v_all, v_id); end if;
  end if;
  if v_taken <> '{}' then
    v_all := ops.marker_key(null, v_own || v_taken);
    new.health_subject_id := coalesce(new.health_subject_id, v_all[1]);
    new.health_also := nullif(array_remove(v_all, new.health_subject_id), '{}');
  end if;
  if tg_argv[0] in ('keeps', 'takes') then new.health_taken := v_taken <> '{}'; end if;
  return new;
end $$;

-- A child has no marker of its own, so its parent must have every person of what the child names. The arguments: the parent,
-- its ID, the column that names it, the columns as above, and when the parent need not have them.
create function ops.check_parent() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_row   jsonb := to_jsonb(new);
  v_taken uuid[] := '{}';
  v_named uuid[];
  v_fits  boolean;
  v_ref   text;
begin
  foreach v_ref in array string_to_array(tg_argv[3], ',') loop
    continue when v_row ->> split_part(v_ref, ' ', 1) is null;
    v_taken := v_taken || (ops.marker_at(split_part(v_ref, ' ', 2), new.tenant_id, (v_row ->> split_part(v_ref, ' ', 1))::uuid)).persons;
  end loop;
  v_named := ops.ids_in((select jsonb_agg(v_row -> c) from unnest(string_to_array(tg_argv[4], ',')) c));
  if v_named <> '{}' then v_taken := v_taken || ops.persons_of(new.tenant_id, v_named); end if;
  if v_taken <@ coalesce((ops.marker_at(tg_argv[0], new.tenant_id, (v_row ->> tg_argv[2])::uuid)).persons, '{}') then return null; end if;
  execute format('select %s from %s t where t.tenant_id = $1 and t.%I = $2', tg_argv[5], tg_argv[0], tg_argv[1]) into v_fits using new.tenant_id, (v_row ->> tg_argv[2])::uuid;
  if v_fits is not true then
    raise exception 'a row of % names a record with a health marker that % does not have', tg_table_name, tg_argv[0] using errcode = '23514';
  end if;
  return null;
end $$;
grant execute on function ops.marked_of(uuid, uuid[]), ops.marker_at(text, uuid, uuid), ops.persons_of(uuid, uuid[], uuid), ops.take_marker(), ops.check_parent() to aidar_app;

-- The functions of Aidar that the rules and generated columns of a table ask whenever a row changes.
create function ops.row_functions(p_table regclass) returns setof regprocedure
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select distinct d.refobjid::regprocedure from pg_depend d where d.refclassid = 'pg_proc'::regclass and (
    d.classid = 'pg_constraint'::regclass and d.objid in (select k.oid from pg_constraint k where k.conrelid = p_table)
    or d.classid = 'pg_attrdef'::regclass and d.objid in (select f.oid from pg_attrdef f join pg_attribute a on a.attrelid = f.adrelid and a.attnum = f.adnum
      where f.adrelid = p_table and a.attgenerated <> ''))
$$;
-- Every table of class T and P calls this once, after ops.register_table. It stores the path, gives aidar_marker its rights
-- on the columns that the path names, and makes the trigger for new rows.
create function ops.set_marker_path(p_table regclass, p_path jsonb) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_rule constant text := 'tenant_id = (select access.ctx_tenant())';
  v_form   text := p_path ->> 'form';
  v_reads  text[];
  v_writes text[];
  v_sure   text;
  v_other  text;
  v_while  text := replace(p_path ->> 'while', 't.', 'new.');
  v_unless text := replace(p_path ->> 'unless', 't.', 'new.');
  v_args   text;
  r        record;
begin
  update ops.export_object set marker_path = p_path where table_name = p_table;
  if not found then raise exception '% is not in the register', p_table using errcode = '22023'; end if;
  if v_form = 'none' then return; end if;
  v_reads := ops.marker_reads(p_table);
  v_writes := ops.marker_writes(p_table);
  execute format('grant select (%s) on %s to aidar_marker', (select string_agg(quote_ident(c), ', ') from unnest(v_reads) c), p_table);
  execute format('create policy marker_read on %s for select to aidar_marker using (%s)', p_table, c_rule);
  if v_writes <> '{}' then
    execute format('grant update (%s) on %s to aidar_marker', (select string_agg(quote_ident(c), ', ') from unnest(v_writes) c), p_table);
    execute format('create policy marker_write on %s for update to aidar_marker using (%s) with check (%s)', p_table, c_rule, c_rule);
    for r in select f from ops.row_functions(p_table) f loop
      execute format('grant execute on function %s to aidar_marker', r.f);
    end loop;
  end if;
  if ops.path_list(p_path, 'refs') <> '{}' and not p_path ? 'by' then
    -- A generated column has no value yet when the trigger runs, so the columns that it is made from stand for it.
    select coalesce(string_agg(distinct c.name || ' ' || c.target, ','), ''), coalesce(string_agg(distinct c.name, ',') filter (where c.target is null), '') into v_sure, v_other from (
      -- A key that is tested at the end can name a row that comes later.
      select a.attname::text as name, (select ops.full_name(k.confrelid) from pg_constraint k where k.conrelid = p_table and k.contype = 'f' and a.attnum = any (k.conkey) and not k.condeferrable) as target
      from pg_attribute a where a.attrelid = p_table and a.attname = any (ops.path_list(p_path, 'refs')) and (a.attgenerated = '' or v_form = 'child')
      union all
      select b.attname::text, null from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        join pg_depend x on x.classid = 'pg_attrdef'::regclass and x.objid = d.oid and x.refobjid = p_table and x.refobjsubid <> a.attnum
        join pg_attribute b on b.attrelid = p_table and b.attnum = x.refobjsubid
      where a.attrelid = p_table and a.attname = any (ops.path_list(p_path, 'refs')) and a.attgenerated <> '' and v_form <> 'child') c;
    if v_form = 'child' then
      for r in select q.key as parent, q.value as col, o.key_columns, o.marker_path as path from jsonb_each_text(p_path -> 'parent') q
          join ops.export_object o on ops.full_name(o.table_name) = q.key loop
        execute format('create trigger check_parent after insert on %s for each row when (new.%I is not null) execute function ops.check_parent(%L, %L, %L, %L, %L, %L)',
          p_table, r.col, r.parent, ops.id_column(r.key_columns), r.col, v_sure, v_other, coalesce(r.path ->> 'while', r.path ->> 'unless', 'false'));
      end loop;
    else
      v_args := format('%L, %L, %L, %L', (select coalesce(ops.id_column(o.key_columns), '') from ops.export_object o where o.table_name = p_table), v_sure, v_other, case when p_path ? 'last' then 'last' else '' end);
      execute format('create trigger take_marker before insert on %s for each row %s execute function ops.take_marker(%L, %s)', p_table,
        coalesce('when (not (' || v_unless || '))', 'when (' || v_while || ')', ''), case v_form when 'keeps' then 'keeps' else '' end, v_args);
      if v_while is not null then
        execute format('create trigger take_marker_always before insert on %s for each row when ((%s) is not true) execute function ops.take_marker(%L, %s)',
          p_table, v_while, 'takes', v_args);
      end if;
    end if;
  end if;
  if exists (select 1 from ops.export_object o where o.marker_path is not null) then perform ops.write_marked_of(); end if;
end $$;

grant usage on schema access, source, life, knowledge, report, ops to aidar_marker;
grant select (table_name, key_columns, marker_path) on ops.export_object to aidar_marker;
set local role aidar_ctx;
grant execute on function access.ctx() to aidar_marker;
set local role aidar_ddl;
grant execute on function access.ctx_tenant(), access.ctx_kind(), access.ctx_actor(), access.ctx_subjects(text), ops.marker_key(uuid, uuid[]),
  ops.ids_in(jsonb), ops.path_list(jsonb, text), ops.part_columns(jsonb), ops.id_column(text[]), ops.marked_of(uuid, uuid[]), ops.persons_of(uuid, uuid[], uuid) to aidar_marker;

-- These two refused a row that lacked the marker of its event. From now on such a row takes it.
drop trigger keep_marker on life.obligation;
drop trigger keep_marker on life.proposal;
drop trigger keep_marker on report.daily_log;
drop trigger keep_marker on life.event_evidence;

do $$
declare r record;
begin
  for r in select * from (values
    -- Things of their own, and what a source or a person says about itself.
    (1, 'source.connection', '{"form": "own"}'),
    (1, 'source.drive_binding', '{"form": "own"}'),
    (1, 'source.folder_binding', '{"form": "own"}'),
    (1, 'source.meeting_binding', '{"form": "own"}'),
    (1, 'source.coverage', '{"form": "own"}'),
    (1, 'source.scan_checkpoint', '{"form": "own"}'),
    (1, 'source.read_request', '{"form": "own", "not": {"connection_ids": "sources, and the request is never about a person"}}'),
    (1, 'source.upload', '{"form": "own", "not": {"item_revision_id": "the file that came of it. The row holds no word of it"}}'),
    (1, 'source.drive_item', '{"form": "own", "not": {"current_revision_id": "a revision of this item"}}'),
    (1, 'source.source_event', '{"form": "own", "not": {"event_id": "what came of the message. The row holds the key of the message only"}}'),
    (1, 'source.evidence', '{"form": "follows", "refs": ["item_revision_id", "written_for"], "part": ["written_for"], "not": {"source_ledger_id": "an inherited line that belongs to one person for good"}}'),
    (1, 'source.meeting_revision', '{"form": "own", "refs": ["meeting_binding_id", "evidence_id"], "by": "source.inherit_marker", "not": {"occurrence_event_id": "the note keeps the classification of its own source"}}'),
    (1, 'source.filing', '{"form": "own", "refs": ["item_revision_id"], "not": {"event_id": "a file keeps the classification of its own source", "counterparty_contact_id": "a person or a company, a thing of its own"}}'),
    (1, 'source.intake', '{"form": "own", "refs": ["item_revision_id"]}'),
    (1, 'life.contact', '{"form": "own", "refs": ["evidence_id"], "not": {"merged_into": "another entry of the same person, with a marker of its own"}}'),
    (1, 'life.vehicle', '{"form": "own", "refs": ["evidence_id"]}'),
    (1, 'life.membership_plan', '{"form": "own", "refs": ["evidence_id"]}'),
    (1, 'life.contract', '{"form": "own", "refs": ["evidence_id"]}'),
    (1, 'life.offer', '{"form": "own", "refs": ["evidence_id"]}'),
    (1, 'life.reward_statement', '{"form": "own", "refs": ["evidence_id"]}'),
    (1, 'knowledge.node', '{"form": "own"}'),
    (1, 'knowledge.suppression', '{"form": "own", "not": {"decision_id": "it holds a key and no word"}}'),
    (1, 'knowledge.pin', '{"form": "own", "not": {"record_id": "it holds the ID only, and is not shown for a record that the caller may not read"}}'),
    (1, 'ops.run', '{"form": "own"}'),
    (1, 'ops.job', '{"form": "own", "not": {"object_id": "it holds identifiers only"}}'),
    (1, 'ops.config', '{"form": "own"}'),
    (1, 'ops.rules', '{"form": "own"}'),
    (1, 'ops.permission_history', '{"form": "own"}'),
    (1, 'report.brief', '{"form": "own"}'),
    (1, 'report.generation', '{"form": "own"}'),
    (1, 'report.projection', '{"form": "own", "not": {"snapshot_id": "the name of a snapshot. marked_seq of ops.tenant_clock ends it"}}'),
    (1, 'report.projection_history', '{"form": "own"}'),
    (1, 'report.notes_export', '{"form": "own"}'),
    -- Entries and open items. Each can be about the health of somebody else than its case.
    (2, 'life.event', '{"form": "keeps", "refs": ["for_item_id"], "part": ["for_item_id"], "uses": ["person_wrote"],
      "also": "t.person_wrote and t.event_id in (select l.event_id from knowledge.case_link l where l.tenant_id = t.tenant_id and l.case_id = any ($1) and l.decision <> ''rejected'')"}'),
    (2, 'life.obligation', '{"form": "keeps", "refs": ["event_id", "case_id", "beside_event_id", "previous_id", "repeat_evidence_id"],
      "not": {"closure_evidence_id": "what closed it. The row holds the state only"}}'),
    (2, 'life.expense', '{"form": "keeps", "refs": ["vehicle_id", "case_id", "evidence_id"]}'),
    (2, 'life.odometer_reading', '{"form": "keeps", "refs": ["vehicle_id", "evidence_id"]}'),
    (2, 'life.invoice', '{"form": "keeps", "refs": ["contract_id", "evidence_id"], "not": {"settlement_evidence_id": "what paid it. The row holds the state only"}}'),
    (2, 'life.proposal', '{"form": "keeps", "refs": ["event_id", "record_id"], "uses": ["kind"], "while": "t.kind = ''entry'' and t.record_id is null"}'),
    -- What is said about a record, or made from it.
    (3, 'knowledge.case', '{"form": "part", "refs": ["case_id"]}'),
    (3, 'knowledge.case_link', '{"form": "part", "refs": ["case_id", "event_id", "evidence_id"], "uses": ["decision"]}'),
    (3, 'knowledge.typed_edge', '{"form": "follows", "refs": ["from_node_id", "to_node_id"], "by": "knowledge.mark_edge",
      "also": "t.edge_id in (select b.edge_id from knowledge.edge_basis b where b.tenant_id = t.tenant_id and b.evidence_id = any ($1)) and not exists (select 1 from knowledge.edge_basis b join source.evidence s on s.tenant_id = b.tenant_id and s.evidence_id = b.evidence_id where b.tenant_id = t.tenant_id and b.edge_id = t.edge_id and b.role = ''supports'' and $2 <> all (ops.marker_key(s.health_subject_id, s.health_also)))"}'),
    (3, 'knowledge.decision', '{"form": "follows", "refs": ["expected_version_id"],
      "also": "t.decision_id in (select x from knowledge.edge_version v, unnest(array[v.written_by_decision, v.closed_by_decision]) x where v.tenant_id = t.tenant_id and v.edge_version_id = any ($1))"}'),
    (3, 'knowledge.experience', '{"form": "follows", "refs": ["case_id"]}'),
    (3, 'knowledge.important_memory', '{"form": "follows", "refs": ["evidence_id"]}'),
    (3, 'knowledge.issue', '{"form": "follows", "refs": ["event_ids"]}'),
    (3, 'knowledge.wiki_subject', '{"form": "follows", "refs": ["node_id"]}'),
    (3, 'life.record_version', '{"form": "part", "refs": ["record_id"], "not": {"evidence_id": "the statement or document of the record, which carries its marker itself"}}'),
    (3, 'life.external_target', '{"form": "follows", "refs": ["event_id"]}'),
    (3, 'life.meeting_claim', '{"form": "follows", "refs": ["meeting_revision_id", "entity_node_id", "became_id"], "by": "source.inherit_marker", "not": {"locator_id": "a place in the same note"}}'),
    (3, 'life.household', '{"form": "follows", "refs": ["event_id", "evidence_id"]}'),
    (3, 'life.maintenance', '{"form": "follows", "refs": ["vehicle_id", "evidence_id"]}'),
    (3, 'life.trip', '{"form": "follows", "refs": ["vehicle_id", "evidence_id"]}'),
    (3, 'life.vehicle_notice', '{"form": "follows", "refs": ["vehicle_id", "evidence_id"]}'),
    (3, 'life.urgent_notice', '{"form": "follows", "refs": ["record_id", "evidence_id"], "uses": ["kind"], "unless": "t.kind = ''vehicle_safety''", "not": {"locator_id": "a place in the same evidence"}}'),
    -- A mark in a mail of somebody's health that names no person: the line waits for the owner of the source, who alone sees it.
    (3, 'ops.exception', '{"form": "follows", "refs": ["object_id", "evidence_id"], "uses": ["kind"], "unless": "t.kind = ''marked_urgent_unplaced''"}'),
    (3, 'report.brief_section', '{"form": "follows", "refs": ["names"], "not": {"brief_id": "the edition has no marker. Each section has its own"}}'),
    (3, 'report.monitor_result', '{"form": "follows", "refs": ["rule_id"], "not": {"brief_id": "the edition has no marker"}}'),
    (3, 'report.kept_edition', '{"form": "follows", "refs": ["vehicle_id", "case_id", "names"], "not": {"previous_edition_id": "each edition names what it rests on itself"}}'),
    (3, 'report.period_summary', '{"form": "follows", "refs": ["names"]}'),
    -- Nothing refers to these.
    (4, 'report.daily_log', '{"form": "part", "refs": ["object_id"], "last": true, "not": {"supersedes": "an earlier line about the same record"}}'),
    (4, 'report.event_index', '{"form": "follows", "refs": ["event_id"], "last": true, "by": "report.fill_event_index"}'),
    (4, 'knowledge.memory_entry', '{"form": "follows", "refs": ["object_id"], "last": true}'),
    (4, 'knowledge.search_document', '{"form": "follows", "refs": ["object_id"], "last": true}'),
    (4, 'knowledge.vector', '{"form": "follows", "refs": ["object_id"], "last": true}'),
    (4, 'ops.audit_event', '{"form": "follows", "refs": ["object_id"], "last": true}'),
    (4, 'ops.outbox', '{"form": "follows", "refs": ["object_id"], "last": true}'),
    (4, 'ops.receipt', '{"form": "follows", "refs": ["names"], "last": true}'),
    (4, 'ops.version_history', '{"form": "follows", "refs": ["record_id"], "last": true}'),
    -- Read through another row.
    (5, 'life.event_version', '{"form": "child", "parent": {"life.event": "event_id"}}'),
    (5, 'life.event_evidence', '{"form": "child", "parent": {"life.event": "event_id"}, "refs": ["evidence_id"]}'),
    (5, 'life.reminder', '{"form": "child", "parent": {"life.obligation": "obligation_id", "life.event": "event_id"}}'),
    (5, 'life.proposal_revision', '{"form": "child", "parent": {"life.proposal": "proposal_id"}, "refs": ["names", "evidence_id"]}'),
    (5, 'life.proposal_item', '{"form": "child", "parent": {"life.proposal": "proposal_id"}, "refs": ["object_id"]}'),
    (5, 'life.proposal_decision', '{"form": "child", "parent": {"life.proposal": "proposal_id"}}'),
    (5, 'life.effect', '{"form": "child", "parent": {"life.external_target": "external_target_id", "life.proposal": "proposal_id"}}'),
    (6, 'life.effect_check', '{"form": "child", "parent": {"life.effect": "effect_id"}}'),
    (5, 'life.claim_decision', '{"form": "child", "parent": {"life.meeting_claim": "claim_id"}}'),
    (5, 'life.urgent_notice_event', '{"form": "child", "parent": {"life.urgent_notice": "notice_id"}, "refs": ["evidence_id"]}'),
    (5, 'knowledge.node_version', '{"form": "child", "parent": {"knowledge.node": "node_id"}}'),
    (5, 'knowledge.edge_version', '{"form": "child", "parent": {"knowledge.typed_edge": "edge_id"}, "uses": ["written_by_decision", "closed_by_decision"],
      "not": {"object_node_id": "the end of the fact, which the fact names itself", "origin_version_id": "a version of the same fact",
      "written_by_decision": "the decision follows the fact", "closed_by_decision": "the decision follows the fact"}}'),
    (5, 'knowledge.edge_basis', '{"form": "child", "parent": {"knowledge.typed_edge": "edge_id"}, "uses": ["evidence_id", "role"],
      "not": {"edge_version_id": "a version of the same fact", "decision_id": "the decision follows the fact", "locator_id": "a place in the same evidence",
      "evidence_id": "a fact takes the marker when all its support is taken. typed_edge says so"}}'),
    (5, 'knowledge.wiki_authored_section', '{"form": "child", "parent": {"knowledge.wiki_subject": "wiki_subject_id"}, "not": {"section_id": "the section itself, over all its revisions"}}'),
    (5, 'knowledge.wiki_evidence', '{"form": "child", "parent": {"knowledge.wiki_subject": "wiki_subject_id"}, "not": {"edge_version_id": "a pointer. The page is computed and shows what the caller may read", "fact_id": "a pointer, as before"}}'),
    (5, 'source.item_revision', '{"form": "child", "parent": {"source.drive_item": "drive_item_id"}}'),
    (5, 'source.locator', '{"form": "child", "parent": {"source.evidence": "evidence_id"}}'),
    (5, 'source.projection_source', '{"form": "child", "parent": {"source.evidence": "evidence_id"}, "not": {"derived_id": "it holds identifiers only"}}'),
    (5, 'source.scope_rule', '{"form": "child", "parent": {"source.connection": "connection_id", "source.drive_binding": "drive_binding_id"}}'),
    (5, 'report.delivery', '{"form": "child", "parent": {"report.brief": "brief_id"}, "not": {"evidence_id": "the proof that the edition was sent"}}'),
    -- No marker, and no words about a record of a workspace.
    (7, 'ops.issues', '{"form": "none", "reason": "an inherited line that belongs to the person in subject_id for good"}'),
    (7, 'ops.local_rules', '{"form": "none", "reason": "a rule about the health of the person in subject_id"}'),
    (7, 'ops.run_log', '{"form": "none", "reason": "an inherited line that belongs to the person in subject_id for good"}'),
    (7, 'ops.source_ledger', '{"form": "none", "reason": "an inherited line that belongs to the person in subject_id for good"}'),
    (7, 'ops.tenant_clock', '{"form": "none", "reason": "integers"}'),
    (7, 'ops.tombstone', '{"form": "none", "reason": "keys of rows that are gone"}'),
    (7, 'ops.revocation_journal', '{"form": "none", "reason": "identifiers and states"}'),
    (7, 'ops.capability', '{"form": "none", "reason": "belongs to no workspace"}'),
    (7, 'ops.export_object', '{"form": "none", "reason": "belongs to no workspace"}'),
    (7, 'ops.schema_migration', '{"form": "none", "reason": "belongs to no workspace"}'),
    (7, 'ops.usage_bucket', '{"form": "none", "reason": "belongs to no workspace"}')) t (step, name, path) order by 1, 2 loop
    perform ops.set_marker_path(r.name::regclass, r.path::jsonb);
  end loop;
end $$;
do $$
declare v_gaps text := (select string_agg(table_name || ': ' || detail, E'\n') from ops.marker_gaps());
begin
  if v_gaps is not null then raise exception E'the register of markers has gaps:\n%', v_gaps; end if;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- 3. The marker of rows that exist
------------------------------------------------------------------------------------------------------------------------

-- What a row names: its own columns, those of its children, and the cases of an entry that a person wrote. Without the parts
-- of the row itself. It runs with the rights of its caller.
create function ops.names_of(p_table regclass, p_id uuid) returns uuid[]
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_read constant text := 'select ops.ids_in(jsonb_agg(%s)) from %s t where t.tenant_id = (select access.ctx_tenant()) and t.%I = $1';
  v_names uuid[] := '{}';
  v_more  uuid[];
  r       record;
begin
  for r in select o.table_name, x.col, ops.path_list(o.marker_path, 'refs') as refs from ops.export_object o cross join lateral (
      select ops.id_column(o.key_columns) as col where o.table_name = p_table
      union all select p.value from jsonb_each_text(o.marker_path -> 'parent') p where p.key = ops.full_name(p_table)) x
      where ops.path_list(o.marker_path, 'refs') <> '{}' loop
    execute format(c_read, (select 'jsonb_build_array(' || string_agg(format('t.%I', c), ', ') || ')' from unnest(r.refs) c), r.table_name, r.col) into v_more using p_id;
    v_names := v_names || v_more;
  end loop;
  if ops.full_name(p_table) = 'life.event' then
    select v_names || coalesce(array_agg(l.case_id), '{}') into v_names from knowledge.case_link l join life.event e on e.tenant_id = l.tenant_id and e.event_id = l.event_id
    where l.tenant_id = (select access.ctx_tenant()) and l.event_id = p_id and l.decision <> 'rejected' and e.person_wrote;
  end if;
  return array(select m.id from ops.marked_of(access.ctx_tenant(), array_remove(v_names, p_id)) m group by m.id having bool_and((p_id = any (m.part_of)) is not true));
end $$;

-- The condition that one of these columns names one of the rows $1.
create function ops.names_one_of(p_table regclass, p_columns text[]) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select string_agg(format(case a.atttypid when 'uuid[]'::regtype then 't.%I && $1' else 't.%I = any ($1)' end, a.attname), ' or ' order by a.attnum)
  from pg_attribute a where a.attrelid = p_table and a.attname = any (p_columns)
$$;

-- The statement of ops.spread_marker for one table. $1 the rows that were just taken, $2 the person, $3 the wrong persons,
-- $4 rows whose child names one of $1, $5 the rows that were taken before, $6 the workspace. It gives the IDs to go on from,
-- and the rows that it wrote, or those that have the person from one of $1.
create function ops.spread_statement(p_table regclass, p_keys text[], p_path jsonb, p_write boolean) returns text
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_marker  constant text := 'ops.marker_key(t.health_subject_id, t.health_also)';
  v_own     text := quote_ident(ops.id_column(p_keys));
  v_keeps   boolean := p_path ->> 'form' = 'keeps';
  v_keys    text := (select string_agg(format('t.%I', k), ', ') from unnest(p_keys) k);
  v_join    text := (select string_agg(format('t.%1$I = h.%1$I', k), ' and ') from unnest(p_keys) k);
  v_account text := case when 'owner_account_id' = any (ops.marker_reads(p_table)) then 't.owner_account_id' else 'null::uuid' end;
  v_row     text := format('%s as id, %s as persons, %s as account', coalesce('t.' || v_own, 'null::uuid'), c_marker, v_account);
  v_hit     text;
  v_stays   text;
  v_found   text;
begin
  v_hit := 't.tenant_id = $6 and (' || ops.names_one_of(p_table, ops.path_list(p_path, 'refs')) || coalesce(' or (' || (p_path ->> 'also') || ')', '')
    || coalesce(' or t.' || v_own || ' = any ($4)', '') || ')'
    -- The row of a case has the ID of its event, and that one was taken before it.
    || case when ops.id_column(p_keys) = any (ops.path_list(p_path, 'refs')) then '' else coalesce(' and t.' || v_own || ' <> all ($5)', '') end
    || coalesce(' and (' || (p_path ->> 'unless') || ') is not true', '');
  if v_keeps then
    -- It has a marker of its own. What the row is a part of decides about it in any case.
    v_stays := 't.health_subject_id is not null and not t.health_taken' || coalesce(' and (' || (p_path ->> 'while') || ')', '')
      || coalesce(' and (' || ops.names_one_of(p_table, ops.part_columns(p_path)) || ') is not true', '')
      || case when p_write then format(' and $2 <> all (%1$s) and not %1$s && $3', c_marker) else '' end;
    v_hit := v_hit || ' and (' || v_stays || ') is not true';
  end if;
  if p_write then
    v_found := format('update %s t set health_subject_id = coalesce(t.health_subject_id, $2), health_also = case when t.health_subject_id is not null then array_append(t.health_also, $2) end%s%s
      from hit h where %s and $2 <> all (h.had) returning %s', p_table, case when v_keeps then ', health_taken = true' end,
      case when 'key_row' = any (ops.marker_writes(p_table)) then ', key_row = t.' || v_own end, v_join, v_row);
  else
    v_found := format('select %s from hit h join %s t on %s where $2 = any (h.had) and %s', v_row, p_table, v_join, case p_path ->> 'form' when 'part' then 'false' else 'true' end);
  end if;
  return format('with hit as materialized (select %s, %s as had from %s t where %s), found as (%s) select %s, (select jsonb_agg(to_jsonb(f)) from found f)',
    v_keys, c_marker, p_table, v_hit, v_found, coalesce('(select array_agg(' || v_own || ') from hit)', 'null::uuid[]'));
end $$;

-- The persons whose health the caller may read and write. One who is readable only through a write route does not count.
create function ops.full_rights() returns uuid[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select array(select x from unnest(access.ctx_subjects('health.read')) x where x = any (access.ctx_subjects('health.write'))
    and not coalesce(access.ctx() -> 'write_only', '[]') ? x::text)
$$;
-- The same for reading alone.
create function ops.read_rights() returns uuid[]
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select array(select x from unnest(access.ctx_subjects('health.read')) x where not coalesce(access.ctx() -> 'write_only', '[]') ? x::text)
$$;
-- One transaction marks in a workspace at a time, and no row that names a record is made beside it.
create function ops.lock_markers(p_alone boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare c_key constant bigint := hashtextextended('marker/' || access.ctx_tenant(), 0);
begin
  if p_alone then perform pg_advisory_xact_lock(c_key); else perform pg_advisory_xact_lock_shared(c_key); end if;
end $$;

-- The row that a marker is set on or taken from: an event that was made for an open item follows its item, and the row of a
-- case the event of the case. Empty when the caller may not read it.
create function ops.marked_row(p_table regclass, p_record uuid) returns table(name regclass, id uuid, persons uuid[])
language plpgsql stable set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_table   regclass := p_table;
  v_record  uuid := p_record;
  v_item    uuid;
  v_path    jsonb;
  v_keys    text[];
  v_persons uuid[];
  v_account uuid;
  v_found   integer;
begin
  if ops.full_name(v_table) = 'knowledge.case' then v_table := to_regclass('life.event'); end if;
  if ops.full_name(v_table) = 'life.event' then
    select e.for_item_id into v_item from life.event e where e.tenant_id = access.ctx_tenant() and e.event_id = v_record;
    if v_item is not null then
      v_table := to_regclass('life.obligation');
      v_record := v_item;
    end if;
  end if;
  select o.marker_path, o.key_columns into v_path, v_keys from ops.export_object o where o.table_name = v_table;
  if v_path ->> 'form' not in ('own', 'follows', 'keeps') or v_path ? 'last' or ops.id_column(v_keys) is null then
    raise exception 'nobody marks a row of % by itself', v_table using errcode = '22023';
  end if;
  execute format('select array_remove(t.health_subject_id || t.health_also, null), %s from %s t where t.tenant_id = $1 and t.%I = $2',
    case when 'owner_account_id' = any (ops.marker_reads(v_table)) then 't.owner_account_id' else 'null::uuid' end, v_table, ops.id_column(v_keys))
    into v_persons, v_account using access.ctx_tenant(), v_record;
  get diagnostics v_found = row_count;
  if v_found = 1 and access.ctx_allows(split_part(ops.full_name(v_table), '.', 1) || '.read') and v_persons <@ ops.read_rights() and coalesce(v_account = access.ctx_actor(), true) then
    return query select v_table, v_record, v_persons;
  end if;
end $$;
create function ops.set_marker(p_table regclass, p_id uuid, p_persons uuid[], p_taken boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute (select format('update %s t set health_subject_id = $3[1], health_also = nullif($3[2:], ''{}'')%s%s where t.tenant_id = $1 and t.%I = $2', p_table,
      case when 'health_taken' = any (ops.marker_writes(p_table)) then ', health_taken = $4' end,
      case when 'key_row' = any (ops.marker_writes(p_table)) then format(', key_row = t.%I', ops.id_column(o.key_columns)) end, ops.id_column(o.key_columns))
    from ops.export_object o where o.table_name = p_table) using access.ctx_tenant(), p_id, p_persons, p_taken;
  -- A snapshot from before this transaction is never read again.
  update ops.tenant_clock c set marked_seq = c.change_seq + 1 where c.tenant_id = access.ctx_tenant();
end $$;

-- Rows of ops.spread_marker as the caller may hear of them, each once.
create function ops.rows_to_say(p_rows jsonb) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('table', r.table_name, 'id', r.id) order by r.table_name, r.id), '[]') from (
    select distinct on (x.table_name, x.id) x.table_name, x.id, x.persons, x.account
    from rows from (jsonb_to_recordset(p_rows) as (table_name text, id uuid, persons uuid[], account uuid)) with ordinality x (table_name, id, persons, account, place)
    where x.id is not null order by x.table_name, x.id, x.place desc) r
  where r.persons <@ ops.read_rights() and coalesce(r.account = access.ctx_actor(), true) and access.ctx_allows(split_part(r.table_name, '.', 1) || '.read')
$$;

grant execute on function access.ctx_allows(text), ops.names_of(regclass, uuid), ops.names_one_of(regclass, text[]), ops.spread_statement(regclass, text[], jsonb, boolean),
  ops.marker_reads(regclass), ops.marker_writes(regclass), ops.full_name(regclass), ops.full_rights(), ops.read_rights(), ops.lock_markers(boolean), ops.marked_row(regclass, uuid),
  ops.set_marker(regclass, uuid, uuid[], boolean), ops.rows_to_say(jsonb) to aidar_marker;
-- The triggers of the tables that it changes ask for the time.
grant execute on function ops.clock_now() to aidar_marker;
grant select (tenant_id, change_seq, marked_seq), update (marked_seq) on ops.tenant_clock to aidar_marker;
create policy marker_read on ops.tenant_clock for select to aidar_marker using (tenant_id = (select access.ctx_tenant()));
create policy marker_write on ops.tenant_clock for update to aidar_marker using (tenant_id = (select access.ctx_tenant())) with check (tenant_id = (select access.ctx_tenant()));
grant create on schema ops to aidar_marker;
set local role aidar_marker;

-- From the rows p_from it takes every row that names one it has, until it finds no more. With p_write each of them gets the
-- person, and a row with a marker of its own stays as it is unless it carries a person of p_wrong. Without p_write it only
-- says which rows have the person from one of p_from.
create function ops.spread_marker(p_from uuid[], p_person uuid, p_wrong uuid[], p_write boolean)
  returns table(table_name text, id uuid, persons uuid[], account uuid)
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  v_tables text[];
  v_asks   text[];
  v_ends   boolean[];
  v_below  text[];
  v_above  text[];
  v_new    uuid[] := p_from;
  v_seen   uuid[] := p_from;
  v_next   uuid[];
  v_up     uuid[];
  v_ids    uuid[];
  v_rows   jsonb;
  v_last   boolean := false;
  i        integer;
begin
  select array_agg(ops.full_name(o.table_name) order by o.table_name),
    array_agg(ops.spread_statement(o.table_name, o.key_columns, o.marker_path, p_write) order by o.table_name),
    array_agg(o.marker_path ? 'last' order by o.table_name) into v_tables, v_asks, v_ends
  from ops.export_object o where o.marker_path ->> 'form' in ('own', 'follows', 'keeps', 'part') and ops.path_list(o.marker_path, 'refs') <> '{}';
  -- A child goes with its parent, and brings in its parent when it names a row.
  select array_agg(format('select array_agg(t.%I) from %s t where t.tenant_id = $2 and t.%I = any ($1)', ops.id_column(o.key_columns), o.table_name, p.value))
      filter (where ops.id_column(o.key_columns) is not null),
    array_agg(format('select array_agg(distinct t.%I) from %s t where t.tenant_id = $2 and t.%I is not null and (%s)', p.value, o.table_name, p.value,
      ops.names_one_of(o.table_name, ops.path_list(o.marker_path, 'refs')))) filter (where ops.path_list(o.marker_path, 'refs') <> '{}') into v_below, v_above
  from ops.export_object o, jsonb_each_text(o.marker_path -> 'parent') p where o.marker_path ->> 'form' = 'child';
  loop
    v_next := '{}';
    v_up := '{}';
    if not v_last then
      for i in 1 .. cardinality(v_below) loop
        execute v_below[i] into v_ids using v_new, c_tenant;
        v_next := v_next || v_ids;
      end loop;
      for i in 1 .. cardinality(v_above) loop
        execute v_above[i] into v_ids using v_new, c_tenant;
        v_up := v_up || v_ids;
      end loop;
    end if;
    for i in 1 .. cardinality(v_tables) loop
      continue when v_ends[i] <> v_last;
      execute v_asks[i] into v_ids, v_rows using v_new, p_person, p_wrong, v_up, v_seen, c_tenant;
      v_next := v_next || v_ids;
      return query select v_tables[i], f.id, f.persons, f.account from jsonb_to_recordset(v_rows) f (id uuid, persons uuid[], account uuid);
    end loop;
    exit when v_last;
    v_new := array(select distinct x from unnest(v_next) x where x <> all (v_seen));
    v_seen := v_seen || v_new;
    -- Nothing refers to the tables that come last, so they are asked once, about all of it.
    if v_new = '{}' then
      v_last := true;
      v_new := v_seen;
    end if;
  end loop;
end $$;

-- The parts of these rows get exactly the persons of what they name, and then their own parts.
create function ops.level_parts(p_ids uuid[]) returns void
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_tenant constant uuid := access.ctx_tenant();
  v_new    uuid[] := p_ids;
  v_next   uuid[];
  v_ids    uuid[];
  r        record;
begin
  while v_new <> '{}' loop
    v_next := '{}';
    for r in select o.table_name as name, quote_ident(ops.id_column(o.key_columns)) as own, ops.names_one_of(o.table_name, ops.part_columns(o.marker_path)) as named,
        (select string_agg(format('t.%I', k), ', ') from unnest(o.key_columns) k) as keys, (select string_agg(format('t.%1$I = d.%1$I', k), ' and ') from unnest(o.key_columns) k) as same,
        (select string_agg(format('t.%I', c), ', ') from unnest(ops.part_columns(o.marker_path)) c) as whole,
        case when 'health_taken' = any (ops.marker_writes(o.table_name)) then $s$, health_taken = d.due <> '{}'$s$ else '' end as taken
      from ops.export_object o where ops.part_columns(o.marker_path) <> '{}' loop
      execute format($s$with due as materialized (select %s, ops.persons_of($2, ops.ids_in(jsonb_build_array(%s))%s) as due from %s t where t.tenant_id = $2 and (%s)),
          done as (update %s t set health_subject_id = d.due[1], health_also = nullif(d.due[2:], '{}')%s from due d
            where %s and ops.marker_key(t.health_subject_id, t.health_also) <> d.due returning %s as id)
          select array_agg(id) filter (where id is not null) from done$s$,
        r.keys, r.whole, coalesce(', t.' || r.own, ''), r.name, r.named, r.name, r.taken, r.same, coalesce('t.' || r.own, 'null::uuid')) into v_ids using v_new, c_tenant;
      v_next := v_next || v_ids;
    end loop;
    v_new := v_next;
  end loop;
end $$;

-- Says that a record concerns the health of a person, with every row that holds its words. p_instead: of this person, and not
-- of the one that the record carries now. Otherwise the person comes in beside them.
-- {"outcome": "done", "persons": [...], "rows": [{"table", "id"}]} with the rows that took the marker as far as the caller may
-- read them, or "not_found" or "denied", and then nothing was written. The caller writes the audit row.
create function ops.mark_health(p_table regclass, p_record uuid, p_person uuid, p_instead boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  r       record;
  v_named uuid[];
  v_new   uuid[];
  v_wrong uuid[] := '{}';
  v_rows  jsonb := '[]';
  x       uuid;
begin
  perform ops.lock_markers(true);
  select * into r from ops.marked_row(p_table, p_record);
  if not found then return jsonb_build_object('outcome', 'not_found'); end if;
  if p_person is null or not array_append(r.persons, p_person) <@ ops.full_rights() then return jsonb_build_object('outcome', 'denied'); end if;
  v_named := ops.persons_of(access.ctx_tenant(), ops.names_of(r.name, r.id));
  if p_instead and r.persons <> '{}' and p_person <> all (r.persons) then
    v_new := array_prepend(p_person, array_remove(v_named, p_person));
    v_wrong := array(select w from unnest(r.persons) w where w <> all (v_new));
  else
    v_new := case when p_person = any (r.persons) then r.persons else array_append(r.persons, p_person) end;
  end if;
  perform ops.set_marker(r.name, r.id, v_new, v_named <> '{}');
  foreach x in array v_new loop
    continue when x = any (r.persons) and x <> p_person;
    select v_rows || coalesce(jsonb_agg(to_jsonb(s)), '[]') into v_rows from ops.spread_marker(array[r.id], x, v_wrong, true) s;
  end loop;
  if v_wrong <> '{}' then perform ops.level_parts(array[r.id]); end if;
  return jsonb_build_object('outcome', 'done', 'persons', to_jsonb(v_new), 'rows', ops.rows_to_say(v_rows));
end $$;

-- Takes a person away from one record again, by a signed-in person. The rows that took the person from it keep them.
-- {"outcome": "done", "persons": [...], "rows": [...]} with those rows, or "not_found", "denied", "not_marked", or
-- "still_named" with "by", the IDs of what the record names and that carries the person.
create function ops.clear_health(p_table regclass, p_record uuid, p_person uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  r       record;
  v_names uuid[];
  v_new   uuid[];
  v_named uuid[];
  v_rows  jsonb;
  x       uuid;
begin
  if access.ctx_kind() is distinct from 'user' then return jsonb_build_object('outcome', 'denied'); end if;
  perform ops.lock_markers(true);
  select * into r from ops.marked_row(p_table, p_record);
  if not found then return jsonb_build_object('outcome', 'not_found'); end if;
  if p_person is null or not array_append(r.persons, p_person) <@ ops.full_rights() then return jsonb_build_object('outcome', 'denied'); end if;
  if p_person <> all (r.persons) then return jsonb_build_object('outcome', 'not_marked'); end if;
  v_names := ops.names_of(r.name, r.id);
  v_named := ops.persons_of(access.ctx_tenant(), v_names);
  if p_person = any (v_named) then
    return (select jsonb_build_object('outcome', 'still_named', 'by', coalesce(jsonb_agg(distinct m.id) filter (where m.persons <@ ops.read_rights()), '[]'))
      from ops.marked_of(access.ctx_tenant(), v_names) m where p_person = any (m.persons));
  end if;
  v_new := array_remove(r.persons, p_person);
  if v_new = '{}' and v_named <> '{}' then
    v_new := v_named;
    perform ops.set_marker(r.name, r.id, v_new, true);
    foreach x in array v_new loop
      perform ops.spread_marker(array[r.id], x, '{}', true);
    end loop;
  else
    perform ops.set_marker(r.name, r.id, v_new, v_named <> '{}');
  end if;
  perform ops.level_parts(array[r.id]);
  select coalesce(jsonb_agg(to_jsonb(s)), '[]') into v_rows from ops.spread_marker(array[r.id], p_person, '{}', false) s;
  return jsonb_build_object('outcome', 'done', 'persons', to_jsonb(v_new), 'rows', ops.rows_to_say(v_rows));
end $$;

revoke execute on function ops.spread_marker(uuid[], uuid, uuid[], boolean), ops.level_parts(uuid[]), ops.mark_health(regclass, uuid, uuid, boolean),
  ops.clear_health(regclass, uuid, uuid) from public;
grant execute on function ops.mark_health(regclass, uuid, uuid, boolean), ops.clear_health(regclass, uuid, uuid) to aidar_app;
set local role aidar_ddl;
revoke create on schema ops from aidar_marker;

-- The release check and the migration check run as aidar_migrator.
grant select (marker_path) on ops.export_object to aidar_migrator;
grant execute on function ops.marker_gaps(), ops.full_name(regclass), ops.names_no_record(text), ops.path_list(jsonb, text), ops.part_columns(jsonb), ops.id_column(text[]),
  ops.marker_reads(regclass), ops.marker_writes(regclass), ops.row_functions(regclass) to aidar_migrator;

------------------------------------------------------------------------------------------------------------------------
-- 4. Nothing is written beside a marking
------------------------------------------------------------------------------------------------------------------------

-- The routes that mark or clear. They take the marker lock alone, and every other route of a workspace takes it shared. Both
-- take it before any other lock. A later step that calls ops.mark_health or ops.clear_health adds its route here.
create function access.marking_routes() returns text[]
language sql immutable set search_path = pg_catalog, access, pg_temp as $$ select array['rest:setHealthMarker'] $$;
grant execute on function access.marking_routes() to aidar_app, aidar_ctx;

create or replace function access.require_route(variadic p_routes text[]) returns void
language plpgsql volatile set search_path = pg_catalog, access, pg_temp as $$
declare
  c       jsonb := access.ctx();
  v_route text := c ->> 'route';
begin
  if v_route is null then raise exception 'no request context' using errcode = 'AD001'; end if;
  if v_route <> all (p_routes) then raise exception 'route not served' using errcode = '42501'; end if;
  if c ->> 'kind' = 'client' and v_route <> 'mcp:connect' and not exists (
      select 1 from access.tools() t where 'mcp:' || t.tool = v_route and c -> 'scopes' ? t.scope) then
    raise exception 'scope not granted' using errcode = '42501';
  end if;
  if c ->> 'tenant' is not null then perform ops.lock_markers(v_route = any (access.marking_routes())); end if;
end $$;
grant execute on function ops.lock_markers(boolean) to aidar_app, aidar_ctx;

-- row_xid names the last transaction that wrote the row. Marking writes the row too, before the audit row of its route.
grant create on schema ops to aidar_ctx;
set local role aidar_ctx;
create or replace function ops.advance_clock() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  update ops.tenant_clock c set change_seq = c.change_seq + 1, changed_at = ops.clock_now()
  where c.tenant_id = new.tenant_id and (c.row_xid <> pg_current_xact_id() or c.marked_seq > c.change_seq);
  return null;
end $$;
set local role aidar_ddl;
revoke create on schema ops from aidar_ctx;
