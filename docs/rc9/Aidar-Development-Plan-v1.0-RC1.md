# Aidar | Development Plan

AIDAR-DEV-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7, AIDAR-DD-1.0-RC1, AIDAR-API-1.0-RC1, AIDAR-XOC-1.0-RC1, AIDAR-MRT-1.0-RC1, AIDAR-CCM-1.0-RC1, AIDAR-ACS-1.0-RC1 and AIDAR-IDS-1.0-RC9. A plan, not a record of work. The status of a step is in its pull request. On 31 December 2026 F-01 to F-04 and W-01 to W-08 had passed their reviews with simulated providers, DD-01, KD-01 and UX-01 were in work, and every other step was NOT_RUN.

## 01 / Purpose and rules

This plan turns TA RC7 section 19 into steps that can run in parallel. It starts with the isolated two-user working slice, which needs no cloud resource and no Owner decision.

| Rule | Statement | Source |
| --- | --- | --- |
| Stages with an Owner gate | The work runs in seven stages (section 02A). At the end of a stage all work stops, the result is reported, and the Owner decides. Nothing of the next stage starts before the Owner's own words, also when a thread is free. | The Owner's message of 31 December 2026, which replaces automatic progress |
| Inside a stage | A step starts as soon as the steps it depends on have passed. A step that waits for an Owner decision stops alone, and the other steps of the stage continue. | The same, project instructions 5 |
| Review | At most three rounds for each step. Round 1 is complete. Rounds 2 and 3 cover fixes and what they affect. Only data loss, wrong results and security holes must be fixed. After round 3 a remaining blocker goes to the Owner. | Project instructions 6 |
| Roles | Design and architecture by the design model. Development by the development model. Review, test and the day-in-the-life run by the independent model. The builder's own check is never the independent review. | Project instructions 4 |
| Sync | Each step ends with a pushed commit, a draft pull request and the confirmed remote commit. Code, documents, tests and status move together. | Project instructions 9 |
| Evidence | Status is NOT_RUN, BLOCKED, FAILED or PASSED, per evidence class. Simulation never closes a real-provider, unattended or physical-device case. | MRT 07 |
| Cost | No step may create a paid resource or raise a plan. A step that would change usage, quota or cost stops and raises an Owner decision. | Project instructions 5 and 7 |
| Authorization | Deployment to production, DNS, merging to main, production access and schedules, real clinical use, live migration and retirement are never part of a step's exit. They are separate Owner authorizations. | Project instructions 5 |

## 02 / Tracks at a glance

| Track | Scope | Starts when | Steps | Needs a cloud resource |
| --- | --- | --- | --- | --- |
| IV-01 | Independent review of the RC9 design set | The three design tracks are pushed | 1 | No |
| F | Foundation for the slice: repository, contracts, database base, sign-in. F-05 adds the access list. | IV-01 has no open blocker | F-01 to F-05 | No |
| W | Isolated two-user working slice and first integrated acceptance slice | F-03 | W-01 to W-08 | No |
| DD | Data and durability: full schema, commands, projections, jobs, export, restore, usage ledger | W-08 | DD-01 to DD-07 | No |
| KD | Knowledge, documents and search | W-08 | KD-01 to KD-09 | No, on simulators |
| PA | Personal administration, the PAA functions | W-08 | PA-01 to PA-06 | No |
| OP | Health and family, the OPH functions | W-08 | OP-01 to OP-09 | No |
| XO | External operators on simulators | W-08 | XO-01 to XO-08 | No |
| UX | Interface build from the UX track's designs | W-05 for the shell, W-08 for the rest | UX-01 to UX-07 | No |
| MG | One-time migration: utility, rehearsals, cutover | DD-01 | MG-01 to MG-08 | MG-06 onward |
| CP | Capability proofs against real providers, clients and devices | Owner decisions of section 09 | CP-01 to CP-14 | Yes |
| IV | Independent verification of each increment | Each increment's steps have passed their self-check | IV-02 to IV-08 | No, except where a CP result is audited |

Inside a stage the tracks DD, KD, PA, OP, XO and UX run in parallel. The column Starts when is the earliest moment by dependency. The stage of section 02A decides whether a step may start. A proof of track CP belongs to stage 6, unless the Owner allows it at an earlier gate.

```mermaid
flowchart LR
  IV01[IV-01 design review] --> F01[F-01 skeleton]
  F01 --> F02[F-02 contracts]
  F01 --> F03[F-03 database base]
  F02 --> F04[F-04 sign-in]
  F03 --> F04
  F03 --> W01[W-01 seed]
  F04 --> W02[W-02 API]
  W01 --> W02
  W02 --> W03[W-03 MCP]
  W02 --> W04[W-04 jobs]
  W02 --> W05[W-05 Home]
  W02 --> W06[W-06 two clocks]
  W03 --> W07[W-07 integrated slice]
  W04 --> W07
  W05 --> W07
  W06 --> W07
  W07 --> W08[W-08 independent run]
  W08 --> DD[DD]
  W08 --> KD[KD]
  W08 --> PA[PA]
  W08 --> OP[OP]
  W08 --> XO[XO]
  W08 --> UX[UX]
  DD --> MG[MG]
  OD[Owner decisions] --> CP[CP]
  CP --> GATE[Production gate]
  MG --> GATE
```

## 02A / Stages and Owner gates

Three development threads work side by side: A core, B sources and knowledge, C phone and health. Each step has one thread, and each thread one branch. The design model works before a stage where a contract is still missing. The independent model reviews each step in a thread of its own. Depth is the thinking depth of the model: high, or extra for steps where a mistake loses data, gives a wrong result or opens access.

