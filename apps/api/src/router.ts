// From a request to one handler. The order is fixed: own address, known route, credential of the right kind, own
// interface, valid input, and only then the database.
import { Cursor, Id, ListBucket, type OUTCOMES, REST, RequestKey, type Schema, schemas } from "@aidar/contracts";
import { DataAccessError, type Principal } from "@aidar/data-access";
import { authorize, challenge, resourceMetadata, revoke, serverMetadata, token } from "./authorization.ts";
import type { App } from "./config.ts";
import { type CredentialKind, sha256, toHex } from "./credential.ts";
import { type Call, USER } from "./handlers.ts";
import { check, invalid, Refusal, readBearer, readBody, readCookie, refusal } from "./http.ts";
import type { ProviderName } from "./identity.ts";
import { OPERATIONS } from "./operations.ts";
import { completeSignIn, forgetSignIn, SESSION_COOKIE, startSignIn } from "./sign-in.ts";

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

  const query = readParameters(call);
  const body = operation.body ? await readBody(request, schemas[operation.body]) : null;
  const repeatable = { request_key: "", fingerprint: "" };
  if (operation.write) {
    repeatable.request_key = check(RequestKey, request.headers.get("idempotency-key") ?? undefined, [
      "idempotency-key",
    ]);
    repeatable.fingerprint = toHex(await sha256(canonical([operation.id, params, body])));
  }
  return handler({
    ...call,
    query,
    person: { kind: "user", verifier, route: `rest:${operation.id}` },
    body,
    repeatable,
  });
}

const PARAMETER: Record<string, Schema<string>> = { Id, Cursor, Bucket: ListBucket };
/** Checks the parameters of the path and returns those of the query. An unknown or repeated one is refused. */
function readParameters({ url, operation, params }: Call): Record<string, string> {
  const query: Record<string, string> = {};
  const known = operation.params ?? [];
  for (const name of url.searchParams.keys())
    if (!known.some((param) => param.in === "query" && param.name === name))
      throw invalid([name.slice(0, 100)], "issue.unknown_property");
  for (const { name, in: place, required, schema } of known) {
    const given = place === "path" ? [params[name]] : url.searchParams.getAll(name);
    if (given.length > 1) throw invalid([name], "issue.not_allowed");
    if (!required && given.length === 0) continue;
    const value = check(PARAMETER[schema] as Schema<string>, given[0], [name]);
    if (place === "query") query[name] = value;
  }
  return query;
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
