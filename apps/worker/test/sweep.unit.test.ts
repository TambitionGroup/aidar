// The bounds of one invocation: at most 40 of the 50 outgoing requests on Workers Free (EDGE-07), no work that is
// dropped, and no request for anything in or below a folder that is excluded.
import { expect, it } from "vitest";
import { DriveError, type DriveFailure } from "../src/drive.ts";
import type { PageArgs, Recorded } from "../src/operations.ts";
import { LIMITS, type SweepCalls, sweep } from "../src/sweep.ts";

type Folder = { parent: string | null; pages?: number; special?: string; error?: DriveFailure };
type Root = {
  folder?: string;
  denied?: string[];
  selected?: string[];
  allowed?: string[];
  waiting?: string[];
};
/** A drive as a list of folders, and one selected folder R (or more) with the part of the database that a sweep needs. */
function simulate(folders: Record<string, Folder>, root: Root = {}, roots = ["R"]) {
  const log: string[] = [];
  const count = { requests: 0, begun: 0, stored: 0, complete: 0, paused: 0, untouched: 0, stopped: 0 };
  const stops: object[] = [];
  const errors: (string | null)[] = [];
  const recorded: PageArgs[] = [];
  const state = new Map(
    roots.map((name) => [name, { folder: root.folder ?? name, waiting: [...(root.waiting ?? [])] }]),
  );
  const calls: SweepCalls = {
    claim: async (limit) => {
      count.requests += 1;
      return roots.slice(0, limit).map((name) => ({ job_id: name, kind: "drive_sweep", lease_secret: "00" }));
    },
    begin: async ({ job_id }) => {
      count.requests += 1;
      count.begun += 1;
      return {
        ...{ outcome: "scan", connection_id: "C", provider: "google_drive", drive_ref: "main", root_item_ref: job_id },
        ...{ folder: state.get(job_id)?.folder as string, cursor: null },
        ...{ denied: root.denied ?? [], selected: root.selected ?? [], allowed: root.allowed ?? [] },
      };
    },
    open: () => ({
      readFolder: async (ref) => {
        count.requests += 1;
        log.push(`get ${ref}`);
        const folder = folders[ref];
        if (!folder) throw new DriveError("missing");
        if (folder.error) throw new DriveError(folder.error);
        return { parent: folder.parent, special: folder.special ?? null };
      },
      readPage: async (ref, cursor) => {
        count.requests += 1;
        log.push(`list ${ref}`);
        const page = Number(cursor ?? 0) + 1;
        const more = page < (folders[ref]?.pages ?? 1);
        const inside = Object.entries(folders).filter(([, folder]) => folder.parent === ref);
        return {
          items: [{ ref: `${ref}-file`, revision: "1", name: "x", modified_at: "", size: null, digest: null }],
          folders: more ? [] : inside.map(([name, { special }]) => ({ ref: name, special: special ?? null })),
          next: more ? String(page) : null,
        };
      },
    }),
    record: async ({ job_id }, page): Promise<Recorded> => {
      count.requests += 1;
      count.stored += 1;
      recorded.push(page);
      const place = state.get(job_id) as { folder: string; waiting: string[] };
      if ("path" in page) {
        if (page.next) return { outcome: "continue", registered: 0, folder: page.folder, cursor: page.next };
        place.waiting.push(...page.folders.filter((ref) => !root.selected?.includes(ref)));
      }
      const next = place.waiting.shift();
      if (next) return { outcome: "continue", registered: 0, folder: next, cursor: null };
      count.complete += 1;
      return { outcome: "complete", registered: 0 };
    },
    stop: async (_job, args) => {
      count.requests += 1;
      count.stopped += 1;
      stops.push(args);
    },
    pause: async (_job, error, untouched) => {
      count.requests += 1;
      count.paused += 1;
      errors.push(error);
      if (untouched) count.untouched += 1;
    },
  };
  return { calls, count, log, stops, errors, recorded };
}
const chain = (from: string, length: number, end = "main") =>
  Object.fromEntries(
    Array.from({ length }, (_, i) => [
      i === 0 ? from : `${from}^${i}`,
      { parent: i === length - 1 ? end : `${from}^${i + 1}` },
    ]),
  );

it.each([
  [1, 1, 1],
  [1, 100, 1],
  [30, 1, 1],
  [30, 100, 1],
  [2, 5, 1],
  [2, 9, 6],
  [100, 9, 12],
  [100, 1, 20],
])(
  "stays inside the limit with %i pages in each of %i folders, %i steps below the root of the drive",
  async (pages, many, steps) => {
    const names = Array.from({ length: many }, (_, i) => `R${i}`);
    const tree = Object.assign({}, ...names.map((name) => chain(name, steps))) as Record<string, Folder>;
    for (const name of names) (tree[name] as Folder).pages = pages;
    const { calls, count } = simulate(tree, {}, names);
    await sweep(calls);
    expect(LIMITS.requests).toBe(40);
    expect(count.requests).toBeLessThanOrEqual(LIMITS.requests);
    // Every job that was taken is either finished or handed back, and the first one always moves on.
    expect(count.complete + count.paused + count.stopped).toBe(Math.min(many, LIMITS.jobs));
    expect(count.stored).toBeGreaterThan(0);
    expect(count.stopped).toBe(0);
  },
);

it("reads on in one folder while nothing else waits", async () => {
  const { calls, count } = simulate({ R: { parent: "main", pages: 10 } });
  await sweep(calls);
  expect([count.stored, count.complete]).toEqual([10, 1]);
});

