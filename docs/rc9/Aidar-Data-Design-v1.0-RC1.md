# Aidar | PostgreSQL Data Design

AIDAR-DD-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7 and AIDAR-IDS-1.0-RC9. Proposed design, not deployment evidence. No table exists in any database. Every status in this file is NOT_RUN.

## 01 / Purpose and reading guide

This file is the normative physical model named by TA RC7 section 05. It fixes roles, row security, the write contract, the two-clock knowledge model, Health records and the storage budget. The TA states what must hold. This file states how PostgreSQL holds it.

| Section | Content |
| --- | --- |
| 02 | Entity register decisions: confirmed names, new names, the three naming notes |
| 03 | Conventions for keys, time, dates, money and versions |
| 04 and 05 | Roles, privileges, request context and row security |
| 06 to 09 | access, write contract and ops control, source, life |
| 10 and 11 | Two-clock knowledge model with the Northwind fixture, then Wiki, meetings and search |
| 12 and 13 | health and family |
| 14 | report and remaining ops records |
| 15 to 17 | Indexes and storage budget, migration and rebuild order, verification |
| 18 | Open points |

Platform facts used here were read on 30 December 2026 from the Neon documentation: role classes and BYPASSRLS (neon.com/docs/manage/roles), the serverless driver transaction function, and the btree_gist, pgcrypto, pg_trgm and pgvector extension pages. They are published statements, not tested ones. Step F-03 of the Development Plan tests them. Step CP-02 ran a first probe on the Neon test project on 30 December 2026. Its findings are applied in section 04 and recorded in section 18.

## 02 / Entity register decisions

The architecture track owns the physical design. An entity ID namespace.record of AIDAR-IDS-1.0-RC9 section 06 is also the table name, with no translation layer. A helper table that no requirement, mapping row, test or fixture names may exist here without a register entry.

### Provisional names

| Entity ID | Decision | Note |
| --- | --- | --- |
| access.widget_grant | CONFIRMED | Read-only display grant, TA 15B |
| access.device_binding | CONFIRMED | Stays in access because it is a credential. The earlier RC7 draft listed it under health. |
| source.meeting_revision | CONFIRMED | No separate meeting namespace |
| life.meeting_claim | CONFIRMED | Holds the review state. No separate claim_review or occurrence_link record. |
| health.examination, health.report_revision, health.panel | CONFIRMED | Section 12 fixes how they join the Mapping records |
| health.review, health.review_result | CONFIRMED | review is one request with a pinned evidence manifest. review_result is one returned section per row, MR-01 to MR-12. |

### Names the architecture adds

| Entity ID | Meaning | Needed by |
| --- | --- | --- |
| access.client_grant | One authorization of one external AI client by one user, with tool scopes and epoch | TA MCP-04, IAM-07 |
| source.meeting_binding | Authorized meeting workspace, folder or note scope with its own epoch | TA 08B step 1 |
| source.filing | One filed document revision: classification, document date, service, counterparty and optional business event | Naming note 3 |
| health.sync_slot | Expected local upload slots and grace interval of one device binding | TA 13E steps 1 and 5 |
| health.health_batch | One accepted, duplicate, held or rejected upload batch and its coverage | TA 13E steps 3 to 5 |
| ops.usage_bucket | Internal usage ledger in five-minute buckets | TA OPS-05 |
| ops.capability | Capability register row with status, evidence class and date | BRD COST-05, Capability and Cost Matrix |

### The three naming notes

| Note | Decision | Effect on other tracks |
| --- | --- | --- |
| 1. Family records have two name sets | The Migration Mapping names are the entity IDs and the table names: family.family_members, family.family_relationships, family.family_medical_history, family.family_change_log. The RC6 names participant, relationship, history_summary and change_log are retired in TA RC7 section 05. | None. Mapping rows keep their targets. |
| 2. ops.run and ops.run_log | Both IDs stay. ops.run is the identity of every run in every domain: scheduled sweep, operator slot, brief run, intake pass, migration load. ops.run_log is the health processing detail of a run, one row per health run under the same run_id, readable only with health access to its subject. | PAA run history loads into ops.run. OPH run history loads one ops.run row plus one ops.run_log row. Mapping RC2 should list both targets on the OPH row. Write ops.run_log (health run detail) in prose. |
| 3. Filed record with no business event | New record source.filing. Every filed-evidence index row becomes source.drive_item, source.item_revision and source.filing. It also creates or links life.event only when a verified occurrence exists, joined through source.evidence. | Mapping RC2 should target source.filing for the index row and life.event only for a verified occurrence. SVC-13 reads source.filing. |

Two similar names remain and are accepted as registered: ops.issues is the health processing issue ledger, knowledge.issue is a Knowledge Health issue, and ops.exception is an operational exception in any domain. Plural and singular forms follow the register and are not normalized.

## 03 / Conventions

| Subject | Rule |
| --- | --- |
| Schemas | access, source, life, health, family, knowledge, report, ops hold data. api holds functions only. ext holds extensions. mig exists only during a migration rehearsal or the cutover (section 16). public is empty and unused. |
| Keys | Every row has a UUID key generated in the database. Every private table carries tenant_id and uses it as the first column of the primary key, of every unique constraint and of every foreign key (TA IAM-04). |
| Original IDs | legacy_system, legacy_instance and legacy_id keep an original identifier under its namespace (TA DB-01). Crosswalk tables are private and never exported to the repository. |
| Instants | timestamptz in UTC, plus source_zone as an IANA name and local_date where the source gave one. |
| Dates | A date-only fact is a date column. It never receives a time. Partial dates use date_value with date_precision of day, month, year or unknown. |
| Money | amount numeric(18,4) with currency char(3) and an explicit payment_state. No aggregate across currencies without a stored dated conversion (TA DB-02). |
| Laboratory values | value_text keeps the original wording. value_num, comparator, unit_original, reference fields and interpretation_class are separate columns. Null means unknown. |
| Versions | An object has one identity row and immutable version rows. The identity row holds current_version_id and row_version. An update compares row_version (TA DB-03). |
| Append-only | Version, evidence, receipt, audit and log tables grant INSERT and SELECT only. No UPDATE or DELETE privilege exists for the runtime role on them. |
| Content | No mail body, document body, OCR text, transcript, MIME payload or credential text in any column (TA DB-04). A text column holds a business summary written for Aidar or an original label. |
| Government identifiers | No column for a SIN or any other government ID number. Validation rejects a value that matches a known pattern in free-text business fields. |
| Enumerations | text with a CHECK constraint, so that a new value is one migration and no type lock. |
| Time source | Functions and column defaults read the current time through ops.clock_now(). Its production body is clock_timestamp() and nothing else, checked against a recorded digest at release. A variant that a test can pin exists only in test databases (Migration, Recovery and Test Approach, TEST-05). |
| Names | snake_case. Table names equal entity IDs. Function names are verbs. |

