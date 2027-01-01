# Round 1 request: PA-02-A, health markers and open items

Range: 65ee805..ba89bdda687e1f729d491fcd66513e9ed12b9193
Notes: docs/development/Core-Notes.md, section PA-02, part A
GitHub run: https://github.com/TambitionGroup/aidar/actions/runs/53198701016, commit ba89bdda687e1f729d491fcd66513e9ed12b9193, passed on 1 January 2027 at 21:07 UTC (all test projects, simulation only)

PA-02 is built in four fixed parts. This is part A. Reading order: the migrations 0056 to 0061, then ops/db/src (bootstrap, deployment-check), apps/api/src, packages/contracts/src/core, then the tests. The files under packages/contracts/generated are made from packages/contracts/src and need no reading.

## The step must achieve

From the Development Plan, row PA-02, the sentences that part A has to fulfil:

1. An open item can be done, cancelled and opened again, with priority and waiting state.
2. Marking a case for health hides every row that holds its words, whenever it was made, and hides no record that is another person's own.
3. A verified repeating item goes on after it is done.
4. The first migration of this step is order 3a of Data Design 16, with the roles aidar_marker and aidar_closer made before it by the project default owner.

From the rules of the database that hold for every step:

5. Every read and write is bound to the tenant and the rights of the signed context. Row security is forced on every table.
6. A write is done once for one request key. A second call with the same key and the same content gives the same answer, and one with other content is refused.
7. ops.receipt holds identifiers, the operation, the outcome and the time, and no value.

## Contract

Copied from the design in pull request 2 at commit b43e0a1. The rows of its log are A-68, A-70 to A-74, A-79, A-85 and A-97 to A-99.

### When a marker is set later

Source: [Data Design, lines 517 to 554](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L517-L554)

A case can be marked long after records were made in it and from it. One function does this for every kind of record, so that no route keeps a list of its own. It is ops.mark_health, and ops.clear_health takes a person away again (rule 8). No other function changes the marker of a row that exists, apart from the restriction capture of an authorized restore (section 14), and the runtime role cannot (section 03). Every act that marks one calls it: a person who classifies a case or a record, also a single entry and one that is withdrawn (POST /records/{kind}/{id}/health-marker), a marked document that joins a case, an answer to an intake question, a correction of the person, the approval of a proposal that a person marks, and a correction that moves an entry into a marked case.

1. It starts with the row that is marked. It then takes every row that points to a row it has, and goes on from there until it finds no more. It never goes from a row to what that row points to. The one exception is a case, which takes its members through knowledge.case_link as far as a person wrote them. A person wrote an entry when they entered it, stated it in an AI client, approved it or corrected it. life.event keeps this as person_wrote, which the function that writes such a version sets, and which is never taken back. An entry whose words come from a source only, such as a mail, a document, a calendar entry or a meeting note, keeps the classification of that source.
2. Where a row points is not left to the function or to its caller. ops.export_object, which has one row for every table, has the column marker_path. For every table of class T and P it holds one of the forms below, with the columns. The release check fails for such a table without it, and for a column that names a record and is neither in it nor excluded there with a reason. A new kind of record can therefore not be forgotten.

| Form | Meaning | Tables, among others |
| --- | --- | --- |
| child | No marker of its own. It is read through its parent. | life.event_version, life.reminder, life.effect, life.effect_check, life.proposal_decision, life.claim_decision and the like |
| child with a reference | The same, and a column of it names another record. When that record is taken, the parent is taken. | life.proposal_revision by names, life.proposal_item by its object reference, life.event_evidence by its evidence, life.obligation by beside_event_id, which then works like event_id for the row itself (section 09, The case and the event of an open item, rule 2) |
| part | It holds words of the records that it names and of nothing else, so its marker always equals theirs: of one record, or of both ends of a link | knowledge.case by its event, an event that was made for an open item by that item (for_item_id), life.record_version, report.daily_log, source.evidence of the kind user_statement by the record it was written for, knowledge.case_link |
| follows | It takes the marker of every record that its columns name | life.external_target, life.event_not_same, life.meeting_claim, knowledge.experience, report.brief_section, report.kept_edition, important memory, memory entry, knowledge issue, exception, outbox row, receipt, audit row, search document, vector, and life.proposal except as in the next line |
| follows, keeps its own | The same, unless it has a marker of its own (rule 4) | life.event, life.obligation, life.expense, life.odometer_reading, life.invoice, and life.proposal of the kind entry while it waits to become a new record |
| member | Through knowledge.case_link (rule 1) | life.event that a person wrote |
| own | Only its own source or a person marks it, with the reason in the register | life.contact, life.vehicle, life.membership_plan, life.contract, ops.run, source.filing, the meeting note |

   life.proposal_revision.names is a list of the IDs of all records that its content names. The function that writes the revision fills it from the typed fields, so an entry that waits and names its case is reached as well.
