# Aidar | Shared IDs and Synthetic Fixtures

AIDAR-IDS-1.0-RC9 • 30 December 2026 • Tambition Technologies Group Inc.

Public design draft • Requirements and traceability track • For reuse by the architecture, UX, development and test tracks

## 01 / Purpose and status

This file fixes the identifiers and the synthetic test data that every Aidar track shares. Use these IDs as written. Do not invent a parallel scheme.

| Item | Value |
| --- | --- |
| Design baseline | Repository TambitionGroup/aidar, branch docs/rc7-health-meetings-photos-wiki, head ede85bf8f26d721188772ea8c5f21d46859f93b4, verified 30 December 2026 |
| Governing documents | Business Requirements V1.0 RC9 (revises RC8), Technical Architecture V1.0 RC6, Acceptance Register V1.0 RC9, Migration Plan V1.0 RC3, Migration Mapping V1.0 RC2 |
| Functional baselines | OPH V5.0 and PAA V3.4-R10-C01 (effective). PAA R10-C02 is a candidate and a design input only. |
| Machine-readable fixtures | Aidar-Synthetic-Fixtures-v1.0-RC9.json in this folder |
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
| Entity type | namespace.record | life.obligation | Architecture owns the design. Requirements owns this register. | Section 06 |
| Module | MOD-name | MOD-health | Architecture | Section 07 |
| Interface | METHOD path, or MCP tool name | POST /api/v1/knowledge/history, submit_event | Architecture | Technical Architecture |
| Requirement-level surface | SUR-NAME | SUR-HEALTH-EXAM | Requirements. UX maps its screen IDs to these keys. | Section 08 |
| Screen | owned by UX | to be published by the UX track | UX | UX design documents |
| Fixture | FX-NAME | FX-NORTHWIND | Requirements | Section 09 and the JSON file |
| Fixture object | free label inside one fixture | U-A1, EVT-RENEWAL-2027 | Requirements | JSON file |
| Gap, conflict, discrepancy | GAP-NNN, CON-NNN, DIS-NNN | CON-001 | Requirements | Baseline Gap and Conflict Register |
| RC9 change | CHG-RC9-NN | CHG-RC9-04 | Requirements | Change Summary |
| Migration control | as in the plan | LOAD-03, HAND-05 | Migration | Migration Plan RC3 |

## 03 / Business requirement families

RC8 holds 213 numbered requirements in 44 families. RC9 keeps every one with the same ID and meaning. RC9 additions extend the families and are listed in the Change Summary.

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

| ID | Service | PAA domain classes that feed it | OPH |
| --- | --- | --- | --- |
| SVC-01 | Morning Brief | All | Counts only |
| SVC-02 | Travel and airline rewards | Travel | — |
| SVC-03 | Banking and cards | Banking and tax, personal evidence | — |
| SVC-04 | Home insurance renewal | Housing and utility, documents and insurance | — |
| SVC-05 | Health and family | Health, family | All OPH V5.0 functions |
| SVC-06 | Vehicle and transport | Vehicle | — |
| SVC-07 | Shopping and memberships | Shopping | — |
| SVC-08 | Home and utilities | Housing and utility | — |
| SVC-09 | Government services | Legal and immigration, compliance dates | — |
| SVC-10 | Education and family | Child education, family | — |
| SVC-11 | Balnexa | Banking and tax, personal handoff | Health expenses stay in SVC-05 |
| SVC-12 | TaxFinanceAI | Banking and tax, corporate handoff, company | — |
| SVC-13 | Cloud documents | All filed evidence | Originals by reference only |

Work and personal records that fit no service stay visible in agenda, actions, cases and search (BRD DOM-07). A service is a view. It never owns a second copy of a record.

## 05 / Journeys and day scenes

