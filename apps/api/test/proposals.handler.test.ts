// PA-02 over HTTP: what waits for a decision, what each proposal says, and the decision on exactly one revision. Every body is
// compared with the published contract. All entries are made up.
import { messageKeys, readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, proposalRows, seedHome0412, seedObligation, standIns } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { recordFields } from "../../../packages/contracts/src/core/records.ts";
import { Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_proposals");
const NOW = "2027-04-12T09:00:00-04:00";
const PROPOSALS = "/api/v1/proposals";
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
let a: Browser;
let b: Browser;
let place: Awaited<ReturnType<typeof placeOf>>;
let made: ReturnType<typeof proposalRows>;
const id = (name: string) => idOf(place.tenant, name);

async function read(name: SchemaName, path: string, browser = a): Promise<Body> {
  const response = await browser.fetch(path);
  const body: Body = await response.json();
  expect([response.status, body.code, readBody(name).safeParse(body).error]).toEqual([200, "OK", undefined]);
  return body;
}
const one = async (proposal: string) => (await read("Proposal", `${PROPOSALS}/${proposal}`)).data;
const entry = (type: string, fields: object, more: object = {}) =>
  made.proposal({ kind: "entry", entry_type: type, title: `Sample ${type}`, content: { fields }, ...more });

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  for (const browser of [a, b])
    await browser.fetch(await browser.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  place = await placeOf(a);
  made = proposalRows(stack.admin, place);
  await standIns(stack.admin);
  await seedHome0412(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) });
  await seedObligation(
    stack.admin,
    place,
    { id: "ROUTER", title: "Return the router", state: "open", due_date: "2027-04-20" },
    "personal",
    "2027-04-01T09:00:00-04:00",
  );
});

