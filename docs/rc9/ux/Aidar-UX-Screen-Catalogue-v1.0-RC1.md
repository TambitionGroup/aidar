# Aidar UX Screen Catalogue V1.0 RC1

| Field | Value |
| --- | --- |
| Document ID | AIDAR-UX-SCR-1.0-RC1 |
| Date | 2027-01-01 |
| Status | The versions at `72a5137`, `03007bc`, `46421f0`, `877028f`, `c5e3bcc`, `fd33731`, `1310a2f`, `8e1eb5a`, `0cf1e37` and `c1e68e8` passed their independent review. The small changes after it, with the account sheet as the newest view, were checked by the builder only. |
| Purpose | Publishes the screen IDs of the UX track and maps each one to the surface keys of Shared IDs section 08. Closes GAP-016. |
| Read with | UX Specification V1.0 RC1, Screen Data Contract V1.0 RC1 (CSV), the mockups in `mockups/` |
| Surface keys from | `Aidar-Shared-IDs-and-Fixtures-v1.0-RC9.md` at `6af9165`, draft pull request 1, which passed its review |

All data shown in the mockups is invented.

## 01 / The ID scheme

| Rule | Detail |
| --- | --- |
| Form | `SCR-` followed by a name in capitals, for example `SCR-HOME` |
| Owner | The UX track. Other tracks cite a screen ID and do not change it. |
| Stability | An ID is never reused for another screen. A retired screen keeps its ID with the status RETIRED. |
| Relation to surface keys | A surface key (SUR-) says what must exist. A screen ID says where it is shown. One screen can carry several surface keys, and one surface key can be shown on several screens. |
| States | A state is not a screen. Empty, partial, stale, unknown, unavailable and failed are states of a screen (specification section 06). Two exceptions have their own ID because a tester must be able to name them: SCR-EMPTY and SCR-NOT-FOUND. |
| Variants | A variant is written after a slash, for example `SCR-DETAIL/renewal`. |
| Status values | DRAWN: shown in the mockups. SPECIFIED: described in the specification, not drawn. |

## 02 / Screens that are drawn

Routes are the routes of the mockup (`mockups/index.html#/route`). They are not the routes of the product.

