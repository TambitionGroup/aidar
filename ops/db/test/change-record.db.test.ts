// PA-02, Data Design 09, "Correcting and withdrawing": the page of a record that a person entered or stated, its next
// version, and what becomes of its dates. Synthetic values only.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { DAY, itemCalls } from "./item-calls.ts";
import { cad, invalid, type Near, recordCalls } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("change_record");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const calls = recordCalls(db);
const { ask, enter, entered, near, page, shown, change, correct, withdraw, rows, row, versions, dates, receipt } =
  calls;
const { itemOf, send, end, reminders, versions: itemVersions } = itemCalls(db);
beforeAll(async () => {
  await keepSessions(db.admin);
  db.seed.actors.other = (await seedMember(db.admin, who("U-A1"), {})) as Actor;
  db.seed.actors.reader = (await seedMember(db.admin, who("U-A1"), {
    "health.read": [person("S-A3")],
  })) as Actor;
});
const day = (on: string) => ({ on });
const text = (words: string) => ({ text: words });
const same = (...found: string[]) => ({
  outcome: "stale_version",
  current: { fields: { similar: found.map((id) => expect.objectContaining({ id })) } },
});
/** A document that supports some columns of a record, as intake writes it. */
const supported = async (table: string, key: string, id: string, ...columns: string[]) => {
  const { evidence_id } = await rows().make("source.evidence", { kind: "operator_readback" });
  const support = Object.fromEntries(columns.map((name) => [name, evidence_id]));
  await db.admin.query(`update ${table} set support = $2 where ${key} = $1`, [id, support]);
  return evidence_id as string;
};
const unavailable = (evidence: unknown) =>
  db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = $1", [evidence]);
/** The dates of a record as "type day state". */
const plan = async (id: string) => (await dates(id)).map(({ kind, due, state }) => `${kind} ${due} ${state}`);

