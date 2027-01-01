// The designated writer of a function through the Worker (API contract 04 and 06): what a person sees in Sources, and
// the one route that moves a function. The AI clients are simulated.
import { randomUUID } from "node:crypto";
import { type ClientsData, readBody, schemas, writeBody } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, useStack } from "./stack.ts";

// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely after its schema accepted it.
type Any = any;
const stack = useStack("api_writers");
const MAIL = ["aidar.context", "aidar.events.write"];
const ALL = [...MAIL, "aidar.brief.write", "aidar.effects"];
let a: Browser;
let b: Browser;
let first: string;
let second: string;
let reader: string;

const read = async (from: Browser) => {
  const body = (await (await from.fetch("/api/v1/clients")).json()) as { data: ClientsData };
  expect(readBody("Clients").safeParse(body).error).toBeUndefined();
  return body.data;
};
async function refused(from: Browser, where: string, init: Parameters<Browser["fetch"]>[1]) {
  const response = await from.fetch(where, init);
  const body: Any = await response.json();
  expect(schemas.ErrorResult.safeParse(body).error).toBeUndefined();
  return { status: response.status, code: body.code, body };
}
const path = (name: string) => `/api/v1/clients/writers/${name}`;
const put = (from: Browser, name: string, body: object, key: string = randomUUID()) =>
  from.fetch(path(name), { method: "PUT", body, headers: { "idempotency-key": key } });
/** Connects one more client and returns the ID of its access. */
const connect = async (from: Browser, scope: string[]) => {
  const before = (await read(from)).clients.map((one) => one.id);
  await new AiClient(stack.worker).connect(from, scope);
  return (await read(from)).clients.find((one) => !before.includes(one.id))?.id as string;
};

beforeAll(async () => {
  a = new Browser(stack.worker);
  b = new Browser(stack.worker);
  await a.signIn(stack);
  await b.signIn(stack);
  first = await connect(a, MAIL);
  second = await connect(a, ALL);
  reader = await connect(a, ["aidar.context"]);
});

describe("GET /clients", () => {
  it("names the writer of each function, and who else could be it", async () => {
    const { writers } = await read(a);
    expect(writers.map((one) => [one.function, one.client, one.version, one.can_write])).toEqual([
      ["mail_event", first, 1, [first, second].sort()],
      ["mail_slot", first, 1, [first, second].sort()],
      // The writer of a reading on request is the client of the task that the person enters, never one by its connection.
      ["mail_request", null, 0, [first, second].sort()],
      ["morning_brief", second, 1, [second]],
      ["effects", second, 1, [second]],
    ]);
  });
  it("lists the five functions also for a person without any client", async () => {
    const { clients, writers } = await read(b);
    expect([clients, writers.map((one) => one.client), writers.map((one) => one.version)]).toEqual([
      ...[[], [null, null, null, null, null], [0, 0, 0, 0, 0]],
    ]);
  });
});

describe("PUT /clients/writers/{function}", () => {
  it("moves a function once, and the same request answers the same again", async () => {
    const key = randomUUID();
    const body = { client: second, expected_version: 1 };
    const response = await put(a, "mail_slot", body, key);
    const answer: Any = await response.json();
    expect(writeBody("WriterReceipt").safeParse(answer).error).toBeUndefined();
    expect([response.status, answer]).toMatchObject([
      201,
      { code: "COMMITTED", data: { function: "mail_slot", client: second, version: 2 } },
    ]);
    expect(answer.readback).toEqual({ href: "/api/v1/clients" });
    const again = await put(a, "mail_slot", body, key);
    expect([again.status, await again.json()]).toEqual([200, { ...answer, code: "REPLAY" }]);
    // The same key for another function is another request.
    const other = await refused(a, path("mail_event"), { method: "PUT", body, headers: { "idempotency-key": key } });
    expect(other).toMatchObject({ status: 409, code: "CONFLICT_KEY" });
    expect((await read(a)).writers.map((one) => one.client)).toEqual([first, second, null, second, second]);
  });

  it("leaves a function open", async () => {
    expect((await put(a, "effects", { client: null, expected_version: 1 })).status).toBe(201);
    const effects = (await read(a)).writers.find((one) => one.function === "effects");
    expect(effects).toMatchObject({ client: null, left_open: true, version: 2 });
  });

  it("refuses with the reason that a person can act on", async () => {
    const attempt = (body: object, name = "mail_event", from = a) => refused(from, path(name), { method: "PUT", body });
    expect(await attempt({ client: second, expected_version: 7 })).toMatchObject({
      ...{ status: 412, code: "STALE_VERSION", body: { current: { row_version: 1, fields: { client: first } } } },
    });
    expect(await attempt({ client: reader, expected_version: 1 })).toMatchObject({
      ...{ status: 422, code: "INVALID", body: { issues: [{ path: ["client"], reason: "issue.scope_missing" }] } },
    });
    for (const from of [a, b])
      expect(await attempt({ client: from === a ? randomUUID() : first, expected_version: 1 }, "mail_event", from)) //
        .toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(await attempt({ client: second, expected_version: 1 }, "everything")).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["function"], reason: "issue.not_allowed" }] } },
    });
    expect(await attempt({ expected_version: 1 })).toMatchObject({ status: 422 });
    expect((await read(a)).writers[0]?.client).toBe(first);
  });

  it("takes no token of a client", async () => {
    const tokens = await new AiClient(stack.worker).connect(a, ALL);
    const response = await stack.worker.fetch(path("effects"), {
      method: "PUT",
      headers: {
        ...{ authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
        "idempotency-key": randomUUID(),
      },
      body: JSON.stringify({ client: null, expected_version: 1 }),
    });
    expect(response.status).toBe(401);
  });
});
