-- XO-08: mail on request (Operator Contracts R10; Data Design 08, source.read_request and rules 9 to 11; API 05C and 07).
-- A press of the person stores one request. The Worker starts the external task of this person once. The run of that task
-- claims the request, reads with its own connector, and writes under the request until its time limit ends.
-- Aidar reads no mailbox, starts nothing by itself and never starts anything twice.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- The task that a press starts, and its client
------------------------------------------------------------------------------------------------------------------------

create table access.operator_task (
  tenant_id        uuid not null references access.tenant,
  account_id       uuid not null references access.account,
  task_ref         text not null check (task_ref ~ '^trig_[A-Za-z0-9]{8,100}$'),             -- the rest of the address is fixed in the code
  encrypted_token  bytea not null check (octet_length(encrypted_token) between 1 and 4000),  -- class C
  key_no           smallint not null check (key_no >= 1),
  set_up_at        timestamptz not null default ops.clock_now(),
  last_start_state text check (last_start_state in ('sent', 'refused', 'limited', 'unavailable', 'unknown')),
  last_start_at    timestamptz,
  primary key (tenant_id, account_id),
  check ((last_start_state is null) = (last_start_at is null))
);
create index operator_task_account on access.operator_task (account_id);
select ops.register_table('access.operator_task', 'excluded', p_reason => 'It holds a credential. After a restore the person enters it again.');
create policy ctx_read on access.operator_task for select to aidar_ctx using (true);
create policy ctx_insert on access.operator_task for insert to aidar_ctx with check (true);
create policy ctx_update on access.operator_task for update to aidar_ctx using (true) with check (true);
create policy ctx_end on access.operator_task for delete to aidar_ctx using (true);
grant select, insert, delete, update (task_ref, encrypted_token, key_no, set_up_at, last_start_state, last_start_at)
  on access.operator_task to aidar_ctx;

-- Its client is the writer of a function of its own, which only the person gives away.
alter table access.writer_role drop constraint writer_function;
alter table access.writer_role add constraint writer_function
  check (function in ('mail_event', 'mail_slot', 'mail_request', 'morning_brief', 'effects'));

-- A slot is judged by the reports of slots. A source of one person's health has no line in the shared row of a run, so
-- its own row keeps the last one. A reading on request writes last_outcome and leaves these two alone.
alter table source.coverage
  add column slot_outcome text check (slot_outcome in ('completed', 'partial', 'held', 'failed')),
  add column slot_outcome_at timestamptz;
grant update (slot_outcome, slot_outcome_at) on source.coverage to aidar_app;
grant select (slot_outcome, slot_outcome_at) on source.coverage to aidar_export, aidar_ctx;
-- Forced row security would hide the rows of every workspace from this statement.
alter table source.coverage no force row level security;
update source.coverage v set slot_outcome = v.last_outcome, slot_outcome_at = v.last_outcome_at
where v.mode = 'slot' and v.folder_class not in ('drive_inbox', 'drive_knowledge') and v.last_outcome is not null;
alter table source.coverage force row level security;

grant create on schema access, api to aidar_ctx;     -- only until the functions are there
set local role aidar_ctx;

create or replace function access.writer_functions() returns table (n integer, function text, scope text)
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  values (1, 'mail_event', 'aidar.events.write'), (2, 'mail_slot', 'aidar.events.write'), (3, 'mail_request', 'aidar.events.write'),
         (4, 'morning_brief', 'aidar.brief.write'), (5, 'effects', 'aidar.effects')
$$;

-- A client that connects takes what nobody does. It never takes the readings on request, because only the client of the
-- task can serve them.
create or replace function access.assign_writer(p_tenant uuid, p_grant uuid) returns void
language sql set search_path = pg_catalog, access, pg_temp as $$
  with taken as (
    insert into access.writer_role as w (tenant_id, account_id, function, client_grant_id)
      select g.tenant_id, g.account_id, f.function, g.client_grant_id
      from access.client_grant g join access.writer_functions() f on f.scope = any (g.scopes) and f.function <> 'mail_request'
      where g.tenant_id = p_tenant and g.client_grant_id = p_grant and g.connected_at is not null and g.revoked_at is null
      order by f.function
    on conflict (tenant_id, account_id, function) do update
      set client_grant_id = excluded.client_grant_id, row_version = w.row_version + 1, set_by = 'connection', set_at = ops.clock_now()
      where w.client_grant_id is null and not w.left_open
    returning w.tenant_id, w.account_id, w.function, w.client_grant_id)
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    select t.tenant_id, t.account_id, 'user', 'writer_assigned', 'client_grant', t.client_grant_id, 'committed', t.function from taken t
$$;

-- What the person sees of the own task. Its address and its token are in no answer.
create function access.mail_reader() returns jsonb
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select jsonb_build_object('set_up_at', t.set_up_at, 'client_id', (
      select g.client_grant_id from access.writer_role w
      join access.client_grant g on g.tenant_id = w.tenant_id and g.client_grant_id = w.client_grant_id
      where w.tenant_id = t.tenant_id and w.account_id = t.account_id and w.function = 'mail_request'
        and g.connected_at is not null and g.revoked_at is null),
    'last_start', case when t.last_start_at is not null then jsonb_build_object('state', t.last_start_state, 'at', t.last_start_at) end)
  from access.operator_task t
  where t.tenant_id = access.ctx_tenant() and t.account_id = access.ctx_actor() and access.ctx_kind() = 'user'
$$;

-- The one way to the token: in a press of the person whose task it is.
create function access.mail_task() returns jsonb
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select jsonb_build_object('task_ref', t.task_ref, 'token', encode(t.encrypted_token, 'hex'), 'key_no', t.key_no)
  from access.operator_task t
  where t.tenant_id = access.ctx_tenant() and t.account_id = access.ctx_actor() and access.ctx_kind() = 'user'
    and access.ctx() ->> 'route' = 'rest:createMailRead'