describe("the page of a record", () => {
  it("shows each field in the order of the form, who said it, the versions and the steps", async () => {
    const id = await entered("expense", { what: "Garden hose", on: "2027-02-01", amount: cad("42.5"), tax: "4.9" });
    const { data } = await page("expense", id);
    expect(data).toMatchObject({
      ...{ kind: "expense", id, row_version: 1, title: text("Garden hose"), state: "entered", fact_state: "stated" },
      ...{ said_through: null, similar: [], conflict: false },
      steps: { correct: true, withdraw: true, confirm: false },
    });
    const person = { by: "person", other: null };
    const nobody = { value: null, by: null, other: null };
    expect(data.fields).toEqual([
      { field: "what", value: text("Garden hose"), ...person },
      { field: "on", value: day("2027-02-01"), ...person },
      { field: "amount", value: cad("42.50"), ...person },
      { field: "tax", value: { number: "4.90", unit: null }, ...person },
      ...["paid_by", "service", "case"].map((field) => ({ field, ...nobody })),
    ]);
    expect(data.versions).toEqual([
      { row_version: 1, action: "entered", recorded_at: expect.any(String), actor: "user", self: true, reason: null },
    ]);
    expect((await page("expense", id, { as: "other" })).data.versions).toMatchObject([{ self: false }]);
  });

  it("shows the value of every form", async () => {
    const car = await entered("vehicle", { make: "Sample", model: "Tourer", year: 2021, tag: "The blue one" });
    const km = await entered("odometer", { vehicle: car, km: "15300.5", on: "2027-03-01" });
    const trip = (await rows().make("life.trip", { destination: "Kingston", starts_on: "2027-02-11" })).trip_id;
    await enter("trip_purpose", { trip, purpose: "A fair", class: "commuting" });
    const points = await entered("points_balance", {
      ...{ program: "Sample Miles", balance: "-120", unit: "miles", as_of: "2027-03-01", reference: "123" },
      expiries: [{ amount: "500", on: "2027-09-01" }],
    });
    const friend = await entered("contact", { name: "Ada Page", birthday: { month: 2, day: 29 }, keep_in_touch: true });
    const lease = await entered("contract", { counterparty: "Page Leasing", ends_on: "2028-01-31", rate: cad("300") });
    expect(await shown("vehicle", car)).toEqual({
      ...{ make: text("Sample"), model: text("Tourer"), year: { number: "2021", unit: null } },
      tag: text("The blue one"),
    });
    expect(await shown("odometer", km)).toEqual({
      vehicle: { record: { kind: "vehicle", id: car, title: text("Sample Tourer 2021") } },
      ...{ km: { number: "15300.5", unit: "km" }, on: day("2027-03-01") },
    });
    expect(await shown("trip_purpose", trip as string)).toEqual({
      trip: { record: { kind: "trip_purpose", id: trip, title: text("2027-02-11, Kingston, A fair") } },
      ...{ purpose: text("A fair"), class: { word: "commuting" } },
    });
    expect(await shown("points_balance", points)).toMatchObject({
      ...{ balance: { number: "-120", unit: "miles" }, reference: text("123"), as_of: day("2027-03-01") },
      expiries: { rows: [{ text: null, amount: "500", on: "2027-09-01" }] },
    });
    expect(await shown("contact", friend)).toEqual({
      ...{ name: text("Ada Page"), birthday: { birthday: { month: 2, day: 29, year: null } } },
      keep_in_touch: { yes: true },
    });
    expect(await shown("contract", lease)).toMatchObject({ signed: { word: "not_said" }, rate: cad("300.00") });
  });

  it("shows an entry of the log with its case, and the day or the instant that was said", async () => {
    const flood = await entered("case", { what: "Page flood" });
    const id = await entered("decision", {
      ...{ what: "Take the second offer", when: "2027-03-04", person: person("U-A1"), service: "SVC-09" },
      ...{ note: "Cheaper", case: flood },
    });
    expect((await page("event", id)).data).toMatchObject({
      ...{ kind: "event", title: text("Take the second offer"), state: "entered", fact_state: "stated" },
      steps: { correct: true, withdraw: true },
      versions: [{ row_version: 1, action: "entered" }],
    });
    expect(await shown("event", id)).toEqual({
      ...{ what: text("Take the second offer"), when: day("2027-03-04"), service: { service: "SVC-09" } },
      person: { record: { kind: "person", id: person("U-A1"), title: { text: expect.any(String) } } },
      ...{ note: text("Cheaper"), case_part: { word: "decision" } },
      case: { record: { kind: "case", id: flood, title: text("Page flood") } },
    });
    const call = await entered("event", { what: "Call the page", when: "2027-03-04T14:00:00-05:00" });
    const { when } = (await shown("event", call)) as { when: { at: string } };
    expect(new Date(when.at).toISOString()).toBe("2027-03-04T19:00:00.000Z");
  });

  it("shows what a linked statement said beside the value, until both say the same", async () => {
    const fields = { what: "Oak shelf", on: "2027-02-03", amount: cad("80") };
    const id = await entered("expense", fields);
    await enter("expense", { ...fields, what: "Shelf", tax: "9" }, { similar_seen: [id], link_to: id });
    const other = async () =>
      Object.fromEntries((await page("expense", id)).data.fields.flatMap((f) => (f.other ? [[f.field, f.other]] : [])));
    expect(await other()).toEqual({ what: text("Shelf"), tax: { number: "9.00", unit: null } });
    await correct("expense", id, { tax: "9.00" });
    expect(await other()).toEqual({ what: text("Shelf") });
    expect((await page("expense", id)).data.versions).toMatchObject([
      { row_version: 3, action: "corrected" },
      { row_version: 2, action: "linked" },
      { row_version: 1, action: "entered" },
    ]);
  });

  it("says what a document supports, which no statement changes or withdraws", async () => {
    const id = await entered("contract", { counterparty: "Page Roofing", ends_on: "2028-05-31" });
    await supported("life.contract", "contract_id", id, "ends_on");
    const { data } = await page("contract", id);
    expect(data).toMatchObject({ fact_state: "supported", steps: { correct: true, withdraw: false } });
    expect(data.fields.filter(({ by }) => by === "document")).toMatchObject([{ field: "ends_on" }]);
    expect(await correct("contract", id, { what: "The roof", ends_on: "2028-06-30" })).toMatchObject(
      invalid(["changes", "fields", "ends_on"], "document_linked"),
    );
    expect(await withdraw("contract", id)).toMatchObject(invalid(["id"], "document_linked"));
    expect(await correct("contract", id, { what: "The roof" })).toMatchObject({ outcome: "committed" });
  });

  it("shows what may be the same", async () => {
    const one = await entered("contact", { name: "Berta Twin" });
    const two = await entered("contact", { name: "Twin" });
    expect((await page("contact", one)).data.similar).toMatchObject([{ id: two }]);
  });

  it("is there only for a record of this kind that the caller may read and that something still supports", async () => {
    const id = await entered("expense", { what: "Lamp", on: "2027-02-05", amount: cad("19") });
    const gone = { outcome: "not_found" };
    expect(await page("vehicle", id)).toMatchObject(gone);
    expect(await page("expense", randomUUID())).toMatchObject(gone);
    expect(await page("expense", "x")).toMatchObject(gone);
    expect(await page("expense", id, { as: "U-B1" })).toMatchObject(gone);
    await unavailable((await row("life.expense", "expense_id", id)).evidence_id);
    expect(await page("expense", id)).toMatchObject(gone);
    expect(await correct("expense", id, { what: "A lamp" }, { expected_version: 1 })).toMatchObject(gone);
    // The event of a mail is no entry of a person.
    const { event_id } = await rows().make("life.event", { kind: "event", state: "confirmed" });
    await rows().make("life.event_version", {
      ...{ event_id, version_no: 1, title: "From a mail", state: "confirmed", fields: "{}" },
    });
    const { evidence_id } = await rows().make("source.evidence", { kind: "operator_readback" });
    await rows().make("life.event_evidence", { event_id, evidence_id, role: "support" });
    expect(await page("event", event_id as string)).toMatchObject(gone);
  });

  it("offers no step to somebody who may only read about this health", async () => {
    const who = { concerns_health_of: person("S-A3") };
    const id = await entered("expense", { what: "Splint", on: "2027-02-06", amount: cad("33") }, who);
    expect((await page("expense", id, { as: "reader" })).data).toMatchObject({
      steps: { correct: false, withdraw: false, confirm: false },
      title: { neutral_key: "title.health_follow_up" },
    });
    expect(await page("expense", id, { as: "other" })).toMatchObject({ outcome: "not_found" });
    expect(await correct("expense", id, { what: "A splint" }, {}, { as: "reader" })).toMatchObject({
      outcome: "denied",
    });
  });
});

