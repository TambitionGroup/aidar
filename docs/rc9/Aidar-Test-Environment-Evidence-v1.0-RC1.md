# Aidar Test Environment Evidence: CP-01, CP-02 and the real sign-in

Version 1.0 RC1. Started 30 December 2026. Status: COMPLETE. All parts of CP-01 and CP-02 passed, except the custom hostname, which is not authorized. The real sign-in with Google and Microsoft, a first part of CP-07 and CP-08, works. The Owner ended the test on 1 January 2027, and the cases that were not proven are NOT_RUN (section 12).

## 01 Scope

This record holds the results of capability proofs CP-01 and CP-02, as the Development Plan and the Capability and Cost Matrix define them. The Owner approved OD-A1, OD-A6 and OD-A9, option A, on 30 December 2026, for the test environment only and at zero cost. On 1 January 2027 the Owner also asked for the real sign-in with Google and Microsoft in this environment (section 12).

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
| CP-02 | Neon key limited to the test project | PASSED | |
| CP-02 | SQL-created role whose password is set by the Neon API | PASSED | |
| CP-02 | Compute use per wake | PASSED | |
| CP-02 | CPU time, handler without database | PASSED | |
| CP-02 | CPU time, handler with database calls | PASSED | |
| CP-02 | Neon adapter conformance suite (TEST-07), with bootstrap, migrations and release check | PASSED | |
| CP-07 | Real sign-in with Google, the sign-in part only | PASSED | |
| CP-08 | Real sign-in with Microsoft, personal account, the sign-in part only | PASSED | |
| CP-07, CP-08 | An account whose entry was removed from the list is refused | NOT_RUN | The list was changed, but no record proves a refusal. To be tested before production |
| CP-08 | Organizational Microsoft account | NOT_RUN | No such account was used |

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

Limit of this evidence: roles were assumed with SET ROLE inside one session.

### Separate login as a runtime role

Run on GitHub at commit 62bb9ac, 30 December 2026, 06:52 to 06:56 UTC, workflow run 52698201277. This answers Data Design question DD-O5.

| Check | Observed | Status |
| --- | --- | --- |
| Scope of the Neon key | Listing projects is refused. The one project it reaches is the test project | PASSED |
| Role created with SQL as NOLOGIN, password then set by the Neon API, LOGIN granted last | The role logs in from the deployed Worker with the API password | PASSED |
| Attributes seen from inside that login | No BYPASSRLS, no membership in a superuser role | PASSED |
| Tenant context set inside a transaction | Present inside the transaction, absent in the next query | PASSED |

The random password given at creation is never used or stored. The probe role and the Worker stay in the test environment so that the run can be repeated. This login read no table. Section 09 repeats the check on the real schema.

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

These are calculations from two observed suspends, not billing figures. The provider's project counters, read after the last run on 30 December 2026, agree with them: 764 seconds awake and 194 CU-seconds, against 191 calculated at 0.25 CU. All tests to that point used about 0.05 of the 100 CU-hours a month.

## 08 CP-02: handler CPU time

Provider analytics, run on GitHub at commit 62bb9ac, 30 December 2026, 06:52 to 06:56 UTC, workflow run 52698201277. The limit on Workers Free is 10 ms for each request.

| Handler | Requests | Errors | CPU p50 | CPU p99 | Status |
| --- | --- | --- | --- | --- | --- |
| No database: key check, one HMAC, JSON answer | 30 | 0 | 0.20 ms | 0.49 ms | PASSED |
| One transaction and one further query through the Neon driver | 30 | 0 | 1.89 ms | 5.05 ms | PASSED |
| All probe requests of the six hours before this run, first requests on a new address included, no database | 108 | 0 | 0.32 ms | 1.56 ms | Observation |

| Wall time seen from the GitHub runner | First request | Median |
| --- | --- | --- |
| No database | 47 ms | 13 ms |
| With the two database calls | 579 ms | 70 ms |

The probe does far less than a real handler. Two database calls alone take up to about half of the limit, which leaves about 5 ms for the work of a real handler. These figures show the base cost, not that Aidar's handlers fit the limit. Steps W-01 to W-07 must measure their own handlers. Thirty requests are a small sample, so the p99 is close to the slowest request seen.

