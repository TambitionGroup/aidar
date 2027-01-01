# Aidar | Shared IDs and Synthetic Fixtures

AIDAR-IDS-1.0-RC9 • 1 January 2027 • Tambition Technologies Group Inc.

Public design draft • Requirements and traceability track • For reuse by the architecture, UX, development and test tracks

## 01 / Purpose and status

This file fixes the identifiers and the synthetic test data that every Aidar track shares. Use these IDs as written. Do not invent a parallel scheme.

| Item | Value |
| --- | --- |
| Design baseline | Repository TambitionGroup/aidar, branch docs/rc7-health-meetings-photos-wiki, head ede85bf8f26d721188772ea8c5f21d46859f93b4, verified 30 December 2026 |
| Governing documents | Business Requirements V1.0 RC9 (revises RC8), Acceptance Register V1.0 RC9, Migration Plan V1.0 RC3, Migration Mapping V1.0 RC2. Technical Architecture V1.0 RC6 is the RC8 baseline. The architecture track proposes Technical Architecture V1.0 RC7 with Data Design RC1 and API and MCP Contracts RC1 in draft pull request 2, read here at commit 7bf0355. |
| Functional baselines | OPH V5.0 and PAA V3.4-R10-C01 (effective). PAA R10-C02 is a candidate and a design input only. |
| Machine-readable fixtures | Aidar-Synthetic-Fixtures-v1.0-RC9.json in this folder |
| Traceability | Aidar-Baseline-Traceability-Matrix-v1.0-RC9.csv and Aidar-Baseline-Gap-and-Conflict-Register-v1.0-RC9.csv in this folder. Section 08A gives their conventions. |
| Self-check | tools/check_fixtures.py in this folder. It checks that the definitions are internally consistent. It is not a test of Aidar. |
| Execution status | NOT_RUN. No fixture has been run against any build. |

Rules of use:

1. An ID never changes its meaning and is never reused. A retired ID stays retired.
2. A new item extends its family with the next free number. Record it in the Change Summary.
3. The owner of a family is the only track that adds to it. Other tracks reference it.
4. Everything in this folder is public. It contains no real person, account, folder ID, credential, health value or text from PAA or OPH. Baseline functions are described in our own words.

## 02 / ID families at a glance

| Kind | Pattern | Example | Owner track | Defined in |
| --- | --- | --- | --- | --- |
| Business requirement | FAMILY-NN | HOME-02, TKG-06 | Requirements | Business Requirements, registry in section 03 |
| Architecture requirement | FAMILY-NN | IAM-04, RET-05 | Architecture | Technical Architecture |
| Acceptance case | AT-NN | AT-83 | Requirements | Acceptance Register. 83 active. |
| Baseline parity check | BPC-OPH-NN, BPC-PAA-NN | BPC-OPH-07 | Requirements | Acceptance Register, class BASELINE_PARITY |
| Owner journey | PWA-NN | PWA-06 | Requirements, screens by UX | Launch directive, section 05 |
| Day scene | DAY-NN | DAY-03 | Requirements | Section 05 |
| Service | SVC-NN | SVC-04 | Requirements | Section 04 |
| Morning Brief section | MB-NN | MB-11 | Requirements | BRD 08 |
| Medical report section | MR-NN | MR-09 | Requirements | BRD 15B |
| Health Profile part | HP-NN | HP-04 | Requirements | BRD 15, MED-05 |
| Baseline function | BF-OPH-NNN, BF-PAA-NNN | BF-PAA-041 | Requirements | Baseline Traceability Matrix |
| Candidate baseline function | BF-C02-NN | BF-C02-03 | Requirements | Baseline Traceability Matrix. Never effective. |
| Inherited vocabulary | VOC-NN | VOC-07 | Requirements | BRD appendix F |
| Reference parameter | PAR-NN | PAR-06 | Requirements | BRD appendix G |
| Entity type | namespace.record | life.obligation | Architecture owns the design. Requirements owns this register. | Section 06 |
| Module | MOD-name | MOD-health | Architecture | Section 07 |
| Interface | METHOD path, or MCP tool name | POST /knowledge/history, submit_event | Architecture | Technical Architecture, API and MCP Contracts RC1. Every route is under /api/v1. |
| Requirement-level surface | SUR-NAME | SUR-HEALTH-EXAM | Requirements. UX maps its screen IDs to these keys. | Section 08 |
| Screen | owned by UX | to be published by the UX track | UX | UX design documents |
| Fixture | FX-NAME | FX-NORTHWIND | Requirements | Section 09 and the JSON file |
| Fixture object | free label inside one fixture | U-A1, EVT-RENEWAL-2027 | Requirements | JSON file |
| Gap, conflict, discrepancy | GAP-NNN, CON-NNN, DIS-NNN | CON-001 | Requirements | Baseline Gap and Conflict Register |
| RC9 change | CHG-RC9-NN | CHG-RC9-04 | Requirements | Change Summary |
| Migration control | as in the plan | LOAD-03, HAND-05 | Migration | Migration Plan RC3 |
| Mapping row | MM-NNN | MM-065 | Requirements | Migration Mapping RC2. MM-001 to MM-111 keep the RC1 row order. MM-112 onward are RC2 additions. |
| Development step | as in the plan | W-06, CP-03 | Architecture | Development Plan RC1 of the architecture track |

## 03 / Business requirement families

RC8 holds 213 numbered requirements in 44 families. RC9 keeps every one with the same ID and text. GOV-01 alone shows a placeholder for the production host (CON-013), and GOV-01, ID-01, ID-02 and AI-05 are read with ID-07 (CON-011). RC9 adds 39 requirements, for 252 in all. Each addition takes the next free number of its family and sits in a block titled Added in RC9 at the end of its BRD section.

RC9 additions: GOV-05, GOV-06; ID-07, ID-08; MAIL-07; NUM-03; BRIEF-03 to BRIEF-05; LOG-02; IN-08 to IN-10; ACT-08 to ACT-11; DATE-04, DATE-05; DOM-07 to DOM-10; KNOW-06 to KNOW-08; STAT-03; TKG-06, TKG-07; CARE-04 to CARE-06; PUB-06, PUB-07; REL-05; OPH-13; RULE-04 to RULE-06. Their subjects and sources are in BRD 01B and appendix H.

