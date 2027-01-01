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
import { isActive, readSettings, type SweepEnv, type SweepSettings } from "./settings.ts";
import { type SweepCalls, sweep } from "./sweep.ts";

export { DriveError, type DriveReader, openDrive, openUploadDrive, type PlacedFile } from "./drive.ts";
export { JOB_OPERATIONS } from "./operations.ts";
export { isSimulator, type SweepEnv } from "./settings.ts";

const LEASE_SECONDS = 300;
const digest = async (bytes: BufferSource) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

function callsOf(data: DataAccess, { credential, drive }: SweepSettings): SweepCalls {
  const asJob = async <Args, Result>(
    job: Lease,
    operation: Operation<Args, Result, "principal">,
    args: Args,
  ): Promise<Result> => {
    const secret = Uint8Array.from(job.lease_secret.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
    const principal: Principal = { kind: "job", verifier: await digest(secret), route: "job:drive_sweep" };
    return (await data.call(principal, operation, args)).result;
  };
  return {
    claim: async (limit) => {
      const verifier = await digest(new TextEncoder().encode(credential));
      const service: Principal = { kind: "job_service", verifier, route: "service:claim_jobs" };
      return (await data.call(service, JOB_OPERATIONS.claimJobs, { limit, lease_seconds: LEASE_SECONDS })).result.jobs;
    },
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

export async function scheduled(event: { scheduledTime: number }, env: SweepEnv): Promise<void> {
  try {
    const settings = readSettings(env);
    if (!settings || !isActive(new Date(event.scheduledTime), settings.zones)) return;
    const { digests: allowed } = await readAccessList(env.ALLOWED_USERS);
    const report = await sweep(callsOf(createNeonDataAccess(settings.database, { allowed }), settings));
    if (report.failed || report.stopped) console.warn(JSON.stringify({ sweep: report }));
  } catch (error) {
    const { kind, message } = error as Error & { kind?: string };
    console.error(
      JSON.stringify({ failure: "sweep", reason: kind ?? (/^AIDAR_[A-Z_]+$/.test(message) ? message : null) }),
    );
  }
}
