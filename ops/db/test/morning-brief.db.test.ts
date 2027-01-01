// XO-04: the Morning Brief (BRIEF-01 to BRIEF-05, Data Design 14 "The Morning Brief", Operator Contracts R3): its moment,
// the check of every named record, one edition for a person and a day, the parts about health, what is withheld later, and
// the closing Watch. A simulated author only.
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CODES,
  type Edition,
  editionOf,
  framed,
  item,
  nothing,
  type Part,
  type Ref,
  ref,
  type Section,
  written,
} from "./brief-input.ts";
import { seedMorning } from "./day-seed.ts";
import { type Actor, idOf, put, verifierOf } from "./seed.ts";
import { asPrincipal, callApi, connectClient, grantClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("morning_brief");
const DAY = "2027-02-12";
const DRIVE = "Google Drive • Household";
const EARLY = `${DAY}T05:59:59-05:00`;
const CUT = `${DAY}T07:05:00-05:00`; // the author asks for its context
const SENT = `${DAY}T07:12:00-05:00`; // and publishes
const LATER = `${DAY}T09:30:00-05:00`;
const SCOPES = ["aidar.context", "aidar.search", "aidar.brief.write"];
let a: Actor;
let b: Actor;
let child: string; // a person whose health U-A1 may read and add
let author: Buffer;
let plain: Buffer; // an author without any health right
const id = (name: string) => idOf(a.tenant, name);
/** The scopes of an author with these people. */
const scopesFor = (health: { read?: string[]; add?: string[] }) => [
  ...SCOPES,
  ...(health.read ? ["aidar.health.read"] : []),
  ...(health.add ? ["aidar.health.write"] : []),
];

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const utc = (at: string | null) => at && new Date(at).toISOString();
const context = async (verifier = author, now = CUT): Promise<Any> =>
  (await callApi<Any>(db.app, ["client", verifier, "mcp:get_context"], "api.get_context", {}, { now })).data;
const cutoff = async (verifier = author, now = CUT): Promise<string> => (await context(verifier, now)).brief.cutoff;
const send = (input: Edition, now = SENT, verifier = author) =>
  callApi<Any>(db.app, ["client", verifier, "mcp:publish_brief"], "api.publish_brief", framed(input), {
    ...{ now, mode: "write" },
  });
type Parts = Record<string, Partial<Omit<Section, "code">>>;
/** One edition with the given parts, written and sent by the author. */
const publish = async (parts: Parts = {}, more: Partial<Edition> = {}) => send(editionOf(await cutoff(), parts, more));
const read = async (date = DAY, now = LATER, session = a.session): Promise<Any> =>
  (await callApi<Any>(db.app, ["user", session, "rest:getBrief"], "api.get_brief", { date }, { now })).data;
const home = async (now = LATER, session = a.session): Promise<Any> =>
  (await callApi<Any>(db.app, ["user", session, "rest:getHome"], "api.home", { device_class: "phone" }, { now })).data;
const section = (brief: Any, code: string) => brief.sections.find((s: Any) => s.code === code);
const general = (brief: Any, code: string) => section(brief, code).parts[0];
const count = async (table: string) => (await db.admin.query(`select count(*)::int as n from ${table}`)).rows[0].n;

/** An open item, with a marker when it is about the health of a person. */
async function openItem(name: string, person: string | null = null, more: object = {}): Promise<Ref> {
  await put(db.admin, "life.obligation", {
    ...{ tenant_id: a.tenant, obligation_id: id(name), domain: person ? "health" : "personal", kind: "follow_up" },
    ...{ title: `Sample item ${name}`, state: "open", health_subject_id: person },
    ...{ created_at: "2027-02-10T09:00:00-05:00", ...more },
  });
  return ref("obligation", id(name));
}
/** An event that rests on one message. */
async function eventFrom(name: string): Promise<{ record: Ref; evidence: string }> {
  const evidence = id(`evidence/${name}`);
  const at = "2027-02-11T09:00:00-05:00";
  await put(db.admin, "source.evidence", {
    ...{ tenant_id: a.tenant, evidence_id: evidence, kind: "mail_reference", connection_id: id("SRC-A-GMAIL") },
    ...{ message_ref: name, message_revision: "1", source_at: at, observed_at: at },
  });
  await put(db.admin, "life.event", {
    ...{ tenant_id: a.tenant, event_id: id(name), domain: "personal", kind: "calendar_entry", state: "confirmed" },
  });
  await put(db.admin, "life.event_version", {
    ...{ tenant_id: a.tenant, event_id: id(name), version_no: 1, title: `Sample ${name}`, state: "confirmed" },
    ...{ starts_at: "2027-02-20T10:00:00-05:00", change_key: "event.created", actor: a.account, actor_kind: "client" },
    recorded_at: at,
  });
  await put(db.admin, "life.event_evidence", {
    ...{ tenant_id: a.tenant, event_evidence_id: id(`link/${name}`), event_id: id(name), evidence_id: evidence },
    ...{ role: "support", linked_at: at },
  });
  return { record: ref("event", id(name)), evidence };
}
const availability = (evidence: string, value: string) =>
  db.admin.query("update source.evidence set availability = $2 where evidence_id = $1", [evidence, value]);
/** What a provider changed after the brief: an entry of the Daily Log in a transaction of its own. */
const change = (name: string, recorded_at: string, more: object = {}) =>
  put(db.admin, "report.daily_log", {
    ...{ tenant_id: a.tenant, object_kind: "event", object_id: id(name), material_revision: 1 },
    ...{ change_type: "event.moved", recorded_at, business_date: DAY, zone: "America/Toronto", actor: a.account },
    ...{ provenance: "operator", certainty: "evidenced", ...more },
  });

/** A transaction that another suite holds open would count as one that had begun before the change, and show it twice. */
const settled = async () => {
  const { rows } = await db.admin.query("select pg_current_xact_id()::text as now");
  const past = "select pg_snapshot_xmin(pg_current_snapshot()) > $1::text::xid8 as past";
  await vi.waitFor(async () => expect((await db.admin.query(past, [rows[0].now])).rows).toEqual([{ past: true }]), {
    timeout: 25_000,
    interval: 50,
  });
};

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  child = db.seed.subjects["S-A3"] as string;
  await seedMorning(db.admin, { "WS-A": a, "WS-B": b }, 2);
  await db.admin.query(
    "update source.connection set state = 'expired', state_since = '2027-02-12T06:30:00-05:00' where connection_id = $1",
    [id("SRC-A-GD1")],
  );
  await keepSessions(db.admin);
  const people = { read: [a.self, child], add: [a.self, child] };
  author = await connectClient(db.admin, a, scopesFor(people), people);
  plain = (await grantClient(db.admin, a, SCOPES)).verifier;
});
beforeEach(async () => {
  for (const table of ["delivery", "monitor_result", "brief_section", "brief"])
    await db.admin.query(`delete from report.${table}`);
  await db.admin.query("delete from ops.run where kind = 'morning_brief'");
  await db.admin.query("delete from life.proposal_decision");
  await db.admin.query("delete from ops.receipt");
});

