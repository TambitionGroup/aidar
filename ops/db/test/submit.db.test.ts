// W-02: the two writes of the slice (TA 07A, Data Design 09 "Refused writes"): one event for one renewal, whatever is
// repeated, reordered or sent at the same moment, and the closure of a line by a person.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedRenewal, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("submit");
const AT = "2027-02-12T07:00:00-05:00";
let a: Actor;
let b: Actor;
let operator: Buffer;
let reader: Buffer;
const id = (name: string) => idOf(a.tenant, name);

type Result = {
  outcome: string;
  data: {
    receipt_id: string;
    event_id: string | null;
    row_version: number | null;
    disposition: string;
    committed_at: string;
  };
};
type Input = {
  key?: string;
  binding?: string;
  message?: string;
  revision?: string;
  instance?: string;
  state?: string;
  quote?: string;
  currency?: string;
  /** When the provider received the message. Without it, one second after the submission before. */
  received?: string | null;
};
let messages = 0;
const nextReceived = () => new Date(Date.parse("2027-02-12T06:45:00-05:00") + 1000 * messages++).toISOString();
function submission(input: Input) {
  const mail = [undefined, id("SRC-A-GMAIL"), id("SRC-A-OUTLOOK")].includes(input.binding);
  const received = input.received === undefined && mail ? nextReceived() : input.received;
  const body = {
    schema: "aidar.event.v1",
    request_key: input.key ?? randomUUID(),
    source: {
      binding: input.binding ?? id("SRC-A-GMAIL"),
      message_ref: input.message ?? `m-${randomUUID()}`,
      revision: input.revision ?? "1",
      ...(received && { received_at: received }),
    },
    event: {
      ...{ kind: "policy_renewal", instance_ref: input.instance ?? "policy-ending-417", term_end: "2027-04-12" },
      state: input.state ?? "proposed",
      ...(input.quote && { quote: { amount: input.quote, currency: input.currency ?? "CAD" } }),
    },
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return { request_key: body.request_key, fingerprint, input: body };
}
const send = (args: ReturnType<typeof submission>, on = db.app, verifier = operator, kind = "client") =>
  callApi<Result>(
    on,
    [kind, verifier, kind === "client" ? "mcp:submit_event" : "rest:submitEvent"],
    "api.submit_event",
    args,
    { now: AT, mode: "write" },
  );
const submit = (input: Input) => send(submission(input));
const asPerson = (input: Input) => send(submission(input), db.app, a.session, "user");

const TABLES = ["life.event", "life.event_version", "life.event_evidence", "life.obligation", "source.source_event"];
const facts = async () => {
  const counts = TABLES.concat("report.daily_log").map((t) => `(select count(*)::int from ${t}) as "${t}"`);
  const { rows } = await db.admin.query(`select ${counts}`);
  return rows[0] as Record<string, number>;
};
const eventRow = async (instance: string) =>
  (await db.admin.query("select * from life.event where instance_ref = $1 order by created_at", [instance])).rows;
const refusals = async () =>
  (await db.admin.query("select * from ops.exception where kind = 'refused_write' order by first_seen")).rows;

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, AT);
  await seedRenewal(db.admin, places);
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
  reader = await connectClient(db.admin, a, ["aidar.context", "aidar.search"]);
});

describe("a first submission", () => {
  it("creates the event with its version, evidence, open item, log entry, audit row and receipt", async () => {
    const before = await facts();
    const args = submission({ instance: "policy-first", quote: "1200.50", message: "m-first" });
    const result = await send(args);
    expect(result).toMatchObject({ outcome: "committed", data: { row_version: 1, disposition: "created" } });
    const after = await facts();
    for (const table of Object.keys(before)) expect(after[table], table).toBe((before[table] as number) + 1);
    const event = result.data.event_id;
    const { rows } = await db.admin.query(
      `select v.change_key, v.actor_kind, v.receipt_id, o.title, o.state, o.due_on::text, x.amount::float, x.currency, x.role, l.provenance
       from life.event_version v join life.obligation o using (event_id) join life.event_evidence x using (event_id)
       join report.daily_log l on l.object_id = v.event_id where v.event_id = $1`,
      [event],
    );
    expect(rows).toEqual([
      expect.objectContaining({
        ...{ change_key: "event.created", actor_kind: "client", receipt_id: result.data.receipt_id, state: "open" },
        ...{ due_on: "2027-04-12", amount: 1200.5, currency: "CAD", role: "quote", provenance: "operator" },
      }),
    ]);
    const audit = await db.admin.query("select outcome, reason_code from ops.audit_event where object_id = $1", [
      event,
    ]);
    expect(audit.rows).toEqual([{ outcome: "committed", reason_code: "event.created" }]);
    // The receipt keeps what identifies the result, and none of what was sent.
    const receipt = await db.admin.query("select * from ops.receipt where receipt_id = $1", [result.data.receipt_id]);
    expect(receipt.rows[0].result).toEqual({ event_id: event, row_version: 1, disposition: "created" });

    expect(await send(args)).toEqual({ outcome: "replay", data: result.data });
    expect(await facts()).toEqual(after);
  });
  it("reads back over the detail", async () => {
    const { data } = await submit({ instance: "policy-read", quote: "900.00" });
    const detail = await callApi<{ data: Record<string, unknown> }>(
      db.app,
      ["client", operator, "mcp:get_event"],
      "api.get_event",
      { id: data.event_id },
      { now: AT },
    );
    expect(detail.data).toMatchObject({
      row_version: 1,
      receipt_id: data.receipt_id,
      due: "2027-04-12",
      state: "proposed",
    });
  });
});

