# Working slice: notes for the reviewer

Baselines: PR 2 at 5e032d7 (architecture, contracts, data design, plan), PR 1 at 780d474 (fixtures), PR 4 at 46421f0 (screens). Synthetic data only.

This file lists what the slice decided where a design left room, where it differs from a design, and what it leaves to a later step. An entry is removed when a design takes it over.

## W-01, data

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 1 | life.event_evidence links an event to its evidence with role, amount, currency and revision | The comparison needs typed amounts for each document, and a withdrawn document must take its amount along |
| 2 | life.event has no current_version_id. row_version is the number of the current version | One value instead of two that could differ |
| 3 | source.connection has a column kind (mail, calendar, drive, tasks, meeting_notes, wellness) | A count depends on kinds of source |
| 4 | life.proposal has changes_provider | Pending write-back counts only changes at a provider |
| 5 | SRC-A-OD2 is seeded as removed | BRD SCOPE-04: nothing of it is ever read, so no count may wait for it |
| 6 | Left to their owning steps: source.intake, folder_binding and filing (PA-01), scope_rule (KD-01), external_target and effect (PA-02), report.projection (DD-03), meeting_claim and the knowledge tables (W-06) | Development Plan section 10: a table has one owning step |

## W-02, reads

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 7 | A snapshot is not stored. Its reference names the grant epoch, the change number and the instant. A list computes the same sets again at that instant and answers STALE_CURSOR once anything was written, access changed, or 24 hours passed | A read writes nothing and needs one round trip. A stored snapshot would add a write to every opening of Home |
| 8 | Sources that a count waits for: mail, calendar and drive. Tasks, notes and wellness do not make a count of this slice uncertain | Data Design 05 names only the first three for these counts |
| 9 | A workspace without a source of a kind gets the gap reference none.mail or none.calendar | The contract asks for a reference with every unknown count |
| 10 | A known count above zero with a gap is a lower bound (at_least). Only a zero becomes unknown | Data Design 05 |
| 11 | A reminder is active from its day on, in the zone of the workspace | FX-DAY-0212: a reminder that was deferred to a later day is in no count |
| 12 | A processing failure stands after everything due today and before other approvals | The design gives no place for it. The evening screen of the mock-ups leads with it when nothing is due |
| 13 | GET /events/{id} accepts an item and a proposal too, and answers in the same shape. An item of an event opens the event | A row of Home must lead somewhere, and the contract has one detail route |
| 14 | ETag of Home is a digest over the change number, valid_until, coverage and data. The contract speaks of the change number | The change number alone would answer 304 while an item has become overdue |
| 15 | ETag of a detail is the version, for If-Match. It gives no 304 | Coverage and withdrawn evidence change without a new version |
| 16 | The policy reference is shown with its last three characters | FX-RENEWAL shows "policy ending 417" |
| 17 | The addresses of OneDrive and Gmail pages are not verified with a real provider. Google Drive and Outlook follow documented forms | Real provider evidence belongs to CP-03 and CP-04. Status NOT_RUN |

## W-02, writes

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 18 | The input of submit_event names no issuer. One event with the same policy and term is taken. With two, the submission is held | Contract v0. Issuer, policy and term identify an event (TA 07A) |
| 19 | A quote replaces another one only when its source gives a later time: received_at of a message, the time of change of a file, and inside one file the revision. An older one is linked as support with its amount and replaces nothing. Changed by the review, see notes 118 and 119 | Messages are processed in any order |
| 20 | A held submission reads back at /api/v1/home | It has no effect that a detail could show |
| 21 | A refused write of a client leaves one exception for each caller, operation and request key. A refused write of a person leaves an audit row only, except a held one | The person sees the refusal at once |
| 22 | ops.exception has a column business_key, a digest. A later write of the same record closes the line | Data Design 09, Refused writes |
| 23 | The expected version of a closure is in the body, and If-Match is not read | Contract v0, CloseExceptionInput |
| 24 | PATCH /events/{id} still answers CAPABILITY_BLOCKED | It is in contract v0 and in no W step |

