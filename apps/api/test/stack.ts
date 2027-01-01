// The Worker bundle with a database of its own and simulated identity providers. Synthetic people only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cloneDatabase, dropDatabase } from "@aidar/db/testing";
import {
  createIdentityProvider,
  type IdentityProvider,
  type SimulatedRequest,
  type SimulatedResponse,
  type Tamper,
} from "@aidar/simulators/identity";
import { createNeonHttp, type NeonHttp } from "@aidar/simulators/neon-http";
import { Response as MfResponse } from "miniflare";
import pg from "pg";
import { afterAll, beforeAll } from "vitest";
import { connection } from "../../../ops/db/src/connect.ts";
import { ORIGIN, startWorker, type TestWorker } from "./worker.ts";

export const RESOURCE = `${ORIGIN}/mcp`;
export type ClientData = { id: string; name: string; redirect: string };
export const CLIENT = { id: "sim-client", name: "Simulated client", redirect: "https://client.test/callback" };
/** A client in the configuration, with the place where its publisher states the addresses. */
export const registered = ({ id, name, redirect }: ClientData) => ({
  ...{ id, name, address: "https://client.test", redirect_uris: [redirect] },
  ...{ source: "https://docs.client.test/connect", checked_on: "2026-12-30" },
});
export type HealthAnswer = { person: string; read: boolean; add: boolean };
export type ProviderName = "google" | "microsoft";

const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad"; // published tenant of personal Microsoft accounts
/** The people on the access list of the stack, each with an entry for both providers. */
const listed = Array.from({ length: 80 }, () => randomUUID());
const LIST = listed.flatMap((subject) => [`google:${subject}`, `microsoft:${PERSONAL}:${subject}`]).join("\n");
/** Somebody who is on the access list and has not signed in yet. */
export function listedPerson(): { subject: string } {
  const subject = listed.pop();
  if (!subject) throw new Error("everybody on the access list of this stack is used");
  return { subject };
}

export type Stack = {
  worker: TestWorker;
  neon: NeonHttp;
  admin: pg.Client;
  providers: Record<ProviderName, IdentityProvider>;
  bindings: Record<string, string>;
  /** Every host that a Worker called, also one for which no simulator answers. */
  hosts: Set<string>;
  /** Starts a second Worker with other settings, on the same database unless they name another one. */
  another(bindings: Record<string, string>): Promise<TestWorker>;
  /** Runs the work and returns how many requests reached the database. */
  databaseRequests(work: () => Promise<unknown>): Promise<number>;
};

/** Pins the clock of the database for the Worker. Before the first request only, because a connection keeps its value. */
export async function pinClock(stack: Stack, at: string): Promise<void> {
  const database = new URL(stack.bindings.AIDAR_DATABASE_URL as string).pathname.slice(1);
  await stack.admin.query(
    `alter role aidar_app in database ${pg.escapeIdentifier(database)} set aidar_test.now = ${pg.escapeLiteral(at)}`,
  );
}

/** The signed-in person in the form that the seeds of the database suites take. */
export async function placeOf(browser: Browser) {
  const { data } = await browser.session();
  const self = data.subjects[0]?.id as string;
  return { account: data.account_id, tenant: data.workspace.id, self, session: Buffer.alloc(0), sessionId: "" };
}

/** A further service that answers for its own host. */
export type Simulator = {
  serves(url: string): boolean;
  handle(request: SimulatedRequest): SimulatedResponse | Promise<SimulatedResponse>;
};