describe("submissions at the same moment", () => {
  it.each(["one key", "two keys"])("create one event with %s", async (kind) => {
    const instance = `policy-race-${kind.replace(" ", "-")}`;
    const first = submission({ instance, message: "m-race", quote: "500.00" });
    const second = kind === "one key" ? first : submission({ instance, message: "m-race", quote: "500.00" });
    const other = await db.connect("aidar_app");
    const before = await facts();
    const results = await Promise.all([send(first), send(second, other)]);
    await other.end();
    expect(results.map((r) => (kind === "one key" ? r.outcome : r.data.disposition)).sort()).toEqual(
      kind === "one key" ? ["committed", "replay"] : ["created", "unchanged"],
    );
    expect(results[0]?.data.event_id).toBe(results[1]?.data.event_id);
    const after = await facts();
    for (const table of Object.keys(before)) expect(after[table], table).toBe((before[table] as number) + 1);
  });
});

describe("a later submission of the same renewal", () => {
  it("adds nothing when it repeats what is known", async () => {
    const before = await facts();
    const result = await submit({ binding: id("SRC-A-GD1"), message: "DOC-QUOTE", revision: "2", quote: "1460.00" });
    expect(result).toMatchObject({
      outcome: "committed",
      data: { event_id: id("EVT-RENEWAL-2027"), row_version: 3, disposition: "unchanged" },
    });
    // The seed has no open item for the event, and none of its files has a source event yet.
    const grown = { "life.obligation": 1, "source.source_event": 1 } as Record<string, number>;
    const after = await facts();
    for (const table of Object.keys(before))
      expect(after[table], table).toBe((before[table] ?? 0) + (grown[table] ?? 0));
  });
  it("adds a version for a new amount, and moves the open item with the state", async () => {
    const { data } = await submit({ instance: "policy-later", quote: "700.00" });
    const revised = await submit({ instance: "policy-later", quote: "650.00", state: "awaiting_decision" });
    expect(revised.data).toMatchObject({ event_id: data.event_id, row_version: 2, disposition: "revised" });
    const { rows } = await db.admin.query("select state, row_version from life.obligation where event_id = $1", [
      data.event_id,
    ]);
    expect(rows).toEqual([{ state: "pending_approval", row_version: 2 }]);
    // An older message that arrives late does not take the decision back.
    const late = await submit({ instance: "policy-later", state: "proposed" });
    expect(late.data).toMatchObject({ row_version: 2, disposition: "unchanged" });
    expect((await eventRow("policy-later"))[0].state).toBe("awaiting_decision");
  });
  it("does not let an older revision of a file replace the newer one", async () => {
    const file = { instance: "policy-order", binding: id("SRC-A-GD1"), message: "DOC-QUOTE" };
    await submit({ ...file, revision: "2", quote: "1460.00" });
    const older = await submit({ ...file, revision: "1", quote: "1495.00" });
    expect(older.data).toMatchObject({ row_version: 1, disposition: "unchanged" });
    const detail = await callApi<{ data: { comparison: { lines: { amount: string; current: boolean }[] }[] } }>(
      db.app,
      ["client", operator, "mcp:get_event"],
      "api.get_event",
      { id: older.data.event_id },
      { now: AT },
    );
    expect(detail.data.comparison[0]?.lines.filter((l) => l.current).map((l) => l.amount)).toEqual(["1460.00"]);
  });
  const quotes = async (event: string | null) => {
    const { rows } = await db.admin.query(
      "select amount::float from life.event_evidence where event_id = $1 and role = 'quote' order by revision_no",
      [event],
    );
    const { data } = await callApi<{ data: { comparison: { lines: { amount: string; current: boolean }[] }[] } }>(
      db.app,
      ["client", operator, "mcp:get_event"],
      "api.get_event",
      { id: event },
      { now: AT },
    );
    const current = data.comparison[0]?.lines.filter((line) => line.current).map((line) => line.amount);
    return { current, all: rows.map(({ amount }) => amount) };
  };
  const [EARLY, MIDDLE, LATE] = ["10", "11", "12"].map((day) => `2027-02-${day}T06:00:00-05:00`) as [
    string,
    string,
    string,
  ];
  it("does not let an older message that is processed late replace the newer quote", async () => {
    const instance = "policy-late-mail";
    await submit({ instance, quote: "1460.00", received: LATE });
    const { data } = await submit({ instance, quote: "1495.00", received: MIDDLE });
    expect(data).toMatchObject({ row_version: 1, disposition: "unchanged" });
    expect(await quotes(data.event_id)).toEqual({ current: ["1460.00"], all: [1460] });
    // Both messages stay as evidence, each with what it says.
    const { rows } = await db.admin.query(
      "select role, amount::float from life.event_evidence where event_id = $1 order by amount",
      [data.event_id],
    );
    expect(rows).toEqual([
      { role: "quote", amount: 1460 },
      { role: "support", amount: 1495 },
    ]);
  });
  it("counts a later message with the same amount as the newest word", async () => {
    const instance = "policy-repeated";
    await submit({ instance, quote: "1460.00", received: EARLY });
    await submit({ instance, quote: "1460.00", received: LATE });
    const { data } = await submit({ instance, quote: "1495.00", received: MIDDLE });
    expect((await quotes(data.event_id)).current).toEqual(["1460.00"]);
  });
  it("orders a message and a file by the moment at which Aidar saw the file, and not by the time of the file", async () => {
    const file = { instance: "policy-mixed", binding: id("SRC-A-GD1"), message: "DOC-QUOTE", revision: "2" };
    // The provider says that it was saved on 12 February at 06:40.
    const seen = "update source.evidence set observed_at = '2027-02-12T06:42:00-05:00' where evidence_id = $1";
    await db.admin.query(seen, [id("evidence/DOC-QUOTE/2")]);
    await submit({ ...file, quote: "1460.00" });
    const before = await submit({ instance: file.instance, quote: "1495.00", received: "2027-02-12T06:41:00-05:00" });
    expect(before.data).toMatchObject({ disposition: "held", reason: "order_unknown" });
    expect((await quotes(before.data.event_id as string)).current).toEqual(["1460.00"]);
    const after = await submit({ instance: file.instance, quote: "1440.00", received: "2027-02-12T06:43:00-05:00" });
    expect(after.data).toMatchObject({ disposition: "revised" });
    expect((await quotes(after.data.event_id as string)).current).toEqual(["1440.00"]);
  });
  it.each([
    ["the new message gives no time", LATE, null],
    ["the earlier message gave no time", null, LATE],
    ["both give the same time", LATE, LATE],
  ])("holds another amount when the order is not known: %s", async (name, first, second) => {
    const instance = `policy-order-${name.replaceAll(" ", "-")}`;
    const { data } = await submit({ instance, quote: "1460.00", received: first });
    expect(await submit({ instance, quote: "1495.00", received: second })).toMatchObject({
      ...{ outcome: "held", data: { event_id: data.event_id, row_version: 1 } },
    });
    expect(await quotes(data.event_id)).toEqual({ current: ["1460.00"], all: [1460] });
    // The same amount changes nothing, so its order does not matter.
    expect((await submit({ instance, quote: "1460.00", received: second })).data.disposition).toBe("unchanged");
  });
  it("takes the time of a message that was first sent without it, and keeps a time once given", async () => {
    const [instance, first, second] = ["policy-order-later-time", `m-${randomUUID()}`, `m-${randomUUID()}`];
    const { data } = await submit({ instance, quote: "1460.00", message: first, received: null });
    const change = { instance, quote: "1495.00", message: second };
    expect((await submit({ ...change, received: null })).outcome).toBe("held");
    expect((await submit({ ...change, received: LATE })).outcome).toBe("held"); // the first message still has none
    await submit({ instance, quote: "1460.00", message: first, received: EARLY });
    expect((await submit(change)).data.disposition).toBe("revised");
    await submit({ instance, quote: "1460.00", message: first, received: MIDDLE });
    const times = "select source_at from source.evidence where message_ref = any($1) order by source_at";
    const { rows } = await db.admin.query(times, [[first, second]]);
    expect(rows.map((row) => row.source_at)).toEqual([new Date(EARLY), new Date(LATE)]);
    expect(await quotes(data.event_id)).toMatchObject({ current: ["1495.00"] });
  });
  it("refuses a time in the future, and one for a file, whose time Aidar knows itself", async () => {
    const before = await facts();
    const issue = (reason: string) => ({ outcome: "invalid", issues: [{ path: ["source", "received_at"], reason }] });
    expect(await submit({ instance: "policy-future", received: "2027-02-12T07:06:00-05:00" })).toEqual(
      issue("issue.out_of_range"),
    );
    const file = { binding: id("SRC-A-GD1"), message: "DOC-QUOTE", revision: "2", received: LATE };
    expect(await submit({ instance: "policy-file-time", ...file })).toEqual(issue("issue.not_allowed"));
    expect(await facts()).toEqual(before);
  });
  it("keeps a quote in another currency apart", async () => {
    await submit({ instance: "policy-money", quote: "700.00" });
    const { data } = await submit({ instance: "policy-money", quote: "520.00", currency: "USD" });
    expect(data).toMatchObject({ row_version: 2, disposition: "revised" });
    const { rows } = await db.admin.query(
      "select currency, amount::float from life.event_evidence where event_id = $1 order by 1",
      [data.event_id],
    );
    expect(rows.map((r) => `${r.amount} ${r.currency}`)).toEqual(["700 CAD", "520 USD"]);
  });
  it("does not open a second item after the first one was closed", async () => {
    const { data } = await submit({ instance: "policy-closed", quote: "300.00" });
    await db.admin.query("update life.obligation set state = 'done' where event_id = $1", [data.event_id]);
    await submit({ instance: "policy-closed", quote: "310.00" });
    const { rows } = await db.admin.query("select state from life.obligation where event_id = $1", [data.event_id]);
    expect(rows).toEqual([{ state: "done" }]);
  });
});