## W-03, the operator over MCP

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 25 | access.writer_role holds one client for each function (mail_event, mail_slot, morning_brief). The first connected client whose scopes cover a function takes it. Another client takes it only after that connection has ended. The assignment is an audit line | TA MCP-03 asks for one designated writer. No route of the contract assigns or moves the role, so this is a point for the architecture track |
| 26 | A source that announces each message belongs to mail_event, every other mail or calendar source to mail_slot. A person who writes over REST needs no role | The contract names functions, not sources |
| 27 | A client that is not the writer gets DENIED and leaves an audit line, no exception | Data Design 09: a refusal for reasons of authorization is an audit event only |
| 28 | The scope of a tool is checked in the database as well, in access.require_route. A test compares access.tools with the contract | A purpose that another scope brings along must not open a tool |
| 29 | A refusal of a known caller by the database (SQLSTATE 42501) is reported by the Worker in a second call, for people and clients | The refusal ends its transaction, and an audit row in it would be lost. This is the only case with two database requests |
| 30 | Token events and refused calls are audit lines that do not move the change number | They change nothing that a person sees, and an hourly refresh would end every open list |
| 31 | An attempt without a known credential leaves no audit line, and neither does the opening of an original | The first has no workspace. The second is a read, and TA SAFE-02 names source openings, so it is open for a later step |
| 32 | Context.boundaries has a new field binding | submit_event needs the connection as its source, and no other answer named it. Additive change of contract v0 |
| 33 | A completed range moves the boundary only when it starts at the stored position, or without a position at or before the boundary in time. A range that starts elsewhere is stored as an outcome and moves nothing | A hole must not look verified |
| 34 | A report of a read later than now, or of a slot that has not begun, is INVALID | A boundary in the future would hide slots that nobody has read |
| 35 | A failed, held or partial message of an event source is one open exception for each message. source.coverage.open_failures is the number of those lines | A later success and the decision of a person both lower it |
| 36 | close_run answers closed only when each folder of the slot was reported as completed, or no message of an event source is open. A brief is always closed_with_gaps until PA-03 stores editions | A closure must not claim more than Aidar can show |
| 37 | A source with a health mark is not in the coverage of a run, so its slot closes with gaps | The row of the run is shared by all sources |
| 38 | close_run needs aidar.brief.write, as the contract says, also for a mail run | An operator for mail only cannot close its run. Point for the architecture track |
| 39 | tools/list names the tools that are built. A tool of the contract that is not built answers CAPABILITY_BLOCKED | A client should not plan with it |
| 40 | The endpoint answers in JSON and opens no stream. GET and DELETE get 405. Protocol versions 2025-11-25 and 2025-06-18 | MCP allows a server without a stream and without a session. A Worker request stays short |
| 41 | A redirect address of a client is https, or http on localhost, 127.0.0.1 or [::1] | Architecture track, RFC 8252. The registered address must match exactly, also in its port |

## W-04, the sweep of a drive

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 42 | ops.job has account_id, object_id and recurring. A job acts for one person, and at every request it holds what was handed to it cut to what the person holds then | Finding N4. A suspended account, a changed role and a right that ends by date all count at once |
| 43 | Each selected root brings one recurring job, for the owner of the source. Nobody else can select a root of that source | One lease for each root, and no authority that the owner does not have |
| 44 | A recurring job gets the grant epoch of now at each claim and waits while its person or workspace is suspended. Any other job is still blocked when the epoch changed | Its scope is cut to the rights of now, so a new epoch must not end the sweeps for good |
| 45 | The claim takes the oldest job of every workspace before the second one of any | TA JOB-02, fairness |
| 46 | The boundary of a sweep is its start, not its end, also when it was interrupted for hours. Slots that passed meanwhile are due at once | A file that came during the sweep may have been missed |
| 47 | A folder class is as complete as its least complete active root. A paused root is not waited for | Data Design 08, rule 5. The person paused it |
| 48 | Only documents directly under the root are registered. Folders and shortcuts are left out, and a file that is no longer listed is not marked as removed | Scope rules and exclusions come with KD-01, removal with KD-03. Until then the slice claims neither |
| 49 | A file that moved between a health folder and another one is not registered. The sweep ends as partial and the gap stays visible | What happens to its older revisions is not decided. Point for KD-01 |
| 50 | A failed read waits 50, 100, 200 and then 400 minutes. There is no jitter | The sweep runs once an hour, so jitter would have no effect. 50 minutes let the next sweep find the job due |
| 51 | One invocation takes at most 9 roots and stays under 50 outgoing requests. Roots beyond that wait for the next hour | TA EDGE-07. With more than 9 due roots at one slot some are verified after the grace of 60 minutes and show as delayed until then |
| 52 | A sweep moves the change number only when it registered something or when the state of the source changed | An hourly sweep without news must not end every open list |
| 53 | The reader of Google Drive accepts only a simulator, on a name under .test. A OneDrive source answers not_connected and shows as a gap | No step has stored a token for a connection yet. A real provider is NOT_RUN |
| 54 | No schedule is configured. The handler does nothing without AIDAR_JOB_CREDENTIAL and AIDAR_ACTIVE_ZONES | A production schedule needs the Owner's authorization |
| 55 | Each finished sweep leaves one row in ops.run, about 15 a day for an hourly root | Retention belongs to the daily maintenance run |

