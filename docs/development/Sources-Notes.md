# Sources and knowledge notes: steps from KD-01

Notes of development thread B: how far the steps are, where the code adds to the design, and what is left. The design is pull request 2 (`docs/rc9`). Synthetic data and simulated providers only.

## Stage 3

The Owner approved stage 3 on 1 January 2027. This thread has the side of the external AI, in this order: XO-08, XO-04 with PA-03 as one delivery, XO-02, XO-03, XO-05. Simulators and the free test environment only, no real mailbox. At the end the thread stops at the Owner gate.

| Step | State |
| --- | --- |
| XO-08 Mail reading on request | Done, with the final migration 0050. Review passed in round 1 of 3 at 741a3ff (L220 to L224 logged), full GitHub run passed at 741a3ff. Neon test project: PASSED, run 53166511154 |
| XO-04 Brief author and Watch, PA-03 Morning Brief | Done, one delivery, with the final migrations 0051 to 0053. Review passed in round 3 of 3 at e400208 (L225 to L231 logged). On GitHub the full run passed at e400208 and the page tests at 4b841e7, after a correction of their helper. Neon test project: PASSED at a12d2fc, run 53173951869 |
| XO-02 Mail operators | Done, with the final migrations 0054 and 0055. Review passed in round 2 of 3 and the full GitHub run passed, both at 47e0566. Round 1 at 3a70e58 found one blocker (B22). Neon test project: PASSED at b39f285, 18:01 UTC on 1 January 2027, run 53176805587 |
| XO-03 Calendar reading | Done. In the common branch at ac359b4 (pull request 27), with the migration 0062, on PA-02 part A. Review rounds 1 and 2 of 3 did not pass (B23 and B24, then B25), all three corrected. Round 3 of 3 PASSED at d256c06 (L245 logged). What changed after that round stands under "After the third round". It was read in round 2 of XO-05, without a blocker. Full GitHub run 53206666690 at ac359b4: PASSED, 3,530 tests, 1 January 2027, 22:13 UTC. Neon test project: PASSED together with PA-02 part A, run 53208387482 at 7484d31, 1 January 2027, 22:25 UTC |
| XO-05 Calendar and task changes | Done, with the final migration 0069 (0077 in the reviews). Review round 1 of 3 by ChatGPT: NOT PASSED, three findings, all proven and corrected. Round 2 of 3 by Claude Sonnet: PASSED at 10941cf, L246 to L250 logged (see "Review" of this step). Full GitHub run 53214804764 at dc33c35: PASSED, 4,095 tests, 1 January 2027, 23:31 UTC. Neon test project: PASSED at dc33c35, run 53216835606, 23:38 UTC |

This thread stops here, at the end of its part of stage 3. Nothing of stage 4 is begun.

All evidence of the stage is simulation: simulated providers, a simulated AI client and synthetic data. On Neon the migrations and the release check were run, but the synthetic rows hold none in `life.external_target`, `life.effect` and `access.writer_role`, and no change of a calendar was carried out there. NOT_RUN: a real mailbox, a real calendar, a real task list, a run that nobody watches, a physical phone.

To settle before real use, from this part:

| Before | Points |
| --- | --- |
| A real mailbox | N241: no rule yet for the evidence of mails after an account is connected again |
| The task behind the mail buttons is made at the vendor (CP-14) | N219: a started run holds every connector of the account with its write tools. The setup removes the others and switches off the tools that send, change or delete. What the product does not allow goes to the Owner first. The number of starts per day is measured there too |
| A real calendar | The switch of `write_allowed` on the page (thread of the phone) |
| A second member with a calendar | N261: an entry that the provider marks as private is visible to every member with the life purpose |
| A real task list | L248: the pack R4 can make a task without a date twice after a lost report |
| A change that a person approves | Parts C and D of PA-02. L249 is taken into part D |

### XO-08 Mail reading on request

Built from pull request 2 at b44929a (rows A-82 and A-94, Operator Contracts R10, API contract 05C and 07, Data Design 08). Exit: one press gives one request and at most one start. A start that fails or gets no answer is shown and never repeated. A run without a request reads nothing. No message is counted twice, and no gap is hidden. The token never leaves the Worker.

| Part | Where |
| --- | --- |
| `access.operator_task`, `source.read_request`, the press, the state of a request, the claim, the writes of its run, its end | Migration 0050 |
| The five routes and the tool `claim_mail_read` | `packages/contracts/src/knowledge/mail.ts`, `apps/api/src/mail-reads.ts` |
| Everything that depends on the vendor | `apps/api/src/task-start.ts` |
| The pack R10 | `packages/contracts/src/operators/roles.ts`, written to `integrations/operators` |
| The simulated vendor and the simulated run | `packages/simulators/src/routine.ts` and `operator.ts` (`runReading`) |
| A request in each state, for other suites | `ops/db/test/mail-read.ts` (`seedMailRead`) |
| Tests | `ops/db/test/mail-reading.db.test.ts`, `apps/api/test/mail-reading.handler.test.ts`, `mail-run.handler.test.ts`, `task-start.unit.test.ts`, `packages/contracts/test/mail-reading.unit.test.ts` |

Evidence is simulation only. NOT_RUN: a real task at the vendor and its daily limit (CP-14, N219), a real mailbox, a run that nobody watches, a physical phone. The overlap with the slots and the notifications is tested with the simulated operator of R1 and R2. It was repeated with the urgent marks of XO-02. It was repeated again with the lists of a calendar and of tasks, in both directions: a press inside a slot, and a slot inside the reading of a press (`mail-run.handler.test.ts`).

Official pages, read on 1 January 2027:

| Page | What the code takes from it |
| --- | --- |
| code.claude.com/docs/en/routines and platform.claude.com/docs/en/api/claude-code/routines-fire | The address, the version, the beta header, the answer with `claude_code_session_url`, no key for a repeated start. It is a research preview, so each of them can change |
| developers.cloudflare.com/workers/runtime-apis/context and /workers/platform/limits | The work of a request can be cancelled when the caller leaves. `waitUntil` lets it go on for up to 30 seconds |

Choices in the code:

1. An answer 2xx is `sent`, 429 is `limited`, 503 and 529 are `unavailable`, every other answer below 500 is `refused`, and every other 5xx or no answer within 10 seconds is `unknown`, which a person sees as uncertain. Nothing of this is asked a second time. The row keeps a class such as `http_404`, never the text of the vendor.
2. A redirect counts as refused. The token goes to the one host that stands in the code.
3. The start carries one fixed sentence, the same for everybody. It names no person, mailbox or request.
4. The token is encrypted for its own task (`mail-reader:` and the reference of the task), so a value that is copied to another row does not open.
5. A press has two transactions with the start between them. When the second one fails, the answer is still COMMITTED and the request stays uncertain, because an error would ask the person to press again.
6. The press goes on when the phone leaves the page (`Call.keep`). The local runtime does not cancel such a request, so only the hand-over to `waitUntil` is tested. That a deployed Worker finishes is NOT_RUN.
7. `read_request_id` is not a part of what a request key of `submit_event` stands for. The same message read by a second press or by a slot is the same event and answers REPLAY.
8. The key of a claim is a new random one for each run. The table of request keys in the design has no entry for it.
9. The limit of 50 messages is for the whole run, over all folders together, oldest first. At most ten open messages come before them and count too.
10. `access.operator_task` has no column for the client. The client is the writer of the function `mail_request`, so there is one place for it. `PUT /mail-reader` with the client alone moves the function (A-94).
11. A client never becomes the writer of `mail_request` by its connection, only by the setup of the task.
12. `source.read_request` has two columns that the design does not name: `folders`, where each folder class of the run starts and what was reported of it, and `counts`, marks of 32 characters for what was counted, so that nothing counts twice. Neither holds text or the name of a message.
13. `source.coverage` has `slot_outcome` and `slot_outcome_at` beside the last outcome. Whether a slot is whole goes by them, so a reading on request cannot hide that a slot failed, nor fill it.

