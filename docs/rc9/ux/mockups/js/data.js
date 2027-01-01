/* Aidar UX mockups - synthetic data. Every person, organisation, amount, date and health value is invented.
   Values follow the shared fixtures in docs/rc9/Aidar-Synthetic-Fixtures-v1.0-RC9.json (requirements track):
   FX-TENANTS, FX-MORNING-SEED, FX-DAY-0212, FX-HOME-0412, FX-RENEWAL, FX-NORTHWIND, FX-EXAM, FX-WIDGET.
   Rows marked "UX" are illustrations added by the UX track where a fixture is still reserved or silent. */
(function (A) {
  var D = (A.data = {});

  D.counterDefs = [
    { k: 'overdue', l: 'Overdue', st: 'overdue' },
    { k: 'due', l: 'Due today', st: 'due' },
    { k: 'waiting', l: 'Waiting', st: 'waiting' },
    { k: 'approval', l: 'Approvals', st: 'approval' },
    { k: 'reminders', l: 'Reminders', icon: 'bell' },
    { k: 'agenda', l: 'Agenda', icon: 'cal' },
    { k: 'writes', l: 'Write-back', st: 'pending' },
    { k: 'failures', l: 'Failures', st: 'failed' }
  ];

  var GAP = { kind: 'unavailable', html: '<b>Google Drive • Household is disconnected.</b> Unknown since Wed 21:00, not zero.', brief: '<b>Google Drive • Household</b> off since Wed 21:00.' };

  D.scenarios = {
    /* FX-MORNING-SEED scene SEEDED = FX-DAY-0212 DAY-01 */
    seeded: {
      fx: 'FX-MORNING-SEED · SEEDED · DAY-01', day: 'feb12',
      date: 'Friday, 12 February 2027', time: '07:10', zone: 'EST', person: 'Avery Chen', scope: 'Personal',
      verified: 'Verified 07:05 · 8 of 9 sources · 1 disconnected', cov: GAP,
      total: 2, totalSt: 'partial', sub: 'Known items. One drive is unverified.',
      counts: { overdue: 0, due: 1, waiting: 1, approval: 1, reminders: 1, agenda: 3, writes: 0, failures: 0 },
      lead: { id: 'M1', st: 'due', chip: 'Decide before 10:00', tag: 'Work calendar', title: 'Two work events overlap from 10:30 to 10:45',
        why: 'Northwind weekly review 10:00 to 10:45 and the client call 10:30 to 11:00 are both confirmed.',
        next: 'Decide which to attend, or ask to move one.', primary: 'Review the overlap', href: 'agenda', secondary: 'Defer', ev: 2 },
      appt: { time: '10:00', title: 'Northwind weekly review', tag: 'Work', st: 'due', icon: 'clock', note: 'Overlaps Client call, 10:30.', prepare: true },
      actions: [
        { n: 2, title: 'Home insurance renewal: revised quote', sub: 'Reported by mail 06:40, not yet verified on the drive. Decision due 12 Apr.', icon: 'bell', color: 'var(--ink2)', href: 'renewal' },
        { n: 3, title: 'Reconnect Google Drive • Household', sub: 'Connection expired. Until then its documents are unknown.', icon: 'slash', color: 'var(--st-unavailable-fg)', href: 'services' }
      ],
      changesTitle: 'What changed', changesSeg: ['Since your last visit · 3', 'Since the 06:00 brief · 1'],
      changes: [
        ['Fri 06:40', 'Insurance quote revised to revision 2: 1,460.00 CAD replaces 1,495.00 CAD', 'Compare revisions', 'Reported by mail, not yet verified on the drive'],
        ['Thu 19:20', 'One new health result registered', 'Open in Health', 'In the brief'],
        ['Thu 16:42', 'Renewal notice received', 'Open the case', 'In the brief']
      ],
      changesAsof: 'Last visit Thu 11 Feb 15:10. The 06:00 brief itself is unchanged.',
      brief: 'Two work events overlap at 10:30. A home insurance renewal notice arrived yesterday. One new health result is registered.',
      briefAsof: 'Local edition for Fri 12 Feb. Delivered 06:02. Drive coverage was already unverified at 06:00 and the brief says so.',
      now: 7.17, events: [{ a: 10, b: 10.75, lane: 0 }, { a: 10.5, b: 11, lane: 1 }, { a: 17.25, b: 17.75, lane: 0 }], clash: [10.5, 10.75],
      agendaLabel: 'Today from 06:00 to 20:00: Northwind weekly review 10:00 to 10:45, client call 10:30 to 11:00, family pick-up 17:15. Two events overlap from 10:30 to 10:45.',
      week: [['Fri', 3, 1], ['Sat', 1], ['Sun', 1], ['Mon', 2], ['Tue', 2], ['Wed', 3], ['Thu', 1]]
    },
    /* FX-DAY-0212 DAY-02. Counts are those of the fixture. */
    day02: {
      fx: 'FX-DAY-0212 · DAY-02', day: 'feb12',
      date: 'Friday, 12 February 2027', time: '09:20', zone: 'EST', person: 'Avery Chen', scope: 'Personal',
      verified: 'Verified 09:15 · 8 of 9 sources · 1 disconnected', cov: GAP,
      total: 2, totalSt: 'partial', sub: 'Known items. One drive is unverified.',
      counts: { overdue: 0, due: 0, waiting: 1, approval: 1, reminders: 1, agenda: 3, writes: 1, failures: 0 },
      lead: { id: 'PROP-PREP', st: 'approval', chip: 'Your approval', tag: 'Proposal · Tasks', title: 'Move the preparation task from 10:15 to 11:15',
        why: 'The organizer moved the client call to 11:30. Nothing has been written to the task list.',
        next: 'Approve, choose another time, or decline.', primary: 'Approve', secondary: 'Decline', ev: 1 },
      appt: { time: '10:00', title: 'Northwind weekly review', tag: 'Work', st: 'ok', icon: 'check', note: 'No overlap now. Call at 11:30.', prepare: true },
      actions: [
        { n: 2, title: 'Home insurance renewal: revised quote', sub: 'Reported by mail 06:40, not yet verified on the drive. Decision due 12 Apr.', icon: 'bell', color: 'var(--ink2)', href: 'renewal' },
        { n: 3, title: 'Reconnect Google Drive • Household', sub: 'Connection expired. Until then its documents are unknown.', icon: 'slash', color: 'var(--st-unavailable-fg)', href: 'services' }
      ],
      changesTitle: 'What changed while you were away', changesSeg: ['Since your last visit · 3', 'Since the 06:00 brief · 4'],
      changes: [
        ['09:06', 'Proposed: move the preparation task from 10:15 to 11:15', 'Approve or decline', 'Proposal'],
        ['09:05', 'The overlap no longer exists. It left Due today and Approvals; its history is kept.', 'Nothing to do', 'Resolved'],
        ['09:05', 'Client call moved by the organizer from 10:30 to 11:00, now 11:30 to 12:00', 'Open agenda', 'Outlook calendar']
      ],
      changesAsof: 'Last visit 07:10. Calendar snapshot observed 09:05 through the calendar operator.',
      brief: 'Two work events overlap at 10:30. A home insurance renewal notice arrived yesterday. One new health result is registered.',
      briefAsof: 'Local edition for Fri 12 Feb, unchanged since 06:00. The moved call appears only in the live view.',
      now: 9.33, events: [{ a: 10, b: 10.75, lane: 0 }, { a: 11.5, b: 12, lane: 0 }, { a: 17.25, b: 17.75, lane: 0 }],
      agendaLabel: 'Today from 06:00 to 20:00: Northwind weekly review 10:00 to 10:45, client call 11:30 to 12:00, family pick-up 17:15. No overlap.',
      week: [['Fri', 3, 1], ['Sat', 1], ['Sun', 1], ['Mon', 2], ['Tue', 2], ['Wed', 3], ['Thu', 1]]
    },
    /* FX-DAY-0212 DAY-07. Counts are those of the fixture. */
    next: {
      fx: 'FX-DAY-0212 · DAY-07', day: 'feb13',
      date: 'Saturday, 13 February 2027', time: '07:30', zone: 'EST', person: 'Avery Chen', scope: 'Personal',
      verified: 'Verified 07:25 · 9 of 9 sources · full coverage', cov: null,
      signinNotice: '<b>Microsoft sign-in ends in 24 days.</b> Renew it.',
      total: 3, totalSt: null, sub: 'Distinct items, verified 07:25',
      counts: { overdue: 0, due: 0, waiting: 1, approval: 1, reminders: 0, agenda: 1, writes: 1, failures: 1 },
      lead: { id: 'PROP-PREP', st: 'failed', chip: 'Write failed · not retried', tag: 'Proposal · Tasks', title: 'The preparation task was not moved',
        why: 'You approved the move at 09:25 yesterday. The attempt at 09:26 failed and no readback exists.',
        next: 'Check the task list, then reconcile or cancel the change.', primary: 'Check the task list', secondary: 'Cancel change', ev: 2 },
      appt: { time: '10:30', title: 'Family event', tag: 'Family', st: 'ok', icon: 'check', note: 'No conflicts today.', prepare: false },
      actions: [
        { n: 2, title: 'Move the weekly review series to Mondays from 15 Feb', sub: 'Proposed after yesterday\u2019s decision. Needs its own approval. Nothing is written yet.', icon: 'shield', color: 'var(--st-approval-fg)', href: 'agenda' },
        { n: 3, title: 'Meeting follow-up without an owner or date', sub: 'Carried forward once from Fri 12 Feb. Assign it, date it, or reject it.', icon: 'mic', color: 'var(--ink2)', href: 'review' }
      ],
      changesTitle: 'Carried forward from Friday', changesSeg: ['Carried forward · 5', 'Closed or deferred · 2'],
      changes: [
        ['Failed', 'Preparation task move. Visible until reconciled; never retried automatically.', 'Reconcile', 'Since Fri 09:26'],
        ['Approval', 'Series move to Mondays', 'Review', 'Since Fri 16:20'],
        ['Pending', 'Meeting follow-up without owner or date, listed once', 'Review claim', 'Since Fri 16:20'],
        ['Open', 'Send the revised scope summary, no due date', 'Set a date', 'Since 5 Feb'],
        ['Waiting', 'Organizer\u2019s agenda, next review Wed 17 Feb', 'None today', 'Since 10 Feb']
      ],
      changesAsof: 'Not carried: the calendar overlap was resolved on Friday. The renewal reminder is deferred to 13 Mar; its due date stays 12 Apr.',
      brief: 'One approved task change failed yesterday and needs reconciling. The weekly review day is now Monday; a series move awaits approval. One meeting follow-up has no owner.',
      briefAsof: 'Local edition for Sat 13 Feb. One original each for 12 Feb and 13 Feb; neither is changed by later events.',
      now: 7.5, events: [{ a: 10.5, b: 11.5, lane: 0 }],
      agendaLabel: 'Today from 06:00 to 20:00: one family event from 10:30 to 11:30.',
      week: [['Sat', 1, 1], ['Sun', 1], ['Mon', 2], ['Tue', 2], ['Wed', 3], ['Thu', 1], ['Fri', 2]]
    },
    /* FX-HOME-0412 = BRD section 05 */
    s05: {
      fx: 'FX-HOME-0412', day: 'apr12',
      date: 'Monday, 12 April 2027', time: '08:35', zone: 'EDT', person: 'Avery Chen', scope: 'Personal',
      verified: 'Verified 08:30 · 9 of 9 sources · full coverage', cov: null,
      total: 5, totalSt: null, sub: 'Distinct items, verified 08:30',
      counts: { overdue: 1, due: 2, waiting: 2, approval: 2, reminders: 3, agenda: 4, writes: 1, failures: 0 },
      lead: { id: 'A', st: 'overdue', chip: 'Overdue since 08:00', tag: 'Banking', title: 'Request for a missing bank statement',
        why: 'The bank promised an answer by 08:00 today and none is recorded.',
        next: 'Check the latest response.', primary: 'Check latest response', href: 'attention', secondary: 'Defer', ev: 2 },
      appt: { time: '11:30', title: 'Appointment', tag: 'Personal', st: 'ok', icon: 'check', note: 'No conflict. A proposal would move the 14:00 work event to 15:00.', prepare: false },
      actions: [
        { n: 2, title: 'Home insurance renewal decision', sub: 'Due today. The current term ends today and the quote is not accepted or declined.', icon: 'clock', color: 'var(--st-due-fg)', href: 'item' },
        { n: 3, title: 'One health follow-up due today', sub: 'Details are shown only inside Health.', icon: 'clock', color: 'var(--st-due-fg)', href: 'health', tag: 'Health' }
      ],
      changesTitle: 'What changed', changesSeg: ['Since the 06:00 brief · 3', 'Since your last visit · 5'],
      changes: [
        ['08:35', 'E · Schedule change suggested', 'Review proposed time', 'Proposal'],
        ['08:20', 'A · Statement request now overdue', 'Check latest response', 'Date rule'],
        ['08:05', 'B · Prior policy found in OneDrive', 'Compare with new quote', '2 sources']
      ],
      changesAsof: 'Updated 08:35 from verified Aidar changes. The 06:00 brief itself is unchanged.',
      brief: 'Insurance decision due today. The clinic needs a reply. The bank statement is late.',
      briefAsof: 'Local edition for Mon 12 Apr. At 06:00 item A was late but not yet overdue; that change appears only in the live view.',
      now: 8.58, events: [{ a: 7.5, b: 8, past: true, lane: 0 }, { a: 11.5, b: 12.25, lane: 0 }, { a: 14, b: 14.75, lane: 0 }, { a: 16.5, b: 17.25, lane: 0 }, { a: 15, b: 15.75, proposed: true }],
      agendaLabel: 'Today from 06:00 to 20:00: four confirmed events at 07:30, 11:30, 14:00 and 16:30, and one proposed move of the 14:00 event to 15:00.',
      week: [['Mon', 4, 1], ['Tue', 2], ['Wed', 3], ['Thu', 1], ['Fri', 2], ['Sat', 0], ['Sun', 1]]
    },
    /* FX-MORNING-SEED scene QUIET */
    quiet: {
      fx: 'FX-MORNING-SEED · QUIET', day: 'feb14', quiet: true,
      date: 'Sunday, 14 February 2027', time: '08:00', zone: 'EST', person: 'Avery Chen', scope: 'Personal',
      verified: 'Verified 07:55 · 9 of 9 sources · full coverage', cov: null,
      total: 0, sub: 'All zeros verified at 07:55 across all 9 sources.',
      counts: { overdue: 0, due: 0, waiting: 0, approval: 0, reminders: 0, agenda: 1, writes: 0, failures: 0 },
      appt: { time: '15:00', title: 'Family event', tag: 'Family', st: 'ok', icon: 'check', note: 'The only event today. No conflicts.', prepare: false },
      now: 8, events: [{ a: 15, b: 16 }], agendaLabel: 'Agenda for Sunday 14 February between 06:00 and 20:00. One event from 15:00 to 16:00. The time now is 08:00.'
    },
    /* FX-MORNING-SEED scene FIRST_TIME: an unrelated user on first sign-in */
    first: {
      fx: 'FX-MORNING-SEED · FIRST_TIME', day: 'first', first: true,
      date: 'Friday, 12 February 2027', time: '07:10', zone: 'CET', person: 'Avery Chan', scope: 'Personal',
      verified: 'No source connected yet', cov: { kind: 'unknown', html: '<b>Nothing is connected yet.</b> Aidar shows no zero for a source it cannot read.' }
    },
    /* UX state: the device is offline and shows the last verified copy of the seeded morning.
       The copy keeps its own coverage: a source that was disconnected at 07:05 stays disconnected. */
    offline: {
      fx: 'UX state · offline copy of DAY-01', day: 'feb12', stale: true,
      date: 'Friday, 12 February 2027', time: '07:42', zone: 'EST', person: 'Avery Chen', scope: 'Personal',
      verified: 'Offline, copy of 07:05 · 8 of 9 sources · 1 disconnected', cov: GAP,
      offline: '<b>You are offline.</b> Copy of 07:05, not current.',
      total: 2, totalSt: 'stale', sub: 'Partial copy as of 07:05. Not current.',
      counts: { overdue: 0, due: 1, waiting: 1, approval: 1, reminders: 1, agenda: 3, writes: 0, failures: 0 }
    }
  };
  /* UX state: a source-marked urgent notice arrives during DAY-02. No fixture has one on Today; FX-AMI event AM-9 has the rule.
     The notice takes position 1, so the others move down by one. It is one item: once in the total and once in Due today. */
  D.scenarios.urgent = Object.assign({}, D.scenarios.day02, {
    fx: 'UX state · urgent notice on DAY-02', urgent: { html: '<b>Urgent notice in Health.</b> Open it now.', href: 'notice' },
    total: 3, counts: Object.assign({}, D.scenarios.day02.counts, { due: 1 }), lead: Object.assign({}, D.scenarios.day02.lead, { n: 2 }),
    actions: D.scenarios.day02.actions.map(function (a) { return Object.assign({}, a, { n: a.n + 1 }); })
  });
  ['lead', 'appt', 'actions', 'changesTitle', 'changesSeg', 'changes', 'changesAsof', 'brief', 'briefAsof', 'now', 'events', 'clash', 'agendaLabel', 'week'].forEach(function (k) {
    D.scenarios.offline[k] = D.scenarios.seeded[k];
  });

  /* FX-HOME-0412 items, in the binding order "by risk and deadline" */
  D.items0412 = [
    { id: 'A', t: 'Request for a missing bank statement', svc: 'Banking and cards', st: 'overdue', when: 'Answer was promised by 08:00 today', who: 'Waiting on the issuing bank since 5 Apr', buckets: ['Overdue', 'Waiting', 'Reminder 09:00'], href: 'attention' },
    { id: 'B', t: 'Home insurance renewal decision', svc: 'Home insurance renewal', st: 'due', when: 'Due today, date only', who: 'Your approval', buckets: ['Due today', 'Approval', 'Reminder 12:00'], href: 'item' },
    { id: 'C', t: 'One health follow-up', svc: 'Health and family', st: 'due', when: 'Due today', who: 'Details only inside Health', buckets: ['Due today', 'Reminder 10:00'], href: 'health' },
    { id: 'E', t: 'Proposed move of a work event from 14:00 to 15:00 today', svc: 'Work agenda', st: 'approval', when: 'Suggested 08:35', who: 'Nothing has been sent to the calendar', buckets: ['Approval', 'Pending writeback'], href: 'agenda' },
    { id: 'D', t: 'Repair estimate from a body shop', svc: 'Vehicle and transport', st: 'waiting', when: 'Next review Thu 15 Apr', who: 'Waiting on the body shop since 8 Apr', buckets: ['Waiting'], href: 'attention' }
  ];
  /* FX-MORNING-SEED items in the attention union at 07:10 */
  D.items0212 = [
    { id: 'M1', t: 'Two confirmed work events overlap between 10:30 and 10:45', svc: 'Work agenda', st: 'due', when: 'Decide before 10:00', who: 'Your decision', buckets: ['Due today', 'Approval'], href: 'agenda' },
    { id: 'M4', t: 'Waiting for the organizer\u2019s agenda', svc: 'Work agenda', st: 'waiting', when: 'Next review Wed 17 Feb', who: 'Waiting on Dana Lopez since 10 Feb', buckets: ['Waiting'], href: 'meeting' }
  ];

  /* SVC-01 to SVC-13 as shown on Fri 12 Feb 07:10. Home shows one headline number, a date or change, freshness and a route for each. */
  D.services = [
    { no: '01', k: 'brief', icon: 'sunrise', name: 'Morning Brief', n: '12', l: 'sections, frozen 06:00', d: 'Delivered 06:02', f: 'Edition Fri 12 Feb', st: 'ok', stl: 'Frozen' },
    { no: '02', k: 'travel', icon: 'plane', name: 'Travel and airline rewards', n: '22,900', l: 'Aurora Air points', d: '2,000 expire 30 Jun', f: 'Statement 31 Jan', st: 'stale', stl: 'As of 31 Jan' },
    { no: '03', k: 'banking', icon: 'card', name: 'Banking and cards', n: '1', l: 'statement expected', d: 'Card payment due 26 Feb', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '04', k: 'insurance', icon: 'home', name: 'Home insurance renewal', n: '59', l: 'days to the decision', d: 'Quote revised 06:40, reported by mail', f: 'Drive unverified', st: 'partial', stl: 'Partial' },
    { no: '05', k: 'health', icon: 'heart', name: 'Health and family', n: '1', l: 'new result', d: 'Details inside Health', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '06', k: 'vehicle', icon: 'car', name: 'Vehicle and transport', n: '1', l: 'service due in 30 days', d: 'Plate renewal 31 Mar', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '07', k: 'shopping', icon: 'bag', name: 'Shopping and memberships', n: '1', l: 'renewal in 30 days', d: 'Warehouse club 4 Mar', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '08', k: 'utilities', icon: 'bolt', name: 'Home and utilities', n: '2', l: 'bills due in 14 days', d: 'Hydro 19 Feb', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '09', k: 'gov', icon: 'gov', name: 'Government services', n: '0', l: 'expiries in 180 days', d: 'Next filing reminder 30 Apr', f: 'Verified 06:00', st: 'ok', stl: 'OK' },
    { no: '10', k: 'school', icon: 'school', name: 'Education and family', n: '1', l: 'school reply open', d: 'Pick-up today 17:15', f: 'Verified 07:05', st: 'ok', stl: 'OK' },
    { no: '11', k: 'balnexa', icon: 'coins', name: 'Balnexa', n: '1', l: 'handoff candidate', d: 'Not posted; decided in Balnexa', f: 'Checked 06:00', st: 'pending', stl: 'Candidate' },
    { no: '12', k: 'tax', icon: 'ledger', name: 'TaxFinanceAI', n: '0', l: 'open handoffs', d: 'Last handoff 3 Feb', f: 'Checked 06:00', st: 'ok', stl: 'OK' },
    { no: '13', k: 'docs', icon: 'cloud', name: 'Cloud documents', n: '1', l: 'revised, on verified drives', d: 'Google Drive • Household unverified', f: 'Partial 07:05', st: 'partial', stl: 'Partial' }
  ];

  /* Daily Log heatmap: five weeks ending Fri 12 Feb 2027 (UX illustration). null = no record for that day, which is not a zero. */
  D.heat = [{ l: '11 Jan', d: [9, 7, 12, 8, 6, 2, 1] }, { l: '18 Jan', d: [8, 11, 7, 9, 10, 3, 0] }, { l: '25 Jan', d: [7, 9, null, 8, 12, 1, 2] }, { l: '1 Feb', d: [10, 8, 9, 7, 11, 4, 2] }, { l: '8 Feb', d: [9, 8, 10, 7, 2, undefined, undefined], today: 4 }];

  /* FX-EXAM, examination EX-A1 as displayed from Fri 12 Feb 13:30 (report R-A1 revision 3, corrected). prev = EX-A0, 12 Aug 2026. */
  D.exam = [
    { name: 'Lipid panel', rows: [
      { t: 'Total cholesterol', v: '5.20', u: 'mmol/L', ref: '<5.20', flag: '', prev: '5.60 H' },
      { t: 'LDL cholesterol', v: '3.60', u: 'mmol/L', ref: '<3.50', flag: 'H', prev: '3.90 H', corrected: true },
      { t: 'HDL cholesterol', v: '1.30', u: 'mmol/L', ref: '>1.00', flag: '', prev: '1.20' },
      { t: 'Triglycerides', v: '1.60', u: 'mmol/L', ref: '<1.70', flag: '', prev: '1.90 H' }] },
    { name: 'Liver panel', rows: [
      { t: 'ALT', v: '28', u: 'U/L', ref: '7-40', flag: '', prev: null },
      { t: 'AST', v: '24', u: 'U/L', ref: '8-35', flag: '', prev: null },
      { t: 'GGT', v: null, u: 'U/L', ref: '10-60', flag: '', prev: null, missing: 'Not performed: insufficient sample' }] },
    { name: 'Inflammation', rows: [
      { t: 'hs-CRP', v: '<0.3', u: 'mg/L', ref: '<1.0', flag: '', prev: null, limit: true }] },
    { name: 'Chemistry', rows: [
      { t: 'Glucose, fasting', v: '5.4', u: 'mmol/L', ref: '3.9-5.5', flag: '', prev: '5.6 H' }] }
  ];
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
