// PA-04: Activity (REL-03, REL-05, FAM-04, PUB-03; API 05A, GET /activity). What ran, what stayed open, what was committed and
// who did it. No content, no value, and nothing that belongs to somebody else alone.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seedContacts, seedMeetings, seedReviewDay } from "./northwind-seed.ts";
import { type Actor, grantHealth, idOf, put } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const STATES = ["running", "complete", "partial", "blocked", "failed"] as const;
type Run = {
  id: string;
  label: string | null;
  kind: string;
  origin: string;
  slot: { date: string; time: string | null; zone: string } | null;
  ended_at: string | null;
  state: string;
  coverage: { source_alias: string; folder_class: string; outcome: string }[];
  counts: Record<string, number>;
};
type Who = { kind: string; name: string | null; self: boolean };
type Line = {
  id: string;
  row_version: number;
  kind: string;
  object_kind: string;
  record_id: string | null;
  source_alias: string | null;
  evidence: string | null;
  reason: string | null;
  state: string;
  next_action: string | null;
  answer: string | null;
  closed: { at: string; reason: string; by_person: boolean; note: string | null } | null;
};
type Receipt = { id: string; who: Who; operation: string; code: string; committed_at: string };
type Audit = { id: string; who: Who; action: string; object_kind: string; outcome: string; reason: string | null };
type Day = { date: string } & Record<(typeof STATES)[number], number>;
type Data<Row> = {
  group: string;
  days: Day[];
  unattended: { kind: string; passes: number; required: number; last_pass_at: string | null }[];
  open: number;
  rows: Row[];
};
type Frame<Row> = { outcome?: string; data: Data<Row>; next_cursor: string | null };
const write = (body: object) => ({
  request_key: randomUUID(),
  fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
});
const utc = (at: string | null) => at && new Date(at).toISOString();

const db = useDatabase("activity");
const AT = "2027-02-12T21:00:00-05:00";
const GMAIL = "Gmail • Personal";
const OUTLOOK = "Outlook • Personal";
const CALENDAR = "Outlook calendar • Personal primary";
let a: Actor;
let b: Actor;
/** Another member of the first workspace, without a right to health. */
let member: Buffer;
let operator: Buffer;
const id = (name: string) => idOf(a.tenant, name);

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-A2"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor };
  await seedSources(db.admin, places, "2027-02-12T08:00:00-05:00");
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write", "aidar.brief.write"]);
  const expires = "2030-01-01T00:00:00Z";
  await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: b.account, role: "owner" });
  member = createHash("sha256").update("member").digest();
  await put(db.admin, "access.session", {
    ...{ session_id: randomUUID(), account_id: b.account, tenant_id: a.tenant, verifier: member },
    ...{ idle_expires_at: expires, absolute_expires_at: expires },
  });
});
beforeEach(async () => {
  await keepSessions(db.admin);
  await db.admin.query("delete from ops.exception");
  await db.admin.query("delete from ops.run");
  await db.admin.query("delete from ops.receipt");
  await db.admin.query("delete from ops.audit_event");
});

async function read<Row>(group: string, args: object = {}, session = a.session, now = AT): Promise<Frame<Row>> {
  const asked = { group, until: null, cursor: null, ...args };
  return callApi<Frame<Row>>(db.app, ["user", session, "rest:getActivity"], "api.activity", asked, { now });
}
const rows = async <Row>(group: string, args: object = {}, session = a.session) =>
  (await read<Row>(group, args, session)).data.rows;
