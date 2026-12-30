// When Today asks the service again (UX 03.5). A hidden page asks nothing, so that the database can sleep.
const EVERY = 60_000;
const EVERY_WHEN_IDLE = 300_000;
const IDLE_AFTER = 600_000;

export type Watch = { visible: boolean; checkedAt: number; interactedAt: number; validUntil: number | null };

/** The time of the next check in the clock of the device, or null while the page is hidden. */
export function nextCheck({ visible, checkedAt, interactedAt, validUntil }: Watch, now: number): number | null {
  if (!visible) return null;
  const regular = checkedAt + (now - interactedAt >= IDLE_AFTER ? EVERY_WHEN_IDLE : EVERY);
  return validUntil !== null && validUntil > checkedAt ? Math.min(regular, validUntil) : regular;
}