3. A row that is taken gets the marker, whatever its state is: proposed, approved, rejected, withdrawn, closed or done. The function reaches the rows of every member of the workspace, also those that only one account may see. It writes the marker and nothing else, and says nothing about them to the caller. All of it is one transaction.
   Before any other lock, the function takes the marker lock of the workspace alone: an advisory lock that ends with the transaction. The act that calls it takes that lock first of all. Every function that makes a row which names a record takes the same lock shared, also before any other, and only then, in a statement of its own, reads the marker of that record. So a row that is made at the same moment is either taken or marked from the start. After that the function locks the rows in the order of Ending a change, rule 7 (section 09).
4. A row that already carries the same marker is passed through. What happens to a row with the marker of another person depends on the form.
   - follows and part: this person comes in beside the other one in health_also, and the function goes on from the row.
   - keeps its own: the row stays as it is, and the function does not go on from it. It is a record of that person, and somebody with the right to that person only must still see its date.
   - A marker is its own when a person or its source gave it and no record that the row names carried that person when the row was made. In every other case it was taken. The column health_taken, which only the tables of this form have, says so. It is true for a row that was made with the marker of a record that it names, and for a row that the function wrote to. It is false for the row that a person marks directly. A row with health_taken is treated like follows, because its words can be those of the record.
5. Some rows rest on several records: a write-back list, a section of a brief, a period summary, a kept edition, a memory. Such a row takes the marker as a whole, with every revision, item and piece of it, because an earlier revision still holds the words. It is then shown, counted and decided only for a caller with the right to every person it names.
   When the person of a case or a record is corrected, that row gets the new person alone. Every row and every entry of the case that carries an earlier person of it gets the new one in health_also, also one that keeps its own, because nobody has said yet whose words they are. A person who holds both rights clears the wrong one.
6. What is derived for speed takes the marker in the same transaction too. A search document and a vector have a line in the register like every other table. A stored snapshot, statistic or list of IDs in report.projection is not marked. The function writes the change number of its transaction into marked_seq of ops.tenant_clock, and a snapshot that was built from a lower number is never read again: it is built anew, and a page of it returns STALE_CURSOR.
7. Who may do it. The function reads the signed context itself. The caller needs health.read and health.write for the person that is set and for every person that the row carries now. A person in write_only (Write without read) does not count. A row that the caller may not read, also one of another account, is NOT_FOUND like one that does not exist. Without the rights for the new person the answer is DENIED. In both cases nothing is written. So nobody can hide a record from others with a person whose health they have no right to. A client that files a marked document into an unmarked case and has no right to read adds only the link, which carries the marker of the document. The case stays as it is, and the page of the case asks a person with both rights whether it concerns that health. Every setting and clearing writes one ops.audit_event with the actor, the object and the person, and no word of the record. The function that called writes it, as aidar_app and in the same transaction, because aidar_marker inserts nothing. It also writes the next version of the record with the action classified. There is no line in the Daily Log, because what the record says has not changed.
   - A person who sets another person on the page than the one that stands corrects the person (rule 5), and the page says so before. A report, a job and a client only add.
   - The standing item for changes that wait to be written cannot be marked (INVALID with not_allowed). It is one row for the workspace and names nobody.
8. Clearing. ops.clear_health takes one person away from one record, by a signed-in person with the rights of rule 7. In the context of a client it is DENIED. It takes the marker lock of rule 3.
   - It is INVALID with still_named while a record that the row names, or a case that the entry is in, carries that person. The person clears the case first, or takes the entry out of it. The event that was made for an open item is no such record: it is a part of the item and follows it. Who sets or clears the marker of that event sets or clears that of the item.
   - When the first person leaves, the first of health_also moves to health_subject_id. The parts of the record follow (rule 2). When nobody is left on a record whose case or named record carries another person, it takes that one, by the function of this section.
   - Nothing else changes with it. A row that had taken the person from this record keeps them, because nobody has said that its words are free of it. The answer names such rows as far as the caller may read them, at most 50, and their total counts only rows that the caller may read. The person can clear those they choose in one further call. Each of them passes the same test, and a call is done for all of its rows or for none. The words of the rows are read for the answer, for a caller who holds the rights for that person, and are not kept in the receipt.
