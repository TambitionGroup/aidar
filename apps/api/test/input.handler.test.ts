// The common rules for input (API contract 03): what is wrong is named by path and reason, before any database call.
import { randomUUID } from "node:crypto";
import { schemas } from "@aidar/contracts";
import { beforeAll, expect, it } from "vitest";
import { Browser, useStack } from "./stack.ts";
import { startWorker } from "./worker.ts";

const stack = useStack("api_input");
let browser: Browser;
beforeAll(async () => {
  browser = new Browser(stack.worker);
  await browser.signIn(stack);
});
const PATH = "/api/v1/connections";

it.each([
  [
    "an unknown property",
    { request: "x", decision: "refuse", tenant_id: "t" },
    { path: ["tenant_id"], reason: "issue.unknown_property" },
  ],
  ["a missing property", { decision: "refuse" }, { path: ["request"], reason: "issue.missing" }],
  ["a wrong type", { request: 7, decision: "refuse" }, { path: ["request"], reason: "issue.wrong_type" }],
  [
    "a value outside the list",
    { request: "x", decision: "maybe" },
    { path: ["decision"], reason: "issue.not_allowed" },
  ],
  [
    "a value that is too long",
    { request: "x".repeat(4001), decision: "refuse" },
    { path: ["request"], reason: "issue.out_of_range" },
  ],
  [
    "a malformed value in a list",
    {
      request: "x",
      decision: "approve",
      scopes: ["aidar.context"],
      health: [{ person: "me", read: true, add: false }],
    },
    { path: ["health", 0, "person"], reason: "issue.bad_format" },
  ],
  ["broken JSON", '{"request":', { path: [], reason: "issue.not_json" }],
  ["a body over 64 KB", { request: "x".repeat(66_000) }, { path: [], reason: "issue.out_of_range" }],
])("refuses %s", async (_name, body, issue) => {
  const requests = await stack.databaseRequests(async () => {
    const response = await browser.post(PATH, body);
    const answer = await response.json();
    expect([response.status, answer]).toEqual([
      422,
      { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID", issues: [issue] },
    ]);
    expect(schemas.ErrorResult.safeParse(answer).success).toBe(true);
  });
  expect(requests).toBe(0);
});

it("refuses another media type and a write without a request key", async () => {
  const body = { request: "x", decision: "refuse" };
  const other = await browser.post(PATH, body, { "content-type": "text/plain" });
  expect(await other.json()).toMatchObject({ issues: [{ path: [], reason: "issue.not_json" }] });
  const keyless = await browser.post(PATH, body, { "idempotency-key": "" });
  expect(await keyless.json()).toMatchObject({ issues: [{ path: ["idempotency-key"] }] });
});

it("answers UNAVAILABLE when the database cannot be reached", async () => {
  const worker = await startWorker(stack.bindings);
  try {
    const cut = new Browser(worker);
    for (const [name, value] of browser.cookies) cut.cookies.set(name, value);
    const response = await cut.fetch("/api/v1/session");
    expect([response.status, await response.json()]).toMatchObject([503, { code: "UNAVAILABLE" }]);
    expect((await cut.fetch(`/api/v1/clients/${randomUUID()}`, { method: "DELETE" })).status).toBe(503);
  } finally {
    await worker.stop();
  }
});
