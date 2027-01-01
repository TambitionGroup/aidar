/* Aidar UX mockups - facts that a person states, the state of an open item, a change beside the present value, own health
   facts, the page of a topic, kept reports and changes of the family record (contract rows A-49 to A-58).
   Drawn on Sat 13 Mar 2027, 09:00. All values are invented (Specification 22.1, U26). Synthetic data only. */
(function (A) {
  var U = A.ui, num = U.num, sub = U.sub, card = U.card;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var ref = '<span>design reference</span>';
  var me = 'Avery Chen · private to this person';
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var nr = function () { return U.st('unknown', 'Not recorded', P1); };
  var need = function () { return U.st('approval', 'Needed', P1); };
  var stated = function () { return U.st('info', 'Said by you', P1); };
  var acts = function (html) { return '<div class="rowx wrap" style="margin-top: 8px">' + html + '</div>'; };
  var tbl = function (cap, cols, rows) { return '<div style="margin-top: 6px">' + U.tbl({ cls: 'tbl-last', caption: cap, cols: cols, rows: rows }) + '</div>'; };
  var two = function (cap, a, b, rows, w) { return tbl(cap, [{ h: a, w: w || 36 }, { h: b, w: 100 - (w || 36) }], rows); };
  var three = function (cap, h, w, rows) { return tbl(cap, h.map(function (x, i) { return { h: x, w: w[i] }; }), rows); };
  var s = function (label, o) { o = o || {}; o.small = true; return U.btn(label, o); };
  var tiny = function (t) { return '<p class="tiny muted" style="margin-top: 6px">' + t + '</p>'; };
  var said = function (when) { return '<p class="small muted" style="margin-top: 4px">Reported through Assistant A, ' + when + '. Not confirmed by you.</p>'; };
  var ask = function (q, items) { return '<p class="b" style="margin-top: 8px">' + q + '</p><div class="seg" role="radiogroup" aria-label="' + U.esc(q) + '" style="margin-top: 6px">' + items.map(function (t) { return '<button type="button" role="radio" aria-checked="false" class="seg-b">' + t + '</button>'; }).join('') + '</div>'; };
  var help = function () { return U.note('overdue', '<b>If this is severe, sudden or getting worse, call 911 or go to the nearest emergency department now.</b> Aidar alerts nobody. <a href="#/urgent-entry">Record something urgent</a>'); };

  /* The mark of an event whose approved change is not verified at the provider: the earlier value stands beside the new one. */
  A.notYet = function (before) { return U.st('pending', 'Not yet at the provider', P1) + sub('calendar still says ' + before); };

  /* ---------- Proposals: a change of something that exists (A-53 to A-55) ---------- */
  S['said-change'] = function () {
    return {
      hdr: { title: 'Changes you asked for', sub: 'Waiting for you · Sat 13 Mar 2027, 09:00', back: 'said' }, tab: 'agenda',
      body:
        card('<span class="tag">Change of a record</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'The scope summary is done',
          said('Sat 13 Mar, 08:25') + three('The record now and what you said', ['Field', 'In Aidar now', 'You said'], [28, 34, 38], [['State', 'Open', '<b>Done</b>'], ['Done on', dash, '<b>Fri 12 Mar</b>'], ['Due', 'No date', 'No change'], ['Record', 'Version 2', 'Made from version 2']]) +
          tiny('Confirming does the same as “Done” on the page of the item.'),
          s('Confirm', { kind: 'primary' }) + s('Correct') + s('Reject') + s('Open the item', { kind: 'quiet', href: '#/task-item' })) +
        U.sec('The record changed after you said it', ref, three('A change made from an older version', ['Due date', 'Value', 'From'], [38, 28, 34], [['When you said it', 'Wed 31 Mar', 'version 3'], ['In Aidar now', '<b>Fri 2 Apr</b>', 'version 4, you, 12 Mar'], ['You said', '<b>Mon 5 Apr</b>', 'Assistant A, 11 Mar']]) +
          '<p class="small" style="margin-top: 6px"><b>Nothing was saved.</b> Look at the present value and decide again. “Use Mon 5 Apr” makes revision 2 from version 4, the one you see here.</p>' + acts(s('Use Mon 5 Apr') + s('Keep Fri 2 Apr'))) +
        card('<span class="tag">Calendar change</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Move the tire change to Friday',
          said('Sat 13 Mar, 08:30') + '<h3>This calendar entry belongs to</h3>' + two('The event of Aidar that holds the calendar entry', 'Event', 'In Aidar', [['Tire change at the garage', 'Calendar • Personal' + sub('one entry, does not repeat')]], 48) +
          '<h3>Now and proposed</h3>' + three('The calendar change, now and proposed', ['Field', 'Now', 'Proposed'], [26, 37, 37], [['Day', 'Thu 18 Mar', '<b>Fri 19 Mar</b>'], ['Time', '09:00 to 10:00', 'No change'], ['Reminder', 'Wed 17 Mar', '<b>Thu 18 Mar</b>'], ['Others', dash, 'No notice from Aidar']]) +
          tiny('The assistant read Thu 18 Mar, 09:00 in the calendar at 08:29. If the entry has another time when it is written, nothing is changed and it comes back here.'),
          s('Approve revision 1', { kind: 'primary' }) + s('Correct') + s('Reject')) +
        U.sec('Nothing in Aidar holds the entry', ref, '<p class="small">Aidar shows what is similar in text and time. You choose one, or make a new event.</p>' + three('Similar events for an entry that Aidar does not hold', ['Event in Aidar', 'When', 'Choose'], [40, 28, 32], [['Garage visit' + sub('no calendar entry yet'), 'Fri 19 Mar', s('This one')], ['Tire storage pick-up' + sub('has an entry of its own'), 'Fri 26 Mar', s('This one')], [mut('None of them'), dash, s('New event')]]) +
          '<h3>The chat did not say which record</h3><p class="small">“Move my appointment” names none. Aidar shows the same kind of list and chooses nothing. Until you choose, “Approve” waits.</p>' + U.asof('Without the reference of the entry the change cannot be approved. An event that you may not see is never named. A new event gets a reminder or an open item only when you switch that on.')) +
        card('<span class="tag">Task to complete</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Water filter: change the cartridge (invented)',
          said('Sat 13 Mar, 08:34') + two('The task that will be completed', 'Field', 'What will be done', [['Occurrence', '<b>The one of Fri 12 Mar</b>'], ['Repeats', 'Every 3 months' + sub('the next one stays open')], ['Task list', 'Todoist • Personal'], ['Open item in Aidar', 'Becomes done as well, Fri 12 Mar']], 40) +
          tiny('The task is completed only while the occurrence of Fri 12 Mar is the open one. A whole series cannot be completed.'),
          s('Approve revision 1', { kind: 'primary' }) + s('Correct') + s('Reject')) +
        U.sec('Approved, not yet at the provider', U.st('pending', 'Pending', P1), three('An event whose change has not reached the calendar', ['Tire change', 'In Aidar', 'In the calendar'], [28, 36, 36], [['Day', '<b>Fri 19 Mar</b>', 'Thu 18 Mar'], ['Reminder', 'Thu 18 Mar', dash], ['State', U.st('pending', 'Not yet at the provider', P1), 'Read 08:29']]) +
          U.asof('Every view of the event has this mark until the change is read back: Today, Agenda, the brief and the item.')) +
        U.sec('End the change', ref, '<p class="small">“Withdraw” ends the writing. <b>Aidar puts nothing back.</b> The day that you approved stays in Aidar, and the calendar keeps its own. You can say at once which one holds.</p>' + three('The day in Aidar and in the calendar when you withdraw', ['Field', 'In Aidar', 'In the calendar'], [26, 37, 37], [['Day', 'Fri 19 Mar', '<b>Thu 18 Mar</b>' + sub('read 08:29')], ['Reminder', 'Thu 18 Mar', 'Wed 17 Mar' + sub('made when the day differs')]]) +
          acts(s('Withdraw, and keep Thu 18 Mar', { kind: 'primary' }) + s('Withdraw, and keep Fri 19 Mar') + s('Withdraw only')) + tiny('“Withdraw only” leaves the question open. Until you answer it, the earlier day holds and the appointment counts once under “Failures”.') + '<div class="rowx wrap">' + U.more('Aidar and the calendar differ', '#/differs') + '</div>') +
        U.sec('Written late', ref, '<p class="small">You withdrew the change, and the calendar reports now that it was written after all. <b>Which day holds?</b></p>' + three('The day of the calendar and the day in Aidar', ['Where', 'Day', 'Choose'], [27, 23, 50], [['In the calendar' + sub('read 10:05'), '<b>Fri 19 Mar</b>', s('Keep Fri 19 Mar', { kind: 'primary', aria: 'Keep Fri 19 Mar, the day in the calendar' })], ['In Aidar', 'Thu 18 Mar', s('Keep Thu 18 Mar', { aria: 'Keep Thu 18 Mar, the day in Aidar' })]]) +
          tiny('The first one writes Fri 19 Mar to the event. The second one leaves the calendar as it is. Aidar changes it only after a new proposal.')) +
        U.sec('Before you approve', ref, two('Reasons why an approved change would not be written now', 'Aidar says', 'What you can do', [
          ['Nobody writes changes', 'Name a client under “Who does the daily work” in Sources.'], ['The client that writes is paused', 'Start it again in Sources. The change waits.'], ['The client may not see this private item', 'Only a client with both rights for this person writes it.'], ['Aidar may not write to this calendar', 'Allow it in Sources, after its name was read once.'], ['The record became private after the text was written', 'Look at the text again. A neutral word stands in its place.']
        ], 42) + two('What you see beside the text of a change', 'Line', 'Example', [['Text that the calendar gets', '“Tire change at the garage”'], ['Time with its zone', 'Fri 19 Mar, 09:00 to 10:00, Toronto time'], ['At the same time', 'Delivery of the shelf, Fri 19 Mar, 09:30'], ['Also waiting for this time', 'A proposal to move “Call the plumber”']], 42) + U.asof('Aidar says this above “Approve”. With the first three reasons you can approve all the same, and the change waits. With the last two “Approve” is off until you did what stands beside it.')) +
        card('<span class="tag">Change of a rule</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Standing instruction (invented)',
          said('Sat 13 Mar, 08:40') + two('The present and the new words of the rule', 'Version', 'Words, in full', [['Now, version 2', '“Put bills before invoices in the brief.”'], ['New, version 3', '“Put bills before invoices in the brief, <b>and leave out bills that are paid</b>.”']], 32) +
          two('What the change does', 'Field', 'After you confirm', [['Applies to', 'Morning Brief' + sub('no change')], ['State', 'Stays active' + sub('the new words apply from then on')]], 32) + tiny('A pause, a new start and the end of a rule wait here in the same way.'),
          s('Confirm', { kind: 'primary' }) + s('Correct') + s('Reject')) +
        card('<span class="tag">Limit of a monitor</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Product B, lower limit',
          said('Sat 13 Mar, 08:44') + three('The limit now and what the assistant sent', ['Field', 'Now', 'Sent'], [32, 28, 40], [['Limit', num('70.00') + sub('points'), '<b class="num">68.00</b>' + sub('points')], ['Source', 'Issuer’s terms', 'issuer-b.example/terms' + sub('address from the assistant')], ['You checked it', '1 Mar 2027', need()]]) +
          acts(s('Open the source', { ext: true }) + s('I checked it today')) + tiny('Without your check the limit is saved as not verified, and the monitor says “Unknown” until you do it.'),
          s('Confirm without a check') + s('Correct') + s('Reject')) +
        U.sec('What you can ask for in a chat', ref, two('Changes that can start in an AI client', 'You ask for', 'What waits here', [
          ['Another date, amount or fact', 'The present value beside the new one'], ['An open item: done, cancelled, open again, priority, waiting', 'Its state now and after' + sub('A bill, an invoice or vehicle care may need evidence. Then the answer names what is missing.')], ['A calendar entry: new, changed, cancelled', 'The event it belongs to, and the change'], ['A task: new, changed, completed, cancelled', 'The same, with the date of the occurrence'], ['A rule: new, changed, paused, started again, ended', 'Its words now and after'], ['A health record', mut('Waits on the Health page of that person')]
        ], 44) + U.asof('A request in a chat is no approval. The change of a calendar or a task needs an approval here, and is then written by the client that does this work.'))
    };
  };

  /* ---------- One service: facts that you stated (A-49) ---------- */
  S.stated = function () {
    return {
      hdr: { title: 'Said by you', sub: 'Personal · facts without a document · Sat 13 Mar 2027, 18:00', back: 'services' }, tab: 'home',
      body:
        U.chips(['All <b>7</b>', 'Points', 'Memberships', 'Contacts', 'More'], 0) +
        U.sec('Seven facts', '<span>no document yet</span>', tbl('Facts that a person stated', [{ h: 'Fact', w: 38 }, { h: 'You said', w: 36 }, { h: 'Still open', w: 26 }], [
          ['Aurora Air points' + sub('balance'), '24,150 points' + sub('as of Fri 12 Mar'), 'Not verified'], ['Museum pass (invented)' + sub('membership'), '95.00 CAD a year' + sub('renews 1 Jun'), 'Not verified'], ['Dana Lopez' + sub('contact, colleague'), 'Birthday 9 Sep' + sub('no year. Keep in touch: yes'), mut('Nothing')], ['Northwind, support contract' + sub('contract'), '1 Jan to 31 Dec 2027' + sub('30 days notice, signed: yes'), 'Document missing'],
          ['Invoice to Northwind' + sub('issued by you, no. 2027-04'), num('1,130.00') + ' CAD' + sub('you said: paid'), 'Payment not verified'], ['Family car (invented)' + sub('vehicle, 2021'), 'Tag “Blue”', 'Recall not verified'], ['Drive of Tue 9 Mar' + sub('purpose of a trip'), 'Client meeting' + sub('class: business'), mut('Nothing')]
        ]) + U.asof('“Said by you” stands at each of them wherever it is shown. Mark them in the lists of their service, beside the facts that have a document.')) +
        U.sec('A balance over time', '<span>Aurora Air points</span>', U.bars({ label: 'Aurora Air points: 21,400 on 31 December 2026 from a statement, 22,900 on 31 January 2027 from a statement, 24,150 on 12 March 2027 said by you.', max: 30000, items: [{ l: '31 Dec', v: 21400, t: '21,400' }, { l: '31 Jan', v: 22900, t: '22,900' }, { l: '12 Mar', v: 24150, t: '24,150', q: true }] }) +
          U.legend([['background: var(--s1)', 'Statement of the program'], ['border: 1.500px solid var(--s1); background: repeating-linear-gradient(45deg, var(--s1) 0 2px, transparent 2px 5px)', 'Said by you']]) +
          tbl('Points balance by date', [{ h: 'As of', w: 26 }, { h: 'Points', w: 24, a: 'r' }, { h: 'From', w: 50 }], [['12 Mar 2027', '<b class="num">24,150</b>', stated() + sub('the present one')], ['31 Jan 2027', num('22,900'), 'Statement of the program'], ['31 Dec 2026', num('21,400'), 'Statement of the program']]) +
          two('Points that expire', 'Expires', 'Points', [['30 Jun 2027' + sub('reminder 1 Apr'), num('2,000') + sub('said by you')]], 50) + U.asof('The latest date is the present balance. With the same date the statement of the program comes first. Another unit than before is refused.')) +
        U.sec('When the contract arrives', ref, '<p class="small">The document stands beside what you said, field by field.</p>' + tbl('The contract as stated and in the document', [{ h: 'Field', w: 24 }, { h: 'You said', w: 25 }, { h: 'Document', w: 25 }, { h: 'Shown', w: 26 }], [
          ['End', '31 Dec', '31 Dec', 'Document'], ['Notice', '30 days', '<b>45 days</b>', '<b>45 days</b>' + sub('differs')], ['Rate', num('85.00') + sub('CAD, hour'), mut('Not in it'), num('85.00') + sub('said by you')]
        ]) + tiny('The document decides field by field. A field that it supports can no longer be corrected or withdrawn here. What you said stays beside it.')) +
        U.sec('When a document arrives and it is not clear', ref, '<div class="svc-h">Is this the same membership?</div>' + three('The stated membership and the document that arrived', ['Field', 'You said', 'In the mail'], [30, 35, 35], [['Name', 'Museum pass', 'Museum pass, family'], ['Fee, CAD', num('95.00'), num('110.00')], ['Renews', '1 Jun 2027', '1 Jun 2027']]) + acts(s('The same one', { kind: 'primary' }) + s('Two memberships') + s('Decide later')) + tiny('Until you answer, nothing is overwritten and nothing is counted twice.')) +
        U.sec('Not in any verified total', '<span>CAD</span>', tbl('Stated rows that are not counted', [{ h: 'Row', w: 40 }, { h: 'Amount', w: 24, a: 'r' }, { h: 'Why not', w: 36 }], [['Invoice to Northwind', num('1,130.00'), 'Said by you only' + sub('stays open')], ['Museum pass, fee', num('95.00'), 'Said by you only']]) + U.asof('Each total names the rows that it leaves out. “Paid” is what you said. The invoice closes when a payment is verified.')) +
        U.sec('The purpose of a trip', '<span>Tue 9 Mar</span>', '<p class="small">You said: “The drive on Tuesday was a client meeting.” Two drives fit. Choose one.</p>' + tbl('Trips of the day to choose from', [{ h: 'Trip', w: 30 }, { h: 'Km', w: 13, a: 'r' }, { h: 'Class of the app', w: 27 }, { h: 'Choose', w: 30 }], [['08:20 to 08:55', num('12.0'), 'Unclassified', s('This one')], ['12:10 to 12:25', num('4.5'), 'Personal', s('This one')]]) +
          '<h3>Your class</h3>' + U.seg(['Business', 'Commuting', 'Personal'], -1) + tiny('Your class stands beside the class of the app, which stays as it is. Aidar says nothing about tax.')) +
        U.sec('Before a new one is saved', ref, two('What each kind shows before the save', 'Kind', 'Shown before you save', [
          ['Points balance', 'Earlier statements of the program and their unit'], ['Membership', 'All memberships of the same issuer'], ['Contact', 'Everybody with a similar name' + sub('Two people are never merged.')], ['Contract', 'Contracts with the same party'], ['Invoice you issued', 'Invoices to the same party with this amount' + sub('A bill that you have to pay is a deadline.')], ['Vehicle', 'Vehicles of the same make and model' + sub('No field for an identification number or a plate.')], ['Trip', 'The trips of that date and vehicle']
        ]) + U.asof('An account, card or membership number shows its last three characters. A longer one is refused and not kept. A doctor, a clinic or health cover belongs to Health.')) +
        '<div class="rowx wrap">' + U.btn('Add a fact', { kind: 'primary', href: '#/inbox' }) + U.btn('Correct', {}) + U.btn('Withdraw', {}) + '</div>'
    };
  };

  /* ---------- Tasks: one open item and its states (A-54) ---------- */
  S['task-item'] = function () {
    return {
      hdr: { title: 'Request to an outside party', sub: 'Open item · version 3 · Sat 13 Mar 2027', back: 'tasks' }, tab: 'agenda',
      body:
        U.sec('Now', U.st('waiting', null, P1), '<dl class="kv"><dt>Waiting for</dt><dd><b>Jordan Patel</b>, an answer</dd><dt>Since</dt><dd>Sat 13 Mar 2027</dd><dt>Next look</dt><dd>Sat 20 Mar <span class="muted">(7 days, unless you say otherwise)</span></dd><dt>Due</dt><dd>No date. It cannot be overdue.</dd><dt>Priority</dt><dd>Medium</dd></dl>' +
          '<h3>Priority</h3>' + U.seg(['High', 'Medium', 'Low', 'None'], 1) + acts(s('Done', { kind: 'primary' }) + s('No longer waiting') + s('Correct') + s('Cancel the item')) + U.asof('Priority and waiting never move a due date. An item that waits past its due date is waiting and overdue.')) +
        U.sec('What each step does', '', tbl('Steps of an open item', [{ h: 'Step', w: 24 }, { h: 'You give', w: 36 }, { h: 'Then', w: 40 }], [
          ['Waiting', 'For whom or what, since when, next look', 'Stays in the open lists'], ['Done', 'The day' + sub('not in the future'), 'Reminder ends. A filing date moves to its next period once.'], ['Cancelled', 'A reason', 'Reminder ends. Never called done.'], ['Open again', mut('Nothing'), 'Old due date. The reminder returns when its day is still ahead.']
        ])) +
        U.sec('Your task list has a task for it', '<span>Todoist • Personal</span>', '<p class="small">“Done” and “Cancel” change this item in Aidar. <b>The task “Answer from the outside party” stays open there.</b></p>' + acts(s('Propose to complete the task') + s('Leave the task'))) +
        U.sec('An item that repeats', ref, two('What repeats, and who says so', 'Line', 'Shown', [
          ['Repeats', 'Every 12 months, by the document' + sub('or “by you, 13 Mar”')], ['Nobody has confirmed it', U.st('approval', 'Says it repeats', P1) + sub('“Confirm the repetition.” Until then no next item is made.')], ['When it is done', 'The next item is made once. “Next: 13 Mar 2028” stands here.'],
          ['A later document names the next date', 'It joins the next item when issuer, kind and number are the same.'], ['The document shows no number', '<b>“This may be the same as: Insurance renewal, 13 Mar 2028.”</b> The waiting one holds the repetition, the new one the amount. End the one you do not need.']
        ], 36)) +
        U.sec('Two values, two reminders', ref, '<p class="small">The task list says Thu 18 Mar, Aidar says Fri 19 Mar. The item shows both, the earlier one holds, and each has its reminder.</p><div class="rowx wrap">' + U.more('How you settle it', '#/differs') + '</div>') +
        U.sec('In a case', '', '<dl class="kv"><dt>Case</dt><dd><a href="#/case-close">Dishwasher repair (invented)</a></dd></dl>' + acts(s('Take it out of the case') + s('Another case')) + U.asof('When a case is closed, its open items stay open.')) +
        U.sec('Closed items', '<span>last 30 days</span>', U.chips(['All <b>4</b>', 'Done <b>3</b>', 'Cancelled <b>1</b>'], 0) + tbl('Closed items with day, reason and person', [{ h: 'Item', w: 38 }, { h: 'State', w: 28 }, { h: 'By', w: 34 }], [
          ['Library books back', U.st('ok', 'Done', P1) + sub('Fri 12 Mar'), 'You' + acts(s('Open again', { aria: 'Open again: Library books back' }))], ['Bill of the internet provider', U.st('ok', 'Done', P1) + sub('Mon 8 Mar'), 'Payment seen' + sub('evidence linked')], ['Quarterly filing, Q4', U.st('ok', 'Done', P1) + sub('Tue 2 Mar'), 'You' + sub('next: 20 Apr')], ['Compare phone plans', U.st('unavailable', 'Cancelled', P1) + sub('Thu 4 Mar'), 'You' + sub('“Plan stays as it is”') + acts(s('Open again', { aria: 'Open again: Compare phone plans' }))]
        ])) +
        U.sec('Your word is not enough here', ref, tbl('Items that need other evidence before they are done', [{ h: 'Item', w: 38 }, { h: 'What is missing', w: 40 }, { h: 'Cancel', w: 22 }], [
          ['Oil service (invented)', 'The receipt or record of the service', 'Possible'], ['Invoice check', 'Evidence that the invoice was settled', 'Possible'], ['Pending write-backs', 'The write-backs themselves', 'Not possible'], ['An item that waits for your decision', 'Your decision on the proposal, claim or notice', 'Not possible']
        ]) + U.asof('“Done” is refused, and the item names what is missing. Nothing changes.')) +
        U.sec('History of this item', '', tbl('Versions of the item', [{ h: 'Version', w: 20 }, { h: 'Change', w: 48 }, { h: 'When, who', w: 32 }], [['3', 'Waiting for Jordan Patel', '13 Mar, you'], ['2', 'Priority: none to medium', '10 Mar, you'], ['1', 'Entered, no due date', '8 Mar, you']]))
    };
  };

  /* ---------- Health: facts about yourself that you stated (A-50, A-57) ---------- */
  S['own-health'] = function () {
    return {
      hdr: { title: 'Reported by you', sub: me, back: 'profile' }, tab: 'health',
      body:
        help() +
        card('<span class="tag">Condition</span>' + U.st('approval', 'Needs your answer'), '“Migraine again”',
          said('Fri 12 Mar, 21:25') + two('Fields of the condition', 'Field', 'You said', [['Since when', 'About 2015'], ['Body site', nr()], ['Over', 'No']]) +
          ask('Do you feel it at this moment?', ['Yes', 'No']) + '<p class="small muted" style="margin-top: 6px">“Yes” opens the urgent entry with these words, or changes them to a symptom with the question whether it is severe. “No” lets you confirm the condition.</p>',
          s('Confirm', { disabled: true, aria: 'Confirm. Available after you say that you do not feel it now' }) + s('Change to a symptom') + s('Correct') + s('Reject')) +
        U.sec('What you reported', '<span>9 facts</span>', tbl('Health facts that the person reported', [{ h: 'Fact', w: 32 }, { h: 'You said', w: 38 }, { h: 'Stands in', w: 30 }], [
          ['Condition', 'Hay fever, since childhood' + sub('over: no'), 'Problems and history'], ['Procedure', 'Wisdom teeth removed, 2009' + sub('month not recorded'), 'Procedures and stays'], ['Implant or device', 'Dental implant, 2018', 'Emergency card, with this mark'], ['Blood type', 'O positive' + sub('not confirmed by a laboratory'), 'Personal details, emergency card'], ['Height', '172 cm, 1 Mar 2027', 'Personal details'],
          ['Doctor', 'Dr. Lee (invented)' + sub('family doctor, main doctor'), 'Providers and cover'], ['Cover', 'Harbourline Insurance, plan “Family”' + sub('from 1 Jan 2027, CAD, first'), 'Providers and cover'], ['Dose taken', 'Tablet A, 1 tablet' + sub('Fri 12 Mar, 08:05'), 'Doses, below'], ['Diet, exercise, sleep', 'Walk, 40 minutes' + sub('Thu 11 Mar'), 'Habits, below']
        ]) + U.asof('Each one says “reported by you”. A condition is never a diagnosis, also when you say that a doctor said it: its clinical state stays “Not recorded” until a source sets it. A limit or a benefit of the cover comes only from a document. No policy or card number is kept.')) +
        U.sec('“None known” no longer holds', '<span>emergency card</span>', three('Implants on the card before and after', ['Field', 'Before', 'Now'], [30, 32, 38], [['Implants and devices', 'None known' + sub('you, 10 Feb'), '<b>Dental implant</b>' + sub('reported by you, 13 Mar')]])) +
        U.sec('Two blood types', ref, tbl('Blood type from two sources', [{ h: 'Blood type', w: 30 }, { h: 'From', w: 40 }, { h: 'State', w: 30 }], [['O positive', 'Reported by you' + sub('not confirmed by a laboratory'), U.st('due', 'In conflict', P1)], ['A positive', 'A laboratory report' + sub('invented, 3 Nov 2025'), U.st('due', 'In conflict', P1)]]) + tiny('Both stand on the emergency card with this mark until you correct one. Aidar does not choose.') + acts(s('Correct mine') + s('Open the report'))) +
        U.sec('A new main doctor', ref, three('Main doctor now and after the save', ['Doctor', 'Now', 'After'], [40, 28, 32], [['Dr. Lee (invented)', '<b>Main doctor</b>', 'Doctor'], ['Dr. Moss (invented)', dash, '<b>Main doctor</b>']]) + tiny('One main doctor at a time. The save ends the mark of the other one, who stays in the list.')) +
        U.sec('Doses you reported', '<span>last 3 days</span>', tbl('Doses taken by day and time', [{ h: 'Day', w: 22 }, { h: 'Medicine', w: 34 }, { h: 'Amount', w: 24 }, { h: 'Time', w: 20, a: 'r' }], [['Fri 12 Mar', 'Tablet A', '1 tablet', num('08:05')], ['Fri 12 Mar', 'Tablet B', '1 tablet', num('08:05')], ['Fri 12 Mar', 'Tablet B', '1 tablet', num('20:10')], ['Thu 11 Mar', 'Tablet A', '1 tablet', num('08:00')]]) +
          U.asof('Two doses on one day are two rows. A dose starts no medicine and stops none. A day without a row means that nothing was reported, not that nothing was taken.')) +
        U.sec('Habits you reported', '', tbl('Diet, exercise and sleep in your words', [{ h: 'Day', w: 22 }, { h: 'Kind', w: 22 }, { h: 'You said', w: 56 }], [['Thu 11 Mar', 'Exercise', 'Walk by the lake, 40 minutes'], ['Thu 11 Mar', 'Sleep', 'About 6 hours'], ['Wed 10 Mar', 'Diet', 'No sugar in coffee']]) + U.asof('Never added to the values of Apple Health and never compared with them.')) +
        U.sec('A dose or a condition that you feel now', ref, two('What happens after the answer to the question', 'Your answer', 'Then', [['“Yes”, I feel it now', 'The urgent entry with your words, or a symptom.' + sub('For a dose, Aidar offers to keep the dose as well.')], ['“No”', 'You can confirm it.'], ['No answer yet', 'It stands at the top of the list, and Today says “Something you said waits for you.”']], 38)) +
        '<div class="rowx wrap">' + U.btn('Report a fact', { kind: 'primary', href: '#/inbox' }) + U.btn('Correct a record', {}) + '</div>'
    };
  };

  /* ---------- Health: the page of one topic (A-51) ---------- */
  S.topic = function () {
    return {
      hdr: { title: 'Topic: cholesterol', sub: me, back: 'summaries' }, tab: 'health',
      body:
        U.note('info', '<b>A tracking topic, not a diagnosis.</b> It is on no emergency card and in no Visit Brief.') +
        U.sec('Records of this topic', '<span>read today 09:00</span>', tbl('Records on the page of the topic, with their present values', [{ h: 'Record', w: 40 }, { h: 'Present value', w: 32 }, { h: 'Since 8 Mar', w: 28 }], [
          ['<a href="#/trend">LDL cholesterol</a>' + sub('10 Feb, Maple Diagnostics'), num('3.60') + ' mmol/L', mut('No change')], ['LDL cholesterol' + sub('12 Aug 2026'), num('3.90') + ' mmol/L', mut('No change')], ['Repeat lipid panel' + sub('order of 12 Feb'), 'Not performed', mut('No change')], ['Follow-up visit' + sub('Lakeside Clinic'), 'Fri 23 Apr, 09:30', U.st('due', 'Changed', P1) + sub('12 Mar, was Thu 22 Apr 10:00')]
        ]) + acts(s('Add a record') + s('Take one out')) + U.asof('The page always shows the present value of each record. Edition 2 chose them on Mon 8 Mar 13:31.')) +
        U.sec('What an assistant wrote', '<span>3 texts</span>',
          '<div class="rowx wrap">' + U.st('info', 'Reading of an assistant') + '<span class="tag">Assistant A, 8 Mar</span></div><p class="small" style="margin: 6px 0 2px">The two results are from the same laboratory and in the same unit. The later one is 0.30 lower.</p>' + sub('Rests on: LDL 12 Aug 2026, LDL 10 Feb') + acts(s('Remove this text', { kind: 'quiet' })) +
          '<div class="rowx wrap" style="margin-top: 12px">' + U.st('info', 'Public medical knowledge') + '<span class="tag">Assistant A, 8 Mar</span></div><p class="small" style="margin: 6px 0 2px">A lipid panel usually reports total, HDL and LDL cholesterol and triglycerides.</p>' + sub('Source: Public health library (invented), library.example/lipids') + acts(s('Remove this text', { kind: 'quiet' })) +
          '<div class="rowx wrap" style="margin-top: 12px">' + U.st('unavailable', 'Withheld') + '</div><p class="small muted" style="margin: 6px 0 2px">One text is not shown. A record that it rests on lost its source on 10 Mar.</p>' +
          U.asof('At most 20 texts of 500 characters. When a record has been corrected since, the text says so: “The value was corrected after this was written.”')) +
        U.sec('A new edition waits', U.st('approval', 'Awaits you', P1), said('Sat 13 Mar, 08:50') + three('Edition 2 and the proposed edition 3', ['Part', 'Edition 2', 'Edition 3'], [30, 30, 40], [['Records', '4', '<b>5</b>' + sub('adds: visit note of 12 Feb')], ['Texts', '3', '<b>2</b>' + sub('takes out the withheld one')], ['As of', '8 Mar 13:31', '13 Mar 08:48']]) + acts(s('Confirm edition 3', { kind: 'primary' }) + s('Read both') + s('Reject')) + tiny('It is refused when somebody saved another edition meanwhile. You then see the new one first.')) +
        U.sec('Start a topic', ref, '<div class="field"><span>Cholesterol values</span></div><h3>There is a similar topic</h3>' + three('Topics with a similar title, in any state', ['Topic', 'State', 'Choose'], [33, 28, 39], [['Cholesterol', U.st('ok', 'Followed', P1), s('Use this one')], ['Cholesterol and diet', U.st('unavailable', 'Stopped', P1) + sub('3 Oct 2026'), s('Start it again')], [mut('None of them'), dash, s('New topic')]]) + U.asof('One subject has one topic. No refresh starts a stopped topic. Only you do.')) +
        U.sec('Merge and stop', ref, two('What stays when a topic is merged or stopped', 'Step', 'Afterwards', [['Merge “Cholesterol and diet” into this one', 'This page lists the statements of both. The other one stays readable and says where it went.'], ['Stop this topic', 'It stays readable. Its history stays. No edition is made any more.'], ['Start it again', 'The same topic goes on with its history.']], 40)) +
        '<div class="rowx wrap">' + U.btn('Merge with another', {}) + U.btn('Stop this topic', { kind: 'quiet' }) + '</div>'
    };
  };

  /* ---------- Health: kept editions of a report (A-58) ---------- */
  S.report = function () {
    return {
      hdr: { title: 'Health report', sub: me, back: 'summaries' }, tab: 'health',
      body:
        U.note('due', '<b>A new important report arrived.</b> Blood tests of 10 Feb were corrected on 12 Feb. No dated report holds this yet. ' + '<span class="rowx wrap" style="margin-top: 6px">' + s('Keep a new edition') + s('Not now', { kind: 'quiet' }) + '</span>') +
        U.sec('Kept editions', '<span>4</span>', tbl('Kept editions by kind', [{ h: 'Edition', w: 40 }, { h: 'As of', w: 26 }, { h: 'Covers', w: 34 }], [
          ['Translation 1' + sub('English to Chinese'), 'Wed 10 Mar', 'One laboratory report, revision 3'], ['<b>Dated report 2</b>' + sub('English'), 'Thu 11 Feb', 'Everything'], ['Combined review 1' + sub('Chinese'), 'Thu 11 Feb', 'Everything'], ['Dated report 1' + sub('English'), 'Mon 8 Feb', 'Everything']
        ]) + U.asof('An edition is never changed. It is no source and no evidence. A new one is written only when you keep it.')) +
        U.sec('Dated report 2', '<span>as of Thu 11 Feb 19:30</span>', '<h3>What changed since report 1</h3>' + U.hbars({ label: 'Records changed between report 1 of 8 February and report 2 of 11 February: 13 added, 1 changed, 0 no longer current.', max: 13, lw: 120, items: [{ l: 'Added', v: 13, t: '13' }, { l: 'Changed', v: 1, t: '1' }, { l: 'No longer current', v: 0, t: '0' }] }) +
          tbl('Changes between the two reports', [{ h: 'Change', w: 30 }, { h: 'Record', w: 42 }, { h: 'Then', w: 28 }], [['Added', 'Blood tests of 10 Feb' + sub('Maple Diagnostics, 9 results'), 'Revision 2'], ['Added', 'Tests of 10 Feb' + sub('Lakeside Clinic Laboratory, 3'), 'Final'], ['Added', 'Visit of Wed 10 Feb', 'Recorded'], ['Changed', 'Implants and devices', 'None known'], ['No longer current', mut('None'), dash]]) +
          '<h3>Covered and missing</h3>' + two('Coverage and gaps of the report', 'Part', 'State on that day', [['Laboratory reports', '3 of 3 read'], ['Files in Intake', U.st('partial', '1 not fully read', P1)], ['Allergies', nr()], ['Visit notes', 'Assessment not recorded']], 40) + U.asof('Aidar computes the changes, the coverage and the gaps. No assistant sends them.')) +
        U.sec('Values as they were on that day', '', three('Values in the edition and today', ['Record', 'In report 2', 'Today'], [36, 32, 32], [['LDL cholesterol, 10 Feb', num('3.10') + sub('revision 2'), '<b class="num">3.60</b>' + sub('corrected 12 Feb')], ['Total cholesterol', num('5.20'), num('5.20')], ['A record of the clinic portal', U.st('unavailable', 'Withheld', P1) + sub('its source was withdrawn'), dash]]) + tiny('A record that was withdrawn, forgotten or lost its source is withheld in old editions too, with the text that rests on it. One that was marked as wrong stays with that mark.')) +
        U.sec('A translation', U.st('info', 'Translation', P1), three('Terms of a translated report', ['Original', 'Translation', 'Value'], [34, 42, 24], [['LDL cholesterol', '<span lang="zh-Hans">低密度脂蛋白胆固醇</span> [LDL cholesterol]', num('3.60')], ['Fasting glucose', '<span lang="zh-Hans">空腹血糖</span> [fasting glucose]', num('5.4')]]) + U.asof('Of revision 3 of one report. The original terms stand in brackets. No value of a record ever comes from a translation. When not all of it fits, it says “Partly translated”.')) +
        U.sec('Two things with a similar name', ref, three('Combined review and medical review', ['Question', 'Combined review', 'Medical review'], [28, 36, 36], [['What it is', 'A kept report over all records', 'Twelve fixed sections on chosen results'], ['Who starts it', 'You, here or in an AI client', 'You, only in Aidar'], ['Assistant', 'May add labelled text', 'Asked only with your approval each time']]) + acts(s('Open Medical review', { href: '#/ami' }))) +
        '<div class="rowx wrap">' + U.btn('Keep a new edition', { kind: 'primary' }) + U.btn('Print', { icon: 'print' }) + '</div>'
    };
  };

  /* ---------- Health: a change of the family record (A-52) ---------- */
  S['family-change'] = function () {
    return {
      hdr: { title: 'Change the family record', sub: 'Chen family · you can edit', back: 'family' }, tab: 'health',
      body:
        U.sec('Add a relative', '', two('Fields of a new relative', 'Field', 'You said', [['Name or alias', '<b>Quinn Chen</b>'], ['Kind', 'Aunt'], ['Born', '1954' + sub('month and day not recorded')], ['Died', nr()]]) + '<h3>Similar names in this space</h3>' + three('People with a similar name', ['Person', 'Known as', 'Choose'], [28, 28, 44], [['Q. Chen', 'Born 1954', s('Same person')], [mut('None of them'), dash, s('Add Quinn Chen')]]) + U.asof('A new relative gets no account, no invitation and no access. Nobody is matched or merged because of a name.')) +
        U.sec('Add a relationship', '', two('Fields of a relationship', 'Field', 'You said', [['From', 'Quinn Chen'], ['Relationship', 'Sibling of'], ['To', 'Robin Chen']]) + '<h3>Biological relationship</h3>' + U.seg(['Yes', 'No', 'Unknown'], 2) + tiny('It stays unknown until you say it.')) +
        U.sec('Two rows of one person', '<span>merge</span>', three('Two rows of one person, which one remains', ['Row', 'Conditions', 'After'], [38, 24, 38], [['<b>Quinn Chen</b>' + sub('version 1'), num('0'), '<b>Remains</b>' + sub('shows the conditions of both')], ['Q. Chen' + sub('version 2'), num('1'), 'Marked “merged into Quinn Chen”']]) + acts(s('Merge', { kind: 'primary' }) + s('Swap them')) + U.asof('Both rows stay, with their conditions under their own numbers. The mark can be taken back.') +
          '<h3>When it is not possible</h3>' + U.note('unavailable', '<b>These are two people with records of their own in Aidar.</b> They cannot be merged. Nothing was changed.')) +
        U.sec('Merged before', '', three('Merges that can be taken back', ['Row', 'Merged into', 'Take back'], [32, 32, 36], [['R. Chen', 'Robin Chen' + sub('8 Feb, by you'), s('Take back', { aria: 'Take back the merge of R. Chen into Robin Chen' })]])) +
        card('<span class="tag">Family history</span>' + U.st('approval', 'Awaits you'), '“My aunt has glaucoma”',
          said('Fri 12 Mar, 21:20') + '<h3>Recorded for Quinn Chen now</h3>' + two('Present conditions of the relative', 'Condition', 'Said by', [['Glaucoma (invented entry)', 'Morgan, 2025' + acts(s('The same one', { aria: 'The same one: link to the entry of Morgan' }))]], 46) +
          '<h3>What you keep out of the family record</h3>' + two('Topics that this person keeps out', 'Topic', 'Since', [['Topic Z (invented)', '10 Feb 2027']], 46) +
          ask('Is it about mental, sexual or reproductive health, HIV or another sexually transmitted infection, substance use, or a topic that you keep out?', ['Yes', 'No']) +
          tiny('“The same one” closes this item and writes nothing in the family record, because the entry is Morgan’s.'),
          s('Confirm', { disabled: true, aria: 'Confirm. Available after you answer the question' }) + s('Correct') + s('Reject')) +
        U.sec('After “Yes”, or when it matches your list', ref, '<div class="svc-h">Add it to the family record all the same?</div><p class="small muted" style="margin-top: 4px">Members of the space can read it, with your name as the person who told it.</p>' + acts(s('Yes, add it') + s('No, do not add it', { kind: 'primary' })) + tiny('Aidar compares the condition with your list by name. A match asks this question whatever you answered before. Without your yes nothing is written, and the item keeps waiting.')) +
        U.sec('Kept out by you', U.st('info', 'Only you see this', P1), three('Topics kept out of the family record', ['Topic', 'State', 'Change'], [40, 28, 32], [['Topic Z (invented)', U.st('ok', 'Kept out', P1) + sub('10 Feb'), s('End', { aria: 'End keeping out Topic Z' })], ['Topic W (invented)', U.st('unavailable', 'Ended', P1) + sub('2 Mar'), dash]]) +
          '<h3>Added from here earlier</h3>' + three('Earlier entries of the topic', ['Entry', 'For', 'Your choice'], [32, 26, 42], [['Topic Z (invented)', 'Robin Chen', acts(s('Withdraw') + s('Leave it'))]]) +
          U.asof('Your list is in your own health record and never in the family space. It holds what is added from here. <b>Another editor who writes what they know themselves is not stopped, and learns nothing of your list.</b>')) +
        U.sec('Change log', '', tbl('Change log of the family record', [{ h: 'Day', w: 20 }, { h: 'Change', w: 52 }, { h: 'By', w: 28 }], [['8 Feb', 'R. Chen merged into Robin Chen', 'Avery'], ['8 Feb', 'Merge asked for', 'Morgan'], ['8 Feb', 'Condition X corrected', 'Avery']]))
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
