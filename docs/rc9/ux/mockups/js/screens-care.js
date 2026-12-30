/* Aidar UX mockups - Health: profile, intake, medicines, due list, medical review, emergency card, summaries,
   Apple Health sync and the family space. Private to the person in view. Synthetic data only. */
(function (A) {
  var U = A.ui, num = U.num, sub = U.sub;
  var S = (A.screens = A.screens || {});
  var P1 = { plain: true };
  var mut = function (t) { return '<span class="muted">' + t + '</span>'; };
  var dash = mut('–');
  var zh = function (t) { return '<span lang="zh-Hans">' + t + '</span>'; };
  var flagH = '<span class="st st-plain" style="color: var(--st-due-fg)">' + U.ico('tri', 12) + '<span>H</span></span>';
  var nr = function () { return U.st('unknown', 'Not recorded', P1); };
  var who = 'Avery Chen · private to this person';

  /* ---------- Profile: eleven parts (MED-05, OPH-13), Fri 12 Feb 2027 ---------- */
  S.profile = function () {
    return {
      hdr: { title: 'Health profile', sub: who, back: 'health' }, tab: 'health',
      body:
        U.sec('Eleven parts', '<span>refreshed today 13:31</span>', U.tbl({ cls: 'tbl-last', caption: 'The eleven parts of the profile', cols: [{ h: 'Part', w: 36 }, { h: 'Now', w: 13, a: 'r' }, { h: 'Latest', w: 21 }, { h: 'State', w: 30 }], rows: [
          ['Personal details', num('1'), '8 Feb', U.st('ok', 'Recorded', P1)], ['Allergies', dash, dash, nr()], ['Problems and history', dash, dash, nr()],
          ['<a href="#/meds">Medicines</a>', num('1'), '12 Feb', 'Prescribed only'], ['Procedures and stays', dash, dash, nr()], ['Vaccines', dash, dash, nr()],
          ['Providers and cover', num('2'), '10 Feb', U.st('partial', 'Cover missing', P1)], ['<a href="#/trend">Key results</a>', num('5'), '10 Feb', U.st('due', 'Changed', P1)],
          ['Family history', dash, dash, nr()], ['<a href="#/due">Due items</a>', num('1'), '12 Feb', U.st('pending', 'Ordered', P1)], ['Open questions', num('1'), '12 Feb', 'Visit incomplete']
        ] }) + '<p class="small muted" style="margin-top: 6px">Not recorded does not mean none.</p>' + U.asof('Now counts current records only. Entries without a current value and sources that are not available are always named beside the number. A part whose source has newer records says “Refresh needed”.')) +
        U.sec('Open question', '', U.li({ first: true, href: 'profile', icon: 'unknown', t: 'Visit of Fri 12 Feb', s: 'Assessment and plan are not recorded. Do you have the visit note?', r: U.st('partial', 'Incomplete', P1) }) + '<div class="rowx wrap">' + U.btn('Upload the note', { small: true, href: '#/inbox' }) + U.btn('I do not have it', { small: true }) + '</div>') +
        U.sec('A record without a current value', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Record states', cols: [{ h: 'Case', w: 40 }, { h: 'Shown', w: 32 }, { h: 'Reason given', w: 28 }], rows: [
          ['The latest version is valid', '<b>The latest value</b>', dash], ['Entered in error', U.st('unavailable', 'No current value', P1), 'Entered in error'], ['Replaced by another record', U.st('unavailable', 'No current value', P1), 'Replaced, with link'], ['Its source is no longer available', U.st('unavailable', 'No current value', P1), 'Source not available'],
          ['One allergy is current, a second one lost its source', '<b>1</b> current' + sub('1 without a current value'), 'Source no longer authorized'], ['One allergy is current, a source does not answer', '<b>1</b> current ' + U.st('unavailable', 'Not available', P1), 'Clinic portal, since Wed 10 Feb'],
          ['You reported it, and no source has it', '<b>The value</b> ' + U.st('info', 'Reported by you', P1), 'No clinician or laboratory'], ['Reading is uncertain', '<b>The value</b> ' + U.st('partial', 'Uncertain', P1), 'Page to check'], ['Two sources disagree', '<b>Both values</b> ' + U.st('due', 'Conflict', P1), 'Question to you']
        ] }) + U.asof('The earlier value never comes back as the current one. For an allergy, a medicine, a condition or an implant only the number and the reason are shown, never the name.')) +
        '<div class="rowx wrap">' + U.btn('Emergency card', { kind: 'primary', href: '#/card' }) + U.btn('Reported by you', { href: '#/own-health' }) + U.btn('Correct a record', {}) + '</div>'
    };
  };

  /* ---------- Intake ledger (OPH-02 to OPH-12), FX-OPH-INTAKE ---------- */
  S.intake = function () {
    var ok = function (t) { return U.st('ok', t, P1); };
    var files = [
      ['Laboratory report', '3 of 3', ok('Done'), 'Recorded with page numbers'], ['Same file, other name', dash, U.st('info', 'Duplicate', P1), 'Same as file 1. No new record.'],
      ['A report', dash, U.st('unavailable', 'Another person', P1), 'Nothing recorded here. The file stays where it is.'], ['Page without name or date', '0 of 1', U.st('pending', 'On hold', P1), 'Waits for your answer'],
      ['Laboratory report', '3 of 4', U.st('partial', 'Partial', P1), 'Page 3 cannot be read. 1 reading is uncertain.'], ['File 1, changed', '3 of 3', ok('Done'), 'A revision of file 1. Changed values are new versions.'],
      ['Utility bill', dash, U.st('unavailable', 'Skipped', P1), 'Not a health file'], ['Held back', dash, U.st('unavailable', 'Skipped', P1), 'Sign-in details. Not opened, not copied.'],
      ['Imaging report', '2 of 2', ok('Done'), 'The written report. No image is read by Aidar.'], ['Scanned record', '120 of 300', U.st('pending', 'In progress', P1), 'Goes on after page 120']
    ];
    return {
      hdr: { title: 'Intake', sub: who, back: 'health' }, tab: 'health',
      body:
        U.sec('Last run', '<span>10 files</span>', '<p class="svc-h">No urgent mark in the pages read.</p><p class="small" style="margin: 2px 0 8px"><b>3 files are not fully read, 1 was not opened.</b> An urgent mark there is unknown.</p>' +
          U.stack([{ l: 'Done', n: 3, c: 'var(--st-ok-fg)', icon: 'check' }, { l: 'In progress', n: 1, c: 'var(--s1)' }, { l: 'Partial', n: 1, c: 'var(--st-due-fg)', icon: 'half' }, { l: 'On hold', n: 1, c: 'var(--st-pending-fg)', icon: 'dots' }, { l: 'Duplicate', n: 1, c: 'var(--s3)' }, { l: 'Another person', n: 1, c: 'var(--ink)' }, { l: 'Skipped', n: 2, c: 'var(--st-unavailable-fg)', icon: 'slash' }], 'Ten files by outcome: 3 done, 1 in progress, 1 partial, 1 on hold, 1 duplicate, 1 for another person, 2 skipped.') +
          U.asof('Originals changed: 0. The report always starts with urgent findings, then counts, questions and next steps.')) +
        U.sec('Two questions for you', '', U.tbl({ cls: 'tbl-last', caption: 'Open issues', cols: [{ h: 'File', w: 16 }, { h: 'Question', w: 52 }, { h: 'Kind', w: 32 }], rows: [['No. 4', 'Whose page is this, and from which date?', 'Question'], ['No. 5', 'Page 3 cannot be read. Can you scan it again?', 'Data quality']] }) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Answer', { small: true, kind: 'primary' }) + U.btn('Will not fix', { small: true }) + '</div>') +
        U.sec('Files', '', U.tbl({ cls: 'tbl-last', caption: 'Intake ledger', cols: [{ h: 'File', w: 26 }, { h: 'Pages', w: 15 }, { h: 'Outcome', w: 25 }, { h: 'What happened', w: 34 }], rows: files.map(function (f, i) { return ['<b>' + (i + 1) + '</b> ' + f[0], f[1], f[2], f[3]]; }) }) +
          U.asof('An error is its own outcome. It names what failed and does not stop the other files. The next run starts with files that are in progress and never reads a finished file again.')) +
        U.sec('Record check', '<span>today 13:31</span>', U.tbl({ cls: 'tbl-last', caption: 'Five checks of the health records', cols: [{ h: 'Check', w: 56 }, { h: 'Result', w: 44 }], rows: [
          ['Configured folders can be read', ok('Yes')], ['Every Inbox file is registered', ok('10 of 10')], ['Unfinished files', U.st('pending', '3 to finish', P1)], ['Issues that wait', U.st('pending', '2 questions', P1)], ['Views built from the newest records', U.st('stale', '1 older', P1) + sub('examinations summary')]
        ] }) + U.asof('The full check also counts the rows of each table, rows entered twice, and rows whose source no registry lists.')) +
        '<div class="rowx wrap">' + U.btn('Upload a report', { kind: 'primary', href: '#/inbox' }) + U.btn('Check the Inbox now', {}) + U.btn('Full check', {}) + '</div>'
    };
  };

  /* ---------- Medicines (MED-03), FX-HEALTH-CALC, Mon 15 Mar 2027 ---------- */
  S.meds = function () {
    return {
      hdr: { title: 'Medicines', sub: 'Avery Chen · Mon 15 Mar 2027', back: 'health' }, tab: 'health',
      body:
        U.chips(['Current <b>4</b>', 'Stopped <b>0</b>', 'No current value <b>0</b>'], 0) +
        U.sec('Three facts, kept apart', '', U.tbl({ cls: 'tbl-last', caption: 'Medicines by stage', cols: [{ h: 'Medicine', w: 28 }, { h: 'Prescribed', w: 24 }, { h: 'Dispensed', w: 24 }, { h: 'In use', w: 24 }], rows: [
          ['Tablet A' + sub('invented, 5 mg'), '26 Feb', '1 Mar' + sub('90 tablets'), '1 a day' + sub('you, 1 Mar')], ['Tablet B' + sub('invented, 10 mg'), '26 Feb', '1 Mar' + sub('90 tablets'), '2 a day' + sub('you, 1 Mar')],
          ['Tablet C' + sub('invented, 20 mg'), '26 Feb', '1 Mar' + sub('30 tablets'), nr()], ['Tablet D' + sub('invented, 5 mg'), '8 Mar', nr(), nr()]
        ] }) + U.asof('A prescription is not proof of use. A stopped medicine moves to “Stopped” with its date, who said so and the source.')) +
        U.sec('Days of supply left', '<span>computed, from 15 March</span>', U.hbars({ label: 'Computed days of supply left on 15 March 2027: tablet A 76 days, tablet B 31 days, tablets C and D no estimate because a fact is not recorded.', max: 90, lw: 70, rw: 90, items: [{ l: 'Tablet A', v: 76, t: '76 days' }, { l: 'Tablet B', v: 31, t: '31 days' }, { l: 'Tablet C', v: null, t: 'No estimate' }, { l: 'Tablet D', v: null, t: 'No estimate' }] }) +
          U.tbl({ cls: 'tbl-last', caption: 'Run-out dates and their inputs', cols: [{ h: 'Medicine', w: 26 }, { h: 'Runs out', w: 28 }, { h: 'Computed from', w: 46 }], rows: [
            ['Tablet A', '<b>30 May 2027</b>', '1 Mar plus 90 tablets at 1 a day'], ['Tablet B', '<b>15 Apr 2027</b>', '1 Mar plus 90 tablets at 2 a day'], ['Tablet C', dash, 'Daily use is not recorded'], ['Tablet D', dash, 'Not dispensed as far as recorded']
          ] }) + U.asof('Computed by Aidar from recorded facts. It is not a dose instruction. Ask your pharmacist or doctor before you change anything.')) +
        U.sec('Reactions and interactions', '', U.tbl({ cls: 'tbl-last', caption: 'Reactions and interaction check', cols: [{ h: 'Topic', w: 40 }, { h: 'State', w: 60 }], rows: [['Reactions', nr()], ['Interaction check', U.st('unknown', 'Not checked', P1) + sub('Aidar never says “no interaction found” when nothing was checked')]] })) +
        '<div class="rowx wrap">' + U.btn('Record what I take', { kind: 'primary' }) + U.btn('Record a stop', {}) + U.btn('Record one dose', {}) + U.btn('Doses you reported', { kind: 'quiet', href: '#/own-health' }) + '</div>'
    };
  };

  /* ---------- Due, appointments and orders (CARE-02, CARE-06), Mon 15 Mar 2027 ---------- */
  S.due = function () {
    return {
      hdr: { title: 'Due and follow-up', sub: 'Avery Chen · Mon 15 Mar 2027', back: 'health' }, tab: 'health',
      body:
        U.sec('Next 90 days', '', U.hbars({ label: 'Days until each health item from 15 March 2027: follow-up visit 39, routine check 49, repeat lipid panel about 58.', max: 90, lw: 110, rw: 70, items: [{ l: 'Follow-up visit', v: 39, t: '39 days' }, { l: 'Routine check', v: 49, t: '49 days' }, { l: 'Repeat lipids', v: 58, t: 'about 58' }] })) +
        U.sec('Due items', '<span>2 open</span>', U.tbl({ cls: 'tbl-last', caption: 'Due items', cols: [{ h: 'Item', w: 32 }, { h: 'Date', w: 24 }, { h: 'Where the date comes from', w: 44 }], rows: [
          ['Routine check' + sub('recall'), '3 May 2027', 'Recall letter' + sub('reminder 19 Apr')], ['Repeat lipid panel' + sub('order of 12 Feb'), 'about 12 May', 'Computed: “in three months” from the order' + sub('no exact date in the source')]
        ] }) + U.asof('Each date names its source. A computed date says so. An item without a date asks for one and is never overdue.')) +
        U.sec('Appointments', '<span>1 changed</span>', U.tbl({ cls: 'tbl-last', caption: 'Appointments and their changes', cols: [{ h: 'Appointment', w: 34 }, { h: 'Before', w: 32 }, { h: 'Now', w: 34 }], rows: [['Follow-up visit' + sub('confirmed by the clinic'), mut('Thu 22 Apr 10:00'), '<b>Fri 23 Apr 09:30</b>' + sub('clinic message, 12 Mar')]] }) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Add to my calendar', { small: true }) + U.btn('Prepare a Visit Brief', { small: true, href: '#/visit' }) + '</div><p class="tiny muted" style="margin-top: 4px">A health appointment reaches your calendar or task list only when you ask for it here. The entry then says “Appointment”, nothing more, unless you choose otherwise. A passed date is not proof that you attended.</p>') +
        U.sec('Orders', '', U.tbl({ cls: 'tbl-last', caption: 'Orders', cols: [{ h: 'Order', w: 30 }, { h: 'Ordered', w: 20 }, { h: 'Booked', w: 25 }, { h: 'Performed', w: 25 }], rows: [['Repeat lipid panel', '12 Feb', U.st('unknown', 'No record', P1), U.st('unknown', 'No record', P1)]] }))
    };
  };

  /* ---------- Medical review (AMI-01 to AMI-11), FX-AMI, Fri 12 Feb 18:00 ---------- */
  S.ami = function () {
    var sec = function (n, t, st, body) { return '<h3>' + n + ' ' + t + ' ' + st + '</h3>' + body; };
    var p = function (t) { return '<p class="small muted">' + t + '</p>'; };
    var done = U.st('ok', 'Recorded', P1), miss = U.st('unknown', 'Not available', P1), held = U.st('unavailable', 'Withheld', P1);
    var ref = function (t) { return sub(t); };
    return {
      hdr: { title: 'Medical review', sub: who, back: 'health' }, tab: 'health',
      body:
        U.note('info', '<b>Not for emergencies.</b> If you feel seriously ill, call 911 or go to an emergency department now. Do not wait for a review.') +
        U.sec('Before you start', '', '<dl class="kv"><dt>Person</dt><dd><b>Avery Chen</b></dd><dt>Results from</dt><dd>12 Aug 2026 to 10 Feb 2027</dd><dt>Newest verified</dt><dd>Fri 12 Feb 2027 13:30</dd><dt>Data up to</dt><dd>Fri 12 Feb 2027 18:00</dd></dl>' +
          U.tbl({ cls: 'tbl-last', caption: 'What the review reads and leaves out', cols: [{ h: 'Source', w: 44 }, { h: 'Used', w: 24 }, { h: 'Why', w: 32 }], rows: [
            ['Blood tests, 10 Feb' + sub('Maple Diagnostics, revision 3'), U.st('ok', 'Yes', P1), 'Corrected, current'], ['Tests, 10 Feb' + sub('Lakeside Clinic Laboratory'), U.st('ok', 'Yes', P1), 'Final'], ['Blood tests, 12 Aug 2026', U.st('ok', 'Yes', P1), 'Earlier results'],
            ['Apple Health', U.st('unavailable', 'No', P1), 'Wellness data stays apart'], ['Family summaries', U.st('unavailable', 'No', P1), 'Not allowed in this mode'], ['4 files in Intake', U.st('unavailable', 'No', P1), '3 not fully read, 1 not opened']
          ] })) +
        U.sec('Choose a mode', '', U.tbl({ cls: 'tbl-last', caption: 'Review modes', cols: [{ h: 'Mode', w: 34 }, { h: 'State', w: 30 }, { h: 'What it does', w: 36 }], rows: [
          ['<b>Facts only</b>', U.st('ok', 'Available', P1), 'Built in Aidar. No AI is called.'], ['One assistant' + sub('Elephant or Tiger'), U.st('unavailable', 'Not authorized', P1), 'You approve each time what is sent'], ['Two assistants, apart', U.st('unavailable', 'Unavailable', P1), 'Needs two authorized assistants. One answer is never called a dual review.']
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Prepare the review', { kind: 'primary' }) + U.btn('Earlier reviews', {}) + '</div>') +
        U.sec('Review of Fri 12 Feb, facts only', U.st('ok', 'Prepared', P1), '<p class="small muted">Revision 1. Twelve sections, always all of them. An empty section says what is missing and never means normal.</p>' +
          sec('1', 'Summary', done, p('12 results on 10 Feb in 2 reports. 1 outside its reference. 1 test not performed. All 3 reports of this review were read in full, and no source marked anything in them as urgent. 4 files in Intake are not part of it.')) +
          sec('2', 'New evidence', done, U.tbl({ cls: 'tbl-last', caption: 'New and corrected results', cols: [{ h: 'Result', w: 34 }, { h: 'Before', w: 22, a: 'r' }, { h: 'Now', w: 22, a: 'r' }, { h: 'Status', w: 22 }], rows: [['LDL cholesterol' + ref('mmol/L, row 2'), num('3.10') + ref('revision 2'), '<b class="num">3.60</b> ' + flagH + ref('revision 3'), 'Corrected']] })) +
          sec('3', 'Outside the reference', done, U.tbl({ cls: 'tbl-last', caption: 'Results flagged by the laboratory', cols: [{ h: 'Test', w: 34 }, { h: 'Value', w: 22, a: 'r' }, { h: 'Range', w: 20, a: 'r' }, { h: 'Flag by', w: 24 }], rows: [['LDL cholesterol' + ref('10 Feb, revision 3'), num('3.60') + ref('mmol/L'), num('&lt;3.50'), 'Laboratory']] }) + p('A laboratory flag is not a measure of severity.')) +
          sec('4', 'Over time', done, U.line({ label: 'LDL cholesterol in mmol per litre: 12 August 2026 3.90, 10 February 2027 3.60. Reference below 3.50.', min: 3, max: 4.2, ticks: [3, 3.5, 4], ref: [3, 3.5], refLabel: 'below 3.50', pts: [{ v: 3.9, d: '12 Aug 2026', t: '3.90', flag: true, show: true }, { v: 3.6, d: '10 Feb 2027', t: '3.60', flag: true, show: true }] }) + p('Two results, same laboratory and unit. Difference −0.30 mmol/L. Two points are not a trend. No treatment is recorded between them.')) +
          sec('5', 'US and Canadian guidance', miss, p('No reviewed guidance is loaded. When it is, both countries stand apart, each with its date, the people it is for, its strength and where they disagree.')) +
          sec('6', 'Comparison with a population', miss, p('No study fits. A study is refused when the age range, the ancestry, the size, the method or the weighting does not fit. Aidar invents no percentile.')) +
          sec('7', 'Related conditions', nr(), p('No condition is recorded by a clinician. An idea of an assistant would be labelled “AI, hypothesis”.')) +
          sec('8', 'Medicines', done, U.tbl({ cls: 'tbl-last', caption: 'Medicines in the review', cols: [{ h: 'Fact', w: 40 }, { h: 'State', w: 60 }], rows: [['Atorvastatin 10 mg', 'Prescribed 12 Feb. No dispensing or use recorded.'], ['Allergies', nr()], ['Interactions', U.st('unknown', 'Not checked', P1)]] })) +
          sec('9', 'Possible explanations', held, p('Clinical decision support is off. It needs clinical, regulatory and your own approval first.')) +
          sec('10', 'Further tests', done, p('Existing order: repeat lipid panel in three months, ordered 12 Feb, not performed. Suggested tests are withheld. Aidar orders nothing.')) +
          sec('11', 'Talking with your doctor', U.st('partial', 'Facts only', P1), p('Recorded plan: none, the visit note is incomplete. The five to eight questions prepared by AI are a separate sheet and never enter the Visit Brief.') + U.btn('Question sheet', { small: true, href: '#/summaries' })) +
          sec('12', 'Evidence', done, U.tbl({ cls: 'tbl-last', caption: 'Evidence register of the review', cols: [{ h: 'Section', w: 20 }, { h: 'Source', w: 52 }, { h: 'State', w: 28 }], rows: [['2, 3, 4', '<a href="#/exam">Maple Diagnostics, 10 Feb, revision 3</a>', 'Verified'], ['4', 'Maple Diagnostics, 12 Aug 2026, revision 1', 'Verified'], ['8, 10', 'Visit record, 12 Feb', U.st('partial', 'Incomplete', P1)]] })) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Print', { small: true, icon: 'print' }) + U.btn('Run again', { small: true }) + '</div>' + U.asof('Private. Nothing is shared, ordered or written to a calendar.')) +
        U.sec('When an urgent mark cannot be ruled out', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Reasons why the review does not say that nothing was marked urgent', cols: [{ h: 'Reason', w: 40 }, { h: 'Words', w: 60 }], rows: [
          ['Report not read in full', '1 of 3 reports is not fully read.'], ['Files not read', '3 files are not fully read, 1 was not opened.'], ['Folder not read', 'Health folder: not readable since 11 Feb.'], ['Notice open', 'The notice stands first. No sentence.'], ['Filing not complete', 'Filing of new items is not complete.' + sub('No number, source or link.')], ['Notice handled', 'A source marked something as urgent. You recorded contact on 11 Feb.' + sub('Closing a notice does not remove the mark.')]
        ] }) + U.asof('A review keeps the figures of its own time. The sentence that nothing was marked urgent appears only when it was true then and is true now.')) +
        U.sec('States of a review', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'Review states', cols: [{ h: 'State', w: 36 }, { h: 'Meaning', w: 64 }], rows: [
          [U.st('ok', 'Prepared', P1), 'The facts are ready. No assistant was asked.'], [U.st('waiting', 'Awaiting assistant', P1), 'Sent with your approval, no answer yet. The facts stay readable.'], [U.st('partial', 'Partial', P1), 'One of two answers arrived, or a section is held because it cites something outside the review.'], [U.st('info', 'Returned', P1), 'All answers arrived. Sources not checked yet.'],
          [U.st('ok', 'Sources verified', P1), 'Every claim points to a row of this review. This is not a clinical validation, also when two assistants agree.'], [U.st('stale', 'Superseded', P1), 'A newer report arrived. A new revision is linked.'], [U.st('unavailable', 'Blocked', P1), 'Access ended or a source was withdrawn. No section is shown.']
        ] }))
    };
  };

  /* ---------- Emergency card, bilingual (CARE-01, OPH-12, PUB-04, PUB-06) ---------- */
  S.card = function () {
    var no = U.st('unknown', 'Not recorded', P1) + sub(zh('未记录'));
    var f = function (en, cn, v) { return ['<b>' + en + '</b>' + sub(zh(cn)), v]; };
    return {
      hdr: { title: 'Emergency card', sub: who, back: 'health' }, tab: 'health',
      body:
        U.note('partial', '<b>Not recorded does not mean none.</b> ' + zh('未记录不代表没有。')) +
        U.sec('Avery Chen', '<span lang="zh-Hans">急救信息卡</span>', U.tbl({ cls: 'tbl-last', caption: 'Emergency card in English and Chinese', cols: [{ h: 'Field ' + zh('项目'), w: 42 }, { h: 'Recorded ' + zh('记录'), w: 58 }], rows: [
          f('Name and date of birth', '姓名和出生日期', '<b>Avery Chen</b>' + sub('17 May 1980 · ' + zh('1980年5月17日'))), f('Allergies and reactions', '过敏及反应', no),
          f('Medicines in use', '正在使用的药物', no), f('Prescribed, use not recorded', '已开处方，未记录是否使用', '<b>Atorvastatin 10 mg tablet</b>' + sub('Prescribed 12 Feb 2027 · ' + zh('阿托伐他汀 (atorvastatin)，2027年2月12日开具'))),
          f('Conditions', '疾病状况', no), f('Implants and devices', '植入物和装置', 'None known' + sub('Stated by you, 10 Feb 2027 · ' + zh('本人于2027年2月10日陈述：无'))),
          f('Emergency contact', '紧急联系人', '<b>Morgan Chen</b>, partner ' + zh('伴侣') + sub('416-555-0142')), f('Doctor', '医生', '<b>Dr. Lee (invented)</b>, Lakeside Clinic' + sub('416-555-0177')),
          f('Record reference', '病历编号', 'Clinic record, Lakeside Clinic' + sub('ending 0000')), f('Last refreshed', '更新时间', 'Fri 12 Feb 2027 13:31, Toronto ' + sub(zh('多伦多时间')))
        ] })) +
        '<div class="rowx wrap">' + U.btn('Print', { icon: 'print' }) + U.btn('Save PDF', {}) + U.btn('Correct a field', {}) + '</div>' +
        U.sec('What a field can say', '<span>design reference</span>', U.tbl({ cls: 'tbl-last', caption: 'States of a card field', cols: [{ h: 'Case', w: 48 }, { h: 'Field says', w: 52 }], rows: [
          ['Nothing is recorded', 'Not recorded ' + zh('未记录')], ['You reported it yourself', '<b>Dental implant</b> (invented)' + sub('Reported by you, 13 Mar 2027 · ' + zh('本人报告'))], ['You reported a blood type', '<b>O positive</b> (invented)' + sub('Reported, not confirmed by a laboratory · ' + zh('本人报告，未经化验室确认')) + sub('A laboratory has another one: both stand, with “Conflict”.')], ['Someone stated that there is none', 'None known, with who and when ' + zh('陈述：无')], ['A record was entered in error, replaced, or lost its source', 'No current value, with the number of records and the reason. A statement of “none” does not hide it. ' + zh('无当前有效记录')], ['Only a part of a date is recorded', '1980, day not recorded ' + zh('1980年，日期未记录')], ['A source did not answer', 'Not available, since when ' + zh('暂时无法读取')],
          ['One allergy is current, a second one lost its source, and a source does not answer', '<b>Allergy A (invented)</b>' + sub('Clinic record, 10 Feb 2027') + sub('1 more entry has no current value: its source is no longer authorized. ' + zh('另有 1 条记录无当前有效值：其来源不再获授权。')) + sub('Not available: Clinic portal, since Wed 10 Feb. Entries may be missing. ' + zh('暂时无法读取：诊所门户，自 2 月 10 日（周三）起。可能缺少记录。'))]
        ] }) + U.asof('Every field is always here. What is missing stands beside what is recorded, also in print. No health-card number and no other government number is kept or shown. Printing adds the time. Nothing is shared by itself.'))
    };
  };

  /* ---------- Summaries and question sheet (CARE-01, CARE-04, CARE-05) ---------- */
  S.summaries = function () {
    var y = function (d) { return U.st('ok', 'Ready', P1) + sub(d); }, n = mut('Not made'), old = function (d) { return U.st('stale', 'Newer data', P1) + sub(d); };
    return {
      hdr: { title: 'Summaries', sub: who, back: 'health' }, tab: 'health',
      body:
        U.sec('Thirteen kinds', '<span>6 made</span>', U.tbl({ cls: 'tbl-last', caption: 'Kinds of summary', cols: [{ h: 'Kind', w: 38 }, { h: 'What it holds', w: 36 }, { h: 'State', w: 26 }], rows: [
          ['<a href="#/topic">Topic</a>', 'One subject you follow', y('12 Feb')], ['Overview of topics', 'All topics, one line each', y('12 Feb')], ['One disease area', 'Records of one area', n], ['Examinations', 'All reports by date', old('11 Feb')], ['Medicines', 'Three facts per medicine', n], ['Dental care', 'Visits and work done', n], ['Vision', 'Tests and lenses', n], ['Care team', 'Who treats what', n], ['Open orders', 'Ordered, not performed', n], ['Source index', 'Every original with its link', y('12 Feb')], ['For a doctor', 'Portable, one speciality', n], ['<a href="#/report">Dated health report</a>', 'What changed since the last', old('11 Feb')], ['<a href="#/report">Combined review</a>', 'After an important report', old('11 Feb')]
        ] }) + U.asof('Each one names its cutoff, its sources, what is uncertain and what is missing. A newer record marks it “Newer data”. The dated original is never changed.')) +
        U.sec('Topic: cholesterol', '<span>since 12 Aug 2026</span>', U.note('info', 'A tracking topic, not a diagnosis.') + U.tbl({ cls: 'tbl-last', caption: 'Topic cholesterol by voice', cols: [{ h: 'Who says it', w: 36 }, { h: 'Statement', w: 64 }], rows: [
          ['Source record', 'LDL 3.90 on 12 Aug 2026, 3.60 on 10 Feb 2027, mmol/L'], ['Clinician', mut('No conclusion recorded')], ['You or a relative', mut('No statement')], ['AI interpretation', mut('None. It would be labelled “AI”.')], ['Public knowledge', mut('None loaded')]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Refresh', { small: true }) + U.btn('Merge with another', { small: true }) + U.btn('Stop this topic', { small: true, kind: 'quiet' }) + U.btn('Open the topic', { small: true, href: '#/topic' }) + '</div>' + U.asof('Cutoff 12 Feb 13:31. 2 of 2 reports read. A new request on the same subject uses this topic again.')) +
        U.sec('Question sheet for the visit', U.st('info', 'Prepared by AI', P1), '<p class="small">Context: LDL was corrected from 3.10 to 3.60 on 12 Feb. A medicine was prescribed the same day. The visit note is incomplete.</p>' +
          U.tbl({ cls: 'tbl-last', caption: 'Five questions for the clinician', cols: [{ h: 'No.', w: 12, a: 'r' }, { h: 'Question', w: 88 }], rows: [['1', 'The LDL result was corrected. Does that change what we discussed?'], ['2', 'Why was a repeat test planned in three months?'], ['3', 'The GGT test was not performed. Should it be repeated?'], ['4', 'What should I tell you about how I take the new medicine?'], ['5', 'What did you note as assessment and plan?']] }) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Edit', { small: true }) + U.btn('中文版', { small: true, aria: 'Chinese version' }) + U.btn('Print', { small: true, icon: 'print' }) + '</div>' + U.asof('Five to eight questions, no diagnosis, no prescription, no advice. Available when clinical decision support is off. Never part of the Visit Brief. An assistant can hand in a new sheet, which waits for you. The questions that you marked as kept stay.')) +
        U.note('info', '<b>Translations</b> keep the original medical term beside the translation, and say that they are a translation.')
    };
  };

  /* ---------- Apple Health sync (AHL), FX-AHL, Fri 12 Feb 07:10 ---------- */
  S.sync = function () {
    var slot = function (ok, late) { return ok ? U.st('ok', 'Verified', P1) : late ? mut('Not yet due') : U.st('overdue', 'Missed', P1); };
    var days = [['Mon 8', 1, 1], ['Tue 9', 1, 1], ['Wed 10', 1, 1], ['Thu 11', 1, 0]];
    return {
      hdr: { title: 'Apple Health sync', sub: 'Avery Chen · Fri 12 Feb 2027 07:10', back: 'health' }, tab: 'health',
      body:
        U.note('partial', '<b>Last verified upload 06:31.</b> One overdue slot from 21:00 yesterday. Its data arrived with the 06:31 upload. The missed slot stays on record.') +
        U.figs([{ n: '8<small> of 9</small>', l: 'slots verified this week' }, { n: '06:31', l: 'last verified upload' }, { n: '21:00', l: 'next slot today' }]) +
        U.sec('Uploads this week', '<span>06:30 and 21:00</span>', U.tbl({ cls: 'tbl-last', caption: 'Expected and verified uploads by day', cols: [{ h: 'Day', w: 28 }, { h: '06:30', w: 36 }, { h: '21:00', w: 36 }], rows: days.map(function (d) { return [d[0], slot(d[1]), slot(d[2])]; }).concat([['Fri 12', slot(1), slot(0, true)]]) }) +
          '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Run now on this iPhone', { small: true, kind: 'primary' }) + U.btn('Setup guide', { small: true }) + '</div><p class="tiny muted" style="margin-top: 4px">Run now is recorded as manual. It fills a gap and does not count as a scheduled run.</p>') +
        U.sec('What is uploaded', '', U.tbl({ cls: 'tbl-last', caption: 'Types, latest values, units and sources', cols: [{ h: 'Type', w: 28 }, { h: 'Latest', w: 28, a: 'r' }, { h: 'Day', w: 17 }, { h: 'Source', w: 27 }], rows: [
          ['Steps', num('7,930') + sub('steps'), '10 Feb', 'iPhone and watch, merged'], ['Walking distance', num('5.4') + sub('km'), '10 Feb', 'Watch'], ['Sleep', U.st('unknown', null, P1) + sub('empty read'), '11 Feb', 'Nothing deleted'], ['Resting heart rate', num('61') + sub('beats/min'), '11 Feb', 'Watch'], ['Body mass', num('70.0') + sub('kg'), '9 Feb', 'Entered by hand'], ['Workouts', num('0') + sub('measured zero'), '12 Feb', 'Watch']
        ] }) + U.asof('Unknown, not available and a measured zero are three different things. Phone and watch are never added up.')) +
        U.sec('Steps per day', '', U.bars({ label: 'Steps per day: Tuesday 9 February 8,950 after a correction from 8,412, Wednesday 10 February 7,930 merged, Thursday 11 February no verified day total.', max: 10000, items: [{ l: 'Tue 9', v: 8950, t: '8,950' }, { l: 'Wed 10', v: 7930, t: '7,930' }, { l: 'Thu 11', v: null, t: 'No total' }] }) +
          U.tbl({ cls: 'tbl-last', caption: 'How a day total is made', cols: [{ h: 'Day', w: 20 }, { h: 'Read', w: 46 }, { h: 'Shown', w: 34, a: 'r' }], rows: [['Tue 9', '8,412, then 8,950 at the source', num('8,950') + sub('corrected, history kept')], ['Wed 10', 'iPhone 6,120, watch 7,480, device total 7,930', num('7,930') + sub('device total')]] })) +
        U.sec('This iPhone', U.st('ok', 'Paired', P1), '<dl class="kv"><dt>Paired</dt><dd>Mon 8 Feb 2027 06:00</dd><dt>Purpose</dt><dd>Your own health record</dd><dt>Goes to</dt><dd>Your private health store in Aidar</dd><dt>Never goes to</dt><dd>Wiki, meetings, widget, family, AI</dd></dl><div class="rowx wrap" style="margin-top: 8px">' + U.btn('Change types or times', { small: true }) + U.btn('End pairing', { small: true, kind: 'quiet' }) + '</div><p class="tiny muted" style="margin-top: 4px">Ending the pairing stops uploads at once, also one that is on its way. Aidar then asks separately: keep the uploaded data, or delete it.</p>') +
        U.note('info', '<b>Pair a new iPhone.</b> Choose types and times, read what is sent, then scan or copy the pairing code. The code is shown once.') +
        '<p class="tiny muted">A scheduled synchronization. It is no continuous monitoring and no emergency service. iOS may skip a run when the phone is off or locked.</p>'
    };
  };

  /* ---------- Family space (FAM-01 to FAM-04), FX-FAMILY ---------- */
  function tree(label) {
    var box = function (x, y, a, b, dashed) { return '<rect x="' + x + '" y="' + y + '" width="104" height="40" rx="8" fill="var(--bg)" stroke="var(--line2)"' + (dashed ? ' stroke-dasharray="4 3"' : '') + '></rect>' + U.svgText(x + 52, y + 17, a, { anchor: 'middle', size: 12, fill: 'var(--ink)', weight: 600 }) + U.svgText(x + 52, y + 32, b, { anchor: 'middle', size: 10 }); };
    var ln = function (d, dashed) { return '<path d="' + d + '" fill="none" stroke="var(--ink2)" stroke-width="1.500"' + (dashed ? ' stroke-dasharray="4 3"' : '') + '></path>'; };
    return '<svg class="chart" viewBox="0 0 342 196" width="100%" role="img" aria-label="' + label + '">' + ln('M72 44V76', true) + ln('M124 96H198') + ln('M72 116V148') +
      box(20, 4, 'Robin Chen', 'no account') + box(20, 76, 'Avery Chen', 'editor') + box(198, 76, 'Morgan Chen', 'editor') + box(20, 148, 'Riley Chen', 'child') +
      U.svgText(80, 64, 'parent of, biological: unknown', { size: 10 }) + U.svgText(161, 90, 'partner', { anchor: 'middle', size: 10 }) + U.svgText(80, 136, 'parent of, biological: stated', { size: 10 }) + '</svg>';
  }
  S.family = function () {
    return {
      hdr: { title: 'Family space', sub: 'Chen family · shared summaries only', back: 'health' }, tab: 'health',
      body:
        U.seg(['Tree', 'By condition', 'By member'], 0) +
        U.sec('People and relationships', '<span>4 people</span>', tree('Family tree: Robin Chen is a parent of Avery Chen, biological status unknown. Avery Chen and Morgan Chen are partners. Avery Chen is a parent of Riley Chen, biological status stated.') +
          U.tbl({ cls: 'tbl-last', caption: 'Relationships', cols: [{ h: 'From', w: 30 }, { h: 'Relationship', w: 40 }, { h: 'To', w: 30 }], rows: [['Robin Chen', 'Parent of' + sub('biological: unknown'), 'Avery Chen'], ['Avery Chen', 'Parent of' + sub('biological: stated'), 'Riley Chen'], ['Avery Chen', 'Partner of', 'Morgan Chen']] }) + U.asof('Unknown stays unknown. Aidar draws no genetic conclusion.')) +
        U.sec('Shared history', '<span>2 entries</span>', U.tbl({ cls: 'tbl-last', caption: 'Shared family history', cols: [{ h: 'Condition', w: 26 }, { h: 'Person', w: 24 }, { h: 'Since', w: 18 }, { h: 'Who said it', w: 32 }], rows: [
          ['Condition X', 'Robin Chen', 'age 57', 'A relative' + sub('by Avery, corrected')], ['Condition Y', 'Morgan Chen', '2019', 'The person' + sub('by Morgan, year only')]
        ] }) + '<div class="rowx wrap" style="margin-top: 8px">' + U.btn('Add an entry', { small: true }) + U.btn('Withdraw my entry', { small: true }) + '</div>' + U.asof('Invented labels. A withdrawn or revoked entry leaves every list and every count, without a trace here.')) +
        U.sec('Same person twice', U.st('ok', 'Merged', P1), U.tbl({ cls: 'tbl-last', caption: 'Merge of two entries', cols: [{ h: 'Step', w: 34 }, { h: 'Who', w: 26 }, { h: 'Result', w: 40 }], rows: [['Asked for', 'Morgan', '“R. Chen” and “Robin Chen”'], ['Confirmed', 'Avery', '4 people instead of 5'], ['Kept', dash, 'Both entries, in the change log']] }) + U.asof('Until a person confirms the request, both people stay in the list.')) +
        U.sec('Who can do what', '', U.tbl({ cls: 'tbl-last', caption: 'Access to the family space', cols: [{ h: 'Person', w: 34 }, { h: 'This space', w: 26 }, { h: 'Private health records', w: 40 }], rows: [['You', 'Edit', 'Your own only'], ['Morgan Chen', 'Edit', 'Not shared here']] }) + '<p class="tiny muted" style="margin-top: 6px">Access comes from the shared folder. A family name gives nobody access. When access ends, this space leaves counts, search and summaries at once.</p>') +
        U.sec('Never in this space', '', '<p class="small">Original documents, links to sources, contact details, reference numbers, expenses, and anything a person marked as not for sharing.</p>') +
        '<div class="rowx wrap">' + U.btn('Change the family record', { href: '#/family-change' }) + U.btn('Change log', { href: '#/family-change' }) + U.btn('Keep a topic out', { href: '#/family-change' }) + '</div>'
    };
  };
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
