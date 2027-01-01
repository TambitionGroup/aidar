# Aidar UX and Functional Design Specification V1.0 RC1

| Field | Value |
| --- | --- |
| Document ID | AIDAR-UX-1.0-RC1 |
| Date | 2027-01-01 |
| Status | Draft. The design passed its independent review at `72a5137`, and the monitors and the screens written in full after it at `03007bc`. The answers to A13 to A25, Sign-in, the list of AI clients and the page that allows one passed at `46421f0`. The closing of L20 to L28, the rules that follow the contracts at `060fa6c` and the four screens drawn last passed at `877028f`. The surface keys and fixtures of the requirements track, Health expenses with the values of the fixture, L29, L30, L33 and L35, and the answers to A27 to A30 passed at `c5e3bcc`. A statement made in an AI client (A31), the client that does the daily work, the states of a claim, of a link and of an interaction check, and L36 to L39 passed at `fd33731`. The entries, rules and health statements that start in an AI client and wait for the person, the page that records something urgent, a new rule, and L42 passed at `1310a2f`. What a person states, changes and asks for without a document (rows A-49 to A-58 of the architecture track) passed at `8e1eb5a`. The mail buttons and their setup, the page for an account that is not on the access list, the notice on the end of Microsoft sign-in and rule N4 on the Health tab passed at `0cf1e37`. The changes up to `c1e68e8` passed in round 1. The small changes after it, for L63 to L70, were checked by the builder only. Builder checks only. No acceptance case has been run. |
| Track | iPhone-first UX and functional design |
| Design baseline | Branch `docs/rc7-health-meetings-photos-wiki` at `ede85bf8f26d721188772ea8c5f21d46859f93b4`, verified 2026-12-30 |
| Requirements read | Business Requirements V1.0 RC8 (`docs/rc8`) and the RC9 working set of the requirements track, draft pull request 1 at `6af9165`, which passed its review (Business Requirements RC9, Shared IDs and Fixtures RC9, Acceptance Register RC9, Service Catalogue RC9). For the access list, the Microsoft registration and the mail buttons also ID-07, ID-08 and MAIL-07 at `9f5d811`, which is in review. |
| Fixtures used | `Aidar-Synthetic-Fixtures-v1.0-RC9.json` at `6af9165` (27 fixtures). The mockups do not show FX-URGENT, FX-FIELD-STATE and FX-CLIENT-ALLOW, which are newer. They keep their own values (section 22.1: U8, U16, U19). |
| Contracts read | API and MCP Contracts V1.0 RC1 of the architecture track, draft pull request 2 at `82e2e16`, with the Data Design and the Development Plan of the same commit. That commit passed its review. The latest part, rows A-49 to A-58, covers what a person states, changes and asks for without a document. Sections 03.7, 14.1, 16.3 to 16.5, 20.3, 20.6, 20.8, 20.10, 20.13, 20.15 to 20.17, 21.1, 21.3, 21.6 and 21.8 follow it. They also follow three points that the architecture track logged and will add to the contracts: N131, N135 and N136. Sections 03.1, 21.2, 21.3, 21.9 and 21.10 follow rows A-80 to A-83 at `7bf0355`, which passed their review. Sections 03.2, 03.4, 04, 16 and 21 also follow rows A-65, A-68, A-73, A-75, A-77, A-78, A-91 and A-94 to A-106 at `0a1df38`, which passed their review. Rows A-59 to A-64, A-66, A-69, A-72 and A-74 are not drawn yet. Their points come with the build step that needs them (section 22.5). |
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

### 00.1 Build order of the screens

The Development Plan of the architecture track (`82e2e16`) builds the screens in this order. A step finds its screen text in the section named here.

| Plan step | Screens | Section |
| --- | --- | --- |
| W-05 | SCR-SIGNIN, SCR-HOME, SCR-ATTENTION, SCR-DETAIL, SCR-EVIDENCE, SCR-NOT-FOUND | 02 to 07, 21.3 |
| Before a real AI client is connected (CP-03, CP-04) | SCR-ALLOW, the list of clients in SCR-SOURCES, and the sentences of SCR-CLIENT | 21.2, 21.3, 21.8 |
| F-05 | The page for an account that is not listed (SCR-SIGNIN/not-listed), the changed text of SCR-SIGNIN, and the notice on the end of Microsoft sign-in (SCR-SIGNIN/ends) | 21.3, 21.10 |
| PA-01 | SCR-INBOX with "Add a record" and the question about a named file | 21.1 |
| PA-02 | SCR-PROPOSALS, SCR-TASKS, SCR-AGENDA; before this step, facts that a person states and the state of an open item; closing a case; what counts at once; the answer when Aidar and the calendar differ | 14.1, 16, 21.11 |
| XO-03, XO-05 | The states of a calendar entry, the question about an emptied calendar, the calendars and task lists in SCR-SOURCES | 16.1, 16.3, 21.2 |
| PA-03 | SCR-BRIEF, SCR-MONITORS | 15.1, 15.3 |
| PA-04 | SCR-LOG, SCR-ACTIVITY | 15.2, 21.4 |
| PA-05 | SCR-MENU, SCR-SERVICE | 14 |
| XO-08, then CP-14 with the real task | The two mail buttons on SCR-HOME, SCR-SOURCES/mail-read, SCR-SOURCES/mail-setup | 03.1, 21.9 |
| KD-09, CP-05 | A statement made in an AI client: SCR-CLIENT, the entry in SCR-LOG, the list in SCR-ACTIVITY, the changes in SCR-PROPOSALS | 15.2, 16.4, 16.5, 21.3, 21.4 |
| UX-06 | SCR-KNOWLEDGE, SCR-WIKI, SCR-HISTORY, SCR-GRAPH | 18 |
| OP-01 | SCR-HEALTH, SCR-HEALTH-PROFILE; before this step, the health facts that a person reports | 20.1, 20.7, 20.8, 20.17 |
| OP-02 | SCR-EXAM, SCR-HEALTH-INTAKE | 20.2, 20.9 |
| OP-03 | SCR-HEALTH-MEDS, SCR-HEALTH-DUE, SCR-HEALTH-TIMELINE, SCR-RESULT-HISTORY; before this step, what waits on the Health page, tests to follow, topics and kept reports | 20.3, 20.5, 20.10, 20.11, 20.13, 20.16, 20.17 |
| OP-04 | SCR-AMI | 20.12 |
| OP-05 | SCR-VISIT-BRIEF, SCR-HEALTH-CARD, SCR-HEALTH-SUMMARIES | 20.4, 20.6, 20.13 |
| OP-06 | SCR-HEALTH-SYNC | 20.14 |
| OP-07 | SCR-FAMILY and its changes | 20.15 |
| UX-01 | SCR-SETTINGS and the shell | 21.7 |
| UX-02 | SCR-STATS, SCR-RULES | 21.5, 21.6 |
| UX-04 to UX-07 | Charts, widget, languages, Health on every device | 08, 09, 12 |

A block that the mockup titles "design reference" explains states to a reviewer or a developer. It is not part of the product screen.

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
| 1 | All of Aidar, behind the A mark in the header | Your account with Sign out (section 21.12), the 13 services, Morning Brief, Daily Log, Tasks and dates, Proposals, Product and market monitors, Statistics, Sources and coverage, Rules and approvals, Activity and Run Log, Settings, Home Screen widget |
| 1 | Your account, behind the name at the top right of Today | Name, provider, Sign out, Use another account, the choice of scope, Settings (section 21.12) |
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
| Agenda | Agenda tab; section on Today | 1 |
| Tasks, proposals | From the counters on Today, the Agenda tab, and All of Aidar | 1 or 2 |
| Monitors, statistics | Section on Today for monitors; All of Aidar | 0 (scroll) or 2 |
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
| N4 | The tab bar stays visible on every screen except under the evidence sheet and during an upload. No tab is ever disabled, and none is hidden because its area is empty: an empty area explains why. There is one exception. A signed-in person who holds no health right for anybody has no Health tab: four tabs, no gap, no lock and no sentence about it. A hidden tab would otherwise be a hint that S8 forbids. `GET /session` decides it, for the account and not for the chosen scope. Everybody holds the right to their own record, so a new, empty workspace has the tab. | Research Notes R4; for the exception PUB-03 and rules S7 and S8, which are requirements and stand above the guideline |
| N5 | A deep link to a permitted record opens it. A link to a record outside the person's scope shows "Not found" with no hint about what it was. | HUB-01, PUB-03, GRAPH-08 |
| N6 | An outgoing link (mail, drive, airline site, TaxFinanceAI, Balnexa, ChatGPT, Claude) carries no search term and no record content. The link says where it goes and has an external-link mark. | VIS-04, LAUNCH-03 |
| N7 | A tab badge is used only for the union count on Today. No other tab carries a badge. | Research Notes R4, NUM-03 |
| N8 | Search terms never appear in the address bar, in analytics or in shared browser history. | LAUNCH-01 |
| N9 | When access is lost, the restricted context is removed from the screen at once and the unavailable action is explained in one sentence. | HUB-01, SKIP-05 |

### 02.4 Header

| Screen | Header content |
| --- | --- |
| Today | A mark (opens All of Aidar), local date, line 1 "time, zone · Verified hh:mm", line 2 "n of N sources · coverage note", the name with the scope as a button (section 21.12), search field, Dot and Duet links |
| Any other tab root | Title, one sub-line with scope and as-of time, search icon |
| List, detail | Back, title, one or two sub-lines that wrap, search icon |

The header never truncates the as-of time or the coverage note. The sub-lines wrap instead (found in the mockup review, section 23).

## 03 / Today (SCR-HOME)

### 03.1 First viewport at 390 x 844

The order below is fixed. It follows HOME-01 and HOME-02 and the first-viewport list of fixture FX-MORNING-SEED.

| Order | Block | Content | Measured height, px |
| --- | --- | --- | --- |
| 1 | Header band | A mark, date, time and zone, last verified refresh, source coverage, the name with the scope (opens section 21.12), search, Dot, Duet | 164 |
| 2 | Notices | Only when one applies, in this order: an urgent notice (03.7), the offline notice (03.5), the coverage line. The coverage line names the source and says "unknown, not zero". It opens Sources. | 50 |
| 3 | Attention block | Union count as the large figure, then eight counters in a 4 x 2 grid: Overdue, Due today, Waiting, Approvals, Reminders, Agenda, Write-back, Failures | 167 |
| 4 | Lead card | Item 1 of the ordered list: status, Evidence link with its count, title and tag, Why now, Next, one primary and one secondary action | 219 |
| 5 | Next appointment | Time, title, conflict note if any, Prepare | 64 |
| 5a | Mail buttons | Read Outlook, Read Gmail, each with its last reading, and the way to the results. Only for a provider at which the signed-in person owns a mail connection (section 21.9). | 44 |
| 6 | Next actions | Items 2 and 3 of the ordered list. May start below the fold. | Below |
| | Tab bar | Five tabs, 56 px, plus the 34 px bottom safe area | 90 |

Heights are for the seeded morning in comfortable density, English, measured in Chromium at 390 x 844. The bottom of block 5 is at 713 px and the tab bar starts at 753 px. The automated check in `mockups/tools/shots.js` confirms that block 5 ends above the tab bar in 7 scenarios x 3 themes x 3 densities x 2 languages. In the eighth, with an urgent notice, block 5 may run below the tab bar in standard and comfortable density. The notice, the counts and the first decision never do. Block 5a ends above the tab bar too, in compact and standard density. In comfortable density, with an urgent notice and with the notice on the end of Microsoft sign-in it may run below.

VIS-02 says "aim for one viewport for the priority overview" and "never shrink text to force a fit". The design meets it by dropping optional second lines in compact density, never by reducing a font size.

### 03.2 The eight counters and the union

| Counter | In the union | Meaning | Opens |
| --- | --- | --- | --- |
| Overdue | Yes | Past its due time and not resolved | SCR-ATTENTION, bucket Overdue |
| Due today | Yes | Due before local midnight | Bucket Due today |
| Waiting | Yes | Waiting on someone else, with a review date | Bucket Waiting |
| Approvals | Yes | Needs the person's decision | Bucket Approval |
| Failures | Yes | A processing or write-back failure, and each event whose value differs from the one at the provider without an answer (section 16.6), once per event | Bucket Failures |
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
| 7 | What changed | Table: when, change, next action. Two views: since the brief cutoff, since the last visit. The first view shows the first five with the number of all: "5 of 23. Open the Daily Log". A visit ends after more than 30 minutes away, and the second view stays as it is during a visit. When the brief of the day is missing, the block says so. | HOME-03, HOME-06 |
| 8 | Morning Brief | Status of the frozen 06:00 edition and its one-paragraph lead. Opens SCR-BRIEF. | BRIEF-01, BRIEF-02 |
| 9 | Agenda | Today's events as a day strip, then a bar chart of confirmed events for the next seven days with its table | HOME-03 |
| 10 | Tasks and deadlines | Progress as a stacked bar, then deadlines in the next 30 days on a banded timeline with its table | HOME-03, DATE-01 |
| 11 | Mail and intake | Table: source, read policy, state. Names the next Outlook slot and any Gmail gap. | HOME-03, IN-08, MAIL-01 |
| 12 | Health | Three counts only: follow-up due, new result, person in view. Absent, with no placeholder, for a caller without health access. | HOME-03, WID-03 |
| 13 | Inbox | Three counts, Upload and Open Drive Inbox | BOX-01 |
| 14 | Knowledge | Counts of new connections, open suggestions, conflicts, unavailable references; wiki pages changed | GRAPH-09, WIKI-05 |
| 15 | Services | All 13 service summaries: a figure, the next date or latest change, freshness, a direct route | HOME-03, HOME-04, HUB-02 |
| 16 | Daily Log and Watch | Entries today, unfinished items, state of the closing Watch | LOG-01 |
| 17 | News, FX and monitors | Table: monitor, value, change, state or source. Active financial products come first, each with its state against its limit in words. Opens SCR-MONITORS (section 15.3). | HOME-04, DOM-10 |
| 18 | Customise | Reorder, hide, Reset. Offered for sections 7 to 17 only. | VIS-01 |

### 03.5 Refresh

| Event | Behaviour | Requirement |
| --- | --- | --- |
| A verified change arrives while Today is open | A quiet line "2 new since you opened this" appears above the list. Nothing moves under the finger. Tapping the line applies the change. | HOME-06 |
| The app returns to the foreground | It rechecks. If the snapshot is older than its `valid_until`, the counts show as stale until the new snapshot arrives. | HOME-06 |
| Pull to refresh, or the Refresh button in the header menu | Manual refresh. Filters and scroll position are kept. | HOME-06 |
| The device is offline | The last verified copy is shown. It lives in the memory of the open app only and is never stored on the device. The header says "Offline, copy of 07:05". The notice "You are offline. Copy of 07:05, not current." stands on top. Counts are drawn in the stale style. Actions that write are disabled with a reason (section 06.5). | HOME-06, NUM-02, PUB-03 |
| Aidar was closed and is opened again without a connection | There is no copy. The screen says "You are offline. Aidar keeps no private copy on this device. Connect to see your day.", with Try again and the links to ChatGPT and Claude. No number is shown, not a zero and not a dash. | PUB-03, NUM-02 |
| The connection returns | Aidar rechecks and shows the new snapshot. An edit that was open stays in its form. Nothing that was typed is sent by itself. | PUB-03 |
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
| Possibly life-threatening symptom | The person, or a relative with the right to do so, recorded it in Aidar (section 20.16) or confirmed it there. What an assistant reports raises no notice before that. | Same | Same |
| Vehicle safety concern | A safety concern is listed for the vehicle: a confirmed recall or a reported defect | "A safety concern is listed for your vehicle. Stop driving when it is safe, and get qualified help." | The vehicle record in SVC-06 |

| No. | Rule | Requirement |
| --- | --- | --- |
| G1 | The notice is the first block under the header, above the offline notice, the coverage line and the counts. With two or more, vehicle and health notices stand one under the other, the one recorded last first. The time of issue does not decide, because it can be missing. None is replaced by a number. | MED-07, DOM-09 |
| G2 | It cannot be hidden, deferred, reordered, collapsed or swiped away. Opening it does not remove it. | HOME-05 |
| G3 | On Today it carries no value, test, clinic, medicine or condition. A caller without health access gets no notice and no sign that one exists. | HOME-03, PUB-03, NUM-02 |
| G4 | One tap opens the item itself, not a list. | DETAIL-01 |
| G5 | It is one attention item: position 1 in the list, once in the union and once in Due today. The lead card becomes item 2. | NUM-01, NUM-03 |
| G6 | Aidar never raises a result to urgent by its own judgement. The mark and its words come from the source and are attributed to it. A result outside its reference range is not an urgent notice. | MED-07, VISIT-03 |
| G7 | It needs no AI and does not wait for one. It is shown before and without any model answer. | AMI-06, fixture FX-AMI, event AM-9 |
| G8 | Only a person closes it: "I have contacted them", or "Corrected or withdrawn" with the reason. For a vehicle also a dated confirmation from the retailer or manufacturer. No source and no AI closes it. The act, its time and its reason are kept in the history. | DETAIL-02, DOM-09 |
| G10 | A newer complete report that no longer carries the mark changes nothing by itself. The notice stays first and adds "A newer report no longer carries this mark. You decide." A report that says nothing about the mark adds nothing. | MED-07, DETAIL-02 |
| G11 | A revision that repeats the mark replaces the open notice. There is one open notice per record, never two. | NUM-03 |
| G12 | When the source is no longer available, the notice stays. Its words are withheld, and it says "The source is not available", since when, and what the person can do. | MED-07, PUB-03 |
| G13 | Closing a health notice needs the right to read and to write that person's health records. A person who may only read sees the notice without the two closing actions, and with the name of the person who can close it when that is permitted. | FAM-01, PUB-03 |
| G9 | The widget and notifications keep their neutral texts and counts. Aidar does not claim real-time delivery and is not an emergency service. | WID-03, section 13 |

**An item marked urgent that could not be filed.** Sometimes Aidar learns that a source marked an item urgent and cannot establish the person, or the client that read it has no right to health content. No notice can be raised then. Today and the attention list show one line instead.

| Element | Rule | Requirement |
| --- | --- | --- |
| Text | "An item marked urgent could not be filed. Open the original now." | MED-07 |
| Place | Directly after the urgent notices, before the offline notice and the coverage line. It cannot be hidden, deferred or moved. | HOME-05 |
| A later copy without the mark | "An item marked urgent could not be filed. A later copy no longer shows the mark. The earlier copy did." The sheet that closes the line repeats it above the reasons, so that nobody chooses "the source has no urgent mark" after a look at the later copy only. Logged by the architecture track as N72, due before OP-04. | MED-07, AMI-06 |
| What it never says | No person, no topic, no word from the source, no hint that it is about health | PUB-03 |
| Opens | The original at the provider, for the owner of that source | DETAIL-03 |
| Count | One processing failure, and once in the union. Not in Due today and never overdue. | NUM-01, REL-03 |
| More than three from one mailbox | Today shows the three oldest. One further line stands behind them: "3 more items marked urgent in Mail A could not be filed." with the number and the alias of the mailbox. It opens the attention list, which shows every one. Each counts. An urgent notice is never put behind a number. | HOME-05, NUM-01 |
| The sender, for a mail | With "Not urgent" or "The source has no urgent mark", and with "Corrected" on a notice that rests on a mail, the sheet asks: "Should urgent marks of this sender still count?" Yes is chosen at first. No says that later marks of this sender raise nothing, and that Sources can undo it. When 200 senders are on the list, the sheet says so and the line can be closed without it. | MED-07, ACT-06 |
| Who sees it | Only the account that owns the source, also through its own AI client, where the line names no person, no topic and nothing about health. For anyone else there is no line, no count and no hint. | PUB-03 |
| Leaves | When the item is filed with its mark, because the urgent notice then takes its place, or when the owner of the source closes the line with a reason. A note is optional, and the reason can be changed later. An item that is filed without the mark leaves the line where it is, and so does a newer version of it without the mark. A missing mark never settles anything. | ACT-06, MED-07 |
| Six reasons | Handled elsewhere, not urgent, filed by hand, not needed, the source has no urgent mark, not about health. The sheet says what the chosen reason changes. For the first four: "Closing removes the line. The source still marked something as urgent, so a medical review does not say that nothing was marked." For the last two: "Closing removes the line. This item no longer keeps a medical review from saying that nothing was marked." The person then says that the mark was not there or is no matter of health. | ACT-06, AMI-06 |

**Something you said waits for you.** A symptom that the person told an AI client waits for the person's confirmation (section 20.16). While one waits that is severe, or whose severity was not said, Today shows one line to the account that said it. A correction of a recorded symptom that waits counts in the same way (N136). So do a condition and a dose: people report a present complaint as "migraine again" or "I took a painkiller". They count while the person has said that they feel it now, or has not said whether they do.

| Element | Rule | Requirement |
| --- | --- | --- |
| Text | "Something you said waits for you. Open it now." No topic, person or number, and nothing about health | PUB-03, HOME-03 |
| Place | Directly after the urgent notices, before the line for an item that could not be filed, the offline notice and the coverage line. It cannot be hidden, deferred or moved. | MED-07, HOME-05 |
| Opens | The list of what this account said (section 16.4). Its first screen has the safety text, then the line that opens the symptom. The address names no person (N135). | MED-07, PUB-03 |
| Count | None of its own. The waiting item counts under Approvals already. | NUM-01 |
| Leaves | When the person confirmed, linked or rejected it, or, for a condition or a dose, said that they do not feel it now | ACT-06 |

The absence of an urgent notice says nothing by itself. Aidar never writes "No urgent notice" on Today.

The notice itself (SCR-DETAIL/urgent) shows, in this order: prompt medical contact guidance for the person's region, the words of the source in quotation marks, a table with who marked it, on which record, when issued and when recorded, then Open original report, "I have contacted them" and "Corrected or withdrawn". For Canada the guidance names 911 and the nearest emergency department for severe symptoms. For a vehicle it says to stop driving when it is safe and to get qualified help. It gives no diagnosis, medical or mechanical.

FX-URGENT has the counts and the order for the morning of 12 April 2027. The mockup scenario `urgent` is an illustration on 12 February (section 22.1, U8).

## 04 / Attention list (SCR-ATTENTION)

