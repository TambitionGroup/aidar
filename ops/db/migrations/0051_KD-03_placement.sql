-- KD-03: where a file lies now decides whether it counts (Data Design section 08, folder rules 8, 9 and 14 to 16). A
-- sweep lists what it may enter, leaves out one folder that cannot be listed, and then asks by ID about what it knew and
-- did not see. Only the answer of the provider, and never silence, takes a file away. What rests on such a file is on
-- hold: no reading shows it, nothing of it is changed, and it is back with the file.

set local role aidar_ddl;

alter table source.drive_item add column last_seen_at timestamptz;        -- empty while the item is out of scope
alter table source.drive_binding
  -- Why the sweep stopped. After the first three the way up is tested again once a day, and nothing else is read.
  add column stopped_by text check (stopped_by in ('root_gone', 'excluded', 'incomplete_ancestry', 'unknown_location')),
  add check (stopped_by is null or state = 'unverified');
alter table source.scan_checkpoint
  add column failed     text[] not null default '{}',      -- folders that could not be listed in this pass
  add column pass       smallint not null default 0 check (pass between 0 and 2), -- 1: again after the others. 2: again in the next run
  add column asking     boolean not null default false,    -- every folder was listed, and the questions by ID are open
  add column unanswered text[] not null default '{}',      -- items about which the provider gives no answer
  add column not_listed integer check (not_listed >= 0),   -- of the latest sweep that ended. Null before the first one
  add column turn_at    timestamptz,                       -- when a page of it was last read, or reading it last failed
  add check (run_id is not null or failed = '{}' and unanswered = '{}' and pass = 0 and not asking);
grant update (last_seen_at) on source.drive_item to aidar_app;
grant update (stopped_by) on source.drive_binding to aidar_app;
grant update (failed, pass, asking, unanswered, not_listed, turn_at) on source.scan_checkpoint to aidar_app;
grant select (last_seen_at) on source.drive_item to aidar_export;
grant select (stopped_by) on source.drive_binding to aidar_export;
grant select (failed, pass, asking, unanswered, not_listed, turn_at) on source.scan_checkpoint to aidar_export;

-- The position of a sweep ends with it, whoever ends it.
create function source.end_position() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  new.cursor := null; new.folder_ref := null; new.waiting := '{}'; new.started_at := null;
  new.failed := '{}'; new.pass := 0; new.asking := false; new.unanswered := '{}';
  return new;
end $$;
create trigger end_position before update on source.scan_checkpoint for each row
  when (old.run_id is not null and new.run_id is null) execute function source.end_position();

do $$
declare
  v_text text := pg_get_functiondef('source.keep_binding()'::regprocedure);
  c_was constant text := 'new.policy_epoch := old.policy_epoch + 1;';
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'source.keep_binding: the epoch is not in one place'; end if;
  execute replace(v_text, c_was, c_was || $q$
  if new.state <> 'unverified' then new.stopped_by := null; end if;$q$);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The place of an item
------------------------------------------------------------------------------------------------------------------------

-- Every item of a source that is in scope: a way through stored parents leads to the first selected folder above it,
-- nothing on the way is excluded or gone, and that folder counts itself. At most twenty folders lie between them.
create function source.places(p_tenant uuid, p_connection uuid) returns table (drive_item_id uuid)
language sql stable set search_path = pg_catalog, source, pg_temp set jit = off as $$
  with recursive excluded as materialized (
    select r.drive_ref, r.target_ref as ref from source.scope_rule r
    where r.tenant_id = p_tenant and r.connection_id = p_connection and r.kind = 'exclude' and r.ended_at is null
  ), closed (drive_ref, ref) as (                   -- for the way from a selected folder up to the root of the drive
    (select x.drive_ref, x.ref from excluded x
     union
     select i.drive_ref, i.native_item_ref from source.drive_item i
     where i.tenant_id = p_tenant and i.connection_id = p_connection and i.kind = 'folder' and i.removed_at is not null)
    union
    select i.drive_ref, i.native_item_ref from closed c join source.drive_item i
      on i.tenant_id = p_tenant and i.connection_id = p_connection and i.drive_ref = c.drive_ref and i.parent_ref = c.ref and i.kind = 'folder'
  ), root as materialized (
    select b.drive_binding_id, b.drive_ref, b.root_item_ref as ref,
      b.root_gone_at is null and source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) <> '{}'
        and not exists (select 1 from closed c where c.drive_ref = b.drive_ref and c.ref = any (b.root_chain || b.root_item_ref)) as counts
    from source.drive_binding b where b.tenant_id = p_tenant and b.connection_id = p_connection and b.state <> 'removed'
  ), place (drive_item_id, drive_ref, ref, depth) as (
    (select null::uuid, r.drive_ref, r.ref, 0 from root r where r.counts
     union all                                      -- an older row without a parent lies directly in its folder
     select i.drive_item_id, i.drive_ref, i.native_item_ref, 1 from root r join source.drive_item i
       on i.tenant_id = p_tenant and i.drive_binding_id = r.drive_binding_id and i.parent_ref is null and i.removed_at is null
     where r.counts and (i.drive_ref, i.native_item_ref) not in (select o.drive_ref, o.ref from root o)
       and (i.drive_ref, i.native_item_ref) not in (select x.drive_ref, x.ref from excluded x))
    union all
    select i.drive_item_id, i.drive_ref, i.native_item_ref, p.depth + 1 from place p join source.drive_item i
      on i.tenant_id = p_tenant and i.connection_id = p_connection and i.drive_ref = p.drive_ref and i.parent_ref = p.ref and i.removed_at is null
    where p.depth <= 20 and (i.drive_ref, i.native_item_ref) not in (select o.drive_ref, o.ref from root o)
      and (i.drive_ref, i.native_item_ref) not in (select x.drive_ref, x.ref from excluded x)
  )
  select p.drive_item_id from place p where p.drive_item_id is not null
