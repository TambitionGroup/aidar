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
          '<p class="small" style="margin-top: 10px">' + L('Only accounts that the owner of this Aidar has listed get in. On your first visit you get an empty workspace of your own.', '只有此 Aidar 的所有者列入名单的账号才能进入。首次登录时，您会得到一个属于自己的空白工作区。') + '</p>' +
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
          ['Account not on the list', 'Opens a page of its own, with the account number to hand to the owner.'], ['Session ended', 'You were signed out. Sign in to go on.' + sub('Then the page that was open returns.')], ['An AI client sent you', 'An AI client asks for access to your Aidar. Sign in first. You decide on the next page.' + sub('No name stands here. Only a client that Aidar has registered itself is named before the sign-in.')], ['No connection', 'You are offline. Aidar needs a connection to sign in.'], ['A link was opened', 'Sign in to open this link.' + sub('Nothing says what it leads to.')]
        ] }))
    };
  };

  /* ---------- Allow an AI client ----------
     One row per tool scope of the contract: [name, words, reads, writes, asked, on]. The summary is counted from the same rows. */
  A.accessAreas = [
    ['aidar.context', 'Basics', 'One record that you name, its own receipts, and your active rules', 1, 0, 1, 1],
    ['aidar.search', 'Search and history', 'Records, knowledge, meetings, earlier decisions', 1, 0, 1, 1],
    ['aidar.events.write', 'Mail and source events', 'Adds events with their source. Suggests facts for you to decide.', 0, 1, 1, 1],
    ['aidar.statements.write', 'What you say', 'Writes what you tell it into your log, as reported. Suggests facts, entries, rules, and changes of records, of your calendar and of your tasks. Each waits until you confirm it.', 0, 1, 1, 1],
    ['aidar.intake', 'Inbox files', 'Takes one waiting file, or one that you name, and returns what it found. A file that is not sorted yet may be about health.', 1, 1, 1, 1],
    ['aidar.effects', 'Approved changes', 'Sees what you approved, reports the result', 1, 1, 0, 0],
    ['aidar.brief.write', 'Morning Brief', 'Hands in the brief of the day', 0, 1, 0, 0],
    ['aidar.meetings.write', 'Meeting notes', 'Adds claims for your review', 0, 1, 1, 0]
  ];
  var join = function (list) { return list.length ? list.join(', ') : 'Nothing'; };
  var endOf = function (sc) { return sc.time.replace(/(\d+):(\d+)/, function (m, h, n) { var t = +h * 60 + +n + 10; return ('0' + Math.floor(t / 60) % 24).slice(-2) + ':' + ('0' + t % 60).slice(-2); }); };
  /* The service sends the mark of a client: verified, device_only or not_checked. It stands at the address and never at the name. */
  A.clientMark = function (addressChecked, onlyThisDevice) { return onlyThisDevice ? 'device_only' : addressChecked ? 'verified' : 'not_checked'; };
  var markCell = { verified: function () { return U.st('ok', 'Verified', P1); }, device_only: function () { return U.st('partial', 'A program on this device', P1); }, not_checked: function () { return U.st('partial', 'Not checked', P1); } };
  var who = function (name, host, until, note, mark) {
    return U.tbl({ cls: 'tbl-last', caption: 'Who is asking', cols: [{ h: 'Who is asking', w: 28 }, { h: 'What it says', w: 42 }, { h: 'Checked', w: 30 }], rows: [
      ['Name', name, mut('Its own word')], ['Address', host, markCell[mark]()], ['Your answer goes to', host, mut('Same address')], ['Access until now', until, mut(note)]
    ] });
  };
  /* one column per right that the client asked for, and only people for whom this account may give it */
  var healthTable = function (people, ask) {
    var cols = [{ h: 'Person', w: ask.read && ask.add ? 44 : 64 }].concat(ask.read ? [{ h: 'Read', w: ask.add ? 28 : 36 }] : [], ask.add ? [{ h: 'Add', w: ask.read ? 28 : 36 }] : []);
    return U.tbl({ cls: 'tbl-last', caption: 'Health access per person', cols: cols, rows: people.map(function (p) {
      return [p[0] + sub(p[1])].concat(ask.read ? [sw(0, 'Read the health records of ' + p[0])] : [], ask.add ? [sw(0, 'Add health records for ' + p[0])] : []);
    }) }) + '<dl class="kv" style="margin-top: 8px">' + (ask.read ? '<dt>Read</dt><dd>Results, medicines, conditions, visits and reviews of that person, and your active rules about that person’s health</dd>' : '') + (ask.add ? '<dt>Add</dt><dd>Hands in new records. It sees its receipt, never a stored value.</dd>' : '') + (ask.read && ask.add ? '<dt>Both on</dt><dd>It can also bring what you say about that person’s health to Aidar, where you confirm it.</dd>' : '') + '<dt>' + (ask.read && ask.add ? 'Both off' : 'Off') + '</dt><dd>It finds no health record and is told of none.</dd></dl>';
  };
  var never = function () {
    return U.sec('What it can never do', '', U.tbl({ cls: 'tbl-last', caption: 'What no AI client can do in Aidar', cols: [{ h: 'Not possible', w: 44 }, { h: 'Who can', w: 56 }], rows: [
      ['Approve a change', 'Only you, signed in to Aidar'], ['Change who sees what', 'Only you, in Sources and Settings'], ['Delete a record', 'No client. A correction keeps the earlier version.'], ['See another member’s private records', 'Only that member can allow it']
    ] })) + U.note('info', '<b>What it reads leaves Aidar and is kept under the terms of that AI service.</b> Taking the access away stops new reads. It does not call back what was read.');
  };

  S.allow = function (ctx) {
    var sc = A.scen(ctx), me = sc.person, first = !!sc.first, end = endOf(sc);
    var asked = A.accessAreas.filter(function (a) { return a[5]; }), on = asked.filter(function (a) { return a[6]; });
    var people = first ? [[me, 'you']] : [[me, 'you'], ['Riley Chen', 'you look after these records']];
    return {
      bare: true, hdr: { title: 'Allow an AI client', sub: 'Signed in as ' + me + ' · Google' },
      body:
        U.sec('Assistant C asks for access to your Aidar', '', '<p class="small">Nothing is open to it yet. Go on only if you started this in the assistant yourself, a moment ago.</p>' +
          who('Assistant C', 'assistant-c.example', 'None', 'First request', A.clientMark(true, false)) + '<div class="rowx wrap">' + U.btn('Not ' + me.split(' ')[0] + '? Change account', { small: true, kind: 'quiet' }) + '</div>') +
        U.sec('What it may read and write', '<span>' + on.length + ' of ' + asked.length + ' on</span>', U.tbl({ cls: 'tbl-last', caption: 'Areas that the client asked for', cols: [{ h: 'Area', w: 42 }, { h: 'Reads', w: 18 }, { h: 'Writes', w: 18 }, { h: 'Allow', w: 22 }], rows: asked.map(function (a) {
          return [a[1] + sub(a[2]), a[3] ? yes() : dash, a[4] ? yes() : dash, a[0] === 'aidar.context' ? mut('Always') : sw(a[6], 'Allow ' + a[1])];
        }) }) + U.asof('Only what it asked for is listed. “What you say” can hold words about health. Aidar does not check the words. An entry needs access to health only when the assistant says whose health it concerns, or adds it to a case or an entry that is already marked for someone’s health. Otherwise everyone and every assistant that may see your records can read it. After you withdraw it, it still stands in your log.') + U.asof('Daily work that another client does stays there. Daily work that nobody does goes to this client, where you allow the area. You change that in Sources.')) +
        U.sec('Health', U.st('unavailable', 'Not included', P1), '<p class="small">Assistant C also asked for health. It is off for every person until you switch it on here.</p>' +
          healthTable(people, { read: 1, add: 1 })) +
        never() +
        U.sec('Your answer', '<span>ends ' + end + '</span>', '<dl class="kv"><dt>Reads</dt><dd>' + join(on.filter(function (a) { return a[3]; }).map(function (a) { return a[1]; })) + '</dd><dt>Writes</dt><dd>' + join(on.filter(function (a) { return a[4]; }).map(function (a) { return a[1]; })) + '</dd><dt>Health</dt><dd><b class="b">Not included</b></dd><dt>Lasts</dt><dd>Until you take it away in Sources</dd></dl><p class="small" style="margin-top: 8px">What you say in this assistant waits until you confirm it in Aidar. You can change that later in Sources.</p>' +
          '<div class="figs figs2" style="margin-top: 12px">' + wide('Refuse') + wide('Allow this') + '</div>' + U.asof('Both answers take you back to assistant-c.example.')) +
        U.sec('Health switched on', '<span>design reference</span>', '<p class="small">When Read is on for ' + me.split(' ')[0] + ', the mark in the Health card and the line in “Your answer” change together, and the button names it.</p><dl class="kv" style="margin-top: 6px"><dt>Card</dt><dd>' + U.st('partial', 'Read: ' + me, P1) + '</dd><dt>Your answer</dt><dd><b class="b">Reads the health records of ' + me + '</b></dd></dl><div style="margin-top: 8px">' + wide('Allow this, with health') + '</div>') +
        U.sec('What this page can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of the request', cols: [{ h: 'Case', w: 34 }, { h: 'Shown', w: 66 }], rows: [
          ['Allowed', 'Back to the client. Aidar lists it in Sources and writes it to Activity.'], ['Refused', 'Back to the client, which is told only that you refused.'],
          ['Answered already', 'You answered this request at 07:12. Nothing changes now.' + sub('Only for the account that answered. Another account reads that the request has ended.')], ['Too late', 'This request has ended. Nothing was allowed. Start again in the assistant.'], ['Name not checked', U.st('partial', 'Aidar cannot check who this is', P1) + sub('The address stands first, the name after it. No check mark anywhere.')],
          ['Answer goes to this device', U.st('partial', 'A program on this device gets the answer', P1) + sub('Any program here could use this name. Go on only if you started it.')], ['Address does not match, or is of a form that Aidar does not accept', 'This request cannot be trusted. Nothing was allowed, and Aidar does not send you back to it.' + sub('No button to allow and no link.')], ['Not saved', 'Your answer was not saved. Nothing was allowed. Try again.']
        ] }))
    };
  };

  /* ---------- a client that has access asks for more: now beside then ----------
     The present access may be kept only for a client that Aidar can recognize again (may_carry_over). The answer states the whole access. */
  A.moreAreas = [['Basics', '', 1, 0, 1, 0], ['Search and history', '', 1, 0, 1, 0], ['Meeting notes', 'Adds claims for your review', 0, 0, 0, 1]]; /* name, words, reads now, writes now, reads then, writes then */
  S['allow-more'] = function (ctx) {
    var sc = A.scen(ctx), me = sc.person;
    if (sc.first) return S.allow(ctx); /* no client has access yet, so every request is a first one */
    var both = function (r, w) { return r && w ? 'Reads, writes' : r ? 'Reads' : w ? 'Writes' : 'Off'; };
    var then = function (k) { return join(A.moreAreas.filter(function (a) { return a[k]; }).map(function (a) { return a[0]; })); };
    return {
      bare: true, hdr: { title: 'Allow an AI client', sub: 'Signed in as ' + me + ' · Google' },
      body:
        U.sec('Assistant B asks for more', '<span>2 new</span>', '<p class="small">It has access already. If you refuse, that stays as it is. Go on only if you started this in the assistant yourself, a moment ago.</p>' +
          who('Assistant B', 'assistant-b.example', 'Since Mon 8 Feb', 'Used Thu 18:20', A.clientMark(true, false))) +
        U.sec('What it may read and write', '<span>1 new</span>', U.tbl({ cls: 'tbl-last', caption: 'Access now and what is asked for', cols: [{ h: 'Area', w: 34 }, { h: 'Now', w: 22 }, { h: 'Asked for', w: 22 }, { h: 'Allow', w: 22 }], rows: A.moreAreas.map(function (a) {
          var same = a[2] === a[4] && a[3] === a[5];
          return [a[0] + (a[1] ? sub(a[1]) : ''), both(a[2], a[3]), same ? both(a[4], a[5]) : '<b class="b">' + both(a[4], a[5]) + '</b>', same ? mut('Kept') : sw(1, 'Allow ' + a[0])];
        }) }) + U.asof('There is no switch for what it has now. For less, end its access in Sources and allow it again.')) +
        U.sec('Health', U.st('unavailable', 'Not included', P1), '<p class="small">Assistant B also asks to read health. It is off for every person until you switch it on here.</p>' + healthTable([[me, 'you'], ['Riley Chen', 'you look after these records']], { read: 1, add: 0 })) +
        never() +
        U.sec('Your answer', '<span>ends ' + endOf(sc) + '</span>', '<p class="small">All that Assistant B may do afterwards, with what it has now:</p><dl class="kv" style="margin-top: 6px"><dt>Reads</dt><dd>' + then(4) + '</dd><dt>Writes</dt><dd>' + then(5) + ' <span class="muted">(new)</span></dd><dt>Health</dt><dd><b class="b">Not included</b></dd><dt>Lasts</dt><dd>Until you take it away in Sources</dd></dl><div class="figs figs2" style="margin-top: 12px">' + wide('Keep as it is') + wide('Allow the change') + '</div>' + U.asof('Both answers take you back to assistant-b.example.')) +
        U.sec('When Aidar cannot recognize the client', '<span>design reference</span>', '<p class="small">A program on this device, or a client that registered itself, can use the name of any other one. Then the page is a first request.</p>' + U.tbl({ cls: 'tbl-last', caption: 'A client that Aidar cannot recognize again', cols: [{ h: 'Item', w: 34 }, { h: 'Shown', w: 66 }], rows: [
          ['Checked', markCell.device_only() + sub('Any program here could use this name.') + markCell.not_checked() + sub('Aidar cannot check who this is.')], ['Access of the same name', 'Listed for information only, with its date. Not kept, not added to.'], ['Health', 'Every switch starts off, also for a person it reads today.'], ['After “Allow this”', 'A second client in Sources, beside the first one. End the one you no longer use.']
        ] }))
    };
  };

  /* ---------- Sources: the clients that have access ----------
     The writer of each function: [key, work, words, client, other connected clients that could do it, what stands there without one] */
  A.writers = [
    ['mail_event', 'Each new mail', 'Gmail', 'Assistant A', [], 'New Gmail does not arrive in Aidar.'],
    ['mail_slot', 'Hourly mail', 'Outlook, 08:00 to 22:00', 'Assistant A', [], 'New Outlook mail does not arrive in Aidar.'],
    ['mail_request', 'Mail on request', 'The two buttons on Today', 'Assistant A', [], 'A press starts nothing and says so.'],
    ['morning_brief', 'Morning Brief', '06:00', 'Assistant A', [], 'No brief is written.'],
    ['effects', 'Approved changes', 'Calendar, tasks and files', 'Assistant A', [], 'What you approve is not carried out. It waits.']
  ];
  A.clientsBlock = function (ctx) {
    if (ctx && A.scen(ctx).first) return U.sec('External AI clients', '', '<p class="small">None. A client appears here after it asked and you allowed it. Until one does the daily work, no new mail arrives in Aidar and no brief is written.</p>');
    return U.sec('External AI clients', '<span>2 have access</span>', U.tbl({ cls: 'tbl-last', caption: 'AI clients that have access', cols: [{ h: 'Client', w: 34 }, { h: 'Access', w: 40 }, { h: 'Health', w: 26 }], rows: [
      ['Assistant A' + sub('assistant-a.example') + sub('used today 06:58'), 'Reads 4 areas, writes 6' + sub('since 3 Feb'), U.st('partial', 'Adds', P1) + sub('Avery. No reading.')], ['Assistant B' + sub('assistant-b.example') + sub('used Thu 18:20'), 'Reads 2 areas' + sub('since 8 Feb'), U.st('unavailable', 'Not included', P1)]
    ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Take away: Assistant A', { small: true }) + U.btn('Take away: Assistant B', { small: true }) + '</div><div class="rowx wrap" style="margin-top: 4px">' + U.more('What counts at once', '#/at-once') + '</div>' + U.asof('Access ends as a whole, from the next request of the client. For less, take it away and allow the client again. A new one asks on a page of its own.')) +
      U.sec('Who does the daily work', '<span>' + A.writers.length + ' kinds of work</span>', U.tbl({ cls: 'tbl-last', caption: 'The one client that writes for each kind of daily work', cols: [{ h: 'Work', w: 40 }, { h: 'Done by', w: 32 }, { h: 'Could do it', w: 28 }], rows: A.writers.map(function (w) {
        return [w[1] + sub(w[2]), w[3] + sub(w[0] === 'mail_request' ? 'since 9 Feb' : 'since 3 Feb'), w[4].length ? w[4].join(', ') : mut('No other')];
      }) }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Change who does it', { small: true }) + '</div>' + U.asof('One client for each kind of work, so nothing is written twice. Only you change it. When its access ends, nobody does the work until you name another client.')) +
      U.sec('When nobody does it', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'What a kind of work without a client shows', cols: [{ h: 'Work', w: 40 }, { h: 'Shown', w: 60 }], rows: A.writers.map(function (w) { return [w[1], U.st('unavailable', 'Nobody', P1) + sub(w[5])]; }) }) + U.asof('Left open by you: it stays open, also when a new client is allowed. Otherwise the next new client that may do it takes it. Mail on request is the exception: only the setup of the mail buttons names its client.'));
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
