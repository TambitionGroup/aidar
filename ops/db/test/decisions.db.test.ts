// PA-02, API 05C, POST /proposals/{id}/decisions, with Data Design 09, "Proposals, revisions and lists", "Ending a change" and
// "An entry that starts in an AI client": what each decision writes, and what every refusal leaves untouched.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { itemCalls } from "./item-calls.ts";
import { type Given, proposalRows } from "./proposal-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, grantHealth, seedMember } from "./seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("decisions");
const DAY = "2027-03-10";
let owner: Actor;
let member: Actor;
let made: ReturnType<typeof proposalRows>;
beforeAll(async () => {
  owner = await newWorkspace(db.admin);
  member = (await seedMember(db.admin, owner, {})) as Actor;
  db.seed.actors.owner = owner;
  made = proposalRows(db.admin, owner);
  await keepSessions(db.admin);
});

// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely here, and its contract is checked over HTTP.
type Sent = { outcome: string; data: any; issues: any; current: any };
type Asked = { as?: Actor; on?: string; key?: string };
const rowsOf = async (text: string, ...values: unknown[]): Promise<Row[]> => (await db.admin.query(text, values)).rows;
/** One write of a route, at noon of the day unless the time is given. */
async function write(route: string, name: string, body: Row, { as = owner, on = DAY, key = randomUUID() }: Asked = {}) {
  await keepSessions(db.admin); // the day may be far from the one of the call before
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return callApi<Sent>(
    db.app,
    ["user", as.session, route],
    name,
    { request_key: key, fingerprint, ...body },
    { now: on.includes("T") ? on : `${on}T12:00:00-05:00`, mode: "write" },
  );
}
/** A decision on the present revision, unless the body names another. */
async function decide(id: string, decision: string, more: Row = {}, asked?: Asked) {
  const [row] = await rowsOf(
    "select current_revision_no as revision from life.proposal where proposal_id::text = $1",
    id,
  );
  return write(
    "rest:decideProposal",
    "api.decide_proposal",
    { id, decision, revision: row?.revision ?? 1, ...more },
    asked,
  );
}
const proposalOf = async (id: string) =>
  (await rowsOf("select * from life.proposal where proposal_id = $1", id))[0] as Row;
const decisionsOf = async (id: string) =>
  (await rowsOf("select * from life.proposal_decision where proposal_id = $1 order by decision_no", id)).map(
    (d) => `${d.revision_no} ${d.decision}${d.item_nos ? ` ${d.item_nos}` : ""}${d.reason ? `: ${d.reason}` : ""}`,
  );
const attemptsOf = async (id: string) =>
  (await rowsOf("select * from life.effect where proposal_id = $1 order by revision_no, item_no, attempt_no", id)).map(
    (f) =>
      `${f.revision_no}.${f.item_no}.${f.attempt_no} ${f.state}${f.ended_as ? ` ${f.ended_as} by ${f.ended_decision_no}` : ""}${f.late_open ? " late" : ""}`,
  );
const logOf = async (id: string) =>
  (
    await rowsOf(
      "select change_type from report.daily_log where object_id = $1 order by material_revision, recorded_at",
      id,
    )
  ).map((l) => l.change_type);
const auditOf = async (id: string) =>
  (await rowsOf("select * from ops.audit_event where object_id = $1 order by audit_id", id)).map(
    (a) => `${a.action} ${a.outcome} ${a.reason_code}`,
  );
const invalid = (path: (string | number)[], reason: string) => ({
  outcome: "invalid",
  issues: [{ path, reason: `issue.${reason}` }],
});
const stale = (fields: Row) => ({
  outcome: "stale_version",
  current: expect.objectContaining({ fields: expect.objectContaining(fields) }),
});
/** Everything in the tables that a decision writes, so that a refusal can be compared. */
const everything = async () =>
  rowsOf(
    `select (select count(*) from life.proposal_revision) as revisions, (select count(*) from life.proposal_decision) as decisions, (select count(*) from life.effect) as attempts,
       (select count(*) from life.effect_check) as checks, (select count(*) from life.obligation) as items, (select count(*) from life.event) as events, (select count(*) from ops.receipt) as receipts,
       (select count(*) from source.evidence) as evidence, (select count(*) from report.daily_log) as lines, (select count(*) from life.record_version) as versions,
       (select sum(row_version) from life.proposal) as proposals, (select count(*) from life.proposal where health_subject_id is not null) as marked`,
  );
/** Refuses each of these, and leaves everything as it was. */
async function refuses(id: string, cases: [decision: string, body: Row, answer: Row][], asked?: Asked) {
  const before = await everything();
  for (const [decision, body, answer] of cases)
    expect([decision, body, await decide(id, decision, body, asked)]).toEqual([
      decision,
      body,
      expect.objectContaining(answer),
    ]);
  expect(await everything()).toEqual(before);
}
const list = (...attempts: NonNullable<Given["attempts"]>): Given => ({
  ...{ state: "approved", approved: 1, items: attempts.map(() => ({})) },
  attempts: attempts.map((attempt, i) => ({ item: i + 1, ...attempt })),
});
/** An open item that a person entered, and what the person does with it on its own page. */
const calls = itemCalls(db);
const item = (title: string, values: Row = {}, marker: string[] | null = null) =>
  calls.make({ title, due_on: "2027-04-20", ...values }, { by: calls.session("owner"), marker });
const changeItem = (id: string, body: Row, asked: { key?: string } = {}) =>
  calls.send(id, body, { as: "owner", ...asked });
