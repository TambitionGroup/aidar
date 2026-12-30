/* Smoke test for the mockups: renders every screen in every scenario and viewport and checks the markup.
   Run: node docs/rc9/ux/mockups/tools/smoke.js   (no dependencies) */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
['tokens', 'ui', 'data', 'i18n', 'screens-home', 'screens-more', 'screens-ops', 'screens-care', 'screens-access', 'app'].forEach((f) => require(path.join(root, 'js', f + '.js')));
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
    if (['home', 'widget', 'attention'].includes(screen) && /Maple Diagnostics|Lakeside Clinic|mmol|mg\/dL|cholesterol|atorvastatin/i.test(html)) note(where, 'health detail outside Health');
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
      ['Name and year of birth', '过敏及反应', 'Allergies and reactions', 'Medicines in use', 'Prescribed, use not recorded', 'Conditions', 'Implants and devices', 'Emergency contact', 'Doctor', 'Record reference', 'Last refreshed', '未记录不代表没有'].forEach((t) => { if (!html.includes(t)) note(where, 'card lacks "' + t + '"'); });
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
    if (['signin', 'allow', 'allow-more'].includes(screen)) {
      if (/class="tabbar|class="side"|href="#\/(?!signin)/.test(html)) note(where, 'a page outside the session leads into Aidar');
      if (/<input|type="password"/.test(html)) note(where, 'asks for something to be typed');
    }
    if (screen === 'signin' && /Avery|Morgan|Riley/.test(html)) note(where, 'sign-in names a person');
    if (screen === 'allow') {
      const part = (h) => { const i = html.indexOf('<h2>' + h); return i < 0 ? '' : html.slice(i, html.indexOf('</section>', i)); };
      const areas = part('What it may read and write'), health = part('Health<'), answer = part('Your answer');
      const names = (cls) => (areas.match(/<tr><th scope="row"[\s\S]*?<\/tr>/g) || []).filter((r) => !/aria-checked="false"/.test(r) && /<span>Yes<\/span>/.test(r.match(/<td[\s\S]*?<\/td>/g)[cls])).map((r) => r.match(/>([^<]+)<span class="cell-s"/)[1]).join(', ');
      if (!/Not included/.test(health) || !/Not included/.test(answer) || /aria-checked="true"/.test(health) || /[Hh]ealth/.test(areas)) note(where, 'health is on, or mixed with the other areas, before the person chose it');
      if (!answer.includes('<dt>Reads</dt><dd>' + names(0) + '</dd>') || !answer.includes('<dt>Writes</dt><dd>' + names(1) + '</dd>')) note(where, 'the answer does not repeat the switches: ' + names(0) + ' | ' + names(1));
      if (!/assistant-c\.example/.test(part('Assistant C asks')) || !/<span>Refuse<\/span>/.test(answer) || !/<span>Allow this<\/span>/.test(answer)) note(where, 'the address or one of the two answers is missing');
      if (/Morgan/.test(html)) note(where, 'offers or names a person whose health this account cannot give');
    }
    if (screen === 'allow-more' && !/Keep as it is/.test(html) && !/First request/.test(html)) note(where, 'no way to keep the present access');
    /* tenant isolation: household B never appears beside household A */
    if (scenario !== 'first' && /Avery Chan|Sam Chan/.test(html)) note(where, 'household B name in a household A screen');
    if (scenario === 'first' && /Avery Chen|Morgan|Riley|Northwind|Harbourline|Dana Lopez|Jordan Patel|Maple Diagnostics|Lakeside/.test(html)) note(where, 'household A detail shown to the household B user');
  }
}
unknown.forEach((where, c) => note(where, 'class "' + c + '" has no CSS rule'));
console.log('renders: ' + renders);
if (problems.length) { console.log('PROBLEMS: ' + problems.length); [...new Set(problems)].slice(0, 60).forEach((p) => console.log(' - ' + p)); process.exit(1); }
console.log('ALL CHECKS PASS');
