import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const here = fileURLToPath(new URL(".", import.meta.url));
const phone = ["(416) ", "967", "-1111"].join(""); // invented

describe("pre-push check", () => {
  let root = "";
  let work = "";
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const commit = (file: string, text: string) => {
    writeFileSync(join(work, file), text);
    git("add", "-A");
    git("commit", "-q", "-m", "change");
  };
  const install = () => spawnSync("sh", ["ops/checks/install-pre-push.sh"], { cwd: work, encoding: "utf8" });
  const push = (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync("git", ["push", ...args], { cwd: work, encoding: "utf8" });
    return { status, out: stdout + stderr };
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "push-"));
    work = join(root, "work");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(root, "remote.git")]);
    execFileSync("git", ["init", "-q", "-b", "main", work]);
    git("config", "user.name", "t");
    git("config", "user.email", "t@example.com");
    git("config", "commit.gpgsign", "false");
    git("remote", "add", "origin", join(root, "remote.git"));
    mkdirSync(join(work, "ops/checks"), { recursive: true });
    for (const file of ["forbidden-content.ts", "pre-push", "install-pre-push.sh"]) {
      copyFileSync(join(here, file), join(work, "ops/checks", file));
    }
    commit("a.md", "first\n");
    git("push", "-q", "-u", "origin", "main");
    expect(install().status).toBe(0);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("lets clean commits and the removal of a branch pass", () => {
    git("checkout", "-q", "-b", "step");
    commit("a.md", "second\n");
    expect(push("origin", "step").status).toBe(0);
    expect(push("origin", "--delete", "step").status).toBe(0);
  });

  it("stops a private value before it leaves, also when a later commit removed it", () => {
    git("checkout", "-q", "-b", "step");
    commit("a.md", `${phone}\n`);
    commit("a.md", "first\n");
    const { status, out } = push("origin", "step");
    expect(status).not.toBe(0);
    expect(out).toContain("a.md:1 phone-number");
    expect(out).not.toContain("967");
    expect(git("ls-remote", "origin", "step")).toBe("");
  });

  it("works on a branch that does not hold the check", () => {
    git("checkout", "-q", "--orphan", "old");
    git("rm", "-rfq", ".");
    commit("b.md", `${phone}\n`);
    const { status, out } = push("origin", "old");
    expect(status).not.toBe(0);
    expect(out).toContain("b.md:1 phone-number");
  });

  it("scans when the path of the temporary folder holds a link, as on macOS", () => {
    mkdirSync(join(root, "real"));
    symlinkSync(join(root, "real"), join(root, "tmp"));
    commit("a.md", `${phone}\n`);
    const { status, stderr } = spawnSync("git", ["push", "origin", "main"], {
      cwd: work,
      encoding: "utf8",
      env: { ...process.env, TMPDIR: join(root, "tmp") },
    });
    expect(status).not.toBe(0);
    expect(stderr).toContain("a.md:1 phone-number");
  });

  it("scans commits that came from another remote", () => {
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(root, "private.git")]);
    git("remote", "add", "private", join(root, "private.git"));
    git("checkout", "-q", "-b", "step");
    commit("a.md", `${phone}\n`);
    git("push", "-q", "--no-verify", "private", "step");
    expect(push("origin", "step").out).toContain("a.md:1 phone-number");
    expect(git("ls-remote", "origin", "step")).toBe("");
  });

  it("scans the message of a tag", () => {
    git("tag", "-a", "v1", "-m", `call ${phone}`);
    const { status, out } = push("origin", "v1");
    expect(status).not.toBe(0);
    expect(out).toContain("phone-number");
    git("tag", "-a", "v2", "-m", "clean");
    expect(push("origin", "v2").status).toBe(0);
  });

  it("does not install into a folder that other repositories share", () => {
    mkdirSync(join(root, "shared"));
    git("config", "core.hooksPath", join(root, "shared"));
    expect(install().status).not.toBe(0);
    expect(existsSync(join(root, "shared/pre-push"))).toBe(false);
  });

  it("can be installed again, and never replaces a hook of somebody else", () => {
    expect(install().status).toBe(0);
    writeFileSync(join(work, ".git/hooks/pre-push"), "#!/bin/sh\nexit 0\n");
    expect(install().status).not.toBe(0);
  });
});