An earlier run was removed from GitHub because its public log printed the test project's identifier, which is not a credential. Its full log is in the private project record. The script now hides such identifiers.

## 09 CP-02: database base of step F-03 on the managed platform

Run on GitHub at commit 85c050e, 30 December 2026, workflow run 52711035977. Code under test: commit 236a078 of draft PR 6, whose independent review has not run yet. The run used a temporary branch of the test project, which the provider deletes after 24 hours, and synthetic data only. The main branch of the test project was not changed.

| Check | Observed | Status |
| --- | --- | --- |
| Bootstrap as the project default owner | Complete, deployment check included | PASSED |
| Passwords of aidar_migrator and aidar_app set by the Neon API | Both roles log in with them | PASSED |
| Second bootstrap after the API touched the roles | No attribute, setting or membership differs from the design | PASSED |
| Migrations 0002 to 0006 as aidar_migrator | All applied, deployment check after each | PASSED |
| Release check as aidar_migrator | No violation | PASSED |
| Conformance suite through the Neon HTTP adapter, as aidar_app | 25 of 25 tests | PASSED |

The suite covers, among others: two users kept apart on reused connections, no context left behind, refusal of unknown credentials and wrong routes, a failed write that leaves nothing, no write inside a read, and database messages hidden from the caller.

An earlier attempt, run 52710915804, stopped after a successful bootstrap. The runner asked for a second password reset while the provider was still working on the first (HTTP 423). The runner now waits. Tooling that sets several passwords must do the same.

Limits of this evidence: the suite ran in Node on a GitHub runner, not inside a Worker. The four extensions already existed in the parent branch, so the bootstrap did not create them here. The test for a database that does not answer uses a closed local address. The full database tests of step F-03 ran on local PostgreSQL only.

### Repeat with the first working slice

Run on GitHub at commit 76797aa, 30 December 2026, workflow run 52741257616. Code under test: commit 80086d9 of PR 7, with the new migrations 0007 to 0016. Its independent review has not finished. Two temporary branches, synthetic data only.

| Part | Upgrade from 236a078 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0006 with the old version, then 0007 to 0016 with the new one | PASSED, 0002 to 0016 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and after | PASSED, 25 of 25 |

The upgrade kept the synthetic rows that the first suite had written: two users with their workspaces, sessions and a few exceptions. The test schema of the suite was removed before the new migrations, because the release check refuses it. The rows are few and touch only the tables of the old version, so this says nothing about migration time or locks on a large database. The functions of the slice itself were created and passed the release check, but were not called on Neon.

### Repeat after the fixes of the slice review

Run on GitHub at commit b5711b4, 30 December 2026, workflow run 52746695425. Code under test: commit d0685fc of PR 7, with the new migration 0017.

| Part | Upgrade from 80086d9 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0016 with the old version, then 0017 with the new one | PASSED, 0002 to 0017 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and after | PASSED, 25 of 25 |

The tables that 0017 changes held no rows on Neon. The upgrade with rows in them, and the behaviour of the new guard and functions, are covered by the local database tests of PR 7 only.

### Repeat with the access of an AI client

Run on GitHub at commit bc2e8fc, 30 December 2026, workflow run 52750729785. Code under test: commit 2a267c3 of PR 8, with the new migrations 0018 and 0019. Its full run on GitHub had passed before.

| Part | Upgrade from d0685fc | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0017 with the old version, then 0018 and 0019 with the new one | PASSED, 0002 to 0019 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and after | PASSED, 25 of 25 |
| Rows of AI clients | PASSED, see below | Not applicable |

Both migrations rewrite rows, and the conformance suite writes none of that kind. The run therefore added three synthetic clients with five tokens and three functions before the upgrade, and read them after it:

| Client before the upgrade | After the upgrade |
| --- | --- |
| Reads health for one person, has an access token | Active, one person to read, connected, still writes its function |
| Has the scope to read health but names no person | Ended, basic scope only, its function has no writer |
| Runs on this device, never fetched a token | Active, marked as this device, not connected, still writes its function |

