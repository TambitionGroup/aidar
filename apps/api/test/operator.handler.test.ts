// W-03 over MCP: a simulated operator that follows the run protocol with the official client of the protocol, the
// refusals, and the rules of the transport (FX-RENEWAL, FX-TENANTS, AT-02). The operator, its mail and its model are
// simulated. Nothing here is evidence about a real AI client.
import { randomUUID } from "node:crypto";
import { MESSAGES, TOOLS } from "@aidar/contracts";
import { emptyList, idOf, seedSources } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { connect as connectTo, type Operator } from "./mcp-client.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_operator");
const { event: renewal } = loadFixtures().get("FX-RENEWAL") as unknown as { event: { kind: string; term_end: string } };
const NOW = "2027-02-12T09:10:00-05:00";
const SCOPES = ["aidar.context", "aidar.events.write", "aidar.brief.write"];
const ALIAS = "Outlook • Personal";
let a: Browser;
let b: Browser;
let tenant: string;
let tokens: Record<"operator" | "second" | "reader" | "other", string>;
const id = (name: string) => idOf(tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: a result is read freely after the client has validated it.
type Any = any;
const connect = (token: string) => connectTo(stack, token);
let operator: Operator;

const submission = (binding: string, change: object = {}, request_key: string = randomUUID()) => ({
  ...{ schema: "aidar.event.v1", request_key },
  source: { binding, message_ref: `m-${request_key}`, revision: "1" },
  event: {
    ...{ kind: renewal.kind, instance_ref: "policy-417", term_end: renewal.term_end, state: "proposed" },
    ...{ quote: { amount: "1495.00", currency: "CAD" }, ...change },
  },
});
const report = (folder_class: string, start: string, source_alias = ALIAS, request_key: string = randomUUID()) => ({
  ...{ request_key, source_alias, folder_class, read_at: "2027-02-12T09:05:00-05:00", outcome: "completed" },
  trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } },
  interval: { start, end: "2027-02-12T09:05:00-05:00" },
  report: { mode: "range", start_position: null, end_position: "p-1", read_started_at: "2027-02-12T09:05:00-05:00" },
  counts: { filed_record: 0, open_item: 0, event_entry: 0, no_action: 1 },
});
const closure = (request_key: string = randomUUID()) => ({
  request_key,
  run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "09:00" },
  evidence: { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null },
});
const count = async (sql: string) => (await stack.admin.query(`select count(*)::int as n from ${sql}`)).rows[0].n;
const denials = () => count("ops.audit_event where action = 'access_denied'");

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  await a.signIn(stack);
  await b.signIn(stack);
  const place = await placeOf(a);
  tenant = place.tenant;
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-02-12T08:00:00-05:00");
  const token = async (browser: Browser, scopes: string[]) =>
    (await new AiClient(stack.worker).connect(browser, scopes)).access_token;
  tokens = {
    operator: await token(a, SCOPES),
    second: await token(a, SCOPES),
    reader: await token(a, ["aidar.context"]),
    other: await token(b, SCOPES),
  };
  operator = await connect(tokens.operator);
});

