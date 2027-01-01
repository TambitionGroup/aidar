/* Export every mock view as a static artboard for the design canvas, with the canvas index.
   Usage: node tools/canvas.js <out dir> <stylesheet url>
   The stylesheet url is the address of css/aidar.css after it is uploaded to the canvas. */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
if (process.argv.length < 4) { console.error('usage: node tools/canvas.js <out dir> <stylesheet url>'); process.exit(2); }
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2]);
const blob = process.argv[3];
fs.mkdirSync(path.join(out, 'project'), { recursive: true });
const SIZE = { phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900], full: [390, 844] };
const B = [
  /* file, title, options, page */
  ['Main', 'Today · Fri 12 Feb 07:10 · first screen', {}, 0],
  ['02-today-at-work', 'Today · Fri 12 Feb 09:20 · calendar changed', { scenario: 'day02' }, 0],
  ['03-today-next-morning', 'Today · Sat 13 Feb 07:30 · next morning', { scenario: 'next' }, 0],
  ['04-today-five-items', 'Today · Mon 12 Apr 08:35 · five items', { scenario: 's05' }, 0],
  ['05-today-quiet', 'Today · verified quiet day', { scenario: 'quiet' }, 0],
  ['06-today-first-use', 'Today · first use, nothing connected', { scenario: 'first' }, 0],
  ['07-today-offline', 'Today · offline, stale copy', { scenario: 'offline' }, 0],
  ['40-today-urgent', 'Today · an urgent notice comes first', { scenario: 'urgent' }, 0],
  ['12-attention-list', 'Attention list · the five counted items', { screen: 'attention', scenario: 's05', view: 'full' }, 1],
  ['13-item-detail', 'Item detail', { screen: 'item', scenario: 's05', view: 'full' }, 1],
  ['14-evidence', 'Evidence sheet', { screen: 'evidence', scenario: 's05', view: 'full' }, 1],
  ['15-renewal-comparison', 'Home insurance renewal · comparison', { screen: 'renewal', view: 'full' }, 1],
  ['39-trip', 'Trip · a flight that moved', { screen: 'trip', view: 'full' }, 1],
  ['31-search', 'Search · strongest verified match', { screen: 'search', view: 'full' }, 1],
  ['16-agenda', 'Agenda', { screen: 'agenda', view: 'full' }, 2],
  ['17-meeting-brief', 'Meeting Brief', { screen: 'meeting', view: 'full' }, 2],
  ['18-claim-review', 'Meeting claim review', { screen: 'review', view: 'full' }, 2],
  ['19-knowledge', 'Knowledge', { screen: 'knowledge', view: 'full' }, 2],
  ['20-wiki-page', 'Wiki page · Northwind project', { screen: 'wiki', view: 'full' }, 2],
  ['21-two-clock-history', 'Two-clock history', { screen: 'history', view: 'full' }, 2],
  ['22-health', 'Health', { screen: 'health', view: 'full' }, 3],
  ['23-examination', 'One examination', { screen: 'exam', view: 'full' }, 3],
  ['24-result-history', 'Result history', { screen: 'trend', view: 'full' }, 3],
  ['25-visit-brief', 'Visit Brief', { screen: 'visit', view: 'full' }, 3],
  ['26-inbox', 'Inbox', { screen: 'inbox', view: 'full' }, 4],
  ['27-all-of-aidar', 'All of Aidar · 13 services', { screen: 'services', view: 'full' }, 4],
  ['28-service-workspace', 'Service workspace · home insurance', { screen: 'service', scenario: 's05', view: 'full' }, 4],
  ['29-morning-brief', 'Morning Brief', { screen: 'brief', view: 'full' }, 4],
  ['30-daily-log', 'Daily Log', { screen: 'log', view: 'full' }, 4],
  ['32-sources', 'Sources', { screen: 'sources', view: 'full' }, 4],
  ['33-state-designs', 'State designs', { screen: 'states', view: 'full' }, 5],
  ['34-widget', 'Home Screen widget', { screen: 'widget', scenario: 's05', view: 'full' }, 5],
  ['08-theme-grace-compact', 'Today · Grace & Light, compact', { theme: 'grace', density: 'compact' }, 5],
  ['09-theme-winter-comfortable', 'Today · Toronto Winter, comfortable', { theme: 'winter', density: 'comfortable' }, 5],
  ['10-today-chinese', 'Today · 中文界面', { lang: 'zh' }, 5],
  ['38-no-access', 'Outside the scope · not found', { screen: 'item', scenario: 'first' }, 5],
  ['41-urgent-notice', 'Urgent notice · the item behind it', { screen: 'notice', scenario: 'urgent', view: 'full' }, 3],
  ['35-ipad-today', 'iPad · Today, two columns', { view: 'tablet' }, 6],
  ['36-desktop-today', 'Desktop · Today, three columns', { view: 'desktop' }, 6],
  ['37-desktop-evidence', 'Desktop · list, detail, evidence', { view: 'desktop', screen: 'evidence', scenario: 's05' }, 6],
  ['11-today-whole-page', 'Today · the whole page', { view: 'full' }, 7],
  ['42-monitors', 'Product and market monitors', { screen: 'monitors', view: 'full' }, 4],
  ['43-tasks-and-dates', 'Tasks and dates', { screen: 'tasks', view: 'full' }, 2],
  ['44-proposals', 'Proposals', { screen: 'proposals', view: 'full' }, 2],
  ['45-activity', 'Activity and Run Log', { screen: 'activity', view: 'full' }, 4],
  ['46-statistics', 'Statistics', { screen: 'stats', view: 'full' }, 4],
  ['47-rules', 'Rules and approvals', { screen: 'rules', view: 'full' }, 4],
  ['48-settings', 'Settings', { screen: 'settings', view: 'full' }, 4],
  ['49-health-profile', 'Health profile', { screen: 'profile', view: 'full' }, 3],
  ['50-health-intake', 'Health intake', { screen: 'intake', view: 'full' }, 3],
  ['51-medicines', 'Medicines', { screen: 'meds', view: 'full' }, 3],
  ['52-due', 'Due and follow-up', { screen: 'due', view: 'full' }, 3],
  ['53-medical-review', 'Medical review', { screen: 'ami', view: 'full' }, 3],
  ['54-emergency-card', 'Emergency card, English and Chinese', { screen: 'card', view: 'full' }, 3],
  ['55-health-summaries', 'Health summaries and question sheet', { screen: 'summaries', view: 'full' }, 3],
  ['56-apple-health-sync', 'Apple Health sync', { screen: 'sync', view: 'full' }, 3],
  ['57-family-space', 'Family space', { screen: 'family', view: 'full' }, 3],
  ['58-sign-in', 'Sign-in', { screen: 'signin', view: 'full' }, 0],
  ['59-allow-ai-client', 'Allow an AI client', { screen: 'allow', view: 'full' }, 4],
  ['60-ai-client-asks-for-more', 'An AI client asks for more', { screen: 'allow-more', view: 'full' }, 4],
  ['61-sign-in-chinese', 'Sign-in · 中文界面', { screen: 'signin', lang: 'zh', view: 'full' }, 5],
  ['62-cross-drive-graph', 'Cross-drive graph', { screen: 'graph', view: 'full' }, 2],
  ['63-health-timeline', 'Health timeline', { screen: 'timeline', view: 'full' }, 3],
  ['64-health-expenses', 'Health expenses', { screen: 'expenses', view: 'full' }, 3],
  ['65-ai-client', 'The same records in an AI client', { screen: 'client', view: 'full' }, 4],
  ['66-said-in-an-ai-client', 'Said in an AI client · waiting for you', { screen: 'said', view: 'full' }, 2],
  ['67-health-statements-waiting', 'Health statements that wait', { screen: 'said-health', view: 'full' }, 3],
  ['68-record-something-urgent', 'Record something urgent', { screen: 'urgent-entry', view: 'full' }, 3],
  ['69-changes-you-asked-for', 'Changes you asked for · now and after', { screen: 'said-change', view: 'full' }, 2],
  ['70-said-by-you', 'Said by you · facts without a document', { screen: 'stated', view: 'full' }, 4],
  ['71-one-open-item', 'One open item and its states', { screen: 'task-item', view: 'full' }, 2],
  ['72-reported-by-you', 'Health facts reported by you', { screen: 'own-health', view: 'full' }, 3],
  ['73-health-topic', 'One health topic', { screen: 'topic', view: 'full' }, 3],
  ['74-kept-health-reports', 'Kept health reports', { screen: 'report', view: 'full' }, 3],
  ['75-change-the-family-record', 'Change the family record', { screen: 'family-change', view: 'full' }, 3],
  ['76-mail-read-on-request', 'Mail read on request · Outlook beside Gmail', { screen: 'mail-read', scenario: 'day02', view: 'full' }, 0],
  ['77-mail-buttons-setup', 'Mail buttons · setup', { screen: 'mail-setup', view: 'full' }, 0],
  ['78-account-not-listed', 'Sign-in · account not on the list', { screen: 'signin-refused', view: 'full' }, 0],
  ['79-account-not-listed-chinese', 'Account not on the list · 中文界面', { screen: 'signin-refused', lang: 'zh', view: 'full' }, 5],
  ['80-microsoft-sign-in-ends', 'Microsoft sign-in ends · notice for the owner', { screen: 'signin-end', scenario: 'next', view: 'full' }, 0],
  ['81-aidar-and-the-calendar-differ', 'Aidar and the calendar differ', { screen: 'differs', view: 'full' }, 2],
  ['82-closing-a-case', 'Closing a case', { screen: 'case-close', view: 'full' }, 2],
  ['83-what-counts-at-once', 'What counts at once, per AI client', { screen: 'at-once', view: 'full' }, 5],
  ['84-account-sheet', 'Account sheet · sign out', { screen: 'account' }, 0]
];
const PAGES = [['today', 'Today'], ['evidence', 'Count to evidence'], ['knowledge', 'Agenda and knowledge'], ['health', 'Health'], ['services', 'Inbox and services'], ['states', 'States and themes'], ['large', 'iPad and desktop'], ['whole', 'Today, whole page']];
const ROUTE = { home: 'Main', account: '84-account-sheet', 'mail-read': '76-mail-read-on-request', 'mail-setup': '77-mail-buttons-setup', 'signin-refused': '78-account-not-listed', 'signin-end': '80-microsoft-sign-in-ends', attention: '12-attention-list', item: '13-item-detail', evidence: '14-evidence', renewal: '15-renewal-comparison', trip: '39-trip', agenda: '16-agenda', meeting: '17-meeting-brief', review: '18-claim-review', knowledge: '19-knowledge', wiki: '20-wiki-page', history: '21-two-clock-history', health: '22-health', exam: '23-examination', trend: '24-result-history', visit: '25-visit-brief', notice: '41-urgent-notice', inbox: '26-inbox', services: '27-all-of-aidar', service: '28-service-workspace', brief: '29-morning-brief', log: '30-daily-log', search: '31-search', sources: '32-sources', states: '33-state-designs', widget: '34-widget',
  monitors: '42-monitors', tasks: '43-tasks-and-dates', proposals: '44-proposals', activity: '45-activity', stats: '46-statistics', rules: '47-rules', settings: '48-settings', profile: '49-health-profile', intake: '50-health-intake', meds: '51-medicines', due: '52-due', ami: '53-medical-review', card: '54-emergency-card', summaries: '55-health-summaries', sync: '56-apple-health-sync', family: '57-family-space', signin: '58-sign-in', allow: '59-allow-ai-client', 'allow-more': '60-ai-client-asks-for-more', graph: '62-cross-drive-graph', timeline: '63-health-timeline', expenses: '64-health-expenses', client: '65-ai-client', said: '66-said-in-an-ai-client', 'said-health': '67-health-statements-waiting', 'urgent-entry': '68-record-something-urgent', 'said-change': '69-changes-you-asked-for', differs: '81-aidar-and-the-calendar-differ', 'case-close': '82-closing-a-case', 'at-once': '83-what-counts-at-once', stated: '70-said-by-you', 'task-item': '71-one-open-item', 'own-health': '72-reported-by-you', topic: '73-health-topic', report: '74-kept-health-reports', 'family-change': '75-change-the-family-record' };