$$;
grant execute on function source.places(uuid, uuid) to aidar_ctx;

-- source.withdraw empties the time at which an item was seen last, and may write nothing else there.
grant select (last_seen_at), update (last_seen_at) on source.drive_item to aidar_ctx;
grant select (stopped_by) on source.drive_binding to aidar_ctx;
grant select (turn_at) on source.scan_checkpoint to aidar_ctx;
create policy ctx_end on source.drive_item for update to aidar_ctx using (true) with check (last_seen_at is null);
grant create on schema source, ops to aidar_ctx;                          -- only until the functions are there
set local role aidar_ctx;

-- Takes the authority from everything that is out of scope now. It never gives any back. That is done by a sweep that
-- has seen the file itself. Without the compiler of the planner, which takes longer here than the statement itself. Each
-- "not in" has a list without null and is looked up by its hash, whatever the planner believes about the number of rows.
-- Written as "not exists" it compared every item with every other one.
create or replace function source.withdraw(p_tenant uuid, p_connection uuid) returns void
language sql security definer set search_path = pg_catalog, source, pg_temp set jit = off as $$
  with here as materialized (
    select p.drive_item_id from source.places(p_tenant, p_connection) p
  ), unseen as (
    update source.drive_item i set last_seen_at = null
    where i.tenant_id = p_tenant and i.connection_id = p_connection and i.last_seen_at is not null
      and i.drive_item_id not in (select h.drive_item_id from here h)
  )
  update source.evidence e set availability = 'revoked'
  where e.tenant_id = p_tenant and e.connection_id = p_connection and e.availability in ('available', 'unverified')
    and (exists (select 1 from source.connection c where c.tenant_id = p_tenant and c.connection_id = p_connection
                 and c.state in ('disconnected', 'removed'))
      or e.item_revision_id is not null and e.item_revision_id not in (
        select r.item_revision_id from source.item_revision r
        where r.tenant_id = p_tenant and r.drive_item_id in (select h.drive_item_id from here h)))
$$;

-- In each run the folder without an Inbox that has waited longest since its last page comes first, of all workspaces. The
-- run gives it a page and then turns to the Inbox folders, and after them to the others (rule 8).
-- Null: an Inbox, or no sweep. infinity: a folder of which nothing is read now, such as a stopped one whose way up is
-- tested. Otherwise the time since which it waits.
create function source.waits_since(p_tenant uuid, p_kind text, p_binding uuid) returns timestamptz
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select case when c.state <> 'active' or b.state <> 'active' or x.classes = '{}' then 'infinity' when 'drive_inbox' = any (x.classes) then null
    else coalesce(k.turn_at, '-infinity') end
  from source.drive_binding b join source.scan_checkpoint k using (tenant_id, drive_binding_id) join source.connection c using (tenant_id, connection_id)
  cross join lateral (select source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) as classes) x
  where p_kind = 'drive_sweep' and b.tenant_id = p_tenant and b.drive_binding_id = p_binding
$$;
do $$
declare
  r record;
  v_text text := pg_get_functiondef((select p.oid from pg_proc p where p.proname = 'claim_jobs' and p.pronamespace = 'ops'::regnamespace));
begin
  for r in select * from (values
      ('d.due_at, d.job_id) as place', 'd.due_at, d.job_id) as place, w.since'),
      ('from ops.job d join access.tenant t on t.tenant_id = d.tenant_id', $q$from ops.job d join access.tenant t on t.tenant_id = d.tenant_id
      cross join lateral (select source.waits_since(d.tenant_id, d.kind, d.object_id) as since) w$q$),
      ('order by due.place, due.due_at, q.job_id', $q$order by q.job_id is distinct from (select f.job_id from due f where f.since < 'infinity' order by f.since, f.due_at, f.job_id limit 1),
      due.since nulls first, due.place, due.due_at, q.job_id$q$)) t (was, becomes) loop
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception 'ops.claim_jobs: % is not in one place', r.was; end if;
    v_text := replace(v_text, r.was, r.becomes);
  end loop;
  execute v_text;
end $$;

-- Brings the sweeps of these folders that wait for a later time forward to now, for a person or a job of the same
-- workspace. No other kind of job, because the time of some of them is a promise to a person.
create function ops.hasten_sweeps(p_bindings uuid[]) returns void
language sql security definer set search_path = pg_catalog, ops, pg_temp as $$
  update ops.job j set due_at = ops.clock_now()
  where access.ctx_kind() in ('job', 'user') and j.tenant_id = access.ctx_tenant() and j.kind = 'drive_sweep' and j.object_id = any (p_bindings)
    and j.recurring and j.state = 'queued' and j.due_at > ops.clock_now()
$$;
grant execute on function ops.hasten_sweeps(uuid[]) to aidar_app;
set local role aidar_ddl;
revoke create on schema source, ops from aidar_ctx;

-- What went out of scope without a question of its own may lie in another selected folder by now. Each of the others is
-- read at the next hourly sweep, once and whatever its purpose is (rule 14).
create function source.look_elsewhere(p_connection uuid, p_except uuid) returns void
language sql set search_path = pg_catalog, source, pg_temp as $$
  select ops.hasten_sweeps(array(select r.drive_binding_id from source.scope_rule r
    where r.tenant_id = access.ctx_tenant() and r.connection_id = p_connection and r.kind = 'selected' and r.ended_at is null
      and r.drive_binding_id is distinct from p_except))
