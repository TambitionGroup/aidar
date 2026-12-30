# Aidar UX Owner Day Walkthrough V1.0 RC1

| Field | Value |
| --- | --- |
| Document ID | AIDAR-UX-DAY-1.0-RC1 |
| Date | 2026-12-30 |
| Status | Draft for independent review. A design walkthrough on mockups. It is not a test run. Every acceptance case stays NOT_RUN. |
| Purpose | Shows how the person gets through one day and the next morning on an iPhone, screen by screen, and which journeys and acceptance cases each step serves |
| Fixtures | FX-MORNING-SEED, FX-DAY-0212, FX-NORTHWIND, FX-MEETING, FX-WIKI, FX-RENEWAL, FX-EXAM, FX-AHL, FX-WIDGET at `780d474`, the same at `4e870ab` |
| Journeys and cases from | Shared IDs RC9 section 05 and the Acceptance Register RC9 at `4e870ab` |
| Read with | UX Specification V1.0 RC1, Screen Catalogue V1.0 RC1 |

The person in the walkthrough is the invented user Avery Chen in Toronto. All names, amounts and results are invented.

## 01 / How to read the scenes

Each scene has the same parts.

| Part | Meaning |
| --- | --- |
| Question | The question of the scene, from fixture FX-DAY-0212 |
| Path | The screens in order, by screen ID |
| Taps | The taps the design needs from Today to the answer. A design target. It has not been measured on a device. |
| Answer on screen | What the person reads, and where |
| Fixture answer key | What the fixture expects. The mockup shows this, except where a line says "UX-derived". |
| Must not happen | The failures the scene is built to catch |
| Mockup | How to open the scene in `mockups/index.html` |

For each scene a tester records the ten items the fixture lists: owner question, expected answer, observed answer, path, taps, elapsed time, unnecessary app switches, confusion, evidence and practical consequence. This document fills the first, second, fourth and fifth. The others need a real run.

## 02 / The day at a glance

| Scene | Local time | Question | Screens | Taps | Journeys |
| --- | --- | --- | --- | --- | --- |
| DAY-01 | Fri 07:10 | What needs attention first? | SCR-WIDGET, SCR-HOME, SCR-AGENDA, SCR-SOURCES, SCR-HEALTH | 0 | PWA-01, PWA-02, PWA-09 |
| DAY-02 | Fri 09:20 | What changed while I was away? | SCR-HOME, SCR-AGENDA | 0 to read, 2 to approve | PWA-02, PWA-03 |
| DAY-03 | Fri 09:50 and 16:20 | What did we agree, and what changed? | SCR-HOME, SCR-MEETING-BRIEF, SCR-MEETING-REVIEW, SCR-WIKI, SCR-HISTORY | 1 to prepare, 5 to review | PWA-01, PWA-03, PWA-05 |
| DAY-04 | Fri 12:30 | Do I need to act on this renewal? | SCR-HOME, SCR-SEARCH, SCR-DETAIL/renewal, SCR-EVIDENCE | 1 and the typed words | PWA-04, PWA-05 |
| DAY-T1 | Fri 13:10 | What happened to my trip? Walked for AT-64 only. | SCR-HOME, SCR-DETAIL/trip | 1 | PWA-04 |
| DAY-05 | Fri 15:00 | What changed in my latest examination? | SCR-HEALTH, SCR-EXAM, SCR-RESULT-HISTORY, SCR-VISIT-BRIEF | 2 | PWA-06, PWA-07 |
| DAY-06 | Fri 21:00 | What remains unfinished? | SCR-HOME, SCR-LOG | 1 | PWA-02, PWA-08 |
| DAY-07 | Sat 07:30 | What carried forward? | SCR-HOME, SCR-MEETING-REVIEW, SCR-WIKI, SCR-BRIEF | 0 | PWA-01, PWA-08 |

The whole day is walked by acceptance cases AT-64 and AT-91. AT-91 has the seven scenes DAY-01 to DAY-07. AT-64 adds the trip step DAY-T1. The other cases named below can be exercised on the same screens. A scene does not prove them.

