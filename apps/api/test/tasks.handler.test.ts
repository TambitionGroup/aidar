// PA-02 over HTTP: the open items of a person, what the person does with one of them, and the health marker of a record.
// Every body is compared with the published contract. All items are made up.
import { randomUUID } from "node:crypto";
import { messageKeys, readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, seedHome0412, seedObligation } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_tasks");
const NOW = "2027-04-12T09:00:00-04:00";
const TASKS = "/api/v1/tasks";
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
let a: Browser;
let b: Browser;
let place: Awaited<ReturnType<typeof placeOf>>;
const id = (name: string) => idOf(place.tenant, name);

async function read(name: SchemaName, path: string, browser = a): Promise<Body> {
  const response = await browser.fetch(path);
  const body: Body = await response.json();
  expect([response.status, readBody(name).safeParse(body).error]).toEqual([200, undefined]);
  return body;
}
async function write(
  name: SchemaName,
  path: string,
  body: object,
  { key = randomUUID() as string, browser = a } = {},
): Promise<{ status: number; body: Body }> {
  const response = await browser.post(path, body, { "idempotency-key": key });
  const answer: Body = await response.json();
  const shape = response.status < 300 ? writeBody(name) : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, body: answer };
}
type Asked = Parameters<typeof write>[3];
const change = (item: string, body: object, asked?: Asked) =>
  write("ItemReceipt", `/api/v1/records/deadline/${id(item)}/versions`, body, asked);
const mark = (kind: string, record: string, body: object, asked?: Asked) =>
  write("HealthMarkerReceipt", `/api/v1/records/${kind}/${record}/health-marker`, body, asked);
const row = async (item: string) => (await read("Task", `${TASKS}/${id(item)}`)).data.row;
const item = (name: string, title: string, more: object = {}) =>
  seedObligation(
    stack.admin,
    place,
    { id: name, title, state: "open", ...more },
    "personal",
    "2027-04-01T09:00:00-04:00",
  );

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  for (const one of [a, b])
    await one.fetch(await one.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  place = await placeOf(a);
  await seedHome0412(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) });
  await item("ROUTER", "Return the router", { due_date: "2027-04-20" });
  await item("DESK", "Sell the desk");
});

describe("the open items", () => {
  it("come in the groups of the page, with a text for every key", async () => {
    const all = await read("Tasks", TASKS);
    const { group, numbers, rows } = all.data;
    expect([group, rows.length]).toEqual(["all", numbers.all]);
    expect(rows.map((one: Body) => one.id)).toEqual(expect.arrayContaining([id("ROUTER"), id("DESK")]));
    for (const name of ["due_30", "overdue", "waiting", "closed"]) {
      const { data } = await read("Tasks", `${TASKS}?group=${name}`);
      expect([name, data.rows.length, data.numbers]).toEqual([name, numbers[name], numbers]);
    }
    const keys = rows.flatMap((one: Body) => [one.title.neutral_key, one.next_action?.label_key]).filter(Boolean);
    expect(keys.filter((key: string) => !messageKeys.includes(key as never))).toEqual([]);
    for (const one of rows) await read("Task", `${TASKS}/${one.id}`);
  });

  it("of another person are not there, and a group or a cursor that is none is refused", async () => {
    expect((await read("Tasks", TASKS, b)).data.rows).toEqual([]);
    const answers = [];
    for (const path of [`${TASKS}/${id("ROUTER")}`, `${TASKS}?group=other`, `${TASKS}?cursor=x.1`]) {
      const response = await b.fetch(path);
      answers.push([response.status, ((await response.json()) as Body).code]);
    }
    expect(answers[0]).toEqual([404, "NOT_FOUND"]);
    expect(answers[1]).toEqual([422, "INVALID"]);
    expect(["INVALID", "STALE_CURSOR"]).toContain(answers[2]?.[1]);
    expect((await new Browser(stack.worker).fetch(TASKS)).status).toBe(401);
  });
});

