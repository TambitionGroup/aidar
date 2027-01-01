# Aidar | Migration, Recovery and Test Approach

AIDAR-MRT-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7, AIDAR-DD-1.0-RC1, AIDAR-IDS-1.0-RC9 and AIDAR-MIG-1.0-RC3. Proposed approach, not evidence. No migration, export, restore or test has been run. Every status in this file is NOT_RUN.

## 01 / Purpose and reading guide

The One-Time Migration Plan RC3 stays the governing procedure for the switch from PAA and OPH: inventory, mapping rules, rehearsal, cutover, mail handover, reconciliation, rollback and retirement. Its control IDs (LOAD, HAND, BACK, EXIT, PAA, MED, FAM) are unchanged. This file adds what RC7 changed underneath it: the Cloudflare and Neon Free limits, the physical model of the Data Design, the recovery design, and the way every claim is tested and recorded.

| Section | Content |
| --- | --- |
| 02 | Fixed boundaries |
| 03 | Environments and where each class of data may exist |
| 04 | Transfer utility, load passes, reconciliation and gates |
| 05 | Recovery design: what is kept, where, how often |
| 06 | Restore procedure, including revocations made after the backup |
| 07 | Test layers, evidence classes and status rules |
| 08 | Test suites by increment, with fixtures and steps |
| 09 | CI design and the full-run rule |
| 10 | Review rounds and independent verification |
| 11 | Production gate |
| 12 | Open points |

## 02 / Fixed boundaries

| Boundary | Rule | Source |
| --- | --- | --- |
| PAA and OPH | Stay in live use and unchanged until the Owner authorizes the switch. No rule, workbook, prompt, file or schedule of either system is touched by development, test or rehearsal. | Project instructions 3 |
| Owner authorization | Spending, production deployment, DNS, merging to main, production access, production schedules, real clinical use, live data migration and retirement each need the Owner's explicit authorization. A passed rehearsal authorizes nothing. | Project instructions 5 |
| Public repository | Synthetic data only. No real personal, family, medical or financial value, no account, folder or project identifier, no credential, no private mapping, no PAA or OPH text. | Project instructions 8 |
| Government identifiers | Never stored or displayed. The transfer utility screens for them and rejects the field (XFER-06). | Project instructions 8 |
| Cost | No paid tier, tool or add-on. Every step below stays inside the Free limits recorded in the Capability and Cost Matrix. | Project instructions 7 |
| Legacy effective rule | PAA V3.4-R10-C01 is effective. R10-C02 is design reference only and is never used to decide a migrated value. | Project instructions 3 |

## 03 / Environments and data classes

| ID | Environment | Database | Worker | Data allowed | Needs |
| --- | --- | --- | --- | --- | --- |
| E1 | Local | PostgreSQL container | Local Workers runtime | Synthetic fixtures | Nothing |
| E2 | CI | PostgreSQL service container on a GitHub-hosted runner | Local Workers runtime | Synthetic fixtures | Nothing. Public repository runners are free (matrix section 12). |
| E3 | Test and rehearsal | Separate Neon test project | Test Worker on the platform default hostname | Synthetic fixtures only, permanently | OD-A1 and OD-A6 |
| E4 | Production | Neon production project | Production Worker and hostname | Real data, after authorization | Owner authorization for each of: project creation, deployment, DNS, live load |
| E5 | Trusted machine | Local encrypted PostgreSQL for staging and restore drills | None | Real data during an authorized rehearsal, cutover or drill | Owner's own machine and custody |

- ENV-01 | Real data exists in one cloud project only, the production project. The test project never receives real data, so the AI connections that can reach it (OD-A10) never reach real data.
- ENV-02 | E1 and E2 use the same PostgreSQL major version as the Neon projects and an image that carries the four extensions of Data Design section 16. The versions are recorded in step F-01 and compared with Neon in step CP-02. Step CP-02 reported PostgreSQL 18.7 on the Neon test project on 30 December 2026, with btree_gist 1.8, pgcrypto 1.4, pg_trgm 1.6 and pgvector 0.8.7, so the container is pinned to PostgreSQL 18.
- ENV-03 | The application reaches the database through one data-access port with two adapters. The production adapter is the Neon serverless driver's HTTP transaction. The test adapter is a standard PostgreSQL wire driver against the container. Both run the same SQL and the same one-transaction contract. One conformance suite must pass on both (TEST-07). Parity on real Neon is UNPROVEN until step CP-02.
- ENV-04 | No environment shares a credential, signing key, OAuth client or provider account with another. E3 uses provider test accounts created for Aidar testing, never the Owner's live mailboxes or drives.

## 04 / Migration approach

### 04.1 What is moved and what is rebuilt

