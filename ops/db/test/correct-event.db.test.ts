// PA-02, PATCH /events/{id}: a person corrects an entry of the log, a case, or the dates and the state of an event that a
// source made. Synthetic values only.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Answer, invalid, type Near, recordCalls } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("correct_event");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { ask, entered, page, shown, withdraw, rows, row, versions, receipt } = recordCalls(db);
const { itemOf, reminders, logged, make } = itemCalls(db);
beforeAll(async () => {
  await keepSessions(db.admin);
  db.seed.actors.other = (await seedMember(db.admin, who("U-A1"), {})) as Actor;
  db.seed.actors.reader = (await seedMember(db.admin, who("U-A1"), { "health.read": [person("S-A3")] })) as Actor;
});

type Corrected = Omit<Answer, "data"> & { data: Row; current: { fields: { similar?: Near[] } } };
type Asked = { as?: string; on?: string; key?: string };
const version = async (id: string) =>
  (await db.admin.query("select row_version as no from life.event where event_id::text = $1", [id])).rows[0]?.no ?? 1;
/** PATCH /events/{id}, with the present version unless another is named. */
const patch = async (id: string, changes: Row, more: Row = {}, asked: Asked = {}) =>
  ask<Corrected>(
    ...(["correctEvent", "correct_event"] as const),
    { id, expected_version: await version(id), changes, reason: "Said it wrong", ...more },
    ...[asked, "write" as const],
  );
const refused = (field: string, reason: string) => invalid(["changes", field], reason);
const present = async (id: string): Promise<Row> =>
  (
    await db.admin.query(
      `select e.state, e.row_version as no, e.domain, e.subject_id, e.service_code, ops.marker_key(e.health_subject_id, e.health_also) as persons, v.title, v.starts_at, v.source_zone,
         v.due_on::text as due, v.fields, v.change_key, v.reason from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = $1`,
      [id],
    )
  ).rows[0];
const links = async (id: string): Promise<string[]> =>
  (
    await db.admin.query(
      `select v.title || ' ' || l.part || ' ' || l.decision as line from knowledge.case_link l join life.event_version v on v.event_id = l.case_id and v.version_no = 1
       where l.event_id = $1 order by 1`,
      [id],
    )
  ).rows.map(({ line }) => line);
const supported = async (id: string) => {
  const { evidence_id } = await rows().make("source.evidence", { kind: "operator_readback" });
  await rows().make("life.event_evidence", { event_id: id, evidence_id, role: "support" });
};
/** An event that a message made, with its open item and a reminder 30 days before. */
async function renewal(state = "proposed", due = "2027-06-10") {
  const made = { kind: "policy_renewal", instance_ref: `P-${Math.random()}`, term_end: due, state };
  const { event_id } = await rows().make("life.event", made);
  await rows().make("life.event_version", {
    ...{ event_id, version_no: 1, title: "Policy renewal", state, due_on: due, change_key: "event.created" },
    actor_kind: "job",
  });
  const { evidence_id } = await rows().make("source.evidence", { kind: "operator_readback" });
  await rows().make("life.event_evidence", { event_id, evidence_id, role: "notice" });
  const { obligation_id } = await rows().make("life.obligation", {
    ...{ event_id, title: "Decide on the policy renewal", kind: "follow_up", due_on: due },
    state: state === "proposed" ? "open" : "pending_approval",
  });
  const reminder = { obligation_id, for_date: due, lead_days: 30, remind_on: "2027-05-11", state: "active" };
  await rows().make("life.reminder", reminder);
  return { id: event_id as string, item: obligation_id as string };
}

