-- Migration set 3, first part: the source, life and report tables that the first working slice needs (Data Design
-- sections 08, 09 and 14). Tables of later steps are not created here. docs/development/Slice-Notes.md lists them.

-- The policies of a class T child table. It has no marker of its own: it is readable when a root row is readable, and
-- writable when that root row is writable. The child names the root by the root's own key column. A table with more than
-- one possible root (a reminder of an item or of an event) lists all of them.
create function ops.add_child_policies(p_table regclass, p_parents regclass[], p_namespace text, p_insert boolean,
  p_update boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_parent regclass;
  v_key    text;
  v_child  text := (select relname from pg_class where oid = p_table);
  v_read   text[] := '{}';
  v_write  text[] := '{}';
  v_rule   text;
begin
  foreach v_parent in array p_parents loop
    select key_columns[2] into strict v_key from ops.export_object
    where table_name = v_parent and cardinality(key_columns) = 2;
    v_rule := format('exists (select 1 from %s p where p.tenant_id = %I.tenant_id and p.%I = %I.%I',
                     v_parent, v_child, v_key, v_child, v_key);
    v_read := v_read || (v_rule || ')');
    v_write := v_write || (v_rule || ' and (p.health_subject_id is null
      or p.health_subject_id = any ((select access.ctx_subjects(''health.write''))::uuid[])))');
  end loop;
  execute format('create policy t_child_read on %s for select to aidar_app
    using (tenant_id = (select access.ctx_tenant()) and (%s))', p_table, array_to_string(v_read, ' or '));
  v_rule := format('tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows(%L)) and (%s)',
                   p_namespace || '.write', array_to_string(v_write, ' or '));
  if p_insert then
    execute format('create policy t_child_insert on %s for insert to aidar_app with check (%s)', p_table, v_rule);
  end if;
  if p_update then
    execute format('create policy t_child_update on %s for update to aidar_app using (%s) with check (%s)',
                   p_table, v_rule, v_rule);
  end if;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- source
------------------------------------------------------------------------------------------------------------------------

create table source.connection (
  tenant_id         uuid not null references access.tenant,
  connection_id     uuid not null default gen_random_uuid(),
  connector_id      uuid,                           -- null while an external operator reads the source for Aidar
  kind              text not null check (kind in ('mail', 'calendar', 'drive', 'tasks', 'meeting_notes', 'wellness')),
  provider          text not null check (provider ~ '^[a-z_]{1,64}$'),
  account_alias     text not null check (char_length(account_alias) between 1 and 200),
  owner_account_id  uuid not null references access.account, -- the account that authorized the source
  state             text not null default 'active'
                    check (state in ('active', 'disconnected', 'expired', 'paused', 'suspended', 'unverified', 'removed')),
  state_since       timestamptz not null default ops.clock_now(),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, connection_id),
  unique (tenant_id, account_alias),
  foreign key (tenant_id, connector_id) references access.connector
);
create index connection_connector on source.connection (tenant_id, connector_id);
create index connection_owner on source.connection (tenant_id, owner_account_id);

create table source.drive_binding (                 -- one selected root of a drive
  tenant_id         uuid not null,
  drive_binding_id  uuid not null default gen_random_uuid(),
  connection_id     uuid not null,
  drive_ref         text not null check (char_length(drive_ref) between 1 and 200),
  root_item_ref     text not null check (char_length(root_item_ref) between 1 and 200),
  label             text not null check (char_length(label) between 1 and 200),
  policy_epoch      bigint not null default 1,
  knowledge_enabled boolean not null default false,
  state             text not null default 'active' check (state in ('active', 'paused', 'suspended', 'unverified', 'removed')),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, drive_binding_id),
  unique (tenant_id, connection_id, drive_ref, root_item_ref),
  foreign key (tenant_id, connection_id) references source.connection
);

