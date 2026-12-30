// Step F-04 and EDGE-09: which credential opens which route, and that nobody without a credential reaches the database.
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { REST } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, RESOURCE, useStack } from "./stack.ts";
import { ORIGIN } from "./worker.ts";

const stack = useStack("api_credentials");
type Kind = "user" | "client" | "widget" | "device";
const credentials = {} as Record<Kind, string>;

/** What a later step will issue. The format is that of the API contract, section 02. */
const mint = (letter: string, origin = ORIGIN, key = stack.bindings.AIDAR_CREDENTIAL_KEY as string) => {
  const body = `aidar1.${letter}.${randomBytes(32).toString("base64url")}`;
  const tag = createHmac("sha256", Buffer.from(key, "base64url")).update(`${origin}\n${body}`).digest("base64url");
  return { text: `${body}.${tag}`, verifier: createHash("sha256").update(body).digest() };
};

beforeAll(async () => {
  const browser = new Browser(stack.worker);
  await browser.signIn(stack);
  credentials.user = browser.cookies.get("__Host-aidar_session") as string;
  credentials.client = (await new AiClient(stack.worker).connect(browser)).access_token;
  const { rows } = await stack.admin.query(
    "select s.tenant_id, s.account_id, s.session_id, p.subject_id from access.session s join access.subject p using (tenant_id)",
  );
  const { tenant_id, account_id, session_id, subject_id } = rows[0];
  const [widget, device] = [mint("w"), mint("d")];
  await stack.admin.query(
    `insert into access.widget_grant (tenant_id, account_id, session_id, verifier, expires_at)
     values ($1, $2, $3, $4, now() + interval '1 day')`,
    [tenant_id, account_id, session_id, widget.verifier],
  );
  await stack.admin.query(
    `insert into access.device_binding (tenant_id, account_id, subject_id, verifier, zone, paired_session_id, expires_at)
     values ($1, $2, $3, $4, 'UTC', $5, now() + interval '1 day')`,
    [tenant_id, account_id, subject_id, device.verifier, session_id],
  );
  credentials.widget = widget.text;
  credentials.device = device.text;
});

const ROUTES: Record<Kind, [method: string, path: string]> = {
  user: ["GET", "/api/v1/session"],
  client: ["POST", "/mcp"],
  widget: ["GET", "/api/v1/widget/summary"],
  device: ["POST", "/api/v1/health/batches"],
};
const INITIALIZE = { jsonrpc: "2.0", id: 1, method: "initialize", params: {} };
const present = (route: Kind, headers: Record<string, string>) => {
  const [method, path] = ROUTES[route];
  return stack.worker.fetch(path, {
    method,
    headers: { "idempotency-key": randomUUID(), "content-type": "application/json", ...headers },
    ...(method === "POST" && { body: JSON.stringify(route === "client" ? INITIALIZE : {}) }),
  });
};
const asCookie = (value: string) => ({ cookie: `__Host-aidar_session=${value}` });
const asBearer = (value: string) => ({ authorization: `Bearer ${value}` });
const kinds: Kind[] = ["user", "client", "widget", "device"];

describe("one credential, one kind of route", () => {
  it.each(kinds)("a %s credential opens its own route", async (kind) => {
    const requests = await stack.databaseRequests(async () => {
      const response = await present(kind, (kind === "user" ? asCookie : asBearer)(credentials[kind]));
      // The functions behind the last two routes come with later steps. Their credential is accepted already.
      const built = kind === "user" || kind === "client";
      expect([kind, response.status]).toEqual([kind, built ? 200 : 403]);
      if (!built) expect(await response.json()).toMatchObject({ code: "CAPABILITY_BLOCKED" });
    });
    expect(requests).toBe(1);
  });

  it.each(kinds.flatMap((kind) => kinds.filter((route) => route !== kind).map((route) => [kind, route] as const)))(
    "a %s credential is refused on the %s route, before the database",
    async (kind, route) => {
      const requests = await stack.databaseRequests(async () => {
        for (const headers of [asCookie(credentials[kind]), asBearer(credentials[kind])]) {
          expect((await present(route, headers)).status).toBe(401);
        }
      });
      expect(requests).toBe(0);
    },
  );

  it("a session cookie sent along does not open /mcp, and a bearer token sent along does not open REST", async () => {
    expect((await present("client", asCookie(credentials.user))).status).toBe(401);
    expect((await present("user", asBearer(credentials.user))).status).toBe(401);
  });
});

