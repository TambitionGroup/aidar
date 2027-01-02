// PA-04: an amount that waits for a person (Data Design 09). Which amount stands, why a submission is held, the line that
// asks the person, and the two answers.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedDocument, seedSources } from "./slice-seed.ts";
import { type Answer, callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("amounts");
const AT = "2027-02-12T07:00:00-05:00";
/** An instant so many minutes after AT. */
const at = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();
let a: Actor;
let b: Actor;
let operator: Buffer;
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, AT);
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});

type Waiting = {
  evidence: string;
  amount: string;
  reason: string;
  choices: string[];
  received_at: string | null;
  first_seen: string;
  others: { evidence: string; amount: string; current: boolean; received_at: string | null }[];
};
type Detail = {
  row_version: number;
  state: string;
  comparison: {
    currency: string;
    lines: { kind: string; amount: string; current: boolean; evidence: string }[];
    difference: unknown;
    waiting: Waiting[];
  }[];
  evidence: { id: string }[];
  history: { change: { key: string } }[];
};
type Sent = Omit<Answer, "data"> & {
  data: {
    event_id: string;
    row_version: number;
    disposition: string;
    receipt_id: string;
    reason?: string;
    resend?: string | null;
  };
};
type Message = {
  message?: string;
  received?: number | null | undefined;
  state?: string;
  currency?: string;
  binding?: string;
};

/** One renewal of its own for a test. Minutes are counted from AT. */
function renewal(instance = `policy-${randomUUID()}`) {
  let clock = 0;
  const reads = new Map<string, number>();
  const call = <T>(route: string, name: string, args: object, mode: "read" | "write" = "write", who = a.session) =>
    callApi<T>(
      db.app,
      [route.startsWith("mcp:") ? "client" : "user", route.startsWith("mcp:") ? operator : who, route],
      name,
      args,
      { now: at(clock), mode },
    );
  const write = (body: object) => ({
    request_key: randomUUID(),
    fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
  });
  const self = {
    instance,
    event: "",
    /** The moment of the next calls. */
    at: (minutes: number) => {
      clock = minutes;
      return self;
    },
    send: async (amount: string | null, more: Message = {}): Promise<Sent> => {
      const { message = `m-${randomUUID()}`, received, state = "proposed", currency = "CAD", binding } = more;
      // Each reading of one message has the next number, as an operator counts them.
      reads.set(message, (reads.get(message) ?? 0) + 1);
      const input = {
        schema: "aidar.event.v1",
        source: {
          ...{ binding: binding ?? idOf(a.tenant, "SRC-A-GMAIL") },
          ...{ message_ref: message, revision: String(reads.get(message)) },
          ...(typeof received === "number" && { received_at: at(received) }),
        },
        event: {
          ...{ kind: "policy_renewal", instance_ref: instance, term_end: "2027-04-12", state },
          ...(amount && { quote: { amount, currency } }),
        },
      };
      const sent = await call<Sent>("mcp:submit_event", "api.submit_event", { ...write(input), input });
      if (sent.data?.event_id) self.event = sent.data.event_id;
      return sent;
    },
    /** A revision of a file that the sweep of the drive found at that moment. */
    file: async (file: string, revision: number, amount: string): Promise<Sent> => {
      const name = `${instance}-${file}`;
      const revisions = [{ rev: revision, modified: at(clock) }];
      await seedDocument(
        db.admin,
        a,
        { id: name, source: "SRC-A-GD1", kind: "drive_file", folder: "Insurance", revisions } as never,
        null,
        at(clock),
      );
      const input = {
        schema: "aidar.event.v1",
        source: { binding: idOf(a.tenant, "SRC-A-GD1"), message_ref: name, revision: String(revision) },
        event: {
          ...{ kind: "policy_renewal", instance_ref: instance, term_end: "2027-04-12", state: "proposed" },
          quote: { amount, currency: "CAD" },
        },
      };
      const sent = await call<Sent>("mcp:submit_event", "api.submit_event", { ...write(input), input });
      if (sent.data?.event_id) self.event = sent.data.event_id;
      return sent;
    },
    detail: async () =>
      (await call<{ data: Detail }>("rest:getEvent", "api.get_event", { id: self.event }, "read")).data,
    /** What stands now, and what waits, in one currency. */
    state: async (currency = "CAD") => {
      const row = (await self.detail()).comparison.find((c) => c.currency === currency);
      return {
        stands: (row?.lines ?? []).filter((l) => l.kind === "quote" && l.current).map((l) => l.amount),
        waits: (row?.waiting ?? []).map((w) => `${w.amount} ${w.reason}`),
      };
    },
    waiting: async () => (await self.detail()).comparison.flatMap((c) => c.waiting),
    choose: async (evidence: string, answer: string, version?: number, who = a.session) =>
      call<Answer>(
        "rest:chooseAmount",
        "api.choose_amount",
        {
          ...write({ evidence, answer }),
          id: self.event,
          input: { evidence, answer, expected_version: version ?? (await self.detail()).row_version },
        },
        "write",
        who,
      ),
    lines: async (message: string | null = null) =>
      (
        await db.admin.query(
          `select e.exception_id, e.kind, e.object_kind, e.object_id, e.reason, e.state, e.closed_reason, e.closed_by from ops.exception e
           where e.object_id = $1 or e.source_ref = $2
             or e.evidence_id in (select evidence_id from life.event_evidence where event_id = $1)
           order by e.first_seen, e.exception_id`,
          [self.event, message],
        )
      ).rows,
    evidenceOf: async (message: string) =>
      (await db.admin.query("select evidence_id from source.evidence where message_ref = $1", [message])).rows[0]
        ?.evidence_id as string,
  };
  return self;
}
const open = (lines: { state: string }[]) => lines.filter((line) => line.state === "open");

