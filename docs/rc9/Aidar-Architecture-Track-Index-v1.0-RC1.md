# Aidar | Architecture and Capability Track • Index

AIDAR-ARX-1.0-RC1 • 30 December 2026 • Public technical draft

Entry point for the files of the architecture and capability track in this folder. Design documents only. Nothing here has been built, deployed or tested. Every status is NOT_RUN.

## 01 / Baseline used

| Item | Value |
| --- | --- |
| Design branch | docs/rc7-health-meetings-photos-wiki |
| Branch head recorded before planning | ede85bf8f26d721188772ea8c5f21d46859f93b4 |
| Time of check | 30 December 2026, about 05:10 UTC |
| main | Old design. Not used as a baseline and not changed. |
| docs/rc8 and docs/rc6 | Unchanged by this track. The old baseline stays reproducible from the head above. |

| Baseline file | SHA-256 |
| --- | --- |
| docs/rc8/Aidar-Business-Requirements-v1.0-RC8.md | 44fabdc17726011c3ba4458a2750edd9537963acc8e29d544bc38f58592f5511 |
| docs/rc8/Aidar-Technical-Architecture-v1.0-RC6.md | 22053beaa4e851b44c45dc70e26c14cd2067d35e8c659d91ed2964bf9e579435 |
| docs/rc8/Aidar-Acceptance-Register-v1.0-RC8.csv | bd2354482a54e64f92c039ffba021b32d7c960ad15b4ed660e2c9c3a13105040 |
| docs/rc8/Aidar-Claude-Project-Launch-iPhone-First.md | d8e4fe6b87bfa76f8ef9959c3a16973caa581b0b8e2447d9e10d2f98d53f9a57 |
| docs/rc6/Aidar-One-Time-Migration-Plan-v1.0-RC3.md | 2d5b771b60c39d960dff5c2c55406f4c80c68e65c7e667e9bc2fdaec070641f5 |
| docs/rc6/Aidar-Migration-Mapping-v1.0-RC1.csv | 8e329ef4bfb557dc8d9d713b0d63530aeb56a6c488f848fc7b0ab3d42bb35115 |

Counts at the time of check: 83 acceptance cases, all NOT_RUN. 111 mapping rows, all UNVERIFIED.

## 02 / Files of this track

| Document ID | File | Answers | Replaces |
| --- | --- | --- | --- |
| AIDAR-CCM-1.0-RC1 | Aidar-Capability-and-Cost-Matrix-v1.0-RC1.md | What each platform gives at no extra charge, read on 30 December 2026, for the Owner and for public users separately | New |
| AIDAR-TA-1.0-RC7 | Aidar-Technical-Architecture-v1.0-RC7.md | The whole architecture, with the RC7 revisions applied in place and listed in its section 00 | TA RC6, which stays in docs/rc8 |
| AIDAR-DD-1.0-RC1 | Aidar-Data-Design-v1.0-RC1.md | The PostgreSQL model: roles, row security, write contract, two-clock knowledge, Health, storage | New. Named by TA section 05. |
| AIDAR-API-1.0-RC1 | Aidar-API-and-MCP-Contracts-v1.0-RC1.md | REST routes, MCP authorization, scopes and tools, outcome codes | New. Details TA 07 and 07A. |
| AIDAR-XOC-1.0-RC1 | Aidar-External-Operator-Contracts-v1.0-RC1.md | What an AI operator may do, in which order, with which evidence | New. Details TA 07B, 08 and 08A. |
| AIDAR-MRT-1.0-RC1 | Aidar-Migration-Recovery-and-Test-Approach-v1.0-RC1.md | How data moves once, how it is recovered, how every claim is tested | New. Companion to Migration Plan RC3, which stays governing. |
| AIDAR-DEV-1.0-RC1 | Aidar-Development-Plan-v1.0-RC1.md | Parallel tracks, step IDs, dependencies and exit criteria, starting with the two-user working slice | New. Details TA 19. |

Reading order: matrix, architecture section 00, data design, contracts, operator contracts, approach, plan.

## 03 / What changed against TA RC6

