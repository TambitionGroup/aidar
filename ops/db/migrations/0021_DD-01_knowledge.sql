-- Migration set 4, second part (step DD-01): cases, what they taught, memory, Wiki and search (Data Design sections 09 and 11).

create table knowledge.case (                      -- its ID is the ID of the event of kind case
  tenant_id   uuid not null references access.tenant,
  case_id     uuid not null,
  state       text not null default 'open' check (state in ('open', 'closed')),
  opened_on   date,
  closed_on   date,
  result      text check (result in ('reached', 'partly', 'not_reached', 'given_up')),
  outcome     text check (char_length(outcome) between 1 and 2000),                -- what the person says, evidence for nothing
  row_version integer not null default 1 check (row_version >= 1),
  recorded_at timestamptz not null default ops.clock_now(),
  row_xid     xid8 not null,
  primary key (tenant_id, case_id),
  foreign key (tenant_id, case_id) references life.event,
  check (num_nonnulls(closed_on, result, outcome) = case state when 'closed' then 3 else 0 end),
  check (closed_on >= opened_on)
);
select ops.open_root('knowledge.case', 'knowledge', ops.record_columns('knowledge.case'));
create index case_state on knowledge.case (tenant_id, state);
alter table life.expense add foreign key (tenant_id, case_id) references knowledge.case;

create table knowledge.case_link (                 -- an entry or a document of a case. A rejected link survives a rebuild.
  tenant_id    uuid not null references access.tenant,
  case_link_id uuid not null default gen_random_uuid(),
  case_id      uuid not null,
  part         text check (part in ('timeline', 'decision', 'obstacle', 'fix', 'open_question')),  -- null for a document
  position     integer check (position >= 1),
  event_id     uuid,
  evidence_id  uuid,
  relation     text not null check (relation ~ '^[a-z_]{1,64}$'),
  decision     text not null default 'confirmed' check (decision in ('proposed', 'confirmed', 'rejected')),
  row_version  integer not null default 1 check (row_version >= 1),
  recorded_at  timestamptz not null default ops.clock_now(),
  row_xid      xid8 not null,
  primary key (tenant_id, case_link_id),
  foreign key (tenant_id, case_id) references knowledge.case,
  foreign key (tenant_id, event_id) references life.event,
  foreign key (tenant_id, evidence_id) references source.evidence,
  check (num_nonnulls(event_id, evidence_id) = 1),
  check ((event_id is null) = (part is null)),
  check (event_id <> case_id)
);
create index case_link_case on knowledge.case_link (tenant_id, case_id, part, position);
create index case_link_event on knowledge.case_link (tenant_id, event_id) where event_id is not null;
create index case_link_evidence on knowledge.case_link (tenant_id, evidence_id) where evidence_id is not null;
select ops.open_root('knowledge.case_link', 'knowledge', '{part,position,relation,decision,row_version}');
create unique index case_link_key on knowledge.case_link
  (tenant_id, case_id, event_id, evidence_id, ops.marker_key(health_subject_id, health_also)) nulls not distinct;

create table knowledge.experience (                -- what a closed case taught, for the next time
  tenant_id     uuid not null references access.tenant,
  experience_id uuid not null default gen_random_uuid(),
  case_id       uuid not null,
  procedure     text check (char_length(procedure) between 1 and 2000),
  lead_times    text check (char_length(lead_times) between 1 and 2000),
  lessons       text check (char_length(lessons) between 1 and 2000),
  warnings      text check (char_length(warnings) between 1 and 2000),
  triggers      jsonb not null default '[]' check (jsonb_typeof(triggers) = 'array'),  -- words, date and the ID of what each made
  re_verify_on  date,
  state         text not null default 'active' check (state in ('active', 'withdrawn')),
  row_version   integer not null default 1 check (row_version >= 1),
  recorded_at   timestamptz not null default ops.clock_now(),
  row_xid       xid8 not null,
  primary key (tenant_id, experience_id),
  foreign key (tenant_id, case_id) references knowledge.case,
  check (num_nonnulls(procedure, lead_times, lessons, warnings) >= 1)
);
create index experience_case on knowledge.experience (tenant_id, case_id);
select ops.open_root('knowledge.experience', 'knowledge', ops.record_columns('knowledge.experience', '{case_id}'));
create unique index experience_active on knowledge.experience (tenant_id, case_id, ops.marker_key(health_subject_id, health_also))
  where state = 'active';

