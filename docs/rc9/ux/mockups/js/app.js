/* Aidar UX mockups - tablet and desktop layouts, router and prototype controls. Synthetic data only.
   The layouts reuse the phone's section builders, so every viewport shows the same numbers. */
(function (A) {
  var U = A.ui, S = A.screens, P = A.homeParts, T = A.T, e = U.esc;

  var NAV = [['home', 'Today', 'sun'], ['agenda', 'Agenda', 'cal'], ['knowledge', 'Knowledge', 'book'], ['health', 'Health', 'heart'], ['inbox', 'Inbox', 'inbox']];
  var NAV2 = [['brief', 'Morning Brief', 'sunrise'], ['services', 'All 13 services', 'list'], ['log', 'Daily Log', 'ledger'], ['sources', 'Sources', 'cloud'], ['widget', 'Widget', 'dot']];

  A.screenList = [
    ['home', 'Today (Home)'], ['account', 'Account sheet'], ['attention', 'Attention list'], ['item', 'Item detail'], ['evidence', 'Evidence sheet'], ['renewal', 'Renewal case, 12 Feb'], ['trip', 'Trip, 12 Feb'],
    ['agenda', 'Agenda'], ['meeting', 'Meeting Brief'], ['review', 'Meeting claim review'], ['knowledge', 'Knowledge'], ['wiki', 'Wiki page'], ['graph', 'Cross-drive graph'], ['history', 'Two-clock history'],
    ['health', 'Health'], ['exam', 'One examination'], ['trend', 'Result history'], ['timeline', 'Health timeline'], ['expenses', 'Health expenses'], ['visit', 'Visit Brief'], ['notice', 'Urgent notice'], ['inbox', 'Inbox'],
    ['services', 'All of Aidar'], ['service', 'Service workspace'], ['brief', 'Morning Brief'], ['log', 'Daily Log'], ['search', 'Search'], ['sources', 'Sources'], ['states', 'State designs'], ['widget', 'Widget'],
    ['tasks', 'Tasks and dates'], ['task-item', 'One open item'], ['proposals', 'Proposals'], ['said', 'Said in an AI client, waiting'], ['said-change', 'Changes you asked for'], ['differs', 'Aidar and the calendar differ'], ['case-close', 'Closing a case'], ['at-once', 'What counts at once'], ['stated', 'Facts said by you'], ['monitors', 'Product and market monitors'], ['activity', 'Activity and Run Log'], ['stats', 'Statistics'], ['rules', 'Rules and approvals'], ['settings', 'Settings'],
    ['profile', 'Health profile'], ['intake', 'Health intake'], ['meds', 'Medicines'], ['due', 'Due and follow-up'], ['ami', 'Medical review'], ['card', 'Emergency card'], ['summaries', 'Health summaries'], ['sync', 'Apple Health sync'], ['family', 'Family space'], ['said-health', 'Health statements that wait'], ['urgent-entry', 'Record something urgent'], ['own-health', 'Health facts reported by you'], ['topic', 'One health topic'], ['report', 'Kept health reports'], ['family-change', 'Change the family record'],
    ['signin', 'Sign-in'], ['signin-refused', 'Account not on the list'], ['signin-end', 'Microsoft sign-in ends'], ['mail-read', 'Mail read on request'], ['mail-setup', 'Mail buttons, setup'], ['allow', 'Allow an AI client'], ['allow-more', 'AI client asks for more'], ['client', 'The same records in an AI client']
  ];
  A.scenarioList = [['seeded', 'Fri 12 Feb 07:10 · seeded morning'], ['day02', 'Fri 12 Feb 09:20 · during work'], ['next', 'Sat 13 Feb 07:30 · next morning'], ['s05', 'Mon 12 Apr 08:35 · five items'], ['quiet', 'Sun 14 Feb 08:00 · verified quiet'], ['first', 'First use · nothing connected'], ['offline', 'Offline · stale copy'], ['urgent', 'Urgent notice · during work']];

  function homeColumns(ctx, sc, n) {
    var top = P.coverage(ctx, sc) + P.attention(ctx, sc) + P.decision(ctx, sc) + P.nextAppt(ctx, sc) + P.mailRow(ctx, sc) + P.nextActions(ctx, sc), c;
    if (sc.first) c = [top, P.firstSteps()];
    else if (sc.quiet) c = [top + P.changed(ctx, sc), P.brief(ctx, sc) + P.services(ctx, sc)];
    else if (n === 3) c = [top + P.changed(ctx, sc), P.brief(ctx, sc) + P.agenda(ctx, sc) + P.tasks(ctx, sc) + P.mail(ctx, sc), P.health(ctx, sc) + P.inbox() + P.knowledge() + P.services(ctx, sc) + P.log() + P.monitors()];
    else c = [top + P.changed(ctx, sc) + P.tasks(ctx, sc) + P.inbox() + P.knowledge() + P.log(), P.brief(ctx, sc) + P.agenda(ctx, sc) + P.mail(ctx, sc) + P.health(ctx, sc) + P.services(ctx, sc) + P.monitors()];
    return '<div class="' + (c.length === 3 ? 'cols3' : 'cols2') + '">' + c.map(function (col) { return '<div class="col">' + col + '</div>'; }).join('') + '</div>';
  }

  function appOpen(ctx, cls) {
    return '<div class="app' + (cls ? ' ' + cls : '') + '" data-theme="' + ctx.theme + '" data-density="' + ctx.density + '" lang="' + (ctx.lang === 'zh' ? 'zh-Hans' : 'en') + '" style="' + A.styleVars(ctx) + '">';
  }

  /* On a wide screen the account sheet is a panel below its button. */
  function accountPop(scr) {
    return '<div class="scrim"></div><div class="sheet" role="dialog" aria-label="' + e(scr.sheetLabel) + '" style="top: 64px; right: 16px; bottom: auto; left: auto; width: 380px; padding-bottom: 14px; border-radius: 16px">' + scr.sheet + '</div>';
  }

  /* Tablet, 820 x 1180: the phone's header and tab bar, with Home in two columns and details in one readable column. */
  A.tabletShell = function (ctx) {
    var sc = A.scen(ctx), scr = A.screenFor(ctx), home = scr.hdr === 'home';
    var body = home ? homeColumns(ctx, sc, 2) : '<div class="col readable">' + scr.body + '</div>';
    return appOpen(ctx, 'tablet') + (home ? P.homeHdr(ctx, true) : P.subHdr(ctx, scr.hdr, true)) + '<main class="main">' + body + '</main>' +
      (scr.sheet && home ? accountPop(scr) : scr.sheet ? '<div class="scrim"></div><div class="sheet sheet-wide" role="dialog" aria-label="' + e(scr.sheetLabel || 'Evidence') + '"><div class="grab"></div>' + scr.sheet + '</div>' : '') +
      P.tabbar(ctx, scr.tab || 'home', true) + '</div>';
  };

  /* Desktop, 1440 x 900: sidebar instead of the tab bar, a top bar instead of the header band, Home in three columns.
     A detail opens beside a context rail; the phone's bottom sheet becomes the rail. */
  A.desktopShell = function (ctx) {
    var sc = A.scen(ctx), scr = A.screenFor(ctx), home = scr.hdr === 'home', tab = scr.tab || 'home', first = sc.person.split(' ')[0];
    var item = function (n, on) { return '<a class="side-i' + (on ? ' on' : '') + '" href="#/' + n[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + U.ico(n[2], 20) + '<span>' + e(T(ctx, n[1])) + '</span></a>'; };
    var side = '<nav class="side" aria-label="Main"><a class="rowx side-brand" href="#/home">' + U.mark(30) + '<b>Aidar</b></a>' +
      NAV.map(function (n) { return item(n, n[0] === tab && (home || ctx.screen === n[0] || NAV2.every(function (m) { return m[0] !== ctx.screen; }))); }).join('') +
      '<div class="side-h">More</div>' + NAV2.map(function (n) { return item(n, ctx.screen === n[0]); }).join('') + '</nav>';
    var top = '<div class="topbar"><div class="hdr-when topbar-when"><div class="hdr-date">' + e(T(ctx, sc.date)) + '</div>' + A.whenSub(ctx, sc) + '</div>' +
      '<a class="search" href="#/search" role="search">' + U.ico('search', 18) + '<span>' + e(T(ctx, 'Search records and sources')) + '</span></a>' +
      '<a class="ai" href="#/home" aria-label="Open ChatGPT (Dot). Opens the app only; nothing from Aidar is sent.">Dot</a><a class="ai" href="#/home" aria-label="Open Claude (Duet). Opens the app only; nothing from Aidar is sent.">Duet</a>' +
      '<a class="scope" role="button" href="#/account" style="display: block; text-decoration: none" aria-haspopup="dialog" aria-label="' + e(sc.person) + ', ' + sc.scope + ' scope. Account, scope and sign out."><span class="scope-chip"><span>' + e(first) + '<small>' + e(T(ctx, sc.scope)) + '</small></span>' + U.ico('chevd', 14) + '</span></a></div>';
    var body;
    if (home) body = homeColumns(ctx, sc, 3);
    else {
      var rail = scr.sheet ? '<section class="panel stack">' + scr.sheet + '</section>' : (sc.first ? '' : P.attention(ctx, sc) + P.nextAppt(ctx, sc) + P.nextActions(ctx, sc));
      body = '<div class="cols-detail"><div class="col"><div class="rowx" style="gap: 10px"><a class="btn btn-s" href="#/' + (scr.hdr.back || 'home') + '">' + U.ico('back', 16) + '<span>Back</span></a>' +
        '<div class="grow"><h1 class="ph2" style="font-size: 20px">' + e(scr.hdr.title) + '</h1>' + (scr.hdr.sub ? '<div class="small muted">' + e(scr.hdr.sub) + '</div>' : '') + '</div></div>' + scr.body + '</div><div class="col">' + rail + '</div></div>';
    }
    return appOpen(ctx, 'wide') + side + '<div class="wide-main">' + top + '<main class="main">' + body + '</main></div>' + (scr.sheet && home ? accountPop(scr) : '') + '</div>';
  };

  /* Pages without a session or beside it (sign-in, allow an AI client): no tab bar, no search, no person switch, one column. */
  function bareShell(ctx, scr) {
    var full = ctx.view === 'full', phone = ctx.view === 'phone' || !ctx.view;
    var open = appOpen(ctx, phone || full ? '' : 'tablet');
    if (full) open = open.replace(/">$/, '; height: auto; overflow: visible">');
    return open + '<header class="hdr' + (phone ? '' : ' hdr-flat') + '">' + U.art(ctx.theme) + '<div class="hdr-row"><span class="mark">' + U.mark(34) + '</span><h1 class="hdr-title">' + e(scr.hdr.title) + (scr.hdr.sub ? '<small>' + e(scr.hdr.sub) + '</small>' : '') + '</h1></div></header>' +
      '<main class="main' + (full ? ' main-full' : '') + '">' + (phone || full ? scr.body : '<div class="col readable">' + scr.body + '</div>') + '</main></div>';
  }

  A.render = function (ctx) {
    var bare = A.screenFor(ctx);
    if (bare.bare) return bareShell(ctx, bare);
    if (ctx.view === 'tablet') return A.tabletShell(ctx);
    if (ctx.view === 'desktop') return A.desktopShell(ctx);
    if (ctx.view === 'full') return A.shell(ctx, { full: true });
    return A.shell(ctx);
  };

  /* ---------- browser only: router and controls ---------- */
  if (typeof document === 'undefined') return;

  var ctx = { screen: 'home', scenario: 'seeded', theme: 'classical', density: 'standard', lang: 'en', view: 'phone', chrome: '1' };
  var scroll = {};
  var keys = ['scenario', 'theme', 'density', 'lang', 'view', 'chrome'];

  function readQuery() {
    (location.search || '').replace(/^\?/, '').split('&').forEach(function (p) {
      var kv = p.split('=');
      if (keys.indexOf(kv[0]) >= 0 && kv[1]) ctx[kv[0]] = decodeURIComponent(kv[1]);
    });
  }
  function readHash() {
    var h = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    ctx.screen = S[h] ? h : 'home';
  }

  function draw() {
    var device = document.getElementById('device'), key = ctx.screen + '|' + ctx.scenario, main;
    device.className = 'device' + (ctx.view === 'tablet' ? ' device-tablet' : ctx.view === 'desktop' ? ' device-desktop' : ctx.view === 'full' ? ' device-free' : '') + (ctx.chrome === '0' ? ' device-bare' : '');
    if (ctx.view === 'full') device.style.width = '390px'; else device.style.width = '';
    device.innerHTML = A.render(ctx);
    main = device.querySelector('.main');
    /* Back restores where you were: scroll position is kept per screen and scenario. */
    if (main) {
      main.scrollTop = scroll[key] || 0;
      main.addEventListener('scroll', function () { scroll[key] = main.scrollTop; }, { passive: true });
    }
    document.title = 'Aidar mockups · ' + ctx.screen;
    var sel = document.getElementById('c-screen');
    if (sel) sel.value = ctx.screen;
  }

  function fill(id, list, value, onChange) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = list.map(function (o) { return '<option value="' + o[0] + '">' + e(o[1]) + '</option>'; }).join('');
    sel.value = value;
    sel.addEventListener('change', function () { onChange(sel.value); });
  }

  function start() {
    readQuery();
    readHash();
    if (ctx.chrome === '0') document.body.className += ' bare';
    fill('c-screen', A.screenList, ctx.screen, function (v) { location.hash = '#/' + v; });
    fill('c-scenario', A.scenarioList, ctx.scenario, function (v) { ctx.scenario = v; draw(); });
    fill('c-theme', [['classical', 'Classical Heritage'], ['grace', 'Grace & Light'], ['winter', 'Toronto Winter']], ctx.theme, function (v) { ctx.theme = v; draw(); });
    fill('c-density', [['compact', 'Compact'], ['standard', 'Standard'], ['comfortable', 'Comfortable']], ctx.density, function (v) { ctx.density = v; draw(); });
    fill('c-lang', [['en', 'English'], ['zh', '简体中文']], ctx.lang, function (v) { ctx.lang = v; draw(); });
    fill('c-view', [['phone', 'iPhone 390 x 844'], ['tablet', 'iPad 820 x 1180'], ['desktop', 'Desktop 1440 x 900'], ['full', 'Full page, 390 wide']], ctx.view, function (v) { ctx.view = v; draw(); });
    window.addEventListener('hashchange', function () { readHash(); draw(); });
    draw();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