describe("the correction of a log entry", () => {
  it("is its next version: the new values, the reason, the statement, and one more line of the log", async () => {
    const id = await entered("event", { what: "Call the roofer", when: "2027-03-04", note: "By phone" });
    const answer = await patch(id, { what: "Call the plumber", when: "2027-03-05T14:00:00-05:00", service: "SVC-09" });
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { event_id: id, row_version: 2, disposition: "revised", due: null, next_reminder: null, ended_changes: [] },
    });
    const now = await present(id);
    expect(now).toMatchObject({
      ...{
        state: "confirmed",
        no: 2,
        title: "Call the plumber",
        service_code: "SVC-09",
        change_key: "event.corrected",
      },
      ...{ reason: "Said it wrong", fields: { note: "By phone" }, source_zone: "America/Toronto" },
    });
    expect((now.starts_at as Date).toISOString()).toBe("2027-03-05T19:00:00.000Z");
    const { rows: said } = await db.admin.query(
      "select s.kind, x.role from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id where x.event_id = $1",
      [id],
    );
    expect(said).toEqual(Array(2).fill({ kind: "user_statement", role: "support" }));
    expect(await logged(id)).toEqual(["event.created", "event.corrected"]);
    expect((await page("event", id)).data).toMatchObject({
      ...{ title: { text: "Call the plumber" }, steps: { correct: true, withdraw: true } },
      versions: [{ row_version: 2, action: "corrected", reason: "Said it wrong" }, { action: "entered" }],
    });
    await patch(id, { when: "2027-03-06", note: null });
    expect(await present(id)).toMatchObject({
      ...{ starts_at: null, source_zone: null, fields: { first: "2027-03-06", last: "2027-03-06" } },
    });
    await patch(id, { when: null, service: null });
    expect(await shown("event", id)).toEqual({ what: { text: "Call the plumber" } });
  });

  it("writes nothing when nothing changes, and answers the same request with the same receipt", async () => {
    const id = await entered("review", { what: "The quarter", when: "2027-03-04" });
    expect(await patch(id, { what: "The quarter", note: null })).toMatchObject({
      data: { row_version: 1, disposition: "unchanged" },
    });
    expect(await present(id)).toMatchObject({ no: 1, change_key: "event.created" });
    const key = "9a7d6f0e-1f5f-4a57-9f0c-2f4e0b0b3c11";
    const first = await patch(id, { note: "Short" }, { expected_version: 1 }, { key });
    expect(await patch(id, { note: "Short" }, { expected_version: 1 }, { key })).toMatchObject({ data: first.data });
    expect(await patch(id, { note: "Long" }, { expected_version: 1 }, { key })).toEqual({ outcome: "conflict_key" });
    expect(await patch(id, { note: "Long" }, { expected_version: 1 })).toMatchObject({
      ...{ outcome: "stale_version", current: { row_version: 2 } },
    });
  });

  it("moves it into another case, to another part, and out of it", async () => {
    await entered("case", { what: "Patch flood" });
    const [flood, move] = [
      await entered("case", { what: "Patch water" }),
      await entered("case", { what: "Patch moving" }),
    ];
    const id = await entered("decision", { what: "Take the cheaper van", case: flood });
    expect(await links(id)).toEqual(["Patch water decision confirmed"]);
    await patch(id, { case: move });
    expect(await links(id)).toEqual(["Patch moving decision confirmed", "Patch water decision rejected"]);
    await patch(id, { case_part: "fix" });
    expect(await shown("event", id)).toMatchObject({ case: { record: { id: move } }, case_part: { word: "fix" } });
    await patch(id, { case: flood, case_part: "obstacle" });
    expect(await links(id)).toEqual(["Patch moving fix rejected", "Patch water obstacle confirmed"]);
    await patch(id, { case: null });
    expect(await links(id)).toEqual(["Patch moving fix rejected", "Patch water obstacle rejected"]);
    expect(await patch(id, { case_part: "fix" })).toMatchObject(refused("case_part", "part_needs_case"));
  });

  it("takes the marker of what it names now, and asks for the right to the person", async () => {
    const id = await entered("experience", { what: "Talk about the knee", when: "2027-03-02" });
    expect(await patch(id, { service: "SVC-05" })).toMatchObject(refused("service", "person_needed"));
    expect(await patch(id, { service: "SVC-05", person: person("S-A3") }, {}, { as: "reader" })).toEqual({
      outcome: "denied",
    });
    expect(await patch(id, { service: "SVC-05", person: person("S-A3") })).toMatchObject({ outcome: "committed" });
    expect(await present(id)).toMatchObject({
      ...{ no: 2, subject_id: person("S-A3"), service_code: "SVC-05", persons: [person("S-A3")] },
    });
    expect((await page("event", id, { as: "other" })).outcome).toBe("not_found");
    const ill = await entered("case", { what: "Patch illness", service: "SVC-05", person: person("S-A3") });
    const visit = await entered("event", { what: "Bring the papers", when: "2027-03-03" });
    await patch(visit, { case: ill });
    expect(await present(visit)).toMatchObject({ persons: [person("S-A3")], no: 2 });
  });

  it("shows first what may be the same now", async () => {
    const one = await entered("event", { what: "Fetch the keys", when: "2027-02-10" });
    const two = await entered("event", { what: "Bring the boxes", when: "2027-02-11" });
    const seen = await patch(two, { when: "2027-02-10" });
    expect(seen).toMatchObject({ outcome: "stale_version", current: { row_version: 1 } });
    expect(seen.current.fields.similar).toContainEqual(expect.objectContaining({ id: one }));
    expect((await patch(two, { note: "Twelve" })).outcome).toBe("committed");
    const similar_seen = seen.current.fields.similar?.map(({ id }) => id);
    expect((await patch(two, { when: "2027-02-10" }, { similar_seen })).outcome).toBe("committed");
  });

  it("leaves the person and the service to a document that stands beside it", async () => {
    const id = await entered("event", { what: "Meet the lawyer", when: "2027-02-20", person: person("U-A1") });
    await supported(id);
    expect(await patch(id, { person: null })).toMatchObject(refused("person", "document_linked"));
    expect(await patch(id, { service: "SVC-09" })).toMatchObject(refused("service", "document_linked"));
    expect((await patch(id, { person: person("U-A1"), note: "In town" })).outcome).toBe("committed");
  });

  it("is refused for fields that it does not have, when it is withdrawn, and for nobody's record", async () => {
    const id = await entered("event", { what: "Sell the bicycle", when: "2027-02-21" });
    for (const changes of [{ due: "2027-04-01" }, { next_reminder: "2027-04-01" }, { state: "proposed" }])
      expect(await patch(id, changes)).toMatchObject(refused(Object.keys(changes)[0] as string, "not_allowed"));
    expect(await patch(id, { what: "x".repeat(301) })).toMatchObject({ outcome: "invalid" });
    await withdraw("event", id);
    expect(await patch(id, { note: "Gone" })).toMatchObject(invalid(["id"], "withdrawn"));
    expect(await patch("no-such-event", { note: "x" })).toEqual({ outcome: "not_found" });
    expect(await patch(id, { note: "x" }, {}, { as: "U-B1" })).toEqual({ outcome: "not_found" });
    const item = await make({ title: "Return the router", due_on: "2027-04-01" });
    const made = await rows().make("life.event", { kind: "renewal", for_item_id: item, state: "confirmed" });
    expect(await patch(made.event_id as string, { what: "Other" })).toMatchObject(invalid(["id"], "belongs_to_record"));
  });
});

