// Chooses the test layers of the fast workflow from the changed paths. An unknown path selects everything.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export type Layer = "L1" | "L2" | "L3" | "L4";
const ALL: Layer[] = ["L1", "L2", "L3", "L4"];

const MAP: [prefix: RegExp, layers: Layer[]][] = [
  [/^(?:docs\/|README\.md$|LICENSE$)/, ["L1"]],
  [/^packages\/(?:contracts|simulators)\//, ["L1", "L3"]],
  [/^apps\/web\//, ["L1", "L3", "L4"]],
  // The interface over a change of the service or of the database is tested in the full workflow.
  [/^apps\//, ["L1", "L2", "L3"]],
  [/^packages\/(?:data-access|fixtures)\//, ["L1", "L2", "L3"]],
  [/^ops\/db\//, ["L1", "L2", "L3"]],
];

export function selectLayers(paths: string[]): Layer[] {
  if (paths.length === 0) return ALL;
  const chosen = new Set<Layer>();
  for (const path of paths) {
    for (const layer of MAP.find(([prefix]) => prefix.test(path))?.[1] ?? ALL) chosen.add(layer);
  }
  return ALL.filter((layer) => chosen.has(layer));
}

function changedPaths(base: string): string[] {
  try {
    const out = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8", stdio: "pipe" });
    return out.split("\n").filter(Boolean);
  } catch {
    return []; // unknown base: run everything
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2] ?? "";
  const layers = selectLayers(/^[\w./-]+$/.test(base) ? changedPaths(base) : []);
  console.log(layers.map((layer) => `--project=${layer}`).join(" "));
}