describe("a change of an open item", () => {
  it("answers with the new version and where to read it, and the same request again with the same answer", async () => {
    const key = randomUUID();
    const body = {
      ...{ action: "correct", expected_version: 1, reason: "The shop said so" },
      changes: {
        ...{ due: "2027-05-31", remind_on: "2027-05-28", priority: "high", type: "return" },
        ...{ amount: { amount: "89.99", currency: "CAD" }, repeats: { every: 1, unit: "month", from: "due" } },
      },
    };
    const first = await change("ROUTER", body, { key });
    expect(first).toMatchObject({
      status: 201,
      body: {
        ...{ code: "COMMITTED", readback: { href: `${TASKS}/${id("ROUTER")}` } },
        data: { id: id("ROUTER"), row_version: 2, disposition: "corrected", next_item: null },
      },
    });
    const again = await change("ROUTER", body, { key });
    expect([again.status, again.body]).toEqual([200, { ...first.body, code: "REPLAY" }]);
    expect(await row("ROUTER")).toMatchObject({
      ...{ row_version: 2, due: "2027-05-31", remind_on: "2027-05-28", priority: "high", type: "return" },
      ...{ amount: { amount: "89.99", currency: "CAD" }, repeats: { every: 1, unit: "month", from: "due" } },
    });
    expect(await change("ROUTER", { ...body, reason: "Another" }, { key })).toMatchObject({
      ...{ status: 409, body: { code: "CONFLICT_KEY" } },
    });
    // The page shows who changed what, in words that exist.
    const { versions } = (await read("Task", `${TASKS}/${id("ROUTER")}`)).data;
    expect(versions[0]).toMatchObject({ actor: "user", self: true, reason: "The shop said so" });
    const keys = versions.flatMap((one: Body) => [one.change.key, ...one.fields.map((f: Body) => f.label_key)]);
    expect(keys.filter((one: string) => !messageKeys.includes(one as never))).toEqual([]);
  });

  it("goes through the life of an item, and names the next date", async () => {
    const version = async () => (await row("ROUTER")).row_version;
    const act = async (body: object) => change("ROUTER", { expected_version: await version(), ...body });
    const done = await act({ action: "done", done_on: "2027-04-12", note: "Brought back" });
    expect(done.body.data).toMatchObject({ disposition: "done", next_item: { due: "2027-06-30" }, no_next_item: null });
    expect(await row("ROUTER")).toMatchObject({ state: "done", closed: { on: "2027-04-12", reason: "Brought back" } });
    expect((await act({ action: "reopen" })).body.data).toMatchObject({
      disposition: "reopened",
      next_item_kept: null,
    });
    expect((await act({ action: "cancel", reason: "Kept it", scope: "all" })).body.data.disposition).toBe("cancelled");
    await act({ action: "reopen" });
    expect((await act({ action: "withdraw", reason: "Entered twice" })).body.data.disposition).toBe("withdrawn");
    expect(await row("ROUTER")).toMatchObject({ state: "withdrawn", closed: { reason: "Entered twice" } });
  });

  it("is refused with what is wrong, and nothing is written", async () => {
    const before = await row("DESK");
    await item("SHELF", "Sell the shelf board");
    const cases: [body: object, status: number, answer: object][] = [
      [
        { action: "done", expected_version: 1, done_on: "2027-04-13" },
        ...([422, { code: "INVALID", issues: [{ path: ["done_on"], reason: "issue.date_in_future" }] }] as const),
      ],
      [{ action: "correct", expected_version: 1, changes: {} }, 422, { code: "INVALID" }],
      [{ action: "correct", expected_version: 1, changes: { due: "soon" } }, 422, { code: "INVALID" }],
      [
        { action: "correct", expected_version: 1, changes: { repeats: { every: 1, unit: "month", from: "due" } } },
        ...([422, { issues: [{ path: ["changes", "repeats"], reason: "issue.due_needed" }] }] as const),
      ],
      [
        { action: "done", expected_version: 7, done_on: "2027-04-12" },
        ...([412, { code: "STALE_VERSION", current: { row_version: 1, fields: { state: "open" } } }] as const),
      ],
      [
        { action: "correct", expected_version: 1, changes: { what: "Sell the shelf boards" } },
        ...([412, { code: "STALE_VERSION", current: { fields: { similar: [{ id: id("SHELF") }] } } }] as const),
      ],
    ];
    for (const [body, status, answer] of cases)
      expect(await change("DESK", body), JSON.stringify(body)).toMatchObject({ status, body: answer });
    expect(await row("DESK")).toEqual(before);
    expect(
      await change("DESK", { action: "done", expected_version: 1, done_on: "2027-04-12" }, { browser: b }),
    ).toMatchObject({ status: 404 });
  });

  it("masks a long number in the words of the person", async () => {
    await item("FORM", "Send the form");
    const number = ["046", "454", "286"].join("-"); // nobody holds it: no number of this kind starts with 0
    const { body } = await change("FORM", { action: "cancel", expected_version: 1, reason: `Number ${number}` });
    expect(body.masked).toHaveLength(1);
    expect(JSON.stringify((await read("Task", `${TASKS}/${id("FORM")}`)).data)).not.toContain("454");
  });
});

