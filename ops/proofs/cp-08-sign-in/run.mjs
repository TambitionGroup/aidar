// First part of CP-07 and CP-08: the real sign-in with Google and Microsoft, on the test environment only.
// "deploy" puts one pinned version on a workers.dev address, with a database branch of its own. "check" changes nothing
// there. The Owner enters every value of a provider in the Dashboard, and this program never reads one.
// Workflow logs of a public repository are public: print results, never names, addresses, IDs or keys.
import { spawn, spawnSync } from "node:child_process";
import { constants, publicEncrypt, randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  chooseAccount,
  planFromLimitProbe,
  projectFromScopeRefusal,
  redact,
  refuseForeignWorkers,
} from "../cp-01-02/guards.mjs";

const SCRIPT = "aidar-test";
const PROBE = "aidar-cp-probe";
const NEON_PROJECT = "aidar-test";
const BRANCH = "sign-in-test";
const NOT_ENTERED = "not-entered";
const CLI = "ops/db/src/cli.ts";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const { mode } = JSON.parse(readFileSync(here("plan.json"), "utf8"));
const base = resolve(process.env.BASE_DIR);
const cfToken = process.env.CF_TOKEN;
const neonKey = process.env.NEON_KEY;
const privateValues = [cfToken, neonKey].filter(Boolean);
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
/** Only the holder of the private key can read it. Nothing in it is a secret, but it stays out of the public log. */
function seal(what, text) {
  const key = { key: readFileSync(here("address-reader.pub.pem")), padding: constants.RSA_PKCS1_OAEP_PADDING };
  const part = (bytes) => publicEncrypt({ ...key, oaepHash: "sha256" }, bytes).toString("base64");
  const bytes = Buffer.from(text);
  const parts = Array.from({ length: Math.ceil(bytes.length / 300) }, (_, i) =>
    part(bytes.subarray(i * 300, i * 300 + 300)),
  );
  console.log(`${what}, sealed: ${parts.join(",")}`);
}
function finish() {
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = rows.map((r) => `| ${r.map((c) => c.replaceAll("|", "/").replaceAll("\n", " ")).join(" | ")} |`);
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      ["| Check | Status | Detail | UTC |", "| --- | --- | --- | --- |", ...lines, ""].join("\n"),
    );
  }
  process.exit(rows.some((r) => r[1] === "FAILED") ? 1 : 0);
}