describe("the time of the source decides", () => {
  it("takes a mail that is later than every other message with another amount", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    expect((await r.send("110.00", { received: -30 })).data).toMatchObject({ disposition: "revised", row_version: 2 });
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
  });
  it("keeps a mail as support that is older than a mail with the current amount", async () => {
    const r = renewal();
    await r.send("110.00", { received: -30 });
    expect((await r.send("100.00", { received: -60 })).data).toMatchObject({ disposition: "unchanged" });
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
    expect(await r.lines()).toEqual([]);
  });
  it("gives the same amount in every order of three mails", async () => {
    const mails = [
      ["100.00", -90],
      ["110.00", -60],
      ["105.00", -30],
    ] as const;
    for (const order of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const r = renewal();
      for (const index of order) await r.send(mails[index]?.[0] as string, { received: mails[index]?.[1] });
      expect(await r.state(), order.join()).toEqual({ stands: ["105.00"], waits: [] });
    }
  });
  it("keeps the same amount as support from every source, also without a time", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    expect((await r.send("100.00")).data.disposition).toBe("unchanged");
    expect((await r.file("F", 1, "100.00")).data.disposition).toBe("unchanged");
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: [] });
  });
  it.each([
    ["a mail without its time", "100.00", -60, null],
    ["a mail after one without its time, which Aidar stored later", "100.00", null, -5],
    ["a mail of the same second", "100.00", -60, -60],
  ])("lets %s wait", async (_, first, earlier, later) => {
    const r = renewal();
    await r.send(first, { received: earlier });
    expect(await r.send("110.00", { received: later })).toMatchObject({
      outcome: "held",
      data: { disposition: "held", reason: "order_unknown", row_version: 1 },
    });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
  });
  it("takes a mail that came after Aidar stored the file and the mail without a time", async () => {
    const r = renewal().at(0);
    await r.send("100.00", { received: null });
    r.at(10);
    expect((await r.file("F", 1, "100.00")).data.disposition).toBe("unchanged");
    r.at(60);
    expect((await r.send("105.00", { received: 10 })).data.reason).toBe("order_unknown"); // not later than the file
    expect((await r.send("110.00", { received: 11 })).data.disposition).toBe("revised");
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: ["105.00 order_unknown"] });
  });
  it("gives a file no time of its own: with another amount it waits beside a mail", async () => {
    const r = renewal().at(0);
    await r.send("100.00", { received: -60 });
    r.at(30);
    expect((await r.file("F", 1, "110.00")).data).toMatchObject({ reason: "order_unknown", resend: null });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
  });
  it("follows the revisions of one file while nothing else named an amount", async () => {
    const r = renewal().at(0);
    await r.file("F", 1, "100.00");
    r.at(10);
    expect((await r.file("F", 3, "110.00")).data.disposition).toBe("revised");
    r.at(20);
    expect((await r.file("F", 2, "105.00")).data.disposition).toBe("unchanged"); // read late, and older
    expect((await r.file("G", 1, "120.00")).data.reason).toBe("order_unknown"); // another file
    await r.send("110.00", { received: -5 });
    r.at(30);
    expect((await r.file("F", 4, "115.00")).data.reason).toBe("order_unknown"); // a mail named an amount too
    expect(await r.state()).toEqual({
      stands: ["110.00"],
      waits: ["120.00 order_unknown", "115.00 order_unknown"],
    });
  });
  it("compares in one currency only", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    expect((await r.send("80.00", { received: null, currency: "USD" })).data.disposition).toBe("revised");
    await r.send("85.00", { received: null, currency: "USD" });
    expect(await r.state("CAD")).toEqual({ stands: ["100.00"], waits: [] });
    expect(await r.state("USD")).toEqual({ stands: ["80.00"], waits: ["85.00 order_unknown"] });
  });
  it("leaves an amount that waits out of the order of the messages that follow", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await r.send("120.00", { received: null });
    expect((await r.send("110.00", { received: -30 })).data.disposition).toBe("revised");
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: ["120.00 order_unknown"] });
  });
  it("keeps the amount of a message that was read first without one", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("110.00", { received: -30 });
    await r.send(null, { message, received: -60 });
    await r.send("100.00", { message, received: -60 });
    const { rows } = await db.admin.query(
      "select role, amount::float from life.event_evidence where event_id = $1 order by amount",
      [r.event],
    );
    expect(rows).toEqual([
      { role: "support", amount: 100 },
      { role: "quote", amount: 110 },
      { role: "notice", amount: null },
    ]);
  });
});

