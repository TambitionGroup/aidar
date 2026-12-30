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
  | { screen: "brief" | "wiki"; id: string }
  | { screen: "claims"; by: "event" | "claim"; id: string }
  | { screen: "history"; id: string; predicate: string; on: string | null; known: string | null }
  | { screen: "original"; reason: string }
  | { screen: "later"; area: Later };

const ID = "([A-Za-z0-9_.:~-]{1,200})";
const BRIEF = new RegExp(`^/meeting/${ID}(/claims)?$`);
const CLAIM = new RegExp(`^/claim/${ID}$`);
const WIKI = new RegExp(`^/wiki/${ID}(?:/history/([a-z_]{1,64}))?$`);
const dayIn = (value: string | null): string | null =>
  value && /^\d{4}-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00Z`).toJSON()?.startsWith(value) ? value : null;

export function parseRoute({ pathname, searchParams }: URL): Route {
  const item = /^\/item\/([A-Za-z0-9_.:~-]{1,200})(\/evidence)?$/.exec(pathname);
  if (item?.[1]) return { screen: "item", id: item[1], evidence: item[2] !== undefined };
  const meeting = BRIEF.exec(pathname);
  if (meeting?.[1])
    return meeting[2] ? { screen: "claims", by: "event", id: meeting[1] } : { screen: "brief", id: meeting[1] };
  const claim = CLAIM.exec(pathname);
  if (claim?.[1]) return { screen: "claims", by: "claim", id: claim[1] };
  const [, page, predicate] = WIKI.exec(pathname) ?? [];
  if (page && !predicate) return { screen: "wiki", id: page };
  if (page && predicate) {
    const [on, known] = [dayIn(searchParams.get("on")), dayIn(searchParams.get("known"))];
    return { screen: "history", id: page, predicate, on, known };
  }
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
export const briefPath = (event: string): string => `/meeting/${event}`;
/** The claims of a meeting, or of the note that holds one claim. */
export const reviewPath = (by: "event" | "claim", id: string): string =>
  by === "event" ? `/meeting/${id}/claims` : `/claim/${id}`;
export const wikiPath = (entity: string): string => `/wiki/${entity}`;
type Fact = { entity_id: string; predicate: string };
export function historyPath({ entity_id, predicate }: Fact, on?: string | null, known?: string | null): string {
  const days = new URLSearchParams({ ...(on && { on }), ...(known && { known }) }).toString();
  return `/wiki/${entity_id}/history/${predicate}${days && `?${days}`}`;
}
