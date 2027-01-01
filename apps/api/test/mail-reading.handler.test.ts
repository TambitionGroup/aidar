// XO-08 over HTTP: the two mail buttons, the task behind them and the one start of a press (API contract 05C, Mail reading
// on request). The vendor of the task is simulated. Synthetic people only, no real task and no real mailbox.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { createSimulatedRoutines } from "@aidar/simulators/routine";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { idOf } from "../../../ops/db/test/seed.ts";
import { type Place, seedSources } from "../../../ops/db/test/slice-seed.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const vendor = createSimulatedRoutines();
const stack = useStack("api_mail_reading", { simulators: [vendor] });
const NOW = "2027-02-12T09:10:00-05:00";
const TASK = "trig_SampleTask0001";
const ADDRESS = `https://api.anthropic.com/v1/claude_code/routines/${TASK}/fire`;
const TOKEN = `sample-${"t".repeat(50)}`;
const SCOPES = ["aidar.context", "aidar.events.write"];
let a: Browser;
let b: Browser;
let place: Place;
let client: string;
let access: string;

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
type Sent = { browser?: Browser; key?: string };
/** Everything that a browser was ever sent, so that a test can look for the token. */
const seen: string[] = [];
async function send(method: string, path: string, schema: SchemaName, body?: object, sent: Sent = {}) {
  const { browser = a, key = randomUUID() } = sent;
  const init = { method, ...(body && { body }), headers: { "idempotency-key": key } };
  const response = await browser.fetch(path, init);
  const text = await response.text();
  seen.push(text);
  const answer: Any = JSON.parse(text);
  const shape = response.status < 300 ? writeBody(schema) : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, ...answer } as Any;
}
async function read(path: string, schema: SchemaName, browser = a): Promise<Any> {
  const response = await browser.fetch(path);
  const text = await response.text();
  seen.push(text);
  const answer: Any = JSON.parse(text);
  if (response.status === 200) expect(readBody(schema).safeParse(answer).error).toBeUndefined();
  return { status: response.status, ...answer };
}
const press = (provider = "microsoft", sent: Sent = {}) =>
  send("POST", "/api/v1/mail-reads", "MailPress", { provider }, sent);
const setUp = (change: object = {}, sent: Sent = {}) =>
  send("PUT", "/api/v1/mail-reader", "MailReaderReceipt", { address: ADDRESS, token: TOKEN, client, ...change }, sent);
const remove = () => send("DELETE", "/api/v1/mail-reader", "MailReaderReceipt");
const buttons = async (browser = a) => (await read("/api/v1/home", "Home", browser)).data.mail_buttons;
const why = ({ status, code, issues }: Any) => [
  ...[status, code],
  ...(issues ?? []).map((x: Any) => [x.path.join("."), x.reason]),
];

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  await a.signIn(stack);
  await b.signIn(stack);
  place = await placeOf(a);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-02-12T08:00:00-05:00");
  access = (await new AiClient(stack.worker).connect(a, SCOPES)).access_token;
  client = (await read("/api/v1/clients", "Clients")).data.clients[0].id;
});
beforeEach(async () => {
  await stack.admin.query("delete from source.read_request");
  vendor.answerWith(null);
  vendor.meanwhile(null);
  vendor.register(TASK, TOKEN);
  expect((await setUp()).code).toBe("COMMITTED");
});

