import { expect, it } from "vitest";
import { summarize } from "./summary.ts";

const file = (name: string, ...statuses: string[]) => ({
  name,
  assertionResults: statuses.map((status) => ({ status, fullName: "x" })),
});
const root = "/repo";

it("totals each layer and reports a layer without tests as NOT_RUN, never as passed", () => {
  const summary = summarize(
    [file("/repo/ops/a.db.test.ts", "passed", "passed"), file("/repo/packages/b.unit.test.ts", "passed", "failed")],
    { root, commit: "abc", time: "2026-12-30T00:00:00Z", run: "1", l0: "PASSED" },
  );
  expect(summary.layers).toEqual({
    L0: { status: "PASSED" },
    L1: { status: "FAILED", passed: 1, failed: 1, other: 0 },
    L2: { status: "PASSED", passed: 2, failed: 0, other: 0 },
    L3: { status: "NOT_RUN", passed: 0, failed: 0, other: 0 },
    L4: { status: "NOT_RUN", passed: 0, failed: 0, other: 0 },
  });
  expect(summary).toMatchObject({ commit: "abc", evidence_class: "simulation", checker: "builder self-check" });
});

it("counts a skipped test as a failure of the layer, because a test is never skipped to get a green run", () => {
  const summary = summarize([file("/repo/ops/a.db.test.ts", "passed", "skipped")], {
    root,
    commit: "abc",
    time: "t",
    run: "1",
    l0: "PASSED",
  });
  expect(summary.layers.L2).toEqual({ status: "FAILED", passed: 1, failed: 0, other: 1 });
});
