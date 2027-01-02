# Aidar development notes: phone, recovery and health (UX-01, DD-05, OP, DD-06, UX-02)

Choices and differences of this track that a reviewer or a later step must know. The commands are in `Foundation-Notes.md`. Built from the screens and the specification at `8e1eb5a` (docs/rc9/ux) and the contracts at `104425d`.

Evidence class of everything below: **simulation** (container PostgreSQL, built Worker in miniflare, Chromium with the measures of the phone). A physical iPhone, a real provider and an unattended run are NOT_RUN.

## Where this track stands: stage 2, begun 2027-01-01

The Owner approved stage 2 on 2027-01-01. The part of this track is the pages of step F-05. Stage 1 (UX-01, SCR-ALLOW) passed its reviews and joined the common branch at 75d9dc7 (pull request 9). Nothing is deployed, and `main` is unchanged.

| Part | State |
| --- | --- |
| UX-01, SCR-ALLOW with the two lists in SCR-SOURCES | Stage 1. Reviews PASSED, joined. |
| F-05: page of an account that is not on the list, text of the sign-in page, choice of another account (R6) | Built at 3ac6680. Review PASSED in round 1 of 3, 2027-01-01 03:38 UTC. |
| F-05: line and page on the end of Microsoft sign-in | Built at 3ac6680 against the contract rows A-80 and A-84. Part of the same review. |
| F-05: the same with the real answers of the service (`9828c48` of the core thread) | Joined and tested: from the press on the sign-in page over the simulated provider to the page, and the notice by date for the first and the second account of the list |
| DD-05, mail buttons, OP-02, OP-01, OP-06, OP-03, DD-06, UX-02 | Later stages |

The results of the tests stand in the pull request, each with its commit and time.

What B1 taught: the faces of a device decide whether a word has room. Every narrow or enlarged screen is therefore drawn with the wide face `DejaVu Sans` on every machine. A test that means Chinese must choose it, because the language of the account goes before that of the phone.

## F-05: the pages

Built from UX 21.3 and 21.10 at `0cf1e37` and the contract rows A-80, A-81 and A-84 at `3018ba3`. The answers of the UX thread of 2027-01-01 03:15 UTC go before the drawing where they differ (F3 to F6).

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| F1 | The service sends the browser to `/?sign_in=not_listed&provider=P#ENTRY.TEXT` and sets the cookie `__Host-aidar_refused=TEXT`. `refusal.ts` shows the number only when both texts are equal, exactly one such cookie exists, and the number has the grammar of this provider. | N216: a prepared link could otherwise show the number of a stranger, and the owner would let the stranger in. |
| F2 | The number is read once, before anything else reads the address. The cookie is deleted and the part behind the # leaves the address bar and the entry of this tab (Back and reload show no number). Aidar stores the number nowhere. The list of visited pages that the browser keeps by itself still holds the address (F05-2). A reload shows the page without a number. | It names an account. |
| F3 | Without a number the page has another title and text and one button to the sign-in page. It names no provider and says nothing about an account or a try. | Nobody has confirmed anything then. |
| F4 | "Nothing was saved about this try." in place of "Nothing." | L57 |
| F5 | The sign-in page has no link "Privacy". | There is no text behind it (L59, before public registration opens). |
| F6 | A copy that the browser refuses says "Not copied. Select the number and copy it by hand." One tap selects the whole number. | The design had no words for it. |
| F7 | A genuine refusal stands above everything, also when somebody else is still signed in on this phone. The page without a number appears only when nobody is signed in. | A prepared link must not take the screen from a signed-in person. |
| F8 | "Use another account" and "Change account" set a mark in this tab (`aidar.another`). Until the next sign-in both buttons then ask with `choose=account`, for which the service asks the provider for its account chooser. An ordinary sign-out does not set it. | R6. Without it the provider may send the same account back without a question. |
| F9 | The service worker leaves `/auth/` to the network, like `/api/`. | The callback of the providers is there now. |
| F10 | The line on the end of Microsoft sign-in is drawn from `sign_in_notice` of GET /home on all pages, also on the lists. | GET /attention carries the same value for the same snapshot (A-84). One source cannot disagree with itself, and the line stays when the phone is offline. |
| F11 | Words that the design does not have, confirmed by the UX thread on 2027-01-01 03:26 UTC: 1 day, the last day ("ends today"), and the page after the end and without a date. After the end the page speaks of "the date entered in Aidar", because Aidar does not know whether the secret was renewed. Dates have the short month, as everywhere in Aidar. The table "When the line stands on Today" is a reference of the design and not on the page. | The design draws the page for 24 days only. |
| F12 | The address of the page is `/sign-in-ends`. For an account that gets no notice it is "not found". | Only the first account of the list may learn of it. |

Limits: a request of an AI client that was waiting behind the sign-in is lost after a refusal, and the client has to ask again. When a copy of Today is some days old, the days left are those of the copy, as every figure on it, and the line above it says so.

### Logged by the review of F-05

Nothing here is repaired. The full text stands in the review in pull request 12.

