// The authorization server for external AI clients (API contract 06): authorization code with PKCE S256, opaque access
// tokens for /mcp and rotating refresh tokens. Clients are public and hold no secret. They stand in the configuration of
// Aidar, or they name themselves by the address of a metadata document. Dynamic registration is not built.
import {
  type ConnectionDecisionData,
  type ConnectionOfferData,
  type IdentifiedBy,
  SCOPES,
  type Scope,
} from "@aidar/contracts";
import type { Principal } from "@aidar/data-access";
import { type Client, identityOf, isDocumentAddress, isRedirectAddress, receiverOf } from "./client-identity.ts";
import type { App } from "./config.ts";
import { sha256, toBase64Url, toHex } from "./credential.ts";
import { invalid, json, readForm, redirect, single } from "./http.ts";
import { type NotDecided, OPERATIONS, type Read, type Repeatable } from "./operations.ts";

const REQUEST_SECONDS = 600;
const ACCESS_SECONDS = 3600; // the database sets the same limit
const BASIC_SCOPE: Scope = "aidar.context"; // belongs to every access
/** Shown apart and switched off. A review works only for the people of the reading list. */
const HEALTH_SCOPES: readonly Scope[] = ["aidar.health.read", "aidar.health.write", "aidar.review"];

/** What /oauth/authorize checked. It travels through the browser as a signed value, and nothing is stored. */
type Pending = {
  client: string;
  redirectUri: string;
  state: string | null;
  scopes: Scope[];
  challenge: string;
  expiresAt: string;
};

export const resourceMetadata = (app: App): Response =>
  json({
    resource: app.resource,
    authorization_servers: [app.origin],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
  });

export const serverMetadata = (app: App): Response =>
  json({
    issuer: app.origin,
    authorization_endpoint: `${app.origin}/oauth/authorize`,
    token_endpoint: `${app.origin}/oauth/token`,
    revocation_endpoint: `${app.origin}/oauth/revoke`,
    scopes_supported: SCOPES,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
    client_id_metadata_document_supported: true,
  });

export const challenge = (app: App, presented: boolean): string => {
  const pointer = `resource_metadata="${app.origin}/.well-known/oauth-protected-resource/mcp"`;
  return `Bearer ${presented ? 'error="invalid_token", ' : ""}${pointer}`;
};

const oauthError = (error: string, status = 400) => json({ error }, status);

function answerClient(app: App, to: Pick<Pending, "redirectUri" | "state">, values: Record<string, string>): string {
  const url = new URL(to.redirectUri);
  for (const [name, value] of Object.entries(values)) url.searchParams.append(name, value);
  if (to.state !== null) url.searchParams.append("state", to.state);
  url.searchParams.append("iss", app.origin); // RFC 9207
  return url.href;
}

/** Nobody can be trusted with an answer, so nobody is sent back. The page of Aidar says so and offers no link. */
const notTrusted = (app: App) => redirect(`${app.origin}/connect?problem=request_not_trusted`);

/** How a client names itself: by an entry of the configuration, or by the address of its metadata document. */
const identifies = (app: App, id: string): IdentifiedBy | null => {
  if (app.clients.has(id)) return "registered";
  return isDocumentAddress(id, app.origin) ? "metadata_document" : null;
};

export async function authorize(app: App, url: URL): Promise<Response> {
  const query = single(url.searchParams);
  const id = query?.get("client_id") ?? "";
  const redirectUri = query?.get("redirect_uri") ?? "";
  const identifiedBy = identifies(app, id);
  // The form of the address comes before the comparison. A document is read only when the person has signed in.
  if (!query || !identifiedBy || !isRedirectAddress(redirectUri)) return notTrusted(app);
  if (identifiedBy === "registered" && !app.clients.get(id)?.redirectUris.includes(redirectUri)) return notTrusted(app);

  const state = query.get("state") ?? null;
  const goodState = state === null || /^[\x20-\x7e]{1,512}$/.test(state);
  const refuse = (error: string) =>
    identifiedBy === "registered"
      ? redirect(answerClient(app, { redirectUri, state: goodState ? state : null }, { error }))
      : notTrusted(app);
  if (!goodState) return refuse("invalid_request");
  if (query.get("response_type") !== "code") return refuse("unsupported_response_type");
  const codeChallenge = query.get("code_challenge") ?? "";
  if (query.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return refuse("invalid_request");
  }
  if (query.get("resource") !== app.resource) return refuse("invalid_target");
  const wanted = (query.get("scope") ?? "").split(" ");
  const scopes = SCOPES.filter((scope) => scope === BASIC_SCOPE || wanted.includes(scope));

  const expiresAt = new Date(Date.now() + REQUEST_SECONDS * 1000).toISOString();
  const pending: Pending = { client: id, redirectUri, state, scopes, challenge: codeChallenge, expiresAt };
  const connect = new URL("/connect", app.origin);
  connect.searchParams.set("request", await app.vault.seal("connection", pending, REQUEST_SECONDS));
  return redirect(connect.href);
}

const untrusted = () => invalid(["request"], "issue.request_not_trusted");

/** A request that Aidar signed, also one whose time is over. */
async function openRequest(app: App, sealed: string) {
  const unsealed = await app.vault.unseal("connection", sealed);
  if (!unsealed) throw untrusted();
  const pending = unsealed.value as Pending;
  const identifiedBy = identifies(app, pending.client);
  if (!identifiedBy) throw untrusted();
  const receiver = receiverOf(pending.redirectUri);
  return { pending, identifiedBy, receiver, ended: unsealed.ended, request: toHex(unsealed.digest) };
}

