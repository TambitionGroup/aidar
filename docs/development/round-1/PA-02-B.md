# Round 1 request: PA-02 part B, records, facts and cases

Range: 00a15f418bc14628e1b4eba903cb14494e6b6965..8f4f629a2e9032b85bce9a8ca8df84716b0d00c7
Notes: docs/development/Phone-Health-Notes.md, section "PA-02 part B" (rows D77 to D83 and D-L53 to D-L61), and docs/development/Core-Notes.md for the rules of all parts of PA-02
GitHub run: https://github.com/TambitionGroup/aidar/actions/runs/53211930185, commit 8f4f629, passed on 1 January 2027 at 23:01 UTC (all test projects, simulation only)

Reading order: the migrations in the order of their numbers, then apps/api/src, packages/contracts/src, apps/web/src, then the tests. The files under packages/contracts/generated are made from packages/contracts/src and need no reading.

Files of this step:

- Database: ops/db/migrations/0092_PA-02_fact_dates.sql, ops/db/migrations/0093_PA-02_entry.sql, ops/db/migrations/0094_PA-02_correction.sql, ops/db/migrations/0095_PA-02_event_correction.sql, ops/db/migrations/0096_PA-02_case.sql, ops/db/migrations/0097_PA-02_amount_and_repetition.sql, ops/db/test/amounts.db.test.ts, ops/db/test/case.db.test.ts, ops/db/test/change-item.db.test.ts, ops/db/test/change-record.db.test.ts, ops/db/test/correct-event.db.test.ts, ops/db/test/enter-record.db.test.ts, ops/db/test/fact-dates.db.test.ts, ops/db/test/health-marker.db.test.ts, ops/db/test/item-words.db.test.ts, ops/db/test/marking.db.test.ts, ops/db/test/record-calls.ts, ops/db/test/tasks.db.test.ts
- Service: apps/api/src/handlers.ts, apps/api/src/operations.ts, apps/api/test/records.handler.test.ts, apps/api/test/words.db.test.ts
- Contract: packages/contracts/src/core/messages.ts, packages/contracts/src/core/records.ts, packages/contracts/src/core/rest.ts, packages/contracts/src/core/schemas.ts, packages/contracts/src/core/words.ts, packages/contracts/src/core/work.ts
- Pages: apps/web/src/api.ts, apps/web/src/record-fields.tsx, apps/web/src/record-pick.tsx, apps/web/src/route.ts, apps/web/src/screens/add-record.tsx, apps/web/src/screens/item.tsx, apps/web/src/screens/proposal-sheets.tsx, apps/web/src/screens/record.tsx, apps/web/src/screens/task.tsx, apps/web/src/screens/taught.tsx, apps/web/src/step.ts, apps/web/src/store.ts, apps/web/src/text.ts, apps/web/src/types.ts, apps/web/test/add-record.interface.test.ts, apps/web/test/amounts.interface.test.ts, apps/web/test/record.interface.test.ts, apps/web/test/records-service.interface.test.ts, apps/web/test/tasks.interface.test.ts

## The step must achieve

From the Development Plan, row PA-02, the part about records, facts and cases:

1. An entered record never doubles one that exists, and can be corrected and withdrawn.
2. A fact that a person stated is marked so and enters no verified total.
3. A case is closed with its outcome by a person only, and closing it ends nothing else.

From the rules that hold for every step:

4. Every read and write is bound to the tenant and the rights of the signed context. Row security is forced on every table. A record about somebody's health is absent, without a count or a hint, for everybody who has no right to it.
5. A write is done once for one request key. A second call with the same key and the same content gives the same answer, and one with other content is refused.
6. A change names the version that the page showed. An older version is refused and nothing is written.
7. ops.receipt holds identifiers, the operation, the outcome and the time, and no value.

## Contract

Copied from the design in pull request 2 at commit 8c18b31. The kinds of Health, the tools of an AI client, proposals, calendar changes and the action confirm are named in it and are not built here.

### Records that a person enters

Source: [Aidar-Data-Design, lines 1096 to 1115](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1096-L1115)

