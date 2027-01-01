// XO-04: the reading of records for the author of the brief (API 07, search_records without words): what is open, what falls
// into a window, and what changed since a moment. Whatever it gives can be named in publish_brief.
import { beforeAll, describe, expect, it } from "vitest";
import { editionOf, framed, item, type Ref, written } from "./brief-input.ts";
import { seedMorning } from "./day-seed.ts";
import { type Actor, idOf, put } from "./seed.ts";
import { callApi, connectClient, grantClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("search_records");
const DAY = "2027-02-12";
const NOW = `${DAY}T07:05:00-05:00`;
const SCOPES = ["aidar.context", "aidar.search", "aidar.brief.write"];
let a: Actor;
let author: Buffer;
let plain: Buffer;
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
type Row = { record: Ref; [field: string]: Any };
const ask = (args: object, verifier = author, now = NOW) =>
  callApi<Any>(db.app, ["client", verifier, "mcp:search_records"], "api.search_records", args, { now });
const find = async (filter: object = {}, verifier = author): Promise<Row[]> =>
  (await ask({ filter: { kind: "records", ...filter } }, verifier)).data.rows;
const ids = (rows: Row[]) => rows.map((r) => r.record.id);
const utc = (at: string | null) => at && new Date(at).toISOString();

async function openItem(name: string, more: object = {}): Promise<string> {
  await put(db.admin, "life.obligation", {
    ...{ tenant_id: a.tenant, obligation_id: id(name), domain: "personal", kind: "follow_up", state: "open" },
    ...{ title: `Sample item ${name}`, created_at: "2027-01-10T09:00:00-05:00", ...more },
  });
  return id(name);
}
async function appointment(name: string, starts_at: string, state = "confirmed", more: object = {}): Promise<string> {
  const key = { tenant_id: a.tenant, event_id: id(name) };
  await put(db.admin, "life.event", { ...key, domain: "personal", kind: "calendar_entry", state, ...more });
  await put(db.admin, "life.event_version", {
    ...{ ...key, version_no: 1, title: `Sample ${name}`, state, starts_at, change_key: "event.created" },
    ...{ actor: a.account, actor_kind: "client", recorded_at: "2027-01-10T09:00:00-05:00" },
  });
  return id(name);
}

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedMorning(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, 2);
  await keepSessions(db.admin);
  author = await connectClient(db.admin, a, [...SCOPES, "aidar.health.read", "aidar.health.write"], {
    ...{ read: [a.self], add: [a.self] },
  });
  plain = (await grantClient(db.admin, a, SCOPES)).verifier;
});

describe("search_records without a window", () => {
  it("gives every open record with what a text needs, and nothing that is over", async () => {
    const old = await appointment("EV-OLD", "2027-02-10T09:00:00-05:00");
    const off = await appointment("EV-OFF", "2027-02-14T09:00:00-05:00", "cancelled");
    const done = await openItem("DONE", { state: "done" });
    const rows = await find();
    for (const name of ["M1", "M2", "M3", "M4", "EV-CLIENT", "EVT-RENEWAL-2027", "EV-NW-0212"])
      expect([name, ids(rows).includes(id(name))]).toEqual([name, true]);
    for (const gone of [old, off, done]) expect(ids(rows)).not.toContain(gone);
    const client = rows.find((r) => r.record.id === id("EV-CLIENT")) as Row;
    expect(client).toMatchObject({
      ...{ record: { kind: "event", version: 1 }, type: "calendar_entry", state: "confirmed", due: null },
      ...{ buckets: ["agenda_today"], people: [], remind_on: null, waiting_on: null },
    });
    expect(utc(client.starts_at)).toBe("2027-02-12T15:30:00.000Z");
    const waits = rows.find((r) => r.record.id === id("M4")) as Row;
    expect(waits).toMatchObject({
      state: "waiting",
      waiting_on: expect.any(String),
      title: { text: expect.any(String) },
    });
    expect(waits.buckets).toContain("waiting_on_others");
    const renewal = rows.find((r) => r.record.id === id("EVT-RENEWAL-2027")) as Row;
    expect(renewal.facts).toContainEqual({
      ...{ label_key: "fact.term_end", value: expect.any(String), unit: "date", origin: "original" },
    });
    expect(renewal.evidence.length).toBeGreaterThan(0);
    expect(renewal.sources).toContain("Gmail • Personal");
    expect(new Set(rows.map((r) => r.record.kind))).toEqual(new Set(["event", "obligation", "claim"]));
  });
  it("gives only what the brief may name", async () => {
    const rows = await find();
    const context = await callApi<Any>(
      db.app,
      ["client", author, "mcp:get_context"],
      "api.get_context",
      {},
      { now: NOW },
    );
    const general = rows.filter((r) => r.people.length === 0).map((r) => r.record);
    expect(general.length).toBeGreaterThan(8);
    const input = editionOf(context.data.brief.cutoff, { "MB-01": { general: written([item("All", ...general)]) } });
    const answer = await callApi<Any>(
      db.app,
      ["client", author, "mcp:publish_brief"],
      "api.publish_brief",
      framed(input),
      { now: NOW, mode: "write" },
    );
    expect(answer).toMatchObject({ outcome: "committed" });
  });
  it("keeps to the kinds that were asked for", async () => {
    await put(db.admin, "ops.exception", {
      ...{ tenant_id: a.tenant, exception_id: id("failure"), kind: "failed_read", object_kind: "inbox" },
    });
    await put(db.admin, "ops.exception", {
      ...{ tenant_id: a.tenant, exception_id: id("refused"), kind: "refused_write", object_kind: "submit_event" },
    });
    const rows = await find({ kinds: ["exception"] });
    expect(rows).toEqual([
      expect.objectContaining({
        ...{ record: { kind: "exception", id: id("failure"), version: 1 }, type: "failed_read", state: "open" },
        ...{ title: { neutral_key: "title.processing_failure" }, buckets: ["processing_failures"], facts: [] },
      }),
    ]);
  });
});

