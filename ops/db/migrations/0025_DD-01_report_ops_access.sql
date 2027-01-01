-- Migration set 6, second part (step DD-01): the remaining tables of schemas report, ops and access (Data Design sections 02, 05
-- and 14). The views report.expense_summary, report.trip_summary and report.vehicle_dashboard come with the steps that hold
-- their acceptance cases. The policies of the widget come with UX-05.

------------------------------------------------------------------------------------------------------------------------
-- access: a personal export and the closing of an account. Class C: only the api functions of the account itself reach them.
------------------------------------------------------------------------------------------------------------------------

create table access.export_request (
  tenant_id          uuid not null references access.tenant,
  request_id         uuid not null default gen_random_uuid(),
  account_id         uuid not null references access.account,
  areas              text[] not null check (cardinality(areas) > 0 and array_position(areas, null) is null),
  health_subject_ids uuid[] not null default '{}' check (array_position(health_subject_ids, null) is null),
  change_seq         bigint not null check (change_seq >= 0),       -- the change number of the workspace at the request
  requested_at       timestamptz not null default ops.clock_now(),
  ready_until        timestamptz not null check (ready_until > requested_at),
  state              text not null default 'open' check (state in ('open', 'closed', 'failed')),
  primary key (tenant_id, request_id)
);
create index export_request_account on access.export_request (account_id);

create table access.closure_request (
  tenant_id    uuid not null references access.tenant,
  request_id   uuid not null default gen_random_uuid(),
  requested_by uuid not null references access.account,
  requested_at timestamptz not null default ops.clock_now(),
  cancel_until timestamptz not null check (cancel_until > requested_at),
  state        text not null default 'requested' check (state in ('requested', 'cancelled', 'running', 'done')),
  row_xid      xid8 not null,
  primary key (tenant_id, request_id)
);
create unique index closure_request_open on access.closure_request (tenant_id) where state in ('requested', 'running');
create index closure_request_account on access.closure_request (requested_by);

select ops.register_table('access.export_request', 'excluded', p_reason => 'Pending state of one person. It is asked for again after a restore.');
select ops.register_table('access.closure_request', 'exported', p_reason => 'state is progress. The closing itself is the state of the workspace.');

------------------------------------------------------------------------------------------------------------------------
-- ops: rules, settings and their histories
------------------------------------------------------------------------------------------------------------------------

create table ops.rules (                            -- one row per rule. The version before goes to ops.version_history
  tenant_id            uuid not null references access.tenant,
  rule_id              uuid not null default gen_random_uuid(),
  kind                 text not null check (kind in ('rule', 'monitor', 'live_requirement', 'answered_question')),
  rule_text            text not null check (char_length(rule_text) between 1 and 500),
  scope                text check (char_length(scope) between 1 and 500),
  how_run              text check (char_length(how_run) between 1 and 1000),
  output               text check (char_length(output) between 1 and 1000),
  monitor              jsonb check (jsonb_typeof(monitor) = 'object'),                 -- items and limits of a monitor
  status               text not null default 'proposed' check (status in ('proposed', 'active', 'paused')),
  implemented          boolean not null default true,                                  -- false: Aidar has no function for it yet
  claim_evidence_class text check (claim_evidence_class in ('reported_by_author', 'verified_in_conversation', 'verified_by_run', 'not_verified')),
  account_id           uuid references access.account,                                 -- who wrote it. Null: an inherited row
  dated_on             date,
  activated_by         uuid references access.account,
  activated_at         timestamptz,
  retired_on           date,
  legacy_instance      text check (char_length(legacy_instance) between 1 and 200),
  legacy_id            text check (char_length(legacy_id) between 1 and 200),
  row_version          integer not null default 1 check (row_version >= 1),
  recorded_at          timestamptz not null default ops.clock_now(),
  row_xid              xid8 not null,
  primary key (tenant_id, rule_id),
  check ((kind = 'monitor') = (monitor is not null)),
  check (status <> 'active' or (implemented and activated_by is not null and activated_at is not null)),
  check (retired_on is null or status = 'paused'),
  check ((legacy_instance is null) = (legacy_id is null))
);
create index rules_account on ops.rules (account_id) where account_id is not null;
create index rules_activated_by on ops.rules (activated_by) where activated_by is not null;
create index rules_active on ops.rules (tenant_id, activated_at) where status = 'active';
select ops.open_root('ops.rules', 'ops', ops.record_columns('ops.rules', '{kind,account_id,dated_on,legacy_instance,legacy_id}'));
create unique index rules_legacy on ops.rules (tenant_id, legacy_instance, legacy_id, ops.marker_key(health_subject_id, health_also))
  where legacy_id is not null;

