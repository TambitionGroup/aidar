// Asks the provider where a chosen folder lies, before the database weighs the choice (Data Design section 08, rule 8).
// Only the folder and the ones above it are asked for, never a listing, and never a folder that the choice excludes.
import { DriveError, type DriveReader, openDrive } from "@aidar/worker";
import type { App } from "./config.ts";
import { Refusal } from "./http.ts";
import type { Found, Look } from "./operations.ts";

/** Workers Free allows 50 outgoing requests for one invocation. The two calls to the database are among them. A folder
 *  with a longer way up would be stopped by its first sweep. */
const LIMITS = { reads: 40, steps: 20 };

/** What the provider says about a folder that is there but cannot be selected, for the folder itself and for one above. */
const REFUSED: Record<string, [own: string, above: string]> = {
  missing: ["not_found", "incomplete_ancestry"],
  not_readable: ["not_found", "incomplete_ancestry"],
  shortcut: ["shortcut", "incomplete_ancestry"],
  shared_drive: ["shared_drive", "shared_drive"],
};

class NoReadLeft extends Error {}

export async function findFolders(app: App, { provider, connection_id, folders, denied }: Look): Promise<Found[]> {
  const places = new Map<string, Promise<{ parent: string | null; special: string | null }>>();
  let left = LIMITS.reads;
  const read = (reader: DriveReader, ref: string) => {
    const before = places.get(ref);
    if (before) return before;
    if (left === 0) throw new NoReadLeft();
    left -= 1;
    const place = reader.readFolder(ref);
    places.set(ref, place);
    return place;
  };

  const found: Found[] = [];
  for (const { root_ref, drive_ref, new: chosen, known } of folders) {
    const chain: string[] = [];
    const isDenied = (ref: string) => denied.some((x) => x.drive_ref === drive_ref && x.target_ref === ref);
    let failure: string | null = null;
    try {
      const reader = openDrive(app.drive, { provider, connection_id });
      for (let ref = root_ref; !isDenied(ref); ) {
        const { parent, special } = await read(reader, ref);
        if (ref === root_ref && special) failure = "unknown_location";
        else if (parent === null || parent === root_ref || chain.includes(parent)) failure = "incomplete_ancestry";
        else if (parent !== drive_ref && chain.length + 1 === LIMITS.steps) failure = "incomplete_ancestry";
        if (failure || parent === null || parent === drive_ref) break;
        chain.push(parent);
        ref = parent;
      }
      // Nobody has reached the root of this drive before, so what the caller calls the root has to be one.
      if (!failure && !known && !chain.some(isDenied) && (await read(reader, drive_ref)).parent !== null)
        failure = "incomplete_ancestry";
    } catch (error) {
      const refused = error instanceof DriveError ? REFUSED[error.reason]?.[chain.length === 0 ? 0 : 1] : undefined;
      if (error instanceof NoReadLeft) failure = "not_checked";
      else if (refused) failure = refused;
      else if (!(error instanceof DriveError)) throw error;
      else if (chosen) throw new Refusal("UNAVAILABLE");
      // A folder that stands already stays as it is. An outage never keeps the person from an exclusion.
      else failure = "not_checked";
    }
    found.push({ root_ref, drive_ref, chain, failure });
  }
  return found;
}

/** Weighs a choice, and once more with the places of its new folders when the database asks for them. */
export async function withPlaces<Result extends object>(
  app: App,
  weigh: (found?: Found[]) => Promise<Result | Look>,
): Promise<Exclude<Result, Look>> {
  const isLook = (result: Result | Look): result is Look => "outcome" in result && result.outcome === "look";
  let result = await weigh();
  if (isLook(result)) result = await weigh(await findFolders(app, result));
  // Somebody changed the source in between, in a way that asks for more. The person tries again.
  if (isLook(result)) throw new Refusal("UNAVAILABLE");
  return result as Exclude<Result, Look>;
}