BRD LOG-02, DATE-01, DOM-03, DOM-08, STAT-01. A signed-in person enters a record on one sheet. Its evidence is one source.evidence row of kind user_statement with the actor and the time, written in the same transaction.

| Kind | Written to |
| --- | --- |
| event, decision, review, case, experience | life.event with its first version, report.daily_log, and knowledge.case_link when a case was chosen. A decision entered here is a log entry. It changes no fact of the knowledge model. An instant is the start. A day without a time is stored like an entry of whole days (first and last in the fields of the version, section 08, Reading a calendar, rule 6). It is no due date and no start at midnight, so the entry is in no list of deadlines. When the day is today or later, the agenda shows it as an entry of that day. A case takes the day as opened_on. Without a day opened_on stays empty. |
| deadline | life.obligation with due date and amount, the case as its case_id when one was chosen, how it repeats when the person said so, and life.reminder when a reminder was set |
| expense | life.expense with amount, tax, currency, payer and service, the case as case_id when one was chosen, and evidence_status no_receipt |
| odometer | life.odometer_reading: tenant_id, reading_id, vehicle_id, km, read_on, evidence_id, state (entered or withdrawn), row_version, recorded_at |
| points_balance, membership, contact, contract, invoice, vehicle, trip_purpose | The table of the kind, under Facts that a person states, below |
| home_measurement, medicine_in_use, symptom, allergy, vaccine, emergency_contact, condition, procedure, device, attribute, care_contact, cover, dose_taken, habit | Health only, section 12 |

1. A field that was not filled in is stored as null with the reason not_recorded. The service fills in nothing.
2. Before saving, the service looks for a similar record among those that the caller may read: the same kind and the same person, vehicle or service, on the same date. When one of the two has no date, the date is not compared. For an expense it is the same currency and amount within three days (architecture default, kept in ops.config). A case, a deadline or open item, a medicine in use, an allergy and an emergency contact are compared by name with the current records of that kind, whatever their dates: an open case, an open item, a medicine without a stop, a current allergy or contact of that person. A vaccine is compared by name and date. The name matches without regard to case, accents and spaces, when one contains the other, or by the trigram search with a threshold in ops.config. Another name for the same medicine is not found in this way. The sheet and the approval of these health kinds therefore also show the current list of that kind. The save names the similar records that the person saw. When the service finds another one, it saves nothing and returns STALE_VERSION with the present list.
3. link_to saves no second record. It adds the statement as evidence to the chosen record and changes no value there. A difference is shown beside the value.
   - For a record with versions in life.record_version it is the next version with the action linked. The values stay, and what the person said stands beside them in the same row. For an event the statement is an event_evidence row with the role support, and the next version of the event holds what was said beside its values.
   - The chosen record shows these words to everybody who may read it. So when the statement concerns someone's health and the record does not carry that person, the record is marked first, in the same transaction and by the function of section 05. The screen says so before the save, and both rights for that person are needed. A record that carries another person is INVALID, as in rule 7. For record_statement, which an AI client calls, the words stay in the evidence row alone, with its marker (rules 5 and 7 of that section), and the record gets no marker and no version with them.
4. When the receipt of an expense arrives later, intake finds the entered expense by the same rule, never a withdrawn one, and holds the finding with the question whether it is the same one. The answer links both. One purchase is therefore never counted twice, and never merged without a person.
5. An entered expense without a receipt is listed, and is not part of an actual total, because only paid and verified rows enter it (VOC-27). It appears among the rows not counted with the reason no_receipt and its own sum.
6. A reading that is below an earlier one or above a later one is in conflict, and so is the other one. Neither is the latest reliable odometer, which is the reading with the latest date that is in no conflict. The conflict is computed at each read. When the person corrects or withdraws the wrong reading, the others count again.
7. When the service is Health, or the person says that the entry concerns someone's health, the row carries the marker of that person and the caller needs health.read and health.write for them. A chosen case or a link_to record that carries a marker gives it to the entry in the same way, whether or not concerns_health_of was sent. Two different persons are INVALID. Without a marker the row is visible to everyone with the life purpose, and the sheet says so.