| Screen ID | Name | Mock route | Surface keys | Specification | Screenshots |
| --- | --- | --- | --- | --- | --- |
| SCR-HOME | Today | `#/home` | SUR-HOME | 03 | 01 to 11, 35, 36, 40 |
| SCR-ATTENTION | Needs attention list | `#/attention` | SUR-ATTENTION | 04 | 12 |
| SCR-DETAIL | Record detail | `#/item` | SUR-DETAIL | 05.1, 05.2 | 13 |
| SCR-DETAIL/renewal | Record detail, renewal in February | `#/renewal` | SUR-DETAIL | 05.1, 05.2 | 15 |
| SCR-DETAIL/trip | Record detail, a trip | `#/trip` | SUR-DETAIL, SUR-SVC-02 (one record) | 05.5 | 39 |
| SCR-DETAIL/urgent | Record detail, an urgent notice | `#/notice` | SUR-DETAIL, SUR-HEALTH-HOME (critical first) | 03.7 | 41 |
| SCR-EVIDENCE | Evidence sheet with local map | `#/evidence` | SUR-DETAIL, SUR-GRAPH (local map only) | 05.3 | 14, 37 |
| SCR-AGENDA | Agenda, waiting and undated items | `#/agenda` | SUR-AGENDA, SUR-TASKS (summary) | 16.1 | 16 |
| SCR-MEETING-BRIEF | Meeting Brief | `#/meeting` | SUR-MEETING-BRIEF | 17.1 | 17 |
| SCR-MEETING-REVIEW | Meeting claim review | `#/review` | SUR-MEETING-REVIEW | 17.2 | 18 |
| SCR-KNOWLEDGE | Knowledge home | `#/knowledge` | SUR-WIKI-INDEX, SUR-KNOW-HEALTH | 18.1 | 19 |
| SCR-WIKI | Wiki page | `#/wiki` | SUR-WIKI | 18.2 | 20 |
| SCR-HISTORY | Two-clock history | `#/history` | SUR-HISTORY | 18.3 | 21 |
| SCR-HEALTH | Health home | `#/health` | SUR-HEALTH-HOME | 20.1 | 22 |
| SCR-HEALTH/said | Said, not confirmed: health statements from an AI client | `#/said-health` | SUR-HEALTH-HOME, SUR-HEALTH-PROFILE | 20.16 | 67 |
| SCR-HEALTH/urgent-entry | Record something urgent | `#/urgent-entry` | SUR-HEALTH-HOME | 20.16 | 68 |
| SCR-EXAM | One examination | `#/exam` | SUR-HEALTH-EXAM | 20.2 | 23 |
| SCR-RESULT-HISTORY | Result history and trend | `#/trend` | SUR-HEALTH-RESULT-HISTORY, SUR-HEALTH-TRENDS | 20.3 | 24 |
| SCR-VISIT-BRIEF | Visit Brief | `#/visit` | SUR-VISIT-BRIEF | 20.4 | 25 |
| SCR-INBOX | Inbox and upload | `#/inbox` | SUR-INBOX | 21.1 | 26 |
| SCR-MENU | All of Aidar | `#/services` | Entry to SUR-SVC-01 to SUR-SVC-13, SUR-BRIEF, SUR-LOG, SUR-SOURCES, SUR-RULES, SUR-ACTIVITY, SUR-SETTINGS, SUR-WIDGET | 02.1 | 27 |
| SCR-SERVICE | Service workspace, shown for SVC-04 | `#/service` | SUR-SVC-01 to SUR-SVC-13 | 14 | 28 |
| SCR-SERVICE/stated | Said by you: facts without a document | `#/stated` | SUR-SVC-02 to SUR-SVC-12 | 14.1 | 70 |
| SCR-BRIEF | Morning Brief | `#/brief` | SUR-BRIEF | 15.1 | 29 |
| SCR-LOG | Daily Log | `#/log` | SUR-LOG | 15.2 | 30 |
| SCR-SEARCH | Search and workspace | `#/search` | SUR-WORKSPACE | 19 | 31 |
| SCR-SOURCES | Sources and coverage | `#/sources` | SUR-SOURCES | 21.2 | 32 |
| SCR-SOURCES/mail-read | Mail read on request, results | `#/mail-read` | SUR-HOME, SUR-SOURCES | 21.9 | 76 |
| SCR-SOURCES/mail-setup | Setup of the mail buttons | `#/mail-setup` | SUR-SOURCES | 21.9 | 77 |
| SCR-WIDGET | Home Screen widget, three sizes | `#/widget` | SUR-WIDGET | 12 | 34 |
| SCR-TASKS | Tasks and dates | `#/tasks` | SUR-TASKS | 16.3 | 43 |
| SCR-TASKS/item | One open item, its states, and the closed items | `#/task-item` | SUR-TASKS | 16.3 | 71 |
| SCR-PROPOSALS | Proposals and approvals | `#/proposals` | SUR-PROPOSALS | 05.2, 16.2 | 44 |
| SCR-PROPOSALS/said | Said in an AI client: entries, rules and changes that wait | `#/said` | SUR-PROPOSALS | 16.4 | 66 |
| SCR-PROPOSALS/change | Changes you asked for: a record, a calendar entry, a task, a rule, a limit | `#/said-change` | SUR-PROPOSALS | 16.5 | 69 |
| SCR-DETAIL/differs | Aidar and the calendar differ: both values and the answer | `#/differs` | SUR-DETAIL, SUR-PROPOSALS | 16.6 | 81 |
| SCR-DETAIL/case | One case: close, correct, reopen | `#/case-close` | SUR-DETAIL, SUR-LOG | 16.7 | 82 |
| SCR-SOURCES/at-once | What counts at once, per AI client | `#/at-once` | SUR-SOURCES | 21.11 | 83 |
| SCR-HOME/account | Your account: sign out, another account, scope | `#/account` | SUR-HOME, SUR-SETTINGS | 21.12 | 84 |
| SCR-MONITORS | Product and market monitors | `#/monitors` | SUR-MONITORS | 15.3 | 42 |
| SCR-ACTIVITY | Activity and Run Log | `#/activity` | SUR-ACTIVITY | 21.4 | 45 |
| SCR-STATS | Statistics and periodic summaries | `#/stats` | SUR-STATS | 21.5 | 46 |
| SCR-RULES | Rules and approvals | `#/rules` | SUR-RULES | 21.6 | 47 |
| SCR-SETTINGS | Settings | `#/settings` | SUR-SETTINGS | 21.7 | 48 |
| SCR-HEALTH-PROFILE | Health profile | `#/profile` | SUR-HEALTH-PROFILE | 20.7, 20.8 | 49 |
| SCR-HEALTH-PROFILE/reported | Reported by you: health facts without a source document | `#/own-health` | SUR-HEALTH-PROFILE, SUR-HEALTH-MEDS | 20.17 | 72 |
| SCR-HEALTH-INTAKE | Health intake | `#/intake` | SUR-HEALTH-INTAKE | 20.9 | 50 |
| SCR-HEALTH-MEDS | Medicines | `#/meds` | SUR-HEALTH-MEDS | 20.10 | 51 |
| SCR-HEALTH-DUE | Due and follow-up | `#/due` | SUR-HEALTH-DUE | 20.11 | 52 |
| SCR-AMI | Medical review | `#/ami` | SUR-AMI | 20.12 | 53 |
| SCR-HEALTH-CARD | Emergency card | `#/card` | SUR-HEALTH-CARD | 20.6, 20.7 | 54 |
| SCR-HEALTH-SUMMARIES | Summaries, topics and question sheet | `#/summaries` | SUR-HEALTH-SUMMARIES | 20.13 | 55 |
| SCR-HEALTH-SUMMARIES/topic | The page of one topic | `#/topic` | SUR-HEALTH-SUMMARIES | 20.13 | 73 |
| SCR-HEALTH-SUMMARIES/report | Kept health reports | `#/report` | SUR-HEALTH-SUMMARIES | 20.13 | 74 |
| SCR-HEALTH-SYNC | Apple Health sync | `#/sync` | SUR-HEALTH-SYNC | 20.14 | 56 |
| SCR-FAMILY | Family health space | `#/family` | SUR-FAMILY | 20.15 | 57 |
| SCR-FAMILY/change | Change the family record | `#/family-change` | SUR-FAMILY | 20.15 | 75 |
| SCR-SIGNIN | Sign-in | `#/signin` | SUR-SIGNIN | 21.3 | 58, 61 |
| SCR-SIGNIN/not-listed | Account not on the access list | `#/signin-refused` | SUR-SIGNIN | 21.3 | 78, 79 |
| SCR-SIGNIN/ends | End of Microsoft sign-in, for the owner | `#/signin-end` | SUR-HOME | 21.10 | 80 |
| SCR-ALLOW | Allow an AI client | `#/allow` | SUR-ALLOW-CLIENT | 21.8 | 59 |
| SCR-ALLOW/more | Allow an AI client, one that has access asks for more | `#/allow-more` | SUR-ALLOW-CLIENT | 21.8 | 60 |
| SCR-GRAPH | Cross-drive graph and its list | `#/graph` | SUR-GRAPH | 18.4 | 62 |
| SCR-HEALTH-TIMELINE | Health timeline | `#/timeline` | SUR-HEALTH-TIMELINE | 20.5 | 63 |
| SCR-HEALTH-EXPENSES | Health expenses | `#/expenses` | SUR-HEALTH-EXPENSES | 20.5 | 64 |
| SCR-CLIENT | The same records in ChatGPT or Claude. A picture of an AI client, not a screen of the web app. | `#/client` | SUR-CLIENT | 21.3 | 65 |
| SCR-EMPTY | First use, nothing connected | any route with `scenario=first` | SUR-HOME and every other surface in its first-use state | 06.3, 21.3 | 06 |
| SCR-NOT-FOUND | A link outside the person's scope | `scenario=first#/item` | Every surface in its denied state | 02.3, 21.3 | 38 |
| SCR-STATES | Status vocabulary and state designs. A design reference, not a product screen. | `#/states` | None | 06, 07 | 33 |

