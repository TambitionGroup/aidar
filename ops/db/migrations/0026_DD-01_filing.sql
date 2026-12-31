-- Migration set 3, last part (step DD-01): the way of a file into Aidar and what it was filed as (Data Design section 08).

create table source.filing (                        -- one per filed revision
  tenant_id               uuid not null references access.tenant,
  filing_id               uuid not null default gen_random_uuid(),
  item_revision_id        uuid not null,
  document_date           date,
  document_date_precision text check (document_date_precision in ('year', 'month', 'day')),
  service_code            text check (service_code ~ '^SVC-(0[1-9]|1[0-3])$'),
  domain_class            text check (domain_class in ('banking_tax', 'vehicle', 'shopping', 'housing_utility', 'child_education', 'health',
                                                       'family', 'personal', 'travel', 'work', 'company', 'legal_immigration')),
  sub_class               text check (sub_class ~ '^[a-z_]{1,64}$'),
  sensitivity             text check (sensitivity in ('private', 'financial', 'account', 'health', 'identity')),
  counterparty_contact_id uuid,
  subject_id              uuid,
  title_label             text not null check (char_length(title_label) between 1 and 200),
  event_id                uuid,                     -- only for an occurrence that was verified
  record_status           text not null default 'filed' check (record_status ~ '^[a-z_]{1,64}$'),
  note_links              jsonb not null default '[]' check (jsonb_typeof(note_links) = 'array'),
  legacy_note             text check (char_length(legacy_note) between 1 and 4000),     -- the inherited note, read only
  legacy_instance         text check (char_length(legacy_instance) between 1 and 200),
  legacy_id               text check (char_length(legacy_id) between 1 and 200),
  legacy_fields           jsonb check (jsonb_typeof(legacy_fields) = 'object'),
  filed_at                timestamptz not null default ops.clock_now(),
  row_version             integer not null default 1 check (row_version >= 1),
  recorded_at             timestamptz not null default ops.clock_now(),
  row_xid                 xid8 not null,
  primary key (tenant_id, filing_id),
  unique (tenant_id, item_revision_id),             -- a server key that no caller can guess, so it ends with no marker
  foreign key (tenant_id, item_revision_id) references source.item_revision,
  foreign key (tenant_id, counterparty_contact_id) references life.contact,
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, event_id) references life.event,
  check ((document_date is null) = (document_date_precision is null)),
  check ((legacy_instance is null) = (legacy_id is null))
);
create index filing_contact on source.filing (tenant_id, counterparty_contact_id) where counterparty_contact_id is not null;
create index filing_subject on source.filing (tenant_id, subject_id) where subject_id is not null;
create index filing_event on source.filing (tenant_id, event_id) where event_id is not null;
create index filing_service on source.filing (tenant_id, service_code, document_date);
select ops.open_root('source.filing', 'source',
  '{document_date,document_date_precision,service_code,domain_class,sub_class,sensitivity,counterparty_contact_id,subject_id,title_label,event_id,record_status,note_links,row_version}');
alter table source.filing add check (health_subject_id is not null or (domain_class is distinct from 'health' and sensitivity is distinct from 'health'));
create unique index filing_legacy on source.filing (tenant_id, legacy_instance, legacy_id, ops.marker_key(health_subject_id, health_also))
  where legacy_id is not null;

-- The states of TA 11. source.folder_binding comes with KD-01, whose migration adds the foreign key of folder_binding_id.
create table source.intake (
  tenant_id         uuid not null references access.tenant,
  intake_id         uuid not null default gen_random_uuid(),
  folder_binding_id uuid,                           -- null: a named item outside every destination
  item_revision_id  uuid not null,
  state             text not null default 'discovered' check (state in ('discovered', 'registered', 'waiting_for_processor', 'claimed',
                                                                        'partial', 'hold', 'verified', 'closed')),
  held_reason       text check (held_reason ~ '^[a-z_]{1,64}$'),
  closed_as         text check (closed_as in ('filed', 'open_item', 'event_entry', 'no_action', 'duplicate', 'skipped')),
  page_coverage     jsonb check (jsonb_typeof(page_coverage) = 'object'),
  named_by          uuid,                           -- the client that named it
  leased_by         uuid,
  lease_verifier    bytea check (octet_length(lease_verifier) = 32),
  lease_generation  integer not null default 0 check (lease_generation >= 0),
  lease_expires_at  timestamptz,
  row_version       integer not null default 1 check (row_version >= 1),
  recorded_at       timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, intake_id),
  unique (tenant_id, item_revision_id),
  foreign key (tenant_id, item_revision_id) references source.item_revision,
  foreign key (tenant_id, named_by) references access.client_grant,
  foreign key (tenant_id, leased_by) references access.client_grant,
  check ((state = 'hold') = (held_reason is not null)),
  check ((state = 'closed') = (closed_as is not null)),
  check ((state = 'claimed') = (lease_verifier is not null)),
  check (num_nulls(lease_verifier, lease_expires_at, leased_by) in (0, 3))
);
create index intake_folder on source.intake (tenant_id, folder_binding_id) where folder_binding_id is not null;
create index intake_named_by on source.intake (tenant_id, named_by) where named_by is not null;
create index intake_leased_by on source.intake (tenant_id, leased_by) where leased_by is not null;
create index intake_open on source.intake (tenant_id, state) where state <> 'closed';
select ops.add_marker('source.intake');
select ops.register_table('source.intake', 'exported', p_excluded => '{lease_verifier,lease_generation,lease_expires_at}',
  p_restricting => '{health_subject_id,health_also}', p_reason => 'state is progress. Leases are never exported.');
select ops.add_root_policies('source.intake', 'source', true, true);
-- The function that leases an item runs with rights of its own, as for ops.job. The step that builds it grants them.
grant select (tenant_id, intake_id, folder_binding_id, item_revision_id, state, held_reason, closed_as, page_coverage, named_by, leased_by,
    row_version, recorded_at, health_subject_id, health_also),
  insert (tenant_id, intake_id, folder_binding_id, item_revision_id, state, held_reason, closed_as, page_coverage, named_by, row_version,
    health_subject_id, health_also),
  update (state, held_reason, closed_as, page_coverage, row_version) on source.intake to aidar_app;

create table source.projection_source (             -- on which evidence a derived record rests
  tenant_id    uuid not null,
  derived_kind text not null check (derived_kind ~ '^[a-z_]{1,64}$'),
  derived_id   uuid not null,
  evidence_id  uuid not null,
  row_xid      xid8 not null,
  primary key (tenant_id, derived_kind, derived_id, evidence_id),
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index projection_source_evidence on source.projection_source (tenant_id, evidence_id);
select ops.open_child('source.projection_source', '{source.evidence}', 'source');
