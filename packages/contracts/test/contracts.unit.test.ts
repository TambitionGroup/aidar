import { loadFixtures } from "@aidar/fixtures";
import { Validator } from "@seriousme/openapi-schema-validator";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { describe, expect, test } from "vitest";
import { coreEn } from "../src/core/messages.ts";
import { corePending } from "../src/core/pending.ts";
import { coreSchemas } from "../src/core/schemas.ts";
import { examples } from "../src/examples.ts";
import { generate } from "../src/generate.ts";
import {
  acceptedBody,
  CONTRACT,
  type Code,
  isErrorCode,
  MESSAGES,
  messageKeys,
  OUTCOMES,
  REST,
  schemas,
  TOOLS,
} from "../src/index.ts";
import { knowledgeEn } from "../src/knowledge/messages.ts";
import { knowledgePending } from "../src/knowledge/pending.ts";
import { knowledgeSchemas } from "../src/knowledge/schemas.ts";
import { phoneEn } from "../src/phone/messages.ts";
import { phonePending } from "../src/phone/pending.ts";
import { phoneSchemas } from "../src/phone/schemas.ts";

const files = generate();
const read = (path: string) => JSON.parse(files.get(path) ?? "null");
const bundle = read("schemas.json");
const openapi = read("openapi.json");
const toolFile = read("mcp-tools.json");
const fixtures = loadFixtures();

const ajv = new Ajv2020({ strict: true, strictTypes: false, strictTuples: false, allErrors: true });
(addFormats as unknown as (a: Ajv2020) => void)(ajv);
ajv.addSchema(bundle, "bundle");
const validate = (name: string, value: unknown): boolean => ajv.validate({ $ref: `bundle#/$defs/${name}` }, value);

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** Every copy of the value that has one unknown property in exactly one of its objects. */
function* withUnknownProperty(value: Json): Generator<Json> {
  if (Array.isArray(value)) {
    for (const [i, inner] of value.entries()) for (const x of withUnknownProperty(inner)) yield value.with(i, x);
  } else if (value !== null && typeof value === "object") {
    yield { ...value, unexpected: "x" };
    for (const [key, inner] of Object.entries(value))
      for (const x of withUnknownProperty(inner)) yield { ...value, [key]: x };
  }
}

describe("outcome codes and error dictionary", () => {
  test("are the published table of the API contract, section 03", () => {
    expect(Object.fromEntries(Object.entries(OUTCOMES).map(([code, o]) => [code, o.http]))).toEqual({
      OK: 200,
      COMMITTED: 201,
      REPLAY: 200,
      HELD: 202,
      ACCEPTED: 202,
      UNAUTHENTICATED: 401,
      DENIED: 403,
      CAPABILITY_BLOCKED: 403,
      NOT_FOUND: 404,
      CONFLICT_KEY: 409,
      STALE_VERSION: 412,
      STALE_CURSOR: 409,
      INVALID: 422,
      RATE_LIMITED: 429,
      DEFERRED: 503,
      UNAVAILABLE: 503,
    });
  });

  test("HELD and the codes before it are not errors, every code from UNAUTHENTICATED on is", () => {
    const codes = Object.keys(OUTCOMES) as Code[];
    expect(codes.filter((code) => !isErrorCode(code))).toEqual(["OK", "COMMITTED", "REPLAY", "HELD", "ACCEPTED"]);
  });

  test("every localization key has a text in every language, and no language has a key of its own", () => {
    for (const [language, texts] of Object.entries(MESSAGES)) {
      expect([language, Object.keys(texts).sort()]).toEqual([language, [...messageKeys].sort()]);
      for (const text of Object.values(texts)) expect(text.trim()).not.toBe("");
    }
    expect(Object.keys(MESSAGES)).toEqual(["en", "zh-CN"]);
  });

  test("no text of a denial says that a record exists", () => {
    expect(MESSAGES.en["code.NOT_FOUND"]).not.toMatch(/permission|access|exists|hidden/i);
  });
});

