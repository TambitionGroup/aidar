// A case, its closing and what it taught (section 05C, Data Design 09, Closing a case and what it taught). Owned by the
// core thread.
import * as z from "zod";
import { Id, Instant, LocalDate, object, Text, Title, Version } from "../base.ts";
import { Word } from "./parts.ts";
import { CASE_PARTS, changedFields, Long, recordFields } from "./records.ts";

const Result = z.enum(["reached", "partly", "not_reached", "given_up"]);
const closing = {
  closed_on: LocalDate.describe("Not in the future and not before the start"),
  result: Result,
  outcome: Long,
};
const expected_version = Version.describe("The version that the page showed");
export const ChangeCaseInput = z.discriminatedUnion("action", [
  object({
    action: z.literal("close"),
    expected_version,
    ...closing,
    open_items_seen: z.array(Id).max(200).describe("The open items that the page showed. Closing ends none of them"),
  }),
  object({
    action: z.literal("correct"),
    expected_version,
    changes: object(closing)
      .partial()
      .refine((c) => Object.keys(c).length > 0, "at least one field")
      .meta({ minProperties: 1 }),
    reason: Text.optional(),
  }),
  object({ action: z.literal("reopen"), expected_version, reason: Text.optional() }),
]);
export const CaseReceipt = object({
  receipt_id: Id,
  id: Id,
  row_version: Version,
  disposition: z.enum(["closed", "corrected", "reopened"]),
  experience: Id.nullable().describe("An experience from an earlier closing that is to be looked at again"),
  committed_at: Instant,
});
export const ChangeExperienceInput = z.discriminatedUnion("action", [
  object({
    action: z.literal("correct"),
    expected_version,
    changes: changedFields("case_experience"),
    reason: Text.optional(),
  }),
  object({ action: z.literal("withdraw"), expected_version, reason: Text }),
]);
export const ExperienceReceipt = object({
  receipt_id: Id,
  id: Id,
  row_version: Version,
  disposition: z.enum(["corrected", "withdrawn"]),
  committed_at: Instant,
});
/** The part of GET /events/{id} for a record of kind case */
export const CaseDetail = object({
  state: z.enum(["open", "closed", "withdrawn"]),
  opened_on: LocalDate.nullable(),
  closed: object({ on: LocalDate, result: Result, outcome: Long }).nullable(),
  entries: z
    .array(
      object({
        id: Id,
        kind: Word,
        part: z.enum(CASE_PARTS),
        title: Title,
        on: LocalDate.nullable(),
        late: z.boolean().describe("It came after the case was closed"),
      }),
    )
    .max(200),
  open_items: z
    .array(object({ id: Id, title: Title, state: z.enum(["open", "waiting"]), due: LocalDate.nullable() }))
    .max(200),
  experience: object({
    id: Id,
    row_version: Version,
    ...recordFields.case_experience.omit({ case: true }).partial().shape,
    mark: z.enum(["case_reopened", "case_withdrawn"]).nullable(),
  }).nullable(),
  steps: object({ close: z.boolean(), correct: z.boolean(), reopen: z.boolean(), add_experience: z.boolean() }),
});
