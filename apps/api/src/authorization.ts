// The authorization server for external AI clients (API contract 06): authorization code with PKCE S256, opaque access
// tokens for /mcp and rotating refresh tokens. Clients are pre-registered and public: they hold no secret.
import { type ConnectionDecisionData, type ConnectionOfferData, SCOPES, type Scope } from "@aidar/contracts";
import type { Principal } from "@aidar/data-access";
import type { App, Client } from "./config.ts";
import { sha256, toBase64Url, toHex } from "./credential.ts";
import { invalid, json, readForm, redirect, single } from "./http.ts";
import type { Repeatable } from "./operations.ts";

const REQUEST_SECONDS = 600;
const ACCESS_SECONDS = 3600; // the database sets the same limit
const HEALTH_SCOPES: readonly Scope[] = ["aidar.health.read", "aidar.health.write"];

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

export async function authorize(app: App, url: URL): Promise<Response> {
  const query = single(url.searchParams);
  const client = app.clients.get(query?.get("client_id") ?? "");
  const redirectUri = query?.get("redirect_uri") ?? "";
  // Without a known client and its exact address there is nobody to answer, so nothing is redirected.
  if (!query || !client) return oauthError("invalid_client");
  if (!client.redirectUris.includes(redirectUri)) return oauthError("invalid_request");

  const state = query.get("state") ?? null;
  const goodState = state === null || /^[\x20-\x7e]{1,512}$/.test(state);
  const refuse = (error: string) =>
    redirect(answerClient(app, { redirectUri, state: goodState ? state : null }, { error }));
  if (!goodState) return refuse("invalid_request");
  if (query.get("response_type") !== "code") return refuse("unsupported_response_type");
  const codeChallenge = query.get("code_challenge") ?? "";
  if (query.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return refuse("invalid_request");
  }
  if (query.get("resource") !== app.resource) return refuse("invalid_target");
  const wanted = (query.get("scope") || "aidar.context").split(" ");
  const scopes = SCOPES.filter((scope) => wanted.includes(scope));
  if (!wanted.every((scope) => (SCOPES as readonly string[]).includes(scope))) return refuse("invalid_scope");

  const expiresAt = new Date(Date.now() + REQUEST_SECONDS * 1000).toISOString();
  const pending: Pending = { client: client.id, redirectUri, state, scopes, challenge: codeChallenge, expiresAt };
  const connect = new URL("/connect", app.origin);
  connect.searchParams.set("request", await app.vault.seal("connection", pending, REQUEST_SECONDS));
  return redirect(connect.href);
}

async function openRequest(app: App, sealed: string): Promise<{ pending: Pending; client: Client }> {
  const pending = (await app.vault.open("connection", sealed)) as Pending | null;
  const client = app.clients.get(pending?.client ?? "");
  if (!pending || !client?.redirectUris.includes(pending.redirectUri)) throw invalid(["request"], "issue.not_allowed");
  return { pending, client };
}

/** What the person sees before the decision, apart from the people, which the database adds. */
export async function describeRequest(app: App, sealed: string): Promise<Omit<ConnectionOfferData, "subjects">> {
  const { pending, client } = await openRequest(app, sealed);
  return {
    client: { name: client.name, redirect_host: new URL(pending.redirectUri).host },
    scopes: pending.scopes.map((scope) => ({ scope, health: HEALTH_SCOPES.includes(scope) })),
    expires_at: pending.expiresAt,
  };
}

export type Decided = { redirectTo: string } | { refused: "denied" | "invalid" | "conflict_key" };

export async function decideRequest(
  app: App,
  person: Principal,
  decision: ConnectionDecisionData,
  repeatable: Repeatable,
  confirmPerson: () => Promise<unknown>,
): Promise<Decided> {
  const { pending, client } = await openRequest(app, decision.request);
  if (decision.decision === "refuse") {
    await confirmPerson();
    return { redirectTo: answerClient(app, pending, { error: "access_denied" }) };
  }
  if (!decision.scopes.every((scope) => pending.scopes.includes(scope))) throw invalid(["scopes"], "issue.not_allowed");
  const code = await app.vault.issue("code");
  const outcome = await app.authorizations.approve(person, {
    ...repeatable,
    client_ref: client.id,
    client_name: client.name,
    scopes: decision.scopes,
    health_subjects: decision.health_subjects,
    redirect_uri: pending.redirectUri,
    code_challenge: pending.challenge,
    resource: app.resource,
    code: toHex(code.verifier),
  });
  if (outcome !== "approved") return { refused: outcome };
  return { redirectTo: answerClient(app, pending, { code: code.text }) };
}

export async function token(app: App, request: Request): Promise<Response> {
  const form = await readForm(request);
  if (!form) return oauthError("invalid_request");
  const field = (name: string) => form.get(name) ?? "";
  const client = app.clients.get(field("client_id"));
  if (!client) return oauthError("invalid_client", 401);
  if (form.has("resource") && field("resource") !== app.resource) return oauthError("invalid_target");

  const [access, refresh] = [await app.vault.issue("access"), await app.vault.issue("refresh")];
  const common = { client_ref: client.id, resource: app.resource, access: toHex(access.verifier) };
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
  const client = app.clients.get(form.get("client_id") ?? "");
  if (!client) return oauthError("invalid_client", 401);
  const text = form.get("token") as string;
  const verifier = (await app.vault.read("refresh", text)) ?? (await app.vault.read("access", text));
  if (verifier) await app.authorizations.revoke(toHex(verifier), client.id);
  return json({});
}
