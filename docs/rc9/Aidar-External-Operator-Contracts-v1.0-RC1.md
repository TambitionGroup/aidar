# Aidar | External Operator Contracts

AIDAR-XOC-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7 and AIDAR-API-1.0-RC1. Proposed contract, not deployment evidence. No operator has run against Aidar. Every capability in this file is UNPROVEN and every test is NOT_RUN.

## 01 / Boundary

An external operator is an AI client that runs under a subscription the user already holds, reads the user's mail, calendar, tasks, Drive or meeting notes with its own connectors, and writes typed facts to Aidar through the MCP tools. Aidar is the system of record. The operator is the only party that touches a mailbox or a provider write.

| Aidar never | The operator never |
| --- | --- |
| Holds a mailbox token or calls a mail, calendar or task API | Sends mail text, document text, transcripts or attachments to Aidar |
| Schedules or impersonates an external task, or starts one by itself. The one start that exists is the press of a person on a mail button (section 04, R10). | Names a workspace, owner or subject as authority |
| Polls a provider on a timer to replace a missing operator | Reads outside the account, folder or note scope that get_context returns |
| Fabricates a run, a brief or a delivery that did not happen | Retries an ambiguous provider write without a readback |
| Changes a PAA or OPH rule, prompt, workbook or schedule | Reports a run as complete before the Aidar readback matches |

Creating, changing or enabling a scheduled task in a real ChatGPT or Claude account is a production schedule. It needs the Owner's authorization each time. This track creates none.

## 02 / Operator roles

A role is a function, not a product. External setup assigns each role to one client. Aidar stores the assignment and rejects a write from any other client (TA MCP-03).

| Role | Function | Tools | Scopes | Trigger |
| --- | --- | --- | --- | --- |
| R1 Gmail event operator | Turn one notified Gmail message into typed events | get_context, submit_event, report_coverage, close_run, get_receipt, get_event | aidar.context, aidar.events.write | Provider event only |
| R2 Outlook slot operator | Read permitted Outlook folders at 15 local slots | Same as R1, and report_calendar and report_tasks | Same as R1, and aidar.health.read and aidar.health.write for the person of the account when the calendar holds entries about health | One hourly task, 08:00 to 22:00 local |
| R3 Brief author | Compose and publish the 06:00 Morning Brief, then close the Watch | get_context, search_records, get_history, publish_brief, close_run | aidar.context, aidar.search, aidar.brief.write | One daily task at 06:00 local |
| R4 Effect operator | Perform approved calendar and task changes and report the readback | list_pending_actions, report_effect | aidar.effects, and aidar.health.read and aidar.health.write for a person whose changes it carries out | Inside R2 and R3 runs, and on request |
| R5 Intake processor | Read one claimed Inbox file and return typed findings | claim_intake, submit_findings | aidar.intake | Interactive, or inside a scheduled run once proven |
| R6 Meeting operator | Read an authorized meeting note and submit typed claims | submit_meeting_claims, get_receipt | aidar.meetings.write | Interactive after a meeting |
| R7 Health intake operator | Append health facts from an authorized health document | submit_health_revision, claim_intake, submit_findings | aidar.intake, aidar.health.write | Interactive only until policy is confirmed |
| R8 Medical review operator | Return review sections for one leased review | claim_review, get_review_evidence, submit_review_sections | aidar.review, aidar.health.read | Interactive, user-started |
| R10 Mail reading on request | Read the new mail of one provider once, because the person pressed the button on Home | get_context, claim_mail_read, submit_event, report_coverage, close_run, get_receipt, get_event | aidar.context, aidar.events.write | One press of the signed-in person |
| R9 Conversation note | Write once what the person says in the conversation, propose a change of something that Aidar holds, and propose a new entry, a report to keep, a health statement or request, a family change, a rule, or a calendar or task change that the person confirms in Aidar | get_context, record_statement, propose_entry, memory_propose, get_receipt, get_event | aidar.context, aidar.statements.write | Interactive only, never in a scheduled run |

Two clients can hold read scopes at once. For each write role from R1 to R8 and for R10 exactly one client is the designated writer. For R1 to R4 and R10 the person names it per account in Aidar, and a client that is connected takes a function that has none (Data Design 06). R5 and R8 work under a lease that one client holds. For R6 and R7 the person chooses by the scope that they give, and a second submission of the same revision is found by its key or its expected version. R9 is no reader of a source, so each assistant that the person allows may hold it. A repeated statement is found by its key and by the search for similar records (Data Design 09). Owner decision OD-A2 selects the unattended writer after the proofs of section 08.