| Stage | Result | Thread A | Thread B | Thread C | Design first |
| --- | --- | --- | --- | --- | --- |
| 1 Finish and design | What was begun is finished. The three changes of 31 December 2026 are designed. | DD-01 | KD-01 | UX-01, the page that allows a client | Access list and sign-in, mail buttons, this plan |
| 2 Sign-in and data core | Only listed accounts get in. Records, projections, jobs and document sources work. | F-05, DD-02, DD-03, DD-04 | XO-01, KD-02, KD-03, KD-04 | The pages of F-05 | Rows A-84 to A-89 |
| 3 Daily affairs | The day of the PAA system: Inbox, tasks, brief, log, mail routes and the two mail buttons | PA-01, PA-02, PA-04 | XO-02, XO-03, XO-04, XO-05, XO-08, PA-03 | UX-02 with the mail buttons | The points due before PA-01, PA-02, XO-02 to XO-05, and the calendar reading (N196) |
| 4 Health and family | The day of the OPH system | OP-04, OP-05, OP-08 | XO-07 | OP-01, OP-02, OP-03, OP-06, OP-07, UX-07 | The points due before OP-01 to OP-03 and OP-06 |
| 5 Knowledge, meetings, services | Search, graph, Wiki, meetings, the thirteen services, and both parity checks | PA-05, PA-06, OP-09 | KD-05 to KD-09, XO-06 | UX-03 to UX-06 | The points due before KD-07 and XO-06 |
| 6 Recovery, real connections, devices | A copy that can be restored, and proof with the real providers and on the real phone | DD-05, DD-06, DD-07 | CP-03 to CP-09, CP-13, CP-14 | CP-10 to CP-12 | The points due before DD-05 and the CP steps |
| 7 Transfer and switch | Aidar takes over from PAA and OPH | MG-01 to MG-05, then MG-06, MG-07 and MG-08, each only after its own authorization G1, G2 or G3 | none | none | N212 |

| Stage | Development | Review | What the Owner sees at the gate | What the Owner decides, besides going on |
| --- | --- | --- | --- | --- |
| 1 | Development model, high | Independent model, high | This design with its review, and the state of the three steps | A-65, OD-A12, the actions of AIDAR-ACS-1.0-RC1 section 05 |
| 2 | Extra for F-05, DD-02 and DD-04, otherwise high | High, and IV-02 for isolation and sign-in as far as built | Sign-in with a listed and an unlisted test account. With the real providers only when the addresses and secrets of ACS 05 are there, otherwise on simulators | Whether the live Microsoft and Google sign-in (first part of CP-07 and CP-08) is done now |
| 3 | Extra for PA-02, XO-05 and XO-08, otherwise high | High, and IV-03 | One synthetic day on the phone: brief, tasks, a press on each mail button with a simulated reader | Whether CP-14 is done now, with a task in the real account |
| 4 | Extra for OP-01, OP-02, OP-03, OP-04, otherwise high | High, and IV-05 without OP-09 | One synthetic person's health record from report to visit brief | Nothing in addition is known |
| 5 | Extra for KD-07 and KD-09, otherwise high | High, then IV-04 and the rest of IV-05 | The thirteen services, and the list of every function of PAA and OPH with its passing case or gap | Each gap: accept, build or wait |
| 6 | Extra for DD-05 and DD-06, otherwise high | High, then IV-02 in full and IV-06 | A restore that worked, and the state of each real connection | OD-A2, OD-A3, OD-A8, OD-A10. Each real connection and each task in a real account |
| 7 | Extra | Extra, then IV-07 and IV-08 | The rehearsal with its reconciliation, then the production gate | G1, G2 and G3, each on its own |

1. A gate is one short report: what passed and in which evidence class, what did not, what is left, which decisions wait. The Owner answers go on, change, or stop.
2. A stage ends when each of its steps has passed its review or has used its three rounds. A blocker that is left goes to the gate with its effect. It is not carried on in silence, and it holds back only the steps that need it.
3. A missing real provider does not hold a gate. The part is reported as BLOCKED and moves to stage 6.
4. The order inside a stage comes from the column Depends on in sections 04 to 08. IV steps run at the end of the stage named here. Where section 08 needs a step of a later stage, the rest of that IV step runs with that stage and is not counted as a new step.
5. One part of KD-03, a known file that moves into a health folder, needs PA-02 and is finished in stage 3. Until then such a file stays on hold.
6. CP-01 and CP-02 were done before the stages began. IV-01 as well.
7. Going on to a stage is no permission for an action of the row Authorization in section 01.

## 03 / Design completion

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| IV-01 | Independent review of the RC9 design set as one body: requirements and traceability, architecture and capability, iPhone UX. Checks that every baseline function is traced, that IDs agree across files, that no contract contradicts the Data Design, and that the matrix status of each capability matches its use in the plan. | The three design pull requests | Findings classed blocking or deferred. No open blocker after at most three rounds. Deferred items logged for the next version. |

## 04 / Track F • Foundation for the slice