describe("the work of the author in get_context", () => {
  it("has no cutoff before 06:00, one from then on, and none once the edition stands", async () => {
    const due_at = utc(`${DAY}T06:00:00-05:00`);
    const early = (await context(author, EARLY)).brief;
    expect({ ...early, due_at: utc(early.due_at) }).toMatchObject({
      ...{ local_date: DAY, due_at, state: "not_due", cutoff: null, locale: "en-CA", monitors: [] },
    });
    const open = (await context(author, `${DAY}T06:00:00-05:00`)).brief;
    expect(open).toMatchObject({ state: "open", cutoff: expect.stringMatching(/^[0-9a-f]{16}\.\d+\.\d+/) });
    expect((await publish()).outcome).toBe("committed");
    expect((await context(author, LATER)).brief).toMatchObject({ state: "published", cutoff: null });
  });
  it("is given to the writer of the brief only", async () => {
    const own = await context();
    expect(own.writer_roles).toEqual(["morning_brief"]);
    expect(own.capabilities).toMatchObject({ publish_brief: "available", search_records: "available" });
    const other = await context(plain);
    expect(other).not.toHaveProperty("brief");
    expect(other.capabilities).toMatchObject({ publish_brief: "blocked", search_records: "available" });
  });
});

describe("publishing", () => {
  it("stores the twelve sections as they were sent, and reads them back word for word", async () => {
    const overlap = item("The review and the call overlap from 10:30 to 10:45.", ref("obligation", id("M1")));
    const lead = { text: "Two meetings overlap this morning.", records: [ref("obligation", id("M1"))] };
    const input = editionOf(
      await cutoff(),
      {
        "MB-02": { general: written([overlap, item("A rumour.")], "One decision before 10:00.") },
        "MB-03": { general: written([item("Client call at 10:30.", ref("event", id("EV-CLIENT")))], null) },
        "MB-06": { general: { state: "gap", reason: "The page did not answer." } },
      },
      { lead },
    );
    const answer = await send(input);
    expect(answer).toMatchObject({ outcome: "committed", data: { local_date: DAY, complete: false, monitors: [] } });
    const day = await read();
    expect(day).toMatchObject({ date: DAY, zone: "America/Toronto", state: "published", earlier: null, later: null });
    const { brief } = day;
    expect(brief).toMatchObject({
      ...{ brief_id: answer.data.brief_id, edition: "original", canonical: true, author: "Simulated client", lead },
      ...{ complete: false, shown_in_part: false, author_coverage: input.coverage, monitors: [] },
    });
    expect([utc(brief.cutoff), utc(brief.published_at)]).toEqual([utc(CUT), utc(SENT)]);
    expect(brief.sections.map((s: Any) => s.code)).toEqual(CODES);
    for (const { code, general: sent } of input.sections) {
      const { unverified: _, ...stored } = general(brief, code);
      const blank = { state: "nothing", reason: null, text: null, records: [], items: [], people: [] };
      expect([code, stored]).toEqual([code, { ...blank, ...sent }]);
    }
  });

  it("puts beside the word of the author what Aidar had verified at the cutoff", async () => {
    await publish();
    const { brief } = await read();
    expect(brief.coverage.complete).toBe(false);
    expect(brief.coverage.gaps.map((g: Any) => [g.source_alias, g.state])).toEqual([[DRIVE, "expired"]]);
    // Nothing new in a drive that nobody could read is no empty day.
    expect(general(brief, "MB-05")).toMatchObject({ state: "nothing", unverified: [DRIVE] });
    expect(general(brief, "MB-06").unverified).toEqual([]);
    expect(general(brief, "MB-03").unverified).toEqual([]);
  });
  it("keeps the coverage of the cutoff when a source is read later", async () => {
    const row = [id("SRC-A-GMAIL")];
    await db.admin.query("update source.coverage set last_outcome = 'partial' where connection_id = $1", row);
    const value = await cutoff();
    await db.admin.query("update source.coverage set last_outcome = 'completed' where connection_id = $1", row);
    await send(editionOf(value));
    const { brief } = await read();
    expect(brief.coverage.gaps.map((g: Any) => g.source_alias).sort()).toEqual(["Gmail • Personal", DRIVE].sort());
    expect(general(brief, "MB-04")).toMatchObject({ unverified: ["Gmail • Personal"] });
  });

  it("takes only the value that this client got for this day", async () => {
    const good = await cutoff();
    const [digest, at, xid] = good.split(".") as [string, string, string];
    const minutes = (n: number) => String(BigInt(at) + BigInt(n) * 60_000_000n);
    const stranger = await connectClient(db.admin, b, SCOPES);
    const wrong = {
      "another account": await cutoff(stranger),
      "another day": await cutoff(author, "2027-02-11T07:05:00-05:00"),
      "before 06:00": [digest, minutes(-70), xid].join("."),
      "still to come": [digest, minutes(30), xid].join("."),
      "no value": "k1.synthetic",
      "no digest": [at, xid].join("."),
      "another digest": ["0".repeat(16), at, xid].join("."),
    };
    for (const [name, value] of Object.entries(wrong))
      expect([name, await send(editionOf(value))]).toEqual([
        ...[name, { outcome: "invalid", issues: [{ path: ["cutoff"], reason: "issue.brief_time" }] }],
      ]);
    for (const local_date of ["2027-02-11", "2027-02-13"])
      expect(await send(editionOf(good, {}, { local_date }))).toEqual({
        ...{ outcome: "invalid", issues: [{ path: ["local_date"], reason: "issue.brief_time" }] },
      });
    expect(await send(editionOf(good), EARLY)).toMatchObject({ outcome: "invalid" });
    expect(await count("report.brief")).toBe(0);
    expect((await send(editionOf(good))).outcome).toBe("committed");
  });
  it("is refused for a client that is not the writer, also with a value of its own", async () => {
    const answer = await send(editionOf(await cutoff()), SENT, plain);
    expect(answer).toEqual({ outcome: "denied" });
    const { rows } = await db.admin.query(
      "select outcome, reason_code from ops.audit_event where action = 'publish_brief' and outcome = 'denied' limit 1",
    );
    expect(rows).toEqual([{ outcome: "denied", reason_code: "not_writer" }]);
    expect(await count("report.brief")).toBe(0);
  });
  it("keeps one original for the day", async () => {
    const input = editionOf(await cutoff());
    const first = await send(input);
    const again = await send(input, LATER);
    expect(again).toMatchObject({ outcome: "replay", data: { brief_id: first.data.brief_id } });
    expect(await send({ ...input, lead: { text: "Other words.", records: [] } })).toEqual({ outcome: "conflict_key" });
    expect(await send({ ...input, request_key: "another key" })).toEqual({ outcome: "conflict_key" });
    expect(await count("report.brief")).toBe(1);
    expect((await read()).brief.lead).toBeNull();
  });
  it("lets one of two calls at the same moment win", async () => {
    const value = await cutoff();
    const second = await db.connect("aidar_app");
    const call = (client: typeof second) =>
      callApi<Any>(client, ["client", author, "mcp:publish_brief"], "api.publish_brief", framed(editionOf(value)), {
        ...{ now: SENT, mode: "write" },
      });
    const outcomes = (await Promise.all([call(db.app), call(second)])).map((x) => x.outcome).sort();
    expect(outcomes).toEqual(["committed", "conflict_key"]);
  });
});