describe("the task that a press starts", () => {
  it("is set up once and shown among the sources, never with its token", async () => {
    const answer = await setUp();
    expect([answer.status, answer.code, answer.readback]).toEqual([201, "COMMITTED", { href: "/api/v1/sources" }]);
    const shown = { set_up_at: expect.any(String), client_id: client, last_start: null };
    expect(answer.data.mail_reader).toEqual(shown);
    expect((await read("/api/v1/sources", "Sources")).data.mail_reader).toEqual(shown);
    const { writers } = (await read("/api/v1/clients", "Clients")).data;
    expect(writers.find((one: Any) => one.function === "mail_request")).toMatchObject({ client });
  });
  it("keeps its token encrypted, for its own task only", async () => {
    const { rows } = await stack.admin.query("select * from access.operator_task");
    expect(rows).toHaveLength(1);
    expect(rows[0].task_ref).toBe(TASK);
    expect(rows[0].encrypted_token.includes(Buffer.from(TOKEN))).toBe(false);
    expect(rows[0].encrypted_token.length).toBe(12 + TOKEN.length + 16);
  });
  it("starts nothing when it is set up, because a start counts as use of the subscription", async () => {
    const before = vendor.asked().length;
    await setUp();
    await setUp({ address: undefined, token: undefined });
    await remove();
    expect(vendor.asked()).toHaveLength(before);
  });
  it("takes another client alone, and no other host, task or half an answer", async () => {
    expect((await setUp({ address: undefined, token: undefined })).code).toBe("COMMITTED");
    for (const change of [
      { address: ADDRESS.replace("api.anthropic.com", "api.example.com") },
      { address: ADDRESS.replace(TASK, "trig_/../other") },
      { address: `${ADDRESS}?x=1` },
      { token: undefined },
      { address: undefined },
      { client: randomUUID() },
    ])
      expect(why(await setUp(change)).slice(0, 2)).toEqual([422, "INVALID"]);
  });
  it("is removed, and a press then says that it is missing", async () => {
    expect((await remove()).data.mail_reader).toBeNull();
    expect((await read("/api/v1/sources", "Sources")).data.mail_reader).toBeNull();
    expect(why(await press())).toEqual([422, "INVALID", ["provider", "issue.set_up_needed"]]);
    expect((await remove()).code).toBe("COMMITTED"); // it is gone already
  });
});

