// One hourly sweep: claims due folders, reads their pages outside any transaction and stores each page together with its
// continuation (TA EDGE-03, JOB-08). A sweep that is skipped or cut off changes the freshness only. Before a folder is
// listed its way up to the root of the drive is verified once in the run, and nothing in an excluded folder is asked for
// (Data Design section 08, Folders, exclusions and what a sweep may read).
import { DriveError, type DriveFolder, type DriveReader } from "./drive.ts";
import type { Lease, PageArgs, Recorded, StopArgs, Sweep } from "./operations.ts";

export type SweepCalls = {
  claim(limit: number): Promise<Lease[]>;
  begin(job: Lease): Promise<Sweep>;
  /** The reader of the account of this folder. Each of its calls is one request. */
  open(sweep: Scan): DriveReader;
  record(job: Lease, page: PageArgs): Promise<Recorded>;
  /** Ends the reading of the folder until a person has looked at it. */
  stop(job: Lease, args: StopArgs): Promise<void>;
  /** Gives the job back. Without an error the next hour goes on at the stored position. Untouched: before the others. */
  pause(job: Lease, error: string | null, untouched?: boolean): Promise<void>;
};
export type SweepReport = Record<"jobs" | "complete" | "paused" | "stopped" | "failed" | "registered", number>;
type Scan = Sweep & { outcome: "scan" };

/** Workers Free allows 50 outgoing requests for one invocation (EDGE-07). A database transaction is one of them. */
export const LIMITS = { requests: 40, jobs: 9, steps: 20 };
const BEGIN = 5; // begin, one step of the way up, a page, record, and the request that hands the job back
const NEXT_PAGE = 2; // a page, record
const HAND_BACK = 1;

/** What went wrong, as a word that holds no value of a person. */
const errorOf = (error: unknown): string =>
  error instanceof DriveError ? error.reason : `not_stored:${(error as { kind?: string } | null)?.kind ?? "error"}`;

class NoRequestLeft extends Error {}
class Stop extends Error {
  readonly args: StopArgs;
  constructor(args: StopArgs) {
    super(args.reason);
    this.args = args;
  }
}
const unverified = () => new Stop({ reason: "incomplete_ancestry" });

type Read = (ref: string) => Promise<DriveFolder>;
/** A folder that is gone, or that lies where this sweep must not read. */
const isGone = (error: unknown) =>
  error instanceof DriveError && ["missing", "not_readable", "shortcut", "shared_drive"].includes(error.reason);

/** The folders from the selected one up to the root of its drive. */
async function wayUp({ root_item_ref, drive_ref, denied, allowed }: Scan, read: Read): Promise<string[]> {
  const path: string[] = [];
  for (let ref: string | null = root_item_ref; ref !== drive_ref; ) {
    if (ref === null || path.includes(ref)) throw unverified();
    path.push(ref);
    if (denied.includes(ref)) throw new Stop({ reason: "excluded", path });
    if (path.length > LIMITS.steps) throw unverified();
    const folder: DriveFolder = await read(ref).catch((error) => {
      // The provider answered that the selected folder itself is deleted or in the trash. That ends its files too.
      if (ref === root_item_ref && error instanceof DriveError && error.reason === "missing")
        throw new Stop({ reason: "root_gone" });
      throw isGone(error) ? unverified() : error;
    });
    if (ref === root_item_ref && folder.special && !allowed.includes(ref))
      throw new Stop({ reason: "unknown_location", location: ref });
    ref = folder.parent;
  }
  return [...path, drive_ref];
}

/** The folders from one that waited up to the selected one, or why this sweep has nothing to read there any more. */
async function wayIn(from: string, scan: Scan, read: Read): Promise<string[] | "gone" | "left"> {
  const path: string[] = [];
  for (let ref: string | null = from; ref !== scan.root_item_ref; ) {
    if (ref === null || ref === scan.drive_ref || scan.denied.includes(ref) || path.includes(ref)) return "gone";
    if (scan.selected.includes(ref)) return "left"; // the sweep of that folder reads it
    if (path.length === LIMITS.steps * 2) return "gone";
    path.push(ref);
    try {
      ref = (await read(ref)).parent;
    } catch (error) {
      if (isGone(error)) return "gone";
      throw error;
    }
  }
  return path;
}