The number of memberships was three before and after. Not covered on Neon: the new api functions for the consent, the answer and the designated writer, and rows of `ops.run`. They are covered by the local database tests of PR 8 only.

### Repeat with the tables of step DD-01

Run on GitHub at commit 9475f47, 31 December 2026, workflow run 53058685510. Code under test: commit 3a7fb5b of PR 10, with the new migrations 0020 to 0026. Its full run on GitHub, 53058448024, passed too. The independent review of PR 10 was still open at that time, so a later fix commit needs a repeat.

| Part | Upgrade from 2a267c3 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0019 with the old version, then 0020 to 0026 with the new one | PASSED, 0002 to 0026 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and after | PASSED, 25 of 25 |
| Rows of the old version | PASSED, 234 rows in 49 tables are unchanged | Not applicable |

The new migrations change tables that the conformance suite leaves empty. The run therefore wrote the synthetic slice of the repository (FX-TENANTS and FX-FIRST-SLICE) and one run of an operator with the old version, and compared the old columns of every row after the migrations. The registers of migrations and of exported tables are left out, because they describe the version itself. A local try showed that the comparison finds a changed row and a deleted row.

Not covered on Neon: the new api functions, rows in the tables that DD-01 creates, and the size of real data. The database tests of PR 10 cover the first two on a local database.

### Repeat with the source accounts of step KD-01

Run on GitHub at commit 8510dc0, 1 January 2027 UTC, workflow run 53067668757. Code under test: commit 3d3f8af of PR 11, with the new migrations 0030 to 0032. Its full run on GitHub, 53067066066, passed before. A later fix commit needs a repeat.

| Part | Upgrade from 3a7fb5b | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0026 with the old version, then 0030 to 0032 with the new one | PASSED, 0002 to 0026 and 0030 to 0032 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and after | PASSED, 25 of 25 |
| Rows of the old version | PASSED, 234 rows in 49 tables are unchanged | Not applicable |

The run before it, 53067580531, ended with an error of the workflow file: a wrong name of a setting. It stopped before its first request to Neon and says nothing about the code under test.

Not covered on Neon: the new api functions, rows in the tables of files received and chosen folders, and the time of one change that withdraws very many files against the limit of 8 seconds for a statement. That time was NOT_RUN here. It was measured later, in the repeat for KD-03 and KD-04 below.

### Repeat with the access list of F-05 and the run protocol of XO-01

Run on GitHub at commit 72b70db, 1 January 2027 UTC, workflow run 53084578109. Code under test: commit 0497a1e of PR 10, which joins both steps, with the new migrations 0033 and 0034. Its full run on GitHub, 53084472228, passed too. A later fix commit needs a repeat.

| Part | Upgrade from 2fddc7d | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0032 with the old version, then 0033 and 0034 with the new one | PASSED, 0002 to 0034 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 25 of 25 before and 26 of 26 after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, see below | Not applicable |

The 26th test is new in the version under test: with an empty access list nobody gets in.

The upgrade started with 260 rows in 53 tables. Two changes of old rows are intended, and the run checks both values instead of leaving them out:

| Change | Checked | Result |
| --- | --- | --- |
| 0033 gives each identity a digest | The digest is computed again from issuer and subject, 3 identities | PASSED |
| 0034 gives a start to connected mail and calendar sources that had none | The start equals the time at which the source was connected, 3 rows | PASSED |
| Every other old value | Equal before and after. The change stamp of a row is left out | PASSED |

Not covered on Neon: the new api functions beyond the conformance suite, and a sign-in with a real Google or Microsoft account.

### Repeat with the version chains of DD-02

Run on GitHub at commit 5744b12, 1 January 2027 UTC, workflow run 53089903647. Code under test: commit 747ec67 of PR 10, with the new migration 0035. Its full run on GitHub, 53088900805, passed before. A later fix commit needs a repeat.

| Part | Upgrade from 0497a1e | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0034 with the old version, then 0035 with the new one | PASSED, 0002 to 0035 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 265 rows in 53 tables are unchanged | Not applicable |
| New column ops.exception.reason | PASSED, empty in both old rows | Not applicable |

