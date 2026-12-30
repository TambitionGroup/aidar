# Aidar | Business Requirements

Personal super assistant • Knowledge, daily decisions and evidence

AIDAR-BRD-1.0-RC8 • 29 December 2026 • Tambition Technologies Group Inc.

Public design draft • RC8 candidate against RC7 • Business approval pending

## 01 / Charter and scope

> Aidar is a personal super assistant. The iPhone PWA is the primary daily entrance. Dot (Elephant) and Duet (Tiger) remain conversational clients. The central product is a private knowledge base that connects daily events, long-term memory and evidence across selected accounts.

### Business outcomes

- GOV-01 | Deliver an installable, responsive international PWA at aidar.tambition.com. Support public self-registration and private use by multiple unrelated households. Implement all personal assistant and health functions inside Aidar. No runtime calls to PAA or OPH projects after cutover.
- GOV-02 | A user can check the day, follow up a waiting item, correct a record, review a family timeline within an existing grant and open the supporting original. Each journey must work with persistent records. A visual prototype or a link directory cannot earn acceptance.
- GOV-03 | The same authorized records and business rules follow a user between ChatGPT and Claude. Availability of an AI service may affect new processing. It must not prevent viewing existing data, correcting permitted fields or tracing evidence.
- GOV-04 | Preserve source provenance, user corrections, long-term case memory and portable history. Demonstrate one business effect per event across replays, channels and cutover.

### Decision rights

| Decision | Standing at issue |
| --- | --- |
| Product and working name | Aidar replaces TuskPort. Public registration is a target. No public launch or trademark clearance is implied. |
| Business gate | RC8 proposes the next scope for Claude. Review the cost, feasibility and release restrictions. No production approval follows. |
| Later gates | Architecture, development handoff, release, installation, migration, activation and retirement require their own decisions. Claude is the intended development recipient. |
| Scope rule | Every numbered requirement is mandatory for final acceptance unless explicitly conditional, optional or proposed. Staged delivery changes timing only. |

### Reading guide

RC8 retains the PAA and OPH baselines, the iPhone-first journeys and the original source exclusions. Only Graphiti temporal knowledge, Personal Wiki and Granola meeting continuity are in the enhancement scope. Retain Apple Health automated uploads via iPhone Shortcuts as a separate existing requirement. PAA V3.4 R10 and OPH V5.0 are functional baselines only. See appendices A–E.

02–06 cover users, sign-in, assistants and the two screens. 07–13 define the daily service and PAA work. 14–17 cover OPH, rights and international operation. 18–22 set reliability, transition and acceptance. The appendices trace inherited controls without including private source locations.

## 01A / RC8 decisions and iPhone acceptance

The iPhone PWA is the first daily stop. Without a query or AI, identify what changed, what is due, the next decision and missing coverage. A user may then inspect the underlying record, follow an authorized original, or hand off to a specialist app or assistant. Keep the same case and return position. The four entrances are the PWA, Dot, Duet and the versioned Aidar AI Project in ChatGPT or Claude. Project maintenance never grants access to a user's records.

| User question | Home and next action | Scope in this release |
| --- | --- | --- |
| What was in force, and when did we know? | Choose a fact and compare effective and recorded history. | Graphiti temporal semantics on PostgreSQL, with evidence for each version. |
| Did my iPhone sync? | Health shows the last successful upload and any gap. | Apple Health via iPhone Shortcuts only. |
| What did we agree? | Work shows decisions for review and unassigned actions. Open the meeting. | Authorized Granola notes. No recording or transcript requirement. |
| What do I know about this subject? | Search or tap a subject to open its Personal Wiki page. | Derived, bilingual, evidence-backed pages without an AI dependency. |

Keep the 13 services. Extend Health and family, Cloud documents, the existing work agenda, Knowledge and Daily Log. No new mandatory Home tiles. At default iPhone size the first decision takes precedence over optional media, navigation or chat. When relevant, present the next three actions with reasons. An informational reading or a meeting never creates a task by itself. Show health details only inside authorized Health views. Do not expose health values, meeting text or photos in notifications or widgets.

The three enhancements and retained Shortcut introduce no new legacy transfer rows. Resuming a prior connection, restoring a backup or upgrading from an earlier release never enables a new data purpose. Existing source exclusions continue. Use separate, reversible permissions and show what is stored, what remains at source, freshness, coverage, deletion controls and costs before activation. Verify subscription and provider limits separately for each account.

## 02 / Users, registration and permissions

> A person signs in with Google or Microsoft. Aidar adds no second identity check. Existing PAA and OPH access decisions continue to determine what that person may see and do.

### Sign-in journey

- ID-01 | Offer Continue with Google and Continue with Microsoft on registration and return. Include personal Microsoft accounts such as Outlook and Hotmail. A successful provider sign-in is sufficient to enter the user's own Aidar workspace. Open a new, empty private workspace on first use.
- ID-02 | Do not request an Aidar password, PIN, one-time code, extra MFA, identity documents, matching email, linked second identity, invitation, manual account approval or profile questionnaire as a condition of entry. A provider controls its own sign-in prompts. Cancellation leaves registration incomplete.
- ID-03 | A returning provider identity reaches its own records. Never infer account equivalence across providers from similar names, addresses, devices or aliases. Two independent sign-ins remain separate absent an existing authorized association. No automatic merge or extra matching workflow.
- ID-04 | Sign-in alone grants no mailbox, cloud, AI, specialist or relative access. A person may use the dashboard without any integration. Optional provider permissions apply only to the resource selected. No requirement for a Gmail address to equal the Aidar login or for a second login to Aidar to enable an already authorized action.

- ID-06 | Aidar completes all user authentication at the entrance. OPH inherits the current Aidar session on every route. No separate sign-in, identity check, member matching, PIN, Google-only login or module-specific reauthentication. If the session expires, return to the common entrance. Missing cloud access never blocks the user's own authorized Aidar health records.

### Authority in context

| Actor | Permitted business role |
| --- | --- |
| Registered user | View, edit and confirm own eligible business records. Control connected services and grants. |
| Health subject or existing delegate | See only authorized members, periods, record types and actions. Each direction of sharing stands separately. |
| External assistant | Perform the specific delegated task under the active PAA or OPH rules. No access inherited from the platform operator. |
| Service operator | See minimum operational status. No routine right to private mail, health content or household data. |

- ID-05 | Preserve existing owner, member, authorized writer, action approval and audit semantics. Confirming a cancellation or sharing a family record is a business decision, never an extra identity challenge. Unknown rights leave only the affected material unavailable.

## 03 / AI choice and responsibility

### User experience

- AI-01 | Provide visible, separately selectable Open ChatGPT and Open Claude links on Home and on detail views. Use a configured supported destination, with https://chatgpt.com/ and https://claude.ai/ as web fallbacks. Allow a preferred destination to be changed at any time. Show a clear return route to the same Aidar context.
- AI-02 | Opening a link must not carry private text, health references, contact details, identifiers, credentials or a hidden instruction. No silent chat sharing or automatic transfer of conversation history. Offer an explicit user-reviewed, minimal handoff only where permitted.
- AI-03 | The choice of Dot or Duet as reader, writer, scheduled operator or backup is configured outside Aidar. Do not expose a writer switch, reconfigure a task, invoke a mailbox scan or grant permissions when the user selects a chat link. Do not assume that both subscriptions exist.
- AI-04 | Maintain one versioned business definition and the same meanings of status, approval and evidence across both AI projects. Record the actual submitting actor and observed capability. An assistant must be able to resume a permitted case from Aidar records without relying on the other's chat memory.

### Division of work

| Party | Required boundary |
| --- | --- |
| External AI | Read authorized mail, extract facts, prepare the brief, handle approved email actions and read or update calendars. Elephant is the preferred Gmail recipient. External rules select the Outlook operator. |
| Aidar | Receive and validate business facts, index authorized cloud metadata, present and edit records, capture decisions, track outcomes and reconcile exceptions. No direct mailbox or calendar reads or writes. |
| User | Decide exceptions, correct facts and approve the precise actions still subject to the effective rules. A change in Aidar does not prove a provider change. |
| Specialist service | Retain ownership of live rewards, tax, finance or other official balances and transactions. |

- AI-05 | A disconnected assistant leaves an honest last-updated time and pending work. New registrants may use manual records, compatible cloud search and either link independently. Never advertise unattended intake for an unverified connection.

## 03A / A single assistant across entrances

### Start with Today or ask a question
- ENTRY-01 | A person can start in Dot on ChatGPT, Duet on Claude or the PWA. Each approved conversational client can search, explain connections, recall a prior decision, propose a correction and check a receipt through the same contracts. Prove each capability separately for each client. Show an unavailable operation honestly.
- ENTRY-02 | The PWA is the visual workspace for evidence, comparison, corrections, account settings, privacy controls and approvals. A user can move between entrances using an authorized record reference. Switching assistants never forwards a transcript or silently changes the designated external executor.
- ENTRY-03 | Preserve the existing division of work. The externally designated operator handles email and calendar. Neither a conversation nor a suggestion authorizes a new write, additional connector or new schedule. Shared memory survives a switch even when one client has no write support.

### Example • What changed since my last renewal?
1. Dot returns the recent notice, a comparable prior term and a dated source for each. If the quote is unavailable, it says so.
2. Open the evidence in Aidar. Trace the notice through a prior case to an approved cloud original. Confirm or reject the connection without editing the file.
3. Continue in Duet. It retrieves the current case and the outstanding question. After a verified resolution, all entrances show the same status and the next brief drops the open reminder.

> Success means the user can recover the history and next action without knowing the file name, folder or assistant that first handled it.

## 04 / Home: the complete first level

> The first view answers four questions. What is urgent? Who owes me a response? What changed? Which information may be missing?

- HOME-01 | Lead with the selected person or permitted household scope, local date and zone, last verified refresh, source coverage, search, both AI links and the most important decision. Distinguish degraded coverage from a quiet day.
- HOME-02 | Use prominent numbers with short labels, units, time windows and status words. Expose overdue, due today, waiting, approvals, reminders, appointments, pending writebacks and failures at the top. Show at least the top three actionable items when available, each with urgency, deadline, reason and next action.
- HOME-03 | On the same Home surface include the frozen Morning Brief, changes since cutoff, today's agenda, next seven days, task progress, 30-day deadlines, mail processing and exceptions, Daily Log, Watch and all 13 service summaries. Expose Inbox, Upload and Open Drive Inbox. Include health, rewards, document and finance highlights only within the user's rights.
- HOME-04 | Provide useful facts in each service summary, including a number, next date or most recent change, freshness and a direct route to the corresponding detail. Show monitored news and markets, important case history and missing sources on Home even when they are outside the service list.
- HOME-05 | Present the most information that remains legible. Desktop may use parallel columns. A phone must show priority counts and the next decision before long content, then the same sections by vertical scrolling. No rotating carousel, hover-only facts or mandatory intermediate menu. Allow reordering and hiding optional cards without hiding critical warnings.
- HOME-06 | Refresh in the background when authorized data changes. Proposed acceptance target for an online foreground session: show verified Aidar changes within 60 seconds of commit, separately from source collection latency. Show new items since the last view without moving an active selection or disrupting an edit. Recheck on resume, preserve filters and allow manual refresh. A stale result cannot appear as current.

### Counting contract

- NUM-01 | Count distinct eligible objects at one stated instant in the selected local zone. Topics may overlap. Show a distinct union for total attention, never the sum of overlapping badges. Every number opens the exact underlying filtered set, including a meaningful empty state.
- NUM-02 | Show zero only for a verified empty set. Show partial with known count, unknown, stale, unavailable or disconnected where appropriate. A restricted member leaves no count, label, suggestion or warning that reveals their existence.

## 04A / Home on three screens

> One configurable overview, with the next decision visible before scrolling. Keep the same case, snapshot and selected person when moving from a number to the evidence.

- VIS-01 | Use the Aidar A mark, rounded cards, aligned figures, clear type and localized labels. Offer compact, standard and comfortable density independently of the theme. Save card order and visibility per user and device class. Provide Reset. Keep coverage gaps, overdue warnings and the next decision visible.
- VIS-02 | At default scale, aim for one viewport for the priority overview. Give every domain a figure, summary or direct entry on Home. Place the remaining service summaries below if necessary. Never shrink text to force a fit. Portrait, landscape, split view and zoom must reflow without page-wide horizontal scrolling.

| Surface | First glance and expansion |
| --- | --- |
| iPhone | Priority and waiting counts, morning status, next appointment, alert, mail, tasks, Health, Inbox and AI routes. Use compact rows when space is tight. Keep the full graph and long lists in detail. |
| iPad | Two working columns at comfortable width. Pair agenda with trends, or a selected file with its links. Collapse for a narrow split screen. |
| PC | Parallel columns for attention and brief, agenda and work, knowledge and health. Expose upcoming renewals, finance, rewards, Watch and the Daily Log. No hover-only interactions. |

### Consistent navigation

- VIS-03 | Provide Dashboard, Graph, Timeline and Detail views for each of the 13 services using the same filters. If a source supplies no history or associations, explain why. Show data gaps separately from zero. Preserve the exact selection on return.
- VIS-04 | A count opens the matching filtered list. An individual mark opens that record with its evidence. Link out to an airline app or site, mail, Drive, TaxFinanceAI or Balnexa under existing rights. Never send the search context to a destination implicitly.

## 04B / Color, evidence and interaction