## 04 / Roles and privileges

Neon grants every role created in its console, API or default CLI path membership in neon_superuser, which includes BYPASSRLS and read and write access to all data. A role created with SQL receives no such membership. Therefore every Aidar role is created with SQL.

Neon also creates one role by itself with every project and names it after the database: a database named aidar receives a role named aidar_owner, with LOGIN and neon_superuser. Step CP-02 met exactly this on the test project. The first draft of this section gave that same name to the schema owner. A bootstrap that skipped an existing role would then have left every table owned by a role that bypasses row security, and FORCE would not have bound it. Rules 6 to 8 close this. The schema owner is named aidar_ddl.

| Role | Login | Attributes | Purpose |
| --- | --- | --- | --- |
| Project default owner | Yes | neon_superuser, created by Neon and named after the database with the suffix _owner | An administrator that bypasses row security. Used once to create extensions and the roles below. Owns the database and schema ext, and nothing else. Its password stays with the Owner. Never configured in a Worker or in CI. |
| aidar_ddl | No | NOBYPASSRLS | Owns every Aidar schema, table and ordinary function. Reached only by SET ROLE from aidar_migrator. |
| aidar_ctx | No | NOBYPASSRLS | Owns the few SECURITY DEFINER functions of section 05. Holds privileges only on control tables and on the rows named in the cross-tenant list below. Reached only by SET ROLE from aidar_migrator, to create those functions. |
| aidar_migrator | Yes | NOBYPASSRLS. Member of aidar_ddl and of aidar_ctx with SET and without INHERIT | Runs versioned migrations from CI or a trusted machine after SET ROLE to one of the two owners, so that everything it creates belongs to aidar_ddl or aidar_ctx. Never used by a Worker. |
| aidar_app | Yes | NOINHERIT, NOBYPASSRLS, owns nothing | The only role a Worker connects with. Subject to every policy. |
| aidar_export | Yes | NOBYPASSRLS, read-only | Recovery export. Reads through export views after its own begin_request with a service credential. |
| aidar_loader | Yes, during a rehearsal or the cutover only | NOBYPASSRLS, owns nothing | The offline transfer utility. May execute only the load functions of schema mig, after its own begin_request with a migration credential bound to one tenant and one import batch. Dropped with schema mig after cutover (TA ARC-08). |

Rules:

1. Enable and force row security on every tenant table. Because aidar_ddl has no BYPASSRLS, FORCE also binds the owner.
2. REVOKE EXECUTE FROM PUBLIC on every function at creation. Grant EXECUTE on api functions and on the section 05 entry points to aidar_app by name.
3. A SECURITY DEFINER function is owned by aidar_ctx, never by a role that can bypass row security, and sets search_path to pg_catalog plus its own schema.
4. Passwords are generated by the Neon reset-password path, never typed into SQL, because statement text is retained by pg_stat_statements. All queries are parameterized for the same reason.
5. A deployment check fails when aidar_app owns an object, when a tenant table lacks enabled and forced row security, or when the ownership assertion of rule 8 fails.
6. Names. No design role name ends in _owner or starts with neon_ or pg_, because the platform generates names of those forms. The design role names are aidar_ddl, aidar_ctx, aidar_migrator, aidar_app, aidar_export and aidar_loader, whatever the database is called.
7. The bootstrap fails closed. It runs in one transaction. A design role that does not exist is created with every attribute stated: NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS, and the LOGIN and INHERIT values of the table. A design role that already exists is compared with the table: rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolcanlogin, rolinherit, and the complete set of roles it belongs to, directly or through another role. It also compares who may SET ROLE to each design role: aidar_migrator to the two owners without login, and nobody to a login role. The ADMIN-only membership that PostgreSQL 16 and later give to the creating role is expected and carries no SET. Any difference raises an exception and the whole bootstrap rolls back. An existing role is never skipped and never altered in place.
8. Ownership assertion. At the end of the bootstrap, after every migration and at every release: every Aidar schema except ext, and every table, view, sequence, function and type in those schemas, is owned by aidar_ddl or aidar_ctx. Neither owner and no design login role has rolsuper or rolbypassrls, or a membership path to neon_superuser, pg_read_all_data or pg_write_all_data. Schema ext holds extension members only, no table and no SECURITY DEFINER function. A failure names the object and stops the release.

### Cross-tenant reach of aidar_ctx

| Object | Reach | Reason |
| --- | --- | --- |
| access.signing_key | SELECT | Sign and verify the request context |
| access.session, access.widget_grant, access.device_binding, access.client_grant and its tokens, ops.job lease columns | SELECT by verifier, UPDATE of last_used_at and lease columns | Resolve a credential before a tenant is known |
| access.account, access.identity, access.tenant, access.membership | SELECT, INSERT | First sign-in creates one private workspace |
| access.grant, access.subject | SELECT | Compute permitted subjects |
| ops.job | SELECT and UPDATE of lease columns, through one policy for aidar_ctx | Claim due work across tenants without reading business data |

No other table grants anything to aidar_ctx. It cannot read life, health, family, knowledge, source or report rows.

## 05 / Request context and row security

### Transaction shape

The Worker uses the Neon serverless driver over HTTP. One request sends one non-interactive transaction with two statements (TA ARC-11):

1. select access.begin_request(kind, verifier, route)
2. select api.some_operation(arguments)

Read operations run READ ONLY at REPEATABLE READ, so that one response is one snapshot. Write operations run at READ COMMITTED with explicit row locks. Settings made with set_config(name, value, true) end with the transaction, so a pooled connection carries nothing to the next request.

The Worker computes SHA-256 of the presented credential and sends only that verifier. The database never sees a raw credential.

### Context functions