### Facts that a person states

Source: [Aidar-Data-Design, lines 1117 to 1148](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1117-L1148)

Facts that a person states. BRD DOM-01, DOM-02, DOM-04, DATE-02, DATE-05. These facts could come only from a document. A person can now state them, on the sheet or in an AI client.

| Kind | Written to | The same thing when | What holds for it |
| --- | --- | --- | --- |
| points_balance | life.reward_statement | Program, holder and date of the balance | Needs program, balance, unit and as_of. Another date is the next statement and no similar record. The present balance is the one with the latest as_of, and of two with one date the one from the provider. A unit that differs from the earlier statements of that program is INVALID with unit_differs. Each expiry that was named, with amount and date, gives the reminder of DATE-01. |
| membership | life.membership_plan | Issuer, program or service, holder and account instance | Needs issuer and program. An unknown holder or account makes a row of its own that stays unresolved. The list of the same issuer is shown before the save. |
| contact | life.contact | Name | Needs a name. The save shows everybody with a similar name. Two people are never merged by it. A birthday gives its reminder. The person says whether the contact is on the list for keeping in touch, and only then the reminder for that is made. |
| contract | life.contract | Counterparty and start | Needs the counterparty. End and notice period give the reminder. Signed is only what the person says, and the missing document stays marked as missing. |
| invoice | life.invoice | Counterparty, currency and amount, and number or date of issue | An invoice that the person issued. Needs counterparty, date of issue, amount and currency. payment_state is unverified. That it was paid is a statement and no evidence of settlement, so the invoice stays open. A bill that the person has to pay is a deadline of type bill. |
| vehicle | life.vehicle | Make, model and year, or the tag | Needs make and model. There is no field for an identification number or a plate. A vehicle is made only in this way or from a document that a person confirmed, never by an operator. Its recall status is unverified. |
| trip_purpose | life.trip, next version | The trip itself | Needs a trip that Aidar holds and the purpose in words. The class is one of VOC-28 and is chosen by the person. The class of the app stays beside it unchanged. Aidar says nothing about tax. |

1. Every row has fact_state stated, and every reader shows that it is what the person said. It is no verified balance, settlement or contract. A sum or a report that takes verified rows only leaves it out and names it among the rows not counted, with the reason stated_only.
2. A field that a document supports is not changed by a statement. The value of the document stays, link_to puts the statement beside it, and the difference is shown (BRD IN-05). The same holds the other way: a document that arrives later is compared by the third column, never overwrites the stated row, and is held with the question whether it is the same thing. After the answer the document carries the fields that it supports.
3. A reference shows at most its last three characters (PAR-29). A longer one is INVALID and is not stored.
4. These kinds use life.record_version, the similar search, the marker and the correction below like a deadline. withdraw also ends the reminders that the record made.
5. The fact about a doctor, a clinic or health cover belongs to Health (section 12) and is INVALID here with the reason use_health.
6. The dates of a fact. Each date gives an open item without an event, with made_from_id and made_from_kind, which name the record. They count as a reference for the marker (section 05, form follows, keeps its own). A day that has passed gives none.

   | Date | Type and lead (BRD PAR-06, PAR-12, PAR-14) | Repeats |
   | --- | --- | --- |
   | Each expiry of points | points, 90 days | No |
   | Birthday of a contact | birthday, 7 days | Every year, as said below |
   | Keeping in touch, only for a contact on the list | contact, on the day, 90 days after the last one was done, the first time after the day of entering | After it was done |
   | Renewal of a membership | bill, 30 days, and 7 days too when a fee is named. With the fee as its amount | Only when the person says so |
   | Expiry of a membership, when no renewal is named | contract, 60 days | No |
   | End of a contract | contract, 60 days, or the notice period plus 30 when that is longer. A period that cannot be read as a number of days, weeks or months counts as none, and the page says so | No |

   - Only the renewal is something that the person owes. The others are dates: they are listed, and they are due today on their day, but they are in no count overdue. After their day points, expiries and ends are shown as lapsed for 30 days, and nobody has to close them. Keeping in touch is on its own list, and the weekly edition names up to three (BRD DATE-03). It is in no other count of Home.
   - A birthday has no done and no waiting. Its day is computed at each reading from the stored date: the next one from today on, and the last day of February for the 29th in a year without it. So it comes again each year although nobody closed it, and no timer is needed. Its reminder follows that day in the same way. One function gives an item its day, and every reading and count uses it.
   - An open item that stands already for the same thing on the same day, for example from a mail, is not made a second time. The save finds it by the search for similar items, and the answer names it. It does not belong to the record and stays when the record is withdrawn.
   - Text, date, type and amount of such an item are corrected on the record. A correction of the record moves only the items whose date or words changed. withdraw ends the open ones, and those that are done stay.