| Step | Deliverable | Depends on | Exit criteria | Fixtures and cases |
| --- | --- | --- | --- | --- |
| F-01 | Repository layout of TA 03. Pinned toolchain and Workers compatibility date. Local stack: local Workers runtime and a PostgreSQL container with the four extensions. Fast and full workflows (MRT 09). Forbidden-content scan. One fixture loader that reads the published JSON. | IV-01 | Both workflows pass on an empty handler. The container runs PostgreSQL 18, the major version step CP-02 found on the Neon test project, and reports the recorded extension versions. The fixture checker passes. No secret is needed by either workflow. | Fixture file as published |
| F-02 | Contracts v0 in packages/contracts: one source that generates the OpenAPI 3.1 document, the JSON Schemas and the MCP tool schemas. Envelope, outcome codes, error dictionary, localization keys. | F-01 | Generated files are in step with the source. Published examples validate. Unknown properties are rejected. | FX-HOME-0412, FX-RENEWAL, FX-NORTHWIND wire samples |
| F-03 | Database base: fail-closed bootstrap, SQL-created roles, the ownership assertion, schemas, migration sets 1 and 2 of Data Design 16, request context and row security, receipts, audit, tenant clock, ops.clock_now, the export register, change stamps, tombstones, the revocation journal and the census. The data-access port, its test adapter and the conformance suite. | F-01 | Forged context, missing context, reused connection and copied context each return zero rows. The bootstrap aborts and creates nothing when a design role name already exists with other attributes. No design role and no owner of an Aidar object can bypass row security, also when the platform owner is named after the database. The runtime role owns nothing and can create neither temporary nor permanent objects. Every function of an Aidar schema has a search path that ends in the temporary schema, and a shadowing object placed there for the test is never used inside a context function. The export credential presented by the runtime role resolves to nothing, and the export role without its context reads no row. The census policy is false in every context except an export context and for the migration role, and only that role can create the two functions of aidar_census. Every tenant table is forced. Conformance suite passes on the test adapter. | FX-TENANTS, Data Design 17 |
| F-04 | Sign-in: simulated Google and Microsoft identity providers, opaque session credentials stored as verifiers, the MCP authorization profile with PKCE, opaque access tokens and rotating refresh tokens. Authorization state behind one store interface, with the database store as the default. | F-02, F-03 | Two unrelated users sign in. Browser, MCP, widget and device credentials are each rejected on the other routes. Missing PKCE, redirect mismatch and a reused refresh token are rejected. No unauthenticated request reaches the database (EDGE-09). | FX-TENANTS, AT-01 to AT-05 in simulation |
| F-05 | The access list ALLOWED_USERS at the sign-in and in access.begin_request, the callback at /auth/{provider}/callback, organizational Microsoft accounts, the page for an account that is not listed, and the notice on the end of the client secret. AIDAR_ACCOUNT_LIMIT and AIDAR_MICROSOFT_TENANTS are removed. | F-04, the contract of rows A-80, A-81 and A-84 (AIDAR-ACS-1.0-RC1, Data Design 05 to 07, API 05B) reviewed | An account outside the list makes no row. After an entry is removed every way in is refused at the next call, also MCP, widget, device and jobs, and nothing of another account changes. No entry, client ID or address of a deployment is in the repository or a log. The live sign-in stays NOT_RUN until CP-08. | FX-TENANTS, simulated providers |

## 05 / Track W • Isolated two-user working slice

Local and CI only. Two unrelated synthetic users, simulated providers, one work item, one personal renewal, one document with two revisions and one structured examination (FX-FIRST-SLICE).

| Step | Deliverable | Depends on | Exit criteria | Fixtures and cases |
| --- | --- | --- | --- | --- |
| W-01 | The subset of source, life and health tables the slice needs, each with its denial test. A deterministic seed for U-A1 and U-B1. | F-03 | Seeding twice gives the same rows and no duplicates. Counts equal the fixture. | FX-TENANTS, FX-FIRST-SLICE |
| W-02 | REST handlers: Home counts, drill-down, detail, protected original, submit event. The write contract with replay, conflict and concurrent first submission. | F-04, W-01, the contract of point A16 (API 05C, Data Design 09, Exceptions of one source owner) reviewed | Attention shows 5 from 7 memberships and the drill-down returns the counted set. U-B1 receives NOT_FOUND for every identifier of U-A1. Replay returns the stored receipt. Two concurrent first submissions create one event. Each handler makes one database round trip (ARC-11). A caller with a life scope and no health scope for the subject sees no health-marked row, and Home counts leave it out (IAM-09). | FX-HOME-0412, FX-RENEWAL, FX-EXAM, AT-02 |
| W-03 | MCP endpoint with scopes and the tools the slice uses. A simulated operator that follows the run protocol: context, submit, readback, coverage, close. | W-02 | The operator's submission appears once, with its receipt and coverage. A token without the scope is denied. Results carry the same outcome codes as REST. | FX-RENEWAL |
| W-04 | Scheduled handler: one fenced lease, a bounded sweep of a simulated drive, one receipt per document revision. | W-02 | DOC-QUOTE revisions 1 and 2 are each registered once. A second runner cannot write with a stale fence. An interrupted page resumes without a duplicate. | FX-FIRST-SLICE |
| W-05 | Installable PWA shell and Home at 390 by 844: sign-in, counts, drill-down list, detail, protected original, denial state. Data shown mainly as tables, charts and comparisons. | W-02, the UX track's Home and navigation design, the contract of point A16 reviewed | Interface counts equal the API. The second user sees nothing of the first. The service worker caches static assets only. Accessibility checks pass in light and dark at default and larger type. | FX-HOME-0412, AT-31 in simulation |
| W-06 | Two-clock core: knowledge tables, the exclusion constraint, the correction transaction, the replay resolver (knowledge.history and knowledge.resolve), the history route and tool, and a simulated meeting-claim confirmation. | W-02 | Ten history queries return the published answers. An overlapping confirmed version is rejected. Both published revocation variants hold, and so does the chained correction whose first source is revoked: one row per query. Replacing one value of a multi-valued fact removes the old value and keeps the others. Stored rows equal the replay. A seeded random run with revoked sources returns at most one row per single-valued fact. Side effects: one decision, one receipt, no calendar move, one proposal in state proposed, no task, briefs unchanged. | FX-NORTHWIND, AT-83 to AT-85, AT-90 in simulation |
| W-07 | First integrated acceptance slice: the ten steps of the fixture across interface, API, MCP and jobs in one run. | W-03 to W-06 | The ten steps pass in the full workflow, with drill D1 and the adapter conformance suite. | FX-FIRST-SLICE |
| W-08 | Independent verification of the slice by the independent model, with its own isolation and wrong-result probes. | W-07 | No open blocker after at most three rounds. Run summary published. Deferred findings logged. | All slice fixtures |

## 06 / Parallel tracks after the slice

