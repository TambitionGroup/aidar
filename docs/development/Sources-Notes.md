# Sources and knowledge notes: steps from KD-01

Notes of development thread B: how far the steps are, where the code adds to the design, and what is left. The design is pull request 2 at 8da4a8e (`docs/rc9`). The code stands on the common branch at 05fdbe3. Synthetic data and simulated providers only.

## State on 31 December 2026: KD-01 is built, round 1 of the review is corrected, round 2 waits

The Owner continued the work on 31 December 2026 and set a gate at the end of every stage. KD-01 is the whole part of this thread in stage 1. After its review the thread stops until the Owner approves the next stage.

| Part of KD-01 | Where |
| --- | --- |
| Neutral title for a marked event (R-N10) | Migration 0050 |
| Account registry, scope rules, folder purposes, withdrawal in the transaction of the change | Migration 0051 |
| Sweep folder by folder, with exclusions, inner selected folders and special locations, on the simulated drive | Migration 0051, `apps/worker/src/sweep.ts` |
| Contract of the three source routes: list, preview, change | `packages/contracts/src/knowledge` |
| The three source routes | Migration 0052, `apps/api/src/source-folders.ts`, `handlers.ts` |
| Shared drives and shortcuts refused by a reason of their own | `apps/worker/src/drive.ts` |
| Inbox folders first when jobs are claimed (Data Design 08, rule 8) | Migration 0052 |

Tests: `apps/api/test/sources.handler.test.ts` (the 20 that were written first, and 5 more), `ops/db/test/scope`, `sweep`, `source-choice` and `source-scale.db.test.ts`, `apps/worker/test/sweep.handler` and `drive.unit.test.ts`. The results on GitHub stand in the pull request. Real provider, unattended run, physical device and the Neon test project: NOT_RUN.

### Review

Round 1 of the independent review, on 3245be6, did not pass (pull request 11, issuecomment-8268652336). Its two blocking findings are corrected:

- B16, a selected folder that is deleted or in the trash kept its files available. The Worker now says `root_gone` when the provider answers so for the selected folder itself. The database keeps it in `drive_binding.root_gone_at`, and everything below is revoked in the same transaction. When the person starts the folder again, the files come back with the sweep that sees them.
- B17, an exclusion or a disconnect did nothing for a health folder whose right the owner had lost. `source.withdraw` and the new `source.end_folders` run as `aidar_ctx` and reach every row of the source. The number in the preview and in the answer counts all of them, as the contract says.

### Next action

1. Round 2 of the review, of at most three: only the two corrections and what they affect.
2. Stop. XO-01, KD-03 and the later steps start only after the Owner approves the next stage.
3. When the branch joins the common branch, after its rebase on it, the migrations 0050, 0051 and 0052 get the numbers 0030, 0031 and 0032.

For KD-03 the Owner decided on 30 December 2026 (pull request 2, row A-78, B14): an item in the trash never counts as found, neither by a listing nor by the question by ID. XO-01 builds on the correction of closed runs in migration 0022 of thread A.

## Design of the source routes

1. Only the owner of a source sees or changes it. For everybody else it is not found. A removed source is not listed.
2. A preview applies the choice inside a subtransaction, counts what is withdrawn, and rolls back. A change locks the source, compares version and digest, and applies the same code for real. So the two can not differ.
3. The first call for a new folder answers with the folders to look at. The Worker reads their way up, at most 20 steps for a folder and 40 requests for a call, stops before an excluded folder, and calls again. An outage answers `UNAVAILABLE` and stores nothing.
4. The digest covers the choice, the result with the ways up and the number of withdrawn pieces, and the version.
5. Reactivating a disconnected source is refused, because the account has to be connected at the provider. Its exclusions stay and can be changed.
6. A folder that changes to or from health ends and starts again as a folder of its own, so no older file changes its mark.
7. Receipts, audit rows and logs hold no reference or label of the provider.

## Additions and choices so far

