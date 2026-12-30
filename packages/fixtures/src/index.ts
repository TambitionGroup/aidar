// The one loader for the published synthetic fixtures (TEST-06). Read-only.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import lock from "../fixtures.lock.json" with { type: "json" };

export const repositoryRoot = resolve(import.meta.dirname, "../../..");
export const cacheRoot = join(repositoryRoot, ".cache/fixtures", lock.commit);
export { lock };

export type Fixture = { readonly id: string; readonly title: string } & Readonly<Record<string, unknown>>;
export type FixtureSet = { document: string; ids: string[]; get(id: string): Fixture };

/** The merged file when the requirements track is merged, otherwise the pinned copy fetched by `npm run fixtures:fetch`. */
export function locate(path: string): string {
  const found = [repositoryRoot, cacheRoot].map((root) => join(root, path)).find(existsSync);
  if (!found) throw new Error(`${path} is not present. Run: npm run fixtures:fetch`);
  return found;
}

export function verifyDigest(content: string | Buffer, expected: string | undefined): void {
  const actual = createHash("sha256").update(content).digest("hex");
  if (actual !== expected) throw new Error("the fixture digest differs from fixtures.lock.json");
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) freeze(inner);
  }
  return value;
}

export function parseFixtures(content: string, expectedDigest: string): FixtureSet {
  verifyDigest(content, expectedDigest);
  const file = freeze(JSON.parse(content)) as { document: string; fixtures: Fixture[] };
  const byId = new Map(file.fixtures.map((fixture) => [fixture.id, fixture]));
  return {
    document: file.document,
    ids: [...byId.keys()],
    get(id) {
      const fixture = byId.get(id);
      if (!fixture) throw new Error(`${id} is not published. Request it from the requirements track.`);
      return fixture;
    },
  };
}

export function loadFixtures(): FixtureSet {
  return parseFixtures(
    readFileSync(locate(lock.fixtures), "utf8"),
    lock.sha256[lock.fixtures as keyof typeof lock.sha256],
  );
}