| Family | BRD section | RC8 range | Subject |
| --- | --- | --- | --- |
| GOV | 01 | 01–04 | Charter and outcomes |
| ID | 02 | 01–06 | Sign-in and authority |
| AI | 03 | 01–05 | AI choice and division of work |
| ENTRY | 03A | 01–03 | Four entrances |
| HOME | 04 | 01–06 | Home |
| NUM | 04 | 01–02 | Counting contract |
| VIS | 04A–04B | 01–07 | Layout, navigation, charts |
| WID | 04C | 01–05 | Home Screen widget |
| LAUNCH | 04D | 01–04 | Today and search |
| DETAIL | 06 | 01–05 | Detail, originals, decisions |
| HUB | 07 | 01–02 | Service catalogue |
| BRIEF | 08 | 01–02 | Morning Brief |
| LOG | 08 | 01 | Daily Log |
| MEM | 08A | 01–05 | Long-term memory |
| IN | 09 | 01–07 | Intake and evidence |
| MAIL | 09A | 01–06 | Mail policies |
| BOX | 09B | 01–07 | Drive Inbox |
| MTG | 09C | 01–07 | Meetings |
| ACT | 10 | 01–07 | Actions, calendar, waiting |
| DATE | 11 | 01–03 | Dates, memberships, contacts |
| DOM | 12 | 01–06 | Domain records |
| KNOW | 13 | 01–05 | Knowledge and memory |
| STAT | 13 | 01–02 | Statistics and reviews |
| GRAPH | 13A–13B | 01–09 | Relationships and graph |
| FIND | 13C | 01–06 | Search |
| SCOPE | 13D | 01–04 | Multiple accounts |
| SKIP | 13E | 01–05 | Excluded folders |
| WIKI | 13G | 01–07 | Personal Wiki |
| TKG | 13H | 01–05 | Temporal knowledge |
| OPH | 14, B, C | 01–12 | Health intake, continuity and checks |
| MED | 15 | 01–07 | Health facts and views |
| AMI | 15A, 15C | 01–11 | Medical review |
| VISIT | 15D | 01–04 | Visit Brief |
| AHL | 15E | 01–04 | Apple Health |
| EXAM | 15F | 01–02 | Examination detail |
| CARE | 16 | 01–03 | Care outputs and finance |
| FAM | 16 | 01–04 | Family and audit |
| PUB | 17 | 01–05 | Public use and privacy |
| UX | 17 | 01 | Installation and legibility |
| REL | 18 | 01–04 | Delivery evidence and recovery |
| DATA | 19 | 01–04 | Custody and transition |
| COST | 19A | 01–05 | Cost controls |
| QA | 21 | 01 | Review limit |
| RULE | D | 01–03 | Live rules and handoff limits |

Gates G1–G6 (BRD 22) and the acceptance IDs are separate families.

Acceptance IDs: active AT-01 to AT-64, AT-66, AT-68 to AT-72, AT-76 to AT-78 and AT-82 to AT-91, which is 83 cases. Retired and never reused: AT-65, AT-67, AT-73 to AT-75 and AT-79 to AT-81.

## 04 / Services

| ID | Service | Inherited PAA domains that feed it (BRD 7.5) | OPH |
| --- | --- | --- | --- |
| SVC-01 | Morning Brief | All | Counts only |
| SVC-02 | Travel and airline rewards | Travel | — |
| SVC-03 | Banking and cards | Banking and tax, the banking sub-classes | — |
| SVC-04 | Home insurance renewal | Housing and utility | — |
| SVC-05 | Health and family | Health, family | All OPH V5.0 functions |
| SVC-06 | Vehicle and transport | Vehicle | — |
| SVC-07 | Shopping and memberships | Shopping | — |
| SVC-08 | Home and utilities | Housing and utility | — |
| SVC-09 | Government services | Legal and immigration. Banking and tax, the personal tax authority sub-class. Personal, for identity documents | — |
| SVC-10 | Education and family | Child education, family | — |
| SVC-11 | Balnexa | Banking and tax, personal handoff lists | Health expenses stay in SVC-05 |
| SVC-12 | TaxFinanceAI | Banking and tax, the corporate and sales tax sub-class. Company | — |
| SVC-13 | Cloud documents | Every filed original, whatever its domain | Originals by reference only |

The twelve inherited domains are banking and tax, vehicle, shopping, housing and utility, child education, health, family, personal, travel, work, company, and legal and immigration. Two of these labels are private in the reference profile and appear here under generic names. Work and personal records that fit no service stay visible in agenda, actions, cases and search (BRD DOM-07). A service is a view. It never owns a second copy of a record. The machine-readable catalogue is Aidar-Service-Catalogue-v1.0-RC9.csv.

## 05 / Journeys and day scenes

| ID | Journey | Acceptance cases |
| --- | --- | --- |
| PWA-01 | First opening of the day | AT-03, AT-31, AT-57, AT-63, AT-87 |
| PWA-02 | Counts, changes and trust | AT-03, AT-10 to AT-12, AT-24, AT-32 |
| PWA-03 | Work and daily life | AT-06 to AT-08, AT-13, AT-70 to AT-72, AT-87 to AT-89 |
| PWA-04 | All services and specialist apps | AT-04, AT-14, AT-32 |
| PWA-05 | Private documents and knowledge | AT-04, AT-15, AT-26 to AT-28, AT-35 to AT-38, AT-52 to AT-57, AT-59, AT-76, AT-77, AT-83, AT-84, AT-86, AT-90 |
| PWA-06 | Every OPH examination, in both directions | AT-17, AT-78 |
| PWA-07 | Health continuity and privacy | AT-16 to AT-18, AT-25, AT-27, AT-39 to AT-44, AT-49, AT-50, AT-60, AT-66, AT-68, AT-69 |
| PWA-08 | Cross-client continuation and failure | AT-05, AT-06, AT-51, AT-58, AT-85 |
| PWA-09 | Physical devices, accessibility and widget | AT-01, AT-19, AT-25, AT-31, AT-33, AT-34 |
| OPS | Proved by technical or operational evidence, not by walking a journey | AT-09, AT-20 to AT-23, AT-29, AT-30, AT-45 to AT-48, AT-61, AT-62, AT-82 |
| ALL | Negative control that applies to every journey | AT-02 |