$$;
grant execute on function source.look_elsewhere(uuid, uuid) to aidar_ctx; -- source.end_folders ends folders too
do $$
declare
  v_text text;
  c_policy constant text := $q$if tg_table_name <> 'scope_rule' then perform source.withdraw(new.tenant_id, new.connection_id); end if;$q$;
  c_rules  constant text := $q$where r.kind <> 'selected') x;$q$;
begin
  v_text := pg_get_functiondef('source.follow_policy()'::regprocedure);
  if array_length(string_to_array(v_text, c_policy), 1) <> 2 then raise exception 'source.follow_policy: the withdrawal is not in one place'; end if;
  execute replace(v_text, c_policy, c_policy || $q$
  if tg_op = 'UPDATE' and tg_table_name in ('drive_binding', 'folder_binding') and exists (select 1 from source.drive_binding b
    where b.tenant_id = new.tenant_id and b.drive_binding_id = (v_row ->> 'drive_binding_id')::uuid and (b.root_gone_at is not null
      or b.stopped_by = 'excluded' or source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) = '{}')) then
    perform source.look_elsewhere(new.connection_id, (v_row ->> 'drive_binding_id')::uuid);
  end if;$q$);
  v_text := pg_get_functiondef('source.follow_rules()'::regprocedure);
  if array_length(string_to_array(v_text, c_rules), 1) <> 2 then raise exception 'source.follow_rules: the withdrawal is not in one place'; end if;
  execute replace(v_text, c_rules, c_rules || $q$
  perform source.look_elsewhere(x.connection_id, null)
  from (select distinct r.connection_id from changed r where r.kind = 'exclude' and r.ended_at is null) x;$q$);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The sweep
------------------------------------------------------------------------------------------------------------------------

drop function api.begin_sweep(jsonb), api.record_page(jsonb), api.stop_sweep(jsonb);
-- checking: the folder was stopped, and only its way up is tested.
alter type source.sweep add attribute checking boolean;

create or replace function source.current_sweep() returns source.sweep
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare s source.sweep;
begin
  perform ops.hold_lease();
  select c.connection_id, b.drive_binding_id, x.classes, c.state = 'active' and b.state = 'active' and x.classes <> '{}',
         b.health_subject_id, c.provider, b.drive_ref, b.root_item_ref,
         c.state = 'active' and x.classes <> '{}' and coalesce(b.stopped_by in ('root_gone', 'excluded', 'incomplete_ancestry'), false) into strict s
  from ops.job j join source.drive_binding b on b.drive_binding_id = j.object_id
  join source.connection c on c.connection_id = b.connection_id
  cross join lateral (select source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) as classes) x
  where j.job_id = access.ctx_principal() for share of c, b;           -- in the order of a person's change, which locks c first
  return s;
end $$;

do $$
declare
  v_text text := pg_get_functiondef('api.pause_sweep(jsonb)'::regprocedure);
  c_was constant text := $q$perform source.settle_sweep(s, 'failed', null);$q$;
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'api.pause_sweep: the failure is not in one place'; end if;
  execute replace(v_text, c_was, c_was || $q$
    update source.scan_checkpoint x set turn_at = ops.clock_now() where x.drive_binding_id = s.binding_id;$q$);
end $$;

