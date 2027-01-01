// Every database function that the scheduled handler calls. A test compares the list with the migrated database.
import { principalOperation } from "@aidar/data-access";
import type { DriveItem } from "./drive.ts";

export type Lease = { job_id: string; kind: string; lease_secret: string };
export type Sweep =
  | {
      outcome: "scan";
      connection_id: string;
      provider: string;
      drive_ref: string;
      root_item_ref: string;
      /** Where the sweep goes on: the selected folder itself or one below it. */
      folder: string;
      cursor: string | null;
      /** Excluded folders, other selected folders of the drive, and special locations that a person allowed. */
      denied: string[];
      selected: string[];
      allowed: string[];
    }
  | { outcome: "not_active" };
/** A page of a folder with its way up to the root of the drive, or a folder that this sweep no longer reads. */
export type PageArgs = { folder: string; cursor: string | null } & (
  | { path: string[]; items: DriveItem[]; folders: string[]; next: string | null }
  | { gone: true }
  | { left: true }
);
export type StopArgs =
  | { reason: "excluded"; path: string[] }
  | { reason: "incomplete_ancestry" }
  | { reason: "root_gone" }
  | { reason: "unknown_location"; location: string };
export type Recorded =
  | { outcome: "continue"; registered: number; folder: string; cursor: string | null }
  | { outcome: "complete"; registered: number }
  | { outcome: "stale_cursor" | "out_of_scope" | "not_active" };

export const JOB_OPERATIONS = {
  claimJobs: principalOperation<{ limit: number; lease_seconds: number }, { jobs: Lease[] }>(
    "api.claim_jobs",
    "write",
    {
      takesList: true,
    },
  ),
  beginSweep: principalOperation<object, Sweep>("api.begin_sweep", "write"),
  recordPage: principalOperation<PageArgs, Recorded>("api.record_page", "write"),
  pauseSweep: principalOperation<{ error: string | null; untouched: boolean }, unknown>("api.pause_sweep", "write"),
  stopSweep: principalOperation<StopArgs, unknown>("api.stop_sweep", "write"),
};
