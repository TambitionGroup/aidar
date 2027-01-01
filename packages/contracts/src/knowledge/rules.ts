// Rules that a person gives the assistants, and the limits of a monitor (sections 05A, 05C and 05D, step PA-03). A rule
// gives no right and switches no check of Aidar off. Owned by the thread for sources and knowledge.
import * as z from "zod";
import { Decimal, Id, Instant, Label, LocalDate, object, Text, Total, Version } from "../base.ts";
import { Service, Word } from "../core/parts.ts";
import { LimitSide, PartKey, SourceAddress } from "./brief.ts";

const scope = <I extends z.ZodType>(id: I) =>
  [
    object({ kind: z.literal("everything") }),
    object({ kind: z.literal("service"), service: Service }),
    object({ kind: z.literal("source"), source: id }),
  ] as const;
const ScopeInput = z.discriminatedUnion("kind", [...scope(z.uuid())]);
const RuleScope = z
  .discriminatedUnion("kind", [
    ...scope(Id),
    object({ kind: z.literal("words"), words: Text }).describe("An inherited rule says it in its own words"),
  ])
  .nullable();
const RuleStatus = z.enum(["active", "proposed", "paused", "ended"]);

const TermValue = object({
  value: Decimal.nullable().describe("Null: not known"),
  unit: Label,
  source: Text.nullable(),
  checked_on: LocalDate.nullable().describe("The day on which a person checked the source. Null: not verified"),
  verified: z.boolean(),
});
const MonitorRule = object({
  items: z.array(object({ item: PartKey, name: Label, unit: Label, source_address: SourceAddress })),
  limits: z.array(
    object({ key: PartKey, item: PartKey, side: LimitSide, limit: TermValue, close_band: TermValue.nullable() }),
  ),
});
const Revision = object({
  row_version: Version,
  recorded_at: Instant.describe("When this version ended"),
  words: Text,
  status: RuleStatus,
  reason: Text.nullable().describe("What the person said when it was changed"),
});
const Rule = object({
  rule_id: Id,
  row_version: Version,
  kind: z.enum(["rule", "monitor", "live_requirement", "answered_question"]),
  concerns_health_of: Id.nullable(),
  words: Text,
  scope: RuleScope,
  how_run: z.string().min(1).max(1000).nullable(),
  output: z.string().min(1).max(1000).nullable(),
  status: RuleStatus,
  implemented: z.boolean().describe("False: Aidar has no function for it yet, so it stays proposed"),
  claim_evidence: Word.nullable(),
  dated_on: LocalDate.nullable(),
  activated_at: Instant.nullable(),
  activated_by: Label.nullable().describe("The name of the account, when it is another one than the caller"),
  retired_on: LocalDate.nullable(),
  given_to_assistants: z.boolean().describe("False for one beyond the first 50, and for every rule that is not active"),
  may_change: z.boolean(),
  may_activate: z.boolean(),
  monitor: MonitorRule.nullable(),
  revisions: z.array(Revision).max(20).describe("The versions before, the newest first"),
});
export const Rules = object({
  rules: z
    .array(Rule)
    .max(500)
    .describe("Those that wait for a decision first, then the active, the paused and the ended"),
  left_out: Total.describe("Active rules that no assistant gets, because there are more than 50"),
});

export const NewRuleInput = object({
  what: Text,
  scope: ScopeInput,
  concerns_health_of: z.uuid().optional(),
  activate: z
    .boolean()
    .optional()
    .describe("Only for the owner of the workspace, or of a health rule with both rights"),
});
const TermChange = object({
  value: Decimal,
  unit: Label,
  source: Text.optional(),
  checked_on: LocalDate.optional(),
}).describe("Without a source and the day of the check it is stored as not verified");
const LimitChange = z.union([
  object({ key: PartKey, removed: z.literal(true) }),
  object({
    key: PartKey,
    item: PartKey.optional(),
    side: LimitSide.optional(),
    limit: TermChange.nullable().optional().describe("Null: the limit is not known"),
    close_band: TermChange.nullable().optional().describe("Null switches the close check off"),
  }),
  object({
    item: PartKey,
    side: LimitSide,
    limit: TermChange.nullable(),
    close_band: TermChange.nullable(),
  }).describe("A new limit. Aidar gives it a key"),
]);
export const RuleVersionInput = object({
  expected_version: Version,
  what: Text.optional(),
  scope: ScopeInput.optional(),
  limits: z.array(LimitChange).min(1).max(20).optional(),
  reason: Text.optional(),
})
  .refine((v) => v.what !== undefined || v.scope !== undefined || v.limits !== undefined, "something to change")
  .meta({ minProperties: 2 })
  .describe("The next version. What is left out stays as it is");
export const RuleDecisionInput = object({
  expected_version: Version,
  decision: z.enum(["activate", "reject", "pause", "retire"]),
  reason: Text.optional(),
});
export const RuleReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  rule_id: Id,
  row_version: Version,
  status: RuleStatus,
});

/** For a client in get_context */
export const GivenRules = {
  rules: z
    .array(
      object({
        rule_id: Id,
        row_version: Version,
        concerns_health_of: Id.nullable(),
        scope: RuleScope,
        words: Text,
        activated_at: Instant,
        activated_by: Label.nullable().describe("The name, when another account activated it"),
      }),
    )
    .describe(
      "How the person wants the work done. A rule gives no right, and is followed within the rights of the client",
    ),
  rules_left_out: Total.describe("Above zero only after a transfer"),
};

export const ruleSchemas = { NewRuleInput, RuleDecisionInput, RuleReceipt, Rules, RuleVersionInput };
