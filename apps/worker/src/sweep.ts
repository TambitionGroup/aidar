// One hourly sweep: claims due folders, reads their pages outside any transaction and stores each page together with its
// continuation (TA EDGE-03, JOB-08). A sweep that is skipped or cut off changes the freshness only. Before a folder is
// listed its way up to the root of the drive is verified once in the run, and nothing in an excluded folder is asked for
// (Data Design section 08, Folders, exclusions and what a sweep may read).
import { DriveError, type DriveFolder, type DriveReader } from "./drive.ts";
import type { Answer, Lease, PageArgs, Place, Question, Recorded, StopArgs, Sweep } from "./operations.ts";

export type SweepCalls = {
  claim(limit: number): Promise<Lease[]>;
  begin(job: Lease): Promise<Sweep>;
  /** The reader of the account of this folder. Each of its calls is one request. */
  open(sweep: Scan): DriveReader;
  record(job: Lease, page: PageArgs): Promise<Recorded>;
  /** Stores what the provider said about items that no listing showed. */
  answer(job: Lease, answers: Answer[]): Promise<Recorded>;
  /** The way up of a folder that was stopped is in order again. */
  resume(job: Lease, path: string[]): Promise<void>;
  /** Ends the reading of the folder until its way up is in order again, or a person has answered. */
  stop(job: Lease, args: StopArgs): Promise<void>;
  /** Gives the job back. Without an error the next hour goes on at the stored position. Untouched: before the others. */
  pause(job: Lease, error: string | null, untouched?: boolean): Promise<void>;
};
export type SweepReport = Record<
  "jobs" | "complete" | "paused" | "resumed" | "stopped" | "failed" | "registered",
  number
>;
type Scan = Exclude<Sweep, { outcome: "not_active" }>;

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

/** The folders from one that waited up to the selected one. Null: it is no longer there, and a question follows. */
async function wayIn(from: string, scan: Scan, read: Read): Promise<string[] | null> {
  const path: string[] = [];
  for (let ref: string | null = from; ref !== scan.root_item_ref; ) {
    if (ref === null || ref === scan.drive_ref || path.includes(ref) || path.length === LIMITS.steps * 2) return null;
    if (scan.denied.includes(ref) || scan.selected.includes(ref)) return null;
    path.push(ref);
    try {
      ref = (await read(ref)).parent;
    } catch (error) {
      if (isGone(error)) return null;
      throw error;
    }
  }
  return path;
}

/**
 * The way from an item up to the nearest selected folder. It goes on to the root of the drive when that folder counted as
 * deleted or excluded until now. Null: the item lies nowhere that counts.
 */
async function wayHome(ref: string, parent: string | null, scan: Scan, read: Read): Promise<string[] | null> {
  const path = [ref];
  let home = 0;
  for (let next = parent; next !== scan.drive_ref; ) {
    if (next === null || scan.denied.includes(next) || path.includes(next)) return null;
    path.push(next);
    if (home === 0 && (next === scan.root_item_ref || scan.selected.includes(next))) {
      if (!scan.stopped.includes(next)) return path;
      home = path.length;
    }
    // Twenty folders may lie between an item and the selected one, and twenty steps lead on from there.
    if (path.length - home > (home === 0 ? LIMITS.steps + 1 : LIMITS.steps)) return null;
    next = (await read(next)).parent;
  }
  return home === 0 ? null : [...path, scan.drive_ref];
}

/** The provider refused or broke off the listing of one folder. An expired sign-in or a lost position is another matter. */
const isRefused = (error: unknown) =>
  error instanceof DriveError && ["unavailable", "not_readable"].includes(error.reason);