## 03 / Run protocol common to every role

| Step | Operator obligation | Aidar response |
| --- | --- | --- |
| 1. Context | Call get_context first | Contract version, effective writer role for this client, permitted accounts and folders, policy digest, last verified boundary per source with its stored position, or start_from for a source that was never verified, messages with an open failure and their next attempt, expected slot identity |
| 2. Stop conditions | Stop without any provider read when the contract version is unknown, the role is not assigned to this client or the capability is paused | CAPABILITY_BLOCKED or DENIED names the reason and the PWA route |
| 3. Provider work | Read only inside the returned scope, with the operator's own connector. Extract typed fields. | none |
| 4. Submit | One call per business event with a request_key from the table below | COMMITTED, REPLAY or HELD with a receipt |
| 5. Read back | Call the readback named in the result and compare ID, version, scope and key fields. A role without aidar.health.read, such as R7, calls get_receipt and compares the ID, the version and the digest of the sent fields in the receipt instead. | Current permitted record, or the receipt |
| 6. Coverage | Call report_coverage once per folder class with the trigger or slot identity, actual read time, covered interval and outcome. A mail trigger also gives the message reference. A failed read is reported too | Coverage receipt. A failed read does not advance contiguous coverage. |
| 7. Close | A run of R1, R2, R3 or R10 ends with close_run, under the scope of its own function | Run closure receipt. closed only when every part that the run had to read is reported as completed and nothing is open, otherwise closed_with_gaps with what is missing |

Where a range starts, for every reading of mail, in a slot, on request or after a gap:

1. With a stored position the range starts at that position.
2. Without one it is read by time and starts at verified_through. That instant is included, so the start is never later. A message that is read twice because of it is recognised by its request key and its source reference, and adds nothing.
3. When nothing was ever verified, it starts at start_from of get_context. A reading on request can start earlier (R10, point 5).
4. The operator takes the end position, or the time, of the provider before it reads the first message, and reports exactly that one as the end. A run that stops earlier, as at the limit of R10, point 6, reports the time of the last message that it read. A message that comes in while it reads belongs to the next range.
5. When the provider no longer accepts the stored position, the operator reads by time from verified_through and reports the range without a start position, with the new end position when it has one. It never reports a position that it did not use. Such a reading does not see an older message that was moved into the folder meanwhile. Aidar marks the source for that by itself (Data Design 08, rule 6).

Request keys are deterministic so that a second delivery of the same thing replays instead of duplicating. The two exceptions are the claim of a reading on request and the statement in a conversation, because two statements can have the same words:

| Write | request_key built from |
| --- | --- |
| Event from mail | role, binding, provider message reference, attachment reference if any, extraction revision. The revision rises by one when the same message is read again, and for the one repeated submission with received_at (API 05, submit_event). |
| Urgent mark from mail | role, the word mark, binding, provider message reference, attachment reference if any, extraction revision |
| Slot coverage | role, binding, folder class, policy version, local date, slot hour |
| Calendar or task list | role, binding, policy version, local date, slot hour, list or check, number of the part |
| Claim of a reading on request | Not built from its content. A new random value for each claim, repeated only when the answer to that claim was lost. |
| Coverage of a reading on request | role, read request ID, connection, folder class |
| Event coverage | role, binding, provider event or message reference, number of the attempt. The first attempt is 1. The number of a later one comes from open_messages of get_context. |
| Range of a source in mode event | role, the word range, binding, folder class, the reference of the notification or message that started the run, number of the attempt. The first attempt is 1. Before a later one the operator asks get_receipt for the key: a completed range is not read again, and after any other outcome the number rises by one. |
| Closing of a run | role, kind of run, local date, and the slot hour, the edition, the reference of the notification or the read request ID |
| Brief edition | scope, local date, edition |
| Effect report | effect ID, attempt number |
| Meeting claims | binding, note reference, revision digest |
| Intake findings | intake ID, expected revision, lease generation |
| Statement in a conversation, or a proposal made from one | Not built from its content. A new random value (UUID) for each thing that the person says, repeated only to send that statement again. |