describe("a run of the simulated operator", () => {
  it("finds the tools of the contract with their schemas and what each may do", async () => {
    expect(operator.getServerVersion()?.name).toBe("aidar");
    expect(operator.getInstructions()).toContain("get_context");
    const { tools } = await operator.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    for (const tool of tools) {
      const write = TOOLS.find((known) => known.name === tool.name)?.kind === "write";
      expect([tool.name, tool.annotations?.readOnlyHint ?? false]).toEqual([tool.name, !write]);
    }
  });

  it("goes from the context over one submission, its read-back and the coverage to a closed run", async () => {
    const { data: context } = await operator.tool("get_context");
    expect(context.writer_roles).toEqual(["mail_event", "mail_slot", "morning_brief"]);
    expect(context.expected_slots.map((slot: Any) => slot.local_time)).toContain("09:00");
    const mine = context.boundaries.filter((boundary: Any) => boundary.source_alias === ALIAS);
    expect(mine.map((boundary: Any) => boundary.folder_class).sort()).toEqual(["inbox", "junk", "sent"]);

    const input = submission(mine[0].binding);
    const receipt = await operator.tool("submit_event", input);
    expect(receipt).toMatchObject({ code: "COMMITTED", readback: { tool: "get_event" } });
    // The answer was lost, so the operator asks for the receipt and repeats the same request.
    const lookup = { request_key: input.request_key };
    expect((await operator.tool("get_receipt", { lookup })).data).toMatchObject({
      ...{ operation: "submit_event", code: "COMMITTED", receipt_id: receipt.data.receipt_id },
    });
    expect(await operator.tool("submit_event", input)).toEqual({ ...receipt, code: "REPLAY" });
    expect(await count("life.event")).toBe(1);

    const { data: stored } = await operator.tool(receipt.readback.tool, receipt.readback.arguments);
    expect(stored).toMatchObject({ event_id: receipt.data.event_id, row_version: receipt.data.row_version });

    for (const { binding, source_alias, folder_class, verified_through, calendar_window } of context.boundaries) {
      if (source_alias.startsWith("Gmail")) continue; // it announces each message and has no slot
      if (calendar_window) {
        const listed = emptyList(binding, "2027-02-12", "09");
        const list = { ...listed, report: { ...listed.report, window: calendar_window } };
        expect(await operator.tool("report_calendar", list)).toMatchObject({ code: "COMMITTED", data: { same: 0 } });
        continue;
      }
      const covered = await operator.tool("report_coverage", report(folder_class, verified_through, source_alias));
      expect(covered).toMatchObject({ code: "COMMITTED", data: { source_alias, folder_class, open_failures: 0 } });
      expect(covered.readback).toEqual({
        ...{ tool: "get_receipt", arguments: { lookup: { receipt_id: covered.data.receipt_id } } },
      });
    }
    const closed = await operator.tool("close_run", closure());
    expect(closed).toMatchObject({ code: "COMMITTED", data: { state: "closed" } });
    const after = (await operator.tool("get_context")).data.boundaries;
    const inbox = after.find((x: Any) => x.source_alias === ALIAS && x.folder_class === "inbox");
    expect([Date.parse(inbox.verified_through), inbox.position]).toEqual([Date.parse("2027-02-12T14:05:00Z"), "p-1"]);
  });

  it("keeps one event when a person has recorded the same one, with a receipt for each", async () => {
    const same = { instance_ref: "policy-both", term_end: "2027-10-01" };
    const events = await count("life.event");
    const input = submission(id("SRC-A-GMAIL"), same);
    const byPerson = await a.post("/api/v1/events", input, { "idempotency-key": input.request_key });
    const first = (await byPerson.json()) as Any;
    const second = await operator.tool("submit_event", submission(id("SRC-A-OUTLOOK"), same));
    expect([first.code, second.code]).toEqual(["COMMITTED", "COMMITTED"]);
    expect(second.data.event_id).toBe(first.data.event_id);
    expect(second.data.receipt_id).not.toBe(first.data.receipt_id);
    expect(await count("life.event")).toBe(events + 1);
  });

  it("answers other content under a used key with CONFLICT_KEY, and names the field of a wrong input", async () => {
    const input = submission(id("SRC-A-OUTLOOK"), { instance_ref: "policy-key" });
    await operator.tool("submit_event", input);
    const other = { ...input, event: { ...input.event, state: "awaiting_decision" } };
    expect((await operator.tool("submit_event", other)).code).toBe("CONFLICT_KEY");
    expect(await count("ops.exception where kind = 'refused_write'")).toBe(1);
    const requests = await stack.databaseRequests(async () => {
      const wrong = { ...input, body_text: "Dear customer" };
      expect(await operator.tool("submit_event", wrong)).toMatchObject({
        ...{ code: "INVALID", issues: [{ path: ["body_text"], reason: "issue.unknown_property" }] },
      });
    });
    expect(requests).toBe(0);
  });
});

