// The bounds of one invocation: at most 40 of the 50 outgoing requests on Workers Free (EDGE-07), no work that is
// dropped, and no request for anything in or below a folder that is excluded.
import { expect, it } from "vitest";
import { DriveError, type DriveFailure } from "../src/drive.ts";
import type { Answer, PageArgs, Question, Recorded } from "../src/operations.ts";
import { LIMITS, type SweepCalls, sweep } from "../src/sweep.ts";

type Folder = {
  parent: string | null;
  pages?: number;
  special?: string;
  error?: DriveFailure;
  closed?: DriveFailure;
  fails?: number;
};
type Root = {
  folder?: string;
  denied?: string[];
  selected?: string[];
  allowed?: string[];
  waiting?: string[];
  /** The selected folders that have an Inbox purpose. */
  inbox?: string[];
  /** The selected folders that counted as deleted or excluded until now. */
  stopped?: string[];
  /** The selected folders of which only the way up is tested. */
  check?: string[];
  /** What is asked after the last folder, and at once when `asking` is set. */
  ask?: Question[];
  asking?: boolean;
};
/** A drive as a list of folders, and one selected folder R (or more) with the part of the database that a sweep needs. */
function simulate(folders: Record<string, Folder>, root: Root = {}, roots = ["R"]) {
  const log: string[] = [];
  const count = { requests: 0, begun: 0, stored: 0, complete: 0, paused: 0, untouched: 0, stopped: 0 };
  const stops: object[] = [];
  const errors: (string | null)[] = [];
  const recorded: PageArgs[] = [];
  const answered: Answer[][] = [];
  const resumed: string[][] = [];
  const state = new Map(
    roots.map((name) => [
      name,
      {
        folder: root.folder ?? name,
        waiting: [...(root.waiting ?? [])],
        failed: [] as string[],
        again: false,
        ask: [...(root.ask ?? [])],
      },
    ]),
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
        ...{
          outcome: root.check?.includes(job_id) ? ("check" as const) : ("scan" as const),
          connection_id: "C",
          provider: "google_drive",
          drive_ref: "main",
          root_item_ref: job_id,
        },
        ...{ folder: state.get(job_id)?.folder as string, cursor: null },
        inbox: (root.inbox ?? []).includes(job_id),
        ...{ stopped: root.stopped ?? [], ask: root.asking ? (root.ask ?? []) : null },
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
      readItem: async (ref) => {
        count.requests += 1;
        log.push(`item ${ref}`);
        const item = folders[ref];
        if (!item) throw new DriveError("missing");
        if (item.closed) throw new DriveError(item.closed);
        return { parent: item.parent, special: null };
      },
      readPage: async (ref, cursor) => {
        count.requests += 1;
        log.push(`list ${ref}`);
        const folder = folders[ref];
        if (folder?.closed && (folder.fails ?? Number.POSITIVE_INFINITY) > 0) {
          if (folder.fails) folder.fails -= 1;
          throw new DriveError(folder.closed);
        }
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
      const place = state.get(job_id);
      if (!place) throw new Error(job_id);
      if ("failed" in page) place.failed.push(page.folder);
      if ("path" in page) {
        if (page.next) return { outcome: "continue", registered: 0, folder: page.folder, cursor: page.next };
        place.waiting.push(...page.folders.filter((ref) => !root.selected?.includes(ref)));
      }
      if (place.waiting.length === 0 && place.failed.length > 0) {
        if (place.again) return { outcome: "later", registered: 0 };
        place.again = true;
        place.waiting = place.failed.splice(0);
      }
      const next = place.waiting.shift();
      if (next) return { outcome: "continue", registered: 0, folder: next, cursor: null };
      if (place.ask.length > 0) return { outcome: "ask", registered: 0, ask: place.ask };
      count.complete += 1;
      return { outcome: "complete", registered: 0 };
    },
    answer: async ({ job_id }, answers) => {
      count.requests += 1;
      answered.push(answers);
      const place = state.get(job_id);
      if (!place) throw new Error(job_id);
      place.ask = place.ask.filter(({ ref }) => !answers.some((answer) => answer.ref === ref));
      if (place.ask.length > 0) return { outcome: "ask", registered: 0, ask: place.ask };
      count.complete += 1;
      return { outcome: "complete", registered: 0 };
    },
    resume: async (_job, path) => {
      count.requests += 1;
      resumed.push(path);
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
  return { calls, count, log, stops, errors, recorded, answered, resumed };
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
    { folder: "MOVED", cursor: null, skipped: true },
    { folder: "GONE", cursor: null, skipped: true },
    { folder: "AWAY", cursor: null, skipped: true },
    // It lies in another selected folder now, whose own sweep reads it.
    { folder: "FILED", cursor: null, skipped: true },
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

it("goes on without a folder that cannot be listed, tries it again after the others and leaves it for the next hour", async () => {
  const tree = {
    ...{ R: { parent: "main" }, SHUT: { parent: "R", closed: "not_readable" as const }, OPEN: { parent: "R" } },
  };
  const { calls, log, recorded, errors, count } = simulate(tree);
  const report = await sweep(calls);
  // The question about the selected folder shows that the provider answers, and that the fault is in the one folder.
  expect(log).toEqual(["get R", "list R", "list SHUT", "get R", "list OPEN", "list SHUT", "get R"]);
  expect(recorded.slice(1).map((page) => [page.folder, "failed" in page])).toEqual([
    ["SHUT", true],
    ["OPEN", false],
    ["SHUT", true],
  ]);
  expect([errors, count.paused, report.paused, report.failed]).toEqual([[], 0, 1, 0]);
});

it("reads a folder that could be listed at the second try", async () => {
  const { calls, count } = simulate({
    ...{ R: { parent: "main" }, SHUT: { parent: "R", closed: "unavailable", fails: 1 }, IN: { parent: "SHUT" } },
  });
  await sweep(calls);
  expect([count.complete, count.stored]).toEqual([1, 4]);
});

it("does not blame a folder when the provider answers nothing at all", async () => {
  const tree: Record<string, Folder> = { R: { parent: "main" }, SHUT: { parent: "R", closed: "unavailable" } };
  const { calls, recorded, errors } = simulate(tree);
  const open = calls.open;
  calls.open = (scan) => {
    const reader = open(scan);
    return {
      ...reader,
      readPage: (ref, cursor) => {
        if (ref === "SHUT") (tree.R as Folder).error = "unavailable";
        return reader.readPage(ref, cursor);
      },
    };
  };
  await sweep(calls);
  expect([recorded.length, errors]).toEqual([1, ["unavailable"]]);
});

it("does not blame a folder when the sign-in has expired", async () => {
  const { calls, recorded, errors } = simulate({
    ...{ R: { parent: "main" }, SHUT: { parent: "R", closed: "not_permitted" } },
  });
  await sweep(calls);
  expect([recorded.length, errors]).toEqual([1, ["not_permitted"]]);
});

it("leaves one folder out, and not the selected one, when the two ways together need more than a run has", async () => {
  const tree = { ...chain("R", 19), ...chain("DEEP", 20, "R"), IN: { parent: "R" } };
  const { calls, recorded, stops, count } = simulate(tree, { folder: "DEEP", waiting: ["IN"] });
  await sweep(calls);
  expect(stops).toEqual([]);
  expect(recorded[0]).toEqual({ folder: "DEEP", cursor: null, failed: true });
  expect(count.requests).toBeLessThanOrEqual(LIMITS.requests);
});

it("gives the folder without an Inbox that waited longest its way up and a page, also when Inbox folders fill the run", async () => {
  const inbox = Array.from({ length: 8 }, (_, i) => `I${i}`);
  const tree = Object.assign({}, chain("K", 12), ...inbox.map((name) => chain(name, 3))) as Record<string, Folder>;
  for (const folder of Object.values(tree)) folder.pages = 50;
  const { calls, recorded, count } = simulate(tree, { inbox }, ["K", ...inbox]);
  await sweep(calls);
  expect(recorded[0]?.folder).toBe("K");
  expect(recorded.filter((page) => page.folder.startsWith("I")).length).toBeGreaterThan(1);
  expect(count.requests).toBeLessThanOrEqual(LIMITS.requests);
  expect(count.paused).toBe(9);
});

it("goes on with that folder after the Inbox folders while requests are left", async () => {
  const tree = { K: { parent: "main", pages: 3 }, I0: { parent: "main" }, I1: { parent: "main" } };
  const { calls, log, count } = simulate(tree, { inbox: ["I0", "I1"] }, ["K", "I0", "I1"]);
  await sweep(calls);
  expect(log.filter((line) => line.startsWith("list"))).toEqual([
    ...["list K", "list I0", "list I1", "list K", "list K"],
  ]);
  expect(count.complete).toBe(3);
});

const question = (ref: string, ...below: string[]): Question => ({ ref, below });

it("asks by ID about what no listing showed, and follows the way up to the nearest selected folder", async () => {
  const tree = {
    ...{ R: { parent: "main" }, OTHER: { parent: "main" }, SUB: { parent: "OTHER" }, SECRET: { parent: "R" } },
    ...{ MOVED: { parent: "SUB" }, BACK: { parent: "R" }, LOOSE: { parent: "main" }, HIDDEN: { parent: "SECRET" } },
  };
  const ask = ["MOVED", "BACK", "LOOSE", "HIDDEN", "DELETED"].map((ref) => question(ref));
  const { calls, log, answered, count } = simulate(tree, { ask, denied: ["SECRET"], selected: ["OTHER"] });
  await sweep(calls);
  expect(answered).toEqual([
    [
      { ref: "MOVED", path: ["MOVED", "SUB", "OTHER"] },
      { ref: "BACK", path: ["BACK", "R"] },
      { ref: "LOOSE", gone: true, below: [] },
      { ref: "HIDDEN", gone: true, below: [] },
      { ref: "DELETED", gone: true, below: [] },
    ],
  ]);
  expect(count.complete).toBe(1);
  expect(log.join()).not.toContain("SECRET");
});

it("looks for the files of a folder that is gone before it says so", async () => {
  const tree = { R: { parent: "main" }, OTHER: { parent: "main" }, A: { parent: "OTHER" } };
  const { calls, answered } = simulate(tree, { ask: [question("OLD", "A", "B")], selected: ["OTHER"] });
  await sweep(calls);
  expect(answered).toEqual([
    [
      {
        ...{ ref: "OLD", gone: true },
        below: [
          { ref: "A", path: ["A", "OTHER"] },
          { ref: "B", gone: true },
        ],
      },
    ],
  ]);
});

it("reads on up to the root of the drive when the folder above counted as deleted or excluded", async () => {
  const tree = { R: { parent: "main" }, TOP: { parent: "main" }, AGAIN: { parent: "TOP" }, A: { parent: "AGAIN" } };
  const root = { ask: [question("A")], selected: ["AGAIN"], stopped: ["AGAIN"] };
  const whole = simulate(tree, root);
  await sweep(whole.calls);
  expect(whole.answered).toEqual([[{ ref: "A", path: ["A", "AGAIN", "TOP", "main"] }]]);
  const still = simulate(tree, { ...root, denied: ["TOP"] });
  await sweep(still.calls);
  expect(still.answered).toEqual([[{ ref: "A", gone: true, below: [] }]]);
});

it("says that one item got no answer while the provider answers, and blames nothing when it answers nobody", async () => {
  const tree: Record<string, Folder> = {
    ...{ R: { parent: "main" }, BAD: { parent: "R", closed: "unavailable" }, GOOD: { parent: "R" } },
  };
  const { calls, answered } = simulate(tree, { ask: [question("BAD"), question("GOOD")], asking: true });
  await sweep(calls);
  expect(answered).toEqual([
    [
      { ref: "BAD", failed: true },
      { ref: "GOOD", path: ["GOOD", "R"] },
    ],
  ]);
  const down = simulate(tree, { ask: [question("GOOD"), question("BAD")], asking: true });
  const open = down.calls.open;
  down.calls.open = (scan) => {
    const reader = open(scan);
    return {
      ...reader,
      readItem: (ref) => {
        if (ref === "BAD") (tree.R as Folder).error = "unavailable";
        return reader.readItem(ref);
      },
    };
  };
  await sweep(down.calls);
  // What was found before is kept, and the next run asks again about the rest.
  expect([down.answered, down.errors]).toEqual([[[{ ref: "GOOD", path: ["GOOD", "R"] }]], ["unavailable"]]);
});

it("leaves the questions for which no request is left to the next run, which begins with them", async () => {
  const names = Array.from({ length: 60 }, (_, i) => `F${i}`);
  const tree = Object.fromEntries([["R", { parent: "main" }], ...names.map((name) => [name, { parent: "R" }])]);
  const ask = names.map((name) => question(name));
  const first = simulate(tree, { ask: ask.slice(0, 50), asking: true });
  await sweep(first.calls);
  expect(first.count.requests).toBeLessThanOrEqual(LIMITS.requests);
  expect([first.errors, first.answered.length, first.count.complete]).toEqual([[null], 1, 0]);
  const next = simulate(tree, { ask: ask.slice(40, 50), asking: true });
  await sweep(next.calls);
  expect([next.count.stored, next.answered[0]?.length, next.count.complete]).toEqual([0, 10, 1]);
});

it("does not come back for ever to an item whose way takes more than a run has", async () => {
  const tree = { ...chain("R", 19), ...chain("DEEP", 21, "OTHER"), OTHER: { parent: "main" } };
  const { calls, answered, count } = simulate(tree, { ask: [question("DEEP")], selected: ["OTHER"], asking: true });
  await sweep(calls);
  expect([answered[0], count.complete]).toEqual([[{ ref: "DEEP", failed: true }], 1]);
  expect(count.requests).toBeLessThanOrEqual(LIMITS.requests);
});

it("tests only the way up of a folder that was stopped", async () => {
  const tree = { R: { parent: "TOP" }, TOP: { parent: "main" } };
  const whole = simulate(tree, { check: ["R"] });
  expect(await sweep(whole.calls)).toMatchObject({ resumed: 1, stopped: 0 });
  expect([whole.resumed, whole.log]).toEqual([[["R", "TOP", "main"]], ["get R", "get TOP"]]);
  const still = simulate(tree, { check: ["R"], denied: ["TOP"] });
  await sweep(still.calls);
  expect([still.resumed, still.stops, still.log]).toEqual([
    [],
    [{ reason: "excluded", path: ["R", "TOP"] }],
    ["get R"],
  ]);
});
