// Sign-in with Google and Microsoft: OpenID Connect authorization code flow with PKCE, state and nonce. Aidar asks for
// the identity only. It keeps the issuer and the subject, and no provider token, name or mail address.
import * as oauth from "oauth4webapi";
import { fromBase64Url } from "./credential.ts";
import { Refusal } from "./http.ts";

export type ProviderName = "google" | "microsoft";
export type Attempt = { state: string; nonce: string; verifier: string };
export type Identity = { issuer: string; subject: string };
export type Provider = {
  authorizationUrl(attempt: Attempt, redirectUri: string): Promise<string>;
  identify(callback: URLSearchParams, attempt: Attempt, redirectUri: string): Promise<Identity>;
};
export type Providers = Record<ProviderName, Provider>;
type Registration = { id: string; secret: string };

const DISCOVERY_AGE_MS = 60 * 60 * 1000;
const ANSWER_WITHIN_MS = 5_000;
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MICROSOFT = "https://login.microsoftonline.com";

/** What differs between the providers. */
type Profile = {
  discovery: string;
  /** The issuer that the discovery document states. For Microsoft it is a template. */
  issuer: string;
  /** The issuer that this ID token must have. */
  issuerOf(claims: Record<string, unknown>): string;
  permits(claims: Record<string, unknown>): boolean;
  /** Whether a signing key that names an issuer may sign for this one. */
  keySignsFor(keyIssuer: unknown, issuer: string, claims: Record<string, unknown>): boolean;
};
const GOOGLE_ISSUER = "https://accounts.google.com";
const google: Profile = {
  discovery: `${GOOGLE_ISSUER}/.well-known/openid-configuration`,
  issuer: GOOGLE_ISSUER,
  issuerOf: () => GOOGLE_ISSUER,
  permits: () => true,
  keySignsFor: () => true, // all keys of the set belong to the one issuer
};
const microsoft = (tenants: readonly string[]): Profile => ({
  discovery: `${MICROSOFT}/common/v2.0/.well-known/openid-configuration`,
  issuer: `${MICROSOFT}/{tenantid}/v2.0`,
  issuerOf({ tid }) {
    if (typeof tid !== "string" || !GUID.test(tid)) throw new Refusal("UNAUTHENTICATED");
    return `${MICROSOFT}/${tid}/v2.0`;
  },
  permits: ({ tid }) => tenants.includes(tid as string),
  // The key set is shared by all tenants. A key of one tenant must not vouch for a person of another.
  keySignsFor: (keyIssuer, issuer, { tid }) =>
    typeof keyIssuer === "string" && keyIssuer.replace("{tenantid}", String(tid)) === issuer,
});

export const createProviders = (registrations: {
  google: Registration;
  microsoft: Registration & { tenants: readonly string[] };
}): Providers => ({
  google: createProvider(google, registrations.google),
  microsoft: createProvider(microsoft(registrations.microsoft.tenants), registrations.microsoft),
});

function createProvider(profile: Profile, { id, secret }: Registration): Provider {
  const client: oauth.Client = { client_id: id };
  const keys: oauth.JWKSCacheInput = {};
  let known: { server: oauth.AuthorizationServer; until: number } | undefined;

  const discover = async (): Promise<oauth.AuthorizationServer> => {
    if (known && Date.now() < known.until) return known.server;
    const response = await fetch(profile.discovery, { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
    const server = await oauth.processDiscoveryResponse(new URL(profile.issuer), response);
    known = { server, until: Date.now() + DISCOVERY_AGE_MS };
    return server;
  };

  return {
    async authorizationUrl({ state, nonce, verifier }, redirectUri) {
      const { authorization_endpoint } = await reach(discover);
      const url = new URL(authorization_endpoint as string);
      const query = {
        client_id: id,
        response_type: "code",
        redirect_uri: redirectUri,
        scope: "openid",
        state,
        nonce,
        code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
        code_challenge_method: "S256",
      };
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
      return url.href;
    },

    async identify(callback, { state, nonce, verifier }, redirectUri) {
      const discovered = await reach(discover);
      let answer: URLSearchParams;
      try {
        answer = oauth.validateAuthResponse(discovered, client, callback, state);
      } catch (error) {
        const denied = error instanceof oauth.AuthorizationResponseError && error.error === "access_denied";
        throw new Refusal(denied ? "DENIED" : "UNAUTHENTICATED");
      }
      const response = await reach(() =>
        oauth.authorizationCodeGrantRequest(
          discovered,
          client,
          oauth.ClientSecretPost(secret),
          answer,
          redirectUri,
          verifier,
          { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) },
        ),
      );
      // 401 means that the provider refused this deployment, not the person.
      if (response.status >= 500 || response.status === 401) throw new Refusal("UNAVAILABLE");

      const { header, payload } = await peek(response);
      const server = { ...discovered, issuer: profile.issuerOf(payload) };
      const claims = await verify(async () => {
        const result = await oauth.processAuthorizationCodeResponse(server, client, response, {
          expectedNonce: nonce,
          requireIdToken: true,
        });
        return oauth.getValidatedIdTokenClaims(result) as oauth.IDToken;
      });
      await verify(() =>
        oauth.validateApplicationLevelSignature(server, response, {
          [oauth.jwksCache]: keys,
          signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
        }),
      );
      const { jwks } = keys as Partial<oauth.ExportedJWKSCache>;
      const key = jwks?.keys.find(({ kid }) => kid === header.kid) as { issuer?: unknown } | undefined;
      if (!profile.keySignsFor(key?.issuer, claims.iss, claims)) throw new Refusal("UNAUTHENTICATED");
      if (!profile.permits(claims)) throw new Refusal("DENIED");
      return { issuer: claims.iss, subject: claims.sub };
    },
  };
}

type Part = Record<string, unknown>;
/** The token before any check. It only selects the issuer that the full check then demands, and names the key. */
async function peek(response: Response): Promise<{ header: Part; payload: Part }> {
  try {
    const { id_token } = (await response.clone().json()) as { id_token: string };
    const [header, payload] = id_token
      .split(".", 2)
      .map((part) => JSON.parse(new TextDecoder().decode(fromBase64Url(part))) as Part);
    if (header && payload) return { header, payload };
  } catch {
    // Refused below, like every answer without a readable token.
  }
  throw new Refusal("UNAUTHENTICATED");
}
async function reach<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch {
    throw new Refusal("UNAVAILABLE");
  }
}
/** A refused token is a failed sign-in. A provider that cannot be reached for its keys is a temporary problem. */
async function verify<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const refused =
      error instanceof oauth.OperationProcessingError ||
      error instanceof oauth.UnsupportedOperationError ||
      error instanceof oauth.ResponseBodyError;
    throw new Refusal(refused ? "UNAUTHENTICATED" : "UNAVAILABLE");
  }
}