## 03 / DAY-01, Friday 07:10. What needs attention first?

| Part | Content |
| --- | --- |
| Path | Home Screen icon to SCR-HOME. Separately: SCR-WIDGET to SCR-HOME. |
| Taps | 0. The answer is on the first viewport. |
| Mockup | `?scenario=seeded#/home`, screenshot 01 |

| The person reads, top to bottom | Value |
| --- | --- |
| Who, when, how fresh | Avery Chen, Personal. Friday, 12 February 2027, 07:10 EST. Verified 07:05. |
| Coverage | 8 of 9 sources. One line names Google Drive • Household as disconnected and says its documents are unknown, not zero. |
| Needs attention | 2, marked partial |
| Counters | Overdue 0, Due today 1, Waiting 1, Approvals 1, Reminders 1, Agenda 3, Write-back 0, Failures 0 |
| First decision | "Two work events overlap from 10:30 to 10:45". Decide before 10:00. Review the overlap, or Defer. |
| Next appointment | 10:00 Northwind weekly review, overlaps the client call from 10:30. Prepare. |
| Below the fold | The revised insurance quote as a reminder, labelled "Reported by mail 06:40, not yet verified on the drive"; reconnect the drive; what changed; the 06:00 brief; agenda; Health with counts only |

| Fixture answer key | Shown |
| --- | --- |
| Counts 2 / 0 / 1 / 1 / 1 / 1 / 3 / 0 / 0 (FX-MORNING-SEED) | Yes |
| Attention set is the overlap and the waiting item, counted once each | Yes. The overlap is in Due today and in Approvals and counts once. |
| The disconnected drive is named. Nothing is zero because of it. | Yes |
| One new health result, with no value on Today | Yes. "1 new result" only. |
| Health shows the last verified upload at 06:31 and one overdue slot from 21:00 yesterday (FX-AHL) | Yes, inside Health only |
| The widget shows counts and a time, never a title | Yes |

| Must not happen |
| --- |
| A count of zero for the disconnected drive |
| The overlap counted twice in the large figure |
| A health value, a clinic or a test name on Today or on the widget |
| A screen that asks a question before showing the day |

Journeys and cases: PWA-01 (AT-03, AT-31, AT-57, AT-63, AT-87), PWA-02 (AT-03, AT-32), PWA-09 (AT-31, AT-33, AT-34).

## 04 / DAY-02, Friday 09:20. What changed while I was away?

| Part | Content |
| --- | --- |
| Path | SCR-HOME. Optional: SCR-AGENDA. |
| Taps | 0 to read. 2 to approve: Approve, then Confirm on the sheet that states the exact change. |
| Mockup | `?scenario=day02#/home`, screenshot 02 |

| The person reads | Value |
| --- | --- |
| First decision | "Move the preparation task from 10:15 to 11:15". A proposal. Nothing is written to the task list. Approve, or Decline. |
| Next appointment | 10:00 Northwind weekly review. No overlap now. The client call moved to 11:30. |
| What changed while you were away | 09:05 the organizer moved the client call from 10:30 to 11:30, seen in the Outlook calendar snapshot of 09:05. 09:05 the overlap no longer exists and its history is kept. 09:06 the proposal. |
| Counters | Union 2, marked partial. Overdue 0, Due today 0, Waiting 1, Approvals 1, Reminders 1, Agenda 3, Write-back 1, Failures 0. Fixture facts. |
| Insurance quote | Still "reported by mail, not yet verified on the drive" |
| Morning Brief | Unchanged since 06:00. The moved call appears only in the live view. |

| Fixture answer key | Shown |
| --- | --- |
| The moved call is listed with its calendar source and the time of observation | Yes |
| The overlap leaves Due today and Approvals. Its history is kept. | Yes |
| The proposal is pending approval. One preparation task exists before and after. | Yes |
| Agenda today still shows 3 events, the client call at 11:30 | Yes |
| Counts 2 / 0 / 0 / 1 / 1 / 1 / 3 / 1 / 0, partial | Yes |

