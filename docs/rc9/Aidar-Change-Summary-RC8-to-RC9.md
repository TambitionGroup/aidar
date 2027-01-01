# Aidar Change Summary, RC8 to RC9, requirements track

| Field | Value |
| --- | --- |
| Document ID | AIDAR-CHG-1.0-RC9 |
| Date | 1 January 2027 |
| Status | Draft for independent review |
| Compared with | Branch docs/rc7-health-meetings-photos-wiki at ede85bf8f26d721188772ea8c5f21d46859f93b4 |
| Baselines | OPH V5.0 and PAA V3.4 R10-C01, both effective and in live use. PAA R10-C02 as a candidate only |
| Test status | Every case is NOT_RUN. Nothing has been built, deployed or migrated from these files |

## 01 / Result

RC9 keeps all of RC8 and adds what the two live systems do and RC8 did not say. Of 276 functions in the effective baselines, 148 were already required and 78 are covered only with the RC9 additions. No baseline function is dropped. The functions marked GAP are kept as requirements, and the register says what is still missing for each.

| Coverage | OPH V5.0 | PAA V3.4 R10-C01 | PAA V3.4 R10-C02 CANDIDATE |
| --- | --- | --- | --- |
| COVERED | 65 | 83 | 0 |
| COVERED_RC9 | 10 | 68 | 0 |
| CHANGED | 25 | 18 | 0 |
| CONFLICT | 4 | 1 | 0 |
| GAP | 1 | 0 | 0 |
| OUT_OF_SCOPE | 0 | 1 | 0 |
| CANDIDATE | 0 | 0 | 5 |
| Total | 105 | 171 | 5 |

Covered means that a requirement and a test exist. It does not mean that the function works.

## 02 / Documents

| Document | Before | Now | Owner |
| --- | --- | --- | --- |
| Business Requirements, with charter and service catalogue | V1.0 RC8 | V1.0 RC9 | This track |
| Acceptance Register | V1.0 RC8 | V1.0 RC9 | This track |
| Migration Mapping | V1.0 RC1 (docs/rc6) | V1.0 RC2 | This track |
| Service Catalogue file | none | V1.0 RC9 | This track |
| Shared IDs and fixtures | none | V1.0 RC9 | This track |
| Traceability Matrix; Gap and Conflict Register | none | V1.0 RC9 | This track |
| One-Time Migration Plan | V1.0 RC3 (docs/rc6) | Unchanged. Where it names Mapping RC1, read Mapping RC2 | This track |
| Technical Architecture, data, API and MCP, capability and cost, development plan, test approach | V1.0 RC6 | Draft pull request 2 | Architecture track |
| Home, navigation, screens | BRD 04 and TA 15 | Draft pull request 4 | UX track |
| README and Claude development guide | docs/rc6 to rc8 versions | Not revised here. Assign when the three tracks are combined | Project coordinator |

The files of docs/rc8 and docs/rc6 are untouched, so the old baseline can be reproduced from the same branch.

## 03 / Changes