create table ops.local_rules (                      -- a rule about the health of one person
  tenant_id       uuid not null,
  local_rule_id   uuid not null default gen_random_uuid(),
  subject_id      uuid not null,
  rule_text       text not null check (char_length(rule_text) between 1 and 500),
  scope           text check (char_length(scope) between 1 and 500),
  status          text not null default 'proposed' check (status in ('proposed', 'active', 'paused')),
  implemented     boolean not null default true,
  account_id      uuid references access.account,
  added_at        timestamptz not null default ops.clock_now(),
  activated_by    uuid references access.account,
  activated_at    timestamptz,
  retired_on      date,
  source_ref      text check (char_length(source_ref) between 1 and 500),
  notes           text check (char_length(notes) between 1 and 2000),
  legacy_instance text check (char_length(legacy_instance) between 1 and 200),
  legacy_id       text check (char_length(legacy_id) between 1 and 200),
  row_version     integer not null default 1 check (row_version >= 1),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, local_rule_id),
  unique (tenant_id, subject_id, legacy_instance, legacy_id),
  foreign key (tenant_id, subject_id) references access.subject,
  check (status <> 'active' or (implemented and activated_by is not null and activated_at is not null)),
  check (retired_on is null or status = 'paused'),
  check ((legacy_instance is null) = (legacy_id is null))
);
create index local_rules_account on ops.local_rules (account_id) where account_id is not null;
create index local_rules_activated_by on ops.local_rules (activated_by) where activated_by is not null;

-- One value for each key, and within it for each account, device class and scope that the row names. The counter of the health
-- source numbers is a row with the marker of the person and the instance in scope_ref.
create table ops.config (
  tenant_id    uuid not null references access.tenant,
  config_id    uuid not null default gen_random_uuid(),
  account_id   uuid references access.account,      -- null: the whole workspace
  device_class text check (device_class in ('phone', 'tablet', 'desktop')),
  key          text not null check (key ~ '^[a-z_]{1,64}(\.[a-z_]{1,64}){0,3}$'),
  scope_ref    text check (char_length(scope_ref) between 1 and 200),                  -- the instance, kind or client that it is for
  value        jsonb not null,
  notes        text check (char_length(notes) between 1 and 2000),
  row_version  integer not null default 1 check (row_version >= 1),
  updated_at   timestamptz not null default ops.clock_now(),
  recorded_at  timestamptz not null default ops.clock_now(),
  row_xid      xid8 not null,
  primary key (tenant_id, config_id),
  check (device_class is null or account_id is not null),
  check (key !~ '\.enabled$' or jsonb_typeof(value) = 'boolean'),                      -- a switch
  check (key <> 'entry.becomes_record' or (scope_ref is not null and value = '"confirm"'))
);
create index config_account on ops.config (account_id) where account_id is not null;
select ops.add_marker('ops.config');
create unique index config_key on ops.config
  (tenant_id, key, account_id, device_class, scope_ref, ops.marker_key(health_subject_id, health_also)) nulls not distinct;
select ops.register_table('ops.config', 'exported', p_restricting => '{value,health_subject_id,health_also}', p_journaled => true);
select ops.add_root_policies('ops.config', 'ops', true, true);
select ops.grant_app('ops.config', '{value,notes,row_version,updated_at}');
create policy own_setting on ops.config as restrictive for all to aidar_app
  using (account_id is null or account_id = (select access.ctx_actor()))
  with check (account_id is null or account_id = (select access.ctx_actor()));
create trigger journal after insert on ops.config for each row when (new.key like '%.enabled' and new.value = 'false')
  execute function ops.journal_revocation('config', 'config_id', 'off');
create trigger journal_off after update on ops.config for each row
  when (new.key like '%.enabled' and new.value = 'false' and old.value <> 'false')
  execute function ops.journal_revocation('config', 'config_id', 'off');