/** Who asks, checked now. The redirect address is compared with what the configuration or the document lists. */
async function identify(app: App, { client: id, redirectUri }: Pending): Promise<Client> {
  const client = app.clients.get(id) ?? (await app.readDocument(id));
  if (!client || !isRedirectAddress(redirectUri) || !client.redirectUris.includes(redirectUri)) throw untrusted();
  return client;
}

/** What the person sees before the decision. The database says first whether the request is still open. */
export async function describeRequest(app: App, person: Principal, sealed: string): Promise<Read<ConnectionOfferData>> {
  const { pending, identifiedBy, receiver, ended, request } = await openRequest(app, sealed);
  const { result } = await app.data.call(person, OPERATIONS.describeConnection, {
    client: { ref: pending.client, identified_by: identifiedBy, only_this_device: receiver.only_this_device },
    ...{ request, asked: pending.scopes, ended },
  });
  const { data, ...clock } = result;
  if (data.state !== "open") return { ...clock, data };
  const { name, address } = await identify(app, pending);
  const scopes = pending.scopes.map((key) => ({
    key,
    health: HEALTH_SCOPES.includes(key),
    always_on: key === BASIC_SCOPE,
  }));
  const client = { name, address, ...identityOf(identifiedBy, receiver.only_this_device) };
  return { ...clock, data: { ...data, client, receives_answer: receiver, scopes, ends_at: pending.expiresAt } };
}

/** The answer of the person. It returns the address that the browser goes to, with a code only after an approval. */
export async function decideRequest(
  app: App,
  person: Principal,
  decision: ConnectionDecisionData,
  repeatable: Repeatable,
): Promise<{ redirectTo: string } | NotDecided> {
  const { pending, receiver, ended, request } = await openRequest(app, decision.request);
  if (ended) throw invalid(["request"], "issue.request_ended");
  const client = await identify(app, pending);
  const code = await app.vault.issue("code");
  const approves = decision.decision === "approve";
  const decided = await app.authorizations.decide(person, {
    ...repeatable,
    ...{ request, decision: decision.decision },
    client: {
      ...{ ref: client.id, name: client.name, address: client.address, identified_by: client.identifiedBy },
      ...{ redirect_host: receiver.host, only_this_device: receiver.only_this_device },
    },
    asked: pending.scopes,
    scopes: approves ? decision.scopes : [],
    health: approves ? decision.health : [],
    replaces: approves ? (decision.replaces ?? null) : null,
    redirect_uri: pending.redirectUri,
    code_challenge: pending.challenge,
    resource: app.resource,
    code: toHex(code.verifier),
  });
  if (decided.outcome === "approved") return { redirectTo: answerClient(app, pending, { code: code.text }) };
  if (decided.outcome === "refused") return { redirectTo: answerClient(app, pending, { error: "access_denied" }) };
  return decided;
}

export async function token(app: App, request: Request): Promise<Response> {
  const form = await readForm(request);
  if (!form) return oauthError("invalid_request");
  const field = (name: string) => form.get(name) ?? "";
  const client_ref = field("client_id"); // the database compares it with the client that the person allowed
  if (!identifies(app, client_ref)) return oauthError("invalid_client", 401);
  if (form.has("resource") && field("resource") !== app.resource) return oauthError("invalid_target");

  const [access, refresh] = [await app.vault.issue("access"), await app.vault.issue("refresh")];
  const common = { client_ref, resource: app.resource, access: toHex(access.verifier) };
  let issue: Awaited<ReturnType<App["authorizations"]["exchangeCode"]>>;
  if (field("grant_type") === "authorization_code") {
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(field("code_verifier"))) return oauthError("invalid_request");
    const code = await app.vault.read("code", field("code"));
    if (!code) return oauthError("invalid_grant");
    issue = await app.authorizations.exchangeCode({
      ...common,
      code: toHex(code),
      redirect_uri: field("redirect_uri"),
      code_challenge: toBase64Url(await sha256(field("code_verifier"))),
      refresh: toHex(refresh.verifier),
    });
  } else if (field("grant_type") === "refresh_token") {
    const presented = await app.vault.read("refresh", field("refresh_token"));
    if (!presented) return oauthError("invalid_grant");
    issue = await app.authorizations.rotateRefresh({
      ...common,
      refresh: toHex(presented),
      next: toHex(refresh.verifier),
    });
  } else {
    return oauthError("unsupported_grant_type");
  }
  if (issue.outcome !== "issued") return oauthError("invalid_grant");
  return json({
    access_token: access.text,
    token_type: "Bearer",
    expires_in: ACCESS_SECONDS,
    refresh_token: refresh.text,
    scope: issue.scopes.join(" "),
  });
}

/** RFC 7009: the answer is the same for a token that Aidar does not know. */
export async function revoke(app: App, request: Request): Promise<Response> {
  const form = await readForm(request);
  if (!form?.has("token")) return oauthError("invalid_request");
  const id = form.get("client_id") ?? "";
  if (!identifies(app, id)) return oauthError("invalid_client", 401);
  const text = form.get("token") as string;
  const verifier = (await app.vault.read("refresh", text)) ?? (await app.vault.read("access", text));
  if (verifier) await app.authorizations.revoke(toHex(verifier), id);
  return json({});
}