### DD • Data and durability

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| DD-01 | Migration sets 3 to 6 complete: every table of the Data Design with policies, indexes and a denial test | W-08 | Every tenant table forced. Denial matrix passes for each access class. Migration checksums recorded. |
| DD-02 | Domain commands and version chains: create, revise, supersede, stale-edit conflict, audit rows | DD-01, row A-89 (Data Design 07, Stale edit) reviewed | Stale edit returns STALE_VERSION. A chain has one head and no cycle. Append-only tables refuse UPDATE and DELETE for the runtime role. |
| DD-03 | Projections and rebuild generations, switched in one transaction | DD-02 | A rebuild replays no business write and sends nothing. Counts and denied fixtures validate before the switch. |
| DD-04 | Outbox, job queue, exceptions, expiry and retention | DD-02. Before the closure job is built also the contract of rows A-30 (API 05D, A requested closure) and A-88 (Data Design 06, What a closure does, 07, What the daily run removes, and 04, aidar_eraser) reviewed and built. Before the removal of generations and the job that rebuilds them also that of row A-92 (Data Design 07, Generations of a projection) reviewed. The project default owner runs the change set for aidar_eraser on the test project first. | Lost lease, duplicate claim and poison job cases pass. Expired rows leave after the times of Data Design 07, and no receipt or audit row does. A closure leaves no row of its workspace and touches no other. |
| DD-05 | Recovery export tool: incremental and full sets, manifest, encryption to a public key | DD-01 | The export role reads every tenant under its export context and nothing without it. Export excludes verifiers, signing key and client secrets. Digests verify. Copied counts equal the census in the same snapshot, for a full set and for two incremental sets after the first revocation, and a run with a difference fails. An update in place, a delete and a late commit are in the next increment. A table without a register row fails the release. The chain state advances only after the count check and the confirmed upload. |
| DD-06 | Restore tool and drill D1 in the full workflow | DD-05 | Restored digests equal the source after the sets are folded. A revocation, a reduced record type or scope, an earlier end, a forget request, a folder exclusion and a health marker made after the restore point are all applied from the capture read after the freeze, and nothing widened after it comes back. Every credential issued before the restore is refused afterwards. With no capture, other people's access and every source binding are suspended. The restore kit and its role are gone before the application role logs in. Items N19 to N21 and N25 of the index are settled. |
| DD-07 | Usage ledger and guardrails: touched five-minute buckets, daily counts, size, bytes returned, warn and defer thresholds | DD-01 | Estimated CU-hours match a scripted load within the stated variance. Deferral starts at the threshold and is visible in the interface. |

### KD • Knowledge, documents and search

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| KD-01 | Account registry and policy: allowed roots, exclusions, protected trees never enumerated | W-08, the contract of row A-78 (Data Design 08, Folders, exclusions and what a sweep may read, and API 05C, Sources and folders) reviewed | A denied tree yields no row, count, node or suggestion. Policy changes take effect at the next epoch. An inner folder is never read through an outer one. |
| KD-02 | Browser upload to the user's own drive, on the simulator | KD-01, the contract of row A-90 (API 05C, An upload from the browser) reviewed | One receipt per revision. An interrupted upload resumes. No file content is stored by Aidar. |
| KD-03 | Direct-placement discovery by the bounded sweep, on the simulator | KD-01, W-04, the contract of rows A-85, A-86 and A-91 (Data Design 08, folder rules 8, 14, 15 and 16) reviewed. The rule on items in the trash (CD-01) had no review by decision of the Owner, so its acceptance case must be PASSED here. The part about a file that moves into a health folder also needs order 3a of Data Design 16 from PA-02. Until then such a file is on hold and nobody can answer the question. | A file placed while the browser is closed is found once. A move during a scan produces no duplicate. The outcome of every root stands alone. |
| KD-04 | OneDrive read path, on the simulator | KD-01 | Same cases as KD-03 for the second provider. |
| KD-05 | Lexical multilingual search: full text, trigram and a CJK fallback | DD-03 | Ranking fixture passes in English and Chinese. Revoked and excluded items never appear. No body text is retained. |
| KD-06 | Optional vector channel, opt-in and bounded | KD-05 | Off by default. Within the per-tenant budget. Dropping every vector changes no fact and no lexical result. |
| KD-07 | Full knowledge graph: derived edges, evidence paths, conflicts, Knowledge Health issues | DD-02, W-06, the contract of rows A-28, A-33 and A-37 (API 05D, Data Design 10, Links between records) reviewed | Conflict fixture passes. Every edge shown has at least one available supporting evidence. A rejected link stays away through a rename and a rebuild. The way between two records gives no sign of a hidden one. |
| KD-08 | Personal Wiki as a permission-filtered view with authored and derived sections | KD-07 | A reader sees only sections whose evidence it may see. An authored section survives a rebuild. |
| KD-09 | Memory recall and proposal, a statement made in an AI client, Daily Log recall, forgetting | KD-07, PA-02, the contract of rows A-31, A-42, A-44, A-45, A-49, A-53, A-54, A-59, A-60, A-66, A-67, A-68 and A-95 (Data Design 09, API 07) reviewed | A forgotten item is absent from recall, search and exports of user content, and the preview says what stays. An earlier brief is returned as it was. A proposal changes nothing until confirmed, except a new fact, date or open item that the person allowed for that client. A statement is written once, reads as reported and changes nothing else. A deadline, a case, an expense, an odometer reading, a rule and a calendar or task change can start in an AI client and become a record only when the person confirms. The kind health_statement is offered to a client only after OP-03, with its safety text, the kind health_request after OP-03, and the family kinds only after OP-07. |

