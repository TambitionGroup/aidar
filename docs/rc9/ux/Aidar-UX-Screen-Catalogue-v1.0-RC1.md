# Aidar UX Screen Catalogue V1.0 RC1

| Field | Value |
| --- | --- |
| Document ID | AIDAR-UX-SCR-1.0-RC1 |
| Date | 2026-12-30 |
| Status | Draft for independent review |
| Purpose | Publishes the screen IDs of the UX track and maps each one to the surface keys of Shared IDs section 08. Closes GAP-016. |
| Read with | UX Specification V1.0 RC1, Screen Data Contract V1.0 RC1 (CSV), the mockups in `mockups/` |
| Surface keys from | `Aidar-Shared-IDs-and-Fixtures-v1.0-RC9.md` at `3f32257`, draft pull request 1 |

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
| SCR-AGENDA | Agenda, waiting and undated items | `#/agenda` | SUR-AGENDA, SUR-TASKS (summary) | 16 | 16 |
| SCR-MEETING-BRIEF | Meeting Brief | `#/meeting` | SUR-MEETING-BRIEF | 17.1 | 17 |
| SCR-MEETING-REVIEW | Meeting claim review | `#/review` | SUR-MEETING-REVIEW | 17.2 | 18 |
| SCR-KNOWLEDGE | Knowledge home | `#/knowledge` | SUR-WIKI-INDEX, SUR-KNOW-HEALTH | 18.1 | 19 |
| SCR-WIKI | Wiki page | `#/wiki` | SUR-WIKI | 18.2 | 20 |
| SCR-HISTORY | Two-clock history | `#/history` | SUR-HISTORY | 18.3 | 21 |
| SCR-HEALTH | Health home | `#/health` | SUR-HEALTH-HOME | 20.1 | 22 |
| SCR-EXAM | One examination | `#/exam` | SUR-HEALTH-EXAM | 20.2 | 23 |
| SCR-RESULT-HISTORY | Result history and trend | `#/trend` | SUR-HEALTH-RESULT-HISTORY, SUR-HEALTH-TRENDS | 20.3 | 24 |
| SCR-VISIT-BRIEF | Visit Brief | `#/visit` | SUR-VISIT-BRIEF | 20.4 | 25 |
| SCR-INBOX | Inbox and upload | `#/inbox` | SUR-INBOX | 21.1 | 26 |
| SCR-MENU | All of Aidar | `#/services` | Entry to SUR-SVC-01 to SUR-SVC-13, SUR-BRIEF, SUR-LOG, SUR-SOURCES, SUR-RULES, SUR-ACTIVITY, SUR-SETTINGS, SUR-WIDGET | 02.1 | 27 |
| SCR-SERVICE | Service workspace, shown for SVC-04 | `#/service` | SUR-SVC-01 to SUR-SVC-13 | 14 | 28 |
| SCR-BRIEF | Morning Brief | `#/brief` | SUR-BRIEF | 15.1 | 29 |
| SCR-LOG | Daily Log | `#/log` | SUR-LOG | 15.2 | 30 |
| SCR-SEARCH | Search and workspace | `#/search` | SUR-WORKSPACE | 19 | 31 |
| SCR-SOURCES | Sources and coverage | `#/sources` | SUR-SOURCES | 21.2 | 32 |
| SCR-WIDGET | Home Screen widget, three sizes | `#/widget` | SUR-WIDGET | 12 | 34 |
| SCR-EMPTY | First use, nothing connected | any route with `scenario=first` | SUR-HOME and every other surface in its first-use state | 06.3, 21.3 | 06 |
| SCR-NOT-FOUND | A link outside the person's scope | `scenario=first#/item` | Every surface in its denied state | 02.3, 21.3 | 38 |
| SCR-STATES | Status vocabulary and state designs. A design reference, not a product screen. | `#/states` | None | 06, 07 | 33 |

## 03 / Screens that are specified and not drawn

