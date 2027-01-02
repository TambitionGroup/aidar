// DD-04: one run of the schedule: what the daily run removes, closures, projections, and the folders with what is left of
// the requests (Data Design 06, What a closure does, and 07; EDGE-07).
import { describe, expect, it } from "vitest";
import type { Lease } from "../src/operations.ts";
import { type RunCalls, runOnce, SHARE } from "../src/run.ts";
import { isFirstHour } from "../src/settings.ts";
import { LIMITS } from "../src/sweep.ts";

const job = (kind: string, n = 1): Lease => ({ job_id: `${kind}-${n}`, kind, lease_secret: "00" });
type Made = { calls: RunCalls; log: string[]; count: () => number };
/** Calls that answer as a test wants, with a list of what was asked and one request for each. */
function made(jobs: Lease[], own: Partial<RunCalls> = {}): Made {
  const log: string[] = [];
  const note = <Args extends unknown[], R>(name: string, work: (...args: Args) => Promise<R>) =>
    (async (...args: Args) => {
      log.push(
        [name, ...args.map((x) => (x as Lease | null)?.job_id ?? x).filter((x) => typeof x !== "object")].join(" "),
      );
      return work(...args);
    }) as (...args: Args) => Promise<R>;
  const calls: RunCalls = {
    expire: async () => ({ removed: {}, more: false, closures: 0, answers: 0, uploads: 0 }),
    claim: async () => jobs,
    close: async () => done,
    rebuild: async () => ({ outcome: "done", built: [] }),
    release: async () => {},
    begin: async () => ({ outcome: "not_active" }),
    open: () => {
      throw new Error("no drive");
    },
    record: async () => ({ outcome: "complete", registered: 0 }),
    answer: async () => ({ outcome: "complete", registered: 0 }),
    ...{ resume: async () => {}, stop: async () => {}, pause: async () => {} },
    ...own,
  };
  for (const name of ["expire", "claim", "close", "rebuild", "release", "begin", "pause"] as const)
    Object.assign(calls, { [name]: note(name, calls[name] as (...args: unknown[]) => Promise<unknown>) });
  return { calls, log, count: () => log.length };
}
const done = { state: "done", removed: 0, left: false } as const;
const endless = { close: async () => ({ state: "running", removed: 1000, left: true }) as const };

describe("the daily run", () => {
  it("comes in the first hour of the first zone, before the jobs", async () => {
    const zones = ["America/Toronto", "Asia/Shanghai"];
    const hours = Array.from({ length: 24 }, (_, hour) => new Date(Date.UTC(2027, 0, 4, hour, 4)));
    expect(hours.filter((at) => isFirstHour(at, zones)).map((at) => at.getUTCHours())).toEqual([11]);
    const { calls, log } = made([]);
    await runOnce(calls, true);
    await runOnce(calls, false);
    expect(log).toEqual(["expire", `claim ${LIMITS.jobs}`, `claim ${LIMITS.jobs}`]);
  });

  it("stops nothing when it fails, and the report says so", async () => {
    const { calls, log } = made([job("drive_sweep")], { expire: () => Promise.reject(new Error("away")) });
    expect(await runOnce(calls, true)).toMatchObject({ failed: 1, sweep: { jobs: 1 } });
    expect(log).toContain("begin drive_sweep-1");
  });

  it("says how many closures wait for their end", async () => {
    const { calls } = made([], {
      expire: async () => ({ removed: {}, more: false, closures: 2, answers: 0, uploads: 0 }),
    });
    expect(await runOnce(calls, true)).toMatchObject({ waiting: 2, failed: 0 });
  });
});

describe("a closure", () => {
  it("goes on part by part until nothing is left, and is then not given back", async () => {
    let parts = 0;
    const close = async () => (++parts < 4 ? ({ state: "running", removed: 1000, left: true } as const) : done);
    const { calls, log } = made([job("closure")], { close });
    expect(await runOnce(calls, false)).toMatchObject({ closed: 1, failed: 0 });
    expect(log.slice(1)).toEqual(Array(4).fill("close closure-1"));
  });

  it("is given back when nothing is left but it has to wait for writes that began before it", async () => {
    const close = async () => ({ state: "running", removed: 0, left: false }) as const;
    const { calls, log } = made([job("closure")], { close });
    expect(await runOnce(calls, false)).toMatchObject({ closed: 0, failed: 0 });
    expect(log.slice(1)).toEqual(["close closure-1", "release closure-1"]);
  });

  it("takes every request while no folder waits, and keeps one to give the job back", async () => {
    const { calls, log, count } = made([job("closure")], endless);
    expect(await runOnce(calls, true)).toMatchObject({ closed: 0, failed: 0 });
    expect(count()).toBe(LIMITS.requests);
    expect(log.at(-1)).toBe("release closure-1");
  });

  it("leaves most of the run to folders that wait", async () => {
    const jobs = [job("closure"), job("drive_sweep", 1), job("drive_sweep", 2)];
    const { calls, log } = made(jobs, endless);
    await runOnce(calls, false);
    expect(log.filter((line) => /closure/.test(line))).toHaveLength(SHARE);
    expect(log.filter((line) => line.startsWith("begin"))).toHaveLength(2);
  });

  it("does not keep another one from its first part, nor any job from going back", async () => {
    const jobs = Array.from({ length: LIMITS.jobs }, (_, i) => job("closure", i + 1));
    const { calls, log, count } = made(jobs, endless);
    await runOnce(calls, true);
    expect(count()).toBeLessThanOrEqual(LIMITS.requests);
    expect(log.filter((line) => line.startsWith("release"))).toHaveLength(LIMITS.jobs);
  });

  it("that fails is given back with the kind of the error, and stops no other job", async () => {
    const away = Object.assign(new Error("secret text"), { kind: "unavailable" });
    const { calls, log } = made([job("closure"), job("rebuild"), job("drive_sweep")], {
      close: () => Promise.reject(away),
    });
    expect(await runOnce(calls, false)).toMatchObject({ failed: 1, closed: 0, sweep: { jobs: 1 } });
    expect(log.slice(1)).toEqual([
      "rebuild rebuild-1 false",
      "close closure-1",
      "release closure-1 unavailable",
      "begin drive_sweep-1",
    ]);
  });

  it("whose job cannot be given back keeps its lease until it ends by itself", async () => {
    const broken = () => Promise.reject(new Error("away"));
    const { calls } = made([job("closure"), job("drive_sweep")], { close: broken, release: broken });
    expect(await runOnce(calls, false)).toMatchObject({ failed: 1, sweep: { jobs: 1 } });
  });
});