async function cf(path, init = {}) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { authorization: `Bearer ${cfToken}`, ...init.headers },
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok && body.success !== false, status: r.status, errors: body.errors ?? [], result: body.result, body };
}
async function cfOk(path, init) {
  const r = await cf(path, init);
  if (!r.ok) throw new Error(`Cloudflare ${r.status}: ${r.errors.map((e) => `${e.code} ${e.message}`).join("; ")}`);
  return r.result;
}
async function nn(path, method = "GET", body) {
  const r = await fetch(`https://console.neon.tech/api/v2${path}`, {
    method,
    headers: { authorization: `Bearer ${neonKey}`, accept: "application/json", "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Neon ${r.status}: ${answer.message ?? ""}`);
  return answer;
}

/** Runs one program of the pinned version. It gets only the values it needs, never both provider keys. */
function run(command, args, env = {}) {
  const { NEON_KEY, CF_TOKEN, GITHUB_ACTIONS, GITHUB_STEP_SUMMARY, ...rest } = process.env;
  const r = spawnSync(command, args, { cwd: base, env: { ...rest, ...env }, encoding: "utf8", timeout: 300_000 });
  return { ok: r.status === 0, text: clean(`${r.stdout}${r.stderr}`).trim() };
}
function step(check, command, args, env, say = (text) => text) {
  const r = run(command, args, env);
  record(check, r.ok ? "PASSED" : "FAILED", r.ok ? say(r.text) : r.text.slice(-1500));
  if (!r.ok) finish();
}

/** Workers Free rejects an upload that sets a CPU limit. Nothing that could cost money is used on another plan. */
async function assertFree(account) {
  const form = new FormData();
  const metadata = { main_module: "worker.mjs", compatibility_date: "2026-12-01", limits: { cpu_ms: 10 } };
  form.set("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  const source = "export default { fetch: () => new Response(null, { status: 404 }) };";
  form.set("worker.mjs", new Blob([source], { type: "application/javascript+module" }), "worker.mjs");
  const answer = await cf(`/accounts/${account}/workers/scripts/${PROBE}`, { method: "PUT", body: form });
  if (planFromLimitProbe(answer) !== "FREE") throw new Error("the plan is not shown to be Workers Free");
  record("Workers plan is Free", "PASSED");
}

async function database(makeIt) {
  const refusal = await nn("/projects?limit=100").then(
    () => "",
    (e) => e.message,
  );
  const project = hide(projectFromScopeRefusal(refusal));
  if ((await nn(`/projects/${project}`)).project.name !== NEON_PROJECT)
    throw new Error("the key is of another project");
  const settled = async () => {
    for (let i = 0; i < 60; i++) {
      const { operations } = await nn(`/projects/${project}/operations?limit=20`);
      if (operations.every((o) => ["finished", "skipped", "cancelled", "failed"].includes(o.status))) return;
      await sleep(1000);
    }
    throw new Error("the provider did not finish its operations in time");
  };
  const { branches } = await nn(`/projects/${project}/branches`);
  let found = branches.find((b) => b.name === BRANCH);
  if (!found && !makeIt) throw new Error("the database branch of this test does not exist");
  if (!found) {
    const made = await nn(`/projects/${project}/branches`, "POST", {
      branch: { name: BRANCH },
      endpoints: [{ type: "read_write", autoscaling_limit_min_cu: 0.25, autoscaling_limit_max_cu: 0.25 }],
    });
    found = made.branch;
  }
  const branch = hide(found.id);
  await settled();
  const { databases } = await nn(`/projects/${project}/branches/${branch}/databases`);
  const [db] = databases;
  const query = `database_name=${db.name}&role_name=${db.owner_name}&branch_id=${branch}`;
  const address = new URL(hide((await nn(`/projects/${project}/connection_uri?${query}`)).uri));
  address.searchParams.set("sslmode", "verify-full");
  hide(decodeURIComponent(address.password));
  hide(address.hostname);
  const as = async (role) => {
    await settled(); // the provider refuses a change while another one is running
    const { role: reset } = await nn(`/projects/${project}/branches/${branch}/roles/${role}/reset_password`, "POST");
    const url = new URL(address);
    url.username = role;
    url.password = hide(reset.password);
    await settled();
    return hide(url.href);
  };
  return { owner: hide(address.href), as };
}

const secretNames = async (account) => {
  const r = await cf(`/accounts/${account}/workers/scripts/${SCRIPT}/secrets`);
  if (!r.ok && r.status !== 404) throw new Error(`the names of the settings cannot be read, HTTP ${r.status}`);
  return (r.result ?? []).map((one) => one.name);
};

async function deploy(account, origin) {
  const known = await secretNames(account);
  const target = await database(true);
  record("database branch of this test", "PASSED", "0.25 CU, inside the test project");
  step("bootstrap as the project default owner", "node", [CLI, "bootstrap"], { AIDAR_DB_URL: target.owner });
  const migrator = await target.as("aidar_migrator");
  const values = {
    AIDAR_ORIGIN: origin,
    AIDAR_CREDENTIAL_KEY: hide(randomBytes(32).toString("base64url")),
    ALLOWED_USERS: "none",
    GOOGLE_CLIENT_ID: NOT_ENTERED,
    GOOGLE_CLIENT_SECRET: NOT_ENTERED,
    MICROSOFT_CLIENT_ID: NOT_ENTERED,
    MICROSOFT_CLIENT_SECRET: NOT_ENTERED,
    MICROSOFT_SECRET_EXPIRES: NOT_ENTERED,
  };
  if (!known.includes("AIDAR_DATABASE_URL")) values.AIDAR_DATABASE_URL = await target.as("aidar_app");
  step("second bootstrap, the roles match the design", "node", [CLI, "bootstrap"], { AIDAR_DB_URL: target.owner });
  step("migrations as aidar_migrator", "node", [CLI, "migrate"], { AIDAR_DB_URL: migrator }, (text) => {
    const names = text.replace(/^applied: /, "").split(", ");
    return names.length > 1 ? `${names.length} migrations, the last one is ${names.at(-1)}` : text;
  });
  step("release check as aidar_migrator", "node", [CLI, "check"], { AIDAR_DB_URL: migrator });

  // The template of the repository with the three lines that belong to this deployment. Its comments fill whole lines.
  const template = readFileSync(join(base, "apps/api/wrangler.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const config = { ...JSON.parse(template), name: SCRIPT, workers_dev: true, preview_urls: false };
  const required = config.secrets.required;
  const missing = required.filter((name) => !known.includes(name));
  const unknown = missing.filter((name) => !(name in values));
  if (unknown.length) throw new Error(`no first value for ${unknown.join(", ")}`);
  const configFile = join(base, "apps/api/wrangler.test-environment.json");
  const secretsFile = join(process.env.RUNNER_TEMP ?? tmpdir(), "first-values.json");
  writeFileSync(configFile, JSON.stringify(config));
  // A value that stands there already is never touched: the Owner entered it.
  writeFileSync(secretsFile, JSON.stringify(Object.fromEntries(missing.map((name) => [name, values[name]]))), {
    mode: 0o600,
  });
  step("pages built", "npx", ["vite", "build", "--config", "apps/web/vite.config.ts"], {}, () => "");
  const args = ["wrangler", "deploy", "--config", configFile, "--minify", "--autoconfig=false", "--keep-vars"];
  if (missing.length) args.push("--secrets-file", secretsFile);
  try {
    const env = {
      CLOUDFLARE_API_TOKEN: cfToken,
      CLOUDFLARE_ACCOUNT_ID: account,
      WRANGLER_HIDE_BANNER: "true",
      CI: "1",
    };
    step("Worker and pages uploaded", "npx", args, env, (text) => /Total Upload: .*/.exec(text)?.[0] ?? "");
  } finally {
    rmSync(secretsFile, { force: true });
  }
  record(
    "settings",
    "PASSED",
    `${missing.length} first values written, ${required.length - missing.length} kept as they were`,
  );
  const { schedules } = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/schedules`);
  record("no schedule", (schedules ?? []).length === 0 ? "PASSED" : "FAILED");
  const address = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/subdomain`);
  const good = address.enabled === true && address.previews_enabled === false;
  record("one address, and none for a single version", good ? "PASSED" : "FAILED");
  seal("address", origin);
}

async function answers(origin) {
  let live = 0;
  for (let i = 0; i < 40 && live < 3; i++) {
    const r = await fetch(`${origin}/api/v1/session`).catch(() => null);
    live = r?.status === 401 ? live + 1 : 0;
    await r?.body?.cancel();
    if (live < 3) await sleep(live ? 500 : 5000);
  }
  record("a request without a sign-in is refused", live === 3 ? "PASSED" : "FAILED", "HTTP 401 expected");
  const page = await fetch(origin);
  const html = (await page.text()).includes("<html");
  record("the page of the app opens", page.status === 200 && html ? "PASSED" : "FAILED", `HTTP ${page.status}`);
  const robots = await fetch(`${origin}/mcp`, { method: "POST" });
  const { code } = await robots.json().catch(() => ({}));
  const said = `HTTP ${robots.status}, ${code ? `Aidar says ${code}` : "the answer is not from Aidar"}`;
  record("the tools are closed without a token", robots.status === 401 ? "PASSED" : "FAILED", said);
}

const PROVIDERS = {
  google: { name: "Google", host: "accounts.google.com", form: /^[\w-]+\.apps\.googleusercontent\.com$/ },
  microsoft: {
    name: "Microsoft",
    host: "login.microsoftonline.com",
    form: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
  },
};
/** Asks the provider for an answer without any page. Only a known client with a registered callback gets one. */
async function registered(check, address, callback) {
  const url = new URL(address);
  url.searchParams.set("prompt", "none");
  let r = await fetch(url, { redirect: "manual", headers: { accept: "text/html", "user-agent": "Mozilla/5.0" } });
  const path = [];
  for (let i = 0; i < 6 && r.headers.get("location"); i++) {
    const next = new URL(r.headers.get("location"), url);
    path.push(`${r.status} ${next.href.slice(0, 1500)}`);
    if (`${next.origin}${next.pathname}` === callback) {
      const error = next.searchParams.get("error") ?? "no error";
      record(check, "PASSED", `the provider answers to the own callback: ${error}`);
      return;
    }
    r = await fetch(next, { redirect: "manual", headers: { accept: "text/html", "user-agent": "Mozilla/5.0" } });
  }
  const page = await r.text();
  const codes = [
    ...new Set(
      page.match(/AADSTS\d+|redirect_uri_mismatch|unauthorized_client|invalid_client|deleted_client|invalid_request/g),
    ),
  ];
  const said =
    page.match(/(AADSTS\d+:|redirect_uri|unauthorized_client|invalid_request)[^<]{0,300}/g)?.slice(0, 4) ?? [];
  record(check, "FAILED", `HTTP ${r.status}, the provider says ${codes.join(", ") || "something else"}`);
  seal("detail", JSON.stringify({ check, path, title: /<title>([^<]*)/.exec(page)?.[1], said }).slice(0, 6000));
}

/** What can be seen without an account of anybody. The code that is sent back is not real, so nobody is signed in. */
async function provider(origin, id) {
  const { name, host, form } = PROVIDERS[id];
  const started = await fetch(`${origin}/api/v1/auth/${id}/start`, { redirect: "manual" });
  const to = new URL(started.headers.get("location") ?? "https://nowhere.invalid");
  const q = to.searchParams;
  const callback = `${origin}/auth/${id}/callback`;
  const good =
    started.status === 302 &&
    to.hostname === host &&
    q.get("scope") === "openid" &&
    q.get("response_type") === "code" &&
    q.get("code_challenge_method") === "S256" &&
    q.get("redirect_uri") === callback &&
    Boolean(q.get("state") && q.get("nonce"));
  record(
    `${name}: the sign-in starts with scope openid, PKCE, state, nonce and the own callback`,
    good ? "PASSED" : "FAILED",
  );
  const entered = form.test(q.get("client_id") ?? "");
  if (!entered) {
    const why =
      q.get("client_id") === NOT_ENTERED ? "not entered yet" : "has not the form of a client ID of this provider";
    record(`${name}: client ID`, "BLOCKED", why);
    return;
  }
  hide(q.get("client_id"));
  seal("detail", `${id} client ID ${q.get("client_id")}`);
  record(`${name}: client ID is entered`, "PASSED");
  // Microsoft gives no such answer on the address for all accounts, so the one for personal accounts is asked.
  const address = to.href.replace("/common/", "/consumers/");
  await registered(`${name}: knows this client and this callback`, address, callback);
  const login = started.headers.getSetCookie().find((one) => one.startsWith("__Host-aidar_login="));
  const made = new URLSearchParams({ code: "not-a-real-code", state: q.get("state") });
  const ended = await fetch(`${callback}?${made}`, { headers: { cookie: login?.split(";")[0] ?? "" } });
  const { code } = await ended.json().catch(() => ({}));
  // UNAVAILABLE means that the provider refused this deployment, which a wrong client secret causes. The other answer
  // does not prove the secret: a provider may look at the code first.
  const says = { UNAUTHENTICATED: "PASSED", UNAVAILABLE: "BLOCKED" }[code] ?? "FAILED";
  const detail = code === "UNAVAILABLE" ? "the provider refused the client, look at the client secret" : code;
  record(`${name}: a made-up code signs nobody in`, says, detail ?? `HTTP ${ended.status}`);
}

/** What the Worker says about its list when it starts: how many entries are valid, and how many are not. */
async function accessList(account, origin) {
  const { NEON_KEY, CF_TOKEN, GITHUB_ACTIONS, GITHUB_STEP_SUMMARY, ...rest } = process.env;
  const env = { ...rest, CLOUDFLARE_API_TOKEN: cfToken, CLOUDFLARE_ACCOUNT_ID: account, CI: "1" };
  const tail = spawn("npx", ["wrangler", "tail", SCRIPT, "--format", "json"], { cwd: base, env, detached: true });
  let heard = "";
  tail.stdout.on("data", (part) => {
    heard += part;
  });
  let found = null;
  for (let i = 0; i < 40 && !found; i++) {
    await sleep(1000);
    if (i > 5)
      await Promise.all([1, 2, 3, 4].map(() => fetch(`${origin}/api/v1/session`).then((r) => r.body?.cancel())));
    found = /access_list\W+valid\W+(\d+)\W+invalid\W+(\d+)/.exec(heard);
  }
  process.kill(-tail.pid);
  if (!found) return record("access list as the Worker reads it", "BLOCKED", `not heard, ${heard.length} characters`);
  const status = found[2] === "0" ? "PASSED" : "BLOCKED";
  record("access list as the Worker reads it", status, `${found[1]} valid entries, ${found[2]} invalid`);
}

/** A list that was entered as plain text can be counted by provider. Its entries are not printed. */
function listOf(bindings) {
  const list = bindings.find((b) => b.name === "ALLOWED_USERS");
  if (list?.type !== "plain_text") return `list is ${list?.type ?? "missing"}`;
  const entries = list.text
    .split(/[\n,;]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const count = (form) => entries.filter((entry) => form.test(entry)).length;
  const google = count(/^google:[A-Za-z0-9_-]{1,255}$/);
  const microsoft = count(/^microsoft:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,255}$/i);
  return `google ${google}, microsoft ${microsoft}, other text ${entries.length - google - microsoft}`;
}

/** When a setting was changed last, and whether each one is still a secret. Values are neither asked for nor printed. */
async function settings(account) {
  const { bindings = [] } = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/settings`);
  const names = [
    "AIDAR_ORIGIN",
    "AIDAR_DATABASE_URL",
    "AIDAR_CREDENTIAL_KEY",
    "ALLOWED_USERS",
    "MICROSOFT_SECRET_EXPIRES",
  ];
  for (const id of Object.keys(PROVIDERS))
    names.push(`${id.toUpperCase()}_CLIENT_ID`, `${id.toUpperCase()}_CLIENT_SECRET`);
  const kinds = bindings
    .filter((b) => names.includes(b.name) && b.type !== "secret_text")
    .map((b) => `${b.name} is ${b.type}`);
  const other = bindings.filter((b) => !names.includes(b.name)).length;
  const missing = names.filter((name) => !bindings.some((b) => b.name === name));
  const good = kinds.length + other + missing.length === 0;
  const detail = [
    ...kinds,
    missing.length ? `missing: ${missing.join(", ")}` : "",
    other ? `${other} with another name` : "",
  ];
  record("settings: all there, all secret", good ? "PASSED" : "BLOCKED", detail.filter(Boolean).join("; "));
  const { deployments = [] } = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/deployments`);
  const lines = [];
  for (const { created_on, versions } of deployments.slice(0, 8)) {
    const version = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/versions/${versions[0].version_id}`);
    lines.push(`${created_on.slice(0, 19)} ${listOf(version.resources?.bindings ?? [])}`);
  }
  record("last deployments and their access list", "PASSED", `${deployments.length} in all; ${lines.join("; ")}`);
}

async function cpu(account) {
  const query = `query($a: string, $s: string, $from: string, $to: string) { viewer { accounts(filter: {accountTag: $a}) {
    workersInvocationsAdaptive(limit: 1, filter: {scriptName: $s, datetime_geq: $from, datetime_leq: $to}) {
      sum { requests errors } quantiles { cpuTimeP50 cpuTimeP90 cpuTimeP99 cpuTimeP999 } } } } }`;
  const to = new Date();
  const variables = { a: account, s: SCRIPT, from: new Date(to - 24 * 3600e3).toISOString(), to: to.toISOString() };
  const init = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
  };
  const { body } = await cf("/graphql", init);
  const row = body.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive?.[0];
  if (!row) return record("CPU time of the last 24 hours", "BLOCKED", "no numbers yet");
  const { cpuTimeP50, cpuTimeP90, cpuTimeP99, cpuTimeP999 } = row.quantiles;
  const times = { p50: cpuTimeP50, p90: cpuTimeP90, p99: cpuTimeP99, "p99.9": cpuTimeP999 };
  const ms = Object.entries(times).map(([name, us]) => `${name} ${(us / 1000).toFixed(2)} ms`);
  const text = `${row.sum.requests} requests, ${row.sum.errors} errors, ${ms.join(", ")}`;
  record("CPU time of the last 24 hours", "PASSED", text);
}

async function main() {
  if (!cfToken || !neonKey) throw new Error("a key of the test environment is not stored");
  if (!["deploy", "check"].includes(mode)) throw new Error("the plan names no known mode");
  const accounts = await cfOk("/accounts?per_page=50");
  for (const one of accounts) hide(one.id);
  const account = chooseAccount(accounts, process.env.GITHUB_REPOSITORY).id;
  refuseForeignWorkers((await cfOk(`/accounts/${account}/workers/scripts`)).map((s) => s.id));
  record("designated account, no other product in it", "PASSED");
  const { subdomain } = await cfOk(`/accounts/${account}/workers/subdomain`);
  hide(subdomain);
  const origin = hide(`https://${SCRIPT}.${subdomain}.workers.dev`);

  if (mode === "deploy") {
    await assertFree(account);
    await deploy(account, origin);
  }
  await settings(account);
  await answers(origin);
  await accessList(account, origin);
  for (const id of Object.keys(PROVIDERS)) await provider(origin, id);
  const target = await database(false);
  step("rows that sign-ins have left", "node", [here("counts.mjs")], {
    AIDAR_DB_URL: await target.as("aidar_migrator"),
  });
  await cpu(account);
  finish();
}

main().catch((e) => {
  record("run", "FAILED", e.message);
  finish();
});