| No. | Point | Due |
| --- | --- | --- |
| F05-1 | After a real refusal on a phone where somebody else is still signed in, "Use another account" opens Today of that person, without the sign-in page and the chooser. No access is gained. The button ends that session first since UX-02, and stays on the page when it could not. | Done in UX-02 |
| F05-2 | The browser's own list of visited pages keeps the address with the number (seen in Chromium; Safari NOT_RUN). The number is no password. Either accept it, or let the service pass the number another way (A-84). | Decision **before live use**, architecture |
| F05-3 | After the end date the column "Now" says as a fact that Microsoft sign-in stops. It holds only if the secret was not renewed. | Next version |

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
| R6 | "Change account" does not ask the provider for its account chooser. | Done in F-05 (F8) |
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


## UX-02: Home and daily use

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| D1 | Each press of a mail button has a request key of its own. | The service finds the request that is still open by itself. An old key would answer with the past. |
| D2 | A visit ends when the app was hidden for more than 30 minutes, or starts again. The service is told once for each visit, and only while Today is on the screen. | The contract asks for one call for each visit and names no length. |
| D3 | The list of changes stays for the whole visit. What the service counts as new after the call is put above it. | Otherwise the next count after a minute would empty the list before the person has read it. Without an answer the list is held and the call is made again with the next copy. |
| D4 | At most five changes stand on Today, with the number of all. The way to all of them is the Daily Log. | A-97 names Activity. The contract of Activity has no list of changes, and the log holds each of them. Told to the design thread. |
| D5 | The counts through the day show at most three times: the first and the last two. The title says how many there are. | Four figures do not fit beside each other on a phone. |
| D6 | A group that the service leaves out draws nothing. A day whose open items are not known any more says so. | An empty panel would read as "nothing". |
| D7 | An amount that waits stands above the comparison, with every message that names an amount, and two answers that name their amount. | Data Design 09 rule 6. There was no drawing: the words went to the design thread for the specification. |
| D8 | "Nothing here can be changed by mistake" is gone from the page of a record. | The choice of an amount changes it. |
| D9 | In Activity a stored value without a word says "No word for this yet". Its key is never shown. | Every value of today has its word (`core/words.ts`, with a test of thread A). This is for a value of a later release. |
| D10 | On Today, a message that no record holds leads to its line in Activity. It has no page of its own and no evidence link. | Its ID is the one of the line. The page of a record would answer "not found". |
| D11 | Activity has no tab Effects yet and says so below the runs. | The contract has no group for it. It comes with the writes at a provider (XO-05). |
| D12 | Every request of Home names the kind of device (phone, tablet, desktop). | The last visit is kept for each kind (A-97). A tablet is a touch device whose shorter side has 600 points or more. |
| D13 | In the log a client is named only when the entry was said through it. For what a client read from a source, the line says "An AI client from" and the source. | The origin of such an entry names the source and not the client. |
| D14 | A proposed change opens on its own page where the service names it in `opens`, and from a page of knowledge. Where the service only names the record (older rows of Today, the lists and the log), it still opens on the page of a record. | `GET /events/{id}` answers for the ID of a proposal and gives the value before and after. `opens` arrives with the services of PA-02. An earlier form led to the place of the later page, where the change could not be seen (review of UX-02, MF-1). |
| D15 | The table "Open items" of Tasks and dates holds the items without a due date and the row of the write-backs. Every item with a date stands in the bars (the nearest 14) and in the table "Dated items", with what waits beside it. | Otherwise an item would stand twice, and its two rows could differ while pages are loaded. |
| D16 | The steps stand on the page of the item, not in the list. "Set a date" and a closed item lead there. | A step needs the version that the person has seen. |
| D17 | An amount with a comma is refused with a word and not read as a guess. | "1,234" means two things in the two languages of the accounts. |
| D18 | After "Withdraw" the page goes to the list. | The item has no page any more. |
| D19 | The page of an item offers to take it out of its case, not to move it to another one. | No reading gives the open cases yet. Asked of thread A. |
| D20 | The sheet of the account has no choice of the scope. | An account has one workspace in the contract of today (UX 21.12, block 3: only with more than one). |
| D21 | After a sign-out the sign-in page names "Google or Microsoft" while `GET /session` does not say with which provider the account signs in, or when it names both. | Nothing is guessed. The field comes with PA-02. |
| D22 | The question before a sign-out comes for a statement of a meeting that is being corrected and for the entry of the mail button. Every other form is a sheet, over which nothing else can be pressed. | UX 21.12 rule 1. |
| D23 | "Use another account" on the page of a refused account, and "Change account" while a client connects, say nothing about the provider of the person who was signed in. | That person may be somebody else. |
| D24 | The sheet "Correct" compares its fields with the version that it was filled from (`draft.ts`). When a newer version comes while it is open, each field that the person typed stays and every other field takes the newer value, also a field that is sent together with a typed one (the amount with its currency, the three fields of a repetition). Only the parts that were typed are sent. A part that was typed here and changed elsewhere is named in the sheet: "Look again at what you typed here". Where nothing was recorded before, the preset beside the typed value (currency, unit) counts as seen. | Reviews of PR 24, MF-1 twice: otherwise a second "Save" writes old values over newer ones. |
| D25 | On the page of a proposal, Approve is drawn and is off with the reason in words while something stands in the way: a missing field, a record not picked, the scope not said, or a calendar that Aidar may not write to. | The person sees what is needed. Nothing is chosen for them (ACT-04). |
| D26 | When the client that writes is paused, missing or without the right, the change can still be approved and the page says that it then waits. | The approval is the person's, the writing is the client's (UX 16.2). |
| D27 | The times of a change are corrected in the time zone of that change, and its first and last moment are always sent together. | One half of a period in another zone would move the appointment. |
| D28 | When the first day is corrected, the last day moves by the same distance on the sheet, until the person gives it a day of its own. What is sent is the last day that the sheet shows. | The length of the appointment is not what the person changed. Review of PR 24, MF-2: a day that is sent and not shown is a wrong value. |
| D29 | Withdraw and Close read the two values again when the sheet opens. Each button names the value that it keeps. Without a difference there is one button and nothing is sent about a value. | `keep` needs the time of the reading that the person saw. |
| D30 | The closing of a case that was asked for in an AI client shows the open items of the case and sends exactly these. Approve is off until they are read. | UX 16.5 and 16.7. Closing ends none of them. |
| D31 | A closing of a case and a rule have no "Correct". | Their fields are in no form of a record. The words are changed in the conversation, or the case is closed on its own page. |
| D32 | A check, another attempt and a closing of an approved list stand beside each item. Only the withdrawal is offered for all that is not written. | The contract wants the numbers of the items for the other three. |
| D33 | A field that this release cannot name is shown as "Another field", and a value that it cannot name is said to be there. | A person decides on the whole proposal. Nothing may be left out silently. |
| D34 | The sheet "Waiting" says for whom an item waits already when another device said so while the sheet is open. Every other form was checked for the fault of D24: the forms of a claim rest on a text that the service cannot change (the role has no right to it), the sheets for an amount, a client, a mail order, a log line and a reason write no value that they were filled with. | Request of the coordinator with MF-1. |
| D35 | In a list of lines (expiry dates, triggers) a newer version keeps its own lines, without those that the person took away and with those that the person added. | D24 for a field that holds several lines. |
| D36 | Only "Correct" goes on with a newer revision of a proposal. The sheets Reject, Decline, Withdraw, Close and "Leave one out" close when another revision comes, and the page says which one is the newest. | They answer what the person saw when they were opened (L14 of the review), and the numbers of the items belong to that revision. |
| D37 | `missing` names `record` when the request did not say which record it changes, and `target` when the calendar or list is missing. Only the first is filled by the choice on the page. A record of `choose_from` is offered for the field that it names. | Contract of thread A at 3b4d669 (settles L11 of the review). |
| D38 | "What counts at once" shows the switches of each client first, then what always waits, then the entries that counted, one list for each client that has some. The table "When you turn one on or off" of the design is told after each change instead of standing on the page. | UX 21.11. The person comes for the switch. |
| D39 | An entry that counted is confirmed in the list with the version that the list shows. Correct and Withdraw lead to the page of the item, which has both steps. A fact or a note has no step yet. | One place for each step. Facts and notes get theirs with POST /edges/{id}/decisions in stage 5. |
| D40 | The form that closes a case opens in the page after a button, not as a sheet, so that each open item of the case can be opened from it. The day is filled with today, as in the drawing. Nothing else is chosen, and a missing part is named on the press instead of a button that is off. | UX 16.7. A button that is off does not say why. |
| D41 | A correction of the closing sends only what the person typed, by the rule of D24. Reopen is one tap, because nothing is lost: the result and the outcome stay in the history. | UX 16.7, DETAIL-05. |
| D42 | The page of a record that differs asks "Which one holds?" for each calendar or list by itself. The answer carries the time of the value that the page showed. The button names every field that differs. "Enter another day" comes with the form that corrects a record. | UX 16.6. An answer never takes a value that nobody saw. |
| D43 | What a case taught has a block of its own on the page of the case. Its question after a closing or a correction stands only until the person answers it or leaves the page, and "Keep it as it is" and "Not now" send nothing. A reminder whose day went by is no fault while it is not touched. | UX 16.7 at 0578d84, KNOW-07. |
| D44 | An answer closes only the form that was sent. A form that was opened while the answer was on its way stays. | L18 of the review of PR 24. It also made one test fail now and then. |
| D45 | The agenda is a page of its own with Today, 7 days and 30 days. The count of Home opens it. The exact set of that count for its snapshot stays behind the filter of the lists (`/attention?bucket=agenda_today`), and the page reads the present state. A day is called free only when it is verified. Without that the page writes a dash in place of a zero. Bars stand for 7 days; for 30 days the table alone. | UX 16.1, NUM-02, HOME-03. |
| D46 | An overlap stands on both rows with its minutes. The picture also draws "Attend the review", "Attend the call" and "Ask to move one". The rules of UX 16.1 and the contract have no such step, so the page says in words that an assistant can be asked and that the request waits as a proposal. | ACT-03. Aidar writes to no calendar by itself. |
| D47 | "Is this the same?" stands once for each pair, above the days, and is put to the entry that the calendar made. | BOX-04. |
| D48 | An urgent notice is a part of the page of its record and stands first there. While it is open the page is called "Urgent notice". 911 is named only when the service says that the guidance holds in Canada. Everywhere else, and when the place is not known, the page names the emergency number of the place. | UX 03.7. A wrong number is worse than none. |
| D49 | The sheet answers the notice and the version that the person read. When another notice took its place in the meantime, nothing can be saved until the person has read that one. | G11 of UX 03.7, MED-07. |
| D50 | "Add a record" stands in the Inbox. A field that names a vehicle, a contract, a case or a trip is chosen from a list of the service with a search field. On the page of such a record the entry starts with this one field filled. What a closed case taught starts only on the page of that case. | UX 21.1; nothing is filled in from a guess (NUM-02) |
| D51 | The first press on Save asks what is similar and saves only when nothing is. The similar records are shown for exactly what was typed: after another change the next press asks again. | BOX-04: nothing is saved before the person has seen them. |
| D52 | More than three characters of an account, card or membership number are not sent at all, in a new record and in a correction. | PUB-04: a longer one is not kept, so it need not leave the phone. |
| D53 | A value that stands beside an empty first field (a time without its day, a currency without its amount) is named and not dropped. | A new record would lose it without a word. |
| D54 | The page of a record (`/record/{kind}/{id}`) leaves out of its correction what a document decides, and names these fields. A correction shows the earlier value beside the new one and needs a reason. | UX 05.2, 14.1 |
| D55 | While Aidar looks for similar records and saves, no field of the entry can be changed. Who closes the sheet while it still looks takes the save back. Once the entry was sent, the sheet stays until the answer is there, at most 20 seconds for each request. | Review of delivery 4, MF-1: an entry was saved after "Close without saving", and a health mark chosen after Save was not sent. |
| D56 | The sheet that closes an urgent mark of a mail asks "Should urgent marks of this sender still count?" only after "It was not urgent" and "No such mark in the original". Yes stands at the start, and only No is sent. When the service cannot stop the marks of this sender, nothing is closed and the sheet says so. | UX 03.7: a sender is never silenced without the explicit word of the person. |
| D57 | The line "3 more items marked urgent in … could not be filed" opens the list of what needs attention. The senders who do not count stand in a table of their own in Sources with "Let count again". | UX 03.7, 21.2. The single mails have no address of their own beyond the three lines. |
| D58 | The question about a calendar with many entries gone has a sheet of its own in Activity, with its two answers and none chosen. It says first what follows from the chosen one. It answers the number that the person read: once the line has changed, it takes no answer and asks the person to look again. | UX 16.1, ACT-03; L245 of the review of PR 27. |
| D59 | A calendar in Sources says the days that its last lists held, in words: "Days read to", "Full list to … read …". The name at the provider stands beside its kind. | UX 21.2: the person sees by the name which calendar it is, and an entry after these days is not known to be missing. |
| D60 | `aidar_ctx` and `aidar_marker` read and write more tables of the Inbox than before (the lists `INBOX_RIGHTS` and `INBOX_POLICIES` of the deployment check). `ops.hold_for_person` marks a file for the owner of the account without a right of the client. | A reading must be able to close what it found to be about health, and can open nothing with it. |
| D61 | The scope `aidar.intake` has the purposes of `aidar.events.write`. | A finding can be an event, and that function looks first for the one that Aidar has. What a client reads is a matter of its tools. |
| D62 | A candidate for a document that a client may name carries `provider_ref`, and its `intake_id` can be null. | A file outside the Inbox has no entry until it is named. Told to the core and the design thread. |
| D63 | Two additions to the contract: `GET /inbox?intake_id=` gives one file by its entry in every state, and `GET /inbox/{id}/open` leads the owner of the source to the folder at the provider. Each opening and each refusal is one row of the audit in the same call. The row names no folder when the person may only read the health of its person, because such a person writes nothing about it. | The page of a file, and the button Open Drive Inbox of UX 21.1, had no reading. |
| D64 | Opening the Inbox reads the own folders once when the last look is two minutes old or older, shows first what Aidar holds, and then asks for the list again. | JOB-06, and N314 of the architecture track: a file that was just put into the folder is seen, and a reload starts no second look. |
| D65 | A file has one entry for each revision. Filing writes no line in the Daily Log; a record that is made from it does. | The log tells what changed in the records, not where a file lies. |
| D66 | After a person says that a file does not concern health, the file, its evidence and its entries are free. A record that was made from it before keeps its marker until a person clears that one. | Nobody has said that the words of the record are free of it (Data Design 05). No version is written for the file or for what follows it, as in `setHealthMarker`; agreed with the core thread. |
| D67 | The entry of a file whose findings are all held is closed only when an event was held for a decision, as `open_item`. Its owner is then cleared. | The decision stands on the record. Everything else waits in the Inbox. |
| D68 | `expected_revision` in the findings is the ID that Aidar gave. A STALE answer to a decision carries only the version. | The page reads the list again. Nothing of the other answer is told. |
| D69 | The phone sends a file in the pieces that the service names, and always asks the provider first how much it holds. The address of the upload stays in the memory of the open page. It is forgotten when the session ends. | The address needs no sign-in, so it is a secret. |
| D70 | The end of an upload changes no open screen. It asks only for the list of the Inbox when that one is shown. | Found in the test: the arrival of a file took the text away that the person was typing. |
| D71 | `connect-src` allows one more address, the upload address of Google Drive. | The bytes never pass through Aidar (BOX-02). |
| D72 | A withdrawn item keeps its page, with the reason and no button. After Withdraw the person stays there. An item whose source is out of reach says "The source is not available" in place of its words. "By your word" stands at everything that the person ended without evidence, with the note beside it. | UX 16.3, L74; N308 and N309. |
| D73 | A refused decision about a proposal is read with the words of the contract (`newer_revision`, `similar_exists`, `open_items`) and with the numbers of the items. Any other word, such as `record_changed`, shows the general sentence that the record changed in the meantime. | Contract of part A (packages/contracts/src/base.ts); note of thread A, 2027-01-01 |
| D74 | `tasks-service.interface.test.ts` takes every step on the page of an open item with the service itself: priority, correction, waiting, done, open again, cancelled, a version of another device, withdrawn. The other tests of these pages lay the answers over the service. | Condition of thread A for joining PA-01 |
| D75 | The open question about an emptied calendar gets a new version when a later reading would end other entries, so an answer about the earlier number is refused and ends nothing (migration 0068). The same reading once more is no news. The sheet says that an answer was not recorded only after a refusal, not when the reply was lost. | Review of PR 24, delivery 5, MF-1 and L36. Before, 24 entries could be cancelled by an answer about 11. |
| D76 | A file of which the client counts no page was not read to its end: the contract refuses `total: 0`, and the service keeps such a file open with `pages_missing`. | Review of PA-01, round 1 (ChatGPT): a claimed file could be closed with "nothing to record" although no page was read. |