describe("no unauthenticated request reaches the database", () => {
  const forged = () => {
    const good = credentials.client;
    const flip = (text: string, at: number) =>
      `${text.slice(0, at)}${text[at] === "A" ? "B" : "A"}${text.slice(at + 1)}`;
    return {
      none: "",
      "not a credential": "hello",
      "an own value with a guessed tag": `aidar1.a.${"A".repeat(43)}.${"A".repeat(43)}`,
      "a changed value": flip(good, 12),
      "a changed tag": flip(good, good.length - 20),
      "a changed kind": good.replace("aidar1.a.", "aidar1.s."),
      "another version": good.replace("aidar1.", "aidar2."),
      "a missing part": good.split(".").slice(0, 3).join("."),
      "an extra part": `${good}.x`,
      "a tag of another key": mint("a", ORIGIN, randomBytes(32).toString("base64url")).text,
      "a token for another resource server": mint("a", "https://other.test").text,
      "a very long value": "a".repeat(20_000),
      "a provider token": "ya29.simulated",
    };
  };

  it("on any route of the contract, whatever is presented", async () => {
    const requests = await stack.databaseRequests(async () => {
      for (const [name, value] of Object.entries(forged())) {
        for (const kind of kinds) {
          const response = await present(kind, value ? (kind === "user" ? asCookie : asBearer)(value) : {});
          expect([name, kind, response.status]).toEqual([name, kind, 401]);
        }
      }
      for (const operation of REST) {
        const path = operation.path.replaceAll(/\{\w+\}/g, "google");
        const response = await stack.worker.fetch(path, {
          method: operation.method.toUpperCase(),
          headers: { origin: ORIGIN, "x-aidar-request": "1", "content-type": "application/json" },
          ...(operation.body && { body: "{}" }),
        });
        const expected = operation.id === "startSignIn" ? 302 : 401;
        expect([operation.id, response.status]).toEqual([operation.id, expected]);
      }
    });
    expect(requests).toBe(0);
  });

  it("on the authorization endpoints", async () => {
    const client = new AiClient(stack.worker);
    const requests = await stack.databaseRequests(async () => {
      await client.worker.fetch(client.authorizePath());
      await client.worker.fetch("/.well-known/oauth-protected-resource");
      await client.worker.fetch("/.well-known/oauth-authorization-server");
      expect((await client.exchange(forged()["a tag of another key"])).status).toBe(400);
      expect((await client.exchange(credentials.client)).status).toBe(400); // a token is not a code
      expect((await client.refresh(credentials.client)).status).toBe(400);
      expect((await client.refresh("x")).status).toBe(400);
      const form = { token: "x", client_id: "sim-client" };
      const revoke = await client.worker.fetch("/oauth/revoke", { method: "POST", body: new URLSearchParams(form) });
      expect(revoke.status).toBe(200);
    });
    expect(requests).toBe(0);
  });

  it("a right tag without a stored credential costs one request and opens nothing", async () => {
    const requests = await stack.databaseRequests(async () => {
      expect((await present("client", asBearer(mint("a").text))).status).toBe(401);
    });
    expect(requests).toBe(1);
  });

  it("an unauthenticated call of /mcp names the resource metadata", async () => {
    const missing = await present("client", {});
    expect(missing.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    const wrong = await present("client", asBearer("x"));
    expect(wrong.headers.get("www-authenticate")).toContain('error="invalid_token"');
    const { resource } = (await (await stack.worker.fetch("/.well-known/oauth-protected-resource/mcp")).json()) as {
      resource: string;
    };
    expect(resource).toBe(RESOURCE);
  });
});

describe("the Worker", () => {
  it("answers under its own host only", async () => {
    expect((await stack.worker.fetch("https://other.test/api/v1/auth/google/start")).status).toBe(404);
  });

  it("serves nothing when a setting is missing, and does not say which", async () => {
    const broken = await stack.another({ AIDAR_CREDENTIAL_KEY: "" });
    const response = await broken.fetch("/api/v1/session");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      contract: "aidar.v1",
      code: "UNAVAILABLE",
      message_key: "code.UNAVAILABLE",
    });
  });

  it("forbids storing every answer", async () => {
    for (const path of ["/api/v1/session", "/api/v1/auth/google/start", "/oauth/authorize", "/api/nothing"]) {
      expect((await stack.worker.fetch(path)).headers.get("cache-control")).toBe("no-store");
    }
  });
});
