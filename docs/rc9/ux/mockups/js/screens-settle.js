/* Aidar UX mockups - what only the person settles: an event whose value in Aidar differs from the one at the provider,
   the closing of a case, and the kinds of entries from an AI client that count without a confirmation
   (contract rows A-65, A-68, A-95 and A-96). Drawn on Sat 13 Mar 2027, 10:10. All values are invented
   (Specification 22.1, U28). Synthetic data only. */
(function (A) {
  var U = A.ui, num = U.num, sub = U.sub, e = U.esc;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var ref = '<span>design reference</span>';
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var s = function (label, o) { o = o || {}; o.small = true; return U.btn(label, o); };
  var acts = function (html) { return '<div class="rowx wrap" style="margin-top: 8px">' + html + '</div>'; };
  var tbl = function (cap, cols, rows) { return '<div style="margin-top: 6px">' + U.tbl({ cls: 'tbl-last', caption: cap, cols: cols, rows: rows }) + '</div>'; };
  var two = function (cap, a, b, rows, w) { return tbl(cap, [{ h: a, w: w || 36 }, { h: b, w: 100 - (w || 36) }], rows); };
  var three = function (cap, h, w, rows) { return tbl(cap, h.map(function (x, i) { return { h: x, w: w[i] }; }), rows); };
  var tiny = function (t) { return '<p class="tiny muted" style="margin-top: 6px">' + t + '</p>'; };
  var sw = function (on, what, off) { return '<button type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + e(what) + '" class="chip' + (on ? ' on' : '') + '"' + (off ? ' disabled' : '') + '>' + (on ? 'On' : 'Off') + '</button>'; };

  /* ---------- One event: Aidar and the calendar differ ---------- */
  S.differs = function () {
    return {
      hdr: { title: 'Tire change at the garage', sub: 'Calendar • Personal · Sat 13 Mar 2027, 10:10', back: 'agenda' }, tab: 'agenda',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('partial', 'Aidar and the calendar differ') + '</div><h2 class="dec-t">Which day holds?</h2>' +
          '<p class="dec-l">You ended the move to Friday at 09:40. Aidar changed nothing by itself.</p>' +
          three('The value in the calendar beside the value in Aidar', ['Field', 'In the calendar', 'In Aidar'], [22, 39, 39], [
            ['Day', '<b>Thu 18 Mar</b>' + sub('read 10:05'), '<b>Fri 19 Mar</b>' + sub('you, 09:05, by approving the move')], ['Time', '09:00 to 10:00', 'The same'], ['Reminder', 'Wed 17 Mar' + sub('the next one'), 'Thu 18 Mar']
          ]) + '<div class="dec-a wrap rowx">' + U.btn('Keep Thu 18 Mar, the calendar', { kind: 'primary' }) + U.btn('Keep Fri 19 Mar, Aidar', {}) + U.btn('Send Fri 19 Mar to the calendar', { kind: 'quiet' }) + '</div></section>' +
        U.sec('What each answer does', '', three('The three answers and their effect', ['Answer', 'In Aidar', 'In the calendar'], [34, 38, 28], [
          ['Keep the calendar', 'Thu 18 Mar. Reminder and open item follow.', 'Nothing'], ['Keep Aidar', 'Fri 19 Mar stays. Both values stand on this page until one of them changes.', 'Nothing'], ['Send', 'Fri 19 Mar stays, “Not yet at the provider”.', 'Changed after you approve the new proposal']
        ]) + acts(s('Enter another day')) + tiny('An answer covers every field that differs here. If one of the values changed since this page was opened, nothing is saved and the new values are shown.')) +
        U.sec('Until you answer', '', '<p class="small"><b>The earlier day holds.</b> Today, the Agenda and the reminder go by Thu 18 Mar, and both days are shown. Each day has a reminder of its own. The appointment counts once under “Failures” until Fri 19 Mar has passed.</p>') +
        U.sec('When you end a change', ref, '<p class="small">“Withdraw” and “Close” end the writing. They put nothing back. The same question can be answered there at once.</p>' +
          two('Withdrawing a change with the answer in the same step', 'You choose', 'Then', [
            ['Withdraw, and keep Thu 18 Mar' + sub('the calendar, offered first'), 'Aidar has Thu 18 Mar again. Nothing differs.'], ['Withdraw, and keep Fri 19 Mar', 'Aidar stays at Fri 19 Mar.'], ['Withdraw only', 'The question stays open on this page.']
          ], 46)) +
        U.sec('The states of a difference', ref, two('States of a value that differs from the provider', 'State', 'When, and what is shown', [
          [U.st('pending', 'On the way', P1), 'An approved change carries exactly this value and has not ended: “Not yet at the provider”.'], [U.st('partial', 'Open', P1), 'Every other case. Both values and the question.'], [U.st('info', 'Answered', P1), '“You kept Fri 19 Mar on 13 Mar.” On this page only, in no count.']
        ]) + two('Cases of a difference', 'Case', 'Shown', [
          ['Nothing was read there yet, or the entry is not there', '“Value before the change, Wed 10 Mar” in the place of the value of the calendar. Never as read.'],
          ['The entry was deleted in the calendar', '“No longer in the calendar, read 10:05.” Keep the calendar cancels the appointment in Aidar only where the last value says so. Otherwise the value before the change comes back.'],
          ['You had Aidar make the entry, and it is not there', 'Keep the calendar withdraws the appointment with its reminder and its item.'],
          ['You changed nothing, and the calendar moved it', 'No question. Aidar follows, and the change stands in What changed.'],
          ['A repeating entry went on to a later date', '“It is not known what became of 12 Mar.” Only Aidar’s value can be kept.'],
          ['Written late, after you ended it', 'The calendar reports Fri 19 Mar after all. This question opens with the values changed over.'],
          ['You may not see one of two entries', 'No difference, no note, no number.']
        ]))
    };
  };

  /* ---------- One case: closing it ---------- */
  A.caseOpen = [['Send the bill to the insurer', 'due Sat 20 Mar'], ['Test the pump after two weeks', 'no date, cannot be overdue']];
  S['case-close'] = function () {
    var radio = function (t) { return '<button type="button" role="radio" aria-checked="false" class="seg-b">' + t + '</button>'; };
    return {
      hdr: { title: 'Dishwasher repair (invented)', sub: 'Case · open since Tue 2 Feb 2027 · version 4', back: 'log' }, tab: 'home',
      body:
        U.sec('The case', U.st('info', 'Open', P1), tbl('Entries of the case with their part', [{ h: 'Entry', w: 46 }, { h: 'Part', w: 28 }, { h: 'Date', w: 26 }], [
          ['Pump makes a noise', 'Timeline', '2 Feb'], ['Spare part not in stock', 'Obstacle', '9 Feb'], ['Repair chosen over a new one', 'Decision', '11 Feb'], ['Pump replaced', 'Fix', '5 Mar'], ['Does the warranty cover the pump?', 'Open question', '5 Mar']
        ]) + tiny('The part gives an entry its place on this page and changes nothing else. You set it on the entry.')) +
        U.sec('Close the case', '', '<h3>Closed on</h3><div class="field"><span>Sat 13 Mar 2027</span>' + U.ico('cal', 14) + '</div>' +
          '<h3>Result</h3><div class="seg" role="radiogroup" aria-label="Result">' + ['Reached', 'Partly', 'Not reached', 'Given up'].map(radio).join('') + '</div>' +
          '<h3>Outcome, in your words</h3><div class="field"><span>' + mut('What came of it') + '</span></div>' +
          '<h3>Still open in this case: ' + A.caseOpen.length + '</h3>' + three('Open items of the case before it is closed', ['Item', 'State', 'Do'], [44, 30, 26], A.caseOpen.map(function (x) { return [x[0], U.st('info', 'Open', P1) + sub(x[1]), s('Open', { href: '#/task-item', aria: 'Open the item: ' + x[0] })]; })) +
          '<p class="small" style="margin-top: 6px"><b>Closing ends none of them.</b> They stay in their lists, with their reminders, until you end each one.</p>' +
          acts(U.btn('Close the case', { kind: 'primary', disabled: true, aria: 'Close the case. Available after you choose a result and write the outcome' }) + U.btn('Keep it open', {}))) +
        U.sec('After it is closed', ref, two('What a closed case offers', 'Step', 'What happens', [
          ['Correct', 'Another day, result or outcome. The earlier one stays in the history.'], ['Reopen', 'The case is open again. Result and outcome leave the page and stay in the history.'], ['A late letter', 'It joins the closed case with its date. The case stays closed, and “Reopen” is offered.']
        ], 30) + two('Cases when closing', 'Case', 'Shown', [
          ['A new open item appeared meanwhile', 'Nothing is saved. The list is shown again with the new item.'], ['The day is before the start, or in the future', 'The day is refused and the start is named.'], ['The last item was done', 'The case stays open. Only you close it.'], ['You asked an assistant to close it', 'It waits in “Changes you asked for”, with the open items and the result.'], ['The same thing happens again later', 'A new case, because this one is closed.']
        ]) + U.asof('The outcome is what you say. It is no verified fact and no evidence.'))
    };
  };

  /* ---------- Sources: what counts at once, per AI client ----------
     One row per kind: key, name, on, since, what it covers. The list and its number come from A.atOnce. */
  A.entrySwitches = [
    ['fact', 'Facts', false, '', 'A note, or a value of something that has none yet: “The spare key is with the neighbour on the left.”'],
    ['date', 'Dates', true, 'since Wed 10 Mar', 'A new deadline with its day: an identity document, warranty, return, birthday or contact'],
    ['open_item', 'Open items', false, '', 'A new open item without a day']
  ];
  A.atOnce = [
    { t: 'Library card ends', d: 'Wed 30 Jun 2027', at: 'Fri 12 Mar, 18:30' },
    { t: 'Return the desk lamp', d: 'Mon 22 Mar 2027', at: 'Thu 11 Mar, 20:04', like: 'Lamp return, Sat 20 Mar, from a mail of Fri 12 Mar' }
  ];
  S['at-once'] = function () {
    return {
      hdr: { title: 'What counts at once', sub: 'Entries from AI clients · only for you, only on this page', back: 'sources' }, tab: 'home',
      body:
        U.note('info', '<b>Off at the start, for every client and every kind.</b> While a switch is off, what you say in that client waits until you confirm it in Aidar.') +
        U.sec('Assistant A', '<span>1 of 3 on</span>', three('Kinds of entries of Assistant A that count without a confirmation', ['Kind', 'What it covers', 'At once'], [26, 50, 24], A.entrySwitches.map(function (r) { return [r[1] + (r[3] ? sub(r[3]) : ''), r[4], sw(r[2], r[1] + ' from Assistant A count at once')]; })) +
          '<p class="small" style="margin-top: 8px"><b>When a switch is on,</b> entries of this kind count without your confirmation. They are marked as said through this assistant and not verified, and every member of the workspace sees them.</p>') +
        U.sec('Always waits for you', '<span>whatever the switches say</span>', two('What always waits for a confirmation', 'What', 'Why', [
          ['Health', 'Also when only a word points to it'], ['Money', 'Any amount'], ['Something is done', 'Done, paid, sent, cancelled'], ['Rules', '“From now on”'], ['Calendar and tasks', 'They need an approval'], ['<b>Every change of something that Aidar holds</b>', 'Another date, a correction, a cancellation, a withdrawal. Also of an entry that counted at once.'], ['Something similar is there already', 'You compare the two'], ['Something that repeats', 'The repetition needs your word in Aidar or a document'], ['Everything else', 'A case, a contact, a contract, a vehicle, points and the rest']
        ], 42) + tiny('The words by which Aidar knows health, money, done, rules and the calendar are English and Chinese. In another language only the kind of the entry holds it back, and what the assistant says about health.')) +
        U.sec('Counted at once', '<span>' + A.atOnce.length + ' entries</span>', '<div class="stack">' + A.atOnce.map(function (x) {
          return '<div class="figc" style="background: var(--panel)"><div class="b small">' + x.t + '</div><div class="small">' + x.d + '</div><div class="small muted">Said through Assistant A, ' + x.at + '. Not verified.</div>' +
            (x.like ? '<div style="margin-top: 6px">' + U.st('approval', 'Similar to', P1) + ' <span class="small">' + x.like + '</span></div>' : '') +
            acts(s('Confirm', { aria: 'Confirm: ' + x.t }) + s('Correct', { aria: 'Correct: ' + x.t }) + s('Withdraw', { aria: 'Withdraw: ' + x.t })) + '</div>';
        }).join('') + '</div>' + U.asof('“Confirm” changes no value. It makes the entry yours, and the mark of the assistant goes. The list stays when you turn the switch off.')) +
        U.sec('Assistant B', '<span>not available</span>', three('Kinds of entries of Assistant B', ['Kind', 'State', 'At once'], [30, 46, 24], A.entrySwitches.map(function (r) { return [r[1], mut('Not available'), sw(false, r[1] + ' from Assistant B. Not available without the right to search', true)]; })) +
          tiny('This client may not search your records. Aidar then cannot say whether an entry is new, so all of them wait.')) +
        U.sec('When you turn one on or off', ref, two('Effect of a switch', 'You', 'Then', [
          ['Turn it on', 'It holds for what you say from now on. What waits goes on waiting.'], ['Turn it off', 'From the next entry. What has counted stays as it is.'], ['Allow the client again', 'All three are off again.'], ['Another member', 'Has switches of their own. Yours say nothing for them.'], ['A restored copy', 'A switch that you turned off stays off.']
        ]) + U.asof('Only you change a switch, signed in to Aidar. No assistant can change one or sees that it exists.'))
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