const itemOf = calls.itemOf;

describe("PA-02 approve a list", () => {
  it("makes one attempt for each item, and answers the same on a second call", async () => {
    const id = await made.proposal({
      items: [{ content: JSON.stringify({ title: "Item 1", carries: ["due_on"], note: "Paid" }) }, {}],
      expires_at: `${DAY}T23:00:00-05:00`,
    });
    const key = randomUUID();
    const first = await decide(id, "approve", {}, { key });
    expect(first).toMatchObject({
      outcome: "committed",
      data: {
        proposal_id: id,
        row_version: 2,
        revision: 1,
        decision: "approve",
        stage: "cannot_be_written",
        became: null,
        event: null,
        ended_changes: [],
      },
    });
    expect(await attemptsOf(id)).toEqual(["1.1.1 prepared", "1.2.1 prepared"]);
    const [effect] = await rowsOf("select * from life.effect where proposal_id = $1 order by item_no", id);
    expect(effect).toMatchObject({
      attempted_action: { note: "Paid" },
      writeback_kind: "original_copy",
      receipt_id: first.data.receipt_id,
    });
    expect(await proposalOf(id)).toMatchObject({ state: "approved", row_version: 2, expires_at: null });
    expect([await decisionsOf(id), await logOf(id), await auditOf(id)]).toEqual([
      ["1 approve"],
      ["proposal.approved"],
      ["decide_proposal committed approve"],
    ]);
    const before = await everything();
    expect(await decide(id, "approve", {}, { key })).toEqual({ outcome: "replay", data: first.data });
    expect(await decide(id, "approve", { similar_seen: [] }, { key })).toEqual({ outcome: "conflict_key" });
    expect(await everything()).toEqual(before);
  });

  it("binds the decision to the revision and to the state that the page showed", async () => {
    const id = await made.proposal({ items: [{}], revisions: 2 });
    await refuses(id, [
      ["approve", { revision: 1 }, stale({ revision: 2, state: "proposed", because: "newer_revision" })],
      ["approve", { revision: 3 }, stale({ revision: 2, because: "newer_revision" })],
      ["approve", { target: { kind: "event", id: randomUUID(), version: 1 } }, invalid(["target"], "not_allowed")],
      ["approve", { concerns_health_of: owner.self }, invalid(["concerns_health_of"], "not_allowed")],
      ["withdraw", {}, invalid(["decision"], "not_allowed")],
      ["decline", {}, invalid(["decision"], "not_allowed")],
    ]);
    const done = await made.proposal({ ...list({ state: "prepared" }) });
    await refuses(done, [
      ["approve", {}, stale({ revision: 1, state: "approved" })],
      ["reject", {}, stale({ revision: 1, state: "approved" })],
      ["correct", { changes: { left_out: [1] } }, invalid(["decision"], "not_allowed")],
    ]);
  });

  it("is refused for somebody without the right, and says nothing about one that they may not see", async () => {
    const marked = await made.proposal({ items: [{}], health_subject_id: owner.self });
    const entry = await made.proposal({ kind: "entry", content: { fields: { what: "Call the school" } } });
    const other = await made.proposal({ items: [{}] });
    const notFound = { outcome: "not_found" };
    await refuses(marked, [["approve", {}, notFound]], { as: member });
    await refuses(entry, [["approve", {}, notFound]], { as: member });
    await refuses(randomUUID(), [["approve", {}, notFound]]);
    await refuses("no-such-id", [["approve", {}, notFound]]);
    await refuses(other, [["approve", {}, notFound]], { as: db.seed.actors["U-B1"] as Actor });
    const { evidence_id } = await made.rows.make("source.evidence", { availability: "revoked" });
    const gone = await made.proposal({ kind: "appointment", evidence: evidence_id as string });
    await refuses(gone, [
      ["approve", {}, notFound],
      ["reject", {}, notFound],
    ]);
  });
});

