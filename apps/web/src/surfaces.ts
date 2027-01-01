// The map of Aidar: every surface of the design with its address, and whether it is built. The lists that lead to them
// and the pages that stand in for a later step are drawn from this map, so that no surface can be left out.
import type { IconName } from "./paths.ts";
import type { Bucket } from "./route.ts";

type Surface = {
  path: string;
  icon: IconName;
  built?: true;
  /** A list that is built already and holds a part of what this surface will show. */
  now?: Bucket;
};
const map = <Name extends string>(surfaces: Record<Name, Surface>): Record<Name, Surface> => surfaces;

const entries = map({
  brief: { path: "/brief", icon: "sunrise" },
  log: { path: "/log", icon: "list", built: true },
  sources: { path: "/sources", icon: "cloud", built: true },
  tasks: { path: "/tasks", icon: "calendar", now: "needs_attention" },
  proposals: { path: "/proposals", icon: "swap", now: "approval_needed" },
  monitors: { path: "/monitors", icon: "document" },
  stats: { path: "/stats", icon: "ledger" },
  rules: { path: "/rules", icon: "approval" },
  activity: { path: "/activity", icon: "refresh", built: true },
  settings: { path: "/settings", icon: "people", built: true },
  widget: { path: "/widget", icon: "dot" },
});
const knowledge = map({
  wiki: { path: "/wiki", icon: "book" },
  claims: { path: "/claims", icon: "check" },
  graph: { path: "/graph", icon: "graph" },
});
const health = map({
  results: { path: "/health/results", icon: "document" },
  timeline: { path: "/health/timeline", icon: "stale" },
  visit: { path: "/health/visit", icon: "calendar" },
  profile: { path: "/health/profile", icon: "people" },
  medicines: { path: "/health/medicines", icon: "pill" },
  due: { path: "/health/due", icon: "clock" },
  review: { path: "/health/review", icon: "approval" },
  card: { path: "/health/card", icon: "card" },
  summaries: { path: "/health/summaries", icon: "ledger" },
  intake: { path: "/health/intake", icon: "inbox" },
  sync: { path: "/health/sync", icon: "refresh" },
  family: { path: "/health/family", icon: "graph" },
  expenses: { path: "/health/expenses", icon: "coins" },
});
export type EntryName = keyof typeof entries;
export type KnowledgeName = keyof typeof knowledge;
export type HealthName = keyof typeof health;
export type SurfaceName = EntryName | KnowledgeName | HealthName;
export const SURFACES: Record<SurfaceName, Surface> = { ...entries, ...knowledge, ...health };
const names = <Name extends string>(surfaces: Record<Name, Surface>) => Object.keys(surfaces) as Name[];
export const ENTRIES = names(entries);
export const KNOWLEDGE = names(knowledge);
export const HEALTH = names(health);

/** The drawings of the services SVC-01 to SVC-13, in their order. */
export const SERVICE_ICONS: IconName[] = [
  ...(["sunrise", "plane", "card", "home", "heart", "car", "bag"] as const),
  ...(["bolt", "gov", "school", "coins", "ledger", "cloud"] as const),
];
