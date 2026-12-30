// Step F-04, the page that allows an AI client (API contract 06) through the Worker, with the fixture FX-CLIENT-ALLOW. The
// assistant names itself by the address of its metadata document, which a simulated host serves.
import { randomUUID } from "node:crypto";
import { type ClientsData, type ConnectionOfferData, readBody } from "@aidar/contracts";
import { grantHealth, put } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createVault, fromBase64Url } from "../src/credential.ts";
import {
  AiClient,
  Browser,
  CLIENT,
  type ClientData,
  type HealthAnswer,
  placeOf,
  registered,
  type Simulator,
  type Tokens,
  useStack,
} from "./stack.ts";
import { ORIGIN } from "./worker.ts";

type Chosen = { person: string; scope: string };
type Answer = {
  id: string;
  what: string;
  answer: "allow" | "refuse";
  chosen: string[];
  chosen_health: Chosen[];
  expected: { outcome: string; granted: string[]; granted_health: Chosen[] };
};
type More = { id: string; client: string; present: string[]; asked: string[]; chosen: string[] };
type Fixture = {
  request: { client_name: string; client_address: string; answer_goes_to: string; asked: string[] };
  page_expected: { area_rows: { scope: string }[]; health_people_listed: string[] };
  answers: Answer[];
  receiving_addresses: {
    id: string;
    what: string;
    address: string;
    stands_in_the_list_of_the_client: boolean;
    request_opened: boolean;
  }[];
  more_access: More & { expected: { after_allowing_new_records_only: string[] } };
  more_access_without_carry_over: (More & {
    expected: { the_new_access: string[]; the_present_access_afterwards: string[] };
  })[];
};
const fixture = loadFixtures().get("FX-CLIENT-ALLOW") as unknown as Fixture;

const HOST = new URL(fixture.request.client_address).origin;
const listed = fixture.receiving_addresses
  .filter((one) => one.stands_in_the_list_of_the_client)
  .map((one) => one.address);
const goodAddress = listed[0] as string;
type Served = { status?: number; headers?: Record<string, string>; body?: string; delay?: number };
/** The host of the assistant. It answers with the document of the path, or with what a test put there. */
const served = new Map<string, Served>();
let reads: string[] = [];
const host: Simulator = {
  serves: (url) => url.startsWith(HOST) || url.startsWith("https://elsewhere.example.com"),
  async handle({ url }) {
    reads.push(url);
    const one = served.get(new URL(url).pathname) ?? {};
    if (one.delay) await new Promise((done) => setTimeout(done, one.delay));
    const body = one.body ?? JSON.stringify(documentOf(url));
    return { status: one.status ?? 200, headers: { "content-type": "application/json", ...one.headers }, body };
  },
};
const documentOf = (client_id: string, more: object = {}) => ({
  ...{ client_id, client_name: fixture.request.client_name, redirect_uris: listed },
  ...{ logo_uri: `${HOST}/logo.png`, ...more },
});
/** A client with a document of its own, so that no earlier access and no copy in memory plays a part. */
const assistant = (redirect = goodAddress): ClientData => {
  const id = `${HOST}/clients/${randomUUID()}.json`;
  return { id, name: fixture.request.client_name, redirect };
};

const stack = useStack("api_client_allow", { simulators: [host] });
let browser: Browser;
let other: Browser;
let people: Record<string, string>;
beforeAll(async () => {
  [browser, other] = [new Browser(stack.worker), new Browser(stack.worker)];
  await browser.signIn(stack);
  await other.signIn(stack);
  const [owner, foreign] = [await placeOf(browser), await placeOf(other)];
  const [managed, relative] = [randomUUID(), randomUUID()];
  for (const [subject_id, kind] of [
    [managed, "dependent"],
    [relative, "relative"],
  ])
    await put(stack.admin, "access.subject", {
      ...{ tenant_id: owner.tenant, subject_id, kind, display_alias: `Person ${kind}` },
      managed_by_account_id: kind === "dependent" ? owner.account : null,
    });
  for (const purpose of ["health.read", "health.write"] as const)
    await grantHealth(stack.admin, owner, owner, managed, purpose);
  people = { "U-A1": owner.self, "S-A3": managed, "U-A2": relative, "U-B1": foreign.self };
});
beforeEach(() => {
  reads = [];
});