/** One run as it is stored. Unless told otherwise it was scheduled by a client, of nobody in particular, and is complete. */
async function ran(started: string, more: Record<string, unknown> = {}): Promise<string> {
  const run_id = randomUUID();
  const ended = new Date(Date.parse(started) + 60_000).toISOString();
  await put(db.admin, "ops.run", {
    ...{ tenant_id: a.tenant, run_id, domain: "personal", kind: "mail_slot", trigger: "schedule", origin: "operator" },
    ...{ zone: "America/Toronto", started_at: started, ended_at: ended, status: "complete" },
    ...more,
  });
  return run_id;
}
async function failed(more: Record<string, unknown> = {}): Promise<string> {
  const exception_id = randomUUID();
  await put(db.admin, "ops.exception", {
    ...{
      tenant_id: a.tenant,
      exception_id,
      kind: "failed_read",
      object_kind: "inbox",
      connection_id: id("SRC-A-GMAIL"),
    },
    ...{ source_ref: `m-${exception_id}`, next_action: "read_again" },
    ...{ first_seen: "2027-02-12T09:00:00-05:00", last_seen: "2027-02-12T09:00:00-05:00" },
    ...more,
  });
  return exception_id;
}
async function noted(action: string, more: Record<string, unknown> = {}): Promise<string> {
  const audit_id = randomUUID();
  await put(db.admin, "ops.audit_event", {
    ...{ tenant_id: a.tenant, audit_id, actor: a.account, principal_kind: "user", action, object_kind: "event" },
    ...{ outcome: "committed", occurred_at: "2027-02-12T09:00:00-05:00" },
    ...more,
  });
  return audit_id;
}
async function kept(operation: string, more: Record<string, unknown> = {}): Promise<string> {
  const receipt_id = randomUUID();
  await put(db.admin, "ops.receipt", {
    ...{ tenant_id: a.tenant, receipt_id, principal_kind: "user", principal_id: a.account, operation },
    ...{ request_key: receipt_id, fingerprint: Buffer.alloc(32), outcome: "committed", result: "{}" },
    ...{ committed_at: "2027-02-12T09:00:00-05:00", ...more },
  });
  return receipt_id;
}
const grantOf = async (account: string): Promise<string> =>
  (await db.admin.query("select client_grant_id from access.client_grant where account_id = $1 limit 1", [account]))
    .rows[0].client_grant_id;