## W-05, the interface

| No. | Decision or difference | Reason |
| --- | --- | --- |
| 56 | The screens are built from PR 4 at 46421f0: sign-in, Today, the attention list with today's agenda, one record, its evidence, not found. Sources and coverage and a small menu are added | A coverage gap needs a place that explains it, and signing out needs one too |
| 57 | One theme (Classical Heritage) and one density. The design has no dark theme, so the interface looks the same under both settings of the phone. The accessibility checks run under both | Themes, density and a dark theme belong to UX-01. Point for the UX track |
| 58 | Charts are HTML and CSS: bars, the strip of the day, the evidence map. Each one stands beside a table with the same data. No chart library yet | The words in a chart grow with the type size, and the page stays small. ECharts and Cytoscape come with UX-04 |
| 59 | The evidence map is drawn for up to four sources. Beyond that the table stands alone | More nodes are not readable at a width of 390 |
| 60 | A record is overdue on its own page when its recorded time has passed, by the same rule as in the list | EventDetail.due holds the day only. The time stands in the facts |
| 61 | A new count waits as a line to tap. When a list no longer belongs to the shown count, both are counted again together and the page says so | Nothing moves under the finger, and a number never opens another set |
| 62 | The line names the time of the new count and not how many items are new | The contract does not say it, and a difference of two totals can be wrong |
| 63 | Today is asked again once a minute while the page is visible, every five minutes after ten minutes without a touch, and not in the background | Free limits of the Worker and of the database |
| 64 | Nothing about the person is stored on the device. The storage of the tab holds an opaque account reference, to clear the other person's pages. The device keeps the chosen language | PUB-03 |
| 65 | The service worker stores the files of one build by name. An address of a screen is asked from the network first, and the stored shell answers only without a connection | It never stores an answer to an address that a person opened |
| 66 | A refused navigation leads to a page of the interface: a stopped sign-in to `/?sign_in=...`, a refused original to `/original?reason=...`. A call by the program gets the error of the contract as before | A person must not land on a JSON text |
| 67 | Decisions, deferring, corrections, connecting a source, the closing of an unfiled urgent line, search, Knowledge, Health and Inbox say that they are not built yet | Their steps are PA-01, PA-02, OP-04, KD and UX |
| 68 | A processing failure on Today opens Sources and coverage | A failure has no record of its own to open |
| 69 | The tests of the service now run with the static files and the routing of the release, over HTTPS | The rule for which address the Worker answers is part of what is tested |
| 70 | The fast workflow runs the interface tests when apps/web or a shared file changed. The full workflow always runs them | They need a browser and about a minute |
| 71 | Physical iPhone, installation to the Home Screen and VoiceOver are NOT_RUN. The interface tests are Chromium with the measures of the phone | Separate evidence class |
| 72 | A row of a list wraps between words also in a wider face, and the build does not depend on an installed font | Found on the GitHub runner, which has no Inter |
| 73 | The test of the size limit reads the answer of a small refused body | The first form closed the connection of the next test. The limit itself is unchanged |

## W-06, the two clocks