| Area | RC6 | RC7 and companions | Why |
| --- | --- | --- | --- |
| Scheduled work | A schedule table with no compute budget | Two Cron expressions, none under 60 minutes. Event-time routes come from AI operators (ARC-10, JOB-05 to JOB-08). | A five-minute trigger keeps Neon awake and spends the monthly compute in about 17 days |
| Handler work | The 10 ms CPU limit was noted | A design rule: authentication, routing and one database round trip. No import, OCR or inference in a handler (ARC-11). | Turns a documented limit into something a test can check |
| Request context | Set transaction-locally by the runtime | Resolved from the credential inside the database and signed there (ARC-12, IAM-07) | The runtime role must not be able to assert a tenant |
| Credentials | Not detailed | Opaque 256-bit values stored as verifiers, with a Worker-keyed tag checked before any database call (IAM-08, EDGE-09) | No CPU-heavy hashing, and an unauthenticated caller cannot spend database compute |
| Database roles | Runtime role without bypass, forced policies | The same, and every role is created with SQL | Roles created through the Neon console inherit a bypass of row security |
| Usage tracking | Recheck plan headroom | An internal usage ledger with warn and defer thresholds (OPS-05) | The consumption API is not available on Free |
| Recovery | Targets of 15 minutes and four hours, unproven | A 24-hour bound by encrypted incremental export, six hours of instant restore, one manual snapshot (REC-01, REC-04 to REC-06) | Free plan limits. An Owner decision, never a silent upgrade. |
| Knowledge model | Two clocks described in 14D | Physical tables, an exclusion constraint, one resolver that replays the still supported assertions, revocation through evidence availability (Data Design 10, TA 14D step 7) | Makes the Northwind answers computable and testable, also after a source is withdrawn |
| Names | Some records had two names | One entity ID equals one table name, aligned with the shared register | Shared IDs across the three design tracks |
| Owner and public users | One status | Separate status for the Owner pilot and for public users in every capability row | Launch directive |
| Development sequence | Increments 0 to 5 | A working slice first, with no cloud resource (row W) | Launch directive |

## 04 / Shared register

Entity names follow AIDAR-IDS-1.0-RC9. Data Design section 02 confirms the provisional names, adds ten new names and settles the three naming notes. The requirements track owns the register and applies those decisions there.

## 05 / Owner decisions raised by this track

Full text with usage, cost, options and recommendation: matrix section 14 and TA section 20.

| ID | Subject | Blocks |
| --- | --- | --- |
| OD-A1 | Cloudflare account and hostname | Any deployed test or proof |
| OD-A2 | Which AI client writes unattended | Unattended mail and brief routes |
| OD-A3 | Recovery runner and private destination | Recovery proof, live data |
| OD-A4 | Workers KV for authorization state | Nothing. A default exists. |
| OD-A5 | Restricted Google read scope for the Owner's own account | Seeing direct deposits with a real account |
| OD-A6 | Neon test project and test Worker | Every real-provider proof |
| OD-A7 | Public registration stays closed on Free | Nothing in the pilot |
| OD-A8 | 24-hour recovery point | The recovery line of the production gate |
| OD-A9 | Neon region | Creating any Neon project |
| OD-A10 | Which AI connections may reach the production database | Live data only |

None of them blocks the working slice.

## 06 / Open points for other tracks

| Item | For | Where |
| --- | --- | --- |
| DD-O1, DD-O2 | Requirements | Data Design 18 |
| DD-O6: one fixture case is still asked, the FX-NORTHWIND variant multi_valued_value_replaced. The others are published. | Requirements | Data Design 18 |
| DD-O7: settled by BRD OPH-13 and conflict CON-007 | Closed | Data Design 12 and 18 |
| MRT-O6: list of access suspended after a restore, a convenience for a later version | iPhone UX | Approach 12 |
| MRT-O1, MRT-O4 | Requirements | Approach 12 |
| Mapping RC2: targets for run history and for filed-evidence index rows | Requirements | Data Design 02, naming notes 2 and 3 |
| Exact values for the fixtures that are published as an outline, before the step that uses them | Requirements | Approach 08 |
| Home and navigation design as input to step W-05. The data needs of that design are answered. | iPhone UX | Plan 05, API 05B |

## 07 / Privacy check of these files