describe("one proposal", () => {
  it("has the fields of every sheet in the order of the contract", async () => {
    for (const [kind, sheet] of Object.entries(recordFields)) {
      const { rows } = await stack.admin.query("select field, required from life.sheet_fields($1) order by place", [
        kind,
      ]);
      const shape = Object.entries(sheet.shape as Record<string, { isOptional(): boolean }>).map(([field, type]) => ({
        field,
        required: !type.isOptional(),
      }));
      expect([kind, rows]).toEqual([kind, shape]);
    }
  });

  it("shows every kind of value of an entry, and names what an approval still needs", async () => {
    const vehicle = (await made.rows.make("life.vehicle", { make: "Sample", model: "Estate", model_year: 2021 }))
      .vehicle_id;
    const sheets: [kind: string, fields: object, missing: string[]][] = [
      [
        "deadline",
        {
          what: "Renew the permit",
          due: "2027-06-30",
          type: "permit",
          repeats: { every: 12, unit: "month", from: "due" },
        },
        [],
      ],
      ["deadline", {}, ["what"]],
      [
        "expense",
        { what: "New tyres", on: "2027-04-02", amount: { amount: "412.50" }, service: "SVC-07", tax: "47.45" },
        ["currency"],
      ],
      ["odometer", { vehicle, km: "48210", on: "2027-04-10" }, []],
      [
        "points_balance",
        { program: "Sample points", balance: "12000", unit: "points", expiries: [{ amount: "500", on: "2027-12-31" }] },
        ["as_of"],
      ],
      ["contact", { name: "Sample neighbour", birthday: { month: 5, day: 4 }, keep_in_touch: true }, []],
      ["vehicle", { make: "Sample", model: "Van", year: 2019 }, []],
      [
        "case_experience",
        { case: null, lessons: "Ask early", triggers: [{ words: "Ask again", on: "2028-01-10" }] },
        ["case"],
      ],
    ];
    for (const [kind, fields, missing] of sheets) {
      const { row, fields: shown } = await one(await entry(kind, fields));
      expect([kind, row.missing, row.type]).toEqual([kind, missing, kind]);
      expect(shown.map(({ field }: Body) => field)).toEqual(Object.keys(recordFields[kind as "deadline"].shape));
      const given = Object.entries(fields).filter(([, value]) => value !== null);
      expect(
        shown
          .filter(({ value }: Body) => value !== null)
          .map(({ field }: Body) => field)
          .sort(),
      ).toEqual(given.map(([field]) => field).sort());
    }
    const odometer = await one(await entry("odometer", { vehicle, km: "48210", on: "2027-04-10" }));
    expect(odometer.fields.map(({ value }: Body) => value)).toEqual([
      { record: { kind: "vehicle", id: vehicle, title: { text: "Sample Estate 2021" } } },
      { number: "48210", unit: "km" },
      { on: "2027-04-10" },
    ]);
  });

  it("of a change has the present value beside the new one, and the one from when it was said after a newer version", async () => {
    const content = {
      ...{ record: { kind: "deadline", id: id("ROUTER"), version: 1 }, action: "correct" },
      ...{ fields: { due: "2027-04-28" }, before: { due: "2027-04-20" } },
    };
    const proposal = await made.proposal({
      kind: "entry",
      entry_type: "change",
      title: "Return the router later",
      content,
    });
    const was = await one(proposal);
    expect(was).toMatchObject({
      record: {
        kind: "deadline",
        id: id("ROUTER"),
        row_version: 1,
        title: { text: "Return the router" },
        newer: false,
      },
      fields: [{ field: "due", value: { on: "2027-04-28" }, now: { on: "2027-04-20" } }],
      decisions: ["approve", "correct", "reject"],
      blocked_by: null,
    });
    expect(was.fields[0]).not.toHaveProperty("when_said");
    const response = await a.post(
      `/api/v1/records/deadline/${id("ROUTER")}/versions`,
      { action: "correct", expected_version: 1, changes: { due: "2027-04-22" } },
      { "idempotency-key": crypto.randomUUID() },
    );
    expect(response.status).toBe(201);
    expect(await one(proposal)).toMatchObject({
      record: { row_version: 2, newer: true },
      fields: [
        { field: "due", value: { on: "2027-04-28" }, now: { on: "2027-04-22" }, when_said: { on: "2027-04-20" } },
      ],
      decisions: ["correct", "reject"],
      blocked_by: "out_of_date",
    });
  });

  it("that is an appointment shows its time with the zone, and is declined and not rejected", async () => {
    const proposal = await made.proposal({
      ...{ kind: "appointment", title: "Dentist", expires_at: "2027-04-14T10:00:00-04:00" },
      content: { text: "Dentist", start: "2027-04-22T14:00:00-04:00", end: "2027-04-22T14:30:00-04:00" },
    });
    expect(await one(proposal)).toMatchObject({
      row: { kind: "appointment", stage: "awaits_you", drops_at: "2027-04-14T14:00:00+00:00" },
      change: { action: "create", before: null, after: { zone: "America/Toronto", zone_assumed: true } },
      decisions: ["approve", "correct", "decline"],
    });
  });
});

describe("the list of proposals", () => {
  it("has the numbers of the groups, and a text for every key", async () => {
    await made.proposal({ state: "approved", approved: 1, items: [{}], attempts: [{ item: 1, state: "failed" }] });
    const waiting = await read("Proposals", PROPOSALS);
    const { numbers, rows } = waiting.data;
    expect([waiting.data.group, rows.length]).toEqual(["waiting", numbers.waiting]);
    for (const group of ["said", "failed"]) {
      const { data } = await read("Proposals", `${PROPOSALS}?group=${group}`);
      expect([group, data.rows.length, data.numbers]).toEqual([group, numbers[group], numbers]);
    }
    for (const row of rows) expect((await one(row.id)).row).toEqual(row);
    const keys = rows.map((row: Body) => row.title.neutral_key).filter(Boolean);
    expect(keys.filter((key: string) => !messageKeys.includes(key as never))).toEqual([]);
  });

  it("of another person is empty, and one of them is not found", async () => {
    const proposal = await entry("deadline", { what: "Only mine" });
    expect((await read("Proposals", PROPOSALS, b)).data.rows.map((row: Body) => row.id)).not.toContain(proposal);
    expect((await b.fetch(`${PROPOSALS}/${proposal}`)).status).toBe(404);
  });
});