const url = (o) => 'file://' + path.join(root, 'index.html') + '?chrome=0&scenario=' + (o.scenario || 'seeded') + '&theme=' + (o.theme || 'classical') + '&density=' + (o.density || 'standard') + '&lang=' + (o.lang || 'en') + '&view=' + (o.view || 'phone') + '#/' + (o.screen || 'home');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

(async () => {
  const browser = await chromium.launch();
  const boards = {}; const order = []; const report = [];
  const made = [];
  for (const [file, title, o, row] of B) {
    const [w, h] = SIZE[o.view || 'phone'];
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.goto(url(o));
    await page.waitForSelector('.app');
    const r = await page.evaluate((ROUTE) => {
      const app = document.querySelector('.app');
      const height = Math.ceil(app.getBoundingClientRect().height);
      const width = Math.ceil(app.getBoundingClientRect().width);
      const c = app.cloneNode(true);
      const vars = c.getAttribute('style') || '';
      c.removeAttribute('style');
      let links = 0, dead = 0;
      c.querySelectorAll('a[href]').forEach((a) => {
        const hr = a.getAttribute('href');
        if (hr.charAt(0) !== '#') return;
        const seg = hr.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
        if (ROUTE[seg]) { a.setAttribute('href', ROUTE[seg] + '.dc.html'); links++; } else { a.setAttribute('href', '#'); dead++; }
      });
      c.querySelectorAll('script, style').forEach((n) => n.remove());
      const handlers = []; c.querySelectorAll('*').forEach((n) => { for (const a of Array.from(n.attributes)) { if (/^on/i.test(a.name)) { handlers.push(a.name); n.removeAttribute(a.name); } } });
      const inlineVars = c.querySelectorAll('[style*="--"]').length;
      return { height, width, vars, html: c.outerHTML, links, dead, handlers: handlers.length, inlineVars, lang: app.getAttribute('lang') };
    }, ROUTE);
    await ctx.close();
    const W = o.view === 'tablet' ? 820 : o.view === 'desktop' ? 1440 : 390;
    const H = (o.view === 'full') ? r.height : h;
    const doc = '<!doctype html>\n<html lang="' + (r.lang === 'zh' || o.lang === 'zh' ? 'zh-Hans' : 'en') + '">\n<head>\n<meta charset="utf-8">\n<title>' + esc(title) + '</title>\n<script src="./support.js"></script>\n<link rel="stylesheet" href="' + blob + '">\n</head>\n<body>\n<x-dc>\n<helmet>\n<style>\nbody{margin:0}\n.app .main,.app .col{scrollbar-width:none}\n.app{' + r.vars.replace(/\s+/g, ' ').trim() + '}\n</style>\n</helmet>\n<div style="width: ' + W + 'px; height: ' + H + 'px; position: relative; overflow: hidden">\n' + r.html + '\n</div>\n</x-dc>\n<script type="text/x-dc" data-dc-script data-props=\'{"$preview":{"width":' + W + ',"height":' + H + '}}\'>\nclass Component extends DCLogic {\nrenderVals() {\nreturn {};\n}\n}\n</script>\n</body>\n</html>\n';
    if (/\{\{/.test(doc)) throw new Error(file + ' contains {{');
    const name = file + '.dc.html';
    fs.writeFileSync(path.join(out, 'project', name), doc);
    made.push({ name, title, W, H, row, links: r.links });
    report.push([name, W + 'x' + H, 'bytes ' + doc.length, 'links ' + r.links, 'dead ' + r.dead, 'handlers ' + r.handlers, 'inlineVars ' + r.inlineVars].join(' | '));
  }
  await browser.close();
  /* layout: one canvas page per group, frames in a row, 80 px apart */
  PAGES.forEach(([id], n) => {
    let x = 0;
    made.filter((m) => m.row === n).forEach((m) => { boards[m.name] = { x: x, y: 0, w: m.W, h: m.H, title: m.title, page: id, is_interactive: true }; order.push(m.name); x += m.W + 80; });
  });
  const canvas = { v: 3, createdOnFiles: { v: 1, at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }, title: 'Aidar iPhone-first mockups V1.0 RC1', launch: { view: 'canvas', page: 'today' }, pages: PAGES.map(([id, name]) => ({ id: id, name: name })), boards: boards, order: order, notes: {}, designSystems: [] };
  fs.writeFileSync(path.join(out, 'project', 'canvas.json'), JSON.stringify(canvas, null, 1));
  console.log(report.join('\n'));
  console.log('artboards: ' + made.length);
})().catch((e) => { console.error(e); process.exit(1); });
