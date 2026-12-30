import { describe, expect, it } from "vitest";
import { selectLayers } from "./select-suites.ts";

describe("suite selection by changed paths", () => {
  it.each([
    [["docs/development/a.md"], ["L1"]],
    [["packages/contracts/src/envelope.ts"], ["L1", "L3"]],
    [["ops/db/migrations/0002_x.sql"], ["L1", "L2", "L3"]],
    [["packages/data-access/src/index.ts"], ["L1", "L2", "L3"]],
    [["apps/api/src/index.ts"], ["L1", "L2", "L3"]],
    [["apps/web/src/main.tsx"], ["L1", "L3", "L4"]],
    [["package-lock.json"], ["L1", "L2", "L3", "L4"]],
    [["some/unknown/file"], ["L1", "L2", "L3", "L4"]],
    [[], ["L1", "L2", "L3", "L4"]],
  ])("%j selects %j", (paths, layers) => {
    expect(selectLayers(paths)).toEqual(layers);
  });
});