describe("the correction of a case", () => {
  it("changes its name, its service and the day on which it was opened", async () => {
    const id = await entered("case", { what: "Patch roof", when: "2027-02-01" });
    await patch(id, { what: "The patch roof", when: "2027-01-20", service: "SVC-09" });
    expect(await present(id)).toMatchObject({ title: "The patch roof", service_code: "SVC-09", no: 2 });
    expect(await row('knowledge."case"', "case_id", id)).toMatchObject({ opened_on: "2027-01-20", row_version: 2 });
    expect(await versions(id)).toMatchObject([
      { no: 1, action: "entered" },
      { no: 2, action: "corrected", reason: "Said it wrong", fields: { opened_on: "2027-01-20" } },
    ]);
    await patch(id, { note: "From the storm" });
    expect(await row('knowledge."case"', "case_id", id)).toMatchObject({ row_version: 2 });
    await patch(id, { when: null });
    expect(await row('knowledge."case"', "case_id", id)).toMatchObject({ opened_on: null, row_version: 3 });
    expect(await patch(id, { case: id })).toMatchObject(refused("case", "not_allowed"));
  });

  it("works while it is closed too, and never opens it after the day of its closing", async () => {
    const id = await entered("case", { what: "Patch fence", when: "2027-02-01" });
    await db.admin.query(
      `update knowledge."case" set state = 'closed', closed_on = '2027-02-20', result = 'reached', outcome = 'Done' where case_id = $1`,
      [id],
    );
    expect(await patch(id, { when: "2027-02-21" })).toMatchObject(refused("when", "out_of_range"));
    expect((await patch(id, { when: "2027-02-20" })).outcome).toBe("committed");
    expect(await row('knowledge."case"', "case_id", id)).toMatchObject({ state: "closed", opened_on: "2027-02-20" });
  });
});

