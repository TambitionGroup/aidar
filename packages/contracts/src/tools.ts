// The MCP tools of contract v0: the run protocol of an operator (context, submit, read back, coverage, close) and the
// history question. The other tools of section 07 are in pending.ts.
import type { SchemaName } from "./schemas.ts";

export const SCOPES = [
  "aidar.context",
  "aidar.search",
  "aidar.events.write",
  "aidar.intake",
  "aidar.effects",
  "aidar.brief.write",
  "aidar.meetings.write",
  "aidar.health.read",
  "aidar.health.write",
  "aidar.review",
] as const;
export type Scope = (typeof SCOPES)[number];

export type Tool = {
  name: string;
  title: string;
  kind: "read" | "write";
  /** Any one of them opens the tool. For a tool of two functions the writer rule then decides. */
  scopes: readonly Scope[];
  description: string;
  input: SchemaName;
  output: SchemaName;
};

export const TOOLS: readonly Tool[] = [
  {
    name: "get_context",
    title: "Get context",
    kind: "read",
    scopes: ["aidar.context"],
    description:
      "What this client may do now: scopes, capabilities, writer roles, expected slots and verified boundaries.",
    input: "NoInput",
    output: "Context",
  },
  {
    name: "get_receipt",
    title: "Get receipt",
    kind: "read",
    scopes: ["aidar.context"],
    description: "The stored receipt of an earlier write, by request key or receipt. Use it first after a timeout.",
    input: "GetReceiptInput",
    output: "Receipt",
  },
  {
    name: "get_event",
    title: "Get event",
    kind: "read",
    scopes: ["aidar.context"],
    description: "Current permitted fields and version of one event.",
    input: "GetEventInput",
    output: "EventDetail",
  },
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
    name: "submit_event",
    title: "Submit event",
    kind: "write",
    scopes: ["aidar.events.write"],
    description: "Submit one typed business event. No message text and no attachment.",
    input: "SubmitEventInput",
    output: "EventReceipt",
  },
  {
    name: "report_coverage",
    title: "Report coverage",
    kind: "write",
    scopes: ["aidar.events.write"],
    description: "Report what was read in one folder class, also when the read failed.",
    input: "ReportCoverageInput",
    output: "CoverageReceipt",
  },
  {
    name: "close_run",
    title: "Close run",
    kind: "write",
    scopes: ["aidar.events.write", "aidar.brief.write"],
    description:
      "Close one run against its delivery evidence. A mail run needs the scope for events, a brief the scope for briefs.",
    input: "CloseRunInput",
    output: "RunReceipt",
  },
];
