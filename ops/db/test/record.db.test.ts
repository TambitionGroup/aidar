// W-02: one record with its evidence, the way to its original, and one examination (FX-RENEWAL, FX-EXAM, AT-02).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, reconnect, seedExaminations, seedHome0412 } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("record");
const AT = "2027-04-12T08:36:00-04:00";
const NOT_FOUND = { outcome: "not_found" };
let a: Actor;
let b: Actor;
const id = (name: string) => idOf(a.tenant, name);

type Row = Record<string, unknown>;
type Frame<Data> = {
  outcome?: string;
  coverage: { complete: boolean; gaps: Row[] };
  data: Data;
  next_cursor: string | null;
};
type Detail = Row & {
  facts: {
    label_key: string;
    value: string | null;
    state: string;
    origin: string;
    evidence: string[];
    unit: string | null;
  }[];
  comparison: (Row & { lines: Row[] })[];
  evidence: (Row & { id: string })[];
  history: { row_version: number; change: { key: string } }[];
};
type Exam = Row & { rows: Row[]; report: Row & { revisions: Row[] } };

const event = (record: string, who: Actor = a) =>
  callApi<Frame<Detail>>(db.app, ["user", who.session, "rest:getEvent"], "api.get_event", { id: record }, { now: AT });
const open = (record: string, who: Actor = a) =>
  callApi(
    db.app,
    ["user", who.session, "rest:openOriginal"],
    "api.open_original",
    { id: record },
    { now: AT, mode: "write" },
  );
const exam = (record: string, who: Actor = a, subject = a.self, cursor: string | null = null) =>
  callApi<Frame<Exam>>(
    db.app,
    ["user", who.session, "rest:getExamination"],
    "api.get_examination",
    { subject, id: record, cursor },
    { now: AT },
  );
async function having(change: string, args: unknown[], work: () => Promise<void>, back: string) {
  try {
    await db.admin.query(change, args);
    await work();
  } finally {
    await db.admin.query(back, [args[0]]);
  }
}

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedHome0412(db.admin, places);
  await seedExaminations(db.admin, a, ["EX-A0", "EX-A1", "EX-A2"]);
  await keepSessions(db.admin);
});