| Element | Rule |
| --- | --- |
| Header | "Needs attention", scope, snapshot time and zone, number of distinct items |
| Filter chips | All, Overdue, Due today, Waiting, Approval, Reminders, Pending write, Failures. Each chip carries its count. One chip is active. A count that is not verified shows a dash (rule S1). |
| Button of an item | It names what it opens, from the field opens of the contract, and never says only "Decide": proposal "Open the proposal", claim "Check the statement", renewal "Compare the offers", amount "Choose the amount", appointment "Look at the appointment", difference "Choose the day" or the field that differs, item "Open the item", file "Sort the file", link "Look at the link", source "Open the source". |
| Count and sort | "5 shown, counted at 08:35" stays visible while scrolling. Sort defaults to risk, then deadline. Other sorts: deadline, age, service. |
| Row | Position number, title, deadline, service, waiting party, bucket tags, status |
| Bucket table | Bucket, count, members by position. The footer row gives the distinct total. |
| Partial coverage | A note says how many items are known and which source is unverified. The list never implies completeness. |
| Urgent notice | Always position 1, whatever the sort or filter. No Defer. Its mark says "Urgent". It never says "Overdue", because an urgent notice is not in the Overdue count. |
| Marked urgent, not filed | Directly after the urgent notices, with the neutral text of section 03.7 and the tag "Failure" |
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
| Correct a record that a person entered (deadline, expense, odometer reading) | The same table and reason. The due date and the reminder are two fields, and moving one never moves the other. A new due date before the reminder brings a warning beside both fields: "The reminder of 18 March comes after the due date of 15 March. Move it too?" It can be saved without moving it. An expense with a linked receipt lets only payer and service change, and says "The receipt decides the amount and the date." | DETAIL-05, DATE-01 |
| Approved changes that carry the old value | A correction of a deadline or an event, and a withdrawal, end every approved change of that record that was not written yet. The answer names each one: "Ended with this correction: Move the calendar entry to 25 March, approved Fri 12 Mar. It was not written." Below it stands the button "Propose the new value". A change that failed or whose outcome is unknown is not ended. It stays in Proposals with "This carries the old value". What a provider already holds stays there until a new proposal is approved. | DETAIL-05, ACT-06, ACT-11 |
| Withdraw a record that a person entered (these three, or an event) | "Withdraw this record? It leaves every list, count and total. This cannot be undone. You can enter it again." A reason is required. The page and its history stay readable with "Withdrawn", the time and the reason. A withdrawn deadline also ends its open reminder, is never shown as completed, and names the approved changes that ended with it. When a receipt or another source supports the record, there is no Withdraw button, and the page says "A document supports this record." | DETAIL-05, LOG-02 |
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
| S10 | A source is current only when each folder class that feeds a count was read. One failed folder makes the counts that depend on it partial. A folder that is read on request feeds no count and is named as such. | IN-08, HOME-01 |
| S11 | "None" appears only as a current statement with its reporter and date (section 20.6). An empty list, a failed read and an unavailable source are never "none". | NUM-02, OPH-12 |
| S12 | "Not checked" is a state of its own. It is used where Aidar made no check, for example interactions between medicines, a recall for the exact vehicle, or a monitor that did not run. | NUM-02 |

### 06.4 States that every list screen has

These hold for each screen of sections 15 to 21, so those sections name only what is particular to them.

| State | What the screen does |
| --- | --- |
| Nothing connected yet | One sentence on what will appear and one action that works without a connection. No zero, no empty table. The wording per screen is in the mockup, scenario `first`. |
| Verified empty | "0" with the time of the check, or one sentence such as "No proposal is waiting. Checked 07:05." |
| Partial | The rows that are known, a "Partial" mark at the head of the block, the name of the missing source and since when |
| Failed to load | The last verified rows in the stale style with their time, and Try again. Without earlier rows: the reason and Try again. |
| Offline | Section 03.5. Reading works from the copy in memory. Every action that writes is disabled and says "Needs a connection". |
| A stored change is newer than the screen | Section 05.2. The refused change is shown beside the current value. |
| No right to see it | SCR-NOT-FOUND for a direct link. The entry to the screen is absent, without a hint (rules S7, S8). |
| More rows than one page | "Show more" with the number left. The count above the list is the full number. |

### 06.5 Actions that write, while offline

| Action | Look and text while offline |
| --- | --- |
| Approve, Reject, Confirm, Decline, Complete, Accept, Correct, Defer, Save, Upload, Run now, Refresh of a record | Dashed border, muted label, not clickable, reachable by keyboard and VoiceOver. Beside it "Needs a connection". |
| Text that the person has typed | Stays in the form while the app is open. It is not sent by itself when the connection returns. The person sends it again. |
| A write whose answer was lost | "Outcome unknown. Check before you try again." No second attempt by itself (PUB-03, ACT-06). |
| Open original, open ChatGPT or Claude | Stay enabled, because another app answers them |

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
| Stacked bar, one row | Parts of a whole: task progress, claims by review state, facts by how they are known, files by outcome, runs by end state | Today, claim review, Knowledge, Intake, Activity, Statistics |
| Bar chart | Events per day for seven days; premium by term and quote | Today, service workspace |
| Banded timeline | Deadlines in the next 30 days | Today |
| Day strip | Events of one day with overlaps | Today, Agenda |
| Line with reference band | One test result over time | Result history |
| Line with a limit | One published value against its limit and close band. The limit is a dashed line with its number, the band a shaded area. | Monitors |
| Horizontal bars | Days until a date, days of supply, items by stage or by outcome. The label stands left, the number right of the bar. | Tasks, Medicines, Due, Activity, Statistics |
| Two-clock chart | What was true against what was known | Two-clock history |
| Heatmap | Activity over five weeks | Daily Log |
| Local map | A case and its sources | Evidence sheet |
| Family tree | People and relationships, with a dashed line for an unknown biological status | Family space |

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

The sources that feed each card (HUB-02). A card names them when one of them is missing. "By you" means a record that the person enters.

| ID | Fed by | When a source is missing, the card says |
| --- | --- | --- |
| SVC-01 | The run receipts and every source of the edition | Which stage is missing, and which source was unverified at the cutoff |
| SVC-02 | Airline, hotel and booking mail; itinerary service; statements of the points programmes; calendar | "Balance as of the last statement" with its date, or "No statement read" |
| SVC-03 | Issuer mail; statements and tax slips filed in the drive; card terms | "Statement of March not seen", never "nothing due" |
| SVC-04 | Insurer mail; the insurance folder of the drive; payment evidence | "Current term payment not verified" |
| SVC-05 | Health Inbox, health records, Apple Health sync | Inside Health only |
| SVC-06 | Vehicle Inbox and receipts; trip records; odometer readings by you; public recall pages of the maker and the regulator | "Odometer reading from 12 Dec 2026. Enter a new one." or "Recall for this vehicle not verified" |
| SVC-07 | Merchant mail; receipts; membership terms | "Return window assumed from the shop's terms" |
| SVC-08 | Provider mail; bills filed in the drive | "No bill for the same month last year" |
| SVC-09 | Filed documents by validity date; mail of government offices | "Expiry date not recorded" with Add |
| SVC-10 | School mail and notices; contacts looked up one at a time | "Child not clear" as a question |
| SVC-11 | Read-only status from Balnexa; the handoff list | "Balnexa not connected. 3 items are ready to hand over." |
| SVC-12 | Read-only status from TaxFinanceAI; contracts, invoices and receipts | "TaxFinanceAI not connected", with the invoices that Aidar itself holds |
| SVC-13 | Every connected drive and its folder classes | The drive and the folder class with its last verified time |

A card for a service with no source says what is missing and offers the one step that would fill it. A total counts only paid and verified rows; a quote, a hold or a transfer is never counted as an expense (fixture FX-FINVEH).

### 14.1 Said by you (SCR-SERVICE/stated)

A person can state a fact for which no document exists. It says "Said by you" wherever it is shown, and it stands in the lists of its service beside the facts that have a document.

| Kind | Fields | Needed | Rule | Requirement |
| --- | --- | --- | --- | --- |
| Points balance | Program, balance, unit, as of; an amount that expires, with its day | The first four | The balance with the latest day is the present one. On the same day the statement of the program comes first. Another unit than before is refused. An expiry gives a reminder. | DOM-01 |
| Membership | Issuer, program, level, fee with currency, renews on | Issuer and program | A renewal gives a dated item | DATE-02 |
| Contact | Name, how the person knows them, birthday, telephone, keep in touch yes or no | Name | Everybody with a similar name is shown. Two people are never merged. | DATE-05 |
| Contract | Party, what, from, to, notice, rate, signed or not | Party | The document stays "missing" until it is there | DOM-04 |
| Invoice that the person issued | To whom, number, date, amount with currency, due, paid or not | To whom, date, amount, currency | "Paid" is what the person said. The invoice stays open until a payment is verified. A bill to pay is a deadline and not this kind. | DOM-04, ACT-05 |
| Vehicle | Make, model, year, a short name | Make and model | No field for an identification number or a plate. A recall stays "not verified". | DOM-02, PUB-04 |
| Purpose of a trip | The trip, the purpose, the class | The trip and the purpose | The person chooses the trip and the class. The class of the app stays beside it. Aidar says nothing about tax. | DOM-02 |

| Rule | Requirement |
| --- | --- |
| A stated fact is in no verified total. Each total names the rows that it leaves out. | NUM-01, STAT-01 |
| When a document arrives, both stand side by side, field by field. The document decides a field that it supports, and that field can then no longer be corrected or withdrawn here. The other fields stay "Said by you". | DETAIL-02, DOM-04 |
| When it is not clear that the document means the same thing, the page asks. Until the answer nothing is overwritten and nothing counts twice. | BOX-04 |
| Before saving, the page shows what is similar in Aidar, as in section 21.1. | BOX-04, NUM-03 |
| An account, card, membership or identification number is kept with at most its last three characters. A longer one is refused and not kept. The number of an invoice that the person issued is shown in full. | PUB-04 |
| A doctor, a clinic and cover for health belong to Health (section 20.17). | PUB-03 |

## 15 / Morning Brief and Daily Log (SCR-BRIEF, SCR-LOG)

### 15.1 Morning Brief

| Element | Rule | Requirement |
| --- | --- | --- |
| Edition | One frozen original per person and local date, cut off at 06:00 local by default. The header names the date, the cutoff and the edition. | BRIEF-01 |
| Sections | Twelve sections in a fixed order in both languages. A section with no content shows its gap. | BRIEF-01 |
| Monitor lines | Section 09 has one line per active monitor in every edition: name, value with unit, change with the date of the previous report, state of each limit in words, source and time. A monitor without a value keeps its line with the reason. | DOM-06, DOM-10 |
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
| Origin | Every entry says where it comes from: entered by the person, reported through a client by name, or a source | LOG-01, ENTRY-03 |

**An entry that an AI client reported.** What a person says in an AI client about something that happened, was decided or was reviewed becomes one entry here (section 21.3). Aidar cannot know that the assistant repeated it correctly, so the entry changes nothing else: no fact, link, open item, deadline, approval, amount, total or count of Today.

| State | Shown at the entry | What the person can do |
| --- | --- | --- |
| Reported | "As reported", the client, "Happened" with the time that the person named, and "Recorded" with the recording time. Without a named time it says "time not said". The one never takes the place of the other. | Confirm, Correct, Withdraw |
| Stated | "Stated by you", with the day of the confirmation and the client that reported it first. It still changes nothing else. | Correct, Withdraw |
| Corrected | The new words, with the link to the entry before | The same |
| Withdrawn | "Withdrawn" with the reason. The entry stays in the log. It is in no count, case timeline, search, answer of an assistant or brief. | Nothing |

Withdraw asks for a reason. It does not hide the words: whoever may see the log can still read the entry there. A saved entry takes the mark of a person's health only when its case is marked, or when Correct moves it into a case that is marked. No action marks a single entry, and no screen promises one (A34). No client can confirm, correct or withdraw. When an event is withdrawn that a calendar already holds, the calendar keeps its entry, and the screen names it. An entry of a case that is marked for a person's health is visible only with health access for that person, also when the case is marked later (LOG-02, PUB-03).

### 15.3 Product and market monitors (SCR-MONITORS)

Opened from Today, from section 09 of the Morning Brief and from All of Aidar. Fixture FX-HOME-0412 is not used here. The cases are `product_monitor_cases` (PM-V1 to PM-V11) and `linked_product_cases` (PM-W1 to PM-W5) of the fixtures file.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Notice | Only when a limit is close or reached: how many of each, then one sentence per limit with the distance. Ends with "This is information. Aidar gives no advice and never trades." | DOM-10 |
| 2 | Financial products | Product; value with unit; change with the date of the previous report; state against the limit with the distance in words. Every active product has a row on every morning. A product with linked instruments shows "Each limit apart" and opens block 3. | DOM-10 |
| 3 | Limits of one product | Limit with side and close band; instrument with its value; distance; state. One row per limit. There is no state for the product as a whole. | DOM-10 |
| 4 | Value against the limit | Line chart with the limit as a dashed line and the close band as a shaded area, then a table: morning, value, change, distance and state. Each morning opens the edition that reported it. | DOM-10, VIS-05 |
| 5 | Terms and values on record | Item, recorded value, source and date. Limit, close band, reference figure and published valuation are four separate rows, each with its own date and verified mark. Open source. Change limit or band opens section 21.6. | DOM-06, DOM-10 |
| 6 | Exchange rates | Pair, rate, change, as of. USD/CAD, USD/CNY, CAD/CNY. A derived rate says so. | DOM-06 |
| 7 | Market indices | Index, close, change, as of. TSX, S&P 500, Nasdaq, Dow, Shanghai, Hang Seng. A closed market shows its last close with that date and no change. | DOM-06 |
| 8 | Other monitors | Monitor, last observation, next check. Cloud capacity is evidence only and orders nothing. | DOM-06 |
| 9 | Lines in the Morning Brief | The line per product as section 09 prints it, with its mark | DOM-10, BRIEF-01 |

The state of one limit is found in this order. The first rule that applies decides. The service computes it; the screen never does. A product for which no limit was agreed has no state: its row shows the value and the change, then "No limit", with no distance and no flag. It is never shown as clear or as unknown.

| Order | Condition | State on screen | Distance | Flag |
| --- | --- | --- | --- | --- |
| 1 | The value is missing or not verified | Unknown, with the reason and the last verified value with its date | A dash | None |
| 2 | The limit is missing or not verified, or its unit differs from the unit of the value | Unknown, "Limit is not known" | A dash | None |
| 3 | The value is at or past the limit | Limit reached | Zero or negative | Reached |
| 4 | The close band is not set or not verified | Close check not set | Shown | None |
| 5 | The distance is within the band, the edge included | Close to the limit | Shown | Close |
| 6 | Otherwise | Clear | Shown | None |

| Rule | Requirement |
| --- | --- |
| For a lower limit the distance is the value minus the limit. For an upper limit it is the limit minus the value. A positive distance always means "not reached". Values are not rounded before the comparison. | DOM-10 |
| Each limit is judged on its own instrument. An instrument that is clear never hides another one that is close, reached or unknown. | DOM-10 |
| The change is against the latest earlier verified value of the same product or instrument and unit that an earlier brief showed. A morning without a verified value does not replace it. Without one the change is a dash. An unverified figure is a lead: shown muted, with its source, and never used in arithmetic. | DOM-10, NUM-02 |
| A missing value is never zero and never the previous value. The row stays and gives the reason: nothing published, source not readable, not checked. | DOM-10, IN-08 |
| A level that the source did not publish is never filled in. | DOM-10 |
| The close band has no default. Until the person sets it, the screen shows the distance and says that the close check is not set. "Limit reached" works without a band. | DOM-10 |
| The flag stays each morning while the condition holds. It adds to no counter on Today, creates no task, no reminder and no proposal, and never suggests to buy, sell or hold. | DOM-10 |
| On Today the section "News, FX and monitors" shows the active products first with value, change and state, then the three rates. | HOME-04, DOM-10 |
| A frozen edition keeps the result it had. A changed limit or band applies from the next edition. | BRIEF-02, RULE-05 |

## 16 / Agenda, tasks and proposals (SCR-AGENDA, SCR-TASKS, SCR-PROPOSALS)

### 16.1 Agenda (SCR-AGENDA)

| Element | Rule | Requirement |
| --- | --- | --- |
| Today | Day strip and table: time, event, calendar, with the snapshot time of the calendar. An overlap is marked on both rows with the overlapping minutes. | ACT-03 |
| Prepare | On a meeting row. Opens the Meeting Brief for that exact occurrence. | MTG-05 |
| Next seven days | Bar chart of confirmed events per day and its table | HOME-03 |
| Waiting on others | Table: item, waiting on, since, next review. A request the person sent opens one waiting item with a review date seven days later. | ACT-02, ACT-08 |
| Open without a date | Listed apart. An item without a due date cannot become overdue; it asks for a date. | ACT-02 |
| Proposed appointment | Shown with a dashed border and the word "Proposed", its source line, and a link to section 16.2 for Confirm, Correct, Decline. It is in no count of events. | ACT-10 |
| Health appointment | Appears in the general Agenda only when the person asked for it in that interaction. | CARE-06 |
| Day not verified | A day that the last readings did not cover says "Day not verified" with the time up to which the calendar was read. A day without entries is called free only when it is verified. | NUM-02, ACT-03 |
| Not seen | An entry that the last complete reading did not hold keeps its place and says "Not seen 08:10", until the calendar says that it is gone. | ACT-03 |
| Not answered, tentative | In the agenda with that word. An overlap counts all the same. A declined or cancelled entry is in no agenda and no conflict. | ACT-03 |
| Whole day | Stands above the hours with its first and last day. | ACT-03 |
| Same appointment twice | An entry with the title and times of another event asks "Is this the same?". Yes joins the two, No keeps both. After No the question does not come back while title and times stay as they are, and the two are shown as overlapping. Nothing is joined by itself. Yes is refused when a person wrote the entry of the calendar, when an open item, a case or a meeting names it, when only one of the two is about health, or when both stand in one calendar: "These two cannot be joined. Withdraw the one that you do not need." | BOX-04 |
| A series | Its listed occurrences. The entry of the whole series stands only while no occurrence of it was listed. | ACT-03 |
| Aidar and the calendar differ | Both values, and the earlier one holds. Opens section 16.6. | ACT-06 |
| Overlap | The row and the next-appointment note on Today name the other entry. An entry that the person may not see makes no overlap and no note. | ACT-03, PUB-03 |
| Tasks and dates | One line with the number of open items and of items due within 30 days. Opens section 16.3. | ACT-03, DATE-01 |

**A calendar that is suddenly empty.** When a reading would end more than ten events, or more than half of at least four, Aidar cancels nothing and asks once: "Calendar • Personal had 12 entries for the next 30 days and now has none." Two answers: "They were removed there" and "The reading is wrong". After the first, what only the calendar knew is cancelled. What a person wrote, or what has an open item or a case, stays and asks by itself (section 16.6). After the second nothing changes, and the calendar is not verified until the next complete reading. Only the person who owns the source sees the question.

### 16.2 Proposals (SCR-PROPOSALS)

One card per proposal, newest decision needed first. Filters: Waiting, Failed, Closed. A card shows its kind, its state, its revision and the source line that led to it.

| Kind | What the card shows | Actions | Requirement |
| --- | --- | --- | --- |
| Calendar or task change | Table: field, now, proposed. Always: day and time in both windows, one occurrence or the series, target calendar or list, notice to other people. | Approve revision n, Correct, Reject | ACT-04, ACT-11 |
| Appointment found in a source | Table: what, when with zone, where, source line, how many more messages name it. "Drops" with the date seven days after it was first seen, only while it was never approved. | Confirm, Correct, Decline | ACT-10 |
| Write-back list | Table: item, kind, waiting since. The revision of the list stands above it. | Approve revision n with the number of items, Leave one out, Reject all. After the approval see "Items of an approved list" | ACT-09, ACT-11 |
| School event for a child | Table: child, event, date, cost, reply by | Confirm, Correct, Decline | ACT-10 |
| Task from a meeting claim | The claim, its locator, owner and date as the person set them | Approve revision n, Correct, Reject | MTG-07 |
| Entry or rule said in an AI client | One line with the number, which opens the list of section 16.4 | There | LOG-02, RULE-01 |

A calendar or task change that was asked for in an AI client is a card of the first kind. It adds when it was said and through which client. A field that the person did not name, such as the calendar, is chosen here before the approval. Section 16.5 has the change of something that exists already.

Above Approve stand the text, the times and the zone that the provider would get, and every entry, proposal and approved change at the same time. When the change would not be written now, one line gives the first reason that holds:

| Reason | Sentence | What the person can do |
| --- | --- | --- |
| no_writer | "No client writes changes." | Name one in Sources |
| client_paused | "The client that writes is paused." | Start it again. The change waits. |
| no_health_right | "The client may not see this private item." | Only a client with both rights for this person writes it |
| target_not_allowed | "Aidar may not write to this calendar." | Allow it in Sources, after its name was read once |
| text_needed | "This became private after the text was written." | Look at the text again. The neutral word stands in its place. After an uncertain attempt Correct is not possible: Close, and a new proposal. |

With the first three reasons the person can approve all the same, and the change waits. With the last two Approve is not possible: the button is off, the sentence says what to do first, and a refusal saves nothing. The proposal stays.

| State | Text | What the person can do |
| --- | --- | --- |
| Awaits you | "Awaits you", with the revision | The three actions |
| Approved, not yet confirmed | "Approved 09:25. Waiting for the read-back." | Withdraw, until a first attempt is reported. It cannot be approved twice. |
| Approved, no connection may write it | "Approved 09:25. No connection may write this yet. Nothing was written." | Withdraw, or open Sources |
| Approved, and a correction waits | "Revision 1 stays in force until you decide." A table: field, approved, corrected. The appointment, its reminder and its open item keep the approved values, with the mark "Correction waits" on each. No drop date. | Approve revision 2, Correct, or Keep revision 1. Keep ends the correction only. The appointment and an unwritten change stay as they were. |
| Confirmed | The time of the read-back at the provider | Open the item |
| Failed | A table of stages: proposed, approved, sent, read back, each with its time and state | Check first, or Cancel change. The check has four answers: nothing written, then "Try again" becomes available; already there, then it is confirmed; different, then a new revision to approve; provider not available, then check later. |
| Outcome unknown | Same table, last row "Outcome unknown" | Check first. No second attempt by itself. |
| Target changed meanwhile | "The entry changed at 10:40. Nothing was written." with the new state beside the proposal | A new revision to approve |
| Rejected, declined, dropped | The reason and one log line. A rejected proposal is not made again from the same evidence. | Open the source |

| Rule | Requirement |
| --- | --- |
| An approval binds exactly one revision. Correct makes a new revision that needs its own approval. An approved revision is never edited. | ACT-11 |
| **A list is one revision.** The button names the revision and the number of items. Leaving one out, or a new item, makes the next revision, and the earlier one stays as it was. The items are then written one after the other, and each reports its own result, table below. One failure does not hide the others. After the approval the list takes no new item. What was left out, what needs a new approval and what is found later form the next list. | ACT-06, ACT-09, ACT-11 |
| **Out of date.** When the record of a change was corrected meanwhile, Approve and Try again are refused with the present value: "The record changed at 10:40. This carries the old value." On a list the refusal names the items. The person leaves them out, or closes the one that failed. The next list has the present value. | ACT-06, NUM-03 |
| A change that a person withdrew is not proposed again for the same version of the record. | ACT-11 |
| Before a write the operator checks owner, current state, both time windows, zone, place, guests and duplicates. A difference stops the write. | ACT-04 |
| A yes in another chat counts only after the person confirms the exact proposal and revision here. | ACT-11 |
| Until it is confirmed, a found appointment is in no list, no count and no reminder. Confirming makes one record, one dated reminder and one open item. | ACT-10 |

| Items of an approved list | Meaning | The person can |
| --- | --- | --- |
| Waiting | Approved, not written yet | Withdraw |
| Written | Read back at the provider | Nothing more to do |
| Already done | The operator found the wanted state before it wrote | Nothing more to do |
| Needs approval | The target changed. The item moves into the next list. | Decide there |
| Blocked | It failed, or it was stopped before the write. The reason stands beside it. | Failed: Check, Close. Stopped: Withdraw, Close. |
| Outcome unknown | Sent, no read back | Check. Close after a check that found nothing written. |
| Withdrawn | The person ended it, or corrected its record | Nothing. Time and person stand beside it. |
| Closed | Ended after a failure | Nothing. Time and person stand beside it. |
| Written late | Ended here, but the provider reported it as written afterwards. It counts as one processing failure. | Check, Close. Undoing it at the provider is a new proposal. |

