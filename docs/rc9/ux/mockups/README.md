# Aidar UX mockups, V1.0 RC1

Viewable mockups of the iPhone-first design. Plain HTML, CSS and JavaScript. No build step, no dependency, no network request, no real data.

They show layout, wording, states and navigation. They are not the product: nothing is stored, no service is called, and a button that would change a record only moves to the next screen.

## Open

Open `index.html` in any current browser, from the file system.

| Control or URL parameter | Values |
| --- | --- |
| `scenario` | `seeded` Fri 12 Feb 2027 07:10 · `day02` Fri 12 Feb 09:20 · `next` Sat 13 Feb 07:30 · `s05` Mon 12 Apr 08:35 · `quiet` Sun 14 Feb 08:00 · `first` first use · `offline` stale copy with its coverage gap · `urgent` Fri 12 Feb 09:20 with an urgent notice |
| `theme` | `classical`, `grace`, `winter` |
| `density` | `compact`, `standard`, `comfortable` |
| `lang` | `en`, `zh` |
| `view` | `phone` 390 x 844 · `tablet` 820 x 1180 · `desktop` 1440 x 900 · `full` whole page at 390 wide |
| `chrome=0` | Hides the prototype controls |
| Route after `#/` | `home`, `account`, `attention`, `item`, `evidence`, `renewal`, `agenda`, `meeting`, `review`, `knowledge`, `wiki`, `history`, `health`, `exam`, `trend`, `visit`, `inbox`, `services`, `service`, `brief`, `log`, `search`, `sources`, `states`, `widget`, `trip`, `notice`, `monitors`, `tasks`, `proposals`, `activity`, `stats`, `rules`, `settings`, `profile`, `intake`, `meds`, `due`, `ami`, `card`, `summaries`, `sync`, `family`, `signin`, `signin-refused`, `signin-end`, `mail-read`, `mail-setup`, `allow`, `allow-more`, `graph`, `timeline`, `expenses`, `client`, `said`, `said-health`, `urgent-entry`, `said-change`, `differs`, `case-close`, `at-once`, `stated`, `task-item`, `own-health`, `topic`, `report`, `family-change` |

Example: `index.html?scenario=day02&theme=winter&density=compact#/home`

The Screen Catalogue, sections 02, 06 and 07, maps each route and screenshot to its screen ID and fixture.

## Files

| Path | Content |
| --- | --- |
| `index.html` | The page and the prototype controls |
| `css/aidar.css` | All styles. Theme and density arrive as CSS variables. |
| `js/tokens.js` | The three themes, three densities, status colours and the chart palette |
| `js/ui.js` | Shared parts: status mark, table, charts, cards |
| `js/i18n.js` | English and Simplified Chinese interface text |
| `js/data.js` | The eight scenarios, built on the shared fixtures |
| `js/screens-home.js`, `js/screens-more.js` | The screens of the first release of the mock |
| `js/screens-ops.js` | Monitors, tasks, proposals, activity, statistics, rules, settings |
| `js/screens-care.js` | The health screens from the profile to the family space |
| `js/screens-access.js` | Sign-in, the page that allows an AI client, and the list of clients in Sources |
| `js/screens-links.js` | The cross-drive graph, the health timeline, the health expenses, and a picture of an AI client |
| `js/screens-said.js` | What was said in an AI client and waits, the waiting health statements, and the page that records something urgent |
| `js/screens-facts.js` | Facts, changes and reports of the person: changes that wait, facts without a document, one open item, reported health facts, a topic, kept reports, changes of the family record |
| `js/screens-mail.js` | The mail buttons on Today, their results and their setup, the page for an account that is not on the access list, the end of Microsoft sign-in |
| `js/screens-settle.js` | Aidar and the calendar differ, closing a case, what counts at once |
| `js/app.js` | Router, phone, tablet and desktop shells |
| `tools/smoke.js` | Renders every screen in every scenario and viewport and checks the markup. Needs Node only. |
| `tools/shots.js` | Layout checks in Chromium and the screenshots. Needs Playwright. |
| `tools/compress.py` | Reduces the screenshots to 256-colour PNG files. Needs Pillow. |
| `tools/canvas.js` | Exports 84 views as static artboards for the Owner's private design canvas. Run it again after a change to the mock. Needs Playwright. |
| `screenshots/` | 84 PNG files, 780 px wide for the phone |

The screenshots are reduced to a 256-colour palette to keep the repository small. Read them for layout and wording. Take colour and contrast values from `js/tokens.js`.

## Checks

```
node docs/rc9/ux/mockups/tools/smoke.js
node docs/rc9/ux/mockups/tools/shots.js shots
python3 docs/rc9/ux/mockups/tools/compress.py
```

Results on 2027-01-01. These are checks by the builder. They are not an independent review and not acceptance evidence.

| Check | What it covers | Result |
| --- | --- | --- |
| `smoke.js` | 67 screens x 8 scenarios x 4 viewports x 3 combinations of theme, density and language = 6432 renders. No exception, no `undefined`, no class without a style rule, tables and chart labels well formed, token variables complete. Privacy: no health value, meeting text or name of the other household on Today, the widget or the attention list. Offline copy keeps its gap. Urgent notice first. Visit Brief complete. The 16 monitor cases of FX-PAA-PARITY give the change, distance and state of the fixture. The line for an unfiled urgent item gives no hint of its content. A missing mark never closes a notice. On the page that allows an AI client, health starts off, the answer repeats the switches, the notice that data leaves Aidar is shown, and the mark of a client stands at its address only. The map and the list of the graph hold the same links. The outstanding amount of the invoice is that of the fixture. | All checks pass |
| `shots.js`, first viewport | Today at 390 x 844 in 8 scenarios x 3 themes x 3 densities x 2 languages: the next-appointment row ends above the tab bar. With an urgent notice this is required in compact density only. The mail buttons below it also end above the tab bar in compact and standard density, except with an urgent notice or the notice on Microsoft sign-in. | All checks pass |
| `shots.js`, layout | 67 screens x 2 densities: tap targets of 44 px or more, no horizontal overflow at 390 px, no text under 12 px, no word cut inside a table cell | 278 checks pass, 0 script errors |

