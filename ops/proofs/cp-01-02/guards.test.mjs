import test from "node:test";
import assert from "node:assert/strict";
import { chooseAccount, refuseForeignWorkers, planFromLimitProbe, redact } from "./guards.mjs";
import worker from "./worker.mjs";

test("account guard", () => {
  assert.equal(chooseAccount([{ id: "1", name: "Sample" }], "Org/sample").id, "1");
  assert.throws(() => chooseAccount([{ id: "1", name: "Other" }], "Org/sample"), /does not match/);
  assert.throws(() => chooseAccount([], "Org/sample"), /0 accounts/);
  assert.throws(() => chooseAccount([{ name: "sample" }, { name: "x" }], "Org/sample"), /2 accounts/);
});

test("foreign Workers stop the run", () => {
  refuseForeignWorkers([]);
  refuseForeignWorkers(["aidar-cp-probe"]);
  assert.throws(() => refuseForeignWorkers(["aidar-cp-probe", "shop"]), /1 Worker/);
});

test("only an explicit free-plan rejection counts as Free", () => {
  assert.equal(planFromLimitProbe({ ok: false, errors: [{ message: "CPU limits are not supported for the Free plan" }] }), "FREE");
  assert.equal(planFromLimitProbe({ ok: true, errors: [] }), "NOT_FREE");
  assert.equal(planFromLimitProbe({ ok: false, errors: [{ message: "Authentication error" }] }), "UNKNOWN");
});

test("redaction", () => {
  const id = "0123456789abcdef0123456789abcdef";
  const out = redact(`x ${id} postgresql://u:p@h/db https://a.b.workers.dev me@example.com topsecret`, ["topsecret"]);
  for (const s of [id, "u:p", "a.b.workers.dev", "me@example.com", "topsecret"]) assert.ok(!out.includes(s), s);
});

test("the Worker answers 404 without its key and never uses the database", async () => {
  const env = { PROBE_KEY: "k", DATABASE_URL: "postgresql://invalid" };
  for (const init of [{}, { headers: { "x-probe-key": "wrong" } }]) {
    const r = await worker.fetch(new Request("https://probe.test/db", init), env);
    assert.equal(r.status, 404);
  }
  const noKey = await worker.fetch(new Request("https://probe.test/plain"), {});
  assert.equal(noKey.status, 404);
  const ok = await worker.fetch(new Request("https://probe.test/plain", { headers: { "x-probe-key": "k" } }), env);
  assert.equal(ok.status, 200);
});
