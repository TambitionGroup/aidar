// The bounds of one invocation: at most 50 outgoing requests on Workers Free (EDGE-07), and no work that is dropped.
import { expect, it } from "vitest";
import { LIMITS, type SweepCalls, sweep } from "../src/sweep.ts";

type Script = { pages: number; roots: number };
function simulate({ pages, roots }: Script) {
  const count = { requests: 0, pages: 0, complete: 0, paused: 0, begun: 0 };
  const calls: SweepCalls = {
    claim: async (limit) => {
      count.requests += 1;
      return Array.from({ length: Math.min(limit, roots) }, (_, i) => ({
        job_id: `${i}`,
        kind: "drive_sweep",
        lease_secret: "00",
      }));
    },
    begin: async () => {
      count.requests += 1;
      count.begun += 1;
      return { outcome: "scan", provider: "google_drive", drive_ref: "main", root_item_ref: "R", cursor: null };
    },
    readPage: async (_root, cursor) => {
      count.requests += cursor === null ? 2 : 1;
      const page = Number(cursor ?? 0) + 1;
      return { items: [], next: page < pages ? String(page) : null };
    },
    record: async (_job, page) => {
      count.requests += 1;
      count.pages += 1;
      if (page.next !== null) return { outcome: "continue", registered: 0, cursor: page.next };
      count.complete += 1;
      return { outcome: "complete", registered: 0 };
    },
    pause: async () => {
      count.requests += 1;
      count.paused += 1;
    },
  };
  return { calls, count };
}

it.each([
  [1, 1],
  [1, 100],
  [30, 1],
  [30, 100],
  [2, 5],
])("stays inside the limit with %i pages in each of %i roots", async (pages, roots) => {
  const { calls, count } = simulate({ pages, roots });
  await sweep(calls);
  expect(count.requests).toBeLessThanOrEqual(LIMITS.requests);
  expect(count.begun).toBe(Math.min(roots, LIMITS.jobs));
  // Every job that was taken is either finished or handed back.
  expect(count.complete + count.paused).toBe(count.begun);
});

it("reads on in one folder while nothing else waits", async () => {
  const { calls, count } = simulate({ pages: 10, roots: 1 });
  await sweep(calls);
  expect([count.pages, count.complete]).toEqual([10, 1]);
});

it("keeps one failing root from stopping the others", async () => {
  const { calls, count } = simulate({ pages: 1, roots: 3 });
  const begin = calls.begin;
  calls.begin = async (job) => {
    if (job.job_id === "0") throw new Error("lost");
    return begin(job);
  };
  const report = await sweep(calls);
  expect(count.complete).toBe(2);
  expect(report).toMatchObject({ jobs: 3, complete: 2, failed: 1 });
});
