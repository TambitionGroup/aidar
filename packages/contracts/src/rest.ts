// The REST operations of contract v0: what the foundation and the first working slice need. The rest is in pending.ts.

import { coreRoutes } from "./core/rest.ts";
import { knowledgeRoutes } from "./knowledge/rest.ts";
import type { Code } from "./outcomes.ts";
import { phoneRoutes } from "./phone/rest.ts";
import type { SchemaName } from "./schemas.ts";

export type Principal = "public" | "user" | "client" | "widget" | "device";
export type Param = {
  name: string;
  in: "path" | "query";
  required?: boolean;
  schema:
    | "Id"
    | "Cursor"
    | "Bucket"
    | "Provider"
    | "WriterFunction"
    | "LocalDate"
    | "LogKind"
    | "ActivityGroup"
    | "DeviceClass"
    | "TaskGroup"
    | "InboxGroup"
    | "ProposalGroup"
    | "RecordKind"
    | "MarkedKind"
    | "CalendarKind";
};
export type Operation = {
  id: string;
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  principal: Principal;
  summary: string;
  write?: true;
  /** The write names an expected version in If-Match. */
  versioned?: true;
  params?: Param[];
  body?: SchemaName;
  /**
   * redirect: a 302. read: the envelope around the shape. write: a receipt. accepted: a receipt for work that goes on
   * later. bare: exactly the shape.
   */
  answer: { kind: "redirect" } | { kind: "read" | "write" | "accepted" | "bare"; schema: SchemaName };
  errors: Exclude<Code, "OK" | "COMMITTED" | "REPLAY" | "HELD" | "ACCEPTED">[];
  /** With these statuses the body can also be this shape, which says more than the general one. */
  refusal?: { status: number[]; schema: SchemaName };
};

export const REST: readonly Operation[] = [...coreRoutes, ...knowledgeRoutes, ...phoneRoutes];
