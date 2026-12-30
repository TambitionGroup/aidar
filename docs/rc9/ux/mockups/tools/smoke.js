/* Smoke test for the mockups: renders every screen in every scenario and viewport and checks the markup.
   Run: node docs/rc9/ux/mockups/tools/smoke.js   (no dependencies) */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
['tokens', 'ui', 'data', 'i18n', 'screens-home', 'screens-more', 'app'].forEach((f) => require(path.join(root, 'js', f + '.js')));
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
    /* Visit Brief: every section is named, and an empty one says "Not recorded", never "none" */
    if (screen === 'visit' && scenario !== 'first') {
      ['Reason for visit', 'Symptoms', 'Diagnoses', 'Procedures', 'Allergies', 'Reactions', 'Medicines', 'Measurements', 'Results', 'Imaging', 'Orders', 'Family history', 'Left out', 'printed'].forEach((t) => { if (!html.includes(t)) note(where, 'Visit Brief lacks "' + t + '"'); });
      if (/>\s*(None|No known allergies)\s*</i.test(html)) note(where, 'Visit Brief says none');
      const rows = (html.match(/Maple Diagnostics, corrected|Lakeside Clinic Lab, final/g) || []).length;
      if (rows !== 12) note(where, 'Visit Brief shows ' + rows + ' of 12 result rows with source and status');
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