9. A key must not give away a marked row. The unique business key of a table with a marker ends with the marker, so one renewal can stand once for each marker, and a caller without the right meets no violated key. Two unique indexes carry no marker, because two rows would be worse than a refusal: the one open item of an event, and the one active target for a reference at a provider. Their functions catch the violated key and give an answer that names nothing (section 09, The case and the event of an open item, rule 2, and A calendar or task change, rule 3). The last part of a business key is key_row, null when the row is made. Both functions set it to the ID of the row, so that marking never fails because another row has the same key. The search for an existing row compares the key and the marker, and never key_row.
   - In these parts empty equals empty. A unique index of PostgreSQL takes two nulls as different, so with the bare columns the key would stop nothing. The index holds two expressions instead: ops.marker_key(health_subject_id, health_also), and coalesce(key_row, the UUID of zeros). ops.marker_key is an immutable SQL function that returns every person of the marker once, in one sorted array, and an empty array for a row without one. So two rows about the same two persons have the same key whichever stands first. Every role that writes such a table has EXECUTE on it. Whether an empty business column, such as an unknown issuer, equals another empty one is said by each table and not changed by this.
   - Two writers with one key at the same moment: the second insert fails, reads the row that is now there and goes on as if it had found it, and writes no second one.
   - The same expression ends the key of report.period_summary.

### What each kind of record does when its case is marked later

Source: [Data Design, lines 556 to 583](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L556-L583)

| Record | How it points to the case | What happens |
| --- | --- | --- |
| The case: life.event with versions and reminders, knowledge.case, wiki page of the case with its authored sections | It is the case | Takes the marker |
| Entry in the case that a person wrote (rule 1) | Member, through knowledge.case_link | Takes the marker, with its versions, its statement in source.evidence and its case link. With a marker of its own for another person: rule 4. |
| Document, mail, meeting note or calendar entry in the case that no person wrote or corrected, with its filing and intake rows | Member, through the link only | Keeps the classification of its own source. Its case link takes the marker. |
| Deadline and open item, with reminders and versions, whoever made it, also a trigger | case_id, event_id of an entry, beside_event_id, previous_id | Takes the marker, and with it the event that was made for it. With a marker of its own for another person it keeps that one and stays in the lists of whoever may read it, without the case. |
| Expense and any other record of section 09 that names the case, an entry or a taken record | Its reference column | As a deadline. A contact, a vehicle, a membership and a contract are things of their own: they keep theirs, and nothing is taken through them. |
| Experience of the case | case_id | Takes the marker, with its versions and what its triggers made |
| Proposal of every kind: entry, rule, appointment, calendar change, task change, write-back list | event_id, record_id, names of a revision, the object reference of an item | Takes the marker, with all revisions, items and decisions. An entry that waits to become a new record keeps a marker of its own. A list takes it as a whole, also with items that have nothing to do with the case. They then wait for an operator with health access to that person, and the page of the list says so and names them. |
| Calendar or task target, its changes and checks | event_id, and the proposal | Take the marker, with the last reading, the state before, the action and the readback. An operator receives an open change only with health.read and health.write for the person. The report of a change that an operator had already received is still accepted, as after a move of the writer (section 06), and the answer holds identifiers and states only. |
| Meeting claim | Its outcome reference | Takes the marker, with its decisions. The note keeps its own. |
| Urgent notice | record_id | One about health always has its marker. One of the kind vehicle_safety speaks about the vehicle only and has none. |
| Daily Log | event_id | Every row takes the marker |
| Section of a brief, also of a frozen one | The records in its source manifest | The section takes the marker as a whole. Its text is not changed. The brief itself and its other sections stay. |
| Period summary, kept report or analysis | The records it names | Takes the marker as a whole |
| Fact, alias and link of the knowledge model | The evidence it rests on | Takes the marker when all its support is taken. With other support it stays, and a caller without the right gets it on that other support only, because the evidence row is hidden from them. |
| Important memory, memory entry, knowledge issue | The records it was made from | Takes the marker as a whole |
| Wiki page of another subject | A pointer to an edge or a fact | The page is computed and shows only what the caller may read |
| Section that a person wrote on another page | A link in the text | Nobody can classify the words of a person from a link. The link opens nothing and shows no title without the right. The answer to the person who marks the case names the page. |
| Rule | The record it names | Takes the marker |
| Exception, outbox row, receipt, audit row, inherited history | Their object reference | Take the marker |
| Run | Identifiers in its outputs | Holds no words. An identifier that the caller may not read is left out of the answer. |
| Suppression, pin | A key or a record ID | Hold no words. Neither is shown for a record that the caller may not read. |
| Personal export | None. Aidar stores no file. | Each page is read with the rights and markers of that moment |
| Recovery set, a copy on a device, what an AI client has read, an entry at a provider | Outside the reach of the function | Not changed. The answer to the person says so. After a restore the captured markers are applied (section 14). |
| Tables of health and family | None | Always read with the right to the person or the space |

