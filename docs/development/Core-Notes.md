# Core steps: notes for the reviewer and for the next session

Thread A: DD-01, DD-02, PA-04, PA-02, PA-01, DD-03, DD-04. Baseline: PR 2 at d78508b for DD-01. Synthetic data only.

## State on 30 December 2026: paused at the Owner's request

DD-01 is unfinished. It is not ready for its independent review.

| Part of DD-01 | State |
| --- | --- |
| 0020, schema life, with the helpers for marker, policies and grants | Built |
| 0021, schema knowledge | Built |
| 0022, schema health: the versioned tables with their `_current` and `_state` views, reviews, Apple Health tables | Not started |
| 0023, schema family, with the spaces in access.resolve_credential and the journal of family rows | Not started |
| 0024, schemas report, ops and access, ops.config included, which thread C needs | Not started |
| Correction of api.close_run, see below | Not started. **The defect is still in the code.** |
| ops/db/src/deployment-check.ts: add the new grow-only tables to APPEND_ONLY, and health_also to the check restricting-state | Not started. The rights themselves are tested in tables.db.test.ts. |
| Mutation checks of the new tests | NOT_RUN |

The number 0022 and the later ones are planned. A migration gets its final number when it joins the common branch.

### Known defect to correct in DD-01, at the latest before XO-01

api.close_run (0019) tests the coverage with the rights of the caller. When the caller may not see a source that carries a health marker, that source is not counted, and a run can be recorded as closed although this source was not read. Write the failing test first (ops/db/test/operator.db.test.ts). Then ask a SECURITY DEFINER function that answers only yes or no over every source of the account. Name this correction to the reviewer.

## Tests

All of this is simulation in a local PostgreSQL 18 container.

| Check | Result |
| --- | --- |
| tables.db.test.ts and slice.db.test.ts | PASSED, 83 tests |
| Projects L1, L2 and L3, before the last change to these two test files | 1,180 passed, 4 failed. All 4 were in slice.db.test.ts, which expected rows of the slice in every new table. It now names its own tables, and all of them passed again. |
| Upgrade of a database that holds rows of the slice, from 0019 to 0021 | PASSED, no row changed |
| Type check, lint, scan, contracts, fixtures, build | PASSED |
| Full run on GitHub, interface tests, Neon test project | NOT_RUN for this step |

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

## Next action

Add the health tables to ops/db/test/tables.db.test.ts, see them fail, then write the health migration.
