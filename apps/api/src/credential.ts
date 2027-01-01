// Credentials issued by Aidar (API contract 02): version, kind, 256 random bits and a tag. The tag is an HMAC keyed by
// a Worker secret and bound to this deployment. A wrong tag, kind or deployment is refused here, before any database
// call. The database receives and keeps only the SHA-256 verifier.
const KIND = { session: "s", access: "a", refresh: "r", code: "c", widget: "w", device: "d" } as const;
export type CredentialKind = keyof typeof KIND;
export type Issued = { text: string; verifier: Uint8Array };

const VERSION = "aidar1";
const FORM = /^(aidar1\.([a-z])\.[A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const toBase64Url = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
export const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
export const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
export const fromHex = (text: string): Uint8Array =>
  Uint8Array.from(text.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
export const sha256 = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
export const randomText = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

export type Unsealed = { value: unknown; ended: boolean; digest: Uint8Array };

export type Vault = {
  issue(kind: CredentialKind): Promise<Issued>;
  /** The verifier of a credential of exactly this kind, or null. */
  read(kind: CredentialKind, text: string): Promise<Uint8Array | null>;
  /** A value that a browser or a client carries for a short time. It is signed, not secret. */
  seal(purpose: string, value: unknown, seconds: number, now?: number): Promise<string>;
  open(purpose: string, text: string, now?: number): Promise<unknown>;
  /** As open, but it tells a value whose time is over from one that Aidar never signed, which is null. The digest names
   *  the value: it covers what was signed and not the tag, because one tag can be written in more than one way. */
  unseal(purpose: string, text: string, now?: number): Promise<Unsealed | null>;
  /** A secret of a provider, for the database to keep (TA IAM-08). It opens only for the same place and deployment. */
  encrypt(place: string, text: string): Promise<Uint8Array>;
  decrypt(place: string, kept: Uint8Array): Promise<string>;
};
/** The number of the key that encrypts now. It stands beside each kept secret, so that a later key can take over. */
export const ENCRYPTION_KEY_NO = 1;
const NONCE_BYTES = 12;

export async function createVault(secret: string, origin: string): Promise<Vault> {
  const raw = fromBase64Url(secret);
  if (raw.length < 32) throw new Error("the credential key needs 32 bytes");
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const bound = (text: string) => encoder.encode(`${origin}\n${text}`);
  const tag = async (text: string) => toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, bound(text))));
  const matches = (text: string, given: string) => crypto.subtle.verify("HMAC", key, fromBase64Url(given), bound(text));

  // Made once for the life of the Worker. It is another key than the one of the tags, whose texts begin with the origin.
  const seed = await crypto.subtle.sign("HMAC", key, encoder.encode("aidar1 kept secrets, key 1"));
  const keeping = await crypto.subtle.importKey("raw", seed, "AES-GCM", false, ["encrypt", "decrypt"]);
  const cipher = (iv: Uint8Array<ArrayBuffer>, place: string) => ({
    ...{ name: "AES-GCM", iv, additionalData: bound(place) },
  });

  const vault: Vault = {
    async issue(kind) {
      const body = `${VERSION}.${KIND[kind]}.${randomText()}`;
      return { text: `${body}.${await tag(body)}`, verifier: await sha256(body) };
    },
    async read(kind, text) {
      const [, body, letter, given] = FORM.exec(text) ?? [];
      if (!body || !given || letter !== KIND[kind] || !(await matches(body, given))) return null;
      return sha256(body);
    },
    async seal(purpose, value, seconds, now = Date.now()) {
      const body = toBase64Url(encoder.encode(JSON.stringify([now + seconds * 1000, value])));
      return `${body}.${await tag(`seal:${purpose}\n${body}`)}`;
    },
    async open(purpose, text, now) {
      const unsealed = await vault.unseal(purpose, text, now);
      return unsealed && !unsealed.ended ? unsealed.value : null;
    },
    async unseal(purpose, text, now = Date.now()) {
      const [, body, given] = /^([A-Za-z0-9_-]{1,8000})\.([A-Za-z0-9_-]{43})$/.exec(text) ?? [];
      if (!body || !given || !(await matches(`seal:${purpose}\n${body}`, given))) return null;
      const [until, value] = JSON.parse(decoder.decode(fromBase64Url(body))) as [number, unknown];
      return { value, ended: now >= until, digest: await sha256(body) };
    },
    async encrypt(place, text) {
      const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
      const hidden = await crypto.subtle.encrypt(cipher(nonce, place), keeping, encoder.encode(text));
      const kept = new Uint8Array(NONCE_BYTES + hidden.byteLength);
      kept.set(nonce);
      kept.set(new Uint8Array(hidden), NONCE_BYTES);
      return kept;
    },
    async decrypt(place, kept) {
      const nonce = Uint8Array.from(kept.subarray(0, NONCE_BYTES));
      const hidden = Uint8Array.from(kept.subarray(NONCE_BYTES));
      return decoder.decode(await crypto.subtle.decrypt(cipher(nonce, place), keeping, hidden));
    },
  };
  return vault;
}