| No | What was chosen | Why |
| --- | --- | --- |
| 74 | recorded_at and superseded_at come from the decision, one instant for all rows of one correction | The knowledge clock has no gap and no overlap inside a transaction |
| 75 | Every answer comes from the replay of the usable assertions. The stored remainder rows are never read for an answer, and a test compares both | Data Design 10. A withdrawn source must leave no trace |
| 76 | The assertion index holds valid_from as well, and an assertion that was replaced at the instant at which it became known is left out | One row per instant also for two decisions at the same moment |
| 77 | The correction takes a list of assertions. A relation with two target nodes is not built | KD-07 owns relations |
| 78 | The expected version is compared with the visible rows that overlap the corrected days. A correction of a claim has no end, so it also replaces a value that was planned for later when the person saw a matching version | To settle with KD-07: show the later value before the answer |
| 79 | Which facts have one value is fixed in knowledge.single_valued. The slice knows weekly_review_day | KD-01 brings the vocabulary |
| 80 | A day of a fact begins at midnight in the zone of the workspace, and its instant is stored | A later change of the zone of a workspace must recompute these days. Not possible in the interface yet |
| 81 | Evidence with a health marker cannot support a fact without one. The answer is NOT_FOUND | A fact would otherwise tell a reader without the right that the document exists |
| 82 | A note and its claims take the health marker from the binding of the folder, by trigger. Notes, claims and nodes are roots of the access rules, not children | Settles for XO-06 where the marker comes from |
| 83 | A confirmed review day moves no calendar. It creates one proposal for the series, measured against the weekday that the calendar has now, and replaces an unapproved earlier one of the same series. When the calendar already has the day, there is no proposal | FX-NORTHWIND, side effects |
| 84 | A proposal that nobody approved is withdrawn with its source, unless its decision has another available source | FX-NORTHWIND, PROP-NW-SERIES. The job of KD-03 that revokes needs the right to write there |
| 85 | An accepted action becomes one open item. A named owner is somebody else, so the item waits for that person. Without a name it is open. An accepted question creates nothing | Nothing is invented |
| 86 | A decision that names no fact is refused with an issue on the claim | It needs the relation editor of KD-07 |
| 87 | A refusal or a deferral can be taken back until a newer revision of the note arrives | The newer claim replaces the old one |
| 88 | An action that waits for an answer stands on Today under the open items without a date, and in no count of attention | FX-DAY-0212: one entry, no bucket |
| 89 | Additions to the contract: expected_fact_version, corrected.value and note_revision_id in the review, fact_version and fact_value in STALE_VERSION, versions, effects and values in the history, a start of an interval that is not limited, and next_cursor in a tool result | Additive. For the architecture track to take over |
| 90 | The tools of later steps answer CAPABILITY_BLOCKED from the list of pending tools, now that every tool of contract v0 is built | Same behaviour as before for a client |
| 91 | The daily log keeps the line of a correction whose source was withdrawn. No route shows the log yet | The step that shows it must leave such a line out |
| 92 | After a withdrawal two visible rows can carry the identifier of the same assertion. A person who confirms on the older of them is not stopped | Small window, next version |
| 93 | POST /edges/{id}/decisions, the removal job, the suppression rules and the submission of claims by an operator are not built | KD-07, KD-03, KD-01, XO-06 |

## W-07, the first working path

