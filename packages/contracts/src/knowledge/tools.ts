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
