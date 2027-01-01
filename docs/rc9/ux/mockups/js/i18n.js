/* Aidar UX mockups - interface strings. English is the key; Simplified Chinese is looked up here.
   The mockups translate the shell, the Home first viewport, the next actions and the status vocabulary.
   Text that comes from a source (an event title, a file name, a sender) keeps the language of the source. */
(function (A) {
  var zh = {
    /* shell */
    'Today': '今日', 'Agenda': '日程', 'Knowledge': '知识', 'Health': '健康', 'Inbox': '收件箱', 'More': '更多',
    'Personal': '个人', 'Search all records': '搜索全部记录', 'Search records and sources': '搜索记录与来源', 'Search': '搜索',
    'Morning Brief': '晨间简报', 'All 13 services': '全部 13 项服务', 'Daily Log': '每日日志', 'Sources': '来源', 'Widget': '小组件',
    'Menu and all services': '菜单与全部服务', 'Dot': 'Dot', 'Duet': 'Duet',
    /* dates, freshness and coverage */
    'Friday, 12 February 2027': '2027年2月12日 星期五', 'Saturday, 13 February 2027': '2027年2月13日 星期六',
    'Sunday, 14 February 2027': '2027年2月14日 星期日', 'Monday, 12 April 2027': '2027年4月12日 星期一',
    'Verified 07:05 · 8 of 9 sources · 1 disconnected': '07:05 已核实 · 9 个来源中的 8 个 · 1 个已断开',
    'Verified 09:15 · 8 of 9 sources · 1 disconnected': '09:15 已核实 · 9 个来源中的 8 个 · 1 个已断开',
    'Verified 07:25 · 9 of 9 sources · full coverage': '07:25 已核实 · 全部 9 个来源 · 覆盖完整',
    'Verified 08:30 · 9 of 9 sources · full coverage': '08:30 已核实 · 全部 9 个来源 · 覆盖完整',
    'Verified 07:55 · 9 of 9 sources · full coverage': '07:55 已核实 · 全部 9 个来源 · 覆盖完整',
    'No source connected yet': '尚未连接任何来源',
    'Offline, copy of 07:05 · 8 of 9 sources · 1 disconnected': '离线，07:05 的副本 · 9 个来源中的 8 个 · 1 个已断开',
    '<b>Google Drive • Household is disconnected.</b> Unknown since Wed 21:00, not zero.': '<b>Google Drive • Household 已断开。</b>自周三 21:00 起状态未知，并非为零。',
    '<b>Nothing is connected yet.</b> Aidar shows no zero for a source it cannot read.': '<b>尚未连接任何来源。</b>对于无法读取的来源，Aidar 不显示零。',
    '<b>You are offline.</b> Copy of 07:05, not current.': '<b>您处于离线状态。</b>这是 07:05 的副本，并非最新。',
    '<b>Google Drive • Household</b> off since Wed 21:00.': '<b>Google Drive • Household</b> 自周三 21:00 起断开。',
    '<b>Urgent notice in Health.</b> Open it now.': '<b>健康中有一条紧急通知。</b>请立即打开。',
    '<b>Microsoft sign-in ends in 24 days.</b> Renew it.': '<b>Microsoft 登录将在 24 天后失效。</b>请立即续期。',
    /* attention block */
    'Needs attention': '需要关注', 'Nothing needs attention': '没有需要关注的事项',
    'Known items. One drive is unverified.': '已知事项。一个云盘尚未核实。',
    'Distinct items, verified 07:25': '去重后的事项，07:25 已核实', 'Distinct items, verified 08:30': '去重后的事项，08:30 已核实',
    'All zeros verified at 07:55 across all 9 sources.': '全部 9 个来源于 07:55 核实，均为零。',
    'Counts appear after you connect a source.': '连接来源后才会显示计数。',
    'Partial copy as of 07:05. Not current.': '07:05 的部分副本，并非最新。',
    'Overdue': '已逾期', 'Due today': '今日到期', 'Waiting': '等待对方', 'Approvals': '待批准', 'Reminders': '提醒',
    'Write-back': '待写回', 'Failures': '失败',
    /* first decision */
    'First decision': '首要决定', 'Why now': '为何现在', 'Next': '下一步', 'Evidence': '证据', 'Defer': '推迟', 'Open': '打开',
    'Decide before 10:00': '10:00 前决定',
    'Two work events overlap from 10:30 to 10:45': '两项工作日程在 10:30 至 10:45 重叠',
    'Work calendar': '工作日历',
    'Northwind weekly review 10:00 to 10:45 and the client call 10:30 to 11:00 are both confirmed.': 'Northwind weekly review（10:00 至 10:45）与客户电话（10:30 至 11:00）均已确认。',
    'Decide which to attend, or ask to move one.': '决定参加哪一项，或请求将其中一项改期。',
    'Review the overlap': '查看重叠',
    'Your approval': '需要您批准',
    'Move the preparation task from 10:15 to 11:15': '将准备任务从 10:15 移至 11:15',
    'Proposal · Tasks': '提议 · 任务',
    'The organizer moved the client call to 11:30. Nothing has been written to the task list.': '组织者已将客户电话改到 11:30。任务清单尚未写入任何更改。',
    'Approve, choose another time, or decline.': '批准、另选时间，或拒绝。',
    'Approve': '批准', 'Decline': '拒绝',
    'Write failed · not retried': '写入失败 · 未重试',
    'The preparation task was not moved': '准备任务未被移动',
    'You approved the move at 09:25 yesterday. The attempt at 09:26 failed and no readback exists.': '您昨天 09:25 批准了移动。09:26 的尝试失败，且没有回读记录。',
    'Check the task list, then reconcile or cancel the change.': '先查看任务清单，再核对或取消此更改。',
    'Check the task list': '查看任务清单', 'Cancel change': '取消更改',
    'Overdue since 08:00': '自 08:00 起逾期',
    'Request for a missing bank statement': '索取缺失的银行对账单', 'Banking': '银行',
    'The bank promised an answer by 08:00 today and none is recorded.': '银行承诺今天 08:00 前答复，但尚无记录。',
    'Check the latest response.': '查看最新答复。', 'Check latest response': '查看最新答复',
    /* next appointment */
    'Next appointment': '下一项日程', 'Prepare': '会前准备', 'Work': '工作', 'Family': '家庭',
    'Family event': '家庭活动', 'Appointment': '预约',
    'Overlaps Client call, 10:30.': '10:30 与 Client call 重叠。',
    'No overlap now. Call at 11:30.': '现在已无重叠。电话在 11:30。',
    'No conflicts today.': '今日无冲突。', 'The only event today. No conflicts.': '今日唯一的日程，无冲突。',
    'No conflict. A proposal would move the 14:00 work event to 15:00.': '无冲突。有一项提议拟将 14:00 的工作日程改到 15:00。',
    /* next actions */
    'Next actions': '接下来的行动',
    'Home insurance renewal: revised quote': '房屋保险续保：报价已修订',
    'Reported by mail 06:40, not yet verified on the drive. Decision due 12 Apr.': '06:40 由邮件报告，尚未在云盘上核实。4月12日前需作决定。',
    'Reconnect Google Drive • Household': '重新连接 Google Drive • Household',
    'Connection expired. Until then its documents are unknown.': '连接已过期。重新连接之前，其中的文档状态未知。',
    'What changed while you were away': '您离开期间的变化',
    'Move the weekly review series to Mondays from 15 Feb': '自 2月15日起将每周例会系列改到周一',
    'Proposed after yesterday’s decision. Needs its own approval. Nothing is written yet.': '依据昨天的决定提出，需另行批准。尚未写入任何内容。',
    'Meeting follow-up without an owner or date': '会议后续事项，尚无负责人和日期',
    'Carried forward once from Fri 12 Feb. Assign it, date it, or reject it.': '自 2月12日（周五）顺延一次。请指定负责人、设定日期，或将其拒绝。',
    'Carried forward from Friday': '自周五顺延',
    'Home insurance renewal decision': '房屋保险续保决定',
    'Due today. The current term ends today and the quote is not accepted or declined.': '今日到期。当前保期今日结束，报价尚未接受或拒绝。',
    'One health follow-up due today': '一项健康跟进今日到期',
    'Details are shown only inside Health.': '详情仅在“健康”中显示。',
    /* status vocabulary */
    'Verified': '已核实', 'Partial': '部分', 'Stale': '已过期', 'Unknown': '未知', 'Unavailable': '不可用', 'Failed': '失败',
    'Pending': '待处理', 'Proposed': '提议', 'Approval needed': '需要批准',
    /* sections below the first viewport: headings only */
    'What changed': '有何变化', 'Since the 06:00 brief': '自 06:00 晨报以来', 'Since your last visit': '自上次访问以来'
  };
  A.T = function (ctx, s) { return ctx && ctx.lang === 'zh' && zh[s] ? zh[s] : s; };
  A.zh = zh;
})(typeof window !== 'undefined' ? (window.AidarMock = window.AidarMock || {}) : (globalThis.AidarMock = globalThis.AidarMock || {}));
