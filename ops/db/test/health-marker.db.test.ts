// PA-02, API 05C, POST /records/{kind}/{id}/health-marker, with Data Design 05, "When a marker is set later", rules 7 and 8:
// a person says whose health a record concerns, and takes it back.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { DAY, itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("health_marker");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { make, said, itemOf, versions, logged } = itemCalls(db);
let rows: Rows;
beforeAll(async () => {
  await keepSessions(db.admin);
  rows = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
  const member = async (rights: Parameters<typeof seedMember>[2]) =>
    (await seedMember(db.admin, who("U-A1"), rights)) as Actor;
  db.seed.actors.reader = await member({ "health.read": [person("S-A3")] });
  db.seed.actors.other = await member({});
});

type Line = { kind: string; id: string; version: number; title?: Row };
type Answer = {
  outcome: string;
  data: {
    id: string;
    kind: string;
    row_version: number;
    persons: string[];
    marked: number;
    left: { total: number; rows: Line[] } | null;
    unwritten: { proposal: string; text: string }[];
  };
};

/** The table of every kind that a person marks, with the column of its ID. */
const TABLES: Record<string, [table: string, column: string]> = {
  event: ["life.event", "event_id"],
  case: ["life.event", "event_id"],
  deadline: ["life.obligation", "obligation_id"],
  case_experience: ["knowledge.experience", "experience_id"],
  expense: ["life.expense", "expense_id"],
  odometer: ["life.odometer_reading", "reading_id"],
  points_balance: ["life.reward_statement", "reward_statement_id"],
  membership: ["life.membership_plan", "membership_plan_id"],
  contact: ["life.contact", "contact_id"],
  contract: ["life.contract", "contract_id"],
  invoice: ["life.invoice", "invoice_id"],
  vehicle: ["life.vehicle", "vehicle_id"],
  trip_purpose: ["life.trip", "trip_id"],
};
const stateOf = async (kind: string, id: string): Promise<{ row_version: number; persons: string[] }> => {
  const [table, column] = TABLES[kind] as [string, string];
  const { rows: found } = await db.admin.query(
    `select row_version, ops.marker_key(health_subject_id, health_also) as persons from ${table} where ${column} = $1`,
    [id],
  );
  return found[0];
};
type Asked = { as?: string; key?: string; version?: number; subject?: string; rows?: Line[] };
const send = async (action: "set" | "clear", kind: string, id: string, asked: Asked = {}): Promise<Answer> => {
  const { as = "U-A1", key = randomUUID(), subject = person("S-A3"), rows: also } = asked;
  const expected_version = asked.version ?? (await stateOf(kind, id).catch(() => undefined))?.row_version ?? 1;
  const body = { kind, id, action, subject, expected_version, rows: also };
  await keepSessions(db.admin);
  return callApi<Answer>(
    db.app,
    ["user", who(as).session, "rest:setHealthMarker"],
    "api.set_health_marker",
    { request_key: key, fingerprint: createHash("sha256").update(JSON.stringify(body)).digest("hex"), ...body },
    { now: `${DAY}T12:00:00-05:00`, mode: "write" },
  );
};
const set = (kind: string, id: string, asked?: Asked) => send("set", kind, id, asked);
const clear = (kind: string, id: string, asked?: Asked) => send("clear", kind, id, asked);
const issue = (path: (string | number)[], reason: string) => ({
  outcome: "invalid",
  issues: [{ path, reason: `issue.${reason}` }],
});
const audits = async (id: string) =>
  (
    await db.admin.query(
      "select action, object_kind, outcome, reason_code, actor, health_subject_id from ops.audit_event where object_id = $1 order by audit_id",
      [id],
    )
  ).rows;

/** An entry with its version. */
async function entry(title = "Sample entry", values: Row = {}): Promise<string> {
  const { event_id } = await rows.make("life.event", { kind: "appointment", state: "confirmed", ...values });
  await rows.make("life.event_version", { event_id, version_no: 1, title, state: "confirmed", fields: "{}" });
  return event_id as string;
}
async function caseOf(title = "Sample case", entries: string[] = []): Promise<string> {
  const case_id = await entry(title, { kind: "case", state: "active" });
  await rows.make("knowledge.case", { case_id });
  for (const event_id of entries)
    await rows.make("knowledge.case_link", { case_id, event_id, part: "timeline", evidence_id: null });
  return case_id;
}

