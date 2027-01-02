// What the service says about an account that is not on its access list (ACS 02). The number of the account stands behind
// the # of the address, which no server receives. A prepared link could put the number of a stranger there, so the
// service also leaves a random text in a cookie, and only a number that carries the same text is shown (N216).
export type ProviderName = "google" | "microsoft";
export type Refused = { provider: ProviderName; entry: string };

const COOKIE = "__Host-aidar_refused";
const SUBJECT = "[A-Za-z0-9_-]{1,255}";
const ENTRY: Record<ProviderName, RegExp> = {
  google: new RegExp(`^google:${SUBJECT}$`),
  microsoft: new RegExp(`^microsoft:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}:${SUBJECT}$`),
};
export const providerIn = (params: URLSearchParams): ProviderName =>
  params.get("provider") === "microsoft" ? "microsoft" : "google";
export const isRefusal = (params: URLSearchParams): boolean => params.get("sign_in") === "not_listed";

export function refusalIn({ searchParams, hash }: URL, cookies: string): Refused | null {
  if (!isRefusal(searchParams)) return null;
  const provider = providerIn(searchParams);
  const [entry = "", text, ...more] = hash.slice(1).split(".");
  const marks = cookies.split(/; */).filter((pair) => pair.startsWith(`${COOKIE}=`));
  const own = text && more.length === 0 && marks.length === 1 && marks[0] === `${COOKIE}=${text}`;
  return own && ENTRY[provider].test(entry) ? { provider, entry } : null;
}

/**
 * Reads the number once. After it neither the address bar, nor Back and reload in this tab, nor a cookie holds anything
 * of it. The list of visited pages that the browser keeps by itself may still hold the address (F05-2).
 */
export function takeRefusal(): Refused | null {
  const address = new URL(location.href);
  const refused = refusalIn(address, document.cookie);
  // biome-ignore lint/suspicious/noDocumentCookie: the cookie store of the browser is not in every Safari in use
  document.cookie = `${COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
  if (isRefusal(address.searchParams)) history.replaceState(history.state, "", address.pathname + address.search);
  return refused;
}