describe("the records that a text names", () => {
  const gone = (path: (string | number)[]) => ({ path, reason: "issue.record_gone" });
  it("are all read again, and one that cannot stand there refuses the whole edition", async () => {
    const m1 = ref("obligation", id("M1"));
    const never = ref("event", randomUUID());
    const ahead = { ...m1, version: 9 };
    const wrongKind = { ...m1, kind: "event" };
    const input = editionOf(
      await cutoff(),
      { "MB-02": { general: written([item("One", m1, never), item("Two", ahead)], "Text", [wrongKind]) } },
      { lead: { text: "Lead", records: [never] } },
    );
    const answer = await send(input);
    expect(answer.outcome).toBe("invalid");
    expect(answer.issues).toEqual([
      gone(["lead", "records", 0, never.id]),
      gone(["sections", 1, "general", "records", 0, wrongKind.id]),
      gone(["sections", 1, "general", "items", 0, "records", 1, never.id]),
      gone(["sections", 1, "general", "items", 1, "records", 0, ahead.id]),
    ]);
    for (const table of ["report.brief", "report.brief_section", "ops.receipt"]) expect(await count(table)).toBe(0);
    // Nothing was stored, so the corrected edition goes under the same key.
    const corrected = editionOf(input.cutoff, { "MB-02": { general: written([item("One", m1)]) } });
    expect((await send({ ...corrected, request_key: input.request_key })).outcome).toBe("committed");
  });
  it("names at most twenty places", async () => {
    const many = Array.from({ length: 30 }, () => item("x", ref("event", randomUUID())));
    expect((await publish({ "MB-02": { general: written(many, null) } })).issues).toHaveLength(20);
  });
  it("refuses a record when none of its sources can be used any more, however often the author gathers", async () => {
    const { record, evidence } = await eventFrom("EV-LOST");
    const value = await cutoff();
    const part = { "MB-03": { general: written([item("Sample", record)], null) } };
    const refused = {
      ...{ outcome: "invalid", issues: [gone(["sections", 2, "general", "items", 0, "records", 0, record.id])] },
    };
    await availability(evidence, "revoked");
    expect(await send(editionOf(value, part))).toEqual(refused);
    await settled();
    expect(await send(editionOf(await cutoff(), part))).toEqual(refused);
    await availability(evidence, "suppressed");
    await settled();
    expect(await send(editionOf(await cutoff(), part))).toEqual(refused);
    await availability(evidence, "available");
    expect((await send(editionOf(await cutoff(), part))).outcome).toBe("committed");
  });
  it("refuses the line of a message whose source is gone, but never the line of an urgent mark", async () => {
    const { evidence } = await eventFrom("EV-LINE");
    const line = async (name: string, kind: string) => {
      await put(db.admin, "ops.exception", {
        ...{ tenant_id: a.tenant, exception_id: id(name), kind, object_kind: "evidence", evidence_id: evidence },
        ...{ connection_id: id("SRC-A-GMAIL"), source_ref: name, source_revision: "1" },
      });
      return ref("exception", id(name));
    };
    const [held, urgent] = [await line("line/held", "held_read"), await line("line/urgent", "marked_urgent_unplaced")];
    await availability(evidence, "revoked");
    await settled();
    const answer = await publish({ "MB-10": { general: written([item("Both", held, urgent)], null) } });
    expect(answer.issues).toEqual([gone(["sections", 9, "general", "items", 0, "records", 0, held.id])]);
    const second = await publish({ "MB-10": { general: written([item("Urgent", urgent)], null) } });
    expect(second.outcome).toBe("committed");
  });
  it.each(["proposed", "rejected", "declined", "dropped", "closed", "withdrawn"])(
    "refuses a proposal that is %s without an approval once its source is gone, and the search leaves it out",
    async (state) => {
      const { evidence } = await eventFrom(`EV-PROPOSED-${state}`);
      const made = async (name: string, from: string | null, state: string) => {
        const key = { tenant_id: a.tenant, proposal_id: id(name) };
        await put(db.admin, "life.proposal", { ...key, kind: "task_move", changes_provider: true, state });
        await put(db.admin, "life.proposal_revision", {
          ...{ ...key, revision_no: 1, title: `Move ${name}`, content: {}, digest: Buffer.alloc(32) },
          ...{ made_by: a.account, evidence_id: from },
        });
        return ref("proposal", id(name));
      };
      const decided = async (name: string, decision: string, actor_kind = "user") => {
        const receipt_id = id(`receipt/${name}`);
        await put(db.admin, "ops.receipt", {
          ...{ tenant_id: a.tenant, receipt_id, principal_kind: "user", principal_id: a.account, request_key: name },
          ...{ operation: "decide_proposal", fingerprint: Buffer.alloc(32), outcome: "committed", result: {} },
        });
        await put(db.admin, "life.proposal_decision", {
          ...{ tenant_id: a.tenant, proposal_id: id(name), decision_no: 1, revision_no: 1, decision, receipt_id },
          ...{ actor: a.account, actor_kind },
        });
      };
      const ended = await made(`PROP-ENDED-${state}`, evidence, state);
      const approved = await made(`PROP-APPROVED-${state}`, evidence, "approved");
      const switched = await made(`PROP-SWITCH-${state}`, evidence, "approved"); // a switch let it count, no person
      const unsourced = await made(`PROP-SAID-${state}`, null, "proposed");
      if (state === "rejected") await decided(`PROP-ENDED-${state}`, "reject");
      await decided(`PROP-APPROVED-${state}`, "approve");
      await decided(`PROP-SWITCH-${state}`, "approve", "client");
      const edition = { "MB-11": { general: written([item("All", ended, approved, unsourced, switched)], null) } };
      for (const value of ["revoked", "suppressed"]) {
        await availability(evidence, value);
        await settled();
        expect([value, (await publish(edition)).issues]).toEqual([
          value,
          [
            gone(["sections", 10, "general", "items", 0, "records", 0, ended.id]),
            gone(["sections", 10, "general", "items", 0, "records", 3, switched.id]),
          ],
        ]);
        const filter = { kind: "records", kinds: ["proposal"], changed_since: "2027-01-01T00:00:00-05:00" };
        const args = { filter };
        const found = await callApi<Any>(db.app, ["client", author, "mcp:search_records"], "api.search_records", args, {
          now: SENT,
        });
        expect(JSON.stringify(found)).not.toContain(`PROP-ENDED-${state}`);
        const ids = found.data.rows.map((row: Any) => row.record.id);
        expect(ids).toEqual(expect.arrayContaining([approved.id, unsourced.id]));
      }
    },
  );
  it("takes an open item whose source is gone, because its day stays, once the author read it without its words", async () => {
    const { record, evidence } = await eventFrom("EV-ITEM");
    const due = await openItem("ITEM-OF-EVENT", null, { event_id: record.id, due_on: "2027-02-20" });
    const value = await cutoff();
    await availability(evidence, "revoked");
    const part = { "MB-05": { general: written([item("A follow-up is due on 20 February", due)], null) } };
    expect((await send(editionOf(value, part))).outcome).toBe("invalid");
    await settled();
    expect((await send(editionOf(await cutoff(), part))).outcome).toBe("committed");
  });
  it("refuses an event that was withdrawn", async () => {
    const { record } = await eventFrom("EV-ENDED");
    await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [record.id]);
    const answer = await publish({ "MB-03": { general: written([item("Sample", record)], null) } });
    expect(answer.outcome).toBe("invalid");
  });
  it("takes each kind of record, also a fact, which has no version", async () => {
    const { rows } = await db.admin.query(`select
      (select claim_id from life.readable_claim where state = 'proposed' limit 1) as claim,
      (select edge_version_id from knowledge.edge_version where state = 'confirmed' and superseded_at is null limit 1) as fact`);
    await put(db.admin, "life.proposal", {
      ...{ tenant_id: a.tenant, proposal_id: id("PROP"), kind: "task_move", changes_provider: true },
    });
    await put(db.admin, "life.proposal_revision", {
      ...{ tenant_id: a.tenant, proposal_id: id("PROP"), revision_no: 1, title: "Move a sample task", content: {} },
      ...{ digest: Buffer.alloc(32), made_by: a.account },
    });
    await put(db.admin, "ops.exception", {
      ...{ tenant_id: a.tenant, exception_id: id("failure"), kind: "failed_read", object_kind: "inbox" },
    });
    const records = [
      ref("proposal", id("PROP")),
      ref("claim", rows[0].claim),
      ref("fact", rows[0].fact, null),
      ref("exception", id("failure")),
    ];
    const answer = await publish({ "MB-10": { general: written([item("All", ...records)], null) } });
    expect([records, answer.issues]).toEqual([records, undefined]);
    expect(general((await read()).brief, "MB-10").items[0].records).toEqual(records);
  });
});

