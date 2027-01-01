/* Smoke test for the mockups: renders every screen in every scenario and viewport and checks the markup.
   Run: node docs/rc9/ux/mockups/tools/smoke.js   (no dependencies) */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
['tokens', 'ui', 'data', 'i18n', 'screens-home', 'screens-more', 'screens-ops', 'screens-care', 'screens-access', 'screens-links', 'screens-said', 'screens-facts', 'screens-mail', 'screens-settle', 'app'].forEach((f) => require(path.join(root, 'js', f + '.js')));
const A = globalThis.AidarMock;
const css = fs.readFileSync(path.join(root, 'css', 'aidar.css'), 'utf8');
const known = new Set((css.match(/\.[a-zA-Z][\w-]*/g) || []).map((c) => c.slice(1)));
const screens = A.screenList.map((s) => s[0]);
const scenarios = A.scenarioList.map((s) => s[0]);
const views = ['phone', 'tablet', 'desktop', 'full'];
let renders = 0;
const problems = [];
const unknown = new Map();
const note = (where, what) => problems.push(where + ': ' + what);

Object.keys(A.screens).forEach((s) => { if (!screens.includes(s)) note('screenList', 'screen "' + s + '" is not in the list'); });
screens.forEach((s) => { if (!A.screens[s]) note('screenList', 'listed screen "' + s + '" does not exist'); });

/* product monitors: the sixteen cases of FX-PAA-PARITY with their expected change, distance and state */
const cents = (n) => (n == null ? null : (n / 100).toFixed(2));
const expectOne = { V1: ['0.50', '18.40', 'clear'], V2: ['-0.99', '5.01', 'clear'], V3: ['-0.01', '5.00', 'close'], V4: ['-5.00', '0.00', 'reached'], V5: ['-1.10', '-1.10', 'reached'], V6: ['0.00', '-1.10', 'reached'], V7: [null, null, 'unknown'], V8: [null, null, 'unknown'], V9: ['-1.80', null, 'unknown'], V10: ['-1.80', '4.20', 'noband'], V11: ['-4.21', '-0.01', 'reached'] };
const expectLinked = { W1: [['18.00', 'clear'], ['32.00', 'clear'], ['22.00', 'clear']], W2: [['18.00', 'clear'], ['2.50', 'close'], ['22.00', 'clear']], W3: [['36.00', 'clear'], ['-1.00', 'reached'], ['4.00', 'close']], W4: [['40.00', 'clear'], ['15.00', 'clear'], ['0.00', 'reached']], W5: [['18.00', 'clear'], [null, 'unknown'], ['22.00', 'clear']] };
if (A.data.pmCases.length !== 11 || A.data.pmLinked.length !== 5) note('monitors', 'a fixture case is missing');
A.data.pmCases.forEach((c) => { const r = A.monitorCase(c), got = JSON.stringify([cents(r.change), cents(r.dist), r.state]); if (got !== JSON.stringify(expectOne[c.id])) note('monitors', c.id + ' gives ' + got); });
A.data.pmLinked.forEach((w) => { const got = JSON.stringify(w.limits.map((c) => { const r = A.monitorCase(c); return [cents(r.dist), r.state]; })); if (got !== JSON.stringify(expectLinked[w.id])) note('monitors', w.id + ' gives ' + got); });