describe("a correction", () => {
  it("writes the next version with a statement of its own and keeps the earlier one", async () => {
    const id = await entered("expense", { what: "Desk", on: "2027-01-12", amount: cad("240"), paid_by: "Ada" });
    const first = (await row("life.expense", "expense_id", id)).evidence_id;
    const answer = await correct("expense", id, { amount: cad("250.10"), paid_by: null }, { reason: "Read it wrong" });
    expect(answer).toMatchObject({
      outcome: "committed",
      data: {
        ...{ kind: "expense", id, row_version: 2, disposition: "corrected", differs: [], conflict: false, dates: [] },
        ended_changes: [],
      },
    });
    const now = await row("life.expense", "expense_id", id);
    expect(now).toMatchObject({ amount: 250.1, currency: "CAD", payer: null, description: "Desk", row_version: 2 });
    expect(now.evidence_id).not.toBe(first);
    expect(await versions(id)).toMatchObject([
      { no: 1, action: "entered", fields: { amount: 240, payer: "Ada" }, evidence_id: first },
      { no: 2, action: "corrected", reason: "Read it wrong", fields: { amount: 250.1 }, evidence_id: now.evidence_id },
    ]);
  });

  it("writes nothing when the record says all of it already", async () => {
    const id = await entered("expense", { what: "Chair", on: "2027-01-13", amount: cad("60") });
    expect((await correct("expense", id, { amount: cad("60.00"), tax: null })).data).toMatchObject({
      ...{ row_version: 1, disposition: "corrected" },
    });
    expect(await versions(id)).toHaveLength(1);
  });

  it("is refused on an older version, and the same request again has the same answer", async () => {
    const id = await entered("expense", { what: "Stool", on: "2027-01-14", amount: cad("61") });
    const key = randomUUID();
    const body = { action: "correct", expected_version: 1, changes: { kind: "expense", fields: { tax: "7" } } };
    const first = await change("expense", id, body, { key });
    expect(first.data.row_version).toBe(2);
    expect(await change("expense", id, body, { key })).toMatchObject({ outcome: "replay", data: first.data });
    expect(await change("expense", id, { ...body, reason: "x" }, { key })).toMatchObject({ outcome: "conflict_key" });
    expect(await change("expense", id, body)).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 2, fields: {} },
    });
    expect(await versions(id)).toHaveLength(2);
  });

  it("is checked like an entry, with the values that stay", async () => {
    const id = await entered("contract", {
      counterparty: "Limits Ltd",
      starts_on: "2027-01-01",
      ends_on: "2027-12-31",
    });
    const at = (...path: (string | number)[]) => ["changes", "fields", ...path];
    expect(await correct("contract", id, { starts_on: "2028-01-01" })).toMatchObject(
      invalid(at("ends_on"), "out_of_range"),
    );
    expect(await correct("contract", id, { counterparty: " " })).toMatchObject(invalid(at("counterparty"), "missing"));
    expect(await correct("contract", id, { rate: cad("-1") })).toMatchObject(
      invalid(at("rate", "amount"), "out_of_range"),
    );
    expect(await change("contract", id, { action: "confirm" })).toMatchObject(invalid(["action"], "not_allowed"));
    expect(
      await change("contract", id, { action: "correct", changes: { kind: "vehicle", fields: { tag: "x" } } }),
    ).toMatchObject(invalid(["changes", "kind"], "not_allowed"));
    expect(await versions(id)).toHaveLength(1);
  });

  it("shows what is the same as the new values, unless none of the fields that find it changed", async () => {
    const one = await entered("expense", { what: "Bolts", on: "2027-01-15", amount: cad("7.77") });
    const two = await entered("expense", { what: "Nuts", on: "2027-01-15", amount: cad("8.88") });
    const fields = { amount: cad("7.77") };
    expect(await correct("expense", two, fields)).toMatchObject({ ...same(one), current: { row_version: 1 } });
    expect(await versions(two)).toHaveLength(1);
    expect(await correct("expense", two, fields, { similar_seen: [one] })).toMatchObject({ outcome: "committed" });
    expect(await correct("expense", two, { what: "Nuts and bolts" })).toMatchObject({ outcome: "committed" });
  });

  it("names a record that holds the same key", async () => {
    await entered("vehicle", { make: "Key", model: "One", tag: "Keyed" });
    const id = await entered("vehicle", { make: "Key", model: "Two" });
    const other = (await near("vehicle", { make: "x", model: "x", tag: "keyed" })) as Near[];
    expect(
      await correct("vehicle", id, { tag: "keyed" }, { similar_seen: other.map((found) => found.id) }),
    ).toMatchObject(invalid(["changes", "fields", "tag"], "held_already"));
    expect(await versions(id)).toHaveLength(1);
  });

  it("takes an expense into a case and out of it, and the case of somebody's health marks it", async () => {
    const id = await entered("expense", { what: "Plaster", on: "2027-01-16", amount: cad("12.34") });
    const plain = await entered("case", { what: "Correct plain" });
    const marked = await entered("case", { what: "Correct knee" }, { concerns_health_of: person("S-A3") });
    await correct("expense", id, { case: plain });
    expect(await row("life.expense", "expense_id", id)).toMatchObject({ case_id: plain, persons: [] });
    expect(await correct("expense", id, { case: marked }, {}, { as: "other" })).toMatchObject({ outcome: "not_found" });
    expect(await correct("expense", id, { case: marked }, {}, { as: "reader" })).toMatchObject({ outcome: "denied" });
    expect(await correct("expense", id, { case: marked })).toMatchObject({ outcome: "committed" });
    expect(await row("life.expense", "expense_id", id)).toMatchObject({ case_id: marked, persons: [person("S-A3")] });
    expect((await versions(id)).map(({ persons }) => persons)).not.toContainEqual([]);
    await correct("expense", id, { case: null });
    expect(await row("life.expense", "expense_id", id)).toMatchObject({ case_id: null, persons: [person("S-A3")] });
  });

  it("is not stopped by a record that it named before and that is withdrawn now", async () => {
    const car = await entered("vehicle", { make: "Gone", model: "Van" });
    const id = await entered("odometer", { vehicle: car, km: "100", on: "2027-01-02" });
    await withdraw("vehicle", car);
    expect(await correct("odometer", id, { km: "110" })).toMatchObject({ outcome: "committed" });
    const other = await entered("vehicle", { make: "Gone", model: "Bus" });
    await withdraw("vehicle", other);
    expect(await correct("odometer", id, { vehicle: other })).toMatchObject(
      invalid(["changes", "fields", "vehicle"], "withdrawn"),
    );
  });

  it("of a reading says whether it fits with the others now", async () => {
    const car = await entered("vehicle", { make: "Fit", model: "Wagon" });
    await entered("odometer", { vehicle: car, km: "5000", on: "2027-02-01" });
    const id = await entered("odometer", { vehicle: car, km: "400", on: "2027-03-01" });
    expect((await page("odometer", id)).data.conflict).toBe(true);
    expect((await correct("odometer", id, { km: "5400" })).data.conflict).toBe(false);
    expect((await page("odometer", id)).data.conflict).toBe(false);
  });

  it("changes the purpose of a trip, and never the trip", async () => {
    const trip = (await rows().make("life.trip", { destination: "Barrie", starts_on: "2027-02-12" })).trip_id as string;
    expect(await page("trip_purpose", trip)).toMatchObject({ outcome: "not_found" });
    await enter("trip_purpose", { trip, purpose: "A fair", class: "commuting" });
    expect(await correct("trip_purpose", trip, { trip: randomUUID() })).toMatchObject(
      invalid(["changes", "fields", "trip"], "not_allowed"),
    );
    expect((await correct("trip_purpose", trip, { class: "business_candidate" })).data.row_version).toBe(3);
    expect(await withdraw("trip_purpose", trip)).toMatchObject({ data: { disposition: "withdrawn", row_version: 4 } });
    expect(await row("life.trip", "trip_id", trip)).toMatchObject({
      ...{ state: "entered", purpose: null, verified_class: null },
    });
    expect((await page("trip_purpose", trip)).data).toMatchObject({ state: "withdrawn", steps: { correct: false } });
    expect(await withdraw("trip_purpose", trip)).toMatchObject(invalid(["id"], "withdrawn"));
    expect(await enter("trip_purpose", { trip, purpose: "A visit", class: "commuting" })).toMatchObject({
      ...{ outcome: "committed", data: { row_version: 5 } },
    });
  });
});

