export const phoneEn = {
  "title.health_follow_up": "Health follow-up",
  "title.health_appointment": "Health appointment",
  "title.health_change": "Change to a health item",
  "action.open_in_health": "Open in Health",
  "issue.owner_needed": "Say whose it is and whether it concerns that person's health.",
  "issue.several_items": "Several files carry this name. Choose one.",
  "issue.no_question": "This file does not wait for this answer.",
  "issue.sorted_by_person": "A person said that this file is not about health.",
  "issue.lease_ended": "The time to read this file is over. Claim it again.",
  "issue.check_needs_folder": "Aidar may not read this folder now. Look at it in Sources.",
} as const;

export const phoneZhCN: Record<keyof typeof phoneEn, string> = {
  "title.health_follow_up": "健康跟进事项",
  "title.health_appointment": "健康预约",
  "title.health_change": "健康事项的变更",
  "action.open_in_health": "在健康中打开",
  "issue.owner_needed": "请说明这是谁的文件，以及是否涉及此人的健康。",
  "issue.several_items": "有几个文件同名。请选择其中一个。",
  "issue.no_question": "这个文件并不在等待这个回答。",
  "issue.sorted_by_person": "已有人说明这个文件与健康无关。",
  "issue.lease_ended": "读取这个文件的时限已过。请重新领取。",
  "issue.check_needs_folder": "Aidar 目前不能读取这个文件夹。请在“来源”中查看。",
};