| No | What was chosen | Why |
| --- | --- | --- |
| 94 | The brief and the page are computed for each request from rows that the caller may see now, in one round trip, without a model call and without storing anything | TA 08B and 14C. A withdrawn source is gone at the next request |
| 95 | A brief exists for a calendar entry with a start that is not about health. Every other identifier gives one NOT_FOUND | No hint |
| 96 | The entries of a brief are those of the same series or project before the meeting. The last meeting is the confirmed occurrence of the series before it. Lines of its own notes never appear | FX-MEETING, expected |
| 97 | At an earlier knowledge time, records written later are left out. The state of an open item is the one of today | An open item has no second clock |
| 98 | At most 20 lines of one kind in a brief and 50 on a page. The counts of the brief are exact | Size on a phone |
| 99 | Coverage names the notes of each folder, mail, calendar and drive apart. Notes are always partial, because the provider gives 30 days. Suspended, unverified or paused folders are unverified, and their notes are not used | FX-MEETING, readable_range, MF-2 and MF-3. The codes for a restricted folder, a rate limit and a missing folder filter are written by XO-06 |
| 100 | A suggestion comes from one recorded gap by a rule: an awaited answer, or an open item without a date. At most five | No model, no invented fact |
| 101 | The page of a subject is asked by its identifier. Aliases as input, the index, own notes and pins are not built | KD-08 |
| 102 | The line What changed comes from the replay, so a correction whose source was withdrawn leaves nothing | FX-WIKI |
| 103 | Health items, health meetings and health subjects appear neither in a brief nor on a page | They belong to the Health screens |
| 104 | The changed document of the brief is made up in the test seed (Scope summary draft). FX-MEETING asks for one and names none | Request to the requirements track: a fixture identifier for it |
| 105 | In the scene of the evening a failed read stands in for the failed change of the preparation task | The record of an effect at a provider belongs to PA-02 |
| 106 | Migration 0016 corrects the first day of an accepted decision in the brief, which was shown one day early, and lets the list of claims be asked for one claim. Each claim now names its fact | Found while the screens were built. Additive to the contract |
| 107 | The day of "As known on" means what Aidar knew at the end of that day. The last day of a period is shown as a day on which the value still applied | The service counts to the first day after it |
| 108 | After an answer whose receipt was lost, the phone reads the claim again before it says anything. Only when that is not possible either does it say "Outcome unknown", and a second press sends the same idempotency key | No answer counts twice |
| 109 | For a decision that differs from a confirmed fact the person says whether it corrects earlier knowledge or is a later change. A later change starts today unless another day is chosen | FX-NORTHWIND, the two kinds of change |
| 110 | An accepted claim offers its history and no correction. A refusal asks for no reason. The brief has no link into the calendar of the provider, and own notes on a page are not built | Differences from UX 17.1, 17.2 and 18.2, for the steps KD-07, KD-08 and PA-02 |
| 111 | The ten steps of FX-FIRST-SLICE run in one test, `apps/web/test/first-slice.interface.test.ts`: the phone screens, the API, an AI client over MCP and the hourly job on one database, then on a restored one | Exit criterion of W-07. The job registers files of the simulated drive in the same run, because no step of the fixture names a job |
| 112 | The published questions are asked at noon on 13 February with the change in force, and once more with the note withdrawn at 09:00. The clock of the test goes back between the two | The two cases of FX-NORTHWIND exclude each other on one timeline |
| 113 | The withdrawal of the note is written directly into the database. No route or operator can withdraw a source yet | KD-03 |
| 114 | "AI off" is shown by what a Worker calls: its database, the sign-in providers and the simulated drive, and no other host | No model interface exists in the product |
| 115 | Built of drill D1: a full copy read with the export role in one snapshot and compared with the census, its restore into an empty migrated database, a check of every reference, equal digests, the restrictions made after the copy, and the end of every credential from before it. It is test support, `ops/db/test/drill.ts` | The part that step 9 needs |
| 116 | Not built of drill D1, state NOT_RUN: incremental sets and their order, changes and late commits during a copy, forget requests, folder exclusions, the withdrawal of rows that the capture no longer holds, the cross-check with the journal, a restore without a capture, encryption, the restore role and the kit | DD-05 and DD-06 |

## W-08, fixes after round 1 of the independent review

Migration `0017_W-08_marker_and_order.sql`. The review is in the pull request.

| No | What was chosen | Why |
| --- | --- | --- |
| 117 | A submission takes its health marker from the evidence, else from the connection, and every row carries it: evidence, event, open item, log entry, source event, receipt, audit row and the line of a refused write. Behind every writing function a trigger refuses an unmarked row that hangs on a marked connection, event or piece of evidence. One policy may stand once for each marker, so the business key of an event includes it | Data Design 05, rules 1, 3 and 4. An event never joins sources with different markers, and a caller without health access meets no violated key that would tell of a marked event |
| 118 | submit_event has a new optional field source.received_at, the time at which the provider received the message. It is refused for a file, whose time Aidar knows, and when it lies more than five minutes ahead | The contract had no time of a message. Additive change of contract v0, for the architecture track to take over |
| 119 | When another amount arrives and the order is not known, because a time is missing or both are equal, the submission is HELD and leaves a line for a person. The earlier amount stays. The same message can be sent again with its time, under a new request key. A time once given does not change | Neither amount may win by the order of processing |
| 120 | An older quote that arrives late does not appear among the replaced quotes of the detail. When every newer source is withdrawn, the last recorded quote before it is current again, not this one | Next version |
| 121 | "Verified across N sources" and "Every source was verified" are said only when no source has a gap. The line of the next appointment names the calendar as verified only while every calendar source is, with the day when it is another one | A count of Aidar's own records can be certain while a source is not |