Not covered on Neon: the functions of 0035. The run applies them and does not call them. The database tests of PR 10 cover them on a local database.

### Repeat with the projection generations of DD-03

Run on GitHub at commit acb7837, 1 January 2027 UTC, workflow run 53092191924. Code under test: commit d93466c of PR 10, with the new migration 0037. Its full run on GitHub, 53091064461, passed before. A later fix commit needs a repeat.

| Part | Upgrade from 747ec67 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0035 with the old version, then 0037 with the new one | PASSED, 0002 to 0037 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 265 rows in 53 tables are unchanged | Not applicable |

Not covered on Neon: the functions of 0037. The run applies them and does not call them. The database tests of PR 10 cover them on a local database.

Finding: number 0036 cannot be used later. The migration tool refuses a file that sorts before an applied one. A local database at d93466c refused a test file with number 0036. The next migration needs a number after 0037.

### Repeat with the placement of files of KD-03 and KD-04, and 20,000 files

Run on GitHub at commit d4dce32, 1 January 2027 UTC, workflow run 53095024564. Code under test: commit 4ce0e65 of PR 10, with the new migration 0038. Its full run on GitHub, 53094187977, passed before. A later fix commit needs a repeat.

| Part | Upgrade from d93466c | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0037 with the old version, then 0038 with the new one | PASSED, 0002 to 0038 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 265 rows in 53 tables are unchanged | Not applicable |
| New columns | PASSED, empty or with their default in every old row | Not applicable |
| Scale case, 4 tests | Not run | PASSED, 4 of 4 |

The scale case is the project's own, ops/db/test/source-scale.db.test.ts, unchanged. It makes one source with 20,000 items: 500 folders and 19,500 files. The statement limit is 8 seconds, as in the data access. The test itself allows 4 seconds.

| Call | What it does | Time on Neon, 0.25 CU |
| --- | --- | --- |
| api.stop_sweep | The selected folder is in the trash: withdraws all 19,500 files in one change | 1,517 ms |
| api.change_source | A person excludes 50 folders: withdraws 9,750 files in one change | 950 ms |
| api.preview_source | Shows the effect of that choice | 925 ms |
| api.preview_source | 100 exclusions, as many as one request may have | 477 ms |
| api.record_answers | Settles 20 folders that the provider no longer knows | 497 ms |
| api.record_page | Asks about the first 20 folders | 87 ms |

Limits of the measurement: one run, with a compute that was already awake. The times are taken at the runner and include the network, about 50 ms. The calls went over a PostgreSQL connection, not through the HTTP adapter of the Worker.

### Repeat with the upload from the browser of KD-02

Run on GitHub at commit b9b832d, 1 January 2027 UTC, workflow run 53099195142. Code under test: commit f9bbe61 of PR 10, with the new migration 0039. Its full run on GitHub, 53095516193, passed before. A later fix commit needs a repeat.

| Part | Upgrade from 4ce0e65 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0038 with the old version, then 0039 with the new one | PASSED, 0002 to 0039 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 265 rows in 53 tables are unchanged | Not applicable |
| Scale case, 4 tests | Not run | PASSED, 4 of 4. All 19,500 files withdrawn in 1,520 ms, 9,750 files in 967 ms |

Not covered on Neon: the functions of 0039. The run applies them and does not call them. The database tests of PR 10 cover them on a local database. An upload to a real Google Drive is NOT_RUN.

### Repeat with the closure of an account and the daily run of DD-04

Run on GitHub at commit 7661a8b, 1 January 2027 UTC, workflow run 53102752820. Code under test: commit c053d13 of PR 10, with the new migrations 0040 to 0044. Its full run on GitHub, 53099808156, passed before. A later fix commit needs a repeat.

| Part | Upgrade from f9bbe61 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Role aidar_eraser, made by the project default owner with the command add-eraser | PASSED, before the new bootstrap and the new migrations | Not needed, the bootstrap makes the role |
| Migrations | PASSED, 0002 to 0039 with the old version, then 0040 to 0044 with the new one | PASSED, 0002 to 0044 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 265 rows in 53 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The upgrade adds five jobs of the kind rebuild, one for each active workspace, and the column ops.job.ended_at, which is empty in the 12 old rows. Both are intended. The comparison accepts exactly these jobs and reports any other difference.