export function useStack(label: string, { simulators = [] }: { simulators?: Simulator[] } = {}): Stack {
  const stack = {} as Stack;
  const workers: TestWorker[] = [];
  let database = "";
  beforeAll(async () => {
    database = await cloneDatabase(label);
    stack.admin = new pg.Client(connection("postgres", database));
    await stack.admin.connect();
    stack.neon = createNeonHttp((url) => ({ ...connection(url.username, url.pathname.slice(1)), max: 5 }));
    const google = { id: "sim-google", secret: randomUUID() };
    const microsoft = { id: "sim-microsoft", secret: randomUUID() };
    stack.providers = {
      google: await createIdentityProvider("google", google),
      microsoft: await createIdentityProvider("microsoft", microsoft),
    };
    const url = new URL("postgresql://db.aidar.test");
    url.username = "aidar_app";
    url.password = randomUUID();
    url.pathname = database;
    stack.bindings = {
      AIDAR_ORIGIN: ORIGIN,
      AIDAR_DATABASE_URL: url.href,
      AIDAR_CREDENTIAL_KEY: randomBytes(32).toString("base64url"),
      ALLOWED_USERS: LIST,
      MICROSOFT_SECRET_EXPIRES: "2099-12-31",
      AIDAR_MCP_CLIENTS: JSON.stringify([registered(CLIENT)]),
      GOOGLE_CLIENT_ID: google.id,
      GOOGLE_CLIENT_SECRET: google.secret,
      MICROSOFT_CLIENT_ID: microsoft.id,
      MICROSOFT_CLIENT_SECRET: microsoft.secret,
    };
    stack.hosts = new Set();
    stack.another = async (bindings) => {
      const worker = await startWorker({ ...stack.bindings, ...bindings }, async (request) => {
        const { url: address, method } = request;
        const headers = new Headers([...request.headers]);
        const body = await request.text();
        stack.hosts.add(new URL(address).hostname);
        if (new URL(address).hostname === "api.aidar.test") {
          const answer = await stack.neon.handle(headers, body);
          return new MfResponse(answer.body, {
            status: answer.status,
            headers: { "content-type": "application/json" },
          });
        }
        const provider = [...Object.values(stack.providers), ...simulators].find((one) => one.serves(address));
        if (!provider) return null;
        const answer = await provider.handle({ method, url: address, headers, body });
        return new MfResponse(answer.body, { status: answer.status, headers: answer.headers });
      });
      workers.push(worker);
      return worker;
    };
    stack.worker = await stack.another({});
    stack.databaseRequests = async (work) => {
      const before = stack.neon.requests();
      await work();
      return stack.neon.requests() - before;
    };
  });
  afterAll(async () => {
    await Promise.all(workers.map((worker) => worker.stop()));
    await stack.neon?.close();
    await stack.admin?.end();
    if (database) await dropDatabase(database);
  });
  return stack;
}

type Init = { method?: string; body?: unknown; headers?: Record<string, string> };

/** A browser with a cookie jar for one origin. */
export class Browser {
  readonly cookies = new Map<string, string>();
  readonly worker: TestWorker;
  constructor(worker: TestWorker) {
    this.worker = worker;
  }

