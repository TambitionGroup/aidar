# Core steps: notes for the reviewer and for the next session

Thread A: DD-01, DD-02, DD-03, DD-04, PA-04, PA-02. Baseline: PR 2, at the commit that each section names. Synthetic data only.

## State

| Step | Migration | State on 1 January 2027 |
| --- | --- | --- |
| DD-01 | 0020 to 0026 | Done. Review passed in round 1 of 3, GitHub and Neon passed |
| KD-01 (thread B), UX-01 and SCR-ALLOW (thread C) | 0030 to 0032 | Joined the common branch at 2fddc7d and 75d9dc7 |
| F-05 | 0033 | Done, with the pages of thread C. Both reviews passed in round 1 of 3. Notes: Access-Notes.md |
| XO-01 (thread B) | 0034 | Joined at 0497a1e. Notes: Sources-Notes.md |
| F-05 and XO-01 together at 0497a1e | 0033, 0034 | Full GitHub run passed. Neon passed on 1 January 2027 at 03:54 UTC: upgrade from 2fddc7d and fresh install, 26 conformance tests each |
| DD-02 | 0035 | Done. Review passed in round 2 of 3, full GitHub run passed, joined at 747ec67. Neon passed on 1 January 2027 at 04:44 UTC: upgrade from 0497a1e and fresh install, 26 conformance tests each |
| DD-03 | 0037 | Done. Review passed in round 2 of 3, full GitHub run passed, joined at d93466c. Neon passed on 1 January 2027 at 05:07 UTC: upgrade from 747ec67 and fresh install, 26 conformance tests each |
| KD-03 and KD-04 (thread B) | 0038 | Joined at 4ce0e65. Neon passed on 1 January 2027 at 05:37 UTC: upgrade from d93466c and fresh install, 26 conformance tests each. Notes: Sources-Notes.md |
| KD-02 (thread B) | 0039 | Joined at f9bbe61 after review round 1 of 3 and a full GitHub run, both passed. Neon passed on 1 January 2027 at 06:20 UTC: upgrade from 4ce0e65 and fresh install, 26 conformance tests each. Notes: Sources-Notes.md |
| DD-04 | 0040 to 0044, and the change set 0002_DD-04_eraser.sql of the project default owner | Done. Review passed in round 1 of 3, full GitHub run passed, joined at c053d13. Neon passed on 1 January 2027 at 06:51 UTC: upgrade from f9bbe61 and fresh install, 26 conformance tests each |
| PA-04 | 0045 to 0049 | Done. Review passed in round 1 of 3 and full GitHub run passed, both at 522c30c. Neon passed at 1343487 on 1 January 2027 at 16:35 UTC: upgrade from c053d13 and fresh install, 26 conformance tests each. Read section PA-04 below |
| XO-08 (thread B) and UX-02 (thread C) | 0050 | Joined with PA-04. Reviews passed in round 1 and round 2 of 3, full GitHub runs passed at 741a3ff and 88266c6. Joined at 1343487, where the two GitHub runs FAILED on three tests that failed by chance (corrected after it, see section PA-04). Neon passed at 1343487 on 1 January 2027 at 16:35 UTC: upgrade from c053d13 and fresh install, 26 conformance tests each. Notes: Sources-Notes.md and Phone-Health-Notes.md |
| XO-04 with PA-03 (thread B) | 0051 to 0053 | Joined after review round 3 of 3 and a full GitHub run, both passed at e400208. 4b841e7 adds the common branch only. At 916b5a0 the GitHub run tests FAILED with 1 of 2,768, a page test that waited for a request of a page that was left. 925665c corrects the test support, and the GitHub runs passed at 925665c and at 4b841e7. Neon passed at a12d2fc on 1 January 2027 at 17:41 UTC: upgrade from 1343487 and fresh install, 26 conformance tests each. Notes: Sources-Notes.md |
| XO-02 (thread B) | 0054, 0055 | Joined after review round 2 of 3 and a full GitHub run, both passed at 47e0566. Neon passed at b39f285 on 1 January 2027 at 18:01 UTC, run 53176805587: upgrade from a12d2fc and fresh install, 26 conformance tests each. Notes: Sources-Notes.md |
| PA-02 part A | 0056 to 0061, and the roles aidar_marker and aidar_closer of the project default owner | Joined at adf3b12 with the pages of tasks and dates (pull requests 23 and 24). Round 1 of 3 by ChatGPT found one blocker, round 2 by Sonnet passed, the full GitHub run passed at adf3b12, 22:10 UTC on 1 January 2027. Corrected with 0063 after it, joined at 7484d31 (pull request 32): full GitHub run passed at 22:27 UTC, round 3 of 3 by Sonnet passed. Neon passed at 7484d31, 22:25 UTC: upgrade from b39f285 with its rows kept, and fresh install, 26 conformance tests each. Read section PA-02 below |
| XO-03 (thread B) | 0062 | Joined at ac359b4 after review round 3 of 3 (at d256c06) and a full GitHub run at ac359b4, 22:13 UTC on 1 January 2027. The commits after d256c06 are read in round 1 of XO-05. Neon passed with the row above. Notes: Sources-Notes.md |
| PA-01 (thread C), with the pages of pull request 24 (proposals, what counts at once, cases, urgent notices, records, the emptied calendar) | 0064 to 0067, and 0068 for the emptied calendar | Joined from 4fcfce1 with new numbers only (they were 0086 to 0090). Round 1 of PA-01 by ChatGPT found one blocker, which is corrected. Round 2 by Sonnet passed for the service, the page and delivery 5. The full GitHub run passed at 4fcfce1, 22:43 UTC on 1 January 2027. Neon passed at 00a15f4 on 1 January 2027 at 23:01 UTC, run 53211911670. Notes: Phone-Health-Notes.md |
| XO-05 (thread B) | 0069 | Joined at dc33c35 (pull request 31). Round 1 of 3 by ChatGPT found three blockers, which are corrected. Round 2 by Sonnet passed at 10941cf, and the full GitHub run passed at dc33c35, 23:31 UTC on 1 January 2027 (run 53214804764). Neon passed at dc33c35, 23:38 UTC, run 53216835606: upgrade from 00a15f4 and fresh install, 26 conformance tests each. Notes: Sources-Notes.md |

## DD-01

Review round 1 of 3 passed at 3a7fb5b without a blocker. The full GitHub run at the same commit passed with 1,482 tests. Nothing but these notes changed after it.

| Part of DD-01 | Migration | State |
| --- | --- | --- |
| Schema life, with the helpers for marker, policies and grants | 0020 | Built |
| Schema knowledge | 0021 | Built |
| Correction of api.close_run, see below | 0022 | Built |
| Schema health: the versioned tables with their `_current` and `_state` views, reviews, Apple Health tables | 0023 | Built |
| Schema family, the spaces of a signed-in person in the context, and the journal of family rows | 0024 | Built |
| Schemas report, ops and access, ops.config included | 0025 | Built |
| Filing and intake of files in schema source | 0026 | Built |
| Deployment check: grow-only tables, and the health marker as a restricting column | none | Built |
| Restore drill: a rule for every restricting column | none | Built |

The next free number stood here at the end of DD-01. The state table above shows the last one in use. A number below the highest one that was applied is refused. Another thread asks for a number when its branch joins.

### Defect of api.close_run, corrected in 0022

Before, api.close_run tested the coverage with the rights of the caller. Both directions were wrong:

1. A caller that may not see a source with a health marker could record a run as closed although that source was not read.
2. A client with health access always got closed_with_gaps for such a slot, because the report of a health source is not kept in the run.

Now access.run_is_whole answers only yes or no over every source of the account. Its owner is aidar_ctx. It names no source, and the run keeps no trace of a health source. The tests are in ops/db/test/operator.db.test.ts, "with a calendar that belongs to the health record of one person". A client that may not see the source does learn that the slot has gaps. That is wanted: the other answer would be false.

## Tests

All but the Neon line is simulation in a local PostgreSQL 18 container.

