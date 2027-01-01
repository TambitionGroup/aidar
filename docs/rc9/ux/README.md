# Aidar iPhone-first UX and functional design, V1.0 RC1

| Field | Value |
| --- | --- |
| Track | iPhone-first UX and functional design, one of three parallel design tracks |
| Status | The versions at `72a5137` and `03007bc` passed their independent review, each in round 2, the changes up to `46421f0` and then `877028f` in round 1, and those up to `c5e3bcc` and then `fd33731` in round 2, and those up to `1310a2f` and then `8e1eb5a` in round 1. The mail buttons, the page for an account that is not listed and the notice on the end of Microsoft sign-in passed at `0cf1e37` in round 1. The changes up to `c1e68e8` passed in round 1. The small changes after it, for L63 to L70, were checked by the builder only. Nothing here is acceptance evidence. All acceptance cases stay NOT_RUN. |
| Date | 2027-01-01 |
| Design baseline | Branch `docs/rc7-health-meetings-photos-wiki` at `ede85bf8f26d721188772ea8c5f21d46859f93b4` |
| Requirements read | Draft PR 1, branch `claude/project-thread-ja0v5k` at `6af9165039227f19f5cf4c341f48bf4ae0268441`, which passed its review: BRD RC9 (247 requirements), Acceptance Register RC9 (141 rows), Shared IDs and Fixtures RC9 (27 fixtures), Service Catalogue RC9 (13 services). For rows A-80 to A-83 also ID-07, ID-08 and MAIL-07 at `9f5d811`, which is in review. |
| Architecture read | Draft PR 2, branch `claude/project-thread-oyeucc` at `82e2e1672d9ee36e782d5dd759f5fa0a5090f16b`: API and MCP Contracts, Data Design and Development Plan RC1. For rows A-80 to A-83 at `7bf03555a60962f98ef98ffb27fc6640291b0f91`, also Access and Provider Sign-In RC1 and Operator Contracts RC1. For rows A-65, A-68, A-73, A-75, A-77, A-78, A-91 and A-94 to A-106 at `0a1df38`. All of them passed their review, and the data contract is measured against them. |
| Data | Synthetic only. Every name, amount, date and result comes from the shared fixtures or is marked as UX-derived. |

## Files

| File | What it is | Read it for |
| --- | --- | --- |
| `Aidar-UX-Specification-v1.0-RC1.md` | The design: principles, navigation, Today at 390 x 844, states, themes, densities, tables and charts, two languages, accessibility, iPad and desktop, widget, notifications, the 13 services, brief, log and product monitors, agenda, proposals and tasks, meetings, knowledge, search, Health, Inbox, Sources, Activity, Statistics, Rules and Settings. Section 00.1 gives the build order. | Every rule with its requirement |
| `Aidar-UX-Screen-Catalogue-v1.0-RC1.md` | The screen IDs (`SCR-*`), their mock routes, and the mapping to all 56 surface keys (`SUR-*`) of the Shared IDs, section 08. Closes gap GAP-016. | Which screen serves which surface, and which are drawn |
| `Aidar-UX-Screen-Data-Contract-v1.0-RC1.csv` | 209 rows: per screen and block, the surface keys, requirements, the route of the architecture draft, the fields the screen needs, the fixture, and what the contract does not yet name | Matching screens to data and API |
| `Aidar-UX-Owner-Day-Walkthrough-v1.0-RC1.md` | The seven scenes of fixture FX-DAY-0212 and the trip step DAY-T1, from Friday morning to Saturday morning, with path, taps, what is read, the fixture answer and the journeys PWA-01 to PWA-09 | The Owner's day, and the script for the day simulation |
| `Aidar-UX-Research-Notes-2026-12-30.md` | Platform facts R1 to R4 with source, date and what was read word for word | Why a rule about install, push, badge, widget or accessibility is what it is |
| `mockups/` | Viewable mockups in plain HTML, CSS and JavaScript, with 84 screenshots | Seeing the design |

## How to view the mockups

Open `mockups/index.html` in a browser. There is no build step, no server and no network request. The controls at the top switch scenario, theme, density, language and device size. The screenshots in `mockups/screenshots/` show the same screens without running anything. `mockups/README.md` has the details.

