// PA-04: the Daily Log (LOG-01, LOG-02, Data Design 09 and 17, API 05A). One entry for each material change, who made it,
// where it comes from, and what is unfinished. The evening comes from FX-DAY-0212.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dayScene, seedAfternoon, seedMorning } from "./day-seed.ts";
import { claimId } from "./northwind-seed.ts";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { type Answer, callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

type Phrase = { key: string; params?: Record<string, string> };
type Entry = {
  id: string;
  kind: string;
  occurred_at: string | null;
  recorded_at: string;
  record_id: string | null;
  title: { text?: string; neutral_key?: string };
  change: Phrase;
  actor: string;
  self: boolean;
  origin: { kind: string; name: string | null };
  certainty: string;
  withdrawn: { at: string; reason: string | null } | null;
  evidence: string[];
  outcome: string | null;
  next_action: { label_key: string; kind: string } | null;
  corrects: string | null;
};
type Group = {
  outcome: string;
  total: number;
  items: { record_id: string; title: object; next: Phrase; next_action: { kind: string } | null }[];
};
type Log = {
  date: string;
  zone: string;
  earlier: string | null;
  later: string | null;
  total: number;
  entries: Entry[];
  outcomes: Group[] | null;
  counts: unknown[];
};
type Frame = { outcome?: string; data: Log; next_cursor: string | null };
type Args = { date?: string; kind?: string; cursor?: string };
const write = (body: object) => ({
  request_key: randomUUID(),
  fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
});
const utc = (at: string | null) => at && new Date(at).toISOString();

describe("the evening of 12 February", () => {
  const db = useDatabase("log_day");
  const EVENING = "2027-02-12T21:00:00-05:00";
  let a: Actor;
  const id = (name: string) => idOf(a.tenant, name);
  const read = async (args: Args = {}, now = EVENING) =>
    (
      await callApi<Frame>(
        db.app,
        ["user", a.session, "rest:getDailyLog"],
        "api.daily_log",
        { date: null, kind: null, cursor: null, ...args },
        { now },
      )
    ).data;

  beforeAll(async () => {
    a = db.seed.actors["U-A1"] as Actor;
    await seedMorning(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, 2);
    await seedAfternoon(db.admin, a);
    await keepSessions(db.admin);
    const review = (claim: string, body: object) =>
      callApi<Answer>(
        db.app,
        ["user", a.session, "rest:reviewClaim"],
        "api.review_claim",
        { ...write(body), claim_id: claimId(a, claim, 2), expected_version: 1, ...body },
        { now: "2027-02-12T16:20:00-05:00", mode: "write" },
      );
    const day = { disposition: "accept", change_kind: "correction", expected_fact_version: id("NW-V1") };
    expect((await review("CLAIM-DAY", day)).outcome).toBe("committed");
    expect((await review("CLAIM-ACT-2", { disposition: "reject" })).outcome).toBe("committed");
  });

  it("sorts what is unfinished as the fixture does, and says what comes next", async () => {
    const { outcomes } = await read();
    const { rows } = await db.admin.query("select proposal_id from life.proposal where kind = 'calendar_move'");
    const names = new Map([
      ...["M1", "M2", "M3", "M4"].map((name) => [id(name), name] as const),
      [id("exception/PROP-PREP"), "PROP-PREP"],
      [rows[0].proposal_id, "PROP-NW-SERIES"],
      [claimId(a, "CLAIM-ACT-1", 2), "CLAIM-ACT-1"],
    ]);
    const found = (outcomes ?? []).map((g) => [
      g.outcome,
      g.total,
      g.items.map((i) => `${names.get(i.record_id)}: ${i.next.key}, ${i.next_action?.kind}`).sort(),
    ]);
    expect(found).toEqual([
      ["completed", 1, ["M1: next.nothing, open"]],
      ["waiting", 1, ["M4: next.look_again, check_response"]],
      ["failed", 1, ["PROP-PREP: next.stays_open, open_failure"]],
      ["deferred", 1, ["M2: next.remind, open"]],
      ["pending", 2, ["CLAIM-ACT-1: next.your_answer, review_claim", "M3: next.stays_open, open"]],
      ["approval", 1, ["PROP-NW-SERIES: next.your_decision, review_change"]],
    ]);
    const deferred = outcomes?.find((g) => g.outcome === "deferred")?.items[0];
    expect(deferred?.next).toEqual({ key: "next.remind", params: { date: "2027-03-13" } });
    expect(
      dayScene("DAY-06")
        .open_items?.map((i) => i.id)
        .sort(),
    ).toEqual([...names.values()].filter((name) => !["M1", "M2"].includes(name)).sort());
  });

  it("has one entry for each material change, with its person, its source and both times", async () => {
    const log = await read();
    expect({ ...log, entries: log.entries.length, outcomes: null }).toMatchObject({
      ...{ date: "2027-02-12", zone: "America/Toronto", earlier: "2027-02-11", later: null, total: 6, entries: 6 },
    });
    const short = log.entries.map((e) => [e.kind, e.change.key, e.actor, e.origin.kind, e.certainty, e.outcome]);
    expect(short).toHaveLength(6);
    expect(short).toEqual(
      expect.arrayContaining([
        ["review", "claim.rejected", "user", "entered", "stated", null],
        ["review", "knowledge.corrected", "user", "entered", "stated", null],
        ["event", "proposal.proposed", "user", "entered", "stated", "approval"],
        ["event", "item.done", "client", "source", "evidenced", "completed"],
        ["event", "event.moved", "client", "source", "evidenced", null],
        ["event", "event.quote_revised", "client", "source", "evidenced", "deferred"],
      ]),
    );
    expect(log.entries.map((e) => utc(e.recorded_at))).toEqual(
      log.entries.map((e) => utc(e.recorded_at)).sort((x, y) => String(y).localeCompare(String(x))),
    );
    const quote = log.entries.find((e) => e.change.key === "event.quote_revised") as Entry;
    expect(quote).toMatchObject({
      ...{ record_id: id("EVT-RENEWAL-2027"), self: true, withdrawn: null, corrects: null },
      ...{ origin: { kind: "source", name: "Google Drive • Household" }, evidence: [id("evidence/DOC-QUOTE/2")] },
    });
    const fact = log.entries.find((e) => e.change.key === "knowledge.corrected") as Entry;
    expect(fact).toMatchObject({ record_id: null, title: { text: "Northwind" }, evidence: [id("evidence/NW-S2")] });
    const move = log.entries.find((e) => e.change.key === "proposal.proposed") as Entry;
    expect(move).toMatchObject({
      next_action: { kind: "review_change" },
      title: { text: "Move the weekly review series to Mondays from 2027-02-15" },
      evidence: [id("evidence/NW-S2")],
    });
  });

  it("filters the entries by kind, and keeps the numbers of the whole day", async () => {
    const all = await read();
    const reviews = await read({ kind: "review" });
    expect(reviews.entries.map((e) => e.change.key).sort()).toEqual(["claim.rejected", "knowledge.corrected"]);
    expect({ ...reviews, entries: [] }).toEqual({ ...all, entries: [] });
    expect((await read({ kind: "case" })).entries).toEqual([]);
  });

  it("knows what was open today only, and leads from day to day", async () => {
    const before = await read({ date: "2027-02-11" });
    expect(before).toMatchObject({ date: "2027-02-11", later: "2027-02-12", outcomes: null });
    expect(before.entries.map((e) => e.change.key)).toContain("event.quote_added");
    expect(await read({ date: "2027-06-01" })).toMatchObject({
      ...{ earlier: "2027-02-12", later: null, total: 0, entries: [], outcomes: null, counts: [] },
    });
    // The item that was done on the 12th is no work of the 13th.
    const next = await read({}, "2027-02-13T07:30:00-05:00");
    expect(next.outcomes?.find((g) => g.outcome === "completed")).toMatchObject({ total: 0, items: [] });
    expect(next).toMatchObject({ date: "2027-02-13", total: 0, earlier: "2027-02-12" });
  });

  const group = async (outcome: string, now = EVENING) =>
    (await read({}, now)).outcomes?.find((g) => g.outcome === outcome);

  it("asks for an answer to an urgent message that could not be filed, and not only for a look", async () => {
    const line = { tenant_id: a.tenant, exception_id: id("x/urgent"), kind: "marked_urgent_unplaced" };
    const source = { connection_id: id("SRC-A-GMAIL"), source_ref: "DOC-NOTICE", source_revision: "1" };
    const { rows: known } = await db.admin.query(
      "select evidence_id from source.evidence where tenant_id = $1 limit 1",
      [a.tenant],
    );
    await put(db.admin, "ops.exception", {
      ...line,
      ...source,
      evidence_id: known[0].evidence_id,
      object_kind: "message",
      owner_account_id: a.account,
    });
    expect((await group("failed"))?.items.find((i) => i.record_id === line.exception_id)?.next).toEqual({
      key: "next.your_answer",
    });
    await db.admin.query("delete from ops.exception where exception_id = $1", [line.exception_id]);
  });

  it("does not name who an item about health waits for", async () => {
    const item = { tenant_id: a.tenant, obligation_id: id("OB-HEALTH-WAITS"), domain: "health", kind: "follow_up" };
    const waits = { state: "waiting", waiting_on: "Clinic of a secret", waiting_since: "2027-02-10" };
    await put(db.admin, "life.obligation", {
      ...item,
      ...waits,
      title: "Call about a secret",
      health_subject_id: a.self,
    });
    const waiting = await group("waiting");
    expect(waiting?.items.find((i) => i.record_id === item.obligation_id)?.next).toEqual({ key: "next.waits" });
    expect(JSON.stringify(waiting)).not.toContain("secret");
    await db.admin.query("delete from life.obligation where obligation_id = $1", [item.obligation_id]);
  });

  it("does not take an item that is open again for a completed one", async () => {
    const turn = (state: string) =>
      db.admin.query("update life.obligation set state = $2 where obligation_id = $1", [id("M1"), state]);
    await turn("open");
    expect(await group("completed")).toMatchObject({ total: 0, items: [] });
    await turn("done");
    expect(await group("completed")).toMatchObject({ total: 1 });
  });

  it("shows no reviewed statement of a note that is not proven any more", async () => {
    const turn = (state: string) =>
      db.admin.query(
        "update source.evidence e set availability = $1 from source.meeting_revision r where r.evidence_id = e.evidence_id",
        [state],
      );
    await turn("unverified");
    expect((await read({ kind: "review" })).entries).toEqual([]);
    await turn("available");
    expect((await read({ kind: "review" })).entries).toHaveLength(2);
  });

  it("does not show a proposal that ended with the source of its last revision", async () => {
    const proposal_id = id("PROP-GONE");
    const own = { tenant_id: a.tenant, proposal_id };
    await put(db.admin, "life.proposal", {
      ...own,
      kind: "task_move",
      changes_provider: false,
      state: "proposed",
      current_revision_no: 2,
    });
    const { rows } = await db.admin.query(
      "select evidence_id from source.evidence where tenant_id = $1 and availability = 'available' and health_subject_id is null order by evidence_id limit 2",
      [a.tenant],
    );
    for (const [n, { evidence_id }] of rows.entries())
      await put(db.admin, "life.proposal_revision", {
        ...{ ...own, revision_no: n + 1, title: "Move a task", content: {}, digest: Buffer.alloc(32, n + 1) },
        ...{ made_by: a.account, evidence_id },
      });
    await put(db.admin, "report.daily_log", {
      ...{ tenant_id: a.tenant, object_kind: "proposal", object_id: proposal_id, material_revision: 1 },
      ...{ change_type: "proposal.proposed", recorded_at: EVENING, business_date: "2027-02-12" },
      ...{ zone: "America/Toronto", actor: a.account, provenance: "operator", certainty: "evidenced" },
    });
    const shown = async () => (await read()).entries.filter((e) => e.record_id === proposal_id).length;
    expect(await shown()).toBe(1);
    await db.admin.query("update source.evidence set availability = 'suppressed' where evidence_id = $1", [
      rows[1].evidence_id,
    ]);
    await db.admin.query("update life.proposal set state = 'withdrawn' where proposal_id = $1", [proposal_id]);
    expect(await shown()).toBe(0);
  });

  it("counts a statement that was put off once, from its day on among what is pending", async () => {
    const claim = claimId(a, "CLAIM-ACT-1", 2);
    const body = { disposition: "defer", review_on: "2027-02-16" };
    const put_off = await callApi<Answer>(
      db.app,
      ["user", a.session, "rest:reviewClaim"],
      "api.review_claim",
      { ...write(body), claim_id: claim, expected_version: 1, ...body },
      { now: EVENING, mode: "write" },
    );
    expect(put_off.outcome).toBe("committed");
    const places = async (now: string) =>
      ((await read({}, now)).outcomes ?? []).flatMap((g) =>
        g.items.filter((i) => i.record_id === claim).map((i) => [g.outcome, i.next]),
      );
    expect(await places("2027-02-15T12:00:00-05:00")).toEqual([
      ["deferred", { key: "next.look_again", params: { date: "2027-02-16" } }],
    ]);
    expect(await places("2027-02-16T12:00:00-05:00")).toEqual([["pending", { key: "next.your_answer" }]]);
  });
});

describe("the entries of messages", () => {
  const db = useDatabase("log_rules");
  const AT = "2027-02-12T07:00:00-05:00";
  let a: Actor;
  let b: Actor;
  let operator: Buffer;
  const id = (name: string) => idOf(a.tenant, name);
  beforeAll(async () => {
    a = db.seed.actors["U-A1"] as Actor;
    b = db.seed.actors["U-B1"] as Actor;
    const places: Places = { "WS-A": a, "WS-B": b };
    await seedSources(db.admin, places, AT);
    operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
  });

  beforeEach(() => keepSessions(db.admin));

  /** One day of its own for a test, counted from 1 March. */
  const noon = (day: number) => `2027-03-${String(day).padStart(2, "0")}T12:00:00-05:00`;
  const send = async (now: string, more: { amount?: string; received_at?: string; instance?: string } = {}) => {
    const { amount, received_at, instance = `policy-${randomUUID()}` } = more;
    const source = { binding: id("SRC-A-GMAIL"), message_ref: `m-${randomUUID()}`, revision: "1" };
    const input = {
      schema: "aidar.event.v1",
      source: { ...source, ...(received_at && { received_at }) },
      event: {
        ...{ kind: "policy_renewal", instance_ref: instance, term_end: "2027-09-12", state: "proposed" },
        ...(amount && { quote: { amount, currency: "CAD" } }),
      },
    };
    const sent = await callApi<{ outcome: string; data: { event_id: string; row_version: number } }>(
      db.app,
      ["client", operator, "mcp:submit_event"],
      "api.submit_event",
      { ...write(input), input },
      { now, mode: "write" },
    );
    expect(sent.outcome).toBe("committed");
    return { ...sent.data, message: source.message_ref, instance };
  };
  const frame = (now: string, args: Args = {}, who = a.session) =>
    callApi<Frame>(
      db.app,
      ["user", who, "rest:getDailyLog"],
      "api.daily_log",
      { date: null, kind: null, cursor: null, ...args },
      { now },
    );
  const read = async (now: string, args: Args = {}, who = a.session) => (await frame(now, args, who)).data;
  const evidenceOf = async (message: string) =>
    (await db.admin.query("select evidence_id from source.evidence where message_ref = $1", [message])).rows[0]
      .evidence_id as string;
  const availability = (message: string, state: string) =>
    db.admin.query("update source.evidence set availability = $2 where message_ref = $1", [message, state]);

  it("says when it happened only when the message says so, and when it was recorded", async () => {
    const now = noon(1);
    await send(now, { amount: "1400.00", received_at: "2027-02-28T22:15:00-05:00" });
    await send(now, { amount: "1500.00" });
    const { entries } = await read(now);
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => utc(e.occurred_at)).sort()).toEqual(["2027-03-01T03:15:00.000Z", null].sort());
    for (const entry of entries)
      expect(entry).toMatchObject({
        ...{ kind: "event", actor: "client", self: true, certainty: "evidenced", change: { key: "event.created" } },
        ...{ origin: { kind: "source", name: "Gmail • Personal" }, title: { text: "Policy renewal" } },
      });
    expect(new Set(entries.map((e) => utc(e.recorded_at)))).toEqual(new Set([utc(now)]));
  });

  it("writes nothing for a message that says nothing new", async () => {
    const first = await send(noon(2), { amount: "1400.00", received_at: noon(2) });
    await send(noon(3), { amount: "1400.00", received_at: noon(3), instance: first.instance });
    expect(await read(noon(3))).toMatchObject({ total: 0, entries: [] });
  });

  it("puts a change of the evening into the day of the person, and not into the next one", async () => {
    const evening = "2027-03-24T21:30:00-04:00";
    const { event_id } = await send(evening, { amount: "1400.00" });
    expect(await read(evening)).toMatchObject({ date: "2027-03-24", total: 1, entries: [{ record_id: event_id }] });
  });

  it("leaves out an entry whose only source was withdrawn, also as a day to go to", async () => {
    const gone = await send(noon(5), { amount: "1400.00", received_at: noon(5) });
    const seen = async () => {
      const log = await read(noon(5));
      return [log.total, log.entries.map((e) => e.record_id), (await read(noon(6))).earlier];
    };
    const there = [1, [gone.event_id], "2027-03-05"];
    expect(await seen()).toEqual(there);
    await availability(gone.message, "revoked");
    expect(await seen()).toEqual([0, [], "2027-03-02"]);
    await availability(gone.message, "available");
    expect(await seen(), "a source that is back brings its entry back").toEqual(there);
    await availability(gone.message, "suppressed");
    expect(await seen()).toEqual([0, [], "2027-03-02"]);
  });

  it("names the answer of a person as their own, with the message that they chose", async () => {
    const now = noon(8);
    const first = await send(now, { amount: "1400.00" });
    const second = await callApi<Answer>(
      db.app,
      ["client", operator, "mcp:submit_event"],
      "api.submit_event",
      await (async () => {
        const input = {
          schema: "aidar.event.v1",
          source: { binding: id("SRC-A-GMAIL"), message_ref: `m2-${first.instance}`, revision: "1" },
          event: {
            ...{ kind: "policy_renewal", instance_ref: first.instance, term_end: "2027-09-12", state: "proposed" },
            quote: { amount: "1300.00", currency: "CAD" },
          },
        };
        return { ...write(input), input };
      })(),
      { now, mode: "write" },
    );
    expect(second.outcome).toBe("held");
    expect(await read(now), "what waits is a question and no change").toMatchObject({ total: 1 });
    const evidence = await evidenceOf(`m2-${first.instance}`);
    const input = { evidence, answer: "use", expected_version: 1 };
    const chosen = await callApi<Answer>(
      db.app,
      ["user", a.session, "rest:chooseAmount"],
      "api.choose_amount",
      { ...write(input), id: first.event_id, input },
      { now: "2027-03-08T12:30:00-05:00", mode: "write" },
    );
    expect(chosen.outcome).toBe("committed");
    const { entries } = await read("2027-03-08T13:00:00-05:00");
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      ...{ change: { key: "event.amount_used" }, actor: "user", self: true, certainty: "stated" },
      ...{ origin: { kind: "entered", name: null }, evidence: [evidence], record_id: first.event_id },
    });
    expect(utc(entries[0]?.occurred_at ?? null)).toBe("2027-03-08T17:30:00.000Z");
  });

  it("lists a withdrawn entry with its reason and counts it nowhere, and links a correction to the entry before", async () => {
    const event = await send(noon(10), { amount: "1400.00", received_at: noon(10) });
    const made = (await read(noon(10))).entries[0] as Entry;
    // The steps that correct and withdraw an entry come later. The rows are those that they will leave.
    const change = async (version: number, day: number, key: string, before: string, reason: string | null) => {
      const own = { tenant_id: a.tenant, event_id: event.event_id };
      const log_id = randomUUID();
      await put(db.admin, "life.event_version", {
        ...{ ...own, version_no: version, title: "Policy renewal", state: "proposed", reason, actor: a.account },
        ...{ actor_kind: "user", change_key: key, recorded_at: noon(day) },
      });
      await put(db.admin, "report.daily_log", {
        ...{ tenant_id: a.tenant, log_id, object_kind: "event", object_id: event.event_id, material_revision: version },
        ...{ change_type: key, occurred_at: noon(day), recorded_at: noon(day), business_date: `2027-03-${day}` },
        ...{ zone: "America/Toronto", actor: a.account, provenance: "user", certainty: "stated", supersedes: before },
      });
      await db.admin.query("update life.event set row_version = $2 where event_id = $1", [event.event_id, version]);
      return log_id;
    };
    const corrected = await change(2, 11, "event.corrected", made.id, null);
    expect((await read(noon(11))).entries).toMatchObject([{ id: corrected, corrects: made.id, withdrawn: null }]);
    expect((await read(noon(11), { date: "2027-03-10" })).entries, "the earlier entry stays").toEqual([made]);

    await availability(event.message, "revoked");
    expect((await read(noon(11))).entries, "no way to an entry that is not shown").toMatchObject([{ corrects: null }]);
    await availability(event.message, "available");

    await change(3, 12, "event.withdrawn", corrected, "Entered twice");
    await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [event.event_id]);
    for (const [day, entry] of [
      ["2027-03-10", made.id],
      ["2027-03-11", corrected],
    ] as const) {
      const log = await read(noon(12), { date: day });
      expect(log).toMatchObject({ total: 0, entries: [{ id: entry, withdrawn: { reason: "Entered twice" } }] });
      expect(utc(log.entries[0]?.withdrawn?.at ?? null)).toBe(utc(noon(12)));
    }
    expect(await read(noon(12)), "the withdrawal is a change of its own day").toMatchObject({
      ...{ total: 1, entries: [{ change: { key: "event.withdrawn" }, corrects: corrected, withdrawn: null }] },
    });
  });

  it("shows an entry about the health of a person to who may see it, without its words, and to nobody else", async () => {
    const event = { tenant_id: a.tenant, event_id: randomUUID() };
    await put(db.admin, "life.event", {
      ...{ ...event, domain: "health", kind: "calendar_entry", state: "confirmed", health_subject_id: a.self },
    });
    await put(db.admin, "life.event_version", {
      ...{ ...event, version_no: 1, title: "Clinic of a secret", state: "confirmed", change_key: "event.created" },
      ...{ actor: a.account, actor_kind: "client", recorded_at: noon(15) },
    });
    await put(db.admin, "report.daily_log", {
      ...{ tenant_id: a.tenant, object_kind: "event", object_id: event.event_id, material_revision: 1 },
      ...{ change_type: "event.created", occurred_at: noon(15), recorded_at: noon(15), business_date: "2027-03-15" },
      ...{ zone: "America/Toronto", actor: a.account, provenance: "operator", certainty: "evidenced" },
      health_subject_id: a.self,
    });
    const own = await read(noon(15));
    expect(own).toMatchObject({ total: 1, entries: [{ title: { neutral_key: "title.health_appointment" } }] });
    expect(JSON.stringify(own)).not.toContain("secret");

    const other = db.seed.actors["U-A2"] as Actor;
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
    const session = Buffer.from(randomUUID().replaceAll("-", "").repeat(2), "hex");
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, '2030-01-01Z', '2030-01-01Z')`,
      [a.tenant, other.account, session],
    );
    expect(await read(noon(15), {}, session)).toMatchObject({ total: 0, entries: [] });
    expect((await read(noon(16), {}, session)).earlier, "nor a sign that there is one").toBe("2027-03-12");
    const day = await read(noon(16), { date: "2027-03-10" }, session);
    expect(day.entries, "a client of somebody else").toMatchObject([{ actor: "client", self: false }]);
  });

  it("gives long days in pages that nothing new disturbs", async () => {
    const now = noon(20);
    for (let n = 0; n < 53; n += 1) await send(new Date(Date.parse(now) + n * 1000).toISOString());
    const later = "2027-03-20T13:00:00-05:00";
    const first = await frame(later);
    expect(first.data).toMatchObject({ total: 53 });
    expect(first.data.entries).toHaveLength(50);
    expect(first.next_cursor).toEqual(expect.any(String));
    await send(later);
    const cursor = first.next_cursor as string;
    const second = await frame(later, { date: "2027-03-20", cursor });
    expect(second.data.entries).toHaveLength(3);
    expect(second.next_cursor).toBeNull();
    const ids = [...first.data.entries, ...second.data.entries].map((e) => e.id);
    expect(new Set(ids).size).toBe(53);
    for (const args of [
      { date: "2027-03-20", kind: "event", cursor },
      { date: "2027-03-15", cursor },
      { date: "2027-03-20", cursor: "nonsense" },
      { date: "2027-03-20", cursor: `${cursor}x` },
    ])
      expect(await frame(later, args), JSON.stringify(args)).toEqual({ outcome: "stale_cursor" });
  });

  it("is for the person in the app, and for one workspace", async () => {
    await expect(
      callApi(
        db.app,
        ["client", operator, "rest:getDailyLog"],
        "api.daily_log",
        { date: null, kind: null, cursor: null },
        { now: noon(20) },
      ),
    ).rejects.toThrow();
    expect(await read(noon(20), {}, b.session)).toMatchObject({ total: 0, entries: [], earlier: null, later: null });
  });
});