describe("a submission that is held", () => {
  const quote = (instance_ref: string, amount: string, source: object = {}) => {
    const input = submission(id("SRC-A-OUTLOOK"), { instance_ref, quote: { amount, currency: "CAD" } });
    return { ...input, source: { ...input.source, ...source } };
  };
  const without = ({ source: { received_at: _, ...source }, ...input }: Any) => ({ ...input, source });

  it("asks for the time of the message once, and the same message with its time settles it", async () => {
    await operator.tool("submit_event", quote("policy-resend", "100.00", { received_at: "2027-02-11T09:00:00-05:00" }));
    const message = quote("policy-resend", "110.00", { received_at: "2027-02-11T10:00:00-05:00" });
    const held = await operator.tool("submit_event", without(message));
    expect(held).toMatchObject({
      ...{ code: "HELD", data: { disposition: "held", reason: "order_unknown", resend: "with_received_at" } },
      readback: { tool: "get_receipt" },
    });
    const { data: waits } = await operator.tool("get_event", { event_id: held.data.event_id });
    expect(waits.comparison[0].waiting).toEqual([
      expect.objectContaining({ amount: "110.00", choices: ["use", "keep"] }),
    ]);
    const again = { ...message, request_key: randomUUID(), source: { ...message.source, revision: "2" } };
    expect(await operator.tool("submit_event", again)).toMatchObject({
      ...{ code: "COMMITTED", data: { disposition: "revised", event_id: held.data.event_id, row_version: 2 } },
    });
    const { data } = await operator.tool("get_event", { event_id: held.data.event_id });
    expect(data.comparison[0]).toMatchObject({ waiting: [] });
    expect(await count("ops.exception where kind = 'held_message' and state = 'open'")).toBe(0);
  });
  it("asks for nothing when the time would not help", async () => {
    const at = { received_at: "2027-02-11T09:00:00-05:00" };
    await operator.tool("submit_event", quote("policy-same-time", "100.00", at));
    const held = await operator.tool("submit_event", quote("policy-same-time", "110.00", at));
    expect(held).toMatchObject({ code: "HELD", data: { reason: "order_unknown", resend: null } });
  });
  it("is answered by a person only: no credential of a client opens the route", async () => {
    const { rows } = await stack.admin.query(
      `select e.event_id, w.evidence_id from life.event e join life.event_evidence w using (event_id)
       where e.instance_ref = 'policy-same-time' and w.role = 'waiting'`,
    );
    const receipts = await count("ops.receipt");
    for (const value of Object.values(tokens)) {
      const response = await stack.worker.fetch(`/api/v1/events/${rows[0].event_id}/waiting-amounts`, {
        ...{
          method: "POST",
          body: JSON.stringify({ evidence: rows[0].evidence_id, answer: "use", expected_version: 1 }),
        },
        headers: {
          ...{ authorization: `Bearer ${value}`, "content-type": "application/json" },
          ...{ "idempotency-key": randomUUID() },
        },
      });
      expect(response.status).toBe(401);
    }
    expect(await count("ops.receipt")).toBe(receipts);
  });
});