describe("a folder", () => {
  it("is read with the requests that are left, and the run never makes more than it may", async () => {
    let asked = 0;
    const ask = async <T>(answer: T) => {
      asked += 1;
      return answer;
    };
    const { calls, count } = made([job("closure"), job("drive_sweep")], {
      ...endless,
      begin: async () => ({
        ...{ outcome: "scan" as const, connection_id: "C", provider: "google_drive", drive_ref: "main" },
        ...{ root_item_ref: "R", folder: "R", cursor: null, inbox: false, stopped: [], ask: null },
        ...{ denied: [], selected: [], allowed: [] },
      }),
      open: () => ({
        readFolder: () => ask({ parent: "main", special: null }),
        readItem: () => ask({ parent: "R", special: null }),
        readPage: () => ask({ items: [], folders: [], next: "more" }),
      }),
      record: () => ask({ outcome: "continue" as const, registered: 0, folder: "R", cursor: "more" }),
    });
    expect(await runOnce(calls, true)).toMatchObject({ sweep: { jobs: 1, paused: 1, failed: 0 } });
    expect(count() + asked).toBeGreaterThan(LIMITS.requests - 3);
    expect(count() + asked).toBeLessThanOrEqual(LIMITS.requests);
  });
});

describe("a projection", () => {
  it("is built with one request, which also gives the job back", async () => {
    const { calls, log } = made([job("rebuild")], {
      rebuild: async () => ({ outcome: "done", built: ["event_index"] }),
    });
    expect(await runOnce(calls, false)).toMatchObject({ built: 1, failed: 0 });
    expect(log.slice(1)).toEqual(["rebuild rebuild-1 false"]);
  });

  it("is built before a closure takes the rest of the run", async () => {
    const jobs = [job("closure"), job("rebuild", 1), job("rebuild", 2), job("drive_sweep")];
    const { calls, log } = made(jobs, endless);
    await runOnce(calls, false);
    expect(log.slice(1, 4)).toEqual(["rebuild rebuild-1 false", "rebuild rebuild-2 false", "close closure-1"]);
  });

  it("waits for the daily run once when five generations stand in its way", async () => {
    let first = true;
    const rebuild: RunCalls["rebuild"] = async () => {
      const answer = first ? ({ outcome: "limit" } as const) : ({ outcome: "done", built: ["event_index"] } as const);
      first = false;
      return answer as Awaited<ReturnType<RunCalls["rebuild"]>>;
    };
    const { calls, log } = made([job("rebuild")], { rebuild });
    expect(await runOnce(calls, false)).toMatchObject({ built: 1, failed: 0 });
    expect(log.slice(1)).toEqual(["rebuild rebuild-1 false", "expire", "rebuild rebuild-1 true"]);
  });

  it("goes back untouched when its share of the requests is used", async () => {
    const jobs = [job("rebuild", 1), job("rebuild", 2), job("drive_sweep")];
    for (let n = 1; n <= LIMITS.jobs - 3; n++) jobs.push(job("closure", n));
    const rebuild: RunCalls["rebuild"] = async (_, last) =>
      last ? { outcome: "done", built: ["event_index"] } : { outcome: "limit", kind: "event_index" };
    const { calls, log } = made(jobs, { ...endless, rebuild });
    await runOnce(calls, false);
    expect(log.slice(1, 5)).toEqual([
      "rebuild rebuild-1 false",
      "expire",
      "rebuild rebuild-1 true",
      "release rebuild-2",
    ]);
    expect(log.slice(0, log.indexOf("begin drive_sweep-1"))).toHaveLength(1 + SHARE);
  });

  it("is reported when it stays at the limit, or when the new one does not hold", async () => {
    for (const outcome of ["limit", "refused"] as const) {
      const { calls } = made([job("rebuild")], { rebuild: async () => ({ outcome, kind: "event_index" }) });
      expect(await runOnce(calls, false)).toMatchObject({ built: 0, failed: 1 });
    }
  });
});