describe("a part about the health of a person", () => {
  const health = (person: string, part: Part) => ({ person, part });
  let own: Ref;
  let of: Ref;
  beforeEach(async () => {
    own = await openItem("H-OWN", a.self);
    of = await openItem("H-CHILD", child);
  });
  const refusal = (path: (string | number)[], reason: string) => ({ outcome: "invalid", issues: [{ path, reason }] });

  it("stands apart, with its person, after the general part", async () => {
    const answer = await publish({
      "MB-10": {
        general: written([item("Open", ref("obligation", id("M3")))], null),
        health: [health(a.self, written([item("Own", own)], "Own text.")), health(child, { state: "nothing" })],
      },
    });
    expect(answer.outcome).toBe("committed");
    const { parts } = section((await read()).brief, "MB-10");
    expect(parts.map((p: Any) => [p.people, p.state, p.text])).toEqual([
      ...[
        [[], "written", null],
        [[a.self], "written", "Own text."],
        [[child], "nothing", null],
      ],
    ]);
    const { rows } = await db.admin.query(
      "select health_subject_id, health_also from report.brief where brief_id = $1",
      [answer.data.brief_id],
    );
    expect(rows[0]).toEqual({ health_subject_id: null, health_also: null });
  });
  it("never lends a record to the general part, the lead, or the part of somebody else", async () => {
    const reason = "issue.health_part";
    const place = ["sections", 9, "general", "items", 0, "records", 0, own.id];
    expect(await publish({ "MB-10": { general: written([item("x", own)], null) } })).toEqual(refusal(place, reason));
    expect(await publish({}, { lead: { text: "x", records: [own] } })).toEqual(
      refusal(["lead", "records", 0, own.id], reason),
    );
    expect(await publish({ "MB-10": { health: [health(child, written([item("x", own)], null))] } })).toEqual(
      refusal(["sections", 9, "health", 0, "part", "items", 0, "records", 0, own.id], reason),
    );
    expect(await count("report.brief")).toBe(0);
  });
  it("needs both rights of the author for the person", async () => {
    const at = ["sections", 9, "health", 0, "person"];
    for (const rights of [{}, { read: [child] }, { add: [child] }, { read: [a.self], add: [a.self] }]) {
      const verifier = await connectOnly(rights);
      const input = editionOf(await cutoff(verifier), { "MB-10": { health: [health(child, { state: "nothing" })] } });
      expect([rights, await send(input, SENT, verifier)]).toEqual([rights, refusal(at, "issue.not_allowed")]);
    }
    await db.admin.query("delete from access.writer_role where tenant_id = $1", [a.tenant]);
    await db.admin.query(
      "select access.assign_writer(tenant_id, client_grant_id) from access.client_token where verifier = $1",
      [author],
    );
  });
  it("leaves no trace for a reader without the right", async () => {
    await publish({
      "MB-10": { health: [health(child, { state: "gap", reason: "x" }), health(a.self, written([item("Own", own)]))] },
    });
    expect((await read()).brief).toMatchObject({ complete: false });
    const change = (state: string) =>
      db.admin.query("update access.grant set state = $2 where subject_id = $1 and purpose = 'health.read'", [
        child,
        state,
      ]);
    await change("revoked");
    try {
      const { brief } = await read();
      expect(section(brief, "MB-10").parts.map((p: Any) => p.people)).toEqual([[], [a.self]]);
      expect(brief).toMatchObject({ complete: true, shown_in_part: false });
      expect(JSON.stringify(brief)).not.toContain(child);
    } finally {
      await change("active");
    }
    expect(of.version).toBe(1);
  });
});
/** A new client that writes the brief from now on. */
async function connectOnly(health: { read?: string[]; add?: string[] }): Promise<Buffer> {
  await db.admin.query("delete from access.writer_role where tenant_id = $1", [a.tenant]);
  return connectClient(db.admin, a, scopesFor(health), health);
}

