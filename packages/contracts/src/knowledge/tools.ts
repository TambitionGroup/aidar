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
];
