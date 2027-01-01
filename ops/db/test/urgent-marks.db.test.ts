// XO-02: the urgent marks that a source carries (Data Design 09, Urgent notices, rules 1 to 7; API contract 05 and 05B).
// Everybody can send a mail that calls itself urgent. So a mark in a mail raises a notice only in a mailbox that belongs to
// one person's health, it is a line without content elsewhere, and the person can stop the marks of one sender.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedRenewal, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, grantClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("urgent_marks");
const AT = "2027-02-12T07:00:00-05:00";
const after = (minutes: number) => new Date(Date.parse(AT) + 60_000 * minutes).toISOString();
const SENDER = "Alerts@news.example";
const SCOPES = ["aidar.context", "aidar.events.write"];
let a: Actor;
let b: Actor;
let operator: Buffer; // as R1 and R2: no right to health
let current: Buffer; // the one that writes now
let clinical: Buffer; // may add to the health record of its person and not read it
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const mark = (more: object = {}) => ({
  ...{ kind: "critical_result", source_words: "URGENT: call the clinic today", marked_by: SENDER },
  ...{ locator: { position: "subject" }, ...more },
});
const RENEWAL = { kind: "policy_renewal", instance_ref: "policy-mark", term_end: "2027-04-12", state: "proposed" };
type Input = Partial<{
  key: string;
  source: string;
  message: string;
  revision: string;
  attachment: string | undefined;
  event: object | null;
  mark: object | null;
  received: string;
}>;
function send(input: Input = {}, verifier = current, now = AT, kind = "client"): Promise<Any> {
  const body = {
    ...{ schema: "aidar.event.v1", request_key: input.key ?? randomUUID() },
    source: {
      binding: id(input.source ?? "SRC-A-GMAIL"),
      message_ref: input.message ?? `m-${randomUUID()}`,
      revision: input.revision ?? "1",
      ...(input.received && { received_at: input.received }),
      ...(input.attachment && { attachment_ref: input.attachment }),
    },
    event: input.event ?? null,
    urgent_mark: input.mark === undefined ? mark() : input.mark,
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return callApi<Any>(
    db.app,
    [kind, verifier, kind === "client" ? "mcp:submit_event" : "rest:submitEvent"],
    "api.submit_event",
    { request_key: body.request_key, fingerprint, input: body },
    { now, mode: "write" },
  );
}
const asPerson = (route: string, name: string, args: object, now = AT, who = a, mode: "read" | "write" = "read") =>
  callApi<Any>(db.app, ["user", who.session, `rest:${route}`], `api.${name}`, args, { now, mode });
const change = (route: string, name: string, args: object, who = a) =>
  asPerson(route, name, { request_key: randomUUID(), fingerprint: "00".repeat(32), ...args }, AT, who, "write");
const close = (exception: string, more: object = {}, who = a) =>
  change(
    "closeException",
    "close_exception",
    { id: exception, expected_version: 1, reason: "not_urgent", ...more },
    who,
  );
const home = async (now = AT) => (await asPerson("getHome", "home", {}, now)).data;
const sources = async () => (await asPerson("listSources", "list_sources", {})).data.sources;
const mutedOf = async (source: string) =>
  (await sources()).find((one: Any) => one.source_id === id(source)).muted_senders;

const rows = async (text: string, values: unknown[] = []) => (await db.admin.query(text, values)).rows;
const lines = () =>
  rows("select * from ops.exception where kind = 'marked_urgent_unplaced' order by first_seen, source_ref");
const notices = () => rows("select * from life.urgent_notice order by recorded_at, notice_key");
const held = (reason: string) => ({
  outcome: "held",
  data: { event_id: null, row_version: null, disposition: "held", reason, resend: null },
});
const invalid = (path: unknown[], reason: string) => ({ outcome: "invalid", issues: [{ path, reason }] });
const NOTED = { outcome: "committed", data: { event_id: null, row_version: null, disposition: "noted" } };
/** One client at a time writes the events of a mailbox. */
const writer = (verifier: Buffer) => {
  current = verifier;
  return db.admin.query(
    `update access.writer_role set client_grant_id = (select client_grant_id from access.client_token where verifier = $1)
     where function in ('mail_event', 'mail_slot')`,
    [verifier],
  );
};
async function asClinical<T>(work: () => Promise<T>): Promise<T> {
  await writer(clinical);
  try {
    return await work();
  } finally {
    await writer(operator);
  }
}

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, AT);
  await seedRenewal(db.admin, places);
  await keepSessions(db.admin);
  // A mailbox that belongs to the health of one person, for example the portal of a clinic.
  await put(db.admin, "source.connection", {
    ...{ tenant_id: a.tenant, connection_id: id("SRC-CLINIC"), kind: "mail", provider: "gmail" },
    ...{ account_alias: "Gmail • Clinic", owner_account_id: a.account, state: "active", health_subject_id: a.self },
    state_since: "2027-01-04T09:00:00-05:00",
  });
  operator = await connectClient(db.admin, a, SCOPES);
  current = operator;
  clinical = (await grantClient(db.admin, a, [...SCOPES, "aidar.health.write"], { add: [a.self] })).verifier;
});
beforeEach(async () => {
  await db.admin.query("delete from life.urgent_notice_event");
  await db.admin.query("delete from life.urgent_notice");
  await db.admin.query(
    "delete from source.locator where evidence_id in (select evidence_id from source.evidence where kind = 'mail_reference')",
  );
  await db.admin.query("delete from ops.exception where kind in ('marked_urgent_unplaced', 'refused_write')");
  await db.admin.query("delete from ops.config where key = 'urgent.muted_sender'");
});