The binding is the connection ID from get_context. An alias can be changed and can hold characters that a key does not allow. Of a reference with more than 120 characters the last 120 go into the key. The payload holds the whole reference, so two messages with the same key would give CONFLICT_KEY and never a silent REPLAY.

A second run of the same slot has another reading time, so its reports would conflict with the first ones. Therefore the operator of a slot asks get_receipt for the key of the closing before it reads, and ends when it is known. Before it reads a folder class it asks for the key of its coverage report, and leaves the class out when it is known, whatever the outcome was. What the first report did not cover stays a gap, and the next slot starts there.

A reference of a provider is sent as the provider gives it, with its equals signs. Only in a request_key a character that is not allowed there becomes a tilde.

No free text holds a full account, card, policy, member or government number. The operator leaves it out or sends the last three characters. Aidar masks what comes through and names the field as masked. That is no failed readback, and nothing is sent again for it.

An urgent mark that stands in a mail is sent with the address of the sender. Aidar decides whether it raises a line.

On a timeout the operator calls get_receipt with the same key before anything else. An unknown provider write is reconciled by exact provider identity. Automatic retries of an ambiguous provider write: zero (TA section 06 step 5).

## 04 / Flows

### R1 Gmail event

1. The provider event names one account and one message. If it cannot, the operator reports coverage with outcome held and the identity of the notification as trigger_ref, and stops. No timed fallback and no mailbox sweep.
2. A message that arrives at night is eligible at once.
3. One notification can cover several changes. The operator resolves the notified range, never assumes one message.
4. Duplicate notifications produce the same request key and a REPLAY.
5. Silence proves nothing. Aidar shows the last event time and the coverage certainty as two separate values.
6. Report coverage in mode message for a single notified message. It never advances contiguous coverage. Report mode range only when the provider gave a change range that starts at the stored position, with the opaque start and end positions (TA TIME-05).
7. The operator sends the time at which the provider received the message with every event, as source.received_at. Without it Aidar cannot order two amounts, and a person has to choose. When an answer is HELD with resend with_received_at, the operator reads the time at the provider and sends the same event once more with it. For every other held answer it does nothing more.
8. At the start of each run the operator reads messages of open_messages again, at most ten, those first whose last attempt is the longest ago, and reports each under its next attempt. Aidar starts no run for them. A message that the provider no longer has is reported as failed, and a person closes the line. While open_triggers is above 0 the operator also reads the range from the stored position and reports it in mode range, because that range closes them. It is this one range and no sweep of the mailbox.
9. Sent and junk mail are not assumed to raise an event. Until CP-05 shows it, they are read only when the user asks, in the accounts, folders and dates that the user names.

### R2 Outlook slots

1. One scheduled task fires every hour. Outside 08:00 to 22:00 in the configured zone the task ends at once with no provider read and no Aidar call, so that it does not wake the database.
2. Inside the window the slot identity is policy version, account, local date and hour. Fifteen slots a day, hours 08 to 22 inclusive.
3. The operator reads changes since the last verified boundary from get_context, with the start of section 03. The 08:00 slot covers the overnight gap. A started 22:00 slot may finish.
4. A firing before the hour waits or skips. A second firing in the same hour replays.
5. Each authorized folder class (inbox, sent, junk) has its own position and its own coverage report. A failure in one folder does not stop the others, and that folder resumes from its own earliest gap.
6. The report counts items per disposition: filed record, open item, event entry, no action. Items that need no action are counted and not listed. Junk is never moved, deleted or marked.
7. A missed slot is not repaired by Aidar. Aidar derives the gap at read time from the expected slots and the coverage receipts (TA JOB-07), and the next slot covers the interval.
8. The operator sends source.received_at and handles a held answer as in R1, point 7.
9. The operator also reads the calendars that get_context names for its accounts, of any provider, in the same slots and with the same key, folder class calendar. It reads each one as a state and not as changes (Data Design 08, Reading a calendar):
   - It lists the whole window that get_context names, with every page, each occurrence of a repeating entry by itself, and sends it with report_calendar, 100 entries in a part. A tool that gives only a series and not its occurrences cannot be used for it, and the operator then reports failed.
   - With the answer it looks up each missing entry by itself, by its entry_ref and never by the reference of its series, and reports what it found with mode check, with entry_ref, series_ref and occurrence_on as the answer gave them. gone is said only when the provider says that this entry or this occurrence does not exist or is cancelled. An error, a time limit, a refusal, and the series or another date in place of the asked occurrence are cannot_read.
   - It does not write a title of its own, does not leave out an entry, and says about_health by the title and the place alone. It sends no description, guest or dial-in data.
   - A calendar that cannot be read does not hold up the mail. Until the first complete list the agenda is shown as not verified, and the mail count is judged without it.
   - In the slot of a complete list nothing else is needed for the class calendar. report_coverage is not called for it, except with the outcome failed when nothing could be listed.