An upgrade needs add-eraser first. A local rehearsal without it stopped twice: the new bootstrap refused the roles, and migration 0040 found no role aidar_eraser.

Time of api.expire_rows for 50,000 rows of report.event_index, the most it removes in one statement. The limit is 8,000 ms.

| Run on Neon | 50,000 rows | The rest, in the next call |
| --- | --- | --- |
| First | 372 ms | 143 ms |
| Second | 401 ms | 147 ms |
| Third | 430 ms | 147 ms |
| Fourth | 414 ms | 146 ms |

One of 20 local runs took 4,888 ms for the same call, the others 0.4 to 1 second. The cause was not found, and the slow run did not come back, also not with a new database and an empty file cache. It stayed below the limit.

Two runs before this one failed because of the test script, not because of the code under test. Run 53101929361 passed the upgrade and then reached the limit of ten branches before the fresh install. Run 53102435462 passed all five cases with many rows but counted them against the whole suite. The script now deletes each temporary branch after it passed, and counts only the chosen tests.

Not covered on Neon: the other functions of 0040 to 0044. The run applies them and does not call them. The database tests of PR 10 cover them on a local database.

### Repeat with the daily log of PA-04 and the mail reading of XO-08

Run on GitHub at commit 75d2dda, 1 January 2027 UTC, workflow run 53166511154. Code under test: commit 1343487 of PR 10, with the new migrations 0045 to 0050. A later fix commit needs a repeat.

| Part | Upgrade from c053d13 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0044 with the old version, then 0045 to 0050 with the new one | PASSED, 0002 to 0050 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 270 rows in 53 tables, unchanged except for one intended change | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

Changes of the upgrade:

| Place | Change |
| --- | --- |
| report.daily_log.certainty | 3 rows changed from verified to stated or evidenced, as 0045 intends. The comparison computes the new value from the old row and accepts no other |
| life.event_evidence | New columns reason, decided_at and decided_by, empty in all 4 rows |
| source.coverage | New columns slot_outcome and slot_outcome_at of 0050, filled in 4 of 12 rows from the last outcome. The comparison counts the filled rows and does not check the values |

api.expire_rows for 50,000 rows took 387, 419, 417 and 428 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the functions of 0045 to 0050. The run applies them and does not call them. The database tests of PR 10 cover them on a local database. Nothing of XO-08 was deployed, and no real mailbox was read.

### Repeat with the Morning Brief of XO-04 and the rules of PA-03

Run on GitHub at commit 85811af, 1 January 2027 UTC, workflow run 53173951869. Code under test: commit a12d2fc of PR 10, with the new migrations 0051 to 0053. A later fix commit needs a repeat.

| Part | Upgrade from 1343487 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0050 with the old version, then 0051 to 0053 with the new one | PASSED, 0002 to 0053 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 270 rows in 53 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

api.expire_rows for 50,000 rows took 423, 425, 437 and 428 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the synthetic rows of the upgrade hold none in report.brief, report.brief_section and report.monitor_result, the tables that get new columns. The functions of 0051 to 0053 are installed and not called. The database tests of PR 10 cover them on a local database.

### Repeat with the mail operators of XO-02

Run on GitHub at commit f9f129b, 1 January 2027, 18:01 UTC, workflow run 53176805587. Code under test: commit b39f285 of PR 10, with the new migrations 0054 and 0055. A later fix commit needs a repeat.

| Part | Upgrade from a12d2fc | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0053 with the old version, then 0054 and 0055 with the new one | PASSED, 0002 to 0055 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 270 rows in 53 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

| New column on rows that existed before | Rows | With a value after the upgrade |
| --- | --- | --- |
| source.coverage.moved_mail_unknown | 12 | 12, from the default |
| source.evidence.sender_calls_urgent | 13 | 13, from the default |
| source.coverage.unbroken_since | 12 | 0, as the migration intends |
| ops.exception: trigger_ref, attachment_ref, sender_key, sender_domain | 2 | 0, as the migration intends |