| Must not happen |
| --- |
| The list jumps under the finger when the change arrives. The design shows a quiet line first. |
| The 06:00 brief is rewritten |
| A second preparation task |
| "Approved" shown as "done" before a read-back exists |

Journeys and cases: PWA-02 (AT-03, AT-10, AT-11, AT-24), PWA-03 (AT-06, AT-13).

## 05 / DAY-03, Friday 09:50 and 16:20. What did we agree, and what changed?

### 05.1 Before the meeting, 09:50

| Part | Content |
| --- | --- |
| Path | SCR-HOME, Prepare on the next-appointment row, SCR-MEETING-BRIEF, Back to SCR-HOME |
| Taps | 1 |
| Mockup | `#/meeting`, screenshot 17 |

| The person reads | Value |
| --- | --- |
| Lead | One decision stands and one obligation is open. The review day is still recorded as Friday, the scope summary is not sent, and the organizer has not sent an agenda. Note history is partial. |
| Since the last meeting, Fri 5 Feb | Decision: weekly review day is Friday, confirmed by the person's own statement of 1 Feb. Obligation: send the revised scope summary, open, no due date. Waiting: the organizer's agenda, since 10 Feb. Question: who sends the vendor summary, unresolved. Document: one changed document. |
| People | Dana Lopez, organizer. Jordan Patel, colleague on this project, told apart in words from the contractor with the same name in the person's own contacts. |
| Coverage | Calendar snapshot of 09:05 verified. Notes read on demand from the folder Northwind, inside the window only: "Notes from 13 January 2027. Earlier notes cannot be read." An earlier decision may be missing: unknown, not none. |
| Suggestions | Listed apart from the facts, each with its reason |

| Fixture answer key | Shown |
| --- | --- |
| Last meeting 2027-02-05; confirmed decision Friday; open obligation; one unresolved question; one changed document; partial note history | Yes. The identity of the changed document is UX-derived. |
| The brief makes no model call and writes nothing | Yes. The screen says it is built from recorded facts. |
| A note in another folder is never read, counted or hinted | Yes. Nothing about it appears. |

### 05.2 After the meeting, 16:20

| Part | Content |
| --- | --- |
| Path | SCR-HOME, the meeting follow-up row, SCR-MEETING-REVIEW, then Open project page, SCR-WIKI, Open history, SCR-HISTORY |
| Taps | 5 to finish the review: open the review, Accept, answer "correction", Reject on the second claim, leave the third. Then 2 more to reach the history. |
| Mockup | `#/review`, `#/wiki`, `#/history`, screenshots 18, 20, 21 |

| Claim | The person does | Result |
| --- | --- | --- |
| "Weekly review moves to Monday, effective Mon 8 Feb" | Accepts, and says it corrects what Aidar knew | One decision. Monday from 8 Feb. Friday stays true for 1 to 7 Feb. |
| "Book a room for Mondays" | Rejects. Nothing in the note supports it. | Stays rejected if the note is read again |
| "Send the revised schedule", no owner, no due date | Leaves it pending | Shown once on Today. Not a task. |

| What this review did | Count |
| --- | --- |
| Decisions recorded | 1 |
| Knowledge versions | 3: 1 superseded, 2 current |
| Proposals created, "Move the weekly review series to Mondays from 15 Feb" | 1, waiting for its own approval |
| Tasks created | 0 |
| Calendar occurrences moved | 0 |
| Earlier briefs changed | 0 |

| Question on SCR-HISTORY | Answer |
| --- | --- |
| Effective 9 Feb, as known on 11 Feb | Friday |
| Effective 9 Feb, as known on 13 Feb | Monday |
| Effective 5 Feb, as known on 13 Feb | Friday |
| Effective 31 Jan | Not recorded |

| Must not happen |
| --- |
| A task or a calendar change without its own approval |
| An owner or a due date invented for the pending action |
| The earlier answer "Friday" rewritten for the days when it was what Aidar knew |
| The rejected claim returning after a refresh |