## F-04 follow-up, the access of an AI client

Migration `0018_F-04_client_grant.sql`. Built from the architecture track at 82e2e16 (rows A-22 to A-26 and A-35) and the fixture FX-CLIENT-ALLOW of the requirements track at 5079387.

| No | What was chosen | Why |
| --- | --- | --- |
| 122 | A grant is never changed, only ended. Its scopes and its two lists of people are therefore no restricting columns, and only the end of a grant is journalled | More access is a new grant. The old one ends when the new one connects |
| 123 | An access that was allowed and never connected ends at the next answer of the same person, with the reason never_connected, once its code and its request are over. If a person ends an access, an addition that waits for it ends too | No timer touches the database for it |
| 124 | The database keeps the digest of an answered request for one day. The digest is unique over all accounts, so one request has one answer also in two tabs or two accounts | The request itself ends after ten minutes |
| 125 | A metadata document without a cache header is read again each time. A kept one lives in the memory of one Worker instance, 50 at most | The contract keeps a document as long as its header says |
| 126 | A request with a wrong parameter goes back to the client only when the client is registered. For any other the address was not checked yet, so the page of Aidar opens without a link | Rule 7. Otherwise anybody could use Aidar to send a person to any address |
| 127 | GET /clients and the page show only the health rights that the person holds now. A right that ended is not shown on the access that once held it | What a client can reach is what both hold |
| 128 | Grants from before this step become registered ones, with the host of their last code as address. One that held a health scope without a person ends | Test databases only |
| 129 | FX-CLIENT-ALLOW gives as client_address the origin of the assistant. The contract shows the address of the document. The tests take the origin as the host and name a document below it | For the requirements track |
| 130 | CA-12 of the fixture names the outcome DENIED. A client token on a route of the session gets UNAUTHENTICATED with status 401, because it is no session at all. Nothing is allowed in both readings | For the requirements track |
| 131 | Not built yet: the page SCR-ALLOW with its text for problem=request_not_trusted, the list of clients and of the four functions in SCR-SOURCES, dynamic registration, a free port on the device for a program there | Before CP-03 and CP-04, in the thread that owns the app. Dynamic registration only if a required client supports nothing else |

The designated writer of a function (rows A-38 and A-39), migration `0019_F-04_designated_writer.sql`:

| No | What was chosen | Why |
| --- | --- | --- |
| 132 | A trigger on the end of an access empties its functions, so revocation, replacement, reuse of a token, a drill and a restore all do it in the same transaction | A function never stays with an access that has ended |
| 133 | Naming a writer locks the access and then the function. Ending an access takes the same order. A write takes the share lock of the function only | A move waits for a write that has begun, and no function goes to an access that ends at that moment |
| 134 | A function that never had a writer is listed with version 0 and no row. The first answer of the person makes the row | A person can leave a function open before any client is connected |
| 135 | A client reads and reports only the sources that its own account connected. A source of another member answers NOT_FOUND, also for submit_event | A function belongs to one account |
| 136 | A run of an operator belongs to one client. After a move the new client has a run of its own for the same slot, and the earlier one stays without closure. close_run answers NOT_FOUND when only another client of the account began that run, and does so for a mail_event or morning_brief run too | Data Design 06, point 6. Runs from before this step name no client and stay as they are |
| 137 | The published tool list gives scopes as a list, of which one is enough. close_run has two, and the writer rule then asks for the scope of the function | Row A-38 |
| 138 | Only the assignment of the function effects exists. list_pending_actions and report_effect come with XO-05 | Plan |
| 139 | Which function reads a source follows its coverage: any folder class in mode event belongs to mail_event, otherwise the source belongs to mail_slot. A calendar has no function of its own yet (N111) | Before CP-05 |
| 140 | A migration that adds a foreign key to a table with rows lifts the forced row security of both tables for that change, because the check runs as their owner and otherwise sees no row. A migration that touches existing rows is tried once on a database with rows of the step before | Found at 0019: a new database accepted the migration and one with rows did not |