| ID | Moment | Owner's question |
| --- | --- | --- |
| DAY-01 | Morning | What needs attention first? |
| DAY-02 | During work | What changed while I was away? |
| DAY-03 | Before and after a meeting | What did we agree, and what changed? |
| DAY-04 | Midday | Do I need to act on this renewal? |
| DAY-05 | Afternoon | What changed in my latest examination? |
| DAY-06 | Evening | What remains unfinished? |
| DAY-07 | Next morning | What carried forward? |

The crosswalk is this track's assignment, read from the journey texts of the launch file and the required evidence of each case. The seven day scenes are walked by AT-64 and AT-91. The same crosswalk is the Journeys_and_Scenes column of the Acceptance Register RC9, where the 58 baseline parity checks carry the value PARITY.

## 06 / Entity types

An entity ID is the logical name namespace.record. The architecture track owns tables, keys and columns. This register only fixes the names that requirements, mapping, tests and fixtures use. Status values: TA (named in Technical Architecture RC6), MAP (bound to a row of the Migration Mapping), CONFIRMED (first proposed here, confirmed by Data Design RC1), ARCH (registered by the architecture track in Data Design RC1), PROVISIONAL (needed by a requirement, proposed by this track, not yet in the data design).

### access

| Entity ID | Meaning | Status |
| --- | --- | --- |
| access.account, access.identity | Provider sign-in identity. Issuer and subject, never email. | TA 05 |
| access.tenant, access.membership | Private workspace and who belongs to it | TA 05 |
| access.subject | A person records are about. Never a login. | TA 05 |
| access.grant | Who may see or do what, for which subject, period and record type | TA 05 |
| access.session | Server-side session | TA 05 |
| access.connector, access.consent_event | Connected provider and its consent history | TA 05 |
| access.widget_grant | Read-only display grant for the Home Screen widget | CONFIRMED, TA 15B |
| access.device_binding | Paired iPhone Shortcut uploader | CONFIRMED, TA 13E |
| access.client_grant | One authorization of one external AI client by one user | ARCH |
| access.writer_role | The one client that writes for one function of an account, chosen by the person, or taken by a newly connected client when the function has none | ARCH, TA MCP-03, ENTRY-02, ENTRY-03 |
| access.operator_task | The external task of a person that a press on a mail button starts, with its encrypted token. One for each account, never exported | ARCH, MAIL-07 |
| access.export_request, access.closure_request | State of a personal export and of an account closure | ARCH, PUB-02 |

### source

| Entity ID | Meaning | Status |
| --- | --- | --- |
| source.connection, source.drive_binding, source.scope_rule | Account registry, selected roots and exclusions | TA 10A |
| source.folder_binding | Inbox and knowledge folder bindings | TA 05, MAP |
| source.drive_item, source.item_revision | File identity and revision, kept apart | TA 05, MAP |
| source.evidence, source.locator | Supporting source of a fact and its page or position | TA 05 |
| source.intake | One intake item and its state | TA 05, MAP |
| source.coverage | Verified-through point and gaps per source | TA 05 |
| source.source_event | Provider message or notice bound to a business event | TA 05, MAP |
| source.projection_source, source.scan_checkpoint | Dependency and scan progress | TA 10A |
| source.meeting_revision | One revision of an authorized meeting note | CONFIRMED, TA 08B |
| source.meeting_binding | Authorized meeting workspace, folder or note scope, with its epoch | ARCH, TA 08B |
| source.filing | One filed document revision: classification, document date, service, counterparty and an optional business event | ARCH. Replaces the source.record name this track first proposed (GAP-009) |
| source.read_request | One press on a mail button and what became of it | ARCH, MAIL-07 |

### life

| Entity ID | Meaning | Status |
| --- | --- | --- |
| life.event, life.event_version | Business event and its versions | TA 05, MAP |
| life.obligation | One open item per verified obligation | TA 05, MAP |
| life.reminder | Dated reminder with lead-time state | TA 05, MAP |
| life.proposal | Proposed appointment or external change awaiting a decision | TA 05 |
| life.proposal_revision, life.proposal_item, life.proposal_decision | Immutable revisions of a proposal, the items of a list, and every decision on them | ARCH, ACT-04, ACT-09, ACT-11 |
| life.effect_check | A read at the provider that says whether an unconfirmed change was written | ARCH, ACT-04 |
| life.external_target, life.effect | Bound provider object and each attempted effect | TA 05, MAP |
| life.membership_plan, life.offer, life.reward_statement | Memberships, offers, points statements and expiry lots | TA 05, MAP |
| life.contract, life.invoice | Contracts and receivables | TA 05, MAP |
| life.contact, life.household | Contacts, school and household administration | TA 05, MAP |
| life.vehicle, life.trip, life.expense, life.maintenance | Vehicle records | TA 05, MAP |
| life.meeting_claim | Reviewed claim from a meeting note: decision or action. Holds the review state. | CONFIRMED, TA 08B |
| life.vehicle_notice | Vehicle notice history by vehicle, component or event, with status, threshold and source revision | CONFIRMED, DOM-09 |
| life.urgent_notice, life.urgent_notice_event | A notice that a source marked as urgent, and its append-only history | ARCH, MED-07, DOM-09, AMI-06 |
| life.claim_decision | Every answer to a meeting claim, with deferral and undo | ARCH, MTG-07 |
| life.odometer_reading | One dated reading of one vehicle with its evidence | ARCH, DOM-08 |
| life.record_version | Every version of an entered deadline, expense or odometer reading, with its correction or withdrawal | ARCH, LOG-02, DATE-01, DOM-08 |

