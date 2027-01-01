/* Aidar UX mockups - product monitors, proposals, tasks, activity, statistics, rules and settings.
   Each screen carries its own date, taken from the fixture it shows. Synthetic data only. */
(function (A) {
  var U = A.ui, D = A.data, num = U.num;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var sub = function (t) { return '<span class="cell-s">' + t + '</span>'; };
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var card = function (top, title, body, actions) {
    return '<section class="panel"><div class="dec-top">' + top + '</div><h2 class="ph2">' + title + '</h2>' + body + (actions ? '<div class="rowx wrap" style="margin-top: 8px">' + actions + '</div>' : '') + '</section>';
  };
  U.sub = sub;
  U.card = card;

  /* ---------- two more charts ---------- */
  /* Horizontal bars, one series. v null = "Not known", drawn as a dashed outline and never as zero. */
  U.hbars = function (o) {
    var w = 342, lw = o.lw || 118, rh = 24, h = o.items.length * rh + 4, room = w - lw - (o.rw || 62);
    var out = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + U.esc(o.label) + '">';
    o.items.forEach(function (it, i) {
      var y = i * rh + 4, bw = it.v == null ? 40 : Math.max(it.v ? 3 : 0, (it.v / o.max) * room);
      out += U.svgText(lw - 6, y + 13, it.l, { anchor: 'end', size: 11 });
      if (it.v == null) out += '<rect x="' + lw + '" y="' + y + '" width="' + bw + '" height="16" rx="3" fill="none" stroke="var(--line2)" stroke-dasharray="3 3"></rect>';
      else if (it.v) out += '<rect x="' + lw + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="16" rx="3" fill="' + (it.c || 'var(--s1)') + '"></rect>';
      out += U.svgText(lw + bw + 6, y + 13, it.t, { size: 11, fill: 'var(--ink)', weight: 600 });
    });
    return out + '</svg>';
  };

  /* A value over time against one limit and its close band. A morning without a verified value is a gap with its reason. */
  U.limit = function (o) {
    var w = 342, h = 190, l = 36, r = 10, t = 14, b = 28, pw = w - l - r, ph = h - t - b, n = o.pts.length, ins = 24;
    var X = function (i) { return l + ins + (i * (pw - 2 * ins)) / (n - 1); }, Y = function (v) { return t + ph - ((v - o.min) / (o.max - o.min)) * ph; };
    var out = '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" role="img" aria-label="' + U.esc(o.label) + '">';
    o.ticks.forEach(function (v) { out += '<line x1="' + l + '" y1="' + Y(v) + '" x2="' + (w - r) + '" y2="' + Y(v) + '" stroke="var(--line)" stroke-width="1"></line>' + U.svgText(l - 6, Y(v) + 4, String(v), { anchor: 'end', size: 10 }); });
    out += '<rect x="' + l + '" y="' + Y(o.limit + o.band) + '" width="' + pw + '" height="' + (Y(o.limit) - Y(o.limit + o.band)) + '" fill="var(--ref)" opacity=".18"></rect>';
    out += '<line x1="' + l + '" y1="' + Y(o.limit) + '" x2="' + (w - r) + '" y2="' + Y(o.limit) + '" stroke="var(--ink)" stroke-width="1.500" stroke-dasharray="6 3"></line>';
    out += U.svgText(l + 4, Y(o.limit) + 13, 'Limit ' + o.limit.toFixed(2), { size: 10, fill: 'var(--ink)', weight: 600 }) + U.svgText(l + 4, Y(o.limit + o.band) + 12, 'Close band', { size: 10 });
    var d = '', on = false;
    o.pts.forEach(function (p, i) { if (p.v == null) { on = false; return; } d += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1) + ' '; on = true; });
    out += '<path d="' + d + '" fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round"></path>';
    o.pts.forEach(function (p, i) {
      var x = X(i), y;
      if (p.v == null) {
        out += '<line x1="' + x + '" y1="' + t + '" x2="' + x + '" y2="' + (t + ph) + '" stroke="var(--line2)" stroke-width="1" stroke-dasharray="2 3"></line>' + U.svgText(x, t + 10, '?', { anchor: 'middle', size: 13, fill: 'var(--ink)', weight: 600 }) + U.svgText(x, t + 23 + (i % 2) * 12, p.why, { anchor: 'middle', size: 10 });
      } else {
        y = Y(p.v);
        out += p.s === 'reached' ? '<path d="M' + (x - 6) + ' ' + (y - 5) + 'h12l-6 11z" fill="var(--st-overdue-fg)" stroke="var(--panel)" stroke-width="1.500"></path>'
          : p.s === 'close' ? '<path d="M' + x + ' ' + (y - 7) + 'l6 7-6 7-6-7z" fill="var(--st-due-fg)" stroke="var(--panel)" stroke-width="1.500"></path>'
          : '<circle cx="' + x + '" cy="' + y + '" r="5" fill="var(--s1)" stroke="var(--panel)" stroke-width="2"></circle>';
        out += U.svgText(x, p.v <= o.limit ? y + 20 : y - 10, p.v.toFixed(2), { anchor: 'middle', size: 11, fill: 'var(--ink)', weight: 600 });
      }
      out += U.svgText(x, h - 8, p.d, { anchor: 'middle', size: 10 });
    });
    return out + '</svg>';
  };

  /* ---------- product monitors: one rule, used by every place that shows a condition (DOM-10) ----------
     Order: value, limit, reached, band, close, clear. Hundredths are whole numbers, so nothing is rounded.
     In the product the service computes this. The screen only shows it. */
  var hund = function (s) { return s == null ? null : Math.round(parseFloat(s) * 100); };
  var signed = function (n) { return n == null ? null : (n < 0 ? '−' : n > 0 ? '+' : '') + (Math.abs(n) / 100).toFixed(2); };
  A.monitorCase = function (c) {
    var v = c.ok ? hund(c.v) : null, p = hund(c.p), lim = hund(c.lim), band = hund(c.band);
    var r = { change: null, dist: null, state: 'unknown' };
    if (v == null) return r;
    r.change = p == null ? null : v - p;
    if (c.none) { r.state = 'none'; return r; }
    if (lim == null) return r;
    r.dist = c.side === 'upper' ? lim - v : v - lim;
    r.state = r.dist <= 0 ? 'reached' : band == null ? 'noband' : r.dist <= band ? 'close' : 'clear';
    return r;
  };
  var plainD = function (n) { return n == null ? null : (n < 0 ? '−' : '') + (Math.abs(n) / 100).toFixed(2); };
  var MS = { clear: ['ok', 'Clear'], close: ['due', 'Close to the limit'], reached: ['overdue', 'Limit reached'], unknown: ['unknown', 'Unknown'], noband: ['info', 'Close check not set'], none: ['info', 'No limit'] };
  A.monitorState = function (s, opts) { return U.st(MS[s][0], MS[s][1], opts || P1); };
  var L = { side: 'lower', lim: '70.00', band: '5.00' };
  var pm = function (id, d, v, ok, p, over) { return Object.assign({ id: id, d: d, v: v, ok: ok, p: p }, L, over || {}); };
  D.pmCases = [
    pm('V1', '8 Mar', '88.40', true, '87.90'), pm('V2', '9 Mar', '75.01', true, '76.00'), pm('V3', '10 Mar', '75.00', true, '75.01'), pm('V4', '11 Mar', '70.00', true, '75.00'),
    pm('V5', '12 Mar', '68.90', true, '70.00'), pm('V6', '13 Mar', '68.90', true, '68.90'), pm('V7', '14 Mar', null, false, '68.90'), pm('V8', '15 Mar', '69.50', false, '68.90'),
    pm('V9', '16 Mar', '74.20', true, '76.00', { lim: null }), pm('V10', '17 Mar', '74.20', true, '76.00', { band: null }), pm('V11', '18 Mar', '69.99', true, '74.20', { band: null })
  ];
  /* A product linked to two instruments: every limit names its instrument and has its own state. No state for the product as a whole. */
  D.pmLinked = [['W1', '88.00', '92.00'], ['W2', '88.00', '62.50'], ['W3', '106.00', '59.00'], ['W4', '110.00', '75.00'], ['W5', '88.00', null]].map(function (w) {
    var x = { X1: w[1], X2: w[2] };
    return { id: w[0], limits: [['PL-A', 'X1', 'lower', '70.00', '5.00'], ['PL-B', 'X2', 'lower', '60.00', '3.00'], ['PL-C', 'X1', 'upper', '110.00', '5.00']].map(function (l) {
      return { key: l[0], on: l[1], side: l[2], lim: l[3], band: l[4], v: x[l[1]], ok: x[l[1]] != null, p: null };
    }) };
  });
  var pts = function (from, to) {
    return D.pmCases.slice(from, to).map(function (c) { var r = A.monitorCase(c); return { d: c.d.replace(' Mar', ''), v: c.ok ? parseFloat(c.v) : null, s: r.state, why: c.v == null ? 'no value' : 'unverified' }; });
  };
  var LEG = [['<span class="nw" style="color: var(--s1)">' + U.ico('dot', 12) + '</span>', 'Clear'], ['<span class="nw" style="color: var(--st-due-fg)">' + U.ico('diamond', 12) + '</span>', 'Close'], ['<span class="nw" style="color: var(--st-overdue-fg)">' + U.ico('chevd', 12) + '</span>', 'Limit reached']];

  S.monitors = function () {
    var now = D.pmCases[5], r = A.monitorCase(now), linked = D.pmLinked[2];
    return {
      hdr: { title: 'Product and market monitors', sub: 'Sat 13 Mar 2027 · checked 06:00 local', back: 'services' }, tab: 'home',
      body:
        U.note('overdue', '<b>2 limits reached, 1 close.</b> Product B is 1.10 below its lower limit. Product C: instrument X2 is 1.00 below its lower limit, and X1 is 4.00 from its upper limit. This is information. Aidar gives no advice and never trades.') +
        U.sec('Financial products', '<span>3 active</span>', U.tbl({ cls: 'tbl-last', caption: 'Active financial product monitors', cols: [{ h: 'Product', w: 30 }, { h: 'Value', w: 21, a: 'r' }, { h: 'Change', w: 20, a: 'r' }, { h: 'Against the limit', w: 29 }], rows: [
          ['Product B' + sub('one lower limit'), num('68.90') + sub('points'), num('0.00') + sub('since 12 Mar'), A.monitorState(r.state) + sub('1.10 below 70.00')],
          ['Product C' + sub('2 instruments, 3 limits'), mut('See its limits'), dash, mut('Each limit apart')],
          ['Product A' + sub('no limit'), num('104.20') + sub('points'), num('+0.30') + sub('since 12 Mar'), mut('No limit') + sub('no flag possible')]
        ] }) + U.asof('Published values, observed today 06:00. Change is against the previous report. The products are invented.')) +
        U.sec('Product C, each limit', '<span>% of the starting level</span>', U.tbl({ cls: 'tbl-last', caption: 'Limits of product C', cols: [{ h: 'Limit', w: 29 }, { h: 'Instrument', w: 24, a: 'r' }, { h: 'Distance', w: 19, a: 'r' }, { h: 'State', w: 28 }], rows: linked.limits.map(function (c) {
          var x = A.monitorCase(c); return [(c.side === 'upper' ? 'Upper ' : 'Lower ') + num(c.lim) + sub('close band ' + c.band), num(c.v) + sub('of ' + c.on), num(plainD(x.dist)), A.monitorState(x.state)];
        }) }) + U.asof('Each limit is judged on its own instrument. A positive distance always means that the limit is not reached. There is no state for the product as a whole.')) +
        U.sec('Product B against its limit', '<span>9 to 13 March</span>',
          U.limit({ label: 'Product B, points, 9 to 13 March 2027 against the lower limit of 70.00 and a close band of 5.00. 9 March 75.01 clear, 10 March 75.00 close, 11 March 70.00 reached, 12 and 13 March 68.90 reached.', min: 64, max: 80, ticks: [65, 70, 75, 80], limit: 70, band: 5, pts: pts(1, 6) }) + U.legend(LEG) +
          U.tbl({ cls: 'tbl-last', caption: 'Product B by morning', cols: [{ h: 'Morning', w: 22 }, { h: 'Value', w: 18, a: 'r' }, { h: 'Change', w: 20, a: 'r' }, { h: 'Distance and state', w: 40 }], rows: D.pmCases.slice(1, 6).reverse().map(function (c) {
            var x = A.monitorCase(c); return [c.d, num(c.v), num(signed(x.change)), A.monitorState(x.state) + sub(plainD(x.dist) + ' points')];
          }) }) + U.asof('Each morning opens the brief edition that reported it. The flag stays while the condition holds.')) +
        U.sec('Terms and values on record', '', U.tbl({ cls: 'tbl-last', caption: 'Product B terms, reference figure and valuation', cols: [{ h: 'Item', w: 36 }, { h: 'Recorded', w: 26, a: 'r' }, { h: 'Source and date', w: 38 }], rows: [
          ['Lower limit', num('70.00') + sub('points'), 'Issuer’s terms' + sub('you verified it 1 Mar 2027')],
          ['Close band', num('5.00') + sub('points'), 'Your setting' + sub('1 Mar 2027')],
          ['Reference figure', num('100.00') + sub('points'), 'Issuer’s terms' + sub('1 Mar 2027, verified')],
          ['Published valuation', num('96.35') + sub('per 100 nominal'), 'Issuer’s page' + sub('12 Mar 2027, verified')]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open source', { small: true, ext: true }) + U.btn('Change limit or band', { small: true, href: '#/rules' }) + '</div>' +
          U.asof('Terms, valuation and reference figure are three separate facts. A change of a limit or a band is a change of a rule and applies from the next edition.')) +
        U.sec('Exchange rates', '<span>Sat 13 Mar</span>', U.tbl({ cls: 'tbl-last', caption: 'Exchange rates', cols: [{ h: 'Pair', w: 26 }, { h: 'Rate', w: 22, a: 'r' }, { h: 'Change', w: 22, a: 'r' }, { h: 'As of', w: 30 }], rows: [
          ['USD/CAD', num('1.3688'), num('+0.0017'), 'Fri 12 Mar' + sub('reference rate')], ['USD/CNY', num('7.1912'), num('+0.0007'), 'Fri 12 Mar' + sub('reference rate')], ['CAD/CNY', num('5.2537'), num('−0.0060'), 'Derived' + sub('from the two above')]
        ] }) + U.asof('A rate is shown with its date. Amounts in different currencies are never added up without a shown conversion.')) +
        U.sec('Market indices', '<span>last close</span>', U.tbl({ cls: 'tbl-last', caption: 'Market indices at the last close', cols: [{ h: 'Index', w: 27 }, { h: 'Close', w: 25, a: 'r' }, { h: 'Change', w: 20, a: 'r' }, { h: 'As of', w: 28 }], rows: [
          ['TSX', num('25,100.00'), num('+0.4%'), 'Fri 16:00' + sub('Toronto')], ['S&P 500', num('6,000.00'), num('+0.2%'), 'Fri 16:00' + sub('New York')], ['Nasdaq', num('19,500.00'), num('−0.1%'), 'Fri 16:00' + sub('New York')],
          ['Dow', num('43,000.00'), num('+0.3%'), 'Fri 16:00' + sub('New York')], ['Shanghai', num('3,300.00'), num('−0.2%'), 'Fri 15:00' + sub('Shanghai')], ['Hang Seng', num('20,000.00'), dash, 'Thu 16:00' + sub('closed Friday')]
        ] }) + U.asof('Round invented values. A closed market shows its last close with that date and no change for the closed day.')) +
        U.sec('Other monitors', '', U.tbl({ cls: 'tbl-last', caption: 'Other active monitors', cols: [{ h: 'Monitor', w: 36 }, { h: 'Last observation', w: 38 }, { h: 'Next', w: 26 }], rows: [
          ['Cloud capacity' + sub('evidence only'), 'Mon 8 Mar' + sub('one dated observation'), 'Mon 15 Mar'], ['Repository watch' + sub('yours, and up to 3 new public projects'), 'Today 06:00' + sub('no new release'), 'Tomorrow 06:00']
        ] }) + U.asof('A capacity check records what it saw. It never creates, resizes or orders anything.')) +
        U.sec('In this morning’s brief', U.more('Morning Brief', '#/brief'), '<div class="svc-h"><b>09</b> News, FX and monitors</div>' + U.tbl({ cls: 'tbl-last', caption: 'Monitor lines of the 13 March brief', cols: [{ h: 'Line', w: 66 }, { h: 'Mark', w: 34 }], rows: [
          ['Product B: 68.90 points, change 0.00, 1.10 below its lower limit of 70.00', A.monitorState('reached')], ['Product C, X2: 59.00, 1.00 below its lower limit of 60.00', A.monitorState('reached')], ['Product C, X1: 106.00, 4.00 from its upper limit of 110.00', A.monitorState('close')], ['Product A: 104.20 points, change +0.30', mut('No flag')]
        ] }) + '<p class="tiny muted" style="margin-top: 6px">Every active product has a line each morning, also when nothing was published. A flag never adds to a count on Today and creates no task.</p>')
    };
  };
  /* The eleven fixture cases, for the state designs */
  A.monitorReference = function () {
    return U.sec('Product monitor: what each morning shows', '',
      U.limit({ label: 'Product B, 9 to 15 March 2027. After 13 March the line stops: 14 March has no published value and 15 March has only an unverified figure.', min: 64, max: 80, ticks: [65, 70, 75, 80], limit: 70, band: 5, pts: pts(1, 8) }) +
      U.tbl({ cls: 'tbl-last', caption: 'Eleven monitor cases', cols: [{ h: 'Case', w: 17 }, { h: 'Value, change', w: 25, a: 'r' }, { h: 'Distance', w: 21, a: 'r' }, { h: 'Shown', w: 37 }], rows: D.pmCases.map(function (c) {
        var x = A.monitorCase(c), why = c.v == null ? 'No published value today. Last verified 68.90 on 13 Mar.' : !c.ok ? 'Unverified lead, with its source' : c.lim == null ? 'Limit is not known' : c.band == null && x.state === 'reached' ? 'No band is set' : '';
        return [c.id + sub(c.d), (c.v == null ? dash : c.ok ? num(c.v) : mut(num(c.v))) + sub(x.change == null ? 'no change shown' : signed(x.change)), x.dist == null ? dash : num(plainD(x.dist)), A.monitorState(x.state) + (why ? sub(why) : '')];
      }) }) + '<h3>A product with two instruments</h3>' + U.tbl({ cls: 'tbl-last', caption: 'Five cases of a product linked to two instruments', cols: [{ h: 'X1, X2', w: 22 }, { h: 'X1 lower 70', w: 25 }, { h: 'X2 lower 60', w: 27 }, { h: 'X1 upper 110', w: 26 }], rows: D.pmLinked.map(function (w) {
        return [num(w.limits[0].v) + sub(w.limits[1].v || 'X2 missing')].concat(w.limits.map(function (c) { var x = A.monitorCase(c); return (x.dist == null ? dash : num(plainD(x.dist))) + sub({ clear: 'clear', close: 'close', reached: 'limit reached', unknown: 'unknown' }[x.state]); }));
      }) }) + U.asof('Each case stands alone, so the previous value is the one of its case. Nothing is calculated from a value, limit or band that is missing or not verified.'));
  };

  /* ---------- Proposals (ACT-10, ACT-11): Fri 12 Feb 21:00, then two other forms with their own dates ---------- */
  S.proposals = function () {
    var ch = function (rows, cap) { return U.tbl({ cls: 'tbl-last', caption: cap, cols: [{ h: 'Field', w: 28 }, { h: 'Now', w: 34 }, { h: 'Proposed', w: 38 }], rows: rows }); };
    return {
      hdr: { title: 'Proposals', sub: 'Personal · Fri 12 Feb 2027 21:00', back: 'agenda' }, tab: 'agenda',
      body:
        U.chips(['Waiting <b>1</b>', 'Failed <b>1</b>', 'Closed'], 0) +
        card('<span class="tag">Calendar change</span>' + U.st('approval', 'Awaits you') + '<span class="dec-id">Revision 1</span>', 'Move the Northwind weekly review to Mondays',
          '<p class="dec-l muted">From the decision you confirmed at 16:20 in note revision 2. <a class="dec-ev" href="#/review">Source</a></p>' +
          ch([['Day', 'Friday', '<b>Monday</b>'], ['First one', 'Fri 19 Feb', '<b>Mon 15 Feb</b>'], ['Applies to', 'The whole series', 'The whole series'], ['Written to', 'Calendar • Personal', 'Same entry, updated'], ['Notice to others', dash, 'None from Aidar']], 'Series move, before and after') +
          '<p class="small muted" style="margin-top: 6px">Before it writes, the operator checks the entry again for owner, time, duplicates and guests. A difference stops the write and comes back here.</p>',
          U.btn('Approve revision 1', { kind: 'primary', small: true }) + U.btn('Correct', { small: true }) + U.btn('Reject', { small: true })) +
        U.sec('Approved, but the change did not happen', U.st('failed', 'Failed', P1), '<div class="svc-h">Move the preparation task from 10:15 to 11:15</div>' +
          U.tbl({ cls: 'tbl-last', caption: 'Stages of the preparation task proposal', cols: [{ h: 'Stage', w: 38 }, { h: 'Time', w: 18 }, { h: 'State', w: 44 }], rows: [
            ['Proposed', num('09:06'), 'Calendar change seen'], ['Approved by you', num('09:25'), U.st('ok', 'Revision 1', P1)], ['Sent to the task list', num('09:26'), U.st('failed', 'Attempt failed', P1)], ['Read back', dash, U.st('unknown', 'Outcome unknown', P1)]
          ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Check the task list', { small: true }) + U.btn('Try again', { small: true, disabled: true, aria: 'Try again. Available after the task list was checked' }) + '</div><p class="tiny muted" style="margin-top: 4px">Try again becomes available when the check shows that the task did not move.</p>') +
        U.sec('An appointment found in mail', '<span>seen Wed 10 Mar</span>', '<div class="rowx wrap">' + U.st('proposed', 'Proposed') + '<span class="tag">Drops Wed 17 Mar</span></div>' +
          U.tbl({ cls: 'tbl-last', caption: 'Proposed appointment', cols: [{ h: 'Field', w: 28 }, { h: 'Found', w: 72 }], rows: [
            ['What', 'Appliance service visit (invented)'], ['When', 'Tue 30 Mar 2027, 10:00 to 11:00, Toronto time'], ['Where', 'At home'], ['Source line', '“We will come on Tuesday, March 30 at 10 am.”' + sub('Outlook • Personal, 10 Mar')], ['Found again', '1 more message, linked to this proposal']
          ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Confirm', { small: true, kind: 'primary' }) + U.btn('Correct', { small: true }) + U.btn('Decline', { small: true }) + '</div>' +
          '<p class="tiny muted" style="margin-top: 4px">Confirm makes one record, one dated reminder and one open item. Until then it is in no list and no reminder.</p>') +
        U.sec('A corrected appointment', '<span>design reference</span>', '<div class="rowx wrap">' + U.st('approval', 'Correction waits') + '<span class="tag">Revision 2</span></div><p class="small" style="margin-top: 6px"><b>Revision 1 stays in force until you decide.</b></p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Approved appointment and its correction', cols: [{ h: 'Field', w: 26 }, { h: 'Approved', w: 37 }, { h: 'Corrected', w: 37 }], rows: [['Date', 'Tue 30 Mar', '<b>Wed 31 Mar</b>'], ['Time', '10:00 to 11:00', 'No change'], ['Reminder', 'Mon 29 Mar', '<b>Tue 30 Mar</b>']] }) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Approve revision 2', { small: true, kind: 'primary' }) + U.btn('Correct', { small: true }) + U.btn('Keep revision 1', { small: true }) + '</div><p class="tiny muted" style="margin-top: 4px">It has no drop date, because it was approved before. Keeping revision 1 ends the correction only.</p>') +
        U.sec('A list approved as one revision', '<span>Sat 13 Mar</span>', '<div class="rowx wrap">' + U.st('approval', 'Awaits you') + '<span class="tag">List revision 3</span></div>' +
          U.tbl({ cls: 'tbl-last', caption: 'Write-back list, revision 3', cols: [{ h: 'Item', w: 44 }, { h: 'Kind', w: 34 }, { h: 'Waiting', w: 22 }], rows: [
            ['Utility bill for March', 'Copy of an original', '12 Mar'], ['Receipt attachment', 'Copy of an original', '13 Mar']
          ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Approve revision 3, 2 items', { small: true, kind: 'primary' }) + U.btn('Leave one out', { small: true }) + U.btn('Reject all', { small: true }) + '</div>' +
          '<p class="tiny muted" style="margin-top: 4px">You approve exactly this list. Leaving one out, or a new item, makes revision 4. After your approval, new items wait for the next list.</p>') +
        U.sec('Items after the approval', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Result of each item of an approved list and what you can do', cols: [{ h: 'Result', w: 32 }, { h: 'Meaning', w: 42 }, { h: 'You can', w: 26 }], rows: [
          [U.st('waiting', 'Waiting', P1), 'Approved, not written yet', 'Withdraw'], [U.st('ok', 'Written', P1), 'Read back at the provider', dash], [U.st('ok', 'Already done', P1), 'It was there before', dash], [U.st('approval', 'Needs approval', P1), 'The target changed. It moves into the next list.', dash], [U.st('failed', 'Blocked', P1), 'It failed, or was stopped before the write. With the reason.', 'Check, close' + sub('Stopped: withdraw, close')], [U.st('unknown', 'Outcome unknown', P1), 'No read back', 'Check'],
          [U.st('unavailable', 'Withdrawn', P1), 'You ended it, or you corrected its record', dash], [U.st('unavailable', 'Closed', P1), 'Ended after a failure', dash], [U.st('failed', 'Written late', P1), 'Ended here, but the provider reported it as written', 'Check, close']
        ] }) + U.asof('Each button names its items. “Try again” and, for an unknown outcome, “Close” come after a check that found nothing written. When the record has changed since, the item says “This carries the old value” and cannot be tried again. The next list has the new value.')) +
        U.sec('Said in an AI client', '<span>design reference</span>', '<p class="small">A deadline, an expense, a case or a rule that you asked for in a chat waits on a page of its own. Only a new deadline can count at once, when you allow it for that client. A symptom that may be severe stands first there and on Today.</p><div class="rowx wrap" style="margin-top: 4px">' + U.more('What you said and have not confirmed', '#/said') + U.more('Changes you asked for', '#/said-change') + U.more('Aidar and the calendar differ', '#/differs') + '</div>') +
        U.note('info', '<b>An answer in another chat</b> counts only after you confirm the exact proposal and revision here.')
    };
  };

  /* ---------- Tasks and dated rows (ACT, DATE): Mon 15 Mar 2027, FX-DATES ---------- */
  S.tasks = function () {
    var rows = [['Utility bill', 'Bill', '25 Mar', 10, '18 Mar'], ['Return window', 'Return', '19 Apr', 35, '12 Apr'], ['Quarterly filing', 'Compliance', '20 Apr', 36, '21 Mar'], ['Appointment', 'Confirmed', '22 Apr', 38, '15 Apr'], ['Routine check', 'Health, reminder only', '3 May', 49, '19 Apr'], ['Card annual fee', 'Annual fee', '20 May', 66, '20 Apr'], ['Free membership', 'Renewal, 0.00', '25 May', 71, '25 Apr'], ['Birthday', 'Confirmed contact', '12 Jun', 89, '5 Jun'], ['Annual filing', 'Compliance', '15 Jun', 92, '16 May'], ['Points expiry', 'Points', '30 Jun', 107, '1 Apr'], ['Appliance warranty', 'Warranty', '31 Aug', 169, '1 Aug'], ['Service contract 2', 'Notice 14 days', '30 Sep', 199, '1 Aug'], ['Service contract 1', 'Notice 45 days', '31 Dec', 291, '17 Oct'], ['Travel document', 'No number kept', '20 Jan 2028', 311, '24 Jul']];
    return {
      hdr: { title: 'Tasks and dates', sub: 'Personal · Mon 15 Mar 2027 08:00', back: 'agenda' }, tab: 'agenda',
      body:
        U.chips(['All dates <b>14</b>', 'Due in 30 days <b>1</b>', 'Overdue <b>0</b>', 'Waiting <b>1</b>', 'Closed'], 0) +
        U.sec('Open items', '<span>4 open</span>', U.tbl({ cls: 'tbl-last', caption: 'Open items', cols: [{ h: 'Item', w: 40 }, { h: 'State', w: 28 }, { h: 'Next', w: 32 }], rows: [
          ['Pending write-backs' + sub('2 items, oldest 12 Mar'), U.st('pending', 'Open', P1) + sub('normal priority'), '<a href="#/proposals">Approve the list</a>'],
          ['Invoice check' + sub('3,650.00 CAD outstanding'), U.st('info', 'Open', P1) + sub('high priority'), 'Check Wed 17 Mar'],
          ['<a href="#/task-item">Request to an outside party</a>' + sub('you sent it 13 Mar'), U.st('waiting', null, P1) + sub('named party'), 'Review Sat 20 Mar'],
          ['Scope summary' + sub('no due date recorded'), U.st('unknown', 'No date', P1) + sub('cannot be overdue'), 'Set a date']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Done', { small: true }) + U.btn('Waiting', { small: true }) + U.btn('Cancel the item', { small: true }) + U.btn('Defer reminder', { small: true }) + U.btn('Set a date', { small: true }) + '</div>' +
          U.asof('Task list read 08:00, the next time at 22:00. What you complete there becomes done here with the next reading. One open item per obligation. All write-backs share one item. It becomes high priority when the oldest is more than 7 days old. Open an item for its states, its priority and the closed items.')) +
        U.sec('Days left', '<span>from 15 March</span>', U.hbars({ label: 'Days left to each watched date from 15 March 2027. ' + rows.map(function (r) { return r[0] + ' ' + r[3]; }).join(', ') + '.', max: 311, items: rows.map(function (r) { return { l: r[0], v: r[3], t: r[3] + ' d', c: r[3] <= 30 ? 'var(--s2)' : 'var(--s1)' }; }) }) +
          U.legend([['background: var(--s2)', 'Due within 30 days'], ['background: var(--s1)', 'Later']])) +
        U.sec('Dated items', '', U.tbl({ cls: 'tbl-last', caption: 'Watched dates', cols: [{ h: 'Item', w: 40 }, { h: 'Due', w: 22 }, { h: 'Days', w: 14, a: 'r' }, { h: 'Reminder', w: 24 }], rows: rows.map(function (r) { return [r[0] + sub(r[1]), r[2], num(String(r[3])), r[4]]; }) }) +
          U.asof('A date without a time passes at the end of that day. An item due within 30 days is always listed, whatever its reminder.')) +
        U.sec('A bill that changed', U.st('due', 'Up 13.7%', P1), U.bars({ label: 'Utility bill in Canadian dollars: March last year 101.25, last bill 104.10, this bill 118.40.', max: 140, items: [{ l: 'March 2026', v: 101.25, t: '101.25' }, { l: 'Last bill', v: 104.1, t: '104.10' }, { l: 'This bill', v: 118.4, t: '118.40' }] }) +
          U.tbl({ cls: 'tbl-last', caption: 'Utility bill compared', cols: [{ h: 'Against', w: 34 }, { h: 'Amount', w: 22, a: 'r' }, { h: 'Difference', w: 22, a: 'r' }, { h: 'Percent', w: 22, a: 'r' }], rows: [['Last bill', num('104.10'), num('+14.30'), num('+13.7%')], ['March 2026', num('101.25'), num('+17.15'), num('+16.9%')]] }) +
          U.asof('CAD. A change above 10% against the last bill is marked. A missing comparison is named, never guessed.')) +
        U.sec('An amount that waits', '<span>design reference</span>', '<p class="small">Two messages name an amount for the same bill, and the time of one of them is not known. <b>Aidar does not guess which one is newer.</b></p>' + U.tbl({ cls: 'tbl-last', caption: 'Two amounts of one bill', cols: [{ h: 'Message', w: 34 }, { h: 'Amount', w: 24, a: 'r' }, { h: 'Choose', w: 42 }], rows: [
          ['Bill for March' + sub('received Wed 10 Mar, 06:12'), num('118.40') + sub('CAD, holds now'), U.btn('Keep 118.40', { small: true })], ['Corrected bill' + sub('time not known'), num('112.90') + sub('CAD, waits'), U.btn('Use 112.90', { small: true })]
        ] }) + U.asof('It stands in Needs attention as “Choose the amount”. The due date and the reminder stay as they are until you choose.')) +
        U.sec('Planning checks', '', U.tbl({ cls: 'tbl-last', caption: 'Derived checks', cols: [{ h: 'Check', w: 34 }, { h: 'Basis', w: 40 }, { h: 'Result', w: 26 }], rows: [
          ['Passport for the trip', 'Back 10 Sep 2027. Six months more is 10 Mar 2028. Expiry 28 Feb 2028.', U.st('due', 'Too short', P1)], ['Contact not reached', 'Last exchange 5 Jan, every 90 days', 'Due 5 Apr'], ['Offer expiry', 'Verified expiry 1 Jul', 'Reminder 24 Jun']
        ] }) + '<p class="tiny muted" style="margin-top: 6px">A planning check. It is not a ruling on entry to a country.</p>') +
        U.sec('Vehicle care', '', U.tbl({ cls: 'tbl-last', caption: 'Maintenance items', cols: [{ h: 'Item', w: 38 }, { h: 'State', w: 30 }, { h: 'Basis', w: 32 }], rows: [['Oil service (invented)', U.st('info', 'Upcoming', P1), 'Estimate, 48,210 km on 5 Mar']] }) + U.asof('States: overdue, due, due soon, upcoming. An estimate says so.'))
    };
  };

  /* ---------- Activity and Run Log (REL-03, REL-05): Sat 13 Mar 2027 ---------- */
  S.activity = function () {
    var stt = { complete: ['ok', 'Complete'], partial: ['partial', 'Partial'], blocked: ['unavailable', 'Blocked'], failed: ['failed', 'Failed'] };
    var runs = [['Sat 13', 'partial', '2 write-backs pending'], ['Fri 12', 'complete', '13 of 13 items'], ['Thu 11', 'blocked', 'A required source could not be read'], ['Wed 10', 'failed', 'Stopped before core complete'], ['Tue 9', 'complete', '9 of 9 items'], ['Mon 8', 'complete', '11 of 11 items']];
    return {
      hdr: { title: 'Activity and Run Log', sub: 'Personal · Sat 13 Mar 2027 07:10', back: 'services' }, tab: 'home',
      body:
        U.chips(['Runs', 'Effects', 'Exceptions', 'Receipts', 'Audit'], 0) +
        U.sec('Morning runs this week', '<span>06:00 local</span>', U.stack([{ l: 'Complete', n: 3, c: 'var(--st-ok-fg)', icon: 'check' }, { l: 'Partial', n: 1, c: 'var(--st-due-fg)', icon: 'half' }, { l: 'Blocked', n: 1, c: 'var(--st-unavailable-fg)', icon: 'slash' }, { l: 'Failed', n: 1, c: 'var(--st-failed-fg)', icon: 'xoct' }], 'Six morning runs from 8 to 13 March: 3 complete, 1 partial, 1 blocked, 1 failed.') +
          U.tbl({ cls: 'tbl-last', caption: 'Morning runs', cols: [{ h: 'Day', w: 20 }, { h: 'End state', w: 30 }, { h: 'What happened', w: 50 }], rows: runs.map(function (r) { return [r[0], U.st(stt[r[1]][0], stt[r[1]][1], P1), r[2]]; }) }) +
          U.asof('All six started on schedule. A manual or test run is listed with that word and never counts as a scheduled one.')) +
        U.sec('Run of Sat 13 March', U.st('partial', 'Partial', P1), U.hbars({ label: 'Items by stage in the run of 13 March: discovered 13, read 13, eligible 10, written 10, verified 8, archived 8, completed 8.', max: 13, lw: 96, items: [['Discovered', 13], ['Read', 13], ['Eligible', 10], ['Written', 10], ['Verified', 8], ['Archived', 8], ['Completed', 8]].map(function (x) { return { l: x[0], v: x[1], t: String(x[1]) }; }) }) +
          '<dl class="kv" style="margin-top: 8px"><dt>Started, ended</dt><dd>06:00:02, 06:04:40</dd><dt>Markers</dt><dd>started, core complete, finished, ended</dd><dt>Period covered</dt><dd>Fri 12 Mar 06:00 to Sat 13 Mar 06:00</dd><dt>Not eligible</dt><dd>3 items, no action needed</dd><dt>Rule version</dt><dd>14, active since 1 Mar</dd><dt>Next step</dt><dd><a href="#/proposals">Approve the write-back list</a></dd></dl>') +
        U.sec('Can this run count as unattended?', '', '<div class="svc-h"><b>2</b> of <b>3</b> scheduled core passes in a row</div><p class="small muted" style="margin-top: 4px">Fri 12 and Sat 13 reached core complete on schedule. Aidar says “unattended” for a route only after three in a row. Manual and test runs never count.</p>') +
        U.sec('Effects on other systems', '', U.tbl({ cls: 'tbl-last', caption: 'Effects', cols: [{ h: 'Target', w: 34 }, { h: 'State', w: 30 }, { h: 'Evidence or next step', w: 36 }], rows: [
          ['Calendar entry', U.st('ok', null, P1), 'Read back at the provider'], ['Task', U.st('unknown', 'Uncertain', P1), 'Look first, then one retry. Never a second task.'], ['Copy of an original', U.st('pending', 'Prepared', P1), 'In the write-back list']
        ] })) +
        U.sec('Exceptions', '<span>2 open</span>', U.tbl({ cls: 'tbl-last', caption: 'Open exceptions', cols: [{ h: 'What', w: 36 }, { h: 'Seen', w: 26 }, { h: 'Next step', w: 38 }], rows: [
          ['Source not readable' + sub('1 mailbox'), '11 Mar' + sub('last 11 Mar'), 'Covered again by the run of 12 Mar. Confirm and close.'], ['Run without an end marker', '10 Mar' + sub('last 10 Mar'), 'Read the missed period again']
        ] }) + U.asof('An empty queue is no proof that nothing was missed. A gap stays open until its period is read.')) +
        U.sec('Written into your log by AI clients', '<span>last 7 days</span>', U.tbl({ cls: 'tbl-last', caption: 'Log entries that an AI client reported', cols: [{ h: 'Entry', w: 41 }, { h: 'Client', w: 24 }, { h: 'State', w: 35 }], rows: [
          ['Garage called about the tires' + sub('Fri 12 Mar, 14:20'), 'Assistant A', U.st('proposed', 'As reported', P1) + '<div class="rowx wrap" style="margin-top: 6px">' + U.btn('Withdraw', { small: true }) + '</div>'], ['Decided to renew the library card' + sub('Wed 10 Mar'), 'Assistant A', U.st('ok', 'Stated by you', P1) + sub('confirmed 11 Mar')]
        ] }) + U.asof('Entries stay when the access of a client ends. You can withdraw them here one by one.')) +
        U.sec('Audit', '', U.tbl({ cls: 'tbl-last', caption: 'Audit entries', cols: [{ h: 'Time', w: 18 }, { h: 'Who and what', w: 52 }, { h: 'Result', w: 30 }], rows: [
          [num('07:02'), 'You opened the Morning Brief', U.st('ok', 'Allowed', P1)], [num('06:58'), 'External AI client asked for a source outside its scope', U.st('unavailable', 'Refused', P1)]
        ] }) + '<p class="tiny muted" style="margin-top: 6px">The audit keeps who, what kind of action, when and the result. It holds no content and no values.</p>')
    };
  };

  /* ---------- Statistics (STAT): March 2027, FX-FINVEH and FX-MAIL ---------- */
  S.stats = function () {
    return {
      hdr: { title: 'Statistics', sub: 'Personal · March 2027, as of Wed 31 Mar', back: 'services' }, tab: 'home',
      body:
        U.seg(['Month', 'Week', 'Year'], 0) +
        U.chips(['Service: all', 'Source: all', 'Status: verified', 'Person: you'], -1) +
        U.figs([{ n: '67.66', l: 'vehicle cost, CAD' }, { n: '3,650', l: 'outstanding, CAD' }, { n: '54.0', l: 'km on record' }]) +
        U.sec('Vehicle running cost', '<span>CAD, paid and verified</span>', U.bars({ label: 'Vehicle running cost in March 2027, Canadian dollars: fuel 61.16, parking 6.50, total 67.66.', max: 80, items: [{ l: 'Fuel', v: 61.16, t: '61.16' }, { l: 'Parking', v: 6.5, t: '6.50' }, { l: 'Total', v: 67.66, t: '67.66' }] }) +
          U.tbl({ cls: 'tbl-last', caption: 'Rows in the vehicle total', cols: [{ h: 'Row', w: 32 }, { h: 'Date', w: 17 }, { h: 'Tax', w: 29, a: 'r' }, { h: 'Amount', w: 22, a: 'r' }], rows: [['Fuel receipt' + sub('40.000 L at 1.559'), '5 Mar', num('7.04'), num('61.16')], ['Parking', '3 Mar', U.st('unknown', null, P1), num('6.50')]], foot: ['Total, 2 rows', '', '7.04 known', '67.66'] }) +
          U.asof('The total and its rows come from one query. Unknown tax stays unknown.')) +
        U.sec('Seen, but not counted', '', U.tbl({ cls: 'tbl-last', caption: 'Rows not counted as expense', cols: [{ h: 'Row', w: 36 }, { h: 'Amount', w: 22, a: 'r' }, { h: 'Why not', w: 42 }], rows: [
          ['Wallet top-up', num('20.00'), 'A transfer'], ['Fuel hold', num('100.00'), 'Released by the receipt'], ['Card annual fee', num('0.00'), '139.00 charged and rebated, linked'], ['Repair quote', num('480.00'), 'Not accepted, not paid'], ['Car wash', num('18.00'), 'Payment evidence not verified']
        ] })) +
        U.sec('Invoice outstanding', '<span>CAD</span>', U.stack([{ l: 'Received', n: 2000, c: 'var(--s3)' }, { l: 'Outstanding', n: 3650, c: 'var(--s2)' }], 'Invoice of 5,650.00 Canadian dollars: 2,000.00 received, 3,650.00 outstanding.') + '<p class="small muted" style="margin-top: 4px">Invoice total 5,650.00 with tax 650.00. Partial receipt 1 Mar.</p>') +
        U.sec('Distance by purpose', '<span>km</span>', U.stack([{ l: 'Business, documented', n: 24, c: 'var(--s1)' }, { l: 'Commuting', n: 18, c: 'var(--s3)' }, { l: 'Candidate, no purpose', n: 12, c: 'var(--st-unknown-fg)' }], 'Distance of 54.0 kilometres: 24.0 business with a documented purpose, 18.0 commuting, 12.0 candidate without a purpose.') + U.asof('Latest reliable odometer 48,210 km on 5 Mar. A candidate is not business until you give its purpose.')) +
        U.sec('Mail of Sat 13 March', '<span>13 items</span>', U.hbars({ label: 'Thirteen mail items of 13 March by outcome: filed record 5, open item 3, no action 3, event entry 2.', max: 5, lw: 96, items: [{ l: 'Filed record', v: 5, t: '5' }, { l: 'Open item', v: 3, t: '3' }, { l: 'No action', v: 3, t: '3' }, { l: 'Event entry', v: 2, t: '2' }] })) +
        U.sec('Compared with February', U.st('unknown', 'Not comparable', P1), U.tbl({ cls: 'tbl-last', caption: 'March against February', cols: [{ h: 'Measure', w: 40 }, { h: 'February', w: 30 }, { h: 'March', w: 30, a: 'r' }], rows: [['Vehicle cost, CAD', mut('Not verified'), num('67.66')], ['Documented business km', mut('Not verified'), num('24.0')]] }) + '<p class="small muted" style="margin-top: 6px">February has no verified rows. Aidar shows a table without a chart and no percentage.</p>') +
        U.sec('Reviews and summaries', '', U.tbl({ cls: 'tbl-last', caption: 'Periodic reviews', cols: [{ h: 'Review', w: 38 }, { h: 'When', w: 32 }, { h: 'Last, next', w: 30 }], rows: [
          ['Weekly review', 'Every Sunday', '28 Mar' + sub('next 4 Apr')], ['Weekly summary', 'Monday to Sunday', '22 to 28 Mar'], ['Monthly review', 'First Sunday', '7 Mar' + sub('next 4 Apr')], ['Monthly summary', 'Calendar month', 'February' + sub('March after it ends')], ['Missing tax slips', 'First Sunday of March', '7 Mar'], ['Year end', 'First Sunday of January', '3 Jan']
        ] }) + U.asof('A summary cites the daily originals and never changes them. Currencies and units are never mixed.'))
    };
  };

  /* ---------- Rules and approvals (RULE, COST-05): Sat 13 Mar 2027 ---------- */
  S.rules = function () {
    return {
      hdr: { title: 'Rules and approvals', sub: 'Personal · rule version 14 · Sat 13 Mar 2027', back: 'services' }, tab: 'home',
      body:
        U.chips(['Live rules', 'Facts', 'Paused', 'Capabilities'], 0) +
        U.sec('Decisions that wait for you', '<span>1 open</span>', '<div class="svc-h">Activate the proposed rule “weekly receipt check” (invented)?</div><p class="small muted" style="margin-top: 4px">Until you decide, it has no effect.</p><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Activate', { small: true, kind: 'primary' }) + U.btn('Reject', { small: true }) + U.btn('Read the rule', { small: true }) + '</div>') +
        U.sec('Live rules', '', U.tbl({ cls: 'tbl-last', caption: 'Live rules', cols: [{ h: 'Rule', w: 38 }, { h: 'Status', w: 26 }, { h: 'Approved by you, source', w: 36 }], rows: [
          ['Standing instruction (invented)' + sub('rule, every run'), U.st('ok', 'Active', P1), '1 Mar 2027' + sub('your message')],
          ['Product B limit' + sub('monitor, 06:00 daily'), U.st('ok', 'Active', P1), '1 Mar 2027' + sub('issuer’s terms')],
          ['Weekly receipt check' + sub('rule, Sundays'), U.st('proposed', null, P1), 'Not approved' + sub('no effect')],
          ['Candidate function (invented)' + sub('rule'), U.st('unavailable', 'Paused', P1), 'Candidate only' + sub('waits for your decision')],
          ['Old file-name rule (invented)' + sub('rule, version 3'), U.st('unavailable', 'Ended', P1) + sub('Mon 1 Mar'), '8 Feb 2027' + sub('ended by you. It cannot be started again.')]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Change', { small: true }) + U.btn('Pause', { small: true }) + U.btn('End', { small: true }) + '</div>' + U.asof('Each rule keeps its number, scope, revisions and the rule that replaced it. A paused rule can be started again. An ended one cannot. You write a new one.')) +
        U.sec('Write a new rule', '', '<div class="field" style="min-height: 66px; align-items: flex-start; padding-top: 10px"><span>From now on, put the amount first when you tell me about a bill.</span></div><p class="tiny muted" style="margin-top: 4px">64 of 500 characters</p><h3>Applies to</h3>' + U.seg(['Everything', 'One service', 'One source'], 0) +
          '<dl class="kv" style="margin-top: 10px"><dt>About someone’s health</dt><dd>No</dd><dt>After you save</dt><dd>Proposed. No effect yet.</dd></dl><div class="rowx" style="margin-top: 8px"><button type="button" role="switch" aria-checked="false" aria-label="Make this rule active as well" class="chip">Off</button><span class="small grow">Make this rule active as well. Your assistants then follow it.</span></div>' +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Save the rule', { small: true, kind: 'primary' }) + U.btn('Cancel', { small: true, kind: 'quiet' }) + '</div>' +
          U.asof('A rule says how you want the work done. It never gives an assistant a right, approves nothing and switches no check off. The same rule said in an AI client waits under <a href="#/said">Said in an AI client</a>.')) +
        U.sec('Change the words of a rule', '<span>Standing instruction</span>', U.tbl({ cls: 'tbl-last', caption: 'Words of a rule, now and new', cols: [{ h: 'Version', w: 30 }, { h: 'Words, in full', w: 70 }], rows: [
          ['Now, version 2', '“Put bills before invoices in the brief.”'], ['New, version 3', '“Put bills before invoices in the brief, <b>and leave out bills that are paid</b>.”']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Save as version 3', { small: true, kind: 'primary' }) + U.btn('Cancel', { small: true, kind: 'quiet' }) + '</div>' + U.asof('The rule stays active, and the new words apply from then on. A change that you asked for in a chat waits under <a href="#/said-change">Changes you asked for</a>.')) +
        U.sec('Who can do what with a rule', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Who may write and activate a rule', cols: [{ h: 'Rule', w: 34 }, { h: 'Written by', w: 32 }, { h: 'Made active by', w: 34 }], rows: [
          ['Of the workspace', 'Every member', 'The owner'], ['About one person’s health', 'Who may read and add for that person', 'The same people' + sub('It stands in the Health tab of this page.')], ['Needs a function that Aidar does not have', 'Every member', U.st('proposed', 'Stays proposed', P1) + sub('Also after the owner accepted it.')]
        ] })) +
        U.sec('Change a monitor limit', '<span>Product B</span>', U.tbl({ cls: 'tbl-last', caption: 'Monitor rule, now and new', cols: [{ h: 'Field', w: 34 }, { h: 'Now', w: 30 }, { h: 'New', w: 36 }], rows: [
          ['Side', 'Lower', 'Lower'], ['Limit', num('70.00') + sub('points'), num('70.00') + sub('points')], ['Close band', num('5.00') + sub('points'), '<b class="num">4.00</b>' + sub('points')], ['Source of the limit', 'Issuer’s terms', 'Issuer’s terms'], ['You checked the source', '1 Mar 2027', '13 Mar 2027']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Save as version 15', { small: true, kind: 'primary' }) + U.btn('Cancel', { small: true, kind: 'quiet' }) + '</div>' +
          '<p class="tiny muted" style="margin-top: 4px">Without the day of your check the limit is saved as not verified, and the monitor says “Unknown”. It applies from the next edition, Sun 14 Mar 06:00. Earlier editions keep their result. The limit and the band need the unit of the value. Leave the band empty to switch the close check off.</p>') +
        U.sec('Facts Aidar learned from your answers', '', U.tbl({ cls: 'tbl-last', caption: 'Reference facts', cols: [{ h: 'Fact', w: 40 }, { h: 'Your answer', w: 34 }, { h: 'Learned', w: 26 }], rows: [
          ['Primary calendar', 'Calendar • Personal', '8 Feb 2027'], ['File name of a receipt', U.st('pending', 'Asked today', P1), dash]
        ] }) + U.asof('At most one question is open at a time.')) +
        U.sec('Paused functions', '', U.tbl({ cls: 'tbl-last', caption: 'Paused functions', cols: [{ h: 'Function', w: 32 }, { h: 'Why', w: 36 }, { h: 'What would start it', w: 32 }], rows: [
          ['Financial handoff', 'Waits for an approved route' + sub('since 1 Mar 2027'), 'Your approval of the route'], ['Candidate function', 'Exists only in a candidate release', 'Your live-rule decision']
        ] }) + '<p class="tiny muted" style="margin-top: 6px">A paused function stays visible with its reason. It never runs by itself.</p>') +
        U.sec('What each connection can do', '', U.tbl({ cls: 'tbl-last', caption: 'Capability register', cols: [{ h: 'Provider', w: 28 }, { h: 'Mode', w: 36 }, { h: 'State, tested', w: 36 }], rows: [
          ['Gmail', 'Push only, no history' + sub('all markets'), U.st('partial', 'Limited', P1) + sub('test not run')], ['Outlook', '15 checks a day' + sub('all markets'), U.st('partial', 'Limited', P1) + sub('test not run')], ['Apple Health', 'Scheduled Shortcut' + sub('iPhone only'), U.st('partial', 'Limited', P1) + sub('test not run')], ['Granola', 'On demand' + sub('30 days in this plan'), U.st('partial', 'Limited', P1) + sub('test not run')]
        ] }) + U.asof('Extra cost of each line: 0. A line is called tested only after its own real test.'))
    };
  };

  /* ---------- Settings (PUB, VIS-01, WID-02) ---------- */
  S.settings = function (ctx) {
    var first = !!A.scen(ctx).first;
    var opt = function (label, value, list, on) { return '<h3>' + label + '</h3>' + (list ? U.seg(list, on) : '<div class="field"><span>' + value + '</span>' + U.ico('chevd', 14) + '</div>'); };
    var iSel = { classical: 0, grace: 1, winter: 2 }[ctx.theme] || 0, dSel = { compact: 0, standard: 1, comfortable: 2 }[ctx.density];
    return {
      hdr: { title: 'Settings', sub: 'Your account · this iPhone', back: 'services' }, tab: 'home',
      body:
        U.sec('Appearance and language', '', opt('Language', '', ['English', '简体中文'], ctx.lang === 'zh' ? 1 : 0) + opt('Theme', '', ['Heritage', 'Grace', 'Winter'], iSel) + opt('Density', '', ['Compact', 'Standard', 'Comfort'], dSel == null ? 1 : dSel) + opt('Time zone', 'America/Toronto') +
          U.asof('Saved at once for this kind of device. A new time zone never makes a second brief and never moves an all-day date.')) +
        U.sec('Cards on Today', U.btn('Reset', { small: true, kind: 'quiet' }), U.tbl({ cls: 'tbl-last', caption: 'Order and visibility of the cards on Today', cols: [{ h: 'Card', w: 46 }, { h: 'Shown', w: 26 }, { h: 'Move', w: 28, a: 'r' }], rows: [['What changed', 1], ['Morning Brief', 1], ['Agenda', 1], ['Tasks and deadlines', 1], ['News, FX and monitors', 0]].map(function (r) { return [r[0], U.st(r[1] ? 'ok' : 'unavailable', r[1] ? 'Shown' : 'Hidden', P1), U.btn('Move', { small: true, kind: 'quiet', aria: 'Move up, move down or hide: ' + r[0] })]; }) }) +
          '<p class="tiny muted" style="margin-top: 6px">Always shown, in this order: urgent notice, offline notice, coverage, overdue warning, the first decision. They cannot be moved down or hidden.</p>') +
        U.sec('Connections and privacy', U.more('Sources', '#/sources'), U.tbl({ cls: 'tbl-last', caption: 'Connections and what they give', cols: [{ h: 'Connection', w: 32 }, { h: 'Used for', w: 34 }, { h: 'Last update', w: 34 }], rows: first ? [['None yet', 'Nothing is read', 'You can use Aidar without one']] : [
          ['Mail, 2', 'Items and dates', 'Today 07:05'], ['Calendar, 1', 'Agenda', 'Today 07:05'], ['Drives, 3', 'Links and facts', U.st('partial', '1 missing', P1)], ['Meeting notes, 1', 'Claims you review', 'Thu 11 Feb'], ['Apple Health, 1', 'Health only', 'Today 06:31']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('External AI clients', { small: true, href: '#/sources' }) + U.btn('Who opened what', { small: true, href: '#/activity' }) + '</div>') +
        U.sec('Home Screen widget', first ? U.st('unknown', 'Not set up', P1) : U.st('ok', 'Allowed', P1), '<dl class="kv"><dt>May show</dt><dd>Five counts, the next time, the verified time</dd><dt>Health count</dt><dd>Off</dd><dt>Granted</dt><dd>' + (first ? 'Not granted' : 'Mon 8 Feb 2027, this iPhone') + '</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + (first ? U.btn('Set up the widget', { small: true, href: '#/widget' }) : U.btn('Remove the widget’s access', { small: true })) + '</div>') +
        U.sec('Without a connection', '', '<p class="small">While Aidar is open it keeps the last verified Today screen in memory and shows its time. Nothing is stored on this device. If you close Aidar and open it again without a connection, Today has no copy to show.</p>') +
        U.sec('Your data', '', U.tbl({ cls: 'tbl-last', caption: 'Export, retention, notes and closing the account', cols: [{ h: 'Action', w: 30 }, { h: 'What happens', w: 44 }, { h: 'State', w: 26 }], rows: [
          ['Export', 'A file with your records, links and history, made on this device. Aidar keeps no copy.', 'Not requested'], ['Notes for reading', 'Linked notes, a derived copy', first ? 'Off' : 'Built today 06:10' + sub('8 kinds')], ['Correct', 'Open the record and choose Correct. The earlier version stays in its history.', 'Any time'], ['Retention', 'Look at what is kept and for how long', 'Review 1 Feb 2028'], ['Close account', 'Aidar deletes what it holds, after 14 days in which you can cancel. Originals, mail and calendars stay with their providers.', 'Asks twice']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Export', { small: true }) + U.btn('Retention', { small: true }) + U.btn('Close account', { small: true, kind: 'quiet' }) + '</div>' +
          U.asof('Closing your account never deletes a shared record of another member. Aidar lists what it will remove before you confirm.')) +
        '<div class="rowx">' + U.btn('Sign out') + '<span class="tiny muted grow">Clears every private view on this device.</span></div>'
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
