# Core steps: notes for the reviewer and for the next session

Thread A: DD-01, DD-02, PA-04, PA-02, PA-01, DD-03, DD-04. Baseline: PR 2 at d78508b for DD-01. Synthetic data only.

## State

| Step | Migration | State on 1 January 2027 |
| --- | --- | --- |
| DD-01 | 0020 to 0026 | Done. Review passed in round 1 of 3, GitHub and Neon passed |
| KD-01 (thread B), UX-01 and SCR-ALLOW (thread C) | 0030 to 0032 | Joined the common branch at 2fddc7d and 75d9dc7 |
| F-05 | 0033 | Done, with the pages of thread C. Both reviews passed in round 1 of 3. Neon is next. Notes: Access-Notes.md |
| DD-02, DD-03, DD-04 | from 0034 | Next, in this order. The Owner approved stage 2 on 1 January 2027 |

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

The next free number is 0034. Another thread asks for a number when its branch joins.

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
| L2 | When verified_through is empty, a first completed range that starts after slots_from still moves it, so a run can be closed with earlier days unread (report_coverage, 0019) | XO-01, or a first real mailbox |
| L3 | Only active sources count when a run is closed. An expired, paused or unverified source is ignored. The design must say which sources a run had to read | The first step that sets one of these states |
| L4 | Event mode sees only failures that were reported. A notification that nobody reported does not stop closed | Design limit, noted |
| L5 | Acts that only a person may do are not enforced by row policy: closing an urgent notice, turning a switch of ops.config on again, a decision on a proposal, rows of version and permission history. No route offers these writes to a client today | PA-02 and OP-02 |
| L6 | An editor of a family space can name another workspace as contributor of a row. The write function must bind it to the writer | OP-07 |
| L7 | Four rules are right but have no denial test: add_own_actor on ops.version_history, own_pin, the user-only condition on wiki_authored_section, and the owner_account_id filter in access.run_is_whole | The next step that changes one of them, DD-02 at the latest |

## Next action

Finish F-05: review, join, Neon run. Then DD-02. It starts with N177, N187, N188, row A-77 and the four tests of L7.