Journeys and cases: PWA-01 (AT-87), PWA-03 (AT-70 to AT-72, AT-87 to AT-89), PWA-05 (AT-36, AT-76, AT-77, AT-83, AT-86).

## 06 / DAY-04, Friday 12:30. Do I need to act on this renewal?

| Part | Content |
| --- | --- |
| Path | SCR-HOME, search field, SCR-SEARCH, the strongest match, SCR-DETAIL/renewal. Optional: SCR-EVIDENCE, the insurer's site. |
| Taps | 1 after typing. The answer is on the match card. 3 more to defer the reminder: Defer, choose 13 Mar, Confirm. |
| Mockup | `#/search`, `#/renewal`, screenshots 31, 15 |

| The person types | "房屋保险续保", or "home insurance renewal". No file name. |
| --- | --- |

| The person reads | Value |
| --- | --- |
| Strongest verified match | Home insurance renewal 2027, Harbourline Insurance, policy ending 417. Matched by its Chinese alias. |
| Answer | No action today. Decision due Mon 12 Apr 2027. |
| Changed | Premium 1,495.00 to 1,460.00 CAD between quote revision 1 and revision 2 |
| Gap | No payment evidence |
| Related | Quote revision 2 (latest), quote revision 1 (previous) and the renewal notice, each with its reason and its source. Three of up to five. |
| What was searched | Each source with its method and state. One source is excluded by settings and is named only at that level. |
| On the case | Quote revisions compared in a table. "How each revision was confirmed": revision 2 first reported by mail 06:40, verified on the drive 12:10. Reminder block: due date 12 Apr, reminder now, defer to Sat 13 Mar. |

| Fixture answer key | Shown |
| --- | --- |
| The case opens with quote revision 2 as the latest and revision 1 as the previous version | Yes |
| No action today. Decision due 2027-04-12. 1,495.00 to 1,460.00 CAD. | Yes |
| Revision 2 is one revision with two confirmations, not two events | Yes |
| Deferral to 2027-03-13 changes the next reminder only. The due date stays. | Yes |
| The insurer's site opens only on request. Return restores the same case. | Specified. The link is drawn. |
| The same-named file of another household never appears | Yes |

| Must not happen |
| --- |
| A premium shown as a payment |
| The search words in the address bar or passed to the insurer's site |
| A hint that a hidden record matched |
| The due date moving when the reminder is deferred |

Journeys and cases: PWA-04 (AT-04, AT-14), PWA-05 (AT-04, AT-15, AT-26, AT-35, AT-37, AT-57).

Note. The drive is reconnected at 12:10, before this search. The mockup screen `#/renewal` is drawn after the reconnection, the same case on Today before it.

## 06A / DAY-T1, Friday 13:10. What happened to my trip?

For acceptance case AT-64 only.

| Part | Content |
| --- | --- |
| Path | SCR-HOME, the changed flight under What changed, SCR-DETAIL/trip |
| Taps | 1 |
| Mockup | `#/trip`, screenshot 39 |

| The person reads | Value |
| --- | --- |
| Lead | The outbound flight on Fri 19 Mar now leaves at 10:40. No action needed. 35 days to departure. |
| Itinerary | Outbound 09:15 before, 10:40 now. Hotel and return flight unchanged. |
| Travel document | Expires Thu 20 Jan 2028, 118 days after the six-month mark of Fri 24 Sep 2027. A planning check, not an entry ruling. |
| History | 09:15 stays, with the airline's message as the source of the change |
| What it touched | No count on Today, no calendar event, no proposal, one log entry |

| Fixture answer key | Shown |
| --- | --- |
| One trip, outbound 10:40, 09:15 in the history with the message as source | Yes |
| Hotel and return unchanged | Yes |
| The document is valid more than six months after the return | Yes |
| A calendar proposal is offered and not taken. No calendar event moves. | Yes |
| No count changes. Listed once under changes and once in the Daily Log. | In the Daily Log: yes. Under What changed at 13:10: specified; Today is not drawn at this time. |