describe("PA-02 approve an appointment", () => {
  const appointment = (content: Row, more: Given = {}) =>
    made.proposal({ kind: "appointment", title: "Dentist", content, expires_at: "2027-06-01T00:00:00Z", ...more });
  const madeOf = async (event: string) => {
    const [version] = await rowsOf(
      "select title, starts_at, ends_at, source_zone, fields, change_key from life.event_version where event_id = $1",
      event,
    );
    const [open] = await rowsOf(
      `select o.title, o.due_on::text, o.due_at, o.domain, o.health_subject_id, (select r.remind_on::text from life.reminder r where r.obligation_id = o.obligation_id) as remind_on
       from life.obligation o where o.event_id = $1`,
      event,
    );
    const [event_row] = await rowsOf(
      "select kind, state, domain, health_subject_id from life.event where event_id = $1",
      event,
    );
    return { version, open, event: event_row };
  };

  it("makes the event, one open item and one reminder", async () => {
    const evidence = (await made.rows.make("source.evidence", { kind: "operator_readback" })).evidence_id as string;
    const id = await appointment(
      { start: "2027-04-20T14:00:00-04:00", end: "2027-04-20T15:00:00-04:00", zone: "America/Toronto" },
      { evidence },
    );
    const { data } = await decide(id, "approve");
    expect(data).toMatchObject({ stage: "recorded", became: null, event: { row_version: 1 } });
    expect(await madeOf(data.event.id)).toMatchObject({
      event: { kind: "calendar_entry", state: "confirmed", domain: "personal" },
      version: {
        title: "Dentist",
        starts_at: new Date("2027-04-20T18:00:00Z"),
        ends_at: new Date("2027-04-20T19:00:00Z"),
        source_zone: "America/Toronto",
        change_key: "event.created",
      },
      open: { title: "Dentist", due_on: null, due_at: new Date("2027-04-20T18:00:00Z"), remind_on: "2027-04-13" },
    });
    expect(await proposalOf(id)).toMatchObject({ state: "approved", event_id: data.event.id, expires_at: null });
    expect(
      await rowsOf("select evidence_id, role from life.event_evidence where event_id = $1", data.event.id),
    ).toEqual([{ evidence_id: evidence, role: "notice" }]);
  });

  it.each([
    ["2027-03-17", "2027-03-10"],
    ["2027-03-16", "2027-03-15"],
    ["2027-03-11", "2027-03-10"],
    ["2027-03-10", "2027-03-10"],
  ])("on %s it reminds on %s", async (start, remind_on) => {
    const { data } = await decide(await appointment({ start }), "approve");
    expect(await madeOf(data.event.id)).toMatchObject({
      version: { starts_at: null, source_zone: null, fields: { first: start, last: start } },
      open: { due_on: start, due_at: null, remind_on },
    });
  });

  it("gives what it makes the person that the proposal names", async () => {
    const marked = { title: "Sample visit", health_subject_id: owner.self, service_code: "SVC-05" };
    const id = await appointment({ start: "2027-04-20" }, marked);
    const { data } = await decide(id, "approve");
    expect(await madeOf(data.event.id)).toMatchObject({
      event: { domain: "health", health_subject_id: owner.self },
      open: { domain: "health", health_subject_id: owner.self },
    });
  });

  it("is refused past its time, and without a start", async () => {
    const dropped = stale({ state: "dropped", because: "dropped" });
    const late = await appointment({ start: "2027-04-20" }, { expires_at: `${DAY}T12:00:00-05:00` });
    await refuses(late, [
      ["approve", {}, dropped],
      ["correct", { changes: { change: { text: "Other" } } }, dropped],
      ["decline", {}, dropped],
    ]);
    await refuses(await appointment({ start: null }), [
      ["approve", {}, invalid(["changes", "change", "start"], "missing")],
      ["approve", { scope: "all" }, invalid(["scope"], "not_allowed")],
      ["reject", {}, invalid(["decision"], "not_allowed")],
    ]);
  });
});

describe("PA-02 approve what was said", () => {
  const said = (fields: Row, more: Given = {}) =>
    made.proposal({ kind: "entry", title: String(fields.what ?? "Sample"), content: { fields }, ...more });

  it("makes the record once, with the person as its witness", async () => {
    const id = await said({ what: "Renew the parking permit", due: "2027-04-20", remind_on: "2027-04-10" });
    const { data } = await decide(id, "approve");
    expect(data).toMatchObject({ stage: "recorded", became: { kind: "deadline", row_version: 1 }, event: null });
    expect(await itemOf(data.became.id)).toMatchObject({ title: "Renew the parking permit", due_on: "2027-04-20" });
    expect(await proposalOf(id)).toMatchObject({
      record_kind: "deadline",
      record_id: data.became.id,
      state: "approved",
    });
    expect(await rowsOf("select kind, stated_by from source.evidence where written_for = $1", data.became.id)).toEqual([
      { kind: "user_statement", stated_by: owner.account },
    ]);
  });

  it("asks when a similar one exists, and joins the one that the person picks", async () => {
    const first = await item("Return the library books");
    const id = await said({ what: "Return the library books", due: "2027-04-21" });
    const similar = expect.arrayContaining([expect.objectContaining({ id: first })]);
    await refuses(id, [
      ["approve", {}, stale({ because: "similar_exists", similar })],
      ["approve", { similar_seen: [randomUUID()] }, stale({ because: "similar_exists", similar })],
      ["approve", { link_to: randomUUID() }, invalid(["link_to"], "not_allowed")],
    ]);
    expect((await decide(id, "approve", { link_to: first })).data.became.id).toBe(first);
    const second = await said({ what: "Return the library books", due: "2027-04-22" });
    const { data } = await decide(second, "approve", { similar_seen: [first] });
    expect(data.became.id).not.toBe(first);
  });

  it("names every field that is missing, and a field that the sheet refuses", async () => {
    await refuses(await said({ due: "2027-04-20" }), [
      ["approve", {}, invalid(["changes", "entry", "fields", "what"], "missing")],
    ]);
    await refuses(await said({ what: "Reminded too late", due: "2027-04-20", remind_on: "2027-04-21" }), [
      ["approve", {}, invalid(["changes", "entry", "fields", "remind_on"], "out_of_range")],
    ]);
  });

  it("marks the proposal and the record when the person says whose health it concerns", async () => {
    const id = await said({ what: "Collect the sample results", due: "2027-04-20" });
    const { data } = await decide(id, "approve", { concerns_health_of: owner.self });
    expect(await proposalOf(id)).toMatchObject({ health_subject_id: owner.self });
    expect(await itemOf(data.became.id)).toMatchObject({ health_subject_id: owner.self, domain: "health" });
    // Nobody is added to a marked one, and a refusal after the marker takes the marker back.
    const refused = await said({ what: "Reminded after its day", due: "2027-04-20", remind_on: "2027-04-21" });
    await refuses(
      refused,
      [
        [
          "approve",
          { concerns_health_of: owner.self },
          invalid(["changes", "entry", "fields", "remind_on"], "out_of_range"),
        ],
        ["approve", { concerns_health_of: randomUUID() }, { outcome: "denied" }],
      ].map((c) => c as [string, Row, Row]),
    );
    const marked = await said(
      { what: "Ask for the sample letter", due: "2027-04-20" },
      { health_subject_id: owner.self },
    );
    await refuses(marked, [
      ["approve", { concerns_health_of: randomUUID() }, invalid(["concerns_health_of"], "other_person")],
    ]);
    expect((await decide(marked, "approve")).data.stage).toBe("recorded");
  });
});