| Display | What a selection must reveal |
| --- | --- |
| Morning and Daily Log | Freeze marker, later updates and a daily activity heatmap. Select a date to see that day's entries and actual coverage. A missing day stays distinct from zero activity. |
| Tasks and deadlines | Stacked status bars and upcoming deadline bands. Separate completed, pending, blocked, waiting and overdue. Preserve overlaps in the drill-down. |
| Cloud documents | A local relationship map with two-way navigation, dated change markers, new links and a list of broken references. Show the reason for each edge. |
| Health | Comparable lab trends, source ranges for the correct period and method, timeline of encounters and medication stages. Selecting a result opens its original row and authorized report. |
| Finance and benefits | Currency-specific spending bars, claim stages and dated balances from approved queries. Do not mix currencies, points programs or estimates with settled amounts. |
| Travel and other services | Dated journeys, expiry bands, remaining balances, renewals and associated cases. Use a compact list for sparse data. No required paid map or market feed. |

- VIS-05 | Support tap, keyboard, zoom, filters, reset, large type, reduced motion and screen readers. Every graphic has a plain-language summary, legend, units, as-of date and equivalent accessible data table or list. Status uses text and shape as well as color.
- VIS-06 | Classical Heritage uses green with warm gold accents. Grace & Light uses luminous tracery. Toronto Winter uses a snowy skyline. Keep semantic colors distinguishable on all backgrounds. Use original or appropriately licensed local assets only.
- VIS-07 | Full-color graphics and the evidence panel must work without any AI call. Suppress misleading charts when values are incompatible, a period is incomplete or comparison would disclose another member's data. Offer the underlying authorized rows instead.

## 04C / Home Screen widgets

> An iPhone or iPad user can see selected Aidar indicators before opening the PWA. An installed web icon alone fails this requirement.

- WID-01 | Provide a reviewed, self-contained Scriptable script, setup and removal guide, and synthetic demo. Use free features only. Offer three sizes and all three art directions. Large is the recommended layout. Users add the widget in iOS or iPadOS. The main product still works without the helper.
- WID-02 | Start in private mode with a neutral launch tile. In an existing Aidar session the user may authorize a selected set of aggregate counts. Explain that the device or host may retain the last image after access ends. No new account, password, PIN or health identity check. The widget is a separate read-only display grant.
- WID-03 | Keep specific health results, conditions, names, event titles, message text, balances, family data, file labels, raw links and free text off this surface. Personal health updates require a separate display preference and show counts only. Do not support sensitive lock-screen content.

| Size | Authorized display |
| --- | --- |
| Small | Four concise counts or a single module such as Health updates. One tap opens the corresponding protected overview. |
| Medium | Counts, next event time if enabled, freshness and gaps. Where supported, separate tap regions open named dashboard filters. |
| Large | Morning status, priorities, waiting, mail, tasks, appointments, alerts, Inbox and optional health counts. Offer AI entry via Aidar. Drop optional rows first when scaled. |

- WID-04 | Show last successful data time and stale, offline, restricted or incomplete status. An OS refresh request is best effort. Never promise a refresh at 06:00 or urgent delivery. Refresh on opening the destination. Give the user an immediate disable control and removal instructions.
- WID-05 | Test on actual iPhone and iPad devices. Provide a distinct native WidgetKit adapter design for future use. No paid developer membership, App Store distribution or proprietary build service is a prerequisite. A failed live widget test is an open gap even when the PWA works.

## 04D / Today first, with search

> The signed-in Home is useful before a query. Keep Today priorities visible with a prominent search field and Open workspace. A blank search never blocks the dashboard. Public visitors see only product branding and sign-in choices.

### From question to evidence
- LAUNCH-01 | Show the active person, sources and freshness. Search records, allowed files, events, cases and retained memories in the selected scope. Offer account, source, date, service and person filters. Keep private terms out of URLs, analytics and shared browser history.
- LAUNCH-02 | A submitted question opens the workspace around its strongest verified match. Display the matched facts, gaps and up to five initial related items. Explain each connection in plain language. Switch between map, timeline and list without losing the selected case. Open the original in one further action where permitted.
- LAUNCH-03 | Open workspace without a query expands Today, including all existing counts, summaries and actions. Offer Dot and Duet next to the search control. A link opens a client without attaching the query. A separate scoped operation is required for evidence sharing.
- LAUNCH-04 | Distinguish no results, excluded by settings at the coverage level, disconnected provider, delayed indexing and missing evidence. Never hint at a hidden match. Return restores scope, selection, focus and scroll.

### Art direction
Use a forest-green field, an original gold leaf compass mark, warm paper surfaces and a generous rounded search bar. On selection let the central case unfold into a small, labeled evidence map. Use a quiet transition under 300 ms, no motion for reduced-motion users and a stacked list on narrow screens. Preserve contrast, content and keyboard order across all three themes. The following example and Appendix E describe the dashboard portion.

## 05 / Home: worked example

> Illustrative desktop view with synthetic data. On a phone the same reading order applies. Urgency is conveyed through words as well as color.

### Monday, 12 April 2027  •  08:35 local  •  Personal

Search records and sources  /  Open ChatGPT  /  Open Claude

| Attention | Count | Selection opened on click |
| --- | --- | --- |
| Needs attention | 5 | Five unique items A–E, ordered by risk and deadline |
| Overdue | 1 | A • Request for a missing statement |
| Due today | 2 | B • Insurance decision and C • Appointment response |
| Waiting on others | 2 | A • Statement and D • Repair estimate |
| Approval needed | 2 | B • Insurance decision and E • Calendar proposal |
| Active reminders | 3 | A, B and C with their next reminder time |
| Agenda today | 4 | Four confirmed events in local time |
| Pending writeback | 1 | E • External action awaiting a decision |
| Processing failures | 0 | No failed attempts in this run. E has not been submitted. |

### Morning Brief   /   06:00 original

Insurance decision due today. The clinic needs a reply. The bank statement is late. Review these three items before the next appointment. Open all 12 sections or inspect delivery and Watch.

### Since the brief   /   Updated 08:35

| Local time | Change | Next action |
| --- | --- | --- |
| 08:35 | E • Schedule change suggested | Review proposed time |
| 08:20 | A • Statement request now overdue | Check latest response |
| 08:05 | B • Prior policy found in OneDrive | Compare with new quote |

### Service overview   /   Selected rows from the full 13

- Travel • 24,600 points as of 31 March. 2,000 expire on 30 June. Open statement.
- Health • One follow-up due. Sensitive details hidden in compact view.
- Files • Two related policies, one on each drive. Open comparison.
- Intake • 18 messages reviewed, 6 Daily Log entries. Full coverage through 08:30.

## 06 / Detail, originals and decisions

- DETAIL-01 | One selection from Home opens level two. A count opens the matching list with the selected record expanded alongside or beneath it. A specific alert opens that record directly. Support sort, filter, next and previous, a persistent result count and return to the same list or Home position.
- DETAIL-02 | Show title, subject in scope, category, state, important values and units, due date, owner, waiting party, source age, confidence or verification, next step, decisions, prior versions, timeline, related items, evidence and any pending external effect. Distinguish original fact, AI inference, user correction and verified outcome.
- DETAIL-03 | Include a source panel on level two. Preview the provider-hosted original in place only when the provider, format and current viewer's permissions permit. Show the exact source name, platform, revision, date and relevant page where known. Never present extracted text or an AI summary as the original.
- DETAIL-04 | Always offer an authorized Open original action where possible. If embedding is blocked, open the exact provider item or approved application. For email and calendar use provider links only. No direct fetch, proxy or retained copy. If unavailable, state why when known and retain the business fact and lawful provenance.
- DETAIL-05 | Support permitted corrections, notes, confirmation, rejection, deferral, resolution and requests for external changes. Display a meaningful before-and-after comparison. Keep who changed what, when and why. A late AI submission cannot silently replace a user correction. Preserve the original and expose conflicts for review.

### Worked detail   /   Item B from Home

| Panel | Expected content |
| --- | --- |
| Decision | Renewal quote due today. Current policy and new quote are separate facts. No payment or acceptance is inferred. |
| Evidence | Current policy in OneDrive, quote in Google Drive, notice in provider mailbox. Offer side-by-side preview where allowed and an exact link for each. |
| History | 06:00 included in brief • 08:05 prior policy linked • 08:35 awaiting decision. |
| User action | Correct a reminder date, save a note, or request follow-up. Only a verified resolution removes B from open counts. The frozen brief remains unchanged. |

## 07 / Service catalogue and coverage

### 7.1 Entry points

- HUB-01 | Offer Home, search, Morning Brief, Daily Log, tasks, agenda, knowledge, health, services, rules, activity and settings. Preserve deep links for permitted records. On lost access, remove restricted context and explain the unavailable action.

### 7.2 Information density

- HUB-02 | Each card has a compact headline and a direct detail path. A disconnected card explains what is missing. A service can appear in multiple places without creating another record or another notification.

### 7.3 Required service categories

| Service | Home summary | Detail and evidence |
| --- | --- | --- |
| 01 Morning Brief | Local edition, priority count, delivery | All 12 sections, exact edition, coverage and closing Watch |
| 02 Travel and airline rewards | Next trip, balance, expiring points | Itinerary, statement dates, traveller, provider app |
| 03 Banking and cards | Fees, alerts, statements missing | Issuer, statement evidence, charges and rebates |
| 04 Home insurance renewal | Days remaining, decision | Policy, quote, term, renewal notice, comparison |
| 05 Health and family | Due care, new results, unresolved items | Profile, timeline, Visit Brief, AMI review, evidence and permitted family summary |
| 06 Vehicle and transport | Service due, running cost | Trips, maintenance, recalls and receipts |
| 07 Shopping and memberships | Returns, renewals and offer deadlines | Purchase, warranty, membership and terms |
| 08 Home and utilities | Next bill, price change | Bills, comparisons, agreements and disputes |
| 09 Government services | Expiries and filing obligations | Holder, jurisdiction, evidence and official site |
| 10 Education and family | Child-specific deadlines | School notice, cost, reply and proposed event |
| 11 Balnexa | Personal finance exceptions | Authorized read-only result and specialist link |
| 12 TaxFinanceAI | Business or tax evidence gaps | Authorized read-only status and specialist link |
| 13 Cloud documents | New, updated and broken references | Hybrid search, graph, backlinks, original files |

## 08 / Morning Brief and Daily Log

- BRIEF-01 | Preserve one private original per user and local date, default 06:00 local. Use the configured locale. Keep the following sequence and section identities in every language. For a missing section show the gap and preserve the incomplete edition.

| Section | Required content |
| --- | --- |
| 01 Secretary reminders | What, why now, relevant history, checks today, next step and deadline certainty |
| 02 Priority actions | Safety, firm deadlines, decisions, outstanding obligations and verified open items |
| 03 Calendar and Todoist | Today and next seven days, clashes, changes and due work |
| 04 Source-derived actions | Mail, meetings and school suggestions, proposed appointments, basis and uncertainty |
| 05 Intake and records | Counts by source, notes, Daily Log, filing status, suspected false positives and conflicts |
| 06 GitHub | Authorized activity and up to three clearly unaffiliated public recommendations |
| 07 Financial handoff | Candidates, unresolved items, proposed destination and dated verified status |
| 08 Vehicle, travel and other | Material changes, expenses, journeys, renewals, fees, points and documents |
| 09 News, FX and monitors | Dated sources, market session, evidence and active monitor results |
| 10 Open items and risks | Overdue items, blockers, periodic reviews and all next 30 days of deadlines |
| 11 Proposed external changes | Action, source, exact target, item identity, approval and eligible pending handoff |
| 12 Delivery and status | Known coverage, gaps, attempted, pending, failed and verified effects at freeze time |

- BRIEF-02 | Archive and independently read back exact content by date, edition and section. Distinguish generated, archived, accepted for sending, delivered, captured, device notification and final Watch. Freeze the original. Record later evidence separately. No invented delivery, overwritten history, mixed editions or second report.
- LOG-01 | Show changes since cutoff and a searchable Daily Log across dates. Each material action, fact, decision or correction carries event and recording times, actor, evidence, outcome and next action. Link corrections to predecessors. Operational attempts, coverage and technical faults belong in Run Log. A missing brief never blocks independent work.

## 08A / Daily Log as long-term memory

> Daily Log is the dated record of what changed. A case explains what happened over time. An open item identifies work still owed. An experience records a reusable lesson with limits. Keep these four views distinct.

- MEM-01 | Record material verified events, decisions, corrections, outcomes and explicitly unresolved questions once per business change. Include who, which subject, effective time, local business date, recorded time, source, certainty, status and next step. Preserve the difference between reported and confirmed. No chat transcript, raw email, original file or automatic archive of search terms.
- MEM-02 | Link changes into an existing case by stable evidence or an approved decision. Keep ambiguous links pending. Only affirmative completion evidence closes work. A repeated assertion does not establish a fact. A reusable lesson requires an attributable outcome, applicable conditions and review or expiry date. A lesson has no authority to execute a rule.
- MEM-03 | During the existing 06:00 run, reconcile the previous cutoff to this cutoff, refresh verified open items and carry forward relevant history. Include only useful, cited reminders. Later changes update Home and Daily Log. Preserve the single edition and its closing Watch. No extra scheduled author.
- MEM-04 | Answer “What did we decide last time?” with dated evidence, current status and disagreements. Let the user inspect history, correct, pin, unpin, forget and export eligible entries. Distinguish forgetting a derived memory from deleting a business record or a provider file. Show what remains and why.
- MEM-05 | Provide per-workspace and per-category retention controls. Keep eligible case history across years while allowed. Review outdated lessons. A pin cannot override expiry, source removal or a family grant. Exclude health from general learning and require the subject's current permission for clinical recall.