| Class | Treatment | Reason |
| --- | --- | --- |
| Authorized facts and their history | Moved once, with original identifiers, timestamps, versions and corrections | Migration Plan 01 and LOAD-04 |
| Evidence references | Moved as references. Originals stay in the user's drive. No body, OCR text or transcript is copied (TA DB-04). | Data Design 03 |
| Unresolved and blocked cases | Moved as they are, with their state. Never closed or completed by the load. | Migration Plan 09B |
| Graph edges, search documents, vectors, Wiki pointers, summaries | Not moved. Rebuilt in the inactive destination from the loaded facts (LOAD-07, Data Design 16). | Derived data has no legacy source |
| Credentials, grants, schedules, prompts of the old systems | Not moved. New Aidar identities are issued (TA ARC-08). | Old authority must not survive |
| Rows outside an approved scope | Not read. Recorded as a documented gap, never counted as migrated. | Migration Plan 09B |

### 04.2 Transfer utility

- XFER-01 | The utility is a command-line program under ops/migration, written in the project's TypeScript toolchain. It runs on the trusted machine (E5) for real data and in CI (E2) for synthetic rehearsals. It never runs in a Worker and never in a hosted runner with real data.
- XFER-02 | Inputs are frozen read-only copies of the source datasets taken under the Owner's authority, each with its source identity, revision marker and capture time. The utility holds no credential that can change a source. For sheets it keeps the displayed value and the underlying raw value where they can differ (LOAD-03). Formulas are logic to verify, never instructions to run.
- XFER-03 | Staging is a local PostgreSQL database on the trusted machine, on an encrypted volume. Extraction, validation, normalization and the per-row disposition ledger live there. Nothing is staged in Neon, so staging consumes none of the 1 GB project storage.
- XFER-04 | The private inventory, the field allowlist, the row-level crosswalk and the per-row ledger are private files of the execution pack (Migration Plan 12). The repository holds only the code, the public Mapping CSV with its dispositions, and synthetic fixtures shaped like the source datasets.
- XFER-05 | The utility connects to the destination as role aidar_loader over TLS. The role is created with SQL, has no BYPASSRLS, owns nothing, and may execute only the load functions of schema mig. Each page transaction starts with access.begin_request for a migration credential bound to one tenant and one import batch, so row security binds the loader exactly as it binds the application. The role, the credential and the load functions are dropped after cutover (TA ARC-08).
- XFER-06 | Screening before load. A field not on the allowlist is dropped and counted. A value that matches a government-identifier pattern, a credential pattern or a full payment-card or account-number pattern is rejected, counted and never written to the destination, the logs or the ledger in clear.
- XFER-07 | Identity. Every loaded row is keyed by tenant, legacy_system, legacy_instance, dataset, immutable row key and version (LOAD-04). The load function derives a deterministic request key from that identity and records it in ops.receipt. An identical replay returns the stored receipt. The same key with different content opens a conflict for review and writes nothing.
- XFER-08 | History. Load functions accept the original recording time and version order, because ordinary commands stamp the current time. They are the only functions that can write a past recording time. They set origin to migration on the run and on each row's run reference.
- XFER-09 | Silence. A row with origin migration creates no outbox entry, notification, brief content, proposal, intake task, operator wake or calendar effect (LOAD-06). The check is a count of zero in each of those tables for the batch, part of every reconciliation.
- XFER-10 | Pages. A page of rows is one transaction: rows, receipts, the page checkpoint and its digest commit together. A failed page leaves nothing behind and resumes at the last committed boundary (LOAD-05). Page size starts at 500 rows and is tuned in step MG-03.

### 04.3 Load passes

| Pass | Content | Migration Plan control | Exit check |
| --- | --- | --- | --- |
| P0 | Reserve the import batch. Record source identities, headers, revisions and range boundaries in the private inventory. | LOAD-02 | Inventory complete, every dataset has a Mapping disposition |
| P1 | Extract to staging in bounded pages. Validate types, dates with precision, enumerations, units and keys. Screen fields (XFER-06). | LOAD-03 | Every source row has exactly one disposition |
| P2 | Load canonical entities: tenant, subjects, family space, organizations, sources and evidence references | LOAD-05 | Counts equal staging by dataset |
| P3 | Load dependent rows with their version chains, in the dependency order of Data Design 16: life and source, then health and family, then report history | LOAD-05, PAA and MED rules | Version counts and current-version counts equal staging |
| P4 | Resolve deferred links in a second pass. An unresolved link becomes a restricted exception, never a guessed target. | LOAD-05 | Zero dangling references outside the exception list |
| P5 | Rebuild projections, search documents and graph edges into a new generation inside the inactive destination | LOAD-07 | Generation validated against counts and denied fixtures |
| P6 | Reconcile (04.4) | Migration Plan 09 | Signed comparison, every variance explained |
| P7 | Run the whole load again with identical inputs | LOAD-07 | Zero new business objects, versions, effects and notifications |