### Logged, not decided here

| No. | Point | For |
| --- | --- | --- |
| D-L1 | Confirm, correct and withdraw an entry that a client reported; the activity of five weeks; search in the log | The steps that bring the routes: KD-09, CP-05, statistics |
| D-L2 | A run of Activity has no marker, no "not eligible" and no filter in the contract | Next version |
| D-L3 | The sheet that closes a line keeps the version it opened with: after a refusal it has to be opened again (L1 of the review). | Done with the pages of PA-02 |
| D-L4 | The sheet offers all six reasons for every kind of line (L2). | Next version |
| D-L5 | "What changed" has no view since the brief cutoff, and no line for a missing brief (L4). | With PA-03 |
| D-L6 | A correction in the log has no link to the entry that it corrects (L5). The name of the client of a reported entry is not sent (L3, PA-04). | Next version |
| D-L7 | Signing out is hard to find: the button stands only at the very bottom of All of Aidar and of Settings (first real sign-in on the test deployment, 1 January 2027). | Done (UX 21.12) |
| D-L8 | Done for what part C of PA-02 serves: `proposals-service.interface.test.ts` takes an entry from the list through a correction to an open item, links an expense, corrects a contact, closes a case, rejects, approves a list and turns on a switch, all with the service itself. Changes of a calendar or a task list, appointments and the page of knowledge that opens a proposal again are still tested with answers laid over the service. | Calendar and tasks with part D |
| D-L9 | The service of an entry ("SVC-06") did not fit the form of a word in the contract (`FieldValue`). | Done: `{service}` at 3b4d669 |
| D-L10 | A proposal cannot be marked as concerning somebody's health on its page (`concerns_health_of`). | With the first Health pages |
| D-L11 | The page that allows a client does not yet say "What you say in this assistant waits until you confirm it in Aidar" (UX 21.8). The scope `aidar.statements.write` is not in the contract. | With the step that brings the scope |
| D-L12 | A private row opens a proposal without content and with no way to the Health pages, where nothing opens yet (L12 of the review). | Before health entries can be said to a real client |
| D-L13 | The line "What you said and have not confirmed" adds `numbers.said` and `private_items`. The contract does not say that the two never count the same one (L13). | With part C |
| D-L14 | When the event cannot be read, Withdraw and Close offer only the plain button and do not say why (L15). A time without a day, or the day of a birthday without its month, is dropped without a word (L16). | Next version |
| D-L15 | What a case taught is settled (D43). Left: a line of a list that was changed in the form and also elsewhere stays twice, and the form names the list (L17 of the review of PR 24). | Next version |
| D-L16 | "No" to "Is this the same?" has no place in the contract, so the page has no such button and says that both stay until the person answers (UX 16.1). The question comes back at every visit. | Done with the pages of part D (D94) |
| D-L17 | The question about a calendar that is suddenly empty (UX 16.1). | Done with the contract of XO-03 (D58); the rest is D-L32 |
| D-L18 | The agenda is tested with answers laid over the service. The tests are repeated with `GET /agenda` and the joining of two entries. This page joins only together with that service, because the tab and the count of Home open it. | Before the join, PA-02 part D |
| D-L19 | Three parts of UX 03.7 have no field in the contract: that a newer report no longer carries the mark (G10), since when a source is not available (G12), and who can close a notice when this person may only read it (G13). The page says in words what holds in each case. | Done with the pages of part D (D97) |
| D-L20 | The pages of urgent notices are tested with answers laid over the service (D-L18). Evidence for a contact or a confirmation cannot be linked on the page yet. | Before the join; evidence next version |
| D-L21 | Choosing a vehicle, contract, case or trip in any form and the purpose of a trip are done with part B (POST /records/choices). "Propose to my calendar" on a saved record and "No" to "Is this the same?" are still to be built. | Done with the pages of part D (D94, D96) |
| D-L22 | The browser's own Back leaves an open sheet with its text and does not ask. Close, Escape and a press beside the sheet do ask. Every sheet of Aidar is the same in this. | Next version |
| D-L23 | The reason of a correction is asked for on the page of a record and not on the page of an open item, where the contract does not need it either. | Next version |
| D-L24 | Review of delivery 3, L24: the switch for facts can be turned on while a counted fact has no Confirm, Correct or Withdraw on the page before stage 5. | Settle before part C joins |
| D-L25 | Review of delivery 4: L28 (an entry on a case with a health mark still says that every member can see it; the detail of a case carries no mark) and L29 (no page sets a health mark after saving; the name and the dates of a case cannot be corrected and a case cannot be withdrawn on the phone). An event, a decision and a review are corrected and withdrawn from their page since part B (D82). | L28 before the first health pages; L29 next version |
| D-L26 | Review of delivery 4: L30 (urgent notices must not leave the list after "Show more") and L33 (a day of repair after the day of confirmation). | Done with the pages of part D: the notices come with every page of the list, and the form checks the order of the two days |
| D-L27 | Review of delivery 4: L31, L32 and L34 (words of a correction sheet and of a failed lookup). | Next version |
| D-L28 | Review of delivery 4, round 2, L35: after an outcome that is not known, the question on leaving still says that the entry was not saved. | Next version |
| D-L29 | UX 21.2 wants the time since when moved older mail may be missing. The contract gives only yes or no, so the page says it without a time. | Next version, with a field of the sources track |
| D-L30 | "Corrected" on an urgent notice that rests on a mail does not ask about the sender, because closing a notice has no such field. | Done with the pages of part D (D97) |
| D-L31 | Two sentences of UX 03.7 are not built: that a later copy no longer shows the mark, and what each reason changes. | The first before OP-04, the second next version |
| D-L32 | The question about an emptied calendar stands only in Activity. The agenda and the list of what needs attention lead to it when their readings name it. UX 16.1 also names the number before and the days ahead; the service gives only how many would end. | Done with the pages of part D (D95) |
| D-L33 | The sheet and its words speak of a calendar. With XO-05 the same question comes for a task list, with the same two answers. Settled with D87. | With XO-05 |
| D-L34 | Records that were made from a file before a later "no" to health stay marked, and no page leads to them from the file. | With the first Health pages |
| D-L35 | An older revision can still be claimed after the person said that the file moved, until the next sweep, which is hastened. | Next version |
| D-L36 | The search for a file by name has no index, and `lookForFile` asks once for each account that shows the file (one audit row each). | Measure before a real drive |
| D-L37 | The CPU time of a folder that is read inside a request is not measured. The free limit is 10 ms. | Before a real drive, CP-07 |
| D-L38 | Two presses of Check now with the same key at the same moment can answer that it is still running. A folder that was stopped and is active again answers as partly read, and the next sweep lists it. The owner of a source without the right to write for the person of a health folder is refused. | Next version |
| D-L39 | A paused folder answers a search of a client as not complete. A named original on OneDrive gives `not_every_source_read`. | With OneDrive |
| D-L40 | `generated_file` is never set: nothing tells yet which files an assistant made. | With the step that makes files |
| D-L41 | A file that was filed first and then removed at the provider, while a second copy of it remains, leaves the copy as a duplicate of a file that is gone. | Next version |
| D-L42 | An upload is lost when the page is loaded again, one file goes at a time, and its progress is shown only on the page of the Inbox. | Next version |
| D-L43 | Whether a real browser may read the header `range` of the answer of Google is not proven. Without it the phone sends a file again from its beginning and stops when nothing moved on. | N240, CP-07 |
| D-L44 | `urgent_mark_absent` of the findings has no effect before the notices exist. | With PA-02 part D |
| D-L45 | Adding a record needs the reading of the Inbox: when that one fails, the button is not there. The same sheet opens from a record and from a case. | Next version |
| D-L46 | Two sentences about a health marker have no page yet: that the first person is replaced when another one is chosen, said before saving, and that a refusal with `still_named` names no other record and leads through the case and the records that are shown. | With the first Health pages |
| D-L47 | The evidence of a mail still says that marks of this sender do not count after the sender was let in again, because the mark on the evidence is never taken off (L37). | Next version |
| D-L48 | The attention list leads from the question about an emptied calendar to Sources, where it has no answer. Only Activity has it (L38, with D-L32). | Done with D95: the line in the list leads to the agenda, where the question stands |
| D-L49 | Review of PA-01, round 2, page: the health folder is listed first and preselected on the Inbox (L40). | Before a real drive, CP-07 |
| D-L50 | Review of PA-01, round 2: the line about an upload that did not finish also counts the one that is on its way (L41); "What arrived is kept" stands also when the provider dropped the upload (L43); "Check now" depends on the upload state of the folder (L44); small words (L45). | Next version; L44 before a real drive |
| D-L51 | Health "No" is accepted for a file that lies in a health folder, and the page then says that every member sees it (L42). | Before a real drive, CP-07 |
| D-L52 | `ops.hold_for_person` does not check the lease of its caller, which passes the leased entry (R2-1). A list of a calendar that names entries as cancelled leaves the version of the open question (L39). | Before a second caller; next version |