describe("when a record is lost later", () => {
  it("withholds an item only with its last record, and the text and the lead with any", async () => {
    const one = await eventFrom("EV-ONE");
    const two = await eventFrom("EV-TWO");
    await publish(
      {
        "MB-03": {
          general: written(
            [item("Both", one.record, two.record), item("Only the first", one.record), item("No record")],
            ...["Running text."],
          ),
        },
        "MB-04": { general: written([item("Only the second", two.record)], "Another text.") },
      },
      { lead: { text: "Lead on the first.", records: [one.record] } },
    );
    await availability(one.evidence, "suppressed");
    const first = (await read()).brief;
    expect(general(first, "MB-03")).toMatchObject({ state: "written", text: null, records: [] });
    expect(general(first, "MB-03").items.map((i: Any) => i.text)).toEqual(["Both", "No record"]);
    expect(general(first, "MB-04")).toMatchObject({ text: "Another text." });
    expect(first).toMatchObject({ lead: null, shown_in_part: true, complete: true });
    expect(JSON.stringify(first)).not.toContain("Only the first");
    await availability(two.evidence, "revoked");
    const second = (await read()).brief;
    expect(general(second, "MB-03").items.map((i: Any) => i.text)).toEqual(["No record"]);
    expect(general(second, "MB-04")).toMatchObject({ state: "written", text: null, items: [] });
    expect((await home()).brief).toMatchObject({ lead: null, shown_in_part: true });
    // Nothing was changed in the store: with the sources back the edition reads as it was published.
    await availability(one.evidence, "available");
    await availability(two.evidence, "available");
    expect((await read()).brief).toMatchObject({ shown_in_part: false, lead: { text: "Lead on the first." } });
  });
  it("does not take a new source of the record for the one that the text came from", async () => {
    const { record, evidence } = await eventFrom("EV-AGAIN");
    await publish({ "MB-03": { general: written([item("From the first", record)], null) } });
    const other = await eventFrom("EV-OTHER");
    await put(db.admin, "life.event_evidence", {
      ...{ tenant_id: a.tenant, event_evidence_id: id("link/again"), event_id: record.id },
      ...{ evidence_id: other.evidence, role: "support", linked_at: LATER },
    });
    await availability(evidence, "revoked");
    expect(general((await read()).brief, "MB-03").items).toEqual([]);
  });
});