-- What this sweep knew in its folder, still counts, and has not seen: the highest first, and nothing below an item that
-- is asked about itself. What lies behind a folder that could not be listed is left alone, because nobody has looked
-- there. below: of a folder, up to twenty items in it, which are asked about when the folder itself is not found. more:
-- there are others.
create function source.questions(s source.sweep, k source.scan_checkpoint) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp set jit = off as $$
  with recursive rule as materialized (
    select source.ruled(k.tenant_id, s.connection_id, s.drive_ref, 'exclude')
      || source.ruled(k.tenant_id, s.connection_id, s.drive_ref, 'selected') as closed
  ), tree (ref, kind, seen, top, depth) as (
    (select s.root_item_ref, 'folder', true, null::text, 0
     union all
     select i.native_item_ref, i.kind, false, i.native_item_ref, 1 from source.drive_item i, rule r
     where i.tenant_id = k.tenant_id and i.drive_binding_id = k.drive_binding_id and i.parent_ref is null and i.removed_at is null
       and i.native_item_ref <> all (r.closed) and s.root_item_ref <> all (k.failed))
    union all
    select i.native_item_ref, i.kind, x.seen, coalesce(t.top, case when not x.seen then i.native_item_ref end), t.depth + 1
    from tree t join source.drive_item i on i.tenant_id = k.tenant_id and i.connection_id = s.connection_id and i.drive_ref = s.drive_ref
      and i.parent_ref = t.ref and i.removed_at is null
    cross join rule r cross join lateral (select coalesce(i.last_seen_at >= k.started_at, false) as seen) x
    where t.kind = 'folder' and t.depth <= 20 and t.ref <> all (k.failed || k.unanswered) and i.native_item_ref <> all (r.closed)
  ), asked as (
    select t.ref, t.kind, t.depth from tree t where t.top = t.ref and t.ref <> all (k.unanswered)
    order by t.depth, t.kind <> 'folder', t.ref collate "C" limit 20
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', a.ref, 'below', b.refs, 'more', b.more) order by a.depth, a.kind <> 'folder', a.ref collate "C"), '[]')
  from asked a cross join lateral (
    select coalesce(jsonb_agg(x.ref order by x.n) filter (where x.n <= 20), '[]') as refs, count(*) > 20 as more
    from (select u.ref, row_number() over (order by u.kind <> 'folder', u.depth, u.ref collate "C") as n
          from tree u where u.top = a.ref and u.ref <> a.ref and not u.seen) x) b
$$;

-- Where the sweep goes on after a folder or after answers: a folder that waits, those that could not be listed once more,
-- the questions, or the end. p_new: how many revisions this request has registered.
create function source.advance(s source.sweep, k source.scan_checkpoint, p_new integer) returns jsonb
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_later   constant boolean := k.waiting = '{}' and k.failed <> '{}' and k.pass = 1;
  v_ask     jsonb;
  v_partial boolean;
begin
  if k.waiting = '{}' and k.failed <> '{}' and k.pass < 2 then
    k.waiting := k.failed;
    k.failed := '{}';
    k.pass := k.pass + 1;
  end if;
  if k.waiting <> '{}' then
    update source.scan_checkpoint x set cursor = null, folder_ref = nullif(k.waiting[1], s.root_item_ref), waiting = k.waiting[2:],
      failed = k.failed, pass = k.pass, asking = false, unanswered = k.unanswered where x.drive_binding_id = s.binding_id;
    if v_later then
      perform ops.release_lease(ops.clock_now(), null);
      return jsonb_build_object('outcome', 'later', 'registered', p_new);
    end if;
    return jsonb_build_object('outcome', 'continue', 'registered', p_new, 'folder', k.waiting[1], 'cursor', null);
  end if;

  v_ask := source.questions(s, k);
  if v_ask <> '[]' then
    update source.scan_checkpoint x set cursor = null, folder_ref = null, waiting = '{}', failed = k.failed, pass = k.pass, asking = true,
      unanswered = k.unanswered where x.drive_binding_id = s.binding_id;
    return jsonb_build_object('outcome', 'ask', 'registered', p_new, 'ask', v_ask);
  end if;

  -- Everything that was there when the sweep began has been seen, so the boundary is its start and not its end. Slots that
  -- passed meanwhile are due at once.
  update ops.run r set ended_at = ops.clock_now(), status = case when (r.coverage ->> 'held')::int > 0 or k.failed <> '{}' or k.unanswered <> '{}'
    then 'partial' else 'complete' end where r.run_id = k.run_id returning r.status = 'partial' into v_partial;
  update source.scan_checkpoint x set run_id = null, not_listed = cardinality(k.failed) where x.drive_binding_id = s.binding_id;
  perform source.settle_sweep(s, case when v_partial then 'partial' else 'completed' end, case when not v_partial then k.started_at end);
  perform ops.release_lease(source.next_due(s, k.started_at), null);
  return jsonb_build_object('outcome', 'complete', 'registered', p_new);
end $$;

-- Where the sweep goes on, with the folders that it must not enter. stopped: selected folders that counted as deleted or
-- excluded until now. Whoever finds a file there reads the way on up to the root of the drive. A sweep that was interrupted keeps its start and its
-- position. check: the folder was stopped, and the run tests its way up and nothing else.
create function api.begin_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active and not s.checking then
    perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id;
  if s.active and k.run_id is null then
    k.run_id := gen_random_uuid();
    insert into ops.run (tenant_id, run_id, domain, kind, trigger, origin, zone, health_subject_id)
    values (access.ctx_tenant(), k.run_id, 'personal', 'drive_sweep', 'schedule', 'aidar', access.ctx_zone(), s.marker);
    update source.scan_checkpoint x set run_id = k.run_id, started_at = ops.clock_now() where x.drive_binding_id = s.binding_id;
  end if;
  return jsonb_build_object('outcome', case when s.active then 'scan' else 'check' end, 'connection_id', s.connection_id, 'provider', s.provider,
    'drive_ref', s.drive_ref, 'root_item_ref', s.root_item_ref, 'inbox', 'drive_inbox' = any (s.classes),
    'folder', coalesce(k.folder_ref, s.root_item_ref), 'cursor', k.cursor, 'ask', case when k.asking then source.questions(s, k) end,
    'denied', to_jsonb(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude')),
    'selected', to_jsonb(array_remove(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'selected'), s.root_item_ref)),
    'allowed', to_jsonb(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'include')),
    'stopped', (select coalesce(jsonb_agg(b.root_item_ref order by b.root_item_ref), '[]') from source.drive_binding b
      where b.connection_id = s.connection_id and b.drive_ref = s.drive_ref and b.stopped_by in ('root_gone', 'excluded')));
end $$;

-- p: path, the way of a stopped folder up to the root of the drive, as the provider gave it just now. When it is in order
-- again, so is the folder. Its files count again when the next run has seen them.
create function api.resume_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  v_path text[] := array(select x from jsonb_array_elements_text(p -> 'path') with ordinality t(x, n) order by n);
begin
  perform access.require_route('job:drive_sweep');
  -- The version of the source changes too, so its row is locked first and in one step.
  perform 1 from source.connection c join source.drive_binding b using (tenant_id, connection_id) join ops.job j on j.object_id = b.drive_binding_id
  where j.job_id = access.ctx_principal() for update of c;
  s := source.current_sweep();
  if s.checking and v_path[1] = s.root_item_ref and v_path[cardinality(v_path)] = s.drive_ref
     and not v_path && source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude') then
    update source.drive_binding b set state = 'active', root_chain = v_path[2:cardinality(v_path) - 1] where b.drive_binding_id = s.binding_id;
  end if;
  perform ops.release_lease(ops.clock_now(), null);
  return '{"outcome": "resumed"}';
end $$;