```sql
create table access.signing_key (
  key_id     smallint primary key,
  secret     bytea not null,                 -- 32 random bytes from ext.gen_random_bytes
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

create function access.begin_request(p_kind text, p_verifier bytea, p_route text)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, access as $$
declare
  c jsonb;
  k access.signing_key;
  payload text;
begin
  c := access.resolve_credential(p_kind, p_verifier, p_route);
  if c is null then                          -- unknown, expired, revoked or not allowed on this route
    perform set_config('aidar.ctx', '', true);
    perform set_config('aidar.sig', '', true);
    return null;
  end if;
  select * into k from access.signing_key where retired_at is null order by key_id desc limit 1;
  c := c || jsonb_build_object(
         'kid', k.key_id,
         'pid', pg_backend_pid(),
         'xts', (extract(epoch from transaction_timestamp()) * 1000000)::bigint);
  payload := c::text;
  perform set_config('aidar.ctx', payload, true);
  perform set_config('aidar.sig',
          encode(ext.hmac(convert_to(payload, 'utf8'), k.secret, 'sha256'), 'hex'), true);
  return c - 'kid' - 'pid' - 'xts';
end $$;

create function access.ctx() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, access as $$
declare
  payload text := current_setting('aidar.ctx', true);
  sig     text := current_setting('aidar.sig', true);
  c jsonb;
  k bytea;
begin
  if coalesce(payload, '') = '' or coalesce(sig, '') = '' then return null; end if;
  begin c := payload::jsonb; exception when others then return null; end;
  select secret into k from access.signing_key where key_id = (c->>'kid')::smallint;
  if k is null
     or sig <> encode(ext.hmac(convert_to(payload, 'utf8'), k, 'sha256'), 'hex')
     or (c->>'pid')::int <> pg_backend_pid()
     or (c->>'xts')::bigint <> (extract(epoch from transaction_timestamp()) * 1000000)::bigint
  then return null; end if;
  return c;
end $$;

create function access.ctx_tenant() returns uuid language sql stable
  as $$ select (access.ctx()->>'tenant')::uuid $$;
create function access.ctx_allows(p_purpose text) returns boolean language sql stable
  as $$ select coalesce(access.ctx()->'purposes' ? p_purpose, false) $$;
create function access.ctx_subjects(p_purpose text) returns uuid[] language sql stable
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx()->'subjects'->p_purpose))::uuid[], '{}') $$;
create function access.ctx_spaces() returns uuid[] language sql stable
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx()->'spaces'))::uuid[], '{}') $$;
```

The context document holds tenant, actor, principal kind, client, purposes, permitted subjects per purpose, family spaces, grant epoch and expiry. It holds no name, mail address or label.

| Threat | Why it fails |
| --- | --- |
| The runtime role sets aidar.ctx to another tenant | It cannot produce the HMAC. access.signing_key grants nothing to aidar_app. |
| A context copied from an earlier transaction | The backend process ID and the transaction start time are inside the signed payload. |
| A pooled connection reused by another user | Both settings are transaction-local and are gone at commit. |
| A request with no begin_request | ctx_tenant() is null, and tenant_id = null is never true. |
| A stale grant | resolve_credential reads the current grant epoch on every request. A cached token never substitutes for it (TA MCP-04). |
| A leaked verifier table | The runtime role has no SELECT on credential tables. Exports exclude verifiers, so a restore re-issues every credential. |

Residual trust: the OpenID Connect ID token is validated in the Worker (TA IAM-01). access.complete_sign_in accepts the validated issuer and subject from the Worker and writes an audit row. This is the one place where the database trusts the Worker for identity.

### Policies

```sql
alter table life.obligation enable row level security;
alter table life.obligation force row level security;

create policy life_read on life.obligation for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('life.read')));
create policy life_insert on life.obligation for insert to aidar_app
  with check (tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('life.write')));

create policy health_read on health.lab_results for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and subject_id = any ((select access.ctx_subjects('health.read'))));
```

The scalar subquery form makes PostgreSQL evaluate each context function once per statement, not once per row.

| Access class | Tables | Policy predicate |
| --- | --- | --- |
| T | source, life, knowledge, report and ops tenant tables | tenant match and the purpose of the namespace, read or write |
| H | health tables, ops.run_log, ops.issues, ops.source_ledger | tenant match and subject in the permitted list for health.read or health.write |
| S | family tables | space_id in the permitted spaces. Writers also need the editor role of the space. |
| C | credential, signing and registry tables | No grant to aidar_app. Reached only through section 05 functions. |
| P | rebuildable projections | As T, H or S of their inputs. Never wider than the narrowest input. |

A widget credential carries the purpose life.count only, plus health.due_count for one subject when the user enabled the Health option. A device credential carries health.batch for one subject. Neither can satisfy any other policy.

## 06 / access

| Entity | Key and main columns | Class |
| --- | --- | --- |
| access.account | account_id, state, created_at, closed_at | C |
| access.identity | issuer, subject, account_id. Unique on issuer and subject. No mail address as identity. | C |
| access.tenant | tenant_id, owner_account_id, zone, locale, second_locale, currency, state | C |
| access.membership | tenant_id, account_id, role, state | C |
| access.subject | tenant_id, subject_id, kind, display_alias, managed_by_account_id, state. A subject is a person records are about, never a login. | T |
| access.grant | tenant_id, grant_id, grantee_account_id, subject_id, purpose, record_types, valid_from, valid_to, state, epoch | C, readable by its grantor and grantee through api functions |
| access.session | session_id, account_id, tenant_id, verifier, created_at, last_used_at, idle_expires_at, absolute_expires_at, revoked_at | C |
| access.connector | tenant_id, connector_id, provider, account_alias, scopes, encrypted_token_ref, state, epoch | T, token columns C |
| access.consent_event | tenant_id, consent_event_id, connector_id or client_grant_id, action, scopes, actor, occurred_at | T, append-only |
| access.widget_grant | tenant_id, widget_grant_id, account_id, verifier, fields, health_subject_id, session_id, grant_version, expires_at, revoked_at | C |
| access.device_binding | tenant_id, binding_id, subject_id, verifier, enabled_types, zone, grant_epoch, paired_session_id, expires_at, revoked_at | C |
| access.client_grant | tenant_id, client_grant_id, account_id, client_ref, client_name, scopes, epoch, created_at, revoked_at. Token verifiers sit in the helper table access.client_token. | C |

The grant epoch is one integer per tenant, raised by every change to a grant, membership, connector scope, meeting binding or closure. A context older than the current epoch is rebuilt, never reused.

access.client_token holds, per client grant, the verifiers that begin_request accepts. Under option A of Owner decision OD-A4 the authorization library keeps OAuth tokens in Workers KV and this table holds one binding credential per grant. Under option B it holds the access and refresh token verifiers themselves. No other table changes with that decision.

## 07 / Write contract and ops control records