describe("since the brief", () => {
  beforeEach(() => db.admin.query("delete from report.daily_log where change_type = 'event.moved'"));
  it("lists what was recorded after the cutoff, and marks what the brief names", async () => {
    await change("EV-CLIENT", `${DAY}T07:00:00-05:00`);
    await settled();
    await publish({ "MB-03": { general: written([item("Call", ref("event", id("EV-CLIENT")))], null) } });
    expect((await home()).changes).not.toHaveProperty("since_brief");
    await change("EV-PICKUP", `${DAY}T07:06:00-05:00`);
    await change("EV-NW-0212", `${DAY}T09:00:00-05:00`, { provenance: "user", certainty: "stated" });
    const { since_brief, since_last_visit } = (await home()).changes;
    expect(since_brief.total).toBe(2);
    expect(since_brief.rows.map((r: Any) => [r.record_id, r.in_brief])).toEqual([
      ...[
        [id("EV-NW-0212"), false],
        [id("EV-PICKUP"), false],
      ],
    ]);
    const known = since_last_visit.rows.find((r: Any) => r.record_id === id("EV-CLIENT"));
    expect(known === undefined || known.in_brief === true).toBe(true);
  });
  it("marks a change that the brief tells already", async () => {
    await db.admin.query("delete from ops.config where key = 'home.last_visit'");
    await put(db.admin, "ops.config", {
      ...{ tenant_id: a.tenant, key: "home.last_visit", account_id: a.account, device_class: "phone" },
      value: JSON.stringify(`${DAY}T06:30:00-05:00`),
    });
    await change("EV-CLIENT", `${DAY}T07:00:00-05:00`);
    await change("EV-PICKUP", `${DAY}T07:01:00-05:00`);
    await settled();
    await publish({ "MB-03": { general: written([item("Call", ref("event", id("EV-CLIENT")))], null) } });
    await change("EV-CLIENT", `${DAY}T08:00:00-05:00`, { material_revision: 2 });
    const { rows } = (await home()).changes.since_last_visit;
    const found = rows.filter((r: Any) => r.change.key === "event.moved");
    expect(found.map((r: Any) => [r.record_id, r.in_brief])).toEqual([
      ...[
        [id("EV-CLIENT"), false],
        [id("EV-PICKUP"), false],
        [id("EV-CLIENT"), true],
      ],
    ]);
  });
  it("loses no change whose transaction began before the cutoff and ended after it", async () => {
    const slow = await db.connect("postgres");
    await slow.query("begin");
    await put(slow, "report.daily_log", {
      ...{ tenant_id: a.tenant, object_kind: "event", object_id: id("EV-PICKUP"), material_revision: 1 },
      ...{ change_type: "event.moved", recorded_at: `${DAY}T07:04:59-05:00`, business_date: DAY },
      ...{ zone: "America/Toronto", actor: a.account, provenance: "operator", certainty: "evidenced" },
    });
    const value = await cutoff();
    await slow.query("commit");
    await send(editionOf(value));
    expect((await home()).changes.since_brief).toMatchObject({ total: 1, rows: [{ record_id: id("EV-PICKUP") }] });
  });
  it("gives the first five and the number of all", async () => {
    await publish();
    for (let minute = 20; minute < 27; minute++)
      await change("EV-PICKUP", `${DAY}T07:${minute}:00-05:00`, { material_revision: minute });
    const { since_brief } = (await home()).changes;
    expect([since_brief.total, since_brief.rows.length]).toEqual([7, 5]);
  });
});