### What aidar_closer holds

Source: [Data Design, lines 179 to 196](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L179-L196)

What aidar_closer holds, from step PA-02 on. It is the move of rights that aidar_ctx held for the same three functions and for the triggers that run under them, and adds none.

1. SELECT of identifiers, references, states and marker columns of the tables of source, life, knowledge and ops in which a row can rest on a source. No column with words, amounts, dates or values of a record.
2. UPDATE of the columns that an end writes, on the same tables: state, state_since, status, availability, knowledge_enabled, last_seen_at, row_version, the columns that hold the time and the reason of an end, in source.coverage the mode, the slots, the boundary and the last outcome, and in source.scan_checkpoint the place and the outcome of the reading. An update of source.drive_binding or source.folder_binding fires the triggers that end its rule, its run, its checkpoint and its folder class, and they run as this role. The policy for UPDATE accepts the new row only when it is an end: a state that is an end, an availability that is revoked or suppressed, a mode not_connected, a checkpoint without a run, a last_seen_at that is empty. No INSERT and no DELETE. It has EXECUTE on the functions of schema source that these functions and triggers call, and on ops.hasten_sweeps. The audit row and the exception are written by the calling function as aidar_app.
3. Every policy for it has the tenant of the signed context. None reads another tenant, and none is true without a context.
4. The functions accept a context of kind user of the account that owns the source, and of kind job for the routes of a sweep and of a closure. Every other context is DENIED.
5. The migration that moves them takes from aidar_ctx, in the same transaction, every right on these tables that no other function of aidar_ctx uses. What others use stays, each with a policy of its own that is no wider than its function:

   | Function of aidar_ctx | What it keeps |
   | --- | --- |
   | The closing of a run (access.run_gaps) | SELECT on source.connection and source.coverage, in the tenant of the context |
   | The access list for a job (access.job_listed, for ops.claim_jobs and the start of a job) | SELECT of identifiers, owner, kind and state on source.connection, and of identifiers, connection and state on source.drive_binding, in all tenants. It is asked before there is a context and says yes or no: a job does not run when the owner of its source is not on the list. |
   | The order of the sweeps in ops.claim_jobs | SELECT of identifiers, state, purpose and turn on source.connection, source.drive_binding, source.folder_binding and source.scan_checkpoint, in all tenants |
   | source.upload_address, source.end_uploads, source.expire_uploads | SELECT and UPDATE on source.upload, the new row only in the state expired |
   | Jobs that failed (section 14) | INSERT of a line of the kind job_failed in ops.exception, SELECT of its kind, object and state, and UPDATE of state, closed_at and closed_reason of such a line |

   The list is made from the migrations that are joined when the step is built, and a function that is missing in it is added to it and not broken. Two tests stand for it: one reads the catalogue and compares the rights of aidar_ctx with this list and the tables above and below, and one runs every function of aidar_ctx and every end of a source, a folder and a tenant after the migration, with an open upload.
6. A restore never calls the three functions, because it has no context of a person or a job. The kit applies the captured ends of sources first. Then a function of schema rst, with the write policies of aidar_restore, computes folder rule 9 of section 08 once for every item of every drive source, and availability for every mail and note whose connection or binding is ended: what is out of scope becomes revoked and last_seen_at empty. This happens before the application role may log in, so nothing that was excluded after the restore point is shown in between.

### Reach of aidar_marker

Source: [Data Design, lines 230 to 239](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L230-L239)

Reach of aidar_marker. It reaches one tenant, that of the signed context, but every row there: also rows that carry a marker the caller may not read, and rows that belong to one account. That is needed, because a row that the caller cannot see must be marked too. What it can do with them is small:

| Right | On |
| --- | --- |
| SELECT on columns | The keys, the two marker columns, health_taken, and the columns that marker_path names, with the kind column where a condition needs one and owner_account_id where a table has it, of every table with a marker and of the child tables whose reference counts. ops.export_object without its reason column. |
| UPDATE on columns | health_subject_id, health_also and health_taken of the same tables, and marked_seq of ops.tenant_clock |
| Policies | One for SELECT and one for UPDATE per table, each with the tenant of the signed context only |
| EXECUTE | The context functions of section 05 and ops.marker_key. The two helpers are granted to nobody else. aidar_app gets EXECUTE on ops.mark_health and ops.clear_health only. |