describe("a marker that a person sets and takes away", () => {
  const given: Record<string, () => Promise<string>> = {
    event: () => entry(),
    case: () => caseOf(),
    deadline: () => make({ title: "Call the clinic", due_on: "2027-04-12" }),
    case_experience: async () =>
      (await rows.make("knowledge.experience", { case_id: await caseOf() })).experience_id as string,
  };
  it.each(Object.keys(TABLES))("is a version of the record and one audit row with the person: %s", async (kind) => {
    const [table, column] = TABLES[kind] as [string, string];
    const id = await (given[kind]?.() ?? rows.make(table).then((row) => row[column] as string));
    expect(await set(kind, id)).toEqual({
      outcome: "committed",
      case: kind === "case_experience" ? expect.any(String) : null,
      data: {
        ...{ receipt_id: expect.any(String), committed_at: expect.any(String), kind, id, row_version: 2 },
        ...{ persons: [person("S-A3")], marked: 0, left: null, unwritten: [] },
      },
    });
    expect(await stateOf(kind, id)).toEqual({ row_version: 2, persons: [person("S-A3")] });
    // The same once more is no change of the record.
    expect((await set(kind, id)).data.row_version).toBe(2);
    expect((await clear(kind, id)).data).toMatchObject({ row_version: 3, persons: [], left: { total: 0, rows: [] } });
    expect(await stateOf(kind, id)).toEqual({ row_version: 3, persons: [] });
    const audit = {
      ...{ action: "set_health_marker", object_kind: kind, outcome: "committed", reason_code: "classified" },
      ...{ actor: who("U-A1").account, health_subject_id: person("S-A3") },
    };
    expect(await audits(id)).toEqual([audit, audit, audit]);
  });

  it("goes from a stated fact to the dates that it made, and with it from them", async () => {
    const { contact_id } = await rows.make("life.contact", { name: "Sample Friend" });
    const of = { made_from_id: contact_id, made_from_kind: "contact" };
    const yearly = { repeat_every: 1, repeat_unit: "year", repeat_from: "due", repeat_evidence_id: await said() };
    const birthday = await make({ title: "Sample Friend", kind: "birthday", due_on: "2027-04-02", ...yearly, ...of });
    await set("contact", contact_id as string);
    expect((await itemOf(birthday)).persons).toEqual([person("S-A3")]);
    // One that is made from now on takes it when it is made.
    const next = await make({ title: "Sample Friend", kind: "contact", due_on: "2027-04-02", ...of });
    expect((await itemOf(next)).persons).toEqual([person("S-A3")]);
    const { left } = (await clear("contact", contact_id as string)).data;
    expect(left?.rows.map((row) => row.id).sort()).toEqual([birthday, next].sort());
    for (const id of [birthday, next]) await clear("deadline", id);
    expect((await itemOf(birthday)).persons).toEqual([]);
  });

  it("writes the version with the same words, and no line in the log of the day", async () => {
    const item = await make({ title: "Pick up the drops", due_on: "2027-04-12", remind_on: "2027-04-09" });
    await set("deadline", item);
    const kept = await versions(item);
    expect(kept.map((v) => v.action)).toEqual(["entered", "classified"]);
    expect(kept[1]?.fields).toEqual(kept[0]?.fields);
    expect(await logged(item)).toEqual(["item.entered"]);
    const id = await entry("Visit the clinic");
    await set("event", id);
    const { rows: found } = await db.admin.query(
      "select version_no, title, state, change_key from life.event_version where event_id = $1 order by 1",
      [id],
    );
    expect(found[1]).toEqual({ ...found[0], version_no: 2, change_key: "event.classified" });
  });

  it("is that of the item when the event was made for it, which nobody marks by itself", async () => {
    const id = await make({ title: "Call the clinic" });
    const event_id = await entry("Call the clinic", { kind: "open_item", for_item_id: id });
    await db.admin.query("update life.obligation set event_id = $2 where obligation_id = $1", [id, event_id]);
    expect((await set("event", event_id)).outcome).toBe("not_found");
    expect((await set("deadline", id)).data.marked).toBe(0);
    expect((await stateOf("event", event_id)).persons).toEqual([person("S-A3")]);
    await clear("deadline", id);
    expect((await stateOf("event", event_id)).persons).toEqual([]);
  });

  it("replaces a wrong person of the record", async () => {
    const id = await entry();
    await set("event", id);
    expect((await set("event", id, { subject: who("U-A1").self })).data.persons).toEqual([who("U-A1").self]);
  });
});

