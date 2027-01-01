/* Aidar UX mockups - app shell, Home (Today) and the everyday work and life screens. Synthetic data only. */
(function (A) {
  var U = A.ui, D = A.data, T = A.T;
  var S = (A.screens = A.screens || {});
  var e = U.esc, sub = function (t) { return '<span class="cell-s">' + t + '</span>'; };

  /* ---------- small builders shared by all screen files ---------- */
  U.li = function (o) {
    return '<a class="li' + (o.first ? ' li-first' : '') + '" href="#/' + (o.href || 'home') + '"' + (o.center ? ' style="align-items: center"' : '') + '>' +
      (o.n != null ? '<span class="li-n">' + o.n + '</span>' : '') + (o.icon ? '<span class="li-i">' + U.ico(o.icon, 18) + '</span>' : '') +
      '<span class="li-b"><span class="li-t" style="display: block">' + o.t + (o.tag ? ' <span class="tag">' + o.tag + '</span>' : '') + '</span>' +
      (o.s ? '<span class="li-s" style="display: block">' + o.s + '</span>' : '') + (o.x || '') + '</span>' +
      (o.r ? '<span class="li-r">' + o.r + '</span>' : '<span class="li-c">' + U.ico(o.ext ? 'ext' : 'chev', 16) + '</span>') + '</a>';
  };
  U.list = function (rows) { return '<section class="panel" style="padding-top: 2px; padding-bottom: 2px">' + rows.map(function (r, i) { r.first = i === 0; return U.li(r); }).join('') + '</section>'; };
  U.figs = function (items, cols) {
    return '<div class="figs' + (cols === 2 ? ' figs2' : '') + '"' + (cols > 3 ? ' style="grid-template-columns: repeat(' + cols + ', minmax(0, 1fr)); gap: 4px"' : '') + '>' + items.map(function (f) {
      var inner = '<div class="fig"' + (f.c || f.sz ? ' style="' + (f.c ? 'color: ' + f.c + ';' : '') + (f.sz ? ' font-size: ' + f.sz + 'px' : '') + '"' : '') + '>' + f.n + '</div><div class="fig-l">' + f.l + '</div>';
      return f.href ? '<a class="figc" href="#/' + f.href + '">' + inner + '</a>' : '<div class="figc">' + inner + '</div>';
    }).join('') + '</div>';
  };
  U.legend = function (items) { return '<ul class="legend">' + items.map(function (i) { return '<li>' + (i[0].charAt(0) === '<' ? i[0] : '<span class="sw" style="' + i[0] + '"></span>') + i[1] + '</li>'; }).join('') + '</ul>'; };
  var num = function (s) { return '<span class="num">' + s + '</span>'; };
  U.num = num;

  var BASE = { feb12: [2027, 1, 12], feb13: [2027, 1, 13], feb14: [2027, 1, 14], apr12: [2027, 3, 12], first: [2027, 1, 12] };
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* A date n days after the scenario's local date, so service rows stay consistent in every scenario. */
  function dplus(sc, n) {
    var b = BASE[sc.day] || BASE.feb12, d = new Date(Date.UTC(b[0], b[1], b[2] + n));
    return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
  }
  function scen(ctx) { return D.scenarios[ctx.scenario] || D.scenarios.seeded; }
  A.scen = scen;

  /* ---------- shell ---------- */
  var TABS = [['home', 'Today', 'sun'], ['agenda', 'Agenda', 'cal'], ['knowledge', 'Knowledge', 'book'], ['health', 'Health', 'heart'], ['inbox', 'Inbox', 'inbox']];

  A.styleVars = function (ctx) {
    var v = A.tokenVars(ctx.theme, ctx.density);
    /* font stacks carry double quotes; the result goes into a style="..." attribute */
    return Object.keys(v).map(function (k) { return k + ': ' + String(v[k]).replace(/"/g, "'"); }).join('; ');
  };

  function tabbar(ctx, active, flat) {
    return '<nav class="tabbar' + (flat ? ' tabbar-flat' : '') + '" aria-label="Main">' + TABS.map(function (t) {
      var on = t[0] === active;
      return '<a class="tab' + (on ? ' on' : '') + '" href="#/' + t[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + (on ? '<span class="tab-ind"></span>' : '') + U.ico(t[2], 22) + '<span>' + e(T(ctx, t[1])) + '</span></a>';
    }).join('') + '</nav>';
  }

  /* Two short lines under the date: local time, zone and last verified refresh; then source coverage. */
  function whenSub(ctx, sc) {
    var v = T(ctx, sc.verified).split(' · ');
    return '<div class="hdr-sub">' + sc.time + ' ' + sc.zone + (v.length > 1 ? ' · ' + e(v[0]) : '') + '</div><div class="hdr-sub">' + e(v.length > 1 ? v.slice(1).join(' · ') : v[0]) + '</div>';
  }
  A.whenSub = whenSub;

  function homeHdr(ctx, flat) {
    var sc = scen(ctx), first = sc.person.split(' ')[0];
    return '<header class="hdr' + (flat ? ' hdr-flat' : '') + '">' + U.art(ctx.theme) +
      '<div class="hdr-row"><a class="mark" href="#/services" aria-label="' + e(T(ctx, 'Menu and all services')) + '">' + U.mark(34) + '</a>' +
      '<div class="hdr-when"><div class="hdr-date">' + e(T(ctx, sc.date)) + '</div>' + whenSub(ctx, sc) + '</div>' +
      '<a class="scope" role="button" href="#/account" style="display: block; text-decoration: none" aria-haspopup="dialog" aria-label="' + e(sc.person) + ', ' + sc.scope + ' scope. Account, scope and sign out."><span class="scope-chip"><span>' + e(first) + '<small>' + e(T(ctx, sc.scope)) + '</small></span>' + U.ico('chevd', 14) + '</span></a></div>' +
      '<div class="hdr-row"><a class="search" href="#/search" role="search">' + U.ico('search', 18) + '<span>' + e(T(ctx, 'Search all records')) + '</span></a>' +
      '<a class="ai" href="#/home" aria-label="Open ChatGPT (Dot). Opens the app only; nothing from Aidar is sent.">Dot</a>' +
      '<a class="ai" href="#/home" aria-label="Open Claude (Duet). Opens the app only; nothing from Aidar is sent.">Duet</a></div></header>';
  }

  function subHdr(ctx, h, flat) {
    return '<header class="hdr' + (flat ? ' hdr-flat' : '') + '">' + U.art(ctx.theme) + '<div class="hdr-row">' +
      '<a class="hbtn" href="#/' + (h.back || 'home') + '" aria-label="Back">' + U.ico('back', 22) + '</a>' +
      '<h1 class="hdr-title">' + e(h.title) + (h.sub ? '<small>' + e(h.sub) + '</small>' : '') + '</h1>' +
      (h.right || '') + '<a class="hbtn" href="#/search" aria-label="Search">' + U.ico('search', 20) + '</a></div></header>';
  }

  /* opts.full: content is not clipped (long artboards); opts.flat: no safe areas (browser fallback, tablet, desktop). */
  A.shell = function (ctx, opts) {
    opts = opts || {};
    var sc = A.screenFor ? A.screenFor(ctx) : (S[ctx.screen] || S.home)(ctx);
    var head = sc.hdr === 'home' ? homeHdr(ctx, opts.flat) : subHdr(ctx, sc.hdr, opts.flat);
    return '<div class="app" data-theme="' + ctx.theme + '" data-density="' + ctx.density + '" lang="' + (ctx.lang === 'zh' ? 'zh-Hans' : 'en') + '" style="' + A.styleVars(ctx) + (opts.full ? '; height: auto; overflow: visible' : '') + '">' +
      head + '<main class="main' + (opts.full ? ' main-full' : '') + '">' + sc.body + '</main>' +
      (sc.sheet ? '<div class="scrim"></div><div class="sheet" role="dialog" aria-label="' + e(sc.sheetLabel || 'Evidence') + '"><div class="grab"></div>' + sc.sheet + '</div>' : '') +
      tabbar(ctx, sc.tab || 'home', opts.flat) + '</div>';
  };

  /* ---------- Home: first viewport ---------- */
  function counterCell(ctx, c, i, sc) {
    var cls = 'cnt' + (i % 4 === 3 ? ' cnt-last' : '') + (i >= 4 ? ' cnt-bot' : ''), n, color = 'var(--ink)', glyph = '', said;
    if (sc.first) { n = '–'; glyph = U.ico('unknown', 14); color = 'var(--ink2)'; said = 'unknown, no source connected'; }
    else {
      n = sc.counts[c.k];
      if (n === 0) color = 'var(--ink2)';
      else if (c.st) { color = 'var(--st-' + c.st + '-fg)'; glyph = U.ico(A.tokens.status[c.st].icon, 14); }
      else if (c.icon) glyph = U.ico(c.icon, 14);
      if (sc.stale) { glyph = U.ico('stale', 14); color = 'var(--ink2)'; }
      said = n + (sc.stale ? ', stale copy' : n === 0 ? (sc.cov ? ' known, one source is disconnected' : ', verified') : '');
    }
    return '<a class="' + cls + '" href="#/attention" aria-label="' + e(c.l) + ': ' + said + '. Opens the matching list.">' +
      '<span class="cnt-n" style="color: ' + color + '">' + glyph + '<span>' + n + '</span></span><span class="cnt-l">' + e(T(ctx, c.l)) + '</span></a>';
  }

  function attention(ctx, sc) {
    var n = sc.first ? '–' : String(sc.total), sub;
    if (sc.first) sub = U.ico('unknown', 12) + ' <span>' + e(T(ctx, 'Counts appear after you connect a source.')) + '</span>';
    else sub = (sc.totalSt ? U.ico(A.tokens.status[sc.totalSt].icon, 12) + ' ' : '') + '<span>' + e(T(ctx, sc.sub)) + '</span>';
    return '<section class="panel att" aria-label="Attention counts">' +
      '<a class="att-h" href="#/attention"><span class="att-n" style="color: ' + (sc.first || sc.quiet || sc.stale ? 'var(--ink2)' : 'var(--ink)') + '">' + n + '</span>' +
      '<span class="att-t"><span class="att-t1">' + e(T(ctx, sc.quiet ? 'Nothing needs attention' : 'Needs attention')) + '</span><span class="att-t2 rowx" style="gap: 4px">' + sub + '</span></span>' +
      '<span class="li-c">' + U.ico('chev', 18) + '</span></a>' +
      '<div class="att-grid">' + D.counterDefs.map(function (c, i) { return counterCell(ctx, c, i, sc); }).join('') + '</div></section>';
  }

  function decision(ctx, sc) {
    var l = sc.lead;
    if (sc.first) {
      return '<section class="panel dec" aria-label="Get started"><h2 class="dec-t">Connect your first source</h2>' +
        '<p class="dec-l">Aidar shows what is due, who is waiting and what changed once it can read a source you choose. Nothing is read until you pick the account and the folders.</p>' +
        '<div class="dec-a">' + U.btn('Choose sources', { kind: 'primary', href: '#/sources' }) + U.btn('Add a record', { href: '#/inbox', icon: 'plus' }) + '</div></section>';
    }
    if (sc.quiet) {
      return '<section class="panel dec" aria-label="First decision"><div class="dec-top">' + U.st('ok', 'Verified quiet day') + '</div><h2 class="dec-t">No decision is waiting</h2>' +
        '<p class="dec-l">Every source answered at 07:55 and nothing is due, overdue, waiting for review or awaiting your approval. This is a quiet day, not a gap in coverage.</p>' +
        '<div class="dec-a">' + U.btn('Open the 06:00 brief', { href: '#/brief' }) + U.more('Next 7 days', '#/agenda') + '</div></section>';
    }
    return '<section class="panel dec" aria-label="First decision">' +
      '<div class="dec-top"><span class="li-n">' + (l.n || 1) + '</span>' + U.st(l.st, T(ctx, l.chip)) +
      '<a class="dec-ev" href="#/evidence" aria-label="Evidence, ' + l.ev + ' sources"><span>' + e(T(ctx, 'Evidence')) + ' ' + l.ev + '</span>' + U.ico('chev', 14) + '</a></div>' +
      '<h2 class="dec-t">' + e(T(ctx, l.title)) + ' <span class="tag">' + e(T(ctx, l.tag)) + '</span></h2>' +
      '<p class="dec-l"><b>' + e(T(ctx, 'Why now')) + '</b> ' + e(T(ctx, l.why)) + '</p>' +
      '<p class="dec-l"><b>' + e(T(ctx, 'Next')) + '</b> ' + e(T(ctx, l.next)) + '</p>' +
      '<div class="dec-a">' + U.btn(T(ctx, sc.stale ? 'Open' : l.primary), { kind: 'primary', href: '#/' + (l.href || 'agenda') }) +
      U.btn(T(ctx, l.secondary), sc.stale ? { disabled: true, aria: l.secondary + ' is unavailable while offline' } : {}) + '</div></section>';
  }

  function nextAppt(ctx, sc) {
    var a = sc.appt;
    if (!a) return '';
    return '<section class="panel nxt" aria-label="Next appointment"><span class="nxt-time num">' + a.time + '<span class="tag">' + e(T(ctx, a.tag)) + '</span></span>' +
      '<a class="nxt-b" href="#/agenda" style="text-decoration: none; color: inherit"><span class="nxt-t" style="display: block">' + e(T(ctx, a.title)) + '</span>' +
      '<span class="nxt-s rowx" style="gap: 4px; align-items: flex-start; color: var(--st-' + a.st + '-fg)">' + U.ico(a.icon, 13) + '<span>' + e(T(ctx, a.note)) + '</span></span></a>' +
      (a.prepare ? U.btn(T(ctx, 'Prepare'), { small: true, href: '#/meeting', aria: 'Prepare meeting: open the Meeting Brief for this occurrence' }) : '<span class="li-c">' + U.ico('chev', 18) + '</span>') + '</section>';
  }

  function nextActions(ctx, sc) {
    if (!sc.actions) return '';
    return '<section class="panel tight" style="padding-top: 2px; padding-bottom: 2px" aria-label="Next actions">' + sc.actions.map(function (a, i) {
      return U.li({ first: i === 0, href: a.href, n: a.n, t: e(T(ctx, a.title)), tag: a.tag ? e(T(ctx, a.tag)) : '', s: e(T(ctx, a.sub)), r: '<span style="color: ' + a.color + '">' + U.ico(a.icon, 18) + '</span>' });
    }).join('') + '</section>';
  }

  /* ---------- Home: the rest of the scroll ---------- */
  function changed(ctx, sc) {
    if (sc.first) return '';
    if (!sc.changes) return U.sec(T(ctx, 'What changed'), '', '<p class="small muted">No verified change since the 06:00 brief. Last check 07:55.</p>');
    var rows = sc.changes.map(function (c) { return [num(c[0]), e(c[1]) + '<span class="cell-s">' + e(c[3]) + '</span>', e(c[2])]; });
    return U.sec(e(T(ctx, sc.changesTitle)), '', U.seg(sc.changesSeg, 0) +
      '<div style="margin-top: 8px">' + U.tbl({ cls: 'tbl-last', caption: sc.changesTitle, cols: [{ h: 'When', w: 19 }, { h: 'Change', w: 50 }, { h: 'Next action', w: 31 }], rows: rows, rowHead: false }) + '</div>' +
      U.asof(e(sc.changesAsof)), { id: 'changed' });
  }

  function briefSec(ctx, sc) {
    return U.sec('Morning Brief', U.st('ok', 'Frozen 06:00', { plain: true }),
      '<p class="small">' + e(sc.brief || 'Nothing is due, overdue or waiting for you today. One event at 15:00.') + '</p>' +
      '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open all 12 sections', { small: true, href: '#/brief' }) + U.more('Delivery and Watch', '#/brief') + '</div>' +
      U.asof(e(sc.briefAsof || 'Local edition for today. Later changes appear only in the live view.')));
  }

  function agendaSec(ctx, sc) {
    if (!sc.events) return '';
    var prop = sc.events.some(function (x) { return x.proposed; });
    return U.sec('Agenda', U.more('Open agenda', '#/agenda'),
      U.dayStrip({ label: sc.agendaLabel, from: 6, to: 20, now: sc.now, nowLabel: sc.time, events: sc.events, clash: sc.clash }) +
      U.legend([['background: var(--brand)', 'Confirmed'], sc.clash ? ['border: 2px solid var(--st-due-fg)', 'Overlap'] : ['background: var(--line2)', 'Elapsed']].concat(prop ? [['border: 1.500px dashed var(--st-approval-fg)', 'Proposed, not written']] : [])) +
      '<h3>Next seven days · confirmed events per day</h3>' +
      U.figs(sc.week.map(function (d) { return { n: d[1], l: d[0], sz: 18, c: d[1] ? '' : 'var(--ink2)' }; }), 7) +
      U.asof('Calendar snapshot read by the calendar operator. Aidar never writes to the calendar directly.'));
  }

  function tasksSec(ctx, sc) {
    var band = [], i, c = sc.counts;
    for (i = 0; i < c.overdue; i++) band.push({ d: 0, k: 'overdue' });
    for (i = 0; i < c.due; i++) band.push({ d: 0.6, k: 'due', row: i % 2 });
    band = band.concat([{ d: 3 }, { d: 6 }, { d: 10 }, { d: 18 }, { d: 18, row: 1 }, { d: 26 }]);
    return U.sec('Tasks and deadlines', U.more('Open tasks', '#/tasks'),
      U.stack([{ l: 'Completed', n: 6, c: 'var(--st-ok-fg)', icon: 'check' }, { l: 'Pending', n: 4, c: 'var(--brand)' }, { l: 'Waiting', n: c.waiting, c: 'var(--st-waiting-fg)', icon: 'hourglass' }, { l: 'Blocked', n: 1, c: 'var(--st-unknown-fg)', icon: 'slash' }, { l: 'Overdue', n: c.overdue, c: 'var(--st-overdue-fg)', icon: 'tri' }], 'Task progress this week: 6 completed, 4 pending, ' + c.waiting + ' waiting, 1 blocked, ' + c.overdue + ' overdue') +
      '<h3>Deadlines in the next 30 days · ' + band.length + ' obligations</h3>' +
      U.band(band, band.length + ' obligations in the next 30 days: ' + c.overdue + ' overdue, ' + c.due + ' due today, 6 later') +
      U.legend([[U.ico('tri', 12), 'Overdue ' + c.overdue], ['background: var(--st-due-fg); border-radius: 5px', 'Due today ' + c.due], ['background: var(--brand); border-radius: 5px', 'Later 6']]) +
      '<p class="small" style="margin-top: 6px"><b>1 open obligation has no date.</b> It is listed under open items, never under due today.</p>' +
      U.asof('Todoist • Personal and the date register. Overlapping buckets are kept in the list view.'));
  }

  function mailSec(ctx, sc) {
    var gap = !!(sc.cov && sc.cov.kind === 'unavailable'), vt = (sc.verified.match(/\d\d:\d\d/) || ['06:00'])[0], ok = U.st('ok', 'OK', { plain: true }), apr = sc.day === 'apr12';
    var thr = '<span class="cell-s">through ' + vt + '</span>';
    return U.sec('Mail and intake', U.more('Sources', '#/sources'),
      U.figs([{ n: apr ? 18 : 11, l: 'messages reviewed' }, { n: apr ? 6 : 2, l: 'Daily Log entries' }, { n: (gap ? 8 : 9) + '<small> of 9</small>', l: 'sources verified' }]) +
      '<div style="margin-top: 8px">' + U.tbl({ cls: 'tbl-last', caption: 'Intake coverage by source', cols: [{ h: 'Source', w: 46 }, { h: 'Read policy', w: 30 }, { h: 'State', w: 24 }], rows: [
        ['Gmail • Personal', 'New mail only', ok + thr],
        ['Outlook • Personal', 'Hourly, 08:00 to 22:00', ok + thr],
        ['Outlook calendar • Personal primary', 'Operator snapshots', ok + thr],
        ['Google Drive • Household', 'Selected folders', gap ? U.st('unavailable', 'Off', { plain: true }) + '<span class="cell-s">since Wed 21:00</span>' : ok + thr],
        ['OneDrive • Personal', 'Selected folders, read-only', ok + thr]
      ] }) + '</div>' + '<div class="rowx wrap" style="margin-top: 8px">' + U.more('Mail read on request', '#/mail-read') + '</div>' + U.asof((gap ? 'Full coverage through ' + vt + ' except Google Drive • Household.' : 'Full coverage through ' + vt + '.') + ' Four more sources are listed in Sources.'));
  }

  function healthSec(ctx, sc) {
    var apr = sc.day === 'apr12';
    return U.sec('Health', U.more('Open Health', '#/health'),
      U.figs([{ n: apr ? 1 : 0, l: 'follow-up due', c: apr ? 'var(--st-due-fg)' : 'var(--ink2)', href: 'health' }, { n: apr ? 0 : 1, l: 'new result', c: apr ? 'var(--ink2)' : '', href: 'health' }, { n: 1, l: 'person in view', href: 'health' }]) +
      '<p class="asof">' + U.ico('eyeoff', 12) + '<span>Counts only. Results, names, clinics and conditions are shown inside Health.</span></p>');
  }

  function inboxSec() {
    return U.sec('Inbox', U.more('Open Inbox', '#/inbox'),
      U.figs([{ n: 3, l: 'open items', c: 'var(--st-pending-fg)', href: 'inbox' }, { n: 1, l: 'partially read', c: 'var(--st-partial-fg)', href: 'inbox' }, { n: 0, l: 'failed', c: 'var(--ink2)', href: 'inbox' }]) +
      '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Upload', { small: true, icon: 'upload', href: '#/inbox' }) + U.btn('Open Drive Inbox', { small: true, ext: true }) + '</div>');
  }

  function knowledgeSec() {
    return U.sec('Knowledge', U.more('Open Knowledge', '#/knowledge'),
      U.figs([{ n: 2, l: 'new connections', href: 'knowledge' }, { n: 1, l: 'suggestion to review', c: 'var(--st-approval-fg)', href: 'knowledge' }, { n: 0, l: 'conflicts', c: 'var(--ink2)', href: 'knowledge' }, { n: 1, l: 'unavailable reference', c: 'var(--st-unavailable-fg)', href: 'knowledge' }], 2) +
      '<h3>Wiki pages changed</h3>' +
      U.li({ first: true, href: 'renewal', icon: 'book', t: 'Home insurance renewal 2027', s: 'Quote evidence updated 06:41' }) +
      U.li({ href: 'wiki', icon: 'book', t: 'Northwind project', s: 'Decision history available · 1 open obligation' }));
  }

  function svcRow(ctx, sc, s, i, withNo) {
    var o = { n: s.n, l: s.l, d: s.d, f: s.f, st: s.st, stl: s.stl }, vt = (sc.verified.match(/\d\d:\d\d/) || ['06:00'])[0];
    if (sc.day === 'apr12') {
      if (s.k === 'travel') { o.n = '24,600'; o.f = 'Statement 31 Mar'; o.stl = 'As of 31 Mar'; }
      if (s.k === 'insurance') { o.n = '0'; o.d = 'Prior policy linked 08:05'; o.f = 'Verified ' + vt; o.st = 'ok'; o.stl = 'OK'; }
      if (s.k === 'health') { o.l = 'follow-up due'; }
      if (s.k === 'docs') { o.n = '2'; o.l = 'related policies, one on each drive'; o.d = 'Linked 08:05'; o.st = 'ok'; o.stl = 'OK'; }
      if (s.k === 'brief') o.f = 'Edition Mon 12 Apr';
    } else if (!sc.cov) {
      if (s.k === 'docs') { o.d = 'All selected drives verified'; o.st = 'ok'; o.stl = 'OK'; }
      if (s.k === 'insurance') { o.n = sc.day === 'feb13' ? '58' : sc.day === 'feb14' ? '57' : '59'; o.d = 'Quote revision 2 verified on the drive'; o.f = 'Verified ' + vt; o.st = 'ok'; o.stl = 'OK'; }
    }
    if (s.k === 'banking') o.d = 'Card payment due ' + dplus(sc, 14);
    if (s.k === 'vehicle') o.d = 'Plate renewal ' + dplus(sc, 47);
    if (s.k === 'shopping') o.d = 'Warehouse club ' + dplus(sc, 20);
    if (s.k === 'utilities') o.d = 'Hydro ' + dplus(sc, 7);
    if (s.k === 'gov') o.d = 'Next filing reminder ' + dplus(sc, 77);
    if (s.k === 'school') o.d = 'School reply by ' + dplus(sc, 5);
    if (s.k === 'tax') o.d = 'Last handoff ' + dplus(sc, -9);
    o.f = o.f.replace('07:05', vt);
    if (s.k === 'docs' && o.st === 'ok') o.f = 'Verified ' + vt;
    return U.li({ first: i === 0, href: s.k === 'health' ? 'health' : s.k === 'brief' ? 'brief' : 'service', n: withNo ? '<span style="font-size: 13px">' + s.no + '</span>' : null, icon: s.icon,
      t: '<span style="font-size: 14px">' + e(s.name) + '</span>', x: '<span class="svc-h" style="display: block"><b>' + o.n + '</b> ' + e(o.l) + '</span><span class="li-s sub">' + e(o.d) + ' · ' + e(o.f) + '</span>',
      r: U.st(o.st, o.stl, { plain: true }) });
  }

  function servicesSec(ctx, sc) {
    return U.sec('Services', U.more('All 13', '#/services'), D.services.slice(1).map(function (s, i) { return svcRow(ctx, sc, s, i, false); }).join(''));
  }

  function logSec() {
    return U.sec('Daily Log and Watch', U.more('Open log', '#/log'),
      U.heat(D.heat, 'Daily Log entries per day over the last four weeks and today. One Wednesday has no record. Today has 2 entries so far.') +
      U.legend([['background: #CCE3FD', '1 to 2'], ['background: #338CED', '5 to 7'], ['background: #0E3D7E', '12 or more'], ['border: 1px solid var(--line2)', 'Zero, verified'], ['border: 1px solid var(--line2); background: repeating-linear-gradient(45deg, var(--ink2) 0 1px, transparent 1px 4px)', 'No record']]) +
      U.asof('Entries so far today. The closing Watch ended 06:20 with no late change.'));
  }

  function monitorsSec() {
    return U.sec('News, FX and monitors', U.more('All monitors', '#/monitors'),
      U.tbl({ cls: 'tbl-last', caption: 'Monitored products and rates', cols: [{ h: 'Monitor', w: 27 }, { h: 'Value', w: 21, a: 'r' }, { h: 'Change', w: 21, a: 'r' }, { h: 'State or source', w: 31 }], rows: [
        ['Product B', num('88.90'), num('+0.20'), A.monitorState('clear') + '<span class="cell-s">18.90 above its limit</span>'], ['Product A', num('103.40'), num('−0.10'), '<span class="muted">No limit</span>'],
        ['USD/CAD', num('1.3642'), num('+0.0008'), 'Reference rate'], ['USD/CNY', num('7.1830'), num('−0.0012'), 'Reference rate'], ['CAD/CNY', num('5.2654'), num('−0.0040'), 'Derived']
      ] }) + U.asof('Products checked 06:00, rates of the last business day. Invented values. Headlines are in section 09 of the brief.'));
  }

  function customise() {
    return '<section class="panel" aria-label="Customise Home"><div class="rowx wrap"><span class="small muted grow">Reorder or hide optional cards. Warnings, coverage gaps and the first decision always stay.</span>' + U.btn('Customise', { small: true }) + U.btn('Reset', { small: true, kind: 'quiet' }) + '</div></section>';
  }

  function strip(ctx, k, html, href, label) {
    var inner = U.ico(A.tokens.status[k].icon, 16) + '<span class="grow">' + [].concat(html).map(function (h) { return ctx.lang === 'zh' && A.zh[h] ? A.zh[h] : h; }).join('<br>') + '</span>';
    var look = ' style="min-height: 44px; align-items: center; color: var(--st-' + k + '-fg); background: var(--st-' + k + '-bg); border-color: var(--st-' + k + '-bd)"' + (label ? ' aria-label="' + label + '"' : '');
    return href ? '<a class="cov" href="#/' + href + '"' + look + '>' + inner + U.ico('chev', 14) + '</a>' : '<div class="cov"' + look + '>' + inner + '</div>';
  }
  /* Above the counts, in this order: an urgent notice, the offline notice, the coverage gap. One never replaces another.
     Offline and the gap share one box, so the next appointment stays above the tab bar. */
  function coverage(ctx, sc) {
    return (sc.urgent ? strip(ctx, 'overdue', sc.urgent.html, sc.urgent.href, 'Urgent notice in Health. Opens the notice.') : '') +
      (sc.offline ? strip(ctx, 'stale', [sc.offline].concat(sc.cov ? sc.cov.brief : []), 'sources') : sc.cov ? strip(ctx, sc.cov.kind, sc.urgent ? sc.cov.brief : sc.cov.html, 'sources') : '') +
      (sc.signinNotice ? strip(ctx, 'partial', sc.signinNotice, 'signin-end') : '');
  }

  function firstSteps() {
    return U.sec('What you can do now', '',
        U.li({ first: true, href: 'inbox', icon: 'plus', t: 'Add a record by hand', s: 'A date, a task or a note. No connection is needed.' }) +
        U.li({ href: 'sources', icon: 'cloud', t: 'Connect a drive and pick folders', s: 'Each connection starts with indexing off.' }) +
        U.li({ href: 'sources', icon: 'mail', t: 'Connect mail or a calendar', s: 'Optional. Aidar never claims unattended intake it cannot do.' }) +
        U.li({ href: 'services', icon: 'list', t: 'See all 13 services', s: 'Each one says what is missing and how to add it.' })) +
        '<p class="tiny muted">No questionnaire and no second identity check. The two chat links above open ChatGPT or Claude without sending anything.</p>';
  }

  S.home = function (ctx) {
    var sc = scen(ctx);
    var top = coverage(ctx, sc) + attention(ctx, sc) + decision(ctx, sc) + nextAppt(ctx, sc) + A.homeParts.mailRow(ctx, sc) + nextActions(ctx, sc), rest;
    if (sc.first) {
      rest = firstSteps();
    } else if (sc.quiet) {
      rest = changed(ctx, sc) + briefSec(ctx, sc) + servicesSec(ctx, sc) + customise();
    } else {
      rest = changed(ctx, sc) + briefSec(ctx, sc) + agendaSec(ctx, sc) + tasksSec(ctx, sc) + mailSec(ctx, sc) + healthSec(ctx, sc) + inboxSec() + knowledgeSec() + servicesSec(ctx, sc) + logSec() + monitorsSec() + customise();
    }
    return { hdr: 'home', tab: 'home', body: top + rest };
  };
  /* The account block: the same on the account sheet, All of Aidar and Settings (section 21.12). */
  A.accountBlock = function (ctx) {
    var sc = scen(ctx), zh = ctx.lang === 'zh', L = function (en, cn) { return zh ? cn : en; }, off = sc.offline;
    return '<dl class="kv"><dt>' + L('Name', '姓名') + '</dt><dd><b>' + e(sc.person) + '</b></dd><dt>' + L('You sign in with', '登录方式') + '</dt><dd>Google</dd></dl>' +
      '<div class="rowx wrap" style="margin-top: 10px">' + U.btn(L('Sign out', '退出登录'), { disabled: off }) + U.btn(L('Use another account', '使用其他账号'), { disabled: off }) + '</div>' +
      '<p class="tiny muted" style="margin-top: 8px">' + (off ? L('Signing out needs a connection. You stay signed in on this device until then.', '退出登录需要网络连接。在此之前，此设备仍保持登录。') :
        L('Signing out clears every private view on this device and ends a Home Screen widget that was connected from here. Your records stay. Other devices and AI clients keep their access.', '退出登录会清除此设备上的所有私人内容，并停用从这里连接的主屏幕小组件。您的记录会保留。其他设备和 AI 客户端的访问不变。')) + '</p>';
  };

  /* ---------- account sheet over Today ---------- */
  S.account = function (ctx) {
    var base = S.home(ctx), zh = ctx.lang === 'zh', L = function (en, cn) { return zh ? cn : en; };
    base.sheetLabel = L('Your account', '您的账号');
    base.sheet = '<div class="rowx"><h2 class="ph2 grow">' + L('Your account', '您的账号') + '</h2><a class="hbtn" href="#/home" style="color: var(--ink)" aria-label="' + L('Close', '关闭') + '">' + U.ico('chevd', 20) + '</a></div>' +
      '<div>' + A.accountBlock(ctx) + '</div>' +
      (scen(ctx).first ? '' : '<div><h3 class="small" style="margin-bottom: 6px"><b>' + L('Show', '显示') + '</b></h3>' + U.seg([L('Personal', '个人'), L('Household', '家庭')], 0) + '</div>') +
      U.list([{ href: 'settings', icon: 'people', t: L('Settings, appearance and privacy', '设置、外观与隐私'), center: true }]);
    return base;
  };

  /* Section builders are reused by the tablet and desktop layouts. */
  A.homeParts = { coverage: coverage, attention: attention, decision: decision, nextAppt: nextAppt, nextActions: nextActions, changed: changed, brief: briefSec, agenda: agendaSec, tasks: tasksSec, mail: mailSec, health: healthSec, inbox: inboxSec, knowledge: knowledgeSec, services: servicesSec, log: logSec, monitors: monitorsSec, homeHdr: homeHdr, subHdr: subHdr, tabbar: tabbar, svcRow: svcRow, firstSteps: firstSteps };

  /* ---------- attention list: a count opens the exact filtered set ---------- */
  S.attention = function (ctx) {
    var sc = scen(ctx), apr = sc.day === 'apr12', urg = !!sc.urgent, items = apr ? D.items0412 : D.items0212;
    if (urg) items = [{ t: 'Urgent notice in Health', svc: 'Health', st: 'overdue', stl: 'Urgent', when: 'Now', who: 'Always first. It cannot be deferred or hidden.', buckets: ['Due today'], href: 'notice' }].concat(D.items0212.slice(0, 0), [{ t: D.scenarios.day02.lead.title, svc: 'Tasks', st: 'approval', when: 'Decide before 10:15', who: 'Your decision', buckets: ['Approval'], href: 'agenda' }, D.items0212[1]]);
    var chips = apr ? ['All <b>5</b>', 'Overdue <b>1</b>', 'Due today <b>2</b>', 'Waiting <b>2</b>', 'Approval <b>2</b>', 'Reminders <b>3</b>', 'Pending write <b>1</b>', 'Failures <b>0</b>']
      : urg ? ['All <b>3</b>', 'Overdue <b>0</b>', 'Due today <b>1</b>', 'Waiting <b>1</b>', 'Approval <b>1</b>', 'Reminders <b>1</b>', 'Pending write <b>1</b>', 'Failures <b>0</b>']
      : ['All <b>2</b>', 'Overdue <b>0</b>', 'Due today <b>1</b>', 'Waiting <b>1</b>', 'Approval <b>1</b>', 'Reminders <b>1</b>', 'Pending write <b>0</b>', 'Failures <b>0</b>'];
    var rows = items.map(function (it, i) {
      return U.li({ first: i === 0, href: it.href, n: i + 1, t: e(it.t), s: e(it.when) + ' · ' + e(it.svc) + '<br>' + e(it.who),
        x: '<span class="rowx wrap" style="gap: 4px; margin-top: 4px">' + it.buckets.map(function (b) { return '<span class="tag">' + b + '</span>'; }).join('') + '</span>',
        r: U.st(it.st, it.stl || null, { plain: true }) });
    }).join('');
    var table = apr ? [['Overdue', '1', 'No. 1'], ['Due today', '2', 'No. 2, 3'], ['Waiting on others', '2', 'No. 1, 5'], ['Approval needed', '2', 'No. 2, 4'], ['Active reminders', '3', 'No. 1, 2, 3'], ['Pending writeback', '1', 'No. 4'], ['Processing failures', '0', 'None, coverage verified']]
      : urg ? [['Overdue', '0', 'None known'], ['Due today', '1', 'No. 1'], ['Waiting on others', '1', 'No. 3'], ['Approval needed', '1', 'No. 2'], ['Active reminders', '1', 'The renewal, listed below'], ['Pending writeback', '1', 'Listed in the Daily Log'], ['Processing failures', '0', 'None in the verified sources']]
      : [['Overdue', '0', 'None'], ['Due today', '1', 'No. 1'], ['Waiting on others', '1', 'No. 2'], ['Approval needed', '1', 'No. 1'], ['Active reminders', '1', 'The renewal, listed below'], ['Pending writeback', '0', 'None'], ['Processing failures', '0', 'None in the verified sources']];
    return {
      hdr: { title: 'Needs attention', sub: 'Personal · snapshot ' + sc.time + ' ' + sc.zone + ' · ' + (apr ? 5 : urg ? 3 : 2) + ' distinct items' }, tab: 'home',
      body: U.chips(chips, 0) +
        '<div class="rowx pager"><span class="small muted grow"><b>' + (apr ? 5 : urg ? 3 : 2) + '</b> shown, counted at ' + sc.time + '</span>' + U.btn('Sort: risk', { small: true, icon: 'swap', aria: 'Sort by risk, then deadline. Change sort order' }) + '</div>' +
        (apr ? U.note('info', '<b>Why 5 and not 7.</b> Items 1 and 2 each sit in more than one bucket. Overdue, due today, waiting and approval hold 7 memberships; the list counts each item once.')
          : U.note('partial', '<b>' + (urg ? 3 : 2) + ' known items.</b> Google Drive • Household is unverified since Wed 21:00, so documents there are not counted as zero.')) +
        '<section class="panel" style="padding-top: 2px; padding-bottom: 2px">' + rows + '</section>' +
        (apr ? '' : U.sec('Also open, not in the count', '', U.li({ first: true, href: 'renewal', icon: 'bell', t: 'Home insurance renewal, revised quote', s: 'Reminder only. Revision 2 is reported by mail, not yet verified on the drive. Decision due 12 Apr.' }) + U.li({ href: 'meeting', icon: 'unknown', t: 'Send the revised scope summary', s: 'No due date recorded. Set a date or complete it.', r: U.st('unknown', 'No date', { plain: true }) }))) +
        U.sec('Buckets at ' + sc.time, '', U.tbl({ cls: 'tbl-last', caption: 'Bucket counts and members', cols: [{ h: 'Bucket', w: 40 }, { h: 'Count', w: 16, a: 'r' }, { h: 'Items', w: 44 }], rows: table, foot: ['Distinct items', apr ? '5' : urg ? '3' : '2', apr ? 'No. 1 to 5' : urg ? 'No. 1 to 3' : 'No. 1, 2'] }) +
          '<h3>What the button of an item says</h3>' + U.tbl({ cls: 'tbl-last', caption: 'Words of the button for each kind of item', cols: [{ h: 'Item', w: 50 }, { h: 'Button', w: 50 }], rows: [['Proposal', 'Open the proposal'], ['Statement from a meeting', 'Check the statement'], ['Renewal', 'Compare the offers'], ['Two amounts of one bill', 'Choose the amount'], ['Appointment found in mail', 'Look at the appointment'], ['Aidar and the calendar differ', 'Choose the day'], ['File that waits in an inbox', 'Sort the file'], ['Possible link', 'Look at the link'], ['Source that stopped', 'Open the source'], ['Any other', 'Open the item']] }) +
          U.asof('An urgent notice is always first. The rest is ordered by risk, then deadline. Each count opens exactly this set for the same snapshot. Back returns to Today at the same scroll position.'))
    };
  };

  /* ---------- item detail: EVT-RENEWAL-2027 on Mon 12 Apr 08:35 (item B) ---------- */
  var evRows = function (apr) {
    return U.li({ first: true, href: 'evidence', icon: 'mail', ext: true, t: 'Renewal notice', s: 'Gmail • Personal · received 11 Feb 16:42 · provider link only' }) +
      U.li({ href: 'evidence', icon: 'doc', ext: true, t: 'Renewal quote 2027.pdf, revision 2', s: 'Google Drive • Household · Insurance · modified 12 Feb 06:40' }) +
      (apr ? U.li({ href: 'evidence', icon: 'doc', ext: true, t: 'Home insurance policy 2026.pdf', s: 'OneDrive • Personal · Policies · linked today 08:05' }) : '');
  };
  S.item = function () {
    return {
      hdr: { title: 'Home insurance renewal', sub: 'Harbourline Insurance · policy ending 417 · due today', back: 'attention' }, tab: 'home',
      body:
        '<nav class="rowx pager" aria-label="Position in the list"><span class="small muted grow"><b>2 of 5</b> in Needs attention, by risk</span>' + U.btn('Previous', { small: true, href: '#/attention', aria: 'Previous item, 1 of 5' }) + U.btn('Next', { small: true, href: '#/attention', aria: 'Next item, 3 of 5' }) + '</nav>' +
        '<section class="panel dec"><div class="dec-top">' + U.st('due', 'Due today') + U.st('approval', 'Your decision') + '</div>' +
        '<h2 class="dec-t">Accept or decline the renewal quote</h2><p class="dec-l">The current term ends today, 12 April. The current policy and the new quote are separate facts. No payment or acceptance is recorded.</p>' +
        '<div class="dec-a wrap rowx">' + U.btn('Record decision', { kind: 'primary' }) + U.btn('Defer reminder', {}) + U.btn('Correct', { kind: 'quiet' }) + '</div></section>' +
        U.sec('Prior term and quote compared', U.st('ok', 'Source confirmed', { plain: true }), U.tbl({ caption: 'Prior term compared with the two quote revisions', cols: [{ h: 'Term or quote', w: 40 }, { h: 'Premium CAD', w: 26, a: 'r' }, { h: 'Against prior term', w: 34, a: 'r' }], rows: [
          ['Prior term<span class="cell-s">12 Apr 2026 to 12 Apr 2027</span>', num('1,380.00'), '<span class="muted">Baseline</span>'],
          ['Quote, revision 1<span class="cell-s">11 Feb, replaced</span>', '<span class="muted num">1,495.00</span>', '<span class="muted num">+115.00 (+8.3%)</span>'],
          ['Quote, revision 2<span class="cell-s">12 Feb, current</span>', '<b class="num">1,460.00</b>', '<b class="num">+80.00 (+5.8%)</b>'],
          ['Payment evidence', '<span class="muted">None</span>', U.st('unknown', 'Missing', { plain: true })]
        ] }) + U.asof('All three figures are terms or quotes, never payments. Extracted fields, not the originals.')) +
        U.sec('Evidence · 3 sources on 3 providers', U.more('Evidence map', '#/evidence'), evRows(true)) +
        U.sec('History', '', '<ol class="tl"><li><span class="tl-t">Today 08:35</span><span class="tl-d tl-d-on"></span><span class="tl-b"><b>Awaiting your decision.</b> Next reminder 12:00.</span></li><li><span class="tl-t">Today 08:05</span><span class="tl-d"></span><span class="tl-b">Prior policy linked from OneDrive • Personal. <span class="tag">Same policy, adjacent term</span></span></li><li><span class="tl-t">Today 06:00</span><span class="tl-d"></span><span class="tl-b">Included in the Morning Brief. The frozen brief is not changed by later events.</span></li><li><span class="tl-t">13 Mar</span><span class="tl-d"></span><span class="tl-b">Reminder shown on the date you chose on 12 Feb. Due date unchanged.</span></li><li><span class="tl-t">12 Feb 06:40</span><span class="tl-d"></span><span class="tl-b">Quote revised by the insurer: 1,460.00 CAD replaces 1,495.00 CAD. <span class="tag">Revision 2</span></span></li><li><span class="tl-t">11 Feb 16:42</span><span class="tl-d"></span><span class="tl-b">Renewal notice received. Case created as proposed.</span></li></ol>') +
        U.sec('Facts by origin', '', U.tbl({ cls: 'tbl-last', caption: 'Facts by origin', cols: [{ h: 'Fact', w: 38 }, { h: 'Origin', w: 30 }, { h: 'State', w: 32 }], rows: [
          ['Term ends 12 Apr 2027', 'Original fact, notice', U.st('ok', 'Verified', { plain: true })],
          ['Quote is +80.00 CAD on the prior term', 'Computed from two sources', U.st('ok', 'Verified', { plain: true })],
          ['Tenant policy may be related', 'Suggestion, same insurer only', U.st('proposed', 'Unreviewed', { plain: true })],
          ['Reminder deferred to 13 Mar', 'Your decision, 12 Feb 12:35', U.st('ok', 'Saved', { plain: true })]
        ] })) +
        '<div class="rowx wrap">' + U.btn('Add note', { small: true }) + U.btn('Request follow-up', { small: true }) + U.btn('Open insurer site', { small: true, ext: true }) + '</div>' +
        '<p class="tiny muted">Only a verified resolution removes this item from the open counts. Opening the insurer site sends nothing from Aidar, and Back returns to this case.</p>'
    };
  };

  /* ---------- evidence sheet over the detail ---------- */
  S.evidence = function (ctx) {
    var base = S.item(ctx);
    base.sheetLabel = 'Evidence for the renewal';
    base.sheet =
      '<div class="rowx"><h2 class="ph2 grow">Evidence for the renewal</h2><a class="hbtn" href="#/item" style="color: var(--ink)" aria-label="Close">' + U.ico('chevd', 20) + '</a></div>' +
      U.seg(['Map', 'List', 'Timeline'], 0) +
      U.evmap({ label: 'Evidence map: the renewal notice supports the renewal, the quote supports it, and the renewal renews the prior policy. One suggested link to a tenant policy is unconfirmed.', h: 232, nodes: [
        { x: 171, y: 116, t: 'Renewal 2027', s: 'Case · policy ending 417', focus: true, w: 132 }, { x: 60, y: 28, t: 'Renewal notice', s: 'Gmail · 11 Feb', w: 112 }, { x: 282, y: 28, t: 'Quote 2027', s: 'Google Drive · rev 2', w: 112 }, { x: 282, y: 204, t: 'Policy 2026', s: 'OneDrive · rev 1', w: 112 }, { x: 60, y: 204, t: 'Tenant policy', s: 'Suggested only', w: 112 }
      ], edges: [[0, 1, 'supported by'], [2, 0, 'supports'], [0, 3, 'renews'], [0, 4, 'related?', 1]] }) +
      U.legend([['background: var(--line2)', 'Supported link'], ['border: 1.500px dashed var(--line2)', 'Suggestion, unconfirmed']]) +
      '<div class="rowx wrap">' + U.more('Open the full graph', '#/graph') + '</div>' +
      U.tbl({ cls: 'tbl-last', caption: 'Evidence list', cols: [{ h: 'Source', w: 38 }, { h: 'Where', w: 34 }, { h: 'Why linked', w: 28 }], rows: [
        ['Renewal notice', 'Gmail • Personal<span class="cell-s">11 Feb 16:42</span>', 'Explicit source reference'],
        ['Renewal quote 2027.pdf', 'Google Drive • Household<span class="cell-s">rev 2 · 12 Feb 06:40</span>', 'Verified policy reference'],
        ['Home insurance policy 2026.pdf', 'OneDrive • Personal<span class="cell-s">rev 1</span>', 'Same policy, adjacent term']
      ] }) +
      U.note('proposed', '<b>Suggested link.</b> “Tenant insurance policy 2026.pdf” has the same insurer and a similar title, but it is a different policy. <span class="rowx" style="margin-top: 6px">' + U.btn('Reject', { small: true }) + U.btn('Confirm', { small: true }) + '</span><span class="cell-s" style="margin-top: 4px">A rejected link stays rejected after refresh, rename and rebuild.</span>');
    return base;
  };

  /* ---------- the same case on Fri 12 Feb 12:30 (DAY-04): no action today ---------- */
  S.renewal = function () {
    return {
      hdr: { title: 'Home insurance renewal', sub: 'Harbourline Insurance · policy ending 417', back: 'search' }, tab: 'home',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('ok', 'No action today') + '<span class="dec-id">59 days left</span></div>' +
        '<h2 class="dec-t">Decision due Mon 12 April 2027</h2><p class="dec-l">The insurer mailed a revised quote today at 06:40. The premium went from 1,495.00 to 1,460.00 CAD. Nothing is accepted or paid.</p>' +
        '<div class="dec-a wrap rowx">' + U.btn('Defer reminder', { kind: 'primary' }) + U.btn('Decide now', {}) + U.btn('Open insurer site', { kind: 'quiet', ext: true }) + '</div></section>' +
        U.sec('Quote revisions compared', U.st('ok', 'Source confirmed', { plain: true }),
          U.bars({ label: 'Annual premium in Canadian dollars. Quote revision 1 of 11 February: 1,495.00, replaced. Quote revision 2 of 12 February: 1,460.00, current, not accepted.', max: 1800, items: [{ l: 'Revision 1 · replaced', v: 1495, t: '1,495.00', q: true }, { l: 'Revision 2 · current', v: 1460, t: '1,460.00' }] }) +
          U.legend([['background: var(--s1)', 'Current quote, CAD'], ['border: 1.500px solid var(--s1); background: repeating-linear-gradient(45deg, var(--s1) 0 2px, transparent 2px 5px)', 'Replaced quote']]) +
          U.tbl({ cls: 'tbl-last', caption: 'Quote revisions', cols: [{ h: 'Document', w: 40 }, { h: 'Premium CAD', w: 26, a: 'r' }, { h: 'Change', w: 34, a: 'r' }], rows: [
            ['Revision 1<span class="cell-s">Thu 11 Feb 17:05 · previous</span>', '<span class="muted num">1,495.00</span>', '<span class="muted">Replaced</span>'],
            ['Revision 2<span class="cell-s">Fri 12 Feb 06:40 · latest</span>', '<b class="num">1,460.00</b>', '<b class="num">−35.00 (−2.3%)</b>'],
            ['Prior term premium', '<span class="muted">Not linked yet</span>', U.st('unknown', 'No evidence', { plain: true })],
            ['Payment evidence', '<span class="muted">None</span>', U.st('unknown', 'Missing', { plain: true })]
          ] }) + U.asof('As of Fri 12 Feb 12:30. Both revisions are kept; revision 2 is shown as the latest.')) +
        U.sec('How each revision was confirmed', U.st('ok', 'Verified on the drive', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Where each quote revision was first reported and when it was verified on the drive', cols: [{ h: 'Revision', w: 24 }, { h: 'First reported by mail', w: 38 }, { h: 'Verified on the drive', w: 38 }], rows: [
          ['Revision 1', 'Thu 11 Feb 17:05<span class="cell-s">Gmail • Personal</span>', 'Today 12:10<span class="cell-s">Google Drive • Household</span>'],
          ['Revision 2', 'Today 06:40<span class="cell-s">Gmail • Personal</span>', 'Today 12:10<span class="cell-s">Google Drive • Household</span>']
        ] }) + U.asof('The drive was disconnected until 12:10. Until then the document was labelled “reported by mail, not yet verified on the drive”. Finding the file added evidence, not a second revision.')) +
        U.sec('Reminder', '', '<dl class="kv"><dt>Due date</dt><dd><b>Mon 12 Apr 2027</b>, unchanged by a deferral</dd><dt>Reminder now</dt><dd>Active since the quote changed today</dd><dt>Defer to</dt><dd><span class="field" style="display: inline-flex; min-width: 150px">Sat 13 Mar 2027</span></dd></dl>' +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Save new reminder date', { small: true }) + '</div>' + U.asof('Deferring changes when you are reminded. It never moves the due date.')) +
        U.sec('Evidence · 2 sources', U.more('Evidence map', '#/evidence'), evRows(false)) +
        '<p class="tiny muted">Opening the insurer site sends nothing from Aidar. Back returns to this case with the same scroll position.</p>'
    };
  };

  /* ---------- one trip, Fri 12 Feb 13:10 (scene DAY-T1, trip TRIP-A2) ---------- */
  S.trip = function () {
    return {
      hdr: { title: 'Spring trip 2027', sub: 'Fri 19 Mar to Wed 24 Mar · as of Fri 12 Feb 13:10', back: 'home' }, tab: 'home',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('ok', 'No action needed') + '<span class="dec-id">35 days to departure</span></div>' +
        '<h2 class="dec-t">Your outbound flight now leaves at 10:40</h2><p class="dec-l">The airline moved it from 09:15 to 10:40 on the same day, Fri 19 March. The hotel and the return flight have not changed.</p>' +
        '<div class="dec-a wrap rowx">' + U.btn('Propose a calendar change', {}) + U.btn('Open airline site', { ext: true }) + '</div></section>' +
        U.sec('Itinerary', U.st('ok', 'Source confirmed', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Itinerary with the earlier and the current time of each part', cols: [{ h: 'Part', w: 28 }, { h: 'Before', w: 19 }, { h: 'Now', w: 19 }, { h: 'State', w: 34 }], rows: [
          ['Outbound flight<span class="cell-s">Fri 19 Mar</span>', '<span class="muted num">09:15</span>', '<b class="num">10:40</b>', U.st('due', 'Changed', { plain: true }) + '<span class="cell-s">+1 h 25 min</span>'],
          ['Hotel<span class="cell-s">19 to 24 Mar</span>', '<span class="muted">5 nights</span>', '5 nights', U.st('ok', 'Unchanged', { plain: true })],
          ['Return flight<span class="cell-s">Wed 24 Mar</span>', '<span class="muted num">16:30</span>', num('16:30'), U.st('ok', 'Unchanged', { plain: true })]
        ] }) + U.asof('Local times. One trip: the change updated it and did not create a second one.')) +
        U.sec('Travel document', U.st('ok', 'Long enough', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Validity of the travel document against the return date', cols: [{ h: 'Date', w: 58 }, { h: 'Day', w: 42 }], rows: [
          ['Return', 'Wed 24 Mar 2027'], ['Six months after the return', 'Fri 24 Sep 2027'], ['Document expires', '<b>Thu 20 Jan 2028</b><span class="cell-s">118 days later</span>']
        ] }) + U.asof('A planning check, not an entry ruling. Check the rules of the destination at the official source.')) +
        U.sec('History of the outbound flight', '', U.tbl({ cls: 'tbl-last', caption: 'Earlier and current departure times with their sources', cols: [{ h: 'Departure', w: 26 }, { h: 'State', w: 30 }, { h: 'Source', w: 44 }], rows: [
          ['<b class="num">10:40</b>', U.st('ok', 'Current', { plain: true }), 'Message from the airline<span class="cell-s">Gmail • Personal · today 13:05</span>'],
          ['<span class="muted num">09:15</span>', U.st('stale', 'Earlier', { plain: true }), 'Replaced by that message<span class="cell-s">Kept in history</span>']
        ] })) +
        U.sec('What this change touched', '', U.tbl({ cls: 'tbl-last', caption: 'Effects of the flight change', cols: [{ h: 'Area', w: 46 }, { h: 'Count', w: 14, a: 'r' }, { h: 'State', w: 40 }], rows: [
          ['Counts on Today', num('0'), U.st('ok', 'Unchanged', { plain: true })],
          ['Calendar events moved', num('0'), U.st('ok', 'None', { plain: true })],
          ['Calendar proposals', num('0'), U.st('info', 'Offered, not taken', { plain: true })],
          ['Daily Log entries', num('1'), U.st('ok', 'Recorded', { plain: true })]
        ] }) + U.asof('Aidar never books, cancels or pays. A calendar change becomes a proposal that needs your approval.'))
    };
  };

  /* ---------- agenda ---------- */
  S.agenda = function (ctx) {
    var sc = scen(ctx), note, rows, wait, extra = '', k = ctx.scenario;
    if (sc.day === 'apr12') {
      note = U.note('approval', '<b>Proposed change, not written.</b> Move the 14:00 work event to 15:00 today. The confirmed time stays 14:00 until an approved change is read back from the calendar. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Decline', { small: true }) + U.btn('Suggest another time', { small: true }) + U.btn('Approve', { small: true }) + '</span>');
      rows = [[num('07:30') , '<span class="muted">Personal event</span><span class="cell-s">Elapsed. Attendance is not inferred.</span>', 'Personal'], [num('11:30'), 'Appointment<span class="cell-s">Next · in 2 h 55 min</span>', 'Personal'], [num('14:00'), 'Work event<span class="cell-s">A proposal would move it to 15:00</span>', 'Work<span class="cell-s">Approved status only</span>'], [num('16:30'), 'Family event', 'Family']];
      wait = [['Statement request', 'Issuing bank<span class="cell-s">since 5 Apr</span>', U.st('overdue', 'Promised 08:00', { plain: true })], ['Repair estimate', 'Body shop<span class="cell-s">since 8 Apr</span>', 'Thu 15 Apr']];
    } else if (sc.quiet) {
      note = U.note('ok', '<b>Verified quiet day.</b> One confirmed event and no conflict. Every source answered at 07:55.');
      rows = [[num('15:00 to 16:00'), 'Family event<span class="cell-s">Next · in 7 h</span>', 'Family']];
      wait = [];
    } else if (k === 'day02') {
      note = U.note('approval', '<b>Proposed change, not written.</b> Move the preparation task from 10:15 to 11:15, because the client call moved to 11:30. Exactly one preparation task exists. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Decline', { small: true }) + U.btn('Choose a time', { small: true }) + U.btn('Approve', { small: true }) + '</span>');
      rows = [[num('10:00 to 10:45'), 'Northwind weekly review<span class="cell-s">Next · in 40 min · <a href="#/meeting" style="color: var(--accent-ink); font-weight: 600">Prepare meeting</a></span>', 'Work'], [num('11:30 to 12:00'), 'Client call<span class="cell-s">Moved by the organizer; observed 09:05. Was 10:30 to 11:00.</span>', 'Work'], [num('17:15'), 'Family pick-up', 'Family']];
      wait = [['Organizer’s agenda', 'Dana Lopez<span class="cell-s">since 10 Feb</span>', 'Wed 17 Feb']];
    } else if (k === 'next') {
      note = U.note('approval', '<b>Proposed change, not written.</b> Move the weekly review series to Mondays from 15 Feb. It follows yesterday’s confirmed decision but needs its own approval and a readback from the calendar. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Decline', { small: true }) + U.btn('Approve', { small: true }) + '</span>') +
        U.note('failed', '<b>Write failed, not retried.</b> The preparation task move approved Fri 09:25 failed at 09:26. No readback exists, so the outcome is unknown. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Check the task list', { small: true }) + U.btn('Cancel change', { small: true }) + '</span>');
      rows = [[num('10:30 to 11:30'), 'Family event<span class="cell-s">Next · in 3 h</span>', 'Family']];
      wait = [['Organizer’s agenda', 'Dana Lopez<span class="cell-s">since 10 Feb</span>', 'Wed 17 Feb']];
    } else {
      note = U.note('due', '<b>Two confirmed events overlap from 10:30 to 10:45.</b> Decide before 10:00. Aidar changes nothing in the calendar; a request to move an event becomes a proposal for your approval. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Attend the review', { small: true }) + U.btn('Attend the call', { small: true }) + U.btn('Ask to move one', { small: true }) + '</span>');
      rows = [[num('10:00 to 10:45'), 'Northwind weekly review<span class="cell-s">Next · in 2 h 50 min · <a href="#/meeting" style="color: var(--accent-ink); font-weight: 600">Prepare meeting</a></span>', 'Work'], [num('10:30 to 11:00'), 'Client call<span class="cell-s" style="color: var(--st-due-fg)">Overlaps the review by 15 min</span>', 'Work'], [num('17:15'), 'Family pick-up', 'Family']];
      wait = [['Organizer’s agenda', 'Dana Lopez<span class="cell-s">since 10 Feb</span>', 'Wed 17 Feb']];
      extra = U.sec('Open without a date · 1', '', U.li({ first: true, href: 'meeting', icon: 'unknown', t: 'Send the revised scope summary', s: 'From the 5 Feb meeting. You are the owner. No due date was recorded.', r: U.st('unknown', 'No date', { plain: true }) }) + '<div class="rowx wrap" style="margin-top: 4px">' + U.btn('Set a date', { small: true }) + U.btn('Mark complete', { small: true }) + '</div>');
    }
    return {
      hdr: { title: 'Agenda', sub: sc.date.replace(/^(\w{3})\w*, (\d+) (\w{3})\w* /, '$1 $2 $3 ') + ' · ' + sc.zone + ' · ' + sc.time }, tab: 'agenda',
      body: U.seg(['Today', '7 days', '30 days'], 0) + note +
        U.sec('Today · ' + rows.length + ' confirmed event' + (rows.length === 1 ? '' : 's'), '', U.dayStrip({ label: sc.agendaLabel, from: 6, to: 20, now: sc.now, nowLabel: sc.time, events: sc.events, clash: sc.clash }) +
          U.tbl({ cls: 'tbl-last', caption: 'Events today', cols: [{ h: 'Time', w: 24 }, { h: 'Event', w: 52 }, { h: 'Calendar', w: 24 }], rows: rows }) +
          U.asof('Read by the calendar operator from Outlook calendar • Personal primary. Aidar never writes to it directly.') +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Tasks and dates', { small: true, href: '#/tasks' }) + U.btn('Proposals', { small: true, href: '#/proposals' }) + '</div>') +
        U.sec('Waiting on others · ' + wait.length, U.more('All waiting', '#/attention'), (wait.length ? U.tbl({ cls: 'tbl-last', caption: 'Waiting on others', cols: [{ h: 'Item', w: 40 }, { h: 'Waiting on', w: 30 }, { h: 'Next review', w: 30 }], rows: wait }) : '<p class="small muted">' + U.ico('check', 13) + ' Nobody owes you a reply. Verified 07:55.</p>')) + extra +
        U.sec('What an entry can show', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of a calendar entry in the agenda', cols: [{ h: 'Case', w: 40 }, { h: 'Shown', w: 60 }], rows: [
          ['The calendar was not read this morning', U.st('unknown', 'Day not verified', { plain: true }) + sub('“Read until Thu 22:00.” A day without entries is never called free.')], ['An entry was not in the last reading', U.st('partial', 'Not seen 08:10', { plain: true }) + sub('It stays with its time until the calendar says that it is gone.')],
          ['You have not answered the invitation', U.st('waiting', 'Not answered', { plain: true }) + sub('Or “Tentative”. It is counted as an overlap all the same.')], ['Whole day', '“All day, 18 to 19 Mar” stands above the hours.'],
          ['The same appointment from a mail', '<b>“Is this the same?”</b> Yes joins the two. No keeps both.' + sub('Not possible when your own records belong to the calendar entry')], ['Aidar and the calendar differ', '<a href="#/differs">Both values</a>' + sub('the earlier one holds')], ['A series without listed dates', 'The entry of the series, until its dates are read.']
        ] }) + '<h3>A calendar that is suddenly empty</h3><p class="small">“Calendar • Personal had 12 entries for the next 30 days and now has none.” <b>Aidar cancels nothing and asks once.</b></p><div class="rowx wrap" style="margin-top: 6px">' + U.btn('They were removed there', { small: true }) + U.btn('The reading is wrong', { small: true }) + '</div>' + U.asof('The first answer lets Aidar cancel what only the calendar knew. What you wrote, or what has an open item or a case, stays and asks by itself.'))
    };
  };

  /* ---------- Morning Brief: frozen 06:00 edition of Fri 12 Feb ---------- */
  S.brief = function () {
    var secs = [['01', 'Secretary reminders', '1 reminder with its history'], ['02', 'Priority actions', 'The 10:30 overlap; the renewal notice'], ['03', 'Calendar and Todoist', '3 events today · 1 overlap', 'agenda'], ['04', 'Source-derived actions', '1 suggestion from mail'], ['05', 'Intake and records', '9 messages · 1 new health result, count only'], ['06', 'GitHub', '2 authorized updates'], ['07', 'Financial handoff', '1 candidate, unresolved'], ['08', 'Vehicle, travel and other', 'Points statement of 31 Jan'], ['09', 'News, FX and monitors', '4 dated headlines · 3 rates · 2 products, both clear', 'monitors'], ['10', 'Open items and risks', '1 waiting · 1 open without a date', 'attention'], ['11', 'Proposed external changes', 'None at freeze time', 'proposals'], ['12', 'Delivery and status', 'Drive coverage unverified since Wed 21:00', 'sources']];
    var ok = function (t) { return U.st('ok', t || 'Verified', { plain: true }); };
    return {
      hdr: { title: 'Morning Brief', sub: 'Fri 12 Feb 2027 · 06:00 local edition' }, tab: 'home',
      body: U.note('ok', '<b>Frozen at 06:00.</b> This edition never changes. Later events appear under “What changed” on Today and in the Daily Log.') +
        U.sec('Delivery', '', U.tbl({ cls: 'tbl-last', caption: 'Delivery stages', cols: [{ h: 'Stage', w: 46 }, { h: 'Time', w: 20 }, { h: 'State', w: 34 }], rows: [
          ['Generated', num('06:00'), ok()], ['Archived and read back', num('06:01'), ok()], ['Accepted for sending', num('06:01'), ok()],
          ['Delivered', num('06:02'), ok()], ['Device notification', '<span class="muted">–</span>', U.st('unknown', 'Not reported', { plain: true })], ['Closing Watch', num('06:20'), ok('No late change')]
        ] })) +
        U.list(secs.map(function (s) { return { href: s[3] || 'brief', n: '<span style="font-size: 14px">' + s[0] + '</span>', t: s[1], s: s[2] }; })) +
        '<div class="rowx wrap">' + U.btn('What changed since', { small: true, href: '#/home' }) + U.btn('Earlier editions', { small: true }) + '</div>'
    };
  };

  /* ---------- Daily Log, Fri 12 Feb at 21:00 (DAY-06) ---------- */
  S.log = function () {
    return {
      hdr: { title: 'Daily Log', sub: 'Fri 12 Feb 2027 · 21:00 · 12 entries' }, tab: 'home',
      body: U.sec('What remains unfinished', U.st('info', 'As of 21:00', { plain: true }),
        U.stack([{ l: 'Completed', n: 1, c: 'var(--st-ok-fg)', icon: 'check' }, { l: 'Waiting', n: 1, c: 'var(--st-waiting-fg)', icon: 'hourglass' }, { l: 'Failed', n: 1, c: 'var(--st-failed-fg)', icon: 'xoct' }, { l: 'Deferred', n: 1, c: 'var(--brand)' }, { l: 'Approval', n: 1, c: 'var(--st-approval-fg)', icon: 'shield' }, { l: 'Pending', n: 2, c: 'var(--st-due-fg)', icon: 'clock' }], 'Items touched today by outcome: 1 completed, 1 waiting, 1 failed, 1 deferred, 1 waiting for approval, 2 pending') +
        U.tbl({ cls: 'tbl-last', caption: 'Day reconciliation', cols: [{ h: 'Outcome', w: 30 }, { h: 'Item', w: 46 }, { h: 'Tomorrow', w: 24 }], rows: [
          [U.st('ok', 'Completed', { plain: true }), 'Overlap resolved by the organizer’s change', 'Not shown'],
          [U.st('waiting', 'Waiting', { plain: true }), 'Organizer’s agenda', 'Review 17 Feb'],
          [U.st('failed', 'Failed', { plain: true }), 'Preparation task move: approved 09:25, attempt failed 09:26, no readback', 'Stays visible'],
          [U.st('info', 'Deferred', { plain: true }), 'Renewal reminder moved to 13 Mar; due date stays 12 Apr', 'Hidden until 13 Mar'],
          [U.st('pending', 'Pending', { plain: true }), 'Meeting follow-up without owner or date', 'Carried once'],
          [U.st('pending', 'Pending', { plain: true }), 'Send the revised scope summary, no date', 'Open obligation'],
          [U.st('approval', 'Approval', { plain: true }), 'Series move to Mondays from 15 Feb, proposed', 'Awaits you']
        ] }) + U.asof('A failed effect is never shown as completed. Nothing is retried without you.')) +
        U.sec('Counts through the day', '', U.tbl({ cls: 'tbl-last', caption: 'Counts at 07:10, 09:20 and 21:00', cols: [{ h: 'Count', w: 28 }, { h: '07:10', w: 23, a: 'r' }, { h: '09:20', w: 23, a: 'r' }, { h: '21:00', w: 26, a: 'r' }], rows: [
          ['Needs attention', 2, 2, 3], ['Overdue', 0, 0, 0], ['Due today', 1, 0, 0], ['Waiting', 1, 1, 1], ['Approvals', 1, 1, 1], ['Reminders', 1, 1, 0], ['Agenda', 3, 3, 3], ['Write-back', 0, 1, 1], ['Failures', 0, 0, 1]
        ].map(function (r) { return [r[0], num(String(r[1])), num(String(r[2])), (r[3] !== r[2] ? '<b>' + num(String(r[3])) + '</b>' : num(String(r[3])))]; }).concat([['Coverage', U.st('partial', 'Partial', { plain: true }), U.st('partial', 'Partial', { plain: true }), U.st('ok', 'Verified', { plain: true })]]) }) + U.asof('Counts at 07:10 and 09:20 were partial because one drive was unverified. Bold: changed since 09:20.')) +
        U.sec('Entries today', '', U.tbl({ cls: 'tbl-last', caption: 'Daily Log entries for Fri 12 Feb', cols: [{ h: 'Event', w: 15 }, { h: 'What changed', w: 49 }, { h: 'Actor · evidence', w: 36 }], rows: [
          [num('16:20'), 'Weekly review day corrected to Monday, effective 8 Feb<span class="cell-s">1 claim accepted, 1 rejected, 1 left pending; series move proposed</span>', 'You · note revision 2<span class="cell-s">recorded 16:20</span>'],
          [num('14:10'), 'Meeting note revision 2 observed<span class="cell-s">Claims proposed for review. No note text stored.</span>', 'Granola • Personal workspace<span class="cell-s">recorded 14:10</span>'],
          [num('13:30'), 'Examination report corrected, revision 3<span class="cell-s">No values shown here. Open in Health.</span>', 'Health intake<span class="cell-s">recorded 13:30</span>'],
          [num('13:05'), 'Outbound flight of the spring trip moved from 09:15 to 10:40, Fri 19 Mar<span class="cell-s">Hotel and return flight unchanged</span>', 'Airline · Gmail • Personal<span class="cell-s">recorded 13:05</span>'],
          [num('12:35'), 'Renewal reminder deferred to 13 Mar<span class="cell-s">Due date unchanged</span>', 'You<span class="cell-s">recorded 12:35</span>'],
          [num('12:10'), 'Google Drive • Household reconnected<span class="cell-s">Coverage verified again from Wed 10 Feb 21:00. Quote revisions 1 and 2 found on the drive; no second change.</span>', 'You<span class="cell-s">recorded 12:10</span>'],
          [num('09:26'), 'Preparation task move failed<span class="cell-s">No readback. Outcome unknown.</span>', 'Task operator<span class="cell-s">recorded 09:26</span>'],
          [num('09:25'), 'Preparation task move approved', 'You<span class="cell-s">recorded 09:25</span>'],
          [num('09:06'), 'Preparation task move proposed', 'Aidar · calendar change<span class="cell-s">recorded 09:06</span>'],
          [num('09:05'), 'Client call moved to 11:30 to 12:00; overlap resolved', 'Organizer · calendar snapshot<span class="cell-s">recorded 09:05</span>'],
          [num('06:40'), 'Insurance quote revised: 1,460.00 CAD replaces 1,495.00 CAD', 'Insurer · Gmail • Personal<span class="cell-s">recorded 06:41 · on the drive 12:10</span>'],
          [num('06:00'), 'Morning Brief frozen<span class="cell-s">12 sections; Drive gap stated</span>', 'Aidar<span class="cell-s">recorded 06:00</span>']
        ] }) + U.asof('One entry per material change. Event time and recording time are kept apart. Attempts and faults are in the Run Log.')) +
        U.sec('Entries from an AI client', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'What a log entry shows when an AI client reported it', cols: [{ h: 'Case', w: 34 }, { h: 'Shown at the entry', w: 66 }], rows: [
          ['Written by the client', U.st('proposed', 'As reported', { plain: true }) + '<span class="cell-s">Through Assistant A. Not confirmed by you.</span><dl class="kv" style="margin-top: 6px"><dt>Happened</dt><dd>08:30, as you said it</dd><dt>Recorded</dt><dd>08:35</dd></dl><div class="rowx wrap" style="margin-top: 6px">' + U.btn('Confirm', { small: true }) + U.btn('Correct', { small: true }) + U.btn('Withdraw', { small: true }) + '</div>'],
          ['You confirmed it', U.st('ok', 'Stated by you', { plain: true }) + '<span class="cell-s">Confirmed on 12 Apr, first reported through Assistant A. It still changes no fact, date or amount.</span>'],
          ['You named no time', '<dl class="kv"><dt>Happened</dt><dd>12 Apr, time not said</dd><dt>Recorded</dt><dd>08:35</dd></dl>'],
          ['You corrected it', 'The new words, with a link to the entry before.'],
          ['You withdrew it', U.st('unavailable', 'Withdrawn', { plain: true }) + '<span class="cell-s">With your reason. It stays here and is in no count, case timeline, search, answer or brief.</span>']
        ] })) +
        U.sec('Activity over five weeks', '', U.heat(D.heat.map(function (w) { return w.today === 4 ? { l: w.l, d: w.d.map(function (v, i) { return i === 4 ? 12 : v; }), today: 4 } : w; }), 'Daily Log entries per day over the last five weeks. Today, 12 February: 12 entries.') + U.asof('Select a day to open its entries and its actual coverage. A hatched day has no record; it is not a zero.'))
    };
  };

  /* ---------- menu: all services and other entry points ---------- */
  S.services = function (ctx) {
    var sc = scen(ctx), other = [['sunrise', 'Morning Brief', 'brief'], ['list', 'Daily Log', 'log'], ['cloud', 'Sources and coverage', 'sources'], ['cal', 'Tasks and dates', 'tasks'], ['swap', 'Proposals', 'proposals'], ['doc', 'Product and market monitors', 'monitors'], ['ledger', 'Statistics', 'stats'], ['shield', 'Rules and approvals', 'rules'], ['refresh', 'Activity and Run Log', 'activity'], ['people', 'Settings, appearance and privacy', 'settings'], ['dot', 'Home Screen widget', 'widget']];
    if (sc.first || sc.quiet) sc = D.scenarios.seeded;
    return {
      hdr: { title: 'All of Aidar', sub: '13 services · Personal scope' }, tab: 'home',
      body: U.sec(ctx.lang === 'zh' ? '您的账号' : 'Your account', '', A.accountBlock(ctx)) + '<section class="panel" style="padding-top: 2px; padding-bottom: 2px">' + D.services.map(function (s, i) { return svcRow(ctx, sc, s, i, true); }).join('') + '</section>' +
        U.list(other.map(function (o) { return { href: o[2], icon: o[0], t: o[1], center: true }; }))
    };
  };

  /* ---------- one service workspace (SVC-04) on Mon 12 Apr: Dashboard / Graph / Timeline / Detail share the same filters ---------- */
  S.service = function () {
    return {
      hdr: { title: 'Home insurance renewal', sub: 'Service 04 · policy ending 417', back: 'services' }, tab: 'home',
      body: U.seg(['Dashboard', 'Graph', 'Timeline', 'Detail'], 0) +
        U.chips(['Policy: ending 417', 'Terms: 2026 to 2028', 'Sources: all'], -1) +
        U.figs([{ n: 0, l: 'days left to decide', c: 'var(--st-due-fg)' }, { n: '+5.8<small>%</small>', l: 'quote against prior term' }, { n: 3, l: 'linked sources' }]) +
        U.sec('Premium: prior term and quotes', '', U.bars({ label: 'Annual premium in Canadian dollars. Prior term 2026 to 2027: 1,380.00. Quote revision 1: 1,495.00, replaced. Quote revision 2: 1,460.00, current, not accepted and not paid.', max: 1800, items: [{ l: 'Prior term', v: 1380, t: '1,380.00' }, { l: 'Quote rev 1', v: 1495, t: '1,495.00', q: true }, { l: 'Quote rev 2', v: 1460, t: '1,460.00', q: true }] }) +
          U.legend([['background: var(--s1)', 'Policy term, CAD'], ['border: 1.500px solid var(--s1); background: repeating-linear-gradient(45deg, var(--s1) 0 2px, transparent 2px 5px)', 'Quote, not accepted']]) +
          U.asof('As of Mon 12 Apr 08:05. None of these figures is a payment.') +
          '<h3>Same data as a table</h3>' + U.tbl({ cls: 'tbl-last', caption: 'Premium by term and quote', cols: [{ h: 'Term or quote', w: 34 }, { h: 'Premium CAD', w: 24, a: 'r' }, { h: 'Change', w: 20, a: 'r' }, { h: 'Evidence', w: 22 }], rows: [
            ['2026 to 2027', num('1,380.00'), '<span class="muted">Baseline</span>', 'Policy'], ['Quote rev 1', num('1,495.00'), num('+8.3%'), 'Replaced'], ['Quote rev 2', num('1,460.00'), num('+5.8%'), 'Current']
          ] })) +
        U.sec('Open in this service', '', U.li({ first: true, href: 'item', icon: 'home', t: 'Accept or decline the quote', s: 'Due today · your decision', r: U.st('due', null, { plain: true }) })) +
        U.sec('Without a document', '', U.li({ first: true, href: 'stated', icon: 'ledger', t: 'Said by you', s: 'Balances, memberships, contacts, contracts, invoices and vehicles that you entered. In no verified total.' })) +
        '<div class="rowx wrap">' + U.btn('Open insurer site', { small: true, ext: true }) + '<span class="tiny muted grow">Opens the provider without your search or record.</span></div>'
    };
  };

  /* ---------- search to workspace, Fri 12 Feb 12:30 (DAY-04) ---------- */
  S.search = function () {
    return {
      hdr: { title: 'Search', sub: 'Personal · 9 of 9 sources · as of 12:30' }, tab: 'knowledge',
      body: '<div class="search" style="border-color: var(--line2); flex: none"><span style="color: var(--ink)">' + U.ico('search', 18) + '</span><span style="color: var(--ink)" lang="zh-Hans">房屋保险续保</span></div>' +
        U.chips(['Account: all', 'Source: all', 'Date: any', 'Service: any', 'Person: me'], -1) +
        U.sec('Strongest verified match', U.st('ok', 'Alias match', { plain: true }),
          U.li({ first: true, href: 'renewal', icon: 'home', t: 'Home insurance renewal 2027', s: 'Matched <span lang="zh-Hans">“房屋保险续保”</span> = “home insurance renewal” · decision due 12 Apr' }) +
          '<dl class="kv" style="margin-top: 6px"><dt>Answer</dt><dd><b>No action today.</b> Decision due Mon 12 Apr 2027.</dd><dt>Changed</dt><dd>Premium 1,495.00 to 1,460.00 CAD between quote revisions</dd><dt>Gap</dt><dd>No payment evidence</dd></dl>') +
        U.sec('Related · 3 of up to 5', '', U.seg(['List', 'Map', 'Timeline'], 0) + '<div style="margin-top: 8px">' + U.tbl({ cls: 'tbl-last', caption: 'Related items and why they are connected', cols: [{ h: 'Item', w: 42 }, { h: 'Why connected', w: 34 }, { h: 'Source', w: 24 }], rows: [
          ['Renewal quote 2027.pdf<span class="cell-s">revision 2, latest</span>', 'Supports this case', 'Google Drive'], ['Renewal quote 2027.pdf<span class="cell-s">revision 1, previous</span>', 'Earlier version', 'Google Drive'], ['Renewal notice', 'Supports this case', 'Gmail']
        ] }) + '</div>') +
        U.sec('What was searched', '', U.tbl({ cls: 'tbl-last', caption: 'Providers and methods used', cols: [{ h: 'Source', w: 40 }, { h: 'Method', w: 30 }, { h: 'State', w: 30 }], rows: [
          ['Aidar records', 'Exact, alias, keyword', U.st('ok', 'Searched', { plain: true })], ['Google Drive • Household', 'Name and metadata', U.st('ok', 'Searched', { plain: true })], ['OneDrive • Personal', 'Name and metadata', U.st('ok', 'Searched', { plain: true })], ['OneDrive • Archive', 'Excluded by your settings', U.st('info', 'Not read', { plain: true })]
        ] }) + U.asof('Works without AI. Search terms are not kept in the address bar, analytics or the Daily Log.'))
    };
  };

  /* ---------- sources and coverage, Fri 12 Feb 07:10 ---------- */
  S.sources = function (ctx) {
    var ok = function (t) { return U.st('ok', 'OK', { plain: true }) + '<span class="cell-s">' + t + '</span>'; };
    return {
      hdr: { title: 'Sources', sub: 'Personal · 8 of 9 verified at 07:05' }, tab: 'home',
      body: U.note('unavailable', '<b>Google Drive • Household is disconnected.</b> The connection expired. Coverage is unverified since Wed 10 Feb 21:00, so new or changed documents there are unknown. <span class="rowx wrap" style="margin-top: 6px">' + U.btn('Reconnect', { small: true, icon: 'refresh' }) + U.btn('What is affected', { small: true }) + '</span>') +
        U.sec('Connected sources', '', U.tbl({ cls: 'tbl-last', caption: 'Connected sources and their coverage', cols: [{ h: 'Source', w: 44 }, { h: 'Knowledge · Inbox', w: 30 }, { h: 'Verified through', w: 26 }], rows: [
          ['Gmail • Personal<span class="cell-s">Mail · new mail only</span>', 'Evidence links', ok('07:05')],
          ['Outlook • Personal<span class="cell-s">Mail · hourly 08:00 to 22:00</span>', 'Evidence links', ok('Thu 22:00 slot')],
          ['Outlook calendar • Personal primary<span class="cell-s">Operator snapshots</span>', 'Agenda', ok('07:02')],
          ['Todoist • Personal<span class="cell-s">Approved projects only</span>', 'Tasks', ok('07:02')],
          ['Google Drive • Household<span class="cell-s">Receipts, Insurance</span>', 'On · Inbox for Personal, Vehicle, Health', U.st('unavailable', 'Off', { plain: true }) + '<span class="cell-s">Wed 21:00</span>'],
          ['Google Drive • Intake<span class="cell-s">Inbox only</span>', 'Off · Inbox', ok('07:05')],
          ['OneDrive • Personal<span class="cell-s">Policies, Travel · read-only</span>', 'On · no Inbox', ok('07:05')],
          ['Granola • Personal workspace<span class="cell-s">Northwind folder · on demand</span>', 'Meeting claims', ok('On demand')],
          ['Apple Health • iPhone Shortcut<span class="cell-s">06:30 and 21:00 uploads</span>', 'Health only', ok('06:31')]
        ] }) + U.asof('Checked 07:05. A source that is off or excluded never shows as zero.')) +
        U.sec('State per folder', '<span>mail and drives</span>', U.tbl({ cls: 'tbl-last', caption: 'Coverage of each folder class', cols: [{ h: 'Folder', w: 38 }, { h: 'Read', w: 30 }, { h: 'State', w: 32 }], rows: [
          ['Outlook inbox', '15 times a day', ok('Thu 22:00 slot')], ['Outlook sent, junk', '15 times a day', ok('Thu 22:00 slot')],
          ['Gmail inbox', 'Each new mail', ok('0 open failures')], ['Gmail sent, junk', 'On request', '<span class="muted">In no count</span>'],
          ['Household, Inbox folders', 'Every hour', U.st('unavailable', 'Off', { plain: true }) + '<span class="cell-s">Wed 21:00</span>'], ['Household, knowledge folders', 'Once a day', U.st('unavailable', 'Off', { plain: true }) + '<span class="cell-s">Wed 21:00</span>'],
          ['Intake, Inbox folder', 'Every hour', ok('07:05')], ['OneDrive, knowledge folders', 'Once a day', ok('07:05')]
        ] }) + U.asof('A source is verified only when each of its folders is. One failed folder makes the counts partial, although another folder is current.')) +
        U.sec('Connected, never read', '', '<dl class="kv"><dt>OneDrive • Archive</dt><dd>Knowledge off, no Inbox. Aidar reads nothing here.</dd><dt>Excluded folders</dt><dd>Personal Vault, phone photo sync, old albums, 1 private folder</dd></dl>' +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Add a source', { small: true, icon: 'plus' }) + U.btn('Folders and exclusions', { small: true }) + '</div>') +
        U.sec('Calendars and task lists', '<span>read and write</span>', U.tbl({ cls: 'tbl-last', caption: 'Calendars and task lists with their reading and whether Aidar may have something written', cols: [{ h: 'Name as read', w: 40 }, { h: 'Read', w: 30 }, { h: 'Changes go here', w: 30 }], rows: [
          ['“Personal”' + sub('Outlook calendar'), '15 times a day' + sub('8 days ahead, once a day 30'), '<button type="button" role="switch" aria-checked="true" aria-label="Changes may be written to the calendar Personal" class="chip on">On</button>'], ['“Home”' + sub('Todoist'), '08:00 and 22:00' + sub('every open task'), '<button type="button" role="switch" aria-checked="false" aria-label="Changes may be written to the task list Home" class="chip">Off</button>'], ['“Shared family”' + sub('Outlook calendar'), '15 times a day', '<span class="muted">One calendar only</span>' + sub('Turn “Personal” off first')], ['Not read yet' + sub('a new connection'), 'First reading waits', '<span class="muted">Not available</span>' + sub('Aidar shows the name first')]
        ] }) + U.asof('Off until you turn it on, and only after the name was read, so that you see which one it is. When the client reads another calendar than the one you meant, nothing of it is stored and this page says so. Every member who may see the area Life sees these entries. Connect the calendar of an employer only on purpose.')) +
        A.mailReaderBlock() + A.clientsBlock(ctx)
    };
  };

  /* ---------- state catalogue ---------- */
  S.states = function () {
    var st = function (k, l) { return U.st(k, l); };
    var card = function (title, body) { return '<div class="figc" style="background: var(--panel)"><div class="b small">' + title + '</div>' + body + '</div>'; };
    var f = function (v, c) { return '<span class="fig" style="font-size: 18px' + (c ? '; color: ' + c : '') + '">' + v + '</span>'; };
    return {
      hdr: { title: 'States', sub: 'How Aidar shows what it does and does not know' }, tab: 'home',
      body: U.sec('Status vocabulary', '', U.tbl({ cls: 'tbl-last', caption: 'Status vocabulary', cols: [{ h: 'State', w: 34 }, { h: 'A count shows', w: 22, a: 'c' }, { h: 'Meaning', w: 44 }], rows: [
        [st('ok', 'Verified'), f('0', 'var(--ink2)'), 'Checked and empty. Zero appears only here.'],
        [st('partial', 'Partial'), '<span class="nw">' + U.ico('half', 13) + f('2') + '</span>', 'Known count; at least one source did not answer.'],
        [st('stale', 'Stale'), '<span class="nw">' + U.ico('stale', 13) + f('2', 'var(--ink2)') + '</span>', 'Last verified copy, with its time. Not current.'],
        [st('unknown', 'Unknown'), f('–', 'var(--ink2)'), 'Never read, or the date or value is not recorded.'],
        [st('unavailable', 'Unavailable'), f('–', 'var(--ink2)'), 'Source disconnected or the provider refused.'],
        [st('failed', 'Failed'), f('1', 'var(--st-failed-fg)'), 'An attempt ended in error. Never shown as done.'],
        [st('pending', 'Pending'), f('1', 'var(--st-pending-fg)'), 'Approved or submitted, outcome not yet verified.'],
        [st('proposed', 'Proposed'), '<span class="muted">n/a</span>', 'A suggestion. Not a fact until reviewed.']
      ] })) +
        U.sec('Always first, never hidden', '', '<div class="stack">' +
          strip({}, 'overdue', '<b>Urgent notice in Health.</b> Open it now.', 'notice') +
          strip({}, 'overdue', '<b>A safety concern is listed for your vehicle.</b> Stop driving when it is safe, and get qualified help.', 'service') +
          strip({}, 'approval', '<b>Something you said waits for you.</b> Open it now.', 'said') +
          strip({}, 'failed', '<b>An item marked urgent could not be filed.</b> Open the original now.', 'attention') +
          '</div><p class="small muted" style="margin-top: 6px">Shown only when a source marked a result or instruction as urgent, when a possibly life-threatening symptom was reported, or when a safety concern is listed for the vehicle. It stands above the counts, offline too. It names no value, test, clinic or condition. The third line stands directly after the urgent notices, when a symptom that you told an AI client is severe or its severity was not said, or when a condition or a dose waits and you have not said that you do not feel it now. It names no topic and counts under Approvals. The fourth line counts as a processing failure, and names no person and no topic.</p>') +
        U.sec('One service card in five states', '', '<div class="stack">' +
          card('Empty, verified', '<div class="svc-h"><b style="color: var(--ink2)">0</b> expiries in 180 days</div><div class="tiny muted">Checked 06:00 across 2 sources. Next filing reminder 30 Apr.</div>') +
          card('Unavailable', '<div class="svc-h">' + st('unavailable', 'No answer') + ' TaxFinanceAI did not answer at 06:00</div><div class="rowx" style="margin-top: 6px"><span class="tiny muted grow">Last answer 10 Feb. Nothing is assumed.</span>' + U.btn('Retry', { small: true, icon: 'refresh' }) + '</div>') +
          card('Stale', '<div class="svc-h"><b>22,900</b> points ' + st('stale', 'As of 31 Jan') + '</div><div class="tiny muted">No newer statement. Open the airline app for the current balance.</div>') +
          card('Partial', '<div class="svc-h"><b>1</b> revised document ' + st('partial', '1 drive missing') + '</div><div class="tiny muted">Google Drive • Household is unverified since Wed 21:00. Counts may be incomplete.</div>') +
          card('Failed', '<div class="svc-h">' + st('failed', 'Write failed') + ' Task move did not complete</div><div class="rowx" style="margin-top: 6px"><span class="tiny muted grow">Outcome unknown. Check the task list before any retry.</span>' + U.btn('Check now', { small: true }) + '</div>') +
          '</div>') +
        U.sec('Without a connection', '', '<div class="stack">' + card('Aidar is still open', '<div class="svc-h">' + st('stale', 'Copy of 07:10') + ' You are offline</div><div class="tiny muted">The last verified screen stays, with its time and its gaps. Every action that writes is switched off and says why.</div><div class="rowx wrap" style="margin-top: 6px">' + U.btn('Approve', { small: true, disabled: true, aria: 'Approve is unavailable while offline' }) + '<span class="tiny muted">Needs a connection</span></div>') +
          card('Aidar was closed and opened again', '<div class="svc-h">' + st('unavailable', 'No copy') + ' There is no copy on this device</div><div class="tiny muted">Aidar stores no private data on the phone. Today opens when you are connected again. Counts show a dash.</div><div class="rowx wrap" style="margin-top: 6px">' + U.btn('Try again', { small: true, icon: 'refresh' }) + '</div>') + '</div>') +
        A.monitorReference() +
        U.sec('Appearance', '', '<dl class="kv"><dt>Theme</dt><dd>Classical Heritage · Grace & Light · Toronto Winter</dd><dt>Density</dt><dd>Compact · Standard · Comfortable</dd><dt>Language</dt><dd>English · <span lang="zh-Hans">简体中文</span></dd></dl><p class="asof">' + U.ico('clock', 12) + '<span>Theme and density never change data, order or actions.</span></p>')
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