it("verifies the way up once, and the folders that it found on the way down not again", async () => {
  const { calls, log, recorded } = simulate({
    ...{ TOP: { parent: "main" }, R: { parent: "TOP" }, A: { parent: "R" }, B: { parent: "A" } },
  });
  await sweep(calls);
  expect(log).toEqual(["get R", "get TOP", "list R", "list A", "list B"]);
  expect(recorded.map((page) => "path" in page && page.path)).toEqual([
    ["R", "TOP", "main"],
    ["A", "R", "TOP", "main"],
    ["B", "A", "R", "TOP", "main"],
  ]);
});

it("never asks for anything in an excluded folder, and does not hand its reference on", async () => {
  const { calls, log, recorded } = simulate(
    { R: { parent: "main" }, OPEN: { parent: "R" }, SECRET: { parent: "R" }, BELOW: { parent: "SECRET" } },
    { denied: ["SECRET"] },
  );
  await sweep(calls);
  expect(log).toEqual(["get R", "list R", "list OPEN"]);
  expect(JSON.stringify(recorded)).not.toContain("SECRET");
});

it("stops before it lists anything when the folder itself lies in an excluded one", async () => {
  const { calls, log, stops } = simulate(
    { SECRET: { parent: "main" }, MIDDLE: { parent: "SECRET" }, R: { parent: "MIDDLE" } },
    { denied: ["SECRET"] },
  );
  await sweep(calls);
  expect(log).toEqual(["get R", "get MIDDLE"]);
  expect(stops).toEqual([{ reason: "excluded", path: ["R", "MIDDLE", "SECRET"] }]);
});

it.each([
  ["is gone", {}],
  ["may not be read", { TOP: { parent: "main", error: "not_readable" as const } }],
  ["ends in a drive of somebody else", { TOP: { parent: null } }],
  ["is longer than twenty steps", chain("TOP", 20)],
  ["runs in a circle", { TOP: { parent: "R" } }],
])("stops when the way up %s", async (_, above) => {
  const { calls, log, stops } = simulate({ R: { parent: "TOP" }, ...above });
  await sweep(calls);
  expect(stops).toEqual([{ reason: "incomplete_ancestry" }]);
  expect(log.filter((line) => line.startsWith("list"))).toEqual([]);
});

it("says that the folder itself is gone, which is not the same as one that may not be read", async () => {
  const gone = simulate({});
  await sweep(gone.calls);
  expect([gone.stops, gone.log]).toEqual([[{ reason: "root_gone" }], ["get R"]]);
  const closed = simulate({ R: { parent: "main", error: "not_readable" } });
  await sweep(closed.calls);
  expect(closed.stops).toEqual([{ reason: "incomplete_ancestry" }]);
});

it("treats a service that does not answer as a failure and not as a folder to review", async () => {
  const { calls, count, errors } = simulate({ R: { parent: "main", error: "unavailable" } });
  await sweep(calls);
  expect([count.stopped, errors]).toEqual([0, ["unavailable"]]);
});

it("verifies a folder that waited since an earlier hour before it lists it", async () => {
  const tree = {
    ...{ R: { parent: "main" }, IN: { parent: "R" }, SECRET: { parent: "main" }, OTHER: { parent: "main" } },
    ...{ MOVED: { parent: "SECRET" }, AWAY: { parent: "main" }, FILED: { parent: "OTHER" } },
  };
  const { calls, log, recorded } = simulate(tree, {
    ...{ folder: "MOVED", waiting: ["GONE", "AWAY", "FILED", "IN"], denied: ["SECRET"], selected: ["OTHER"] },
  });
  await sweep(calls);
  expect(recorded.slice(0, 4)).toEqual([
    { folder: "MOVED", cursor: null, gone: true },
    { folder: "GONE", cursor: null, gone: true },
    { folder: "AWAY", cursor: null, gone: true },
    // It lies in another selected folder now, whose own sweep reads it.
    { folder: "FILED", cursor: null, left: true },
  ]);
  expect(log.filter((line) => line.startsWith("list"))).toEqual(["list IN"]);
});

it("stops at a special location that nobody decided on, and enters one that is allowed", async () => {
  const tree = { R: { parent: "main" }, CAMERA: { parent: "R", special: "cameraroll" } };
  const first = simulate(tree);
  await sweep(first.calls);
  expect(first.stops).toEqual([{ reason: "unknown_location", location: "CAMERA" }]);
  expect([first.count.stored, first.log]).toEqual([0, ["get R", "list R"]]);
  const allowed = simulate(tree, { allowed: ["CAMERA"] });
  await sweep(allowed.calls);
  expect([allowed.stops, allowed.log.at(-1)]).toEqual([[], "list CAMERA"]);
  const denied = simulate(tree, { denied: ["CAMERA"] });
  await sweep(denied.calls);
  expect([denied.stops, denied.count.complete]).toEqual([[], 1]);
  const root = simulate({ R: { parent: "main", special: "photos" } });
  await sweep(root.calls);
  expect(root.stops).toEqual([{ reason: "unknown_location", location: "R" }]);
});

it("hands a folder that it did not begin back with its place, so that it comes first in the next hour", async () => {
  const names = Array.from({ length: 9 }, (_, i) => `R${i}`);
  const { calls, count } = simulate(Object.assign({}, ...names.map((name) => chain(name, 12))), {}, names);
  await sweep(calls);
  expect(count.untouched).toBeGreaterThan(0);
  expect(count.complete + count.untouched).toBe(9);
});

it("keeps one failing root from stopping the others", async () => {
  const names = ["R0", "R1", "R2"];
  const { calls, count } = simulate(Object.assign({}, ...names.map((name) => chain(name, 1))), {}, names);
  const begin = calls.begin;
  calls.begin = async (job) => {
    if (job.job_id === "R0") throw new Error("lost");
    return begin(job);
  };
  const report = await sweep(calls);
  expect(count.complete).toBe(2);
  expect(report).toMatchObject({ jobs: 3, complete: 2, failed: 1 });
});