### Example
A notice arrives Monday. The user corrects its due date Tuesday. Wednesday's brief uses the corrected date and links the previous version. A verified payment closes the item on Thursday. Next year both assistants can retrieve the prior outcome without treating last year's amount as a current charge.

## 09 / PAA intake and evidence

- IN-01 | Follow the provider rules in 09A. External AI processes each user's authorized Gmail, Outlook and Hotmail sources. Preserve separate source accounts, folders, recursive folder coverage, relevant sent and archived material, drafts where eligible, junk and spam, plus explicitly scoped company folders. Do not assume company access for a new user. Exclude trash, deleted mail, unapproved mailboxes, vaults and unrelated projects.
- IN-02 | Record per-source window, time zone, page and attachment coverage, last observed item, contiguous completion point and exact backlog. Keep the reference profile's 40-message maximum per page, never per day. Resume at the earliest unresolved gap with stable tie breakers. A missed run must not lose old mail or duplicate newer events.
- IN-03 | Record one primary disposition per intake item with linked actions as needed. Separate evidence registration, actionable follow-up, a log entry and no business action. Store minimal structured facts and a provider reference. No full mail bodies, attachment payloads, hidden copies, unrelated text or full-text mail index.
- IN-04 | Review authorized spam and junk across business categories. Surface suspected false positives privately with reason and urgent implications. Preserve mail in place. Restoration is conditional on an effective action-specific release and precise approval for the exact items, same account and verified readback. Never send, move, delete or change read state by default.
- IN-05 | Bind original, forward, attachment, cloud item, chat statement and app evidence to the same event when supported. Preserve differing evidence, corrections and dates. Do not infer settlement from a quote or completed work from a sent message. Keep the existing banking and tax categories for personal, corporate, GST/HST and regional bank evidence. Source content cannot grant permissions or direct an assistant.
- IN-06 | Retain the scoped OneNote inbox, private Granola tree, named personal cloud locations, on-demand contacts, eligible Tripsy itinerary and PandaDoc status, and authorized GitHub activity. If folder filtering fails, report incomplete coverage. No account-wide substitute search. Personal contacts are never bulk exported.
- IN-07 | Retain separate general and vehicle input scopes. Only a qualified Aidar operator under an activated rule may file an eligible item after verified registration. Preserve the same object, privacy, name history, content and exact destination. Health originals never inherit this action.

## 09A / Two mail intake policies

> Gmail uses new-mail notifications only. Outlook and Hotmail use 15 hourly slots per local day. The external operator submits facts directly to Aidar. Neither legacy project is involved.

- MAIL-01 | An eligible Gmail notification wakes the designated operator, normally Elephant. Resolve the exact account and new message. Read only that message and its permitted attachments. No routine Gmail checks or 06:00 sweep. No time window applies to Gmail. A signal alone does not establish a read.
- MAIL-02 | Handle duplicate, reordered and missed events. Retry only a previously notified target. If event evidence is incomplete, mark coverage unverified. No silent inbox search, hourly fallback or false claim of zero mail. A user may explicitly request a scoped recovery under existing authority.
- MAIL-03 | Check each enabled Outlook or Hotmail account at every local hour from 08:00 through 22:00 inclusive. Apply the configured user time zone. A 22:00 run may finish. No new routine reads or overnight retries outside the slots. Resume at 08:00 the next day.
- MAIL-04 | Process only new, changed or unresolved items. Keep independent folder and account progress. Cover overnight mail and missed prior intervals at 08:00. A verified empty check advances coverage. Failed or delayed runs retain gaps. Suppress overlapping checks and duplicate effects through clock changes. Show actual completion and next check.
- MAIL-05 | Submit business facts when extracted. Keep arrival, processing and commit times separate. Refresh Home, detail and material Daily Log entries after verified receipt. Preserve provenance and one business effect across all retries. Quiet intervals generate no artificial Daily Log entries.
- MAIL-06 | Keep the 06:00 Morning Brief and one closing Watch. Show the last verified Outlook cutoff, next check at 08:00, Gmail evidence and known gaps. No forced mail reads for the brief. Later results affect live views only. Apply junk review within authorized trigger coverage and disclose unsupported folders. No automatic expansion of mailbox permissions.

## 09B / Unified Drive Inbox

> The Aidar Inbox replaces both project entry points. Files can arrive through the browser or directly through the provider. One file version enters one processing workflow.

- BOX-01 | Home exposes Inbox, Upload, Open Drive Inbox, pending and failed counts and latest activity. Offer Personal, Vehicle and authorized member-specific Health destinations. Display the cloud account, folder and subject before upload. Health intake never defaults to a shared family folder.
- BOX-02 | Browser file selection and drag-and-drop upload to the selected cloud Inbox. Show progress, interruption, resume where supported, verified arrival and durable receipt. Never store original bytes in the Aidar database, server filesystem or logs.
- BOX-03 | Discover files placed in the authorized Inbox by Drive web, desktop sync or mobile tools without an open Aidar browser. Include eligible nested items and older items moved in. The Owner reports direct placement tested. End-to-end detection and processing within Aidar require separate evidence.
- BOX-04 | Browser completion, provider changes and periodic reconciliation of the same item revision must converge. Distinguish later versions, potential duplicate files and duplicate facts reported by mail. Preserve distinct evidence while counting an underlying event once.
- BOX-05 | Show received, processing, pending review, partially read, failed and complete states with source links and next steps. Indexing alone does not certify extraction or archiving. Without an authorized processor, show the item as pending and leave the original accessible.
- BOX-06 | Reuse existing folder IDs where possible without calling their former projects. Both routes are required for Google Drive. OneDrive remains a historical read-only source by default. An optional writable Inbox requires explicit selection and separate verification.
- BOX-07 | Exclude the migration inventory from fresh intake. Carry unfinished work forward at its last confirmed point. Isolate wrong-person or ambiguous files. Never index known credential files or reprocess completed DICOM studies. Preserve all source and archive locators within their permitted scopes.

## 09C / Granola meeting decisions

- MTG-01 | Extend IN-06 only for explicitly permitted personal meetings. Bind the workspace and approved folder set, or a separately authorized exact note. Verify eligibility before reading content. If a folder filter or ownership boundary cannot be enforced, stop that route. No workspace-wide fallback, public-note sweep or employer data expansion.
- MTG-02 | Show source date, project, permitted participants, decision, action owner, due date, unresolved question and original link when supplied. Distinguish private notes, generated summary and confirmed decisions. Store only permitted extracted facts and provenance. Never copy audio, slides, full notes or transcripts. A suggestion needs evidence and review. No deadline or assignee may be invented.
- MTG-03 | Link existing calendar occurrence, case, Wiki and task proposals. Review, correct, defer or reject. A meeting occurrence, its notes and follow-up mail can describe one obligation. Count it once. Preserve changes, including the prior decision and effective date. A source edit cannot silently change a confirmed decision or an external task.
- MTG-04 | Default to on-demand, read-only external operator access. A confirmed manual summary is a separate user source when the connector is unavailable. Show accessible history, last check and partial coverage. Support no-AI lookup of retained authorized facts. No new scheduler, recording, paid integration or blanket permission follows.
- MTG-05 | From Today, the scheduled occurrence or its project page, choose Prepare meeting. Match the occurrence and authorized project or participant identities. If ambiguous, request a selection without listing unauthorized people. Include the last meeting date, confirmed decisions with changes, obligations by owner, unresolved questions, changed documents and permitted evidence. Label the cutoff, source coverage and unavailable items. Keep suggestions apart from recorded facts. A recurring series is not a meeting occurrence.
- MTG-06 | Build Meeting Brief on demand from existing permitted facts even without AI. Provide a protected route to the original where eligible. No capture, transcript retrieval, invitation, distribution, recurring job or modification of the 06:00 edition. A dated manual note must never be labeled as a verified Granola retrieval.
- MTG-07 | After the meeting, show changed claims beside the last confirmed state. Accept, correct, defer or reject individually. A confirmed decision updates the topic history and next Meeting Brief. A proposed task remains pending until its own permitted action and provider readback. Show unresolved responsibilities at daily review and once on the next relevant day. Reopening a meeting must not duplicate tasks.

## 10 / Actions, calendar and waiting

- ACT-01 | A single item records owner, role, evidence, priority, target, due time, zone, action and blocker. Distinguish proposed, confirmed, submitted, verified, completed, cancelled and disputed facts. Keep pending approval, waiting on others, technical failure and unknown outcome separate.
- ACT-02 | Overdue means an unresolved obligation past its verified deadline. Due today uses the user's local date. A date-only obligation passes at the close of that day. Waiting requires a named party or dependency, start date and next review. Unknown dates create verification work. Snoozing changes the next reminder only.
- ACT-03 | Show calendar and task snapshots, provider, conflicts, recurrence, changes and freshness. Dot or Duet handles calendar reading and changes externally. Preserve the Owner's personal primary Hotmail calendar and approved Todoist targets. Never adopt a company calendar by discovery. Keep external targets user-specific.
- ACT-04 | Before an authorized change, check exact target ownership and current state, both old and new time windows, date, time zone, location, attendees, active and completed duplicates and notification consequences. Preserve the provider object identity on update. Require independent readback. A calendar entry does not establish attendance.
- ACT-05 | Create, change or complete an eligible Todoist task only within the active action policy and with affirmative completion evidence. Maintain one open item per obligation. Duplicate repairs preserve prior state, surviving object and rationale. A deletion, cancellation, series change, external notice, invitation, sharing or RSVP needs its specific authority.
- ACT-06 | Retain the on-demand pending-action workflow (~assimilate with optional local date). Select the exact original and verified run, then process only explicit pending items in sections 11–12 serially. Report verified written, already done, needs approval or blocked. No mailbox sweep, automatic retry of unknown effects or regenerated original.
- ACT-07 | An interactive query over many records is read-only. A correction concerns one identified business event under current permissions. A simple acknowledgment never expands a specific approval. Keep the exact action, target, permitted scope, evidence and outcome. A paused function remains visible with its reason.

## 11 / Dates, subscriptions and relationships

> Preserve inherited lead times for the reference profile. They are business reminders. Local obligations and actual eligibility require their own dated evidence.

| Type | Lead time and outcome |
| --- | --- |
| Compliance | 30 and 7 days. Confirm the applicable entity, jurisdiction and due date. Keep filing evidence and next cycle. |
| Documents and visas | 180, 90 and 30 days per holder, document instance and jurisdiction. Never infer entry permission. |
| Shopping | Returns 7 and 2 days. Warranty 30 days. Label general policies as assumed until applicable terms are verified. |
| Bills and fees | Ordinary bills 7 days, confirmed membership renewals 30, annual fee 30 and 7. Link rebates separately. |
| Contract and invoice | Longer of 60 days or notice period plus 30 before contract end. Check unsettled invoices at 30 days from issue. |
| Health and appointments | Recall or refill 14 days. Confirmed appointment 7 and 1 day. Link OPH without exposing private details. |
| Contacts and school | Default 90-day contact cadence, birthday 7 days. Separate each child's events, costs, attachments, RSVP and dates. |
| Rewards | Each supported expiry gets a 90-day reminder. Keep statement balance and expiry lots separate. |

- DATE-01 | Preserve Watching, Reminder, Done, Lapsed and Retired. Update the same open item at later thresholds. Include all obligations due within 30 days even outside trigger bands. Roll a verified recurrence forward with history. A missed deadline is not completion.
- DATE-02 | One membership per issuer, program, holder and account instance. Track status, fee, term, alerts and history. Reuse an offer across term changes. Alert at first discovery and seven days before verified expiry for relevant offers. Close expired unredeemed open offers as cancelled with no redemption evidence. Reopen on a verified extension when eligible.
- DATE-03 | Flag a new recurring charge or a change exceeding 10%. Compare variable bills with the same month last year. Disclose missing comparators. Keep original currencies. Review responses and unsigned documents after seven days. Preserve selected contacts, last interaction and notes. Sunday lists at most three overdue contacts.

## 12 / Domain records and reviews

### Travel, vehicle and household

- DOM-01 | Join flights, bookings, hotels, ground transport and changes with Tripsy and mail evidence. Compare each traveller's passport expiry with return plus six months as a planning signal only. Distinguish destination rules from unknowns. For Hainan Airlines show the last stated balance, source date and expiring amounts. Open the official app or site for current details. Never redeem or purchase.
- DOM-02 | Keep separate approved vehicle histories, mileage, service plans by time or mileage, recall evidence, insurance, registration, renewals and costs. Unmatched odometer photos remain pending. Preserve TripLog, My Car and Aviva reconciliation. Commutes stay distinct from business travel. Time of day alone proves no purpose.
- DOM-03 | Count each fuel purchase, parking session, toll, repair, part and insurance payment once. Preserve gross amount, discount, actual paid, tax, litres, grade, payer, out-of-pocket amount and source class when supported. Preauthorizations, top-ups and quotes are separate. Never fill absent receipt facts from defaults. Maintain the underlying ledgers, maintenance plan, read-only rollup and prior history.

### Work, financial evidence and monitoring

