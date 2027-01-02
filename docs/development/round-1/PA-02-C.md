# Round 1 request: PA-02-C, proposals, entries said in an AI client, and lists

Range: 7484d31..3afee924458a00c33afb0ad8d6c79f3d89662021
Notes: docs/development/Core-Notes.md, section "PA-02 part C"
GitHub run: https://github.com/TambitionGroup/aidar/actions/runs/53213759523, commit 3afee924458a00c33afb0ad8d6c79f3d89662021, passed on 1 January 2027 at 23:15 UTC (all test projects, simulation only)

PA-02 is built in four fixed parts. This is part C. The range has three commits. bbf2260 brings the pages of proposals of pull request 24 up to 5644208, which passed two review rounds there, so read it only where 1a92a7b changes what these pages are told. 1a92a7b is the part itself and is to be reviewed whole, and 3afee92 adds test cases, a fixed order in one older test, and notes. Reading order: the migrations 0078 to 0082 (provisional numbers, 0069 to 0077 belong to other threads or are free), then apps/api/src, packages/contracts/src, then the tests. The files under packages/contracts/generated are made from packages/contracts/src and need no reading.

## The step must achieve

From the Development Plan, row PA-02, the sentences that part C has to fulfil:

1. No effect leaves without an approval.
2. A paused or uncertain effect is visible as pending, a failed one as a processing failure, and neither is repeated automatically.
3. A decision binds one revision, a list reports a result per item, and a retry needs a check that found nothing.
4. A withdrawn item of a list leaves the operator list and the counts, and the others stay.
5. With every switch off nothing that is told to an AI client counts before a person confirms it, and with one on only something new of that kind does.
6. A fact that a person stated is marked so and enters no verified total. In this part: an entry that counted at once carries the name of the client that said it until a person confirms it.

From the rules of the database that hold for every step:

7. Every read and write is bound to the tenant and the rights of the signed context. Row security is forced on every table.
8. A write is done once for one request key. A second call with the same key and the same content gives the same answer, and one with other content is refused.
9. ops.receipt holds identifiers, the operation, the outcome and the time, and no value.

## Contract

Copied from the design in pull request 2 at commit b43e0a1. Where a rule speaks of a calendar or a task target, of health statements, of the family record or of knowledge facts, it belongs to a later step (table at the end).

### Proposals, revisions and lists

Source: [Data Design, lines 1022 to 1076](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1022-L1076)

BRD ACT-04, ACT-06, ACT-09 to ACT-11. A proposal is an identity. What is decided is one of its revisions.

| Entity | Key and main columns |
| --- | --- |
| life.proposal_revision | tenant_id, proposal_id, revision_no, content (before, after, both time windows with zone, one occurrence or the series, target, notice to other people), record reference and record_version when it changes a record of Aidar, names (the IDs of all records that the content names, section 05), expected provider version, evidence_id, digest, made_by, made_at, made_under (Carrying out an approved change, rule 5). Append-only. |
| life.proposal_item | tenant_id, proposal_id, revision_no, item_no, writeback_kind (VOC-15), object reference, record_version (the version of that object from which the item was made), waiting_since, content. Append-only. Only for a write-back list. |
| life.proposal_decision | tenant_id, proposal_id, decision_no, revision_no, item_nos (null for the whole proposal), decision (approve, correct, reject, decline, drop, check, retry, withdraw, close), actor, actor_kind (user, job, or client for an entry that counted at once), reason, decided_at, receipt_id. Append-only. |