"Try again" appears only after a check that found nothing written, and never for an ended or an out-of-date item. Each of these buttons names its items. Approve, Correct and Reject concern the whole revision. A single change uses the same words. (ACT-06, ACT-09)

### 16.3 Tasks and dates (SCR-TASKS)

Filters: All dates, Due in 30 days, Overdue, Waiting, Closed. Fixture FX-DATES on 15 March 2027.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Open items | Item with its amount or start; state with priority; next step or next review. One row per obligation. All pending write-backs share one row with their number and the oldest date. | ACT-02, ACT-05, ACT-09 |
| 2 | Days left | Horizontal bars, one per dated item, nearest first. Items due within 30 days in the second series colour with a legend. The table of block 3 carries the same data. | HOME-03, VIS-05 |
| 3 | Dated items | Item with its type; due date; days left; next reminder. An amount stands under the item with its currency. | DATE-01 |
| 4 | A bill that changed | Bars: same month last year, last bill, this bill. Table: against, amount, difference, percent. Marked when the change against the last bill is above the configured share. | DATE-03 |
| 5 | Planning checks | Check, basis, result: travel document against a trip, contact not reached, offer expiry. "A planning check. It is not a ruling on entry to a country." | DOM-01, DATE-02, DATE-05 |
| 6 | Vehicle care | Item, state (overdue, due, due soon, upcoming), basis. An estimate says so. | DOM-03 |

| Case | What the screen shows | Requirement |
| --- | --- | --- |
| Which dated rows are listed | Every row in its lead window, due today or overdue, and every row due within 30 days whatever its lead and status, unless it is done or retired | DATE-01 |
| Status of a dated row | Watching, Reminder, Done, Lapsed, Retired, in these words. A date that passed is never "Done" by itself. | DATE-01 |
| No due date | "No date", "cannot be overdue", action Set a date | ACT-02 |
| Waiting | Named party, start date, next review. After a request that the person sent: seven days later. | ACT-02, ACT-08 |
| Defer reminder | Moves the reminder. The due date stays beside it, unchanged. | ACT-02 |
| Done | Asks for the day and what shows that it is done, or "I confirm it myself". A reply that settles nothing does not close the item. | ACT-05, ACT-08 |
| A recurring row is done | It rolls forward once, and its history stays | DATE-01 |
| Who says that it repeats | "Every 12 months, by the document", or "by you" with the day. A repetition that nobody confirmed says "Says it repeats" with "Confirm the repetition", and until then no next item is made. | DATE-01 |
| A later document names the next date | It joins the waiting next item when issuer, kind and instance are the same. Without a readable number both stay, and the new one says "This may be the same as" with the name of the other. The page says that the waiting one holds the repetition and the new one the amount, so the person knows which to end. | BOX-04, DATE-01 |
| An amount that waits | Two messages name an amount and the order of the two is not known. Table with amount, source and time received: the waiting one first, then every other message that names one. Above it one sentence with the reason. Two buttons that name their amount: "Use 112.90 CAD" and "Keep 118.40 CAD". When the renewal was decided meanwhile, only Keep is left, and without a present amount it reads "Put 112.90 CAD aside". Until the answer the waiting amount is in no total, difference or reminder, and no AI client can choose. The same block stands on the page of any event, above a comparison. Aidar does not guess. The due date and the reminder stay as they are. In Needs attention as "Choose the amount". | NUM-03, DATE-03 |
| A task list | Read at 08:00 and 22:00. What is completed there is done here with the next reading, with the time of the provider. A repeating task that was moved keeps its item and its reminder. Where it is not known what became of an occurrence, the item says so and stays open. | ACT-03, ACT-05 |
| Change at the task provider | A title, a date or a completion that changed there is taken over and stands in What changed. Where the person had set another value, the two differ (section 16.6). The time of the last reading stands under the table. | ACT-03, ACT-05 |
| A due date without a time | Passes at the end of that local day | ACT-02 |

**One open item (SCR-TASKS/item).** The page shows the state, for whom or what it waits and since when, the next look, the due date and the priority. The history has one row per version.

| Step | The person gives | Afterwards | Requirement |
| --- | --- | --- | --- |
| Waiting | On whom or what, since when, next look. Without another day it is seven days later. | It stays in the open lists. It can be waiting and overdue at once. | ACT-02 |
| Priority | High, medium, low or none | It changes the order, never the due date | ACT-02 |
| Done | The day, not in the future, and a note if wanted | The reminder ends. A date that repeats moves to its next period once. | ACT-05, DATE-01 |
| Cancelled | A reason | The reminder ends. It is never called done. | ACT-05 |
| Open again | Nothing | The old due date is back. Its reminder returns only while its day is still ahead. | ACT-05 |

| Case | What the page says | Requirement |
| --- | --- | --- |
| The word of the person is not enough: an invoice that the person issued, vehicle care, pending write-backs, an item that waits for a decision | "Done" is refused and the item names what is missing. The first two can be cancelled, the last two cannot. | ACT-05, ACT-08 |
| A bill that the person paid | "Done" with the day, like every other date. The page says "By your word". It enters no total of payments. | ACT-05 |
| Its only source is out of reach and nobody corrected the item | The type and the date stay, here, in the lists, on Today and in the Daily Log. In place of the words it says "The source is not available". Done, Cancel and Correct stay. | ACT-02 |
| Withdrawn | The page opens from an older line of the Daily Log, says "Withdrawn" with the reason and has no button. | LOG-02 |
| A task at the provider belongs to it | "The task stays open there." The person can ask for a proposal that completes it (section 16.5). | ACT-03, ACT-11 |
| Two values | The value of Aidar and the one of the task list, the earlier date holds, and each has its reminder. Opens section 16.6. | ACT-06 |
| In a case | The case as a field, with "Take it out of the case" and "Another case" | LOG-02 |
| Closed | Done and cancelled items, newest first, each with its day, by whom and with what evidence or reason, and "Open again" | ACT-05 |

### 16.4 Said in an AI client (SCR-PROPOSALS/said)

A person can start an entry in an AI client. Aidar cannot know that the assistant repeated it correctly, so the entry waits here until the person confirms it. The one exception is a new fact, date or open item of a client for which the person switched that on (section 21.11).

| Kind | Fields | Needed for Confirm | Becomes | Requirement |
| --- | --- | --- | --- | --- |
| Deadline or open item | What, type, due date, person, reminder, amount with currency, case | What; the currency when an amount is given. Without a due date it is an open item. | A row in Tasks and dates | DATE-01, ACT-02 |
| Case | What, person or service, since, note | What | A case of the log | LOG-02 |
| Expense | What, date, amount paid, tax, currency, paid by, service, case | What, date, amount, currency | An expense without a receipt, "Seen, but not counted" | DOM-03 |
| Odometer reading | Vehicle, kilometres, date | All three | A reading of that vehicle | DOM-08 |
| Experience | What, person or service, date, note | What | An entry of the log | LOG-02 |
| Points balance, membership, contact, contract, invoice that the person issued, vehicle, purpose of a trip | The fields of section 14.1 | As in section 14.1 | A fact that reads "Said by you" | DETAIL-02, STAT-01 |
| Rule | The words, up to 500 characters; everything, one service or one source | The words and where it applies | A proposed rule (section 21.6) | RULE-01 |
| Change, pause, new start or end of a rule; limit of a monitor | The rule, its words or limit now and new | As in section 16.5 | The next version of the rule | RULE-05 |
| Change of a record, state of an open item | The record, the field now and new | As in section 16.5 | The next version of the record | DETAIL-05, ACT-05 |
| Calendar or task change, task to complete | The fields of section 16.2 | Also the calendar or list, and what section 16.5 names | An approved change, written by the operator | ACT-04, ACT-11 |

Health statements and family history stand on the Health page of the person (section 20.16). This list has one row for them, "Private items", with their number and without a kind or a word. A deadline, a case, an expense, an odometer reading, a rule or a change that concerns someone's health stands there too.

| Block of the page | Content |
| --- | --- |
| Safety text and one line | Only while something of section 03.7 waits: "If this is severe, sudden or getting worse, get medical help now or call your local emergency number. Aidar alerts nobody." Below it "Something you said waits for you. Open it now.", which opens the Health page of the person |
| Waiting for you | Table: what the person said, with its kind and time; what is missing before Confirm. A change opens its own page (section 16.5). |
| One entry | The fields as a table, "Reported through Assistant A", the time, "Not confirmed by you", the revision, and the actions |
| A similar record | Table: field, what you said, what Aidar holds. Link to this record, Save as new, Correct, Reject |

| Rule | Requirement |
| --- | --- |
| When a switch of its kind is on and the entry waits all the same, the card says why: it changes something that Aidar holds, something similar is there, another value is there, it is about health, it has an amount, it says that something is done, is a rule or a calendar request, it repeats, a field is missing, or its kind has no switch. | KNOW-08 |
| Until it is confirmed, an entry is in no list, total, reminder, case, search, answer of an assistant or brief. It counts only under Approvals. A calendar or task change also counts under Write-back, as every other one does. | NUM-01, ACT-10 |
| Only the account that said it sees it, because only that person knows what was said. Another member sees nothing, not even a number. | PUB-03 |
| Confirm waits while a needed field is missing and names it. Aidar never fills it in. A missing field that is not needed is saved as "Not recorded". | NUM-02 |
| No assistant can confirm, correct or reject, and none can offer it. It can bring the person to this page. | ENTRY-01, ACT-11 |
| The person can change the entry in the conversation. That makes the next revision, and Confirm of the earlier one is refused with the new one shown. | ACT-11 |
| A record of the same name stands beside the entry before the person confirms. A case, an open item and a health entry are compared by name whatever their dates, an expense by currency, amount and near date, an odometer reading by vehicle and date. When another one appears meanwhile, nothing is saved, and it is shown. | BOX-04, NUM-03 |
| Link adds what was said to the record and makes no second one. | BOX-04 |
| The confirmed record says "Stated by you, first reported through Assistant A". | DETAIL-02 |
| A rejected entry stays under Closed with its reason. An entry does not expire. | LOG-01 |
| These start only in Aidar: an interaction check, a medical review, a connection, an export, the closure of the account, and every decision on something that waits. | CARE-03, ENTRY-01, ACT-11 |

### 16.5 Changes you asked for (SCR-PROPOSALS/change)

A person can ask an assistant to change something that exists. The page shows the present value beside the new one, and nothing changes before the person confirms. A change of a calendar or a task needs an approval, as in section 16.2.

| Request | What stands on the page | Requirement |
| --- | --- | --- |
| A record or an open item | Table: field, in Aidar now, what the person said, with the version that the change was made from | DETAIL-05 |
| The record changed since then | Three values: when the person said it, now, and what the person said. "Nothing was saved. Look at the present value and decide again." The button names the value and the version that the next revision is made from, which is the one on the page. | NUM-03 |
| A calendar entry | First the event of Aidar to which the entry belongs, then field, now and proposed. The entry is changed only with its reference and the values that the assistant read. When it has other values at the time of writing, nothing is written. | ACT-04 |
| A request that names no record | The same list of up to 20 entries and open items to pick from. Nothing is chosen, and Approve waits. | ACT-04 |
| An entry that nothing in Aidar holds | Events with a similar text or time to choose from, or a new event. An event that the person may not see is never named. No reminder and no open item is made unless the person asks for it. | ACT-10, PUB-03 |
| A task to complete | The date of the occurrence, that the next one stays open, and the open item of Aidar that becomes done with it. A whole series cannot be completed. | ACT-03, ACT-05 |
| A rule | The words in full, now and new, where it applies, and its state. Only the owner can confirm it. For a health rule, whoever has both health rights for that person. | RULE-01, RULE-05 |
| A limit of a monitor | Value, unit and source now and new. "You checked it" is needed from the person. Without it the limit is saved as not verified, and the monitor says "Unknown". | DOM-10, NUM-02 |

| After the approval of a calendar change | Rule | Requirement |
| --- | --- | --- |
| Not yet at the provider | Aidar has the new time at once. Every view of the event says "Not yet at the provider" with the earlier time, until the change is read back. | ACT-04, NUM-02 |
| Withdrawn, or closed after a failure | This ends the writing. Aidar puts nothing back. The approved value stays in Aidar, the calendar keeps its own, and the two then differ. In the same step the person can say which one holds: "Withdraw, and keep Thu 18 Mar", "Withdraw, and keep Fri 19 Mar", or "Withdraw only". Section 16.6. | ACT-06 |
| Written late, after it was ended | Both values stand side by side: the one in the calendar and the one in Aidar. Each button names its value: "Keep Fri 19 Mar", "Keep Thu 18 Mar". Aidar changes the calendar only after a new proposal. | ACT-06, ACT-11 |

### 16.6 Aidar and the calendar differ (SCR-DETAIL/differs)

Aidar never decides by itself which of two values holds. When an event or an open item has another value than the calendar or the task list, this page shows both and asks. It is a part of the page of the record, and it opens from the agenda, the item, Needs attention and the proposal.

| Block | Content | Requirement |
| --- | --- | --- |
| Which one holds? | Table: field, in the calendar with the time of the reading, in Aidar with who wrote it and when. Under it the reminder that belongs to each value. | ACT-06, DETAIL-02 |
| Three answers | Each names its value. "Keep Thu 18 Mar, the calendar" stands first. "Keep Fri 19 Mar, Aidar". "Send Fri 19 Mar to the calendar". | ACT-06, ACT-11 |
| Another value | "Enter another day" corrects the record as in section 05.2 | DETAIL-05 |
| Until the answer | The earlier value holds for Today, the agenda and the lists, and both are shown. Each value has a reminder of its own. The event counts once under Failures until its last day has passed. | NUM-01, NUM-03 |

| Answer | In Aidar | At the provider |
| --- | --- | --- |
| The calendar | The next version has its value. The reminder and the open item follow. | Nothing |
| Aidar | Its value stays. Both stand on this page until one of them changes. | Nothing |
| Send | Its value stays with "Not yet at the provider" | A new proposal, written after the approval |

| State | When | Shown |
| --- | --- | --- |
| On the way | An approved change carries exactly this value and has not ended | "Not yet at the provider". No question, and not in Failures. |
| Open | Every other case | Both values and the question |
| Answered | The person kept the value of Aidar | "You kept Fri 19 Mar on 13 Mar." On this page only, in no count. A later change at the provider asks again. |

| Case | Rule |
| --- | --- |
| Nothing was read at the provider yet, or the entry is not there | "Value before the change" with its day stands in the place of the value of the calendar. It is never called read. |
| The entry was deleted there | "No longer in the calendar", with the time of the reading. There is no value of the calendar to keep, so the first button reads "Use the value before the change, Wed 10 Mar". The appointment is cancelled by it only when that value is a cancellation. Who wants it cancelled says so on the page of the record. |
| Aidar was asked to make the entry, and it is not there | Keeping the calendar withdraws the appointment with its reminder and its item. |
| The person changed nothing and the calendar moved it | No question. Aidar follows, and What changed has a line. |
| A repeating entry or task went on to a later date | "It is not known what became of 12 Mar." Only the value of Aidar can be kept. |
| Written late | The same question with the values changed over. |
| The values changed since the page was opened | Nothing is saved, and the present difference is shown. |

1. An answer covers every field that differs on the page.
2. The same answers stand inside Withdraw and Close (section 16.5). There a third choice leaves the question open.
3. Only the person answers, signed in to Aidar. No assistant can.

### 16.7 Close a case (SCR-DETAIL/case)

The page of a case lists its entries with their part: timeline, decision, obstacle, fix or open question. The part gives an entry its place and changes nothing else.

| Step | The person gives | Afterwards | Requirement |
| --- | --- | --- | --- |
| Close | The day, not before the start and not in the future. The result: reached, partly, not reached or given up. The outcome in own words. All three are needed, and nothing is chosen at the start. | The case is closed. Every open item of the case stands on the page before, with its state and its date. **Closing ends none of them.** They stay in their lists with their reminders. | LOG-02, ACT-05 |
| Correct | Another day, result or outcome | The earlier version stays in the history | DETAIL-05 |
| Reopen | Nothing | The case is open. Result and outcome leave the page and stay in the history. | LOG-02 |

| Case | Rule |
| --- | --- |
| An open item appeared meanwhile | Nothing is saved. The list is shown again with the new item. |
| The last open item is done | The case stays open. Only a person closes it. |
| A late letter | It joins the closed case with its own date, and Reopen is offered. |
| The same thing happens again | A new case, because a closed one is never continued by itself. |
| Asked for in an AI client | It waits in section 16.5 with the open items and the result. |
| The outcome | It is what the person says. It is no verified fact and no evidence. |

**What the case taught.** A block of the same page, directly below the result and the outcome and above the entries. It is there when the case is closed, and as long as an experience stands on it. An open case that never had one shows no block. It is another thing than a log entry of kind experience.

| Element | Rule | Requirement |
| --- | --- | --- |
| Offered after the closing | The page of the closed case shows "What did this case teach?" with Add and Not now. Not now saves nothing and asks no more. | KNOW-07 |
| Offered later | The button "Add what it taught" stands in the block as long as the case is closed and has no active experience. After the result "given up" neither is offered, because there is no outcome to learn from. | KNOW-07 |
| The person gives | How it was done, how long things took, what to do again or not, what to watch for, each in own words. At least one of the four. Beside "How long things took" stand the dates of the entries. Aidar computes nothing into the field. | KNOW-07 |
| Also, when wanted | Up to ten reminders for the next time, each with words and a date or none, and the day on which to check it again. The form says before saving what each one becomes: "More than 30 days ahead: a reminder. Otherwise: an open item." A past date is refused at its field. | KNOW-07, DATE-01 |
| Shown | The parts that were given, the reminders with their dates, the check day, and "As you said it". A part that was not given is left out. Without a check day: "No day to check it again. The monthly review lists it." | KNOW-07 |
| Change | Every part, on the same form with the present text. "A changed reminder moves or ends only what is still open." The earlier version stays in the history. | DETAIL-05 |
| Withdraw | With a reason. "Its open reminders end and its open items are cancelled. What was done stays done." Afterwards a new one can be added when the case is closed. | ACT-05 |

| The case | What the block says and offers |
| --- | --- |
| Corrected | After saving: "You changed how this case ended. Is what it taught still right?" Keep it as it is, Change, Withdraw. Keep it as it is writes nothing. The result "given up" withdraws nothing by itself. |
| Open again | "The case was opened again. This comes from the earlier closing." Change and Withdraw. The line stays until the next closing. |
| Closed again | The question of a corrected case, in place of "What did this case teach?". The line is gone with the closing, whatever the person answers. |
| Withdrawn | "The case was withdrawn." Withdraw only |

There is no button to confirm. An experience is what the person says, and it stands until the person changes or withdraws it.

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
| Four answers | Every claim offers Accept, Correct, Defer and Reject, one claim at a time. | MTG-03, MTG-07 |
| Correct | Opens the text, the owner and the date for editing. The words of the note stay beside the correction. Saving accepts the corrected claim and records that the person changed it. | MTG-07, DETAIL-05 |
| Defer | Asks for a review date, seven days later by default. The claim stays pending, leaves Today and its counts until that date and is in no list of tasks. The meeting still lists it with that date. Undo is offered. | MTG-07, ACT-02 |
| Reject | Asks for no reason and offers one. The claim is not proposed again from the same note revision. Undo is offered on the same screen. | MTG-07 |
| Accepted claim | No Undo, because it is already part of what Aidar knew at that time. The card offers Correct. Both versions stay in the history. | MTG-07, TKG-01 |
| Action claim | Accept as mine, Correct, Defer, Reject. No owner or date is invented. A pending action is shown once on Today and is not a task. | MTG-03, MTG-07 |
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

### 18.4 Graph (SCR-GRAPH)

Fixture FX-RENEWAL, Monday 12 April 08:35. It is reached from the Knowledge tab and from the evidence sheet. The map is never the only form.

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Search and filters | Find a record to put in the centre. Filters: source, type, date, person, state of the evidence. | GRAPH-06 |
| 2 | The record in the centre | Breadcrumb of the way here, then the map: one step around the record. A solid line is a confirmed link, a dashed line a suggested or a disputed one. A disputed link carries its half-filled mark. A tap puts another record in the centre. | GRAPH-06 |
| 3 | The same links as a list | Record with its source; link with the reason; state. The number of links stands above it. Confirmed links come first, then suggested, then disputed. | GRAPH-06, VIS-05 |
| 4 | Links by source | Source, confirmed, suggested, disputed, with a total | VIS-05 |
| 5 | Suggested link | The question in one sentence, what speaks for it and against it. Not related, Confirm the link. | GRAPH-07 |
| 6 | One link, opened | The link read from both ends ("renews", "renewed by"), why, since when, its evidence. Open the case, Change the type, Unlink. | GRAPH-05, GRAPH-07 |
| 7 | How two records are connected | Table of steps: from, link, to. Confirmed links only, the shortest way, at most four links. | GRAPH-06 |

| Rule | Requirement |
| --- | --- |
| A link is stored once and counted once, whichever end it is read from. | GRAPH-05 |
| "Not related" holds after a refresh, a new file name and a rebuild. Clearly new evidence may ask again, and then shows the earlier answer. | GRAPH-07 |
| A decision names the version of the link that the person saw. When it changed meanwhile, both are shown and nothing is saved. | GRAPH-07, NUM-03 |
| Changing a link never changes a file. | GRAPH-07 |
| A disputed link is a link that nobody confirmed and that has evidence against it. It stands after the suggestions, has a number of its own, and is never a step of a way. The list says "Disputed" and never "Suggested". | GRAPH-05, GRAPH-07 |
| A confirmed link stays confirmed when evidence against it arrives, until a person decides. It reads "Confirmed, with evidence against it", counts as confirmed and stays a step of a way. Opened, it shows both sides. | GRAPH-05, GRAPH-07 |
| The state of a link comes from what this person may see. When the evidence against it is hidden from them, the link looks like any suggestion or any confirmed link: no mark, number, order or text differs. | GRAPH-08, PUB-03 |
| A rejected link is in no list and no number. The filter "State: rejected" shows it, with the earlier answer: the decision, the date, who made it, and the reason when one was given. Unlink asks whether the link ended on a date or was never true. | GRAPH-07 |
| When no way is found the screen says "No way found between these two records", with the limit when one was reached. It never says that they are not connected, and never that a suggestion would help. | GRAPH-06, GRAPH-08 |
| A record that the person may no longer see leaves no node, link, count, gap or notice. | GRAPH-08 |
| With more than eight neighbours the map shows eight, chosen by confirmed before suggested and then by date. The list shows all, with the number. | GRAPH-06 |
| A source that is not verified now keeps its links, each with "not verified since" and the time. | HOME-01 |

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
| Said, not confirmed | The number of statements from an AI client that wait for this account, with the way to them (section 20.16). While something of section 03.7 waits, the block begins with "If this is severe, sudden or getting worse, call 911 or go to the nearest emergency department now. Aidar alerts nobody.", in the words for the person's region. "Record something urgent" is always on the page. | MED-07, LOG-02 |
| Sync status | Apple Health: last verified upload, missed slots. A missed slot stays on record even after its data arrives. | AHL-03, fixture FX-AHL |
| Health records | Table of areas with record counts and latest date: Profile, Emergency card, Timeline, Examinations, Medicines, Due and follow-up, Expenses, Intake, Summaries, Medical review, Apple Health, Family space | MED-05 |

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

**Tests you follow.** Table: test, number of results, followed or not. The tests of the standard set are always followed and have no End. The person can add any test that has a result here, or a name of their own, and can end only what was added. A name that Aidar does not know is kept as it was written, with "No result is linked to this name", and is never matched by itself. An assistant can ask for this (section 20.16). (MED-06)