| Must not happen |
| --- |
| A second trip |
| A calendar event moved without approval |
| A statement that the person may enter the country |

Journeys and cases: PWA-04 (AT-64).

## 07 / DAY-05, Friday 15:00. What changed in my latest examination?

| Part | Content |
| --- | --- |
| Path | Health tab, SCR-HEALTH, the examination of 10 Feb, SCR-EXAM. Then the LDL row, SCR-RESULT-HISTORY. Then Visit Brief, SCR-VISIT-BRIEF. |
| Taps | 2 to the examination. 1 more to the history of one result. 1 more to the Visit Brief. |
| Mockup | `#/health`, `#/exam`, `#/trend`, `#/visit`, screenshots 22 to 25 |

| The person reads | Value |
| --- | --- |
| Notice on the examination | Corrected result. LDL cholesterol was 3.10 in the final report of 11 Feb and is 3.60 in the corrected report of 12 Feb 13:30. |
| Three dates, kept apart | Collected Wed 10 Feb 08:10. Reported in three revisions: preliminary, final, corrected. |
| Results by panel | Every row, including normal ones. Total cholesterol 5.20, LDL 3.60 flagged high by the laboratory, HDL 1.30, triglycerides 1.60. ALT 28, AST 24. GGT missing: not performed, insufficient sample. hs-CRP "<0.3", below the reporting limit. Fasting glucose 5.4. |
| Compared with 12 Aug 2026 | LDL 3.90 then, 3.60 now. Shown as a table and as a line with the reference band. |
| Same day, another laboratory | Glucose 97 mg/dL at Lakeside Clinic Laboratory. Its own record and its own series. 5.38 mmol/L is shown as a converted reading aid only. |
| Visit Brief | A table of all twelve sections with their state. Seven say "Not recorded", among them allergies, reactions, symptoms and diagnoses, and the brief opens with "Not recorded does not mean none". One section, Measurements, is marked as left out. Then visits and reasons, the medicine (prescribed, use not recorded), all 12 result rows with laboratory, status, unit, range, flag and value before, the order, the person's own questions, and the evidence appendix. |

| Fixture answer key | Shown |
| --- | --- |
| Every row of the examination, with missing and limit values kept as such (FX-EXAM) | Yes |
| The corrected value, with the earlier revisions kept | Yes |
| Two units are never joined in one series | Yes |
| A prescription is not shown as dispensed or taken | Yes |
| The Visit Brief lists every row with source, date, unit, range, original flag and report status | Yes |
| The Visit Brief has recorded facts and sources only. No advice, interpretation or model call. | Yes |
| A separate, explicit AI handoff with a reviewed minimal scope | Yes, in section 20.12 (SCR-AMI), mock `#/ami`, screenshot 53. Nothing is sent before the person approves it. |

| Must not happen |
| --- |
| A missing test drawn as zero |
| "<0.3" used in arithmetic or drawn as 0.3 |
| An empty allergy or medicine section missing from the brief, or shown as "none" |
| Any wording that reads as a diagnosis or advice |
| A health value appearing on Today, the widget, the Wiki or in general search |

Journeys and cases: PWA-06 (AT-17, AT-78), PWA-07 (AT-49, AT-50, AT-66, AT-69).

## 08 / DAY-06, Friday 21:00. What remains unfinished?

| Part | Content |
| --- | --- |
| Path | SCR-HOME, Daily Log section, SCR-LOG |
| Taps | 1 |
| Mockup | `#/log`, screenshot 30 |

| Outcome | Item | Tomorrow |
| --- | --- | --- |
| Completed | The calendar overlap, resolved by the organizer's change | Does not return |
| Waiting | The organizer's agenda, since 10 Feb | Next review Wed 17 Feb |
| Failed | The preparation task move. Approved 09:25, attempt 09:26 failed, no read-back. | Stays visible until reconciled. Not retried by itself. |
| Deferred | The renewal reminder, to Sat 13 Mar | Not shown before 13 Mar. Due date stays 12 Apr. |
| Pending | The meeting follow-up without an owner or date | Carried forward once |
| Pending | Send the revised scope summary, no due date | Shown once as an open obligation |
| Approval | Move the weekly review series to Mondays | Waits for its own approval |