describe("runs", () => {
  const NONE = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
  const tool = (name: string, input: object, now: string) =>
    callApi(
      db.app,
      ["client", operator, `mcp:${name}`],
      `api.${name}`,
      { ...write(input), input },
      { now, mode: "write" },
    );
  const slot = (source_alias: string, folder_class: string, counts: object, outcome = "completed") =>
    tool(
      "report_coverage",
      {
        ...{ source_alias, folder_class, counts: { ...NONE, ...counts }, outcome },
        trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } },
        ...{ read_at: "2027-02-12T09:05:00-05:00", interval: null },
        report: { mode: "range", start_position: null, end_position: null },
      },
      "2027-02-12T09:06:00-05:00",
    );

  it("say what a slot read, in which folder, and how many items became what", async () => {
    await slot(OUTLOOK, "inbox", { filed_record: 2, no_action: 5 }, "partial");
    await slot(CALENDAR, "calendar", { event_entry: 3, no_action: 1 }, "failed");
    const [run] = await rows<Run>("runs");
    expect(run).toMatchObject({
      ...{ domain: "personal", kind: "mail_slot", origin: "scheduled", state: "running", ended_at: null, label: null },
      slot: { date: "2027-02-12", time: "09:00", zone: "America/Toronto" },
      coverage: [
        { source_alias: CALENDAR, folder_class: "calendar", outcome: "failed" },
        { source_alias: OUTLOOK, folder_class: "inbox", outcome: "partial" },
      ],
      counts: { filed_record: 2, open_item: 0, event_entry: 3, no_action: 6 },
    });
  });

  it("count the messages of a day that came one by one", async () => {
    for (const ref of ["m-1", "m-2"])
      await tool(
        "report_coverage",
        {
          ...{ source_alias: GMAIL, folder_class: "inbox", counts: { ...NONE, open_item: 1 }, outcome: "completed" },
          ...{ trigger: { event_ref: `n-${ref}` }, read_at: "2027-02-12T10:00:00-05:00", interval: null },
          report: { mode: "message", message_ref: ref, attempt: 1 },
        },
        "2027-02-12T10:00:30-05:00",
      );
    const [run] = await rows<Run>("runs");
    expect(run).toMatchObject({ kind: "mail_event", origin: "event", slot: { date: "2027-02-12", time: null } });
    expect(run?.counts).toEqual({ filed_record: 0, open_item: 2, event_entry: 0, no_action: 0, reports: 2 });
  });

  it("show a sweep of Aidar with its files, and an inherited run with the ID and the figures that it had", async () => {
    await ran("2027-02-12T08:00:00-05:00", {
      ...{
        kind: "drive_sweep",
        origin: "aidar",
        coverage: { pages: 4, seen: 120, registered: 3, held: 1 },
        status: "partial",
      },
    });
    await ran("2027-02-11T08:00:00-05:00", {
      ...{ kind: "mail_slot", trigger: "manual", origin: "manual", legacy_instance: "earlier", legacy_id: "RUN-0007" },
      ...{
        counts: { inbox_items: 4, exceptions: 1 },
        scope: "All folders",
        rule_version: "3.4",
        next_step: "Ask again",
      },
      ...{ next_review_on: "2027-02-20", summary: "Four items" },
    });
    const [sweep, earlier] = await rows<Run>("runs");
    expect(sweep).toMatchObject({
      kind: "drive_sweep",
      origin: "scheduled",
      state: "partial",
      slot: null,
      coverage: [],
    });
    expect(sweep?.counts).toEqual({ seen: 120, registered: 3, held: 1 });
    expect(earlier).toMatchObject({
      ...{ label: "RUN-0007", origin: "manual", counts: { inbox_items: 4, exceptions: 1 }, scope: "All folders" },
      ...{ rule_version: "3.4", next_step: "Ask again", next_review_on: "2027-02-20", summary: "Four items" },
    });
  });

  it("call a run that nobody closed on its day partial, and never complete", async () => {
    const open = { ended_at: null, status: "running" };
    await ran("2027-02-11T09:00:00-05:00", { ...open, slot_local_date: "2027-02-11", slot_local_time: "09:00" });
    await ran("2027-02-12T09:00:00-05:00", { ...open, slot_local_date: "2027-02-12", slot_local_time: "09:00" });
    // A job of Aidar ends by itself, however long it takes.
    await ran("2027-02-10T09:00:00-05:00", { ...open, origin: "job", slot_local_date: "2027-02-10" });
    expect((await rows<Run>("runs")).map((run) => [run.slot?.date, run.state, run.ended_at])).toEqual([
      ["2027-02-12", "running", null],
      ["2027-02-11", "partial", null],
      ["2027-02-10", "running", null],
    ]);
  });

  it("are counted by their end state for each of the seven days up to the last one asked for", async () => {
    await ran("2027-02-12T09:00:00-05:00");
    await ran("2027-02-12T10:00:00-05:00", { status: "failed" });
    // The slot of 23:00 began to report after midnight. It is a run of its own day.
    await ran("2027-02-11T00:10:00-05:00", {
      slot_local_date: "2027-02-10",
      slot_local_time: "23:00",
      status: "partial",
    });
    await ran("2027-02-05T09:00:00-05:00");
    const { data } = await read<Run>("runs");
    expect(data.days.map((day) => day.date)).toEqual(
      ["06", "07", "08", "09", "10", "11", "12"].map((day) => `2027-02-${day}`),
    );
    const none = { running: 0, complete: 0, partial: 0, blocked: 0, failed: 0 };
    expect(data.days.at(-1)).toEqual({ date: "2027-02-12", ...none, complete: 1, failed: 1 });
    expect(data.days.at(-3)).toEqual({ date: "2027-02-10", ...none, partial: 1 });
    expect(data.days.at(-2)).toEqual({ date: "2027-02-11", ...none });
    const before = await read<Run>("runs", { until: "2027-02-10" });
    expect([before.data.days[0]?.date, before.data.days.at(-1)?.date]).toEqual(["2027-02-04", "2027-02-10"]);
    expect(before.data.rows.map((run) => run.slot?.date ?? "none")).toEqual(["2027-02-10", "none"]);
  });

  it("earn the word unattended only with three complete scheduled passes in a row", async () => {
    const on = (day: number, more = {}) => ran(`2027-02-${String(day).padStart(2, "0")}T09:00:00-05:00`, more);
    const passes = async () => (await read<Run>("runs")).data.unattended;
    await on(5);
    await on(6, { status: "partial" });
    await on(7);
    await on(8);
    expect(await passes()).toMatchObject([{ kind: "mail_slot", passes: 2, required: 3 }]);
    // Manual and synthetic ones never count, whatever their end, and a run that still goes on says nothing yet.
    await on(9, { origin: "manual", trigger: "manual" });
    await on(9, { origin: "synthetic" });
    await on(10, { origin: "manual", trigger: "manual", status: "failed" });
    await on(12, { ended_at: null, status: "running", slot_local_date: "2027-02-12" });
    expect(await passes()).toMatchObject([{ passes: 2 }]);
    await on(11);
    const [claim] = await passes();
    expect([claim?.passes, utc(claim?.last_pass_at ?? null)]).toEqual([3, "2027-02-11T14:01:00.000Z"]);
    // A day that nobody closed breaks the row as well.
    await on(11, {
      ended_at: null,
      status: "running",
      slot_local_date: "2027-02-11",
      started_at: "2027-02-11T11:00:00-05:00",
    });
    expect(await passes()).toMatchObject([{ passes: 0 }]);
  });

  it("of another person, and those of a person's health without the right to it, are not there", async () => {
    const subject = a.self;
    await ran("2027-02-12T09:00:00-05:00", { owner_account_id: a.account });
    await ran("2027-02-12T10:00:00-05:00", { health_subject_id: subject, kind: "drive_sweep", origin: "aidar" });
    await ran("2027-02-12T11:00:00-05:00");
    expect(await rows("runs")).toHaveLength(3);
    const { data } = await read<Run>("runs", {}, member);
    expect(data.rows).toHaveLength(1);
    expect(data.days.at(-1)).toMatchObject({ complete: 1 });
    expect(data.unattended).toMatchObject([{ kind: "mail_slot", passes: 1 }]);
  });
});

