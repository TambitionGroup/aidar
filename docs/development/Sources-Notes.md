# Sources and knowledge notes: steps from KD-01

Notes of development thread B: how far the steps are, where the code adds to the design, and what is left. The design is pull request 2 at a43a95a (`docs/rc9`). The code stands on the common branch at 63f57ef. Synthetic data and simulated providers only.

## State on 30 December 2026: stopped by the Owner in the middle of KD-01

KD-01 is not finished and is not ready for a review. No later step has begun. Work goes on only when the Owner says so.

| Part of KD-01 | State |
| --- | --- |
| Neutral title for a marked event (R-N10), migration 0050 | Built, tests pass |
| Account registry, scope rules, folder purposes, withdrawal in the transaction of the change, migration 0051 | Built, tests pass |
| Sweep folder by folder, with exclusions, inner selected folders and special locations, on the simulated drive | Built, tests pass |
| Contract of the three source routes: list, preview, change | Shapes, texts and generated files are there, contract tests pass |
| The three source routes themselves | **Not built.** They answer `CAPABILITY_BLOCKED` |
| `apps/api/test/sources.handler.test.ts` | Written first, for the routes. **All 20 tests fail**, because the routes are not built. This is expected and the file is not skipped |
| Inbox folders first when jobs are claimed (Data Design 08, rule 8) | Not built |

### Checks at this point, all in the development container

| Check | Result |
| --- | --- |
| Format, lint, type check, generated contract files in step | PASSED |
| All suites without the file above | PASSED, 1248 tests in 57 files |
| `sources.handler.test.ts` | FAILED, 20 of 20, see above |
| Real provider, unattended run, physical device, Neon test project | NOT_RUN |

### Next action

1. Migration `0052` with `api.list_sources`, `api.preview_source` and `api.change_source`, the operations and handlers, and the `If-Match` header, until the 20 tests pass.
2. In the drive reader: `supportsAllDrives` and `driveId` for a shared drive, and a reason of its own for a shortcut. The simulator knows shared drives already.
3. The claim order. It needs a column on `ops.job` and an edit of `ops.claim_jobs`, both of thread A, so agree on it first.
4. Database tests for the routes, one full run on GitHub, then the independent review.

After KD-01: XO-01, KD-03, KD-04, KD-02, XO-06, XO-04, KD-07, KD-08, KD-05. XO-01 needs the fix of thread A for a run that is recorded as complete although a source with a health mark was not read. In KD-03 the handling of files that are in the trash or no longer listed waits for a decision of the Owner (pull request 2, row A-78, B14).

## Design of the source routes, for whoever builds them

1. Only the owner of a source sees or changes it. For everybody else it is not found. A removed source is not listed.
2. A preview applies the choice inside a subtransaction, counts what is withdrawn, and rolls back. A change locks the source, compares version and digest, and applies the same code for real. So the two can not differ.
3. The first call for a new folder answers with the folders to look at. The Worker reads their way up, at most 20 steps for a folder and 40 requests for a call, stops before an excluded folder, and calls again. An outage answers `UNAVAILABLE` and stores nothing.
4. The digest covers the choice, the result with the ways up and the number of withdrawn pieces, and the version.
5. Reactivating a disconnected source is refused, because the account has to be connected at the provider. Its exclusions stay and can be changed.
6. A folder that changes to or from health ends and starts again as a folder of its own, so no older file changes its mark.
7. Receipts, audit rows and logs hold no reference or label of the provider.

## Additions and choices so far

1. Migrations 0050 and 0051 have provisional numbers. They get their final ones when they join the common branch.
2. They change parts of other threads: `source.drive_item.parent_ref`, and in place `life.record_buckets`, `api.close_exception`, `api.open_original` and the readers of a title. `packages/contracts` has a new optional field `refusal` on an operation.
3. `scope_rule` has a third kind, `selected`: the boundary that the sweep of an outer folder sees, also when the inner folder belongs to somebody's health.
4. A root that is missing or not readable is stopped as unverified. A refused credential and an outage are tried again.
5. A sweep that stops a root raises the version of its source.

## Logged, not blocking

1. A special location above a selected folder does not stop the sweep.
2. A file that moved into or out of a health folder is held, and the class stays partial until intake is built. The same holds for older files after the destination of a folder changed to health.
3. After a folder is selected again, only the evidence of the current revision comes back.
4. Evidence marked for a person whose right the owner has lost can not be withdrawn by the triggers, which run as the caller.
5. A folder for the Inbox only must be left out by the knowledge readers of KD-05 and KD-07.
6. A folder binding without the knowledge purpose from before migration 0051 has no Inbox purpose after the upgrade.
7. Too many folders or exclusions answer `issue.out_of_range`, not a reason of their own.
8. Replacing an outer folder by one inside it withdraws the files until the next sweep.
9. `private_folders` as a confirmation for OneDrive is an own reading of the design.