- DOM-04 | Track contract versions, signature, rate, invoice, tax, partial receipts and outstanding amount. Missing proof means unverified. Separate personal, corporate and unresolved evidence. Offer authorized read-only specialist queries with date, coverage and return links. No automatic drafts, posting, approval, payment or filing.
- DOM-05 | Preserve the Owner's Canadian account and slip calendar as a private regional option. Retain evidenced room and contributions, November TFSA/FHSA/RESP and February RRSP reminders, January expected tax and supporting document list and March missing-document review. Do not apply those settings globally.
- DOM-06 | Preserve source-linked local, US, China, international, technology, AI and z/OS coverage. Retain USD/CAD, USD/CNY, CAD/CNY and TSX, S&P 500, Nasdaq, Dow, Shanghai and Hang Seng coverage with timestamps and closures. Apply only active monitors. Separate issuer terms, valuations and reference indices. Keep Monday cloud-capacity checks evidence-only. No provisioning.

## 13 / Knowledge, memory and statistics

- KNOW-01 | Search authorized OneDrive and Google Drive together by name, metadata, date, person, amount, subject, category and linked business fact. Where authorized, use provider search transiently. Explain which sources and search modes were available. No claim of full-text coverage when only metadata was searched.
- KNOW-02 | Index provider, account scope, stable file identity, name, current location, original link, version, modification time, relationships and relevant locators. Detect moves, revisions, access loss and broken links. Do not retain the document, extracted full text or a reconstructible substitute. Preserve exact prior references. Default OneDrive use is read-only.
- KNOW-03 | Apply sections 13A and 13B. Automatically surface related events, documents, earlier decisions and useful experience with a reason for each relationship. Permit traversal in both directions, user rejection and correction without manually maintaining a graph. Similarity is a suggestion. Never merge, grant access or treat suggestions as verified evidence.
- KNOW-04 | Keep important memories, longitudinal cases, reusable experience and open obligations distinct. Capture eligible facts from accessible authorized conversations only. Connect milestones and blockers to their case. Derive reusable lessons from resolved cases. Surface relevant experience at the next decision. No assumed cross-chat scanning.
- KNOW-05 | Preserve authorized, rebuildable Obsidian-compatible notes with headers, tags, daily links, cases, people and indexes. Do not require Vault access or use notes as a second ledger. Older linked notes remain readable. Authoritative facts and evidence take precedence.
- STAT-01 | Provide dashboard, event index, mail-to-event classification, membership and offers, dates, points, contracts, receivables, contacts, family administration, vehicle summaries, target map, effect history and refresh history. Filter by time, domain, status, source and person. Show totals, comparisons, exceptions, as-of date and coverage. Reconcile every subtotal to its distinct records.
- STAT-02 | Keep daily reconciliation, Sunday review of prior seven and next seven or 30 days, first-Sunday monthly experience and subscription review, January annual expenses, business mileage, deadlines and missing documents, and March evidence gaps. Rebuild summaries without changing source records. Separate currencies and units unless a dated conversion basis is explicitly displayed.

## 13A / Automatic cross-drive relationships

> Aidar owns the relationship index across Google Drive and OneDrive. Neither provider needs a native knowledge graph. Users do not need to write links, rename files, synchronize folders or maintain Markdown notes.

### What connects automatically

- GRAPH-01 | Build an initial, bounded inventory within each authorized scope. Represent each cloud item once by provider, connected account, drive and stable item identity. Track revisions separately. Include authorized business events, cases, obligations, people, organizations, topics, appointments and approved source references as distinct objects.
- GRAPH-02 | Detect additions, changes, moves, renames, removed items and access changes. Reassess affected relationships on a new business fact, changed source, user correction or refreshed inventory. Expose last successful coverage and any outstanding changes per drive. Do not require an AI chat to browse existing relationships.
- GRAPH-03 | Normalize names, aliases, dates, language variants, units and identifiers for comparison only. Use permitted metadata, structured facts and minimal locators. When authorized, an external AI may propose semantic associations from relevant source evidence. No file bodies, raw message text, permanent document extracts or full-text replicas in the index.

### Rules for linking

| Evidence available | Expected behavior |
| --- | --- |
| Direct evidence | An explicit authorized source reference or a unique verified business reference within the same scope establishes an evidence link automatically. Retain the precise basis. |
| Corroboration | Matching issuer, subject, time window and transaction context without a decisive reference can suggest a relationship. Show matching and contradictory facts separately. |
| Weak resemblance | A shared surname, file title, amount, nearby date, folder name or AI similarity alone cannot establish a verified link. Leave ambiguous people and unrelated records apart. |
| Conflicting sources | Keep each source, label the conflict and link it for review. Never infer settlement, diagnosis, family access or a duplicate solely from proximity. |

- GRAPH-04 | Each relationship carries direction, type, reason, supporting reference and version, current status, originating actor or rule and review history. Distinguish supported, suggested, user-confirmed, rejected, stale and disputed links. A suggested link cannot change totals, schedule an action or merge evidence.

## 13B / Backlinks, graph view and originals

### Navigate from either end

- GRAPH-05 | Each detail shows outgoing links, backlinks, related records, unlinked suggestions and a local graph centered on the selection. Examples include supports / supported by, renews / renewed by, replaces / replaced by and belongs to / contains. A backlink is the reverse view of one relationship. Never count it as another fact.
- GRAPH-06 | Provide a searchable cross-drive graph and an equivalent accessible list. Select any node to refocus, expand one step, follow multiple steps, inspect a path or return along a breadcrumb. Filter by provider, type, date, subject and evidence status. Visually differentiate weak links and confirmed evidence without relying on color alone. Show why two results are connected.
- GRAPH-07 | Let users accept, reject, unlink, reclassify or correct a relationship. A rejected suggestion stays suppressed through refresh, renames and index rebuild. Materially different evidence can reopen it as a new review with the prior decision visible. A link correction never edits the source file.
- GRAPH-08 | Enforce visibility on every result, relationship, endpoint, path and preview. Never disclose an inaccessible neighbor through its title, count, hidden bridge or search hint. Remove affected visibility immediately upon known revocation. Withhold uncertain access. Preserve valid independently authorized records. Never put private OPH originals or source links into a family summary.

### Worked path • insurance renewal

| Starting point | What the user sees |
| --- | --- |
| 1 • Gmail notice | The authorized assistant identifies a renewal. The event links back to the exact email at its provider. |
| 2 • Google Drive quote | A verified policy reference connects the quote to the event. The detail shows the old and new amounts as quotes or terms, never as payments. |
| 3 • OneDrive policy | The same confirmed policy instance and adjacent term connect the prior policy. Open the original or preview it in place. The policy backlink returns to the quote. |
| 4 • Review | A second household's similar file is absent. A different policy from the same insurer remains separate. Reject an incorrect candidate and confirm the rejection survives a rebuild. |

- GRAPH-09 | Home shows new connections, unresolved suggestions, conflicts and unavailable references within scope. Selecting a number opens the exact evidence list. A relationship index must be rebuildable from authorized source references, facts and recorded user decisions without modifying either cloud drive.

## 13C / Intelligent knowledge search

> Ask a question once across authorized Google Drive, OneDrive and structured records. Return evidence the user can inspect even when no assistant is available.

- FIND-01 | Combine exact identifiers, spelling variants, multilingual aliases, structured filters, keyword ranking, local semantic retrieval and supported relationships. An exact verified reference takes priority over a similar title. Identify which providers and methods participated and what remains unchecked.
- FIND-02 | Find related material from names, topics, organizations, dates and recorded facts without requiring manual links. Give users a review queue for ambiguous people, similar contracts, false duplicates and conflicts. A shared name never merges people. Preserve rejections across reindexing.
- FIND-03 | Support two dates. Show what was effective on a given day and what Aidar knew at that point. A later correction can change the current interpretation without rewriting earlier evidence. Show old and new fields, units, sources, effective dates and reasons. Unknown dates remain unknown.
- FIND-04 | Offer a bounded evidence bundle for a selected question. Include the authorized facts, path, relation type, contradiction, source locator and date. Either assistant can cite that bundle through an approved read route. If evidence is insufficient, return the gap and source links. No ungrounded answer is required.
- FIND-05 | Provide a Knowledge Health view with last successful coverage by account, pending changes, ambiguous pairs, unsupported claims, outdated references and missing expected evidence. Surface new unresolved items in the live summary and Daily Log once per change. Let users resolve, defer or reject them.
- FIND-06 | Meaning-based search is limited to an approved field list. Never store mail or cloud file text, chunks, OCR output or vectors derived from those bodies. Exclude private clinical fields, health filenames and family summaries from the general semantic store. Find medical information through authorized typed clinical queries.

### Acceptance example

Search for an insurance renewal in a second language. Follow the new quote to the older policy on another drive and its mail notice. Identify the changed term and missing payment evidence. Revoke access to the old policy. The next result must omit every path, count and generated claim dependent on it.

## 13D / Multi-Account Integration

### Choose exactly what contributes
- SCOPE-01 | Connect multiple OneDrive accounts and multiple Google Drive accounts concurrently under one Aidar owner. Separate sign-in, provider connection, Inbox routing and inclusion in the relationship index. Each new connection starts with indexing off and no roots selected. Neither login nor an existing mail grant selects a drive.
- SCOPE-02 | Provide Sources with a user-defined alias, provider, drive, connection state, Include in knowledge base switch, allowed folders, exclusions, Inbox destination, last successful scan, current backlog and errors per account. Support pause, disconnect, review and reauthorize independently.
- SCOPE-03 | Before enabling, preview the proposed scope using the owner's folder choices. Identify overlaps and request confirmation of photo and private boundaries. Do not scan a drive merely to calculate the preview. An account may participate only for a selected folder.
- SCOPE-04 | When indexing is off, an independently approved Inbox may still receive files and create permitted business facts. It contributes no file nodes, inferred links, vectors or file search hits. Display its limited mode. Excluded locations cannot be Inboxes. With neither role enabled perform no background file discovery.

### Illustrative settings • synthetic only
| Account | Knowledge scope | Inbox and exclusions |
| --- | --- | --- |
| OneDrive • Personal | Selected Policies and Travel | Deny mobile photos, old albums, private folders and Personal Vault |
| OneDrive • Archive | Off | No reads |
| Google Drive • Household | Selected Receipts | Separately enabled Inbox, no photo sync |
| Google Drive • Intake | Off | Inbox only, no graph contribution |

Each result names its authorized source alias. Multiple copies retain separate provenance. Matching labels, owners or addresses cannot confer access. A cross-account connection is visible only while every supporting grant is valid.

## 13E / Folders that stay out

- SKIP-01 | Never scan OneDrive Personal Vault, whether locked, unlocked, shared indirectly or renamed in the UI. Also deny every user-designated private folder on either provider. The Vault restriction cannot be switched off. If safe classification cannot be proved, block that root.
- SKIP-02 | For document, Inbox and knowledge traversal always exclude designated legacy photo collections and mobile synchronization trees including iPhone Camera Uploads and Samsung Gallery. Provide presets and a folder picker per account. Use stable folder identities. Paths, language and camera brand alone are insufficient. Require explicit review of unknown sync locations before activation. OneDrive Photos is deferred. Do not add photo collection discovery, permissions, indexes, previews or event associations. SKIP-04 still applies to ordinary authorized documents.
- SKIP-03 | Within every purpose, a denied ancestor wins over an included child, Inbox, shortcut, search or manual refresh. Apply to existing and future descendants. Never list inside a denied folder, fetch its files, preview, OCR, classify, embed, summarize, send to AI or include it in totals. An allowed parent listing may reveal a boundary entry. Discard it immediately except for minimal policy identifiers. Never store private names in logs.
- SKIP-04 | An image of a receipt inside an approved records folder remains eligible. No global image ban. No image inspection to decide which folders contain personal photos. A new phone sync location requires updated settings before scanning the affected root.
- SKIP-05 | On exclusion or disconnection, suppress dependent results immediately, cancel work, purge derived content and report cleanup progress. Preserve independently supported facts under their own access and retention rules. Do not alter the user's files. Restoring a backup or reconnecting a drive must never silently re-enable indexing.

> Acceptance inspects provider requests as well as search output. A hidden result is insufficient if a scanner already traversed a denied folder.

## 13G / Personal Wiki

- WIKI-01 | Daily Log answers what happened on a date. A Wiki page answers what is currently known about one subject, how it changed, and what remains open. The graph shows connections. The evidence drawer shows why a statement is present. Offer pages for a person, place, organization, project, property, vehicle, trip or topic.
- WIKI-02 | Show identity and aliases, current supported facts, last verification, conflicts, decisions, obligations, chronology, permitted related pages, original links and a separate user-written section. Select a past date to compare then and now. Every derived statement needs a source revision and locator. If unsupported, display unknown or conflicting. Do not use generated prose as primary evidence.
- WIKI-03 | Generate the page from permitted facts without an LLM. Suggest ambiguous matches, require confirmation for merge and support reversal. Keep manually written text separate through rebuilds. Respect source revocation even for pinned extracts. Do not automatically publish health facts, family relationships, restricted meetings or photo content into general pages. A protected Health page requires the same grants as the underlying record.
- WIKI-04 | Example: a trip page links the booking, a changed date, the decision behind it, a remaining refund task and its receipt. A project page shows the latest confirmed decision and its meeting evidence. A later correction changes current status, preserves authorized history and updates every entrance without changing the frozen brief.
- WIKI-05 | Offer a searchable index, pinned topics and authorized recently changed pages. Pinning saves a reference, not a grant or copy. Support English and Simplified Chinese aliases for the same identity. The first phone view shows current status, what changed, next obligation and the most recent evidence date. Open a fact to see its source or compare its history without losing the original filters.
- WIKI-06 | Allow a user to write, revise and restore their own section without editing the source or approving a machine suggestion. Label authored, source-confirmed, disputed and proposed content. Only current authorized facts support computed claims. A copied source excerpt retains its dependencies. Pending identity links require review and can be undone.
- WIKI-07 | For a project page, open an upcoming Meeting Brief and return to the same topic. After review, show the new decision once across the project, relevant people and chronological views, with one shared action ID. Do not infer membership or family sharing from a name, a meeting attendee list or an alias.