| Screen ID | Name | Surface keys | Specification | Reached from |
| --- | --- | --- | --- | --- |
| SCR-SIGNIN | Sign-in | SUR-SIGNIN | 21.3 | Opening Aidar without a session |
| SCR-TASKS | Tasks | SUR-TASKS | 16 | Agenda tab, Today |
| SCR-PROPOSALS | Proposals and approvals | SUR-PROPOSALS | 05.2, 16 | Approvals counter, Agenda |
| SCR-GRAPH | Cross-drive graph | SUR-GRAPH | 18.4 | Knowledge tab, evidence sheet |
| SCR-HEALTH-PROFILE | Health profile | SUR-HEALTH-PROFILE | 20.5 | Health home |
| SCR-HEALTH-TIMELINE | Health timeline | SUR-HEALTH-TIMELINE | 20.5 | Health home |
| SCR-HEALTH-MEDS | Medications | SUR-HEALTH-MEDS | 20.5 | Health home |
| SCR-HEALTH-DUE | Due and follow-up | SUR-HEALTH-DUE | 20.5 | Health home |
| SCR-HEALTH-CARD | Emergency health card | SUR-HEALTH-CARD | 20.6 | Health home |
| SCR-HEALTH-EXPENSES | Health expenses | SUR-HEALTH-EXPENSES | 20.5 | Health home |
| SCR-HEALTH-INTAKE | Health intake | SUR-HEALTH-INTAKE | 20.5 | Health home, Inbox |
| SCR-HEALTH-SUMMARIES | Summaries, topics and question sheet | SUR-HEALTH-SUMMARIES | 20.5 | Health home |
| SCR-AMI | Medical review | SUR-AMI | 20.5 | Health home, an examination |
| SCR-HEALTH-SYNC | Apple Health sync | SUR-HEALTH-SYNC | 20.5 | Health home, Sources |
| SCR-FAMILY | Family health space | SUR-FAMILY | 20.5 | Health home |
| SCR-STATS | Statistics and periodic summaries | SUR-STATS | 21.3 | All of Aidar, a service workspace |
| SCR-RULES | Rules and approvals | SUR-RULES | 21.3 | All of Aidar |
| SCR-ACTIVITY | Activity and Run Log | SUR-ACTIVITY | 21.3 | All of Aidar, a failure |
| SCR-SETTINGS | Settings | SUR-SETTINGS | 21.3 | All of Aidar |
| SCR-CLIENT | The same records in ChatGPT or Claude | SUR-CLIENT | 21.3 | The Dot and Duet links |

SCR-CLIENT is not a screen of the web app. It is listed so that the surface key has an owner in this catalogue. Its content is fixed by the shared contracts of the architecture track.

## 04 / Surface key to screen

Every surface key of Shared IDs section 08 appears once in this table.

| Surface key | Screen ID | Status |
| --- | --- | --- |
| SUR-SIGNIN | SCR-SIGNIN | SPECIFIED |
| SUR-HOME | SCR-HOME, SCR-EMPTY | DRAWN |
| SUR-ATTENTION | SCR-ATTENTION | DRAWN |
| SUR-WORKSPACE | SCR-SEARCH | DRAWN |
| SUR-DETAIL | SCR-DETAIL, SCR-EVIDENCE | DRAWN |
| SUR-BRIEF | SCR-BRIEF, and a section of SCR-HOME | DRAWN |
| SUR-LOG | SCR-LOG, and a section of SCR-HOME | DRAWN |
| SUR-TASKS | SCR-TASKS; summary on SCR-AGENDA and SCR-HOME | SPECIFIED, summary DRAWN |
| SUR-AGENDA | SCR-AGENDA, and a section of SCR-HOME | DRAWN |
| SUR-PROPOSALS | SCR-PROPOSALS; one proposal is drawn as the lead card of SCR-HOME in the scenario `day02` | SPECIFIED, one case DRAWN |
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
| SUR-GRAPH | SCR-GRAPH; local map on SCR-EVIDENCE | SPECIFIED, local map DRAWN |
| SUR-KNOW-HEALTH | SCR-KNOWLEDGE | DRAWN |
| SUR-WIKI | SCR-WIKI | DRAWN |
| SUR-WIKI-INDEX | SCR-KNOWLEDGE | DRAWN |
| SUR-HISTORY | SCR-HISTORY | DRAWN |
| SUR-MEETING-BRIEF | SCR-MEETING-BRIEF | DRAWN |
| SUR-MEETING-REVIEW | SCR-MEETING-REVIEW | DRAWN |
| SUR-HEALTH-HOME | SCR-HEALTH | DRAWN |
| SUR-HEALTH-PROFILE | SCR-HEALTH-PROFILE | SPECIFIED |
| SUR-HEALTH-TIMELINE | SCR-HEALTH-TIMELINE | SPECIFIED |
| SUR-HEALTH-TRENDS | SCR-RESULT-HISTORY | DRAWN |
| SUR-HEALTH-EXAM | SCR-EXAM | DRAWN |
| SUR-HEALTH-RESULT-HISTORY | SCR-RESULT-HISTORY | DRAWN |
| SUR-HEALTH-MEDS | SCR-HEALTH-MEDS | SPECIFIED |
| SUR-HEALTH-DUE | SCR-HEALTH-DUE | SPECIFIED |
| SUR-HEALTH-CARD | SCR-HEALTH-CARD | SPECIFIED |
| SUR-HEALTH-EXPENSES | SCR-HEALTH-EXPENSES | SPECIFIED |
| SUR-HEALTH-INTAKE | SCR-HEALTH-INTAKE | SPECIFIED |
| SUR-HEALTH-SUMMARIES | SCR-HEALTH-SUMMARIES | SPECIFIED |
| SUR-VISIT-BRIEF | SCR-VISIT-BRIEF | DRAWN |
| SUR-AMI | SCR-AMI | SPECIFIED |
| SUR-HEALTH-SYNC | SCR-HEALTH-SYNC; status line on SCR-HEALTH | SPECIFIED, status line DRAWN |
| SUR-FAMILY | SCR-FAMILY | SPECIFIED |
| SUR-STATS | SCR-STATS; charts on SCR-SERVICE and SCR-LOG | SPECIFIED, two charts DRAWN |
| SUR-SOURCES | SCR-SOURCES | DRAWN |
| SUR-RULES | SCR-RULES | SPECIFIED |
| SUR-ACTIVITY | SCR-ACTIVITY | SPECIFIED |
| SUR-SETTINGS | SCR-SETTINGS; appearance controls on SCR-STATES | SPECIFIED |
| SUR-WIDGET | SCR-WIDGET | DRAWN |
| SUR-CLIENT | SCR-CLIENT | SPECIFIED |