$$;

-- What became of a start, unless the person has entered another task since the press.
create function access.note_mail_start(p_asked timestamptz, p_state text) returns void
language sql security definer set search_path = pg_catalog, access, pg_temp as $$
  update access.operator_task t set last_start_state = p_state, last_start_at = ops.clock_now()
  where t.tenant_id = access.ctx_tenant() and t.account_id = access.ctx_actor() and access.ctx_kind() = 'user'
    and access.ctx() ->> 'route' = 'rest:createMailRead' and t.set_up_at <= p_asked
$$;
grant execute on function access.mail_reader(), access.mail_task(), access.note_mail_start(timestamptz, text) to aidar_app;

-- PUT /mail-reader. The Worker has encrypted the token. In one transaction its client becomes the writer.
create function api.set_mail_reader(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'setMailReader';
  v_now       timestamptz := ops.clock_now();
  v_client    uuid;
  v_earlier   jsonb;
  v_result    jsonb;
begin
  perform access.require_route('rest:setMailReader');
  v_earlier := access.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_build_object('outcome', 'replay', 'data', v_earlier); end if;

  -- The grant before the function, as in api.set_writer.
  select g.client_grant_id into v_client from access.client_grant g
  where g.tenant_id = access.ctx_tenant() and g.account_id = access.ctx_actor() and g.client_grant_id::text = p ->> 'client'
    and g.connected_at is not null and g.revoked_at is null
    and exists (select 1 from access.writer_functions() f where f.function = 'mail_request' and f.scope = any (g.scopes)) for share;
  if not found then return ops.issue('["client"]', 'issue.scope_missing'); end if;
  if p ->> 'task_ref' is null and access.mail_reader() is null then return ops.issue('["address"]', 'issue.set_up_needed'); end if;

  insert into access.writer_role as w (tenant_id, account_id, function, client_grant_id, set_by, set_at)
    values (access.ctx_tenant(), access.ctx_actor(), 'mail_request', v_client, 'person', v_now)
    on conflict (tenant_id, account_id, function) do update
      set client_grant_id = excluded.client_grant_id, left_open = false, row_version = w.row_version + 1, set_by = 'person', set_at = v_now
      where w.client_grant_id is distinct from excluded.client_grant_id;
  if found then
    insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
      values (access.ctx_tenant(), access.ctx_actor(), 'user', 'writer_set', 'client_grant', v_client, 'committed', 'mail_request');
  end if;
  -- Without an address and a token only the client changes, and the task stays with its last start.
  insert into access.operator_task as t (tenant_id, account_id, task_ref, encrypted_token, key_no, set_up_at)
    select access.ctx_tenant(), access.ctx_actor(), p ->> 'task_ref', decode(p ->> 'token', 'hex'), (p ->> 'key_no')::smallint, v_now
    where p ->> 'task_ref' is not null
    on conflict (tenant_id, account_id) do update
      set task_ref = excluded.task_ref, encrypted_token = excluded.encrypted_token, key_no = excluded.key_no, set_up_at = v_now,
          last_start_state = null, last_start_at = null;
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    values (access.ctx_tenant(), access.ctx_actor(), 'user', 'mail_reader_set', 'client_grant', v_client, 'committed', null);
  v_result := jsonb_build_object('mail_reader', access.mail_reader(), 'committed_at', v_now);
  return jsonb_build_object('outcome', 'committed', 'data', v_result || jsonb_build_object('receipt_id', access.keep_receipt(c_operation, p, v_result)));
end $$;

-- DELETE /mail-reader. The token ends at the vendor only when the person ends it there. The client keeps its name for the
-- work, so that a new token needs no second choice.
create function api.remove_mail_reader(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'removeMailReader';
  v_earlier   jsonb;
  v_result    jsonb;
begin
  perform access.require_route('rest:removeMailReader');
  v_earlier := access.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return jsonb_build_object('outcome', 'replay', 'data', v_earlier); end if;
  delete from access.operator_task t where t.tenant_id = access.ctx_tenant() and t.account_id = access.ctx_actor();
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code)
    values (access.ctx_tenant(), access.ctx_actor(), 'user', 'mail_reader_removed', 'account', access.ctx_actor(), 'committed', null);
  v_result := jsonb_build_object('mail_reader', null, 'committed_at', ops.clock_now());
  return jsonb_build_object('outcome', 'committed', 'data', v_result || jsonb_build_object('receipt_id', access.keep_receipt(c_operation, p, v_result)));
end $$;
grant execute on function api.set_mail_reader(jsonb), api.remove_mail_reader(jsonb) to aidar_app;

-- The report of a slot decides for a health source (see above). Everything else is as before.
do $$
declare
  v_text text;
  r record;
begin
  for r in select * from (values
      ('access.run_gaps(text, timestamptz, time, jsonb)', 'v.last_outcome, v.last_outcome_at, v.open_failures',
        'v.slot_outcome as last_outcome, v.slot_outcome_at as last_outcome_at, v.open_failures'),
      -- The closure of a workspace ends the token with every other credential.
      ('access.begin_closure()', '  delete from access.client_token x where x.tenant_id = v_tenant;
', '  delete from access.client_token x where x.tenant_id = v_tenant;
  delete from access.operator_task x where x.tenant_id = v_tenant or x.account_id = v_account;
')) as edit (place, was, now) loop
    v_text := pg_get_functiondef(r.place::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '% has another text than expected: %', r.place, r.was; end if;
    execute replace(v_text, r.was, r.now);
  end loop;
end $$;
set local role aidar_ddl;
revoke create on schema access, api from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- One press and what became of it
------------------------------------------------------------------------------------------------------------------------

create table source.read_request (                   -- no text of a message, and no name of one
  tenant_id         uuid not null references access.tenant,
  read_request_id   uuid not null default gen_random_uuid(),
  account_id        uuid not null references access.account,
  provider          text not null check (provider in ('google', 'microsoft')),
  connection_ids    uuid[] not null check (cardinality(connection_ids) > 0),
  asked_at          timestamptz not null default ops.clock_now(),
  start_state       text not null default 'sending' check (start_state in ('sending', 'sent', 'refused', 'limited', 'unavailable', 'unknown')),
  start_reason      text check (start_reason ~ '^[a-z0-9_]{1,40}$'),
  run_url           text check (run_url ~ '^https://claude\.ai/[\x21-\x7e]+$' and length(run_url) <= 518),
  claimed_by        uuid,
  claimed_at        timestamptz,
  lease_until       timestamptz,
  closed_at         timestamptz,
  outcome           text check (outcome in ('closed', 'closed_with_gaps', 'not_started', 'replaced')),
  folders           jsonb not null default '{}',     -- per folder class that the run has to read: where it starts, and what it reported
  counts            jsonb not null default '{"entries": [], "held": [], "again": []}', -- what each was counted for, so that nothing counts twice
  health_subject_id uuid check (health_subject_id is null), -- it speaks of several sources
  row_xid           xid8 not null default pg_current_xact_id(),
  primary key (tenant_id, read_request_id),
  foreign key (tenant_id, claimed_by) references access.client_grant,
  check ((claimed_by is null) = (claimed_at is null) and (claimed_at is null) = (lease_until is null)),
  check ((outcome is null) = (closed_at is null)),
  check (outcome not in ('closed', 'closed_with_gaps') or claimed_by is not null)
);
create unique index read_request_open on source.read_request (tenant_id, account_id, provider) where outcome is null;
create index read_request_account on source.read_request (account_id, asked_at);
create index read_request_client on source.read_request (tenant_id, claimed_by) where claimed_by is not null;
select ops.register_table('source.read_request', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'start_state and outcome are progress, not a restriction');
select ops.add_root_policies('source.read_request', 'source', true, true);
create policy own_request on source.read_request as restrictive for all to aidar_app
  using (account_id = (select access.ctx_actor())) with check (account_id = (select access.ctx_actor()));
grant select, insert (tenant_id, account_id, provider, connection_ids, asked_at),
  update (start_state, start_reason, run_url, claimed_by, claimed_at, lease_until, closed_at, outcome, folders, counts)
  on source.read_request to aidar_app;

-- The mail folders that a reading covers: every class of a source with slots, and the inbox of one with events.
create function source.read_folders(p_connections uuid[]) returns setof source.coverage
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select v.* from source.coverage v where v.connection_id = any (p_connections)
    and (v.mode = 'slot' and v.folder_class in ('inbox', 'sent', 'junk') or v.mode = 'event' and v.folder_class = 'inbox')
$$;

-- An open request that nobody can take over yet: 15 minutes for the claim, then the time limit of the run.
create function source.read_busy_until(r source.read_request) returns timestamptz
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select case when r.outcome is null then coalesce(r.lease_until, r.asked_at + interval '15 minutes') end
$$;

create function source.describe_read(r source.read_request, p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with s as (select case
      when r.outcome = 'closed' then 'done' when r.outcome = 'closed_with_gaps' then 'done_with_gaps' when r.outcome = 'not_started' then 'not_started'
      when r.claimed_at is not null then case when r.outcome is null and p_now < r.lease_until then 'reading' else 'not_finished' end
      when r.outcome = 'replaced' or p_now >= r.asked_at + interval '15 minutes' then 'not_begun'
      when r.start_state = 'sent' then 'asked' else 'uncertain' end as state)
  select jsonb_build_object('request_id', r.read_request_id, 'provider', r.provider, 'asked_at', r.asked_at, 'state', s.state,
    'reason', case s.state when 'not_started' then r.start_state end, 'run_url', case when s.state <> 'not_started' then r.run_url end,
    'result', case when r.outcome in ('closed', 'closed_with_gaps') or r.counts <> '{"entries": [], "held": [], "again": []}'
        or exists (select 1 from jsonb_each(r.folders) f where f.value ? 'outcome') then jsonb_build_object(
      'read', (select coalesce(sum((f.value ->> 'read')::bigint), 0) from jsonb_each(r.folders) f) + jsonb_array_length(r.counts -> 'again'),
      'entries', jsonb_array_length(r.counts -> 'entries'), 'held', jsonb_array_length(r.counts -> 'held'),
      'more', exists (select 1 from jsonb_each(r.folders) f where (f.value ->> 'more')::boolean),
      'covered', (select coalesce(jsonb_agg(jsonb_build_object('connection_id', c.connection_id, 'alias', c.account_alias, 'through', t.through)
          order by c.account_alias), '[]')
        from source.connection c cross join lateral (
          -- As the run left it. What the run could not read stands as it is now.
          select case when bool_and(x.through is not null) then min(x.through) end as through
          from (select coalesce((r.folders -> (v.connection_id || '/' || v.folder_class) ->> 'through')::timestamptz, v.verified_through) as through
                from source.read_folders(array[c.connection_id]) v) x) t
        where c.connection_id = any (r.connection_ids))) end)
  from s
$$;

create function source.describe_claim(r source.read_request) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_build_object('read_request_id', r.read_request_id, 'lease_until', r.lease_until, 'max_messages', 50,
    'folders', (select coalesce(jsonb_agg(jsonb_build_object('binding', c.connection_id, 'source_alias', c.account_alias, 'folder_class', v.folder_class,
        'position', f.value -> 'position', 'start_from', f.value -> 'start_from',
        'open_messages', case v.mode when 'event' then source.open_messages(c.connection_id, v.folder_class) end) order by c.account_alias, v.folder_class), '[]')
      from jsonb_each(r.folders) f join source.coverage v on v.connection_id || '/' || v.folder_class = f.key and v.connection_id = any (r.connection_ids)
      join source.connection c on c.connection_id = v.connection_id),
    'left_out', (select coalesce(jsonb_agg(x order by x), '[]') from unnest(r.connection_ids) x
      where not exists (select 1 from jsonb_object_keys(r.folders) k where k like x || '/%')))
$$;

-- The two buttons of the person, or null without mail at either provider.
create function source.mail_buttons(p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_object_agg(b.provider, jsonb_build_object(
    'state', case when p_now < source.read_busy_until(l.request) then 'busy' when access.mail_reader() ->> 'client_id' is null then 'set_up_needed' else 'ready' end,
    'last', case when (l.request).read_request_id is not null then source.describe_read(l.request, p_now) end))
  from (select distinct case c.provider when 'gmail' then 'google' else 'microsoft' end as provider from source.connection c
        where c.owner_account_id = access.ctx_actor() and c.kind = 'mail' and c.state = 'active' and c.provider in ('gmail', 'outlook')) b
  left join lateral (select x as request from source.read_request x where x.provider = b.provider order by x.asked_at desc, x.closed_at desc nulls first limit 1) l on true
$$;

-- POST /mail-reads, before the start. Only start leaves the database with the token, and only the Worker sees it.
create function api.request_mail_read(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'createMailRead';
  v_now       timestamptz := ops.clock_now();
  v_provider  text := p -> 'input' ->> 'provider';
  v_earlier   jsonb;
  v_reader    jsonb;
  v_ids       uuid[];
  v_kept      jsonb;
  r source.read_request;
begin
  perform access.require_route('rest:createMailRead');
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then
    select * into r from source.read_request x where x.read_request_id::text = v_earlier -> 'data' ->> 'request_id';
    if not found then return '{"outcome": "not_found"}'; end if;
    return jsonb_build_object('outcome', 'replay', 'data', source.describe_read(r, v_now) || (v_earlier -> 'data'));
  end if;

  -- Two presses follow each other from here on, and so do a press and a claim.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('mail_read', access.ctx_tenant(), access.ctx_actor())::text, 0));
  select * into r from source.read_request x where x.provider = v_provider and x.outcome is null for update;
  if v_now < source.read_busy_until(r) then
    v_kept := ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('request_id', r.read_request_id, 'already_open', true));
    return jsonb_build_object('outcome', 'committed', 'data', source.describe_read(r, v_now) || (v_kept -> 'data'));
  end if;

  select array_agg(c.connection_id order by c.connection_id) into v_ids from source.connection c
  where c.owner_account_id = access.ctx_actor() and c.kind = 'mail' and c.state = 'active'
    and c.provider = case v_provider when 'google' then 'gmail' else 'outlook' end;
  if v_ids is null then return ops.issue('["provider"]', 'issue.no_mail_connection'); end if;
  v_reader := access.mail_reader();
  if v_reader is null then return ops.issue('["provider"]', 'issue.set_up_needed'); end if;
  if v_reader ->> 'client_id' is null then return ops.issue('["provider"]', 'issue.no_reader'); end if;
  if (select count(*) from source.read_request x where x.asked_at > v_now - interval '26 hours'
      and (x.asked_at at time zone access.ctx_zone())::date = (v_now at time zone access.ctx_zone())::date) >= 20 then
    return '{"outcome": "rate_limited"}';
  end if;

  update source.read_request x set outcome = 'replaced', closed_at = v_now where x.read_request_id = r.read_request_id;
  insert into source.read_request (tenant_id, account_id, provider, connection_ids, asked_at)
    values (access.ctx_tenant(), access.ctx_actor(), v_provider, v_ids, v_now) returning * into r;
  perform ops.audit('mail_read_requested', 'read_request', r.read_request_id, 'committed', v_provider);
  v_kept := ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('request_id', r.read_request_id, 'already_open', false));
  return jsonb_build_object('outcome', 'committed', 'data', source.describe_read(r, v_now) || (v_kept -> 'data'), 'start', access.mail_task());
end $$;

-- After the start. A start that is certain to have begun nothing ends the request, unless a run has claimed it already.
create function api.record_mail_start(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now timestamptz := ops.clock_now();
  v_state text := p ->> 'state';
  r source.read_request;
begin
  perform access.require_route('rest:createMailRead');
  update source.read_request x set start_state = v_state, start_reason = p ->> 'reason', run_url = p ->> 'run_url',
    outcome = case when v_state in ('refused', 'limited', 'unavailable') and x.claimed_at is null and x.outcome is null then 'not_started' else x.outcome end,
    closed_at = case when v_state in ('refused', 'limited', 'unavailable') and x.claimed_at is null and x.outcome is null then v_now else x.closed_at end
  where x.read_request_id::text = p ->> 'id' and x.start_state = 'sending' returning * into r;
  if found then
    perform access.note_mail_start(r.asked_at, v_state);
    perform ops.audit('mail_read_started', 'read_request', r.read_request_id, 'committed', v_state);
  else
    select * into r from source.read_request x where x.read_request_id::text = p ->> 'id';
    if not found then return '{"outcome": "not_found"}'; end if;
  end if;
  return jsonb_build_object('outcome', 'committed', 'data', source.describe_read(r, v_now));
end $$;

create function api.get_mail_read(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare r source.read_request;
begin
  perform access.require_route('rest:getMailRead');
  select * into r from source.read_request x where x.read_request_id::text = p ->> 'id';
  if not found then return '{"outcome": "not_found"}'; end if;
  return ops.frame(ops.clock_now(), source.describe_read(r, ops.clock_now()));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The run
------------------------------------------------------------------------------------------------------------------------

create function api.claim_mail_read(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'claim_mail_read';
  v_now       timestamptz := ops.clock_now();
  v_earlier   jsonb;
  v_folders   jsonb;
  v_kept      jsonb;
  r source.read_request;
begin
  perform access.require_route('mcp:claim_mail_read');
  if not access.hold_writer('mail_request') then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then
    select * into r from source.read_request x where x.read_request_id::text = v_earlier -> 'data' ->> 'read_request_id';
    if not found then return '{"outcome": "not_found"}'; end if;
    return jsonb_build_object('outcome', 'replay', 'data', source.describe_claim(r) || (v_earlier -> 'data'));
  end if;

  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('mail_read', access.ctx_tenant(), access.ctx_actor())::text, 0));
  select * into r from source.read_request x where x.outcome is null and x.claimed_at is null and x.asked_at > v_now - interval '60 minutes'
  order by x.asked_at, x.read_request_id limit 1 for update;
  if not found then return ops.frame(v_now, '{"read_request_id": null}'); end if;

  -- Where nothing was ever verified the range starts when the source was connected, or three days before the press when
  -- that is earlier. What came before stays a gap that can be seen.
  select coalesce(jsonb_object_agg(v.connection_id || '/' || v.folder_class, jsonb_build_object('position', v.range_marker,
      'start_from', coalesce(v.verified_through, least(v.slots_from, r.asked_at - interval '3 days')), 'through', v.verified_through,
      'read', 0, 'more', false, 'complete', false)), '{}') into v_folders
  from source.connection c cross join source.read_folders(r.connection_ids) v
  where c.connection_id = v.connection_id and c.state = 'active' and c.owner_account_id = access.ctx_actor();
  update source.read_request x set claimed_by = access.ctx_principal(), claimed_at = v_now, lease_until = v_now + interval '30 minutes', folders = v_folders
  where x.read_request_id = r.read_request_id returning * into r;
  perform ops.audit(c_operation, 'read_request', r.read_request_id, 'committed', r.provider);
  v_kept := ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('read_request_id', r.read_request_id));
  return jsonb_build_object('outcome', 'committed', 'data', source.describe_claim(r) || (v_kept -> 'data'));
end $$;
grant execute on function api.request_mail_read(jsonb), api.record_mail_start(jsonb), api.get_mail_read(jsonb), api.claim_mail_read(jsonb),
  source.read_folders(uuid[]), source.read_busy_until(source.read_request), source.describe_read(source.read_request, timestamptz),
  source.describe_claim(source.read_request), source.mail_buttons(timestamptz) to aidar_app;

-- The request that this client has claimed and may still write for, held until the end of the transaction. Its writes
-- follow each other, and a press that replaces it waits for them.
create function source.hold_request(p_id text) returns source.read_request
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare r source.read_request;
begin
  select * into r from source.read_request x
  where x.read_request_id::text = p_id and x.claimed_by = access.ctx_principal() and x.outcome is null and x.lease_until > ops.clock_now() for update;
  return r;
end $$;

-- Each mark stands once in its list.
create function source.mark_read(p_counts jsonb, p_list text, p_mark text) returns jsonb
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select jsonb_set(p_counts, array[p_list], (p_counts -> p_list) - p_mark || to_jsonb(p_mark))
$$;
create function source.read_mark(variadic p_parts text[]) returns text
language sql immutable set search_path = pg_catalog, source, pg_temp as $$
  select left(encode(sha256(convert_to(to_jsonb(p_parts)::text, 'utf8')), 'hex'), 32)
$$;
grant execute on function source.hold_request(text), source.mark_read(jsonb, text, text), source.read_mark(text[]) to aidar_app;

create or replace function api.submit_event(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_binding constant text := p -> 'input' -> 'source' ->> 'binding';
  v_id      constant text := p -> 'input' ->> 'read_request_id';
  v_new     constant jsonb := p -> 'input' -> 'event';
  v_role    text;
  v_earlier jsonb;
  v_result  jsonb;
  v_mark    text;
  r source.read_request;
begin
  perform access.require_route('rest:submitEvent', 'mcp:submit_event');
  if v_id is not null and not access.hold_writer('mail_request') then
    perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  if access.ctx_kind() = 'client' then
    if v_id is null and not access.ctx_writer_roles() && '{mail_event,mail_slot}' then
      perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
      return '{"outcome": "denied"}';
    end if;
    -- A function belongs to one account. A source of another member is no source of this client.
    if exists (select 1 from source.connection c where c.connection_id::text = v_binding and c.owner_account_id <> access.ctx_actor()) then
      perform ops.audit('submit_event', 'connection', null, 'denied', 'not_found');
      return '{"outcome": "not_found"}';
    end if;
    select source.operator_role(c.connection_id) into v_role from source.connection c where c.connection_id::text = v_binding;
    if v_id is null and v_role is not null and not access.hold_writer(v_role) then
      perform ops.audit('submit_event', 'request', null, 'denied', 'not_writer');
      return '{"outcome": "denied"}';
    end if;
  end if;
  if v_id is null then return life.record_event(p); end if;

  -- What was stored before is answered again, also after the time limit. A key with other content is refused below.
  v_earlier := ops.earlier_receipt('submit_event', p);
  if v_earlier is not null and not v_earlier ? 'conflict' then return v_earlier; end if;
  r := source.hold_request(v_id);
  if r.read_request_id is null then return ops.issue('["read_request_id"]', 'issue.read_request_ended'); end if;
  if not exists (select 1 from jsonb_object_keys(r.folders) k where split_part(k, '/', 1) = v_binding) then
    return ops.issue('["source", "binding"]', 'issue.not_allowed');
  end if;
  v_result := life.record_event(p #- '{input,read_request_id}');
  v_mark := source.read_mark(v_binding, p -> 'input' -> 'source' ->> 'message_ref', v_new ->> 'kind', v_new ->> 'instance_ref', v_new ->> 'term_end');
  if v_result ->> 'outcome' = 'held' then
    update source.read_request x set counts = source.mark_read(x.counts, 'held', v_mark) where x.read_request_id = r.read_request_id;
  elsif v_result ->> 'outcome' = 'committed' then
    r.counts := jsonb_set(r.counts, '{held}', (r.counts -> 'held') - v_mark);
    if v_result -> 'data' ->> 'disposition' <> 'unchanged' then r.counts := source.mark_read(r.counts, 'entries', v_result -> 'data' ->> 'event_id'); end if;
    update source.read_request x set counts = r.counts where x.read_request_id = r.read_request_id;
  end if;
  return v_result;
end $$;

-- As before, and the reading on request beside the slots and the events. It is no slot and no event: it moves the
-- boundary by the same rule, names what is left, and never touches the line of a run or the report of a slot.
create or replace function api.report_coverage(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'report_coverage';
  i         jsonb := p -> 'input';
  v_now     timestamptz := ops.clock_now();
  v_zone    text;
  v_outcome text := i ->> 'outcome';
  v_read    timestamptz := (i ->> 'read_at')::timestamptz;
  v_start   timestamptz := (i -> 'interval' ->> 'start')::timestamptz;
  v_end     timestamptz := (i -> 'interval' ->> 'end')::timestamptz;
  v_range   boolean := i -> 'report' ->> 'mode' = 'range';
  v_from    text := i -> 'report' ->> 'start_position';
  v_date    date := (i -> 'trigger' -> 'slot' ->> 'local_date')::date;
  v_time    time := (i -> 'trigger' -> 'slot' ->> 'local_time')::time;
  v_ref     text := coalesce(i -> 'report' ->> 'message_ref', i -> 'trigger' ->> 'event_ref');
  v_attempt integer := (i -> 'report' ->> 'attempt')::integer;
  v_id      text := i ->> 'read_request_id';
  v_more    boolean := coalesce((i ->> 'more_left')::boolean, false);
  v_moved   boolean := false;
  v_earlier jsonb;
  v_entry   jsonb;
  v_key     text;
  v_count   bigint;
  c source.connection;
  v source.coverage;
  q source.read_request;
begin
  perform access.require_route('mcp:report_coverage');
  if v_id is null and not access.ctx_writer_roles() && '{mail_event,mail_slot}' or v_id is not null and not access.hold_writer('mail_request') then
    perform ops.audit(c_operation, 'request', null, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  end if;
  v_earlier := ops.earlier_receipt(c_operation, p);
  if v_earlier ? 'conflict' then
    perform ops.refuse_write(c_operation, p, 'conflict_key', null);
    return '{"outcome": "conflict_key"}';
  end if;
  if v_earlier is not null then return v_earlier; end if;
  if v_id is not null then
    q := source.hold_request(v_id);
    if q.read_request_id is null then return ops.issue('["read_request_id"]', 'issue.read_request_ended'); end if;
    if i -> 'trigger' ->> 'event_ref' is distinct from v_id then return ops.issue('["trigger"]', 'issue.not_allowed'); end if;
  end if;

  select * into c from source.connection x where x.account_alias = i ->> 'source_alias' and x.state <> 'removed'
    and x.owner_account_id = access.ctx_actor();                -- a function belongs to one account
  if v_id is not null and not exists (select 1 from jsonb_object_keys(q.folders) k where split_part(k, '/', 1) = c.connection_id::text) then
    return ops.issue('["source_alias"]', 'issue.not_allowed');   -- the request did not name it
  elsif v_id is null and c.kind in ('mail', 'calendar') and not access.hold_writer(source.operator_role(c.connection_id)) then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_writer');
    return '{"outcome": "denied"}';
  elsif c.kind not in ('mail', 'calendar') then
    return ops.issue('["source_alias"]', 'issue.not_allowed');   -- Aidar itself reports what it read in a drive
  elsif c.state <> 'active' then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'source_not_active');
    return '{"outcome": "denied"}';
  end if;
  v_key := c.connection_id || '/' || (i ->> 'folder_class');
  if v_id is not null and not q.folders ? v_key then return ops.issue('["folder_class"]', 'issue.not_allowed'); end if;
  select * into v from source.coverage x where x.connection_id = c.connection_id and x.folder_class = i ->> 'folder_class'
    and x.mode <> 'not_connected' for update;
  if not found then
    perform ops.audit(c_operation, 'connection', c.connection_id, 'denied', 'not_found');
    return '{"outcome": "not_found"}';
  end if;

  v_zone := access.ctx_zone();
  -- A boundary in the future would hide the slots that nobody has read yet.
  if v_read > v_now + interval '5 minutes' then return ops.issue('["read_at"]', 'issue.out_of_range'); end if;
  if v_end > v_read or v_end < v_start then return ops.issue('["interval", "end"]', 'issue.out_of_range'); end if;
  if v_time is not null and (v.mode <> 'slot' or v_time <> all (v.slot_times)
      or (v_date + v_time) at time zone v_zone not between v.slots_from and v_now) then
    return ops.issue('["trigger", "slot"]', 'issue.not_allowed');
  end if;
  -- A single message is a message of a source with events. What is left is said of a range that ends at its last message,
  -- where the provider has no position.
  if v_id is not null and not v_range and v.mode <> 'event' then return ops.issue('["report", "mode"]', 'issue.not_allowed'); end if;
  if v_more and (v_id is null or not v_range) then return ops.issue('["more_left"]', 'issue.not_allowed'); end if;
  if v_more and i -> 'report' ->> 'end_position' is not null then return ops.issue('["report", "end_position"]', 'issue.not_allowed'); end if;
  if v_outcome = 'completed' and v_range and v_end is null then return ops.issue('["interval"]', 'issue.missing'); end if;
  if (v_outcome = 'completed' or v_id is not null) and not v_range and i -> 'report' ->> 'message_ref' is null then
    return ops.issue('["report", "message_ref"]', 'issue.missing');
  end if;

  -- A message that was not read is one open line with the number of its last attempt. The report of an earlier attempt that
  -- arrives late neither closes the line nor opens it again. The range of a reading on request stands for no message.
  if v.mode = 'event' and not (v_id is not null and v_range) then
    if v_outcome = 'completed' then
      update ops.exception x set state = 'resolved', closed_at = v_now, closed_reason = 'completed_later', last_attempt = coalesce(v_attempt, x.last_attempt)
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read') and coalesce(v_attempt >= x.last_attempt, true);
    else
      update ops.exception x set last_seen = v_now, last_attempt = greatest(x.last_attempt, v_attempt)
      where x.state = 'open' and x.connection_id = c.connection_id and x.object_kind = v.folder_class and x.source_ref = v_ref
        and x.kind in ('failed_read', 'held_read', 'partial_read');
      if not found and not exists (select 1 from ops.exception x where x.connection_id = c.connection_id and x.object_kind = v.folder_class
          and x.source_ref = v_ref and x.closed_reason = 'completed_later' and x.last_attempt >= v_attempt) then
        insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, next_action, health_subject_id, last_attempt)
          values (access.ctx_tenant(), v_outcome || '_read', v.folder_class, c.connection_id, v_ref, 'read_again', c.health_subject_id, v_attempt);
      end if;
    end if;
  end if;

  -- The boundary moves only when nothing can lie between it and what was read (Data Design 08, rule 6): the first range
  -- starts when the source was connected or earlier, and a later one starts at the stored position. A range of a mail
  -- folder without a position, because the provider no longer accepts the stored one, starts in time at or before the
  -- boundary. Of a calendar such a range says nothing about older entries that changed, so there it moves nothing. A range
  -- that leaves mail behind it gives up the position, so it has to end at the boundary or later.
  if v_outcome = 'completed' and v_range and (case
      when v_from is not null then v_from = v.range_marker
      when v.verified_through is null then v_start <= v.slots_from
      else v.folder_class <> 'calendar' and v_start <= v.verified_through end) and not (v_more and coalesce(v_end < v.verified_through, false)) then
    update source.coverage x set verified_through = greatest(x.verified_through, v_end), range_marker = i -> 'report' ->> 'end_position'
    where x.connection_id = c.connection_id and x.folder_class = v.folder_class;
    v_moved := found;
  end if;
  update source.coverage x set
    last_outcome = case when x.last_outcome_at > v_read then x.last_outcome else v_outcome end,
    last_outcome_at = greatest(x.last_outcome_at, v_read),
    last_event_at = case when v.mode = 'event' and v_id is null then greatest(x.last_event_at, v_read) else x.last_event_at end,
    slot_outcome = case when v_time is null or x.slot_outcome_at > v_read then x.slot_outcome else v_outcome end,
    slot_outcome_at = case when v_time is null then x.slot_outcome_at else greatest(x.slot_outcome_at, v_read) end
  where x.connection_id = c.connection_id and x.folder_class = v.folder_class returning * into v;

  if v_id is not null then
    v_entry := q.folders -> v_key;
    select coalesce(sum(k.value::bigint), 0) into v_count from jsonb_each_text(i -> 'counts') k;
    if v_range then
      -- A class that is read again from the same start replaces its number.
      if v_entry -> 'from' is distinct from jsonb_build_array(v_from, v_start) then v_entry := v_entry || jsonb_build_object('before', v_entry -> 'read'); end if;
      v_entry := v_entry || jsonb_build_object('from', jsonb_build_array(v_from, v_start), 'read', (v_entry ->> 'before')::bigint + v_count,
        'outcome', v_outcome, 'more', v_more, 'complete', case when v_moved then not v_more else v_entry -> 'complete' = 'true' end);
    elsif v_outcome <> 'failed' then
      q.counts := source.mark_read(q.counts, 'again', source.read_mark(v_key, v_ref));
    end if;
    update source.read_request x set counts = q.counts,
      folders = jsonb_set(q.folders, array[v_key], v_entry || jsonb_build_object('through', v.verified_through)) where x.read_request_id = q.read_request_id;

  -- What the run has read so far: the latest report of each folder of a slot, or the sums of the single messages of a day.
  -- A source of one person's health is left out, because the row of the run is shared by all sources.
  elsif c.health_subject_id is null then
    insert into ops.run as r (tenant_id, owner_account_id, client_grant_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone)
      values (access.ctx_tenant(), access.ctx_actor(), access.ctx_principal(), 'personal', case when v_time is null then 'mail_event' else 'mail_slot' end,
              case when v_time is null then 'event' else 'schedule' end, 'operator', coalesce(v_date, (v_read at time zone v_zone)::date), v_time, v_zone)
      on conflict do nothing;
    select coalesce(r.coverage -> v_key, '{}') into v_entry from ops.run r where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time for update;
    if v_time is null then
      select v_entry || jsonb_object_agg(k.key, k.value::bigint + coalesce((v_entry ->> k.key)::bigint, 0))
          || jsonb_build_object('reports', coalesce((v_entry ->> 'reports')::bigint, 0) + 1) into v_entry from jsonb_each_text(i -> 'counts') k;
    else
      v_entry := i -> 'counts' || jsonb_build_object('outcome', v_outcome, 'read_at', v_read);
    end if;
    update ops.run r set coverage = coalesce(r.coverage, '{}') || jsonb_build_object(v_key, v_entry) where r.origin = 'operator' and r.client_grant_id = access.ctx_principal()
      and r.kind = case when v_time is null then 'mail_event' else 'mail_slot' end
      and r.slot_local_date = coalesce(v_date, (v_read at time zone v_zone)::date) and r.slot_local_time is not distinct from v_time;
  end if;

  perform ops.audit(c_operation, 'connection', c.connection_id, 'committed', v_outcome, c.health_subject_id);
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed', jsonb_build_object('source_alias', c.account_alias,
    'folder_class', v.folder_class, 'verified_through', v.verified_through, 'last_outcome', v.last_outcome, 'open_failures', v.open_failures), c.health_subject_id);
end $$;

-- The end of a reading on request. Aidar decides whether it is whole: every connection of the request could be read, each
-- of its classes up to the end, and no message stays open.
create function source.close_request(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  c_operation constant text := 'close_run';
  v_now     timestamptz := ops.clock_now();
  v_whole   boolean;
  v_missing jsonb;
  r source.read_request;
begin
  r := source.hold_request(p -> 'input' ->> 'read_request_id');
  if r.read_request_id is null then return ops.issue('["read_request_id"]', 'issue.read_request_ended'); end if;
  if exists (select 1 from jsonb_each_text(p -> 'input' -> 'evidence') e where e.value::timestamptz > v_now + interval '5 minutes') then
    return ops.issue('["evidence"]', 'issue.out_of_range');
  end if;
  with place as materialized (
    select (split_part(f.key, '/', 1))::uuid as connection_id, split_part(f.key, '/', 2) as folder_class, (f.value ->> 'complete')::boolean as complete
    from jsonb_each(r.folders) f
  ), gap as materialized (
    select g.connection_id, g.folder_class, null as message_ref from place g where not g.complete
    union all
    select g.connection_id, g.folder_class, x.source_ref from place g
    join source.coverage v on v.connection_id = g.connection_id and v.folder_class = g.folder_class and v.mode = 'event'
    join ops.exception x on x.state = 'open' and x.connection_id = g.connection_id and x.object_kind = g.folder_class
      and x.kind in ('failed_read', 'held_read', 'partial_read')
  )
  select not exists (select 1 from gap) and not exists (select 1 from unnest(r.connection_ids) x where not exists (select 1 from place g where g.connection_id = x)),
    -- As in every closing, no source of one person's health is named.
    (select coalesce(jsonb_agg(to_jsonb(m) order by m.source_alias, m.folder_class, m.message_ref nulls first), '[]') from (
      select c.connection_id as binding, c.account_alias as source_alias, g.folder_class, g.message_ref
      from gap g join source.connection c on c.connection_id = g.connection_id and c.health_subject_id is null
      order by 2, 3, 4 nulls first limit 50) m)
  into v_whole, v_missing;
  update source.read_request x set outcome = case when v_whole then 'closed' else 'closed_with_gaps' end, closed_at = v_now where x.read_request_id = r.read_request_id;
  perform ops.audit(c_operation, 'read_request', r.read_request_id, 'committed', 'mail_request');
  return ops.keep_receipt(c_operation, p, gen_random_uuid(), 'committed',
    jsonb_build_object('run_id', r.read_request_id, 'state', case when v_whole then 'closed' else 'closed_with_gaps' end, 'missing', v_missing));
end $$;
grant execute on function source.close_request(jsonb) to aidar_app;

-- The functions that the other threads change too: only the named lines.
do $$
declare
  v_text text;
  r record;
begin
  for r in select * from (values
      ('api.close_run(jsonb)', '  if v_earlier is not null then return v_earlier; end if;
', '  if v_earlier is not null then return v_earlier; end if;
  if v_kind = ''mail_request'' then
    if i ->> ''read_request_id'' is null then return ops.issue(''["read_request_id"]'', ''issue.missing''); end if;
    return source.close_request(p);
  elsif i ->> ''read_request_id'' is not null then
    return ops.issue(''["run", "kind"]'', ''issue.not_allowed'');
  end if;
'),
      ('access.tools()', '(''close_run'', ''aidar.events.write'', true, true)', '(''claim_mail_read'', ''aidar.events.write'', true, true), (''close_run'', ''aidar.events.write'', true, true)'),
      ('api.get_context(jsonb)', 'when ''submit_event'' then v_roles && ''{mail_event,mail_slot}'' when ''report_coverage'' then v_roles && ''{mail_event,mail_slot}''
        when ''close_run'' then v_roles && ''{mail_event,mail_slot,morning_brief}''',
        'when ''submit_event'' then v_roles && ''{mail_event,mail_slot,mail_request}'' when ''report_coverage'' then v_roles && ''{mail_event,mail_slot,mail_request}''
        when ''claim_mail_read'' then ''mail_request'' = any (v_roles) when ''close_run'' then v_roles && ''{mail_event,mail_slot,mail_request,morning_brief}'''),
      ('api.list_sources(jsonb)', 'and c.state <> ''removed'')));', 'and c.state <> ''removed''), ''mail_reader'', access.mail_reader()));'),
      ('api.home(jsonb)', 'begin
  perform access.require_route(''rest:getHome'');
', '  v_buttons jsonb;
begin
  perform access.require_route(''rest:getHome'');
  v_buttons := source.mail_buttons(v_at);
'),
      ('api.home(jsonb)', 'jsonb_build_object(''unfiled_urgent'', v_urgent) end)', 'jsonb_build_object(''unfiled_urgent'', v_urgent) end
      || case when v_buttons is null then ''{}''::jsonb else jsonb_build_object(''mail_buttons'', v_buttons) end)'),
      ('api.home(jsonb)', '''valid_until'', life.valid_until(v_at, v_zone, v_sources))', '''valid_until'', least(life.valid_until(v_at, v_zone, v_sources),
      -- The present request can be replaced from then on, and reads otherwise.
      (select min(source.read_busy_until(q)) from source.read_request q where source.read_busy_until(q) > v_at)))')
      ) as edit (place, was, now) loop
    v_text := pg_get_functiondef(r.place::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '% has another text than expected: %', r.place, r.was; end if;
    execute replace(v_text, r.was, r.now);
  end loop;
end $$;
