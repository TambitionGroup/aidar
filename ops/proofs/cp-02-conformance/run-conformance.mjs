// CP-02, last part: the database base of step F-03 on a temporary branch of the Neon test project.
// Workflow logs of a public repository are public: child output is captured and redacted before it is printed.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { projectFromScopeRefusal, redact } from "../cp-01-02/guards.mjs";

const PREVIOUS = resolve(process.env.PREVIOUS_DIR);
const CURRENT = resolve(process.env.BASE_DIR);
const neonKey = process.env.NEON_KEY;
const privateValues = [neonKey].filter(Boolean);
const rows = [];

function hide(value) {
  privateValues.push(value);
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${value}`);
  return value;
}
const clean = (text) => redact(text, privateValues);
function record(check, status, detail = "") {
  const row = [check, status, clean(detail), new Date().toISOString()];
  rows.push(row);
  console.log(`${status.padEnd(8)} ${check}${detail ? ` | ${row[2]}` : ""}`);
}
function finish() {
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = rows.map((r) => `| ${r.map((c) => c.replaceAll("|", "/").replaceAll("\n", " ")).join(" | ")} |`);
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      ["| Check | Status | Detail | UTC |", "| --- | --- | --- | --- |", ...lines, ""].join("\n"),
    );
  }
  process.exit(rows.some((r) => r[1] !== "PASSED") ? 1 : 0);
}

async function nn(path, method = "GET", body) {
  const ask = () =>
    fetch(`https://console.neon.tech/api/v2${path}`, {
      method,
      headers: { authorization: `Bearer ${neonKey}`, accept: "application/json", "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  // A lost connection is tried again where a second call does no harm. A branch that is gone by then was deleted.
  const again = ["GET", "DELETE"].includes(method);
  let lost = false;
  const r = await ask().catch(async (e) => {
    if (!again) throw e;
    lost = true;
    await sleep(5000);
    return ask();
  });
  if (lost && method === "DELETE" && r.status === 404) return {};
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Neon ${r.status}: ${answer.message ?? ""}`);
  return answer;
}
async function settled(project) {
  for (let i = 0; i < 60; i++) {
    const { operations } = await nn(`/projects/${project}/operations?limit=20`);
    if (operations.every((o) => ["finished", "skipped", "cancelled", "failed"].includes(o.status))) return;
    await sleep(1000);
  }
  throw new Error("the provider did not finish its operations in time");
}

/** Runs one command of the database base. It gets only the connection strings it needs, never the API key. */
function run(base, args, env) {
  const { NEON_KEY, GITHUB_ACTIONS, GITHUB_STEP_SUMMARY, ...rest } = process.env;
  const r = spawnSync("node", args, { cwd: base, env: { ...rest, ...env }, encoding: "utf8", timeout: 300_000 });
  return { ok: r.status === 0, text: clean(`${r.stdout}${r.stderr}`).trim() };
}
function step(check, base, args, env) {
  const r = run(base, args, env);
  record(check, r.ok ? "PASSED" : "FAILED", r.text);
  if (!r.ok) throw new Stop();
}
/** A failed step ends its scenario. The next scenario still runs. */
class Stop extends Error {}

const CLI = "ops/db/src/cli.ts";
const ROWS = fileURLToPath(new URL("slice-rows.mjs", import.meta.url));
const SCALE = fileURLToPath(new URL("scale.config.mjs", import.meta.url));
const COPY = join(process.env.RUNNER_TEMP ?? tmpdir(), "rows-before.json");
// The conformance suite leaves its test schema behind. The release check refuses it, so it goes before a check.
// Its synthetic rows stay. This runs only on the temporary branch.
const DROP_TEST_SCHEMA = `import pg from "pg";
const c = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
try { await c.connect(); await c.query("begin; set local role aidar_ddl; drop schema conformance cascade; commit");
  const { rows } = await c.query("select count(*)::int as n from ops.schema_migration"); console.log("removed, " + rows[0].n + " migrations in the ledger"); }
catch (e) { console.log("database error " + e.code); process.exitCode = 1; } finally { await c.end().catch(() => {}); }`;

// The free plan allows ten branches at a time, so a temporary one is deleted after it passed, and lives for two hours at most.
async function temporaryBranch(project, label) {
  const made = await nn(`/projects/${project}/branches`, "POST", {
    branch: {
      name: `cp02-${label}-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`,
      expires_at: new Date(Date.now() + 2 * 3600e3).toISOString(),
    },
    endpoints: [{ type: "read_write", autoscaling_limit_min_cu: 0.25, autoscaling_limit_max_cu: 0.25 }],
  });
  const branch = hide(made.branch.id);
  await settled(project);
  const { databases } = await nn(`/projects/${project}/branches/${branch}/databases`);
  const db = databases[0];
  const address = new URL(
    hide(
      (
        await nn(
          `/projects/${project}/connection_uri?database_name=${db.name}&role_name=${db.owner_name}&branch_id=${branch}`,
        )
      ).uri,
    ),
  );
  address.searchParams.set("sslmode", "verify-full");
  const owner = hide(address.href);
  hide(decodeURIComponent(address.password));
  hide(address.hostname);
  const as = async (role) => {
    await settled(project); // the provider refuses a change while another one is running
    const { role: reset } = await nn(`/projects/${project}/branches/${branch}/roles/${role}/reset_password`, "POST");
    const url = new URL(owner);
    url.username = role;
    url.password = hide(reset.password);
    return hide(url.href);
  };
  record(`${label}: temporary branch of the test project`, "PASSED", "expires after 2 hours, 0.25 CU");
  // Only the branch that this run made, by its own ID. After a failure it stays until it expires, so that one can look.
  const remove = async () => {
    await settled(project);
    await nn(`/projects/${project}/branches/${branch}`, "DELETE");
    record(`${label}: temporary branch deleted`, "PASSED");
  };
  return { owner, as, ready: () => settled(project), remove };
}

/** Bootstrap, API passwords, migrations and release check with one version of the database base. */
async function install(label, base, target) {
  step(`${label}: bootstrap as the project default owner`, base, [CLI, "bootstrap"], { AIDAR_DB_URL: target.owner });
  const migrator = await target.as("aidar_migrator");
  const app = await target.as("aidar_app");
  await target.ready();
  record(`${label}: passwords of aidar_migrator and aidar_app set by the Neon API`, "PASSED");
  step(`${label}: second bootstrap, the roles still match the design`, base, [CLI, "bootstrap"], {
    AIDAR_DB_URL: target.owner,
  });
  step(`${label}: migrations as aidar_migrator`, base, [CLI, "migrate"], { AIDAR_DB_URL: migrator });
  step(`${label}: release check as aidar_migrator`, base, [CLI, "check"], { AIDAR_DB_URL: migrator });
  return { app, migrator };
}

function conformance(label, base, { app, migrator }) {
  suite(`${label}: conformance suite, Neon adapter`, base, ["--project", "PROVIDER"], {
    AIDAR_NEON_TEST_APP_URL: app,
    AIDAR_NEON_TEST_MIGRATOR_URL: migrator,
  });
}
/** The project's own cases with many rows, under the statement limit of the data access (8 seconds). */
function scale(label, base, { app, migrator }, owner) {
  const times = join(process.env.RUNNER_TEMP ?? tmpdir(), "scale-times.txt");
  rmSync(times, { force: true });
  const env = { SCALE_OWNER_URL: owner, SCALE_APP_URL: app, AIDAR_DB_URL: migrator, SCALE_TIMES: times };
  const measured = () => {
    try {
      return readFileSync(times, "utf8").trim().replace(/ ok$/gm, " ms").replaceAll("\n", ", ");
    } catch {
      return "nothing measured";
    }
  };
  const args = ["--config", SCALE];
  suite(`${label}: 20,000 files and 50,000 index rows, each call under 8 s`, base, args, env, {
    more: measured,
    chosen: 5,
  });
  // One local run of ten took five seconds for the daily run instead of less than one, so this case runs again.
  for (const nth of ["second", "third", "fourth"]) {
    rmSync(times, { force: true });
    suite(`${label}: 50,000 index rows, ${nth} time`, base, [...args, "daily-run"], env, { more: measured, chosen: 1 });
  }
}
/** Every test has to pass. Where a suite is run in part, `chosen` says how many tests that part has. */
function suite(check, base, args, env, { more, chosen } = {}) {
  const file = join(base, "provider-result.json");
  rmSync(file, { force: true });
  const tests = run(base, ["node_modules/.bin/vitest", "run", ...args, "--reporter=json", `--outputFile=${file}`], env);
  let result;
  try {
    result = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    record(check, "FAILED", `no result file: ${tests.text.slice(-1500)}`);
    throw new Stop();
  }
  for (const part of result.testResults) {
    if (part.message) console.log(clean(part.message).slice(0, 1500));
    for (const t of part.assertionResults) {
      const why =
        t.status === "passed"
          ? ""
          : `\n         ${clean((t.failureMessages ?? []).join("\n"))
              .split("\n")
              .slice(0, 12)
              .join("\n         ")}`;
      console.log(`  ${t.status} ${Math.round(t.duration ?? 0)} ms ${clean(t.title)}${why}`);
    }
  }
  const wanted = chosen ?? result.numTotalTests;
  const good = tests.ok && result.success && wanted > 0 && result.numPassedTests === wanted;
  const passed = `${result.numPassedTests} of ${wanted} tests passed`;
  record(check, good ? "PASSED" : "FAILED", more ? `${passed}: ${more()}` : passed);
  if (!good) throw new Stop();
}

async function upgrade(project) {
  const target = await temporaryBranch(project, "upgrade");
  const logins = await install("upgrade, previous version", PREVIOUS, target);
  conformance("upgrade, previous version", PREVIOUS, logins);
  const env = { AIDAR_DB_URL: logins.migrator };
  const drop = ["--input-type=module", "-e", DROP_TEST_SCHEMA];
  step("upgrade: test schema removed, synthetic rows kept", CURRENT, drop, env);
  step("upgrade: synthetic slice added with the previous version", PREVIOUS, [ROWS, "add", COPY], {
    ...env,
    CURRENT_DIR: CURRENT,
  });
  // The project default owner adds the roles that DD-04 and PA-02 bring, when the previous version has not got them.
  // The change set of DD-04 makes the roles of PA-02 as well.
  const has = (base, file) => existsSync(join(base, "ops/db/bootstrap", file));
  const brings = (file) => has(CURRENT, file) && !has(PREVIOUS, file);
  const [command] = [
    brings("0002_DD-04_eraser.sql") && "add-eraser",
    brings("0003_PA-02_marker_closer.sql") && "add-marker-closer",
  ].filter(Boolean);
  if (command)
    step(`upgrade: ${command} as the project default owner`, CURRENT, [CLI, command], { AIDAR_DB_URL: target.owner });
  step("upgrade: bootstrap of the new version changes nothing", CURRENT, [CLI, "bootstrap"], {
    AIDAR_DB_URL: target.owner,
  });
  step("upgrade: new migrations as aidar_migrator", CURRENT, [CLI, "migrate"], env);
  step("upgrade: release check as aidar_migrator", CURRENT, [CLI, "check"], env);
  step("upgrade: every row of the previous version is still there", CURRENT, [ROWS, "compare", COPY], env);
  conformance("upgrade", CURRENT, logins);
  await target.remove();
}
async function fresh(project) {
  const target = await temporaryBranch(project, "fresh");
  const logins = await install("fresh", CURRENT, target);
  conformance("fresh", CURRENT, logins);
  scale("fresh", CURRENT, logins, target.owner); // last, because it replaces the clock and gives the owner more rights
  await target.remove();
}

async function main() {
  if (!neonKey) {
    record("Neon key", "BLOCKED", "not stored");
    return finish();
  }
  const refusal = await nn("/projects?limit=100").then(
    () => "",
    (e) => e.message,
  );
  const project = hide(projectFromScopeRefusal(refusal));
  if ((await nn(`/projects/${project}`)).project.name !== "aidar-test")
    throw new Error("the key is scoped to another project");

  for (const scenario of [upgrade, fresh]) {
    try {
      await scenario(project);
    } catch (e) {
      if (!(e instanceof Stop)) record(`${scenario.name}: run`, "FAILED", e.message);
    }
  }
  finish();
}

main().catch((e) => {
  record("run", "FAILED", e.message);
  finish();
});