const PATH = "/api/v1/connections";
type Open = Extract<ConnectionOfferData, { state: "open" }>;
const describeRequest = async (request: string, from = browser) => {
  const response = await from.post(`${PATH}/describe`, { request });
  const body = (await response.json()) as { data: Open; issues?: { path: unknown; reason: string }[] };
  if (response.status === 200) expect(readBody("ConnectionOffer").parse(body)).toEqual(body);
  return { status: response.status, ...body };
};
const issueOf = async (response: { status: number; json(): Promise<unknown> }) => {
  const { issues } = (await response.json()) as { issues?: { reason: string }[] };
  return [response.status, issues?.[0]?.reason];
};
const ofPerson = (id: string) => people[id] as string;
/** The answer of the fixture in the form of the contract. A review is one scope, for the people of the reading list. */
const decisionOf = ({ answer, chosen, chosen_health }: Pick<Answer, "answer" | "chosen" | "chosen_health">) => {
  if (answer === "refuse") return { decision: "refuse" };
  const has = (person: string, scope: string) =>
    chosen_health.some((one) => one.person === person && one.scope === scope);
  const health: HealthAnswer[] = [...new Set(chosen_health.map((one) => one.person))].map((person) => ({
    ...{ person: ofPerson(person), read: has(person, "aidar.health.read"), add: has(person, "aidar.health.write") },
  }));
  const review = chosen_health.some((one) => one.scope === "aidar.review") ? ["aidar.review"] : [];
  return { decision: "approve", scopes: [...chosen, ...review], health };
};
const ask = (self: ClientData, asked = fixture.request.asked) => {
  const client = new AiClient(stack.worker, self);
  return { client, request: client.request({ scope: asked.join(" ") }) };
};
const codeOf = async (response: { json(): Promise<unknown> }) =>
  new URL(((await response.json()) as { redirect_to: string }).redirect_to).searchParams.get("code") ?? "";
const clients = async (from = browser) => {
  const body = (await (await from.fetch("/api/v1/clients")).json()) as { data: ClientsData };
  expect(readBody("Clients").parse(body)).toEqual(body);
  return body.data.clients;
};
const opens = async (tokens: Tokens) => (await new AiClient(stack.worker).mcp(tokens.access_token)).status !== 401;
const grants = async () =>
  (await stack.admin.query("select count(*)::int as n from access.client_grant")).rows[0].n as number;

describe("the page", () => {
  it("shows the assistant by its address, the asked areas, and only people whose rights the account holds", async () => {
    const self = assistant();
    const { client, request } = ask(self);
    const { status, data } = await describeRequest(await request);
    expect(status).toBe(200);
    const shown = self.id.length > 80 ? `${self.id.slice(0, 79)}…` : self.id;
    expect(data).toMatchObject({
      state: "open",
      client: { name: fixture.request.client_name, name_checked: false, address: shown, address_checked: true },
      receives_answer: { host: fixture.request.answer_goes_to, only_this_device: false },
      present: [],
    });
    expect(data.client).toMatchObject({ identified_by: "metadata_document", mark: "verified" });
    const plain = data.scopes.filter((one) => !one.health).map((one) => one.key);
    expect(plain).toEqual(fixture.page_expected.area_rows.map((row) => row.scope));
    expect(data.scopes.filter((one) => one.always_on)).toHaveLength(1);
    expect(data.people.map((one) => one.person.id)).toEqual(fixture.page_expected.health_people_listed.map(ofPerson));
    const text = JSON.stringify(data);
    for (const hidden of ["U-A2", "U-B1"]) expect(text).not.toContain(ofPerson(hidden));
    expect(text).not.toContain("logo");
    expect(reads).toEqual([self.id]);
    expect(client.self.id).toBe(self.id);
  });

  it("reads no document before the person has signed in", async () => {
    const { request } = ask(assistant());
    expect((await new Browser(stack.worker).post(`${PATH}/describe`, { request: await request })).status).toBe(401);
    expect(reads).toEqual([]);
  });

  it("warns of a program on this device, for a document and for a client of the configuration", async () => {
    const device = "http://127.0.0.1:8123/callback";
    const own = await describeRequest(await ask(assistant(device)).request);
    expect(own.data.receives_answer).toEqual({ host: "127.0.0.1:8123", only_this_device: true });
    expect(own.data.client).toMatchObject({ mark: "device_only", address_checked: true });
    const program = { id: "program", name: "Program", redirect: "https://localhost/callback" };
    const worker = await stack.another({ AIDAR_MCP_CLIENTS: JSON.stringify([registered(program)]) });
    const request = await new AiClient(worker, program).request();
    const person = new Browser(worker);
    await person.signIn(stack);
    expect((await describeRequest(request, person)).data.client).toMatchObject({
      mark: "device_only",
      name_checked: true,
    });
  });
});