describe("a submission with a mark", () => {
  it("carries the mark or a fact, never both and never neither, and a refusal stores nothing", async () => {
    const count = async () => (await rows("select count(*)::int as n from source.evidence"))[0].n;
    const before = await count();
    expect(await send({ event: RENEWAL })).toEqual(invalid(["urgent_mark"], "issue.mark_apart"));
    expect(await send({ mark: null })).toEqual(invalid(["event"], "issue.missing"));
    for (const [more, path, reason] of [
      [{ marked_by: undefined }, ["marked_by"], "issue.missing"],
      [{ marked_by: "The clinic" }, ["marked_by"], "issue.bad_format"],
      [{ marked_by: "a@b@news.example" }, ["marked_by"], "issue.bad_format"],
      [{ marked_by: "a@nеws.example" }, ["marked_by"], "issue.bad_format"], // a Cyrillic letter that looks like an e
      [{ locator: {} }, ["locator"], "issue.missing"],
      [{ source_words: "\u202e\u0007 \u200b" }, ["source_words"], "issue.bad_format"],
      [{ issued_at: after(6) }, ["issued_at"], "issue.out_of_range"],
    ] as const)
      expect([more, await send({ mark: mark(more) })]).toEqual([more, invalid(["urgent_mark", ...path], reason)]);
    const file = { source: "SRC-A-GD1", message: "DOC-QUOTE", revision: "2" };
    expect(await send({ ...file, attachment: "a-1" })).toEqual(
      invalid(["source", "attachment_ref"], "issue.not_allowed"),
    );
    expect([await count(), await lines(), await notices()]).toEqual([before, [], []]);
  });
  it("is answered again under its key, and refused with other content", async () => {
    const input = { key: randomUUID(), message: "m-key" };
    const first = await send(input);
    expect(first).toMatchObject(held("no_health_right"));
    expect(await send(input)).toEqual({ ...first, outcome: "replay" });
    expect(await send({ ...input, mark: mark({ source_words: "Other" }) })).toEqual({ outcome: "conflict_key" });
    expect(await lines()).toHaveLength(1);
  });
});

