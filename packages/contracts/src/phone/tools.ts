import type { Tool } from "../tools.ts";

export const phoneTools: readonly Tool[] = [
  {
    name: "claim_intake",
    title: "Claim a file",
    kind: "write",
    scopes: ["aidar.intake"],
    description:
      "Take one file that waits in an Inbox folder, or one file that the person names, for a limited time. The answer has what you need to open it with your own connector. held: a question waits for the person in Aidar. Then read nothing.",
    input: "ClaimIntakeInput",
    output: "IntakeClaim",
    empty: "NoIntake",
  },
  {
    name: "submit_findings",
    title: "Submit findings",
    kind: "write",
    scopes: ["aidar.intake"],
    description:
      "What the claimed file is and says, as typed findings with the page of each, and how many pages you read. Say health_found when it is about somebody's health. Never text of the file.",
    input: "SubmitFindingsInput",
    output: "FindingsReceipt",
  },
];