| ID | Journey | Main acceptance cases |
| --- | --- | --- |
| PWA-01 | First opening of the day | AT-63, AT-03, AT-31 |
| PWA-02 | Counts, changes and trust | AT-03, AT-11, AT-24, AT-32 |
| PWA-03 | Work and daily life | AT-13, AT-07, AT-08, AT-71 |
| PWA-04 | All services and specialist apps | AT-32, AT-14, AT-04 |
| PWA-05 | Private documents and knowledge | AT-15, AT-26, AT-28, AT-35 to AT-37, AT-52 to AT-57, AT-76, AT-77, AT-86 |
| PWA-06 | Every OPH examination, in both directions | AT-78, AT-17 |
| PWA-07 | Health continuity and privacy | AT-16 to AT-18, AT-25, AT-39 to AT-44, AT-49, AT-50, AT-66, AT-68, AT-69 |
| PWA-08 | Cross-client continuation and failure | AT-05, AT-51, AT-58, AT-85 |
| PWA-09 | Physical devices, accessibility and widget | AT-19, AT-31, AT-33, AT-34 |

| ID | Moment | Owner's question |
| --- | --- | --- |
| DAY-01 | Morning | What needs attention first? |
| DAY-02 | During work | What changed while I was away? |
| DAY-03 | Before and after a meeting | What did we agree, and what changed? |
| DAY-04 | Midday | Do I need to act on this renewal? |
| DAY-05 | Afternoon | What changed in my latest examination? |
| DAY-06 | Evening | What remains unfinished? |
| DAY-07 | Next morning | What carried forward? |

The full case-to-journey crosswalk is in the Acceptance Register RC9.

## 06 / Entity types

An entity ID is the logical name namespace.record. The architecture track owns tables, keys and columns. This register only fixes the names that requirements, mapping, tests and fixtures use. Status values: TA (named in Technical Architecture RC6), MAP (bound to a row of the Migration Mapping), PROVISIONAL (needed by a requirement, name to be confirmed by the architecture track).

### access

| Entity ID | Meaning | Status |
| --- | --- | --- |
| access.account, access.identity | Provider sign-in identity. Issuer and subject, never email. | TA 05 |
| access.tenant, access.membership | Private workspace and who belongs to it | TA 05 |
| access.subject | A person records are about. Never a login. | TA 05 |
| access.grant | Who may see or do what, for which subject, period and record type | TA 05 |
| access.session | Server-side session | TA 05 |
| access.connector, access.consent_event | Connected provider and its consent history | TA 05 |
| access.widget_grant | Read-only display grant for the Home Screen widget | PROVISIONAL, TA 15B |
| access.device_binding | Paired iPhone Shortcut uploader | PROVISIONAL, TA 13E |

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
| source.meeting_revision | One revision of an authorized meeting note | PROVISIONAL, TA 08B |

### life

| Entity ID | Meaning | Status |
| --- | --- | --- |
| life.event, life.event_version | Business event and its versions | TA 05, MAP |
| life.obligation | One open item per verified obligation | TA 05, MAP |
| life.reminder | Dated reminder with lead-time state | TA 05, MAP |
| life.proposal | Proposed appointment or external change awaiting a decision | TA 05 |
| life.external_target, life.effect | Bound provider object and each attempted effect | TA 05, MAP |
| life.membership_plan, life.offer, life.reward_statement | Memberships, offers, points statements and expiry lots | TA 05, MAP |
| life.contract, life.invoice | Contracts and receivables | TA 05, MAP |
| life.contact, life.household | Contacts, school and household administration | TA 05, MAP |
| life.vehicle, life.trip, life.expense, life.maintenance | Vehicle records | TA 05, MAP |
| life.meeting_claim | Reviewed claim from a meeting note: decision or action | PROVISIONAL, TA 08B |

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
| health.examination, health.report_revision, health.panel | Examination, report revision and panel for row-level access | PROVISIONAL, TA 13F |
| health.health_sample, health.health_period | Apple Health samples and period snapshots | TA 13E |
| health.review, health.review_result | Medical review job and returned sections | PROVISIONAL, TA 13A–13B |

### family