No account name, login, account or project identifier, credential, real personal data or PAA and OPH text appears in this folder's files from this track. Connection checks are reported without identifiers. Private details are kept in project memory only.

## 08 / Changes after the first complete push

The independent review started from commit 669bc3f. Round 1 ended on 30 December 2026 as not passed, with seven blocking findings B1 to B7 and fifteen further items N1 to N15, published as a comment on the pull request of this track. Rows R1-04 to R1-13 are the fixes, in commit 95a6b02. Round 2 ended the same day as not passed: B1, B2, B5, B6 and B7 are closed, and one narrow part each of B3 and B4 stayed open. Rows R2-01 to R2-04 are the fixes, in commit 72c3a47. Round 3, the last round, passed the same day at that commit with no blocking finding open. The multi-valued correction was closed by test. The restore procedure was closed by reading, because it has no SQL in the design, so drills D1 and D2 still have to cover family records, source bindings, settings and the suspension path. Section 09 logs what is left for the next version.

Rows A-01 to A-09 came after commit 72c3a47 and are not covered by those three rounds. They have a review of their own, also with at most three rounds. Its round 1 ended on 30 December 2026 as not passed, with three blocking findings and thirteen further items L1 to L13. Rows AR-01 to AR-03 are the fixes. Rows A-08 and A-09 were added after that round, in a commit of their own, 917914b. Round 2 closed B1 and B3 and left one part of B2 open, which row AR-04 fixes. The new scope of A-08 and A-09 has its own count of rounds. Its round 1 ended as not passed with three blocking findings U1 to U3, which rows AU-01 to AU-03 fix. At f7203a8 round 3 closed B2, so the review of rows A-01 to A-07 ended as passed. Round 2 of the new scope closed U1 and U3 and found one new blocking point in the fix of U2, which row AU-04 fixes. Round 3, the last, ended at 5b585a6 as passed, with no blocking finding open in either review.

The fixes were tried on a local PostgreSQL 16 instance by the author. That is a self-check, not acceptance evidence, and every status stays NOT_RUN. Step F-03 repeats the checks on PostgreSQL 18.