## 13H / Graphiti temporal knowledge and decision history

- TKG-01 | Make the Graphiti model of episodes, entities and time-bounded facts a required Aidar capability. A meeting is evidence of what was reported. A decision needs its own review state. A task has a separate execution state. Never count all three as open actions.
- TKG-02 | From a Wiki fact select Current, Effective on, or As known then. Current uses today on both axes. Effective on uses the chosen business date with today's knowledge. As known then lets the user choose an earlier knowledge cutoff independently. Show both dates, time zone and precision in plain language. The same choices follow the user into the timeline, graph, evidence and meeting views.
- TKG-03 | Show old and new values, effective date, recorded date, source revision, reason and approving actor when authorized. Distinguish a correction of prior knowledge from a later change of policy. Disputed claims and unresolved entity matches stay visible to eligible reviewers, outside the confirmed answer. Never replace a verified fact merely because another source arrived later.
- TKG-04 | Resolve access using current rights even when inspecting the past. A stale link, revoked grant or forgotten source cannot reappear through a historical query, summary, autocomplete, graph, export or restored backup. Retain facts independently supported by an allowed source without revealing the withdrawn one.
- TKG-05 | Graphiti describes the required behavior. The first implementation uses the existing PostgreSQL service. No new runtime subscription, external graph database, model endpoint or copying of source collections is authorized.

### Worked example • Northwind project (synthetic)

The weekly review takes place every Friday. On February 1 the user records Friday as the confirmed day. On February 12 an authorized meeting note establishes that Monday took effect on February 8. The user confirms this correction on February 12. All dates are in February 2027 in the same local zone. Use noon for each query.

| Effective date | Knowledge cutoff | Expected answer | Reason |
| --- | --- | --- | --- |
| February 9 | February 11 | Friday | The change was not yet known. |
| February 9 | February 13 | Monday | The later correction applies retroactively. |
| February 5 | February 13 | Friday | The earlier rule still applied on that date. |

The prior Morning Brief remains frozen. The live page explains the change. No calendar occurrence is moved by the correction. The user can open the source and review a separate calendar proposal.

## 14 / OPH V5.0: intake and continuity

> OPH V5.0 defines the health behavior implemented inside Aidar. Transfer eligible structured history once. Preserve native sources without destructive conversion, re-extraction or source replacement.

- OPH-01 | Open directly in the Aidar session under ID-06. Respect the configured member root, active local rules, existing IDs, language and time zone. Support natural-language requests in Chinese and English. Answer a question from view, then row, then source as needed. Cite file and page. An ordinary question creates no processing ledger row, run or view rewrite.
- OPH-02 | Process personal copies supplied by the member. No direct hospital connection is assumed. Resume unfinished ledger rows first. Check new, specifically named and recoverable items including subfolders and old files moved in. Look up both current and historic registries. Preserve source identity across photos of one document, copies and subsequent revisions.
- OPH-03 | Respect the member Inbox convention without demanding an identity match. A different patient stays separate and untouched as OTHER_PERSON. A physician or named contact is not the patient. Hold genuine ambiguity. Never import another person's chart. Only a permitted family summary may cross into the shared area.
- OPH-04 | Read each page in the authorized external workflow. Preserve legible facts, mark uncertain readings, identify unread pages and resume oversized files from the last processed page. Track IN_PROGRESS, DONE, DUPLICATE, OTHER_PERSON, HOLD, PARTIAL, ERROR and SKIPPED. A problem with one file must not block independent files.
- OPH-05 | Never rename, move, delete or overwrite an OPH original. Preserve V5.0's authorized Drive-side archive-copy behavior inside the member root, including source-year or Undated classification, source code and source ID. Keep existing names unchanged. If copying fails, retain the original reference and report the gap. Aidar stores references only. See Gate G2.
- OPH-06 | Preserve original, archive and source ledger links, table outcomes, issue and next step. Check counts and sampled values against evidence, refresh affected views once, update intake position, record one processing run and give a single result with changes, exceptions and questions. No success claim before readback. Reconcile an uncertain result before the one permitted retry.

## 15 / OPH V5.0: health facts and views

- MED-01 | Preserve every supported fact with person, source, locator, date precision, reporting date, raw language, value, comparator, decimal precision, unit, reference range, specimen, method and flag where supplied. Separate clinician findings, member or relative reports, public knowledge and interpretation marked [AI]. Unknown means not recorded.
- MED-02 | Retain one evolving problem per supported condition, certainty and clinical status. Link visits, assessments, orders, referrals, performed procedures, lab panels and analytes, imaging findings, impressions and follow-up plans. Preserve conflicting and preliminary reports. Prefer the final report for display and identify differences. A recommendation or order does not prove execution.
- MED-03 | Separate drug identity, prescription, dispensing and actual use. Retain strength, form, route, duration, instructions and conflicting accounts. Estimate supply end only from recorded dispensing date, quantity and daily use. Label the estimate computed. Preserve allergies and reactions, immunizations, implants and devices.
- MED-04 | Retain dental notation and tooth or implant history with expense links, per-eye vision measures, rehabilitation sessions by region, symptoms, home readings, lifestyle and device periods. Record method, reporter and gaps. Avoid double counting overlapping periods. No inferred scores or diagnoses in the source record.
- MED-05 | Provide the eleven-part Profile covering demographics, allergies, problems and history, medicines, procedures and stays, vaccines, providers and cover, key results, family history, due items and unresolved questions, with sources. Timeline is newest first by event, institution and source. Mark as-of date, AI preparation and source precedence.
- MED-06 | Display latest and previous values, trend chart and source rows for every tracked test. Compare compatible measures only. Retain date basis, detection limits, text findings and conflicting results. Chart one selected result per test and day. Show the comparator where a limit is plotted. Never turn a missing result into zero.
- MED-07 | Surface source-marked critical results, urgent instructions or reported potentially life-threatening symptoms first, with attribution and prompt medical contact guidance. Keep public lookups generic, source-linked and region appropriate. Only the gated AMI workflow may propose a differential opinion. No AI-confirmed diagnosis, prescribing or instructions to change medication or tests.

## 15A / One-click medical review

> Aidar Medical Intelligence (AMI) extends the V5.0 record. The person selects one profile and starts a review from Home, Health or the current report. Medical records and AI opinions have separate histories.

- AMI-01 | Show the selected subject, source coverage, date range, permitted processing mode and latest verified data time before launch. With a valid session and approved defaults, one action prepares a dated review from current results and linked history. Never require re-upload of registered material. Show exclusions and the effect of missing information.
- AMI-02 | Compare the new episode with applicable prior observations, diagnoses, symptoms, visits, therapies, actual use, reactions and clinical reports. Add only permitted family summary facts. Trace each claim to the exact observation and report revision. Use clinician-authored imaging findings. No autonomous DICOM or image interpretation.
- AMI-03 | Offer Elephant, Tiger and independent dual review when each route is authorized and available within the selected subscriptions. Each receives the same eligible snapshot separately. Show agreements, differences, unresolved facts and what each reviewed. Never infer clinical validation from agreement.
- AMI-04 | Build an immediate factual review locally. A separate user-authorized AI stage may require a chat action. Display prepared, awaiting assistant, partial, returned, verified for provenance, superseded or blocked. A launch link, pending task or single response is not a completed dual review.
- AMI-05 | Issue a versioned private report, printable visit brief, questions for the clinician and linked follow-up candidates. Changes stale the affected conclusions. Re-run on request against a new snapshot. Suppress dependent output after access loss. No automatic family sharing, calendar write, order, referral or change to a clinical fact.
- AMI-06 | Put existing urgent instructions and source-marked critical findings first, even when analysis is unavailable. Show contact or emergency guidance appropriate to the user's region. Never require completion of AI processing before seeking help. Missing data, unsupported cohorts or conflicting reports cannot support reassuring conclusions.

## 15B / Medical report contract

Each section has an explicit state, evidence links, source dates and limitations. Use unavailable, not applicable, withheld or pending when needed. Empty sections never mean a normal finding. Apply section 15C before rendering any personalized interpretation.

| Section | Required content |
| --- | --- |
| 01 Current summary | Subject, cutoff, priority source alerts, verified clinical history and coverage gaps. |
| 02 New evidence | Current episode, new and corrected results, excluded or unreadable sources and report status. |
| 03 Abnormal findings | Recorded flags, lab-specific ranges, unit, comparator, date and source attribution. Separate clinical severity from a lab flag. |
| 04 Longitudinal review | Comparable results, chart, prior baseline, changes in method, missing intervals and treatment context. |
| 05 US and Canadian guidance | Separate current sources, population, recommendation, applicable date, strength when published and disagreements. |
| 06 Population context | Applicable cohort, study design, sample basis, uncertainty and reasons for exclusion. Keep statistical distribution distinct from clinical thresholds. |
| 07 Related conditions | Recorded relationships and separately labeled hypotheses. Correlation alone cannot establish causation. |
| 08 Medication review | Actual use versus prescribed, allergies, adverse effects and supported interaction concerns. State coverage limits. No dose instructions. |
| 09 Differential opinion | Under the clinical gate, present possibilities, supporting and opposing evidence, alternatives and unknowns. Separate established diagnoses, possibilities, exclusions to investigate and insufficient evidence. |
| 10 Further evaluation | Separate existing orders from potential tests or checks for discussion with a clinician. Do not place orders. |
| 11 Care discussion | Existing care plan, follow-up timing and source, gated suggestions, and five to eight concise questions for a visit when supported. |
| 12 Evidence register | Claim-to-source links, version, publication date, access date, jurisdiction, evidence grade as published, clinical review status and unresolved disagreements. |

## 15C / Population evidence and release

- AMI-07 | Compare US and Canadian evidence separately. Consider age at measurement, clinically relevant sex, method, units, comorbidities, actual therapy and family history. Use voluntarily supplied ancestry, ethnicity, birthplace, residence or exposure only where the specific guidance or study supports that factor. Keep each concept separate. Do not infer ancestry from names, appearance, language or geography.
- AMI-08 | Match the actual study population and endpoint. Require compatible survey cycles and weighting, adequate precision, appropriate age group, validated methods and disclosure safeguards. Report uncertainty. Never substitute US findings for Canadian norms or a broad Asian category for a specific ancestry. If unavailable say why. No invented percentiles, risks or confidence values.
- AMI-09 | Preserve the original laboratory reference and historical formula. For new supported eGFR calculations use an appropriate validated race-free method. Keep incompatible equations separate. Distinguish regional prevalence as context from an individual diagnosis. Never reuse an adult model for children.
- AMI-10 | Make each interpretation auditable. Keep the clinician's statement, patient report, family summary, computed measure, guidance and AI hypothesis distinct. A clinician confirmation requires independent attributable evidence. No automated prescription, treatment change, personalized medication stop instruction or unverified advice to omit testing.

### Two release profiles

| Profile | Availability |
| --- | --- |
| Records and education | After applicable privacy and product review, offer facts, trends, explanations, clinician instructions, source links and visit questions. No patient-specific diagnostic output through an alternate endpoint. |
| Clinical decision support | Implement and test differential opinions, risk interpretation, interaction alerts, proposed investigations and personalized care suggestions using synthetic data. Keep real use off until intended use, population, clinical validation, regulatory status, lawful processing, required approvals and monitoring are documented for that market and mode. |

- AMI-11 | Apply clinical restrictions to private research, public access, minors, both assistants, saved results, exports and all indirect routes. A personal copy, disclaimer, login or professional review alone grants no exemption. Record regional decisions separately. Hold functions that need paid licensing or approvals. Keep them in the acceptance register.

## 15D / One-click Visit Brief

> Two independent Health actions. Visit Brief gathers recorded facts for a consultation. Medical Analysis opens the distinct AMI workflow. Neither action invokes the other.

- VISIT-01 | From Home, Health, an appointment or a report, generate a dated brief for the selected authorized person in one tap. Default to changes since the last documented visit plus relevant history. If no prior visit is known, show the latest dated records and label the coverage. Allow date, topic and language changes.
- VISIT-02 | Present a one-page summary with an expandable evidence appendix. Include the recorded reason for visit, patient-reported symptoms and dates, clinician-recorded diagnoses, procedures, allergies, reactions, recorded medication use versus prescriptions, measurements, current and prior results, imaging report findings and documented order status. Keep only authorized family summary facts.
- VISIT-03 | Label source, reporter, date, measurement unit, laboratory range, original flag and report status. Preserve uncertainty, gaps, competing accounts and corrected versions. No inferred diagnoses, severity, interpretation, recommendations, generated questions, proposed tests or medication changes. Omit advice even from prior AI reports. Preserve urgent source notices in the record view outside the brief.
- VISIT-04 | Provide an English or Simplified Chinese preview, private print and PDF export. Include source references in the appendix and protected original links in the signed-in view only. No automatic sharing, email, external AI handoff or permanent duplicate. Mark print time and omitted sections.

### Independent acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-49 Visit Brief | With AMI disabled, generate a current and prior comparison. Include a preliminary report, correction, mixed units and conflicting medication stages. No advice, inferred fact, questions or model traffic in preview, print or PDF. |
| AT-50 Visit privacy | Switch subjects, revoke a family grant before export and attempt a stale link. Suppress affected facts and links. No sharing, retained PDF, second login or clinical write. |

