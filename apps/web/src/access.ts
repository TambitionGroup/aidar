// What an AI client gets (UX 21.8), counted from the switches of the page. The lines of the answer and the answer that is
// sent come from the same result, so that the page never says something else than it sends.
import type { ConnectionDecision, ConnectionOffer } from "./types.ts";

export type OpenOffer = Extract<ConnectionOffer, { state: "open" }>;
type Approval = Omit<Extract<ConnectionDecision, { decision: "approve" }>, "request">;
type Scope = Approval["scopes"][number];
/** One row for each tool scope, in the order of the page. The person's health stands apart. */
export const AREAS = [
  { scope: "aidar.context", key: "context", reads: true, writes: false },
  { scope: "aidar.search", key: "search", reads: true, writes: false },
  { scope: "aidar.events.write", key: "events", reads: false, writes: true },
  { scope: "aidar.intake", key: "intake", reads: true, writes: true },
  { scope: "aidar.effects", key: "effects", reads: true, writes: true },
  { scope: "aidar.brief.write", key: "brief", reads: false, writes: true },
  { scope: "aidar.meetings.write", key: "meetings", reads: false, writes: true },
] as const satisfies { scope: Scope; key: string; reads: boolean; writes: boolean }[];
export type Area = (typeof AREAS)[number];
const [READ, ADD, REVIEW] = ["aidar.health.read", "aidar.health.write", "aidar.review"] as const;

/** What the person switched. An area starts on, everything about health starts off. */
export type Chosen = { off: readonly string[]; health: readonly string[]; review: boolean };
export const NOTHING_CHOSEN: Chosen = { off: [], health: [], review: false };

/** `kept` has no switch. `none` cannot be given here. `blocked` waits for the reading of somebody's health. */
export type Right = "kept" | "on" | "off" | "none";
type Kind = OpenOffer["people"][number]["person"]["kind"];
export type PersonAccess = { id: string; name: string; kind: Kind; read: Right; add: Right };
type Names = ReadonlyMap<string, { name: string; kind: Kind }>;
const given = (right: Right) => right === "kept" || right === "on";

const lastUse = ({ last_used_at, connected_at }: OpenOffer["present"][number]) =>
  Date.parse(last_used_at ?? connected_at);

export function accessOf(offer: OpenOffer, chosen: Chosen, names: Names) {
  const asked = new Set<string>(offer.scopes.map(({ key }) => key));
  // Only an access that Aidar can recognize again is kept. Every other one is shown for information (contract 06, rule 2).
  const [kept = null] = offer.present.filter((one) => one.may_carry_over).sort((a, b) => lastUse(b) - lastUse(a));
  const has = new Set(kept?.scopes);

  const areas = AREAS.filter(({ scope }) => asked.has(scope) || has.has(scope)).map((area) => {
    const { scope } = area;
    if (has.has(scope)) return { ...area, state: "kept" as const };
    if (scope === "aidar.context") return { ...area, state: "always" as const };
    return { ...area, state: chosen.off.includes(scope) ? ("off" as const) : ("on" as const) };
  });

  const right = (id: string, what: "read" | "add", may: boolean): Right => {
    if (kept?.health.find((one) => one.person === id)?.[what]) return "kept";
    if (!may) return "none";
    return chosen.health.includes(`${what} ${id}`) ? "on" : "off";
  };
  const people: PersonAccess[] = offer.people.map(({ person, may_give_read, may_give_add }) => ({
    ...person,
    read: right(person.id, "read", may_give_read),
    add: right(person.id, "add", may_give_add),
  }));
  for (const { person: id } of kept?.health ?? []) {
    if (people.some((one) => one.id === id)) continue;
    const { name = "–", kind = "relative" } = names.get(id) ?? {};
    people.push({ id, name, kind, read: right(id, "read", false), add: right(id, "add", false) });
  }

  const reading = people.some(({ read }) => given(read));
  const review =
    !asked.has(REVIEW) && !has.has(REVIEW)
      ? "none"
      : !reading
        ? "blocked"
        : has.has(REVIEW)
          ? "kept"
          : chosen.review
            ? "on"
            : "off";

  const scopes: Scope[] = areas.filter(({ state }) => state !== "off").map(({ scope }) => scope);
  if (review === "kept" || review === "on") scopes.push(REVIEW);
  const decision: Approval = {
    decision: "approve",
    scopes,
    health: people
      .filter(({ read, add }) => given(read) || given(add))
      .map(({ id, read, add }) => ({ person: id, read: given(read), add: given(add) })),
    ...(kept && { replaces: kept.id }),
  };
  return {
    kept,
    areas,
    people,
    review,
    asks: { read: asked.has(READ), add: asked.has(ADD) },
    /** Whether the client asks for anything that it does not have. */
    added: [...asked].some((scope) => !has.has(scope)) || people.some(({ read, add }) => [read, add].some(isOpen)),
    /** Whether a switch about health is on. The button then says so. */
    health: review === "on" || people.some(({ read, add }) => read === "on" || add === "on"),
    decision,
  };
}
const isOpen = (right: Right) => right === "on" || right === "off";
export type Access = ReturnType<typeof accessOf>;

/** The domain of an address as a whole and what stands behind it. Null when the domain is not whole, or is not one. */
export function addressOf(address: string | null): { domain: string; rest: string } | null {
  const [, domain, rest = ""] = /^https?:\/\/([a-z0-9.:[\]-]+)(\/.*)?$/i.exec(address ?? "") ?? [];
  return domain ? { domain, rest } : null;
}