Knowledge time of rebuilt edges. A derived edge takes the recording time of the record version it derives from. A migrated record carries the legacy recording time when its Mapping row marks that time as reliable, otherwise the batch load time. This is assumption MRT-O1 in section 12.

### 04.4 Reconciliation

| Check | Compared | Tolerance |
| --- | --- | --- |
| Row disposition | Source rows per dataset = loaded + merged + excluded by rule + exception + blocked scope | Exact |
| Business objects | Events, obligations, proposals, examinations, report revisions, results, medications, family members: staging count against destination count | Exact |
| Versions | Version rows and current versions per dataset. Supersession chains have one head and no cycle. | Exact |
| Content digest | Ordered hash over the canonical field set of each dataset, staging against a destination export view | Exact |
| References | Every foreign key resolves, or the row is on the exception list with a reason | Exact |
| Critical results | Open items and due dates, Home counts for the migration date, latest value and abnormal flag per laboratory test, active medications, pending follow-ups | Exact, reviewed row by row where they differ |
| Silence | Outbox, notification, brief, proposal and effect tables hold zero rows for the batch | Exact |
| Exclusions | Zero rows, nodes, search documents or suggestions for an excluded tree, subject or scope | Exact |
| Screening | Zero values that match a government-identifier or credential pattern in any text column | Exact |
| Isolation | The second synthetic tenant in R1, and a probe tenant in R2, see no row, count or name of the migrated tenant | Exact |
| Replay | Pass P7 delta | Zero |

### 04.5 Rehearsals and gates

| Gate | Stage | Environment | Data | Authorization | Exit evidence |
| --- | --- | --- | --- | --- | --- |
| G0 | R1 rehearsal | E2, then E3 | Synthetic legacy fixtures for two tenants | None | Passes P0 to P7, interruption and replay cases, throughput and storage measured (MG-03) |
| G1 | R2 rehearsal | E5 staging, E4 inactive destination | Protected inactive baseline | Owner, in the Owner's own words | Reconciliation signed, restore drill D3 passed, rollback rehearsed |
| G2 | Cutover C1 to C5 | E4 | Live | Owner go or no-go | Migration Plan 07 and 08 exit evidence |
| G3 | Retirement | E4 | Live | Owner | Migration Plan 11 retirement record |

- XFER-11 | R2 loads into the production project while the tenant is inactive: no session can be issued for it, no schedule runs for it and no operator is enabled. Activation is the single transaction of step C4, which also advances the writer epoch.
- XFER-12 | Before G1 the following are in place: OD-A10 settled so that no AI connection reaches the production project, the recovery export of section 05 running and verified, the single manual snapshot taken (REC-06), and the Free limits of the production project measured against the R1 figures.
- XFER-13 | Budget. The load is a single continuous session on the trusted machine. At 0.25 CU an eight-hour window costs 2 CU-hours of the production project's 100. Rows travel into Neon, so the 5 GB transfer allowance, which counts data leaving Neon, is spent only by reconciliation reads. Both figures are estimates until MG-03.

## 05 / Recovery design

### 05.1 Protection layers

| Layer | Covers | Recovery point | Limit on Free | Source |
| --- | --- | --- | --- | --- |
| Neon instant restore | A wrong change noticed within six hours, project intact | Any instant in the window | Six hours and 1 GB of changes | TA REC-01 |
| Single manual snapshot | A failed schema migration or cutover step | The instant before the change | One snapshot, replaced each time | TA REC-06 |
| Daily incremental encrypted export | Project loss, or an error older than six hours | Last verified export, 24 hours at worst | Counts against 2.5 GB of monthly transfer | TA REC-04, OPS-06 |
| Weekly full encrypted export | A broken incremental chain | Last full export | Same allowance | TA REC-04 |
| Restriction capture: the revocation journal, which a trigger writes for every loss of authority, and the current rows of every table that can restrict access or processing | Revocations, reduced permissions, exclusions, forget requests and health markers made after the copy being restored | The freeze instant when the faulty database can still be read, which is always so on paths A and B. Otherwise the last export. | Small, append-only | Data Design 14, RSTO-11 |
| Originals in the user's drives | Documents and reports | Provider's own retention | Not an Aidar copy | TA 10 |

The 15-minute loss target of the BRD cannot be met on Free. The achievable bound is 24 hours, and accepting it is Owner decision OD-A8.

### 05.2 Export