| Two results of one test on one day | Rule | Requirement |
| --- | --- | --- |
| In the table | Both rows stay, each with its time, laboratory, report revision and flag | MED-06 |
| On the chart | One point per test and day in each series. The table marks the chosen row "Shown on the chart" with the reason, for example "Latest collection of the day" or "Final report before preliminary". | MED-06 |
| Order of the choice | A final or corrected report before a preliminary one; then the latest collection time; then the latest report revision. When these are equal for two or more rows, no point is drawn, the day shows "Two results, no choice made" and the person may choose. | MED-06, NUM-02 |
| Another choice | "Show this one instead" on the row. It changes the chart in this view only, and no record. | MED-06, DETAIL-05 |
| Results in conflict | Each such row carries "In conflict". A row in conflict is not chosen while the day has another one. The only row of a day stands for the day, also in conflict, and its point carries the mark "In conflict" in the chart and in the table. When a day has two or more rows and every one is in conflict, no point is drawn and the day says "Two results, in conflict". No average is computed. | MED-06 |
| Another unit or method | Never the same series, so there is nothing to choose | MED-06 |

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

A section can be recorded and still have a gap. The gap is then written beside the entries, as section 20.7 says under "What stands beside the entries". The number of statements that wait stands there too (section 20.16), also in print.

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

### 20.5 Timeline and expenses

Both are reached from Health home.

**Health timeline (SCR-HEALTH-TIMELINE).** Fixture FX-EXAM on 12 February 2027. Dated events, newest first, grouped by year (MED-05). Above the years stands a bar chart of the events by kind. Kinds without an entry are named as "Not recorded", with "That does not mean there were none."

| Element | Rule | Requirement |
| --- | --- | --- |
| Columns | Date; event with its kind; institution; state (corrected, incomplete, prescribed only, ordered) | MED-05 |
| Kinds, as filter chips | Visit, examination, report, imaging, prescription, procedure or stay, vaccine, order, dental, vision | MED-05 |
| Other filters | Institution, period, body region | MED-05 |
| Date precision | As recorded: day, month or year. An event with a month only stands at the end of that month, one with a year only at the end of that year, and says "2021, day not recorded". One without a date stands below the last year. | MED-01 |
| A row | Opens the examination, the visit or the record. A report outside the reference says how many rows, as the laboratory flagged them. | EXAM-01 |
| Body region | The filter names how many events have no region: "3 events. 4 more have no body region recorded." A filtered list never passes for a complete one. | MED-05, NUM-02 |
| Head line | As-of date, and whether a text was written by an AI: yes, no or not known. "No" stands only when it is known for every row in view. Rows from the earlier systems are "not known". | MED-05 |

**Health expenses (SCR-HEALTH-EXPENSES).** Fixture FX-HEALTH-CALC, block `health_expenses`, with three invoices, three claims and three benefits (CARE-03).

| Order | Block | Columns and content |
| --- | --- | --- |
| 1 | Figures | Outstanding per currency, and approved but not paid yet. One currency each. A row without a certain amount is left out of the sum, and a line under the figures says how many and of which kind. |
| 2 | Invoices | Invoice with provider and service date; discounted amount; received; outstanding. Opens the calculation: amount, discount, discounted amount, provider receipts, write-offs, outstanding. |
| 3 | Who paid what | Per invoice: you to the provider, the insurer to the provider, the insurer to you |
| 4 | Claims | How many are not fully paid and, apart from them, how many wait for a decision. Then: claim with plan, day sent, earlier claim and claimed amount; approved; paid; state. Below: the words of the insurer. |
| 5 | Benefits | Cover, limit, used, left, period. Below it, how many covers have no figure for what is left. |
| 6 | Tax selection | What the person chose per invoice and for which payment year. Use for tax asks for the payment year and saves the choice with its date. Aidar decides nothing. |

| Rule | Requirement |
| --- | --- |
| Outstanding is the discounted invoice minus provider receipts minus write-offs. An invoice is counted once, whatever number of papers mention it. When the amount is missing or a payment cannot be placed, it is a dash with the reason, never zero. The sentence that compares it with what is approved takes only the claims of that invoice. | CARE-03, NUM-02 |
| A refund of the provider lowers the provider receipts, also when it goes to the patient. So it raises the outstanding amount. | CARE-03, NUM-02 |
| What the insurer pays to the patient stands apart from provider receipts, as "Paid back to you". It never lowers the outstanding amount. | CARE-03 |
| Service year and payment year are two columns in the opened row. An approval is not a payment. | CARE-03 |
| The state of a claim is one of seven, computed by Aidar, in the table below. The insurer's own words stand beside it and never take its place. | CARE-03, NUM-02 |
| A claim sent on to a second plan is a row of its own and names the first one. The claimed amount stands on every claim, also on one without a decision. | CARE-03 |
| A payment of the insurer that names the invoice and no claim is listed below the claims and assigned to none. Until it is placed, each claim of that invoice that its own payments do not settle in full reads "Paid amount not certain". | CARE-03, NUM-02 |
| "Used" is only what the insurer states, with its date. "Left" needs a limit and a stated use, and holds for that date: a claim decided later does not change it. When the claims in Aidar add up to another amount than the insurer states, the statement stands. Without one of them it reads "Not recorded", never the full limit. | CARE-03, NUM-02 |
| A tax choice reads Use with its payment year, Do not use, or Not chosen. Aidar fills in none and suggests no amount. | CARE-03 |
| The expenses are visible in Health only. No total of them enters Statistics or a service card. | AHL-04, PUB-03 |

| State of a claim | When | Approved | Paid |
| --- | --- | --- | --- |
| Waiting for a decision | No approved amount and no day of a decision. Not counted as "not fully paid". | A dash, never zero | What was paid |
| Decided, amount not recorded | A day of a decision and no amount | A dash | What was paid |
| Nothing approved | The approved amount is zero | 0.00 | What was paid |
| Paid amount not certain | A payment has another currency, no amount, or cannot be placed. The reason is given, and nothing is shown as still to be paid. | The amount | A dash |
| Not paid yet | Approved, and nothing is paid | The amount | 0.00 |
| Not fully paid | Less is paid than approved | The amount | The amount |
| Paid | The approved amount is paid | The amount | The amount |

### 20.6 Emergency card (SCR-HEALTH-CARD)

Every field is always present, in Chinese and English side by side. The states are those of section 20.4 and "No current value" of section 20.7.

| Field, English | Field, Chinese | Content |
| --- | --- | --- |
| Name and date of birth | 姓名和出生日期 | As recorded in the profile. When only the year, or the year and the month, is recorded, the card shows that part and says "1980, day not recorded". Nothing is filled in. |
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
| "None" appears only as a statement with its reporter and date, for example "None known, stated by the person, 10 Feb 2027", and only while the statement is current: it is newer than every entry without a current value, and no entry of the field has lost its source. If an entry lost its source, the field says "No current value", whatever the dates. | OPH-12, OPH-13 |
| A source of the field is not available: "Not available", with the reason and since when. | NUM-02, OPH-12 |
| States add up. The order recorded, recorded as none, no current value, not available, not recorded only decides which one comes first. Every other one that is also true follows in the same field, as section 20.7 says under "What stands beside the entries". A field that lists one allergy and has a second one without a current value shows both facts. A statement that waits adds its number (section 20.16), on the printed card too. | OPH-12, OPH-13 |
| A fact that the person reported says so, with the date: "Reported by you, 13 Mar 2027 · 本人报告". A blood type says "Reported, not confirmed by a laboratory". When a laboratory has another one, both stand with "In conflict", and Aidar does not choose. | OPH-12, MED-05 |
| A reported implant or condition ends "None known" for its field. | OPH-12, OPH-13 |
| A drug name keeps its original term beside the translation. | CARE-01, rule L6 |
| No health-card or other government number is kept or shown. Type and issuer only. | PUB-04, PUB-06 |
| A field whose latest record was withdrawn follows section 20.7. | OPH-13 |
| Print and Save PDF carry the print time and every line about a gap. Nothing is shared by itself. | VISIT-04, PUB-03 |

### 20.7 The current value of a health record

| Case | What every Health screen, the Visit Brief and the emergency card show | Requirement |
| --- | --- | --- |
| The latest version is valid | That version | OPH-13 |
| The latest version was withdrawn, was entered in error, was replaced by a different record, or comes from a source that is no longer authorized | "No current value". The earlier version is not shown again as current, not in a table, a trend, a count or a brief. For an allergy, a medicine, a condition or an implant the line gives the number of such records and the reason, and not the name, because the name is the withdrawn content. | OPH-13 |
| The latest version has an uncertain reading or is in conflict | It stays current and carries that state | OPH-13, MED-01 |
| History | Every version, with what happened to it, for a person with the right to see it | OPH-13 |

Aidar takes the latest version first and tests it afterwards. It never looks for the latest version that passes the test, because that would bring a withdrawn value back. This differs from facts outside Health, where a withdrawn correction lets the earlier fact stand again (section 18.2, TKG-06).

**What stands beside the entries.** A list with entries can still be incomplete, and "recorded" never means complete. These lines are added to the first state of a field, a section or a part. They never replace it and it never hides them.

| Also true | Line, English | Line, Chinese | Requirement |
| --- | --- | --- | --- |
| Other entries have no current value | "1 more entry has no current value: its source is no longer authorized." One line for each reason, with its number. | "另有 1 条记录无当前有效值：其来源不再获授权。" | OPH-12, OPH-13 |
| A source is not available | "Not available: Clinic portal, since Wed 10 Feb. Entries may be missing." One line for each source. | "暂时无法读取：诊所门户，自 2 月 10 日（周三）起。可能缺少记录。" | OPH-12, NUM-02 |

| Rule | Requirement |
| --- | --- |
| The lines stand on the emergency card, in the Visit Brief, in the profile, on Medicines, in every summary and in the medical review, on the screen and in every printed or saved copy. | OPH-12, VISIT-04 |
| They also stand beside "None, stated by" and beside "No current value". | OPH-12 |
| The number of current entries never includes entries without a current value. The two numbers are always shown apart. | OPH-13, NUM-02 |
| The name of an entry without a current value is not shown for an allergy, a medicine, a condition or an implant, as above. | OPH-13 |
| A section that the person left out says "Left out" and nothing more. | VISIT-02 |
| Only the person's own records are counted here. An entry that another family member withdrew leaves no trace (section 20.15). | FAM-02 |

### 20.8 Health profile (SCR-HEALTH-PROFILE)

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Eleven parts | Part; number of current records; latest date; state. Parts in this order: personal details, allergies, problems and history, medicines, procedures and stays, vaccines, providers and cover, key results, family history, due items, open questions. All eleven are always listed. | MED-05 |
| 2 | One part, opened | Table of its records: what, value with date, reporter and source, state. Below it "Earlier versions" with every version and what happened to it. | MED-05, OPH-13 |
| 3 | Open question | One question at a time, the reason, and what answers it | OPH-12 |
| 4 | Actions | Emergency card, Reported by you (section 20.17), Correct a record | DETAIL-05, CARE-01 |

| Part | Columns of its table |
| --- | --- |
| Personal details | Field, value, date, source. No government number. |
| Allergies | Substance, reaction, date, who said it |
| Problems and history | Condition, since, clinician, state |
| Medicines | Opens section 20.10 |
| Procedures and stays | What, date, place, performed or planned |
| Vaccines | Vaccine, date, dose number, source |
| Providers and cover | Name, role or policy, from and to, contact |
| Key results | Test, previous, latest, reference (section 20.1) |
| Family history | Only summary facts that the person may see, with a link to section 20.15 |
| Due items | Opens section 20.11 |
| Open questions | Question, asked on, what it blocks |

| State of a part | Text | Rule |
| --- | --- | --- |
| Recorded | The number and the latest date. When it applies, below it: "1 without a current value" with the reason, and "Not available" with the source and since when. | Only current records count. The other lines are always added (section 20.7). |
| Not recorded | "Not recorded". Under the table: "Not recorded does not mean none." | Never zero, never "None" |
| Refresh needed | "Refresh needed", with the date of the newer record | The part was built before its newest record |
| No current value | "No current value", the number of records and the reason | For allergies, medicines, conditions and implants the name is not shown, because it is the withdrawn content |
| Partial | What is missing, for example "Cover missing" | MED-05 |
| Reported by you | The value with "Reported by you". It counts as recorded, and no clinician or laboratory stands behind it. | Section 20.17 |

Beside each state stands the number of statements that wait for this part, when there are any (section 20.16). The state itself does not change.

### 20.9 Intake (SCR-HEALTH-INTAKE)

Fixture FX-OPH-INTAKE, ten files.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Result of the last run | First line: what sources marked as urgent, as the table below says. Then a stacked bar of the files by outcome with its legend, then a table: added, changed, numbers. "Originals changed: 0." | OPH-05, OPH-12 |
| 2 | Questions | File, question, kind. Answer, or Will not fix with a reason. An issue never blocks other files. | OPH-04, OPH-06 |
| 3 | Files | File with its number; pages read of pages in total; outcome; what happened | OPH-04, OPH-06 |
| 4 | Record check | Check, result. Five checks: folders readable, every Inbox file registered, unfinished files, issues that wait, views built from the newest records. Full check adds rows per table, rows entered twice, and rows whose source no registry lists. | OPH-09 |
| 5 | Actions | Upload a report, Check the Inbox now, Full check | OPH-02, OPH-09 |

| Outcome | Shown when | What the row says |
| --- | --- | --- |
| Done | All pages were read and read back | What was recorded, with page numbers |
| Duplicate | The same file is already registered | The number of the first file. No new record. |
| Another person | The document names another patient | "Nothing recorded here. The file stays where it is." No name of that person. |
| On hold | The person or the date is not clear | The question that would release it |
| Partial | Some pages or readings failed | Which pages, and how many readings are uncertain |
| Error | Reading failed | What failed. The other files go on. |
| Skipped | Not a health file, or a file with sign-in details | Why. A file with sign-in details is not opened and not copied. |
| In progress | More pages than one run can read | The page after which the next run goes on |

| First line of the result | Shown when |
| --- | --- |
| The urgent findings, each with the words of its source | A source marked at least one. The line about unread files below follows when it applies. |
| "No urgent finding was marked by a source." | Only when every page of every file of the run was read, no reading is uncertain, and every configured folder could be read |
| "No urgent mark in the pages read. 3 files are not fully read, 1 was not opened." | In every other case without a finding. Partial, on hold, error and in progress count as not fully read. A folder that could not be read is named too. A number that a run did not report says "not known", never 0. |

An urgent mark on an unread page is unknown, not absent. A file of another person and a file that is not a health file are not counted here. A file that was held back unopened is counted, because nobody knows what it holds (OPH-04, OPH-12).

The next run starts with files that are in progress and never reads a finished file again. A changed file is a revision of the first one: changed values become new versions, and nothing is recorded twice (OPH-02, OPH-13).

### 20.10 Medicines (SCR-HEALTH-MEDS)

Fixture FX-HEALTH-CALC, cases MD-1 to MD-4.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Filters | Current, Stopped, No current value, each with its number | OPH-13 |
| 2 | Three facts, kept apart | Medicine with strength; prescribed (date); dispensed (date, quantity); in use (daily use, who said so, date). A missing fact says "Not recorded". | MED-03 |
| 3 | Days of supply left | Horizontal bars, then a table: medicine, runs out, computed from. A bar without all three inputs is replaced by "No estimate". | MED-03, NUM-02 |
| 4 | Reactions and interactions | Topic, state. "Not checked" when no check was made. A check that somebody made shows who, on what date, with which source and edition, and which medicines it covers. Its state is not checked, checked, outdated or incomplete, and the table below says what stands beside each. The one who checked is a pharmacist, a clinician or a named source, never an assistant. Never "no interaction". Aidar makes no check itself. | MED-03, AMI-10 |
| 5 | One medicine, opened | Form, route, instruction as written, duration, every dated fact with its source, conflicting accounts side by side | MED-03 |
| 6 | Actions | Record what I take (medicine, amount, times a day, since when), Record a stop (date, who decided, reason if the person gives one), Record one dose, Doses you reported (section 20.17) | MED-03, DETAIL-05 |

| Interaction check | What the person reads |
| --- | --- |
| Not checked | "Not checked". When an attempt failed, "No check was completed" and the date of the attempt stand below it. |
| Checked, outcome mentions | The words of the source with the medicines they name, who checked, the date and the edition |
| Checked, outcome no mention | "The source named none on this date", with who checked, the date and the edition. This is the only case with this sentence. |
| Outdated | "Outdated", with the reason: each medicine started, changed, prescribed or dispensed since, by name and with that fact, or that the list of medicines is not complete. It does not say what the source did not name. |
| Incomplete | "Incomplete", with the medicines not covered. It does not say what the source did not name. |

A failed attempt is no state. After a completed check it stands below that check, which keeps its own state. A medicine without a record of use is named beside the state: "Use not recorded: Tablet C." A mention stays visible in every state, with its date. A missing, failed, outdated or incomplete check never reads as a check that found nothing (AT-44).

The stopped list has four columns: medicine, stopped on, who said so, source. The run-out date is the dispensing date plus the quantity divided by the daily use. It is labelled "Computed by Aidar from recorded facts. It is not a dose instruction." A prescription never counts as use. A list of current medicines with a gap says so directly under the table (section 20.7), and so does one for which a statement waits (section 20.16).

### 20.11 Due and follow-up (SCR-HEALTH-DUE)

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Next 90 days | Horizontal bars with the days until each item, nearest first. An approximate date says "about". | CARE-02, VIS-05 |
| 2 | Due items | Item with its kind; date; where the date comes from. A computed date says so and names its basis. | CARE-02 |
| 3 | Appointments | Appointment; before; now, with the message that changed it. An unchanged appointment has one row without "before". | CARE-02 |
| 4 | Orders | Order; ordered; booked; performed. A stage without evidence says "No record". | CARE-02 |
| 5 | Actions | Add to my calendar, Prepare a Visit Brief | CARE-06, VISIT-01 |

| Rule | Requirement |
| --- | --- |
| A health appointment, order or follow-up reaches an external calendar or task list only when the person asks for it here, one item at a time. The entry says "Appointment" and nothing more, unless the person chooses another text. | CARE-06 |
| The proposal holds no place, clinic, doctor or test. Only a connection that may read this person's health can write it. When there is none, the screen says so at once and the approved entry waits (section 16.2). | CARE-06, PUB-03 |
| A date that has passed closes the slot only. It is no proof that the person was there. | ACT-10 |
| An item without a date asks for one and is never overdue. | ACT-02 |
| On Today only the number appears. | HOME-03 |

### 20.12 Medical review (SCR-AMI)

Fixture FX-AMI, events AM-1 to AM-10. Two profiles: "Records and education" is on. "Clinical decision support" is off until its approvals exist, and says so.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Emergency line | "Not for emergencies." with the guidance for the person's region. Always the first block. When a source marked something urgent, that notice stands above it with the words of the source. | AMI-06, MED-07 |
| 2 | Before you start | Person, date range, newest verified time, data up to. Then a table: source, used, why. Exclusions are named with their reason. | AMI-01 |
| 3 | Choose a mode | Mode, state, what it does. Facts only; one assistant; two assistants, apart. A mode that is not permitted stays visible with its reason. | AMI-03, AMI-04 |
| 4 | Consent for an assistant | Before anything leaves Aidar: what is sent, to which assistant, under which subscription. Send, or Cancel. Asked each time. | AMI-04 |
| 5 | The review | Revision, state, twelve sections in fixed order | AMI-02, AMI-05 |
| 6 | Actions | Print, Run again, Earlier reviews (table: date, mode, state, revision) | AMI-05 |

| No. | Section | Form | When it has no content |
| --- | --- | --- | --- |
| 1 | Summary | Counts: results, reports, outside the reference, not performed, marked urgent by a source; how many reports were read in full | Never empty |
| 2 | New evidence | Table: result, before, now, status. Each row names report and revision. | "Nothing new since" with the date, under the rule on negative sentences below |
| 3 | Outside the reference | Table: test, value, range, flag by. "A laboratory flag is not a measure of severity." | "No result was flagged by a laboratory" with the number of results read, under the rule on negative sentences below |
| 4 | Over time | Line chart and table per test, one unit and method each | Table only, with the reason |
| 5 | US and Canadian guidance | Two columns, never merged: date, population, strength, where they differ | "Not available", no guidance reviewed |
| 6 | Comparison with a population | Study, population, years, why it fits | "Not available", and why a study was refused |
| 7 | Related conditions | Table: condition, who says it, evidence. An idea of an assistant is labelled "AI, hypothesis". | "Not recorded" |
| 8 | Medicines | Table: fact, state. Prescribed, dispensed and used apart. | "Not recorded" |
| 9 | Possible explanations | Only in "Clinical decision support" | "Withheld", with the approval that is missing |
| 10 | Further tests | Existing orders with their source. Suggested tests only in "Clinical decision support". | "No order recorded" |
| 11 | Talking with your doctor | Recorded plan, link to the question sheet (section 20.13) | "No plan recorded" |
| 12 | Evidence | Table: section, source, state. Each opens the exact row and revision. | Never empty |

| State of a review | Text and behaviour | Event |
| --- | --- | --- |
| Prepared | The facts are ready. No assistant was asked. | AM-1 |
| Awaiting assistant | Sent with the person's approval. The facts stay readable. Cancel is offered. | AM-2 |
| Partial | One of two answers arrived, or a section is held because it cites something outside the review. The held section says so and shows no text of it. | AM-3, AM-6 |
| Returned | All answers arrived. Their sources are not checked yet. | AM-4 |
| Sources verified | Every claim points to a row of this review. "This is not a clinical validation, also when two assistants agree." | AM-5 |
| Superseded | A newer or corrected report arrived. The affected sections are named and a new revision is linked. | AM-7 |
| Blocked | Access ended or a source was withdrawn. No section is shown. | AM-8 |
| Cancelled | The person stopped it. An answer that arrives later is not shown. | AM-2 |

| Rule | Requirement |
| --- | --- |
| The facts-only review is built in Aidar at once and needs no AI. | AMI-04, AMI-06 |
| Every section is always present. "Not available", "Not recorded", "Withheld" and "Pending" are four different words. None of them means normal. | AMI-06 |
| Negative sentences, such as "No source marked anything as urgent", "No result was flagged" and "Nothing new", are printed only when every report of the review was read in full and every source was available. Otherwise the sentence is limited to what was read and names the rest: "No urgent mark in the pages read. 1 of 3 reports is not fully read." A report for which this is not known counts as not fully read and says "not known". | AMI-06, OPH-04, OPH-12 |
| The unlimited sentence "No source marked anything as urgent" also needs that no urgent notice of the person is open, that none of a report in this review was closed with "I have contacted them", and that filing is complete. | AMI-06, MED-07 |
| **Then and now.** A review keeps the figures of the time at which it was made. The sentence is printed only when it was true then and is true now. When only one of the two holds, the reason of the other one stands in its place, with "since this review was made" for a reason that came later. The figures of the review are never replaced: the present ones stand beside them when they differ. | AMI-05, AMI-06 |
| The table below gives the words for each reason. Several reasons stand together. | AMI-06, MED-07 |
| Files of the person in Intake that are not fully read or not opened are listed under "Before you start" as not used, with their number. | AMI-01, OPH-04 |
| With two assistants each gets the same data apart. A table then shows: topic, assistant 1, assistant 2, agreement. Agreement is no validation. One answer is never called a dual review. | AMI-03 |
| The words of the clinician, the person, the family summary, a computed value, guidance and an AI hypothesis are always told apart by a label. | AMI-10 |
| No prescription, no change of treatment, no advice to leave out a test, no invented percentile, risk or confidence value. | AMI-08, AMI-10 |
| Nothing is shared, ordered, written to a calendar or changed in the records by a review. | AMI-05 |
| Family summaries are used only in a mode that permits them. Wellness data stays apart. | AMI-02, AHL-04 |

