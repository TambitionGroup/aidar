/* Aidar UX mockups - mail reading on request (the two buttons on Today, their page and their setup), the page for an account
   that is not on the access list, and the notice on the end of the Microsoft client secret. Synthetic data only.
   Contract: rows A-80 to A-82 of the architecture track. Aidar holds no right to a mailbox: a press wakes the person's own AI task. */
(function (A) {
  var U = A.ui, sub = U.sub, e = U.esc, T = A.T;
  var S = A.screens;
  var P1 = { plain: true };
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var wide = function (label, o) { return U.btn(label, o || {}).replace('class="btn', 'style="width: 100%; justify-content: center" class="btn'); };
  var NAME = { microsoft: 'Outlook', google: 'Gmail' };

  /* ---------- the requests of each scenario ----------
     state of the button: ready, busy or set_up_needed. last = the latest request with the fields of GET /mail-reads/{id}.
     at = asked; to = mail is covered up to; read, entries, held = the reported counts. */
  var thu = { asked: 'Thu 21:10', to: 'Thu 21:10', state: 'done', read: 0, entries: 0, held: 0 };
  var MAIL = {
    seeded: { microsoft: { b: 'ready', last: { asked: 'Thu 18:40', to: 'Thu 18:40', state: 'done', read: 2, entries: 1, held: 0 } }, google: { b: 'ready', last: thu } },
    day02: { microsoft: { b: 'busy', last: { asked: '09:12', state: 'reading' } }, google: { b: 'ready', last: thu } },
    next: { microsoft: { b: 'ready', last: { asked: '07:20', state: 'not_started', reason: 'limited' } }, google: { b: 'ready', last: { asked: 'Fri 18:05', to: 'Fri 18:05', state: 'done', read: 3, entries: 1, held: 0 } } },
    s05: { microsoft: { b: 'ready', last: { asked: 'Sun 20:30', to: 'Sun 20:30', state: 'done', read: 6, entries: 2, held: 0 } }, google: { b: 'ready', last: { asked: '08:20', to: '08:20', state: 'done', read: 1, entries: 0, held: 0 } } },
    quiet: { microsoft: { b: 'ready', last: { asked: 'Sat 20:15', to: 'Sat 20:15', state: 'done', read: 0, entries: 0, held: 0 } }, google: { b: 'ready', last: { asked: 'Sat 20:16', to: 'Sat 20:16', state: 'done', read: 1, entries: 0, held: 0 } } }
  };
  MAIL.urgent = MAIL.day02; MAIL.offline = MAIL.seeded;
  A.mailOf = function (ctx) { return A.scen(ctx).first ? null : MAIL[ctx.scenario] || MAIL.seeded; };

  /* The second line of a button: a short word and a time. Every state has words of its own, so none depends on colour. */
  var day = function (ctx, t) { return ctx.lang === 'zh' ? t.replace('Thu', '周四').replace('Fri', '周五').replace('Sat', '周六').replace('Sun', '周日') : t; };
  A.mailWord = function (ctx, m) {
    var zh = ctx.lang === 'zh', r = m.last;
    if (m.b === 'set_up_needed') return ['unknown', zh ? '请先设置' : 'Set up first'];
    if (!r) return ['mail', zh ? '尚未读取' : 'Not read yet'];
    switch (r.state) {
      case 'asked': return ['hourglass', zh ? '已请求 ' + r.asked : 'Asked ' + r.asked];
      case 'reading': return ['hourglass', zh ? '正在读取' : 'Reading now'];
      case 'not_begun': return ['hourglass', zh ? '未开始 ' + r.asked : 'Not begun, ' + r.asked];
      case 'done': return ['check', day(ctx, r.to) + (zh ? ' · ' + (r.read ? r.read + ' 封' : '无邮件') : ' · ' + (r.read ? r.read + (r.read === 1 ? ' mail' : ' mails') : 'no mail'))];
      case 'done_with_gaps': return ['half', r.more ? (zh ? '仅到 ' + day(ctx, r.to) : 'Only to ' + r.to) : (zh ? '不完整 ' + day(ctx, r.to) : 'Gaps, ' + r.to)];
      case 'not_finished': return ['xoct', zh ? '未读完 ' + r.asked : 'Stopped, ' + r.asked];
      case 'not_started': return ['xoct', zh ? '未启动 ' + r.asked : 'Not started, ' + r.asked];
      default: return ['unknown', zh ? '不确定 ' + r.asked : 'Not certain, ' + r.asked];
    }
  };
  /* ready: a press asks for one reading. busy: it opens the page, so nothing starts twice. set_up_needed: it opens the setup. */
  A.mailButton = function (ctx, p, m, off) {
    var w = A.mailWord(ctx, m), zh = ctx.lang === 'zh', label = (zh ? '读 ' : 'Read ') + NAME[p];
    var tone = { check: 'var(--ink2)', mail: 'var(--ink2)', half: 'var(--st-partial-fg)', xoct: 'var(--st-failed-fg)', hourglass: 'var(--st-waiting-fg)', unknown: 'var(--st-unknown-fg)' }[w[0]];
    var inner = '<span class="mb-t">' + e(label) + '</span><span class="mb-s num" style="color: ' + tone + '">' + U.ico(w[0], 12) + '<span>' + e(w[1]) + '</span></span>';
    var said = label + '. ' + (off ? 'Unavailable while offline. ' : m.b === 'ready' ? 'Wakes your AI task once. ' : m.b === 'busy' ? 'A reading is open. Opens its page and starts nothing. ' : 'Opens the setup. ') + 'Last: ' + w[1] + '.';
    if (off) return '<button type="button" class="mb" disabled aria-label="' + e(said) + '">' + inner + '</button>';
    if (m.b === 'ready') return '<button type="button" class="mb" aria-label="' + e(said) + '">' + inner + '</button>';
    return '<a class="mb" href="#/' + (m.b === 'busy' ? 'mail-read' : 'mail-setup') + '" aria-label="' + e(said) + '">' + inner + '</a>';
  };
  /* The row on Today. Absent when the signed-in person owns no mail connection. */
  A.homeParts.mailRow = function (ctx, sc) {
    var m = A.mailOf(ctx);
    if (!m) return '';
    return '<section class="mbs" aria-label="Read mail now">' + ['microsoft', 'google'].map(function (p) { return m[p] ? A.mailButton(ctx, p, m[p], !!sc.stale) : ''; }).join('') +
      '<a class="mb mb-more" href="#/mail-read" aria-label="Results of the last mail readings">' + U.ico('chev', 18) + '</a></section>';
  };

  var ALL = [
    ['Set up first', { b: 'set_up_needed' }, 'Opens the setup. Nothing starts.'],
    ['Never read', { b: 'ready' }, 'Asks for the first reading.'],
    ['Asked', { b: 'busy', last: { asked: '09:12', state: 'asked' } }, 'Opens this page. No second start.'],
    ['Reading', { b: 'busy', last: { asked: '09:12', state: 'reading' } }, 'Opens this page. No second start.'],
    ['Done', { b: 'ready', last: { asked: '09:12', to: '09:12', state: 'done', read: 2 } }, 'Asks for a new reading.'],
    ['More is left', { b: 'ready', last: { asked: '09:12', to: 'Thu 18:20', state: 'done_with_gaps', more: 1 } }, 'Goes on from there. 50 mails in a run, the oldest first.'],
    ['A part was left out', { b: 'ready', last: { asked: '09:12', to: '09:10', state: 'done_with_gaps' } }, 'Asks again. This page shows how far each account is covered, and Sources names the folder.'],
    ['No sign for 15 minutes', { b: 'ready', last: { asked: '09:12', state: 'not_begun' } }, 'Ends the old request and asks again. Look at the run first: it may wait for an answer from you.'],
    ['Stopped halfway', { b: 'ready', last: { asked: '09:12', state: 'not_finished' } }, 'Reads the rest. What arrived stays.'],
    ['Not started', { b: 'ready', last: { asked: '09:12', state: 'not_started' } }, 'Asks again. This page gives the reason.'],
    ['No answer to the start', { b: 'busy', last: { asked: '09:12', state: 'uncertain' } }, 'Opens this page. After 15 minutes you can ask again.']
  ];

  var stateCell = function (m) {
    var r = m.last;
    if (!r) return U.st('unknown', 'Never', P1);
    return { done: U.st('ok', 'Done', P1), reading: U.st('waiting', 'Reading now', P1) + sub('30 minutes at most'), not_started: U.st('failed', 'Not started', P1) + sub('The limit of your AI plan is reached') }[r.state];
  };
  S['mail-read'] = function (ctx) {
    var sc = A.scen(ctx), m = A.mailOf(ctx), o = m.microsoft, g = m.google, off = !!sc.stale;
    var v = function (x, k) { var r = x.last; return r.state === 'done' ? '<b class="b num">' + r[k] + '</b>' : mut(r.state === 'reading' ? 'Not yet' : '–'); };
    var run = function (x) { return x.last.state === 'not_started' ? mut('No run') : U.btn('Open', { small: true, ext: true, aria: 'Open the run in Claude' }); };
    var busy = o.b === 'busy', lim = o.last.reason === 'limited';
    return {
      hdr: { title: 'Mail read on request', sub: 'Personal · as of ' + sc.time }, tab: 'home',
      body:
        U.sec('Read now', busy ? U.st('waiting', '1 is running', P1) : '', '<div class="mbs">' + A.mailButton(ctx, 'microsoft', o, off) + A.mailButton(ctx, 'google', g, off) + '</div>' +
          U.asof('A press wakes your own task in Claude once. It reads the new mail and hands the result to Aidar after some minutes. Aidar itself cannot open your mailbox.')) +
        (lim ? U.note('failed', '<b>Outlook was not read at 07:20.</b> The limit of your AI plan is reached. Aidar bought nothing and did not try again. The hourly reading goes on as planned.') : '') +
        U.sec('Last reading, side by side', '', U.tbl({ cls: 'tbl-last', caption: 'The last reading on request of each mail provider', cols: [{ h: 'Reading', w: 32 }, { h: 'Outlook', w: 34 }, { h: 'Gmail', w: 34 }], rows: [
          ['You pressed', '<span class="num">' + o.last.asked + '</span>', '<span class="num">' + g.last.asked + '</span>'],
          ['State', stateCell(o), stateCell(g)],
          ['Mails read', v(o, 'read'), v(g, 'read')],
          ['New or changed entries', v(o, 'entries'), v(g, 'entries')],
          ['Held for you', v(o, 'held'), v(g, 'held')],
          ['Mail covered to', o.last.to ? '<span class="num">' + o.last.to + '</span>' + sub('Outlook • Personal') : mut(busy ? 'Not yet' : 'Unchanged'), '<span class="num">' + g.last.to + '</span>' + sub('Gmail • Personal')],
          ['The run', run(o), run(g)]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.more('Entries in the Daily Log', '#/log') + U.more('Setup', '#/mail-setup') + '</div>' + U.asof('A dash or “Not yet” is never a zero. The regular readings stand in <a href="#/sources">Sources</a> and can be newer than these.')) +
        U.sec('What a press does', '', U.tbl({ cls: 'tbl-last', caption: 'Outlook and Gmail compared for a reading on request', cols: [{ h: 'Point', w: 26 }, { h: 'Outlook', w: 37 }, { h: 'Gmail', w: 37 }], rows: [
          ['Reads', 'Inbox, sent, junk', 'Inbox'], ['From', 'The last point that is covered', 'The same'], ['At most', '50 mails, the oldest first', 'The same'], ['Uses', '1 run of your AI plan', '1 run of your AI plan'], ['Regular reading', 'Goes on hourly, 08:00 to 22:00', 'Goes on with each new mail'], ['Changes in the mailbox', 'Asked to change nothing', 'Asked to change nothing']
        ] }) + U.asof('20 presses a day for both together. Works at night too.')) +
        U.sec('What a button can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Every state of a mail button and what a press does then', cols: [{ h: 'Case', w: 27 }, { h: 'On the button', w: 33 }, { h: 'A press', w: 40 }], rows: ALL.map(function (x) {
          var w = A.mailWord({ lang: 'en' }, x[1]); return [x[0], '<span class="rowx" style="gap: 4px; align-items: flex-start">' + U.ico(w[0], 13) + '<span>' + e(w[1]) + '</span></span>', x[2]];
        }) }) + U.asof('The time is the time up to which the mail is covered, or the time of the press when nothing was read. With two accounts at one provider it is the earlier one. A button is never the answer to a gap in the regular readings: that gap stays visible.')) +
        U.sec('Why it did not start', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Reasons why a reading did not start', cols: [{ h: 'Reason', w: 34 }, { h: 'Shown', w: 66 }], rows: [
          ['Refused', 'Claude refused the start. The token has ended, or the task was deleted or switched off. Look at the setup.'], ['Limit reached', 'The limit of your AI plan is reached. Aidar buys nothing and does not try again.'], ['No service', 'Claude does not answer properly now. Nothing was started.'],
          ['No answer', 'Aidar does not know whether the run began. It never starts a second one for the same press. A run that comes late takes this request.'], ['No mail account', 'You have no connected account at this provider.'], ['Nobody may read', 'The AI client of the setup has no access any more. Choose one in the setup.'], ['20 presses today', 'You have pressed 20 times today. Tomorrow you can press again. The regular readings go on.']
        ] }))
    };
  };

  /* ---------- setup: the task in Claude that a press starts ---------- */
  S['mail-setup'] = function () {
    var f = function (label, value, icon) { return '<h3>' + label + '</h3><div class="field"><span>' + value + '</span>' + (icon ? U.ico(icon, 14) : '') + '</div>'; };
    return {
      hdr: { title: 'Mail buttons, setup', sub: 'One task in Claude for both buttons', back: 'sources' }, tab: 'home',
      body:
        U.sec('Now', U.st('ok', 'Set up', P1), '<dl class="kv"><dt>Set up</dt><dd>Tue 9 Feb 21:05</dd><dt>Reads and reports as</dt><dd>Assistant A</dd><dt>Last start</dt><dd>Started, Thu 21:10</dd><dt>Token</dt><dd>Kept encrypted. Aidar never shows it again.</dd></dl>' +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Replace', { small: true }) + U.btn('Remove', { small: true }) + '</div>') +
        U.note('partial', '<b>The task can do more than read.</b> It holds the connectors that you leave in it, also their tools to send and delete. Aidar’s text tells it to read only, but that is an instruction and no lock. A mail from a stranger can hold words that try to steer the run. So take out what it does not need.') +
        U.sec('1. Make the task in Claude', '', U.tbl({ cls: 'tbl-last', caption: 'Steps in Claude, in this order', cols: [{ h: 'Step', w: 40 }, { h: 'Why', w: 60 }], rows: [
          ['Make a new scheduled task in the cloud, without a timetable', 'Only your press starts it.'],
          ['Paste the text from Aidar', 'It says what to read and how to report.' + '<span class="rowx" style="margin-top: 6px">' + U.btn('Copy the text', { small: true }) + '</span>'],
          ['Connectors: leave only Outlook, Gmail and Aidar', 'Claude adds all of your connectors at first. Remove the others. Switch off tools that send, change or delete, where Claude lets you.'],
          ['Trigger: choose API. Copy the address and the token', 'Claude shows the token once. It can start this one task and nothing else.'],
          ['Usage: keep usage credits, the paid extra usage, switched off', 'Otherwise a run can cost money when your plan is used up. Aidar cannot see this setting.']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Open Claude', { small: true, ext: true }) + '</div>') +
        U.sec('2. Enter it here', '', f('Address of the task', 'https://api.anthropic.com/v1/<wbr>claude_code/routines/<b class="b">…</b>/fire') + f('Token', mut('Paste it here. It is hidden while you type.')) + f('AI client that the task uses', 'Assistant A', 'chevd') +
          '<div style="margin-top: 12px">' + wide('Save', { kind: 'primary' }) + '</div>' + U.asof('Saving starts nothing, because each start uses your plan. Your first press shows whether it works.')) +
        U.sec('What it costs', '', U.tbl({ cls: 'tbl-last', caption: 'Cost and limits of the mail buttons', cols: [{ h: 'Item', w: 44 }, { h: 'Amount', w: 56 }], rows: [
          ['One press', '1 run of the plan that you have'], ['Extra money', '0, while paid extra usage is off'], ['Presses in a day', '20 at most, a limit of Aidar'], ['Mails in a run', '50 at most'], ['Rights of Aidar to your mailbox', 'None']
        ] })) +
        U.sec('When you remove it', '', '<p class="small">Aidar deletes the address and the token, and both buttons say “Set up first”. The regular readings go on. <b class="b">The token itself ends only when you delete it in Claude.</b></p>') +
        U.sec('What this page can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Messages of the setup page', cols: [{ h: 'Case', w: 36 }, { h: 'Shown', w: 64 }], rows: [
          ['Not set up', U.st('unknown', 'Not set up', P1) + sub('The steps stand first, without “Now”.')], ['Address of another form', 'This is not the address of a Claude task. Copy it again from the API trigger.'], ['Client may not add mail', 'Assistant B may not add mail to Aidar. Choose another one, or allow it first.'], ['No AI client', 'No AI client has access yet. Allow one, then come back.'],
          ['No mail account', 'Connect Outlook or Gmail first. The buttons appear after that.'], ['Access of the client ended', U.st('unavailable', 'Nobody reads', P1) + sub('Choose a client again. Address and token stay.')], ['Last start refused', U.st('failed', 'Refused', P1) + sub('Make a new token in Claude and replace it here. The press itself shows the reason in its answer.')], ['Only the client is changed', 'Address and token stay as they are.'], ['After a restore', 'Enter the address and the token again. They are in no copy.']
        ] }))
    };
  };
  /* the line in Sources that leads to the setup */
  A.mailReaderBlock = function () {
    return U.sec('Mail buttons on Today', U.more('Setup', '#/mail-setup'), U.tbl({ cls: 'tbl-last', caption: 'The task that a mail button starts', cols: [{ h: 'Button', w: 30 }, { h: 'Woken by a press', w: 42 }, { h: 'State', w: 28 }], rows: [
      ['Outlook', 'Your task in Claude' + sub('reports as Assistant A'), U.st('ok', 'Set up', P1)], ['Gmail', 'The same task', U.st('ok', 'Set up', P1)]
    ] }) + U.asof('Aidar has no right to either mailbox.'));
  };

  /* ---------- an account that is not on the access list ----------
     The entry arrives after # in the address, from Aidar's own redirect, and is removed from the address at once. */
  var ENTRY = { microsoft: 'microsoft:<wbr>00000000-0000-0000-<wbr>0000-000000000000:<wbr>EXAMPLE-NUMBER-OF-<wbr>ONE-ACCOUNT', google: 'google:<wbr>EXAMPLE-<wbr>NUMBER' };
  S['signin-refused'] = function (ctx) {
    var zh = ctx.lang === 'zh', L = function (en, cn) { return zh ? cn : en; };
    return {
      bare: true, hdr: { title: 'Aidar', sub: L('Your personal assistant', '您的个人助理') },
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('unavailable', L('Not on the list', '不在名单上')) + '</div><h2 class="dec-t">' + L('This Microsoft account may not use this Aidar', '此 Microsoft 账号无权使用这个 Aidar') + '</h2>' +
          '<p class="dec-l">' + L('Microsoft confirmed that it is you. The owner of this Aidar decides which accounts get in, and yours is not on the list.', 'Microsoft 已确认是您本人。哪些账号可以进入由此 Aidar 的所有者决定，而您的账号不在名单上。') + '</p>' +
          '<h3 style="margin-top: 12px">' + L('Your account number', '您的账号编号') + '</h3><p class="acct" translate="no">' + ENTRY.microsoft + '</p>' +
          '<div style="margin-top: 8px">' + wide(L('Copy the number', '复制编号'), { kind: 'primary' }) + '</div><div style="margin-top: 8px">' + wide(L('Use another account', '使用其他账号'), { href: '#/signin' }) + '</div></section>' +
        U.sec(L('How to get in', '如何获得访问权'), '', U.tbl({ cls: 'tbl-last', caption: L('How to get in', '如何获得访问权'), cols: [{ h: L('Step', '步骤'), w: 46 }, { h: L('Who', '由谁'), w: 54 }], rows: [
          [L('Copy the number', '复制编号'), L('You, now. It stands here once. After a reload, sign in again to see it.', '您，现在。编号只在此显示一次。刷新后请重新登录查看。')],
          [L('Give it to the owner', '交给所有者'), L('You, in person or in a way in which the owner knows that it is you', '您，当面交付，或用所有者能确认是您本人的方式')],
          [L('Add it to the list', '加入名单'), L('The owner', '所有者')],
          [L('Sign in again', '重新登录'), L('You, with the same account', '您，使用同一账号')]
        ] })) +
        U.sec(L('Good to know', '须知'), '', '<dl class="kv"><dt>' + L('The number', '编号') + '</dt><dd>' + L('It is no password. Nobody can sign in with it.', '它不是密码，任何人都不能用它登录。') + '</dd><dt>' + L('Kept about you', '留存的信息') + '</dt><dd>' + L('Nothing was saved about this try.', 'Aidar 未保存这次登录尝试的任何信息。') + '</dd><dt>' + L('Had access before?', '以前有访问权？') + '</dt><dd>' + L('Your records are not deleted. This phone no longer holds a copy.', '您的记录没有被删除。此手机上不再保留副本。') + '</dd></dl>') +
        U.sec('What this page can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of the page for an account that is not listed', cols: [{ h: 'Case', w: 34 }, { h: 'Shown', w: 66 }], rows: [
          ['Google account', '<span class="num">' + ENTRY.google + '</span>' + sub('The same page with the other name')], ['Copied', 'Copied. Give it to the owner of this Aidar.'], ['Not copied', 'Not copied. Select the number and copy it by hand.'], ['Opened from a link, or after a reload', '<b>Sign in to see your number</b>' + sub('The owner of this Aidar decides which accounts get in. If yours is not on the list, its number stands here after you sign in.') + sub('No mark, no provider and one button, “Sign in”. So nobody can put the number of another account before you.')], ['Mail address', 'Never shown and never asked for. The list holds no mail addresses.'], ['Access taken away while Aidar was open', 'You were signed out. Sign in to go on.' + sub('This page follows after that sign-in.')]
        ] }))
    };
  };

  /* ---------- the end of the Microsoft client secret: only the first account of the access list sees it ---------- */
  S['signin-end'] = function () {
    return {
      hdr: { title: 'Microsoft sign-in ends soon', sub: 'Only you see this, as the owner of this Aidar', back: 'home' }, tab: 'home',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('partial', '24 days left') + '</div><h2 class="dec-t">After Tue 9 March 2027 nobody can sign in with Microsoft</h2><p class="dec-l">The client secret of the Microsoft registration ends on that day. Whoever is signed in stays signed in until that session ends.</p></section>' +
        U.sec('What stops and what goes on', '', U.tbl({ cls: 'tbl-last', caption: 'Effect of the end of the secret', cols: [{ h: 'Part', w: 48 }, { h: 'After 9 March', w: 52 }], rows: [
          ['New sign-in with Microsoft', U.st('failed', 'Stops', P1)], ['New sign-in with Google', U.st('ok', 'Goes on', P1)], ['Other projects that use this registration', U.st('failed', 'Their Microsoft sign-in stops too', P1)], ['Your records', U.st('ok', 'Not touched', P1)], ['Reading Outlook mail', U.st('ok', 'Goes on', P1) + sub('The AI client has a connection of its own')]
        ] })) +
        U.sec('Renew it, in this order', '', U.tbl({ cls: 'tbl-last', caption: 'Steps to renew the client secret', cols: [{ h: 'Step', w: 62 }, { h: 'Where', w: 38 }], rows: [
          ['1. Make a second secret', 'Microsoft Entra'], ['2. Enter it in each project that uses the registration', 'Settings of each project'], ['3. Try one sign-in in each', 'Each project'], ['4. Enter the new end date for Aidar', 'Cloudflare Dashboard'], ['5. Delete the old secret, last', 'Microsoft Entra']
        ] }) + U.note('info', '<b>Never type the secret into Aidar, a chat or a mail.</b> Aidar has no field for it.')) +
        U.sec('When the line stands on Today', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Levels of the notice', cols: [{ h: 'Days left', w: 20 }, { h: 'Line on Today', w: 46 }, { h: 'Place', w: 34 }], rows: [
          ['60 to 31', 'Microsoft sign-in ends in 45 days. Renew it in time.', 'Below the next appointment'], ['30 to 2', 'Microsoft sign-in ends in 24 days. Renew it.', 'Above the counts'], ['1', 'Microsoft sign-in ends in 1 day. Renew it.', 'Above the counts'], ['0', 'Microsoft sign-in ends today. Renew it now.', 'Above the counts'], ['Past', 'Microsoft sign-in has ended. Renew it now.', 'Above the counts'], ['Date not known', 'Aidar does not know when Microsoft sign-in ends. Enter the date.', 'Above the counts']
        ] }) + '<h3>The title of this page</h3><p class="small">After the end: “By the date entered in Aidar, the secret ended on Tue 9 March 2027.” Without a date: “Aidar does not know when Microsoft sign-in ends.” Aidar knows only the date that was entered.</p>' + U.asof('It is in no count, because it is no item of your day. Put a reminder into your own calendar as well: this line helps only when you open Aidar.'))
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