create table knowledge.important_memory (          -- a statement that a person wants kept, with its conditions and its review
  tenant_id       uuid not null references access.tenant,
  memory_id       uuid not null default gen_random_uuid(),
  statement       text not null check (char_length(statement) between 1 and 2000),
  conditions      text check (char_length(conditions) between 1 and 2000),
  valid_from      date,
  valid_to        date,
  review_on       date,
  retention_class text not null check (retention_class ~ '^[a-z_]{1,64}$'),
  state           text not null default 'active' check (state in ('active', 'ended', 'withdrawn')),
  generation      integer not null default 1 check (generation >= 1),
  evidence_id     uuid not null,
  row_version     integer not null default 1 check (row_version >= 1),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, memory_id),
  foreign key (tenant_id, evidence_id) references source.evidence,
  check (valid_to >= valid_from)
);
create index important_memory_evidence on knowledge.important_memory (tenant_id, evidence_id);
create index important_memory_review on knowledge.important_memory (tenant_id, review_on) where state = 'active';
select ops.open_root('knowledge.important_memory', 'knowledge', ops.record_columns('knowledge.important_memory'),
  p_reason => 'state and dates say how long the statement holds. They take no right away.');

create table knowledge.issue (                     -- a Knowledge Health issue
  tenant_id   uuid not null references access.tenant,
  issue_id    uuid not null default gen_random_uuid(),
  issue_key   text not null check (char_length(issue_key) between 1 and 500),
  kind        text not null check (kind ~ '^[a-z_]{1,64}$'),
  first_seen  timestamptz not null,
  last_seen   timestamptz not null,
  state       text not null default 'open' check (state in ('open', 'resolved', 'dismissed')),
  event_ids   uuid[] not null default '{}',         -- the supporting events, each read under its own policy
  row_version integer not null default 1 check (row_version >= 1),
  recorded_at timestamptz not null default ops.clock_now(),
  row_xid     xid8 not null,
  primary key (tenant_id, issue_id),
  check (last_seen >= first_seen)
);
select ops.open_root('knowledge.issue', 'knowledge', '{last_seen,state,event_ids,row_version}');
create unique index issue_key on knowledge.issue (tenant_id, issue_key, ops.marker_key(health_subject_id, health_also));

create table knowledge.pin (                       -- what one account keeps at the top of its own lists
  tenant_id   uuid not null references access.tenant,
  pin_id      uuid not null default gen_random_uuid(),
  account_id  uuid not null references access.account,
  record_kind text not null check (record_kind ~ '^[a-z_]{1,64}$'),
  record_id   uuid not null,
  pinned_at   timestamptz not null default ops.clock_now(),
  ended_at    timestamptz,
  row_xid     xid8 not null,
  primary key (tenant_id, pin_id)
);
create index pin_account on knowledge.pin (account_id);
select ops.add_marker('knowledge.pin');
create unique index pin_open on knowledge.pin (tenant_id, account_id, record_kind, record_id, ops.marker_key(health_subject_id, health_also))
  where ended_at is null;
select ops.register_table('knowledge.pin', 'exported', p_restricting => '{health_subject_id,health_also}');
select ops.add_root_policies('knowledge.pin', 'knowledge', true, true);
create policy own_pin on knowledge.pin as restrictive for all to aidar_app
  using (account_id = (select access.ctx_actor())) with check (account_id = (select access.ctx_actor()));
select ops.grant_app('knowledge.pin', '{ended_at}', '{pinned_at}');