### health

| Entity ID | Meaning | Status |
| --- | --- | --- |
| health.subject_attributes, health.encounters, health.conditions, health.observations, health.allergies_intolerances, health.procedures, health.immunizations, health.medical_devices, health.assessments | Clinical records | MAP |
| health.diagnostic_reports, health.lab_results | Diagnostic records | MAP |
| health.medications, health.prescriptions, health.dispensations, health.medication_use | Medication stages | MAP |
| health.providers, health.organizations, health.affiliations, health.contacts, health.care_plans, health.orders_referrals, health.appointments, health.appointment_events, health.inbound_messages, health.tasks | Care records | MAP |
| health.dental_tooth_register, health.dental_findings, health.dental_treatment_events, health.dental_expense_links, health.vision_measurements, health.rehab_sessions | Dental and specialty | MAP |
| health.benefits, health.claims, health.coverage_plans, health.expenses, health.payments, health.tax_claim_selections | Health finance | MAP |
| health.record_links, health.label_equivalence | Evidence links and label equivalence | MAP |
| health.historical_evidence | Read-only earlier evidence register | MAP |
| health.examination, health.report_revision, health.panel | Examination, report revision and panel for row-level access | CONFIRMED, TA 13F |
| health.health_sample, health.health_period | Apple Health samples and period snapshots | TA 13E |
| health.sync_slot, health.health_batch | Expected upload slots of a device binding. One accepted, duplicate, held or rejected upload batch. | ARCH, TA 13E |
| health.absence_statement | A dated statement by a person or a source that nothing is known in one field | ARCH, OPH-12, VISIT-02 |
| health.topic, health.topic_page, health.question_sheet | A tracking topic with merge and stop, and the editions of its page. A question sheet with the person's own items | ARCH, CARE-04, CARE-05 |
| health.tracked_test | A test that a person added to the tracked ones | ARCH, OPH-10 |
| health.report_edition | A kept edition of a health report, a summary, a translation or a combined review, with the records it used | ARCH, CARE-01, CARE-04 |
| health.family_exclusion | What a member keeps out of the shared family record. Private to that member | ARCH, FAM-02 |
| health.interaction_check | A dated check of the medicines of one person that somebody else made against a named source. Aidar records it and never makes one | ARCH, MED-03, AMI-10 |
| health.review, health.review_result | Medical review job and its returned sections, one row per MR section | CONFIRMED, TA 13A–13B |

### family

| Entity ID | Meaning | Status |
| --- | --- | --- |
| family.shared_space, family.visibility | One shared family space and its effective access | TA 05 |
| family.join_link | A link for one use with which one person enters a family space | ARCH, FAM-01 |
| family.family_members | People in the shared summary | MAP |
| family.family_relationships | Directed relationships | MAP |
| family.family_medical_history | Family-relevant conditions | MAP |
| family.family_change_log | Corrections, merges and writer instance | MAP |

### knowledge

| Entity ID | Meaning | Status |
| --- | --- | --- |
| knowledge.node, knowledge.node_version | Entity and its two-clock versions | TA 05, 14B |
| knowledge.typed_edge, knowledge.edge_version, knowledge.edge_basis | Relationship, its two-clock versions and its basis | TA 05, 14B |
| knowledge.decision | Reviewed decision with its own state | TA 05 |
| knowledge.case, knowledge.case_link | Longitudinal case and its ordered evidence | TA 05, 16A, MAP |
| knowledge.important_memory, knowledge.experience, knowledge.memory_entry | Important memory, reusable lesson, recall entry | TA 05, 16A, MAP |
| knowledge.issue | Knowledge Health issue | TA 14B |
| knowledge.search_document, knowledge.vector | Disposable search projections | TA 05, 14B |
| knowledge.suppression | Minimal record of a rejection or forget | TA 16A |
| knowledge.pin | A record that one account keeps at the top of its own lists | ARCH, MEM-04 |
| knowledge.wiki_subject, knowledge.wiki_authored_section, knowledge.wiki_evidence | Personal Wiki | TA 14C |

### report and ops

| Entity ID | Meaning | Status |
| --- | --- | --- |
| report.brief, report.brief_section, report.delivery | One edition per person and local date, its 12 sections and delivery evidence | TA 05, MAP |
| report.daily_log | Material change entry. TA 16A alias: log_event. | TA 05, MAP |
| report.projection, report.projection_history | Rebuildable statistics and their refresh history | TA 05, MAP |
| report.profile, report.timeline, report.health_trends, report.emergency_card, report.health_report, report.visit_prep, report.expense_summary, report.topics_and_translations, report.family_tree, report.family_history_summary | Health and family views rebuilt from facts | MAP |
| report.dashboard, report.event_index, report.vehicle_totals, report.vehicle_view, report.h_membership_subscription, report.h_offers, report.l_dates, report.l_points, report.m_contracts, report.m_receivables, report.m_contacts, report.m_family | Statistics views rebuilt from facts. The view names follow the Migration Mapping. | MAP |
| report.monitor_result | One dated observation of an active monitor or a web source | CONFIRMED, DOM-06, DOM-10 |
| report.period_summary | Weekly, monthly, yearly and March review summaries derived from daily originals | CONFIRMED, STAT-03 |
| report.notes_export | Rebuildable linked notes, each labelled a derived copy | CONFIRMED, KNOW-05 |
| report.kept_edition | A kept report about a vehicle, a service or a case, or a kept analysis. Never about health | ARCH, KNOW-06, STAT-01 |
| report.trip_summary, report.vehicle_dashboard | Derived trip totals per vehicle and period, and the derived vehicle dashboard | CONFIRMED, DOM-02 |
| ops.rules, ops.local_rules, ops.config, ops.version_history, ops.permission_history | Live rules, member rules, settings and their history | TA 05, MAP |
| ops.run | Identity of every run in every domain | TA 05, MAP |
| ops.run_log | Health processing detail of a run. One row per health run under the same run. | MAP |
| ops.source_ledger, ops.issues | Health source ledger and issues | MAP |
| ops.receipt, ops.job, ops.outbox, ops.exception, ops.audit_event | Receipts, jobs, exceptions and audit | TA 05 |
| ops.usage_bucket, ops.capability | Internal usage ledger. One row of the capability register (BRD COST-05). | ARCH |

