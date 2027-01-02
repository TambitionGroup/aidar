// The Morning Brief, its monitors, and the reading of records for its author (sections 05A, 05B and 07, steps XO-04 and
// PA-03). The author sends what it found. Aidar computes coverage, change, distance and state. Owned by the thread for
// sources and knowledge.
import * as z from "zod";
import {
  Coverage,
  Decimal,
  freeText,
  Id,
  Instant,
  Label,
  LocalDate,
  Locale,
  object,
  PAGE_SIZE,
  RequestKey,
  RuleStatus,
  Text,
  typedText,
  Version,
  Zone,
} from "../base.ts";
import { BUCKETS, SaidThrough, Service, Title, Word } from "../core/parts.ts";

const numbers = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
export const SECTION_CODES = numbers.map((n) => `MB-${n}`) as [string, ...string[]];
export const MONITORS_MAX = 50;
const ITEMS_MAX = 50;
/** A public page of a source. No name or password may stand in it. */
export const SourceAddress = z
  .string()
  .regex(/^https:\/\/[^\s"<>@/]{3,250}(\/[^\s"<>]{0,1700})?$/)
  .describe("Public address of the source");
/** The key of a measured item or of a limit, within its monitor */
export const PartKey = z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/);
export const LimitSide = z.enum(["lower", "upper"]);

// The records that a text rests on
export const RECORD_KINDS = ["event", "obligation", "proposal", "claim", "exception", "fact"] as const;
const recordRef = <I extends z.ZodType>(id: I) =>
  object({
    kind: z.enum(RECORD_KINDS),
    id,
    version: Version.nullable().describe("As it was read. Null for a fact, whose ID names one version"),
  });
const NamedRecord = recordRef(z.uuid());
const RecordRef = recordRef(Id);
const Mark = z
  .enum(["observed", "carried_forward", "prior_edition", "not_verified"])
  .describe("Seen in this run, carried forward, taken from an earlier edition, or not verified");

// What the author sends
const Found = z.array(NamedRecord).max(50);
const PartInput = z.discriminatedUnion("state", [
  object({
    state: z.literal("written"),
    text: freeText(4000).nullable(),
    records: Found.describe("What the text rests on. An item names its own"),
    items: z
      .array(
        object({ text: Text, mark: Mark, records: Found }).superRefine((item, context) => {
          if (item.records.length === 0 && item.mark !== "not_verified")
            context.addIssue({ code: "custom", path: ["mark"], input: item.mark });
        }),
      )
      .max(ITEMS_MAX),
  }).superRefine((part, context) => {
    if (part.text === null && part.items.length === 0)
      context.addIssue({ code: "custom", path: ["items"], input: part.items });
  }),
  object({ state: z.literal("nothing").describe("Looked at, and there is nothing") }),
  object({ state: z.literal("gap"), reason: Text.describe("Why this part is missing") }),
]);
/** Marks the second of two entries with one key, so that the answer names the place. */
const once =
  <T>(field: string, key: (entry: T) => string) =>
  (list: readonly T[], context: z.RefinementCtx) => {
    const seen = new Set<string>();
    for (const [i, entry] of list.entries()) {
      if (seen.has(key(entry))) context.addIssue({ code: "custom", path: [i, field], input: key(entry) });
      seen.add(key(entry));
    }
  };
