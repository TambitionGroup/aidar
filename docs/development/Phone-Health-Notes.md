# Aidar development notes: phone, recovery and health (UX-01, DD-05, OP, DD-06, UX-02)

Choices and differences of this track that a reviewer or a later step must know. The commands are in `Foundation-Notes.md`. Built from the screens and the specification at `8e1eb5a` (docs/rc9/ux) and the contracts at `104425d`.

Evidence class of everything below: **simulation** (container PostgreSQL, built Worker in miniflare, Chromium with the measures of the phone). A physical iPhone, a real provider and an unattended run are NOT_RUN.

## Where this track stands: stopped on the Owner's word, 2026-12-30 12:52 UTC

Work stops here until the Owner says to continue. Nothing below is merged or deployed.

| Part | State |
| --- | --- |
| UX-01, commit f1af792 | Built. In independent review, round 1 of at most 3. GitHub FAILED, see below. |
| SCR-ALLOW, the page that allows an AI client | UNFINISHED, in the commit after f1af792. The page and its rules are written. Results are in the table of tests. |
| Lists of clients and of the daily work in SCR-SOURCES | Not built. Only their words stand in `text.ts` (`clients_*`, `client_*`, `work_*`, `take_away*`), and no screen uses them yet. |
| DD-05, OP-02, OP-01, OP-06, OP-03, DD-06, UX-02, routes of the settings | Not begun. They wait for DD-01, DD-02 or DD-03. |

| Tests, all simulation | Result |
| --- | --- |
| f1af792, whole suite on the machine of the development, 12:47 UTC | PASSED, 1,244 of 1,244 |
| f1af792, GitHub `static`, 12:46 UTC | PASSED |
| f1af792, GitHub `tests` and `full`, 12:49 UTC | FAILED, both with the same tests: 9 of 1,244 failed, 1,235 passed. At 320 points the figures `1,380.00` and `1,460.00` break into two lines. At the largest text size the name `TaxFinanceAI` in the menu breaks without a hyphen. The faces of the runner are wider. One more failure at the largest type size, in `meeting.interface.test.ts`, was not looked into. |
| SCR-ALLOW, `apps/web` L1 and L4, 12:54 UTC | FAILED, 3 of 226, 223 passed. All three are in `connect.interface.test.ts`. |
| Of these, "over while the page is open" and "an answer that did not arrive" | The test itself cannot reach the Worker (`route.fetch` finds no host `aidar.test`). What they are to prove is therefore NOT proven yet. |
| Of these, "asks for more" | Not looked into. Probably the row is looked up by the name alone, and its header also holds "you look after these records". |
| SCR-ALLOW, `apps/api`: client-identity, sign-in, client-allow | PASSED, 190 of 190 |
| SCR-ALLOW: lint, typecheck, scan, contracts, fixtures, build | PASSED, 12:55 UTC |
| SCR-ALLOW: whole suite, L2, the rest of L3 | NOT_RUN on this machine |
| Real provider, unattended, physical iPhone | NOT_RUN |

Next actions, in this order:

1. UX-01: repair the two layout defects that GitHub shows, together with what the review finds. The runner has wider faces than the machine of the development, so test with a wider face at 320 points and at the largest type size too.
2. SCR-ALLOW: bring the failing tests to green, look at the page beside screenshots 59 and 60, and tell thread A of the two changes in `apps/api` (S1, S2).
3. SCR-SOURCES: build the two lists on `GET /clients`, `DELETE /clients/{id}` and `PUT /clients/writers/{function}`. `store.send` takes the method already.

