// The addresses of the screens. An address never holds a search term, a title or a name (LAUNCH-01).
import { SERVICE_ICONS, SURFACES, type SurfaceName } from "./surfaces.ts";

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
export const ACTIVITY_GROUPS = ["runs", "exceptions", "receipts", "audit"] as const;
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];
export const TASK_GROUPS = ["all", "due_30", "overdue", "waiting", "closed"] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];
/** The files of the Inbox: what waits, and what ended in the last seven days. */
export const INBOX_GROUPS = ["open", "recent"] as const;
export type InboxGroup = (typeof INBOX_GROUPS)[number];
/** What the list of proposals shows. said: what a person said in an AI client, a part of what waits. */
export const PROPOSAL_GROUPS = ["waiting", "said", "failed", "closed"] as const;
export type ProposalGroup = (typeof PROPOSAL_GROUPS)[number];
/** The kinds of an entry of the Daily Log (LOG-02). */
export const LOG_KINDS = ["event", "decision", "review", "case", "experience"] as const;
export type LogKind = (typeof LOG_KINDS)[number];
/** The kinds of a record that a person entered or stated, and that has a page of its own (UX 14.1). */
export const ENTERED_KINDS = [
  ...(["expense", "odometer", "points_balance", "membership", "contact"] as const),
  ...(["contract", "invoice", "vehicle", "trip_purpose"] as const),
] as const;
export type EnteredKind = (typeof ENTERED_KINDS)[number];
/** An entry of the log has its own page, which leads to the one that corrects or withdraws it. */
export const CHANGED_KINDS = ["event", ...ENTERED_KINDS] as const;
export type ChangedKind = (typeof CHANGED_KINDS)[number];
const isChanged = (kind: string): kind is ChangedKind => CHANGED_KINDS.some((known) => known === kind);
export const hasEnteredPage = (kind: string): kind is EnteredKind => ENTERED_KINDS.some((known) => known === kind);
export const enteredPath = (kind: ChangedKind, id: string): string => `/record/${kind}/${encodeURIComponent(id)}`;
export type Hub = "knowledge" | "health";
const ALONE = ["search"] as const; // on no list: a field
export type Later = SurfaceName | (typeof ALONE)[number];
const REASONS = ["disconnected", "moved", "no_permission", "not_found", "unauthenticated"];

export type Route =
  | { screen: "today" | "sources" | "menu" | "settings" | "signInEnds" | "notFound" }
  | { screen: "mailRead" | "mailSetup" | "atOnce" }
  | { screen: "attention"; bucket: Bucket }
  | { screen: "agenda"; days: AgendaDays }
  | { screen: "activity"; group: ActivityGroup; until: string | null }
  | { screen: "inbox"; group: InboxGroup }
  | { screen: "file"; id: string }
  | { screen: "tasks"; group: TaskGroup }
  | { screen: "task"; id: string }
  | { screen: "record"; kind: ChangedKind; id: string }
  | { screen: "proposals"; group: ProposalGroup }
  | { screen: "proposal"; id: string }
  | { screen: "log"; date: string | null; kind: LogKind | null }
  | { screen: "item"; id: string; evidence: boolean }
  | { screen: "brief" | "wiki"; id: string }
  | { screen: "claims"; by: "event" | "claim"; id: string }
  | { screen: "history"; id: string; predicate: string; on: string | null; known: string | null }
  | { screen: "original"; reason: string }
  | { screen: "hub"; hub: Hub }
  | { screen: "connect"; request: string | null }
  | { screen: "service"; number: number }
  | { screen: "later"; surface: Later };