describe("exceptions", () => {
  it("stand with their source, the next step and the way in which they are answered", async () => {
    const plain = await failed();
    const [location, waits, refused, job] = [
      await failed({
        ...{
          kind: "unknown_location",
          object_kind: "drive_binding",
          object_id: randomUUID(),
          next_action: "review.source_folder",
        },
        ...{ owner_account_id: a.account, connection_id: null },
      }),
      await failed({
        ...{ kind: "held_message", object_kind: "event", object_id: randomUUID(), reason: "order_unknown" },
        ...{ next_action: "review.order_unknown" },
      }),
      await failed({
        ...{ kind: "refused_write", object_kind: "submit_event", reason: "conflict_key", connection_id: null },
        ...{ next_action: "review.conflict_key" },
      }),
      await failed({
        ...{
          kind: "job_failed",
          object_kind: "job",
          object_id: randomUUID(),
          reason: "rebuild",
          next_action: "review_job",
        },
        ...{ connection_id: null, source_ref: null },
      }),
    ];
    // A message without an event has no amount to choose, so its line is closed like the others.
    const held = await failed({ kind: "held_message", object_kind: "message", reason: "instance_unknown" });
    const { data } = await read<Line>("exceptions");
    expect(data.open).toBe(6);
    const line = (of: string) => data.rows.find((row) => row.id === of);
    expect(line(plain)).toMatchObject({
      ...{ row_version: 1, kind: "failed_read", object_kind: "inbox", record_id: null, source_alias: GMAIL },
      ...{ evidence: null, reason: null, state: "open", next_action: "next.read_again", answer: "close", closed: null },
    });
    expect(line(location)).toMatchObject({
      answer: "location",
      next_action: "review.source_folder",
      source_alias: null,
    });
    // The event of this line is not there any more, so nothing opens.
    expect(line(waits)).toMatchObject({ answer: "waiting_amount", reason: "order_unknown", record_id: null });
    expect(line(held)).toMatchObject({ answer: "close", object_kind: "message" });
    expect(line(refused)).toMatchObject({ answer: "close", object_kind: "submit_event", reason: "conflict_key" });
    expect(line(job)).toMatchObject({ answer: "close", reason: "rebuild", next_action: "next.review_job" });
  });

  it("come with the open ones first, then the newest, and a closed one keeps its reason", async () => {
    const at = (time: string) => ({
      first_seen: `2027-02-12T${time}:00-05:00`,
      last_seen: `2027-02-12T${time}:00-05:00`,
    });
    const old = await failed(at("08:00"));
    const late = await failed(at("12:00"));
    const gone = await failed(at("13:00"));
    const input = { expected_version: 1, reason: "filed_by_hand", note: "It is in the folder" };
    const body = { ...write(input), id: gone, ...input };
    await callApi(db.app, ["user", a.session, "rest:closeException"], "api.close_exception", body, {
      now: AT,
      mode: "write",
    });
    const later = await failed({
      ...at("14:00"),
      ...{ state: "resolved", closed_at: "2027-02-12T15:00:00-05:00", closed_reason: "completed_later" },
    });
    const { data } = await read<Line>("exceptions");
    expect([data.open, data.rows.map((row) => row.id)]).toEqual([2, [late, old, later, gone]]);
    expect(data.rows[2]).toMatchObject({
      state: "resolved",
      answer: null,
      closed: { reason: "completed_later", by_person: false },
    });
    expect(data.rows[3]?.closed).toMatchObject({
      reason: "filed_by_hand",
      by_person: true,
      note: "It is in the folder",
    });
  });

  it("keep their order from one page to the next, also where the closed ones begin", async () => {
    const closed = { state: "resolved", closed_at: AT, closed_reason: "completed_later" };
    for (let n = 0; n < 106; n++)
      await failed({ first_seen: new Date(Date.parse(AT) - n * 60_000).toISOString(), ...(n % 2 && closed) });
    const pages = [await read<Line>("exceptions")];
    for (let next = pages[0]?.next_cursor; next; next = pages.at(-1)?.next_cursor)
      pages.push(await read<Line>("exceptions", { cursor: next }));
    expect(pages.map(({ data }) => data.rows.length)).toEqual([50, 50, 6]);
    const all = pages.flatMap(({ data }) => data.rows);
    expect(new Set(all.map((row) => row.id)).size).toBe(106);
    expect(all.map((row) => row.state)).toEqual([...Array(53).fill("open"), ...Array(53).fill("resolved")]);
  });

  it("open the original only while its source is still there", async () => {
    const evidence = randomUUID();
    await put(db.admin, "source.evidence", {
      ...{ tenant_id: a.tenant, evidence_id: evidence, kind: "mail_reference", connection_id: id("SRC-A-GMAIL") },
      ...{
        message_ref: "m-9",
        message_revision: "1",
        availability: "unverified",
        observed_at: "2027-02-12T09:00:00-05:00",
      },
    });
    await failed({ kind: "held_message", object_kind: "message", evidence_id: evidence });
    expect((await rows<Line>("exceptions"))[0]?.evidence).toBe(evidence);
    await db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = $1", [evidence]);
    expect((await rows<Line>("exceptions"))[0]?.evidence).toBe(null);
  });

  it("of another person's folder or of health are not there, and a reader who may not write health is asked nothing", async () => {
    await failed({ kind: "unknown_location", object_kind: "drive_binding", owner_account_id: a.account });
    await failed({ health_subject_id: a.self });
    await failed();
    expect(await rows("exceptions")).toHaveLength(3);
    expect((await read<Line>("exceptions", {}, member)).data).toMatchObject({ open: 1, rows: [{ answer: "close" }] });
    await grantHealth(db.admin, a, b, a.self, "health.read");
    const marked = (await rows<Line>("exceptions", {}, member)).map((row) => row.answer).sort();
    expect(marked).toEqual(["close", null]);
  });
});