describe("a held submission", () => {
  const CORRECTED = "update life.event_version set change_key = 'event.corrected' where event_id = $1";
  it.each([
    ["two renewals fit", "insert", "several_matches"],
    ["the renewal is decided", "update life.event set state = 'confirmed' where event_id = $1", "decided"],
    ["a person corrected it", CORRECTED, "corrected_by_person"],
  ])("changes nothing but the list of what waits when %s", async (name, change, reason) => {
    const instance = `policy-held-${name.replaceAll(" ", "-")}`;
    const { data } = await submit({ instance, quote: "400.00" });
    if (change === "insert")
      await put(db.admin, "life.event", {
        ...{
          tenant_id: a.tenant,
          event_id: randomUUID(),
          domain: "personal",
          kind: "policy_renewal",
          issuer: "Another",
        },
        ...{ instance_ref: instance, term_end: "2027-04-12", state: "proposed" },
      });
    else await db.admin.query(change, [data.event_id]);
    const before = await facts();
    const args = submission({ instance, quote: "410.00", state: "awaiting_decision" });
    const held = await send(args);
    expect(held).toMatchObject({ outcome: "held", data: { disposition: "held", reason } });
    expect(await send(args)).toEqual({ outcome: "replay", data: held.data });
    // An amount waits at the renewal that it belongs to. With two renewals Aidar does not know which one.
    const waits = reason === "several_matches" ? 0 : 1;
    expect(await facts()).toEqual({
      ...before,
      "life.event_evidence": (before["life.event_evidence"] ?? 0) + waits,
    });
    // The line belongs to the message, and not to the attempt.
    expect((await refusals()).filter((r) => r.source_ref === args.request_key)).toEqual([]);
    const { rows } = await db.admin.query(
      "select object_kind, reason, state from ops.exception where kind = 'held_message' and source_ref = $1",
      [args.input.source.message_ref],
    );
    expect(rows).toEqual([{ object_kind: waits === 1 ? "event" : "message", reason, state: "open" }]);
  });
  it("holds the same message with another amount", async () => {
    const same = { instance: "policy-two-amounts", message: "m-two-amounts" };
    await submit({ ...same, quote: "400.00" });
    expect((await submit({ ...same, quote: "404.00" })).outcome).toBe("held");
  });
});