const Section = object({
  code: z.enum(SECTION_CODES),
  general: PartInput.describe("No word about anybody's health, and no record that is marked for a person"),
  health: z
    .array(object({ person: z.uuid(), part: PartInput }))
    .max(20)
    .superRefine(once("person", (h) => h.person))
    .describe("One part for each person whose health the section speaks of"),
});
const Reading = z.union([
  object({
    item: PartKey,
    observed_at: Instant.describe("When the source was read"),
    published_at: z
      .union([LocalDate, Instant])
      .nullable()
      .describe("When the source says that the value was published"),
    value: Decimal,
    unit: Label,
    source_address: SourceAddress,
    verified: z.boolean().describe("True only for a value read at the address of the rule, in the unit of the rule"),
    market_closed: z.boolean().optional(),
  }),
  object({
    item: PartKey,
    observed_at: Instant,
    value: z.null(),
    missing_reason: z.enum(["nothing_published", "not_readable"]),
    market_closed: z.boolean().optional(),
  }),
]);
const Figure = object({
  value: Decimal,
  unit: Label,
  on: LocalDate.describe("The day for which the source published it"),
  source_address: SourceAddress,
  verified: z.boolean(),
});
const SourceRead = object({
  name: Label,
  outcome: z.enum(["completed", "partial", "failed", "not_read"]),
  read_through: Instant.nullable(),
});
export const PublishBriefInput = object({
  request_key: RequestKey,
  local_date: LocalDate,
  scope: z.literal("personal"),
  edition: z.literal("original"),
  cutoff: typedText(500).describe("The value of get_context for this date, unchanged"),
  lead: object({ text: freeText(2000), records: Found })
    .nullable()
    .describe("One paragraph for Home. No word about anybody's health"),
  coverage: z.array(SourceRead).max(50).describe("What the author itself read. Aidar adds its own coverage"),
  sections: z
    .array(Section)
    .length(SECTION_CODES.length)
    .superRefine((sections, context) => {
      for (const [i, { code }] of sections.entries())
        if (code !== SECTION_CODES[i]) context.addIssue({ code: "custom", path: [i, "code"], input: code });
    })
    .describe("All twelve, in their order"),
  monitors: z
    .array(
      object({
        monitor_id: z.uuid(),
        readings: z
          .array(Reading)
          .min(1)
          .max(10)
          .superRefine(once("item", (r) => r.item)),
        reference_figure: Figure.optional(),
        valuation: Figure.optional(),
      }),
    )
    .max(MONITORS_MAX)
    .superRefine(once("monitor_id", (m) => m.monitor_id))
    .optional()
    .describe("What each source published. No change, distance, state or flag: Aidar computes them"),
});

// Monitors with what Aidar computed
const LimitState = z.enum(["clear", "close", "reached", "unknown", "close_check_not_set"]);
const BriefMonitorState = object({
  monitor_id: Id,
  limits: z.array(object({ limit: PartKey, state: LimitState })),
});
export const MonitorStates = z.array(BriefMonitorState).max(MONITORS_MAX);
const MissingReason = z.enum(["nothing_published", "not_readable", "not_checked"]);
const limitResult = {
  key: PartKey,
  side: LimitSide,
  limit: Decimal.nullable().describe("Null: not known"),
  close_band: Decimal.nullable().describe("Null: no band is set"),
  unit: Label.nullable(),
  distance: Decimal.nullable().describe("Positive while the limit is not reached"),
  state: LimitState,
  flag: z.enum(["close", "reached"]).nullable(),
};
const observed = {
  value: Decimal.nullable(),
  value_verified: z.boolean().describe("False for a lead. Nothing is computed from it"),
  missing_reason: MissingReason.nullable(),
  market_closed: z.boolean(),
  change: Decimal.nullable(),
};
const Earlier = object({ value: Decimal, date: LocalDate.describe("The edition that showed it") }).nullable();
const ShownFigure = object({
  value: Decimal,
  unit: Label,
  on: LocalDate,
  source_address: SourceAddress,
  verified: z.boolean(),
});
const MonitorType = z.enum(["financial_product", "exchange_rate", "market_index", "other"]);
export const MonitorLine = object({
  monitor_id: Id,
  rule_version: Version,
  name: Label,
  type: MonitorType,
  items: z.array(
    object({
      ...{ item: PartKey, name: Label, unit: Label, ...observed },
      observed_at: Instant,
      published_at: z.union([LocalDate, Instant]).nullable(),
      source_address: SourceAddress.nullable(),
      previous: Earlier.describe("The latest earlier verified value, against which the change is counted"),
    }),
  ),
  limits: z
    .array(object({ ...limitResult, item: PartKey }))
    .describe("Each with its own state. Empty: no limit was agreed, and the product has no state"),
  reference_figure: ShownFigure.nullable(),
  valuation: ShownFigure.nullable(),
});
const Term = object({
  term: z.enum(["limit", "close_band", "reference_figure", "valuation"]),
  limit: PartKey.nullable().describe("The key of the limit that the term belongs to"),
  item: PartKey.nullable(),
  side: LimitSide.nullable(),
  value: Decimal.nullable(),
  unit: Label.nullable(),
  source: z.string().min(1).max(2000).nullable(),
  checked_on: LocalDate.nullable(),
  verified: z.boolean(),
});
export const Monitor = object({
  monitor_id: Id,
  row_version: Version,
  name: Label,
  type: MonitorType,
  status: RuleStatus,
  may_change: z.boolean(),
  items: z.array(object({ item: PartKey, name: Label, unit: Label, source_address: SourceAddress })),
  terms: z.array(Term),
  series: z
    .array(
      object({
        ...{ date: LocalDate, rule_version: Version, item: PartKey, unit: Label.nullable(), ...observed },
        limits: z.array(object(limitResult)),
      }),
    )
    .max(600)
    .describe("The latest 60 editions, the newest first. Stored results only"),
});