describe("the receiving address", () => {
  it.each(fixture.receiving_addresses)(
    "$id, $what: a request is opened or not",
    async ({ address, request_opened }) => {
      const { request } = ask(assistant(address));
      const sealed = await request;
      if (!sealed) {
        const location = (await stack.worker.fetch(ask(assistant(address)).client.authorizePath())).headers.get(
          "location",
        );
        expect([location, request_opened]).toEqual([`${ORIGIN}/connect?problem=request_not_trusted`, false]);
        return;
      }
      const { status, issues } = await describeRequest(sealed);
      expect([status, status === 200 ? undefined : issues?.[0]?.reason]).toEqual(
        request_opened ? [200, undefined] : [422, "issue.request_not_trusted"],
      );
      const answer = await browser.post(PATH, { request: sealed, decision: "refuse" });
      expect(answer.status).toBe(request_opened ? 200 : 422);
    },
  );

  it.each([
    ["is not there", { status: 404 }],
    [
      "sends the reader to another address",
      { status: 302, headers: { location: "https://elsewhere.example.com/a.json" } },
    ],
    ["is not JSON", { body: "<html></html>" }],
    ["is served as another kind of file", { headers: { "content-type": "text/html" } }],
    ["is larger than 5 kB", { change: { note: "x".repeat(6000) } }],
    ["names another client", { body: JSON.stringify(documentOf(`${HOST}/another.json`)) }],
    ["does not list the address of the request", { change: { redirect_uris: [`${goodAddress}/other`] } }],
    ["takes longer than three seconds", { delay: 4500 }],
  ] as [string, Served & { change?: object }][])(
    "a document that %s is not trusted, and nobody is sent back",
    async (_name, one) => {
      const self = assistant();
      const { change } = one;
      served.set(new URL(self.id).pathname, change ? { body: JSON.stringify(documentOf(self.id, change)) } : one);
      const request = await ask(self).request;
      const { status, issues } = await describeRequest(request);
      expect([status, issues]).toEqual([422, [{ path: ["request"], reason: "issue.request_not_trusted" }]]);
      if (one.delay) return;
      expect(await issueOf(await browser.post(PATH, { request, decision: "refuse" }))).toEqual([
        422,
        "issue.request_not_trusted",
      ]);
      expect(reads.filter((url) => url !== self.id)).toEqual([]);
    },
  );

  it.each([
    ["a wrong response type", { response_type: "token" }],
    ["no challenge", { code_challenge: "" }],
    ["another resource", { resource: "https://elsewhere.example.com/mcp" }],
    ["a state with a line break", { state: "a\nb" }],
  ])("a request with %s sends nobody to an address that was not checked", async (_name, change) => {
    const path = new AiClient(stack.worker, assistant()).authorizePath(change);
    const location = (await stack.worker.fetch(path)).headers.get("location");
    expect(location).toBe(`${ORIGIN}/connect?problem=request_not_trusted`);
    expect(reads).toEqual([]);
  });

  it("a document is kept as long as its host allows", async () => {
    const [kept, unkept] = [assistant(), assistant()];
    served.set(new URL(kept.id).pathname, { headers: { "cache-control": "public, max-age=600" } });
    served.set(new URL(unkept.id).pathname, { headers: { "cache-control": "no-store, max-age=600" } });
    for (const self of [kept, unkept]) {
      const request = await ask(self).request;
      await describeRequest(request);
      await describeRequest(request);
    }
    expect(reads).toEqual([kept.id, unkept.id, unkept.id]);
  });
});

