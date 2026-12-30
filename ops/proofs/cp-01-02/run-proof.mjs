// Runs CP-01 and the deployed half of CP-02 against the test environment only.
// Workflow logs of a public repository are public: print results, never names, IDs, hosts or keys.
import { randomBytes } from "node:crypto";
import { appendFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { build } from "esbuild";
import { neon } from "@neondatabase/serverless";
import { chooseAccount, refuseForeignWorkers, planFromLimitProbe, projectFromScopeRefusal, redact } from "./guards.mjs";

const SCRIPT = "aidar-cp-probe";
const NEON_PROJECT = "aidar-test";
const RUNTIME_ROLE = "cp02_runtime";
const COMPATIBILITY_DATE = "2026-12-01";
const BATCH = 30;

const cfToken = process.env.CF_TOKEN;
const neonKey = process.env.NEON_KEY;
const privateValues = [cfToken, neonKey].filter(Boolean);
const results = [];

function hide(value) {
  if (!value) return value;
  privateValues.push(value);
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${value}`);
  return value;
}
function record(check, status, detail = "") {
  const row = { check, status, detail: redact(detail, privateValues), at: new Date().toISOString() };
  results.push(row);
  console.log(`${row.status.padEnd(8)} ${row.check}${row.detail ? ` | ${row.detail}` : ""}`);
}
function finish(code) {
  writeFileSync("result.json", JSON.stringify({ commit: process.env.GITHUB_SHA ?? null, results }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map((r) => `| ${r.check} | ${r.status} | ${r.detail.replaceAll("|", "/")} | ${r.at} |`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["| Check | Status | Detail | UTC |", "| --- | --- | --- | --- |", ...rows, ""].join("\n"));
  }
  process.exit(code);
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
const asJson = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function nn(path, init = {}) {
  const r = await fetch(`https://console.neon.tech/api/v2${path}`, {
    ...init,
    headers: { authorization: `Bearer ${neonKey}`, accept: "application/json", ...init.headers },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Neon ${r.status}: ${body.message ?? ""}`);
  return body;
}

function upload(account, source, bindings, limits) {
  const form = new FormData();
  const metadata = { main_module: "worker.mjs", compatibility_date: COMPATIBILITY_DATE, bindings, ...(limits && { limits }) };
  form.set("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.set("worker.mjs", new Blob([source], { type: "application/javascript+module" }), "worker.mjs");
  return cf(`/accounts/${account}/workers/scripts/${SCRIPT}`, { method: "PUT", body: form });
}

/** Returns a connection string for a role created with SQL, whose password only the Neon API ever sets. */
async function runtimeConnection() {
  // A project-scoped key may not list projects. The refusal names the one project it is scoped to.
  const refusal = await nn("/projects?limit=100").then(() => "", (e) => e.message);
  const project = hide(projectFromScopeRefusal(refusal));
  if ((await nn(`/projects/${project}`)).project.name !== NEON_PROJECT) throw new Error("the key is scoped to another project");
  record("CP-02 Neon key is limited to the test project", "PASSED", "listing projects is refused, the one project it reaches is the test project");
  const { branches } = await nn(`/projects/${project}/branches`);
  const branch = hide(branches.find((b) => b.default).id);
  const { databases } = await nn(`/projects/${project}/branches/${branch}/databases`);
  const db = databases[0];
  const uri = async (role) =>
    hide((await nn(`/projects/${project}/connection_uri?database_name=${db.name}&role_name=${role}&branch_id=${branch}`)).uri);

  const ownerUri = await uri(db.owner_name);
  hide(decodeURIComponent(new URL(ownerUri).password));
  const sql = neon(ownerUri);
  const [found] = await sql`select 1 as x from pg_roles where rolname = ${RUNTIME_ROLE}`;
  if (!found) {
    // Neon requires a password at creation. This one is random, unusable (NOLOGIN) and replaced below.
    const throwaway = hide(randomBytes(32).toString("base64url"));
    await sql.query(`create role ${RUNTIME_ROLE} nologin noinherit nobypassrls password '${throwaway}'`);
  }
  const reset = await nn(`/projects/${project}/branches/${branch}/roles/${RUNTIME_ROLE}/reset_password`, { method: "POST" });
  const password = hide(reset.role.password);
  await sql.query(`alter role ${RUNTIME_ROLE} login`);
  for (let i = 0; i < 30; i++) {
    const { operations } = await nn(`/projects/${project}/operations?limit=20`);
    if (operations.every((o) => ["finished", "skipped", "cancelled", "failed"].includes(o.status))) break;
    await sleep(1000);
  }
  const url = new URL(ownerUri);
  url.username = RUNTIME_ROLE;
  url.password = password;
  return hide(url.toString());
}

async function batch(origin, key, path) {
  const started = new Date();
  const wall = [];
  let last;
  for (let i = 0; i < BATCH; i++) {
    const t = performance.now();
    const r = await fetch(origin + path, { headers: { "x-probe-key": key } });
    wall.push(performance.now() - t);
    if (r.status !== 200) throw new Error(`${path} answered ${r.status} on request ${i + 1}`);
    last = await r.json();
  }
  const sorted = [...wall].sort((a, b) => a - b);
  return { started, ended: new Date(), last, first: Math.round(wall[0]), median: Math.round(sorted[BATCH >> 1]) };
}

async function analytics(account, from, to) {
  const query = `query($a: string, $s: string, $from: string, $to: string) { viewer { accounts(filter: {accountTag: $a}) {
    workersInvocationsAdaptive(limit: 1, filter: {scriptName: $s, datetime_geq: $from, datetime_leq: $to}) {
      sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 } } } } }`;
  const variables = { a: account, s: SCRIPT, from: from.toISOString(), to: to.toISOString() };
  const { body } = await cf("/graphql", asJson("POST", { query, variables }));
  if (body.errors?.length) throw new Error(`analytics: ${body.errors[0].message}`);
  const accounts = body.data?.viewer?.accounts ?? [];
  return { visible: accounts.length === 1, row: accounts[0]?.workersInvocationsAdaptive?.[0] ?? null };
}
const ms = (us) => (us / 1000).toFixed(2);
const cpuText = (row) =>
  `${row.sum.requests} requests, ${row.sum.errors} errors, CPU p50 ${ms(row.quantiles.cpuTimeP50)} ms, p99 ${ms(row.quantiles.cpuTimeP99)} ms`;

/** Analytics arrive late. Waits up to four minutes, and always says how much was seen. */
async function cpuTime(account, window) {
  let seen;
  for (let i = 0; i < 9; i++) {
    seen = await analytics(account, new Date(window.started - 1000), new Date(+window.ended + 1000));
    if (seen.row && seen.row.sum.requests >= BATCH) return { ...seen, complete: true };
    await sleep(30000);
  }
  return { ...seen, complete: false };
}

async function main() {
  if (!cfToken) {
    record("CP-01 access", "BLOCKED", "the test token is not stored yet");
    record("CP-02 deployed part", "BLOCKED", "depends on CP-01 access");
    return finish(0);
  }

  const found = await cfOk("/accounts?per_page=50");
  found.forEach((a) => { hide(a.id); });
  const account = chooseAccount(found, process.env.GITHUB_REPOSITORY).id;
  record("CP-01 designated account", "PASSED", "one account reachable, label matches");

  const scripts = await cfOk(`/accounts/${account}/workers/scripts`);
  refuseForeignWorkers(scripts.map((s) => s.id));
  record("CP-01 no other product in the account", "PASSED", `${scripts.length} Worker(s), all Aidar`);

  if (scripts.length) {
    const { visible, row } = await analytics(account, new Date(Date.now() - 6 * 3600e3), new Date());
    record("CP-02 CPU, all probe requests of the last 6 hours", row ? "PASSED" : "BLOCKED", `account visible ${visible}, ${row ? cpuText(row) : "no row"}`);
  }

  const { outputFiles } = await build({
    entryPoints: ["worker.mjs"], bundle: true, format: "esm", minify: true, write: false,
    platform: "browser", conditions: ["workerd", "worker", "browser"], target: "es2024",
  });
  const source = outputFiles[0].text;

  const probe = await upload(account, source, [], { cpu_ms: 10 });
  const plan = planFromLimitProbe(probe);
  if (plan !== "FREE") {
    record("CP-01 Workers plan is Free", "BLOCKED", `${plan} ${probe.errors.map((e) => `${e.code} ${e.message}`).join("; ")}`);
    return finish(1);
  }
  record("CP-01 Workers plan is Free", "PASSED", "a custom CPU limit is rejected for the Free plan");

  const key = hide(randomBytes(24).toString("base64url"));
  const bindings = [{ type: "secret_text", name: "PROBE_KEY", text: key }];
  let dbReady = false;
  if (!neonKey) record("CP-02 SQL role with API password", "BLOCKED", "the project-scoped Neon key is not stored yet");
  else {
    try {
      bindings.push({ type: "secret_text", name: "DATABASE_URL", text: await runtimeConnection() });
      dbReady = true;
      record("CP-02 SQL role with API password", "PASSED", "role created with SQL, password set by the Neon API");
    } catch (e) {
      record("CP-02 SQL role with API password", "FAILED", e.message);
    }
  }

  const put = await upload(account, source, bindings);
  if (!put.ok) throw new Error(`upload ${put.status}: ${put.errors.map((e) => `${e.code} ${e.message}`).join("; ")}`);
  record("CP-01 Worker upload", "PASSED", `${Math.round(source.length / 1024)} KiB minified, compatibility date ${COMPATIBILITY_DATE}`);

  const existing = await cf(`/accounts/${account}/workers/subdomain`);
  let sub = existing.result?.subdomain;
  if (!sub) {
    if (existing.status !== 404) throw new Error(`subdomain lookup answered ${existing.status}`);
    sub = `aidar-test-${randomBytes(3).toString("hex")}`;
    hide(sub);
    await cfOk(`/accounts/${account}/workers/subdomain`, asJson("PUT", { subdomain: sub }));
  }
  hide(sub);
  await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/subdomain`, asJson("POST", { enabled: true, previews_enabled: false }));
  const schedules = await cfOk(`/accounts/${account}/workers/scripts/${SCRIPT}/schedules`);
  record("CP-01 no schedule on the probe", (schedules.schedules ?? []).length === 0 ? "PASSED" : "FAILED");

  const origin = hide(`https://${SCRIPT}.${sub}.workers.dev`);
  let live = 0;
  for (let i = 0; i < 40 && live < 5; i++) {
    const r = await fetch(`${origin}/plain`, { headers: { "x-probe-key": key } }).catch(() => null);
    live = r?.status === 200 ? live + 1 : 0;
    if (r) await r.body?.cancel();
    if (live < 5) await sleep(live ? 500 : 5000);
  }
  if (live < 5) throw new Error("the workers.dev address did not answer 200 in time");
  record("CP-01 workers.dev address answers over HTTPS", "PASSED");
  const closed = await fetch(`${origin}/db`);
  record("CP-01 request without the key is refused", closed.status === 404 ? "PASSED" : "FAILED", `HTTP ${closed.status}`);

  await sleep(5000);
  const windows = [["/plain", "CPU, handler without database", await batch(origin, key, "/plain")]];
  if (dbReady) {
    await sleep(5000);
    const db = await batch(origin, key, "/db");
    const { inside, contextAfterTransaction } = db.last;
    const good = inside.tenant === "synthetic" && inside.bypassrls === false && inside.superuser_memberships === 0 && contextAfterTransaction === null;
    record("CP-02 Worker to Neon over HTTP", good ? "PASSED" : "FAILED",
      `context inside the transaction ${inside.tenant === "synthetic"}, context after it ${contextAfterTransaction !== null}, bypassrls ${inside.bypassrls}`);
    windows.push(["/db", "CPU, handler with two database calls", db]);
  }
  for (const [, label, w] of windows) {
    const { complete, visible, row } = await cpuTime(account, w);
    const wall = `wall time seen from the runner: first ${w.first} ms, median ${w.median} ms`;
    if (!complete) {
      record(`CP-02 ${label}`, "BLOCKED", `analytics incomplete, account visible ${visible}, ${row ? cpuText(row) : "no row"}; ${wall}`);
      continue;
    }
    const fits = row.sum.errors === 0 && row.quantiles.cpuTimeP99 < 10000;
    record(`CP-02 ${label}`, fits ? "PASSED" : "FAILED", `${cpuText(row)}, limit 10 ms; ${wall}`);
  }
  finish(results.some((r) => r.status === "FAILED") ? 1 : 0);
}

main().catch((e) => { record("run", "FAILED", e.message); finish(1); });