export async function sweep(calls: SweepCalls, requests = LIMITS.requests): Promise<SweepReport> {
  const report: SweepReport = { jobs: 0, complete: 0, paused: 0, resumed: 0, stopped: 0, failed: 0, registered: 0 };
  let left = requests - 1;
  const jobs = await calls.claim(LIMITS.jobs);
  report.jobs = jobs.length;
  const known = new Map<string, DriveFolder>(); // what the provider said in this run about the place of a folder
  let fresh = jobs.length; // jobs that were not begun
  let resting = 0; // jobs that stored a page and go on after the others
  const led = { inbox: false, other: false };

  /** Reads one selected folder. One without an Inbox lets the jobs that were not begun go first after a page. */
  async function* read(job: Lease): AsyncGenerator<void> {
    fresh -= 1;
    let stored = false;
    let leads = false;
    /** Takes requests, and leaves enough to hand back this job and the others, or to begin those once this one moved on. */
    const spend = (count: number) => {
      const spare = leads && !stored ? 1 : 0; // to say that a folder was left out
      if (left - count < HAND_BACK + spare + resting * HAND_BACK + fresh * (stored ? BEGIN : HAND_BACK))
        throw new NoRequestLeft();
      left -= count;
    };
    try {
      if (left < BEGIN + resting * HAND_BACK + fresh * HAND_BACK) throw new NoRequestLeft();
      left -= 1;
      const scan = await calls.begin(job);
      if (scan.outcome === "not_active") return;
      const kind = scan.inbox ? "inbox" : "other";
      leads = !led[kind];
      led[kind] = true;
      const reader = calls.open(scan);
      const keyOf = (ref: string) => JSON.stringify([scan.connection_id, scan.drive_ref, ref]);
      const ask: Read = async (ref) => {
        const before = known.get(keyOf(ref));
        if (before) return before;
        spend(1);
        const folder = await reader.readFolder(ref);
        known.set(keyOf(ref), folder);
        return folder;
      };
      const above = await wayUp(scan, ask);
      if (scan.outcome === "check") {
        spend(1);
        await calls.resume(job, above);
        report.resumed += 1;
        return;
      }

      /** Where the item lies now. Only the item itself is asked for anew. */
      const place = async (ref: string): Promise<Place> => {
        spend(1);
        try {
          const path = await wayHome(ref, (await reader.readItem(ref)).parent, scan, ask);
          return path ? { ref, path } : { ref, gone: true };
        } catch (error) {
          if (isGone(error)) return { ref, gone: true };
          throw error;
        }
      };
      /** alone: nothing else was done in this run, so it would come back like this for ever. */
      const find = async ({ ref, below }: Question, alone: boolean): Promise<Answer> => {
        let found: Place;
        try {
          found = await place(ref);
        } catch (error) {
          if (alone && error instanceof NoRequestLeft) return { ref, failed: true };
          if (!isRefused(error)) throw error;
          spend(1); // the fault is in this item only when the provider answers another question
          await reader.readFolder(scan.root_item_ref);
          return { ref, failed: true };
        }
        if ("path" in found) return found;
        // A folder is often deleted after its files were moved out, so some of them are looked for first.
        const places: Place[] = [];
        for (const inner of below) {
          try {
            places.push(await place(inner));
          } catch (error) {
            if (isRefused(error) || (alone && error instanceof NoRequestLeft)) break;
            throw error;
          }
        }
        return { ...found, below: places };
      };
      const settle = async (questions: Question[]): Promise<Recorded> => {
        spend(1); // to store the answers
        const answers: Answer[] = [];
        let broken: unknown = null;
        try {
          for (const question of questions)
            answers.push(await find(question, leads && !stored && answers.length === 0));
        } catch (error) {
          broken = error;
        }
        // No question is left when another sweep or a person has settled them since. The database then goes on.
        if (broken && answers.length === 0) {
          left += 1;
          throw broken;
        }
        const recorded = await calls.answer(job, answers);
        stored = true;
        if (broken) throw broken;
        return recorded;
      };
      const list = async (folder: string, cursor: string | null): Promise<Recorded> => {
        let args: PageArgs;
        let asked = false;
        try {
          const inside = await wayIn(folder, scan, ask);
          if (inside === null) {
            spend(1);
            args = { folder, cursor, skipped: true };
          } else {
            spend(NEXT_PAGE);
            asked = true;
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
        } catch (error) {
          if (asked && isGone(error) && !isRefused(error) && folder !== scan.root_item_ref) {
            args = { folder, cursor, skipped: true }; // it went between its own listing and this one
          } else if (isRefused(error)) {
            // One folder is left out only when the provider answers another question about the same account.
            if (asked) left += 1; // the page is not stored
            spend(NEXT_PAGE);
            await reader.readFolder(scan.root_item_ref);
            args = { folder, cursor, failed: true };
          } else if (error instanceof NoRequestLeft && leads && !stored) {
            left -= 1; // both ways together are longer than a whole run, so it would come back like this for ever
            args = { folder, cursor, failed: true };
          } else throw error;
        }
        const recorded = await calls.record(job, args);
        stored = true;
        return recorded;
      };

      let recorded = await (scan.ask ? settle(scan.ask) : list(scan.folder, scan.cursor));
      for (let first = true; ; first = false) {
        if ("registered" in recorded) report.registered += recorded.registered;
        if (recorded.outcome !== "continue" && recorded.outcome !== "ask") break;
        if (first && !scan.inbox && fresh > 0) {
          resting += 1;
          yield;
          resting -= 1;
        }
        recorded = await (recorded.outcome === "ask" ? settle(recorded.ask) : list(recorded.folder, recorded.cursor));
      }
      if (recorded.outcome === "complete") report.complete += 1;
      if (recorded.outcome === "later") report.paused += 1;
      // The database knows the scope better than this run. The next hour starts with the scope of then.
      if (recorded.outcome === "out_of_scope") throw new DriveError("out_of_scope");
    } catch (error) {
      left -= HAND_BACK;
      const noRequest = error instanceof NoRequestLeft;
      // The lease may be lost or the database may be away. Then the lease ends by itself and a later sweep takes over.
      if (error instanceof Stop) {
        report.stopped += 1;
        await calls.stop(job, error.args).catch(() => {});
      } else {
        report[noRequest ? "paused" : "failed"] += 1;
        await calls.pause(job, noRequest ? null : errorOf(error), noRequest && !stored).catch(() => {});
      }
    }
  }

  const later: AsyncGenerator<void>[] = [];
  for (const job of jobs) {
    const reading = read(job);
    if (!(await reading.next()).done) later.push(reading);
  }
  for (const reading of later) await reading.next();
  return report;
}