```sql
create table ops.receipt (
  tenant_id     uuid not null,
  receipt_id    uuid not null default gen_random_uuid(),
  principal_kind text not null check (principal_kind in ('user','client','device','job','migration')),
  principal_id  uuid not null,
  operation     text not null,
  request_key   text not null,
  fingerprint   bytea not null,          -- SHA-256 of the canonical payload
  outcome       text not null check (outcome in ('committed','held')),
  result        jsonb not null,          -- IDs, row_version, disposition. Never the payload.
  run_id        uuid,
  committed_at  timestamptz not null default ops.clock_now(),
  primary key (tenant_id, receipt_id),
  unique (tenant_id, principal_id, operation, request_key)
);
```

| Step of TA section 06 | Database mechanism |
| --- | --- |
| Reserve the request key | INSERT into ops.receipt. A concurrent identical request blocks on the unique index until the first one commits or aborts. |
| Exact replay | The unique violation path reads the stored row. Equal fingerprint returns the stored result as a replay. |
| Same key, different content | Different fingerprint returns conflict and changes nothing. |
| Business identity | A unique index on the proven business key of each domain table, for example tenant, subject, domain, issuer, instance and term on life.event. Ambiguity creates a held intake row, never a merge. |
| Stale edit | UPDATE of the identity row WHERE row_version equals the expected value. Zero rows means conflict. |
| One transaction | Fact version, evidence link, receipt, audit, Daily Log entry, outbox row and tenant clock are written by one api function call. |
| Independent readback | A second request through a read function. The write function never returns the record as proof. |

| Entity | Key and main columns | Class |
| --- | --- | --- |
| ops.receipt | Above | T, append-only |
| ops.audit_event | tenant_id, audit_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code, occurred_at. Identifiers only, no values. | T, append-only |
| ops.outbox | tenant_id, outbox_id, kind, object reference, created_by_receipt, state | T |
| ops.job | tenant_id, job_id, kind, scope, due_at, state, attempt, lease_verifier, lease_generation, lease_expires_at, grant_epoch, error_class | T, lease columns C |
| ops.exception | tenant_id, exception_id, kind, object reference, first_seen, last_seen, state, next_action | T |
| ops.run | tenant_id, run_id, domain, kind, trigger, origin, slot_local_date, slot_local_time, zone, started_at, ended_at, status, coverage, rule_version, summary | T |
| ops.tenant_clock | tenant_id, change_seq, changed_at. One row per tenant, helper table. | T |

ops.tenant_clock.change_seq increases by one in every committed write transaction of the tenant. It is the version stamp of TA UI-04 and the committed ingestion sequence of TA 16A step 2. A poll compares one integer.

Jobs. The scheduled handler presents a service credential to ops.claim_jobs, a SECURITY DEFINER function that selects due rows with FOR UPDATE SKIP LOCKED, writes a new lease verifier, generation and expiry, and returns only job IDs and lease secrets. Each job then runs in its own transaction that starts with begin_request('job', lease verifier). The context is the tenant and scope stored on the job, checked against the current grant epoch. Completion compares lease_generation. A job never holds a transaction open across network I/O (TA JOB-01).

## 08 / source

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| source.connection | tenant_id, connection_id, connector_id, provider, account_alias, state | Account registry, TA 10A |
| source.drive_binding | connection_id, drive_ref, root_item_ref, policy_epoch, knowledge_enabled | Selected roots |
| source.scope_rule | drive_binding_id, kind include or exclude, target_ref, reason, effective_from | Exclusions win |
| source.folder_binding | tenant_id, folder_binding_id, logical_destination, subject_id, provider folder reference, state | Inbox destinations, TA 09 |
| source.drive_item | tenant_id, drive_item_id, connection_id, native_item_ref, kind, current_revision_id, removed_at | Unique on tenant, provider, account, drive and native item |
| source.item_revision | drive_item_id, revision_ref, size, digest, modified_at, name_label, observed_at | Unique on item and revision. Identity and revision stay apart. |
| source.filing | tenant_id, filing_id, item_revision_id, document_date and precision, service_code, domain_class, counterparty_contact_id, subject_id, title_label, event_id nullable, filed_at, legacy columns | One per filed revision. event_id only for a verified occurrence. |
| source.evidence | tenant_id, evidence_id, kind (item_revision, mail_reference, meeting_note_revision, user_statement, operator_readback), reference columns, observed_at, availability | availability is available, revoked, suppressed or unverified |
| source.locator | evidence_id, page, region or position, label | Never a text excerpt |
| source.intake | tenant_id, intake_id, folder_binding_id, item_revision_id, state, lease columns, page_coverage, held_reason | State machine of TA 11 |
| source.coverage | tenant_id, source reference, verified_through, gap intervals, last_check | Per source |
| source.source_event | tenant_id, source_event_id, connection_id, message_ref, attachment_ref, occurrence, event_id | Unique on tenant, account and message |
| source.projection_source | derived object kind and ID, evidence_id | Dependency list used by every derived record |
| source.scan_checkpoint | drive_binding_id, cursor, verified_at | Advanced only after verification |
| source.meeting_binding | tenant_id, meeting_binding_id, provider, workspace_ref, folder_ref or note_ref, epoch, earliest_accessible_date, last_verified_revision_at, state | TA 08B steps 1 and 5 |
| source.meeting_revision | meeting_binding_id, note_ref, revision_no, digest, meeting_start and zone, occurrence_event_id, occurrence_link_state, observed_at | Unique on binding, note and revision. No note text. |

Availability is the single switch for revocation. Revoking a connector, a binding, a folder or one note sets availability on the affected source.evidence rows in the same transaction that raises the grant epoch. Readers join availability, so denial is immediate and the asynchronous rebuild only removes projections (TA RET-08).

## 09 / life

| Entity | Key and main columns |
| --- | --- |
| life.event | tenant_id, event_id, subject_id, domain, kind, business key columns, current_version_id, row_version, state |
| life.event_version | event_id, version_no, fields, amount and currency, dates with precision, actor, reason, receipt_id, recorded_at |
| life.obligation | tenant_id, obligation_id, event_id, owner, due_at or due_date, state, waiting_on_contact_id, last_check, closure_evidence_id. One open row per verified obligation. |
| life.reminder | obligation_id or event_id, remind_on, lead_days, state |
| life.proposal | tenant_id, proposal_id, kind, target description, expected provider version, state, decided_by, decided_at |
| life.external_target | tenant_id, event_id, purpose, provider, provider_object_ref, intended_version. One active row per tenant, event, purpose and provider target. |
| life.effect | external_target_id, attempt_no, before_state, attempted_action, provider_readback, state, receipt_id |
| life.membership_plan, life.offer, life.reward_statement | Plans, offers and points statements with expiry lots |
| life.contract, life.invoice | Contracts and receivables with payment_state |
| life.contact, life.household | Contacts and household administration. Two people with the same name stay two rows until a reviewed merge. |
| life.vehicle, life.trip, life.expense, life.maintenance | Vehicle records |
| life.meeting_claim | tenant_id, claim_id, meeting_revision_id, kind decision or action, statement summary, owner, due date and precision, effective date, locator_id, state (proposed, confirmed, disputed, declined, superseded), row_version, outcome reference |