api.expire_rows for 50,000 rows took 403, 479, 413 and 433 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the synthetic rows of the upgrade hold none in life.urgent_notice, which also gets new columns. The functions that 0054 and 0055 add or change are installed and not called for the mail cases. The database tests of PR 10 cover them on a local database.

### Repeat with PA-02 part A (tasks and dates) and XO-03 (calendar)

Three commits of PR 10 and PR 32 are involved. All runs are on 1 January 2027, and the upgrade starts at b39f285.

| Run | Code under test | Upgrade | Fresh install |
| --- | --- | --- | --- |
| 53207829608, 22:17 UTC, commit debccba | adf3b12, migrations 0056 to 0061 | FAILED at the comparison of the rows | FAILED at 4 of 5 cases with many rows, a fault of the test script |
| 53208387482, 22:25 UTC, commit 5ee8fb3 | 7484d31, migrations 0056 to 0063 | PASSED | PASSED |

The failure of the upgrade was a real defect. Migration 0060 fills two new values of each reminder and reads access.tenant for the time zone. Row security hides that table from the role that migrates, so the step changed no row. A reminder from before the upgrade would not have moved with its item. Migration 0056 had the same gap for invoices of a health contract, found by reading. Migration 0063 corrects both. The cause was shown in a local database before the run: with row security lifted for that table, the same statement filled 3 of 3 reminders.

The failure of the cases with many rows was in the script of this test: it did not give the project default owner the rights to functions that the two new roles own. The script is corrected. The product did not change for it.

| Part at 7484d31 | Upgrade from b39f285 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| add-marker-closer as the project default owner | PASSED, the roles aidar_marker and aidar_closer are in place | Not needed |
| Migrations | PASSED, 0002 to 0055 with the old version, then 0056 to 0063 with the new one | PASSED, 0002 to 0063 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 275 rows in 58 tables. One intended change: lead_days is filled in 3 of 3 reminders | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The old version now also holds one row each in report.brief, report.brief_section, report.monitor_result, ops.rules and life.urgent_notice. All five stayed as they were.

api.expire_rows for 50,000 rows took 386, 416, 404 and 438 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the rows hold no item that names a case, no second item of one event, and no invoice of a health contract. The database tests of PR 10 and PR 32 cover them on a local database. 7484d31 was not yet reviewed or joined when this run ended, so another commit needs a repeat.

### Repeat with the Inbox of PA-01 and the emptied calendar of XO-03

Run on GitHub at commit a50757d, 1 January 2027, 23:01 UTC, workflow run 53211911670. Code under test: commit 00a15f4 of PR 10, with the new migrations 0064 to 0068. A later fix commit needs a repeat.

| Part | Upgrade from 7484d31 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0063 with the old version, then 0064 to 0068 with the new one | PASSED, 0002 to 0068 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 275 rows in 58 tables are unchanged. One intended new row: the route mcp:claim_intake in access.write_route | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The new column owner_account_id is empty in the 12 old rows of source.drive_item and the 13 old rows of source.evidence. Migrations 0067 and 0068 change functions by their text. They found their text on Neon, in the upgrade and in the fresh install.

api.expire_rows for 50,000 rows took 437, 462, 437 and 479 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the rows hold none in source.intake, which gets new columns and new constraints. The Inbox functions are installed and not called. The database tests of PR 10 cover them on a local database.

### Repeat with the calendar and task operator of XO-05

Run on GitHub at commit 97073da, 1 January 2027, 23:38 UTC, workflow run 53216835606. Code under test: commit dc33c35 of PR 10, with the new migration 0069. A later fix commit needs a repeat.

| Part | Upgrade from 00a15f4 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0068 with the old version, then 0069 with the new one | PASSED, 0002 to 0069 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 276 rows in 58 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The new column source.connection.write_allowed has a value in the 11 old rows, from its default false. Migration 0069 changes many functions by their text. It found every text on Neon, in the upgrade and in the fresh install.

api.expire_rows for 50,000 rows took 387, 405, 421 and 450 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the rows hold none in life.external_target, life.effect and access.writer_role, which also get new columns. The functions for calendar and task changes are installed and not called, and no real calendar or task list was used. The database tests of PR 10 cover the functions on a local database.