describe("a submission that is held", () => {
  /** What a submission may leave behind when it is held. */
  const facts = async (event: string) =>
    (
      await db.admin.query(
        `select (select count(*)::int from life.event_version where event_id = $1) as versions,
           (select count(*)::int from life.event_evidence where event_id = $1 and role <> 'waiting') as known,
           (select count(*)::int from life.event_evidence where event_id = $1 and role = 'waiting') as waiting,
           (select count(*)::int from report.daily_log where object_id = $1) as entries,
           (select count(*)::int from ops.exception where kind = 'refused_write') as refused`,
        [event],
      )
    ).rows[0];

  it("names the reason and asks for the time once, when only the time is missing", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    const before = await facts(r.event);
    const held = await r.send("110.00", { message });
    expect(held).toMatchObject({
      outcome: "held",
      data: { event_id: r.event, reason: "order_unknown", resend: "with_received_at" },
    });
    expect(await facts(r.event)).toEqual({ ...before, waiting: 1 });
    expect(await r.lines()).toEqual([
      expect.objectContaining({
        ...{ kind: "held_message", object_kind: "event", object_id: r.event, reason: "order_unknown", state: "open" },
      }),
    ]);
    // The one repeated submission settles it and closes the line.
    const again = await r.send("110.00", { message, received: -30 });
    expect(again).toMatchObject({ outcome: "committed", data: { disposition: "revised", row_version: 2 } });
    expect(again.data).not.toHaveProperty("reason");
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
    expect(await r.lines()).toEqual([expect.objectContaining({ state: "resolved", closed_reason: "settled" })]);
  });
  it("is settled as support when the time shows that the message is older", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("90.00", { message });
    expect((await r.send("90.00", { message, received: -90 })).data.disposition).toBe("unchanged");
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: [] });
    expect(open(await r.lines())).toEqual([]);
  });
  it("does not ask for a time that Aidar has, and keeps one row and one line however often it is sent", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: null });
    for (const received of [-30, undefined, -30])
      expect((await r.send("110.00", { message, received })).data).toMatchObject({
        ...{ reason: "order_unknown", resend: null },
      });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
    expect(await r.lines()).toHaveLength(1);
  });
  it("is not settled by another message, also not by a later one with the same amount", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { received: null });
    expect((await r.send("110.00", { received: -30 })).data.disposition).toBe("revised");
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: ["110.00 order_unknown"] });
    expect(open(await r.lines())).toHaveLength(1);
  });
  it("asks when one message is read a second time with another amount", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { message, received: -60 });
    expect((await r.send("104.00", { message, received: -60 })).data).toMatchObject({
      ...{ reason: "other_amount_in_message", resend: null },
    });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["104.00 other_amount_in_message"] });
    // The amount that the message is known with says nothing new. The question stays.
    expect((await r.send("100.00", { message })).data.disposition).toBe("unchanged");
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["104.00 other_amount_in_message"] });
    // A third reading takes the place of the second one.
    await r.send("106.00", { message });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["106.00 other_amount_in_message"] });
    expect(await r.lines()).toHaveLength(1);
  });
  it("adds nothing when a message that waits is read again with the amount that stands", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message });
    const before = await facts(r.event);
    expect((await r.send("100.00", { message })).data.disposition).toBe("unchanged");
    expect(await facts(r.event)).toEqual(before);
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
  });
  it("gives the present reason when the same message is sent again after the decision", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message });
    await db.admin.query("update life.event set state = 'confirmed' where event_id = $1", [r.event]);
    expect((await r.send("110.00", { message })).data).toMatchObject({ reason: "decided", resend: null });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 decided"] });
    expect(open(await r.lines())).toHaveLength(1);
  });
  it("asks also when the amount that waits is read again with another one", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message });
    expect((await r.send("112.00", { message, received: -30 })).data).toMatchObject({
      ...{ reason: "other_amount_in_message", resend: null },
    });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["112.00 other_amount_in_message"] });
  });
  it.each([
    ["decided", "update life.event set state = 'confirmed' where event_id = $1", ["keep"]],
    [
      "corrected_by_person",
      "update life.event_version set change_key = 'event.corrected' where event_id = $1",
      ["use", "keep"],
    ],
  ])("gives the reason %s before the order of the messages", async (reason, change, choices) => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await db.admin.query(change, [r.event]);
    const before = await facts(r.event);
    expect((await r.send("110.00", { received: -30, state: "awaiting_decision" })).data).toMatchObject({
      ...{ reason, resend: null, row_version: 1 },
    });
    expect(await facts(r.event)).toEqual({ ...before, waiting: 1 });
    expect((await r.waiting()).map((w) => [w.reason, w.choices])).toEqual([[reason, choices]]);
  });
  it("leaves a line that a person can close when it names no amount of its own", async () => {
    for (const amount of [null, "100.00"]) {
      const r = renewal();
      await r.send("100.00", { received: -60 });
      await db.admin.query("update life.event set state = 'confirmed' where event_id = $1", [r.event]);
      expect((await r.send(amount, { received: -30 })).data.reason).toBe("decided");
      expect(await r.waiting()).toEqual([]);
      expect(await r.lines()).toEqual([
        expect.objectContaining({ kind: "held_message", object_kind: "message", object_id: r.event, state: "open" }),
      ]);
    }
  });
  it("puts the question about the amount in the place of that line when the message is read again", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await db.admin.query("update life.event set state = 'confirmed' where event_id = $1", [r.event]);
    await r.send(null, { message, received: -30 });
    r.at(5);
    expect((await r.send("110.00", { message, received: -30 })).data.reason).toBe("decided");
    expect((await r.lines()).map((l) => [l.object_kind, l.state, l.closed_reason])).toEqual([
      ["message", "resolved", "replaced"],
      ["event", "open", null],
    ]);
  });
  it("asks nobody about a message that Aidar knew before the decision", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { message, received: -60 });
    await db.admin.query("update life.event set state = 'confirmed' where event_id = $1", [r.event]);
    expect((await r.send("100.00", { message, state: "awaiting_decision" })).data).toMatchObject({
      ...{ disposition: "unchanged", row_version: 1 },
    });
    expect((await r.detail()).state).toBe("confirmed");
    expect(await r.lines()).toEqual([]);
  });
  it("names the source alone when several renewals fit", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await put(db.admin, "life.event", {
      ...{ tenant_id: a.tenant, event_id: randomUUID(), domain: "personal", kind: "policy_renewal" },
      ...{ issuer: "Another", instance_ref: r.instance, term_end: "2027-04-12", state: "proposed" },
    });
    const message = `m-${randomUUID()}`;
    expect(await r.send("110.00", { message, received: -30 })).toMatchObject({
      outcome: "held",
      data: { event_id: null, row_version: null, reason: "several_matches", resend: null },
    });
    const { rows } = await db.admin.query(
      "select kind, object_kind, object_id, reason, source_ref, evidence_id from ops.exception where source_ref = $1",
      [message],
    );
    expect(rows).toEqual([
      {
        ...{ kind: "held_message", object_kind: "message", object_id: null, reason: "several_matches" },
        ...{ source_ref: message, evidence_id: await r.evidenceOf(message) },
      },
    ]);
  });
  it("asks about each renewal that one message names, and ends each question for itself", async () => {
    const [car, home, message] = [renewal(), renewal(), `m-${randomUUID()}`];
    for (const r of [car, home]) {
      await r.send("100.00", { received: -60 });
      await r.send("110.00", { message });
    }
    const lines = async () => {
      const sql = "select object_id, state, closed_reason from ops.exception where source_ref = $1 order by first_seen";
      const { rows } = await db.admin.query(sql, [message]);
      return Object.fromEntries(rows.map((row) => [row.object_id === car.event ? "car" : "home", row.state]));
    };
    expect(await lines()).toEqual({ car: "open", home: "open" });
    await car.choose((await car.waiting())[0]?.evidence as string, "use");
    expect(await lines()).toEqual({ car: "resolved", home: "open" });
    expect(await home.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
    // Nobody chose about the home. Its own time settles it there.
    await home.send("110.00", { message, received: -5 });
    expect(await lines()).toEqual({ car: "resolved", home: "resolved" });
    expect(await home.state()).toEqual({ stands: ["110.00"], waits: [] });
  });
  it("leaves an audit row only when the source of the message was withdrawn", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { message, received: -60 });
    await db.admin.query("update source.evidence set availability = 'suppressed' where message_ref = $1", [message]);
    expect((await r.send("110.00", { message })).data).toMatchObject({ reason: "source_unavailable", resend: null });
    expect(await r.lines()).toEqual([]);
    const { rows } = await db.admin.query(
      "select outcome, reason_code from ops.audit_event where object_id = $1 order by occurred_at desc, audit_id limit 5",
      [r.event],
    );
    expect(rows).toContainEqual({ outcome: "held", reason_code: "source_unavailable" });
  });
});

