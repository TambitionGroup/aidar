// Step F-04: the MCP authorization profile of the API contract, section 06, with a simulated external AI client.
import { randomUUID } from "node:crypto";
import { readBody, schemas } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, CLIENT, pkce, RESOURCE, type Tokens, useStack, withAnotherTag } from "./stack.ts";
import { ORIGIN } from "./worker.ts";

const stack = useStack("api_connection");
const NOT_TRUSTED = `${ORIGIN}/connect?problem=request_not_trusted`;
let browser: Browser;
beforeAll(async () => {
  browser = new Browser(stack.worker);
  await browser.signIn(stack);
});
const client = () => new AiClient(stack.worker);
const errorOf = async (response: { json(): Promise<unknown> }) => ((await response.json()) as { error: string }).error;
const opens = async (token: string) => (await client().mcp(token)).status !== 401;

describe("discovery", () => {
  it("names the server, its endpoints, S256 as the only method and no client secret", async () => {
    const metadata = await (await stack.worker.fetch("/.well-known/oauth-authorization-server")).json();
    expect(metadata).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/oauth/authorize`,
      token_endpoint: `${ORIGIN}/oauth/token`,
      revocation_endpoint: `${ORIGIN}/oauth/revoke`,
      code_challenge_methods_supported: ["S256"],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      client_id_metadata_document_supported: true,
    });
    const resource = await (await stack.worker.fetch("/.well-known/oauth-protected-resource")).json();
    expect(resource).toMatchObject({ resource: RESOURCE, authorization_servers: [ORIGIN] });
    expect((resource as { scopes_supported: string[] }).scopes_supported).toContain("aidar.health.read");
  });
});

describe("a request for authorization", () => {
  it("goes to the interface as a signed value, without the cookie of anybody", async () => {
    const response = await stack.worker.fetch(client().authorizePath());
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toMatch(new RegExp(`^${ORIGIN}/connect\\?request=[\\w.-]+$`));
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["an unknown client", { client_id: "unknown" }],
    ["no client", { client_id: null }],
    ["another redirect address", { redirect_uri: "https://evil.test/callback" }],
    ["a longer redirect address", { redirect_uri: `${CLIENT.redirect}/more` }],
    ["a redirect address with a query", { redirect_uri: `${CLIENT.redirect}?x=1` }],
    ["no redirect address", { redirect_uri: null }],
    ["an address without https", { client_id: "http://assistant-a.example.com/client.json" }],
    ["an address without a path", { client_id: "https://assistant-a.example.com" }],
    ["an address of Aidar itself", { client_id: `${ORIGIN}/client.json` }],
  ])("with %s opens the page that says so, without a way back", async (_name, change) => {
    const response = await stack.worker.fetch(client().authorizePath(change));
    expect([response.status, response.headers.get("location")]).toEqual([302, NOT_TRUSTED]);
  });

  it.each([
    ["no PKCE", { code_challenge: null, code_challenge_method: null }, "invalid_request"],
    ["the plain method", { code_challenge_method: "plain" }, "invalid_request"],
    ["no method, which would mean plain", { code_challenge_method: null }, "invalid_request"],
    ["a malformed challenge", { code_challenge: "short" }, "invalid_request"],
    ["another response type", { response_type: "token" }, "unsupported_response_type"],
    ["another resource", { resource: "https://other.test/mcp" }, "invalid_target"],
    ["no resource", { resource: null }, "invalid_target"],
  ])("with %s goes back to the client as an error", async (_name, change, error) => {
    const response = await stack.worker.fetch(client().authorizePath(change));
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe(CLIENT.redirect);
    expect(Object.fromEntries(location.searchParams)).toEqual({ error, state: "client-state", iss: ORIGIN });
  });

  it("with a repeated parameter is refused", async () => {
    const path = `${client().authorizePath()}&redirect_uri=${encodeURIComponent("https://evil.test/")}`;
    expect((await stack.worker.fetch(path)).headers.get("location")).toBe(NOT_TRUSTED);
  });
});

describe("the step of the person", () => {
  const describeRequest = async (request: string) => {
    const response = await browser.post("/api/v1/connections/describe", { request });
    const body = await response.json();
    if (response.status === 200) expect(readBody("ConnectionOffer").parse(body)).toEqual(body);
    return body as { data: Record<string, unknown> & { scopes: { key: string }[] } };
  };

  it("shows who asks, who receives the answer, the scopes with health apart, and the people", async () => {
    const { data } = await browser.session();
    expect((await describeRequest(await client().request())).data).toEqual({
      state: "open",
      client: {
        ...{ name: CLIENT.name, name_checked: true, address: "https://client.test", address_checked: true },
        ...{ identified_by: "registered", mark: "verified" },
      },
      receives_answer: { host: "client.test", only_this_device: false },
      account: { id: data.account_id, name: expect.any(String) },
      scopes: [
        { key: "aidar.context", health: false, always_on: true },
        { key: "aidar.events.write", health: false, always_on: false },
        { key: "aidar.health.read", health: true, always_on: false },
      ],
      people: [
        {
          person: { id: data.subjects[0]?.id, kind: "self", name: expect.any(String) },
          ...{ may_give_read: true, may_give_add: false },
        },
      ],
      present: [],
      ends_at: expect.any(String),
    });
  });

  it.each([
    ["no scope", null, ["aidar.context"]],
    ["only unknown scopes", "admin openid", ["aidar.context"]],
    ["an unknown scope beside a known one", "aidar.search admin", ["aidar.context", "aidar.search"]],
  ])("a request with %s asks for what Aidar knows, and always for the basics", async (_name, scope, keys) => {
    const { data } = await describeRequest(await client().request({ scope }));
    expect(data.scopes.map((one) => one.key)).toEqual(keys);
  });

  it("needs a session, and refuses a changed request before the database", async () => {
    const request = await client().request();
    const stranger = new Browser(stack.worker);
    expect((await stranger.post("/api/v1/connections/describe", { request })).status).toBe(401);
    const requests = await stack.databaseRequests(async () => {
      for (const changed of [withAnotherTag(request), "x", request.replace(/^../, "xx")]) {
        for (const [path, more] of [
          ["", { decision: "refuse" }],
          ["/describe", {}],
        ] as const) {
          const response = await browser.post(`/api/v1/connections${path}`, { request: changed, ...more });
          expect([response.status, await response.json()]).toMatchObject([
            422,
            { issues: [{ path: ["request"], reason: "issue.request_not_trusted" }] },
          ]);
        }
      }
    });
    expect(requests).toBe(0);
  });

  it("a refusal goes back to the client and creates nothing", async () => {
    const count = async () => (await stack.admin.query("select count(*)::int as n from access.client_grant")).rows[0].n;
    const before = await count();
    const response = await browser.post("/api/v1/connections", {
      request: await client().request(),
      decision: "refuse",
    });
    const { redirect_to } = (await response.json()) as { redirect_to: string };
    expect(Object.fromEntries(new URL(redirect_to).searchParams)).toEqual({
      error: "access_denied",
      state: "client-state",
      iss: ORIGIN,
    });
    expect(await count()).toBe(before);
  });

  it("sent again with the same key gives a code for the same connection, and another decision a conflict", async () => {
    const one = client();
    const body = { request: await one.request(), decision: "approve", scopes: ["aidar.context"], health: [] };
    const key = { "idempotency-key": randomUUID() };
    const grants = async () =>
      (await stack.admin.query("select count(*)::int as n from access.client_grant")).rows[0].n as number;
    const before = await grants();
    await browser.post("/api/v1/connections", body, key);
    const again = await browser.post("/api/v1/connections", body, key);
    expect(await grants()).toBe(before + 1);
    const code = new URL(((await again.json()) as { redirect_to: string }).redirect_to).searchParams.get("code");
    expect((await one.exchange(code ?? "")).status).toBe(200);
    const other = { ...body, scopes: ["aidar.context", "aidar.events.write"] };
    expect((await browser.post("/api/v1/connections", other, key)).status).toBe(409);
  });
});

describe("tokens", () => {
  it("open /mcp for one hour, and refresh with a new pair", async () => {
    const one = client();
    const response = await one.exchange(await one.approvedCode(browser));
    expect(response.headers.get("cache-control")).toBe("no-store");
    const first = (await response.json()) as Tokens;
    expect(first).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "aidar.context" });
    expect(await opens(first.access_token)).toBe(true);
    const second = (await (await one.refresh(first.refresh_token)).json()) as Tokens;
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(await opens(second.access_token)).toBe(true);
    const { rows } = await stack.admin.query(
      "select max(expires_at - created_at) <= interval '1 hour 1 second' as short from access.client_token where kind = 'access'",
    );
    expect(rows[0].short).toBe(true);
  });

  it.each([
    ["a missing verifier", { code_verifier: "" }, "invalid_request"],
    ["a wrong verifier", { code_verifier: pkce().verifier }, "invalid_grant"],
    ["another redirect address", { redirect_uri: "https://client.test/other" }, "invalid_grant"],
    ["another client", { client_id: "unknown" }, "invalid_client"],
    ["another resource", { resource: "https://other.test/mcp" }, "invalid_target"],
    ["another grant type", { grant_type: "password" }, "unsupported_grant_type"],
  ])("a code with %s is refused", async (_name, change, error) => {
    const one = client();
    const response = await one.exchange(await one.approvedCode(browser), change);
    expect([response.status, await errorOf(response)]).toEqual([error === "invalid_client" ? 401 : 400, error]);
  });

  it("a code used twice ends the connection", async () => {
    const one = client();
    const code = await one.approvedCode(browser);
    const tokens = (await (await one.exchange(code)).json()) as Tokens;
    expect(await errorOf(await one.exchange(code))).toBe("invalid_grant");
    expect(await opens(tokens.access_token)).toBe(false);
  });

  it("a refresh token used twice ends the connection, also for the newer pair", async () => {
    const one = client();
    const first = await one.connect(browser);
    const second = (await (await one.refresh(first.refresh_token)).json()) as Tokens;
    expect(await opens(second.access_token)).toBe(true);
    const reused = await one.refresh(first.refresh_token);
    expect([reused.status, await errorOf(reused)]).toEqual([400, "invalid_grant"]);
    expect(await opens(second.access_token)).toBe(false);
    expect((await one.refresh(second.refresh_token)).status).toBe(400);
  });

  it("an expired token opens nothing", async () => {
    const tokens = await client().connect(browser);
    await stack.admin.query("update access.client_token set expires_at = now() where kind = 'access'");
    expect(await opens(tokens.access_token)).toBe(false);
  });

  it("the client can give its tokens back", async () => {
    const tokens = await client().connect(browser);
    const body = new URLSearchParams({ token: tokens.refresh_token, client_id: CLIENT.id });
    expect((await stack.worker.fetch("/oauth/revoke", { method: "POST", body })).status).toBe(200);
    expect(await opens(tokens.access_token)).toBe(false);
  });
});

describe("the list of connected clients", () => {
  const list = async (from: Browser) => {
    const body = await (await from.fetch("/api/v1/clients")).json();
    expect(readBody("Clients").parse(body)).toEqual(body);
    return (body as { data: { clients: { id: string; name: string; scopes: string[] }[] } }).data.clients;
  };

  it("shows a connection to its own person, who can end it at once", async () => {
    const person = new Browser(stack.worker);
    await person.signIn(stack);
    const tokens = await client().connect(person);
    const [entry] = await list(person);
    expect(entry).toMatchObject({
      ...{ name: CLIENT.name, name_checked: true, address: "https://client.test", identified_by: "registered" },
      ...{ only_this_device: false, mark: "verified", scopes: ["aidar.context"], health: [], last_used_at: null },
    });
    expect((await list(browser)).map((other) => other.id)).not.toContain(entry?.id);

    const path = `/api/v1/clients/${entry?.id}`;
    expect((await browser.fetch(path, { method: "DELETE" })).status).toBe(404);
    expect(await opens(tokens.access_token)).toBe(true);

    const headers = { "idempotency-key": randomUUID() };
    const ended = await person.fetch(path, { method: "DELETE", headers });
    const receipt = await ended.json();
    expect(schemas.Revoked.parse(receipt)).toEqual(receipt);
    expect(await opens(tokens.access_token)).toBe(false);
    expect(await (await person.fetch(path, { method: "DELETE", headers })).json()).toEqual(receipt);
    expect(await list(person)).toEqual([]);
    expect((await person.fetch(path, { method: "DELETE", headers: { "idempotency-key": "" } })).status).toBe(422);
  });
});