1. Migrations 0050, 0051 and 0052 have provisional numbers, see Next action.
2. They change parts of other threads: `source.drive_item.parent_ref`, and in place `life.record_buckets`, `api.close_exception`, `api.open_original` and the readers of a title. `packages/contracts` has a new optional field `refusal` on an operation.
3. `scope_rule` has a third kind, `selected`: the boundary that the sweep of an outer folder sees, also when the inner folder belongs to somebody's health.
4. A root that is missing or not readable is stopped as unverified. A refused credential and an outage are tried again.
5. A sweep that stops a root raises the version of its source.
6. The claim order needs no column. Migration 0052 edits `ops.claim_jobs` of thread A in place: jobs of a folder with an active Inbox purpose come first, then by due time. For it `aidar_ctx` may read three columns of `source.folder_binding`, with one line in `CONTROL_POLICIES`.
7. A sweep locks the connection before its folder, in the same order as a change of a person, so the two can not block each other.
8. A preview runs in a transaction that may write, because it applies the choice and takes it back. It leaves no row, no receipt and no job.
9. A health folder that the caller may not write for stays as it is in an unchanged choice. It can not be changed or left out. An exclusion above it or a disconnect ends it like every other folder.
10. What a hundred new rules withdraw is withdrawn once for all of them, and without the compiler of the planner. Before that, 100 exclusions on 20,000 items passed the limit of 8 seconds for a statement.
11. `aidar_ctx` has more rights than the design gives it (section 04): it reads references and states, without markers, names or texts, in 15 tables of source, life, knowledge and ops, and its policies for a change allow only an end. The design names a role of its own, `aidar_marker`, for the health marker. Whether these three functions should move to such a role is a question for the architecture thread.
12. The answer 404 of Google Drive counts as deleted. The provider gives the same answer when the account has lost the access to a folder. In both cases the files are out of reach, and they come back when a sweep sees them again.

## Logged, not blocking

1. A special location above a selected folder does not stop the sweep.
2. A file that moved into or out of a health folder is held, and the class stays partial until intake is built. The same holds for older files after the destination of a folder changed to health.
3. After a folder is selected again, only the evidence of the current revision comes back.
4. Corrected after round 1 of the review, see B17.
5. A folder for the Inbox only must be left out by the knowledge readers of KD-05 and KD-07.
6. A folder binding without the knowledge purpose from before migration 0051 has no Inbox purpose after the upgrade.
7. Too many folders or exclusions answer `issue.out_of_range`, not a reason of their own.
8. Replacing an outer folder by one inside it withdraws the files until the next sweep.
9. `private_folders` as a confirmation for OneDrive is an own reading of the design.
10. **Before a real drive is connected:** one change that withdraws very many files at once is limited by the 8 seconds of a statement. In the development container 19,500 files took 4.6 seconds, nearly all of it in the triggers of each evidence row. Above the limit the change is refused as a whole and nothing is stored. On the Neon test project the limit is not measured.
11. An exclusion with a wrong drive reference is stored as it was sent. It is not compared with the drive.
12. The jobs of a removed folder stay in the queue and end at once, once a day.
13. One test of the interface, "shows its evidence in a sheet that closes back onto the record", failed three times in a row and then passed 14 times with the same code of the page. Its helper waits for a request of the browser that never reports its end. Thread C has a correction for the icon of the tab in `apps/web/test/phone.ts` (pull request 9), which fits the symptom. This branch does not change `apps/web`.
14. At the joining, for thread A: a foreign key from `source.intake` to `source.folder_binding`, and a comparison rule in `drill.ts` for every restricting column of the new tables.
15. L166 of the review: a folder that is selected inside another one with both purposes off keeps the files that the outer sweep had read before. An exclusion works. `source.withdraw` goes by the selected folder of an item and not by its place.
16. L167: Inbox folders always rank first. With nine or more due in every hour of one workspace, knowledge folders would never be claimed. The gap shows in the coverage.
17. L168: when the first folder of a run needs more than about 27 reads for its way up and down, it is stopped as unverified although both ways are inside their limits.
18. A selected folder that was stopped for another reason is not read any more. When it is deleted after that, its files stay available until the person looks at the folder, removes it or disconnects.