describe("the answer of a person", () => {
  const waitingOne = async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { received: null });
    return { r, evidence: (await r.waiting())[0]?.evidence as string };
  };
  it("sees both amounts with their sources and times, and every other message that names one", async () => {
    const { r, evidence } = await waitingOne();
    await r.send("90.00", { received: -90 });
    expect(await r.waiting()).toEqual([
      {
        ...{ evidence, source_alias: expect.any(String), name: null, received_at: null, amount: "110.00" },
        first_seen: expect.any(String),
        ...{ reason: "order_unknown", choices: ["use", "keep"] },
        others: [
          expect.objectContaining({ amount: "100.00", current: true, received_at: expect.any(String) }),
          expect.objectContaining({ amount: "90.00", current: false }),
        ],
      },
    ]);
  });
  it("use makes the amount the current one, with a version, one log entry, the receipt and a closed line", async () => {
    const { r, evidence } = await waitingOne();
    const entries = async () =>
      (
        await db.admin.query(
          "select change_type, material_revision, provenance, actor from report.daily_log where object_id = $1 order by 2",
          [r.event],
        )
      ).rows.slice(1);
    const answer = await r.choose(evidence, "use");
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { event_id: r.event, row_version: 2, disposition: "used", current: { amount: "110.00", currency: "CAD" } },
    });
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
    expect(await entries()).toEqual([
      { change_type: "event.amount_used", material_revision: 2, provenance: "user", actor: a.account },
    ]);
    expect((await r.detail()).history[0]).toMatchObject({ change: { key: "event.amount_used" } });
    expect(await r.lines()).toEqual([
      expect.objectContaining({ state: "resolved", closed_reason: "used", closed_by: a.account }),
    ]);
    const { rows } = await db.admin.query(
      "select role, decided_by, decided_at from life.event_evidence where event_id = $1 and evidence_id = $2 order by role",
      [r.event, evidence],
    );
    // What waited stays as it was written. The answer is a row of its own.
    expect(rows).toEqual([
      { role: "quote", decided_by: a.account, decided_at: new Date(AT) },
      { role: "waiting", decided_by: null, decided_at: null },
    ]);
    expect(await r.choose(evidence, "keep")).toEqual({
      outcome: "invalid",
      issues: [{ path: ["evidence"], reason: "issue.not_waiting" }],
    });
  });
  it("keep leaves the current amount, and is a version too", async () => {
    const { r, evidence } = await waitingOne();
    expect(await r.choose(evidence, "keep")).toMatchObject({
      data: { row_version: 2, disposition: "kept", current: { amount: "100.00" } },
    });
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: [] });
    expect((await r.detail()).history[0]).toMatchObject({ change: { key: "event.amount_kept" } });
    expect(await r.lines()).toEqual([expect.objectContaining({ state: "resolved", closed_reason: "kept" })]);
  });
  it("counts with its time for the messages that follow", async () => {
    for (const answer of ["use", "keep"]) {
      const { r, evidence } = await waitingOne();
      const stands = answer === "use" ? "110.00" : "100.00";
      r.at(60);
      await r.choose(evidence, answer);
      r.at(120);
      // Received before the choice and processed after it: the person did not know it.
      expect((await r.send("120.00", { received: 30 })).data.reason, answer).toBe("order_unknown");
      expect((await r.file("F", 1, "125.00")).data.reason, answer).toBe("order_unknown");
      expect(await r.state()).toMatchObject({ stands: [stands] });
      r.at(180);
      expect((await r.send("130.00", { received: 150 })).data.disposition, answer).toBe("revised");
      expect(await r.state()).toMatchObject({ stands: ["130.00"] });
    }
  });
  it("covers a mail that the person saw, also when the clock of its sender was ahead", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await r.send("105.00", { received: 4 });
    const message = `m-${randomUUID()}`;
    await r.send("110.00", { message });
    await r.at(1).choose(await r.evidenceOf(message), "use");
    expect((await r.at(3).send("120.00", { received: 2 })).data.disposition).toBe("revised");
    expect(await r.state()).toEqual({ stands: ["120.00"], waits: [] });
  });
  it("does not cover the next revision of a file, which has no time of its own", async () => {
    const r = renewal();
    await r.file("F", 1, "100.00");
    await r.at(1).file("F", 1, "104.00");
    await r.at(2).choose((await r.waiting())[0]?.evidence as string, "use");
    expect((await r.at(3).file("F", 2, "120.00")).data.reason).toBe("order_unknown");
    expect(await r.state()).toEqual({ stands: ["104.00"], waits: ["120.00 order_unknown"] });
  });
  it("still keeps a mail as support that is older than a mail with the current amount", async () => {
    const { r, evidence } = await waitingOne();
    r.at(60);
    await r.choose(evidence, "keep");
    r.at(120);
    expect((await r.send("95.00", { received: -70 })).data.disposition).toBe("unchanged");
  });
  it("use takes the newest reading of a message also when another message is later, and holds", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { message, received: -60 });
    await r.send("110.00", { received: -30 });
    await r.send("104.00", { message });
    const evidence = await r.evidenceOf(message);
    expect(await r.choose(evidence, "use")).toMatchObject({ data: { current: { amount: "104.00" } } });
    for (const amount of ["100.00", "104.00"])
      expect((await r.send(amount, { message })).data.disposition).toBe("unchanged");
    expect(await r.state()).toEqual({ stands: ["104.00"], waits: [] });
  });
  it("use leaves what the person corrected, and the next message with another state is held again", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await db.admin.query("update life.event_version set change_key = 'event.corrected' where event_id = $1", [r.event]);
    await r.send("110.00", { received: -30, state: "awaiting_decision" });
    await r.choose((await r.waiting())[0]?.evidence as string, "use");
    expect(await r.detail()).toMatchObject({ state: "proposed", row_version: 2 });
    expect((await r.send("120.00", { received: -10, state: "awaiting_decision" })).data.reason).toBe(
      "corrected_by_person",
    );
  });
  it("is keep only when the renewal was decided meanwhile", async () => {
    const { r, evidence } = await waitingOne();
    await db.admin.query("update life.event set state = 'confirmed' where event_id = $1", [r.event]);
    expect((await r.waiting()).map((w) => w.choices)).toEqual([["keep"]]);
    expect(await r.choose(evidence, "use")).toEqual({
      outcome: "invalid",
      issues: [{ path: ["answer"], reason: "issue.keep_only" }],
    });
    expect(await r.choose(evidence, "keep")).toMatchObject({ outcome: "committed" });
    expect((await r.detail()).state).toBe("confirmed");
  });
  it("needs the version that the page showed, and gives the present amounts otherwise", async () => {
    const { r, evidence } = await waitingOne();
    await r.send("105.00", { received: -30 });
    const stale = await r.choose(evidence, "use", 1);
    expect(stale).toEqual({
      outcome: "stale_version",
      current: {
        row_version: 2,
        fields: {
          amounts: [
            { evidence: expect.any(String), amount: "105.00", currency: "CAD", state: "current" },
            { evidence, amount: "110.00", currency: "CAD", state: "waiting" },
          ],
        },
      },
    });
  });
  it("is given once for a key, and only by a person who may change the event", async () => {
    const { r, evidence } = await waitingOne();
    const args = {
      ...{ request_key: randomUUID(), fingerprint: "00".repeat(32), id: r.event },
      input: { evidence, answer: "use", expected_version: 1 },
    };
    const send = (principal: [string, Buffer, string], more = {}) =>
      callApi<Answer>(db.app, principal, "api.choose_amount", { ...args, ...more }, { now: AT, mode: "write" });
    expect(await send(["user", b.session, "rest:chooseAmount"])).toEqual({ outcome: "not_found" });
    await expect(send(["client", operator, "rest:chooseAmount"])).rejects.toThrow("no context");
    await expect(send(["client", operator, "mcp:submit_event"])).rejects.toMatchObject({ code: "42501" });
    const first = await send(["user", a.session, "rest:chooseAmount"]);
    expect(first).toMatchObject({ outcome: "committed" });
    expect(await send(["user", a.session, "rest:chooseAmount"])).toEqual({ ...first, outcome: "replay" });
    expect(await send(["user", a.session, "rest:chooseAmount"], { fingerprint: "11".repeat(32) })).toEqual({
      outcome: "conflict_key",
    });
  });
});