## 03 / Screens that are specified and not drawn

None. All 47 screens have a drawing. Parts of a screen that are not drawn are listed in section 05 and in Specification 22.5.

SCR-CLIENT is not a screen of the web app. It is listed so that the surface key has an owner in this catalogue. The drawing shows what an AI client may say and how it leads back to Aidar. Its content is fixed by the shared contracts of the architecture track.

SCR-ALLOW and SCR-MONITORS have surface keys of their own since `4e870ab`: SUR-ALLOW-CLIENT and SUR-MONITORS.

## 04 / Surface key to screen

Every surface key of Shared IDs section 08 appears once in this table.

| Surface key | Screen ID | Status |
| --- | --- | --- |
| SUR-SIGNIN | SCR-SIGNIN, SCR-SIGNIN/not-listed | DRAWN |
| SUR-HOME | SCR-HOME, SCR-EMPTY; the mail buttons open SCR-SOURCES/mail-read, and the notice for the owner opens SCR-SIGNIN/ends; the monitors section opens SCR-MONITORS | DRAWN |
| SUR-ATTENTION | SCR-ATTENTION | DRAWN |
| SUR-WORKSPACE | SCR-SEARCH | DRAWN |
| SUR-DETAIL | SCR-DETAIL, SCR-DETAIL/differs, SCR-DETAIL/case, SCR-EVIDENCE | DRAWN |
| SUR-BRIEF | SCR-BRIEF, and a section of SCR-HOME; the monitors section opens SCR-MONITORS | DRAWN |
| SUR-MONITORS | SCR-MONITORS; a section of SCR-HOME and of SCR-BRIEF opens it | DRAWN |
| SUR-LOG | SCR-LOG, and a section of SCR-HOME | DRAWN |
| SUR-TASKS | SCR-TASKS; summary on SCR-AGENDA and SCR-HOME | DRAWN |
| SUR-AGENDA | SCR-AGENDA, and a section of SCR-HOME | DRAWN |
| SUR-PROPOSALS | SCR-PROPOSALS; one proposal is also the lead card of SCR-HOME in the scenario `day02` | DRAWN |
| SUR-INBOX | SCR-INBOX, and a section of SCR-HOME | DRAWN |
| SUR-SVC-01 | SCR-SERVICE, SCR-BRIEF | DRAWN as SCR-BRIEF |
| SUR-SVC-02 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-03 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-04 | SCR-SERVICE | DRAWN |
| SUR-SVC-05 | SCR-SERVICE, opens SCR-HEALTH | DRAWN as SCR-HEALTH |
| SUR-SVC-06 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-07 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-08 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-09 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-10 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-11 | SCR-SERVICE, link card | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-12 | SCR-SERVICE, link card | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-SVC-13 | SCR-SERVICE | SPECIFIED, card DRAWN on SCR-HOME |
| SUR-GRAPH | SCR-GRAPH; local map on SCR-EVIDENCE | DRAWN |
| SUR-KNOW-HEALTH | SCR-KNOWLEDGE | DRAWN |
| SUR-WIKI | SCR-WIKI | DRAWN |
| SUR-WIKI-INDEX | SCR-KNOWLEDGE | DRAWN |
| SUR-HISTORY | SCR-HISTORY | DRAWN |
| SUR-MEETING-BRIEF | SCR-MEETING-BRIEF | DRAWN |
| SUR-MEETING-REVIEW | SCR-MEETING-REVIEW | DRAWN |
| SUR-HEALTH-HOME | SCR-HEALTH | DRAWN |
| SUR-HEALTH-PROFILE | SCR-HEALTH-PROFILE | DRAWN |
| SUR-HEALTH-TIMELINE | SCR-HEALTH-TIMELINE | DRAWN |
| SUR-HEALTH-TRENDS | SCR-RESULT-HISTORY | DRAWN |
| SUR-HEALTH-EXAM | SCR-EXAM | DRAWN |
| SUR-HEALTH-RESULT-HISTORY | SCR-RESULT-HISTORY | DRAWN |
| SUR-HEALTH-MEDS | SCR-HEALTH-MEDS | DRAWN |
| SUR-HEALTH-DUE | SCR-HEALTH-DUE | DRAWN |
| SUR-HEALTH-CARD | SCR-HEALTH-CARD | DRAWN |
| SUR-HEALTH-EXPENSES | SCR-HEALTH-EXPENSES | DRAWN |
| SUR-HEALTH-INTAKE | SCR-HEALTH-INTAKE | DRAWN |
| SUR-HEALTH-SUMMARIES | SCR-HEALTH-SUMMARIES | DRAWN |
| SUR-VISIT-BRIEF | SCR-VISIT-BRIEF | DRAWN |
| SUR-AMI | SCR-AMI | DRAWN |
| SUR-HEALTH-SYNC | SCR-HEALTH-SYNC; status line on SCR-HEALTH | DRAWN |
| SUR-FAMILY | SCR-FAMILY | DRAWN |
| SUR-STATS | SCR-STATS; charts on SCR-SERVICE and SCR-LOG | DRAWN |
| SUR-SOURCES | SCR-SOURCES, SCR-SOURCES/mail-read, SCR-SOURCES/mail-setup; a new AI client is allowed on SCR-ALLOW | DRAWN |
| SUR-RULES | SCR-RULES | DRAWN |
| SUR-ACTIVITY | SCR-ACTIVITY | DRAWN |
| SUR-SETTINGS | SCR-SETTINGS, SCR-HOME/account; appearance controls on SCR-STATES | DRAWN |
| SUR-WIDGET | SCR-WIDGET | DRAWN |
| SUR-CLIENT | SCR-CLIENT; access is given on SCR-ALLOW | DRAWN |
| SUR-ALLOW-CLIENT | SCR-ALLOW, SCR-ALLOW/more | DRAWN |

