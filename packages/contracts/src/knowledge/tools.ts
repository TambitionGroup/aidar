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
];
