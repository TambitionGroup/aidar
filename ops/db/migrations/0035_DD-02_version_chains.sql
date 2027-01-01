-- Step DD-02: what a stale edit answers, and chains of versions with one head and no cycle (Data Design 07 Stale edit, 09
-- Correcting and withdrawing, 12 Version chain and the current row; rows A-89 and N231 of the architecture index).
-- 1. A change of no row says why: NOT_FOUND, STALE_VERSION with the present values, INVALID or DENIED.
-- 2. A person can give another reason for a line that they closed. A refused write names its reason in a column.
-- 3. A record is replaced by another one in one direction only, and nothing has two successors.
-- 4. One function appends a version of a health record, and one keeps the version of a record that a person entered.

------------------------------------------------------------------------------------------------------------------------
-- A change of no row
------------------------------------------------------------------------------------------------------------------------

-- The caller may read the row and may not change it. This is a refusal for a missing right: an audit row without the
-- object, and no word about it (Data Design 09, Refused and pending writes, rule 1).
create function ops.not_changeable(p_operation text, p_kind text) returns jsonb
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.audit(p_operation, p_kind, null, 'denied', 'not_changeable');
  return '{"outcome": "denied"}';
end $$;

create function ops.stale(p_version integer, p_fields jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', p_version, 'fields', p_fields))
$$;
grant execute on function ops.not_changeable(text, text), ops.stale(integer, jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Lines of the exceptions
------------------------------------------------------------------------------------------------------------------------

-- Why a write was refused. next_action says what to do about it. An earlier line keeps its reason in next_action alone.
alter table ops.exception add column reason text check (reason ~ '^[a-z_]{1,64}$');
select ops.open_columns('ops.exception', '{reason}');
grant update (reason) on ops.exception to aidar_app;

create or replace function ops.refuse_write(p_operation text, p jsonb, p_reason text, p_business_key bytea, p_health uuid default null) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  perform ops.audit(p_operation, 'request', null, case p_reason when 'held' then 'held' else 'denied' end, p_reason, p_health);
  if access.ctx_kind() = 'user' and p_reason <> 'held' then return; end if;
  insert into ops.exception (tenant_id, kind, object_kind, source_ref, source_revision, reason, next_action, business_key,
                             health_subject_id)
  values (access.ctx_tenant(), 'refused_write', p_operation, p ->> 'request_key', access.ctx_principal()::text, p_reason,
          'review.' || p_reason, p_business_key, p_health)
  on conflict (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision) where state = 'open' and source_ref is not null
  do update set last_seen = ops.clock_now(), reason = excluded.reason, next_action = excluded.next_action;
end $$;

-- The version follows the state, the reason and the note. Only a person changes what a person said about a closed line,
-- and what the filing or a newer message closed keeps that reason.
create or replace function ops.guard_exception() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  if (new.state, new.closed_reason, new.closed_note) is not distinct from (old.state, old.closed_reason, old.closed_note) then
    return new;
  end if;
  new.row_version := old.row_version + 1;
  if new.state = old.state then
    if old.closed_by is null or old.closed_reason in ('filed', 'replaced') then
      raise exception 'this line was not closed by a person' using errcode = '23514';
    elsif access.ctx_kind() is distinct from 'user' then
      raise exception 'only a person gives another reason' using errcode = '42501';
    end if;
  elsif new.kind = 'marked_urgent_unplaced' then
    if new.state = 'open' then
      raise exception 'a closed line is not opened again' using errcode = '23514';
    elsif access.ctx_kind() <> 'user' and new.closed_reason not in ('filed', 'replaced') then
      raise exception 'only a person closes this line' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- POST /exceptions/{id}/close. A line that a person closed takes another reason or note from a person who saw it. It stays
-- closed since the first time and by the first person. The audit has both.
create or replace function api.close_exception(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_earlier jsonb;
  v_version integer;
  x ops.exception;
begin
  perform access.require_route('rest:closeException');
  v_earlier := ops.earlier_receipt('close_exception', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select * into x from ops.exception e where e.exception_id::text = p ->> 'id' for update;
  if not found then
    perform 1 from ops.exception e where e.exception_id::text = p ->> 'id';
    if found then return ops.not_changeable('close_exception', 'exception'); end if;
    return '{"outcome": "not_found"}';
  end if;
  if x.row_version <> (p ->> 'expected_version')::integer then
    return ops.stale(x.row_version, jsonb_build_object('state', x.state, 'reason', x.closed_reason, 'note', x.closed_note));
  end if;
  -- An unknown place is answered in its folder, and an amount that waits at its event.
  if x.kind = 'unknown_location' or x.kind = 'held_message' and x.object_kind = 'event' then
    return ops.issue('["id"]', 'issue.other_way');
  elsif x.state = 'resolved' and (x.closed_by is null or x.closed_reason in ('filed', 'replaced')) then
    return ops.issue('["id"]', 'issue.not_allowed');
  end if;
  update ops.exception e set state = 'resolved', closed_at = coalesce(x.closed_at, ops.clock_now()),
    closed_by = coalesce(x.closed_by, access.ctx_actor()), closed_reason = p ->> 'reason', closed_note = p ->> 'note'
  where e.exception_id = x.exception_id returning e.row_version into v_version;
  perform ops.audit('close_exception', 'exception', x.exception_id, 'committed', p ->> 'reason', x.health_subject_id);
  return ops.keep_receipt('close_exception', p, gen_random_uuid(), 'committed',
    jsonb_build_object('exception_id', x.exception_id, 'row_version', v_version, 'disposition', 'closed'), x.health_subject_id);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The answers to a claim, and a change of a source. Both functions are edited in named places.
------------------------------------------------------------------------------------------------------------------------

do $do$
declare
  c_edits constant text[][] := array[
    ['api.review_claim(jsonb)',
     $q$  if not found then return '{"outcome": "not_found"}'; end if;
  if c.row_version <> (p ->> 'expected_version')::integer or (case v_answer when 'undo' then not c.undo_available else c.state <> 'proposed' end) then
    return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', c.row_version, 'fields', jsonb_build_object('state', c.state)));
  end if;$q$,
     $q$  if not found then return '{"outcome": "not_found"}'; end if;
  if not v_locked then return ops.not_changeable(c_operation, 'claim'); end if;
  if c.row_version <> (p ->> 'expected_version')::integer then
    return ops.stale(c.row_version, jsonb_build_object('state', c.state, 'disposition', c.disposition, 'decided_at', c.decided_at));
  end if;
  if (case v_answer when 'undo' then not c.undo_available else c.state <> 'proposed' end) then
    return ops.issue('["disposition"]', 'issue.not_allowed');
  end if;$q$],
    ['api.review_claim(jsonb)',
     $q$where x.claim_id::text = p ->> 'claim_id' for update;$q$,
     $q$where x.claim_id::text = p ->> 'claim_id' for update;
  v_locked := found;$q$],
    ['api.review_claim(jsonb)', $q$  v_version text;$q$, $q$  v_version text;
  v_locked  boolean;$q$],
    ['source.weigh(jsonb, boolean)',
     $q$  if not found then return '{"outcome": "not_found"}'; end if;
  v_issues := source.choice_issues$q$,
     $q$  if not found then
    perform 1 from source.connection x where x.connection_id = (p ->> 'id')::uuid and x.owner_account_id = access.ctx_actor()
      and x.state <> 'removed';
    if not found then return '{"outcome": "not_found"}'; end if;
    return case when p_change then ops.not_changeable('change_source', 'connection') else '{"outcome": "denied"}' end;
  end if;
  v_issues := source.choice_issues$q$]];
  v_text text;
begin
  for i in 1 .. array_length(c_edits, 1) loop
    if i = 1 or c_edits[i][1] <> c_edits[i - 1][1] then v_text := pg_get_functiondef(c_edits[i][1]::regprocedure); end if;
    if array_length(string_to_array(v_text, c_edits[i][2]), 1) <> 2 then
      raise exception '%: this text is not in one place: %', c_edits[i][1], c_edits[i][2];
    end if;
    v_text := replace(v_text, c_edits[i][2], c_edits[i][3]);
    if c_edits[i][1] is distinct from c_edits[i + 1][1] then execute v_text; end if;
  end loop;
end $do$;

------------------------------------------------------------------------------------------------------------------------
-- Chains: one head and no cycle
------------------------------------------------------------------------------------------------------------------------

-- One writer at a time for the chains of one table and one scope: two people who replace two records by each other at the
-- same moment would otherwise not see each other. Every function that appends a version takes it before it reads.
create function ops.lock_chain(p_table regclass, p_scope text) returns void
language sql set search_path = pg_catalog, ops, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended(jsonb_build_array('chain', p_table::oid, p_scope)::text, 0))
$$;
grant execute on function ops.lock_chain(regclass, text) to aidar_app;

-- The condition that a row t has the values of p_row in these columns.
create function ops.same_columns(p_row jsonb, p_columns text[]) returns text
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  select string_agg(format('t.%I = %L', c, p_row ->> c), ' and ') from unnest(p_columns) c
$$;
grant execute on function ops.same_columns(jsonb, text[]) to aidar_app;

-- A row names, in the column of the pointer, the record that stands in its place or the row that it follows. Arguments: the
-- pointer, the key that it names, the columns of the scope, the columns that all versions of one record share, and the
-- column of the version when there is one. Only the latest version of a record counts. The trigger runs after the
-- statement, and at the end of the transaction when a loader defers it, so rows that name each other are seen together.
create function ops.guard_chain() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_row     constant jsonb := to_jsonb(new);
  c_scope   constant text[] := string_to_array(tg_argv[2], ',');
  c_shared  constant text[] := string_to_array(tg_argv[3], ',');
  c_version constant text := tg_argv[4];
  c_from    constant text := format('from %s t where %s', tg_relid::regclass, ops.same_columns(c_row, c_scope));
  c_record  constant text := (select format('jsonb_build_object(%s)', string_agg(format('%L, t.%1$I', c), ', ')) from unnest(c_shared) c);
  v_next    text := c_row ->> tg_argv[0];
  v_record  jsonb := (select jsonb_object_agg(c, c_row -> c) from unnest(c_shared) c);
  v_seen    jsonb[] := array[v_record];
  v_later   boolean;
begin
  perform ops.lock_chain(tg_relid, (select string_agg(c_row ->> c, ',') from unnest(c_scope) c));
  if c_version is not null then
    execute format('select exists (select 1 %s and %s and t.%I > $1)', c_from, ops.same_columns(v_record, c_shared), c_version)
      into v_later using (c_row ->> c_version)::integer;
    if v_later then return null; end if;
  end if;
  while v_next is not null loop
    execute format('select %s %s and t.%I = %L limit 1', c_record, c_from, tg_argv[1], v_next) into v_record;
    if v_record is null then
      -- Nothing that stood before can name a new row without versions, so what the caller may not read closes no cycle.
      if tg_op = 'INSERT' and c_version is null then return null; end if;
      raise exception '%: the record that % names cannot be read', tg_relid::regclass, tg_argv[0] using errcode = '42501';
    elsif v_record = any (v_seen) then
      raise exception '%: % leads back to the same record', tg_relid::regclass, tg_argv[0] using errcode = '23514';
    end if;
    v_seen := v_seen || v_record;
    execute format('select t.%I %s and %s %s limit 1', tg_argv[0], c_from, ops.same_columns(v_record, c_shared),
      'order by t.' || quote_ident(c_version) || ' desc') into v_next;
  end loop;
  return null;
end $$;

create function ops.add_chain(p_table regclass, p_pointer text, p_key text, p_scope text, p_shared text, p_version text default null) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  execute format('create constraint trigger %I after insert or update of %I on %s deferrable initially immediate
    for each row when (new.%2$I is not null) execute function ops.guard_chain(%2$L, %4$L, %5$L, %6$L%7$s)', 'guard_' || p_pointer, p_pointer, p_table,
    p_key, p_scope, p_shared, ', ' || quote_literal(p_version));
end $$;

do $$
declare t record;
begin
  for t in
    select c.oid::regclass as name, n.nspname = 'health' as health,
           (select a.attname::text from pg_index i join pg_attribute a on a.attrelid = c.oid and a.attnum = i.indkey[1]
            where i.indrelid = c.oid and i.indisprimary) as key
    from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
    where c.relkind = 'r' and a.attname = 'superseded_by' and not a.attisdropped
  loop
    if t.health then
      perform ops.add_chain(t.name, 'superseded_by', t.key, 'tenant_id,subject_id', 'legacy_instance,legacy_id', 'row_version');
    else
      perform ops.add_chain(t.name, 'superseded_by', t.key, 'space_id', t.key, 'row_version');
    end if;
  end loop;
end $$;
select ops.add_chain('health.topic', 'merged_into', 'topic_id', 'tenant_id,subject_id', 'legacy_instance,legacy_id', 'row_version');
select ops.add_chain('life.contact', 'merged_into', 'contact_id', 'tenant_id', 'contact_id');
select ops.add_chain('ops.source_ledger', 'duplicate_of', 'source_ledger_id', 'tenant_id,subject_id', 'source_ledger_id');
select ops.add_chain('health.report_revision', 'supersedes_revision_id', 'report_revision_id', 'tenant_id,subject_id,report_id', 'report_revision_id');
select ops.add_chain('health.review', 'supersedes_review_id', 'review_id', 'tenant_id,subject_id', 'review_id');
select ops.add_chain('health.report_edition', 'previous_edition_id', 'edition_id', 'tenant_id,subject_id', 'edition_id');
select ops.add_chain('report.kept_edition', 'previous_edition_id', 'kept_edition_id', 'tenant_id', 'kept_edition_id');
select ops.add_chain('report.daily_log', 'supersedes', 'log_id', 'tenant_id', 'log_id');

-- One successor, so that two writers do not both follow the same row. The newest revision of a report is the one with the
-- highest number, which is unique already.
drop index health.review_supersedes, health.report_edition_previous, report.kept_edition_previous, report.daily_log_supersedes;
create unique index review_supersedes on health.review (tenant_id, subject_id, supersedes_review_id) where supersedes_review_id is not null;
create unique index report_edition_previous on health.report_edition (tenant_id, subject_id, previous_edition_id) where previous_edition_id is not null;
create unique index kept_edition_previous on report.kept_edition (tenant_id, previous_edition_id) where previous_edition_id is not null;
create unique index daily_log_supersedes on report.daily_log (tenant_id, supersedes) where supersedes is not null;

------------------------------------------------------------------------------------------------------------------------
-- The next version of a record. A route asks first (refuse_...), then stores the statement and the receipt, and then writes.
------------------------------------------------------------------------------------------------------------------------

-- The column that names a record: the primary key after the workspace or the space.
create function ops.key_column(p_table regclass) returns text
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select a.attname::text from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[1]
  where i.indrelid = p_table and i.indisprimary
$$;

-- What a stale answer may show: the present values of the fields that the caller wanted to change. A caller that may only
-- add about one of the people of the row learns the version alone (Data Design 05, Write without read).
create function ops.shown_fields(p_row jsonb, p_names text[], p_people uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(jsonb_object_agg(f.key, f.value), '{}') from jsonb_each(p_row) f
  where f.key = any (p_names) and (p_people is null or access.ctx_covers(jsonb_build_object('subjects', jsonb_build_object('health.read', p_people))))
$$;

-- Names that a caller of these functions got wrong are an error of the program and no answer to a person.
create function ops.require_columns(p_table regclass, p_changes jsonb, p_columns text[]) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_wrong text := (select string_agg(k, ', ' order by k) from jsonb_object_keys(p_changes) k where k <> all (p_columns));
begin
  if v_wrong is not null then raise exception '%: % cannot be given', p_table, v_wrong using errcode = '22023'; end if;
end $$;

-- Only the columns that p_row names are written. The others take their default.
create function ops.add_row(p_table regclass, p_row jsonb) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_names text := (select string_agg(quote_ident(k), ', ') from jsonb_object_keys(p_row) k);
begin
  execute format('insert into %1$s (%2$s) select %2$s from jsonb_populate_record(null::%1$s, $1)', p_table, v_names) using p_row;
end $$;
grant execute on function ops.key_column(regclass), ops.shown_fields(jsonb, text[], uuid[]), ops.require_columns(regclass, jsonb, text[]),
  ops.add_row(regclass, jsonb), ops.record_columns(regclass, text[]) to aidar_app;

-- Null when the change can be made, otherwise the answer. Any version names its record. The latest version decides alone:
-- when it is wrong, replaced or without its source, only a change that settles this is taken. What such a version or an
-- earlier one said is never in the answer, so the fields come from the current row.
create function health.refuse_version(p_table regclass, p_subject uuid, p_record uuid, p_expected integer, p_changes jsonb, p_operation text)
returns jsonb
language plpgsql set search_path = pg_catalog, health, pg_temp as $$
declare
  c_name constant text := (select relname from pg_class where oid = p_table);
  v_who  text;
  v_last record;
  v_row  jsonb;
begin
  perform ops.lock_chain(p_table, access.ctx_tenant() || ',' || p_subject);
  execute format('select format(%L, r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) from %s r
    where r.tenant_id = access.ctx_tenant() and r.subject_id = $1 and r.%I = $2',
    't.tenant_id = %L and t.subject_id = %L and t.legacy_instance = %L and t.legacy_id = %L', p_table, ops.key_column(p_table))
    into v_who using p_subject, p_record;
  if v_who is null then return '{"outcome": "not_found"}'; end if;
  if p_subject <> all (access.ctx_subjects('health.write')) then return ops.not_changeable(p_operation, c_name); end if;
  execute format('select t.row_version, t.reason from health.%I t where %s', c_name || '_state', v_who) into strict v_last;
  if v_last.row_version <> p_expected then
    execute format('select to_jsonb(t) from health.%I t where %s', c_name || '_current', v_who) into v_row;
    return ops.stale(v_last.row_version, ops.shown_fields(v_row, array(select k from jsonb_object_keys(p_changes) k
      where k not in ('primary_source_id', 'statement_evidence_id')), array[p_subject]));
  end if;
  return case v_last.reason
    when 'entered_in_error' then case when not p_changes ? 'verification_status' then ops.issue('["id"]', 'issue.not_allowed') end
    when 'replaced' then case when not p_changes ? 'superseded_by' then ops.issue('["id"]', 'issue.not_allowed') end
    when 'source_unavailable' then case when not p_changes ? 'primary_source_id' then ops.issue('["id"]', 'issue.source_unavailable') end
  end;
end $$;

-- Writes the first version of a record, or the next one. A correction takes over every field that it does not name, and
-- names the statement of the person. A new reading names its own source, and nothing of the earlier version is taken over.
create function health.append_version(p_table regclass, p_subject uuid, p_record uuid, p_expected integer, p_changes jsonb, p_operation text)
returns jsonb
language plpgsql set search_path = pg_catalog, health, pg_temp as $$
declare
  c_key     constant text := ops.key_column(p_table);
  c_columns constant text[] := ops.record_columns(p_table, '{subject_id,legacy_instance,legacy_id,row_version}');
  v_id      uuid := gen_random_uuid();
  v_last    jsonb;
  v_row     jsonb := jsonb_build_object('legacy_instance', 'aidar', 'legacy_id', v_id, 'row_version', 1);
  v_gone    text[];
begin
  perform ops.require_columns(p_table, p_changes, c_columns);
  if p_record is not null then
    if health.refuse_version(p_table, p_subject, p_record, p_expected, p_changes, p_operation) is not null then
      raise exception '%: this version cannot follow', p_table using errcode = '55000';
    end if;
    execute format('select to_jsonb(t) from %1$s t join %1$s r using (tenant_id, subject_id, legacy_instance, legacy_id)
      where r.tenant_id = access.ctx_tenant() and r.subject_id = $1 and r.%2$I = $2 order by t.row_version desc limit 1', p_table, c_key)
      into strict v_last using p_subject, p_record;
    v_row := jsonb_build_object('legacy_instance', v_last -> 'legacy_instance', 'legacy_id', v_last -> 'legacy_id', 'row_version', p_expected + 1);
    if not p_changes ? 'primary_source_id' then
      if p_changes ->> 'statement_evidence_id' is null then
        raise exception '%: a correction names the statement of a person', p_table using errcode = '22023';
      end if;
      -- The words of the source and the mark of an assistant belong to the value that they were about. The run belongs to
      -- the version that it wrote.
      v_gone := array(select k from jsonb_object_keys(p_changes) k union select regexp_replace(k, '_precision$', '') from jsonb_object_keys(p_changes) k);
      v_row := (select jsonb_object_agg(f.key, f.value) from jsonb_each(v_last) f where f.key = any (c_columns) and f.key <> 'run_id') || v_row;
      if v_row ? 'as_printed' then v_row := jsonb_set(v_row, '{as_printed}', (v_row -> 'as_printed') - v_gone); end if;
      if jsonb_typeof(v_row -> 'assistant_fields') = 'array' then
        v_row := jsonb_set(v_row, '{assistant_fields}', (v_row -> 'assistant_fields') - v_gone);
      end if;
    end if;
  end if;
  perform ops.add_row(p_table, v_row || p_changes || jsonb_build_object('tenant_id', access.ctx_tenant(), 'subject_id', p_subject, c_key, v_id));
  perform ops.audit(p_operation, (select relname from pg_class where oid = p_table), v_id, 'committed', null, p_subject);
  return jsonb_build_object('record_id', v_id, 'row_version', v_row -> 'row_version');
end $$;
grant execute on function health.refuse_version(regclass, uuid, uuid, integer, jsonb, text),
  health.append_version(regclass, uuid, uuid, integer, jsonb, text) to aidar_app;

-- The same for a record that a person entered (Data Design 09). Its present values stand in its own table, and every
-- version in life.record_version.
create function life.refuse_change(p_table regclass, p_kind text, p_record uuid, p_expected integer, p_changes jsonb, p_action text, p_operation text)
returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_from constant text := format('select to_jsonb(t) from %s t where t.%I = $1', p_table, ops.key_column(p_table));
  v_row  jsonb;
  v_may  boolean;
  v_name text;
begin
  execute c_from || ' for update' into v_row using p_record;
  v_may := v_row is not null;
  if not v_may then execute c_from into v_row using p_record; end if;
  -- While every source of the record is out of scope or withdrawn, the record is not there (Data Design 08, rule 16).
  if v_row is null or v_row ? 'evidence_id' and not exists (
      select 1 from source.evidence e where e.availability in ('available', 'unverified')
        and e.evidence_id::text in (select v_row ->> 'evidence_id' union all select value from jsonb_each_text(v_row -> 'support'))) then
    return '{"outcome": "not_found"}';
  end if;
  if not v_may then return ops.not_changeable(p_operation, p_kind); end if;
  if (v_row ->> 'row_version')::integer <> p_expected then
    return ops.stale((v_row ->> 'row_version')::integer, ops.shown_fields(v_row, array['state'] || array(select jsonb_object_keys(p_changes)),
      (select array_agg(x::uuid) from (select v_row ->> 'health_subject_id' union all
         select jsonb_array_elements_text(nullif(v_row -> 'health_also', 'null'))) y(x) where x is not null)));
  end if;
  if v_row ->> 'state' = 'withdrawn' then return ops.issue('["id"]', 'issue.withdrawn'); end if;
  -- What a document supports is not changed by a statement. A receipt carries its expense, apart from who paid and the service.
  if p_action = 'withdrawn' and (v_row -> 'support' <> '{}' or v_row ->> 'evidence_status' <> 'no_receipt') then
    return ops.issue('["id"]', 'issue.document_linked');
  end if;
  select k into v_name from jsonb_object_keys(p_changes) k
  where v_row -> 'support' ? k or v_row ->> 'evidence_status' <> 'no_receipt' and k not in ('payer', 'service_code') order by k limit 1;
  return case when v_name is not null then ops.issue(jsonb_build_array(v_name), 'issue.document_linked') end;
end $$;

-- One row of life.record_version from the present values of the record.
create function life.keep_version(p_table regclass, p_kind text, p_row jsonb, p_action text, p_reason text, p_receipt uuid) returns void
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into life.record_version (tenant_id, record_kind, record_id, version_no, action, fields, reason, evidence_id, actor, actor_kind, receipt_id,
                                   health_subject_id, health_also)
  select access.ctx_tenant(), p_kind, (p_row ->> ops.key_column(p_table))::uuid, r.row_version, p_action,
         (select jsonb_object_agg(f.key, f.value) from jsonb_each(p_row) f
          where f.key = any (ops.record_columns(p_table, '{row_version,evidence_id}'))),
         p_reason, r.evidence_id, access.ctx_actor(), access.ctx_kind(), p_receipt, r.health_subject_id, r.health_also
  from jsonb_to_record(p_row) r(row_version integer, evidence_id uuid, health_subject_id uuid, health_also uuid[])
$$;

-- Writes the first version of a record (p_expected is null) or the next one, and gives its number. The record stands
-- with its newest statement as its evidence. support keeps the documents.
create function life.write_version(p_table regclass, p_kind text, p_record uuid, p_expected integer, p_changes jsonb, p_action text, p_reason text,
                                   p_evidence uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_where constant text := format('t.%I = $1', ops.key_column(p_table));
  v_set   jsonb := p_changes;
  v_row   jsonb;
begin
  perform ops.require_columns(p_table, p_changes, ops.record_columns(p_table, '{row_version,evidence_id}')
    || case when p_expected is null then '{health_subject_id,health_also}' else '{}' end::text[]);
  if exists (select 1 from pg_attribute where attrelid = p_table and attname = 'evidence_id') then
    v_set := v_set || jsonb_build_object('evidence_id', p_evidence);
  end if;
  if p_expected is null then
    perform ops.add_row(p_table, v_set || jsonb_build_object('tenant_id', access.ctx_tenant(), ops.key_column(p_table), p_record));
  else
    if life.refuse_change(p_table, p_kind, p_record, p_expected, p_changes, p_action, p_operation) is not null then
      raise exception '%: this version cannot follow', p_table using errcode = '55000';
    end if;
    -- A record that Aidar made itself may have no version yet. What it said before its first change is kept as well.
    if not exists (select 1 from life.record_version v where v.record_kind = p_kind and v.record_id = p_record and v.version_no = p_expected) then
      execute format('select to_jsonb(t) from %s t where %s', p_table, c_where) into strict v_row using p_record;
      perform life.keep_version(p_table, p_kind, v_row, 'found', null, null);
    end if;
    v_set := v_set || jsonb_build_object('row_version', p_expected + 1) || case p_action when 'withdrawn' then '{"state": "withdrawn"}' else '{}' end::jsonb;
    execute (select format('update %1$s t set (%2$s) = (select %2$s from jsonb_populate_record(null::%1$s, $2)) where %3$s', p_table,
      string_agg(quote_ident(k), ', '), c_where) from jsonb_object_keys(v_set) k) using p_record, v_set;
  end if;
  execute format('select to_jsonb(t) from %s t where %s', p_table, c_where) into strict v_row using p_record;
  -- The statement belongs to the version, also where the record itself has no column for it, as a deadline.
  perform life.keep_version(p_table, p_kind, v_row || jsonb_build_object('evidence_id', p_evidence), p_action, p_reason, p_receipt);
  perform ops.audit(p_operation, p_kind, p_record, 'committed', p_action, (v_row ->> 'health_subject_id')::uuid);
  return (v_row ->> 'row_version')::integer;
end $$;
grant execute on function life.refuse_change(regclass, text, uuid, integer, jsonb, text, text), life.keep_version(regclass, text, jsonb, text, text, uuid),
  life.write_version(regclass, text, uuid, integer, jsonb, text, text, uuid, uuid, text) to aidar_app;