describe("the end of a source or of the renewal", () => {
  const withdraw = (message: string, availability = "suppressed") =>
    db.admin.query("update source.evidence set availability = $2 where message_ref = $1", [message, availability]);
  it("ends the amount that waits, with its line, when a person withdraws the source", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: null });
    await withdraw(message);
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: [] });
    expect(await r.lines()).toEqual([
      expect.objectContaining({ state: "resolved", closed_reason: "source_unavailable", closed_by: null }),
    ]);
    expect(await r.choose(await r.evidenceOf(message), "use")).toMatchObject({
      issues: [{ path: ["evidence"], reason: "issue.not_waiting" }],
    });
  });
  it("ends it when the event is withdrawn", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { received: null });
    await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [r.event]);
    expect(await r.waiting()).toEqual([]);
    expect(open(await r.lines())).toEqual([]);
  });
  it("holds both back while the source is only out of scope", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: null });
    await withdraw(message, "revoked");
    expect(await r.waiting()).toEqual([]);
    expect(await r.choose(await r.evidenceOf(message), "use")).toMatchObject({ outcome: "invalid" });
    expect(open(await r.lines())).toHaveLength(1);
    await withdraw(message, "available");
    expect(await r.state()).toEqual({ stands: ["100.00"], waits: ["110.00 order_unknown"] });
  });
  it("lets the latest message that is left stand when the source of the current amount is withdrawn", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: -30 });
    await r.send("105.00", { received: -45 }); // older than the current one, so it was kept as support
    await withdraw(message);
    expect(await r.state()).toEqual({ stands: ["105.00"], waits: [] });
  });
  it("keeps the amount when another message says the same", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: -30 });
    await r.send("110.00", { received: -20 });
    await withdraw(message);
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
  });
  it("does not bring back an amount that a person turned down", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("90.00", { received: -50 });
    await r.send("110.00", { received: null });
    await r.at(10).choose((await r.waiting())[0]?.evidence as string, "keep");
    await r.at(20).send("95.00", { message, received: 15 });
    expect(await r.state()).toEqual({ stands: ["95.00"], waits: [] });
    await withdraw(message);
    expect(await r.state()).toEqual({ stands: ["90.00"], waits: [] });
  });
  it("leaves the amount of a person when every source of it was withdrawn", async () => {
    for (const answer of ["use", "keep"]) {
      const r = renewal();
      const [mail, other] = [`m-${randomUUID()}`, `m-${randomUUID()}`];
      await r.send("100.00", { received: -60 });
      await r.send("90.00", { message: mail, received: -50 });
      await r.send("110.00", { message: other, received: null });
      await r.at(10).choose((await r.waiting())[0]?.evidence as string, answer);
      const [amount, message] = answer === "use" ? ["110.00", other] : ["90.00", mail];
      const evidence = await r.evidenceOf(message);
      for (const gone of ["revoked", "suppressed"]) {
        await withdraw(message, gone);
        expect(await r.state()).toEqual({ stands: [amount], waits: [] });
        const shown = await r.detail();
        expect(shown.comparison[0]).not.toHaveProperty("withheld");
        expect(JSON.stringify(shown)).not.toContain(evidence);
      }
      // It still counts with the time of the choice.
      await r.at(20).send("80.00", { received: 5 });
      expect(await r.state()).toMatchObject({ stands: [amount], waits: ["80.00 order_unknown"] });
      await r.send("85.00", { received: 15 });
      expect(await r.state()).toMatchObject({ stands: ["85.00"] });
    }
  });
  it("keeps the place of an amount whose sources are only out of scope, and withholds it", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: -30 });
    await r.send("20.00", { received: -30, currency: "USD" });
    await withdraw(message, "revoked");
    const shown = await r.detail();
    const cad = shown.comparison.find((set) => set.currency === "CAD");
    expect(cad).toMatchObject({ withheld: "source_unavailable", difference: null });
    expect(cad?.lines).toEqual([expect.objectContaining({ amount: "100.00", current: false })]);
    expect(JSON.stringify(shown)).not.toContain("110.00");
    // The amount in the other currency does not take the place either, where one amount stands for the renewal.
    const one = await db.admin.query("select life.one_amount($1) as amount", [r.event]);
    expect(one.rows).toEqual([{ amount: null }]);
    // A message is compared with it as before.
    await r.send("105.00", { received: -45 });
    expect(await r.state()).toEqual({ stands: [], waits: [] });
    await r.send("107.00", { received: null });
    expect(await r.state()).toEqual({ stands: [], waits: ["107.00 order_unknown"] });
    const kept = await r.choose((await r.waiting())[0]?.evidence as string, "keep", 1);
    expect(kept).toMatchObject({ outcome: "stale_version" });
    expect(JSON.stringify(kept)).not.toContain("110.00");
    await withdraw(message, "available");
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: ["107.00 order_unknown"] });
    expect((await r.detail()).comparison.every((set) => !("withheld" in set))).toBe(true);
  });
  it("names the currency also when nothing else is known in it, and shows the amount when another message says it", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("110.00", { message, received: -30 });
    await withdraw(message, "revoked");
    expect((await r.detail()).comparison).toEqual([
      expect.objectContaining({ currency: "CAD", lines: [], withheld: "source_unavailable", waiting: [] }),
    ]);
    await r.send("110.00", { received: null });
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
  });
  it("keeps the amount that still has a source, also when a message with another one is later", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await r.send("110.00", { message, received: -30 });
    await r.send("110.00", { received: -50 });
    await r.send("105.00", { received: -40 });
    await withdraw(message);
    expect(await r.state()).toEqual({ stands: ["110.00"], waits: [] });
  });
});