| Change | Subject | What changed | Where |
| --- | --- | --- | --- |
| CHG-RC9-01 | Shared IDs | One ID scheme for requirements, cases, journeys, scenes, services, entities, modules, surfaces and fixtures | New file |
| CHG-RC9-02 | Baseline reconciliation | 281 functions of the two live systems traced to requirement, module, data structure, interface, surface and test | New matrix; BRD 01B |
| CHG-RC9-03 | Gaps and conflicts | 64 items: 23 gaps, 14 conflicts, 27 discrepancies | New register; BRD 01B |
| CHG-RC9-04 | Requirements | 39 requirements added. The 213 RC8 requirement lines keep their words. GOV-01 alone shows a placeholder for the production host (CON-013) | BRD, blocks named Added in RC9 |
| CHG-RC9-05 | Product charter | Baseline rule, conflict rule and the list of Owner authorizations added | BRD 01 |
| CHG-RC9-06 | Service catalogue | Each of the 13 services names the inherited functions it keeps | BRD 07 and the catalogue file |
| CHG-RC9-07 | Acceptance | 58 baseline parity checks added beside the 83 cases. No case text changed. No retired number reused | BRD 21H; register |
| CHG-RC9-08 | Migration mapping | 11 datasets added, 96 of 111 rows carry an extra check or target, and every row names its knowledge time | Mapping RC2 |
| CHG-RC9-09 | Test data | 27 synthetic fixtures, 17 of them with exact expected answers, and a self-check | Fixture file and tool |
| CHG-RC9-10 | Health values | The latest version of a record decides. A withdrawn value is never replaced on screen by an older one | OPH-13, CON-007 |
| CHG-RC9-11 | Vocabulary and parameters | Inherited status words, codes, thresholds and intervals are listed with their new home | BRD appendices F and G |
| CHG-RC9-12 | Candidate functions | Functions that exist only in PAA R10-C02 stay switched off and never count as parity | RULE-06; BRD appendix H |
| CHG-RC9-13 | Urgent notices, unknown fields and client access | Three fixtures, fourteen structure names, two surface keys and three reference values, read against the reviewed drafts of the other two tracks | Shared IDs 06, 08 and 09; BRD appendix G; NUM-03 |
| CHG-RC9-14 | Closing an unfiled urgent item, client identity and health expenses | New cases in FX-URGENT, FX-CLIENT-ALLOW and FX-HEALTH-CALC. CON-008 and DIS-026 follow the architecture draft at 060fa6c | Fixture file and tool; register |
| CHG-RC9-15 | Scenes of urgent notices, stated use of a benefit, interaction check | What is open and what the caller sees stand apart. An assistant connection of the owner of a source sees the unfiled line (UR-6). The use that the insurer states for HB-1 differs from the known claims. One more structure name, health.interaction_check | FX-URGENT; FX-HEALTH-CALC; Shared IDs 06 |
| CHG-RC9-16 | Refunds, statements in an AI client, writer of a function | Four refund cases, the total of approved and not yet paid amounts, and the state of a limit. The tool record_statement with its scope, its daily limit PAR-42, and the structure name access.writer_role | FX-HEALTH-CALC; BRD 03 and appendix G; matrix; Shared IDs 06 |
| CHG-RC9-17 | What a person says in a conversation | Checked against both live systems and RC8. What could not start in a conversation now starts there as a proposal with the tool propose_entry (GAP-020). The confirmation in Aidar is a change that the Owner accepts or loosens before the switch (CON-009). Twelve matrix rows get a new coverage. New fixture cases for statements of one day from two clients, and receipts by payer in the refund cases | KNOW-06; BPC-OPH-16; BPC-PAA-24; register; matrix; VOC-14; PAR-36; PAR-42; FX-OPH-INTAKE; FX-HEALTH-CALC |
| CHG-RC9-18 | The complete list of what a person can start by saying it | One full pass over both baselines, with a row for each kind of request and its way in Aidar. Further requests got a way in (GAP-020). More matrix rows are CHANGED, because the entry waits for the person. CON-009 states the price of confirming first. The stopped medicine of FX-OPH-INTAKE names its record and its day, and two states of the emergency card show the price | BRD appendix I; register; matrix; PAR-42; FX-OPH-INTAKE; Shared IDs 06 |
| CHG-RC9-19 | The last gaps in the list of what a person can start by saying it | Points X1 to X6 of the last review and a further reading of both baselines. Two more functions are traced: a report or an analysis to keep, and a deletion for good only on explicit words. Eight more rows in appendix I. The reading of an earlier report and of the family record is confirmed. What an assistant does outside Aidar is a question for the Owner before the switch (CON-010). A change that is taken back before it was written at a provider is open (GAP-021) | BRD 03, KNOW-06 and appendix I; matrix; register; BPC-PAA-24; BPC-PAA-33; Shared IDs 06 |
| CHG-RC9-20 | Access list, Microsoft sign-in, mail buttons and stage gates | The Owner's instructions of 31 December 2026. Only listed accounts get in (ID-07, CON-011). One shared Microsoft registration, used for the sign-in only (ID-08). A button on Home for Outlook and one for Gmail wakes the external AI (MAIL-07, CON-012, GAP-022). A gate of the Owner after every stage (GOV-06). The production host is a placeholder (CON-013). Points Y1 to Y7 of the last review: deleting for good at a provider is part of CON-010, closing a case and what it taught have a way, a family space is created and joined in Aidar (DIS-027), and GAP-021 names all three cases | BRD 01, 02, 03, 09A, appendices G and I; AT-01, AT-02, AT-21 and AT-23 addenda; BPC-OPH-19; BPC-PAA-24; FX-TENANTS; FX-MAIL; register; matrix; Shared IDs 06 and 08 |
| CHG-RC9-21 | Two decisions of the Owner on conversations with an assistant | Decided on 1 January 2027 (UTC). What a person says to an assistant is confirmed in Aidar by default. A switch for each kind and client lets facts, dates and open items count at once, never health, money, completion, rules or calendar changes (KNOW-08, CON-009, GAP-023). On explicit request the assistant still sends, shares, books, pays, changes a permission or deletes for good outside Aidar, as today. An OPH original is never deleted (CON-010). BRD section 22 points to the gates of GOV-06 (CON-014). MAIL-07 names the folders that a press reads, and ID-08 names disconnecting and the later move to an own registration | BRD 02, 09A, 13, 22 and appendix I; register; matrix BF-OPH-009, BF-OPH-033 and BF-PAA-125; BPC-PAA-24; BPC-OPH-16; FX-CLIENT-ALLOW; Shared IDs 06 and 08 |

