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
| 19 | An older revision of the file behind the current quote is linked as support and replaces nothing | Messages arrive in any order. Mail revisions have no known order, so the later submission counts there |
| 20 | A held submission reads back at /api/v1/home | It has no effect that a detail could show |
| 21 | A refused write of a client leaves one exception for each caller, operation and request key. A refused write of a person leaves an audit row only, except a held one | The person sees the refusal at once |
| 22 | ops.exception has a column business_key, a digest. A later write of the same record closes the line | Data Design 09, Refused writes |
| 23 | The expected version of a closure is in the body, and If-Match is not read | Contract v0, CloseExceptionInput |
| 24 | PATCH /events/{id} still answers CAPABILITY_BLOCKED | It is in contract v0 and in no W step |