describe("a decision", () => {
  const send = async (
    proposal: string,
    body: object,
    key: string = crypto.randomUUID(),
    browser = a,
  ): Promise<[number, Body]> => {
    const response = await browser.post(`${PROPOSALS}/${proposal}/decisions`, body, { "idempotency-key": key });
    return [response.status, await response.json()];
  };
  async function done(proposal: string, body: object, key?: string): Promise<Body> {
    const [status, sent] = await send(proposal, body, key);
    expect([status, sent.code, writeBody("DecisionReceipt").safeParse(sent).error]).toEqual([
      201,
      "COMMITTED",
      undefined,
    ]);
    expect(sent.readback.href).toBe(`${PROPOSALS}/${proposal}`);
    return sent.data;
  }

  it("records an entry, repeats its answer and refuses the same key for something else", async () => {
    const proposal = await entry("deadline", { what: "Book the sample hall", due: "2027-05-04" });
    const key = crypto.randomUUID();
    const first = await done(proposal, { decision: "approve", revision: 1 }, key);
    expect(first).toMatchObject({ stage: "recorded", became: { kind: "deadline", row_version: 1 }, ended_changes: [] });
    const [status, again] = await send(proposal, { decision: "approve", revision: 1 }, key);
    expect([status, again.code, again.data]).toEqual([200, "REPLAY", first]);
    expect((await send(proposal, { decision: "reject", revision: 1 }, key))[0]).toBe(409);
    expect((await one(proposal)).row).toMatchObject({ stage: "recorded" });
    expect((await read("Task", `/api/v1/tasks/${first.became.id}`)).data.row.title).toEqual({
      text: "Book the sample hall",
    });
  });

  it("answers with what the page did not show yet, and with each refused field", async () => {
    const proposal = await entry("deadline", { what: "Return the router" });
    const [status, sent] = await send(proposal, { decision: "approve", revision: 1 });
    expect([status, sent.code, schemas.ErrorResult.safeParse(sent).error, sent.current.fields.because]).toEqual([
      412,
      "STALE_VERSION",
      undefined,
      "similar_exists",
    ]);
    expect(sent.current.fields.similar.map((s: Body) => s.id)).toEqual([id("ROUTER")]);
    const empty = await entry("deadline", {});
    const [invalid, refused] = await send(empty, { decision: "approve", revision: 1 });
    expect([invalid, refused.issues]).toEqual([
      422,
      [{ path: ["changes", "entry", "fields", "what"], reason: expect.objectContaining({}) }],
    ]);
    expect((await send(empty, { decision: "approve", revision: 1 }, undefined, b))[0]).toBe(404);
  });

  it("masks a long number in the words of a correction, and says so", async () => {
    const proposal = await entry("deadline", { what: "Call the sample bank" });
    const number = ["4539", "1488", "0343", "6467"].join(" ");
    const body = {
      decision: "correct",
      revision: 1,
      changes: { entry: { type: "deadline", fields: { what: `Call about ${number}` } } },
    };
    const [status, sent] = await send(proposal, body);
    expect([status, sent.masked]).toEqual([201, [["changes", "entry", "fields", "what"]]]);
    expect(JSON.stringify(await one(proposal))).not.toContain("0343");
    expect((await one(proposal)).row).toMatchObject({ revision: 2, stage: "awaits_you" });
  });

  it("on a list names the items, and withdraws the rest", async () => {
    const proposal = await made.proposal({ items: [{}, {}, {}] });
    expect(await done(proposal, { decision: "correct", revision: 1, changes: { left_out: [2] } })).toMatchObject({
      revision: 2,
    });
    expect(await done(proposal, { decision: "approve", revision: 2 })).toMatchObject({ stage: "cannot_be_written" });
    expect((await send(proposal, { decision: "check", revision: 2, items: [1] }))[0]).toBe(422);
    await done(proposal, { decision: "withdraw", revision: 2, items: [3], reason: "Not this one" });
    expect(await done(proposal, { decision: "withdraw", revision: 2 })).toMatchObject({ stage: "withdrawn" });
    const shown = await one(proposal);
    // An operator may have taken a change before it was withdrawn, so its end can still be checked.
    expect([shown.row.stage, shown.decisions]).toEqual(["withdrawn", ["check"]]);
  });
});
