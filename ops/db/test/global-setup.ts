import { execFileSync } from "node:child_process";
import { connection, withClient } from "../src/connect.ts";
import { buildTemplate } from "../src/test-stack.ts";

// Starts the container stack when it is not running. In CI the workflow starts it first, so that a start failure
// is a step of its own. Then builds the template database once for the whole run.
let built: Promise<void> | undefined;

export default async function setup() {
  try {
    await withClient(connection("postgres", "postgres"), (client) => client.query("select 1"));
  } catch {
    execFileSync("docker", ["compose", "up", "-d", "--wait"], { stdio: "inherit" });
  }
  built ??= buildTemplate();
  await built;
}