| Entity ID | Meaning | Status |
| --- | --- | --- |
| family.shared_space, family.visibility | One shared family space and its effective access | TA 05 |
| family.family_members | People in the shared summary. TA alias: participant. | MAP |
| family.family_relationships | Directed relationships. TA alias: relationship. | MAP |
| family.family_medical_history | Family-relevant conditions. TA alias: history_summary. | MAP |
| family.family_change_log | Corrections, merges and writer instance. TA alias: change_log. | MAP |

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
| knowledge.wiki_subject, knowledge.wiki_authored_section, knowledge.wiki_evidence | Personal Wiki | TA 14C |

### report and ops

| Entity ID | Meaning | Status |
| --- | --- | --- |
| report.brief, report.brief_section, report.delivery | One edition per person and local date, its 12 sections and delivery evidence | TA 05, MAP |
| report.daily_log | Material change entry. TA 16A alias: log_event. | TA 05, MAP |
| report.projection, report.projection_history | Rebuildable statistics and their refresh history | TA 05, MAP |
| report.profile, report.timeline, report.health_trends, report.emergency_card, report.health_report, report.visit_prep, report.expense_summary, report.topics_and_translations, report.family_tree, report.family_history_summary | Health and family views rebuilt from facts | MAP |
| report.dashboard, report.event_index, report.vehicle_totals and the other statistics views | Statistics views rebuilt from facts | MAP |
| ops.rules, ops.local_rules, ops.config, ops.version_history, ops.permission_history | Live rules, member rules, settings and their history | TA 05, MAP |
| ops.run, ops.run_log, ops.source_ledger, ops.issues | Runs, health processing runs, source ledger and issues | TA 05, MAP |
| ops.receipt, ops.job, ops.outbox, ops.exception, ops.audit_event | Receipts, jobs, exceptions and audit | TA 05 |

Naming notes for the architecture track. These are recorded as DIS items in the Gap and Conflict Register:

- Family records have two name sets, TA 05 and Mapping RC1. This register keeps the Mapping names because transfer rows are bound to them.
- ops.run (PAA run history) and ops.run_log (OPH processing runs) are two different records with similar names.
- PAA filed-evidence index rows map to life.event in Mapping RC1. A filed record with no business event still needs a home.

## 07 / Modules

Module IDs follow the domain list in TA 03. Use them in the Module column of the Traceability Matrix.

MOD-identity, MOD-sources, MOD-inbox, MOD-activity, MOD-tasks, MOD-health, MOD-family, MOD-knowledge, MOD-reporting, MOD-rules, MOD-integrations, MOD-audit, plus MOD-web (apps/web), MOD-api (apps/api), MOD-worker (apps/worker), MOD-widget (integrations/scriptable) and MOD-migration (ops and migration).

## 08 / Requirement-level surfaces

The UX track owns screens, navigation and layout. These keys name what the requirements need to exist, so that the matrix and the tests can point at a surface before screen IDs are published. The UX track maps each of its screen IDs to one or more keys.