describe("the brief on Home and by its date", () => {
  it("is not due, then missing, then published, and nothing is built in its place", async () => {
    const due_at = utc(`${DAY}T06:00:00-05:00`);
    const state = async (now: string) => {
      const { brief, log_summary } = await home(now);
      return [brief.state, utc(brief.due_at), log_summary.watch.state];
    };
    expect(await state(EARLY)).toEqual(["not_due", due_at, "not_due"]);
    expect(await state(CUT)).toEqual(["missing", due_at, "missing"]);
    expect(await read(DAY, CUT)).toMatchObject({ state: "missing", brief: null });
    expect(await read("2027-02-13")).toMatchObject({ state: "not_due", brief: null });
    await publish({ "MB-06": { general: { state: "gap", reason: "x" } } }, { lead: { text: "Lead", records: [] } });
    const { brief, log_summary } = await home();
    expect(brief).toMatchObject({
      ...{ date: DAY, state: "published", delivered_at: null, complete: false, shown_in_part: false },
      ...{ lead: "Lead", coverage_complete: false },
    });
    expect(log_summary.watch).toEqual({ state: "open", closed_at: null });
    expect(await read("2027-02-11")).toMatchObject({ state: "missing", earlier: null, later: DAY });
    expect(await read("2027-02-13")).toMatchObject({ state: "not_due", earlier: DAY, later: null });
  });
  it("belongs to its person: another member of the workspace has no part in it", async () => {
    await publish();
    const session = verifierOf(randomBytes(32));
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: b.account, role: "owner" });
    await db.admin.query(
      `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, gen_random_uuid(), $2, $3, '2030-01-01Z', '2030-01-01Z')`,
      [a.tenant, b.account, session],
    );
    expect(await read(DAY, LATER, session)).toMatchObject({ state: "missing", brief: null, earlier: null });
    expect((await home(LATER, session)).brief.state).toBe("missing");
    const seen = await asPrincipal(db.app, ["user", session, "rest:getBrief"], async () => [
      (await db.app.query("select 1 from report.brief")).rowCount,
      (await db.app.query("select 1 from report.brief_section")).rowCount,
    ]);
    expect(seen).toEqual([0, 0]);
  });
});