## SCR-ALLOW: choices so far

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| S1 | `client-identity.ts`: an address is shortened only behind its domain. A document address whose origin takes more than 78 characters is refused as not trusted. | Point N1 of the review of PR 8. Cut at the end, a long host reads as the domain of somebody else. |
| S2 | `sign-in.ts`: the place to return to may have 2,400 characters, before 1,000. | The signed request of a real assistant is longer than 1,000. The person signed in and landed on Today, and the request was lost. The place travels in the cookie of the sign-in, which holds 4,096 bytes. A longer one still ends on Today. |
| S3 | `access.ts` counts the lines of the answer and the answer that is sent from the same switches. | The page can never say something else than it sends. |
| S4 | With several accesses that could be kept, the one that was used last is replaced. | The design names one only. |
| S5 | A lost reply is not called "not saved". The page says that the outcome is unknown, and the same answer again counts once. | The answer may have arrived. |
| S6 | The area "What you say" (`aidar.statements.write`) is not on the page, because the contract does not have the scope yet. `access.unit.test.ts` fails as soon as it has. Then the note on health words of UX 21.8 belongs on the page too. | Step that brings `record_statement` |
| S7 | The provider of the sign-in does not stand in the header. | No route tells it. |

## UX-01: the shell, the themes and Settings

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| P1 | Theme and density are kept on the device (`aidar.theme`, `aidar.density`), like the language. A default is not stored. | The contract keeps them per account and kind of device in `ops.config`, which comes with DD-01. `GET` and `PATCH /settings` are built after that, in this track. The values have the names of the contract, so that nothing must be mapped. |
| P2 | A choice is shown only after the device took it. Otherwise the former value stays, with "Not saved. Try again." | UX 21.7. The same rule holds for the language, also on the sign-in page. |
| P3 | `src/surfaces.ts` is one map of all surfaces. The menu, Knowledge, Health and the page "Not built yet" are drawn from it. | Every surface has its final address now and is at most two taps from Today. A step that builds a surface sets `built`, gives it a route, and removes nothing. |
| P4 | A surface of a later step says "Not built yet", what it will show, and leads to a list that already holds a part of it: Tasks to Needs attention, Proposals to Approval needed. | It must never look like an empty record. No count and no zero is shown there. |
| P5 | Knowledge and Health are lists of their surfaces for now. The health home of UX 20.1 comes with OP-01 to OP-06, the knowledge home of UX 18.1 with UX-06. | No health record is read by these two pages, and none is counted. |
| P6 | The badge stands only on Today, with the union count (N7). A zero and an unknown count have no badge, a stale one is grey. | A number in the tab bar must be the number of the list that it opens. |
| P7 | Compact hides the second line of a menu row only. Every line that carries a state, a date or a reason stays in all densities. | UX 07.3 calls the lines optional without naming them. |
| P8 | With the largest text sizes of iOS (up to 310 %) the icons of a line stay on the first line and the words take the next. A table becomes one block for each row, with the name of the column at each value. The evidence map gives way to its table. | Before this, a figure in a table broke into several lines, for example `1,3`, `80.`, `00`. The check `overflow` now fails on any broken figure. |
| P9 | The breaks of P8 ask for the width of the box in units of its own text size (container queries), not for the width of the window. | The text size of the phone reaches the page through the system font and changes no media query. Container queries need Safari 16. |
| P10 | From 1024 px the areas stand on the left, with All of Aidar as the sixth. Today shows two parts side by side where each has 270 units of width. Other screens keep one readable column. | UX 11 also draws a list beside its detail. Logged for UX-03. |
| P11 | The three colours of the charts are those of the slice (`#2370cd`, `#c2560c`, `#7d4fc4`) in every theme. They differ a little from the palette of the design. | The slice darkened them for white words inside a bar. The contrast of every theme is measured from the style sheet in `appearance.unit.test.ts`. |
| P12 | Settings lists what comes later in a table: cards on Today, another time zone, the widget, export, notes for reading, retention, closing the account. | Each needs tables or routes of DD-01, DD-04, UX-05 or CP steps. |

### Logged, not decided here

| No. | Point | For |
| --- | --- | --- |
| P-L1 | The design has no dark theme. The interface looks the same under both settings of the phone. | UX track, Owner's wish first |
| P-L2 | A list beside its detail on a wide window | UX-03 |
| P-L3 | The menu shows no state of a service yet, because no service has a summary route. | PA-05 |

