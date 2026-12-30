// Step F-04, evidence class simulation: two unrelated people sign in with simulated Google and Microsoft (AT-01).
import { randomUUID } from "node:crypto";
import { readBody, schemas } from "@aidar/contracts";
import { describe, expect, it } from "vitest";
import { Browser, useStack } from "./stack.ts";
import { ORIGIN } from "./worker.ts";

const stack = useStack("api_signin");
const browser = () => new Browser(stack.worker);
const codeOf = async (response: { json(): Promise<unknown> }) => ((await response.json()) as { code: string }).code;

describe("sign-in", () => {
  it("lets two unrelated people in, one with Google and one with Microsoft, each into an own workspace", async () => {
    const [one, two] = [browser(), browser()];
    const first = await one.signIn(stack, "google");
    const second = await two.signIn(stack, "microsoft");
    for (const response of [first, second]) {
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`${ORIGIN}/`);
    }
    const [a, b] = [
      await (await one.fetch("/api/v1/session")).json(),
      await (await two.fetch("/api/v1/session")).json(),
    ];
    expect(readBody("Session").parse(a)).toEqual(a);
    expect(readBody("Session").parse(b)).toEqual(b);
    const data = [a, b].map((body) => (body as { data: { account_id: string; workspace: { id: string } } }).data);
    expect(data[0]?.account_id).not.toBe(data[1]?.account_id);
    expect(data[0]?.workspace.id).not.toBe(data[1]?.workspace.id);
  });

  it("keeps the session in a cookie that no script reads and no other host receives", async () => {
    const one = browser();
    const response = await one.signIn(stack);
    const cookie = response.headers.getSetCookie().find((line) => line.startsWith("__Host-aidar_session=")) ?? "";
    expect(cookie.split("; ").slice(1).sort()).toEqual([
      "HttpOnly",
      "Max-Age=2592000",
      "Path=/",
      "SameSite=Lax",
      "Secure",
    ]);
    expect(cookie).toMatch(/^__Host-aidar_session=aidar1\.s\.[\w-]{43}\.[\w-]{43};/);
    const { rows } = await stack.admin.query("select encode(verifier, 'escape') as v from access.session");
    const value = cookie.split(/[=;]/)[1] as string;
    expect(rows.some((row) => value.includes(row.v))).toBe(false);
  });

  it("asks the provider for the identity only, with PKCE, a state and a nonce, and touches no database", async () => {
    const one = browser();
    let location = new URL(ORIGIN);
    const requests = await stack.databaseRequests(async () => {
      const response = await one.fetch("/api/v1/auth/google/start");
      location = new URL(response.headers.get("location") ?? "");
    });
    expect(requests).toBe(0);
    const query = location.searchParams;
    expect(query.get("scope")).toBe("openid");
    expect(query.get("code_challenge_method")).toBe("S256");
    expect(query.get("redirect_uri")).toBe(`${ORIGIN}/api/v1/auth/google/callback`);
    for (const name of ["state", "nonce", "code_challenge"]) expect(query.get(name)).toMatch(/^[\w-]{43}$/);
  });

  it("uses the zone and language of the browser for a new workspace, and defaults for values it does not know", async () => {
    const of = async (query: string) => {
      const one = browser();
      await one.fetch(await one.leaveFor(stack, "google", { subject: randomUUID() }, {}, query));
      return (await one.session()).data as unknown as { zone: string; locale: string };
    };
    expect(await of("?zone=America/Toronto&locale=zh-CN")).toMatchObject({ zone: "America/Toronto", locale: "zh-CN" });
    expect(await of("?zone=Nowhere/City&locale=%3Cb%3E")).toMatchObject({ zone: "UTC", locale: "en" });
  });

  it.each([
    ["/today?tab=1", `${ORIGIN}/today?tab=1`],
    ["https://evil.test/", `${ORIGIN}/`],
    ["//evil.test/", `${ORIGIN}/`],
    ["/\\evil.test/", `${ORIGIN}/`],
    ["/\t/evil.test/", `${ORIGIN}/`],
    ["/.//evil.test/", `${ORIGIN}//evil.test/`], // still a path of Aidar
    ["javascript:alert(1)", `${ORIGIN}/`],
  ])("returns to %j as %s", async (wanted, landed) => {
    const one = browser();
    const callback = await one.leaveFor(
      stack,
      "google",
      { subject: randomUUID() },
      {},
      `?return_to=${encodeURIComponent(wanted)}`,
    );
    expect((await one.fetch(callback)).headers.get("location")).toBe(landed);
  });

  it("returns to the page that allows an AI client, whose address holds the whole signed request", async () => {
    const land = async (wanted: string) => {
      const one = browser();
      const query = `?return_to=${encodeURIComponent(wanted)}`;
      const callback = await one.leaveFor(stack, "google", { subject: randomUUID() }, {}, query);
      // A browser keeps no cookie of more than 4096 bytes, with its name.
      expect(Math.max(...[...one.cookies].map(([name, value]) => name.length + value.length))).toBeLessThan(4000);
      return (await one.fetch(callback)).headers.get("location");
    };
    const request = `/connect?request=${"a".repeat(2300)}`;
    expect(await land(request)).toBe(ORIGIN + request);
    expect(await land(`${request}${"a".repeat(200)}`)).toBe(`${ORIGIN}/`);
  });

  it("gives a new session at every sign-in and ends the one this browser held", async () => {
    const one = browser();
    const person = { subject: randomUUID() };
    await one.signIn(stack, "google", person);
    const old = new Browser(stack.worker);
    for (const [name, value] of one.cookies) old.cookies.set(name, value);
    const account = (await one.session()).data.account_id;
    await one.signIn(stack, "google", person);
    expect((await one.session()).data.account_id).toBe(account);
    expect((await old.fetch("/api/v1/session")).status).toBe(401);
  });
});