| Check | Result |
| --- | --- |
| Projects L1, L2 and L3, full local run | PASSED, 1,404 tests in 54 files |
| Mutation checks: 21 changes of the migrations, one at a time (closing a run, health marker, version views, family roles, sections of a brief, rules, settings, journal, period summaries, source ledger) | 19 were found at once. The other two were both in access.run_is_whole. Two tests were added, and now all 21 are found. |
| Upgrade of a database with rows of the slice, from 0019 to 0026 | PASSED, 234 rows in 44 tables, no row changed |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Full run on GitHub at 3a7fb5b, with the interface tests | PASSED, 1,482 tests |
| Neon test project, a real provider | PASSED at 3a7fb5b by the test environment thread: upgrade from 2a267c3 with 234 rows kept, and fresh install, 25 conformance tests each. The functions of schema api were not called there |

The tests of 0025 were written before its migration, but they ran for the first time after it. The mutation checks stand in for the missing first failure.

The test "an incremental census" in export.db.test.ts failed now and then on GitHub. The cause was in the test: the lower bound of a census is the oldest open transaction of the whole server, also one in the database of another suite. The failure was produced on purpose with such a transaction. The test now waits until these have ended. The rule itself stays: it counts a row twice rather than miss one.

## Decisions and differences of DD-01

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 1 | life.event, life.obligation and the other tables that existed keep their unique keys and get no health_also yet. The role aidar_marker, health_taken, key_row, person_wrote, names, marked_seq, marker_path, life.obligation.case_id and life.event.for_item_id are left out | Order 3a: they come with the first migration of PA-02 |
| 2 | life.external_target has no columns for the answer to a difference at a provider | Row A-65 waits for a decision of the Owner |
| 3 | Every unique business key of a table with a marker ends with ops.marker_key() | Two nulls are never equal, and a hidden row must not show itself by a refused insert |
| 4 | A foreign key to a table that can hold rows lifts forced row security on both tables inside the migration | Slice note 140 |
| 5 | knowledge.memory_entry, search_document, vector and wiki_evidence are treated as rebuilt | They are projections of records that are exported |
| 6 | knowledge.pin is seen by its own account only | A pin orders the lists of one person |
| 7 | The inherited legacy columns of the life tables are left out | They belong to the transfer step |
| 8 | Every table of the data schemas must be named in slice.db.test.ts or tables.db.test.ts. The first test of the latter finds one that is not | A new table cannot come without a denial test. Thread B adds its source tables to one of these lists |
| 9 | A health record has a column as_printed | A date such as "spring 2020" must keep the words of the source |
| 10 | verification_status also takes reported_by_member | A statement of a person is not supported by a source document |
| 11 | family.tax_claim_selections.choice takes use, do_not_use or not_chosen | Rule settled with the architecture track |
| 12 | A reference to a family member or to another versioned record is its identity as text, without a foreign key | Every version of a record shares the identity |
| 13 | An AI client gets no family space | aidar.family.read comes with OP-07 |
| 14 | The unique keys of report.brief end with the marker, and editions that are not canonical are allowed | Decision 3; the earlier editions stay readable |
| 15 | ops.run_log is keyed by run and person | It belongs to the health record, one line for each person |
| 16 | ops.issues has one status column: open, answered, resolved, will_not_fix, closed_unfixed | Two columns could contradict each other |
| 17 | ops.usage_bucket, ops.capability, access.export_request and access.closure_request give the runtime role no right yet | Their steps bring the functions that use them |
| 18 | The views report.expense_summary, trip_summary and vehicle_dashboard, and knowledge.link_suggestion, are not built | They come with the steps that hold their acceptance cases |
| 19 | source.intake.folder_binding_id has an index and no foreign key. source.folder_binding and source.scope_rule are not in DD-01 | Thread B owns these tables. Its migration 0031 adds the foreign key |
| 20 | Policies for the widget are not in ops.config | They come with UX-05 |
| 21 | The restore drill compares restricting columns. Adding withdrawn versions of family rows and missing grants after a restore is not built | DD-05 and DD-06 |

## Logged by the review of DD-01, none of them a blocker

| No. | Point | Needed before |
| --- | --- | --- |
| L1 | Restore drill (drill.ts, restrict): a column whose restored and captured values are equal is skipped before its rule runs. With restored person X, captured person Y and health_also empty in both, X is lost from the marker. Skip health_also only when both marker columns are equal, and test it through restrict | DD-06 |
| L2 | Settled by XO-01. When verified_through is empty, a first completed range that starts after slots_from still moves it, so a run can be closed with earlier days unread (report_coverage, 0019) | XO-01, or a first real mailbox |
| L3 | Settled by XO-01. Only active sources count when a run is closed. An expired, paused or unverified source is ignored. The design must say which sources a run had to read | The first step that sets one of these states |
| L4 | Event mode sees only failures that were reported. A notification that nobody reported does not stop closed | Design limit, noted |
| L5 | Acts that only a person may do are not enforced by row policy: closing an urgent notice, turning a switch of ops.config on again, a decision on a proposal, rows of version and permission history. No route offers these writes to a client today | PA-02 and OP-02 |
| L6 | An editor of a family space can name another workspace as contributor of a row. The write function must bind it to the writer | OP-07 |
| L7 | Settled: the last one by XO-01, the other three by DD-02 in tables.db.test.ts. Four rules are right but have no denial test: add_own_actor on ops.version_history, own_pin, the user-only condition on wiki_authored_section, and the owner_account_id filter in access.run_is_whole | The next step that changes one of them, DD-02 at the latest |

## DD-02

Built from PR 2 at 95040d4: Data Design 07 (Stale edit), 09 (Correcting and withdrawing) and 12 (Version chain and the current row), API contract 05, rows A-89 and N231.

| Part, all in migration 0035 | Tests |
| --- | --- |
| A change of no row names its reason in api.close_exception, api.review_claim and source.weigh: NOT_FOUND, STALE_VERSION with the present values, INVALID with the reason, or DENIED. DENIED is a row that the caller may read and not change. It leaves an audit row without the object | stale-edit.db.test.ts, slice.handler.test.ts |
| A person can give another reason for a line that a person closed. It stays closed since the first time and by the first person. A line that Aidar, the filing or a newer message closed keeps its reason | stale-edit.db.test.ts |
| Column reason of ops.exception for a refused write. Earlier lines stay as they are, with the reason in next_action | stale-edit.db.test.ts |
| A record is replaced in one direction only, in every table with superseded_by, merged_into or duplicate_of. A review, an edition of a report, a kept edition and a line of the daily log have one successor at most, and nothing follows itself | chains.db.test.ts |
| health.refuse_version and health.append_version write the next version of a health record. life.refuse_change and life.write_version do the same for a record that a person entered, with life.record_version | record-versions.db.test.ts |
| The three denial tests of L7, and every append-only table refuses a change | tables.db.test.ts |

No route calls the version functions yet. They come with OP-01 (health) and PA-02 (life). A route asks the refuse function first, then stores the statement and the receipt, and then writes.

| No. | Decision or difference of DD-02 | Reason |
| --- | --- | --- |
| 1 | A chain is locked with a transaction lock on its table and scope, not with FOR UPDATE | The runtime role has no right to update a health row, so it cannot lock one |
| 2 | The guard runs after the statement and a loader can defer it to the end of its transaction | The migration loads rows in the order of the old workbooks. MG-02 puts a fork or a cycle that it finds there on a line with restricted access, and it needs to see all rows of the person |
| 3 | A new row in a table without versions may follow a row that its writer cannot read. Everywhere else the record that is named must be readable | Nothing that stood before can name a new row, so there is no cycle. A caller without the right to read a health record cannot say what replaces it |
| 4 | The first change of a record that has no version yet also writes the version before it, with the action found | Otherwise the earlier value would be lost. Such a row can only come from Aidar itself or from the slice |
| 5 | A correction drops as_printed and assistant_fields of the fields that it changes, and the run of the version before | These say something about the old value |
| 6 | A stale answer about a health record takes its values from the current row. When the latest version is wrong, replaced or without its source, it has the version alone | An earlier value must not come back in an answer |
| 7 | At the right version a claim that is decided already answers INVALID on disposition and no longer STALE_VERSION | Row A-89. The app shows the reason |
| 8 | Family rows have the guard and no function that writes a version | OP-07 brings the routes of the family space |
| 9 | A source that is only revoked closes nothing here. A record of a person is not found while all its sources are revoked, and comes back with any of them | Data Design 08, folder rule 16 |

