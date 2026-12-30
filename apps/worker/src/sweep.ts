// One hourly sweep: claims due roots, reads their pages outside any transaction and stores each page together with its
// continuation (TA EDGE-03, JOB-08). A sweep that is skipped or cut off changes the freshness only.
import { DriveError, type DrivePage } from "./drive.ts";
import type { Lease, Recorded, Sweep } from "./operations.ts";

export type SweepCalls = {
  claim(limit: number): Promise<Lease[]>;
  begin(job: Lease): Promise<Sweep>;
  readPage(sweep: Sweep & { outcome: "scan" }, cursor: string | null): Promise<DrivePage>;
  record(job: Lease, page: DrivePage & { cursor: string | null }): Promise<Recorded>;
  /** Gives the job back. Without an error the next hour goes on at the stored position. */
  pause(job: Lease, error: string | null): Promise<void>;
};
export type SweepReport = { jobs: number; complete: number; paused: number; failed: number; registered: number };

/** Workers Free allows 50 outgoing requests for one invocation (EDGE-07), and one database transaction is one of them. */
export const LIMITS = { requests: 50, jobs: 9 };
const CLAIM = 1;
const FIRST_PAGE = 4; // begin, the folder, its first page, record
const NEXT_PAGE = 2; // the page, record
const HAND_BACK = 1;

/** What went wrong, as a word that holds no value of a person. */
const errorOf = (error: unknown): string =>
  error instanceof DriveError ? error.reason : `not_stored:${(error as { kind?: string } | null)?.kind ?? "error"}`;

export async function sweep(calls: SweepCalls): Promise<SweepReport> {
  const report: SweepReport = { jobs: 0, complete: 0, paused: 0, failed: 0, registered: 0 };
  const jobs = await calls.claim(LIMITS.jobs);
  report.jobs = jobs.length;
  let left = LIMITS.requests - CLAIM;

  for (const [index, job] of jobs.entries()) {
    // Every job that still waits can be begun, read once and handed back.
    const reserved = (jobs.length - index - 1) * (FIRST_PAGE + HAND_BACK) + HAND_BACK;
    try {
      left -= FIRST_PAGE;
      const root = await calls.begin(job);
      if (root.outcome !== "scan") continue;
      for (let cursor = root.cursor; ; left -= NEXT_PAGE) {
        const page = await calls.readPage(root, cursor);
        const recorded = await calls.record(job, { ...page, cursor });
        if ("registered" in recorded) report.registered += recorded.registered;
        if (recorded.outcome === "continue") {
          cursor = recorded.cursor;
          if (left - NEXT_PAGE >= reserved) continue;
          left -= HAND_BACK;
          await calls.pause(job, null);
          report.paused += 1;
        } else if (recorded.outcome === "complete") report.complete += 1;
        break;
      }
    } catch (error) {
      report.failed += 1;
      left -= HAND_BACK;
      // The lease may be lost or the database may be away. Then the lease ends by itself and a later sweep takes over.
      await calls.pause(job, errorOf(error)).catch(() => {});
    }
  }
  return report;
}