describe("the line on Home", () => {
  type Row = { record_id: string; buckets: string[]; reason: { key: string }; next_action: { kind: string } };
  const home = async (who = a.session) => {
    const { data } = await callApi<{
      data: { counts: { needs_attention: { value: number } }; attention: { rows: Row[] } };
    }>(db.app, ["user", who, "rest:getHome"], "api.home", {}, { now: AT });
    return data;
  };
  const rowsOf = async (r: ReturnType<typeof renewal>, message: string | null = null) => {
    const { rows } = await db.admin.query("select obligation_id from life.obligation where event_id = $1", [r.event]);
    const lines = (await r.lines(message)).map((line) => line.exception_id);
    const ids = [r.event, ...rows.map((row) => row.obligation_id), ...lines];
    const { snapshot } = await callApi<{ snapshot: string }>(
      db.app,
      ["user", a.session, "rest:getHome"],
      "api.home",
      {},
      { now: AT },
    );
    const { data } = await callApi<{ data: { rows: Row[] } }>(
      db.app,
      ["user", a.session, "rest:listAttention"],
      "api.list_attention",
      { bucket: "processing_failures", snapshot },
      { now: AT },
    );
    return data.rows.filter((row) => ids.includes(row.record_id));
  };
  it("counts one renewal once, as its open item, and leads to the choice", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60, state: "awaiting_decision" });
    const before = (await home()).counts.needs_attention.value;
    await r.send("110.00", { received: null });
    await r.send("112.00", { received: null });
    expect((await home()).counts.needs_attention.value).toBe(before); // the decision was counted already
    expect(await rowsOf(r)).toEqual([
      expect.objectContaining({
        buckets: ["processing_failures", "approval_needed"],
        reason: { key: "why.amount_waits" },
        next_action: { label_key: "action.choose_amount", kind: "choose_amount" },
      }),
    ]);
  });
  it("counts as the event when it has no open item, and not while the source is on hold", async () => {
    const r = renewal();
    const message = `m-${randomUUID()}`;
    await r.send("100.00", { received: -60 });
    await db.admin.query("update life.obligation set state = 'done' where event_id = $1", [r.event]);
    await r.send("110.00", { message, received: null });
    expect((await rowsOf(r)).map((row) => [row.record_id, row.next_action.kind])).toEqual([[r.event, "choose_amount"]]);
    await db.admin.query("update source.evidence set availability = 'revoked' where message_ref = $1", [message]);
    expect(await rowsOf(r)).toEqual([]);
  });
  it("counts a message without a renewal of its own as itself", async () => {
    const r = renewal();
    await r.send("100.00", { received: -60 });
    await put(db.admin, "life.event", {
      ...{ tenant_id: a.tenant, event_id: randomUUID(), domain: "personal", kind: "policy_renewal" },
      ...{ issuer: "Another", instance_ref: r.instance, term_end: "2027-04-12", state: "proposed" },
    });
    const message = `m-${randomUUID()}`;
    await r.send("110.00", { message, received: -30 });
    expect(await rowsOf(r, message)).toEqual([
      expect.objectContaining({
        title: { neutral_key: "title.message_waits" },
        next_action: { label_key: "action.close_line", kind: "close_line" },
      }),
    ]);
  });
});