Review round 1 of DD-02 (at 23f4ebc) found one blocker, B1: a version of a deadline lost its statement, because life.obligation has no column for it. Corrected in migration 0035 with a test. Logged, not built:

| No. | Point of the review | Needed by |
| --- | --- | --- |
| DD02-1 | A deadline cannot be withdrawn: the states of life.obligation do not hold withdrawn (Data Design 09, rules 2 and 3) | PA-02 |
| DD02-2 | life.refuse_change applies folder rule 16 only to tables with evidence_id. A deadline whose event has revoked sources alone answers STALE_VERSION, not NOT_FOUND | PA-02 |
| DD02-3 | ops.guard_exception refuses that a filing or a newer revision sets filed or replaced on a line that a person closed (Data Design 12). It would also refuse a job that empties closed_note of such a line | The step that raises urgent notices from a filing, and DD-04 |
| DD02-4 | health.append_version takes a superseded_by that names a record without a current value. merged_into and superseded_by of health.topic are guarded one by one, not together | OP-01 |

| Check of DD-02 | Result |
| --- | --- |
| Projects L1, L2 and L3, full local run | 1,833 of 1,835 passed. Two new tests counted the locks of the whole server and so saw those of another test file. They now count their own database, and both files passed again |
| Project L4, interface | PASSED, 199 tests |
| Mutation checks: 64 changes of 0020, 0021 and 0035, one at a time | 55 were found at once. Nine tests were added or made stricter, and now all 64 are found |
| Upgrade of a database with rows, from 0034 to 0035 | PASSED, 367 rows in 35 tables, no row changed |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Full GitHub run at 23f4ebc | PASSED |
| Independent review | PASSED in round 2 at 747ec67 |
| Full GitHub run at 747ec67 | PASSED |
| Neon test project | PASSED at 747ec67, run 53089903647 |

## DD-03

Built from PR 2 at 95040d4: Data Design 05 (class P), 14 (treatment rebuilt) and 16 (order 7, rebuild), Technical Architecture RET-08 and POL-03, API contract of GET /series, matrix row BF-PAA-155.

| Part, all in migration 0037 | Tests in generations.db.test.ts |
| --- | --- |
| report.generation: the register that says which generation of a projection is shown. One live generation for each kind and part | The tables, the check before the switch |
| report.rebuild: opens a generation, fills it, checks it and switches, in one transaction. The three steps can also be called one by one | What is in a generation, two at the same time |
| The check before the switch: the number of rows against a count from the side of the sources, and no row that the facts deny. One bad part keeps every part as it was | The check before the switch, 13 tests |
| report.projection_state: as of when, whether something was written since, whether every person is in it, or not available | Who sees a generation, when rights or facts change |
| report.event_index, the first projection: one row per verified event, without its title, and the view event_index_live that a page reads | What is in a generation |
| ops.hold_clock: a write of the workspace waits for a rebuild, so it is never half in a generation | Two at the same time |
| After an isolated restore the index is built twice with the same content, and no business row changes (AT-48, the part of the series) | restore.db.test.ts |

The job of DD-04 calls report.rebuild. UX-02 and PA-05 bring GET /series. Home stays a reading that is not stored (Slice note 7).

| No. | Decision or difference of DD-03 | Reason |
| --- | --- | --- |
| 1 | The records of each person stand in a part with the marker of that person, and nobody has a part too. A part without records is written as well | The policies of the tables then keep a count with health records from a caller without that right. A missing part can be told from an empty one. report.projection_history has one row for each part, with scope key workspace and the marker, in place of one scope key for each set of rights |
| 2 | The builder writes the parts that it may read and write, and leaves the others | A rebuild by an AI client without health must not empty the part of a person |
| 3 | Nothing that was built under an earlier epoch is shown | TA POL-03. After a change of rights the page says not built until the rebuild |
| 4 | A generation that was built before a later write is refused with changed. A newer one that is live already refuses it with older | Only possible when the steps run in several transactions |
| 5 | The number goes on after the highest one of the register and the history | The history is exported and restored, the register is not |
| 6 | Verified means: not withdrawn, and with one source that is available at least. A source that is revoked or not verified does not count | API contract: built from verified events only. Data Design 08, folder rule 16 |
| 7 | The day is the one in the zone of the event, or the day it is due. Without either it is empty. A zone that cannot be read falls back to that of the workspace | A guessed day is a wrong result. One unreadable zone must not stop every rebuild |
| 8 | A gap in the sources does not stop the switch. It is kept as coverage_complete in the history | The page shows the gap. Without a switch it would show older numbers as well |
| 9 | The view leaves out an event that was withdrawn, whose marker changed, or that has no available source any more (review B1) | This must not wait for a rebuild. A sweep that finds a folder gone changes neither the grant epoch nor the change number |
| 10 | A tripwire test fails when life.event gets health_also | PA-02 brings that column. The index must then take both (L124) |

| No. | Logged, not built | Needed by |
| --- | --- | --- |
| DD03-1 | Generations that are no longer shown stay in the database: about 6 MB for each rebuild of 20,000 events. Settled with DD-04: the daily run removes them | DD-04 |
| DD03-2 | A rebuild of 20,000 events takes 1.9 seconds here, and it holds writes of the workspace back for that time. To be measured on Neon before live data | MG-02 |
| DD03-3 (review L1) | The rows of report.event_index and its history ask for report.read only, so a client without life.read could read IDs, kinds, dates and counts from the table, but not from the view. No route reads the table | The first route that reads the table |
| DD03-4 (review L2) | A sweep writes no audit row, so behind stays false after it and ops.hold_clock does not hold it back. A file that is found again is missing in the index until the next rebuild, and the page does not say so | UX-02 |
| DD03-5 (review L3) | The three steps called one by one by principals with different rights switch only the parts of the last one. report.rebuild does not have this | Before a caller uses the steps one by one |
| DD03-6 (review L4) | The number of sources is stored, so it still counts a source that was revoked later | UX-02 |
| DD03-7 (review L5) | An event that rests only on a statement of a person counts as verified here. A view of verified events only has to name such a row stated_only, for which it needs the kind of the source | PA-05 |

| Check of DD-03 | Result |
| --- | --- |
| Mutation checks: 48 changes of 0037, one at a time | 35 were found at once. Six tests were added or made stricter, and now 43 are found. The other five remove a second defence behind a policy or a right that no scope gives alone, so they change no answer |
| Projects L1, L2 and L3, full local run | All 1,884 tests passed. The run also reported one error outside a test: a connection that slice.handler.test.ts ends on purpose was still at work. The simulator of the database service now handles that event, and the file passed three times after it |
| Upgrade of a database with rows, from 0035 to 0037 | PASSED, 367 rows in 35 tables. The only difference is the two new lines of the register of tables |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Review round 1 and GitHub full run at addcd53 | Tests PASSED, 2,083 of 2,083 with L4. Review NOT PASSED on B1, corrected with a test that failed before |
| Review round 2 and GitHub full run of the correction | PASSED at d93466c |
| Neon test project | PASSED at d93466c, run 53092191924 |

## DD-04

Built from PR 2 at 6c7f97d: Data Design 04 (aidar_eraser), 06 (What a closure does), 07 (What the daily run removes, Generations of a projection), 13 rule 10 and 14, API contract 05D, Technical Architecture JOB-01 and JOB-02, index rows A-30, A-88 and A-92, log N233 to N235, N253 and N255.

| Part | Migration | Tests |
| --- | --- | --- |
| Role aidar_eraser. It owns access.erase_workspace and ops.expire_rows and nothing else, and reads keys and references only | 0002 of the project default owner, and the bootstrap | bootstrap.db.test.ts |
| The register says for each table whether its rows go with a closure, or why they stay. access.erase_workspace deletes at most 1,000 rows in a call, in the order that the foreign keys give | 0040 | erase.db.test.ts |
| The request of a closure, its cancellation for 14 days, the right of the job from the request alone, the first part that ends every credential and hands over the family spaces | 0041 | closure.db.test.ts, closure.handler.test.ts |
| A job that fails: five tries in a row, then once a day when it recurs, or over when it runs once. A person gets one line, which closes by itself when the job ran | 0042 | queue.db.test.ts |
| What the daily run removes, from one list. The policies of aidar_eraser are made from the same list | 0043 | daily-run.db.test.ts |
| The job that builds the projections of a workspace again, with its limits | 0044 | rebuild-job.db.test.ts |
| One run of the schedule: the daily run in the first hour, projections, closures, and then the folders with what is left of 40 requests | none | run.unit.test.ts, run.handler.test.ts |
| The release check names a closure that has waited for more than two days. It is a notice and stops no release | 0043 | daily-run.db.test.ts |
| After a restore a closure that had begun is done again, and any other open request waits its 14 days again | none | closure-restore.db.test.ts |