## 04 / Requirements added

| ID | Subject | BRD section | Source |
| --- | --- | --- | --- |
| GOV-05 | Trace every baseline function; never drop one | 01 | Project instructions sections 2 and 3 |
| GOV-06 | Stages with an Owner gate after each | 01 | Owner's instruction of 31 December 2026 |
| ID-07 | Access list, closed by default | 02 | Owner's instruction of 31 December 2026 |
| ID-08 | Microsoft sign-in with a shared registration | 02 | Owner's instruction of 31 December 2026 |
| MAIL-07 | Mail buttons on Home that wake the external AI | 09A | Owner's decision of 31 December 2026 on the mail buttons |
| NUM-03 | Attention total is a distinct union | 04 | Launch directive and case AT-03; PAA 04 s10 (brief sections 1 to 3); MED-07 and DOM-09 |
| BRIEF-03 | Canonical edition, capture record and retrieval | 08 | PAA 04 s8, s18 |
| BRIEF-04 | Brief item marks: observed, carried forward, prior edition, not verified | 08 | PAA 04 s10; PAA 08 S4 |
| BRIEF-05 | Frozen brief item withheld after its only evidence is revoked | 08 | Architecture open point DD-O1; TKG-04, SKIP-05 and BRIEF-02; case AT-90 |
| LOG-02 | Daily Log kinds and inherited operational entries | 08 | PAA 04 s7 |
| IN-08 | Per-source accounting and one disposition per item | 09 | PAA 04 s1, s3.3, s3.4, s5 |
| IN-09 | Inherited filing names and folders | 09 | PAA 03 s3; PAA 04 s6.3, s6.4 |
| IN-10 | Attachments as records | 09 | PAA 04 s5.5 |
| ACT-08 | Sent mail as evidence and waiting items | 10 | PAA 04 s5.4, s14 |
| ACT-09 | One standing write-back obligation | 10 | PAA 04 s7, s8 |
| ACT-10 | Proposed appointment lifecycle | 10 | PAA 04 s11.5, s14 |
| ACT-11 | Approval binds one immutable revision | 10 | PAA 04 s8, s11; PAA 07 |
| DATE-04 | Annual-fee evidence in four kinds | 11 | PAA 04 s14; PAA 05 |
| DATE-05 | Contact cadence for the confirmed list | 11 | PAA 04 s3, s14 |
| DOM-07 | Inherited classification kept as record attributes | 12 | PAA 04 s5.7, s6, s6.7 |
| DOM-08 | Vehicle maintenance rules and odometer | 12 | PAA 04 s13 |
| DOM-09 | Vehicle safety, recalls and alerts | 12 | PAA 04 s13 |
| DOM-10 | Daily product monitors and limit alerts | 12 | PAA 04 s16, s20 |
| KNOW-06 | Important-memory criteria and conversation capture | 13 | PAA 04 s9, s20 |
| KNOW-07 | Living cases and experience | 13 | PAA 04 s9 |
| KNOW-08 | When an entry from a conversation counts | 13 | Owner's decision of 1 January 2027 (UTC) on entries from a conversation |
| STAT-03 | Weekly and monthly summaries | 13 | PAA 04 s8 |
| TKG-06 | Withholding after the sole source is revoked | 13H | Launch directive (Northwind); TA 14D; cases AT-83 and AT-90 |
| TKG-07 | Knowledge time of records that existed before Aidar | 13H | Architecture open point MRT-O1; OPH 02 common columns; PAA 04 s6 |
| CARE-04 | Clinician question sheet outside the clinical gate | 16 | OPH 00 rule 6; OPH 01 prepare a visit, report; OPH 03 A11 |
| CARE-05 | Topic summaries | 16 | OPH 01 summaries; OPH 03 A4 |
| CARE-06 | Health items reach calendar or tasks only on request | 16 | OPH 00 authorization; OPH 01 calendar, what is due |
| PUB-06 | Clinic record reference inside the private health scope | 17 | OPH 02 record numbers |
| PUB-07 | Prohibited legacy identifiers withheld at transfer | 17 | Project instructions section 8; PAA 04 s6.6 |
| REL-05 | Three consecutive real passes before an unattended claim | 18 | PAA 03 s7; case AT-09 |
| OPH-13 | Current health value: latest version first, no fallback | C | OPH 02 current row and corrections; TA HLT-03; architecture open point DD-O7 |
| RULE-04 | Inherited vocabulary crosswalk | D | PAA 04 s1 to s16; PAA 05; OPH 01, 02 |
| RULE-05 | Reference-profile parameters | D | PAA 04; OPH 01, 03 |
| RULE-06 | Candidate-only capabilities stay conditional | D | Project instructions section 3; PAA R10-C02 03, 07 |