describe("the rows that go with a record", () => {
  it("are counted when it is marked, as far as the person may read them, and named when it is cleared", async () => {
    const visit = await entry("Visit the clinic", { person_wrote: true });
    const case_id = await caseOf("The knee", [visit]);
    const item = await make({ title: "Book the next visit", case_id });
    const { expense_id } = await rows.make("life.expense", { description: "Bandage", case_id });
    expect((await set("case", case_id)).data.marked).toBe(3);
    const { data } = await clear("case", case_id);
    expect(data).toMatchObject({ persons: [], marked: 0, unwritten: [] });
    const line = (kind: string, id: unknown, version: number, text: string) => ({ kind, id, version, title: { text } });
    const version = async (kind: string, id: string) => (await stateOf(kind, id)).row_version;
    expect(data.left?.total).toBe(3);
    expect(data.left?.rows).toEqual([
      line("deadline", item, await version("deadline", item), "Book the next visit"),
      line("event", visit, await version("event", visit), "Visit the clinic"),
      line("expense", expense_id, await version("expense", expense_id as string), "Bandage"),
    ]);
    for (const row of data.left?.rows ?? []) expect((await stateOf(row.kind, row.id)).persons).toHaveLength(1);

    // The person marks the case again and takes the marker from all of it but the visit.
    await set("case", case_id);
    const chosen = (data.left?.rows ?? []).filter((row) => row.kind !== "event");
    const current = await Promise.all(
      chosen.map(async ({ kind, id }) => ({ kind, id, version: await version(kind, id) })),
    );
    const after = (await clear("case", case_id, { rows: current })).data;
    expect(after.left).toMatchObject({ total: 1, rows: [{ kind: "event", id: visit }] });
    expect((await stateOf("deadline", item)).persons).toEqual([]);
    expect((await stateOf("expense", expense_id as string)).persons).toEqual([]);
  });

  it("are named up to fifty of them with the number of all, and the same request names only what the person still reads", async () => {
    const case_id = await caseOf("The knee");
    const bills = [];
    for (let n = 0; n < 51; n++)
      bills.push((await rows.make("life.expense", { description: `Bandage ${n}`, case_id })).expense_id as string);
    expect((await set("case", case_id)).data.marked).toBe(51);
    const key = randomUUID();
    const version = (await stateOf("case", case_id)).row_version;
    const first = (await clear("case", case_id, { key, version })).data.left;
    expect([first?.total, first?.rows.length]).toEqual([51, 50]);
    expect(first?.rows.map((row) => row.id)).toEqual(bills.toSorted().slice(0, 50));

    const gone = first?.rows[3]?.id;
    await db.admin.query("update life.expense set health_also = array[$2::uuid] where expense_id = $1", [
      ...[gone, person("S-A4")],
    ]);
    const again = await clear("case", case_id, { key, version });
    expect(again.outcome).toBe("replay");
    expect(again.data.left).toEqual({ total: 51, rows: first?.rows.filter((row) => row.id !== gone) });
  });

  it("are named without their words when no source of these is left", async () => {
    const visit = await entry("Visit the clinic", { person_wrote: true });
    const { evidence_id } = await rows.make("source.evidence", { availability: "revoked" });
    await rows.make("life.event_evidence", { event_id: visit, evidence_id, role: "support" });
    await db.admin.query("update life.event_version set actor_kind = 'job' where event_id = $1", [visit]);
    const case_id = await caseOf("The knee", [visit]);
    const { obligation_id: item } = await rows.make("life.obligation", { event_id: visit, title: "Pay the clinic" });
    await set("case", case_id);
    const title = { neutral_key: "title.source_unavailable" };
    expect((await clear("case", case_id)).data.left).toMatchObject({
      total: 2,
      rows: [
        { kind: "deadline", id: item, title },
        { kind: "event", id: visit, title },
      ],
    });
  });

  it("are cleared in the order that they need, whatever the order of the request", async () => {
    const visit = await entry("Visit the clinic", { person_wrote: true });
    const case_id = await caseOf("The knee", [visit]);
    const item = await make({ title: "Pay the visit", event_id: visit });
    await set("case", case_id);
    const line = async (kind: string, id: string) => ({ kind, id, version: (await stateOf(kind, id)).row_version });
    // The item names the visit, and the visit stands in the case.
    const both = [await line("deadline", item), await line("event", visit)];
    expect((await clear("case", case_id, { rows: both })).data.left).toEqual({ total: 0, rows: [] });
    expect((await itemOf(item)).persons).toEqual([]);
  });

  it("stay as they are, with the record, when one of them cannot lose the person", async () => {
    const visit = await entry("Visit the clinic", { person_wrote: true });
    const case_id = await caseOf("The knee", [visit]);
    const item = await make({ title: "Pay the visit", event_id: visit });
    const never = await make({ title: "Unmarked" });
    await set("case", case_id);
    const line = async (kind: string, id: string) => ({ kind, id, version: (await stateOf(kind, id)).row_version });
    const good = await line("deadline", item);
    const before = [await stateOf("case", case_id), await itemOf(item), await audits(case_id)];
    for (const [asked, answer] of [
      [[good], issue(["rows", 0], "still_named")],
      [[await line("event", visit), await line("deadline", never)], issue(["rows", 1], "not_marked")],
      [[{ ...good, version: 9 }], { outcome: "stale_version", current: { row_version: 2, fields: {} } }],
      [[{ ...good, id: randomUUID() }], { outcome: "not_found" }],
    ] as [Line[], Row][])
      expect(await clear("case", case_id, { rows: asked })).toEqual(answer);
    expect([await stateOf("case", case_id), await itemOf(item), await audits(case_id)]).toEqual(before);
  });

  it("names the approved changes that no provider has yet, with the text from before", async () => {
    const event_id = await entry("Visit the clinic");
    const proposal = await rows.make("life.proposal", { event_id, changes_provider: true });
    await rows.make("life.proposal_revision", {
      proposal_id: proposal.proposal_id,
      revision_no: 1,
      title: "Knee clinic",
    });
    await rows.make("life.proposal_decision", {
      ...{ proposal_id: proposal.proposal_id, decision_no: 1, revision_no: 1 },
      ...{ decision: "approve", actor_kind: "user" },
    });
    const target = await rows.make("life.external_target", { event_id, purpose: "calendar", state: "active" });
    await rows.make("life.effect", {
      ...{ external_target_id: target.external_target_id, proposal_id: proposal.proposal_id, revision_no: 1 },
      ...{ state: "prepared", writeback_kind: null },
    });
    const key = randomUUID();
    const first = await set("event", event_id, { key, version: 1 });
    expect(first.data.unwritten).toEqual([{ proposal: proposal.proposal_id, text: "Knee clinic" }]);
    // The same request again gives the same answer, and the receipt holds none of the words.
    expect(await set("event", event_id, { key, version: 1 })).toEqual({ ...first, outcome: "replay" });
    const { rows: receipts } = await db.admin.query(
      "select operation, health_subject_id, result from ops.receipt where request_key = $1",
      [key],
    );
    expect(receipts).toMatchObject([{ operation: "set_health_marker", health_subject_id: person("S-A3") }]);
    expect(JSON.stringify(receipts)).not.toContain("Knee");
    expect(await set("event", event_id, { key, version: 2 })).toEqual({ outcome: "conflict_key" });
  });
});