| Key | Surface required by the BRD | Main requirements |
| --- | --- | --- |
| SUR-SIGNIN | Public page with product mark and the two sign-in choices | ID-01, LAUNCH head note |
| SUR-HOME | Today: scope, date, freshness, counts, next decision, brief, changes, agenda, deadlines, service summaries | HOME-01 to HOME-06, NUM-01 to NUM-03 |
| SUR-ATTENTION | The exact filtered set behind one count | NUM-01, DETAIL-01 |
| SUR-WORKSPACE | Search results and evidence map around one case | LAUNCH-01 to LAUNCH-04 |
| SUR-DETAIL | Level two: record, versions, decisions, evidence panel, original | DETAIL-01 to DETAIL-05 |
| SUR-BRIEF | Morning Brief original, 12 sections, delivery and Watch | BRIEF-01, BRIEF-02 |
| SUR-LOG | Daily Log across dates, heatmap, changes since cutoff | LOG-01, MEM-01 to MEM-05 |
| SUR-TASKS, SUR-AGENDA | Tasks and deadlines; today and next seven days | ACT-01 to ACT-07, DATE-01 |
| SUR-PROPOSALS | Proposed appointments and external changes awaiting a decision | ACT-04 to ACT-07 |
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
| SUR-HEALTH-SUMMARIES | Topics, specialty and portable summaries, translations, source index, dated reports | CARE-01 |
| SUR-VISIT-BRIEF | One-tap factual Visit Brief with print and PDF | VISIT-01 to VISIT-04 |
| SUR-AMI | Gated medical review and its 12 sections | AMI-01 to AMI-11 |
| SUR-HEALTH-SYNC | Apple Health sync status and gaps | AHL-01 to AHL-04 |
| SUR-FAMILY | Family Tree and History Summary within the shared space | FAM-01 to FAM-03 |
| SUR-STATS | Statistics, comparisons and periodic reviews | STAT-01, STAT-02 |
| SUR-SOURCES | Accounts, scope, exclusions, coverage, mail and operator status | SCOPE-01 to SCOPE-04, SKIP-01 to SKIP-05, IN-02 |
| SUR-RULES | Live rules, paused functions, capability register | RULE-01, ACT-07, COST-05 |
| SUR-ACTIVITY | Runs, receipts, exceptions, audit | REL-03, FAM-04 |
| SUR-SETTINGS | Language, zone, theme, density, privacy, retention, closure | PUB-01, PUB-02, VIS-01 |
| SUR-WIDGET | Home Screen widget in three sizes | WID-01 to WID-05 |
| SUR-CLIENT | Conversational client or Aidar AI Project through the shared contracts | ENTRY-01 to ENTRY-03 |

## 09 / Synthetic fixtures

All values are invented. The JSON file is the binding definition. EXACT fixtures carry binding expected answers. OUTLINE fixtures carry binding ingredients and assertions, and the owning track adds rows under the reserved IDs.

| ID | Content | Level | Main cases |
| --- | --- | --- | --- |
| FX-TENANTS | Two unrelated households with similar display names, people, family spaces and source aliases | EXACT | AT-01, AT-02, AT-18, AT-52 |
| FX-HOME-0412 | BRD section 05, Monday 12 April 2027 08:35. Items A to E, 7 memberships, 5 distinct items, agenda, widget payloads | EXACT | AT-03, AT-63 |
| FX-RENEWAL | One home insurance renewal across mail, Google Drive and OneDrive, with a rejected false link and a same-name file in another household | EXACT | AT-04, AT-15, AT-26, AT-37, AT-51, AT-57 |
| FX-NORTHWIND | Two-clock fixture of BRD 13H with versions, intervals, boundary queries and the revocation variants | EXACT | AT-83, AT-36, AT-90 |
| FX-MORNING-SEED | Seeded morning with answer key, quiet day, first-time user | EXACT | AT-63, PWA-01 |
| FX-DAY-0212 | Seven connected scenes from Friday morning to Saturday morning | EXACT | AT-64, AT-91 |
| FX-EXAM | Two same-day examinations, four panels, preliminary, final and corrected revisions, limit, missing, qualitative and text results, second laboratory, another person | EXACT | AT-78, AT-17, AT-49 |
| FX-FIRST-SLICE | Which fixtures the first build loads together | EXACT | Launch slice |
| FX-WIDGET | Widget payload rules | EXACT | AT-33, AT-34 |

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
| Architecture and capability | Entity IDs in section 06, module IDs in section 07, the interval rules and versions of FX-NORTHWIND, the wire sample tied to FX-RENEWAL, the naming notes |
| iPhone UX | Surface keys in section 08, journeys and scenes in section 05, the answer keys of FX-HOME-0412, FX-MORNING-SEED and FX-DAY-0212 |
| Development | The JSON file as seed input. Internal UUIDs are generated by the build. Fixture object IDs are labels. |
| Independent test | Expected answers and fail conditions. Record every run privately with status NOT_RUN, BLOCKED, FAILED or PASSED. |