describe("the dates of a corrected record", () => {
  it("move with it: the day, the words and the fee, and the reminders follow the rule again", async () => {
    const id = await entered("membership", { issuer: "Move Club", program: "Move Card", renews_on: "2027-03-20" });
    const item = (await dates(id))[0] as Row;
    expect(item).toMatchObject({ due: "2027-03-20", reminds: [DAY], amount: null });
    const answer = await correct("membership", id, {
      ...{ renews_on: "2027-09-30", program: "Move Card Plus", fee: cad("55") },
    });
    expect(answer.data.dates).toEqual([{ id: item.id, type: "bill", due: "2027-09-30", made: true }]);
    expect(await dates(id)).toMatchObject([
      {
        ...{ id: item.id, due: "2027-09-30", title: "Move Card Plus", amount: 55, currency: "CAD", state: "open" },
        reminds: ["2027-08-31", "2027-09-23"],
      },
    ]);
    // No date, no word and no fee changed, so the item has no version more.
    const before = (await itemVersions(item.id as string)).length;
    expect((await correct("membership", id, { tier: "Gold" })).data.dates).toEqual([]);
    expect(await itemVersions(item.id as string)).toHaveLength(before);
  });

  it("keep the day on which the person wants to be reminded", async () => {
    const id = await entered("contract", { counterparty: "Own Day Inc", ends_on: "2027-12-31" });
    const item = (await dates(id))[0]?.id as string;
    await send(item, { action: "correct", changes: { remind_on: "2027-12-21" } });
    await correct("contract", id, { ends_on: "2028-01-31" });
    expect(await dates(id)).toMatchObject([{ due: "2028-01-31", reminds: ["2028-01-21"] }]);
    await send(item, { action: "correct", changes: { remind_on: null } });
    await correct("contract", id, { ends_on: "2028-02-29" });
    expect(await dates(id)).toMatchObject([{ due: "2028-02-29", reminds: [] }]);
  });

  it("end when the record names them no more, and new ones are made", async () => {
    const id = await entered("membership", { issuer: "End Club", program: "End Card", renews_on: "2027-10-01" });
    const answer = await correct("membership", id, { renews_on: null, expires_on: "2027-11-01" });
    expect(answer.data.dates).toMatchObject([{ type: "contract", due: "2027-11-01", made: true }]);
    expect(await plan(id)).toEqual(["bill 2027-10-01 withdrawn", "contract 2027-11-01 open"]);
    await correct("membership", id, { expires_on: null });
    expect(await plan(id)).toEqual(["bill 2027-10-01 withdrawn", "contract 2027-11-01 withdrawn"]);
    await correct("membership", id, { expires_on: "2027-12-01" });
    expect((await plan(id))[2]).toBe("contract 2027-12-01 open");
  });

  it("stay open when their day has passed: a renewal that is owed is never lost by a correction", async () => {
    const later = { on: "2027-04-02" };
    const fields = { issuer: "Overdue Club", program: "Overdue Card", renews_on: "2027-03-20", fee: cad("40") };
    const id = await entered("membership", fields);
    const item = (await dates(id))[0]?.id;
    const answer = await correct("membership", id, { fee: cad("45"), program: "Overdue Card Plus" }, {}, later);
    expect(answer.data.dates).toEqual([{ id: item, type: "bill", due: "2027-03-20", made: true }]);
    const open = { id: item, state: "open", title: "Overdue Card Plus", amount: 45 };
    expect(await dates(id)).toMatchObject([{ ...open, due: "2027-03-20" }]);
    // Another day that has passed is the day on which it was due. It gives no reminder of its own.
    await correct("membership", id, { renews_on: "2027-03-22" }, {}, later);
    expect(await dates(id)).toMatchObject([{ ...open, due: "2027-03-22", reminds: [] }]);
    await correct("membership", id, { renews_on: "2027-05-22" }, {}, later);
    await correct("membership", id, { renews_on: "2027-04-01" }, {}, later);
    expect(await dates(id)).toMatchObject([{ ...open, due: "2027-04-01", reminds: [] }]);
    await correct("membership", id, { renews_on: null }, {}, later);
    expect(await plan(id)).toEqual(["bill 2027-04-01 withdrawn"]);
  });

  it("stand in the answer and not in the receipt, and the same request gets the same answer after a later change", async () => {
    const fields = { issuer: "Receipt Club", program: "Receipt Card", renews_on: "2027-08-01" };
    const [first, second] = [{ key: randomUUID() }, { key: randomUUID() }];
    const made = await enter("membership", fields, {}, first);
    const id = made.data.id;
    const moved = { action: "correct", changes: { kind: "membership", fields: { renews_on: "2027-09-01" } } };
    const body = { ...moved, expected_version: 1 };
    const changed = await change("membership", id, body, second);
    await correct("membership", id, { renews_on: "2027-10-01" });
    expect(made.data.dates).toMatchObject([{ type: "bill", due: "2027-08-01" }]);
    expect(changed.data.dates).toMatchObject([{ type: "bill", due: "2027-09-01" }]);
    expect(await enter("membership", fields, {}, first)).toEqual({ outcome: "replay", data: made.data });
    expect(await change("membership", id, body, second)).toEqual({ outcome: "replay", data: changed.data });
    for (const answer of [made, changed]) expect(await receipt(answer.data.receipt_id)).not.toMatch(/\d{4}-\d\d-\d\d/);
  });

  it("leave what is done as it is, and another day is a new item", async () => {
    const id = await entered("membership", { issuer: "Done Club", program: "Done Card", renews_on: "2027-03-12" });
    await end((await dates(id))[0]?.id as string);
    await correct("membership", id, { program: "Done Card New" });
    expect(await plan(id)).toEqual(["bill 2027-03-12 done"]);
    await correct("membership", id, { renews_on: "2028-03-12" });
    expect(await plan(id)).toEqual(["bill 2027-03-12 done", "bill 2028-03-12 open"]);
  });

  it("of a contact follow the birthday, the name and the wish to keep in touch", async () => {
    const id = await entered("contact", { name: "Cara Corrected", birthday: { month: 3, day: 15 } });
    await correct("contact", id, { birthday: { month: 8, day: 2, year: 1980 }, keep_in_touch: true });
    const list = await dates(id);
    expect(list.map(({ kind, state }) => `${kind} ${state}`).sort()).toEqual(["birthday open", "contact open"]);
    const birthday = list.find(({ kind }) => kind === "birthday")?.id as string;
    expect(await itemOf(birthday)).toMatchObject({ title: "Cara Corrected" });
    expect(await reminders(birthday)).toContain("2027-08-02: 2027-07-26 active");
    await correct("contact", id, { name: "Cara Newname" });
    const titles = async () => (await dates(id)).map(({ title, state }) => `${title} ${state}`);
    expect(await titles()).toEqual(["Cara Newname open", "Cara Newname open"]);
    await correct("contact", id, { keep_in_touch: false, birthday: null });
    expect(await titles()).toEqual(["Cara Newname withdrawn", "Cara Newname withdrawn"]);
  });

  it("of a contact are answered with the day of the item, also when only the name changed on a later day", async () => {
    const fields = { name: "Dora Day", birthday: { month: 2, day: 3 }, keep_in_touch: true };
    const asked = { key: randomUUID() };
    const made = await enter("contact", fields, {}, asked);
    const days = (answer: typeof made) => answer.data.dates.map(({ type, due }) => `${type} ${due}`).sort();
    expect(days(made)).toEqual(["birthday 2028-02-03", "contact 2027-06-08"]);
    const named = await correct("contact", made.data.id, { name: "Dora Night" }, {}, { on: "2027-03-20" });
    expect(days(named)).toEqual(days(made));
    await correct("contact", made.data.id, { birthday: { month: 5, day: 6 } });
    expect(await enter("contact", fields, {}, asked)).toEqual({ outcome: "replay", data: made.data });
  });

  it("say on their own page which record they belong to, and that it corrects them", async () => {
    const id = await entered("contact", { name: "Opal Linked", birthday: { month: 9, day: 9 }, keep_in_touch: true });
    const pages: Record<string, Row> = {};
    for (const one of await dates(id))
      pages[one.kind as string] = (await ask<{ data: Row }>("getTask", "get_task", { id: one.id }, {}, "read")).data;
    const { birthday, contact } = pages;
    const made_from = { kind: "contact", id };
    expect(birthday).toMatchObject({ made_from, steps: { correct: { allowed: true }, repeat: { allowed: false } } });
    expect(contact).toMatchObject({ made_from, steps: { correct: { allowed: true }, repeat: { allowed: true } } });
  });

  it("of points move by the day that changed, and another statement of the program takes over its own", async () => {
    const fields = { program: "Takeover Miles", unit: "miles" };
    const [june, july] = [
      { amount: "10", on: "2027-06-30" },
      { amount: "20", on: "2027-07-31" },
    ];
    const old = await entered("points_balance", {
      ...{ ...fields, balance: "30", as_of: "2027-02-01", expiries: [june, july] },
    });
    const late = await entered("points_balance", {
      ...{ ...fields, balance: "31", as_of: "2027-03-01", expiries: [june] },
    });
    expect([await plan(old), await plan(late)]).toEqual([["points 2027-06-30 open", "points 2027-07-31 open"], []]);
    await correct("points_balance", old, { expiries: [june, { ...july, on: "2027-08-31" }] });
    expect(await plan(old)).toEqual(["points 2027-06-30 open", "points 2027-08-31 open"]);
    await withdraw("points_balance", old);
    expect([await plan(old), await plan(late)]).toEqual([
      ["points 2027-06-30 withdrawn", "points 2027-08-31 withdrawn"],
      ["points 2027-06-30 open"],
    ]);
  });
});

