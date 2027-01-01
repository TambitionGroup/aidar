// PA-02 over HTTP: PUT /clients/{id}/entry-switches (API 04) and GET /activity?group=counted_at_once (API 05A). Every body is
// compared with the published contract. The AI client is simulated, and the tool that makes an entry comes with KD-09.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, proposalRows, seedObligation } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_entry_switches");
const NOW = "2027-04-12T09:00:00-04:00";
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
let a: Browser;
let b: Browser;
let token: string;
let assistant: string;
let blind: string;

async function read(name: SchemaName, path: string, browser = a): Promise<Body> {
  const response = await browser.fetch(path);
  const body: Body = await response.json();
  expect([response.status, body.code, readBody(name).safeParse(body).error]).toEqual([200, "OK", undefined]);
  return body.data;
}
const clients = async (): Promise<Body[]> => (await read("Clients", "/api/v1/clients")).clients;
async function connect(scopes: string[]) {
  const before = (await clients()).map((one) => one.id);
  const tokens = await new AiClient(stack.worker).connect(a, scopes);
  return { id: (await clients()).find((one) => !before.includes(one.id)).id as string, token: tokens.access_token };
}
async function put(client: string, body: object, { from = a, key = randomUUID() as string } = {}) {
  const init = { method: "PUT", body, headers: { "idempotency-key": key } };
  const response = await from.fetch(`/api/v1/clients/${client}/entry-switches`, init);
  const answer: Body = await response.json();
  const schema = response.status < 300 ? writeBody("EntrySwitchReceipt") : schemas.ErrorResult;
  expect(schema.safeParse(answer).error?.issues).toBeUndefined();
  return { status: response.status, ...answer };
}

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  for (const browser of [a, b])
    await browser.fetch(await browser.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  ({ id: assistant, token } = await connect(["aidar.context", "aidar.search", "aidar.events.write"]));
  blind = (await connect(["aidar.context", "aidar.events.write"])).id;
});

describe("PUT /clients/{id}/entry-switches", () => {
  it("turns one kind on, and the same request answers the same again", async () => {
    const key = randomUUID();
    const body = { kind: "date", on: true, expected_version: 0 };
    const done = await put(assistant, body, { key });
    expect(done).toMatchObject({
      ...{ status: 201, code: "COMMITTED", readback: { href: "/api/v1/clients" } },
      data: { client: assistant, kind: "date", on: true, version: 1 },
    });
    expect(await put(assistant, body, { key })).toMatchObject({ status: 200, code: "REPLAY", data: done.data });
    const [mine, other] = [assistant, blind].map(async (id) => (await clients()).find((one) => one.id === id));
    expect((await mine).entry_switches).toMatchObject({
      ...{ available: true, date: { on: true, version: 1 }, open_item: { on: false, version: 0 }, fact: { on: false } },
    });
    expect((await other).entry_switches).toMatchObject({ available: false, date: { on: false, version: 0 } });
  });

  it("refuses with a reason, and another person finds no client", async () => {
    const on = { kind: "date", on: true, expected_version: 0 };
    expect(await put(assistant, on)).toMatchObject({
      ...{ status: 412, code: "STALE_VERSION", current: { row_version: 1, fields: { on: true } } },
    });
    const invalid = (path: string, reason: string) => ({
      ...{ status: 422, code: "INVALID", issues: [{ path: [path], reason: `issue.${reason}` }] },
    });
    expect(await put(blind, on)).toMatchObject(invalid("on", "search_needed"));
    expect(await put(assistant, { ...on, kind: "expense" })).toMatchObject({ status: 422 });
    for (const [client, from] of [[assistant, b] as const, [randomUUID(), a] as const])
      expect(await put(client, on, { from })).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("takes no token of a client", async () => {
    const response = await stack.worker.fetch(`/api/v1/clients/${assistant}/entry-switches`, {
      method: "PUT",
      headers: {
        ...{ authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": randomUUID() },
      },
      body: JSON.stringify({ kind: "fact", on: true, expected_version: 0 }),
    });
    expect(response.status).toBe(401);
  });
});

describe("GET /activity?group=counted_at_once", () => {
  it("lists what counted through each own client", async () => {
    const list = (more = "", from = a) => read("Activity", `/api/v1/activity?group=counted_at_once${more}`, from);
    expect((await list()).rows).toEqual([]);
    const place = await placeOf(a);
    const made = proposalRows(stack.admin, place);
    const item = { id: "LADDER", title: "Return the ladder", state: "open", due_date: "2027-04-20" };
    await seedObligation(stack.admin, place, item, "personal", NOW);
    const record_id = idOf(place.tenant, item.id);
    const evidence = await made.told(assistant, NOW);
    const entry = await made.proposal({
      ...{ kind: "entry", state: "approved", approved: 1, by: "client", evidence },
      ...{ record_kind: "deadline", record_id },
    });
    const say = (text: string, value: string) => stack.admin.query(text, [value]);
    await say("update life.proposal_decision set reason = 'entry.date.enabled/1' where proposal_id = $1", entry);
    await stack.admin.query(
      `insert into life.record_version (tenant_id, record_kind, record_id, version_no, action, fields, evidence_id, actor, actor_kind)
       values ($1, 'deadline', $2, 50, 'recorded', '{}', $3, $4, 'client')`,
      [place.tenant, record_id, evidence, place.account],
    );
    const row = {
      ...{ id: entry, kind: "date", title: { text: "Return the ladder" }, value: "2027-04-20", similar: null },
      ...{ record: { kind: "deadline", id: record_id }, said: { through: "Simulated client" }, state: "not_verified" },
    };
    expect((await list()).rows).toMatchObject([row]);
    expect((await list(`&client=${assistant}`)).rows).toHaveLength(1);
    expect((await list(`&client=${blind}`)).rows).toEqual([]);
    expect((await list("", b)).rows).toEqual([]);
    expect((await clients()).find((one) => one.id === assistant).counted).toBe(1);
    expect((await read("Task", `/api/v1/tasks/${record_id}`)).row.said_through).toBe("Simulated client");
  });
});
