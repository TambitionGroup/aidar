# Aidar Test Environment Evidence: CP-01 and CP-02

Version 1.0 RC1. Started 30 December 2026. Status: IN PROGRESS.

## 01 Scope

This record holds the results of capability proofs CP-01 and CP-02, as the Development Plan and the Capability and Cost Matrix define them. The Owner approved OD-A1, OD-A6 and OD-A9, option A, on 30 December 2026, for the test environment only and at zero cost.

Not covered and not authorized: production deployment, DNS, a custom hostname, schedules, real data and anything that can incur a charge.

This repository is public. Account names, logins, project and account identifiers, hosts and credentials are kept in the private project record and never here.

- Evidence class: real provider, unless a row says otherwise. Nothing here is unattended or physical-device evidence.
- Checker: the builder of this environment. This is a self-check, not an independent review. IV-08 audits it.
- Data: synthetic only.
- Status words: NOT_RUN, BLOCKED, FAILED, PASSED.

## 02 Summary

| Proof | Part | Status | Waiting for |
| --- | --- | --- | --- |
| CP-01 | Designated Cloudflare account hosts the Worker on workers.dev | PASSED | |
| CP-01 | Custom hostname | NOT_RUN | Not chosen and not authorized |
| CP-02 | Project, plan, region, version | PASSED | |
| CP-02 | Extensions | PASSED | |
| CP-02 | Role model and row security | PASSED. Finding E-1 is fixed in Data Design section 04 | |
| CP-02 | SQL-created role whose password is set by the Neon API | BLOCKED | A project-scoped Neon key |
| CP-02 | Compute use per wake | PASSED | |
| CP-02 | CPU time, handler without database | PASSED | |
| CP-02 | CPU time, handler with database calls | BLOCKED | A project-scoped Neon key |
| CP-02 | Neon adapter conformance suite (TEST-07) | NOT_RUN | The adapter and suite of step F-03 do not exist yet |

## 03 Environment

| Item | Observed value | UTC |
| --- | --- | --- |
| Neon plan of the organization | Free | 2026-12-30 06:08 |
| Neon project | One new project for Aidar tests. Projects of other products were listed only, never opened or changed | 2026-12-30 06:09 |
| Region | AWS US East 2 (Ohio) | 2026-12-30 06:09 |
| PostgreSQL | 18.7 | 2026-12-30 06:11 |
| Compute | Fixed at 0.25 CU, provider default for scale to zero | 2026-12-30 06:09 |
| Restore history | 6 hours | 2026-12-30 06:12 |
| Storage limit | 1 GB for each branch. Database size after the extensions: 8.5 MB | 2026-12-30 06:12 |
| Native uuidv7() | Available | 2026-12-30 06:11 |
| Cloudflare | One probe Worker and one workers.dev address in the designated account. No schedule, DNS record or custom hostname. The builder's shared connection shows an account of other products only, so a separate test token is used | 2026-12-30 06:20 |

Data Design records these versions under DD-O4. Steps F-01 and F-03 should pin the same.

## 04 Extensions

All are installed in schema ext. Schema public is empty.

| Extension | Version | Functional check, rolled back | Status |
| --- | --- | --- | --- |
| btree_gist | 1.8 | A two-clock exclusion constraint rejects an overlapping version (SQLSTATE 23P01) and accepts an adjacent one | PASSED |
| pgcrypto | 1.4 | hmac with SHA-256 returns 32 bytes | PASSED |
| pg_trgm | 1.6 | similarity returns a score | PASSED |
| vector (pgvector) | 0.8.7 | HNSW index builds and a cosine query returns the nearest row | PASSED |

## 05 Role model and row security

One transaction created probe roles, a schema, a table with three synthetic rows for two tenants, and a policy. It read the results and then rolled everything back. A later query found no probe role and no probe schema.

| Check | Expected | Observed | Status |
| --- | --- | --- | --- |
| Roles created with SQL | No BYPASSRLS, not in neon_superuser | None of five has either | PASSED |
| Default owner sets a new role before a grant | Refused | SQLSTATE 42501. An explicit GRANT WITH SET TRUE makes it work | PASSED |
| Table owner under FORCE, no policy for it | 0 rows | 0 rows | PASSED |
| Runtime role, no context | 0 rows | 0 rows | PASSED |
| Runtime role, tenant 1, then tenant 2 | 2, then 1 | 2, then 1 | PASSED |
| Runtime role inserts without a grant | Refused | 42501 | PASSED |
| Runtime role disables row security | Refused | 42501 | PASSED |
| Export role with a grant but no policy | 0 rows | 0 rows | PASSED |
| Project default owner | Bypasses policies | Reads all 3 rows | Confirms the design warning |