  async fetch(path: string, { method = "GET", body, headers = {} }: Init = {}) {
    const own: Record<string, string> =
      method === "GET" ? {} : { origin: ORIGIN, "x-aidar-request": "1", "idempotency-key": randomUUID() };
    if (body !== undefined) own["content-type"] = "application/json";
    if (this.cookies.size) own.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const response = await this.worker.fetch(path, {
      method,
      headers: { ...own, ...headers },
      ...(body !== undefined && { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = line.split("; ");
      const [name = "", value = ""] = pair.split("=");
      if (attributes.includes("Max-Age=0")) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    this.fetch(path, { method: "POST", ...(body !== undefined && { body }), headers });

  /** Leaves for the provider and returns the address of the callback, not yet opened. */
  async leaveFor(
    stack: Stack,
    provider: ProviderName,
    person: { subject: string; tenant?: string },
    tamper?: Tamper,
    query = "",
  ): Promise<string> {
    const start = await this.fetch(`/api/v1/auth/${provider}/start${query}`);
    if (start.status !== 302) throw new Error(`start answered ${start.status}`);
    const callback = stack.providers[provider].approve(start.headers.get("location") ?? "", person, tamper);
    return callback.slice(ORIGIN.length);
  }

  async signIn(stack: Stack, provider: ProviderName = "google", person = listedPerson()) {
    return this.fetch(await this.leaveFor(stack, provider, person));
  }

  async session() {
    const response = await this.fetch("/api/v1/session");
    return (await response.json()) as {
      data: { account_id: string; workspace: { id: string }; subjects: { id: string }[] };
    };
  }
}

/** An answer as text without its IDs. They are random, so one of them can hold any three digits that a test looks for. */
export const wordsOf = (answer: unknown): string =>
  JSON.stringify(answer).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "");

/** The value with another tag. The last character of a tag holds two bits that count for nothing, so a change at the end
 *  can leave the tag as it was, about once in a thousand runs. The first character always counts. */
export const withAnotherTag = (sealed: string): string =>
  sealed.replace(/\.(.)(?=[^.]*$)/, (_, first) => (first === "x" ? ".y" : ".x"));

export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** An external AI client: it asks for authorization, and exchanges and refreshes its tokens. */
export class AiClient {
  readonly worker: TestWorker;
  readonly proof = pkce();
  readonly self: ClientData;
  constructor(worker: TestWorker, self: ClientData = CLIENT) {
    this.worker = worker;
    this.self = self;
  }

  authorizePath(change: Record<string, string | null> = {}): string {
    const query = new URLSearchParams({
      response_type: "code",
      client_id: this.self.id,
      redirect_uri: this.self.redirect,
      scope: "aidar.context aidar.events.write aidar.health.read",
      state: "client-state",
      code_challenge: this.proof.challenge,
      code_challenge_method: "S256",
      resource: RESOURCE,
    });
    for (const [name, value] of Object.entries(change)) value === null ? query.delete(name) : query.set(name, value);
    return `/oauth/authorize?${query}`;
  }

  /** The signed request that /oauth/authorize hands over to the interface. */
  async request(change: Record<string, string | null> = {}): Promise<string> {
    const response = await this.worker.fetch(this.authorizePath(change));
    const location = new URL(response.headers.get("location") ?? "", ORIGIN);
    return location.searchParams.get("request") ?? "";
  }

  async approvedCode(
    browser: Browser,
    scopes = ["aidar.context"],
    health: HealthAnswer[] = [],
    replaces?: string,
  ): Promise<string> {
    const asked = [
      ...scopes,
      health.some((one) => one.read) && "aidar.health.read",
      health.some((one) => one.add) && "aidar.health.write",
    ];
    const answer = await browser.post("/api/v1/connections", {
      request: await this.request({ scope: asked.filter(Boolean).join(" ") }),
      decision: "approve",
      scopes,
      health,
      ...(replaces && { replaces }),
    });
    if (answer.status !== 200) throw new Error(`the approval answered ${answer.status}`);
    const { redirect_to } = (await answer.json()) as { redirect_to: string };
    return new URL(redirect_to).searchParams.get("code") ?? "";
  }

  token(form: Record<string, string>) {
    return this.worker.fetch("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
    });
  }

  exchange(code: string, change: Record<string, string> = {}) {
    return this.token({
      grant_type: "authorization_code",
      code,
      client_id: this.self.id,
      redirect_uri: this.self.redirect,
      code_verifier: this.proof.verifier,
      resource: RESOURCE,
      ...change,
    });
  }

  refresh(refresh_token: string, change: Record<string, string> = {}) {
    return this.token({ grant_type: "refresh_token", refresh_token, client_id: this.self.id, ...change });
  }

  async connect(browser: Browser, scopes?: string[], health?: HealthAnswer[], replaces?: string): Promise<Tokens> {
    const response = await this.exchange(await this.approvedCode(browser, scopes, health, replaces));
    if (response.status !== 200) throw new Error(`the exchange answered ${response.status}`);
    return (await response.json()) as Tokens;
  }

  /** One message to the MCP endpoint, as a client sends it that knows no more than the protocol. */
  rpc(token: string | undefined, message: unknown, headers: Record<string, string> = {}) {
    return this.worker.fetch("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }), ...headers },
      body: typeof message === "string" ? message : JSON.stringify(message),
    });
  }
  mcp = (token?: string) => this.rpc(token, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
}
export type Tokens = { access_token: string; refresh_token: string; expires_in: number; scope: string };
