// Fetches the pinned fixture files from this repository's own history until the requirements track is merged.
// The digests in fixtures.lock.json decide whether they are accepted. No credential is needed.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cacheRoot, lock, repositoryRoot, verifyDigest } from "./index.ts";

const git = (...args: string[]) => execFileSync("git", args, { cwd: repositoryRoot, maxBuffer: 1 << 26 });

const missing = Object.entries(lock.sha256).filter(
  ([path]) => !existsSync(join(repositoryRoot, path)) && !existsSync(join(cacheRoot, path)),
);
if (missing.length > 0) {
  try {
    git("cat-file", "-e", `${lock.commit}^{commit}`);
  } catch {
    const shallow = git("rev-parse", "--is-shallow-repository").toString().trim() === "true";
    git("fetch", "--quiet", ...(shallow ? ["--depth=1"] : []), "origin", lock.commit);
  }
  for (const [path, digest] of missing) {
    const content = git("show", `${lock.commit}:${path}`);
    verifyDigest(content, digest);
    mkdirSync(dirname(join(cacheRoot, path)), { recursive: true });
    writeFileSync(join(cacheRoot, path), content);
  }
}
console.log(`fixtures ready, ${missing.length} file(s) fetched from ${lock.commit.slice(0, 7)}`);