Upgrade: the project default owner runs `add-eraser` of ops/db/src/cli.ts before the first migration of DD-04. A new database needs only `bootstrap`, `migrate` and `check` as before. A later table calls ops.register_table, which gives the eraser its rights. A table that the daily run has to empty adds a line to ops.expiry_rules and to ops/db/src/expiry.ts.

| No. | Decision or difference of DD-04 | Reason |
| --- | --- | --- |
| 1 | The job of a closure holds the ID of its request in object_id, not in its scope | The column exists, and the queue compares it without reading the scope |
| 2 | The waiting time after a failure has no random part, which JOB-02 mentions | At most nine jobs run in an hour, one after the other |
| 3 | aidar_ctx can add a line of the kind job_failed to ops.exception and the rebuild job of a workspace to ops.job. Data Design 04 does not name these two rights. Each has a policy that admits only this kind | No handler is there any more when a lease was lost. A workspace is made before anybody has a context in it |
| 4 | The rebuild job has the rights that its owner has when it runs, in place of a stored list | A list would be out of date after the next grant |
| 5 | A change of the grant epoch makes the rebuild due, because the job keeps the epoch of its last claim | A trigger on the change would wait for the lock that a rebuild holds |
| 6 | A claim gives out at most two rebuild jobs. While a folder waits, closures and projections together have at most 12 requests of a run | Folders of the sources must not stand still behind them |
| 7 | One run of the daily removal takes at most 1,000 rows of a table and 50,000 rows of a projection | The limit of a statement is 8 seconds. 50,000 rows took 0.5 to 0.8 seconds here |
| 8 | A line of the kind job_failed is in Activity, and no bucket of Home counts it | Data Design 12 names the buckets, and this kind is in none |
| 9 | When an identity signs in again after the closure it gets a new account and an empty workspace | Data Design 06. The identities are deleted with the first part |
| 10 | Receipts and audit rows are never removed by the daily run | The Owner has not set a period (DD-O2) |
| 11 | The daily run ends an upload whose time is over and empties its address through source.expire_uploads of aidar_ctx. Its row leaves 30 days after its end | aidar_ctx has this right since KD-02, so the eraser needs no right to write |

| No. | Logged, not built | Needed by |
| --- | --- | --- |
| DD04-1 | While closures or projections run beside folders, a sweep has fewer requests. A folder with a very long way up can then be marked as not listed until the next hour | If it is seen in use |
| DD04-2 | The tombstone of access.identity keeps issuer and subject after a closure, because they are its key. The page of the closure should say that an identifier stays | Before public registration opens |
| DD04-3 | Memberships and grants that a closed account had in other workspaces stay as rows. They give nothing, because the account is closed | DD-06 |
| DD04-4 | A function that lets somebody join a family space must refuse a space whose ended_with is set | OP-07 |
| DD04-5 | ops.outbox has one consumer, the rebuild job. A row about a person whom the owner may not write stays pending | PA-05 |
| DD04-6 | The notice of a closure on every page, and the page that asks for it | DD-05, thread C |
| DD04-7 | The restore drill does the closures. The cross-check with the journal and the kit itself are not built | DD-06 |
| DD04-8 | Review L1: a closure that was requested before the copy and cancelled after it comes back as requested, and the workspace is deleted when its new waiting time has passed without another cancellation. resumeClosures of drill.ts has to cancel what the capture shows as cancelled, and keep the new waiting time for the case without a capture | DD-06, before any restore kit exists. Data loss if it is carried over |
| DD04-9 | Review L2: a claim takes the two rebuild jobs that have waited longest. A workspace whose rights changed can stand behind idle ones, and shows nothing of the projection until then | Before a route reads report.event_index_live, and before there are many workspaces |
| DD04-10 | Review L3: a build that stopped is removed after six hours. Data Design 07 said one day until row A-93 took the six hours over | Settled |
| DD04-11 | Review L4: access.leave_families counts an access as ended when its valid_to has passed. Nothing writes valid_to yet | OP-07 |
| DD04-12 | One of 20 local runs of api.expire_rows over 50,000 rows took 4,888 ms, the others 0.4 to 1 second. Nobody could repeat it, and the cause is unknown. A run that meets the limit of 8 seconds removes nothing and is tried again in the next day's run | If it is seen again |

| Check of DD-04 | Result |
| --- | --- |
| Projects L1, L2 and L3, full local run | PASSED, 2,168 tests, after the join with KD-02 |
| Project L4, interface | PASSED, 199 tests, before the last merge. Nothing in apps/web changed after it |
| Mutation checks: 100 changes of 0040 to 0044, the schedule and the restore, one at a time | 99 found, 17 of them after tests were added. One changes nothing: erasing_tenant asks for a job, and a person gets no route of a job in the first place |
| Upgrade of a database with rows, from 0039 to 0044 | PASSED, 370 rows in 35 tables. The differences are the new column of the register of tables and one rebuild job for each workspace |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Independent review, round 1 of 3 | PASSED at c053d13, 1 January 2027, no blocker. L1 to L4 are DD04-8 to DD04-11 |
| Full GitHub run | PASSED at c053d13, 06:25 UTC on 1 January 2027 |
| Neon test project | PASSED at c053d13, run 53102752820, 06:51 UTC on 1 January 2027. Upgrade from f9bbe61 with add-eraser first: 265 rows unchanged, one rebuild job for each of 5 workspaces. Fresh install. api.expire_rows took 372 to 430 ms for 50,000 rows, the limit is 8,000 ms. The other functions of 0040 to 0044 were applied there and not called |
| Real providers, unattended runs, physical devices | NOT_RUN |

## PA-04

Built from PR 2 at ce305515: Data Design 09 (An amount that waits for a person), 12 (Daily Log), 17 (report.daily_log), API contract 05A (GET /daily-log, GET /activity, POST /events/{id}/waiting-amounts) and 05B (GET /home, PATCH /settings), DD-O2, index rows A-22, A-75 and A-96 as far as they concern the log. Plan: one entry for each business change, corrections append, no held amount without a line, every line can be answered.

| Part | Migration | Tests |
| --- | --- | --- |
| The words of certainty, and report.log_change, the one writer of report.daily_log | 0045 | daily-log.db.test.ts |
| Which amount stands, which waits, the question, the answer of the person, HELD with reason and resend | 0046 | amounts.db.test.ts, slice.handler.test.ts |
| GET /daily-log: the entries of a day, the six outcomes of the evening, the counts of Home that were kept | 0047 | daily-log.db.test.ts |
| The last visit for each kind of device, what changed since then, the counts and the log of today on Home | 0048 | last-visit.db.test.ts |
| GET /activity: runs, exceptions, receipts, audit | 0049 | activity.db.test.ts |
| A word in en and zh-CN for each value that a function writes into a run, an exception, a receipt or an audit row | none | words.db.test.ts reads the functions and fails for a value without a word |
| A request does not compile its plans. Home took 340 ms and takes 46, the Daily Log 340 and takes 30 (local database, day of FX-DAY-0212) | 0049 | context.db.test.ts |

| No. | Decision or difference of PA-04: an amount that waits | Reason |
| --- | --- | --- |
| 1 | One mail is one source, however often it is read: connection and message reference. source_revision only counts readings | Otherwise a second reading of one mail would compete with the first one by time |
| 2 | A message that was known before and is read again with the same figure is unchanged, also after the decision. With another figure it waits with the reason other_amount_in_message, and a time does not settle that | Only a person can say which reading is right |
| 3 | A message that names the standing amount is support. After a decision or a correction a message without another figure leaves a line that the person closes, and no row that waits | There is nothing to choose between |
| 4 | When the source of the standing amount is withdrawn, the latest usable amount stands. An amount that a person turned down never comes back by itself | Data Design 09 names the quote that was taken last and not what follows its end |
| 5 | The time of the choice of a person counts as the time of the amount that was chosen | A later mail still wins, an older one does not |
| 6 | A question belongs to one message and one renewal. One line stands for two renewals of one message when neither fits one event | The message is all that is known then |
| 7 | A file has no time of its own. It counts with the time at which Aidar saw it, and as not later than that | The time of a file is the time of its last change, not of its offer |
| 8 | Lines of the kinds refused_write and held_message from before this step stay as they are | They have an answer already: close |