Home counts (BRD NUM-01 to NUM-03, fixture FX-HOME-0412). api.home computes every bucket at one instant in the selected zone and stores the permitted ID sets under one snapshot ID in report.projection. The attention total is the count of the distinct union:

```sql
select count(*) from (
  select object_id from bucket_overdue
  union select object_id from bucket_due_today
  union select object_id from bucket_waiting
  union select object_id from bucket_approval
  union select object_id from bucket_processing_failure
) u;
```

For the fixture the four membership buckets hold 7 memberships and the union holds 5 objects. GET /attention pages from the stored snapshot, so a drill-down returns exactly the set that was counted. Overdue, due today and missed slots are computed from stored dates at read time and need no timer (TA JOB-07).

## 10 / Two-clock knowledge model

### Tables

```sql
create table knowledge.typed_edge (
  tenant_id     uuid not null,
  edge_id       uuid not null default gen_random_uuid(),
  from_node_id  uuid not null,
  predicate     text not null,               -- controlled vocabulary, for example weekly_review_day
  single_valued boolean not null,
  to_node_id    uuid,                        -- set for a relation between two nodes
  rejection_key text,                        -- survives rebuilds and renames (TA KG-02)
  primary key (tenant_id, edge_id),
  unique (tenant_id, edge_id, single_valued),
  foreign key (tenant_id, from_node_id) references knowledge.node (tenant_id, node_id)
);
create unique index typed_edge_fact_key on knowledge.typed_edge
  (tenant_id, from_node_id, predicate) where single_valued;

create table knowledge.edge_version (
  tenant_id           uuid not null,
  edge_version_id     uuid not null default gen_random_uuid(),
  edge_id             uuid not null,
  single_valued       boolean not null,
  state               text not null check (state in ('proposed','confirmed','disputed','declined')),
  value_text          text,                  -- original wording, for example Friday
  value_norm          jsonb,                 -- normalized value
  object_node_id      uuid,
  polarity            boolean not null default true,
  valid_from          timestamptz,
  valid_from_state    text not null default 'known'
                      check (valid_from_state in ('known','unbounded','unknown')),
  valid_to            timestamptz,
  valid_to_state      text not null default 'open'
                      check (valid_to_state in ('known','open','unknown')),
  valid_precision     text not null default 'day'
                      check (valid_precision in ('instant','day','month','year')),
  recorded_at         timestamptz not null,
  superseded_at       timestamptz,
  written_by_decision uuid,                  -- null for an original recording
  closed_by_decision  uuid,                  -- the decision whose transaction set superseded_at
  source_observed_at  timestamptz,           -- source time, never used as knowledge time
  actor_id            uuid not null,
  rule_version        text not null,
  grant_epoch         integer not null,
  receipt_id          uuid not null,
  primary key (tenant_id, edge_version_id),
  foreign key (tenant_id, edge_id, single_valued)
    references knowledge.typed_edge (tenant_id, edge_id, single_valued),
  check ((valid_from_state = 'known') = (valid_from is not null)),
  check ((valid_to_state = 'known') = (valid_to is not null)),
  check (valid_from is null or valid_to is null or valid_from < valid_to),
  check (superseded_at is null or recorded_at < superseded_at),
  constraint one_confirmed_value_per_instant exclude using gist (
    tenant_id with =,
    edge_id   with =,
    tstzrange(valid_from, valid_to, '[)')         with &&,
    tstzrange(recorded_at, superseded_at, '[)')   with &&
  ) where (single_valued and state = 'confirmed'
           and valid_from_state <> 'unknown' and valid_to_state <> 'unknown')
);
```

| Entity | Role |
| --- | --- |
| knowledge.node, knowledge.node_version | Scoped stable entity and its two-clock attribute versions, with reviewed aliases |
| knowledge.typed_edge | Fact identity: entity, predicate and cardinality. One directed edge serves both link and backlink. |
| knowledge.edge_version | One two-clock version of a fact. The only column that may be updated is superseded_at together with closed_by_decision, once, from null. |
| knowledge.edge_basis | edge_version_id or decision_id, evidence_id, role supports or contradicts |
| knowledge.decision | tenant_id, decision_id, kind, actor, decided_at, expected_version_id, reason, receipt_id |

The exclusion constraint makes it impossible to store two confirmed values of a single-valued fact that are both effective at one instant and both believed at one instant. It needs the btree_gist extension. Versions with an unknown bound stay outside the constraint and outside exact answers, and are returned as indeterminate (TA 14D step 4).

### Correction transaction

knowledge.confirm_correction runs TA 14D step 3 in one function call:

1. Lock the knowledge.typed_edge row FOR UPDATE.
2. Read T := ops.clock_now() once, after the lock is held. In production this is clock_timestamp(). Every row written by this call uses T. Knowledge time is therefore strictly increasing per fact, even when an older transaction commits later. The transaction start time is not used, because a transaction that started earlier and obtained the lock later would write a superseded_at before the recorded_at of the row it closes.
3. Compare the expected current version and the grant epoch. A mismatch returns conflict.
4. Set superseded_at = T and closed_by_decision on each confirmed, current version whose effective interval overlaps the corrected interval.
5. Insert the retained earlier segment, the retained later segment when the correction has an end, and the replacement, all with recorded_at = T and written_by_decision.
6. Insert the decision, its basis rows, the receipt, audit and Daily Log entries, the outbox row for projection invalidation, and raise the tenant clock.

No effective bound of an existing row is edited. Half-open intervals on both clocks leave no gap and no overlap at T.

### Visibility and the single resolver

