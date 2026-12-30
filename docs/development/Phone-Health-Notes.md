# Aidar development notes: phone, recovery and health (UX-01, DD-05, OP, DD-06, UX-02)

Choices and differences of this track that a reviewer or a later step must know. The commands are in `Foundation-Notes.md`. Built from the screens and the specification at `8e1eb5a` (docs/rc9/ux) and the contracts at `104425d`.

Evidence class of everything below: **simulation** (container PostgreSQL, built Worker in miniflare, Chromium with the measures of the phone). A physical iPhone, a real provider and an unattended run are NOT_RUN.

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