describe("a sign-in that must fail reaches no database", () => {
  const person = () => ({ subject: randomUUID() });
  type Claims = Record<string, unknown>;
  const claims = (change: Claims) => ({ claims: (own: Claims) => ({ ...own, ...change }) });
  const other = "11111111-2222-4333-8444-555555555555";

  it.each([
    ["another audience", "google", claims({ aud: "another-app" })],
    ["another issuer", "google", claims({ iss: "https://evil.test" })],
    ["an expired token", "google", claims({ iat: 1_700_000_000, exp: 1_700_000_100 })],
    ["another nonce", "google", claims({ nonce: "x".repeat(43) })],
    ["no nonce", "google", claims({ nonce: undefined })],
    ["no subject", "google", claims({ sub: undefined })],
    ["a signature of another key", "google", { foreignKey: true }],
    ["no signature algorithm", "google", { header: { alg: "none" } }],
    ["an unknown key", "google", { header: { kid: "unknown" } }],
    ["a Microsoft issuer of another tenant than the token names", "microsoft", claims({ tid: other })],
    ["a Microsoft token without a tenant", "microsoft", claims({ tid: undefined })],
  ] as const)("%s", async (_name, provider, tamper) => {
    const one = browser();
    const callback = await one.leaveFor(stack, provider, person(), tamper);
    let status = 0;
    const requests = await stack.databaseRequests(async () => {
      const response = await one.fetch(callback);
      status = response.status;
      expect(await codeOf(response)).toBe("UNAUTHENTICATED");
    });
    expect([status, requests]).toEqual([401, 0]);
    expect(one.cookies.size).toBe(0);
  });

  it("a Microsoft work account of a tenant that is not permitted, and lets a permitted one in", async () => {
    const worker = { person: { subject: randomUUID(), tenant: other } };
    const refused = browser();
    const callback = await refused.leaveFor(stack, "microsoft", worker.person);
    expect(await stack.databaseRequests(() => refused.fetch(callback))).toBe(0);
    expect(refused.cookies.size).toBe(0);
    const permitted = new Browser(await stack.another({ AIDAR_MICROSOFT_TENANTS: other }));
    expect((await permitted.fetch(await permitted.leaveFor(stack, "microsoft", worker.person))).status).toBe(302);
    expect((await permitted.fetch("/api/v1/session")).status).toBe(200);
  });

  it.each([
    [
      "without the cookie of the start",
      (one: Browser, url: string) => {
        one.cookies.clear();
        return url;
      },
    ],
    ["with another state", (_: Browser, url: string) => url.replace(/state=[^&]+/, `state=${"x".repeat(43)}`)],
    ["without a state", (_: Browser, url: string) => url.replace(/&state=[^&]+/, "")],
    ["at the callback of the other provider", (_: Browser, url: string) => url.replace("/google/", "/microsoft/")],
    [
      "with a changed cookie",
      (one: Browser, url: string) => {
        for (const [name, value] of one.cookies) one.cookies.set(name, `${value.slice(0, -2)}xx`);
        return url;
      },
    ],
  ])("a callback %s", async (_name, change) => {
    const one = browser();
    const callback = change(one, await one.leaveFor(stack, "google", person()));
    const requests = await stack.databaseRequests(async () => {
      expect((await one.fetch(callback)).status).toBe(401);
    });
    expect(requests).toBe(0);
    expect(one.cookies.has("__Host-aidar_session")).toBe(false);
  });

  it("a callback opened a second time", async () => {
    const one = browser();
    const callback = await one.leaveFor(stack, "google", person());
    expect((await one.fetch(callback)).status).toBe(302);
    one.cookies.delete("__Host-aidar_session");
    expect((await one.fetch(callback)).status).toBe(401);
  });

  it("a refusal by the person is a denial, a failing provider is a temporary problem", async () => {
    const refused = browser();
    const callback = await refused.leaveFor(stack, "google", person());
    const state = new URL(callback, ORIGIN).searchParams.get("state");
    const denied = await refused.fetch(`/api/v1/auth/google/callback?error=access_denied&state=${state}`);
    expect([denied.status, await codeOf(denied)]).toEqual([403, "DENIED"]);
    const failing = browser();
    const answer = await failing.fetch(await failing.leaveFor(stack, "google", person(), { status: 500 }));
    expect([answer.status, await codeOf(answer)]).toEqual([503, "UNAVAILABLE"]);
  });

  it("an unknown provider does not exist", async () => {
    expect((await browser().fetch("/api/v1/auth/other/start")).status).toBe(404);
  });
});