```sql
create view knowledge.edge_version_visible
with (security_invoker = true, security_barrier = true) as
select ev.*,
       case when cd.usable then ev.superseded_at end as visible_superseded_at
from knowledge.edge_version ev
left join knowledge.decision_usable wd
       on wd.tenant_id = ev.tenant_id and wd.decision_id = ev.written_by_decision
left join knowledge.decision_usable cd
       on cd.tenant_id = ev.tenant_id and cd.decision_id = ev.closed_by_decision
where (ev.written_by_decision is null or wd.usable)
  and exists (select 1
              from knowledge.edge_basis b
              join source.evidence e
                on e.tenant_id = b.tenant_id and e.evidence_id = b.evidence_id
              where b.tenant_id = ev.tenant_id
                and b.edge_version_id = ev.edge_version_id
                and b.role = 'supports'
                and e.availability = 'available');

create function knowledge.resolve(p_edge uuid, p_effective_at timestamptz, p_known_at timestamptz)
returns setof knowledge.edge_version_visible language sql stable as $$
  select *
  from knowledge.edge_version_visible v
  where v.edge_id = p_edge
    and v.state = 'confirmed'
    and v.valid_from_state <> 'unknown' and v.valid_to_state <> 'unknown'
    and coalesce(v.valid_from, '-infinity') <= p_effective_at
    and p_effective_at < coalesce(v.valid_to, 'infinity')
    and v.recorded_at <= p_known_at
    and p_known_at < coalesce(v.visible_superseded_at, 'infinity')
$$;
```

knowledge.decision_usable is a view that marks a decision usable when at least one of its supporting evidence rows is available. The confirmation by the user is the decision, not evidence for it.

Rules:

1. POST /api/v1/knowledge/history, the Wiki, the Meeting Brief, the Daily Log and the MCP tools all call knowledge.resolve. No second implementation exists (TA 14D step 5).
2. Omitted clocks are resolved once at request start to the statement snapshot time.
3. Support returned with an answer lists only available evidence.
4. The resolver never writes and never replays an effect.
5. A frozen artifact, such as a Morning Brief edition, is a stored immutable row. It is never recomputed from the resolver, so a later correction cannot change it.
6. An answer for a known_at instant is final once every transaction that started before that instant has ended. With single-request transactions this window is milliseconds. The acceptance tests query at least one second away from a transaction.

### Northwind fixture, FX-NORTHWIND

Zone America/Toronto, UTC−05:00. T1 = 1 February 2027 09:00. T2 = 12 February 2027 16:20. Fact key: workspace WS-A, entity ENT-NORTHWIND, predicate weekly_review_day, single-valued.

| Row | value_text | valid_from | valid_to | recorded_at | superseded_at | written_by | closed_by | Supports |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NW-V1 | Friday | 1 Feb 00:00 | open | T1 | T2 | none | NW-D1 | NW-S1 |
| NW-V2 | Friday | 1 Feb 00:00 | 8 Feb 00:00 | T2 | current | NW-D1 | none | NW-S1 |
| NW-V3 | Monday | 8 Feb 00:00 | open | T2 | current | NW-D1 | none | NW-S2, NW-D1 |

The exclusion constraint accepts these rows: NW-V1 and NW-V2 overlap in effective time but not in knowledge time, and NW-V2 and NW-V3 share knowledge time but not effective time.

| effective_at | known_at | Rows that satisfy both predicates | Answer |
| --- | --- | --- | --- |
| 9 Feb 12:00 | 11 Feb 12:00 | NW-V1 | Friday |
| 9 Feb 12:00 | 13 Feb 12:00 | NW-V3 | Monday |
| 5 Feb 12:00 | 13 Feb 12:00 | NW-V2 | Friday |
| 8 Feb 00:00 | 13 Feb 12:00 | NW-V3 | Monday, inclusive start |
| 7 Feb 23:59:59 | 13 Feb 12:00 | NW-V2 | Friday, exclusive end |
| 9 Feb 12:00 | 12 Feb 12:00 | NW-V1 | Friday, before the transaction |
| 9 Feb 12:00 | 12 Feb 16:20:00 | NW-V3 | Monday, inclusive recording |
| 31 Jan 12:00 | 13 Feb 12:00 | none | Not recorded |

Side effects of T2: one knowledge.decision row, one ops.receipt row, no change to any report.brief row, no change to any calendar occurrence, one life.proposal row in state proposed for the series move, and no life.obligation row.

Variant note_revoked_no_independent_support. Revocation sets availability = revoked on NW-S2. NW-D1 then has no available support and is not usable. NW-V2 and NW-V3 leave the view because their writing decision is not usable. NW-V1 stays, and its visible_superseded_at is null because its closing decision is not usable. The visible history is one open Friday row recorded at T1, which is the fixture row NW-R1, and all three BRD queries return Friday. No interval is truncated and no row count changes shape.

Variant independent_evidence. NW-D1 also has basis NW-S3. After NW-S2 is revoked, NW-D1 remains usable through NW-S3, the history is unchanged and the support list shows NW-S3 only.

Restore. A backup taken before a revocation still marks NW-S2 available. The restore procedure applies the revocation journal and re-verifies source bindings before the application role is enabled (Migration, Recovery and Test Approach, section 06).

## 11 / Wiki, memory and search

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| knowledge.wiki_subject | tenant_id, wiki_subject_id, kind, canonical node_id, aliases, locale | Deterministic alias resolution where unique |
| knowledge.wiki_authored_section | wiki_subject_id, section_id, author_account_id, revision_no, text, row_version | User prose only. Immutable revisions. Never used as evidence. |
| knowledge.wiki_evidence | wiki_subject_id, edge_version_id or fact revision, relation, grant_epoch | Pointers. Dates come from the version row through the resolver. |
| knowledge.case, knowledge.case_link | Case and ordered evidence IDs, relation, decision and version | Rejected links survive rebuilds |
| knowledge.important_memory, knowledge.experience, knowledge.memory_entry | Statement, conditions, validity interval, review date, retention class, state, generation | Recall entries are projections |
| knowledge.issue | issue_key, kind, first_seen, last_seen, state, supporting event IDs | Knowledge Health |
| knowledge.suppression | scope, key, reason, epoch, expiry | Minimal record of a rejection or forget. Applied before any rebuild and before any restore opens. |
| knowledge.search_document | object kind and ID, version, visibility keys, language, descriptor text, tsvector, trigram source | Allowlisted descriptors only (TA RET-01, RET-03) |
| knowledge.vector | object version, field policy, model_generation, input_hash, embedding vector(384) | Disposable. Owner-scoped. Exact distance over the permitted candidate set, no global index (TA RET-04). |

The Wiki page is computed. It stores no page text. A historical date in a Wiki request selects versions through knowledge.resolve under today's access.

## 12 / health

### Version chain of the inherited records

Every health table bound to a Mapping row carries the same control columns: tenant_id, subject_id, a UUID key, legacy_instance, legacy_id, row_version, superseded_by, dedup_key, primary_source_id, verification_status, recorded_at and run_id. A row is never updated. A correction inserts the next row_version and sets superseded_by on the earlier row through the one permitted column update. The current row is the one with superseded_by null. Unique on tenant, subject, legacy_instance, legacy_id and row_version.