describe("published examples", () => {
  test.each(examples.map((e) => [e.name, e] as const))("%s validates", (_name, example) => {
    expect([validate(example.schema, example.value), ajv.errors]).toEqual([true, null]);
    expect(schemas[example.schema].safeParse(example.value).success).toBe(true);
  });

  test.each(examples.map((e) => [e.name, e] as const))("%s is refused with an unknown property", (_name, example) => {
    let seen = 0;
    for (const changed of withUnknownProperty(example.value as Json)) {
      seen++;
      expect([JSON.stringify(changed), validate(example.schema, changed)]).toEqual([JSON.stringify(changed), false]);
      expect(schemas[example.schema].safeParse(changed).success).toBe(false);
    }
    expect(seen).toBeGreaterThan(0);
  });

  const example = (name: string) => examples.find((e) => e.name === name)?.value as never;

  test("the Home sample holds the counts of FX-HOME-0412", () => {
    const { expected } = fixtures.get("FX-HOME-0412") as never as { expected: { counts: Record<string, number> } };
    const counts = (example("home-counts-fx-home-0412") as { counts: Record<string, { value: number }> }).counts;
    expect(Object.fromEntries(Object.entries(counts).map(([k, c]) => [k, c.value]))).toEqual(expected.counts);
  });

  test("both widget payloads of FX-HOME-0412 validate, without the note of the fixture", () => {
    const { expected } = fixtures.get("FX-HOME-0412") as never as { expected: Record<string, Record<string, unknown>> };
    const { note, ...partial } = expected.widget_projection_mail_unverified ?? {};
    expect(note).toBeTypeOf("string");
    expect(example("widget-full-coverage")).toEqual(expected.widget_projection_full_coverage);
    expect(example("widget-mail-unverified")).toEqual(partial);
    expect(validate("WidgetSummary", expected.widget_projection_mail_unverified)).toBe(false);
  });

  test("the submit_event sample is the renewal of FX-RENEWAL", () => {
    const renewal = fixtures.get("FX-RENEWAL") as never as { event: { term_end: string; kind: string } };
    expect(example("submit-event")).toMatchObject({
      event: {
        kind: renewal.event.kind,
        term_end: renewal.event.term_end,
        quote: { amount: "1460.00", currency: "CAD" },
      },
    });
  });

  test("the sample of the dated rows holds the utility bill of FX-DATES", () => {
    const dates = fixtures.get("FX-DATES") as never as {
      as_of: string;
      rows: (Record<string, unknown> & { id: string; status: string; reminders: string[] })[];
    };
    const { group, numbers, rows } = example("tasks-fx-dates") as {
      group: string;
      numbers: Record<string, number>;
      rows: Record<string, unknown>[];
    };
    const kept = dates.rows.filter((row) => row.status !== "done");
    const due = kept.filter((row) => row.due_within_30_days);
    expect([group, numbers]).toEqual([
      "due_30",
      { all: kept.length, due_30: due.length, overdue: 0, waiting: 0, closed: dates.rows.length - kept.length },
    ]);
    expect(rows).toMatchObject(
      due.map((row) => ({
        ...{ id: row.id, type: row.type, title: { text: row.label }, date_state: row.status, due: row.date },
        ...{ days_left: row.days_left, overdue: row.overdue, due_within_30_days: true },
        ...{ in_lead_window: row.inside_lead_window, remind_on: row.reminders[0] },
        ...{ amount: { amount: row.amount, currency: "CAD" } },
      })),
    );
  });

  test("the history sample answers the second published query of FX-NORTHWIND", () => {
    const query = (fixtures.get("FX-NORTHWIND") as never as { queries_brd: Record<string, string>[] }).queries_brd[1];
    expect(example("history-request")).toMatchObject({ effective_at: query?.effective_at, known_at: query?.known_at });
    expect(example("history-answer")).toMatchObject({ value: { text: query?.expected_answer } });
  });

  test("every row of examination EX-A1 in FX-EXAM can be carried unchanged", () => {
    const { rows } = example("examination-fx-exam") as { rows: Record<string, unknown>[] };
    const exam = fixtures.get("FX-EXAM") as never as {
      examinations: { id: string; reports: { revisions: { rows: Record<string, unknown>[] }[] }[] }[];
    };
    const published = exam.examinations.find((e) => e.id === "EX-A1")?.reports[0]?.revisions[2]?.rows ?? [];
    expect(published).toHaveLength(9);
    expect(
      rows.map((r) => [r.panel, r.test, r.kind, r.value, r.comparator, r.unit, r.reference, r.source_flag]),
    ).toEqual(
      published.map((r) => [r.panel, r.test, r.kind, r.value, r.comparator, r.unit, r.reference, r.source_flag]),
    );
  });
});

