// The address of the screen, its place in the history of the browser, and the scroll position of each place.
import { useSyncExternalStore } from "react";
import { BUCKETS, type Bucket } from "./route.ts";

/** `from` is the list that a record was opened from: it gives "2 of 5" and the way to the next one. */
type Place = { key: string; from: Bucket | null; inside: boolean };
const placeOf = (state: unknown): Place => {
  const { key, from, inside } = (state ?? {}) as Partial<Record<keyof Place, unknown>>;
  return {
    key: typeof key === "string" ? key : "first",
    from: BUCKETS.find((bucket) => bucket === from) ?? null,
    inside: inside === true,
  };
};

const positions = new Map<string, number>();
const listeners = new Set<() => void>();
let current = { href: location.href, place: placeOf(history.state) };
history.scrollRestoration = "manual";

const announce = () => {
  current = { href: location.href, place: placeOf(history.state) };
  for (const listener of listeners) listener();
};
addEventListener("popstate", () => {
  positions.set(current.place.key, scrollY);
  announce();
});

type Options = { replace?: boolean; from?: Bucket | null };
export function navigate(path: string, { replace = false, from = null }: Options = {}): void {
  positions.set(current.place.key, scrollY);
  const inside = replace ? current.place.inside : true;
  const place: Place = { key: crypto.randomUUID(), from, inside };
  if (replace) history.replaceState(place, "", path);
  else history.pushState(place, "", path);
  announce();
}
/** One step back inside Aidar, or to Today when the page was opened from outside. */
export function goBack(otherwise = "/", from: Bucket | null = null): void {
  if (current.place.inside) history.back();
  else navigate(otherwise, { replace: true, from });
}
export const scrollOf = (key: string): number => positions.get(key) ?? 0;
export const forgetPositions = (): void => positions.clear();

export const usePlace = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