- RSTO-01 | Runner and destination are Owner decision OD-A3. The recommendation is a scheduled workflow in a private repository that writes to a private folder in the Owner's drive. A public repository, its artifacts and its logs are never a destination, even for ciphertext (REC-05).
- RSTO-02 | Read path. The runner connects over TLS as aidar_export, a read-only role without BYPASSRLS. It opens one REPEATABLE READ, READ ONLY transaction and calls access.begin_request with the export credential, which the database accepts from this role only. The resulting export context has no tenant. The policy export_read admits it to every exported table for all tenants, and every tenant policy denies it. Without that context the role reads no row (Data Design 04 and 05). One transaction gives one consistent instant across all tables and all tenants.
- RSTO-03 | Change capture. Every exported row carries a change stamp that a trigger sets on every insert and every update, and every delete leaves a tombstone (Data Design 14). A full run copies every row. An incremental run copies the rows stamped at or above the snapshot lower bound of the last complete set of its chain, so an update in place, a delete and a transaction that committed after the previous snapshot are all captured. The chain state is kept with the sets, not in the database. It advances only when RSTO-08 passes and the upload is confirmed. A missing or inconsistent chain state, and any restore, make the next run a full set that starts a new chain.
- RSTO-04 | An export set is: one compressed chunk per exported table, which includes the tombstones and the whole revocation journal, and a manifest with the schema migration version, the snapshot instant and lower bound, the chain and set number, the exported row count and the census count per table, and a SHA-256 digest per chunk. The set carries no schema, because the schema is rebuilt from the repository migrations at the manifest's version.
- RSTO-05 | Excluded from every export: credential verifiers, the request-signing key, OAuth client secrets and pending authorization state. A restore therefore re-issues every credential. This is deliberate: an export that leaks cannot be used to sign in.
- RSTO-06 | The runner encrypts each set to a public key before upload. The private half stays offline with the Owner and is never on the runner. Verification decrypts a test copy in an isolated restore on the trusted machine, never in production (REC-04).
- RSTO-07 | Schedule. One export a day, placed directly after an existing scheduled wake so that it shares the compute wake (TA ARC-10). One full export a week. Retention: 35 daily sets and 8 weekly sets, then the oldest are deleted.
- RSTO-08 | Count check against the source. Before the export transaction ends, the runner calls ops.export_census in the same snapshot. The census counts every exported table as another role under another policy. For each table the copied row count must equal the census count: all rows in a full set, changed rows in an incremental set. The revocation journal is copied whole in every set and is therefore compared with the count of all rows in both. Any difference fails the run, the set is not marked complete and the failure is reported. An empty or short set can therefore not pass as a valid one.
- RSTO-09 | Export register. Every table of every Aidar schema is classified as exported, rebuilt or excluded (Data Design 14). A release fails when a table has no classification, or when an exported table lacks its change stamp, its tombstone trigger or its two read policies. A table cannot fall outside the export by omission.
- RSTO-10 | Restore role. A path C load is done by aidar_restore through the restore kit, schema rst, which exists only during an authorized restore (Data Design 04 and 16). The kit loads the folded sets, applies the restriction capture, revokes credentials and compares loaded counts with the manifests. Paths A and B use the same kit for the capture and the credentials. The kit and the role are dropped before the application role may log in again.
- RSTO-11 | Restrictions at restore. After the freeze and before anything is restored, the restriction capture is read from the faulty database whenever it can still be read: the journal, the current rows of every table that can restrict access or processing, and the health markers, with the count check of RSTO-08. After any restore the narrower value wins, value by value, a captured restriction that the restored copy lacks is added, and nothing is widened. Every credential is revoked, whenever it was issued (Data Design 14, section 06, steps 2, 7 and 8).

### 05.3 Budget

| Resource | Monthly estimate | Allowance | Basis |
| --- | --- | --- | --- |
| Transfer out of Neon | 4 or 5 full sets of about 0.1 GB compressed, plus small daily increments: about 0.6 GB | 2.5 GB reserved for exports of the 5 GB allowance (OPS-06) | First-year size of about 435 MB with indexes (Data Design 15). Indexes are not exported. |
| Neon compute | About ten minutes a day when the wake is shared: about 1.3 CU-hours | Inside the 45 to 72 CU-hour pilot estimate (EDGE-06) | 0.25 CU |
| Runner time | A few minutes a day | Depends on OD-A3 | Matrix section 12 |
| Destination storage | 35 increments and 8 full sets: under 2 GB | Depends on OD-A3 | Retention of RSTO-07 |

All four rows are estimates. Step CP-13 measures them on the test project, and the usage ledger of step DD-07 tracks them afterwards.

## 06 / Restore procedure

A restore is a production action. The Owner authorizes it and holds the private key. Steps 1 to 3 freeze, capture and choose. Steps 4 to 11 rebuild. Steps 12 to 14 verify and reopen.

