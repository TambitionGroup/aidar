/* Aidar UX mockups - what a person asked for in an AI client and still has to confirm in Aidar: the waiting entries,
   the waiting health statements and the page that records something urgent. Drawn on Sat 13 Mar 2027, 09:00.
   All values are invented (Specification 22.1, U25). Synthetic data only. */
(function (A) {
  var U = A.ui, num = U.num, sub = U.sub, card = U.card;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var ref = '<span>design reference</span>';
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var nr = function () { return U.st('unknown', 'Not recorded', P1); };
  var need = function () { return U.st('approval', 'Needed', P1); };
  var acts = function (html) { return '<div class="rowx wrap" style="margin-top: 8px">' + html + '</div>'; };
  var tbl = function (cap, cols, rows) { return U.tbl({ cls: 'tbl-last', caption: cap, cols: cols, rows: rows }); };
  var two = function (cap, a, b, rows) { return tbl(cap, [{ h: a, w: 36 }, { h: b, w: 64 }], rows); };
  var said = function (when) { return '<p class="small muted" style="margin: 4px 0 6px">Reported through Assistant A, ' + when + '. Not confirmed by you.</p>'; };

  /* One row per waiting proposal of this account: health = marked for someone's health, severe = the answer for a symptom,
     felt = whether a condition or a dose is felt at this moment, missing = the fields that the approval needs, to = the page
     that shows the change beside the present value. The lists and their numbers come from here. */
  A.said = [
    { k: 'Symptom', health: 1, severe: 'yes', at: 'Sat 13 Mar, 08:41', t: '“Tight chest on the stairs, worse since this morning”', missing: [] },
    { k: 'Symptom', health: 1, severe: 'not_said', at: 'Fri 12 Mar, 21:10', t: '“Headache since Thursday”', missing: ['whether it is severe'] },
    { k: 'Condition', health: 1, felt: 'not_said', at: 'Fri 12 Mar, 21:25', t: '“Migraine again”', missing: ['whether you feel it now'] },
    { k: 'Medicine stopped', health: 1, at: 'Fri 12 Mar, 21:12', t: 'Tablet B, stopped Thu 11 Mar', missing: ['which record'] },
    { k: 'Allergy', health: 1, at: 'Fri 12 Mar, 21:15', t: 'Substance A (invented), rash', missing: [] },
    { k: 'Emergency contact', health: 1, at: 'Fri 12 Mar, 21:16', t: 'Morgan Chen', missing: ['telephone'] },
    { k: 'Family history', health: 1, at: 'Fri 12 Mar, 21:20', t: '“My aunt has glaucoma”', missing: ['the relative', 'the family space', 'an answer about the topic'] },
    { k: 'Deadline', at: 'Sat 13 Mar, 08:12', t: 'Renew the parking permit', missing: [] },
    { k: 'Expense', at: 'Sat 13 Mar, 08:15', t: 'Wiper blades, 38.50', missing: ['currency'] },
    { k: 'Rule', at: 'Fri 12 Mar, 19:30', t: '“From now on, put the amount first when you tell me about a bill.”', missing: [] },
    { k: 'Odometer reading', at: 'Fri 12 Mar, 18:02', t: '48,210 km', missing: ['vehicle'] },
    { k: 'Case', at: 'Fri 12 Mar, 17:45', t: 'Water stain on the hallway ceiling', missing: [] },
    { k: 'Points balance', at: 'Sat 13 Mar, 08:20', t: 'Aurora Air points, 24,150', missing: ['date of the balance'] },
    { k: 'Change of a record', to: 'said-change', at: 'Sat 13 Mar, 08:25', t: 'The scope summary is done', missing: [] },
    { k: 'Calendar change', to: 'said-change', at: 'Sat 13 Mar, 08:30', t: 'Move the tire change to Friday', missing: [] },
    { k: 'Task to complete', to: 'said-change', at: 'Sat 13 Mar, 08:34', t: 'Water filter: change the cartridge', missing: [] },
    { k: 'Change of a rule', to: 'said-change', at: 'Sat 13 Mar, 08:40', t: 'Leave out bills that are paid', missing: [] },
    { k: 'Limit of a monitor', to: 'said-change', at: 'Sat 13 Mar, 08:44', t: 'Product B, lower limit 68.00', missing: [] }
  ];
  /* These stand before everything else, and Today has its neutral line while one waits: a symptom that is severe or whose
     severity was not said, and a condition or a dose that is felt now or where nobody said so (Data Design 05, rule 8). */
  A.saidFirst = function (x) { return x.severe === 'yes' || x.severe === 'not_said' || x.felt === 'yes' || x.felt === 'not_said'; };
  A.saidOrder = function (list) { var r = function (x) { return x.severe === 'yes' ? 0 : A.saidFirst(x) ? 1 : 2; }; return list.slice().sort(function (a, b) { return r(a) - r(b); }); };
  var needs = function (x) { return x.missing.length ? U.st('approval', 'Needs: ' + x.missing.join(', '), P1) : mut('Nothing missing'); };

  /* ---------- Proposals: what you said in an AI client ---------- */
  S.said = function () {
    var all = A.saidOrder(A.said), open = all.filter(function (x) { return !x.health; }), health = all.filter(function (x) { return x.health; });
    var first = health.some(A.saidFirst);
    return {
      hdr: { title: 'Said in an AI client', sub: 'Waiting for you · Sat 13 Mar 2027, 09:00', back: 'proposals' }, tab: 'agenda',
      body:
        (first ? U.note('overdue', '<b>If this is severe, sudden or getting worse, get medical help now or call your local emergency number.</b> Aidar alerts nobody.') + '<a class="cov" href="#/said-health" style="min-height: 44px; align-items: center; color: var(--st-approval-fg); background: var(--st-approval-bg); border-color: var(--st-approval-bd)">' + U.ico(A.tokens.status.approval.icon, 16) + '<span class="grow"><b>Something you said waits for you.</b> Open it now.</span>' + U.ico('chev', 14) + '</a>' : '') +
        U.sec('Waiting for you', '<span>' + all.length + ' in all</span>', tbl('What you said in an AI client and have not confirmed', [{ h: 'You said', w: 58 }, { h: 'Before you confirm', w: 42 }], open.map(function (x) {
          return [(x.to ? '<a href="#/' + x.to + '">' + x.t + '</a>' : x.t) + sub(x.k + ' · ' + x.at), needs(x)];
        }).concat([['<a href="#/said-health">Private items</a>' + sub('opened on the page of the person'), '<b class="num">' + health.length + '</b>']])) +
          U.asof('It counts only after you confirm it here. Until then it is in no list, total, reminder, search or brief. Only a new fact, date or open item can count at once, and only when you switched that on for the client. Today counts it under “Approvals”. Only you see it, because only you know what you said.')) +
        card('<span class="tag">Deadline</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Renew the parking permit',
          said('Sat 13 Mar, 08:12') + '<h3>There is a similar record</h3>' +
          tbl('What you said beside the record in Aidar', [{ h: 'Field', w: 28 }, { h: 'You said', w: 36 }, { h: 'In Aidar', w: 36 }], [
            ['What', 'Parking permit', 'Parking permit renewal' + sub('entered by you, 2 Mar')], ['Due', 'Wed 31 Mar', 'Wed 31 Mar'], ['Reminder', nr(), 'Wed 24 Mar'], ['Amount', nr(), num('60.00') + ' CAD']
          ]) + '<p class="small muted" style="margin-top: 6px">Link adds what you said to the record in Aidar and makes no second one.</p>',
          U.btn('Link to this record', { kind: 'primary', small: true }) + U.btn('Save as new', { small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        card('<span class="tag">Expense</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 2</span>', 'Wiper blades',
          said('Sat 13 Mar, 08:15') + two('Fields of the expense', 'Field', 'You said', [
            ['Date', 'Fri 12 Mar 2027'], ['Amount paid', num('38.50')], ['Currency', need()], ['Tax', nr()], ['Paid by', 'You'], ['Service', 'Vehicle and transport']
          ]) + '<div class="seg" role="radiogroup" aria-label="Currency" style="margin-top: 8px"><button type="button" role="radio" aria-checked="false" class="seg-b">CAD</button><button type="button" role="radio" aria-checked="false" class="seg-b">USD</button><button type="button" role="radio" aria-checked="false" class="seg-b">Other</button></div>' +
          '<p class="small muted" style="margin-top: 6px">Revision 1 said 35.50. You changed it in the chat at 08:16. After you confirm, it stands under “Seen, but not counted” until a receipt is linked.</p>',
          U.btn('Confirm', { small: true, disabled: true, aria: 'Confirm. Available after you choose the currency' }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        card('<span class="tag">Rule</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', '“From now on, put the amount first when you tell me about a bill.”',
          said('Fri 12 Mar, 19:30') + two('Fields of the rule', 'Field', 'You said', [['Applies to', 'Everything'], ['About someone’s health', 'No'], ['After you confirm', 'Proposed. No effect yet.']]) +
          '<div class="rowx" style="margin-top: 8px"><button type="button" role="switch" aria-checked="false" aria-label="Make this rule active as well" class="chip">Off</button><span class="small grow">Make this rule active as well. Your assistants then follow it.</span></div>',
          U.btn('Confirm', { kind: 'primary', small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        U.sec('A calendar change you asked for', ref, '<div class="rowx wrap">' + U.st('approval', 'Awaits you') + '<span class="tag">Calendar change</span></div>' + said('Fri 12 Mar, 18:20') +
          tbl('Calendar change that was asked for in a chat', [{ h: 'Field', w: 30 }, { h: 'Now', w: 26 }, { h: 'Proposed', w: 44 }], [
            ['What', dash, 'Tire change at the garage'], ['When', dash, 'Thu 18 Mar, 09:00 to 10:00' + sub('Toronto time, assumed. You named no zone.')], ['Written to', dash, need()], ['Notice to others', dash, 'None from Aidar']
          ]) + acts(U.btn('Choose the calendar', { kind: 'primary', small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
          '<p class="tiny muted" style="margin-top: 4px">It stands in Proposals beside every other change of a calendar. What you said in the chat was a request and no approval.</p><div class="rowx wrap" style="margin-top: 4px">' + U.more('Changes you asked for, now and after', '#/said-change') + '</div>') +
        U.sec('Why it waits although a switch is on', ref, tbl('Reasons why an entry waits although its kind counts at once', [{ h: 'Aidar says', w: 44 }, { h: 'Meaning', w: 56 }], [
          ['Changes something you have', 'A new value, a cancellation or a withdrawal always waits.'], ['Something similar is there', 'You compare the two.'], ['Another value is there', 'The same thing with another date or text.'], ['About health', 'Also when only a word points to it.'], ['Has an amount', 'Money always waits.'], ['Done, a rule or a calendar request', 'Each needs your word here.'], ['Repeats', 'You confirm the repetition.'], ['A field is missing', 'The field is named.'], ['Not one of the three kinds', 'Only facts, dates and open items have a switch.']
        ]) + '<div class="rowx wrap" style="margin-top: 4px">' + U.more('What counts at once', '#/at-once') + '</div>') +
        U.sec('What can happen to it', ref, two('Cases of an entry that waits', 'Case', 'Shown', [
          ['You confirm', U.st('ok', 'Became a deadline', P1) + sub('With the link to the record. Stated by you, first reported through Assistant A.')],
          ['You link it', U.st('ok', 'Added to a record', P1) + sub('No second record.')],
          ['You reject it', U.st('unavailable', 'Rejected', P1) + sub('Stays in Closed with your reason. It became nothing.')],
          ['You changed your mind in the chat', 'Revision 2 takes the place of revision 1. Confirming revision 1 is refused, and the new one is shown.'],
          ['A similar record appears meanwhile', 'Nothing is saved. The record is shown beside it, and you decide.'],
          ['A field is missing', '“Confirm” waits and names the field. Aidar never fills it in.'],
          ['You wait', 'It stays. It has no end date.'],
          ['You are not the owner of the workspace', 'You can confirm a rule. The switch is not there, and the owner makes it active.']
        ]) + U.asof('No assistant can confirm, correct or reject. It can only bring you to this page.'))
    };
  };

  /* ---------- Health: what you said and have not confirmed ---------- */
  S['said-health'] = function () {
    var mine = A.saidOrder(A.said.filter(function (x) { return x.health; })), rest = mine.filter(function (x) { return !A.saidFirst(x); }), felt = mine.filter(function (x) { return x.felt; })[0];
    return {
      hdr: { title: 'Said, not confirmed', sub: 'Avery Chen · private to this person', back: 'health' }, tab: 'health',
      body:
        U.note('overdue', '<b>If this is severe, sudden or getting worse, call 911 or go to the nearest emergency department now.</b> Aidar alerts nobody.') +
        card('<span class="tag">Symptom</span>' + U.st('overdue', 'You said: severe or getting worse'), mine[0].t,
          said(mine[0].at) + '<p class="small" style="margin-top: 6px">Nothing is recorded yet. Get help first. Then record it as urgent, so that it stands first on Today.</p>',
          U.btn('Record it as urgent', { kind: 'primary', href: '#/urgent-entry' }) + U.btn('Correct', {}) + U.btn('Reject', {})) +
        card('<span class="tag">Symptom</span>' + U.st('approval', 'Needs your answer'), mine[1].t,
          said(mine[1].at) + '<p class="b" style="margin-top: 8px">Is it severe or getting worse now?</p><div class="seg" role="radiogroup" aria-label="Is it severe or getting worse now?" style="margin-top: 6px"><button type="button" role="radio" aria-checked="false" class="seg-b">Yes</button><button type="button" role="radio" aria-checked="false" class="seg-b">No</button></div><p class="small muted" style="margin-top: 6px">“Yes” opens the urgent entry with these words. “No” lets you confirm it as a symptom.</p>',
          U.btn('Confirm', { small: true, disabled: true, aria: 'Confirm. Available after you answer the question' }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        card('<span class="tag">Condition</span>' + U.st('approval', 'Needs your answer'), felt.t,
          said(felt.at) + '<p class="b" style="margin-top: 8px">Do you feel it at this moment?</p><div class="seg" role="radiogroup" aria-label="Do you feel it at this moment?" style="margin-top: 6px"><button type="button" role="radio" aria-checked="false" class="seg-b">Yes</button><button type="button" role="radio" aria-checked="false" class="seg-b">No</button></div><p class="small muted" style="margin-top: 6px">“Yes” opens the urgent entry with these words, or changes them to a symptom with the question whether it is severe. “No” lets you confirm the condition.</p>',
          U.btn('Confirm', { small: true, disabled: true, aria: 'Confirm. Available after you say that you do not feel it now' }) + U.btn('Change to a symptom', { small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        U.sec('Also waiting', '<span>' + rest.length + ' statements</span>', tbl('Other health statements that wait', [{ h: 'You said', w: 56 }, { h: 'Before you confirm', w: 44 }], rest.map(function (x) { return [x.t + sub(x.k + ' · ' + x.at), needs(x)]; })) +
          U.asof('Each one is confirmed alone. The confirmed statements of one day share one source, “What you said on Fri 12 Mar”.')) +
        card('<span class="tag">Medicine stopped</span>' + U.st('approval', 'Awaits you'), 'Tablet B',
          said('Fri 12 Mar, 21:12') + '<h3>Which record is it?</h3>' + tbl('Records of this name', [{ h: 'Record', w: 34 }, { h: 'In Aidar now', w: 34 }, { h: 'Choose', w: 32 }], [
            ['Tablet B, 10 mg', 'In use, 2 a day' + sub('you, 1 Mar'), U.btn('This one', { small: true })], ['Tablet B, 5 mg', 'Prescribed 4 Jan' + sub('use not recorded'), U.btn('This one', { small: true })]
          ]) + '<h3>Now and after</h3>' + tbl('The medicine now and after the stop', [{ h: 'Field', w: 32 }, { h: 'In Aidar now', w: 32 }, { h: 'You said', w: 36 }], [['State', 'Chosen above', '<b>Stopped Thu 11 Mar</b>'], ['Decided by', dash, 'You'], ['Reason', dash, nr()]]) +
          '<p class="tiny muted" style="margin-top: 6px">Aidar records the stop. It does not advise one. Ask your pharmacist or doctor before you stop a medicine.</p>',
          U.btn('Confirm', { small: true, disabled: true, aria: 'Confirm. Available after you choose the record' }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        card('<span class="tag">Allergy</span>' + U.st('approval', 'Awaits you'), 'Substance A (invented)',
          said('Fri 12 Mar, 21:15') + two('Fields of the allergy', 'Field', 'You said', [['Reaction', 'Rash'], ['Since when', nr()]]) +
          '<h3>Allergies in Aidar now</h3>' + two('Allergies of this person in Aidar now', 'Substance', 'Reaction', [[nr() + sub('This statement is the first one.'), dash], [mut('Other case: Substance C (invented)'), mut('Hives, told by you on 10 Feb')]]) +
          '<p class="tiny muted" style="margin-top: 6px">Aidar compares by name and does not know another name for the same thing. Look at the list before you confirm.</p>',
          U.btn('Confirm', { kind: 'primary', small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        card('<span class="tag">Family history</span>' + U.st('approval', 'Awaits you'), '“My aunt has glaucoma”',
          said('Fri 12 Mar, 21:20') + two('Fields of the family history', 'Field', 'Now', [['Family space', need()], ['Relative', need()], ['Certainty', 'Told in the family'], ['Age or date', nr()]]) +
          '<p class="b" style="margin-top: 8px">Is it about mental, sexual or reproductive health, HIV or another sexually transmitted infection, substance use, or a topic that you keep out of the family record?</p><div class="seg" role="radiogroup" aria-label="Is it one of these topics?" style="margin-top: 6px"><button type="button" role="radio" aria-checked="false" class="seg-b">Yes</button><button type="button" role="radio" aria-checked="false" class="seg-b">No</button></div><p class="small muted" style="margin-top: 6px">“Yes” asks once more whether it shall be added all the same. Members of the family space can read it, with your name as the person who told it. After you choose the relative, the conditions of that relative in the family record stand here. <a href="#/family-change">See it with the relative chosen</a></p>',
          U.btn('Confirm', { small: true, disabled: true, aria: 'Confirm. Available after you choose the space and the relative and answer the question' }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        U.sec('What stands beside each part', ref, tbl('State of a part while a statement waits', [{ h: 'Part', w: 34 }, { h: 'State', w: 30 }, { h: 'Beside it', w: 36 }], [
          ['Allergies', nr(), U.st('approval', '1 statement waits', P1)], ['Allergies, other case', 'None known' + sub('stated by the person'), U.st('approval', '1 statement waits', P1)], ['Medicines', '4 current', U.st('approval', '1 statement waits', P1)], ['Emergency contact', nr(), U.st('approval', '1 statement waits', P1)], ['Problems and history', nr(), U.st('approval', '1 statement waits', P1)], ['Vaccines', nr(), dash]
        ]) + U.asof('On the profile, the emergency card, Medicines and the Visit Brief. The state itself does not change. Only you see the number, because you said it. A printed card and a printed brief carry it too.')) +
        U.sec('What you can say in an AI client', ref, tbl('Kinds of health statement and what each needs', [{ h: 'Kind', w: 34 }, { h: 'Fields', w: 66 }], [
          ['Symptom', 'Your own words; since when; severe or getting worse' + sub('The last one is always needed. That a symptom got worse is a new symptom.')], ['Home measurement', 'What, value, unit, time, device or method'], ['Medicine in use', 'Medicine, amount, times a day, since when'], ['Medicine stopped', 'Which record, stopped on, decided by, reason'],
          ['Allergy', 'Substance, reaction, since when'], ['Vaccine', 'Vaccine as named, date, dose number, place' + sub('Shown as told by you, never as a certificate.')], ['Emergency contact', 'Name, relation, telephone' + sub('Gives that person no access and sends them nothing.')],
          ['Family history', 'Relative, condition, age or date, certainty' + sub('Goes to a family space. Needs the editor role there.')], ['Correction', 'Which record, now, new' + sub('Of a symptom also: severe or getting worse.')], ['Condition', 'Your own words, since when, body site, over or not; whether you feel it now' + sub('Never a diagnosis.')], ['Dose taken', 'Medicine, amount, time; whether you feel something now' + sub('Changes no list of medicines.')],
          ['Procedure or stay', 'What, date or from and to, place'], ['Implant or device', 'Name, kind, implanted on, removed on, place'], ['Blood type, height', 'Value, unit, as of' + sub('“Reported, not confirmed by a laboratory”.')], ['Doctor, clinic, pharmacy', 'Name, role, speciality, telephone, main doctor or not'], ['Cover', 'Insurer, plan, from, to, currency, order' + sub('No policy or card number.')], ['Diet, exercise, sleep', 'Your own words, date, amount and unit'],
          ['A request about your records', 'Follow a test; start, change, merge or stop a topic; a question sheet; the answer to an Intake question; a tax choice; a report to keep'], ['Interaction check', mut('Only here in Aidar')]
        ]) + '<div class="rowx wrap" style="margin-top: 4px">' + U.more('What you reported and confirmed', '#/own-health') + '</div>')
    };
  };

  /* ---------- Record something urgent: the fixed address /open/urgent ---------- */
  /* It is drawn as an AI client opens it: nobody is chosen and nothing that waits is shown (Specification 20.16).
     The second part shows the page after the choice, and on the way from a waiting symptom. */
  S['urgent-entry'] = function (ctx) {
    var sc = A.scen(ctx), me = sc.person, first = !!sc.first, off = !!sc.offline, w = A.said[0];
    var person = function (name, note) { return '<button type="button" role="radio" aria-checked="false" class="chip">' + U.esc(name) + ' <span class="tiny">· ' + note + '</span></button>'; };
    var why = off ? 'Record as urgent. Not available without a connection' : 'Record as urgent. Available after you choose the person and write what happens';
    return {
      hdr: { title: 'Record something urgent', sub: off ? 'You are offline' : 'Signed in as ' + me, back: 'health' }, tab: 'health',
      body:
        U.note('overdue', '<b>Get medical help first. Call 911 or go to the nearest emergency department.</b> Aidar alerts nobody. Record it afterwards, or let someone help you.') +
        (off ? U.note('stale', '<b>You are offline. Nothing can be recorded now.</b> Try again when you are connected.') : '') +
        U.sec('1. Whom is it about?', '', '<div class="chips" role="radiogroup" aria-label="Whom is it about">' + person(me, 'you') + (first ? '' : person('Riley Chen', 'you look after these records')) + '</div><p class="small muted" style="margin-top: 6px">Nobody is chosen yet. After your choice, Aidar shows what you said already about that person.</p>') +
        U.sec('2. What happens', '', '<div class="field" style="min-height: 88px; align-items: flex-start; padding-top: 10px"><span>' + mut('In your own words') + '</span></div>' +
          '<dl class="kv" style="margin-top: 10px"><dt>Since when</dt><dd>' + nr() + '</dd><dt>Severe or getting worse</dt><dd>Yes</dd><dt>Told by</dt><dd>You</dd></dl>' +
          acts(U.btn('Record as urgent', { kind: 'primary', disabled: true, aria: why }) + U.btn('It is not severe', { disabled: off, aria: off ? 'It is not severe. Not available without a connection' : 'It is not severe' })) +
          U.asof('Afterwards one urgent notice stands first on Today, without these words. The item that waited is closed with it, so nothing stands there twice.')) +
        (first || off ? '' : U.sec('After you choose Avery', ref, '<h3>You said this already</h3><p class="b">' + w.t + '</p>' + said(w.at) + acts(U.btn('Use these words', { kind: 'primary', small: true }) + U.btn('It is something else', { small: true })) +
          '<h3>Urgent notices of this person since then</h3>' + two('Urgent notices of this person since the words were said', 'Recorded', 'State', [['None since 08:41', dash]]) +
          '<h3>What happens</h3><div class="field" style="min-height: 88px; align-items: flex-start; padding-top: 10px"><span>' + w.t.replace(/[“”]/g, '') + '</span></div>' + acts(U.btn('Record as urgent', { kind: 'primary' }) + U.btn('It is not severe', {})) +
          U.asof('The same page opens in this state when you come from a symptom, a condition or a dose that waits.'))) +
        U.sec('Cases of this page', ref, two('What this page shows in each case', 'Case', 'Shown', [
          ['Opened from an AI client', 'The first card, then the question whom it is about. Nobody is chosen before you do it, and nothing that waits is shown until then.'],
          ['Opened from something that waits', 'That person is chosen and the words are filled in. This also holds for a condition or a dose that you feel now. For a dose, Aidar offers to keep the dose as well.'],
          ['Not signed in', '“If this is severe, sudden or getting worse, get medical help now. Aidar alerts nobody.” stands above the sign-in buttons. The page says nothing else.'],
          ['No connection', 'The first card stays. “You are offline. Nothing can be recorded now.” Both buttons are off.'],
          ['An urgent notice of this person is open or was recorded since', 'It is shown beside the words with its time. “It is the same” opens it, and no second one is made.'],
          ['You save without a choice', 'It is always recorded. Help does not wait for a question. Aidar then names what may be the same, and you can link it.'],
          ['What waited has changed', 'Your words are recorded as an entry of their own.'],
          ['It is not severe', 'The words move to the symptom on the Health page. No urgent notice.'],
          ['Not saved', '“This was not recorded. Your words are still here. Try again.”']
        ]))
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