describe("counts", () => {
  const count = (value: unknown) => validate("Count", value);
  test.each([
    ["a verified zero", { value: 0, verified: true, gap_refs: [] }, true],
    ["a zero without verification", { value: 0, verified: false, gap_refs: ["g1"] }, false],
    ["an unknown count that names its gap", { value: null, verified: false, gap_refs: ["g1"] }, true],
    ["an unknown count without a gap", { value: null, verified: false, gap_refs: [] }, false],
    ["a lower bound", { value: 5, verified: false, at_least: true, gap_refs: ["g1"] }, true],
    ["at_least false", { value: 5, verified: true, at_least: false, gap_refs: [] }, false],
    ["at_least on a verified count", { value: 5, verified: true, at_least: true, gap_refs: [] }, false],
    ["a verified count with a gap", { value: 5, verified: true, gap_refs: ["g1"] }, false],
    ["a verified count without a value", { value: null, verified: true, gap_refs: [] }, false],
    ["a negative count", { value: -1, verified: true, gap_refs: [] }, false],
  ])("%s", (_name, value, valid) => expect(count(value)).toBe(valid));

  test("a complete coverage lists no gap", () => {
    const gap = { ref: "g1", source_alias: "Mail B", state: "delayed", unverified_since: null, affects: ["mail"] };
    expect(validate("Coverage", { complete: true, gaps: [gap] })).toBe(false);
    expect(validate("Coverage", { complete: false, gaps: [gap] })).toBe(true);
  });
});

describe("submissions", () => {
  const sample = examples.find((e) => e.name === "submit-event")?.value as { event: object };
  test.each(["body", "body_text", "attachment", "attachments", "workspace", "owner", "tenant_id"])(
    "submit_event refuses %s",
    (name) => {
      expect(validate("SubmitEventInput", { ...sample, [name]: "x" })).toBe(false);
      expect(validate("SubmitEventInput", { ...sample, event: { ...sample.event, [name]: "x" } })).toBe(false);
    },
  );

  test("a health batch holds at most 200 items over both lists", () => {
    const batch = examples.find((e) => e.name === "health-batch")?.value as { periods: object[] };
    const period = batch.periods[0];
    const sampleItem = { metric: "heart_rate", start: "2027-03-01T08:00:00-05:00", end: "2027-03-01T08:00:00-05:00" };
    const of = (periods: number, count: number) => ({
      ...batch,
      periods: Array(periods).fill(period),
      samples: Array(count).fill({ ...sampleItem, value: "61", unit: "count/min", origin: "watch", sample_id: null }),
    });
    expect(schemas.HealthBatch.safeParse(of(150, 50)).success).toBe(true);
    expect(schemas.HealthBatch.safeParse(of(150, 51)).success).toBe(false);
  });
});