describe("registration", () => {
  it("is closed unless a deployment opens it", async () => {
    const { AIDAR_ACCOUNT_LIMIT: _, ...rest } = stack.bindings;
    const closed = new Browser(await stack.another({ ...rest, AIDAR_ACCOUNT_LIMIT: "" }));
    const response = await closed.signIn(stack);
    expect([response.status, await codeOf(response)]).toEqual([403, "DENIED"]);
    expect(closed.cookies.size).toBe(0);
  });
});

describe("sign-out", () => {
  it("ends the session at once and clears the browser", async () => {
    const one = browser();
    await one.signIn(stack);
    const cookie = one.cookies.get("__Host-aidar_session") as string;
    const response = await one.post("/api/v1/session/logout");
    expect(response.status).toBe(200);
    expect(schemas.Revoked.safeParse(await response.json()).success).toBe(true);
    expect(response.headers.get("clear-site-data")).toBe('"cache"');
    expect(one.cookies.size).toBe(0);
    one.cookies.set("__Host-aidar_session", cookie);
    expect((await one.fetch("/api/v1/session")).status).toBe(401);
  });

  it.each([
    ["from another site", { origin: "https://evil.test" }],
    ["without the Aidar header", { "x-aidar-request": "" }],
    ["from an opaque origin", { origin: "null" }],
  ])("is refused %s, before the database", async (_name, headers) => {
    const one = browser();
    await one.signIn(stack);
    const requests = await stack.databaseRequests(async () => {
      const response = await one.post("/api/v1/session/logout", undefined, headers as Record<string, string>);
      expect([response.status, await codeOf(response)]).toEqual([403, "DENIED"]);
    });
    expect(requests).toBe(0);
    expect((await one.fetch("/api/v1/session")).status).toBe(200);
  });
});

describe("a refused address that the browser itself has opened", () => {
  const navigate = { headers: { "sec-fetch-mode": "navigate" } };
  it("leads back to the sign-in page, which says what happened and names no person", async () => {
    const one = browser();
    const callback = await one.leaveFor(stack, "google", { subject: randomUUID() });
    const { pathname, searchParams } = new URL(callback, ORIGIN);
    const stopped = `${pathname}?${new URLSearchParams({ error: "access_denied", state: searchParams.get("state") ?? "" })}`;
    const response = await one.fetch(stopped, navigate);
    expect([response.status, response.headers.get("location")]).toEqual([
      302,
      `${ORIGIN}/?sign_in=stopped&provider=google`,
    ]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(one.cookies.size).toBe(0);
    const again = await one.fetch(callback, navigate);
    expect(again.headers.get("location")).toBe(`${ORIGIN}/?sign_in=stopped&provider=google`);
  });
  it("tells a refused account and a silent provider apart", async () => {
    const full = new Browser(await stack.another({ AIDAR_ACCOUNT_LIMIT: "0" }));
    const refused = await full.fetch(await full.leaveFor(stack, "microsoft", { subject: randomUUID() }), navigate);
    expect(refused.headers.get("location")).toBe(`${ORIGIN}/?sign_in=refused&provider=microsoft`);
    const cut = new Browser(await stack.another({ AIDAR_DATABASE_URL: "postgresql://u@db.elsewhere.test/d" }));
    const silent = await cut.fetch(await cut.leaveFor(stack, "google", { subject: randomUUID() }), navigate);
    expect(silent.headers.get("location")).toBe(`${ORIGIN}/?sign_in=unavailable&provider=google`);
  });
  it("shows the reason on a page when an original cannot be opened", async () => {
    const path = `/api/v1/evidence/${randomUUID()}/open`;
    const one = browser();
    expect((await one.fetch(path, navigate)).headers.get("location")).toBe(`${ORIGIN}/original?reason=unauthenticated`);
    await one.signIn(stack);
    expect((await one.fetch(path, navigate)).headers.get("location")).toBe(`${ORIGIN}/original?reason=not_found`);
    expect((await one.fetch(path)).status).toBe(404);
  });
  it("answers every other address with the body of the contract", async () => {
    const response = await browser().fetch("/api/v1/home", navigate);
    expect([response.status, await codeOf(response)]).toEqual([401, "UNAUTHENTICATED"]);
  });
});
