// Scheduled entry point. It ships in the same release as the fetch handler (Technical Architecture 03).
import {
  createNeonDataAccess,
  type DataAccess,
  type Operation,
  type Principal,
  readAccessList,
} from "@aidar/data-access";
import { openDrive } from "./drive.ts";
import { JOB_OPERATIONS, type Lease } from "./operations.ts";
import { type RunCalls, runOnce } from "./run.ts";
import { isActive, isFirstHour, readSettings, type SweepEnv, type SweepSettings } from "./settings.ts";
import { type SweepReport, sweep } from "./sweep.ts";

export { DriveError, type DriveItem, type DriveReader, openDrive, openUploadDrive, type PlacedFile } from "./drive.ts";
export { JOB_OPERATIONS, type Lease } from "./operations.ts";
export { isSimulator, type SweepEnv } from "./settings.ts";

const LEASE_SECONDS = 300;
const digest = async (bytes: BufferSource) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

/** What a job may ask of the database, each call with its own lease. */
function jobCalls(data: DataAccess, drive: string | null): Omit<RunCalls, "expire" | "claim"> {
  const asJob = async <Args, Result>(
    job: Lease,
    operation: Operation<Args, Result, "principal">,
    args: Args,
  ): Promise<Result> => {
    const secret = Uint8Array.from(job.lease_secret.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
    const principal: Principal = { kind: "job", verifier: await digest(secret), route: `job:${job.kind}` };
    return (await data.call(principal, operation, args)).result;
  };
  return {
    close: (job) => asJob(job, JOB_OPERATIONS.runClosure, {}),
    rebuild: (job, last) => asJob(job, JOB_OPERATIONS.rebuild, { last }),
    release: async (job, error) => void (await asJob(job, JOB_OPERATIONS.releaseJob, { error })),
    begin: (job) => asJob(job, JOB_OPERATIONS.beginSweep, {}),
    open: (scan) => openDrive(drive, scan),
    record: (job, page) => asJob(job, JOB_OPERATIONS.recordPage, page),
    answer: (job, answers) => asJob(job, JOB_OPERATIONS.recordAnswers, { answers }),
    resume: async (job, path) => void (await asJob(job, JOB_OPERATIONS.resumeSweep, { path })),
    stop: async (job, args) => void (await asJob(job, JOB_OPERATIONS.stopSweep, args)),
    pause: async (job, error, untouched = false) =>
      void (await asJob(job, JOB_OPERATIONS.pauseSweep, { error, untouched })),
  };
}

function callsOf(data: DataAccess, { credential, drive }: SweepSettings): RunCalls {
  const asService = async <Args, Result>(
    route: string,
    operation: Operation<Args, Result, "principal">,
    args: Args,
  ): Promise<Result> => {
    const verifier = await digest(new TextEncoder().encode(credential));
    return (await data.call({ kind: "job_service", verifier, route }, operation, args)).result;
  };
  return {
    ...jobCalls(data, drive),
    expire: () => asService("service:expire", JOB_OPERATIONS.expireRows, {}),
    claim: async (limit) =>
      (await asService("service:claim_jobs", JOB_OPERATIONS.claimJobs, { limit, lease_seconds: LEASE_SECONDS })).jobs,
  };
}

/** Reads one folder inside the request of a person who holds the lease of its sweep. What is left follows with the schedule. */
export const sweepOne = (data: DataAccess, drive: string | null, job: Lease): Promise<SweepReport> =>
  sweep({ ...jobCalls(data, drive), claim: async () => [job] });

export async function scheduled(event: { scheduledTime: number }, env: SweepEnv): Promise<void> {
  try {
    const settings = readSettings(env);
    const at = new Date(event.scheduledTime);
    if (!settings || !isActive(at, settings.zones)) return;
    const { digests: allowed } = await readAccessList(env.ALLOWED_USERS);
    const calls = callsOf(createNeonDataAccess(settings.database, { allowed }), settings);
    const report = await runOnce(calls, isFirstHour(at, settings.zones));
    const { failed, waiting, sweep } = report;
    if (failed || waiting || sweep.failed || sweep.stopped) console.warn(JSON.stringify({ run: report }));
  } catch (error) {
    const { kind, message } = error as Error & { kind?: string };
    console.error(
      JSON.stringify({ failure: "run", reason: kind ?? (/^AIDAR_[A-Z_]+$/.test(message) ? message : null) }),
    );
  }
}