Naming decisions. The architecture track settled these in Data Design RC1. They are recorded in the Gap and Conflict Register:

- Family records use the Migration Mapping names. The TA RC6 names participant, relationship, history_summary and change_log are retired (DIS-003).
- ops.run and ops.run_log both stay. Inherited PAA run history loads into ops.run. Inherited OPH run history loads one ops.run row and one ops.run_log row (DIS-004).
- A filed-evidence index row becomes source.drive_item, source.item_revision and source.filing. It becomes life.event only for a verified occurrence. Cloud documents reads source.filing (GAP-009).
- Six names added with the matrix are CONFIRMED in Data Design RC1 section 02: life.vehicle_notice, report.monitor_result, report.period_summary, report.notes_export, report.trip_summary and report.vehicle_dashboard (GAP-017).
- Twenty-five names of Data Design RC1 section 02 at commit 7bf0355 are registered here with status ARCH. They hold urgent notices, statements that nothing is known, proposal revisions, entered records, account requests, interaction checks, tracked tests, the page of a topic, the editions of a report, what is kept out of the family record, the writer of a function, a kept report or analysis outside health, a pin, the two records behind a mail button, and the link into a family space. knowledge.pin has no matrix row, because it comes from BRD MEM-04 and not from a baseline. health.interaction_check serves the RC8 case AT-44 and has no matrix row, because no baseline function in the matrix names such a check. No earlier name changed its meaning.
- The MCP tool record_statement and its scope aidar.statements.write are named here as in API and MCP Contracts RC1 sections 06 and 07. The tool writes report.daily_log and needs no name of its own in this section (KNOW-06, MEM-01, PAR-42). The tool propose_entry has the same scope, and so has memory_propose for what a person says. It writes life.proposal, and the record that follows an approval has its own name above (GAP-020). The scope aidar.family.read lets search_records return the shared family record of one named space. No tool writes with it. The tool claim_mail_read gives a run the open request of its person (MAIL-07). The access list is the setting ALLOWED_USERS and no entity (ID-07).

## 07 / Modules

Module IDs follow the domain list in TA 03. Use them in the Module column of the Traceability Matrix.

MOD-identity, MOD-sources, MOD-inbox, MOD-activity, MOD-tasks, MOD-health, MOD-family, MOD-knowledge, MOD-reporting, MOD-rules, MOD-integrations, MOD-audit, plus MOD-web (apps/web), MOD-api (apps/api), MOD-worker (apps/worker), MOD-widget (integrations/scriptable) and MOD-migration (ops and migration).

## 08 / Requirement-level surfaces

The UX track owns screens, navigation and layout. These keys name what the requirements need to exist, so that the matrix and the tests can point at a surface before screen IDs are published. The UX track maps each of its screen IDs to one or more keys.

| Key | Surface required by the BRD | Main requirements |
| --- | --- | --- |
| SUR-SIGNIN | Public page with product mark and the two sign-in choices. For an account that is not on the access list: that it is not listed, and its own entry to copy | ID-01, ID-07, ID-08, LAUNCH head note |
| SUR-HOME | Today: scope, date, freshness, counts, next decision, brief, changes, agenda, deadlines, service summaries, the mail buttons with their last result, and for the Owner the notice on the client secret | HOME-01 to HOME-06, NUM-01 to NUM-03, MAIL-07, ID-08 |
| SUR-ATTENTION | The exact filtered set behind one count | NUM-01, DETAIL-01 |
| SUR-WORKSPACE | Search results and evidence map around one case | LAUNCH-01 to LAUNCH-04 |
| SUR-DETAIL | Level two: record, versions, decisions, evidence panel, original | DETAIL-01 to DETAIL-05 |
| SUR-BRIEF | Morning Brief original, 12 sections, delivery and Watch | BRIEF-01 to BRIEF-05 |
| SUR-LOG | Daily Log across dates, heatmap, changes since cutoff | LOG-01, LOG-02, MEM-01 to MEM-05 |
| SUR-TASKS, SUR-AGENDA | Tasks and deadlines; today and next seven days | ACT-01 to ACT-09, DATE-01 |
| SUR-PROPOSALS | Proposed appointments and external changes awaiting a decision | ACT-04 to ACT-07, ACT-10, ACT-11 |
| SUR-INBOX | Inbox, Upload, Open Drive Inbox, intake states | BOX-01 to BOX-07 |
| SUR-SVC-01 to SUR-SVC-13 | One per service, each with Dashboard, Graph, Timeline and Detail views | HUB-01, HUB-02, VIS-03 |
| SUR-GRAPH | Cross-drive graph with accessible list | GRAPH-05 to GRAPH-09 |
| SUR-KNOW-HEALTH | Knowledge Health: coverage, ambiguous pairs, missing evidence | FIND-05 |
| SUR-WIKI, SUR-WIKI-INDEX | Wiki page and its searchable index | WIKI-01 to WIKI-07 |
| SUR-HISTORY | Current, Effective on, As known then | TKG-02, TKG-03, FIND-03 |
| SUR-MEETING-BRIEF, SUR-MEETING-REVIEW | Prepare meeting; review claims after the meeting | MTG-05 to MTG-07 |
| SUR-HEALTH-HOME | Health overview for the selected authorized person | OPH-01, MED-07 |
| SUR-HEALTH-PROFILE, SUR-HEALTH-TIMELINE, SUR-HEALTH-TRENDS | Eleven-part Profile, timeline, trends | MED-05, MED-06 |
| SUR-HEALTH-EXAM, SUR-HEALTH-RESULT-HISTORY | One examination with every row; history of one result | EXAM-01, EXAM-02 |
| SUR-HEALTH-MEDS, SUR-HEALTH-DUE, SUR-HEALTH-CARD | Medicines by stage, due list, emergency card | MED-03, CARE-01, CARE-02 |
| SUR-HEALTH-EXPENSES | Coverage, invoices, claims, payments | CARE-03 |
| SUR-HEALTH-INTAKE | Health intake states, issues and questions | OPH-02 to OPH-06, OPH-09, OPH-12 |
| SUR-HEALTH-SUMMARIES | Topics, specialty and portable summaries, translations, source index, dated reports, question sheet | CARE-01, CARE-04, CARE-05 |
| SUR-VISIT-BRIEF | One-tap factual Visit Brief with print and PDF | VISIT-01 to VISIT-04 |
| SUR-AMI | Gated medical review and its 12 sections | AMI-01 to AMI-11 |
| SUR-HEALTH-SYNC | Apple Health sync status and gaps | AHL-01 to AHL-04 |
| SUR-FAMILY | Family Tree and History Summary within the shared space. Create, join, share and leave a space | FAM-01 to FAM-03 |
| SUR-STATS | Statistics, comparisons and periodic reviews | STAT-01 to STAT-03 |
| SUR-MONITORS | Product and market monitors: each value against its limits, over the mornings | DOM-06, DOM-10, HOME-04 |
| SUR-SOURCES | Accounts, scope, exclusions, coverage, mail and operator status, the set-up of the task that a mail button starts, and for each AI client the switches for entries that count at once | SCOPE-01 to SCOPE-04, SKIP-01 to SKIP-05, IN-02, MAIL-07, KNOW-08 |
| SUR-RULES | Live rules, paused functions, capability register | RULE-01, RULE-04 to RULE-06, ACT-07, COST-05 |
| SUR-ACTIVITY | Runs, receipts, exceptions, audit | REL-03, FAM-04 |
| SUR-SETTINGS | Language, zone, theme, density, privacy, retention, closure | PUB-01, PUB-02, VIS-01 |
| SUR-WIDGET | Home Screen widget in three sizes | WID-01 to WID-05 |
| SUR-CLIENT | Conversational client or Aidar AI Project through the shared contracts | ENTRY-01 to ENTRY-03 |
| SUR-ALLOW-CLIENT | Allow an external AI client: who asks, what it may read and write, and health apart | ENTRY-01 to ENTRY-03, ID-04, ID-05, SCOPE-02 |

