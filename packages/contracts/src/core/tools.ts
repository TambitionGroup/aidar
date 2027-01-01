import type { Tool } from "../tools.ts";

export const coreTools: readonly Tool[] = [
  {
    name: "get_context",
    title: "Get context",
    kind: "read",
    scopes: ["aidar.context"],
    description:
      "What this client may do now: scopes, capabilities, writer roles, expected slots, verified boundaries and messages to read again. Also the rules of the person, and for the author the work of the Morning Brief.",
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
    output: "EventForClient",
  },
  {
    name: "submit_event",
    title: "Submit event",
    kind: "write",
    scopes: ["aidar.events.write"],
    description:
      "Submit one typed business event, or one urgent mark of a source. No message text and no content of an attachment.",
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
      "Close one run against its delivery evidence and learn what was not read. A mail run needs the scope for events, a brief the scope for briefs.",
    input: "CloseRunInput",
    output: "RunReceipt",
  },
];