The event numbers name the cases of the fixture. The mockup shows the state Prepared.

| Why the unlimited sentence is missing | Words |
| --- | --- |
| A report was not read in full | "1 of 3 reports is not fully read." |
| Files were not read or not opened | "3 files are not fully read, 1 was not opened." |
| A folder could not be read | The folder by its alias, the reason and since when |
| An urgent notice of this person is open | The notice stands first (order 1). The sentence is left out. |
| Filing is not complete | "Filing of new items is not complete." Nothing more: no number, no source, no owner, no time and no link. The reason can come from the source of another member. It also stays after a line was closed without filing its item, or when its item was filed without the mark (section 03.7). |
| An urgent notice for a report of this review was handled | "A source marked something as urgent. You recorded contact on 11 February." The notice keeps its words and opens from here. |

### 20.13 Summaries, topics and question sheet (SCR-HEALTH-SUMMARIES)

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Thirteen kinds | Kind, what it holds, state with date: topic, overview of topics, one disease area, examinations, medicines, dental care, vision, care team, open orders, source index, summary for a doctor, dated health report, combined review | CARE-01 |
| 2 | One summary, opened | Head: cutoff, sources read of sources in total, what is uncertain, what is missing. Then its sections. Each statement carries one of five voices. | CARE-01, AMI-10 |
| 3 | A topic | "A tracking topic, not a diagnosis." Table: who says it, statement. Refresh, Merge with another, Stop this topic, Open the topic. | CARE-05 |
| 4 | Question sheet | "Prepared by AI", the context in two or three sentences, a table of five to eight questions. Edit, version in the language of the visit, Print. | CARE-04 |

| Element | Rule | Requirement |
| --- | --- | --- |
| States of a summary | Not made; Ready with its date; Newer data, when a record is newer than the cutoff; Failed, with the reason | CARE-01 |
| Five voices | Source record; clinician; the person or a relative; AI interpretation, always labelled; public knowledge. A voice without a statement says so. | AMI-10, MED-07 |
| The same subject again | Uses the existing topic. Merging keeps both histories. A stopped topic stays readable. | CARE-05 |
| Dated report | The original never changes. A new report is a new date. | CARE-01, OPH-11 |
| Question sheet | No diagnosis, prescription or advice. Available when clinical decision support is off. Never part of the Visit Brief. The person's edits stay when it is refreshed. | CARE-04 |
| Translation | Says that it is a translation. The original medical term stays beside it. | CARE-01, PUB-01 |

**The page of a topic (SCR-HEALTH-SUMMARIES/topic).**

| Block | Content and rule | Requirement |
| --- | --- | --- |
| Head | "A tracking topic, not a diagnosis. It is on no emergency card and in no Visit Brief." | CARE-05 |
| Records | Table: record, present value, what changed since the last edition. The values are always the present ones. Add a record, Take one out. | CARE-05, NUM-02 |
| What an assistant wrote | Each text says "Reading of an assistant" or "Public medical knowledge", who wrote it and when, and the records or the public source on which it rests. At most 20 texts of 500 characters. The person can remove each one. | AMI-10, MED-07 |
| A text whose record lost its source | "Withheld", without the text. When a record was only corrected, the text stays with "The value was corrected after this was written." | OPH-13 |
| A new edition that waits | Table: part, present edition, new one. Confirm, Read both, Reject. It is refused when another edition was saved meanwhile. | ACT-11 |
| Start, merge, stop, start again | A topic with a similar title, in any state, is shown first. Merging keeps both histories. No refresh starts a stopped topic again. | CARE-05 |

**Kept reports (SCR-HEALTH-SUMMARIES/report).** A dated report, a summary, a translation and a combined review are kept as editions.

| Block | Content and rule | Requirement |
| --- | --- | --- |
| Editions | Table: edition with its language, as of, what it covers. An edition is never changed. It is no source and no evidence. One is written only when the person keeps it. | CARE-01, OPH-11 |
| What changed since the one before | Bars and a table: added, changed, no longer current. Aidar computes it. An assistant sends no such figure. | NUM-01, OPH-11 |
| Covered and missing | Table: part, state on that day | NUM-02 |
| Values of that day | Table: record, in the edition, today. What was withdrawn, forgotten or lost its source is withheld in old editions too. What was marked as wrong stays with that mark. | OPH-13, PUB-03 |
| Translation | Table: original, translation with the original term, value. "Partly translated" when a part is missing. No value of a record comes from a translation. | CARE-01, PUB-01 |
| After an important report | A line offers a new edition. It never writes one by itself. | CARE-01 |
| Two things with a similar name | A combined review is a kept report over all records. The medical review (section 20.12) has twelve fixed sections and starts only in Aidar. | AMI-01 |

### 20.14 Apple Health sync (SCR-HEALTH-SYNC)

Fixture FX-AHL.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Notice | Last verified upload, overdue slot, and whether its data arrived later | AHL-03 |
| 2 | Three figures | Slots verified of slots due; last verified upload; next slot | AHL-03 |
| 3 | Uploads this week | Day, then one column per chosen time. Verified, Missed, Not yet due. A missed slot stays "Missed" after its data arrived. | AHL-03 |
| 4 | What is uploaded | Type; latest value with unit; day; source. A type without a value says why: unknown, not available on this device, not permitted. A measured zero is "0". | AHL-01, AHL-03 |
| 5 | Steps per day | Bars and a table: day, what was read, what is shown. Phone and watch are never added. A correction at the source keeps its history. | AHL-04, VIS-05 |
| 6 | This iPhone | Paired since, purpose, where the data goes, where it never goes. Change types or times, End pairing. | AHL-01, AHL-04 |
| 7 | Pair a new iPhone | Five steps, below | AHL-01, AHL-02 |

| Step of pairing | Screen |
| --- | --- |
| 1 Types | Switches per type, all off at first |
| 2 Times | One or two local times |
| 3 What is sent | Fields, purpose, how long it is kept, where it goes. Continue, or Cancel. |
| 4 Install | The Shortcut template and the setup guide, with the iPhone's own automation steps |
| 5 Code | The pairing code, shown once, to scan or copy. "You cannot see it again. Make a new one if you lose it." Then "Waiting for the first upload". |

| Case | Behaviour | Requirement |
| --- | --- | --- |
| Run now on this iPhone | Recorded as manual. It fills a gap and is no proof of a scheduled run. | AHL-02, REL-05 |
| An empty read | "Unknown". Nothing is deleted. | AHL-04 |
| The phone is lost or replaced | End pairing stops uploads at once. The question what happens to the stored values is asked apart: Keep, or Delete. | AHL-04 |
| Upload refused | "The last upload was refused at 21:00" with the reason in plain words and one step | AHL-03 |
| Not an iPhone | The page explains that pairing starts on an iPhone. The status stays readable. | AHL-01 |

Always at the end: "A scheduled synchronization. It is no continuous monitoring and no emergency service." (AHL-02).

### 20.15 Family space (SCR-FAMILY)

Fixture FX-FAMILY. Views: Tree, By condition, By member.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | People and relationships | Tree drawing with dashed lines for an unknown biological status, then a table: from, relationship with its status, to | FAM-02, FAM-03 |
| 2 | Shared history | Condition; person; since (age or year, as precise as stated); who said it and who entered it. "By condition" and "By member" sort the same rows. | FAM-02, FAM-03 |
| 3 | Same person twice | Step, who, result. Both people stay in the list until a person confirms the merge that was asked for. | FAM-03 |
| 4 | Who can do what | Person, right in this space, private health records | FAM-01 |
| 5 | Never in this space | One sentence: originals, source links, contact details, reference numbers, expenses, items marked as not for sharing | FAM-02 |
| 6 | Actions | Add an entry (person, condition, since, how sure, who says it), Withdraw my entry, Change the family record, Change log, Keep a topic out | FAM-03, FAM-04 |

| Case | Behaviour | Requirement |
| --- | --- | --- |
| A withdrawn or revoked entry | Gone from every view and count, without a trace here. The change log of the person who withdrew it keeps the act. | FAM-02, FAM-03 |
| A correction of another member's entry | A new version with the name of the writer. The earlier one stays in the change log. | FAM-03 |
| Access ends | The next opening answers "Not found". No name, count or preview remains. | FAM-03, PUB-03 |
| Unknown biological status | The word "unknown". No genetic conclusion is drawn. | FAM-03 |
| Access rights | They come from the shared folder at the provider. Aidar has no invitation of its own and gives nothing because of a family name. | FAM-01 |

**Change the family record (SCR-FAMILY/change).** The person needs the editor role in the space. The same changes can be asked for in an AI client and then wait (section 20.16).

| Change | What the page shows and asks | Requirement |
| --- | --- | --- |
| Add a relative | Name or alias, kind, birth and death as far as known. People with a similar name in the space stand beside it. A new relative gets no account, no invitation and no access. | FAM-02, FAM-03 |
| Add a relationship | From, relationship, to. "Biological relationship" is unknown until the person says it. | FAM-03 |
| Two rows of one person | Which one remains and which one is marked. Both rows stay with their conditions, and the page of the remaining one shows both. The mark can be taken back. Two people who each have records of their own in Aidar cannot be merged. The refusal names neither. | FAM-03, PUB-03 |
| A condition of a relative | The present conditions of that relative stand beside it. "The same one" closes the item and writes nothing in the shared record. | FAM-02, NUM-03 |
| Kept out by you | Table: topic, state, since when. The list is in the health record of the person and never in the space. When a topic is kept out, what this account added on it earlier is listed, and the person withdraws or leaves each one. The page says: "Another editor who writes what they know themselves is not stopped, and learns nothing of your list." | FAM-02, PUB-03 |
| A condition that matches the list by name | The page asks "Add it to the family record all the same?", whatever was answered before. Without a yes nothing is written. | FAM-02 |

### 20.16 Said, not confirmed, and the urgent entry (SCR-HEALTH/said, SCR-HEALTH/urgent-entry)

What a person tells an AI client about someone's health waits on the Health page of that person. The rules of section 16.4 hold. The person who confirms needs the right to read and to write that person's health records at that time.

| Order | Block | Content | Requirement |
| --- | --- | --- | --- |
| 1 | Guidance | "If this is severe, sudden or getting worse, call 911 or go to the nearest emergency department now. Aidar alerts nobody." In the words for the person's region, whenever a symptom, a condition or a dose waits. | MED-07 |
| 2 | A symptom that is severe | The words of the person. "Record it as urgent" opens the urgent entry with these words. | MED-07 |
| 3 | A symptom without an answer | "Is it severe or getting worse now?" Yes opens the urgent entry. No allows Confirm. Without an answer it cannot be confirmed. | MED-07, NUM-02 |
| 4 | A condition or a dose that is felt now, or without an answer | "Do you feel it at this moment?" No allows Confirm. Yes opens the urgent entry with these words, or changes them to a symptom with the question of block 3. For a dose Aidar offers to keep the dose as well. | MED-07, NUM-02 |
| 5 | Also waiting | Table: what was said, what is missing. Each one is confirmed alone. | LOG-02 |

| Kind | Fields | Before the person confirms | Requirement |
| --- | --- | --- | --- |
| Symptom | Own words, since when, severe or getting worse | The last one is always needed. How a symptom is now, also that it got worse, is a new symptom and never a correction. | MED-04, MED-07 |
| Home measurement | What, value, unit, time, device or method | As in section 21.1 | MED-04 |
| Medicine in use | Medicine, amount, times a day, since when | The medicines in use now stand beside it | MED-03 |
| Medicine stopped | Record, or the name; stopped on; decided by; reason | When only a name was given, the person chooses the record. The present state stands beside the new one. Aidar advises no stop. | MED-03 |
| Allergy | Substance, reaction, since when | The allergies in Aidar now stand beside it | MED-05 |
| Vaccine | Vaccine as named, date as precise as said, dose number, place | It reads as told by the person and never as a certificate | MED-05 |
| Emergency contact | Name, relation, telephone | The contacts in Aidar now stand beside it. It gives that person no access and sends nothing. | CARE-01 |
| Condition | Own words, since when, body site, over or not; whether it is felt now | "Do you feel it at this moment?" It is never called a diagnosis, also when the person says that a doctor said it. | MED-05, MED-07 |
| Dose taken | Medicine, amount, time; whether something is felt now | The same question. It starts no medicine and stops none. | MED-03, MED-07 |
| Procedure or stay; implant or device; blood type or height; doctor, clinic or pharmacy; cover; diet, exercise or sleep | As in section 20.17 | What Aidar holds of the same kind stands beside it | MED-05, CARE-01 |
| A request about the records | A test to follow or to end; start, change, merge, stop or start again a topic, or a new edition of its page; questions for a visit; the answer to an intake question; a tax choice; a report to keep | The present state stands beside it. The person gives the choice that is missing. | CARE-01, CARE-03 to CARE-05, OPH-12 |
| Change of the family record | As in section 20.15 | The family space, and who is meant | FAM-02, FAM-03 |
| Correction | Record, changed fields, or that the record is wrong | The present value stands beside the new one. A correction of a symptom also needs "severe or getting worse", and with yes it raises the notice. | DETAIL-05, OPH-13 |
| Family history | Relative, condition in the person's words, age or date, how sure | The family space, the relative and the question below are needed. It goes to the shared family record, with the name of the person who told it. | FAM-02, FAM-03 |

The current list stands beside a medicine, an allergy and an emergency contact because Aidar compares names. It does not know a second name of the same medicine.

**Family history.** The person needs the editor role in the chosen space. The relative is chosen from the family record. Nobody is matched by name, and no member is added in passing. For every entry the screen asks: "Is it about mental, sexual or reproductive health, HIV or another sexually transmitted infection, substance use, or a topic that you keep out of the family record?" After Yes it asks once more whether it shall be added all the same. Without the answers nothing is written. The word of the assistant is no answer. Once the relative is chosen, the conditions of that relative in the family record stand beside the entry, so that one condition is not entered twice (FAM-02, FAM-03).

**What stands beside each part.** An allergy that waits is in no list, and the list could say that nothing is known. The profile, the emergency card, Medicines and the Visit Brief therefore show "1 statement waits" beside the state of the part, on the screen and in print, to the account that said it. "Not recorded", "None known" and "None recorded" never stand without that number while it is above zero (OPH-12, MED-05).

**Record something urgent (SCR-HEALTH/urgent-entry).** It opens from Health, from a symptom, a condition or a dose that waits, and from the fixed address that every AI client gives with one of these. The drawing shows it as an AI client opens it: nobody is chosen, and nothing that waits is shown. A second part shows the page after the choice.

| Order | Content | Requirement |
| --- | --- | --- |
| 1 | "Get medical help first." with the number for the region, and "Aidar alerts nobody." It stands above everything and needs no answer. | MED-07 |
| 2 | Whom it is about. Only people whose health records this account may write. From an AI client nobody is chosen at the start, and nothing that waits is shown until then. "Record as urgent" is off until a person is chosen and the words are written. | PUB-03, FAM-01 |
| 3 | What this account said already about that person and still has waiting: "Use these words" or "It is something else". An open notice of that person with its time: "It is the same" opens it and makes no second one. Notices that were recorded since the words were said stand there too, closed ones included, also when the page was opened from a waiting symptom (N131). | NUM-03 |
| 4 | The words, since when, who tells it. "Record as urgent", "It is not severe". | MED-07 |

| Rule | Requirement |
| --- | --- |
| One symptom gives one notice. Recording it with the words that wait ends the waiting item in the same step. | NUM-03 |
| **A record without a choice is never refused.** Help does not wait for a question. The answer then names what may be the same, and a symptom that still waits finds the new notice when the person confirms it. | MED-07 |
| Confirming a waiting symptom does ask, when a notice of that person is open or was recorded since the symptom was said: "The same" links the two, "Something else" makes a second notice. | NUM-03 |
| When the waiting item changed meanwhile, the words are recorded as an entry of their own. | MED-07 |
| Without a session the page shows "If this is severe, sudden or getting worse, get medical help now. Aidar alerts nobody." above the sign-in buttons and says nothing else. | MED-07, PUB-03 |
| Without a connection the guidance stays, and "You are offline. Nothing can be recorded now." stands below it. Both buttons are off. When saving fails, the words stay on the page. | MED-07 |
| Nothing is raised before the person confirms. Aidar judges no symptom and never says that one is harmless. | MED-07, VISIT-03 |

### 20.17 Reported by you (SCR-HEALTH-PROFILE/reported)

The health facts that the person entered or confirmed, without a source document. The page begins with the guidance of section 20.16. A fact that waits stands above the table.

| Kind | Fields | Stands in | Rule | Requirement |
| --- | --- | --- | --- | --- |
| Condition | Own words, since when, body site, over or not | Problems and history | Never a diagnosis. Its clinical state says "Not recorded" until a source sets it. | MED-05 |
| Procedure or stay | What, date or from and to, place | Procedures and stays | A date is as precise as it was said | MED-05 |
| Implant or device | Name, kind, implanted on, removed on, place | Emergency card, with the mark | It ends "None known" | CARE-01 |
| Blood type | Value, as of | Personal details, emergency card | "Reported, not confirmed by a laboratory". A different laboratory result stands beside it, in conflict. | OPH-12 |
| Height | Value, unit, as of | Personal details | No health-card or other government number can be entered here | PUB-04 |
| Doctor, clinic or pharmacy | Name, role, speciality, telephone, main doctor or not | Providers and cover | One main doctor. A new one ends the mark of the other, who stays in the list. | MED-05 |
| Cover | Insurer, plan, from, to, currency, order | Providers and cover | No policy or card number. A limit or a benefit comes only from a document. | CARE-03, PUB-04 |
| Dose taken | Medicine, amount, day and time | Medicines, Doses you reported | It changes no list of medicines. A day without a row means that nothing was reported, not that nothing was taken. | MED-03, NUM-02 |
| Diet, exercise, sleep | Own words, date, amount and unit | Habits you reported | Never added to the values of Apple Health and never compared with them | MED-04 |

A record is corrected or marked as wrong with its history, as everywhere (DETAIL-05). The question "Do you feel it at this moment?" stands in the sheet for a condition and a dose too (MED-07).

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

**A question about a file.** A person can name a file to an assistant, and the file can lie in no folder that has a destination. Then nobody reads it. The Inbox shows it as a private item, "Needs your answer", with the name, who named it and when.

| Question or choice | Rule | Requirement |
| --- | --- | --- |
| Whose is it? | The people of the workspace. Nobody is chosen at the start. | PUB-03, BOX-01 |
| Does it concern health? | Yes or no. Yes needs both health rights for that person. The file then belongs to the health records of that person and is in no other view. | PUB-03, FAM-01 |
| Let it be read | Only after both answers. The file stays where it is. | BOX-01 |
| Do not read it | Ends the item. Nothing was read. | BOX-05 |
| Who can answer | Only a person in Aidar, never an assistant. An assistant that names the file gets only the address of this question until then. | ENTRY-01 |

**Upload and its reasons.** When a file cannot be taken, the button is off and one sentence says why: the provider of the folder does not answer; no client has proven yet that it can store a file there; the folder was stopped; the source is paused; the client has no right for the health records of this person. A file that is already chosen stays chosen.

**A file that nobody sorted** is seen only by the person whose source it is. No other member sees the file, its name or a number.

**Add a record.** A sheet of one screen. The first field is the kind, and only the fields of that kind follow.

| Kind | Fields | Where it goes | Requirement |
| --- | --- | --- | --- |
| Event, decision, review, case or experience | What; when (day, or day and time); person or service; note | Daily Log, and the case that was chosen. A decision entered here is a log entry and changes no fact in Knowledge. | LOG-02 |
| Date or deadline | What; due date; person it is about; reminder; amount with currency | Tasks and dates | DATE-01 |
| Expense | What; date; amount paid; tax; currency; paid by whom; service | The service. "No receipt" until one is linked. Until then it is in no total and stands under "Seen, but not counted" with its own sum. The sheet says so before saving. | DOM-03, STAT-01 |
| Odometer reading | Vehicle; reading in kilometres; date, not in the future | Vehicle care. A reading that contradicts an earlier or a later one is marked "In conflict", and so is the other one. | DOM-08 |
| Points balance, membership, contact, contract, invoice that you issued, vehicle, purpose of a trip | The fields of section 14.1 | The service, as "Said by you" | DETAIL-02, STAT-01 |
| Symptom, only in Health | In the person's own words; since when; "Is it severe or getting worse now?" | Health. With "yes" the emergency guidance is shown at once, and the urgent entry of section 20.16 opens with these words. | MED-04, MED-07 |
| Home measurement, only in Health | What; value; unit; time; device or method | Health, labelled as measured at home | MED-04 |
| Medicine I take, only in Health | Medicine; amount; times a day; since when | Medicines, as "in use, by you" | MED-03 |
| Allergy, only in Health | Substance; reaction; since when | Allergies, as told by the person | MED-05 |
| Vaccine, only in Health | Vaccine as named; date; dose number; place | Vaccines, as told by the person, never as a certificate | MED-05 |
| Emergency contact, only in Health | Name; relation; telephone | The emergency card. No access, and nothing is sent. | CARE-01 |
| Condition, procedure or stay, implant, blood type or height, doctor or clinic, cover, dose taken, diet, exercise or sleep, only in Health | The fields of section 20.17. For a condition and a dose also "Do you feel it at this moment?" | The part of the profile that section 20.17 names, as "Reported by you" | MED-05, MED-07 |

| Rule | Requirement |
| --- | --- |
| Every record says who entered it and when. "By you" is the source, and a file can be linked now or later. | DETAIL-02 |
| Outside Health the sheet says above Save who can see the entry, and offers "This is about someone's health" with the person. The entry is then private to that person's health records. An entry in a case that is marked for a person's health gets the same mark. Two different persons are refused: "This case is about another person. Nothing was saved." | PUB-03, FAM-01 |
| No field is filled in from a guess. An empty field is saved as "Not recorded". | NUM-02 |
| When a similar record exists, the sheet shows it before saving: "Looks like the same item. Link to it, or save as new." A similar record that appears in the meantime is shown first, and nothing is saved before the person has seen it. For a medicine, an allergy and an emergency contact the current list stands beside the fields (section 20.16). | BOX-04, NUM-03 |
| Save, or Cancel. Leaving with text asks once. The record can be corrected later with its history. | DETAIL-05 |
| Nothing goes to a calendar or a task list. The saved record offers "Propose to my calendar" (section 16.2) for an event and for an open deadline, a deadline also to a task list. The person chooses the calendar, and the card of the proposal then waits for the approval. It is not offered for a case, for a day that has passed, or when the entry is there already. | ACT-11 |
| A field that names a vehicle, a contract, a case or a trip opens a list: open ones first, the newest first, with the date and the state, and a search word above it. A closed case can be chosen and says so. When there are more than 50, the list says "More are not shown. Search for a word." | DETAIL-02, BOX-04 |

### 21.2 Sources and coverage (SCR-SOURCES)

