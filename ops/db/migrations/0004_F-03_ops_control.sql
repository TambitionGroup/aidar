-- Migration set 2, part 3: receipts, audit, outbox, jobs, exceptions, runs and the tenant clock (Data Design section 07).

create table ops.receipt (
  tenant_id         uuid not null references access.tenant,
  receipt_id        uuid not null default gen_random_uuid(),
  principal_kind    text not null check (principal_kind in ('user', 'client', 'device', 'job', 'migration')),
  principal_id      uuid not null,
  operation         text not null,
  request_key       text not null check (char_length(request_key) between 1 and 200),
  fingerprint       bytea not null check (octet_length(fingerprint) = 32), -- SHA-256 of the canonical payload
  outcome           text not null check (outcome in ('committed', 'held')),
  result            jsonb not null,                -- IDs, row_version, disposition. Never the payload.
  run_id            uuid,
  health_subject_id uuid,
  committed_at      timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, receipt_id),
  unique (tenant_id, principal_id, operation, request_key)
);

create table ops.audit_event (                     -- identifiers only, no values
  tenant_id         uuid not null references access.tenant,
  audit_id          uuid not null default gen_random_uuid(),
  actor             uuid not null,
  principal_kind    text not null,
  action            text not null,
  object_kind       text not null,
  object_id         uuid,
  outcome           text not null check (outcome in ('committed', 'held', 'denied')),
  reason_code       text,
  health_subject_id uuid,
  occurred_at       timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, audit_id)
);
create index audit_event_time on ops.audit_event (tenant_id, occurred_at);

create table ops.outbox (
  tenant_id          uuid not null references access.tenant,
  outbox_id          uuid not null default gen_random_uuid(),
  kind               text not null,
  object_kind        text not null,
  object_id          uuid not null,
  created_by_receipt uuid,
  state              text not null default 'pending' check (state in ('pending', 'done', 'failed')),
  health_subject_id  uuid,
  created_at         timestamptz not null default ops.clock_now(),
  row_xid            xid8 not null,
  primary key (tenant_id, outbox_id),
  foreign key (tenant_id, created_by_receipt) references ops.receipt
);
create index outbox_pending on ops.outbox (tenant_id, created_at) where state = 'pending';
create index outbox_receipt on ops.outbox (tenant_id, created_by_receipt);

create table ops.job (
  tenant_id         uuid not null references access.tenant,
  job_id            uuid not null default gen_random_uuid(),
  kind              text not null,
  scope             jsonb not null,                -- {"purposes": [...], "subjects": {purpose: [...]}}
  due_at            timestamptz not null,
  state             text not null default 'queued' check (state in ('queued', 'leased', 'done', 'failed', 'blocked')),
  attempt           integer not null default 0,
  lease_verifier    bytea unique,
  lease_generation  bigint not null default 0,
  lease_expires_at  timestamptz,
  grant_epoch       bigint not null,
  error_class       text,
  health_subject_id uuid,
  created_at        timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, job_id),
  check ((state = 'leased') = (lease_verifier is not null and lease_expires_at is not null))
);
create index job_due on ops.job (due_at) where state in ('queued', 'leased');

create table ops.exception (
  tenant_id         uuid not null references access.tenant,
  exception_id      uuid not null default gen_random_uuid(),
  kind              text not null,
  object_kind       text not null,
  object_id         uuid,
  first_seen        timestamptz not null default ops.clock_now(),
  last_seen         timestamptz not null default ops.clock_now(),
  state             text not null default 'open' check (state in ('open', 'resolved')),
  next_action       text,
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, exception_id)
);
create index exception_open on ops.exception (tenant_id, last_seen) where state = 'open';

create table ops.run (
  tenant_id         uuid not null references access.tenant,
  run_id            uuid not null default gen_random_uuid(),
  domain            text not null,
  kind              text not null,
  trigger           text not null,
  origin            text not null,
  slot_local_date   date,
  slot_local_time   time,
  zone              text not null,
  started_at        timestamptz not null default ops.clock_now(),
  ended_at          timestamptz,
  status            text not null default 'running' check (status in ('running', 'complete', 'partial', 'failed')),
  coverage          jsonb,
  rule_version      text,
  summary           text,
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, run_id)
);
create index run_started on ops.run (tenant_id, started_at);

create table ops.tenant_clock (
  tenant_id  uuid primary key references access.tenant,
  change_seq bigint not null default 0,
  changed_at timestamptz not null default ops.clock_now(),
  row_xid    xid8 not null
);

