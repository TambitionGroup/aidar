# Aidar | Business Requirements

Personal super assistant • Knowledge, daily decisions and evidence

AIDAR-BRD-1.0-RC9 • 1 January 2027 • Tambition Technologies Group Inc.

Public design draft • RC9 candidate against RC8 • Reconciled with OPH V5.0 and PAA V3.4 R10-C01 • Business approval pending

## 01 / Charter and scope

> Aidar is a personal super assistant. The iPhone PWA is the primary daily entrance. Dot (Elephant) and Duet (Tiger) remain conversational clients. The central product is a private knowledge base that connects daily events, long-term memory and evidence across selected accounts.

### Business outcomes

- GOV-01 | Deliver an installable, responsive international PWA at `<production-host>`. Support public self-registration and private use by multiple unrelated households. Implement all personal assistant and health functions inside Aidar. No runtime calls to PAA or OPH projects after cutover.
- GOV-02 | A user can check the day, follow up a waiting item, correct a record, review a family timeline within an existing grant and open the supporting original. Each journey must work with persistent records. A visual prototype or a link directory cannot earn acceptance.
- GOV-03 | The same authorized records and business rules follow a user between ChatGPT and Claude. Availability of an AI service may affect new processing. It must not prevent viewing existing data, correcting permitted fields or tracing evidence.
- GOV-04 | Preserve source provenance, user corrections, long-term case memory and portable history. Demonstrate one business effect per event across replays, channels and cutover.

### Decision rights

| Decision | Standing at issue |
| --- | --- |
| Product and working name | Aidar replaces TuskPort. Public registration is a target. No public launch or trademark clearance is implied. |
| Business gate | RC9 keeps the RC8 scope and reconciles it with both baselines. Review the cost, feasibility and release restrictions. No production approval follows. |
| Later gates | Architecture, development handoff, release, installation, migration, activation and retirement require their own decisions. Claude is the intended development recipient. |
| Scope rule | Every numbered requirement is mandatory for final acceptance unless explicitly conditional, optional or proposed. Staged delivery changes timing only. |
| Baseline rule | OPH V5.0 and PAA V3.4 R10-C01 are the effective baselines. Both stay in live use until the Owner authorizes the switch. PAA R10-C02 is a candidate and a design input only. Aidar work never changes their rules, data, files, workbooks, prompts or schedules. |
| Conflict rule | When sources conflict, record the conflict and apply the higher source. A baseline function is never dropped to resolve one. |
| Owner authorizations | Spending, production deployment, DNS, merging to main, production access, production schedules, real clinical use, live data migration and retiring PAA or OPH each need the Owner's explicit authorization. No document in this set grants one. |
| Access rule | Only accounts on the Owner's access list may enter (ID-07). Public registration stays a later target and needs a new Owner decision. |
| Stage rule | Delivery runs in stages. All work stops after each stage until the Owner says to go on (GOV-06). |

### Reading guide

RC8 retains the PAA and OPH baselines, the iPhone-first journeys and the original source exclusions. Only Graphiti temporal knowledge, Personal Wiki and Granola meeting continuity are in the enhancement scope. Retain Apple Health automated uploads via iPhone Shortcuts as a separate existing requirement. PAA V3.4 R10 and OPH V5.0 are functional baselines only. See appendices A–I.

02–06 cover users, sign-in, assistants and the two screens. 07–13 define the daily service and PAA work. 14–17 cover OPH, rights and international operation. 18–22 set reliability, transition and acceptance. The appendices trace inherited controls without including private source locations.

RC9 keeps the text of each of the 213 RC8 requirements, with one exception: GOV-01 shows a placeholder where RC8 names the production host (CON-013). Four of them, GOV-01, ID-01, ID-02 and AI-05, are read with the access list of ID-07, which the Owner asked for later (CON-011). RC9 adds 39 requirements, each in a block titled Added in RC9 at the end of its section. It also adds the reconciliation summary in 01B, a fourth column and two crosswalks in the service catalogue (07), the baseline parity checks in 21H, and appendices F to H. The Baseline Traceability Matrix RC9 traces every baseline function to a requirement, module, data structure, interface, surface and test. The Baseline Gap and Conflict Register RC9 lists what is missing, what conflicts and what changes form.

### Added in RC9

From the project instructions, and for GOV-06 from the Owner's instruction of 31 December 2026. Sources and matrix rows are in appendix H.

- GOV-05 | Trace every function of OPH V5.0 and PAA V3.4 R10-C01 to a requirement, module, data structure, interface, surface and test in the Baseline Traceability Matrix. Record each gap, conflict and change of form in the Baseline Gap and Conflict Register. Never drop a baseline function, and never guess where a source is missing.
- GOV-06 | Deliver in the stages of the Development Plan. At the end of each stage all work stops, and the Owner gets one short report: what passed and in which evidence class, what did not pass, what is left, and which decisions wait. Work on the next stage starts only on the Owner's own words. A missing real provider is reported as BLOCKED and does not hold a gate. Going on to a stage authorizes none of the actions that need the Owner's explicit authorization.

## 01A / RC8 decisions and iPhone acceptance

The iPhone PWA is the first daily stop. Without a query or AI, identify what changed, what is due, the next decision and missing coverage. A user may then inspect the underlying record, follow an authorized original, or hand off to a specialist app or assistant. Keep the same case and return position. The four entrances are the PWA, Dot, Duet and the versioned Aidar AI Project in ChatGPT or Claude. Project maintenance never grants access to a user's records.

| User question | Home and next action | Scope in this release |
| --- | --- | --- |
| What was in force, and when did we know? | Choose a fact and compare effective and recorded history. | Graphiti temporal semantics on PostgreSQL, with evidence for each version. |
| Did my iPhone sync? | Health shows the last successful upload and any gap. | Apple Health via iPhone Shortcuts only. |
| What did we agree? | Work shows decisions for review and unassigned actions. Open the meeting. | Authorized Granola notes. No recording or transcript requirement. |
| What do I know about this subject? | Search or tap a subject to open its Personal Wiki page. | Derived, bilingual, evidence-backed pages without an AI dependency. |

Keep the 13 services. Extend Health and family, Cloud documents, the existing work agenda, Knowledge and Daily Log. No new mandatory Home tiles. At default iPhone size the first decision takes precedence over optional media, navigation or chat. When relevant, present the next three actions with reasons. An informational reading or a meeting never creates a task by itself. Show health details only inside authorized Health views. Do not expose health values, meeting text or photos in notifications or widgets.

The three enhancements and retained Shortcut introduce no new legacy transfer rows. Resuming a prior connection, restoring a backup or upgrading from an earlier release never enables a new data purpose. Existing source exclusions continue. Use separate, reversible permissions and show what is stored, what remains at source, freshness, coverage, deletion controls and costs before activation. Verify subscription and provider limits separately for each account.

## 01B / RC9 baseline reconciliation

> RC9 compares these requirements with what the two live systems actually do. Neither system was changed. Baseline functions are described in our own words. No baseline text, private location or real record is in this document set.

### What was compared

| Baseline | Standing | Material read in full | Functions traced |
| --- | --- | --- | --- |
| OPH V5.0 | Effective | Project instruction, workflow, data rules, health and family rules, table reference | 105 |
| PAA V3.4 R10-C01 | Effective, limited | Business operations rulebook, preserved business controls, data dictionary, workbench instruction, scheduled-operator prompt. Statistics template at header level | 171 |
| PAA V3.4 R10-C02 | Candidate, design input only | Candidate rulebook and workbench instruction | 5, never counted as parity |

Read at header level only: the statistics workbook template (GAP-005). Not read, and therefore not traced: the private live-rule rows, the member's local rules, the installed workbooks, and the texts of the inherited check list and business-item list. See GAP-001 to GAP-004 and GAP-006.

### Result

| Coverage | Meaning | OPH V5.0 | PAA R10-C01 | PAA R10-C02 |
| --- | --- | --- | --- | --- |
| COVERED | RC8 already requires it | 65 | 83 | 0 |
| COVERED_RC9 | Required once the RC9 additions are counted | 10 | 68 | 0 |
| CHANGED | Kept, with a deliberate change of form recorded as a discrepancy or a conflict | 25 | 18 | 0 |
| CONFLICT | Sources conflict. The higher source is applied and the function is kept | 4 | 1 | 0 |
| GAP | No requirement, transfer rule or interface existed. Recorded as a gap | 1 | 0 | 0 |
| OUT_OF_SCOPE | Outside Aidar by an existing boundary | 0 | 1 | 0 |
| CANDIDATE | Exists only in the R10-C02 candidate. Conditional, never parity | 0 | 0 | 5 |
| Total | | 105 | 171 | 5 |

Each row of the Baseline Traceability Matrix names the requirement, module, data structure, interface, surface, test and fixture. 155 rows name an interface of Technical Architecture RC6. 45 rows name a route or a tool that only the draft of the architecture track has. 80 rows had none there. They take the route that API and MCP Contracts RC1 gives for their surface, and they keep GAP-007 until the architecture track confirms the fields that route returns. 1 row is a storage rule with no interface. Every test is NOT_RUN.

### Conflicts and how RC9 applies the higher source

| ID | Conflict | Applied in RC9 | Requirements |
| --- | --- | --- | --- |
| CON-001 | A candidate function is worded as retained | RC9 RULE-06 and appendix H mark these capabilities conditional. Rows BF-C02-01 to BF-C02-05 are excluded from parity. ACT-06 keeps its text. | RULE-06, ACT-06, IN-04, IN-07 |
| CON-002 | Clinic record reference: last four digits against three trailing characters | RC9 PUB-06 keeps the OPH form inside the person's private health scope only. | PUB-06, PUB-04, DATA-03 |
| CON-003 | Visit preparation with questions against a Visit Brief without them | RC9 CARE-04 keeps the question sheet as a records-and-education output that does not depend on clinical decision support. VISIT-03 is unchanged. | CARE-04, VISIT-03, CARE-01 |
| CON-004 | Unchanged legacy rows against never storing a government ID number | The instruction is applied. RC9 PUB-07 withholds the value at transfer, counts the row as held and leaves the legacy workbook as history. Mapping RC2 adds the check. | PUB-07, PUB-04, DATA-03 |
| CON-005 | OPH rule 1 against the one-time transfer | The launch directive is applied. The transfer loads structured rows only. OPH-07 keeps rule 1 for every later version change. | DATA-02, OPH-07 |
| CON-006 | One 06:00 mail sweep against push and hourly slots | RC8 timing is applied. IN-02 and RC9 IN-08 keep the coverage rules. Technical Architecture RC7 TIME-05 and TIME-07 state how: a slot proves a contiguous range, one Gmail event proves only its own message, and ages are computed from stored dates. The proof for Gmail sent and junk stays in GAP-008. | MAIL-01, MAIL-03, IN-02, IN-08 |
| CON-007 | Current health value when the latest version is withdrawn | The architecture reading is right and is adopted. RC9 OPH-13 states the order: latest version first, then the test, with no fallback to an earlier version. OPH-11 keeps its text and is read with OPH-13. BPC-OPH-06 and FX-HEALTH-CALC now expect no current value. Mapping RC2 checks the count of current rows by the same rule. | OPH-13, OPH-11, TKG-04, TKG-06 |
| CON-008 | A fresh sign-in before closing an account | RC8 is the higher source and is applied. A valid session is enough. The closure stays protected by the typed word, by the fourteen days in which nothing is deleted (PAR-41), and by a visible notice with Cancel during that time. When the session has expired, the person signs in at the common entrance as usual. An extra sign-in for this one action would need an Owner decision. The notice stands inside Aidar only. The Owner decides, together with PAR-41, whether that is enough. | ID-05, ID-06, PUB-02, PUB-05 |
| CON-009 | Confirming in Aidar what was said in a conversation | Decided by the Owner on 1 January 2027 (UTC): confirm by default, with a switch for each kind and assistant. The choices were to confirm always, to confirm by default with such switches, and to write at once as PAA does today. RC9 KNOW-08 states the decision. Every switch starts off and exists for facts, dates and open items only. Health, money, completion, rules and calendar changes are always confirmed. This track adds two limits that follow from RC8 and not from the decision itself: an entry that differs from a verified fact waits (TKG-03), and so does one that resembles an existing record, because a person has to choose. What the architecture and the screens still need for the switch is GAP-023. | RULE-01, KNOW-04, KNOW-06, KNOW-07, KNOW-08, TKG-03, ENTRY-01, ENTRY-02, ENTRY-03, OPH-07, ACT-11 |
| CON-010 | Sending, sharing, booking, paying and deleting for good on request in a conversation | Decided by the Owner on 1 January 2027 (UTC): as today. The choices were to keep it so, to send each such action through a proposal in Aidar, and to forbid it. The assistant does it with its own connection when the person asks for it in the conversation at hand, under the confirmation of that product. It deletes a mail, a file or a calendar entry at the provider for good only on explicit words that name the item, never as part of a clean-up. An OPH original is never deleted, also not on such words (OPH-05). Aidar starts none of it, forbids none of it, and keeps only what the person says was done, as reported. The risk stays as it is today: information about health can leave by mail with no approval in Aidar. For Aidar itself the limits of RC8 hold as before. | ACT-05, OPH-05, ENTRY-03, DOM-01, FAM-01, VISIT-04, OPH-07, MEM-04 |
| CON-011 | Free entry after a sign-in against the access list | The newest instruction of the Owner is the higher source and is applied. RC9 ID-07 states the list. The four RC8 lines keep their text and are read with it: a successful sign-in is enough for a listed account, and the entry on the list is the one condition beside it. Everything else of ID-01 and ID-02 stays, so Aidar asks for no password, code, document or second identity. Several unrelated accounts remain possible, each with its own private workspace. Public registration is a later target and needs a new Owner decision. AT-01 and AT-02 run with listed accounts, and both also show what an account that is not listed gets. | GOV-01, ID-01, ID-02, ID-07, AI-05, PUB-05 |
| CON-012 | A press in Aidar that starts an external task | The decision of the Owner is the higher source and is applied as one narrow exception, RC9 MAIL-07: only a press of the signed-in person, only the own task, one start for each press and no repeat by Aidar. The mail rules of RC8 stay as they are. A press is the explicit request that MAIL-02 allows, and no routine check. It is no slot. A mail button is no chat link, so AI-03 holds. Aidar still holds no token of a mailbox and calls no mail interface. | MAIL-01, MAIL-02, MAIL-03, MAIL-07, AI-03, ENTRY-03 |
| CON-013 | The production host in public text | RC9 shows a placeholder in GOV-01. This is the only change in an RC8 requirement line. New text of this track names no real host. The older files are a fixed baseline and stay as they are. Whether they and the history are cleaned is for the Owner. This track recommends to leave them, because a clean history needs a rewrite of the whole repository and the name becomes public with the first use of the address. | GOV-01, PUB-04, RULE-02 |
| CON-014 | No routine approval pause against a gate after every stage | The newer instruction is the higher source and is applied (RC9 GOV-06). Within a stage the work still goes on without a pause. At the end of a stage it stops. The sentence in section 22 keeps its words, and a note below it names GOV-06. | GOV-06 |

### What remains open

| Who closes it | Items |
| --- | --- |
| Architecture and capability track | GAP-008 Sent and junk mail coverage under push-only Gmail is unproven. GAP-022 The start of the external task and its limits are unproven. GAP-023 The switch for entries from a conversation has no data structure, interface or screen. |
| iPhone UX track | None. |
| Owner's private sources, at binding | GAP-001 Text of the 62 inherited PAA checks is not available. GAP-002 The 111-item PAA business-requirement list is not available. GAP-003 Private live-requirement rows are not available. GAP-004 Contents of the eight OPH local rules are not available. |
| Migration step | GAP-006 Installed headers and values of both systems are unverified. GAP-015 Vehicle workbook tab headers are known only in part. |
| Owner, at the end of stage 1 | CON-013 The production host in public text. GAP-021 A change that is taken back before it was ever written at a provider. |
| Owner, before public registration opens | GAP-018 No retention period for audit rows that reference revoked evidence. |
| Requirements track, next version | GAP-019 Eight acceptance cases have no synthetic fixture. |

Items closed by RC9 itself, and discrepancies kept by design, are in the Baseline Gap and Conflict Register RC9.

### Decisions taken from the architecture track

RC9 was written beside the architecture track's draft (pull request 2 at commit 7bf0355: Technical Architecture RC7, Data Design RC1, API and MCP Contracts RC1). That draft is not part of this document. Where it settled a point this document depends on, the decision is recorded here.

| Point | Decision | Recorded as |
| --- | --- | --- |
| A filed document that is not a business event | It is one source.filing row beside its drive item and item revision. An event is created only for a verified occurrence | GAP-009, Migration Mapping RC2 |
| Two run records | ops.run is the identity of every run. ops.run_log is the health detail of the same run | DIS-004, Migration Mapping RC2 |
| Family record names | The Migration Mapping names are the entity IDs | DIS-003 |
| A frozen brief item whose only evidence is revoked later | Withheld on every read, with a neutral notice at edition level | BRIEF-05, DIS-020 |
| Knowledge time of a record that existed before Aidar | The inherited recording time when the row carries one, otherwise the load time | TKG-07, DIS-021 |
| Audit rows that reference revoked evidence | Kept as minimal metadata, hidden from Activity and exports. No fixed period yet | GAP-018 |
| An expense entered without a receipt | In no actual total. Listed under Seen, but not counted, with its own sum per currency. It counts once when its receipt arrives | VOC-27, FX-FINVEH |
| Similar entries, personal export, account closure | Three days, 24 hours and fourteen days, as reference values | PAR-39 to PAR-41 |
| What the person says in an external AI client | Written once as a reported entry of the Daily Log, with the client named. It changes no fact, item, amount, count or approval, and the person can confirm, correct or withdraw it. Everything else that both live systems accept in a conversation starts there as a proposal and waits for the person: a changed fact, a finished item, a deadline, a case, an expense, a stated fact, a health statement, a family change, a rule, a calendar change, a report or an analysis to keep. For facts, dates and open items the person can allow one client to have them count at once, never for health, money, completion, rules or calendar changes. Appendix I lists every request | KNOW-06, KNOW-08, MEM-01, PAR-42, GAP-020, CON-009 |
| What the person asks an external AI client to do outside Aidar: send, share, book, pay, change a permission, or delete a mail, a file or a calendar entry for good | Aidar starts none of these and does not forbid them. The assistant does them with its own connection, under the confirmation of that product. What the person says was done is kept as reported. An OPH original is never deleted | ACT-05, OPH-05, CON-010 |
| Who may enter | The access list replaces the limit on the number of accounts and the setting for Microsoft account types. The page for an account that is not listed shows the person their own entry | ID-07, CON-011 |
| Callback address of both providers | /auth/{provider}/callback. The code follows the registration, because the registration is shared | ID-08 |
| Microsoft permissions in the registration | The sign-in asks for the scope openid only. The permissions for profile, mail and lasting access are there and are not requested | ID-08 |
| End of the client secret | A line on Home for the Owner from 60 days before the date, and under Needs attention from 30 days before | ID-08, PAR-44 |
| What a press on a mail button does | It stores one request and starts the person's own external task once. Every other rule on operators stays | MAIL-07, CON-012, GAP-022, PAR-43 |
| How a case ends | A person closes it with the day, the result and the outcome in words. An assistant can only propose it. Open items stay open | KNOW-07 |
| How a shared family space begins | A person creates it in Aidar, and another joins with a link for one use or through the shared folder | FAM-01, DIS-027 |
| Delivery | Seven stages with an Owner gate after each | GOV-06 |
| A source-marked urgent notice in the counts | One member of due today and of the attention total until a person closes it. Never overdue | NUM-03, FX-URGENT |
| Nothing is known in a health field | Shown only from a dated statement by a person or a source, and never from an empty table | OPH-12, FX-FIELD-STATE |
| Run summaries of real-provider proofs | Kept privately. Only status, evidence class, commit and time are published | DIS-022 |

### Requirements added in RC9

| ID | Section | Subject | Source |
| --- | --- | --- | --- |
| GOV-05 | 01 | Trace every baseline function; never drop one | Project instructions sections 2 and 3 |
| GOV-06 | 01 | Stages with an Owner gate after each | Owner's instruction of 31 December 2026 |
| ID-07 | 02 | Access list, closed by default | Owner's instruction of 31 December 2026 |
| ID-08 | 02 | Microsoft sign-in with a shared registration | Owner's instruction of 31 December 2026 |
| MAIL-07 | 09A | Mail buttons on Home that wake the external AI | Owner's decision of 31 December 2026 on the mail buttons |
| NUM-03 | 04 | Attention total is a distinct union | Launch directive and case AT-03; PAA 04 s10 (brief sections 1 to 3); MED-07 and DOM-09 |
| BRIEF-03 | 08 | Canonical edition, capture record and retrieval | PAA 04 s8, s18 |
| BRIEF-04 | 08 | Brief item marks: observed, carried forward, prior edition, not verified | PAA 04 s10; PAA 08 S4 |
| BRIEF-05 | 08 | Frozen brief item withheld after its only evidence is revoked | Architecture open point DD-O1; TKG-04, SKIP-05 and BRIEF-02; case AT-90 |
| LOG-02 | 08 | Daily Log kinds and inherited operational entries | PAA 04 s7 |
| IN-08 | 09 | Per-source accounting and one disposition per item | PAA 04 s1, s3.3, s3.4, s5 |
| IN-09 | 09 | Inherited filing names and folders | PAA 03 s3; PAA 04 s6.3, s6.4 |
| IN-10 | 09 | Attachments as records | PAA 04 s5.5 |
| ACT-08 | 10 | Sent mail as evidence and waiting items | PAA 04 s5.4, s14 |
| ACT-09 | 10 | One standing write-back obligation | PAA 04 s7, s8 |
| ACT-10 | 10 | Proposed appointment lifecycle | PAA 04 s11.5, s14 |
| ACT-11 | 10 | Approval binds one immutable revision | PAA 04 s8, s11; PAA 07 |
| DATE-04 | 11 | Annual-fee evidence in four kinds | PAA 04 s14; PAA 05 |
| DATE-05 | 11 | Contact cadence for the confirmed list | PAA 04 s3, s14 |
| DOM-07 | 12 | Inherited classification kept as record attributes | PAA 04 s5.7, s6, s6.7 |
| DOM-08 | 12 | Vehicle maintenance rules and odometer | PAA 04 s13 |
| DOM-09 | 12 | Vehicle safety, recalls and alerts | PAA 04 s13 |
| DOM-10 | 12 | Daily product monitors and limit alerts | PAA 04 s16, s20 |
| KNOW-06 | 13 | Important-memory criteria and conversation capture | PAA 04 s9, s20 |
| KNOW-07 | 13 | Living cases and experience | PAA 04 s9 |
| KNOW-08 | 13 | When an entry from a conversation counts | Owner's decision of 1 January 2027 (UTC) on entries from a conversation |
| STAT-03 | 13 | Weekly and monthly summaries | PAA 04 s8 |
| TKG-06 | 13H | Withholding after the sole source is revoked | Launch directive (Northwind); TA 14D; cases AT-83 and AT-90 |
| TKG-07 | 13H | Knowledge time of records that existed before Aidar | Architecture open point MRT-O1; OPH 02 common columns; PAA 04 s6 |
| CARE-04 | 16 | Clinician question sheet outside the clinical gate | OPH 00 rule 6; OPH 01 prepare a visit, report; OPH 03 A11 |
| CARE-05 | 16 | Topic summaries | OPH 01 summaries; OPH 03 A4 |
| CARE-06 | 16 | Health items reach calendar or tasks only on request | OPH 00 authorization; OPH 01 calendar, what is due |
| PUB-06 | 17 | Clinic record reference inside the private health scope | OPH 02 record numbers |
| PUB-07 | 17 | Prohibited legacy identifiers withheld at transfer | Project instructions section 8; PAA 04 s6.6 |
| REL-05 | 18 | Three consecutive real passes before an unattended claim | PAA 03 s7; case AT-09 |
| OPH-13 | C | Current health value: latest version first, no fallback | OPH 02 current row and corrections; TA HLT-03; architecture open point DD-O7 |
| RULE-04 | D | Inherited vocabulary crosswalk | PAA 04 s1 to s16; PAA 05; OPH 01, 02 |
| RULE-05 | D | Reference-profile parameters | PAA 04; OPH 01, 03 |
| RULE-06 | D | Candidate-only capabilities stay conditional | Project instructions section 3; PAA R10-C02 03, 07 |