describe("receipts", () => {
  it("name who wrote, what kind of action it was and its result", async () => {
    const client = await grantOf(a.account);
    await kept("review_claim", { committed_at: "2027-02-12T09:00:00-05:00" });
    const at = "2027-02-12T09:01:00-05:00";
    await kept("submit_event", { principal_kind: "client", principal_id: client, outcome: "held", committed_at: at });
    await kept("choose_amount", { principal_id: b.account, committed_at: "2027-02-12T09:02:00-05:00" });
    const { client_name } = (
      await db.admin.query("select client_name from access.client_grant where client_grant_id = $1", [client])
    ).rows[0];
    expect((await rows<Receipt>("receipts")).map(({ who, operation, code }) => [who, operation, code])).toEqual([
      [{ kind: "user", name: null, self: false }, "choose_amount", "COMMITTED"],
      [{ kind: "client", name: client_name, self: true }, "submit_event", "HELD"],
      [{ kind: "user", name: null, self: true }, "review_claim", "COMMITTED"],
    ]);
    // Which assistant another person uses is theirs.
    expect((await rows<Receipt>("receipts", {}, member))[1]?.who).toEqual({ kind: "client", name: null, self: false });
  });

  it("of sign-out, clients and writers are for the person alone, and a visit to Home is none", async () => {
    for (const operation of ["logout", "setWriter", "decideConnection", "revokeClient"]) await kept(operation);
    await kept("requestClosure");
    await kept("change_settings", { result: JSON.stringify({ last_visit_at: AT }) });
    const own = (await rows<Receipt>("receipts")).map((row) => row.operation).sort();
    expect(own).toEqual(["decide_connection", "logout", "request_closure", "revoke_client", "set_writer"]);
    expect((await rows<Receipt>("receipts", {}, member)).map((row) => row.operation)).toEqual(["request_closure"]);
  });

  it("come in pages, and a cursor of another group or day is refused", async () => {
    for (let n = 0; n < 53; n++)
      await kept("submit_event", {
        committed_at: `2027-02-${n < 2 ? "11" : "12"}T09:00:${String(n).padStart(2, "0")}-05:00`,
      });
    const first = await read<Receipt>("receipts");
    const second = await read<Receipt>("receipts", { cursor: first.next_cursor });
    expect([first.data.rows.length, second.data.rows.length, second.next_cursor]).toEqual([50, 3, null]);
    expect(new Set([...first.data.rows, ...second.data.rows].map((row) => row.id)).size).toBe(53);
    expect((await read<Receipt>("receipts", { until: "2027-02-11" })).data.rows).toHaveLength(2);
    const wrong = [
      { group: "audit", cursor: first.next_cursor },
      { group: "receipts", until: "2027-02-12", cursor: first.next_cursor },
      { group: "receipts", cursor: "a1.receipts.now.0.1.x" },
      { group: "receipts", cursor: "nonsense" },
    ];
    for (const { group, ...args } of wrong) expect(await read(group, args)).toEqual({ outcome: "stale_cursor" });
  });
});