| Step | Action | Purpose |
| --- | --- | --- |
| 1 | Freeze. Set the application role to no login, stop the scheduled trigger, pause every operator task. Record the time. | Nothing writes while the state is uncertain |
| 2 | Capture restrictions from the faulty database, before anything is restored. As aidar_export, read onto the trusted machine, in one snapshot: the whole revocation journal, the current rows of every table listed under Restricting state in Data Design 14, and the key and health marker of every marked row. Check the counts against the census. This is always possible on paths A and B, and on path C whenever the old project still answers. | The newest restrictions exist only in the database that is about to be replaced, and the daily export can be a day behind. The journal alone says that something was restricted, the rows say how. |
| 3 | Choose the path. A: instant restore, when the fault is inside six hours and the project is intact. B: the manual snapshot, after a failed migration or cutover step. C: the export chain, for project loss or an older fault. | Smallest loss that fits |
| 4 | Paths A and B: restore to a branch, inspect it, then promote it. Delete the inspection branch afterwards, because branch compute draws on the same allowance (REC-06). Apply the restore kit. Continue at step 7. | Inspect before trusting |
| 5 | Path C: create a new project in the designated account. Run the fail-closed bootstrap and the migrations up to the manifest's version, then apply the restore kit. A new project again carries a platform owner named after its database, so the ownership assertion of Data Design 04 must pass before any data is loaded. The application role stays without login. | Empty, correct schema, owned by the right roles |
| 6 | Path C: on the trusted machine, decrypt the last full set and every later increment of the same chain. Verify each digest, the equality of exported and census counts in each manifest, and the continuity of the chain: the lower bound of each increment is the snapshot lower bound of the set before it. Fold the sets offline: the newest row image per key wins, and a tombstone removes its row. Load the folded image as aidar_restore, in dependency order, in one insert pass, and compare the loaded counts with the folded counts. Outbox rows load as held. | Data back in its latest exported state, nothing dispatched, no earlier state returned by an old row image |
| 7 | Apply the capture by the rules of Data Design 14. Compare state with state and let the narrower value win: states, validity periods, roles, record types, scopes, source and meeting bindings, evidence availability and health markers. Insert every suppression, forget request, folder exclusion and withdrawn family record that the restored copy lacks, and run the forget procedure again for each inserted request. Withdraw what the capture no longer holds. Use the journal as the cross-check. Then compare everything once more: a value still wider than the capture stops the restore. Path C without a capture uses the rows and the journal of the newest set, which the load of step 6 already contains. | A restore must never return withdrawn access or withdrawn content, nor a wider permission than the user last left (Data Design 10 and 14) |
| 8 | Revoke every credential, on every path and whenever it was issued: every session, client grant and token, device binding and widget grant. Generate a new request-signing key, rotate the service credentials and raise the grant epoch of every tenant above the highest value in the restored copy and in the capture. Users sign in again, AI clients are authorized again, the Shortcut is paired again and widgets are granted again. | No authority issued before the restore survives it, including one that was issued before the restore point and revoked after it |
| 9 | Path C when step 2 was not possible, and any table whose capture failed its count check. The newest export is then the only source, and restrictions made between that export and the loss are unknown. For that window, at most the export interval of RSTO-07: every delegated grant, every membership of another person and every family visibility row is restored as suspended and grants nothing until its grantor creates it again. Every drive, folder and meeting binding is restored as suspended and nothing is read through it until its user has confirmed the folder list and the exclusions. Each user is told the recovery point and asked to repeat any disconnection, withdrawal, exclusion, health classification or forget request made after it. | The remaining window is stated and closed for other people's access and for new processing. What can return is content already stored in the user's own workspace that the user withdrew inside the window. |
| 10 | Re-verify source bindings against the providers. A binding whose grant is revoked, expired or unreachable is marked unverified, and its evidence stops supporting any fact until it is verified. | Authority is checked at the present, not at backup time |
| 11 | Rebuild projections, search documents, vectors and Wiki pointers into a new generation. Validate counts and the denied fixtures, then switch. | Derived data is never restored, always rebuilt |
| 12 | Reconcile the gap. List provider effects issued after the restore point from provider readback and from operator receipts, and record them before any effect is enabled (REC-02). Mail, meeting and health intake are replayed by the operators and the Shortcut: deterministic request keys and content digests make the replay idempotent. | A database restore never rolls back a calendar or a mailbox |
| 13 | Verify before reopening: two-tenant denial probes, Home counts against their drill-down, a sample of receipts, revoked evidence invisible on every surface, a sample of history queries, a credential issued before the restore refused, and the release check of Data Design 04, which fails while the restore kit or its role exists. Drop the kit and the role first. | Same checks as a release |
| 14 | Reopen in order: application role, sessions (users sign in again), scheduled trigger, then operators one at a time. The first export afterwards is a full set and starts a new chain. Record the recovery point reached, the loss window and the elapsed time. | Controlled return, measured result |

