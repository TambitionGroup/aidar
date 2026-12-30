// Runs the published fixture checker of the requirements track. It checks the definitions, not Aidar.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { loadFixtures, locate, lock, verifyDigest } from "./index.ts";

const checker = locate(lock.checker);
verifyDigest(readFileSync(checker), lock.sha256[lock.checker as keyof typeof lock.sha256]);
console.log(`${loadFixtures().ids.length} fixtures at ${lock.commit.slice(0, 7)}`);
execFileSync("python3", ["-I", checker, locate(lock.fixtures)], { stdio: "inherit" });