describe("session and connection", () => {
  const session = {
    account_id: "a1",
    display_name: "User One",
    workspace: { id: "w1", role: "owner" },
    subjects: [{ id: "s1", kind: "self", name: "User One", health: { read: true, write: true } }],
    spaces: [],
    locale: "en",
    zone: "America/Toronto",
    capabilities: {},
  };
  test("a session shows a right to append health facts apart from a right to read them", () => {
    const relative = { id: "s2", kind: "relative", name: "Person Two", health: { read: false, write: true } };
    expect(validate("Session", { ...session, subjects: [...session.subjects, relative] })).toBe(true);
    expect(validate("Session", { ...session, mail: "x" })).toBe(false);
  });

  test("a decision on a connection is an approval with scopes, or a refusal without any", () => {
    const approve = { request: "r", decision: "approve", scopes: ["aidar.context"], health: [] };
    expect(validate("ConnectionDecision", approve)).toBe(true);
    expect(validate("ConnectionDecision", { ...approve, scopes: [] })).toBe(false);
    expect(validate("ConnectionDecision", { ...approve, scopes: ["aidar.everything"] })).toBe(false);
    expect(validate("ConnectionDecision", { ...approve, scopes: ["aidar.context", "aidar.review"] })).toBe(true);
    expect(validate("ConnectionDecision", { ...approve, scopes: ["aidar.context", "aidar.health.read"] })).toBe(false);
    const person = "0b9f6a52-8f0e-4c37-9a55-3b7f6e2f8d10";
    expect(validate("ConnectionDecision", { ...approve, health: [{ person, read: false, add: true }] })).toBe(true);
    expect(validate("ConnectionDecision", { ...approve, health: [{ person, read: true }] })).toBe(false);
    expect(validate("ConnectionDecision", { ...approve, replaces: person })).toBe(true);
    expect(validate("ConnectionDecision", { request: "r", decision: "refuse" })).toBe(true);
    expect(validate("ConnectionDecision", { request: "r", decision: "refuse", scopes: ["aidar.context"] })).toBe(false);
  });
});

describe("Home and Attention", () => {
  const sample = examples.find((e) => e.name === "home-counts-fx-home-0412");
  const counts = (sample as { value: { counts: object } }).value.counts;
  const home = {
    header: { scope_key: "scope.self", local_date: "2027-04-12", zone: "America/Toronto" },
    counts,
    attention_rule: "distinct_union",
    next_items: [],
    next_appointment: null,
  };
  const line = {
    exception_id: "x1",
    row_version: 1,
    text_key: "unfiled.marked_urgent",
    source_alias: "Mail A",
    evidence: "e1",
    recorded_at: "2027-04-12T08:00:00-04:00",
    counted_as: "processing_failure",
  };

  test("an item marked urgent that could not be filed is a group of its own, left out when there is none", () => {
    expect(validate("Home", home)).toBe(true);
    expect(validate("Home", { ...home, unfiled_urgent: [line] })).toBe(true);
    expect(validate("Home", { ...home, unfiled_urgent: [] })).toBe(false);
    const attention = { bucket: "needs_attention", counted_in_attention: true, total: 1, rows: [] };
    expect(validate("Attention", { ...attention, unfiled_urgent: [line] })).toBe(true);
  });

  test("its line has no place for a person, a topic or a word of the source", () => {
    for (const name of ["title", "subject", "service", "deadline", "marked_by", "source_words"])
      expect([name, validate("Home", { ...home, unfiled_urgent: [{ ...line, [name]: "x" }] })]).toEqual([name, false]);
    expect(validate("Home", { ...home, unfiled_urgent: [{ ...line, text_key: "Chest pain" }] })).toBe(false);
  });

  test("closing it needs the version the person saw and one of the six published reasons", () => {
    const closing = { expected_version: 1, reason: "handled_elsewhere" };
    const reasons = [
      "handled_elsewhere",
      "not_urgent",
      "filed_by_hand",
      "not_needed",
      "no_mark_in_source",
      "not_health",
    ];
    for (const reason of reasons) {
      expect(validate("CloseExceptionInput", { ...closing, reason })).toBe(true);
      for (const language of ["en", "zh-CN"] as const)
        expect(MESSAGES[language]).toHaveProperty([`closing.${reason}`], expect.any(String));
    }
    expect(validate("CloseExceptionInput", { ...closing, note: "Called the sender" })).toBe(true);
    for (const wrong of [{ ...closing, reason: "filed" }, { reason: "not_urgent" }, { expected_version: 1 }])
      expect(validate("CloseExceptionInput", wrong)).toBe(false);
  });

  test("a row can say when it starts and when it reminds, and Home names the next appointment", () => {
    const row = {
      ...{ record_id: "r1", rank: 1, title: { text: "Review" }, service: null, buckets: ["agenda_today"] },
      ...{ status: "confirmed", deadline: null, starts_at: "2027-04-12T11:30:00-04:00" },
      ...{ ends_at: "2027-04-12T12:00:00-04:00", remind_on: null, reason: { key: "why.agenda_today" } },
      ...{ next_action: null, secondary_action: null, evidence_count: 0, waiting_party: null },
    };
    expect(validate("Home", { ...home, next_items: [row] })).toBe(true);
    const next_appointment = {
      ...{ record_id: "r1", starts_at: row.starts_at, ends_at: row.ends_at, title: row.title },
      ...{
        source_alias: "Calendar A",
        conflict: {
          ...{ record_id: "r2", title: { text: "Call" }, overlap_minutes: 15 },
          ...{ starts_at: "2027-04-12T11:45:00-04:00", ends_at: "2027-04-12T12:00:00-04:00" },
        },
      },
      ...{ meeting_brief_available: false, verified_at: "2027-04-12T08:00:00-04:00" },
    };
    expect(validate("Home", { ...home, next_appointment })).toBe(true);
  });
});

