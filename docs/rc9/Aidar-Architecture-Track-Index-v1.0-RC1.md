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
| Knowledge model | Two clocks described in 14D | Physical tables, an exclusion constraint, one resolver, revocation through evidence availability (Data Design 10) | Makes the Northwind answers computable and testable |
| Names | Some records had two names | One entity ID equals one table name, aligned with the shared register | Shared IDs across the three design tracks |
| Owner and public users | One status | Separate status for the Owner pilot and for public users in every capability row | Launch directive |
| Development sequence | Increments 0 to 5 | A working slice first, with no cloud resource (row W) | Launch directive |

## 04 / Shared register

Entity names follow AIDAR-IDS-1.0-RC9. Data Design section 02 confirms the provisional names, adds seven new names and settles the three naming notes. The requirements track owns the register and applies those decisions there.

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
| MRT-O1, MRT-O4 | Requirements | Approach 12 |
| Mapping RC2: targets for run history and for filed-evidence index rows | Requirements | Data Design 02, naming notes 2 and 3 |
| Fixtures reserved and not yet published | Requirements | Approach 08 |
| Home and navigation design as input to step W-05 | iPhone UX | Plan 05 |

## 07 / Privacy check of these files

No account name, login, account or project identifier, credential, real personal data or PAA and OPH text appears in this folder's files from this track. Connection checks are reported without identifiers. Private details are kept in project memory only.

## 08 / Changes after the first complete push

The independent review started from commit 669bc3f. Later rounds review only what this table lists.

| ID | Source | Finding | Class | Fix | Files |
| --- | --- | --- | --- | --- | --- |
| R1-01 | Step CP-02 on the Neon test project, 30 December 2026, finding E-1 of the test environment evidence. Confirmed by this track the same day with a read-only listing of the test project's database and roles, and against the Neon page "Manage database access", last updated 22 December 2026. | Neon names the role it creates with a project after the database. A database named aidar receives aidar_owner, an administrator that bypasses row security. The Data Design gave the same name to the schema owner, which must not bypass it. A bootstrap that skipped an existing role would have left every table owned by the bypassing role. | Security hole, blocking | Schema owner renamed aidar_ddl. No design role name may end in _owner. The bootstrap fails closed on any existing role whose attributes or memberships differ. An ownership assertion runs after the bootstrap, after every migration and at every release. | Data Design 04, 16, 17. Approach 06 step 4 and 11. Plan F-03 and CP-02. |
| R1-02 | Step CP-02, same run | Versions on the Neon test project: PostgreSQL 18.7, btree_gist 1.8, pgcrypto 1.4, pg_trgm 1.6, pgvector 0.8.7 | Information | Recorded. Container pinned to PostgreSQL 18. Open point DD-O3 settled on the built-in uuidv7(). | Data Design 18. Approach ENV-02. Plan F-01. |
| R1-03 | Self-check of this track | The plan cited steps IV-02 to IV-08 without defining them. The working slice was listed as starting at F-01 although its first step depends on F-03. | Not blocking | Steps defined in plan section 08. Start corrected. | Plan 02 and 08. |

