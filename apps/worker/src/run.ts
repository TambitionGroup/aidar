// One run of the schedule: once a day what nobody needs any more, then the jobs that are due. Projections and closures come
// first and leave most of the run to the folders that wait (Data Design 06, What a closure does, and 07).
import type { Closed, Expired, Lease, Rebuilt } from "./operations.ts";
import { LIMITS, type SweepCalls, type SweepReport, sweep } from "./sweep.ts";

export type RunCalls = SweepCalls & {
  /** Removes what is past its time, in every workspace. */
  expire(): Promise<Expired>;
  /** One part of a closure. left: another part can follow at once. With the state done the job is gone. */
  close(job: Lease): Promise<Closed>;
  /** Builds what is due. At the limit of generations the job stays here, and last gives it back. */
  rebuild(job: Lease, last: boolean): Promise<Rebuilt>;
  /** Gives a job back to the queue that did not do it by itself. */
  release(job: Lease, error: string | null): Promise<void>;
};
/** Numbers only. waiting: closures that should have ended two days ago. */
export type RunReport = Record<"closed" | "built" | "failed" | "waiting", number> & { sweep: SweepReport };

/** The requests for closures and projections together while a folder waits. */
export const SHARE = 12;

export async function runOnce(calls: RunCalls, daily: boolean): Promise<RunReport> {
  const report = { closed: 0, built: 0, failed: 0, waiting: 0 };
  let left = LIMITS.requests;
  const expire = async () => {
    left -= 1;
    try {
      report.waiting = (await calls.expire()).closures;
    } catch {
      report.failed += 1; // nothing was removed, and the next day removes it
    }
  };
  if (daily) await expire();
  left -= 1;
  const jobs = await calls.claim(LIMITS.jobs);
  const of = (kind: string) => jobs.filter((job) => job.kind === kind);
  const others = [...of("rebuild"), ...of("closure")]; // a closure takes all that it may have
  const folders = jobs.filter((job) => !others.includes(job));
  const floor = folders.length > 0 ? left - SHARE : 0;

  for (const [index, job] of others.entries()) {
    // One request gives this job back, and every job after it needs one too.
    const enough = (count: number) => left - count >= floor + others.length - index;
    const release = async (error: string | null) => {
      left -= 1;
      await calls.release(job, error).catch(() => {}); // the lease then ends by itself, and a later run takes over
    };
    try {
      if (job.kind === "closure") {
        let part: Closed = { state: "running", removed: 0, left: true };
        while (part.left && enough(1)) {
          left -= 1;
          part = await calls.close(job);
        }
        // Writes that had begun before the closure have ten minutes, so the last part can be one of a later run.
        if (part.state === "running") await release(null);
        else report.closed += 1;
        continue;
      }
      if (!enough(3)) {
        await release(null);
        continue;
      }
      left -= 1;
      let answer = await calls.rebuild(job, false);
      if (answer.outcome === "limit") {
        await expire();
        left -= 1;
        answer = await calls.rebuild(job, true);
      }
      if (answer.outcome === "done") report.built += answer.built.length;
      else report.failed += 1;
    } catch (error) {
      report.failed += 1;
      await release((error as { kind?: string } | null)?.kind ?? "error");
    }
  }
  // The claim is one of the requests that a sweep counts, and it is made already.
  return { ...report, sweep: await sweep({ ...calls, claim: async () => folders }, left + 1) };
}
