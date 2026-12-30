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
  S.graph = function () {
    var L = A.graphLinks, firm = count(L, function (l) { return l[4] === 'supported'; }), maybe = L.length - firm;
    var src = L.map(function (l) { return l[1]; }).filter(function (s, i, a) { return a.indexOf(s) === i; });
    var state = function (l) { return l[4] === 'supported' ? U.st('ok', 'Confirmed', P1) : U.st('proposed', 'Suggested', P1); };
    return {
      hdr: { title: 'Graph', sub: 'Personal · as of Mon 12 Apr 08:35', back: 'knowledge' }, tab: 'knowledge',
      body:
        U.seg(['Wiki', 'Graph', 'Knowledge Health'], 1) +
        '<a class="search" href="#/search" style="background: var(--panel); border-color: var(--line2); color: var(--ink2); flex: none">' + U.ico('search', 18) + '<span>Find a record to put in the centre</span></a>' +
        U.chips(['Source: all', 'Type: all', 'Date: any', 'Person: me', 'State: all'], -1) +
        U.sec('Renewal 2027', '<span>' + firm + ' confirmed · ' + maybe + ' suggested</span>',
          '<nav class="rowx wrap small" aria-label="The way you came"><a class="more" href="#/knowledge"><span>Harbourline Insurance</span>' + U.ico('chev', 14) + '</a><b aria-current="page">Renewal 2027</b></nav>' +
          U.evmap({ label: 'Graph with the renewal in the centre. Confirmed links: supported by the renewal notice in Gmail, supported by the quote in Google Drive, renews the policy of 2026 in OneDrive. One suggested link to a tenant policy in OneDrive.', h: 232, nodes: [
            { x: 171, y: 116, t: 'Renewal 2027', s: 'Case · policy ending 417', focus: true, w: 132 }, { x: 60, y: 28, t: 'Renewal notice', s: 'Gmail · 11 Feb', w: 112 }, { x: 282, y: 28, t: 'Quote 2027', s: 'Google Drive · rev 2', w: 112 }, { x: 282, y: 204, t: 'Policy 2026', s: 'OneDrive · rev 1', w: 112 }, { x: 60, y: 204, t: 'Tenant policy', s: 'OneDrive', w: 112 }
          ], edges: [[0, 1, 'supported by'], [0, 2, 'supported by'], [0, 3, 'renews'], [0, 4, 'related?', 1]] }) +
          U.legend([['background: var(--line2)', 'Confirmed link'], ['border: 1.500px dashed var(--line2)', 'Suggestion, not confirmed']]) +
          U.asof('Tap a record to put it in the centre. Each tap goes one step further, and the line above leads back.')) +
        U.sec('The same links as a list', '<span>' + L.length + ' links</span>', U.tbl({ cls: 'tbl-last', caption: 'All links of the renewal with their reason and state', cols: [{ h: 'Record', w: 34 }, { h: 'Link and reason', w: 38 }, { h: 'State', w: 28 }], rows: L.map(function (l) {
          return [l[0] + sub(l[1]), '<b class="b">' + l[2] + '</b>' + sub(l[5]), state(l)];
        }) })) +
        U.sec('Links by source', '', U.tbl({ cls: 'tbl-last', caption: 'Links by source and state', cols: [{ h: 'Source', w: 46 }, { h: 'Confirmed', w: 27, a: 'r' }, { h: 'Suggested', w: 27, a: 'r' }], rows: src.map(function (s) {
          return [s, num(count(L, function (l) { return l[1] === s && l[4] === 'supported'; })), num(count(L, function (l) { return l[1] === s && l[4] !== 'supported'; }))];
        }), foot: ['All', num(firm), num(maybe)] })) +
        U.sec('Suggested link', U.st('proposed', 'Your decision', P1), '<p class="small">Is the tenant policy part of this renewal? It has the same insurer and a similar title. The policy number is another one.</p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Not related', { small: true }) + U.btn('Confirm the link', { small: true }) + '</div>' + U.asof('“Not related” holds after a refresh, a new file name and a rebuild. Clearly new evidence asks again and shows your earlier answer.')) +
        U.sec('Opened link: Policy 2026', state(L[2]), U.tbl({ cls: 'tbl-last', caption: 'One link read from both ends', cols: [{ h: 'Read from', w: 34 }, { h: 'Link', w: 28 }, { h: 'To', w: 38 }], rows: [
          ['Renewal 2027', L[2][2], 'Policy 2026'], ['Policy 2026', L[2][3], 'Renewal 2027' + sub('the same link, counted once')]
        ] }) + '<dl class="kv" style="margin-top: 8px"><dt>Why</dt><dd>' + L[2][5] + '</dd><dt>Since</dt><dd>Mon 12 Apr 08:05</dd><dt>Evidence</dt><dd>Home insurance policy 2026.pdf, OneDrive • Personal</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open the case', { small: true, href: '#/item' }) + U.btn('Change the type', { small: true }) + U.btn('Unlink', { small: true }) + '</div>' + U.asof('Changing a link never changes a file.')) +
        U.sec('How two records are connected', '<span>2 steps</span>', U.tbl({ cls: 'tbl-last', caption: 'Path from the quote to the policy of 2026', cols: [{ h: 'Step', w: 14 }, { h: 'From', w: 30 }, { h: 'Link', w: 24 }, { h: 'To', w: 32 }], rows: [
          [num('1'), 'Quote 2027', L[1][3], 'Renewal 2027'], [num('2'), 'Renewal 2027', L[2][2], 'Policy 2026']
        ] })) +
        U.sec('What this screen can say', ref, U.tbl({ cls: 'tbl-last', caption: 'States of the graph', cols: [{ h: 'Case', w: 36 }, { h: 'Shown', w: 64 }], rows: [
          ['No link', 'No link yet. Links appear when two records share evidence.'], ['A filter leaves nothing', 'No link fits these filters.' + sub('With one button to clear them.')], ['Many links', 'The map shows 8, the list shows all and the number.'],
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
        U.asof('As of Fri 12 Feb 15:00, newest first. Dates are those of the event, not of the report. No part was prepared by an AI.') +
        U.sec('Dates that are not complete', ref, U.tbl({ cls: 'tbl-last', caption: 'How incomplete dates are written and sorted', cols: [{ h: 'The source says', w: 32 }, { h: 'Shown', w: 38 }, { h: 'Stands', w: 30 }], rows: [
          ['A day', 'Wed 10 Feb 2027', 'On that day'], ['A month', 'March 2024' + sub('day not recorded'), 'End of the month'], ['A year', '2021' + sub('day not recorded'), 'End of the year'], ['No date', 'Date not recorded', 'Below the last year']
        ] }) + U.asof('Aidar never fills in a day, a month or a year.')) +
        U.sec('What this screen can say', ref, U.tbl({ cls: 'tbl-last', caption: 'States of the timeline', cols: [{ h: 'Case', w: 38 }, { h: 'Shown', w: 62 }], rows: [
          ['Prepared by an AI', U.st('proposed', 'Prepared by an AI', P1) + sub('On the row, with the source and the date.')], ['No current value', U.st('unavailable', 'No current value', P1) + sub('The event keeps its date. The reason is given, the old content is not.')], ['A source does not answer', 'Events of the clinic portal may be missing since Wed 10 Feb.'], ['A filter leaves nothing', 'No event fits these filters.' + sub('With one button to clear them.')]
        ] })) +
        '<div class="rowx wrap">' + U.btn('Visit Brief', { small: true, href: '#/visit' }) + U.btn('Print', { small: true, icon: 'print' }) + '</div>'
    };
  };

  /* ---------- Health expenses (CARE-03), FX-HEALTH-CALC invoice HI-1, Mon 15 Mar 2027 ----------
     Amounts in cents. The invoice is the fixture's; how the receipts and the approval divide is drawn for this screen. */
  A.healthInvoice = { amount: 40000, discount: 4000, paidByPatient: 5000, paidByInsurer: 15000, approved: 20000, writeOff: 1000 };
  A.outstanding = function (i) { return i.amount - i.discount - i.paidByPatient - i.paidByInsurer - i.writeOff; };
  S.expenses = function () {
    var I = A.healthInvoice, net = I.amount - I.discount, got = I.paidByPatient + I.paidByInsurer, open = A.outstanding(I), late = I.approved - I.paidByInsurer;
    var m = function (c) { return num(money(c)); };
    return {
      hdr: { title: 'Health expenses', sub: 'Avery Chen · Mon 15 Mar 2027', back: 'health' }, tab: 'health',
      body:
        U.chips(['2027', 'All years'], 0) +
        U.figs([{ n: money(open), l: 'outstanding, CAD', sz: 20 }, { n: '1', l: 'claim not fully paid', sz: 20 }, { n: money(80000), l: 'dental cover left, CAD', sz: 20 }]) +
        U.sec('Invoices', '<span>1 in 2027 · CAD</span>', U.tbl({ cls: 'tbl-last', caption: 'Health invoices', cols: [{ h: 'Invoice', w: 34 }, { h: 'To pay', w: 22, a: 'r' }, { h: 'Received', w: 22, a: 'r' }, { h: 'Open', w: 22, a: 'r' }], rows: [
          ['Riverbend Dental' + sub('service Tue 2 Mar 2027'), m(net), m(got), '<b class="num">' + money(open) + '</b>']
        ] }) + U.asof('Three papers mention this invoice: the invoice, a reminder and the insurer’s letter. It is counted once.')) +
        U.sec('How the open amount is calculated', '<span>CAD</span>', U.stack([{ n: got / 100, t: money(got), l: 'Received', c: 'var(--s1)' }, { n: I.writeOff / 100, t: money(I.writeOff), l: 'Written off', c: 'var(--s3)' }, { n: open / 100, t: money(open), l: 'Open', c: 'var(--s2)' }], 'The discounted invoice of ' + money(net) + ' Canadian dollars: received ' + money(got) + ', written off ' + money(I.writeOff) + ', open ' + money(open) + '.') +
          U.tbl({ caption: 'Calculation of the outstanding amount', cols: [{ h: 'Line', w: 66 }, { h: 'CAD', w: 34, a: 'r' }], rows: [
            ['Amount of the invoice', m(I.amount)], ['Discount', m(-I.discount)], ['<b>Discounted invoice</b>', '<b class="num">' + money(net) + '</b>'], ['Received by the provider', m(-got)], ['Written off by the provider', m(-I.writeOff)]
          ], foot: ['Outstanding', '<b class="num">' + money(open) + '</b>'] })) +
        U.sec('Who pays', '<span>CAD</span>', U.tbl({ cls: 'tbl-last', caption: 'Patient and insurer apart, approved apart from paid', cols: [{ h: 'Step', w: 40 }, { h: 'Patient', w: 30, a: 'r' }, { h: 'Insurer', w: 30, a: 'r' }], rows: [
          ['Approved', dash, m(I.approved)], ['Paid to the provider', m(I.paidByPatient), m(I.paidByInsurer)], ['Approved, not paid yet', dash, '<b class="num">' + money(late) + '</b>']
        ] }) + U.asof('An approval is not a payment. Of the ' + money(open) + ' open, ' + money(late) + ' is approved by the insurer. Nobody has approved the other ' + money(open - late) + '.')) +
        U.sec('Claims', '<span>1</span>', U.tbl({ cls: 'tbl-last', caption: 'Claims to the insurer', cols: [{ h: 'Claim', w: 34 }, { h: 'Approved', w: 22, a: 'r' }, { h: 'Paid', w: 22, a: 'r' }, { h: 'State', w: 22 }], rows: [
          ['Riverbend Dental' + sub('sent Wed 3 Mar'), m(I.approved), m(I.paidByInsurer), U.st('partial', 'Part paid', P1)]
        ] }) + '<p class="small muted" style="margin-top: 6px">The insurer’s letter of Mon 8 Mar: “Second part follows with the next payment run.”</p>') +
        U.sec('Service year and payment year', '', U.tbl({ cls: 'tbl-last', caption: 'Payments with service year and payment year', cols: [{ h: 'Payment', w: 40 }, { h: 'CAD', w: 20, a: 'r' }, { h: 'Service', w: 20, a: 'r' }, { h: 'Paid', w: 20, a: 'r' }], rows: [
          ['You' + sub('Tue 2 Mar'), m(I.paidByPatient), num('2027'), num('2027')], ['Insurer' + sub('Wed 10 Mar'), m(I.paidByInsurer), num('2027'), num('2027')]
        ] })) +
        U.sec('Benefits', '<span>as the insurer states, 8 Mar</span>', U.tbl({ cls: 'tbl-last', caption: 'Benefits of the plan year', cols: [{ h: 'Cover', w: 34 }, { h: 'Limit', w: 22, a: 'r' }, { h: 'Used', w: 22, a: 'r' }, { h: 'Left', w: 22, a: 'r' }], rows: [
          ['Dental' + sub('1 Jan to 31 Dec 2027'), m(100000), m(I.approved), '<b class="num">' + money(100000 - I.approved) + '</b>'], ['Vision' + sub('period not recorded'), mut('Not recorded'), dash, mut('Not recorded')]
        ] }) + U.asof('The insurer counts what it approved, so its “used” is higher than what it paid. Without a limit and a stated use Aidar does not say what is left.')) +
        U.sec('Your choice for tax', U.st('approval', 'Not chosen', P1), U.tbl({ cls: 'tbl-last', caption: 'Tax selection per invoice', cols: [{ h: 'Invoice', w: 36 }, { h: 'Paid by you', w: 26, a: 'r' }, { h: 'Your choice', w: 38 }], rows: [
          ['Riverbend Dental' + sub('payment year 2027'), m(I.paidByPatient), mut('Not chosen')]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Use for tax', { small: true }) + U.btn('Do not use', { small: true }) + '</div>' + U.asof('Aidar records your choice. It does not decide or advise what can be claimed.')) +
        U.sec('Two currencies', ref, U.tbl({ cls: 'tbl-last', caption: 'Amounts in two currencies stay apart', cols: [{ h: 'Currency', w: 40 }, { h: 'Outstanding', w: 60, a: 'r' }], rows: [['CAD', m(open)], ['USD', num('35.00')]] }) + U.asof('One line for each currency. They are never added together or converted.')) +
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
        says('<p class="small"><b>Saved for your review. It is not a fact yet.</b></p><dl class="kv" style="margin-top: 6px"><dt>Event</dt><dd>Call to Harbourline Insurance, 08:30</dd><dt>Origin</dt><dd>Your statement, handed in by Assistant A</dd><dt>Record</dt><dd>Renewal 2027, unchanged, version 6</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Review in Aidar', { small: true, href: '#/proposals', ext: true }) + '</div>') +
        you('Show my last blood test.') +
        says('<p class="small">Aidar gave no record for this. This client does not see everything. Look in Aidar.</p>') +
        U.sec('The same record everywhere', ref, U.tbl({ cls: 'tbl-last', caption: 'The renewal in Aidar and in two AI clients', cols: [{ h: 'Shown', w: 28 }, { h: 'Aidar', w: 24 }, { h: 'Assistant A', w: 24 }, { h: 'Assistant B', w: 24 }], rows: [
          ['Version', num('6'), num('6'), num('6')], ['Decision due', '12 Apr', '12 Apr', '12 Apr'], ['Quote, CAD', num('1,460.00'), num('1,460.00'), num('1,460.00')], ['The call', 'In review', 'In review', 'In review']
        ] }) + U.asof('Each client reads Aidar itself. No conversation is passed on, and a call reported twice is still one entry in review.')) +
        U.sec('What it may say', ref, U.tbl({ cls: 'tbl-last', caption: 'Result of Aidar and the sentence that goes with it', cols: [{ h: 'Aidar answers', w: 38 }, { h: 'The person reads', w: 62 }], rows: [
          ['Written', 'Recorded and read back.' + sub('Without the read back: “Sent. I could not confirm it.”')], ['Same request again', 'This was recorded before. It was not added twice.'], ['Held', 'Saved for your review. It is not a fact yet.' + sub('With the link to the item in Aidar.')], ['Not allowed', 'I cannot do that here. In Aidar you can.' + sub('With the link, when it is a record this client may see.')],
          ['Not found', 'Aidar gave no record for this. This client does not see everything. Look in Aidar.' + sub('The same words when there is none and when this client may not see it.')], ['Changed meanwhile', 'The record changed. Here are both values.'], ['Not reached', 'Aidar does not answer now. I do not know if it was saved.' + sub('It looks for the first request before it sends again.')]
        ] }) + U.asof('These are the sentences that Aidar asks for. The assistant writes its own words, so only the record in Aidar counts.')) +
        U.sec('Health in this client', ref, '<p class="small">Assistant A may add health records for Avery and may not read them. So it finds none, and it is not told that some exist. A client that may read them names the person, the date and the laboratory on every value.</p>')
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