describe("who may mark", () => {
  it("is somebody with both rights for every person, and nothing is written for anybody else", async () => {
    const id = await entry();
    const hidden = await entry("Sample entry", { health_subject_id: person("S-A4") });
    for (const [asked, outcome] of [
      [{ as: "U-B1" }, "not_found"],
      [{ as: "reader" }, "denied"],
      [{ as: "other" }, "denied"],
      [{ subject: person("S-A4") }, "denied"],
      [{ subject: randomUUID() }, "denied"],
      [{ version: 7 }, "stale_version"],
    ] as [Asked, string][])
      expect([asked, (await set("event", id, asked)).outcome]).toEqual([asked, outcome]);
    expect((await set("event", hidden)).outcome).toBe("not_found");
    expect((await set("case", id)).outcome).toBe("not_found");
    expect((await set("event", "event-1")).outcome).toBe("not_found");
    expect(await stateOf("event", id)).toEqual({ row_version: 1, persons: [] });
    await set("event", id);
    // A record that is not theirs to change is refused before its version is compared.
    for (const version of [2, 7]) expect((await clear("event", id, { as: "reader", version })).outcome).toBe("denied");
    expect((await clear("event", id, { as: "other" })).outcome).toBe("not_found");
    expect(await clear("event", id, { subject: who("U-A1").self })).toEqual(issue(["subject"], "not_marked"));
    expect(await stateOf("event", id)).toEqual({ row_version: 2, persons: [person("S-A3")] });
  });

  it("cannot take the person of a case from an entry in it, nor mark the changes that wait to be written", async () => {
    const visit = await entry("Visit the clinic", { person_wrote: true });
    await set("case", await caseOf("The knee", [visit]));
    expect(await clear("event", visit)).toEqual(issue(["subject"], "still_named"));
    const standing = await make({ title: "Changes at a provider", kind: "writeback" });
    expect(await set("deadline", standing)).toEqual(issue(["id"], "not_allowed"));
  });
});