## 08A / Traceability conventions

The Baseline Traceability Matrix has one row per baseline function. A function is described in our own words and cited by baseline document number and section.

| Column | Content |
| --- | --- |
| BF_ID, Baseline, Area | Row ID, the baseline it comes from and the functional area |
| Baseline_Function, Baseline_Ref | What the baseline does, and where it says so |
| Requirement_IDs, RC9_Additions | Every requirement that carries the function, and which of them RC9 added |
| Module, Data_Structure | Module IDs of section 07 and entity IDs of section 06 |
| Interface, Interface_Basis | Route or MCP tool, and where the name comes from |
| Surface | Surface keys of section 08. The UX Screen Catalogue RC1 section 04 maps every key to its screen IDs (GAP-016). |
| Tests, Fixtures | Acceptance cases, baseline parity checks and fixture IDs |
| Coverage, Gap_Conflict_IDs, Notes | Coverage value, register items and remarks |

| Coverage | Meaning |
| --- | --- |
| COVERED | RC8 already requires the function |
| COVERED_RC9 | Required once the RC9 additions are counted. A row that cites an RC9 addition is never plain COVERED. |
| CHANGED | Kept, with a deliberate change of form recorded as a discrepancy or a conflict |
| CONFLICT | Sources conflict. The higher source is applied and the function is kept. |
| GAP | No requirement, transfer rule or interface existed. Recorded as a gap. |
| OUT_OF_SCOPE | Outside Aidar by an existing boundary |
| CANDIDATE | Exists only in the PAA R10-C02 candidate. Conditional under RULE-06. Never parity evidence. |

| Interface_Basis | Meaning |
| --- | --- |
| TA_RC6 | The route or tool is named in Technical Architecture RC6 |
| ARCH_RC1 | Named only in the architecture track's draft (Technical Architecture RC7, API and MCP Contracts RC1) |
| ARCH_RC1_BY_SURFACE | TA RC6 named none. The row takes the route that API and MCP Contracts RC1 gives for its surface key. Section 05A of that file gives the fields the route returns (GAP-007). |
| RULE_OR_STORAGE | A storage or governance rule. It has no interface and is tested through its records. |
| TO_DEFINE | No interface can be named yet |

Register statuses: RESOLVED_IN_RC9, BY_DESIGN, FOR_ARCHITECTURE, FOR_UX, NEEDS_PRIVATE_SOURCE, OPEN (closed at the migration step), OWNER_AT_GATE (an Owner decision at the end of stage 1), OWNER_LATER (an Owner decision that is not needed before development) and NEXT_VERSION (logged for the next version). Coverage and test status are different things. Every test is NOT_RUN.

The Acceptance Register RC9 keeps the twelve RC8 columns, with every value of the 83 RC8 cases unchanged, and appends these columns on the right.

| Column | Content |
| --- | --- |
| Case_Class, Origin | ACCEPTANCE or BASELINE_PARITY, and the release that introduced the case |
| Journeys_and_Scenes | Journeys and day scenes of section 05. OPS, ALL and PARITY are explained there. |
| Requirements_In_Cited_Sections | RC8 requirement IDs found in the BRD sections the case cites. Derived mechanically. A range across two section numbers means the main sections and its two ends. |
| RC9_Additions_Proved | RC9 requirement additions this case proves. Every addition except GOV-05 and GOV-06 has at least one case. GOV-05 is proved by the traceability self-check and the independent design review, GOV-06 by the report at each gate. |
| RC9_Evidence_Addendum | Evidence RC9 adds to an RC8 case without changing its RC8 text. Used by AT-01 to AT-03, AT-17, AT-21, AT-23 and AT-90. |
| Baseline_Functions | Matrix rows whose Tests column names the case |
| Fixtures, Fixtures_On_Matrix_Rows | Fixtures that list the case in section 09, then other fixtures named on the matrix rows of the case |
| Increment_Arch_Draft, Steps_Arch_Draft | Increment and steps from the architecture track's Migration, Recovery and Test Approach RC1, section 08, as read at commit 7bf0355 |
| Evidence_Class_Named_In_Case | An evidence class only where the case text itself names one. Blank means none is named, and the evidence classes of that plan apply when the case is run. |
| RC8_Enhancement | The RC8 enhancement that the case proves: Graphiti temporal knowledge, Personal Wiki or Granola meetings. Filled for the fifteen cases the launch directive names: AT-36, AT-70 to AT-72, AT-76, AT-77 and AT-83 to AT-91. AT-91 covers all three. Its text names the meeting and the Wiki history, and the two-clock model is exercised through that history, which is this track's reading. |