describe("a refusal", () => {
  it("meets a token without the scope, and leaves an audit line", async () => {
    const reader = await connect(tokens.reader);
    const [before, lines] = [await count("ops.receipt"), await denials()];
    for (const [name, input] of [
      ["submit_event", submission(id("SRC-A-OUTLOOK"))],
      ["report_coverage", report("inbox", NOW)],
      ["close_run", closure()],
    ] as const)
      expect([name, (await reader.tool(name, input)).code]).toEqual([name, "DENIED"]);
    expect((await reader.tool("get_context")).data).toMatchObject({ writer_roles: [], boundaries: [] });
    expect([await count("ops.receipt"), await denials()]).toEqual([before, lines + 3]);
  });

  it("orders two messages by the time of the provider, whichever is submitted first", async () => {
    const at = (time: string, amount: string) => {
      const input = submission(id("SRC-A-OUTLOOK"), {
        ...{ instance_ref: "policy-late", quote: { amount, currency: "CAD" } },
      });
      return { ...input, source: { ...input.source, received_at: `2027-02-11T${time}:00-05:00` } };
    };
    await operator.tool("submit_event", at("16:00", "1460.00"));
    const late = await operator.tool("submit_event", at("15:00", "1495.00"));
    expect([late.code, late.data.disposition]).toEqual(["COMMITTED", "unchanged"]);
    const { data } = await operator.tool("get_event", { event_id: late.data.event_id });
    expect(data.comparison[0].lines).toEqual([expect.objectContaining({ amount: "1460.00", current: true })]);
    const { received_at: _none, ...source } = at("17:00", "1495.00").source;
    expect((await operator.tool("submit_event", { ...at("17:00", "1495.00"), source })).code).toBe("HELD");
    const ahead = await operator.tool("submit_event", {
      ...at("16:00", "1.00"),
      source: { ...source, received_at: "2027-03-01T00:00:00-05:00" },
    });
    expect(ahead).toMatchObject({ code: "INVALID", issues: [{ path: ["source", "received_at"] }] });
  });

  it("meets the second operator of the household on writes, while its reads go on", async () => {
    const second = await connect(tokens.second);
    expect((await second.tool("submit_event", submission(id("SRC-A-OUTLOOK")))).code).toBe("DENIED");
    expect((await second.tool("report_coverage", report("inbox", NOW))).code).toBe("DENIED");
    expect((await second.tool("close_run", closure())).code).toBe("DENIED");
    expect((await second.tool("get_context")).code).toBe("OK");
  });

  it("tells the other household nothing about any identifier of the first", async () => {
    const other = await connect(tokens.other);
    const { rows } = await stack.admin.query(
      `select event_id::text as id from life.event where tenant_id = $1
       union all select receipt_id::text from ops.receipt where tenant_id = $1
       union all select exception_id::text from ops.exception where tenant_id = $1
       union all select connection_id::text from source.connection where tenant_id = $1`,
      [tenant],
    );
    expect(rows.length).toBeGreaterThan(20);
    const answers = async (value: string) => [
      await other.tool("get_event", { event_id: value }),
      await other.tool("get_receipt", { lookup: { receipt_id: value } }),
      await other.tool("submit_event", submission(value)),
    ];
    const unknown = await answers(randomUUID());
    expect(unknown.map((answer) => answer.code)).toEqual(["NOT_FOUND", "NOT_FOUND", "NOT_FOUND"]);
    for (const row of rows) expect([row.id, await answers(row.id)]).toEqual([row.id, unknown]);
    expect(await other.tool("report_coverage", report("inbox", NOW, "No such source"))).toEqual(
      await other.tool("report_coverage", report("inbox", NOW)),
    );
    expect(JSON.stringify((await other.tool("get_context")).data)).not.toContain("Personal");
  });

  it("says CAPABILITY_BLOCKED for a tool that a later step builds", async () => {
    const one = new AiClient(stack.worker);
    const call = { name: "knowledge_search", arguments: {} };
    const response = await one.rpc(tokens.operator, { jsonrpc: "2.0", id: 7, method: "tools/call", params: call });
    const { result } = (await response.json()) as Any;
    expect(result).toMatchObject({ isError: true, structuredContent: { code: "CAPABILITY_BLOCKED" } });
    expect(MESSAGES.en[result.structuredContent.message_key as keyof typeof MESSAGES.en]).toBeTruthy();
  });
});