10. Task lists that get_context names are read in the slots of 08:00 and 22:00 with report_tasks: every open task of this list with every page, then the missing ones by reference, and for a repeating task also by the date and the time that missing names. completed is said only with the time that the provider gives for it. For a repeating task the record of completions is read and not the new date alone: completed, not_completed or cannot_read, with the task as it stands now. For Todoist that record is the activity log, because its list of completed tasks leaves out a repeating task that is still active (description of its tools, read on 1 January 2027). Tasks assigned to somebody else are left out.
11. The Aidar sweep runs at minute 4 of the hour so that the slot and the sweep share one database wake (TA JOB-05).

### R10 Mail reading on request

The Owner decided on 31 December 2026 that a press wakes the external AI and that Aidar asks for no right to a mailbox (OD-A11). The assessment behind it:

| Point | A. The press wakes the external AI (chosen) | B. Aidar reads the mailbox itself (not chosen) |
| --- | --- | --- |
| Boundary | Stays. Only the rule that Aidar never starts an external task gets one exception: a press of the person. | Breaks. Aidar would hold mailbox tokens. |
| Understanding the mail | The AI that does it today | Aidar has no generative AI, and a metered one is not allowed |
| Permissions | None for Aidar | Mail.Read at Microsoft. At Google a restricted scope, with a security assessment as soon as such data goes through a server (source X4). |
| Cost | One run of the subscription for each press. No new bill while paid extra usage stays off. | No fee is stated for the assessment, and it has to be repeated each year |
| Weak point | The interface of the vendor is a preview and can change. The result comes after minutes. | Effort, risk and a second way to read the same mail |

What can be woken, read from the official pages on 31 December 2026:

| Product | Start from outside | Finding |
| --- | --- | --- |
| Claude, scheduled task in the cloud | Yes. Each task can have an address and a token of its own, which can start this one task and nothing else. A free text can go along and is given to the run as untrusted data. | Usable inside the subscription. Marked as a research preview. 30 starts an hour for a task. UNPROVEN until CP-14 (source X1). |
| ChatGPT, personal scheduled task | No such interface is described | Not usable for a button |
| ChatGPT, workspace agent | Yes, for Business and Enterprise with their credits | Another plan. BLOCKED_COST (sources X2, X3) |

So both buttons wake a Claude task. The Gmail event of R1 stays with its own operator, normally Elephant. The two do not disturb each other, because a message is known by its reference (point 9).

1. Home has one button for Outlook and one for Gmail. A button appears when the signed-in person owns an active mail connection of that provider. It covers all connections of this person at that provider. Nobody can press it for another person.
2. Setting up: the person makes one task in the own Claude account, without a timetable, with only the connectors that it needs (Outlook, Gmail and Aidar) and with the operator pack of this role as its text. The person switches on its start from outside and enters the address and the token of the task once in Sources. One task serves both buttons. Making the task in a real account needs the Owner's authorization each time (section 01).
3. A press makes one read request in Aidar and then one start of the task. The text that goes along is one fixed English sentence without a name, an address, an ID or a date. The run learns everything from Aidar.
4. The run calls get_context and then claim_mail_read. Aidar gives it the oldest request of its person that is open and not yet claimed, with the connections, the folder classes, the start of each range and a time limit of 30 minutes. When there is none, the run ends without reading anything. So a second start, or a start by somebody who has the token, reads nothing.
5. What is read: for a source in mode slot its folder classes inbox, sent and junk, each from its stored position. For a source in mode event the inbox, from its stored position. When nothing was ever verified there, the range starts at slots_from of the row, or three days before the press when that is earlier. A reading never changes slots_from, so mail that waits since the source was connected is read or stays visible as a gap. The calendar is not part of it.
6. The oldest mail first, at most 50 messages in a run over all its folder classes together, and in them first at most ten of open_messages. When more is left, the run reports the range up to the last message that it read and closes with a gap. Home then says how far it came, and the person can press again. The reported range then ends at the time of the last message that was read, and the next one includes that instant again, so a second message of the same time is not lost.
7. The run submits, reads back and reports coverage as R1 and R2 do. The report names the read request. A complete range moves the position by the ordinary rule (Data Design 08), so the next slot goes on from there. When a slot run and a reading overlap, the one that reports later no longer starts at the stored position. Its messages are stored, its range moves nothing, and the next reading goes on from the stored position. The messages of open_messages of these connections are read again as in R1, point 8.
8. A press is no slot. It neither replaces nor moves one, and a missed slot stays visible. It works at night too, because a person asks for it (BRD MAIL-02). Aidar never presses by itself, never repeats a start, and never offers a press as the reason to end a gap that a failed run left.
9. The same message can arrive from two roles. Its identity is the connection and the message reference. A second submission of a message that is already there gets its own receipt, which names the record that exists, and adds no event, no evidence row and no count. When its content differs, the rules for a message that was read again apply (Data Design 09, An amount that waits for a person).
10. The run reads and submits. It sends, deletes, moves and marks nothing, also when the connector could.