describe("a withdrawal", () => {
  it("takes the record out of every list, ends its open items and is final", async () => {
    const id = await entered("membership", { issuer: "Out Club", program: "Out Card", renews_on: "2027-10-02" });
    const item = (await dates(id))[0]?.id as string;
    expect(await change("membership", id, { action: "withdraw", reason: "Entered twice" })).toMatchObject({
      data: { kind: "membership", id, row_version: 2, disposition: "withdrawn", dates: [] },
    });
    expect(await plan(id)).toEqual(["bill 2027-10-02 withdrawn"]);
    expect(await reminders(item)).not.toContainEqual(expect.stringContaining("active"));
    expect((await versions(id))[1]).toMatchObject({ action: "withdrawn", reason: "Entered twice" });
    expect(await near("membership", { issuer: "Out Club", program: "Out Card" })).toEqual([]);
    const { data } = await page("membership", id);
    expect(data).toMatchObject({ state: "withdrawn", steps: { correct: false, withdraw: false }, similar: [] });
    expect(data.versions[0]).toMatchObject({ action: "withdrawn", reason: "Entered twice" });
    expect(await withdraw("membership", id)).toMatchObject(invalid(["id"], "withdrawn"));
    expect(await correct("membership", id, { tier: "x" })).toMatchObject(invalid(["id"], "withdrawn"));
    // The person enters it again when it was right.
    expect(await enter("membership", { issuer: "Out Club", program: "Out Card" })).toMatchObject({
      data: { disposition: "created" },
    });
  });

  it("of a receipted expense is refused, and of a wrong reading lets the others count again", async () => {
    const id = await entered("expense", { what: "Receipted", on: "2027-01-17", amount: cad("70") });
    await db.admin.query("update life.expense set evidence_status = 'verified' where expense_id = $1", [id]);
    expect((await page("expense", id)).data.steps).toMatchObject({ correct: true, withdraw: false });
    expect(await withdraw("expense", id)).toMatchObject(invalid(["id"], "document_linked"));
    expect(await correct("expense", id, { paid_by: "Ada" })).toMatchObject({ outcome: "committed" });
    expect(await correct("expense", id, { tax: "1" })).toMatchObject(
      invalid(["changes", "fields", "tax"], "document_linked"),
    );
    const car = await entered("vehicle", { make: "Wrong", model: "Count" });
    const good = await entered("odometer", { vehicle: car, km: "900", on: "2027-03-02" });
    const wrong = await entered("odometer", { vehicle: car, km: "9000", on: "2027-03-01" });
    expect((await page("odometer", good)).data.conflict).toBe(true);
    await withdraw("odometer", wrong);
    expect((await page("odometer", good)).data.conflict).toBe(false);
  });

  it("of a log entry is its next version, and the log counts it no more", async () => {
    const flood = await entered("case", { what: "Withdraw flood" });
    const id = await entered("event", { what: "Withdrawn call", when: "2027-03-09", note: "By phone", case: flood });
    await rows().make("life.reminder", { event_id: id, remind_on: "2027-04-01", state: "active" });
    const log = async () =>
      (await ask<{ data: { total: number; entries: Row[] } }>("getDailyLog", "daily_log", {}, {}, "read")).data;
    const before = (await log()).total;
    expect(await withdraw("event", id)).toMatchObject({
      data: { kind: "event", id, row_version: 2, disposition: "withdrawn", ended_changes: [] },
    });
    const stands = await db.admin.query(
      `select e.state, v.state as version, v.title, v.fields, v.change_key, v.reason,
         (select array_agg(r.state) from life.reminder r where r.event_id = e.event_id) as reminders
       from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = $1`,
      [id],
    );
    expect(stands.rows).toEqual([
      {
        ...{ state: "withdrawn", version: "withdrawn", title: "Withdrawn call", reason: "Entered twice" },
        fields: { first: "2027-03-09", last: "2027-03-09", note: "By phone" },
        ...{ change_key: "event.withdrawn", reminders: ["cancelled"] },
      },
    ]);
    const now = await log();
    const entry = now.entries.find((one) => one.record_id === id && (one.change as Row).key === "event.created");
    expect(entry).toMatchObject({ withdrawn: { reason: "Entered twice" } });
    expect(now.total).toBe(before);
    expect((await page("event", id)).data).toMatchObject({
      ...{ state: "withdrawn", steps: { correct: false, withdraw: false } },
      versions: [{ action: "withdrawn", reason: "Entered twice" }, { action: "entered" }],
    });
    expect(await withdraw("event", id)).toMatchObject(invalid(["id"], "withdrawn"));
    expect(await near("event", { what: "Withdrawn call", when: "2027-03-09" })).not.toContainEqual(
      expect.objectContaining({ id }),
    );
  });

  it("of a log entry that a document supports too is refused", async () => {
    const id = await entered("event", { what: "Documented call", when: "2027-03-08" });
    const { evidence_id } = await rows().make("source.evidence", { kind: "operator_readback" });
    await rows().make("life.event_evidence", { event_id: id, evidence_id, role: "support" });
    expect((await page("event", id)).data.steps).toMatchObject({ correct: true, withdraw: false });
    expect(await withdraw("event", id)).toMatchObject(invalid(["id"], "document_linked"));
    await unavailable(evidence_id);
    expect(await withdraw("event", id)).toMatchObject(invalid(["id"], "document_linked"));
  });
});