| No. | Decision or difference of PA-04: Daily Log and Home | Reason |
| --- | --- | --- |
| 9 | certainty: said or decided in Aidar is stated, read from a source is evidenced, told through an AI client is reported | Data Design 17. Old rows are changed by 0045: verified becomes stated or evidenced, by who wrote it |
| 10 | occurred_at is the time of the source, or empty. business_date is the local day on which Aidar learned of it | The day of the log has to stay the same for ever |
| 11 | An entry whose sources are all withdrawn is not listed. An entry of an event that was withdrawn is listed with that note and not counted | DD-O2, LOG-02 |
| 12 | Claims and knowledge edges are listed as review | The five kinds of the contract name no other |
| 13 | An open item whose only active reminder is on a later day counts as deferred | PA-02 brings more ways to put off an item and may make this sharper |
| 14 | The six outcomes are given for today only. total and outcomes are of the whole day, also when a kind is asked for | The state of an item on an earlier day is not stored |
| 15 | GET /home writes nothing. PATCH /settings moves the last visit to the instant of the Home that was shown, never back, and keeps the counts when they differ from the ones before | A reading must not change what the next reading shows |
| 16 | The last visit is kept for each account and kind of device. GET /home takes device_class, and without it the latest of all kinds counts | Two devices must not hide news from each other. The parameter is an addition to 05B |
| 17 | Kept counts are given back only to the same account with the same rights to health | The figures would tell what was hidden |
| 18 | The own decisions of the person are no news, what a client of theirs recorded is | HOME-03 |
| 19 | PATCH /settings writes no audit row. Its receipt is left out of Activity when it only moved the last visit | It would be one row for each look at Home |
| 20 | record_id of a change can be null, and each item of an outcome carries next_action | A knowledge edge has no page of its own. The phone needs a right link |

| No. | Decision or difference of PA-04: Activity | Reason |
| --- | --- | --- |
| 21 | A run that belongs to another person is not in the list. One without an owner is | A run of a client says what its person has connected |
| 22 | A run of an external reader that was never closed is partial as soon as its day is over, with an empty end | Nobody can say that it was whole. Stored as running |
| 23 | Figures are sums over folders. Pages of a provider are left out | They say nothing to a person |
| 24 | Unattended counts complete scheduled passes in a row for each kind within 35 days. A run that still goes on neither counts nor breaks the row | REL-05 asks for three |
| 25 | until is the last local day shown. Runs go by the day of their slot, exceptions by first seen, receipts and audit by their time | One meaning for all four groups |
| 26 | Signing in and out, clients, tokens, writers and refused routes are shown only to their person | The other members have no use for them |
| 27 | token_issued is left out | A client renews its token every hour |
| 28 | The reason of an audit row is given when something was held or refused, or a client was revoked | In the other cases the action says it |
| 29 | An audit row about a source, event, claim or exception that was withdrawn is kept and not shown | DD-O2 |

| No. | Logged, not built | Needed by |
| --- | --- | --- |
| PA04-1 | An audit row of a client names the account and not the grant, so Activity cannot say which client it was | Next version, with a column on ops.audit_event |
| PA04-2 | A sweep of a drive has no owner, so another member of the workspace sees that it ran and its figures | Before a second person uses a workspace |
| PA04-3 | The filters, markers and the items that were not eligible of a run (UX 21.4) are not in the contract | Next version |
| PA04-4 | The list of runs for each client over several days (N108) | KD-09 |
| PA04-5 | The entries brief, changes.since_brief and the Watch of the evening on Home | PA-03, thread B |
| PA04-6 | The group completed of the outcomes needs an entry of the log when an item is closed. Closing an item is PA-02 | PA-02 |
| PA04-7 | Activity puts all receipts or audit rows of a workspace in order before it takes a page: 66 and 94 ms with 100,000 rows each. In the other form one plan took more than 8 seconds while the table had no statistics | When a workspace holds more than 500,000 rows |
| PA04-8 | With 50,000 entries of the log and 144 a day Home takes 320 ms and the Daily Log 290 | If such days are seen in use |
| PA04-9 | Review, L1: while the source of an amount is out of scope, another amount can stand without a question, and it still stands when the source returns. Settled in Data Design 09, rule 7: the amount keeps its place and is withheld | Done in PA-02 part B (D79 of Phone-Health-Notes.md) |
| PA04-10 | Review, L2: Activity shows every member of a workspace the receipts and audit rows of an account closure and the refused writes of another member's client | Before a second person uses a workspace, with PA04-2 |
| PA04-11 | Review, L3: an entry written before a Home was read and committed after it is older than the visit which that Home sets, so since_last_visit never lists it. It stays in the Daily Log | Next version |

| Check of PA-04 | Result |
| --- | --- |
| Related tests during the step | PASSED |
| Upgrade of a database with rows, from 0044 to 0049 | PASSED, 373 rows in 35 tables. The differences are the words of certainty and the new empty columns of life.event_evidence |
| Mutation checks | 73 deliberate errors in the migrations 0045 to 0049, one at a time. 46 were found by the tests as they were. New and extended cases and the marker tests found 24 more. 3 are left: the words of certainty of old rows are seen only in the upgrade check, and two have no effect on a result (an active reminder of today is never in the group deferred, and the row policy of ops.config repeats the condition on the account) |
| Projects L1, L2 and L3, full local run | PASSED, 2,302 of 2,302, 16:08 UTC on 1 January 2027 |
| Project L4, interface | PASSED, 199 tests |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Independent review | PASSED in round 1 of 3 at 522c30c, 16:24 UTC on 1 January 2027, no blocking finding. 900 random histories of amounts ran without a violation |
| Full GitHub run | PASSED at 522c30c |
| Neon test project | PASSED at 1343487, run 53166511154, 16:35 UTC on 1 January 2027. Upgrade from c053d13 with 270 rows in 53 tables, and fresh install, 26 conformance tests each. api.expire_rows took 387 to 428 ms for 50,000 rows. The functions of 0045 to 0050 are installed there and were not called |
| GitHub at 1343487, all steps joined | FAILED by chance: two tests took the first line of a list whose lines all have one time, because the test clock stands still, and a helper waited for one loading mark where a page shows two. The service and the pages were right. Corrected in the tests in the commit after it |
| Real providers, unattended runs, physical devices | NOT_RUN |

## PA-02

Built from PR 2 at ce305515. The step is several times as large as the ones before it, so it is delivered in four parts. The split was fixed on 2027-01-01, before the first review, and agreed with the coordinator. Each part has its own pull request, one full run and at most three review rounds. No part is renamed or split again, and the review of a later part also covers what it changes in an earlier one.

| Part | What it brings | Acceptance sentences of the plan row that it answers |
| --- | --- | --- |
| A Open items | Roles aidar_marker and aidar_closer, order 3a of Data Design 16, ops.mark_health and its route, GET /tasks, GET /tasks/{id}, the state of an open item, repetition, two deadlines of one case, a later document that joins | An open item can be done, cancelled and opened again. A verified repeating item goes on. Marking a case for health hides every row that holds its words. Two deadlines of one case each have a task of their own. A later document joins only the same policy |
| B Records and cases (built by thread C) | POST /records and /records/similar, facts that a person states, correcting and withdrawing, one vehicle history for each purchase, closing and reopening a case, its experience | An entered record never doubles one that exists, and can be corrected and withdrawn. A fact that a person stated is marked so and enters no verified total. A case is closed with its outcome by a person only |
| C Proposals | GET /proposals and the decisions, lists, retry, entries and rules said in an AI client, the three switches, what counted at once | No effect leaves without an approval. A paused or uncertain effect is pending, a failed one a processing failure, neither repeated. A decision binds one revision, a list reports a result per item, a retry needs a check. With every switch off nothing counts before a person confirms it |
| D Calendar and notices | A calendar or task change, the difference between Aidar and a provider, GET /agenda with overlaps, urgent notices and their closing | A corrected appointment stays one appointment. An urgent notice stands first, counts once and is closed only by a person. An affected vehicle keeps its notice until it is repaired. The counts of FX-DAY-0212 and FX-HOME-0412 come out as published |