The deployment check compares these column rights with marker_path. A right on any other column fails it.

### When a later document names the next date

Source: [Data Design, lines 844 to 852](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L844-L852)

A repeating item makes its next item when it is done (section 09, State of an open item, rule 6). That one has no event, because no document has named it yet. When a document or a mail for the next period arrives, both must become one item.

1. A submission that would make an open item for a new event first looks for a waiting next item. It fits when all of these hold: it has previous_id and no event, it is open or waiting, an earlier item of its chain belongs to an event with the same issuer, kind and instance, the instance is known on both sides, it has exactly the marker of the submission, and its due date is no further from the date of the source than half a step of the repetition and at most 30 days.
2. With exactly one the function sets its event_id to the new event and makes no second item. The due date of the source becomes the due date with the next version, and the reminder follows as at a correction. repeat_anchor and the repetition stay as they are. Priority, waiting, case and what a person wrote stay.
3. When a person set or corrected the due date of that item and the source names another one, the date of the person stays. The item is joined to the event, and the other date is shown beside it with its source until the person chooses, as for any other difference of a correction.
4. With more than one the submission is HELD with several_matches, and a person chooses. With none the item is made as before. Nor are two joined when the instance of one side is not known: the document can be about another policy of the same issuer. Then both items stay, each with its own date and reminder, and the answer names the waiting one as possibly_same. The person ends the one that is not needed. Two lines for one date are better than a date that is gone.
5. The same holds in the other order: done of an item makes no next item when the event of the next period already has an open one by rule 1, so only with an instance that is known on both sides and equal. It sets previous_id of that one instead, gives it the repetition when it has none, and the answer names it as already_there. In every other case done makes the next item.

### What rests on a source that is gone

Source: [Data Design, lines 902 to 922](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L902-L922)

16. What rests on a file that is out of scope. This is one rule for every table. No table, trigger or job has one of its own, and a table that is added later follows it too.
   - Losing the scope ends nothing. It puts a row on hold, and the way back needs no decision. The sources of a row are the evidence rows that it names and those that were added to it later, for a proposal also those of the decision that made it. Three states follow from their availability:

| The sources of the row | The row |
| --- | --- |
| At least one is not withdrawn: available, or unverified where the reading of this kind accepts it | In force |
| None is, and at least one is revoked | On hold |
| All are suppressed, because a person withdrew or forgot them | Ended for good, with the state withdrawn or the reason source_unavailable |

   - On hold is computed from source.evidence by every reading and is stored nowhere. The loss of the source changes neither the state nor the row_version of the row and closes nothing. What ends such a row anyway, such as the withdrawal of its event, ends it on hold as well. The row is in no list, count, total, reminder, brief, search, recall and answer of a tool. A call that names it gets NOT_FOUND, a decision too, so nobody can approve or refuse it meanwhile. Its key stays taken: when the same thing is found in another source, that source is added to the row, and the row is in force through it.
   - Back in force the row is as it was, and every test is made then as for any row: the version of the record that it changes, the state of the event, a day that has passed. A term of its own, such as the seven days of a proposed appointment, runs on meanwhile. When it runs out on hold, the job drops the proposal as always. The log row of a drop never carries a word, a name or a time of the proposal, on hold or not: it says that a proposed appointment was dropped after seven days, with the ID of the proposal. The screen takes the words from the proposal itself, and only while it may be shown. A row that a person decided, or whose term ran out, is not opened again.
   - It holds for every evidence row that is revoked, also for a mail whose account was disconnected and for one note that was withdrawn from use, and not for files alone.