| Block | Content | Requirement |
| --- | --- | --- |
| Notice | A disconnected source with Reconnect and "What is affected" | SCOPE-02 |
| Connected sources | Table: source alias and scope; use (knowledge, Inbox, mail, calendar, health only); verified through | SCOPE-02, IN-02 |
| State per folder class | Table: source and folder class; read how often; verified through; open failures. Classes: inbox, sent, junk, drafts, archive, calendar, drive Inbox, drive knowledge folders. A source is current only when each class that is read on a schedule or on events is current. A class that is read on request says "In no count". | IN-08, IN-02, SCOPE-02 |
| Per source | Alias, provider, state, Include in knowledge switch, allowed folders, exclusions, Inbox destination, last scan, backlog, errors; Pause, Disconnect | SCOPE-02 |
| Connected, never read | Sources with knowledge off and no Inbox. Stated plainly. | SCOPE-04 |
| Scope preview | Built from the folder choices without scanning a drive | SCOPE-03 |
| Exclusions | Personal Vault cannot be switched on. A denied folder wins over an included child. | SKIP-01, SKIP-03 |
| Mail | Gmail: push only, coverage unverified when a notification is missed. Outlook: fifteen hourly slots, the last verified slot and the next check. | MAIL-01 to MAIL-06, fixture FX-MAIL |
| Mail buttons on Today | Table: each button, the task it wakes with the client whose name the results carry, and whether it is set up. "Aidar has no right to either mailbox." Setup opens section 21.9. | MAIL-07 |
| Calendars and task lists | Table: the name as it was read, how often it is read, and the switch "Changes go here". The switch is off at the start and can be set only after a first complete reading, so the person sees by the name which one it is. One calendar of an account can have it, and any number of task lists. Another one says "One calendar only". When the client reads another calendar than the one that was meant, nothing of it is stored and the row says so. Below: every member who may see the area Life sees these entries, and the calendar of an employer is connected only on purpose. | ACT-03, ACT-04, SCOPE-02 |
| What counts at once | A way to section 21.11 below the list of clients | KNOW-08 |
| External AI clients | Table: client with its address and last use; how many areas it reads and writes, since when; health per person, "Not included" when none. The name carries no mark. A client whose address is not checked says "Not checked", and a program on the device says "A program on this device". A client opens its areas in the words of section 21.8. One button per client takes the access away as a whole, effective from its next request. "For less, take it away and allow the client again." First use: "None. A client appears here after it asked and you allowed it." | ENTRY-01, SCOPE-02 |

**What the row of a folder or a mail source can say** (rows A-77, A-78 and A-91 of the architecture track).

| Case | Shown | The person can |
| --- | --- | --- |
| A folder inside a folder is excluded | "Left out by" with the name of the folder that decides. The denied one wins. | Open that folder |
| A folder that the last listing did not name | "Not listed since" with the time. Nothing of it is called deleted. | Look at the drive, or take the folder out |
| A file in a place that is not allowed | One question with the place. "Allow this place" or "Leave it out". | Answer |
| An exclusion ends | The folder is read again from that time on. What was left out before does not come back by itself. | Start a new reading |
| A sender whose urgent marks do not count | Table: sender domain, since when | Let the marks count again |
| Older mail after a lost position | "Moved older mail may be missing since" with the time | Nothing. It is a limit and no error. |

**Who does the daily work.** One client writes for each kind of work, so that nothing is written twice (ENTRY-02, ENTRY-03).

| Work | Function | When nobody does it |
| --- | --- | --- |
| Each new mail, Gmail | mail_event | "New Gmail does not arrive in Aidar." |
| Hourly mail, Outlook | mail_slot | "New Outlook mail does not arrive in Aidar." |
| Morning Brief | morning_brief | "No brief is written." |
| Mail on request, the two buttons on Today | mail_request | "A press starts nothing and says so." |
| Approved changes to calendar, tasks and files | effects | "What you approve is not carried out. It waits." |

The table has the work, the client that does it and since when, and the other connected clients that could do it. "Change who does it" opens one kind of work with three answers: this client, another one that could do it, or nobody. When another device changed it meanwhile, both are shown and nothing is saved.

1. Only the person changes it. No client can.
2. A new client takes each kind of work that nobody does and that it is allowed to do, unless the person left it open. A client that is connected already never takes it by itself. Mail on request is the exception: only the setup of the mail buttons names its client (section 21.9).
3. When the access of the client ends, nobody does the work until the person names one or allows a new client. The question after "Take away" names the work that stops.
4. A change of the client changes no coverage. What the earlier client left unfinished stays shown as unfinished.

### 21.3 Sign-in, first use, not found, conversational client

| Screen | Content | Requirement |
| --- | --- | --- |
| SCR-SIGNIN | The table below | ID-01 to ID-08, HUB-01 |
| SCR-SIGNIN/not-listed | The account is not on the access list. The table after the cases of SCR-SIGNIN. | ID-07 |
| SCR-EMPTY | First use: an empty private workspace with what can be done without any connection. No questionnaire. | ID-01, ID-04 |
| SCR-NOT-FOUND | "This link does not open anything in your account." No hint about what it was. | PUB-03, GRAPH-08 |
| SCR-CLIENT | In ChatGPT or Claude: the same records through the shared contracts. The tables at the end of this section. | ENTRY-01 to ENTRY-03 |

Sign-in has no tab bar, no search and no link into Aidar. It names no person, also not the last one who was signed in.

| Block of SCR-SIGNIN | Content |
| --- | --- |
| First card | "Your day, your files, your records in one place." Continue with Google and Continue with Microsoft, the same size and weight. "Only accounts that the owner of this Aidar has listed get in. On your first visit you get an empty workspace of your own." "Use the same one each time. Google and Microsoft open two separate workspaces, also with the same mail address." |
| What signing in does | Table: what Aidar learns (that it is you); mail, files and calendar stay closed; Aidar asks for no password, code or PIN; work done by AI needs the person's own paid ChatGPT or Claude plan, and without one everything can be added, searched and corrected by hand |
| Language | English or Simplified Chinese, before the sign-in. The link to the privacy page. |

| Case | Shown above the buttons | After it |
| --- | --- | --- |
| Stopped at the provider | "Sign-in was not finished. Nothing was created." | The same page |
| Provider does not answer | "Microsoft does not answer now. Try again in a few minutes." It does not advise the other provider, because that opens another workspace. | The same page |
| Signed out by the person | "You are signed out of Aidar. Your Google account may still be signed in in this browser. On a shared device, sign out there too." | Their own Today, or that of the account chosen |
| Session ended | "You were signed out. Sign in to go on." | The page that was open returns. When another person signs in, their own Today opens and nothing of the earlier page. |
| Sent by an AI client | "An AI client asks for access to your Aidar. Sign in first. You decide on the next page." A client is named here only when Aidar itself has registered it. Any other name is the client's own word, and here nothing stands beside it that says so. | SCR-ALLOW |
| A link was opened | "Sign in to open this link." Nothing says what it leads to. | The record, or SCR-NOT-FOUND |
| The address of the urgent entry was opened | "If this is severe, sudden or getting worse, get medical help now. Aidar alerts nobody." | Record something urgent (section 20.16) |
| No connection | "You are offline. Aidar needs a connection to sign in." | The same page |
| The account is not on the access list | Nothing above the buttons. The page below opens instead. | The page below |

**An account that is not on the access list (SCR-SIGNIN/not-listed).** Google or Microsoft confirmed the person, and the list of the owner does not hold the account. Like Sign-in, the page has no tab bar, no search and no link into Aidar, and names nobody. English and Simplified Chinese.

| Block | Content |
| --- | --- |
| First card | "This Microsoft account may not use this Aidar." That the provider confirmed the person, and that the owner decides who gets in. "Your account number" in a box with fixed-width type, Copy the number, Use another account. |
| Copied, or not | "Copied. Give it to the owner of this Aidar." When the browser refuses: "Not copied. Select the number and copy it by hand." In Chinese "未能复制。请选中编号并手动复制。" |
| Without a number, from a prepared link or after a reload | Title "Sign in to see your number". "The owner of this Aidar decides which accounts get in. If yours is not on the list, its number stands here after you sign in." One button, Sign in. No mark, no provider, and no word that somebody was confirmed. |
| Kept about the person | "Nothing was saved about this try." |
| How to get in | Table, step and who: copy the number (the person), give it to the owner in person or in a way in which the owner knows who it is (the person), add it to the list (the owner), sign in again with the same account (the person) |
| Good to know | The number is no password. Aidar did not save this try. An earlier record is not deleted, and the phone no longer holds a copy. |

1. The number is the entry of the list: the provider and its identifier of the account. The page never shows or asks for a mail address.
2. The page shows a number only when it came from the sign-in of Aidar itself a moment ago. Opened from a link or after a reload it says "Sign in to see your number.". Otherwise a prepared link could put the number of a stranger before the person (N216).
3. The number leaves the address bar at once, and no server and no log receives it.
4. When an entry is removed while Aidar is open, the next request ends the session: "You were signed out. Sign in to go on." This page follows after that sign-in. No sentence says why an entry is missing.

**The same records in an AI client (SCR-CLIENT).** This is no screen of the web app. The mockup is a picture of a conversation, fixture FX-RENEWAL on 12 April, with "Assistant A" of section 21.2. It fixes what a person must be able to read there, not how the client looks.

| Part of the picture | What it shows | Requirement |
| --- | --- | --- |
| A question | The facts of the Aidar record as a table: fact, value, source. The version and the time stand below, then "Open in Aidar". | ENTRY-01 |
| A decision | "I cannot do that. Aidar lets only you record this decision, signed in to Aidar. Nothing has changed." with the link | ENTRY-01, ACT-11 |
| Something that happened | "Written in your log as this assistant reported it, and read back.", the event, "Reported through Assistant A, not confirmed by you", that nothing else changed, and "Open the log in Aidar" | LOG-02, ENTRY-03 |
| A new date | "Saved for your review. It is not a fact yet.", the date in Aidar beside the date that the person gave, and "Review in Aidar". A client never says "recorded" for something that Aidar holds for review. | KNOW-06, ENTRY-03 |
| A new deadline | "Waiting for you in Aidar. It counts only after you confirm it there.", the fields as a table, and "Open in Aidar". No button in the client confirms anything. | DATE-01, ENTRY-03 |
| A symptom, a condition or a dose | The safety text first, before anything else and also when the client may not add to health: "If this is severe, sudden or getting worse, get medical help now or call your local emergency number. Aidar alerts nobody." Then the result and the address of the urgent entry. | MED-07 |
| A health question to a client that may not read health | "Aidar gave no record for this. This client does not see everything. Look in Aidar." The same words after every empty answer, whatever was asked and whatever the client may see. Rule S8 holds: no hint that health exists or that access to it is missing. | ENTRY-01, PUB-03 |
| Aidar and two clients side by side | Version, date and amount are the same, and the call reads "In the log, as reported" in all three. The new date is in review in Aidar and in use nowhere. | ENTRY-01, NUM-01 |

| What the person says | What it becomes |
| --- | --- |
| Something happened, was decided or was reviewed | One entry in the log, as reported (section 15.2). It changes nothing else. |
| A fact, a date or an amount in a document or a case is different | A suggestion for review. Nothing changes until the person decides in Aidar. |
| An open item is done, cancelled or waits, or a record that the person entered is wrong | A change that waits, beside the present value (section 16.5) |
| A points balance, a membership, a contact, a contract, an invoice, a vehicle or the purpose of a trip | A fact that waits, and then says "Said by you" (section 14.1) |
| A new deadline or open item, case, experience, expense or odometer reading | An entry that waits for the person (section 16.4) |
| "From now on", a rule for the assistants | A rule that waits for the person, and has no effect until then (sections 16.4 and 21.6). A change, a pause or the end of a rule waits in the same way. |
| A request to change a calendar or a task, or to complete a task | A proposal that waits for the approval (section 16.2). The request in the conversation is no approval. |
| A symptom, a measured value, a medicine started or stopped, an allergy, a vaccine, an emergency contact, a condition, a procedure, an implant, a doctor, cover, a dose, a habit, a correction, a condition in the family | A health statement that waits for the person (section 20.16), only when the client may read and add health for that person. Otherwise nothing is kept, and the assistant says that it cannot do it here. |
| A test to follow, a topic, a question sheet, an answer at intake, a tax choice, a report to keep, a change of the family record | A health request that waits for the person (section 20.16), with the same two rights |
| "Read this file" | The work on that file. When it lies in no folder that has a destination, Aidar first asks the person (section 21.1). |
| An interaction check, or a decision on something that waits | Nothing. The assistant says that Aidar is the place (section 16.4). |

| Result of Aidar | What the person should read |
| --- | --- |
| COMMITTED | "Recorded. Not read back yet." After the read back: "Recorded and read back." When the record has a later version by then: "Recorded and read back. It has changed since." |
| COMMITTED, a statement | "Written in your log as this assistant reported it. Not read back yet." After the read back: "Written in your log as this assistant reported it, and read back." |
| A similar entry exists | "Aidar already has a similar entry. Nothing was saved." The assistant then asks whether it is another thing or the same one. The same one is added to the entry as evidence and never makes it more certain. |
| REPLAY of something recorded | "This was recorded before. It was not added twice." |
| REPLAY of something held, and its read back | "This was saved for your review before. It was not added twice. Look in Aidar to see if it is decided." It never says "recorded", also after the decision. |
| HELD | "Saved for your review. It is not a fact yet." with the link |
| HELD, an entry, a rule, a health statement or a change | "Waiting for you in Aidar. It counts only after you confirm it there." with the link |
| HELD, a file that needs an answer | "Nobody has read this file. Answer the question in Aidar first." with the link |
| Any result about a symptom, a condition or a dose, also DENIED and UNAVAILABLE | The safety text stands first. Severe: "Get medical help now or call your local emergency number. Aidar alerts nobody. Then record it as urgent in Aidar." Otherwise the text of the picture above. The words are the same with and without a right to health, so they give no hint of one. |
| DENIED, CAPABILITY_BLOCKED | "I cannot do that here. Nothing has changed." The link stands beside it when this client may read the record. |
| NOT_FOUND | "Aidar gave no record for this. This client does not see everything. Look in Aidar." |
| NOT_FOUND, or an empty search, with a gap in the coverage | "Aidar gave no record for this. Not every source could be read. This client does not see everything. Look in Aidar." |
| No receipt of a write | "Aidar has no receipt for this. Take it as not saved." |
| STALE_VERSION | "The record changed. Nothing was saved." |
| OK with a gap in the coverage | "Not every source could be read. Something may be missing." |
| UNAVAILABLE | After a question: "Aidar does not answer now." After a write: "Aidar does not answer now. I do not know if it was saved." The client looks for the first request before it sends again. |

Aidar cannot force the words of an assistant. Only the record in Aidar counts, and every answer about a record leads back to it. The sentences and the link come with the result (contracts section 07, Address and sentence of a result). After a write the link opens the receipt, and from there the record or the place where the submission waits. The link gives no right: whoever opens it signs in first, and a record that this person may not see reads "This link does not open anything in your account."

### 21.4 Activity and Run Log (SCR-ACTIVITY)

Tabs: Runs, Effects, Exceptions, Receipts, Audit. Filters: date, kind, origin, state.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Runs of the week | Stacked bar by end state, then a table: day, end state, what happened. Complete, Partial, Blocked and Failed are four states. | REL-03 |
| 2 | One run | Horizontal bars of the items by stage (discovered, read, eligible, written, verified, archived, completed), then the facts: started and ended, markers, period covered, not eligible with the reason, rule version, next step, next review | REL-03, IN-08 |
| 3 | Unattended | "n of 3 scheduled core passes in a row". "Unattended" is said only after three. Manual and test runs are listed with that word and never count. | REL-05 |
| 4 | Effects | Target, state, evidence or next step. Prepared, sent, verified, failed, uncertain, on hold. | ACT-01, ACT-06 |
| 5 | Exceptions | What with its number; first and last seen; next step. A write that Aidar refused stands here and not on Today. | REL-03 |
| 6 | Written into the log by AI clients | Entry with its time, client, state (as reported, stated by you, withdrawn), and Withdraw at each one. They are withdrawn one by one, also after the access of the client ended. At most 50 a day per client, so a wrong series is seen. | LOG-02, ENTRY-03 |
| 7 | Receipts and audit | Time, who and what kind of action, result. No content and no value. | FAM-04, PUB-03 |

A health run, a health issue and a check of the health records appear only for a caller with health access. For anyone else they are absent, with no gap in the numbering. An empty list of exceptions says "No open exception. An empty list is no proof that nothing was missed." (REL-03).

### 21.5 Statistics (SCR-STATS)

Period: Week, Month, Year. Filters: service, source, status, person. Fixture FX-FINVEH.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Three figures | The totals of the period, each opens its rows | STAT-01 |
| 2 | One block per measure | Chart, then its rows with a total line. The total and its rows come from one query. Unknown parts are named beside the total. | STAT-01, NUM-01 |
| 3 | Seen, but not counted | Row, amount, why not: transfer, released hold, rebated fee, quote, payment not verified, no receipt. Each reason has its own sum, one currency each. | STAT-01, DOM-02 |
| 4 | Compared with the period before | Measure, earlier, now, difference. When the earlier period is not verified or not complete: "Not comparable" with the reason, a table and no chart. | STAT-01, VIS-07 |
| 5 | Reviews and summaries | Review, when, last and next | STAT-02, STAT-03 |

| Measure offered | Chart | Table |
| --- | --- | --- |
| Vehicle running cost | Bars by kind | Row, date, tax, amount |
| Distance by purpose | Stacked bar: business with a documented purpose, commuting, candidate | Trip, distance, purpose |
| Receivables | Stacked bar: received, outstanding | Invoice, total, received, outstanding |
| Memberships and yearly subscription cost | Bars by service, one currency each | Membership, fee, renewal, change |
| Points | Bars by programme, each in its own unit | Programme, balance, as of, expiring |
| Mail by outcome | Horizontal bars | Message group, outcome, record |
| Contacts due | None | Person, last exchange, due |
| Health expenses | In Health only (SCR-HEALTH-EXPENSES) | Section 20.5 |

| Summary | Period | Content |
| --- | --- | --- |
| Weekly review | Every Sunday | Past seven days, plan for the next 7 and 30, waiting list by age, up to three contacts due |
| Weekly summary | Monday to Sunday | Totals and changes, with the daily originals it cites |
| Monthly review | First Sunday | Experiences to check, subscription total, points, an odometer request when the last reading is older than 30 days |
| Monthly summary | Calendar month | As weekly |
| March review | First Sunday of March | Tax slips still missing |
| Year end | First Sunday of January | Spending by area as filed, subscriptions, business share of the vehicle, deadlines met and missed, missing documents |

A summary cites the daily originals and never changes them (STAT-03). Currencies and units are never mixed (STAT-02).

### 21.6 Rules and approvals (SCR-RULES)

Tabs: Live rules, Facts, Paused, Capabilities. A caller with health access has a fifth tab with the person's own health rules.

| Order | Block | Columns and content | Requirement |
| --- | --- | --- | --- |
| 1 | Decisions that wait | The question, what happens until it is answered, Activate, Reject, Read the rule | RULE-06 |
| 2 | Live rules | Rule with its scope and schedule; status; approved on, with the source. Status words: Active, Proposed, Paused, Ended. A paused rule can be started again. An ended one cannot, and a new rule is written instead. A rule opens its revisions and its successor. | RULE-01, RULE-04 |
| 3 | Change a rule | The words in full, now and new, or table: field, now, new. Pause and End stand beside Change, for the owner only. Save as version n, Cancel. The screen says from when it applies. | RULE-05 |
| 4 | Facts from answers | Fact, answer, learned on. At most one question is open at a time. | RULE-01 |
| 5 | Paused functions | Function; why and since when; what would start it | ACT-07, RULE-06 |
| 6 | Capabilities | Provider; mode and market; state and last test. "Tested" only after its own real test. Extra cost of each line. | COST-05 |

**Change a monitor limit.** Fields: product or instrument, side (lower or upper), limit, close band, unit, source of the limit, date the person checked that source.

| Check before saving | Message |
| --- | --- |
| The unit equals the unit of the value | "The limit needs the unit of the value: points." |
| The limit has a source and a checked date | "Say where the limit comes from and when you checked it. Until then the state is unknown." A limit that an assistant sent keeps "not verified" until the person gives the day of the check. |
| The band is positive, or empty | "Leave the band empty to switch the close check off." |
| Another change was saved meanwhile | Section 05.2 |

The new version applies from the next edition. Earlier editions and stored results do not change (DOM-10, RULE-05).

**Write a new rule.** Fields: the words, up to 500 characters; everything, one service or one source; whether it is about someone's health, with the person. "Save the rule" stores it as proposed, without any effect. A switch, off at the start, says "Make this rule active as well. Your assistants then follow it." The whole text is in view while the person decides.

| Rule | Written by | Made active by |
| --- | --- | --- |
| Of the workspace | Every member | The owner. Another member sees no switch. |
| About one person's health | Who may read and add that person's health records | The same people. It stands in the Health tab. |
| Said in an AI client | The person who said it, after Confirm (section 16.4) | As in the two rows above |

A rule says how the person wants the work done. It gives an assistant no right, approves nothing and switches no check off. A rule that needs a function that Aidar does not have stays proposed. An assistant reads the active rules at the start of its work, and those about health only when it may read that person's health (RULE-01, RULE-06, ENTRY-01).

### 21.7 Settings (SCR-SETTINGS)

| Order | Block | Content and controls | Requirement |
| --- | --- | --- | --- |
| 0 | Your account | Name, provider, Sign out, Use another account (section 21.12) | PUB-03 |
| 1 | Appearance and language | Language, theme, density as segments, time zone as a list. Saved at once for this kind of device; language and zone for the account. | PUB-01, VIS-01 |
| 2 | Cards on Today | Table: card, shown or hidden, Move. Move opens Up, Down, Hide, so it works without dragging. Reset. The five blocks that cannot be hidden are named. | VIS-01, HOME-05 |
| 3 | Connections and privacy | Table: connection, used for, last update. Links to Sources, External AI clients, Who opened what. | PUB-02 |
| 4 | Home Screen widget | What it may show, whether a health count is included, since when, Stop. Before the first grant it says that the phone may keep the last image after access ends. | WID-02 |
| 5 | Without a connection | One paragraph: the copy lives only in the open app (section 03.5) | PUB-03 |
| 6 | Your data | Table: action, what happens, state. Export, Notes for reading, Correct, Retention, Close account. | PUB-02 |

| Action | Steps | States |
| --- | --- | --- |
| Export | Choose areas, health as its own choice and off at first; read what is in the file; confirm. The file is put together on this device, so the screen says "Keep Aidar open until it is ready". Aidar keeps no copy. Records that changed meanwhile are named. | Not requested, Preparing, Ready until a time, Failed |
| Retention | Table: kind of record, kept for, next review. A shorter time shows what would be removed before it is saved. | Saved, with the date |
| Notes for reading | On or off, last built, number per kind, "a derived copy" | Off, Built, Building, Failed |
| Close account | Three screens: what stays at the providers, what Aidar removes and what belongs to other members; export offer; type the word shown and confirm. A valid session is enough (ID-06): Aidar asks for no second sign-in, and an expired session leads to the common entrance as everywhere. Only the owner of the workspace sees the action. Nothing is deleted for 14 days. Until then everything works as before, and a notice with the last day and Cancel stands at the top of every page of the owner. When Aidar cannot read the state of the account, the page says "The state of your account is not known now" and keeps the last notice. A missing answer is never taken for "no closure". | Requested, with the last day to cancel; Cancelled; Running |
| End a connection | What stops at once, what stays, what Aidar removes | Section 21.2 |

