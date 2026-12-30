// Local stand-ins for the OpenID Connect endpoints of Google and Microsoft. They follow the public protocol: discovery,
// keys, authorization code with PKCE, and a signed ID token. They are not evidence about the real services.
import { createHash, randomUUID } from "node:crypto";

export type SimulatedRequest = { method: string; url: string; headers: Headers; body: string };
export type SimulatedResponse = { status: number; headers: Record<string, string>; body: string };
/** Changes one thing about the next ID token, so that a test can show that it is refused. */
export type Tamper = {
  claims?: (claims: Record<string, unknown>) => Record<string, unknown>;
  header?: Record<string, unknown>;
  foreignKey?: boolean;
  status?: number;
};

const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad"; // published tenant of personal Microsoft accounts
const MICROSOFT = "https://login.microsoftonline.com";
const PROFILES = {
  google: {
    issuer: "https://accounts.google.com",
    discovery: "https://accounts.google.com/.well-known/openid-configuration",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    keys: "https://www.googleapis.com/oauth2/v3/certs",
  },
  microsoft: {
    issuer: `${MICROSOFT}/{tenantid}/v2.0`,
    discovery: `${MICROSOFT}/common/v2.0/.well-known/openid-configuration`,
    authorize: `${MICROSOFT}/common/oauth2/v2.0/authorize`,
    token: `${MICROSOFT}/common/oauth2/v2.0/token`,
    keys: `${MICROSOFT}/common/discovery/v2.0/keys`,
  },
} as const;

const b64 = (value: string | Uint8Array) => Buffer.from(value).toString("base64url");
const json = (value: unknown, status = 200): SimulatedResponse => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const newKey = () =>
  crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, [
    "sign",
    "verify",
  ]) as Promise<CryptoKeyPair>;

export type IdentityProvider = {
  serves(url: string): boolean;
  handle(request: SimulatedRequest): Promise<SimulatedResponse>;
  /** The person at the browser: follows the authorization address and returns the address of the callback. */
  approve(authorizationUrl: string, person: { subject: string; tenant?: string }, tamper?: Tamper): string;
  requests(): number;
};

export async function createIdentityProvider(
  kind: keyof typeof PROFILES,
  client: { id: string; secret: string },
  keyIssuer?: string,
): Promise<IdentityProvider> {
  const profile = PROFILES[kind];
  const [key, foreign] = [await newKey(), await newKey()];
  const kid = randomUUID();
  type Grant = { person: { subject: string; tenant?: string }; tamper: Tamper; query: URLSearchParams };
  const codes = new Map<string, Grant>();
  let requests = 0;

  const idToken = async ({ person, tamper, query }: Grant) => {
    const now = Math.floor(Date.now() / 1000);
    const tenant = person.tenant ?? PERSONAL;
    const claims = {
      iss: profile.issuer.replace("{tenantid}", tenant),
      sub: person.subject,
      aud: client.id,
      iat: now,
      exp: now + 3600,
      nonce: query.get("nonce"),
      ...(kind === "microsoft" && { tid: tenant, ver: "2.0" }),
    };
    const header = { alg: "RS256", typ: "JWT", kid, ...tamper.header };
    const input = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(tamper.claims?.(claims) ?? claims))}`;
    const signer = tamper.foreignKey ? foreign : key;
    const signature = await crypto.subtle.sign(RSA.name, signer.privateKey, Buffer.from(input));
    return `${input}.${b64(new Uint8Array(signature))}`;
  };

  return {
    requests: () => requests,
    serves: (url) => url === profile.discovery || url === profile.token || url === profile.keys,
    approve(authorizationUrl, person, tamper = {}) {
      const url = new URL(authorizationUrl);
      const query = url.searchParams;
      if (url.origin + url.pathname !== profile.authorize) throw new Error("not the authorization endpoint");
      if (query.get("client_id") !== client.id) throw new Error("unknown client");
      if (query.get("code_challenge_method") !== "S256" || !query.get("code_challenge")) throw new Error("no PKCE");
      const code = randomUUID();
      codes.set(code, { person, tamper, query });
      const callback = new URL(query.get("redirect_uri") ?? "");
      callback.searchParams.set("code", code);
      callback.searchParams.set("state", query.get("state") ?? "");
      return callback.href;
    },
    async handle(request) {
      requests += 1;
      if (request.url === profile.discovery) {
        return json({
          issuer: profile.issuer,
          authorization_endpoint: profile.authorize,
          token_endpoint: profile.token,
          jwks_uri: profile.keys,
          response_types_supported: ["code"],
          subject_types_supported: [kind === "google" ? "public" : "pairwise"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["S256"],
        });
      }
      if (request.url === profile.keys) {
        const { kty, n, e } = await crypto.subtle.exportKey("jwk", key.publicKey);
        const issuer = kind === "microsoft" ? { issuer: keyIssuer ?? profile.issuer } : {};
        return json({ keys: [{ kty, n, e, kid, use: "sig", alg: "RS256", ...issuer }] });
      }
      const form = new URLSearchParams(request.body);
      const grant = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      if (grant?.tamper.status) return json({ error: "server_error" }, grant.tamper.status);
      if (form.get("client_id") !== client.id || form.get("client_secret") !== client.secret)
        return json({ error: "invalid_client" }, 401);
      const challenge = createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url");
      const matches =
        grant &&
        form.get("grant_type") === "authorization_code" &&
        form.get("redirect_uri") === grant.query.get("redirect_uri") &&
        challenge === grant.query.get("code_challenge");
      if (!matches) return json({ error: "invalid_grant" }, 400);
      return json({
        access_token: randomUUID(),
        token_type: "Bearer",
        expires_in: 3599,
        id_token: await idToken(grant),
      });
    },
  };
}