### Correcting and withdrawing

Source: [Aidar-Data-Design, lines 1150 to 1158](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1150-L1158)

Correcting and withdrawing. An entered deadline, expense or odometer reading, and a fact that a person stated, carries row_version. life.record_version holds every version: tenant_id, record_kind, record_id, version_no, action (entered, linked, corrected, withdrawn, and those of an open item, a case and a marker), the fields of that version, reason, evidence_id of the statement, actor, recorded_at, receipt_id. It is append-only, class T, and carries the marker of its record.

1. The function locks the record, compares the expected version and writes three things in one transaction: the next row of life.record_version, the present values with the next row_version in the record itself, and a new user_statement as evidence. An older expected version changes nothing and returns STALE_VERSION. The caller needs the same rights as for entering the record. A correction that changes a field by which similar records are found (kind, name, person, vehicle, service, date, amount or currency) runs that search again, without the record itself and under the same rules. A record that similar_seen does not name returns STALE_VERSION with the list, and nothing is saved. There is no link_to here: when the two are the same thing, the person withdraws one of them. PATCH /events/{id} for an entered event and the approval of a proposed change do the same.
2. withdraw asks for a reason and sets the state withdrawn. The record then leaves every list, count, total and comparison at the next read, also the rows not counted. Its page and its history stay readable. A withdrawal is final. The person enters the record again when it was right.
3. Deadline. The due date and the reminder date are separate fields, and moving one never moves the other. withdraw also ends the open reminder. It is not a completion and is never shown as one. An approved change to a provider that still carries the old values and was not written yet is ended in the same transaction, in a list only the item of this record, and the answer names it (Ending a change, rule 6). A reminder belongs to one value of the date (for_date). When the due date or start changes, an open reminder for the earlier value ends, and the new value gets one of its own when its day is not past. A reminder that was sent or has passed for the earlier value never stands for the new one. The same value again, also after a detour, finds its row: one that was not sent is open again, and one that was sent stays sent. What a provider already holds is changed only by a new proposal.
4. The route serves a deadline that has no event, or only the one that was made for it, with or without a case, entered on the sheet or created by an accepted action claim. A deadline of another event is corrected with PATCH /events/{id}. correct can put a deadline or an expense into a case, or take it out. A marked case then gives its marker as in section 05.
5. Expense. Once a receipt is linked, the document carries the record. correct then accepts only payer and service, and withdraw is refused with INVALID and the reason document_linked. For a fact that a person stated the same holds field by field: correct of a field that a document supports, and withdraw of a record with such a field, are INVALID with document_linked.
6. An entered event, decision, review, case or experience is corrected with PATCH /events/{id}. withdraw uses the same route as the others and writes the next version of the event with the state withdrawn. It is refused with document_linked when evidence other than a statement of a person supports the event.
7. The withdrawal of an event writes one more report.daily_log row with the change type withdrawn, which supersedes the earlier row. The log shows the entry as withdrawn with the reason, counts it nowhere, and the case leaves it out of its timeline. Recall, search and the brief do not use it. An unwritten change of a provider that names the event is ended in the same transaction as in rule 3. A change that a provider already holds stays there, and the answer names it.

### State of an open item: how an item repeats

Source: [Aidar-Data-Design, lines 1174 to 1177](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1174-L1177)