## 05 / Conflicts and the source applied

| ID | Conflict | Resolution | Status |
| --- | --- | --- | --- |
| CON-001 | A candidate function is worded as retained | RC9 RULE-06 and appendix H mark these capabilities conditional. Rows BF-C02-01 to BF-C02-05 are excluded from parity. ACT-06 keeps its text. | RESOLVED_IN_RC9 |
| CON-002 | Clinic record reference: last four digits against three trailing characters | RC9 PUB-06 keeps the OPH form inside the person's private health scope only. | RESOLVED_IN_RC9 |
| CON-003 | Visit preparation with questions against a Visit Brief without them | RC9 CARE-04 keeps the question sheet as a records-and-education output that does not depend on clinical decision support. VISIT-03 is unchanged. | RESOLVED_IN_RC9 |
| CON-004 | Unchanged legacy rows against never storing a government ID number | The instruction is applied. RC9 PUB-07 withholds the value at transfer, counts the row as held and leaves the legacy workbook as history. Mapping RC2 adds the check. | RESOLVED_IN_RC9 |
| CON-005 | OPH rule 1 against the one-time transfer | The launch directive is applied. The transfer loads structured rows only. OPH-07 keeps rule 1 for every later version change. | RESOLVED_IN_RC9 |
| CON-006 | One 06:00 mail sweep against push and hourly slots | RC8 timing is applied. IN-02 and RC9 IN-08 keep the coverage rules. Technical Architecture RC7 TIME-05 and TIME-07 state how: a slot proves a contiguous range, one Gmail event proves only its own message, and ages are computed from stored dates. The proof for Gmail sent and junk stays in GAP-008. | RESOLVED_IN_RC9 |
| CON-007 | Current health value when the latest version is withdrawn | The architecture reading is right and is adopted. RC9 OPH-13 states the order: latest version first, then the test, with no fallback to an earlier version. OPH-11 keeps its text and is read with OPH-13. BPC-OPH-06 and FX-HEALTH-CALC now expect no current value. Mapping RC2 checks the count of current rows by the same rule. | RESOLVED_IN_RC9 |
| CON-008 | A fresh sign-in before closing an account | RC8 is the higher source and is applied. A valid session is enough. The closure stays protected by the typed word, by the fourteen days in which nothing is deleted (PAR-41), and by a visible notice with Cancel during that time. When the session has expired, the person signs in at the common entrance as usual. An extra sign-in for this one action would need an Owner decision. The notice stands inside Aidar only. The Owner decides, together with PAR-41, whether that is enough. | RESOLVED_IN_RC9 |
| CON-009 | Confirming in Aidar what was said in a conversation | Decided by the Owner on 1 January 2027 (UTC): confirm by default, with a switch for each kind and assistant. The choices were to confirm always, to confirm by default with such switches, and to write at once as PAA does today. RC9 KNOW-08 states the decision. Every switch starts off and exists for facts, dates and open items only. Health, money, completion, rules and calendar changes are always confirmed. This track adds two limits that follow from RC8 and not from the decision itself: an entry that differs from a verified fact waits (TKG-03), and so does one that resembles an existing record, because a person has to choose. What the architecture and the screens still need for the switch is GAP-023. | RESOLVED_IN_RC9 |
| CON-010 | Sending, sharing, booking, paying and deleting for good on request in a conversation | Decided by the Owner on 1 January 2027 (UTC): as today. The choices were to keep it so, to send each such action through a proposal in Aidar, and to forbid it. The assistant does it with its own connection when the person asks for it in the conversation at hand, under the confirmation of that product. It deletes a mail, a file or a calendar entry at the provider for good only on explicit words that name the item, never as part of a clean-up. An OPH original is never deleted, also not on such words (OPH-05). Aidar starts none of it, forbids none of it, and keeps only what the person says was done, as reported. The risk stays as it is today: information about health can leave by mail with no approval in Aidar. For Aidar itself the limits of RC8 hold as before. | RESOLVED_IN_RC9 |
| CON-011 | Free entry after a sign-in against the access list | The newest instruction of the Owner is the higher source and is applied. RC9 ID-07 states the list. The four RC8 lines keep their text and are read with it: a successful sign-in is enough for a listed account, and the entry on the list is the one condition beside it. Everything else of ID-01 and ID-02 stays, so Aidar asks for no password, code, document or second identity. Several unrelated accounts remain possible, each with its own private workspace. Public registration is a later target and needs a new Owner decision. AT-01 and AT-02 run with listed accounts, and both also show what an account that is not listed gets. | RESOLVED_IN_RC9 |
| CON-012 | A press in Aidar that starts an external task | The decision of the Owner is the higher source and is applied as one narrow exception, RC9 MAIL-07: only a press of the signed-in person, only the own task, one start for each press and no repeat by Aidar. The mail rules of RC8 stay as they are. A press is the explicit request that MAIL-02 allows, and no routine check. It is no slot. A mail button is no chat link, so AI-03 holds. Aidar still holds no token of a mailbox and calls no mail interface. | RESOLVED_IN_RC9 |
| CON-013 | The production host in public text | RC9 shows a placeholder in GOV-01. This is the only change in an RC8 requirement line. New text of this track names no real host. The older files are a fixed baseline and stay as they are. Whether they and the history are cleaned is for the Owner. This track recommends to leave them, because a clean history needs a rewrite of the whole repository and the name becomes public with the first use of the address. | OWNER_AT_GATE |
| CON-014 | No routine approval pause against a gate after every stage | The newer instruction is the higher source and is applied (RC9 GOV-06). Within a stage the work still goes on without a pause. At the end of a stage it stops. The sentence in section 22 keeps its words, and a note below it names GOV-06. | RESOLVED_IN_RC9 |