describe("the transport", () => {
  const one = () => new AiClient(stack.worker);
  const message = (method: string, params?: object) => ({ jsonrpc: "2.0", id: 1, method, ...(params && { params }) });
  const send = async (body: unknown, headers?: Record<string, string>) => {
    const response = await one().rpc(tokens.operator, body, headers);
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as Any) : null };
  };

  it("asks the database once for each request that needs it, and not at all for the rest", async () => {
    const requests = (body: unknown) => stack.databaseRequests(() => send(body));
    for (const tool of ["get_context", "get_event", "get_receipt"]) {
      const args = { get_context: {}, get_event: { event_id: "x" }, get_receipt: { lookup: { request_key: "x" } } };
      const params = { name: tool, arguments: args[tool as keyof typeof args] };
      expect([tool, await requests(message("tools/call", params))]).toEqual([tool, 1]);
    }
    const params = {
      name: "submit_event",
      arguments: submission(id("SRC-A-OUTLOOK"), { instance_ref: "policy-once" }),
    };
    expect(await requests(message("tools/call", params))).toBe(1);
    expect(await requests(message("initialize", {}))).toBe(1);
    expect(await requests(message("tools/list"))).toBe(1);
    expect(await requests(message("ping"))).toBe(0);
    expect(await requests({ jsonrpc: "2.0", method: "notifications/initialized" })).toBe(0);
  });

  it("agrees on a version and refuses one that it does not know", async () => {
    const agreed = async (protocolVersion: string) =>
      (await send(message("initialize", { protocolVersion }))).body.result.protocolVersion;
    expect(await agreed("2025-06-18")).toBe("2025-06-18");
    expect(await agreed("2024-01-01")).toBe("2025-11-25");
    expect((await send(message("ping"), { "mcp-protocol-version": "2025-11-25" })).status).toBe(200);
    expect((await send(message("ping"), { "mcp-protocol-version": "2024-01-01" })).status).toBe(400);
  });

  it.each<[string, unknown, number, number]>([
    ["text that is not JSON", "{", 400, -32700],
    ["more than one message", [message("ping")], 400, -32600],
    ["another protocol", { id: 1, method: "ping" }, 400, -32600],
    ["an id that is no id", { ...message("ping"), id: null }, 400, -32600],
    ["parameters as a list", { ...message("ping"), params: [] }, 400, -32600],
    ["an unknown method", message("resources/list"), 200, -32601],
    ["an unknown tool", message("tools/call", { name: "drop_table" }), 200, -32602],
    ["the name of an inherited property", message("tools/call", { name: "constructor" }), 200, -32602],
    // A little over the limit. After a much larger body the runtime closes the connection, and the next test meets that.
    ["more than the size limit", JSON.stringify(message("ping", { x: "x".repeat(70_000) })), 400, -32700],
  ])("refuses %s", async (_name, body, status, code) => {
    const answer = await send(body);
    expect([answer.status, answer.body.error.code]).toEqual([status, code]);
  });

  it("takes a notification and an answer without a word", async () => {
    for (const body of [
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 5, result: {} },
    ])
      expect(await send(body)).toEqual({ status: 202, body: null });
  });

  it("opens no stream, and serves no page of another site", async () => {
    const authorization = `Bearer ${tokens.operator}`;
    for (const method of ["GET", "DELETE"]) {
      const response = await stack.worker.fetch("/mcp", { method, headers: { authorization } });
      expect([method, response.status, response.headers.get("allow")]).toEqual([method, 405, "POST"]);
    }
    expect((await send(message("ping"), { origin: "https://other.test" })).status).toBe(403);
    expect((await send(message("ping"), { origin: "https://aidar.test" })).status).toBe(200);
  });

  it("answers an expired token with 401 and the way to a new one", async () => {
    const { access_token } = await one().connect(b, ["aidar.context"]);
    await stack.admin.query("update access.client_token set expires_at = '2027-02-12T14:00Z' where tenant_id <> $1", [
      tenant,
    ]);
    const response = await one().rpc(access_token, message("tools/call", { name: "get_context" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });
});