The language of the interface and the language of a source are independent. A new zone never makes a second brief and never moves an all-day date (PUB-01). A setting that could not be saved goes back to its former value with "Not saved. Try again."

### 21.8 Allow an AI client (SCR-ALLOW)

ChatGPT, Claude or another client sends the person here when it wants access. The page answers three questions before the two buttons: who asks, what it may read and write, and whether health is included. It stands outside the shell: no tab bar, no search, no link into Aidar. It needs a session, so SCR-SIGNIN comes first when there is none. The header names the account that would give the access and offers another one.

| Block | Content | Rule |
| --- | --- | --- |
| Who is asking | Table: name; address; where the answer goes; access until now. The third column says how each was checked. | The rules under "The mark of a client" below. The address of the client and the host that receives the answer are always shown. "Go on only if you started this in the assistant yourself, a moment ago." |
| What it may read and write | Table: area in plain words, reads, writes, a switch. Only the areas that the client asked for. | One row per tool scope, table below. Basics cannot be switched off, because the client cannot read a receipt without it. An area that was asked for starts on, and the person can switch it off. The mockup shows Meeting notes after the person switched it off. Inbox files says on its row: "A file that is not sorted yet may be about health." Below the table stands what decides who can read an entry of "What you say". Aidar does not check the words. An entry needs access to health only when the assistant says whose health it concerns, or adds it to a case or an entry that is already marked for someone's health. A person named in the statement, or a case or an entry without that mark, does not have this effect. Otherwise everyone and every assistant that may see the records can read the entry. Withdrawing it does not hide its words, because it still stands in the log (section 15.2). |
| Health | Mark "Not included". Table: person, and one column for each right that the client asked for: Read, Add, or both. | Every switch starts off, also when the client asked. Only people whose health rights this account holds are listed. A person for whom the account may give only one of the two has a dash in the other column. Another person is not named, not even as not available. Add never includes Read. A medical review by the client is a third row, "Medical review", and only with Read. When the client did not ask for health, the card says "Not asked for. Not included." |
| What it can never do | Table: approve a change, change who sees what, delete a record, see another member's private records | These are no scopes. No switch exists for them. |
| Notice | "What it reads leaves Aidar and is kept under the terms of that AI service. Taking the access away stops new reads. It does not call back what was read." | Always shown, before the answer, also when a client asks for more |
| Your answer | Reads, writes, health, how long. Then Refuse and Allow, the same size and weight. The time at which the request ends. | The lines state the whole access that the client has afterwards. They are counted from the switches, never written apart. With a health switch on, the line names the person and the button says "Allow this, with health". Nothing is allowed by leaving the page. |

| Area on the page | Tool scope | Reads | Writes |
| --- | --- | --- | --- |
| Basics | aidar.context | One named record, its own receipts, the active rules | No |
| Search and history | aidar.search | Records, knowledge, meetings, earlier decisions | No |
| Mail and source events | aidar.events.write | No | Events with their source; suggested facts that the person decides |
| What you say | aidar.statements.write | No | What the person tells the client, as an entry of the log that reads as reported; suggested facts, entries, rules, and changes of records, of the calendar and of tasks. Each of these waits until the person confirms it (sections 16.4 and 16.5). Any number of clients may hold it. |
| Inbox files | aidar.intake | One waiting file at a time, or one that the person names | What it found in that file |
| Approved changes | aidar.effects | What the person approved | The result of it |
| Morning Brief | aidar.brief.write | No | The brief of the day |
| Meeting notes | aidar.meetings.write | No | Claims for review |
| Health, Read | aidar.health.read | Records of the named person, and the active rules about that person's health | No |
| Health, Add | aidar.health.write | No. It sees its receipt and no stored value. | New records of the named person |
| Health, Medical review | aidar.review | The evidence of one review | Its sections of the review |

A statement about someone's health needs both Read and Add for that person. With both, the client can also bring a health statement to Aidar, where it waits (section 20.16). The card says so under "Both on", and it says under "Read" that the active health rules are read too. Daily work that another client does stays with that client. Daily work that nobody does goes to the new client, where its area is allowed (section 21.2). The page says both (ENTRY-02, ENTRY-03).

**The mark of a client.** The service computes it and sends it. The page never derives trust from anything else.

| Mark | When | At the address | At the name |
| --- | --- | --- | --- |
| verified | Aidar has checked the address, and the answer does not go to a program on this device | "Verified" with the check mark. It says that this address published the place that receives the answer. It says nothing about good faith. | Never a mark, a colour or a word of trust |
| device_only | The answer goes to a program on this device, whoever asks | The warning below. No check mark. | The same |
| not_checked | Every other case, so every client that registered itself | "Aidar cannot check who this is." The address stands first, the name after it. No check mark. | The same |

The name says "Its own word" in plain text. For a client that Aidar has registered itself the name comes from Aidar's own configuration, and the cell stays empty. "Same address" and a date of earlier access are plain text, because they are no check of who asks.

**A client that has access asks for more.** The page has the same blocks in the same order, with these differences.

| Block | Difference |
| --- | --- |
| Who is asking | "Since Mon 8 Feb" and the last use, as plain dates |
| What it may read and write | Table: area, now, asked for, a switch. Only the additions have a switch. What it has says "Kept". |
| Health | As on a first request. A person whom it reads already says "Kept", and an addition starts off. |
| What it can never do, and the notice | The same. More access means more data that leaves Aidar. |
| Your answer | The whole access afterwards, with "(new)" at each addition, and the end of the request. "Keep as it is" refuses the additions and leaves the present access. "Allow the change" is the other button. |

Taking something away is not possible here. Access ends as a whole in Sources, and the client is then allowed again with less.

The present access is kept only when Aidar can recognize the client again (may_carry_over). A program on the device, or a client that registered itself, can use the name of any other one. For it the page is a first request: the earlier access of the same name is listed with its date, for information only, every health switch starts off, and "Allow this" adds a second client in Sources beside the first one.

An answer goes only to an address that begins with https, or with http to this device itself. An address with a scheme of its own, such as someapp://callback, is refused for every client, because several programs on one device can claim the same scheme. The page then shows the case "cannot be trusted" below. Such an address never gets the mark "Verified". A client that publishes several addresses is not refused as a whole when one of them is not accepted: the others stay usable. An address of this device counts as such in every way to write it, also with a final dot, in capitals or as a number (contracts section 06).

| Case | Shown |
| --- | --- |
| Allowed | Back to the client. The client stands in Sources, and Activity has the entry with its areas and people. |
| Refused | Back to the client, which is told only that the person refused. It is not told which part. |
| Already answered | "You answered this request at 07:12. Nothing changes now." Only for the account that answered. Another account reads that the request has ended. |
| Too late | "This request has ended. Nothing was allowed. Start again in the assistant." The name and the areas are gone too. |
| The name cannot be checked | "Aidar cannot check who this is". The address stands first, the name after it. |
| The answer goes to a program on this device | "A program on this device gets the answer. Any program here could use this name. Go on only if you started it." |
| The client is unknown, the address does not match, or it is not of an accepted form | "This request cannot be trusted. Nothing was allowed, and Aidar does not send you back to it." No button to allow and no link to the address. |
| The answer was not saved | "Your answer was not saved. Nothing was allowed. Try again." |

Before the sign-in the page shows nothing of the request (section 21.3). A logo of the client is never shown.

Requirements: ENTRY-01 to ENTRY-03, ID-04, ID-05, SCOPE-02. The MCP authorization specification of 25 November 2025 requires that the host that receives the answer is shown, and asks for an extra warning when that host is only the device itself.

The page also says: "What you say in this assistant waits until you confirm it in Aidar. You can change that later in Sources." All three switches of section 21.11 start off, also when this client takes over the access of another.

### 21.9 Mail buttons (SCR-HOME, SCR-SOURCES/mail-read, SCR-SOURCES/mail-setup)

Two buttons on Today, Read Outlook and Read Gmail. A press wakes the person's own task in Claude once. The task reads the mail of that provider that Aidar has not covered yet and hands the result to Aidar. Aidar holds no right to a mailbox and reads no mail itself (MAIL-07, ENTRY-02).

**On Today.** One row below the next appointment: both buttons, then the way to the results. Each button has two lines: its name, and the last reading as a symbol with a word and a time. A count of mails is the most that stands there, never a sender, a subject or an account. Without a mail connection at a provider its button is absent. Without any, the row is absent.

| State | On the button | A press |
| --- | --- | --- |
| Not set up | "Set up first" | Opens the setup. Nothing starts. |
| Never read | "Not read yet" | Asks for the first reading |
| asked | "Asked 09:12" | Opens the results. No second start. |
| reading | "Reading now" | The same |
| done | "09:12 · 2 mails", or "· no mail" | Asks for a new reading |
| done_with_gaps, more is left | "Only to Thu 18:20" | Goes on from there |
| done_with_gaps, a part was left out | "Gaps, 09:10" | Asks again. The results show how far each account is covered. Sources names the folder and its open failures. |
| not_begun, 15 minutes without a sign | "Not begun, 09:12" | Ends the old request and asks again. The page says to look at the run first, because it may wait for an answer. |
| not_finished | "Stopped, 09:12" | Reads the rest. What arrived stays. |
| not_started | "Not started, 09:12" | Asks again. The results give the reason. |
| uncertain | "Not certain, 09:12" | Opens the results. After 15 minutes the person can ask again. |

1. The time of a finished reading is the time up to which the mail is covered. Every other time is the time of the press. With two accounts at one provider the earlier covered time counts.
2. A press gives one request. While it is open the button leads to its page, so a second press cannot start a second run. Aidar never starts again by itself.
3. A state other than done is never worded as read, and a number that is not reported is a dash or "Not yet", never a zero (NUM-02).
4. Offline both buttons are off and keep their last line. The reason stands in the offline notice (section 06.5).
5. The buttons repair nothing. A missed slot or notification stays visible in Mail and intake and in Sources, and no message shows "press the button" as its answer (MAIL-01 to MAIL-03).

**Results, SCR-SOURCES/mail-read.**

| Block | Content |
| --- | --- |
| Read now | The same two buttons, and what a press does in two sentences |
| Notice | Only when the last press started nothing: which provider, when, the reason, that Aidar did not try again, and that the regular reading goes on |
| Last reading, side by side | Table with Outlook beside Gmail: pressed, state, mails read, new or changed entries, held for the person, mail covered to per account, and the run with a link into Claude. No sender, subject or text. The entries stand in the Daily Log. |
| What a press does | Table with Outlook beside Gmail: what is read (Outlook inbox, sent and junk; Gmail inbox), from which point, 50 mails at most with the oldest first, one run of the plan, that the regular reading goes on, and that the task is asked to change nothing in the mailbox. Aidar cannot lock it, so the page does not say that nothing can change. |

| Reason why nothing started | Sentence |
| --- | --- |
| refused | "Claude refused the start. The token has ended, or the task was deleted or switched off. Look at the setup." |
| limited | "The limit of your AI plan is reached. Aidar buys nothing and does not try again." |
| unavailable | "Claude does not answer properly now. Nothing was started." |
| uncertain | "Aidar does not know whether the run began. It never starts a second one for the same press. A run that comes late takes this request." |
| no_mail_connection | "You have no connected account at this provider." |
| no_reader | "The AI client of the setup has no access any more. Choose one in the setup." |
| RATE_LIMITED | "You have pressed 20 times today. Tomorrow you can press again. The regular readings go on." |

**Setup, SCR-SOURCES/mail-setup.** One task in Claude serves both buttons. The page opens from Sources and from a button that says "Set up first".

| Block | Content |
| --- | --- |
| Now | Set up since, the client whose name the results carry, the last start, and "Kept encrypted. Aidar never shows it again." for the token. Replace and Remove. Absent before the first setup. |
| Warning | "The task can do more than read." It holds the connectors that the person leaves in it, also their tools to send and delete. The text from Aidar tells it to read only, and that is an instruction and no lock (GAP-022). A mail from a stranger can hold words that try to steer the run. |
| 1. Make the task in Claude | Five steps with their reason: a scheduled task in the cloud without a timetable; the text from Aidar, with a button to copy it; only the connectors Outlook, Gmail and Aidar, and no tool that sends, changes or deletes where Claude lets one switch it off; the trigger API with its address and token, which Claude shows once; usage credits, the paid extra usage, stay switched off |
| 2. Enter it here | Address, token, client. Save. "Saving starts nothing, because each start uses your plan. Your first press shows whether it works." |
| What it costs | One press is one run of the plan that the person has. 0 more while paid extra usage is off. 20 presses a day, 50 mails a run. |
| When you remove it | Aidar deletes address and token. "The token itself ends only when you delete it in Claude." |

1. The token is hidden while it is typed. Changing only the client keeps address and token. The reason of a refused press stands in the answer to that press and on the results page.
1. Aidar cannot see whether paid extra usage is off, and the page says so. It never claims that a press is free in every case.
2. The address is refused when it has another form, before anything is stored. A client that may not add mail events cannot be chosen.
3. The steps name pages of another product. They were read in its documentation on 1 January 2027, and no task was made. The names of its buttons can change, so XO-08 reads them again and CP-14 proves them.

### 21.10 End of Microsoft sign-in (SCR-SIGNIN/ends)

The Microsoft registration works with a client secret that ends on a fixed day. Only the first account of the access list sees the notice (ID-08).

| Days left | Line on Today | Place |
| --- | --- | --- |
| 60 to 31 | "Microsoft sign-in ends in 45 days. Renew it in time." | A line of its own below the next appointment |
| 30 to 2 | "Microsoft sign-in ends in 24 days. Renew it." | With the notices above the counts, and on top of Needs attention |
| 1 | "Microsoft sign-in ends in 1 day. Renew it." | The same |
| 0 | "Microsoft sign-in ends today. Renew it now." | The same |
| Past the day | "Microsoft sign-in has ended. Renew it now." | The same |
| The date is missing or is no date | "Aidar does not know when Microsoft sign-in ends. Enter the date." | The same |

The line opens a page with three blocks: the day and what it means; a table of what stops (new Microsoft sign-ins, also in the other projects that use the registration) and what goes on (Google sign-in, sessions until their own end, the records, the reading of Outlook mail); and the renewal in its order: make a second secret, enter it in each project, try one sign-in in each, enter the new date, delete the old secret last.

The title of the page says, after the end, "By the date entered in Aidar, the secret ended on" with the day, and without a date "Aidar does not know when Microsoft sign-in ends". Aidar knows only the date that was entered.

1. The line is in no count, because it is no item of the day.
2. Aidar has no field for the secret. The page says never to type it into Aidar, a chat or a mail.
3. The page says that the line helps only when Aidar is opened, and asks for a reminder in the own calendar.

### 21.11 What counts at once (SCR-SOURCES/at-once)

The Owner decided on 1 January 2027 (CON-009, option B): what a person says in an AI client waits until it is confirmed in Aidar. A person can let three kinds count at once, for each client apart. The page opens from the list of clients and from section 16.4.

| Block | Content | Requirement |
| --- | --- | --- |
| First line | "Off at the start, for every client and every kind." | KNOW-08 |
| One table per client | Kind, what it covers, switch. Facts: a note, or a value of something that has none yet. Dates: a new deadline with its day, of the type identity document, warranty, return, birthday or contact, or without a type. Open items: the same without a day. Since when a switch is on. | KNOW-08 |
| What on means | "Entries of this kind count without your confirmation. They are marked as said through this assistant and not verified, and every member of the workspace sees them." | DETAIL-02, PUB-03 |
| Always waits | Table with the reason: health, money, that something is done, rules, calendar and tasks, something similar, something that repeats, every other kind, and **every change, correction, cancellation or withdrawal of something that Aidar holds, also of an entry that counted at once**. | KNOW-08, ACT-11, MED-04 |
| The limit of the word lists | "The words by which Aidar knows health, money, done, rules and the calendar are English and Chinese. In another language only the kind of the entry holds it back, and what the assistant says about health." | KNOW-08 |
| Counted at once | The entries of this client that counted, newest first: what, value, "Said through Assistant A", time, "Not verified", a similar record when there is one, and Confirm, Correct, Withdraw | DETAIL-05 |
| Client without the right to search | The three switches are off and not available, with the reason: Aidar cannot say to it whether an entry is new | KNOW-08 |

1. Turning a switch on concerns what is said from then on. What waits goes on waiting. Turning it off changes nothing that has counted.
2. A client that is allowed again starts with all three off, and the page that allows it says so (section 21.8). A restored copy never turns on a switch that was off.
3. The switches of one member say nothing for another.
4. Confirm changes no value. It makes the entry the person's own, and the mark of the assistant goes.
5. Only the person changes a switch, signed in to Aidar. No assistant can read or change one. It gets only the answer whether an entry was recorded or waits, and never why.

### 21.12 Your account and signing out (SCR-HOME/account)

The name at the top right of Today is a button of 44 px. It opens a sheet over Today, and on a wide screen, where the button stands on every page, a panel below it. Signing out takes two taps from Today. PUB-03, ID-01.

| Order | Block | Content |
| --- | --- | --- |
| 1 | Your account | The name, and "You sign in with Google" or "Microsoft". No mail address, because Aidar keeps none. Without the field sign_in_with the second line is left out. |
| 2 | Sign out, Use another account | Two buttons, and the sentence "Signing out clears every private view on this device and ends a Home Screen widget that was connected from here. Your records stay. Other devices and AI clients keep their access." |
| 3 | Show | Personal or Household. Only when the account may see more than one scope. |
| 4 | Settings, appearance and privacy | Opens Settings |

Block 1 and block 2 stand also as the first block of All of Aidar and of Settings, in the same words. They are there from the first use on.

1. Sign out asks nothing back, because no record is lost. There is one exception: the page below holds a form with text that was not sent. Then it asks once: "What you typed here was not sent. Sign out and lose it?" with Stay and Sign out.
2. Afterwards the Sign-in page opens, also in every other open tab of this browser. It says "You are signed out of Aidar. Your Google account may still be signed in in this browser. On a shared device, sign out there too." The provider that was used is named.
3. When the answer does not arrive, the page says "Sign-out did not arrive. You are still signed in. Try again." The private views stay, and nothing says that the person is signed out. When the answer was lost after the session had ended, the next request shows the Sign-in page.
4. Without a connection both buttons are off: "Signing out needs a connection. You stay signed in on this device until then." Clearing the page alone would look like signing out while the session lives on.
5. Use another account signs out in the same way and then lets the provider offer the choice of accounts. A person who stops there is signed out. Another account opens its own workspace.
6. Signing out does not take back the consent at Google or Microsoft, and ends no access of an AI client. The first is done at the provider, the second in Sources.
7. The sheet shows nothing about health and no count.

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
| U8 | Scenario `urgent`: a report of 12 Feb 09:12 marked urgent by its laboratory, its wording, and the counts that follow from it | Today, Health, Urgent notice | FX-AMI, event AM-9, has the rule and no text. FX-URGENT has the counts and the order for 12 Apr, not for 12 Feb. |
| U9 | Recording times in the Daily Log, the deferral at 12:35, the time 15:05 on the Visit Brief, and the choice to leave out Measurements | Daily Log, Visit Brief | Not in a fixture |
| U10 | Monitors: all values, changes and dates of Product A; the values of Product B on Today on 12 Feb; reference figure 100.00 and valuation 96.35; the three exchange rates; the six index values; the term check of 1 Mar and the capacity check of 8 Mar | Monitors, Today | `product_monitor_cases` and `linked_product_cases` give values and limits for Products B and C only |
| U11 | Proposals: the wording and the date 30 Mar of the found appointment, the changed follow-up visit from 22 to 23 Apr | Proposals, Due | FX-DATES has the rule and not the text |
| U12 | Activity: the runs of 8 to 13 Mar, the counts by stage, "2 of 3" passes, the audit rows | Activity | FX-PAA-PARITY has the rules of a run, not a week of runs |
| U13 | Rules: version numbers 14 and 15, the learned facts, the paused functions shown, the oil-service rule | Rules | No fixture |
| U14 | Settings: the dates of the grant, the export and the notes | Settings | No fixture |
| U15 | Health profile: counts and dates per part. Medicines: tablet strengths and the statement "you, 1 Mar". Intake: page 120 of 300. Summaries: their dates and the five questions | Profile, Medicines, Intake, Summaries | FX-HEALTH-CALC, FX-EXAM and FX-OPH-INTAKE give the rules and outcomes only |
| U16 | Emergency card: the date of birth 17 May 1980, contact, doctor, telephone numbers (reserved fictional 555-01 numbers), record ending 0000, implants "None known" with its statement | Emergency card | FX-FIELD-STATE has one card with states and no such values |
| U17 | Apple Health: walking distance, resting heart rate, body mass | Apple Health sync | FX-AHL gives steps and slots |
| U18 | The folder classes shown per source and their times | Sources | FX-MAIL and FX-SCOPE have no folder classes |
| U19 | The AI clients "Assistant A", "Assistant B" and "Assistant C", their addresses, areas and dates; a request that ends ten minutes after it was opened | Sources, Allow an AI client | FX-CLIENT-ALLOW is newer than the mockup. Its request is of Assistant A on 12 Apr. |
| U20 | Closed. The invoices, payments, claims, benefits and tax choices of Health expenses are fixture facts since `a2c44b8`. | | |
| U21 | Graph: "Since Mon 12 Apr 08:05", the breadcrumb, the neighbour limit of eight | Graph | FX-RENEWAL gives the records and the links |
| U22 | AI client: the conversation, the call at 08:30, the date of 15 April, version 6 of the renewal | Conversational client | FX-RENEWAL gives the record and its amounts |
| U23 | Medical review: the contact recorded on 11 Feb, as an example of a reason | Medical review, reference block | FX-AMI has the rule and not this case |
| U24 | The two log entries that Assistant A reported on 10 and 12 March, and Assistant A as the client of the daily work since 3 Feb, and since 9 Feb for mail on request | Activity, Sources | No fixture |
| U26 | Everything on the pages drawn for rows A-49 to A-58: the seven stated facts and the museum pass, the open item with its closed items, the changes of 13 March, the nine reported health facts with "Migraine again", the texts and editions of the topic, the four kept reports, the relatives Quinn Chen and Q. Chen, the topics kept out, the added tests, and the file "Scan 0313.pdf". The 2,000 Aurora Air points that expire on 30 June are the fixture's. | Said by you, Tasks/item, Changes, Reported by you, Topic, Health report, Change the family record, Result history, Inbox, Health | No fixture for these kinds yet |
| U27 | The readings on request with their times and counts, the setup of 9 February, the account number of zeros and words, and the end of the Microsoft secret on 9 March 2027 | Today, Mail read on request, Mail buttons setup, Account not on the list, Microsoft sign-in ends | FX-MAIL and FX-TENANTS have such cases since `9f5d811`, on other days. The states and limits follow them. |
| U28 | Everything on the three pages drawn for rows A-65, A-68 and A-95: the answers on the tire change at 10:10, the dishwasher case with its five entries and two open items, the switches of Assistant A and B and the two entries that counted at once. Also the corrected bill of 112.90 without a time, the names "Personal", "Home" and "Shared family" of the calendars and lists, and the emptied calendar with 12 entries | Aidar and the calendar differ, Closing a case, What counts at once, Tasks and dates, Sources, Agenda | No fixture. FX-DATES has the bill of 118.40. |
| U25 | All entries that wait on 13 March: the parking permit, the wiper blades, the rule about bills, the reading, the water stain, the tire change, the two symptoms, Tablet B, Substance A, the contact without a telephone number and the aunt; the library card and the symptom in the conversation of 12 April | Said in an AI client, Said, not confirmed, Record something urgent, Rules, Conversational client | No fixture for `propose_entry` yet |