describe("the health marker of a record", () => {
  it("hides the words on the list and shows them again when it is taken away", async () => {
    await item("KNEE", "Ask about the knee", { due_date: "2027-04-22" });
    const set = await mark("deadline", id("KNEE"), { action: "set", expected_version: 1, subject: place.self });
    expect(set).toMatchObject({
      status: 201,
      body: {
        readback: { href: `${TASKS}/${id("KNEE")}` },
        data: { kind: "deadline", row_version: 2, persons: [place.self], marked: 0, left: null, unwritten: [] },
      },
    });
    const shown = await row("KNEE");
    expect(shown).toMatchObject({ title: { neutral_key: "title.health_follow_up" }, type: "health", row_version: 2 });
    expect(JSON.stringify((await read("Tasks", TASKS)).data)).not.toContain("knee");
    const clear = await mark("deadline", id("KNEE"), { action: "clear", expected_version: 2, subject: place.self });
    expect(clear.body.data).toMatchObject({ row_version: 3, persons: [], left: { total: 0, rows: [] } });
    expect((await row("KNEE")).title).toEqual({ text: "Ask about the knee" });
  });

  it("opens the entry or the case of a marked record, and refuses what nobody may mark", async () => {
    const { rows } = await stack.admin.query(
      "select event_id, row_version from life.event where tenant_id = $1 and kind = 'policy_renewal' and health_subject_id is null limit 1",
      [place.tenant],
    );
    const { event_id, row_version } = rows[0];
    const body = { action: "set", expected_version: row_version, subject: place.self };
    expect((await mark("event", event_id, body, { browser: b })).status).toBe(404);
    expect(await mark("event", event_id, { ...body, subject: randomUUID() })).toMatchObject({
      ...{ status: 403, body: { code: "DENIED" } },
    });
    expect((await mark("event", event_id, body)).body.readback.href).toBe(`/api/v1/events/${event_id}`);
    await read("EventDetail", `/api/v1/events/${event_id}`);
    expect(await mark("event", event_id, { ...body, action: "clear", expected_version: 1 })).toMatchObject({
      ...{ status: 412, body: { code: "STALE_VERSION" } },
    });
    expect((await mark("weather", event_id, body)).status).toBe(422);
  });
});

describe("the session", () => {
  it("names the provider with which the account signs in", async () => {
    const response = await a.fetch("/api/v1/session");
    const body: Body = await response.json();
    expect(readBody("Session").safeParse(body).error).toBeUndefined();
    expect(body.data.sign_in_with).toEqual(["google"]);
  });
});