### PA • Personal administration

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| PA-01 | One Inbox with two delivery paths, intake items and their processing states | DD-02, the contract of rows A-56 (API 07, One named original), A-76 (Data Design 05, Write without read, rule 6) and A-100 with FA-01 (Data Design 08, A file that waits in a general Inbox and When a later document names the next date, API 05B GET /inbox and 07) reviewed | Browser, direct placement and mail evidence of one occurrence converge on one event. A file that nobody has sorted is seen by its owner alone, and a later document joins the next date of a repeating item. |
| PA-02 | Events, obligations, tasks, reminders, proposals, approvals and pending writeback. Built in four fixed parts, each with its own pull request and at most three review rounds (agreed on 1 January 2027): A the roles for markers and closing, ops.mark_health, tasks. B records, facts, cases. C proposals, switches, lists. D calendar and task changes, agenda, urgent notices. The step passes when all four have passed | DD-02, the contract of point A19 (API 05C, Data Design 09, Proposals, revisions and lists) reviewed. Before lists are built also the contract of rows A-22 and A-23 (Data Design 09, Ending a change) reviewed. Before entries and rules are proposed also the contract of rows A-42, A-45, A-46, A-49 and A-53 to A-55 (Data Design 09, An entry that starts in an AI client) reviewed, before cases are built that of row A-68 (Data Design 09, Closing a case and what it taught, and 05, When a marker is set later) and that of rows A-70 to A-74 and A-79. The first migration of this step is order 3a of Data Design 16, with the roles aidar_marker and aidar_closer made before it by the project default owner (row A-98). No route that files an entry into a case is switched on before ops.mark_health and its test pass. Before calendar and task changes that of rows A-65 and A-96. Before open items and projections that of rows A-97 and A-99. Before the switches for an AI client that of row A-95 (Data Design 09, An entry that starts in an AI client, rules 11 to 13). | No effect leaves without an approval. A paused or uncertain effect is visible as pending, a failed one as a processing failure, and neither is repeated automatically. The counts of FX-DAY-0212 and FX-HOME-0412 come out as published. An urgent notice stands first, counts once and is closed only by a person. A decision binds one revision, a list reports a result per item, and a retry needs a check that found nothing. An entered record never doubles one that exists, and can be corrected and withdrawn. A fact that a person stated is marked so and enters no verified total. An open item can be done, cancelled and opened again, with priority and waiting state. A case is closed with its outcome by a person only, and closing it ends nothing else. A corrected appointment stays one appointment. A withdrawn item of a list leaves the operator list and the counts, and the others stay. With every switch off nothing that is told to an AI client counts before a person confirms it, and with one on only something new of that kind does. Marking a case for health hides every row that holds its words, whenever it was made, and hides no record that is another person's own. A verified repeating item goes on after it is done. An affected vehicle keeps its notice until it is repaired. |
| PA-03 | Morning Brief with its sections, the 06:00 freeze and Watch | PA-02, XO-04 | A change after the cutoff does not alter the frozen brief. An empty or failed slot is shown as a gap. Each active monitor appears with the computed state of each of its limits. A saved limit applies from the next edition and changes no earlier one. |
| PA-04 | Daily Log and Activity, with the line and the choice for an amount that waits | DD-02, the contract of row A-75 (Data Design 09, An amount that waits for a person) reviewed | One entry per business change. Corrections append and never rewrite. No held amount is without a line, and every line can be answered. |
| PA-05 | The thirteen services of the catalogue on their surfaces, with filing through source.filing, and kept reports and analyses | PA-01, PA-02, UX-02, the contract of row A-59 (Data Design 09) reviewed | Each service answers its catalogue question from live records with a drill-down to evidence. A kept report shows the figures of its day and holds nothing about health. |
| PA-06 | Baseline parity checks for PAA | PA-01 to PA-05, KD-09, parity fixtures from the requirements track | Every effective R10-C01 function has a passing case or a recorded gap. No candidate rule decides a result. |

### OP • Health and family

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| OP-01 | Health Profile parts on the version chain, state views and absence statements | DD-02, the contract of rows A-29, A-43, A-48, A-50 and A-57 (API 05D, Data Design 12: control columns and What a person writes in Health, and Data Design 09: health statements) reviewed | A correction supersedes display and keeps the earlier row. A second person is denied. A correction by the person holds against a later operator submission until the person decides. |
| OP-02 | Examination chain and integrity: encounter, examination, report revision, panel, results, locator | DD-02 | A corrected revision supersedes display. A cancelled or entered-in-error latest revision shows no current results. For versioned rows the highest version is selected first and then suppressed: a latest version that is entered in error, replaced or without an available source gives no current row and never shows an earlier value (HLT-03). An ambiguous identity is held, never merged. A mark of the source raises one urgent notice, and an ordinary flag raises none. One row stands for a day with its reason, or none. |
| OP-03 | Medications with the interaction check, timeline, trend series and health finance | OP-01, OP-02, the contract of rows A-29, A-32, A-34, A-43, A-44, A-48, A-50, A-51, A-57, A-58 and A-62 to A-64 (API 05D, Data Design 12, Health finance and Interaction check, Data Design 09, A symptom) reviewed | A health statement from an AI client becomes a record only when the person confirms it, a symptom always gets the safety text, and the statements of one day have one source. Trends compare only comparable units and methods. Unknown stays unknown. The published invoice gives its outstanding amount, approved is never paid, and no sum mixes currencies. |
| OP-04 | Medical review: one request with a pinned manifest and one result row per report section | OP-02, XO-07, the contract of row A-25 (Data Design 12, What was read, and API 05C) reviewed | A result cites only evidence in its manifest. A missing section is shown as missing. All twelve sections are returned with their state, and earlier reviews are listed. Closing the line of an item that was marked urgent and never filed does not bring back the statement that nothing was marked urgent. |
| OP-05 | Visit Brief projection | OP-01 to OP-03 | Facts only, one subject, rebuilt on change. All twelve sections and every field of the emergency card are present, each with its state. A list that lost a source never reads as complete. |
| OP-06 | Apple Health through iPhone Shortcuts: device binding, batch route, sync slots, overlap and revocation, with a simulated uploader | DD-02 | A replayed batch returns the earlier receipt. Overlapping windows create no duplicate. A revoked device is refused. Slot expectations hold across a clock change. Stored values are kept or deleted only by a decision after the pairing ended. |
| OP-07 | Family space and exclusions | OP-01, the contract of rows A-47, A-52, A-60, A-61 and A-69 (Data Design 09, Family history, Relatives, and Exclusions, Data Design 13, API 06 and 07) reviewed | A space is created, joined, handed over and left, and an access that ended shows nothing from the next request on. A member outside the space sees nothing. Family history never enters another member's personal record. An exclusion is known to its member only. Two rows of one person stay two until a person marks them. |
| OP-08 | Policy check for health content through an AI operator | OP-04 | The vendor's current terms are read and dated. Real clinical use stays BLOCKED_POLICY until the Owner authorizes it. |
| OP-09 | Baseline parity checks for OPH | OP-01 to OP-07, KD-09, parity fixtures from the requirements track | Every V5.0 function has a passing case or a recorded gap. |