For other threads:

1. Thread A: the migration replaces or edits `access.writer_functions`, the check of `access.writer_role`, `access.assign_writer`, `access.tools`, `access.run_gaps`, `api.submit_event`, `api.report_coverage`, `api.close_run`, `api.get_context`, `api.home`, `api.list_sources` and `api.begin_closure`. Of the functions that others change too, only single lines are replaced, each with a check that it was found once.
2. Thread C: `seedMailRead` puts a request into each state. `createSimulatedRoutines` and `runReading` drive the whole way with the real service.
3. Test environment: the two new columns of `source.coverage` are filled for existing rows in slots, from `last_outcome` and `last_outcome_at`.

Logged, not blocking:

1. When 50 or more messages of one second stand at the border of a run, the next run by time reads them again and comes no further. Gmail and Outlook give a position, so this needs a provider without one or a position that is no longer accepted.
2. When the vendor accepts a start and its answer is lost, Aidar learns of the run only by its claim. A person who presses again after 15 minutes can start a second task, which counts as use at the vendor. It finds one request at most, so nothing is read or counted twice.

From the review (L220 to L224):

1. **Before a real mailbox is connected:** L220. The mark for a message that moved to another folder (Data Design 08, rule 6) is not built. To look at with XO-02.
2. L221: step 11 of the pack R10 does not say at which time a folder ends in which nothing was read. It is the time of the newest message that the run read in any folder, never a later one. Goes into the pack with XO-02.
3. L222: see point 1 above, it holds for the button too.
4. L223: a run that reported `completed` and then `failed` for the same range still closes as whole.
5. L224: every function that writes a last outcome of a source must also write `slot_outcome` and `slot_outcome_at`, `report_calendar` and `report_tasks` of XO-03 among them. Without them a run ends with gaps.

### XO-04 Brief author and Watch, PA-03 Morning Brief

Built from pull request 2 at 7ef385a (row A-107, Data Design 14: The Morning Brief, Product monitors and the limit check, Saving a rule; API 04, 05A, 05B, 05C, 05D and 07; Operator Contracts R3). Row A-107 had no design review of its own, so the code review judges its eight rules too. Exit: one original edition for each person and local date. A late author cannot replace it. What a provider changed after the cutoff stands on Home and not in the edition. An empty or failed part shows as a gap. Each active monitor appears with the computed state of each of its limits. A changed limit applies from the next edition.

| Part | Where |
| --- | --- |
| The cutoff, `publish_brief`, reading an edition, the results of the monitors, since the brief, brief and Watch on Home | Migration 0051 |
| `search_records` without words | Migration 0052 |
| Saving, changing and deciding rules, the limits of a monitor, the rules in `get_context` | Migration 0053 |
| The routes `/briefs/{date}`, `/monitors/{id}`, `/rules` and the two tools | `packages/contracts/src/knowledge/brief.ts`, `apps/api/src/operations.ts`, `handlers.ts`, `mcp.ts` |
| The sealed cutoff | `apps/api/src/brief-cutoff.ts` |
| The pack R3 | `packages/contracts/src/operators/roles.ts`, written to `integrations/operators` |
| The simulated author | `packages/simulators/src/brief-author.ts` (`runBrief`) |
| Tests | `ops/db/test/morning-brief.db.test.ts`, `search-records.db.test.ts`, `monitors.db.test.ts`, `rules.db.test.ts`, `packages/contracts/test/brief.unit.test.ts`, `apps/api/test/morning-brief.handler.test.ts` |

Evidence is simulation only. NOT_RUN: a real author in ChatGPT or Claude, a real page of a product, a run that nobody watches, a physical phone.

Choices in the code:

1. The cutoff leaves the Worker encrypted and bound to its place, and the database binds it to account, client and day. Whatever does not open is refused like a cutoff of another day.
2. The lowest running transaction counts every open transaction of the database cluster. A change that ended shortly before the cutoff can therefore stand in the edition and in since_brief. None is missing from both. The other way round, a record that changed shortly before a cutoff can be refused once. The author gathers again under the same request key.
3. `search_records` answers with the version to name in `publish_brief`. Words, and the kinds health, kept report and family, answer CAPABILITY_BLOCKED until KD-07 and KD-09, never an empty list. Without a first day it adds what is overdue and what has no day.
4. A cursor belongs to one client, one question and one day.
5. A section whose parts the reader may not see has an empty list of parts. It does not say why, and it does not look like an empty day.
6. Monitors are no part of the fifty general rules. They have a count of their own, and their author gets them with the brief.
7. The keys of new limits are made by Aidar from the version and the place in the change, so no key comes back for another limit.
8. Who changes an active rule is named as the one who activated it, because the changed words apply by their act.
9. No route creates a monitor. They come with the transfer, and a proposal of an assistant comes with PA-02.
10. The rules are not in `policy_digest`, which says what a client may read and write.
11. The rules in `get_context` are the one exception to "text in results is data". The instructions of the server and every pack say so, and that a rule gives no right.

For other threads:

1. Thread A, PA-02: `ops.new_rule`, `ops.change_rule` and `ops.decide_rule` are what the approval of a proposal of the kind rule calls. They take the expected version, raise nothing for a stale version or a refusal, and answer `{outcome: done, result, health}` or the refusal. The caller keeps the receipt. `report.brief_section` and `report.monitor_result` must take a marker that is set later. The edition itself never has one.
2. Thread A: 0051 replaces `report.changes_since` and edits `report.log_summary`, `api.home`, `api.get_context` and `api.close_run` by single lines, each with a check that it was found once.
3. Thread C: the contract of Home has `brief`, `monitors`, `changes.since_brief` and `log_summary.watch`. The pages for an edition, a monitor and the rules are not built.
4. DD-05 and DD-07: text that Aidar withholds from an edition is still in the table, and goes with the closure of the workspace.