create table source.drive_item (                    -- identity of a file. Its name is a label of a revision.
  tenant_id           uuid not null,
  drive_item_id       uuid not null default gen_random_uuid(),
  connection_id       uuid not null,
  drive_binding_id    uuid,
  drive_ref           text not null check (char_length(drive_ref) between 1 and 200),
  native_item_ref     text not null check (char_length(native_item_ref) between 1 and 200),
  kind                text not null check (kind in ('file', 'folder')),
  current_revision_id uuid,
  first_seen_at       timestamptz not null default ops.clock_now(),
  removed_at          timestamptz,
  health_subject_id   uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, drive_item_id),
  unique (tenant_id, connection_id, drive_ref, native_item_ref),
  foreign key (tenant_id, connection_id) references source.connection,
  foreign key (tenant_id, drive_binding_id) references source.drive_binding
);
create index drive_item_binding on source.drive_item (tenant_id, drive_binding_id);

create table source.item_revision (
  tenant_id        uuid not null,
  item_revision_id uuid not null default gen_random_uuid(),
  drive_item_id    uuid not null,
  revision_no      integer not null check (revision_no >= 1),       -- order of observation
  revision_ref     text not null check (char_length(revision_ref) between 1 and 200),
  size_bytes       bigint check (size_bytes >= 0),
  digest           text check (char_length(digest) between 1 and 200),
  modified_at      timestamptz,
  name_label       text not null check (char_length(name_label) between 1 and 200),
  observed_at      timestamptz not null default ops.clock_now(),
  row_xid          xid8 not null,
  primary key (tenant_id, item_revision_id),
  unique (tenant_id, drive_item_id, item_revision_id),
  unique (tenant_id, drive_item_id, revision_ref),
  unique (tenant_id, drive_item_id, revision_no),
  foreign key (tenant_id, drive_item_id) references source.drive_item
);
alter table source.drive_item add constraint drive_item_current_revision
  foreign key (tenant_id, drive_item_id, current_revision_id)
  references source.item_revision (tenant_id, drive_item_id, item_revision_id) deferrable initially deferred;
create index drive_item_current on source.drive_item (tenant_id, drive_item_id, current_revision_id);

create table source.evidence (                      -- references and availability only, never content
  tenant_id         uuid not null references access.tenant,
  evidence_id       uuid not null default gen_random_uuid(),
  kind              text not null check (kind in ('item_revision', 'mail_reference', 'meeting_note_revision',
                                                  'user_statement', 'operator_readback')),
  connection_id     uuid,
  item_revision_id  uuid,
  message_ref       text check (char_length(message_ref) between 1 and 200),
  message_revision  text check (char_length(message_revision) between 1 and 200),
  stated_by         uuid references access.account,
  source_at         timestamptz,                    -- received or modified, as the source says
  observed_at       timestamptz not null default ops.clock_now(),
  availability      text not null default 'available'
                    check (availability in ('available', 'revoked', 'suppressed', 'unverified')),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, evidence_id),
  foreign key (tenant_id, connection_id) references source.connection,
  foreign key (tenant_id, item_revision_id) references source.item_revision,
  check ((kind = 'item_revision') = (item_revision_id is not null)),
  check (kind not in ('item_revision', 'mail_reference') or connection_id is not null),
  check ((kind = 'mail_reference') = (message_ref is not null and message_revision is not null)),
  check ((kind = 'user_statement') = (stated_by is not null))
);
create unique index evidence_item_revision on source.evidence (tenant_id, item_revision_id) where item_revision_id is not null;
create unique index evidence_message on source.evidence (tenant_id, connection_id, message_ref, message_revision)
  where message_ref is not null;
create index evidence_connection on source.evidence (tenant_id, connection_id);
create index evidence_revision_fk on source.evidence (tenant_id, item_revision_id);
create index evidence_stated_by on source.evidence (tenant_id, stated_by) where stated_by is not null;