The business columns of each table follow the reference headers of its Mapping row. The transfer utility treats those headers as a reference, not as an import allowlist.

### Examination chain (TA 13F, BRD EXAM-01 and EXAM-02, fixture FX-EXAM)

| Entity | Parent | Key and main columns |
| --- | --- | --- |
| health.encounters | subject | Visit, optional for an examination |
| health.examination | subject, optional encounter | examination_id, kind, performed date and precision, collected_at, facility organization, original exam reference, identity_state verified or ambiguous |
| health.diagnostic_reports | examination | Report identity: issuing organization, report or accession reference, current_revision_id |
| health.report_revision | diagnostic report | revision_no, status preliminary, final, corrected, amended or cancelled, issued_at, item_revision_id, supersedes_revision_id, declared_row_count |
| health.panel | report revision | panel_id, original_heading, normalized_panel_code, display_order |
| health.lab_results | report revision, optional panel | seq, test label as printed, normalized_test_id, value_text, value_num, comparator, unit_original, reference low, high and text, flag as printed, interpretation_class, method, specimen, result_status, locator_id |
| health.observations | report revision or encounter | Non-laboratory observations with the same value columns |
| source.locator | evidence | Page and position of each row |

Rules held by constraints and functions:

1. Two examinations on one date are two rows. Nothing merges by date.
2. A result row belongs to exactly one report revision. A corrected revision is a new revision with its own rows. The display follows current_revision_id, and the earlier rows stay.
3. panel_id is null when the report gives no group, or when identity_state is ambiguous.
4. api.exam returns every row of the current revision with a count that must equal the number of rows returned across all pages, and reports declared_row_count beside it.
5. api.result_history selects by normalized_test_id, subject, specimen, method and comparison class, and returns value_text beside any converted value with the conversion rule.
6. A limit result such as "< 0.5" stores comparator and value_num separately. A missing value is null with result_status. A qualitative or text result has value_text only.

### Medical review (TA 13A and 13B)

| Entity | Key and main columns |
| --- | --- |
| health.review | tenant_id, subject_id, review_id, mode, locale, cutoff, policy_version, manifest (evidence IDs and revisions), manifest_hash, state, supersedes_review_id, request receipt |
| health.review_result | review_id, section_code MR-01 to MR-12, version_no, content class, structured content, source references, stale flag, returned_by client grant, receipt_id |

A review never writes to a clinical table. Cancelling sets the state and rejects late results by lease generation.

### Apple Health (TA 13E)

| Entity | Key and main columns |
| --- | --- |
| access.device_binding | Section 06 |
| health.sync_slot | binding_id, slot_local_time, grace_minutes, days, policy_version, valid_from, valid_to. A definition row, not one row per day. |
| health.health_batch | tenant_id, subject_id, binding_id, batch_id, request_key, content_digest, window_start, window_end, zone, device_time, slot_local_date, slot_local_time, lock_state, item_count, state accepted, duplicate, held or rejected, coverage_through, receipt_id |
| health.health_sample | subject_id, binding_id, metric, sample_key, revision_no, value, unit_original, start_at, end_at, origin, content_digest, batch_id, superseded_by. Unique on subject, binding, metric, sample_key and revision_no. |
| health.health_period | subject_id, binding_id, metric, origin, grain, zone, period_start, period_end, revision_no, value, unit_original, content_digest, batch_id. Unique on those identity columns and revision_no. |

Expected uploads are computed at read time: the local dates in the requested range crossed with the slot definitions valid on each date, converted with the binding zone, then compared with accepted batches. This handles daylight saving changes without stored instances and without a timer. Same content digest returns the earlier receipt. Changed content inserts the next revision. A batch whose base revision is older than the stored one is rejected. Samples and period snapshots of one metric are never added together.

## 13 / family

| Entity | Key and main columns |
| --- | --- |
| family.shared_space | space_id, label, owner_tenant_id, shared folder reference, state |
| family.visibility | space_id, account_id, role viewer or editor, valid_from, valid_to, grant source. The effective access projection of TA IAM-05. |
| family.family_members | space_id, member_id, alias, kind, optional contributing tenant and subject reference, partial birth and death dates, status, consent basis and scope, control columns |
| family.family_relationships | space_id, relationship_id, from_member_id, to_member_id, type, biological status, basis, effective dates, control columns |
| family.family_medical_history | space_id, history_id, member_id, condition text and code, onset and diagnosis fields, status, evidence class, contributed_by_member_id, control columns |
| family.family_change_log | space_id, change_id, target table and ID, change type, field, prior value reference, new value, basis, requested_by_member_id, written_by_instance, control columns |

Family rows are keyed by space, not by one tenant, because a space joins accounts with separate private workspaces. A family row never holds a foreign key into a private health table. The link from a member to a private subject is a reference that only the contributing tenant can resolve. A reader of the space sees the shared summary and nothing else, which is the expected result for user U-A2 in fixture FX-TENANTS.

## 14 / report and remaining ops records

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| report.brief | tenant_id, subject scope, local_date, edition, cutoff, author client grant, state. Unique on tenant, scope and local_date. | One original per person and local date |
| report.brief_section | brief_id, section_code MB-01 to MB-12, ordinal, immutable text, source manifest | Append-only |
| report.delivery | brief_id, stage requested, accepted, delivered, archived or verified, evidence reference, occurred_at | One Watch closure row at most |
| report.daily_log | tenant_id, subject_id, event_id, material revision, change_type, occurred_at, recorded_at, business_date, zone, actor, provenance, certainty, supersedes, next_step | Unique on tenant, subject, event, revision and change type |
| report.projection | tenant_id, kind, scope key, snapshot_id, generation, content, built_from change_seq, built_at | Home snapshot sets, statistics, widget counters |
| report.projection_history | projection kind, generation, built_at, counts, validation result | Refresh history |
| report.* views | Named health, family and statistics views of the register | Views or rebuildable tables. Never a second copy of a fact. |
| ops.rules, ops.local_rules, ops.config | Live rules, member rules and settings with version rows | |
| ops.version_history, ops.permission_history | Inherited histories | Append-only |
| ops.run_log | run_id, subject_id, platform, request, files seen, done, duplicate, hold, partial, error, views updated, summary, next step | Health run detail, class H |
| ops.source_ledger, ops.issues | Inherited health source ledger and issue ledger | Class H |
| ops.usage_bucket | bucket_start, route class, requests, database round trips, bytes out, cold starts | No tenant data. Rolled up daily. |
| ops.capability | capability key, audience owner or public, status, evidence class, checked_at, source reference | Mirrors the Capability and Cost Matrix |

