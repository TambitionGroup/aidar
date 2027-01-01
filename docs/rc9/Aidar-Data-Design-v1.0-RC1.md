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

Platform facts used here were read on 30 December 2026 from the Neon documentation: role classes and BYPASSRLS (neon.com/docs/manage/roles), the serverless driver transaction function, and the btree_gist, pgcrypto, pg_trgm and pgvector extension pages. They are published statements, not tested ones. Step F-03 of the Development Plan tests them. Step CP-02 ran a first probe on the Neon test project on 30 December 2026. Its findings are applied in section 04 and recorded in section 18. The independent review of 30 December 2026 (round 1) found seven blocking defects. Their fixes are in sections 04, 05, 10, 12 and 14, and the SQL shown for them was run on a local PostgreSQL 16 instance before it was written here. That is a self-check by the author, not acceptance evidence. The target is PostgreSQL 18 and step F-03 repeats every check.

## 02 / Entity register decisions

The architecture track owns the physical design. An entity ID namespace.record of AIDAR-IDS-1.0-RC9 section 06 is also the table name, with no translation layer. A helper table that no requirement, mapping row, test or fixture names may exist here without a register entry.

### Provisional names

| Entity ID | Decision | Note |
| --- | --- | --- |
| access.widget_grant | CONFIRMED | Read-only display grant, TA 15B |
| access.device_binding | CONFIRMED | Stays in access because it is a credential. The earlier RC7 draft listed it under health. |
| source.meeting_revision | CONFIRMED | No separate meeting namespace |
| life.meeting_claim | CONFIRMED | Holds the review state. No separate claim_review or occurrence_link record. The answers stand in life.claim_decision. |
| health.examination, health.report_revision, health.panel | CONFIRMED | Section 12 fixes how they join the Mapping records |
| health.review, health.review_result | CONFIRMED | review is one request with a pinned evidence manifest. review_result is one returned section per row, MR-01 to MR-12. |

### Names the architecture adds

| Entity ID | Meaning | Needed by |
| --- | --- | --- |
| access.client_grant | One authorization of one external AI client by one user, with tool scopes, one list of people per health scope and epoch | TA MCP-04, IAM-07 |
| access.client_request | The answer that a person gave to one request of an AI client, so that a request is answered once | TA MCP-04 |
| access.writer_role | The one client that writes for a function of one account | TA MCP-03 |
| source.meeting_binding | Authorized meeting workspace, folder or note scope with its own epoch | TA 08B step 1 |
| source.filing | One filed document revision: classification, document date, service, counterparty and optional business event | Naming note 3 |
| health.sync_slot | Expected local upload slots and grace interval of one device binding | TA 13E steps 1 and 5 |
| health.health_batch | One accepted, duplicate, held or rejected upload batch and its coverage | TA 13E steps 3 to 5 |
| ops.usage_bucket | Internal usage ledger in five-minute buckets | TA OPS-05 |
| ops.capability | Capability register row with status, evidence class and date | BRD COST-05, Capability and Cost Matrix |
| life.urgent_notice, life.urgent_notice_event | A notice that a source marked as urgent, and its append-only history | BRD MED-07, DOM-09, AMI-06 |
| health.absence_statement | A dated statement by a person or a source that nothing is known in one field, for example no known allergies | BRD OPH-12, VISIT-02 |
| life.proposal_revision, life.proposal_item, life.proposal_decision | The immutable revisions of a proposal, the items of a list, and every decision on them | BRD ACT-04, ACT-09, ACT-11 |
| life.event_evidence | What one message, file or statement says about one event: its role, amount and place in the order of the sources | TA 07A, API 05B comparison |
| life.effect_check | A read at the provider that says whether an unconfirmed change was written | BRD ACT-04 |
| life.claim_decision | Every answer to a meeting claim, with deferral and undo | BRD MTG-07 |
| life.odometer_reading | One dated reading of one vehicle with its evidence | BRD DOM-08 |
| life.record_version | Every version of a record that a person entered or an open item, with its correction, withdrawal or change of state | BRD LOG-02, DATE-01, DOM-08, ACT-01 |
| health.topic, health.question_sheet | A tracking topic with merge and stop, and a question sheet with the person's own items | BRD CARE-04, CARE-05 |
| health.interaction_check | A dated check of the medicines of one person against a named source, made by somebody else and recorded here | BRD MED-03, AMI-10 |
| health.tracked_test | A test that a person added to the tracked ones | BRD OPH-10 |
| health.topic_page | The editions of the page of a topic: the records on it, and the text of an assistant | BRD CARE-01, CARE-05 |
| health.report_edition | A dated report, a summary, a translation or a combined review that a person kept: the records with their versions, and the text of an assistant | BRD CARE-01, CARE-04 |
| report.kept_edition | A report of one service, vehicle or case, or an analysis from a conversation, that a person kept. Never about health. | BRD KNOW-07, STAT-01 |
| knowledge.pin | A record that one account keeps at the top of its own lists | BRD MEM-04 |
| health.family_exclusion | What a member keeps out of the shared family record. Private to that member. | BRD FAM-02 |
| family.join_link | A link for one use with which one person enters a family space | BRD FAM-01 |
| source.read_request | One press on a mail button and what became of it | BRD MAIL-02, OD-A11 |
| source.upload | One upload from the browser to an Inbox folder, as long as it is open | TA 09 Browser entry |
| access.operator_task | The external task of a person that a press starts, with its encrypted token | OD-A11 |
| access.export_request, access.closure_request | State of a personal export and of an account closure | BRD PUB-02 |

### Names registered by the requirements track in RC9

Six names were registered as provisional (register item GAP-017). All six are confirmed.

| Entity ID | Decision | Kind and key | Recovery export |
| --- | --- | --- | --- |
| life.vehicle_notice | CONFIRMED | Table. Unique on tenant and notice key. The notice key is vehicle, component or event, status, threshold and source revision, so the same notice is raised once. Columns: kind (VOC-24), check level model or vehicle, checked_at, vehicle_status (unverified until a dated confirmation, then not_affected, affected_not_repaired or affected_repaired, section 09, Urgent notices, rule 10), reason raised, evidence_id, duplicate_suppression verified or unverified. | exported |
| report.monitor_result | CONFIRMED | Table, append-only. One dated observation of an active monitor or public web source: rule ID in ops.rules, observed_at, public source address, published value or status, raw count with a separate empty marker, coverage, evidence_only, lead_only. The level is stored only when the source published one. For a financial product it also holds the result of the limit check in section 14. | exported, because a past observation cannot be read again |
| report.period_summary | CONFIRMED | Table. Unique on tenant, subject, period kind (week, month, year, march_review), period start, edition and marker (section 05, When a marker is set later, rule 9), so one summary never mixes health with other content. Sections and the daily originals cited. A new edition is a new row. A summary never changes a daily original and is never evidence for a fact. | exported |
| report.notes_export | CONFIRMED | Register of generated linked notes: note kind, note key, generation, digest, built_at, match status against the authority. It holds no note text. The text is rendered on request from permitted facts and carries the label derived copy. | rebuilt |
| report.trip_summary | CONFIRMED | View over life.trip, per vehicle and period, security_invoker | rebuilt |
| report.vehicle_dashboard | CONFIRMED | View over the vehicle ledgers, maintenance and notices, security_invoker | rebuilt |

Monitors and active live requirements are rows of ops.rules with type monitor or live_requirement. That settles item N14 of the review log.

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
| Schemas | access, source, life, health, family, knowledge, report, ops hold data. api holds functions only. ext holds extensions. mig exists only during a migration rehearsal or the cutover, and rst only during an authorized restore (section 16). public is empty and unused, and PUBLIC holds no CREATE right on it. |
| Keys | Every row has a UUID key generated in the database. Every private table carries tenant_id and uses it as the first column of the primary key, of every unique constraint and of every foreign key (TA IAM-04). |
| Original IDs | legacy_system, legacy_instance and legacy_id keep an original identifier under its namespace (TA DB-01). Crosswalk tables are private and never exported to the repository. |
| Instants | timestamptz in UTC, plus source_zone as an IANA name and local_date where the source gave one. |
| Dates | A date-only fact is a date column. It never receives a time. Partial dates use date_value with date_precision of day, month, year or unknown. |
| Money | amount numeric(18,4) with currency char(3) and an explicit payment_state. No aggregate across currencies without a stored dated conversion (TA DB-02). |
| Laboratory values | value_text keeps the original wording. value_num, comparator, unit_original, reference fields and interpretation_class are separate columns. Null means unknown. |
| Versions | An object has one identity row and immutable version rows. The identity row holds current_version_id and row_version. An update compares row_version (TA DB-03). |
| Append-only | Version, evidence, receipt, audit and log tables grant INSERT and SELECT only. No UPDATE or DELETE privilege exists for the runtime role on them. Only a closure deletes such rows, through aidar_eraser (section 06). The marker columns are the one thing that can change in such a row later, and only through the two functions of aidar_marker (section 05, When a marker is set later). |
| Content | No mail body, document body, OCR text, transcript, MIME payload or credential text in any column (TA DB-04). A text column holds a business summary written for Aidar or an original label. |
| Government identifiers | No column for a SIN or any other government ID number. Validation rejects a value that matches a known pattern in free-text business fields. |
| Enumerations | text with a CHECK constraint, so that a new value is one migration and no type lock. |
| Health marker | Every class T root table has the column health_subject_id. Null means that the row holds no health content. A value names the subject whose health the row concerns, and the row is then readable only with health access to that subject (section 05). A second column health_also (uuid[], null in almost every row) names further persons when the marker of one of them came later. The row is then readable only with health access to all of them. Wherever this design says marker, it means both columns: a row that is made from a marked row takes both, and two markers are the same only when both columns name the same persons. A CHECK constraint refuses health_also without health_subject_id, an empty list, and a person who stands in both. aidar_app has no UPDATE right on either column. |
| Change stamp | Every exported table has the column row_xid of type xid8. A trigger sets it to pg_current_xact_id() on every insert and every update. A second trigger writes one ops.tombstone row for every delete. The recovery export reads both (section 14). |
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
| aidar_migrator | Yes | NOBYPASSRLS. Member of aidar_ddl, aidar_ctx, aidar_census, aidar_marker, aidar_eraser and aidar_closer with SET and without INHERIT | Runs versioned migrations from CI or a trusted machine after SET ROLE to one of the owners, so that everything it creates belongs to aidar_ddl or aidar_ctx, or is one of the functions of aidar_census, aidar_marker, aidar_eraser or aidar_closer. Never used by a Worker. |
| aidar_app | Yes | NOINHERIT, NOBYPASSRLS, owns nothing | The only role a Worker connects with. Subject to every policy. |
| aidar_export | Yes | NOINHERIT, NOBYPASSRLS, read-only, owns nothing | Recovery export. Holds SELECT on the exported columns only, and reads a row only under the policy export_read, which requires a verified export context from its own begin_request (section 05). Without that context it reads no row. |
| aidar_census | No | NOBYPASSRLS | Owns the two functions that only count, ops.export_census and api.widget_counts, and nothing else. Holds SELECT and a read policy on every exported table, so that the census can count rows independently of the export role, and the widget policies of section 05. The two policies exclude each other: census_read needs an export context or the session user aidar_migrator, a widget policy needs a widget context. The functions return counts, times and fixed words, never a row, a title or an identifier. Only aidar_migrator may SET ROLE to it, in the migration that creates or replaces one of the two functions. That migration grants CREATE on the schema to aidar_census and revokes it before it ends. |
| aidar_marker | No | NOBYPASSRLS | Owns ops.mark_health and ops.clear_health with their two helpers ops.spread_marker and ops.level_parts, and nothing else. It holds no right on a column with words, amounts or dates of a record, and no INSERT or DELETE anywhere. Its rights are in the paragraph after the table of the other roles below. Only aidar_migrator may SET ROLE to it, in the migration that creates or replaces one of these functions, with CREATE on the schema as for aidar_census. |
| aidar_eraser | No | NOBYPASSRLS | Owns access.erase_workspace and ops.expire_rows, and nothing else (section 06, What a closure does, and section 07, What the daily run removes). Beside it, records of a person are deleted only by a restore and by the functions that this document names for one thing: forgetting one record and the end of a pairing. Made by a change set of its own with step DD-04, as aidar_marker with step PA-02. Only aidar_migrator may SET ROLE to it, in the migration that creates or replaces one of the two functions, with CREATE on the schema as for aidar_census. |
| aidar_closer | No | NOBYPASSRLS | Owns source.withdraw, source.end_folders and source.count_evidence, and nothing else. They end what rests on a source that its owner excludes, disconnects or removes, also rows that the owner can no longer see. Its rights are in the paragraph after the table of the other roles below. Made by the change set that makes aidar_marker (step PA-02). Until then the three functions stay with aidar_ctx. Only aidar_migrator may SET ROLE to it, in the migration that creates or replaces one of the three functions, with CREATE on the schema as for aidar_census. |
| aidar_loader | Yes, during a rehearsal or the cutover only | NOBYPASSRLS, owns nothing | The offline transfer utility. May execute only the load functions of schema mig, after its own begin_request with a migration credential bound to one tenant and one import batch. Dropped with schema mig after cutover (TA ARC-08). |
| aidar_restore | Yes, during an authorized restore only | NOINHERIT, NOBYPASSRLS, owns nothing | The restore utility on the trusted machine. May execute only the functions of schema rst, and holds write policies on the exported tables only while that schema exists. It loads a restored copy, applies the captured revocations and revokes every credential. The role, its policies and schema rst are dropped before the application role may log in again (Migration, Recovery and Test Approach, section 06). |

Rules:

1. Enable and force row security on every tenant table. Because aidar_ddl has no BYPASSRLS, FORCE also binds the owner.
2. REVOKE EXECUTE FROM PUBLIC on every function at creation. Grant EXECUTE on api functions and on the section 05 entry points to aidar_app by name.
3. Search path and temporary objects. A SECURITY DEFINER function is owned by aidar_ctx (or, for the two count functions, by aidar_census, for the marker functions by aidar_marker, for the two functions that delete by aidar_eraser, and for the three functions that end a source by aidar_closer), never by a role that can bypass row security. Every function in every Aidar schema, definer or not, carries SET search_path = pg_catalog, its own schema, pg_temp, with pg_temp written last. PostgreSQL searches the temporary schema first for tables and types when it is not listed, so a function without this setting lets its caller replace a type name with a temporary one whose code then runs with the function owner's rights. Listing only the entry point is not enough: a function that a definer function calls runs with the same rights and needs the same setting. Inside these functions every table, function and type outside pg_catalog is written with its schema. As a second layer, TEMPORARY on the database and CREATE on schema public are revoked from PUBLIC, aidar_app holds CREATE on no schema, and no design login role except aidar_migrator can create an object of any kind.
4. Passwords are generated by the Neon reset-password path, never typed into SQL, because statement text is retained by pg_stat_statements. All queries are parameterized for the same reason.
5. A deployment check fails when aidar_app owns an object, when a tenant table lacks enabled and forced row security, when a function in an Aidar schema has no search_path setting that ends in pg_temp, when PUBLIC or aidar_app can create a temporary or permanent object, when a class T table has neither the health marker policy nor the parent policy of section 05, when a table of an Aidar schema is missing from the export register ops.export_object, or when the ownership assertion of rule 8 fails.
6. Names. No design role name ends in _owner or starts with neon_ or pg_, because the platform generates names of those forms. The design role names are aidar_ddl, aidar_ctx, aidar_census, aidar_marker, aidar_eraser, aidar_closer, aidar_migrator, aidar_app, aidar_export, aidar_loader and aidar_restore, whatever the database is called.
7. The bootstrap fails closed. It runs in one transaction. A design role that does not exist is created with every attribute stated: NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS, and the LOGIN and INHERIT values of the table. A design role that already exists is compared with the table: rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls, rolcanlogin, rolinherit, and the complete set of roles it belongs to, directly or through another role. It also compares who may SET ROLE to each design role: aidar_migrator to the roles without login (aidar_ddl, aidar_ctx, aidar_census, aidar_marker, aidar_eraser and aidar_closer), and nobody to a login role. The ADMIN-only membership that PostgreSQL 16 and later give to the creating role is expected and carries no SET. Any difference raises an exception and the whole bootstrap rolls back. An existing role is never skipped and never altered in place. A design role that is added later, as aidar_eraser is with step DD-04 and aidar_marker and aidar_closer together with step PA-02, comes with a change set of its own. The project default owner runs it once, in one transaction: it compares the present roles with the table as it was, creates the new roles, each with its one new membership, and compares again with the table as it is now.
8. Ownership assertion. At the end of the bootstrap, after every migration and at every release: every Aidar schema except ext, and every table, view, sequence, function and type in those schemas, is owned by aidar_ddl or aidar_ctx. The only exceptions are the functions ops.export_census and api.widget_counts, owned by aidar_census, and ops.mark_health, ops.clear_health, ops.spread_marker and ops.level_parts, owned by aidar_marker, access.erase_workspace and ops.expire_rows, owned by aidar_eraser, and source.withdraw, source.end_folders and source.count_evidence, owned by aidar_closer. No owner and no design login role has rolsuper or rolbypassrls, or a membership path to neon_superuser, pg_read_all_data or pg_write_all_data. Schema ext holds extension members only, no table and no SECURITY DEFINER function. Outside an authorized migration or restore the schemas mig and rst do not exist, the roles aidar_loader and aidar_restore do not exist or cannot log in, and no policy names either of them. A failure names the object and stops the release.

### Cross-tenant reach of aidar_ctx

| Object | Reach | Reason |
| --- | --- | --- |
| access.signing_key | SELECT | Sign and verify the request context |
| access.session, access.widget_grant, access.device_binding, access.client_grant and its tokens, ops.job lease columns | SELECT by verifier, UPDATE of last_used_at and lease columns | Resolve a credential before a tenant is known |
| access.account, access.identity, access.tenant, access.membership | SELECT, INSERT | First sign-in creates one private workspace |
| access.client_request | SELECT and INSERT by the digest of the request, DELETE of rows older than one day | One request is answered once, whoever opens it |
| access.grant, access.subject | SELECT | Compute permitted subjects |
| ops.job | SELECT and UPDATE of lease columns, through one policy for aidar_ctx | Claim due work across tenants without reading business data |
| access.service_credential | SELECT by verifier | Resolve the scheduled handler, the export, the loader and the restore utility |
| source.folder_binding | SELECT of tenant_id, drive_binding_id and state | Order the jobs: folders with an Inbox purpose first |
| ops.exception | SELECT of tenant_id, kind, state and closed_reason, through one policy for aidar_ctx that is limited to rows of kind marked_urgent_unplaced in the tenant of the signed context | access.urgent_mark_unsettled() says yes or no and nothing else (section 12, What was read) |
| ops.tombstone, ops.revocation_journal | INSERT only, through the two trigger functions of section 14 | Record a delete and a revocation without giving the runtime role a write on either table |
| family.shared_space, family.visibility, family.join_link | SELECT, INSERT and UPDATE, through the functions of section 13 | Put the permitted spaces into the context, and create, join, hand over and leave a space. aidar_app reads the first two under class S and writes none of the three. |

No other table grants anything to aidar_ctx, except what a closure needs (below) and what is listed with the rights of aidar_closer (rule 5 there). It cannot read life, health, knowledge or report rows, of source no name, label or word, and of family only these three tables, which hold no relative and no condition.

### Other roles that reach more than one tenant

| Role | Reach | Bound by |
| --- | --- | --- |
| aidar_export | SELECT on the exported columns of every exported table, all tenants | The policy export_read, true only inside a transaction whose begin_request verified an export credential. No reach to verifier columns, the signing key or client secrets. |
| aidar_census | SELECT on every exported table. All tenants only under an export context or for the session user aidar_migrator. One tenant under a widget context, on the tables that section 05 lists. | No login. No runtime role has a SET ROLE path. Reachable at run time only through ops.export_census, with EXECUTE for aidar_export and aidar_migrator only, and through api.widget_counts, with EXECUTE for aidar_app. |
| aidar_restore | INSERT, UPDATE and DELETE on the exported tables, all tenants | Exists and can log in only during an authorized restore, while the application role cannot log in. Works only through schema rst. |

What aidar_closer holds, from step PA-02 on. It is the move of rights that aidar_ctx held for the same three functions and for the triggers that run under them, and adds none.

1. SELECT of identifiers, references, states and marker columns of the tables of source, life, knowledge and ops in which a row can rest on a source. No column with words, amounts, dates or values of a record.
2. UPDATE of the columns that an end writes, on the same tables: state, state_since, status, availability, knowledge_enabled, last_seen_at, row_version, the columns that hold the time and the reason of an end, in source.coverage the mode, the slots, the boundary and the last outcome, and in source.scan_checkpoint the place and the outcome of the reading. An update of source.drive_binding or source.folder_binding fires the triggers that end its rule, its run, its checkpoint and its folder class, and they run as this role. The policy for UPDATE accepts the new row only when it is an end: a state that is an end, an availability that is revoked or suppressed, a mode not_connected, a checkpoint without a run, a last_seen_at that is empty. No INSERT and no DELETE. It has EXECUTE on the functions of schema source that these functions and triggers call, and on ops.hasten_sweeps. The audit row and the exception are written by the calling function as aidar_app.
3. Every policy for it has the tenant of the signed context. None reads another tenant, and none is true without a context.
4. The functions accept a context of kind user of the account that owns the source, and of kind job for the routes of a sweep and of a closure. Every other context is DENIED.
5. The migration that moves them takes from aidar_ctx, in the same transaction, every right on these tables that no other function of aidar_ctx uses. What others use stays, each with a policy of its own that is no wider than its function:

   | Function of aidar_ctx | What it keeps |
   | --- | --- |
   | The closing of a run (access.run_gaps) | SELECT on source.connection and source.coverage, in the tenant of the context |
   | The access list for a job (access.job_listed, for ops.claim_jobs and the start of a job) | SELECT of identifiers, owner, kind and state on source.connection, and of identifiers, connection and state on source.drive_binding, in all tenants. It is asked before there is a context and says yes or no: a job does not run when the owner of its source is not on the list. |
   | The order of the sweeps in ops.claim_jobs | SELECT of identifiers, state, purpose and turn on source.connection, source.drive_binding, source.folder_binding and source.scan_checkpoint, in all tenants |
   | source.upload_address, source.end_uploads, source.expire_uploads | SELECT and UPDATE on source.upload, the new row only in the state expired |
   | Jobs that failed (section 14) | INSERT of a line of the kind job_failed in ops.exception, SELECT of its kind, object and state, and UPDATE of state, closed_at and closed_reason of such a line |

   The list is made from the migrations that are joined when the step is built, and a function that is missing in it is added to it and not broken. Two tests stand for it: one reads the catalogue and compares the rights of aidar_ctx with this list and the tables above and below, and one runs every function of aidar_ctx and every end of a source, a folder and a tenant after the migration, with an open upload.
6. A restore never calls the three functions, because it has no context of a person or a job. The kit applies the captured ends of sources first. Then a function of schema rst, with the write policies of aidar_restore, computes folder rule 9 of section 08 once for every item of every drive source, and availability for every mail and note whose connection or binding is ended: what is out of scope becomes revoked and last_seen_at empty. This happens before the application role may log in, so nothing that was excluded after the restore point is shown in between.

What aidar_ctx holds in addition for access.begin_closure, from step DD-04 on. Each right has a policy of its own with the tenant of the signed context, and for the rows of an account its owner, only under the kind job and the route job:closure:

| Right | On |
| --- | --- |
| SELECT of request_id, tenant_id, state and cancel_until, in all tenants | access.closure_request, for ops.claim_jobs and access.resolve_credential |
| UPDATE of state and the time of the closure | access.closure_request, access.tenant, access.account |
| UPDATE of the grant epoch | The row that holds it for the tenant |
| DELETE, and UPDATE of the verifier columns and the time of the end | access.session, access.widget_grant, access.client_token, access.device_binding |
| DELETE | access.identity |
| UPDATE of encrypted_token_ref and state | access.connector |
| UPDATE of state and ended_at | ops.job |
| UPDATE of ended_with | family.shared_space |

It reads no scope, alias or name of a connector. aidar_app has EXECUTE on access.begin_closure, and outside this kind, this route and a due request the function changes nothing.

Two more rights of aidar_ctx from step DD-04 on, each with a policy that admits this kind of row only:

| Right | Why no context of a person or a job can do it |
| --- | --- |
| INSERT on ops.exception, only an open line of the kind job_failed about a job | When a lease was lost, no handler is left that has a context |
| INSERT on ops.job, only the recurring rebuild job of a workspace with its fixed scope | The job is made together with the workspace, before anybody has a context in it |

Reach of aidar_eraser. It has no login, and aidar_app has EXECUTE on its two functions only.

| Right | On | Bound by |
| --- | --- | --- |
| DELETE, and SELECT on the key columns and on the columns that refer to another row | Every table whose register row says erase with the closure (section 14) | One policy for SELECT and one for DELETE per table: the tenant of the signed context, and only under the kind job and the route job:closure. On a family table the spaces with ended_with of the request of this tenant instead of the tenant. |
| DELETE, and SELECT on the key, time and state columns | The tables of section 07, What the daily run removes. For the tables of Generations of a projection also the columns kind, generation and the marker. | One policy for DELETE per table with the age of that section in it, for all tenants, and only under the kind job_service and the route service:expire. The policy for SELECT on report.generation has no state and no age in it: the removal must see every part, or it takes the rows of parts that are shown. |
| SELECT, and UPDATE of state | access.closure_request | The tenant of the signed context, under the same kind and route |

It has no right on a column with words, amounts or dates of a record, and no INSERT. The deployment check compares its rights and policies with the register and with that section.

Reach of aidar_marker. It reaches one tenant, that of the signed context, but every row there: also rows that carry a marker the caller may not read, and rows that belong to one account. That is needed, because a row that the caller cannot see must be marked too. What it can do with them is small:

| Right | On |
| --- | --- |
| SELECT on columns | The keys, the two marker columns, health_taken, and the columns that marker_path names, with the kind column where a condition needs one and owner_account_id where a table has it, of every table with a marker and of the child tables whose reference counts. ops.export_object without its reason column. |
| UPDATE on columns | health_subject_id, health_also and health_taken of the same tables, and marked_seq of ops.tenant_clock |
| Policies | One for SELECT and one for UPDATE per table, each with the tenant of the signed context only |
| EXECUTE | The context functions of section 05 and ops.marker_key. The two helpers are granted to nobody else. aidar_app gets EXECUTE on ops.mark_health and ops.clear_health only. |

The deployment check compares these column rights with marker_path. A right on any other column fails it.

No role reaches more than one tenant at run time for ordinary requests. The deployment check of rule 5 lists every policy whose role is not aidar_app and compares the list with this section.

## 05 / Request context and row security

### Transaction shape

The Worker uses the Neon serverless driver over HTTP. One request sends one non-interactive transaction with two statements (TA ARC-11):

1. select access.begin_request(kind, verifier, route, allowed)
2. select api.some_operation(arguments)

Read operations run READ ONLY at REPEATABLE READ, so that one response is one snapshot. Write operations run at READ COMMITTED with explicit row locks. Settings made with set_config(name, value, true) end with the transaction, so a pooled connection carries nothing to the next request.

The Worker computes SHA-256 of the presented credential and sends only that verifier. The database never sees a raw credential.

allowed is the access list as an array of digests in the order of the list, one SHA-256 of issuer, line feed and subject for each valid entry (AIDAR-ACS-1.0-RC1). access.resolve_credential finds the account of the credential. For the kinds user, client, widget and device it returns nothing unless one identity of that account has a digest in the array. For the kind job the owner of the workspace must have one, and for a job that reads a source also the owner of the source. The one exception is the job of the kind closure on the route job:closure. Its only test is the closure request of its tenant, in place of the list, the epoch and the active states, and its context can read nothing (section 06, What a closure does). The test comes before any row is changed, also last_used_at. An array that is null or empty matches nobody. The kinds job_service, export, loader and restore are no person and take no list.

### Context functions

```sql
create table access.signing_key (
  key_id     smallint primary key,
  secret     bytea not null,                 -- 32 random bytes from ext.gen_random_bytes
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

create function access.begin_request(p_kind text, p_verifier bytea, p_route text, p_allowed bytea[] default null)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare
  c jsonb;
  k access.signing_key;
  payload text;
begin
  c := access.resolve_credential(p_kind, p_verifier, p_route, p_allowed);
  if c is null then                          -- unknown, expired, revoked, not listed or not allowed on this route
    perform set_config('aidar.ctx', '', true);
    perform set_config('aidar.sig', '', true);
    return null;
  end if;
  select * into k from access.signing_key where retired_at is null order by key_id desc limit 1;
  c := c || jsonb_build_object(
         'kid', k.key_id,
         'route', p_route,
         'pid', pg_backend_pid(),
         'xts', (extract(epoch from transaction_timestamp()) * 1000000)::bigint);
  payload := c::text;
  perform set_config('aidar.ctx', payload, true);
  perform set_config('aidar.sig',
          encode(ext.hmac(convert_to(payload, 'utf8'), k.secret, 'sha256'), 'hex'), true);
  return c - 'kid' - 'pid' - 'xts';
end $$;

create function access.ctx() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, access, pg_temp as $$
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
  set search_path = pg_catalog, access, pg_temp
  as $$ select (access.ctx()->>'tenant')::uuid $$;
create function access.ctx_kind() returns text language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select access.ctx()->>'kind' $$;
create function access.ctx_allows(p_purpose text) returns boolean language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(access.ctx()->'purposes' ? p_purpose, false) $$;
create function access.ctx_subjects(p_purpose text) returns uuid[] language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx()->'subjects'->p_purpose))::uuid[], '{}') $$;
create function access.ctx_spaces() returns uuid[] language sql stable
  set search_path = pg_catalog, access, pg_temp
  as $$ select coalesce(array(select jsonb_array_elements_text(access.ctx()->'spaces'))::uuid[], '{}') $$;
```

The context document holds tenant, actor, principal kind (the key kind), client, purposes, permitted subjects per purpose, family spaces, grant epoch, expiry, the route, and first_listed, which is true when an identity of the account is the first digest of the list and serves only the notice on the client secret. It holds no name, mail address or label. An export context has the kind export and no tenant, so every tenant policy denies it and only the policy export_read admits it. access.resolve_credential, like every function that a definer function calls, carries the same search_path setting. It returns an export context only when the session user is aidar_export.

| Threat | Why it fails |
| --- | --- |
| The runtime role sets aidar.ctx to another tenant | It cannot produce the HMAC. access.signing_key grants nothing to aidar_app. |
| The runtime role creates a temporary type or table with the name of one used inside a definer function, so that its own code runs as aidar_ctx and reads the signing key | Every function ends its search_path in pg_temp, so a temporary object is found last and never replaces a pg_catalog or access name. The runtime role also has no TEMPORARY right and no CREATE right on any schema (section 04, rule 3). |
| A context copied from an earlier transaction | The backend process ID and the transaction start time are inside the signed payload. |
| A pooled connection reused by another user | Both settings are transaction-local and are gone at commit. |
| A request with no begin_request | ctx_tenant() is null, and tenant_id = null is never true. |
| A stale grant | resolve_credential reads the current grant epoch on every request. A cached token never substitutes for it (TA MCP-04). |
| An account whose entry was removed from the list | The list comes with every call and is compared in the same transaction. A call without a list matches nobody. |
| A leaked verifier table | The runtime role has no SELECT on credential tables. Exports exclude verifiers, so a restore re-issues every credential. |

Residual trust: the OpenID Connect ID token is validated in the Worker (TA IAM-01). access.complete_sign_in accepts the validated issuer and subject from the Worker and writes an audit row. This is the one place where the database trusts the Worker for identity. The database also trusts the Worker for the access list. Whoever holds the database password of the runtime role could send another list, but still needs a valid credential of the person.

### Policies

```sql
alter table life.obligation enable row level security;
alter table life.obligation force row level security;

-- class T root table: tenant, purpose of the namespace, and the health marker
create policy t_read on life.obligation for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('life.read'))
         and (health_subject_id is null
              or health_subject_id = any ((select access.ctx_subjects('health.read'))::uuid[]))
         and coalesce(health_also, '{}') <@ (select access.ctx_subjects('health.read'))::uuid[]);
create policy t_insert on life.obligation for insert to aidar_app
  with check (tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('life.write'))
         and (health_subject_id is null
              or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[]))
         and coalesce(health_also, '{}') <@ (select access.ctx_subjects('health.write'))::uuid[]);

-- class T child table: readable when its root row is readable
create policy t_child_read on life.event_version for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and exists (select 1 from life.event p
                     where p.tenant_id = event_version.tenant_id
                       and p.event_id  = event_version.event_id));

-- class H
create policy health_read on health.lab_results for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and subject_id = any ((select access.ctx_subjects('health.read'))::uuid[]));

-- every exported table: the recovery export, all tenants, only under a verified export context
create policy export_read on life.obligation for select to aidar_export
  using ((select access.ctx_kind()) = 'export');

-- every exported table: the census. Never true in a widget, user, client, device or job context
create policy census_read on life.obligation for select to aidar_census
  using ((select access.ctx_kind()) = 'export' or session_user = 'aidar_migrator');
```

PostgreSQL joins several permissive policies of one role with OR. aidar_census has two kinds of policy on the same tables, so each condition is written to be false where the other one is true. A census_read without a condition would let the widget count every tenant's rows. session_user does not change inside a SECURITY DEFINER function, and a runtime role cannot set it.

The scalar subquery form makes PostgreSQL evaluate each context function once per statement, not once per row. The cast to uuid[] is required: without it PostgreSQL reads ANY as a comparison with the rows of a subquery and rejects the policy. The subquery of a child policy runs under the caller's own row security on the root table, so the root policy decides, with no second copy of the rule.

| Access class | Tables | Policy predicate |
| --- | --- | --- |
| T root | Identity and stand-alone rows of source, life, knowledge, report and the ops tenant tables. Each carries health_subject_id. | Tenant match, the purpose of the namespace for read or write, and the health marker: null, or a subject in the permitted list for health.read or health.write, with every person of health_also in the same list |
| T child | Version, basis, locator, reminder, effect and other rows that exist only under one root row | Tenant match and the root row is readable. A write also needs the root row to be writable. |
| H | health tables, ops.run_log, ops.issues, ops.source_ledger | Tenant match and subject in the permitted list for health.read or health.write |
| S | family tables | space_id in the permitted spaces. Writers also need the editor role of the space. |
| C | credential, signing and registry tables | No grant to aidar_app. Reached only through section 05 functions. |
| P | rebuildable projections | As T, H or S of their inputs. Never wider than the narrowest input. A projection row built from a marked row carries the same marker. |
| X | every exported table, in addition to its own class | export_read for aidar_export and census_read for aidar_census (section 04). No write. |

Evidence availability. knowledge.assertion_usable (section 10) and the current views of section 12 read source.evidence as the caller. The read policy of source.evidence therefore accepts any read purpose of the tenant, with the marker rule unchanged. The table holds references and the availability state, never content. A caller who cannot read an evidence row gets no fact and no current row that rests on it, which is the fail-closed direction.

A widget credential carries the purpose life.count only, plus health.due_count for one subject when the user enabled the Health option. A device credential carries health.batch for one subject. Neither satisfies any policy of aidar_app, so neither can read a row.

### Write without read

A user can grant a client health.write for a person without health.read, and a relative can hold the same. Such a caller appends and never sees what is stored. An append still has to find the earlier version and to recognize a replay, so the write itself needs to see the row.

1. resolve_credential fills the list health.read from read grants only. On a write route, and only there, it adds the subjects that the caller holds for health.write alone, for this one transaction. It also names them in a second list, write_only.
2. The write routes are rows of access.write_route, a class C table that only a migration fills: submit_event with its REST form POST /events, claim_intake, submit_findings, submit_health_revision and POST /health/{subject}/urgent-notices. claim_intake writes a lease and nothing else on the item. No read route, no route that changes or decides on an existing record, and no route for a record that a person enters (section 12) is in it.
3. The route is part of the signed context. Every api function first calls access.require_route with the routes that it serves, and ends with DENIED when the signed route is another one. A read function therefore never runs with the wider list, also when the Worker pairs the two statements wrongly.
4. For a subject in write_only the answer of a write holds the outcome, the identifiers, the row version, the reason code and a digest of the fields that this caller sent. It holds no stored value. STALE_VERSION and an opened issue name the version or the issue, without current values. get_receipt returns the same content. This receipt is the readback of such a caller. get_receipt stays a read route. A second read policy on ops.receipt alone, own_receipt below, shows a principal the marked receipts that it wrote itself, while it still holds health.write for that person. It opens no other table and no receipt of another principal.
5. Correcting, closing or deciding on an existing record or notice needs health.read and health.write for the subject. A caller with health.write alone gets NOT_FOUND there, as for any row that it cannot read.
6. A health file in an Inbox. For a person in write_only, claim_intake returns the intake ID, the lease, the expected revision and the provider reference of the file, which the client needs to open it with its own connector. It returns no name label, no earlier finding and no count. So that such a client knows where to ask, get_context names the destinations that it may claim from: ID, logical destination and person, without a state or a number. For this one table a second read policy like own_receipt, own_destination on source.folder_binding, shows a client the active destinations of the kind health of the persons for whom it holds health.write, and no other destination.
7. The opposite case, a client that may read the health of a person and not write it. A write that would make or touch a row with the marker of that person ends with DENIED, tested before the first insert, because the client may see the source and not write there. A client with neither right gets NOT_FOUND. A missing right is never UNAVAILABLE.

```sql
create policy own_receipt on ops.receipt for select to aidar_app
  using (tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('ops.read'))
         and principal_kind = (select access.ctx_kind())
         and principal_id = (select access.ctx_principal())
         and health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[])
         and coalesce(health_also, '{}') <@ (select access.ctx_subjects('health.write'))::uuid[]);
```

A receipt holds no stored value for any caller (section 07), so this policy shows nothing that the answer of the write did not show. When the right to write is withdrawn, the receipt is hidden again.

### Widget counts

The attention total on the widget equals the Home total of the person who granted the widget, with the Health option on or off (register item DIS-024, fixture FX-WIDGET). The option adds or removes only the separate count of due health updates. It never changes the attention total, because a total that moved with the option would show how many of the items concern health.

```sql
create policy widget_count on life.obligation for select to aidar_census
  using ((select access.ctx_kind()) = 'widget'
         and tenant_id = (select access.ctx_tenant())
         and (select access.ctx_allows('life.count'))
         and (health_subject_id is null
              or health_subject_id = any ((select access.ctx_subjects('count'))::uuid[]))
         and coalesce(health_also, '{}') <@ (select access.ctx_subjects('count'))::uuid[]);
```

1. resolve_credential puts into a widget context the subject list named count: the subjects for whom the granting account holds health.read at that moment. A grantor without health access gets the total of their own Home, which excludes health items. When health access ends, the next refresh follows.
2. api.widget_counts() is SECURITY DEFINER and owned by aidar_census. It applies the bucket rules of section 09, the same definition that api.home uses, and returns the whole payload of API section 05: integers, the as-of time, the time of the next appointment, and fixed words for coverage, brief state and theme. It returns null in any context other than a widget context.
3. The policies name aidar_census only and exist on exactly the tables of the list below. The runtime role reads no row in a widget context, so an error in the widget route cannot return a title or an identifier.
4. The function returns health_due only with the purpose health.due_count, for the one chosen subject, and only while the grantor still holds health.read for it.
5. Step UX-05 creates the function and its policies. Step F-03 creates the role aidar_census with its membership rule and the policy census_read as written above, and allows this one extra function name in the ownership assertion.
6. The bucket rules and the source rule below are written once, as SQL functions used by both callers. They run with the rights of their caller (SECURITY INVOKER), so the policies of each caller apply. A test compares the two totals (section 17).

Tables that api.widget_counts() reads:

| Table | Policy in a widget context | Feeds |
| --- | --- | --- |
| life.obligation, life.proposal, ops.exception | widget_count as above | attention, waiting, health_due |
| life.external_target, life.effect | widget_count on the root, the parent rule on the child | attention, through failed changes |
| life.urgent_notice | widget_count as above | attention, through due today |
| life.event, life.event_version | widget_count on the root, the parent rule on the child | agenda, next_local_time |
| source.intake | widget_count as above | inbox, and attention through failed items |
| source.source_event | widget_count as above | mail |
| source.connection, source.coverage | widget_count as above | coverage, and null for mail, inbox or agenda |
| report.brief | widget_count as above | brief |
| ops.config | widget_count and the key display.theme only | theme |

resolve_credential puts the zone of the tenant into the widget context. Every table of the list is exported, so aidar_census already holds SELECT on it, and the policy alone decides which rows it sees. Every table of the list carries the health marker, so a source or a brief that is bound to Health is not seen for a grantor without health access and changes nothing in the answer. A column that holds a title, a name or a label is never selected.

### Source state behind a count

Home and the widget use one function for this rule. An expected source is every connection of the tenant that is not removed and that the caller, or the grantor of a widget, may know of.

A source has one coverage row per folder class. The rule tests every row, and one failing row is enough to make the source unverified.

| Coverage row, or connection | Verified when |
| --- | --- |
| mode slot | last_outcome is completed, open_failures is 0, and verified_through reaches the last expected slot whose grace period has ended |
| mode event | last_outcome is completed and open_failures is 0. The count covers what Aidar processed and never claims the whole mailbox. |
| mode on_request or not_connected | The row is not tested. The folder class is listed on Sources and feeds no count. |
| the connection is disconnected, expired or paused | never |
| no row in mode slot or event for an active connection | never |

A source is verified when its connection is active, it has at least one row in mode slot or event, and every such row is verified. Everything that the rule needs is in source.connection and source.coverage, which are both on the widget list. The rule never reads ops.run.

| Count | Depends on |
| --- | --- |
| mail | every mail source, judged by its mail folder classes alone |
| processing_failures | every mail source and every drive source, judged by their mail and drive folder classes |
| inbox | every drive source that holds an Inbox destination |
| agenda, next appointment | every source with a calendar, judged by its calendar class alone |
| overdue, due_today, waiting_on_others, approval_needed, pending_writeback, active_reminders | the records of Aidar only |
| needs_attention | the records of Aidar, and the sources of processing_failures. With one of them unverified the number is a lower bound. |

1. The answer starts from the expected sources and applies the rule above to each. It never starts from the coverage rows. A source without a visible row is therefore a gap and not an omission.
2. When no mail source exists, mail is null. The same holds for inbox and agenda. When no source is expected at all, coverage is partial, never complete.
3. coverage is complete only when at least one source is expected and every expected source is verified, with every row in mode slot or event. So a calendar that nobody has read yet leaves the mail count verified, and the agenda and the coverage as a whole not.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence, with five open items of which one is a health item: Home returned 5, the widget returned 5 with the option off and with it on, health_due 1 appeared only with the option on, a grantor without health access received 4, and direct reads by the runtime role in the widget context returned no row.

Second self-check on the same day after round 1 of the review of these additions, with a second tenant that holds a health item and a generated table set. Home and the widget of the first tenant both returned 5. A mail source without a coverage row gave partial and mail null, and a tenant without any source gave the same. The census returned 7 in an export context and for aidar_migrator, and 0 without a context. With census_read opened for a comparison the widget returned 8, which is the defect that the review reproduced. aidar_migrator created both functions after SET ROLE, and aidar_app was refused the same step. The counts of scene DAY-06 came out as published: needs_attention 3, pending_writeback 1, processing_failures 1.

Third self-check on the same day, after round 2, of the rule per folder class. A failed Outlook inbox beside a current sent folder, a failed Gmail message followed by a later success, a drive that was never read or has no row, a missed sweep and a disconnected account each gave an unverified source. With every row current all three sources were verified, also at 07:30 when the last slot was on the day before.

Fourth self-check on the same day, of write without read, on a reduced model with signed contexts. A caller with health.write alone appended a version, replayed it and got a stale version without the current value. The same caller read nothing under a read route, and a read function under a write route, a write function under a read route and a changed route in the context each ended with DENIED. A caller with both rights read the value.

### Health content outside the health tables

Health follow-ups, health appointments, filings of health documents, their file names, Daily Log entries, brief sections, search documents, knowledge nodes and edges about a person's health all live in class T tables. Without a marker a principal with the life purpose and no health access could read them. The marker closes this.

| Rule | Content |
| --- | --- |
| 1. What is marked | A root row is marked when its service, domain or kind belongs to Health, when it links to a row of a health table, when it arrived through a folder binding, connection or device bound to a health destination, when it is entered into a marked case or added to a marked record, when it names a marked record in a column of its marker_path, or when a person classifies it as health. Where the table has a domain or service column, a CHECK constraint refuses a Health value with a null marker. |
| 2. Who sets it | The database write function, from the linked health row, the folder binding or the classification. A client never supplies it as authority. A writer needs health.write for that subject to create a marked row, which the insert policy enforces. |
| 3. Derived rows | A row derived from a marked row carries the same marker: Daily Log entry, brief section, search document, knowledge node, edge, case link, exception, outbox row, audit row and projection row. The same marker means both columns, also in a new version, a reminder, a proposal, a section and a summary that are made from a row with two persons. One derived row never combines inputs with different markers, so health content of a brief or a search result sits in rows of its own. |
| 4. Uncertain | When it is not yet known whether content is health, or whose, the row is marked with the subject of the folder binding or connection that delivered it. If that is unknown too, it is marked with the tenant owner's own subject until a person resolves it. Unmarked is never the default for content from a health source. A file that waits in an Inbox takes the marker of its folder binding. The binding of a general Inbox has none, so its files wait unmarked and unsorted: who sees and who receives them is in section 08, A file that waits in a general Inbox. |
| 5. Changing it | Setting or changing a marker happens in the transaction that classifies the row, and invalidates its projections. When a case or a record gets a marker, every row that belongs to it takes the same one in that transaction, of every kind and in every state, by one function and one register (When a marker is set later, below). When a correction moves an entry or a record into a marked case, the same function gives it the marker of the case, with every row that belongs to it. A record with a marker of its own for another person keeps it, and nothing that the reader of the one gets names the other: the link of an entry to its case carries both persons, and a deadline or an expense is shown without the case. An entry that leaves the case, or a case that loses its marker, clears no marker of an entry or a record. A document or a mail in the case is itself classified by its own source, and only its link row carries the marker of the case. Setting and clearing need a person or a client with health.read and health.write for that subject (rules 7 and 8 below). |
| 6. What an authorized caller sees on a compact surface | Home, the widget and the Watch receive a neutral projection of a marked row: kind, bucket and due date. The title, the counterparty and the topic are returned only by the Health routes (fixture FX-HOME-0412, item C). |
| 7. What an unauthorized caller sees | Nothing. The row is absent from lists, counts, search results, suggestions and history, exactly as if it did not exist (API contract, MCP rule 6). |

### When a marker is set later

A case can be marked long after records were made in it and from it. One function does this for every kind of record, so that no route keeps a list of its own. It is ops.mark_health, and ops.clear_health takes a person away again (rule 8). No other function changes the marker of a row that exists, apart from the restriction capture of an authorized restore (section 14), and the runtime role cannot (section 03). Every act that marks one calls it: a person who classifies a case or a record, also a single entry and one that is withdrawn (POST /records/{kind}/{id}/health-marker), a marked document that joins a case, an answer to an intake question, a correction of the person, the approval of a proposal that a person marks, and a correction that moves an entry into a marked case.

1. It starts with the row that is marked. It then takes every row that points to a row it has, and goes on from there until it finds no more. It never goes from a row to what that row points to. The one exception is a case, which takes its members through knowledge.case_link as far as a person wrote them. A person wrote an entry when they entered it, stated it in an AI client, approved it or corrected it. life.event keeps this as person_wrote, which the function that writes such a version sets, and which is never taken back. An entry whose words come from a source only, such as a mail, a document, a calendar entry or a meeting note, keeps the classification of that source.
2. Where a row points is not left to the function or to its caller. ops.export_object, which has one row for every table, has the column marker_path. For every table of class T and P it holds one of the forms below, with the columns. The release check fails for such a table without it, and for a column that names a record and is neither in it nor excluded there with a reason. A new kind of record can therefore not be forgotten.

| Form | Meaning | Tables, among others |
| --- | --- | --- |
| child | No marker of its own. It is read through its parent. | life.event_version, life.reminder, life.effect, life.effect_check, life.proposal_decision, life.claim_decision and the like |
| child with a reference | The same, and a column of it names another record. When that record is taken, the parent is taken. | life.proposal_revision by names, life.proposal_item by its object reference, life.event_evidence by its evidence, life.obligation by beside_event_id, which then works like event_id for the row itself (section 09, The case and the event of an open item, rule 2) |
| part | It holds words of the records that it names and of nothing else, so its marker always equals theirs: of one record, or of both ends of a link | knowledge.case by its event, an event that was made for an open item by that item (for_item_id), life.record_version, report.daily_log, source.evidence of the kind user_statement by the record it was written for, knowledge.case_link |
| follows | It takes the marker of every record that its columns name | life.external_target, life.event_not_same, life.meeting_claim, knowledge.experience, report.brief_section, report.kept_edition, important memory, memory entry, knowledge issue, exception, outbox row, receipt, audit row, search document, vector, and life.proposal except as in the next line |
| follows, keeps its own | The same, unless it has a marker of its own (rule 4) | life.event, life.obligation, life.expense, life.odometer_reading, life.invoice, and life.proposal of the kind entry while it waits to become a new record |
| member | Through knowledge.case_link (rule 1) | life.event that a person wrote |
| own | Only its own source or a person marks it, with the reason in the register | life.contact, life.vehicle, life.membership_plan, life.contract, ops.run, source.filing, the meeting note |

   life.proposal_revision.names is a list of the IDs of all records that its content names. The function that writes the revision fills it from the typed fields, so an entry that waits and names its case is reached as well.
3. A row that is taken gets the marker, whatever its state is: proposed, approved, rejected, withdrawn, closed or done. The function reaches the rows of every member of the workspace, also those that only one account may see. It writes the marker and nothing else, and says nothing about them to the caller. All of it is one transaction.
   Before any other lock, the function takes the marker lock of the workspace alone: an advisory lock that ends with the transaction. The act that calls it takes that lock first of all. Every function that makes a row which names a record takes the same lock shared, also before any other, and only then, in a statement of its own, reads the marker of that record. So a row that is made at the same moment is either taken or marked from the start. After that the function locks the rows in the order of Ending a change, rule 7 (section 09).
4. A row that already carries the same marker is passed through. What happens to a row with the marker of another person depends on the form.
   - follows and part: this person comes in beside the other one in health_also, and the function goes on from the row.
   - keeps its own: the row stays as it is, and the function does not go on from it. It is a record of that person, and somebody with the right to that person only must still see its date.
   - A marker is its own when a person or its source gave it and no record that the row names carried that person when the row was made. In every other case it was taken. The column health_taken, which only the tables of this form have, says so. It is true for a row that was made with the marker of a record that it names, and for a row that the function wrote to. It is false for the row that a person marks directly. A row with health_taken is treated like follows, because its words can be those of the record.
5. Some rows rest on several records: a write-back list, a section of a brief, a period summary, a kept edition, a memory. Such a row takes the marker as a whole, with every revision, item and piece of it, because an earlier revision still holds the words. It is then shown, counted and decided only for a caller with the right to every person it names.
   When the person of a case or a record is corrected, that row gets the new person alone. Every row and every entry of the case that carries an earlier person of it gets the new one in health_also, also one that keeps its own, because nobody has said yet whose words they are. A person who holds both rights clears the wrong one.
6. What is derived for speed takes the marker in the same transaction too. A search document and a vector have a line in the register like every other table. A stored snapshot, statistic or list of IDs in report.projection is not marked. The function writes the change number of its transaction into marked_seq of ops.tenant_clock, and a snapshot that was built from a lower number is never read again: it is built anew, and a page of it returns STALE_CURSOR.
7. Who may do it. The function reads the signed context itself. The caller needs health.read and health.write for the person that is set and for every person that the row carries now. A person in write_only (Write without read) does not count. A row that the caller may not read, also one of another account, is NOT_FOUND like one that does not exist. Without the rights for the new person the answer is DENIED. In both cases nothing is written. So nobody can hide a record from others with a person whose health they have no right to. A client that files a marked document into an unmarked case and has no right to read adds only the link, which carries the marker of the document. The case stays as it is, and the page of the case asks a person with both rights whether it concerns that health. Every setting and clearing writes one ops.audit_event with the actor, the object and the person, and no word of the record. The function that called writes it, as aidar_app and in the same transaction, because aidar_marker inserts nothing. It also writes the next version of the record with the action classified. There is no line in the Daily Log, because what the record says has not changed.
   - A person who sets another person on the page than the one that stands corrects the person (rule 5), and the page says so before. A report, a job and a client only add.
   - The standing item for changes that wait to be written cannot be marked (INVALID with not_allowed). It is one row for the workspace and names nobody.
8. Clearing. ops.clear_health takes one person away from one record, by a signed-in person with the rights of rule 7. In the context of a client it is DENIED. It takes the marker lock of rule 3.
   - It is INVALID with still_named while a record that the row names, or a case that the entry is in, carries that person. The person clears the case first, or takes the entry out of it. The event that was made for an open item is no such record: it is a part of the item and follows it. Who sets or clears the marker of that event sets or clears that of the item.
   - When the first person leaves, the first of health_also moves to health_subject_id. The parts of the record follow (rule 2). When nobody is left on a record whose case or named record carries another person, it takes that one, by the function of this section.
   - Nothing else changes with it. A row that had taken the person from this record keeps them, because nobody has said that its words are free of it. The answer names such rows as far as the caller may read them, at most 50, and their total counts only rows that the caller may read. The person can clear those they choose in one further call. Each of them passes the same test, and a call is done for all of its rows or for none. The words of the rows are read for the answer, for a caller who holds the rights for that person, and are not kept in the receipt.
9. A key must not give away a marked row. The unique business key of a table with a marker ends with the marker, so one renewal can stand once for each marker, and a caller without the right meets no violated key. Two unique indexes carry no marker, because two rows would be worse than a refusal: the one open item of an event, and the one active target for a reference at a provider. Their functions catch the violated key and give an answer that names nothing (section 09, The case and the event of an open item, rule 2, and A calendar or task change, rule 3). The last part of a business key is key_row, null when the row is made. Both functions set it to the ID of the row, so that marking never fails because another row has the same key. The search for an existing row compares the key and the marker, and never key_row.
   - In these parts empty equals empty. A unique index of PostgreSQL takes two nulls as different, so with the bare columns the key would stop nothing. The index holds two expressions instead: ops.marker_key(health_subject_id, health_also), and coalesce(key_row, the UUID of zeros). ops.marker_key is an immutable SQL function that returns every person of the marker once, in one sorted array, and an empty array for a row without one. So two rows about the same two persons have the same key whichever stands first. Every role that writes such a table has EXECUTE on it. Whether an empty business column, such as an unknown issuer, equals another empty one is said by each table and not changed by this.
   - Two writers with one key at the same moment: the second insert fails, reads the row that is now there and goes on as if it had found it, and writes no second one.
   - The same expression ends the key of report.period_summary.

What each kind of record does when its case is marked later:

| Record | How it points to the case | What happens |
| --- | --- | --- |
| The case: life.event with versions and reminders, knowledge.case, wiki page of the case with its authored sections | It is the case | Takes the marker |
| Entry in the case that a person wrote (rule 1) | Member, through knowledge.case_link | Takes the marker, with its versions, its statement in source.evidence and its case link. With a marker of its own for another person: rule 4. |
| Document, mail, meeting note or calendar entry in the case that no person wrote or corrected, with its filing and intake rows | Member, through the link only | Keeps the classification of its own source. Its case link takes the marker. |
| Deadline and open item, with reminders and versions, whoever made it, also a trigger | case_id, event_id of an entry, beside_event_id, previous_id | Takes the marker, and with it the event that was made for it. With a marker of its own for another person it keeps that one and stays in the lists of whoever may read it, without the case. |
| Expense and any other record of section 09 that names the case, an entry or a taken record | Its reference column | As a deadline. A contact, a vehicle, a membership and a contract are things of their own: they keep theirs, and nothing is taken through them. |
| Experience of the case | case_id | Takes the marker, with its versions and what its triggers made |
| Proposal of every kind: entry, rule, appointment, calendar change, task change, write-back list | event_id, record_id, names of a revision, the object reference of an item | Takes the marker, with all revisions, items and decisions. An entry that waits to become a new record keeps a marker of its own. A list takes it as a whole, also with items that have nothing to do with the case. They then wait for an operator with health access to that person, and the page of the list says so and names them. |
| Calendar or task target, its changes and checks | event_id, and the proposal | Take the marker, with the last reading, the state before, the action and the readback. An operator receives an open change only with health.read and health.write for the person. The report of a change that an operator had already received is still accepted, as after a move of the writer (section 06), and the answer holds identifiers and states only. |
| Meeting claim | Its outcome reference | Takes the marker, with its decisions. The note keeps its own. |
| Urgent notice | record_id | One about health always has its marker. One of the kind vehicle_safety speaks about the vehicle only and has none. |
| Daily Log | event_id | Every row takes the marker |
| Section of a brief, also of a frozen one | The records in its source manifest | The section takes the marker as a whole. Its text is not changed. The brief itself and its other sections stay. |
| Period summary, kept report or analysis | The records it names | Takes the marker as a whole |
| Fact, alias and link of the knowledge model | The evidence it rests on | Takes the marker when all its support is taken. With other support it stays, and a caller without the right gets it on that other support only, because the evidence row is hidden from them. |
| Important memory, memory entry, knowledge issue | The records it was made from | Takes the marker as a whole |
| Wiki page of another subject | A pointer to an edge or a fact | The page is computed and shows only what the caller may read |
| Section that a person wrote on another page | A link in the text | Nobody can classify the words of a person from a link. The link opens nothing and shows no title without the right. The answer to the person who marks the case names the page. |
| Rule | The record it names | Takes the marker |
| Exception, outbox row, receipt, audit row, inherited history | Their object reference | Take the marker |
| Run | Identifiers in its outputs | Holds no words. An identifier that the caller may not read is left out of the answer. |
| Suppression, pin | A key or a record ID | Hold no words. Neither is shown for a record that the caller may not read. |
| Personal export | None. Aidar stores no file. | Each page is read with the rights and markers of that moment |
| Recovery set, a copy on a device, what an AI client has read, an entry at a provider | Outside the reach of the function | Not changed. The answer to the person says so. After a restore the captured markers are applied (section 14). |
| Tables of health and family | None | Always read with the right to the person or the space |

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence. A small model holds cases, entries, links, open items, entries that wait, experiences, single and list proposals with their items and changes, brief sections, claims and log rows. It has the register of paths, both functions with their own role, forced row security, the column rights and the policies above. 6,000 random sequences of making rows, marking, correcting the person and clearing were run, and every row was then read with each of the eight combinations of rights to three persons, 744,416 reads. No row was shown to a caller without the right to every person whose words it holds. In the sequences without a corrected person and without clearing no row without such words was hidden, and every one of 6,144 reads of an open item or a waiting entry with a marker of its own, by a caller with the right to that person, found it (rows touched by a corrected person left out). Two versions of rule 8 failed first: an entry that was cleared inside a case of another person, and a section that rested on it. Without the column health_taken the model shows rows. When a deadline never keeps its own marker, it is hidden from the person it belongs to. With any one of the tables obligation, waiting entry, item of a list, section, claim, experience or proposal out of the register the model shows rows. The marker role could read no word, insert or delete nothing and change no other column, the runtime role could not change a marker, and a caller with the right to one of two persons got DENIED or NOT_FOUND. With six writers making 2,400 records while 400 cases were marked, none was left unmarked with the lock of rule 3, in two runs. In one run without it five were. The restore, the facts of the knowledge model, person_wrote and marked_seq were reasoned and not run. After review round 1 the model got case_id and an event of its own for an item, with a log row, a proposal and its change on that event. In 4,400 further sequences (seeds 1 to 3 with 400 and 4 to 7 with 800) with 538,112 reads, no row was shown without the right and none was hidden without a reason. The event always had the marker of its item. Without for_item_id, or without case_id, in the register the model shows rows. The key of rule 9 was run by itself: with no person, one person, and two persons in either order the second insert failed, 200 times two connections with one key left 200 rows, a marked row did not block a new one, and a role without EXECUTE on ops.marker_key could not write.

## 06 / access

| Entity | Key and main columns | Class |
| --- | --- | --- |
| access.account | account_id, state, created_at, closed_at | C |
| access.identity | issuer, subject, account_id, digest (SHA-256 of issuer, line feed and subject, written with the row). Unique on issuer and subject. No mail address as identity. | C |
| access.tenant | tenant_id, owner_account_id, zone, locale, second_locale, currency, state | C |
| access.membership | tenant_id, account_id, role, state | C |
| access.subject | tenant_id, subject_id, kind, display_alias, managed_by_account_id, state. A subject is a person records are about, never a login. | T |
| access.grant | tenant_id, grant_id, grantee_account_id, subject_id, purpose, record_types, valid_from, valid_to, state, epoch | C, readable by its grantor and grantee through api functions |
| access.session | session_id, account_id, tenant_id, verifier, created_at, last_used_at, idle_expires_at, absolute_expires_at, revoked_at | C |
| access.connector | tenant_id, connector_id, provider, account_alias, scopes, encrypted_token_ref, state, epoch | T, token columns C |
| access.consent_event | tenant_id, consent_event_id, connector_id or client_grant_id, action, scopes, actor, occurred_at | T, append-only |
| access.widget_grant | tenant_id, widget_grant_id, account_id, verifier, fields, health_subject_id, session_id, grant_version, expires_at, revoked_at | C |
| access.device_binding | tenant_id, binding_id, subject_id, verifier, enabled_types, zone, grant_epoch, paired_session_id, expires_at, revoked_at | C |
| access.client_grant | tenant_id, client_grant_id, account_id, client_ref, client_name, identified_by (registered, metadata_document or self_registered), client_address, redirect_host, only_this_device, scopes, health_read_subject_ids, health_write_subject_ids, family_space_ids, replaces, epoch, created_at, connected_at, last_used_at, revoked_at. Token verifiers sit in the helper table access.client_token. | C |
| access.client_request | request_digest, tenant_id, account_id, answer (approved or refused), answered_at, client_grant_id. Unique on request_digest alone. Pending authorization state of section 14, never exported. | C |
| access.operator_task | tenant_id, account_id, task_ref, encrypted_token, key_no, set_up_at, last_start_state. One per account. The client of the task is the writer of mail_request in access.writer_role and stands nowhere else. Never exported. After a restore the person enters it again. | C |
| access.writer_role | tenant_id, account_id, function (mail_event, mail_slot, mail_request, morning_brief, effects), client_grant_id or null, left_open, row_version, set_by (person or connection), set_at. Unique on tenant, account and function. | C |

The grant epoch is one integer per tenant, raised by every change to a grant, membership, connector scope, meeting binding, access to a family space or closure. A context older than the current epoch is rebuilt, never reused.

Two helper records serve the settings screen. access.export_request holds request_id, account_id, tenant_id, areas, health_subject_ids, requested_at, ready_until, state (open, closed, failed) and the change number of the tenant at the request. access.closure_request holds request_id, tenant_id, requested_by, requested_at, cancel_until, state (requested, cancelled, running, done). Both are class C and reached through api functions of the account itself.

1. An export for a person is not a file on the server. The request fixes the areas and the people. The app then reads page after page, each with the present rights of the caller, and puts the file together on the device. Aidar stores no copy. A health area is included only when the person chose it, one subject at a time, and only while the caller holds health.read. The last page returns the number of rows per area, and whether the data changed since the request. One open request per account, valid for 24 hours (architecture default). This has nothing to do with the recovery export of section 14.
2. A closure needs the owner of the workspace, a valid session and the typed word. It asks for no second sign-in (BRD ID-06). It waits 14 days (PAR-41, which the Owner confirms before public registration opens), and until then every page of the owner shows the notice with Cancel. GET /session carries the state for it (API 05D). Until cancel_until the workspace works as before and the owner can cancel. Then a job revokes every credential and binding, raises the epoch and deletes the content of the tenant in bounded parts with tombstones (What a closure does, below). Records of another member's workspace, rows that others contributed to a family space, and every file at a provider stay. After a restore an open request starts its waiting time again, so that a request cancelled after the restore point deletes nothing, and a closure that was already done is applied again before anything opens.

What a closure does.

1. The job. The request writes one ops.job of the kind closure in its own transaction, with the ID of the request in object_id. A cancellation ends it in the same transaction. Its right to run comes from that request alone: it belongs to the tenant of the job, and it is requested and its cancel_until has passed, or it is running. Nothing else counts for this kind: not the access list, not the grant epoch, which every change of a grant or a connection in the 14 days raises, and not the state of the tenant, the account or the membership, also when the membership row is gone. ops.claim_jobs and access.resolve_credential both test exactly this, and only for a job of the kind closure on the route job:closure. Any other job on that route, and this kind on any other route, gets no context. While the request is not due the job stays where it is, without a lease and without an attempt, so a restore that starts the waiting time again needs no change of the job. The context carries the tenant and the present epoch, and no purpose, no person and no space, so it reads nothing for anybody.
2. The first part is one transaction and one function, access.begin_closure, owned by aidar_ctx, which holds the rows of sign-in, grants and family spaces already. It locks the request, and goes on only when the state is requested and cancel_until has passed, so a cancellation and the job can never both win. It sets the request to running, the tenant and the account to closed, raises the epoch, hands over or ends the family spaces (section 13, rule 10), deletes the sessions, widget grants, tokens and device bindings of the account, or empties the verifier of one to which another row refers, empties the encrypted token of each connector, ends every other job of the tenant, and deletes the identities of the account. From its commit on no credential of this account gives a context, and nobody reads anything of this workspace.
   It also marks each family space that goes with this closure, with the ID of the request in ended_with: a space whose last access without an end was one of this account, whoever made the space, and a space of this workspace that was dropped.
3. The other parts. access.erase_workspace tests in every call that the job is of the kind closure and that the request of its tenant is running. It deletes at most 1,000 rows in a call (architecture default), rows that nothing refers to first. Two tables that refer to each other are deleted in one statement, a row together with all its counterparts, and such a group may be larger than 1,000. Each call is one transaction. The run goes on until its requests are used, and the next hourly run goes on from there. A part that fails changes nothing and is tried again. ops.job holds attempt and error_class as for every job, without a word of the tenant. After three failures in a row the job waits a day before each further try, and the rule that ends a job after repeated failures does not hold for this kind. The release check names every closure that has been due or running for more than two days, for the operator of the deployment. A closure never goes back.
4. What is deleted. Every row of the tenant in a table whose register row says erase with the closure. ops.export_object has the column erase for it: closure, or stays with the reason. The release check fails for a table with the column tenant_id and without that entry, so a table that is added later cannot be forgotten. It also fails for a foreign key from a row that stays to a row that goes. ops.job goes last, and the row of this job with the end of point 6.
5. What stays. access.account and access.tenant with their state and dates, access.closure_request, the tombstones and the journal. They hold identifiers and times. Rows that the person contributed to a family space that goes on stay, as the page of the closure says: the policy for DELETE on a family table admits only the rows of a space with ended_with of this request, by whomever they were contributed, and the job does not count the others as left. What somebody else holds stays, and so does every file at a provider.
6. The end. When no table has a row left but that of this job, one transaction sets the request to done and deletes the job. A later sign-in of the same person makes a new and empty workspace, when they are on the access list.
7. The encrypted recovery sets keep the rows until they are deleted, at most eight weeks after the closure (Migration, Recovery and Test Approach, RSTO-07). The page of the closure says so. A restore erases a workspace that was closed in the captured state by the same order before anything opens. It also makes the job for each request that is requested or running and has none.

access.client_token holds, per client grant, the verifiers that begin_request accepts. Under option A of Owner decision OD-A4 the authorization library keeps OAuth tokens in Workers KV and this table holds one binding credential per grant. Under option B it holds the access and refresh token verifiers themselves. No other table changes with that decision.

Access of an external AI client. API 06 has the page and its fields.

1. Two lists. health_read_subject_ids belongs to the scope aidar.health.read and health_write_subject_ids to aidar.health.write. A CHECK constraint joins each scope with its list: the scope is present exactly when the list is not empty. A second one admits aidar.review only together with aidar.health.read. A medical review works only for the people of the reading list.
2. At each call access.resolve_credential takes the people whom the member may read at that moment and keeps those of the reading list, and does the same for writing with the writing list. One list never serves the other right. A person who is only on the writing list falls under Write without read (section 05). family_space_ids belongs to the scope aidar.family.read in the same way: the scope is present exactly when the list is not empty, and at each call only the spaces count that the member may see at that moment. It is for reading only. No client writes a family row.
3. A grant is what one answer of a person gave. Its scopes and lists are never changed afterwards. More access is a new grant, and less access is the end of the old one. A CHECK cannot see an earlier value, so aidar_ctx has UPDATE on connected_at, last_used_at and revoked_at only.
4. The approval creates the grant without a token. connected_at is set when the client exchanges its code. Until then the grant is in no list, gives nothing, and is revoked when the code has ended.
5. When the answer replaces an earlier grant, that grant stays valid until the exchange and is revoked in the same transaction as the exchange. So neither a refusal nor a code that is never used takes the present access away. Revoking a grant also revokes every grant that names it in replaces and is not connected yet, so a person who ends the access in Sources ends the waiting addition too.
6. access.client_request is written in the transaction of the answer. The unique digest lets the first answer win, also over a second tab and another account. Rows older than one day are removed.
7. consent_event records granted for the new grant and revoked for the old one, with the reason replaced. The lists of people are read from the grant and are not copied.

The designated writer of a function (TA MCP-03).

1. A function belongs to one account: its own sources (owner_account_id), its own brief and the approved changes to its own calendars, task lists and files. The writer is one connected grant of the same account whose scopes hold the scope of the function: aidar.events.write for mail_event, mail_slot and mail_request (which function a source has is in rule 7), aidar.brief.write for morning_brief, aidar.effects for effects.
2. Only the signed-in person names, moves or empties it, for the own account. No client can. The function takes a lock on the row, compares the expected version and writes one audit row.
3. A client that is connected takes each function that it covers and that has no writer, in the transaction in which it is connected. It never takes one that the person left open (left_open), and never mail_request, because only the client of the task that a press starts can use it. PUT /mail-reader names it. A client that is already connected never moves up by itself.
4. When the access of the writer ends, client_grant_id becomes null in the same transaction. When a new grant replaces it, the new grant takes the function in the exchange when its scopes cover it, otherwise nobody.
5. A write of a function reads the row under a share lock. A move is therefore complete when it is answered: no write of the earlier client is stored after it. The earlier client gets DENIED and keeps its read tools. list_pending_actions answers only the writer of effects, so two clients do not work on the same list. A change that the earlier client received directly before the move can still be on its way. The new writer therefore looks for the intended state at the provider before each write, as always (Operator Contracts R4). report_effect of an attempt that the earlier client had already received is still accepted, so that a change made at the provider is never lost from the record. Who had received it is not recorded: section 09, Carrying out an approved change, rule 6 says which report counts.
6. A move changes no boundary, no coverage and no stored result. A slot that the earlier client began and did not close stays without closure and is shown so.
7. Which function a call belongs to. A mail source whose inbox has the mode event belongs to mail_event, with all its folder classes. A mail source whose inbox has the mode slot, every calendar and every task list belong to mail_slot. A call that names a read_request_id belongs to mail_request. submit_event, report_coverage, report_calendar, report_tasks and close_run are writes of the function of their source or run. submit_event and report_coverage for a source of another function are DENIED. Reading tools, get_receipt and report_effect belong to none.

access.service_credential holds the credentials that are not a person's: the scheduled handler, the recovery export, the migration loader and the restore utility. Columns: credential_id, kind (job_service, export, loader or restore), verifier, session_role, state, created_at and rotated_at. Class C. access.resolve_credential accepts a service credential only when the session user equals session_role, so the export credential presented by aidar_app resolves to nothing. Resolving a service credential writes nothing, so the export can run in a read-only transaction. No service credential is ever exported (section 14).

The access list and the functions that make or change a credential. access.complete_sign_in, access.exchange_code and access.rotate_refresh take the same array and test it first, before a code or a refresh token is marked as used, so a refusal ends no grant. access.revoke_token takes none, because it only takes access away. Nothing about a refused person is stored, and no table holds the list.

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
  health_subject_id uuid,                -- the marker of section 05
  health_also   uuid[],                  -- further persons, section 05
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
| Business identity | A unique index on the proven business key of each domain table, for example tenant, subject, domain, issuer, instance and term on life.event. Ambiguity creates a held intake row, never a merge. In a table with a marker the key ends with the marker and key_row, in which empty equals empty (section 05, When a marker is set later, rule 9). |
| Stale edit | UPDATE of the identity row WHERE row_version equals the expected value. When no row was changed, the function reads the row once more in the same transaction under the rights of the caller. Not there, or not visible: NOT_FOUND. Another version: STALE_VERSION with the current permitted values. The expected version in a state that does not allow the change: INVALID with the reason that the route names. It never answers as if the change were made. For the review of a claim the current values are its state, the last decision and its date. For a section of the Wiki they are the number of the present revision, its text and its time. |
| One transaction | Fact version, evidence link, receipt, audit, Daily Log entry, outbox row and tenant clock are written by one api function call. |
| Independent readback | A second request through a read function. The write function never returns the record as proof. |

| Entity | Key and main columns | Class |
| --- | --- | --- |
| ops.receipt | Above | T, append-only |
| ops.audit_event | tenant_id, audit_id, actor, principal_kind, action, object_kind, object_id, outcome, reason_code, occurred_at. Identifiers only, no values. The opening of an original writes one row with the evidence ID and the outcome, never the address or the name of the file. Audit rows do not move the change number. | T, append-only |
| ops.outbox | tenant_id, outbox_id, kind, object reference, created_by_receipt, state | T |
| ops.job | tenant_id, job_id, kind, scope, due_at, state, attempt, lease_verifier, lease_generation, lease_expires_at, grant_epoch, error_class, ended_at (when it was completed or ended) | T, lease columns C |
| ops.exception | tenant_id, exception_id, kind, reason, detail (numbers, days and times of a kind that needs them, such as calendar_emptied, never a word of a source), business_key (a digest, for a line that a later write of the same thing closes), object reference with its revision, owner_account_id, folder_subject_id, row_version, first_seen, last_seen, state, next_action, closed_by, closed_reason, trigger_ref (for a notification without a message, section 08, rule 4), sender_key and sender_domain (for an urgent mark of a mail, section 09, Urgent notices) | T |
| ops.run | tenant_id, run_id, domain, kind, trigger, origin, scope, slot_local_date, slot_local_time, zone, started_at, ended_at, status, coverage, counts, outputs, rule_version, summary, next_step, next_review_on, legacy_fields, legacy columns. Section 14 maps the inherited run fields. | T |
| ops.tenant_clock | tenant_id, change_seq, changed_at, marked_seq (the change number of the last marking, section 05). One row per tenant, helper table. | T |

ops.tenant_clock.change_seq increases by one in every committed write transaction of the tenant. It is the version stamp of TA UI-04 and the committed ingestion sequence of TA 16A step 2. A poll compares one integer.

What the daily run removes. ops.expire_rows runs once a day under the service credential of the scheduled handler, on the route service:expire, at most 1,000 rows of each table in a run. Work of this kind belongs to no workspace and needs no entry in the access list.

| Rows | Leave |
| --- | --- |
| access.session, access.widget_grant | 30 days after they ended, were revoked or passed their last limit, and not while another row names them |
| access.client_token | 90 days after the token was replaced or ended. Until then the reuse of a replaced refresh token still revokes its grant. Later it is refused like an unknown one. |
| access.export_request, family.join_link, source.upload | 30 days after their end |
| ops.job, ops.outbox | 30 days after they were completed or ended, for a job counted from ended_at. A job of the kind closure only when its request is cancelled. One with an open line in ops.exception stays. |
| report.generation and the tables that carry a generation | When their part is no longer shown, by the rules of Generations of a projection below |
| access.client_request | One day after the answer, as section 06 says, by the function of aidar_ctx |
| ops.receipt, ops.audit_event | Not at all, until the Owner has set a period (DD-O2). The period is a setting that is empty at first, and empty removes nothing. |

The ages are architecture defaults. No row with content of a person is in this table, except the rows of a generation, which are copies of what stands elsewhere. The daily run also ends every upload whose time is over and empties its encrypted_address, through a function of aidar_ctx, so aidar_eraser has no right to write there. Everything else leaves only by forgetting, by the end of a pairing or by a closure.

Generations of a projection. A projection is built into a new generation with a number of its own. report.generation (section 14) says for each kind and number which part is shown. A part holds the records of exactly one set of persons, and carries that marker: nobody, one person, or the two or more persons of a record that concerns them all. Two markers are the same when ops.marker_key gives the same value (section 05, When a marker is set later, rule 9). A builder writes only the parts that it may read and write, so the parts of one number need not end together: a part of an older number stays shown while the others have gone on.

1. Which rows stay. A row of a table that carries a generation stays while the register has, for its kind and number, a part with the marker of the row itself that is live, or that is being built and was started less than six hours ago. Every other row leaves, without a further waiting time: nothing reads it. The number alone never decides. That covers the rows of a part that was replaced or refused, and a row that took a marker later (section 05) and has no part of that marker under its number. It never touches a part that is shown.
2. The register row of a part leaves after its rows: when the part has ended, or was started six hours ago or earlier and never shown, and no row with its number and marker is left. The function asks whether rows are left, and not a policy. The rows of the highest number of each kind stay, so that no number is given twice. report.projection_history stays.
3. At most 50,000 rows of each such table leave in a run, in place of 1,000 (architecture default, to be measured by DD-04). A rest leaves in the next run.
4. A generation that was started more than one hour ago is not switched any more. It is refused like one that was changed meanwhile. So no part can be shown while its rows leave.
5. No generation of a kind is opened while five numbers of that kind beside the live one have a part that belongs to nobody, which each generation has. The answer names the limit, what is shown stays, and a rebuild that still meets the limit after the additional run leaves a line in ops.exception. The scheduled handler calls ops.expire_rows once more in a pass that has a rebuild due while this limit is reached, before the rebuild.
6. The job builds a kind at once when nothing is shown for the present grant epoch, and otherwise when something was written since and what is shown is more than 12 hours old (architecture default). The job keeps the grant epoch of its last claim, so a change of the epoch makes it due. One claim gives out at most two rebuild jobs, so that folders and closures keep their place in a run. Until then the page says as of when it is.
7. Forgetting a record takes its rows out of every generation, and not only out of the one that is shown.
8. A record of two persons stands in the part of the two and in no other. A reader gets a part only with the right to every person of its marker, so somebody with the right to one of them sees neither the row nor that a part is missing. A builder writes such a part only when its context may read and write for all of them. The set of parts that a build needs is the set of markers that stand in the source tables, read by the builder at its start, so a new pair of persons gets its part with the next build. Until then, and while a part that the reader may see is missing or older than the others, the page says as of when it is and that it is not complete for the persons that the reader may see.

The address of a record (API 07). api.open_record takes one ID and looks for it by primary key in a fixed list of tables: receipt, event, obligation, proposal, exception, node, filing, brief, review and the health tables. It runs as the caller, so row security decides. It returns kind and surface, or nothing. A health version leads to its identity, which then shows its current state or that it has none. A receipt leads to its record or to the item that waits for review, when the caller may see that, and otherwise to the receipt itself.

Jobs. The scheduled handler presents a service credential to ops.claim_jobs, a SECURITY DEFINER function that selects due rows with FOR UPDATE SKIP LOCKED, writes a new lease verifier, generation and expiry, and returns only job IDs and lease secrets. ops.claim_jobs takes the access list and leaves out every job whose account has no entry (section 05), except the job of a closure, which it takes by the closure request alone (section 06, What a closure does). A job that is left out stays due, without a lease and without an attempt, and does not take the place of another one in the page. Work that belongs to no workspace runs under the service credential and needs no entry. Each job then runs in its own transaction that starts with begin_request('job', lease verifier, route, allowed). The context is the tenant and scope stored on the job, checked against the current grant epoch, except for a closure. Completion compares lease_generation. A job never holds a transaction open across network I/O (TA JOB-01).

## 08 / source

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| source.connection | tenant_id, connection_id, connector_id, provider, account_alias, owner_account_id, state (active, paused, expired, disconnected or removed), row_version | Account registry, TA 10A. owner_account_id is the account that authorized the source. row_version is for If-Match: every change of the alias, the state, a folder or an exclusion raises it by one. A sweep or a coverage report does not. For the kinds calendar and tasks also list_ref and list_name (the reference and the name of the one calendar or list, set by the first list that is read) and write_allowed (section 09, Carrying out an approved change, rule 1). |
| source.drive_binding | tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, root_chain (the IDs of the folders above it, as last verified), label, policy_epoch, knowledge_enabled, state (active, unverified or removed) | One selected folder with one sweep. Unique on connection, drive and root while it is not removed. The rules are below (Folders, exclusions and what a sweep may read). |
| source.scope_rule | tenant_id, scope_rule_id, connection_id, drive_ref, drive_binding_id (the folder it was entered for, or null for the whole account), kind include or exclude, target_ref, reason (personal_vault, private, photo_collection, mobile_sync, former_folder or other), note, effective_from, ended_at | Exclusions win, for the whole account. include is only the answer of a person to an unknown location (rule 7). |
| source.folder_binding | tenant_id, folder_binding_id, drive_binding_id, logical_destination, subject_id, state | Inbox destinations, TA 09. The folder at the provider is that of the drive_binding. |
| source.drive_item | tenant_id, drive_item_id, connection_id, drive_binding_id (the innermost root that holds it), native_item_ref, parent_ref, kind (file or folder), current_revision_id, last_seen_at (empty while the item is out of scope), removed_at | Unique on tenant, provider, account, drive and native item |
| source.item_revision | drive_item_id, revision_ref, size, digest, modified_at, name_label, observed_at | Unique on item and revision. Identity and revision stay apart. |
| source.filing | tenant_id, filing_id, item_revision_id, document_date and precision, service_code, domain_class, counterparty_contact_id, subject_id, title_label, event_id nullable, filed_at, legacy columns | One per filed revision. event_id only for a verified occurrence. |
| source.evidence | tenant_id, evidence_id, kind (item_revision, mail_reference, meeting_note_revision, user_statement, operator_readback), reference columns, reported_through (the client grant of a statement made in an AI client, otherwise null), observed_at, availability | availability is available, revoked, suppressed or unverified |
| source.locator | evidence_id, page, region or position, label | Never a text excerpt |
| source.intake | tenant_id, intake_id, folder_binding_id (null for a named item outside every destination), item_revision_id, state, lease columns, page_coverage, held_reason (also owner_needed), named_by (the client grant that named it, otherwise null), owner_account_id (set while the file is unsorted, otherwise null), row_version | State machine of TA 11 |
| source.coverage | tenant_id, connection_id, folder_class (inbox, sent, junk, drafts, archive, other, calendar, tasks, drive_inbox, drive_knowledge), mode (slot, event, on_request, not_connected), slot_times, grace_minutes, slots_from, verified_through, last_outcome, last_outcome_at, open_failures, range_marker, gap intervals, moved_mail_unknown, last_event_at, last_check, slot_outcome, slot_outcome_at (the outcome of the latest report of a slot, rule 8). For the class calendar also near_until, full_verified_through and full_until (Reading a calendar, below) | One row per source and folder class. The writers and the slots are described below the table. verified_through advances only on a verified range (TA TIME-05). range_marker is an opaque provider position reported by the operator, never a link and never content. A null verified_through means that contiguous coverage was never proven. |
| source.source_event | tenant_id, source_event_id, connection_id, message_ref, attachment_ref, occurrence, event_id | Unique on tenant, account and message |
| source.read_request | tenant_id, read_request_id, account_id, provider, connection_ids, asked_at, start_state (sending, sent, refused, limited, unavailable or unknown), start_reason, run_url, claimed_by (client grant), claimed_at, lease_until, closed_at, outcome (closed, closed_with_gaps, not_started or replaced), folders (per folder class the start and what was reported), counts (with marks, so that nothing counts twice). Neither holds text or the name of a message. | One press on a mail button. Readable only by its account. The states that the person sees are computed when it is read (API 05C). No timer closes a row. Kept and removed like ops.run. |
| source.upload | tenant_id, upload_id, account_id, folder_binding_id, health_subject_id, mime_type, size, state (opening, open, completed or expired), encrypted_address, key_no, started_at, expires_at, ended_at, item_revision_id | Unique on tenant and upload_id. Never exported, encrypted_address is a column of class C. No name of the file. An open row past expires_at counts as expired for every reading. |
| source.projection_source | derived object kind and ID, evidence_id | Dependency list used by every derived record |
| source.scan_checkpoint | drive_binding_id, current folder, folders that wait, cursor, generation, verified_at, last_outcome, last_outcome_at | Advanced only after verification. One row per root, made with an empty outcome when the root is added. |
| source.meeting_binding | tenant_id, meeting_binding_id, provider, workspace_ref, folder_ref or note_ref, epoch, earliest_accessible_date, last_verified_revision_at, state | TA 08B steps 1 and 5 |
| source.meeting_revision | meeting_binding_id, note_ref, revision_no, digest, meeting_start and zone, occurrence_event_id, occurrence_link_state, observed_at | Unique on binding, note and revision. No note text. |

### Who writes a coverage row

| Source and folder class | Mode | Slots | Writer |
| --- | --- | --- | --- |
| Outlook inbox, sent, junk | slot | The operator's slots, hours 08 to 22 | report_coverage |
| Gmail inbox | event | none | report_coverage |
| Gmail sent and junk, until CP-05 proves the trigger. Drafts and archive of any account. | on_request | none | report_coverage |
| Calendar, of any provider | slot | The operator's slots, as for Outlook. The slot operator reads the calendar in the same run (Operator Contracts R2). Until such a run has reported it the row stays unverified. | report_calendar, and report_coverage only for a reading that failed |
| Task list, of any provider | slot | Two slots a day, hours 08 and 22, in the run of the slot operator | report_tasks |
| Drive with an Inbox destination, drive_inbox | slot | The hourly sweep of Aidar inside its active window (TA JOB-05) | The reconciliation function of Aidar, in the transaction that records its result |
| Drive with knowledge folders, drive_knowledge | slot | One slot a day, the first sweep of the active window. No further trigger and no extra database wake. | The same |

1. The transaction that activates a connection, a drive binding or a folder binding creates its rows, with last_outcome empty and, for every mail and calendar class in every mode, slots_from as the time of the activation. An empty outcome is not verified, so a new source is a gap until its first successful read.
2. slot_times are local times in the zone of the tenant. A slot is expected from slots_from on, in mode slot only. In every mode slots_from also says from when on a source must have been read (rule 6). A row that was made without it gets the time at which its connection was activated, by the migration of the step that needs it. No report and no reading changes it, and a connection that is connected again (Folders, rule 10) keeps it for its mail and calendar classes. grace_minutes is the time that a slot may be late, proposed default 60. Changing them is a live-rule change and is written in the same transaction as the new rule version.
3. last_outcome is completed, partial, held or failed. Every report writes it with its time, also when verified_through does not move.
4. In mode event a message that fails, is held or is read in part opens one ops.exception for that message reference. open_failures is the number of these lines that are open, written new in every transaction that opens or closes one. A later completed report for the same reference closes the line, and so does a person. A completed report for another message changes nothing, so a later success never hides an earlier failure. Each read of a message is one attempt with a number, which is part of the request key. get_context names the messages with an open line and the number of the next attempt, so that a later run of the same role can read them again. Aidar starts no such run. In mode slot open_failures stays 0, because the next completed range starts at the stored position and covers the failed one.
   - The number is counted anew from the lines each time and is never raised or lowered by one. So it does not matter who closed a line, and in which order: after a person closed it, a completed report for the message changes nothing, and after the report a person finds it closed. A failed report for a message whose line a person closed opens the line again.
   - A notification that names no message, or whose message cannot be found out, has no message reference. The operator reports it with outcome held and the identity of the trigger (trigger_ref: the history position or the notification ID that the provider gave). The line then has the trigger as its reference. The next good message does not close it. It closes when a completed range that started at the stored position moves the boundary and was read after the notification came, because that range covers it, or when a person closes it. A range without a start position closes no such line, because it does not see an older message that was moved into the folder. It is not in open_messages, since there is no message to read again. get_context names the number of such lines per source as open_triggers, and while it is above 0 the operator reads the range from the stored position.
   - A range of a source in mode event that fails, or that is read in part, opens a line of the same kind under the reference of its run. It closes in the same way. No range by time closes a line of this kind, also not the first range of a source. Where the provider gives no position, only a person closes it.
5. drive_inbox covers all Inbox bindings of the connection. Its verified_through is the earliest successful reconciliation among them, and its last_outcome is completed only when the latest reconciliation of each one completed. The same holds for drive_knowledge and the knowledge bindings. The transaction that ends a sweep, or that adds or removes a root, computes both from the rows of source.scan_checkpoint. A root without an outcome makes the class unverified. For a count only source.coverage is read. A root with both purposes is read in the hourly sweep, and its result counts in both classes.
6. A completed range moves verified_through only when it starts at the stored position. Without a stored position it moves it when the range starts at or before verified_through, or when nothing was ever verified and the start is slots_from or earlier. While slots_from is missing, no range moves it. A range that starts elsewhere is stored with its outcome and moves nothing, because the hole between them was not read. range_marker becomes the end position of the report that moved the boundary, and empty when that report has none.
   A stored position that the provider no longer accepts. For the mail classes a range that names no start position also moves the boundary of a source that has one, when it starts in time at or before verified_through, because nothing lies between. A range that names another start position than the stored one moves nothing. This rule and the one before it are for mail. A calendar has no position and is read as a state (Reading a calendar, below).
   The end of a range is the position, and the time, that the provider had before the reading began. The operator takes it first and reads then. A message that comes in during the reading lies behind this end and belongs to the next range. Aidar refuses a range whose end is later than the start of its reading (read_started_at) as INVALID. A reading by time does not see an older message that was moved into the folder meanwhile, because the provider lists it by the day on which it was received. Aidar sees such a range by its missing start position while one was stored, and GET /sources shows beside the boundary that moved older mail may be missing since the last position that was lost (moved_mail_unknown). This mark changes no count and ends with the next range that starts at a stored position.
   References of a provider. A reference is stored as the provider gives it. One function of the contracts package checks and writes it for every tool and route: letters, digits and the characters . _ - = + / @ : are accepted in it. For a Microsoft source it turns a tilde into an equals sign, because Microsoft uses none and the first operator packs wrote it so. The same package has the one function for the form that stands in a request_key, in which every character that a key does not allow becomes a tilde. Nothing reads a reference back out of a key. An address of the provider is built from the stored reference with percent encoding.
7. A report of a reading time in the future, or of a slot that has not begun, is INVALID. A boundary in the future would hide slots that nobody has read.
8. A run is closed as closed only when nothing is missing. For a slot: every folder class that the run had to read has a completed report for this slot (for a calendar or a task list a complete list of report_calendar or report_tasks), and its verified_through has reached the slot. Whether the report of the slot was completed goes by slot_outcome, which every report of a slot writes, also report_calendar and report_tasks with their last part, and a reading on request never. So such a reading neither hides a slot that failed nor fills it. The run had to read every class in mode slot of every source that belongs to its account and function, also of a source in the state expired, paused or unverified, which then counts as missing. A source that is disconnected or removed does not count. For an event: no line of rule 4 is open for the source. For the brief: the edition is stored and verified. Otherwise the answer is closed_with_gaps. A completed last report alone is not enough, because it can leave a hole. The answer names what is missing, at most 50 entries: source, folder class and, for an event, the message reference. A missing source of one person's health is not named, because the receipt of a run carries no health marker. The state is closed_with_gaps all the same, so the list can be empty beside it.
   A slot and a brief are closed once. The run of kind mail_event is one row for an account and a local date, and each run of R1 on that day closes it again under its own request key. Each closing judges the state at that moment, replaces status, coverage and ended_at, and has its own receipt. So a day with a failed message becomes closed after that message was read, and open again with gaps when a later one fails.

9. A reading on request (source.read_request, Operator Contracts R10) reports in mode range under mail_request, for every folder class that claim_mail_read named, and also for a source in mode event. Rules 3, 6 and 7 hold for it. Rule 6 decides whether the position moves. A range that covers a slot does not make that slot a kept one, and a report of a reading never closes a slot run. In mode event the messages with an open line are read and reported again as in rule 4, with the next number.
10. A run of a reading is closed as closed only when each named class has a completed report under this request, its range has moved the position, and the run named no mail that is left. An overlap with a slot run therefore gives closed_with_gaps for the one that reports later. The next reading starts at the stored position and shows whether anything is missing.
11. api.request_mail_read ends an earlier request of the same account and provider as replaced only when that request can no longer be working: no claim 15 minutes after the press, or lease_until in the past. A claim takes the row lock of the request, so one request has one reader.

### Reading a calendar

BRD ACT-03, RULE-05. TA LIFE-04, TIME-04. TA TIME-05 speaks of mail. A calendar is a state and no stream of messages: what counts is what stands in it now. So the operator does not read changes from a position. It lists a window completely, and Aidar compares the list with what it holds. This needs no change feed, which the connectors of the AI clients do not offer, and a missed reading is repaired by the next one. One connection of kind calendar is one calendar.

1. The window. get_context names it per calendar, and the operator takes it as it is. near runs from the first minute of today to the last of the eighth day after it, so that the brief of 06:00 finds today and the next seven days in the last reading of the evening. full runs to the last minute of the thirtieth day after today (the live rule of the calendar window, RULE-05). It is full when no complete full list is younger than 24 hours, otherwise near. Days are those of the zone of the workspace. An entry belongs to the window when it ends after the start and begins before the end.
2. The list. One call of report_calendar holds at most 100 entries. A longer list comes in parts, each with its number, and the last one says that it is the last and how many entries all parts hold. Each occurrence of a repeating entry is one entry of the list. Every part writes its entries at once, with read_started_at as the time of their reading. So an entry that a later part fails to reach is not lost.
3. Complete. The last part with the outcome completed is accepted when Aidar holds as many entries with this reading as the operator counted. Then verified_through becomes read_started_at, and near_until the end of the window. A full list also sets full_verified_through and full_until, and a near list counts for no day behind near_until. Another number, a missing part or the outcome partial or failed moves nothing, and the values of the entries that came stay. A list of more than 500 entries ends earlier: the operator names the last day that it read completely, and only this day and the ones before it are verified. A reading that started before the one that stands moves nothing.
4. Which days are verified. A day up to near_until has verified_through, a later one up to full_until has full_verified_through, and a day behind it is not verified. The slots decide about late and missed readings as for mail. slots_from, a start position and the comparison of positions have no part in it. The first complete list verifies a new calendar.
5. Which entry it is. A single entry has the reference of the provider. An occurrence has the reference of its series and the date on which it stood in the pattern of the series (occurrence_on), also after it was moved. That date is read from the wall clock in the zone that the provider names for the entry, never from a time in UTC. When a series has two occurrences on one date, or the provider names no series, the reference of the occurrence itself is taken and occurrence_on stays empty. life.external_target holds both, and its second unique key keeps one event for one entry. It also keeps entry_ref, the reference that the provider gives this occurrence itself, as the last reading gave it. The series and the date say which occurrence it is, and entry_ref is the way to find it at the provider. It can change when the series changes, and then the next list replaces it. A change of the time of a series therefore moves its occurrences and makes no new ones.
   An unknown reference can still be an entry that Aidar holds. Aidar decides this with the last part of a complete list, over the entries of all parts. Until then an entry with an unknown reference has an event of its own, written with its part, so it is shown also when a later part fails. When one of the cases below then fits, its target and its reading go to that event, and the event that the list had made is withdrawn with the reason same_as. If a person wrote that event meanwhile, or an open item, case or meeting names it, both stay and rule 10 offers the join. Aidar takes the event when exactly one fits and the list holds exactly one such entry, in this order:
   - the event has a target in this calendar without a reference, because an approved create is on its way, with the same start and the text that was meant for the provider. The reference is stored there. The attempt itself is settled by its report or its check and not by the list;
   - an event of this calendar that the complete list does not hold any more, with the same title, start and end, because some providers give an entry a new reference when it is moved;
   - an event without a target in any calendar, with the same title, start and end and the marker that the entry gets.
   In every other case the entry gets an event of its own, and a similar one is offered to the person (rule 10).
6. What an entry writes. A new one makes life.event with the kind calendar_entry and the state confirmed, one version with title, place, start, end and zone or the days for an entry of whole days, one life.external_target with the reading, and one source.evidence row of the connection. No open item and no reminder. An entry of whole days has dates and no time, its end is the last day, and it moves with no zone. The title and the place are plain text by the rules for free text (section 09, Numbers in words), at most 300 and 200 characters, and no address in them is a link. Notes, the list of guests and dial-in data are never sent. Aidar keeps whether somebody else organizes it, whether other people are in it, the answer of the person (accepted, declined, tentative, not answered) and busy or free.
   A declined entry and one that the provider lists as cancelled are in no agenda and no conflict. One that was not answered is in the agenda with that word.
7. What a later reading writes. The comparison is made per field between three values: the last reading before, this reading, and the event.
   - This reading equals the last one: nothing but the time of the reading.
   - It differs, and the event has the value of the last reading: the event follows. The next version has the value of the provider, the calendar as its source and the operator as its actor. Reminders, and an open item whose due date was the earlier value, move as at an approved change (section 09, A calendar or task change, rule 3). An appointment that a person confirmed follows in the same way, because event and calendar were in step.
   - It differs, and the event has another value than the last reading, because a person, a document or an approved change wrote it: nothing is written into the event. The two values are an open difference or on the way, by rule 6 of A calendar or task change.
   - There is no earlier reading, because the entry was joined by rule 5: a field that the event leaves empty takes the value of the calendar, and one that differs is an open difference.
   The list changes no entry that has ended, because it is not in the window. A calendar says nothing about attendance: no reading makes an item done.
8. An entry that is missing. When a complete list does not hold an entry that Aidar holds for this calendar and this window, the answer names it: entry_ref, and for an occurrence also series_ref and occurrence_on, with the start as last read, at most 50 and the number of all. Two occurrences of one series are two lines. It can have been deleted or moved to a day outside the window. The operator looks up each one by its entry_ref, never by the reference of its series, and reports it with the mode check: gone, the entry with its values, or cannot_read. Each answer repeats entry_ref, series_ref and occurrence_on of the question, and Aidar applies it to that one entry only. gone is also right for an occurrence that the provider returns as cancelled, or that its series does not have any more. When the provider returns something that is not the asked one, such as the series or another date of it, the answer is cannot_read, and Aidar takes an entry with another series_ref or occurrence_on as cannot_read too.
   - The entry with values is a reading like any other (rule 7), also for a day outside the window.
   - gone is a reading that says there is no entry. An event that only calendars support, and that no person wrote, corrected or approved and no open item or case names, becomes cancelled, and its reminder ends. When another calendar still lists it, it stands. Every other event stays as it is, with the open difference no longer in the calendar, and the person answers it.
   - cannot_read, or no report, changes nothing.
   An entry whose last reading is older than the complete list that covers its day is shown with the day of its last reading and the words not seen in the last reading. This is computed and not stored. For whoever sees such an entry on a day, that day is not verified.
   All answers of one check come in one call. When gone would end more than ten events, or more than half of those that Aidar holds for the window when there are at least four, none is ended. The same when more than 50 entries are missing, and then no look-up is asked for. The numbers are those of the days that this list verifies. One ops.exception of kind calendar_emptied asks the account that owns the source, and nobody else sees it. Its column detail holds no word, only the calendar, the first and the last day, the entries that Aidar held for these days (held), those in the list (listed), those that would end (would_end), and the time of the reading. A second such reading of the same calendar replaces the numbers of the open line. It adds no second one. A later complete list for these days that stays within the limits closes the line with the reason replaced, because the question is answered by it. removed_there applies the reading as it was reported, where no later reading says something else. reading_wrong drops it, and the calendar is not verified until the next complete list. So a list of the wrong calendar empties nothing.
   An entry that the list itself names as cancelled is treated like gone: the same events are cancelled, the same ones stay with an open difference, and it counts for the same limits.
   An entry that is listed again after gone is confirmed again with its next version, and keeps its event.
9. Health. The operator says about_health for each entry: yes, no or not_said. yes, or a hit of the fixed health vocabulary in the title or the place, marks the event with the person of the account that owns the calendar, until that person says whose it is or that it is not about health. This answer stands for the entry and the occurrences of its series until the title changes. Marking needs aidar.health.write and aidar.health.read for that person. From a client without them such an entry is not stored, in no part, and the answer counts it as held with no_health_right and names its number in the part. A list with a held entry is not completed: its outcome is held, the calendar is not verified, and one line for the owner of the source says that this client may not pass on entries about health, without a day and without a word. An entry that the client sends without such a word, and whose event it may not read, is held in the same way: the second unique key refuses it, and nothing says why. An entry that the client may not read is never named as missing. It keeps its last reading, and rule 8 shows it as not seen to whoever may read it.
10. The same appointment twice. A mail and a calendar, or two calendars, can hold one appointment under two names. Aidar joins them by itself only by rule 5. Two entries with the same title, start and end make no conflict note. The page of each shows the other one with the offer that they are the same. When the person says so, the calendar entry and its target go to the chosen event, and the event that only the calendar had made is withdrawn with the reason same_as. It is possible only while no person wrote that event and no open item, case or meeting names it, and only when both events have exactly the same marker. Otherwise, and when both stand in the same calendar, the answer is INVALID with has_own_records. The comparison of rule 7 then holds for each target by itself.
   - The person can also say that they are different. life.event_not_same has one row per pair of events: tenant_id, event_id and other_event_id (the smaller ID first, so the answer holds on both pages), the version of each at the answer, answered_by, answered_at. It holds no word, and it follows both events in the register of markers. The offer, same_as_candidate included, is left out while the title, the start, the end and the zone of both are those of the two versions. For a series the title and the local time of day are compared. When one of them changed, Aidar asks again if the two are alike again. The next answer replaces the row, and same removes it.
   - Two different entries at the same time are a conflict, so the note about the overlap is shown from that answer on. The answer needs the right to read and to write both events. An event that is forgotten takes its rows with it.
11. A repeating entry in lists. Search returns one hit for a series in one calendar: the next occurrence, or the latest one when none is left. The meeting brief finds the occurrence before by series_ref and occurrence_on. An event of a whole series exists only when a person changed the series in Aidar. The agenda shows the occurrences and not this event, and a complete list never names it as missing.
12. Who sees it. An entry without a marker is visible to every member with the life purpose, like an entry from a mail. The page that connects a calendar says so before it is connected, and that a calendar of an employer is connected only on purpose (BRD ACT-03).

### Reading a task list

BRD ACT-03, ACT-05. TA LIFE-04. One connection of kind tasks is one list or project that the person named. It is read as a state, like a calendar. Rules 2, 3, 7, 8 and 9 of Reading a calendar hold with these differences:

1. The list holds every open task, whatever its date, and no window. There is no near and no full list. At most 500 tasks, otherwise the outcome is partial and nothing is ended.
2. A task is known by its reference. For one that repeats, occurrence_on is its present due date, and the time of day stands beside it (occurrence_time) when the task has one. In rules 3 and 4 an occurrence is the date with its time of day, or the date alone for a task without a time. Another occurrence is another date, another time on the same date, a time where there was none, or none where there was one. For a task that began or stopped to repeat since its last reading, the due date and the time of that reading stand for its occurrence. When they are the same as now, its open item is the same one, and the target only takes or loses occurrence_on and occurrence_time.
3. A task that Aidar does not know becomes an open item with an event of its own, with title, due date and repetition as the provider states them, and the list as its source. It is joined to an item that is there when exactly one open item without a task has the same title and due date and the same marker. A task without a due date is never joined in this way, because then only the title would speak for it (log N287). The list makes no reminder. Aidar makes no next item for it: the provider moves a repeating task by itself, and the next list brings the next date.
   One exception. When Aidar holds an open item of the same reference for another occurrence, also one that waits, the occurrence that the list shows now gets no item from the list. The occurrence of the target decides, not a date or a time that a person changed in Aidar. The earlier occurrence is then missing, and only the answer to its look-up says whether the present one is the next one or the same one moved (rule 4). Until that answer the earlier item stays open. Its page shows the date and the time that the list has now, and nothing of them is written to it. When the answer does not come in this run, the next complete list names the earlier occurrence again.
4. A task that is missing in a complete list is looked up. completed comes with the time of the completion at the provider. Then the item of that occurrence is done, with the completion at the provider as its evidence and that time as its day, its reminder ends, and nothing is opened again by it later. gone follows rule 8 of the calendar. For a task that repeats, a later due date or time alone does not say that the earlier occurrence was done. Such a task is named in missing with its earlier date and time, and the operator looks for the completion of that occurrence in the record of the provider. The answer repeats that date and time, and carries beside its result the task as it stands now:
   - completed, with its time: the item of that occurrence is done, and the present occurrence gets an item of its own.
   - not_completed, because the provider shows that it was moved to another date or another time: no new item is made. The item follows to the present occurrence (rule 7 of the calendar) and keeps its reminder, its priority and its case. Its life.external_target takes the new occurrence_on and occurrence_time in the same transaction. Only after an earlier cannot_read can an item with this reference, this date and this time be there already. Then nothing is moved. The earlier item ends as cancelled with the link to the other one, and its reminder, priority, waiting state and case go to the other one where that one has none.
   - cannot_read: the present occurrence gets an item of its own, both stay, and the earlier one shows that it is not known whether it was done. No reminder ends. gone counts as cannot_read while the list holds the same reference.
   The write for one reference takes a lock on the reference, and after any answer and any order of reports there is at most one item for one reference, date and time.
5. An item that a person finished in Aidar while the task is open stays done. The two differ, and the person can propose the completion (State of an open item, rule 3).
6. A task that the provider assigns to somebody else is left out by the operator.

### A file that waits in a general Inbox

TA 09 and 11, BRD INB-01 and INB-02. A general Inbox is a folder binding whose destination is not health. Nobody has said yet whether one of its files is about health, and then whose.

1. Such a file is unsorted: source.intake without a marker and without a filed record. In Aidar only the account that owns the source sees it, with the name label. For every other member it is absent, and no count of theirs moves with it. The condition and the policies are those of Exceptions of one source owner (section 09), with owner_account_id, which the function takes from the connection.
2. A client of that account with aidar.intake can claim it, also without a health scope. The claim returns what it needs to open the file with its own connector: intake ID, lease, expected revision and provider reference. The name label, the folder name and an earlier finding are returned only to a client with aidar.health.read for the person of the account. So Aidar tells nothing about the content. That the file itself can be about health is said on the page that allows the client.
3. When the reading shows that the file is about health, the client sends health_found with the submission, or a finding of the domain Health. A word of the fixed health vocabulary in a title counts as health_found. In a folder that is bound to a person's health, and for a file that a person has sorted as being about somebody's health, a client with aidar.health.write for that person goes on. In every other case nobody has said whose health it is, and the owner of the source is not that person by being its owner. The answer is then HELD, with no_health_right for a client without aidar.health.write and with owner_needed for one that has it. No finding and no word of it is stored, apart from the line of an urgent mark (section 09, Urgent notices, rule 5). The item gets the marker of the owner of the source by rule 4 of section 05, its lease ends, and it waits with owner_needed until the person says whose it is.
4. The person sorts a file with POST /intake/{id}/decisions at any time. Health yes marks the item before anybody claims it again. After health no the answer of the person stands for this file: health_found and a word in a title ask no second time, and a finding of the domain Health is INVALID with sorted_by_person.
5. A file in a folder that is bound to one person's health has the marker of the binding from the start, and rule 6 of Write without read (section 05) holds for it.
6. A new revision of a file that waits ends the waiting entry as skipped and makes a new one. The new one takes the marker, the answer that a person gave, and a question that is still open. So a file that waits for its person is never offered without the question because it was saved again. The answer original holds only for the revision that the person saw.
7. A reading in part, with pages_missing, files nothing, and a reading that failed, with cannot_read, keeps the file as failed. Neither is offered again by its destination. A person who names the file, by its ID, its reference or its name, gets a new lease on it. An urgent mark that was read is taken in both cases, as section 09, Urgent notices, rule 4 says. A file whose lease ended without an answer stands behind those that nobody has claimed yet.

### When a later document names the next date

A repeating item makes its next item when it is done (section 09, State of an open item, rule 6). That one has no event, because no document has named it yet. When a document or a mail for the next period arrives, both must become one item.

1. A submission that would make an open item for a new event first looks for a waiting next item. It fits when all of these hold: it has previous_id and no event, it is open or waiting, an earlier item of its chain belongs to an event with the same issuer, kind and instance, the instance is known on both sides, it has exactly the marker of the submission, and its due date is no further from the date of the source than half a step of the repetition and at most 30 days.
2. With exactly one the function sets its event_id to the new event and makes no second item. The due date of the source becomes the due date with the next version, and the reminder follows as at a correction. repeat_anchor and the repetition stay as they are. Priority, waiting, case and what a person wrote stay.
3. When a person set or corrected the due date of that item and the source names another one, the date of the person stays. The item is joined to the event, and the other date is shown beside it with its source until the person chooses, as for any other difference of a correction.
4. With more than one the submission is HELD with several_matches, and a person chooses. With none the item is made as before. Nor are two joined when the instance of one side is not known: the document can be about another policy of the same issuer. Then both items stay, each with its own date and reminder, and the answer names the waiting one as possibly_same. The person ends the one that is not needed. Two lines for one date are better than a date that is gone.
5. The same holds in the other order: done of an item makes no next item when the event of the next period already has an open one by rule 1, so only with an instance that is known on both sides and equal. It sets previous_id of that one instead, gives it the repetition when it has none, and the answer names it as already_there. In every other case done makes the next item.

### Folders, exclusions and what a sweep may read

TA 10, 10A and 10B, BRD SCOPE-01 to SCOPE-05 and SKIP-01 to SKIP-05. The routes are in API 05C.

1. One folder, two purposes. A selected folder can be a knowledge folder (knowledge_enabled), an Inbox (an active source.folder_binding names it), or both. Each purpose is switched alone and counts in its own folder class. With neither there is no sweep of it.
2. A sweep enters subfolders, one folder at a time, each listed by its parent. An allowed folder is stored as a source.drive_item of kind folder with its parent_ref and without a name. A sweep goes at most 20 levels below its root. What lies deeper makes the result partial.
3. A folder inside another selected folder. The innermost root holds the file, for both purposes. The sweep of the outer root lists the inner one as a boundary and does not enter it, whatever its state is, also when it is paused, unverified or without a purpose. So an Inbox with knowledge off never reaches the knowledge area through an outer folder, and a health folder is never read as a general one. An archive below an Inbox is selected as a root of its own without the Inbox purpose, and nothing in it is taken in again. A known file that moves between two folders keeps its identity, and it is no new intake when it was taken in before. One that never had an intake, because it was only in a knowledge folder, is taken in when it comes into an Inbox.
   When an inner root is removed while the outer one stays, the same transaction adds an exclusion for it with the reason former_folder. The outer sweep therefore never starts to read it by itself. The preview says so, and the person can end that exclusion.
4. An exclusion counts for the whole account and for both purposes, also when it was entered for one folder. It wins over every root above or below it. A denied folder is never entered, listed, counted or named. What Aidar knew below it is revoked by rule 9 in the transaction that adds the exclusion, also a root below it.
5. Who ends an exclusion: the account that owns the source, signed in, with a fresh preview. No client has a route for it. personal_vault can never be ended. private, photo_collection, mobile_sync, former_folder and other can, because the person may have named the wrong folder.
6. The Personal Vault of OneDrive. The documents of Microsoft Graph name no property that marks it (read on 30 December 2026), so Aidar does not claim to recognize it. The protection is that a root is an ordinary folder that the person chose, that only its own tree is read, and that everything which is remote, shared, a shortcut or not readable stops there. The root of a drive is refused as a folder. Every OneDrive account shows a fixed line that says what is done: only chosen folders are read, never a whole drive, and the Personal Vault is not to be chosen. It does not say that Aidar has found the vault.
7. An unknown location. Microsoft Graph marks the folders Photos and Camera Roll with the property specialFolder (photos, cameraroll). A root that is one of them is refused. When a sweep meets one below a root, and no rule covers it, the root stops: drive_binding.state becomes unverified, one ops.exception of kind unknown_location is written for the owner of the source (owner_account_id), and nothing below the root is read until the person excludes the folder or allows it. The answer is a rule of kind exclude or include. The line is a processing failure. The folders documents, music and approot are ordinary folders. Google Drive has no such mark, so for it the preview asks the person each time whether a folder holds the photos or the sync of a phone.
8. The chain of parents. Every run of the Worker starts by reading the chain from the root up to the root of the drive, at most 20 steps. A step that is excluded, missing, not readable, remote or shared, or a chain that does not end at the root of the drive, stops the root as unverified. When the chain shows an exclusion, or the provider says that the root itself is deleted or in the trash, the files of the root are out of scope by rule 9. A failure or an expired sign-in changes no scope. The run sends the IDs of the chain with each page, and the database compares them with the exclusions and the epoch again before it stores anything. The steps are subrequests of the run. A run uses at most 40 of the 50 that the free plan allows, for all roots together, and leaves the rest of its work waiting and visible as backlog. A run takes one root after the other and reads only the chains of the roots that it takes. When a folder without an Inbox purpose is due, the run starts with the one that has waited longest and reads its chain and one page. Then come the Inbox folders, and then the folders that are left, the one that has waited longest first. So every root has its turn.
   A root that stopped because it is gone, excluded from above or has an incomplete chain is not lost for good. Once a day one run reads its chain again and nothing else. When the chain is whole and shows no exclusion, the root becomes active again and is due, and its files come back when the sweep has seen them (rule 9). A root that stopped at an unknown location waits for the answer of the person (rule 7). GET /sources names the reason as stopped_by.
9. One rule decides whether a file counts, and it is computed from the place where the file is now. No event has a rule of its own.
   - The place of an item is found by its parent_ref and the parent_ref of each folder above it, up to the first selected root. An item is in scope when nothing on this way is excluded or has removed_at, the root has a purpose, the chain of the root shows no exclusion, and the root is not deleted. The chain is root_chain with the stored parents of its folders. A way that ends nowhere, or takes more than 20 steps to its root, is out of scope.
   - The evidence of a file is available when the file is in scope and was seen since it was last out of scope. Otherwise it is revoked. That holds for the evidence of every revision of the file that Aidar has, so an earlier revision comes back with a newer one. Seen means that a listing showed the item, or that rule 14 found it, and last_seen_at holds the time. The transaction that takes an item out of scope empties last_seen_at.
   - Every transaction that changes a parent_ref, a removed_at, a root, a purpose, an exclusion or a chain computes this anew for all items below the changed place, before it commits.
   - Evidence that a person withdrew or forgot is suppressed. This rule never changes it.

| What happens | What follows from the rule |
| --- | --- |
| One of two purposes is switched off | Nothing changes for the files. With knowledge off they give no node, link, vector or file hit, and facts made from them stay (SCOPE-04). Switched on again, the projections are built anew. |
| Pause, a failure or an expired sign-in | Nothing changes for the files. Nothing new is read, and the coverage is a gap. |
| A folder is no longer selected or is excluded, both purposes are off, the account is disconnected or removed | Everything below it is revoked at once |
| A file or a folder is moved to another selected folder | It stays available with everything below it |
| It is moved to a place that is excluded or not selected, or is deleted | Revoked with everything below it, when a sweep or its question finds that |
| It comes back, or its folder is selected again | Available when a sweep has seen the file itself. The facts that rest on it are visible again as they were, with every correction made since. What waits for a person because of it waits again (rule 16). |

10. Disconnect switches knowledge off, ends every folder_binding and removes every drive_binding of the account. The exclusions stay. Connecting the same account at the provider again uses the same source.connection and starts with no folder. An account counts as the same by the immutable identifier of the provider and never by its address.
11. One change is one transaction: rules, roots and destinations, row_version, the epoch, availability, coverage rows, and the end of running sweeps. An exclusion raises policy_epoch of every root of the account, every other change that of the roots it touches. A page that was read under an earlier epoch is refused.
12. A file that moves into a health folder, or from the health folder of one person to that of another. Aidar does not mark it by itself, because marking hides a file and what rests on it from others (section 05, When a marker is set later, rule 7), and a sweep holds no health right of a person. The item is held with owner_needed, no revision of it is read, and the question names the folder. A person with both rights for the person of the folder answers it (POST /intake/{id}/decisions), and health yes calls ops.mark_health. Until then the file keeps the classification that it had. The sweep itself completes.
    A file that leaves a health folder keeps its marker until a person with both rights clears it, also in a folder that is not about health.
13. Connecting an account at a provider, and the consent for it, is no part of these routes. It waits for Owner decision OD-A5 on the Google side and comes with the steps CP-07 and CP-08. Whether the chain of rule 8 can be read with the narrow permission drive.file has to be shown there. Where it cannot, the folder stays refused.
14. What a sweep did not see.
   - When it asks. First the sweep lists every folder of its root that it may enter. Then it takes the known items that are in scope by rule 9, whose place is this root, and that it did not see, files and folders, the highest folder first. An item that has removed_at, or that lies below a folder with removed_at, is out of scope and is not asked about again. It comes back when a listing shows it.
   - The question. The run asks the provider for one such item by its ID, which it may do because the item was allowed, and reads its parents up to a selected root by rule 8.
   - Found. The item is not deleted and not in the trash, nor is a folder on the way, the parents lead to a selected root with a purpose, and no exclusion stands on the way: the parents are stored, all in one transaction, and the item counts as seen. When that root counts as deleted or excluded until then, the run reads its chain anew first (rule 8).
   - Not found. In every other case removed_at is set. Nothing about the new place is stored.
   - A folder that is not found. A person often moves the files out and then deletes the folder. So before removed_at of a folder is set, the same run asks about at most 20 of the items below it that are in scope and were not seen: subfolders first, then files on which something waits for a person (rule 16), then files on which a record rests. Those that are found are stored first, and removed_at of the folder is set in the same transaction after them. An item that was not asked about, or whose question got no answer, goes out of scope with the folder. It never holds the folder back, and nothing that rests on it is lost (rule 16).
   - Files that went out of scope without a question of their own, with a folder, with a root (rule 8) or by a change of the person (rule 4), may lie in another selected folder by now. Then every other active root of the account is due at the next hourly sweep, once and whatever its purpose is.
   - No answer. When the question about an item itself could not be asked, because of a limit or a failure, nothing changes, the sweep is partial, and the next run asks first of all.
   - The end. Rule 9 gives the result for the item and for everything below it. The sweep takes the next item, and it is completed when none is left and every folder was listed. A listing never counts an item in the trash as shown. One that shows a known item stores its parent and empties removed_at. So it makes no difference which of two sweeps comes first. The item keeps its identity and revisions, and one that was taken in before is no new intake. Into a health folder rule 12 holds for each file.
15. A folder that cannot be listed. The provider refuses or breaks off the listing of one folder, but answers another call for the same account in the same run. Then the sweep goes on with the other folders and tries this one again after them, and once more in the next run. When that fails too, the folder counts as not listed in this sweep.
   - Rule 14 then asks about every item except those whose stored way leads through such a folder. These keep their state, because nobody has looked there.
   - The sweep ends as partial. The class stays a gap, GET /sources names the number of folders that could not be listed as not_listed, and the next sweep tries them again.
   - An answer that the folder itself is missing or in the trash is no failure. Rule 14 holds for it.
   - When the provider answers nothing, or refuses the sign-in, the run ends and the next one goes on at the stored position. No folder is then counted as not listed.
16. What rests on a file that is out of scope. This is one rule for every table. No table, trigger or job has one of its own, and a table that is added later follows it too.
   - Losing the scope ends nothing. It puts a row on hold, and the way back needs no decision. The sources of a row are the evidence rows that it names and those that were added to it later, for a proposal also those of the decision that made it. Three states follow from their availability:

| The sources of the row | The row |
| --- | --- |
| At least one is not withdrawn: available, or unverified where the reading of this kind accepts it | In force |
| None is, and at least one is revoked | On hold |
| All are suppressed, because a person withdrew or forgot them | Ended for good, with the state withdrawn or the reason source_unavailable |

   - On hold is computed from source.evidence by every reading and is stored nowhere. The loss of the source changes neither the state nor the row_version of the row and closes nothing. What ends such a row anyway, such as the withdrawal of its event, ends it on hold as well. The row is in no list, count, total, reminder, brief, search, recall and answer of a tool. A call that names it gets NOT_FOUND, a decision too, so nobody can approve or refuse it meanwhile. Its key stays taken: when the same thing is found in another source, that source is added to the row, and the row is in force through it.
   - Back in force the row is as it was, and every test is made then as for any row: the version of the record that it changes, the state of the event, a day that has passed. A term of its own, such as the seven days of a proposed appointment, runs on meanwhile. When it runs out on hold, the job drops the proposal as always. The log row of a drop never carries a word, a name or a time of the proposal, on hold or not: it says that a proposed appointment was dropped after seven days, with the ID of the proposal. The screen takes the words from the proposal itself, and only while it may be shown. A row that a person decided, or whose term ran out, is not opened again.
   - It holds for every evidence row that is revoked, also for a mail whose account was disconnected and for one note that was withdrawn from use, and not for files alone.

| What can rest on a file | While it is on hold |
| --- | --- |
| A proposal that no person has approved (life.proposal, with its revisions and items) | As above. A proposal that a person approved once is never on hold, also not while its correction waits, because the approval carries it. |
| An amount that waits (life.event_evidence with the role waiting) and its line (ops.exception of kind held_message) | The row and the line together. Neither amount can be chosen. |
| A statement of a note that waits (life.meeting_claim), a suggested link, an issue of section 12 or of Knowledge Health, a vehicle notice, and the line of a read that failed, was held or was partial | As above |
| An open item (life.obligation) with its dates, its reminder and its repetition | Never on hold. It stays on Home and in the counts, because a date does not go away when a file moves. closure_evidence_id and repeat_evidence_id are no sources of the item: when they are revoked, its state and its repetition stay. When every source of the item and of its event is revoked and no person entered, approved or corrected it, its words are withheld. It then shows its type and its date, with the reason source_unavailable, and a person can still do, cancel or correct it. Withheld are the title, the amount, the other party and every text that was read from the source. This is so in every reading: the page and the list of the item, Home, the agenda, the outcomes of the Daily Log, the brief, search and the tools. One function gives the words of an item to all of them. A change of the priority, of waiting or of the marker is no correction in this sense. |
| An item of an Inbox (source.intake) and its question, such as owner_needed | It is offered to nobody. A submission for it is HELD with source_unavailable. It goes on from the state that it had. |
| Facts, events, filings, versions, other rows of life.event_evidence | Not shown without another source, as before |
| Health records | No current value, with the reason source_unavailable (section 12) |
| Kept reports, frozen briefs, summaries and topic pages | The piece that rests on it is withheld with the reason, and shown again later |
| Search documents, vectors, nodes | Removed and built anew. They hold no answer of a person. |
| An urgent notice, and the line of an item marked as urgent that could not be filed | Not on hold. They stay open and counted, without the words of the source, because somebody's health can depend on them (section 09, Urgent notices, rule 8). |
| The line of an unknown location | It is about a folder and no file. It closes with the answer, or when its root is removed (rule 7). |
| Receipts, audit rows, the Daily Log, runs | Not touched. The reading of each follows its own section. |

Author's self-check of rules 3, 4, 8, 9 and 14 on 30 December 2026, a model in Python, not acceptance evidence. 20,000 random histories with 57,558 known files. Files and nested folders were made, moved, deleted and restored. Folders were selected, unselected and excluded, also one inside another, and purposes switched. All this happened between the single steps of the sweeps, which also failed or lost their place half way. Then the drive stood still and each root was swept once, in random order. No file out of scope was available, no file in scope was revoked, and no file was available after the exclusion of a folder that Aidar knew to be above it. The earlier wording, which asked only about files whose own folder was listed, left 320 files visible in the same histories. The model always treated an item in the trash as not found, as rule 14, which was rule 13 then, says since the decision of the Owner on 30 December 2026. With the parents alone, as the text said before, 426 files stayed visible in 5,000 histories. Reasoned and not run: the limit of subrequests, pause and disconnect, health folders, suppressed content, revisions, and that Microsoft Graph and Google Drive answer the question by ID as assumed.

A second self-check on 1 January 2027, the same model with the present text of rules 14 and 15, not acceptance evidence. In 20,000 random histories no file out of scope was available and no file in scope was lost. With two folders in each history whose listing always failed, the same held for every file whose stored and true way avoid these folders. Near them 641 files stayed visible that had left the scope, and 2,664 were not seen yet. That is the gap that the source shows. In 3,000 histories in which files were moved to another selected folder and the old folder was then deleted or moved away, 14,245 files stayed in scope. Without the questions below a folder all of them were hidden until the sweep of the other root. With them none was, with at most 15 files in a folder.

A third self-check on the same day, of rules 14 and 16 together, not acceptance evidence. Each file carries six kinds of rows that wait, one in four with a second file as its source. Persons decide rows, withdraw sources, and move, delete, exclude and select between the single steps of the sweeps. In 20,000 random histories with 439,698 rows none ended without a decision or a withdrawal by a person, and after the sweeps every row was in force exactly when one of its sources was in scope. The same held in all 15 cases of clearing up, with up to 80 files in up to 26 folders: the files moved before, during or after the sweep, and the old folder deleted, the selected folder deleted, moved into an excluded one, excluded from above, or no longer selected (1,000 histories each). With the earlier rule, by which a waiting row ends with its file, 24,112 rows of files still in scope were lost in the same random histories. Reasoned and not run: the single tables, the computed reading in SQL, and keys that stay taken.

Availability is the single switch for revocation. Revoking a connector, a binding, a folder or one note sets availability on the affected source.evidence rows in the same transaction that raises the grant epoch. Readers join availability, so denial is immediate and the asynchronous rebuild only removes projections (TA RET-08). revoked can be taken back and ends no row. suppressed is the act of a person and is final (folder rule 16).

## 09 / life

| Entity | Key and main columns |
| --- | --- |
| life.event | tenant_id, event_id, subject_id, domain, kind, business key columns, current_version_id, row_version, state, person_wrote (section 05, When a marker is set later, rule 1), for_item_id (the open item that it was made for, otherwise null; The case and the event of an open item, below) |
| life.event_evidence | tenant_id, event_id, evidence_id, role (notice, term, quote, payment, support or waiting), amount and currency, document_date, revision_no, reason (only for waiting), decided_at and decided_by (when a person chose), linked_at, receipt_id. A child of the event, and evidence_id is a reference that counts for its marker (section 05, When a marker is set later). |
| life.event_version | event_id, version_no, fields, amount and currency, dates with precision, actor, reason, receipt_id, recorded_at |
| life.obligation | tenant_id, obligation_id, case_id (the case it belongs to, or null), event_id (the event of this item alone, never a case, or null), owner, due_at or due_date, state (open, waiting, done or cancelled), priority (high, medium, low or null), waiting_on_contact_id or waiting_on in words, waiting_since, next_review_on, last_check, closure_evidence_id, row_version, beside_event_id (The case and the event of an open item, rule 2). For one that repeats: repeat_every, repeat_unit (day, week, month or year), repeat_from (due or done), repeat_anchor (the first due date), repeat_evidence_id and previous_id (the item before it). made_from_id and made_from_kind: the stated fact whose date it is, or null (Facts that a person states, rule 6). One open row per verified obligation, and for one that repeats one per date. |
| life.reminder | obligation_id or event_id, for_date (the due date or start that it reminds of), remind_on, lead_days, state. Unique on the item or event, for_date and lead_days. |
| life.proposal | tenant_id, proposal_id, kind (VOC-14), current_revision_no, state (proposed, approved, rejected, declined, dropped, withdrawn, closed), first_proposed_at, expires_at (null after the first approval), event_id (the event of a confirmed appointment), record_kind and record_id (what a confirmed entry or rule became), owner_account_id (set for the kinds entry and rule, otherwise null), waits_because (a fixed word, when a switch of its kind is on and the entry waits all the same; section 09, An entry that starts in an AI client, rule 12). The content is in its revisions, described below. |
| life.external_target | tenant_id, event_id, purpose, provider, provider_object_ref, intended_version, last_reading, last_read_at, base_value, base_at, base_origin (person, source or reading), answer (section 09, A calendar or task change, rule 6), occurrence_on (the date of the occurrence when the row stands for one of an entry that repeats, otherwise null), series_ref (the reference of the series when the row stands for one occurrence that a calendar listed; provider_object_ref holds the same value then), entry_ref (the reference of the entry or the occurrence itself, from the last reading; for an entry that does not repeat the same as provider_object_ref). One active row per tenant, event, purpose and provider target, and, once a reference stands, one active row per tenant, provider, target_ref (the connection with its calendar or list), provider_object_ref and occurrence_on, where an empty occurrence_on equals an empty one. occurrence_time stands beside occurrence_on and in both keys for a task with a time of day (Carrying out an approved change, rule 3). |
| life.effect | external_target_id, writeback_kind (VOC-15), attempt_no, before_state, attempted_action, provider_readback, state (VOC-13), error_class, receipt_id, undo (only for a calendar or task change: the reminder and the item that the approval ended or made), legacy columns. End of a change: ended_at, ended_as (withdrawn, closed or moved), ended_decision_no, late_open (section 09, Ending a change). |
| life.membership_plan, life.offer, life.reward_statement | Plans, offers and points statements with expiry lots |
| life.contract, life.invoice | Contracts and receivables with payment_state |
| life.urgent_notice | tenant_id, notice_id, notice_key, kind (critical_result, urgent_instruction, reported_symptom, vehicle_safety), health_subject_id, source_words, marked_by_kind, marked_by_name, evidence_id, locator_id, record_kind, record_id, issued_at, recorded_at, state, row_version, receipt_id |
| life.urgent_notice_event | tenant_id, notice_id, event_no, kind of event (raised, contact_recorded, confirmed, confirmed_affected, corrected, withdrawn, replaced, mark_absent), from_state, to_state, occurred_at, recorded_at, actor, note, evidence_id, and for a vehicle affected, repaired, repaired_on, confirmed_on and confirmed_by. Append-only. |
| life.contact, life.household | Contacts and household administration. Two people with the same name stay two rows until a reviewed merge. |
| life.vehicle, life.trip, life.expense, life.maintenance, life.vehicle_notice | Vehicle records. The notice key is in section 02. |
| life.meeting_claim | tenant_id, claim_id, meeting_revision_id, kind decision or action, statement summary, owner, due date and precision, effective date, locator_id, state (proposed, confirmed, disputed, declined, superseded), review_on, row_version, outcome reference |
| life.claim_decision | tenant_id, claim_id, decision_no, disposition (accept, correct, defer, reject, undo), expected revision, corrected fields, change_kind (correction or later_change), effective_date, review_on, reason, actor, decided_at, receipt_id. Append-only. |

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

What feeds a bucket (BRD NUM-03, fixtures FX-HOME-0412 and FX-DAY-0212):

| Bucket | Members |
| --- | --- |
| overdue | Open obligations by due instant or due date in the selected zone |
| due_today | Open obligations by due instant or due date in the selected zone, and every open urgent notice |
| waiting | Open obligations with a waiting party |
| approval | Obligations that wait for a decision, and proposals in state proposed |
| processing_failure | Approved changes that are not ended and whose latest attempt is failed, ended changes with late_open, events with an open difference to the provider (A calendar or task change, rule 6), intake items that ended in an error, and open exceptions of a processing kind (a failed, held or partial read, an item marked urgent that could not be filed, an unknown location in a folder, a calendar that is suddenly empty, and a message that waits for a person: An amount that waits for a person, below). A refused write of an operator (kind refused_write) is not one of them and stays in Activity. |
| pending_writeback, not in the total | Proposals in state proposed that would change an external provider, and approved changes that are not ended and whose latest attempt is prepared, uncertain or hold |

1. A change is counted by its object: the proposal it came from, or the effect itself when there is none. The proposal, its approval and all its attempts are one object.
2. The latest attempt decides. It is the attempt with the highest number of the approved revision with the highest number. While a corrected proposal is back in state proposed it counts as a proposal only, and its earlier attempts put it in no bucket. A failed change leaves pending_writeback and enters processing_failure in the same transaction. It stays there until a later attempt is verified, or until a person closes it or withdraws the change. A new attempt that a person starts moves it back to pending_writeback. Nothing is retried automatically.
3. For FX-DAY-0212 this gives PROP-PREP under approval and pending_writeback at 09:20, and under processing_failures only at 21:00 with needs_attention 3 and pending_writeback 1.

For the fixture FX-HOME-0412 the four membership buckets hold 7 memberships and the union holds 5 objects. GET /attention pages from the stored snapshot, so a drill-down returns exactly the set that was counted. Overdue, due today and missed slots are computed from stored dates at read time and need no timer (TA JOB-07).

### Urgent notices

BRD MED-07, DOM-09 and AMI-06. A notice stands first on Home until a person closes it.

| Kind | Raised only when | Closed by |
| --- | --- | --- |
| critical_result | The laboratory or a clinician marked the result as critical in the source | contact_recorded, corrected, withdrawn |
| urgent_instruction | A source document carries an instruction that the source itself marks as urgent | contact_recorded, corrected, withdrawn |
| reported_symptom | The person, or a relative who holds health.write for the person, reported a possibly life-threatening symptom | contact_recorded, corrected |
| vehicle_safety | A confirmed recall or a reported safety defect is listed for the vehicle (life.vehicle_notice) | confirmed, with a dated confirmation from the retailer or manufacturer that this vehicle is not affected or was repaired (rule 10). corrected, withdrawn. |

1. health_subject_id is null for vehicle_safety and is required for the other three kinds. A CHECK constraint enforces both directions, so a health notice can never be stored without its marker.
   Marks in a mail. Everybody can send a mail that calls itself urgent. So a mark that stands in a mail, and not in a document that lies in a folder of the person, is taken with these limits:
   - The submission names the address of the sender in marked_by, as the provider shows it. Without it the mark is INVALID. Aidar keeps a digest of it (sender_key) on the notice or the line, and the domain. marked_by_name of the notice holds the domain only.
   - A person who closes such a line or notice with not_urgent, no_mark_in_source or corrected is asked whether marks of this sender still count. With no, sender_key goes into ops.config (urgent.muted_sender, per connection, at most 200). A later mark of this sender raises no notice and no line. The mail itself is stored as always, with the mark the sender calls this urgent, and ranks by its dates. GET /sources lists these senders by domain, and the person can take one off. With 200 senders a further one is INVALID with out_of_range and nothing is closed by that call. The person closes without it, or takes one off first.
   - Home shows at most three open lines that rest on mails of one connection, the oldest ones (architecture default). The others stand behind them as one further entry with their number, which opens the list. None is lost, and each counts. A notice is never put behind a number: it stands by itself, whatever its source is, and does not count toward the three.
   - One item of a mail has one line: the message itself, and each of its attachments by itself. Another reading of the same item, under any extraction revision, adds nothing, also after a person closed the line. A later filing that raises a notice for the item still does so.
   - A mark can come without an event, because most marked mails are no renewal. The evidence is then stored alone and is the record of the notice. The mark of a muted sender without an event stays on that evidence, and no page shows it.
   - source_words is plain text. Control and direction characters are removed, an address of a page or a mail is replaced by the word for a removed address, and the screen shows nothing of it as a link.
2. notice_key is the kind, the record identity and its revision. It is unique per tenant. A replay raises no second notice.
3. The mark comes from the source. source_words holds the marked words only, at most 500 characters. A value outside its reference range, an ordinary laboratory flag and an AI reading never raise a notice.
4. A notice is raised in the transaction that accepts the submission. It is raised even when the rest of the finding is HELD, provided that the person is established. When the person is in doubt, nothing is raised for anyone and the line without content of rule 5 is written instead. For a mail the person is established only when the mail class of the connection is bound to one person's health. The owner of the mailbox is not that person by being its owner, because a result of a child or a parent comes to the same mailbox.
5. Writing a health notice needs health.write for the person, under the same row policies as every marked row. There is no narrower permission, and health.write never gives a right to read (section 05, Write without read). For a row of this table with a marker the two subject lists decide alone, so a health client needs no life purpose. A row without a marker needs life.read or life.write. The write function tests the permission before its first insert, so a missing permission gives HELD and never an aborted transaction.
   A client without health.write, for example the mail operator, raises no health notice. Its submission is HELD, and one ops.exception of kind marked_urgent_unplaced is written for the owner of the source. It carries no marker, no person in words, no words and no topic, only the source reference and the time. When the folder of the item is bound to one person's health, the line holds that person in folder_subject_id, for the one test of the section Exceptions of one source owner. It is a processing failure in the counts and stands directly after the urgent notices, with the text key for an item marked urgent that could not be filed. It opens the original. It closes when the item is filed with its mark, so that a notice is raised, or when a person closes it. A filing without the mark leaves it open. Closing it does not say that nothing was marked urgent (section 12, What was read).
   The kind is limited by the way in: reported_symptom comes only from a signed-in person, through the REST route or through the approval of a symptom that was proposed in an AI client, vehicle_safety needs life.write and a row of life.vehicle_notice, and the other two come only with a locator in the source.
6. An open notice is one member of due_today and of the union. It is never overdue. No separate obligation is created for it. It ranks before every other item. Several notices stand by recorded_at, newest first, then by ID, because issued_at can be missing.
7. An operator cannot close a notice. A missing mark never closes one: a later revision, a correction or a partial reading that says nothing about the mark leaves the notice open and unchanged. When an operator has read a newer revision completely and the mark is gone from it, it says so with urgent_mark_absent (API 05B). That adds the event mark_absent with the revision and its locator, and the notice stays open with the text that a newer report no longer carries the mark. A person then decides. A revision that repeats the mark replaces the open notice of the same record by one for the new revision in the same transaction, so that exactly one is open. A person with health.read and health.write, or with life.read and life.write for a vehicle, closes a notice as contact_recorded, confirmed, corrected or withdrawn. The history keeps every step.
8. When the source loses its authorization the notice stays open and its words are withheld. It says that the source is not available. A forget request empties a closed notice that rests on the statement of a person (Forgetting and pinning).
9. Home, the attention list and the widget show no words, value, test, clinic or condition. Only the detail does.
10. The confirmation for a vehicle says who gave it (retailer or manufacturer), on which day, whether this vehicle is affected, and when it is affected whether it was repaired, and on which day. All that applies is needed, and no day is in the future. The person enters it with the document or as their own statement, and the source is shown.
    - Not affected, or affected and repaired: the notice closes as confirmed, and life.vehicle_notice.vehicle_status becomes not_affected or affected_repaired.
    - Affected and not repaired: the notice stays open and in the first place. One event confirmed_affected is written, the status becomes affected_not_repaired, and the page says that the repair is still missing. The repair is a further confirmation.
    - A vehicle that is affected and not repaired is never closed as contact_recorded. corrected is for a notice that was raised wrongly, and withdrawn needs a reason, for example that the vehicle was sold.

### Proposals, revisions and lists

BRD ACT-04, ACT-06, ACT-09 to ACT-11. A proposal is an identity. What is decided is one of its revisions.

| Entity | Key and main columns |
| --- | --- |
| life.proposal_revision | tenant_id, proposal_id, revision_no, content (before, after, both time windows with zone, one occurrence or the series, target, notice to other people), record reference and record_version when it changes a record of Aidar, names (the IDs of all records that the content names, section 05), expected provider version, evidence_id, digest, made_by, made_at, made_under (Carrying out an approved change, rule 5). Append-only. |
| life.proposal_item | tenant_id, proposal_id, revision_no, item_no, writeback_kind (VOC-15), object reference, record_version (the version of that object from which the item was made), waiting_since, content. Append-only. Only for a write-back list. |
| life.proposal_decision | tenant_id, proposal_id, decision_no, revision_no, item_nos (null for the whole proposal), decision (approve, correct, reject, decline, drop, check, retry, withdraw, close), actor, actor_kind (user, job, or client for an entry that counted at once), reason, decided_at, receipt_id. Append-only. |

1. Every decision names the proposal and the revision. The function locks the life.proposal row, compares the revision with current_revision_no and tests the state. Another revision returns STALE_VERSION. A revision is never changed.
2. correct inserts the next revision and leaves the proposal in state proposed. The new revision needs its own approval. A person can say with correct, and for the kinds entry and rule also with approve, whose health the proposal concerns when it has no marker. The function of section 05 then marks the proposal with all its revisions first, and what the approval writes carries the marker. When the proposal is a change of a record that exists, it marks that record as well, in the same transaction and before the change is written. The person needs the right to do so (section 05, When a marker is set later, rule 7), and a record that carries another person already makes the approval INVALID with other_person, so that the person settles that on the record first. It never takes a marker away, another person than the one the proposal carries is INVALID, and a write-back list is INVALID, because its items get their markers from their records. The next revision of an external change holds the neutral word as its text for the provider.
3. For the kinds entry and rule, approve writes the record and no effect (An entry that starts in an AI client, below). For every other kind approve writes one life.effect per item, or one for a single change, with attempt_no 1 and state prepared. life.effect carries revision_no and item_no, which is 0 for a single change. Unique on tenant, proposal, revision_no, item_no and attempt_no, so an approval that is sent twice writes once. A confirmed appointment also creates its event, one reminder and one open item in the same transaction, and an effect only when a target calendar was chosen. life.proposal keeps the ID of that event. A later approval of the same proposal creates none of the three again. It writes the next version of that event, and moves the reminder and the open item as far as they are still open. The external target stays the same row, so the calendar entry is changed and not added.
4. A proposed appointment that was never approved expires seven days after it was first proposed (PAR-16). A correction before the first approval does not move that date. The first approval sets expires_at to null for good, so a corrected appointment waits for its decision without a limit. From expires_at on it is in no count, and approve and correct return STALE_VERSION with state dropped, also when the job that writes the drop and its log entry has not run yet. Other kinds do not expire.
5. A proposal that no person has approved and whose sources are all out of scope is on hold and not withdrawn (section 08, folder rule 16). Finding the same item again adds an evidence row to the proposal. The number shown is the number of evidence rows after the first. A rejected or declined proposal is not made again from evidence that it already carries.
6. After an attempt that failed or ended uncertain, a person can ask for a check. It is a read at the provider and writes nothing there. The check is one row of life.effect_check: effect, asked_at, checked_at, outcome (absent, present, different, unavailable), readback. present sets the effect to verified. different sets it to failed with error_class target_changed, and a new revision is needed.
7. retry is accepted only when the latest attempt is failed or uncertain and its latest check says absent. It inserts the next attempt. Without that check it returns INVALID and names the missing check. An attempt in state prepared that is not ended has not been reported yet, so it can be neither checked nor retried. The operator receives it again in its next run and looks for the intended state before it writes.
8. A correction after an approval is accepted only for a single change whose latest attempt is on hold, or failed with a check that says absent or different. The proposal then returns to state proposed with the next revision. In any other case two versions of one change could reach the provider. After a verified change a further change is a new proposal. An approved appointment without a target calendar has no attempt, and a later change is a correction of its event.
   While the correction waits, the event, its reminder and its open item keep the values of the approved revision, with the mark that a correction waits. The corrected revision names the version of the event that it changes. approve returns STALE_VERSION when the event has a newer version, or when a late report shows that the earlier revision was written after all.
   reject or decline of a corrected revision ends that revision only. The proposal is approved again with its last approved revision, the event stays as it is, and the attempts of that revision count again and allow the same decisions as before. So neither the appointment nor the unwritten change disappears.
9. withdraw ends an approved change that was not written, and close ends one that cannot or need not be written any more, by the table under Ending a change. Neither writes to a provider, and neither removes the event of a confirmed appointment. An operator that reports an attempt after a withdrawal gets its report stored, and the effect then shows what the provider holds, because the outside world decides what is true.

A list. A write-back list is one proposal whose revision holds the items. Leaving an item out, or adding one, makes the next revision. Once a revision is approved the list is closed for new items. What was left out and what is found later form the next list, a proposal of its own. An item is in at most one list in which it is proposed, or approved with a change that is neither verified nor ended. The function that builds a list holds the lock on the standing obligation row, so two runs cannot place one item twice. A list holds items with exactly the same marker only, or unmarked items only, because the row carries one marker.

| Result of one item | Condition, tested from the top |
| --- | --- |
| written_late | The change was ended, and a later report says that the provider holds it or may hold it (late_open) |
| withdrawn, closed | The change was ended with that value |
| written | The latest attempt is verified |
| already_done | The operator found the intended state before it wrote, and reported it with no attempted action. The effect is verified. |
| needs_approval | The target changed. The item goes into the next list, and its change in this list is ended as moved in the same transaction, so that it counts once. |
| blocked | The latest attempt is hold, or failed for another reason, with that reason |
| outcome_unknown | The latest attempt is uncertain |
| waiting | The latest attempt is prepared |

A list counts as one object. It is a processing failure while any item that is not ended is failed or any item has late_open, otherwise pending while any item that is not ended is prepared, uncertain or on hold.

Ending a change. One change is a single change or one item of a list. Its latest attempt keeps the state that the provider work gave it (VOC-13), and the end is a mark beside it: ended_at, ended_as and the number of the decision. A change with that mark is called ended.

| Decision on an approved change | Accepted when the latest attempt is | Result |
| --- | --- | --- |
| withdraw | prepared or hold | Ended as withdrawn. The change is not wanted. |
| close | hold or failed, uncertain after a check that says absent, or any state with late_open | Ended as closed, and late_open is cleared |
| check | failed or uncertain | As in rule 6. It is also accepted for an ended change with late_open, and for one that was ended while it was prepared (Carrying out an approved change, rule 8). |
| retry | As in rule 7, not ended and not out of date, and the record has the marker under which the text was made (Carrying out an approved change, rule 5) | The next attempt |

1. An ended change is never handed to an operator, never retried, and in no count, in no standing obligation and in no test for a second list. The one exception is late_open. The single condition for the operator is: the proposal is approved, the attempt is the latest one of the approved revision, its state is prepared, and it is not ended. One view holds this condition, and list_pending_actions, the counts and the builder of a list read that view.
2. On a list, close, check and retry name the items. Without them the answer is INVALID with the reason item_required. withdraw without items ends every item that is prepared or on hold and leaves the others as they are. A decision is accepted for all named items or for none, and the refusal names the items that prevent it. approve, correct, reject and decline concern the whole revision and name no item.
3. After such a decision the proposal is withdrawn when every item was ended as withdrawn, and closed when every item was ended and at least one of them otherwise. Else it stays approved.
4. The builder of a list does not propose again what a person ended as withdrawn, for the same object, kind and record version. A change that was closed or moved can be in the next list.
5. Out of date. A change is out of date when its record was withdrawn, or when a later version of the record changed a field that the change carries. approve and retry test this and return STALE_VERSION with the present version, for a list with the numbers of the items. The person leaves these items out, or closes the one that failed, and the next list carries the present values.
6. When a person corrects or withdraws a record, also with PATCH /events/{id}, every approved change that this makes out of date and whose latest attempt is prepared or on hold is ended as withdrawn in the same transaction. Its row in life.proposal_decision names the person, the item and the version of the record. A change that failed or is uncertain is not ended by this. It stays in the counts, and rule 5 refuses its retry.
7. Order of locks. Every function that touches a record and its changes locks the record first, several records in the order of their ID, then the proposal, then the effect. report_effect locks the proposal and then the effect. So a withdrawal and a report never pass each other: the second one sees the first.
8. A late report. An operator can have received the change before it was ended. Its report is always stored, and the state of the attempt follows it. When the report says verified or uncertain, late_open is set: the provider holds, or may hold, something that Aidar has withdrawn. The change is then a processing failure until a person closes it or a check says absent. Nothing is undone at the provider without a new proposal. A late report of a failure or a hold sets no mark. The answer to the operator carries ended, so that it writes nothing more for this change.

### Answers to a meeting claim

BRD MTG-03, MTG-07. Every answer names the claim and its expected row_version, and adds one row to life.claim_decision.

1. accept and correct close the claim as confirmed. A decision claim first needs change_kind, correction or later_change, and the effective date. It then runs the correction transaction of section 10. correct keeps the extracted words beside the changed fields. An action claim creates a proposal or an obligation without an invented owner or date. A missing one stays missing.
2. defer keeps the state proposed and sets review_on, seven days ahead unless the person chose another day. Until that day the claim is on no list of Today and in no count. It stays in the list of the meeting with its review date. It creates no task.
3. reject closes the claim as declined and writes one knowledge.suppression row with the claim identity and the note revision, so the same revision does not bring it again. A later revision may.
4. undo takes back the latest defer or reject of the claim. The claim is proposed again, and the suppression row of that reject is removed. An accepted claim has no undo, because it is already part of what Aidar knew at that time. It is corrected like any other fact, and both versions stay in the history.
5. A new note revision that changes a deferred claim ends the deferral.

### Records that a person enters

Numbers in words. BRD PUB-04, PAR-29. One function of the Worker runs over every field that the schema of a tool or a route calls free text, before the digest of the request is made and before the first call of the database. So the number reaches no table, receipt, digest, log or statement. It is the last net: an assistant is told to leave such numbers out. A new free text field without the mark in the schema fails the contract test.

- A run of nine digits that passes the check digit of a Canadian social insurance number, with or without spaces or hyphens, and a number beside a word for such a government number, is replaced as a whole by the words for a removed number. No digit of it stays.
- A run of eight or more digits with spaces or hyphens between them, and a run of six or more letters and digits with at least four digits beside a word for an account, card, policy, member, client or passport number, keeps its last three characters behind three dots.
- Not touched: a date, a time, an amount, a telephone number in international form or in the form of three, three and four digits beside a word for a telephone, a web address, an ID of Aidar, and the typed fields for a provider reference, a position and a telephone number.
- The answer names the fields that were changed as masked, with no character of the number, so that an operator does not take its readback for an error. A repeat of the same call is masked in the same way, is still a REPLAY and names the same fields. A receipt that is fetched later does not name them.

BRD LOG-02, DATE-01, DOM-03, DOM-08, STAT-01. A signed-in person enters a record on one sheet. Its evidence is one source.evidence row of kind user_statement with the actor and the time, written in the same transaction.

| Kind | Written to |
| --- | --- |
| event, decision, review, case, experience | life.event with its first version, report.daily_log, and knowledge.case_link when a case was chosen. A decision entered here is a log entry. It changes no fact of the knowledge model. An instant is the start. A day without a time is stored like an entry of whole days (first and last in the fields of the version, section 08, Reading a calendar, rule 6). It is no due date and no start at midnight, so the entry is in no list of deadlines. When the day is today or later, the agenda shows it as an entry of that day. A case takes the day as opened_on. Without a day opened_on stays empty. |
| deadline | life.obligation with due date and amount, the case as its case_id when one was chosen, how it repeats when the person said so, and life.reminder when a reminder was set |
| expense | life.expense with amount, tax, currency, payer and service, the case as case_id when one was chosen, and evidence_status no_receipt |
| odometer | life.odometer_reading: tenant_id, reading_id, vehicle_id, km, read_on, evidence_id, state (entered or withdrawn), row_version, recorded_at |
| points_balance, membership, contact, contract, invoice, vehicle, trip_purpose | The table of the kind, under Facts that a person states, below |
| home_measurement, medicine_in_use, symptom, allergy, vaccine, emergency_contact, condition, procedure, device, attribute, care_contact, cover, dose_taken, habit | Health only, section 12 |

1. A field that was not filled in is stored as null with the reason not_recorded. The service fills in nothing.
2. Before saving, the service looks for a similar record among those that the caller may read: the same kind and the same person, vehicle or service, on the same date. When one of the two has no date, the date is not compared. For an expense it is the same currency and amount within three days (architecture default, kept in ops.config). A case, a deadline or open item, a medicine in use, an allergy and an emergency contact are compared by name with the current records of that kind, whatever their dates: an open case, an open item, a medicine without a stop, a current allergy or contact of that person. A vaccine is compared by name and date. The name matches without regard to case, accents and spaces, when one contains the other, or by the trigram search with a threshold in ops.config. Another name for the same medicine is not found in this way. The sheet and the approval of these health kinds therefore also show the current list of that kind. The save names the similar records that the person saw. When the service finds another one, it saves nothing and returns STALE_VERSION with the present list.
3. link_to saves no second record. It adds the statement as evidence to the chosen record and changes no value there. A difference is shown beside the value.
   - For a record with versions in life.record_version it is the next version with the action linked. The values stay, and what the person said stands beside them in the same row. For an event the statement is an event_evidence row with the role support, and the next version of the event holds what was said beside its values.
   - The chosen record shows these words to everybody who may read it. So when the statement concerns someone's health and the record does not carry that person, the record is marked first, in the same transaction and by the function of section 05. The screen says so before the save, and both rights for that person are needed. A record that carries another person is INVALID, as in rule 7. For record_statement, which an AI client calls, the words stay in the evidence row alone, with its marker (rules 5 and 7 of that section), and the record gets no marker and no version with them.
4. When the receipt of an expense arrives later, intake finds the entered expense by the same rule, never a withdrawn one, and holds the finding with the question whether it is the same one. The answer links both. One purchase is therefore never counted twice, and never merged without a person.
5. An entered expense without a receipt is listed, and is not part of an actual total, because only paid and verified rows enter it (VOC-27). It appears among the rows not counted with the reason no_receipt and its own sum.
6. A reading that is below an earlier one or above a later one is in conflict, and so is the other one. Neither is the latest reliable odometer, which is the reading with the latest date that is in no conflict. The conflict is computed at each read. When the person corrects or withdraws the wrong reading, the others count again.
7. When the service is Health, or the person says that the entry concerns someone's health, the row carries the marker of that person and the caller needs health.read and health.write for them. A chosen case or a link_to record that carries a marker gives it to the entry in the same way, whether or not concerns_health_of was sent. Two different persons are INVALID. Without a marker the row is visible to everyone with the life purpose, and the sheet says so.

Facts that a person states. BRD DOM-01, DOM-02, DOM-04, DATE-02, DATE-05. These facts could come only from a document. A person can now state them, on the sheet or in an AI client.

| Kind | Written to | The same thing when | What holds for it |
| --- | --- | --- | --- |
| points_balance | life.reward_statement | Program, holder and date of the balance | Needs program, balance, unit and as_of. Another date is the next statement and no similar record. The present balance is the one with the latest as_of, and of two with one date the one from the provider. A unit that differs from the earlier statements of that program is INVALID with unit_differs. Each expiry that was named, with amount and date, gives the reminder of DATE-01. |
| membership | life.membership_plan | Issuer, program or service, holder and account instance | Needs issuer and program. An unknown holder or account makes a row of its own that stays unresolved. The list of the same issuer is shown before the save. |
| contact | life.contact | Name | Needs a name. The save shows everybody with a similar name. Two people are never merged by it. A birthday gives its reminder. The person says whether the contact is on the list for keeping in touch, and only then the reminder for that is made. |
| contract | life.contract | Counterparty and start | Needs the counterparty. End and notice period give the reminder. Signed is only what the person says, and the missing document stays marked as missing. |
| invoice | life.invoice | Counterparty, currency and amount, and number or date of issue | An invoice that the person issued. Needs counterparty, date of issue, amount and currency. payment_state is unverified. That it was paid is a statement and no evidence of settlement, so the invoice stays open. A bill that the person has to pay is a deadline of type bill. |
| vehicle | life.vehicle | Make, model and year, or the tag | Needs make and model. There is no field for an identification number or a plate. A vehicle is made only in this way or from a document that a person confirmed, never by an operator. Its recall status is unverified. |
| trip_purpose | life.trip, next version | The trip itself | Needs a trip that Aidar holds and the purpose in words. The class is one of VOC-28 and is chosen by the person. The class of the app stays beside it unchanged. Aidar says nothing about tax. |

1. Every row has fact_state stated, and every reader shows that it is what the person said. It is no verified balance, settlement or contract. A sum or a report that takes verified rows only leaves it out and names it among the rows not counted, with the reason stated_only.
2. A field that a document supports is not changed by a statement. The value of the document stays, link_to puts the statement beside it, and the difference is shown (BRD IN-05). The same holds the other way: a document that arrives later is compared by the third column, never overwrites the stated row, and is held with the question whether it is the same thing. After the answer the document carries the fields that it supports.
3. A reference shows at most its last three characters (PAR-29). A longer one is INVALID and is not stored.
4. These kinds use life.record_version, the similar search, the marker and the correction below like a deadline. withdraw also ends the reminders that the record made.
5. The fact about a doctor, a clinic or health cover belongs to Health (section 12) and is INVALID here with the reason use_health.
6. The dates of a fact. Each date gives an open item without an event, with made_from_id and made_from_kind, which name the record. They count as a reference for the marker (section 05, form follows, keeps its own). A day that has passed gives none.

   | Date | Type and lead (BRD PAR-06, PAR-12, PAR-14) | Repeats |
   | --- | --- | --- |
   | Each expiry of points | points, 90 days | No |
   | Birthday of a contact | birthday, 7 days | Every year, as said below |
   | Keeping in touch, only for a contact on the list | contact, on the day, 90 days after the last one was done, the first time after the day of entering | After it was done |
   | Renewal of a membership | bill, 30 days, and 7 days too when a fee is named. With the fee as its amount | Only when the person says so |
   | Expiry of a membership, when no renewal is named | contract, 60 days | No |
   | End of a contract | contract, 60 days, or the notice period plus 30 when that is longer. A period that cannot be read as a number of days, weeks or months counts as none, and the page says so | No |

   - Only the renewal is something that the person owes. The others are dates: they are listed, and they are due today on their day, but they are in no count overdue. After their day points, expiries and ends are shown as lapsed for 30 days, and nobody has to close them. Keeping in touch is on its own list, and the weekly edition names up to three (BRD DATE-03). It is in no other count of Home.
   - A birthday has no done and no waiting. Its day is computed at each reading from the stored date: the next one from today on, and the last day of February for the 29th in a year without it. So it comes again each year although nobody closed it, and no timer is needed. Its reminder follows that day in the same way. One function gives an item its day, and every reading and count uses it.
   - An open item that stands already for the same thing on the same day, for example from a mail, is not made a second time. The save finds it by the search for similar items, and the answer names it. It does not belong to the record and stays when the record is withdrawn.
   - Text, date, type and amount of such an item are corrected on the record. A correction of the record moves only the items whose date or words changed. withdraw ends the open ones, and those that are done stay.

Correcting and withdrawing. An entered deadline, expense or odometer reading, and a fact that a person stated, carries row_version. life.record_version holds every version: tenant_id, record_kind, record_id, version_no, action (entered, linked, corrected, withdrawn, and those of an open item, a case and a marker), the fields of that version, reason, evidence_id of the statement, actor, recorded_at, receipt_id. It is append-only, class T, and carries the marker of its record.

1. The function locks the record, compares the expected version and writes three things in one transaction: the next row of life.record_version, the present values with the next row_version in the record itself, and a new user_statement as evidence. An older expected version changes nothing and returns STALE_VERSION. The caller needs the same rights as for entering the record. A correction that changes a field by which similar records are found (kind, name, person, vehicle, service, date, amount or currency) runs that search again, without the record itself and under the same rules. A record that similar_seen does not name returns STALE_VERSION with the list, and nothing is saved. There is no link_to here: when the two are the same thing, the person withdraws one of them. PATCH /events/{id} for an entered event and the approval of a proposed change do the same.
2. withdraw asks for a reason and sets the state withdrawn. The record then leaves every list, count, total and comparison at the next read, also the rows not counted. Its page and its history stay readable. A withdrawal is final. The person enters the record again when it was right.
3. Deadline. The due date and the reminder date are separate fields, and moving one never moves the other. withdraw also ends the open reminder. It is not a completion and is never shown as one. An approved change to a provider that still carries the old values and was not written yet is ended in the same transaction, in a list only the item of this record, and the answer names it (Ending a change, rule 6). A reminder belongs to one value of the date (for_date). When the due date or start changes, an open reminder for the earlier value ends, and the new value gets one of its own when its day is not past. A reminder that was sent or has passed for the earlier value never stands for the new one. The same value again, also after a detour, finds its row: one that was not sent is open again, and one that was sent stays sent. What a provider already holds is changed only by a new proposal.
4. The route serves a deadline that has no event, or only the one that was made for it, with or without a case, entered on the sheet or created by an accepted action claim. A deadline of another event is corrected with PATCH /events/{id}. correct can put a deadline or an expense into a case, or take it out. A marked case then gives its marker as in section 05.
5. Expense. Once a receipt is linked, the document carries the record. correct then accepts only payer and service, and withdraw is refused with INVALID and the reason document_linked. For a fact that a person stated the same holds field by field: correct of a field that a document supports, and withdraw of a record with such a field, are INVALID with document_linked.
6. An entered event, decision, review, case or experience is corrected with PATCH /events/{id}. withdraw uses the same route as the others and writes the next version of the event with the state withdrawn. It is refused with document_linked when evidence other than a statement of a person supports the event.
7. The withdrawal of an event writes one more report.daily_log row with the change type withdrawn, which supersedes the earlier row. The log shows the entry as withdrawn with the reason, counts it nowhere, and the case leaves it out of its timeline. Recall, search and the brief do not use it. An unwritten change of a provider that names the event is ended in the same transaction as in rule 3. A change that a provider already holds stays there, and the answer names it.

State of an open item. BRD ACT-01, ACT-02, VOC-12. An item can be entered, corrected and withdrawn, and it also has a life of its own. The route is that of a deadline, and for these actions it serves every open item, also the item of an event.

| Action | What it writes |
| --- | --- |
| correct with priority or waiting | Priority is high, medium, low or none. Waiting names the person or thing that is waited for, since when, and the next review, by default seven days ahead. The state is then waiting. Taking waiting away makes it open again. Neither moves the due date. |
| done | done_on, not in the future, and the statement of the person as closure_evidence_id. The open reminder of the item ends. An item that repeats is rolled forward once (rule 6). |
| cancel | The reason. It ends the item and its reminder without calling it done. For an item that repeats the person also says whether only this date or the whole series ends. |
| reopen | A done or cancelled item is open again with its old due date, and the reminder is made again when its date is still ahead. What becomes of the next item is in rule 7. |

1. The function takes the same lock, expected version, version row and statement as a correction. An item that has no version 1 there gets one first, from its present values. done, cancel and waiting are for an item that is open or waiting, reopen is for one that is done or cancelled, and anything else is INVALID.
2. done is INVALID with other_evidence_needed for an item that a rule closes only on evidence of its own: the maintenance of a vehicle, an invoice that the person issued and for which no settlement evidence is there, the standing write-back obligation, and an item that waits for a decision on a proposal, a claim or a notice. It names what is missing. A bill that the person has to pay is done by the word of the person, like every other date: the item ends, and no payment, expense or total comes from it. cancel is INVALID for the last two.
3. When a provider holds a task for the item, done and cancel change nothing there. The answer names that task, and the person can propose the change (A calendar or task change).
4. An item about someone's health needs both rights for that person.
5. An item that waits is not done. The Home sets of this section read open obligations as those in state open or waiting, so a waiting item that is late is also overdue. A done or cancelled item is in none of them.
6. An item that repeats (DATE-01), of whatever type. A repetition is verified when a document says it or the person does, on the sheet, in a correction or at an approval, and repeat_evidence_id names which. The person can say it for every item, also for one that a document made. The correction then writes a version of the item and changes nothing in the event. An assistant or a job never supposes one. done, and cancel of one date only, write the next item in the same transaction: the same text, type, person, case, priority, lead days and marker with health_taken, and previous_id. It has no event_id, because the event belongs to the item that is done. Its amount is not_recorded, because nobody has said the next one. An item has one next item at most.
   - The next due date is one step after the due date of the item, or after done_on when repeat_from is done. It is one step also when that date has passed already, so the date that was missed stands as overdue and none is left out. A month without that day takes its last day, and the day of repeat_anchor holds again for the next ones. A correction of the due date or of the repetition sets repeat_anchor to the due date that the item has after it. Any other correction leaves it.
   - An item without a verified repetition, also one of the type compliance, gets no next item. The answer says so, and the screen asks for the next date. For an inherited item the repetition comes from the transfer.
   - cancel without the choice is INVALID with scope_needed. cancel of the whole series writes no next item.
7. reopen withdraws the next item that this done or cancel had made, with its reminder, as long as nobody changed it and it is open. Otherwise that item stays, the answer names it, and a later done of the reopened item makes no second one. A next item that was withdrawn here is no longer the one next item: a later done or cancel of the reopened item writes a new one.

The case and the event of an open item. A case can have many deadlines and open items, and each of them has a life of its own. So the case and the event of an item are two columns.

1. case_id says to which case the item belongs. It decides where the item is listed and which marker it takes. Nothing that is done to an item, by a person, an approval or a report from a provider, changes the case.
2. event_id is the event of this item and of no other thing to do: the entry that a document, a mail or an appointment gave, or one that was made for the item. It never names an event of kind case. The functions that write it refuse that, and a trigger on the table does so behind them. An event has at most one item that is open or waiting, by a unique index on tenant and event_id over these states. Reopening an earlier item of an event that has another open one returns STALE_VERSION with that one, when the caller may read it.
   An open item with a marker of its own can stand on an event that a caller without that right sees. Then no answer may show it, and no violated key may stop the write. The function inserts with ON CONFLICT DO NOTHING, and catches the violated key of a reopen in a subtransaction. When the row was not written and the caller can read no open item of that event, it writes the item without event_id, and rule 3 gives it an event of its own when it needs one. It writes the event into beside_event_id, and the item takes the marker that this event has now, like every item that names one. ops.mark_health follows this column, so the words of the item are hidden when the event is marked later. No route, list or tool returns the column. aidar_app has INSERT and no SELECT on it. The answer is that of any item without an event. So the two never share a target at a provider either.
   The tables that exist also have the state pending_approval, and the index keeps it: such an item counts as open.
3. An item without an event gets one when a calendar or task change about it is approved. The function locks the row of the item first, so that two approvals at the same moment make one event. It carries for_item_id and holds the text and the times of the item. It counts as an event that Aidar held before, with the values of the item as its base_value, and never as one that a create made: the answer provider with no entry at the provider gives the item the value before the change and withdraws neither of the two. Two deadlines of one case therefore have two events and two targets at a provider, and a change or a cancel of one of them reaches neither the other nor the case.
4. The event that was made for an item is no entry of its own. It is in no log, case, search or list beside the item, and in the counts of Home the two are one object. It has the marker of the item. correct and withdraw of the item write its next version in the same transaction, and who forgets the item forgets it too. done, cancel and reopen change the item only, as for the item of any other event.
5. Every open item has a search document of its own, whoever made it: a person, a document, a trigger or an accepted claim of a meeting. The function that writes the item writes it too, with the words of the item and the person as its descriptor, and it opens the item. The title of the case is in it only when the case has exactly the marker of the item (section 05, derived rows). An item with an event of its own (for_item_id) has one document and not two. A claim keeps its own document, and a search that finds both returns the item with the claim as its source.
6. A case is not the record of a calendar or task change. A proposal of one that names a case is INVALID with item_needed. The person chooses an item or an entry of the case, or asks for a new appointment and puts it into the case.

Two appointments that overlap. A conflict has no row, because it is computed at each reading of the agenda from the entries that the caller may see: two entries of which one starts before the other ends, neither cancelled or withdrawn, and neither marked at the provider as free or declined. An entry for a whole day makes no conflict. What opens is the pair: both entries with their titles or neutral titles, times, sources and the time of their last reading, the first and the last minute that they share, and the original of each. When the caller may not see one of them there is no pair, no mark and no note.

### Closing a case and what it taught

BRD KNOW-07, KNOW-06, LOG-02. knowledge.case has one row for each event of kind case, written in the same transaction, and its ID is the ID of that event: tenant_id, case_id, state (open or closed), opened_on, closed_on, result (reached, partly, not_reached or given_up), outcome in words, row_version. Its versions stand in life.record_version with the kind case. It is class T and carries the marker of the event. The outcome is what the person says. It is no fact of the knowledge model and no evidence for one.

| Action | What it writes |
| --- | --- |
| close | closed_on, not in the future and not before opened_on when that is known, the result and the outcome. All three are needed. The case is closed. |
| correct | Another closed_on, result or outcome of a closed case. The name, the person and the service of a case are corrected with PATCH /events/{id}, open or closed. |
| reopen | The case is open again, with a reason when given. closed_on, result and outcome leave the present values and stay in the versions. |

1. The function takes the lock, the expected version, the version row and the statement as a correction of a record does, and adds one report.daily_log row that is linked to the case. close needs an open case, correct and reopen a closed one. Anything else is INVALID with the reason case_open or case_closed, and for a withdrawn case with withdrawn. The rights are those for entering the case. A case with a marker needs both health rights for that person.
2. Closing a case ends nothing else. An open item, a reminder, a deadline and a proposal of the case stay as they are, in their lists and counts. The screen shows before the closing each open or waiting item of the case that the caller may read. One that open_items_seen does not name returns STALE_VERSION with the present list, and nothing is saved. The person ends or keeps each item by its own route. The answer says nothing about an item that the caller may not read.
3. Nobody but a person closes a case. A statement with record_statement that a matter is finished is a log entry. An assistant can propose close, correct and reopen with memory_propose, and the approval runs this function with open_items_seen. No client, operator or job closes a case, also not when its last item is done.
4. A late letter or entry still joins a closed case by its link, and the case stays closed. The page shows the entry with its date, and offers to reopen. A new case with the name of a closed one is a new matter, because only open cases are similar (Records that a person enters, rule 2).
5. Parts of a case. The fixed parts of BRD KNOW-07 are the column part of knowledge.case_link: timeline, decision, obstacle, fix or open_question. An entry of kind decision is a decision, every other one is timeline, unless the person says another part, on the sheet or later with a correction of the entry. record_statement and propose_entry take it as case_part. The part changes nothing but the place on the page. The evidence links are the documents of the case.

What a closed case taught. knowledge.experience holds the reusable experience: tenant_id, experience_id, case_id, procedure, lead_times, lessons, warnings, triggers, re_verify_on, state (active or withdrawn), row_version, with its versions in life.record_version under the kind case_experience. It is another thing than a log entry of kind experience. It starts on the screen after the closing, or with propose_entry, kind case_experience, and then waits for the approval.

1. It needs a closed case. For an open one it is INVALID with case_open, and for the result given_up with no_outcome, because such a case has no real outcome. A case has one active experience. A second one returns STALE_VERSION with the present one, which the person corrects instead.
2. A part that was not said is null with not_recorded. At least one of procedure, lead_times, lessons and warnings is needed. Aidar shows the dates of the timeline beside lead_times and computes none into it.
3. A trigger has words and a date, or no date. A date that has passed is INVALID with date_passed. One that is more than 30 days away (BRD PAR-20) gives a life.reminder on the event of the case, every other one an open item with the case as its case_id and without an event, with the date of the trigger as its due date when there is one. The experience keeps the ID of what each trigger made. All of it is written in one transaction with one report.daily_log row.
4. correct writes the next version. A changed trigger moves or ends only what it made and what is still open. withdraw needs a reason, and ends the open reminders and cancels the open items in the same way. What was done stays done. Both work also while the case is open again. For a withdrawn case only withdraw works, and correct is INVALID with withdrawn.
5. When the case is reopened or withdrawn, the experience stays and carries the mark case_reopened or case_withdrawn wherever it is shown, also in recall. When the case is closed again, the screen shows the experience for correction, and the mark ends with the next closing, whether the person corrects it or not. A correction of the case to given_up changes nothing on the experience. The receipt of correct names the experience, so that the screen asks whether it is still right.
6. It takes the marker of the case and the same rights, also a marker that the case gets later, and so does what its triggers made (section 05, rule 5). The monthly review lists each active experience whose re_verify_on has come or is not recorded.
7. Forgetting a case empties knowledge.case, its links and the experience made from it, and the preview names them. What a trigger made is an entry of its own there.

### A statement that a person makes in an AI client

BRD MEM-01, MEM-02, KNOW-06, LOG-02, ENTRY-01, ENTRY-03, BPC-PAA-24. A person says in a conversation "I called the insurer at 08:30". The tool record_statement (API 07) writes it once into the Daily Log. It is a dated statement and no confirmed fact.

| What the person says | Way |
| --- | --- |
| Something happened, was decided or was reviewed | record_statement, kinds event, decision and review. Committed as a reported entry. |
| A fact, a date or an amount that Aidar holds is different. An open item is done, cancelled or open again, or its priority or waiting state changes. | memory_propose with the record and its version. HELD until the person decides in Aidar (What the approval of memory_propose writes, below). |
| A case is finished, goes on again, or its outcome was different | memory_propose with the case and its version, close, correct or reopen. HELD. (Closing a case and what it taught, above) |
| What a closed case taught, for the next time | propose_entry, kind case_experience. HELD. |
| A new deadline or open item, a new case, an expense, an odometer reading, an experience, a balance of points, a membership, a contact, a contract, an invoice, a vehicle, the purpose of a trip | propose_entry. HELD until the person confirms it in Aidar (next section). |
| A home reading, a symptom, a medicine taken or stopped, an allergy, a vaccine, an emergency contact, a condition, a procedure or stay, an implant, a blood type or height, a doctor, clinic or cover, one dose taken, diet, exercise or sleep, a visit that took place, something else about one's own health, or a correction of one of them | propose_entry with both health rights for that person. HELD until the person confirms it in Aidar. No tool writes a health value by itself. |
| A test to follow, a topic to start, update, merge, stop or start again, an answer to an intake question, a tax choice, the questions for a visit | propose_entry, kind health_request, with both health rights for that person. HELD. |
| A condition of a relative, also one that is wrong or no longer to stand there, a new relative or relationship, two rows of one person, a topic to keep out of the family record | propose_entry, kinds family_history and family_change. HELD. |
| "From now on", a preference or a new requirement, or a change, a pause or the end of a rule or monitor | propose_entry, kind rule. HELD. A new rule is after that a proposed one until it is activated. |
| A calendar entry or a task is to be made, changed, completed or cancelled | propose_entry, kind calendar_change or task_change. HELD as a proposed external change. |
| One named original is to be filed | claim_intake with the name or the reference of the item (API 07). It is evidence and no statement, so it needs no proposal. |
| A dated health report, a summary, a translation or a combined review is to be kept | propose_entry, kind health_request, type report, with both health rights for that person. HELD. |
| A report about a service, a vehicle or a case, or an analysis from the conversation, is to be kept | propose_entry, kind kept_report. HELD. (A report or an analysis that a person keeps, below) |
| The family record, an earlier Morning Brief or a kept report is asked for | search_records with the filter for it (API 07). A read, nothing waits. |
| The system check or the full check | get_system_check, a read tool. It changes nothing. |
| The linked notes are to be rebuilt | Nothing to send. A note is rendered from the present facts each time it is opened, so it is never out of date. The assistant names the screen. |
| A decision on a proposal, a claim, a link or a notice, an interaction check, the start of a medical review, a connection, an export, a closure, forgetting something or a pin, and a family space to create, join, share, hand over or leave | Only in Aidar. The assistant names the screen and sends nothing. |
| Something is to be sent, shared, booked or paid, or a permission is to be changed, outside Aidar | Aidar has no kind of proposal for it and starts none, and it does not forbid it. The assistant can do it with a connection of its own when the person asks for it there, under the confirmation of that product. What the person then says was done can be kept with record_statement, as reported. |

1. One transaction writes the source.evidence row of kind user_statement, life.event with its first version, one report.daily_log row, the case link when a case was named, and the receipt. The evidence row holds the account of the grant as the actor, the server time, and in reported_through the client grant. reported_through is null for a statement made in Aidar itself.
2. The daily_log row has the certainty reported. Every reader gets origin through_client and the name of the client as at that time, and shows that the entry was reported through it. Recall, search, the brief and an assistant may cite it only in this way.
3. Aidar cannot know whether the person really said it, or whether the assistant took it from a mail or a page. The entry therefore changes nothing else: no fact or link of the knowledge model, no evidence for one (Links, rule 7), no open item, deadline, task, rule, approval, amount, total, count of Home or important memory. It closes nothing.
4. Written once. The request_key belongs to one thing that the person said, and never to its words. The client makes a new random one for each, and repeats it only to send that same statement again (Operator Contracts 03). The same words said again, on the same day, on another day or after a withdrawal, therefore have another key and are not taken for a repeated call. The same request_key with the same content gives REPLAY. For another key the function takes a transaction lock on workspace, kind and date, reads the receipt again, and then looks for a similar record by rule 2 of the section above, among the records that this client may read. A withdrawn entry is never similar. An entry without a date is compared with the entries recorded on the same local day. When it finds one that similar_seen does not name, it saves nothing and returns STALE_VERSION with the reason similar_exists and at most five of them. Two assistants that send the same call at the same time therefore write one entry. That answer leaves no receipt. The client asks the person, and sends the call again under the same key, with similar_seen for another thing or with link_to for the same thing.
5. link_to adds the statement as evidence of the kind reported to an existing log entry and changes no value and no certainty there. A repeated statement never makes an entry more certain (MEM-02).
6. A field that the person did not say is stored as null with the reason not_recorded. The time of the call never takes the place of the time of the event.
7. The entry carries the marker of the person whose health it concerns. The marker comes from concerns_health_of, from the named case and from the link_to entry. One of them is enough, and the client cannot leave it out by not sending concerns_health_of. Every row of rule 1 carries it, also the evidence row that link_to adds. The client then needs aidar.health.read and aidar.health.write for that person. The function checks in this order, and stores nothing in any of these cases, also not the words: a person, case or entry that the client may not read is NOT_FOUND, like one that does not exist. Markers of two different persons are INVALID. Reading without writing is DENIED. service Health without a marker from one of the three is INVALID. For later changes see section 05, rule 5.
8. A person, case or link_to entry that the client may not read gives NOT_FOUND, like one that does not exist.
9. In Aidar the person can confirm, correct or withdraw the entry. confirm writes the next version with a statement made in the browser session, and the certainty becomes stated. It still changes nothing else. No client can confirm.
10. Activity lists these entries per client, so that a wrong series is seen. One client writes at most 50 a day (architecture default, kept in ops.config), then RATE_LIMITED. Ending the access of a client leaves its entries, and the list offers to withdraw them one by one.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence. A small model of rule 4 took 160 calls that ran at the same time: 40 statements, each sent twice by two assistants. It wrote 40 entries and answered 40 calls with REPLAY and 80 with STALE_VERSION. The other rules were reasoned, not run.

### An entry that starts in an AI client

BRD LOG-02, DATE-01, DOM-08, CARE-02, CARE-06, RULE-01, ACT-04, OPH-07, MED-07. The present systems take these things from a chat. In Aidar they start there as a typed proposal, and a person confirms it in Aidar. The tool is propose_entry (API 07).

| What | Kind of life.proposal | What the approval writes |
| --- | --- | --- |
| deadline, case, expense, odometer, experience, and the kinds of Facts that a person states | entry | The record of the sheet (Records that a person enters). An experience is a log entry. |
| case_experience | entry | The reusable experience of a closed case, by the function of the screen (Closing a case and what it taught) |
| kept_report: service_report, analysis | entry | One row of report.kept_edition |
| health_statement: home_measurement, symptom, medicine_in_use, medicine_stopped, allergy, vaccine, emergency_contact, condition, procedure, device, attribute, care_contact, cover, dose_taken, habit, visit, other, correction | entry | The record of section 12, What a person writes in Health |
| health_request: tracked_test, topic, question_sheet, intake_answer, tax_choice, report | entry | The record of the same table of section 12, through the function of its route |
| family_history, family_change | entry | A row of the shared family record, through the function of POST /family/{space}/changes. An exclusion is written to the private record of the member. |
| change, from memory_propose | entry | The next version of one record that Aidar holds (What the approval of memory_propose writes, below) |
| rule | rule | A new rule: a row of ops.rules or ops.local_rules in status proposed. A change, a pause or the end of a rule: its next version (section 14, Saving a rule). |
| calendar_change, task_change | proposed external change, as from any other source | An effect for the writer of effects. All rules of the section Proposals, revisions and lists hold unchanged, also who may decide. |

1. One transaction writes the proposal in state proposed, its revision 1, the source.evidence row of kind user_statement with reported_through, and the receipt. It writes no record, except by rule 11. Until the approval the content is in no list of records, total, series, reminder, case, brief text, search, recall or answer of a tool, it is no evidence, and it closes nothing. It is only a member of approval_needed. A calendar or task change is also in pending_writeback, like every proposed external change.
2. The values are typed. A field that the person did not say is stored as null with the reason not_recorded, and the receipt names the missing fields that the approval will need. Nothing is guessed. One call holds one deadline, one purchase, one reading or one statement.
3. The request_key works as in rule 4 of the section above: random, one per thing that the person says, REPLAY for the same content and CONFLICT_KEY for another one. A second proposal for the same thing is not refused. The similar records are found at the approval, where they decide.
4. replaces names an earlier proposal of the same client that is still in state proposed, of the same kind and for the same person's health. The call then writes the next revision of it instead of a new proposal, because the person corrected themselves in the chat. An approval of the older revision returns STALE_VERSION. Any other proposal ID is NOT_FOUND.
5. A proposal of kind entry or rule belongs to the account of the grant (owner_account_id). It is listed, counted, opened and decided for that account only, with the condition and the policies of the section Exceptions of one source owner, because another member cannot confirm what they did not say. When the membership of that account ends, its open proposals of these kinds are dropped.
6. approve is a write of a signed-in person in the browser and names one revision. For kind entry it runs in one transaction: the function that the sheet uses, with the same checks of the fields, the same rights of the deciding person and the same search for similar records. There is one such function for the sheet and for the approval, and no other way from a proposal to a record. A missing field that the sheet requires returns INVALID with its name. A similar record that similar_seen does not name returns STALE_VERSION with the present list, and nothing is saved. link_to adds the statement to the chosen record and writes no second one.
7. The record has the statement made in the browser session as its evidence, so it is stated by the person and not only reported. Rule 12 says what holds for an entry that counted at once. The reported statement stays with the proposal, until the record or the proposal is forgotten. life.proposal keeps record_kind and record_id. No life.effect is written for the kinds entry and rule.
8. correct writes the next revision, reject ends the proposal and keeps its history. After the approval the proposal takes no further decision, and the record is corrected and withdrawn by its own route. check, retry, withdraw and close are INVALID for the kinds entry and rule. These kinds do not expire.
9. A health statement, a health request and both family kinds need concerns_health_of, and the client needs aidar.health.read and aidar.health.write for that person. A deadline, case, expense, odometer reading, rule or change that concerns someone's health, or that names a marked case or record, takes the marker in the same way. The order of the checks is that of rule 7 of the section above, and nothing is stored when one fails. The marked proposal is shown with its content only on the Health pages of that person, by GET /health/{subject}/proposals. The screen shows every field of the revision before the approval. Home and the widget count it neutrally (section 05, rule 6). The person who decides needs health.read and health.write at the time of the approval.
10. record_statement, propose_entry and memory_propose share the limit of 50 a day for one client that holds aidar.statements.write. A symptom over the limit is not stored, and the answer still carries the safety text.
11. Confirmed by default, with switches. BRD KNOW-08, decision of the Owner of 1 January 2027 on CON-009. An entry waits until a person confirms it. A person can allow one client to let entries of three kinds count at once:

| Switch | Key in ops.config | What it covers |
| --- | --- | --- |
| Facts | entry.fact.enabled | memory_propose for a fact of the knowledge model: a predicate that may count at once, on an entity that Aidar holds and that has no value of it yet, or a note (rule 13) |
| Dates | entry.date.enabled | propose_entry of kind deadline with a due date, without a type or with the type identity document, warranty, return, birthday or contact |
| Open items | entry.open_item.enabled | propose_entry of kind deadline without a due date, with the same types |

   - A switch is a row of ops.config with the account, the grant ID of the client in scope_ref, and true or false. No row is off. So it is one switch for each kind, account and client, and the switches of one member say nothing for another.
   - Only the signed-in person changes it, in a browser session, for an own client (PUT /clients/{id}/entry-switches). A restrictive policy refuses every INSERT and UPDATE of a key that starts with entry. outside the kind user. No tool, scope or field of get_context changes or shows a switch. Each change writes an audit row and is in Activity. Every new grant starts with all three off, also one that replaces another, and the page that allows the client says so.
   - Switching off is a narrowing like every other key that ends with .enabled: it goes into the revocation journal, so a restore does not switch it on again (section 14). It changes nothing that is recorded. An entry that waits goes on waiting when a switch is turned on.
   - The old key entry.becomes_record and its CHECK are dropped by the migration that adds this.
   - Every other kind has no switch and waits: case, experience, case_experience, expense, odometer, points_balance, membership, contact, contract, invoice, vehicle, trip_purpose, kept_report, every health and family kind, rule, calendar_change and task_change. A kind, type or predicate is added to a switch only with a reviewed change of this table. In doubt it waits.
12. Counting at once. The function of propose_entry and memory_propose writes the proposal as in rule 1. In the same transaction it then tests the conditions below. When all hold, it calls the function of rule 6, as its second caller. Otherwise the proposal waits like any other. An entry waits as a whole or counts as a whole.

| It counts at once only when | Otherwise, for example |
| --- | --- |
| The switch of its kind is on for this client and account, and the grant also holds aidar.search, so that the search below sees what the person's own screens show without health | A client that may only write leads to records that nobody compared |
| It is something new. It changes, corrects, ends, reopens, cancels or withdraws nothing that exists, names no record and no case, and has no replaces | "The library card ends in June, not in May", also about an entry that counted at once before. An existing record is changed only by a person. |
| The client sent about_health no, no concerns_health_of, and no word of the entry is in the fixed health vocabulary (API 05B, POST /search) | A vaccination date, or not_said |
| It has no amount, no currency and no number with a currency sign, code or word beside it | The club fee of 80 dollars |
| No word of it is in the fixed list for completion, rules and calendar | "The form is done", "from now on", "move the dinner" |
| It has no repetition, because a repetition needs the word of a person in Aidar or of a document (State of an open item, rule 6) | "Every two years" |
| No field that the sheet requires is missing, and the client sent the mark statement and no evidence reference | |
| The wide search finds nothing. It compares the name with every entry, open item in any state, date, stated fact, note and entity name that the client may read, whatever the dates are, by the comparison of Records that a person enters, rule 2. A record with the state withdrawn is left out. | Another date for the same permit in a document, or an open item about the same plumber |

   - For a fact the function inserts the edge with ON CONFLICT DO NOTHING. It goes on only when this transaction made the edge. An edge that stands already, with a present, earlier, suggested, disputed or rejected value, or one that the client may not read, makes the entry wait. So a told value never replaces one, and a hidden one is never covered.
   - The word lists and the pattern for amounts are fixed, versioned in the code, in English and Chinese. They are a second net beside the typed fields: a hit makes an entry wait, and the absence of a hit proves nothing. The person sees every entry that counted, with the client, in Activity and on its own page.
   - What is written is what an approval writes, with these differences. The evidence is the reported statement of rule 1, with reported_through. life.proposal becomes approved with one row in life.proposal_decision: approve, actor the account, actor_kind client, and as reason the switch with its row_version. A fact gets one knowledge.decision of the kind stated_through_client with that evidence as its basis. This is the one case in which a reported statement supports a fact, and it never supports a link (section 10, Links between records, rule 7).
   - Every reader shows it as stated through the named client and never as verified: the page, lists, Home, the brief, search, recall and every tool. fact_state is stated, and origin is through_client with the name of the client at that time. A later document, a correction or confirm of the person ends this mark. confirm on the record writes the next version with a statement made in the browser and changes no value. Correcting and withdrawing go by the routes of the record.
   - A similar record that the client may not read does not hold the entry, because the answer would name its existence. The person sees it: the page and the list of entries that counted show similar records by the rights of the person, with the offer to withdraw one.
   - The answer is COMMITTED with the receipt, and get_receipt is the readback. An entry that waits although the switch is on gets the plain HELD, without a reason. The reason is shown in Aidar: the proposal keeps it as waits_because, a fixed word of the table above. So a client can learn only that something made an entry wait.
   - A repeated call with the same request_key gives REPLAY of the stored answer, also after the switch was turned off. An entry that began before the switch-off was committed counts as said before it.
   - It counts in the limit of rule 10. Without a marker it is visible to every member with the life purpose, like any other entry, and the page with the switches says so.
13. A note. BRD KNOW-06, MEM-01. Not every fact has a predicate of its own ("the spare key is with the neighbour on the left"). The controlled vocabulary therefore has the predicate note: multi-valued, at most 500 characters in value_text. It stands at the entity that it is about, or at the entity of the account's own person when none is named. memory_propose takes it with note and the optional entity. A note is a fact like any other, with both clocks, correction and history. It is never a link, and no rule, sum or comparison reads its words.
   The vocabulary says for each predicate whether it may count at once. note and weekly_review_day may. One about health, money, a completion, a rule, an appointment, a reference number, a telephone number or an address never may.

Source of a health statement. BRD CARE-02 and PAR-36 ask for one source per conversation day. When the first health_statement about a person of one day is approved, the function takes the next source number (section 14, Source numbers) and writes one ops.source_ledger row for that person with statement_day. A unique key on tenant, subject and statement_day keeps it single, and the lock on the counter row serves two approvals one after the other. Later approvals of statements of the same day use that row, from whichever client they came. The day is the local day of the workspace on which the statement was sent, not the day of the approval. The evidence row that the approval writes names the ledger row in source.evidence.source_ledger_id. The reported row was written earlier, is never changed, and is reached through the proposal. Every statement has evidence rows of its own, so that withdrawing one leaves the others. The reporter is the account that made the statement, also when that is a relative. A rejected statement takes no number.

A symptom. A proposal warns nobody, so waiting is not enough.

1. The call says severe_or_worse as yes, no or not_said. The assistant asks the person when it is not clear, and does not judge it.
2. Every answer to a call with the kind symptom carries a safety text (API 07), whatever its outcome: also when the client has no right, the limit is reached or nothing was saved. The text is chosen from the input alone, so it tells nothing about a record or a right.
3. A symptom with yes is stored as a proposal as well, so that the words are not lost, and stands before every other proposal in the list of the account. Its address opens the urgent entry of Aidar with the words filled in.
4. The approval of a symptom with yes raises the notice reported_symptom through the function of the urgent notices, with the proposal and its revision as the record identity of notice_key, and writes no second record. One symptom gives one notice. The function holds a lock on the person and the kind, and looks first for notices of this kind for that person that are open or were recorded since the symptom was sent. One that similar_seen does not name returns STALE_VERSION with the list, and link_to ends the proposal as approved with that notice as its record. The urgent entry opened from a proposal is the approval of that proposal. Reached in any other way, it shows first what this account has waiting for that person and the open notices of that person. Choosing a waiting one makes the save its approval, and choosing an open notice opens it and raises no other. A save with the ID and the revision of a proposal raises the notice and ends the proposal as approved in one transaction. A save at the urgent entry without a choice is never refused because of a similar one, because help must not wait for a question. Its answer names the similar ones, and a symptom that still waits finds the new notice at its approval. With no it writes the observation. not_said cannot be approved: the answer is INVALID with the reason severity_needed, and the person says it first.
5. How a symptom is now, also that it got worse, is always a new symptom and never a correction. A correction changes only what was recorded wrongly. Because an assistant can mix the two, a correction of a symptom record must say severe_or_worse as well and carries the same safety text. Rules 1 to 4 and 6 hold for it, and with yes its approval raises the notice beside the corrected version.
   - The approval always writes the correction: the next version of the symptom record, or the mark that it is wrong. It does so in the same transaction as the notice, also when link_to names an existing notice and also through the urgent entry. The record of the proposal is that version and never the notice. The answer names both.
   - When the record has a newer version, an approval in the list returns STALE_VERSION and writes nothing. The urgent entry is not stopped by it. It raises the notice, leaves the correction in state proposed, and its answer says so. The notice carries the proposal and its revision in notice_key, so a later approval of that revision, or of one that follows it, uses this notice and raises no second one.
6. While a symptom with yes or not_said, or an entry under rule 8, waits, Home shows the account that said it one neutral line directly after the urgent notices. It says that something the person said waits for them, names no topic and cannot be hidden. It is no member of a bucket of its own, because the proposal is counted already.
7. Nothing is raised before the approval, because Aidar cannot know whether the person really said it. Aidar never judges a symptom and never says that one is harmless.
8. How a person feels now is always a symptom, also when it has the name of a disease or follows a dose. An assistant can still send it as condition, dose_taken, visit or other. Every answer to a call with one of these four types therefore carries the safety text for not_said, and the sheet and the approval of them show the same text with the way to the urgent entry. The four types also carry felt_now: yes, no or not_said, that is, whether the person speaks of something that they feel at this moment. While one with yes or not_said waits, it counts for the line on Home (rule 6) and stands with the symptoms at the top of the list. It is approved only with no, which the person says at the approval. With yes the answer is INVALID with the reason symptom_needed. The person then opens the urgent entry with the words filled in, which takes over this proposal like a waiting symptom (rule 4), or changes its type to symptom with severe_or_worse, and rules 1 to 7 hold. Neither way loses the words. They raise no notice by themselves.

Waiting beside a health list. An allergy or a medicine that waits is not in the list that it will join, and the state of that list does not change. A list could then say that nothing is known while the person has just said otherwise. Every part of the profile, the emergency card, the medicines and the Visit Brief therefore carries waiting_statements: how many entries for this part wait for the account that reads. No screen or print shows that nothing is recorded or known without that number when it is above zero. Another account gets zero, because it does not see these proposals.

Family history. A person can tell an assistant about a condition of a relative. It belongs to the shared family record and not to the record of one person.

1. The call has the kind family_history: the relative, the condition in the words of the person, age or date when known, certainty, and restricted_topic (yes, no or not_said). concerns_health_of names the person whose family it is, with both health rights. The proposal carries the marker of that person.
2. The approval runs the function of POST /family/{space}/changes. The person who decides needs the editor role in that space at that time. The person who said it is the contributor, and the source class is a report of a member. The row names no private source and takes no number of the source ledger.
3. The relative is a member of the family record that the person chooses at the approval. Without one, or without a chosen space, the approval returns INVALID with the missing field. Nobody is matched by a name, and no member is made in passing.
4. The special topics of BRD appendix C (mental, sexual and reproductive health, HIV and other sexually transmitted infections, substance use) and what a member excluded are kept out of the shared record. For every family_history entry the screen asks the person whether it is one of these topics and whether it shall be added all the same. An approval without the answer returns INVALID with topic_needed. A special topic without the express yes returns INVALID with topic_not_confirmed, writes nothing, and leaves the proposal in state proposed, so that the person can still answer or reject it. The word of the assistant in restricted_topic never replaces the answer.
5. The screen shows beside that question what the member keeps out (Exclusions, below) and the present conditions of the chosen relative. When the condition matches one of them by the name comparison of rule 2 of Records that a person enters, the function treats it as a special topic, whatever the answer to the first half of the question was.
6. Before writing, the function compares the condition by name with the present conditions of the chosen relative in that space. One that similar_seen does not name returns STALE_VERSION with the list. link_to ends the proposal as approved with that row as its record and writes nothing in the shared record, because the row may belong to another contributor.

7. A condition that stands there wrongly. The kind is family_change, type condition, action correct or withdraw. The call names the row by its ID and version, or the relative and the condition in words, and then the person chooses the row at the approval. For correct it also holds the changed fields, for withdraw the reason when given.
   - The approval runs the function of POST /family/{space}/changes with the editor role and the expected version, and writes the next version and one row of the change log. The row can belong to another contributor. The screen names them, and the log names who changed it. A newer version returns STALE_VERSION.
   - A correction that changes the words of the condition or the relative takes the questions of rules 4 and 5 again, and the search of rule 6 without link_to, because the new row could be one that must not stand there or stands there already.
   - withdraw asks none of these questions. The row then leaves the shared summary for everybody. It is no exclusion, and the screen offers one beside it.

Relatives, relationships and two rows of one person. BRD FAM-02, FAM-03. The kind is family_change. The approval runs the function of POST /family/{space}/changes and needs the editor role in the chosen space at that time.

1. member: the name or alias, kind, birth and death dates as far as they are known. Members with a similar name in that space are shown first. A member that is added gets no link to an account, and gives nobody access.
2. relationship: from, to, type, and biological yes, no or unknown. It is unknown unless the person says it. Both members must exist in the space.
3. merge: the member that remains and the one that is marked merged, each with its expected version. Both rows stay, with their conditions under their own IDs, and the page of the remaining one shows both. The mark is a next version and is taken back in the same way. Two members that refer to two different subjects of Aidar are INVALID with two_people, and the answer names neither subject.
4. Nothing is matched, added or merged because of a name. The function writes family.family_change_log in the same transaction.

Exclusions. BRD FAM-02. health.family_exclusion is a versioned health table in the private record of the member: the topic in their words, and state active or ended. It is never written to the shared space, because a row there would tell the others what is kept out. It binds what is added from this workspace about this member or for their family. Another editor who writes what they know themselves is not stopped and learns nothing of it, and the screen says so when the exclusion is saved. Rows of that topic that this workspace added earlier are listed with the save, and the person withdraws each of them or leaves it. Nothing is withdrawn without that.

A calendar or task change. The proposal holds create, change or cancel, the Aidar record it is about, the text, start and end with zone, one occurrence or the series, the target and whether other people get a notice. What the person did not say stays missing and must be there before the approval. A time without a zone is read in the zone of the workspace, and the revision says that the zone was assumed. A cancellation is a revision of its own kind that the person approves as such. The request in the chat is no approval. When the change concerns someone's health, the text for the provider is the neutral word, as for POST /health/{subject}/calendar-proposals.

1. About a record of Aidar. The call names it, and the change belongs to its event. A signed-in person starts one from the page of the record with POST /records/{kind}/{id}/calendar-proposals (API 05C), for an event or for an open deadline. The values come from the record and not from the call, so the two cannot differ. It makes a proposal in state proposed and no approval. An open item without an event gets one in the transaction of the approval, because a target is unique per event, purpose and provider target.
2. create for something that Aidar does not hold. The record ID stays empty. The approval creates the event: it writes one with the statement of the person, its text and its times, and the change belongs to it. The similar search of an event runs first, so an appointment that Aidar holds already is offered instead. The answer to the approval is STALE_VERSION with the similar ones until similar_seen names them. link_to takes the chosen event instead of a new one. When that event has a provider entry already, nothing is created there, and the proposal ends with that event as its record. When it has none, the new entry at the provider takes the start, the end, the zone and the text of the chosen event and not those of the request. The screen shows them before the approval, and the approval names the version of the event that it showed. A difference in time or text is a change, which the person asks for as such. No open item and no reminder is made unless the person chooses it.
3. change, complete or cancel of an entry that only the provider holds. The call carries the reference of the provider object and the values that the assistant read there with its own connector. The approval first looks for the active life.external_target that stands for exactly this entry, under a lock on the provider and the reference. For a single entry or a whole series that is the one with that reference and no occurrence_on. For one occurrence it is the one with the reference of its series and its occurrence_on, or with its entry_ref. So at most one fits. An occurrence is never taken for its series, for another occurrence, or the other way round. When there is one, the change belongs to its event, whatever the client sent, and no event is made. The screen shows that event before the approval. When there is none, the similar search runs as for create, but with the text and the times that the assistant read, with similar_seen and link_to, and link_to binds the reference to the chosen event. Only when nothing fits, the approval writes a new event and the target with that reference. An event that the person may not see is not named. When the active target with that reference belongs to such an event, the approval is refused with INVALID and target_needed, the same answer as for a missing reference, and nothing is written. The function finds this without reading the row: the second unique key of life.external_target refuses its insert (ON CONFLICT DO NOTHING), and no target with that reference can be read.
   Many assistants have no search in Aidar or at the provider, so a change or a cancellation can arrive with neither an ID nor a reference. It is stored all the same, with target among the missing fields. The screen offers the entries and the open items of the person on the named day, those with a similar name first, and the person picks one. The approval then names it with its version, and the change belongs to it as in 1. Without a choice the approval is INVALID with target_needed. The operator compares the object with those values before it writes. Another value gives the state failed with target_changed, as in rule 6 of Proposals, and nothing is changed. A change of one occurrence is carried out at its entry_ref, after the operator has seen there that the series and the date are the meant ones.
   The event of the change follows it in both cases, 1 and 3. The approval writes the next version of the event with the new times, or with the state cancelled, against the version that the screen showed, and moves or ends its open reminder and its open item, as rule 3 of Proposals says for an appointment. No old time and no old reminder stays. A change of one occurrence of an entry that repeats leaves the event of the series as it is. It belongs to an event of that occurrence, which names the event of the series, and the reminder of the series for that date moves or ends with it. When the provider fails later, the event keeps the new values, and the effect shows the failure. Until the change is verified, every view of the event shows the mark not yet at the provider with the value last read there beside the new one (rule 6).
4. complete is for a task only. The approval is the affirmative statement that ACT-05 asks for. When the task belongs to an open item of Aidar, the same transaction runs done for that item. An item that is done or cancelled already stays as it is, and only the task changes, so an item that was done first can still have its task completed. When done is INVALID for another reason (State of an open item, rule 2), the approval is INVALID with the same reason and nothing is written. When the provider fails later, the item stays done, and the effect shows the failure. The series is INVALID.
   done takes only the open item whose due date is the date of that occurrence. The function starts at the item of the event of the change and follows the items that came after it (previous_id), because a next item has no event of its own. When the one with that date is done or cancelled, or none has that date, no item is changed, and the answer says that only the task changes. So a completion never closes the next date, also when the item has rolled forward since the request.
5. The occurrence. A provider moves a repeating task to its next date when it is completed, so the task alone does not say what was done. The revision of complete, and of a change or cancel of one occurrence, therefore holds the date of that occurrence and whether the entry repeats. They come from the last readback of Aidar or from what the assistant read, and the screen shows the date. Without them the approval is INVALID with target_needed. A task without a date is held as such.
   - The operator completes only while the open occurrence has that date and the task is not completed. This holds for the first attempt, for one that it receives again, and for a retry.
   - When the open occurrence has another date, or the task is completed, it writes nothing. It reports present when the provider's own record shows that this occurrence was completed, and different in every other case.
   - A check gives absent only while that occurrence is open. So a retry can never reach the next one.
6. When Aidar and the provider differ. Aidar never changes a value by itself because a change ended. It shows both values, and a person settles the difference. withdraw and close end the write at the provider and leave the event, its reminder and its open item as they are, and so does an end by rule 6 of Ending a change.

   - The last reading. life.external_target holds what Aidar last read at the provider for this event and when it was read: last_reading and last_read_at. A target that is bound to an existing entry starts with the values that were read there for the call. After that every report (its readback, or its before state when nothing was written) and every check takes the values of its own change from its reading, when that is later: the fields that the change sets, start, end and zone together, for a create all of them. The next list takes the rest. The time of the reading decides and not the order in which reports come in. A time after the receipt is taken as the time of the receipt. A reading from before the approval, or for a check from before the request of the check, counts as missing, with two minutes for the clock of the operator (Carrying out an approved change, rule 6). A reading can say that there is no entry.
     Why not the whole reading: only a list moves the event after something that somebody else changed, and it finds this by comparing with last_reading (section 08, Reading a calendar, rule 7). A report that stored such a value would hide it from the next list, and the event would keep the old one with nobody told. The whole reading stays in life.effect.provider_readback.
     A verified cancel or complete stands in last_reading at once, a cancel as no entry. When a change failed because the entry was not found, that stands in the attempt only, and the next list decides with its limits against a wrong reading. Until then the screen shows beside the difference what the attempt read: another value (target_changed) or not found, with the time.
   - The comparison is made at each opening, per field, from the current version of the event and the last reading. It is not a stored state, so no order of decisions and reports can lose it. The fields are start, end and zone, the due date, the text, the state cancelled, and completed for a task. The text is compared with the text that Aidar meant for the provider, so a neutral word is no difference. An event that was withdrawn counts as cancelled. For an event that the approval of a create made, the other side starts as no entry: once its change has ended and the provider has no entry, it differs by that, and when it is cancelled it does not.
   - The value before the change, for an event that Aidar held before. While nothing was read at the provider yet, or the last reading says that there is no entry, the other side of the comparison is base_value of life.external_target. It is the last value of the event that a person or a source wrote or chose in Aidar, or that a reading at the provider showed, whichever is later, with its time and where it came from. It is kept per field, so a correction of the text leaves the earlier time in it. A value that an approval wrote is none of these until a reading shows it, also not by a second approval on top of it. The answer aidar leaves it as it is until the next approval. A cancellation that the provider confirms, by a report that is verified, makes it cancelled. An entry that is merely missing there does not. The approval that makes the target writes it from the version of the event before this approval, or from the values that were read for the call.
     Three cases need a rule of their own. An event that an approval makes for an open item that exists counts as held before: base_value holds the values of the item. A second target of the same event, for another provider or purpose, takes base_value, base_at and base_origin from the target that exists, per field, and not from the event, whose value can be one that only an approval wrote. And an approval that changes a field whose value the person kept with the answer aidar first writes that value into base_value, with the time of the answer and the origin person. So what is offered as the value before the change is always one that somebody chose or that stood at the provider. It is shown as the value before the change and never as read. Every rule below holds for it as for a reading, and the line about no entry at the provider in the answer provider holds only for an event that a create made.
   - Of an entry that repeats only the occurrence of the change is compared, as the provider's own record shows it. When the provider has moved on to a later occurrence and does not show this one as completed, the event says that this is not known, and only aidar can be answered.

| State of a field that differs | When | What is shown |
| --- | --- | --- |
| on the way | An approved change that carries exactly the value that Aidar has for this field now is prepared, on hold or uncertain and has not ended | Both values, with the mark not yet at the provider |
| open | Every other case, unless it was answered | Both values with the time of the reading, or with the words value before the change, and the question which one stands |
| answered | The person chose aidar for exactly these two values | Both values and the day of the answer, on the event only |

     An edit in Aidar after an uncertain change therefore opens the question at once: the change under way carries another value than the one that stands. For a start with its end and zone the three are one value.

   - The answer. It names the version of the event and the time of the reading, or of the value before the change, that the screen showed, otherwise STALE_VERSION. It covers every field that is open.
     - provider writes the values of the last reading as the next version of the event, with the person as actor, and a neutral text only into the text for the provider. The reminder and the open item follow as at an approval, and those that the approval had ended stand again. When there is no entry at the provider, an event that a create made is withdrawn with its reminder and its item. Another event gets the value before the change, which is a cancellation only when that value is one. When a task is open there and its item is done here, the item is open again with its earlier due date, and a successor that this done had made is withdrawn, except one that a person changed since then, and the answer names it.
     - aidar writes no value. The answer stands until either value changes, and then the comparison is open again.
     - send makes a proposal of a change with the values of Aidar, or of a create when there is no entry. It is approved like every other, and the difference is on the way after that.
     - An own value is a correction of the event (PATCH /events/{id}), and the comparison follows it.
   - withdraw and close can carry the answer provider or aidar in the same decision, and the screen offers the last reading first. Without an answer they are accepted too, and the difference stays open. provider then ends every other change that carries one of these fields and is prepared or on hold, by rule 6 of Ending a change, because the event has a newer value.
   - The earlier time holds until then. While a start or a due date is open, the reminder and the place on Today use the earlier of the two, and both are shown. An entry that is cancelled, withdrawn or missing on one side only still counts as standing. An item that a person stated as done stays done. A reminder whose day has passed is not sent late. Each of the two values has a reminder of its own (for_date), so one that was sent for the earlier value does not use up the one for the later. When the question is answered, the reminder of the value that does not stand ends.
   - A late report sets late_open as before, and its reading takes part in the comparison. close clears the mark with or without an answer. An answer also clears it for every change of this event whose report said verified, and closes a failed change that carries one of the answered fields.
   - In the counts. An event with an open difference is one member of processing_failure until its last day has passed. The last day is the later one of the two values, and for a period its end. It is counted once, also when a failed change or one with late_open of the same event is there already.
   - life.effect.undo holds what an answer provider needs for the reminder and the item: which ones the approval ended or made, the earlier due date and the successor. The version that an approval wrote never makes its own change out of date (Ending a change, rule 5). life.external_target.answer holds the latest answer with its two values, actor and time, and every answer has its receipt and its audit row.
7. Seen together. Before an approval the screen shows what else there is at that time, so that one thing is not put in twice and two requests do not fight: the entries of the agenda that overlap the old or the new time, and every other proposal and approved change that is not ended and carries a time that overlaps, each with its state. They are found by the times of the event, of the revision and of the last reading, and only among what the person may see. The list decides nothing. An entry without a time is compared by its day.

Carrying out an approved change. BRD ACT-04, ACT-05, CARE-06. These rules hold for calendars and task lists, and where it is said for every effect.

1. Where Aidar may have something written. write_allowed of the connection is false until the person who owns the source sets it in Sources. It can be set only after a first complete list has named the calendar or the task list, so the person sees by its name which one it is. Without that the answer is INVALID with list_unknown. At most one calendar of an account has it, and any number of task lists. A proposal can name another target, but approve is INVALID with target_not_allowed. When it is taken away, an attempt that is prepared is handed out no more and shows this reason. It is a narrowing and goes into the revocation journal. No tool sets it, and a calendar is never found by itself.
   The list that is read is the one that was meant. Each list and each report names the reference of the calendar or the task list. The first list sets list_ref and list_name, and Sources shows the name. After that another reference is INVALID with other_list, and nothing of it is stored. A list that is renamed keeps its reference and gets the new name. Another calendar or list is another connection.
2. What must have been read. A change, a cancel or a complete of an entry that Aidar does not know by a reading of its own needs the values that the assistant read: at least the title and the start, or for a task the title and the due date or the statement that it has none. The reference must lie in a target with write_allowed. Without them the proposal is stored with target_values among the missing fields, and approve is INVALID. The operator compares all values that are there.
3. An occurrence with a time. The revision, the operation and life.external_target carry occurrence_time beside the date when the task has a time of day. Two occurrences of one date are then two, in the unique key as well. complete, the check and done of the item compare both. A task without a time has one occurrence a day.
   When an approved change of the date or the time of a repeating task is verified, by a report or a check, the life.external_target of its item takes the new date as occurrence_on and the new time as occurrence_time, or none, in the same transaction. A list that was read between the writing and the report finds the earlier occurrence missing and the new one without an item (section 08, Reading a task list, rules 3 and 4), also when only the time is another one. Its look-up says not_completed, the same target takes the same date and time, the item keeps its reminder, and the later report changes nothing more.
4. Health. An operator receives a marked change only when its client holds aidar.health.read and aidar.health.write for every person of the marker, because the report writes marked rows. Any other client is told nothing, also not that something waits. There is no second payload without a marker: the client that lists the calendar needs the same two rights for the same person (section 08, Reading a calendar, rule 9).
   operator_available says what would really happen: the function effects has a writer, this client is not revoked or paused, holds aidar.effects and for a marked change both health rights, and the target has write_allowed. Otherwise it is false with the first reason that holds: no_writer, client_paused, no_health_right or target_not_allowed. The screen says this before the approval.
5. Neutral text. life.proposal_revision keeps made_under, the value of ops.marker_key that the proposal had when the revision was made. approve and retry of an external change compare it with the present one. Another value is STALE_VERSION with text_needed: the record was marked after the text was written. The screen then shows the neutral word in the place of the text, and correct makes the next revision with it or with a text that the person types now. So no text from before the marking reaches a provider by an approval after it. The answer to a marking names the changes of this record that are approved and not written yet, with their text, so that the person can withdraw them.
6. Which report counts, for every effect.
   - Any client of the account with aidar.effects may report an attempt, also one that is not the writer any more, because a report writes nothing at a provider and the truth must not be lost. Another account gets NOT_FOUND. Only the writer receives work.
   - verified is final for an attempt. A later report of a failure, a hold or an uncertain result is stored in the history and changes nothing. uncertain, hold and failed give way to a report with a later reading. Of two reports with the same time the one that shows the object wins.
   - The time of a reading comes from the clock of the operator. A reading up to two minutes before the approval, or before the request of a check, counts as made at that moment. An earlier one counts as missing, as before.
7. A move of the writer. When another client was the writer less than ten minutes ago, the new one receives checks at once and changes to write only after these ten minutes. An operator writes within two minutes of its last question with the effect ID, otherwise it asks again. DENIED, an empty answer and no answer all mean: write nothing. A write that the earlier client began before the move has then arrived when the new one looks.
8. A change that is withdrawn while an operator may have it. When withdraw, also by rule 6 of Ending a change, ends an attempt in the state prepared that was approved for a calendar or a task list, the same transaction asks for one check of it. It reads and writes nothing. absent changes nothing and is not shown. present sets the effect to verified with late_open, because the provider holds what Aidar withdrew. different stores the reading, and the comparison of rule 6 above shows it. unavailable, or no operator, leaves the check waiting, in no count, for 30 days. A person can also ask for a check of any ended change whose attempt is prepared. So a write whose report was lost is found.

What the approval of memory_propose writes. BRD MEM-04, DETAIL-05, ACT-01. memory_propose names one thing that Aidar holds, and the approval runs the one function that corrects that thing on the screen.

| The proposal names | Function that the approval runs |
| --- | --- |
| A fact of the knowledge model, by entity and predicate, also one without a value so far | The correction transaction of section 10, with change_kind and effective date as for a meeting claim |
| A note, about an entity or about nothing that is named | The same transaction, with the predicate note (An entry that starts in an AI client, rule 13) |
| A link | Links between records, section 10. A person decides in the browser as for any suggestion. |
| An event | PATCH /events/{id} |
| An open item, a deadline, an expense, an odometer reading, a fact that a person stated | POST /records/{kind}/{id}/versions, also done, cancel and reopen. These always wait, whatever the switches say. |
| A case | POST /records/case/{id}/versions: close, correct or reopen |
| The experience of a closed case | POST /records/case_experience/{id}/versions |
| A record of someone's health | None. INVALID with use_propose_entry, type correction. |
| Nothing that Aidar holds, and no note | None. INVALID with use_propose_entry. |

1. A proposal with a function is a row of life.proposal with kind entry and type change. The revision holds the record, its version, and before and after per field. All rules of An entry that starts in an AI client hold for it, also replaces, the marker, the owner account and the approval in the browser. An evidence reference that the client sent stays with it. A link stays what section 10 says.
2. The approval names the version of the record that the proposal was made from. A newer version returns STALE_VERSION with the present values, and nothing is written.
3. It writes nothing that the function does not write for a person at the screen, and nothing else.

### A report or an analysis that a person keeps

BRD KNOW-07, STAT-01, MEM-01. The pages of a service, a vehicle and a case are computed at each opening. A person can keep such a report as it was on a day, and can keep an analysis that an assistant wrote in a conversation. Reports about health are health.report_edition (section 12) and never stand here.

report.kept_edition is append-only, class T, one row per edition: kind (service_report or analysis), title, scope (one service, one vehicle or one case, or none for an analysis), period, language, as_of, previous edition, the records as kind, ID and version, the figures as they were shown, coverage, gaps, and the pieces of text.

1. service_report. Aidar chooses the records and computes every figure with the query of the page, from the scope, the period, the rights of the person and as_of. It also says what changed since the previous edition of the same scope. An assistant sends none of this and can add text. A person keeps one on the screen without an assistant.
2. analysis. It is the text of an assistant: at most 40 pieces with at most 500 characters each. It starts with propose_entry only, and the screen shows the whole text before the approval. A piece names the records that it rests on, or a public source with name and address, or it carries the mark names no record. A longer text is INVALID with too_long and is never cut.
3. Every piece is labelled as the text of an assistant, on the screen and in an export. The edition is no source and no evidence. No fact, total, brief, reminder or recall uses it. Search finds it by its title only.
4. Nothing about health. A named record, case or vehicle with a marker, or a call with concerns_health_of, is INVALID with use_health, and the person keeps it as a health report. A service_report leaves out every marked record, and every edition says in one fixed sentence that records about health are not in it, whether there are any or not. The approval asks whether the text speaks of someone's health. With yes it is INVALID with use_health and the proposal stays.
5. An edition is read with the rights of today. For a record that changed, was marked as wrong, was withdrawn, forgotten or lost its source since then, rule 3 of A kept report (section 12) holds. A figure that contains a withheld record is withheld too.
6. An approval of a text whose records changed after it was written names them first, as for a health report. An edition is never changed. One that is not wanted any more is forgotten (below).

### Forgetting and pinning

BRD MEM-04, MEM-05, AT-59. Forgetting removes content that Aidar holds only because a person or an assistant said it, or that Aidar derived. It is not a way to delete a business record that a document supports, and it never deletes a file or an entry at a provider. A person does it in a signed-in browser session. No client can.

| What can be forgotten | What goes |
| --- | --- |
| An important memory, a reusable experience or another memory entry | The entry. The records it was made from stay, and it is not made from them again. |
| A log entry or another record that rests on statements of persons only | The words and values in all its versions, its statements and its log rows. When it is not withdrawn yet, the same transaction withdraws it first, with the rules of a withdrawal. |
| A record of section 12 that rests on statements of persons only | The same. When it is not marked as wrong yet, the person does that first. |
| A kept report or analysis, also about health | The edition. Other editions stay, without the text that rests on this one. |
| A section of the Wiki that the person wrote | The section with its revisions |
| A proposal of the kinds entry and rule that has ended | The words in all its revisions and its reported statement. A record that it became stays, and is forgotten by itself. |

1. What goes with it. The words of a forgotten record must not stay in any place of Aidar that the preview does not name. The act goes through every place where they can stand:

| Place | What the act does |
| --- | --- |
| The record: life.event, life.event_version, life.record_version, life.obligation, life.reminder, knowledge.case, knowledge.case_link, knowledge.experience, the other tables of section 09 that hold it, the tables of section 12, the family rows with their change log, ops.version_history, life.external_target | Empties every value, the business key made of words, the typed reasons, the last reading, the value before the change and the answer to a difference |
| Its statement: source.evidence of kind user_statement, ops.source_ledger and ops.issues for the statements of a day | Empties the words of this record. Those of another record of the same day stay. |
| Every proposal that names the record or the edition: one that made it, changed it or was to change it, of any kind, any member and any state, also rejected, declined, dropped, withdrawn or closed | Empties all revisions with their values before and after, the reported statement, the reasons typed at its decisions, and in its changes and checks the before state, attempted action and readback. Of a list only the items about this record. One that still waits is declined in the same transaction. |
| A proposal that does not name it as its record and holds a text or a value that rests on it | Loses this text or value, and the rest stays |
| Knowledge: assertions, versions, aliases and decisions that rest on no other evidence, and memory entries, experiences and case links made from this record alone | Empties them. What has other evidence stays, and the preview names it. |
| Texts of an assistant in kept editions, on topic pages, in a returned medical review and in a period summary, figures of a kept edition, and suggested items of a question sheet | Empties each piece, figure or item that rests on it. The rest stays, and the place is withheld as rule 3 of A kept report (section 12) says. |
| report.daily_log | Empties its rows |
| Search documents, vectors, projections, notes and Wiki pointers | Removes or rebuilds them without it |
| ops.receipt, ops.audit_event, ops.exception, ops.outbox, ops.run, ops.run_log, knowledge.suppression | Hold identifiers, states and times only. A digest made from its values and a reason that a person typed are emptied. The key of the suppression is the identity and never a word. |
| An urgent notice that the statement raised | Its words and its note are emptied. An open one must be closed first: INVALID with not_forgettable and the reason notice_open. |

   A change at a provider that is approved and not finished (failed, uncertain or with late_open) must be closed first: INVALID with not_forgettable and the reason change_open. What is prepared or on hold ends with the withdrawal of the record. A report that comes in after the act is stored with its state and without its values. It sets late_open, and the line on Home says only that an entry was written at the provider after all, so the person can look there and close it.
2. The preview comes first. It names what goes, with each proposal, edition, page, summary and question sheet of rule 1 by its kind and date, and what stays, each with the reason: a record that a document supports, a record that holds a statement of its own, a frozen Morning Brief that mentions it, a text that a person wrote elsewhere and that links to it, an urgent notice that a document raised, the original at the provider, copies that were exported or that an AI client has already read, and recovery sets until they expire. Anything else that is asked for is INVALID with not_forgettable and the reason: the person corrects or withdraws it, marks it as wrong, excludes the source, or deletes the original at the provider.
3. The act names the digest of the preview. When something changed since, it returns STALE_VERSION with the new preview. In one transaction it writes one knowledge.suppression row with the scope forget for the identity of the record, one for each proposal, log row, piece of text and figure of rule 1, and one audit row. Every read tests these rows, so the content is gone from pages, lists, search, recall, tools and exports at once. A job then empties the content columns, removes search documents and derived rows, and leaves the identifiers, the versions and their times. This is the only function that changes an append-only row, and it can only empty it.
4. It is final. The same thing said again later is a new record. A rebuild, a refresh, an import and a restore do not bring the forgotten one back (section 16).
5. Activity shows the person that something was forgotten, when and by whom, without a word of it. A caller who asks for it gets NOT_FOUND, and no count or gap says that there was something.
6. The rights are those for correcting the record. A record with a marker needs both health rights for that person. A proposal that is forgotten by itself belongs to its account. One that goes with its record needs no more than the right to the record, and the preview shows none of its words.

A pin. knowledge.pin holds tenant, account, kind, record ID, pinned_at and ended_at. It puts a record first in the lists of that account and changes nothing else. It keeps no record longer, and gives no right to one that expired, lost its source or is no longer shared. Such a record leaves the list without a word.

### Exceptions of one source owner

ops.exception carries owner_account_id. It is set for marked_urgent_unplaced and calendar_emptied to the account that owns the source, and is null for a kind that every member with the purpose may see. It is copied from owner_account_id of source.connection when the row is written. The condition owner_account_id is null or equals access.ctx_actor(), a function that reads the actor of the signed context like the functions of section 05, is part of the read policy and of the update policy of aidar_app, joined with AND. It is never a policy of its own, because PostgreSQL joins permissive policies with OR and the row would show to every member. The insert check and the policies for export and census do not carry it. A second condition of the same kind concerns clients only: folder_subject_id is null, or the caller is a signed-in person, or it is in the list health.read of the client. The person who owns the source therefore always sees that something urgent waits, also when they have no right to that health record, and an assistant without that right does not learn that something urgent came from a health folder. The function takes folder_subject_id from the binding, never from the client. A row with an owner is therefore listed, counted, opened and closed for that account only. api.widget_counts applies the same condition with the account of the grant, so that the two totals stay equal. Only a signed-in person closes such a row, never a client or a job, apart from a transaction that raises a notice for the item, that opens the line of a newer revision, or that reads a calendar completely again (calendar_emptied, section 08, Reading a calendar, rule 8).

One line stands for one revision of one source item. The key tenant, kind, source reference and revision is unique over open and closed rows. A replay of the same revision changes nothing and never opens a closed line again. A newer revision that carries a mark opens a line of its own and closes the open one of the same item with the reason replaced. row_version rises with each change of state, and the closing route compares it. When the membership of the owner ends, the connection leaves the state active, and its open lines pass to the owner of the workspace, so that no line stays open unseen.

### Refused and pending writes

Register item DIS-006. The inherited system records a write that a store refused as an entry that waits for an update. Aidar has three different cases and keeps them apart.

| Case | Record | State | Shown as |
| --- | --- | --- | --- |
| A provider refuses or does not confirm an approved change to a calendar, a task list or a file | life.effect, with writeback_kind (VOC-15), attempt_no, provider_readback and the refusal message as error_class and a short text without values | One of VOC-13. A refusal is failed. An unknown outcome is uncertain. A missing condition is hold. | Home count processing_failures when failed and pending_writeback when uncertain or on hold, Activity, and the item's own detail |
| Aidar refuses a write by an operator for a business reason: conflict, stale version, capability blocked, or held without a question for a person | One ops.audit_event per attempt, and one ops.exception of kind refused_write per principal, operation and request key, with first_seen, last_seen and next_action. The outcome code names the reason. | open until a later write with the same business key commits or a person closes it | Activity |
| An inherited entry that waits for an update | life.effect with writeback_kind and legacy columns: sheet label, row key, column, proposed value and refusal message as the source gave them, under the class and marker of the record it concerns | hold, with writeback_kind refused update | Migration report, Activity and the item's detail. Nothing is written to the old store. |

1. A refusal for authorization reasons is an audit event only. It returns nothing about the object.
2. A refused write changes no fact. The proposed value is kept only in the effect row and is labelled proposed.
3. The Home counts pending_writeback and processing_failures never hold the same object. The rules are below.
4. The standing write-back obligation (BRD ACT-09, PAR-17) is one life.obligation row per tenant. Its count and the oldest date are computed at read time from the changes that are not ended and whose latest attempt is prepared, uncertain, hold or failed, so that the row never disagrees with them. It closes when the count is zero. Its number differs from the Home count pending_writeback on purpose: it includes failed changes, because they still have to be written, and leaves out proposals without an approval. The row itself is a member of no bucket.
5. life.effect gains the columns proposal_id (the approved proposal, null for a write without one), writeback_kind, error_class, legacy columns and the columns of Ending a change. For a write without a proposal the same rules hold with the effect in the place of the proposal. Its states are VOC-13.

### An amount that waits for a person

A mail about a renewal can name another amount than the one that Aidar holds. Messages arrive and are processed in any order, so the wrong amount could win. TA 07A, API 05 (submit_event) and API 05C.

1. The time of the source decides, never the time of the call. Only a mail has such a time: the moment at which the provider received it, which the operator sends as source.received_at. A time once stored does not change. A file has none, because a person can save an old letter today. Of a file, and of a mail without its time, Aidar knows only that it is not later than the moment at which Aidar first stored that revision or that message. Amounts are compared in one currency only, and rows with the role waiting take no part.
   - The same amount as the current one is kept as support, from every source.
   - Another amount in a mail whose time is earlier than that of a mail with the current amount is kept as support and changes nothing.
   - Another amount in a mail becomes the current quote, with a new version of the event, when its time is later than that of every known mail with another amount than its own, and later than the moment at which Aidar first stored every file and every mail without a time that names another amount than its own. A source that Aidar knew before the last choice of a person (rule 3) is not asked any more.
   - Another amount in a later revision of a file becomes the current quote only when every known amount of the renewal comes from earlier revisions of this one file and no person has chosen. An earlier revision that is read late is kept as support.
2. In every other case the order is not known, and the new amount waits. So another amount in a file waits whenever a mail, another file or a person has named one, and another amount in a mail without its time waits always.
3. An amount that stands after a choice of a person counts with the time of that choice. A choice is an answer by rule 6, and also an amount that a person typed or corrected on the event. A mail that was received after the choice replaces it by rule 1. A mail that was received before it and is processed after it, with another amount, waits unless rule 1 keeps it as support, because the person did not know it.
4. A submission of an operator is HELD, and a person is asked, for these reasons. The first that applies is named.

| reason | When | The person can |
| --- | --- | --- |
| several_matches | More than one event fits | Open the original, file it by hand and close the line |
| decided | The renewal is no longer open | keep |
| corrected_by_person | A person corrected the event, and the message says another state | use or keep. use takes the amount and leaves what the person corrected. |
| other_amount_in_message | The same message was read before with another amount | use or keep. As everywhere, use makes the amount that was read now the current one, also when another message is later. |
| order_unknown | Rule 2 or 3 | use or keep |

   A message whose source was withdrawn is HELD with source_unavailable. It leaves an audit row only and asks nobody.
5. What is stored. One life.event_evidence row with the role waiting holds the amount and the reason. One ops.exception of kind held_message, with the same reason, is the line for the person. Its key is the event and the source: the message, or the file with its revision. The extraction revision is no part of it, so a repeated submission of the same message changes the line that is there and adds none. With several_matches there is no such row, and the line names the source reference alone. No line of the kind refused_write is written beside it. A waiting amount is in no total, comparison, series, reminder or brief text as an amount, and it takes no part in the order of rule 1. The line takes the marker of the event, or of the connection when there is no event, and a caller without that right gets neither the line nor a changed count.
   The line is a member of processing_failure. It is counted as the open item of the event when there is one, else as the event, else as itself, so that one renewal is one object in the total also when its decision is waiting too.
6. A person chooses with use or keep, against the version of the event that the page showed (POST /events/{id}/waiting-amounts). The page shows both amounts with their sources and times, and every other message that names one. use makes the waiting amount the current quote and keep makes it support. Both write decided_at, the next version of the event, one report.daily_log row and the receipt, and close the line. When the renewal was decided meanwhile, only keep is left. No client can choose. The sheet on which a person decides about the renewal shows a waiting amount beside the current one.
7. What closes the line: the choice, or the same message sent once more with its time when that makes the order known. In the second case the amount becomes the quote or support by rule 1. No other message closes it, also not a later one about the same renewal: that one can become the current quote, and the earlier question stays open. When a person withdraws or forgets the source of the waiting amount, or the event, the row and the line end with source_unavailable. While the source is only out of scope, both are on hold and come back with it (section 08, folder rule 16).
   The same for the amount that stands. Its sources are all messages and files that name it, and a choice of a person by rule 3 needs none. When a person withdrew or forgot all of them, rule 1 is applied to those that are left. An amount that a person put aside does not come back by it. When they are only out of scope, the amount keeps its place and is withheld with source_unavailable. It is in no total, comparison, reminder or brief text, and no other amount takes its place for that reason alone. A new message is compared with it as before, and it is shown again when its source is in scope.
8. The answer to the operator names the reason. resend says with_received_at when the message came without its time and the reason is order_unknown, otherwise it is empty. The operator may then send this message once more with the time under the next extraction revision, and nothing else. It never looks for a different amount.

Author's self-check on 30 December 2026, a small model in Python, not acceptance evidence. 100,000 random cases for each of eight settings, with two to seven sources in random order: with and without mails that lack their time, with and without files in several revisions, with and without choices of a person. In no case did an amount stand while a later one was known and neither current nor waiting. With mails and their times alone about 1 in 75 sources waited, because two times were equal. With one file to every two mails about 1 in 5 waited, on random amounts out of three.

## 10 / Two-clock knowledge model

### Tables

```sql
create table knowledge.typed_edge (
  tenant_id     uuid not null,
  edge_id       uuid not null default gen_random_uuid(),
  from_node_id  uuid not null,
  predicate     text not null,               -- controlled vocabulary, for example weekly_review_day
  single_valued boolean not null,
  to_node_id    uuid,                        -- multi-valued relation only, one edge per target node
  rejection_key text,                        -- survives rebuilds and renames (TA KG-02)
  primary key (tenant_id, edge_id),
  unique (tenant_id, edge_id, single_valued),
  check (to_node_id is null or not single_valued),   -- a single-valued relation names its target in edge_version.object_node_id
  foreign key (tenant_id, from_node_id) references knowledge.node (tenant_id, node_id)
);
create unique index typed_edge_fact_key on knowledge.typed_edge
  (tenant_id, from_node_id, predicate, to_node_id) nulls not distinct;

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
  value_key           text generated always as (   -- '' for a single-valued fact, else the value's identity
                        case when single_valued then ''
                             else coalesce(object_node_id::text, value_norm::text, value_text, '') end) stored,
  origin_version_id   uuid,                  -- null: this row asserts a value. Set: a retained segment of that assertion.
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
  foreign key (tenant_id, origin_version_id)
    references knowledge.edge_version (tenant_id, edge_version_id),
  check ((valid_from_state = 'known') = (valid_from is not null)),
  check ((valid_to_state = 'known') = (valid_to is not null)),
  check (valid_from is null or valid_to is null or valid_from < valid_to),
  check (superseded_at is null or recorded_at < superseded_at),
  constraint one_confirmed_value_per_instant exclude using gist (
    tenant_id with =,
    edge_id   with =,
    value_key with =,
    tstzrange(valid_from, valid_to, '[)')         with &&,
    tstzrange(recorded_at, superseded_at, '[)')   with &&
  ) where (state = 'confirmed'
           and valid_from_state <> 'unknown' and valid_to_state <> 'unknown')
);
create unique index edge_version_one_assertion_per_instant on knowledge.edge_version
  (tenant_id, edge_id, value_key, recorded_at)
  where origin_version_id is null and state = 'confirmed';
```

| Entity | Role |
| --- | --- |
| knowledge.node, knowledge.node_version | Scoped stable entity and its two-clock attribute versions, with reviewed aliases |
| knowledge.typed_edge | Fact identity: entity, predicate and cardinality. One directed edge serves both link and backlink. |
| knowledge.edge_version | One two-clock version of a fact. The only column that may be updated is superseded_at together with closed_by_decision, once, from null. |
| knowledge.edge_basis | edge_version_id or decision_id, evidence_id, role supports or contradicts |
| knowledge.decision | tenant_id, decision_id, kind, actor, decided_at, expected_version_id, reason, receipt_id |

Two kinds of version row exist. An assertion introduces a value: an original recording, or the replacement written by a correction. Its origin_version_id is null and its effective interval is the interval that was asserted. A retained segment restates an earlier assertion on the part of its interval that a correction left untouched. Its origin_version_id names that assertion, and it takes its support from that assertion, never from the decision that cut it.

The exclusion constraint makes it impossible to store two confirmed rows for one value key that are both effective at one instant and both believed at one instant. For a single-valued fact the value key is empty, so the constraint covers the whole fact. It needs the btree_gist extension. The unique index of assertions gives every fact a strict order in knowledge time. The unique index of edges gives an entity and predicate one edge row, or one per target node for a multi-valued relation, so one value is never held on two edge rows where a correction could miss one of them. Versions with an unknown bound stay outside the constraint and outside exact answers, and are returned as indeterminate (TA 14D step 4).

### Correction transaction

knowledge.confirm_correction runs TA 14D step 3 in one function call:

1. Lock the knowledge.typed_edge row FOR UPDATE.
2. Read T := ops.clock_now() once, after the lock is held. In production this is clock_timestamp(). Every row written by this call uses T. Knowledge time is therefore strictly increasing per fact, even when an older transaction commits later. The transaction start time is not used, because a transaction that started earlier and obtained the lock later would write a superseded_at before the recorded_at of the row it closes.
3. Compare the expected current version and the grant epoch. A mismatch returns conflict.
4. List the assertions that this decision writes. The first is the replacement, on the corrected interval. When the fact is multi-valued and the value key of the replacement differs from that of the corrected version, there is a second one, the withdrawal: the old value, copied unchanged so that its value key is the same, with polarity = false, on the same corrected interval. A correction that only says that a value does not hold writes the withdrawal alone.
5. For each listed assertion: set superseded_at = T and closed_by_decision on each confirmed, current version with the same value key whose effective interval overlaps the corrected interval. Insert the retained earlier segment, the retained later segment when the correction has an end, and the assertion itself, all with recorded_at = T and written_by_decision. Each retained segment carries origin_version_id: the assertion that the closed row is, or restates.
6. Insert the decision and its basis rows. (A new fact that counted at once has the reported statement as its basis, section 09, An entry that starts in an AI client, rule 12.) A correction that a person types without citing a source creates one source.evidence row of kind user_statement in this transaction and uses it as the basis. Without it the decision would have no support and the correction would not be visible. Confirming a claim that came from a source adds no user statement: the confirmation is the decision, not evidence for it.
7. Insert the receipt, audit and Daily Log entries, the outbox row for projection invalidation, and raise the tenant clock.

No effective bound of an existing row is edited. Half-open intervals on both clocks leave no gap and no overlap at T.

Why the withdrawal is an assertion. A multi-valued fact holds several values at one instant, so a new value says nothing about the others, and step 5 closes rows of one value key only. Closing the stored row of the old value would not remove it either, because the resolver replays assertions and never reads a stored superseded_at. The withdrawal rests on the same decision and the same basis as the replacement. If that basis is revoked, both stop counting together and the old value stands again, as it does for a single-valued fact. A single-valued fact needs no withdrawal: old and new value share the empty value key, and the replacement closes the old row. When the old and the new value of a relation are two target nodes, they lie on two edge rows. Step 1 then locks both, in the order of edge_id, and the withdrawal is written on the edge of the corrected version.

### Visible history and the single resolver

Stored rows are the history when every decision still has support. They are not read to answer a question, because support can be withdrawn later. If the resolver only hid the rows of a withdrawn decision and reopened the rows it had closed, a later correction would not cut the reopened row, and one fact would answer with two values. The independent review of 30 December 2026 showed exactly that for a chain of two corrections.

The rule is therefore: the visible history is the history that the usable assertions alone would have produced, applied in the order of their knowledge time. An assertion is usable when it is confirmed, both bounds are known, and at least one supporting evidence row of the assertion itself or of its writing decision is available.

```sql
create view knowledge.assertion_usable
with (security_invoker = true, security_barrier = true) as
select ev.*
from knowledge.edge_version ev
where ev.origin_version_id is null
  and ev.state = 'confirmed'
  and ev.valid_from_state <> 'unknown' and ev.valid_to_state <> 'unknown'
  and exists (select 1
              from knowledge.edge_basis b
              join source.evidence e
                on e.tenant_id = b.tenant_id and e.evidence_id = b.evidence_id
              where b.tenant_id = ev.tenant_id
                and b.role = 'supports'
                and e.availability = 'available'
                and (b.edge_version_id = ev.edge_version_id
                     or b.decision_id = ev.written_by_decision));

create type knowledge.history_row as (
  origin_version_id uuid,          -- the assertion that this row is or restates
  value_key         text,
  value_text        text,
  value_norm        jsonb,
  object_node_id    uuid,
  polarity          boolean,
  valid_from        timestamptz,
  valid_to          timestamptz,
  valid_precision   text,
  recorded_at       timestamptz,
  superseded_at     timestamptz);

create function knowledge.history(p_edge uuid, p_known_at timestamptz)
returns setof knowledge.history_row
language plpgsql stable set search_path = pg_catalog, knowledge, pg_temp as $$
declare
  a   record;
  cur knowledge.history_row[] := '{}';
  nxt knowledge.history_row[];
  r   knowledge.history_row;
  lo  timestamptz;
  hi  timestamptz;
begin
  for a in
    select u.* from knowledge.assertion_usable u
    where u.edge_id = p_edge and u.recorded_at <= p_known_at
    order by u.recorded_at, u.edge_version_id
  loop
    lo := coalesce(a.valid_from, '-infinity');
    hi := coalesce(a.valid_to, 'infinity');
    nxt := '{}';
    foreach r in array cur loop
      if r.superseded_at is null and r.value_key = a.value_key
         and coalesce(r.valid_from, '-infinity') < hi
         and lo < coalesce(r.valid_to, 'infinity') then
        if coalesce(r.valid_from, '-infinity') < lo then          -- retained earlier segment
          nxt := nxt || row(r.origin_version_id, r.value_key, r.value_text, r.value_norm, r.object_node_id,
                            r.polarity, r.valid_from, a.valid_from, r.valid_precision,
                            a.recorded_at, null)::knowledge.history_row;
        end if;
        if hi < coalesce(r.valid_to, 'infinity') then             -- retained later segment
          nxt := nxt || row(r.origin_version_id, r.value_key, r.value_text, r.value_norm, r.object_node_id,
                            r.polarity, a.valid_to, r.valid_to, r.valid_precision,
                            a.recorded_at, null)::knowledge.history_row;
        end if;
        r.superseded_at := a.recorded_at;                         -- closed in knowledge time
      end if;
      nxt := nxt || r;
    end loop;
    cur := nxt || row(a.edge_version_id, a.value_key, a.value_text, a.value_norm, a.object_node_id,
                      a.polarity, a.valid_from, a.valid_to, a.valid_precision,
                      a.recorded_at, null)::knowledge.history_row;
  end loop;
  return query select * from unnest(cur);
end $$;

create function knowledge.resolve(p_edge uuid, p_effective_at timestamptz, p_known_at timestamptz)
returns setof knowledge.history_row
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select h.*
  from knowledge.history(p_edge, p_known_at) h
  where h.superseded_at is null
    and h.polarity
    and coalesce(h.valid_from, '-infinity') <= p_effective_at
    and p_effective_at < coalesce(h.valid_to, 'infinity')
$$;
```

knowledge.history applies the same close-and-retain step as the correction transaction, in memory, to the usable assertions recorded at or before known_at. The rows it returns with superseded_at null never overlap in effective time for one value key, because each assertion closes every current row it overlaps before it is added. knowledge.resolve therefore returns at most one row for a single-valued fact, and at most one row per value for a multi-valued fact. A winning row with polarity false means that the value is known not to hold, and the resolver returns no row for it.

Rules:

1. POST /api/v1/knowledge/history, the Wiki, the Meeting Brief, the Daily Log and the MCP tools all call knowledge.history or knowledge.resolve. No second implementation exists (TA 14D step 5). No reader selects from knowledge.edge_version directly, and the retained segments and superseded_at of stored rows are never the source of an answer.
2. Omitted clocks are resolved once at request start to the statement snapshot time.
3. Support returned with an answer lists only the available evidence of the assertion in origin_version_id and of its writing decision.
4. The resolver never writes and never replays an effect.
5. A frozen artifact, such as a Morning Brief edition, is a stored immutable row. It is never recomputed from the resolver, so a later correction cannot change it.
6. An answer for a known_at instant is final once every transaction that started before that instant has ended. With single-request transactions this window is milliseconds. The acceptance tests query at least one second away from a transaction.
7. Stored rows equal the replay. For a fact whose assertions are all usable, the rows of knowledge.history(edge, infinity) equal the stored rows on origin, both bounds and both clocks. A release check and the W-06 suite compare them. A difference is a defect of the correction transaction, never a reason to read the stored rows instead.
8. The version ID of an answer is the stored row with the same origin, bounds and recording time when one exists, and otherwise the origin assertion. A row that exists only in the replay, after a withdrawal, has no stored counterpart and reveals none.
9. An assertion with an unknown bound never takes part in the replay. The history route returns it beside the answer and reports answer_state indeterminate when it is usable, was recorded after the answering assertion and at or before known_at, and its known bound does not exclude effective_at.

### Links between records

BRD GRAPH-04 to GRAPH-08, TA KG-01 to KG-05. A link is a typed_edge whose object is another node. API 05D has the fields.

1. One row per link. The controlled list of types gives each type a name for either end and says whether it has a direction. The opposite name is never a type of its own. For a type without a direction the write function puts the smaller node_id first, so the unique index allows one row for a pair.
2. A confirmed link is what knowledge.resolve returns for the edge now. A suggestion is a version row in state proposed that is not closed and has available support. It is read through one view, knowledge.link_suggestion, which also returns a version in state disputed. The state is computed for each caller from what the caller may see. disputed is a link that nobody confirmed and that has at least one visible item against it. When the item against it is hidden from the caller, the link reads as suggested, in the list, the numbers and the filters alike. A confirmed link stays confirmed when evidence against it arrives, until a person decides. It then carries contradicted, again only from visible items. Neither a suggestion nor a disputed link enters a resolver answer, a sum, a brief or a way. The totals of the graph name them apart. An edge that has a confirmed answer shows no suggestion beside it.
3. Both directions are indexed: from_node_id and to_node_id on typed_edge, and object_node_id on edge_version for a single-valued relation.
4. The version that a decision names is made of the assertion and the recorded_at that knowledge.resolve returned for it. It changes when a correction cuts the interval, and when a withdrawn source brings an earlier answer back. New evidence for or against a suggestion closes its row and writes the next one, so its version changes too. For a rejected link the version names the rejecting decision.
5. rejection_key is the type together with the stable references of both ends: the item at its provider, or the ID of a record of Aidar. No name, path or folder is part of it. For a type without a direction the two references stand in the byte order of their text. A file with the same digest as an end of the rejected link counts as that end, so the function looks for the keys of all items that share the digest of either end. A copy, a restored file and a move to another provider with the same bytes therefore find the rejection. A file whose bytes change on the way, such as a converted document, is a new item.
6. reject and unlink write the decision, its basis rows for every evidence item that the link had at that moment, and one knowledge.suppression row with the scope link, the rejection_key and the decision_id. unlink also writes the withdrawal of the correction transaction. A second rejection adds its own decision, and the newer one replaces the row.
7. Rules 7 to 9 bind every writer that is not a person: a rule, an assistant, an operator, an import and a rebuild. Links are written by one function only, which takes the kind of the writer from the signed context and never from an argument. A person is the writer only of a decision in a signed-in browser session (API 05D). The function looks for the key first. With a suppression it writes nothing, unless one supporting item is new. An item is new when it is neither an item of the basis of the decision nor a copy of one with the same digest. A newer revision of an item of that basis is new only when a field that the rule compares has another value, and for a writer that compares no fields it is not new. The function tests this itself on the stored items. Text of an assistant, and a statement that reached Aidar through a client, is never a new item. A rename, a move and a rebuild are therefore never new.
8. After a suppression none of these writers writes a confirmed link for that key, however strong its evidence is. With a new item it writes a suggestion with the earlier answer. Such a suggestion exists only for a caller who may see at least one of the new items, and earlier_answer names only those. For every other caller the link stays rejected. Only a person confirms it. Every confirmed link that a person makes, by confirm or by change_type, deletes the suppression row of its key in the same transaction, so a later rebuild may write it again.
9. A suppression whose decision is missing, for example after a restore, blocks every candidate of its key from these writers. The decision is not guessed. A link whose key has a suppression is never returned as a confirmed one that holds now, whatever its rows say. This covers a restore that brings back an old link together with the captured suppression. A submission of a client that is only such a link gets INVALID. One with other parts keeps them and names the link under links_not_written. The reason declined_before is returned only when that client could read the rejected link.
10. change_type locks both edges in the order of edge_id, writes the withdrawal on the old one with its suppression, and the confirmed assertion on the new one.
11. A link of an item that is marked for a person's health carries the marker. A link that touches two persons is visible only to a caller who may read both ends.

The way between two records runs in one function, api.graph_path, as the caller. It goes outward from the first record one link at a time, reads confirmed links only, keeps the records that it has visited and stops at the limits of API 08. Row security has removed the hidden records and links before the function sees them.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence. A small model of this search under row security ran on 300 random graphs of 14 records with about a fifth of the records hidden, and compared all 27,300 pairs with the same search on graphs from which the hidden records and links had been removed. No answer differed. Every way found was the shortest one, and none within four links was missed. A record with 450 links stopped at the limit of 400. The model used a table for confirmed links and not the resolver. Rules 5 to 9 were reasoned and not run.

### Northwind fixture, FX-NORTHWIND

Zone America/Toronto, UTC−05:00. T1 = 1 February 2027 09:00. T2 = 12 February 2027 16:20. Fact key: workspace WS-A, entity ENT-NORTHWIND, predicate weekly_review_day, single-valued.

| Row | Kind | value_text | valid_from | valid_to | recorded_at | superseded_at | written_by | closed_by | Supports |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NW-V1 | assertion | Friday | 1 Feb 00:00 | open | T1 | T2 | none | NW-D1 | NW-S1 |
| NW-V2 | retained segment of NW-V1 | Friday | 1 Feb 00:00 | 8 Feb 00:00 | T2 | current | NW-D1 | none | NW-S1, through NW-V1 |
| NW-V3 | assertion | Monday | 8 Feb 00:00 | open | T2 | current | NW-D1 | none | NW-S2, NW-D1 |

The exclusion constraint accepts these rows: NW-V1 and NW-V2 overlap in effective time but not in knowledge time, and NW-V2 and NW-V3 share knowledge time but not effective time. The replay of the two assertions NW-V1 and NW-V3 gives the same three rows.

| effective_at | known_at | Replay row | Answer |
| --- | --- | --- | --- |
| 9 Feb 12:00 | 11 Feb 12:00 | NW-V1 | Friday |
| 9 Feb 12:00 | 13 Feb 12:00 | NW-V3 | Monday |
| 5 Feb 12:00 | 13 Feb 12:00 | NW-V2 | Friday |
| 8 Feb 00:00 | 13 Feb 12:00 | NW-V3 | Monday, inclusive start |
| 7 Feb 23:59:59 | 13 Feb 12:00 | NW-V2 | Friday, exclusive end |
| 9 Feb 12:00 | 12 Feb 12:00 | NW-V1 | Friday, before the transaction |
| 9 Feb 12:00 | 12 Feb 16:20:00 | NW-V3 | Monday, inclusive recording |
| 9 Feb 12:00 | 12 Feb 16:19:59 | NW-V1 | Friday, one second before the transaction |
| 31 Jan 12:00 | 13 Feb 12:00 | none | Not recorded |
| 9 Feb 12:00 | 31 Jan 12:00 | none | Not recorded, nothing was known yet |

These are the ten queries of the published fixture: three from the BRD and seven boundary cases.

Side effects of T2: one knowledge.decision row, one ops.receipt row, no change to any report.brief row, no change to any calendar occurrence, one life.proposal row in state proposed for the series move, and no life.obligation row.

Variant note_revoked_no_independent_support. Revocation sets availability = revoked on NW-S2. NW-D1 then has no available support, so NW-V3 is not a usable assertion. The replay sees NW-V1 alone and returns one open Friday row recorded at T1 with no end in either clock, which is the fixture row NW-R1. All three BRD queries return Friday. No interval is truncated and no row count changes shape.

Variant independent_evidence. NW-D1 also has basis NW-S3. After NW-S2 is revoked, NW-V3 remains usable through NW-S3, the history is unchanged and the support list shows NW-S3 and NW-D1 only.

Variant chained_correction_first_source_revoked, published in FX-NORTHWIND on 30 December 2026. A second correction NW-D2 at T3 = 19 February 2027 10:00, with its own source NW-S4, sets Tuesday from 15 February. Stored rows after T3: NW-V3 is closed at T3. NW-V4 is the retained segment of NW-V3, Monday from 8 February to 15 February, recorded at T3. NW-V5 is the assertion Tuesday from 15 February, open, recorded at T3. Then the only source of the first correction, NW-S2, is revoked.

| effective_at | known_at | Before the revocation | After NW-S2 is revoked |
| --- | --- | --- | --- |
| 22 Feb 12:00 | 23 Feb 12:00 | Tuesday, NW-V5 | Tuesday, NW-V5, one row |
| 10 Feb 12:00 | 23 Feb 12:00 | Monday, NW-V4 | Friday, from 1 February to 15 February, recorded at T3, no stored counterpart |
| 5 Feb 12:00 | 23 Feb 12:00 | Friday, NW-V2 | Friday, the same replay row |
| 22 Feb 12:00 | 13 Feb 12:00 | Monday, NW-V3 | Friday, NW-V1 as an open row recorded at T1 |

The fixture names the replay rows without a stored counterpart NW-R2 (Friday, open, recorded at T1 and superseded at T3), NW-R3 (Friday to 15 February, recorded at T3) and NW-R4 (after the revocation of NW-S1). After the revocation no query returns Monday, no query returns two rows, and the visible history is Friday until 15 February and Tuesday from then on. Revoking NW-S4 instead leaves Friday until 8 February and Monday from then on. Revoking NW-S1 instead leaves nothing before 8 February, Monday until 15 February and Tuesday from then on.

Variant multi_valued_value_replaced. Proposed by this file after review round 2 and asked of the requirements track, which owns the fixture file. Fact key: workspace WS-A, entity ENT-NORTHWIND, predicate contact_channel, multi-valued. At T1, source NW-S1 supports two values, Phone and Email, both from 1 February. At T2, decision MV-D1 with source MV-S2 corrects Phone to Video from 8 February.

| Row | Kind | value_text | polarity | valid_from | valid_to | recorded_at | superseded_at | written_by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MV-V1 | assertion | Phone | true | 1 Feb 00:00 | open | T1 | T2 | none |
| MV-V2 | assertion | Email | true | 1 Feb 00:00 | open | T1 | current | none |
| MV-V3 | retained segment of MV-V1 | Phone | true | 1 Feb 00:00 | 8 Feb 00:00 | T2 | current | MV-D1 |
| MV-V4 | assertion, the withdrawal | Phone | false | 8 Feb 00:00 | open | T2 | current | MV-D1 |
| MV-V5 | assertion, the replacement | Video | true | 8 Feb 00:00 | open | T2 | current | MV-D1 |

| effective_at | known_at | Answer | After MV-S2 is revoked |
| --- | --- | --- | --- |
| 9 Feb 12:00 | 11 Feb 12:00 | Email, Phone | Email, Phone |
| 9 Feb 12:00 | 13 Feb 12:00 | Email, Video | Email, Phone |
| 5 Feb 12:00 | 13 Feb 12:00 | Email, Phone | Email, Phone |

Phone is never returned for an instant from 8 February on once the correction is known and supported. A second correction at T3 = 19 February 2027 10:00 of Video to Email from 15 February meets a value that is already there: from 15 February the answer is Email, once.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence: the ten queries, the three variants and the two further revocations above returned these answers. The stored rows equalled the replay. A random test of 300 facts with up to seven assertions each and 12,000 point queries, with about a third of the sources revoked, returned no query with more than one row and no answer different from the latest usable assertion that covers the instant. For the multi-valued rule of review round 2, the variant multi_valued_value_replaced returned the answers above. A second random test wrote 200 multi-valued facts through steps 1 to 5 with values replaced and withdrawn, revoked about a third of the sources and ran 6,000 point queries: no answer differed from an independent per-value rule, no value was returned twice, and before the revocations the stored rows equalled the replay. The same test without the withdrawal returned the old value beside the new one in 174 queries.

Restore. A backup taken before a revocation still marks NW-S2 available. The restore procedure applies the restrictions captured from the faulty database after the freeze, revokes every credential and re-verifies source bindings before the application role is enabled. When that database can no longer be read, the remaining window and its controls are those of step 9 (Migration, Recovery and Test Approach, section 06).

## 11 / Wiki, memory and search

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| knowledge.wiki_subject | tenant_id, wiki_subject_id, kind, canonical node_id, aliases, locale | Deterministic alias resolution where unique |
| knowledge.wiki_authored_section | wiki_subject_id, section_id, author_account_id, revision_no, text, row_version | User prose only. Immutable revisions. Never used as evidence. |
| knowledge.wiki_evidence | wiki_subject_id, edge_version_id or fact revision, relation, grant_epoch | Pointers. Dates come from the version row through the resolver. |
| knowledge.case, knowledge.case_link | Case with state, result and outcome (section 09). Ordered evidence IDs, relation, part, decision and version. | Rejected links survive rebuilds |
| knowledge.important_memory, knowledge.experience, knowledge.memory_entry | Statement, conditions, validity interval, review date, retention class, state, generation | Recall entries are projections |
| knowledge.issue | issue_key, kind, first_seen, last_seen, state, supporting event IDs | Knowledge Health |
| knowledge.suppression | tenant_id, suppression_id, scope, key, reason, epoch, expiry, decision_id (for a link, otherwise null) | Minimal record of a rejection or forget. Applied before any rebuild and before any restore opens. |
| knowledge.search_document | object kind and ID, version, visibility keys, language, descriptor text, tsvector, trigram source | Allowlisted descriptors only (TA RET-01, RET-03) |
| knowledge.vector | object version, field policy, model_generation, input_hash, embedding vector(384) | Disposable. Owner-scoped. Exact distance over the permitted candidate set, no global index (TA RET-04). |

The Wiki page is computed. It stores no page text. A historical date in a Wiki request selects versions through knowledge.resolve under today's access.

## 12 / health

### Version chain and the current row (TA HLT-03, BRD OPH-11)

Every health table bound to a Mapping row carries the same control columns: tenant_id, subject_id, a UUID key, legacy_instance, legacy_id, row_version, superseded_by, dedup_key, primary_source_id, statement_evidence_id, assistant_fields, verification_status, recorded_at and run_id. primary_source_id names a source.evidence row. statement_evidence_id names the statement of a person who corrected the record, and is null otherwise. An entry that a member reports without a document uses an evidence row of kind user_statement. assistant_fields names the fields whose text an assistant wrote itself, such as a short title or a translation. Empty means none. Null means not stated, and every inherited row has null.

| Column | Meaning |
| --- | --- |
| legacy_instance, legacy_id | With tenant_id and subject_id, the row identity. Every version of one record shares it. A record born in Aidar uses legacy_instance aidar and the key of its first version as legacy_id. |
| row_version | Whole number from 1. Orders the versions of one identity. Unique on tenant, subject, legacy_instance, legacy_id and row_version, so two writers cannot both append the same version. A blank inherited version is loaded as 1, and 1.0 as 1. Gaps are allowed. |
| verification_status | source_supported, uncertain_reading, conflict or entered_in_error, as inherited. The installed spelling is bound at transfer. |
| superseded_by | Set only on a version that records that a different record replaces this one, and names that record. It is not a pointer from one version to the next, and no version needs it to be current or not current. |

A health row is never updated. A correction appends the next row_version of the same identity. A record that is wrong and has no replacement receives a next version marked entered_in_error. A record replaced by a different record receives a next version that carries superseded_by. The earlier design let a correction update superseded_by on the previous version and defined current as superseded_by null. Both are removed.

The current row of an identity is defined in two steps, in this order:

1. Take the version with the highest row_version.
2. Show it only when it is not entered in error, carries no superseded_by, and its primary source is available, as well as the statement when it has one.

An identity whose latest version fails step 2 has no current row. An earlier version is never shown in its place. Filtering first and taking the highest of what remains is forbidden: it would show again a value that a later version corrected, withdrew or replaced. The inherited correction rule only works this way, because a version marked entered in error is how a wrong record is taken out of the current view. This differs on purpose from the knowledge model of section 10, where a fact falls back to its remaining support: a clinical value that was corrected is not valid again because the correction lost its source.

```sql
create view health.lab_results_current
with (security_invoker = true, security_barrier = true) as
select l.*
from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*
      from health.lab_results r
      order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l
where l.verification_status <> 'entered_in_error'
  and l.superseded_by is null
  and exists (select 1 from source.evidence e
              where e.tenant_id = l.tenant_id and e.evidence_id = l.primary_source_id
                and e.availability = 'available')
  and (l.statement_evidence_id is null
       or exists (select 1 from source.evidence s
                  where s.tenant_id = l.tenant_id and s.evidence_id = l.statement_evidence_id
                    and s.availability = 'available'));
```

Each versioned health table has one such view, named after the table with the suffix _current. Every read function, profile, trend, due list, report view and MCP tool reads the view. Only the history functions and the state views below read the base table. The history functions return every version with its state. The row policy of class H depends only on tenant and subject, which are part of the identity. A reader therefore sees every version of an identity or none, and the policy can never hide the latest version and expose an older one. A row with verification_status uncertain_reading or conflict stays current and is shown with that state (TA HLT-03, unresolved conflicts are preserved).

An identity without a current row is not the same as a field that was never recorded. Each versioned table has a second view with the suffix _state. It returns the control columns only and no clinical value:

```sql
create view health.lab_results_state
with (security_invoker = true, security_barrier = true) as
select l.tenant_id, l.subject_id, l.legacy_instance, l.legacy_id, l.row_version, l.recorded_at,
       case when l.verification_status = 'entered_in_error' then 'no_current_value'
            when l.superseded_by is not null then 'no_current_value'
            when not l.source_ok then 'no_current_value'
            when l.verification_status = 'uncertain_reading' then 'uncertain'
            when l.verification_status = 'conflict' then 'conflict'
            else 'valid' end as state,
       case when l.verification_status = 'entered_in_error' then 'entered_in_error'
            when l.superseded_by is not null then 'replaced'
            when not l.source_ok then 'source_unavailable' end as reason,
       l.superseded_by as replaced_by
from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*,
             exists (select 1 from source.evidence e
                     where e.tenant_id = r.tenant_id and e.evidence_id = r.primary_source_id
                       and e.availability = 'available')
             and (r.statement_evidence_id is null
                  or exists (select 1 from source.evidence s
                             where s.tenant_id = r.tenant_id and s.evidence_id = r.statement_evidence_id
                               and s.availability = 'available')) as source_ok
      from health.lab_results r
      order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l;
```

1. A screen says no current value for state no_current_value, with the reason. It never says not recorded and never shows the earlier version.
2. A replaced record is not listed when its replacement is current, because the replacement stands in its place.
3. The name of the test may stand beside the state on a result series or an examination row. The view does not return it. The read function takes it from the series key. For allergies, medicines, conditions and implants only the number of such records and the reason are shown, because the name itself is the withdrawn content.

A statement that nothing is known needs a record. health.absence_statement is a versioned health table with the control columns above and the columns field_key (allergies, reactions, medicines, conditions, implants, procedures, family_history), statement, reporter and stated_on. A section or field reads recorded_as_none only when it has a current statement, no current row of its own, no record in state no_current_value with the reason source_unavailable, whatever its date, and no other record without a current value that was recorded after stated_on. Losing the source of a record does not disprove it, so the field then says no current value and never none. A current row always wins, and the older statement stays in the history. No reader derives none from an empty table.

Writers:

1. Aidar. One function per table appends a version. It reads the latest version of the identity FOR UPDATE, compares the expected row_version and inserts the next one. A second writer fails on the unique constraint and receives conflict.
2. Migration. Load pass P3 inserts every inherited version with its own row_version, state and superseded_by. The reference in superseded_by is resolved to the replacing record in pass P4. A reference that cannot be resolved becomes a restricted exception, and the row stays out of the current view, because the inherited data says that it was replaced. Two inherited rows with the same identity and version are not both loaded: the second becomes a restricted exception. The loader never invents a pointer between versions.
3. Check. After P3 and at every release: no identity has two rows with one version, and the number of current rows per table equals the number computed from staging by the same two steps.

Report revisions and Apple Health revisions follow the same order: the highest revision_no first, then its status. They are described with their tables below.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence. Six identities were loaded. A latest version entered in error, a latest version replaced by another record and a latest version whose source was revoked each returned no current row. An inherited chain with a gap returned its latest version, and a pointer on an old version did not hide a later one. The filter-first rule returned three earlier values again, which is the defect the review found.

Published fixture. FX-HEALTH-CALC holds eleven records and expects eight current rows. RV-100 (latest version entered in error), RV-400 (replaced by another record) and RV-600 (latest version on a revoked source) have no current row. BRD OPH-13 and conflict CON-007 of the requirements track settle the reading that this section follows (DD-O7). A version written 1.0 is version 1.

The business columns of each table follow the reference headers of its Mapping row. The transfer utility treats those headers as a reference, not as an import allowlist.

### Examination chain (TA 13F, BRD EXAM-01 and EXAM-02, fixture FX-EXAM)

| Entity | Parent | Key and main columns |
| --- | --- | --- |
| health.encounters | subject | Visit, optional for an examination |
| health.examination | subject, optional encounter | examination_id, kind, performed date and precision, collected_at, facility organization, original exam reference, identity_state verified or ambiguous |
| health.diagnostic_reports | examination | Report identity: issuing organization, report or accession reference, current_revision_id |
| health.report_revision | diagnostic report | revision_no, status preliminary, final, corrected, amended, cancelled or entered_in_error, issued_at, item_revision_id, supersedes_revision_id, declared_row_count. Unique on report and revision_no. |
| health.panel | report revision | panel_id, original_heading, normalized_panel_code, display_order |
| health.lab_results | report revision, optional panel | seq, test label as printed, normalized_test_id, value_text, value_num, comparator, unit_original, reference low, high and text, flag as printed, interpretation_class, method, specimen, result_status, locator_id |
| health.observations | report revision or encounter | Non-laboratory observations with the same value columns |
| source.locator | evidence | Page and position of each row |

Rules held by constraints and functions:

1. Two examinations on one date are two rows. Nothing merges by date.
2. A result row belongs to exactly one report revision. A corrected revision is a new revision with its own rows, and the earlier rows stay. The displayed revision is the one with the highest revision_no. When that revision is cancelled or entered in error, the report has no current results and the earlier revisions appear as history only. current_revision_id is a pointer that the write function and the loader keep equal to the highest revision, and the release check compares them.
3. panel_id is null when the report gives no group, or when identity_state is ambiguous.
4. api.exam returns every row of the current revision with a count that must equal the number of rows returned across all pages, and reports declared_row_count beside it.
5. api.result_history selects by normalized_test_id, subject, specimen, method and comparison class, and returns value_text beside any converted value with the conversion rule.
6. A limit result such as "< 0.5" stores comparator and value_num separately. A missing value is null with result_status. A qualitative or text result has value_text only.

### What a person writes in Health

BRD MED-03, MED-04, DETAIL-05, CARE-04 to CARE-06. Every write below comes from a signed-in person with health.read and health.write for the subject (section 05). None of these routes is a write route for a caller without reading. Each function appends the next version by writer rule 1 of this section and compares the expected version.

| Action | Record | Rule |
| --- | --- | --- |
| Correct a record | Next version of the same identity | The new version keeps primary_source_id and names the statement of the person in statement_evidence_id, with the list of changed fields. |
| Say that a record is wrong | Next version, entered_in_error | As above. The record then has no current value. When it is about somebody else, the reason is other_person. |
| Home measurement | health.observations, measurement_context home, with device or method | Its primary source is the statement. It is never a laboratory result and never joins the series of one. |
| Allergy | health.allergies_intolerances, first version: substance, reaction, since, in the words of the person | verification_status says reported by a member. Severity and criticality stay not recorded unless the person states them. A current statement that no allergies are known no longer gives recorded_as_none. |
| Vaccine | health.immunizations, first version: vaccine as named, date with its precision, dose number and place when given | A report of the person. It is never shown as a certificate or as a record of the clinic. |
| Emergency contact | health.contacts, first version: name, relation, telephone, role emergency_contact | It is shown on the emergency card. It gives that person no access and sends nothing to them. |
| Symptom that is not marked as severe | health.observations, in the words of the person, with since | It raises no notice. A severe or worsening one goes through the urgent notice of section 09. |
| Medicine in use | health.medication_use, first version: medicine, amount, times a day, since, stated by | It changes no prescription and no dispensation. |
| Stop a medicine | health.medication_use, next version: stopped_on, decided_by, reason when given | stopped_on is not before since and not in the future. A stop is a fact, not an error, so the version stays current and stands in the stopped list. A new use after a stop is a new record. |
| Interaction check | health.interaction_check, first version: checked_on, checked_by (pharmacist, clinician or named_source) with name or edition, the medicines covered with strength and daily use, complete yes or no, outcome mentions, no_mention or failed, words of the source | It records what somebody else checked. An assistant is not a possible checker. It changes no medicine and raises no notice. |
| Tax choice | health.tax_claim_selections: invoice, choice use, do_not_use or not_chosen, and with use the tax year, and amount and basis when given | The choice of the person. use needs a tax year, and one invoice can have one use per tax year. do_not_use has no tax year, stands for the whole invoice and excludes every use of it. not_chosen takes a choice back. It excludes nothing and is shown only when the invoice has no other current choice. This is tested for a new record and for a new version while the invoice is locked. A record that does not fit beside a current one is INVALID with the reason already_chosen, and the person changes the first one. The currency is that of the invoice, and an amount above the invoice is INVALID, also as the sum over the tax years of its use records. Aidar judges nothing else. |
| Answer an intake question | ops.issues: answer, answered_by, answered_at, state answered, or closed_unfixed with a reason | The answer changes no clinical row. The next intake pass applies it. An answer that the file belongs to another person needs both rights for that person as well. Without them the file stays on hold and nothing says whether that person has records. |
| Condition of one's own | health.conditions, first version: the condition in the words of the person, since, body site when given, and whether the person says that it is over | Certainty is self_reported (VOC-34), also when the person says that a doctor said it. clinical_status stays not recorded, because only a source sets it. It is shown as reported and never as a diagnosis. |
| Procedure or stay | health.procedures, or health.encounters for a stay: what, date or from and to with precision, place | A report of the person. |
| Implant or device | health.medical_devices, first version: name, kind, implanted on, removed on, place | A report of the person. It stands on the emergency card with that mark. |
| Blood type or height | health.subject_attributes: attribute_type blood_type or height, value, unit, as_of | No other type is accepted, and never the number of a health card or another document. A blood type is shown with the words reported, not confirmed by a laboratory. When a laboratory gives another one, both stand with the state conflict. |
| Doctor, clinic or pharmacy | health.providers or health.organizations with health.contacts: name, role, specialty, telephone, main_doctor | One main doctor at a time. The save shows the present one and ends that mark in the same transaction. |
| Cover | health.coverage_plans: insurer, plan, from, to, currency, order | No policy, certificate or card number. Limits and benefits come only from a document of the insurer. |
| One dose taken | health.observations, type dose_taken: medicine, amount, taken_at | It starts no medicine in use and stops none, and it stands beside the medicines as a list of its own. Two doses on one day are two records. |
| Diet, exercise or sleep | health.observations, type diet, exercise or sleep: words, date, amount and unit when given | Never added to or compared with values of Apple Health. |
| Visit that took place | health.encounters: date with precision, with whom, place, why, and what was said, in the words of the person | A report of the person. A diagnosis or an order in these words stays part of them and becomes no condition, medicine or order. It ends no appointment, and the screen offers to open the one of that day. |
| Something else about one's own health | health.assessments: words, date, by the person | Only when no other line of this table fits. The sheet and the approval show the other types first and say that this entry is on no list of allergies, medicines or conditions, on no card and in no Visit Brief. The person can change the type before the approval. It stands in the timeline, marked as reported. |
| Tracked test | health.tracked_test, a versioned table: test label, normalized_test_id or null, state (tracked, ended) | The default set of OPH-10 is configuration and cannot be ended here. A test that the person adds stands after it. The person chooses it from the tests that Aidar knows, which are the default set and every normalized test with a result of this person. A label that Aidar does not know is kept, is shown with the words no result is linked to this name, and is never matched by itself. |
| Topics | health.topic, a versioned table: topic_key, title, state (active, merged, stopped), merged_into, reason | start writes the first version. A topic with a similar title, in any state, is shown first, because one subject has one topic (CARE-05). merge writes a next version of the merged topic. Statements stay with the topic that they were made under, and the page of the remaining topic lists both. A stopped topic stays readable. No refresh starts it again. A person can, with restart. |
| Page of a topic | health.topic_page, a versioned table with one version per edition: the records on the page as kind and ID, at most 20 pieces of text of an assistant with at most 500 characters each, and as_of | See A topic page, below. |
| Question sheet | health.question_sheet, a versioned table: sheet for a topic or a visit, language, items with text, origin (assistant or person) and kept | An item that a person wrote or edited is kept by every refresh. The assistant fills up to eight items in all (PAR-31) and never edits a kept one. It sends them with propose_entry, and the approval writes them. The sheet carries the label prepared by AI while it holds an item of the assistant. |
| Exclusion from the family record | health.family_exclusion | Section 09, Exclusions. |

A topic page. The records on the page are read at each opening from their current rows, with the rights of the caller, so the facts are never out of date and no text of a record is copied. Records of the page that changed after as_of are marked. Only the choice of records and the text of the assistant need an update.

1. A person asks an assistant to bring a topic up to date. The assistant reads the records with its own right to read, and sends the edition that it read, the records to add or take out, and its text. The approval writes the next edition. An older edition returns STALE_VERSION.
2. Each piece of text is labelled as the reading of an assistant, or as public medical knowledge with the name and address of the source (VOC-37). A piece of the first kind names the records that it rests on, otherwise it is INVALID. When one of them has no current value or lost its source, the piece is withheld with that reason, because it may repeat what was withdrawn.
3. The text is on no emergency card and in no Visit Brief, is no evidence, and changes no record. The page says that it is a tracking topic and no diagnosis.
4. A person can add and take out records and remove a piece of text on the screen, without an assistant.

A kept report. BRD CARE-01. Every view of views/summaries is computed from the present records at each opening and is not stored. A dated health report also says what changed since the one before, so its editions must stay. The same is true for a summary, a translation or a combined review that a person wants to keep. health.report_edition is append-only, one row per edition: kind (dated_report, summary, translation or combined_review), scope (everything, a topic, a domain, or one document revision for a translation), language, as_of, previous edition, the records as kind, ID and version, coverage, gaps, and the pieces of text of an assistant.

1. Aidar chooses the records itself, from the scope, the rights of the person and as_of. It computes coverage, gaps, and what changed since the previous edition of the same kind and scope: added, changed, and no longer current. An assistant sends none of these.
2. The person keeps an edition on the screen, without an assistant. An assistant can start it with propose_entry, kind health_request, type report, and can add text under rules 2 and 3 of A topic page. The approval writes the edition and names the records that changed after the text was written.
3. An edition is read from the versions that it names, so it shows what was known on its day. A record that was withdrawn, forgotten or lost its source since then is shown as withheld with the reason, and so is a piece of text that rests on it. The rights of today decide, not those of the day.
   - A record that was corrected, marked as wrong or replaced by another record since then keeps the value of its day and stands with that mark, the date of the change and the way to the present record. No edition shows such a value without the mark. The mark is computed at each opening from the latest version. A text that names the record carries the same mark.
   - A record that was marked as wrong with the reason other_person is withheld like one that lost its source, because it is about somebody else.
4. A translation names one document revision. It carries the label translation, keeps the original terms in brackets, and never becomes the value of a record.
5. An edition is no source and no evidence. A new important report does not write one. The page offers it.

A combined review is this kind of report. The medical review with its twelve sections (POST /health/{subject}/reviews) is another thing, and a person starts it in Aidar only.

The new kinds and the similar search. A condition, a procedure, a device, a doctor or clinic, a cover, a topic and a tracked test are compared by name with the current records of that kind, whatever their dates, as an allergy is. An attribute is compared by its type. A dose is compared by medicine and day, and diet, exercise and sleep by type and day. A visit is compared by its day with the visits of that person from any source, and something else by its words and day.

Losing a source. A correction usually changes one field, and the others still come from the document. The version therefore depends on both rows. When the document loses its authorization, the record has no current value, corrected or not. statement_evidence_id is a control column of every versioned table, null for a version without a statement, and the current view and the state view test it exactly like primary_source_id.

An operator after a person. When the latest version of an identity carries a statement of a person, or rests on one because the person entered it, submit_health_revision for that identity opens an issue, returns HELD and changes nothing. The person then decides. When they accept the new reading, it becomes the next version with its own source and without the statement. A corrected report of the laboratory is a new report revision with rows of its own, so it is never blocked by this rule.

A tax choice or an interaction check of an operator. submit_health_revision never writes health.tax_claim_selections or health.interaction_check. It opens an issue with the reading and its locator and returns HELD, and the person decides (BRD CARE-03, AMI-10). For a check the document must say who made it and when. Without that, or for a comparison that an assistant made itself, it is INVALID.

Propose to a calendar. One appointment, order or follow-up at a time, on request only (CARE-06). The function creates a life.proposal with the marker of the person, the text Appointment unless the person typed another one, the start and the end. It copies no place, clinic, doctor or test. The approval follows section 09. An operator sees the approved change only when its client holds health.read for the person. The answer says whether such a client exists, and the change waits otherwise.

### Health finance

BRD CARE-03, fixture FX-HEALTH-CALC. The view report.expense_summary is computed from current rows only. Every sum is per currency, and nothing is converted.

| Figure | Rule |
| --- | --- |
| Invoice | One health.expenses identity is one invoice, whatever number of documents mention it |
| Provider receipts | Payments of the invoice whose recipient is the provider, less refunds of the provider, from the patient and from the insurer apart. A payment of the insurer to the patient is no provider receipt. |
| Outstanding | Amount less discount, less provider receipts, less write-offs. A discount that is not recorded counts as zero and is named. |
| Outstanding is null | When the amount is missing, or when a payment of this invoice has another currency or a kind, payer or recipient that Aidar cannot place. A payment of an insurer that is known to go to the patient does not enter the calculation and never makes it null. A refund of the provider always enters it, also when it goes to the patient: it lowers the provider receipts, and in another currency or without an amount it makes the figure null. The reason is returned. A negative result is shown as it is. |
| Paid on a claim | Payments of an insurer to the provider or to the patient that name this claim, in its currency. A payment of an insurer that names the invoice and no claim is listed beside the claims and assigned to none. |
| Approved and not paid | Approved less paid on the claim. Null without an approved amount. |
| Paid on a claim is null, and so is approved and not paid | When a payment that names this claim has no amount, has another currency than the claim, or has a kind, payer or recipient that Aidar cannot place, a reversal for example. Also when an insurer paid something on the invoice without naming a claim, for each claim of the invoice that its own payments do not settle in full. The reason is returned, and the payment is listed as recorded. Nothing is then shown as still to be paid. |
| State of a claim | waiting_for_a_decision with neither an approved amount nor a decision date. approved_not_recorded with a decision date and no amount. nothing_approved for zero. Otherwise paid_not_certain when paid is null, not_paid for zero, part_paid below the approved amount and paid from it on. The words of the insurer stand beside it. |
| Years | The service year comes from the service date, the payment year from the date of each payment. An invoice paid in two years stands in both payment years, each with its own part. |
| Benefit used | The amount that the insurer states as used, with the date of that statement and its evidence. health.benefits keeps them in used_stated, used_currency, used_stated_on and used_evidence_id, in one record per plan, cover and period. When that evidence is no longer available, the used amount is null. Aidar never derives it from the claims that it knows. A statement for another period belongs to the record of that period. One that names no period or no date is kept as text and gives no used amount. A statement with an older date than the one on record never replaces it, whenever it is read. It is kept as evidence. |
| Benefit left | Limit less used, as of the date of the statement. Null unless the limit and the stated use are both amounts in the same currency. The reason is returned, and the full limit never takes the place of a missing figure. |
| Figures over several rows | A row with null is left out of the sum. The figure is then not verified and names the number of rows left out. |

A deductible is shown as recorded and enters no calculation. A claim decided after the date of the statement does not change the benefit left. The date stands beside the figure, so that its age is seen.

### Interaction check

The records profile of V1.0 makes no interaction assessment (TA AMIT-02), so Aidar never runs one. health.interaction_check, a versioned table, holds a check that a pharmacist, a clinician or a named source made. The state is computed when it is read:

1. not_checked: there is no completed check. A failed attempt alone leaves this state, and last_attempt names it.
2. checked: the latest completed check is complete, covers every medicine in use now, each with the same strength and daily use, the list of medicines is complete (section 05B of the API), and no medicine that the check does not cover was prescribed or dispensed on or after the date of the check, unless a stop is recorded. This holds also when its use is not recorded.
3. outdated: a completed and complete check exists and rule 2 does not hold for another reason. medicines_not_covered names the medicines started, changed, prescribed or dispensed since, each with the fact that puts it there.
4. incomplete: the latest completed check says itself that it was not complete. This comes before outdated.
5. A failed attempt is never a state. After a completed check it changes nothing in the state and stands beside it as last_attempt.

A medicine that was prescribed or dispensed before the check, is not covered by it and has no record of use or of a stop is named in use_not_recorded beside the state.

The latest completed check is the one with the newest checked_on, then the newest recorded_at. A mention is shown in every state. No reader derives that nothing was found from a missing, failed, incomplete or outdated check.

### Body region and text of an assistant

The region of an event is Body_Region, Body_Site or Site of its record, as the source wrote it. One versioned list maps those words to a region key. Words that the list does not know keep their text and have no key. Nothing is derived from the kind of examination or from a specialty. ai_text of a row is tested in this order: yes when assistant_fields of the current version names a field that is shown, not_known when it is null, otherwise no. A version that a person or a device writes first has an empty list. A correction by a person takes the corrected fields out of the list of the version before and keeps the others, and a null stays null.

### Which result stands for a day

BRD MED-06, NUM-02, fixture FX-EXAM. A chart shows one point per series and day. The service chooses it when it reads and stores nothing.

```sql
select x.*,
       case when not x.eligible then false
            else x.rnk = 1 and x.ties = 1 end as chosen
from (select r.*,
             dense_rank() over w as rnk,
             count(*) over (partition by r.series_key, r.local_day, r.eligible,
                                         r.status_class, r.collected_at, r.issued_at) as ties
      from rows_of_series r
      window w as (partition by r.series_key, r.local_day, r.eligible
                   order by r.status_class, r.collected_at desc nulls last,
                            r.issued_at desc nulls last)) x;
```

1. rows_of_series holds the current rows of one person, each from the current revision of its report. series_key is test, specimen, method and unit. local_day is the date of collection in the zone of the facility, or in the zone of the person when the facility has none.
2. status_class is 0 for final, corrected and amended and 1 for preliminary. issued_at is the time of the report revision.
3. A row is eligible when it has a value and is not marked conflict. The only row of a day is eligible as soon as it has a value, and stands for the day with its own mark, also when it is in conflict.
4. The reason is the first rule that separates the chosen row from the next one: only_result, final_before_preliminary, latest_collection or latest_report. When rows are equal in all three, or when several rows are all in conflict, none is chosen and the reason is no_choice or in_conflict.
5. Rows that are not chosen stay in the answer. No average exists. A choice that the person makes instead is kept in the open view only.

### What was read

A sentence such as nothing was marked urgent is true only when everything was read. The service decides it, not the screen and not an assistant.

1. The read state of a report revision is full when its intake item has complete page coverage and the number of stored rows equals declared_row_count, where the report declares one. It is partial when a page or a row is missing. It is not_known for a revision that arrived without page coverage, and for inherited rows unless the source ledger holds pages total and pages done and they are equal.
2. ops.run_log holds the number of files that a run could not open and the folders that it could not read. An inherited run without these figures has null.
3. The figures of a person at an instant count the files of the health folders bound to that person, and the files there whose person is not established yet. A file that was read later in full leaves the count.
4. no_urgent_mark is true only when every report of the manifest is full, no such file is partly read or unopened, every health folder class of the person was read completely in its last run, no urgent notice of the person is open, no notice for a report of the manifest was closed as contact_recorded, and no exception of kind marked_urgent_unplaced is unsettled in the workspace, whoever owns the source. The line names no person, so it may concern this one. Unsettled is defined below. In every other case it is null with the reasons, and the page says what was not read. The caller cannot see the line of another owner. The test is therefore access.urgent_mark_unsettled(), a SECURITY DEFINER function without arguments that returns yes or no for the tenant of the signed context (section 04). The reason is filing_not_complete, with no number, source, owner or time. A file whose person is not established gives the same reason. It is never false: an open or a handled notice is shown instead.
5. The review pins these figures in its manifest. A read of the review shows the pinned ones, and beside them the present ones when they differ. The sentence is shown only when the pinned and the present value of no_urgent_mark are both true.

Closing a line is not filing its item. A person who closes the line takes it from the list and from the counts. The source still marked something as urgent, so the statement of rule 4 does not come back by that alone.

| The line | Settled |
| --- | --- |
| Open | No |
| Closed by a transaction that files the item and raises or replaces an urgent notice for it | Yes. The notice speaks from then on. |
| The item was filed without raising a notice | No. An open line stays open, and a closed one keeps its reason. |
| Replaced, because a newer revision of the same item opened a line of its own, or was filed and raised or replaced an urgent notice. This also sets the reason of earlier unsettled lines of that item that a person closed. | Yes. The question passes to the newer line or to the notice. |
| A newer revision of the same item was filed without a mark | No. The line stays as it is. A missing mark never settles anything (section 09, Urgent notices, rule 7). |
| Closed by a person as handled_elsewhere, not_urgent, filed_by_hand or not_needed | No. The mark exists, and Aidar holds no record of it. |
| Closed by a person as no_mark_in_source or not_health | Yes. The person opened the original and says that the source carries no urgent mark, or that the item concerns nobody's health. |

closed_reason of ops.exception holds the reason. The owner of the source can change the reason of a closed line with the same route and the present version. That does not open the line again, and every reason stays in the audit. A filing that raises a notice for the item sets the reason filed. In every other case only a person settles the line, with no_mark_in_source or not_health. The sentence that remains possible while a line is unsettled is the one of the reason filing_not_complete.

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
| health.health_sample | subject_id, binding_id, metric, sample_key, revision_no, value, unit_original, start_at, end_at, origin, content_digest, batch_id. Unique on subject, binding, metric, sample_key and revision_no. |
| health.health_period | subject_id, binding_id, metric, origin, grain, zone, period_start, period_end, revision_no, value, unit_original, content_digest, batch_id. Unique on those identity columns and revision_no. |

Expected uploads are computed at read time: the local dates in the requested range crossed with the slot definitions valid on each date, converted with the binding zone, then compared with accepted batches. This handles daylight saving changes without stored instances and without a timer. Same content digest returns the earlier receipt. Changed content inserts the next revision. A batch whose base revision is older than the stored one is rejected. The current sample or period is the row with the highest revision_no of its identity. No pointer column decides it. Samples and period snapshots of one metric are never added together.

What a day shows (AHL-04). For one metric and day the answer lists every source with its own value. The value shown is the daily total that Apple Health itself computed (origin device_aggregate). Without one it is the only source there is. With several sources and no such total no value is chosen, and the row says so. Sources are never added.

Why a type has no value. A batch may carry type_states, one per enabled type: read_empty, not_available_on_device or not_permitted, as the Shortcut reported it. The latest one is kept on the batch. An empty read says unknown, never not permitted and never zero, because the phone does not always say why it returned nothing. A measured zero is a value.

End of a pairing. DELETE /health/devices/{id} revokes the binding in the transaction that raises the grant epoch, so a running upload ends as refused. The stored values stay until the person decides, and the question stays open on the screen. keep closes the question. delete writes one knowledge.suppression row with the scope of this binding. Every read of samples and periods tests it, so the values are gone from the screens at once. A job then deletes the rows in bounded parts, each with its tombstone (section 14). Values of another binding are not touched. A deletion cannot be undone. Recovery sets made before it still hold the values until they expire, and a restore applies the suppression before anything opens.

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

### Creating, joining and leaving a space

BRD FAM-01, ID-02, ID-04, ID-05. One family has one shared record. In Aidar it is a space in this database. Creating one makes no folder, and nothing here shares, invites or changes a permission at a provider. The folder of the present system can stand behind a space as the shared folder reference, and is then one of two ways in.

| Table | Columns that this part needs |
| --- | --- |
| family.shared_space | row_version, which rises with every change of this part, dropped_at, and ended_with (the closure request with which the space goes, or null). The holder is the owner of owner_tenant_id. A folder stands behind one space at most: unique on provider and folder reference where dropped_at is null. |
| family.visibility | way (created, link or folder), role_limit (the role that the holder set, or null), shown_as, checked_at for the way folder, ended_at, ended_as (left, ended_by_holder, folder_lost or workspace_closed). One row without an end per space and account. |
| family.join_link | link_id, space_id, made_by_account_id, role, verifier, created_at, expires_at, used_at, used_by_account_id, ended_at. Only the SHA-256 verifier is stored. Class C, pending authorization state of section 14, never exported. |

1. Looking first. The page Family lists the spaces of the caller, and the folders of a family record that a connection of the caller finds: in the own root, through a shortcut, or shared with the caller. It says what was looked at. Without a connection, or with one that may not search, it says that Aidar could not look, and the person can choose the folder in the picker of the provider. A folder counts only when the Worker has read it with the connection of the caller in this request. A folder that is typed as a name, an address or an ID counts for nothing.
2. Create. The label, shown_as, and a folder that the caller can change, or none. The spaces that the caller already belongs to are shown before. One that spaces_seen does not name returns STALE_VERSION with the list, so a second record of one family does not arise unseen. A folder that already stands behind a space is INVALID with folder_has_space, and the person joins that one. The creator is holder and editor. A person creates a space in the own workspace only.
3. Join with a link. The holder makes a link for the role editor, or viewer when they choose so. It holds a random value of 256 bits, works once, for 72 hours (architecture default, kept in ops.config), and at most five are open per space. Aidar shows it once and sends it to nobody. The holder passes it on. The value stands behind the # of the address, so that no server log holds it, and the page keeps it in its tab during the sign-in. The person opens it, signs in as always, sees the label, the role, who made it by their shown_as, and what the others will see, and presses Join. Opening uses nothing up. A link that is used, ended, expired or unknown gives one answer, NOT_FOUND. A link gives no account and is never a condition of one. Someone who already belongs to the space keeps their role, and the link stays unused.
4. Join with the folder. When the caller can open the folder behind a space, they join it without a question to anybody: as editor when they can change the folder, as viewer when they can only read it. This is the rule of the present system. The access is valid for 60 minutes after each successful check. A request of the page or of a tool that finds an older checked_at makes the Worker ask the provider first, with the connection of that member. When the provider says no, the access ends as folder_lost. When it cannot be asked, this member sees the space as folder_not_checked with nothing of its content, and the other members are not touched. access.resolve_credential leaves a row with an older checked_at out of the context. The role is the lower one of what the provider allowed at the last check and role_limit. The holder is never checked against a folder.
5. Who has access. Every member sees the list: shown_as, role, way and since when, and who is the holder. No mail address, account or workspace is shown. shown_as is typed by the person and can be changed. The page says before a person joins or adds something that every member can read it.
6. This is me. After creating or joining, the page asks which relative the person is, and it can be left for later. The person chooses a row or adds one, and names the subject of the own workspace, for whom they need both health rights. Rows with a similar name or the same birth date are shown first, and nobody is matched by them. The function fills empty fields of the row with what the person confirms, as its next version with a row of the change log. A field with another value stays and is shown. It writes the reference to the subject, and the member reference in ops.config. A row that stands for another subject is INVALID with member_taken. Only the workspace that made a reference takes it back. Until then the contributor of a new row is shown_as.
7. Changing. Only the holder makes and ends links, changes a role, ends the access of another member, and changes the label. The holder hands the space over to another editor, whose access counts at that moment. This member becomes the holder at once, with the way created and without a role_limit, and the open links end with it. Apart from a dropped space (rule 8), a closed workspace (rule 10) and a restore (rule 11), nothing ends or lowers the access of the holder, no folder and no action: end, role and leave return INVALID with hand_over_first. The row of the holder is always one of an editor with the way created, and every function of this part checks it before it commits. Every change names the expected version of the space and takes its lock, and so does Join. An access that the holder ended comes back only with a link made after that. For this account an older link is NOT_FOUND, and the way of rule 4 is INVALID with access_ended for that account.
8. Leaving. A member leaves at any time. The page first lists the rows that they contributed and offers to withdraw each. What is not withdrawn stays with the family, and the page says so. The holder hands over first. A holder who is alone can drop a space that holds no relative but their own row and no condition, for example one that was made twice. Any other space stays.
9. The end of an access, by any way, takes effect in the same transaction: the space leaves the context, every list, search and tool, also the grant of an AI client with aidar.family.read, and the grant epoch of their workspace rises. The row of the relative stays, also its reference to the subject, which only their own workspace can resolve. It serves again when they come back, and ends when that workspace is closed. Activity of that workspace says that the access ended, and when.
10. Closing a workspace. At the closure of the workspace of a holder the space passes to the editor who has belonged to it longest among those with the way created or link, in the form of a hand-over. An editor by the folder is not taken there, because a lost folder could not be seen. When there is no other editor, the space has no holder until the next check of such an editor succeeds, and this one becomes the holder then. When only viewers remain, they go on reading and nobody writes. When nobody remains, the space goes with the workspace, and so does a space whose holder closed earlier when its last member closes. The notice of the closure names each space that the person holds, so that they can hand it over themselves.
11. After a restore no link works. With a capture the narrower side wins as for the other rows. Without one every access is suspended (section 14). The holder then opens the space again on its page, every access by a folder needs a new check, and every other one a new link.
12. Migration loads the present record as one space with the Owner as holder. Nobody else gets access by it. The others join by rule 3 or 4.

No AI client, operator, job or device does any of this. An assistant that is asked names the page. The way of rule 4 is offered only after the read of a shared folder is proven on a real connection. Until then it is UNPROVEN, and the link serves everybody.

## 14 / report and remaining ops records

| Entity | Key and main columns | Notes |
| --- | --- | --- |
| report.brief | tenant_id, subject scope (the account), local_date, edition, cutoff (the time and the transaction, rule 1 of The Morning Brief), coverage at the cutoff, author client grant, state. Unique on tenant, scope and local_date. | One original per person and local date |
| report.brief_section | brief_id, section_code MB-01 to MB-12, ordinal, state (written, nothing or gap with its reason), immutable text, items with their marks, source manifest | Append-only. One row per part. |
| report.delivery | brief_id, stage requested, accepted, delivered, archived or verified, evidence reference, occurred_at | One Watch closure row at most |
| report.daily_log | tenant_id, subject_id, event_id, material revision, change_type, occurred_at, recorded_at, business_date, zone, actor, provenance, certainty (reported, stated or evidenced), supersedes, next_step. occurred_at is the time of the source, or empty. business_date is the local day on which Aidar learned of it and never changes. | Unique on tenant, subject, event, revision and change type |
| report.projection | tenant_id, kind, scope key, snapshot_id, generation, content, built_from change_seq, built_at | Home snapshot sets, statistics, widget counters |
| report.generation | tenant_id, generation_id, kind, generation (the number), state (building, live, retired or refused), built_from change_seq, grant_epoch, started_at, ended_at, validation_result, marker | The register of generations. One row for each part: one for nobody and one for each person whose records the builder may read and write. At most one live part per kind and marker. A projection never says itself whether it is shown. A part of an earlier grant epoch is not shown. Treatment rebuilt. The removal is in section 07. |
| report.event_index | tenant_id, event_index_id, generation, event_id, event_version, domain, kind, service_code, business_date, sources, marker | One row per verified event, for GET /series. No title and no text. Treatment rebuilt. |
| report.projection_history | projection kind, scope key, generation, built_at, counts, coverage complete, validation result | Refresh history. For Home a row is kept when a count or the coverage changed. The Daily Log shows these rows for its date. A caller gets only rows whose scope key equals the current scope of the caller, so counts that included health items are not returned after health access ends. A kind that is built in parts has one row for each part, with the scope key workspace and the marker of the part, and the row policies do the same. |
| report.* views | Named health, family and statistics views of the register | Views or rebuildable tables. Never a second copy of a fact. |
| ops.rules, ops.local_rules, ops.config | Live rules, member rules and settings with version rows | |
| ops.version_history, ops.permission_history | Inherited histories | Append-only |
| ops.run_log | run_id, subject_id, platform, request, files seen, done, duplicate, hold, partial, error, not_opened, folders_unreadable, views updated, summary, next step | Health run detail, class H |
| ops.source_ledger, ops.issues | Inherited health source ledger and issue ledger. Unique on tenant, subject, legacy_instance and source number. A ledger row for the statements of one day has statement_day, unique per tenant and subject, otherwise null. | Class H |
| ops.usage_bucket | bucket_start, route class, requests, database round trips, bytes out, cold starts | No tenant data. Rolled up daily. |
| ops.capability | capability key, audience owner or public, status, evidence class, checked_at, source reference | Mirrors the Capability and Cost Matrix |

### Inherited run fields

Register item DIS-014. No inherited run field is dropped.

| PAA run field | Target in ops.run |
| --- | --- |
| Date and time | started_at with zone, slot_local_date, and the original text as the label of the legacy ID |
| Scope | scope |
| Count of inbox items | counts.inbox_items |
| Count of files processed | counts.files_processed |
| Indexes updated | outputs.indexes_updated |
| Open items added or changed | counts.open_items_changed, with the items in outputs when the source names them |
| Outputs produced | outputs.produced |
| Exceptions | One ops.exception row each, linked by run_id. The count is in counts.exceptions. |
| Next review | next_review_on, or next_step when the text holds no date |

| OPH run header | Target |
| --- | --- |
| Run_ID | ops.run legacy ID, and ops.run_log under the same run_id |
| Started_At, Ended_At | ops.run started_at and ended_at |
| Platform, Request | ops.run_log platform and request |
| Rule_Version | ops.run rule_version |
| Files_Seen, Done, Duplicate, Hold, Partial, Error | ops.run_log, one column each. The run status is derived from them. |
| Views_Updated | ops.run_log views updated |
| Summary, Next_Step | ops.run_log. A summary can hold health content, so ops.run receives a neutral summary only. |

A value that does not parse into its target type stays as text in legacy_fields of ops.run, or in ops.run_log for an OPH row, and the load reports it. counts and outputs are JSON objects with the keys above. A missing count is absent, never zero.

### The Morning Brief

BRD BRIEF-01 to BRIEF-05. TA TIME-03, TIME-07. One edition per account and local date. An account reads only its own.

1. The moment of the brief. From 06:00 local get_context gives the author a cutoff. It holds the time and the lowest running transaction of its snapshot (pg_snapshot_xmin), as one value that the client cannot read or build, bound to the account, the client and the date. publish_brief takes it back. A value of another day, client or account is INVALID, and so is a call before 06:00 or for another date than today.
2. Since the brief. A change belongs to since_brief when its recorded_at is later than the time of the cutoff, or when its row_xid is at or above the transaction of the cutoff. The second half is needed because a transaction that began before the cutoff can end after it, and the author did not see it. A change can stand both in the brief and in this list. None may be missing from both.
3. All 12 sections are stored, each as written, nothing (looked at and empty) or gap with a reason. An edition with a gap is incomplete, stays visible as it is, and its run closes with gaps. There is no second edition for the date. nothing is the word of the author. Aidar stores beside it its own coverage at the cutoff, and a section that rests on an unverified source says so and never reads as an empty day.
4. Parts. A section has one general part, and one part of its own for each person whose health it speaks of, with the marker of that person. A part about health needs both health rights of the author for that person. A general part that names a marked record is INVALID. The row of report.brief never takes a marker. Who lacks the right sees no trace of the part. The 12 sections are always listed. One without a part that the reader may see has an empty list and no reason, and the page says only that nothing can be shown here, never that the day is empty.
5. Items. Each item names the records that it rests on and has one mark: observed, carried_forward, prior_edition or not_verified. An item without a record can only be not_verified. The running text of a part and the lead name their records as well.
6. Checked in the transaction that publishes. publish_brief reads every named record again. One that was withdrawn or marked, or that the client can no longer read, makes the call INVALID with its ID, and nothing is stored. The author gathers again, with a new cutoff and the same request key.
7. Afterwards the text never changes. An item is withheld when every record that it names is lost (revoked, forgotten or excluded). One with other evidence stays. With an item the running text of its part is withheld, and the lead when it names that record. The edition then says that it is shown in part, without a title, a number or a reason. A record that is marked later marks the whole part that names it (section 05, When a marker is set later).
8. Reading back. The author reads the stored edition with search_records and the filter brief, compares it word for word, and then closes the run.

### Product monitors and the limit check

BRD DOM-10 and PAR-38. A financial-product monitor is a row of ops.rules with type monitor. Aidar computes the change, the distance, the state and the flag in the transaction that stores the brief. The operator reports only what the source published.

| Record | Fields |
| --- | --- |
| ops.rules, monitor rule | Product name, the list of measured items and a list of limits. A measured item is the product itself or an instrument that the product is linked to, with a key, a name, a unit and a source address. Each limit has a key, the measured item it is judged on, the side (lower or upper), the limit value, the close band, and for each of these two values its unit, its dated source and the date the Owner verified it. A missing value is stored as missing and never as zero. A change is a new rule version. |
| report.monitor_result, observation | Rule ID and rule version, brief edition, and one entry per measured item: item key, observed_at, published_at, value (numeric, nullable), unit, value_verified, source address, missing_reason, previous result and change. The published reference figure and the published valuation, each with its own date and verified mark, where the product has them. |
| report.monitor_result, one entry per limit | Limit key, the measured item, the side, the limit and the band as used, distance, state (clear, close, reached, unknown, close check not set) and flag (close, reached or none) |

The rows apply in this order. The first row that matches decides.

| Condition | Distance | State | Flag |
| --- | --- | --- | --- |
| The value is missing or unverified | none | unknown | none |
| The limit is missing or unverified, or its unit differs from the unit of the value | none | unknown | none |
| The distance is zero or below | computed | reached | reached |
| The band is missing or unverified, or its unit differs | computed | close check not set | none |
| The distance is at most the band | computed | close | close |
| Any other case | computed | clear | none |

1. The distance to a lower limit is the value minus the limit. The distance to an upper limit is the limit minus the value, so that a positive distance always means that the limit is not reached. The value is the one of the measured item that the limit names. A missing value of one item changes nothing for the limits of another. Every limit is shown with its own state, and no state is derived for the product as a whole.
2. The arithmetic uses numeric values without rounding.
3. A value counts as verified only when the operator reports it as read from the product's published source, with the source address and the unit of the rule. A social-media signal or a figure from another site is stored as unverified.
4. The change is the value minus the latest earlier verified value of the same monitor, measured item and unit that an earlier brief showed. It is absent when either value is missing or unverified.
5. When the source gives no value, the row keeps the time of the check and the reason. The last verified value may stand beside it with its own date. It never takes the place of today's value.
6. Every active monitor has a row in each edition. When the author reports nothing for one, Aidar adds a row with missing_reason not_checked and state unknown.
7. A product without a limit has an empty limit list and no state. That differs from a limit that is known to exist and has no value, which is unknown.
8. The stored result does not change when the rule changes later. The next edition uses the new version.
9. A flag stays in every edition while its condition holds. It is information. It creates no obligation, proposal, reminder or effect and does not change a Home count.

### Saving a rule

BRD RULE-05, RULE-06, DOM-10. A person with the owner role of the workspace saves limits and bands and decides on proposed rules. For a rule about one person's health that is a person with health.read and health.write for them, and not the owner as such. No client and no job can.

A new rule. A signed-in member with life.write creates one with POST /rules, or approves a proposal of kind rule (section 09, An entry that starts in an AI client). Both write version 1 in status proposed, with the words of the rule, its scope, the account and the date. The owner then activates it by rule 5 below. An owner who creates or approves a rule may activate it in the same step, by a choice of its own on the screen, which shows the whole text of the rule. A rule about one person's health is a row of ops.local_rules for that person. It is created and activated by a person with health.read and health.write for them, and by nobody else.

What a rule can do. It tells an assistant how the person wants the work done. It never gives a right, a scope, a write, a connector or a schedule, never approves anything, and never weakens a check of Aidar. Active rules are given to a client by get_context (API 07). A rule that Aidar itself would have to carry out by a function that does not exist keeps implemented false and stays proposed, also after the owner accepted it.

1. The save names the rule and the version that the screen showed. The function locks the ops.rules row, compares, and writes the next version. The version before goes to ops.version_history unchanged. Another version returns STALE_VERSION.
2. A limit has the measured item, the side, the value, the unit, the source and the date on which the person checked that source, which is not in the future. The date is the verified mark. Without source or date the limit is stored as unverified, and its state is unknown.
3. The unit must equal the unit of the measured item, otherwise the save returns INVALID. A band is positive or absent. Zero is INVALID, because it would switch the close check off without saying so. The band has a source and a date of its own.
4. publish_brief reads the active version with a share lock and stores its number in report.monitor_result. The new version therefore applies from the next edition, and an edition never mixes two versions. No stored result changes.
5. A decision on a rule is activate, reject, pause or retire, against the expected version. reject is for a proposed rule only. retire writes the next version in status paused with retired_on. A retired rule is in no edition and no get_context, stays in the history, and cannot be activated. The person makes a new one. A function that the capability register holds as blocked, such as the financial handoff, returns CAPABILITY_BLOCKED and stays paused.
   Every activation keeps activated_by and activated_at in the version. The page of the rules and get_context show the name of the account that activated a rule when it is another one than that of the reader, so nobody follows a rule without knowing who set it. The person whose health a rule concerns can pause and retire it, whoever activated it.
   Monitors do not count as general rules. At most 50 of them are active as well.
   At most 50 general rules and 50 rules about one person's health are active. Activating one more is INVALID with too_many_rules, and the person retires one or joins two. No active rule is therefore left out of get_context for its number. When a transfer brings more, all are loaded, the oldest 50 by activated_at are given to the clients, and the page of the rules marks each other one as not given to any assistant.
6. The words and the scope of a rule are changed like a limit, as the next version. The screen shows the present and the new words in full before the save. The status stays as it was, so a changed active rule applies from then on. Who changes an active rule is named in activated_by, because the changed words apply by that act. activated_at stays the day since which the rule is active, so a change does not move the rule in the order of rule 5. The page therefore does not join the name and that day into one sentence. The day of the change stands in the revisions.

A change that starts in an AI client. The kind rule carries the action new, change, pause, resume or retire, and for every action except new the rule ID and the version that get_context gave. The approval runs the function of the route, so only the owner can approve, and for a health rule a person with both rights. A call for an account that could not approve it is DENIED and stores nothing, except for new. An assistant can send a value, a unit and a source address for a limit or a band. It cannot send checked_on. The person gives that date at the approval, after looking at the source. Without it the limit is saved as unverified and its state is unknown, and the screen says so before the save. resume is activate for a paused rule that is not retired.

The terms of a monitor are four separate rows: limit, close band, published reference figure and published valuation. Each has value, unit, source, date checked and verified. The first two come from the rule version, the last two from the latest result. A series over the editions reads report.monitor_result only, with the limit and band stored there, so the line of a limit moves on the edition in which it changed.

### Source numbers

Register item DIS-018. A health source number is allocated inside the database transaction that registers the source, never by a client.

1. ops.config holds one counter row per tenant, subject and instance with the next number and the label form. The intake function locks that row, takes the number, writes the ops.source_ledger row and raises the counter in one transaction.
2. Two assistants working at once are served one after the other by the row lock. A transaction that rolls back uses no number, which a PostgreSQL sequence would not guarantee.
3. The unique constraint on ops.source_ledger is the second barrier. A number that already exists fails the write and changes nothing.
4. A replay with the same request key returns the number of the first call.
5. The transfer sets the counter to the inherited next number after comparing it with the highest number loaded (register item GAP-012). If the counter is not above the highest number, the load stops.

### Recovery records

The recovery export of TA REC-04 depends on four records and three functions. They were rewritten after round 1 of the independent review of 30 December 2026, which found that the export role could read no row, that updates and deletes were not captured, and that nothing compared an export with its source. Round 2 added the restriction capture.

| Record | Key and main columns | Notes |
| --- | --- | --- |
| ops.export_object | table_name, treatment exported, rebuilt or excluded, key_columns, excluded_columns, journaled, restricting_columns, marker_path, erase, reason | The export register. erase says whether a closure deletes the rows of the tenant (closure) or why they stay (section 06, What a closure does). One row for every table of every Aidar schema. marker_path says how a row takes a health marker that is set later, in one of the forms of section 05. restricting_columns names the columns that can narrow who may read a row or what may be processed. Class C. |
| ops.tombstone | tombstone_id, table_name, row_key (key columns only, as JSON), deleted_at, row_xid | One row per deleted row of an exported table. Identifiers only. Append-only, class C. |
| ops.revocation_journal | entry_id (UUID), tenant_id, object_kind, object_id, new_state, effective_at, recorded_at, row_xid | One row per revocation. Identifiers and the new state only, never the restricting values. The values are read from the tables themselves (Restriction capture, below). Append-only, class C. Exported whole in every set. |
| row_xid on every exported table | xid8, set by trigger | The change stamp of section 03 |

Treatment in the register:

| Treatment | Tables | In an export set |
| --- | --- | --- |
| exported | Facts, versions, vehicle notices, urgent notices with their history, monitor results, period summaries, evidence references, decisions, accounts, workspaces, memberships, grants and their state, connectors, bindings and scope rules, family rows, receipts, audit, Daily Log, frozen briefs, rules and settings, suppressions, proposal revisions, items, decisions and checks, claim decisions, odometer readings, tracked tests, topics and their pages, kept reports and analyses, pins, question sheets, family exclusions, closure requests, the tombstones and the journal | Whole row images, without the columns named in excluded_columns |
| rebuilt | Projections, the notes register, search documents, vectors, Wiki evidence pointers, usage buckets | Never. Rebuilt into a new generation after a restore (TA RET-08). |
| excluded | Credential verifiers and tokens (access.session, access.client_token, access.service_credential, the verifier columns of device bindings and widget grants), the signing key, pending authorization state, job leases, export requests of a person, schemas mig and rst | Never. A restore issues every credential again. |

```sql
create function ops.stamp_row() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin new.row_xid := pg_current_xact_id(); return new; end $$;

create function ops.bury_row() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  insert into ops.tombstone (table_name, row_key)
  select tg_table_schema || '.' || tg_table_name, jsonb_object_agg(k, to_jsonb(old) -> k)
  from unnest(tg_argv) k;
  return old;
end $$;

create function ops.journal_revocation() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  insert into ops.revocation_journal (tenant_id, object_kind, object_id, new_state)
  values ((to_jsonb(new) ->> 'tenant_id')::uuid, tg_argv[0],
          (to_jsonb(new) ->> tg_argv[1])::uuid, tg_argv[2]);
  return new;
end $$;

-- on every exported table
create trigger stamp before insert or update on access.grant
  for each row execute function ops.stamp_row();
create trigger bury after delete on access.grant
  for each row execute function ops.bury_row('tenant_id', 'grant_id');
-- on every table with a revocable state
create trigger journal after update on access.grant
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('grant', 'grant_id', 'revoked');

create function ops.export_census(p_from xid8)
returns table (table_name text, row_count bigint, changed_count bigint)
language plpgsql stable security definer set search_path = pg_catalog, ops, pg_temp as $$
declare o record;
begin
  for o in select eo.table_name from ops.export_object eo
           where eo.treatment = 'exported' order by eo.table_name::text loop
    return query execute format(
      'select %L::text, count(*), count(*) filter (where row_xid >= $1) from %s',
      o.table_name, o.table_name) using p_from;
  end loop;
end $$;
```

The two trigger functions that write are SECURITY DEFINER and owned by aidar_ctx, so no runtime role holds INSERT on the tombstones or on the journal. ops.export_census is owned by aidar_census (section 04). table_name in the register has the type regclass, so the census can name only an existing table.

Change capture. The stamp trigger runs before every insert and every update, so a caller cannot supply or keep a stamp. An in-place change, such as superseded_at on a knowledge version, a state, a revoked_at or an availability, therefore marks its row as changed. A delete leaves a tombstone, which is itself a stamped, exported row.

Reading an increment. The export runs in one REPEATABLE READ, READ ONLY transaction as aidar_export under an export context (section 05). It reads X = pg_snapshot_xmin(pg_current_snapshot()) first. A full set copies every row of every exported table. An incremental set copies the rows with row_xid at or above the X of the last complete set of the same chain. Every transaction below X had ended before the snapshot was taken, so nothing below X can appear later. A transaction at or above X that the snapshot does not see is copied by the next run, because that run starts from this X. Rows changed between X and the snapshot may be copied twice, which is harmless: a set holds whole row images, and the later set wins. The chain state, which is the X and the digest of the last complete set, is kept with the sets at the destination and not in the database, so aidar_export never writes. A missing or inconsistent chain state makes the next run a full set. After any restore the next run is a full set and starts a new chain, because transaction numbers of the restored database do not continue the old ones.

Completeness. In the same transaction the runner calls ops.export_census with the same lower bound. For every exported table the number of rows it copied must equal row_count in a full set and changed_count in an incremental set. The journal is the one exception: every set holds it whole, so its count is compared with row_count in both kinds of set. Any difference fails the run: the set is not marked complete, the chain state does not advance and the runner reports the failure. The census counts as another role under another policy, so a missing export policy shows as a difference and not as an empty, valid set.

Restricting state. A journal trigger sits on every table whose rows can lose authority. The same tables are read whole at a restore, because an identifier and a state word cannot rebuild a forget request, an exclusion or a reduced scope:

| Table | Journaled change | What counts as narrower at a restore |
| --- | --- | --- |
| access.session, access.client_grant, access.client_token, access.device_binding, access.widget_grant | revoked_at set | Nothing to compare. Every credential is revoked after any restore. |
| access.grant | State leaves active, the validity period shrinks, a record type is removed | A state other than active. The later start and the earlier end. Only the record types that both rows hold. |
| access.membership, access.connector | State leaves active, role lowered, a scope is removed | A state other than active. The lower role. Only the scopes that both rows hold. |
| access.account, access.tenant | Closure | Closed |
| family.visibility | End set or moved earlier, role lowered, and the holder of family.shared_space changed or the space was dropped | The earlier end, the lower role. The holder of the capture, as editor with the way created. Dropped. |
| family.family_members, family.family_relationships, family.family_medical_history | A record is marked revoked or withdrawn | The mark. When it came as a new version of the record, that version is added whole. |
| source.connection, source.drive_binding, source.folder_binding, source.meeting_binding | State leaves active, knowledge use switched off, write_allowed of a connection taken away | A state other than active. Knowledge use off. write_allowed false. |
| source.scope_rule | An exclusion is added, an inclusion is removed | The exclusion row is added whole. An inclusion that the faulty database no longer holds is ended. |
| source.evidence | availability leaves available | revoked, suppressed or unverified |
| knowledge.suppression | A suppression or a forget request is added | The row is added whole, with its scope, key and epoch |
| ops.config, for a setting that switches processing, display or an operator off | Switched off | Off |
| Every class T root table | Not journaled. The change has its own audit event. | health_subject_id where the restored row has none. Where both rows name a person, the captured one. health_also holds the other persons of both rows, never the one in health_subject_id. health_taken becomes true, and key_row the ID of the row, when the capture brings a person in. |

Restriction capture. After the freeze, and before anything is restored, the runner reads the faulty database once more as aidar_export, in one REPEATABLE READ transaction under an export context. It copies the journal, every row of every other exported table of this list without the columns named in excluded_columns, and the key, health_subject_id and health_also of every marked row of every exported class T root table. The capture is checked like an export: for each of these tables the number of rows the runner counts must equal row_count of the census in the same snapshot. The capture goes to the trusted machine only and is deleted when the restore is closed.

Applying it. The restore kit loads the capture into its own schema and compares state with state, key by key. No sequence number is involved, so a number that a restored database issues again cannot hide an entry. The rules are:

1. The narrower value wins, column by column, as the table says. A wider value in the capture is never applied: a grant, a role, a scope or an inclusion that was added after the restore point is absent afterwards, and its grantor adds it again.
2. A captured suppression or exclusion that is in force, or a withdrawn version of a family record, is inserted when the restored copy lacks it. A restriction that the restored copy still holds, and that was lifted after the restore point, stays until a person lifts it again.
3. A restored grant, membership, visibility row, connector, binding or inclusion that is missing from the capture is withdrawn. A missing source.evidence row changes nothing: a forgotten item leaves a suppression, and any other loss of evidence can be the fault that is being repaired.
4. The journal is the cross-check for tables that the fault itself damaged. It concerns the captured entries that the restored copy does not hold, by entry_id. When the object of such an entry shows no restriction in the capture, the entry still counts: a grant, membership or visibility row is withdrawn, an account or workspace is closed, and a binding, a connector or an evidence row becomes unverified and waits for the provider check.
5. After rule 2, the forget procedure runs again for every inserted forget request, so that its payloads leave the restored copy and not only the reads.
6. The kit then compares every captured row, and every entry of rule 4, with the restored copy again. Anything still wider stops the restore. A table of the list that could not be read, or whose count differs from the census, is treated as in the case without a capture.
7. The entries of rule 4 are added to the journal of the restored copy last. Applying the capture twice before that gives the same result as applying it once.

When the fault wrote wrong restrictions, for example a faulty release that revoked every grant, the restore record lists them by receipt and the Owner decides which are left out. Without that decision all of them are applied.

Suspension. When a restore has no capture to apply, the kit sets every delegated grant, every membership of another person, every family visibility row and every drive, folder and meeting binding to the state suspended (Migration, Recovery and Test Approach, section 06, step 9). access.ctx() treats a suspended grant, membership or visibility row as absent, so it grants nothing until its grantor creates it again. Nothing is read through a suspended binding until its user has confirmed the folder list and the exclusions.

Release check. For every table of an Aidar schema: exactly one register row, and for a class T table its marker_path (section 05). For every exported table: the row_xid column, the stamp trigger, the bury trigger with the key columns of the register, and the policies export_read and census_read. For every table marked journaled: the journal trigger, a list of restricting columns and a comparison rule in the restore kit. A table with a column of a name used for restriction (state, status, availability, role, scopes, record_types, valid_from, valid_to, revoked_at, health_subject_id, health_also) and without restricting_columns needs a written reason in the register. A new table without a register row fails the release, so a table cannot be left out of the export or of the capture by omission.

Author's self-check on 30 December 2026, local PostgreSQL 16, not acceptance evidence: the export role read no row without the export policy and every tenant's rows with it. The census returned the same counts. An in-place update, a delete and a row committed by a slow transaction after an export snapshot were all present in the following increment. An unchanged database produced an empty increment. The application role could not write the tombstones or the journal, could not keep a stamp of its own, and could not run the census. For review round 2, a restore was rehearsed between two scratch databases. After the restore point one grant lost two record types, one got an earlier end, one was revoked, one was revoked and then reset by the simulated fault, one was widened and one was added; a connector lost a scope, an editor became a viewer, an exclusion and a forget request were added, one evidence row was suppressed and one life row received a health marker. After the capture was applied all restrictions held, neither the widening nor the new grant came back, and a second application changed nothing.

## 15 / Indexes and storage budget

Index rules: every foreign key has an index that starts with tenant_id. The two-clock table has, besides the exclusion index, the unique index of assertions on tenant, edge, value key and recorded_at, which is the index the resolver reads. No resolver query filters on superseded_at. The current row of a versioned health table is found through the unique index on tenant, subject, legacy_instance, legacy_id and row_version, read from the highest version down. No index or query defines current by a filter on superseded_by or on a status alone. row_xid has no index at pilot scale: the daily increment scans each exported table once, and step CP-13 measures that scan. If it is too slow, a btree index on row_xid is added to the largest tables. A BRIN index is not available for this type. Search uses GIN on tsvector and a trigram GIN index on the descriptor. No vector index at pilot scale. An index is added only after a plan on representative data shows the need (TA 14D step 6).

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

These estimates sit inside the budget lines of TA EDGE-08, which reserve 200 MB of headroom. Controls: warn at 60% and stop optional projections at 80% of the plan limit. Sample-level Apple Health upload stays off by default. Audit and receipt rows stay in the database until the Owner has set a period for them (section 07, What the daily run removes). The recovery sets are deleted after eight weeks and are no archive for them. Vectors are disposable and are the first item dropped.

## 16 / Migration order and rebuild rules

| Order | Migration set | Content |
| --- | --- | --- |
| 1 | Bootstrap, run once by the project default owner, fail-closed (section 04, rules 7 and 8) | Schema ext and the extensions in it: pgcrypto, btree_gist, pg_trgm, vector. Roles of section 04, without aidar_loader and aidar_restore, which exist only during a migration or a restore. REVOKE TEMPORARY on the database and REVOKE CREATE on schema public, both from PUBLIC. The right for aidar_ddl to create schemas in the database. The Aidar schemas are then created by aidar_migrator after SET ROLE aidar_ddl. |
| 2 | access and ops control | Credentials, signing key, context functions, receipts, audit, jobs, tenant clock, export register, tombstones, revocation journal, stamp and journal trigger functions, census |
| 3 | source, life | Evidence, intake, filing, events, obligations, proposals |
| 2a | First migration of step DD-04 | The role aidar_eraser with its rights and policies, made before by a change set that the project default owner runs, the column erase of the register for every table that exists, access.erase_workspace and ops.expire_rows. A later migration that adds a table with tenant_id adds its erase entry and the two policies. |
| 3a | First migration of step PA-02 | The role aidar_marker with its rights and policies, the four functions of section 05 (When a marker is set later), the columns health_also, health_taken, person_wrote, key_row and marked_seq, life.proposal_revision.names, life.obligation.case_id and beside_event_id, life.event.for_item_id, and marker_path for every table that exists. The business keys end with the marker and key_row as section 05 says, and the index of open items is on tenant and event_id alone, over the states open, waiting and pending_approval. ops.marker_key is made earlier, with the first table of step DD-01 that needs it. The role is made by a change set of its own, which the project default owner runs once before it (section 04, rule 7). The same change set makes aidar_closer, and this migration moves the three functions that end a source to it and takes their rights from aidar_ctx. A later migration of the same step adds the switches of section 09 (An entry that starts in an AI client, rule 11) with their policy and drops the CHECK on entry.becomes_record, and adds for_date of life.reminder and occurrence_on of life.external_target with its second unique key. Rows that exist get health_taken false when they name no marked record, else true, and person_wrote from their versions. |
| 3b | Migrations of steps XO-03 and XO-05 | XO-03: near_until, full_verified_through and full_until of source.coverage, series_ref and entry_ref of life.external_target. XO-05: list_ref, list_name and write_allowed of source.connection, the folder class tasks, occurrence_time of life.external_target and of the revision with both unique keys made anew, made_under of life.proposal_revision. A revision that exists has made_under empty, and an external change with an empty value cannot be approved before it has a next revision. |
| 4 | knowledge | Nodes, two-clock tables, resolver, decisions |
| 5 | health, family | Version chain, examination chain, Apple Health, family space |
| 6 | report and projections | Brief, Daily Log, projections, search documents |

Schema mig holds the one-time load functions and the batch and page checkpoints of the transfer utility. Only these functions can write an original recording time and origin migration. The schema is created for a rehearsal or the cutover and dropped afterwards (Migration, Recovery and Test Approach, section 04).

Schema rst is the restore kit. It is a migration set of its own that is applied only during an authorized restore, after the application role has lost its login. It creates the role aidar_restore, a write policy for that role on every exported table, and the functions that load a folded export set page by page, apply the restriction capture, revoke every credential and compare the loaded counts with the manifest. The kit, its policies and the role are dropped before the application role may log in again, and the release check of section 04 fails while any of them exists.

Every migration that creates a table also adds its register row, its change stamp and its policies in the same file (section 14).

Migrations are forward-only SQL files with a recorded checksum. A change to a policy or to a section 05 function ships with its denial test. Projections, search documents, vectors and Wiki evidence pointers are rebuilt from facts, references and decisions into a new generation, validated against counts and denied fixtures, then switched in one transaction (TA RET-08). A rebuild never replays a business write, runs a medical review or raises an alert.

## 17 / Verification

All rows are NOT_RUN. Simulation, real provider, unattended and physical-device evidence stay separate.

| Check | Fixture | Step |
| --- | --- | --- |
| Access list in the database: null, empty, another account, the right one, two identities of one account, each kind of credential, a job of an unlisted owner among jobs of listed ones, a refused exchange that leaves the code unused, and last_used_at unchanged after a refusal | FX-TENANTS | F-05 |
| Reading on request: the position after a complete, a partial and an overlapping range, a source connected seven days ago and never verified, in mode slot and in mode event, with more than 50 messages, a message that a slot already brought (one event, one evidence row, two receipts), a replaced request whose late run writes, and a request of another member of the same workspace | FX-MAIL, FX-TENANTS, generated | XO-08 |
| Forged aidar.ctx, missing begin_request, reused pooled connection, context copied across transactions: zero rows each | FX-TENANTS | F-03 |
| No design role and no owner of an Aidar object can bypass row security (section 04, rule 8). aidar_app owns nothing. Every tenant table is forced. | none | F-03 |
| Shadowing denial: aidar_app cannot create a temporary or a permanent object. With TEMPORARY granted back for the test only, a shadowing type, function or operator in the temporary schema is never used inside a context function and the signing key is not disclosed. Every function of every Aidar schema has a search path that ends in pg_temp. | none | F-03 |
| The export credential presented by aidar_app resolves to nothing. aidar_export without an export context reads no row. api.widget_counts and any other function of aidar_census gets no row through census_read in a user, client, device, job or widget context, and with no context. aidar_app cannot run the census, write a tombstone or a journal row, or keep its own change stamp. | FX-TENANTS | F-03 |
| Health content outside the health tables: a principal with a life scope and no health scope for the subject sees no health-marked obligation, event, version, filing, evidence, brief section or Daily Log row, through SQL, API, MCP, search and Home counts. With the health scope the same rows appear. | FX-HOME-0412 with its variant life_scope_without_health_scope, FX-TENANTS | W-02 to W-04, OP-02 |
| Write without read: a client and a relative with health.write and without health.read append a version, replay it and raise an urgent notice, and get receipts without a stored value, also through get_receipt. A receipt of another principal, and an own one after the right to write was withdrawn, gives NOT_FOUND. The same caller gets no health-marked row and no health row from get_event, search, history, evidence, Home and the exports of the interface, and STALE_VERSION without current values. A read function called under a write route, and a write function under a read route, end with DENIED. Resolving a notice gives NOT_FOUND. | FX-TENANTS, generated | F-03, W-03, OP-02 |
| Bootstrap against a database where a design role name already exists with other attributes, and against a database whose platform owner is named after it: the bootstrap aborts in the first case and creates nothing, and in both cases no Aidar object is owned by the platform owner | none | F-03, repeated on Neon in CP-02 |
| U-A1 and U-B1 see no row, count, suggestion or name of each other through SQL, API, MCP and jobs | FX-TENANTS | W-02 to W-04 |
| Replay returns the stored receipt. Same key with different content returns conflict. Two concurrent first submissions create one event. | FX-RENEWAL | W-02 |
| Attention union 5 from 7 memberships, and the drill-down returns the counted set | FX-HOME-0412 | W-02 |
| Widget attention total equals the Home total of the grantor with the Health option on and off, also for a grantor without health access and with a second tenant that holds health and other items. The runtime role reads no row in a widget context. | FX-WIDGET, FX-HOME-0412, FX-TENANTS | UX-05 |
| Widget coverage: a mail source that is unverified, disconnected or without a coverage row gives partial and mail null. No source at all gives partial. One failed folder class makes its source unverified although another class is current. A failed event makes it unverified until that same message is read. A drive with a completed Inbox reconciliation reaches the complete payload. A health source changes nothing for a grantor without health access. | FX-HOME-0412 both payloads, generated | UX-05 |
| Failed, uncertain, prepared and unapproved changes are counted as in the seven scenes, each object once | FX-DAY-0212 | PA-02 |
| Source numbers: two concurrent intakes get two consecutive numbers, a rolled back intake uses none, a replay returns the first number, and the inherited sequence continues | FX-OPH-INTAKE, generated | XO-07, MG-03 |
| Limit check: each of the eleven published cases, and each of the five cases of a product linked to two instruments, gives the expected distance, state and flag. Also a limit in another unit, a product without a limit, a monitor that the author left out, and a rule change after the edition. | FX-PAA-PARITY product_monitor_cases PM-V1 to PM-V11, linked_product_cases PM-W1 to PM-W5, generated for the others | PA-03 |
| Urgent notice: raised once per mark, also when the finding is held, and never by an ordinary flag. First in the order, once in due today and once in the union, for Home and the widget alike. A caller without health access gets no notice, no count and no sign of one. An operator cannot close it, neither by a call nor by leaving the mark out: a correction, a partial reading and a complete new revision without the mark each leave it open. A replay and a second submission of the same mark give one notice. A client without health.write raises none, its submission is HELD, and one line without content appears for the owner of the source. A health notice without its marker cannot be stored. | FX-AMI event AM-9, FX-TENANTS, generated | PA-02, OP-02 |
| State views: entered in error, replaced and source unavailable each give no current value with its reason, a record never written gives nothing, and none is returned only for a current statement. A record whose source was withdrawn blocks none in every case, whether it is older or newer than the statement. | FX-HEALTH-CALC, generated | OP-01 |
| A refused write leaves one exception per request key and changes no fact. The standing obligation shows the count and the oldest date of the open effects. | generated | W-03, XO-05 |
| Ten history queries, exclusion constraint rejects an overlapping confirmed version, both published revocation variants, and stored rows equal the replay | FX-NORTHWIND | W-06 |
| Chain of two corrections with the first correction's only source revoked: one row per query, no Monday answer. Then each other source revoked in turn. | FX-NORTHWIND variant chained_correction_first_source_revoked | W-06 |
| Correcting one value of a multi-valued fact: the old value is gone from the corrected instant on, the other values stay, and the old value returns when the only source of the correction is revoked | FX-NORTHWIND variant multi_valued_value_replaced, when published | W-06 |
| Random facts with revoked sources: never more than one row for a single-valued fact and never one value twice for a multi-valued fact, and the answer equals the latest usable assertion per value key that covers the instant | generated, seeded | W-06 |
| Concurrent corrections of one fact: one commits, the other receives conflict, knowledge time increases | FX-TWO-CLOCK-CONFLICT | W-06 |
| Examination row count equals returned rows. Corrected revision supersedes display and keeps earlier rows. Second person denied. | FX-EXAM | W-02, OP-02 |
| Health version chain: a latest version that is entered in error, replaced by another record, or resting on a revoked source gives no current row and does not show an earlier value. An inherited chain shows only its latest version, a blank version counts as 1, and a pointer on an old version hides nothing. Current-row counts equal staging after load pass P3. A cancelled latest report revision shows no current results. | FX-HEALTH-CALC | OP-02, MG-03 |
| A person corrects a health record: the correction shows, the earlier version stays in the history, and the record has no current value once its document or the statement loses its authorization. A later submission of an operator for the same record opens an issue and changes nothing. A caller with one of the two health rights only is refused. | FX-HEALTH-CALC, FX-TENANTS, generated | OP-01, OP-02 |
| No urgent mark: a partial report, a report without page coverage, an unopened file, an unreadable folder, a file whose person is unknown, an open notice and an open line of another member's source each prevent the statement, and the last one gives that member's line to nobody else. A field with one current entry and one that lost its source is recorded with complete false, on the card, the profile and the brief. | FX-AMI, FX-HEALTH-CALC, FX-OPH-INTAKE, generated | OP-01, OP-04, OP-05 |
| One point per series and day: single row, final before preliminary, latest collection, latest report, equal rows, rows in conflict, a row without a time, two units | FX-EXAM, generated | OP-02, OP-03 |
| Medicine stop, topic merge and stop, and a question sheet whose kept items survive a refresh with at most eight items in all | generated | OP-03, OP-04 |
| End of a pairing: a running upload is refused, values stay without a decision, delete hides them at once and removes the rows of that binding only, and a restore from an earlier set does not show them | FX-AHL, generated | OP-06, DD-06 |
| Ending a change: the operator list, both counts, the standing obligation and the builder of a list leave out a withdrawn single change and one withdrawn item of an approved list, and the other items stay. A correction or a withdrawal of the record ends its unwritten change. approve and retry of an out of date change return STALE_VERSION. A withdrawal and a report in both orders, at the same time: a report after the end is stored, shows written_late and counts as one processing failure until it is closed or a check says absent. close without an item on a list is refused. A withdrawn item is not proposed again for the same version. | FX-MORNING-SEED, generated | PA-02, XO-05 |
| The Morning Brief: a change whose transaction began before the cutoff and ended after it stands in since_brief. A cutoff of another client, account or day, a call before 06:00 and a second edition store nothing. A record that is withdrawn or marked between the reading and the publishing refuses the call. An item with one of two records lost stays, with both lost it is withheld without a hint. A marked record in a general part is refused. A caller without the health right sees no trace of that part. A section nothing over an unverified source says so. | FX-MORNING-SEED, FX-TENANTS, generated | XO-04, PA-03 |
| Closing a line of an item marked urgent: each reason against no_urgent_mark for the owner and for another member, a changed reason, another workspace. A later filing of the same item with the mark settles the line, and one without the mark does not, for an open line and for one closed as handled_elsewhere. The same two cases for a newer revision. The open line then stays on Home and in the counts. A handled notice of a report in the manifest prevents the statement. An older review does not show the sentence once the present value is null. | FX-AMI, FX-TENANTS, generated | OP-04, OP-05 |
| Access of an AI client: a grant for reading one person and adding for another gives exactly that, through SQL and every tool. The CHECK constraints refuse a health scope without people, people without the scope, and a review without reading. The present grant works after a refusal, after an approval whose code was never used, and ends with the exchange. Revoking it ends a waiting addition. One request is answered once, also from two sessions at the same time. No receipt, audit row or log holds a redirect address with a code. | FX-TENANTS with a second subject, generated | F-04 follow-up before CP-03 and CP-04 |
| Proposals: a decision on an older revision changes nothing, an approval sent twice writes one effect per item, an expired appointment cannot be approved before the job ran, a retry without a check that says absent is refused, and so is a correction while an attempt is open or after it was verified. A corrected revision can be approved and written, also after day 7, and leaves one event, one reminder and one open item. A rejected correction leaves the approved appointment and its unwritten change as they were. Two runs put no item on two lists. | FX-DAY-0212, FX-MORNING-SEED, generated | PA-02, XO-05 |
| Entered records: a similar record found after the sheet was opened stops the save, a link creates no second record, a receipt that arrives later adds no second purchase, an expense without a receipt is in no actual total, and a lower odometer reading does not become the latest. After a wrong high reading is corrected or withdrawn, the latest reading is right again. A corrected deadline moves on Home, a withdrawn one leaves every count and stays in the history, and an older expected version changes nothing. | FX-FINVEH, generated | PA-02, PA-05 |
| Rule versions: a save against an older version changes nothing, an edition uses one version, a unit other than that of the value and a band of zero are refused, a limit without a checked date gives unknown | FX-PAA-PARITY, generated | PA-03 |
| Claim answers: a deferred claim is in no count until its day, undo of a reject brings the claim back once, and an accepted claim has no undo | FX-NORTHWIND, generated | W-06, XO-06 |
| An exception with an owner is listed, counted and closed for that account only, on Home and on the widget alike. A replay does not open a closed line again, and a newer revision with a mark opens its own. | FX-TENANTS, generated | PA-02, UX-05 |
| Account closure: a cancelled request deletes nothing, also after a restore, and records of another member stay. A cancellation and the job at the same moment give one result. A connection and an AI client are ended during the waiting time, and the closure still runs. The later parts run in later hours, also after the membership row is gone. A job of another kind on the route job:closure, and a closure without a due request, get no context. More than 1,000 rows in tables that refer to each other. A family space whose holder closed earlier goes with its last member, and one with another member stays. After the first part no credential gives a context. After the last one no table with the erase entry closure has a row of the tenant, also with health rows, markers and append-only tables, and every row of a second tenant is unchanged. A part that fails is repeated. The job runs when the entry was removed from the access list or the list is empty, and no other job does. The same person signs in again and has an empty workspace. aidar_app, and aidar_eraser without the context of this job, delete nothing. | FX-TENANTS, generated | DD-04, DD-06 |
| The daily removal: a row one day before and one day after its age, one that another row names, a replaced token inside and outside the 90 days. No receipt and no audit row leaves. A repeated run changes nothing. | generated | DD-04 |
| Generations: two persons, where a builder without the right to one goes on by two numbers. The older part of that person stays shown with every row, and the replaced parts beside it leave. A row that was marked after the build. More rows than one run takes, with the register row leaving last. A build that stopped before its switch, one hour and six hours later. The sixth generation is refused, and is built after the additional run. A number is never given twice. A forgotten record is in no generation. | generated | DD-04 |
| An update of no row: a row of another tenant, a row that left the scope, an older version, and the right version in a state that forbids the change give NOT_FOUND, NOT_FOUND, STALE_VERSION and INVALID | FX-TENANTS, generated | DD-02 |
| Links: a rejected link stays away after a refresh, a rename, a move, a copy and a rebuild, and comes back once as a suggestion with the earlier answer when a new item supports it. The same holds when an assistant or an operator sends the rejected pair again, with the same evidence, with a newer revision of it, with a text of its own, or as a confirmed link, and when it states that a person sends it. An unlinked link is never confirmed by any writer but a person. A suppression without its decision blocks. Two decisions on one version: one commits, the other gets STALE_VERSION. A cut interval changes the version. Both directions of a type without a direction give one row and one key. A copy with the same bytes finds the rejection. Only the caller who sees new evidence gets the reopened suggestion. After a change of the type and back, the confirmed link stands and a rebuild keeps it. A restored suppression hides the restored link. | FX-RENEWAL, generated | KD-07 |
| A statement made in an AI client: one entry for a repeated call, for two assistants at the same time and for a retry after a lost answer. The same words said twice give two entries: on one day after the question about the similar one, on two days, without a date in two months, and after a withdrawal. similar_seen and link_to are accepted under the key of the call that saved nothing. It is marked reported with the client, and no fact, link, open item, count or total changes. A health statement without both rights stores nothing, also when only the named case or the link_to entry carries the marker. With both rights the entry then carries that marker, and a reader without health access sees it nowhere. No client confirms. A withdrawn entry leaves counts, the case and recall. | FX-RENEWAL, FX-TENANTS, AT-58, generated | KD-09, before CP-05 |
| An entry that starts in an AI client: before the approval no record, total, reminder, case, search or recall holds it, and only approval_needed counts it, for the account that said it. Another member sees and decides nothing. The approval gives the same record as the sheet, a similar record found since stops it, and a link writes no second one. A medicine, an allergy, a contact, a case or an open item that was entered by hand is found by its name, with another date and without one. Two approvals write one record. An older revision after replaces changes nothing. A missing field stops the approval and is named. A client cannot approve. | FX-FINVEH, FX-TENANTS, generated | PA-02, KD-09 |
| Health statements from an AI client: without both rights nothing is stored. Three statements of one day from two clients, approved on two days and at the same time, give one ledger row and three records with evidence of their own, and the withdrawal of one leaves two. A rejected one takes no number. A person who lost health.write cannot approve. The kinds allergy, vaccine and emergency contact come out on the profile and the card. | FX-TENANTS with a second subject, generated | OP-01, OP-03 |
| A symptom from an AI client: the safety text is in the answer for each outcome code and is the same with and without rights. yes stands first, raises one notice after the approval and none before. not_said cannot be approved. A symptom that was recorded at the urgent entry gives no second notice at the approval of the waiting one unless the person says that it is another matter, also when both are sent at the same time and the entry commits first. The urgent entry is never refused because of a similar one, and shows what waits and what is open. A correction of a symptom record carries the safety text, and with yes it raises the notice. | FX-TENANTS, generated | OP-03 |
| Family history from an AI client: no approval without the editor role, the relative, the space and the answer about a special topic. A special topic without the express yes is not written. The shared row names the contributor and no private source. | FX-TENANTS, generated | OP-07 |
| A waiting statement: a waiting allergy stands as a number beside the state of the allergies on the profile, the card and the Visit Brief, for the account that said it only. The neutral line of Home is there while it waits, and names no topic. | FX-TENANTS with a second subject, generated | OP-01, OP-03 |
| A rule from an AI client: it is proposed after the approval and in no get_context until it is active. A member who is not the owner cannot activate it. A health rule is seen and activated only with both rights. No rule changes what a tool may do. | FX-TENANTS, generated | PA-02, KD-09 |
| A change of a rule from an AI client: a member who is not the owner stores nothing. An older version changes nothing. A limit without the date of the person reads unknown. A paused and a retired rule are in no get_context and no edition, and a retired one cannot be activated. | FX-PAA-PARITY, FX-TENANTS, generated | PA-02, PA-03 |
| Facts that a person states: each kind comes out marked stated, in no verified total and named among the rows not counted. A second balance of one program is the next statement. A document that arrives later is held with a question and overwrites nothing. A field of a document is not changed. An invoice that the person calls paid stays open. A number longer than three characters is not stored. A withdrawal ends the reminders. | FX-PAA-PARITY, FX-FINVEH, generated | PA-02, PA-05 |
| State of an open item: done, cancel, reopen, priority and waiting, on an item with and without an event, by the screen and from an AI client. Maintenance, an unsettled invoice and the standing write-back are not done by a statement. No provider task changes by itself. | FX-HOME-0412, generated | PA-02 |
| memory_propose: each row of the table runs its one function, a record that Aidar does not hold and a health record store nothing, and a newer version stops the approval | FX-RENEWAL, FX-TENANTS, generated | PA-02, KD-09 |
| A calendar or task change about nothing that Aidar holds: create makes one event and one target, also when it is approved twice. A change without the reference of the provider is refused. A provider entry with other values than those read is not changed. complete ends one occurrence and the item of Aidar, or neither. An attempt that is handed out again after an unreported write, a late approval and a retry after a check each leave the next occurrence open. A change with the reference of an entry that Aidar holds makes no second event, and its old reminder is gone. A similar appointment is shown, and link_to makes no second calendar entry. A move, a cancellation, a create and a completion that are approved and then withdrawn, or closed after a failure, leave the event, its reminder and its item with the earlier values, except what was changed later. After a late report the person chooses the value. An item that is done already keeps its version, and its task is completed. | FX-DATES, generated | PA-02, XO-05 |
| Health facts that a person states: each type has the mark reported. A condition never reads as a diagnosis and has no clinical status. A current condition or implant takes away the statement that none is known. A blood type of a laboratory stands beside the reported one as a conflict. A dose changes no list of medicines in use. One main doctor at a time. The answer to a call with condition, dose_taken, visit or other has the safety text for every code. | FX-TENANTS with a second subject, generated | OP-01, OP-03 |
| Tracked tests, topics and question sheets from an AI client: an unknown test is not matched. A topic with a similar title is shown before a second one is made. An update against an older edition changes nothing. A piece of text without records is refused, and one whose record lost its source is withheld. It is on no card and in no Visit Brief. A kept question survives. | generated | OP-03, OP-04 |
| A condition, a dose, a visit or something else that waits with felt_now yes or not_said gives the line on Home, cannot be approved until the person says no, and with yes ends at the urgent entry as one notice, or as a symptom. The words are never lost. | FX-TENANTS, generated | OP-03 |
| Kept reports: what changed is computed by Aidar and is right against the previous edition. An edition keeps the versions of its day. A record that was withdrawn or forgotten later is withheld in it, with the text that rests on it, and so is one that was about somebody else. One that was corrected, marked as wrong or replaced later has the mark. A translation changes no value. | FX-EXAM, FX-TENANTS, generated | OP-03, OP-04 |
| Kept report or analysis outside health: the figures equal the page on that day. An analysis is on no total, brief or recall, and reads as the text of an assistant. A marked record, a marked case or a yes to the question about health stores no edition. Two persons with and without a health right read the same sentence. A figure with a withheld record is withheld. | FX-FINVEH, FX-TENANTS, generated | PA-05 |
| Forgetting: each row of its table, on the page, in the lists, in search, recall, tools, a kept report and after a rebuild and a restore. Every proposal that names it, also a rejected, declined and dropped one, is empty too, with its reported statement and the values of its changes, and so are the text and figures that rest on it. The test writes an unusual word into the record and searches it afterwards in every text column of every table of the export register and in a new export. It stands only where the preview said so. An open change at a provider is refused with change_open, an open notice with notice_open, and a report that comes in later brings no value. A record with a document is refused with its reason. A preview that is out of date changes nothing. The frozen brief is unchanged and the preview named it. No count tells of it. A pin keeps nothing that expired or is no longer shared. | FX-TENANTS, AT-59, generated | KD-09, DD-06 |
| A correction of a symptom: approved alone, with yes, with a link to a notice, through the urgent entry, and with a record that changed meanwhile. The corrected words are saved in every case but the last, where they still wait, and there is one notice. | FX-TENANTS, generated | OP-03 |
| A visit and something else about one's health: reported, no condition or order made, on no card, with the safety text and felt_now | FX-TENANTS with a second subject, generated | OP-03 |
| A condition of a relative corrected or withdrawn from an AI client: not without the editor role, the chosen row and its present version. New words that are a special topic need the express yes. | FX-FAMILY, FX-TENANTS, generated | OP-07 |
| Difference to the provider: every order of approve, approve again, withdraw and close with and without an answer, edit in Aidar, edit at the provider, write, failure, report in any order, check and answer, up to a fixed length, and random longer ones. No value of the event changes without a person. After the latest reading a different value is always shown as on the way, open or answered. An answer never hides another pair of values. While a time is open the reminder uses the earlier one. Fixed cases: withdraw after two approvals, a report after the withdrawal, a report of a first change after a second one was verified, a change made by hand and closed with aidar, and a time corrected in Aidar while a change waits. The same with an event that Aidar held before and of which nothing was read at the provider: an approved new date taken back, an approved cancellation taken back, a change closed after the operator found no entry, two approvals in a row and then withdraw, and a text corrected between the approval and the withdrawal. In each the earlier date is shown as the value before the change, with the question, and provider puts it back with its reminder and its item. | generated | PA-02, XO-05 |
| Case: close without a result, with a date before the opening, with an item that was not shown, twice at the same time, and of a withdrawn case. No item, reminder or proposal changes with it. Reopen and close again keep both outcomes in the versions. A marked case, and an item that the caller may not read, are never named. No client closes one. | FX-DAY-0212, FX-TENANTS, generated | PA-02 |
| Experience of a case: refused for an open case and for given_up, triggers with 30 and 31 days and without a date, a correction and a withdrawal after one trigger was done, the mark after reopening | FX-DAY-0212, generated | KD-09 |
| Family space: a link used twice, at the same time by two accounts, after its end and after 72 hours, with the same answer as an unknown one. A folder that only a typed ID names. A folder that was unshared, and one that cannot be checked: nothing of the space after 60 minutes, on the page and in a tool. An access that the holder ended does not come back by the folder or by a link made before. A role that the holder lowered stays lower after the next check of the folder. No member but the holder changes an access, also not by a direct write as aidar_app. A hand-over and a closed workspace of a holder with members of each way, and the folder unshared after it: a space with an editor by link always has a holder, and the holder keeps the access. The end, a lower role and the leaving of the holder are refused. and a restore with and without a capture. | FX-FAMILY, FX-TENANTS, generated | OP-07 |
| Family changes: no write without the editor role. Two members with accounts of their own cannot be merged. A merge is taken back. An exclusion is in no answer, count or log that another member of the space gets. A condition that matches it needs the express yes. A condition that the relative already has is shown first, and a link writes nothing in the shared record. | FX-FAMILY, FX-TENANTS, generated | OP-07 |
| A calendar or task change from an AI client: no effect before the approval, a missing target or time stops it, a cancellation is approved as one, and a health one carries the neutral word only | FX-DAY-0212, FX-TENANTS, generated | PA-02, XO-05 |
| Links with evidence against them: a suggestion with a visible item against it reads disputed, and suggested for a caller who may not see that item, with the same lists, numbers and filters as if the item did not exist. A confirmed link stays confirmed and reads contradicted for the first caller only. The list of rejected links names the decision. | FX-NORTHWIND, FX-TENANTS, generated | KD-07 |
| Writer of a function: two clients with the scope, a move while the earlier one is writing, the end and the replacement of the writer, a function that the person left open, a client of another account. Only the writer of effects receives a pending change, and a report for a change handed out before the move is stored. No write of the earlier client is stored after the answer to the move. A client for mail closes its own mail run, and not a brief or a run of another client. | FX-TENANTS, generated | Before CP-05 |
| Marking later: generated from the register, one row for every marker_path, all attached to one case that is then marked, so that a kind without a rule fails the test. Among them a closed case with an experience, a reminder and an open item from its triggers, a deadline, a task change, a calendar change and a write-back list in every state with an earlier revision, a proposal of another member, a kept edition, a frozen brief section and a meeting claim. A list with items of two persons is seen only with the right to both. A row that is made while the case is marked. A report of a change that an operator had received before. A correction into a marked case, an entry of another person in the case, an entry that leaves it. No entry of the case that a person wrote stays visible without health access, and nobody learns of a hidden one. | FX-TENANTS, generated | PA-02 |
| Two persons: a new version, a reminder, a proposal, a section, a summary and a log row made from a row with two persons carry both, and a caller with the right to one of them sees none of them | FX-TENANTS, generated | PA-02 |
| A marker of its own: a deadline and an expense of another person in a case that is marked later stay in the lists of whoever has the right to that person, without the case or a word of it. The same deadline made after the marking carries both. | FX-TENANTS, generated | PA-02 |
| Who may mark: a caller without both rights for the new person, or for one whom the row carries already, a caller in write_only, a row of another account, an unknown ID. Nothing is written, and the last two and a hidden row give the same answer. A client that files a marked document into an unmarked case. aidar_app cannot change a marker or call a helper, and aidar_marker cannot read a word. | FX-TENANTS, generated | PA-02 |
| Marking beside writing: rows that name the case are written while it is marked, on several connections. None is left unmarked. No statistic, count or page built before is used after it. Two rows with one business key get the same marker, and the marking does not fail. | FX-TENANTS, generated | PA-02 |
| One business key: a second insert fails, without a marker, with one person, and with two persons in either order, also from two connections at once, and the second writer joins the row that is there. The same key with another marker goes in. A row that was marked and a new one without a marker stand beside each other. The same for a period summary. | FX-TENANTS, generated | DD-01 for the summary, PA-02 |
| Two deadlines of one case: each gets a task and a calendar entry of its own. A change, a cancel, a completion and a failed report of one leave the other and the case as they are, in every version and count. The same for two items from the triggers of an experience, and for the next item of a repeating one. An item that names a case as its event, and a change that names a case, are refused. An item is marked, cleared and forgotten together with the event that was made for it, its target and its changes. | FX-DAY-0212, FX-TENANTS, generated | PA-02, XO-05 |
| Clearing: refused while a named record still carries the person. The other person moves to the first place, and a restore keeps both. An entry inside a case of another person takes that one. Rows that took the marker are named, up to 50 are cleared in one call, each by the same test. | FX-TENANTS, generated | PA-02 |
| Health said at the approval: a proposal without a marker is marked with every revision and the record that it makes. A list refuses it, and a second person is refused. | FX-TENANTS, generated | PA-02 |
| Vehicle confirmation: not affected, repaired, affected and not repaired, a part missing, a day in the future, by somebody else than the retailer or manufacturer. The notice of an affected vehicle that is not repaired keeps the first place through every later sync and day. | generated | PA-02 |
| Urgent line from a health folder: its owner sees it in the browser without any health right, a client without health.read for that person gets neither the line nor a changed count | FX-TENANTS, generated | PA-02 |
| Repeating items: every month from the 31st over February, 29 February each year, from the due date and from the day done, done two periods late, done sent twice, cancel of one date and of the series, reopen with an untouched and with a changed next item and a second done after it, an item of the type compliance without a verified repetition | FX-DAY-0212, generated | PA-02 |
| Corrections of a repeating item: the due date of an item from the 31st moved to the 2nd, then done twice. Reopen with an untouched next item, then done again. | FX-DAY-0212, generated | PA-02 |
| Open items of one event: an item with a marker of its own on a visible event. A caller without the right adds an item and reopens another. Both writes commit, no answer names the hidden item, and the two items share no target. Two approvals at the same moment for one item make one event. An item in state pending_approval stops a second one. | FX-TENANTS, generated | PA-02 |
| Health said at the approval of a change to an existing record marks the record too, and another person on the record refuses the approval. The total of a clearing equals what the caller may read. | FX-TENANTS, generated | PA-02 |
| An amount that waits: every reason of the table. Messages of one renewal in every order, with and without times, give the same current amount when all times are known. One line for a repeated submission, one object on Home, in no total or series. use and keep, then a later and an earlier message. The same message again with its time. A withdrawn source. A line about someone's health is hidden with its number. An older quote that is saved as a file today waits and does not replace the later one. A mail that comes after such a file replaces it without a question. A second revision of the only file replaces the first. An older mail does not replace an amount that a person typed. | FX-RENEWAL with a second quote, generated | PA-04 |
| Coverage of a run: a report that starts after the stored position moves nothing. A read in the future is INVALID. A failed message is read again under the next attempt and closes its line, and closing it by hand lowers the number as well. A connection with a calendar that nobody reads has a verified mail count and an agenda that is not verified. closed only when nothing is missing. An expired, paused or unverified source is missing, a disconnected one is not. start_from leads the first run to slots_from, and is null after the first verified range. A mail range without a position moves a source with a stored position only from verified_through or earlier, and a mail range never touches the row of a calendar (that one is moved only by report_calendar, Reading a calendar). Two messages with the time of the boundary are both read. A mail_event day is closed with gaps, then closed after the failed message was read, and a repeated key replays. A second run of the same slot reads nothing and reports nothing. A source that was disconnected and connected again keeps slots_from. | generated | XO-01 |
| A client with health.write alone finds the health destination and claims its file without a name, a finding or a number. A client with health.read alone gets DENIED, and the first insert is not reached. A client with neither gets NOT_FOUND. | FX-TENANTS | XO-01 for the destination and its refusals, PA-01 for the claim |
| Folders: an exclusion that was entered for one folder counts for another root. An inner root that is paused, unverified or removed is not read by the outer one. An excluded folder gives no row, number or name, also in a log. A special folder of the provider stops the root until the person answers. A chain with a missing, remote or shared step stops it. A page read under an earlier epoch is refused. | FX-SCOPE, generated | KD-01 |
| Folders, what comes back: pause changes no availability. After a removal and a new choice the facts are there again with their corrections, what waited waits again, and withdrawn content is not. Connecting again starts with no folder and with the exclusions. A person other than the owner of the source gets NOT_FOUND. | FX-SCOPE, FX-TENANTS | KD-01 |
| A processed file is moved from the Inbox to an archive folder that is selected, with either sweep first: same item, no new intake, and the amounts and dates that rest on it stay. Moved to a folder that is not selected, deleted, or put in the trash, it is revoked by the next completed sweep, also while the provider still answers for it by ID with its old parent, and back in a selected folder it is available again. Files are moved to another selected folder and the old folder is then deleted: with up to 20 of them none is hidden, and with more the rest is back after the next hourly sweep. An item that was found removed is not asked about in the next sweep. One folder below the root cannot be listed: every other withdrawal happens, what lies behind that folder keeps its state, and the class is a gap. Nine Inbox folders and one knowledge folder are due in every hour, and the knowledge folder is swept. The same with a whole subfolder that holds processed files, two levels deep: moved to another selected folder nothing changes for them, and deleted, put in the trash, or moved into an excluded or an unselected folder, every one of them is revoked by the next completed sweep. The same when the selected folder itself is moved into an excluded one. A file that was only in a knowledge folder is taken in once when it is moved into an Inbox. A provider that does not answer leaves everything as it is. | FX-SCOPE, generated | KD-03 |
| What rests on a file out of scope, for each kind of row in folder rule 16: on hold it is in no list, count or tool, and a decision gets NOT_FOUND. Nothing of it is changed in the database. Back in scope it is there as before and can be decided. A file moved before, during and after the sweep, with the old folder deleted, the selected folder deleted, moved into an excluded one, excluded, or no longer selected. A row with a second source stays in force. A new revision that was made meanwhile. A source that a person withdrew ends the row for good. An approved proposal and an urgent notice are never on hold. The same for a mail of an account that was disconnected and connected again. | FX-SCOPE, FX-NORTHWIND, FX-RENEWAL, generated | KD-03 for proposals, statements and links, PA-04 for amounts, PA-01 for the Inbox |
| A selected folder is put in the trash and restored, and one is moved into an excluded folder and back: the source names the reason, the daily check makes it active again, its files and what waited on them are back after the sweep, and nothing was listed before the chain was whole. | FX-SCOPE, generated | KD-03 |
| An upload: the page is loaded again half way and goes on with the same address. complete and a sweep at the same time give one item, one revision and one receipt. Without complete the sweep finds the file. A file in another folder, in the trash, of another size or type is refused and stored nowhere. A folder that was excluded meanwhile. Another account, a client and a OneDrive folder. The address is in no receipt, log, export or error, and is empty after the end. | FX-SCOPE, FX-TENANTS, generated | KD-02 |
| A file that moves into a health folder waits with a question, no job marks it, and the answer of a person with both rights does. A file that moves out keeps its marker. | FX-SCOPE, generated | KD-03, after order 3a |
| The outcome of each root stands alone: one failed root keeps its class unverified after a later success of another, and a new root makes the class unverified until its first sweep. | generated | KD-03 |
| Correction that makes a record equal to another one: an expense, an odometer reading, a deadline, an entry and an approved change. Shown first, and saved only when the person has seen it. | generated | PA-02 |
| Rules: the fifty-first activation, also by two connections at once, a transfer with more, the name of another member who activated, and the person concerned who pauses it | FX-TENANTS, generated | PA-02 |
| Opening an original: one audit row for an opened and for a refused one, no address or name in it, no change of the change number, and no opening without the row | FX-TENANTS, generated | Before live data |
| The way between two records equals that on a graph without the hidden records, and respects each limit | FX-TENANTS, generated | KD-07 |
| Health finance: the published invoice gives 150.00. A payment in another currency, an unknown kind of payment, a claim approved and not paid, a claim paid in another currency or with a reversal, which gives null and no amount still to be paid, an insurer that paid the patient, a refund of the provider to the patient (100.00 paid in full and 30.00 refunded leaves 30.00 outstanding) and one in another currency, which gives null, two insurers, an invoice paid in two years, a claim without a decision. A benefit with a limit and no stated use gives null for used and left and never the limit, also when claims of its plan are approved. A stated use of another period, without a period or with an older date changes nothing. An insurer payment without a claim leaves no amount still to be paid. Each claim of the fixture has its state. Two tax choices for one invoice and year at the same time give one record, and so do use and do_not_use for one invoice. An operator writes none. | FX-HEALTH-CALC, generated | OP-03 |
| Interaction check: none, completed, a medicine added after it, one dispensed after it without a record of use, a changed dose, a partial one, a failed one alone, which reads not_checked, and one after a completed one. An operator writes none. No state but checked reads as current. | generated | OP-03 |
| Switches for what is told to an AI client, every case ES-1 to ES-16 of the fixture. Beside them: a row of ops.config with a key that starts with entry. cannot be written by a client, a job, a widget or another member. All three are off for a new grant and for one that replaces another with all three on. Switched off before a restore point and on before the failure, and the other way round: off after the restore. | FX-CLIENT-ALLOW entry_switches, FX-TENANTS, generated | PA-02 for dates and open items, KD-09 for facts |
| Counting at once, each condition of rule 12 broken alone with the other ones kept: the whole entry waits, and the answer is the same plain HELD for each. A change, a cancellation, done, reopen and a correction of an entry that counted at once wait with every switch on. A fact whose edge exists waits, for a present, an ended, a suggested, a rejected and a hidden value, and no stored value changes. Two calls for the same fact at the same moment write one value, and the other one waits. A hidden similar item: the client gets COMMITTED, the person sees both. Nothing that counted at once is called verified by any route, tool, brief or search. confirm ends the mark. A replay after the switch-off gives the first answer. | FX-CLIENT-ALLOW, FX-TENANTS, generated | PA-02, KD-09 |
| Numbers in words: a government number in three spellings leaves no digit in any table, receipt, log and digest. An account, a card and a policy number keep three characters. A date, an amount, a telephone number and a web address stay as they are. The answer names the field and no character. | generated | XO-02, for every tool and route that takes free text |
| Calendar and task changes: a change without an ID and a reference is stored and needs a choice. A target whose event the person may not see refuses the approval and names nothing. link_to an event without an entry sends the times of the event. A completion after the item rolled forward closes no later item. Two approvals on one field with the answer aidar between them, the second one taken back: the value offered is the one that the person kept. A second target offers no value that only an approval wrote. An event made for an existing item, no entry at the provider, answer provider: the item stands with its earlier date. An edit in Aidar after an uncertain change is open at once. The reminder of the earlier value was sent and the later value stands: one more reminder. Two requests for one hour are shown together. | FX-NORTHWIND, FX-DAY-0212, FX-TENANTS, generated | PA-02, calendar and task changes |
| Open items: one whose event holds a hidden item has the marker of the event now and takes one that is set later, and no answer names the hidden one. Every item is found by search, also one from an accepted claim, once and not twice. The evidence of a repetition, of a closure and of the item itself is revoked: the item stays on Home with its date, without words when only the source wrote them. | FX-TENANTS, FX-MEETING, FX-SCOPE, generated | PA-02 |
| aidar_closer: the three functions end rows that the owner cannot see and touch no row of another tenant. The catalogue shows no right of it on a column with words, no INSERT and no DELETE, an UPDATE that is no end is refused, and aidar_ctx has on the tables only what rule 5 of its paragraph lists. After the migration a source is disconnected and a folder removed with a running sweep and an open upload: folder, rule, run, checkpoint, class and address have ended, a run is closed, a job is claimed, and an upload is opened again elsewhere. A context of a client, a widget or another member is DENIED. A restore with an exclusion made after the restore point shows nothing below it before the application role logs in. | FX-SCOPE, FX-TENANTS | PA-02, first migration, and DD-06 for the restore |
| A projection with records of two persons: seen with both rights, absent with one or none, and the page names itself not complete only to somebody with both. A new pair of persons appears with the next build. | FX-TENANTS with a second subject, generated | PA-02 |
| General Inbox: a waiting file is seen by the owner of the source alone. Another member finds it by no reader of source.intake, source.item_revision, source.drive_item and source.evidence. A client without a health scope gets no name label and no finding, and its submission about health stores nothing and hands the file back to the person. | FX-SCOPE, FX-TENANTS, generated | PA-01 |
| The next date of a repeating item and the document for it, in both orders, with a date that the person corrected, with two candidates and with another marker: one open item for one date, and no date of a person is replaced. Two policies of one issuer, with the instance unknown on the one side, on the other and on both, in both orders: nothing is joined, and both dates keep an item and a reminder. | FX-RENEWAL, generated | PA-01 |
| Coverage of mail: a line closed by a person and then read, and read and then closed, give the same number. A notification without a message stays a gap through the next good message and ends with the range that covers it. A message that arrives during the reading is in the next range. A range by time after a lost position carries its mark. | FX-MAIL, generated | XO-02 |
| Reading a calendar, one occurrence: one of a weekly series is deleted, two of one series are deleted, a series moves to another weekday, and the provider answers the look-up with the series. Only the asked occurrence ends, no other one takes its values, and an answer for another date changes nothing. A change that a person approves for one occurrence meets that one. An entry with a new reference in the second part of a list gets no second event. | FX-DATES, generated | XO-03 |
| Reading a task list: an unknown task becomes one item, and one that Aidar had already is not doubled. Completed at the provider: done with the time of the provider, no reminder, never opened again. A repeating task with a later date: completed, moved, and not to be found out, and only the first makes an item done. After each of them the items are counted: a weekly task moved from Monday to Wednesday, at the provider and by an approved change, with the list before and after the report, has one open item. The same holds for a daily task moved from 09:00 to 15:00 on the same day, for one that gets or loses its time, and for one that begins to repeat, and in each the item and the reminder that the person set are still there. Missing by a failed page ends nothing. | FX-DATES TA-3, generated | XO-05 |
| Carrying out: a calendar that was never listed cannot get write_allowed, a second one with it is refused, a target without it is never handed out, and a list or a report from another calendar is refused whole. A change without the values that were read cannot be approved. Two occurrences on one date are completed one by one. | FX-DATES, generated | XO-05 |
| Carrying out, health: a client with one of the two rights receives nothing and is not told. operator_available names each reason. A record that is marked after the proposal was written: the old text cannot be approved, in any order of marking, correct and approve. | FX-TENANTS, generated | XO-05 |
| Reports: every order of verified, failed and uncertain from two clients ends verified. A reading 119 and 121 seconds before the approval. After a move the new writer gets nothing to write for ten minutes. A change that is withdrawn while prepared, with and without a write at the provider: the check finds it. | generated | XO-05 |
| Reading a calendar: a near and a full window, in two parts, with a wrong total, with a part missing, and one that started earlier. The first list of a new calendar verifies it, and a missed slot is repaired by the next list. A day behind the near window keeps the time of the last full list. | FX-HOME-0412, generated | XO-03 |
| One entry, one event: an occurrence that was moved to another day and back, a series whose time changes, an evening occurrence whose UTC date is the next day, two occurrences on one date, a new reference after a move, a create whose report was lost, and an appointment that came by mail before. No second event in any of them. | FX-DATES, FX-DAY-0212, generated | XO-03 |
| The provider moves DT-10 of FX-DATES: the event follows, the reminders move to 2027-04-16 and 2027-04-22, no change is sent. The same move after a correction of the person gives an open difference and writes nothing. | FX-DATES TA-2, generated | XO-03 |
| Missing entries: deleted, moved out of the window, and not readable. An event with an open item, a case or a correction is never cancelled by a list. A list of another calendar with every look-up gone ends nothing and asks once. Listed again after gone: the same event. | FX-DAY-0212, generated | XO-03 |
| Calendar and health: from a client without the rights the entry is in no table, log or answer, the list is held, and the line names no day. A marked entry that this client does not list is named to nobody but a person with the right. The word not about health holds for the series until the title changes. | FX-TENANTS, FX-HOME-0412, generated | XO-03 |
| A reference with one and with two equals signs, from the provider as it is and with tildes: one row, and its original opens. | generated | XO-03 |
| Urgent marks in mails: a muted sender raises no line and its mail is stored, a fourth mark stands behind the third and counts, an address in the words is no link, and a mark in a document of a folder is not touched by any of this. | FX-MAIL, generated | XO-02 |
| Same batch digest returns the earlier receipt. Slot expectation across a daylight saving change. | FX-AHL | OP-06 |
| Family editor sees shared summaries only | FX-TENANTS | OP-07 |
| Recovery export: exported counts equal the census in the same snapshot, for a full and an incremental set. An update in place, a delete and a row committed after the previous snapshot are in the next increment. A table without a register row fails the release. | FX-TENANTS and generated changes | DD-05, drill D1 |
| Restore: a revocation made after the restore point is applied from the capture. Every credential issued before the restore is refused afterwards. The restore kit and its role are gone before the application role logs in. | FX-TENANTS, FX-NORTHWIND revocation variant | DD-06, drills D1 and D2 |
| Restore, narrower values: a forget request and a folder exclusion added after the restore point exist afterwards and hide their content. A grant whose record types were reduced, a connector whose scopes were reduced, an earlier end and a lower role stay reduced. A health marker set after the restore point holds against a principal without the health scope. A grant widened or added after the restore point is not widened or added. | FX-TENANTS, FX-SCOPE and generated changes | DD-06, drills D1 and D2 |
| Journal count: after the first revocation, two further incremental sets pass the count check | generated changes | DD-05, drill D1 |
| Rehearsal load size against section 15 | private rehearsal data | MG-03 |

## 18 / Open points

| Item | Question | Owner |
| --- | --- | --- |
| DD-O1 | A frozen Morning Brief section that rests only on evidence revoked later: withhold it at read time with a neutral marker, or keep the frozen text. The first reveals that something was withdrawn, the second keeps restricted content. This file assumes the first. | Requirements track, as a DIS item against BRD TKG-06 and BRIEF-01 |
| DD-O2 | Audit rows that reference revoked evidence are kept for integrity checks and hidden from the Activity surface and from user exports. Confirm the retention period. | Requirements track |
| DD-O3 | Primary key generation. Settled: PostgreSQL 18 has a built-in uuidv7() function, which gives time-ordered keys. Step F-03 confirms it on both adapters. | Development |
| DD-O4 | PostgreSQL and extension versions. Reported by step CP-02 on the Neon test project on 30 December 2026: PostgreSQL 18.7, btree_gist 1.8, pgcrypto 1.4, pg_trgm 1.6, pgvector 0.8.7. The local container is pinned to PostgreSQL 18 in step F-01. Recheck when the production project is created. | Development |
| DD-O5 | Password of a login role created with SQL (rule 4 of section 04). Answered by step CP-02 on 30 December 2026: a role created with SQL as NOLOGIN, whose password is then set through the platform API and which receives LOGIN last, logs in from the deployed Worker, has no BYPASSRLS and no membership in a superuser role. A context set inside a transaction is absent in the next query. That login read no table, so row security under it stays with step F-03. | Development, step F-03 |
| DD-O6 | Fixture cases that follow from the reviews. Published by the requirements track on 30 December 2026: the chained correction variant of FX-NORTHWIND, the health version cases of FX-HEALTH-CALC, and the variant life_scope_without_health_scope of FX-HOME-0412. Still asked: the variant multi_valued_value_replaced of FX-NORTHWIND (section 10). | Requirements track |
| DD-O7 | Current row when the latest version is entered in error. Settled on 30 December 2026 by the requirements track with BRD OPH-13 and conflict CON-007: the record has no current value, and an earlier version is never shown in its place. | Closed |
