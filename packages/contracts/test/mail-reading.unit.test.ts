// XO-08: the shapes of the two mail buttons, of the task that a press starts, and of the run that it wakes.
import { describe, expect, it } from "vitest";
import { generate } from "../src/generate.ts";
import { REST, schemas, TOOLS, toolOutput, WriterFunction } from "../src/index.ts";

const ID = "7b0d1a52-3c55-4f0e-9a53-2f4f5f7c1e11";
const AT = "2027-03-13T09:04:00-05:00";
const ADDRESS = "https://api.anthropic.com/v1/claude_code/routines/trig_01SyntheticTask/fire";
const TOKEN = `synthetic-${"x".repeat(50)}`;
const ok = (name: keyof typeof schemas, value: unknown) => schemas[name].safeParse(value).success;

const read = {
  ...{ request_id: ID, provider: "microsoft", asked_at: AT, state: "done_with_gaps", reason: null },
  run_url: "https://claude.ai/code/session_synthetic",
  result: {
    ...{ read: 50, entries: 3, held: 1, more: true },
    covered: [{ connection_id: ID, alias: "Mail A", through: AT }],
  },
};

describe("one request", () => {
  it("has the eight states of the contract and a reason only for a start that failed", () => {
    const states = ["asked", "not_begun", "reading", "done", "done_with_gaps", "not_finished", "uncertain"];
    for (const state of states) {
      expect([state, ok("MailRead", { ...read, state })]).toEqual([state, true]);
      expect([state, ok("MailRead", { ...read, state, reason: "refused" })]).toEqual([state, false]);
    }
    for (const reason of ["refused", "limited", "unavailable"])
      expect(ok("MailRead", { ...read, state: "not_started", reason, run_url: null, result: null })).toBe(true);
    expect(ok("MailRead", { ...read, state: "not_started", reason: null, result: null })).toBe(false);
    expect(ok("MailRead", { ...read, state: "sending" })).toBe(false);
  });
  it("leads only to an address of claude.ai", () => {
    for (const run_url of [
      "http://claude.ai/code/x",
      "https://claude.ai.example.org/x",
      "https://claude.ai@example.org/",
      "javascript:alert(1)",
      "https://claude.ai:8443/x",
    ])
      expect([run_url, ok("MailRead", { ...read, run_url })]).toEqual([run_url, false]);
  });
  it("answers a press with the same fields, the receipt and whether it was open already", () => {
    const press = { ...read, already_open: false, receipt_id: ID, committed_at: AT };
    expect(ok("MailPress", press)).toBe(true);
    expect(ok("MailPress", { ...press, state: "asked", reason: "limited" })).toBe(false);
    expect(ok("MailPress", read)).toBe(false);
    for (const provider of ["google", "microsoft"]) expect(ok("MailReadInput", { provider })).toBe(true);
    for (const body of [{}, { provider: "yahoo" }, { provider: "google", account_id: ID }])
      expect(ok("MailReadInput", body)).toBe(false);
  });
});

describe("the task that a press starts", () => {
  const input = { address: ADDRESS, token: TOKEN, client: ID };
  it("is accepted at the one fixed address only", () => {
    expect(ok("MailReaderInput", input)).toBe(true);
    for (const address of [
      ADDRESS.replace("https", "http"),
      ADDRESS.replace("api.anthropic.com", "api.anthropic.com.example.org"),
      ADDRESS.replace("api.anthropic.com", ["user:word", "api.anthropic.com"].join("@")),
      ADDRESS.replace("api.anthropic.com", "api.anthropic.com:8443"),
      ADDRESS.replace("api.anthropic.com", "api.anthropic.com@example.org"),
      ADDRESS.replace("trig_", ""),
      ADDRESS.replace("trig_01SyntheticTask", "trig_01/../../other/trig_02SyntheticTask"),
      ADDRESS.replace("trig_01SyntheticTask", "trig_01%2FSynthetic"),
      `${ADDRESS}?next=https://example.org`,
      `${ADDRESS}#x`,
      `${ADDRESS}\n`,
      ` ${ADDRESS}`,
      ADDRESS.toUpperCase(),
    ])
      expect([address, ok("MailReaderInput", { ...input, address })]).toEqual([address, false]);
  });
  it("takes a token that fits into one header line", () => {
    for (const token of ["", "short", `${TOKEN}\nX-Other: 1`, `${TOKEN} y`, `${TOKEN}é`, "x".repeat(501)])
      expect([token.length, ok("MailReaderInput", { ...input, token })]).toEqual([token.length, false]);
  });
  it("keeps its address and its token when both are left out, and never takes one alone", () => {
    expect(ok("MailReaderInput", { client: ID })).toBe(true);
    for (const one of [{ address: ADDRESS }, { token: TOKEN }, { address: null, token: null }])
      expect([Object.keys(one), ok("MailReaderInput", { client: ID, ...one })]).toEqual([Object.keys(one), false]);
    const { components } = JSON.parse(generate().get("openapi.json") ?? "{}");
    expect(components.schemas.MailReaderInput).toMatchObject({
      ...{ required: ["client"], dependentRequired: { address: ["token"], token: ["address"] } },
    });
  });
  it("is shown without its address and its token", () => {
    const shown = { set_up_at: AT, client_id: ID, last_start: { state: "sent", at: AT } };
    expect(ok("MailReader", shown)).toBe(true);
    expect(ok("MailReader", { ...shown, client_id: null, last_start: null })).toBe(true);
    for (const more of [{ token: TOKEN }, { address: ADDRESS }, { task_ref: "trig_01" }])
      expect(ok("MailReader", { ...shown, ...more })).toBe(false);
    expect(ok("MailReaderReceipt", { receipt_id: ID, committed_at: AT, mail_reader: null })).toBe(true);
    expect(ok("Sources", { sources: [], mail_reader: shown })).toBe(true);
    expect(ok("Sources", { sources: [], mail_reader: null })).toBe(true);
  });
  it("goes in and never comes out: no published answer has a field for a token", () => {
    const { components, paths } = JSON.parse(generate().get("openapi.json") ?? "{}");
    for (const [path, method] of [["/api/v1/mail-reader", "put"]] as const) {
      const { requestBody, responses } = paths[path][method];
      expect(JSON.stringify(requestBody)).toContain("MailReaderInput");
      expect(JSON.stringify(responses)).not.toContain("MailReaderInput");
    }
    expect(components.schemas.MailReaderInput.properties.token.writeOnly).toBe(true);
  });
});