## 06 / What remains open

| Who closes it | Items |
| --- | --- |
| Architecture track | GAP-008, GAP-022, GAP-023 |
| UX track | none |
| Private material must be read at the migration step | GAP-001, GAP-002, GAP-003, GAP-004 |
| Migration step | GAP-006, GAP-015 |
| Owner, at the end of stage 1 | CON-013, GAP-021 |
| Owner, before public registration opens, which is closed for now (ID-07) | GAP-018. The export time and the closure wait (PAR-40, PAR-41). Whether the notice of a requested closure inside Aidar is enough, or should also go out of Aidar (CON-008) |
| Owner, before live use | The close band of each monitored product (PAR-38) |
| Next version | GAP-019 |

The register explains each item. 41 items are resolved in RC9 and 10 are deliberate changes kept in view.

The independent review of the first scope passed in round 3 at commit 780d474. Change CHG-RC9-13 passed its own review in round 1 at commit 4e870ab. Change CHG-RC9-14 passed its own review in round 1 at commit a2c44b8. Change CHG-RC9-15 passed its own review in round 1 at commit 6af9165. Change CHG-RC9-16 passed its own review in round 1 at commit 70553cf. Change CHG-RC9-17 passed its own review in round 1 at commit b05f185. Change CHG-RC9-18 passed its own review in round 1 at commit b9c10bb. Change CHG-RC9-19 passed its own review in round 1 at commit 5079387. Change CHG-RC9-20 passed its own review in round 1 at commit 9f5d811. Change CHG-RC9-21 is a new scope and needs its own review. It writes down two decisions of the Owner and closes the points K1, K2, K4 and K5 of the last review. K3 is closed in the words of MAIL-07, and its fixture case is N14. CHG-RC9-20 closes the points Y1 to Y7 of the last review and reads the architecture draft at 7bf0355. Rows A-68, A-69 and A-80 to A-83 of that draft, which this change follows, passed their review. Row A-67 holds the rule of CON-010, without the deletion at a provider (N12). Row A-65 is open, and what rests on it is GAP-021. Point S5, older surface keys for two screens in the UX data contract, is closed in pull request 4 at commit c5e3bcc.