### R3 Morning Brief and Watch

1. At 06:00 local the author calls get_context for the local date and the cutoff value. When the edition is published already, the run ends. Before 06:00 there is no cutoff, and the run waits or ends.
2. It gathers verified facts with the read tools and composes the twelve sections MB-01 to MB-12. It does not read Outlook and does not wait for 08:00. It reads each active monitor at its public source and sends what the source published, or the reason why nothing was read. It sends no change, distance, state or flag, because Aidar computes them (Data Design 14). The section text names no limit condition and never suggests a trade. The edition shows the computed state beside the text. The brief states the last verified Outlook boundary and the next slot.
3. publish_brief stores one immutable original per person and local date, with the cutoff value as get_context gave it. All 12 sections are sent, each written, nothing or gap with a reason. Each item names its records and its mark. The health of a person stands in a part of its own. When the answer names a record that can no longer stand in the brief, the author gathers again and sends the corrected edition under the same request key, because a refused call stores nothing. It reads the stored edition back with search_records. A second original returns CONFLICT_KEY. A changed fact after the cutoff appears in live views and in the Daily Log, never in the stored edition.
4. Delivery states are reported as evidence, each separately: requested, accepted, delivered, archived, verified.
5. close_run closes one Watch against that evidence. A missing author or an incomplete edition stays visible on Home. Aidar may record that no run arrived. It never writes a substitute edition.

### R4 Effects

1. A change to a calendar, a task list or a filed document starts as a proposal in Aidar and needs the user's approval there.
2. list_pending_actions returns the exact approved operations with provider target, intended version and effect ID. It lists attempts in state prepared of the latest approved revision only, never a change that was withdrawn or closed, and the checks that a person asked for. Directly before each write the operator asks again with the effect ID and writes nothing when the answer is empty, is DENIED or does not come. It writes within two minutes of this answer, otherwise it asks again. Then it looks for the intended state at the provider.
3. The operator performs one operation, reads the provider object back and calls report_effect with the before state, the attempted action, the readback and the time of that reading.
4. A saved receipt and a verified effect are different states. A missing readback leaves the effect unverified and blocks an automatic repeat.
5. A check that a person asked for is a read only. The operator looks for the intended state and reports absent, present, different or unavailable. It writes nothing, also when the change is absent. A new attempt comes only from a person (Data Design 09).
6. An approved list arrives as one operation per item. Each item is written and reported alone, and a failure or a withdrawal of one does not stop the others. A receipt that says ended means that the person withdrew the change meanwhile: the operator writes nothing more for it and undoes nothing. An item whose intended state is already there is reported with no attempted action.
7. An update reuses the bound provider object. One active target exists per event, purpose and provider target.
8. Complete sets one task, or one occurrence of a repeating task, to completed and reads it back. The operation names the date of the occurrence. The operator writes only while the open occurrence has that date, and not when it is a later one, because the provider has moved on to the next. It then reports present with no attempted action when the provider's own record shows the completion of that occurrence, otherwise different. The same test decides a check, and absent is reported only while that occurrence is open (Data Design 09, A calendar or task change).
9. A change of an object that came from the provider and not from Aidar carries the values that were read before the approval. The operator compares them first. When one differs it writes nothing and reports different with the readback.
10. Each report names the calendar or the list in which the object lies. An operation is carried out only in the one that it names.
11. A change that was withdrawn before it was reported comes back once as a check. It is a read only, like every check.