6. An item that repeats (DATE-01), of whatever type. A repetition is verified when a document says it or the person does, on the sheet, in a correction or at an approval, and repeat_evidence_id names which. The person can say it for every item, also for one that a document made. The correction then writes a version of the item and changes nothing in the event. An assistant or a job never supposes one. done, and cancel of one date only, write the next item in the same transaction: the same text, type, person, case, priority, lead days and marker with health_taken, and previous_id. It has no event_id, because the event belongs to the item that is done. Its amount is not_recorded, because nobody has said the next one. An item has one next item at most.
   - The next due date is one step after the due date of the item, or after done_on when repeat_from is done. It is one step also when that date has passed already, so the date that was missed stands as overdue and none is left out. A month without that day takes its last day, and the day of repeat_anchor holds again for the next ones. A correction of the due date or of the repetition sets repeat_anchor to the due date that the item has after it. Any other correction leaves it.
   - An item without a verified repetition, also one of the type compliance, gets no next item. The answer says so, and the screen asks for the next date. For an inherited item the repetition comes from the transfer.
   - cancel without the choice is INVALID with scope_needed. cancel of the whole series writes no next item.

### Closing a case and what it taught

Source: [Aidar-Data-Design, lines 1195 to 1217](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1195-L1217)

BRD KNOW-07, KNOW-06, LOG-02. knowledge.case has one row for each event of kind case, written in the same transaction, and its ID is the ID of that event: tenant_id, case_id, state (open or closed), opened_on, closed_on, result (reached, partly, not_reached or given_up), outcome in words, row_version. Its versions stand in life.record_version with the kind case. It is class T and carries the marker of the event. The outcome is what the person says. It is no fact of the knowledge model and no evidence for one.

| Action | What it writes |
| --- | --- |
| close | closed_on, not in the future and not before opened_on when that is known, the result and the outcome. All three are needed. The case is closed. |
| correct | Another closed_on, result or outcome of a closed case. The name, the person and the service of a case are corrected with PATCH /events/{id}, open or closed. |
| reopen | The case is open again, with a reason when given. closed_on, result and outcome leave the present values and stay in the versions. |

1. The function takes the lock, the expected version, the version row and the statement as a correction of a record does, and adds one report.daily_log row that is linked to the case. close needs an open case, correct and reopen a closed one. Anything else is INVALID with the reason case_open or case_closed, and for a withdrawn case with withdrawn. The rights are those for entering the case. A case with a marker needs both health rights for that person.
2. Closing a case ends nothing else. An open item, a reminder, a deadline and a proposal of the case stay as they are, in their lists and counts. The screen shows before the closing each open or waiting item of the case that the caller may read. One that open_items_seen does not name returns STALE_VERSION with the present list, and nothing is saved. The person ends or keeps each item by its own route. The answer says nothing about an item that the caller may not read.
3. Nobody but a person closes a case. A statement with record_statement that a matter is finished is a log entry. An assistant can propose close, correct and reopen with memory_propose, and the approval runs this function with open_items_seen. No client, operator or job closes a case, also not when its last item is done.
4. A late letter or entry still joins a closed case by its link, and the case stays closed. The page shows the entry with its date, and offers to reopen. A new case with the name of a closed one is a new matter, because only open cases are similar (Records that a person enters, rule 2).
5. Parts of a case. The fixed parts of BRD KNOW-07 are the column part of knowledge.case_link: timeline, decision, obstacle, fix or open_question. An entry of kind decision is a decision, every other one is timeline, unless the person says another part, on the sheet or later with a correction of the entry. record_statement and propose_entry take it as case_part. The part changes nothing but the place on the page. The evidence links are the documents of the case.

What a closed case taught. knowledge.experience holds the reusable experience: tenant_id, experience_id, case_id, procedure, lead_times, lessons, warnings, triggers, re_verify_on, state (active or withdrawn), row_version, with its versions in life.record_version under the kind case_experience. It is another thing than a log entry of kind experience. It starts on the screen after the closing, or with propose_entry, kind case_experience, and then waits for the approval.