1. Every decision names the proposal and the revision. The function locks the life.proposal row, compares the revision with current_revision_no and tests the state. Another revision returns STALE_VERSION. A revision is never changed.
2. correct inserts the next revision and leaves the proposal in state proposed. The new revision needs its own approval. A person can say with correct, and for the kinds entry and rule also with approve, whose health the proposal concerns when it has no marker. The function of section 05 then marks the proposal with all its revisions first, and what the approval writes carries the marker. When the proposal is a change of a record that exists, it marks that record as well, in the same transaction and before the change is written. The person needs the right to do so (section 05, When a marker is set later, rule 7), and a record that carries another person already makes the approval INVALID with other_person, so that the person settles that on the record first. It never takes a marker away, another person than the one the proposal carries is INVALID, and a write-back list is INVALID, because its items get their markers from their records. The next revision of an external change holds the neutral word as its text for the provider.
3. For the kinds entry and rule, approve writes the record and no effect (An entry that starts in an AI client, below). For every other kind approve writes one life.effect per item, or one for a single change, with attempt_no 1 and state prepared. life.effect carries revision_no and item_no, which is 0 for a single change. Unique on tenant, proposal, revision_no, item_no and attempt_no, so an approval that is sent twice writes once. A confirmed appointment also creates its event, one reminder and one open item in the same transaction, and an effect only when a target calendar was chosen. life.proposal keeps the ID of that event. A later approval of the same proposal creates none of the three again. It writes the next version of that event, and moves the reminder and the open item as far as they are still open. The external target stays the same row, so the calendar entry is changed and not added.
4. A proposed appointment that was never approved expires seven days after it was first proposed (PAR-16). A correction before the first approval does not move that date. The first approval sets expires_at to null for good, so a corrected appointment waits for its decision without a limit. From expires_at on it is in no count, and approve and correct return STALE_VERSION with state dropped, also when the job that writes the drop and its log entry has not run yet. Other kinds do not expire.
5. A proposal that no person has approved and whose sources are all out of scope is on hold and not withdrawn (section 08, folder rule 16). Finding the same item again adds an evidence row to the proposal. The number shown is the number of evidence rows after the first. A rejected or declined proposal is not made again from evidence that it already carries.
6. After an attempt that failed or ended uncertain, a person can ask for a check. It is a read at the provider and writes nothing there. The check is one row of life.effect_check: effect, asked_at, checked_at, outcome (absent, present, different, unavailable), readback. present sets the effect to verified. different sets it to failed with error_class target_changed, and a new revision is needed.
7. retry is accepted only when the latest attempt is failed or uncertain and its latest check says absent. It inserts the next attempt. Without that check it returns INVALID and names the missing check. An attempt in state prepared that is not ended has not been reported yet, so it can be neither checked nor retried. The operator receives it again in its next run and looks for the intended state before it writes.
8. A correction after an approval is accepted only for a single change whose latest attempt is on hold, or failed with a check that says absent or different. The proposal then returns to state proposed with the next revision. In any other case two versions of one change could reach the provider. After a verified change a further change is a new proposal. An approved appointment without a target calendar has no attempt, and a later change is a correction of its event.
   While the correction waits, the event, its reminder and its open item keep the values of the approved revision, with the mark that a correction waits. The corrected revision names the version of the event that it changes. approve returns STALE_VERSION when the event has a newer version, or when a late report shows that the earlier revision was written after all.
   reject or decline of a corrected revision ends that revision only. The proposal is approved again with its last approved revision, the event stays as it is, and the attempts of that revision count again and allow the same decisions as before. So neither the appointment nor the unwritten change disappears.
9. withdraw ends an approved change that was not written, and close ends one that cannot or need not be written any more, by the table under Ending a change. Neither writes to a provider, and neither removes the event of a confirmed appointment. An operator that reports an attempt after a withdrawal gets its report stored, and the effect then shows what the provider holds, because the outside world decides what is true.

A list. A write-back list is one proposal whose revision holds the items. Leaving an item out, or adding one, makes the next revision. Once a revision is approved the list is closed for new items. What was left out and what is found later form the next list, a proposal of its own. An item is in at most one list in which it is proposed, or approved with a change that is neither verified nor ended. The function that builds a list holds the lock on the standing obligation row, so two runs cannot place one item twice. A list holds items with exactly the same marker only, or unmarked items only, because the row carries one marker.

| Result of one item | Condition, tested from the top |
| --- | --- |
| written_late | The change was ended, and a later report says that the provider holds it or may hold it (late_open) |
| withdrawn, closed | The change was ended with that value |
| written | The latest attempt is verified |
| already_done | The operator found the intended state before it wrote, and reported it with no attempted action. The effect is verified. |
| needs_approval | The target changed. The item goes into the next list, and its change in this list is ended as moved in the same transaction, so that it counts once. |
| blocked | The latest attempt is hold, or failed for another reason, with that reason |
| outcome_unknown | The latest attempt is uncertain |
| waiting | The latest attempt is prepared |