describe("the answers of the fixture", () => {
  const [first] = fixture.answers as [Answer];
  const alone = fixture.answers.filter((one) => !["CA-09", "CA-10", "CA-11", "CA-12"].includes(one.id));

  it.each(alone)("$id: $what", async (one) => {
    const { client, request } = ask(assistant());
    const before = await grants();
    const response = await browser.post(PATH, { request: await request, ...decisionOf(one) });
    const { outcome, granted, granted_health } = one.expected;
    if (outcome === "allowed") {
      const tokens = (await (await client.exchange(await codeOf(response))).json()) as Tokens;
      const access = [...granted, ...new Set(granted_health.map((right) => right.scope))];
      expect(tokens.scope.split(" ").sort()).toEqual(access.sort());
      const [entry] = await clients();
      expect(entry?.scopes.toSorted()).toEqual(access);
      const rights = entry?.health.flatMap(({ person, read, add }) => [
        ...(read ? [`${person} aidar.health.read`] : []),
        ...(add ? [`${person} aidar.health.write`] : []),
      ]);
      expect(rights).toEqual(granted_health.map(({ person, scope }) => `${ofPerson(person)} ${scope}`));
      return;
    }
    expect(await grants()).toBe(before);
    if (outcome === "refused") {
      const { redirect_to } = (await response.json()) as { redirect_to: string };
      expect(new URL(redirect_to).searchParams.get("error")).toBe("access_denied");
    } else expect(response.status).toBe(outcome === "DENIED" ? 403 : 422);
  });

  it("CA-09: an answer after the end changes nothing, and the page says that the time is over", async () => {
    const { request } = ask(assistant());
    const [, value] = JSON.parse(new TextDecoder().decode(fromBase64Url((await request).split(".")[0] as string)));
    const vault = await createVault(stack.bindings.AIDAR_CREDENTIAL_KEY as string, ORIGIN);
    const ended = await vault.seal("connection", value, -60);
    const before = await grants();
    expect(await issueOf(await browser.post(PATH, { request: ended, ...decisionOf(first) }))).toEqual([
      422,
      "issue.request_ended",
    ]);
    expect((await describeRequest(ended)).data).toEqual({ state: "ended" });
    expect([await grants(), reads]).toEqual([before, []]);
  });

  it("CA-10 and CA-11: the same answer again is the same access, and a different one is refused", async () => {
    const request = await ask(assistant()).request;
    const key = { "idempotency-key": randomUUID() };
    const body = { request, ...decisionOf(first) };
    await browser.post(PATH, body, key);
    const before = await grants();
    expect((await browser.post(PATH, body, key)).status).toBe(200);
    const second = { request, decision: "approve", scopes: ["aidar.context"], health: [] };
    expect(await issueOf(await browser.post(PATH, second))).toEqual([422, "issue.request_answered"]);
    expect(await issueOf(await other.post(PATH, second))).toEqual([422, "issue.request_answered"]);
    expect(await grants()).toBe(before);
    expect((await describeRequest(request)).data).toMatchObject({ state: "answered", answer: "approved" });
    expect((await describeRequest(request, other)).data).toEqual({ state: "ended" });
  });

  it("CA-12: a client token answers nothing, also beside the headers of the page", async () => {
    const { access_token } = await new AiClient(stack.worker).connect(browser);
    const before = await grants();
    const stranger = new Browser(stack.worker);
    const headers = { authorization: `Bearer ${access_token}` };
    const request = await ask(assistant()).request;
    expect((await stranger.post(PATH, { request, ...decisionOf(first) }, headers)).status).toBe(401);
    expect((await stranger.post(`${PATH}/describe`, { request }, headers)).status).toBe(401);
    expect(await grants()).toBe(before);
  });
});