| Fixture answer key | Shown |
| --- | --- |
| The outcomes above, with the failed change shown as failed and never as completed | Yes, including the series proposal of 16:20 |
| Counts 3 / 0 / 0 / 1 / 1 / 0 / 3 / 1 / 1 | Yes, in "Counts through the day", beside 07:10 and 09:20 |
| One log entry per material change, each with actor, evidence, event time and recording time | Yes |
| The 06:00 edition of 12 Feb is unchanged | Yes |

| Must not happen |
| --- |
| The failed change shown as done, or silently retried |
| An evening summary that rewrites the morning brief |
| Two entries for one change |

Journeys and cases: PWA-02 (AT-10, AT-11), PWA-03 (AT-06), PWA-08 (AT-58).

## 09 / DAY-07, Saturday 07:30. What carried forward?

| Part | Content |
| --- | --- |
| Path | SCR-HOME. Optional: SCR-MEETING-REVIEW, SCR-WIKI, SCR-BRIEF. |
| Taps | 0 |
| Mockup | `?scenario=next#/home`, screenshot 03 |

| The person reads | Value |
| --- | --- |
| Who, when, how fresh | Saturday, 13 February 2027, 07:30 EST. Verified 07:25. 9 of 9 sources. |
| Needs attention | 3, a fixture fact: the failed change, the series proposal, the waiting item |
| First decision | "The preparation task was not moved". Write failed, not retried. Check the task list, or Cancel change. |
| Next actions | Move the weekly review series to Mondays from 15 Feb, needs approval. Meeting follow-up without an owner or date, carried forward once. |
| Carried forward from Friday | Five rows: failed, approval, pending, open, waiting. Below them: what was not carried and why. |
| Wiki page of the project | Monday is current, with the correction and its source |
| Morning Brief | The edition of 13 Feb. The edition of 12 Feb still exists unchanged. |

| Fixture answer key | Shown |
| --- | --- |
| The meeting follow-up appears exactly once as carried forward | Yes |
| The scope summary appears once as an open obligation | Yes |
| The failed change stays failed and visible. It is not retried. | Yes |
| The overlap does not return. The renewal reminder does not appear before 13 Mar. | Yes |
| The project page shows Monday as current with the correction and its source | Yes |
| One original brief for 12 Feb and one for 13 Feb. No duplicate task. | Yes |

| Must not happen |
| --- |
| The same item in two places with two counts |
| The resolved overlap or the deferred reminder returning |
| A second brief for Friday |

Journeys and cases: PWA-01 (AT-03, AT-63), PWA-02 (AT-24), PWA-08 (AT-58, AT-85).

## 10 / Journeys, cases and screens

The cases per journey are those of the Acceptance Register RC9, column Journeys_and_Scenes. The screens are where a tester does the work.