### Repeat with part C of PA-02 (proposals, decisions and lists)

Run on GitHub at commit 6798caf, 2 January 2027, 00:22 UTC, workflow run 53221016744. Code under test: commit 0d0cdc3 of PR 10, with the new migrations 0070 to 0074. A later fix commit needs a repeat.

| Part | Upgrade from dc33c35 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0069 with the old version, then 0070 to 0074 with the new one | PASSED, 0002 to 0074 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 276 rows in 58 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The required new column life.proposal_revision.made_under is filled in the 1 old row. The new columns of life.proposal and source.evidence are empty in the old rows.

The first run, 53219732209, ended as FAILED. Every check of the database had passed, and then the connection to the provider's API was lost at the deletion of the last temporary branch. That branch expires by itself after two hours. The script now tries a lost connection once more when a second call does no harm.

api.expire_rows for 50,000 rows took 427, 427, 433 and 435 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the functions for proposals, decisions and lists are installed and not called. The database tests of PR 10 cover them on a local database.

### Repeat with part B of PA-02 (records, facts and cases)

Run on GitHub at commit bcb9930, 2 January 2027, 00:33 UTC, workflow run 53222844019. Code under test: commit dfb2163 of PR 10, with the new migrations 0075 to 0080. A later fix commit needs a repeat.

| Part | Upgrade from 0d0cdc3 | Fresh install |
| --- | --- | --- |
| Bootstrap, then again after the API set the passwords | PASSED | PASSED |
| Migrations | PASSED, 0002 to 0074 with the old version, then 0075 to 0080 with the new one | PASSED, 0002 to 0080 |
| Release check | PASSED before and after the upgrade | PASSED |
| Conformance suite | PASSED, 26 of 26 before and after | PASSED, 26 of 26 |
| Rows of the old version | PASSED, 276 rows in 58 tables are unchanged | Not applicable |
| Cases with many rows, 5 tests | Not run | PASSED, 5 of 5 |

The new columns of life.obligation (subject_id, made_from_id, made_from_kind) are empty in the 5 old rows.

api.expire_rows for 50,000 rows took 388, 393, 420 and 392 ms in four runs, with a limit of 8,000 ms.

Not covered on Neon: the functions for records, corrections and cases are installed and not called. The database tests of PR 10 cover them on a local database.

## 10 Findings for the design

| ID | Finding | Effect | Proposed handling |
| --- | --- | --- | --- |
| E-1 | Neon names the default owner after the database unless a name is given. For a database called aidar the default owner is aidar_owner, with LOGIN and BYPASSRLS. Data Design section 04 uses the same name for the NOLOGIN, NOBYPASSRLS schema owner | A bootstrap that skips existing roles would let the bypassing role own every table, so FORCE ROW SECURITY would not bind it | Rename the schema owner in Data Design section 04, or fix the default owner's name at project creation. Bootstrap must fail, not continue, when a design role already exists with the wrong attributes |
| E-2 | The default owner can give BYPASSRLS to a SQL-created role | The role check at creation is not enough | Keep the deployment check of Data Design section 04, item 5, and run it on every release |
| E-3 | The default owner cannot SET ROLE to a role it just made until it grants that role to itself with the SET option | Bootstrap fails without the grant | Add the explicit grant to the bootstrap step of Data Design section 16 |

E-1 affects data isolation. The architecture track fixed it in Data Design section 04 at commit cc8aaa3: the schema owner is now aidar_ddl and the bootstrap fails closed. The probes above used neutral names and remain valid.

## 11 Repeatable run

ops/proofs/cp-01-02 holds the probe, and the workflow "Capability proof CP-01 and CP-02" runs it on GitHub. It stops before creating anything unless the token reaches exactly one account, the account matches this project, and it holds no Worker of another product. It then uploads with a setting that Workers Free rejects. If that upload is accepted, the plan is not Free and the run stops with an unpublished Worker and no address. It creates one Worker, one workers.dev address and no schedule. It refuses a Neon key that is not limited to one project. Without the Cloudflare token or the Neon key it reports the affected parts as BLOCKED.