The contract of all parts comes first, in commits of its own, because the phone track builds on it. A route answers as not built until its service is there.

| No. | Decision or difference of PA-02: the contract | Reason |
| --- | --- | --- |
| 1 | GET /tasks has the parameter group, and GET /tasks/{id} opens one item with its steps and versions | The five filters of UX 16.3 and the page of one item. 05A names one route without them |
| 2 | One operation for the next version of an open item, with the action as the first field | Each action has other fields. A wrong mix is refused before the database is asked |
| 3 | GET /proposals has the parameter group, and GET /proposals/{id} opens one. said is a part of waiting | UX 16.2 and 16.4. The detail is too large for 50 rows |
| 4 | A page shows the fields of any kind as a list of names and typed values. A correction sends the typed fields of its kind | One page serves 16 kinds of record, and the contract still refuses a field of another kind |
| 5 | The category of a membership is free text | VOC-21 takes its eight values from the register at the transfer. They are not guessed |
| 6 | The message of a refusal is one of the keys code.* in the schema | The list of all message keys stood in the answer of every tool, 7 KB each, and an AI client can load it into its context |
| 7 | What counted at once is the group counted_at_once of GET /activity, with the parameter client. GET /clients gives the number | The list is long and belongs to one client. The page of the switches needs the number only |
| 8 | GET /records/{kind}/{id} is added | A correction needs the present values and the version, and 05C names no reading for a record without an event of its own |
| 9 | A record of health is no kind of POST /records, and the schema refuses it | POST /health/{subject}/records takes it (stage 4). concerns_health_of stays possible on every kind here |
| 10 | The page of a case, a difference and an urgent notice are optional parts of GET /events/{id}. The tool get_event does not have them | They stand on the page of the record, and only a person answers them. Left out means that there is none |
| 11 | GET /agenda says for each day whether the readings cover it, and answers at most 31 days and 200 entries | A day without a reading is never called free. A longer range says that there is more |
| 12 | GET /session names the providers of the account in sign_in_with, optional until the service fills it | Row N296 of PR 2. No identifier and no address |
| 13 | A service is a value of its own in a list of fields: service with its code | A code such as SVC-06 is no fixed word and has a name in both languages |
| 14 | A record to choose from names the field that takes it | An entry can have two fields that hold a record |
| 15 | In missing, target is the calendar or the list and record is the entry or open item that an approval has to name | Data Design 09 calls both target. The page has to ask two different questions |
| 16 | An open item says through which client it was said, and has the step confirm | A date and an open item can count at once (Data Design 09, rule 12), and every reader has to show it |
| 17 | A fact and a note in counted_at_once carry the record kind edge. POST /edges/{id}/decisions of 05D confirms, corrects and withdraws them | 05C and 05D. No such row exists before memory_propose (KD-09) |

### PA-02 part A

| Migration | What it brings |
| --- | --- |
| 0056 | The columns of a marker that is set later: health_also for a second person, health_taken, the names of a revision. Every policy asks for the right to every person of the row |
| 0057 | The register that says for each table how a marker reaches it. ops.take_marker for new rows, ops.mark_health and ops.clear_health for rows that exist, with the role aidar_marker, and the marker lock of a workspace |
| 0058 | A record about two persons in the functions that exist |
| 0059 | The end of a source: its three functions move to the role aidar_closer, and aidar_ctx loses the rights that it needed for them |
| 0060 | The open item: reminders, versions, repetition, its end and its return, two items for one task, a later document that joins |
| 0061 | The routes: the list and the page of an item, the change of an item, the health marker of a record, the providers of the account in its session |

| No. | Decision or difference of PA-02 part A: marker and sources | Reason |
| --- | --- | --- |
| 18 | Setting or clearing a marker is a version of the record with the action classified, and no line in the Daily Log | It changes who reads the record and nothing that it says |
| 19 | The step that sets a marker takes the lock of the workspace alone: POST health-marker, and POST versions of an item, which can put it into a marked case | Two steps that run at once could leave a row that names a marked one without the marker |
| 20 | Setting a marker for another person than the one that stands replaces it when the person who asks has chosen it on the page (the route). A report or a job adds and never replaces | Data Design 05. Only a person can say that the first answer was wrong |
| 21 | left names up to 50 rows that still carry the marker after a clearing, with their real words, and unwritten names approved changes whose text a provider does not have yet | Only somebody who holds the rights for that person gets this answer, and has to choose by the words. They are read for each answer and never kept in the receipt |
| 22 | A clearing with rows is done for all of them or for none. A row that another of them still names waits for that one | A half cleared case would show a part of its words |
| 23 | The standing item for changes that wait to be written cannot be marked | It is one row for the workspace and says nothing about anybody |
| 24 | A revoked account ends nothing that it gave. Only a source that is suppressed is final | Row A-85 |

| No. | Decision or difference of PA-02 part A: open items | Reason |
| --- | --- | --- |
| 25 | The next item comes one step after the due date, or after the day it was done. A month without that day takes its last one, and the first day holds again after it | State of an open item, rule 6 |
| 26 | The next item is made at the same time as the done, and is taken back by the reopening as long as nobody has changed it | The same |
| 27 | A cancellation of an item that repeats asks whether it is for this date or for all. For all neither next_item nor no_next_item is filled | There is no next one to explain |
| 28 | The same repetition, said by the person, is a change as long as only a document said it | A repetition counts from the word of a person or a document, and the page says from which |
| 29 | A change that says what stands already is answered with the present version and writes none | A second tap must not make a version |
| 30 | All checks of a correction come before the first write | A refusal leaves nothing behind |
| 31 | The text, the type, the date, the amount, the repetition and the case of an item with a record of its own are corrected on that record. Priority and waiting stay with the item | State of an open item, rule 3 |
| 32 | health is no type that a person gives to an item or takes from it. The marker says it | The type would show what the marker hides |
| 33 | A new text that is like the text of another open item is answered with that item once. similar_seen goes on | Records that a person enters, rule 2 |
| 34 | The page of a withdrawn item stays readable, and the item is in no list, count, search or brief | A link in the Daily Log still opens something |
| 35 | An appointment leaves the list with its end. Another date that has passed stays 30 days as lapsed | Nobody said that it is done |
| 36 | Priority: high, medium, none, low. An item without a priority stands before a low one | Low was said by somebody, none was not |
| 37 | The cursor names the last row of the page. When that row is gone the answer is STALE_CURSOR | A row that was closed in between moves no other one out of the pages |
| 38 | The reasons and notes of a marked item are not on its page outside Health | They are words of the person about the health of somebody |
| 39 | sign_in_with names google and microsoft. Another provider is left out | The contract has these two |
| 40 | When every source of an open item is gone, its title, its amount, the other party and every other text of the source are withheld in every reading, unless a person entered, approved or corrected it. The item, its type, its date and its place in the counts stay. Every reading takes the words from life.item_words | Data Design 08, folder rule 16, and row N308 of PR 2. A date does not go away with a file |
| 41 | A priority, a waiting state, a marker or a joining that a person gave is no correction of the words. Whom a person said that the item waits for, and the reason a person gave, are words of that person and stay | The same |
| 42 | An entry with sources of which none is left is in no list and no count, and no reminder or agenda of Home names it. Its page stays, without its words | The same |
| 43 | Taking over an item and becoming the next one are versions with the action joined | They are no correction by the person |
| 44 | A bill is done by the word of the person. An invoice that the person issued needs its settlement | Row N308 of PR 2, point 10 |