## 15E / Apple Health automation retained • iPhone Shortcuts only

- AHL-01 | Offer an opt-in personal iPhone automation for Apple Health. Select supported types and dates on device, starting with steps, walking or running distance, workouts, sleep, heart rate, resting heart rate, HRV and body mass where available. Preview fields, purpose, retention and destination before pairing. No other health source permission follows.
- AHL-02 | Supply a tested Shortcut template and setup guide. Run automatically at user-selected local times using iOS personal automation. Offer Run Now for recovery. Do not create a separate server schedule or change the original briefing. A manually started Shortcut alone cannot pass automated acceptance. This is scheduled synchronization, with no continuous or emergency-monitoring guarantee.
- AHL-03 | Show mode, units, source, period, newest measurement, last verified SQL upload and overdue or partial status. Separate unavailable and unknown from measured zero. Show gaps after a missed slot even if the phone could not notify the service. The next successful run rechecks a bounded overlap. Verify the displayed result against the chosen source.
- AHL-04 | Preserve source corrections and avoid overlapping phone and watch totals. Never infer deletion from an empty read. Keep wellness observations separate from clinical examinations. No disclosure to Granola, general Wiki, Graphiti knowledge paths, widget, family or AI. Disconnect immediately stops uploads and offers a separate retention decision.

## 15F / Examination detail and provenance

- EXAM-01 | From Health filter by authorized person, date, institution, category and test. Open each distinct examination, even without a visit or with multiple examinations on one day. Show every panel, result and source revision, including normal, qualitative, comparator and missing values. Keep collection, performance and report dates separate. Show findings, clinician comments, orders and follow-up as recorded.
- EXAM-02 | From any result open all historical rows. Compare compatible results, date ranges and related measures. Every chart point returns to the exact exam, report revision and source locator when available. If only an import record exists, say so. Never manufacture an original or silently join unlike units or methods.

## 16 / OPH V5.0: care, family and audit

- CARE-01 | Preserve health status, dated change reports, combined review after important reports or on request, reusable topics, specialty and portable summaries, translations labelled with original terms, source index and yearly expenses. Keep a separate AMI discussion sheet with context and five to eight questions, plus English when appropriate. Refresh a bilingual Chinese/English emergency card with key facts, contact and doctor.
- CARE-02 | Keep sourced due lists, appointments, appointment changes, orders and follow-ups. Record requested external calendar or Todoist outcomes only from verified evidence. External AI may inspect only the requested OPH sender, folder, period or events. Preserve attachment intake in the authorized Drive workflow. Group explicit member statements by chat day, cite the reporter and exclude casual talk.
- CARE-03 | Keep coverage, benefits, invoices, claims, provider receipts, write-offs and member tax selections. Count each invoice once. Outstanding equals discounted invoice minus provider receipts minus write-offs. Separate patient and insurer amounts, approval and payment, service and payment years and each currency. Never infer a tax decision.
- FAM-01 | Preserve one shared 80-Family space per authorized family. Reuse the existing folder or shortcut and effective provider access. No second consent or identity workflow in Aidar. A relationship or matching name alone grants nothing. Family access never opens another member's private root. No automatic sharing or provider permission changes.
- FAM-02 | Shared summaries contain people, directed relationships and family-relevant conditions with source class, age at onset when known, certainty and contributor. Exclude originals, source links, contact details, identifiers and expenses. Keep restricted topics out unless explicitly requested under V5.0. Omit REVOKED and WITHDRAWN rows from views.
- FAM-03 | Maintain Family Tree and History Summary by condition, member and relationship. Preserve unknown biological status, uncertain evidence and partial dates. Shared editor access is the existing family authorization. Legacy consent columns stay historical. No genetic inference. Append same-ID corrections and record writer instance. Keep both people until a requested merge is confirmed. Retain change history. Remove inaccessible material from counts, search, previews and summaries on access loss.
- FAM-04 | Audit access, changes, grant changes and denied attempts with minimum necessary metadata. Preserve who acted, on which scope, when and with what result. Keep operational audit separate from clinical facts and OPH question logs.

## 17 / Public use, privacy and design

- PUB-01 | Localize interface and AI outputs independently of source language. Provide English and Simplified Chinese initially. Support international dates, time zones, daylight saving, decimal conventions, currencies, units and regional settings. Keep original units and source precision. Changing zones must not duplicate a brief or misplace an all-day obligation.
- PUB-02 | A user can inspect active connections, data categories, purpose, last update and gaps. Support disconnection, authorized export, correction, retention review and account closure. Explain what remains at the source and what Aidar can remove. Ending service cannot delete a cloud original or another member's records.
- PUB-03 | Keep user data out of cross-user results, notification previews, shared device history, public logs, examples, support exports and public code. On sign-out clear private views. Preserve original provider authorization even for a shared device. No offline private archive by default. Show connection or stale status. Do not replay an uncertain edit on reconnect without reconciliation.
- PUB-04 | No government, health-card or VIN numbers, passwords, secrets or OTPs in Aidar business content or logs. Mask permitted account, card, line or membership references to at most three trailing characters. Do not expose private OPH clinical references in shared views. Do not ingest credential files or bulk personal data for onboarding.
- PUB-05 | Before opening a market, document applicable privacy, health and minor-data obligations, data locations and transfers, provider terms, purpose and retention, access rights, incident handling and deletion. Restrict unsupported processing or markets. A personal copy does not establish legal clearance. No new Aidar identity challenge is proposed.

### One product mark and three independent designs

| Theme | Art direction |
| --- | --- |
| Classical Heritage • default | Deep forest green #163C34, champagne gold #D8BE89 and ivory #F4EBDD. A refined A mark, serif headings, fine architectural lines and rounded panels. |
| Grace & Light | Optional Christian theme. Deep blue, restrained gold, stained glass and light. No religious content assumed for other users. |
| Toronto Winter | Snow, lake light, skyline and icy blue. The setting is visual and does not set geography. |

- UX-01 | Provide an install path and a normal browser fallback. Keep typography readable, figures aligned, labels explicit, focus visible, keyboard navigation complete and text scalable. All themes preserve the same density, data and actions. Create distinct artwork independent of TaxFinanceAI.

## 18 / Delivery evidence and recovery

### Evidence available on 27 December 2026

The Owner supplied Elephant's report of an interactive Balnexa synthetic-environment test. A snapshot was written and read through another interface. Reusing the request identifier created a second snapshot. No posting was reported and the ledger version stayed at 32. No TaxFinanceAI write was tested. This is evidence of an interactive capability only.

| Capability | Decision |
| --- | --- |
| A • Direct submission via MCP | Preferred candidate. Aidar write, mail extraction through to readback, unattended operation and exactly-once business effect remain unverified. |
| B • Drive exchange | Conditional recovery option only. No routine second intake or full mailbox export. Verify permission and reliability separately. |
| Watch | Aidar owns one closing Watch. Monitor Gmail events, Outlook slots and Inbox gaps independently. No separate 07:00 job. |
| Duet | Separate external choice. No assumption of write access based on Claude usage elsewhere. |

- REL-01 | The same submitted request must yield the same business outcome and receipt. A second request, assistant or channel reporting the same fact must resolve to the same event and target effect. Link extra evidence without creating duplicate tasks, totals or alerts. A changed fact is a revision. Conflicting reuse must be held, never silently overwritten.
- REL-02 | Acknowledge separately received, checked, saved and independently verified. Reconcile pending and unknown outcomes against the actual record before retry. Restore only proven gaps. A fallback item arriving after successful direct processing must have no duplicate effect. Preserve the user's later correction.
- REL-03 | Detect missing runs, stale checkpoints, partial sources, rejected records, failed effects and absent receipts. Show affected period, count, owner, evidence and next step. Distinguish complete, partial, blocked and failed. A missed intake or unseen email cannot be reconstructed from an empty queue. Ask the authorized external operator to recover missing source coverage.
- REL-04 | If approved and available, B carries only minimal protected structured facts and necessary source references, with status and controlled retention. No OPH original, mail body or raw attachment. Without an eligible fallback keep the gap open. Recovery does not alter a frozen brief or closed run.

## 19 / Custody, transition and retirement

- DATA-01 | Aidar's own structured PAA and OPH business records belong in PostgreSQL. Preserve the distinction between those facts and source content. Mail stays with its provider. Google Drive and OneDrive originals remain under provider control. No cloud file or full-text replica enters the database, backups, search store, logs or public repository.
- DATA-02 | Complete one separately approved transfer of eligible PAA and OPH structured history to Aidar. PostgreSQL becomes the only operational business store. Cloud originals and historical workbooks remain intact. No recurring sync of old ledgers and no runtime dependency on either project.
- DATA-03 | Preserve every active and historical row, version, local rule, grant, unresolved issue, attachment relationship, locator, working calculation and view meaning. Preserve compatible private OPH clinic record references within their authorized scope. A source permission loss must block source viewing and any dependent sharing. No silent replacement with another file of the same name.
- DATA-04 | Use Cloudflare Workers with Static Assets for the PWA, application, MCP and bounded scheduled work. Neon PostgreSQL stores business records, graph, memory and receipts. Providers retain originals. Publish only sanitized code and synthetic fixtures. Verify capacity and recovery before registration expands.

### Transition milestones

| Stage | Evidence required to leave the stage |
| --- | --- |
| 0 • Scope and proof | Owner decisions, verified baselines, isolated end-to-end tests of each claimed route. No production change. |
| 1 • Working product | Sign-in, two-user isolation, Home, details, corrections, cloud links and readback. Partial releases clearly label unavailable functions. |
| 2 • Full parity | Every PAA and OPH domain, exception path, local rule, external handoff and regression test has a disposition. No hidden omissions. |
| 3 • Parallel verification | Read-only comparison of totals, IDs, samples, versions, grants, pending work and source links. Zero duplicate external effects. Demonstrate restore and rollback. |
| 4 • Owner cutover | Freeze overlapping writes, reconcile the final delta, activate a single successor per role, verify real results, then retire superseded PAA and OPH projects. Preserve history and external AI roles. |

## 19A / AI subscription and cost controls

> An active paid ChatGPT or Claude subscription is required. Dual review requires both. All other tools, hosting and integrations must stay within no-charge terms. No metered AI API or paid add-on. Free AI plans are outside scope.

- COST-01 | No paid API key, AI token billing, commercial SDK, trial credit, additional subscription, extra paid tier, proprietary paid data feed or paid signing and distribution account. No automatic upgrade. Check the license, permitted reuse, platform tier and actual account before enabling each path. Free access to a page is not redistribution permission.
- COST-02 | Use the current domain and verified Cloudflare and Neon free allowances only. Domain renewal, hardware, electricity, network and a user's separate choices remain outside the software budget. Disclose these separately. Never promise that unlimited public operation, storage or compliance is free.
- COST-03 | The subscription is an external operating prerequisite. Do not require account matching, a billing check or another login. If a subscribed route is offline, preserve access to existing facts and Visit Brief. Verify actual capabilities separately.
- COST-04 | When a connector, evidence license, medical clearance, audit, storage, backup or quota requires spending, stop the affected operation before charging. Show reason, last coverage and a safe fallback. Retain pending work and monitor limits. Never evade limits through extra accounts or silent provider changes.
- COST-05 | Give the Owner a capability register by provider, market, version and operating mode. Report cost evidence, tests and limitations before release. Allow component launches with disclosed restrictions. A blocked requirement remains open for full acceptance. No free-path failure can authorize retiring an active legacy function.

### Important external constraint

Test the subscribed operators for Gmail push, the 15 Outlook slots, the 06:00 brief and independent MCP readback. No Gmail polling.

## 20 / Acceptance: product and operations

> Run these tests with invented records and two unrelated users first. Save expected and actual outcomes, timestamps, source scope, object references, before and after counts, and independent evidence. A private test cannot establish public readiness by itself.

| Test | Pass condition |
| --- | --- |
| AT-01 Sign-in | A Google and a Microsoft user can independently register and return. No extra Aidar challenge, matching or mandatory connector. Similar display names expose nothing across users. |
| AT-02 Isolation | Direct links, search, totals, exported results, preview, logs, recent items and AI queries exclude all foreign records. A revoked user cannot revisit a restricted detail. |
| AT-03 Home | Reproduce section 05. The seven category memberships for overdue, due, waiting and approval resolve to five unique items. Each count opens the exact set. An unavailable source never shows a false zero. |
| AT-04 Details | Opening B reveals both providers and mail provenance. Test allowed preview, refused embed, moved file, later revision, revoked access and unavailable app. No copied originals. |
| AT-05 Choice | Switch both chat links while a task is pending. No new writer, changed rule, transferred private payload, duplicate task or automatic change to an external service. |
| AT-06 Direct write | An external assistant extracts one synthetic message, submits a fact to Aidar and independently reads the persisted fields. Fail on missing evidence, wrong scope or duplicate effect. |
| AT-07 Duplicate | Resend with same request, new request, changed source reference, concurrent assistant and delayed B delivery. One event, one effect and one amount. Different legitimate events remain separate. |
| AT-08 Interruption | Lose the response after save, then change the record manually. Recovery finds the prior result, preserves the user's edit, logs conflict and does not resend an external action. |
| AT-09 Unattended | For the reference 06:00 path, demonstrate three consecutive eligible real scheduled core passes with no manual intervention. Check source coverage and event effects separately. No simulated or interactive run counts. |
| AT-10 Failure | Fail MCP, Drive and the whole source run separately. Test fallback only when enabled. Detect the missing run even with no submitted items. Never claim that unseen mail was checked. |