describe("the renewal", () => {
  it("compares the prior term with the current quote and names the missing payment evidence", async () => {
    const { data } = await event(id("EVT-RENEWAL-2027"));
    expect(data).toMatchObject({
      ...{ row_version: 5, state: "awaiting_decision", service: "SVC-04", due: "2027-04-12" },
      ...{ next_reminder: "2027-04-12", title: { text: "Home insurance renewal" } },
    });
    expect(data.comparison).toEqual([
      expect.objectContaining({
        currency: "CAD",
        difference: { amount: "80.00", percent: "5.8" },
        payment_evidence: "missing",
      }),
    ]);
    expect(data.comparison[0]?.lines.map((l) => [l.kind, l.amount, l.revision, l.current])).toEqual([
      ["term", "1380.00", 1, true],
      ["quote", "1495.00", 1, false],
      ["quote", "1460.00", 2, true],
    ]);
  });
  it("types each fact, links it to its evidence and shows no more than the end of the policy reference", async () => {
    const { data } = await event(id("EVT-RENEWAL-2027"));
    const fact = (key: string) => data.facts.filter((f) => f.label_key === `fact.${key}`);
    expect(fact("instance_ref")[0]?.value).toBe("•••417");
    expect(fact("term_end")[0]).toMatchObject({ value: "2027-04-12", unit: "date", origin: "original" });
    expect(fact("term_end")[0]?.evidence).toEqual([id("evidence/DOC-NOTICE/1")]);
    expect(fact("quote").map((f) => [f.value, f.state])).toEqual([
      ["1460.00", "current"],
      ["1495.00", "replaced"],
    ]);
    expect(fact("premium_difference")[0]).toMatchObject({ value: "80.00", origin: "computed" });
    expect(fact("premium_difference")[0]?.evidence).toHaveLength(2);
    expect(fact("payment")[0]).toMatchObject({ value: null, state: "missing" });
    expect(JSON.stringify(data)).not.toContain("policy-ending");
  });
  it("lists evidence and history newest first, each evidence with its source", async () => {
    const { data, coverage } = await event(id("EVT-RENEWAL-2027"));
    expect(data.evidence.map((e) => [e.name, e.source_alias, e.revision, e.available])).toEqual([
      ["Home insurance policy 2026.pdf", "OneDrive • Personal", 1, true],
      ["Renewal quote 2027.pdf", "Google Drive • Household", 2, true],
      ["Renewal quote 2027.pdf", "Google Drive • Household", 1, true],
      [null, "Gmail • Personal", null, true],
    ]);
    expect(data.history.map((h) => h.change.key)).toEqual([
      ...["event.awaiting_decision", "event.term_linked", "event.quote_revised", "event.quote_added", "event.created"],
    ]);
    expect(coverage).toEqual({ complete: true, gaps: [] });
  });
  it("opens from the item that belongs to it", async () => {
    expect((await event(id("B"))).data.event_id).toBe(id("EVT-RENEWAL-2027"));
  });
  it("loses the comparison and every trace of a withdrawn document", async () => {
    await having(
      "update source.evidence set availability = 'revoked' where evidence_id = $1",
      [id("evidence/DOC-POLICY-PRIOR/1")],
      async () => {
        const { data } = await event(id("EVT-RENEWAL-2027"));
        expect(data.comparison[0]?.difference).toBeNull();
        expect(data.comparison[0]?.lines.map((l) => l.kind)).toEqual(["quote", "quote"]);
        expect(data.evidence).toHaveLength(3);
        expect(data.history.map((h) => h.change.key)).not.toContain("event.term_linked");
        expect(JSON.stringify(data)).not.toMatch(/1380|80\.00|policy 2026/);
      },
      "update source.evidence set availability = 'available' where evidence_id = $1",
    );
  });
  it("names the gap when one of its own sources is not verified", async () => {
    await having(
      "update source.connection set state = 'expired', state_since = '2027-04-12T11:00Z' where connection_id = $1",
      [id("SRC-A-OD1")],
      async () => {
        const { data, coverage } = await event(id("EVT-RENEWAL-2027"));
        expect(coverage).toEqual({
          complete: false,
          gaps: [expect.objectContaining({ ref: id("SRC-A-OD1"), state: "expired", affects: ["evidence"] })],
        });
        expect(data.evidence[0]?.available).toBe(false);
        // The agenda entry has nothing to do with that source.
        expect((await event(id("EV-3"))).coverage.complete).toBe(true);
      },
      "update source.connection set state = 'active' where connection_id = $1",
    );
  });
});

describe("other records", () => {
  it("shows a waiting item, a proposed change and an agenda entry in the same shape", async () => {
    const waiting = (await event(id("A"))).data;
    expect(waiting).toMatchObject({
      event_id: id("A"),
      state: "waiting",
      comparison: [],
      evidence: [],
      receipt_id: null,
    });
    expect(waiting.facts.map((f) => f.label_key)).toEqual([
      ...["fact.due", "fact.waiting_on", "fact.waiting_since", "fact.next_review"],
    ]);
    const change = (await event(id("E"))).data;
    expect(change.facts.map((f) => [f.label_key, f.origin, f.unit])).toEqual([
      ["fact.before", "original", "instant"],
      ["fact.after", "ai_inference", "instant"],
    ]);
    expect((await event(id("EV-3"))).data).toMatchObject({ kind: "calendar_entry", state: "confirmed", due: null });
  });
  it("says nothing about the content of a health record", async () => {
    for (const record of ["C", "EV-2"]) {
      const { data } = await event(id(record));
      expect(data.title).toEqual({ neutral_key: expect.stringMatching(/^title\.health_/) });
      expect(data.facts.filter((f) => !["fact.starts_at", "fact.ends_at"].includes(f.label_key))).toEqual([]);
    }
  });
});