describe("PA-02 approve a change of a record", () => {
  const change = async (id: string, action: string, fields: Row = {}, more: Given = {}) =>
    made.proposal({
      ...{ kind: "entry", entry_type: "change", title: "Change", ...more },
      content: {
        record: { kind: "deadline", id, version: (await itemOf(id)).row_version },
        action,
        fields,
      },
    });

  it("corrects, ends, cancels, opens again and withdraws by the functions of the page", async () => {
    const id = await item("Pay the sample bill");
    const corrected = await change(id, "correct", { due: "2027-04-25" });
    expect((await decide(corrected, "approve")).data).toMatchObject({
      became: { kind: "deadline", id, row_version: 2 },
      stage: "recorded",
    });
    expect(await itemOf(id)).toMatchObject({ due_on: "2027-04-25", state: "open" });
    await decide(await change(id, "done", { done_on: "2027-03-09" }), "approve");
    expect(await itemOf(id)).toMatchObject({ state: "done", done_on: "2027-03-09" });
    await decide(await change(id, "reopen"), "approve");
    expect(await itemOf(id)).toMatchObject({ state: "open" });
    await decide(await change(id, "withdraw"), "approve");
    expect(await itemOf(id)).toMatchObject({ state: "withdrawn", row_version: 5 });
    expect(await calls.actions(id)).toEqual(["1 entered", "2 corrected", "3 done", "4 reopened", "5 withdrawn"]);
    // The person gave no reason, so the words of the proposal stand there.
    expect((await calls.versions(id)).at(-1)).toMatchObject({ action: "withdrawn", reason: "Change" });
  });

  it("asks which ones of an item that repeats are cancelled", async () => {
    const evidence = await calls.said("owner");
    const id = await calls.make(
      {
        title: "Service the sample boiler",
        due_on: "2027-04-20",
        repeat_every: 12,
        repeat_unit: "month",
        repeat_from: "due",
        repeat_evidence_id: evidence,
      },
      { by: calls.session("owner") },
    );
    const proposal = await change(id, "cancel");
    await refuses(proposal, [["approve", {}, invalid(["scope"], "scope_needed")]]);
    expect((await decide(proposal, "approve", { scope: "all" })).outcome).toBe("committed");
    expect(await rowsOf("select 1 from life.obligation where previous_id = $1", id)).toEqual([]);
  });

  it("is out of date when the record changed in what it carries, and not otherwise", async () => {
    const id = await item("Send the sample form");
    const proposal = await change(id, "correct", { due: "2027-04-25" });
    await changeItem(id, { action: "correct", changes: { priority: "high" } });
    const other = await change(id, "correct", { due: "2027-04-26" });
    await changeItem(id, { action: "correct", changes: { due: "2027-04-22" } });
    for (const each of [proposal, other]) await refuses(each, [["approve", {}, stale({ because: "record_changed" })]]);
    // A correction takes the record as it is now.
    await decide(other, "correct", { changes: { entry: { type: "deadline", fields: { due: "2027-04-27" } } } });
    expect((await decide(other, "approve")).outcome).toBe("committed");
    expect(await itemOf(id)).toMatchObject({ due_on: "2027-04-27", priority: "high" });
  });

  it("never writes the words of a marked change into a record that is not marked with the same people", async () => {
    const id = await item("Ask about the other sample letter");
    const proposal = await change(id, "correct", { what: "Ask about the sample" }, { health_subject_id: owner.self });
    await refuses(proposal, [["approve", {}, invalid(["decision"], "other_person")]]);
    // An ID is the same one in capital letters.
    const capitals = await change(
      id.toUpperCase(),
      "correct",
      { what: "Ask about it" },
      { health_subject_id: owner.self },
    );
    await refuses(capitals, [["approve", {}, invalid(["decision"], "other_person")]]);
  });

  it("marks the record together with the proposal, and then changes it", async () => {
    const id = await item("Ask about the sample letter");
    const proposal = await change(id, "correct", { due: "2027-04-25" });
    const { data } = await decide(proposal, "approve", { concerns_health_of: owner.self });
    expect(data.became.row_version).toBe(3);
    expect(await itemOf(id)).toMatchObject({ health_subject_id: owner.self, due_on: "2027-04-25" });
    expect(await calls.actions(id)).toEqual(["1 entered", "2 classified", "3 corrected"]);
  });
});

