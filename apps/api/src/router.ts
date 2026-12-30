// From a request to one handler. The order is fixed: own address, known route, credential of the right kind, own
// interface, valid input, and only then the database.
import {
  CONTRACT,
  type ConnectionDecisionData,
  Id,
  type Operation,
  type OUTCOMES,
  REST,
  RequestKey,
  schemas,
} from "@aidar/contracts";
import { DataAccessError, type Principal } from "@aidar/data-access";
import {
  authorize,
  challenge,
  decideRequest,
  describeRequest,
  resourceMetadata,
  revoke,
  serverMetadata,
  token,
} from "./authorization.ts";
import type { App } from "./config.ts";
import { type CredentialKind, sha256, toHex } from "./credential.ts";
import { check, json, Refusal, readBearer, readBody, readCookie, refusal } from "./http.ts";
import type { ProviderName } from "./identity.ts";
import { OPERATIONS, type Read, type Repeatable } from "./operations.ts";
import { completeSignIn, forgetSession, forgetSignIn, SESSION_COOKIE, startSignIn } from "./sign-in.ts";

type Call = {
  app: App;
  request: Request;
  url: URL;
  operation: Operation;
  params: Record<string, string>;
};
type UserCall = Call & { person: Principal; body: unknown; repeatable: Repeatable };

const envelope = ({ as_of, change_seq, data }: Read<unknown>): Response =>
  json({
    contract: CONTRACT,
    code: "OK",
    as_of,
    snapshot: null,
    change_seq,
    valid_until: null,
    coverage: { complete: true, gaps: [] },
    data,
    next_cursor: null,
  });

/** The operations of the contract that exist so far. Every other one answers CAPABILITY_BLOCKED. */
const USER: Record<string, (call: UserCall) => Promise<Response>> = {
  async getSession({ app, person }) {
    return envelope((await app.data.call(person, OPERATIONS.getSession, {})).result);
  },
  async logout({ app, person, repeatable }) {
    const response = json((await app.data.call(person, OPERATIONS.signOut, repeatable)).result);
    forgetSession(response);
    return response;
  },
  async listClients({ app, person }) {
    return envelope((await app.data.call(person, OPERATIONS.listClients, {})).result);
  },
  async revokeClient({ app, person, repeatable, params }) {
    const { result } = await app.data.call(person, OPERATIONS.revokeClient, { ...repeatable, id: params.id as string });
    if (result.outcome !== "revoked") throw refused(result.outcome);
    return json({ receipt_id: result.receipt_id, revoked_at: result.revoked_at });
  },
  async describeConnection({ app, person, body }) {
    const offer = await describeRequest(app, (body as { request: string }).request);
    const { result } = await app.data.call(person, OPERATIONS.describeConnection, {});
    return envelope({ ...result, data: { ...offer, ...result.data } });
  },
  async decideConnection({ app, person, body, repeatable }) {
    const confirm = () => app.data.call({ ...person, route: "rest:checkOnly" }, OPERATIONS.checkCredential, {});
    const decided = await decideRequest(app, person, body as ConnectionDecisionData, repeatable, confirm);
    if ("refused" in decided) throw refused(decided.refused);
    return json({ redirect_to: decided.redirectTo });
  },
};
const OUTCOME = { denied: "DENIED", invalid: "INVALID", conflict_key: "CONFLICT_KEY", not_found: "NOT_FOUND" } as const;
const refused = (outcome: keyof typeof OUTCOME) => new Refusal(OUTCOME[outcome]);

async function publicRoute({ app, request, url, operation, params }: Call): Promise<Response> {
  const provider = params.provider as ProviderName;
  if (operation.id === "startSignIn") return startSignIn(app, url, provider);
  let response: Response;
  try {
    response = await completeSignIn(app, request, url, provider);
  } catch (error) {
    response = refusal(toRefusal(error));
  }
  forgetSignIn(response);
  return response;
}

async function resolve(app: App, kind: CredentialKind, text: string): Promise<Uint8Array> {
  const verifier = text && (await app.vault.read(kind, text));
  if (!verifier) throw new Refusal("UNAUTHENTICATED");
  return verifier;
}