describe("a refused submission", () => {
  it("keeps the first result when a key comes back with other content, and leaves one line however often", async () => {
    const key = randomUUID();
    const first = await submit({ key, instance: "policy-key", quote: "100.00" });
    const before = await facts();
    const other = { key, instance: "policy-key-other", quote: "999.00" };
    expect(await submit(other)).toEqual({ outcome: "conflict_key" });
    expect(await submit(other)).toEqual({ outcome: "conflict_key" });
    expect(await facts()).toEqual(before);
    expect((await eventRow("policy-key"))[0].event_id).toBe(first.data.event_id);
    const lines = () => refusals().then((all) => all.filter((r) => r.source_ref === key));
    expect(await lines()).toEqual([
      expect.objectContaining({ object_kind: "submit_event", state: "open", next_action: "review.conflict_key" }),
    ]);
    const attempts = await db.admin.query(
      "select count(*)::int as n from ops.audit_event where action = 'submit_event' and reason_code = 'conflict_key'",
    );
    expect(attempts.rows[0].n).toBe(2);
    // The same renewal under a key of its own settles the line.
    await submit({ instance: "policy-key-other", quote: "999.00" });
    expect(await lines()).toEqual([expect.objectContaining({ state: "resolved", closed_reason: "committed_later" })]);
  });
  it("tells a person at once and leaves no line for it", async () => {
    const key = randomUUID();
    await asPerson({ key, instance: "policy-person" });
    expect(await asPerson({ key, instance: "policy-person-other" })).toEqual({ outcome: "conflict_key" });
    expect((await refusals()).filter((r) => r.source_ref === key)).toEqual([]);
  });
  it("tests the source before anything else", async () => {
    const before = await facts();
    expect(await submit({ binding: idOf(b.tenant, "SRC-B-OD1") })).toEqual({ outcome: "not_found" });
    expect(await submit({ binding: "nonsense" })).toEqual({ outcome: "not_found" });
    expect(await submit({ binding: id("SRC-A-GD1"), message: "DOC-UNKNOWN" })).toEqual({ outcome: "not_found" });
    expect(await submit({ binding: id("SRC-A-CAL") })).toMatchObject({ outcome: "invalid" });
    await db.admin.query("update source.connection set state = 'paused' where connection_id = $1", [
      id("SRC-A-OUTLOOK"),
    ]);
    expect(await submit({ binding: id("SRC-A-OUTLOOK") })).toEqual({ outcome: "denied" });
    expect(await facts()).toEqual(before);
  });
  it("needs the write scope", async () => {
    const before = await facts();
    await expect(send(submission({ instance: "policy-reader" }), db.app, reader)).rejects.toMatchObject({
      code: "42501",
    });
    expect(await facts()).toEqual(before);
  });
});