create table source.locator (
  tenant_id   uuid not null,
  locator_id  uuid not null default gen_random_uuid(),
  evidence_id uuid not null,
  page        integer check (page >= 1),
  position    text check (char_length(position) between 1 and 200),
  label       text check (char_length(label) between 1 and 200),   -- never a text excerpt
  row_xid     xid8 not null,
  primary key (tenant_id, locator_id),
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index locator_evidence on source.locator (tenant_id, evidence_id);

create table source.coverage (                      -- one row for each source and folder class
  tenant_id         uuid not null,
  connection_id     uuid not null,
  folder_class      text not null check (folder_class in ('inbox', 'sent', 'junk', 'drafts', 'archive', 'other', 'calendar',
                                                          'drive_inbox', 'drive_knowledge')),
  mode              text not null check (mode in ('slot', 'event', 'on_request', 'not_connected')),
  slot_times        time[] not null default '{}',   -- local times in the zone of the tenant
  slots_from        timestamptz,
  grace_minutes     integer not null default 60 check (grace_minutes between 0 and 1440),
  verified_through  timestamptz,                    -- null: contiguous coverage was never proven
  last_outcome      text check (last_outcome in ('completed', 'partial', 'held', 'failed')),
  last_outcome_at   timestamptz,
  open_failures     integer not null default 0 check (open_failures >= 0),
  range_marker      text check (char_length(range_marker) between 1 and 200), -- opaque provider position
  last_event_at     timestamptz,
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, connection_id, folder_class),
  foreign key (tenant_id, connection_id) references source.connection,
  check ((mode = 'slot') = (cardinality(slot_times) > 0 and slots_from is not null)),
  check (mode = 'event' or open_failures = 0)
);

------------------------------------------------------------------------------------------------------------------------
-- life
------------------------------------------------------------------------------------------------------------------------

create table life.event (
  tenant_id         uuid not null references access.tenant,
  event_id          uuid not null default gen_random_uuid(),
  subject_id        uuid,                           -- whom it concerns. Null: the owner of the workspace
  domain            text not null check (domain in ('work', 'personal', 'family', 'health')),
  kind              text not null check (kind ~ '^[a-z_]{1,64}$'),
  service_code      text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  issuer            text check (char_length(issuer) between 1 and 200),
  instance_ref      text check (char_length(instance_ref) between 1 and 200),
  term_end          date,
  state             text not null check (state ~ '^[a-z_]{1,64}$'),
  row_version       integer not null default 1 check (row_version >= 1), -- also the number of the current version
  created_at        timestamptz not null default ops.clock_now(),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, event_id),
  foreign key (tenant_id, subject_id) references access.subject,
  check ((domain <> 'health' and service_code is distinct from 'SVC-05') or health_subject_id is not null)
);
-- The business key: issuer, instance and term. An event without an instance (an agenda entry) has none.
create unique index event_business_key on life.event (tenant_id, kind, instance_ref, term_end, issuer)
  nulls not distinct where instance_ref is not null;
create index event_subject on life.event (tenant_id, subject_id);

create table life.event_version (
  tenant_id        uuid not null,
  event_id         uuid not null,
  version_no       integer not null check (version_no >= 1),
  title            text not null check (char_length(title) between 1 and 200),
  state            text not null check (state ~ '^[a-z_]{1,64}$'),
  starts_at        timestamptz,
  ends_at          timestamptz,
  source_zone      text check (char_length(source_zone) between 1 and 64),
  due_on           date,
  next_reminder_on date,
  fields           jsonb not null default '{}' check (jsonb_typeof(fields) = 'object'), -- typed fields of the kind
  change_key       text not null check (change_key ~ '^[a-z_.]{1,100}$'),
  actor            uuid not null,
  actor_kind       text not null check (actor_kind in ('user', 'client', 'job')),
  reason           text check (char_length(reason) between 1 and 500),
  receipt_id       uuid,
  recorded_at      timestamptz not null default ops.clock_now(),
  row_xid          xid8 not null,
  primary key (tenant_id, event_id, version_no),
  foreign key (tenant_id, event_id) references life.event,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check (ends_at is null or ends_at >= starts_at)
);
create index event_version_receipt on life.event_version (tenant_id, receipt_id);
create index event_version_start on life.event_version (tenant_id, starts_at) where starts_at is not null;

