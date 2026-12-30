/* Aidar UX mockups - the pages before and beside a session: sign-in, and the page on which a person allows or
   refuses an external AI client. They have no tab bar, no search and no link into Aidar. Synthetic data only. */
(function (A) {
  var U = A.ui, sub = U.sub, e = U.esc;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var wide = function (label, o) { return U.btn(label, o || {}).replace('class="btn', 'style="width: 100%; justify-content: center" class="btn'); };
  /* a switch is drawn with its word, so its state never depends on colour */
  var sw = function (on, what) { return '<button type="button" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" aria-label="' + e(what) + '" class="chip' + (on ? ' on' : '') + '">' + (on ? 'On' : 'Off') + '</button>'; };
  var yes = function () { return U.st('ok', 'Yes', P1); };

  /* ---------- Sign-in (ID-01 to ID-06) ---------- */
  S.signin = function (ctx) {
    var zh = ctx.lang === 'zh', L = function (en, cn) { return zh ? cn : en; };
    return {
      bare: true, hdr: { title: 'Aidar', sub: L('Your personal assistant', '您的个人助理') },
      body:
        U.sec(L('Your day, your files, your records in one place.', '您的日程、文件与记录，集中在一处。'), '', '<div class="stack">' + wide(L('Continue with Google', '使用 Google 继续'), { kind: 'primary' }) + wide(L('Continue with Microsoft', '使用 Microsoft 继续'), { kind: 'primary' }) + '</div>' +
          '<p class="small" style="margin-top: 10px">' + L('First time here? The same buttons open a new, empty workspace for you.', '第一次使用？同样的按钮会为您打开一个新的空白工作区。') + '</p>' +
          '<p class="small muted" style="margin-top: 6px">' + L('Use the same one each time. Google and Microsoft open two separate workspaces, also with the same mail address.', '请每次使用同一种登录方式。即使邮箱地址相同，Google 与 Microsoft 也会打开两个独立的工作区。') + '</p>') +
        U.sec(L('What signing in does', '登录意味着什么'), '', U.tbl({ cls: 'tbl-last', caption: L('What signing in does', '登录意味着什么'), cols: [{ h: L('Question', '问题'), w: 36 }, { h: L('Answer', '说明'), w: 64 }], rows: [
          [L('What Aidar learns', 'Aidar 得知什么'), L('That it is you. Google or Microsoft checks this, not Aidar.', '仅确认是您本人。由 Google 或 Microsoft 核实，而非 Aidar。')],
          [L('Mail, files, calendar', '邮件、文件、日历'), L('Stay closed. You connect each one later, or none.', '保持关闭。之后由您逐个连接，也可以不连接。')],
          [L('Password', '密码'), L('Aidar never asks for one, and for no code or PIN.', 'Aidar 从不要求密码、验证码或 PIN。')],
          [L('Work done by AI', 'AI 自动处理'), L('Needs your own paid ChatGPT or Claude plan. Without one you add, search and correct by hand.', '需要您自己的 ChatGPT 或 Claude 付费订阅。没有订阅时，可手动录入、搜索和更正。')]
        ] })) +
        U.sec(L('Language', '语言'), '', U.seg(['English', '简体中文'], zh ? 1 : 0) + '<div class="rowx wrap" style="margin-top: 4px">' + U.more(L('Privacy', '隐私说明'), '#/signin') + '</div>') +
        U.sec('What this page can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of the sign-in page', cols: [{ h: 'Case', w: 36 }, { h: 'Shown above the buttons', w: 64 }], rows: [
          ['Stopped at the provider', 'Sign-in was not finished. Nothing was created.'], ['Provider does not answer', 'Microsoft does not answer now. Try again in a few minutes.' + sub('The hint names no second account.')],
          ['Session ended', 'You were signed out. Sign in to go on.' + sub('Then the page that was open returns.')], ['An AI client sent you', 'Assistant C asks for access to your Aidar. Sign in first. You decide on the next page.'], ['No connection', 'You are offline. Aidar needs a connection to sign in.'], ['A link was opened', 'Sign in to open this link.' + sub('Nothing says what it leads to.')]
        ] }))
    };
  };

  /* ---------- Allow an AI client ----------
     One row per tool scope of the contract: [name, words, reads, writes, asked, on]. The summary is counted from the same rows. */
  A.accessAreas = [
    ['aidar.context', 'Basics', 'One record that you name, and its own receipts', 1, 0, 1, 1],
    ['aidar.search', 'Search and history', 'Records, knowledge, meetings, earlier decisions', 1, 0, 1, 1],
    ['aidar.events.write', 'New records', 'Adds events with their source. Suggests facts for you to decide.', 0, 1, 1, 1],
    ['aidar.intake', 'Inbox files', 'Takes one waiting file, returns what it found', 1, 1, 1, 1],
    ['aidar.effects', 'Approved changes', 'Sees what you approved, reports the result', 1, 1, 0, 0],
    ['aidar.brief.write', 'Morning Brief', 'Hands in the brief of the day', 0, 1, 0, 0],
    ['aidar.meetings.write', 'Meeting notes', 'Adds claims for your review', 0, 1, 1, 0]
  ];
  var join = function (list) { return list.length ? list.join(', ') : 'Nothing'; };
  var never = function () {
    return U.sec('What it can never do', '', U.tbl({ cls: 'tbl-last', caption: 'What no AI client can do in Aidar', cols: [{ h: 'Not possible', w: 44 }, { h: 'Who can', w: 56 }], rows: [
      ['Approve a change', 'Only you, signed in to Aidar'], ['Change who sees what', 'Only you, in Sources and Settings'], ['Delete a record', 'No client. A correction keeps the earlier version.'], ['See another member’s private records', 'Only that member can allow it']
    ] }) + U.asof('What it reads leaves Aidar and is kept under the terms of that AI service. Taking the access away stops new reads. It does not call back what was read.'));
  };

  S.allow = function (ctx) {
    var sc = A.scen(ctx), me = sc.person, first = !!sc.first, end = sc.time.replace(/(\d+):(\d+)/, function (m, h, n) { var t = +h * 60 + +n + 10; return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + t % 60).slice(-2); });
    var asked = A.accessAreas.filter(function (a) { return a[5]; }), on = asked.filter(function (a) { return a[6]; });
    var people = first ? [[me, 'you']] : [[me, 'you'], ['Riley Chen', 'you look after these records']];
    return {
      bare: true, hdr: { title: 'Allow an AI client', sub: 'Signed in as ' + me + ' · Google' },
      body:
        U.sec('Assistant C asks for access to your Aidar', '', '<p class="small">Nothing is open to it yet. Go on only if you started this in the assistant yourself, a moment ago.</p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Who is asking', cols: [{ h: 'Who is asking', w: 28 }, { h: 'What it says', w: 42 }, { h: 'Checked', w: 30 }], rows: [
            ['Name', 'Assistant C', U.st('unknown', 'Its own word', P1)], ['Address', 'assistant-c.example', U.st('ok', 'Verified', P1)], ['Your answer goes to', 'assistant-c.example', U.st('ok', 'Same address', P1)], ['Access until now', 'None', U.st('info', 'First request', P1)]
          ] }) + '<div class="rowx wrap">' + U.btn('Not ' + me.split(' ')[0] + '? Change account', { small: true, kind: 'quiet' }) + '</div>') +
        U.sec('What it may read and write', '<span>' + on.length + ' of ' + asked.length + ' on</span>', U.tbl({ cls: 'tbl-last', caption: 'Areas that the client asked for', cols: [{ h: 'Area', w: 42 }, { h: 'Reads', w: 18 }, { h: 'Writes', w: 18 }, { h: 'Allow', w: 22 }], rows: asked.map(function (a) {
          return [a[1] + sub(a[2]), a[3] ? yes() : dash, a[4] ? yes() : dash, a[0] === 'aidar.context' ? mut('Always') : sw(a[6], 'Allow ' + a[1])];
        }) }) + U.asof('Only what it asked for is listed. Your choice of the assistant that does the daily mail and calendar work does not change.')) +
        U.sec('Health', U.st('unavailable', 'Not included', P1), '<p class="small">Assistant C also asked for health. It is off for every person until you switch it on here.</p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Health access per person', cols: [{ h: 'Person', w: 44 }, { h: 'Read', w: 28 }, { h: 'Add', w: 28 }], rows: people.map(function (p) { return [p[0] + sub(p[1]), sw(0, 'Read the health records of ' + p[0]), sw(0, 'Add health records for ' + p[0])]; }) }) +
          '<dl class="kv" style="margin-top: 8px"><dt>Read</dt><dd>Results, medicines, conditions, visits and reviews of that person</dd><dt>Add</dt><dd>Hands in new records. It sees its receipt, never a stored value.</dd><dt>Both off</dt><dd>It finds no health record and is told of none.</dd></dl>') +
        never() +
        U.sec('Your answer', '<span>ends ' + end + '</span>', '<dl class="kv"><dt>Reads</dt><dd>' + join(on.filter(function (a) { return a[3]; }).map(function (a) { return a[1]; })) + '</dd><dt>Writes</dt><dd>' + join(on.filter(function (a) { return a[4]; }).map(function (a) { return a[1]; })) + '</dd><dt>Health</dt><dd><b class="b">Not included</b></dd><dt>Lasts</dt><dd>Until you take it away in Sources</dd></dl>' +
          '<div class="figs figs2" style="margin-top: 12px">' + wide('Refuse') + wide('Allow this') + '</div>' + U.asof('Both answers take you back to assistant-c.example.')) +
        U.sec('Health switched on', '<span>design reference</span>', '<p class="small">When Read is on for ' + me.split(' ')[0] + ', the mark in the Health card and the line in “Your answer” change together, and the button names it.</p><dl class="kv" style="margin-top: 6px"><dt>Card</dt><dd>' + U.st('partial', 'Read: ' + me, P1) + '</dd><dt>Your answer</dt><dd><b class="b">Reads the health records of ' + me + '</b></dd></dl><div style="margin-top: 8px">' + wide('Allow this, with health') + '</div>') +
        U.sec('What this page can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of the request', cols: [{ h: 'Case', w: 34 }, { h: 'Shown', w: 66 }], rows: [
          ['Allowed', 'Back to the client. Aidar lists it in Sources and writes it to Activity.'], ['Refused', 'Back to the client, which is told only that you refused.'],
          ['Too late', 'This request has ended. Nothing was allowed. Start again in the assistant.'], ['Name not checked', U.st('partial', 'Aidar cannot check who this is', P1) + sub('The address stands first, the name after it.')],
          ['Answer goes to this device', U.st('partial', 'A program on this device gets the answer', P1) + sub('Any program here could use this name. Go on only if you started it.')], ['Address does not match', 'This request cannot be trusted. Nothing was allowed, and Aidar does not send you back to it.' + sub('No button to allow.')], ['Not saved', 'Your answer was not saved. Nothing was allowed. Try again.']
        ] }))
    };
  };

  /* ---------- the same client asks for more: now beside then ---------- */
  S['allow-more'] = function (ctx) {
    var sc = A.scen(ctx), me = sc.person;
    if (sc.first) return S.allow(ctx); /* no client has access yet, so every request is a first one */
    var both = function (r, w) { return r && w ? 'Reads, writes' : r ? 'Reads' : w ? 'Writes' : 'Off'; };
    return {
      bare: true, hdr: { title: 'Allow an AI client', sub: 'Signed in as ' + me + ' · Google' },
      body:
        U.sec('Assistant B asks for more', '<span>2 new</span>', '<p class="small">It has had access since Mon 8 Feb. If you refuse, that stays as it is.</p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Access now and what is asked for', cols: [{ h: 'Area', w: 34 }, { h: 'Now', w: 22 }, { h: 'Asked for', w: 22 }, { h: 'Allow', w: 22 }], rows: [
            ['Basics', both(1, 0), both(1, 0), mut('No change')], ['Search and history', both(1, 0), both(1, 0), mut('No change')], ['Meeting notes' + sub('Adds claims for your review'), 'Off', '<b class="b">' + both(0, 1) + '</b>', sw(1, 'Allow Meeting notes')], ['Health, ' + me + sub('Results, medicines, visits'), 'Off', '<b class="b">' + both(1, 0) + '</b>', sw(0, 'Allow reading the health records of ' + me)]
          ] }) + U.asof('To take away something it has now, open Sources.')) +
        U.sec('Who is asking', '', U.tbl({ cls: 'tbl-last', caption: 'Who is asking', cols: [{ h: 'Item', w: 28 }, { h: 'Now', w: 42 }, { h: 'Checked', w: 30 }], rows: [
          ['Name', 'Assistant B', U.st('ok', 'Known since 8 Feb', P1)], ['Address', 'assistant-b.example', U.st('ok', 'Unchanged', P1)], ['Your answer goes to', 'assistant-b.example', U.st('ok', 'Same address', P1)]
        ] })) +
        U.sec('Your answer', '', '<dl class="kv"><dt>New</dt><dd>Writes Meeting notes</dd><dt>Health</dt><dd><b class="b">Not included</b></dd><dt>Lasts</dt><dd>Until you take it away in Sources</dd></dl><div class="figs figs2" style="margin-top: 12px">' + wide('Keep as it is') + wide('Allow the change') + '</div>' + U.asof('Both answers take you back to assistant-b.example.'))
    };
  };

  /* ---------- Sources: the clients that have access ---------- */
  A.clientsBlock = function (ctx) {
    if (ctx && A.scen(ctx).first) return U.sec('External AI clients', '', '<p class="small">None. A client appears here after it asked and you allowed it.</p>');
    return U.sec('External AI clients', '<span>2 have access</span>', U.tbl({ cls: 'tbl-last', caption: 'AI clients that have access', cols: [{ h: 'Client', w: 34 }, { h: 'Access', w: 40 }, { h: 'Health', w: 26 }], rows: [
      ['Assistant A' + sub('used today 06:58'), 'Reads 4 areas, writes 5' + sub('since 3 Feb'), U.st('partial', 'Adds', P1) + sub('Avery. No reading.')], ['Assistant B' + sub('used Thu 18:20'), 'Reads 2 areas' + sub('since 8 Feb'), U.st('unavailable', 'Not included', P1)]
    ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Take away: Assistant A', { small: true }) + U.btn('Take away: Assistant B', { small: true }) + '</div>' + U.asof('Taking access away works from the next request of the client. A new one asks on a page of its own.'));
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
