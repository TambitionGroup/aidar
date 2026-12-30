# Aidar UX and Functional Design Specification V1.0 RC1

| Field | Value |
| --- | --- |
| Document ID | AIDAR-UX-1.0-RC1 |
| Date | 2026-12-30 |
| Status | Draft for independent review. Builder checks only. No acceptance case has been run. |
| Track | iPhone-first UX and functional design |
| Design baseline | Branch `docs/rc7-health-meetings-photos-wiki` at `ede85bf8f26d721188772ea8c5f21d46859f93b4`, verified 2026-12-30 |
| Requirements read | Business Requirements V1.0 RC8 (`docs/rc8`) and the RC9 working set of the requirements track, draft pull request 1 at `3f32257` (Business Requirements RC9, Shared IDs and Fixtures RC9, Acceptance Register RC9, Service Catalogue RC9) |
| Fixtures used | `Aidar-Synthetic-Fixtures-v1.0-RC9.json` at `3f32257` (24 fixtures) |
| Contracts read | API and MCP Contracts V1.0 RC1 of the architecture track, draft pull request 2 at `95a6b02`. Section 05B of `10a3f1a` answers the points of section 22.3 and has not been reviewed yet. |
| Companion files | Screen Catalogue, Owner Day Walkthrough, Screen Data Contract (CSV), Research Notes, and the mockups in `mockups/` |

All data in this document and in the mockups is invented. The repository is public: no real personal, family, medical or financial data, no account or folder identifier and no baseline source text appears here.

## 00 / How to read this

This specification says what each screen shows, in what order, in which states, and how a person moves between screens. It does not restate the requirements. Each rule names the requirement it answers, so a reviewer can check the design against the Business Requirements.

| Term | Meaning here |
| --- | --- |
| Requirement ID | An ID of the Business Requirements, such as HOME-01 |
| Surface key | A key of Shared IDs section 08, such as SUR-HOME. It names what must exist. |
| Screen ID | An ID owned by this track, such as SCR-HOME. The Screen Catalogue maps every screen ID to its surface keys. |
| Fixture | A synthetic data set of the requirements track, such as FX-MORNING-SEED |
| UX-derived | A value this track had to invent because no fixture defines it. Section 22 lists them all. |

Three statements hold for every screen and are not repeated below.

1. The person, the scope, the time of the count and the coverage are always visible before any number.
2. Zero is shown only for a set that was verified empty. Anything else is shown as partial, stale, unknown, unavailable or failed (NUM-02).
3. Nothing is written to a calendar, a task list, a mailbox or a drive from a screen unless the person approved that exact change (ENTRY-03, ACT-11).

## 01 / Design principles

| No. | Principle | Requirements | How the design answers |
| --- | --- | --- | --- |
| P1 | Overview first, then the specialist tool | Launch directive section III, HOME-01, HUB-01 | Aidar opens on Today. The first viewport answers "what needs me first" before any service or AI link is used. |
| P2 | A number is a door | NUM-01, VIS-04, DETAIL-01 | Every count opens exactly the set it counted, for the same snapshot. A count that cannot list its set is not shown. |
| P3 | Say what is not known | NUM-02, HOME-01, LAUNCH-04 | A missing source is named on the first viewport. Unknown is drawn differently from zero in every theme. |
| P4 | Facts, suggestions and decisions look different | DETAIL-02, WIKI-06, MTG-07 | Each fact carries a label: original, computed, suggestion, your decision. A suggestion never sits in a facts table. |
| P5 | Tables and comparisons before prose | Owner instruction of 2026-12-30, VIS-05 | Every comparison is a table with the two things side by side. A chart is added only when shape or trend matters, and it always has its table. |
| P6 | Private by placement | HOME-03, WID-03, PUB-03 | Health values, names of clinics, meeting text and message text stay inside their own area. Home, the widget and notifications carry counts only. |
| P7 | One hand, one thumb | VIS-02, VIS-05, WCAG 2.5.8 | The five main areas sit in a bottom tab bar. Every target is at least 44 CSS px. Nothing needs hover, drag or a long press. |
| P8 | The same data everywhere | UX-01, VIS-06, HOME-05 | Themes change art and colour only. Densities change spacing only. iPad and desktop rearrange the same sections. |

## 02 / Information architecture and navigation

### 02.1 Structure

| Level | Element | Content |
| --- | --- | --- |
| 1 | Bottom tab bar, five tabs | Today · Agenda · Knowledge · Health · Inbox |
| 1 | All of Aidar, behind the A mark in the header | The 13 services, Morning Brief, Daily Log, Sources and coverage, Rules and approvals, Activity and Run Log, Settings, Home Screen widget, Sign out |
| 1 | Search, in every header | Opens the workspace around the strongest verified match (LAUNCH-02) |
| 1 | Dot and Duet links, beside search on Today | Open ChatGPT or Claude. Nothing is attached to the link (LAUNCH-03). |
| 2 | List | The exact set behind one count, with filters and a sort |
| 3 | Detail | One record with its comparison, history, facts by origin and evidence |
| 3a | Evidence sheet | A bottom sheet over the detail: local map, source list, Open original |

HUB-01 asks for Home, search, Morning Brief, Daily Log, tasks, agenda, knowledge, health, services, rules, activity and settings. The table below shows where each one lives.

| HUB-01 item | Where | Taps from Today |
| --- | --- | --- |
| Home | Today tab | 0 |
| Search | Header field on Today, header icon elsewhere | 0 or 1 |
| Morning Brief | Section on Today and All of Aidar | 0 (scroll) or 2 |
| Daily Log | Section on Today and All of Aidar | 0 (scroll) or 2 |
| Tasks, agenda | Agenda tab; sections on Today | 1 |
| Knowledge | Knowledge tab | 1 |
| Health | Health tab | 1 |
| Services | Section on Today (all 13 summaries) and All of Aidar | 0 (scroll) or 1 |
| Rules, activity, settings | All of Aidar | 2 |

### 02.2 Alternatives considered

| Option | For | Against | Decision |
| --- | --- | --- | --- |
| A. Five tabs: Today, Agenda, Knowledge, Health, Inbox. Services behind the A mark. | Daily destinations are one tap away. All 13 service summaries stay on Today, so no menu stands between the person and a service (HOME-05). | Services are not a tab. | Chosen |
| B. Four tabs plus More | Familiar | More becomes a mandatory intermediate menu for half the product, which HOME-05 forbids for Home content, and Apple's guidance says to avoid overflow tabs (Research Notes R4). | Rejected |
| C. Tabs by service group | Mirrors the 13 services | Thirteen services do not fit five tabs. A person thinks "what is due", not "which service". | Rejected |
| D. Menu button only, no tab bar | Most room for content | Every move costs two taps and the current place is not visible. | Rejected |

### 02.3 Navigation rules

| No. | Rule | Requirements |
| --- | --- | --- |
| N1 | A count opens its list. A row opens its detail. A specific alert opens its record directly. | DETAIL-01, VIS-04 |
| N2 | Back returns to the same list or to the same scroll position on Today, with the same filters and selection. | DETAIL-01, LAUNCH-04 |
| N3 | The detail shows its place in the list ("2 of 5"), with Previous and Next. | DETAIL-01 |
| N4 | The tab bar stays visible on every screen except under the evidence sheet and during an upload. No tab is hidden or disabled. An empty area explains why it is empty. | Research Notes R4 |
| N5 | A deep link to a permitted record opens it. A link to a record outside the person's scope shows "Not found" with no hint about what it was. | HUB-01, PUB-03, GRAPH-08 |
| N6 | An outgoing link (mail, drive, airline site, TaxFinanceAI, Balnexa, ChatGPT, Claude) carries no search term and no record content. The link says where it goes and has an external-link mark. | VIS-04, LAUNCH-03 |
| N7 | A tab badge is used only for the union count on Today. No other tab carries a badge. | Research Notes R4, NUM-03 |
| N8 | Search terms never appear in the address bar, in analytics or in shared browser history. | LAUNCH-01 |
| N9 | When access is lost, the restricted context is removed from the screen at once and the unavailable action is explained in one sentence. | HUB-01, SKIP-05 |

### 02.4 Header

| Screen | Header content |
| --- | --- |
| Today | A mark (opens All of Aidar), local date, line 1 "time, zone · Verified hh:mm", line 2 "n of N sources · coverage note", scope chip, search field, Dot and Duet links |
| Any other tab root | Title, one sub-line with scope and as-of time, search icon |
| List, detail | Back, title, one or two sub-lines that wrap, search icon |

The header never truncates the as-of time or the coverage note. The sub-lines wrap instead (found in the mockup review, section 23).

## 03 / Today (SCR-HOME)

### 03.1 First viewport at 390 x 844

The order below is fixed. It follows HOME-01 and HOME-02 and the first-viewport list of fixture FX-MORNING-SEED.

| Order | Block | Content | Measured height, px |
| --- | --- | --- | --- |
| 1 | Header band | A mark, date, time and zone, last verified refresh, source coverage, scope chip, search, Dot, Duet | 164 |
| 2 | Notices | Only when one applies, in this order: an urgent notice (03.7), the offline notice (03.5), the coverage line. The coverage line names the source and says "unknown, not zero". It opens Sources. | 50 |
| 3 | Attention block | Union count as the large figure, then eight counters in a 4 x 2 grid: Overdue, Due today, Waiting, Approvals, Reminders, Agenda, Write-back, Failures | 167 |
| 4 | Lead card | Item 1 of the ordered list: status, Evidence link with its count, title and tag, Why now, Next, one primary and one secondary action | 219 |
| 5 | Next appointment | Time, title, conflict note if any, Prepare | 88 |
| 6 | Next actions | Items 2 and 3 of the ordered list. May start below the fold. | Below |
| | Tab bar | Five tabs, 56 px, plus the 34 px bottom safe area | 90 |

Heights are for the seeded morning in comfortable density, English, measured in Chromium at 390 x 844. The bottom of block 5 is at 736 px and the tab bar starts at 753 px. The automated check in `mockups/tools/shots.js` confirms that block 5 ends above the tab bar in 7 scenarios x 3 themes x 3 densities x 2 languages. In the eighth, with an urgent notice, block 5 may run below the tab bar in standard and comfortable density. The notice, the counts and the first decision never do.

VIS-02 says "aim for one viewport for the priority overview" and "never shrink text to force a fit". The design meets it by dropping optional second lines in compact density, never by reducing a font size.