describe("Home", () => {
  const home = (mail_buttons?: unknown) => {
    const none = { value: 0, verified: true, gap_refs: [] };
    const names = ["needs_attention", "overdue", "due_today", "waiting_on_others", "approval_needed"];
    const more = ["active_reminders", "agenda_today", "pending_writeback", "processing_failures"];
    return {
      header: { scope_key: "scope.personal", local_date: "2027-03-13", zone: "America/Toronto" },
      counts: Object.fromEntries([...names, ...more].map((name) => [name, none])),
      ...{ attention_rule: "distinct_union", next_items: [], next_appointment: null },
      ...(mail_buttons !== undefined && { mail_buttons }),
    };
  };
  it("has a button for each provider with a mail connection, and none without", () => {
    const button = { state: "ready", last: null };
    expect(ok("Home", home())).toBe(true);
    expect(ok("Home", home({ microsoft: button }))).toBe(true);
    expect(ok("Home", home({ microsoft: { state: "busy", last: read }, google: button }))).toBe(true);
    for (const wrong of [
      {},
      { yahoo: button },
      { google: { state: "off", last: null } },
      { google: { state: "ready" } },
    ])
      expect(ok("Home", home(wrong))).toBe(false);
  });
});

describe("the run that a press wakes", () => {
  const claim = {
    ...{ receipt_id: ID, committed_at: AT, read_request_id: ID, lease_until: AT, max_messages: 50 },
    folders: [
      {
        ...{ binding: ID, source_alias: "Mail A", folder_class: "inbox", position: null, start_from: AT },
        open_messages: null,
      },
    ],
    left_out: [],
  };
  const tool = TOOLS.find(({ name }) => name === "claim_mail_read");
  it("claims one request, or learns that there is none", () => {
    expect(tool).toMatchObject({ kind: "write", scopes: ["aidar.events.write"], input: "ClaimMailReadInput" });
    const output = toolOutput(tool?.output ?? "MailReadClaim", true, tool?.empty);
    const readback = { tool: "get_receipt", arguments: { lookup: { receipt_id: ID } } };
    const stored = { contract: "aidar.v1", code: "COMMITTED", data: claim, readback };
    expect(output.safeParse(stored).error).toBeUndefined();
    const none = {
      ...{ contract: "aidar.v1", code: "OK", as_of: AT, coverage: { complete: true, gaps: [] } },
      data: { read_request_id: null },
    };
    expect(output.safeParse(none).error).toBeUndefined();
    expect(output.safeParse({ ...none, data: claim }).success).toBe(false);
    const submit = toolOutput("EventReceipt", true);
    expect(submit.safeParse(none).success).toBe(false);
  });
  it("names its request in each write, and a run without one does not", () => {
    const report = {
      ...{ request_key: "k", source_alias: "Mail A", folder_class: "inbox", trigger: { event_ref: ID }, read_at: AT },
      ...{ interval: { start: AT, end: AT }, outcome: "completed" },
      report: { mode: "range", start_position: null, end_position: null, read_started_at: AT },
      counts: { filed_record: 0, open_item: 0, event_entry: 0, no_action: 1 },
    };
    expect(ok("ReportCoverageInput", report)).toBe(true);
    expect(ok("ReportCoverageInput", { ...report, read_request_id: ID, more_left: true })).toBe(true);
    const run = { kind: "mail_request", local_date: "2027-03-13", local_time: null };
    const evidence = {
      requested_at: null,
      accepted_at: null,
      delivered_at: null,
      archived_at: null,
      verified_at: null,
    };
    expect(ok("CloseRunInput", { request_key: "k", run, evidence, read_request_id: ID })).toBe(true);
  });
  it("is a function of its own, and only the client of the task has it", () => {
    expect(WriterFunction.options).toEqual(["mail_event", "mail_slot", "mail_request", "morning_brief", "effects"]);
  });
});

it("the four routes belong to a signed-in person", () => {
  const routes = REST.filter(({ path }) => /mail-read/.test(path));
  expect(routes.map(({ method, path, principal, write }) => [method, path, principal, write ?? false])).toEqual([
    ["post", "/api/v1/mail-reads", "user", true],
    ["get", "/api/v1/mail-reads/{id}", "user", false],
    ["put", "/api/v1/mail-reader", "user", true],
    ["delete", "/api/v1/mail-reader", "user", true],
  ]);
});