create table ops.version_history (                  -- the version of a rule or setting before a change, or an installed release
  tenant_id       uuid not null references access.tenant,
  version_id      uuid not null default gen_random_uuid(),
  record_kind     text not null check (record_kind in ('rule', 'local_rule', 'config', 'release')),
  record_id       uuid,
  version_no      integer check (version_no >= 1),
  version_label   text check (char_length(version_label) between 1 and 200),
  fields          jsonb not null default '{}' check (jsonb_typeof(fields) = 'object'),
  installed_at    timestamptz,
  run_ref         text check (char_length(run_ref) between 1 and 200),
  platform        text check (char_length(platform) between 1 and 200),
  notes           text check (char_length(notes) between 1 and 4000),
  legacy_instance text check (char_length(legacy_instance) between 1 and 200),
  actor           uuid,                             -- null: an inherited row
  actor_kind      text check (actor_kind in ('user', 'client', 'job')),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, version_id),
  check ((record_kind = 'release') = (record_id is null)),
  check ((record_id is null) = (version_no is null)),
  check (record_kind <> 'release' or version_label is not null),
  check ((actor is null) = (actor_kind is null))
);
select ops.open_root('ops.version_history', 'ops');
select ops.add_own_actor('ops.version_history');
create unique index version_history_record on ops.version_history
  (tenant_id, record_kind, record_id, version_no, ops.marker_key(health_subject_id, health_also)) where record_id is not null;
create unique index version_history_release on ops.version_history
  (tenant_id, legacy_instance, version_label, ops.marker_key(health_subject_id, health_also)) nulls not distinct where record_kind = 'release';

create table ops.permission_history (               -- what was allowed or withdrawn at that time. It gives no right today
  tenant_id       uuid not null references access.tenant,
  permission_id   uuid not null default gen_random_uuid(),
  release_label   text check (char_length(release_label) between 1 and 200),
  scope           text not null check (char_length(scope) between 1 and 1000),
  decision        text not null check (char_length(decision) between 1 and 1000),
  decided_on      date,
  notes           text check (char_length(notes) between 1 and 4000),
  legacy_instance text check (char_length(legacy_instance) between 1 and 200),
  legacy_id       text check (char_length(legacy_id) between 1 and 200),
  actor           uuid,                             -- null: an inherited row
  actor_kind      text check (actor_kind in ('user', 'client', 'job')),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, permission_id),
  check ((legacy_instance is null) = (legacy_id is null)),
  check ((actor is null) = (actor_kind is null))
);
select ops.open_root('ops.permission_history', 'ops', p_reason => 'a line of the past takes no right away');
select ops.add_own_actor('ops.permission_history');
create unique index permission_history_legacy on ops.permission_history
  (tenant_id, legacy_instance, legacy_id, ops.marker_key(health_subject_id, health_also)) where legacy_id is not null;

-- No client and no job writes a rule. What starts in a conversation is a proposal, and the function that approves it runs for
-- the signed-in person.
do $$
declare
  t text;
begin
  foreach t in array array['rules', 'local_rules'] loop
    execute format('create policy person_writes on ops.%I as restrictive for insert to aidar_app with check ((select access.ctx_kind()) = ''user'')', t);
    execute format('create policy person_changes on ops.%I as restrictive for update to aidar_app using ((select access.ctx_kind()) = ''user'')', t);
  end loop;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- ops: the inherited fields of a run, and the health run detail, source ledger and issues (class H)
------------------------------------------------------------------------------------------------------------------------

alter table ops.run
  add column scope           text check (char_length(scope) between 1 and 1000),
  add column counts          jsonb check (jsonb_typeof(counts) = 'object'),            -- a missing count is absent, never zero
  add column next_review_on  date,
  add column next_step       text check (char_length(next_step) between 1 and 2000),
  add column legacy_instance text check (char_length(legacy_instance) between 1 and 200),
  add column legacy_id       text check (char_length(legacy_id) between 1 and 200),
  add column legacy_fields   jsonb check (jsonb_typeof(legacy_fields) = 'object'),     -- a value that did not parse, as text
  add constraint run_legacy check ((legacy_instance is null) = (legacy_id is null));
select ops.open_columns('ops.run', '{scope,counts,next_review_on,next_step,legacy_instance,legacy_id,legacy_fields}');
grant select (scope, counts, next_review_on, next_step, legacy_instance, legacy_id, legacy_fields),
  update (counts, next_review_on, next_step) on ops.run to aidar_app;
create unique index run_legacy_key on ops.run (tenant_id, legacy_instance, legacy_id, ops.marker_key(health_subject_id, null))
  where legacy_id is not null;

create table ops.run_log (                          -- the part of a run that is about one person
  tenant_id          uuid not null,
  run_id             uuid not null,
  subject_id         uuid not null,
  platform           text check (char_length(platform) between 1 and 200),
  rule_version       text check (char_length(rule_version) between 1 and 200),
  request            text check (char_length(request) between 1 and 2000),
  files_seen         integer check (files_seen >= 0),
  done               integer check (done >= 0),
  duplicate          integer check (duplicate >= 0),
  hold               integer check (hold >= 0),
  partial            integer check (partial >= 0),
  error              integer check (error >= 0),
  not_opened         integer check (not_opened >= 0),
  folders_unreadable integer check (folders_unreadable >= 0),
  views_updated      text check (char_length(views_updated) between 1 and 2000),
  summary            text check (char_length(summary) between 1 and 4000),
  next_step          text check (char_length(next_step) between 1 and 2000),
  legacy_fields      jsonb check (jsonb_typeof(legacy_fields) = 'object'),
  recorded_at        timestamptz not null default ops.clock_now(),
  row_xid            xid8 not null,
  primary key (tenant_id, run_id, subject_id),
  foreign key (tenant_id, run_id) references ops.run,
  foreign key (tenant_id, subject_id) references access.subject
);
create index run_log_subject on ops.run_log (tenant_id, subject_id);