describe("the original", () => {
  const audited = async () =>
    (
      await db.admin.query(
        "select tenant_id as tenant, object_kind as kind, object_id as id, outcome, reason_code as reason from ops.audit_event where action = 'open_original' order by occurred_at, row_xid",
      )
    ).rows;
  it("writes one audit row with the ID for an opened one and for a refused one, and nothing about where it is", async () => {
    await open(id("evidence/DOC-QUOTE/2"));
    await open(id("evidence/DOC-QUOTE/2"), b);
    await open("not-an-id");
    expect(await audited()).toEqual([
      { tenant: a.tenant, kind: "evidence", id: id("evidence/DOC-QUOTE/2"), outcome: "committed", reason: null },
      { tenant: b.tenant, kind: "evidence", id: null, outcome: "denied", reason: "not_found" },
      { tenant: a.tenant, kind: "evidence", id: null, outcome: "denied", reason: "not_found" },
    ]);
  });
  it("gives the reference at the provider, and also for a place inside the document", async () => {
    expect(await open(id("evidence/DOC-QUOTE/2"))).toEqual({
      ...{ outcome: "open", provider: "google_drive", kind: "drive", ref: "DOC-QUOTE" },
    });
    expect(await open(id("evidence/DOC-NOTICE/1"))).toMatchObject({ outcome: "open", provider: "gmail" });
    expect(await open(id("locator/EX-A1-02/3"))).toMatchObject({ outcome: "open", ref: "R-A1" });
  });
  it.each([
    ["disconnected", "source.connection set state = 'disconnected'", "state = 'active'", "connection_id", "SRC-A-GD1"],
    ["moved", "source.drive_item set removed_at = now()", "removed_at = null", "drive_item_id", "DOC-QUOTE"],
    [
      ...["no_permission", "source.evidence set availability = 'revoked'", "availability = 'available'"],
      ...["evidence_id", "evidence/DOC-QUOTE/2"],
    ],
    ["no_permission", "source.connection set state = 'suspended'", "state = 'active'", "connection_id", "SRC-A-GD1"],
  ] as [string, string, string, string, string][])("says %s", async (outcome, change, back, column, name) => {
    await having(
      `update ${change} where ${column} = $1`,
      [id(name)],
      async () => expect(await open(id("evidence/DOC-QUOTE/2"))).toEqual({ outcome }),
      `update ${change.split(" set ")[0]} set ${back} where ${column} = $1`,
    );
    if (outcome === "disconnected") await reconnect(db.admin, id(name));
    expect((await audited()).at(-1)).toMatchObject({
      ...{ id: id("evidence/DOC-QUOTE/2"), outcome: "denied", reason: outcome },
    });
  });
});