-- What each piece of evidence says about the event. The comparison of a term, its quotes and its payment reads it.
create table life.event_evidence (
  tenant_id         uuid not null,
  event_evidence_id uuid not null default gen_random_uuid(),
  event_id          uuid not null,
  evidence_id       uuid not null,
  role              text not null check (role in ('notice', 'term', 'quote', 'payment', 'support')),
  amount            numeric(18, 4),
  currency          text check (currency ~ '^[A-Z]{3}$'),
  document_date     date,
  revision_no       integer check (revision_no >= 1),
  receipt_id        uuid,
  linked_at         timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, event_evidence_id),
  unique (tenant_id, event_id, evidence_id, role),
  foreign key (tenant_id, event_id) references life.event,
  foreign key (tenant_id, evidence_id) references source.evidence,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check ((amount is null) = (currency is null))
);
create index event_evidence_evidence on life.event_evidence (tenant_id, evidence_id);
create index event_evidence_receipt on life.event_evidence (tenant_id, receipt_id);

create table life.obligation (
  tenant_id           uuid not null references access.tenant,
  obligation_id       uuid not null default gen_random_uuid(),
  event_id            uuid,
  domain              text not null check (domain in ('work', 'personal', 'family', 'health')),
  kind                text not null check (kind ~ '^[a-z_]{1,64}$'),
  service_code        text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  title               text not null check (char_length(title) between 1 and 500),
  state               text not null check (state in ('open', 'waiting', 'pending_approval', 'done', 'cancelled')),
  due_at              timestamptz,
  due_on              date,                         -- a date-only fact never receives a time
  waiting_on          text check (char_length(waiting_on) between 1 and 200),
  waiting_since       date,
  next_review_on      date,
  last_check_at       timestamptz,
  closure_evidence_id uuid,
  row_version         integer not null default 1 check (row_version >= 1),
  created_at          timestamptz not null default ops.clock_now(),
  health_subject_id   uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, obligation_id),
  foreign key (tenant_id, event_id) references life.event,
  foreign key (tenant_id, closure_evidence_id) references source.evidence,
  check (due_at is null or due_on is null),
  check (state <> 'waiting' or waiting_on is not null),
  check ((domain <> 'health' and service_code is distinct from 'SVC-05') or health_subject_id is not null)
);
create unique index obligation_open on life.obligation (tenant_id, event_id, kind)
  where event_id is not null and state in ('open', 'waiting', 'pending_approval');
create index obligation_event on life.obligation (tenant_id, event_id);
create index obligation_state on life.obligation (tenant_id, state);
create index obligation_closure on life.obligation (tenant_id, closure_evidence_id) where closure_evidence_id is not null;

create table life.reminder (
  tenant_id     uuid not null,
  reminder_id   uuid not null default gen_random_uuid(),
  obligation_id uuid,
  event_id      uuid,
  remind_at     timestamptz,
  remind_on     date,
  lead_days     integer check (lead_days >= 0),
  state         text not null default 'active' check (state in ('active', 'done', 'cancelled')),
  row_xid       xid8 not null,
  primary key (tenant_id, reminder_id),
  foreign key (tenant_id, obligation_id) references life.obligation,
  foreign key (tenant_id, event_id) references life.event,
  check (num_nonnulls(obligation_id, event_id) = 1),
  check (num_nonnulls(remind_at, remind_on) = 1)
);
create index reminder_obligation on life.reminder (tenant_id, obligation_id);
create index reminder_event on life.reminder (tenant_id, event_id);