create table ops.source_ledger (                    -- one row per health source. The number is given inside the database only
  tenant_id              uuid not null,
  source_ledger_id       uuid not null default gen_random_uuid(),
  subject_id             uuid not null,
  legacy_instance        text not null default 'aidar' check (char_length(legacy_instance) between 1 and 200),
  source_number          bigint not null check (source_number >= 1),
  source_label           text not null check (char_length(source_label) between 1 and 64),    -- the number as people read it
  status                 text not null default 'in_progress' check (status in
                           ('done', 'duplicate', 'other_person', 'on_hold', 'partial', 'failed', 'skipped', 'in_progress')),
  statement_day          date,                                                                 -- the statements of one day
  drive_file_ref         text check (char_length(drive_file_ref) between 1 and 200),
  original_name          text check (char_length(original_name) between 1 and 500),
  original_folder        text check (char_length(original_folder) between 1 and 500),
  mime_type              text check (char_length(mime_type) between 1 and 200),
  file_size              bigint check (file_size >= 0),
  drive_modified_at      timestamptz,
  first_seen_at          timestamptz not null default ops.clock_now(),
  source_type            text check (char_length(source_type) between 1 and 200),
  source_code            text check (char_length(source_code) between 1 and 64),
  source_date            text check (source_date ~ '^[0-9]{4}(-[0-9]{2}(-[0-9]{2})?)?$'),
  institution            text check (char_length(institution) between 1 and 500),
  content_fingerprint    text check (char_length(content_fingerprint) between 1 and 200),
  duplicate_of           uuid check (duplicate_of <> source_ledger_id),
  doc_group              text check (char_length(doc_group) between 1 and 200),
  pages_total            integer check (pages_total >= 0),
  pages_done             integer check (pages_done >= 0),
  tables_written         text check (char_length(tables_written) between 1 and 2000),
  archive_file_ref       text check (char_length(archive_file_ref) between 1 and 200),
  archive_name           text check (char_length(archive_name) between 1 and 500),
  archive_folder         text check (char_length(archive_folder) between 1 and 500),
  archive_method         text check (char_length(archive_method) between 1 and 200),
  inbox_cleanup          text check (char_length(inbox_cleanup) between 1 and 200),
  hold_reason            text check (char_length(hold_reason) between 1 and 1000),
  run_id                 uuid,
  processed_at           timestamptz,
  notes                  text check (char_length(notes) between 1 and 4000),
  revision               text check (char_length(revision) between 1 and 200),
  language               text check (char_length(language) between 2 and 35),
  file_class             text check (char_length(file_class) between 1 and 200),
  revision_key           text check (char_length(revision_key) between 1 and 200),
  scope_locator          text check (char_length(scope_locator) between 1 and 500),
  source_channel         text check (char_length(source_channel) between 1 and 200),
  channel_item_ref       text check (char_length(channel_item_ref) between 1 and 200),
  channel_attachment_ref text check (char_length(channel_attachment_ref) between 1 and 200),
  channel_thread_ref     text check (char_length(channel_thread_ref) between 1 and 200),
  prior_archive_ref      text check (char_length(prior_archive_ref) between 1 and 200),
  attribution_basis      text check (char_length(attribution_basis) between 1 and 1000),
  legacy_fields          jsonb check (jsonb_typeof(legacy_fields) = 'object'),
  row_version            integer not null default 1 check (row_version >= 1),
  recorded_at            timestamptz not null default ops.clock_now(),
  row_xid                xid8 not null,
  primary key (tenant_id, source_ledger_id),
  unique (tenant_id, subject_id, source_ledger_id),
  unique (tenant_id, subject_id, legacy_instance, source_number),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, subject_id, duplicate_of) references ops.source_ledger (tenant_id, subject_id, source_ledger_id),
  foreign key (tenant_id, run_id) references ops.run
);
create unique index source_ledger_statement_day on ops.source_ledger (tenant_id, subject_id, statement_day) where statement_day is not null;
create index source_ledger_duplicate on ops.source_ledger (tenant_id, subject_id, duplicate_of) where duplicate_of is not null;
create index source_ledger_run on ops.source_ledger (tenant_id, run_id) where run_id is not null;
create index source_ledger_file on ops.source_ledger (tenant_id, drive_file_ref) where drive_file_ref is not null;

