// XO-02 over HTTP and MCP: the urgent marks of mails on Home, and the sender whose marks do not count (Data Design 09,
// Urgent notices, rule 1). Every answer is compared with the contract. Synthetic people only and no real mailbox.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, seedSources } from "@aidar/db/testing";
import { beforeAll, expect, it } from "vitest";
import { connect } from "./mcp-client.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_urgent_marks");
const NOW = "2027-02-12T09:10:00-05:00";
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
let a: Browser;
let b: Browser;
let gmail: string;
let client: Awaited<ReturnType<typeof connect>>;

const read = async (path: string, schema: SchemaName): Promise<Any> => {
  const answer: Any = await (await a.fetch(path)).json();
  expect(readBody(schema).safeParse(answer).error).toBeUndefined();
  return answer;
};
async function send(method: string, path: string, schema: SchemaName, body?: object, browser = a): Promise<Any> {
  const headers = { "idempotency-key": randomUUID() };
  const response = await browser.fetch(path, { method, ...(body && { body }), headers });
  const answer: Any = await response.json();
  const shape = response.status < 300 ? writeBody(schema) : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, ...answer };
}
const mark = (message_ref: string, more: object = {}) =>
  client.tool("submit_event", {
    ...{ schema: "aidar.event.v1", request_key: randomUUID(), event: null },
    source: { binding: gmail, message_ref, revision: "1", received_at: NOW },
    urgent_mark: {
      ...{ kind: "critical_result", source_words: "URGENT", marked_by: "alerts@news.example" },
      ...{ locator: { position: "subject" }, ...more },
    },
  });
const home = async () => (await read("/api/v1/home", "Home")).data;
const muted = async () =>
  (await read("/api/v1/sources", "Sources")).data.sources.find((one: Any) => one.source_id === gmail).muted_senders;

beforeAll(async () => {
  await pinClock(stack, NOW);
  a = new Browser(stack.worker);
  b = new Browser(stack.worker);
  await a.signIn(stack);
  await b.signIn(stack);
  const place = await placeOf(a);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, NOW);
  gmail = idOf(place.tenant, "SRC-A-GMAIL");
  const scopes = ["aidar.context", "aidar.events.write"];
  client = await connect(stack, (await new AiClient(stack.worker).connect(a, scopes)).access_token);
});

it("stands on Home without a word of the mail, the fourth behind a number", async () => {
  for (const ref of ["m-1", "m-2", "m-3", "m-4"])
    expect(await mark(ref)).toMatchObject({ code: "HELD", data: { event_id: null, reason: "no_health_right" } });
  const shown = await home();
  expect(shown.unfiled_urgent).toHaveLength(3);
  expect(shown.unfiled_urgent_more).toEqual([{ source_id: gmail, source_alias: "Gmail • Personal", count: 1 }]);
  expect(JSON.stringify(shown)).not.toMatch(/news\.example|URGENT/);
});
it("names the field of a mark that cannot be taken", async () => {
  expect(await mark("m-5", { marked_by: "The clinic" })).toMatchObject({
    ...{ code: "INVALID", issues: [{ path: ["urgent_mark", "marked_by"], reason: "issue.bad_format" }] },
  });
});
it("is closed with the answer that this sender does not count, which the person can take back", async () => {
  const [line] = (await home()).unfiled_urgent;
  const body = { expected_version: line.row_version, reason: "not_urgent", sender_counts: false };
  const path = `/api/v1/exceptions/${line.exception_id}/closure`;
  expect(await send("POST", path, "ExceptionReceipt", { ...body, reason: "not_needed" })).toMatchObject({
    ...{ status: 422, issues: [{ path: ["sender_counts"], reason: "issue.not_allowed" }] },
  });
  expect(await send("POST", path, "ExceptionReceipt", body)).toMatchObject({ status: 201 });
  const [{ key, domain }] = await muted();
  expect(domain).toBe("news.example");
  const { code, data } = await mark("m-6");
  expect([code, data.disposition, data.event_id, "notice_id" in data]).toEqual(["COMMITTED", "noted", null, false]);

  const sender = `/api/v1/sources/${gmail}/muted-senders/${key}`;
  expect(await send("DELETE", sender, "UnmuteReceipt", undefined, b)).toMatchObject({ status: 404 });
  expect(await send("DELETE", `${sender}0`, "UnmuteReceipt")).toMatchObject({ status: 404 });
  expect(await send("DELETE", sender, "UnmuteReceipt")).toMatchObject({ data: { source_id: gmail, key } });
  expect(await muted()).toEqual([]);
  expect(await mark("m-7")).toMatchObject({ code: "HELD" });
});
it("is in the list of what happened without the sender and the words", async () => {
  for (const group of ["receipts", "exceptions", "audit"])
    expect(JSON.stringify(await read(`/api/v1/activity?group=${group}`, "Activity"))).not.toMatch(/alerts@|URGENT/);
});