### 03.2 The eight counters and the union

| Counter | In the union | Meaning | Opens |
| --- | --- | --- | --- |
| Overdue | Yes | Past its due time and not resolved | SCR-ATTENTION, bucket Overdue |
| Due today | Yes | Due before local midnight | Bucket Due today |
| Waiting | Yes | Waiting on someone else, with a review date | Bucket Waiting |
| Approvals | Yes | Needs the person's decision | Bucket Approval |
| Failures | Yes | A processing or write-back failure | Bucket Failures |
| Reminders | No, shown beside | Active reminders | Bucket Reminders |
| Agenda | No, shown beside | Confirmed events today | SCR-AGENDA |
| Write-back | No, shown beside | External changes not yet read back. The list gives the count and the oldest date, and is raised to high priority when the oldest is more than seven days old (ACT-09). | Bucket Pending write |

The large figure is the distinct union of the five "Yes" rows (NUM-03). A record in two buckets counts once in the figure and once in each bucket. The attention list explains the difference in one sentence when the two numbers differ ("Why 5 and not 7").

| Scenario | Union | Overdue | Due | Waiting | Approval | Reminders | Agenda | Write-back | Failures | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Seeded morning, Fri 12 Feb 07:10 | 2 | 0 | 1 | 1 | 1 | 1 | 3 | 0 | 0 | FX-MORNING-SEED |
| During work, Fri 12 Feb 09:20, partial | 2 | 0 | 0 | 1 | 1 | 1 | 3 | 1 | 0 | FX-DAY-0212, DAY-02 |
| Evening, Fri 12 Feb 21:00 | 3 | 0 | 0 | 1 | 1 | 0 | 3 | 1 | 1 | FX-DAY-0212, DAY-06 |
| Next morning, Sat 13 Feb 07:30 | 3 | 0 | 0 | 1 | 1 | 0 | 1 | 1 | 1 | FX-DAY-0212, DAY-07 |
| Five items, Mon 12 Apr 08:35 | 5 | 1 | 2 | 2 | 2 | 3 | 4 | 1 | 0 | FX-HOME-0412 |
| Verified quiet, Sun 14 Feb 08:00 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | FX-MORNING-SEED |
| First use | none shown | | | | | | | | | FX-MORNING-SEED |
| Offline copy of 07:05 | as last verified, marked stale and still partial | | | | | | | | | UX illustration |
| Urgent notice during work | 3 | 0 | 1 | 1 | 1 | 1 | 3 | 1 | 0 | UX illustration |

### 03.3 Order of the items

An open urgent notice (03.7) always comes first. All other items are ordered by risk, then by deadline, then by how long they have waited. The order is computed by the service, not by the screen. For fixture FX-HOME-0412 the order is A, B, C, E, D, as the fixture states. Item 1 is the lead card. Items 2 and 3 are the next actions. HOME-02 asks for at least the top three when they exist.

Each item shows four things: urgency (status chip), deadline, reason ("Why now") and next action. A health item appears on Today as a count and a neutral title only ("One health follow-up due"). Its detail opens inside Health. A caller without health access sees no health item, count or line at all (rule S8).

### 03.4 Below the first viewport

The sections below follow HOME-03 and HOME-04. They appear in this order on a phone. A person can reorder or hide the optional ones (HOME-05, VIS-01). An urgent notice, the offline notice, the coverage line, an overdue warning and the lead card can never be hidden, moved down or collapsed.

| Order | Section | Form | Requirement |
| --- | --- | --- | --- |
| 7 | What changed | Table: when, change, next action. Two views: since the brief cutoff, since the last visit. | HOME-03, HOME-06 |
| 8 | Morning Brief | Status of the frozen 06:00 edition and its one-paragraph lead. Opens SCR-BRIEF. | BRIEF-01, BRIEF-02 |
| 9 | Agenda | Today's events as a day strip, then a bar chart of confirmed events for the next seven days with its table | HOME-03 |
| 10 | Tasks and deadlines | Progress as a stacked bar, then deadlines in the next 30 days on a banded timeline with its table | HOME-03, DATE-01 |
| 11 | Mail and intake | Table: source, read policy, state. Names the next Outlook slot and any Gmail gap. | HOME-03, IN-08, MAIL-01 |
| 12 | Health | Three counts only: follow-up due, new result, person in view. Absent, with no placeholder, for a caller without health access. | HOME-03, WID-03 |
| 13 | Inbox | Three counts, Upload and Open Drive Inbox | BOX-01 |
| 14 | Knowledge | Counts of new connections, open suggestions, conflicts, unavailable references; wiki pages changed | GRAPH-09, WIKI-05 |
| 15 | Services | All 13 service summaries: a figure, the next date or latest change, freshness, a direct route | HOME-03, HOME-04, HUB-02 |
| 16 | Daily Log and Watch | Entries today, unfinished items, state of the closing Watch | LOG-01 |
| 17 | News, FX and monitors | Table: monitor, value, as of. Each row links to its dated source. | HOME-04 |
| 18 | Customise | Reorder, hide, Reset. Offered for sections 7 to 17 only. | VIS-01 |

### 03.5 Refresh

| Event | Behaviour | Requirement |
| --- | --- | --- |
| A verified change arrives while Today is open | A quiet line "2 new since you opened this" appears above the list. Nothing moves under the finger. Tapping the line applies the change. | HOME-06 |
| The app returns to the foreground | It rechecks. If the snapshot is older than its `valid_until`, the counts show as stale until the new snapshot arrives. | HOME-06 |
| Pull to refresh, or the Refresh button in the header menu | Manual refresh. Filters and scroll position are kept. | HOME-06 |
| The device is offline | The last verified copy is shown. The header says "Offline, copy of 07:05". The notice "You are offline. Copy of 07:05, not current." stands on top. Counts are drawn in the stale style. Actions that write are disabled with a reason. | HOME-06, NUM-02 |
| The offline copy had a coverage gap | The copy keeps the coverage it had. The disconnected source is named under the offline notice, the header still says "8 of 9 sources · 1 disconnected", the union says "Partial copy", and the source rows in Mail and intake keep their own state. Being offline never turns a gap into "OK" or "full coverage". | NUM-02, HOME-01 |
| The offline copy had an urgent notice | The notice stays first, above the offline notice. | MED-07, DOM-09 |

### 03.6 Privacy on Today

| Never on Today | Shown instead |
| --- | --- |
| A health value, test name, clinic, medicine or condition | "1 new result", "1 follow-up due" |
| Meeting note text or a claim | "1 meeting follow-up without an owner or date" |
| Message text or a sender's address | The subject class and the service, for example "Renewal notice" |
| A person outside the selected scope | Nothing. No count, label or warning (NUM-02) |
| A full account, policy or card number | At most three trailing characters (PUB-04) |
| What an urgent notice is about: value, test, clinic, condition | "Urgent notice in Health. Open it now." (section 03.7) |
| Any health line, for a caller without health access | Nothing. Not a neutral line, not a zero, not "partial" (rule S8) |

### 03.7 Urgent notices always come first

| Kind | Raised only when | Text on Today | Opens |
| --- | --- | --- | --- |
| Critical result | The laboratory or clinician marked the result critical | "Urgent notice in Health. Open it now." | The notice, SCR-DETAIL/urgent |
| Urgent instruction | A source document carries an instruction marked urgent | Same | Same |
| Possibly life-threatening symptom | The person, or a relative with the right to do so, reported it | Same | Same |
| Vehicle safety concern | A safety concern is listed for the vehicle: a confirmed recall or a reported defect | "A safety concern is listed for your vehicle. Stop driving when it is safe, and get qualified help." | The vehicle record in SVC-06 |

| No. | Rule | Requirement |
| --- | --- | --- |
| G1 | The notice is the first block under the header, above the offline notice, the coverage line and the counts. With two or more, vehicle and health notices stand one under the other, newest first. None is replaced by a number. | MED-07, DOM-09 |
| G2 | It cannot be hidden, deferred, reordered, collapsed or swiped away. Opening it does not remove it. | HOME-05 |
| G3 | On Today it carries no value, test, clinic, medicine or condition. A caller without health access gets no notice and no sign that one exists. | HOME-03, PUB-03, NUM-02 |
| G4 | One tap opens the item itself, not a list. | DETAIL-01 |
| G5 | It is one attention item: position 1 in the list, once in the union and once in Due today. The lead card becomes item 2. | NUM-01, NUM-03 |
| G6 | Aidar never raises a result to urgent by its own judgement. The mark and its words come from the source and are attributed to it. A result outside its reference range is not an urgent notice. | MED-07, VISIT-03 |
| G7 | It needs no AI and does not wait for one. It is shown before and without any model answer. | AMI-06, fixture FX-AMI, event AM-9 |
| G8 | It leaves first place only when the person records that contact was made (or, for a vehicle, a dated confirmation from the retailer or manufacturer), or when the source corrects or withdraws the mark. Both are kept in the history. | DETAIL-02, DOM-09 |
| G9 | The widget and notifications keep their neutral texts and counts. Aidar does not claim real-time delivery and is not an emergency service. | WID-03, section 13 |

The notice itself (SCR-DETAIL/urgent) shows, in this order: prompt medical contact guidance for the person's region, the words of the source in quotation marks, a table with who marked it, on which record, when issued and when recorded, then Open original report and "I have contacted them". For Canada the guidance names 911 and the nearest emergency department for severe symptoms. For a vehicle it says to stop driving when it is safe and to get qualified help. It gives no diagnosis, medical or mechanical.

No shared fixture has an urgent notice on Today. The mockup scenario `urgent` is an illustration (section 22.1, U8).

## 04 / Attention list (SCR-ATTENTION)

| Element | Rule |
| --- | --- |
| Header | "Needs attention", scope, snapshot time and zone, number of distinct items |
| Filter chips | All, Overdue, Due today, Waiting, Approval, Reminders, Pending write, Failures. Each chip carries its count. One chip is active. |
| Count and sort | "5 shown, counted at 08:35" stays visible while scrolling. Sort defaults to risk, then deadline. Other sorts: deadline, age, service. |
| Row | Position number, title, deadline, service, waiting party, bucket tags, status |
| Bucket table | Bucket, count, members by position. The footer row gives the distinct total. |
| Partial coverage | A note says how many items are known and which source is unverified. The list never implies completeness. |
| Urgent notice | Always position 1, whatever the sort or filter. No Defer. |
| Also open, not in the count | Reminders and open items without a date are listed below the counted set, so they are not lost and not counted twice. |
| Empty | "Nothing needs you. Verified at 07:55 across 9 sources." Shown only with verified coverage. |