A list counts as one object. It is a processing failure while any item that is not ended is failed or any item has late_open, otherwise pending while any item that is not ended is prepared, uncertain or on hold.

Ending a change. One change is a single change or one item of a list. Its latest attempt keeps the state that the provider work gave it (VOC-13), and the end is a mark beside it: ended_at, ended_as and the number of the decision. A change with that mark is called ended.

| Decision on an approved change | Accepted when the latest attempt is | Result |
| --- | --- | --- |
| withdraw | prepared or hold | Ended as withdrawn. The change is not wanted. |
| close | hold or failed, uncertain after a check that says absent, or any state with late_open | Ended as closed, and late_open is cleared |
| check | failed or uncertain | As in rule 6. It is also accepted for an ended change with late_open, and for one that was ended while it was prepared (Carrying out an approved change, rule 8). |
| retry | As in rule 7, not ended and not out of date, and the record has the marker under which the text was made (Carrying out an approved change, rule 5) | The next attempt |

1. An ended change is never handed to an operator, never retried, and in no count, in no standing obligation and in no test for a second list. The one exception is late_open. The single condition for the operator is: the proposal is approved, the attempt is the latest one of the approved revision, its state is prepared, and it is not ended. One view holds this condition, and list_pending_actions, the counts and the builder of a list read that view.
2. On a list, close, check and retry name the items. Without them the answer is INVALID with the reason item_required. withdraw without items ends every item that is prepared or on hold and leaves the others as they are. A decision is accepted for all named items or for none, and the refusal names the items that prevent it. approve, correct, reject and decline concern the whole revision and name no item.
3. After such a decision the proposal is withdrawn when every item was ended as withdrawn, and closed when every item was ended and at least one of them otherwise. Else it stays approved.
4. The builder of a list does not propose again what a person ended as withdrawn, for the same object, kind and record version. A change that was closed or moved can be in the next list.
5. Out of date. A change is out of date when its record was withdrawn, or when a later version of the record changed a field that the change carries. approve and retry test this and return STALE_VERSION with the present version, for a list with the numbers of the items. The person leaves these items out, or closes the one that failed, and the next list carries the present values.
6. When a person corrects or withdraws a record, also with PATCH /events/{id}, every approved change that this makes out of date and whose latest attempt is prepared or on hold is ended as withdrawn in the same transaction. Its row in life.proposal_decision names the person, the item and the version of the record. A change that failed or is uncertain is not ended by this. It stays in the counts, and rule 5 refuses its retry.
7. Order of locks. Every function that touches a record and its changes locks the record first, several records in the order of their ID, then the proposal, then the effect. report_effect locks the proposal and then the effect. So a withdrawal and a report never pass each other: the second one sees the first.
8. A late report. An operator can have received the change before it was ended. Its report is always stored, and the state of the attempt follows it. When the report says verified or uncertain, late_open is set: the provider holds, or may hold, something that Aidar has withdrawn. The change is then a processing failure until a person closes it or a check says absent. Nothing is undone at the provider without a new proposal. A late report of a failure or a hold sets no mark. The answer to the operator carries ended, so that it writes nothing more for this change.

### An entry that starts in an AI client

Source: [Data Design, lines 1240 to 1302](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1240-L1302)

BRD LOG-02, DATE-01, DOM-08, CARE-02, CARE-06, RULE-01, ACT-04, OPH-07, MED-07. The present systems take these things from a chat. In Aidar they start there as a typed proposal, and a person confirms it in Aidar. The tool is propose_entry (API 07).