describe("PA-02 approve a rule", () => {
  const rule = (content: Row, more: Given = {}) => made.proposal({ kind: "rule", title: "Rule", content, ...more });
  const ruleOf = async (id: string) =>
    (await rowsOf("select rule_text, status, scope, row_version from ops.rules where rule_id = $1", id))[0];

  it("saves it, and switches it on only when the person says so", async () => {
    const fields = { what: "Put school mail first", scope: { kind: "everything" } };
    const { data } = await decide(await rule({ action: "new", fields }), "approve");
    expect(data).toMatchObject({ became: { kind: "rule", row_version: 1 }, stage: "recorded" });
    expect(await ruleOf(data.became.id)).toMatchObject({ rule_text: fields.what, status: "proposed" });
    const active = (await decide(await rule({ fields }), "approve", { activate: true })).data.became.id;
    expect(await ruleOf(active)).toMatchObject({ status: "active" });
    const next = async (action: string, more: Row = {}) => {
      const version = (await ruleOf(active))?.row_version;
      return decide(await rule({ action, rule: { id: active, version }, ...more }), "approve");
    };
    expect((await next("change", { fields: { what: "Put sport last" } })).data.became.row_version).toBe(2);
    expect((await next("pause")).outcome).toBe("committed");
    expect(await ruleOf(active)).toMatchObject({ rule_text: "Put sport last", status: "paused" });
    await next("resume");
    expect(await ruleOf(active)).toMatchObject({ status: "active" });
    const old = await rule({ action: "pause", rule: { id: active.toUpperCase(), version: 1 } });
    await refuses(old, [["approve", {}, stale({ because: "record_changed" })]]);
    const fresh = await rule({ action: "pause", rule: { id: active, version: 4 } });
    await refuses(fresh, [["approve", { activate: true }, invalid(["activate"], "not_allowed")]]);
  });

  it("never writes the words of a marked rule where somebody without the right could read them", async () => {
    // A rule carries one person or none. The words of a proposal about more people would lose one of them.
    const [child] = await rowsOf(
      `insert into access.subject (tenant_id, kind, display_alias, managed_by_account_id) values ($1, 'dependent', 'Child', $2) returning subject_id`,
      owner.tenant,
      owner.account,
    );
    const id = child?.subject_id as string;
    for (const purpose of ["health.read", "health.write"] as const)
      await grantHealth(db.admin, owner, owner, id, purpose);
    const both = { health_subject_id: owner.self, health_also: `{${id}}` };
    const refused = invalid(["decision"], "other_person");
    await refuses(await rule({ fields: { what: "Ask about both samples" } }, both), [["approve", {}, refused]]);
    const plain = (await decide(await rule({ fields: { what: "Say less" } }), "approve")).data.became.id;
    const own = (
      await decide(await rule({ fields: { what: "Say more" } }, { health_subject_id: owner.self }), "approve")
    ).data.became.id;
    const change = (rule_id: string, more: Given) =>
      rule({ action: "change", rule: { id: rule_id, version: 1 }, fields: { what: "Ask about the sample" } }, more);
    for (const each of [plain, plain.toUpperCase()])
      await refuses(await change(each, { health_subject_id: owner.self }), [["approve", {}, refused]]);
    await refuses(await change(own, both), [["approve", {}, refused]]);
    const mine = { health_subject_id: owner.self };
    expect((await decide(await change(own, mine), "approve")).outcome).toBe("committed");
    // A rule that is not there is answered as for a proposal without a marker.
    const gone = randomUUID();
    const answer = await decide(await change(gone, {}), "approve");
    expect(answer.outcome).not.toBe("committed");
    expect((await decide(await change(gone, mine), "approve")).outcome).toBe(answer.outcome);
    // An item about both people may take the words about one of them.
    const shared = await item("Collect the winter tyres", {}, [owner.self, id]);
    const record = { kind: "deadline", id: shared, version: (await itemOf(shared)).row_version };
    const content = { record, action: "correct", fields: { what: "Collect four winter tyres" } };
    const words = await made.proposal({ kind: "entry", entry_type: "change", title: "Change", content, ...mine });
    expect(await decide(words, "approve")).toMatchObject({ outcome: "committed" });
  });

  it("takes only the marker as a correction", async () => {
    const id = await rule({ fields: { what: "Say less about samples" } });
    await refuses(id, [
      ["correct", {}, invalid(["changes"], "missing")],
      ["correct", { changes: { entry: { type: "deadline", fields: {} } } }, invalid(["changes"], "not_allowed")],
      ["approve", { checked_on: DAY }, invalid(["checked_on"], "not_allowed")],
    ]);
    const { data } = await decide(id, "correct", { concerns_health_of: owner.self });
    expect(data).toMatchObject({ revision: 2, stage: "awaits_you" });
    const became = (await decide(id, "approve")).data.became.id;
    expect(await rowsOf("select subject_id, rule_text from ops.local_rules where local_rule_id = $1", became)).toEqual([
      { subject_id: owner.self, rule_text: "Say less about samples" },
    ]);
  });
});