describe("the correction of an event that a source made", () => {
  it("moves its date with the open item and the reminder", async () => {
    const { id, item } = await renewal();
    expect(await patch(id, { due: "2027-06-20" })).toMatchObject({
      data: { row_version: 2, disposition: "revised", due: "2027-06-20", next_reminder: "2027-05-21" },
    });
    expect(await present(id)).toMatchObject({ due: "2027-06-20", state: "proposed", change_key: "event.corrected" });
    expect(await itemOf(item)).toMatchObject({ due_on: "2027-06-20", state: "open" });
    expect(await reminders(item)).toEqual(["2027-06-10: 2027-05-11 cancelled", "2027-06-20: 2027-05-21 active"]);
    expect(await logged(id)).toEqual(["event.corrected"]);
  });

  it("keeps no date in the receipt, and the same request gets the same answer after a later change", async () => {
    const { id } = await renewal();
    const key = randomUUID();
    const body = [{ due: "2027-06-20" }, { expected_version: 1 }, { key }] as const;
    const first = await patch(id, ...body);
    await patch(id, { due: "2027-07-20" });
    await patch(id, { next_reminder: "2027-07-01" });
    expect(first.data).toMatchObject({ due: "2027-06-20", next_reminder: "2027-05-21" });
    expect(await patch(id, ...body)).toEqual({ outcome: "replay", data: first.data });
    expect(await receipt(first.data.receipt_id)).not.toMatch(/\d{4}-\d\d-\d\d/);
  });

  it("moves the reminder alone, or takes it away", async () => {
    const { id, item } = await renewal();
    expect(await patch(id, { next_reminder: "2027-06-01" })).toMatchObject({
      data: { due: "2027-06-10", next_reminder: "2027-06-01" },
    });
    expect(await itemOf(item)).toMatchObject({ due_on: "2027-06-10" });
    expect(await patch(id, { next_reminder: null })).toMatchObject({
      data: { due: "2027-06-10", next_reminder: null },
    });
    expect(await patch(id, { next_reminder: "2027-03-01" })).toMatchObject(refused("next_reminder", "out_of_range"));
    expect(await patch(id, { next_reminder: "2027-06-11" })).toMatchObject(refused("next_reminder", "out_of_range"));
    expect((await patch(id, { due: "2027-07-10", next_reminder: "2027-06-11" })).data).toMatchObject({
      ...{ due: "2027-07-10", next_reminder: "2027-06-11" },
    });
  });

  it("says that a decision is awaited, and takes that back", async () => {
    const { id, item } = await renewal();
    expect((await patch(id, { state: "awaiting_decision" })).data).toMatchObject({ disposition: "revised" });
    expect([(await present(id)).state, (await itemOf(item)).state]).toEqual(["awaiting_decision", "pending_approval"]);
    await patch(id, { state: "proposed" });
    expect([(await present(id)).state, (await itemOf(item)).state]).toEqual(["proposed", "open"]);
  });

  it("leaves the words of the source, and an event that is decided", async () => {
    const { id } = await renewal();
    expect(await patch(id, { what: "Other" })).toMatchObject(refused("what", "document_linked"));
    expect(await patch(id, { person: person("U-A1") })).toMatchObject(refused("person", "document_linked"));
    const decided = await renewal("confirmed");
    expect(await patch(decided.id, { state: "proposed" })).toMatchObject(refused("state", "not_allowed"));
    await db.admin.query("update life.obligation set state = 'done', done_on = '2027-03-01' where obligation_id = $1", [
      decided.item,
    ]);
    expect(await patch(decided.id, { next_reminder: "2027-05-01" })).toMatchObject(
      refused("next_reminder", "not_allowed"),
    );
  });
});