## 09 / Synthetic fixtures

All values are invented. The JSON file is the binding definition. EXACT fixtures carry binding expected answers. OUTLINE fixtures carry binding ingredients and assertions, and the owning track adds rows under the reserved IDs.

| ID | Content | Level | Main cases |
| --- | --- | --- | --- |
| FX-TENANTS | Two unrelated households with similar display names, people, family spaces and source aliases. One access list with five malformed entries, who gets in, what a removal does, and the days of the notice on the client secret | EXACT | AT-01, AT-02, AT-18, AT-52 |
| FX-HOME-0412 | BRD section 05, Monday 12 April 2027 08:35. Items A to E, 7 memberships, 5 distinct items, agenda, widget payloads | EXACT | AT-03, AT-63 |
| FX-RENEWAL | One home insurance renewal across mail, Google Drive and OneDrive, with a rejected false link and a same-name file in another household | EXACT | AT-04, AT-15, AT-26, AT-37, AT-51, AT-57 |
| FX-NORTHWIND | Two-clock fixture of BRD 13H with versions, intervals, boundary queries and the revocation variants | EXACT | AT-83, AT-36, AT-90 |
| FX-MORNING-SEED | Seeded morning with answer key, quiet day, first-time user | EXACT | AT-63, PWA-01 |
| FX-DAY-0212 | Seven connected scenes from Friday morning to Saturday morning | EXACT | AT-64, AT-91 |
| FX-EXAM | Two same-day examinations, four panels, preliminary, final and corrected revisions, limit, missing, qualitative and text results, second laboratory, another person | EXACT | AT-78, AT-17, AT-49 |
| FX-FIRST-SLICE | Which fixtures the first build loads together | EXACT | Launch slice |
| FX-WIDGET | Widget payload rules | EXACT | AT-33, AT-34 |
| FX-MEETING | One authorized Granola folder with a window and an epoch. Two eligible notes, one of them with three revisions and four claims, one note in a restricted folder, one note before the window, a manual summary, a follow-up message, and five failure modes | OUTLINE | AT-70 to AT-72, AT-87 to AT-89 |
| FX-WIKI | Wiki views of one project at the two clocks, two people who share a name, one trip with a past and a current decision, an authored section with two revisions, aliases, a pin, five identity events and a withheld source | OUTLINE | AT-76, AT-77, AT-86 |
| FX-TWO-CLOCK-CONFLICT | Two corrections of one single-valued fact against the same version. One commits, the other is refused as a stale version and is committed after a new review. Versions and queries with expected answers. A reverse-order case with one unknown effective date, and a replay across clients | EXACT | AT-36, AT-84, AT-85 |
| FX-OPH-INTAKE | Ten intake files, one per inherited outcome, with the expected status, ledger result and open issues. Six health statements from two AI clients with the sources and records that their confirmation gives | EXACT | AT-16, AT-30, BPC-OPH-01 to BPC-OPH-05, BPC-OPH-16, BPC-OPH-20 to BPC-OPH-23 |
| FX-HEALTH-CALC | Medicine run-out estimates, the health invoice balance and the current-row rule, with expected values. Health expenses of three invoices: receipts by patient and insurer, claims, benefits, service and payment year, tax choices, and four refund cases with the receipts from patient and insurer | EXACT | AT-17, BPC-OPH-06, BPC-OPH-08, BPC-OPH-10, BPC-OPH-17 |
| FX-FAMILY | One shared family space of five invented member rows with directed relationships, a confirmed merge, a correction, a withdrawn row and a revoked row | OUTLINE | AT-18, AT-27, AT-43, AT-60, BPC-OPH-18, BPC-OPH-19 |
| FX-AHL | One device binding with two daily slots, one week with a missed slot, the slot table across both clock changes of 2027, and twelve batches: first upload, replay, correction, phone and watch overlap, empty read, measured zero, recovery, a held sample, a revoked pairing, sleep across the clock change, a duplicate workout, and a snapshot beside samples | OUTLINE | AT-66, AT-68, AT-69 |
| FX-MAIL | One synthetic mail day of thirteen messages across inbox, junk and sent with one disposition each, a prior backlog, Gmail notifications that repeat, reorder and go missing, and the fifteen Outlook slots across a clock change. The mail buttons: who sees them, and fourteen cases of a press with the starts, the state and what is counted | OUTLINE | AT-12, AT-21 to AT-24, BPC-PAA-02, BPC-PAA-03, BPC-PAA-33 |
| FX-DUPLICATE | Ten duplicate and conflict pairs across mail, uploads, drives, households, people and assistants, and one interrupted run, with the expected link, revision or question | OUTLINE | AT-06 to AT-08, AT-28, BPC-PAA-06 |
| FX-FINVEH | One month of vehicle and money evidence with a hold, a transfer, a linked fee and rebate, a partial receipt, a quote and an unverified row. Expected totals. A variant with an expense that was entered without a receipt | EXACT | AT-14, BPC-PAA-26 to BPC-PAA-29 |
| FX-DATES | Fifteen dated rows, one settled and one that enters reminder status later, and seven derived checks, one per inherited date type, with the expected reminder dates, lead windows and flags, and four task and agenda cases | EXACT | AT-13, AT-14, BPC-OPH-15, BPC-PAA-14, BPC-PAA-15, BPC-PAA-18 to BPC-PAA-23 |
| FX-SCOPE | Four drive accounts with selected folders, exclusions, an Inbox with indexing off and a new connection, and twelve items that test denial, moves, disconnection, restore, colliding item IDs and a denied Inbox | OUTLINE | AT-52 to AT-56, BPC-PAA-32 |
| FX-SEARCH-SET | Sixteen invented records in two households and two languages with an answer key for nine queries, two of them time-qualified | OUTLINE | AT-35 to AT-37, AT-57 |
| FX-AMI | One medical review request over FX-EXAM with the twelve sections, three modes with the dual review variants, population fit, the review states and ten events | OUTLINE | AT-39 to AT-44 |
| FX-PAA-PARITY | Small sets for the parity checks no other fixture carries: records index, masking, run stages and end states, effects, the review calendar of 2027, live rules, monitors with two exact sets of limit-alert cases, and expected statistics | OUTLINE | AT-20, AT-29, BPC-PAA-04, BPC-PAA-07 to BPC-PAA-10, BPC-PAA-13, BPC-PAA-16, BPC-PAA-24, BPC-PAA-25, BPC-PAA-30, BPC-PAA-31 |
| FX-URGENT | Two source-marked urgent notices and one item that could not be filed, added to the morning of FX-HOME-0412, and a third notice for the order. Seven scenes with what is open, what the caller sees, counts, sets and order, another account that sees nothing, ten cases that do or do not raise a notice, eight closing cases, one notice over three report revisions, and eighteen cases for the line of an item that was not filed | EXACT | AT-17, AT-44, BPC-OPH-21, BPC-PAA-27 |
| FX-FIELD-STATE | Fourteen cases for the six states of a health field, with dated statements that nothing is known, lost sources and withdrawn rows, and one emergency card with a state in every field | EXACT | AT-17, AT-49, AT-50, BPC-OPH-13, BPC-OPH-14 |
| FX-CLIENT-ALLOW | One access request of an external AI client: what the page shows, twelve answers with the access each one gives, six ways to identify a client, six receiving addresses, more access with and without carrying the present access over, five special views, and sixteen entries from a conversation with the switches that let some of them count at once | EXACT | AT-51, BPC-OPH-16, BPC-PAA-24 |