1. It needs a closed case. For an open one it is INVALID with case_open, and for the result given_up with no_outcome, because such a case has no real outcome. A case has one active experience. A second one returns STALE_VERSION with the present one, which the person corrects instead.
2. A part that was not said is null with not_recorded. At least one of procedure, lead_times, lessons and warnings is needed. Aidar shows the dates of the timeline beside lead_times and computes none into it.
3. A trigger has words and a date, or no date. A date that has passed is INVALID with date_passed. One that is more than 30 days away (BRD PAR-20) gives a life.reminder on the event of the case, every other one an open item with the case as its case_id and without an event, with the date of the trigger as its due date when there is one. The experience keeps the ID of what each trigger made. All of it is written in one transaction with one report.daily_log row.
4. correct writes the next version. A changed trigger moves or ends only what it made and what is still open. withdraw needs a reason, and ends the open reminders and cancels the open items in the same way. What was done stays done. Both work also while the case is open again. For a withdrawn case only withdraw works, and correct is INVALID with withdrawn.
5. When the case is reopened or withdrawn, the experience stays and carries the mark case_reopened or case_withdrawn wherever it is shown, also in recall. When the case is closed again, the screen shows the experience for correction, and the mark ends with the next closing, whether the person corrects it or not. A correction of the case to given_up changes nothing on the experience. The receipt of correct names the experience, so that the screen asks whether it is still right.
6. It takes the marker of the case and the same rights, also a marker that the case gets later, and so does what its triggers made (section 05, rule 5). The monthly review lists each active experience whose re_verify_on has come or is not recorded.
7. Forgetting a case empties knowledge.case, its links and the experience made from it, and the preview names them. What a trigger made is an entry of its own there.

### An amount that waits for a person: choices and what closes the line

Source: [Aidar-Data-Design, lines 1534 to 1536](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1534-L1536)

6. A person chooses with use or keep, against the version of the event that the page showed (POST /events/{id}/waiting-amounts). The page shows both amounts with their sources and times, and every other message that names one. use makes the waiting amount the current quote and keep makes it support. Both write decided_at, the next version of the event, one report.daily_log row and the receipt, and close the line. When the renewal was decided meanwhile, only keep is left. No client can choose. The sheet on which a person decides about the renewal shows a waiting amount beside the current one.
7. What closes the line: the choice, or the same message sent once more with its time when that makes the order known. In the second case the amount becomes the quote or support by rule 1. No other message closes it, also not a later one about the same renewal: that one can become the current quote, and the earlier question stays open. When a person withdraws or forgets the source of the waiting amount, or the event, the row and the line end with source_unavailable. While the source is only out of scope, both are on hold and come back with it (section 08, folder rule 16).
   The same for the amount that stands. Its sources are all messages and files that name it, and a choice of a person by rule 3 needs none. When a person withdrew or forgot all of them, rule 1 is applied to those that are left. An amount that a person put aside does not come back by it. When they are only out of scope, the amount keeps its place and is withheld with source_unavailable. It is in no total, comparison, reminder or brief text, and no other amount takes its place for that reason alone. A new message is compared with it as before, and it is shown again when its source is in scope.

### The routes

