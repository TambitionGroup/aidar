import { describe, expect, it } from "vitest";
import { loadFixtures, parseFixtures } from "../src/index.ts";

describe("fixture loader", () => {
  it("reads the published file and returns a fixture by its shared ID", () => {
    const set = loadFixtures();
    expect(set.document).toMatch(/RC9/);
    expect(set.get("FX-TENANTS").id).toBe("FX-TENANTS");
  });

  it("refuses an ID that is not published instead of inventing a case", () => {
    expect(() => loadFixtures().get("FX-NOT-PUBLISHED")).toThrow(/requirements track/);
  });

  it("gives read-only fixtures", () => {
    const tenants = loadFixtures().get("FX-TENANTS") as { title: string };
    expect(() => {
      tenants.title = "changed";
    }).toThrow(TypeError);
  });

  it("refuses a file with a changed digest", () => {
    expect(() => parseFixtures("{}", "0".repeat(64))).toThrow(/digest/);
  });
});