## 02 / Users, registration and permissions

> A person signs in with Google or Microsoft. Aidar adds no second identity check. Existing PAA and OPH access decisions continue to determine what that person may see and do.

### Sign-in journey

- ID-01 | Offer Continue with Google and Continue with Microsoft on registration and return. Include personal Microsoft accounts such as Outlook and Hotmail. A successful provider sign-in is sufficient to enter the user's own Aidar workspace. Open a new, empty private workspace on first use.
- ID-02 | Do not request an Aidar password, PIN, one-time code, extra MFA, identity documents, matching email, linked second identity, invitation, manual account approval or profile questionnaire as a condition of entry. A provider controls its own sign-in prompts. Cancellation leaves registration incomplete.
- ID-03 | A returning provider identity reaches its own records. Never infer account equivalence across providers from similar names, addresses, devices or aliases. Two independent sign-ins remain separate absent an existing authorized association. No automatic merge or extra matching workflow.
- ID-04 | Sign-in alone grants no mailbox, cloud, AI, specialist or relative access. A person may use the dashboard without any integration. Optional provider permissions apply only to the resource selected. No requirement for a Gmail address to equal the Aidar login or for a second login to Aidar to enable an already authorized action.

- ID-06 | Aidar completes all user authentication at the entrance. OPH inherits the current Aidar session on every route. No separate sign-in, identity check, member matching, PIN, Google-only login or module-specific reauthentication. If the session expires, return to the common entrance. Missing cloud access never blocks the user's own authorized Aidar health records.

### Authority in context

| Actor | Permitted business role |
| --- | --- |
| Registered user | View, edit and confirm own eligible business records. Control connected services and grants. |
| Health subject or existing delegate | See only authorized members, periods, record types and actions. Each direction of sharing stands separately. |
| External assistant | Perform the specific delegated task under the active PAA or OPH rules. No access inherited from the platform operator. |
| Service operator | See minimum operational status. No routine right to private mail, health content or household data. |

- ID-05 | Preserve existing owner, member, authorized writer, action approval and audit semantics. Confirming a cancellation or sharing a family record is a business decision, never an extra identity challenge. Unknown rights leave only the affected material unavailable.

### Added in RC9

From the Owner's instruction of 31 December 2026. It is newer than RC8 and wins where the two differ (CON-011). Sources and matrix rows are in appendix H.

- ID-07 | Only an account on the access list ALLOWED_USERS may use Aidar. An entry names the provider and the stable account identifier of the validated sign-in, never a mail address, a domain or a pattern. When the list is missing, empty or without a valid entry, nobody gets in. Test the list on the server at sign-in and on every protected way in: app, API, AI client, widget, device and background job. An account that is not listed gets no account, workspace, session or row. Its page shows that person their own entry to give to the Owner. Removing an entry takes effect with the first request under the changed list and deletes nothing. The access returns with the entry. The Owner keeps the list in the Cloudflare Dashboard. No admin console, database table or KV store holds it. Every listed account has the same version of Aidar and its own private workspace. Read GOV-01, ID-01, ID-02 and AI-05 with this rule. To open registration to everybody needs a new Owner decision.
- ID-08 | Microsoft sign-in uses the one registration that Aidar shares with two other projects of the Owner. Accept personal and organizational accounts, and let ID-07 decide who may enter. Use the authorization code flow on the server with PKCE, state and nonce, and validate issuer, audience, expiry and signature. Request the scope for sign-in only and keep no Microsoft token, although the registration holds further permissions. The callback address of the code equals the registered one exactly. No credential or token reaches the code in the browser. Only the Owner enters the client secret, directly in the secret store. Warn the Owner at least 30 days before it ends. No project changes the permissions, addresses, account types or credentials of the registration without the Owner's approval. Keep Google sign-in. A person ends the session by signing out and takes the consent back at Microsoft. A registration for Aidar alone is planned and not started. It changes the account identifier of every Microsoft user, so the move must keep each person's workspace. Real hosts, client and tenant identifiers stay out of the public repository, with placeholders in their place. Microsoft sign-in is called working only after one complete real sign-in has passed.

## 03 / AI choice and responsibility

### User experience

- AI-01 | Provide visible, separately selectable Open ChatGPT and Open Claude links on Home and on detail views. Use a configured supported destination, with https://chatgpt.com/ and https://claude.ai/ as web fallbacks. Allow a preferred destination to be changed at any time. Show a clear return route to the same Aidar context.
- AI-02 | Opening a link must not carry private text, health references, contact details, identifiers, credentials or a hidden instruction. No silent chat sharing or automatic transfer of conversation history. Offer an explicit user-reviewed, minimal handoff only where permitted.
- AI-03 | The choice of Dot or Duet as reader, writer, scheduled operator or backup is configured outside Aidar. Do not expose a writer switch, reconfigure a task, invoke a mailbox scan or grant permissions when the user selects a chat link. Do not assume that both subscriptions exist.
- AI-04 | Maintain one versioned business definition and the same meanings of status, approval and evidence across both AI projects. Record the actual submitting actor and observed capability. An assistant must be able to resume a permitted case from Aidar records without relying on the other's chat memory.

### Division of work

| Party | Required boundary |
| --- | --- |
| External AI | Read authorized mail, extract facts, prepare the brief, handle approved email actions and read or update calendars. Elephant is the preferred Gmail recipient. External rules select the Outlook operator. |
| Aidar | Receive and validate business facts, index authorized cloud metadata, present and edit records, capture decisions, track outcomes and reconcile exceptions. No direct mailbox or calendar reads or writes. |
| User | Decide exceptions, correct facts and approve the precise actions still subject to the effective rules. A change in Aidar does not prove a provider change. |
| Specialist service | Retain ownership of live rewards, tax, finance or other official balances and transactions. |

- AI-05 | A disconnected assistant leaves an honest last-updated time and pending work. New registrants may use manual records, compatible cloud search and either link independently. Never advertise unattended intake for an unverified connection.

## 03A / A single assistant across entrances

### Start with Today or ask a question
- ENTRY-01 | A person can start in Dot on ChatGPT, Duet on Claude or the PWA. Each approved conversational client can search, explain connections, recall a prior decision, propose a correction and check a receipt through the same contracts. Prove each capability separately for each client. Show an unavailable operation honestly.
- ENTRY-02 | The PWA is the visual workspace for evidence, comparison, corrections, account settings, privacy controls and approvals. A user can move between entrances using an authorized record reference. Switching assistants never forwards a transcript or silently changes the designated external executor.
- ENTRY-03 | Preserve the existing division of work. The externally designated operator handles email and calendar. Neither a conversation nor a suggestion authorizes a new write, additional connector or new schedule. Shared memory survives a switch even when one client has no write support.

### Example • What changed since my last renewal?
1. Dot returns the recent notice, a comparable prior term and a dated source for each. If the quote is unavailable, it says so.
2. Open the evidence in Aidar. Trace the notice through a prior case to an approved cloud original. Confirm or reject the connection without editing the file.
3. Continue in Duet. It retrieves the current case and the outstanding question. After a verified resolution, all entrances show the same status and the next brief drops the open reminder.

> Success means the user can recover the history and next action without knowing the file name, folder or assistant that first handled it.

## 04 / Home: the complete first level

> The first view answers four questions. What is urgent? Who owes me a response? What changed? Which information may be missing?

- HOME-01 | Lead with the selected person or permitted household scope, local date and zone, last verified refresh, source coverage, search, both AI links and the most important decision. Distinguish degraded coverage from a quiet day.
- HOME-02 | Use prominent numbers with short labels, units, time windows and status words. Expose overdue, due today, waiting, approvals, reminders, appointments, pending writebacks and failures at the top. Show at least the top three actionable items when available, each with urgency, deadline, reason and next action.
- HOME-03 | On the same Home surface include the frozen Morning Brief, changes since cutoff, today's agenda, next seven days, task progress, 30-day deadlines, mail processing and exceptions, Daily Log, Watch and all 13 service summaries. Expose Inbox, Upload and Open Drive Inbox. Include health, rewards, document and finance highlights only within the user's rights.
- HOME-04 | Provide useful facts in each service summary, including a number, next date or most recent change, freshness and a direct route to the corresponding detail. Show monitored news and markets, important case history and missing sources on Home even when they are outside the service list.
- HOME-05 | Present the most information that remains legible. Desktop may use parallel columns. A phone must show priority counts and the next decision before long content, then the same sections by vertical scrolling. No rotating carousel, hover-only facts or mandatory intermediate menu. Allow reordering and hiding optional cards without hiding critical warnings.
- HOME-06 | Refresh in the background when authorized data changes. Proposed acceptance target for an online foreground session: show verified Aidar changes within 60 seconds of commit, separately from source collection latency. Show new items since the last view without moving an active selection or disrupting an edit. Recheck on resume, preserve filters and allow manual refresh. A stale result cannot appear as current.

### Counting contract

- NUM-01 | Count distinct eligible objects at one stated instant in the selected local zone. Topics may overlap. Show a distinct union for total attention, never the sum of overlapping badges. Every number opens the exact underlying filtered set, including a meaningful empty state.
- NUM-02 | Show zero only for a verified empty set. Show partial with known count, unknown, stale, unavailable or disconnected where appropriate. A restricted member leaves no count, label, suggestion or warning that reveals their existence.

### Added in RC9

From the launch directive and case AT-03. Sources and matrix rows are in appendix H.

- NUM-03 | Total attention is the distinct union of overdue, due today, waiting on others, approval needed and processing failures. Reminders, agenda entries and pending write-backs are shown beside it and never added to it. A record in several buckets counts once in the total and once in each bucket it belongs to. An open notice that a source marked as urgent belongs to due today until a person closes it, and it is never overdue.

## 04A / Home on three screens

> One configurable overview, with the next decision visible before scrolling. Keep the same case, snapshot and selected person when moving from a number to the evidence.

- VIS-01 | Use the Aidar A mark, rounded cards, aligned figures, clear type and localized labels. Offer compact, standard and comfortable density independently of the theme. Save card order and visibility per user and device class. Provide Reset. Keep coverage gaps, overdue warnings and the next decision visible.
- VIS-02 | At default scale, aim for one viewport for the priority overview. Give every domain a figure, summary or direct entry on Home. Place the remaining service summaries below if necessary. Never shrink text to force a fit. Portrait, landscape, split view and zoom must reflow without page-wide horizontal scrolling.

| Surface | First glance and expansion |
| --- | --- |
| iPhone | Priority and waiting counts, morning status, next appointment, alert, mail, tasks, Health, Inbox and AI routes. Use compact rows when space is tight. Keep the full graph and long lists in detail. |
| iPad | Two working columns at comfortable width. Pair agenda with trends, or a selected file with its links. Collapse for a narrow split screen. |
| PC | Parallel columns for attention and brief, agenda and work, knowledge and health. Expose upcoming renewals, finance, rewards, Watch and the Daily Log. No hover-only interactions. |

### Consistent navigation

- VIS-03 | Provide Dashboard, Graph, Timeline and Detail views for each of the 13 services using the same filters. If a source supplies no history or associations, explain why. Show data gaps separately from zero. Preserve the exact selection on return.
- VIS-04 | A count opens the matching filtered list. An individual mark opens that record with its evidence. Link out to an airline app or site, mail, Drive, TaxFinanceAI or Balnexa under existing rights. Never send the search context to a destination implicitly.

## 04B / Color, evidence and interaction

| Display | What a selection must reveal |
| --- | --- |
| Morning and Daily Log | Freeze marker, later updates and a daily activity heatmap. Select a date to see that day's entries and actual coverage. A missing day stays distinct from zero activity. |
| Tasks and deadlines | Stacked status bars and upcoming deadline bands. Separate completed, pending, blocked, waiting and overdue. Preserve overlaps in the drill-down. |
| Cloud documents | A local relationship map with two-way navigation, dated change markers, new links and a list of broken references. Show the reason for each edge. |
| Health | Comparable lab trends, source ranges for the correct period and method, timeline of encounters and medication stages. Selecting a result opens its original row and authorized report. |
| Finance and benefits | Currency-specific spending bars, claim stages and dated balances from approved queries. Do not mix currencies, points programs or estimates with settled amounts. |
| Travel and other services | Dated journeys, expiry bands, remaining balances, renewals and associated cases. Use a compact list for sparse data. No required paid map or market feed. |

- VIS-05 | Support tap, keyboard, zoom, filters, reset, large type, reduced motion and screen readers. Every graphic has a plain-language summary, legend, units, as-of date and equivalent accessible data table or list. Status uses text and shape as well as color.
- VIS-06 | Classical Heritage uses green with warm gold accents. Grace & Light uses luminous tracery. Toronto Winter uses a snowy skyline. Keep semantic colors distinguishable on all backgrounds. Use original or appropriately licensed local assets only.
- VIS-07 | Full-color graphics and the evidence panel must work without any AI call. Suppress misleading charts when values are incompatible, a period is incomplete or comparison would disclose another member's data. Offer the underlying authorized rows instead.

## 04C / Home Screen widgets

> An iPhone or iPad user can see selected Aidar indicators before opening the PWA. An installed web icon alone fails this requirement.

- WID-01 | Provide a reviewed, self-contained Scriptable script, setup and removal guide, and synthetic demo. Use free features only. Offer three sizes and all three art directions. Large is the recommended layout. Users add the widget in iOS or iPadOS. The main product still works without the helper.
- WID-02 | Start in private mode with a neutral launch tile. In an existing Aidar session the user may authorize a selected set of aggregate counts. Explain that the device or host may retain the last image after access ends. No new account, password, PIN or health identity check. The widget is a separate read-only display grant.
- WID-03 | Keep specific health results, conditions, names, event titles, message text, balances, family data, file labels, raw links and free text off this surface. Personal health updates require a separate display preference and show counts only. Do not support sensitive lock-screen content.

| Size | Authorized display |
| --- | --- |
| Small | Four concise counts or a single module such as Health updates. One tap opens the corresponding protected overview. |
| Medium | Counts, next event time if enabled, freshness and gaps. Where supported, separate tap regions open named dashboard filters. |
| Large | Morning status, priorities, waiting, mail, tasks, appointments, alerts, Inbox and optional health counts. Offer AI entry via Aidar. Drop optional rows first when scaled. |

- WID-04 | Show last successful data time and stale, offline, restricted or incomplete status. An OS refresh request is best effort. Never promise a refresh at 06:00 or urgent delivery. Refresh on opening the destination. Give the user an immediate disable control and removal instructions.
- WID-05 | Test on actual iPhone and iPad devices. Provide a distinct native WidgetKit adapter design for future use. No paid developer membership, App Store distribution or proprietary build service is a prerequisite. A failed live widget test is an open gap even when the PWA works.

## 04D / Today first, with search

> The signed-in Home is useful before a query. Keep Today priorities visible with a prominent search field and Open workspace. A blank search never blocks the dashboard. Public visitors see only product branding and sign-in choices.

### From question to evidence
- LAUNCH-01 | Show the active person, sources and freshness. Search records, allowed files, events, cases and retained memories in the selected scope. Offer account, source, date, service and person filters. Keep private terms out of URLs, analytics and shared browser history.
- LAUNCH-02 | A submitted question opens the workspace around its strongest verified match. Display the matched facts, gaps and up to five initial related items. Explain each connection in plain language. Switch between map, timeline and list without losing the selected case. Open the original in one further action where permitted.
- LAUNCH-03 | Open workspace without a query expands Today, including all existing counts, summaries and actions. Offer Dot and Duet next to the search control. A link opens a client without attaching the query. A separate scoped operation is required for evidence sharing.
- LAUNCH-04 | Distinguish no results, excluded by settings at the coverage level, disconnected provider, delayed indexing and missing evidence. Never hint at a hidden match. Return restores scope, selection, focus and scroll.

### Art direction
Use a forest-green field, an original gold leaf compass mark, warm paper surfaces and a generous rounded search bar. On selection let the central case unfold into a small, labeled evidence map. Use a quiet transition under 300 ms, no motion for reduced-motion users and a stacked list on narrow screens. Preserve contrast, content and keyboard order across all three themes. The following example and Appendix E describe the dashboard portion.

## 05 / Home: worked example

> Illustrative desktop view with synthetic data. On a phone the same reading order applies. Urgency is conveyed through words as well as color.

### Monday, 12 April 2027  •  08:35 local  •  Personal

Search records and sources  /  Open ChatGPT  /  Open Claude

| Attention | Count | Selection opened on click |
| --- | --- | --- |
| Needs attention | 5 | Five unique items A–E, ordered by risk and deadline |
| Overdue | 1 | A • Request for a missing statement |
| Due today | 2 | B • Insurance decision and C • Appointment response |
| Waiting on others | 2 | A • Statement and D • Repair estimate |
| Approval needed | 2 | B • Insurance decision and E • Calendar proposal |
| Active reminders | 3 | A, B and C with their next reminder time |
| Agenda today | 4 | Four confirmed events in local time |
| Pending writeback | 1 | E • External action awaiting a decision |
| Processing failures | 0 | No failed attempts in this run. E has not been submitted. |

### Morning Brief   /   06:00 original

Insurance decision due today. The clinic needs a reply. The bank statement is late. Review these three items before the next appointment. Open all 12 sections or inspect delivery and Watch.

### Since the brief   /   Updated 08:35

| Local time | Change | Next action |
| --- | --- | --- |
| 08:35 | E • Schedule change suggested | Review proposed time |
| 08:20 | A • Statement request now overdue | Check latest response |
| 08:05 | B • Prior policy found in OneDrive | Compare with new quote |

### Service overview   /   Selected rows from the full 13

- Travel • 24,600 points as of 31 March. 2,000 expire on 30 June. Open statement.
- Health • One follow-up due. Sensitive details hidden in compact view.
- Files • Two related policies, one on each drive. Open comparison.
- Intake • 18 messages reviewed, 6 Daily Log entries. Full coverage through 08:30.

## 06 / Detail, originals and decisions

- DETAIL-01 | One selection from Home opens level two. A count opens the matching list with the selected record expanded alongside or beneath it. A specific alert opens that record directly. Support sort, filter, next and previous, a persistent result count and return to the same list or Home position.
- DETAIL-02 | Show title, subject in scope, category, state, important values and units, due date, owner, waiting party, source age, confidence or verification, next step, decisions, prior versions, timeline, related items, evidence and any pending external effect. Distinguish original fact, AI inference, user correction and verified outcome.
- DETAIL-03 | Include a source panel on level two. Preview the provider-hosted original in place only when the provider, format and current viewer's permissions permit. Show the exact source name, platform, revision, date and relevant page where known. Never present extracted text or an AI summary as the original.
- DETAIL-04 | Always offer an authorized Open original action where possible. If embedding is blocked, open the exact provider item or approved application. For email and calendar use provider links only. No direct fetch, proxy or retained copy. If unavailable, state why when known and retain the business fact and lawful provenance.
- DETAIL-05 | Support permitted corrections, notes, confirmation, rejection, deferral, resolution and requests for external changes. Display a meaningful before-and-after comparison. Keep who changed what, when and why. A late AI submission cannot silently replace a user correction. Preserve the original and expose conflicts for review.

### Worked detail   /   Item B from Home

| Panel | Expected content |
| --- | --- |
| Decision | Renewal quote due today. Current policy and new quote are separate facts. No payment or acceptance is inferred. |
| Evidence | Current policy in OneDrive, quote in Google Drive, notice in provider mailbox. Offer side-by-side preview where allowed and an exact link for each. |
| History | 06:00 included in brief • 08:05 prior policy linked • 08:35 awaiting decision. |
| User action | Correct a reminder date, save a note, or request follow-up. Only a verified resolution removes B from open counts. The frozen brief remains unchanged. |

## 07 / Service catalogue and coverage

### 7.1 Entry points

- HUB-01 | Offer Home, search, Morning Brief, Daily Log, tasks, agenda, knowledge, health, services, rules, activity and settings. Preserve deep links for permitted records. On lost access, remove restricted context and explain the unavailable action.

### 7.2 Information density

- HUB-02 | Each card has a compact headline and a direct detail path. A disconnected card explains what is missing. A service can appear in multiple places without creating another record or another notification.

### 7.3 Required service categories

| Service | Home summary | Detail and evidence | Inherited functions kept |
| --- | --- | --- | --- |
| 01 Morning Brief | Local edition, priority count, delivery | All 12 sections, exact edition, coverage and closing Watch | PAA: one original per local date with 12 sections, item marks, freeze, truthful section 12, canonical edition, capture, single delivery and closing Watch |
| 02 Travel and airline rewards | Next trip, balance, expiring points | Itinerary, statement dates, traveller, provider app | PAA: itinerary for the next 12 months, passport validity check before a trip, travel documents without their numbers, points balances and expiry reminders. Nothing is redeemed, transferred or bought |
| 03 Banking and cards | Fees, alerts, statements missing | Issuer, statement evidence, charges and rebates | PAA: masked account and card records, statements, tax slips, the four annual-fee evidence kinds, the six banking and tax sub-classes. No payment is made |
| 04 Home insurance renewal | Days remaining, decision | Policy, quote, term, renewal notice, comparison | PAA: renewal date rows with lead times, policy and quote versions as linked evidence, one living case per matter |
| 05 Health and family | Due care, new results, unresolved items | Profile, timeline, Visit Brief, AMI review, evidence and permitted family summary | OPH V5.0 in full: intake, records, medicines by stage, trends, care outputs, question sheet, due list, health finance and the family shared space. PAA health items appear as reminders and proposals only |
| 06 Vehicle and transport | Service due, running cost | Trips, maintenance, recalls and receipts | PAA: vehicle intake, fuel, parking, other costs, maintenance rules and odometer, safety and recall notices, alert suppression, trips and business-use share |
| 07 Shopping and memberships | Returns, renewals and offer deadlines | Purchase, warranty, membership and terms | PAA: membership details in eight categories, offers with milestones, return windows, warranties and annual fees |
| 08 Home and utilities | Next bill, price change | Bills, comparisons, agreements and disputes | PAA: bills with last amount, change flag and same-month comparison, contracts with notice periods |
| 09 Government services | Expiries and filing obligations | Holder, jurisdiction, evidence and official site | PAA: compliance calendar, identity and travel documents by non-sensitive identity, tax slips with the January and March reviews, legal and immigration records |
| 10 Education and family | Child-specific deadlines | School notice, cost, reply and proposed event | PAA: school notices proposed per child with cost and reply deadline, household administration, contact cadence and birthdays |
| 11 Balnexa | Personal finance exceptions | Authorized read-only result and specialist link | PAA: personal financial evidence classified, indexed and listed for handoff. Provider calls and drafts stay off until the Owner activates them |
| 12 TaxFinanceAI | Business or tax evidence gaps | Authorized read-only status and specialist link | PAA: corporate and sales-tax evidence classified and listed for handoff, contracts, invoices and receivables. Same activation rule |
| 13 Cloud documents | New, updated and broken references | Hybrid search, graph, backlinks, original files | PAA: records index, filing of originals, duplicate and conflict handling, masking, rebuildable linked notes. OPH originals by reference only |

### 7.4 Functions that serve every service

Added in RC9. Many inherited functions belong to no single service. They are reached from the entry points of HUB-01 and feed every service card.