async function userRoute(call: Call): Promise<Response> {
  const { app, request, operation, params } = call;
  const verifier = await resolve(app, "session", readCookie(request, SESSION_COOKIE));
  // A form of another site can send neither the header nor the origin of Aidar.
  const own = request.headers.get("origin") === app.origin && request.headers.get("x-aidar-request") === "1";
  if (operation.method !== "get" && !own) throw new Refusal("DENIED");
  const handler = USER[operation.id];
  if (!handler) return notBuilt(app, { kind: "user", verifier, route: "rest:checkOnly" });

  for (const { name, schema } of operation.params ?? []) if (schema === "Id") check(Id, params[name], [name]);
  const body = operation.body ? await readBody(request, schemas[operation.body]) : null;
  const repeatable = { request_key: "", fingerprint: "" };
  if (operation.write) {
    repeatable.request_key = check(RequestKey, request.headers.get("idempotency-key") ?? undefined, [
      "idempotency-key",
    ]);
    repeatable.fingerprint = toHex(await sha256(canonical([operation.id, params, body])));
  }
  return handler({ ...call, person: { kind: "user", verifier, route: `rest:${operation.id}` }, body, repeatable });
}

/** The same content gives the same text, whatever the order of the properties was. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );

/** The credential is proven, so that a route answers alike before and after its function arrives. */
async function notBuilt(app: App, principal: Principal): Promise<Response> {
  await app.data.call(principal, OPERATIONS.checkCredential, {});
  throw new Refusal("CAPABILITY_BLOCKED");
}

async function mcp(app: App, request: Request): Promise<Response> {
  const presented = readBearer(request);
  try {
    const verifier = await resolve(app, "access", presented);
    return await notBuilt(app, { kind: "client", verifier, route: "mcp:connect" });
  } catch (error) {
    const response = refusal(toRefusal(error));
    if (response.status === 401) response.headers.set("www-authenticate", challenge(app, presented !== ""));
    return response;
  }
}

const ROUTES = REST.map((operation) => ({
  operation,
  pattern: new RegExp(`^${operation.path.replaceAll(/\{(\w+)\}/g, "(?<$1>[^/]+)")}$`),
}));

function find(method: string, path: string): Pick<Call, "operation" | "params"> | null {
  for (const { operation, pattern } of ROUTES) {
    const match = operation.method === method ? pattern.exec(path) : null;
    if (match) return { operation, params: { ...match.groups } };
  }
  return null;
}

async function dispatch(app: App, request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.origin !== app.origin) throw new Refusal("NOT_FOUND");
  switch (`${request.method} ${url.pathname}`) {
    case "GET /.well-known/oauth-protected-resource":
    case "GET /.well-known/oauth-protected-resource/mcp":
      return resourceMetadata(app);
    case "GET /.well-known/oauth-authorization-server":
      return serverMetadata(app);
    case "GET /oauth/authorize":
      return authorize(app, url);
    case "POST /oauth/token":
      return token(app, request);
    case "POST /oauth/revoke":
      return revoke(app, request);
  }
  if (url.pathname === "/mcp") return mcp(app, request);

  const found = find(request.method.toLowerCase(), url.pathname);
  if (!found) throw new Refusal("NOT_FOUND");
  const call: Call = { app, request, url, ...found };
  switch (found.operation.principal) {
    case "public":
      if (!Object.hasOwn(app.providers, found.params.provider ?? "")) throw new Refusal("NOT_FOUND");
      return publicRoute(call);
    case "user":
      return userRoute(call);
    case "widget":
    case "device": {
      const kind = found.operation.principal;
      const verifier = await resolve(app, kind, readBearer(request));
      return notBuilt(app, { kind, verifier, route: kind === "widget" ? "widget:summary" : "device:batches" });
    }
    default:
      throw new Refusal("NOT_FOUND");
  }
}

const BY_KIND = {
  unauthenticated: "UNAUTHENTICATED",
  forbidden: "DENIED",
  rejected: "INVALID",
  conflict: "UNAVAILABLE",
  retry: "UNAVAILABLE",
  timeout: "UNAVAILABLE",
  unavailable: "UNAVAILABLE",
  internal: "UNAVAILABLE",
} as const satisfies Record<DataAccessError["kind"], keyof typeof OUTCOMES>;

function toRefusal(error: unknown): Refusal {
  if (error instanceof Refusal) return error;
  const known = error instanceof DataAccessError;
  // Neither a value nor a message: only what kind of failure it was.
  if (!known || error.kind !== "unauthenticated") {
    console.error(
      JSON.stringify({ failure: known ? error.kind : "unexpected", sqlstate: known ? error.sqlstate : null }),
    );
  }
  return new Refusal(known ? BY_KIND[error.kind] : "UNAVAILABLE");
}

export async function handle(app: App, request: Request): Promise<Response> {
  try {
    return await dispatch(app, request);
  } catch (error) {
    return refusal(toRefusal(error));
  }
}