| What | Kind of life.proposal | What the approval writes |
| --- | --- | --- |
| deadline, case, expense, odometer, experience, and the kinds of Facts that a person states | entry | The record of the sheet (Records that a person enters). An experience is a log entry. |
| case_experience | entry | The reusable experience of a closed case, by the function of the screen (Closing a case and what it taught) |
| kept_report: service_report, analysis | entry | One row of report.kept_edition |
| health_statement: home_measurement, symptom, medicine_in_use, medicine_stopped, allergy, vaccine, emergency_contact, condition, procedure, device, attribute, care_contact, cover, dose_taken, habit, visit, other, correction | entry | The record of section 12, What a person writes in Health |
| health_request: tracked_test, topic, question_sheet, intake_answer, tax_choice, report | entry | The record of the same table of section 12, through the function of its route |
| family_history, family_change | entry | A row of the shared family record, through the function of POST /family/{space}/changes. An exclusion is written to the private record of the member. |
| change, from memory_propose | entry | The next version of one record that Aidar holds (What the approval of memory_propose writes, below) |
| rule | rule | A new rule: a row of ops.rules or ops.local_rules in status proposed. A change, a pause or the end of a rule: its next version (section 14, Saving a rule). |
| calendar_change, task_change | proposed external change, as from any other source | An effect for the writer of effects. All rules of the section Proposals, revisions and lists hold unchanged, also who may decide. |

1. One transaction writes the proposal in state proposed, its revision 1, the source.evidence row of kind user_statement with reported_through, and the receipt. It writes no record, except by rule 11. Until the approval the content is in no list of records, total, series, reminder, case, brief text, search, recall or answer of a tool, it is no evidence, and it closes nothing. It is only a member of approval_needed. A calendar or task change is also in pending_writeback, like every proposed external change.
2. The values are typed. A field that the person did not say is stored as null with the reason not_recorded, and the receipt names the missing fields that the approval will need. Nothing is guessed. One call holds one deadline, one purchase, one reading or one statement.
3. The request_key works as in rule 4 of the section above: random, one per thing that the person says, REPLAY for the same content and CONFLICT_KEY for another one. A second proposal for the same thing is not refused. The similar records are found at the approval, where they decide.
4. replaces names an earlier proposal of the same client that is still in state proposed, of the same kind and for the same person's health. The call then writes the next revision of it instead of a new proposal, because the person corrected themselves in the chat. An approval of the older revision returns STALE_VERSION. Any other proposal ID is NOT_FOUND.
5. A proposal of kind entry or rule belongs to the account of the grant (owner_account_id). It is listed, counted, opened and decided for that account only, with the condition and the policies of the section Exceptions of one source owner, because another member cannot confirm what they did not say. When the membership of that account ends, its open proposals of these kinds are dropped.
6. approve is a write of a signed-in person in the browser and names one revision. For kind entry it runs in one transaction: the function that the sheet uses, with the same checks of the fields, the same rights of the deciding person and the same search for similar records. There is one such function for the sheet and for the approval, and no other way from a proposal to a record. A missing field that the sheet requires returns INVALID with its name. A similar record that similar_seen does not name returns STALE_VERSION with the present list, and nothing is saved. link_to adds the statement to the chosen record and writes no second one.
7. The record has the statement made in the browser session as its evidence, so it is stated by the person and not only reported. Rule 12 says what holds for an entry that counted at once. The reported statement stays with the proposal, until the record or the proposal is forgotten. life.proposal keeps record_kind and record_id. No life.effect is written for the kinds entry and rule.
8. correct writes the next revision, reject ends the proposal and keeps its history. After the approval the proposal takes no further decision, and the record is corrected and withdrawn by its own route. check, retry, withdraw and close are INVALID for the kinds entry and rule. These kinds do not expire.
9. A health statement, a health request and both family kinds need concerns_health_of, and the client needs aidar.health.read and aidar.health.write for that person. A deadline, case, expense, odometer reading, rule or change that concerns someone's health, or that names a marked case or record, takes the marker in the same way. The order of the checks is that of rule 7 of the section above, and nothing is stored when one fails. The marked proposal is shown with its content only on the Health pages of that person, by GET /health/{subject}/proposals. The screen shows every field of the revision before the approval. Home and the widget count it neutrally (section 05, rule 6). The person who decides needs health.read and health.write at the time of the approval.
10. record_statement, propose_entry and memory_propose share the limit of 50 a day for one client that holds aidar.statements.write. A symptom over the limit is not stored, and the answer still carries the safety text.
11. Confirmed by default, with switches. BRD KNOW-08, decision of the Owner of 1 January 2027 on CON-009. An entry waits until a person confirms it. A person can allow one client to let entries of three kinds count at once:

| Switch | Key in ops.config | What it covers |
| --- | --- | --- |
| Facts | entry.fact.enabled | memory_propose for a fact of the knowledge model: a predicate that may count at once, on an entity that Aidar holds and that has no value of it yet, or a note (rule 13) |
| Dates | entry.date.enabled | propose_entry of kind deadline with a due date, without a type or with the type identity document, warranty, return, birthday or contact |
| Open items | entry.open_item.enabled | propose_entry of kind deadline without a due date, with the same types |

   - A switch is a row of ops.config with the account, the grant ID of the client in scope_ref, and true or false. No row is off. So it is one switch for each kind, account and client, and the switches of one member say nothing for another.
   - Only the signed-in person changes it, in a browser session, for an own client (PUT /clients/{id}/entry-switches). A restrictive policy refuses every INSERT and UPDATE of a key that starts with entry. outside the kind user. No tool, scope or field of get_context changes or shows a switch. Each change writes an audit row and is in Activity. Every new grant starts with all three off, also one that replaces another, and the page that allows the client says so.
   - Switching off is a narrowing like every other key that ends with .enabled: it goes into the revocation journal, so a restore does not switch it on again (section 14). It changes nothing that is recorded. An entry that waits goes on waiting when a switch is turned on.
   - The old key entry.becomes_record and its CHECK are dropped by the migration that adds this.
   - Every other kind has no switch and waits: case, experience, case_experience, expense, odometer, points_balance, membership, contact, contract, invoice, vehicle, trip_purpose, kept_report, every health and family kind, rule, calendar_change and task_change. A kind, type or predicate is added to a switch only with a reviewed change of this table. In doubt it waits.
12. Counting at once. The function of propose_entry and memory_propose writes the proposal as in rule 1. In the same transaction it then tests the conditions below. When all hold, it calls the function of rule 6, as its second caller. Otherwise the proposal waits like any other. An entry waits as a whole or counts as a whole.

| It counts at once only when | Otherwise, for example |
| --- | --- |
| The switch of its kind is on for this client and account, and the grant also holds aidar.search, so that the search below sees what the person's own screens show without health | A client that may only write leads to records that nobody compared |
| It is something new. It changes, corrects, ends, reopens, cancels or withdraws nothing that exists, names no record and no case, and has no replaces | "The library card ends in June, not in May", also about an entry that counted at once before. An existing record is changed only by a person. |
| The client sent about_health no, no concerns_health_of, and no word of the entry is in the fixed health vocabulary (API 05B, POST /search) | A vaccination date, or not_said |
| It has no amount, no currency and no number with a currency sign, code or word beside it | The club fee of 80 dollars |
| No word of it is in the fixed list for completion, rules and calendar | "The form is done", "from now on", "move the dinner" |
| It has no repetition, because a repetition needs the word of a person in Aidar or of a document (State of an open item, rule 6) | "Every two years" |
| No field that the sheet requires is missing, and the client sent the mark statement and no evidence reference | |
| The wide search finds nothing. It compares the name with every entry, open item in any state, date, stated fact, note and entity name that the client may read, whatever the dates are, by the comparison of Records that a person enters, rule 2. A record with the state withdrawn is left out. | Another date for the same permit in a document, or an open item about the same plumber |

   - For a fact the function inserts the edge with ON CONFLICT DO NOTHING. It goes on only when this transaction made the edge. An edge that stands already, with a present, earlier, suggested, disputed or rejected value, or one that the client may not read, makes the entry wait. So a told value never replaces one, and a hidden one is never covered.
   - The word lists and the pattern for amounts are fixed, versioned in the code, in English and Chinese. They are a second net beside the typed fields: a hit makes an entry wait, and the absence of a hit proves nothing. The person sees every entry that counted, with the client, in Activity and on its own page.
   - What is written is what an approval writes, with these differences. The evidence is the reported statement of rule 1, with reported_through. life.proposal becomes approved with one row in life.proposal_decision: approve, actor the account, actor_kind client, and as reason the switch with its row_version. A fact gets one knowledge.decision of the kind stated_through_client with that evidence as its basis. This is the one case in which a reported statement supports a fact, and it never supports a link (section 10, Links between records, rule 7).
   - Every reader shows it as stated through the named client and never as verified: the page, lists, Home, the brief, search, recall and every tool. fact_state is stated, and origin is through_client with the name of the client at that time. A later document, a correction or confirm of the person ends this mark. confirm on the record writes the next version with a statement made in the browser and changes no value. Correcting and withdrawing go by the routes of the record.
   - A similar record that the client may not read does not hold the entry, because the answer would name its existence. The person sees it: the page and the list of entries that counted show similar records by the rights of the person, with the offer to withdraw one.
   - The answer is COMMITTED with the receipt, and get_receipt is the readback. An entry that waits although the switch is on gets the plain HELD, without a reason. The reason is shown in Aidar: the proposal keeps it as waits_because, a fixed word of the table above. So a client can learn only that something made an entry wait.
   - A repeated call with the same request_key gives REPLAY of the stored answer, also after the switch was turned off. An entry that began before the switch-off was committed counts as said before it.
   - It counts in the limit of rule 10. Without a marker it is visible to every member with the life purpose, like any other entry, and the page with the switches says so.
