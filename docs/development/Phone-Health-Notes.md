# Aidar development notes: phone, recovery and health (UX-01, DD-05, OP, DD-06, UX-02)

Choices and differences of this track that a reviewer or a later step must know. The commands are in `Foundation-Notes.md`. Built from the screens and the specification at `8e1eb5a` (docs/rc9/ux) and the contracts at `104425d`.

Evidence class of everything below: **simulation** (container PostgreSQL, built Worker in miniflare, Chromium with the measures of the phone). A physical iPhone, a real provider and an unattended run are NOT_RUN.

## Where this track stands: end of stage 1, 2026-12-31

The Owner lifted the pause of 2026-12-30 and set a gate at the end of each stage. Stage 1 of this track is UX-01 and SCR-ALLOW with the two lists in SCR-SOURCES. Nothing is merged or deployed, and nothing of the next stage is begun.

| Part | State |
| --- | --- |
| UX-01, f1af792 with the repair cfa8108 | Built. Review PASSED in round 2 of 3, 2027-01-01 00:00 UTC. |
| SCR-ALLOW, 75e77aa and a740c30 | Built. Review PASSED in round 1 of 3, 2027-01-01 00:05 UTC, with R1 as a condition for later. |
| Clients and daily work in SCR-SOURCES, a740c30 | Built. Part of the same review. |
| DD-05, OP-02, OP-01, OP-06, OP-03, DD-06, UX-02, routes of the settings | Later stages. They wait for DD-01, DD-02 or DD-03 and for the Owner's gate. |
| Buttons for mail on Today | Not begun. Their design comes first. |

The results of the tests stand in pull request 9, each with its commit and time.

What B1 taught: the faces of a device decide whether a word has room. Every narrow or enlarged screen is therefore drawn with the wide face `DejaVu Sans` on every machine. A test that means Chinese must choose it, because the language of the account goes before that of the phone.

## SCR-ALLOW and the lists in SCR-SOURCES

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| S1 | `client-identity.ts`: an address is shortened only behind its domain. A document address whose origin takes more than 78 characters is refused as not trusted. | Point N1 of the review of PR 8. Cut at the end, a long host reads as the domain of somebody else. |
| S2 | `sign-in.ts`: the place to return to may have 2,400 characters, before 1,000. | The signed request of a real assistant is longer than 1,000. The person signed in and landed on Today, and the request was lost. The place travels in the cookie of the sign-in, which holds 4,096 bytes. A longer one still ends on Today. |
| S3 | `access.ts` counts the lines of the answer and the answer that is sent from the same switches. | The page can never say something else than it sends. |
| S4 | With several accesses that could be kept, the one that was used last is replaced. | The design names one only. |
| S5 | A lost reply is not called "not saved". The page says that the outcome is unknown, and the same answer again counts once. | The answer may have arrived. |
| S6 | The area "What you say" (`aidar.statements.write`) is not on the page, because the contract does not have the scope yet. `access.unit.test.ts` fails as soon as it has. Then the note on health words of UX 21.8 belongs on the page too. | Step that brings `record_statement` |
| S7 | The provider of the sign-in does not stand in the header. | No route tells it. |
| S8 | The areas of a client, and the button that takes its access away, stand in a panel that opens below the list. The mockup has one button for each client directly below the table. | The question names the work that stops, and the person sees first what ends. |
| S9 | After a lost answer the page reads the list again. It says "taken away" or "saved" only when the list shows it, otherwise "Outcome unknown". | The person never repeats a change that arrived, and never believes in one that did not. |
| S10 | After "Another device changed this meanwhile" the same choice can be saved again. It then rests on the state that the message named. | UX 21.2: both are shown and nothing is saved. |
| S11 | "Nobody" can be saved also where nobody does the work already. | Only this keeps a new client from taking it (`left_open`). |
| S12 | Two clients of one name carry their address, or the day of the connection when they have no address of their own. | Otherwise the wrong access could be ended. |
| S13 | The daily work is not shown before the first client. It stays when the last client is gone. | The person then must see that no mail arrives. |
| S14 | A person whose health the account may no longer see has the name "–" in the list of a client. | This happens only when the session lacks the name. A right that the account no longer holds has no effect and is left out of the list (see R7). |

### Logged by the reviews of stage 1

Nothing here is repaired. The full text stands in the reviews in pull request 9.

| No. | Point | Due |
| --- | --- | --- |
| R1 | "Your answer" keeps health lines that are switched off when two people have the same display name. Cause: the lines have their text as key (`YourAnswer` in `connect.tsx`, `OneClient` in `clients.tsx`). Key them by person and right, and tell the two people apart. The rights that are sent are correct. | **Before any step that can create a second person record** |
| R2 | Taking away an access that is already gone says "Not saved". In a narrow case it can say "taken away" while a new access of the same client stands. Read the list again after every failure and do not trust the old id alone. | Next version |
| R3 | The sentence on daily work that nobody does needs "unless you left it open". | Next version |
| R4 | "Asked for" also shows kept rights that the client did not ask for this time. | Next version |
| R5 | A host with a character such as `_` is accepted by the service, and the pages say "Not checked" or "It gives none". | Next version |
| R6 | "Change account" does not ask the provider for its account chooser. | Before a real provider is connected |
| R7 | The health cell is empty, not "Not included", when the account may no longer read the person. | Next version |
| U1, U2 | Offline: no line and no time of the copy on All of Aidar and Settings. Refresh and Sign out stay enabled. | Next version |
| U3 | The Health tab is offered to every signed-in person. Rules S7 and S8 of the specification and N4 disagree. | **Before the first health screen**, UX track |
| U4, U6 | A partial count on the badge looks like a full one. At 310 % the badge covers a part of the Agenda icon. | Next version |
| U5 | "Not saved" stays until a later choice is saved. | Next version |
| U7 | The later parts of Settings do not name the step that builds them. | DD-05 |
| U8, U9 | At 320 points with a wide face, short words in Facts by origin split without a hyphen, and amounts in the millions squeeze the first column of the quote table. | Next version |
| U10, U11 | Tests only: `overflow` can miss a break behind a soft hyphen. Narrow and enlarged pages are drawn with the wide face only. | Next version |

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
| P8 | With the largest text sizes of iOS (up to 310 %) the icons of a line stay on the first line and the words take the next. A table becomes one block for each row, with the name of the column at each value. The evidence map gives way to its table. | Before this, a figure in a table broke into several lines, for example `1,3`, `80.`, `00`. The check `overflow` now fails on any broken figure. A column of figures takes the width of its longest figure (B1). A name written as one, for example `TaxFinanceAI`, breaks between its words. |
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