describe("one examination", () => {
  it("has the nine rows of the current revision in four panels, as printed", async () => {
    const { data } = await exam(id("EX-A1"));
    expect(data).toMatchObject({ facility: "Maple Diagnostics (invented)", total_rows: 9, declared_row_count: 9 });
    expect(data.report).toMatchObject({ revision: 3, status: "corrected" });
    expect(data.report.revisions.map((r) => r.status)).toEqual(["corrected", "final", "preliminary"]);
    expect(new Set(data.rows.map((r) => r.panel)).size).toBe(4);
    const row = (test: string) => data.rows.find((r) => r.test === test);
    expect(row("LDL cholesterol")).toMatchObject({
      ...{ value: "3.60", unit: "mmol/L", source_flag: "H", corrected: true },
      previous: { value: "3.90", source_flag: "H" },
    });
    expect(row("Glucose, fasting")).toMatchObject({ value: "5.4", corrected: false, previous: { value: "5.6" } });
    expect(row("hs-CRP")).toMatchObject({ kind: "limit", value: "<0.3", comparator: "<", previous: null });
    expect(row("GGT")).toMatchObject({ kind: "missing", value: null, missing_reason: expect.any(String) });
    expect(data.rows.filter((r) => r.corrected)).toHaveLength(1);
  });
  it("never takes another unit or laboratory test as the previous value", async () => {
    const { data } = await exam(id("EX-A2"));
    expect(data.rows.map((r) => r.previous)).toEqual([null, null, null]);
  });
  it("shows no row of a report that was entered in error", async () => {
    await having(
      "update health.report_revision set status = 'entered_in_error' where report_revision_id = $1",
      [id("report/R-A0/1")],
      async () => {
        expect((await exam(id("EX-A0"))).data).toMatchObject({ total_rows: 0, rows: [] });
        const { data } = await exam(id("EX-A1"));
        expect(data.rows.map((r) => r.previous)).toEqual(Array(9).fill(null));
      },
      "update health.report_revision set status = 'final' where report_revision_id = $1",
    );
  });
  it("refuses a cursor of another revision, and another person's file", async () => {
    const stale = { outcome: "stale_cursor" };
    expect(await exam(id("EX-A1"), a, a.self, `${id("report/R-A1/2")}~5`)).toEqual(stale);
    expect(await exam(id("EX-A1"), a, a.self, "nonsense")).toEqual(stale);
    expect((await exam(id("EX-A1"), a, a.self, `${id("report/R-A1/3")}~5`)).data.rows.map((r) => r.order)).toEqual([
      ...[6, 7, 8, 9],
    ]);
    expect(await exam(id("EX-A1"), a, db.seed.subjects["S-A4"])).toEqual(NOT_FOUND);
  });
});

describe("somebody else", () => {
  it("gets the same answer for every identifier of U-A1 as for one that does not exist", async () => {
    const { rows } = await db.admin.query(
      `select event_id as id from life.event where tenant_id = $1 union select obligation_id from life.obligation where tenant_id = $1
       union select proposal_id from life.proposal where tenant_id = $1 union select evidence_id from source.evidence where tenant_id = $1
       union select locator_id from source.locator where tenant_id = $1 union select examination_id from health.examination where tenant_id = $1
       union select connection_id from source.connection where tenant_id = $1`,
      [a.tenant],
    );
    expect(rows.length).toBeGreaterThan(40);
    for (const record of [...rows.map((r) => r.id as string), randomUUID(), "not-an-id"]) {
      expect(await event(record, b)).toEqual(NOT_FOUND);
      expect(await open(record, b)).toEqual(NOT_FOUND);
      expect(await exam(record, b, a.self)).toEqual(NOT_FOUND);
      expect(await exam(record, b, b.self)).toEqual(NOT_FOUND);
    }
  });
  it("does not see health records without the right to them", async () => {
    const other = db.seed.actors["U-A2"] as Actor;
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
    const session = Buffer.from(randomUUID().replaceAll("-", "").repeat(2), "hex");
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, '2030-01-01Z', '2030-01-01Z')`,
      [a.tenant, other.account, session],
    );
    const member = { ...other, tenant: a.tenant, session };
    expect((await event(id("A"), member)).data.event_id).toBe(id("A"));
    for (const record of ["C", "EV-2"]) expect(await event(id(record), member)).toEqual(NOT_FOUND);
    expect(await exam(id("EX-A1"), member)).toEqual(NOT_FOUND);
    expect(await open(id("evidence/R-A1/3"), member)).toEqual(NOT_FOUND);
    // An AI client of U-A1 without a health scope is in the same position.
    const client = await connectClient(db.admin, a, ["aidar.context", "aidar.search"]);
    const read = (record: string) =>
      callApi(db.app, ["client", client, "mcp:get_event"], "api.get_event", { id: id(record) }, { now: AT });
    expect(await read("C")).toEqual(NOT_FOUND);
    expect(await read("A")).toHaveProperty("data.event_id", id("A"));
  });
});