## 05 / Detail and evidence (SCR-DETAIL, SCR-EVIDENCE)

### 05.1 Detail

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Position | "2 of 5 in Needs attention, by risk", Previous, Next | DETAIL-01 |
| 2 | Decision card | Status chips, the question in one line, one paragraph of facts, primary action, secondary action, Correct | DETAIL-02, DETAIL-05 |
| 3 | Comparison | A table with the things compared side by side, for example prior term against each quote revision, with the difference as amount and percent | DETAIL-05, P5 |
| 4 | Evidence | The sources, each with platform, account alias, folder, date and revision. Opens the evidence sheet. | DETAIL-03 |
| 5 | History | A vertical timeline, newest first | DETAIL-02 |
| 6 | Facts by origin | Table: fact, origin, state. Origins: original fact, computed, suggestion, your decision, verified outcome. | DETAIL-02 |
| 7 | Other actions | Add note, Request follow-up, Open the provider's site | DETAIL-05 |

A figure in a comparison is labelled with what it is. A premium is a term or a quote, never a payment. A missing payment record is shown as "Missing", not as zero.

### 05.2 Corrections and conflicts

| Case | What the person sees | Requirement |
| --- | --- | --- |
| Correct a value | A before-and-after table, a required reason, Save. The earlier value stays in History. | DETAIL-05 |
| Correction against an old version | "This fact changed at 11:00. Current value: Thursday. Your correction was not saved." The current value is shown beside the attempted one. The person reviews and submits again. Fixture FX-TWO-CLOCK-CONFLICT. | DETAIL-05, TKG-03 |
| A late AI submission | It never replaces the person's correction. It appears as a suggestion beside the confirmed value. | DETAIL-05 |
| Two sources disagree | Both values are shown with their sources under "Conflict". Neither is chosen silently. | DETAIL-05, MED-06 |
| Defer | A date picker with the due date shown beside it. Deferring a reminder changes the next reminder only and never moves the due date. | DETAIL-05, ACT-02 |
| Approve an external change | The exact change, its target and the revision being approved. After approval the state is "Approved, not yet confirmed" until a read-back exists. A failed attempt is shown as failed and is not retried by itself. | ACT-11, ACT-01, ACT-06 |

### 05.3 Evidence sheet

| Element | Rule | Requirement |
| --- | --- | --- |
| Form | A bottom sheet over the detail. It covers the tab bar. A grab handle and a Close button both dismiss it. | DETAIL-03 |
| Local map | The case in the centre, its sources around it, each line labelled with the relation (supports, replaces, renews). Suggested links are dashed and labelled. | GRAPH-05 |
| Same data as a list | Table: source, where, why linked. Always present below the map. | VIS-05, GRAPH-06 |
| Open original | One action per source. It opens the provider's own page. Aidar never shows a copy as the original. | DETAIL-03, DETAIL-04 |
| When the original cannot be opened | The reason when known (disconnected, moved, no permission). The business fact and its provenance stay. | DETAIL-04 |
| Suggested link | Accept, Reject. A rejected suggestion stays rejected. | GRAPH-07 |

### 05.4 A document that is reported before it can be read

A mail can report a document while the drive that holds it is disconnected. FX-RENEWAL and FX-DAY-0212: quote revision 2 is reported by mail at 06:40 and recorded at 06:41. The drive is reconnected at 12:10.

| Time | What the screens say | Rule |
| --- | --- | --- |
| Before the drive is reconnected | "Reported by mail 06:40, not yet verified on the drive" wherever the revision appears: Today, the attention list, the case, the service card, the Daily Log | The label is part of the fact. It is never dropped to save room. |
| After | "Verified on the drive 12:10". The case shows both times in a table, "How each revision was confirmed". | The drive file joins the same revision. There is no second revision and no second event. |

The amounts may be shown before verification, always with the label. DETAIL-03, DETAIL-04, NUM-02.

### 05.5 A trip (SCR-DETAIL/trip)

Fixture FX-DAY-0212, scene DAY-T1, trip TRIP-A2. For acceptance case AT-64.

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Lead card | What changed in one sentence, days to departure, "No action needed" or the action. Propose a calendar change, Open airline site. | DETAIL-02 |
| 2 | Itinerary | Table: part, before, now, state. An unchanged part says so. | DETAIL-05, P5 |
| 3 | Travel document | Table: return date, six months after the return, expiry, days between. "A planning check, not an entry ruling." | DOM-01 |
| 4 | History of the changed part | Table: earlier and current time, each with its source | DETAIL-02, DETAIL-03 |
| 5 | What this change touched | Table of counts: counts on Today, calendar events moved, proposals, log entries | ACT-01 |

A changed flight updates the one trip. It never creates a second trip and never moves a calendar event by itself. The offer to change the calendar becomes a proposal only when the person takes it.

## 06 / States

### 06.1 Status vocabulary

One vocabulary is used on every screen and in all three themes. Each status has a word, a shape and a colour, so it never depends on colour alone (VIS-05, WCAG 1.4.1).

| Status | Shape | A count shows | Meaning |
| --- | --- | --- | --- |
| Verified | Check in a circle | The number | Read back from the source within the stated time |
| Partial | Half-filled circle | Known number and "partial" | Some sources verified, at least one not |
| Stale | Clock with a slash | Last number, greyed, with its time | Older than the freshness limit, or offline |
| Unknown | Question mark in a circle | A dash | No basis for a number |
| Unavailable | Circle with a slash | A dash and the reason | The source is disconnected, paused or not permitted |
| Failed | X in an octagon | A dash and "failed" | The last attempt failed |
| Pending | Three dots | The number | Waiting for processing or for the person |
| Proposed | Diamond | The number | A suggestion or a proposal, not a fact |
| Overdue | Triangle | The number | Past due |
| Due today | Clock | The number | Due before local midnight |
| Waiting | Hourglass | The number | Waiting on someone else |
| Approval needed | Shield | The number | The person's decision is required |

### 06.2 State designs for one card

| State | Headline | Second line | Action |
| --- | --- | --- | --- |
| Verified | The figure | "Verified 07:05" | Opens the list |
| Empty, verified | "0" | "Nothing open. Verified 07:55." | Opens the empty list with its coverage |
| Partial | The known figure with "partial" | Names the unverified source and since when | Opens the list; a second link opens Sources |
| Stale | The last figure, greyed | "Last verified Sun 21:00" | Refresh |
| Unknown | A dash | "No source connected for this service" | Connect a source |
| Unavailable | A dash | The reason in plain words | Reconnect, or "What is affected" |
| Failed | A dash | What failed and when | Open the failure in Activity |

### 06.3 Rules

| No. | Rule | Requirement |
| --- | --- | --- |
| S1 | A dash is never replaced by zero. | NUM-02 |
| S2 | A partial count always names the missing source and the time since which it is unverified. | HOME-01 |
| S3 | Degraded coverage and a quiet day look different: the quiet day has a verified mark and no coverage line. | HOME-01 |
| S4 | A failed write-back stays visible until it is reconciled. It is never shown as completed and never retried by itself. | ACT-01, ACT-06, ACT-09, REL-03 |
| S5 | A chart is suppressed when its values are incompatible, its period is incomplete, or the comparison would reveal another person's data. The rows are offered instead. | VIS-07 |
| S6 | A first-time user sees no zero for a source that is not connected. The screen offers what can be done without any connection. | ID-04, NUM-02 |
| S7 | A withheld item leaves no trace. A frozen brief whose evidence was revoked after it was made shows one neutral notice at edition level, with no title, count or reason. | BRIEF-05, TKG-06 |
| S8 | A caller without health access sees no health line at all: no count, label, zero, dash, "partial" mark, gap, suggestion, urgent notice or edition notice. The counts are computed without the health records. A search for a health word returns nothing and offers nothing. A direct link answers "Not found". | NUM-02, PUB-03, fixture FX-HOME-0412, variant `life_scope_without_health_scope` |
| S9 | States add up. A second state never hides the first: an offline copy of a partial snapshot is both offline and partial. | NUM-02 |

## 07 / Visual system

### 07.1 Themes

| Token | Classical Heritage | Grace & Light | Toronto Winter |
| --- | --- | --- | --- |
| Art in the header | Arcade and pediment, line drawing | Window tracery, line drawing | Skyline under snow, line drawing |
| brand | `#163C34` | `#263D63` | `#244963` |
| brand2 | `#21544A` | `#34507F` | `#2F5D7D` |
| onBrand | `#F4EBDD` | `#FFF9EB` | `#F2F8FD` |
| accent, on brand only | `#D8BE89` | `#E6C17A` | `#A5CEE6` |
| bg | `#F4EBDD` | `#FFF9EB` | `#F2F8FD` |
| panel | `#FCF8F0` | `#FFFDF6` | `#FFFFFF` |
| panel2 | `#EDE2CF` | `#F3EAD3` | `#E1EDF6` |
| ink | `#1C2B27` | `#1E2A40` | `#16293A` |
| ink2 | `#4E5D57` | `#4F5B73` | `#465B6D` |
| accentInk, links | `#735419` | `#76560F` | `#1F5A82` |
| line, dividers | `#DACDB5` | `#E6DABD` | `#CADCE9` |
| line2, control borders | `#8F7B4A` | `#957F45` | `#5F89A4` |
| Corner radius, card / small | 14 / 8 px | 18 / 10 px | 12 / 6 px |
| Heading and figure face | Serif | Serif | Sans |

All artwork is original line drawing made for Aidar (VIS-06, UX-01). The gold or ice accent is used only on the brand colour. On a light surface the links use accentInk.

The single source for these values is `mockups/js/tokens.js`.

### 07.2 Contrast, computed from the tokens

Computed on 2026-12-30 with the WCAG relative-luminance formula. Text needs 4.5:1, large text and necessary graphics 3:1 (Research Notes R3).