------------------------------------------------------------------------------------------------------------------------
-- Personal Wiki. The page is computed. Only what a person writes is stored, and it is evidence for nothing.
------------------------------------------------------------------------------------------------------------------------

create table knowledge.wiki_subject (
  tenant_id       uuid not null references access.tenant,
  wiki_subject_id uuid not null default gen_random_uuid(),
  kind            text not null check (kind ~ '^[a-z_]{1,64}$'),
  node_id         uuid not null,
  aliases         text[] not null default '{}',
  locale          text not null check (char_length(locale) between 2 and 35),
  row_version     integer not null default 1 check (row_version >= 1),
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, wiki_subject_id),
  foreign key (tenant_id, node_id) references knowledge.node
);
create index wiki_subject_node on knowledge.wiki_subject (tenant_id, node_id);
create index wiki_subject_alias on knowledge.wiki_subject using gin (aliases);
select ops.open_root('knowledge.wiki_subject', 'knowledge', '{aliases,locale,row_version}');
create unique index wiki_subject_key on knowledge.wiki_subject (tenant_id, node_id, ops.marker_key(health_subject_id, health_also));

create table knowledge.wiki_authored_section (     -- a revision never changes. An empty text takes the section off the page.
  tenant_id         uuid not null,
  wiki_subject_id   uuid not null,
  section_id        uuid not null,
  revision_no       integer not null check (revision_no >= 1),
  author_account_id uuid not null references access.account,
  text              text not null check (char_length(text) <= 20000),
  recorded_at       timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, wiki_subject_id, section_id, revision_no),
  foreign key (tenant_id, wiki_subject_id) references knowledge.wiki_subject
);
create index wiki_authored_section_author on knowledge.wiki_authored_section (author_account_id);
select ops.open_child('knowledge.wiki_authored_section', '{knowledge.wiki_subject}', 'knowledge');
create policy own_actor on knowledge.wiki_authored_section as restrictive for insert to aidar_app
  with check (author_account_id = (select access.ctx_actor()) and (select access.ctx_kind()) = 'user');

create table knowledge.wiki_evidence (             -- pointers, rebuilt. Dates come from the version row through the resolver.
  tenant_id        uuid not null,
  wiki_evidence_id uuid not null default gen_random_uuid(),
  wiki_subject_id  uuid not null,
  edge_version_id  uuid,
  fact_kind        text check (fact_kind ~ '^[a-z_]{1,64}$'),
  fact_id          uuid,
  fact_revision    integer check (fact_revision >= 1),
  relation         text not null check (relation ~ '^[a-z_]{1,64}$'),
  grant_epoch      bigint not null,
  primary key (tenant_id, wiki_evidence_id),
  foreign key (tenant_id, wiki_subject_id) references knowledge.wiki_subject,
  foreign key (tenant_id, edge_version_id) references knowledge.edge_version,
  check ((edge_version_id is null) = (num_nonnulls(fact_kind, fact_id, fact_revision) = 3)),
  check (edge_version_id is null or num_nonnulls(fact_kind, fact_id, fact_revision) = 0)
);
create index wiki_evidence_subject on knowledge.wiki_evidence (tenant_id, wiki_subject_id);
create index wiki_evidence_version on knowledge.wiki_evidence (tenant_id, edge_version_id) where edge_version_id is not null;
select ops.register_table('knowledge.wiki_evidence', 'rebuilt', p_reason => 'pointers to versions that are exported');
select ops.add_child_policies('knowledge.wiki_evidence', '{knowledge.wiki_subject}', 'knowledge', true, false);
select ops.grant_app('knowledge.wiki_evidence');

------------------------------------------------------------------------------------------------------------------------
-- Recall and search: rebuilt from facts. Each row carries the marker of the row that it was built from.
------------------------------------------------------------------------------------------------------------------------