-- p: folder and cursor (the position that the page was read from), path (the folders from that one up to the root of the
-- drive, as the provider gave them just now), items (ref, revision, name, modified_at, size, digest), folders (references
-- only), next. Or skipped: true, for a folder that is no longer where the sweep met it: the question by ID finds out what
-- became of it. Or failed: true, for one that could not be listed although the provider answers. One transaction: the new
-- revisions with their evidence and receipts, and the position after them. So a page is either stored with its
-- continuation or not at all, and a page that is read twice adds nothing. The scope is tested here again. An entry that is
-- excluded leaves no trace, not even in a number.
create function api.record_page(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
  i jsonb;
  d source.drive_item;
  v_folder   text;
  v_path     text[];
  v_root     integer;
  v_denied   text[];
  v_selected text[];
  v_revision uuid;
  v_evidence uuid;
  v_no       integer;
  v_seen     integer := 0;
  v_new      integer := 0;
  v_held     integer := 0;
begin
  perform access.require_route('job:drive_sweep');
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id for update;
  v_folder := coalesce(k.folder_ref, s.root_item_ref);
  if k.run_id is null or k.asking or p ->> 'folder' is distinct from v_folder or k.cursor is distinct from p ->> 'cursor' then
    return '{"outcome": "stale_cursor"}';
  end if;
  update source.scan_checkpoint x set turn_at = ops.clock_now() where x.drive_binding_id = s.binding_id;

  if p @> '{"failed": true}' then
    k.failed := k.failed || v_folder;
  elsif p @> '{"skipped": true}' and k.folder_ref is not null then
    update source.drive_item x set last_seen_at = null
    where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = v_folder;
  else
    v_path := array(select x from jsonb_array_elements_text(p -> 'path') with ordinality t(x, n) order by n);
    v_root := array_position(v_path, s.root_item_ref);
    v_denied := source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude');
    v_selected := array_remove(source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'selected'), s.root_item_ref);
    if v_root is null or v_path[1] is distinct from v_folder or v_path[cardinality(v_path)] is distinct from s.drive_ref
       or v_path && v_denied or v_path[1:v_root - 1] && v_selected then
      return '{"outcome": "out_of_scope"}';
    end if;
    update source.drive_binding x set root_chain = v_path[v_root + 1:cardinality(v_path) - 1] where x.drive_binding_id = s.binding_id
      and x.root_chain is distinct from v_path[v_root + 1:cardinality(v_path) - 1];
    update source.drive_item x set parent_ref = v_path[2], removed_at = null
    where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = v_folder
      and (x.parent_ref is distinct from v_path[2] or x.removed_at is not null);

    -- In one order, so that two roots of a drive that hold the same file never wait for each other in a circle.
    for i in select x from jsonb_array_elements(p -> 'items') x where x ->> 'ref' <> all (v_denied) order by x ->> 'ref' loop
      v_seen := v_seen + 1;
      insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
      values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i ->> 'ref', 'file', v_folder, s.marker) on conflict do nothing;
      select * into d from source.drive_item x
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = i ->> 'ref' for update;
      -- A file that moved between a health folder and another one keeps its marker. Until a step decides on the older
      -- revisions, nothing of it is registered, and the sweep says so.
      if not found or d.health_subject_id is distinct from s.marker then
        v_held := v_held + 1;
        continue;
      end if;
      select r.item_revision_id into v_revision from source.item_revision r
      where r.drive_item_id = d.drive_item_id and r.revision_ref = i ->> 'revision';
      if not found then
        select coalesce(max(r.revision_no), 0) + 1 into v_no from source.item_revision r where r.drive_item_id = d.drive_item_id;
        insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
        values (access.ctx_tenant(), d.drive_item_id, v_no, i ->> 'revision', (i ->> 'size')::bigint, i ->> 'digest',
                (i ->> 'modified_at')::timestamptz, left(i ->> 'name', 200)) returning item_revision_id into v_revision;
        insert into source.evidence (tenant_id, kind, connection_id, item_revision_id, source_at, health_subject_id)
        values (access.ctx_tenant(), 'item_revision', s.connection_id, v_revision, (i ->> 'modified_at')::timestamptz, s.marker)
        returning evidence_id into v_evidence;
        insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome, result, run_id, health_subject_id)
        values (access.ctx_tenant(), 'job', access.ctx_principal(), 'register_revision', v_revision::text, sha256(convert_to(i::text, 'utf8')), 'committed',
                jsonb_build_object('drive_item_id', d.drive_item_id, 'item_revision_id', v_revision, 'evidence_id', v_evidence, 'revision_no', v_no),
                k.run_id, s.marker);
        v_new := v_new + 1;
      end if;
      perform source.see_item(d);
      if d.current_revision_id is distinct from v_revision or d.removed_at is not null or d.drive_binding_id is distinct from s.binding_id
         or d.parent_ref is distinct from v_folder then
        update source.drive_item x set current_revision_id = v_revision, removed_at = null, drive_binding_id = s.binding_id, parent_ref = v_folder
        where x.drive_item_id = d.drive_item_id;
      end if;
    end loop;

    -- A folder with a marker of somebody else is not entered either. One that is selected for itself has its own sweep.
    -- Twenty levels below the selected folder are read. A deeper one is a gap.
    for i in select x from jsonb_array_elements(p -> 'folders') x where x #>> '{}' <> all (v_denied) order by x #>> '{}' loop
      if v_root > 20 and i #>> '{}' <> all (v_selected) then
        v_held := v_held + 1;
        continue;
      end if;
      insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
      values (access.ctx_tenant(), s.connection_id, s.binding_id, s.drive_ref, i #>> '{}', 'folder', v_folder, s.marker) on conflict do nothing;
      select * into d from source.drive_item x
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = i #>> '{}' for update;
      if i #>> '{}' = any (v_selected) then
        update source.drive_item x set parent_ref = v_folder, removed_at = null where x.drive_item_id = d.drive_item_id
          and (x.parent_ref is distinct from v_folder or x.removed_at is not null);
      elsif d.drive_item_id is null or d.health_subject_id is distinct from s.marker then
        v_held := v_held + 1;
      else
        update source.drive_item x set parent_ref = v_folder, removed_at = null, drive_binding_id = s.binding_id, last_seen_at = ops.clock_now()
        where x.drive_item_id = d.drive_item_id;
        if i #>> '{}' <> all (k.waiting) and i #>> '{}' <> all (v_path) then k.waiting := k.waiting || (i #>> '{}'); end if;
      end if;
    end loop;
  end if;

  update ops.run r set coverage = jsonb_build_object('pages', coalesce((r.coverage ->> 'pages')::int, 0) + 1,
      'seen', coalesce((r.coverage ->> 'seen')::int, 0) + v_seen,
      'registered', coalesce((r.coverage ->> 'registered')::int, 0) + v_new, 'held', coalesce((r.coverage ->> 'held')::int, 0) + v_held)
  where r.run_id = k.run_id;
  if v_new > 0 then perform ops.audit('register_revisions', 'drive_binding', s.binding_id, 'committed', null, s.marker); end if;
  if p ->> 'next' is not null then
    update source.scan_checkpoint x set cursor = p ->> 'next', waiting = k.waiting where x.drive_binding_id = s.binding_id;
    return jsonb_build_object('outcome', 'continue', 'registered', v_new, 'folder', v_folder, 'cursor', p ->> 'next');
  end if;
  return source.advance(s, k, v_new);
end $$;

-- The item was seen: by a listing, or by a question that found it. One that was out of scope counts again with every
-- revision it had. What a person withdrew is suppressed and stays so.
create function source.see_item(d source.drive_item) returns void
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  if d.last_seen_at is null then
    update source.evidence e set availability = 'available' from source.item_revision r
    where r.drive_item_id = d.drive_item_id and e.tenant_id = r.tenant_id and e.item_revision_id = r.item_revision_id and e.availability = 'revoked';
  end if;
  update source.drive_item x set last_seen_at = ops.clock_now() where x.drive_item_id = d.drive_item_id;
end $$;

-- Stores where the provider found an item. p_path leads from the item up to the nearest selected folder. When that one
-- counted as deleted or excluded until now, the path goes on up to the root of the drive, and the folder is in order
-- again. found, or no: nothing counts there, or held: it lies with the health records of a person. Such an item keeps
-- what it has until somebody with the right has decided.
create function source.place_item(s source.sweep, p_ref text, p_path text[]) returns text
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  b source.drive_binding;
  d source.drive_item;
  v_selected constant text[] := source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'selected');
  v_denied   constant text[] := source.ruled(access.ctx_tenant(), s.connection_id, s.drive_ref, 'exclude');
  v_root     constant integer := (select min(t.n) from unnest(p_path) with ordinality t (x, n) where t.x = any (v_selected));