Remaining exposure, stated plainly. On paths A and B, and on path C with a readable project, no restriction is lost: revocations, reduced permissions, exclusions, suppressions, forget requests and health markers all come from the capture of step 2. The price is that a permission granted or widened after the restore point has to be given again. On path C with an unreadable project, a credential cannot return, because no export holds one, and neither access by another person nor reading from a drive or a meeting source can return without a new act of the user (step 9). What can return is the user's own stored content that the user withdrew, suppressed, excluded, classified as health or asked to forget during the last export interval. A shorter window needs the restricting tables, not only the journal, to leave the database more often than once a day, as an increment limited to them. That changes usage and is put to the Owner under OD-A8.

### Drills

| Drill | Environment | Data | Evidence class | When |
| --- | --- | --- | --- | --- |
| D1 | E2 | Synthetic | Simulation | Every full CI run: a full and an incremental export with counts equal to the census, an update in place, a delete and a late commit all captured, restore into a fresh container through the restore kit, row digests equal to the source, a revocation made after the restore point applied from the capture and the revoked item invisible, a credential issued before the restore refused, kit and role gone. Three further cases change the source after the restore point: (a) a forget request and a folder exclusion are added, and afterwards both rows exist and the content they cover appears on no surface; (b) the record types of a delegated grant and the scopes of a connector are reduced and one validity end is moved earlier, and afterwards the delegate reads only what was left; (c) a health marker is set on a life row, and afterwards a principal without the health scope does not see it. In all three a grant widened after the restore point stays narrow |
| D2 | E3 | Synthetic | Real provider | Step CP-13, then after each change to the export or restore code. Includes cases (a) to (c) of D1 on path A. |
| D3 | E5 | Real export, decrypted by the Owner | Real data, offline | Before G1 and before G2, then every three months |

D3 restores into the local database of the trusted machine, so a drill creates no second cloud copy of real data and uses no Neon compute.

## 07 / Test approach

### 07.1 Layers

| Layer | Scope | Runs in | Evidence class |
| --- | --- | --- | --- |
| L0 Static | Types, lint, generated contract in step with its source, migration checksums, secret scan, forbidden-content scan for real identifiers | E1, E2 | Simulation |
| L1 Unit | Pure rules: dates and zones, status transitions, the Home distinct union, medical calculation tables, request-key derivation | E1, E2 | Simulation |
| L2 Database | SQL against the container: denial matrix, forged context, write contract under concurrency, two-clock constraints and resolver, version chains, fenced leases | E1, E2 | Simulation |
| L3 Handler and contract | Worker handlers in the local Workers runtime with the container. REST and MCP responses validated against the generated schemas. Simulated identity providers, mail, calendars, drives, meeting notes and operators. | E1, E2 | Simulation |
| L4 Interface | Browser automation at 390 by 844 and at iPad sizes, light and dark, larger type, keyboard and screen-reader semantics | E1, E2 | Simulation |
| L5 Capability proof | One real provider, client or device per CP step | E3 and the Owner's devices | Real provider, unattended or physical device |
| L6 Migration rehearsal | R1 and R2 of section 04 | E2 and E3, then E5 and E4 | Simulation, then real data |
| L7 Recovery drill | D1 to D3 of section 06 | E2, E3, E5 | As listed |
| L8 Day in the life | The seven scenes of FX-DAY-0212 run end to end by the independent tester | E2, later E3 | Simulation, later real provider |

### 07.2 Evidence classes and status

| Class | Meaning | Can it close a case that asks for more? |
| --- | --- | --- |
| Simulation | Local or CI run with simulated providers and synthetic data | No |
| Real provider, interactive | A real account or client, a person present | Not for an unattended requirement |
| Real provider, unattended | A real scheduled or triggered run with no person present, at the real time | Yes for that capability only |
| Physical device | A real iPhone or iPad, locked or unlocked as the case states | Yes for that device case only |

- TEST-01 | Status is one of NOT_RUN, BLOCKED, FAILED, PASSED. A case is PASSED only in the class it was run in. BLOCKED names what blocks it: an Owner decision, a capability status of the matrix, or a missing fixture.
- TEST-02 | Every reported status carries the commit, the run reference, the time of the check in UTC and the checker's role. A status is read from the live run before it is reported, never from memory.
- TEST-03 | A result from the builder is a self-check. Only a result from the independent tester moves an acceptance case (section 10).
- TEST-04 | Run records hold fixture identifiers and counts, never payloads from a real account. Records of runs with real providers or real data are kept privately, as the shared register states.

### 07.3 Determinism