| ID | Source | Finding | Class | Fix | Files |
| --- | --- | --- | --- | --- | --- |
| R1-01 | Step CP-02 on the Neon test project, 30 December 2026, finding E-1 of the test environment evidence. Confirmed by this track the same day with a read-only listing of the test project's database and roles, and against the Neon page "Manage database access", last updated 22 December 2026. | Neon names the role it creates with a project after the database. A database named aidar receives aidar_owner, an administrator that bypasses row security. The Data Design gave the same name to the schema owner, which must not bypass it. A bootstrap that skipped an existing role would have left every table owned by the bypassing role. | Security hole, blocking | Schema owner renamed aidar_ddl. No design role name may end in _owner. The bootstrap fails closed on any existing role whose attributes or memberships differ. An ownership assertion runs after the bootstrap, after every migration and at every release. | Data Design 04, 16, 17. Approach 06 step 4 and 11. Plan F-03 and CP-02. |
| R1-02 | Step CP-02, same run | Versions on the Neon test project: PostgreSQL 18.7, btree_gist 1.8, pgcrypto 1.4, pg_trgm 1.6, pgvector 0.8.7 | Information | Recorded. Container pinned to PostgreSQL 18. Open point DD-O3 settled on the built-in uuidv7(). | Data Design 18. Approach ENV-02. Plan F-01. |
| R1-03 | Self-check of this track | The plan cited steps IV-02 to IV-08 without defining them. The working slice was listed as starting at F-01 although its first step depends on F-03. | Not blocking | Steps defined in plan section 08. Start corrected. | Plan 02 and 08. |
| R1-04 | Review round 1, B1, security | The runtime role could create a type in the temporary schema that shadowed a built-in type inside the context functions, run its own code as the function owner and read the signing key. Reproduced. | Blocking | Every function of every Aidar schema fixes its search path with the temporary schema last, including the functions that a definer function calls. Fixing the entry point alone still leaked the key in the self-check. TEMPORARY on the database and CREATE on schema public are revoked from PUBLIC. A release check reads the setting of every function. A denial test is added. | Data Design 04 rules 3 and 5, 05, 16, 17. TA IAM-07. Plan F-03. |
| R1-05 | Review round 1, B2, security | The schema owner name collided with the platform's own administrator role. The name was fixed in R1-01. TA IAM-07 still said that the context function is owned by the migration role. | Blocking | IAM-07 now names the owner as a role that cannot log in, cannot bypass row security and is not the schema owner. | TA IAM-07 and change row R7-20. |
| R1-06 | Review round 1, B3, security | A restore applied revocations from the newest export, which can be a day old, and kept credentials issued before the restore point. Credential and grant revocations were not journaled. | Blocking | A trigger journals every revocation. The journal is read from the faulty database after the freeze and before restoring. After any restore every missing entry is applied and every credential is revoked. When the faulty database cannot be read, other people's access is restored as suspended and the remaining window is stated. | Data Design 14. Approach 05.1, RSTO-11, section 06 steps 2, 7, 8 and 9, drill D1. TA REC-07. Plan DD-06. |
| R1-07 | Review round 1, B4, wrong result | Revoking the source of an intermediate correction gave two confirmed values for one instant. Reproduced. | Blocking | The resolver no longer hides and reopens stored rows. It replays the still supported assertions in knowledge-time order. Stored rows carry the assertion they restate. A chained fixture variant is specified and asked of the requirements track. Self-check: the ten published queries, five revocation cases and 12,000 random point queries, none with more than one row. | Data Design 10, 15, 17. TA 14D step 7. Plan W-06. Approach 08. |
| R1-08 | Review round 1, B5, wrong result | The current health row was defined as the row without a pointer to a successor, so a latest version entered in error showed as current, and inherited chains could show two current rows. | Blocking | Current is the highest version of the identity, then suppressed when that version is entered in error, replaced by another record or without an available source. An earlier version is never shown in its place. The pointer keeps its inherited meaning and no longer decides between versions. The same order applies to report revisions and Apple Health revisions. | Data Design 12, 15, 17. Plan OP-02. |
| R1-09 | Review round 1, B6, security | Health content held in life, source and report rows was readable with a life scope and no health scope. | Blocking | A health marker on every such root row, a row policy that requires the health scope for the marked person, a parent-visible policy on child rows, marker rules, and a neutral projection on compact surfaces. | Data Design 03, 05, 17. TA IAM-09. Plan W-02. |
| R1-10 | Review round 1, B7, data loss | The export role read no row. No table had a change sequence, so updates in place and deletes were not captured. No count was compared with the source. No path covered all tenants, and the restore role was not named. Part (a) reproduced. | Blocking | An export context and policy for all tenants. A change stamp on every exported row and a tombstone for every delete. A count check against an independent census in the same snapshot. An export register that fails the release for an unclassified table. A restore role and kit that exist only during a restore. Self-check: update, delete and a late commit captured. | Data Design 03, 04, 05, 06, 14, 15, 16, 17. Approach RSTO-02 to RSTO-04, RSTO-08 to RSTO-10, section 06. TA REC-04. Plan F-03, DD-05, DD-06. |
| R1-11 | Self-check while testing R1-09 | The health read policy compared a UUID with an array without a cast and would not have been created. | Wrong result at build time | The cast is written in every policy that uses the subject list. | Data Design 05. |
| R1-12 | Self-check while writing R1-08 | The earlier text let a correction update the pointer on the previous version, which the inherited model does not do. Health rows are now append-only without exception. | Follows from R1-08 | Removed. | Data Design 12. |
| R1-13 | Self-check while writing R1-08 | Published fixture FX-HEALTH-CALC expects the earlier version as current when the latest version is entered in error. That is the reading that TA HLT-03 forbids. | Conflict between a fixture and the architecture | Reported to the requirements track as DD-O7. This track follows HLT-03. | Data Design 12 and 18. |
| R2-01 | Review round 2, B3 remainder, security | A journal row holds identifiers and a state word. After a restore an added forget request, suppression or folder exclusion, a reduced record type or scope, an earlier end, a lower role and a health marker were lost. | Blocking | After the freeze the journal, the current rows of every restricting table and the health markers are captured, with the count check of an export. After any restore state is compared with state, the narrower value wins, missing restrictions are added and nothing is widened. The journal becomes the cross-check. Without a capture, source bindings are suspended as well as other people's access. Found while fixing: family records marked withdrawn were not covered, and now are. Drill D1 gets three cases, two of them the ones the reviewer asked for. Self-check: a restore between two scratch databases with twelve changes, all restrictions held and nothing was widened. | Data Design 08, 11, 14, 16, 17. Approach 05.1, RSTO-10, RSTO-11, section 06 steps 2, 7, 8 and 9, remaining exposure, drills D1 and D2, MRT-O7. TA REC-07 and OD-A8. Matrix OD-A8. Plan DD-06. |
| R2-02 | Review round 2, B4 remainder, wrong result | Replacing one value of a multi-valued fact left the old value confirmed. Reproduced. | Blocking | The same decision also writes the withdrawal of the old value, an assertion with negative polarity on the corrected interval. An entity and predicate has one edge row, or one per target node, so a value cannot sit on a second row that a correction misses. A fixture variant is specified and asked of the requirements track. Self-check: the variant and 6,000 random point queries, no wrong answer. Without the rule the same test gave 174 wrong answers. | Data Design 10 and 17. TA 14D step 3. Plan W-06. Approach 08. |
| R2-03 | Review round 2, N16 | The journal is copied whole in every set, but an incremental set compared it with the count of changed rows, so every incremental run after the first revocation would have failed | Not blocking, fixed on request with R2-01 | The journal is compared with the count of all rows in both kinds of set. | Data Design 14 and 17. Approach RSTO-08. Plan DD-05. |
| R2-04 | Review round 2, N17 | Journal entries were compared by a number that a restored database can issue again | Not blocking, settled by the rewrite of R2-01 | Each entry has a UUID, and the restore compares state, not numbers. | Data Design 14 |
| A-01 | Requirements register, GAP-007, GAP-017, DIS-006, DIS-014, DIS-018 | 101 baseline functions had a route without named fields. Six record names were provisional. Refused writes, inherited run fields and source numbers had no fixed place. | Register item | Field groups for every route. All six names confirmed with keys and export treatment. Three refusal cases kept apart. Every inherited run field mapped. Source numbers allocated in the intake transaction. | API 05A. Data Design 02, 07, 09, 14, 17. |
| A-02 | Requirements register, DIS-002, DIS-024 | Meaning of a partial widget, and whether the attention total moves with the Health option | Register item | Rule for complete and partial. The total equals the grantor's Home total and is computed by a function that returns numbers only. The function is owned by aidar_census, which so far owned one function. Self-check on the local instance passed. | Data Design 04, 05, 17. TA 15C WD-06 and WD-07. API 05. |
| A-03 | Requirements register, GAP-008, CON-006 | Coverage under Gmail events and Outlook slots, and sent and junk mail | Register item | Coverage per source and folder class. A Gmail event never proves contiguous coverage. Sent and junk in Gmail are read on request until CP-05 proves the trigger. | TA 08 TIME-04 to TIME-07. Data Design 08. API 07. Operator Contracts 03, 04, 08, 10. Matrix 08. Plan CP-05. |
| A-04 | Requirements register, DIS-010, DIS-023 | Financial handoff pause as a rule, and eleven acceptance cases without a suite | Register item | LIFE-05 and a BLOCKED_POLICY row. AT-51 to AT-56, AT-70 to AT-72, AT-88 and AT-89 assigned to increments 2 and 3. | TA 12. Matrix 08. Approach 08. |
| A-05 | iPhone design track, Screen Data Contract and points A1 to A7 | 58 of 113 screen blocks were named in part and 9 not at all. A partial count gave no reason, STALE_VERSION carried no current value, and two units could have shared a series. | Correctness for A2, A4 and A6, otherwise completeness | Section 05B covers the 67 blocks. A Home count is now an object with value, verified and gap references, under the key names of the fixture. | API 03, 04, 05, 05B, 09 |
| A-06 | Steps CP-01 and CP-02 on the test environment, 30 December 2026 | First real-provider results, and the answer to DD-O5 | Information | Results listed apart from the document review, with their limits | Matrix 01 and 03. Data Design 18. |
| A-07 | Requirements review, DOM-10 and PAR-38 | A monitor carried a value and no limit, distance, state or flag, so the inherited daily alert was missing | Baseline function | Limits and bands are verified configuration in ops.rules. Aidar computes the state inside publish_brief, and the operator cannot send one. The rule table gives the published result for all eleven cases of PM-V1 to PM-V11, checked by the author with a small script. | Data Design 02, 14, 17. API 05A, 05B, 07, 09. Operator Contracts 04. Plan PA-03. |
| A-08 | iPhone design track at 72a5137, points A8 to A11 and the changed blocks | An urgent notice had no record. The Visit Brief had no state per section, and nothing could tell a withdrawn value from one never recorded. A document revision did not say where it was first reported and where verified. | Correctness for A8 and A9, otherwise completeness | life.urgent_notice with rules for raising, counting and closing. Twelve brief sections and every card field with a state. State views and absence statements. Confirmation per revision. Counts through the day, trip parts and the travel document check. The offline copy lives in the open app only. | Data Design 02, 05, 09, 12, 14, 17. API 04, 05B, 07, 09. TA 13D. Operator Contracts 04. Plan PA-02, OP-01, OP-02, OP-05. |
| A-09 | Requirements track at 780d474, DOM-10 | One product can have limits on different instruments, and an observation held one value | Correctness | One entry per measured item. Each limit names its item and has its own state. No state for the product as a whole. All five cases PM-W1 to PM-W5 checked by the author with a small script. | Data Design 14, 17. API 05A, 05B, 07, 09. Plan PA-03. |
| AR-01 | Review of the additions, round 1, B1, security and wrong result | The condition of census_read was not written. PostgreSQL joins the policies of one role with OR, so a policy without a condition let the widget count another tenant. Reproduced. | Blocking | census_read is written as SQL and is true only in an export context or for aidar_migrator. A denial test in F-03 and a second tenant in UX-05. L8 is settled with it: aidar_migrator may SET ROLE to aidar_census, without inheriting it, to create its two functions. Self-check passed. | Data Design 04, 05, 17. Plan UX-05. |
| AR-02 | Same review, B2, wrong result | The widget function had no policy for the tables behind mail, inbox, agenda, coverage and brief, and an empty set gave complete | Blocking | Every table that the function reads is listed with its policy. The function returns the whole payload. One rule says when a source is verified and which count depends on it. The answer starts from the expected sources, so a missing row is a gap. L1, L3 and L10 are settled with it. Self-check passed. | Data Design 05, 17. API 05, 05B. TA WD-06. |
| AR-03 | Same review, B3, wrong result. Also reported by the requirements track. | Failed changes counted as pending write-backs, against FX-DAY-0212 | Blocking | A table says what feeds each bucket. A failed change is a processing failure until it is reconciled. A proposal that waits for approval is pending as well. Each object counts once. The standing obligation keeps its own number. Self-check: the counts of DAY-06. | Data Design 09, 17 |
| AR-04 | Review of the additions, round 2, B2 remainder, wrong result | One verified row was enough for a source although coverage is kept per folder class. The outcome of the last run was in no table that the widget reads. No writer of the drive rows was named. | Blocking | Every row in mode slot or event must be verified. source.coverage holds the last outcome, the open failures, the slots and the grace. A table names the writer and the mode per folder class. Self-check passed. | Data Design 05, 08, 17. API 07. |
| AU-01 | Review of A-08 and A-09, round 1, U1, wrong result | A revision that left out the optional mark closed a critical notice | Blocking | A missing mark never closes. An operator can only report that a completely read newer revision no longer carries the mark. A person closes. | Data Design 09, 17. API 05B, 07, 09. Operator Contracts 04. Plan PA-02. |
| AU-02 | Same round, U2, wrong result and undefined permission | The narrow permission for urgent notices had no scope, grant, policy or test, and its insert and its replay both failed | Blocking | The permission is removed. A health notice needs health.write. A client without it gets HELD, and the owner of the source gets one line without content on Home that opens the original. Kinds are limited by the way in. | Data Design 09, 17. API 05B. Operator Contracts 04. |
| AU-03 | Same round, U3, wrong result | The emergency card could say none when a recorded entry only lost its source | Blocking | A record that lost its source blocks none, whatever its date. Self-check passed. | Data Design 12, 17. API 05B. |
| AU-04 | Same review, round 2, U2 remainder, security | The fix of AU-02 let a grant for health.write alone read health rows through get_event and search | Blocking | health.write never gives a right to read. The write itself sees the row on a fixed list of write routes only, the route is signed, each function checks it, and the answer holds no stored value. Self-check passed. | Data Design 05, 08, 09, 17. API 04, 05B, 06. Operator Contracts 03. |