create table ops.issues (                           -- a question, conflict or task that the intake of health sources raised
  tenant_id        uuid not null,
  issue_id         uuid not null default gen_random_uuid(),
  subject_id       uuid not null,
  legacy_instance  text not null default 'aidar' check (char_length(legacy_instance) between 1 and 200),
  legacy_id        text check (char_length(legacy_id) between 1 and 200),
  kind             text not null check (kind in ('question', 'conflict', 'manual_action', 'data_quality')),
  opened_at        timestamptz not null default ops.clock_now(),
  target           text check (char_length(target) between 1 and 500),
  target_table     text check (char_length(target_table) between 1 and 200),
  target_ref       text check (char_length(target_ref) between 1 and 200),
  description      text not null check (char_length(description) between 1 and 4000),
  offered          jsonb check (jsonb_typeof(offered) = 'array'),                             -- the answers to choose from
  status           text not null default 'open' check (status in ('open', 'answered', 'resolved', 'will_not_fix', 'closed_unfixed')),
  answer           text check (char_length(answer) between 1 and 2000),
  answered_by      uuid references access.account,
  answered_at      timestamptz,
  resolution       text check (char_length(resolution) between 1 and 2000),
  resolved_at      timestamptz,
  run_id           uuid,
  source_ledger_id uuid,
  evidence_ref     text check (char_length(evidence_ref) between 1 and 200),
  row_version      integer not null default 1 check (row_version >= 1),
  recorded_at      timestamptz not null default ops.clock_now(),
  row_xid          xid8 not null,
  primary key (tenant_id, issue_id),
  unique (tenant_id, subject_id, legacy_instance, legacy_id),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, run_id) references ops.run,
  foreign key (tenant_id, subject_id, source_ledger_id) references ops.source_ledger (tenant_id, subject_id, source_ledger_id),
  check (status <> 'answered' or (answer is not null and answered_by is not null and answered_at is not null)),
  check (status <> 'closed_unfixed' or resolution is not null)
);
create index issues_answered_by on ops.issues (answered_by) where answered_by is not null;
create index issues_run on ops.issues (tenant_id, run_id) where run_id is not null;
create index issues_source on ops.issues (tenant_id, subject_id, source_ledger_id) where source_ledger_id is not null;
create index issues_open on ops.issues (tenant_id, subject_id, opened_at) where status = 'open';

do $$
declare
  v_table regclass;
begin
  foreach v_table in array '{ops.local_rules,ops.run_log,ops.source_ledger,ops.issues}'::regclass[] loop
    perform ops.register_table(v_table, 'exported', p_reason => 'its status describes the work and takes no right away');
    perform ops.add_health_policies(v_table, true, true);
  end loop;
end $$;
select ops.grant_app('ops.local_rules', '{rule_text,scope,status,implemented,activated_by,activated_at,retired_on,source_ref,notes,row_version}');
select ops.grant_app('ops.run_log', '{rule_version,files_seen,done,duplicate,hold,partial,error,not_opened,folders_unreadable,views_updated,summary,next_step}');
select ops.grant_app('ops.source_ledger', '{status,original_name,original_folder,mime_type,file_size,drive_modified_at,source_type,source_code,source_date,institution,content_fingerprint,duplicate_of,doc_group,pages_total,pages_done,tables_written,archive_file_ref,archive_name,archive_folder,archive_method,inbox_cleanup,hold_reason,run_id,processed_at,notes,revision,language,file_class,revision_key,scope_locator,prior_archive_ref,attribution_basis,row_version}');
select ops.grant_app('ops.issues', '{status,answer,answered_by,answered_at,resolution,resolved_at,row_version}');

-- The evidence of a health source names its ledger row. Both tables can hold rows of every workspace, and their owner sees none
-- under forced row security. It is lifted here only.
alter table source.evidence no force row level security;
alter table ops.source_ledger no force row level security;
alter table source.evidence add column source_ledger_id uuid,
  add foreign key (tenant_id, source_ledger_id) references ops.source_ledger;
alter table source.evidence force row level security;
alter table ops.source_ledger force row level security;
create index evidence_source_ledger on source.evidence (tenant_id, source_ledger_id) where source_ledger_id is not null;
select ops.open_columns('source.evidence', '{source_ledger_id}');
grant select (source_ledger_id) on source.evidence to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- ops: usage and capabilities. No tenant data, and no right for the runtime role: DD-07 and the capability page add theirs
------------------------------------------------------------------------------------------------------------------------