### Urgent marks in R1, R5 and R7

When the source itself marks a result as critical or an instruction as urgent, the operator copies that mark with its words and its locator into urgent_mark (API 05B). It does so even when it cannot complete the rest of the finding. It never derives a mark from a value, a range, a flag or its own reading, and it can neither close nor change a notice. When it has read a newer revision completely and the mark is gone, it reports urgent_mark_absent and a person decides. From a mail the mark goes in a submission of its own with event null, before the fact of the same mail when there is one. The message is reported as completed only when each of its submissions has an answer that is no error. R1 and R2 have no health.write, so a health mark in a mail is HELD with the reason no_health_right and Aidar shows a line without content that opens the original.

### R5 Inbox intake

1. claim_intake grants a bounded lease on one eligible item and returns its authorized source reference.
2. The operator reads the file with its own Drive connector and returns typed findings with the expected revision and the page coverage.
3. A revision that changed since the claim returns STALE_VERSION. Partial page coverage returns HELD.
4. Filing or moving the file is an effect under R4.
5. When the person asks for one named original, claim_intake takes its reference or its name (API 07, One named original). It gives no lease while it is not known whose the item is or whether it concerns health, or while the item is on hold. The operator then tells the person that the question waits in Aidar, and reads nothing. The rest is the same.

### R6 Meeting notes

1. The operator works only inside the active meeting binding: workspace, folder or exact note. If it cannot constrain its search to that scope, the user names one note.
2. submit_meeting_claims carries the note reference, the revision digest, the meeting time and zone, and typed claims with locators. Each claim is a decision or an action with owner, due precision and attribution.
3. Claims arrive as proposed. The user reviews them in Aidar. A confirmed decision runs the correction transaction and may create a separate proposal, as in fixture FX-NORTHWIND.
4. The free meeting-notes plan read on 30 December 2026 exposes 30 days of history and no transcripts. A note that ages out is not a deletion.
5. Interactive success is no promise of unattended use.

### R7 and R8 Health

1. Whether a consumer AI subscription may process a user's health documents is a policy question for each vendor and each plan. Until it is confirmed from the vendor's published terms and recorded in the capability register, R7 and R8 are BLOCKED_POLICY for unattended use and interactive use is the user's explicit choice per document.
2. submit_health_revision appends a version with subject, source locator, prior version and reason. A conflict opens an issue and changes nothing. assistant_fields names the fields whose text the operator wrote itself, such as a short title or a translation, and is empty when it wrote none. Left out, the screen says that this is not known. A tax choice and an interaction check are never written by an operator. A reading of either opens an issue for the person, and a comparison of medicines that the assistant made itself is refused.
3. A medical review runs on a lease bound to one review, one manifest and one reviewer. get_review_evidence returns approved observations and reference tokens only. A cancelled review rejects late sections.
4. Health content never appears in a tool result for a client without a health scope for that subject.

## 05 / Schedule and wake budget

| Client limit read on 30 December 2026 | Value | Use in this design |
| --- | --- | --- |
| ChatGPT scheduled tasks | At most hourly. Five active on Plus, fifteen on Pro. | Three active: one hourly Outlook task, one 06:00 task, one Gmail trigger |
| ChatGPT write tools | Confirmation by default. A scheduled run pauses when an action needs approval. | Unattended write UNPROVEN. See section 07. |
| Claude task started from outside, read on 31 December 2026 | 30 starts an hour for a task, 100 an hour for an account. Each run counts as use of the subscription. | R10 only. Aidar allows one open request for a provider and 20 presses a day for a person (architecture default). |
| Claude scheduled tasks | Hourly, daily or weekly. A run may wait when a tool is set to ask. | Same three roles if selected as writer, with always-allow set per write tool |

| Daily operator activity, Owner pilot | Database wakes | Shared with |
| --- | --- | --- |
| 15 Outlook slots | 15 | The hourly Aidar sweep |
| One 06:00 brief | 1 | The 06:00 sweep |
| Gmail events | One per event outside an awake period | Nothing. This is the variable part of the estimate in TA EDGE-06. |
| Presses on a mail button | Two short calls for the press, one run each | Often the awake period of Home, which the person has open |
| Effects and intake | Inside runs that are already awake | R2 and R3 |