## PA-02 part B: records, facts and cases (service and pages)

Built from Data Design 09 ("Records that a person enters", "Facts that a person states", "Correcting and withdrawing", "Closing a case and what it taught", "An amount that waits for a person" rule 7) and the rows N113, N114, N315 to N317. Migrations 0075 to 0080, one file each for the dates of a fact, the entry, the correction of a record, the correction of an event, the case, and the amount with the repetition. The rules that hold for all parts stand in `Core-Notes.md`.

### How it works

| Part | Rule in the code |
| --- | --- |
| One way in | `life.refuse_entry`, `life.similar_records` and `life.enter_record` check, compare and write every kind. The routes add receipt, origin and health choice. The same functions serve a confirmed proposal (part C). |
| One way to change | `life.change_record`, `life.correct_event`, `life.change_case` and `life.change_experience` check the version, write the next one with its reason and bring the dates to the new values |
| A date of a fact | An open item that names its record (`made_from_kind`, `made_from_id`). Only a renewal is owed. The others lapse and are in no count overdue. It is corrected on the record, not on its own page |
| A fact of a person | `fact_state` stated. It enters no verified total: an expense without a receipt is `no_receipt` |
| A case | Closed, corrected and opened again by a person only. Closing ends no item, reminder or proposal |

### Choices and differences

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| D77 | The purpose of a trip is withdrawn and the trip stays. | The trip itself comes from documents |
| D78 | An answer "keep" about a waiting amount makes the amount that stands the one of the person too. It then needs no source. One test of PA-04 that had passed a review was changed for this. | Data Design, "An amount that waits for a person", rules 3 and 7, read literally |
| D79 | An amount whose sources are only out of scope keeps its place and is shown nowhere. The page says that it is withheld. No other amount moves up, also not one in another currency where one amount stands for the event. | Rule 7, settles PA04-9 |
| D80 | The repetition that a person states for an item of a document is an action of its own (`repeats_changed`) and leaves the words of the item as they were. | Settles PA02-9. As a correction it would count as the word of the person for the whole item |
| D81 | `Task` has the field `made_from` and the steps have `repeat`. The page of a date leads to its record and offers only what the service takes. | UX 16.3 |
| D82 | The page of an event, a decision or a review has the link "Correct or withdraw" when the service allows it. It opens the page of records with the same sheets; the correction goes to `PATCH /events/{id}` with the version in `If-Match`. The sheet says that the words stay readable in the Daily Log. | UX 15.2, UX 05.2; DETAIL-05 |
| D83 | `records-service.interface.test.ts` takes every step with the service itself: an expense entered, recognised as the same, corrected and withdrawn; a reading with a chosen vehicle; a contact whose birthday leads back to it; a decision corrected and withdrawn; a case with an entry, closed, taught and opened again. | Answers to D-L8 for this part |
| D84 | A correction ends an open item only when the record names its date no more. An item whose day has passed keeps its state and takes the new words, amount or day, and a day that has passed gives no reminder. Entering a fact with a day that has passed still makes no item. | Round 1 of part B: a renewal that was overdue was withdrawn when only its fee was corrected |
| D85 | The receipts of an entry and of a correction hold no day. They name the version of each date and the reminder, and the answer and its repetition read the days there (`life.kept_answer`, `life.record_answer`, `life.event_answer`). A date that the caller may not read any more is left out of a repeated answer. | Round 1 of part B; Data Design 05: a receipt holds no stored value |
| D89 | The join with part C. The statement of a deadline that a person enters names the item that it was written for, so a health marker that is set later reaches it: `life.make_item` takes the ID from `life.enter_record`. | Found when the tests of part C ran with the real functions; a test failed before the correction |
| D90 | The page and the approval of a proposal know every kind of record (0079, last section). The page shows what the record holds now and what is similar. An approved change of a log entry or of a case goes through `life.correct_event`, a closing through `life.change_case`, a withdrawal through `life.change_record`, and each asks about similar records as its own page does. | The comments in 0071 and 0072 left this to part B. Before, a correction of an event was always refused, and a correction that made two records the same was written without a question |
| D91 | An approval, an entry that counts at once and an entry on the page take one lock for each kind of record, so the second one sees the first. | An entered record never doubles one that exists |