create table life.proposal (                        -- an identity. What is decided is one of its revisions.
  tenant_id           uuid not null references access.tenant,
  proposal_id         uuid not null default gen_random_uuid(),
  kind                text not null check (kind ~ '^[a-z_]{1,64}$'),
  service_code        text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  current_revision_no integer not null default 1 check (current_revision_no >= 1),
  state               text not null default 'proposed'
                      check (state in ('proposed', 'approved', 'rejected', 'declined', 'dropped', 'withdrawn', 'closed')),
  changes_provider    boolean not null,             -- an approval would write to an external provider
  first_proposed_at   timestamptz not null default ops.clock_now(),
  expires_at          timestamptz,                  -- null after the first approval
  event_id            uuid,
  row_version         integer not null default 1 check (row_version >= 1),
  health_subject_id   uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, proposal_id),
  foreign key (tenant_id, event_id) references life.event,
  check (service_code is distinct from 'SVC-05' or health_subject_id is not null)
);
create index proposal_event on life.proposal (tenant_id, event_id);
create index proposal_state on life.proposal (tenant_id, state);

create table life.proposal_revision (
  tenant_id                 uuid not null,
  proposal_id               uuid not null,
  revision_no               integer not null check (revision_no >= 1),
  title                     text not null check (char_length(title) between 1 and 500),
  content                   jsonb not null check (jsonb_typeof(content) = 'object'),
  expected_provider_version text check (char_length(expected_provider_version) between 1 and 200),
  evidence_id               uuid,
  digest                    bytea not null check (octet_length(digest) = 32),
  made_by                   uuid not null,
  made_at                   timestamptz not null default ops.clock_now(),
  row_xid                   xid8 not null,
  primary key (tenant_id, proposal_id, revision_no),
  foreign key (tenant_id, proposal_id) references life.proposal,
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index proposal_revision_evidence on life.proposal_revision (tenant_id, evidence_id);

create table source.source_event (                  -- one row for each message or item that reported something
  tenant_id         uuid not null,
  source_event_id   uuid not null default gen_random_uuid(),
  connection_id     uuid not null,
  message_ref       text not null check (char_length(message_ref) between 1 and 200),
  message_revision  text not null check (char_length(message_revision) between 1 and 200),
  attachment_ref    text check (char_length(attachment_ref) between 1 and 200),
  occurrence        text check (char_length(occurrence) between 1 and 200),
  event_id          uuid,
  receipt_id        uuid,
  recorded_at       timestamptz not null default ops.clock_now(),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, source_event_id),
  unique nulls not distinct (tenant_id, connection_id, message_ref, message_revision, attachment_ref, occurrence),
  foreign key (tenant_id, connection_id) references source.connection,
  foreign key (tenant_id, event_id) references life.event,
  foreign key (tenant_id, receipt_id) references ops.receipt
);
create index source_event_event on source.source_event (tenant_id, event_id);
create index source_event_receipt on source.source_event (tenant_id, receipt_id);

------------------------------------------------------------------------------------------------------------------------
-- report
------------------------------------------------------------------------------------------------------------------------

create table report.daily_log (
  tenant_id         uuid not null references access.tenant,
  log_id            uuid not null default gen_random_uuid(),
  subject_id        uuid,                           -- null: the owner of the workspace
  object_kind       text not null check (object_kind ~ '^[a-z_]{1,64}$'),
  object_id         uuid not null,                  -- the event, item or proposal that changed
  material_revision integer not null check (material_revision >= 1),
  change_type       text not null check (change_type ~ '^[a-z_.]{1,100}$'),
  occurred_at       timestamptz not null,
  recorded_at       timestamptz not null default ops.clock_now(),
  business_date     date not null,
  zone              text not null check (char_length(zone) between 1 and 64),
  actor             uuid not null,
  provenance        text not null check (provenance in ('source', 'operator', 'user', 'system')),
  certainty         text not null default 'verified' check (certainty in ('verified', 'reported', 'uncertain')),
  supersedes        uuid,
  next_step_key     text check (next_step_key ~ '^[a-z_.]{1,100}$'),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, log_id),
  unique nulls not distinct (tenant_id, subject_id, object_kind, object_id, material_revision, change_type),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, supersedes) references report.daily_log
);
create index daily_log_date on report.daily_log (tenant_id, business_date, occurred_at);
create index daily_log_supersedes on report.daily_log (tenant_id, supersedes) where supersedes is not null;