## 09 / Logged for the next version

Items N1 to N15 of review round 1 are not blocking and are not changed in this round, with one exception: N9 is settled, because the table it concerns was rewritten for R1-07. Round 2 added N16 to N18. N16 and N17 are settled by rows R2-03 and R2-04. Each item keeps the reviewer's number. N22 to N41 are the open items of the review of the additions, with its number L in the text. L14, L18, L19 and L21 are settled with AU-02 and the text of Data Design 09 and 12.

| ID | Item | Effect if left | Planned handling |
| --- | --- | --- | --- |
| N1 | Reads run in a read-only transaction, while credential resolution updates the last-use time | Reads fail, or idle expiry is not tracked | Step F-03. The export path is not affected: a service credential writes nothing on resolution. |
| N2 | No access-class predicate admits the Apple Health batch scope or the widget count scope | Uploads are refused. Fails closed. The widget part is specified by A-02 in section 08. | Step OP-06 for the batch scope, UX-05 for the widget |
| N3 | The export transfer estimate uses compressed size, and database egress is uncompressed | Transfer against the 5 GB allowance is understated | Measured in step CP-13 |
| N4 | The change sequence is per tenant | A family-space change by another tenant may not refresh a viewer until reload | Step OP-07 |
| N5 | Meeting claims have no unique claim identity across principals | Two operators can create duplicate review items for one note revision | Step KD, meeting claims |
| N6 | TA JOB-06 allows one more SQL call after a write, while ARC-11 promises one round trip | Cost and latency estimate may be off | Step F-02, with a measured figure |
| N7 | Parent of health.observations | Home and migrated readings without a report or an encounter may not be storable | Step OP-02 and Mapping RC2 |
| N8 | Widget request flow: approving a handle that someone else created | A user can be led to share counts | Before live data, step UX-05: a visible matching code and single-use redemption |
| N9 | FX-NORTHWIND has ten queries, and the design said eight | Settled in this round | Data Design 10 and 17, Plan W-06, Approach 08 |
| N10 | Home count keys in the API example differed from fixture FX-HOME-0412 | Settled by A-05 in section 08, because step F-02 generates the schemas from this file | API 05 |
| N11 | Two Granola statements in the matrix are not on the cited page | A limit in the matrix is unsupported | Matrix recheck with step CP-08 |
| N12 | ChatGPT task figures were not verified again | A missing expected write must be treated as a gap | Steps CP-03 and CP-04 |
| N13 | Masking of account, card and member references in runtime writes (BRD PUB-04) | An operator write could store a full number in free text | Before live data, steps W-02 and XO-02 |
| N14 | Monitors and active live requirements have no named entity | Settled by A-01 in section 08: rows of ops.rules, with results in report.monitor_result | Data Design 02 |
| N15 | The family write contract does not state the inherited opt-in rule for sensitive condition categories | Sensitive items could reach the family view | Requirements track, then step OP-07 |
| N18 | Review round 2. Some table definitions (knowledge.typed_edge, ops.receipt, source.evidence) do not list the health marker that Data Design 05 requires | Confusion at build time. The deployment check fails until the column exists. | Step F-03 and W-06, when the tables are created |
| N19 | Review round 3. family.shared_space has a state but is not in the restricting list of Data Design 14 | After a restore a closed or suspended family space could be open again | Step DD-06, before live data |
| N20 | Review round 3. Setting the application role to no login does not end sessions that are already open | A connection that is still open could write between the freeze and the capture | Step DD-06: end those sessions after recovery step 1 and before step 2 |
| N21 | Review round 3. The design does not say what the restore kit does with an added exclusion or family record whose parent is missing in the restored copy, or with a journal entry for a suppression whose row was destroyed | The kit could stop, or skip a restriction without a report | Step DD-06, with a case in drill D1 |
| N22 | L2. get_context returns no stored position per folder class, no rule sets the first position, and the comparison with range_marker is not written | A new account never gets verified coverage, or a missed comparison advances over a hole | Steps XO-02 and XO-03, with the coverage functions |
| N23 | L4. How an update of zero rows is classified, and what current holds for claim review and Wiki sections | A wrong outcome code on some routes | Step F-02 for the schema, the write step of each route for the rule |
| N24 | L5. report.period_summary is unique without the health marker | One row could mix health and other content | The step that creates the table: the marker joins the unique key |
| N25 | L6. After a restore the source number counter is at its restore point | A number that is already used in an archive name could be issued again | Step DD-06, before live data |
| N26 | L7. The family text of API 05A reads as if every member may write | Confusion at build time. Data Design 05 decides: writing needs the editor role. | Step OP-07 |
| N27 | L9. An unknown method or unit in the series key | Two methods could share one series | Step OP-02: unknown is a key value of its own and never joins a known one |
| N28 | L11. Data Design 14 expects a row for every active monitor in every edition, while the capacity monitors run on Mondays | not_checked on six days a week | Step PA-03: the rule carries its days, and only a monitor that is due gets the row |
| N29 | L13. A limit that was never entered looks like a product without a limit | A real limit stays silent instead of showing unknown | Before live data: the transfer and the settings screen create the limit with a missing value |
| N30 | L15. A failed change can be closed, withdrawn or tried again according to Data Design 09, and no route does it | It can stay in Needs attention | Step PA-02: decisions on a failed change join POST /proposals/{id}/decisions |
| N31 | L16. Any mail that calls itself urgent could put a line first | Noise, or misuse by a sender | Step XO-02: the sources that may mark, and words shown as plain text without links |
| N32 | L17. confirmed closes a vehicle notice also when the confirmation says that the vehicle is affected and not repaired | A safety concern could leave first place too early | Step PA-02, before live data: the confirmation states affected or not affected, and repaired or not |
| N33 | L20. A linked instrument needs its own source to count as verified, and a measured item that the author left out needs a not_checked entry | A value could stay unverified, or one item missing without a mark | Step PA-03 |
| N34 | L22. A mail notification that names no message is held without a reference, so no exception opens and the next good message makes the source verified again | A count can read complete although one notified message was never read | Step XO-02: the exception is opened on the identity of the trigger |
| N35 | L23. The key of event coverage has no attempt, so the completed retry of a failed message conflicts. Closing the exception by hand does not lower open_failures. | A mail source can stay partial after one failure | Step XO-01: attempt number in the key. open_failures is written as the number of open exceptions. |
| N36 | L24. No operator role is given a calendar to read and report | A connection with a calendar row stays unverified, and its mail with it | Settle before step XO-01 (also L29): the calendar row stays and stays unverified until a role reads the calendar, so the agenda is never shown as complete. The mail count is then judged by the mail folder classes alone. |
| N37 | L25. The latest outcome per drive binding is stored nowhere, and a new binding does not reset the shared row | A failed or unread folder can stay hidden until the next sweep | Step KD-03: outcome and time per binding in source.scan_checkpoint, and an empty outcome when a binding is added |
| N38 | L26. The urgent detail does not return that a newer report no longer carries the mark, and submit_health_revision has no page coverage | The absent mark is not shown, and cannot be reported by that tool | Step OP-02, with the UX rule on closing |
| N39 | L27. The line for an unplaced urgent item has no health marker, also when it comes from a health folder | A caller without a health scope can see that something urgent waits, without content | Step PA-02: the line takes the marker of the folder when the folder has one |
| N40 | L28. claim_intake is not a write route, so a client with health.write alone finds no intake item from a health folder. The folder list of get_context may have the same gap. | Health files in an Inbox wait and are not processed by such a client. Nothing is lost. | Step XO-01: the claim joins the write routes and returns the file reference only |
| N41 | L30. Data Design 05 asks for read and write to correct a record, and submit_health_revision appends a correction with write alone | Two developers could decide the same call differently | Step OP-02: appending a new version needs write alone, changing a record on screen or deciding on it needs both |