### The two-clock fixture in one table

Entity: Northwind project. Predicate: weekly review day, single-valued. Zone America/Toronto, UTC−05:00 in February 2027.

| Version | Value | Effective interval | Knowledge interval | Support |
| --- | --- | --- | --- | --- |
| NW-V1 | Friday | from 1 Feb, open | 1 Feb 09:00 to 12 Feb 16:20 | User statement NW-S1 |
| NW-V2 | Friday | 1 Feb to 8 Feb | from 12 Feb 16:20, current | NW-S1 |
| NW-V3 | Monday | from 8 Feb, open | from 12 Feb 16:20, current | Meeting note revision NW-S2, decision NW-D1 |

Starts are inclusive and ends are exclusive on both clocks. The BRD fixes the dates. The times 09:00 and 16:20 are set by this fixture.

| Effective at | Known at | Expected | Version | Origin |
| --- | --- | --- | --- | --- |
| 9 Feb 12:00 | 11 Feb 12:00 | Friday | NW-V1 | BRD 13H |
| 9 Feb 12:00 | 13 Feb 12:00 | Monday | NW-V3 | BRD 13H |
| 5 Feb 12:00 | 13 Feb 12:00 | Friday | NW-V2 | BRD 13H |
| 8 Feb 00:00 | 13 Feb 12:00 | Monday | NW-V3 | Boundary, inclusive start |
| 7 Feb 23:59:59 | 13 Feb 12:00 | Friday | NW-V2 | Boundary, exclusive end |
| 9 Feb 12:00 | 12 Feb 12:00 | Friday | NW-V1 | Before the transaction |
| 9 Feb 12:00 | 12 Feb 16:20:00 | Monday | NW-V3 | Boundary, inclusive recording |
| 31 Jan 12:00 | 13 Feb 12:00 | Not recorded | — | Before the first record |

Side effects that must hold: the frozen briefs are unchanged, no calendar occurrence moves, exactly one separate calendar proposal exists and is not approved, no task is created by the confirmation, and one decision is recorded.

After the note is revoked with no independent support, all three BRD queries return Friday and nothing reveals that a correction existed (BRD TKG-06, added in RC9). With independent mail evidence, Monday survives on that evidence alone.

Status: NOT_RUN. No implementation exists on the design branch.

### The Home example in one table

| Bucket | Count | Items |
| --- | --- | --- |
| Needs attention | 5 | A, B, C, D, E |
| Overdue | 1 | A |
| Due today | 2 | B, C |
| Waiting on others | 2 | A, D |
| Approval needed | 2 | B, E |
| Active reminders | 3 | A, B, C |
| Agenda today | 4 | 07:30, 11:30, 14:00, 16:30 |
| Pending writeback | 1 | E |
| Processing failures | 0 | — |

Overdue, due today, waiting and approval hold 7 memberships and 5 distinct items. The attention total is the distinct union, never the sum.

## 10 / What each track takes from here

| Track | Use |
| --- | --- |
| Architecture and capability | Entity IDs in section 06, module IDs in section 07, the interval rules and versions of FX-NORTHWIND, the wire sample tied to FX-RENEWAL, the Interface_Basis column of the matrix, and the items marked FOR_ARCHITECTURE in the Gap and Conflict Register |
| iPhone UX | Surface keys in section 08, journeys and scenes in section 05, the answer keys of FX-HOME-0412, FX-MORNING-SEED and FX-DAY-0212, and GAP-016, DIS-026 and CON-008 |
| Development | The JSON file as seed input. Internal UUIDs are generated by the build. Fixture object IDs are labels. |
| Independent test | Expected answers and fail conditions. Record every run privately with status NOT_RUN, BLOCKED, FAILED or PASSED. |