| Pair | Classical Heritage | Grace & Light | Toronto Winter | Needs |
| --- | --- | --- | --- | --- |
| ink on bg | 12.48 | 13.70 | 13.89 | 4.5 |
| ink on panel | 13.92 | 14.13 | 14.87 | 4.5 |
| ink on panel2 | 11.50 | 12.00 | 12.49 | 4.5 |
| ink2 on bg | 5.87 | 6.50 | 6.59 | 4.5 |
| ink2 on panel | 6.55 | 6.71 | 7.05 | 4.5 |
| ink2 on panel2 | 5.41 | 5.70 | 5.93 | 4.5 |
| accentInk on bg | 5.90 | 6.43 | 6.90 | 4.5 |
| accentInk on panel | 6.58 | 6.64 | 7.39 | 4.5 |
| accentInk on panel2 | 5.44 | 5.64 | 6.21 | 4.5 |
| onBrand on brand | 10.27 | 10.36 | 8.89 | 4.5 |
| onBrand on brand2 | 7.31 | 7.69 | 6.58 | 4.5 |
| onBrand2 on brand | 8.00 | 7.36 | 6.55 | 4.5 |
| onBrand2 on brand2 | 5.69 | 5.46 | 4.85 | 4.5 |
| accent on brand | 6.73 | 6.36 | 5.69 | 4.5 |
| accent on brand2 | 4.79 | 4.72 | 4.21 | 3.0, see note |
| line2 on bg | 3.49 | 3.70 | 3.50 | 3.0 |
| line2 on panel | 3.89 | 3.82 | 3.75 | 3.0 |
| line2 on panel2 | 3.21 | 3.24 | 3.15 | 3.0 |

Note. The accent on brand2 in Toronto Winter is 4.21:1. It is therefore limited to large text and graphics on that surface. Body text on brand2 uses onBrand or onBrand2.

| Status colour | Text on its tint | Lowest value on bg, panel or panel2, across themes |
| --- | --- | --- |
| Overdue, Failed `#9E2A21` | 5.81 | 5.84 |
| Due today, Partial `#784700` | 6.22 | 6.07 |
| Waiting, Proposed `#24507E` | 6.70 | 6.49 |
| Approval, Pending `#5A3B8C` | 6.74 | 6.72 |
| Verified `#1D6A3A` | 5.45 | 5.16 |
| Unknown, Stale, Unavailable `#4A514E` | 6.36 | 6.35 |

The border of a status chip is decorative (about 2:1). The chip is identified by its word and its shape, both at 5.16:1 or more.

### 07.3 Density

| Token | Compact | Standard | Comfortable |
| --- | --- | --- | --- |
| Row height | 44 px | 48 px | 52 px |
| Gap between blocks | 8 px | 10 px | 12 px |
| Card padding | 10 px | 12 px | 14 px |
| Section spacing | 14 px | 18 px | 22 px |
| Counter cell height | 50 px | 54 px | 58 px |
| Optional second lines | Hidden | Shown | Shown |

Density never changes a font size (VIS-01, VIS-02). The theme and the density are chosen independently and saved per person and device class. Reset returns to Classical Heritage, standard.

### 07.4 Type

| Role | Size | Weight | Face |
| --- | --- | --- | --- |
| Union figure | 32 px | 600 | Theme figure face, tabular numerals |
| Counter figure, next-appointment time, summary figure | 22 px | 600 | Theme figure face, tabular numerals |
| Lead card title | 18 px | 600, 650 in Toronto Winter | Theme heading face |
| Screen title, section title | 17 px | 600, 650 in Toronto Winter | Theme heading face |
| Body, list title, button | 15 px | 400 or 600 | Sans |
| Small button, link, segmented control | 14 px | 600 | Sans |
| Table cell, note, chip | 13 px | 400 or 600 | Sans |
| Caption, table header, status chip, tab label, as-of line | 12 px | 400 or 600 | Sans |

No text is smaller than 12 CSS px. Sizes are set in rem so they follow the person's text size setting. Figures in a column are right-aligned with tabular numerals. Chinese text uses the system Chinese face of the device (PingFang SC on iPhone) and is never set in the Latin serif.

## 08 / Tables, charts and comparisons

The Owner asked on 2026-12-30 for data to be shown mostly as tables, charts and comparisons. These rules apply on every screen.

| No. | Rule | Requirement |
| --- | --- | --- |
| C1 | A comparison is a table with the compared things in adjacent columns or rows, and the difference in its own column with a sign and a unit. | DETAIL-05 |
| C2 | Every chart has a one-sentence summary, a legend when it has two or more series, units, an as-of line and the same data as a table directly below it. | VIS-05 |
| C3 | A chart never uses two value axes. Two measures with different scales get two charts. | Chart method |
| C4 | Status colours are reserved for status. Series use the chart palette. | VIS-06 |
| C5 | Each value on a chart can be opened. A point opens the exact record, revision and source. | EXAM-02, VIS-04 |
| C6 | Values in different units are separate series. A converted value is a labelled reading aid and never joins the other series. | MED-06, fixture FX-EXAM |
| C7 | A missing value is a gap with the word "Missing" and its reason. It is never drawn as zero. A limit value such as "<0.3" keeps its form and takes no part in arithmetic. | MED-01, fixture FX-EXAM |
| C8 | A table on a phone has at most four columns. A second line inside a cell carries secondary detail. No word is cut in a cell. | VIS-02 |
| C9 | Charts and the evidence panel work with no AI call. | VIS-07 |

| Chart | Used for | Where |
| --- | --- | --- |
| Stacked bar, one row | Parts of a whole: task progress, claims by review state, facts by how they are known | Today, claim review, Knowledge |
| Bar chart | Events per day for seven days; premium by term and quote | Today, service workspace |
| Banded timeline | Deadlines in the next 30 days | Today |
| Day strip | Events of one day with overlaps | Today, Agenda |
| Line with reference band | One test result over time | Result history |
| Two-clock chart | What was true against what was known | Two-clock history |
| Heatmap | Activity over five weeks | Daily Log |
| Local map | A case and its sources | Evidence sheet |

| Chart palette | Value | Lowest contrast on bg or panel, across themes |
| --- | --- | --- |
| Series 1 | `#2370CD` | 4.16 |
| Series 2 | `#D9601C` | 3.15 |
| Series 3 | `#00997B` | 3.04 |
| Ramp, light to dark | `#CCE3FD`, `#84B9F3`, `#338CED`, `#1B64BE`, `#0E3D7E` | Cells carry their value as text |

The three series were checked with the palette validator of the chart method for colour-vision separation on all three panel surfaces. Charts are drawn on bg or panel only, never on panel2, where series 2 and 3 fall below 3:1 in Classical Heritage. A fourth series is never added; the data is split into small charts instead.

## 09 / Two languages

| No. | Rule | Requirement |
| --- | --- | --- |
| L1 | The interface language is chosen in Settings: English or Simplified Chinese. It does not depend on the language of any source. | PUB-01 |
| L2 | Text that comes from a source keeps the source's language: an event title, a file name, a sender, a claim from a note. It is marked with its own `lang` attribute. | PUB-01, WCAG 3.1.2 |
| L3 | A record can have aliases in both languages. A search in either language finds it. The match line says which alias matched. | WIKI-05, FIND-01 |
| L4 | Dates follow the interface language: "Fri 12 Feb 2027" and "2027年2月12日 周五". Times are 24-hour in both. The zone is always named. | PUB-01 |
| L5 | Amounts keep their currency code and the decimal form of the locale. A total is never formed across currencies without a shown conversion. | PUB-01 |
| L6 | Clinical terms in a translated view keep the original term beside the translation. | CARE-01, VISIT-04 |
| L7 | Chinese labels are written for Chinese, not translated word by word. A label that is longer in one language wraps; it is never cut. | UX-01 |
| L8 | The Morning Brief keeps the same 12 sections in the same order in both languages. | BRIEF-01 |

The mockups translate the shell, the first viewport of Today, the next actions and the status vocabulary. The other screens are in English in this release of the mockups. The rules above apply to all of them.

## 10 / Accessibility

Target: WCAG 2.2 level AA (W3C Recommendation, 12 December 2024). Research Notes R3 gives the criteria and how each was read.

| Criterion | Rule in Aidar |
| --- | --- |
| 1.3.4 Orientation | Portrait and landscape both work. Landscape on a phone uses the two-column layout of section 11. |
| 1.4.1 Use of Color | Status is word, shape and colour. Chart series have a legend and direct labels. |
| 1.4.3 Contrast (Minimum) | Section 07.2. No text below 4.5:1 except large text on brand2. |
| 1.4.4 Resize Text | Sizes in rem. At 200 percent every screen reflows in one column. |
| 1.4.10 Reflow | No page-wide horizontal scrolling at 320 CSS px. A wide table may scroll inside its own frame, with its first column fixed. |
| 1.4.11 Non-text Contrast | Control borders use line2, 3.15:1 or more on every surface. |
| 1.4.12 Text Spacing | No fixed heights on text containers. Cards grow. |
| 2.4.11 Focus Not Obscured | The tab bar and the sheet never cover the focused element. The page scrolls it into view. |
| 2.5.7 Dragging Movements | Reordering cards has Move up and Move down buttons. The sheet has a Close button. |
| 2.5.8 Target Size (Minimum) | Every target is at least 44 x 44 CSS px, above the 24 px minimum. A chip is drawn 36 px tall with a 44 px hit area. |
| 3.1.2 Language of Parts | Rule L2. |
| Reduced motion | With the system setting on, the sheet and the refresh line appear without animation. No screen depends on motion. |
| Screen reader | Every chart has a text summary and a table. Every icon-only control has a label. A count reads as "Overdue, 1, opens list". |
| Keyboard | Every action is reachable in a logical order. Focus is visible in all themes with a 2 px ring in ink. |

## 11 / iPad and desktop

The same sections and the same numbers appear at every width (HOME-05, UX-01). Only the arrangement changes.

| Width | Layout | Navigation | Detail |
| --- | --- | --- | --- |
| Up to 599 px | One column | Bottom tab bar | List, then detail, then evidence sheet |
| 600 to 1023 px, iPad portrait and split view | Two columns. Column 1: coverage, attention, lead card, next appointment, next actions, what changed, tasks, inbox, knowledge, log. Column 2: brief, agenda, mail, health, services, monitors. | Bottom tab bar | List and detail side by side when the width allows |
| 1024 px and more, iPad landscape and desktop | Three columns. A top bar carries date, coverage, scope, search and the AI links. | Left rail with the five areas and All of Aidar | Three panes: list, detail, evidence. The evidence sheet becomes the right pane. |