Two helper tables support recovery: ops.export_cursor holds the last exported change sequence per table, and ops.revocation_journal is an append-only list of revocations, suppressions and forget requests that every export includes in full.

## 15 / Indexes and storage budget

Index rules: every foreign key has an index that starts with tenant_id. Current-version lookups use a partial index WHERE superseded_at IS NULL or WHERE superseded_by IS NULL. The two-clock table has one index on tenant, edge and recorded_at besides the exclusion index. Search uses GIN on tsvector and a trigram GIN index on the descriptor. No vector index at pilot scale. An index is added only after a plan on representative data shows the need (TA 14D step 6).

The Free plan stores 1 GB per project. The estimate below is an estimate from assumed row counts, not a measurement. Step MG-03 measures the rehearsal load.

| Group | Assumed rows at pilot scale | Estimated size with indexes |
| --- | --- | --- |
| life, source and filing records | 60,000 rows and versions | 60 MB |
| health clinical and examination rows | 80,000 rows and versions | 80 MB |
| Apple Health periods and samples, three years | 150,000 rows | 45 MB |
| knowledge nodes, edges, versions and basis | 120,000 rows | 70 MB |
| search documents and vectors, 20,000 vectors of 384 dimensions | 40,000 rows | 70 MB |
| receipts, audit, Daily Log, runs, outbox | 300,000 rows a year | 110 MB in the first year |
| Total, first year | | About 435 MB |

These estimates sit inside the budget lines of TA EDGE-08, which reserve 200 MB of headroom. Controls: warn at 60% and stop optional projections at 80% of the plan limit. Sample-level Apple Health upload stays off by default. Audit and receipt rows older than the retention period move to the encrypted export and leave the database. Vectors are disposable and are the first item dropped.

## 16 / Migration order and rebuild rules

| Order | Migration set | Content |
| --- | --- | --- |
| 1 | Bootstrap, run once by the project default owner, fail-closed (section 04, rules 7 and 8) | Schema ext and the extensions in it: pgcrypto, btree_gist, pg_trgm, vector. Roles of section 04. The right for aidar_ddl to create schemas in the database. The Aidar schemas are then created by aidar_migrator after SET ROLE aidar_ddl. |
| 2 | access and ops control | Credentials, signing key, context functions, receipts, audit, jobs, tenant clock |
| 3 | source, life | Evidence, intake, filing, events, obligations, proposals |
| 4 | knowledge | Nodes, two-clock tables, resolver, decisions |
| 5 | health, family | Version chain, examination chain, Apple Health, family space |
| 6 | report and projections | Brief, Daily Log, projections, search documents |

Schema mig holds the one-time load functions and the batch and page checkpoints of the transfer utility. Only these functions can write an original recording time and origin migration. The schema is created for a rehearsal or the cutover and dropped afterwards (Migration, Recovery and Test Approach, section 04).

Migrations are forward-only SQL files with a recorded checksum. A change to a policy or to a section 05 function ships with its denial test. Projections, search documents, vectors and Wiki evidence pointers are rebuilt from facts, references and decisions into a new generation, validated against counts and denied fixtures, then switched in one transaction (TA RET-08). A rebuild never replays a business write, runs a medical review or raises an alert.

## 17 / Verification

All rows are NOT_RUN. Simulation, real provider, unattended and physical-device evidence stay separate.

| Check | Fixture | Step |
| --- | --- | --- |
| Forged aidar.ctx, missing begin_request, reused pooled connection, context copied across transactions: zero rows each | FX-TENANTS | F-03 |
| No design role and no owner of an Aidar object can bypass row security (section 04, rule 8). aidar_app owns nothing. Every tenant table is forced. | none | F-03 |
| Bootstrap against a database where a design role name already exists with other attributes, and against a database whose platform owner is named after it: the bootstrap aborts in the first case and creates nothing, and in both cases no Aidar object is owned by the platform owner | none | F-03, repeated on Neon in CP-02 |
| U-A1 and U-B1 see no row, count, suggestion or name of each other through SQL, API, MCP and jobs | FX-TENANTS | W-02 to W-04 |
| Replay returns the stored receipt. Same key with different content returns conflict. Two concurrent first submissions create one event. | FX-RENEWAL | W-02 |
| Attention union 5 from 7 memberships, and the drill-down returns the counted set | FX-HOME-0412 | W-02 |
| Eight history queries, exclusion constraint rejects an overlapping confirmed version, both revocation variants | FX-NORTHWIND | W-06 |
| Concurrent corrections of one fact: one commits, the other receives conflict, knowledge time increases | FX-TWO-CLOCK-CONFLICT when published | W-06 |
| Examination row count equals returned rows. Corrected revision supersedes display and keeps earlier rows. Second person denied. | FX-EXAM | W-02, OP-02 |
| Same batch digest returns the earlier receipt. Slot expectation across a daylight saving change. | FX-AHL when published | OP-06 |
| Family editor sees shared summaries only | FX-TENANTS | OP-07 |
| Rehearsal load size against section 15 | private rehearsal data | MG-03 |

## 18 / Open points

| Item | Question | Owner |
| --- | --- | --- |
| DD-O1 | A frozen Morning Brief section that rests only on evidence revoked later: withhold it at read time with a neutral marker, or keep the frozen text. The first reveals that something was withdrawn, the second keeps restricted content. This file assumes the first. | Requirements track, as a DIS item against BRD TKG-06 and BRIEF-01 |
| DD-O2 | Audit rows that reference revoked evidence are kept for integrity checks and hidden from the Activity surface and from user exports. Confirm the retention period. | Requirements track |
| DD-O3 | Primary key generation. Settled: PostgreSQL 18 has a built-in uuidv7() function, which gives time-ordered keys. Step F-03 confirms it on both adapters. | Development |
| DD-O4 | PostgreSQL and extension versions. Reported by step CP-02 on the Neon test project on 30 December 2026: PostgreSQL 18.7, btree_gist 1.8, pgcrypto 1.4, pg_trgm 1.6, pgvector 0.8.7. The local container is pinned to PostgreSQL 18 in step F-01. Recheck when the production project is created. | Development |
| DD-O5 | How a login role created with SQL receives its password without the clear text appearing in statement statistics (rule 4 of section 04). Confirm that the platform's reset-password path applies to roles created with SQL. If it does not, set the password with a client command that sends only the SCRAM verifier. | Development, steps F-03 and CP-02 |