describe("a window of days", () => {
  beforeAll(async () => {
    await openItem("LATE", { due_on: "2027-02-01" });
    await openItem("SOON", { due_on: "2027-02-20" });
    await openItem("FAR", { due_on: "2027-06-20" });
    await openItem("TIMED", { due_at: "2027-02-21T04:30:00Z" }); // still the 20th in Toronto
    await openItem("UNDATED");
    await openItem("REMINDS", { due_on: "2027-06-21" });
    await put(db.admin, "life.reminder", {
      ...{ tenant_id: a.tenant, reminder_id: id("R"), obligation_id: id("REMINDS"), remind_on: "2027-02-19" },
    });
  });
  const names = async (filter: object) => {
    const found = ids(await find({ kinds: ["obligation"], ...filter }));
    return ["LATE", "SOON", "FAR", "TIMED", "UNDATED", "REMINDS"].filter((n) => found.includes(id(n)));
  };
  it("takes a record by the day on which it is due, starts or reminds", async () => {
    expect(await names({ from: "2027-02-19", to: "2027-02-20" })).toEqual(["SOON", "TIMED", "REMINDS"]);
    expect(await names({ from: "2027-06-01" })).toEqual(["FAR", "REMINDS"]);
  });
  it("adds what is overdue or has no day when no first day is given", async () => {
    expect(await names({ to: "2027-02-20" })).toEqual(["LATE", "SOON", "TIMED", "UNDATED", "REMINDS"]);
  });
  it("gives a past appointment only to a window in the past", async () => {
    const event = await appointment("EV-PAST", "2027-02-03T09:00:00-05:00");
    expect(ids(await find({ kinds: ["event"], to: "2027-02-20" }))).not.toContain(event);
    expect(ids(await find({ kinds: ["event"], from: "2027-02-03", to: "2027-02-03" }))).toEqual([event]);
  });
});

describe("what changed since a moment", () => {
  const since = `${DAY}T06:30:00-05:00`;
  const log = (kind: string, name: string) =>
    put(db.admin, "report.daily_log", {
      ...{
        tenant_id: a.tenant,
        object_kind: kind,
        object_id: id(name),
        material_revision: 1,
        change_type: "event.moved",
      },
      ...{ recorded_at: `${DAY}T06:40:00-05:00`, business_date: DAY, zone: "America/Toronto", actor: a.account },
      ...{ provenance: "operator", certainty: "evidenced" },
    });
  it("gives it also when it is over by now, and leaves out what was withdrawn", async () => {
    await openItem("ENDED", { state: "done" });
    await openItem("SAME");
    await appointment("EV-CALLED-OFF", "2027-02-15T09:00:00-05:00", "cancelled");
    await appointment("EV-WITHDRAWN", "2027-02-15T09:00:00-05:00", "withdrawn");
    for (const [kind, name] of [
      ["obligation", "ENDED"],
      ["event", "EV-CALLED-OFF"],
      ["event", "EV-WITHDRAWN"],
    ] as const)
      await log(kind, name);
    const rows = await find({ changed_since: since });
    const found = ids(rows);
    expect(found).toEqual(expect.arrayContaining([id("ENDED"), id("EV-CALLED-OFF")]));
    for (const name of ["SAME", "EV-WITHDRAWN", "M1"]) expect([name, found.includes(id(name))]).toEqual([name, false]);
    for (const row of rows) expect(Date.parse(row.changed_at)).toBeGreaterThanOrEqual(Date.parse(since));
  });
});