### Logged, not decided here

| No. | Point | For |
| --- | --- | --- |
| D-L53 | Forgetting must follow the column `made_from_id`, which has no foreign key. | KD-09 |
| D-L54 | On a database that is older than 0056, the marker of an invoice can count as taken from its contract. A later marking then hides more, never less (R3-1 of part A). | Before live data |
| D-L55 | Dates: a birthday cannot be cancelled on its own; an expiry that an older statement names and a newer one does not stays; another record with a like name on the same day keeps a date of its own; the weekly list of keeping in touch is not built. | Next version; the list with the weekly edition |
| D-L56 | Similar: an entry of the log without a day is similar to every one of its kind; a refusal with `held_already` can name a record whose sources are out of scope. | Next version |
| D-L57 | Correction: one of an unrelated field is refused when the values that stay already break a rule between two fields, or when an inactive person stays on the entry. The kind of an entry cannot be corrected. | Next version |
| D-L58 | Taking a person or a service away from an entry leaves its health marker and its domain. | With the first Health pages |
| D-L59 | After a person corrected an event of a source, its words count as worded by a person, and the statement is kept with the version of the item only. Taking `awaiting_decision` back to proposed opens the item also when a proposal waits. | Parts C and D |
| D-L60 | Cases: the reminder of a trigger stays in the count of Home until the trigger is taken out, and the line shows the title of the case and not the words of the trigger; done deadlines are not among the entries; a trigger does not follow the successor of a repeated item; a change of what a case taught raises the version of the case. | Next version |
| D-L61 | A first amount in another currency than the one that waits becomes the current one. | Next version |
| D-L62 | A repeated answer about a case names the present day of a trigger that was moved after it, because such a reminder is moved in its own row. | Next version |
| D-L63 | Review of part B, round 2, pages (L46): return in "Search the list" saves the whole entry, because the field stands inside the form. It needs more than 50 records of one kind. What is saved is what was typed, without the record that was looked for. | First change of the next version of these pages, before live data |
| D-L64 | The same review (L47): an entry that starts from a health case is saved with the health mark, while the sheet says that every member can see it. A correction sheet says nothing when a health record is chosen. The real audience is smaller than the words say. | With the first Health pages |
| D-L65 | The same review (L48 to L50): no sentence above 50 records that more are not shown; "Nothing was changed yet" after an answer that was lost but had arrived; the correction page of a decision or a review is headed "Event"; a resemblance that was there before is called new. | Next version |
| D-L68 | Review of part B, round 2, service: the receipt of `api.choose_amount` (0046, PA-04) still holds the amounts and the currency. The rule of D85 applies to it as well. | Next version; PA-04 |
| D-L69 | The same review: no function or route adds up money yet. The step that first does must count only what is paid and verified. | The step that brings a money total |
| D-L70 | The closing of a case that comes as a proposal without its day, result or outcome cannot be completed on the page of the proposal: the approval names what is missing, and the person closes the case on its own page. `memory_propose` should ask for all three. | KD-09 |
| D-L71 | Review of part B, round 3 (pullrequestreview-6586978894), point 1. A closing proposal can carry `open_items_seen` in its own fields, and the question about open items is then not asked. `life.approve_change` must take it from the decision only. No function makes such a proposal yet. | Due with PA-02 part D (thread A), must fix before KD-09 |
| D-L72 | The same review, point 2 (R2-1 of part C, now also for events and cases). An ID in capital letters in a marked proposal passes the check `other_person`, and its words reach a record without the marker. Same correction as R2-1. | Due with PA-02 part D (thread A), must fix before KD-09 |
| D-L73 | The same review, points 3 and 4. An approved correction of a log entry or a case is kept without a reason, which its page requires. An action that the page does not have raises an exception instead of a refusal. | KD-09 |
| D-L74 | The same review, point 5. For an event that a source made, the page of a proposal says Entered whatever its state is, and gives no due date and no reminder. | Before a proposal can change such an event |
| D-L75 | The same review, point 6. When the source of a record is out of reach, the page of a proposal shows no present value, but still its title and what is similar to it. Only the same owner sees it. | KD-09 |
| D-L76 | The same review, point 7. An experience and its case, and a proposal that is replaced and the lock of its kind, are locked in two orders. A deadlock ends one request with an error and loses nothing. | KD-09 |

