// The addresses of the screens. An address never holds a search term, a title or a name (LAUNCH-01).
export const BUCKETS = [
  "needs_attention",
  "overdue",
  "due_today",
  "waiting_on_others",
  "approval_needed",
  "active_reminders",
  "agenda_today",
  "pending_writeback",
  "processing_failures",
  "open_undated",
] as const;
export type Bucket = (typeof BUCKETS)[number];
export const LATER = ["knowledge", "health", "inbox", "search", "connect"] as const;
export type Later = (typeof LATER)[number];
const REASONS = ["disconnected", "moved", "no_permission", "not_found", "unauthenticated"];

export type Route =
  | { screen: "today" | "sources" | "menu" | "notFound" }
  | { screen: "attention"; bucket: Bucket }
  | { screen: "item"; id: string; evidence: boolean }
  | { screen: "original"; reason: string }
  | { screen: "later"; area: Later };

export function parseRoute({ pathname, searchParams }: URL): Route {
  const item = /^\/item\/([A-Za-z0-9_.:~-]{1,200})(\/evidence)?$/.exec(pathname);
  if (item?.[1]) return { screen: "item", id: item[1], evidence: item[2] !== undefined };
  const name = pathname.slice(1);
  switch (name) {
    case "":
    case "home":
      return { screen: "today" };
    case "sources":
    case "menu":
      return { screen: name };
    case "agenda":
      return { screen: "attention", bucket: "agenda_today" };
    case "attention": {
      const bucket = BUCKETS.find((known) => known === (searchParams.get("bucket") ?? "needs_attention"));
      return bucket ? { screen: "attention", bucket } : { screen: "notFound" };
    }
    case "original": {
      const reason = searchParams.get("reason") ?? "";
      return { screen: "original", reason: REASONS.includes(reason) ? reason : "unavailable" };
    }
  }
  const area = LATER.find((known) => known === name);
  return area ? { screen: "later", area } : { screen: "notFound" };
}

export function attentionPath(bucket: Bucket): string {
  if (bucket === "needs_attention") return "/attention";
  return bucket === "agenda_today" ? "/agenda" : `/attention?bucket=${bucket}`;
}
export const itemPath = (id: string, evidence = false): string => `/item/${id}${evidence ? "/evidence" : ""}`;
export const originalAddress = (evidence: string): string => `/api/v1/evidence/${evidence}/open`;