select ops.register_table('ops.receipt', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('ops.audit_event', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('ops.outbox', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state is delivery progress, not a restriction');
select ops.register_table('ops.job', 'exported', p_restricting => '{health_subject_id}',
  p_excluded => '{lease_verifier,lease_generation,lease_expires_at}',
  p_reason => 'state is progress, not a restriction. Leases are never exported.');
select ops.register_table('ops.exception', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state is progress, not a restriction');
select ops.register_table('ops.run', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'status is progress, not a restriction');
select ops.register_table('ops.tenant_clock', 'exported');

select ops.add_root_policies('ops.receipt', 'ops', true, false);
select ops.add_root_policies('ops.audit_event', 'ops', true, false);
select ops.add_root_policies('ops.outbox', 'ops', true, true);
select ops.add_root_policies('ops.job', 'ops', true, true);
select ops.add_root_policies('ops.exception', 'ops', true, true);
select ops.add_root_policies('ops.run', 'ops', true, true);

-- Nobody writes a receipt or an audit row in the name of another principal.
create policy own_principal on ops.receipt as restrictive for insert to aidar_app
  with check (principal_id = (select access.ctx_principal()) and principal_kind = (select access.ctx_kind()));
create policy own_actor on ops.audit_event as restrictive for insert to aidar_app
  with check (actor = (select access.ctx_actor()) and principal_kind = (select access.ctx_kind()));
-- A job holds no more authority than the request that creates it, at the epoch of that request.
create policy own_scope on ops.job as restrictive for insert to aidar_app
  with check (state = 'queued' and grant_epoch = (select access.ctx_epoch()) and access.ctx_covers(scope));

create policy t_read on ops.tenant_clock for select to aidar_app using (tenant_id = (select access.ctx_tenant()));
create policy t_update on ops.tenant_clock for update to aidar_app
  using (tenant_id = (select access.ctx_tenant())) with check (tenant_id = (select access.ctx_tenant()));

-- Append-only tables grant INSERT and SELECT only. Server-set times are not grantable columns, so a caller cannot
-- choose them. row_xid is overwritten by the stamp trigger in every case.
grant select, insert (tenant_id, receipt_id, principal_kind, principal_id, operation, request_key, fingerprint, outcome,
                      result, run_id, health_subject_id) on ops.receipt to aidar_app;
grant select, insert (tenant_id, audit_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code,
                      health_subject_id) on ops.audit_event to aidar_app;
grant select, insert (tenant_id, outbox_id, kind, object_kind, object_id, created_by_receipt, health_subject_id),
  update (state) on ops.outbox to aidar_app;
grant select (tenant_id, job_id, kind, scope, due_at, state, attempt, lease_generation, grant_epoch, error_class,
              health_subject_id, created_at),
  insert (tenant_id, job_id, kind, scope, due_at, grant_epoch, health_subject_id) on ops.job to aidar_app;
grant select, insert (tenant_id, exception_id, kind, object_kind, object_id, next_action, health_subject_id),
  update (last_seen, state, next_action) on ops.exception to aidar_app;
grant select, insert (tenant_id, run_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone,
                      rule_version, health_subject_id),
  update (ended_at, status, coverage, summary) on ops.run to aidar_app;
grant select, update (change_seq, changed_at) on ops.tenant_clock to aidar_app;

create policy ctx_read on ops.job for select to aidar_ctx using (true);
create policy ctx_update on ops.job for update to aidar_ctx using (true) with check (true);
grant select, update (state, attempt, lease_verifier, lease_generation, lease_expires_at, error_class) on ops.job to aidar_ctx;
create policy ctx_insert on ops.audit_event for insert to aidar_ctx with check (true);
grant insert on ops.audit_event to aidar_ctx;
create policy ctx_insert on ops.tenant_clock for insert to aidar_ctx with check (true);
grant insert on ops.tenant_clock to aidar_ctx;

-- Called once by every write function, in the same transaction as the write. The row lock orders the writes of a tenant.
create function ops.advance_clock() returns bigint
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_seq bigint;
begin
  update ops.tenant_clock c set change_seq = c.change_seq + 1, changed_at = ops.clock_now()
  where c.tenant_id = (select access.ctx_tenant())
  returning c.change_seq into v_seq;
  if v_seq is null then raise exception 'no request context' using errcode = 'AD001'; end if;
  return v_seq;
end $$;
grant execute on function ops.advance_clock() to aidar_app;