## What the design decides

| Decision | Where |
| --- | --- |
| Five areas in the tab bar: Today, Agenda, Knowledge, Health, Inbox. Everything else is one tap away behind the Aidar mark. | Specification 02 |
| The first viewport of Today answers the four questions without scrolling: coverage, the union count with its eight counters, the first decision, the next appointment. | Specification 03 |
| An urgent notice marked by its source stands first, cannot be hidden, and shows no health content on Today. | Specification 03.7 |
| An item marked urgent that could not be filed has its own neutral line and opens the original. | Specification 03.7 |
| Every active product monitor is shown every morning with its state in words: clear, close, reached, unknown, or close check not set. Aidar gives no advice and never trades. | Specification 15.3 |
| One path everywhere: count, list, detail, evidence. A count always opens the exact records that were counted. | Specification 04 and 05 |
| Two buttons on Today wake the person's own AI task to read Outlook or Gmail. Each shows its last reading, and a request that did not read is never worded as read. Aidar holds no right to a mailbox. | Specification 21.9 |
| An account that is not on the owner's access list gets a page with its own account number to copy, and nothing else. | Specification 21.3 |
| A person allows an AI client on one page: who asks, what it reads and writes, and health apart and off until switched on per person. | Specification 21.8 |
| What a person says in an AI client waits in Aidar and counts only after the person confirms it. A severe symptom stands first, with the way to help before anything else. | Specification 16.4 and 20.16 |
| A fact without a document says "Said by you", a health fact "Reported by you". No verified total counts it, and a change stands beside the present value until the person confirms it. | Specification 14.1, 16.5 and 20.17 |
| When Aidar and the calendar hold two values, the person decides. Nothing is put back or sent by itself, the earlier value holds until then, and each button names its value. | Specification 16.6 |
| A new fact, date or open item can count at once per AI client when the person switches it on. Every change of something that Aidar holds always waits. | Specification 21.11 |
| Zero only when verified. Partial, stale, unknown and unavailable are words with their own shape. | Specification 06 |
| Tables, charts and comparisons carry the data. Every chart has its table. | Specification 08 |
| Three themes and three densities change appearance only. | Specification 07 |

## What is open

| Item | Count | Where |
| --- | --- | --- |
| Values the fixtures do not give and the mockups had to choose | 24 | Specification 22.1, U4 to U19 and U21 to U28 |
| Wishes for the requirements track | 0 | Specification 22.2. Q1 to Q11 are answered. |
| Points for the architecture track | 3 | Specification 22.3, A32 and A34 before CP-05, A33 before KD-09. A1 to A31 and A35 are answered. |
| Review points still open, each with the step it is due before | 7 | Specification 22.4: L31, L32, L34, L48, L49, L56, L59. L11 to L19 are logged in the review record of PR 4. |
| Data blocks the contracts name only in part | 3 of 209 | Data Contract, column `In_Arch_Contract` = PARTLY |
| Data blocks the contracts do not name | 0 of 209 | Data Contract, column `In_Arch_Contract` = NO |
| Screens specified and not drawn | 0 of 47 | Screen Catalogue 03. Parts that are not drawn: Specification 22.5. |
| The close band of each real product | Owner setting | Until it is set the screen shows the distance and says that the close check is not set |
| Tests that need the Owner's devices | 5 | Research Notes 05 |

## Checks

Checks by the builder on 2027-01-01. They are not an independent review.

| Check | Result |
| --- | --- |
| `node mockups/tools/smoke.js` | 6432 renders and the 16 monitor cases of FX-PAA-PARITY, all checks pass |
| `node mockups/tools/shots.js shots` | 278 layout checks pass, 0 script errors, 84 screenshots |
| Requirement IDs cited in the four documents and the CSV against BRD RC9 | All found |
| Screen IDs in the CSV against the Screen Catalogue, surface keys against the Shared IDs, fixture IDs against the fixtures file | All match |

## Privacy

The repository is public. These files hold invented people, organizations, amounts and results only. They hold no text from the PAA or OPH baselines, no account, folder or device identifier, and no credential.