### XO • External operators on simulators

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| XO-01 | Operator packs and the run-protocol harness | W-03, the contract of rows A-76 and A-87 (Data Design 08, Who writes a coverage row, and Operator Contracts 03, 04) reviewed | Each role's pack names its scopes, stop conditions and request keys. The harness replays a run deterministically. A failed message is found and read again, and a run with a hole is never closed as complete. |
| XO-02 | Gmail event route | XO-01, PA-01, PA-04 for the amount that waits, and the contract of row A-101 (Data Design 08 rules 4 and 6, 09 Urgent notices and Numbers in words, Operator Contracts 03) reviewed | One notification covering several changes yields each event once. Gmail and Outlook copies become one event. |
| XO-03 | Outlook slot route, with the calendars | XO-01, PA-01, PA-04 for the amount that waits, and the contract of a calendar reading of rows A-102 with FA-02 and A-103 (Data Design 08, Reading a calendar, API 07, Operator Contracts R2) reviewed | Early and late firings, a clock change and a missed slot behave as specified. A missed slot is shown as a gap. An appointment that is moved or deleted in the calendar is moved or ended in Aidar without a second entry, and a list that is not complete ends nothing. |
| XO-04 | Brief author and Watch | XO-01. search_records without a query (row A-107). Changes since the brief stand on Today (row A-97, API 05B GET /home). | One original brief per person and local date. A late author cannot replace a frozen brief. |
| XO-05 | Effect operator | XO-01, PA-02 with lists, the contract of rows A-22, A-23, A-39, A-55, A-65, A-96 and A-104 to A-106 (Data Design 09, Ending a change, A calendar or task change and Carrying out an approved change, Data Design 08, Reading a task list, Data Design 06, and Operator Contracts R4) reviewed and built | An effect is performed once, read back, and recorded. An approval pause leaves it pending. A change that was withdrawn, alone or as one item of a list, is never handed out. A report that comes after the withdrawal is stored and shown. A task is completed once, one occurrence at a time, and a provider entry that changed since it was read is left as it is. |
| XO-06 | Meeting operator | XO-01, W-06 | Claims arrive as proposals. Confirmation, review and revocation follow the Northwind fixture. |
| XO-07 | Intake, health intake and medical review operators | XO-01, OP-02, the contract of row A-56 (API 07, One named original) reviewed | Structured findings carry locators. Nothing is committed without the stated review. |
| XO-08 | Mail reading on request: the two buttons, the setup in Sources, the start of the external task on a simulated vendor, claim_mail_read and the reading run | XO-01, XO-02, XO-03, PA-01, the contract of row A-82 (Operator Contracts R10, API 05C, Data Design 08) reviewed | One press gives one request and at most one start. A start that fails or gets no answer is shown and never repeated. A run without a request reads nothing. No message is counted twice, and no gap is hidden. The token never leaves the Worker. |

### UX • Interface build

Screen designs, navigation and wording come from the UX track. These steps build them.

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| UX-01 | Design system and shell: two levels, themes, type scaling, localization | W-05 | Every surface reachable in two levels. Larger type reflows without clipping. |
| UX-02 | Service surfaces as tables, lists and comparisons | UX-01, DD-03 | Each surface shows its as-of time and coverage. |
| UX-03 | Search and workspace interaction | UX-01, KD-05 | Phone-first daily journeys pass at 390 by 844. |
| UX-04 | Charts for trends and comparisons | UX-02 | Licences confirmed and dated. A chart has a table equivalent. |
| UX-05 | Home Screen widget adapter and its read-only route | UX-01 | A widget grant reads one summary and nothing else. It counts no item of another tenant, and an unverified or missing source gives partial. Revocation takes effect at the next refresh. |
| UX-06 | Wiki, history and graph views | UX-01, KD-08 | The history view answers the Northwind questions on screen. A list equivalent exists for the graph. |
| UX-07 | Health surfaces | UX-02, OP-03 | A second subject is never shown in the first subject's views. |

### MG • One-time migration

| Step | Deliverable | Depends on | Exit criteria |
| --- | --- | --- | --- |
| MG-01 | Transfer utility skeleton, staging schema and synthetic source fixtures shaped like the legacy datasets | DD-01 | Passes P0 and P1 run on synthetic input. Field screening rejects planted identifiers. |
| MG-02 | Load functions of schema mig and passes P2 to P7 | MG-01, DD-02 | Replay creates nothing. A changed row under the same key opens a conflict. Silence checks are zero. |
| MG-03 | R1 rehearsal with measurement of storage, throughput and compute | MG-02 | Figures recorded against the Free limits. The first-year estimate of Data Design 15 is confirmed or corrected. |
| MG-04 | Reconciliation report generator | MG-02 | Every check of MRT 04.4 is produced with a tolerance verdict. |
| MG-05 | Cutover and rollback dry run on synthetic data, steps C1 to C5 | MG-04, DD-06 | Writer epoch advances once. A late write with stale authority is rejected. Rollback loses no post-cutover work. |
| MG-06 | R2 rehearsal with a protected inactive baseline | MG-05, CP-13, Owner authorization G1 | Signed reconciliation. Drill D3 passed. |
| MG-07 | Cutover | MG-06, Owner authorization G2 | Migration Plan 07 and 08 exit evidence |
| MG-08 | Observation and retirement record | MG-07, Owner authorization G3 | Migration Plan 11 |