13. A note. BRD KNOW-06, MEM-01. Not every fact has a predicate of its own ("the spare key is with the neighbour on the left"). The controlled vocabulary therefore has the predicate note: multi-valued, at most 500 characters in value_text. It stands at the entity that it is about, or at the entity of the account's own person when none is named. memory_propose takes it with note and the optional entity. A note is a fact like any other, with both clocks, correction and history. It is never a link, and no rule, sum or comparison reads its words.
   The vocabulary says for each predicate whether it may count at once. note and weekly_review_day may. One about health, money, a completion, a rule, an appointment, a reference number, a telephone number or an address never may.

### Refused and pending writes

Source: [Data Design, lines 1475 to 1490](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1475-L1490)

Register item DIS-006. The inherited system records a write that a store refused as an entry that waits for an update. Aidar has three different cases and keeps them apart.

| Case | Record | State | Shown as |
| --- | --- | --- | --- |
| A provider refuses or does not confirm an approved change to a calendar, a task list or a file | life.effect, with writeback_kind (VOC-15), attempt_no, provider_readback and the refusal message as error_class and a short text without values | One of VOC-13. A refusal is failed. An unknown outcome is uncertain. A missing condition is hold. | Home count processing_failures when failed and pending_writeback when uncertain or on hold, Activity, and the item's own detail |
| Aidar refuses a write by an operator for a business reason: conflict, stale version, capability blocked, or held without a question for a person | One ops.audit_event per attempt, and one ops.exception of kind refused_write per principal, operation and request key, with first_seen, last_seen and next_action. The outcome code names the reason. | open until a later write with the same business key commits or a person closes it | Activity |
| An inherited entry that waits for an update | life.effect with writeback_kind and legacy columns: sheet label, row key, column, proposed value and refusal message as the source gave them, under the class and marker of the record it concerns | hold, with writeback_kind refused update | Migration report, Activity and the item's detail. Nothing is written to the old store. |

1. A refusal for authorization reasons is an audit event only. It returns nothing about the object.
2. A refused write changes no fact. The proposed value is kept only in the effect row and is labelled proposed.
3. The Home counts pending_writeback and processing_failures never hold the same object. The rules are below.
4. The standing write-back obligation (BRD ACT-09, PAR-17) is one life.obligation row per tenant. Its count and the oldest date are computed at read time from the changes that are not ended and whose latest attempt is prepared, uncertain, hold or failed, so that the row never disagrees with them. It closes when the count is zero. Its number differs from the Home count pending_writeback on purpose: it includes failed changes, because they still have to be written, and leaves out proposals without an approval. The row itself is a member of no bucket.
5. life.effect gains the columns proposal_id (the approved proposal, null for a write without one), writeback_kind, error_class, legacy columns and the columns of Ending a change. For a write without a proposal the same rules hold with the effect in the place of the proposal. Its states are VOC-13.

