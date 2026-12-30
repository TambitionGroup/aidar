// Machine-readable summary of a full run (TEST-13). It holds identifiers and counts only.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { pathToFileURL } from "node:url";

type Status = "NOT_RUN" | "BLOCKED" | "FAILED" | "PASSED";
type TestFile = { name: string; assertionResults: { status: string }[] };
type Context = { root: string; commit: string; time: string; run: string; l0: Status };
type LayerTotal = { status: Status; passed?: number; failed?: number; other?: number };

const LAYERS: [layer: string, file: RegExp][] = [
  ["L1", /\.unit\.test\.ts$/],
  ["L2", /\.db\.test\.ts$/],
  ["L3", /\.handler\.test\.ts$/],
  ["L4", /\.interface\.test\.ts$/],
];

export function summarize(files: TestFile[], context: Context) {
  const layers: Record<string, LayerTotal> = { L0: { status: context.l0 } };
  const suites: Record<string, LayerTotal> = {};
  for (const [layer, pattern] of LAYERS) {
    const total = { status: "NOT_RUN" as Status, passed: 0, failed: 0, other: 0 };
    for (const file of files.filter((f) => pattern.test(f.name))) {
      const count = { passed: 0, failed: 0, other: 0 };
      for (const { status } of file.assertionResults) {
        count[status === "passed" || status === "failed" ? status : "other"]++;
      }
      const status: Status = count.failed + count.other === 0 && count.passed > 0 ? "PASSED" : "FAILED";
      suites[relative(context.root, file.name)] = { status, ...count };
      total.passed += count.passed;
      total.failed += count.failed;
      total.other += count.other;
      total.status = total.status === "FAILED" || status === "FAILED" ? "FAILED" : "PASSED";
    }
    layers[layer] = total;
  }
  return {
    commit: context.commit,
    time_utc: context.time,
    run: context.run,
    evidence_class: "simulation",
    checker: "builder self-check",
    layers,
    suites,
    acceptance_cases: [], // A builder run moves no acceptance case (TEST-03).
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reportPath = "test-results/vitest.json";
  const report = existsSync(reportPath)
    ? (JSON.parse(readFileSync(reportPath, "utf8")) as { testResults: TestFile[] })
    : { testResults: [] };
  const summary = summarize(report.testResults, {
    root: process.cwd(),
    commit: process.env.AIDAR_COMMIT ?? "local",
    time: new Date().toISOString(),
    run: process.env.GITHUB_RUN_ID ?? "local",
    l0: (process.env.AIDAR_L0 as Status | undefined) ?? "NOT_RUN",
  });
  const text = JSON.stringify(summary, null, 2);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/summary.json", `${text}\n`);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`json\n${text}\n\`\`\`\n`);
  }
  if (Object.values(summary.layers).some((layer) => layer.status === "FAILED")) process.exit(1);
}
