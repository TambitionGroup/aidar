/* Aidar UX mockups - Meeting Brief, claim review, Knowledge, Wiki, two-clock history, Health, examination,
   result history, Visit Brief, Inbox and the Scriptable widget. Synthetic data only (shared RC9 fixtures).
   Texts marked "illustrative" in the specification are UX examples until the matching fixture is published. */
(function (A) {
  var U = A.ui, D = A.data;
  var S = (A.screens = A.screens || {});
  var num = U.num;
  var flagH = '<span class="st st-plain" style="color: var(--st-due-fg)">' + U.ico('tri', 12) + '<span>H</span></span>';
  var val = function (v, flagged) { return '<b class="num">' + v + '</b>' + (flagged ? ' ' + flagH : ''); };

  /* ---------- Meeting Brief: Fri 12 Feb 09:50, for the 10:00 occurrence (DAY-03) ---------- */
  S.meeting = function () {
    return {
      hdr: { title: 'Meeting Brief', sub: 'Northwind weekly review · Fri 12 Feb 10:00 to 10:45', back: 'agenda' }, tab: 'agenda',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('partial', 'Partial note history') + '<span class="dec-id">Prepared 09:50</span></div>' +
        '<h2 class="dec-t">One decision stands, one obligation is open</h2>' +
        '<p class="dec-l">The last meeting was Fri 5 Feb. Since then the review day is still recorded as Friday, your scope summary is not sent, and the organizer has not sent an agenda.</p>' +
        '<div class="dec-a wrap rowx">' + U.btn('Refresh brief', { kind: 'primary', icon: 'refresh' }) + U.btn('Open calendar', { ext: true }) + U.btn('Open notes', { kind: 'quiet', ext: true }) + '</div></section>' +
        U.figs([{ n: 1, l: 'confirmed decision' }, { n: 1, l: 'open obligation', c: 'var(--st-due-fg)' }, { n: 1, l: 'waiting on others', c: 'var(--st-waiting-fg)' }, { n: 1, l: 'unresolved question', c: 'var(--st-unknown-fg)' }, { n: 1, l: 'changed document' }, { n: 2, l: 'people' }]) +
        U.sec('Since the last meeting', '<span>Fri 5 Feb</span>', U.tbl({ cls: 'tbl-last', caption: 'What is recorded since the last meeting', cols: [{ h: 'Kind', w: 24 }, { h: 'Recorded fact', w: 44 }, { h: 'State and source', w: 32 }], rows: [
          ['Decision', 'Weekly review day is <b>Friday</b>', U.st('ok', 'Confirmed', { plain: true }) + '<span class="cell-s">Your statement, 1 Feb 09:00</span>'],
          ['Obligation', 'Send the revised scope summary<span class="cell-s">Owner: Avery · no due date</span>', U.st('due', 'Open', { plain: true }) + '<span class="cell-s">Meeting of 5 Feb</span>'],
          ['Waiting', 'Agenda from the organizer<span class="cell-s">Asked 10 Feb · review 17 Feb</span>', U.st('waiting', 'Not received', { plain: true }) + '<span class="cell-s">Dana Lopez</span>'],
          ['Question', 'Who sends the vendor summary?', U.st('unknown', 'Unresolved', { plain: true }) + '<span class="cell-s">Raised 5 Feb</span>'],
          ['Document', 'Scope summary draft, revision 2<span class="cell-s">Mail attachment · Wed 10 Feb</span>', U.st('partial', 'Changed', { plain: true }) + '<span class="cell-s">Outlook • Personal</span>']
        ] })) +
        U.sec('People in this meeting', '', U.tbl({ cls: 'tbl-last', caption: 'People in this meeting', cols: [{ h: 'Person', w: 32 }, { h: 'Role here', w: 30 }, { h: 'Told apart by', w: 38 }], rows: [
          ['Dana Lopez', 'Organizer', 'Northwind contact card'],
          ['Jordan Patel', 'Colleague', 'Northwind. Not the roofing contractor with the same name.']
        ] })) +
        U.sec('Coverage of this brief', U.st('partial', 'Partial', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Coverage of this brief', cols: [{ h: 'Source', w: 40 }, { h: 'Read', w: 34 }, { h: 'State', w: 26 }], rows: [
          ['Granola • Personal workspace', 'Folder Northwind, notes from 13 Jan', U.st('partial', 'Window only', { plain: true })],
          ['Outlook calendar • Personal primary', 'Snapshot 09:05', U.st('ok', 'Verified', { plain: true })],
          ['Gmail • Personal', 'Push, through 09:48', U.st('ok', 'Verified', { plain: true })],
          ['Outlook • Personal', 'Slot 09:00', U.st('ok', 'Verified', { plain: true })]
        ] }) + U.asof('Cutoff 09:50. Notes from 13 January 2027. Earlier notes cannot be read. An earlier decision may be missing: that is unknown, not none.')) +
        U.sec('Suggestions, not facts', '', U.li({ first: true, href: 'meeting', icon: 'diamond', t: 'Ask Dana Lopez for the agenda before 10:00', s: 'Because the agenda has been outstanding since 10 Feb.' }) +
          U.li({ href: 'meeting', icon: 'diamond', t: 'Give the scope summary a date', s: 'Because the obligation has no due date and cannot become overdue.' })) +
        '<p class="tiny muted">The brief is a snapshot. It never writes to the calendar, to tasks or to the notes. After the meeting, new notes are reviewed claim by claim before anything is recorded.</p>' +
        '<div class="rowx wrap">' + U.btn('Review claims after the meeting', { small: true, href: '#/review' }) + U.btn('Open Northwind page', { small: true, href: '#/wiki' }) + '</div>'
    };
  };

  /* ---------- Claim review: Fri 12 Feb 16:20 (DAY-03) ---------- */
  S.review = function () {
    var claim = function (kind, st, stText, title, meta, body, actions) {
      return '<section class="panel"><div class="dec-top"><span class="tag">' + kind + '</span>' + U.st(st, stText) + '</div>' +
        '<h2 class="ph2">' + title + '</h2><p class="dec-l muted">' + meta + '</p>' + body + (actions ? '<div class="rowx wrap" style="margin-top: 8px">' + actions + '</div>' : '') + '</section>';
    };
    return {
      hdr: { title: 'Review meeting claims', sub: 'Northwind weekly review · note revision 2 · observed 14:10', back: 'meeting' }, tab: 'agenda',
      body:
        U.sec('3 claims found in the revised note', '<span>16:20</span>',
          U.stack([{ n: 1, l: 'Accepted', c: 'var(--st-ok-fg)', icon: 'check' }, { n: 1, l: 'Rejected', c: 'var(--st-unavailable-fg)', icon: 'slash' }, { n: 1, l: 'Pending', c: 'var(--st-pending-fg)', icon: 'dots' }], 'Claims by review state: 1 accepted, 1 rejected, 1 pending.') +
          U.asof('Nothing from a meeting note becomes knowledge, a task or a calendar change until you accept it here.')) +
        claim('Decision', 'ok', 'Accepted 16:20', 'Weekly review moves to Monday, effective Mon 8 Feb', 'Note revision 2 · locator: section “Decisions”, item 1',
          '<p class="dec-l"><b>How does this relate to what Aidar knew?</b></p>' + U.seg(['Corrects earlier knowledge', 'A later change'], 0) +
          '<p class="small muted" style="margin-top: 6px">As a correction: Friday stays true for 1 to 7 Feb, Monday is true from 8 Feb, and Aidar records that it learned this today at 16:20. Earlier briefs keep what they said.</p>',
          U.btn('Open history', { small: true, href: '#/history' }) + U.btn('Correct', { small: true, aria: 'Correct the accepted decision. Both versions stay in the history' })) +
        claim('Action', 'unavailable', 'Rejected 16:20', 'Book a room for Mondays', 'Suggested from note revision 2 · no supporting line in the note',
          '<p class="small muted" style="margin-top: 4px">Rejected: nothing in the note supports it. A rejected claim stays rejected if the note is read again.</p>', U.btn('Undo', { small: true, kind: 'quiet' })) +
        claim('Action', 'pending', 'Pending', 'Send the revised schedule', 'Note revision 2 · locator: section “Actions”, item 1 · no owner · no due date',
          '<p class="small muted" style="margin-top: 4px">Shown on Today as one follow-up until you decide. It is not a task and it is not counted as due.</p>',
          U.btn('Accept as mine', { small: true, kind: 'primary' }) + U.btn('Correct', { small: true, aria: 'Correct. Change the text, the owner or the date before you accept' }) + U.btn('Defer', { small: true, aria: 'Defer. Ask again on a date you choose' }) + U.btn('Reject', { small: true })) +
        U.sec('What this review did', '', U.tbl({ cls: 'tbl-last', caption: 'Effects of this review', cols: [{ h: 'Effect', w: 46 }, { h: 'Count', w: 14, a: 'r' }, { h: 'Detail', w: 40 }], rows: [
          ['Decisions recorded', num('1'), 'Correction confirmed 16:20'],
          ['Knowledge versions', num('3'), '1 superseded, 2 current'],
          ['Proposals created', num('1'), 'Move the series to Mondays from 15 Feb. Needs its own approval.'],
          ['Tasks created', num('0'), 'No task is written without you'],
          ['Calendar occurrences moved', num('0'), 'The calendar is unchanged'],
          ['Earlier briefs changed', num('0'), 'The 06:00 edition is frozen']
        ] })) +
        U.note('info', '<b>What is stored.</b> The extracted claim, where it sits in the note and a digest of the note revision. The note text itself stays in Granola.')
    };
  };

  /* ---------- Knowledge: Wiki index, recently changed, Knowledge Health (Fri 12 Feb 16:25) ---------- */
  S.knowledge = function () {
    return {
      hdr: { title: 'Knowledge', sub: 'Wiki, history and Knowledge Health', back: 'home' }, tab: 'knowledge',
      body:
        U.seg(['Wiki', 'Graph', 'Knowledge Health'], 0) +
        '<a class="search" href="#/search" style="background: var(--panel); border-color: var(--line2); color: var(--ink2)">' + U.ico('search', 18) + '<span>Find a page, person, policy or project</span></a>' +
        U.sec('Pinned pages', U.more('All pages', '#/knowledge'),
          U.li({ first: true, href: 'wiki', icon: 'pin', t: 'Northwind project', s: 'Review day corrected today · 1 open obligation', r: U.st('ok', 'Confirmed', { plain: true }) }) +
          U.li({ href: 'renewal', icon: 'pin', t: 'Home insurance renewal 2027', s: 'Quote revision 2 · decision due 12 Apr', r: U.st('ok', 'Confirmed', { plain: true }) }) +
          U.li({ href: 'knowledge', icon: 'pin', t: 'Harbourline Insurance', s: '2 policies on 2 drives · 1 suggested link', r: U.st('proposed', 'Review', { plain: true }) })) +
        U.sec('Graph', U.more('Open the graph', '#/graph'), '<p class="small">Records of all sources with the links between them, as a map and as a list.</p>') +
        U.sec('Changed today', '<span>Fri 12 Feb</span>', U.tbl({ cls: 'tbl-last', caption: 'Wiki pages changed today', cols: [{ h: 'Page', w: 36 }, { h: 'What changed', w: 40 }, { h: 'Learned', w: 24, a: 'r' }], rows: [
          ['<a href="#/wiki">Northwind project</a>', 'Review day: Friday corrected to Monday from 8 Feb', num('16:20')],
          ['<a href="#/renewal">Home insurance renewal 2027</a>', 'Quote revision 2: 1,460.00 CAD', num('06:41')],
          ['<a href="#/knowledge">Harbourline Insurance</a>', 'Renewal reminder deferred to 13 Mar', num('12:35')]
        ] }) + U.asof('“Learned” is when Aidar recorded it. The date a fact took effect is shown on each page.')) +
        U.sec('Facts by how they are known', '', U.stack([{ n: 26, l: 'Source-confirmed', c: 'var(--s1)' }, { n: 9, l: 'Authored by you', c: 'var(--s3)' }, { n: 2, l: 'Proposed', c: 'var(--s2)' }], 'Facts by label: 26 source-confirmed, 9 authored by you, 2 proposed, 0 disputed.') +
          '<p class="small muted" style="margin-top: 6px">Disputed: <b class="num">0</b>. A disputed fact is never shown as current until you resolve it.</p>') +
        U.sec('Knowledge Health', U.st('ok', 'No open conflict', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Knowledge Health checks', cols: [{ h: 'Check', w: 50 }, { h: 'Open', w: 14, a: 'r' }, { h: 'Next step', w: 36 }], rows: [
          ['Sources verified', num('9 of 9'), '<a href="#/sources">Sources</a>'],
          ['Changes waiting to be read', num('0'), '<span class="muted">Verified</span>'],
          ['Ambiguous pairs', num('1'), '<a href="#/evidence">Tenant policy link</a>'],
          ['Meeting claims pending', num('1'), '<a href="#/review">Review claim</a>'],
          ['Claims without support', num('0'), '1 rejected today'],
          ['Conflicts between sources', num('0'), '1 resolved today'],
          ['References that cannot be opened', num('1'), 'A note from before 13 January'],
          ['Expected evidence missing', num('1'), '<a href="#/renewal">Payment record</a>']
        ] }) + U.asof('As of Fri 12 Feb 16:25. Pages are built from records. Editing a page never changes a record.'))
    };
  };

  /* ---------- Wiki page: the Northwind project after the 16:20 correction ---------- */
  S.wiki = function () {
    return {
      hdr: { title: 'Northwind project', sub: 'Wiki page · also Northwind, 北风项目', back: 'knowledge' }, tab: 'knowledge',
      body:
        '<section class="panel dec"><div class="dec-top">' + U.st('ok', 'Source confirmed') + '<span class="dec-id">Evidence to Fri 12 Feb 14:10</span></div>' +
        '<h2 class="dec-t">Weekly review day: Monday</h2>' +
        '<dl class="kv" style="margin-top: 6px"><dt>Current status</dt><dd>Monday, in effect since <b>Mon 8 Feb</b></dd><dt>What changed</dt><dd>Corrected from Friday today at 16:20</dd><dt>Next obligation</dt><dd>Send the revised scope summary, no due date</dd><dt>Waiting on</dt><dd>Dana Lopez, agenda, since 10 Feb</dd></dl>' +
        '<div class="dec-a wrap rowx">' + U.btn('Open history', { kind: 'primary', href: '#/history' }) + U.btn('Correct', {}) + U.btn('Add note', { kind: 'quiet' }) + '</div></section>' +
        U.sec('Then and now', U.more('Two clocks', '#/history'), U.tbl({ cls: 'tbl-last', caption: 'Weekly review day, then and now', cols: [{ h: 'View', w: 44 }, { h: 'Review day', w: 24 }, { h: 'Based on', w: 32 }], rows: [
          ['As known Thu 11 Feb', '<b>Friday</b>', 'Your statement, 1 Feb'],
          ['Current', '<b>Monday</b>', 'Note revision 2, confirmed today']
        ] }) + U.asof('Both answers are true: one is what Aidar knew then, the other is what it knows now.')) +
        U.sec('Facts on this page', '', U.tbl({ cls: 'tbl-last', caption: 'Facts on this page, each with its source and both dates', cols: [{ h: 'Fact', w: 26 }, { h: 'Value, dates and source', w: 44 }, { h: 'Label', w: 30 }], rows: [
          ['Weekly review day <span class="tag">Pinned</span>', 'Monday<span class="cell-s">In effect from Mon 8 Feb · learned Fri 12 Feb 16:20 · note revision 2 and your decision</span>', U.st('ok', 'Source-confirmed', { plain: true })],
          ['Organizer', 'Dana Lopez<span class="cell-s">Start not recorded · learned Mon 1 Feb · calendar series</span>', U.st('ok', 'Source-confirmed', { plain: true })],
          ['Open obligation', 'Send the revised scope summary<span class="cell-s">Since the meeting of Fri 5 Feb · learned Fri 5 Feb · note of 5 Feb · owner Avery, no due date</span>', U.st('due', 'Open', { plain: true })],
          ['Series change', 'Move the series to Mondays<span class="cell-s">Would apply from Mon 15 Feb · proposed Fri 12 Feb 16:20 · your review</span>', U.st('proposed', 'Proposed', { plain: true })],
          ['Follow-up from the note', 'Send the revised schedule<span class="cell-s">No owner, no due date · learned Fri 12 Feb 13:40 · note revision 1</span>', U.st('pending', 'Pending', { plain: true })]
        ] }) + U.asof('Each line names when it applies, when Aidar learned it and where it comes from. A pin keeps a line at the top. It never keeps a line whose source is gone.')) +
        U.sec('My notes', '<span>Written by you</span>',
          '<p class="dec-l">Ask whether the Monday slot is fixed for the quarter before moving the series.</p>' +
          '<p class="tiny muted" style="margin-top: 4px">Revision 2 · saved Fri 12 Feb 16:32. Your own text is kept through every rebuild of this page and is never used as evidence for a fact.</p>' +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Edit', { small: true }) + U.btn('Earlier versions · 2', { small: true, kind: 'quiet' }) + '</div>') +
        U.sec('Evidence · 3 items', U.more('Evidence map', '#/evidence'),
          U.li({ first: true, href: 'history', icon: 'doc', t: 'Your statement', s: 'Recorded Mon 1 Feb 09:00 · “Friday”' }) +
          U.li({ href: 'review', icon: 'mic', ext: true, t: 'Meeting note, revision 2', s: 'Granola • Personal workspace · observed Fri 12 Feb 14:10 · locator only' }) +
          U.li({ href: 'history', icon: 'shield', t: 'Your decision', s: 'Fri 12 Feb 16:20 · correction of earlier knowledge' })) +
        U.sec('Related', '', U.li({ first: true, href: 'meeting', icon: 'cal', t: 'Meeting Brief, Fri 12 Feb 10:00', s: 'Prepared 09:50 · partial note history' }) +
          U.li({ href: 'agenda', icon: 'shield', t: 'Proposal: move the series to Mondays', s: 'Awaiting your approval · nothing is written yet' }) +
          U.li({ href: 'knowledge', icon: 'people', t: 'Dana Lopez, Jordan Patel', s: 'People linked to this project' })) +
        '<p class="tiny muted">This page is rebuilt from records and evidence. If the meeting note is revoked and nothing else supports Monday, the page returns to Friday and no longer shows the correction.</p>'
    };
  };

  /* ---------- Two-clock history of one fact ---------- */
  S.history = function () {
    return {
      hdr: { title: 'History: weekly review day', sub: 'Northwind project · effective date and known-as-of date', back: 'wiki' }, tab: 'knowledge',
      body:
        U.seg(['Current', 'Effective on', 'As known then'], 2) +
        '<div class="cols2" style="gap: 8px"><div><div class="tiny muted">Effective on</div><div class="field"><span>Tue 9 Feb 2027</span>' + U.ico('cal', 16) + '</div></div><div><div class="tiny muted">As known on</div><div class="field"><span>Thu 11 Feb 2027</span>' + U.ico('cal', 16) + '</div></div></div>' +
        '<section class="panel dec"><div class="dec-top">' + U.st('stale', 'Earlier knowledge') + '<span class="dec-id">Question 1</span></div>' +
        '<h2 class="dec-t">Friday</h2><p class="dec-l">This is what Aidar knew on Thu 11 Feb about Tue 9 Feb. It was corrected on Fri 12 Feb at 16:20. Asked today, the answer for 9 Feb is <b>Monday</b>.</p></section>' +
        U.sec('Two clocks', '', U.bitemp({ label: 'Two rows on one date axis. As known from 1 February 09:00 until 12 February 16:20: Friday from 1 February onward. As known from 12 February 16:20: Friday from 1 to 8 February, Monday from 8 February. Three numbered markers show the three questions in the table below.',
          from: 1, to: 15, ticks: [1, 5, 8, 12, 15], rows: [
            { l1: 'Known 1 Feb', l2: 'until 12 Feb 16:20', segs: [{ a: 1, b: 15, c: 'var(--s1)', t: 'Friday', la: 'start' }] },
            { l1: 'Known from', l2: '12 Feb 16:20', segs: [{ a: 1, b: 8, c: 'var(--s1)', t: 'Friday', la: 'start' }, { a: 8, b: 15, c: 'var(--s2)', t: 'Monday', la: 'end' }] }
          ], marks: [{ row: 0, day: 9.5, n: '1' }, { row: 1, day: 9.5, n: '2' }, { row: 1, day: 5.5, n: '3' }] }) +
          U.legend([['background: var(--s1)', 'Friday'], ['background: var(--s2)', 'Monday'], ['border: 2px solid var(--ink); border-radius: 6px; background: var(--panel)', 'A question, numbered below']]) +
          U.tbl({ cls: 'tbl-last', caption: 'Three questions and their answers', cols: [{ h: 'No.', w: 10 }, { h: 'Effective on', w: 28 }, { h: 'As known on', w: 30 }, { h: 'Answer', w: 32 }], rows: [
            ['1', 'Tue 9 Feb', 'Thu 11 Feb', '<b>Friday</b><span class="cell-s">Earlier knowledge</span>'],
            ['2', 'Tue 9 Feb', 'Sat 13 Feb', '<b>Monday</b><span class="cell-s">Current</span>'],
            ['3', 'Fri 5 Feb', 'Sat 13 Feb', '<b>Friday</b><span class="cell-s">Current, earlier period</span>'],
            ['', 'Sun 31 Jan', 'Any date', U.st('unknown', 'Not recorded', { plain: true })]
          ] }) + U.asof('Dates are local days in Toronto time. The change takes effect at 00:00 on Mon 8 Feb.')) +
        U.sec('Versions kept', '', U.tbl({ cls: 'tbl-last', caption: 'Versions kept for this fact', cols: [{ h: 'Value', w: 20 }, { h: 'In effect', w: 34 }, { h: 'Known by Aidar', w: 46 }], rows: [
          ['Friday', 'From 1 Feb, no end', '1 Feb 09:00 to 12 Feb 16:20<span class="cell-s">Superseded, kept</span>'],
          ['Friday', '1 Feb to 8 Feb', 'From 12 Feb 16:20<span class="cell-s">Current</span>'],
          ['Monday', 'From 8 Feb, no end', 'From 12 Feb 16:20<span class="cell-s">Current</span>']
        ] })) +
        U.sec('What the correction touched', '', U.tbl({ cls: 'tbl-last', caption: 'Side effects of the correction', cols: [{ h: 'Area', w: 50 }, { h: 'Count', w: 14, a: 'r' }, { h: 'State', w: 36 }], rows: [
          ['Earlier briefs rewritten', num('0'), U.st('ok', 'Unchanged', { plain: true })],
          ['Calendar occurrences moved', num('0'), U.st('ok', 'Unchanged', { plain: true })],
          ['Tasks created', num('0'), U.st('ok', 'None', { plain: true })],
          ['Proposals awaiting approval', num('1'), U.st('approval', 'Yours', { plain: true })]
        ] })) +
        U.note('info', '<b>Correction or later change?</b> You confirmed this as a correction of earlier knowledge, so Monday applies back to 8 Feb. A later change would have applied only from the day you learned it.')
    };
  };

  /* ---------- Health: Fri 12 Feb 15:00, person in view Avery (DAY-05) ---------- */
  S.health = function (ctx) {
    var sc = A.scen(ctx);
    return {
      hdr: { title: 'Health', sub: 'Avery Chen · private to this person', back: 'home' }, tab: 'health',
      body:
        U.chips([U.ico('lock', 14) + ' Avery', 'Riley <span class="tiny">· delegate</span>'], 0) +
        (sc.urgent ? U.note('overdue', '<b>Urgent notice from a source.</b> Lakeside Clinic Laboratory marked one report urgent at 09:12. Contact the clinic or your doctor now. <a href="#/notice">Open the notice</a>') : '') +
        U.note('partial', '<b>Apple Health • iPhone Shortcut.</b> Last verified upload today 06:31. One slot was missed, Thu 21:00. Its readings arrived with the 06:31 upload and the missed slot stays on record. <a href="#/sync">Sync status</a>') +
        U.sec('Said, not confirmed', '<span>design reference</span>', U.note('overdue', '<b>If this is severe, sudden or getting worse, call 911 or go to the nearest emergency department now.</b> Aidar alerts nobody.') +
          U.li({ first: true, href: 'said-health', icon: 'heart', t: A.said.filter(function (x) { return x.health; }).length + ' statements wait for you', s: 'One may be severe. Nothing is recorded before you confirm it.', r: U.st('approval', 'Awaits you', { plain: true }) }) +
          U.asof('This block is here only while something waits, and only for the account that said it. The first lines stand while a symptom waits that is severe or whose severity was not said, or a condition or a dose that you may feel now.')) +
        U.sec('New since yesterday', '<span>4 records</span>',
          U.li({ first: true, href: 'exam', icon: 'doc', t: 'Blood tests, Wed 10 Feb', tag: 'Corrected', s: 'Maple Diagnostics · revision 3 registered today 13:30 · 1 result outside reference', r: U.st('due', 'Changed', { plain: true }) }) +
          U.li({ href: 'profile', icon: 'people', t: 'Visit, Fri 12 Feb', s: 'Assessment and plan are not recorded', r: U.st('partial', 'Incomplete', { plain: true }) }) +
          U.li({ href: 'meds', icon: 'ledger', t: 'Atorvastatin 10 mg tablet', s: 'Prescribed Fri 12 Feb. No dispensing or intake is recorded.', r: U.st('proposed', 'Prescribed only', { plain: true }) }) +
          U.li({ href: 'due', icon: 'cal', t: 'Repeat lipid panel in three months', s: 'Ordered Fri 12 Feb. Not scheduled, not performed.', r: U.st('pending', 'Ordered', { plain: true }) })) +
        U.sec('Key results compared', U.more('Trends', '#/trend'), U.tbl({ cls: 'tbl-last', caption: 'Key results compared with the previous examination', cols: [{ h: 'Test, mmol/L', w: 34 }, { h: '12 Aug 2026', w: 22, a: 'r' }, { h: '10 Feb 2027', w: 22, a: 'r' }, { h: 'Reference', w: 22, a: 'r' }], rows: [
          ['Total cholesterol', num('5.60') + ' ' + flagH, val('5.20'), num('&lt;5.20')],
          ['<a href="#/trend">LDL cholesterol</a>', num('3.90') + ' ' + flagH, val('3.60', true), num('&lt;3.50')],
          ['HDL cholesterol', num('1.20'), val('1.30'), num('&gt;1.00')],
          ['Triglycerides', num('1.90') + ' ' + flagH, val('1.60'), num('&lt;1.70')],
          ['Glucose, fasting', num('5.6') + ' ' + flagH, val('5.4'), num('3.9-5.5')]
        ] }) + U.asof('H is the laboratory’s own flag, copied from the report. Aidar does not judge results.')) +
        '<div class="rowx wrap">' + U.btn('Visit Brief', { kind: 'primary', href: '#/visit' }) + U.btn('Medical review', { icon: 'lock', href: '#/ami', aria: 'Medical review. Separate, and asks for your confirmation each time.' }) + U.btn('Emergency card', { href: '#/card' }) + U.btn('Record something urgent', { href: '#/urgent-entry' }) + '</div>' +
        U.sec('Health records', '', U.tbl({ cls: 'tbl-last', caption: 'Health record areas', cols: [{ h: 'Area', w: 40 }, { h: 'Records', w: 18, a: 'r' }, { h: 'Latest', w: 42 }], rows: [
          ['<a href="#/profile">Profile</a>', num('1'), '11 parts, 5 not recorded'],
          ['<a href="#/card">Emergency card</a>', num('1'), 'English and Chinese'],
          ['<a href="#/timeline">Timeline</a>', num('7'), 'Visit, Fri 12 Feb'],
          ['<a href="#/exam">Examinations</a>', num('3'), 'Wed 10 Feb, 2 laboratories'],
          ['<a href="#/meds">Medicines</a>', num('1'), 'Prescribed only'],
          ['<a href="#/due">Due and follow-up</a>', num('1'), 'Repeat lipid panel, about May'],
          ['<a href="#/expenses">Expenses</a>', num('2'), 'Walk-in clinic, Mon 18 Jan'],
          ['<a href="#/intake">Intake</a>', num('1'), 'Partially read'],
          ['<a href="#/summaries">Summaries</a>', num('6'), 'Topic, reports, lists'],
          ['<a href="#/visit">Visit Brief</a>', num('1'), 'Facts only'],
          ['<a href="#/family">Family space</a>', num('4'), 'People, shared summaries only']
        ] })) +
        '<p class="tiny muted">' + U.ico('eyeoff', 12) + ' Nothing on this screen appears on Home, in notifications or in the widget. They show counts only.</p>'
    };
  };

  /* ---------- One examination ---------- */
  S.exam = function () {
    var panels = D.exam.map(function (p) {
      return '<h3>' + p.name + '</h3>' + U.tbl({ caption: p.name, cols: [{ h: 'Test', w: 32 }, { h: 'Result', w: 24, a: 'r' }, { h: 'Reference', w: 22, a: 'r' }, { h: '12 Aug 2026', w: 22, a: 'r' }], rows: p.rows.map(function (r) {
        var res = r.missing ? U.st('unknown', 'Missing', { plain: true }) : val(U.esc(r.v), r.flag === 'H') + '<span class="cell-s">' + r.u + (r.corrected ? ' · corrected' : '') + (r.limit ? ' · below limit' : '') + '</span>';
        var prev = r.prev == null ? '<span class="muted">Not tested</span>' : num(U.esc(r.prev.replace(' H', ''))) + (/ H$/.test(r.prev) ? ' ' + flagH : '');
        return [(r.t === 'LDL cholesterol' ? '<a href="#/trend">' + r.t + '</a>' : r.t) + (r.missing ? '<span class="cell-s">Not performed, insufficient sample</span>' : ''), res, num(U.esc(r.ref)), prev];
      }) });
    }).join('');
    return {
      hdr: { title: 'Blood tests, Wed 10 Feb 2027', sub: 'Maple Diagnostics · report revision 3, corrected', back: 'health' }, tab: 'health',
      body:
        U.note('due', '<b>Corrected result.</b> LDL cholesterol was 3.10 in revision 2 and is <b>3.60 H</b> in revision 3. Every revision is kept and the latest is shown.') +
        U.figs([{ n: 9, l: 'results' }, { n: 4, l: 'panels' }, { n: 1, l: 'outside reference', c: 'var(--st-due-fg)' }, { n: 1, l: 'not performed', c: 'var(--st-unknown-fg)' }, { n: 3, l: 'revisions' }, { n: 2, l: 'laboratories that day' }]) +
        U.sec('Three dates, kept apart', '', '<dl class="kv"><dt>Collected</dt><dd><b>Wed 10 Feb 2027 08:10</b></dd><dt>Performed</dt><dd>Wed 10 Feb 2027</dd><dt>Reported</dt><dd>Thu 11 Feb 2027</dd><dt>Registered in Aidar</dt><dd>Fri 12 Feb 13:30, revision 3</dd></dl>') +
        U.sec('Report revisions', U.st('ok', 'Showing revision 3', { plain: true }), U.tbl({ cls: 'tbl-last', caption: 'Report revisions', cols: [{ h: 'Revision', w: 30 }, { h: 'Registered', w: 28 }, { h: 'Results', w: 18, a: 'r' }, { h: 'LDL', w: 24, a: 'r' }], rows: [
          ['1 · Preliminary', '10 Feb 18:00', num('2'), '<span class="muted">Not yet reported</span>'],
          ['2 · Final', '11 Feb 19:20', num('9'), '<span class="muted num">3.10</span>'],
          ['3 · Corrected', '12 Feb 13:30', num('9'), val('3.60', true)]
        ] })) +
        U.sec('Results', U.more('Compare', '#/trend'), panels +
          U.asof('“&lt;0.3” is shown as the laboratory wrote it. A result that was not performed is missing, never zero.')) +
        U.sec('Same day, another laboratory', '', U.li({ first: true, href: 'trend', icon: 'doc', t: 'Lakeside Clinic Laboratory, 15:40', s: '3 results · glucose 97 mg/dL is in another unit and is listed separately, not merged' })) +
        U.sec('Source', '', U.li({ first: true, href: 'exam', icon: 'doc', ext: true, t: 'Original report, revision 3', s: 'Opens the laboratory’s document at the row you came from' }) +
          U.li({ href: 'health', icon: 'people', t: 'Related visit, Fri 12 Feb', s: 'Incomplete: assessment and plan not recorded' })) +
        '<div class="rowx wrap">' + U.btn('Add to Visit Brief', { small: true, href: '#/visit' }) + U.btn('Correct a value', { small: true }) + U.btn('Print', { small: true, icon: 'print' }) + '</div>'
    };
  };

  /* ---------- Result history: one compatible series ---------- */
  S.trend = function () {
    return {
      hdr: { title: 'LDL cholesterol', sub: 'Avery · 2 results · mmol/L', back: 'exam' }, tab: 'health',
      body:
        U.chips(['LDL cholesterol', 'Total cholesterol', 'HDL', 'Triglycerides', 'Glucose'], 0) +
        U.sec('LDL cholesterol over time', '<span>mmol/L</span>',
          U.line({ label: 'LDL cholesterol in millimoles per litre. 12 August 2026: 3.90, flagged high. 10 February 2027: 3.60, flagged high. The reference is below 3.50.', min: 2.5, max: 4.5, ticks: [2.5, 3, 3.5, 4, 4.5], ref: [2.5, 3.5], refLabel: 'Reference below 3.50',
            pts: [{ v: 3.9, d: '12 Aug 2026', flag: true, show: true, t: '3.90 H' }, { v: 3.6, d: '10 Feb 2027', flag: true, show: true, t: '3.60 H' }] }) +
          U.legend([['background: var(--s1)', 'LDL cholesterol'], ['<span style="color: var(--st-due-fg); display: inline-flex">' + U.ico('tri', 12) + '</span>', 'Flagged H by the laboratory'], ['background: var(--ref); opacity: .35', 'Reference range']]) +
          U.tbl({ cls: 'tbl-last', caption: 'LDL cholesterol results', cols: [{ h: 'Collected', w: 30 }, { h: 'Result', w: 22, a: 'r' }, { h: 'Report', w: 48 }], rows: [
            ['12 Aug 2026', num('3.90') + ' ' + flagH, 'Maple Diagnostics, final'],
            ['<a href="#/exam">10 Feb 2027</a>', val('3.60', true), 'Maple Diagnostics, revision 3<span class="cell-s">Corrected from 3.10</span>']
          ], foot: ['Change', num('−0.30'), '−7.7% on the previous result'] }) +
          U.asof('As of Fri 12 Feb 15:00. The change is arithmetic on two results, not a clinical opinion. Tap a point to open its report.')) +
        U.sec('Tests you follow', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Tests that are followed and tests to choose from', cols: [{ h: 'Test', w: 40 }, { h: 'Results', w: 24 }, { h: 'Followed', w: 36 }], rows: [
          ['LDL cholesterol', num('2'), U.st('ok', 'Always', { plain: true }) + '<span class="cell-s">part of the standard set</span>'],
          ['Vitamin D (invented)', num('1'), U.st('ok', 'Added by you', { plain: true }) + '<div class="rowx wrap" style="margin-top: 6px">' + U.btn('End', { small: true, aria: 'End following Vitamin D' }) + '</div>'],
          ['“Iron test”', '<span class="muted">–</span>', U.st('ok', 'Added by you', { plain: true }) + '<span class="cell-s">No result is linked to this name.</span>'],
          ['Ferritin (invented)', num('1'), '<span class="muted">No</span><div class="rowx wrap" style="margin-top: 6px">' + U.btn('Follow', { small: true, aria: 'Follow Ferritin' }) + '</div>']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Follow a test by its name', { small: true, icon: 'plus' }) + '</div>' + U.asof('Choose from the standard set and from every test that has a result here. A name that Aidar does not know is kept as you wrote it and is never matched by itself.')) +
        U.sec('Glucose on Wed 10 Feb: two units', '', U.tbl({ cls: 'tbl-last', caption: 'Glucose results on the same day', cols: [{ h: 'Laboratory and time', w: 40 }, { h: 'Result', w: 22, a: 'r' }, { h: 'In the trend', w: 38 }], rows: [
          ['Maple Diagnostics, 08:10<span class="cell-s">Fasting</span>', val('5.4') + '<span class="cell-s">mmol/L</span>', U.st('ok', 'Yes', { plain: true })],
          ['Lakeside Clinic Laboratory, 15:40', val('97') + '<span class="cell-s">mg/dL</span>', U.st('unavailable', 'No, other unit', { plain: true })],
          ['Converted for reading only', '<span class="num">5.38</span><span class="cell-s">mmol/L</span>', '<span class="muted">Converted. The raw value is preserved.</span>']
        ] }) + U.asof('Results join one line only when test, unit and method match. Otherwise they are listed side by side.'))
    };
  };

  /* ---------- Visit Brief ---------- */
  S.visit = function () {
    var nr = '<span class="muted">Not recorded</span>', sm = function (t) { return '<span class="cell-s">' + t + '</span>'; };
    var row = function (test, status, value, unit, ref, before) { return [test + sm(status), value + (unit ? sm(unit) : ''), ref, before]; };
    var MD = 'Maple Diagnostics, corrected', LC = 'Lakeside Clinic Lab, final';
    var resCols = [{ h: 'Test, source, status', w: 33 }, { h: 'Result', w: 22, a: 'r' }, { h: 'Reference', w: 23, a: 'r' }, { h: 'Before', w: 22, a: 'r' }];
    return {
      hdr: { title: 'Visit Brief', sub: 'Avery Chen · recorded facts only', back: 'health' }, tab: 'health',
      body:
        U.note('info', '<b>Not recorded does not mean none.</b> It means Aidar holds no entry. Ask the person before relying on it, above all for allergies and medicines.') +
        U.seg(['English', '中文', 'Both'], 0) +
        '<section class="panel"><dl class="kv"><dt>Person</dt><dd>Avery Chen</dd><dt>Period</dt><dd>Since the last complete visit, Wed 10 Feb 2027, with earlier results beside</dd><dt>Prepared</dt><dd>Fri 12 Feb 2027, 15:05 EST, from recorded facts</dd><dt>Left out</dt><dd>1 section, by your choice: Measurements</dd></dl></section>' +
        U.sec('Every section of this brief', '<span>12</span>', U.tbl({ cls: 'tbl-last', caption: 'Sections of the Visit Brief and their state', cols: [{ h: 'Section', w: 42 }, { h: 'State', w: 58 }], rows: [
          ['Reason for visit', 'Recorded for 1 of 2 visits'],
          ['Symptoms you reported', nr],
          ['Diagnoses by a clinician', nr],
          ['Procedures', nr],
          ['Allergies', nr],
          ['Reactions', nr],
          ['Medicines, prescribed and used', '1 prescribed. Use not recorded.'],
          ['Measurements', U.st('partial', 'Left out', { plain: true }) + sm('Apple Health readings exist')],
          ['Results, now and before', '12 rows, all shown. 1 missing.'],
          ['Imaging findings', nr],
          ['Orders', '1 ordered, not performed'],
          ['Family history', nr]
        ] }) + '<div class="rowx" style="margin-top: 8px">' + U.btn('Choose sections', { small: true, icon: 'list' }) + '</div>') +
        U.sec('Visits and reasons', '', U.tbl({ cls: 'tbl-last', caption: 'Visits and recorded reasons', cols: [{ h: 'Visit', w: 34 }, { h: 'Reason', w: 28 }, { h: 'Not recorded', w: 38 }], rows: [
          ['Wed 10 Feb' + sm('Lakeside Clinic'), 'Annual check', '<span class="muted">Nothing missing</span>'],
          ['Fri 12 Feb', nr, 'Reason, assessment, plan']
        ] })) +
        U.sec('Medicines', '', U.tbl({ cls: 'tbl-last', caption: 'Medicines, prescribed against used', cols: [{ h: 'Medicine', w: 31 }, { h: 'Prescribed', w: 23 }, { h: 'Dispensed', w: 23 }, { h: 'Used', w: 23 }], rows: [['Atorvastatin 10 mg tablet', 'Fri 12 Feb', nr, nr]] })) +
        U.sec('Results from Maple Diagnostics', '<span>9 rows</span>', U.tbl({ cls: 'tbl-last', caption: 'Results from Maple Diagnostics with the values of 12 August 2026', cols: resCols, rows: [
          row('Total cholesterol', MD, val('5.20'), 'mmol/L', num('&lt;5.20'), num('5.60') + ' ' + flagH),
          row('LDL cholesterol', MD, val('3.60', true), 'mmol/L', num('&lt;3.50'), num('3.90') + ' ' + flagH),
          row('HDL cholesterol', MD, val('1.30'), 'mmol/L', num('&gt;1.00'), num('1.20')),
          row('Triglycerides', MD, val('1.60'), 'mmol/L', num('&lt;1.70'), num('1.90') + ' ' + flagH),
          row('ALT', MD, val('28'), 'U/L', num('7-40'), nr),
          row('AST', MD, val('24'), 'U/L', num('8-35'), nr),
          row('GGT', MD, U.st('unknown', 'Missing', { plain: true }), 'insufficient sample', num('10-60'), nr),
          row('hs-CRP', MD, val('&lt;0.3'), 'mg/L', num('&lt;1.0'), nr),
          row('Glucose, fasting', MD, val('5.4'), 'mmol/L', num('3.9-5.5'), num('5.6') + ' ' + flagH)
        ] }) + U.asof('Collected Wed 10 Feb 08:10. Corrected report, revision 3, issued Fri 12 Feb. Revision 2 gave LDL 3.10 with no flag. Before is Maple Diagnostics, 12 Aug 2026, final.')) +
        U.sec('Results from Lakeside Clinic Laboratory', '<span>3 rows</span>', U.tbl({ cls: 'tbl-last', caption: 'Results from Lakeside Clinic Laboratory', cols: resCols, rows: [
          row('Glucose', LC, val('97'), 'mg/dL', num('70-99'), nr),
          row('Urine glucose', LC, 'Negative', '', 'Negative', nr),
          row('Microscopy', LC, 'No casts seen', '', '<span class="muted">Not given</span>', nr)
        ] }) + U.asof('Collected and reported Wed 10 Feb. Another laboratory and unit, so it is not joined to the table above. H is the laboratory’s own flag.')) +
        U.sec('Orders', '', U.tbl({ cls: 'tbl-last', caption: 'Orders and their state', cols: [{ h: 'Order', w: 36 }, { h: 'Ordered', w: 32 }, { h: 'Performed', w: 32 }], rows: [['Repeat lipid panel in three months', 'Fri 12 Feb', 'Not performed']] })) +
        U.sec('My questions', '', '<p class="small muted">You have not written a question. Questions you add are printed as you wrote them.</p><div class="rowx" style="margin-top: 8px">' + U.btn('Add a question', { small: true, icon: 'plus' }) + '</div>') +
        U.sec('Evidence appendix', '<span>7 sources</span>', U.tbl({ cls: 'tbl-last', caption: 'Evidence appendix', cols: [{ h: 'Source', w: 40 }, { h: 'Date and state', w: 38 }, { h: 'Original', w: 22 }], rows: [
          ['Maple Diagnostics report', '10 Feb 2027, corrected, revision 3', '<a href="#/exam">Open</a>'],
          ['Lakeside Clinic Laboratory report', '10 Feb 2027, final', '<a href="#/exam">Open</a>'],
          ['Maple Diagnostics report', '12 Aug 2026, final', '<a href="#/exam">Open</a>'],
          ['Visit note, Lakeside Clinic', '10 Feb 2027, complete', '<a href="#/health">Open</a>'],
          ['Visit note', '12 Feb 2027, incomplete', '<a href="#/health">Open</a>'],
          ['Prescription, atorvastatin', '12 Feb 2027', '<a href="#/health">Open</a>'],
          ['Order, lipid panel', '12 Feb 2027', '<a href="#/health">Open</a>']
        ] }) + '<p class="tiny muted" style="margin-top: 6px">Links work only while you are signed in. A printed copy keeps the source and date, not the link.</p>') +
        '<div class="rowx wrap">' + U.btn('Print', { kind: 'primary', icon: 'print' }) + U.btn('Save PDF', {}) + '</div>' +
        '<p class="tiny muted">Every page ends with: Avery Chen, printed Fri 12 Feb 2027 15:06 EST, page number, and “Left out: Measurements”. No AI was used. Aidar does not diagnose or advise, and never sends a brief by itself.</p>'
    };
  };

  /* ---------- Urgent notice: the item behind the marker on Today. UX illustration, no fixture has one ---------- */
  S.notice = function (ctx) {
    var on = !!A.scen(ctx).urgent;
    return {
      hdr: { title: 'Urgent notice', sub: 'Avery Chen · private to this person', back: 'home' }, tab: 'health',
      body:
        (on ? '' : U.note('info', '<b>State design.</b> No urgent notice exists in this scenario. Choose the scenario “urgent notice” to see it on Today.')) +
        U.note('overdue', '<b>Contact the clinic or your doctor now.</b> If symptoms are severe or getting worse, call 911 or go to the nearest emergency department. Do not wait for Aidar or for an AI answer.') +
        U.sec('What the source says', '', '<p class="b" style="margin: 0 0 8px">“Urgent. Contact the ordering clinician today.”</p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Source of the urgent notice', cols: [{ h: 'Fact', w: 36 }, { h: 'Recorded', w: 64 }], rows: [
            ['Marked urgent by', 'Lakeside Clinic Laboratory'],
            ['On', 'Its report of Fri 12 Feb 2027, final'],
            ['Issued', 'Fri 12 Feb 09:12'],
            ['Recorded in Aidar', 'Fri 12 Feb 09:14'],
            ['Assessment by Aidar', 'None. The mark and the words are the source’s.']
          ] })) +
        '<div class="rowx wrap">' + U.btn('Open original report', { kind: 'primary', ext: true }) + U.btn('I have contacted them', { icon: 'check' }) + U.btn('Corrected or withdrawn', {}) + '</div>' +
        U.sec('When this leaves first place', '', U.tbl({ cls: 'tbl-last', caption: 'What ends the first place of an urgent notice', cols: [{ h: 'Event', w: 50 }, { h: 'Effect', w: 50 }], rows: [
          ['You record that you made contact', 'Leaves Today. Stays in Health with your time and note.'],
          ['You record that the source corrected or withdrew the mark', 'Leaves Today. Every step stays in the history.'],
          ['A newer report no longer carries the mark', 'Stays first and says so. You decide.'],
          ['You open it, wait, or sort the list', 'No effect. It stays first.']
        ] })) +
        '<p class="tiny muted">There is no Defer and no Hide. Today, notifications and the widget never show the value, the test or the clinic.</p>'
    };
  };

  /* ---------- Inbox ---------- */
  S.inbox = function (ctx) {
    var sc = A.scen(ctx);
    return {
      hdr: { title: 'Inbox', sub: 'Files and notes waiting to be filed', back: 'home' }, tab: 'inbox',
      body:
        '<div class="rowx wrap">' + U.btn('Upload', { kind: 'primary', icon: 'upload' }) + U.btn('Add a record', { icon: 'plus' }) + U.btn('Open Drive Inbox', { kind: 'quiet', ext: true }) + '</div>' +
        (sc.cov ? U.note('unavailable', '<b>Google Drive • Household is disconnected.</b> Files placed in its Inbox folders since Wed 10 Feb 21:00 are unknown. Uploads from this screen still work.') : '') +
        U.sec('Where a file goes', '', U.chips(['Personal', 'Vehicle', U.ico('lock', 14) + ' Health (Avery)'], -1) + '<p class="small muted" style="margin-top: 6px">Choose a destination when you upload. Health files are visible only to the person they belong to.</p>') +
        U.sec('This week', '<span>11 files</span>', U.stack([{ n: 2, l: 'Pending review', c: 'var(--st-pending-fg)', icon: 'dots' }, { n: 1, l: 'Partially read', c: 'var(--st-partial-fg)', icon: 'half' }, { n: 1, l: 'Processing', c: 'var(--s1)' }, { n: 7, l: 'Complete', c: 'var(--st-ok-fg)', icon: 'check' }], 'Inbox files this week by state: 2 pending review, 1 partially read, 1 processing, 7 complete, 0 failed.') +
          '<p class="small muted" style="margin-top: 6px">Failed: <b class="num">0</b>. Open items: <b class="num">3</b>.</p>') +
        U.sec('Open items', '',
          U.li({ first: true, href: 'inbox', icon: 'doc', t: 'Scan 2027-02-11.pdf', tag: 'Personal', s: 'Looks like a utility bill. Confirm the type before it is filed.', r: U.st('pending', 'Review', { plain: true }) }) +
          U.li({ href: 'inbox', icon: 'car', t: 'Estimate photo.jpg', tag: 'Vehicle', s: 'One amount was read. Confirm the amount and the shop.', r: U.st('pending', 'Review', { plain: true }) }) +
          U.li({ href: 'inbox', icon: 'heart', t: 'Report scan.pdf', tag: 'Health (Avery)', s: '2 of 3 pages read. Page 3 is unreadable, so its values are missing, not zero.', r: U.st('partial', 'Partial', { plain: true }) }) +
          U.li({ href: 'inbox', icon: 'doc', t: 'Receipt 0212.pdf', tag: 'Personal', s: 'Received 12:02. Reading the file.', r: '<span class="st st-plain" style="color: var(--ink2)">' + U.ico('refresh', 14) + '<span>Processing</span></span>' })) +
        U.sec('A question about a file', '<span>design reference</span>', '<div class="rowx wrap">' + U.st('approval', 'Needs your answer') + '<span class="tag">Private item</span></div><div class="svc-h" style="margin-top: 6px">Whose is “Scan 0313.pdf”, and does it concern health?</div><p class="small muted" style="margin-top: 4px">You named it in a chat with Assistant A on Sat 13 Mar, 08:50. It lies in no folder that has a destination. Nobody reads it before you answer.</p>' +
          '<h3>Whose is it?</h3><div class="seg" role="radiogroup" aria-label="Whose is it?">' + ['Mine', 'Riley’s'].map(function (t) { return '<button type="button" role="radio" aria-checked="false" class="seg-b">' + t + '</button>'; }).join('') + '</div>' +
          '<h3>Does it concern health?</h3><div class="seg" role="radiogroup" aria-label="Does it concern health?">' + ['Yes', 'No'].map(function (t) { return '<button type="button" role="radio" aria-checked="false" class="seg-b">' + t + '</button>'; }).join('') + '</div>' +
          '<div class="rowx wrap" style="margin-top: 10px">' + U.btn('Let it be read', { kind: 'primary', small: true, disabled: true, aria: 'Let it be read. Available after both answers' }) + U.btn('Do not read it', { small: true }) + U.btn('Open the original', { small: true, kind: 'quiet', ext: true }) + '</div>' +
          U.asof('Both answers are needed. “Yes” puts it into the health records of that person and out of every other view. No assistant can answer this. The file stays where it is.')) +
        U.sec('Add a record', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Kinds of record that a person can add', cols: [{ h: 'What you add', w: 56 }, { h: 'Where it stands', w: 44 }], rows: [
          ['Event, decision, review, case, experience', '<a href="#/log">Daily Log</a>'], ['Date, deadline, open item', '<a href="#/tasks">Tasks and dates</a>'], ['Expense, odometer reading', 'Its service'],
          ['Points balance, membership, contact, contract, invoice you issued, vehicle, purpose of a trip', '<a href="#/stated">Said by you</a>'], ['A rule', '<a href="#/rules">Rules and approvals</a>'], ['About someone’s health', '<a href="#/health">Health</a>, on the page of that person']
        ] })) +
        U.sec('What each state means', '', U.tbl({ cls: 'tbl-last', caption: 'Inbox states', cols: [{ h: 'State', w: 34 }, { h: 'Meaning', w: 66 }], rows: [
          [U.st('info', 'Received', { plain: true }), 'The file arrived and is kept unchanged.'],
          ['<span class="st st-plain" style="color: var(--ink2)">' + U.ico('refresh', 14) + '<span>Processing</span></span>', 'Aidar is reading it. Nothing is filed yet.'],
          [U.st('pending', 'Pending review', { plain: true }), 'Aidar proposes a type and a destination. You confirm.'],
          [U.st('partial', 'Partially read', { plain: true }), 'Some pages or fields could not be read. They stay missing.'],
          [U.st('failed', 'Failed', { plain: true }), 'Nothing was read. The original is kept and can be retried.'],
          [U.st('ok', 'Complete', { plain: true }), 'Filed, with a link back to the original.']
        ] })) +
        '<p class="tiny muted">Aidar never deletes or moves the original. A duplicate is linked to the first copy and is not counted twice.</p>'
    };
  };

  /* ---------- Scriptable widget: counts only (FX-HOME-0412 payloads) ---------- */
  function wg(w, h, inner, theme, aria) {
    return '<div class="wg" role="img" aria-label="' + U.esc(aria) + '" style="width: ' + w + 'px; height: ' + h + 'px">' + inner + '</div>';
  }
  function wgCell(n, l) { return '<div><div class="wg-n">' + n + '</div><div class="wg-l">' + l + '</div></div>'; }
  S.widget = function (ctx) {
    var head = function (r) { return '<div class="wg-h">' + U.mark(18) + '<b>Aidar</b><span class="right">' + r + '</span></div>'; };
    var small = wg(158, 158, head('08:35') + '<div class="wg-g">' + wgCell(5, 'Attention') + wgCell(2, 'Waiting') + wgCell(4, 'Agenda') + wgCell(3, 'Inbox') + '</div><div class="wg-f"><span>Next 11:30</span></div>', ctx.theme, 'Small widget. Attention 5, waiting 2, agenda 4, inbox 3, next at 11:30. As of 08:35.');
    var medium = wg(338, 158, head('Mon 12 Apr · as of 08:35') + '<div class="wg-g wg-g4">' + wgCell(5, 'Attention') + wgCell(2, 'Waiting') + wgCell(4, 'Agenda') + wgCell(18, 'Mail') + '</div><div class="wg-f"><span>Next 11:30</span><span>Inbox 3</span></div>', ctx.theme, 'Medium widget. Attention 5, waiting 2, agenda 4, mail 18, inbox 3, next at 11:30. As of Monday 12 April 08:35, coverage complete.');
    var mediumGap = wg(338, 158, head('Mon 12 Apr · mail not verified') + '<div class="wg-g wg-g4">' + wgCell(5, 'Attention') + wgCell(2, 'Waiting') + wgCell(4, 'Agenda') + wgCell('–', 'Mail') + '</div><div class="wg-f"><span>Next 11:30</span><span>Inbox 3</span></div>', ctx.theme, 'Medium widget with partial coverage. Mail is not verified and shows a dash, not zero.');
    var priv = wg(158, 158, head('') + '<div style="margin-top: auto; position: relative"><div class="wg-l" style="font-size: 13px; color: var(--on-brand)">Private mode</div><div class="wg-l">Counts are hidden. Tap to open Aidar.</div></div>', ctx.theme, 'Small widget in private mode. No counts are shown.');
    var stale = wg(158, 158, head('Stale') + '<div class="wg-g">' + wgCell('<span style="opacity: .6">5</span>', 'Attention') + wgCell('<span style="opacity: .6">2</span>', 'Waiting') + '</div><div class="wg-f"><span>Last verified Sun 21:00</span></div>', ctx.theme, 'Small widget with stale data. Last verified Sunday 21:00.');
    var large = wg(338, 354, head('Mon 12 Apr · as of 08:35') +
      '<div class="wg-g" style="margin-top: 14px">' + wgCell(5, 'Needs attention') + wgCell('11:30', 'Next appointment') + '</div>' +
      '<div style="margin-top: 14px; position: relative">' + [['Waiting on others', 2], ['Agenda today', 4], ['Mail reviewed', 18], ['Inbox open', 3], ['Health updates, optional', 1], ['Morning Brief', 'Ready']].map(function (r) { return '<div class="wg-r"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>' +
      '<div class="wg-f" style="margin-top: auto"><span>Coverage complete</span><span>Tap opens Aidar</span></div>', ctx.theme, 'Large widget. Needs attention 5, next appointment 11:30, waiting on others 2, agenda today 4, mail reviewed 18, inbox open 3, health updates 1, Morning Brief ready. Coverage complete as of 08:35.');
    return {
      hdr: { title: 'Home Screen widget', sub: 'Scriptable · counts and one time only', back: 'services' }, tab: 'home',
      body:
        U.sec('Small', '<span>One tap target</span>', '<div class="rowx wrap" style="gap: 12px">' + small + priv + '</div>' + U.asof('The whole small widget is one tap target and opens Today.')) +
        U.sec('Medium', '', '<div class="stack">' + medium + mediumGap + '</div>' + U.asof('A source that is not verified shows a dash and says so. It never shows zero.')) +
        U.sec('Large and stale', '', '<div class="stack">' + large + stale + '</div>' + U.asof('iOS decides when a widget refreshes. The widget always prints the time its numbers were verified.')) +
        U.sec('What the widget may carry', '', U.tbl({ cls: 'tbl-last', caption: 'Widget payload', cols: [{ h: 'Allowed', w: 50 }, { h: 'Never', w: 50 }], rowHead: false, rows: [
          ['Counts as whole numbers', 'Names of people or organizations'],
          ['The time of the next appointment', 'Event titles or message text'],
          ['Verified time and coverage state', 'Balances, amounts, file names'],
          ['One count of personal health updates, if you turn it on', 'Health values, conditions, clinics'],
          ['Theme name', 'Family data, links, free text']
        ] }))
    };
  };

  /* ---------- first use and no-access states (FX-MORNING-SEED FIRST_TIME, FX-TENANTS household B) ----------
     A new user sees empty states that say what to do next. A link to another household's record opens nothing
     and gives no hint that the record exists. */
  var EMPTY = {
    attention: { title: 'Needs attention', h: 'Nothing is tracked yet', p: 'Items appear here when a record has a date, a person you are waiting on, or a decision for you. Aidar shows no count until it can read a source or you add a record.', a: [['Add a record', 'inbox'], ['Choose sources', 'sources']] },
    agenda: { title: 'Agenda', tab: 'agenda', h: 'No calendar is connected', p: 'Events appear after you connect a calendar. Until then Aidar shows no events and no zero. You can still add a date by hand.', a: [['Connect a calendar', 'sources'], ['Add a date', 'inbox']] },
    knowledge: { title: 'Knowledge', tab: 'knowledge', h: 'No pages yet', p: 'Wiki pages are built from your records and their evidence. The first page appears with your first record.', a: [['Add a record', 'inbox']] },
    graph: { title: 'Graph', tab: 'knowledge', back: 'knowledge', h: 'No link yet', p: 'Links appear when two of your records share evidence, for example a policy and its renewal notice.', a: [['Add a record', 'inbox'], ['Choose sources', 'sources']] },
    timeline: { title: 'Health timeline', tab: 'health', back: 'health', h: 'No event yet', p: 'Visits, tests and prescriptions appear here by date, from reports you upload and from what you enter.', a: [['Upload a report', 'inbox']] },
    expenses: { title: 'Health expenses', tab: 'health', back: 'health', h: 'No invoice is recorded', p: 'Upload an invoice, a receipt or a letter from an insurer. Aidar shows no total until there is one.', a: [['Upload an invoice', 'inbox']] },
    health: { title: 'Health', tab: 'health', h: 'No health record yet', p: 'Upload a report or add a record by hand. Health records are private to the person they belong to and never appear on Home, in notifications or in the widget.', a: [['Upload a report', 'inbox']] },
    inbox: { title: 'Inbox', tab: 'inbox', h: 'The Inbox is empty', p: 'Upload a file or add a record. Drive Inbox folders appear after you connect a drive and choose the folders.', a: [['Add a record', 'inbox'], ['Connect a drive', 'sources']] },
    search: { title: 'Search', h: 'Nothing to search yet', p: 'Search covers your records and the sources you connect. It never searches another household.', a: [['Choose sources', 'sources']] },
    brief: { title: 'Morning Brief', h: 'No edition yet', p: 'The first Morning Brief is made at 06:00 on the day after a source is connected or a record is added.', a: [['Choose sources', 'sources']] },
    log: { title: 'Daily Log', h: 'The log starts with your first record', p: 'Every material change is written here with who did it, the evidence, when it happened and when Aidar recorded it.' },
    widget: { title: 'Home Screen widget', back: 'services', h: 'The widget shows dashes until a source answers', p: 'A widget never shows zero for a source that is not connected. Set it up after your first source is verified.', a: [['Choose sources', 'sources']] },
    tasks: { title: 'Tasks and dates', tab: 'agenda', back: 'agenda', h: 'No dates and no tasks yet', p: 'Add a date by hand or connect a task list. A date you add gets a reminder before it is due.', a: [['Add a date', 'inbox'], ['Connect a task list', 'sources']] },
    proposals: { title: 'Proposals', tab: 'agenda', back: 'agenda', h: 'Nothing waits for your approval', p: 'When a source suggests a change to a calendar, a task or a drive, it appears here first. Nothing is written without you.' },
    'said-change': { title: 'Changes you asked for', tab: 'agenda', back: 'said', h: 'No change waits for you', p: 'When you ask an assistant to change a date, an item, a calendar entry or a rule, the change waits here beside the present value.' },
    stated: { title: 'Said by you', back: 'services', h: 'No fact without a document', p: 'A points balance, a membership, a contact, a contract, an invoice or a vehicle that you enter by hand is listed here until a document supports it.', a: [['Add a record', 'inbox']] },
    'task-item': { title: 'Open item', tab: 'agenda', back: 'tasks', h: 'No open item yet', p: 'Each open item has a page with its state, its priority, who it waits for and its history.', a: [['Add a date', 'inbox']] },
    'own-health': { title: 'Reported by you', tab: 'health', back: 'profile', h: 'Nothing is reported yet', p: 'A condition, a procedure, an implant, a blood type, a doctor or cover that you enter is listed here with the words “reported by you”. If you feel seriously ill, call 911 or go to an emergency department now.', a: [['Report a fact', 'inbox'], ['Record something urgent', 'urgent-entry']] },
    topic: { title: 'Topic', tab: 'health', back: 'summaries', h: 'You follow no topic', p: 'A topic gathers the records of one subject on one page. It is a tracking topic and not a diagnosis.' },
    report: { title: 'Health report', tab: 'health', back: 'summaries', h: 'No report is kept', p: 'A report keeps the records of one day as they were. It is written only when you keep one.' },
    'family-change': { title: 'Change the family record', tab: 'health', back: 'family', h: 'You are in no family space', p: 'Relatives and relationships are changed in a family space in which you can edit.' },
    said: { title: 'Said in an AI client', tab: 'agenda', back: 'proposals', h: 'Nothing waits for you', p: 'When you ask an assistant to keep a deadline, an expense, a case or a rule, it waits here until you confirm it.' },
    'said-health': { title: 'Said, not confirmed', tab: 'health', back: 'health', h: 'Nothing waits for you', p: 'What you tell an assistant about your health waits here until you confirm it. Aidar alerts nobody. If you feel seriously ill, call 911 or go to an emergency department now.', a: [['Record something urgent', 'urgent-entry']] },
    monitors: { title: 'Product and market monitors', back: 'services', h: 'No monitor is set', p: 'Choose exchange rates, indices or a product to watch. A product limit is checked only after you verified it against the issuer’s terms.', a: [['Add a monitor', 'rules']] },
    activity: { title: 'Activity and Run Log', back: 'services', h: 'No run yet', p: 'The first scheduled run is listed here with its state, coverage and counts.' },
    stats: { title: 'Statistics', back: 'services', h: 'Nothing to count yet', p: 'Totals appear with your first verified record. A missing period is named and never shown as zero.', a: [['Add a record', 'inbox']] },
    rules: { title: 'Rules and approvals', back: 'services', h: 'No live rule', p: 'A rule, a monitor or an answer you give becomes active only after you approve it here.' },
    profile: { title: 'Health profile', tab: 'health', back: 'health', h: 'Nothing is recorded', p: 'The eleven parts of the profile fill from reports you upload and from what you enter. Not recorded does not mean none.', a: [['Upload a report', 'inbox']] },
    intake: { title: 'Intake', tab: 'health', back: 'health', h: 'No file yet', p: 'Upload a report or choose a health folder. Each file gets one outcome and the original is never changed.', a: [['Upload a report', 'inbox'], ['Choose a folder', 'sources']] },
    meds: { title: 'Medicines', tab: 'health', back: 'health', h: 'No medicine is recorded', p: 'This does not mean that you take none. Add a medicine or upload a prescription.', a: [['Add a medicine', 'inbox']] },
    due: { title: 'Due and follow-up', tab: 'health', back: 'health', h: 'Nothing is recorded as due', p: 'Dates appear from reports, orders and recalls, each with its source.', a: [['Add a date', 'inbox']] },
    ami: { title: 'Medical review', tab: 'health', back: 'health', h: 'There is nothing to review', p: 'A review needs at least one verified result. If you feel seriously ill, call 911 or go to an emergency department now.', a: [['Upload a report', 'inbox']] },
    card: { title: 'Emergency card', tab: 'health', back: 'health', h: 'Your card is empty', p: 'Start with your name, allergies, medicines and an emergency contact. Until then every field says “Not recorded”.', a: [['Fill in the card', 'inbox']] },
    summaries: { title: 'Summaries', tab: 'health', back: 'health', h: 'No summary yet', p: 'A summary is made when you ask for it, from the records that exist at that moment.' },
    sync: { title: 'Apple Health sync', tab: 'health', back: 'health', h: 'No iPhone is paired', p: 'Choose the types and the times, read what is sent, then pair this iPhone with the Shortcut. The pairing code is shown once.', a: [['Pair this iPhone', 'settings']] },
    family: { title: 'Family space', tab: 'health', back: 'health', h: 'You are in no family space', p: 'A space opens when someone shares its folder with you. A family name gives nobody access.' },
    'mail-read': { title: 'Mail read on request', h: 'No mail account is connected', p: 'The buttons “Read Outlook” and “Read Gmail” appear on Today after you connect an account of your own.', a: [['Connect mail', 'sources']] },
    'mail-setup': { title: 'Mail buttons, setup', back: 'sources', h: 'Connect mail first', p: 'The buttons wake a task in your own Claude account. They need a connected mail account and an AI client that you allowed.', a: [['Connect mail', 'sources']] },
    none: { title: 'Not found', chip: 'Nothing to open', h: 'This link does not open anything in your account', p: 'The record may have been removed, or the link may belong to another account. Aidar does not say which.', a: [['Go to Today', 'home']] }
  };
  var KINDS = [['mail', 'Mail', 'Gmail or Outlook. Aidar says honestly how often it can read each one.'], ['cal', 'Calendar', 'Read through your calendar operator. Aidar never writes without your approval.'], ['list', 'Tasks', 'Todoist. Writes are proposals until you approve them.'], ['cloud', 'Drives', 'Google Drive or OneDrive. You pick the folders; indexing starts off.'], ['mic', 'Meeting notes', 'Granola, one folder at a time, on demand.'], ['heart', 'Apple Health', 'An iPhone Shortcut uploads on a schedule you set.']];
  function emptyBody(d) {
    return '<section class="panel dec"><div class="dec-top">' + U.st('unknown', d.chip || 'Nothing recorded') + '</div><h2 class="dec-t">' + d.h + '</h2><p class="dec-l">' + d.p + '</p>' +
      (d.a ? '<div class="dec-a wrap rowx">' + d.a.map(function (x, i) { return U.btn(x[0], { kind: i ? '' : 'primary', href: '#/' + x[1] }); }).join('') + '</div>' : '') + '</section>';
  }
  /* The screen to draw for this context. Every viewport goes through here. */
  A.screenFor = function (ctx) {
    var sc = A.scen(ctx), f = S[ctx.screen] || S.home, d;
    if (!sc.first || ['signin', 'signin-refused', 'allow', 'allow-more', 'client', 'urgent-entry'].indexOf(ctx.screen) >= 0 || ctx.screen === 'home' || ctx.screen === 'account' || ctx.screen === 'states' || ctx.screen === 'settings') return f(ctx);
    if (ctx.screen === 'services') {
      return { hdr: { title: 'All of Aidar', sub: '13 services · nothing set up yet' }, tab: 'home',
        body: U.sec('Your account', '', A.accountBlock(ctx)) + '<section class="panel" style="padding-top: 2px; padding-bottom: 2px">' + D.services.map(function (s, i) {
          return U.li({ first: i === 0, href: 'sources', n: '<span style="font-size: 13px">' + s.no + '</span>', icon: s.icon, t: '<span style="font-size: 14px">' + U.esc(s.name) + '</span>', s: 'Not set up. Add a record or connect a source.', r: U.st('unknown', 'No data', { plain: true }) });
        }).join('') + '</section><p class="tiny muted">Every service works with records you add by hand. No connection is required to start.</p>' };
    }
    if (ctx.screen === 'sources') {
      return { hdr: { title: 'Sources', sub: 'Nothing is connected' }, tab: 'home',
        body: U.note('unknown', '<b>Nothing is read until you choose it.</b> Each connection asks for the account, then the folders or calendars, and starts with indexing off.') +
          '<section class="panel" style="padding-top: 2px; padding-bottom: 2px">' + KINDS.map(function (k, i) { return U.li({ first: i === 0, href: 'sources', icon: k[0], t: k[1], s: k[2], r: U.st('unknown', 'Not connected', { plain: true }) }); }).join('') + '</section>' +
          A.clientsBlock(ctx) + '<p class="tiny muted">You can skip this. Aidar works with records you add by hand, and both chat links stay available.</p>' };
    }
    d = EMPTY[ctx.screen] || EMPTY.none;
    return { hdr: { title: d.title, sub: 'Avery Chan · Personal', back: d.back || 'home' }, tab: d.tab || 'home', body: emptyBody(d) };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