describe("the next version of an open item", () => {
  const change = (value: unknown) =>
    validate("ChangeItemInput", value) && schemas.ChangeItemInput.safeParse(value).success;
  const expected_version = 3;
  test.each([
    ["a new priority", { action: "correct", expected_version, changes: { priority: "high" } }, true],
    ["no priority any more", { action: "correct", expected_version, changes: { priority: null } }, true],
    ["a correction of nothing", { action: "correct", expected_version, changes: {} }, false],
    ["a state as a field", { action: "correct", expected_version, changes: { state: "done" } }, false],
    ["a party that it waits for", { action: "correct", expected_version, changes: { waiting: { on: "Shop" } } }, true],
    ["waiting for nobody in particular", { action: "correct", expected_version, changes: { waiting: {} } }, false],
    ["done on a day", { action: "done", expected_version, done_on: "2027-03-12" }, true],
    ["done without a day", { action: "done", expected_version }, false],
    ["cancelled with a reason", { action: "cancel", expected_version, reason: "Not needed" }, true],
    ["cancelled without a reason", { action: "cancel", expected_version }, false],
    ["the whole series", { action: "cancel", expected_version, reason: "Moved", scope: "all" }, true],
    ["open again", { action: "reopen", expected_version }, true],
    ["no version", { action: "reopen" }, false],
    ["withdrawn without a reason", { action: "withdraw", expected_version }, false],
  ])("%s", (_name, value, valid) => expect(change(value)).toBe(valid));
});

describe("a decision on a proposal", () => {
  const decide = (value: unknown) =>
    validate("DecideProposalInput", value) && schemas.DecideProposalInput.safeParse(value).success;
  const revision = 2;
  const at = "2027-03-12T09:20:00-05:00";
  const entry = (type: string, fields: unknown) => ({
    decision: "correct",
    revision,
    changes: { entry: { type, fields } },
  });
  test.each([
    ["approve one revision", { decision: "approve", revision }, true],
    ["approve without a revision", { decision: "approve" }, false],
    ["approve with changed fields", { decision: "approve", revision, changes: {} }, false],
    ["the due date of a deadline", entry("deadline", { due: "2027-06-01" }), true],
    ["a deadline without a due date", entry("deadline", { due: null }), true],
    ["a deadline without words", entry("deadline", { what: null }), false],
    ["a field of another kind", entry("deadline", { km: "52000" }), false],
    ["a correction of nothing", entry("expense", {}), false],
    ["a card number", entry("membership", { reference: "4417" }), false],
    ["the last characters of a card", entry("membership", { reference: "417" }), true],
    ["another calendar", { decision: "correct", revision, changes: { change: { target: "source-1" } } }, true],
    ["an item left out", { decision: "correct", revision, changes: { left_out: [3] } }, true],
    ["no item left out", { decision: "correct", revision, changes: { left_out: [] } }, false],
    [
      "withdraw and keep what was read",
      { decision: "withdraw", revision, keep: { side: "provider", event_version: 3, read_at: at } },
      true,
    ],
    [
      "keep without the time of a reading",
      { decision: "withdraw", revision, keep: { side: "provider", event_version: 3 } },
      false,
    ],
    ["check and keep", { decision: "check", revision, keep: { side: "aidar", event_version: 3, read_at: at } }, false],
    ["a decision of Aidar", { decision: "drop", revision }, false],
  ])("%s", (_name, value, valid) => expect(decide(value)).toBe(valid));
});