for (const screen of screens) for (const scenario of scenarios) for (const view of views) {
  for (const [theme, density, lang] of [['classical', 'standard', 'en'], ['grace', 'compact', 'zh'], ['winter', 'comfortable', 'en']]) {
    const where = [screen, scenario, view, theme, density, lang].join('/');
    let html;
    try { html = A.render({ screen, scenario, view, theme, density, lang }); } catch (err) { note(where, 'threw ' + err.message); continue; }
    renders++;
    if (/undefined|NaN|\[object Object\]/.test(html)) note(where, 'leaks ' + html.match(/.{30}(undefined|NaN|\[object Object\]).{30}/)[0]);
    if (/\{\{/.test(html)) note(where, 'contains {{');
    if (!/^<div class="app[^"]*" data-theme="[^"]*" data-density="[^"]*" lang="[^"]*" style="[^"]*--st-info-bd: [^"]*">/.test(html)) note(where, 'token variables are cut off in the style attribute');
    (html.match(/class="[^"]*"/g) || []).forEach((m) => m.slice(7, -1).split(/\s+/).forEach((c) => { if (c && !known.has(c)) unknown.set(c, where); }));
    (html.match(/href="#\/([\w-]*)"/g) || []).forEach((m) => { const t = m.slice(8, -1); if (!A.screens[t]) note(where, 'link to missing screen "' + t + '"'); });
    /* every <table> must have exactly one header row and no merged cells */
    (html.match(/<table[\s\S]*?<\/table>/g) || []).forEach((t) => {
      if ((t.match(/<thead>/g) || []).length !== 1) note(where, 'table without a single thead');
      if (/colspan|rowspan/.test(t)) note(where, 'table with merged cells');
      const cols = (t.match(/<thead><tr>([\s\S]*?)<\/tr>/)[1].match(/<th /g) || []).length;
      (t.match(/<tr>[\s\S]*?<\/tr>/g) || []).slice(1).forEach((r) => { const n = (r.match(/<t[hd][ >]/g) || []).length; if (n !== cols) note(where, 'row has ' + n + ' cells, header has ' + cols); });
    });
    /* every chart needs an accessible name */
    (html.match(/<svg class="chart"[^>]*>/g) || []).forEach((s) => { if (!/aria-label="[^"]{20,}"/.test(s)) note(where, 'chart without a description'); });
    /* privacy: Home, the widget and the attention list never show a health value, a clinic or a laboratory name */
    if (['home', 'account', 'widget', 'attention', 'proposals', 'said', 'said-change', 'differs', 'case-close', 'at-once', 'stated', 'tasks', 'task-item', 'inbox', 'rules'].includes(screen) && /Maple Diagnostics|Lakeside Clinic|mmol|mg\/dL|cholesterol|atorvastatin/i.test(html)) note(where, 'health detail outside Health');
    /* offline: the copy keeps its own coverage gap and never claims full coverage */
    if (screen === 'home' && scenario === 'offline') {
      const missing = lang === 'zh' ? ['您处于离线状态', '自周三 21:00 起断开', '9 个来源中的 8 个'] : ['You are offline', 'off since Wed 21:00', '8 of 9 sources'];
      missing.forEach((t) => { if (!html.includes(t)) note(where, 'offline copy does not say "' + t + '"'); });
      if (/9<small> of 9|9 of 9|full coverage|Full coverage through 07:05\./.test(html)) note(where, 'offline copy claims full coverage');
    }
    /* an urgent notice stands above every count and opens its item; without one there is no trace */
    if (screen === 'home') {
      const at = html.search(/Urgent notice in Health|健康中有一条紧急通知/), counts = html.indexOf('Attention counts');
      if (scenario === 'urgent' ? at < 0 || at > counts || !html.includes('href="#/notice"') : at >= 0) note(where, 'urgent notice is missing, too low, or shown without cause');
    }
    /* an item marked urgent that could not be filed stays neutral; a missing mark never closes a notice */
    if (screen === 'states') {
      const line = (html.match(/An item marked urgent could not be filed\.<\/b>[^<]*/) || [''])[0];
      if (!line) note(where, 'the unfiled urgent line is missing');
      if (/health|clinic|laborator|vehicle|Avery|Morgan/i.test(line)) note(where, 'the unfiled urgent line gives a hint');
    }
    if (screen === 'notice' && scenario !== 'first' && !/A newer report no longer carries the mark[\s\S]{0,120}Stays first and says so\. You decide\./.test(html)) note(where, 'the notice does not say that a missing mark leaves it open');
    /* Visit Brief: every section is named, and an empty one says "Not recorded", never "none" */
    if (screen === 'visit' && scenario !== 'first') {
      ['Reason for visit', 'Symptoms', 'Diagnoses', 'Procedures', 'Allergies', 'Reactions', 'Medicines', 'Measurements', 'Results', 'Imaging', 'Orders', 'Family history', 'Left out', 'printed'].forEach((t) => { if (!html.includes(t)) note(where, 'Visit Brief lacks "' + t + '"'); });
      if (/>\s*(None|No known allergies)\s*</i.test(html)) note(where, 'Visit Brief says none');
      const rows = (html.match(/Maple Diagnostics, corrected|Lakeside Clinic Lab, final/g) || []).length;
      if (rows !== 12) note(where, 'Visit Brief shows ' + rows + ' of 12 result rows with source and status');
    }
    if (screen === 'monitors' && scenario !== 'first') {
      ['Product A', 'Product B', 'Product C', 'S&P 500', 'Hang Seng', 'CAD/CNY', 'Cloud capacity'].forEach((t) => { if (!html.includes(t)) note(where, 'monitors lack "' + t + '"'); });
    }
    /* a flag is information: no wording that suggests a trade */
    if (['monitors', 'states', 'home', 'brief', 'rules'].includes(screen) && /\b(buy|sell|hedge|recommend(ed)? to|you should trade)\b/i.test(html)) note(where, 'wording that suggests a trade');
    /* emergency card: all ten fields in two languages; an empty field says "Not recorded", never "None" without a dated statement */
    if (screen === 'card' && scenario !== 'first') {
      ['Name and date of birth', '17 May 1980', '过敏及反应', 'Allergies and reactions', 'Medicines in use', 'Prescribed, use not recorded', 'Conditions', 'Implants and devices', 'Emergency contact', 'Doctor', 'Record reference', 'Last refreshed', '未记录不代表没有'].forEach((t) => { if (!html.includes(t)) note(where, 'card lacks "' + t + '"'); });
      if ((html.match(/<span>Not recorded<\/span>/g) || []).length < 3 || />\s*(None|No known allergies|无)\s*</.test(html)) note(where, 'card turns an empty field into "none"');
      if (/health.card number: |version code/i.test(html)) note(where, 'card shows a health-card number');
    }
    /* an accepted claim is corrected, never undone (Specification 17.2) */
    if (screen === 'review' && scenario !== 'first') {
      const acc = html.slice(html.indexOf('Accepted 16:20'), html.indexOf('Rejected 16:20'));
      if (/<span>Undo<\/span>/.test(acc) || !/<span>Correct<\/span>/.test(acc)) note(where, 'an accepted claim offers Undo or lacks Correct');
    }
    /* a gap is never hidden by what is recorded (Specification 20.7) */
    if (screen === 'card' && scenario !== 'first' && !/Allergy A \(invented\)[\s\S]{0,200}1 more entry has no current value[\s\S]{0,300}Not available: Clinic portal/.test(html)) note(where, 'card does not show gaps beside a recorded entry');
    if (screen === 'profile' && scenario !== 'first' && !/1<\/b> current[\s\S]{0,120}1 without a current value/.test(html)) note(where, 'profile does not show a gap beside a recorded entry');
    /* "no urgent finding" needs every page read: compare the sentence with the file list (Specification 20.9) */
    if (screen === 'intake' && scenario !== 'first') {
      const list = html.slice(html.indexOf('Intake ledger'));
      const unread = (list.match(/<span>(Partial|On hold|In progress|Error)<\/span>/g) || []).length, closed = (list.match(/Not opened, not copied/g) || []).length;
      const said = html.match(/(\d+) files? (?:are|is) not fully read, (\d+) (?:was|were) not opened/);
      if (unread + closed > 0 && /No urgent finding was marked/.test(html)) note(where, 'intake says no urgent finding although files are unread');
      if (unread + closed > 0 && (!said || +said[1] !== unread || +said[2] !== closed)) note(where, 'intake does not count its unread files: list ' + unread + ' and ' + closed);
    }
    if (screen === 'ami' && scenario !== 'first') {
      if (/No source marked anything as urgent/.test(html)) note(where, 'review says nothing is urgent without its condition');
      const heads = (html.match(/<h3>(\d+) /g) || []).length;
      if (heads !== 12) note(where, 'review shows ' + heads + ' of 12 sections');
      if (html.indexOf('call 911') < 0 || html.indexOf('call 911') > html.indexOf('Before you start')) note(where, 'emergency line is not first');
    }
    if (screen === 'proposals' && scenario !== 'first') {
      const c = html.slice(html.indexOf('<h2>A corrected appointment'), html.indexOf('<h2>A list approved'));
      if (!/Revision 1 stays in force/.test(c) || !/Keep revision 1/.test(c) || /Drops /.test(c)) note(where, 'a waiting correction hides the approved appointment or gives it a drop date');
    }
    /* sign-in and the pages that allow an AI client (Specification 21.3, 21.8) */
    /* mail on request: one button per provider, never a start from a busy one, no button without a mail account */
    if (screen === 'home') {
      const row = (html.match(/<section class="mbs"[\s\S]*?<\/section>/) || [''])[0];
      if (scenario === 'first' ? row : (row.match(/class="mb"/g) || []).length !== 2) note(where, 'mail buttons are missing, or stand without a mail account');
      if (['day02', 'urgent'].includes(scenario) && !/<a class="mb" href="#\/mail-read"/.test(row)) note(where, 'a busy mail button could start a second run');
      if (scenario === 'offline' && (row.match(/disabled/g) || []).length !== 2) note(where, 'a mail button works offline');
    }
    /* the way to sign out: one tap from Today, first on All of Aidar and in Settings */
    if (screen === 'home' && !/<a class="scope"[^>]*href="#\/account"/.test(html)) note(where, 'Today has no way to the account sheet');
    if (['account', 'services', 'settings'].includes(screen)) {
      const main = screen === 'account' ? html.slice(html.indexOf('role="dialog"')) : html.slice(html.indexOf('<main'));
      const out = main.search(/<span>(Sign out|退出登录)<\/span>/), next = main.search(screen === 'services' ? /href="#\/service/ : screen === 'settings' ? /Appearance and language/ : /href="#\/settings"/);
      if (out < 0 || (next >= 0 && out > next)) note(where, 'Sign out is missing or not first');
      if (scenario === 'offline' && !/<button[^>]* disabled[^>]*><span>(Sign out|退出登录)<\/span>/.test(main)) note(where, 'offers to sign out without a connection');
    }
    if (screen === 'mail-setup' && scenario !== 'first') ['paid extra usage', 'an instruction and no lock', 'Saving starts nothing', 'The token itself ends only when you delete it in Claude'].forEach((t) => { if (!html.includes(t)) note(where, 'the setup does not say "' + t + '"'); });
    if (screen === 'signin-refused' && (/@|Avery|Morgan|Riley|Assistant [A-Z]/.test(html) || !html.includes('class="acct"'))) note(where, 'the refused page names a person or lacks the number');
    if (['signin', 'signin-refused', 'allow', 'allow-more'].includes(screen)) {
      if (/class="tabbar|class="side"|href="#\/(?!signin)/.test(html)) note(where, 'a page outside the session leads into Aidar');
      if (/<input|type="password"/.test(html)) note(where, 'asks for something to be typed');
    }
    if (screen === 'signin' && /Avery|Morgan|Riley/.test(html)) note(where, 'sign-in names a person');
    if (screen === 'allow') {
      const part = (h) => { const i = html.indexOf('<h2>' + h); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
      const areas = part('What it may read and write'), health = part('Health<'), answer = part('Your answer');
      const names = (cls) => (areas.match(/<tr><th scope="row"[\s\S]*?<\/tr>/g) || []).filter((r) => !/aria-checked="false"/.test(r) && /<span>Yes<\/span>/.test(r.match(/<td[\s\S]*?<\/td>/g)[cls])).map((r) => r.match(/>([^<]+)<span class="cell-s"/)[1]).join(', ');
      if (!/Not included/.test(health) || !/Not included/.test(answer) || /aria-checked="true"/.test(health) || /[Hh]ealth/.test(areas.replace('A file that is not sorted yet may be about health.', '').replace(/“What you say” can hold words about health\.[^<]*/, ''))) note(where, 'health is on, or mixed with the other areas, before the person chose it');
      if (!answer.includes('<dt>Reads</dt><dd>' + names(0) + '</dd>') || !answer.includes('<dt>Writes</dt><dd>' + names(1) + '</dd>')) note(where, 'the answer does not repeat the switches: ' + names(0) + ' | ' + names(1));
      if (!/A file that is not sorted yet may be about health/.test(areas)) note(where, 'does not say that an unsorted Inbox file may be about health');
      if (!/Aidar does not check the words\. An entry needs access to health only when the assistant says whose health it concerns, or adds it to a case or an entry that is already marked/.test(areas)) note(where, 'does not say what decides whether a statement needs access to health');
      if (!/After you withdraw it, it still stands in your log/.test(areas) || /until you (mark|withdraw)/.test(areas)) note(where, 'suggests that withdrawing an entry hides its words');
      if (!/assistant-c\.example/.test(part('Assistant C asks')) || !/<span>Refuse<\/span>/.test(answer) || !/<span>Allow this<\/span>/.test(answer)) note(where, 'the address or one of the two answers is missing');
      if (/Morgan/.test(html)) note(where, 'offers or names a person whose health this account cannot give');
    }
    /* the mark of a client stands at its address, never at its name (Specification 21.8) */
    if (screen === 'signin' && /Assistant [A-Z]/.test(html)) note(where, 'sign-in names an AI client');
    if (['allow', 'allow-more'].includes(screen)) {
      const row = (n) => (html.match(new RegExp('<tr><th scope="row"[^>]*>' + n + '<[\\s\\S]*?</tr>')) || [''])[0];
      if (!row('Name') || /class="st /.test(row('Name')) || !/Its own word/.test(row('Name'))) note(where, 'a mark or a word of trust stands at the name of a client');
      if (!/<span>Verified<\/span>/.test(row('Address')) || /class="st /.test(row('Your answer goes to') + row('Access until now'))) note(where, 'the mark of a client is not at its address only');
      if (!/leaves Aidar and is kept under the terms/.test(html) || !/What it can never do/.test(html) || !/<span>ends \d\d:\d\d<\/span>/.test(html)) note(where, 'no notice that the data leaves Aidar, no list of what is never possible, or no end of the request');
      if (html.indexOf('leaves Aidar and is kept') > html.indexOf('<h2>Your answer')) note(where, 'the notice stands after the answer');
    }
    if (screen === 'allow-more' && scenario !== 'first') {
      const part = (h) => { const i = html.indexOf('<h2>' + h); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
      const answer = part('Your answer'), health = part('Health<');
      if (!/Keep as it is/.test(answer)) note(where, 'no way to keep the present access');
      if (!/Basics, Search and history/.test(answer) || !/Meeting notes/.test(answer)) note(where, 'the answer does not state the whole access');
      if (/aria-checked="true"/.test(health) || !/Not included/.test(health) || !/Not included/.test(answer)) note(where, 'health is on before the person chose it');
      if (/>Add<|Add health records/.test(health)) note(where, 'offers a health right that the client did not ask for');
    }
    /* the four screens added last: every number follows from the rows */
    if (screen === 'graph' && scenario !== 'first') {
      const L = A.graphLinks, list = html.slice(html.indexOf('The same links as a list'), html.indexOf('Links by source'));
      L.forEach((l) => { if (!list.includes(l[0]) || !list.includes(l[5])) note(where, 'the list lacks the link to ' + l[0]); });
      const stateOf = (l) => A.linkState(l).join(' ');
      if (stateOf(['', '', '', '', 'disputed']) !== 'partial Disputed' || stateOf(['', '', '', '', 'disputed', '', 1]) !== 'partial Disputed' || stateOf(['', '', '', '', 'suggested', '', 1]) !== 'proposed Suggested' || stateOf(['', '', '', '', 'supported', '', 1]) !== 'ok Confirmed with evidence against it') note(where, 'a link reads as another state than it has');
      const was = L[3][4]; L[3][4] = 'disputed';
      const alt = A.screens.graph({}).body, altList = alt.slice(alt.indexOf('The same links as a list'), alt.indexOf('Links by source')); L[3][4] = was;
      if (!/<span>Disputed<\/span>/.test(altList) || /<span>Suggested<\/span>/.test(altList) || !/3 confirmed · 0 suggested · 1 disputed/.test(alt)) note(where, 'a disputed link is listed or counted as another one');
      if ((list.match(/<tr><th scope="row"/g) || []).length !== L.length || !list.includes('<span>' + L.length + ' links</span>')) note(where, 'map and list do not hold the same links');
    }
    if (screen === 'timeline' && scenario !== 'first') {
      const R = A.timelineRows, count = (y) => (html.match(new RegExp('<h2>' + y + '</h2><div class="panel-r"><span>(\\d+) event')) || [])[1];
      ['2027', '2026'].forEach((y) => { if (+count(y) !== R.filter((r) => r[0] === y).length) note(where, 'wrong number of events for ' + y + ': ' + count(y)); });
      if (!html.includes('All <b>' + R.length + '</b>')) note(where, 'the filter does not count all events');
    }
    if (screen === 'expenses' && scenario !== 'first') {
      /* the expected answers of FX-HEALTH-CALC, block health_expenses */
      const M = A.healthMoney, cents = M.invoices.map((i) => A.healthSum(i.id));
      const got = JSON.stringify([cents.map((s) => [s.net, s.you, s.ins, s.back, s.open]), M.claims.map((c) => { const s = A.claimSum(c); return [c.approved, s.paid, s.late, s.state]; }), M.benefits.map(A.benefitLeft)]);
      const want = JSON.stringify([[[36000, 5000, 15000, 0, 15000], [9000, 9000, 0, 6000, 0], [3500, 0, 0, 0, 3500]], [[20000, 15000, 5000, 'part'], [6000, 6000, 0, 'paid'], [null, 0, null, 'waiting']], [74000, null, null]]);
      if (got !== want) note(where, 'the expenses are not those of fixture FX-HEALTH-CALC: ' + got);
      if (!html.includes('2 of 3 covers have no figure') || !html.includes('1 not fully paid, 1 waiting')) note(where, 'covers without a figure or claims without a decision are not counted apart');
      const own = M.payments.find((p) => p.claim), kept = own.cur; own.cur = 'EUR';
      const odd = A.claimSum(M.claims.find((c) => c.id === own.claim)); if (kept === undefined) delete own.cur; else own.cur = kept;
      if (odd.paid !== null || odd.late !== null || odd.state !== 'unsure') note(where, 'a claim paid in another currency shows an amount');
      /* the seven states of a claim (Data Design 12); a payment without a claim makes only an unsettled claim uncertain */
      const one = (approved, decided, id) => A.claimSum({ id: id || 'none', inv: 'HI-3', approved: approved, decided: decided }).state;
      if (JSON.stringify([one(null, null), one(null, 'Mon'), one(0, 'Mon'), one(100, 'Mon')]) !== '["waiting","noamount","nothing","unpaid"]') note(where, 'a state of a claim is not the one of the contract');
      M.payments.push({ inv: 'HI-1', by: 'insurer', to: 'provider', c: 100 }, { inv: 'HI-2', by: 'insurer', to: 'patient', c: 100 });
      const loose = M.claims.map((c) => { const s = A.claimSum(c); return [s.paid, s.late, s.state]; }); M.payments.splice(-2);
      if (JSON.stringify(loose) !== '[[null,null,"unsure"],[6000,0,"paid"],[null,null,"waiting"]]') note(where, 'a payment without a claim is assigned to one: ' + JSON.stringify(loose));
      if (!/leaves out 1 claim without a certain amount/.test(html)) note(where, 'a figure does not say what it leaves out');
      if (!/Of the 150\.00 open, 50\.00 is approved by the insurer/.test(html) || !/after the claim to Plan 1 of Sat 9 Jan/.test(html) || !/claimed 30\.00/.test(html)) note(where, 'the sentence of the opened invoice, the earlier claim or the claimed amount is wrong');
      if (/185\.00/.test(html)) note(where, 'two currencies are added');
      if (!/150\.00<\/div><div class="fig-l">open, CAD/.test(html) || !/35\.00<\/div><div class="fig-l">open, USD/.test(html)) note(where, 'the open amounts do not stand apart per currency');
      if ((html.match(/<b>Not chosen<\/b>/g) || []).length !== 1) note(where, 'a tax choice is filled in or missing');
    }
    if (screen === 'client') {
      if (/class="tabbar|class="side"/.test(html)) note(where, 'the picture of an AI client has the shell of the web app');
      if (/<span>(Approve|Confirm|Accept)/.test(html)) note(where, 'an AI client offers an approval');
      const talk = html.split('design reference')[0];
      if (/cholesterol|LDL|Maple|Lakeside|health scope|not allowed to read health/i.test(talk)) note(where, 'a client without health access hints at a health record');
      if (scenario !== 'first') {
        if (!/Written in your log as this assistant reported it, and read back\./.test(talk) || !/not confirmed by you/.test(talk) || !/Nothing else\. Renewal 2027 stays version 6/.test(talk)) note(where, 'a statement does not read as reported, or it changes something');
        if (!/Saved for your review\. It is not a fact yet\./.test(talk) || /Recorded and read back|Recorded in Aidar/i.test(talk)) note(where, 'a new date from an AI client is not held for review');
      }
      if (/gave no record for this\.(?!( Not every source could be read\.)? This client does not see everything)/.test(html)) note(where, 'an empty answer without the neutral line');
    }
    /* what a person said in an AI client and has not confirmed (Specification 16.4 and 20.16) */
    if (screen === 'said' && scenario !== 'first') {
      const n = A.said.length, h = A.said.filter((x) => x.health);
      if (!html.includes('<span>' + n + ' in all</span>') || !html.includes('<b class="num">' + h.length + '</b>')) note(where, 'the numbers of waiting items do not follow from the rows');
      h.forEach((x) => { if (html.includes(x.t) || html.includes(x.k + ' ·')) note(where, 'a health statement shows its content outside Health: ' + x.k); });
      if (/[Ss]ymptom|[Hh]eadache|chest|Tablet|[Aa]llerg/.test(html)) note(where, 'a word about a health statement stands outside Health');
      const line = html.indexOf('Something you said waits for you.');
      if (line < 0 || line > html.indexOf('<h2>Waiting for you')) note(where, 'the neutral line does not stand first');
      const help = html.indexOf('get medical help now or call your local emergency number');
      if (help < 0 || help > line) note(where, 'the safety text does not stand before the line');
      A.said.filter((x) => !x.health).forEach((x) => { if (!html.includes(x.t) || (x.missing.length && !html.includes('Needs: ' + x.missing.join(', ')))) note(where, 'an entry or its missing field is not shown: ' + x.t); });
      if (!/disabled aria-label="Confirm\. Available after you choose the currency"/.test(html)) note(where, 'an entry with a missing field can be confirmed');
      if (!/aria-checked="false" aria-label="Make this rule active as well"/.test(html)) note(where, 'a rule is made active without a choice of its own');
      if (!/It counts only after you confirm it here/.test(html)) note(where, 'does not say that nothing counts before the confirmation');
    }
    if (screen === 'said-health' && scenario !== 'first') {
      const guide = html.indexOf('call 911'), yes = html.indexOf('severe or getting worse</span>'), ask = html.indexOf('Needs your answer'), rest = html.indexOf('<h2>Also waiting');
      if (!(guide >= 0 && guide < yes && yes < ask && ask < rest)) note(where, 'the guidance, the severe symptom and the open question do not stand first in this order');
      const severe = html.slice(yes, ask);
      if (/<span>Confirm<\/span>/.test(severe) || !/href="#\/urgent-entry"/.test(severe)) note(where, 'a severe symptom can be confirmed like any other');
      if (!/disabled aria-label="Confirm\. Available after you answer the question"/.test(html)) note(where, 'a symptom without an answer can be confirmed');
      A.said.filter((x) => x.health).forEach((x) => { if (!html.includes(x.t)) note(where, 'a waiting health statement is not shown: ' + x.k); });
      /* a condition or a dose that may be felt now stands with the symptoms (Data Design 05, rule 8) */
      const felt = A.saidOrder(A.said).filter((x) => x.felt);
      if (!felt.length || felt.some((x) => html.indexOf(x.t) > rest) || !/disabled aria-label="Confirm\. Available after you say that you do not feel it now"/.test(html)) note(where, 'a condition that may be felt now stands too low or can be confirmed without the answer');
    }
    if (screen === 'urgent-entry') {
      if (!(html.indexOf('Get medical help first') >= 0 && html.indexOf('Get medical help first') < html.indexOf('Whom is it about'))) note(where, 'the guidance does not stand before the entry');
      if (!/Aidar alerts nobody/.test(html)) note(where, 'does not say that Aidar alerts nobody');
      const page = html.split('design reference')[0];
      if (/Tight chest/.test(page) || /role="radio" aria-checked="true"/.test(page)) note(where, 'chooses a person or shows words before the person did');
      if (!/<button[^>]* disabled[^>]*><span>Record as urgent<\/span>/.test(page)) note(where, 'can record before a person is chosen');
      if (scenario === 'offline' && (!/You are offline\. Nothing can be recorded now\./.test(page) || /<button(?![^>]* disabled)[^>]*><span>(Record as urgent|It is not severe)<\/span>/.test(html))) note(where, 'offers to record without a connection');
    }
    /* facts, changes and reports that a person stated or asked for (contract rows A-49 to A-58) */
    if (scenario !== 'first') {
      const must = {
        health: ['call 911', 'Said, not confirmed'],
        stated: ['Not in any verified total', 'Said by you only', 'Two people are never merged'],
        'said-change': ['Now and proposed', 'Not yet at the provider', 'Aidar puts nothing back.', 'issuer-b.example/terms', 'The one of Fri 12 Mar', 'Keep Thu 18 Mar', 'Keep Fri 19 Mar', 'not write to this calendar'],
        differs: ['Keep Thu 18 Mar, the calendar', 'Keep Fri 19 Mar, Aidar', 'Send Fri 19 Mar to the calendar', 'The earlier day holds', 'They put nothing back', 'It is not known what became of'],
        'case-close': ['Closing ends none of them', 'Only you close it', 'no verified fact and no evidence'],
        'at-once': ['Off at the start, for every client and every kind', 'Every change of something that Aidar holds', 'every member of the workspace sees them', 'English and Chinese', 'No assistant can read or change one', 'or one without a type', 'Not available without the right to search'],
        said: ['Why it waits although a switch is on'],
        agenda: ['Day not verified', 'Aidar cancels nothing and asks once.'],
        tasks: ['Aidar does not guess which one is newer.'],
        sources: ['and only after the name was read', 'What counts at once'],
        attention: ['Choose the amount', 'Choose the day'],
        'task-item': ['stays open there', 'Your word is not enough here', 'Never called done'],
        'own-health': ['call 911', 'not confirmed by a laboratory', 'never a diagnosis', 'Do you feel it at this moment?', 'Never added to the values of Apple Health'],
        topic: ['A tracking topic, not a diagnosis', 'Reading of an assistant', 'Public medical knowledge', 'Withheld'],
        report: ['An edition is never changed', 'It is no source and no evidence', 'Combined review and medical review'],
        'family-change': ['It stays unknown until you say it', 'learns nothing of your list', 'They cannot be merged'],
        inbox: ['Whose is it?', 'Does it concern health?', 'Do not read it'],
        trend: ['No result is linked to this name'],
        rules: ['Ended', 'saved as not verified']
      }[screen];
      (must || []).forEach((t) => { if (!html.includes(t)) note(where, 'lacks "' + t + '"'); });
      if (screen === 'health' && html.indexOf('call 911') > html.indexOf('statements wait for you')) note(where, 'the safety text does not stand above what waits');
      if (screen === 'report') {
        /* the number of added records follows from the rows of the table */
        const t = html.slice(html.indexOf('Changes between the two reports'), html.indexOf('Covered and missing'));
        if (!/9 results/.test(t) || !/Laboratory, 3/.test(t) || !/: 13 added, 1 changed, 0 no longer current\./.test(html)) note(where, 'the figure of changes does not follow from its rows');
      }
      if (screen === 'own-health' && !new RegExp('<span>' + (html.match(/aria-label="Health facts that the person reported"[\s\S]*?<\/table>/) || [''])[0].split('<tr><th scope="row"').slice(1).length + ' facts</span>').test(html)) note(where, 'the number of reported facts does not follow from the rows');
    }
    if (screen === 'client' && scenario !== 'first') {
      const safe = html.indexOf('get medical help now or call your local emergency number'), refuse = html.indexOf('I cannot do that here. Nothing has changed.');
      if (safe < 0 || safe > refuse) note(where, 'the safety words do not come first after a symptom');
      if (!/Waiting for you in Aidar\. It counts only after you confirm it there\./.test(html)) note(where, 'an entry that waits has no sentence of its own');
    }
    /* tenant isolation: household B never appears beside household A */
    if (scenario !== 'first' && /Avery Chan|Sam Chan/.test(html)) note(where, 'household B name in a household A screen');
    if (scenario === 'first' && /Avery Chen|Morgan|Riley|Northwind|Harbourline|Dana Lopez|Jordan Patel|Maple Diagnostics|Lakeside/.test(html)) note(where, 'household A detail shown to the household B user');
  }
}
unknown.forEach((where, c) => note(where, 'class "' + c + '" has no CSS rule'));
console.log('renders: ' + renders);
if (problems.length) { console.log('PROBLEMS: ' + problems.length); [...new Set(problems)].slice(0, 60).forEach((p) => console.log(' - ' + p)); process.exit(1); }
console.log('ALL CHECKS PASS');