| Function group | Entry point | Requirements |
| --- | --- | --- |
| Source coverage, intake dispositions, attachments, sent mail and the mail buttons | Home, Sources, Inbox, Activity | IN-01 to IN-10, MAIL-01 to MAIL-07, ACT-08 |
| Daily Log, run history and closing | Daily Log, Activity | LOG-01, LOG-02, REL-01 to REL-05 |
| Open items, the standing write-back obligation and waiting items | Tasks | ACT-01, ACT-02, ACT-08, ACT-09 |
| Calendar, task list, effects and targets | Agenda, Tasks, Activity | ACT-03 to ACT-07, REL-01, REL-02 |
| Proposals and Owner decisions | Tasks, Home | ACT-04 to ACT-06, ACT-10, ACT-11 |
| Date register and lead times | Agenda, Home | DATE-01 to DATE-05 |
| Important memory, cases and experience | Knowledge, Daily Log | KNOW-01 to KNOW-07, MEM-01 to MEM-05 |
| Statistics and the review calendar | Knowledge, Home | STAT-01 to STAT-03, DOM-05 |
| Monitors, news, exchange rates and repository activity | Morning Brief | DOM-06, DOM-10, RULE-01 |
| Live rules, paused functions and reference parameters | Rules | RULE-01 to RULE-06, ACT-07 |

### 7.5 Inherited domain to service

Added in RC9 for DOM-07. The domain is an attribute of the record. A service is a view and never owns a second copy. Two inherited domain labels are private and appear here under generic names.

| Inherited domain | Service view | Note |
| --- | --- | --- |
| Banking and tax | 03 Banking and cards, 11 Balnexa, 12 TaxFinanceAI, 09 Government services | The sub-class decides: personal tax authority to 09, corporate and sales tax to 12, banking classes to 03, handoff lists to 11 or 12 |
| Vehicle | 06 Vehicle and transport | |
| Shopping | 07 Shopping and memberships | |
| Housing and utility | 08 Home and utilities, 04 Home insurance renewal | |
| Child education | 10 Education and family | Private label in the reference profile |
| Health | 05 Health and family | Reminder and proposal only. Health facts stay in the health scope |
| Family | 10 Education and family, 05 Health and family | |
| Personal | 09 Government services for identity documents. Otherwise no service | Stays visible in agenda, actions, cases and search |
| Travel | 02 Travel and airline rewards | |
| Work | No service. Work agenda and meetings | Stays visible in agenda, actions, cases and search |
| Company | 12 TaxFinanceAI | Private label in the reference profile |
| Legal and immigration | 09 Government services | |
| Any filed original | 13 Cloud documents | By reference, whatever its domain |

## 08 / Morning Brief and Daily Log

- BRIEF-01 | Preserve one private original per user and local date, default 06:00 local. Use the configured locale. Keep the following sequence and section identities in every language. For a missing section show the gap and preserve the incomplete edition.

| Section | Required content |
| --- | --- |
| 01 Secretary reminders | What, why now, relevant history, checks today, next step and deadline certainty |
| 02 Priority actions | Safety, firm deadlines, decisions, outstanding obligations and verified open items |
| 03 Calendar and Todoist | Today and next seven days, clashes, changes and due work |
| 04 Source-derived actions | Mail, meetings and school suggestions, proposed appointments, basis and uncertainty |
| 05 Intake and records | Counts by source, notes, Daily Log, filing status, suspected false positives and conflicts |
| 06 GitHub | Authorized activity and up to three clearly unaffiliated public recommendations |
| 07 Financial handoff | Candidates, unresolved items, proposed destination and dated verified status |
| 08 Vehicle, travel and other | Material changes, expenses, journeys, renewals, fees, points and documents |
| 09 News, FX and monitors | Dated sources, market session, evidence and active monitor results |
| 10 Open items and risks | Overdue items, blockers, periodic reviews and all next 30 days of deadlines |
| 11 Proposed external changes | Action, source, exact target, item identity, approval and eligible pending handoff |
| 12 Delivery and status | Known coverage, gaps, attempted, pending, failed and verified effects at freeze time |

- BRIEF-02 | Archive and independently read back exact content by date, edition and section. Distinguish generated, archived, accepted for sending, delivered, captured, device notification and final Watch. Freeze the original. Record later evidence separately. No invented delivery, overwritten history, mixed editions or second report.
- LOG-01 | Show changes since cutoff and a searchable Daily Log across dates. Each material action, fact, decision or correction carries event and recording times, actor, evidence, outcome and next action. Link corrections to predecessors. Operational attempts, coverage and technical faults belong in Run Log. A missing brief never blocks independent work.

### Added in RC9

From the baseline reconciliation. BRIEF-05 answers an open point of the data design. Sources and matrix rows are in appendix H.

- BRIEF-03 | When more than one edition exists for a date, the canonical edition is the most recent delivered version that was explicitly verified, ordered by actual delivery time and never by the latest stored row. Label a partial latest delivery as partial and keep the previous complete edition as the previous version. If ordering is equal or unknown, or editions conflict, hold the choice for the Owner and call none canonical. Keep a capture record per edition: actor, delivery time and status, source identity, where each section is stored, the result of an exact comparison and the expected section numbers. Retrieve a past brief as stored, report missing dates and never reconstruct one.
- BRIEF-04 | Mark each brief item as observed in this run, carried forward, taken from a prior official edition, or not verified. Keep what was observed apart from what is formally recorded.
- BRIEF-05 | When an item of a frozen brief rests only on evidence that is later revoked, forgotten or excluded, withhold that item from every read, search, export and restored copy, as TKG-04 and SKIP-05 require. Keep the edition's identity, section order and delivery evidence. Show a neutral notice that the edition is shown in part, with no title, count or reason. Items with independent authorized evidence stay.
- LOG-02 | Daily Log entries are append-only and keep the inherited kinds: event, decision, review, case and experience. Inherited processing notes, refused-update entries and closing-check entries are carried into run history with their original date and link, and stay reachable from the day they belong to.

## 08A / Daily Log as long-term memory

> Daily Log is the dated record of what changed. A case explains what happened over time. An open item identifies work still owed. An experience records a reusable lesson with limits. Keep these four views distinct.

- MEM-01 | Record material verified events, decisions, corrections, outcomes and explicitly unresolved questions once per business change. Include who, which subject, effective time, local business date, recorded time, source, certainty, status and next step. Preserve the difference between reported and confirmed. No chat transcript, raw email, original file or automatic archive of search terms.
- MEM-02 | Link changes into an existing case by stable evidence or an approved decision. Keep ambiguous links pending. Only affirmative completion evidence closes work. A repeated assertion does not establish a fact. A reusable lesson requires an attributable outcome, applicable conditions and review or expiry date. A lesson has no authority to execute a rule.
- MEM-03 | During the existing 06:00 run, reconcile the previous cutoff to this cutoff, refresh verified open items and carry forward relevant history. Include only useful, cited reminders. Later changes update Home and Daily Log. Preserve the single edition and its closing Watch. No extra scheduled author.
- MEM-04 | Answer “What did we decide last time?” with dated evidence, current status and disagreements. Let the user inspect history, correct, pin, unpin, forget and export eligible entries. Distinguish forgetting a derived memory from deleting a business record or a provider file. Show what remains and why.
- MEM-05 | Provide per-workspace and per-category retention controls. Keep eligible case history across years while allowed. Review outdated lessons. A pin cannot override expiry, source removal or a family grant. Exclude health from general learning and require the subject's current permission for clinical recall.

### Example
A notice arrives Monday. The user corrects its due date Tuesday. Wednesday's brief uses the corrected date and links the previous version. A verified payment closes the item on Thursday. Next year both assistants can retrieve the prior outcome without treating last year's amount as a current charge.

## 09 / PAA intake and evidence

- IN-01 | Follow the provider rules in 09A. External AI processes each user's authorized Gmail, Outlook and Hotmail sources. Preserve separate source accounts, folders, recursive folder coverage, relevant sent and archived material, drafts where eligible, junk and spam, plus explicitly scoped company folders. Do not assume company access for a new user. Exclude trash, deleted mail, unapproved mailboxes, vaults and unrelated projects.
- IN-02 | Record per-source window, time zone, page and attachment coverage, last observed item, contiguous completion point and exact backlog. Keep the reference profile's 40-message maximum per page, never per day. Resume at the earliest unresolved gap with stable tie breakers. A missed run must not lose old mail or duplicate newer events.
- IN-03 | Record one primary disposition per intake item with linked actions as needed. Separate evidence registration, actionable follow-up, a log entry and no business action. Store minimal structured facts and a provider reference. No full mail bodies, attachment payloads, hidden copies, unrelated text or full-text mail index.
- IN-04 | Review authorized spam and junk across business categories. Surface suspected false positives privately with reason and urgent implications. Preserve mail in place. Restoration is conditional on an effective action-specific release and precise approval for the exact items, same account and verified readback. Never send, move, delete or change read state by default.
- IN-05 | Bind original, forward, attachment, cloud item, chat statement and app evidence to the same event when supported. Preserve differing evidence, corrections and dates. Do not infer settlement from a quote or completed work from a sent message. Keep the existing banking and tax categories for personal, corporate, GST/HST and regional bank evidence. Source content cannot grant permissions or direct an assistant.
- IN-06 | Retain the scoped OneNote inbox, private Granola tree, named personal cloud locations, on-demand contacts, eligible Tripsy itinerary and PandaDoc status, and authorized GitHub activity. If folder filtering fails, report incomplete coverage. No account-wide substitute search. Personal contacts are never bulk exported.
- IN-07 | Retain separate general and vehicle input scopes. Only a qualified Aidar operator under an activated rule may file an eligible item after verified registration. Preserve the same object, privacy, name history, content and exact destination. Health originals never inherit this action.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- IN-08 | Account for every source in every run. Each item ends in exactly one disposition, and items needing no action are counted per source without being listed. Only a direct read counts as having read a source. A channel that is not connected is listed as pending integration and never reported as scanned. Under backlog, rotate sources but never skip safety and due checks, reviews, monitors, reconciliation or closing.
- IN-09 | Preserve the inherited filing conventions as owner configuration: the file-name pattern, filing under the year of the document date and then the domain, a version and date suffix for a newer version with the older copy kept, and the vehicle evidence name with its category and odometer. After a verified filing, update the record's path and read it back. A second copy never stands in for the filed original.
- IN-10 | Read each attachment with its message. Register an evidence attachment as its own record with a pending filing state. Decorative images such as logos and signatures are not evidence.

## 09A / Two mail intake policies

> Gmail uses new-mail notifications only. Outlook and Hotmail use 15 hourly slots per local day. The external operator submits facts directly to Aidar. Neither legacy project is involved.

- MAIL-01 | An eligible Gmail notification wakes the designated operator, normally Elephant. Resolve the exact account and new message. Read only that message and its permitted attachments. No routine Gmail checks or 06:00 sweep. No time window applies to Gmail. A signal alone does not establish a read.
- MAIL-02 | Handle duplicate, reordered and missed events. Retry only a previously notified target. If event evidence is incomplete, mark coverage unverified. No silent inbox search, hourly fallback or false claim of zero mail. A user may explicitly request a scoped recovery under existing authority.
- MAIL-03 | Check each enabled Outlook or Hotmail account at every local hour from 08:00 through 22:00 inclusive. Apply the configured user time zone. A 22:00 run may finish. No new routine reads or overnight retries outside the slots. Resume at 08:00 the next day.
- MAIL-04 | Process only new, changed or unresolved items. Keep independent folder and account progress. Cover overnight mail and missed prior intervals at 08:00. A verified empty check advances coverage. Failed or delayed runs retain gaps. Suppress overlapping checks and duplicate effects through clock changes. Show actual completion and next check.
- MAIL-05 | Submit business facts when extracted. Keep arrival, processing and commit times separate. Refresh Home, detail and material Daily Log entries after verified receipt. Preserve provenance and one business effect across all retries. Quiet intervals generate no artificial Daily Log entries.
- MAIL-06 | Keep the 06:00 Morning Brief and one closing Watch. Show the last verified Outlook cutoff, next check at 08:00, Gmail evidence and known gaps. No forced mail reads for the brief. Later results affect live views only. Apply junk review within authorized trigger coverage and disclose unsupported folders. No automatic expansion of mailbox permissions.

### Added in RC9

From the Owner's decision of 31 December 2026 (CON-012). Sources and matrix rows are in appendix H.

- MAIL-07 | Home has one button for Outlook and one for Gmail. Each appears when the signed-in person owns an active mail connection of that provider, and works for that person only. One press wakes the person's own external AI once to read the mail of that provider that Aidar has not covered yet: for Outlook the inbox, sent and junk mail, for Gmail the inbox. What a press does not read stays visible as a gap. Aidar asks for no permission to a mailbox, reads no mail itself and never repeats a press or a start by itself. The result appears after the AI has read, with the time up to which the mail is covered and whether more is left. A request that was not started, not begun or not finished, or whose start got no answer, is shown as that and never as read. A press is the explicit request of MAIL-02 and works at any hour. It replaces no slot, a missed slot stays visible, and no message counts twice. The run sends, deletes, moves and marks nothing. A press uses a subscription that is already held, and paid extra use stays switched off. The buttons are called working only after one real press has passed.

## 09B / Unified Drive Inbox

> The Aidar Inbox replaces both project entry points. Files can arrive through the browser or directly through the provider. One file version enters one processing workflow.

- BOX-01 | Home exposes Inbox, Upload, Open Drive Inbox, pending and failed counts and latest activity. Offer Personal, Vehicle and authorized member-specific Health destinations. Display the cloud account, folder and subject before upload. Health intake never defaults to a shared family folder.
- BOX-02 | Browser file selection and drag-and-drop upload to the selected cloud Inbox. Show progress, interruption, resume where supported, verified arrival and durable receipt. Never store original bytes in the Aidar database, server filesystem or logs.
- BOX-03 | Discover files placed in the authorized Inbox by Drive web, desktop sync or mobile tools without an open Aidar browser. Include eligible nested items and older items moved in. The Owner reports direct placement tested. End-to-end detection and processing within Aidar require separate evidence.
- BOX-04 | Browser completion, provider changes and periodic reconciliation of the same item revision must converge. Distinguish later versions, potential duplicate files and duplicate facts reported by mail. Preserve distinct evidence while counting an underlying event once.
- BOX-05 | Show received, processing, pending review, partially read, failed and complete states with source links and next steps. Indexing alone does not certify extraction or archiving. Without an authorized processor, show the item as pending and leave the original accessible.
- BOX-06 | Reuse existing folder IDs where possible without calling their former projects. Both routes are required for Google Drive. OneDrive remains a historical read-only source by default. An optional writable Inbox requires explicit selection and separate verification.
- BOX-07 | Exclude the migration inventory from fresh intake. Carry unfinished work forward at its last confirmed point. Isolate wrong-person or ambiguous files. Never index known credential files or reprocess completed DICOM studies. Preserve all source and archive locators within their permitted scopes.

## 09C / Granola meeting decisions

- MTG-01 | Extend IN-06 only for explicitly permitted personal meetings. Bind the workspace and approved folder set, or a separately authorized exact note. Verify eligibility before reading content. If a folder filter or ownership boundary cannot be enforced, stop that route. No workspace-wide fallback, public-note sweep or employer data expansion.
- MTG-02 | Show source date, project, permitted participants, decision, action owner, due date, unresolved question and original link when supplied. Distinguish private notes, generated summary and confirmed decisions. Store only permitted extracted facts and provenance. Never copy audio, slides, full notes or transcripts. A suggestion needs evidence and review. No deadline or assignee may be invented.
- MTG-03 | Link existing calendar occurrence, case, Wiki and task proposals. Review, correct, defer or reject. A meeting occurrence, its notes and follow-up mail can describe one obligation. Count it once. Preserve changes, including the prior decision and effective date. A source edit cannot silently change a confirmed decision or an external task.
- MTG-04 | Default to on-demand, read-only external operator access. A confirmed manual summary is a separate user source when the connector is unavailable. Show accessible history, last check and partial coverage. Support no-AI lookup of retained authorized facts. No new scheduler, recording, paid integration or blanket permission follows.
- MTG-05 | From Today, the scheduled occurrence or its project page, choose Prepare meeting. Match the occurrence and authorized project or participant identities. If ambiguous, request a selection without listing unauthorized people. Include the last meeting date, confirmed decisions with changes, obligations by owner, unresolved questions, changed documents and permitted evidence. Label the cutoff, source coverage and unavailable items. Keep suggestions apart from recorded facts. A recurring series is not a meeting occurrence.
- MTG-06 | Build Meeting Brief on demand from existing permitted facts even without AI. Provide a protected route to the original where eligible. No capture, transcript retrieval, invitation, distribution, recurring job or modification of the 06:00 edition. A dated manual note must never be labeled as a verified Granola retrieval.
- MTG-07 | After the meeting, show changed claims beside the last confirmed state. Accept, correct, defer or reject individually. A confirmed decision updates the topic history and next Meeting Brief. A proposed task remains pending until its own permitted action and provider readback. Show unresolved responsibilities at daily review and once on the next relevant day. Reopening a meeting must not duplicate tasks.

## 10 / Actions, calendar and waiting

- ACT-01 | A single item records owner, role, evidence, priority, target, due time, zone, action and blocker. Distinguish proposed, confirmed, submitted, verified, completed, cancelled and disputed facts. Keep pending approval, waiting on others, technical failure and unknown outcome separate.
- ACT-02 | Overdue means an unresolved obligation past its verified deadline. Due today uses the user's local date. A date-only obligation passes at the close of that day. Waiting requires a named party or dependency, start date and next review. Unknown dates create verification work. Snoozing changes the next reminder only.
- ACT-03 | Show calendar and task snapshots, provider, conflicts, recurrence, changes and freshness. Dot or Duet handles calendar reading and changes externally. Preserve the Owner's personal primary Hotmail calendar and approved Todoist targets. Never adopt a company calendar by discovery. Keep external targets user-specific.
- ACT-04 | Before an authorized change, check exact target ownership and current state, both old and new time windows, date, time zone, location, attendees, active and completed duplicates and notification consequences. Preserve the provider object identity on update. Require independent readback. A calendar entry does not establish attendance.
- ACT-05 | Create, change or complete an eligible Todoist task only within the active action policy and with affirmative completion evidence. Maintain one open item per obligation. Duplicate repairs preserve prior state, surviving object and rationale. A deletion, cancellation, series change, external notice, invitation, sharing or RSVP needs its specific authority.
- ACT-06 | Retain the on-demand pending-action workflow (~assimilate with optional local date). Select the exact original and verified run, then process only explicit pending items in sections 11–12 serially. Report verified written, already done, needs approval or blocked. No mailbox sweep, automatic retry of unknown effects or regenerated original.
- ACT-07 | An interactive query over many records is read-only. A correction concerns one identified business event under current permissions. A simple acknowledgment never expands a specific approval. Keep the exact action, target, permitted scope, evidence and outcome. A paused function remains visible with its reason.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- ACT-08 | Treat the user's own sent mail as evidence. A sent reply or forward that settles an item is recorded as handled by the user with its date and reference, and closes the item only when the evidence resolves the obligation. A forward or interim reply is not fulfilment. A sent request to an outside party opens one waiting item due seven days after sending. Do not track automated mail, newsletters, mail among the user's own addresses or a reply that closes a thread. A waiting item closes on a reply only if that reply delivers what was asked.
- ACT-09 | Keep one standing obligation for all pending write-backs, with their count and oldest date. Raise it to high priority when the oldest is more than seven days old. Never create a second one. Write-back kinds are a copy of an original, an addition to a case or experience, an approved update to a living file, a failed external update and a named junk restoration.
- ACT-10 | An appointment found in a source is a proposal with its own identifier, date, time, place and the source line it came from. The same appointment found again is linked to it. Confirmation creates one confirmed record, one dated reminder and one open item. A decline, or seven days without a decision, drops the proposal with one log entry. Nothing unconfirmed enters open items or reminders. A passed date closes tracking of the slot only, never attendance, payment or follow-up. Propose school events per child, each with its cost and reply deadline.
- ACT-11 | An approval binds one identified, immutable proposal or list revision. A new discovery creates a new revision and never edits an approved list. Approval given in another conversation counts only when the user confirms the exact identifier.

## 11 / Dates, subscriptions and relationships

> Preserve inherited lead times for the reference profile. They are business reminders. Local obligations and actual eligibility require their own dated evidence.

| Type | Lead time and outcome |
| --- | --- |
| Compliance | 30 and 7 days. Confirm the applicable entity, jurisdiction and due date. Keep filing evidence and next cycle. |
| Documents and visas | 180, 90 and 30 days per holder, document instance and jurisdiction. Never infer entry permission. |
| Shopping | Returns 7 and 2 days. Warranty 30 days. Label general policies as assumed until applicable terms are verified. |
| Bills and fees | Ordinary bills 7 days, confirmed membership renewals 30, annual fee 30 and 7. Link rebates separately. |
| Contract and invoice | Longer of 60 days or notice period plus 30 before contract end. Check unsettled invoices at 30 days from issue. |
| Health and appointments | Recall or refill 14 days. Confirmed appointment 7 and 1 day. Link OPH without exposing private details. |
| Contacts and school | Default 90-day contact cadence, birthday 7 days. Separate each child's events, costs, attachments, RSVP and dates. |
| Rewards | Each supported expiry gets a 90-day reminder. Keep statement balance and expiry lots separate. |

- DATE-01 | Preserve Watching, Reminder, Done, Lapsed and Retired. Update the same open item at later thresholds. Include all obligations due within 30 days even outside trigger bands. Roll a verified recurrence forward with history. A missed deadline is not completion.
- DATE-02 | One membership per issuer, program, holder and account instance. Track status, fee, term, alerts and history. Reuse an offer across term changes. Alert at first discovery and seven days before verified expiry for relevant offers. Close expired unredeemed open offers as cancelled with no redemption evidence. Reopen on a verified extension when eligible.
- DATE-03 | Flag a new recurring charge or a change exceeding 10%. Compare variable bills with the same month last year. Disclose missing comparators. Keep original currencies. Review responses and unsigned documents after seven days. Preserve selected contacts, last interaction and notes. Sunday lists at most three overdue contacts.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- DATE-04 | Keep the advertised, posted, waived and rebated annual-fee amounts as separate dated evidence, with the linked charge and rebate and a supported net amount. Create the fee reminder only for a supported next charge date. An unknown date creates verification work.
- DATE-05 | The contact cadence applies to the confirmed contact list only. Any verified exchange in mail, calendar or meeting notes resets it. Look up one confirmed person at a time. No enrichment from social media.

## 12 / Domain records and reviews

### Travel, vehicle and household

- DOM-01 | Join flights, bookings, hotels, ground transport and changes with Tripsy and mail evidence. Compare each traveller's passport expiry with return plus six months as a planning signal only. Distinguish destination rules from unknowns. For Hainan Airlines show the last stated balance, source date and expiring amounts. Open the official app or site for current details. Never redeem or purchase.
- DOM-02 | Keep separate approved vehicle histories, mileage, service plans by time or mileage, recall evidence, insurance, registration, renewals and costs. Unmatched odometer photos remain pending. Preserve TripLog, My Car and Aviva reconciliation. Commutes stay distinct from business travel. Time of day alone proves no purpose.
- DOM-03 | Count each fuel purchase, parking session, toll, repair, part and insurance payment once. Preserve gross amount, discount, actual paid, tax, litres, grade, payer, out-of-pocket amount and source class when supported. Preauthorizations, top-ups and quotes are separate. Never fill absent receipt facts from defaults. Maintain the underlying ledgers, maintenance plan, read-only rollup and prior history.

### Work, financial evidence and monitoring