// The edition as it is read
const Part = object({
  state: z.enum(["written", "nothing", "gap"]),
  reason: Text.nullable().describe("Of a gap"),
  text: freeText(4000).nullable(),
  records: z.array(RecordRef),
  items: z.array(object({ text: Text, mark: Mark, records: z.array(RecordRef) })),
  people: z.array(Id).max(2).describe("Whose health the part is about. Empty for the general part, which stands first"),
  unverified: z
    .array(Label)
    .describe("Sources behind this section that were not verified at the cutoff. nothing is then not certain"),
});
export const Brief = object({
  brief_id: Id,
  edition: z.literal("original"),
  canonical: z.boolean(),
  author: Label.nullable().describe("The name of the AI client"),
  cutoff: Instant,
  published_at: Instant,
  complete: z.boolean().describe("False when a part is a gap"),
  shown_in_part: z.boolean().describe("Something rests only on a record that is no longer available"),
  lead: object({ text: z.string().min(1).max(2000), records: z.array(RecordRef) }).nullable(),
  coverage: Coverage.describe("What Aidar had verified at the cutoff"),
  author_coverage: z.array(SourceRead).max(50),
  sections: z
    .array(
      object({
        code: z.enum(SECTION_CODES),
        parts: z.array(Part).describe("Empty when nothing of the section may be shown to the caller"),
      }),
    )
    .length(SECTION_CODES.length),
  delivery: z
    .array(
      object({
        stage: z.enum([
          "generated",
          "archived_and_read_back",
          "accepted",
          "delivered",
          "device_notification",
          "closing_watch",
        ]),
        at: Instant.nullable().describe("Null: there is no evidence of this stage"),
      }),
    )
    .describe("Each stage has evidence of its own, and none is concluded from another"),
  monitors: z.array(MonitorLine).max(MONITORS_MAX),
});
const day = { date: LocalDate, zone: Zone };
const unpublished = { state: z.enum(["missing", "not_due"]), brief: z.null() };
const neighbours = {
  earlier: LocalDate.nullable().describe("The nearest day before with an edition"),
  later: LocalDate.nullable().describe("The nearest day after with an edition"),
};
export const BriefDay = z.discriminatedUnion("state", [
  object({ ...day, ...neighbours, state: z.literal("published"), brief: Brief }),
  object({ ...day, ...neighbours, ...unpublished }).describe("Nothing is built in its place"),
]);
export const BriefReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  brief_id: Id,
  local_date: LocalDate,
  complete: z.boolean(),
  monitors: MonitorStates.describe("The states that Aidar computed. Every active monitor is in it"),
});