| Journey | Acceptance cases | Screens | Scenes that touch it |
| --- | --- | --- | --- |
| PWA-01 First opening of the day | AT-03, AT-31, AT-57, AT-63, AT-87 | SCR-HOME, SCR-ATTENTION, SCR-SEARCH, SCR-MEETING-BRIEF | DAY-01, DAY-03, DAY-07 |
| PWA-02 Counts, changes and trust | AT-03, AT-10 to AT-12, AT-24, AT-32 | SCR-HOME, SCR-ATTENTION, SCR-SOURCES, SCR-BRIEF, SCR-MONITORS, SCR-LOG, SCR-ACTIVITY, SCR-STATES | DAY-01, DAY-02, DAY-06, DAY-07 |
| PWA-03 Work and daily life | AT-06 to AT-08, AT-13, AT-70 to AT-72, AT-87 to AT-89 | SCR-AGENDA, SCR-TASKS, SCR-PROPOSALS, SCR-MEETING-BRIEF, SCR-MEETING-REVIEW, SCR-DETAIL | DAY-02, DAY-03, DAY-06 |
| PWA-04 All services and specialist apps | AT-04, AT-14, AT-32 | SCR-MENU, SCR-SERVICE, SCR-DETAIL, SCR-STATS, SCR-RULES | DAY-04, DAY-T1 |
| PWA-05 Private documents and knowledge | AT-04, AT-15, AT-26 to AT-28, AT-35 to AT-38, AT-52 to AT-57, AT-59, AT-76, AT-77, AT-83, AT-84, AT-86, AT-90 | SCR-SEARCH, SCR-EVIDENCE, SCR-GRAPH, SCR-KNOWLEDGE, SCR-WIKI, SCR-HISTORY, SCR-INBOX, SCR-SOURCES | DAY-03, DAY-04 |
| PWA-06 Every OPH examination, in both directions | AT-17, AT-78 | SCR-HEALTH, SCR-EXAM, SCR-RESULT-HISTORY | DAY-05 |
| PWA-07 Health continuity and privacy | AT-16 to AT-18, AT-25, AT-27, AT-39 to AT-44, AT-49, AT-50, AT-60, AT-66, AT-68, AT-69 | SCR-HEALTH, SCR-VISIT-BRIEF, SCR-HEALTH-PROFILE, SCR-HEALTH-TIMELINE, SCR-HEALTH-MEDS, SCR-HEALTH-DUE, SCR-HEALTH-CARD, SCR-HEALTH-EXPENSES, SCR-HEALTH-INTAKE, SCR-HEALTH-SUMMARIES, SCR-AMI, SCR-HEALTH-SYNC, SCR-FAMILY | DAY-01, DAY-05 |
| PWA-08 Cross-client continuation and failure | AT-05, AT-06, AT-51, AT-58, AT-85 | SCR-HOME (the Dot and Duet links), SCR-CLIENT, SCR-DETAIL, SCR-HISTORY, SCR-LOG | DAY-06, DAY-07 |
| PWA-09 Physical devices, accessibility and widget | AT-01, AT-19, AT-25, AT-31, AT-33, AT-34 | SCR-SIGNIN, SCR-HOME at 390 x 844, 820 x 1180 and 1440 x 900, SCR-WIDGET, SCR-SETTINGS | DAY-01 |
| OPS and ALL | AT-02, AT-09, AT-20 to AT-23, AT-29, AT-30, AT-45 to AT-48, AT-61, AT-62, AT-82 | SCR-NOT-FOUND and SCR-EMPTY serve AT-02. The rest are proved by technical or operational evidence, not on a screen. | None |

## 11 / What the day does not cover

| Not covered by the scenes | Where it is designed |
| --- | --- |
| A commute without signal | Specification section 03.5. Mockup `?scenario=offline#/home`, screenshot 07: the copy of 07:05 still names the disconnected drive. |
| A critical result or a vehicle safety concern that arrives during the day | Specification section 03.7. Mockup `?scenario=urgent#/home`, screenshots 40 and 41. |
| The same screens for a caller without health access | Specification section 06.3, rule S8. Not drawn. |
| A second device or client changing the same fact at the same time (PWA-08, AT-85) | Specification section 05.2, stale-version refusal. Fixture FX-TWO-CLOCK-CONFLICT. |
| Upload from the phone and a file placed in the drive Inbox (PWA-05, AT-28) | Specification section 21.1, SCR-INBOX |
| A family member's records within a grant (PWA-07, AT-18, AT-60) | Specification section 20.15, SCR-FAMILY, screenshot 57 |
| The medical review (PWA-07, AT-39 to AT-44) | Specification section 20.12, SCR-AMI, screenshot 53 |
| A financial product that comes close to its limit or reaches it (PWA-02, DOM-10) | Specification section 15.3, SCR-MONITORS, screenshot 42 |
| A revoked source during an open brief (PWA-05, AT-90) | Specification sections 06.3 rule S7 and 18.2 |
| A real iPhone, Safari, VoiceOver, the Scriptable widget on a device (PWA-09) | Not possible in this track. Physical-device evidence is a separate evidence class. |