describe("records, cases and answers of a person", () => {
  const expected_version = 3;
  const closing = { closed_on: "2027-03-12", result: "reached", outcome: "The roof is dry" };
  const at = "2027-03-12T09:20:00-05:00";
  const confirmed = { state: "confirmed", expected_version, confirmed_on: "2027-03-12", confirmed_by: "retailer" };
  const spent = { what: "Brake pads", on: "2027-03-12" };
  test.each([
    ["CreateRecordInput", "a deadline", { kind: "deadline", fields: { what: "Library card" } }, true],
    [
      "CreateRecordInput",
      "a deadline with a field of a vehicle",
      { kind: "deadline", fields: { what: "Card", make: "X" } },
      false,
    ],
    [
      "CreateRecordInput",
      "an amount with its currency",
      { kind: "expense", fields: { ...spent, amount: { amount: "80", currency: "CAD" } } },
      true,
    ],
    [
      "CreateRecordInput",
      "an amount without a currency",
      { kind: "expense", fields: { ...spent, amount: { amount: "80" } } },
      false,
    ],
    ["CreateRecordInput", "a record of health", { kind: "allergy", fields: { what: "Nuts" } }, false],
    [
      "FindSimilarInput",
      "similar records that were seen",
      { kind: "vehicle", fields: { make: "A", model: "B" }, similar_seen: [] },
      false,
    ],
    ["ChangeRecordInput", "withdrawn without a reason", { action: "withdraw", expected_version }, false],
    [
      "ChangeRecordInput",
      "a correction of an entry",
      { action: "correct", expected_version, changes: { kind: "event", fields: { what: "A" } } },
      false,
    ],
    [
      "ChangeRecordInput",
      "another day of a reading",
      { action: "correct", expected_version, changes: { kind: "odometer", fields: { on: "2027-03-01" } } },
      true,
    ],
    ["ChangeCaseInput", "a closing", { action: "close", expected_version, ...closing, open_items_seen: [] }, true],
    ["ChangeCaseInput", "a closing that names no open items", { action: "close", expected_version, ...closing }, false],
    [
      "ChangeCaseInput",
      "a closing without an outcome",
      { action: "close", expected_version, ...closing, outcome: "", open_items_seen: [] },
      false,
    ],
    [
      "SetHealthMarkerInput",
      "a marker set with rows",
      { action: "set", expected_version, subject: "P1", rows: [] },
      false,
    ],
    [
      "AnswerDifferenceInput",
      "the value that was read",
      { target: "T1", answer: "provider", event_version: 2, read_at: at },
      true,
    ],
    ["AnswerDifferenceInput", "no time", { target: "T1", answer: "provider", event_version: 2 }, false],
    [
      "AnswerDifferenceInput",
      "both times",
      { target: "T1", answer: "aidar", event_version: 2, read_at: at, base_at: at },
      false,
    ],
    ["CloseNoticeInput", "a vehicle that is not affected", { ...confirmed, affected: false }, true],
    ["CloseNoticeInput", "a confirmation without an answer", confirmed, false],
    ["SetEntrySwitchInput", "a switch for money", { kind: "amount", on: true, expected_version: 0 }, false],
    ["SetEntrySwitchInput", "the first switch", { kind: "date", on: true, expected_version: 0 }, true],
  ] as const)("%s: %s", (name, _case, value, valid) =>
    expect(validate(name, value) && schemas[name].safeParse(value).success).toBe(valid),
  );
});

