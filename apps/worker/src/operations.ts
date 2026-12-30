// Every database function that the scheduled handler calls. A test compares the list with the migrated database.
import { principalOperation } from "@aidar/data-access";
import type { DrivePage } from "./drive.ts";

export type Lease = { job_id: string; kind: string; lease_secret: string };
export type Sweep =
  | { outcome: "scan"; provider: string; drive_ref: string; root_item_ref: string; cursor: string | null }
  | { outcome: "not_active" };
export type Recorded =
  | { outcome: "continue"; registered: number; cursor: string }
  | { outcome: "complete"; registered: number }
  | { outcome: "stale_cursor" | "not_active" };

export const JOB_OPERATIONS = {
  claimJobs: principalOperation<{ limit: number; lease_seconds: number }, { jobs: Lease[] }>("api.claim_jobs", "write"),
  beginSweep: principalOperation<object, Sweep>("api.begin_sweep", "write"),
  recordPage: principalOperation<DrivePage & { cursor: string | null }, Recorded>("api.record_page", "write"),
  pauseSweep: principalOperation<{ error: string | null }, unknown>("api.pause_sweep", "write"),
};