describe("a mark that finds no person", () => {
  it("is a line of the owner, without a word of the mail, when the client has no right to health", async () => {
    expect(await send({ message: "m-line" })).toMatchObject(held("no_health_right"));
    const [line] = await lines();
    expect(line).toMatchObject({
      ...{ state: "open", object_kind: "message", connection_id: id("SRC-A-GMAIL"), source_ref: "m-line" },
      ...{ owner_account_id: a.account, health_subject_id: null, sender_domain: "news.example" },
      sender_key: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(JSON.stringify(line)).not.toMatch(/clinic|Alerts|critical_result/i);
    const { unfiled_urgent } = await home();
    expect(unfiled_urgent).toMatchObject([{ exception_id: line.exception_id, source_alias: "Gmail • Personal" }]);
    expect(JSON.stringify(unfiled_urgent)).not.toContain("news.example");
    expect(await notices()).toEqual([]);
  });
  it("waits for the owner when the client may add to a health record, because a mailbox is no person", async () => {
    await asClinical(async () => expect(await send({ message: "m-whose" })).toMatchObject(held("owner_needed")));
    expect([await notices(), (await lines()).length]).toEqual([[], 1]);
  });
  it("waits for the owner also when that mail was marked as health, because nobody said that the mark is theirs", async () => {
    await asClinical(async () => {
      await send({ message: "m-marked" });
      await db.admin.query("update source.evidence set health_subject_id = $1 where message_ref = 'm-marked'", [
        a.self,
      ]);
      expect(await send({ message: "m-marked" })).toMatchObject(held("owner_needed"));
    });
    expect([await notices(), (await lines()).length]).toEqual([[], 1]);
  });
  it("waits for the owner when it is about a vehicle, because the payload names none", async () => {
    const vehicle = mark({ kind: "vehicle_safety" });
    expect(await send({ mark: vehicle })).toMatchObject(held("owner_needed"));
    await asClinical(async () =>
      expect(await send({ source: "SRC-CLINIC", mark: vehicle })).toMatchObject(held("owner_needed")),
    );
    expect([await notices(), (await lines()).length]).toEqual([[], 2]);
  });
  it("has one line for each item: the mail, and each attachment by itself, whatever the revision", async () => {
    for (const attachment of [undefined, "a-1", "a-2"])
      for (const revision of ["1", "2"])
        expect(await send({ message: "m-item", attachment, revision })).toMatchObject(held("no_health_right"));
    expect((await lines()).map((one) => one.attachment_ref)).toEqual(expect.arrayContaining([null, "a-1", "a-2"]));
    expect(await lines()).toHaveLength(3);
    const first = (await lines()).find((one) => one.attachment_ref === null);
    expect((await close(first.exception_id)).outcome).toBe("committed");
    await send({ message: "m-item", revision: "3" });
    expect((await lines()).map((one) => one.state).sort()).toEqual(["open", "open", "resolved"]);
  });
  it("raises nothing from a mail that may not be used any more", async () => {
    await send({ message: "m-revoked" });
    await db.admin.query("delete from ops.exception where kind = 'marked_urgent_unplaced'");
    await db.admin.query("update source.evidence set availability = 'suppressed' where message_ref = 'm-revoked'");
    expect(await send({ message: "m-revoked", revision: "2" })).toMatchObject(held("source_unavailable"));
    expect(await lines()).toEqual([]);
  });
});

describe("a mark in a mailbox of one person's health", () => {
  const mail = { source: "SRC-CLINIC", message: "m-notice" };
  it("raises one notice, with the marked words as plain text and the domain of the sender", async () => {
    const words = "URGENT\u202e result:\ncall us, see https://pay.example/x?a=1 or write to help@clinic.example now";
    const given = mark({ source_words: words, issued_at: after(-60) });
    const answer = await asClinical(() => send({ ...mail, mark: given }));
    expect(answer).toMatchObject(NOTED);
    const [notice, ...others] = await notices();
    expect(others).toEqual([]);
    expect(notice).toMatchObject({
      ...{ notice_id: answer.data.notice_id, kind: "critical_result", state: "open", record_kind: "evidence" },
      ...{ marked_by_kind: "sender", marked_by_name: "news.example", sender_domain: "news.example" },
      ...{ health_subject_id: a.self, receipt_id: answer.data.receipt_id, record_id: notice.evidence_id },
      source_words: "URGENT result: call us, see [address removed] or write to [address removed] now",
    });
    expect(notice.issued_at.toISOString()).toBe(after(-60));
    expect(await rows("select event_no, kind, from_state, to_state, actor_kind from life.urgent_notice_event")).toEqual(
      [{ event_no: 1, kind: "raised", from_state: null, to_state: "open", actor_kind: "client" }],
    );
    expect(await rows("select position from source.locator where locator_id = $1", [notice.locator_id])).toEqual([
      { position: "subject" },
    ]);
    expect([await lines(), JSON.stringify(answer)]).toEqual([[], expect.not.stringContaining("result")]);
  });
  it.each([
    ["HTTPS://Pay.Example/now", "[address removed]"],
    ["see www.pay.example", "see [address removed]"],
    ["pay.example/x today", "[address removed] today"],
    ["(javascript:alert(1)", "([address removed]"],
    ["call\u200b\u2066 back\u2069\ttoday\u{e0041}", "call back today"],
    ["Potassium 6.9 mmol/L. Call at 9:30.", "Potassium 6.9 mmol/L. Call at 9:30."],
    ["钾 6.9,请今天联系诊所", "钾 6.9,请今天联系诊所"],
  ])("keeps of %j only %j", async (given, kept) => {
    expect((await rows("select life.plain_words($1) as words", [given]))[0].words).toBe(kept);
  });
  it("raises no second one for the same item, also after a person closed it, and one for each attachment", async () => {
    await asClinical(async () => {
      const first = await send(mail);
      await db.admin.query("update life.urgent_notice set state = 'contact_recorded'");
      const again = await send({ ...mail, revision: "2" });
      expect(again.data).toMatchObject({ disposition: "noted", notice_id: first.data.notice_id });
      expect((await notices()).map((one) => one.state)).toEqual(["contact_recorded"]);
      const other = await send({ ...mail, attachment: "a-1" });
      expect(other.data.notice_id).not.toBe(first.data.notice_id);
      expect(await notices()).toHaveLength(2);
    });
  });
  it("settles the line that stood for the item, and no other one", async () => {
    await asClinical(() => send({ ...mail, mark: mark({ kind: "vehicle_safety" }) }));
    await asClinical(() => send({ ...mail, attachment: "a-1", mark: mark({ kind: "vehicle_safety" }) }));
    await asClinical(() => send(mail));
    expect((await lines()).map((one) => [one.attachment_ref, one.state, one.closed_reason]).sort()).toEqual([
      [null, "resolved", "filed"],
      ["a-1", "open", null],
    ]);
  });
  it("is not taken from a client that may not add to this record", async () => {
    expect(["denied", "not_found"]).toContain((await send(mail)).outcome);
    expect([await notices(), await lines()]).toEqual([[], []]);
  });
});

describe("a mark in a document of a folder", () => {
  const file = { source: "SRC-A-GD1", message: "DOC-QUOTE" };
  it("needs no address of a sender and is not touched by what holds for mails", async () => {
    const given = mark({ kind: "urgent_instruction", marked_by: "Northwind Insurance" });
    expect(await send({ ...file, revision: "1", mark: given })).toMatchObject(held("no_health_right"));
    expect(await send({ ...file, revision: "2", mark: mark({ marked_by: undefined }) })).toMatchObject(
      held("no_health_right"),
    );
    // A newer revision has a line of its own and replaces the earlier one. An older one that comes late changes nothing.
    expect(
      (await lines()).map((one) => [one.source_revision, one.state, one.closed_reason, one.sender_key]).sort(),
    ).toEqual([
      ["1", "resolved", "replaced", null],
      ["2", "open", null, null],
    ]);
    await send({ ...file, revision: "1" });
    expect((await lines()).filter((one) => one.state === "open").map((one) => one.source_revision)).toEqual(["2"]);
    const [line] = (await lines()).filter((one) => one.state === "open");
    expect(await close(line.exception_id, { sender_counts: false })).toEqual(
      invalid(["sender_counts"], "issue.not_allowed"),
    );
  });
  it("raises a notice in the folder of one person's health, and a newer revision replaces the open one", async () => {
    const marker = (value: string | null) =>
      db.admin.query(
        `update source.evidence e set health_subject_id = $1 from source.item_revision r join source.drive_item i using (drive_item_id)
         where e.item_revision_id = r.item_revision_id and i.native_item_ref = 'DOC-QUOTE'`,
        [value],
      );
    await marker(a.self);
    try {
      const given = mark({ marked_by: "Northwind Laboratory" });
      const [one, two] = await asClinical(async () => [
        await send({ ...file, revision: "1", mark: given }),
        await send({ ...file, revision: "2", mark: given }),
      ]);
      expect([one, two]).toMatchObject([NOTED, NOTED]);
      // The notice of the first revision is taken away, as if that one had never been read: it then comes late.
      await db.admin.query("update life.urgent_notice set notice_key = 'other' where notice_id = $1", [
        one.data.notice_id,
      ]);
      const late = await asClinical(() => send({ ...file, revision: "1", mark: given }));
      expect(late.data.notice_id).toBe(two.data.notice_id);
      const stored = await notices();
      expect(stored.map((n) => [n.notice_id, n.state, n.marked_by_kind, n.marked_by_name])).toEqual(
        expect.arrayContaining([
          [one.data.notice_id, "replaced", "source", "Northwind Laboratory"],
          [two.data.notice_id, "open", "source", "Northwind Laboratory"],
        ]),
      );
      expect(
        await rows(
          "select kind, from_state, to_state from life.urgent_notice_event where notice_id = $1 order by event_no",
          [one.data.notice_id],
        ),
      ).toEqual([
        { kind: "raised", from_state: null, to_state: "open" },
        { kind: "replaced", from_state: "open", to_state: "replaced" },
      ]);
    } finally {
      await db.admin.query("delete from life.urgent_notice_event");
      await db.admin.query("delete from life.urgent_notice");
      await marker(null);
    }
  });
});

describe("the fact and the mark of one mail", () => {
  it.each([
    ["the mark first", true],
    ["the fact first", false],
  ])("rest on one evidence and do not stand in each other's way: %s", async (_name, markFirst) => {
    for (const source of ["SRC-A-GMAIL", "SRC-CLINIC"]) {
      const message = `m-both-${markFirst}`;
      const item = { source, message, attachment: "a-1" };
      const fact = { ...item, event: { ...RENEWAL, instance_ref: message }, mark: null, received: after(-10) };
      const work = async () => {
        const answers = [];
        for (const one of markFirst ? [item, fact] : [fact, item]) answers.push((await send(one)).data.disposition);
        return answers.sort();
      };
      const clinic = source === "SRC-CLINIC";
      expect(await (clinic ? asClinical(work) : work())).toEqual(clinic ? ["created", "noted"] : ["created", "held"]);
      const evidence = await rows(
        "select source_at from source.evidence where message_ref = $1 and connection_id = $2",
        [message, id(source)],
      );
      expect(evidence.map((one) => one.source_at.toISOString())).toEqual([after(-10)]);
      const stored = await rows(
        `select event_id is null as marks, attachment_ref from source.source_event
         where message_ref = $1 and connection_id = $2 order by 1`,
        [message, id(source)],
      );
      // What is held has no row of its own: its line stands for it.
      expect(stored).toEqual([
        { marks: false, attachment_ref: "a-1" },
        ...(clinic ? [{ marks: true, attachment_ref: "a-1" }] : []),
      ]);
    }
  });
});

describe("a sender whose marks do not count", () => {
  const mute = async (sender = SENDER, more: object = {}) => {
    const message = `m-${randomUUID()}`;
    await send({ message, mark: mark({ marked_by: sender }) });
    const [line] = await rows("select exception_id from ops.exception where source_ref = $1", [message]);
    return close(line.exception_id, { sender_counts: false, ...more });
  };
  it("is stored with the closing, by its domain, and its next mark raises no line and no notice", async () => {
    expect((await mute()).outcome).toBe("committed");
    const [muted, ...more] = await mutedOf("SRC-A-GMAIL");
    expect([more, muted]).toEqual([
      [],
      { key: expect.stringMatching(/^[0-9a-f]{64}$/), domain: "news.example", since: expect.any(String) },
    ]);
    expect(await mutedOf("SRC-A-OUTLOOK")).toEqual([]);
    expect(await mutedOf("SRC-A-GD1")).toBeUndefined();

    const before = (await lines()).length;
    const answer = await send({ message: "m-muted", mark: mark({ marked_by: "alerts@NEWS.example" }) });
    expect(answer).toMatchObject(NOTED);
    expect(answer.data).not.toHaveProperty("notice_id");
    expect(await lines()).toHaveLength(before);
    // Another sender of the same domain, and the same one in another mailbox, still count.
    expect((await send({ mark: mark({ marked_by: "results@news.example" }) })).outcome).toBe("held");
    expect((await send({ source: "SRC-A-OUTLOOK" })).outcome).toBe("held");
  });
  it("keeps its mail as always, and the evidence says that the sender calls it urgent, in either order", async () => {
    await mute();
    for (const markFirst of [true, false]) {
      const message = `m-says-${markFirst}`;
      const fact = { message, event: { ...RENEWAL, instance_ref: message }, mark: null, received: after(-10) };
      const answers = [];
      for (const one of markFirst ? [{ message }, fact] : [fact, { message }]) answers.push(await send(one));
      const { event_id } = answers[markFirst ? 1 : 0].data;
      const { data } = await asPerson("getEvent", "get_event", { id: event_id });
      expect(data.evidence).toMatchObject([
        { sender_calls_urgent: true, received_at: expect.stringMatching(/^2027-02-12T/) },
      ]);
    }
  });
  it("is asked about only for the mail of a line, with a reason that says the mark was wrong", async () => {
    expect(await mute(SENDER, { reason: "handled_elsewhere" })).toEqual(
      invalid(["sender_counts"], "issue.not_allowed"),
    );
    expect(await mutedOf("SRC-A-GMAIL")).toEqual([]);
    expect((await mute(SENDER, { reason: "no_mark_in_source" })).outcome).toBe("committed");
    expect((await mute("b@other.example", { sender_counts: true })).outcome).toBe("committed");
    expect((await mutedOf("SRC-A-GMAIL")).map((one: Any) => one.domain)).toEqual(["news.example"]);
  });
  it("is no question to somebody who may not write the health that the mailbox belongs to", async () => {
    await send({ message: "m-other" });
    const [line] = await lines();
    const bind = (subject: string | null) =>
      db.admin.query("update source.connection set health_subject_id = $2 where connection_id = $1", [
        id("SRC-A-GMAIL"),
        subject,
      ]);
    await bind(db.seed.subjects["S-A4"] as string);
    try {
      expect(await close(line.exception_id, { sender_counts: false })).toEqual(
        invalid(["sender_counts"], "issue.not_allowed"),
      );
    } finally {
      await bind(null);
    }
    expect((await close(line.exception_id, { sender_counts: false })).outcome).toBe("committed");
  });
  it("is one of at most 200, and nothing is closed by the call that would add one more", async () => {
    await db.admin.query(
      `insert into ops.config (tenant_id, account_id, key, scope_ref, value)
       select $1, $2, 'urgent.muted_sender', $3 || '/' || encode(sha256(n::text::bytea), 'hex'), '{"domain": "many.example", "muted": true}'
       from generate_series(1, 200) n`,
      [a.tenant, a.account, id("SRC-A-GMAIL")],
    );
    expect(await mute()).toEqual(invalid(["sender_counts"], "issue.out_of_range"));
    expect((await lines()).map((one) => one.state)).toEqual(["open"]);
    const [{ key }] = await mutedOf("SRC-A-GMAIL");
    expect((await change("unmuteSender", "unmute_sender", { id: id("SRC-A-GMAIL"), key })).outcome).toBe("committed");
    expect((await mute()).outcome).toBe("committed");
    expect(await mutedOf("SRC-A-GMAIL")).toHaveLength(200);
  });
  it("counts again when the owner takes it off, and nobody else can", async () => {
    await mute();
    const [{ key }] = await mutedOf("SRC-A-GMAIL");
    const off = (more: object = {}, who = a) =>
      change("unmuteSender", "unmute_sender", { id: id("SRC-A-GMAIL"), key, ...more }, who);
    for (const [more, who] of [
      [{}, b],
      [{ id: id("SRC-A-OUTLOOK") }, a],
      [{ key: "0".repeat(64) }, a],
      [{ id: "nonsense" }, a],
    ] as const)
      expect(await off(more, who)).toEqual({ outcome: "not_found" });
    const request_key = randomUUID();
    const first = await off({ request_key });
    expect(first).toMatchObject({ outcome: "committed", data: { source_id: id("SRC-A-GMAIL"), key } });
    expect(await off({ request_key })).toEqual({ ...first, outcome: "replay" });
    expect(await off()).toEqual({ outcome: "not_found" });
    expect(await mutedOf("SRC-A-GMAIL")).toEqual([]);
    expect((await send()).outcome).toBe("held");
    expect((await mute()).outcome).toBe("committed"); // and it can be stopped once more
    expect(await mutedOf("SRC-A-GMAIL")).toHaveLength(1);
  });
});

describe("the lines on Home", () => {
  it("are the three oldest of a mailbox and a number, while the list and the count have all", async () => {
    for (let n = 1; n <= 5; n++) await send({ message: `m-${n}` }, operator, after(n));
    await send({ source: "SRC-A-OUTLOOK" }, operator, after(1));
    await send({ source: "SRC-A-GD1", message: "DOC-QUOTE", revision: "2", mark: mark() }, operator, after(9));
    const shown = await home(after(10));
    const of = async (entries: Any[]) => {
      const all = await lines();
      return entries.map((one) => all.find((line) => line.exception_id === one.exception_id)?.source_ref);
    };
    const refs = await of(shown.unfiled_urgent);
    expect(refs.filter((ref) => /^m-\d$/.test(ref)).sort()).toEqual(["m-1", "m-2", "m-3"]);
    expect(refs).toHaveLength(5); // and the one of the other mailbox, and the one of the file
    expect(shown.unfiled_urgent_more).toEqual([
      { source_id: id("SRC-A-GMAIL"), source_alias: "Gmail • Personal", count: 2 },
    ]);
    expect(shown.counts.processing_failures.value ?? 7).toBe(7);
    const list = await asPerson(
      "listAttention",
      "list_attention",
      { bucket: "processing_failures", snapshot: (await asPerson("getHome", "home", {}, after(10))).snapshot },
      after(10),
    );
    expect(list.data.unfiled_urgent).toHaveLength(7);
    expect(list.data).not.toHaveProperty("unfiled_urgent_more");
  });
});