| Rule | Requirement |
| --- | --- |
| No fact is shown only on hover. A tooltip may repeat what is already visible. | HOME-05 |
| No carousel. Every section is in the page. | HOME-05 |
| The first screen of a desktop window still starts with coverage, attention and the lead card in column 1. | HOME-01 |
| Card order and visibility are saved per device class, so a phone and a desktop can differ. | VIS-01 |
| At 200 percent zoom on a desktop the layout falls back to two columns, then one. | VIS-02 |

## 12 / Home Screen widget (SCR-WIDGET)

The widget is a Scriptable script with a synthetic demo mode (WID-01). It is an optional helper. Aidar works without it.

| Size | Content | Tap |
| --- | --- | --- |
| Small | A mark, two counts (Attention, Waiting), as-of time | One target for the whole widget: opens Today (Research Notes R2) |
| Medium | Four counts (Attention, Waiting, Agenda, Inbox), next appointment time only, as-of time | Each count opens its list |
| Large, recommended | Five counts including Mail, next appointment time, brief status, coverage word, as-of time | Each count opens its list |

| Rule | Requirement |
| --- | --- |
| The widget starts in private mode: the A mark and "Open Aidar". Counts appear only after the person grants them in a signed-in Aidar session. | WID-02 |
| It never carries a name, an event title, message text, a balance, a health value or condition, family data, a file label, a link or free text. The next appointment is a time only. | WID-03, fixture FX-WIDGET |
| With the separate health display preference on, it may show one integer count of personal health updates, with no member breakdown. | WID-03 |
| It always shows the time of the last successful data. When the data is older than the limit, the counts are greyed and the word "Stale" is shown. Offline, restricted and incomplete are words too. | WID-04 |
| A count whose source is unverified is a dash, and the coverage word is "Partial". Fixture FX-WIDGET, mail-unverified variant. | NUM-02 |
| The text says "updates when iOS allows". It never promises a refresh at a time. | WID-04, Research Notes R2 |
| No Lock Screen widget with content is offered. | WID-03 |
| All three themes are offered. The widget has a flat background with no art behind the numbers, for legibility at small size. | WID-01 |
| Settings shows the grant, the device, Disable now and removal steps. The setup guide says that iOS may keep the last image after access ends. | WID-02, WID-04 |
| The widget credential is kept in the Keychain of Scriptable and never in the script text. Whether another script on the phone can read it is not documented. The credential therefore opens the granted counts only, and Disable now ends it at once. | WID-02, Research Notes R2 |
| A native WidgetKit adapter is described separately for later use. It is not part of V1.0. | WID-05 |

Minimum text in the widget is 12 px in the mockup. On a device the script uses the system text styles.

## 13 / Notifications and the app badge

| Rule | Requirement |
| --- | --- |
| Aidar opens as a web app once the person adds it to the Home Screen from the Share menu of Safari. The first-use screen and Settings say so in one sentence. Aidar shows no install banner of its own. Not drawn. | Research Notes R1 |
| Notifications are off until the person turns them on inside the installed web app, by a tap. | Research Notes R1 |
| A notification text is neutral: "Aidar: 1 item needs a decision". No title, name, amount or health word. | PUB-03, WID-03 |
| The app badge shows the union count and nothing else. It appears only when notifications are permitted. | Research Notes R1, NUM-03 |
| The brief is not "delivered" because a notification was sent. Delivery states are shown separately on the brief. | BRIEF-02 |
| Nothing in Aidar claims urgent or real-time delivery. | WID-04, AHL-02 |

## 14 / The 13 services (SCR-MENU, SCR-SERVICE)

Each service is a view of shared records, not a store of its own (HUB-02). Each has the same four views with the same filters (VIS-03): Dashboard, Graph, Timeline, Detail. A view that has no data says why.

The names and the Home summaries are those of the Service Catalogue V1.0 RC9 of the requirements track. The figure shown first, the comparison and the hand-off are choices of this track. The service cards of the mockup were drawn before the catalogue was published and show one figure and one line each.

| ID | Service | Home summary, from the Service Catalogue | Figure shown first on the card | Main comparison or chart | Hand-off |
| --- | --- | --- | --- | --- | --- |
| SVC-01 | Morning Brief | Local edition, priority count, delivery | State of today's edition and time | Table of delivery stages | None |
| SVC-02 | Travel and airline rewards | Next trip, balance, expiring points | Points balance as of a date; next expiry | Table: programme, balance, expiring amount and date | Airline app or site |
| SVC-03 | Banking and cards | Fees, alerts, statements missing | Open requests; next fee date | Table of annual-fee evidence in four kinds (DATE-04) | Balnexa |
| SVC-04 | Home insurance renewal | Days remaining, decision | Days to the decision date | Bar chart and table: prior term against each quote revision | Insurer site |
| SVC-05 | Health and family | Due care, new results, unresolved items | Follow-ups due, new results (counts only) | Inside Health | None |
| SVC-06 | Vehicle and transport | Service due, running cost | Next maintenance by date or odometer | Table: paid and verified running cost; latest reliable odometer | None |
| SVC-07 | Shopping and memberships | Returns, renewals and offer deadlines | Renewals in 30 days | Table: membership, renewal date, last price, change | Merchant site |
| SVC-08 | Home and utilities | Next bill, price change | Bills due; change against the same month last year | Table: bill, this period, same month last year, change in percent. A new recurring charge or a change above the configured limit is flagged. A missing comparator is stated. | Provider site |
| SVC-09 | Government services | Expiries and filing obligations | Documents expiring in the window | Banded timeline of expiry dates | Government site |
| SVC-10 | Education and family | Child-specific deadlines | Replies due; events proposed per child | Table: notice, child, reply deadline, cost | School site |
| SVC-11 | Balnexa | Personal finance exceptions | Items waiting for approval there | Link card only. Figures stay in Balnexa. | Balnexa |
| SVC-12 | TaxFinanceAI | Business or tax evidence gaps | Open document requests | Link card only | TaxFinanceAI |
| SVC-13 | Cloud documents | New, updated and broken references | Files changed; unresolved links | Table by account: changed, pending, errors | Drive or OneDrive |

| View | Content |
| --- | --- |
| Dashboard | The headline, the main comparison, open items in this service |
| Graph | The local map of the selected record, with the list form below |
| Timeline | Dated events of this service, newest first, with filters |
| Detail | SCR-DETAIL for the selected record |

A card for a service with no source says what is missing and offers the one step that would fill it. A total counts only paid and verified rows; a quote, a hold or a transfer is never counted as an expense (fixture FX-FINVEH).

## 15 / Morning Brief and Daily Log (SCR-BRIEF, SCR-LOG)

### 15.1 Morning Brief

| Element | Rule | Requirement |
| --- | --- | --- |
| Edition | One frozen original per person and local date, cut off at 06:00 local by default. The header names the date, the cutoff and the edition. | BRIEF-01 |
| Sections | Twelve sections in a fixed order in both languages. A section with no content shows its gap. | BRIEF-01 |
| Item marks | Each item is marked: observed in this run, carried forward, from a prior edition, or not verified. | BRIEF-04 |
| Delivery table | Stages as rows: generated, archived and read back, accepted for sending, delivered, device notification, closing Watch. Each with time and state. | BRIEF-02 |
| Later changes | The original never changes. Changes after the cutoff are listed under "Since the brief" on Today and in the Daily Log. | BRIEF-02 |
| Several editions | The canonical one is the latest verified delivered edition. A partial later one is labelled partial. | BRIEF-03 |
| Withheld item | One neutral line at edition level: "This edition is shown in part." Only for an item whose evidence was revoked. A caller without health access gets no such line (rule S8). | BRIEF-05 |

### 15.2 Daily Log

| Element | Rule | Requirement |
| --- | --- | --- |
| What remains unfinished | Table at the top: outcome, item, what happens tomorrow. Outcomes: completed, waiting, failed, deferred, pending, approval. | LOG-01 |
| Entries | Table, newest first: event time, what changed, actor and evidence, recording time. One entry per material change. | LOG-01 |
| Kinds | Event, decision, review, case, experience. Filter chips by kind. | LOG-02 |
| Counts through the day | Table: the eight counters and the union at 07:10, 09:20 and 21:00, with a row that says whether coverage was complete. Fixture FX-DAY-0212. | NUM-01, P5 |
| Corrections | A correction links to the entry it corrects. The earlier entry stays. | LOG-01 |
| Activity | Heatmap of entries over five weeks, with its table. A day opens its log. | STAT-01 |
| Search | Across dates, within the person's scope | LOG-01 |

## 16 / Agenda, tasks and proposals (SCR-AGENDA, SCR-TASKS, SCR-PROPOSALS)

| Element | Rule | Requirement |
| --- | --- | --- |
| Today | Day strip and table: time, event, calendar, with the snapshot time of the calendar. An overlap is marked on both rows with the overlapping minutes. | ACT-03 |
| Prepare | On a meeting row. Opens the Meeting Brief for that exact occurrence. | MTG-05 |
| Next seven days | Bar chart of confirmed events per day and its table | HOME-03 |
| Waiting on others | Table: item, waiting on, since, next review. A request the person sent opens one waiting item with a review date seven days later. | ACT-02, ACT-08 |
| Open without a date | Listed apart. An item without a due date cannot become overdue; it asks for a date. | ACT-02 |
| Proposed appointment | Shown with a dashed border and the word "Proposed", its source line, and Confirm, Decline. It drops after seven days without a decision, with one log entry. | ACT-10 |
| Proposed external change | The exact change, target, revision. Approve, Reject, Correct. | ACT-11 |
| Health appointment | Appears in the general Agenda only when the person asked for it in that interaction. | CARE-06 |
| Tasks | Table by state with the provider and the snapshot time named. One open item per obligation. Aidar asks for a change at the task provider only after approval. | ACT-03, ACT-05 |

## 17 / Meetings (SCR-MEETING-BRIEF, SCR-MEETING-REVIEW)

### 17.1 Meeting Brief

Built on demand from recorded facts, with no AI call (MTG-06). Fixture FX-MEETING.