## 07 / Track CP • Capability proofs

Each proof uses synthetic content, a test account and the smallest resource that proves the point. A proof records its evidence class. None starts before its decision.

| Step | Proves | Needs | Evidence class | Functions that wait for it |
| --- | --- | --- | --- | --- |
| CP-01 | The designated Cloudflare account can host the Worker and, if chosen, the hostname | OD-A1, OD-A6 | Real provider | Every other proof on a deployed Worker |
| CP-02 | Neon test project: role model with the fail-closed bootstrap and the ownership assertion, extensions, the Neon adapter conformance suite, handler CPU time and compute use per wake | OD-A6, OD-A9 | Real provider | Confidence in ARC-10 and ARC-11 figures |
| CP-03 | ChatGPT connector: authorization, tool calls, readback, behavior of scheduled runs | CP-01, the contract of point A26 (row A-24: API 06, Data Design 06) and of row A-27 (API 07, Address and sentence of a result) reviewed and built | Real provider, then unattended | Operator routes through ChatGPT |
| CP-04 | Claude connector: the same | CP-01, the contract of point A26 (row A-24: API 06, Data Design 06) and of row A-27 (API 07, Address and sentence of a result) reviewed and built | Real provider, then unattended | Operator routes through Claude |
| CP-05 | Gmail event route end to end: inbox, sent, junk, a night message, a duplicate event, and whether an event gives a change range | CP-03 or CP-04, OD-A2, the contract of rows A-31, A-38 and A-39 reviewed and built | Unattended | Mail-driven intake at event time |
| CP-06 | Outlook slots and the 06:00 brief at the real times | CP-03 or CP-04, OD-A2, the contract of rows A-38 and A-39 reviewed and built | Unattended | Slot intake and the frozen brief |
| CP-07 | Google Drive browser upload and direct-placement discovery | CP-01, OD-A5 for discovery | Real provider | Direct deposits seen without the browser |
| CP-08 | Microsoft sign-in with a personal and, when one is at hand, an organizational account: complete, refused by the list, and refused after the entry is removed. Then, as a separate part, OneDrive read for a personal account. | CP-01, F-05 and the actions 1, 3 and 4 of AIDAR-ACS-1.0-RC1 section 05. For OneDrive also OD-A12. | Real provider | Microsoft sign-in, OneDrive sources |
| CP-09 | Meeting notes through the operator on the plan actually held | CP-03 or CP-04 | Real provider | Meeting claims |
| CP-10 | iPhone Shortcut upload while the phone is unattended, with overlap and revocation | CP-01 | Physical device, unattended | Apple Health sync |
| CP-11 | Home Screen widget on real hardware | CP-01 | Physical device | Widgets |
| CP-12 | PWA installation and daily use on iPhone and iPad | CP-01 | Physical device | Installed-app claims |
| CP-13 | Recovery export to the private destination and a restore from it | OD-A3, CP-02 | Real provider | Gate G1 and the production gate |
| CP-14 | A press in Aidar starts the real external task once, and its run reads a test mailbox, reports and closes without a question to the person. Also a wrong token, a deleted task, and the use of the subscription for each press. | CP-01, CP-04, XO-08, paid extra usage switched off, and the Owner's authorization for the task in the real account | Unattended | The mail buttons |

A capability whose proof is not PASSED in the class it needs stays UNPROVEN in the matrix, and the function that depends on it ships switched off with the gap shown to the user.

## 08 / Track IV and the increments of TA 19

| Increment | Steps that build it | Independent verification | Demonstration |
| --- | --- | --- | --- |
| W Working slice | F-01 to F-04, W-01 to W-07 | W-08 | TA 19 row W |
| 0 Capability proof | CP-01 to CP-14 | IV-08 audits the evidence records | TA 19 row 0 |
| 1 Foundation | F-05, DD-01, DD-05, DD-06, the F steps on the full schema | IV-02 | Two users, isolation on every surface, recovery drill |
| 2 Core write path | DD-02 to DD-04, KD-01 to KD-04, PA-01, XO-01 to XO-03, XO-08 | IV-03 | Convergence of three evidence paths on one event |
| 3 Product | PA-02 to PA-06, KD-05, KD-07 to KD-09, XO-04 to XO-06, UX-01 to UX-03, UX-06 | IV-04 | Thirteen services, frozen brief, Daily Log, no legacy call |
| 4 Health | OP-01 to OP-09, XO-07, UX-07 | IV-05 | TA 19 row 4 |
| 4A Enhancements | UX-04, UX-05, KD-06, DD-07 | IV-06 | Widgets, hybrid search, charts, guardrails, no paid dependency |
| 5 Transition | MG-01 to MG-05, then MG-06 to MG-08 on authorization | IV-07 | Rehearsal, reconciliation, cutover dry run |
| Whole product | Integrated build | IV-08 | Day-in-the-life run on FX-DAY-0212 and the production-gate audit |