------------------------------------------------------------------------------------------------------------------------
-- Register, journal, policies, privileges
------------------------------------------------------------------------------------------------------------------------

select ops.register_table('source.connection', 'exported', p_restricting => '{state,health_subject_id}', p_journaled => true);
select ops.register_table('source.drive_binding', 'exported', p_journaled => true,
  p_restricting => '{state,knowledge_enabled,health_subject_id}');
select ops.register_table('source.drive_item', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('source.item_revision', 'exported');
select ops.register_table('source.evidence', 'exported', p_restricting => '{availability,health_subject_id}', p_journaled => true);
select ops.register_table('source.locator', 'exported');
select ops.register_table('source.coverage', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('source.source_event', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('life.event', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state is progress, not a restriction');
select ops.register_table('life.event_version', 'exported', p_reason => 'state is progress, not a restriction');
select ops.register_table('life.event_evidence', 'exported',
  p_reason => 'role says what the evidence is about. It grants nothing.');
select ops.register_table('life.obligation', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state is progress, not a restriction');
select ops.register_table('life.reminder', 'exported', p_reason => 'state is progress, not a restriction');
select ops.register_table('life.proposal', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state is progress, not a restriction');
select ops.register_table('life.proposal_revision', 'exported');
select ops.register_table('report.daily_log', 'exported', p_restricting => '{health_subject_id}');

create trigger journal after update on source.connection
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('connection', 'connection_id', 'withdrawn');
create trigger journal after update on source.drive_binding
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('drive_binding', 'drive_binding_id', 'withdrawn');
create trigger journal_narrowed after update on source.drive_binding
  for each row when (old.knowledge_enabled and not new.knowledge_enabled)
  execute function ops.journal_revocation('drive_binding', 'drive_binding_id', 'knowledge_off');
create trigger journal after update on source.evidence
  for each row when (old.availability = 'available' and new.availability <> 'available')
  execute function ops.journal_revocation('evidence', 'evidence_id', 'withdrawn');

select ops.add_root_policies('source.connection', 'source', true, true);
select ops.add_root_policies('source.drive_binding', 'source', true, true);
select ops.add_root_policies('source.drive_item', 'source', true, true);
select ops.add_child_policies('source.item_revision', '{source.drive_item}', 'source', true, false);
select ops.add_child_policies('source.locator', '{source.evidence}', 'source', true, false);
select ops.add_root_policies('source.coverage', 'source', true, true);
select ops.add_root_policies('source.source_event', 'source', true, false);
select ops.add_root_policies('life.event', 'life', true, true);
select ops.add_child_policies('life.event_version', '{life.event}', 'life', true, false);
select ops.add_child_policies('life.event_evidence', '{life.event}', 'life', true, false);
select ops.add_root_policies('life.obligation', 'life', true, true);
select ops.add_child_policies('life.reminder', '{life.obligation,life.event}', 'life', true, true);
select ops.add_root_policies('life.proposal', 'life', true, true);
select ops.add_child_policies('life.proposal_revision', '{life.proposal}', 'life', true, false);
select ops.add_root_policies('report.daily_log', 'report', true, false);

-- Every reader tests the availability of the evidence, so every read right of the workspace opens the reference, with
-- the marker rule unchanged (section 05, Evidence availability). A right to read somebody's health is a read right too.
create policy t_read on source.evidence for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
    and case when health_subject_id is null
      then (select access.ctx_allows('life.read') or access.ctx_allows('source.read') or access.ctx_allows('knowledge.read')
                or access.ctx_allows('report.read') or access.ctx_allows('ops.read')
                or cardinality(access.ctx_subjects('health.read')) > 0)
      else health_subject_id = any ((select access.ctx_subjects('health.read'))::uuid[]) end);
create policy t_insert on source.evidence for insert to aidar_app
  with check (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('source.write'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[])));
create policy t_update on source.evidence for update to aidar_app
  using (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('source.write'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[])))
  with check (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('source.write'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[])));

-- Server-set times are not grantable, so a caller cannot choose them. Version rows are never changed.
grant select, insert (tenant_id, connection_id, connector_id, kind, provider, account_alias, owner_account_id, health_subject_id),
  update (state, state_since) on source.connection to aidar_app;
grant select, insert (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled, health_subject_id),
  update (label, policy_epoch, knowledge_enabled, state) on source.drive_binding to aidar_app;
grant select, insert (tenant_id, drive_item_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, health_subject_id),
  update (drive_binding_id, current_revision_id, removed_at) on source.drive_item to aidar_app;
grant select, insert (tenant_id, item_revision_id, drive_item_id, revision_no, revision_ref, size_bytes, digest, modified_at, name_label)
  on source.item_revision to aidar_app;
grant select, insert (tenant_id, evidence_id, kind, connection_id, item_revision_id, message_ref, message_revision, stated_by,
                      source_at, health_subject_id),
  update (availability) on source.evidence to aidar_app;
grant select, insert (tenant_id, locator_id, evidence_id, page, position, label) on source.locator to aidar_app;
grant select, insert (tenant_id, connection_id, folder_class, mode, slot_times, slots_from, grace_minutes, health_subject_id),
  update (mode, slot_times, slots_from, grace_minutes, verified_through, last_outcome, last_outcome_at, open_failures,
          range_marker, last_event_at) on source.coverage to aidar_app;
grant select, insert (tenant_id, source_event_id, connection_id, message_ref, message_revision, attachment_ref, occurrence,
                      event_id, receipt_id, health_subject_id) on source.source_event to aidar_app;
grant select, insert (tenant_id, event_id, subject_id, domain, kind, service_code, issuer, instance_ref, term_end, state,
                      health_subject_id),
  update (state, row_version) on life.event to aidar_app;
grant select, insert (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on,
                      fields, change_key, actor, actor_kind, reason, receipt_id) on life.event_version to aidar_app;
grant select, insert (tenant_id, event_evidence_id, event_id, evidence_id, role, amount, currency, document_date, revision_no,
                      receipt_id) on life.event_evidence to aidar_app;
grant select, insert (tenant_id, obligation_id, event_id, domain, kind, service_code, title, state, due_at, due_on, waiting_on,
                      waiting_since, next_review_on, health_subject_id),
  update (title, state, due_at, due_on, waiting_on, waiting_since, next_review_on, last_check_at, closure_evidence_id,
          row_version) on life.obligation to aidar_app;
grant select, insert (tenant_id, reminder_id, obligation_id, event_id, remind_at, remind_on, lead_days),
  update (remind_at, remind_on, lead_days, state) on life.reminder to aidar_app;
grant select, insert (tenant_id, proposal_id, kind, service_code, changes_provider, expires_at, event_id, health_subject_id),
  update (current_revision_no, state, expires_at, event_id, row_version) on life.proposal to aidar_app;
grant select, insert (tenant_id, proposal_id, revision_no, title, content, expected_provider_version, evidence_id, digest, made_by)
  on life.proposal_revision to aidar_app;
grant select, insert (tenant_id, log_id, subject_id, object_kind, object_id, material_revision, change_type, occurred_at,
                      business_date, zone, actor, provenance, certainty, supersedes, next_step_key, health_subject_id)
  on report.daily_log to aidar_app;

-- A version, a revision or a log entry never names another author.
create policy own_actor on life.event_version as restrictive for insert to aidar_app
  with check (actor = (select access.ctx_actor()) and actor_kind = (select access.ctx_kind()));
create policy own_actor on life.proposal_revision as restrictive for insert to aidar_app
  with check (made_by = (select access.ctx_actor()));
create policy own_actor on report.daily_log as restrictive for insert to aidar_app
  with check (actor = (select access.ctx_actor()));