| Order | Block | Content |
| --- | --- | --- |
| 1 | Lead card | Coverage status, time prepared, one sentence: what stands and what is open. Refresh brief, Open calendar, Open notes. |
| 2 | Six figures | Confirmed decisions, open obligations, waiting on others, unresolved questions, changed documents, people |
| 3 | Since the last meeting | Table: kind, recorded fact, state and source. Kinds: decision, obligation, waiting, question, document. |
| 4 | People in this meeting | Table: person, role here, told apart by. Two people with one name are two rows. |
| 5 | Coverage of this brief | Table: source, what was read, state. Names the note window and the cutoff: "Notes from 13 January 2027. Earlier notes cannot be read." The source's own history limit and the window of the binding both apply; the later start wins. |
| 6 | Suggestions, not facts | A separate list. Each suggestion gives its reason. |
| 7 | After the meeting | "Review claims after the meeting", "Open project page" |

| Rule | Requirement |
| --- | --- |
| The brief never writes to a calendar, a task list or the notes. | MTG-06 |
| A note outside the authorized folder is never read, counted or hinted. A note outside the window is covered by the window sentence only, with no title. | MTG-01, fixture FX-MEETING |
| An ambiguous occurrence asks for a choice without listing people the person may not see. | MTG-05 |

| Failure mode (fixture FX-MEETING) | What the brief shows |
| --- | --- |
| MF-1, the folder is restricted | "Meeting notes are not available for this meeting." No count and no title. |
| MF-2, the workspace or the binding changed | The brief stops reading notes. Coverage of notes is "Unverified since" the last good read. |
| MF-3, the note is outside the window | "Notes from 13 January 2027. Earlier notes cannot be read." No title and no count. A note that ages out of the window is not treated as deleted. |
| MF-4, the provider limits requests | Coverage is "Partial", with the cutoff reached so far and a Refresh action. |
| MF-5, the provider cannot filter by the authorized folder | Nothing is read. Note history is "Partial". The workspace is never read as a fallback. |

In every failure mode the calendar facts, recorded decisions and open obligations are still shown, because they do not depend on the notes.

### 17.2 Claim review

| Element | Rule | Requirement |
| --- | --- | --- |
| Header | The meeting, the note revision and when it was observed | MTG-07 |
| Summary | Stacked bar: accepted, rejected, pending | P5 |
| One card per claim | Kind (decision, action, question), the claim, its locator in the note, its state | MTG-02 |
| Decision claim | Before accepting, the person answers one question: does this correct what Aidar knew, or is it a later change. The answer sets the effective date. | TKG-03 |
| Action claim | Accept as mine, Reject, Set owner and date. No owner or date is invented. A pending action is shown once on Today and is not a task. | MTG-03, MTG-07 |
| Changed claim | After a later note revision, the changed claim is shown beside the confirmed state. The confirmed decision does not change until the new claim is reviewed. | MTG-07 |
| Effects table | Decisions recorded, knowledge versions, proposals created, tasks created, calendar occurrences moved, earlier briefs changed. The last three are zero unless the person approved them. | MTG-07, TKG-01 |
| What is stored | The extracted claim, its locator and a digest of the note revision. No note text. | MTG-02 |

## 18 / Knowledge (SCR-KNOWLEDGE, SCR-WIKI, SCR-HISTORY, SCR-GRAPH)

### 18.1 Knowledge home

| Block | Content | Requirement |
| --- | --- | --- |
| Search and index | Search within knowledge; pinned pages; all pages by kind | WIKI-05 |
| Changed today | Table: page, what changed, when learned | WIKI-05 |
| Facts by how they are known | Stacked bar: source-confirmed, authored by you, proposed, disputed | WIKI-06 |
| Knowledge Health | Table: check, open, next step. Checks: sources verified, changes waiting to be read, ambiguous pairs, meeting claims pending, claims without support, conflicts between sources, references that cannot be opened, expected evidence missing. Each open item can be resolved, deferred or rejected, and is announced once on Today and in the Daily Log. | FIND-05 |

### 18.2 Wiki page

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Status card | Current status, what changed, next obligation, waiting on. Open history, Correct, Add note. | WIKI-05 |
| 2 | Then and now | Table: view, value, based on. Rows: as known on a chosen day, current. | WIKI-02 |
| 3 | Facts on this page | Table: fact; value with the date it applies, the date Aidar learned it and its source; label. Labels: source-confirmed, authored, proposed, disputed. A pinned line is marked. | WIKI-02, WIKI-06 |
| 4 | My notes | The person's own text, with its revision and time. Edit, Earlier versions. It survives every rebuild and is never evidence. | WIKI-06 |
| 5 | Evidence | The sources, with Open original where permitted | WIKI-02 |
| 6 | Related | Meeting Brief, proposals, people, linked pages | WIKI-07 |

| Rule | Requirement |
| --- | --- |
| The page is built from records without a language model. Deleting and rebuilding it gives the same page. | WIKI-03 |
| Two people with the same name are two pages. A merge needs a reviewed decision and can be reversed. | WIKI-03, FIND-02 |
| This rule is for facts outside Health. When the only source of a fact is withdrawn, the fact, its history line, its pin and its backlinks disappear. Nothing shows that a correction existed. | TKG-06, WIKI-03 |
| A pin keeps a line at the top. It cannot keep a line whose source is gone. | MEM-05 |
| A health record never appears on a Wiki page or in the general graph. | AHL-04, FIND-06 |

| Page kind | What block 2 and block 3 carry | Fixture |
| --- | --- | --- |
| Project | Then and now for the fact that changed; facts with both dates | FX-WIKI, ENT-NORTHWIND |
| Person | Role, relation, how this person is told apart from another with the same name. A conflict between two sources shows both. | FX-WIKI, the two Jordan Patel pages |
| Trip | Itinerary dates, then decisions as a table: decision, decided on, state (current, or past and replaced by which one), source. A refund shows requested and received dates and the amount. | FX-WIKI, TRIP-A1 |

A past decision stays on the page beside the current one. A Morning Brief frozen before the change still shows the earlier decision.

### 18.3 Two-clock history