Points that do not block and are kept for the next version:

| ID | What to change |
| --- | --- |
| N2 | FX-DATES compares the bill with the last amount only. Name the comparator, and add a row where the comparison with the same month last year gives another flag |
| N4 | Add a failed file to FX-OPH-INTAKE |
| N5 | Say whether the school message in FX-MAIL is a request or an event, and make its expected result agree with FX-DATES TA-1 |
| N6 | State in FX-AHL that the weekly count and the revoked pairing are separate scenarios |
| N7 | List AT-90 for the Personal Wiki as well, in section 07 and in the acceptance register |
| N8 | Widen the text of BF-OPH-018 to symptoms that the member reports |
| N9 | Add to FX-DATES a move and a cancellation each approved and then withdrawn before it reached the provider, with what Aidar then shows. The rule is open (GAP-021). Due before PA-02 |
| N11 | Add a data set for a kept report about a vehicle and a kept analysis (GAP-019). Due before PA-05 |
| N12 | Row A-67 of the architecture draft should name the deletion for good at a provider, as CON-010 does, with the exception for OPH originals. The Owner decided CON-010. Due before the step that retires OPH |
| N13 | Section 08 of the test approach of the architecture draft does not name the new steps F-05, XO-08 and CP-14 yet. The step column of the Acceptance Register follows it. Due before F-05 |
| N14 | Add to FX-MAIL the first reading of a mail folder that has no position yet, with the mail that waited since the source was connected. Due before XO-08 |
| T6 | Consider a computed benefit figure, always shown as "at most", for a cover whose use the insurer has not stated |

## 07 / Acceptance and the three RC8 enhancements

The register holds 83 acceptance cases and 58 parity checks. The three enhancements are proved by these cases:

| Enhancement | Cases |
| --- | --- |
| Graphiti temporal knowledge | AT-36, AT-83, AT-84, AT-85, AT-90, AT-91 |
| Personal Wiki | AT-76, AT-77, AT-86, AT-91 |
| Granola meetings | AT-70, AT-71, AT-72, AT-87, AT-88, AT-89, AT-91 |

AT-91 is listed three times. It names the meeting and the Wiki directly. That it also exercises the two-clock model is this track's reading.

## 08 / Migration mapping

| New row | Dataset | Target | Disposition |
| --- | --- | --- | --- |
| MM-112 | Notice history | life.vehicle_notice | IMPORT_AUTHORIZED_FACTS |
| MM-113 | Trip summary | report.trip_summary | REBUILD_AND_COMPARE |
| MM-114 | Vehicle dashboard | report.vehicle_dashboard | REBUILD_AND_COMPARE |
| MM-115 | Vehicle living files (profile and maintenance history) | life.vehicle; source.drive_item; source.item_revision | REFERENCE_AND_RECONCILE |
| MM-116 | Case and experience living files | source.drive_item; source.item_revision; knowledge.case_link | REFERENCE_AND_RECONCILE |
| MM-117 | Proposals and write-back lists | life.proposal; knowledge.decision | MAP_NO_REPLAY |
| MM-118 | Coverage positions | source.coverage; source.scan_checkpoint | MAP_CONTROL |
| MM-119 | Monitor observations | report.monitor_result | IMPORT_AUTHORIZED_FACTS |
| MM-120 | Period summaries (weekly, monthly, yearly and March review) | report.period_summary | REBUILD_AND_COMPARE |
| MM-121 | Linked notes | report.notes_export | REBUILD_AND_COMPARE |
| MM-122 | Rule release folders | ops.version_history; source.folder_binding | MAP_CONTROL |