ops/proofs/cp-02-conformance runs section 09 against two pinned commits: an upgrade from the first to the second, and a fresh install of the second. Child processes never receive the Neon key, and their output is redacted before it is printed.

ops/proofs/cp-08-sign-in runs section 12. In the mode deploy it uploads one pinned version, makes the database branch and writes a first value only for a setting that is missing. In the mode check it changes nothing in the Worker. It never prints a value that the Owner entered.

## 12 Real sign-in with Google and Microsoft

Tested on 1 January 2027 with c053d13, the code of stage 2, as a Worker of its own on workers.dev with a permanent branch of the test project. The Owner registered both callbacks, entered the values in the Cloudflare Dashboard and signed in with one own account of each provider. No value of a provider passed through this repository, GitHub or a chat. The accounts are in the private record.

| Case | Status | Evidence |
| --- | --- | --- |
| Deployment: fresh install of the database, release check, Worker, no schedule, one address | PASSED | Run 53152204501. One check failed in it, see below |
| Each provider knows the client and the callback, asked without an account | PASSED | Runs 53162472984 and 53164706590 |
| The request holds the scope openid only, with PKCE, state and nonce. No Microsoft Graph permission is requested | PASSED | The same runs |
| A made-up code signs nobody in | PASSED for both | The same runs |
| Nobody gets in while the list is none | PASSED | No account in the database at 15:59 UTC, after the first try of the Owner. The Owner then entered an entry of each provider, and only the refused page shows one |
| A listed Google account signs in | PASSED | Reported by the Owner, one Google identity in the database |
| A listed Microsoft personal account signs in | PASSED | Reported by the Owner, one Microsoft identity in the database |
| Two accounts get two separate workspaces | PASSED | 2 accounts and 2 workspaces. That one cannot read the other is covered by the conformance suite, not by this test |
| Sign-out | PASSED for both | Four sign-outs in the audit. Of six sessions, five have ended |
| Signing in again opens the same account | PASSED for both | Six sign-ins made only the first two accounts and workspaces |
| The Worker reads the list | PASSED | 2 valid entries, 0 invalid |
| An account whose entry was removed is refused, and comes back to the same workspace when it is listed again | NOT_RUN | The Owner removed the Google entry from 16:15:08 to 16:16:26 UTC and reported success. In that time Microsoft still signed in, and no Google sign-in was recorded. A refusal is not stored on purpose, so it cannot be proven, and no Google sign-in followed the return of the entry. The simulated tests of F-05 cover the case |
| An account that is not listed is refused while others are listed | NOT_RUN | The Owner ended the test |
| Organizational Microsoft account | NOT_RUN | |
| Renewal of the Microsoft client secret, and the notice before its end | NOT_RUN | |

Findings:

| ID | Finding | Effect | Proposed handling |
| --- | --- | --- | --- |
| E-4 | The Owner replaced the secrets in the Dashboard by variables of the type Text. The Worker accepts both types. At the end the Google client secret is of the type Secret, and the Microsoft client secret is still Text | Whoever can open the account, or holds its API token, can read such a value. Cloudflare keeps the values of this type in the older versions of the Worker too, so a later change of the type does not remove them there. A later deployment from the configuration file can also remove variables of this type | Change the type now. Use new client secrets for production; for Microsoft this is a coordinated change, because the registration is shared. The program of this section keeps existing variables. The instructions for production should name the type at every value |
| E-5 | CPU time of 126 requests: p50 2.07 ms, p90 5.64 ms, p99 10.04 ms, p99.9 14.59 ms, no error. The limit of Workers Free is 10 ms | At least one request was above the limit. It was not ended, but that is no promise | Find out which request it was, and measure the sign-in alone, before production |
| E-6 | The first Microsoft sign-in failed because another ID than the client ID was entered. Microsoft answered unauthorized_client | None after the correction | The instructions should say that the Secret ID and the Object ID look the same and are not meant |

In run 53152204501 the route of the tools answered 404 once, 0.02 seconds after the first answers of the new Worker. One minute later the same request gave the expected 401 in every run. The likely cause is that the new version had not reached every server yet. This is not proven.