describe("a press", () => {
  it("stores one request and starts the task once, with one fixed sentence", async () => {
    const before = [vendor.asked().length, vendor.started()];
    const { status, code, data, readback } = await press();
    expect([status, code, data.state, data.already_open]).toEqual([201, "COMMITTED", "asked", false]);
    expect(data.run_url).toMatch(/^https:\/\/claude\.ai\/code\/session_\w+$/);
    expect(readback).toEqual({ href: `/api/v1/mail-reads/${data.request_id}` });
    expect([vendor.asked().length, vendor.started()]).toEqual(before.map((count) => (count as number) + 1));

    const start = vendor.asked().at(-1);
    expect([start?.task_ref, start?.token]).toEqual([TASK, TOKEN]);
    expect(start?.headers.get("anthropic-version")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const { text, ...rest } = JSON.parse(start?.body ?? "");
    expect(rest).toEqual({});
    // No name, address, ID or date: the run learns everything from Aidar.
    expect(text).toMatch(/^[A-Za-z ,.]+$/);
    await stack.admin.query("delete from source.read_request");
    await press("google");
    expect(JSON.parse(vendor.asked().at(-1)?.body ?? "").text).toBe(text);

    const read_back = await read(readback.href, "MailRead");
    expect(read_back.status).toBe(404); // deleted above
  });
  it("can be read again, and Home shows its button as busy", async () => {
    const { data } = await press();
    const { already_open, receipt_id, committed_at, ...request } = data;
    expect((await read(`/api/v1/mail-reads/${data.request_id}`, "MailRead")).data).toEqual(request);
    expect(await buttons()).toMatchObject({
      microsoft: { state: "busy", last: request },
      google: { state: "ready", last: null },
    });
  });
  it("with the same key starts nothing again", async () => {
    const key = randomUUID();
    const first = await press("microsoft", { key });
    const before = vendor.asked().length;
    const second = await press("microsoft", { key });
    expect([second.status, second.code, second.data]).toEqual([200, "REPLAY", first.data]);
    expect((await press("google", { key })).code).toBe("CONFLICT_KEY");
    expect(vendor.asked()).toHaveLength(before);
  });
  it("while a request is open starts nothing and shows that one", async () => {
    const first = await press();
    const before = vendor.asked().length;
    const second = await press();
    expect([second.code, second.data.already_open]).toEqual(["COMMITTED", true]);
    expect(second.data.request_id).toBe(first.data.request_id);
    expect(vendor.asked()).toHaveLength(before);
  });
  it("is refused without a connection at the provider, and above the number of one day", async () => {
    expect(why(await press("microsoft", { browser: b }))).toEqual([
      ...[422, "INVALID"],
      ["provider", "issue.no_mail_connection"],
    ]);
    await stack.admin.query(
      `insert into source.read_request (tenant_id, account_id, provider, connection_ids, asked_at, start_state, outcome, closed_at)
       select $1, $2, 'google', array[$3::uuid], $4::timestamptz - make_interval(mins => n), 'refused', 'not_started', $4
       from generate_series(1, 20) n`,
      [place.tenant, place.account, idOf(place.tenant, "SRC-A-GMAIL"), NOW],
    );
    const before = vendor.asked().length;
    expect(why(await press())).toEqual([429, "RATE_LIMITED"]);
    expect(vendor.asked()).toHaveLength(before);
  });
  it("of somebody else is not found", async () => {
    const { data } = await press();
    expect((await read(`/api/v1/mail-reads/${data.request_id}`, "MailRead", b)).status).toBe(404);
    expect(await buttons(b)).toBeUndefined();
  });
  it("is made by a person in Aidar only, never by a client or a page of another site", async () => {
    const before = vendor.asked().length;
    const bearer = await stack.worker.fetch("/api/v1/mail-reads", {
      ...{ method: "POST", body: '{"provider":"microsoft"}' },
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json", "x-aidar-request": "1" },
    });
    expect(bearer.status).toBe(401);
    const foreign = await a.post("/api/v1/mail-reads", { provider: "microsoft" }, { origin: "https://other.test" });
    expect(foreign.status).toBe(403);
    expect(vendor.asked()).toHaveLength(before);
  });
});

describe("the answer of the vendor", () => {
  it.each([
    [400, "refused"],
    [401, "refused"],
    [403, "refused"],
    [404, "refused"],
    [402, "refused"],
    [429, "limited"],
    [503, "unavailable"],
    [529, "unavailable"],
  ])("%i ends the request as %s, and the next press is free", async (status, reason) => {
    vendor.answerWith({ status, headers: { "retry-after": "1" } });
    const before = vendor.asked().length;
    const { code, data } = await press();
    expect([code, data.state, data.reason, data.run_url]).toEqual(["COMMITTED", "not_started", reason, null]);
    expect(vendor.asked()).toHaveLength(before + 1); // never repeated
    expect((await read("/api/v1/sources", "Sources")).data.mail_reader.last_start).toMatchObject({ state: reason });
    vendor.answerWith(null);
    expect((await press()).data).toMatchObject({ state: "asked", already_open: false });
  });
  it.each([[500], [502], [504]])("%i leaves it open, whether the task began or not", async (status) => {
    vendor.answerWith({ status });
    const before = vendor.asked().length;
    const { code, data } = await press();
    expect([code, data.state, data.reason]).toEqual(["COMMITTED", "uncertain", null]);
    expect((await press()).data).toMatchObject({ already_open: true, request_id: data.request_id });
    expect(vendor.asked()).toHaveLength(before + 1);
  });
  it("that leads elsewhere is not followed, and the token goes nowhere else", async () => {
    vendor.answerWith({ status: 307, headers: { location: "https://elsewhere.test/fire" } });
    expect((await press()).data).toMatchObject({ state: "not_started", reason: "refused" });
    expect(stack.hosts.has("elsewhere.test")).toBe(false);
  });
  it.each([
    ["no JSON", "<html>"],
    ["no address", "{}"],
    ["an address of another host", '{"claude_code_session_url":"https://claude.ai.example.com/code/session_1"}'],
    ["a script", '{"claude_code_session_url":"javascript:alert(1)"}'],
    ["a long one", JSON.stringify({ claude_code_session_url: `https://claude.ai/${"x".repeat(501)}` })],
    ["a list", "[]"],
    ["null", "null"],
  ])("with %s counts as a start, and shows no address", async (_what, body) => {
    vendor.answerWith({ status: 200, headers: { "content-type": "application/json" }, body });
    expect((await press()).data).toMatchObject({ state: "asked", run_url: null });
  });
  it("is not asked for when the token cannot be opened", async () => {
    await stack.admin.query("update access.operator_task set task_ref = 'trig_SampleTask0002'");
    const before = vendor.asked().length;
    expect((await press()).data).toMatchObject({ state: "not_started", reason: "refused" });
    expect(vendor.asked()).toHaveLength(before);
  });
  it("that cannot be stored any more leaves the request uncertain, and is not asked for again", async () => {
    const rename = (from: string, to: string) => stack.admin.query(`alter function api.${from}(jsonb) rename to ${to}`);
    vendor.meanwhile(() => rename("record_mail_start", "away"));
    const before = vendor.asked().length;
    const key = randomUUID();
    const { code, data } = await press("microsoft", { key }).finally(() => rename("away", "record_mail_start"));
    expect([code, data.state, data.run_url]).toEqual(["COMMITTED", "uncertain", null]);
    expect((await press("microsoft", { key })).data.state).toBe("uncertain");
    expect(vendor.asked()).toHaveLength(before + 1);
  });
});

it("never sends the token back", () => {
  expect(seen.length).toBeGreaterThan(50);
  for (const text of seen) expect(text).not.toContain(TOKEN);
});