create table ops.usage_bucket (
  bucket_start timestamptz not null,
  route_class  text not null check (route_class ~ '^[a-z_]{1,64}$'),
  requests     bigint not null default 0 check (requests >= 0),
  round_trips  bigint not null default 0 check (round_trips >= 0),
  bytes_out    bigint not null default 0 check (bytes_out >= 0),
  cold_starts  bigint not null default 0 check (cold_starts >= 0),
  primary key (bucket_start, route_class)
);

create table ops.capability (                       -- mirrors the Capability and Cost Matrix
  capability_key text not null check (capability_key ~ '^[a-z_]{1,64}(\.[a-z_]{1,64}){0,3}$'),
  audience       text not null check (audience in ('owner', 'public')),
  status         text not null check (status ~ '^[a-z_]{1,64}$'),
  evidence_class text not null check (evidence_class ~ '^[a-z_]{1,64}$'),
  checked_at     timestamptz not null,
  source_ref     text check (char_length(source_ref) between 1 and 500),
  row_xid        xid8 not null,
  primary key (capability_key, audience)
);
select ops.register_table('ops.usage_bucket', 'rebuilt', p_reason => 'counts of requests. They start again after a restore.');
select ops.register_table('ops.capability', 'exported', p_reason => 'status is what was found, and a release sets it again');

------------------------------------------------------------------------------------------------------------------------
-- report: the Morning Brief
------------------------------------------------------------------------------------------------------------------------

create table report.brief (                         -- one original for a person and a local date
  tenant_id              uuid not null references access.tenant,
  brief_id               uuid not null default gen_random_uuid(),
  subject_id             uuid,                      -- null: the owner of the workspace
  local_date             date not null,
  zone                   text not null check (char_length(zone) between 1 and 64),
  edition                integer not null default 1 check (edition >= 1),
  canonical              boolean not null default true,                                -- false: another edition of the same date
  attempt_no             integer not null default 1 check (attempt_no >= 1),
  revision_no            integer not null default 1 check (revision_no >= 1),
  cutoff                 timestamptz not null,
  lead                   text check (char_length(lead) between 1 and 2000),
  coverage               jsonb not null default '{}' check (jsonb_typeof(coverage) = 'object'),
  author_client_grant_id uuid,                      -- null: an inherited edition
  source_ref             text check (char_length(source_ref) between 1 and 200),
  run_id                 uuid,
  state                  text not null default 'published' check (state in ('published', 'withdrawn')),
  recorded_at            timestamptz not null default ops.clock_now(),
  row_xid                xid8 not null,
  primary key (tenant_id, brief_id),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, author_client_grant_id) references access.client_grant,
  foreign key (tenant_id, run_id) references ops.run
);
create index brief_subject on report.brief (tenant_id, subject_id) where subject_id is not null;
create index brief_author on report.brief (tenant_id, author_client_grant_id) where author_client_grant_id is not null;
create index brief_run on report.brief (tenant_id, run_id) where run_id is not null;
select ops.open_root('report.brief', 'report', '{state}');
create unique index brief_original on report.brief (tenant_id, subject_id, local_date, ops.marker_key(health_subject_id, health_also))
  nulls not distinct where canonical;
create unique index brief_edition on report.brief (tenant_id, subject_id, local_date, edition, ops.marker_key(health_subject_id, health_also))
  nulls not distinct;

create table report.brief_section (                 -- the text as published. The part about health is a row with its own marker
  tenant_id       uuid not null,
  section_id      uuid not null default gen_random_uuid(),
  brief_id        uuid not null,
  section_code    text not null check (section_code ~ '^MB-(0[1-9]|1[0-2])$'),
  ordinal         integer not null default 1 check (ordinal >= 1),
  body            text not null check (char_length(body) between 1 and 20000),
  items           jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),   -- each line with its mark
  source_manifest jsonb not null default '[]' check (jsonb_typeof(source_manifest) = 'array'),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, section_id),
  foreign key (tenant_id, brief_id) references report.brief
);
create index brief_section_brief on report.brief_section (tenant_id, brief_id);
select ops.open_root('report.brief_section', 'report');
create unique index brief_section_place on report.brief_section
  (tenant_id, brief_id, section_code, ordinal, ops.marker_key(health_subject_id, health_also));
create policy with_brief on report.brief_section as restrictive for all to aidar_app
  using (exists (select 1 from report.brief b where b.tenant_id = brief_section.tenant_id and b.brief_id = brief_section.brief_id));

