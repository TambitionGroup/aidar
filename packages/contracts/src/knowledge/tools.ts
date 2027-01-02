import type { Tool } from "../tools.ts";

export const knowledgeTools: readonly Tool[] = [
  {
    name: "get_history",
    title: "Get history",
    kind: "read",
    scopes: ["aidar.search"],
    description: "What was true at one time, as it was known at another time.",
    input: "HistoryRequest",
    output: "HistoryAnswer",
  },
  {
    name: "search_records",
    title: "Search records",
    kind: "read",
    scopes: ["aidar.search"],
    description:
      "Records by kind, by the days on which they fall, or changed since a time, each with its facts and evidence. With the filter brief one Morning Brief as it was published.",
    input: "SearchRecordsInput",
    output: "SearchResult",
  },
  {
    name: "publish_brief",
    title: "Publish brief",
    kind: "write",
    scopes: ["aidar.brief.write"],
    description:
      "Store the one Morning Brief of today: twelve sections, each item with its records and its mark, and what the sources of the monitors published. It is frozen then.",
    input: "PublishBriefInput",
    output: "BriefReceipt",
  },
  {
    name: "claim_mail_read",
    title: "Claim mail reading",
    kind: "write",
    scopes: ["aidar.events.write"],
    description:
      "For the task that a mail button starts: take the oldest open request of this person, with the folders to read, where each range starts and the time limit.",
    input: "ClaimMailReadInput",
    output: "MailReadClaim",
    empty: "NoMailRead",
  },
  {
    name: "report_calendar",
    title: "Report calendar",
    kind: "write",
    scopes: ["aidar.events.write"],
    description:
      "One calendar as it stands: every entry in the days of calendar_window of get_context, with every page and each occurrence by itself, at most 100 in a part. The answer to the last part names the entries that Aidar holds and the list does not. Look them up and send what you found with mode check.",
    input: "ReportCalendarInput",
    output: "CalendarReceipt",
  },
  {
    name: "report_tasks",
    title: "Report tasks",
    kind: "write",
    scopes: ["aidar.events.write"],
    description:
      "One task list as it stands: every open task with every page, at most 100 in a part. The answer to the last part names the tasks that Aidar holds and the list does not. Look them up and send what you found with mode check: completed with its time, moved, gone, or not to be found out.",
    input: "ReportTasksInput",
    output: "TasksReceipt",
  },
  {
    name: "list_pending_actions",
    title: "List pending actions",
    kind: "read",
    scopes: ["aidar.effects"],
    description:
      "The approved changes of calendars and task lists that wait to be written, each with the calendar or list, the values to write and the values that stood there before, and the checks that read only. Ask again with the effect_id directly before each write. Write only when that change comes back, within two minutes.",
    input: "ListPendingActionsInput",
    output: "PendingActions",
  },
  {
    name: "report_effect",
    title: "Report effect",
    kind: "write",
    scopes: ["aidar.effects"],
    description:
      "What became of one approved change: whether you wrote it, what stood there before, and what you read there after it, with the time of that reading. Without a reading the change stays unconfirmed. With mode check the answer to a check.",
    input: "ReportEffectInput",
    output: "EffectReceipt",
  },
];