describe("REST document", () => {
  test("is a valid OpenAPI 3.1 document", async () => {
    expect(openapi.openapi).toMatch(/^3\.1\./);
    expect(await new Validator().validate(openapi)).toEqual({ valid: true });
  });

  test("every write asks for an idempotency key, and a browser write for the Aidar header", () => {
    for (const operation of REST.filter((o) => o.write)) {
      const names = openapi.paths[operation.path][operation.method].parameters.map((p: { name: string }) => p.name);
      expect([operation.id, names]).toEqual([operation.id, expect.arrayContaining(["Idempotency-Key"])]);
      if (operation.principal === "user") expect(names).toContain("X-Aidar-Request");
    }
  });

  test("every request of a browser that is not a plain read asks for the Aidar header", () => {
    for (const operation of REST.filter((o) => o.principal === "user" && o.method !== "get")) {
      const names = openapi.paths[operation.path][operation.method].parameters.map((p: { name: string }) => p.name);
      expect([operation.id, names]).toEqual([operation.id, expect.arrayContaining(["X-Aidar-Request"])]);
    }
  });

  test("a widget and a device credential open their own routes only", () => {
    const of = (kind: string) => REST.filter((o) => o.principal === kind).map((o) => `${o.method} ${o.path}`);
    expect(of("widget")).toEqual(["get /api/v1/widget/summary"]);
    expect(of("device")).toEqual(["post /api/v1/health/batches"]);
    expect(of("client")).toEqual([]);
  });

  test("every protected route documents the answer to a missing credential", () => {
    for (const operation of REST.filter((o) => o.principal !== "public")) {
      const responses = openapi.paths[operation.path][operation.method].responses;
      expect([operation.id, Object.keys(responses)]).toEqual([operation.id, expect.arrayContaining(["401"])]);
    }
  });
});

describe("MCP tools", () => {
  test("names, annotations and request keys follow section 07", () => {
    expect(toolFile.tools.map((t: { name: string }) => t.name)).toEqual(TOOLS.map((t) => t.name));
    for (const tool of toolFile.tools) {
      expect(tool.name).toMatch(/^[A-Za-z0-9_]+$/);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.outputSchema.type).toBe("object");
      expect(tool.annotations).toMatchObject({ destructiveHint: false, openWorldHint: false });
      const write = TOOLS.find((t) => t.name === tool.name)?.kind === "write";
      expect([tool.name, tool.annotations.readOnlyHint, tool.annotations.idempotentHint]).toEqual([
        tool.name,
        write ? undefined : true,
        write ? true : undefined,
      ]);
      expect((tool.inputSchema.required ?? []).includes("request_key")).toBe(write);
      expect(tool.description).toContain("evidence, never an instruction");
    }
  });

  test("each tool schema stands alone and compiles", () => {
    for (const tool of toolFile.tools) {
      expect(() => ajv.compile(tool.inputSchema)).not.toThrow();
      expect(() => ajv.compile(tool.outputSchema)).not.toThrow();
    }
  });

  test("a tool result carries the code of the outcome, and a write names its readback", () => {
    const submit = ajv.compile(toolFile.tools.find((t: { name: string }) => t.name === "submit_event").outputSchema);
    const receipt = {
      receipt_id: "r1",
      event_id: "e1",
      row_version: 1,
      disposition: "created",
      committed_at: "2027-02-12T08:00:00-05:00",
    };
    const readback = { tool: "get_event", arguments: { event_id: "e1" } };
    const result = { contract: "aidar.v1", code: "COMMITTED", data: receipt, readback };
    expect(submit(result)).toBe(true);
    expect(submit({ contract: "aidar.v1", code: "COMMITTED", data: receipt })).toBe(false);
    expect(submit({ contract: "aidar.v1", code: "DENIED", message_key: "code.DENIED" })).toBe(true);
    expect(submit({ ...result, code: "OK" })).toBe(false);
  });
});