describe("PA-02 correct, reject and decline", () => {
  it("makes the next revision, and leaves the one before as it was", async () => {
    const id = await made.proposal({
      kind: "entry",
      title: "Call the school",
      content: { fields: { what: "Call the school", due: "2027-04-20", priority: "high" } },
    });
    const fields = { what: "Call the other school", priority: null };
    const { data } = await decide(id, "correct", {
      changes: { entry: { type: "deadline", fields } },
      reason: "Wrong school",
    });
    expect(data).toMatchObject({ revision: 2, row_version: 2, stage: "awaits_you", became: null });
    const revisions = await rowsOf(
      "select revision_no, title, content -> 'fields' as fields, evidence_id from life.proposal_revision where proposal_id = $1 order by 1",
      id,
    );
    expect(revisions).toEqual([
      {
        revision_no: 1,
        title: "Call the school",
        fields: { what: "Call the school", due: "2027-04-20", priority: "high" },
        evidence_id: null,
      },
      {
        revision_no: 2,
        title: "Call the other school",
        fields: { what: "Call the other school", due: "2027-04-20" },
        evidence_id: null,
      },
    ]);
    expect([await decisionsOf(id), await logOf(id)]).toEqual([["1 correct: Wrong school"], ["proposal.corrected"]]);
    await refuses(id, [
      ["approve", { revision: 1 }, stale({ because: "newer_revision" })],
      [
        "correct",
        { changes: { entry: { type: "expense", fields: {} } } },
        invalid(["changes", "entry", "type"], "not_allowed"),
      ],
      ["correct", { changes: { left_out: [1] } }, invalid(["changes"], "not_allowed")],
    ]);
    expect((await decide(id, "reject", { reason: "Not needed" })).data).toMatchObject({
      stage: "rejected",
      revision: 2,
    });
    await refuses(id, [
      ["approve", {}, stale({ state: "rejected" })],
      ["reject", {}, stale({ state: "rejected" })],
    ]);
  });

  it("leaves items out of a list that waits, and the others keep their numbers", async () => {
    const id = await made.proposal({ items: [{}, {}, {}] });
    await refuses(id, [
      ["correct", { changes: { left_out: [4] } }, invalid(["changes", "left_out"], "not_allowed")],
      ["correct", { changes: { left_out: [1, 2, 3] } }, invalid(["changes", "left_out"], "out_of_range")],
    ]);
    await decide(id, "correct", { changes: { left_out: [2, 2] } });
    await decide(id, "approve");
    expect(await attemptsOf(id)).toEqual(["2.1.1 prepared", "2.3.1 prepared"]);
  });

  it("moves an appointment that waits, and refuses a time that cannot be", async () => {
    const id = await made.proposal({
      kind: "appointment",
      title: "Dentist",
      content: { start: "2027-04-20T14:00:00-04:00", end: "2027-04-20T15:00:00-04:00", zone: "America/Toronto" },
    });
    const change = (c: Row) => ({ changes: { change: c } });
    await refuses(id, [
      ["correct", change({ end: "2027-04-20T13:00:00-04:00" }), invalid(["changes", "change", "end"], "out_of_range")],
      [
        "correct",
        change({ start: "2027-04-21T14:00:00-04:00" }),
        invalid(["changes", "change", "end"], "out_of_range"),
      ],
      ["correct", change({ end: "2027-04-21" }), invalid(["changes", "change", "end"], "out_of_range")],
      ["correct", change({ scope: "series" }), invalid(["changes", "change", "scope"], "not_allowed")],
      ["correct", change({ target: randomUUID() }), invalid(["changes", "change", "target"], "target_not_allowed")],
    ]);
    await decide(id, "correct", change({ start: "2027-04-21", text: "Dentist, second visit" }));
    const { data } = await decide(id, "approve");
    expect(
      (await rowsOf("select title, fields from life.event_version where event_id = $1", data.event.id))[0],
    ).toEqual({
      title: "Dentist, second visit",
      fields: { first: "2027-04-21", last: "2027-04-21" },
    });
    const declined = await made.proposal({ kind: "appointment", content: { start: "2027-04-20" } });
    expect((await decide(declined, "decline")).data.stage).toBe("declined");
    expect(await logOf(declined)).toEqual(["proposal.declined"]);
  });

  it("goes back to the revision that was approved when its correction is rejected", async () => {
    const id = await made.proposal({
      kind: "calendar_change",
      ...list({ state: "hold" }),
      items: [],
      attempts: [{ state: "hold" }],
    });
    await db.admin.query("update life.proposal set state = 'proposed' where proposal_id = $1", [id]);
    await made.rows.make("life.proposal_revision", {
      proposal_id: id,
      revision_no: 2,
      title: "Second",
      content: "{}",
      digest: Buffer.alloc(32),
    });
    await db.admin.query("update life.proposal set current_revision_no = 2 where proposal_id = $1", [id]);
    await refuses(id, [["decline", {}, invalid(["decision"], "not_allowed")]]);
    expect((await decide(id, "reject")).data).toMatchObject({ revision: 1, stage: "cannot_be_written" });
    expect(await proposalOf(id)).toMatchObject({ state: "approved", current_revision_no: 1 });
  });
});