- TEST-05 | Time. Every database function reads time through ops.clock_now(). In production its body is clock_timestamp() and nothing else, and a release check compares the body with its recorded digest. The test bootstrap, which is not part of the production migration set, installs a variant that a test can pin. The Northwind fixture needs this: its two recording times are fixed instants in February 2027.
- TEST-06 | Fixtures. Tests load the published JSON fixtures through one loader. Fixture object labels map to generated keys inside the run. A test never edits a fixture: a missing case is requested from the requirements track.
- TEST-07 | Adapter conformance. One suite covers the data-access port: one transaction per request, context set and verified inside it, error mapping, timeouts, and the result shapes of every query the handlers use. It runs on the test adapter in E2 and on the Neon adapter in E3 (CP-02).
- TEST-08 | Simulators are deterministic programs in the repository. Each states which provider behaviors it imitates and which it does not. A simulator result never appears in a real-provider column.
- TEST-09 | Negative first. Every protected read has a denial test written before its success test: other tenant, other subject, missing purpose, revoked grant, stale epoch, forged context.

## 08 / Test suites by increment

All rows are NOT_RUN. Step IDs are defined in the Development Plan.

| Increment (TA 19) | Suite | Fixtures | Acceptance cases touched | Steps |
| --- | --- | --- | --- | --- |
| W Working slice | Isolation across interface, API, MCP and jobs. Home counts equal their drill-down. Protected original opens for its owner and is denied to the other user. Replay, conflict and concurrent first submission. Fenced sweep on a simulated drive. | FX-TENANTS, FX-FIRST-SLICE, FX-HOME-0412, FX-RENEWAL, FX-EXAM | AT-01 to AT-05, AT-06 to AT-10 in simulation | W-01 to W-05 |
| W Working slice | Ten history queries, overlap rejected by the constraint, the revocation variants including the chained correction, one value of a multi-valued fact replaced, stored rows equal to the replay, side-effect counts | FX-NORTHWIND | AT-83 to AT-85, AT-90 in simulation | W-06 |
| W Working slice | First integrated acceptance slice, ten steps, then the independent run | FX-FIRST-SLICE | As listed in the fixture | W-07, W-08 |
| 0 Capability proof | One proof per external dependency | Synthetic content in test accounts | AT-45 to AT-48, AT-66, AT-68, AT-69 | CP-01 to CP-13 |
| 1 Foundation | Sign-in for two unrelated users, session and client grant life cycle, MCP authorization profile, recovery drill D1 | FX-TENANTS | AT-01 to AT-05, AT-19, AT-61, AT-62 | F-01 to F-04, DD-05, DD-06 |
| 2 Core write path | Source identity, event revisions, duplicate suppression, lost receipt, stale edit, convergence of browser, direct placement and mail evidence | FX-RENEWAL, FX-DUPLICATE, FX-MAIL | AT-06 to AT-18, AT-21 to AT-28 | DD and KD steps, XO-02, XO-03 |
| 2 Core write path | Account and folder policy: several accounts of one provider, Inbox only, protected folders, moves and shortcuts, revocation and restore without resurrection | FX-SCOPE, FX-TENANTS | AT-52 to AT-56 | KD-01 to KD-04, PA-01, DD-03, DD-06 |
| 3 Product | Thirteen services, two levels, Morning Brief freeze at 06:00, Watch, Daily Log, search and recall | FX-MORNING-SEED, FX-DAY-0212, FX-SEARCH-SET | AT-31 to AT-38, AT-57 to AT-60, AT-63, AT-64, AT-76, AT-77, AT-86, AT-91 | PA, KD, UX, XO-04 to XO-06 |
| 3 Product | One piece of work continued in several entrances. Meeting eligibility, decision, revision, failure modes and reconciliation. In simulation. | FX-RENEWAL, FX-MEETING, FX-DAY-0212 | AT-51, AT-70 to AT-72, AT-88, AT-89 | PA-02, W-06, KD-07, XO-01, XO-06. Real clients in CP-03, CP-04 and CP-09. |
| 4 Health | Version chains, examination integrity, medical review sections, Apple Health overlap and revocation, family exclusions | FX-EXAM, FX-HEALTH-CALC, FX-AHL, FX-FAMILY | AT-39 to AT-44, AT-49, AT-50, AT-66, AT-68, AT-69, AT-78 | OP steps |
| 4A Enhancements | Widget grant and revocation, hybrid search, charts, capacity guardrails | FX-WIDGET, FX-SEARCH-SET | AT-31 to AT-34, AT-82 | UX-04, UX-05, KD-06, DD-07 |
| 5 Transition | R1 rehearsal, baseline parity checks, cutover dry run | FX-PAA-PARITY, FX-OPH-INTAKE | AT-20, AT-29, AT-30, BPC cases | MG steps |

All 24 fixtures of the shared register are in the JSON file since 30 December 2026. Some are published as an outline. The step that uses an outline asks the requirements track for the exact values first. Only the FX-NORTHWIND variant multi_valued_value_replaced is still asked for.

## 09 / CI design