| What can rest on a file | While it is on hold |
| --- | --- |
| A proposal that no person has approved (life.proposal, with its revisions and items) | As above. A proposal that a person approved once is never on hold, also not while its correction waits, because the approval carries it. |
| An amount that waits (life.event_evidence with the role waiting) and its line (ops.exception of kind held_message) | The row and the line together. Neither amount can be chosen. |
| A statement of a note that waits (life.meeting_claim), a suggested link, an issue of section 12 or of Knowledge Health, a vehicle notice, and the line of a read that failed, was held or was partial | As above |
| An open item (life.obligation) with its dates, its reminder and its repetition | Never on hold. It stays on Home and in the counts, because a date does not go away when a file moves. closure_evidence_id and repeat_evidence_id are no sources of the item: when they are revoked, its state and its repetition stay. When every source of the item and of its event is revoked and no person entered, approved or corrected it, its words are withheld. It then shows its type and its date, with the reason source_unavailable, and a person can still do, cancel or correct it. Withheld are the title, the amount, the other party and every text that was read from the source. This is so in every reading: the page and the list of the item, Home, the agenda, the outcomes of the Daily Log, the brief, search and the tools. One function gives the words of an item to all of them. A change of the priority, of waiting or of the marker is no correction in this sense. |
| An item of an Inbox (source.intake) and its question, such as owner_needed | It is offered to nobody. A submission for it is HELD with source_unavailable. It goes on from the state that it had. |
| Facts, events, filings, versions, other rows of life.event_evidence | Not shown without another source, as before |

### State of an open item

Source: [Data Design, lines 1143 to 1161](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1143-L1161)

State of an open item. BRD ACT-01, ACT-02, VOC-12. An item can be entered, corrected and withdrawn, and it also has a life of its own. The route is that of a deadline, and for these actions it serves every open item, also the item of an event.

| Action | What it writes |
| --- | --- |
| correct with priority or waiting | Priority is high, medium, low or none. Waiting names the person or thing that is waited for, since when, and the next review, by default seven days ahead. The state is then waiting. Taking waiting away makes it open again. Neither moves the due date. |
| done | done_on, not in the future, and the statement of the person as closure_evidence_id. The open reminder of the item ends. An item that repeats is rolled forward once (rule 6). |
| cancel | The reason. It ends the item and its reminder without calling it done. For an item that repeats the person also says whether only this date or the whole series ends. |
| reopen | A done or cancelled item is open again with its old due date, and the reminder is made again when its date is still ahead. What becomes of the next item is in rule 7. |

1. The function takes the same lock, expected version, version row and statement as a correction. An item that has no version 1 there gets one first, from its present values. done, cancel and waiting are for an item that is open or waiting, reopen is for one that is done or cancelled, and anything else is INVALID.
2. done is INVALID with other_evidence_needed for an item that a rule closes only on evidence of its own: the maintenance of a vehicle, an invoice that the person issued and for which no settlement evidence is there, the standing write-back obligation, and an item that waits for a decision on a proposal, a claim or a notice. It names what is missing. A bill that the person has to pay is done by the word of the person, like every other date: the item ends, and no payment, expense or total comes from it. cancel is INVALID for the last two.
3. When a provider holds a task for the item, done and cancel change nothing there. The answer names that task, and the person can propose the change (A calendar or task change).
4. An item about someone's health needs both rights for that person.
5. An item that waits is not done. The Home sets of this section read open obligations as those in state open or waiting, so a waiting item that is late is also overdue. A done or cancelled item is in none of them.
6. An item that repeats (DATE-01), of whatever type. A repetition is verified when a document says it or the person does, on the sheet, in a correction or at an approval, and repeat_evidence_id names which. The person can say it for every item, also for one that a document made. The correction then writes a version of the item and changes nothing in the event. An assistant or a job never supposes one. done, and cancel of one date only, write the next item in the same transaction: the same text, type, person, case, priority, lead days and marker with health_taken, and previous_id. It has no event_id, because the event belongs to the item that is done. Its amount is not_recorded, because nobody has said the next one. An item has one next item at most.
   - The next due date is one step after the due date of the item, or after done_on when repeat_from is done. It is one step also when that date has passed already, so the date that was missed stands as overdue and none is left out. A month without that day takes its last day, and the day of repeat_anchor holds again for the next ones. A correction of the due date or of the repetition sets repeat_anchor to the due date that the item has after it. Any other correction leaves it.
   - An item without a verified repetition, also one of the type compliance, gets no next item. The answer says so, and the screen asks for the next date. For an inherited item the repetition comes from the transfer.
   - cancel without the choice is INVALID with scope_needed. cancel of the whole series writes no next item.
7. reopen withdraws the next item that this done or cancel had made, with its reminder, as long as nobody changed it and it is open. Otherwise that item stays, the answer names it, and a later done of the reopened item makes no second one. A next item that was withdrawn here is no longer the one next item: a later done or cancel of the reopened item writes a new one.

### The case and the event of an open item