describe("PA-02 check, retry, withdraw and close", () => {
  it("asks for one check at a time, and again after thirty days", async () => {
    const id = await made.proposal(list({ state: "uncertain" }, { state: "verified" }));
    await refuses(id, [
      ["check", {}, invalid(["items"], "item_required")],
      ["check", { items: [1, 2] }, invalid(["items", 1], "not_allowed")],
      ["check", { items: [7] }, invalid(["items", 0], "not_allowed")],
      ["retry", { items: [1] }, invalid(["items", 0], "check_needed")],
    ]);
    expect((await decide(id, "check", { items: [1] })).data.stage).toBe("outcome_unknown");
    await refuses(id, [["check", { items: [1] }, invalid(["items", 0], "not_allowed")]]);
    expect((await decide(id, "check", { items: [1] }, { on: "2027-04-10" })).outcome).toBe("committed");
    expect([await logOf(id), (await auditOf(id)).length]).toEqual([[], 2]);
  });

  it("tries again only after a check that found nothing", async () => {
    const id = await made.proposal(
      list(
        { state: "failed", check: "absent" },
        { state: "uncertain", check: "absent" },
        { state: "failed", check: "different" },
        { state: "failed" },
      ),
    );
    await refuses(id, [
      [
        "retry",
        { items: [1, 3, 4] },
        {
          ...invalid([], ""),
          issues: [
            { path: ["items", 1], reason: "issue.check_needed" },
            { path: ["items", 2], reason: "issue.check_needed" },
          ],
        },
      ],
    ]);
    expect((await decide(id, "retry", { items: [2, 1] })).data.stage).toBe("failed");
    expect(await attemptsOf(id)).toEqual([
      "1.1.1 failed",
      "1.1.2 prepared",
      "1.2.1 uncertain",
      "1.2.2 prepared",
      "1.3.1 failed",
      "1.4.1 failed",
    ]);
  });

  it("does not try again with words from before the marker, or for a record that changed", async () => {
    const marked = await made.proposal({
      kind: "calendar_change",
      state: "approved",
      approved: 1,
      attempts: [{ state: "failed", check: "absent" }],
    });
    await db.admin.query("update life.proposal set health_subject_id = $2 where proposal_id = $1", [
      marked,
      owner.self,
    ]);
    await refuses(marked, [
      ["retry", {}, stale({ because: "text_needed" })],
      ["retry", { items: [1] }, invalid(["items"], "not_allowed")],
    ]);
    const id = await item("Keep the sample receipt");
    const old = await made.proposal({
      ...list({ state: "failed", check: "absent" }, { state: "failed", check: "absent" }),
      items: [
        {
          object_kind: "deadline",
          object_id: id,
          record_version: 1,
          content: JSON.stringify({ title: "Receipt", carries: ["due_on"] }),
        },
        {},
      ],
    });
    await changeItem(id, { action: "correct", changes: { due: "2027-04-25" } });
    await refuses(old, [["retry", { items: [1, 2] }, stale({ because: "record_changed", items: [1] })]]);
    expect((await decide(old, "retry", { items: [2] })).outcome).toBe("committed");
  });

  it("withdraws what was not written, and says where the proposal stands then", async () => {
    const id = await made.proposal(
      list({ state: "prepared" }, { state: "hold" }, { state: "verified" }, { state: "failed" }),
    );
    await refuses(id, [
      ["withdraw", { items: [3] }, invalid(["items", 0], "not_allowed")],
      ["withdraw", { keep: "provider" }, invalid(["keep"], "not_allowed")],
    ]);
    expect((await decide(id, "withdraw", { reason: "Not now" })).data).toMatchObject({
      stage: "failed",
      row_version: 2,
    });
    expect([await decisionsOf(id), await logOf(id)]).toEqual([
      ["1 approve", "1 withdraw 1,2: Not now"],
      ["proposal.withdrawn"],
    ]);
    expect(await attemptsOf(id)).toEqual([
      "1.1.1 prepared withdrawn by 2",
      "1.2.1 hold withdrawn by 2",
      "1.3.1 verified",
      "1.4.1 failed",
    ]);
    await refuses(id, [["withdraw", {}, invalid(["decision"], "not_allowed")]]);
    expect((await decide(id, "close", { items: [4] })).data.stage).toBe("confirmed");
    const all = await made.proposal(list({ state: "prepared" }, { state: "hold" }));
    expect((await decide(all, "withdraw")).data.stage).toBe("withdrawn");
    expect(await proposalOf(all)).toMatchObject({ state: "withdrawn" });
    const closed = await made.proposal(list({ state: "failed" }));
    expect((await decide(closed, "close", { items: [1] })).data.stage).toBe("closed");
    expect([await proposalOf(closed), await logOf(closed)]).toMatchObject([{ state: "closed" }, ["proposal.closed"]]);
  });

  it("asks for one check of a prepared entry that a client can have received", async () => {
    const { external_target_id } = await made.rows.make("life.external_target", {});
    const id = await made.proposal({
      kind: "calendar_change",
      state: "approved",
      approved: 1,
      attempts: [{ state: "prepared" }],
    });
    await db.admin.query("update life.effect set external_target_id = $2 where proposal_id = $1", [
      id,
      external_target_id,
    ]);
    const checksOf = (proposal: string) =>
      rowsOf(
        "select k.check_no, k.checked_at from life.effect_check k join life.effect f using (tenant_id, effect_id) where f.proposal_id = $1",
        proposal,
      );
    await decide(id, "withdraw");
    expect(await checksOf(id)).toEqual([{ check_no: 1, checked_at: null }]);
    // What failed or was held was reported, so nobody has to look.
    for (const [state, decision] of [
      ["failed", "close"],
      ["hold", "withdraw"],
    ] as const) {
      const other = await made.proposal({
        ...{ kind: "calendar_change", state: "approved", approved: 1, attempts: [{ state }] },
      });
      await db.admin.query("update life.effect set external_target_id = $2 where proposal_id = $1", [
        other,
        external_target_id,
      ]);
      expect((await decide(other, decision)).outcome).toBe("committed");
      expect(await checksOf(other)).toEqual([]);
    }
  });

  it("closes one that was written after it was withdrawn", async () => {
    const id = await made.proposal({
      ...list({ state: "verified", ended: "withdrawn", late: true }),
      state: "withdrawn",
    });
    expect((await decide(id, "close", { items: [1] })).data.stage).toBe("closed");
    expect(await attemptsOf(id)).toEqual(["1.1.1 verified closed by 2"]);
  });
});