All 122 rows are UNVERIFIED until the installed headers are read. 35 data structures have no mapping row, because setup, operation or the load of another record fills them: access.subject, family.join_link, family.shared_space, family.visibility, health.absence_statement, health.family_exclusion, health.health_period, health.health_sample, health.question_sheet, health.report_edition, health.topic, health.topic_page, health.tracked_test, knowledge.memory_entry, knowledge.suppression, life.effect_check, life.event_version, life.meeting_claim, life.odometer_reading, life.proposal_decision, life.proposal_item, life.proposal_revision, life.record_version, life.urgent_notice, ops.audit_event, ops.receipt, report.brief, report.kept_edition, report.projection, source.connection, source.evidence, source.locator, source.meeting_revision, source.read_request, source.scope_rule.

## 09 / Answers to the other tracks

| Question | Answer |
| --- | --- |
| Architecture DD-O1, frozen brief and later revocation | BRIEF-05, DIS-020 |
| DD-O2, retention of audit rows | Interim rule in GAP-018. The Owner sets the period later |
| DD-O6, four fixture cases | FX-NORTHWIND chained and multi-valued variants, FX-HEALTH-CALC records, FX-HOME-0412 variant without health access |
| DD-O7, current health value | The architecture reading is adopted: OPH-13, CON-007 |
| MRT-O1, knowledge time of inherited records | TKG-07, DIS-021 and a column of Mapping RC2 |
| MRT-O4, private run summaries | DIS-022 |
| UX Q1 to Q5, day and meeting data | DIS-025 |
| UX Q6, screen IDs | GAP-016 closed by the UX Screen Catalogue |
| UX Q7 and U8, urgent notice on Today | FX-URGENT and NUM-03 |
| UX Q8, key for the monitors screen | SUR-MONITORS |
| UX Q9, emergency card | FX-FIELD-STATE, and DIS-026 for the date of birth |
| UX Q10, key and data for the page that allows an AI client | SUR-ALLOW-CLIENT and FX-CLIENT-ALLOW |
| UX Q11, health expenses beside HI-1 | FX-HEALTH-CALC, block health_expenses |
| Architecture N43, expense without a receipt | Confirmed from the baseline: it is in no actual total. FX-FINVEH has the variant |
| N44, three default values | PAR-39 to PAR-41. The extra sign-in before a closure is not adopted (CON-008) |

## 10 / Decisions taken by this track

These can be reversed. The Owner or a reviewer may object to any of them.

1. RC9 files stand in docs/rc9 and only add. RC8 requirement and case texts are not edited, apart from the placeholder in GOV-01 (CON-013).
2. The product charter is BRD section 01 and the service catalogue is BRD section 07, with one machine-readable file.
3. Journeys, increments and steps in the register come from this track and the architecture draft. They are planning data, not evidence.
4. Baseline functions are described in our own words. Private parameter values are named without their value.
5. The widget total equals the Home total with the Health option on or off (DIS-024).
6. A caller without health access gets no neutral health line.
7. The access list and the mail buttons add to RC8 and replace no line of it. The newer rule wins where they differ (CON-011, CON-012).

## 11 / Checks made

| Check | Result |
| --- | --- |
| Fixture self-check | 1148 checks, 0 failures |
| RC8 requirement lines in RC9 | 212 of 213 identical. GOV-01 differs only in the placeholder for the host |
| RC8 values in the acceptance register | All identical |
| Private identifiers of the baselines in these files | None found |
| Runs of eight or more words shared with the private baseline texts | None found |

The author made these checks. They are not an independent review and not a test of Aidar. The checksums of the files are in SHA256SUMS-requirements.txt.