## Where approved changes go (pages for XO-05)

Panel "Calendars and task lists" in Sources (UX 21.2; ACT-03, ACT-04), on the route `PUT /sources/{id}/write-target`. The tests in `write-target.interface.test.ts` run with the service itself.

| No. | Choice or difference | Reason, and what follows |
| --- | --- | --- |
| D86 | The switch stands only when a complete list has named the calendar or the task list. Before that the row says "After the first complete reading". A second calendar keeps its switch, which cannot be turned, and says "One calendar only". Switching off is always possible. | The service refuses the same (`issue.list_unknown`, `issue.other_calendar`), and its reason still stands when something changed meanwhile |
| D87 | The question about many entries that are gone at once speaks of tasks when the exception has `object_kind` tasks. | D-L33 |
| D88 | A completed task without a date says "No date". "Needed" stands only when `missing` names the occurrence. | Found by thread A for part D |
| D92 | The page of a proposal names the state of a case and of an entered record (Closed, Entered). Before, it said "a value that this page cannot name". | Found by the page tests with the service itself |
| D93 | An answer about two values carries the version of that difference, and the sheet that ends a proposal finds the difference by the calendar that the proposal writes. An event can stand in more than one calendar. The page says what taking the other side does: takes the value, cancels, calls it done, lets it stand again, or withdraws. | The first entry of the list could be another calendar, and "Takes this value" was wrong for a cancelled entry |
| D94 | "No, keep both" stands beside "Yes, join the two". The receipt says that Aidar asks again only when a title or a time changes. | UX 16.1, D-L16 |
| D95 | The question about an emptied calendar stands above the days of the agenda with the number before, the days and the number of the last reading. The list behind a count has one line that leads there. Activity and the agenda use the same sheet (`emptied.tsx`). | UX 16.1, D-L32 |
| D96 | "Propose to my calendar" stands on an event or an appointment that is not over, and on an open deadline that no provider holds. Any other record is proposed through its open item. The sheet names only the calendars, and for a deadline the task lists, to which Aidar may write. It sends the version that stood on the page when it was opened. | UX 21.1, ACT-11 |
| D97 | An urgent notice says that a newer report no longer carries the mark, since when its source is not available and what to do, and who can close it. With "Corrected" the page asks about the sender of a mail, with the words of Activity (`sender.tsx`). | UX 03.7, D-L19, D-L30 |

| No. | Point | For |
| --- | --- | --- |
| D-L66 | UX 21.2 says that the row tells when the client reads another calendar than the one that was meant. The service refuses such a report with `issue.other_list`, and `GET /sources` does not say so. The page cannot show it. | Before a real calendar; service |
| D-L67 | The Effects tab of Activity (UX 21.4) has no reading yet. | When the reading exists |
| D-L77 | Review of PR 36 (issuecomment-8294742294, L53). A source with an expired sign-in keeps its switch on, and the row of "Calendars and task lists" does not say that nothing can be written there now. The panels above it say so. | Before a real calendar |
| D-L78 | The page cannot know that an entry stands in a calendar already, or that a proposal for it waits, before the person asks. It learns it from the refusal. A field on the record would let it leave the button out (UX 21.1). | Next version |
