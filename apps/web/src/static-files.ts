// What the service worker may answer: the listed files of this build and the shell. Never an answer of the service.
export const SHELL = "/";
const SERVICE = /^\/(?:api|auth|oauth|\.well-known)\/|^\/mcp$/;

type Asked = { method: string; mode: string; url: string };
export function answerFrom(
  { method, mode, url }: Asked,
  origin: string,
  files: string[],
): "store" | "network, then shell" | "leave" {
  const { origin: host, pathname, search } = new URL(url);
  if (method !== "GET" || host !== origin || SERVICE.test(pathname)) return "leave";
  if (mode === "navigate") return "network, then shell";
  return search === "" && files.includes(pathname) ? "store" : "leave";
}