begin
  if v_root is null or v_root not between 2 and 22 or p_path[1] <> p_ref or p_path && v_denied then return 'no'; end if;
  select * into d from source.drive_item x where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = p_ref for update;
  select * into b from source.drive_binding x
  where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.root_item_ref = p_path[v_root] and x.state <> 'removed';
  if not found then return 'held'; end if;           -- a folder that this job may not see
  if b.stopped_by in ('root_gone', 'excluded') and p_path[cardinality(p_path)] = s.drive_ref then
    update source.drive_binding x set state = 'active', root_chain = p_path[v_root + 1:cardinality(p_path) - 1]
    where x.drive_binding_id = b.drive_binding_id returning * into b;
  end if;
  if b.root_gone_at is not null or source.classes_of(b.tenant_id, b.drive_binding_id, b.state, b.knowledge_enabled) = '{}' or b.root_chain && v_denied then
    return 'no';
  elsif d.drive_item_id is null or b.health_subject_id is distinct from d.health_subject_id then return 'held'; end if;
  insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref, health_subject_id)
  select b.tenant_id, s.connection_id, b.drive_binding_id, s.drive_ref, p_path[n], 'folder', p_path[n + 1], b.health_subject_id
  from generate_series(2, v_root - 1) n on conflict do nothing;
  if (select count(*) from source.drive_item x where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref
      and x.native_item_ref = any (p_path[2:v_root - 1]) and x.health_subject_id is not distinct from b.health_subject_id) < v_root - 2 then return 'held'; end if;
  update source.drive_item x set parent_ref = p_path[n + 1], removed_at = null, drive_binding_id = b.drive_binding_id from generate_series(1, v_root - 1) n
  where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = p_path[n]
    and ((x.parent_ref, x.drive_binding_id) is distinct from (p_path[n + 1], b.drive_binding_id) or x.removed_at is not null);
  perform source.see_item(d);
  return 'found';
end $$;