Count: 56 surface keys (43 single keys and the 13 service keys). 46 are drawn in full. The other 10 are specified, each with its card drawn. All 10 are service keys: they share the one workspace design of SCR-SERVICE, and Specification 14 gives the content of each.

## 05 / States drawn for each screen

| Screen ID | States drawn | States specified and not drawn |
| --- | --- | --- |
| SCR-HOME | Partial coverage (seeded, day02), full coverage (next, s05), verified quiet, first use, offline with the coverage gap kept, urgent notice first; mail buttons: read, no new mail, reading, not started, off while offline, absent without a mail account; Microsoft sign-in ends in 24 days | Failed refresh, sign-in expired, no health access, two urgent notices |
| SCR-ATTENTION | Full, partial with a note, urgent notice at position 1, first use | Stale |
| SCR-DETAIL | Verified with missing evidence, deferral, reported by mail and then verified, a changed trip, an urgent notice with the text for a newer report without the mark | Stale-version refusal, conflict between sources |
| SCR-EVIDENCE | Three sources, one suggested link | Original cannot be opened |
| SCR-AGENDA | Overlap, waiting, undated | Proposed appointment, calendar snapshot stale |
| SCR-MEETING-BRIEF | Partial note history with the start date of the window | The five failure modes of fixture FX-MEETING |
| SCR-MEETING-REVIEW | Accepted, rejected, pending with four answers | Corrected and deferred claim after the answer; changed claim after a later note revision |
| SCR-KNOWLEDGE | Open items in Knowledge Health | Disputed fact |
| SCR-WIKI | Corrected fact, pinned line, authored section | Withheld fact (nothing is shown, by rule) |
| SCR-HISTORY | Current, with three answered questions | Not recorded only; stale-version refusal |
| SCR-HEALTH | New result, one missed sync slot, critical first (scenario `urgent`); statements that wait: severe, without an answer, a choice of record, a current list, a family condition, a condition that may be felt now; the safety text on the page itself while one of them waits, as a reference; the urgent entry from an AI client, after the choice, on first use and without a connection | Sync unavailable; no current value |
| SCR-EXAM | Corrected report, missing value, limit value, second laboratory | Preliminary only |
| SCR-RESULT-HISTORY | Two points with reference band; second unit kept apart; tests to follow, as a reference | One point (table only) |
| SCR-VISIT-BRIEF | Sections recorded, not recorded and left out; missing row; corrected and final reports | No prior visit known; source not available; recorded as none; no current value |
| SCR-INBOX | Received, pending review, partially read, failed, complete; the question about a file that was named in a chat, and the kinds of record to add, as a reference | Upload interrupted and resumed |
| SCR-SERVICE | Verified with a missing payment record; seven facts without a document, a document that arrives, and one that is not clear | No source connected |
| SCR-BRIEF | Delivered, with one unverified source | Withheld item notice; partial later edition |
| SCR-LOG | Completed, waiting, failed, deferred, pending, approval; counts at three times of the day; an entry that an AI client reported, with and without a named time, confirmed, corrected and withdrawn, as a reference | Correction linked to its predecessor |
| SCR-SEARCH | Strongest match with one gap; one source excluded by settings | No results; delayed indexing; health redirect |
| SCR-SIGNIN | First visit and return, in English and Chinese; the cases as a reference; an account that is not listed, in English and Chinese; the end of Microsoft sign-in with its four levels as a reference | Number copied; opened without a number |
| SCR-ALLOW | First request with health asked for and off; one that has access asks for more; health switched on, a client that Aidar cannot recognize, and the cases after the answer as a reference | Health not asked for; medical review asked for |
| SCR-SOURCES | One disconnected source; connected and never read; state per folder class; two AI clients, one with health; who does each kind of daily work, and what stands there when nobody does; mail on request: last reading done, running and not started, its eleven button states and seven reasons as a reference; the setup made, its messages as a reference | Daily work left open by the person; paused; cleanup in progress |
| SCR-WIDGET | Fresh, stale | Private start tile; partial with a dash |
| SCR-TASKS | Open, waiting, no date; 14 dated items; changed bill; planning checks; vehicle estimate; one item that waits, the closed items, and an item where the word of the person is not enough | Overdue item; lapsed and retired dates; Todoist not available |
| SCR-PROPOSALS | Awaits you; approved and failed at the provider; found in mail; list approved as one revision; a correction that waits beside the approved appointment; what each item of a list allows after the approval, as a reference; what was said in an AI client: nothing missing, a field missing, a similar record, a rule, a calendar change; a change beside the present value, a record that changed meanwhile, not yet at the provider, withdrawing with and without an answer, written late, why a change would not be written | Superseded revision; expired after seven days; duplicate found before the write |
| SCR-DETAIL/differs | Open, with a value read at the provider; the three states and seven cases as a reference | Answered; no entry at the provider; value before the change |
| SCR-DETAIL/case | Open, before closing; cases as a reference | Closed; corrected; reopened |
| SCR-SOURCES/at-once | One of three on; two entries that counted, one with a similar record; a client without the right to search | All off |
| SCR-HOME/account | Signed in, offline with both buttons off, first use without a scope choice | Sign-out did not arrive; the question about text that was not sent |
| SCR-MONITORS | Clear, close, reached, no limit, several limits on one product, market closed, derived rate | Value missing or not verified; limit not verified; close check switched off. The words are fixed in Specification 15.3 and the 16 fixture cases are checked in code. |
| SCR-ACTIVITY | Complete, partial, blocked, failed; verified, uncertain and prepared effects; open exceptions; refused request; two log entries of an AI client | No runs yet; filter by effect, receipt |
| SCR-STATS | Total with its rows; rows not counted; not comparable; summary schedule | Partial refresh with the last verified snapshot; period without data |
| SCR-RULES | Active, proposed, paused, ended; open decision; change of the words; change of a limit before saving; a new rule before saving; who may write and activate a rule, as a reference; limited test not run | Refused change after a newer version; replaced rule |
| SCR-SETTINGS | Appearance, card order, connections, widget access, offline rule, data actions | Export ready, expired, failed; closure confirmed with the last day to cancel |
| SCR-HEALTH-PROFILE | Recorded and not recorded parts; nine facts that the person reported, two blood types in conflict; open question; record without a current value; a current entry beside a gap, as a reference | Refresh needed |
| SCR-HEALTH-INTAKE | Seven outcomes; two questions; record check; no urgent mark in the pages read, with the unread files counted | Error; urgent finding first; every file read in full |
| SCR-HEALTH-MEDS | Prescribed, dispensed and in use apart; run-out date and its absence; not checked; single doses that the person reported | Stopped medicine; medicine without a current value |
| SCR-HEALTH-DUE | Due with source, approximate date, changed appointment, order without booking | Passed date |
| SCR-AMI | Facts only, prepared; modes not available with their reason; list of review states | One and two assistants; superseded; blocked |
| SCR-HEALTH-CARD | Recorded, not recorded, stated as none; every field state as a reference, also a recorded entry beside a gap | Source not available on the card itself |
| SCR-HEALTH-SUMMARIES | Ready, newer data, not made; one topic with its page, a withheld text and an edition that waits; four kept reports; one question sheet | Failed; merged topic |
| SCR-HEALTH-SYNC | Verified, missed, not yet due; empty read; corrected day; paired | Upload refused; not paired; pairing steps |
| SCR-FAMILY | Tree, history, merge confirmed, rights; a new relative, a relationship, two rows of one person, topics kept out | Access ended |
| SCR-GRAPH | One record with confirmed links and one suggestion; one link opened; the way between two records; eleven states as a reference, also disputed, confirmed with evidence against it, rejected and no way found | More than eight neighbours; refused decision after a newer version |
| SCR-HEALTH-TIMELINE | Two years; kinds without an entry named; states corrected, incomplete, prescribed only, ordered; text written by an AI, not known, and the region filter as a reference | Event with a month or a year only; event without a date |
| SCR-HEALTH-EXPENSES | Three invoices in two currencies; one opened with its calculation; claims not fully paid, paid and waiting for a decision; money paid back to the patient; benefits with and without a limit and a stated use; tax choice made and not made | No invoice; an amount that is missing; the other four states of a claim, which are checked in code |
| SCR-CLIENT | Answer with sources; a decision that it cannot take; a call written in the log as reported; a new date saved for review; a deadline that waits; the safety text after a symptom; health that it may not read; the sentences per result and where a statement goes, as a reference | Health allowed for this client |
| SCR-STATES | One card in five states | None |