- DOM-04 | Track contract versions, signature, rate, invoice, tax, partial receipts and outstanding amount. Missing proof means unverified. Separate personal, corporate and unresolved evidence. Offer authorized read-only specialist queries with date, coverage and return links. No automatic drafts, posting, approval, payment or filing.
- DOM-05 | Preserve the Owner's Canadian account and slip calendar as a private regional option. Retain evidenced room and contributions, November TFSA/FHSA/RESP and February RRSP reminders, January expected tax and supporting document list and March missing-document review. Do not apply those settings globally.
- DOM-06 | Preserve source-linked local, US, China, international, technology, AI and z/OS coverage. Retain USD/CAD, USD/CNY, CAD/CNY and TSX, S&P 500, Nasdaq, Dow, Shanghai and Hang Seng coverage with timestamps and closures. Apply only active monitors. Separate issuer terms, valuations and reference indices. Keep Monday cloud-capacity checks evidence-only. No provisioning.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- DOM-07 | Keep the inherited domain, record type, banking and tax sub-class and sensitivity class as attributes of every record, with the vocabulary crosswalk in appendix F and the domain-to-service table in section 7.5. A record that fits no single service stays visible in agenda, actions, cases and search.
- DOM-08 | Keep one maintenance rule per vehicle component with its official source, interval, last completed date and distance, latest reliable odometer reading with its date, and next due date and distance. Use a severe-use interval only with documented qualifying use. Only evidenced completed work resets a rule. Show overdue, due, due soon, upcoming and conditional. State a stale odometer and let a passed date still decide. Keep one open item per actionable rule. A handwritten reading on a fuel receipt is a verified odometer reading unless another vehicle is named or it contradicts. Ask for a reading when none is recent.
- DOM-09 | Put a listed vehicle safety concern first, with guidance to stop driving when safe and seek qualified help, and no remote diagnosis. Check recall sources at model level weekly and on any recall notice. A model-level check never clears a particular vehicle: its status stays unverified until a dated confirmation from the retailer or manufacturer. Keep safety recalls, service campaigns, technical bulletins and dealer promotions apart. Raise a vehicle alert only on a first change of status, newly verified evidence, an odometer match that arrives late, a confirmed recall, a material conflict, an error that needs the user, or an estimate that changed. Say so when earlier notices cannot be read.
- DOM-10 | Check each active financial-product monitor every morning. Show the latest published value, the published reference figure, the valuation and the performance of the instruments the product is linked to, where it has them, with the change since the previous report, the distance to each limit in the product's recorded terms, the source and the observation time. Flag in the Morning Brief a verified value that is close to such a limit, and flag it again as reached when it is at or past that limit. The limit and the band that counts as close are verified owner configuration. When a value, a limit or a band is missing or unverified, show it as unknown and calculate nothing from it. Never fill in a level. A flag is information for the user and never advice or authority to trade.

## 13 / Knowledge, memory and statistics

- KNOW-01 | Search authorized OneDrive and Google Drive together by name, metadata, date, person, amount, subject, category and linked business fact. Where authorized, use provider search transiently. Explain which sources and search modes were available. No claim of full-text coverage when only metadata was searched.
- KNOW-02 | Index provider, account scope, stable file identity, name, current location, original link, version, modification time, relationships and relevant locators. Detect moves, revisions, access loss and broken links. Do not retain the document, extracted full text or a reconstructible substitute. Preserve exact prior references. Default OneDrive use is read-only.
- KNOW-03 | Apply sections 13A and 13B. Automatically surface related events, documents, earlier decisions and useful experience with a reason for each relationship. Permit traversal in both directions, user rejection and correction without manually maintaining a graph. Similarity is a suggestion. Never merge, grant access or treat suggestions as verified evidence.
- KNOW-04 | Keep important memories, longitudinal cases, reusable experience and open obligations distinct. Capture eligible facts from accessible authorized conversations only. Connect milestones and blockers to their case. Derive reusable lessons from resolved cases. Surface relevant experience at the next decision. No assumed cross-chat scanning.
- KNOW-05 | Preserve authorized, rebuildable Obsidian-compatible notes with headers, tags, daily links, cases, people and indexes. Do not require Vault access or use notes as a second ledger. Older linked notes remain readable. Authoritative facts and evidence take precedence.
- STAT-01 | Provide dashboard, event index, mail-to-event classification, membership and offers, dates, points, contracts, receivables, contacts, family administration, vehicle summaries, target map, effect history and refresh history. Filter by time, domain, status, source and person. Show totals, comparisons, exceptions, as-of date and coverage. Reconcile every subtotal to its distinct records.
- STAT-02 | Keep daily reconciliation, Sunday review of prior seven and next seven or 30 days, first-Sunday monthly experience and subscription review, January annual expenses, business mileage, deadlines and missing documents, and March evidence gaps. Rebuild summaries without changing source records. Separate currencies and units unless a dated conversion basis is explicitly displayed.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- KNOW-06 | Mark an important memory when a verified fact meets an inherited criterion: it creates, changes or ends an obligation, right or deadline in law, tax, finance, immigration, health, education, employment or contract; a payment, charge, refund or balance change at or above the reference amount, or any new recurring commitment; a decision that changes a case; a reusable obstacle, failure, fix or outcome; a new relationship that needs future contact; a date within 30 days that needs preparation; or the user asks. Exclude marketing, routine notices without effect and duplicates. A fact captured from conversation is written once, read back, and reported as not saved when the store is unavailable. Whatever a person can state or ask for in a conversation with the two live systems can start there in Aidar too, at least as a proposal that the person confirms: a deadline, an open item, a case, an expense, an odometer reading, a health statement, a condition of a relative, a correction, a completion, a rule, a calendar or task change, and a report or an analysis to keep. A proposal is in no total and closes nothing. A kept analysis is labelled as the text of an assistant and is never used as a source.
- KNOW-07 | Keep one living case per ongoing matter with timeline, decisions, obstacles, fixes, outcome, evidence links and open questions. Write an experience only once a case is closed and has a real outcome, with procedure, actual lead times, lessons, warnings, triggers and a re-verify date. Each trigger becomes a dated reminder when more than 30 days away, otherwise an open item. Review experience maturity and triggers monthly.
- KNOW-08 | A fact, a date or an open item that a person says to an external AI client waits until the person confirms it in Aidar. In Aidar the person can allow such an entry to count at once, with one switch for each of these three kinds and for each client. Every switch starts off, and no client can change one. With the switch on, the entry counts at once, is marked as stated and never as verified, is read back, and can be corrected or withdrawn. Health, money, completion, rules and calendar changes always wait, whatever the switches say. An entry that touches one of them waits as a whole, and so does every kind that has no switch. An entry that differs from a verified fact or resembles an existing record waits too, because a person has to choose. Turning a switch off again changes nothing that is already recorded.
- STAT-03 | Provide weekly (Monday to Sunday) and calendar-monthly summaries as separate derived reports. They cite the daily originals and never change them.

## 13A / Automatic cross-drive relationships

> Aidar owns the relationship index across Google Drive and OneDrive. Neither provider needs a native knowledge graph. Users do not need to write links, rename files, synchronize folders or maintain Markdown notes.

### What connects automatically

- GRAPH-01 | Build an initial, bounded inventory within each authorized scope. Represent each cloud item once by provider, connected account, drive and stable item identity. Track revisions separately. Include authorized business events, cases, obligations, people, organizations, topics, appointments and approved source references as distinct objects.
- GRAPH-02 | Detect additions, changes, moves, renames, removed items and access changes. Reassess affected relationships on a new business fact, changed source, user correction or refreshed inventory. Expose last successful coverage and any outstanding changes per drive. Do not require an AI chat to browse existing relationships.
- GRAPH-03 | Normalize names, aliases, dates, language variants, units and identifiers for comparison only. Use permitted metadata, structured facts and minimal locators. When authorized, an external AI may propose semantic associations from relevant source evidence. No file bodies, raw message text, permanent document extracts or full-text replicas in the index.

### Rules for linking

| Evidence available | Expected behavior |
| --- | --- |
| Direct evidence | An explicit authorized source reference or a unique verified business reference within the same scope establishes an evidence link automatically. Retain the precise basis. |
| Corroboration | Matching issuer, subject, time window and transaction context without a decisive reference can suggest a relationship. Show matching and contradictory facts separately. |
| Weak resemblance | A shared surname, file title, amount, nearby date, folder name or AI similarity alone cannot establish a verified link. Leave ambiguous people and unrelated records apart. |
| Conflicting sources | Keep each source, label the conflict and link it for review. Never infer settlement, diagnosis, family access or a duplicate solely from proximity. |

- GRAPH-04 | Each relationship carries direction, type, reason, supporting reference and version, current status, originating actor or rule and review history. Distinguish supported, suggested, user-confirmed, rejected, stale and disputed links. A suggested link cannot change totals, schedule an action or merge evidence.

## 13B / Backlinks, graph view and originals

### Navigate from either end

- GRAPH-05 | Each detail shows outgoing links, backlinks, related records, unlinked suggestions and a local graph centered on the selection. Examples include supports / supported by, renews / renewed by, replaces / replaced by and belongs to / contains. A backlink is the reverse view of one relationship. Never count it as another fact.
- GRAPH-06 | Provide a searchable cross-drive graph and an equivalent accessible list. Select any node to refocus, expand one step, follow multiple steps, inspect a path or return along a breadcrumb. Filter by provider, type, date, subject and evidence status. Visually differentiate weak links and confirmed evidence without relying on color alone. Show why two results are connected.
- GRAPH-07 | Let users accept, reject, unlink, reclassify or correct a relationship. A rejected suggestion stays suppressed through refresh, renames and index rebuild. Materially different evidence can reopen it as a new review with the prior decision visible. A link correction never edits the source file.
- GRAPH-08 | Enforce visibility on every result, relationship, endpoint, path and preview. Never disclose an inaccessible neighbor through its title, count, hidden bridge or search hint. Remove affected visibility immediately upon known revocation. Withhold uncertain access. Preserve valid independently authorized records. Never put private OPH originals or source links into a family summary.

### Worked path • insurance renewal

| Starting point | What the user sees |
| --- | --- |
| 1 • Gmail notice | The authorized assistant identifies a renewal. The event links back to the exact email at its provider. |
| 2 • Google Drive quote | A verified policy reference connects the quote to the event. The detail shows the old and new amounts as quotes or terms, never as payments. |
| 3 • OneDrive policy | The same confirmed policy instance and adjacent term connect the prior policy. Open the original or preview it in place. The policy backlink returns to the quote. |
| 4 • Review | A second household's similar file is absent. A different policy from the same insurer remains separate. Reject an incorrect candidate and confirm the rejection survives a rebuild. |

- GRAPH-09 | Home shows new connections, unresolved suggestions, conflicts and unavailable references within scope. Selecting a number opens the exact evidence list. A relationship index must be rebuildable from authorized source references, facts and recorded user decisions without modifying either cloud drive.

## 13C / Intelligent knowledge search

> Ask a question once across authorized Google Drive, OneDrive and structured records. Return evidence the user can inspect even when no assistant is available.

- FIND-01 | Combine exact identifiers, spelling variants, multilingual aliases, structured filters, keyword ranking, local semantic retrieval and supported relationships. An exact verified reference takes priority over a similar title. Identify which providers and methods participated and what remains unchecked.
- FIND-02 | Find related material from names, topics, organizations, dates and recorded facts without requiring manual links. Give users a review queue for ambiguous people, similar contracts, false duplicates and conflicts. A shared name never merges people. Preserve rejections across reindexing.
- FIND-03 | Support two dates. Show what was effective on a given day and what Aidar knew at that point. A later correction can change the current interpretation without rewriting earlier evidence. Show old and new fields, units, sources, effective dates and reasons. Unknown dates remain unknown.
- FIND-04 | Offer a bounded evidence bundle for a selected question. Include the authorized facts, path, relation type, contradiction, source locator and date. Either assistant can cite that bundle through an approved read route. If evidence is insufficient, return the gap and source links. No ungrounded answer is required.
- FIND-05 | Provide a Knowledge Health view with last successful coverage by account, pending changes, ambiguous pairs, unsupported claims, outdated references and missing expected evidence. Surface new unresolved items in the live summary and Daily Log once per change. Let users resolve, defer or reject them.
- FIND-06 | Meaning-based search is limited to an approved field list. Never store mail or cloud file text, chunks, OCR output or vectors derived from those bodies. Exclude private clinical fields, health filenames and family summaries from the general semantic store. Find medical information through authorized typed clinical queries.

### Acceptance example

Search for an insurance renewal in a second language. Follow the new quote to the older policy on another drive and its mail notice. Identify the changed term and missing payment evidence. Revoke access to the old policy. The next result must omit every path, count and generated claim dependent on it.

## 13D / Multi-Account Integration

### Choose exactly what contributes
- SCOPE-01 | Connect multiple OneDrive accounts and multiple Google Drive accounts concurrently under one Aidar owner. Separate sign-in, provider connection, Inbox routing and inclusion in the relationship index. Each new connection starts with indexing off and no roots selected. Neither login nor an existing mail grant selects a drive.
- SCOPE-02 | Provide Sources with a user-defined alias, provider, drive, connection state, Include in knowledge base switch, allowed folders, exclusions, Inbox destination, last successful scan, current backlog and errors per account. Support pause, disconnect, review and reauthorize independently.
- SCOPE-03 | Before enabling, preview the proposed scope using the owner's folder choices. Identify overlaps and request confirmation of photo and private boundaries. Do not scan a drive merely to calculate the preview. An account may participate only for a selected folder.
- SCOPE-04 | When indexing is off, an independently approved Inbox may still receive files and create permitted business facts. It contributes no file nodes, inferred links, vectors or file search hits. Display its limited mode. Excluded locations cannot be Inboxes. With neither role enabled perform no background file discovery.

### Illustrative settings • synthetic only
| Account | Knowledge scope | Inbox and exclusions |
| --- | --- | --- |
| OneDrive • Personal | Selected Policies and Travel | Deny mobile photos, old albums, private folders and Personal Vault |
| OneDrive • Archive | Off | No reads |
| Google Drive • Household | Selected Receipts | Separately enabled Inbox, no photo sync |
| Google Drive • Intake | Off | Inbox only, no graph contribution |

Each result names its authorized source alias. Multiple copies retain separate provenance. Matching labels, owners or addresses cannot confer access. A cross-account connection is visible only while every supporting grant is valid.

## 13E / Folders that stay out

- SKIP-01 | Never scan OneDrive Personal Vault, whether locked, unlocked, shared indirectly or renamed in the UI. Also deny every user-designated private folder on either provider. The Vault restriction cannot be switched off. If safe classification cannot be proved, block that root.
- SKIP-02 | For document, Inbox and knowledge traversal always exclude designated legacy photo collections and mobile synchronization trees including iPhone Camera Uploads and Samsung Gallery. Provide presets and a folder picker per account. Use stable folder identities. Paths, language and camera brand alone are insufficient. Require explicit review of unknown sync locations before activation. OneDrive Photos is deferred. Do not add photo collection discovery, permissions, indexes, previews or event associations. SKIP-04 still applies to ordinary authorized documents.
- SKIP-03 | Within every purpose, a denied ancestor wins over an included child, Inbox, shortcut, search or manual refresh. Apply to existing and future descendants. Never list inside a denied folder, fetch its files, preview, OCR, classify, embed, summarize, send to AI or include it in totals. An allowed parent listing may reveal a boundary entry. Discard it immediately except for minimal policy identifiers. Never store private names in logs.
- SKIP-04 | An image of a receipt inside an approved records folder remains eligible. No global image ban. No image inspection to decide which folders contain personal photos. A new phone sync location requires updated settings before scanning the affected root.
- SKIP-05 | On exclusion or disconnection, suppress dependent results immediately, cancel work, purge derived content and report cleanup progress. Preserve independently supported facts under their own access and retention rules. Do not alter the user's files. Restoring a backup or reconnecting a drive must never silently re-enable indexing.

> Acceptance inspects provider requests as well as search output. A hidden result is insufficient if a scanner already traversed a denied folder.

## 13G / Personal Wiki

- WIKI-01 | Daily Log answers what happened on a date. A Wiki page answers what is currently known about one subject, how it changed, and what remains open. The graph shows connections. The evidence drawer shows why a statement is present. Offer pages for a person, place, organization, project, property, vehicle, trip or topic.
- WIKI-02 | Show identity and aliases, current supported facts, last verification, conflicts, decisions, obligations, chronology, permitted related pages, original links and a separate user-written section. Select a past date to compare then and now. Every derived statement needs a source revision and locator. If unsupported, display unknown or conflicting. Do not use generated prose as primary evidence.
- WIKI-03 | Generate the page from permitted facts without an LLM. Suggest ambiguous matches, require confirmation for merge and support reversal. Keep manually written text separate through rebuilds. Respect source revocation even for pinned extracts. Do not automatically publish health facts, family relationships, restricted meetings or photo content into general pages. A protected Health page requires the same grants as the underlying record.
- WIKI-04 | Example: a trip page links the booking, a changed date, the decision behind it, a remaining refund task and its receipt. A project page shows the latest confirmed decision and its meeting evidence. A later correction changes current status, preserves authorized history and updates every entrance without changing the frozen brief.
- WIKI-05 | Offer a searchable index, pinned topics and authorized recently changed pages. Pinning saves a reference, not a grant or copy. Support English and Simplified Chinese aliases for the same identity. The first phone view shows current status, what changed, next obligation and the most recent evidence date. Open a fact to see its source or compare its history without losing the original filters.
- WIKI-06 | Allow a user to write, revise and restore their own section without editing the source or approving a machine suggestion. Label authored, source-confirmed, disputed and proposed content. Only current authorized facts support computed claims. A copied source excerpt retains its dependencies. Pending identity links require review and can be undone.
- WIKI-07 | For a project page, open an upcoming Meeting Brief and return to the same topic. After review, show the new decision once across the project, relevant people and chronological views, with one shared action ID. Do not infer membership or family sharing from a name, a meeting attendee list or an alias.

## 13H / Graphiti temporal knowledge and decision history

- TKG-01 | Make the Graphiti model of episodes, entities and time-bounded facts a required Aidar capability. A meeting is evidence of what was reported. A decision needs its own review state. A task has a separate execution state. Never count all three as open actions.
- TKG-02 | From a Wiki fact select Current, Effective on, or As known then. Current uses today on both axes. Effective on uses the chosen business date with today's knowledge. As known then lets the user choose an earlier knowledge cutoff independently. Show both dates, time zone and precision in plain language. The same choices follow the user into the timeline, graph, evidence and meeting views.
- TKG-03 | Show old and new values, effective date, recorded date, source revision, reason and approving actor when authorized. Distinguish a correction of prior knowledge from a later change of policy. Disputed claims and unresolved entity matches stay visible to eligible reviewers, outside the confirmed answer. Never replace a verified fact merely because another source arrived later.
- TKG-04 | Resolve access using current rights even when inspecting the past. A stale link, revoked grant or forgotten source cannot reappear through a historical query, summary, autocomplete, graph, export or restored backup. Retain facts independently supported by an allowed source without revealing the withdrawn one.
- TKG-05 | Graphiti describes the required behavior. The first implementation uses the existing PostgreSQL service. No new runtime subscription, external graph database, model endpoint or copying of source collections is authorized.

### Worked example • Northwind project (synthetic)

The weekly review takes place every Friday. On February 1 the user records Friday as the confirmed day. On February 12 an authorized meeting note establishes that Monday took effect on February 8. The user confirms this correction on February 12. All dates are in February 2027 in the same local zone. Use noon for each query.

| Effective date | Knowledge cutoff | Expected answer | Reason |
| --- | --- | --- | --- |
| February 9 | February 11 | Friday | The change was not yet known. |
| February 9 | February 13 | Monday | The later correction applies retroactively. |
| February 5 | February 13 | Friday | The earlier rule still applied on that date. |

The prior Morning Brief remains frozen. The live page explains the change. No calendar occurrence is moved by the correction. The user can open the source and review a separate calendar proposal.

### Added in RC9

From the launch directive and Technical Architecture 14D. TKG-07 answers an open point of the migration approach. Sources and matrix rows are in appendix H.

- TKG-06 | When the only supporting source of a fact is revoked, forgotten or loses access, withhold the fact and every fact segment that depends on it. Recompute history from the remaining authorized evidence. Leave no shortened interval, placeholder or count that reveals the withheld fact. The fact remains only on independent authorized evidence or a separate manual assertion. A rebuild or a restored backup does not bring withheld segments back.
- TKG-07 | For a record that existed before Aidar, the knowledge time is the inherited recording time at its stated precision when the source row carries one, and otherwise the load time. Keep the load time separately in both cases. Never present the load time as the moment the user first knew. The Migration Mapping names the knowledge-time source of every dataset.

## 14 / OPH V5.0: intake and continuity

> OPH V5.0 defines the health behavior implemented inside Aidar. Transfer eligible structured history once. Preserve native sources without destructive conversion, re-extraction or source replacement.

- OPH-01 | Open directly in the Aidar session under ID-06. Respect the configured member root, active local rules, existing IDs, language and time zone. Support natural-language requests in Chinese and English. Answer a question from view, then row, then source as needed. Cite file and page. An ordinary question creates no processing ledger row, run or view rewrite.
- OPH-02 | Process personal copies supplied by the member. No direct hospital connection is assumed. Resume unfinished ledger rows first. Check new, specifically named and recoverable items including subfolders and old files moved in. Look up both current and historic registries. Preserve source identity across photos of one document, copies and subsequent revisions.
- OPH-03 | Respect the member Inbox convention without demanding an identity match. A different patient stays separate and untouched as OTHER_PERSON. A physician or named contact is not the patient. Hold genuine ambiguity. Never import another person's chart. Only a permitted family summary may cross into the shared area.
- OPH-04 | Read each page in the authorized external workflow. Preserve legible facts, mark uncertain readings, identify unread pages and resume oversized files from the last processed page. Track IN_PROGRESS, DONE, DUPLICATE, OTHER_PERSON, HOLD, PARTIAL, ERROR and SKIPPED. A problem with one file must not block independent files.
- OPH-05 | Never rename, move, delete or overwrite an OPH original. Preserve V5.0's authorized Drive-side archive-copy behavior inside the member root, including source-year or Undated classification, source code and source ID. Keep existing names unchanged. If copying fails, retain the original reference and report the gap. Aidar stores references only. See Gate G2.
- OPH-06 | Preserve original, archive and source ledger links, table outcomes, issue and next step. Check counts and sampled values against evidence, refresh affected views once, update intake position, record one processing run and give a single result with changes, exceptions and questions. No success claim before readback. Reconcile an uncertain result before the one permitted retry.

## 15 / OPH V5.0: health facts and views

- MED-01 | Preserve every supported fact with person, source, locator, date precision, reporting date, raw language, value, comparator, decimal precision, unit, reference range, specimen, method and flag where supplied. Separate clinician findings, member or relative reports, public knowledge and interpretation marked [AI]. Unknown means not recorded.
- MED-02 | Retain one evolving problem per supported condition, certainty and clinical status. Link visits, assessments, orders, referrals, performed procedures, lab panels and analytes, imaging findings, impressions and follow-up plans. Preserve conflicting and preliminary reports. Prefer the final report for display and identify differences. A recommendation or order does not prove execution.
- MED-03 | Separate drug identity, prescription, dispensing and actual use. Retain strength, form, route, duration, instructions and conflicting accounts. Estimate supply end only from recorded dispensing date, quantity and daily use. Label the estimate computed. Preserve allergies and reactions, immunizations, implants and devices.
- MED-04 | Retain dental notation and tooth or implant history with expense links, per-eye vision measures, rehabilitation sessions by region, symptoms, home readings, lifestyle and device periods. Record method, reporter and gaps. Avoid double counting overlapping periods. No inferred scores or diagnoses in the source record.
- MED-05 | Provide the eleven-part Profile covering demographics, allergies, problems and history, medicines, procedures and stays, vaccines, providers and cover, key results, family history, due items and unresolved questions, with sources. Timeline is newest first by event, institution and source. Mark as-of date, AI preparation and source precedence.
- MED-06 | Display latest and previous values, trend chart and source rows for every tracked test. Compare compatible measures only. Retain date basis, detection limits, text findings and conflicting results. Chart one selected result per test and day. Show the comparator where a limit is plotted. Never turn a missing result into zero.
- MED-07 | Surface source-marked critical results, urgent instructions or reported potentially life-threatening symptoms first, with attribution and prompt medical contact guidance. Keep public lookups generic, source-linked and region appropriate. Only the gated AMI workflow may propose a differential opinion. No AI-confirmed diagnosis, prescribing or instructions to change medication or tests.