-- p: answers, each with ref and one of path (where it lies, as source.place_item wants it), gone: true
-- (deleted, in the bin, or in a place that does not count) or failed: true (no answer about this item, although the
-- provider answers). With a folder that is gone also below: what was asked about the items in it, each with ref and path
-- or gone. They are stored first. Whatever was not asked about goes with its folder, and because it may lie in another
-- selected folder, those are read in the next hour.
create function api.record_answers(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  k source.scan_checkpoint;
  a jsonb;
  q jsonb;
  v_ref   text;
  v_place text;
  v_gone  boolean := false;
  v_rest  boolean := false;
  v_held  integer := 0;
begin
  perform access.require_route('job:drive_sweep');
  -- An answer can bring another folder back. That changes the version of the source, so its row is locked first.
  perform 1 from source.connection c join source.drive_binding b using (tenant_id, connection_id) join ops.job j on j.object_id = b.drive_binding_id
  where j.job_id = access.ctx_principal() for update of c;
  s := source.current_sweep();
  if not s.active then
    perform ops.release_lease(source.next_due(s, ops.clock_now()), null);
    return '{"outcome": "not_active"}';
  end if;
  select * into strict k from source.scan_checkpoint x where x.drive_binding_id = s.binding_id for update;
  if k.run_id is null or not k.asking then return '{"outcome": "stale_cursor"}'; end if;

  for q, a in select x, y from jsonb_array_elements(source.questions(s, k)) with ordinality t(x, n)
              join jsonb_array_elements(p -> 'answers') y on y ->> 'ref' = x ->> 'ref' order by n loop
    v_ref := q ->> 'ref';
    if a @> '{"failed": true}' then
      k.unanswered := k.unanswered || v_ref;
      continue;
    end if;
    v_place := case when a ? 'path' then source.place_item(s, v_ref, array(
      select x from jsonb_array_elements_text(a -> 'path') with ordinality t(x, n) order by n)) else 'no' end;
    if v_place = 'held' then
      v_held := v_held + 1;
      update source.drive_item x set last_seen_at = ops.clock_now()
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and x.native_item_ref = v_ref;
    elsif v_place = 'found' then
      -- A folder that moved inside this one while the sweep was under way is read now.
      if exists (select 1 from source.drive_item x where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref
                 and x.native_item_ref = v_ref and x.kind = 'folder' and x.drive_binding_id = s.binding_id) then
        k.waiting := k.waiting || v_ref;
      end if;
    else
      perform source.place_item(s, y ->> 'ref', array(select x from jsonb_array_elements_text(y -> 'path') with ordinality t(x, n) order by n))
      from jsonb_array_elements(a -> 'below') y where y ? 'path' and q -> 'below' ? (y ->> 'ref');
      v_rest := v_rest or (q ->> 'more')::boolean
        or jsonb_array_length(q -> 'below') > (select count(*) from jsonb_array_elements(a -> 'below') y where y ? 'path' or y @> '{"gone": true}');
      update source.drive_item x set removed_at = ops.clock_now()
      where x.connection_id = s.connection_id and x.drive_ref = s.drive_ref and (x.native_item_ref = v_ref or q -> 'below' ? x.native_item_ref
        and exists (select 1 from jsonb_array_elements(a -> 'below') y where y ->> 'ref' = x.native_item_ref and y @> '{"gone": true}'));
      v_gone := true;
    end if;
  end loop;
  if v_gone then perform source.withdraw(access.ctx_tenant(), s.connection_id); end if;
  if v_rest then
    perform source.look_elsewhere(s.connection_id, s.binding_id);
  end if;
  update ops.run r set coverage = coalesce(r.coverage, '{}') || jsonb_build_object('held', coalesce((r.coverage ->> 'held')::int, 0) + v_held)
  where r.run_id = k.run_id;
  return source.advance(s, k, 0);
end $$;

-- p: reason, with path (the way up as far as it was allowed or found) or location. The selected folder lies in an excluded
-- one, it is gone itself, its way up to the root of the drive cannot be followed, or it holds a special location that nobody decided on.
-- Nothing more of it is read. After the first three the way up is tested again once a day. An unknown location is a
-- question to the owner of the source.
create function api.stop_sweep(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  s source.sweep;
  v_reason text := p ->> 'reason';
begin
  perform access.require_route('job:drive_sweep');
  if v_reason is null or v_reason not in ('excluded', 'incomplete_ancestry', 'root_gone', 'unknown_location')
     or (v_reason = 'unknown_location') <> (p ->> 'location' is not null) then
    raise exception 'unknown reason' using errcode = '22023';
  end if;
  -- The version of the source changes too, so its row is locked first and in one step.
  perform 1 from source.connection c join source.drive_binding b using (tenant_id, connection_id) join ops.job j on j.object_id = b.drive_binding_id
  where j.job_id = access.ctx_principal() for update of c;
  s := source.current_sweep();
  if s.active or s.checking then
    if v_reason = 'excluded' then
      update source.drive_binding b set root_chain = array(select x from jsonb_array_elements_text(p -> 'path') with ordinality t(x, n)
        where n > 1 and x <> s.drive_ref order by n) where b.drive_binding_id = s.binding_id;
    elsif v_reason = 'unknown_location' then
      insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, source_ref, next_action, owner_account_id, health_subject_id)
      select access.ctx_tenant(), 'unknown_location', 'drive_binding', s.binding_id, s.connection_id, p ->> 'location', 'review.source_folder',
             c.owner_account_id, s.marker from source.connection c where c.connection_id = s.connection_id
      on conflict do nothing;
    end if;
    -- A folder that is deleted or in the trash takes its files along (rule 8). One that only cannot be followed keeps them.
    update source.drive_binding b set state = 'unverified', stopped_by = v_reason,
      root_gone_at = case when v_reason = 'root_gone' then coalesce(b.root_gone_at, ops.clock_now()) end
    where b.drive_binding_id = s.binding_id;
    if s.checking then perform source.withdraw(access.ctx_tenant(), s.connection_id); end if; -- no change of the state does it
    perform source.settle_sweep(s, 'failed', null);
  end if;
  perform ops.release_lease(case when v_reason = 'unknown_location' then source.next_due(s, ops.clock_now()) else ops.clock_now() + interval '1 day' end, null);
  return '{"outcome": "stopped"}';
end $$;

------------------------------------------------------------------------------------------------------------------------
-- What rests on a file that is out of scope (rule 16)
------------------------------------------------------------------------------------------------------------------------

-- On hold: no source is left, and at least one of them may come back. It is computed by every reading and stored nowhere.
create function source.on_hold(p_sources uuid[]) returns boolean
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(bool_or(e.availability = 'revoked') and not bool_or(e.availability in ('available', 'unverified')), false)
  from source.evidence e where e.evidence_id = any (p_sources)
$$;
-- The sources of a proposal: those that its revisions name, and those of the decision that made it.
create function life.proposal_sources(p_proposal uuid) returns uuid[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select array(select r.evidence_id from life.proposal_revision r where r.proposal_id = p_proposal and r.evidence_id is not null
    union select b.evidence_id from life.proposal p join knowledge.decision d on d.receipt_id = p.created_by_receipt
      join knowledge.edge_basis b on b.decision_id = d.decision_id and b.role = 'supports' where p.proposal_id = p_proposal)
$$;
-- What a person approved once is never on hold, because the approval carries it.
create function life.is_held(p life.proposal) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p.state = 'proposed' and not exists (select 1 from life.proposal_decision d where d.proposal_id = p.proposal_id and d.decision = 'approve')
    and source.on_hold(life.proposal_sources(p.proposal_id))
$$;

-- Only what a person withdrew or forgot ends a proposal, and only when no other source is left, not even one on hold.
drop trigger withdraw_proposals on source.evidence;
create or replace function life.withdraw_unsupported() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  update life.proposal x set state = 'withdrawn', row_version = x.row_version + 1
  where x.tenant_id = new.tenant_id and x.state = 'proposed'
    and (exists (select 1 from life.proposal_revision r where r.tenant_id = x.tenant_id and r.proposal_id = x.proposal_id and r.evidence_id = new.evidence_id)
      or exists (select 1 from knowledge.edge_basis b join knowledge.decision d on d.tenant_id = b.tenant_id and d.decision_id = b.decision_id
                 where b.tenant_id = x.tenant_id and b.evidence_id = new.evidence_id and b.role = 'supports' and d.receipt_id = x.created_by_receipt))
    and not exists (select 1 from life.proposal_decision d where d.tenant_id = x.tenant_id and d.proposal_id = x.proposal_id and d.decision = 'approve')
    and not exists (select 1 from source.evidence e where e.evidence_id = any (life.proposal_sources(x.proposal_id)) and e.availability <> 'suppressed');
  return null;
end $$;
create trigger withdraw_proposals after update of availability on source.evidence for each row
  when (old.availability <> 'suppressed' and new.availability = 'suppressed') execute function life.withdraw_unsupported();

-- The end of a source no longer changes a proposal, so the role that ends it needs no right there.
do $$
declare t text;
begin
  foreach t in array array['life.proposal', 'life.proposal_revision', 'knowledge.decision', 'knowledge.edge_basis'] loop
    execute format('drop policy ctx_read on %s', t);
  end loop;
  drop policy ctx_end on life.proposal;
end $$;
revoke select (tenant_id, proposal_id, current_revision_no, state, row_version, created_by_receipt), update (state, row_version) on life.proposal from aidar_ctx;
revoke select (tenant_id, proposal_id, revision_no, evidence_id) on life.proposal_revision from aidar_ctx;
revoke select (tenant_id, decision_id, receipt_id) on knowledge.decision from aidar_ctx;
revoke select (tenant_id, decision_id, evidence_id, role) on knowledge.edge_basis from aidar_ctx;

-- Every reading of a proposal, and of the line of a read, leaves out what is on hold.
do $$
declare
  r record;
  v_text text;
begin
  for r in select * from (values
      ('life.record_buckets(timestamptz, text)', $q$where p.state = 'proposed' and (p.expires_at is null or p.expires_at > p_at) and x.holds$q$,
        $q$ and not life.is_held(p)$q$),
      ('life.record_buckets(timestamptz, text)', $q$'marked_urgent_unplaced', 'unknown_location')$q$,
        $q$ and (e.kind = 'marked_urgent_unplaced' or not source.on_hold(array[e.evidence_id]))$q$),
      ('api.resolve_page(jsonb)', $q$where x.state = 'proposed' and (x.expires_at is null or x.expires_at > v_at)$q$, $q$ and not life.is_held(x)$q$)) t (name, was, more) loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '%: the reading is not in one place', r.name; end if;
    execute replace(v_text, r.was, r.was || r.more);
  end loop;
end $$;
create or replace function life.item_detail(p_id uuid, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when not exists (select 1 from life.proposal x where x.proposal_id = p_id and (life.is_held(x)
      or x.state = 'withdrawn' and x.proposal_id in (select r.proposal_id from life.proposal_revision r
        join source.evidence e on e.evidence_id = r.evidence_id and e.availability not in ('available', 'unverified') where r.revision_no = x.current_revision_no)))
    then life.record_detail(p_id, p_zone) end
$$;

-- The list of the sources names why a folder was stopped and how many folders in it could not be listed.
do $$
declare
  v_text text := pg_get_functiondef('source.describe_source(source.connection, timestamptz)'::regprocedure);
  c_was constant text := $q$'verified_at', k.verified_at)$q$;
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'source.describe_source: the folder is not in one place'; end if;
  execute replace(v_text, c_was, $q$'verified_at', k.verified_at, 'stopped_by', r.stopped_by, 'not_listed', k.not_listed)$q$);
end $$;

grant execute on function source.end_position(), source.places(uuid, uuid), source.questions(source.sweep, source.scan_checkpoint),
  source.advance(source.sweep, source.scan_checkpoint, integer), source.see_item(source.drive_item), source.place_item(source.sweep, text, text[]),
  source.look_elsewhere(uuid, uuid), source.on_hold(uuid[]), life.proposal_sources(uuid), life.is_held(life.proposal),
  api.begin_sweep(jsonb), api.resume_sweep(jsonb), api.record_page(jsonb), api.record_answers(jsonb), api.stop_sweep(jsonb) to aidar_app;
