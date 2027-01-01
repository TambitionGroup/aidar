// The one source of every wire shape (Development Plan F-02). OpenAPI, JSON Schema and MCP tool schemas are generated
// from it. Each development thread adds its shapes in its own folder.
import * as z from "zod";
import {
  accepted,
  Count,
  Coverage,
  CoverageGap,
  Cursor,
  contract,
  Envelope,
  ErrorResult,
  envelope,
  Instant,
  object,
  Readback,
  written,
} from "./base.ts";
import {
  type Clients,
  type ClosureReceipt,
  type ConnectionDecision,
  type ConnectionOffer,
  coreSchemas,
  type IDENTIFIED_BY,
  type Session,
  type SignInNotice,
} from "./core/schemas.ts";
import { knowledgeSchemas } from "./knowledge/schemas.ts";
import { phoneSchemas } from "./phone/schemas.ts";

export {
  BATCH_ITEMS,
  BODY_LIMIT_BYTES,
  CONTRACT,
  Count,
  Coverage,
  CoverageGap,
  Cursor,
  Envelope,
  ErrorResult,
  Id,
  LocalDate,
  Locale,
  PAGE_SIZE,
  Provider,
  RequestKey,
  Zone,
} from "./base.ts";
export * from "./core/schemas.ts";
export * from "./knowledge/brief.ts";
export * from "./knowledge/mail.ts";
export * from "./knowledge/rules.ts";
export * from "./knowledge/schemas.ts";
export * from "./phone/inbox.ts";
export * from "./phone/schemas.ts";

const schemaMap = {
  Count,
  Coverage,
  CoverageGap,
  Envelope,
  ErrorResult,
  ...coreSchemas,
  ...knowledgeSchemas,
  ...phoneSchemas,
};
export type SchemaName = keyof typeof schemaMap;
export const schemas: Record<SchemaName, z.ZodType> = schemaMap;

const Place = object({ href: z.string().startsWith("/api/v1/") });

/** The full body of a read: the envelope around one named shape. */
export const readBody = (name: SchemaName) => envelope(schemas[name]);
/** The full body of a write over REST: the receipt and where to read it back. */
export const writeBody = (name: SchemaName) => written(schemas[name], Place);
/** The full body of a request whose work goes on later: the receipt and where its state is. */
export const acceptedBody = (name: SchemaName) => accepted(schemas[name], Place);
const readResult = (name: SchemaName) =>
  object({
    ...{ contract, code: z.literal("OK"), as_of: Instant, coverage: Coverage, data: schemas[name] },
    next_cursor: Cursor.optional().describe("Left out when there is no further page"),
  });
/**
 * What a tool returns in structuredContent: the outcome, or an error with the same code as REST. A write that can find
 * nothing to do has a shape for that answer too.
 */
export const toolOutput = (name: SchemaName, write: boolean, empty?: SchemaName) =>
  z.union([
    write ? written(schemas[name], Readback) : readResult(name),
    ...(empty ? [readResult(empty)] : []),
    ErrorResult,
  ]);

export type ClosureReceiptData = z.infer<typeof ClosureReceipt>;
export type SessionData = z.infer<typeof Session>;
export type ClientsData = z.infer<typeof Clients>;
export type IdentifiedBy = (typeof IDENTIFIED_BY)[number];
export type ConnectionOfferData = z.infer<typeof ConnectionOffer>;
export type SignInNoticeData = z.infer<typeof SignInNotice>;
export type ConnectionDecisionData = z.infer<typeof ConnectionDecision>;
export type ErrorBody = z.infer<typeof ErrorResult>;
export type Schema<Out = unknown> = z.ZodType<Out>;
export type SchemaIssue = z.core.$ZodIssue;