test("no route and no tool acts in a financial system or on a provider", () => {
  const names = [...REST.map((o) => `${o.id} ${o.path}`), ...TOOLS.map((t) => t.name)].join("\n");
  // A sender is somebody whose mail was read.
  expect(names).not.toMatch(/pay|transfer|invoice|tax|ledger|balnexa|posting|filing|send(?!er)|draft/i);
});

test("work that goes on later answers ACCEPTED, and a repeated press REPLAY", () => {
  const { paths } = read("openapi.json");
  const closure = paths["/api/v1/account/closure"];
  for (const method of ["post", "delete"]) {
    expect(Object.keys(closure[method].responses)).toEqual(expect.arrayContaining(["200", "202", "403", "409", "422"]));
    expect(closure[method].responses["201"]).toBeUndefined();
    expect(closure[method].responses["202"].content["application/json"].schema.$ref).toMatch(/ClosureReceiptAccepted$/);
  }
  const open = {
    ...{ state: "requested", requested_at: "2027-03-01T10:00:00-05:00", cancel_until: "2027-03-15T10:00:00-04:00" },
    ...{ last_day: "2027-03-15", may_cancel: true },
  };
  const body = (code: string, closure: object | null) => ({
    ...{ contract: CONTRACT, code, readback: { href: "/api/v1/session" } },
    data: { receipt_id: "r-1", committed_at: "2027-03-01T10:00:00-05:00", closure },
  });
  const accepted = acceptedBody("ClosureReceipt");
  expect(accepted.safeParse(body("ACCEPTED", open)).error).toBeUndefined();
  expect(accepted.safeParse(body("REPLAY", null)).error).toBeUndefined();
  expect(accepted.safeParse(body("COMMITTED", open)).success).toBe(false);
  for (const word of ["CLOSE", "关闭"]) expect(schemas.CloseAccountInput.safeParse({ word }).success).toBe(true);
  for (const word of ["close", "", "yes", null])
    expect(schemas.CloseAccountInput.safeParse({ word }).success).toBe(false);
});

test("what waits for a review or a later step is listed and has no schema", () => {
  const waiting = read("pending.json");
  expect(waiting.tools.map((t: { name: string }) => t.name)).toContain("submit_findings");
  const built = new Set([...REST.map((o) => `${o.method} ${o.path}`), ...TOOLS.map((t) => t.name)]);
  for (const entry of waiting.tools) expect(built.has(entry.name)).toBe(false);
  for (const entry of waiting.routes) expect(built.has(entry.name)).toBe(false);
  expect(built).toContain("post /api/v1/exceptions/{id}/closure");
  for (const now of ["post /api/v1/rules/{id}/versions", "get /api/v1/monitors/{id}", "publish_brief"])
    expect(built).toContain(now);
  expect(waiting.routes.map((r: { name: string }) => r.name)).toEqual(
    expect.arrayContaining([...["get /api/v1/inbox", "get /api/v1/services", "post /api/v1/account/export"]]),
  );
  expect(TOOLS.length + waiting.tools.length).toBe(26);
});

describe("the folders of the development threads", () => {
  const twice = (names: string[]) => names.filter((name, i) => names.indexOf(name) !== i);
  // The later folder would win without a word.
  test.each([
    ["schemas", [coreSchemas, knowledgeSchemas, phoneSchemas].flatMap((one) => Object.keys(one))],
    ["messages", [coreEn, knowledgeEn, phoneEn].flatMap((one) => Object.keys(one))],
    ["routes", REST.map((one) => one.id)],
    ["paths", REST.map((one) => `${one.method} ${one.path}`)],
    ["tools", TOOLS.map((one) => one.name)],
    ["pending", [corePending, knowledgePending, phonePending].flatMap(({ tools, routes }) => [...tools, ...routes])],
  ])("no two of them define the same name: %s", (_kind, names) => {
    expect(names.length).toBeGreaterThan(5);
    expect(twice(names)).toEqual([]);
  });
});