| Workflow | Trigger | Content | Target duration |
| --- | --- | --- | --- |
| fast | Every push to a step branch | L0, plus the L1 to L3 tests selected by changed paths | Under 5 minutes |
| full | Manual, on a pull request marked ready, and after about ten changes on a branch | L0 to L4, R1 rehearsal, drill D1, fixture checker | Under 25 minutes |
| proof | Manual only, by a maintainer | One CP step against E3 with test-account secrets held in a protected environment | Per step |

- TEST-10 | The full run follows the project rule: batch about ten changes, run small related tests in between. A step is not handed to review on a fast run alone.
- TEST-11 | No workflow in the public repository holds a production credential, a real-data export or a private key. Workflows triggered from forks receive no secrets. The recovery export runs elsewhere (RSTO-01).
- TEST-12 | A failed test is fixed or reported. It is never skipped, disabled or quarantined to obtain a green run.
- TEST-13 | Each full run publishes a machine-readable summary: commit, layer totals, and the status of each case it touched with its evidence class. The requirements track reads it to update the Acceptance Register. The summary holds identifiers and counts only.

## 10 / Review and independent verification

| Stage | Who | Scope | Output |
| --- | --- | --- | --- |
| Self-check | The builder | Own step, fast and full runs | Not a review |
| Round 1 | Independent reviewer and tester | The whole step: code, migrations, contracts, tests, evidence | Findings classed blocking or deferred |
| Round 2 | Same | Fixes of round 1 and what they affect | Same |
| Round 3 | Same | Fixes of round 2 and what they affect | Remaining blockers go to the Owner |

- TEST-14 | Blocking means data loss, a wrong result, or a security hole. Everything else is logged for the next version and does not hold the step.
- TEST-15 | After round 3 the step stops. No further round and no fix is started without the Owner's decision. A step is never renamed or split to restart the count.
- TEST-16 | The independent tester works from the requirement, the contract and the fixture's expected answers, not from the builder's tests, and writes its own probes for isolation and for wrong-result cases.
- TEST-17 | The day-in-the-life run (L8) is performed by the independent tester on the integrated build and reported scene by scene against FX-DAY-0212.

## 11 / Production gate

Nothing below is implied by a passed test. Each line needs its own authorization or evidence.

| Item | Needed before real data enters the production project | Kind |
| --- | --- | --- |
| Accounts and hostname | OD-A1 settled, resources created by or for the Owner | Owner decision |
| Connector reach | OD-A10: no AI connection can reach the production project | Owner decision |
| Recovery | OD-A3 and OD-A8 settled. Export running with the count check of RSTO-08 passing on every set, a set restored and verified, drill D2 passed including the credential and revocation steps. | Owner decision and evidence |
| Roles | Only SQL-created roles in use. The fail-closed bootstrap and the ownership assertion of Data Design 04 pass on the production project: no design role and no owner of an Aidar object can bypass row security. The platform owner's password is with the Owner and in no runner. | Evidence, step F-03 on E4 |
| Limits | Compute, storage and transfer of the R1 rehearsal projected onto the production allowances, with the thresholds of EDGE-05 and OPS-02 configured | Evidence, MG-03 and DD-07 |
| Capability proofs | Each capability the pilot relies on is PASSED in the class it needs, or the dependent function is switched off | Evidence, CP steps |
| Independent verification | Working slice and each increment in scope passed within three rounds, with no open blocker | Evidence |
| Live load | G1 and G2 of section 04.5 | Owner authorization |
| Deployment, DNS, schedules | Each separately | Owner authorization |

## 12 / Open points

| Item | Question | Assumed here | Owner of the answer |
| --- | --- | --- | --- |
| MRT-O1 | Knowledge time of a fact that existed before Aidar: the legacy recording time or the load time | Legacy time when the Mapping row marks it reliable, otherwise load time | Requirements track, as a note against TKG and the Mapping |
| MRT-O2 | Form of the frozen source copies of XFER-02: file exports taken by the Owner, or a read-only source identity | File exports, because they need no new credential and cannot write | Owner, at gate G1 |
| MRT-O3 | Public-key file encryption tool for exports | Fixed in step CP-13 after a restore has been proven with it | Development |
| MRT-O4 | Where run summaries of real-provider proofs are kept | Privately, outside the repository. Only status, class, commit and time are published. | Requirements track |
| MRT-O5 | Interval of drill D3 after cutover | Every three months | Owner |
| MRT-O6 | Access suspended by step 9 of a path C restore | No new screen. The grantor creates the grant again through the normal sharing flow. A list of suspended grants on the sharing screen would be a convenience for a later version. | UX track, next version |
| MRT-O7 | Shortening the path C window for restrictions | Not adopted. An increment limited to the restricting tables of Data Design 14 and the journal, on more of the existing wakes, would shorten it from a day to the wake interval, at the price of more runner runs and transfer. The journal alone would not be enough, because it holds no values. It is listed as an option under OD-A8. | Owner |