### The routes

Source: [API and MCP Contracts](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-API-and-MCP-Contracts-v1.0-RC1.md), sections 04 and 05C

| Route | New or changed | Purpose | Surface |
| --- | --- | --- | --- |
| GET /proposals, POST /proposals/{id}/decisions | NEW | List proposed appointments, external changes, write-back lists, and the entries and rules that started in an AI client. A decision names one revision: approve, correct, reject, decline, check, retry, withdraw or close, and on a list the items for the last four. Approval creates an effect for an operator, or the record of an entry or a rule, and never calls a provider. Section 05C. | SUR-PROPOSALS |
| PUT /clients/{id}/entry-switches | NEW | Lets entries of one kind from one own client count at once, or ends that. Body: kind (fact, date or open_item), on (true or false), expected version (0 when the switch was never set). Idempotency-Key. Signed-in browser session only: no client, widget, device or job credential, and no tool. Another account's client is NOT_FOUND, an ended one INVALID. Turning one on is INVALID with search_needed when the client does not hold aidar.search. Section 06. | SUR-SOURCES |

Details:

| Route or answer | Content |
| --- | --- |
| POST /proposals/{id}/decisions, kinds entry and rule | revision; decision approve, correct or reject; for correct the changed fields; for approve and correct concerns_health_of or absent, only for a proposal without a marker (then with both rights, and INVALID with other_person when it carries one); for approve of a cancel of an item that repeats scope this or all; for approve of an entry similar_seen and link_to as in POST /records; for approve of a condition, dose_taken, visit or other felt_now no, and for correct of one of them type symptom with severe_or_worse; for approve of a kept_report of type analysis about_health no; for correct of the type other also another type; for approve of a rule activate as in POST /rules, and checked_on for a limit or a band; for approve of family_history the space, the member, and the answers special_topic and add_special_topic; for approve of a family_change the space and the members, and for one of type condition the row with its version and, for new words or another relative, the two answers as for family_history; reason when given. The answer to approve names the record: kind, ID and version, and for a correction of a symptom also the notice. INVALID with the names of missing fields, with severity_needed for a symptom, with symptom_needed for a condition, dose, visit or other entry that the person feels now, with use_health for an analysis that speaks of someone's health, or with the reason of the function that the approval runs. STALE_VERSION with the present similar records, with the present values of the record that would be changed, or for another revision. |
| POST /proposals/{id}/decisions, other kinds | revision; decision; for approve of a calendar or task change similar_seen and link_to as in POST /records, target (the ID and version of the entry or open item that the person picked) when the proposal names none, and the version of the event that the screen showed; for correct the changed fields, and concerns_health_of as in the row above except on a list, or, for a list, the items left out; items (their numbers) for check, retry and close on a list, and for withdraw when it does not concern all unwritten items; for withdraw and close of a calendar or task change also keep (provider or aidar) with the version of the event and the time of the reading that the screen showed, never required; reason when given. Without keep the event stays as it is, and the answer names each open difference (Data Design 09, A calendar or task change, rule 6). INVALID with item_required without them. INVALID with target_needed for a completion without the date of its occurrence. STALE_VERSION names the items that are out of date (Data Design 09, Ending a change), and gives the present similar events or the newer version of the event. |
| GET /proposals, proposal | ID, kind, state, revision, before and after per field, both time windows with zone, scope (one occurrence or series), target, notice_to_others, source line reference, found_again, first_proposed_at, expires_at for an appointment that was never approved, event_id, correction_waiting with the approved revision beside it, decisions allowed now SCR-PROPOSALS One proposal |
| GET /proposals, entry or rule | ID, kind entry or rule, type of the entry, state, revision, every field with its value or not_recorded, missing (the fields that the approval needs), said_at, reported_through (name of the client), similar (at most five, as POST /records/similar), severe_or_worse for a symptom, felt_now for a condition, dose, visit or other entry, waits_because (only when a switch of its kind is on: changes_record, similar, differs, health, amount, completion_rule_or_calendar, repeats, missing_field or not_covered), counted_at_once true for one that the switch let through, became (kind, ID and version after the approval), decisions allowed now. For a correction, a stopped medicine, a change, and a rule that is changed also the present value beside the new one, or the records to choose from when only a name was given. For a rule may_activate. For family_history the spaces and members to choose from, the present conditions of each member in the space, and the active exclusions of the person. For a family_change the spaces, and the members with their versions, and for one of type condition the present conditions of the relative with their versions and contributors. For a kept_report every piece of text with its records, and the records that changed since. A calendar or task change from an AI client has said_at and reported_through beside the fields of the row above, the date of the occurrence, the event that already holds the reference, and otherwise the similar events. Only for the account that said it. A marked one comes here without content, with the neutral text and its address. GET /health/{subject}/proposals returns the same fields with their values, and a marked calendar or task change with the fields of the row above. SCR-PROPOSALS, Health pages |
| GET /proposals, stages | proposed, approved, sent and read_back, each with time and state. error class. last check: checked_at, outcome (absent, present, different, unavailable) and the present state at the provider when it differs. retry is allowed only for a failed or uncertain attempt and after absent, never for an ended or out of date change. ended: at, as (withdrawn or closed), by whom, and written_late when the provider reported it afterwards. difference for a calendar or task change: as in GET /events/{id}, difference. operator_available, before the approval and for an approved change that was not sent: true or false, with the reason no_writer, client_paused, no_health_right or target_not_allowed (Data Design 09, Carrying out an approved change, rule 4). Stages of an approved change |
| GET /proposals, list | Revision, number of items, and per item: ID, writeback kind, title, waiting_since, number, result (waiting, written, already_done, needs_approval, blocked, outcome_unknown, withdrawn, closed, written_late), reason, ended_at with who, decisions allowed now. For a list with a marker also waits_for_health_operator, and per item whether it names no marked record itself and only waits with the others List approved as one revision |

