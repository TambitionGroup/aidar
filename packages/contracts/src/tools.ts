// The MCP tools of contract v0: the run protocol of an operator (context, submit, read back, coverage, close) and the
// history question. The other tools of section 07 are in pending.ts.
import { coreTools } from "./core/tools.ts";
import { knowledgeTools } from "./knowledge/tools.ts";
import { phoneTools } from "./phone/tools.ts";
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
  /** A write that can find nothing to do answers OK with this shape, and stores nothing. */
  empty?: SchemaName;
};

export const TOOLS: readonly Tool[] = [...coreTools, ...knowledgeTools, ...phoneTools];