No Aidar timer is added to shorten an operator delay. A second or faster operator schedule is a change of usage and needs an Owner decision.

## 06 / Operator packs

Each role has a versioned instruction text, the operator pack, kept in the repository under integrations/operators with synthetic examples only. A pack states the role, the tools, the run protocol, the request key rule, the stop conditions and the wording of the status report. It contains no account name, folder ID, mail address or credential. The user installs a pack in the client. get_context returns the pack version that the contract expects, and a mismatch stops the run at step 2.

## 07 / When a client pauses a scheduled write

1. The run stays pending in the client. Nothing reaches Aidar.
2. Aidar derives a due but unreported slot, or a missing edition, at the next read and shows it on Home with the last verified coverage.
3. The user can approve the paused run in the client, run the role interactively, or enter the fact by hand in the PWA.
4. The capability register marks unattended writes for that client BLOCKED_POLICY and keeps its interactive and read paths (TA MCP-06).
5. Owner decision OD-A2 then chooses the unattended writer. Aidar adds no polling and no metered API as a substitute.

## 08 / Evidence required per capability

Evidence classes are kept apart: simulation, real provider interactive, real provider unattended, physical device. A result in one class proves nothing in another, and a capability observed in another system proves nothing here.

| Capability | Simulation | Interactive, real client | Unattended, real client | Proof step |
| --- | --- | --- | --- | --- |
| Custom connector installs and lists tools, ChatGPT | W-03 | NOT_RUN | n/a | CP-03 |
| Custom connector installs and lists tools, Claude | W-03 | NOT_RUN | n/a | CP-04 |
| Read tools return scoped data | W-03 | NOT_RUN | NOT_RUN | CP-03, CP-04 |
| Write tool commits and reads back | W-03 | NOT_RUN | NOT_RUN | CP-03, CP-04 |
| Gmail event reaches the designated operator and targets one message | XO-02 | n/a | NOT_RUN | CP-05 |
| Gmail event for a sent message, for a message in junk, at night, and a duplicate event | XO-02 | n/a | NOT_RUN | CP-05 |
| Fifteen Outlook slots, guarded outside the window | XO-03 | n/a | NOT_RUN | CP-06 |
| A press on a mail button wakes the task, and its run reads and reports | XO-08 | n/a | NOT_RUN | CP-14 |
| 06:00 brief published and Watch closed | XO-04 | NOT_RUN | NOT_RUN | CP-06 |
| Approved effect performed and read back | XO-05 | NOT_RUN | NOT_RUN | CP-03, CP-04 |
| Meeting note read inside one binding | XO-06 | NOT_RUN | n/a | CP-09 |
| Health document processing permitted by the vendor's terms | n/a | Policy check | Policy check | OP-08 |

An unattended proof is one scheduled run that commits a receipt with no person present, followed by an independent readback, recorded with scheduled time, actual time, account alias and covered interval.

## 09 / Failure matrix

| Condition | Operator | Aidar |
| --- | --- | --- |
| Connector sign-in expired | Stop, report nothing | Gap derived at read time, shown with last coverage |
| Provider throttling | Stop at the last verified page, honor the delay, report partial coverage | Coverage not advanced past the verified point |
| Timeout after submit | get_receipt with the same key, then decide | Replay returns the stored receipt |
| HELD with resend with_received_at | Send the same event once more with the time of the message, under the next extraction revision | The amount is ordered by time, and the line for the person closes when that settles it |
| HELD with any other reason | Nothing more | The person sees the line or the amount that waits and decides in Aidar |
| A message with an open failure from an earlier run | Read it again in this run, under the next attempt | A completed report closes the line. Nothing else but a person does. |
| The start of the task is refused (token ended, task deleted or switched off) | none | The request ends as not started, with the reason and the way to Sources. No second start. |
| The limit of the hour or of the subscription is reached | none | Not started, with the words that the limit is reached. Aidar buys nothing and does not try again. |
| No answer to the start | none, or the run comes after all | The request stays open as not certain. Never a second start for the same request. A run that comes takes it. |
| The task was started and asks its person for a permission | Waits in Claude | After 15 minutes Home says that the reader has not begun, with the link to the run |
| A run stops halfway | Nothing more | After 30 minutes the request reads as not finished. What was stored stays, the position has not moved, and the next reading covers the rest. |
| Same event from Gmail and Outlook | Submit both with their own keys | One business event by its proven key, two evidence rows |
| A link between two records that a person rejected or removed | Do not send it again. Aidar answers INVALID or names it under links_not_written | Only new evidence from a source reopens it, as a suggestion (Data Design 10) |
| Conflicting edit by the user meanwhile | Receive STALE_VERSION, re-read, submit an explicit revision only if justified | User-confirmed changes outrank late AI suggestions |
| Grant revoked during a run | Receive UNAUTHENTICATED or DENIED, stop | Reads denied first, leases expire, projections purged afterwards |
| Run fires in a repeated or missing local hour at a clock change | Use the slot identity from get_context | One execution per slot identity (TA EDGE-02) |
| Operator unavailable for days | none | Aidar keeps serving verified facts with their age. Nothing is retired on a missing capability. |