## 06 / Scenarios and controls of the mockup

| Parameter | Values | Meaning |
| --- | --- | --- |
| `scenario` | `seeded` | Fri 12 Feb 2027 07:10, fixture FX-MORNING-SEED, state SEEDED |
| | `day02` | Fri 12 Feb 2027 09:20, fixture FX-DAY-0212, scene DAY-02 |
| | `next` | Sat 13 Feb 2027 07:30, fixture FX-DAY-0212, scene DAY-07 |
| | `s05` | Mon 12 Apr 2027 08:35, fixture FX-HOME-0412 |
| | `quiet` | Sun 14 Feb 2027 08:00, fixture FX-MORNING-SEED, state QUIET |
| | `first` | A first-time user of another household, fixture FX-MORNING-SEED, state FIRST_TIME |
| | `offline` | The seeded morning shown from the last verified copy, with its coverage gap |
| | `urgent` | Scene DAY-02 with a source-marked urgent notice. UX illustration. |
| `theme` | `classical`, `grace`, `winter` | The three art directions |
| `density` | `compact`, `standard`, `comfortable` | Spacing only |
| `lang` | `en`, `zh` | Interface language |
| `view` | `phone`, `tablet`, `desktop`, `full` | 390 x 844, 820 x 1180, 1440 x 900, or the full page at 390 wide |
| `chrome` | `0` | Hides the prototype controls |