export async function sweep(calls: SweepCalls): Promise<SweepReport> {
  const report: SweepReport = { jobs: 0, complete: 0, paused: 0, stopped: 0, failed: 0, registered: 0 };
  let left = LIMITS.requests - 1;
  const jobs = await calls.claim(LIMITS.jobs);
  report.jobs = jobs.length;
  const known = new Map<string, DriveFolder>(); // what the provider said in this run about the place of a folder

  for (const [index, job] of jobs.entries()) {
    const waiting = jobs.length - index - 1;
    let stored = false;
    /** Takes requests, and leaves enough to hand back this job and the others, or to begin those once this one moved on. */
    const spend = (count: number) => {
      if (left - count < HAND_BACK + waiting * (stored ? BEGIN : HAND_BACK)) throw new NoRequestLeft();
      left -= count;
    };
    try {
      if (left < BEGIN + waiting * HAND_BACK) throw new NoRequestLeft();
      left -= 1;
      const scan = await calls.begin(job);
      if (scan.outcome !== "scan") continue;
      const reader = calls.open(scan);
      const keyOf = (ref: string) => JSON.stringify([scan.connection_id, scan.drive_ref, ref]);
      const read: Read = async (ref) => {
        const before = known.get(keyOf(ref));
        if (before) return before;
        spend(1);
        const folder = await reader.readFolder(ref);
        known.set(keyOf(ref), folder);
        return folder;
      };
      const above = await wayUp(scan, read);

      for (let { folder, cursor }: { folder: string; cursor: string | null } = scan; ; ) {
        const inside = await wayIn(folder, scan, read);
        let args: PageArgs;
        if (typeof inside === "string") {
          spend(1);
          args = { folder, cursor, ...(inside === "gone" ? { gone: true } : { left: true }) };
        } else {
          spend(NEXT_PAGE);
          const page = await reader.readPage(folder, cursor);
          const open = page.folders.filter(({ ref }) => !scan.denied.includes(ref));
          const unknown = open.find(
            ({ ref, special }) => special && !scan.allowed.includes(ref) && !scan.selected.includes(ref),
          );
          if (unknown) {
            left += 1; // the page is not stored
            throw new Stop({ reason: "unknown_location", location: unknown.ref });
          }
          for (const { ref, special } of open) known.set(keyOf(ref), { parent: folder, special });
          args = {
            ...{ folder, cursor, path: [...inside, ...above], next: page.next },
            items: page.items.filter(({ ref }) => !scan.denied.includes(ref)),
            folders: open.map(({ ref }) => ref),
          };
        }
        const recorded = await calls.record(job, args);
        if ("registered" in recorded) report.registered += recorded.registered;
        if (recorded.outcome === "continue") {
          stored = true;
          ({ folder, cursor } = recorded);
          continue;
        }
        if (recorded.outcome === "complete") report.complete += 1;
        // The database knows the scope better than this run. The next hour starts with the scope of then.
        if (recorded.outcome === "out_of_scope") throw new DriveError("out_of_scope");
        break;
      }
    } catch (error) {
      left -= HAND_BACK;
      const noRequest = error instanceof NoRequestLeft;
      // A folder that has a whole run for itself and still cannot be verified would come back like this for ever.
      const stop = error instanceof Stop ? error : noRequest && index === 0 && !stored ? unverified() : null;
      // The lease may be lost or the database may be away. Then the lease ends by itself and a later sweep takes over.
      if (stop) {
        report.stopped += 1;
        await calls.stop(job, stop.args).catch(() => {});
      } else {
        report[noRequest ? "paused" : "failed"] += 1;
        await calls.pause(job, noRequest ? null : errorOf(error), noRequest && !stored).catch(() => {});
      }
    }
  }
  return report;
}