Source: [Aidar-API-and-MCP-Contracts](https://github.com/TambitionGroup/aidar/blob/8c18b31da914ae35ad764ead165165b274265a23/docs/rc9/Aidar-API-and-MCP-Contracts-v1.0-RC1.md), sections 04 and 05C

| Route | New or changed | Purpose | Surface |
| --- | --- | --- | --- |
| POST /records/similar, POST /records | NEW | A record that a person enters. The first returns similar records and saves nothing. The second saves, with the similar records seen, or links to one of them. Section 05C. | SUR-INBOX, SUR-SVC-02 to SUR-SVC-12 |
| POST /records/choices | NEW | The records that a field of a sheet can name: a vehicle, a contract, a case or a trip. A read with the search word in the body, so that no address and no log of addresses holds it. Not available to a client. Section 05C. | SUR-INBOX, SUR-SVC-02 to SUR-SVC-12 |
| POST /records/{kind}/{id}/versions | NEW | Correct or withdraw a deadline, an expense, an odometer reading or a fact that a person stated, or withdraw an event that a person entered. Change the state, priority or waiting state of an open item. Close or reopen a case. Expected version, reason, Idempotency-Key. Section 05C. | SUR-DETAIL, SUR-SVC-02 to SUR-SVC-12 |
| PATCH /events/{id} | TA 15 | If-Match, correction reason, Idempotency-Key. Returns the new version and the approved changes that were ended with it, or STALE_VERSION. | SUR-DETAIL |

| Route | Rule |
| --- | --- |
| POST /records/similar | The same body as POST /records without similar_seen and link_to. Returns at most five similar records with ID, kind, title, date, amount and evidence state. |
| POST /records/choices | kind vehicle, contract, case or trip; search word (at most 100 characters) or absent. Returns at most 50, and more (true when there are others): kind, ID, title, state, date (the start of a contract or a trip, the opening of a case, null for a vehicle) and about_health. Open ones first, then the newest first. A closed case is listed with its state, because a late entry can join it. A withdrawn record is not listed. The title of a vehicle is make, model and year or the tag, of a contract its counterparty, never a number. A record that the caller may not read is left out without a note. about_health true lets the sheet say that the entry gets the same mark |
| POST /records/{kind}/{id}/versions | kind deadline, expense, odometer, event or a kind of a stated fact; expected version; action correct, withdraw or confirm, and for the kind deadline also done, cancel and reopen; for correct the changed fields of the kind, for a deadline also priority (high, medium, low or none), waiting (on whom or what, since, next review, or none), repeats or none, and for one that has no event, or only the one that was made for it, the case or none; for correct also similar_seen when a compared field changes; for done the date and a note; for cancel of an item that repeats scope this or all; reason, required for withdraw and cancel. event accepts withdraw, and confirm for an entry that was reported through an AI client. Returns the new version and, for a deadline or an event, the approved changes that were ended with it. For done, cancel and reopen also next_item (ID and due date) or the reason there is none (does_not_repeat or already_there), and for reopen next_item_kept when the next item stays. STALE_VERSION also with similar records that similar_seen does not name. Another state of the record gives INVALID with the reason belongs_to_event, document_linked, withdrawn, unit_differs, use_health, scope_needed or other_evidence_needed. done, cancel, reopen, priority and waiting serve the item of an event as well. The answer names a provider task that still stands for the item. |
| POST /records/case/{id}/versions | expected version; action close, correct or reopen; for close closed_on, result (reached, partly, not_reached or given_up), outcome and open_items_seen (the IDs that the screen showed, may be empty); for correct the changed ones of the first three; reason. An approval of a proposed closing carries open_items_seen too. STALE_VERSION also with an open item that was not named, and then with the present list. INVALID with case_open, case_closed or withdrawn. withdraw of a case uses the kind event. |
| POST /records/case_experience/{id}/versions | expected version; action correct or withdraw; the changed fields; reason, required for withdraw |

## Look hardest at

1. Rights and markers: an entry or a correction that names a case, a vehicle, a contract, a trip or a person that the caller may not read or that carries a health marker, and every answer, refusal, list of similar records or choices, count and log line that could tell of it.
2. The dates of a fact (0092 to 0094): which open items are made, moved and ended when a record is entered, linked, corrected and withdrawn, also when an item was already done, moved by the person or stands for two records.
3. Two things at the same moment: the same entry sent twice with two keys, a correction beside a withdrawal, a case closed while an entry joins it, and the order of the locks.
4. Amounts (0097): which amount stands, which one is withheld, and what a person's answer changes when a source leaves the scope, comes back or is withdrawn.

## Belongs to a later step

| Point | Step |
| --- | --- |
| Proposals, the switches for what counts at once, confirm, and lists | PA-02-C |
| Calendar and task changes, the agenda, urgent notices | PA-02-D |
| Kinds of Health | OP-03 |
| propose_entry, record_statement, memory_propose, and forgetting | KD-09 |
| Search documents | KD-05 |
| The final numbers of the migrations | Given when the step joins the common branch |
| Points already logged in Phone-Health-Notes.md, rows D-L53 to D-L61 | As named there |