| No. | Logged, not built | Needed by |
| --- | --- | --- |
| PA02-1 | A refusal with CONFLICT_KEY and a receipt without an object carry only the first person of a source about two | Next version |
| PA02-2 | The four tables of ops that hold identifiers rely on their writer for the first person. record_state names the first person only, and a part of the brief for the second person that names such a record is refused | Before a second person uses a workspace |
| PA02-3 | A part of a pair stays marked when no record needs it any more | Next version |
| PA02-4 | A new fact between two ends with different markers is refused, although marking later can give both | KD-09 |
| PA02-5 | report.projection has no reader. The first one has to compare built_from with marked_seq | KD-05 |
| PA02-6 | The search document of an open item | KD-05 |
| PA02-7 | replace_item leaves the case behind when the markers do not fit, and says so nowhere | Part D |
| PA02-8 | The other date of a joined source beside the date of a person is not shown as a difference yet | Part D |
| PA02-9 | The repetition of an item that belongs to a document cannot be stated by the person. Settled by PR 2: the person can state it, which writes a version of the item and changes nothing in the event | Done in part B (D80 of Phone-Health-Notes.md) |
| PA02-10 | record_event raises row_version of an item to pending_approval without a version of its own. The page shows it with the next one as found | Next version |
| PA02-12 | INVALID with still_named says only that another record carries the person. Settled by PR 2: it stays so | None |
| PA02-13 | Cancelling the whole series leaves an existing next item as it is | Next version |
| PA02-14 | Another day for an item with a time takes the time away, because the form has a day only | Next version |
| PA02-15 | unwritten names the changes of the record itself and not those of the entries of a marked case | Part D |
| PA02-16 | A statement of a person can be left without a record in a rare race of two reopenings | Next version |
| PA02-17 | Reminders on a case | Part B |
| PA02-18 | access.job_listed reads two tables of all workspaces. Settled by PR 2: the table of Data Design 04, rule 5, has the row | None |
| PA02-19 | In the history of an item whose words are withheld, whom it waits for is withheld also in a version that the person wrote. The row above shows it | Next version |
| PA02-20 | Settled by part C (decision 63). api.open_original writes no audit row. API 05 and TA SAFE-02 ask for one row for each opening and each refusal, before the redirect (choice 31 of Slice-Notes.md left it for later, and row N314 of PR 2 asks for the same on the folder of the Inbox) | Part C, in any case before live data |
| PA02-21 | Marking the open item of a repeating series for health leaves the earlier done items readable without health rights, with the same title. A mark never goes from a row to what it points to. The page that marks could offer the earlier items (review R2-1) | Before a second person uses a workspace |
| PA02-22 | A repetition is at most every 99 in the contracts and every 1000 in the database. Nothing stores more than 99 today (review R2-2) | Before a step takes a repetition from a document |
| PA02-23 | Removing a Drive folder leaves an open upload in it until it expires (review R2-3, closer.db.test.ts) | KD-02, next version |

| Check of PA-02 part A | Result |
| --- | --- |
| Related tests during the step | PASSED |
| Mutation checks | 83 deliberate errors in the migrations 0056 to 0061, one at a time. 66 were found by the tests as they were, and new cases found 15 more. 2 are left without an effect on a result: a condition that another one repeated, which is gone, and a guard in life.item_row for the amount of a withheld item, which begins to matter with the change of PA04-9. One of the new tests found an error by chance, because it took the first of several lines of one time. It was corrected and its checks repeated |
| Upgrade of a database with rows, from 0055 to 0061 | PASSED, 375 rows in 35 tables, 20:52 UTC on 1 January 2027. The differences are the new empty columns |
| Bootstrap once more after every migration, as in an upgrade | FAILED at first, found by thread B: the check still expected the three functions of aidar_closer with aidar_ctx. Corrected, with a test |
| Projects L1, L2 and L3, full local run | PASSED, 2,998 of 2,998 (645, 1,915 and 438), 20:53 UTC on 1 January 2027 |
| Project L4, interface | PASSED, 311 tests, 20:57 UTC |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Time on the local database with 300 open items, half of them without a source | 50 rows of GET /tasks in 120 to 180 ms, GET /home in 375 ms, GET /daily-log in 365 to 440 ms |
| Full GitHub run | PASSED at ba89bdd, 21:07 UTC on 1 January 2027. At the corrected head 7ab4663 the first try FAILED with 1 of 3,311 tests, 21:33 UTC, and the second try of the same commit PASSED with 3,311 of 3,311, 21:46 UTC |
| The test that failed by chance | It looked for three digits of a withheld amount in the whole answer, and a random ID held them. The product was right. It and one more test now look at the answer without its IDs, 16 of 16 PASSED |
| Independent review, round 1 by ChatGPT, 21:18 UTC | NOT PASSED, one blocker. The record names GPT-6.1 Sol, as shown by its environment. The reasoning effort was not visible to it. It ran none of the projects L1 to L4 and names the files that it did not read in full |
| The blocker, confirmed by a test that failed first | The release before let an open item name the event of a case. The upgrade left the first one there and put a later one beside the event, so neither named its case, and a date could not be corrected. Now every item of a case names the case after the upgrade. Without the row of its case it stands beside the event. No function of the release before wrote such a row, so only a row made another way could be affected |
| Independent review, round 2 by Sonnet, 21:59 UTC | PASSED at 2dd30e2, no blocking finding. It read the files that round 1 did not read in full, ran 3,311 of 3,311 tests, and searched 448 readings after 844 random steps for a word of a hidden item. Three points logged: PA02-21 to PA02-23 |
| Joined with the pages of tasks and dates (pull request 24 at 5bc49b0, passed in round 3 of 3) | Three lines of the pages know the state of a withdrawn item. The other changes of thread C for this service come with PA-01 |
| Upgrade with the rows of the synthetic slice, by the test environment thread, 22:14 UTC | FAILED. 0060 gave no reminder the day it is for, because it read access.tenant under forced row security, where the migrating role sees no row. 0056 read life.contract in the same way for the invoices. A new installation is right, and so is every row made after the upgrade. The own upgrade check above had listed the empty columns as new ones and did not ask why they were empty |
| Correction 0063 | Two new cases of upgrade.db.test.ts FAILED before it and PASSED with it. Every other statement of 0020 to 0062 that fills rows was read for the same fault: none |
| Joined at 7484d31 with 0063 | Full GitHub run PASSED, 22:27 UTC. Round 3 of 3 by Sonnet PASSED, review 6586432543 of pull request 32. Two points logged: an amount that one of two open items of a case keeps (part B), and a wording |
| Neon test project, 22:25 UTC | PASSED at 7484d31: upgrade from b39f285 with 275 rows in 58 tables kept, fresh install, 26 conformance tests each, and 5 cases with many rows. Not covered there: an item of a case, a second item of one event, and an invoice of a health contract |
| Real providers, unattended runs, physical devices | NOT_RUN |

### PA-02 part C

Migrations 0070 to 0074 (0078 to 0082 until XO-05 had joined; the request of round 1 names the older numbers). Built from PR 2 at b43e0a1. It holds the pages of proposals of thread C (pull request 24 up to 5644208, passed in round 2 of 3).

| No. | Decision or difference of PA-02 part C: reading and deciding | Reason |
| --- | --- | --- |
| 45 | The stage of a proposal and of each change in it is read each time from the latest attempt and its latest check. Home, GET /proposals and the page of one use the same function | One reading, so a count and a page cannot disagree |
| 46 | A receipt of a provider alone never makes a change verified. Only a later check that found the value does | Data Design 09, Carrying out an approved change |
| 47 | A revision keeps the persons of the marker under which its words were written (made_under). After a marking an approved change of an earlier revision is not handed out, and the person approves again | Words that were written before the marker would otherwise leave after it |
| 48 | A failed write can be tried again only when a later check found nothing. A check is asked for once, and again after 30 days without an answer | No effect is repeated without a check |
| 49 | A correction or a withdrawal of a record ends the changes of it that wait, in the same transaction, by a trigger on the versions | Every way to change a record has it, also one of a later step |
| 50 | The approval of an entry or of a change calls the function of the page where a person enters or changes the same thing. The functions for records other than an open item are those of part B. Since the join of part B the tests run with them (ops/db/test/decided-records.db.test.ts) | There is one way from a proposal to a record |
| 51 | A record that changed since the revision was made is out of date only when a field changed that the change carries | Another correction of the same record stops nothing |
| 52 | Nobody can approve a calendar or task change yet: the decision is offered with part D. capability_blocked of a rule is answered as INVALID with not_allowed | Its targets, its picks and what the provider gets come with part D |