describe("PA-02 a record that a person corrects or withdraws", () => {
  const over = async (id: string, carries: string[] | undefined, ...attempts: NonNullable<Given["attempts"]>) =>
    made.proposal({
      ...list(...attempts),
      items: attempts.map((_, i) => ({
        ...{ object_kind: "deadline", object_id: id, record_version: 1 },
        content: JSON.stringify({ title: `Item ${i + 1}`, ...(carries ? { carries } : {}) }),
      })),
    });

  it("ends the changes that wait and carry what it changed, in the same receipt", async () => {
    const id = await item("File the sample letter");
    const due = await over(
      id,
      ["due_on"],
      { state: "prepared" },
      { state: "hold" },
      { state: "verified" },
      { state: "failed" },
      { state: "uncertain" },
    );
    const all = await over(id, undefined, { state: "prepared" });
    const other = await over(id, ["priority"], { state: "prepared" });
    const waits = await made.proposal({
      items: [{ object_kind: "deadline", object_id: id, record_version: 1, content: "{}" }],
    });
    const key = randomUUID();
    const body = { action: "correct", changes: { due: "2027-04-25" }, expected_version: 1 };
    const sent = await changeItem(id, body, { key });
    const ended = [
      { proposal: due, item: 1, title: { text: "Item 1" } },
      { proposal: due, item: 2, title: { text: "Item 2" } },
      { proposal: all, item: 1, title: { text: "Item 1" } },
    ];
    expect(sent.data.ended_changes).toHaveLength(3);
    expect(sent.data.ended_changes).toEqual(expect.arrayContaining(ended));
    expect(await changeItem(id, body, { key })).toMatchObject({
      outcome: "replay",
      data: { ended_changes: sent.data.ended_changes },
    });
    expect(await decisionsOf(due)).toEqual(["1 approve", "1 withdraw 1,2: record_version:2"]);
    expect(await attemptsOf(due)).toEqual([
      "1.1.1 prepared withdrawn by 2",
      "1.2.1 hold withdrawn by 2",
      "1.3.1 verified",
      "1.4.1 failed",
      "1.5.1 uncertain",
    ]);
    expect([
      await proposalOf(due),
      await proposalOf(all),
      await proposalOf(other),
      await proposalOf(waits),
    ]).toMatchObject([
      { state: "approved", row_version: 2 },
      { state: "withdrawn", row_version: 2 },
      { state: "approved", row_version: 1 },
      { state: "proposed", row_version: 1 },
    ]);
    expect(await logOf(all)).toEqual(["proposal.withdrawn"]);
    await refuses(waits, [["approve", {}, stale({ because: "record_changed", items: [1] })]]);
    expect((await changeItem(id, { action: "withdraw", reason: "Entered twice" })).data.ended_changes).toEqual([
      { proposal: other, item: 1, title: { text: "Item 1" } },
    ]);
  });

  it("says them too when the change was approved as a proposal", async () => {
    const id = await item("Post the sample parcel");
    const waits = await over(id, ["due_on"], { state: "prepared" });
    const change = await made.proposal({
      ...{ kind: "entry", entry_type: "change" },
      content: { record: { kind: "deadline", id, version: 1 }, action: "correct", fields: { due: "2027-04-25" } },
    });
    expect((await decide(change, "approve")).data.ended_changes).toEqual([
      { proposal: waits, item: 1, title: { text: "Item 1" } },
    ]);
  });

  it("gives no words of a list that somebody's health is in", async () => {
    const id = await item("Ask for the sample copy");
    const waits = await over(id, ["due_on"], { state: "prepared" });
    await db.admin.query("update life.proposal set health_subject_id = $2 where proposal_id = $1", [waits, owner.self]);
    const { data } = await changeItem(id, { action: "correct", changes: { due: "2027-04-25" } });
    expect(data.ended_changes).toEqual([{ proposal: waits, item: 1, title: { neutral_key: "title.health_change" } }]);
  });

  it("leaves the changes alone when only the marker was set", async () => {
    const id = await item("Keep the sample note");
    const waits = await over(id, undefined, { state: "prepared" });
    expect(
      await write("rest:setHealthMarker", "api.set_health_marker", {
        kind: "deadline",
        id,
        expected_version: 1,
        action: "set",
        subject: owner.self,
      }),
    ).toMatchObject({ outcome: "committed" });
    expect(await calls.actions(id)).toEqual(["1 entered", "2 classified"]);
    expect(await attemptsOf(waits)).toEqual(["1.1.1 prepared"]);
    const { event_id } = await made.rows.make("life.event", { kind: "invoice", state: "confirmed" });
    const version = { event_id, version_no: 1, title: "A sample invoice", state: "confirmed", fields: "{}" };
    await made.rows.make("life.event_version", version);
    const event = await made.proposal({
      ...list({ state: "prepared" }),
      items: [{ object_kind: "event", object_id: event_id, record_version: 1, content: '{"title": "Invoice"}' }],
    });
    expect(
      await write("rest:setHealthMarker", "api.set_health_marker", {
        ...{ kind: "event", id: event_id, expected_version: 1, action: "set", subject: owner.self },
      }),
    ).toMatchObject({ outcome: "committed" });
    expect(
      await rowsOf("select change_key from life.event_version where event_id = $1 and version_no = 2", event_id),
    ).toEqual([{ change_key: "event.classified" }]);
    expect(await attemptsOf(event)).toEqual(["1.1.1 prepared"]);
  });
});