Example: `mockups/index.html?scenario=day02&theme=winter&density=compact#/home`.

## 07 / Screenshot index

Files are in `mockups/screenshots/`. They are produced by `mockups/tools/shots.js`.

| File | Screen ID | Scenario and setting |
| --- | --- | --- |
| 01-home-seeded | SCR-HOME | seeded, Classical Heritage, standard |
| 02-home-day02 | SCR-HOME | day02 |
| 03-home-next-morning | SCR-HOME | next |
| 04-home-five-items | SCR-HOME | s05 |
| 05-home-quiet | SCR-HOME | quiet |
| 06-home-first-use | SCR-EMPTY | first |
| 07-home-offline | SCR-HOME | offline |
| 08-home-grace-compact | SCR-HOME | seeded, Grace & Light, compact |
| 09-home-winter-comfortable | SCR-HOME | seeded, Toronto Winter, comfortable |
| 10-home-zh | SCR-HOME | seeded, Simplified Chinese |
| 11-home-full | SCR-HOME | seeded, the whole page |
| 12-attention | SCR-ATTENTION | s05 |
| 13-item | SCR-DETAIL | s05 |
| 14-evidence | SCR-EVIDENCE | s05 |
| 15-renewal | SCR-DETAIL/renewal | seeded, scene DAY-04 |
| 16-agenda | SCR-AGENDA | seeded |
| 17-meeting-brief | SCR-MEETING-BRIEF | scene DAY-03, before the meeting |
| 18-claim-review | SCR-MEETING-REVIEW | scene DAY-03, after the meeting |
| 19-knowledge | SCR-KNOWLEDGE | Fri 12 Feb 16:25 |
| 20-wiki | SCR-WIKI | after the correction of 16:20 |
| 21-history | SCR-HISTORY | fixture FX-NORTHWIND |
| 22-health | SCR-HEALTH | scene DAY-05 |
| 23-exam | SCR-EXAM | fixture FX-EXAM, examination EX-A1 |
| 24-result-history | SCR-RESULT-HISTORY | LDL and glucose |
| 25-visit-brief | SCR-VISIT-BRIEF | scene DAY-05, all twelve sections |
| 26-inbox | SCR-INBOX | seeded |
| 27-services | SCR-MENU | seeded |
| 28-service-workspace | SCR-SERVICE | SVC-04, s05 |
| 29-morning-brief | SCR-BRIEF | Fri 12 Feb, edition of 06:00 |
| 30-daily-log | SCR-LOG | scene DAY-06 |
| 31-search | SCR-SEARCH | scene DAY-04 |
| 32-sources | SCR-SOURCES | seeded |
| 33-states | SCR-STATES | design reference |
| 34-widget | SCR-WIDGET | s05, fixture FX-WIDGET |
| 35-tablet-home | SCR-HOME | 820 x 1180 |
| 36-desktop-home | SCR-HOME | 1440 x 900 |
| 37-desktop-evidence | SCR-DETAIL with SCR-EVIDENCE | 1440 x 900, three panes |
| 38-no-access | SCR-NOT-FOUND | first |
| 39-trip | SCR-DETAIL/trip | scene DAY-T1 |
| 40-home-urgent | SCR-HOME | urgent |
| 41-urgent-notice | SCR-DETAIL/urgent | urgent |
| 42-monitors | SCR-MONITORS | Sat 13 Mar 2027, fixture FX-PAA-PARITY |
| 43-tasks-and-dates | SCR-TASKS | Mon 15 Mar 2027, fixture FX-DATES |
| 44-proposals | SCR-PROPOSALS | scene DAY-06, with a mail proposal and a list of March |
| 45-activity | SCR-ACTIVITY | Sat 13 Mar 2027 |
| 46-statistics | SCR-STATS | March 2027, fixture FX-FINVEH |
| 47-rules | SCR-RULES | Sat 13 Mar 2027 |
| 48-settings | SCR-SETTINGS | seeded |
| 49-health-profile | SCR-HEALTH-PROFILE | scene DAY-05 |
| 50-health-intake | SCR-HEALTH-INTAKE | fixture FX-OPH-INTAKE |
| 51-medicines | SCR-HEALTH-MEDS | Mon 15 Mar 2027, fixture FX-HEALTH-CALC |
| 52-due | SCR-HEALTH-DUE | Mon 15 Mar 2027 |
| 53-medical-review | SCR-AMI | Fri 12 Feb 2027 18:00, facts only |
| 54-emergency-card | SCR-HEALTH-CARD | scene DAY-05 |
| 55-health-summaries | SCR-HEALTH-SUMMARIES | scene DAY-05 |
| 56-apple-health-sync | SCR-HEALTH-SYNC | seeded, fixture FX-AHL |
| 57-family-space | SCR-FAMILY | fixture FX-FAMILY |
| 58-sign-in | SCR-SIGNIN | no session |
| 59-allow-ai-client | SCR-ALLOW | seeded, first request of Assistant C |
| 60-ai-client-asks-for-more | SCR-ALLOW/more | seeded, Assistant B |
| 61-sign-in-zh | SCR-SIGNIN | Simplified Chinese |
| 62-graph | SCR-GRAPH | Mon 12 Apr 2027, fixture FX-RENEWAL |
| 63-health-timeline | SCR-HEALTH-TIMELINE | Fri 12 Feb 2027, fixture FX-EXAM |
| 64-health-expenses | SCR-HEALTH-EXPENSES | Mon 15 Mar 2027, fixture FX-HEALTH-CALC |
| 65-ai-client | SCR-CLIENT | Mon 12 Apr 2027, fixture FX-RENEWAL |
| 66-said-in-an-ai-client | SCR-PROPOSALS/said | Sat 13 Mar 2027, UX-derived (U25) |
| 67-health-statements-waiting | SCR-HEALTH/said | Sat 13 Mar 2027, UX-derived (U25) |
| 68-record-something-urgent | SCR-HEALTH/urgent-entry | Sat 13 Mar 2027, opened from an AI client, UX-derived (U25) |
| 69-changes-you-asked-for | SCR-PROPOSALS/change | Sat 13 Mar 2027, UX-derived (U26) |
| 70-said-by-you | SCR-SERVICE/stated | Sat 13 Mar 2027, UX-derived (U26) |
| 71-one-open-item | SCR-TASKS/item | Sat 13 Mar 2027, UX-derived (U26) |
| 72-reported-by-you | SCR-HEALTH-PROFILE/reported | Sat 13 Mar 2027, UX-derived (U26) |
| 73-health-topic | SCR-HEALTH-SUMMARIES/topic | Sat 13 Mar 2027, UX-derived (U26) |
| 74-kept-health-reports | SCR-HEALTH-SUMMARIES/report | Sat 13 Mar 2027, UX-derived (U26) |
| 75-change-the-family-record | SCR-FAMILY/change | Sat 13 Mar 2027, UX-derived (U26) |
| 76-mail-read-on-request | SCR-SOURCES/mail-read | day02, UX-derived (U27) |
| 77-mail-buttons-setup | SCR-SOURCES/mail-setup | seeded, UX-derived (U27) |
| 78-account-not-listed | SCR-SIGNIN/not-listed | no session, UX-derived (U27) |
| 79-account-not-listed-zh | SCR-SIGNIN/not-listed | Simplified Chinese |
| 80-microsoft-sign-in-ends | SCR-SIGNIN/ends | next, UX-derived (U27) |
| 81-aidar-and-the-calendar-differ | SCR-DETAIL/differs | Sat 13 Mar 2027, UX-derived (U28) |
| 82-closing-a-case | SCR-DETAIL/case | Sat 13 Mar 2027, UX-derived (U28) |
| 83-what-counts-at-once | SCR-SOURCES/at-once | Sat 13 Mar 2027, UX-derived (U28) |
| 84-account-sheet | SCR-HOME/account | seeded |