Per client GET /clients also returns entry_switches: for fact, date and open_item on, version, since and available (false without aidar.search). All three are off for a new client, also for one that takes over the access of another. The page says what each one does in these words, from the localization set: entries of this kind count without your confirmation, marked as said through this assistant and not verified, and every member of the workspace sees them. Health, money, completion, rules and the calendar always wait for you, and so does every change of something that Aidar holds. counted returns how many entries of this client counted at once and the address of their list (GET /activity with the client and the kind counted_at_once), in which each row can be confirmed, corrected or withdrawn and names a similar record when there is one. GET /connections/describe never mentions a switch. Data Design 09, An entry that starts in an AI client, rules 11 to 13.

## Look hardest at

1. api.decide_proposal and what it calls (0080): one revision, the version of the record, the order of the locks, two decisions at the same moment, and a repeated call.
2. What counts at once and what waits (life.say_entry, life.waits_because, life.is_known and life.say_proposal in 0081, with ops/db/test/at-once.db.test.ts): can an entry count that changes something, names a health matter, an amount, a completion, a rule or an appointment, or doubles a record.
3. What ends with a correction or a withdrawal of a record (the trigger of 0080), and what is handed out after a health marker was set (made_under in 0078 and 0079).
4. Lists (0082): an item that is lost, comes twice, or stands in two lists, and the list that follows an approved or rejected one.
5. What an answer or an error says to a caller who may not read a record that is concerned: api.list_proposals, api.get_proposal, api.decide_proposal, and the entries of another account.
6. Stages and counts (0078 and 0079): Home, the list and the page of one proposal must agree.

## Belongs to a later step

| Point | Step |
| --- | --- |
| Entering and changing records other than an open item, cases, facts that a person states. Their functions are called here and stand in the tests as simple ones (ops/db/test/part-b.ts) | PA-02-B |
| Approving a calendar or task change, its targets and differences, the agenda, urgent notices | PA-02-D |
| The report of an operator and the list of changes that it gets | XO-05 |
| The tools propose_entry, record_statement and memory_propose, their limit of 50 a day, facts and notes of the knowledge model | KD-09 |
| Health statements, health requests, symptoms | OP-03 |
| Family history and family changes | OP steps of stage 4 |
| Kept reports | PA-05 |
| Points already logged in Core-Notes.md, tables "Logged, not built" | As named there |