// On Home
const edition = { date: LocalDate, due_at: Instant };
export const HomeBrief = z.discriminatedUnion("state", [
  object({ ...edition, state: z.enum(["not_due", "missing"]) }),
  object({
    ...{ ...edition, state: z.literal("published"), cutoff: Instant, published_at: Instant },
    delivered_at: Instant.nullable(),
    ...{ complete: z.boolean(), shown_in_part: z.boolean(), lead: z.string().min(1).max(2000).nullable() },
    coverage_complete: z.boolean().describe("Whether every source was verified at the cutoff"),
  }),
]);
export const HomeMonitors = object({
  date: LocalDate.describe("The edition that the lines come from"),
  rows: z.array(MonitorLine).max(MONITORS_MAX),
});
export const Watch = object({
  state: z.enum(["not_due", "missing", "open", "closed", "closed_with_gaps"]),
  closed_at: Instant.nullable(),
}).describe("The closing Watch of the brief of today");

// For the author in get_context
export const BriefWork = object({
  local_date: LocalDate,
  due_at: Instant,
  locale: Locale.describe("The language of the person"),
  state: z.enum(["not_due", "open", "published"]),
  cutoff: z.string().min(1).max(500).nullable().describe("Send it back unchanged with publish_brief. Null unless open"),
  monitors: z
    .array(
      object({
        monitor_id: Id,
        name: Label,
        type: MonitorType,
        items: z.array(object({ item: PartKey, name: Label, unit: Label, source_address: SourceAddress })),
      }),
    )
    .max(MONITORS_MAX)
    .describe("The active monitors that are due on this date"),
}).describe("Only for the client that writes the Morning Brief");

// search_records
export const SEARCH_KINDS = ["event", "obligation", "proposal", "claim", "exception"] as const;
export const SearchRecordsInput = object({
  query: Text.optional().describe("Words to look for. Not built yet: CAPABILITY_BLOCKED"),
  filter: z.discriminatedUnion("kind", [
    object({
      kind: z.literal("records"),
      kinds: z.array(z.enum(SEARCH_KINDS)).min(1).max(SEARCH_KINDS.length).optional().describe("All when left out"),
      from: LocalDate.optional().describe(
        "First day on which a record is due, starts or reminds. Left out: also what is overdue or has no day",
      ),
      to: LocalDate.optional(),
      changed_since: Instant.optional(),
    }),
    object({ kind: z.literal("brief"), date: LocalDate }).describe("That Morning Brief as it was published"),
    object({ kind: z.enum(["health", "kept_report", "family"]) }).describe("Not built yet: CAPABILITY_BLOCKED"),
  ]),
  cursor: typedText(2000).optional().describe("next_cursor of the page before, with the same filter"),
});
const FoundRecord = object({
  record: RecordRef.describe("Name it like this in publish_brief"),
  title: Title,
  type: Word,
  service: Service.nullable(),
  state: Word,
  buckets: z.array(z.enum([...BUCKETS, "open_undated"])).describe("The lists of Home that it stands in"),
  due: z.union([LocalDate, Instant]).nullable(),
  ...{ starts_at: Instant.nullable(), ends_at: Instant.nullable(), remind_on: LocalDate.nullable() },
  waiting_on: Label.nullable(),
  said_through: SaidThrough,
  facts: z
    .array(
      object({
        label_key: z.string().regex(/^[a-z_.]{1,100}$/),
        value: Text.nullable().describe("Null: missing"),
        unit: Label.nullable(),
        origin: Word,
      }),
    )
    .describe("The facts that stand now"),
  changed_at: Instant,
  people: z.array(Id).max(2).describe("Whose health it is about. It then belongs in the part of that person"),
  evidence: z.array(Id).max(20).describe("The newest first"),
  sources: z.array(Label).describe("The accounts behind the evidence"),
});
export const SearchResult = z.union([
  object({ kind: z.literal("records"), rows: z.array(FoundRecord).max(PAGE_SIZE) }),
  object({ kind: z.literal("brief"), ...day, state: z.literal("published"), brief: Brief }),
  object({ kind: z.literal("brief"), ...day, ...unpublished }),
]);

export const briefSchemas = { BriefDay, BriefReceipt, Monitor, PublishBriefInput, SearchRecordsInput, SearchResult };
