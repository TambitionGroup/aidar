// Who asks for access, and who receives the answer (API contract 06, "The page that allows a client"). Pure rules: no
// request leaves from here, and nothing is trusted because of what a client says about itself.
import type { IdentifiedBy } from "@aidar/contracts";

export type Client = {
  id: string;
  name: string;
  /** Shown beside the name. Null for a client that registered itself. */
  address: string | null;
  identifiedBy: IdentifiedBy;
  redirectUris: string[];
};

const MAX_ADDRESS = 500;
const MAX_SHOWN = 80;
/** What the origin of an address may take of it, so that a shortened address still shows its domain as a whole. */
const MAX_ORIGIN = MAX_SHOWN - "/…".length;

/** Only what the parser reads as it is written. It would mend a backslash, a missing slash or a line break in silence. */
function parseAddress(text: unknown): URL | null {
  if (typeof text !== "string" || text.length > MAX_ADDRESS || !/^https?:\/\/[^/?#@\\]+([/?]|$)/i.test(text))
    return null;
  return /^[\x21-\x7e]+$/.test(text) && !/[\\#]/.test(text) && URL.canParse(text) ? new URL(text) : null;
}

/** https, or http on the device itself, where a program has no certificate (RFC 8252, 7.3). No scheme of its own,
 *  because several programs on one device can register the same one (RFC 8252, 8.1). */
export function isRedirectAddress(text: unknown): text is string {
  const url = parseAddress(text);
  return url?.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url?.hostname ?? "");
}

const isIpv4 = (host: string) => /^\d+(\.\d+){3}$/.test(host);
/** The host in the form that is compared: lower case, no final dot, an IPv4 address inside an IPv6 one taken out. */
function plainHost({ hostname }: URL): string {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const inside = /^\[::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(host);
  if (!inside) return host;
  const [high, low] = [Number.parseInt(inside[1] as string, 16), Number.parseInt(inside[2] as string, 16)];
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

export type Receiver = { host: string; only_this_device: boolean };
/** Where the answer goes, for an address that isRedirectAddress has accepted. */
export function receiverOf(address: string): Receiver {
  const url = new URL(address);
  const host = plainHost(url);
  const device =
    /(^|\.)localhost$/.test(host) || (isIpv4(host) && /^(127|0)\./.test(host)) || ["[::1]", "[::]"].includes(host);
  return { host: url.host, only_this_device: device };
}

/** What Aidar checked. The mark speaks of the address only, never of the name or of good faith. */
export const identityOf = (identified_by: IdentifiedBy, onlyThisDevice: boolean) => {
  const address_checked = identified_by !== "self_registered";
  const mark = onlyThisDevice ? "device_only" : address_checked ? "verified" : "not_checked";
  return { identified_by, name_checked: identified_by === "registered", address_checked, mark } as const;
};
/** Any program on the device, and whoever registers itself, can use the name of another client. */
export const carriesOver = (identifiedBy: IdentifiedBy, onlyThisDevice: boolean): boolean =>
  identifiedBy !== "self_registered" && !onlyThisDevice;

/** An address that Aidar may read a metadata document from: a public name, the usual port, and never Aidar itself. */
export function isDocumentAddress(text: string, origin: string): boolean {
  const url = parseAddress(text);
  if (url?.protocol !== "https:" || url.href !== text || url.port !== "" || url.pathname === "/") return false;
  const host = plainHost(url);
  const named = host.includes(".") && !host.startsWith("[") && !isIpv4(host) && !host.endsWith(".localhost");
  return named && url.origin.length <= MAX_ORIGIN && host !== plainHost(new URL(origin));
}

const shorten = (text: string) => {
  const characters = [...text];
  return characters.length > MAX_SHOWN ? `${characters.slice(0, MAX_SHOWN - 1).join("")}…` : text;
};
/** One line without control, format or direction characters. */
const plainText = (text: string) =>
  shorten(
    text
      .replace(/\s+/g, " ")
      .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
      .trim(),
  );

/** The client that a metadata document describes, or null. Its logo and everything else in it is left unread. */
export function parseDocument(text: string, id: string): Client | null {
  let document: { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown } | null;
  try {
    document = JSON.parse(text);
  } catch {
    return null;
  }
  const { client_id, client_name, redirect_uris } = document ?? {};
  if (client_id !== id || typeof client_name !== "string" || !Array.isArray(redirect_uris)) return null;
  const name = plainText(client_name);
  if (!name) return null;
  const redirectUris = redirect_uris.filter(isRedirectAddress);
  return { id, name, address: shorten(id), identifiedBy: "metadata_document", redirectUris };
}
