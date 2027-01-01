/* Aidar UX mockups - the cross-drive graph, the health timeline, the health expenses, and the same records in an
   external AI client. Every number here is counted or calculated from the rows below. Synthetic data only. */
(function (A) {
  var U = A.ui, num = U.num, sub = U.sub, e = U.esc;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var ref = '<span>design reference</span>';
  var money = function (cents) { var s = (Math.abs(cents) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (cents < 0 ? '−' : '') + s; };
  var count = function (list, f) { return list.filter(f).length; };

  /* ---------- Cross-drive graph (GRAPH-05 to GRAPH-08), FX-RENEWAL, Mon 12 Apr 2027 08:35 ----------
     One row per link: [record, source, the link read from the centre, the same link read from the other end, state, why] */
  A.graphLinks = [
    ['Renewal notice', 'Gmail', 'supported by', 'supports', 'supported', 'The notice names this policy'],
    ['Quote 2027, revision 2', 'Google Drive', 'supported by', 'supports', 'supported', 'Same policy reference, verified'],
    ['Policy 2026', 'OneDrive', 'renews', 'renewed by', 'supported', 'Same policy, adjacent term'],
    ['Tenant policy', 'OneDrive', 'related?', 'related?', 'suggested', 'Same insurer, similar title only']
  ];
  /* confirmed, suggested, disputed or rejected as the service computes it for this caller. contradicted stands beside confirmed only. */
  A.linkState = function (l) {
    return { supported: ['ok', 'Confirmed'], suggested: ['proposed', 'Suggested'], disputed: ['partial', 'Disputed'], rejected: ['unavailable', 'Rejected'] }[l[4]].concat(l[4] === 'supported' && l[6] ? ['with evidence against it'] : []);
  };
  S.graph = function () {
    var L = A.graphLinks, firm = count(L, function (l) { return l[4] === 'supported'; }), both = count(L, function (l) { return l[4] === 'disputed'; }), maybe = L.length - firm - both;
    var src = L.map(function (l) { return l[1]; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    var state = function (l) { var s = A.linkState(l); return U.st(s[0], s[1], P1) + (s[2] ? sub(s[2]) : ''); };
    return {
      hdr: { title: 'Graph', sub: 'Personal · as of Mon 12 Apr 08:35', back: 'knowledge' }, tab: 'knowledge',
      body:
        U.seg(['Wiki', 'Graph', 'Knowledge Health'], 1) +
        '<a class="search" href="#/search" style="background: var(--panel); border-color: var(--line2); color: var(--ink2); flex: none">' + U.ico('search', 18) + '<span>Find a record to put in the centre</span></a>' +
        U.chips(['Source: all', 'Type: all', 'Date: any', 'Person: me', 'State: all'], -1) +
        U.sec('Renewal 2027', '<span>' + firm + ' confirmed · ' + maybe + ' suggested' + (both ? ' · ' + both + ' disputed' : '') + '</span>',
          '<nav class="rowx wrap small" aria-label="The way you came"><a class="more" href="#/knowledge"><span>Harbourline Insurance</span>' + U.ico('chev', 14) + '</a><b aria-current="page">Renewal 2027</b></nav>' +
          U.evmap({ label: 'Graph with the renewal in the centre. Confirmed links: supported by the renewal notice in Gmail, supported by the quote in Google Drive, renews the policy of 2026 in OneDrive. One suggested link to a tenant policy in OneDrive.', h: 232, nodes: [
            { x: 171, y: 116, t: 'Renewal 2027', s: 'Case · policy ending 417', focus: true, w: 132 }, { x: 60, y: 28, t: 'Renewal notice', s: 'Gmail · 11 Feb', w: 112 }, { x: 282, y: 28, t: 'Quote 2027', s: 'Google Drive · rev 2', w: 112 }, { x: 282, y: 204, t: 'Policy 2026', s: 'OneDrive · rev 1', w: 112 }, { x: 60, y: 204, t: 'Tenant policy', s: 'OneDrive', w: 112 }
          ], edges: [[0, 1, 'supported by'], [0, 2, 'supported by'], [0, 3, 'renews'], [0, 4, 'related?', 1]] }) +
          U.legend([['background: var(--line2)', 'Confirmed link'], ['border: 1.500px dashed var(--line2)', 'Suggestion, not confirmed']]) +
          U.asof('Tap a record to put it in the centre. Each tap goes one step further, and the line above leads back.')) +
        U.sec('The same links as a list', '<span>' + L.length + ' links</span>', U.tbl({ cls: 'tbl-last', caption: 'All links of the renewal with their reason and state', cols: [{ h: 'Record', w: 34 }, { h: 'Link and reason', w: 38 }, { h: 'State', w: 28 }], rows: L.map(function (l) {
          return [l[0] + sub(l[1]), '<b class="b">' + l[2] + '</b>' + sub(l[5]), state(l)];
        }) })) +
        U.sec('Links by source', '', U.tbl({ cls: 'tbl-last', caption: 'Links by source and state', cols: [{ h: 'Source', w: 34 }, { h: 'Confirmed', w: 23, a: 'r' }, { h: 'Suggested', w: 23, a: 'r' }, { h: 'Disputed', w: 20, a: 'r' }], rows: src.map(function (s) {
          return [s, num(count(L, function (l) { return l[1] === s && l[4] === 'supported'; })), num(count(L, function (l) { return l[1] === s && l[4] === 'suggested'; })), num(count(L, function (l) { return l[1] === s && l[4] === 'disputed'; }))];
        }), foot: ['All', num(firm), num(maybe), num(both)] })) +
        U.sec('Suggested link', U.st('proposed', 'Your decision', P1), '<p class="small">Is the tenant policy part of this renewal? It has the same insurer and a similar title. The policy number is another one.</p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Not related', { small: true }) + U.btn('Confirm the link', { small: true }) + '</div>' + U.asof('“Not related” holds after a refresh, a new file name and a rebuild. Clearly new evidence asks again and shows your earlier answer.')) +
        U.sec('Opened link: Policy 2026', state(L[2]), U.tbl({ cls: 'tbl-last', caption: 'One link read from both ends', cols: [{ h: 'Read from', w: 34 }, { h: 'Link', w: 28 }, { h: 'To', w: 38 }], rows: [
          ['Renewal 2027', L[2][2], 'Policy 2026'], ['Policy 2026', L[2][3], 'Renewal 2027' + sub('the same link, counted once')]
        ] }) + '<dl class="kv" style="margin-top: 8px"><dt>Why</dt><dd>' + L[2][5] + '</dd><dt>Since</dt><dd>Mon 12 Apr 08:05</dd><dt>Evidence</dt><dd>Home insurance policy 2026.pdf, OneDrive • Personal</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open the case', { small: true, href: '#/item' }) + U.btn('Change the type', { small: true }) + U.btn('Unlink', { small: true }) + '</div>' + U.asof('Changing a link never changes a file.')) +
        U.sec('How two records are connected', '<span>2 steps</span>', U.tbl({ cls: 'tbl-last', caption: 'Path from the quote to the policy of 2026', cols: [{ h: 'Step', w: 14 }, { h: 'From', w: 30 }, { h: 'Link', w: 24 }, { h: 'To', w: 32 }], rows: [
          [num('1'), 'Quote 2027', L[1][3], 'Renewal 2027'], [num('2'), 'Renewal 2027', L[2][2], 'Policy 2026']
        ] }) + U.asof('Confirmed links only, the shortest way, at most four links. A suggested or disputed link is never a step.')) +
        U.sec('What this screen can say', ref, U.tbl({ cls: 'tbl-last', caption: 'States of the graph', cols: [{ h: 'Case', w: 36 }, { h: 'Shown', w: 64 }], rows: [
          ['No link', 'No link yet. Links appear when two records share evidence.'], ['A filter leaves nothing', 'No link fits these filters.' + sub('With one button to clear them.')], ['Many links', 'The map shows 8, the list shows all and the number.'],
          ['A suggestion with evidence against it', state(['', '', '', '', 'disputed']) + sub('Not confirmed. Drawn dashed, after the suggestions, with a number of its own.')], ['A confirmed link with evidence against it', state(['', '', '', '', 'supported', '', 1]) + sub('Stays confirmed until you decide. Both sides are shown when you open it.')], ['A link you rejected', state(['', '', '', '', 'rejected']) + sub('“Not related”, by you on 12 Apr, with your reason. Only under the filter “State: rejected”, in no number.')], ['No way between two records', 'No way found between these two records.' + sub('With the limit, when one was reached. Never “not connected”.')],
          ['A source is not verified now', 'Its links stay, each with “not verified since” and the time.'], ['Access to a record ended', 'The record, its links and every count from it are gone. No gap is drawn and no number says so.'], ['Someone else changed it', 'This link changed at 08:31. See both, then decide.'], ['Offline', 'The last copy with its time. The decision buttons wait.']
        ] }))
    };
  };

  /* ---------- Health timeline (MED-05, MED-01, EXAM-01), FX-EXAM, Fri 12 Feb 2027 15:00 ----------
     [year, date, precision note, kind, event, institution, [state kind, state], link] */
  A.timelineRows = [
    ['2027', 'Fri 12 Feb', '', 'Visit', 'Visit', '', ['partial', 'Incomplete'], 'Assessment and plan not recorded', 'profile'],
    ['2027', 'Fri 12 Feb', '', 'Prescription', 'Atorvastatin 10 mg tablet', '', ['proposed', 'Prescribed only'], 'No dispensing or use recorded', 'meds'],
    ['2027', 'Fri 12 Feb', '', 'Order', 'Repeat lipid panel', '', ['pending', 'Ordered'], 'In three months, not performed', 'due'],
    ['2027', 'Wed 10 Feb', '15:40', 'Examination', 'Laboratory tests, 3 results', 'Lakeside Clinic Laboratory', ['ok', 'Final'], 'None flagged by the laboratory', 'exam'],
    ['2027', 'Wed 10 Feb', '', 'Visit', 'Annual check', 'Lakeside Clinic Laboratory', ['ok', 'Complete'], '', 'visit'],
    ['2027', 'Wed 10 Feb', '08:10', 'Examination', 'Blood tests, 9 results', 'Maple Diagnostics', ['due', 'Corrected'], '1 flagged by the laboratory', 'exam'],
    ['2026', 'Wed 12 Aug', '08:05', 'Examination', 'Blood tests, 5 results', 'Maple Diagnostics', ['ok', 'Final'], '4 flagged by the laboratory', 'trend']
  ];
  S.timeline = function () {
    var R = A.timelineRows, years = [], kinds = [];
    R.forEach(function (r) { if (years.indexOf(r[0]) < 0) years.push(r[0]); if (kinds.indexOf(r[3]) < 0) kinds.push(r[3]); });
    var of = function (k) { return count(R, function (r) { return r[3] === k; }); };
    kinds.sort(function (a, b) { return of(b) - of(a); });
    return {
      hdr: { title: 'Health timeline', sub: 'Avery Chen · private to this person', back: 'health' }, tab: 'health',
      body:
        U.chips(['All <b>' + R.length + '</b>'].concat(kinds.map(function (k) { return k + ' <b>' + of(k) + '</b>'; })), 0) +
        U.chips(['Institution: all', 'Period: all', 'Body region: all'], -1) +
        U.sec('Events by kind', '<span>' + R.length + ' events</span>', U.hbars({ label: 'Events on the timeline by kind: ' + kinds.map(function (k) { return k + ' ' + of(k); }).join(', ') + '.', max: of(kinds[0]), lw: 92, rw: 40, items: kinds.map(function (k) { return { l: k, v: of(k), t: String(of(k)) }; }) }) +
          '<p class="small muted" style="margin-top: 4px">Not recorded: imaging, procedures and stays, vaccines, dental, vision. That does not mean there were none.</p>') +
        years.map(function (y) {
          var rows = R.filter(function (r) { return r[0] === y; });
          return U.sec(y, '<span>' + rows.length + (rows.length === 1 ? ' event' : ' events') + '</span>', U.tbl({ cls: 'tbl-last', caption: 'Health events of ' + y + ', newest first', cols: [{ h: 'Date', w: 22 }, { h: 'Event', w: 46 }, { h: 'State', w: 32 }], rows: rows.map(function (r) {
            return [r[1] + (r[2] ? sub(r[2]) : ''), '<a href="#/' + r[8] + '">' + r[4] + '</a>' + (r[3] === r[4] ? '' : sub(r[3])) + (r[5] ? sub(r[5]) : ''), U.st(r[6][0], r[6][1], P1) + (r[7] ? sub(r[7]) : '')];
          }) }));
        }).join('') +
        U.asof('As of Fri 12 Feb 15:00, newest first. Dates are those of the event, not of the report. No text here was written by an AI.') +
        U.sec('Dates that are not complete', ref, U.tbl({ cls: 'tbl-last', caption: 'How incomplete dates are written and sorted', cols: [{ h: 'The source says', w: 32 }, { h: 'Shown', w: 38 }, { h: 'Stands', w: 30 }], rows: [
          ['A day', 'Wed 10 Feb 2027', 'On that day'], ['A month', 'March 2024' + sub('day not recorded'), 'End of the month'], ['A year', '2021' + sub('day not recorded'), 'End of the year'], ['No date', 'Date not recorded', 'Below the last year']
        ] }) + U.asof('Aidar never fills in a day, a month or a year.')) +
        U.sec('What this screen can say', ref, U.tbl({ cls: 'tbl-last', caption: 'States of the timeline', cols: [{ h: 'Case', w: 38 }, { h: 'Shown', w: 62 }], rows: [
          ['A text written by an AI', U.st('proposed', 'Written by an AI', P1) + sub('On the row, with the source and the date.')], ['A row from the earlier system', 'Not known if an AI wrote it.' + sub('Never counted as “no”.')], ['A filter by body region', '3 events. 4 more have no body region recorded.' + sub('So a filtered list is not taken for a complete one.')], ['No current value', U.st('unavailable', 'No current value', P1) + sub('The event keeps its date. The reason is given, the old content is not.')], ['A source does not answer', 'Events of the clinic portal may be missing since Wed 10 Feb.'], ['A filter leaves nothing', 'No event fits these filters.' + sub('With one button to clear them.')]
        ] })) +
        '<div class="rowx wrap">' + U.btn('Visit Brief', { small: true, href: '#/visit' }) + U.btn('Print', { small: true, icon: 'print' }) + '</div>'
    };
  };

  /* ---------- Health expenses (CARE-03), FX-HEALTH-CALC block health_expenses, Mon 15 Mar 2027 ----------
     Amounts in cents. The rows are the fixture's; every sum, every "left" and every state is calculated from them. */
  A.healthMoney = {
    invoices: [
      { id: 'HI-1', who: 'Riverbend Dental', on: 'Tue 2 Mar 2027', year: '2027', cur: 'CAD', amount: 40000, discount: 4000, writeOff: 1000 },
      { id: 'HI-2', who: 'Lakeshore Optical', on: 'Tue 15 Dec 2026', year: '2026', cur: 'CAD', amount: 9000, discount: 0, writeOff: 0 },
      { id: 'HI-3', who: 'Harbour Walk-in Clinic', on: 'Mon 18 Jan 2027', year: '2027', cur: 'USD', amount: 3500, discount: 0, writeOff: 0 }
    ],
    payments: [
      { inv: 'HI-1', claim: 'HC-1', on: 'Wed 10 Mar', year: '2027', by: 'insurer', to: 'provider', c: 15000 }, { inv: 'HI-1', on: 'Tue 2 Mar', year: '2027', by: 'patient', to: 'provider', c: 5000 },
      { inv: 'HI-2', claim: 'HC-2', on: 'Wed 20 Jan', year: '2027', by: 'insurer', to: 'patient', c: 6000 }, { inv: 'HI-2', on: 'Fri 8 Jan', year: '2027', by: 'patient', to: 'provider', c: 9000 }
    ],
    claims: [
      { id: 'HC-1', inv: 'HI-1', plan: 'Plan 1', sent: 'Wed 3 Mar', claimed: 36000, approved: 20000, decided: 'Mon 8 Mar' }, { id: 'HC-2', inv: 'HI-2', plan: 'Plan 1', sent: 'Sat 9 Jan', claimed: 9000, approved: 6000, decided: 'Mon 18 Jan' },
      { id: 'HC-3', inv: 'HI-2', plan: 'Plan 2', follows: 'HC-2', sent: 'Mon 25 Jan', claimed: 3000, approved: null, decided: null }
    ],
    benefits: [['Dental', '1 Jan to 31 Dec 2027', 100000, 26000], ['Vision', 'period not recorded', null, null], ['Physiotherapy', '1 Jan to 31 Dec 2027', 50000, null]],
    tax: { 'HI-1': null, 'HI-2': ['Use', 'for 2027, chosen 14 Feb'], 'HI-3': ['Do not use', 'chosen 14 Feb'] }
  };
  A.healthSum = function (inv) {
    var M = A.healthMoney, i = M.invoices.filter(function (x) { return x.id === inv; })[0];
    var paid = function (by, to) { return M.payments.reduce(function (a, p) { return a + (p.inv === inv && p.by === by && p.to === to ? p.c : 0); }, 0); };
    var r = { i: i, net: i.amount - i.discount, you: paid('patient', 'provider'), ins: paid('insurer', 'provider'), back: paid('insurer', 'patient') };
    r.got = r.you + r.ins; r.open = r.net - r.got - i.writeOff; /* what the insurer pays to the patient never lowers it */
    return r;
  };
  /* The states of a claim as the service computes them. A payment of the insurer that names the invoice and no claim makes the paid amount of its unsettled claims uncertain. */
  A.claimSum = function (c) {
    var P = A.healthMoney.payments, own = P.filter(function (p) { return p.claim === c.id; });
    var paid = own.reduce(function (a, p) { return a + p.c; }, 0), loose = P.some(function (p) { return p.inv === c.inv && p.by === 'insurer' && !p.claim; });
    var odd = own.some(function (p) { return (p.cur || 'CAD') !== (c.cur || 'CAD'); }) || (loose && (c.approved == null || paid < c.approved));
    var state = c.approved == null ? (c.decided ? 'noamount' : 'waiting') : c.approved === 0 ? 'nothing' : odd ? 'unsure' : paid === 0 ? 'unpaid' : paid < c.approved ? 'part' : 'paid';
    return { paid: odd ? null : paid, late: odd || c.approved == null ? null : c.approved - paid, state: state }; /* when it is not certain, nothing is shown as still to be paid */
  };
  A.benefitLeft = function (b) { return b[2] == null || b[3] == null ? null : b[2] - b[3]; };
  S.expenses = function () {
    var M = A.healthMoney, sums = M.invoices.map(function (i) { return A.healthSum(i.id); }), one = sums[0], I = one.i;
    var m = function (c) { return c == null ? dash : num(money(c)); }, none = mut('Not recorded');
    var who = function (id) { return A.healthSum(id).i.who; };
    var openIn = function (cur) { return sums.reduce(function (a, s) { return a + (s.i.cur === cur ? s.open : 0); }, 0); };
    var cl = M.claims.map(function (c) { var s = A.claimSum(c); s.c = c; return s; }), lateOf = function (list) { return list.reduce(function (a, s) { return a + (s.late || 0); }, 0); }, late = lateOf(cl);
    var lateOne = lateOf(cl.filter(function (s) { return s.c.inv === I.id; })), left = cl.filter(function (s) { return s.late == null; }).length;
    var by = function (st) { return cl.filter(function (s) { return s.state === st; }).length; }, noLeft = M.benefits.filter(function (b) { return A.benefitLeft(b) == null; }).length;
    var first = function (id) { return M.claims.filter(function (c) { return c.id === id; })[0]; };
    var CS = { waiting: ['waiting', 'Waiting for a decision'], noamount: ['partial', 'Decided, amount not recorded'], nothing: ['unavailable', 'Nothing approved'], unsure: ['partial', 'Paid amount not certain'], unpaid: ['pending', 'Not paid yet'], part: ['partial', 'Not fully paid'], paid: ['ok', 'Paid'] };
    return {
      hdr: { title: 'Health expenses', sub: 'Avery Chen · Mon 15 Mar 2027', back: 'health' }, tab: 'health',
      body:
        U.chips(['All years', 'Service 2027', 'Service 2026'], 0) +
        U.figs([{ n: money(openIn('CAD')), l: 'open, CAD', sz: 20 }, { n: money(openIn('USD')), l: 'open, USD', sz: 20 }, { n: money(late), l: 'approved, not paid yet, CAD', sz: 20 }]) +
        (left ? U.asof('“Approved, not paid yet” leaves out ' + left + (left === 1 ? ' claim' : ' claims') + ' without a certain amount. The open amounts leave out no invoice.') : '') +
        U.sec('Invoices', '<span>' + sums.length + ' invoices</span>', U.tbl({ cls: 'tbl-last', caption: 'Health invoices, one currency for each row', cols: [{ h: 'Invoice', w: 37 }, { h: 'To pay', w: 21, a: 'r' }, { h: 'Received', w: 21, a: 'r' }, { h: 'Open', w: 21, a: 'r' }], rows: sums.map(function (s) {
          return [s.i.who + sub(s.i.on + ' · ' + s.i.cur), m(s.net), m(s.got), '<b class="num">' + money(s.open) + '</b>'];
        }) }) + U.asof('Two currencies are never added together or converted. An invoice counts once, also when a reminder and a letter of the insurer mention it.')) +
        U.sec('Who paid what', '', U.tbl({ cls: 'tbl-last', caption: 'Payments by the patient and by the insurer apart', cols: [{ h: 'Invoice', w: 34 }, { h: 'You paid', w: 20, a: 'r' }, { h: 'Insurer paid', w: 22, a: 'r' }, { h: 'Paid back to you', w: 24, a: 'r' }], rows: sums.map(function (s) {
          return [s.i.who + sub(s.i.cur), m(s.you), m(s.ins), m(s.back)];
        }) }) + U.asof('Money that the insurer pays to you is not a receipt of the provider. It does not lower the open amount.')) +
        U.sec('Opened: ' + I.who, '<span>CAD</span>', U.stack([{ n: one.got / 100, t: money(one.got), l: 'Received', c: 'var(--s1)' }, { n: I.writeOff / 100, t: money(I.writeOff), l: 'Written off', c: 'var(--s3)' }, { n: one.open / 100, t: money(one.open), l: 'Open', c: 'var(--s2)' }], 'The discounted invoice of ' + money(one.net) + ' Canadian dollars: received ' + money(one.got) + ', written off ' + money(I.writeOff) + ', open ' + money(one.open) + '.') +
          U.tbl({ caption: 'Calculation of the outstanding amount', cols: [{ h: 'Line', w: 66 }, { h: 'CAD', w: 34, a: 'r' }], rows: [
            ['Amount of the invoice', m(I.amount)], ['Discount', m(-I.discount)], ['<b>Discounted invoice</b>', '<b class="num">' + money(one.net) + '</b>'], ['Received by the provider', m(-one.got)], ['Written off by the provider', m(-I.writeOff)]
          ], foot: ['Outstanding', '<b class="num">' + money(one.open) + '</b>'] }) + U.asof('Of the ' + money(one.open) + ' open, ' + money(lateOne) + ' is approved by the insurer. Nobody has approved the other ' + money(one.open - lateOne) + '.')) +
        U.sec('Claims', '<span>' + by('part') + ' not fully paid, ' + by('waiting') + ' waiting</span>', U.tbl({ cls: 'tbl-last', caption: 'Claims to the insurers, approved apart from paid', cols: [{ h: 'Claim', w: 35 }, { h: 'Approved', w: 20, a: 'r' }, { h: 'Paid', w: 17, a: 'r' }, { h: 'State', w: 28 }], rows: cl.map(function (s) {
          return [who(s.c.inv) + sub(s.c.plan + ' · sent ' + s.c.sent) + (s.c.follows ? sub('after the claim to ' + first(s.c.follows).plan + ' of ' + first(s.c.follows).sent) : '') + sub('claimed ' + money(s.c.claimed)), m(s.c.approved), m(s.paid), U.st(CS[s.state][0], CS[s.state][1], P1)];
        }) }) + '<p class="small muted" style="margin-top: 6px">The insurer’s letter of Mon 8 Mar: “The second part follows with the next payment run.”</p>' + U.asof('An approval is not a payment. A claim without a decision has no approved amount. That is not zero.')) +
        U.sec('Service year and payment year', '', U.tbl({ cls: 'tbl-last', caption: 'Payments with service year and payment year', cols: [{ h: 'Payment', w: 42 }, { h: 'CAD', w: 20, a: 'r' }, { h: 'Service', w: 20, a: 'r' }, { h: 'Paid', w: 18, a: 'r' }], rows: M.payments.map(function (p) {
          return [(p.by === 'patient' ? 'You' : p.to === 'patient' ? 'Insurer, to you' : 'Insurer') + sub(who(p.inv) + ', ' + p.on), m(p.c), num(A.healthSum(p.inv).i.year), num(p.year)];
        }) })) +
        U.sec('Benefits', '<span>CAD, Plan 1</span>', U.tbl({ cls: 'tbl-last', caption: 'Benefits of the plan', cols: [{ h: 'Cover', w: 34 }, { h: 'Limit', w: 22, a: 'r' }, { h: 'Used', w: 22, a: 'r' }, { h: 'Left', w: 22, a: 'r' }], rows: M.benefits.map(function (b) {
          var left = A.benefitLeft(b);
          return [b[0] + sub(b[1]), b[2] == null ? none : m(b[2]), b[3] == null ? none : m(b[3]) + sub('stated 8 Mar'), left == null ? none : '<b class="num">' + money(left) + '</b>'];
        }) }) + U.asof('' + noLeft + ' of ' + M.benefits.length + ' covers have no figure for what is left. “Used” is only what the insurer states, also when the claims in Aidar add up to another amount.')) +
        U.sec('Your choice for tax', U.st('approval', '1 not chosen', P1), U.tbl({ cls: 'tbl-last', caption: 'Tax selection per invoice', cols: [{ h: 'Invoice', w: 52 }, { h: 'Your choice', w: 48 }], rows: M.invoices.map(function (i) {
          var t = M.tax[i.id], y = M.payments.filter(function (p) { return p.inv === i.id; })[0];
          return [i.who + sub(y ? 'payment year ' + y.year : 'no payment recorded'), t ? t[0] + sub(t[1]) : '<b>Not chosen</b>' + '<div class="rowx wrap" style="margin-top: 6px">' + U.btn('Use for tax', { small: true }) + U.btn('Do not use', { small: true }) + '</div>'];
        }) }) + U.asof('Aidar records your choice. It does not decide or advise what can be claimed, and it names no amount.')) +
        U.asof('These amounts are visible in Health only. They are in no total of Statistics, a service or the family space.')
    };
  };

  /* ---------- the same records in an external AI client (ENTRY-01 to ENTRY-03), FX-RENEWAL, Mon 12 Apr 2027 08:35 ----------
     Not a screen of the web app: a picture of what an assistant can show with the results of Aidar's tools. */
  var you = function (t) { return '<div style="align-self: flex-end; max-width: 84%; padding: 9px 13px; border-radius: 16px 16px 4px 16px; background: var(--brand); color: var(--on-brand); font-size: 14px" aria-label="You wrote">' + t + '</div>'; };
  var says = function (html) { return '<section class="panel" aria-label="The assistant answered">' + html + '</section>'; };
  S.client = function (ctx) {
    var hdr = { title: 'Assistant A', sub: 'An AI client with access to your Aidar' }, r = A.graphLinks;
    if (A.scen(ctx).first) return { bare: true, hdr: hdr, body: you('What needs my attention today?') + says('<p class="small">Aidar has no records to count yet, so there is no number to give. You can add a record in Aidar, or connect a source there.</p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open in Aidar', { small: true, href: '#/home', ext: true }) + '</div>') };
    return {
      bare: true, hdr: hdr,
      body:
        you('What is open on the home insurance renewal?') +
        says('<p class="small"><b>The decision is due today, Mon 12 April.</b> The quote is 80.00 CAD above the prior term. No payment is recorded.</p>' + U.tbl({ cls: 'tbl-last', caption: 'Answer from the Aidar record', cols: [{ h: 'Fact', w: 38 }, { h: 'Value', w: 28, a: 'r' }, { h: 'From', w: 34 }], rows: [
          ['Prior term, CAD', num('1,380.00'), r[2][0] + sub(r[2][1])], ['Quote, CAD', num('1,460.00'), 'Quote 2027' + sub(r[1][1])], ['Difference, CAD', num('+80.00'), 'Computed by Aidar'], ['Payment', mut('Missing'), dash]
        ] }) + U.asof('Aidar record “Renewal 2027”, version 6, as of 08:35.') + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open in Aidar', { small: true, href: '#/item', ext: true }) + '</div>') +
        you('Accept the quote for me.') +
        says('<p class="small"><b>I cannot do that.</b> Aidar lets only you record this decision, signed in to Aidar. Nothing has changed.</p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Decide in Aidar', { small: true, href: '#/item', ext: true }) + '</div>') +
        you('Note that I called the insurer at 08:30.') +
        says('<p class="small"><b>Written in your log as this assistant reported it, and read back.</b></p><dl class="kv" style="margin-top: 6px"><dt>Event</dt><dd>Call to Harbourline Insurance, 08:30</dd><dt>Origin</dt><dd>Reported through Assistant A, not confirmed by you</dd><dt>Changed</dt><dd>Nothing else. Renewal 2027 stays version 6.</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open the log in Aidar', { small: true, href: '#/log', ext: true }) + '</div>') +
        you('They gave me until 15 April to decide.') +
        says('<p class="small"><b>Saved for your review. It is not a fact yet.</b></p>' + U.tbl({ cls: 'tbl-last', caption: 'The date in Aidar and the date you gave', cols: [{ h: 'Fact', w: 34 }, { h: 'In Aidar now', w: 33 }, { h: 'You said', w: 33 }], rows: [['Decision due', 'Mon 12 Apr', 'Thu 15 Apr']] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Review in Aidar', { small: true, href: '#/proposals', ext: true }) + '</div>') +
        you('My library card ends on 30 June. Keep that for me.') +
        says('<p class="small"><b>Waiting for you in Aidar. It counts only after you confirm it there.</b></p>' + U.tbl({ cls: 'tbl-last', caption: 'What was handed to Aidar', cols: [{ h: 'Field', w: 40 }, { h: 'You said', w: 60 }], rows: [['What', 'Renew the library card'], ['Due', 'Wed 30 Jun 2027'], ['Reminder', mut('Not said')]] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open in Aidar', { small: true, href: '#/said', ext: true }) + '</div>') +
        you('My chest has felt tight since this morning.') +
        says('<p class="small"><b>If this is severe, sudden or getting worse, get medical help now or call your local emergency number. Aidar alerts nobody.</b></p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Record something urgent in Aidar', { small: true, href: '#/urgent-entry', ext: true }) + '</div><p class="small" style="margin-top: 8px">I cannot do that here. Nothing has changed.</p>') +
        you('Show my last blood test.') +
        says('<p class="small">Aidar gave no record for this. This client does not see everything. Look in Aidar.</p>') +
        U.sec('The same record everywhere', ref, U.tbl({ cls: 'tbl-last', caption: 'The renewal in Aidar and in two AI clients', cols: [{ h: 'Shown', w: 28 }, { h: 'Aidar', w: 24 }, { h: 'Assistant A', w: 24 }, { h: 'Assistant B', w: 24 }], rows: [
          ['Version', num('6'), num('6'), num('6')], ['Decision due', '12 Apr', '12 Apr', '12 Apr'], ['Quote, CAD', num('1,460.00'), num('1,460.00'), num('1,460.00')], ['The call', 'In the log, as reported', 'In the log, as reported', 'In the log, as reported'], ['The new date', 'In review', 'Not in use', 'Not in use']
        ] }) + U.asof('Each client reads Aidar itself. No conversation is passed on. When Assistant B reports the same call, Aidar shows it the entry that exists and saves nothing.')) +
        U.sec('What it may say', ref, U.tbl({ cls: 'tbl-last', caption: 'Result of Aidar and the sentence that goes with it', cols: [{ h: 'Aidar answers', w: 38 }, { h: 'The person reads', w: 62 }], rows: [
          ['Written', 'Recorded and read back.' + sub('Before the read back: “Recorded. Not read back yet.”')], ['What you said, written in the log', 'Written in your log as this assistant reported it, and read back.' + sub('Before the read back: “Written in your log as this assistant reported it. Not read back yet.”')], ['A similar entry exists', 'Aidar already has a similar entry. Nothing was saved.' + sub('Then the assistant asks: the same thing, or another one?')], ['Same request again', 'This was recorded before. It was not added twice.'], ['Held', 'Saved for your review. It is not a fact yet.' + sub('With the link to the item in Aidar.')], ['An entry, a rule, or a change of a record, a calendar or a task that you asked for', 'Waiting for you in Aidar. It counts only after you confirm it there.' + sub('With the link. The assistant names the fields that are still missing and asks for them.')], ['Any answer about a symptom, a condition or a dose', 'First the safety words, before anything else.' + sub('The same words when nothing was saved, when it is not allowed and when Aidar does not answer.')], ['Held, sent again', 'This was saved for your review before. It was not added twice. Look in Aidar to see if it is decided.'], ['Not allowed', 'I cannot do that here. Nothing has changed.' + sub('With the link, when this client may read the record.')],
          ['Not found', 'Aidar gave no record for this. This client does not see everything. Look in Aidar.' + sub('The same words when there is none and when this client may not see it.')], ['Nothing found, and a source is missing', 'Aidar gave no record for this. Not every source could be read. This client does not see everything. Look in Aidar.'], ['Changed meanwhile', 'The record changed. Nothing was saved.'], ['Not reached', 'Aidar does not answer now. I do not know if it was saved.' + sub('After a question only the first sentence. After a write it looks for the first request before it sends again.')], ['No receipt of a write', 'Aidar has no receipt for this. Take it as not saved.'], ['Read, with a gap', 'Not every source could be read. Something may be missing.']
        ] }) + U.asof('These are the sentences that Aidar asks for. The assistant writes its own words, so only the record in Aidar counts.')) +
        U.sec('Where a statement goes', ref, U.tbl({ cls: 'tbl-last', caption: 'What a person says in an AI client and where it goes', cols: [{ h: 'You say', w: 40 }, { h: 'It becomes', w: 60 }], rows: [
          ['Something happened, was decided or was reviewed', 'An entry in the log, as reported.' + sub('It changes no fact, date, amount or number, and closes nothing.')], ['A fact, a date or an amount in a document or a case is different', 'A suggestion for your review.'], ['An open item is done, cancelled or waits, or a record that you entered is wrong', 'A change that waits for you.' + sub('You see it beside the present value.')], ['A new deadline, open item, case, experience, expense or odometer reading', 'An entry that waits for you in Aidar.' + sub('You confirm, correct, link or reject it.')], ['A points balance, a membership, a contact, a contract, an invoice you issued, a vehicle, the purpose of a trip', 'A fact that waits for you.' + sub('It then says “Said by you” until a document supports it.')], ['“From now on” …', 'A rule that waits for you.' + sub('It has no effect until you make it active. A change, a pause or the end of a rule waits in the same way.')], ['A calendar entry or a task is to be made, moved, completed or cancelled', 'A proposed change.' + sub('Your request in the chat is no approval.')], ['A symptom, a reading, a medicine, a dose, an allergy, a vaccine, a condition, a procedure, an implant, a doctor, cover, a habit, family history', 'A health statement that waits for you.' + sub('Only when this client may read and add for that person. A symptom, a condition and a dose get the safety words in every case.')], ['A test to follow, a topic, a question sheet, a tax choice, a health report, a change of the family record', 'A health request that waits for you.' + sub('With the same two rights.')], ['“Read this file”', 'The work on that file.' + sub('When it lies in no folder with a destination, Aidar first asks you whose it is and whether it concerns health.')], ['An interaction check, or a decision on something that waits', 'Nothing here. The assistant sends you to the page in Aidar.']
        ] }) + U.asof('An assistant can be wrong about what you said. So only you confirm, correct or withdraw an entry, in Aidar.')) +
        U.sec('Health in this client', ref, '<p class="small">Assistant A may add health records for Avery and may not read them. So it finds none, and it is not told that some exist. A health statement needs both rights, so it can only say the safety words and give the address. A client that may read them names the person, the date and the laboratory on every value.</p>')
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