describe("any history", () => {
  /** A small generator with a seed, so a failure can be repeated. */
  const generator = (seed: number) => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const AMOUNTS = ["100.00", "110.00", "120.00"];
  type Said = { amount: string; received: number | null; read: number };

  it("gives the amount of the latest mail in every order when every mail has a time of its own", async () => {
    for (let seed = 1; seed <= 12; seed++) {
      const next = generator(seed);
      const mails = Array.from({ length: 6 }, (_, no) => ({
        amount: AMOUNTS[Math.floor(next() * 3)] as string,
        received: -10 * (no + 1),
        rank: next(),
      }));
      const r = renewal();
      for (const mail of mails.toSorted((x, y) => x.rank - y.rank)) await r.send(mail.amount, mail);
      expect(await r.state(), `seed ${seed}`).toEqual({ stands: [mails[0]?.amount], waits: [] });
    }
  });
  it("never leaves out without a word an amount that came after the one that stands", async () => {
    let asked = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const next = generator(seed);
      const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)] as T;
      const r = renewal();
      const said: Said[] = [];
      let [chosen, revision] = [Number.NEGATIVE_INFINITY, 0];
      for (let step = 1; step <= 9; step++) {
        r.at(step * 10);
        const kind = next();
        const amount = pick(AMOUNTS);
        const waiting = step > 1 ? await r.waiting() : [];
        if (kind < 0.25 && waiting.length > 0) {
          expect((await r.choose(pick(waiting).evidence, pick(["use", "keep"]))).outcome).toBe("committed");
          chosen = step * 10;
        } else if (kind < 0.4) {
          await r.file("F", ++revision, amount);
          said.push({ amount, received: null, read: step * 10 });
        } else {
          // Read at once or much later. Every fifth mail gives no time.
          const received = next() < 0.2 ? null : step * 10 - Math.ceil(next() * 60) - next() / 2;
          await r.send(amount, { received });
          said.push({ amount, received, read: step * 10 });
        }
        const state = await r.state();
        const where = `seed ${seed}, step ${step}: ${JSON.stringify({ said, chosen, state })}`;
        expect(state.stands, where).toHaveLength(1);
        const stands = state.stands[0] as string;
        const waits = state.waits.map((line) => line.split(" ")[0]);
        asked += waits.length;
        // The latest moment at which a mail or the person said the amount that stands.
        const said_at = said
          .filter((one) => one.amount === stands)
          .map((one) => one.received ?? Number.NEGATIVE_INFINITY);
        const last = Math.max(chosen, ...said_at);
        for (const one of said)
          if (one.amount !== stands && one.received !== null && one.received > last)
            expect(waits, `${where}, ${JSON.stringify(one)}`).toContain(one.amount);
      }
    }
    expect(asked).toBeGreaterThan(20); // the histories do reach the question
  });
});