Not checked: a real iPhone or iPad, Safari, VoiceOver, text at 200 percent, landscape, the Scriptable widget on a device.

## Faults found by looking at the screenshots, and fixed

The automated checks passed before each of these was found. Each has been fixed, and a check was added where one was possible.

| Fault | Fix | Check added |
| --- | --- | --- |
| Font names in double quotes cut the inline style short, so density and status variables were missing | Style builder corrected | Yes, in `smoke.js` |
| The attention block collapsed to no height | Children of the main column no longer shrink | First-viewport check |
| Reset rules were stronger than component rules: invisible search placeholder, dark text on a dark button, lost margins | Resets moved to zero specificity | No |
| Full-page screenshots were cut to one viewport | Height rule corrected for the full view | No |
| First viewport overflowed in the comfortable density | Lead card and coverage line shortened, heights measured | First-viewport check |
| Header date and sub-line truncated or orphaned, also on inner screens | Two-line scope chip, wrapping sub-line | No |
| "Evidence 2" link stranded on its own row of the lead card | Moved to the card's top row | No |
| Next-appointment title truncated, counter labels wrapping, coverage note too long, search placeholder clipped | Wording and widths adjusted | Overflow check |
| Evidence sheet overlapped by the tab bar | Layer order corrected | No |
| Edge labels of the evidence map hidden behind nodes | Drawing order corrected | No |
| Two-clock chart: marker over a segment label, last tick label clipped | Label positions corrected | No |
| LDL chart: point label over the axis tick | Label position corrected | No |
| Icons in the state table misaligned | Alignment corrected | No |
| Widget art crossing the numbers, widget text at 11 px | Flat widget background, 12 px minimum | Text-size check |
| Words cut in the middle in narrow table columns | Column widths | Yes, broken-word check in `shots.js` |
| Tap targets under 44 px on segment buttons, the Prepare button and chips | Minimum heights, 44 px hit area on chips | Yes, in `shots.js` |
| Control border of the winter theme under 3:1 on the tinted surface | Border colour darkened | Contrast table, Specification 07.2 |
| Wording that contradicted a fixture: reminder date, who moved a meeting, meeting claims, sync note | Replaced with fixture wording | No. Compared by reading. |

## Faults found by the independent review, round 1, and fixed

| Fault | Fix | Check added |
| --- | --- | --- |
| The offline scenario said "9 of 9" and "full coverage" although the copy had a disconnected source | The copy keeps its gap. The offline notice stands on top. | Yes, in `smoke.js` |
| A critical result or a vehicle safety concern had no first place on Today | Scenario `urgent`, screen `notice` | Yes, in `smoke.js` |
| The Visit Brief left out sections and rows without saying so | All twelve sections with their state, all 12 result rows | Yes, in `smoke.js` |

## Faults found while the 16 screens were added, and fixed

| Fault | Fix | Check added |
| --- | --- | --- |
| Value labels of the monitor chart covered each other when two mornings lie close together | Labels alternate above and below | No |
| Settings showed raw markup in one cell, and offered "Drag" where a button is needed | Cell corrected, a Move button | No |
| The Tax column of the statistics table was cut | Column widths | Broken-word check |
| The urgent notice was marked "Overdue" in the list while the Overdue count was 0 | The mark says "Urgent" | No. Compared by reading. |
| The notice screen let a newer report without the mark close the notice | The notice stays first and says so. The person decides. | Yes, in `smoke.js` |
| Intake said that no source marked anything as urgent while files were unread | The sentence is limited to the pages read and counts the unread files | Yes, in `smoke.js`: the numbers are compared with the file list |
| "Recorded" on the emergency card and the profile hid entries without a current value and unavailable sources | The gap stands beside the entries | Yes, in `smoke.js` |

## Faults found while the last four screens were added, and fixed

| Fault | Fix | Check added |
| --- | --- | --- |
| A list item that needs a new approval was shown with Withdraw and Close, although it moves into the next list | The table of items follows the Data Design | No. Compared by reading. |
| The notice that data leaves Aidar was a grey line below the table | A note of its own before the answer, also when a client asks for more | Yes, in `smoke.js` |
| A date of earlier access carried a green mark at the name of the client | Plain text. The mark stands at the address only. | Yes, in `smoke.js` |
| The AI client promised sentences that no contract names | The text says that Aidar asks for them. Logged as A27. | No |
| The list of links called every link that is not confirmed "Suggested", also a disputed one | One function gives the state, with "Disputed" and "Confirmed, with evidence against it" | Yes, in `smoke.js` |
| The sentence under an opened invoice took the approved amounts of all claims | Only the claims of that invoice. What a figure leaves out stands under the figures. | Yes, in `smoke.js` |
| The emergency card showed the year of birth only | The date of birth as it is recorded | Yes, in `smoke.js` |

## Faults found while the mail buttons were added, and fixed

| Fault | Fix | Check added |
| --- | --- | --- |
| The row of mail buttons ran under the tab bar in standard density | The label of the next appointment stands under its time, and its note fits on one line | Yes, in `shots.js` |
| Mail on request said "since 3 Feb" while its setup was made on 9 Feb | Same date in both | No. Compared by reading. |

## Privacy

Synthetic data only. The people, organizations, amounts, dates and results are those of the shared fixtures in `docs/rc9/` of the requirements track, or invented for the mockup and listed in the Specification, section 22.1.
