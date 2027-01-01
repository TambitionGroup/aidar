/* Layout checks and screenshots for the mockups. Needs Playwright with Chromium.
   Run: node docs/rc9/ux/mockups/tools/shots.js check     layout assertions only
        node docs/rc9/ux/mockups/tools/shots.js shots     assertions, then PNG files in ../screenshots */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const out = path.join(root, 'screenshots');
const mode = process.argv[2] || 'check';
const url = (o) => 'file://' + path.join(root, 'index.html') + '?chrome=0&scenario=' + (o.scenario || 'seeded') + '&theme=' + (o.theme || 'classical') + '&density=' + (o.density || 'standard') + '&lang=' + (o.lang || 'en') + '&view=' + (o.view || 'phone') + '#/' + (o.screen || 'home');
const SIZE = { phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900], full: [390, 844] };

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  const errors = [];
  let checks = 0;
  /* four pages at a time; the order of the results does not matter */
  async function pool(jobs) { let i = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) await jobs[i++](); })); }
  let jobs = [];

  async function open(o, scale) {
    const [w, h] = SIZE[o.view || 'phone'];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale || 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(JSON.stringify(o) + ' ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(JSON.stringify(o) + ' ' + m.text()); });
    await page.goto(url(o));
    await page.waitForSelector('.app');
    return { ctx, page };
  }

  /* 1. Home first viewport: everything the Owner needs before scrolling ends above the tab bar. */
  for (const scenario of ['seeded', 'day02', 'next', 's05', 'quiet', 'first', 'offline', 'urgent']) for (const theme of ['classical', 'grace', 'winter']) for (const density of ['compact', 'standard', 'comfortable']) for (const lang of ['en', 'zh']) jobs.push(async () => {
    const o = { scenario, theme, density, lang };
    const { ctx, page } = await open(o);
    /* with an urgent notice the appointment row may run below the fold, except in Compact; the counts and the decision may not */
    const below = scenario === 'urgent' && density !== 'compact';
    const r = await page.evaluate((below) => {
      const q = (s) => document.querySelector(s);
      const tab = q('.tabbar').getBoundingClientRect().top;
      /* required above the fold: coverage, counts, the first decision and the next appointment */
      const last = (!below && q('section[aria-label="Next appointment"]')) || q('.dec');
      /* a text link or chip may be drawn smaller and carry its 44px hit area on ::after */
      const grow = (el, a, b) => { const cs = getComputedStyle(el, '::after'); return cs.position === 'absolute' && cs.content !== 'none' ? -(parseFloat(cs[a]) || 0) - (parseFloat(cs[b]) || 0) : 0; };
      const small = [...document.querySelectorAll('.app a, .app button')].filter((el) => { const b = el.getBoundingClientRect(); return b.top < tab && b.bottom > 0 && b.width > 0 && (b.height + grow(el, 'top', 'bottom') < 43.5 || b.width + grow(el, 'left', 'right') < 43.5); }).map((el) => (el.className || el.tagName) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
      const wide = [...document.querySelectorAll('.app *')].filter((el) => el.getBoundingClientRect().right > 390.5 && !el.closest('svg')).length;
      const tiny = [...document.querySelectorAll('.app *')].filter((el) => el.children.length === 0 && el.textContent.trim() && !el.closest('svg') && parseFloat(getComputedStyle(el).fontSize) < 12).length;
      const mail = q('section[aria-label="Read mail now"]');
      return { tab, mail: mail ? mail.getBoundingClientRect().bottom : 0, bottom: last.getBoundingClientRect().bottom, small, wide, tiny, hdr: q('.hdr').getBoundingClientRect().height };
    }, below);
    checks++;
    const where = [scenario, theme, density, lang].join('/');
    if (r.bottom > r.tab + 0.5) problems.push(where + ': first viewport overflows by ' + Math.round(r.bottom - r.tab) + 'px');
    /* the two mail buttons stand above the tab bar too; only Comfortable, an urgent notice or the sign-in notice may push them down */
    if (r.mail > r.tab + 0.5 && density !== 'comfortable' && !['urgent', 'next'].includes(scenario)) problems.push(where + ': the mail buttons run below the tab bar by ' + Math.round(r.mail - r.tab) + 'px');
    if ((scenario === 'first') !== (r.mail === 0)) problems.push(where + ': the mail buttons are missing, or stand without a mail account');
    if (r.small.length) problems.push(where + ': tap targets under 44px: ' + [...new Set(r.small)].slice(0, 4).join(', '));
    if (r.wide) problems.push(where + ': ' + r.wide + ' elements overflow the 390px width');
    if (r.tiny) problems.push(where + ': ' + r.tiny + ' text elements under 12px');
    await ctx.close();
  });
  await pool(jobs);
  jobs = [];

  /* 2. Every screen: no horizontal overflow, no text under 12px, no undersized targets, at 390px. */
  const screens = ['home', 'account', 'attention', 'item', 'evidence', 'renewal', 'trip', 'agenda', 'meeting', 'review', 'knowledge', 'wiki', 'history', 'health', 'exam', 'trend', 'visit', 'notice', 'inbox', 'services', 'service', 'brief', 'log', 'search', 'sources', 'states', 'widget', 'monitors', 'tasks', 'proposals', 'activity', 'stats', 'rules', 'settings', 'profile', 'intake', 'meds', 'due', 'ami', 'card', 'summaries', 'sync', 'family', 'signin', 'allow', 'allow-more', 'graph', 'timeline', 'expenses', 'client', 'said', 'said-health', 'urgent-entry', 'said-change', 'differs', 'case-close', 'at-once', 'stated', 'task-item', 'own-health', 'topic', 'report', 'family-change', 'signin-refused', 'signin-end', 'mail-read', 'mail-setup'];
  for (const screen of screens) for (const density of ['compact', 'comfortable']) jobs.push(async () => {
    const o = { screen, density, view: 'full', theme: density === 'compact' ? 'grace' : 'winter' };
    const { ctx, page } = await open(o);
    const r = await page.evaluate(() => {
      const wide = [...document.querySelectorAll('.app *')].filter((el) => el.getBoundingClientRect().right > 390.5 && !el.closest('svg') && !el.closest('.wg')).map((el) => el.className || el.tagName);
      const tiny = [...document.querySelectorAll('.app *')].filter((el) => el.children.length === 0 && el.textContent.trim() && !el.closest('svg') && parseFloat(getComputedStyle(el).fontSize) < 11.5).map((el) => el.className || el.tagName);
      /* a chip is drawn 36px tall and carries a 44px hit area on ::after */
      const hit = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el, '::after'); const on = cs.position === 'absolute' && cs.content !== 'none'; const g = (x, y) => on ? -(parseFloat(cs[x]) || 0) - (parseFloat(cs[y]) || 0) : 0; return { w: b.width + g('left', 'right'), h: b.height + g('top', 'bottom') }; };
      /* a word that does not fit its table cell is cut in the middle: measure each cell with breaking inside words switched off */
      const cut = [...document.querySelectorAll('.app .tbl th, .app .tbl td')].filter((el) => { if (!el.textContent.trim()) return false; el.style.overflowWrap = 'normal'; const cs = getComputedStyle(el), box = el.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(el); const c = rg.getBoundingClientRect(); const bad = c.right > box.right - parseFloat(cs.paddingRight) + 0.6 || c.left < box.left + parseFloat(cs.paddingLeft) - 0.6; el.style.overflowWrap = ''; return bad; }).map((el) => '"' + el.textContent.trim().slice(0, 28) + '"');
      const small = [...document.querySelectorAll('.app a.btn, .app button, .app a.li, .app a.more, .app a.hbtn, .app a.tab, .app a.figc, .app .chip, .app a.dec-ev, .app a.seg-b')].filter((el) => { const b = hit(el); return b.w > 0 && (b.h < 43.5 || b.w < 43.5); }).map((el) => (el.className || el.tagName) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
      return { wide: [...new Set(wide)], tiny: [...new Set(tiny)], small: [...new Set(small)], cut: [...new Set(cut)] };
    });
    checks++;
    if (r.wide.length) problems.push(screen + '/' + density + ': overflow ' + r.wide.slice(0, 4).join(', '));
    if (r.tiny.length) problems.push(screen + '/' + density + ': small text ' + r.tiny.slice(0, 4).join(', '));
    if (r.small.length) problems.push(screen + '/' + density + ': small targets ' + r.small.slice(0, 5).join(', '));
    if (r.cut.length) problems.push(screen + '/' + density + ': word cut in a table cell ' + r.cut.slice(0, 6).join(', '));
    await ctx.close();
  });
  await pool(jobs);

  console.log('layout checks: ' + checks + ', script errors: ' + errors.length);
  errors.slice(0, 10).forEach((e) => console.log(' ! ' + e));
  if (problems.length) { console.log('PROBLEMS: ' + problems.length); problems.slice(0, 50).forEach((p) => console.log(' - ' + p)); } else console.log('ALL LAYOUT CHECKS PASS');

  if (mode === 'shots') {
    fs.mkdirSync(out, { recursive: true });
    const list = [
      ['01-home-seeded', {}], ['02-home-day02', { scenario: 'day02' }], ['03-home-next-morning', { scenario: 'next' }], ['04-home-five-items', { scenario: 's05' }],
      ['05-home-quiet', { scenario: 'quiet' }], ['06-home-first-use', { scenario: 'first' }], ['07-home-offline', { scenario: 'offline' }],
      ['08-home-grace-compact', { theme: 'grace', density: 'compact' }], ['09-home-winter-comfortable', { theme: 'winter', density: 'comfortable' }], ['10-home-zh', { lang: 'zh' }],
      ['11-home-full', { view: 'full' }], ['12-attention', { screen: 'attention', scenario: 's05', view: 'full' }], ['13-item', { screen: 'item', scenario: 's05', view: 'full' }], ['14-evidence', { screen: 'evidence', scenario: 's05' }],
      ['15-renewal', { screen: 'renewal', view: 'full' }], ['16-agenda', { screen: 'agenda', view: 'full' }], ['17-meeting-brief', { screen: 'meeting', view: 'full' }], ['18-claim-review', { screen: 'review', view: 'full' }],
      ['19-knowledge', { screen: 'knowledge', view: 'full' }], ['20-wiki', { screen: 'wiki', view: 'full' }], ['21-history', { screen: 'history', view: 'full' }], ['22-health', { screen: 'health', view: 'full' }],
      ['23-exam', { screen: 'exam', view: 'full' }], ['24-result-history', { screen: 'trend', view: 'full' }], ['25-visit-brief', { screen: 'visit', view: 'full' }], ['26-inbox', { screen: 'inbox', view: 'full' }],
      ['27-services', { screen: 'services', view: 'full' }], ['28-service-workspace', { screen: 'service', scenario: 's05', view: 'full' }], ['29-morning-brief', { screen: 'brief', view: 'full' }], ['30-daily-log', { screen: 'log', view: 'full' }],
      ['31-search', { screen: 'search', view: 'full' }], ['32-sources', { screen: 'sources', view: 'full' }], ['33-states', { screen: 'states', view: 'full' }], ['34-widget', { screen: 'widget', scenario: 's05', view: 'full' }],
      ['35-tablet-home', { view: 'tablet' }], ['36-desktop-home', { view: 'desktop' }], ['37-desktop-evidence', { view: 'desktop', screen: 'evidence', scenario: 's05' }], ['38-no-access', { screen: 'item', scenario: 'first' }], ['39-trip', { screen: 'trip', view: 'full' }],
      ['40-home-urgent', { scenario: 'urgent' }], ['41-urgent-notice', { screen: 'notice', scenario: 'urgent', view: 'full' }],
      ['42-monitors', { screen: 'monitors', view: 'full' }],
      ['43-tasks-and-dates', { screen: 'tasks', view: 'full' }],
      ['44-proposals', { screen: 'proposals', view: 'full' }],
      ['45-activity', { screen: 'activity', view: 'full' }],
      ['46-statistics', { screen: 'stats', view: 'full' }],
      ['47-rules', { screen: 'rules', view: 'full' }],
      ['48-settings', { screen: 'settings', view: 'full' }],
      ['49-health-profile', { screen: 'profile', view: 'full' }],
      ['50-health-intake', { screen: 'intake', view: 'full' }],
      ['51-medicines', { screen: 'meds', view: 'full' }],
      ['52-due', { screen: 'due', view: 'full' }],
      ['53-medical-review', { screen: 'ami', view: 'full' }],
      ['54-emergency-card', { screen: 'card', view: 'full' }],
      ['55-health-summaries', { screen: 'summaries', view: 'full' }],
      ['56-apple-health-sync', { screen: 'sync', view: 'full' }],
      ['57-family-space', { screen: 'family', view: 'full' }],
      ['58-sign-in', { screen: 'signin' }], ['59-allow-ai-client', { screen: 'allow', view: 'full' }], ['60-ai-client-asks-for-more', { screen: 'allow-more', view: 'full' }], ['61-sign-in-zh', { screen: 'signin', lang: 'zh' }],
      ['62-graph', { screen: 'graph', view: 'full' }], ['63-health-timeline', { screen: 'timeline', view: 'full' }], ['64-health-expenses', { screen: 'expenses', view: 'full' }], ['65-ai-client', { screen: 'client', view: 'full' }],
      ['66-said-in-an-ai-client', { screen: 'said', view: 'full' }], ['67-health-statements-waiting', { screen: 'said-health', view: 'full' }], ['68-record-something-urgent', { screen: 'urgent-entry', view: 'full' }],
      ['69-changes-you-asked-for', { screen: 'said-change', view: 'full' }], ['70-said-by-you', { screen: 'stated', view: 'full' }], ['71-one-open-item', { screen: 'task-item', view: 'full' }], ['72-reported-by-you', { screen: 'own-health', view: 'full' }],
      ['73-health-topic', { screen: 'topic', view: 'full' }], ['74-kept-health-reports', { screen: 'report', view: 'full' }], ['75-change-the-family-record', { screen: 'family-change', view: 'full' }],
      ['76-mail-read-on-request', { screen: 'mail-read', scenario: 'day02', view: 'full' }], ['77-mail-buttons-setup', { screen: 'mail-setup', view: 'full' }], ['78-account-not-listed', { screen: 'signin-refused', view: 'full' }], ['79-account-not-listed-zh', { screen: 'signin-refused', lang: 'zh' }], ['80-microsoft-sign-in-ends', { screen: 'signin-end', scenario: 'next', view: 'full' }],
      ['81-aidar-and-the-calendar-differ', { screen: 'differs', view: 'full' }], ['82-closing-a-case', { screen: 'case-close', view: 'full' }], ['83-what-counts-at-once', { screen: 'at-once', view: 'full' }], ['84-account-sheet', { screen: 'account' }]
    ];
    await pool(list.map(([name, o]) => async () => {
      const { ctx, page } = await open(o, 2);
      await page.screenshot({ path: path.join(out, name + '.png'), fullPage: o.view === 'full' });
      await ctx.close();
    }));
    console.log('screenshots: ' + list.length + ' in ' + out);
  }
  await browser.close();
  if (problems.length || errors.length) process.exit(1);
})();