| No. | Decision or difference of PA-02 part C: said in an AI client | Reason |
| --- | --- | --- |
| 53 | The function for the tool propose_entry is there and tested. The tool, its scope, the limit of 50 a day and the check of about_health come with KD-09 | Plan row KD-09 |
| 54 | The fixed word lists are packages/contracts/src/entry-words.ts, and those of health stay in health-words.ts. The caller sends what they found. When it sends nothing, the entry waits | A missing answer must never let something count |
| 55 | A hit is meant to come too often. "Move to the new flat" waits like "Move the dinner" | Data Design 09, rule 12: the lists are a second net, and a doubtful word waits |
| 56 | The switch for facts can be set, and nothing counts through it before KD-09. The page of a fact with Confirm, Correct and Withdraw has to stand before the first one counts (L24 of pull request 24) | The list of what counted has no fact until then |
| 57 | Two entries of one moment in one workspace are compared one after the other | Two clients could say the same thing at once |
| 58 | The name of the client stands on every row that it said, until a person corrects or confirms it or a document says the same. Another member who may read the row sees the name too | Rule 12 |

| No. | Decision or difference of PA-02 part C: lists | Reason |
| --- | --- | --- |
| 59 | The standing item for changes that wait is one row that stays open. Its number, its age and its priority are read from the changes. A page shows it only while something waits | A stored number could disagree with the changes |
| 60 | A list holds items with the same marker only, and at most 200 | A list is decided as a whole by somebody who may read all of it |
| 61 | What the person left out of an approved list, or of one that they rejected, is the next list at once, in the same transaction. What they did not want comes back only with another version of its record | Data Design 09, A list |
| 62 | An appointment that nobody confirmed is shown as dropped from its last moment on. The end of the next run writes the drop down, with one line in the Daily Log | There is no job for it, and no reading depends on the writing |
| 63 | Each opening of an original, and each refusal, writes one audit row with the ID and the reason. An address that names nothing keeps no ID | PA02-20, API 05, TA SAFE-02 |
| 64 | The words of a proposal about somebody's health go into a rule or a record only when all people of the proposal stand there too. Otherwise the approval is INVALID with other_person. A rule has room for one person, so a rule about two people can be rejected only | Round 1: a rule kept the first person alone, and its words could be read with the right for that one |
| 65 | said_through is left out, and not null, in the lists that had no such field: Home, the lists of Home, the changes, the outcomes of a day and search_records | Data Design 09, An entry that starts in an AI client, rule 12: every reader shows it. Round 1 found that only the page of the item and the log did |
| 66 | XO-05 and part C had one word each for reason.no_permission. "No permission" stays, because it also fits an original that could not be opened | One key has one text |

| No. | Logged, not built | Needed by |
| --- | --- | --- |
| PA02-24 | The title of a list and of the standing item are stored in English. The page shows its own words for both, and the export shows the stored ones | Next version |
| PA02-25 | An export shows in made_under a person whose marker was taken away since | Next version |
| PA02-26 | A change proposal that names no record can be rejected only. No present source makes one | Next version |
| PA02-27 | A client without the right to a person's health does not see the list with that marker, and can report an unmarked copy of the same object into another list | XO-05, with the report of list items |
| PA02-28 | The entries of a member wait on when the membership ends. Rule 5 wants them dropped | Before a second person uses a workspace |
| PA02-29 | life.move_change, for a target that somebody else changed, has no caller yet | Part D and the report of list items |
| PA02-30 | The Daily Log line of a dropped appointment names the client whose run wrote it as the actor | Next version |

| Check of PA-02 part C | Result |
| --- | --- |
| Related tests during the step | PASSED |
| Project L1 | PASSED, 821 of 821, 22:44 UTC on 1 January 2027 |
| Project L2, full local run | 2 of 2,133 FAILED at first: a function that the service may call without an operation, and a missing word. Both corrected, and those files with their neighbours PASSED, 220 of 220. Every test that came after it PASSED |
| Project L3 | PASSED, 462 of 462 |
| Project L4, interface | 384 of 385 PASSED, and 1 page test and the tests of one file FAILED while another program used the same database and processor. Both files alone PASSED, 52 of 52. The page test can meet the reading that follows a decision: thread C was told |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Upgrade of a database with rows, from 0063 to 0082 | PASSED, 375 rows in 35 tables. The only difference is a new empty column. A proposal of the release before knows for whom its words were written (upgrade.db.test.ts) |
| Time on the local database with 205 open proposals, and 15 approved lists of 50 changes each | GET /proposals in 90 to 220 ms, one list in 32 to 39 ms, GET /home in 313 to 368 ms, GET /tasks in 10 to 15 ms |
| Deliberate errors in the migrations of part C | 45 made one at a time. The related tests found 29. One more was found by the right test file, and new cases find 13 more. The last 2 change nothing that anybody could see: a person has no entry switch, and the role of a revoked client is already empty |
| Full GitHub run | FAILED at 1a92a7b, 22:58 UTC on 1 January 2027: 1 of 3,812 tests, "switches every part or none" of generations.db.test.ts. The test, which is older than part C, read three rows of one generation in no fixed order. Its query has one now. PASSED at 3afee92, 23:15 UTC (run 53213759523, all four projects) |
| Independent review, round 1 by ChatGPT, 23:22 UTC, review 6586681228 of pull request 33 | NOT PASSED, two blockers, both confirmed and corrected (decisions 64 and 65). The record names GPT-6.1 Sol, as shown by its environment. The reasoning effort was not visible to it. It ran none of the projects L1 to L4 and names the files that it did not read in full |
| A second request at the same commit, 23:25 UTC, review 6586711641 | A mistake of this thread: the record of the first answer was there and had been overlooked. The answer of 23:29 UTC names the same two blockers and no other. It belongs to round 1 |
| After the merge with XO-05 and with the corrections, 23:34 to 23:43 UTC on 1 January 2027 | L1 PASSED, 855 of 855. L2: 2 of 2,369 FAILED, both in the tests: one list read in no fixed order, and one item whose words were like those of an older one in the same file. Both corrected, and both files PASSED, 47 of 47. Type check, lint, scan and contracts PASSED, and the migrations from an empty database |
| The name of the client on the pages of Today, its lists, what changed and the log (said-through.interface.test.ts) | 6 of 9 FAILED before the lines were there, 9 of 9 PASSED with them, also with a wide face, large type and in Chinese. The five page files beside it PASSED, 135 of 135. No page shows the results of search_records yet |
| Full GitHub run after the corrections | See pull request 33 |
| Independent review, round 2 | NOT_RUN |
| Neon test project | NOT_RUN |
| Real providers, unattended runs, physical devices | NOT_RUN |

| For parts B to D, agreed between the threads on 1 January 2027 | Part |
| --- | --- |
| One reading of what can be chosen for a field that names a record: POST /records/choices, open ones first, a closed case with its state | B |
| re_verify_on before today is out_of_range | B |
| The words that name a health matter come from one list, health-words.ts of thread C | C |
| life.effect.attempted_action, one row for each item of a proposal: action, scope, set, expect, notice_to_others, occurrence. expect holds every value that was read before the approval | C, D |
| Every function locks in this order: event, item, external target, proposal, effect | B, C, D |
| A field on the difference says what "Use the value before the change" does | D |
| life.event_not_same, the reading calendar_emptied, and POST calendar-proposals of a record | D |
| source.mute_sender when an urgent notice is corrected and the marks of its sender shall not count | D |
| An amount whose sources are only out of scope keeps its place and is withheld, and no other amount takes it for that reason (PA04-9) | B |
| The answer of a person about an emptied calendar is no correction of the words of an entry: life.event_worded leaves its change keys out | D |
| A report and a check write into last_reading only the values of their own change. The difference also gives what the latest attempt read | D |

## Next action

Stage 3 was approved on 1 January 2027. Order here: PA-02, parts A, C and D. Part B and PA-01 went to thread C on the same day, whole, with migrations from 0092 and from 0086 until they join. The split into four parts and the count of the review rounds stay. This thread keeps the common branch and gives the final numbers. Then stop for the Owner gate. The points that each part has to settle first stand in the tables "Logged, not built" above.