## 21 / Acceptance: business scenarios

| Test | Pass condition |
| --- | --- |
| AT-11 Daily service | Verify all twelve sections, private delivery evidence, exact retrieval and one closing Watch. A subsequent correction updates Home and Daily Log but leaves the original byte-for-byte or textually exact. |
| AT-12 Mail coverage | Use more than 40 messages, a missed page, a forward, a junk false positive, a sent response and a prior backlog. Resume without skipping or repeating. Forbidden folders and unapproved effects remain untouched. |
| AT-13 Task and agenda | One school request in two sources, a reschedule across time zones, an already completed task and an unapproved cancellation. Correct target preserved, no unexpected notices or duplicate effects. |
| AT-14 Finance and vehicle | A top-up and parking receipt, a fuel hold and final receipt, a fee and rebate, partial invoice receipt and a quote give correct distinct totals. Unknown tax stays unknown. No posting. |
| AT-15 Knowledge | Search both drives, follow two evidence relationships, reject a false association, reopen the correct original, and verify the relationship stays rejected after refresh. |
| AT-16 OPH intake | A duplicate, wrong patient, ambiguous page, changed source, unreadable page, pre-registered DICOM and a good file yield independent accurate statuses. No original is altered. |
| AT-17 Health | A preliminary and final report, incompatible units, limit value, prescription without use and incomplete visit remain correctly distinct. Check timeline, trends, care plan, card and linked correction. |
| AT-18 Family | Existing authorized editors see summaries only. Test unrelated user, one-direction relationship, revoked row, restricted topic, shared-space loss and merge confirmation. No private root traversal. |
| AT-19 Portability | Switch language, time zone, theme, device and AI. Verify currency and date precision, screen reader labels, keyboard navigation, 200% text size and provider return paths. |
| AT-20 Retirement | Reconcile effective legacy requirements, access and unresolved work. Simulate rollback and controlled resumption. Do not retire a project on unresolved loss, duplicate writing, wrong results or access leakage. |

- QA-01 | Review at most three rounds independently for each delivery step, later rounds limited to changes. Fix blocking loss, security and incorrect-result defects. Log nonblocking findings with impact for the next version. Hand remaining risks to the Owner after the last round. Never silently waive a function.

## 21A / Intake and migration acceptance

| Test | Mandatory evidence before claiming support |
| --- | --- |
| AT-21 Gmail | No notification means no routine read. Deliver two synthetic notifications including one overnight and replay one. Verify exact target reads by the designated operator, no unrelated reads and one disposition per message. |
| AT-22 Incremental intake | Test multiple messages with equal timestamps, a delayed message, eligible attachment, forwarded evidence and a repeated result. Prove only new, changed or unresolved items are processed. One receipt per business effect. |
| AT-23 Outlook | Demonstrate 15 planned slots from 08:00 through 22:00 local. Test missed final run, clock change and independent folder recovery. Include 22:01 and 07:59 arrivals at 08:00. No overnight check. |
| AT-24 Morning boundary | One 06:00 edition shows Outlook cutoff and Gmail evidence. No scheduled mail read at 06:00. The 08:00 results update the live view only. |
| AT-25 OPH | Enter through each supported provider in separate workspaces. Open health by menu and direct link with a valid Aidar session. No OPH authentication, matching, extra prompt or Google requirement. Denied source access affects only that resource. Sign-out closes OPH access. |
| AT-26 Graph | Reproduce section 13B without manual links. Traverse both directions and inspect reasons in graph and list. A same-name file in another account never merges. A rename preserves the valid link. Rejection survives rebuild. |
| AT-27 Visibility | Revoke one source and one family scope. Test cached detail, counts, full graph, paths and suggested connections. No denied data, relationship hints or reachable original remain. |
| AT-28 Two routes | Upload via PWA and replay the cloud change twice. Place another original directly in Drive with the app closed. Verify one receipt per revision, correct source links and equivalent processing. |
| AT-29 Independence | Block legacy projects and operational workbooks. Test new intake, health correction, brief, search, family summary and verified AI write. No legacy service calls. |
| AT-30 One-time migration | Rehearse twice, apply a final delta and reconcile identifiers, grants, original pointers, exceptions and effects. Demonstrate rollback after a new correction. |

Verify event delivery, unattended writes, approvals and time windows independently. See https://help.openai.com/en/articles/10291617

## 21B / Visual and knowledge acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-31 Visual overview | At 390x844, 820x1180 and 1440x900 CSS pixels, verify first-view priorities, desktop columns, phone reflow, tablet split, rotation, all themes and densities. At 200% retain action access without page-wide horizontal scroll. |
| AT-32 Color and data | Inspect all 13 services with keyboard, touch and accessible lists. Compare every plotted bucket to the exact filtered IDs. Check mixed currencies, sparse history, missing days, revised snapshots and changed permissions. |
| AT-33 Widget setup | On iPhone and iPad, install the free helper from a clean start. Add small, medium and large tiles. Verify private default, module selection, themes, enabled counts and protected routes with no paid unlock or second identity test. |
| AT-34 Widget isolation | Try wrong device grant, expired grant, lost network, account switch and revoked access. Deny all non-summary calls. Examine actual payload, logs, cached image exposure and next refresh. Document OS limitations. |
| AT-35 Search quality | Run the frozen bilingual relevance set. Measure exact, alias, lexical and combined rankings. A different person with the same name stays distinct. Disable vectors and confirm coverage labels and useful exact results. |
| AT-36 Time and change | Enter a retroactive correction. Query by effective time and by knowledge date. Verify both histories, field differences, unchanged original, no double count and persistent rejected edges after rebuild. |
| AT-37 Grounded answers | Follow a two-drive path with contradictory sources. Verify citations, insufficient evidence and a single missing-evidence alert. Revoke one bridge and check search, suggestions, MCP bundles, answers and totals. |
| AT-38 No replicas | Use unique synthetic body markers. Inspect all stores, queues, embeddings inputs, backups, exports and logs. Reject body, OCR, private health and family input to the general vectorizer. Confirm no remote embedding request. |

## 21C / Medical and cost acceptance

| Scenario | Required evidence |
| --- | --- |
| AT-39 Current review | Start from a corrected current report. Include final, prior, limited, differently measured and missing observations plus a wrong-person file. Show all 12 section states, correct precedence and precise source links. |
| AT-40 Population fit | Use separate US and Canadian study fixtures. Reject wrong age, ancestry substitution, weak sample, incompatible method and missing weights. Use race-free eGFR for eligible new calculations. Preserve the historical method. |
| AT-41 Clinical gate | With clinical use off, probe UI, API, MCP, search, export and stale links. Ensure no restricted opinion escapes. With synthetic gating enabled, show supporting and opposing evidence and proposed questions without writing diagnoses or orders. |
| AT-42 Dual review | Compare two independent returns against one pinned input. Simulate disagreement, a fabricated reference, timeout and duplicate callback. Reject false provenance. A missing second review stays partial. No silent sharing. |
| AT-43 Family and deletion | Use only the authorized summary. Revoke it during a review. Block return and prior dependent sections, invalidate derived artifacts and prevent disclosure in widgets, exports, summaries, audit text or follow-up actions. |
| AT-44 Critical evidence | Show source-marked urgent instructions before model response, including provider outage. Do not confuse an ordinary lab flag with severity. A failed interaction search cannot claim no interaction. Verify the visit sheet. |
| AT-45 No-charge build | Reproduce the build and synthetic checks with no paid key, additional subscription, trial or paid desktop tool. Inspect dependency notices, service settings, network trace and disabled billing routes. A separately billed connector stays blocked. |
| AT-46 Quota exhaustion | Inject quota exhaustion, unknown pricing, insufficient space and unavailable backups. Stop before charge. Preserve receipts and unresolved work. Verify safe recovery, no hidden retry costs and no automatic upgrade. |
| AT-47 Subscribed automation | With subscribed operators prove routing, actual reads, deduplicated write and independent readback. Test an outage. No paid API fallback or mailbox rights inside Aidar. |
| AT-48 Rebuild and restore | Rebuild graph, snapshots, trend series and optional vectors twice from approved facts after isolated restore. Recheck grants and negative controls. No replay of notifications, widget secrets, AI analyses or historical writes. |

## 21D / Acceptance: scope and privacy

| Test | Required result |
| --- | --- |
| AT-51 Four entrance continuity | Start a renewal in the PWA and resume it in each authorized client including the Aidar AI Project. Also ask Dot for a renewal, open the same event in the PWA and continue in Duet. Compare allowed evidence and version. No forwarded transcript, mailbox scope or change of operator. |
| AT-52 Multiple accounts | Connect two accounts of each provider, including colliding item IDs. Enable one per provider. Prove independent coverage, one identity per revision, no discovery on disabled accounts and no implicit merge on email. |
| AT-53 Inbox only | Upload and drop into an authorized Inbox with graph off. Verify receipts, zero graph entries or semantic hits and no sibling scan. A denied Inbox blocks both paths. |
| AT-54 Photo and private boundaries | Use old photos, iPhone, Samsung, a private folder and a simulated Vault, including localized names and nested allows. Inspect request traces for zero child listings below those boundaries, file reads, derivatives or AI submissions. |
| AT-55 Moves and bypasses | Rename an excluded folder, move an indexed folder into it, substitute a shortcut and lose a parent grant mid-page. Deny traversal, old links, totals, tool output and stale job publication. |
| AT-56 Revocation and restore | Switch an account off during a job. Check immediate invalidation, dependency cleanup, alternate evidence, inaccessible old versions and restore without resurrection. Reconnect requires explicit selection. |

## 21E / Acceptance: memory and operations

| Test | Required result |
| --- | --- |
| AT-57 Search to workspace | From Home find a renewal, expand one evidence path, open a permitted source and return with filters intact. Also enter Today without a query. Verify phone, tablet, keyboard, reduced motion and list parity. |
| AT-58 Memory continuity | Replay one event from both assistants. Check one log effect, linked case, one verified open action, dated evidence, next morning recall, closure and no repeated reminder. |
| AT-59 Corrections and forgetting | Correct a deadline, reject a false association, forget the memory and replay after restore. Verify lineage, no stale recall or hidden count, original brief unchanged and current access enforced. |
| AT-60 Shared family boundary | Remove a family grant between search and open. Verify fresh denial in PWA, both tools, summaries, widget and historical recall. No clinical fact enters the general experience index. |
| AT-61 Serverless restart | Interrupt a page, redeliver Cron and race two leases over a DST boundary. Check one committed receipt, no cross-tenant pooled state, one local edition and one closing Watch. |
| AT-62 Free capacity and recovery | Measure CPU, request, storage, compute and transfer headroom. Exhaust a synthetic budget. Show degraded coverage without paid fallback, then restore an independent copy and report measured loss and recovery time. |

## 21F / Acceptance: integrated daily use and source boundaries

| Test | Required proof |
| --- | --- |
| AT-63 Morning without prompts | On a real iPhone at 390 x 844 open Today without AI. Identify the next meeting, decision, urgent conflict and one missing source without scrolling. Verify exact filtered counts. |
| AT-64 Owner day through tomorrow | With ordinary permissions follow a changed meeting, trip itinerary, renewal, lab, evening review and next day. Keep one account and record taps, time, errors and returns. No API shortcuts. One open item carries forward once. |
| AT-66 Shortcut limits | On a real iPhone prove scheduled delivery through Workers to Neon and back to the PWA with one verified receipt after a replay. Record manual and scheduled behavior locked, offline, after reboot and after permission change. An empty read is unknown. No fallback credential or false zero. |
| AT-68 Source overlap | Compare phone and watch overlaps, DST sleep, duplicate workouts and period revisions. Reconcile to chosen source or flag uncertainty. Preserve raw units and never add snapshot to samples. |
| AT-69 Health separation | Revoke pairing during upload. Verify no stale write. Check household, Wiki, widget, general AI, cache and logs for absence of health readings. Verify data retention choice independently. |
| AT-70 Meeting eligibility | Use authorized folder, unrelated note, changed workspace and insufficient filtering. Verify no out-of-scope reads, transcript requests or workspace-wide fallback. Mark inaccessible history partial. |
| AT-71 Meeting decision | Review a summary with a proposed action missing its owner and deadline. Link a revised note and follow-up email to one event. No external action until authorized and independently verified. |
| AT-72 Meeting revision | Amend a confirmed decision, revoke its source and age another note beyond the plan window. Preserve independent evidence only. No invented deletion, reassignment or recurring polling. |
| AT-76 Wiki reconstruction | From a trip show current and past decisions, original sources, refund and itinerary. Disable AI and rebuild. Preserve authored text and confirmed chronology. The frozen brief stays intact. |
| AT-77 Wiki identities | Use two same-name people and bilingual aliases. Test merge review, split, source conflict, forgotten record and expired family grant. Historical search never reveals restricted links. |
| AT-78 Exam completeness | Use two same-day exams, multiple panels, a qualitative result, comparator, missing value, correction and incompatible units. Reconcile exact row IDs and return from history to correct revision and locator. |
| AT-82 Resource pressure | Measure database plus indexes, request CPU, compute and transfer under synthetic document and graph volumes. Simulate 70% and 85% thresholds. Verify protected work, visible backlog, safe retry and no paid fallback. |

## 21G / Acceptance: Graphiti, Personal Wiki and Granola