export const SIGN_IN_ENDS = "/sign-in-ends";
export const MAIL_READ = "/sources/mail-read";
export const MAIL_SETUP = "/sources/mail-setup";
/** So many days of the agenda are open at a time. */
export const AGENDA_DAYS = [1, 7, 30] as const;
export type AgendaDays = (typeof AGENDA_DAYS)[number];
/** What counts at once (UX 21.11). */
export const AT_ONCE = "/sources/at-once";
const ID = "([A-Za-z0-9_.:~-]{1,200})";
const BRIEF = new RegExp(`^/meeting/${ID}(/claims)?$`);
const CLAIM = new RegExp(`^/claim/${ID}$`);
const FILE = new RegExp(`^/inbox/${ID}$`);
const TASK = new RegExp(`^/tasks/${ID}$`);
const RECORD = new RegExp(`^/record/([a-z_]{1,64})/${ID}$`);
const PROPOSAL = new RegExp(`^/proposals/${ID}$`);
const SERVICE = /^\/service\/([1-9]\d?)$/;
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
  const file = FILE.exec(pathname);
  if (file?.[1]) return { screen: "file", id: file[1] };
  const task = TASK.exec(pathname);
  if (task?.[1]) return { screen: "task", id: task[1] };
  const [, kind, entered] = RECORD.exec(pathname) ?? [];
  if (kind && entered) return isChanged(kind) ? { screen: "record", kind, id: entered } : { screen: "notFound" };
  const proposal = PROPOSAL.exec(pathname);
  if (proposal?.[1]) return { screen: "proposal", id: proposal[1] };
  const [, page, predicate] = WIKI.exec(pathname) ?? [];
  if (page && !predicate) return { screen: "wiki", id: page };
  if (page && predicate) {
    const [on, known] = [dayIn(searchParams.get("on")), dayIn(searchParams.get("known"))];
    return { screen: "history", id: page, predicate, on, known };
  }
  const service = Number(SERVICE.exec(pathname)?.[1]);
  if (service) return service <= SERVICE_ICONS.length ? { screen: "service", number: service } : { screen: "notFound" };
  const name = pathname.slice(1);
  switch (name) {
    case "":
    case "home":
      return { screen: "today" };
    case "inbox":
      return { screen: "inbox", group: INBOX_GROUPS.find((known) => known === searchParams.get("group")) ?? "open" };
    case "sources":
    case "menu":
    case "settings":
      return { screen: name };
    case "knowledge":
    case "health":
      return { screen: "hub", hub: name };
    case SIGN_IN_ENDS.slice(1):
      return { screen: "signInEnds" };
    case MAIL_READ.slice(1):
      return { screen: "mailRead" };
    case MAIL_SETUP.slice(1):
      return { screen: "mailSetup" };
    case AT_ONCE.slice(1):
      return { screen: "atOnce" };
    case "connect": {
      // Opened by an AI client. Null: the service has refused the request and sends nobody back.
      const request = searchParams.has("problem") ? null : searchParams.get("request");
      return { screen: "connect", request: request || null };
    }
    case "agenda":
      return { screen: "agenda", days: AGENDA_DAYS.find((known) => `${known}` === searchParams.get("days")) ?? 1 };
    case "attention": {
      const bucket = BUCKETS.find((known) => known === (searchParams.get("bucket") ?? "needs_attention"));
      return bucket ? { screen: "attention", bucket } : { screen: "notFound" };
    }
    case "activity": {
      const group = ACTIVITY_GROUPS.find((known) => known === searchParams.get("group")) ?? "runs";
      return { screen: "activity", group, until: group === "runs" ? dayIn(searchParams.get("until")) : null };
    }
    case "tasks":
      return { screen: "tasks", group: TASK_GROUPS.find((known) => known === searchParams.get("group")) ?? "all" };
    case "proposals": {
      const group = PROPOSAL_GROUPS.find((known) => known === searchParams.get("group")) ?? "waiting";
      return { screen: "proposals", group };
    }
    case "log": {
      const kind = LOG_KINDS.find((known) => known === searchParams.get("kind")) ?? null;
      return { screen: "log", date: dayIn(searchParams.get("date")), kind };
    }
    case "original": {
      const reason = searchParams.get("reason") ?? "";
      return { screen: "original", reason: REASONS.includes(reason) ? reason : "unavailable" };
    }
  }
  const surface = (Object.keys(SURFACES) as SurfaceName[]).find((known) => SURFACES[known].path === pathname);
  const later = surface ?? ALONE.find((known) => known === name);
  return later ? { screen: "later", surface: later } : { screen: "notFound" };
}

export function attentionPath(bucket: Bucket): string {
  return bucket === "needs_attention" ? "/attention" : `/attention?bucket=${bucket}`;
}
export const agendaPath = (days: AgendaDays = 1): string => `/agenda${days === 1 ? "" : `?days=${days}`}`;
export function activityPath(group: ActivityGroup = "runs", until: string | null = null): string {
  const words = new URLSearchParams({ ...(group !== "runs" && { group }), ...(until && { until }) }).toString();
  return `/activity${words && `?${words}`}`;
}
export function logPath(date: string | null = null, kind: LogKind | null = null): string {
  const words = new URLSearchParams({ ...(date && { date }), ...(kind && { kind }) }).toString();
  return `/log${words && `?${words}`}`;
}
export const tasksPath = (group: TaskGroup = "all"): string => `/tasks${group === "all" ? "" : `?group=${group}`}`;
export const inboxPath = (group: InboxGroup = "open"): string => `/inbox${group === "open" ? "" : `?group=${group}`}`;
export const filePath = (id: string): string => `/inbox/${id}`;
export const taskPath = (id: string): string => `/tasks/${id}`;
export const proposalsPath = (group: ProposalGroup = "waiting"): string =>
  `/proposals${group === "waiting" ? "" : `?group=${group}`}`;
export const proposalPath = (id: string): string => `/proposals/${id}`;
export const servicePath = (number: number): string => `/service/${number}`;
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
