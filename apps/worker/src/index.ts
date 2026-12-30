// Scheduled entry point. It ships in the same release as the fetch handler (Technical Architecture 03).
import { createNeonDataAccess, type DataAccess, type Operation, type Principal } from "@aidar/data-access";
import { DriveError, googleDrive } from "./drive.ts";
import { JOB_OPERATIONS, type Lease } from "./operations.ts";
import { isActive, readSettings, type SweepEnv, type SweepSettings } from "./settings.ts";
import { type SweepCalls, sweep } from "./sweep.ts";

export { JOB_OPERATIONS } from "./operations.ts";
export type { SweepEnv } from "./settings.ts";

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
    open: ({ provider, connection_id }) => {
      // Only one reader is built, and only against a simulator. Any other drive stays visible as a gap.
      if (drive === null || provider !== "google_drive") throw new DriveError("not_connected");
      return googleDrive((url, init) => fetch(url, init), drive, `simulated.${connection_id}`);
    },
    record: (job, page) => asJob(job, JOB_OPERATIONS.recordPage, page),
    stop: async (job, args) => void (await asJob(job, JOB_OPERATIONS.stopSweep, args)),
    pause: async (job, error, untouched = false) =>
      void (await asJob(job, JOB_OPERATIONS.pauseSweep, { error, untouched })),
  };
}

export async function scheduled(event: { scheduledTime: number }, env: SweepEnv): Promise<void> {
  try {
    const settings = readSettings(env);
    if (!settings || !isActive(new Date(event.scheduledTime), settings.zones)) return;
    const report = await sweep(callsOf(createNeonDataAccess(settings.database), settings));
    if (report.failed || report.stopped) console.warn(JSON.stringify({ sweep: report }));
  } catch (error) {
    const { kind, message } = error as Error & { kind?: string };
    console.error(
      JSON.stringify({ failure: "sweep", reason: kind ?? (/^AIDAR_[A-Z_]+$/.test(message) ? message : null) }),
    );
  }
}