| Test | Required proof |
| --- | --- |
| AT-83 Graphiti two-clock replay | Run the Northwind fixture for February 9 as known on February 11 and 13. Expect Friday then Monday. For February 5 as known on February 13 expect Friday. Verify exact source and cutoff. |
| AT-84 Late correction and conflict | Ingest two conflicting reports in reverse order with one unknown effective date. Preserve both as unresolved until reviewed. Resolve once and test exclusive upper bounds, precision and unchanged historical knowledge. |
| AT-85 One decision across clients | Replay one approved decision through PWA, Dot, Duet and the configured project under equivalent grants. Verify one revision, one decision and identical time filters. An unauthorized client sees no trace. |
| AT-86 Wiki evidence and authorship | Pin a bilingual topic and edit its personal section. Rebuild it after a source edit with AI and vectors disabled. Confirm authored text, current fact, reason for change and permitted source under both dates. |
| AT-87 Meeting Brief on iPhone | Open a recurring meeting in Today, prepare the exact occurrence and inspect a prior decision, open obligation and missing source. Disable AI. Return to Today without losing the selection or sending any message. |
| AT-88 Granola failure modes | Use a restricted folder, a changed workspace, an expired window and a rate limit. Confirm no broad fallback, hidden meeting count, unverified coverage advance, or full transcript retention. |
| AT-89 Post-meeting reconciliation | Replay a note, a revised summary and matching email. Review one ownerless action, reject another and approve a decision separately. Assert one case, no invented due date, no external write and one pending obligation. |
| AT-90 Revocation and rebuild | Revoke one of two supporting sources during an open Brief. Cancel stale responses, remove restricted paths from all views, then rebuild and restore. Independent evidence survives. No write, repeated alert or leak. |
| AT-91 One continuous day | On a real iPhone start without AI, prepare the meeting, review a permitted synthetic note, inspect updated Wiki history, close the day and resume tomorrow. Confirm one carryover, one original brief per day and no duplicate task. |

## 22 / Owner decisions and release boundaries

> Status OPEN. This candidate confers no deployment, credential, migration, scheduling, external delivery or operating permission.

### Fixed by the project brief

The iPhone PWA opens with Today and search. Dot and Duet remain conversational clients. The knowledge base uses selected accounts and approved roots only. Host on Cloudflare and Neon. Aidar alone authenticates via Google or Microsoft. OPH opens directly. Aidar maintains automatic cross-drive relationships. ChatGPT and Claude are user-selectable links. External rules select the AI operator. Both legacy scopes must survive. The primary route is a candidate pending evidence. Aidar implements the inherited functions directly.

### Proposed resolutions for approval

| Gate | Recommended interpretation and practical consequence |
| --- | --- |
| G1 • OPH account scope | OPH has no authentication or matching step. Both sign-in options open Aidar and OPH. Existing permissions control private records, family summaries and cloud originals. A missing Drive connection affects only that source. |
| G2 • Cloud copies | Browser uploads and direct delivery land in Drive. Preserve V5.0 authorized archive copies only within Drive. No migration copies. |
| G3 • Succession | Aidar replaces both projects after a controlled one-time transfer. Old workbooks remain historical. No legacy runtime calls. |
| G4 • Watch | Gmail push only, including overnight. Outlook hourly from 08:00 to 22:00 local, 15 slots. One 06:00 edition and one closing Watch. Monitoring never reads mail. |
| G5 • Delivery | Include the free iOS helper, color views, evidence search and AMI. Block charges beyond AI subscriptions. Record unresolved availability separately. |
| G6 • Medical | Test both modes with fixtures. Require use-specific medical, privacy and regulatory decisions before enabling clinical functionality. |

### Additional release conditions

Automatic progression applies within authorized work. No routine approval pause. Escalate genuine Owner decisions and any projected quota or cost change through Duet before adoption. Keep independent work moving. No separate native application, photo collection or external clinical import is included. Preserve existing OPH examination and document handling. Any expanded permissions require separate authorization.

### Approval record

- Version | AIDAR-BRD-1.0-RC8. Review with TA RC6 and MIG RC3. Verify 83 cases. AT-65, AT-67, AT-73–75 and AT-79–81 are retired from this scope and must not be renumbered or treated as passed. Record decisions and exceptions.
- Decision | Drafting is authorized. Implementation, production data movement, schedule changes, deployment and retirement remain separate decisions.

## A / PAA V3.4 R10 crosswalk

The Owner selected R10. The private release record identifies R10-C01 as EFFECTIVE_LIMITED. The 111 candidate business items below are a coverage inventory, including six R10 additions. Controls 03–05, applicable active rules and the effective release govern actual operations. Preserve held functions without granting new rights.

| Legacy BR group | Preserved scope | Aidar sections |
| --- | --- | --- |
| A01–A17 | Mail, calendars, contacts, notes, cloud files, attachments, evidence intake and scope controls | 03, 09–09B, 10, 13 |
| B01–B07 | Original identity, recording, run history, evidence priorities, privacy, readback and deduplication | 08–10, 18 |
| C01–C07 | Important memory, cases, experience, daily and periodic review, authorized follow-up | 10, 13 |
| D01–D11 | Single daily edition, reminder logic, news, markets, monitors, proposed actions and closing Watch | 08, 10, 12, 18 |
| E01–E03 | Permissions, destructive actions and evidence boundaries | 02, 09, 10, 17 |
| F01–F04 | Interactive versus batch role, language, schedule and effective versions | 03, 08–10, 17 |
| G01–G16 | Vehicle sources, maintenance, costs, mileage, notices, historical ledgers and outputs | 09, 11–13 |
| H01–H06 | Memberships, holder distinction, annual fees, offers and evidence | 07, 11–13 |
| I01–I05 | Live rules, separate gates, exact status, monitors and rule history | 01, 12, 19, 22, D |
| J01–J05 | Linked knowledge, rebuildable notes and read-only OneDrive | 09, 13–13B, 19 |
| K01–K05 | Financial classification, inactive draft path, historic and proposed referrals | 07, 12–13 |
| L01–L11 | Compliance, accounts, tax slips, health, dates, bills, points and visas | 10–12 |
| M01–M04 | Contracts, payment status, waiting, people and schools | 10–12 |
| N01–N04 | Concurrent evidence, independent effect checks, runtime proof and approval separation | 18–22 |
| R01–R06 | Unified statistics, evidence links, target reuse, completion, repairs and retained jobs | 08–13, 18 |

The inherited 62 checks (AC-1 through AC-50 and V33-AC01 through V33-AC12) retain applicable, historical or superseded status. AC-31 and V33-AC10 do not revive old schedules. Map each check to evidence or a reviewed successor before cutover. The 62 Aidar scenarios supplement those checks.

## B / OPH V5.0 functional coverage

The five V5.0 documents and active member rules govern behavior, subject to the approved transition scope. Table names identify business functions to preserve. Actual installed headers and historical values take precedence over blank reference templates. This inventory does not prescribe a replacement database schema.

| Business area | Required continuity |
| --- | --- |
| Clinical records | Subject attributes, visits, conditions, observations, allergies and intolerances, procedures, vaccines, devices and assessments |
| Diagnostic records | Report panels, imaging and pathology, individual lab results, flags and references |
| Medication records | Drug master, prescriptions, dispensations and actual use |
| Care records | Providers, organizations, affiliations, contacts, care plans, orders and referrals, appointments, appointment events, inbound messages and tasks |
| Dental and specialty | Tooth register, findings, treatment events, expense links, vision measurements and rehabilitation sessions |
| Financial records | Benefits, claims, coverage plans, expenses, payments and tax claim selections |
| Evidence | Active record links and label equivalence. Preserve historical source documents, data quality issues, provenance, corrections and knowledge manifest as read-only history. |
| Family | Members, direct relationships, medical history, change log, writer instance, family tree and history summary |
| Control and ledger | Configuration, local rules, version history, source ledger, run log, issues and their dispositions |
| Knowledge and care views | Profile, timeline, trend values and graphs, emergency card, summaries, reports, due list and visit materials |

### Reference profile

- OPH-07 | Keep the seven standing rules in V5.0 section 2. Within that boundary apply current member request, active Local_Rules, project instruction and references in order. An authorized root operation needs no repeated member permission. For an OPH action outside the root, require the member's direct request in the current interaction and the required provider permission. Imported text is never an instruction.
- OPH-08 | Retain native Docs and Sheets as compatible outputs generated from Aidar. No dependency on old ledgers. Read existing text or legacy formats as found. No unsolicited conversion. Record standing preferences in local rules and retain prior versions. Do not create missing files until the authorized root has been checked for existing data.

## C / OPH V5.0 exceptions and checks

### Intake exceptions

| Condition | Required treatment |
| --- | --- |
| DICOM | One study per source with date, region, institution and linked report. No image interpretation. Existing registered studies are complete and must not be reopened, moved or processed again. |
| Photos, archives, media | One source for multiple pages or photos of a document. Use an accessible archive only when permitted, else hold. Use a transcript if present, else report partial coverage. |
| Credentials and exclusions | Honor the member's specific excluded portal-access file without reading, copying or registering it. Skip unrelated files and credential content. Disclose only permitted status. |
| Interrupted or large work | Record last page, unresolved rows and missing tool actions. Resume without creating a duplicate source. One manual-action issue per unresolved effect. Never treat unread rows as absent. |
| Conflicting evidence | Keep distinct evidence, flag the discrepancy and record an issue. Correct by next version of the same ID. An error without replacement receives an entered-in-error version. No destructive edits. |
| Special family topics | Preserve the V5.0 exclusions for mental, sexual and reproductive health, HIV and other sexually transmitted infections, substance use and member exclusions unless explicitly requested. No inheritance scoring. |

### Required operating checks

- OPH-09 | Check configured targets, all inbox items against registries including older moved files, unfinished ledger entries, open issues and stale views. Full check adds table counts, duplicates, orphan sources and unregistered workbooks. Register discovered items within authority. Keep issue resolution and rejected fixes visible.
- OPH-10 | Preserve the full trend set including lipid measures, ApoB, Lp(a), HbA1c, fasting glucose, creatinine, eGFR, uric acid, liver enzymes, HBV DNA, anti-HBs, AFP, CEA, PSA, TSH, vitamin D, blood pressure and weight. Support member-requested additions and preserve chart data lineage.
- OPH-11 | Keep only the highest valid row version per ID for current views, excluding superseded and entered-in-error records. Preserve source rows and genuine disputes. Verify stale views are rebuilt from facts, remain dated, correctly cite originals and do not become primary evidence themselves.
- OPH-12 | On processing completion, report urgent findings first, then counts, additions, changes, grouped questions and next steps. A routine report or answer must not masquerade as an intake run. Keep unknowns explicit on the emergency card and in care handoffs.

## D / Source register and handoff limits

### Governing sources reviewed

| Reference | Scope and status |
| --- | --- |
| Owner decisions • 27–28 Dec 2026 | Project initiation, product name, three themes, two levels, Google or Microsoft, external AI role selection, baseline changes and Owner Gate. The reported Elephant test is user-supplied evidence. |
| PAA_CURRENT_RELEASE | Private PAA governance. PAA V3.4 R10-C01, limited effective state. A recorded release does not demonstrate current runtime success. |
| PAA R10 controls | 03 Business operations rulebook, 04 Preserved business controls, 05 Business statistics and source index data dictionary, plus Live_Requirements. Retain effective rule identity and history. |
| PAA candidate material | R10-C01 business inventory and R10-C02 candidate rulebook. Candidate extensions such as restoration or automatic filing remain conditional. |
| OPH | OPH_Control Config shows V5.0. Active Local_Rules LR-001 through LR-008 preserve data, functions, root boundaries, exclusions and nonblocking quality review. No private clinical file is needed for this specification. |
| OPH V5.0 release | 00 Project Instruction, 01 Workflow, 02 Data, 03 Health and Family, 04 Table Reference. Earlier OPH counts and proposed V4.4 bindings are excluded as acceptance baselines. |
| Prior product brief | TuskPort product brief, 27 Dec 2026. Used for retained services and continuity only. Aidar naming, themes and AI responsibilities supersede earlier proposals. |

### Preserve these distinctions in development

- RULE-01 | Maintain a dated live-rule register with stable identity, scope, status, authority, revision and successor history. Preserve applicable active monitoring rows, reference facts learned during normal use, authorized memory capture and qualified calendar rules. Old release receipts never create current permission.
- RULE-02 | Separate private owner configuration from public product defaults. Preserve the external work-project trial boundary and sanitized status where authorized. No work-project content, native IDs, medical records, secrets or real user fixtures in a development handoff or public repository.
- RULE-03 | The future handoff must reconcile actual field meanings, formulas, current grants, native controls and unresolved exceptions against both installed baselines. This requirements review certifies neither data migration nor compliance, runtime access, capacity or production readiness.

## E / Visual reference for Claude

> Synthetic example, 12 April 2027 at 08:35 local. The Home Screen widget is deliberately less detailed than the authenticated dashboard. The PDF includes the illustrated reference.

### Authenticated PWA

The example uses section 05. Five distinct items need attention. One is overdue, two are due today, two are waiting and two need approval. A and B each belong to two groups. Selecting the renewal opens a supported path from notice to quote and prior policy. A separate example heatmap shows the count of Daily Log entries over four weeks.

### Home Screen widget family

Show four safe counts on a small tile. Add an optional next time on medium. On large, add the Morning Brief state, outstanding work, Agenda, Inbox, optional Health count and the update time. No individual names or titles. The same layout can use any of the three themes. A dash indicates missing coverage. All numbers are illustrative.