describe("audit", () => {
  it("names the action, its object by kind and the result, with a reason only when something was refused", async () => {
    await noted("submit_event", { reason_code: "created" });
    await noted("submit_event", { object_kind: "request", outcome: "denied", reason_code: "not_writer" });
    await noted("access_denied", { object_kind: "getHome", outcome: "denied", reason_code: "forbidden" });
    await noted("client_revoked", { object_kind: "client_grant", reason_code: "refresh_reused" });
    await noted("sign_in", { object_kind: "account", reason_code: "created" });
    const seen = (await rows<Audit>("audit")).map((row) => [row.action, row.object_kind, row.outcome, row.reason]);
    expect(seen.sort()).toEqual([
      ["access_denied", "request", "denied", "forbidden"],
      ["client_revoked", "client_grant", "committed", "refresh_reused"],
      ["sign_in", "account", "committed", null],
      ["submit_event", "request", "denied", "not_writer"],
    ]);
  });

  it("shows signing in, clients and refused access to the person alone", async () => {
    const client = await grantOf(a.account);
    for (const action of ["sign_in", "sign_out", "writer_set", "access_denied"])
      await noted(action, { object_kind: "account" });
    await noted("client_connected", { principal_kind: "client", object_kind: "client_grant", object_id: client });
    await noted("token_refused", {
      principal_kind: "client",
      object_kind: "client_grant",
      object_id: client,
      outcome: "denied",
    });
    // A token is renewed every hour. That says nothing new and would hide everything else.
    await noted("token_issued", { principal_kind: "client", object_kind: "client_grant", object_id: client });
    await noted("closure_requested", { object_kind: "closure_request" });
    const own = await rows<Audit>("audit");
    expect(own).toHaveLength(7);
    const connected = own.find((row) => row.action === "client_connected")?.who;
    expect(connected).toMatchObject({ kind: "client", self: true, name: expect.any(String) });
    const theirs = await rows<Audit>("audit", {}, member);
    expect(theirs.map((row) => [row.action, row.who])).toEqual([
      ["closure_requested", { kind: "user", name: null, self: false }],
    ]);
  });

  it("takes only the person and their clients for the person", async () => {
    await noted("sign_in", { object_kind: "account" });
    await noted("closure_requested", { object_kind: "closure_request", principal_kind: "job" });
    expect((await rows<Audit>("audit")).map((row) => [row.who.kind, row.who.self]).sort()).toEqual([
      ["job", false],
      ["user", true],
    ]);
  });

  it("leaves out the answer to a statement of a note that was withdrawn", async () => {
    await seedReviewDay(db.admin, a);
    await seedContacts(db.admin, a);
    await seedMeetings(db.admin, a, 1);
    await db.admin.query("delete from ops.audit_event");
    const { rows: claims } = await db.admin.query(
      "select c.claim_id, r.evidence_id from life.meeting_claim c join source.meeting_revision r using (meeting_revision_id) limit 1",
    );
    await noted("review_claim", { object_kind: "claim", object_id: claims[0].claim_id });
    expect((await rows<Audit>("audit")).map((row) => row.action)).toEqual(["review_claim"]);
    await db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = $1", [
      claims[0].evidence_id,
    ]);
    expect(await rows<Audit>("audit")).toEqual([]);
  });

  it("leaves out what refers to a source that was withdrawn (DD-O2)", async () => {
    const source = { binding: id("SRC-A-GMAIL"), message_ref: "m-renewal", revision: "1", received_at: AT };
    const quote = { amount: "1400.00", currency: "CAD" };
    const event = {
      kind: "policy_renewal",
      instance_ref: "policy-dd-o2",
      term_end: "2027-09-12",
      state: "proposed",
      quote,
    };
    const input = { schema: "aidar.event.v1", source, event };
    const args = { ...write(input), input };
    await callApi(db.app, ["client", operator, "mcp:submit_event"], "api.submit_event", args, {
      now: AT,
      mode: "write",
    });
    const shown = async () => (await rows<Audit>("audit")).map((row) => row.object_kind);
    expect(await shown()).toEqual(["event"]);
    await db.admin.query("update source.evidence set availability = 'revoked' where message_ref = 'm-renewal'");
    expect(await shown()).toEqual([]);
    expect((await db.admin.query("select 1 from ops.audit_event")).rowCount).toBe(1);

    // A second message about the same record keeps it, and a line goes with the message that it is about.
    const other = { ...input, source: { ...source, message_ref: "m-renewal-2" } };
    const next = { ...write(other), input: other };
    await callApi(db.app, ["client", operator, "mcp:submit_event"], "api.submit_event", next, {
      now: AT,
      mode: "write",
    });
    await db.admin.query("delete from ops.audit_event");
    const evidence = async (message: string) =>
      (await db.admin.query("select evidence_id from source.evidence where message_ref = $1", [message])).rows[0]
        .evidence_id as string;
    const { rows: known } = await db.admin.query(
      "select x.event_id from life.event_evidence x join source.evidence e using (evidence_id) where e.message_ref = 'm-renewal'",
    );
    await noted("event_corrected", { object_id: known[0].event_id });
    for (const message of ["m-renewal", "m-renewal-2"])
      await noted(`line_${message.slice(-1)}`, {
        object_kind: "exception",
        object_id: await failed({ evidence_id: await evidence(message) }),
      });
    expect((await rows<Audit>("audit")).map((row) => row.action).sort()).toEqual(["event_corrected", "line_2"]);
  });
});
