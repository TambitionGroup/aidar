// Health and the widget. Owned by the thread for phone, recovery and health.
import * as z from "zod";
import {
  BATCH_ITEMS,
  Decimal,
  Id,
  Instant,
  Label,
  LocalDate,
  LocalTime,
  object,
  PAGE_SIZE,
  RequestKey,
  Text,
  Total,
  Version,
  Zone,
} from "../base.ts";
import { inboxSchemas } from "./inbox.ts";

// Health
export const Examination = object({
  examination_id: Id,
  facility: Label.nullable(),
  collected_at: Instant.nullable(),
  performed_on: LocalDate.nullable(),
  visit_id: Id.nullable(),
  report: object({
    report_id: Id,
    revision: Version,
    status: z.enum(["preliminary", "final", "corrected", "amended", "cancelled", "entered_in_error"]),
    revisions: z.array(
      object({ revision: Version, status: z.string().regex(/^[a-z_]{1,64}$/), issued_on: LocalDate.nullable() }),
    ),
  }),
  declared_row_count: Total.nullable(),
  total_rows: Total,
  rows: z
    .array(
      object({
        row_id: Id,
        order: z.int().min(1),
        panel: Label.nullable(),
        test: Label,
        kind: z.enum(["numeric", "limit", "qualitative", "text", "missing"]),
        value: z.string().max(4000).nullable().describe("As the laboratory printed it"),
        comparator: z.enum(["<", "<=", ">", ">="]).nullable(),
        unit: Label.nullable(),
        reference: Label.nullable(),
        source_flag: Label.nullable().describe("The flag of the laboratory. Aidar computes none."),
        missing_reason: Text.nullable(),
        corrected: z.boolean(),
        locator: Id.nullable(),
        previous: object({
          value: z.string(),
          comparator: z.string().nullable(),
          source_flag: Label.nullable(),
          collected_at: Instant,
        }).nullable(),
      }),
    )
    .max(PAGE_SIZE),
});
const Metric = z.string().regex(/^[a-z_]{1,64}$/);
export const HealthBatch = object({
  schema: z.literal("aidar.health_batch.v1"),
  request_key: RequestKey,
  window: object({ start: Instant, end: Instant, zone: Zone }),
  slot: object({ local_date: LocalDate, local_time: LocalTime }).nullable(),
  device: object({ time: Instant, lock_state: z.enum(["locked", "unlocked", "unknown"]) }),
  periods: z
    .array(
      object({
        metric: Metric,
        grain: z.enum(["hour", "day"]),
        start: z.union([LocalDate, Instant]),
        value: Decimal,
        unit: Label,
        origin: Metric,
      }),
    )
    .max(BATCH_ITEMS),
  samples: z
    .array(
      object({
        metric: Metric,
        start: Instant,
        end: Instant,
        value: Decimal,
        unit: Label,
        origin: Metric,
        sample_id: Id.nullable(),
      }),
    )
    .max(BATCH_ITEMS),
})
  .refine((b) => b.periods.length + b.samples.length <= BATCH_ITEMS, "too many items")
  .describe(
    `At most ${BATCH_ITEMS} periods and samples together. Subject and grant come from the device, never from the body.`,
  );
export const HealthBatchReceipt = object({
  receipt_id: Id,
  batch_id: Id,
  state: z.enum(["accepted", "duplicate", "held"]),
  item_count: Total,
  committed_at: Instant,
});

// Widget (section 05). Exactly these fields, without an envelope.
export const WidgetSummary = object({
  schema: z.literal(1),
  as_of: Instant,
  coverage: z.enum(["complete", "partial"]),
  brief: z.enum(["available", "pending", "missing"]),
  counts: object({
    attention: Total,
    waiting: Total,
    agenda: Total.nullable(),
    mail: Total.nullable().describe("Mail items that Aidar processed"),
    inbox: Total.nullable(),
    health_due: Total.optional().describe("Present only with the Health option on"),
  }),
  next_local_time: LocalTime.nullable(),
  theme: z.enum(["classical", "grace", "winter"]),
});

/** The shapes of this folder that have a name in the contract. */
export const phoneSchemas = { ...inboxSchemas, Examination, HealthBatch, HealthBatchReceipt, WidgetSummary };