Count: 54 surface keys (41 single keys and the 13 service keys). 24 are drawn in full. 30 are specified, and 15 of those 30 have a part drawn.

## 05 / States drawn for each screen

| Screen ID | States drawn | States specified and not drawn |
| --- | --- | --- |
| SCR-HOME | Partial coverage (seeded, day02), full coverage (next, s05), verified quiet, first use, offline with the coverage gap kept, urgent notice first | Failed refresh, sign-in expired, no health access, two urgent notices |
| SCR-ATTENTION | Full, partial with a note, urgent notice at position 1, first use | Stale |
| SCR-DETAIL | Verified with missing evidence, deferral, reported by mail and then verified, a changed trip, an urgent notice | Stale-version refusal, conflict between sources |
| SCR-EVIDENCE | Three sources, one suggested link | Original cannot be opened |
| SCR-AGENDA | Overlap, waiting, undated | Proposed appointment, calendar snapshot stale |
| SCR-MEETING-BRIEF | Partial note history with the start date of the window | The five failure modes of fixture FX-MEETING |
| SCR-MEETING-REVIEW | Accepted, rejected, pending | Changed claim after a later note revision |
| SCR-KNOWLEDGE | Open items in Knowledge Health | Disputed fact |
| SCR-WIKI | Corrected fact, pinned line, authored section | Withheld fact (nothing is shown, by rule) |
| SCR-HISTORY | Current, with three answered questions | Not recorded only; stale-version refusal |
| SCR-HEALTH | New result, one missed sync slot, critical first (scenario `urgent`) | Sync unavailable; no current value |
| SCR-EXAM | Corrected report, missing value, limit value, second laboratory | Preliminary only |
| SCR-RESULT-HISTORY | Two points with reference band; second unit kept apart | One point (table only) |
| SCR-VISIT-BRIEF | Sections recorded, not recorded and left out; missing row; corrected and final reports | No prior visit known; source not available; recorded as none; no current value |
| SCR-INBOX | Received, pending review, partially read, failed, complete | Upload interrupted and resumed |
| SCR-SERVICE | Verified with a missing payment record | No source connected |
| SCR-BRIEF | Delivered, with one unverified source | Withheld item notice; partial later edition |
| SCR-LOG | Completed, waiting, failed, deferred, pending, approval; counts at three times of the day | Correction linked to its predecessor |
| SCR-SEARCH | Strongest match with one gap; one source excluded by settings | No results; delayed indexing; health redirect |
| SCR-SOURCES | One disconnected source; connected and never read | Paused; cleanup in progress |
| SCR-WIDGET | Fresh, stale | Private start tile; partial with a dash |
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