describe("a record whose sources cannot be used any more", () => {
  const availability = (name: string, value: string) =>
    db.admin.query("update source.evidence set availability = $2 where evidence_id = $1", [
      id(`evidence/${name}`),
      value,
    ]);
  async function sourced(name: string) {
    await put(db.admin, "source.evidence", {
      ...{ tenant_id: a.tenant, evidence_id: id(`evidence/${name}`), kind: "mail_reference", message_ref: name },
      ...{ connection_id: id("SRC-A-GMAIL"), message_revision: "1" },
    });
    await appointment(name, "2027-02-20T10:00:00-05:00");
    await put(db.admin, "life.event_evidence", {
      ...{ tenant_id: a.tenant, event_evidence_id: id(`link/${name}`), event_id: id(name), role: "support" },
      evidence_id: id(`evidence/${name}`),
    });
    return id(name);
  }
  it.each(["revoked", "suppressed"])(
    "is not given when they are %s, and comes back with one of them",
    async (value) => {
      const event = await sourced("EV-SOURCE");
      expect(ids(await find())).toContain(event);
      await availability("EV-SOURCE", value);
      const rows = await find();
      expect(ids(rows)).not.toContain(event);
      expect(JSON.stringify(rows)).not.toContain("EV-SOURCE");
      await availability("EV-SOURCE", "available");
      expect(ids(await find())).toContain(event);
    },
  );
  it("is an open item with its type and its day, and without its words unless a person wrote them", async () => {
    const event = await sourced("EV-DUE");
    const more = { event_id: event, state: "waiting", waiting_on: "Sample Insurance", due_on: "2027-02-20" };
    const item = await openItem("ITEM-DUE", more);
    await availability("EV-DUE", "revoked");
    const row = async () => (await find({ kinds: ["obligation"] })).find((r) => r.record.id === item) as Row;
    expect(await row()).toMatchObject({
      ...{ title: { neutral_key: "title.source_unavailable" }, type: "follow_up", due: "2027-02-20", state: "waiting" },
      ...{ waiting_on: null, evidence: [], sources: [] },
    });
    // The document behind a closing or a repetition is no source of the item.
    await put(db.admin, "source.evidence", {
      ...{ tenant_id: a.tenant, evidence_id: id("evidence/closing"), kind: "mail_reference", message_ref: "closing" },
      ...{ connection_id: id("SRC-A-GMAIL"), message_revision: "1" },
    });
    await db.admin.query("update life.obligation set closure_evidence_id = $2 where obligation_id = $1", [
      ...[item, id("evidence/closing")],
    ]);
    expect((await row()).title).toEqual({ neutral_key: "title.source_unavailable" });
    await db.admin.query("update life.event_version set actor_kind = 'user' where event_id = $1", [event]);
    expect(await row()).toMatchObject({ title: { text: "Sample item ITEM-DUE" }, waiting_on: "Sample Insurance" });
  });
});

describe("a record about somebody's health", () => {
  it("has a neutral title and its person, and is given only with the right to read", async () => {
    const own = await openItem("H-OWN", { domain: "health", health_subject_id: a.self, waiting_on: "Dr. Sample" });
    const row = (await find({ kinds: ["obligation"] })).find((r) => r.record.id === own) as Row;
    expect(row).toMatchObject({
      ...{ title: { neutral_key: "title.health_follow_up" }, people: [a.self], waiting_on: null },
    });
    expect(ids(await find({ kinds: ["obligation"] }, plain))).not.toContain(own);
  });
});

describe("pages", () => {
  it("gives fifty at a time, each record once, and a cursor for the same question only", async () => {
    for (let n = 0; n < 60; n++)
      await openItem(`PAGE-${n}`, { due_on: `2027-09-${String(1 + (n % 7)).padStart(2, "0")}` });
    const filter = { kind: "records", kinds: ["obligation"], from: "2027-09-01", to: "2027-09-30" };
    const first = await ask({ filter });
    expect(first.data.rows).toHaveLength(50);
    const second = await ask({ filter, cursor: first.next_cursor });
    expect([second.data.rows.length, second.next_cursor]).toEqual([10, null]);
    const all = [...first.data.rows, ...second.data.rows];
    expect(new Set(ids(all)).size).toBe(60);
    const days = all.map((r) => r.due);
    expect(days).toEqual([...days].sort());
    for (const [args, verifier] of [
      [{ filter: { ...filter, to: "2027-09-29" }, cursor: first.next_cursor }, author],
      [{ filter, cursor: first.next_cursor }, plain],
      [{ filter, cursor: "x" }, author],
    ] as const)
      expect(await ask(args, verifier)).toEqual({ outcome: "stale_cursor" });
  });
});

describe("what is not built yet", () => {
  it("is said so, and is never an empty list", async () => {
    for (const args of [
      { query: "renewal", filter: { kind: "records" } },
      { filter: { kind: "health" } },
      { filter: { kind: "kept_report" } },
      { filter: { kind: "family" } },
    ])
      expect(await ask(args)).toEqual({ outcome: "capability_blocked" });
  });
  it("says that a day has no brief", async () => {
    expect((await ask({ filter: { kind: "brief", date: "2027-02-10" } })).data).toEqual({
      ...{ kind: "brief", date: "2027-02-10", zone: "America/Toronto", state: "missing", brief: null },
    });
  });
});
