# Aidar iPhone-first UX and functional design, V1.0 RC1

| Field | Value |
| --- | --- |
| Track | iPhone-first UX and functional design, one of three parallel design tracks |
| Status | Design draft, independent review round 1 not passed, its three blockers corrected, round 2 open. Nothing here is acceptance evidence. All acceptance cases stay NOT_RUN. |
| Date | 2026-12-30 |
| Design baseline | Branch `docs/rc7-health-meetings-photos-wiki` at `ede85bf8f26d721188772ea8c5f21d46859f93b4` |
| Requirements read | Draft PR 1, branch `claude/project-thread-ja0v5k` at `3f32257ca5248d1242fb5d42bfb8cf7c9cbeafe7`: BRD RC9 (246 requirements), Acceptance Register RC9 (141 rows), Shared IDs and Fixtures RC9 (24 fixtures), Service Catalogue RC9 (13 services) |
| Architecture read | Draft PR 2, branch `claude/project-thread-oyeucc` at `95a6b025a07cfe948207364804ebf9945ac6f758`: API and MCP Contracts RC1. The data contract is measured against this commit. Section 05B, added at `10a3f1a` and not reviewed yet, answers the points A1 to A7. |
| Data | Synthetic only. Every name, amount, date and result comes from the shared fixtures or is marked as UX-derived. |

## Files

| File | What it is | Read it for |
| --- | --- | --- |
| `Aidar-UX-Specification-v1.0-RC1.md` | The design: principles, navigation, Today at 390 x 844, states, themes, densities, tables and charts, two languages, accessibility, iPad and desktop, widget, notifications, the 13 services, brief and log, agenda, meetings, knowledge, search, Health, Inbox and Sources | Every rule with its requirement |
| `Aidar-UX-Screen-Catalogue-v1.0-RC1.md` | The screen IDs (`SCR-*`), their mock routes, and the mapping to all 54 surface keys (`SUR-*`) of the Shared IDs, section 08. Closes gap GAP-016. | Which screen serves which surface, and which are drawn |
| `Aidar-UX-Screen-Data-Contract-v1.0-RC1.csv` | 124 rows: per screen and block, the surface keys, requirements, the route of the architecture draft, the fields the screen needs, the fixture, and what the contract does not yet name | Matching screens to data and API |
| `Aidar-UX-Owner-Day-Walkthrough-v1.0-RC1.md` | The seven scenes of fixture FX-DAY-0212 and the trip step DAY-T1, from Friday morning to Saturday morning, with path, taps, what is read, the fixture answer and the journeys PWA-01 to PWA-09 | The Owner's day, and the script for the day simulation |
| `Aidar-UX-Research-Notes-2026-12-30.md` | Platform facts R1 to R4 with source, date and what was read word for word | Why a rule about install, push, badge, widget or accessibility is what it is |
| `mockups/` | Viewable mockups in plain HTML, CSS and JavaScript, with 41 screenshots | Seeing the design |

## How to view the mockups

Open `mockups/index.html` in a browser. There is no build step, no server and no network request. The controls at the top switch scenario, theme, density, language and device size. The screenshots in `mockups/screenshots/` show the same screens without running anything. `mockups/README.md` has the details.

## What the design decides

| Decision | Where |
| --- | --- |
| Five areas in the tab bar: Today, Agenda, Knowledge, Health, Inbox. Everything else is one tap away behind the Aidar mark. | Specification 02 |
| The first viewport of Today answers the four questions without scrolling: coverage, the union count with its eight counters, the first decision, the next appointment. | Specification 03 |
| An urgent notice marked by its source stands first, cannot be hidden, and shows no health content on Today. | Specification 03.7 |
| One path everywhere: count, list, detail, evidence. A count always opens the exact records that were counted. | Specification 04 and 05 |
| Zero only when verified. Partial, stale, unknown and unavailable are words with their own shape. | Specification 06 |
| Tables, charts and comparisons carry the data. Every chart has its table. | Specification 08 |
| Three themes and three densities change appearance only. | Specification 07 |

## What is open

| Item | Count | Where |
| --- | --- | --- |
| Values the fixtures do not give and the mockups had to choose | 6 | Specification 22.1, U4 to U9 |
| Questions for the requirements track | 0 | Specification 22.2, Q1 to Q6 settled |
| Points for the architecture track | 4 | Specification 22.3, A8 to A11. A1 to A7 are answered in section 05B of the contracts. |
| Review points logged for the next version | 8 rows | Specification 22.4 |
| Data blocks the API draft names only in part | 60 of 124 | Data Contract, column `In_Arch_Contract` = PARTLY |
| Data blocks the API draft does not name | 17 of 124 | Data Contract, column `In_Arch_Contract` = NO |
| Screens specified and not drawn | 20 of 45 | Screen Catalogue 03 |
| Tests that need the Owner's devices | 5 | Research Notes 05 |

## Checks

Checks by the builder on 2026-12-30. They are not an independent review.

| Check | Result |
| --- | --- |
| `node mockups/tools/smoke.js` | 2496 renders, all checks pass |
| `node mockups/tools/shots.js shots` | 196 layout checks pass, 0 script errors, 41 screenshots |
| Requirement IDs cited in the four documents and the CSV against BRD RC9 | All found |
| Screen IDs in the CSV against the Screen Catalogue, surface keys against the Shared IDs, fixture IDs against the fixtures file | All match |

## Privacy

The repository is public. These files hold invented people, organizations, amounts and results only. They hold no text from the PAA or OPH baselines, no account, folder or device identifier, and no credential.