## 10 / Verification

All rows are NOT_RUN. Simulated operators are test programs that follow section 03 against the MCP endpoint with synthetic fixtures.

| Check | Fixture | Step |
| --- | --- | --- |
| Run protocol with a simulated operator: context, submit, readback, coverage, close | FX-RENEWAL | W-03 |
| Wrong writer receives DENIED and keeps read tools | FX-TENANTS | W-03 |
| Duplicate notification replays. Gmail and Outlook copies become one event. | FX-RENEWAL, FX-DUPLICATE | XO-02 |
| A failed message comes back in open_messages, is read under the next attempt, and the run is closed only then. A held amount is sent again once with its time and never otherwise. | FX-RENEWAL, FX-MAIL, generated | XO-01, XO-02 |
| A press: one request, one start, one run, for a source in mode slot and one in mode event. A press by another person, for another person's source or without a named reader. Two presses at once. A replay with the same key. A start that is refused, limited or not answered. Two runs for one request. A run without a request. A message that a slot or an event has already brought. More than 50 messages, with two of the same time at the cut. A first reading of a source that was connected seven days ago and never read, for both modes. A run that stops halfway, followed by a slot. | FX-MAIL, generated | XO-08 |
| Fifteen slots, early and late firings, clock change, missed slot shown as a gap, one failing folder | FX-MAIL | XO-03 |
| Gmail coverage stays event only. The message that was never notified is not claimed as covered, and no zero is shown. | FX-MAIL | XO-02 |
| An operator whose answer is DENIED, empty or late writes nothing. A check of a withdrawn change writes nothing and finds what was written. | generated | XO-05 |
| A calendar is listed in one and in three parts, with a failing second page, with a missing entry that was moved and one that is gone, and with a look-up that fails. Nothing is ended without the word of the provider. | FX-DATES, generated | XO-03 |
| A message that arrives during the reading is read once, by the next range. A moved older message after a lost position is not claimed as covered. A notification without a message stays a gap until the range that covers it. A masked field does not make a run fail. | FX-MAIL, generated | XO-02 |
| One brief per date, frozen content, one Watch closure | FX-MORNING-SEED | XO-04 |
| Effect with and without readback | FX-NORTHWIND proposal PROP-NW-SERIES | XO-05 |
| Meeting claims, review, confirmation and revocation | FX-NORTHWIND, FX-MEETING | W-06, XO-06 |
| Real clients, interactive and unattended | none | CP-03 to CP-09 and CP-14, after Owner decisions OD-A1, OD-A2 and OD-A6 |

## 11 / Sources of R10, read on 31 December 2026

| Ref | Publisher and page |
| --- | --- |
| X1 | Anthropic. Scheduled tasks in the cloud (routines), start by API, limits, use of the subscription, extra usage. https://code.claude.com/docs/en/routines |
| X2 | OpenAI. Trigger runs of workspace agents. https://developers.openai.com/workspace-agents/trigger-runs |
| X3 | OpenAI. ChatGPT workspace agents, plans and credits. https://help.openai.com/en/articles/20001143-chatgpt-workspace-agents |
| X4 | Google. Gmail API scopes, and restricted scope verification. https://developers.google.com/workspace/gmail/api/auth/scopes and https://support.google.com/cloud/answer/13463073 |

With paid extra usage switched on, a run can go on beyond the subscription at a price. It must stay switched off in the account that holds the task. Aidar cannot see or change that setting.