describe("more access", () => {
  const present = async (request: string) => (await describeRequest(request)).data.present;

  it("CR-2: an assistant with a document may keep what it has, and the present access ends when it connects", async () => {
    const { present: had, asked, expected } = fixture.more_access;
    const self = assistant();
    const old = await new AiClient(stack.worker, self).connect(browser, had);
    const { client, request } = ask(self, asked);
    const [shown] = await present(await request);
    expect(shown).toMatchObject({ scopes: had, may_carry_over: true, health: [] });
    const body = {
      decision: "approve",
      scopes: expected.after_allowing_new_records_only,
      health: [],
      replaces: shown?.id,
    };
    const code = await codeOf(await browser.post(PATH, { request: await request, ...body }));
    expect(await opens(old)).toBe(true);
    const next = (await (await client.exchange(code)).json()) as Tokens;
    expect(next.scope.split(" ")).toEqual([...expected.after_allowing_new_records_only].sort());
    expect([await opens(old), await opens(next)]).toEqual([false, true]);
    expect((await clients()).map((one) => one.id)).not.toContain(shown?.id);
  });

  it("CR-4: a program on this device carries nothing over, and the present access stays beside the new one", async () => {
    const more = fixture.more_access_without_carry_over.find(
      (one) => one.id === "CR-4",
    ) as Fixture["more_access_without_carry_over"][0];
    const self = assistant("http://127.0.0.1:8123/callback");
    const old = await new AiClient(stack.worker, self).connect(browser, more.present);
    const { client, request } = ask(self, more.asked);
    const [shown] = await present(await request);
    expect(shown).toMatchObject({ scopes: more.present, may_carry_over: false });
    const body = { request: await request, decision: "approve", scopes: more.chosen, health: [] };
    expect(await issueOf(await browser.post(PATH, { ...body, replaces: shown?.id }))).toEqual([
      422,
      "issue.not_allowed",
    ]);
    const next = (await (await client.exchange(await codeOf(await browser.post(PATH, body)))).json()) as Tokens;
    expect(next.scope.split(" ")).toEqual(more.expected.the_new_access);
    expect([await opens(old), await opens(next)]).toEqual([true, true]);
    const entry = (await clients()).find((one) => one.id === shown?.id);
    expect(entry).toMatchObject({ scopes: more.expected.the_present_access_afterwards, mark: "device_only" });
  });
});

describe("the tokens of an assistant with a document", () => {
  it("belong to its address: another client cannot use or end them", async () => {
    const [self, stranger] = [assistant(), assistant()];
    const client = new AiClient(stack.worker, self);
    const code = await client.approvedCode(browser);
    const stolen = await client.exchange(code, { client_id: stranger.id });
    expect([stolen.status, await stolen.json()]).toEqual([400, { error: "invalid_grant" }]);
    const tokens = (await (await client.exchange(code)).json()) as Tokens;
    expect((await client.refresh(tokens.refresh_token, { client_id: CLIENT.id })).status).toBe(400);
    const revoke = (client_id: string) =>
      stack.worker.fetch("/oauth/revoke", {
        method: "POST",
        body: new URLSearchParams({ token: tokens.refresh_token, client_id }),
      });
    expect((await revoke(stranger.id)).status).toBe(200);
    expect(await opens(tokens)).toBe(true);
    expect((await revoke(self.id)).status).toBe(200);
    expect(await opens(tokens)).toBe(false);
  });
});

describe("a client in the configuration", () => {
  it.each([
    ["without the documentation of its publisher", { source: undefined }],
    ["with a source that is no https address", { source: "http://docs.client.test" }],
    ["without the date of the check", { checked_on: "today" }],
    ["with a date that does not exist", { checked_on: "2026-02-30" }],
    ["without an address to show", { address: undefined }],
    ["with an address that opens an app", { redirect_uris: ["app://callback"] }],
    ["without a place for the answer", { redirect_uris: [] }],
  ])("%s stops the deployment", async (_name, change) => {
    const entry = { ...registered(CLIENT), ...change };
    const worker = await stack.another({ AIDAR_MCP_CLIENTS: JSON.stringify([entry]) });
    expect((await worker.fetch("/api/v1/session")).status).toBe(503);
  });
});
