// Every database function that the scheduled handler calls. A test compares the list with the migrated database.
import { principalOperation } from "@aidar/data-access";
import type { DriveItem } from "./drive.ts";

export type Lease = { job_id: string; kind: string; lease_secret: string };
/** An item that the sweep knew and did not see. below: items in a folder, which are asked about when it is not found. */
export type Question = { ref: string; below: string[] };
export type Sweep =
  | {
      /** check: the folder was stopped, and the run tests its way up and nothing else. */
      outcome: "scan" | "check";
      connection_id: string;
      provider: string;
      drive_ref: string;
      root_item_ref: string;
      /** The folder has an Inbox purpose. One without it lets the others go first after a page. */
      inbox: boolean;
      /** Where the sweep goes on: the selected folder itself or one below it. */
      folder: string;
      cursor: string | null;
      /** Excluded folders, other selected folders of the drive, and special locations that a person allowed. */
      denied: string[];
      selected: string[];
      allowed: string[];
      /** Selected folders that counted as deleted or excluded until now. */
      stopped: string[];
      /** The questions that are open after every folder was listed. */
      ask: Question[] | null;
    }
  | { outcome: "not_active" };
/**
 * A page of a folder with its way up to the root of the drive, a folder that this sweep no longer reads, or one that could
 * not be listed although the provider answers.
 */
export type PageArgs = { folder: string; cursor: string | null } & (
  | { path: string[]; items: DriveItem[]; folders: string[]; next: string | null }
  | { skipped: true }
  | { failed: true }
);
/** Where the provider found an item: the way up to the nearest selected folder, or nowhere that counts. */
export type Place = { ref: string } & ({ path: string[] } | { gone: true });
export type Answer = (Place & { below?: Place[] }) | { ref: string; failed: true };
export type StopArgs =
  | { reason: "excluded"; path: string[] }
  | { reason: "incomplete_ancestry" }
  | { reason: "root_gone" }
  | { reason: "unknown_location"; location: string };
export type Recorded =
  | { outcome: "continue"; registered: number; folder: string; cursor: string | null }
  | { outcome: "ask"; registered: number; ask: Question[] }
  | { outcome: "complete"; registered: number }
  /** Only folders are left that could not be listed twice. The next hour tries them once more. */
  | { outcome: "later"; registered: number }
  | { outcome: "stale_cursor" | "out_of_scope" | "not_active" };

/** closures: how many should have ended two days ago. more: a limit was reached, and the next run goes on. */
export type Expired = {
  removed: Record<string, number>;
  more: boolean;
  closures: number;
  answers: number;
  uploads: number;
};
export type Closed = { state: "running" | "done"; removed: number; left: boolean };
export type Rebuilt =
  | { outcome: "done"; built: string[] }
  /** limit: five generations wait for the daily run. refused: the new one does not hold, and the old one stays. */
  | { outcome: "limit" | "refused"; kind: string };

export const JOB_OPERATIONS = {
  claimJobs: principalOperation<{ limit: number; lease_seconds: number }, { jobs: Lease[] }>(
    "api.claim_jobs",
    "write",
    {
      takesList: true,
    },
  ),
  expireRows: principalOperation<object, Expired>("api.expire_rows", "write"),
  runClosure: principalOperation<object, Closed>("api.run_closure", "write"),
  rebuild: principalOperation<{ last: boolean }, Rebuilt>("api.rebuild", "write"),
  releaseJob: principalOperation<{ error: string | null }, unknown>("api.release_job", "write"),
  beginSweep: principalOperation<object, Sweep>("api.begin_sweep", "write"),
  recordPage: principalOperation<PageArgs, Recorded>("api.record_page", "write"),
  recordAnswers: principalOperation<{ answers: Answer[] }, Recorded>("api.record_answers", "write"),
  resumeSweep: principalOperation<{ path: string[] }, unknown>("api.resume_sweep", "write"),
  pauseSweep: principalOperation<{ error: string | null; untouched: boolean }, unknown>("api.pause_sweep", "write"),
  stopSweep: principalOperation<StopArgs, unknown>("api.stop_sweep", "write"),
};