create table report.delivery (                      -- what is known of the way of a brief to its reader, one row per observation
  tenant_id   uuid not null,
  delivery_id uuid not null default gen_random_uuid(),
  brief_id    uuid not null,
  stage       text not null check (stage in ('requested', 'accepted', 'delivered', 'archived', 'verified')),
  evidence_id uuid,
  evidence_ref text check (char_length(evidence_ref) between 1 and 200),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default ops.clock_now(),
  row_xid     xid8 not null,
  primary key (tenant_id, delivery_id),
  foreign key (tenant_id, brief_id) references report.brief,
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index delivery_brief on report.delivery (tenant_id, brief_id);
create index delivery_evidence on report.delivery (tenant_id, evidence_id) where evidence_id is not null;
create unique index delivery_closing on report.delivery (tenant_id, brief_id) where stage = 'verified';
select ops.open_child('report.delivery', '{report.brief}', 'report');

create table report.monitor_result (                -- one dated observation of a monitor. The rule and its limits as used then
  tenant_id           uuid not null references access.tenant,
  monitor_result_id   uuid not null default gen_random_uuid(),
  rule_id             uuid not null,
  rule_version        integer not null check (rule_version >= 1),
  brief_id            uuid,
  observed_at         timestamptz not null,
  source_address      text check (char_length(source_address) between 1 and 2000),
  published           text check (char_length(published) between 1 and 1000),          -- the value or status as published
  published_level     text check (char_length(published_level) between 1 and 200),     -- only when the source published one
  raw_count           integer check (raw_count >= 0),
  empty_marker        boolean not null default false,                                  -- the source said that there is nothing
  coverage            text not null check (coverage ~ '^[a-z_]{1,64}$'),
  evidence_only       boolean not null default false,
  lead_only           boolean not null default false,
  items               jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  limits              jsonb not null default '[]' check (jsonb_typeof(limits) = 'array'),
  reference_figure    jsonb check (jsonb_typeof(reference_figure) = 'object'),
  published_valuation jsonb check (jsonb_typeof(published_valuation) = 'object'),
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, monitor_result_id),
  foreign key (tenant_id, rule_id) references ops.rules,
  foreign key (tenant_id, brief_id) references report.brief,
  check (not empty_marker or coalesce(raw_count, 0) = 0)
);
create index monitor_result_rule on report.monitor_result (tenant_id, rule_id, observed_at);
create index monitor_result_brief on report.monitor_result (tenant_id, brief_id) where brief_id is not null;
select ops.open_root('report.monitor_result', 'report');
create unique index monitor_result_edition on report.monitor_result
  (tenant_id, brief_id, rule_id, ops.marker_key(health_subject_id, health_also)) where brief_id is not null;

------------------------------------------------------------------------------------------------------------------------
-- report: projections, summaries and what a person keeps
------------------------------------------------------------------------------------------------------------------------

-- The marker of a projection names every person whose records it was built from, so a count goes with the right to read them.
create table report.projection (
  tenant_id     uuid not null references access.tenant,
  projection_id uuid not null default gen_random_uuid(),
  kind          text not null check (kind ~ '^[a-z_]{1,64}$'),
  scope_key     text not null check (char_length(scope_key) between 1 and 200),
  snapshot_id   uuid not null,
  generation    bigint not null check (generation >= 1),
  content       jsonb not null,
  built_from    bigint not null check (built_from >= 0),                               -- the change number of the workspace
  built_at      timestamptz not null default ops.clock_now(),
  primary key (tenant_id, projection_id)
);
select ops.open_root('report.projection', 'report', p_treatment => 'rebuilt', p_reason => 'a projection of records that are exported');
create unique index projection_key on report.projection
  (tenant_id, kind, scope_key, generation, ops.marker_key(health_subject_id, health_also));

create table report.projection_history (
  tenant_id             uuid not null references access.tenant,
  projection_history_id uuid not null default gen_random_uuid(),
  kind                  text not null check (kind ~ '^[a-z_]{1,64}$'),
  scope_key             text not null check (char_length(scope_key) between 1 and 200),
  generation            bigint not null check (generation >= 1),
  built_at              timestamptz not null,
  counts                jsonb not null default '{}' check (jsonb_typeof(counts) = 'object'),
  coverage_complete     boolean not null,
  validation_result     text not null check (validation_result ~ '^[a-z_]{1,64}$'),
  recorded_at           timestamptz not null default ops.clock_now(),
  row_xid               xid8 not null,
  primary key (tenant_id, projection_history_id)
);
create index projection_history_day on report.projection_history (tenant_id, kind, scope_key, built_at);
select ops.open_root('report.projection_history', 'report');