describe("the closing Watch", () => {
  const at = (minute: number) => `${DAY}T07:${minute}:00-05:00`;
  const all = {
    requested_at: at(13),
    accepted_at: at(13),
    delivered_at: at(14),
    archived_at: at(12),
    verified_at: at(15),
  };
  const close = (evidence: object = {}, more: object = {}) => {
    const input = {
      request_key: randomUUID(),
      ...{ run: { kind: "morning_brief", local_date: DAY, local_time: "06:00" }, evidence: { ...all, ...evidence } },
      ...more,
    };
    return callApi<Any>(db.app, ["client", author, "mcp:close_run"], "api.close_run", framed(input), {
      ...{ now: at(20), mode: "write" },
    });
  };
  const stages = async () =>
    Object.fromEntries((await read()).brief.delivery.map((d: Any) => [d.stage, utc(d.at)] as const));

  it("closes an edition that is whole, stored and read back, and keeps each state apart", async () => {
    await publish();
    expect(await stages()).toEqual({
      ...{ generated: utc(SENT), archived_and_read_back: null, accepted: null, delivered: null },
      ...{ device_notification: null, closing_watch: null },
    });
    expect(await close()).toMatchObject({ outcome: "committed", data: { state: "closed", missing: [] } });
    expect(await stages()).toEqual({
      ...{ generated: utc(SENT), archived_and_read_back: utc(at(15)), accepted: utc(at(13)) },
      ...{ delivered: utc(at(14)), device_notification: null, closing_watch: utc(at(20)) },
    });
    const { brief, log_summary } = await home();
    expect(utc(brief.delivered_at)).toBe(utc(at(14)));
    expect({ ...log_summary.watch, closed_at: utc(log_summary.watch.closed_at) }).toEqual({
      ...{ state: "closed", closed_at: utc(at(20)) },
    });
    expect((await close()).outcome).toBe("conflict_key");
  });
  it("closes with gaps without an edition, with a section that is a gap, and without the reading back", async () => {
    const cases: [string, Parts | null, object][] = [
      ["no edition", null, {}],
      ["a gap", { "MB-06": { general: { state: "gap", reason: "x" } } }, {}],
      ["not read back", {}, { verified_at: null }],
      ["not archived", {}, { archived_at: null }],
    ];
    for (const [name, parts, evidence] of cases) {
      for (const table of ["delivery", "brief_section", "brief"]) await db.admin.query(`delete from report.${table}`);
      await db.admin.query("delete from ops.run where kind = 'morning_brief'");
      if (parts) await publish(parts);
      const { data } = await close(evidence);
      expect([name, data.state]).toEqual([name, "closed_with_gaps"]);
      expect([name, (await home()).log_summary.watch.state]).toEqual([name, "closed_with_gaps"]);
    }
    expect((await stages()).delivered).toBe(utc(at(14)));
  });
  it("is one for the day, whatever time the run names", async () => {
    await publish();
    await close({}, { run: { kind: "morning_brief", local_date: DAY, local_time: null } });
    expect((await close()).outcome).toBe("conflict_key");
    expect(await count("ops.run where kind = 'morning_brief'")).toBe(1);
  });
});

describe("the reading back of the author", () => {
  it("returns the edition as its person reads it", async () => {
    await publish({ "MB-03": { general: written([item("Call", ref("event", id("EV-CLIENT")))]) } });
    const args = { filter: { kind: "brief", date: DAY } };
    const answer = await callApi<Any>(db.app, ["client", author, "mcp:search_records"], "api.search_records", args, {
      now: LATER,
    });
    const day = await read();
    expect(answer.data).toEqual({ kind: "brief", date: day.date, zone: day.zone, state: day.state, brief: day.brief });
    expect(nothing.state).toBe("nothing");
  });
});