| Element | Rule | Requirement |
| --- | --- | --- |
| Three choices | Current; Effective on (a business date, with today's knowledge); As known then (a business date and an earlier knowledge date) | TKG-02 |
| Answer card | The value, with a label: current, or earlier knowledge. One sentence gives the other answer when they differ. | FIND-03 |
| Two-clock chart | Two rows on one date axis: what Aidar knew before the correction, and what it knows since. Numbered marks show the questions asked. | P5 |
| Questions table | Effective on, as known on, answer. A date before the first record answers "Not recorded". | FIND-03 |
| Versions kept | Table: value, in effect, known by Aidar. A superseded version stays and is labelled. | TKG-03 |
| What the correction touched | Table of counts: earlier briefs rewritten, calendar occurrences moved, tasks created, proposals awaiting approval | TKG-01 |
| Correction or later change | A note states which one the person confirmed and what that means for earlier dates. | TKG-03 |

### 18.4 Graph

The full cross-drive graph (SUR-GRAPH) uses the same local map as the evidence sheet, with search, one-step expansion, a breadcrumb and filters by provider, type, date, subject and evidence state (GRAPH-06). The list form is always present. A relationship can be accepted, rejected, unlinked or reclassified (GRAPH-07). An inaccessible neighbour leaves no node, count or bridge (GRAPH-08). This screen is specified here and not yet drawn; the local map in SCR-EVIDENCE shows its visual language.

## 19 / Search and workspace (SCR-SEARCH)

| Element | Rule | Requirement |
| --- | --- | --- |
| Header | Scope, sources and as-of time | LAUNCH-01 |
| Filters | Account, Source, Date, Service, Person | LAUNCH-01 |
| Strongest verified match | One card: the record, which alias or identifier matched, a short answer, what changed, what is missing | LAUNCH-02, FIND-01 |
| Related | Up to five items, each with a plain reason. Views: List, Map, Timeline. Switching keeps the selection. | LAUNCH-02 |
| What was searched | Table: source, method, state. Says which sources and methods took part and what was not searched. | FIND-01, fixture FX-SEARCH-SET |
| A source excluded by settings | Named at coverage level as "Excluded by your settings". No result count from it. | LAUNCH-04 |
| No result | Five different messages: no results; excluded by settings; provider disconnected; indexing delayed; evidence missing | LAUNCH-04 |
| Same name | Two people are two results, each with its relation. | FIND-02 |
| Health | General search returns no health record. For a caller with health access it offers "Search inside Health" instead. The offer depends on the words of the query only, so it never tells whether a health record exists. A caller without health access gets no offer (rule S8). | FIND-06, fixture FX-SEARCH-SET |
| Meaning-based method unavailable | The method is listed as unavailable. Keyword and alias matches are still returned. | FIND-01 |

## 20 / Health (SCR-HEALTH and the Health screens)

Health uses the Aidar session. There is no second sign-in (ID-06). Every Health screen names the person in view in its header. A person outside the viewer's rights is not offered.

### 20.1 Health home

| Block | Content | Requirement |
| --- | --- | --- |
| Critical first | A source-marked critical result, an urgent instruction or a reported possibly life-threatening symptom, with its source and a line to contact a clinician promptly. Shown above everything else when present. The same notice stands first on Today without its content (section 03.7). | MED-07, AMI-06 |
| New since yesterday | List of new or corrected reports | OPH-01 |
| Key results compared | Table: test, previous value, latest value, reference. Flags as the laboratory wrote them. | MED-06 |
| Sync status | Apple Health: last verified upload, missed slots. A missed slot stays on record even after its data arrives. | AHL-03, fixture FX-AHL |
| Health records | Table of areas with record counts and latest date: Profile and health card, Timeline, Examinations, Medications, Due and follow-up, Expenses, Intake, Summaries | MED-05 |

### 20.2 One examination (SCR-EXAM)

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Notice | "Corrected result" when the report was revised, with the value before and after | EXAM-01 |
| 2 | Six figures | Results, panels, outside reference, not performed, revisions, laboratories that day | EXAM-01 |
| 3 | Three dates, kept apart | Collected, performed, reported, and when registered in Aidar | MED-01 |
| 4 | Report revisions | Table: revision, registered, results, the changed value in each | EXAM-01 |
| 5 | Results by panel | One table per panel: test, result with unit, reference, previous value. Every row is shown, including normal ones. | EXAM-01 |
| 6 | Same day, another laboratory | A second examination on the same day is a separate record with its own link. | EXAM-01 |
| 7 | Source | Open original report; related visit | DETAIL-03 |

| Rule | Requirement |
| --- | --- |
| A test that was not performed is a row with "Missing" and its reason. It is never zero. | MED-01 |
| A limit value keeps its comparator ("<0.3") and a note that it is below the reporting limit. | MED-01 |
| Flags are the laboratory's. Aidar adds no interpretation. | VISIT-03 |
| Filters on the examination list: person, date, institution, category, test. | EXAM-01 |

### 20.3 Result history (SCR-RESULT-HISTORY)

A line chart of one test over time with the reference range as a band, the same rows as a table, and each point opening its examination and revision (EXAM-02). Results in another unit or by another method form their own series. A converted value appears in the table as "converted for reading only, raw value preserved" and never joins the line (MED-06, fixture FX-EXAM). With one point, the chart is replaced by the table.

### 20.4 Visit Brief (SCR-VISIT-BRIEF)

One page of summary, then the evidence appendix. The first table lists every section with its state, so a reader sees at once what is recorded, what is not, and what was left out.

| No. | Section | What it shows | Requirement |
| --- | --- | --- | --- |
| 1 | Reason for visit | The recorded reason per visit, with date and place | VISIT-02 |
| 2 | Symptoms you reported | Each symptom in the person's words, its dates, who reported it | VISIT-02, VISIT-03 |
| 3 | Diagnoses by a clinician | Diagnosis as recorded, clinician, date. Never a diagnosis from Aidar or an AI. | VISIT-02, VISIT-03 |
| 4 | Procedures | Procedure, date, place, performed or only planned | VISIT-02 |
| 5 | Allergies | Substance, source, date | VISIT-02, MED-03 |
| 6 | Reactions | Reaction as recorded, to what, source, date | VISIT-02, MED-03 |
| 7 | Medicines, prescribed and used | Table: medicine, prescribed, dispensed, used. A missing stage says "Not recorded". | VISIT-02, MED-03 |
| 8 | Measurements | Value, unit, date, method, who measured. Apple Health readings only when the person includes them, labelled as wellness data. | VISIT-02, MED-04 |
| 9 | Results, now and before | One table per laboratory with every row of each examination in the period, normal and missing rows included. Columns: test with source and report status; result with the laboratory's flag and unit; reference; value before. | VISIT-02, VISIT-03 |
| 10 | Imaging findings | The report's findings and impression, report status, date | VISIT-02 |
| 11 | Orders | Table: order, ordered on, performed | VISIT-02 |
| 12 | Family history | Only the summary facts the person may see | VISIT-02 |

| State of a section | Text | Rule |
| --- | --- | --- |
| Recorded | The content, or a count ("12 rows, all shown. 1 missing.") | |
| Not recorded | "Not recorded" | Never "None", never blank, never dropped. The brief opens with: "Not recorded does not mean none. It means Aidar holds no entry." |
| Recorded as none | "None, stated by Avery Chen, 10 Feb 2027" | Only when a source or the person says so. The statement carries its reporter and date. |
| Left out | "Left out", in the section table, in the header and on every printed page | The person chose it. When rows are left out, the brief gives their number ("3 of 12 rows left out"). |
| Not available | "Not available: source disconnected since Wed 10 Feb" | A coverage gap is not "Not recorded". |

| Element | Rule | Requirement |
| --- | --- | --- |
| Start | One tap from Today, Health, an appointment or a report | VISIT-01 |
| Period | Default: since the last documented visit, with earlier results beside. The header names the period. An incomplete visit does not close the period. With no prior visit known, the latest dated records are shown and the header says so. Date, topic and language can be changed. | VISIT-01 |
| Every row | Source, reporter, date, unit, laboratory range, original flag and report status (preliminary, final, corrected). A corrected report names the earlier value. Two sources that disagree are both shown. | VISIT-03 |
| Units | Results of another laboratory or unit are a table of their own and are not joined. | MED-06 |
| Own questions | Printed as the person wrote them. None is generated. | VISIT-03, CARE-04 |
| Wording | No diagnosis, severity, interpretation, advice or suggested question. A medicine that was prescribed is not shown as dispensed or taken. Advice in an earlier AI report is left out. | VISIT-03, MED-03 |
| Urgent notice | Stays in the record view and on Today (section 03.7), outside the brief. | VISIT-03 |
| Without AI | The brief is built from recorded facts. No model takes part. | VISIT-03 |
| Evidence appendix | Expandable table: source, date and state, Open original. Original links only in the signed-in view; a printed copy keeps the source and the date. | VISIT-04 |
| Language | English, Chinese or both. Original terms stay beside translations. | VISIT-04 |
| Output | Print and Save PDF. Each page ends with the person, the print time with zone, the page number and what was left out. No automatic sharing and no stored duplicate. | VISIT-04 |

### 20.5 Other Health screens

These screens are specified here and are not yet drawn. They use the same tables, status vocabulary and evidence sheet.

| Screen | Content | Requirement |
| --- | --- | --- |
| SCR-HEALTH-PROFILE | The eleven parts as a list of sections, each with its count, latest date and sources. Current values follow section 20.7. | MED-05, OPH-13 |
| SCR-HEALTH-TIMELINE | Dated events newest first, filter by kind and institution | MED-05 |
| SCR-HEALTH-MEDS | Table by medicine with four columns of stage: prescribed, dispensed, in use, stopped. A run-out date is labelled "computed" with its inputs. Current values follow section 20.7. | MED-03, OPH-13 |
| SCR-HEALTH-DUE | Due list with source for each due date; appointments and their changes; orders | CARE-02 |
| SCR-HEALTH-CARD | Emergency card, bilingual. Section 20.6. | CARE-01, OPH-12, PUB-04, PUB-06 |
| SCR-HEALTH-EXPENSES | Table per invoice: invoice, provider receipts, write-offs, outstanding. Patient and insurer amounts in separate columns. Each invoice counted once. | CARE-03 |
| SCR-HEALTH-INTAKE | Files with the inherited outcomes: done, duplicate, another person's document, on hold, partial, error, skipped, in progress. An error names what failed and does not stop the other files. Open issues as questions to the person. | OPH-02 to OPH-06, fixture FX-OPH-INTAKE |
| SCR-HEALTH-SUMMARIES | Topics, specialty and portable summaries, translations, source index, dated reports, question sheet. A topic states that it is a tracking topic, not a diagnosis. | CARE-01, CARE-04, CARE-05 |
| SCR-AMI | Before launch: subject, coverage, date range, mode, latest data time. Twelve sections. Each claim names its row and revision. A mode that is not permitted is shown as unavailable with the reason. AI interpretation is labelled as AI. | AMI-01 to AMI-11, fixture FX-AMI |
| SCR-HEALTH-SYNC | Mode, types, units, period, newest measurement, last verified upload; slot table of expected against verified per day; Run now; Pair and Revoke | AHL-01 to AHL-04 |
| SCR-FAMILY | Family tree and history summary by condition, member and relationship. Shared summaries only. | FAM-01 to FAM-03 |

### 20.6 Emergency card (SCR-HEALTH-CARD)

Every field is always present, in Chinese and English side by side. The card is not drawn.

| Field, English | Field, Chinese | Content |
| --- | --- | --- |
| Name and year of birth | 姓名和出生年份 | As recorded in the profile |
| Allergies and reactions | 过敏及反应 | Substance and reaction, with date and source |
| Medicines in use | 正在使用的药物 | Only medicines with recorded use. A medicine that is only prescribed is listed apart as "Prescribed, use not recorded". |
| Conditions | 疾病状况 | As recorded by a clinician |
| Implants and devices | 植入物和装置 | As recorded |
| Emergency contact | 紧急联系人 | Name, relation, telephone |
| Doctor | 医生 | Name, clinic, telephone |
| Record reference | 病历编号 | Type, issuer and last four digits only |
| Last refreshed | 更新时间 | Date, time and zone |

| Rule | Requirement |
| --- | --- |
| An empty field says "Not recorded · 未记录". It never says "None", is never blank and is never dropped. The card opens with: "Not recorded does not mean none. 未记录不代表没有。" | OPH-12, CARE-01 |
| "None" appears only as a statement with its reporter and date, for example "None known, stated by the person, 10 Feb 2027". | OPH-12 |
| A drug name keeps its original term beside the translation. | CARE-01, rule L6 |
| No health-card or other government number is kept or shown. Type and issuer only. | PUB-04, PUB-06 |
| A field whose latest record was withdrawn follows section 20.7. | OPH-13 |
| Print and Save PDF carry the print time. Nothing is shared by itself. | VISIT-04, PUB-03 |

### 20.7 The current value of a health record

| Case | What every Health screen, the Visit Brief and the emergency card show | Requirement |
| --- | --- | --- |
| The latest version is valid | That version | OPH-13 |
| The latest version was withdrawn, was entered in error, was replaced by a different record, or comes from a source that is no longer authorized | "No current value". The earlier version is not shown again as current, not in a table, a trend, a count or a brief. | OPH-13 |
| The latest version has an uncertain reading or is in conflict | It stays current and carries that state | OPH-13, MED-01 |
| History | Every version, with what happened to it, for a person with the right to see it | OPH-13 |

Aidar takes the latest version first and tests it afterwards. It never looks for the latest version that passes the test, because that would bring a withdrawn value back. This differs from facts outside Health, where a withdrawn correction lets the earlier fact stand again (section 18.2, TKG-06).

## 21 / Inbox, Sources, Rules, Activity, Settings, sign-in

### 21.1 Inbox (SCR-INBOX)

| Block | Content | Requirement |
| --- | --- | --- |
| Where a file goes | Destination chips: Personal, Vehicle, Health for the person in view. The cloud account, folder and subject are shown before upload. | BOX-01 |
| Actions | Upload, Add a record, Open Drive Inbox | BOX-01, BOX-02 |
| This week | Stacked bar by state with its counts | BOX-05 |
| Open items | List: file, where it is, state, next step, provider link | BOX-05 |
| What each state means | Table: received, processing, pending review, partially read, failed, complete | BOX-05 |
| Upload progress | Progress, interruption, resume, verified arrival, receipt. The original goes to the person's cloud Inbox, never into Aidar's store. | BOX-02 |
| Duplicate | "Same file as …" with a link. One fact, both pieces of evidence kept. | BOX-04 |
| Disconnected drive | A notice names the drive and since when. Uploads from the screen still work. | BOX-03 |

### 21.2 Sources and coverage (SCR-SOURCES)

| Block | Content | Requirement |
| --- | --- | --- |
| Notice | A disconnected source with Reconnect and "What is affected" | SCOPE-02 |
| Connected sources | Table: source alias and scope; use (knowledge, Inbox, mail, calendar, health only); verified through | SCOPE-02, IN-02 |
| Per source | Alias, provider, state, Include in knowledge switch, allowed folders, exclusions, Inbox destination, last scan, backlog, errors; Pause, Disconnect | SCOPE-02 |
| Connected, never read | Sources with knowledge off and no Inbox. Stated plainly. | SCOPE-04 |
| Scope preview | Built from the folder choices without scanning a drive | SCOPE-03 |
| Exclusions | Personal Vault cannot be switched on. A denied folder wins over an included child. | SKIP-01, SKIP-03 |
| Mail | Gmail: push only, coverage unverified when a notification is missed. Outlook: fifteen hourly slots, the last verified slot and the next check. | MAIL-01 to MAIL-06, fixture FX-MAIL |
| External AI clients | List with scopes and last use; Revoke | ENTRY-01 |

### 21.3 Rules, Activity, Settings, Statistics, sign-in

| Screen | Content | Requirement |
| --- | --- | --- |
| SCR-RULES | Live rules with their dated source; paused functions with the reason; candidate-only capabilities behind a paused switch; the capability register | RULE-01, RULE-04 to RULE-06, COST-05 |
| SCR-ACTIVITY | Runs, receipts, exceptions and audit entries as a table with filters. A failed effect links to its item. | REL-03, FAM-04 |
| SCR-SETTINGS | Language, zone, theme, density, card order with Reset; privacy and connections; widget grant; export; retention; account closure. Each says what stays at the source and what Aidar removes. | PUB-01, PUB-02, VIS-01 |
| SCR-STATS | Periodic comparisons as tables with a chart where trend matters: weekly and monthly summaries, yearly expenses, mileage. Each total opens its rows. | STAT-01 to STAT-03 |
| SCR-SIGNIN | The A mark, one sentence, Continue with Google, Continue with Microsoft. Nothing else is asked. | ID-01, ID-02 |
| SCR-EMPTY | First use: an empty private workspace with what can be done without any connection. No questionnaire. | ID-01, ID-04 |
| SCR-NOT-FOUND | "This link does not open anything in your account." No hint about what it was. | PUB-03, GRAPH-08 |
| SCR-CLIENT | In ChatGPT or Claude: the same records through the shared contracts. An operation the client cannot do is said plainly, with the route in the PWA. Rule S8 holds here too: a client without the health scope gets no health line and no notice that one is missing. | ENTRY-01 to ENTRY-03 |

## 22 / UX-derived values and open points

### 22.1 Values this track invented for the mockups

These are illustrations. They are not fixture facts and no test may rely on them.

| No. | Value | Where | Why |
| --- | --- | --- | --- |
| U1, U2, U3 | Closed. The counts of DAY-02 and DAY-07 and the reconnection at 12:10 are fixture facts since `3f32257`. | | |
| U4 | Changed document in the Meeting Brief: "Scope summary draft, revision 2", a mail attachment of 10 Feb | Meeting Brief | FX-MEETING says only "one changed document" |
| U5 | Learned-on dates of the organizer and of the open obligation; the text of "My notes" | Wiki page | FX-WIKI requires both dates on each line but does not give these |
| U6 | Travel figure of February, FX monitor values, heatmap counts, Inbox file names, knowledge counts, figures on service cards other than SVC-04 | Today, services, Knowledge, Inbox | No fixture for 12 Feb |
| U7 | Outlook and Gmail states on 12 Feb | Mail and intake | FX-MAIL is dated 13 Mar |
| U8 | Scenario `urgent`: a report of 12 Feb 09:12 marked urgent by its laboratory, its wording, and the counts that follow from it | Today, Health, Urgent notice | FX-AMI, event AM-9, has the rule and no text. No fixture puts one on Today. |
| U9 | Recording times in the Daily Log, the deferral at 12:35, the time 15:05 on the Visit Brief, and the choice to leave out Measurements | Daily Log, Visit Brief | Not in a fixture |

### 22.2 Points for the requirements track

Q1 to Q6 are settled by the requirements track in `3f32257`.

| No. | Point | Answer | Where it is in the design |
| --- | --- | --- | --- |
| Q1 | Quote revision 2 was seen at 06:40 on a drive that was disconnected | It was first reported by mail. The drive file joins the same revision at 12:10. | Section 05.4 |
| Q2 | The series proposal was missing from two scenes | It is in DAY-03, DAY-06 and DAY-07 | Walkthrough 08, 09 |
| Q3 | Counts of DAY-02, DAY-06 and DAY-07 | Fixture facts | Section 03.2 |
| Q4 | Two different note windows | Both apply. The later start wins: 13 January 2027. | Section 17.1 |
| Q5 | No trip in the day | Scene DAY-T1 at 13:10, for AT-64 only | Section 05.5, Walkthrough 06A |
| Q6 | GAP-016, screen IDs | Closed by the Screen Catalogue | Screen Catalogue 04 |

One new point: a fixture with a source-marked urgent notice on Today, with its counts, would let a test check section 03.7.

### 22.3 Points for the architecture track

| No. | Point |
| --- | --- |
| A1 | `GET /home` should return the ordered item list with rank, reason and next action for at least three items, and each item's bucket memberships, so the screen does not compute order (section 03.3). |
| A2 | Each count needs its coverage reason and the name of the unverified source, so a partial count can say why (rule S2). |
| A3 | The detail needs facts with an origin field: original, computed, suggestion, decision, verified outcome (section 05.1). |
| A4 | `STALE_VERSION` must carry the current permitted value, so the screen can show it beside the refused correction (section 05.2). |
| A5 | The Wiki page needs, for each line, the date it applies, the date it was learned, the source reference and the label (section 18.2). |
| A6 | The series route should return the reference band, the unit, and a series key per unit and method, so two units are never joined (rule C6). |
| A7 | The widget summary needs a coverage word and nulls for unverified counts, as in fixture FX-WIDGET. |
| A8 | `GET /home` and `GET /attention` need `urgent_notices`: ID, area (health or vehicle), a neutral text key, the ID it opens, issued at, recorded at. The stored record needs the source's own mark (critical result, urgent instruction, reported symptom, listed vehicle safety concern), who set it, and when it was resolved or withdrawn, by whom. The service puts the notice first and counts it once. The list is absent, not empty, for a caller without the scope. A snapshot kept for offline use carries it. |
| A9 | The Visit Brief answer needs all twelve sections of section 20.4, each with a state (recorded, not recorded, recorded as none with reporter and date, left out, not available), the number of rows left out, and per result row the laboratory and the report status. The emergency card needs the same states per field, plus doctor, emergency contact and both languages. |
| A10 | A health record without a current value (section 20.7) needs its own state, so a screen can tell it from "not recorded". |
| A11 | A document revision needs where it was first reported and when, and where it was verified and when (section 05.4). |

A1 to A7 are answered by section 05B of the contracts at `10a3f1a`, which has not been reviewed yet. A8 to A11 are new.

The Screen Data Contract lists the fields per screen.

### 22.4 Logged for the next version

From the independent review, round 1. None of these gives a wrong result in the design as written.

| No. | Point |
| --- | --- |
| L2 | Where the offline copy is kept on the device, and the look of every disabled write action while offline |
| L3 | Correct and Defer in the review of meeting claims (SCR-MEETING-REVIEW) |
| L4 | Choosing one of two results of the same test and day |
| L6 | Approving a write-back that holds a list as one revision |
| L7 | The sources that feed each service card |
| L8 | The form behind "Add a record" |
| Text too thin to build from | SCR-PROPOSALS, SCR-AMI, SCR-HEALTH-SYNC, SCR-SETTINGS, and the drawing of SCR-HEALTH-CARD |
| Columns or states to add | SCR-TASKS, SCR-HEALTH-PROFILE, SCR-HEALTH-MEDS, SCR-HEALTH-DUE, SCR-HEALTH-SUMMARIES, SCR-HEALTH-INTAKE, SCR-FAMILY, SCR-STATS, SCR-RULES, SCR-ACTIVITY |

L1, the missing "error" outcome of the intake, is corrected in section 20.5. L5, the current value of a withdrawn health record, is settled in section 20.7.

### 22.5 Not drawn in this release

The screens of sections 18.4, 20.5, 20.6 and 21.3 are specified and not drawn. The Chinese interface is drawn for the shell and the first viewport of Today only. Landscape on a phone, 200 percent zoom and the reduced-motion variant are specified and not drawn. No physical device has been used.

## 23 / What was checked

These are checks by the builder of the mockups. They are not an independent review and they are not acceptance evidence. Acceptance cases stay NOT_RUN.

| Check | Tool | Result on 2026-12-30 |
| --- | --- | --- |
| Every screen renders in every scenario, viewport, theme, density and language without an exception or a broken value | `mockups/tools/smoke.js`, 2496 renders | All checks pass |
| Markup: tables, chart labels, links, no undefined class | Same | All checks pass |
| Offline copy names the disconnected source and never claims full coverage. An urgent notice stands above the counts and opens its item; no other scenario shows one. The Visit Brief names every section, shows all 12 result rows with source and status, and never says "none". | Same | All checks pass |
| Privacy: no health value, meeting text or household B name on Today, the widget or the attention list; no household A name in the first-use scenario | Same | All checks pass |
| First viewport of Today: the next-appointment row ends above the tab bar | `mockups/tools/shots.js`, Chromium at 390 x 844, 8 scenarios x 3 themes x 3 densities x 2 languages; one exception for the urgent notice, section 03.1 | All checks pass |
| Tap targets of 44 px or more; no horizontal overflow at 390 px; no text under 12 px; no word cut in a table cell | Same, 26 screens x 2 densities | All checks pass, 196 checks |
| Contrast | Computed from `tokens.js` | Section 07.2 |
| Chart palette, colour-vision separation | Palette validator of the chart method | Pass on bg and panel |
| Visual review of the 41 screenshots | By eye | Faults found and fixed are listed in `mockups/README.md` |

Not checked: a real iPhone or iPad, Safari, VoiceOver, 200 percent zoom, landscape, the Scriptable widget on a device.