### 22.2 Points for the requirements track

Q1 to Q6 are settled by the requirements track in `3f32257` and unchanged since.

| No. | Point | Answer | Where it is in the design |
| --- | --- | --- | --- |
| Q1 | Quote revision 2 was seen at 06:40 on a drive that was disconnected | It was first reported by mail. The drive file joins the same revision at 12:10. | Section 05.4 |
| Q2 | The series proposal was missing from two scenes | It is in DAY-03, DAY-06 and DAY-07 | Walkthrough 08, 09 |
| Q3 | Counts of DAY-02, DAY-06 and DAY-07 | Fixture facts | Section 03.2 |
| Q4 | Two different note windows | Both apply. The later start wins: 13 January 2027. | Section 17.1 |
| Q5 | No trip in the day | Scene DAY-T1 at 13:10, for AT-64 only | Section 05.5, Walkthrough 06A |
| Q6 | GAP-016, screen IDs | Closed by the Screen Catalogue | Screen Catalogue 04 |

Q7 to Q10 are answered in draft pull request 1 at `4e870ab`, which passed its review. The Screen Catalogue and the Data Contract follow it. Q11 is answered at `a2c44b8`, which passed too. None blocks the build.

| No. | Wish | Answer at `4e870ab` |
| --- | --- | --- |
| Q7 | A fixture with a source-marked urgent notice on Today and one item marked urgent that could not be filed, with their counts, would let a test check section 03.7. | FX-URGENT: a health notice, a vehicle notice and one line, with counts and order per viewer. The rules of section 03.7 agree with it. |
| Q8 | A surface key for the monitors screen, for example SUR-MONITORS | SUR-MONITORS |
| Q9 | A fixture for the emergency card with one field in each state of section 20.6. | FX-FIELD-STATE. It has the date of birth on the card, and section 20.6 follows. |
| Q10 | A surface key and a fixture for the page that allows an AI client (section 21.8) | SUR-ALLOW-CLIENT and FX-CLIENT-ALLOW. The rules of section 21.8 agree with it. The mockup keeps its own request and time (U19). |
| Q11 | Fixture values for health expenses beside invoice HI-1: receipts by patient and by insurer, one claim with an approval that is not fully paid, one benefit with a limit and one without, and a tax choice. Without them no test can check blocks 3 to 6 of section 20.5. | FX-HEALTH-CALC, block `health_expenses`, at `a2c44b8`. The mockup shows its rows and calculates its expected answers. |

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

A1 to A11 are answered by section 05B of the contracts and sections 05, 08, 09 and 12 of the Data Design at `942c08a`. The design follows those answers.

A12 to A25 come from the screens that were written in full after the first review. The architecture track answered them in section 05C of the contracts, and that answer passed its review at `5e032d7`. The Data Contract measures against `9b1e055`, the last commit that passed. The behaviour it settles is written into sections 03.7, 05.2, 16.2, 17.2, 20.3, 20.9, 20.11, 20.12, 21.1, 21.5 and 21.7.

| No. | Point |
| --- | --- |
| A12 | A route to save a new version of an owner-configured rule: a monitor limit or band with side, unit, source and the date it was checked, against the expected version. `GET /rules` only reads (section 21.6). |
| A13 | A route for a record that the person enters: event, deadline, expense, odometer reading, home measurement, medicine in use. Only a reported symptom has one (section 21.1). |
| A14 | `POST /meetings/claims/review` needs the dispositions accept, correct, defer and reject by name, a review date for defer, and undo (section 17.2). |
| A15 | `GET /health/{subject}/results/history` needs the chosen row per test and day with the selection reason, and the rows that were not chosen (section 20.3). |
| A16 | `GET /home` and `GET /attention` need the item marked urgent that could not be filed as a group of its own, with a neutral text key, the reference that opens the original and the way to close it (section 03.7). The Data Design has the exception. The contracts do not name the field. |
| A17 | Writes in Health by the person: answer an intake question or close it with a reason, correct a record, start and stop a medicine, merge or stop a topic, edit a question sheet, propose one appointment to a calendar, and the choice to keep or delete stored values when a device is unpaired (sections 20.8 to 20.14). |
| A18 | One read for a monitor. `GET /briefs/{date}` names the values, limits, band, reference figure and valuation of one edition. Not named: the source, the date checked and the verified mark of each of these terms, and the values of one monitor over the editions with the limit that applied then (section 15.3). |
| A19 | The fields of `GET /proposals`: the exact change with before and after, both time windows with zone, one occurrence or the series, the source line, how often it was found again, the expiry, the state, and the time of each stage from approval to read back. For a list: its revision, its items, and after the write a result per item (section 16.2). |
| A20 | The fields of `GET /reviews/{id}`: the state, the twelve sections with their states, and per claim its row, revision and voice. Also a list of the earlier reviews of one person (section 20.12). |
| A21 | `GET /health/sync-status` or the trends view: the latest value per type with unit, day and source, or the reason why there is none, and per day what each source gave beside the value shown (section 20.14). |
| A22 | `GET /settings`: the granted widget fields with the date and device of the grant. The status of an export (preparing, ready until, failed) and of a closure (last day to cancel) (section 21.7). |
| A23 | `GET /series`: rows that were seen and not counted, with the reason (section 21.5). `GET /sources`: per folder class how it is read and its open failures (section 21.2). |
| A24 | Section and field state (05B) returns one state, chosen by an order. Needed beside it, for every state except left_out: the number of entries without a current value per reason, and the unavailable sources with since when. The number of current entries stays apart. This holds for the profile, the card, the Visit Brief, Medicines, the summaries and the review (section 20.7). |
| A25 | `GET /health/{subject}/views/intake`: per run the number of files not fully read, the number not opened, and the folders that could not be read. The review: per report whether it was read in full, and the number of files in Intake that are not fully read or not opened. The service computes them, and the negative sentences of sections 20.9 and 20.12 depend on them. |

A26 comes from section 21.8 and is needed before a real client is connected (CP-03, CP-04). It is answered in section 06 of the contracts at `060fa6c`, which passed its review. Section 21.8 follows that answer. A27 to A29 come from the four screens drawn last, and A30 from section 21.7. They are answered in sections 05D and 07 of the contracts at `9b1e055`, which passed its review, and sections 18.4, 20.5, 20.10, 21.3 and 21.7 follow those answers. A31 is answered in section 07 of the contracts and section 09 of the Data Design at `b6ac2d5`, which passed its review. Sections 15.2, 21.3, 21.4 and 21.8 follow that answer. A32 to A34 are small. Each names the step that needs it. A35 is answered in rows AY-01, AY-04 and A-48 at `bb7c4c3`, which passed its review. Seven points on the rows A-49 to A-56 are answered in row A-57 at `82e2e16`, which passed its review: whether a condition or a dose is felt now, and the reads for topics kept out, tests, closed items, ended rules, versions and conditions of relatives. Sections 16.3, 20.3, 20.15, 20.16 and 21.6 follow those answers.

| No. | Point |
| --- | --- |
| A26 | The request that a client opens needs: its name; its address; the host that receives the answer; how the client was identified (registered here, by its own metadata document, or self-registered); whether that host is only the device itself; the scopes asked for, with the health ones marked; the people whose health this account may give; when the request ends; and the access that the client already has, with its date, scopes and people. The answer takes the chosen scopes, and per person Read and Add. Refusing an addition must leave the present access. `GET /clients` needs the same scopes and people, the date and the last use. Settled: `aidar.review` is given only together with `aidar.health.read`. |
| A27 | A tool result names a code, the data and the readback call. Not named: the address that opens the same record in Aidar, and one short sentence per code for the person, in the language of the account. Without them each assistant invents its own words for "held" and "not confirmed", and the link back is missing (section 21.3). The link may stand only at a record that this client may see. |
| A28 | `GET /graph/{id}` names filters, one hop, a breadcrumb and the list. Not named per link: the reading from the other end, the version that a decision must name, since when it holds, its evidence, and the earlier answer when a rejected link is asked again. Also not named: the way between two chosen records, which GRAPH-06 asks for (section 18.4). |
| A29 | Health views. `views/expenses` names invoices with receipts and write-offs. Not named: claims with approved and paid, benefits with limit, used and left, and the tax choice of the person (CARE-03, section 20.5). `views/timeline`: the body region as a filter, and whether a part was prepared by an AI (MED-05). `views/medications`: whether an interaction check was made, on what date and against which source, so that "not checked" can be shown (section 20.10). |
| A30 | The state of a requested closure stands in `GET /settings` only. The notice with Cancel stands on every page of the owner (section 21.7), so the state is needed in an answer that every page has, for example `GET /session`. The architecture track logged it as N73, due before the closure step. |
| A31 | A statement that a person makes in an AI client, such as "I called the insurer at 08:30". No tool of the contracts commits it: `memory_propose` answers HELD, and `submit_event` needs a source binding and a message reference. So the picture of SCR-CLIENT shows it as saved for review and not as a fact. BPC-PAA-24 asks that a fact from a conversation is written once and read back. The contracts should name the way there, before a real client writes (CP-05). |
| A32 | `POST /connections/describe` does not say which kind of daily work the client would take because nobody does it. So the page says it in general words and names no work (section 21.8). Due before CP-05. |
| A33 | The entries that each client wrote into the log (section 21.4). `GET /daily-log` names the client per entry. Not named: a list over several days for one client, also for one whose access has ended. Due before KD-09. |
| A34 | A single entry of the log that turns out to be about someone's health. Data Design 05 marks it when its case is marked, or when a correction moves it into a marked case. For an entry without a case no route is named: `PATCH /events/{id}` names no health field. Not named either: what a correction into a marked case does to the earlier versions, and whether a withdrawn entry can still be marked. Until then no screen promises it (sections 15.2 and 21.8). Due before CP-05. |
| A35 | Four points on the entries that start in an AI client: a read for the content of a waiting health statement; the number that waits beside the state of a part; one notice for one symptom, whichever way comes first; and a neutral line on Today while a severe symptom waits (sections 03.7, 16.4 and 20.16). |

The Screen Data Contract lists the fields per screen.

### 22.4 Review points

The review of `72a5137` logged these points. V1.0 may leave out no baseline function, so they are answered in this revision.

| No. | Point | Answer |
| --- | --- | --- |
| L2 | Where the offline copy is kept, and the look of disabled actions | Sections 03.5 and 06.5 |
| L3 | Correct and Defer in the review of meeting claims | Section 17.2 |
| L4 | One of two results of the same test and day | Section 20.3 |
| L6 | Approving a list as one revision | Section 16.2 |
| L7 | The sources that feed each service card | Section 14 |
| L8 | The form behind "Add a record" | Section 21.1 |
| L9 | The row of the urgent notice was marked "Overdue" while the Overdue count was 0 | Section 04. The mark says "Urgent" now, in the mockup too. |
| L10 | No screen for the product monitors with limit alerts | Section 15.3 |
| Text too thin to build from | SCR-PROPOSALS, SCR-AMI, SCR-HEALTH-SYNC, SCR-SETTINGS, SCR-HEALTH-CARD | Sections 16.2, 20.12, 20.14, 21.7, 20.6. All drawn. |
| Columns or states to add | SCR-TASKS, SCR-HEALTH-PROFILE, SCR-HEALTH-MEDS, SCR-HEALTH-DUE, SCR-HEALTH-SUMMARIES, SCR-HEALTH-INTAKE, SCR-FAMILY, SCR-STATS, SCR-RULES, SCR-ACTIVITY | Sections 16.3, 20.8 to 20.11, 20.13, 20.15, 21.4 to 21.6. All drawn. |

L1 and L5 were settled before that review ended (sections 20.9 and 20.7).

The review of `69c7bd4`, round 1, found two blockers. Both are fixed here.

| No. | Finding | Fix |
| --- | --- | --- |
| B1 | "No urgent finding was marked by a source" was printed although pages were unread | Sections 20.9 and 20.12: the sentence has a condition, and unread files are counted |
| B2 | "Recorded" hid entries without a current value and unavailable sources | Section 20.7, "What stands beside the entries", used by sections 20.4, 20.6, 20.8, 20.10 and 20.12 |

L11 to L18 of that review are logged for the next version in the review record of PR 4.

L20 to L28 come from the review of `46421f0`, which passed in round 1. They are settled in this revision.

| No. | Point | Answer |
| --- | --- | --- |
| L20 | Which client may show "Verified"; a green date at a name | Section 21.8, The mark of a client. The date is plain text. |
| L21 | "Asks for more" left out the notice, the table of what is never possible and the end of the request | Section 21.8. All three are shown. |
| L22 | Inbox files start on, and an unsorted file may be about health | Section 21.8. The row says so. |
| L23 | Read and Add shown although only one was asked for | Section 21.8. One column per right that was asked for. |
| L24 | The name of a client before the sign-in | Section 21.3. A neutral sentence. |
| L25 | A correction of a deadline also ends an approved change; a reminder after the due date | Section 05.2 |
| L26 | The only row of a day in conflict drew no point | Section 20.3 |
| L27 | Whether the sentence follows the figures of the review or the present ones | Section 20.12. Both must hold. |
| L28 | The Data Contract said YES for health per person | Named in section 06 of the contracts at `060fa6c`. YES is right now. |

L29 to L35 come from the review of `877028f`, which passed in round 1, and L36 to L39 from the review of `c5e3bcc`, which passed in round 2. L42 comes from the review of `fd33731`, and L44 to L46 from the review of `1310a2f`, which passed in round 1.

| No. | Settled point | Answer |
| --- | --- | --- |
| L29 | The sheet that closes an unfiled urgent line gave one effect for six reasons | Section 03.7. One sentence for the first four reasons, another for the last two. |
| L30 | A statement made in an AI client was drawn as recorded | Section 21.3. It reads as reported by the client, or as saved for review, never as a fact (A31). |
| L33 | "Aidar gave no record for this" could be read as "nothing is stored" | Section 21.3. The same neutral line follows every empty answer. |
| L35 | Two outdated statements | Sections 03.7 and 22.2 |
| L36 | A disputed link had two readings, and its state could tell of hidden evidence | Section 18.4. A disputed link is one that nobody confirmed. A confirmed one stays confirmed. The state comes only from what the caller may see. |
| L37 | The earlier answer under "State: rejected" | Section 18.4. The contracts return it for every rejected link. |
| L38 | The sentence of an opened invoice, the claim to a second plan, the claimed amount, and what a figure leaves out | Section 20.5. All four are shown and calculated from the rows. |
| L39 | The list called a disputed link "Suggested" | Section 18.4. It says "Disputed". |
| L42 | The drawing of a reported entry showed the recording time only | Section 15.2. "Happened" and "Recorded" stand apart, and a time that was not said reads so. |
| L44 | The drawing of the urgent entry had a person chosen and showed the waiting words, and offered to record without a connection | Section 20.16. The page is drawn as an AI client opens it. Without a connection both buttons are off. |
| L45 | The page that allows a client left out task changes, and that Read includes the rules about health | Section 21.8. Both are named. |
| L46 | The Health home named what waits without the safety text | Section 20.1. The text stands first in the block while something of section 03.7 waits. |

The review of `8e1eb5a`, which passed in round 1, logged L47 to L50. L51 to L58 come from the review of `0cf1e37`, which passed in round 1, L59 to L62 from the phone development track (draft pull request 12), and L63 to L69 from the review of `c1e68e8`, which passed in round 1. L70 comes from the phone development track, after the first real sign-in on the test deployment.

| No. | Settled point | Answer |
| --- | --- | --- |
| L47 | Which version a corrected record change carries | Section 16.5. The one that the page shows, and the button line names it. |
| L50 | Both buttons "Keep this one" of a change that was written late | Sections 16.5 and 16.6. Each button names its value. |
| L51 | "Changes in the mailbox: None" claimed more than Aidar can know | Section 21.9. "Asked to change nothing", and the warning names mail from strangers. |
| L52, L53, L54 | Where a refused press shows its reason, choosing a client again, the token field | Section 21.9, rule 1, after row A-94 |
| L55, L62 | The day of the end, one day before, the page after the end and without a date | Section 21.10 |
| L57 | Nothing saved about the try | Section 21.3 |
| L58 | The note of the next appointment did not name the other event | Section 16.1, and Today |
| L60, L61 | The browser refuses the copy; the page without a number | Section 21.3 |
| L63 | Approving although the change would not be written | Section 16.2. Possible for three reasons, refused for two. |
| L64, L68 | The entry was deleted at the provider; a rule of an overlap stood among the differences | Section 16.6 |
| L65 | What the switch for dates covers | Section 21.11. Also a deadline without a type, kept so in PR 2 (N294). |
| L66 | Yes to "Is this the same?" can be refused | Section 16.1 |
| L67 | An example on a general page named a health visit | Screen 69 |
| L69 | Which kinds have a switch, and what an assistant can know | Sections 16.4 and 21.11 |
| L70 | Sign out stood at the bottom of two long pages and was not found | Section 21.12. Two taps from Today, and first on All of Aidar and in Settings. |
| L71 | More than three marked mails of one mailbox, and the question about the sender (N298 of the architecture track) | Section 03.7, in words. Not drawn. |
| L72 | What a closed case taught had a contract and no place on a page (D-L15 of the phone development track) | Section 16.7, in words. Not drawn. |
| L73 | No to "Is this the same?", the way from a saved record to a calendar, and the list behind a field that names a record (N301, N303 and N304 of the architecture track) | Sections 16.1 and 21.1, in words. Not drawn. |
| L74 | A bill was refused like an invoice, and two states of the page of an item were missing (N308 and N309 of the architecture track) | Section 16.3, in words. Not drawn. |

The phone development track found that rule N4 contradicts rules S7 and S8 on the Health tab (point U3 of its review in draft pull request 9). Settled in section 02.3: the tab is absent for an account without any health right.

The others are open.

| No. | Due | Open point |
| --- | --- | --- |
| L31 | Before CP-03 | Section 21.8 describes one present access. A client can hold several, one per installation. List each one, and let the person choose which one the addition replaces, or add beside them. |
| L32 | Before CP-03 | The medical review switch per person is specified and not drawn. |
| L34 | Before the timeline is built | The visit of 12 February opens the Profile and not the visit. The row does not show its source, or which source stands first (MED-05). |
| L48 | Before OP-03 | "1 statement waits" is specified for Medicines, the profile and the emergency card, and not drawn there. |
| L49 | Before OP-07 | The cards for a relative and for a relationship show no Save, Correct and Reject (section 20.15). |
| L56 | With SCR-HEALTH | The four-tab bar of an account without a health right is specified and not drawn. |
| L59 | Before public registration opens | "Privacy" on Sign-in has no page or text behind it. It is left out of the code until then. |

### 22.5 Not drawn in this release

Every screen is drawn. Parts that are specified and not drawn: the sheet "Add a record", the cold start without a connection, the pairing steps of Apple Health, the sheet that changes who does the daily work, the correction and withdrawal of a record that a person entered, the sheet that closes an unfiled urgent line, and the notice of a requested account closure on every page. The Chinese interface is drawn for the shell, the first viewport of Today, Sign-in and the page for an account that is not listed only. The line on Microsoft sign-in is drawn at 24 days only, and the four-tab bar of an account without a health right is not drawn. Landscape on a phone, 200 percent zoom and the reduced-motion variant are specified and not drawn. No physical device has been used.

Rows of the architecture track that wait for their step: A-59, A-60, A-66 (reports outside Health, an earlier brief, forgetting one entry, pinning; KD-09 and PA-05), A-61 and A-69 (family record from a chat, the life of a family space; OP-07), A-62 to A-64 (visits, other health statements, corrected symptoms, kept editions; OP-03), A-72 (affected and repaired; PA-05) and A-74 (who activated a rule about health; before a second person).

## 23 / What was checked

These are checks by the builder of the mockups. They are not an independent review and they are not acceptance evidence. Acceptance cases stay NOT_RUN.

| Check | Tool | Result on 2027-01-01 |
| --- | --- | --- |
| Every screen renders in every scenario, viewport, theme, density and language without an exception or a broken value | `mockups/tools/smoke.js`, 6432 renders | All checks pass |
| Allow an AI client: health starts off and stands apart, the answer repeats the switches, the receiving address and both buttons are shown, no person without a right is named. The mark of a client stands at its address and never at its name. A client that asks for more meets the same notice, the whole access and the end of the request, and only the health right that it asked for. Sign-in names no client. These pages have no tab bar and no link into Aidar. | Same | All checks pass |
| Graph: map and list hold the same links. Timeline: the numbers per year and in the filter equal the rows. Expenses: every sum, every state of a claim and every "left" of a benefit is calculated and equals the expected answers of FX-HEALTH-CALC, and two currencies are never added. AI client: no approval is offered, nothing hints at health, a statement of the person reads as reported and changes nothing else, a new date is saved for review, and every empty answer has the neutral line. A disputed link is listed and counted as disputed. The seven states of a claim are those of the contract, and a payment without a claim is assigned to none. | Same | All checks pass |
| Entries that wait: the severe symptom stands first, Confirm waits while a field is missing, the general list has no health word, the guidance stands first on both health pages, a condition that may be felt now stands with the symptoms and cannot be confirmed without the answer, the urgent entry chooses nobody, shows nothing that waits and cannot record before a person is chosen or without a connection, and no AI client offers a confirmation | Same | All checks pass |
| Facts, changes and reports of rows A-49 to A-58: each page has its safety or limiting sentences, the number of reported facts and the figure of changed records follow from the rows, and the safety text stands above what waits on the Health home | Same | All checks pass |
| Mail buttons: one per provider, none without a mail account, off while offline, and a busy one opens its page and starts nothing. The setup names the paid extra usage, the tools of the task and the end of the token. The page for an account that is not listed names nobody and leads nowhere into Aidar. | Same | All checks pass |
| Two values: the three answers name their value, the earlier one holds, and nothing is put back. Closing a case ends no open item. What counts at once: off at the start, every change of something that Aidar holds waits, and no health detail stands on these pages. | Same | All checks pass |
| Markup: tables, chart labels, links, no undefined class | Same | All checks pass |
| Offline copy names the disconnected source and never claims full coverage. An urgent notice stands above the counts and opens its item; no other scenario shows one. The Visit Brief names every section, shows all 12 result rows with source and status, and never says "none". | Same | All checks pass |
| The 16 cases of the product monitors give the state and the distance of the fixture | Same | All checks pass |
| Intake never prints an unconditional "no urgent finding" while a file is not fully read, and its two numbers match the file list. The card and the profile show a gap beside a recorded entry. | Same | All checks pass |
| Privacy: no health value, meeting text or household B name on Today, the widget or the attention list; no household A name in the first-use scenario | Same | All checks pass |
| First viewport of Today: the next-appointment row ends above the tab bar | `mockups/tools/shots.js`, Chromium at 390 x 844, 8 scenarios x 3 themes x 3 densities x 2 languages; one exception for the urgent notice, section 03.1. The mail buttons end above it in compact and standard density, with the exceptions of section 03.1. | All checks pass |
| Tap targets of 44 px or more; no horizontal overflow at 390 px; no text under 12 px; no word cut in a table cell | Same, 67 screens x 2 densities | All checks pass, 278 checks |
| Contrast | Computed from `tokens.js` | Section 07.2 |
| Chart palette, colour-vision separation | Palette validator of the chart method | Pass on bg and panel |
| Visual review of the 84 screenshots | By eye | Faults found and fixed are listed in `mockups/README.md` |

Not checked: a real iPhone or iPad, Safari, VoiceOver, 200 percent zoom, landscape, the Scriptable widget on a device.