describe("closing a line", () => {
  const close = (exception: string, input: Record<string, unknown> = {}, who: Actor = a) =>
    callApi<Record<string, unknown>>(
      db.app,
      ["user", who.session, "rest:closeException"],
      "api.close_exception",
      {
        ...{ request_key: randomUUID(), fingerprint: "00".repeat(32), id: exception },
        ...{ expected_version: 1, reason: "handled_elsewhere", ...input },
      },
      { now: AT, mode: "write" },
    );
  const line = async (owner: string | null = a.account) => {
    const exception = randomUUID();
    await put(db.admin, "ops.exception", {
      ...{ tenant_id: a.tenant, exception_id: exception, kind: "failed_read", object_kind: "message" },
      owner_account_id: owner,
    });
    return exception;
  };
  it("records who closed it and why, once", async () => {
    const exception = await line();
    const request_key = randomUUID();
    const first = await close(exception, { request_key, note: "Seen in the mailbox" });
    expect(first).toMatchObject({
      outcome: "committed",
      data: { exception_id: exception, row_version: 2, disposition: "closed" },
    });
    expect(await close(exception, { request_key })).toEqual({ ...first, outcome: "replay" });
    const { rows } = await db.admin.query("select * from ops.exception where exception_id = $1", [exception]);
    expect(rows[0]).toMatchObject({
      ...{
        state: "resolved",
        closed_by: a.account,
        closed_reason: "handled_elsewhere",
        closed_note: "Seen in the mailbox",
      },
    });
  });
  it("refuses an old version, also of a closed line, and hides the lines of others", async () => {
    const exception = await line();
    const stale = (row_version: number, state: string, reason: string | null) => ({
      ...{ outcome: "stale_version", current: { row_version, fields: { state, reason, note: null } } },
    });
    expect(await close(exception, { expected_version: 7 })).toEqual(stale(1, "open", null));
    await close(exception);
    expect(await close(exception)).toEqual(stale(2, "resolved", "handled_elsewhere"));
    const other = (db.seed.actors["U-A2"] as Actor).account;
    for (const [target, who] of [
      [await line(other), a],
      [await line(), b],
      [randomUUID(), a],
      ["nonsense", a],
    ] as const)
      expect(await close(target, {}, who)).toEqual({ outcome: "not_found" });
  });
});