create table report.period_summary (                -- never changes a daily original, and is no evidence for a fact
  tenant_id         uuid not null references access.tenant,
  period_summary_id uuid not null default gen_random_uuid(),
  subject_id        uuid,                           -- null: the owner of the workspace
  period_kind       text not null check (period_kind in ('week', 'month', 'year', 'march_review')),
  period_start      date not null,
  edition           integer not null default 1 check (edition >= 1),
  sections          jsonb not null check (jsonb_typeof(sections) = 'array'),
  cited             jsonb not null default '[]' check (jsonb_typeof(cited) = 'array'), -- the daily originals
  recorded_at       timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, period_summary_id),
  foreign key (tenant_id, subject_id) references access.subject
);
create index period_summary_subject on report.period_summary (tenant_id, subject_id) where subject_id is not null;
select ops.open_root('report.period_summary', 'report');
create unique index period_summary_key on report.period_summary
  (tenant_id, subject_id, period_kind, period_start, edition, ops.marker_key(health_subject_id, health_also)) nulls not distinct;

create table report.kept_edition (                  -- as it was on the day. Aidar chose the records of a service report
  tenant_id           uuid not null references access.tenant,
  kept_edition_id     uuid not null default gen_random_uuid(),
  kind                text not null check (kind in ('service_report', 'analysis')),
  title               text not null check (char_length(title) between 1 and 200),
  service_code        text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  vehicle_id          uuid,
  case_id             uuid,
  period_start        date,
  period_end          date check (period_end >= period_start),
  language            text not null check (char_length(language) between 2 and 35),
  as_of               timestamptz not null,
  previous_edition_id uuid check (previous_edition_id <> kept_edition_id),
  records             jsonb not null default '[]' check (jsonb_typeof(records) = 'array'),   -- kind, ID and version
  figures             jsonb not null default '[]' check (jsonb_typeof(figures) = 'array'),
  coverage            jsonb not null default '{}' check (jsonb_typeof(coverage) = 'object'),
  gaps                jsonb not null default '[]' check (jsonb_typeof(gaps) = 'array'),
  pieces              jsonb not null default '[]' check (jsonb_typeof(pieces) = 'array'),    -- the text of an assistant
  account_id          uuid not null references access.account,                               -- who kept it
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, kept_edition_id),
  foreign key (tenant_id, vehicle_id) references life.vehicle,
  foreign key (tenant_id, case_id) references knowledge."case",
  foreign key (tenant_id, previous_edition_id) references report.kept_edition,
  check (num_nonnulls(service_code, vehicle_id, case_id) <= 1),
  check (kind <> 'service_report' or num_nonnulls(service_code, vehicle_id, case_id) = 1),
  check (case when jsonb_typeof(pieces) = 'array' then jsonb_array_length(pieces) between case kind when 'analysis' then 1 else 0 end and 40 end),
  -- No piece has more than 500 characters. A pattern repeats at most 255 times, hence the two halves.
  check (not jsonb_path_exists(pieces, '$[*].text ? (@ like_regex "^.{250}.{250}." flag "s")'))
);
create index kept_edition_vehicle on report.kept_edition (tenant_id, vehicle_id) where vehicle_id is not null;
create index kept_edition_case on report.kept_edition (tenant_id, case_id) where case_id is not null;
create index kept_edition_previous on report.kept_edition (tenant_id, previous_edition_id) where previous_edition_id is not null;
create index kept_edition_account on report.kept_edition (account_id);
select ops.open_root('report.kept_edition', 'report');

create table report.notes_export (                  -- the register of generated notes. It holds no text of a note
  tenant_id       uuid not null references access.tenant,
  notes_export_id uuid not null default gen_random_uuid(),
  note_kind       text not null check (note_kind in ('daily', 'case', 'person', 'organization', 'vehicle', 'membership', 'trip', 'index')),
  note_key        text not null check (char_length(note_key) between 1 and 200),
  generation      bigint not null check (generation >= 1),
  digest          bytea not null check (octet_length(digest) = 32),
  match_status    text not null check (match_status ~ '^[a-z_]{1,64}$'),               -- against the records that it was made from
  built_at        timestamptz not null default ops.clock_now(),
  primary key (tenant_id, notes_export_id)
);
select ops.open_root('report.notes_export', 'report', p_treatment => 'rebuilt', p_reason => 'made again from records that are exported');
create unique index notes_export_key on report.notes_export
  (tenant_id, note_kind, note_key, generation, ops.marker_key(health_subject_id, health_also));
