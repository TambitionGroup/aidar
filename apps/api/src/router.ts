// From a request to one handler. The order is fixed: own address, known route, credential of the right kind, own
// interface, valid input, and only then the database.
import {
  ActivityGroup,
  Cursor,
  DeviceClass,
  Id,
  InboxGroup,
  ListBucket,
  LocalDate,
  LogKind,
  MarkedKind,
  maskFreeText,
  ProposalGroup,
  REST,
  RecordKindName,
  RequestKey,
  type Schema,
  schemas,
  TaskGroup,
  WriterFunction,
} from "@aidar/contracts";
import type { Principal } from "@aidar/data-access";
import { authorize, resourceMetadata, revoke, serverMetadata, token } from "./authorization.ts";
import { auditDenial, fingerprint, notBuilt, resolve, toRefusal } from "./caller.ts";
import type { App } from "./config.ts";
import { type Call, USER } from "./handlers.ts";
import {
  check,
  invalid,
  isNavigation,
  json,
  Refusal,
  readBearer,
  readBody,
  readCookie,
  redirect,
  refusal,
} from "./http.ts";
import type { ProviderName } from "./identity.ts";
import { mcp } from "./mcp.ts";
import { completeSignIn, forgetSignIn, SESSION_COOKIE, signInProblem, startSignIn } from "./sign-in.ts";

async function publicRoute({ app, request, url, operation, params }: Call): Promise<Response> {
  const provider = params.provider as ProviderName;
  const starts = operation.id === "startSignIn";
  let response: Response;
  try {
    response = await (starts ? startSignIn(app, url, provider) : completeSignIn(app, request, url, provider));
  } catch (error) {
    const refused = toRefusal(error);
    response = isNavigation(request) ? signInProblem(app, url, provider, refused) : refusal(refused);
  }
  if (!starts) forgetSignIn(response);
  return response;
}

/** An original opens in a tab of its own. The reason why it cannot has to be readable there. */
async function originalRoute(call: Call): Promise<Response> {
  let reason: string;
  try {
    const response = await userRoute(call);
    if (response.status === 302 || !isNavigation(call.request)) return response;
    ({ reason } = (await response.json()) as { reason: string });
  } catch (error) {
    if (!isNavigation(call.request)) throw error;
    reason = toRefusal(error).code.toLowerCase();
  }
  return redirect(`${call.app.origin}/original?${new URLSearchParams({ reason })}`);
}

const NO_TEXT = { value: null, masked: [] };
async function userRoute(call: Call): Promise<Response> {
  const { app, request, operation, params } = call;
  const verifier = await resolve(app, "session", readCookie(request, SESSION_COOKIE));
  // A form of another site can send neither the header nor the origin of Aidar.
  const own = request.headers.get("origin") === app.origin && request.headers.get("x-aidar-request") === "1";
  if (operation.method !== "get" && !own) throw new Refusal("DENIED");
  const handler = USER[operation.id];
  const anyRoute: Principal = { kind: "user", verifier, route: "rest:checkOnly" };
  if (!handler) return notBuilt(app, anyRoute);

  const query = readParameters(call);
  const given = operation.body ? await readBody(request, schemas[operation.body]) : null;
  // Before the digest and before any call of the database: a long number in a text goes no further than this line.
  const { value: body, masked } = operation.body ? maskFreeText(schemas[operation.body], given) : NO_TEXT;
  const repeatable = { request_key: "", fingerprint: "" };
  if (operation.write) {
    repeatable.request_key = check(RequestKey, request.headers.get("idempotency-key") ?? undefined, [
      "idempotency-key",
    ]);
    repeatable.fingerprint = await fingerprint([operation.id, params, body]);
  }
  const person: Principal = { kind: "user", verifier, route: `rest:${operation.id}` };
  try {
    const response = await handler({ ...call, query, person, body, repeatable });
    if (masked.length === 0 || !response.ok) return response;
    return json({ ...((await response.json()) as object), masked }, response.status);
  } catch (error) {
    await auditDenial(app, anyRoute, operation.id, error);
    throw error;
  }
}

const PARAMETER: Record<string, Schema<string>> = {
  ...{
    Id,
    Cursor,
    Bucket: ListBucket,
    WriterFunction,
    LocalDate,
    LogKind,
    ActivityGroup,
    DeviceClass,
    TaskGroup,
    InboxGroup,
    ProposalGroup,
    RecordKind: RecordKindName,
    MarkedKind,
  },
};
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

async function dispatch(app: App, request: Request, keep: Call["keep"]): Promise<Response> {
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
  const call: Call = { app, request, url, keep, ...found };
  switch (found.operation.principal) {
    case "public":
      if (!Object.hasOwn(app.providers, found.params.provider ?? "")) throw new Refusal("NOT_FOUND");
      return publicRoute(call);
    case "user":
      return call.operation.answer?.kind === "redirect" ? originalRoute(call) : userRoute(call);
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

export async function handle(app: App, request: Request, keep: Call["keep"]): Promise<Response> {
  try {
    return await dispatch(app, request, keep);
  } catch (error) {
    return refusal(toRefusal(error));
  }
}