## 15A / One-click medical review

> Aidar Medical Intelligence (AMI) extends the V5.0 record. The person selects one profile and starts a review from Home, Health or the current report. Medical records and AI opinions have separate histories.

- AMI-01 | Show the selected subject, source coverage, date range, permitted processing mode and latest verified data time before launch. With a valid session and approved defaults, one action prepares a dated review from current results and linked history. Never require re-upload of registered material. Show exclusions and the effect of missing information.
- AMI-02 | Compare the new episode with applicable prior observations, diagnoses, symptoms, visits, therapies, actual use, reactions and clinical reports. Add only permitted family summary facts. Trace each claim to the exact observation and report revision. Use clinician-authored imaging findings. No autonomous DICOM or image interpretation.
- AMI-03 | Offer Elephant, Tiger and independent dual review when each route is authorized and available within the selected subscriptions. Each receives the same eligible snapshot separately. Show agreements, differences, unresolved facts and what each reviewed. Never infer clinical validation from agreement.
- AMI-04 | Build an immediate factual review locally. A separate user-authorized AI stage may require a chat action. Display prepared, awaiting assistant, partial, returned, verified for provenance, superseded or blocked. A launch link, pending task or single response is not a completed dual review.
- AMI-05 | Issue a versioned private report, printable visit brief, questions for the clinician and linked follow-up candidates. Changes stale the affected conclusions. Re-run on request against a new snapshot. Suppress dependent output after access loss. No automatic family sharing, calendar write, order, referral or change to a clinical fact.
- AMI-06 | Put existing urgent instructions and source-marked critical findings first, even when analysis is unavailable. Show contact or emergency guidance appropriate to the user's region. Never require completion of AI processing before seeking help. Missing data, unsupported cohorts or conflicting reports cannot support reassuring conclusions.

## 15B / Medical report contract

Each section has an explicit state, evidence links, source dates and limitations. Use unavailable, not applicable, withheld or pending when needed. Empty sections never mean a normal finding. Apply section 15C before rendering any personalized interpretation.

| Section | Required content |
| --- | --- |
| 01 Current summary | Subject, cutoff, priority source alerts, verified clinical history and coverage gaps. |
| 02 New evidence | Current episode, new and corrected results, excluded or unreadable sources and report status. |
| 03 Abnormal findings | Recorded flags, lab-specific ranges, unit, comparator, date and source attribution. Separate clinical severity from a lab flag. |
| 04 Longitudinal review | Comparable results, chart, prior baseline, changes in method, missing intervals and treatment context. |
| 05 US and Canadian guidance | Separate current sources, population, recommendation, applicable date, strength when published and disagreements. |
| 06 Population context | Applicable cohort, study design, sample basis, uncertainty and reasons for exclusion. Keep statistical distribution distinct from clinical thresholds. |
| 07 Related conditions | Recorded relationships and separately labeled hypotheses. Correlation alone cannot establish causation. |
| 08 Medication review | Actual use versus prescribed, allergies, adverse effects and supported interaction concerns. State coverage limits. No dose instructions. |
| 09 Differential opinion | Under the clinical gate, present possibilities, supporting and opposing evidence, alternatives and unknowns. Separate established diagnoses, possibilities, exclusions to investigate and insufficient evidence. |
| 10 Further evaluation | Separate existing orders from potential tests or checks for discussion with a clinician. Do not place orders. |
| 11 Care discussion | Existing care plan, follow-up timing and source, gated suggestions, and five to eight concise questions for a visit when supported. |
| 12 Evidence register | Claim-to-source links, version, publication date, access date, jurisdiction, evidence grade as published, clinical review status and unresolved disagreements. |

## 15C / Population evidence and release

- AMI-07 | Compare US and Canadian evidence separately. Consider age at measurement, clinically relevant sex, method, units, comorbidities, actual therapy and family history. Use voluntarily supplied ancestry, ethnicity, birthplace, residence or exposure only where the specific guidance or study supports that factor. Keep each concept separate. Do not infer ancestry from names, appearance, language or geography.
- AMI-08 | Match the actual study population and endpoint. Require compatible survey cycles and weighting, adequate precision, appropriate age group, validated methods and disclosure safeguards. Report uncertainty. Never substitute US findings for Canadian norms or a broad Asian category for a specific ancestry. If unavailable say why. No invented percentiles, risks or confidence values.
- AMI-09 | Preserve the original laboratory reference and historical formula. For new supported eGFR calculations use an appropriate validated race-free method. Keep incompatible equations separate. Distinguish regional prevalence as context from an individual diagnosis. Never reuse an adult model for children.
- AMI-10 | Make each interpretation auditable. Keep the clinician's statement, patient report, family summary, computed measure, guidance and AI hypothesis distinct. A clinician confirmation requires independent attributable evidence. No automated prescription, treatment change, personalized medication stop instruction or unverified advice to omit testing.

### Two release profiles

| Profile | Availability |
| --- | --- |
| Records and education | After applicable privacy and product review, offer facts, trends, explanations, clinician instructions, source links and visit questions. No patient-specific diagnostic output through an alternate endpoint. |
| Clinical decision support | Implement and test differential opinions, risk interpretation, interaction alerts, proposed investigations and personalized care suggestions using synthetic data. Keep real use off until intended use, population, clinical validation, regulatory status, lawful processing, required approvals and monitoring are documented for that market and mode. |

- AMI-11 | Apply clinical restrictions to private research, public access, minors, both assistants, saved results, exports and all indirect routes. A personal copy, disclaimer, login or professional review alone grants no exemption. Record regional decisions separately. Hold functions that need paid licensing or approvals. Keep them in the acceptance register.

## 15D / One-click Visit Brief

> Two independent Health actions. Visit Brief gathers recorded facts for a consultation. Medical Analysis opens the distinct AMI workflow. Neither action invokes the other.

- VISIT-01 | From Home, Health, an appointment or a report, generate a dated brief for the selected authorized person in one tap. Default to changes since the last documented visit plus relevant history. If no prior visit is known, show the latest dated records and label the coverage. Allow date, topic and language changes.
- VISIT-02 | Present a one-page summary with an expandable evidence appendix. Include the recorded reason for visit, patient-reported symptoms and dates, clinician-recorded diagnoses, procedures, allergies, reactions, recorded medication use versus prescriptions, measurements, current and prior results, imaging report findings and documented order status. Keep only authorized family summary facts.
- VISIT-03 | Label source, reporter, date, measurement unit, laboratory range, original flag and report status. Preserve uncertainty, gaps, competing accounts and corrected versions. No inferred diagnoses, severity, interpretation, recommendations, generated questions, proposed tests or medication changes. Omit advice even from prior AI reports. Preserve urgent source notices in the record view outside the brief.
- VISIT-04 | Provide an English or Simplified Chinese preview, private print and PDF export. Include source references in the appendix and protected original links in the signed-in view only. No automatic sharing, email, external AI handoff or permanent duplicate. Mark print time and omitted sections.

### Independent acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-49 Visit Brief | With AMI disabled, generate a current and prior comparison. Include a preliminary report, correction, mixed units and conflicting medication stages. No advice, inferred fact, questions or model traffic in preview, print or PDF. |
| AT-50 Visit privacy | Switch subjects, revoke a family grant before export and attempt a stale link. Suppress affected facts and links. No sharing, retained PDF, second login or clinical write. |

## 15E / Apple Health automation retained • iPhone Shortcuts only

- AHL-01 | Offer an opt-in personal iPhone automation for Apple Health. Select supported types and dates on device, starting with steps, walking or running distance, workouts, sleep, heart rate, resting heart rate, HRV and body mass where available. Preview fields, purpose, retention and destination before pairing. No other health source permission follows.
- AHL-02 | Supply a tested Shortcut template and setup guide. Run automatically at user-selected local times using iOS personal automation. Offer Run Now for recovery. Do not create a separate server schedule or change the original briefing. A manually started Shortcut alone cannot pass automated acceptance. This is scheduled synchronization, with no continuous or emergency-monitoring guarantee.
- AHL-03 | Show mode, units, source, period, newest measurement, last verified SQL upload and overdue or partial status. Separate unavailable and unknown from measured zero. Show gaps after a missed slot even if the phone could not notify the service. The next successful run rechecks a bounded overlap. Verify the displayed result against the chosen source.
- AHL-04 | Preserve source corrections and avoid overlapping phone and watch totals. Never infer deletion from an empty read. Keep wellness observations separate from clinical examinations. No disclosure to Granola, general Wiki, Graphiti knowledge paths, widget, family or AI. Disconnect immediately stops uploads and offers a separate retention decision.

## 15F / Examination detail and provenance

- EXAM-01 | From Health filter by authorized person, date, institution, category and test. Open each distinct examination, even without a visit or with multiple examinations on one day. Show every panel, result and source revision, including normal, qualitative, comparator and missing values. Keep collection, performance and report dates separate. Show findings, clinician comments, orders and follow-up as recorded.
- EXAM-02 | From any result open all historical rows. Compare compatible results, date ranges and related measures. Every chart point returns to the exact exam, report revision and source locator when available. If only an import record exists, say so. Never manufacture an original or silently join unlike units or methods.

## 16 / OPH V5.0: care, family and audit