Source: [Data Design, lines 1163 to 1172](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-Data-Design-v1.0-RC1.md?plain=1#L1163-L1172)

The case and the event of an open item. A case can have many deadlines and open items, and each of them has a life of its own. So the case and the event of an item are two columns.

1. case_id says to which case the item belongs. It decides where the item is listed and which marker it takes. Nothing that is done to an item, by a person, an approval or a report from a provider, changes the case.
2. event_id is the event of this item and of no other thing to do: the entry that a document, a mail or an appointment gave, or one that was made for the item. It never names an event of kind case. The functions that write it refuse that, and a trigger on the table does so behind them. An event has at most one item that is open or waiting, by a unique index on tenant and event_id over these states. Reopening an earlier item of an event that has another open one returns STALE_VERSION with that one, when the caller may read it.
   An open item with a marker of its own can stand on an event that a caller without that right sees. Then no answer may show it, and no violated key may stop the write. The function inserts with ON CONFLICT DO NOTHING, and catches the violated key of a reopen in a subtransaction. When the row was not written and the caller can read no open item of that event, it writes the item without event_id, and rule 3 gives it an event of its own when it needs one. It writes the event into beside_event_id, and the item takes the marker that this event has now, like every item that names one. ops.mark_health follows this column, so the words of the item are hidden when the event is marked later. No route, list or tool returns the column. aidar_app has INSERT and no SELECT on it. The answer is that of any item without an event. So the two never share a target at a provider either.
   The tables that exist also have the state pending_approval, and the index keeps it: such an item counts as open.
3. An item without an event gets one when a calendar or task change about it is approved. The function locks the row of the item first, so that two approvals at the same moment make one event. It carries for_item_id and holds the text and the times of the item. It counts as an event that Aidar held before, with the values of the item as its base_value, and never as one that a create made: the answer provider with no entry at the provider gives the item the value before the change and withdraws neither of the two. Two deadlines of one case therefore have two events and two targets at a provider, and a change or a cancel of one of them reaches neither the other nor the case.
4. The event that was made for an item is no entry of its own. It is in no log, case, search or list beside the item, and in the counts of Home the two are one object. It has the marker of the item. correct and withdraw of the item write its next version in the same transaction, and who forgets the item forgets it too. done, cancel and reopen change the item only, as for the item of any other event.
5. Every open item has a search document of its own, whoever made it: a person, a document, a trigger or an accepted claim of a meeting. The function that writes the item writes it too, with the words of the item and the person as its descriptor, and it opens the item. The title of the case is in it only when the case has exactly the marker of the item (section 05, derived rows). An item with an event of its own (for_item_id) has one document and not two. A claim keeps its own document, and a search that finds both returns the item with the claim as its source.
6. A case is not the record of a calendar or task change. A proposal of one that names a case is INVALID with item_needed. The person chooses an item or an entry of the case, or asks for a new appointment and puts it into the case.

### The routes

Source: [API and MCP Contracts](https://github.com/TambitionGroup/aidar/blob/b43e0a1f43caee2275ffb89c43cedf19e08ad160/docs/rc9/Aidar-API-and-MCP-Contracts-v1.0-RC1.md), sections 04 and 05C

| Route | New or changed | Purpose | Surface |
| --- | --- | --- | --- |
| GET /session | NEW | Actor, workspace, permitted subjects and spaces, locale, zone, capability flags, and sign_in_with, the providers of the identities of the account (google, microsoft). No mail address. For the owner also closure, the state of a requested closure of the workspace (section 05D). | all |
| POST /records/{kind}/{id}/health-marker | NEW | Say that a record, an entry or a case concerns a person's health, or take that back. In every state of the record. Needs health.read and health.write for every person concerned. Not available to a client. Expected version, Idempotency-Key. Section 05C. | SUR-DETAIL |
| POST /records/{kind}/{id}/versions | NEW | Correct or withdraw a deadline, an expense, an odometer reading or a fact that a person stated, or withdraw an event that a person entered. Change the state, priority or waiting state of an open item. Close or reopen a case. Expected version, reason, Idempotency-Key. Section 05C. | SUR-DETAIL, SUR-SVC-02 to SUR-SVC-12 |
| GET /tasks, GET /agenda | NEW | Open obligations with waiting state. With state closed the done and cancelled ones, newest first, by page. Agenda for a date range with source and proposal markers. | SUR-TASKS, SUR-AGENDA |

GET /tasks:

| Group | Fields | Reads | Matrix rows |
| --- | --- | --- | --- |
| date_rows | Type (VOC-17), item, person, due or expiry date with precision, rule, lead days, in_lead_window, due_within_30_days, amount with its currency as the source states it, status (VOC-16), source record, notes. An item is unique within its type. | life.reminder, life.obligation | BF-PAA-090, BF-PAA-099, BF-PAA-100, BF-PAA-101, BF-PAA-102 |
| open_items | Status and priority (VOC-12), waiting_on, last_check, closure evidence, and the store the item belongs to: log entry, record, open item, date, points, case or experience | life.obligation, report.daily_log, knowledge.case, knowledge.experience | BF-PAA-128 |
| maintenance_items | Component, status with its qualifier (VOC-23), threshold reached, stale odometer flag, passed date | life.maintenance, life.obligation | BF-PAA-139 |

Details of three routes:

| Route | Rule |
| --- | --- |
| POST /records/{kind}/{id}/versions | kind deadline, expense, odometer, event or a kind of a stated fact; expected version; action correct, withdraw or confirm, and for the kind deadline also done, cancel and reopen; for correct the changed fields of the kind, for a deadline also priority (high, medium, low or none), waiting (on whom or what, since, next review, or none), repeats or none, and for one that has no event, or only the one that was made for it, the case or none; for correct also similar_seen when a compared field changes; for done the date and a note; for cancel of an item that repeats scope this or all; reason, required for withdraw and cancel. event accepts withdraw, and confirm for an entry that was reported through an AI client. Returns the new version and, for a deadline or an event, the approved changes that were ended with it. For done, cancel and reopen also next_item (ID and due date) or the reason there is none (does_not_repeat or already_there), and for reopen next_item_kept when the next item stays. STALE_VERSION also with similar records that similar_seen does not name. Another state of the record gives INVALID with the reason belongs_to_event, document_linked, withdrawn, unit_differs, use_health, scope_needed or other_evidence_needed. done, cancel, reopen, priority and waiting serve the item of an event as well. The answer names a provider task that still stands for the item. |
| POST /records/{kind}/{id}/health-marker | kind of POST /records, or event, case or case_experience; expected version; action set or clear; subject; for clear also rows, at most 50, each with kind, ID and version, taken from an earlier answer. Works on a withdrawn, done or closed record too. For set the answer gives the new version and the number of rows that the caller may read and that took the marker. For clear it gives the marker that is left and the rows, at most 50 and with their total, that took this person from the record and still carry them. NOT_FOUND for a record that the caller may not read, DENIED without both rights for the subject, INVALID with still_named or not_marked, at the subject or at the row that is meant. still_named says only that another record carries the person. The page leads to it through the case and the records that the record itself shows. The answer to clear also gives the words of the rows, read anew each time. After a clearing unwritten names the approved changes of this record, at most 50, whose text no provider has yet, because that text was made before. INVALID with not_allowed for the standing item of the pending write-backs. Nothing is written in any of these. Data Design 05, When a marker is set later |
| GET /tasks, item | Adds priority, waiting (on whom or what, since, next review), version, and the actions allowed now. A closed one also done_on or the reason, and by whom. GET /tasks/{id} also opens a withdrawn item, with the state withdrawn and no action, because a line of the Daily Log can lead to it. It is in no list, count, search or brief. An item whose words are withheld has the reason source_unavailable in their place (Data Design 08, folder rule 16). | SCR-TASKS |

## Look hardest at

1. ops.mark_health, ops.clear_health, ops.take_marker and the register marker_path (0057): can a row that holds words of a marked record stay visible to somebody without the right to every person, and can a marker reach a record that is another person's own.
2. The two locks, the one of the workspace for markers and the ones of the rows, in api.change_item and api.set_health_marker (0061) and in the functions of an item (0060): two calls at the same moment.
3. Words of a source that is gone (folder rule 16): life.item_words, life.event_held and every reading that uses them.
4. Repetition, reopening and the later document that joins (0060): no date lost, none made twice, and the same after a repeated call.
5. What an answer or an error says to a caller who may not read a record that is concerned: api.get_task, api.change_item, api.set_health_marker.

## Belongs to a later step

| Point | Step |
| --- | --- |
| Entering a record, facts that a person states, closing a case, POST /records/choices, and an amount that keeps its place while its source is out of scope | PA-02-B |
| Proposals and their decisions, lists, the switches for what is told to an AI client, confirming an item | PA-02-C |
| Calendar and task changes, the agenda, urgent notices, two entries that are the same appointment | PA-02-D |
| Inbox, and files that are about health | PA-01 |
| Search documents of items | KD-05 |
| Pages on the phone for these routes | Pull request 24 |
| Points already logged in Core-Notes.md, tables "Logged, not built" | As named there |