| Step | Scope of the independent verification | Depends on | Exit criteria |
| --- | --- | --- | --- |
| IV-02 | Foundation: isolation on every surface with the full schema, sign-in and grant life cycle, recovery drill D1 | F-05, DD-01, DD-05, DD-06 | No open blocker after at most three rounds. Run summary published. Deferred findings logged. |
| IV-03 | Core write path: source identity, revisions, duplicates, lost receipt, stale edit, convergence | DD-02 to DD-04, KD-01 to KD-04, PA-01, XO-01 to XO-03, XO-08 | The same |
| IV-04 | Product: thirteen services, frozen brief, Watch, Daily Log, search, Wiki, no legacy call | PA-02 to PA-06, KD-05, KD-07 to KD-09, XO-04 to XO-06, UX-01 to UX-03, UX-06 | The same |
| IV-05 | Health and family, including both parity sets | OP-01 to OP-09, XO-07, UX-07 | The same |
| IV-06 | Enhancements: widget, charts, optional vectors, usage guardrails, absence of any paid dependency | UX-04, UX-05, KD-06, DD-07 | The same |
| IV-07 | Transition on synthetic data: rehearsal R1, reconciliation report, cutover and rollback dry run | MG-01 to MG-05 | The same |
| IV-08 | Whole product: the day-in-the-life run on FX-DAY-0212, an audit of the capability-proof evidence records, and an audit of the production gate (MRT 11) | IV-02 to IV-07 and the CP results available at that time | The same. Every gate line is reported as met, not met or waiting for the Owner. |

Each IV step follows MRT 10: at most three rounds, blocking findings only, remaining blockers to the Owner.

## 09 / Owner decisions and what waits

| Decision | Steps that wait | Work that continues meanwhile |
| --- | --- | --- |
| OD-A1 Cloudflare account and hostname | CP-01 and, through it, CP-03 to CP-12 | Everything local and in CI |
| OD-A2 Unattended writer | CP-05, CP-06 in the unattended class | Simulated routes XO-02 to XO-05 |
| OD-A3 Recovery runner and destination | CP-13, gate G1 | DD-05, DD-06 and drill D1 |
| OD-A4 KV for authorization state | Only the choice of store in F-04. The database store is the default. | F-04 and all later steps |
| OD-A5 Restricted Google read scope | Real-provider part of CP-07 for direct placement | KD-03 on the simulator |
| OD-A6 Test project and test Worker | CP-01, CP-02 and every real-provider proof | Everything local and in CI |
| OD-A7 Public registration. Answered for now by the access list. | Nothing in the pilot | All steps |
| OD-A8 24-hour recovery point | The recovery line of the production gate | DD-05, DD-06 |
| OD-A9 Neon region | CP-02 | Everything local and in CI |
| OD-A10 Connector reach | MG-06 and any real data in the production project | MG-01 to MG-05 |
| OD-A11 Mail buttons. Decided on 31 December 2026: the press wakes the external AI. | None | XO-08 |
| OD-A12 Files.Read in the shared Microsoft registration | The OneDrive part of CP-08 | KD-04 on the simulator |
| Owner actions of AIDAR-ACS-1.0-RC1 section 05 | Every live sign-in | F-05 on simulators |

No Owner decision is needed for IV-01, track F or track W.

## 10 / Working rules for parallel steps

| Subject | Rule |
| --- | --- |
| Branch and pull request | One branch and one draft pull request per step or small group of steps, based on the design branch named in the project instructions. The title starts with the step ID. main is never a base or a target. |
| Shared files | A table has one owning step. Migration files are forward-only and carry the step ID in their name. A contract change is additive, generated from the single source, and lands before the handler that uses it. |
| Fixtures | Read-only for development. A missing case is requested from the requirements track, never added locally. |
| Step size | A step that cannot pass its exit criteria in one review cycle of three rounds was cut too large. It is reported to the Owner as such, not renamed. |
| Status | Each step's pull request states its ID, its exit criteria and their status per evidence class, with the commit and the time of the check. |
| Deferred findings | Kept in one log per increment and carried into the next version's plan. |
| Stopping | A stage stops at its gate (section 02A). A step stops when it needs an Owner decision, an authorization, or a change in usage, quota or cost. The stop is raised as an Owner decision with question, effect, current and expected usage and cost, options, recommendation and the effect of not deciding. |

## 11 / Critical path and main risks

| Risk | Effect | Mitigation in this plan |
| --- | --- | --- |
| Handler CPU time on the Free plan is measured only on a deployed Worker | The one-round-trip rule may not be enough for a heavy route | W-02 counts round trips locally. CP-02 measures early, as soon as OD-A6 allows. |
| The Neon adapter differs from the test adapter | Tests pass locally and fail on Neon | One conformance suite on both adapters (TEST-07) |
| Unattended runs of an AI client pause for approval or fire late | Mail and brief timing cannot be promised | Evidence classes kept apart. CP-03 to CP-06 decide OD-A2. Gaps are shown, never hidden. |
| Compute allowance of 100 CU-hours a month | Several active users approach always-on | Usage ledger DD-07, deferral thresholds, public registration closed (OD-A7) |
| Storage of 1 GB | Growth of audit, receipts and health samples | Retention in DD-04, measurement in MG-03, vectors dropped first |
| Row security bypass through an administrator role or a broad connector | Isolation void for real data | SQL-created roles only (F-03). OD-A10 before any real data. |
| The interface that starts a Claude task is a preview and can change or end | The mail buttons stop working, the slots and the Gmail event do not | One place in the code calls it (XO-08). CP-14 proves it. A failure is shown with its reason. |
| One Microsoft registration for three projects | A leak, an expiry or a change in one stops the sign-in of all | AIDAR-ACS-1.0-RC1 section 04, and Google sign-in beside it |
| Parallel tracks collide on contracts or migrations | Rework and broken builds | Ownership rules of section 10 and the full workflow before review |

The critical path to a first demonstration is IV-01, F-01, F-03, F-04, W-01, W-02, W-06, W-07, W-08. The critical path to live use adds DD-01, DD-05, DD-06, MG-01 to MG-05, the Owner decisions of section 09, CP-01, CP-02, CP-13 and the three Owner authorizations G1 to G3.