Review, round 1 of 3 at 4dfcbf2: not passed on one blocker, B21 (https://github.com/TambitionGroup/aidar/pull/25#issuecomment-8285971213). Row A-107 passed. Corrected after it:

1. B21: a record that names sources of which none can be used is given by `search_records` to nobody, and `publish_brief` refuses it with `issue.record_gone`, whenever the source was lost. The test is in `report.record_state`, the one reading that both use, and covers revoked and suppressed sources, and lines of messages. What names no source, a fact that a person decided and a proposal that a person approved stand as before.
2. An open item is never on hold (folder rule 16), because its day does not go away. `search_records` gives it with its type and day, and with `title.source_unavailable` in the place of its words, unless a person wrote or approved a version of its event. The document behind a closing is no source of the item.
3. Pack R3 says that a refused edition needs a new cutoff.
4. Round 2 of 3 at 062f4e5: the rest of B21. The exception for an approved proposal had covered every proposal, so one that was rejected, declined, dropped or closed still stood without its source. Only an approval by a person carries a proposal now; one that a switch let count takes the source test too.

Logged by the review for the next version, none blocking:

1. L225, before a real drive or mailbox: the next appointment on Home and the page of an event still show a record whose sources are all revoked. It was so before this step.
2. L226: a lead or a running text may name no record. It is then never withheld and has no mark.
3. L227: the names of the sources in the coverage that the author sends are shown to every reader of the edition, also to a client without the right to read health.
4. L228: no test covers the transaction half of `report.in_brief`.
5. L229: a `close_run` sent before `publish_brief` leaves the Watch at `closed_with_gaps` for the day.
6. L231: an open item shows its words again only when a person wrote a version of its event. A correction of the item alone does not count yet. It shows less and never more.
7. L230: `report.record_state` reads `health_subject_id` only. Part A of PA-02 adds `health_also` to tables that it reads, so this is settled when both are joined.

### XO-03 Calendar reading

Built from pull request 2 at 9e58603 (rows A-102 and A-103, log N279 to N282; Data Design 08, Reading a calendar; API 05C; Operator Contracts R2, points 9 and 10). The agenda itself, its rule for a series (N282) and the route that joins two entries come with part D of PA-02, which calls `life.join_target`, `life.take_reading` and `life.follow_dates` of this step.

| Part | Where |
| --- | --- |
| One form of a provider reference, whatever the provider does with its equals signs (A-103) | `packages/contracts/src/base.ts`, `knowledge/mail.ts`, `apps/api/src/original.ts` |
| The lists, the windows, the readings, joining, missing entries, health, `report_calendar` | Migration 0062 |
| What Home, the sources, the exceptions and the run say about a calendar | Migration 0062, last part |
| The contract, the key `calendar`, the pack R2 | `packages/contracts/src/knowledge/calendar.ts`, `operators`, written to `integrations/operators` |
| A simulated calendar and the operator that reads it | `packages/simulators/src/calendar.ts`, `operator.ts` |
| Tests | `ops/db/test/calendar.db.test.ts`, `calendar-entries.db.test.ts`, `calendar-views.db.test.ts`, `apps/api/test/calendar-run.handler.test.ts` |

Evidence is simulation only. NOT_RUN: a real calendar at either provider, a run that nobody watches, a physical phone.

Choices in the code:

1. References: a tilde is turned back for every provider. No database holds an old row with a tilde. Two references that differ only in `+` and `/` share a key, and the second answers CONFLICT_KEY.
2. A list that was read before the newest one is accepted and changes nothing. A newer list needs a later slot. Within one list the slot and the window stay the same, no part comes twice, none comes after the last, and the last is not smaller than an earlier part.
3. A near list is still accepted for one hour after a full one became due. A full list is always accepted.
4. An entry outside the window, or cancelled and unknown, is counted and not stored.
5. A new entry stands in Activity only when a complete list ends, the calendar was verified before, and the entry lies on a day that was verified. So the first reading of a calendar does not fill Activity.
6. The limits for missing entries count every entry that waits, also those that this list has already ended. New entries do not count in the base.
7. Missing entries are never kept in the receipt. A replay of the last part works them out again, so the operator repeats a lost part and does not ask `get_receipt`. With more than 50 missing the list names none, and the question is raised at once.
8. A list that a stopped run began is not continued. The next slot reads the calendar from its start.
9. An occurrence with a known `entry_ref` and another series becomes a new entry and is joined at the last part.
10. A created entry is joined by title and start. An entry that an approved change announces is bound by XO-05.
11. Without a person for the account the marker is unknown, and the entry is held. The answer of a person stands until the title changes. A marked new event has the domain health, every other personal.
12. An entry that was open and becomes about health is marked with `ops.mark_health` and a version of its record (`life.keep_marked`) before its new words are written. One marking takes 45 to 80 ms, so a call marks at most 25 entries, and the next list goes on with the others. From a client without the health rights the entry is held with `no_health_right`, and its new words are stored nowhere.
13. The exception `calendar_held` belongs to the owner and names no entry and no day. `calendar_emptied` asks whether many entries were really removed (log N302 of pull request 2 at 5b6b19e). Its column `detail` has the days, `held`, `listed`, `would_end` and `read_at`, and no word. A second such reading replaces them. A later complete list within the limits closes the line with the reason `replaced`. A near list does not close a question about the days behind it, because it says nothing about them: without this rule a few new entries in the near days would have ended many later ones unasked.
14. A part holds at most 100 entries and 60 KB, because long Outlook references can pass the limit of a request first.
15. `report_coverage` takes a calendar only with the outcome failed. Every other outcome comes with the last part of a list, which also writes `slot_outcome`, so a run of the mail slot ends without gaps.
16. Home counts an entry of several days on each of its days, and leaves out a declined one.

Measured on the local database: a part of 100 entries takes about 0.25 s, the last part of a first list of 1,000 entries 2.0 s, a later one below 0.3 s. The limit is 8 s. PostgreSQL has no statistics for a fresh table and then asks an expensive function for every pair of rows, so the joins first select with cheap comparisons.

Logged for the next version, none blocking as far as this thread can judge:

1. When a series gets a second occurrence on one date and the new one is listed first, the two can change places.
2. L239 is closed by choice 12, after the marking of PA-02 part A was there.
3. L240: the pack R2 does not say that `until_day` is sent for a list that was cut at 500 entries.
4. L241: a reminder that had ended before its entry was gone comes back when the entry is listed again.
5. L242: entries that the list itself names as cancelled end before the look-ups are counted, so both together can pass the limit of one half.

Review round 1 (1d22cf1, pull request 27, issuecomment-8288088908) did not pass. Corrected:

- B23: a look-up for an earlier list, which came after a newer list had begun or ended partial, ended entries while the question to the person was open. Only the complete list that stands now decides what ends. An answer about an earlier list changes nothing and counts as the same.
- B24: an entry that stayed after it was gone or cancelled, because an open item, a case or a person needs it, never followed its calendar again. The reading now keeps the earlier values beside `present: false`, so the event, its item and its reminder follow when the entry is listed again.
- Settled with them, log N302 of pull request 2: a near list that comes after a wider one does not answer the question of the wider one and ends nothing while that question is open.

Review round 2 (b44b0c7, pull request 27, issuecomment-8288322052) closed B23 and B24 and did not pass on one more:

- B25: with a question open, the full list of the next day ended the entries of the day before, which it does not hold, and closed the question. A list now answers the question only when it holds every day of it, from the first to the last.
- L244, a consequence for the next version: as the list of a later day never holds the first day, no later list ends anything until the person answers or the entries are listed again. Entries that were really removed in the meantime are added to `would_end`, while `held` and `listed` stay those of the reading that asked. The safe side was chosen: Aidar may show an entry too long, and never takes one away unasked.

Review round 3 of 3 (d256c06, pull request 27, issuecomment-8288508499) closed B25 and passed. One point was logged:

- L245: the closing sheet of Activity offers neither `removed_there` nor `reading_wrong`, so the question of an emptied calendar cannot be answered in the app yet. The pages belong to the thread for the phone. Closed with delivery 5 of the pages (D58 in Phone-Health-Notes.md).

After the third round, and not seen by it, two findings of a trial review by ChatGPT (pull request 29) were both proven with a failing test and corrected:

- Two first lists of a calendar that arrived together both took the calendar as new. The second now waits for the first, which names the calendar, and is a later list.
- A look-up for an entry outside the days of its list could end it. An answer now counts only for the days that the list holds.

Also after that round: the words about health come from one vocabulary for the whole project (`packages/contracts/src/health-words.ts`, written by thread C). The Worker asks it before the call and sets `about_health`, and the database has no list of words of its own. The marking of choice 12 came with PA-02 part A. With part A an event also keeps the words of a person when its sources are gone. What a person answers about a missing entry is no such word, so `life.event_worded` leaves out the versions that a calendar wrote.

For other threads:

1. Thread A: the functions above, and the additional key `about` in `last_reading`. `life.entry_marker` and `life.join_listed` read `life.event.health_also` as soon as part A has it.
2. Thread C: a source has `list_name`, and its calendar class has `near_until`, `full_until` and `full_verified_through`. An exception has the kinds `calendar_held` and `calendar_emptied`, `entries` and the answer `emptied_calendar`, and it closes with `removed_there` or `reading_wrong`. No page is built for them.

### XO-05 Calendar and task changes

Built from pull request 2 (rows A-104 to A-106; Data Design 08, Reading a task list; Data Design 09, Calendar or task change and Carrying out an approved change; API 05C and 07; Operator Contracts R2 and R4), on top of XO-03 and PA-02 part A. Thread A builds the proposals, the approval, the corrections, the check that a withdrawal asks for, `life.compare_target` and the agenda in the parts C and D of PA-02. Until then the tests write what an approval writes with a helper (`ops/db/test/effects-run.ts`).

| Part | Where |
| --- | --- |
| Which calendar or list may be written (`write_allowed`, its route, its line in the journal of revocations, `source.write_target`) | Migration 0069, part 1 |
| The folder class `tasks`, the lists of open tasks, joining with open items, missing and repeating tasks, `report_tasks` | Migration 0069, part 2 |
| `list_pending_actions`, `report_effect`, the checks, `life.operator_available` | Migration 0069, part 3 |
| The contract, the keys, the words, the packs R2 and R4 | `packages/contracts/src/knowledge/tasks.ts`, `effects.ts`, `operators`, written to `integrations/operators` |
| A simulated task list, writes of a simulated provider with its faults, and the operator of approved changes | `packages/simulators/src/tasks.ts`, `calendar.ts`, `effects.ts` |
| Tests | `ops/db/test/write-target.db.test.ts`, `report-tasks.db.test.ts`, `effects.db.test.ts`, `apps/api/test/tasks-run.handler.test.ts`, `effects-run.handler.test.ts`, `packages/contracts/test/changes.unit.test.ts` |

Evidence is simulation only. NOT_RUN: a real calendar or task list at any provider, a write at a provider, a run that nobody watches, a physical phone.

What an approval writes in `life.effect.attempted_action`, agreed with thread A: `{"action", "scope", "set", "expect", "notice_to_others", "occurrence"}`. `set` holds only what to write and is empty for complete and cancel. `expect` holds every value that was read before the approval, and is empty for create. A key that was not read is absent, and a value that was read as empty is null. The keys are those of `last_reading`. No reference and no name of a list stands in it: both come from `life.external_target`.

Choices in the code, lists of tasks:

1. Only a missing task whose reference is not listed either counts for the limit of 50 in one answer.
2. A task that the provider opens again after Aidar had it as done stays done in Aidar. The list makes no second item of it.
3. The words of a repetition stand only in `last_reading`. The columns for a repetition of an item in Aidar are not filled from a provider.
4. A task joins an open item at once when exactly one item has its title and date, also when two equal tasks are listed: the second one gets an item of its own. They join only when both have the same marker.
5. An item whose kind needs other evidence stays open when its task was completed, and the task is not asked for again.

Choices in the code, approved changes:

6. A change is handed out only while its proposal is approved, its attempt is prepared and its calendar may be written. A check is handed out also after that, because it writes nothing.
7. A question with the effect ID of a change that was handed out less than two minutes ago gets an empty answer (N283). So two runs of one client do not write the same change.
8. After the function went to another client the new one gets only checks for ten minutes, because a change can still be on its way in the old one.
9. `verified` needs a reading from after the approval that shows the intended state. It is final. In every other state a later reading counts, and one that shows the intended state counts also when it is earlier than the reading that failed.
10. A report and a check write into `last_reading` only the values of their own change, the time values together, and for a create all of them. So a value that the operator found instead of the intended one shows at once. The next list takes the rest, because only a list moves the event after something that somebody else changed. The whole reading stays in `provider_readback`. Settled with the design thread: log N312, pull request 2 at 755b38a.
11. "Gone" in the report of a failed change stands in the attempt. The record follows at the next list, with the limits that protect from a wrong reading.
12. Of a whole series the record takes the times of an occurrence only when it is its own one, or when the intended state stands there.
13. A new entry is bound by the report or by the list, whichever comes first. A list that the client may not join with a marked event leaves the entry for the report. When the entry belongs to another event already, nothing is joined, and a person joins them (`life.join_target`).
14. `before_state` is kept once, from the first report that has it.
15. Every client of the account may report, because a report writes nothing at a provider. Only the writer of the function `effects` gets changes.
16. New words about health in a reading are not stored at a record without a marker, also not those of the present date of a completed task. The next list marks the record first and writes them then.
17. An ID that is no ID of a change gets no change, and its report answers NOT_FOUND.
18. The question about many entries or tasks that would end gets a new version when it is about more, fewer or other ones (`would_end` and `which`, the digest of their IDs). An answer to the earlier question is then stale and ends nothing. The development track of the phone found this fault for the calendar. It was proven here for task lists: an old answer ended another task. The new version comes from `ops.guard_exception` in the migration 0068 of that track, for a calendar and for a task list.

19. An item that a person corrected in any field is not supported by its list alone, also when only its type, priority or reminder was corrected. When its task is gone, it stays open with the difference. The answer of a person that the tasks were removed there is no such correction.
20. The receipt of a report has every person of its record. `access.take_effect_report` writes it and finds it again, because a client without the health rights may report too and may not read such a receipt. It gets the same answer for the same key.

Logged for the next version, none blocking as far as this thread can judge:

1. A list that was read shortly before a report can be partial when the entry was only written after it. The next list settles it.
2. Choice 2: a person who opens a completed task again at the provider does not see it in Aidar.
3. The pack R4 finds a create that was written before a run broke by its title and time. Two equal entries that a person made by hand look the same.
4. N313: an entry that is gone and lies behind the window of 30 days is not found missing by a list until its day comes near. Until then only the attempt says it.
5. A list makes an event of its own for an entry that an ended change wrote without a report. A person joins the two (choice 13).
6. L246: after the answer "the reading was wrong" about a task list, the first part of the next list takes the mark away. Until its last part arrives, or until the grace of the slot ends, the source reads as verified up to the reading that the person rejected. No item changes.
7. L247: a reading that shows the change verifies a failed attempt also when it is older than the one that failed it (choice 9). The contract says this only for readings of the same time. The contract or the code has to change.
8. L248: the pack R4 looks for an earlier create "through the whole day". A task without a date has no day, so after a lost report it could be made twice. The pack has to say: search the open and the completed tasks of that list. Before a real task list.
9. L249, for part C of PA-02: an approved completion of a repeating task has to end its item at the approval. A verified report alone leaves the item open, and no later list looks it up.
10. L250: health words of a task are looked for in the title and the place, not in the words of its repetition.

For other threads:

1. Thread A: `life.operator_available(p_connection, p_persons)`, the columns `asked_at`, `read_at` and `wrote` of `life.effect`, `held_by` and `held_until` of `access.writer_role`, the words `reason.<class>` of the error classes, and `last_reading` with `present: false` after a verified cancel or complete.
2. Thread C: a source has `write_target` with the name of its list and `write_allowed`, and an exception can have the object kind `tasks`.

Review:

- Round 1 of 3, 1 January 2027, 22:49 UTC, by ChatGPT, started by a comment in pull request 31 (range 7484d31..a84337c, and the changes of XO-03 after its third round). Model as it stated: "GPT-6.1 Sol, shown by my environment". Effort and task: not visible to it. It read code and ran only the scan, no test. Verdict: NOT PASSED. Its three findings were each proven by a failing database test and corrected:
  1. The receipt of a report about a record with a marker had no marker, so a member without the health right saw in Activity that and when it was reported (choice 20).
  2. New words about health in the present date of a completed task were stored at a record without a marker (choice 16).
  3. An item of which a person had corrected only the type, the priority or the reminder was cancelled when its task was gone (choice 19).
- The same faults were looked for in the reading of calendars and task lists. None was found: a list marks a record before it writes its words, its receipt holds only counts, and a correction of a calendar entry by a person is always a version of its event.
- What round 1 did not read in full, as it stated: `effects.db.test.ts`, `report-tasks.db.test.ts`, the whole excerpt of the contract, the differences of the packs R2 and R4, and the sentences 7 to 10 of the request (the changes of XO-03). Round 2 covered them.
- Round 2 of 3, 1 January 2027, 23:12 UTC, by Claude Sonnet 5.6: PASSED at 10941cf, no blocker (pull request 31, issuecomment-8293285632). It read the corrections, what round 1 had left unread, the changes of XO-03 after its third round, and the merge. 1,143 of 1,144 related tests passed. The one that failed reads each function with the argument `p jsonb` as an operation that needs no context, so the argument of `access.take_effect_report` is now `p_call`, as the reviewer had tried it. This change alone needs no third round. Logged: L246 to L250.

### XO-02 Mail operators

Built from pull request 2 at 9e58603 (row A-101, log N263, N298 and N299; Data Design 08, rule 4, and 09, Urgent notices; API 05, 05B, 05C; Operator Contracts R1, R2 and R10). N298 and N299 had no design review of their own, so the code review judges them too. The parts that show a mark in the Inbox wait for PA-01, and the routes of the urgent notices for part D of PA-02.

| Part | Where |
| --- | --- |
| Long numbers are masked in the Worker, before the digest of a request and before the first call of the database | `apps/api/src`, the fields that a schema marks as free |
| The end of a range, `moved_mail_unknown`, notifications without a message, `processing_failures` | Migration 0054 |
| Urgent marks, muted senders, `sender_counts`, their lines on Home and in Activity | Migration 0055 |
| The contract of the marks, the keys `mail_mark` and `event_range`, the packs R1, R2 and R10 | `packages/contracts/src/core`, `knowledge` and `operators`, written to `integrations/operators` |
| The simulated operator with marks, failed ranges and repeated notifications | `packages/simulators/src/operator.ts` |
| Tests | `ops/db/test/urgent-marks.db.test.ts`, `run-protocol.db.test.ts`, `apps/api/test/urgent-marks.handler.test.ts`, `run-protocol.handler.test.ts`, `mail-run.handler.test.ts` |

Evidence is simulation only. NOT_RUN: a real mailbox at either provider, a real notification, a run that nobody watches, a physical phone.

Choices in the code:

1. A mark is a submission of its own with `event: null` and the key `mail_mark`. A fact and a mark in one submission are INVALID with `mark_apart`. The operator sends the mark first, and completes an item only when each submission has an answer that is no error. HELD counts as an answer.
2. Only a mail class that is bound to one person's health says whose mark it is. Any other mark that needs a person becomes a line that the owner places, with the reason `owner_needed`. Where the client has no right to write health, the reason is `no_health_right`.
3. There is one line or one notice for each item, and an attachment is an item of its own.
4. The words of a mark are shown as plain text: web addresses, control characters, direction marks and invisible tags are taken out. They are words of the sender, and the text says so.
5. A muted sender still has evidence, a receipt and a row in Activity with the reason `muted_sender`. Nothing is raised. The sender is stored as a key, and only the domain can be read.
6. `sender_counts` goes only with `not_urgent` and `no_mark_in_source`. When it is not possible the answer is INVALID with `out_of_range`, and nothing is closed.
7. At most 200 senders are muted for one source.
8. Home shows at most three lines for a connection and the number of the rest. A notice always stands by itself, and `processing_failures` counts every line.
9. The key of a failed range carries the number of the attempt, so the same range can fail, be read and fail again.
10. A replay names the masked fields again. `get_receipt` does not.
11. A mark never changes an appointment, a deadline or a fact, and no operator acts on it.

L220 (the mark of a moved message) and L221 (step 11 of pack R10) are settled here.

Logged for the next version, none blocking as far as this thread can judge:

1. File names of an upload and `instance_ref` are not masked.
2. The stored receipt does not say that fields were masked.
3. Mail that is moved between two runs is found at the next whole reading, not at once.
4. A muted mark without an event stands on no page except Activity (N298).
5. `marked_by` of a file is typed by the operator. It is a typed field, so long digits in it are not masked, and the name is stored as it was sent (L238).
6. `folder_subject_id` comes with the step that builds `submit_findings`.
7. A mark that is held has no row in `source_event`; its line stands for it.
8. Home gives the notices as soon as part D of PA-02 brings their page.
9. L233: the key `mail_mark` has no kind, so two marks of different kinds in one item give CONFLICT_KEY, and the second is not stored.
10. L234: the pack R3 compares the brief word for word and does not know `masked`, so a brief with a long number is never marked as verified.
11. L235 and L236: masking takes more than meant in a few spellings ("SIN 2027", a date with spaces) and misses some unusual ones (digits beside a currency sign, a line break, `/`, `_`).
12. L237: a reading with more left that starts at the stored position closes the lines of notifications one range early.

Review round 1 (3a70e58), fixed: B22, the pack R10 let a message that is only read again set the end of a range, so unread mail before it was never read. The end is now the newest message that was read as new mail. The simulator did this already, and a test now holds both to it. L232, the same pass: the pack R1 takes the end of a range before it reads.

For other threads:

1. Thread A, PA-02 part D: `source.mute_sender` and `sender_counts` are what the resolution of an urgent notice calls. It answers false at the limit.
2. Thread C: Home has `unfiled_urgent_more` and `moved_mail_unknown`, a source has `muted_senders`, `unmuteSender` is a route, `closeException` takes `sender_counts`, and a row of evidence has `received_at`, `document_date` and `sender_calls_urgent`. No page is built for them.

## Stage 2

The Owner approved stage 2 on 1 January 2027. The steps of this thread are XO-01, KD-03, KD-04 and KD-02. Everything runs on simulators. At the end the thread stops at the Owner gate.

| Step | State |
| --- | --- |
| XO-01 Run protocol and operator packs | Done. Independent review: PASSED in round 1 at 4522eb4. Joined as migration 0034. Neon test project: PASSED at 0497a1e together with F-05, run 53084578109 |
| KD-03 Where a file lies, KD-04 OneDrive | Built, one delivery. Review passed in round 2, full GitHub run passed, joined at 4ce0e65 as migration 0038 (pull request 16). Neon test project: PASSED at 4ce0e65, run 53095024564 |
| KD-02 A file from the browser | Built, migration 0039. Independent review: PASSED in round 1 at f9bbe61. Full GitHub run: 2,247 tests passed. Joined at f9bbe61 (pull request 18). Neon test project: PASSED at f9bbe61, run 53099195142 |

### XO-01 Run protocol and operator packs

Built from pull request 2 at 3ae4aef (row A-87 and External Operator Contracts 02, 03, 04, 06, 09). Exit: each role's pack names its scopes, stop conditions and request keys. The harness replays a run deterministically. A failed message is found and read again, and a run with a hole is never closed as complete.

| Part | Where |
| --- | --- |
| What a run learns before it reads, which reports move a boundary, what a closing says | Migration 0034, 0050 in the reviewed commit |
| Fields of get_context, report_coverage and close_run | `packages/contracts/src/core` |
| Request keys, the ten roles and their text | `packages/contracts/src/operators`, written to `integrations/operators` by `npm run contracts:generate` |
| Simulated operator (R1, R2) and simulated mailbox | `packages/simulators/src/operator.ts` |
| Tests | `ops/db/test/run-protocol.db.test.ts`, `packages/contracts/test/operators.unit.test.ts`, `apps/api/test/run-protocol.handler.test.ts` |

The harness starts the same slot and the same notification again after the operator was killed at each single call, and compares everything that Aidar stores with a run that was not disturbed. It also loses every answer of a write once, with the write stored and not stored. The packs R1 and R2 can run on simulators. The other eight say for which step they wait and must not be installed before it. A real AI client, a real mailbox and an unattended run: NOT_RUN.

Choices in the code:

1. `access.run_is_whole` is replaced by `access.run_gaps`, which returns what is missing. An expired, paused, suspended or unverified source is missing. A disconnected or removed one is not expected (L3 of the DD-01 review).
2. A first range moves the boundary only when it starts at `slots_from` or earlier (L2 of the DD-01 review). The migration fills `slots_from` of older mail and calendar rows with the time at which the source was connected. An upgrade test therefore shows these rows as changed.
3. A count names only the gaps of the folder classes that it rests on, so a calendar that nobody reads leaves the mail count alone.
4. A health source with a gap makes the run close with gaps, and the list does not name it, because the receipt carries no health marker.
5. `end_position` can be null, when the provider gives none. The next range is then read by time.
6. A reference of Aidar holds no `=`. The packs write `~` for it, and the address of an original has `=` again (`storedRef` and `providerRef` in the contracts).

Logged, not blocking:

1. A connection with an announced folder and a folder in slots belongs whole to the function `mail_event`. No source has this today.
2. The gap of the evidence in `get_event` is still that of the whole source, not of its folder class.
3. A message that is sent again with `received_at` takes the next revision, which a later attempt could use too. Aidar then answers CONFLICT_KEY and stores nothing wrong. The answer `resend` comes with PA-04.
4. A calendar whose position has expired stays a gap for good. Before XO-03, with N196.
5. From the review (issuecomment-8272310824): L190 a client that may only write one person's health also sees a `personal` Inbox folder that carries the marker of that person. L191 a folder class without `slots_from` never gets a first boundary, so the step that connects mail has to set it. L192 a range report of an announced folder that failed is listed like a message. L193 a slot before the source was connected closes without a gap. L194 small gaps in the packs that cannot be installed yet. L189 is answered in the pack R1.

### KD-03 Where a file lies decides whether it counts, and KD-04 OneDrive

Built from pull request 2 at 71356af (rows A-78, A-85, A-86, A-90 and A-91, Data Design 08, folder rules 8, 9 and 14 to 16). KD-04 uses the same sweep with a second reader, so both are one delivery. Exit: a file deposited with the browser closed is found once, and the cases of KD-03 hold for both providers.

| Part | Where |
| --- | --- |
| The place of each item, questions by ID at the end of a sweep, the daily check of a stopped folder, `stopped_by` and `not_listed`, proposals on hold, the order of the jobs | Migration 0038 (0051 in the commit of the first review) |
| Questions, answers, resuming | `apps/worker/src/sweep.ts` |
| Readers of Google Drive and OneDrive | `apps/worker/src/drive.ts` |
| One simulated drive that answers as Google Drive v3 and as Microsoft Graph v1.0 | `packages/simulators/src/drive.ts` |
| Acceptance cases for both providers, with the real sweep and the real database | `apps/worker/test/placement.ts` |
| The built Worker from end to end | `apps/worker/test/sweep.handler.test.ts` |
| 20,000 files | `ops/db/test/source-scale.db.test.ts` |

The decision of the Owner on B14 is the first acceptance case: a file or a folder in the trash never counts as found, also when the provider still names its old folder. `placement.ts` also makes generated histories of moves, trash, deletion and exclusions, in the middle of a sweep too, and compares the end with what rule 9 says about the drive itself. `AIDAR_HISTORIES` sets their number, 12 by default.

Evidence is simulation only. A real drive, a real OneDrive account, an unattended run and a physical device: NOT_RUN. NOT_RUN as well, because the part does not exist yet: mail and note evidence after an account is connected again (N241, needs its rule before a real mailbox), items of the Inbox (PA-01), amounts (PA-04), and links that are only suggested, which no reading shows yet.

Solved here, from the lists below: points 3, 10, 15, 16, 17, 18 and 20 of "Logged, not blocking".

Choices in the code:

1. The questions of a sweep put folders before files. Which files of a missing folder are looked for first goes by folder and name only, because the sweep may not see proposals or records. Nothing is lost. The rest comes back with the next hourly sweep of the other folder.
2. When the provider answers other questions but not the one about an item, the item keeps its state, the class stays partial, and the next sweep asks again.
3. The longest wait of a folder counts from the last page that was read or the last attempt that failed. Otherwise an account that is out of order would take the first place in every hour.
4. A client without the right to read knowledge does not see that a proposal has a second source, so a proposal can be missing for it that the person still sees.
5. `source.withdraw` looks items up by a hash. With "not exists" the planner compared every item with every other one when it had not counted the rows again, and half of 20,000 files passed the 8 seconds.
6. OneDrive: the special folders `documents`, `music` and `approot` are ordinary. `photos`, `cameraroll` and any name that Aidar does not know stop the folder until the person answers. A notebook is one document and is not looked into. Albums and items of other drives are left out.
7. OneDrive: the next page is read at the address that the provider gave, as Microsoft asks. The address gets the sign-in only when it belongs to the service itself.
8. OneDrive: a page with a child that does not name the folder as its parent counts as not read, so a difference of the real service shows as a gap and not as missing files.

Logged, not blocking:

1. Settled: the time for withdrawing very many files. On the Neon test project at 0.25 CU a sweep withdrew 19,500 files in 1.5 seconds and a change of the scope 9,750 files in 1.0 second, against the limit of 8 seconds for a statement (run 53095024564, one run, the compute was awake). Above the limit a change is refused as a whole. The Neon run uses `ops/db/test/source-scale.db.test.ts` by its name.
2. **CP-08:** whether Graph answers 404 for an item in the recycle bin and for everything below a folder there, as the simulator does, and whether the IDs in `parentReference` are written exactly like the IDs of the folders. The pages of Microsoft do not say it. Reading a real OneDrive also needs OD-A12.
3. When a folder is stopped, the leases of the other folders of the same workspace end with it (the epoch of F-03). They are read in the next hour.
4. A Worker that is ended by the limit of its computing time would meet the same job first again.
5. From round 1 of the review (issuecomment-8273318208), for the next version: L206 a line of a failed read on hold is still shown by its ID, can be closed and counts in `open_failures`, for mail after a disconnect only. L207 `proposals_created` counts proposals on hold. L208 a folder that moved after it was listed in the same run is judged by its old place until the next sweep. L209 a folder that stopped before this migration has no `stopped_by`, so the daily check never takes it up; there is no live data yet. L210 `record_answers` does not move `turn_at`, so a folder with many questions keeps the first place.
6. L216, before the next version. A selected folder lies in a folder that left a place which is not read any more, because it was excluded or taken out of the choice before a sweep noticed the move. Aidar then still knows the old place of the folder around it. An exclusion of that old place hides the files of the selected folder until its own next sweep, and again with each later change. Nothing is lost.
7. `source.on_hold` is not used by `life.refuse_change` of DD-02, which has the same test for records in its own words.
8. L217. By the order of rule 8 one workspace whose folders have waited longest can take every place of one claim. The case of two handlers in `sweep.db.test.ts` covers the workspace that waited longest. Each page that is read moves its folder back, so no workspace waits for ever.

Round 1, on d8ad73a, did not pass. Corrected:

- B20, a selected folder in a folder that left another selected folder was hidden with each later removal. Only an exclusion on the way above a selected folder closes it now, as rule 9 says. A folder that is no longer at its stored place is not followed any further.
- Found while this was corrected, by a generated history: a sweep that broke off with open questions, which another sweep or the person then settled, failed in every later run, and its folder was never read again. The Worker now hands in that no question is left, and the database goes on.
- The case that only Google Drive can have is registered for Google Drive only. The report counts a skipped case as not passed.
- `apps/web/test/first-slice.interface.test.ts`, case 9, agreed with thread C: the row of the proposal keeps its state (folder rule 16). The two checks that no reading shows the note are as they were.

Round 2, on d93c24e with the test of 4ce0e65, passed without a blocking finding (issuecomment-8273892656). A cure for L216: when the way up that was read names another parent than the stored one, store it.

### KD-02 A file from the browser

Built from pull request 2 at 71356af (row A-90, points N250 and N251, API contract 05C, An upload from the browser, and `source.upload` in Data Design 08). Exit: one receipt per revision. An interrupted upload goes on. Aidar stores no content of a file.

| Part | Where |
| --- | --- |
| `source.upload`, its address, its end, `api.open_upload`, `api.keep_upload`, `api.complete_upload` | Migration 0039 |
| One function that stores a file, for the sweep and for the upload: `source.register_item` | The same migration. It is cut out of `api.record_page` |
| The two routes | `apps/api/src/uploads.ts` |
| A secret of a provider, encrypted for the database (`Vault.encrypt`) | `apps/api/src/credential.ts` |
| Opening an upload and reading one file at Google Drive | `apps/worker/src/drive.ts` |
| Simulated uploads in pieces | `packages/simulators/src/drive.ts` |
| Tests | `ops/db/test/upload.db.test.ts`, `apps/api/test/uploads.handler.test.ts`, `credential` and `drive.unit.test.ts` |

Evidence is simulation only. A real Google Drive, a real browser and a real telephone: NOT_RUN. Without the simulated drive both routes answer CAPABILITY_BLOCKED, and so does every OneDrive folder.

Choices in the code:

1. The address is encrypted with AES-GCM. The key is made from the credential key of the Worker, and the text is bound to the deployment and to its own row, so a copied value opens nowhere else. `key_no` is 1. The runtime role cannot read the column. `source.upload_address` gives it only in a request of the person who opened the upload, while that is open. The release check refuses any other reader.
2. A folder that ends, a source that is disconnected and a workspace that is no longer active empty the address by a trigger, whoever makes the change. A pause does not.
3. An upload is a write in two steps. Its receipt is made in the first one, so a repeated key after an outage answers REPLAY with an address. When the upload has ended, the same key answers REPLAY with `upload_url` null, and the page takes a new key.
4. The receipt of a completed upload is the one of the revision, also when a sweep wrote it first.
5. An Inbox folder with the purpose for validated envelopes (`exchange_b`) is refused: nobody places a file there by hand (TA 09).
6. The three limits can be made stricter for a workspace in `ops.config` (`upload.max_bytes`, `upload.max_open`, `upload.types`). They can not be made wider there.
7. An upload that never got an address counts for the limit of 20 for ten minutes.
8. Google is asked with `ignoreDefaultVisibility`, so that the default of a company never shows the new file to others.

For other threads:

1. Thread C: `connect-src` gets `https://www.googleapis.com/upload/drive/v3/files` with the page that uploads (N251). The browser sends the bytes to the address in `upload_url`, which always begins with this path, and to no other address. The Worker refuses an address of Google that does not.
2. DD-04: the daily run sets uploads that are over to `expired`, with `ended_at` = `expires_at` (N250) and without address and `key_no`, and removes rows 30 days after `ended_at`. Until then an address that is over stays encrypted in its row until the same person opens the next upload. It is never given out.
3. PA-01: no reading names `folder_binding_id` yet, which the browser has to send. The Inbox page needs it from the reading of the Inbox.

Logged, not blocking:

1. **CP-07:** N240. Whether a browser on another address may send to a session of Google, and whether an address can be ended before its week is over. Aidar forgets an address, but Google goes on taking it.
2. For a health folder the person needs the right to read and the right to write. With the right to write alone the folder is not found, as for every other reading of the sources.
3. When the file is changed at the provider between the reading of the Worker and a sweep in the same second, the older revision can be the current one until the next sweep.
4. A picture with the type `image/heif` is refused. The list of the design names HEIC only.
5. An upload that was refused at `complete` leaves its file in the drive. The sweep stores it by its own rules, also with a type that is not on the list. The contract says so (rule 8).
6. L218. The same key still answers with the address of an open upload after its Inbox was excluded or its source was paused. Contract rule 3 says that such a folder opens nothing. The person can go on sending into their own drive, but `complete` refuses and Aidar stores nothing.
7. L219. The comparison of the health marker with an empty list of write rights would refuse every Inbox. An account always holds the rights for its own person, so this is not reachable today. Migration 0032 has the same pattern.

Round 1 of the review, on f9bbe61, passed without a blocking finding (issuecomment-8274094106).

## Stage 1: KD-01 passed its independent review and is joined with DD-01

The Owner continued the work on 31 December 2026 and set a gate at the end of every stage. KD-01 is the whole part of this thread in stage 1.

| Part of KD-01 | Where |
| --- | --- |
| Neutral title for a marked event (R-N10) | Migration 0030 |
| Account registry, scope rules, folder purposes, withdrawal in the transaction of the change | Migration 0031 |
| Sweep folder by folder, with exclusions, inner selected folders and special locations, on the simulated drive | Migration 0031, `apps/worker/src/sweep.ts` |
| Contract of the three source routes: list, preview, change | `packages/contracts/src/knowledge` |
| The three source routes | Migration 0032, `apps/api/src/source-folders.ts`, `handlers.ts` |
| Shared drives and shortcuts refused by a reason of their own | `apps/worker/src/drive.ts` |
| Inbox folders first when jobs are claimed (Data Design 08, rule 8) | Migration 0032 |

Tests: `apps/api/test/sources.handler.test.ts` (the 20 that were written first, and 5 more), `ops/db/test/scope`, `sweep`, `source-choice` and `source-scale.db.test.ts`, `apps/worker/test/sweep.handler` and `drive.unit.test.ts`. The results on GitHub stand in the pull request. The Neon test project, a real database provider: PASSED at 3d3f8af, see below. A real drive, an unattended run and a physical device: NOT_RUN.

### Review

Round 1 of the independent review, on 3245be6, did not pass (pull request 11, issuecomment-8268652336). Its two blocking findings are corrected:

- B16, a selected folder that is deleted or in the trash kept its files available. The Worker now says `root_gone` when the provider answers so for the selected folder itself. The database keeps it in `drive_binding.root_gone_at`, and everything below is revoked in the same transaction. When the person starts the folder again, the files come back with the sweep that sees them.
- B17, an exclusion or a disconnect did nothing for a health folder whose right the owner had lost. `source.withdraw` and the new `source.end_folders` run as `aidar_ctx` and reach every row of the source. The number in the preview and in the answer counts all of them, as the contract says.

Round 2, on 3245be6..09a5c90, passed without a new blocking finding (issuecomment-8269761993). Its points L169 to L172 are logged below.

### Joined with the common branch

The migrations 0050, 0051 and 0052 of the reviewed commit are now 0030, 0031 and 0032. What changed in them and beside them:

1. 0031 adds the foreign key from `source.intake` to `source.folder_binding`. Forced row security is lifted on both tables for that change only.
2. 0022 of DD-01 already had policies with the name `ctx_read` on `source.connection` and `source.coverage`, for one workspace. Policies add up, so with the wide ones of KD-01 `access.run_is_whole` would have counted sources that the same account has in another workspace, and a run that was read completely would have been recorded with gaps. 0031 replaces the two policies, leaves `aidar_ctx` only the columns of the two tables that its functions use, and lets `access.run_is_whole` name its own workspace. The test in `operator.db.test.ts`, "asks nothing about a source that the same account has in another workspace", failed before that.
3. The restore drill has one rule for `ended_at`: an exclusion that the copy holds stays, a boundary ends with its folder, anything else ends at the earlier end.
4. `source.scope_rule` and `source.folder_binding` stand in `SLICE_TABLES`, and the seed fills them.

Round 3, the last one, covered only these changes and passed at 3d3f8af (issuecomment-8269855898). Nothing but these notes changed after it.

| Check at 3d3f8af | Result |
| --- | --- |
| Full run on GitHub, 53067066066 | PASSED, 1,592 tests |
| Neon test project, run 53067668757 of the test environment thread | PASSED: upgrade from 3a7fb5b with 234 rows in 49 tables unchanged, and fresh install, 25 conformance tests each. The source routes were not called there |

Whole suite in the development container after the joining: 1,592 of 1,592 passed. An upgrade of a database with rows, from 0026 to 0032: 220 rows in 47 tables unchanged, release check passed.

### Next action

Done: the Owner approved stage 2, see above.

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

1. The migrations had the provisional numbers 0050 to 0052 until the joining.
2. They change parts of other threads: `source.drive_item.parent_ref`, and in place `life.record_buckets`, `api.close_exception`, `api.open_original` and the readers of a title. `packages/contracts` has a new optional field `refusal` on an operation.
3. `scope_rule` has a third kind, `selected`: the boundary that the sweep of an outer folder sees, also when the inner folder belongs to somebody's health.
4. A root that is missing or not readable is stopped as unverified. A refused credential and an outage are tried again.
5. A sweep that stops a root raises the version of its source.
6. The claim order needs no column. Migration 0032 edits `ops.claim_jobs` of thread A in place: jobs of a folder with an active Inbox purpose come first, then by due time. For it `aidar_ctx` may read three columns of `source.folder_binding`, with one line in `CONTROL_POLICIES`.
7. A sweep locks the connection before its folder, in the same order as a change of a person, so the two can not block each other.
8. A preview runs in a transaction that may write, because it applies the choice and takes it back. It leaves no row, no receipt and no job.
9. A health folder that the caller may not write for stays as it is in an unchanged choice. It can not be changed or left out. A disconnect ends it like every other folder, and so does an exclusion above it when the caller has lost the right to read it too. With only the right to write lost, the exclusion is refused, see L169.
10. What a hundred new rules withdraw is withdrawn once for all of them, and without the compiler of the planner. Before that, 100 exclusions on 20,000 items passed the limit of 8 seconds for a statement.
11. `aidar_ctx` has more rights than the design gives it (section 04): it reads references and states, without names or texts, and one marker, that of a connection, which `access.run_is_whole` needs, in 15 tables of source, life, knowledge and ops, and its policies for a change allow only an end. The design names a role of its own, `aidar_marker`, for the health marker. Answer of the architecture thread (N224 in pull request 2): the three functions stay as they are and move to a new role, `aidar_closer`, with the first migration of PA-02, at the latest before live data. Until then no other function uses these rights.
12. The answer 404 of Google Drive counts as deleted. The provider gives the same answer when the account has lost the access to a folder. In both cases the files are out of reach, and they come back when a sweep sees them again.

## Logged, not blocking

Points 3, 10, 15 to 18 and 20 are solved by KD-03. Point 2 stays until stage 3: a known file that moves into or out of a health folder is on hold.

1. A special location above a selected folder does not stop the sweep.
2. A file that moved into or out of a health folder is held, and the class stays partial until intake is built. The same holds for older files after the destination of a folder changed to health.
3. After a folder is selected again, only the evidence of the current revision comes back.
4. Corrected after round 1 of the review, see B17.
5. A folder for the Inbox only must be left out by the knowledge readers of KD-05 and KD-07.
6. A folder binding without the knowledge purpose from before migration 0031 has no Inbox purpose after the upgrade.
7. Too many folders or exclusions answer `issue.out_of_range`, not a reason of their own.
8. Replacing an outer folder by one inside it withdraws the files until the next sweep.
9. `private_folders` as a confirmation for OneDrive is an own reading of the design.
10. **Before a real drive is connected:** one change that withdraws very many files at once is limited by the 8 seconds of a statement. In the development container 19,500 files took 4.6 seconds, nearly all of it in the triggers of each evidence row. Above the limit the change is refused as a whole and nothing is stored. Settled in stage 2, see the first logged point of KD-03.
11. An exclusion with a wrong drive reference is stored as it was sent. It is not compared with the drive.
12. The jobs of a removed folder stay in the queue and end at once, once a day.
13. One test of the interface, "shows its evidence in a sheet that closes back onto the record", failed three times in a row and then passed 14 times with the same code of the page. Its helper waits for a request of the browser that never reports its end. Thread C has a correction for the icon of the tab in `apps/web/test/phone.ts` (pull request 9), which fits the symptom. This branch does not change `apps/web`.
14. Done at the joining: the foreign key from `source.intake` and the comparison rule for `ended_at`.
15. L166 of the review: a folder that is selected inside another one with both purposes off keeps the files that the outer sweep had read before. An exclusion works. `source.withdraw` goes by the selected folder of an item and not by its place.
16. L167: Inbox folders always rank first. With nine or more due in every hour of one workspace, knowledge folders would never be claimed. The gap shows in the coverage.
17. L168: when the first folder of a run needs more than about 27 reads for its way up and down, it is stopped as unverified although both ways are inside their limits.
18. A selected folder that was stopped for another reason is not read any more. When it is deleted after that, its files stay available until the person looks at the folder, removes it or disconnects.
19. L169: when only the right to write is lost and the right to read is held, an exclusion above the health folder is refused. A disconnect works.
20. **Before a real drive is connected:** L170. A folder that was deleted in the drive and restored there stays empty in Aidar until its settings are saved again, and nothing says why: only the state `unverified` shows. A proposal that was withdrawn with its evidence does not come back.
21. L171: a health folder whose owner lost both rights is not swept, so a later deletion in the drive is not noticed there. Same kind as point 18.
22. L172: `source.count_evidence` checks the workspace and not the owner of the source. The routes pass only sources of the caller. See addition 11.
23. L173: when the three functions move to `aidar_closer`, the wide policies on `source.connection` and `source.coverage` become narrow again, for one workspace, as DD-01 had them.