Limit of this evidence: roles were assumed with SET ROLE inside one session. A separate login as the runtime role is part of the blocked deployed check.

## 06 CP-01: Worker in the designated account

Run on GitHub at commit 228bc2f, 30 December 2026, 06:20 to 06:33 UTC, workflow run 52692982338, attempt 2.

| Check | Observed | Status |
| --- | --- | --- |
| Token reaches exactly one account and its label matches this project | Yes | PASSED |
| Workers of other products in that account | 0 | PASSED |
| Plan | Workers Free. An upload with a custom CPU limit is rejected for the Free plan | PASSED |
| Upload | 144 KiB minified, before compression, compatibility date 2026-12-01 | PASSED |
| Schedules on the Worker | 0 | PASSED |
| workers.dev address over HTTPS | HTTP 200. The new address took about two minutes to answer | PASSED |
| Request without the probe key | HTTP 404, no database call | PASSED |
| Wall time from the GitHub runner, 30 requests | First 121 ms, median 20 ms | Observation |

## 07 CP-02: compute use per wake

Read from the provider's operation log, without queries that would keep the compute awake.

| Event | UTC | Result |
| --- | --- | --- |
| Last query of the first session | 06:11:45 | |
| Suspend | 06:17:00 | 5 minutes 15 seconds after the last query |
| Wake by one small query | 06:22:36 | Start operation 333 ms |
| Suspend | 06:28:00 | 323 seconds awake for one query |

| Figure | Calculation | Value |
| --- | --- | --- |
| Compute for one isolated wake | 323 s at 0.25 CU | 0.0224 CU-hours |
| Isolated wakes in the monthly allowance of 100 CU-hours | 100 / 0.0224 | about 4,450 a month, or 148 a day |
| Awake time in the monthly allowance | 100 / 0.25 | 400 hours a month, or about 13 hours a day |

These are calculations from two observed suspends, not billing figures. The project counters still read zero when checked at 06:22 UTC.

## 08 CP-02: handler CPU time

Provider analytics, run on GitHub at commit bbc66e5, 30 December 2026, 06:34 to 06:35 UTC, workflow run 52695667362. The limit on Workers Free is 10 ms for each request.

| Handler | Requests | Errors | CPU p50 | CPU p99 | Status |
| --- | --- | --- | --- | --- | --- |
| No database: key check, one HMAC, JSON answer | 30 | 0 | 0.20 ms | 0.34 ms | PASSED |
| All probe requests of the earlier run, first requests on a new address included | 36 | 0 | 0.32 ms | 1.53 ms | Observation |
| One transaction and one further query through the Neon driver | | | | | BLOCKED, needs the Neon key |

The probe does far less than a real handler. These figures show the platform's base cost, not that Aidar's handlers fit the limit. Steps W-01 to W-07 must measure their own handlers. The first run could not read the analytics in ten minutes; they arrived within the next two.

## 09 Findings for the design

| ID | Finding | Effect | Proposed handling |
| --- | --- | --- | --- |
| E-1 | Neon names the default owner after the database unless a name is given. For a database called aidar the default owner is aidar_owner, with LOGIN and BYPASSRLS. Data Design section 04 uses the same name for the NOLOGIN, NOBYPASSRLS schema owner | A bootstrap that skips existing roles would let the bypassing role own every table, so FORCE ROW SECURITY would not bind it | Rename the schema owner in Data Design section 04, or fix the default owner's name at project creation. Bootstrap must fail, not continue, when a design role already exists with the wrong attributes |
| E-2 | The default owner can give BYPASSRLS to a SQL-created role | The role check at creation is not enough | Keep the deployment check of Data Design section 04, item 5, and run it on every release |
| E-3 | The default owner cannot SET ROLE to a role it just made until it grants that role to itself with the SET option | Bootstrap fails without the grant | Add the explicit grant to the bootstrap step of Data Design section 16 |

E-1 affects data isolation. The architecture track fixed it in Data Design section 04 at commit cc8aaa3: the schema owner is now aidar_ddl and the bootstrap fails closed. The probes above used neutral names and remain valid.

## 10 Repeatable run

ops/proofs/cp-01-02 holds the probe, and the workflow "Capability proof CP-01 and CP-02" runs it on GitHub. It stops before creating anything unless the token reaches exactly one account, the account matches this project, and it holds no Worker of another product. It then uploads with a setting that Workers Free rejects. If that upload is accepted, the plan is not Free and the run stops with an unpublished Worker and no address. It creates one Worker, one workers.dev address and no schedule. Without the token it reports BLOCKED.