- CARE-01 | Preserve health status, dated change reports, combined review after important reports or on request, reusable topics, specialty and portable summaries, translations labelled with original terms, source index and yearly expenses. Keep a separate AMI discussion sheet with context and five to eight questions, plus English when appropriate. Refresh a bilingual Chinese/English emergency card with key facts, contact and doctor.
- CARE-02 | Keep sourced due lists, appointments, appointment changes, orders and follow-ups. Record requested external calendar or Todoist outcomes only from verified evidence. External AI may inspect only the requested OPH sender, folder, period or events. Preserve attachment intake in the authorized Drive workflow. Group explicit member statements by chat day, cite the reporter and exclude casual talk.
- CARE-03 | Keep coverage, benefits, invoices, claims, provider receipts, write-offs and member tax selections. Count each invoice once. Outstanding equals discounted invoice minus provider receipts minus write-offs. Separate patient and insurer amounts, approval and payment, service and payment years and each currency. Never infer a tax decision.
- FAM-01 | Preserve one shared 80-Family space per authorized family. Reuse the existing folder or shortcut and effective provider access. No second consent or identity workflow in Aidar. A relationship or matching name alone grants nothing. Family access never opens another member's private root. No automatic sharing or provider permission changes.
- FAM-02 | Shared summaries contain people, directed relationships and family-relevant conditions with source class, age at onset when known, certainty and contributor. Exclude originals, source links, contact details, identifiers and expenses. Keep restricted topics out unless explicitly requested under V5.0. Omit REVOKED and WITHDRAWN rows from views.
- FAM-03 | Maintain Family Tree and History Summary by condition, member and relationship. Preserve unknown biological status, uncertain evidence and partial dates. Shared editor access is the existing family authorization. Legacy consent columns stay historical. No genetic inference. Append same-ID corrections and record writer instance. Keep both people until a requested merge is confirmed. Retain change history. Remove inaccessible material from counts, search, previews and summaries on access loss.
- FAM-04 | Audit access, changes, grant changes and denied attempts with minimum necessary metadata. Preserve who acted, on which scope, when and with what result. Keep operational audit separate from clinical facts and OPH question logs.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- CARE-04 | Questions for a clinician are an OPH V5.0 function in the records and education profile. Provide the question sheet (context plus five to eight questions, with a version in the language of the visit when that differs from the member's language) and the questions part of the dated health report as outputs labelled as prepared by AI. They stay available when clinical decision support is off. They never appear in the Visit Brief and never contain a diagnosis, a prescription or advice.
- CARE-05 | A topic summary reuses the existing topic for the same subject, is merged with another or stopped when the member asks, and states that it is a tracking topic, not a diagnosis.
- CARE-06 | A health appointment, order or follow-up reaches an external calendar or task list only on the member's request in the interaction at hand. The general qualified calendar rule and the general filing action never apply to health items.

## 17 / Public use, privacy and design

- PUB-01 | Localize interface and AI outputs independently of source language. Provide English and Simplified Chinese initially. Support international dates, time zones, daylight saving, decimal conventions, currencies, units and regional settings. Keep original units and source precision. Changing zones must not duplicate a brief or misplace an all-day obligation.
- PUB-02 | A user can inspect active connections, data categories, purpose, last update and gaps. Support disconnection, authorized export, correction, retention review and account closure. Explain what remains at the source and what Aidar can remove. Ending service cannot delete a cloud original or another member's records.
- PUB-03 | Keep user data out of cross-user results, notification previews, shared device history, public logs, examples, support exports and public code. On sign-out clear private views. Preserve original provider authorization even for a shared device. No offline private archive by default. Show connection or stale status. Do not replay an uncertain edit on reconnect without reconciliation.
- PUB-04 | No government, health-card or VIN numbers, passwords, secrets or OTPs in Aidar business content or logs. Mask permitted account, card, line or membership references to at most three trailing characters. Do not expose private OPH clinical references in shared views. Do not ingest credential files or bulk personal data for onboarding.
- PUB-05 | Before opening a market, document applicable privacy, health and minor-data obligations, data locations and transfers, provider terms, purpose and retention, access rights, incident handling and deletion. Restrict unsupported processing or markets. A personal copy does not establish legal clearance. No new Aidar identity challenge is proposed.

### One product mark and three independent designs

| Theme | Art direction |
| --- | --- |
| Classical Heritage • default | Deep forest green #163C34, champagne gold #D8BE89 and ivory #F4EBDD. A refined A mark, serif headings, fine architectural lines and rounded panels. |
| Grace & Light | Optional Christian theme. Deep blue, restrained gold, stained glass and light. No religious content assumed for other users. |
| Toronto Winter | Snow, lake light, skyline and icy blue. The setting is visual and does not set geography. |

- UX-01 | Provide an install path and a normal browser fallback. Keep typography readable, figures aligned, labels explicit, focus visible, keyboard navigation complete and text scalable. All themes preserve the same density, data and actions. Create distinct artwork independent of TaxFinanceAI.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- PUB-06 | A hospital or clinic record reference keeps the OPH form of type, issuer and last four digits, and is shown only inside that person's private health scope. It never appears in a shared, family, general, widget, exported or AI-bound view. For a government ID or health card keep type and issuer only.
- PUB-07 | At transfer, a legacy value that is a government ID number, health-card number, vehicle identification number, password or one-time code is not loaded. Load the row with that field withheld, count it as held, and leave the legacy workbook as the historical record. Every new output masks, even when it quotes an inherited row.

## 18 / Delivery evidence and recovery

### Evidence available on 27 December 2026

The Owner supplied Elephant's report of an interactive Balnexa synthetic-environment test. A snapshot was written and read through another interface. Reusing the request identifier created a second snapshot. No posting was reported and the ledger version stayed at 32. No TaxFinanceAI write was tested. This is evidence of an interactive capability only.

| Capability | Decision |
| --- | --- |
| A • Direct submission via MCP | Preferred candidate. Aidar write, mail extraction through to readback, unattended operation and exactly-once business effect remain unverified. |
| B • Drive exchange | Conditional recovery option only. No routine second intake or full mailbox export. Verify permission and reliability separately. |
| Watch | Aidar owns one closing Watch. Monitor Gmail events, Outlook slots and Inbox gaps independently. No separate 07:00 job. |
| Duet | Separate external choice. No assumption of write access based on Claude usage elsewhere. |

- REL-01 | The same submitted request must yield the same business outcome and receipt. A second request, assistant or channel reporting the same fact must resolve to the same event and target effect. Link extra evidence without creating duplicate tasks, totals or alerts. A changed fact is a revision. Conflicting reuse must be held, never silently overwritten.
- REL-02 | Acknowledge separately received, checked, saved and independently verified. Reconcile pending and unknown outcomes against the actual record before retry. Restore only proven gaps. A fallback item arriving after successful direct processing must have no duplicate effect. Preserve the user's later correction.
- REL-03 | Detect missing runs, stale checkpoints, partial sources, rejected records, failed effects and absent receipts. Show affected period, count, owner, evidence and next step. Distinguish complete, partial, blocked and failed. A missed intake or unseen email cannot be reconstructed from an empty queue. Ask the authorized external operator to recover missing source coverage.
- REL-04 | If approved and available, B carries only minimal protected structured facts and necessary source references, with status and controlled retention. No OPH original, mail body or raw attachment. Without an eligible fallback keep the gap open. Recovery does not alter a frozen brief or closed run.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- REL-05 | Claim unattended operation for a route only after three consecutive eligible real scheduled core passes without manual intervention. Manual and synthetic runs never count.

## 19 / Custody, transition and retirement

- DATA-01 | Aidar's own structured PAA and OPH business records belong in PostgreSQL. Preserve the distinction between those facts and source content. Mail stays with its provider. Google Drive and OneDrive originals remain under provider control. No cloud file or full-text replica enters the database, backups, search store, logs or public repository.
- DATA-02 | Complete one separately approved transfer of eligible PAA and OPH structured history to Aidar. PostgreSQL becomes the only operational business store. Cloud originals and historical workbooks remain intact. No recurring sync of old ledgers and no runtime dependency on either project.
- DATA-03 | Preserve every active and historical row, version, local rule, grant, unresolved issue, attachment relationship, locator, working calculation and view meaning. Preserve compatible private OPH clinic record references within their authorized scope. A source permission loss must block source viewing and any dependent sharing. No silent replacement with another file of the same name.
- DATA-04 | Use Cloudflare Workers with Static Assets for the PWA, application, MCP and bounded scheduled work. Neon PostgreSQL stores business records, graph, memory and receipts. Providers retain originals. Publish only sanitized code and synthetic fixtures. Verify capacity and recovery before registration expands.

### Transition milestones

| Stage | Evidence required to leave the stage |
| --- | --- |
| 0 • Scope and proof | Owner decisions, verified baselines, isolated end-to-end tests of each claimed route. No production change. |
| 1 • Working product | Sign-in, two-user isolation, Home, details, corrections, cloud links and readback. Partial releases clearly label unavailable functions. |
| 2 • Full parity | Every PAA and OPH domain, exception path, local rule, external handoff and regression test has a disposition. No hidden omissions. |
| 3 • Parallel verification | Read-only comparison of totals, IDs, samples, versions, grants, pending work and source links. Zero duplicate external effects. Demonstrate restore and rollback. |
| 4 • Owner cutover | Freeze overlapping writes, reconcile the final delta, activate a single successor per role, verify real results, then retire superseded PAA and OPH projects. Preserve history and external AI roles. |

## 19A / AI subscription and cost controls

> An active paid ChatGPT or Claude subscription is required. Dual review requires both. All other tools, hosting and integrations must stay within no-charge terms. No metered AI API or paid add-on. Free AI plans are outside scope.

- COST-01 | No paid API key, AI token billing, commercial SDK, trial credit, additional subscription, extra paid tier, proprietary paid data feed or paid signing and distribution account. No automatic upgrade. Check the license, permitted reuse, platform tier and actual account before enabling each path. Free access to a page is not redistribution permission.
- COST-02 | Use the current domain and verified Cloudflare and Neon free allowances only. Domain renewal, hardware, electricity, network and a user's separate choices remain outside the software budget. Disclose these separately. Never promise that unlimited public operation, storage or compliance is free.
- COST-03 | The subscription is an external operating prerequisite. Do not require account matching, a billing check or another login. If a subscribed route is offline, preserve access to existing facts and Visit Brief. Verify actual capabilities separately.
- COST-04 | When a connector, evidence license, medical clearance, audit, storage, backup or quota requires spending, stop the affected operation before charging. Show reason, last coverage and a safe fallback. Retain pending work and monitor limits. Never evade limits through extra accounts or silent provider changes.
- COST-05 | Give the Owner a capability register by provider, market, version and operating mode. Report cost evidence, tests and limitations before release. Allow component launches with disclosed restrictions. A blocked requirement remains open for full acceptance. No free-path failure can authorize retiring an active legacy function.

### Important external constraint

Test the subscribed operators for Gmail push, the 15 Outlook slots, the 06:00 brief and independent MCP readback. No Gmail polling.

## 20 / Acceptance: product and operations

> Run these tests with invented records and two unrelated users first. Save expected and actual outcomes, timestamps, source scope, object references, before and after counts, and independent evidence. A private test cannot establish public readiness by itself.

| Test | Pass condition |
| --- | --- |
| AT-01 Sign-in | A Google and a Microsoft user can independently register and return. No extra Aidar challenge, matching or mandatory connector. Similar display names expose nothing across users. |
| AT-02 Isolation | Direct links, search, totals, exported results, preview, logs, recent items and AI queries exclude all foreign records. A revoked user cannot revisit a restricted detail. |
| AT-03 Home | Reproduce section 05. The seven category memberships for overdue, due, waiting and approval resolve to five unique items. Each count opens the exact set. An unavailable source never shows a false zero. |
| AT-04 Details | Opening B reveals both providers and mail provenance. Test allowed preview, refused embed, moved file, later revision, revoked access and unavailable app. No copied originals. |
| AT-05 Choice | Switch both chat links while a task is pending. No new writer, changed rule, transferred private payload, duplicate task or automatic change to an external service. |
| AT-06 Direct write | An external assistant extracts one synthetic message, submits a fact to Aidar and independently reads the persisted fields. Fail on missing evidence, wrong scope or duplicate effect. |
| AT-07 Duplicate | Resend with same request, new request, changed source reference, concurrent assistant and delayed B delivery. One event, one effect and one amount. Different legitimate events remain separate. |
| AT-08 Interruption | Lose the response after save, then change the record manually. Recovery finds the prior result, preserves the user's edit, logs conflict and does not resend an external action. |
| AT-09 Unattended | For the reference 06:00 path, demonstrate three consecutive eligible real scheduled core passes with no manual intervention. Check source coverage and event effects separately. No simulated or interactive run counts. |
| AT-10 Failure | Fail MCP, Drive and the whole source run separately. Test fallback only when enabled. Detect the missing run even with no submitted items. Never claim that unseen mail was checked. |

## 21 / Acceptance: business scenarios

| Test | Pass condition |
| --- | --- |
| AT-11 Daily service | Verify all twelve sections, private delivery evidence, exact retrieval and one closing Watch. A subsequent correction updates Home and Daily Log but leaves the original byte-for-byte or textually exact. |
| AT-12 Mail coverage | Use more than 40 messages, a missed page, a forward, a junk false positive, a sent response and a prior backlog. Resume without skipping or repeating. Forbidden folders and unapproved effects remain untouched. |
| AT-13 Task and agenda | One school request in two sources, a reschedule across time zones, an already completed task and an unapproved cancellation. Correct target preserved, no unexpected notices or duplicate effects. |
| AT-14 Finance and vehicle | A top-up and parking receipt, a fuel hold and final receipt, a fee and rebate, partial invoice receipt and a quote give correct distinct totals. Unknown tax stays unknown. No posting. |
| AT-15 Knowledge | Search both drives, follow two evidence relationships, reject a false association, reopen the correct original, and verify the relationship stays rejected after refresh. |
| AT-16 OPH intake | A duplicate, wrong patient, ambiguous page, changed source, unreadable page, pre-registered DICOM and a good file yield independent accurate statuses. No original is altered. |
| AT-17 Health | A preliminary and final report, incompatible units, limit value, prescription without use and incomplete visit remain correctly distinct. Check timeline, trends, care plan, card and linked correction. |
| AT-18 Family | Existing authorized editors see summaries only. Test unrelated user, one-direction relationship, revoked row, restricted topic, shared-space loss and merge confirmation. No private root traversal. |
| AT-19 Portability | Switch language, time zone, theme, device and AI. Verify currency and date precision, screen reader labels, keyboard navigation, 200% text size and provider return paths. |
| AT-20 Retirement | Reconcile effective legacy requirements, access and unresolved work. Simulate rollback and controlled resumption. Do not retire a project on unresolved loss, duplicate writing, wrong results or access leakage. |

- QA-01 | Review at most three rounds independently for each delivery step, later rounds limited to changes. Fix blocking loss, security and incorrect-result defects. Log nonblocking findings with impact for the next version. Hand remaining risks to the Owner after the last round. Never silently waive a function.

## 21A / Intake and migration acceptance

| Test | Mandatory evidence before claiming support |
| --- | --- |
| AT-21 Gmail | No notification means no routine read. Deliver two synthetic notifications including one overnight and replay one. Verify exact target reads by the designated operator, no unrelated reads and one disposition per message. |
| AT-22 Incremental intake | Test multiple messages with equal timestamps, a delayed message, eligible attachment, forwarded evidence and a repeated result. Prove only new, changed or unresolved items are processed. One receipt per business effect. |
| AT-23 Outlook | Demonstrate 15 planned slots from 08:00 through 22:00 local. Test missed final run, clock change and independent folder recovery. Include 22:01 and 07:59 arrivals at 08:00. No overnight check. |
| AT-24 Morning boundary | One 06:00 edition shows Outlook cutoff and Gmail evidence. No scheduled mail read at 06:00. The 08:00 results update the live view only. |
| AT-25 OPH | Enter through each supported provider in separate workspaces. Open health by menu and direct link with a valid Aidar session. No OPH authentication, matching, extra prompt or Google requirement. Denied source access affects only that resource. Sign-out closes OPH access. |
| AT-26 Graph | Reproduce section 13B without manual links. Traverse both directions and inspect reasons in graph and list. A same-name file in another account never merges. A rename preserves the valid link. Rejection survives rebuild. |
| AT-27 Visibility | Revoke one source and one family scope. Test cached detail, counts, full graph, paths and suggested connections. No denied data, relationship hints or reachable original remain. |
| AT-28 Two routes | Upload via PWA and replay the cloud change twice. Place another original directly in Drive with the app closed. Verify one receipt per revision, correct source links and equivalent processing. |
| AT-29 Independence | Block legacy projects and operational workbooks. Test new intake, health correction, brief, search, family summary and verified AI write. No legacy service calls. |
| AT-30 One-time migration | Rehearse twice, apply a final delta and reconcile identifiers, grants, original pointers, exceptions and effects. Demonstrate rollback after a new correction. |

Verify event delivery, unattended writes, approvals and time windows independently. See https://help.openai.com/en/articles/10291617

## 21B / Visual and knowledge acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-31 Visual overview | At 390x844, 820x1180 and 1440x900 CSS pixels, verify first-view priorities, desktop columns, phone reflow, tablet split, rotation, all themes and densities. At 200% retain action access without page-wide horizontal scroll. |
| AT-32 Color and data | Inspect all 13 services with keyboard, touch and accessible lists. Compare every plotted bucket to the exact filtered IDs. Check mixed currencies, sparse history, missing days, revised snapshots and changed permissions. |
| AT-33 Widget setup | On iPhone and iPad, install the free helper from a clean start. Add small, medium and large tiles. Verify private default, module selection, themes, enabled counts and protected routes with no paid unlock or second identity test. |
| AT-34 Widget isolation | Try wrong device grant, expired grant, lost network, account switch and revoked access. Deny all non-summary calls. Examine actual payload, logs, cached image exposure and next refresh. Document OS limitations. |
| AT-35 Search quality | Run the frozen bilingual relevance set. Measure exact, alias, lexical and combined rankings. A different person with the same name stays distinct. Disable vectors and confirm coverage labels and useful exact results. |
| AT-36 Time and change | Enter a retroactive correction. Query by effective time and by knowledge date. Verify both histories, field differences, unchanged original, no double count and persistent rejected edges after rebuild. |
| AT-37 Grounded answers | Follow a two-drive path with contradictory sources. Verify citations, insufficient evidence and a single missing-evidence alert. Revoke one bridge and check search, suggestions, MCP bundles, answers and totals. |
| AT-38 No replicas | Use unique synthetic body markers. Inspect all stores, queues, embeddings inputs, backups, exports and logs. Reject body, OCR, private health and family input to the general vectorizer. Confirm no remote embedding request. |

## 21C / Medical and cost acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-39 Current review | Start from a corrected current report. Include final, prior, limited, differently measured and missing observations plus a wrong-person file. Show all 12 section states, correct precedence and precise source links. |
| AT-40 Population fit | Use separate US and Canadian study fixtures. Reject wrong age, ancestry substitution, weak sample, incompatible method and missing weights. Use race-free eGFR for eligible new calculations. Preserve the historical method. |
| AT-41 Clinical gate | With clinical use off, probe UI, API, MCP, search, export and stale links. Ensure no restricted opinion escapes. With synthetic gating enabled, show supporting and opposing evidence and proposed questions without writing diagnoses or orders. |
| AT-42 Dual review | Compare two independent returns against one pinned input. Simulate disagreement, a fabricated reference, timeout and duplicate callback. Reject false provenance. A missing second review stays partial. No silent sharing. |
| AT-43 Family and deletion | Use only the authorized summary. Revoke it during a review. Block return and prior dependent sections, invalidate derived artifacts and prevent disclosure in widgets, exports, summaries, audit text or follow-up actions. |
| AT-44 Critical evidence | Show source-marked urgent instructions before model response, including provider outage. Do not confuse an ordinary lab flag with severity. A failed interaction search cannot claim no interaction. Verify the visit sheet. |
| AT-45 No-charge build | Reproduce the build and synthetic checks with no paid key, additional subscription, trial or paid desktop tool. Inspect dependency notices, service settings, network trace and disabled billing routes. A separately billed connector stays blocked. |
| AT-46 Quota exhaustion | Inject quota exhaustion, unknown pricing, insufficient space and unavailable backups. Stop before charge. Preserve receipts and unresolved work. Verify safe recovery, no hidden retry costs and no automatic upgrade. |
| AT-47 Subscribed automation | With subscribed operators prove routing, actual reads, deduplicated write and independent readback. Test an outage. No paid API fallback or mailbox rights inside Aidar. |
| AT-48 Rebuild and restore | Rebuild graph, snapshots, trend series and optional vectors twice from approved facts after isolated restore. Recheck grants and negative controls. No replay of notifications, widget secrets, AI analyses or historical writes. |

## 21D / Acceptance: scope and privacy

| Test | Required result |
| --- | --- |
| AT-51 Four entrance continuity | Start a renewal in the PWA and resume it in each authorized client including the Aidar AI Project. Also ask Dot for a renewal, open the same event in the PWA and continue in Duet. Compare allowed evidence and version. No forwarded transcript, mailbox scope or change of operator. |
| AT-52 Multiple accounts | Connect two accounts of each provider, including colliding item IDs. Enable one per provider. Prove independent coverage, one identity per revision, no discovery on disabled accounts and no implicit merge on email. |
| AT-53 Inbox only | Upload and drop into an authorized Inbox with graph off. Verify receipts, zero graph entries or semantic hits and no sibling scan. A denied Inbox blocks both paths. |
| AT-54 Photo and private boundaries | Use old photos, iPhone, Samsung, a private folder and a simulated Vault, including localized names and nested allows. Inspect request traces for zero child listings below those boundaries, file reads, derivatives or AI submissions. |
| AT-55 Moves and bypasses | Rename an excluded folder, move an indexed folder into it, substitute a shortcut and lose a parent grant mid-page. Deny traversal, old links, totals, tool output and stale job publication. |
| AT-56 Revocation and restore | Switch an account off during a job. Check immediate invalidation, dependency cleanup, alternate evidence, inaccessible old versions and restore without resurrection. Reconnect requires explicit selection. |

## 21E / Acceptance: memory and operations

| Test | Required result |
| --- | --- |
| AT-57 Search to workspace | From Home find a renewal, expand one evidence path, open a permitted source and return with filters intact. Also enter Today without a query. Verify phone, tablet, keyboard, reduced motion and list parity. |
| AT-58 Memory continuity | Replay one event from both assistants. Check one log effect, linked case, one verified open action, dated evidence, next morning recall, closure and no repeated reminder. |
| AT-59 Corrections and forgetting | Correct a deadline, reject a false association, forget the memory and replay after restore. Verify lineage, no stale recall or hidden count, original brief unchanged and current access enforced. |
| AT-60 Shared family boundary | Remove a family grant between search and open. Verify fresh denial in PWA, both tools, summaries, widget and historical recall. No clinical fact enters the general experience index. |
| AT-61 Serverless restart | Interrupt a page, redeliver Cron and race two leases over a DST boundary. Check one committed receipt, no cross-tenant pooled state, one local edition and one closing Watch. |
| AT-62 Free capacity and recovery | Measure CPU, request, storage, compute and transfer headroom. Exhaust a synthetic budget. Show degraded coverage without paid fallback, then restore an independent copy and report measured loss and recovery time. |

## 21F / Acceptance: integrated daily use and source boundaries

| Test | Required proof |
| --- | --- |
| AT-63 Morning without prompts | On a real iPhone at 390 x 844 open Today without AI. Identify the next meeting, decision, urgent conflict and one missing source without scrolling. Verify exact filtered counts. |
| AT-64 Owner day through tomorrow | With ordinary permissions follow a changed meeting, trip itinerary, renewal, lab, evening review and next day. Keep one account and record taps, time, errors and returns. No API shortcuts. One open item carries forward once. |
| AT-66 Shortcut limits | On a real iPhone prove scheduled delivery through Workers to Neon and back to the PWA with one verified receipt after a replay. Record manual and scheduled behavior locked, offline, after reboot and after permission change. An empty read is unknown. No fallback credential or false zero. |
| AT-68 Source overlap | Compare phone and watch overlaps, DST sleep, duplicate workouts and period revisions. Reconcile to chosen source or flag uncertainty. Preserve raw units and never add snapshot to samples. |
| AT-69 Health separation | Revoke pairing during upload. Verify no stale write. Check household, Wiki, widget, general AI, cache and logs for absence of health readings. Verify data retention choice independently. |
| AT-70 Meeting eligibility | Use authorized folder, unrelated note, changed workspace and insufficient filtering. Verify no out-of-scope reads, transcript requests or workspace-wide fallback. Mark inaccessible history partial. |
| AT-71 Meeting decision | Review a summary with a proposed action missing its owner and deadline. Link a revised note and follow-up email to one event. No external action until authorized and independently verified. |
| AT-72 Meeting revision | Amend a confirmed decision, revoke its source and age another note beyond the plan window. Preserve independent evidence only. No invented deletion, reassignment or recurring polling. |
| AT-76 Wiki reconstruction | From a trip show current and past decisions, original sources, refund and itinerary. Disable AI and rebuild. Preserve authored text and confirmed chronology. The frozen brief stays intact. |
| AT-77 Wiki identities | Use two same-name people and bilingual aliases. Test merge review, split, source conflict, forgotten record and expired family grant. Historical search never reveals restricted links. |
| AT-78 Exam completeness | Use two same-day exams, multiple panels, a qualitative result, comparator, missing value, correction and incompatible units. Reconcile exact row IDs and return from history to correct revision and locator. |
| AT-82 Resource pressure | Measure database plus indexes, request CPU, compute and transfer under synthetic document and graph volumes. Simulate 70% and 85% thresholds. Verify protected work, visible backlog, safe retry and no paid fallback. |

## 21G / Acceptance: Graphiti, Personal Wiki and Granola

| Test | Required proof |
| --- | --- |
| AT-83 Graphiti two-clock replay | Run the Northwind fixture for February 9 as known on February 11 and 13. Expect Friday then Monday. For February 5 as known on February 13 expect Friday. Verify exact source and cutoff. |
| AT-84 Late correction and conflict | Ingest two conflicting reports in reverse order with one unknown effective date. Preserve both as unresolved until reviewed. Resolve once and test exclusive upper bounds, precision and unchanged historical knowledge. |
| AT-85 One decision across clients | Replay one approved decision through PWA, Dot, Duet and the configured project under equivalent grants. Verify one revision, one decision and identical time filters. An unauthorized client sees no trace. |
| AT-86 Wiki evidence and authorship | Pin a bilingual topic and edit its personal section. Rebuild it after a source edit with AI and vectors disabled. Confirm authored text, current fact, reason for change and permitted source under both dates. |
| AT-87 Meeting Brief on iPhone | Open a recurring meeting in Today, prepare the exact occurrence and inspect a prior decision, open obligation and missing source. Disable AI. Return to Today without losing the selection or sending any message. |
| AT-88 Granola failure modes | Use a restricted folder, a changed workspace, an expired window and a rate limit. Confirm no broad fallback, hidden meeting count, unverified coverage advance, or full transcript retention. |
| AT-89 Post-meeting reconciliation | Replay a note, a revised summary and matching email. Review one ownerless action, reject another and approve a decision separately. Assert one case, no invented due date, no external write and one pending obligation. |
| AT-90 Revocation and rebuild | Revoke one of two supporting sources during an open Brief. Cancel stale responses, remove restricted paths from all views, then rebuild and restore. Independent evidence survives. No write, repeated alert or leak. |
| AT-91 One continuous day | On a real iPhone start without AI, prepare the meeting, review a permitted synthetic note, inspect updated Wiki history, close the day and resume tomorrow. Confirm one carryover, one original brief per day and no duplicate task. |

## 21H / Acceptance: baseline parity

> Added in RC9. These 58 checks prove that Aidar does what OPH V5.0 and PAA V3.4 R10-C01 do. Each check names its matrix rows and fixtures in the Acceptance Register RC9. All are NOT_RUN. Synthetic evidence comes first. A private comparison with the live baseline is a separate evidence class and needs the Owner's authorization.

| Check | Required proof |
| --- | --- |
| BPC-OPH-01 OPH standing rules and precedence | The seven standing rules hold in every health path. Precedence is the member's current request, active local rules, the project instruction, then the references. Imported text is never followed as an instruction. |
| BPC-OPH-02 OPH intake batch | A batch runs check, write and close. An interrupted run is finished before new files are taken. Row counts and sample values are read back. One run row is written per processing run with its next step. |
| BPC-OPH-03 OPH intake statuses | Each file ends in one inherited status: done, duplicate, another person's document, on hold with a question, partial with the unread pages named, failed after one retry, or skipped. A copy under another name links to the first source. |
| BPC-OPH-04 OPH archive by copy | The original is never moved, renamed, changed or deleted. The archive copy follows the inherited name pattern and source code. An existing archive name is never changed. A failed copy keeps the inbox reference. |
| BPC-OPH-05 OPH special sources | Imaging study, several photos of one document, archive file, audio or video, oversized file, changed file and credential file each get the inherited treatment. Unread rows are never reported as absent. |
| BPC-OPH-06 OPH row versions | A correction is the next version of the same row. A wrong row without replacement gets a version marked entered in error. The current value comes from the latest version only. If that version is entered in error, replaced by a different record or without an authorized source, no value is current and an earlier one is not shown again. Conflicting evidence is kept as two rows and one issue. After transfer each version keeps its inherited writing time as its knowledge time, and the load time is kept apart. |
| BPC-OPH-07 OPH value and date fidelity | Raw text, decimals, unit, range, limit sign and language are kept as written. Dates keep their precision. Event date, report date and writing time stay separate. Nothing is converted in the data. |
| BPC-OPH-08 OPH identifiers and record numbers | Row, source and run identifiers keep their inherited forms and continue their sequences. A clinic record reference shows type, issuer and last four digits inside the private health scope only. A government ID or health card shows type and issuer only. |
| BPC-OPH-09 OPH problem list and non-inference | A problem keeps the certainty its source gave. A prescription is not use, an order is not a test, an appointment is not a visit and silence is not absence. The assistant's own inference is never a problem row. The five voices stay apart. |
| BPC-OPH-10 OPH medication stages | Prescribed, dispensed and actually used are three lists. A run-out date appears only when dispensing date, quantity and daily use are all recorded, and is labelled computed. Two sources that disagree are both shown with a question. |
| BPC-OPH-11 OPH Profile and Timeline | The Profile shows its eleven parts with sources. The Timeline lists date, type, event, institution and source, newest first. Both are rebuilt from facts and carry an as-of date. |
| BPC-OPH-12 OPH Health Trends | The tracked set and member additions are kept. One value per test and date is charted. Results are joined only when test, unit and method match. A value below the detection limit keeps its sign. Each point returns to its source row. |
| BPC-OPH-13 OPH care outputs | Status, dated report, combined review, topic, specialty and portable summaries, translation with original terms, source index, yearly expenses and the emergency card are produced from recorded facts. An empty card field says not recorded. A topic summary reuses the existing topic for the same subject and says it is a tracking topic, not a diagnosis. |
| BPC-OPH-14 OPH visit preparation and questions | The question sheet with context and five to eight questions is available with clinical decision support off. The Visit Brief contains recorded facts only and no generated question. Both exist and neither replaces the other. |
| BPC-OPH-15 OPH due list and calendar | Open orders, planned follow-ups and appointments are listed by date with their source and worded as no completion record seen. A calendar entry or task is created only on the member's request in the interaction at hand, and never twice. |
| BPC-OPH-16 OPH check mail and statements | Mail is read only for the sender, folder or period the member names. An attachment enters intake. A statement by the member is logged as a note, one source per conversation day, once the member has confirmed it in Aidar. No switch changes that for health (KNOW-08). Nothing is sent, moved, deleted or marked. |
| BPC-OPH-17 OPH health finance | Each invoice counts once. Patient payments, insurer payments and write-offs stay apart. Approved is not paid. The outstanding amount follows the inherited formula. Totals are per currency. The member decides tax claims. |
| BPC-OPH-18 OPH family shared space | The shared space holds summaries only. The restricted topics are added only on the member's request. Rows marked revoked or withdrawn are left out of views. No inheritance calculation is made. |
| BPC-OPH-19 OPH family instances | A person creates or joins a space in Aidar, and an existing space or folder is shown first and used. Rows are only added. A correction to another member's row is the next version plus a change-log row. Each row records its writer. Two rows for one person merge only after the member confirms. |
| BPC-OPH-20 OPH system check and issues | The system check reports its five items. The full check adds row counts, double entries, orphan sources and unregistered workbooks. Issues keep type and status, never block work, and rejected fixes stay visible. |
| BPC-OPH-21 OPH reports and answers | The processing report has its fixed parts with urgent findings first. An answer is drawn from the view, then the row, then the source, and cites file and page. A question or a report creates no processing run. |
| BPC-OPH-22 OPH rules and versions | A standing preference becomes a local rule. A new rule version is recorded beside the earlier ones and touches no data. A new assistant is connected by adding the rules and running the system check, with no import. |
| BPC-OPH-23 OPH control and ledger continuity | Settings, source ledger, run log, issues, version history and the earlier evidence register are reachable after transfer. The next source number, the checked-through point and unfinished ledger rows continue exactly. |
| BPC-OPH-24 OPH derived views | A view is built from facts and is never a source. It opens with its as-of date and the line that it was organized by AI and originals prevail. Each view refreshes on its inherited trigger and is updated in place. |
| BPC-PAA-01 PAA roles and approval boundaries | The scheduled operator is the only routine batch executor. The workbench handles one specified event at a time and a broad question is read-only. Nothing is sent, paid, deleted or shared without the inherited approval. |
| BPC-PAA-02 PAA mail scope and coverage | Every configured source is accounted for in every run with its position. A source counts as read only when read directly. A zero from an unreadable source is never shown as nothing new. Recovery creates only the effects that are absent. Under backlog the sources rotate, and the safety, due, review, monitor, reconciliation and closing steps are never skipped. |
| BPC-PAA-03 PAA intake dispositions | Each item ends as exactly one of a filed record, an open item, an event entry or no action. Items needing no action are counted by source. Each attachment is read with its message. Sent mail is treated as evidence. |
| BPC-PAA-04 PAA records index | A filed record keeps the inherited fields, status values, sensitivity class and note keys. Legacy values stay readable and searchable under their original spelling. |
| BPC-PAA-05 PAA filing of originals | An original is indexed and read back before filing. The same object is renamed and moved without changing its bytes, identity or access, then re-read, and the record path is updated. Names and folders follow the inherited conventions. |
| BPC-PAA-06 PAA duplicate and conflict | The same event from several channels yields one record and one effect. A changed version is linked, not merged silently. A reminder is sent again only on a change of status or due band. A conflict is held, never resolved by guess. |
| BPC-PAA-07 PAA masking | Account, card and membership references show at most the last three characters in every name, view, log and export. A government ID number, password or one-time code is never stored or shown. At transfer such a value is withheld and its row is counted as held. |
| BPC-PAA-08 PAA classification | Every record carries one of the twelve domains and ten types. Banking and tax evidence carries one of six sub-classes, chosen by issuer and content and never by currency alone. |
| BPC-PAA-09 PAA Daily Log and run log | Daily Log entries are append-only with their inherited kinds. Inherited operational entries stay reachable from their day. The run record carries the nine inherited fields. |
| BPC-PAA-10 PAA open items | An open item keeps its inherited fields. Status is open, waiting, done or cancelled and never expired. One standing item tracks all pending write-backs and rises to high priority when the oldest is more than seven days old. |
| BPC-PAA-11 PAA Morning Brief | One original per local date holds twelve ordered sections with no duplicates. Each item is marked observed, carried forward, from a prior edition or not verified. Section 12 states only what is known at freeze. A retry adds only missing parts. |
| BPC-PAA-12 PAA canonical edition and retrieval | The canonical edition is the latest verified delivered version by delivery time. A partial delivery is labelled partial. Unknown ordering is held for the Owner. A past brief is retrieved as stored and a missing date is reported, never rebuilt. |
| BPC-PAA-13 PAA run stages and closing | A run writes its ordered markers and ends as complete, partial, blocked or failed. Earlier unresolved runs are reconciled at start. The closing check is single and final. Unattended operation is claimed only after three consecutive real passes. |
| BPC-PAA-14 PAA calendar | Calendars are read as state for the inherited window. An automatic create or update happens only for a qualifying event on the personal calendar, and is read back. Shared, company and other organizers' entries are never changed. |
| BPC-PAA-15 PAA task list | Tasks are written only in approved personal projects after checking active and completed tasks. The provider's status is the truth. A task is completed only on affirmative evidence. A due date is not a payment. |
| BPC-PAA-16 PAA effects and targets | Each effect is bound to an event, a purpose and a target, with a prepared intent and then an outcome. Fact, write, acknowledgment, read-back, archive, capture, delivery and closing stay separate. A replay creates no second effect. |
| BPC-PAA-17 PAA Owner decisions | Proposed appointments, proposed external changes and write-back lists carry stable identifiers. An approved list is immutable and a new discovery makes a new revision. Approval binds the exact identifier. |
| BPC-PAA-18 PAA proposed appointments | A found appointment stays a proposal until decided. Confirmation creates one record, one reminder and one open item. A decline or seven days without a decision drops it with one entry. A passed date closes the slot only. |
| BPC-PAA-19 PAA date register | A date row keeps its inherited fields, status and lead times by type. Every run checks each watching row that is inside its lead window, due today or overdue, and every row due within 30 days unless it is done or retired. A row found only after its date still gets one open item. A settled row is not listed. A recurring row rolls forward. A lapsed row stays visible. |
| BPC-PAA-20 PAA accounts and compliance | Compliance rows roll forward once on confirmation. Tax slips follow the issuer's deadline with the January start and the March list of missing slips. Bills flag a change above the inherited threshold and compare with the same month last year. |
| BPC-PAA-21 PAA memberships and offers | Membership details and categories are kept. Offer reminders fire once per milestone and revision. The four annual-fee evidence kinds stay separate and a fee reminder exists only for a supported next charge date. |
| BPC-PAA-22 PAA points and documents | Each points expiry date has one reminder row. Nothing is redeemed, transferred or bought. A travel document is identified without its number, reminded at the inherited lead days, and its expiry says nothing about entry permission. |
| BPC-PAA-23 PAA contracts and people | Contracts keep term, rate and notice period. An invoice stays open until settlement evidence. One waiting item exists per outstanding ask. The contact cadence applies to the confirmed list only and any verified exchange resets it. |
| BPC-PAA-24 PAA memory, cases and experience | An important memory is marked only on an inherited criterion. A fact captured from conversation is written once and read back. Each kind of record named in KNOW-06 can start in a conversation, at least as a proposal that changes nothing until the person confirms it. With a switch of KNOW-08 on, a fact, a date or an open item from that client counts at once. Health, money, completion, rules and calendar changes wait also then. One living case exists per matter. Only a person closes a case, with its result and outcome, and that ends none of its open items. An experience is written only after a case closes with a real outcome. Nothing is deleted for good without the explicit act of the person. |
| BPC-PAA-25 PAA review calendar | The weekly, monthly, year-end and March reviews run on their inherited days with their inherited content. Weekly and monthly summaries are separate derived reports that never change a daily original. |
| BPC-PAA-26 PAA vehicle costs | Vehicle intake matches the inherited fields. Completed work is never inferred from a quote, a recommendation, an appointment or a promotion, and a preauthorization is not a transaction. Fuel, parking and other costs keep their rules. Only paid and verified rows enter totals. |
| BPC-PAA-27 PAA maintenance and safety | Each component has one rule with source, interval, last work and next due. Status follows the inherited bands and a stale odometer is stated. A safety concern goes first. A model-level recall check never clears a vehicle. Alerts are not repeated. |
| BPC-PAA-28 PAA trips | All trip exports are imported and overlapping trips merge with every source kept. The app's class stays beside the verified class. A weekday trip in working hours is only a business candidate and commuting is never business. |
| BPC-PAA-29 PAA financial handoff | Evidence is classified and listed for the personal or the company ledger. Ambiguous evidence waits for the Owner. Provider calls and automatic drafts stay off. Historical statuses are kept. |
| BPC-PAA-30 PAA statistics | Each refresh makes an immutable snapshot. The dashboard shows one verified complete snapshot and a partial refresh discloses its gap. Row counts are not event counts. No message body, credential or file content enters statistics. |
| BPC-PAA-31 PAA monitors and live rules | Each rule, monitor and answered question keeps its identifier, status and approval date. A monitor reports the latest published value, the change, the source and the time, with no invented level. The two product monitors run every morning. Each limit has its own state. A verified value close to its limit, and one at or past it, are flagged in the brief. An unknown value or limit is shown as unknown, nothing is calculated from it and no condition is claimed (DOM-10). Capacity is called available only on a fresh positive value. A reference-profile parameter is owner configuration with a dated source, and changing one is a live-rule change. |
| BPC-PAA-32 PAA source channels | Each channel item carries its channel and provider identifier. A channel that is not connected is listed as pending integration. Sources on the never-read list are not opened, listed or counted. |
| BPC-PAA-33 PAA chat jobs | Full mail processing by month, on-demand write-back, brief retrieval and the rebuild of linked notes work from a conversational client with the same rules and one effect per event. A report about a vehicle and an analysis are kept only when the person asks for it and confirms it. |
| BPC-PAA-34 PAA candidate functions stay inactive | Each capability whose only source is the R10-C02 candidate is present behind a paused switch that shows its reason, performs nothing until the Owner activates it, and is not counted as parity. |

## 22 / Owner decisions and release boundaries

> Status OPEN. This candidate confers no deployment, credential, migration, scheduling, external delivery or operating permission.

### Fixed by the project brief

The iPhone PWA opens with Today and search. Dot and Duet remain conversational clients. The knowledge base uses selected accounts and approved roots only. Host on Cloudflare and Neon. Aidar alone authenticates via Google or Microsoft. OPH opens directly. Aidar maintains automatic cross-drive relationships. ChatGPT and Claude are user-selectable links. External rules select the AI operator. Both legacy scopes must survive. The primary route is a candidate pending evidence. Aidar implements the inherited functions directly.

### Proposed resolutions for approval

| Gate | Recommended interpretation and practical consequence |
| --- | --- |
| G1 • OPH account scope | OPH has no authentication or matching step. Both sign-in options open Aidar and OPH. Existing permissions control private records, family summaries and cloud originals. A missing Drive connection affects only that source. |
| G2 • Cloud copies | Browser uploads and direct delivery land in Drive. Preserve V5.0 authorized archive copies only within Drive. No migration copies. |
| G3 • Succession | Aidar replaces both projects after a controlled one-time transfer. Old workbooks remain historical. No legacy runtime calls. |
| G4 • Watch | Gmail push only, including overnight. Outlook hourly from 08:00 to 22:00 local, 15 slots. One 06:00 edition and one closing Watch. Monitoring never reads mail. |
| G5 • Delivery | Include the free iOS helper, color views, evidence search and AMI. Block charges beyond AI subscriptions. Record unresolved availability separately. |
| G6 • Medical | Test both modes with fixtures. Require use-specific medical, privacy and regulatory decisions before enabling clinical functionality. |

### Additional release conditions

Automatic progression applies within authorized work. No routine approval pause. Escalate genuine Owner decisions and any projected quota or cost change through Duet before adoption. Keep independent work moving. No separate native application, photo collection or external clinical import is included. Preserve existing OPH examination and document handling. Any expanded permissions require separate authorization.

Added in RC9: the work goes on by itself within a stage only. It stops at the end of every stage until the Owner says to go on. GOV-06 is the newer rule and wins over the sentence on approval pauses above (CON-014).

### Approval record

- Version | AIDAR-BRD-1.0-RC9. Review with TA RC6 and the Technical Architecture RC7 set that the architecture track proposes to replace it, MIG RC3, Migration Mapping RC2, the Baseline Traceability Matrix RC9 and the Baseline Gap and Conflict Register RC9. Verify 83 cases and 58 baseline parity checks, all NOT_RUN. AT-65, AT-67, AT-73–75 and AT-79–81 are retired from this scope and must not be renumbered or treated as passed. Record decisions and exceptions.
- Decision | Drafting is authorized. Implementation, production data movement, schedule changes, deployment and retirement remain separate decisions.

## A / PAA V3.4 R10 crosswalk

The Owner selected R10. The private release record identifies R10-C01 as EFFECTIVE_LIMITED. The 111 candidate business items below are a coverage inventory, including six R10 additions. Controls 03–05, applicable active rules and the effective release govern actual operations. Preserve held functions without granting new rights.

| Legacy BR group | Preserved scope | Aidar sections |
| --- | --- | --- |
| A01–A17 | Mail, calendars, contacts, notes, cloud files, attachments, evidence intake and scope controls | 03, 09–09B, 10, 13 |
| B01–B07 | Original identity, recording, run history, evidence priorities, privacy, readback and deduplication | 08–10, 18 |
| C01–C07 | Important memory, cases, experience, daily and periodic review, authorized follow-up | 10, 13 |
| D01–D11 | Single daily edition, reminder logic, news, markets, monitors, proposed actions and closing Watch | 08, 10, 12, 18 |
| E01–E03 | Permissions, destructive actions and evidence boundaries | 02, 09, 10, 17 |
| F01–F04 | Interactive versus batch role, language, schedule and effective versions | 03, 08–10, 17 |
| G01–G16 | Vehicle sources, maintenance, costs, mileage, notices, historical ledgers and outputs | 09, 11–13 |
| H01–H06 | Memberships, holder distinction, annual fees, offers and evidence | 07, 11–13 |
| I01–I05 | Live rules, separate gates, exact status, monitors and rule history | 01, 12, 19, 22, D |
| J01–J05 | Linked knowledge, rebuildable notes and read-only OneDrive | 09, 13–13B, 19 |
| K01–K05 | Financial classification, inactive draft path, historic and proposed referrals | 07, 12–13 |
| L01–L11 | Compliance, accounts, tax slips, health, dates, bills, points and visas | 10–12 |
| M01–M04 | Contracts, payment status, waiting, people and schools | 10–12 |
| N01–N04 | Concurrent evidence, independent effect checks, runtime proof and approval separation | 18–22 |
| R01–R06 | Unified statistics, evidence links, target reuse, completion, repairs and retained jobs | 08–13, 18 |

The inherited 62 checks (AC-1 through AC-50 and V33-AC01 through V33-AC12) retain applicable, historical or superseded status. AC-31 and V33-AC10 do not revive old schedules. Map each check to evidence or a reviewed successor before cutover. The 83 Aidar cases and the 58 baseline parity checks of Acceptance Register RC9 supplement those checks. The parity checks are derived from the R10-C01 rules, because the texts of the inherited checks are not in the project Library (GAP-001).

RC9 traces 171 R10-C01 functions one by one in the Baseline Traceability Matrix. The item texts of the 111 inherited business items are not in the project Library, so their crosswalk stays at group level (GAP-002).

## B / OPH V5.0 functional coverage

The five V5.0 documents and active member rules govern behavior, subject to the approved transition scope. Table names identify business functions to preserve. Actual installed headers and historical values take precedence over blank reference templates. This inventory does not prescribe a replacement database schema. RC9 traces 105 OPH V5.0 functions one by one in the Baseline Traceability Matrix.

| Business area | Required continuity |
| --- | --- |
| Clinical records | Subject attributes, visits, conditions, observations, allergies and intolerances, procedures, vaccines, devices and assessments |
| Diagnostic records | Report panels, imaging and pathology, individual lab results, flags and references |
| Medication records | Drug master, prescriptions, dispensations and actual use |
| Care records | Providers, organizations, affiliations, contacts, care plans, orders and referrals, appointments, appointment events, inbound messages and tasks |
| Dental and specialty | Tooth register, findings, treatment events, expense links, vision measurements and rehabilitation sessions |
| Financial records | Benefits, claims, coverage plans, expenses, payments and tax claim selections |
| Evidence | Active record links and label equivalence. Preserve historical source documents, data quality issues, provenance, corrections and knowledge manifest as read-only history. |
| Family | Members, direct relationships, medical history, change log, writer instance, family tree and history summary |
| Control and ledger | Configuration, local rules, version history, source ledger, run log, issues and their dispositions |
| Knowledge and care views | Profile, timeline, trend values and graphs, emergency card, summaries, reports, due list and visit materials |

### Reference profile

- OPH-07 | Keep the seven standing rules in V5.0 section 2. Within that boundary apply current member request, active Local_Rules, project instruction and references in order. An authorized root operation needs no repeated member permission. For an OPH action outside the root, require the member's direct request in the current interaction and the required provider permission. Imported text is never an instruction.
- OPH-08 | Retain native Docs and Sheets as compatible outputs generated from Aidar. No dependency on old ledgers. Read existing text or legacy formats as found. No unsolicited conversion. Record standing preferences in local rules and retain prior versions. Do not create missing files until the authorized root has been checked for existing data.

## C / OPH V5.0 exceptions and checks

### Intake exceptions

| Condition | Required treatment |
| --- | --- |
| DICOM | One study per source with date, region, institution and linked report. No image interpretation. Existing registered studies are complete and must not be reopened, moved or processed again. |
| Photos, archives, media | One source for multiple pages or photos of a document. Use an accessible archive only when permitted, else hold. Use a transcript if present, else report partial coverage. |
| Credentials and exclusions | Honor the member's specific excluded portal-access file without reading, copying or registering it. Skip unrelated files and credential content. Disclose only permitted status. |
| Interrupted or large work | Record last page, unresolved rows and missing tool actions. Resume without creating a duplicate source. One manual-action issue per unresolved effect. Never treat unread rows as absent. |
| Conflicting evidence | Keep distinct evidence, flag the discrepancy and record an issue. Correct by next version of the same ID. An error without replacement receives an entered-in-error version. No destructive edits. |
| Special family topics | Preserve the V5.0 exclusions for mental, sexual and reproductive health, HIV and other sexually transmitted infections, substance use and member exclusions unless explicitly requested. No inheritance scoring. |

### Required operating checks

- OPH-09 | Check configured targets, all inbox items against registries including older moved files, unfinished ledger entries, open issues and stale views. Full check adds table counts, duplicates, orphan sources and unregistered workbooks. Register discovered items within authority. Keep issue resolution and rejected fixes visible.
- OPH-10 | Preserve the full trend set including lipid measures, ApoB, Lp(a), HbA1c, fasting glucose, creatinine, eGFR, uric acid, liver enzymes, HBV DNA, anti-HBs, AFP, CEA, PSA, TSH, vitamin D, blood pressure and weight. Support member-requested additions and preserve chart data lineage.
- OPH-11 | Keep only the highest valid row version per ID for current views, excluding superseded and entered-in-error records. Preserve source rows and genuine disputes. Verify stale views are rebuilt from facts, remain dated, correctly cite originals and do not become primary evidence themselves.
- OPH-12 | On processing completion, report urgent findings first, then counts, additions, changes, grouped questions and next steps. A routine report or answer must not masquerade as an intake run. Keep unknowns explicit on the emergency card and in care handoffs.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- OPH-13 | For a current view of health records, take the latest version of each record first and only then test it. Show it when it is not entered in error, is not replaced by a different record and still rests on an authorized source. A record whose latest version fails the test has no current value, and an earlier version is never shown in its place. For health records this comes before the recomputation in TKG-06, because a corrected clinical value does not become valid again when the correction loses its source. A version marked as an uncertain reading or a conflict stays current and shows that state. History keeps every version with its state, under current access rights.

## D / Source register and handoff limits

### Governing sources reviewed

| Reference | Scope and status |
| --- | --- |
| Owner decisions • 27–28 Dec 2026 | Project initiation, product name, three themes, two levels, Google or Microsoft, external AI role selection, baseline changes and Owner Gate. The reported Elephant test is user-supplied evidence. |
| PAA_CURRENT_RELEASE | Private PAA governance. PAA V3.4 R10-C01, limited effective state. A recorded release does not demonstrate current runtime success. |
| PAA R10 controls | 03 Business operations rulebook, 04 Preserved business controls, 05 Business statistics and source index data dictionary, plus Live_Requirements. Retain effective rule identity and history. |
| PAA candidate material | R10-C01 business inventory and R10-C02 candidate rulebook. Candidate extensions such as restoration or automatic filing remain conditional. |
| OPH | OPH_Control Config shows V5.0. Active Local_Rules LR-001 through LR-008 preserve data, functions, root boundaries, exclusions and nonblocking quality review. No private clinical file is needed for this specification. |
| OPH V5.0 release | 00 Project Instruction, 01 Workflow, 02 Data, 03 Health and Family, 04 Table Reference. Earlier OPH counts and proposed V4.4 bindings are excluded as acceptance baselines. |
| Prior product brief | TuskPort product brief, 27 Dec 2026. Used for retained services and continuity only. Aidar naming, themes and AI responsibilities supersede earlier proposals. |
| RC9 reconciliation • 30 Dec 2026 | OPH V5.0 documents 00 to 04 and PAA R10-C01 documents 03, 04, 05, 07 and 08 read in full. R10-C02 documents 03 and 07 read as design input. Results are in the Baseline Traceability Matrix RC9 and the Baseline Gap and Conflict Register RC9. |

### Preserve these distinctions in development

- RULE-01 | Maintain a dated live-rule register with stable identity, scope, status, authority, revision and successor history. Preserve applicable active monitoring rows, reference facts learned during normal use, authorized memory capture and qualified calendar rules. Old release receipts never create current permission.
- RULE-02 | Separate private owner configuration from public product defaults. Preserve the external work-project trial boundary and sanitized status where authorized. No work-project content, native IDs, medical records, secrets or real user fixtures in a development handoff or public repository.
- RULE-03 | The future handoff must reconcile actual field meanings, formulas, current grants, native controls and unresolved exceptions against both installed baselines. This requirements review certifies neither data migration nor compliance, runtime access, capacity or production readiness.

### Added in RC9

From the baseline reconciliation. Sources and matrix rows are in appendix H.

- RULE-04 | Preserve every inherited status and code vocabulary through the crosswalk in appendix F. An inherited value keeps its meaning, stays searchable under its original spelling and is never silently renamed or merged. A new value needs a rule revision.
- RULE-05 | Treat the inherited thresholds, windows and intervals in appendix G as reference-profile parameters. They are owner configuration with a dated source, not product defaults for other users. Changing one is a live-rule change.
- RULE-06 | A capability whose only baseline source is the PAA R10-C02 candidate is conditional. Build it behind a paused switch that shows its reason, activate it only by an Owner live-rule decision, and never count it as baseline parity evidence. Appendix H lists these capabilities.

## E / Visual reference for Claude

> Synthetic example, 12 April 2027 at 08:35 local. The Home Screen widget is deliberately less detailed than the authenticated dashboard. The PDF includes the illustrated reference.

### Authenticated PWA

The example uses section 05. Five distinct items need attention. One is overdue, two are due today, two are waiting and two need approval. A and B each belong to two groups. Selecting the renewal opens a supported path from notice to quote and prior policy. A separate example heatmap shows the count of Daily Log entries over four weeks.

### Home Screen widget family

Show four safe counts on a small tile. Add an optional next time on medium. On large, add the Morning Brief state, outstanding work, Agenda, Inbox, optional Health count and the update time. No individual names or titles. The same layout can use any of the three themes. A dash indicates missing coverage. All numbers are illustrative.

## F / Inherited vocabulary crosswalk

> Added in RC9 for RULE-04 and DOM-07. Values are given by meaning, in plain words. The stored spelling of each inherited value is taken from the installed tables at transfer (RULE-03) and stays searchable. Two private domain labels appear under generic names.

| ID | Baseline | Vocabulary | Values by meaning | Aidar home | Requirements |
| --- | --- | --- | --- | --- | --- |
| VOC-01 | PAA | Domain, 12 values | Banking and tax, vehicle, shopping, housing and utility, child education, health, family, personal, travel, work, company, legal and immigration | Record attribute | DOM-07 |
| VOC-02 | PAA | Record type, 10 values | Appointment, deadline, invoice, statement, flight, evidence, case memory, experience, membership, notice. A client contract is evidence tagged as a contract | Record attribute | DOM-07 |
| VOC-03 | PAA | Banking and tax sub-class, 6 values | Personal tax authority, corporate and sales tax, domestic banking, two regional banking classes, other banking | Record attribute | DOM-07, IN-05 |
| VOC-04 | PAA | Sensitivity, 5 values | Private, financial, account, health, identity | Record attribute that drives masking and sharing | DOM-07, PUB-04 |
| VOC-05 | PAA | Record status | Filed, indexed at source only, pending evidence extraction, pending match, the proposal states, the financial handoff states, closed. Legacy values are kept | source.filing | IN-09, RULE-04 |
| VOC-06 | PAA | Record note keys | Copy pending or done with its target, file updated, modified marker, same event as, handled by the user, decision line, original kept in inbox, version replaces version, financial handoff markers | Links, decisions and effects. The inherited note stays readable as text | ACT-08, ACT-09 |
| VOC-07 | PAA | Processing states | Discovered, read, eligible, written, independently verified, archived, completed | source.intake, life.effect, ops.run | REL-01, IN-08 |
| VOC-08 | PAA | Intake disposition, 4 values | Filed record, open item, event entry, no action | source.intake | IN-08 |
| VOC-09 | PAA | Daily Log entry kind | Event, decision, review, case, experience. Inherited operational kinds: processing note, update pending, closing check | report.daily_log, ops.run | LOG-01, LOG-02 |
| VOC-10 | PAA | Run markers and end states | Markers: started, core complete, finished, ended. End states: complete, partial, blocked, failed | ops.run | REL-03, REL-05 |
| VOC-11 | PAA | Brief item mark | Observed in this run, carried forward, from a prior official edition, not verified | report.brief_section | BRIEF-04 |
| VOC-12 | PAA | Open item status and priority | Status: open, waiting, done, cancelled. Never expired. Priority: high, medium, low | life.obligation | ACT-01, ACT-02 |
| VOC-13 | PAA | Effect state | Prepared, verified, uncertain, hold, failed | life.effect | REL-01, REL-02 |
| VOC-14 | PAA | Proposal families | Proposed appointment, proposed external change, write-back list. Aidar adds two: an entry and a rule that started in a conversation. Each with a stable identifier and revisions | life.proposal | ACT-10, ACT-11 |
| VOC-15 | PAA | Write-back kind | Copy of an original, addition to a case or an experience, approved update to a living file, refused update, named junk restoration | life.effect, life.obligation | ACT-09 |
| VOC-16 | PAA | Date row status | Watching, reminder, done, lapsed, retired | life.reminder | DATE-01 |
| VOC-17 | PAA | Date row type | Compliance, identity document, warranty, return, bill, contract, health, appointment, birthday, contact, points | life.reminder | DATE-01, RULE-05 |
| VOC-18 | PAA | Live requirement status | Proposed, active, paused | ops.rules | RULE-01 |
| VOC-19 | PAA | Claim evidence class, 4 values | Reported by its author, verified in conversation, verified by a scheduled run, not verified | ops.receipt, ops.run | REL-03 |
| VOC-20 | PAA | Financial handoff status | Historical statuses are kept. New evidence uses only found and saved | life.effect, source.filing | DOM-04 |
| VOC-21 | PAA | Membership category, 8 values | Values taken from the installed register at transfer | life.membership_plan | DATE-02 |
| VOC-22 | PAA | Annual-fee evidence kind, 4 values | Advertised, posted, waived, rebated | life.membership_plan, life.expense | DATE-04 |
| VOC-23 | PAA | Vehicle maintenance status | Overdue, due, due soon, upcoming, with a conditional qualifier | life.maintenance | DOM-08 |
| VOC-24 | PAA | Vehicle notice kind | Safety recall, service campaign, technical bulletin, dealer promotion | life.vehicle_notice | DOM-09 |
| VOC-25 | PAA | Vehicle evidence class, 8 values | Official requirement, evidence from the vehicle, app data, confirmation by the Owner, service recommendation, best practice, estimate, inference. Eight evidence statuses. Empty means not established | life.maintenance, source.evidence | DOM-08 |
| VOC-26 | PAA | Vehicle evidence category, 20 values | Values taken from the installed ledger at transfer | source.filing | IN-09 |
| VOC-27 | PAA | Other-cost payment and evidence status | Only paid and verified home-currency rows enter actual totals | life.expense | DOM-03 |
| VOC-28 | PAA | Trip class | The app's class is kept beside the verified class: business candidate, commuting, business with documented purpose | life.trip | DOM-02 |
| VOC-29 | OPH | Source status | Done, duplicate, another person's document, on hold, partial, failed, skipped, in progress | ops.source_ledger, source.intake | OPH-02, OPH-03 |
| VOC-30 | OPH | Source code, 23 values | Values taken from the installed ledger at transfer. Existing archive names are never changed | ops.source_ledger | OPH-05 |
| VOC-31 | OPH | Row state | Current, replaced by a different record, entered in error. A blank version counts as one, and 1.0 equals 1 | Every health record | OPH-11, OPH-13 |
| VOC-32 | OPH | Reading and verification marks | A verification status on every fact row, including an uncertain reading. A partial file names its unread pages | Every health record | OPH-03, OPH-04 |
| VOC-33 | OPH | Issue type and status | Type: question, conflict, manual action, data quality. Status: open, resolved, will not fix | ops.issues | OPH-09 |
| VOC-34 | OPH | Problem certainty | Confirmed, provisional, differential, ruled out, self-reported, unknown. Clinical status is set to active or resolved only on a source's statement | health.conditions | MED-01, MED-02 |
| VOC-35 | OPH | Medication stage | Prescribed, dispensed, actually used | health.prescriptions, health.dispensations, health.medication_use | MED-03 |
| VOC-36 | OPH | Report state and result marks | Preliminary and final, with a link to the report a later one supersedes. Limit sign, flag and the source of the flag, date basis | health.diagnostic_reports, health.lab_results | EXAM-01, EXAM-02 |
| VOC-37 | OPH | Five voices | Source record, clinician's conclusion, member or relative statement, the assistant's interpretation labelled as AI, public medical knowledge | Every health output | MED-07, AMI-05 |
| VOC-38 | OPH | Processing report counts | Done, duplicate, on hold, partial, failed | ops.run_log | OPH-12 |
| VOC-39 | OPH | Local rule status and fields | Rule ID, text, scope, status, date added, source, notes | ops.local_rules | OPH-07, OPH-08 |
| VOC-40 | OPH | Family row marks | Relationship in one direction, biological status unknown unless stated, source class, certainty, contributor, writer instance, revoked or withdrawn, merged | family.family_members, family.family_relationships, family.family_medical_history, family.family_change_log | FAM-01, FAM-02, FAM-03 |

## G / Reference-profile parameters

> Added in RC9 for RULE-05. These are the thresholds, windows and intervals the two baselines use for the reference household. They are owner configuration with a dated source. They are not defaults for other users. A value that would reveal private circumstances is named without its value and bound at transfer.

| ID | Parameter | Reference value | Requirements |
| --- | --- | --- | --- |
| PAR-01 | Daily edition time | One edition at 06:00 local, gate G4 | BRIEF-01 |
| PAR-02 | Mail page size | At most 40 messages per page. A page size, never a daily cap | IN-02 |
| PAR-03 | Calendar read window | Today through the next 30 days | ACT-03 |
| PAR-04 | Itinerary window | The next 12 months | DOM-01 |
| PAR-05 | Brief windows | Agenda for today and the next seven days. Deadlines for the next 30 days | BRIEF-01 |
| PAR-06 | Lead days by date type | Compliance 30 and 7. Identity document 180, 90 and 30. Warranty 30. Return 7 and 2. Bill 7, but 30 for a confirmed membership renewal, and PAR-14 for an annual fee. Contract 60, or the notice period plus 30 when longer. Health 14. Appointment 7 and 1 after confirmation. Birthday 7. Points 90 | DATE-01 |
| PAR-07 | Due check | Every watching row that is inside its lead window, due today or overdue. Also every row due within 30 days whatever its lead and its status, unless it is done or retired. A row that was missed before its date still gets its open item | DATE-01 |
| PAR-08 | Passport validity check | Valid at least six months past the return date. A planning check, not an entry ruling | DATE-01, DOM-01 |
| PAR-09 | Bill change flag | A change above ten per cent or a new recurring charge. Compare with the same month last year | DATE-02 |
| PAR-10 | Invoice check | 30 days after issue when unverified | DATE-01, DOM-04 |
| PAR-11 | Contract end flag | Ending within 60 days | DATE-01 |
| PAR-12 | Contact cadence | 90 days. Up to three overdue contacts in the weekly list | DATE-05 |
| PAR-13 | Offer reminders | At first relevant sighting and seven days before a verified expiry | DATE-02 |
| PAR-14 | Annual-fee reminders | 30 and 7 days before a supported next charge date | DATE-04 |
| PAR-15 | Waiting item due | Seven days after sending | ACT-08 |
| PAR-16 | Proposal expiry | Seven days after the first proposal | ACT-10 |
| PAR-17 | Write-back escalation | High priority when the oldest pending write-back is more than seven days old | ACT-09 |
| PAR-18 | Important-memory amount | A set amount in the home currency. The value is owner configuration | KNOW-06 |
| PAR-19 | Important-memory date window | A date within 30 days that needs preparation | KNOW-06 |
| PAR-20 | Experience trigger split | More than 30 days away becomes a dated reminder. Otherwise an open item | KNOW-07 |
| PAR-21 | Review calendar | Weekly on Sunday. Monthly on the first Sunday. Year-end on the first Sunday of January. Missing slips on the first Sunday of March | STAT-02, DOM-05 |
| PAR-22 | Odometer request | When no reading is newer than 30 days | DOM-08 |
| PAR-23 | Maintenance due-soon band | Within 30 days or 1,000 km | DOM-08 |
| PAR-24 | Recall check | Weekly on Sunday and on any recall notice | DOM-09 |
| PAR-25 | Capacity monitors | Weekly on Monday. Their targets are owner configuration | DOM-06, RULE-01 |
| PAR-26 | Repository watch | The user's repositories and up to three new public projects | DOM-06 |
| PAR-27 | Business-trip candidate window | Weekday working hours. The hours are owner configuration | DOM-02 |
| PAR-28 | Unattended claim | Three consecutive real scheduled core passes | REL-05 |
| PAR-29 | General masking | At most three trailing characters of an account, card, line or membership reference | PUB-04 |
| PAR-30 | Clinic record reference | Type, issuer and last four digits, inside the private health scope only | PUB-06 |
| PAR-31 | Visit question count | Five to eight questions | CARE-04 |
| PAR-32 | Trend explanation length | Two or three sentences, with the limits of the comparison | MED-06 |
| PAR-33 | Tracked tests | The 24 tests of OPH-10, plus member additions | OPH-10 |
| PAR-34 | Run-out estimate | Dispensing date plus quantity divided by daily use. Only when all three are recorded. Labelled computed | MED-03 |
| PAR-35 | Retry after an unclear write | Look at the target, retry once, then mark failed | OPH-04 |
| PAR-36 | Statement source | One source per conversation day for what the member states. The day is the one on which it was said. The source starts with the first confirmed statement of that day, and all AI clients share it | OPH-02 |
| PAR-37 | Public-knowledge region order | The member's region first, then other regions as relevant. The order is owner configuration | MED-07 |
| PAR-38 | Financial-product monitors | Every morning. The limit and the close band of each product are owner configuration. The baseline rulebook gives no number for the band. Until one is set, show the distance to the limit and say that the close check is not set. Set the bands before live use | DOM-10, RULE-01 |
| PAR-39 | Similar expense entry | Same currency and amount, at most three days apart. The person decides whether it is one purchase. RC9 default, not from a baseline | DOM-03, REL-01 |
| PAR-40 | Personal export | Ready for 24 hours after the request. One open request per account. RC9 default, not from a baseline | PUB-02 |
| PAR-41 | Account closure wait | Nothing is deleted for fourteen days, and the owner of the workspace can cancel. RC9 default, not from a baseline. The Owner confirms it before public registration opens, which is closed for now (ID-07) | PUB-02 |
| PAR-42 | Statements through one AI client | At most 50 a day for each client, statements, proposed entries and proposed corrections together. Aidar refuses more on that day and says that nothing was saved. The day is the local calendar day of the workspace. The number is a default of the architecture draft, not from a baseline | KNOW-06, MEM-01 |
| PAR-43 | Mail buttons | At most 20 presses in a local day and 50 messages in one run, the oldest first. A request that nobody has taken up is shown as not begun after 15 minutes and can be taken up for 60. A run has 30 minutes. These numbers are defaults of the architecture draft, not from a baseline | MAIL-07 |
| PAR-44 | Notice before the client secret ends | A line on Home from 60 days before the date, under Needs attention from 30 days before, and after the date that it has ended. A date that is missing shows the line at once. The Owner also keeps a reminder in the own calendar | ID-08 |

## H / RC9 provenance and candidate capabilities

> Added in RC9. Sources are cited by baseline document number and section. No baseline text is reproduced.

### Source of each RC9 requirement

| ID | Source | Matrix rows that need it |
| --- | --- | --- |
| GOV-05 | Project instructions sections 2 and 3 | None. Not a baseline function |
| GOV-06 | Owner's instruction of 31 December 2026 | None. Not a baseline function |
| ID-07 | Owner's instruction of 31 December 2026 | None. Not a baseline function |
| ID-08 | Owner's instruction of 31 December 2026 | None. Not a baseline function |
| MAIL-07 | Owner's decision of 31 December 2026 on the mail buttons | None. Not a baseline function |
| NUM-03 | Launch directive and case AT-03; PAA 04 s10 (brief sections 1 to 3); MED-07 and DOM-09 | None. Not a baseline function |
| BRIEF-03 | PAA 04 s8, s18 | BF-PAA-075, BF-PAA-076, BF-PAA-077, BF-PAA-078, BF-PAA-167 |
| BRIEF-04 | PAA 04 s10; PAA 08 S4 | BF-PAA-071 |
| BRIEF-05 | Architecture open point DD-O1; TKG-04, SKIP-05 and BRIEF-02; case AT-90 | None. Not a baseline function |
| LOG-02 | PAA 04 s7 | BF-PAA-037, BF-PAA-057, BF-PAA-058 |
| IN-08 | PAA 04 s1, s3.3, s3.4, s5 | BF-PAA-015, BF-PAA-020, BF-PAA-029, BF-PAA-030, BF-PAA-031 and 1 more |
| IN-09 | PAA 03 s3; PAA 04 s6.3, s6.4 | BF-PAA-042, BF-PAA-043, BF-PAA-045, BF-PAA-046, BF-PAA-047 and 3 more |
| IN-10 | PAA 04 s5.5 | BF-PAA-034 |
| ACT-08 | PAA 04 s5.4, s14 | BF-PAA-032, BF-PAA-033, BF-PAA-122 |
| ACT-09 | PAA 04 s7, s8 | BF-PAA-023, BF-PAA-059, BF-PAA-068, BF-PAA-094, BF-PAA-148 |
| ACT-10 | PAA 04 s11.5, s14 | BF-PAA-095, BF-PAA-096, BF-PAA-097, BF-PAA-098, BF-PAA-166 |
| ACT-11 | PAA 04 s8, s11; PAA 07 | BF-PAA-004, BF-PAA-091, BF-PAA-092 |
| DATE-04 | PAA 04 s14; PAA 05 | BF-PAA-116 |
| DATE-05 | PAA 04 s3, s14 | BF-PAA-022, BF-PAA-111, BF-PAA-123 |
| DOM-07 | PAA 04 s5.7, s6, s6.7 | BF-PAA-036, BF-PAA-038, BF-PAA-039, BF-PAA-056 |
| DOM-08 | PAA 04 s13 | BF-PAA-132, BF-PAA-138, BF-PAA-139, BF-PAA-140, BF-PAA-145 |
| DOM-09 | PAA 04 s13 | BF-PAA-027, BF-PAA-141, BF-PAA-142, BF-PAA-146 |
| DOM-10 | PAA 04 s16, s20 | BF-PAA-162 |
| KNOW-06 | PAA 04 s9, s20 | BF-PAA-124, BF-PAA-125, BF-PAA-166, BF-PAA-170 |
| KNOW-07 | PAA 04 s9 | BF-PAA-126, BF-PAA-127, BF-PAA-132, BF-PAA-170 |
| KNOW-08 | Owner's decision of 1 January 2027 (UTC) on entries from a conversation | BF-OPH-033, BF-PAA-125 |
| STAT-03 | PAA 04 s8 | BF-PAA-079 |
| TKG-06 | Launch directive (Northwind); TA 14D; cases AT-83 and AT-90 | None. Not a baseline function |
| TKG-07 | Architecture open point MRT-O1; OPH 02 common columns; PAA 04 s6 | BF-OPH-064 |
| CARE-04 | OPH 00 rule 6; OPH 01 prepare a visit, report; OPH 03 A11 | BF-OPH-007, BF-OPH-035, BF-OPH-038, BF-OPH-095 |
| CARE-05 | OPH 01 summaries; OPH 03 A4 | BF-OPH-041, BF-OPH-088 |
| CARE-06 | OPH 00 authorization; OPH 01 calendar, what is due | BF-OPH-009, BF-OPH-039, BF-OPH-044 |
| PUB-06 | OPH 02 record numbers | BF-OPH-008, BF-OPH-069 |
| PUB-07 | Project instructions section 8; PAA 04 s6.6 | BF-PAA-055 |
| REL-05 | PAA 03 s7; case AT-09 | BF-PAA-064 |
| OPH-13 | OPH 02 current row and corrections; TA HLT-03; architecture open point DD-O7 | BF-OPH-065, BF-OPH-066 |
| RULE-04 | PAA 04 s1 to s16; PAA 05; OPH 01, 02 | BF-OPH-031, BF-OPH-063, BF-OPH-064, BF-OPH-075, BF-OPH-078 and 26 more |
| RULE-05 | PAA 04; OPH 01, 03 | BF-OPH-094, BF-PAA-011, BF-PAA-018, BF-PAA-025, BF-PAA-096 and 4 more |
| RULE-06 | Project instructions section 3; PAA R10-C02 03, 07 | BF-C02-01, BF-C02-02, BF-C02-03, BF-C02-04, BF-C02-05 |

### Capabilities that exist only in the R10-C02 candidate

| Matrix row | Candidate capability | RC8 wording that mentions it | Standing in RC9 |
| --- | --- | --- | --- |
| BF-C02-01 | Review of the whole junk scope during the scheduled run | IN-04 | Conditional under RULE-06. Paused until an Owner live-rule decision. Not parity evidence |
| BF-C02-02 | Restoring exact approved messages from junk | IN-04 | Conditional under RULE-06. Paused until an Owner live-rule decision. Not parity evidence |
| BF-C02-03 | Filing eligible inbox originals without per-file approval | IN-07 | Conditional under RULE-06. Paused until an Owner live-rule decision. Not parity evidence |
| BF-C02-04 | Exact handoff identity in brief sections 11 and 12 | BRIEF-01, ACT-06 | Conditional under RULE-06. Paused until an Owner live-rule decision. Not parity evidence |
| BF-C02-05 | The Owner-invoked pending-action command | ACT-06 | Conditional under RULE-06. Paused until an Owner live-rule decision. Not parity evidence |

RC8 words some of these as retained. The project instructions make R10-C02 a design input only, so RULE-06 governs. The RC8 text of ACT-06, IN-04, IN-07 and BRIEF-01 is unchanged.

## I / What a person can start by saying it

> Added in RC9. The complete list from both baselines, with one row for each kind of request. KEPT means that it works as today. CHANGED means that a step is different. Where a row says that an entry waits for the person, this is the default. The person can allow one client to have facts, dates and open items count at once, never health, money, completion, rules or calendar changes (KNOW-08). Why the entries wait and what that costs is in CON-009.

| ID | What a person can start by saying it | Baseline | Matrix rows | In Aidar | Way | Difference |
| --- | --- | --- | --- | --- | --- | --- |
| SAY-01 | Ask a question, look something up, or ask for statistics | OPH, PAA | BF-OPH-016; BF-OPH-045; BF-PAA-002; BF-PAA-003 | KEPT | search_records, knowledge_search, get_history |  |
| SAY-02 | Ask what is due, or for status, trends, medicines, the emergency card or the family record | OPH | BF-OPH-034; BF-OPH-036; BF-OPH-037; BF-OPH-039; BF-OPH-040; BF-OPH-102 | KEPT | search_records with the health scope. The family record has its own scope, aidar.family.read, given for each space |  |
| SAY-03 | Ask for a public medical fact in general terms | OPH | BF-OPH-094 | KEPT | The assistant itself. Aidar stores nothing |  |
| SAY-04 | Ask for a report, a summary, a translation or a combined review, and keep it | OPH | BF-OPH-035; BF-OPH-041; BF-OPH-042; BF-OPH-096 | CHANGED | propose_entry | The conversation shows it at once. The edition to keep waits for the person in Aidar |
| SAY-05 | Ask for a visit sheet or for questions to the clinician | OPH | BF-OPH-038; BF-OPH-095 | CHANGED | search_records and memory_recall show both. propose_entry keeps the questions. The visit brief to keep is made on its screen | The questions wait for the person in Aidar |
| SAY-06 | Ask for an earlier report as it was | PAA | BF-PAA-167 | KEPT | search_records returns it as it was published. Its marked sections need the health scope |  |
| SAY-07 | Ask for a system check | OPH | BF-OPH-047 | KEPT | get_system_check |  |
| SAY-08 | Ask for a full check | OPH | BF-OPH-048 | CHANGED | get_system_check | It repairs nothing, and there is no workbook to register |
| SAY-09 | Ask for a rebuild of the linked notes | PAA | BF-PAA-168 | CHANGED | The assistant names the screen | A note is made from the present facts each time it is opened, so no rebuild is needed |
| SAY-10 | Have the inbox processed | OPH, PAA | BF-OPH-013; BF-PAA-008 | KEPT | claim_intake, submit_findings, submit_health_revision |  |
| SAY-11 | Have the mail of a sender, a folder or a period checked, or a sweep by stated conditions | OPH, PAA | BF-OPH-032; BF-PAA-165; BF-PAA-166 | KEPT | submit_event, report_coverage in mode message, submit_findings | Only the client that holds the writer role for that source can hand in what it read. Another one is refused |
| SAY-12 | State an event, a decision or a review, also for a case | PAA | BF-PAA-058; BF-PAA-093; BF-PAA-125; BF-PAA-126 | KEPT | record_statement | Written at once, as reported through the assistant |
| SAY-13 | State that a fact, a date or an amount that Aidar holds is different, or that an open item is done | PAA | BF-PAA-125; BF-PAA-129 | CHANGED | memory_propose | Waits for the person in Aidar |
| SAY-14 | State a deadline, an open item, a case, an expense or an odometer reading | PAA | BF-PAA-002; BF-PAA-125 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-15 | State a home reading, a symptom, a medicine in use or stopped, an allergy, a vaccine or an emergency contact, or correct one | OPH | BF-OPH-033; BF-OPH-043 | CHANGED | propose_entry | Waits for the person in Aidar. Until then the emergency card does not show it |
| SAY-16 | State a condition of a relative | OPH | BF-OPH-100 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-17 | State a standing preference or a new rule or monitor | OPH, PAA | BF-OPH-046; BF-PAA-160 | CHANGED | propose_entry | Waits, and is then a proposed rule until a person with the right activates it |
| SAY-18 | Ask for a calendar entry or a task about a record, or a change of one | OPH, PAA | BF-OPH-039; BF-OPH-044; BF-PAA-092 | CHANGED | propose_entry | The request is no approval. The person approves the exact change in Aidar |
| SAY-19 | Approve or decline an appointment, an external change or a write-back list | PAA | BF-PAA-092 | CHANGED | The screen Proposals | The approval is given in Aidar only (ENTRY-02) |
| SAY-20 | State a condition of one's own without a document | OPH | BF-OPH-078 | CHANGED | propose_entry | Waits for the person in Aidar. Kept as self-reported and never shown as a diagnosis. What the person feels now becomes a symptom |
| SAY-21 | State another fact about one's own health: a past procedure, an implant, blood type or height, a doctor or a cover, one dose taken, diet, exercise or sleep | OPH | BF-OPH-033; BF-OPH-090; BF-OPH-092 | CHANGED | propose_entry | Waits for the person in Aidar. Shown as reported. A dose with something that the person feels now becomes a symptom |
| SAY-22 | Add a test to the tracked ones | OPH | BF-OPH-084 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-23 | Start a topic to follow, or have its page brought up to date | OPH | BF-OPH-041 | CHANGED | propose_entry | Waits for the person in Aidar. The page of a topic has editions |
| SAY-24 | State a reference fact: a points balance, a membership, a contact, a contract or an invoice, a new vehicle, the purpose of a trip | PAA | BF-PAA-125; BF-PAA-129; BF-PAA-148; BF-PAA-151 | CHANGED | propose_entry | Waits for the person in Aidar. Shown as stated, never as verified |
| SAY-25 | Keep a topic out of the family record | OPH | BF-OPH-101 | CHANGED | propose_entry | Waits for the person in Aidar. Kept in the private record of the member |
| SAY-26 | Add, correct or withdraw a relative or a relationship, or merge two rows of one person | OPH | BF-OPH-099; BF-OPH-104 | CHANGED | propose_entry | Waits for the person in Aidar. The person who confirms needs the editor role |
| SAY-27 | Merge or stop a topic | OPH | BF-OPH-041 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-28 | Decide what is claimed for tax, or keep an experience | OPH, PAA | BF-OPH-093; BF-PAA-058; BF-PAA-127 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-29 | Change, pause or retire a rule or a monitor | OPH, PAA | BF-OPH-046; BF-PAA-160 | CHANGED | propose_entry | Waits for the person in Aidar. Only a person who may activate the rule can ask for it. A limit counts as checked only with the date that the person gives |
| SAY-30 | Answer a question that the intake asked | OPH | BF-OPH-075 | CHANGED | propose_entry | Waits for the person in Aidar |
| SAY-31 | Ask for a calendar entry or a task about nothing that Aidar holds | OPH, PAA | BF-OPH-044; BF-PAA-092 | CHANGED | propose_entry | The approval uses the event that Aidar already holds for that entry, or shows similar ones, and writes a new event only when there is none |
| SAY-32 | Have a task of the provider marked as completed | PAA | BF-PAA-083 | CHANGED | propose_entry | Waits for the person in Aidar. It names the date of its occurrence. The approval also ends the open item of Aidar |
| SAY-33 | Change the priority or the waiting state of an open item, or cancel it | PAA | BF-PAA-067 | CHANGED | memory_propose | Waits for the person in Aidar |
| SAY-34 | Have one named file read or filed | OPH, PAA | BF-OPH-022; BF-PAA-042 | CHANGED | claim_intake with the name or the reference | A file in an Inbox destination needs no confirmation, because the file is the evidence. One in another allowed place waits until a person says in Aidar whose it is and whether it concerns health. A move or a rename still needs its approval |
| SAY-35 | Have a named calendar event read and recorded | OPH | BF-OPH-044 | KEPT | submit_event with the health mark | Only the client that holds the writer role for that source can do it. Another one is refused |
| SAY-36 | Have an old text file converted into a document | OPH | BF-OPH-052 | CHANGED | claim_intake reads it as it is | Nobody converts it. No second document is needed, because the records stand in the database |
| SAY-37 | Create or join the shared family record | OPH | BF-OPH-103 | CHANGED | The assistant names the screen Family | A person does it in Aidar. Joining works with a link for one use or through the shared folder |
| SAY-38 | Have an analysis, or a report about a vehicle, made and kept | PAA | BF-PAA-170 | CHANGED | propose_entry | The conversation shows it at once. The edition to keep waits for the person in Aidar. A report can also be kept on its screen |
| SAY-39 | Correct or withdraw a condition of a relative | OPH | BF-OPH-100 | CHANGED | propose_entry | Waits for the person in Aidar. The person who confirms needs the editor role |
| SAY-40 | State a visit that took place, or something about one's own health that fits no other kind | OPH | BF-OPH-033 | CHANGED | propose_entry | Waits for the person in Aidar. Shown as reported. What fits no other kind stands on no list, card or visit sheet |
| SAY-41 | Have something deleted for good | PAA | BF-PAA-171 | CHANGED | The assistant names the screen | A person forgets an entry in Aidar after a preview of what goes and what stays. Aidar deletes nothing at a provider. For an item at a provider see SAY-42 |
| SAY-42 | Have something sent, shared, booked or paid, a permission changed, or a mail, a file or a calendar entry deleted for good, outside Aidar | OPH, PAA | BF-OPH-009; BF-PAA-171 | KEPT | The assistant with its own connection. record_statement keeps what the person says was done | Aidar starts none of it. A deletion for good needs explicit words that name the item, and never reaches an OPH original (OPH-05). The Owner decided that it stays so (CON-010) |
| SAY-43 | Say that a case is finished, with its result and outcome, correct that, or open the case again | PAA | BF-PAA-126 | CHANGED | memory_propose | Waits for the person in Aidar. Closing a case ends none of its open items |

Whatever is not in this list was not found as a request in a baseline. A new one is added here first.