create table knowledge.memory_entry (
  tenant_id       uuid not null references access.tenant,
  memory_entry_id uuid not null default gen_random_uuid(),
  object_kind     text not null check (object_kind ~ '^[a-z_]{1,64}$'),
  object_id       uuid not null,
  object_version  integer not null check (object_version >= 1),
  statement       text not null check (char_length(statement) between 1 and 2000),
  conditions      text check (char_length(conditions) between 1 and 2000),
  valid_from      date,
  valid_to        date,
  review_on       date,
  retention_class text not null check (retention_class ~ '^[a-z_]{1,64}$'),
  state           text not null default 'active' check (state in ('active', 'stale')),
  generation      bigint not null check (generation >= 1),
  built_at        timestamptz not null default ops.clock_now(),
  primary key (tenant_id, memory_entry_id)
);
select ops.open_root('knowledge.memory_entry', 'knowledge', p_treatment => 'rebuilt', p_reason => 'a projection of records that are exported');
create unique index memory_entry_key on knowledge.memory_entry
  (tenant_id, generation, object_kind, object_id, object_version, ops.marker_key(health_subject_id, health_also));

create table knowledge.search_document (           -- allowlisted descriptors only, never the text of a mail or a document
  tenant_id          uuid not null references access.tenant,
  search_document_id uuid not null default gen_random_uuid(),
  object_kind        text not null check (object_kind ~ '^[a-z_]{1,64}$'),
  object_id          uuid not null,
  object_version     integer not null check (object_version >= 1),
  visibility_keys    text[] not null default '{}',
  language           text not null check (char_length(language) between 2 and 35),
  descriptor         text not null check (char_length(descriptor) between 1 and 2000),
  terms              tsvector generated always as (to_tsvector('simple'::regconfig, descriptor)) stored,
  occurred_on        date,
  generation         bigint not null check (generation >= 1),
  built_at           timestamptz not null default ops.clock_now(),
  primary key (tenant_id, search_document_id)
);
select ops.open_root('knowledge.search_document', 'knowledge', p_treatment => 'rebuilt', p_reason => 'a projection of records that are exported');
create unique index search_document_key on knowledge.search_document
  (tenant_id, generation, object_kind, object_id, object_version, language, ops.marker_key(health_subject_id, health_also));
create index search_document_terms on knowledge.search_document using gin (terms);
create index search_document_trigram on knowledge.search_document using gin (descriptor ext.gin_trgm_ops);

create table knowledge.vector (                    -- disposable. Compared exactly over the rows that the caller may read.
  tenant_id        uuid not null references access.tenant,
  vector_id        uuid not null default gen_random_uuid(),
  object_kind      text not null check (object_kind ~ '^[a-z_]{1,64}$'),
  object_id        uuid not null,
  object_version   integer not null check (object_version >= 1),
  field_policy     text not null check (char_length(field_policy) between 1 and 64),
  model_generation text not null check (char_length(model_generation) between 1 and 64),
  input_hash       bytea not null check (octet_length(input_hash) = 32),
  embedding        ext.vector(384) not null,
  built_at         timestamptz not null default ops.clock_now(),
  primary key (tenant_id, vector_id)
);
select ops.open_root('knowledge.vector', 'knowledge', p_treatment => 'rebuilt', p_reason => 'a projection of records that are exported');
create unique index vector_key on knowledge.vector
  (tenant_id, object_kind, object_id, object_version, field_policy, model_generation, ops.marker_key(health_subject_id, health_also));

-- Which decision a suppression of a link came from. The tables can hold rows, see 0020.
alter table knowledge.suppression no force row level security;
alter table knowledge.decision no force row level security;
alter table knowledge.suppression add column decision_id uuid, add foreign key (tenant_id, decision_id) references knowledge.decision;
alter table knowledge.suppression force row level security;
alter table knowledge.decision force row level security;
create index suppression_decision on knowledge.suppression (tenant_id, decision_id) where decision_id is not null;
grant insert (decision_id) on knowledge.suppression to aidar_app;
grant select (decision_id) on knowledge.suppression to aidar_export;
