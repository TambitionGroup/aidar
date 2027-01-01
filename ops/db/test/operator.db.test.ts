// W-03: the run protocol of an external operator (External Operator Contracts 02 and 03, Data Design 08 "Who writes a
// coverage row", 09 "Refused writes"): context, submission, coverage, closing, and the receipt of each.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyList } from "./calendar-run.ts";
import { proposalRows } from "./proposal-calls.ts";
import { type Actor, idOf } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, everybody, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("operator");
const AT = "2027-02-12T09:10:00-05:00"; // inside the 09:00 slot
const THROUGH = "2027-02-12T08:00:00-05:00";
const GMAIL = "Gmail • Personal";
const OUTLOOK = "Outlook • Personal";
let a: Actor;
let b: Actor;
let operator: Buffer;
let reader: Buffer;
let second: Buffer;
let stranger: Buffer;
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const read = (verifier: Buffer, tool: string, args: object = {}) =>
  callApi<Any>(db.app, ["client", verifier, `mcp:${tool}`], `api.${tool}`, args, { now: AT });
function write(verifier: Buffer, tool: string, input: { request_key: string; [name: string]: unknown }, now = AT) {
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const args = { request_key: input.request_key, fingerprint, input };
  return callApi<Any>(db.app, ["client", verifier, `mcp:${tool}`], `api.${tool}`, args, { now, mode: "write" });
}
const NONE = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
type Report = Partial<{
  request_key: string;
  source_alias: string;
  folder_class: string;
  trigger: object;
  read_at: string;
  interval: object | null;
  report: object;
  counts: object;
  outcome: string;
}>;
const slotReport = (change: Report = {}) => ({
  request_key: randomUUID(),
  source_alias: OUTLOOK,
  folder_class: "inbox",
  trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } },
  read_at: "2027-02-12T09:05:00-05:00",
  interval: { start: THROUGH, end: "2027-02-12T09:05:00-05:00" },
  report: { mode: "range", start_position: null, end_position: "p-1" },
  counts: { ...NONE, no_action: 2 },
  outcome: "completed",
  ...change,
});
const messageReport = (message_ref: string | null, outcome: string, change: Report = {}) =>
  slotReport({
    source_alias: GMAIL,
    trigger: { event_ref: `n-${message_ref}` },
    interval: null,
    report: { mode: "message", message_ref, attempt: 1 },
    outcome,
    ...change,
  });
const report = (change?: Report, verifier = operator) => write(verifier, "report_coverage", slotReport(change));
const coverage = async (source: string, folder = "inbox") => {
  const { rows } = await db.admin.query(
    `select verified_through, last_outcome, open_failures, range_marker from source.coverage
     where connection_id = $1 and folder_class = $2`,
    [id(source), folder],
  );
  return rows[0];
};
const failures = async () => {
  const { rows } = await db.admin.query(
    `select kind, source_ref, state, closed_reason, exception_id, row_version from ops.exception
     where kind like '%_read' order by source_ref`,
  );
  return rows;
};
const audit = async (action: string) => {
  const { rows } = await db.admin.query(
    "select outcome, reason_code from ops.audit_event where action = $1 order by occurred_at",
    [action],
  );
  return rows.map((row) => [row.outcome, row.reason_code]);
};
const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error) => error.code,
  );

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, THROUGH);
  await keepSessions(db.admin);
  const all = ["aidar.context", "aidar.events.write", "aidar.brief.write"];
  operator = await connectClient(db.admin, a, all);
  reader = await connectClient(db.admin, a, ["aidar.context"]);
  second = await connectClient(db.admin, a, all);
  stranger = await connectClient(db.admin, b, all);
});

describe("get_context", () => {
  it("names scope, writer roles, the slots of the day and the last verified boundary of each source", async () => {
    const { data } = await read(operator, "get_context");
    expect(data).toMatchObject({
      contract: "aidar.v1",
      actor_role: "owner",
      scopes: ["aidar.brief.write", "aidar.context", "aidar.events.write"],
      subjects: [],
      writer_roles: ["mail_event", "mail_slot", "morning_brief"],
    });
    expect(data.capabilities).toMatchObject({ submit_event: "available", publish_brief: "blocked" });
    expect(data.expected_slots).toHaveLength(15);
    expect(data.expected_slots[0]).toEqual({
      slot: "mail_slot:2027-02-12:08:00",
      local_time: "08:00",
      zone: "America/Toronto",
    });
    const places = data.boundaries.map((x: Any) => `${x.source_alias}/${x.folder_class}`);
    expect(places).toContain(`${GMAIL}/inbox`);
    expect(places).toContain("Outlook calendar • Personal primary/calendar");
    // Aidar reads the drives itself, so no operator is given a boundary for them.
    expect(places.some((place: string) => place.includes("Drive"))).toBe(false);
    const inbox = data.boundaries.find((x: Any) => x.source_alias === OUTLOOK && x.folder_class === "inbox");
    expect(inbox).toMatchObject({ binding: id("SRC-A-OUTLOOK"), position: null });
    expect(Date.parse(inbox.verified_through)).toBe(Date.parse(THROUGH));
  });
  it("gives a client without a role neither a slot nor an account, and another digest", async () => {
    const mine = await read(operator, "get_context");
    for (const verifier of [reader, second]) {
      const { data } = await read(verifier, "get_context");
      expect([data.writer_roles, data.expected_slots, data.boundaries]).toEqual([[], [], []]);
      expect(data.capabilities.submit_event).toBe("blocked");
      expect(data.policy_digest).not.toBe(mine.data.policy_digest);
    }
    expect((await read(operator, "get_context")).data.policy_digest).toBe(mine.data.policy_digest);
  });
  it("changes its digest with a live rule, not with progress", async () => {
    const digest = async () => (await read(operator, "get_context")).data.policy_digest;
    const before = await digest();
    const set = (rule: string) =>
      db.admin.query(`update source.coverage set ${rule} where connection_id = $1 and folder_class = 'junk'`, [
        id("SRC-A-OUTLOOK"),
      ]);
    await set("last_outcome_at = last_outcome_at + interval '1 minute'");
    expect(await digest()).toBe(before);
    await set("grace_minutes = 30");
    expect(await digest()).not.toBe(before);
    await set("grace_minutes = 60, last_outcome_at = last_outcome_at - interval '1 minute'");
    expect(await digest()).toBe(before);
  });
});

describe("a token without the scope", () => {
  it("is refused by the route itself, on reads and on writes", async () => {
    const writer = await connectClient(db.admin, b, ["aidar.events.write"]);
    for (const tool of ["get_context", "get_receipt", "get_event"])
      expect([tool, await codeOf(read(writer, tool, { id: randomUUID(), lookup: {} }))]).toEqual([tool, "42501"]);
    for (const tool of ["submit_event", "report_coverage", "close_run"])
      expect([tool, await codeOf(write(reader, tool, slotReport()))]).toEqual([tool, "42501"]);
  });
  it("leaves a line in the audit when the Worker reports the refusal", async () => {
    const route: [string, Buffer, string] = ["client", reader, "mcp:connect"];
    await callApi(db.app, route, "api.record_denial", { action: "submit_event" }, { mode: "write" });
    const { rows } = await db.admin.query("select * from ops.audit_event where action = 'access_denied'");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor: a.account, principal_kind: "client", object_kind: "submit_event" });
    expect(rows[0]).toMatchObject({ outcome: "denied", reason_code: "forbidden" });
  });
});

describe("the designated writer", () => {
  it("is the only client whose write is taken, and the refusal is an audit line only", async () => {
    const before = await coverage("SRC-A-OUTLOOK");
    const event = {
      ...{ schema: "aidar.event.v1", request_key: randomUUID() },
      source: { binding: id("SRC-A-GMAIL"), message_ref: "m-role", revision: "1" },
      event: { kind: "policy_renewal", instance_ref: "p-role", term_end: "2027-09-01", state: "proposed" },
    };
    const run = { kind: "mail_slot", local_date: "2027-02-12", local_time: "08:00" };
    const evidence = { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null };
    const close = { request_key: randomUUID(), run, evidence: { ...evidence, verified_at: null } };
    expect(await write(second, "submit_event", event)).toEqual({ outcome: "denied" });
    expect(await write(second, "report_coverage", slotReport())).toEqual({ outcome: "denied" });
    expect(await write(second, "close_run", close)).toEqual({ outcome: "denied" });
    expect(await coverage("SRC-A-OUTLOOK")).toEqual(before);
    const { rows } = await db.admin.query(
      `select (select count(*)::int from life.event) as events, (select count(*)::int from ops.run) as runs,
              (select count(*)::int from ops.receipt) as receipts, (select count(*)::int from ops.exception) as lines`,
    );
    expect(rows[0]).toEqual({ events: 0, runs: 0, receipts: 0, lines: 0 });
    for (const tool of ["submit_event", "report_coverage", "close_run"])
      expect(await audit(tool)).toEqual([["denied", "not_writer"]]);
    expect((await read(second, "get_context")).data.actor_role).toBe("owner");
  });
  it("of another household learns nothing about this one", async () => {
    expect(await write(stranger, "report_coverage", slotReport())).toEqual({ outcome: "not_found" });
    expect(await write(stranger, "report_coverage", slotReport({ source_alias: "No such source" }))).toEqual({
      outcome: "not_found",
    });
  });
});

describe("report_coverage", () => {
  it("advances the boundary with a completed range, and answers a repetition with the same receipt", async () => {
    const input = slotReport();
    const first = await write(operator, "report_coverage", input);
    expect(first.outcome).toBe("committed");
    expect(first.data).toMatchObject({ source_alias: OUTLOOK, last_outcome: "completed", open_failures: 0 });
    expect(Date.parse(first.data.verified_through)).toBe(Date.parse("2027-02-12T09:05:00-05:00"));
    expect(await coverage("SRC-A-OUTLOOK")).toMatchObject({ range_marker: "p-1" });
    expect(await write(operator, "report_coverage", input)).toEqual({ outcome: "replay", data: first.data });
    expect(await write(operator, "report_coverage", { ...input, outcome: "failed" })).toEqual({
      outcome: "conflict_key",
    });
    const { rows } = await db.admin.query("select next_action from ops.exception where kind = 'refused_write'");
    expect(rows).toEqual([{ next_action: "review.conflict_key" }]);
  });
  it.each([
    ["a failed read", { outcome: "failed", interval: null }],
    ["a partial read", { outcome: "partial" }],
    ["a range that starts elsewhere", { report: { mode: "range", start_position: "p-9", end_position: "p-10" } }],
    [
      "a range without position after a hole in time",
      { interval: { start: "2027-02-12T09:06:00-05:00", end: "2027-02-12T09:07:00-05:00" } },
    ],
    ["a single message", { report: { mode: "message", message_ref: "m-1", attempt: 1 }, interval: null }],
  ])("does not advance it with %s", async (_name, change: Report) => {
    const before = await coverage("SRC-A-OUTLOOK");
    const { data } = await report({ read_at: "2027-02-12T09:07:00-05:00", ...change });
    const after = await coverage("SRC-A-OUTLOOK");
    expect([after.verified_through, after.range_marker]).toEqual([before.verified_through, before.range_marker]);
    expect([after.last_outcome, after.open_failures]).toEqual([data.last_outcome, 0]);
    expect(data.last_outcome).toBe(change.outcome ?? "completed");
  });
  it("continues from the stored position, and each folder has its own", async () => {
    const next = { mode: "range", start_position: "p-1", end_position: "p-2" };
    const interval = { start: "2027-02-12T09:05:00-05:00", end: "2027-02-12T09:08:00-05:00" };
    await report({ report: next, interval, read_at: interval.end });
    expect(await coverage("SRC-A-OUTLOOK")).toMatchObject({ range_marker: "p-2", last_outcome: "completed" });
    expect(await coverage("SRC-A-OUTLOOK", "sent")).toMatchObject({ range_marker: null });
  });
  it("does not let a late older report hide a newer outcome", async () => {
    await report({ folder_class: "sent", outcome: "failed", interval: null, read_at: "2027-02-12T09:06:00-05:00" });
    await report({ folder_class: "sent", read_at: "2027-02-12T09:01:00-05:00", interval: null, outcome: "held" });
    expect(await coverage("SRC-A-OUTLOOK", "sent")).toMatchObject({ last_outcome: "failed" });
  });
  it.each<[string, Report, (string | number)[]]>([
    [
      "a slot in the future",
      { trigger: { slot: { local_date: "2027-02-12", local_time: "10:00" } } },
      ["trigger", "slot"],
    ],
    [
      "an hour that is no slot",
      { trigger: { slot: { local_date: "2027-02-12", local_time: "07:00" } } },
      ["trigger", "slot"],
    ],
    ["a slot of an event source", { source_alias: GMAIL }, ["trigger", "slot"]],
    ["a read in the future", { read_at: "2027-02-12T11:00:00-05:00" }, ["read_at"]],
    [
      "an interval beyond the read",
      { interval: { start: THROUGH, end: "2027-02-12T09:06:00-05:00" } },
      ["interval", "end"],
    ],
    [
      "an interval that runs backwards",
      { interval: { start: "2027-02-12T09:04:00-05:00", end: THROUGH } },
      ["interval", "end"],
    ],
    ["a completed range without its interval", { interval: null }, ["interval"]],
    [
      "a completed message nobody identified",
      { report: { mode: "message", message_ref: null, attempt: 1 } },
      ["report", "message_ref"],
    ],
    ["a drive, which Aidar reads itself", { source_alias: "Google Drive • Household" }, ["source_alias"]],
  ])("refuses %s", async (_name, change, path) => {
    const answer = await report(change);
    expect([answer.outcome, answer.issues?.[0].path]).toEqual(["invalid", path]);
  });
  it("answers NOT_FOUND for a folder that is not covered", async () => {
    expect(await report({ folder_class: "archive" })).toEqual({ outcome: "not_found" });
    expect(await report({ source_alias: "OneDrive • Archive" })).toEqual({ outcome: "not_found" });
  });
});

describe("report_coverage for single messages of an event source", () => {
  const message = (ref: string | null, outcome: string, change?: Report) =>
    write(operator, "report_coverage", messageReport(ref, outcome, change));

  it("keeps an earlier failure in sight until the same message is read", async () => {
    expect((await message("m-1", "failed")).data).toMatchObject({ open_failures: 1, verified_through: null });
    expect((await message("m-1", "held")).data.open_failures).toBe(1);
    expect((await message("m-2", "completed")).data.open_failures).toBe(1);
    expect((await message("m-3", "partial")).data.open_failures).toBe(2);
    expect((await message("m-1", "completed")).data.open_failures).toBe(1);
    expect(await failures()).toMatchObject([
      { kind: "failed_read", source_ref: "m-1", state: "resolved", closed_reason: "completed_later" },
      { kind: "partial_read", source_ref: "m-3", state: "open" },
    ]);
  });
  it("counts a notification that names no message, and a person can close its line", async () => {
    const report = { mode: "message", trigger_ref: "n-7" };
    const input = messageReport(null, "held", { trigger: { event_ref: "n-7" }, report });
    expect((await write(operator, "report_coverage", input)).data.open_failures).toBe(2);
    const line = (await failures()).find((row) => row.source_ref === null);
    const args = {
      ...{ request_key: randomUUID(), fingerprint: "00".repeat(32), id: line?.exception_id },
      ...{ expected_version: line?.row_version, reason: "handled_elsewhere" },
    };
    const route: [string, Buffer, string] = ["user", a.session, "rest:closeException"];
    await callApi(db.app, route, "api.close_exception", args, { now: AT, mode: "write" });
    expect(await coverage("SRC-A-GMAIL")).toMatchObject({ open_failures: 1 });
    expect((await message("m-3", "completed")).data.open_failures).toBe(0);
  });
  it("counts right when a person closes a line while another message fails", async () => {
    expect((await message("m-c1", "failed")).data.open_failures).toBe(1);
    const client = await db.connect("aidar_app");
    const input = messageReport("m-c2", "failed");
    await client.query("begin");
    await client.query("select set_config('aidar_test.now', $1, true)", [AT]);
    await client.query("select access.begin_request('client', $1, 'mcp:report_coverage', $2)", [
      operator,
      await everybody(),
    ]);
    const args = { request_key: input.request_key, fingerprint: "11".repeat(32), input };
    await client.query("select api.report_coverage($1::jsonb)", [JSON.stringify(args)]);
    const closing = db.admin.query(
      `update ops.exception set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'not_needed'
       where source_ref = 'm-c1'`,
    );
    await new Promise((resolve) => setTimeout(resolve, 50)); // the closing now waits for the report
    await client.query("commit");
    await closing;
    expect(await coverage("SRC-A-GMAIL")).toMatchObject({ open_failures: 1 });
    expect((await message("m-c2", "completed")).data.open_failures).toBe(0);
  });
  it("moves the time of the last event", async () => {
    const { rows } = await db.admin.query(
      "select last_event_at from source.coverage where connection_id = $1 and folder_class = 'inbox'",
      [id("SRC-A-GMAIL")],
    );
    expect(rows[0].last_event_at.toISOString()).toBe("2027-02-12T14:05:00.000Z");
  });
});

describe("close_run", () => {
  const run = (change: object = {}) => ({
    request_key: randomUUID(),
    run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "08:00", ...change },
    evidence: {
      ...{ requested_at: "2027-02-12T08:00:00-05:00", accepted_at: null, delivered_at: null, archived_at: null },
      verified_at: null,
    },
  });
  const at0800 = (folder_class: string, outcome = "completed") =>
    slotReport({
      ...{ folder_class, outcome, read_at: "2027-02-12T08:03:00-05:00" },
      trigger: { slot: { local_date: "2027-02-12", local_time: "08:00" } },
      interval: { start: "2027-02-11T22:00:00-05:00", end: "2027-02-12T08:03:00-05:00" },
      report: { mode: "range", start_position: null, end_position: "p-1" },
    });

  const calendar0800 = (change: object = {}) => {
    const input = emptyList(id("SRC-A-CAL"), "2027-02-12", "08");
    return { ...input, report: { ...input.report, last: { ...input.report.last, ...change } } };
  };

  it("writes down which appointment ended without a confirmation, under its own receipt", async () => {
    const person = db.seed.actors["U-A1"] as Actor;
    const proposal_id = await proposalRows(db.admin, person).proposal({
      ...{ kind: "appointment", title: "Dentist", expires_at: "2027-02-11T09:00:00-05:00" },
    });
    const closed = await write(operator, "close_run", run({ local_date: "2027-02-11", local_time: "22:00" }));
    expect(closed.outcome).toBe("committed");
    const { rows } = await db.admin.query(
      `select p.state, d.decision, d.actor_kind, d.receipt_id, (select count(*)::integer from report.daily_log l where l.object_id = p.proposal_id) as lines
       from life.proposal p join life.proposal_decision d using (tenant_id, proposal_id) where p.proposal_id = $1`,
      [proposal_id],
    );
    expect(rows).toEqual([
      { ...{ state: "dropped", decision: "drop", actor_kind: "client" }, receipt_id: closed.data.receipt_id, lines: 1 },
    ]);
  });
  it("closes a slot once, and only without gaps when every folder of the slot was read", async () => {
    for (const folder of ["inbox", "sent", "junk"]) await write(operator, "report_coverage", at0800(folder));
    await write(operator, "report_calendar", calendar0800());
    const input = run();
    const first = await write(operator, "close_run", input);
    expect([first.outcome, first.data.state]).toEqual(["committed", "closed"]);
    expect(await write(operator, "close_run", input)).toEqual({ outcome: "replay", data: first.data });
    expect(await write(operator, "close_run", { ...input, request_key: randomUUID() })).toEqual({
      outcome: "conflict_key",
    });
    const { rows } = await db.admin.query("select * from ops.run where run_id = $1", [first.data.run_id]);
    expect(rows[0]).toMatchObject({ status: "complete", origin: "operator", zone: "America/Toronto" });
    expect(rows[0].outputs).toEqual(input.evidence);
    expect(Object.keys(rows[0].coverage)).toHaveLength(4);
    expect(rows[0].coverage[`${id("SRC-A-OUTLOOK")}/junk`]).toMatchObject({ outcome: "completed", no_action: 2 });
  });
  it("closes the 09:00 slot with gaps, because one folder failed and one was never read", async () => {
    const { data } = await write(operator, "close_run", run({ local_time: "09:00" }));
    expect(data.state).toBe("closed_with_gaps");
  });
  describe("with a calendar that belongs to the health record of one person", () => {
    const CALENDAR = "Outlook calendar • Personal primary";
    let outsider: Buffer; // reads mail, and may not know that this calendar exists
    let nurse: Buffer; // may read and write for that person
    beforeAll(async () => {
      const person = db.seed.subjects["S-A3"] as string;
      await db.admin.query("update source.connection set health_subject_id = $1 where connection_id = $2", [
        person,
        id("SRC-A-CAL"),
      ]);
      outsider = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
      const scopes = ["aidar.context", "aidar.events.write", "aidar.health.read", "aidar.health.write"];
      nurse = await connectClient(db.admin, a, scopes, { read: [person], add: [person] });
    });
    afterAll(async () => {
      await db.admin.query("update source.connection set health_subject_id = null where connection_id = any ($1)", [
        [id("SRC-A-CAL"), id("SRC-A-GMAIL")],
      ]);
      await makeWriter(operator);
    });
    const makeWriter = (verifier: Buffer) =>
      db.admin.query(
        `update access.writer_role set client_grant_id = (select client_grant_id from access.client_token where verifier = $1)
         where tenant_id = $2 and function in ('mail_event', 'mail_slot')`,
        [verifier, a.tenant],
      );
    /** The slot starts anew: no run of it, and every folder of it read until the evening before. */
    async function fresh(verifier: Buffer) {
      await makeWriter(verifier);
      await db.admin.query("delete from ops.run where slot_local_time = '08:00'");
      await db.admin.query(
        `update source.coverage set verified_through = '2027-02-11T22:00:00-05:00', range_marker = case folder_class when 'calendar' then 'c-0' end,
           last_outcome = 'completed', last_outcome_at = '2027-02-11T22:00:00-05:00', slot_outcome = 'completed',
           slot_outcome_at = '2027-02-11T22:00:00-05:00', listing = null where connection_id = any ($1)`,
        [[id("SRC-A-OUTLOOK"), id("SRC-A-CAL")]],
      );
    }
    const mail = async (verifier: Buffer) => {
      for (const folder of ["inbox", "sent", "junk"]) await write(verifier, "report_coverage", at0800(folder));
    };
    const calendar = (verifier: Buffer) => write(verifier, "report_calendar", calendar0800());
    const unread = (verifier: Buffer) =>
      write(verifier, "report_coverage", { ...at0800("calendar", "failed"), source_alias: CALENDAR, interval: null });
    const closing = async (verifier: Buffer) => (await write(verifier, "close_run", run())).data.state;

    it("never answers closed when that calendar was not read, also to a client that does not see it", async () => {
      for (const verifier of [outsider, nurse]) {
        await fresh(verifier);
        await mail(verifier);
        expect(await closing(verifier)).toBe("closed_with_gaps");
      }
    });
    it("answers closed when that calendar was read too, and keeps no trace of it in the run", async () => {
      await fresh(nurse);
      await mail(nurse);
      expect((await calendar(nurse)).outcome).toBe("committed");
      expect(await closing(nurse)).toBe("closed");
      const { rows } = await db.admin.query("select coverage from ops.run where slot_local_time = '08:00'");
      expect(Object.keys(rows[0].coverage)).toHaveLength(3);
    });
    it("answers closed with gaps when the reading of that calendar failed", async () => {
      await fresh(nurse);
      await mail(nurse);
      expect((await unread(nurse)).outcome).toBe("committed");
      expect(await closing(nurse)).toBe("closed_with_gaps");
    });
    it("answers closed with gaps when a later reading of that calendar failed", async () => {
      await fresh(nurse);
      await mail(nurse);
      await calendar(nurse);
      await db.admin.query(
        `update source.coverage set slot_outcome = 'failed', slot_outcome_at = slot_outcome_at + interval '1 minute'
         where connection_id = $1 and folder_class = 'calendar'`,
        [id("SRC-A-CAL")],
      );
      expect(await closing(nurse)).toBe("closed_with_gaps");
    });
    it("asks the run itself about a folder without a health marker, not the last state of the folder", async () => {
      await fresh(nurse);
      await mail(nurse);
      await calendar(nurse);
      const { rowCount } = await db.admin.query(
        "update ops.run set coverage = coverage - ($1 || '/junk') where slot_local_time = '08:00' and coverage ? ($1 || '/junk')",
        [id("SRC-A-OUTLOOK")],
      );
      expect(rowCount).toBe(1);
      expect(await closing(nurse)).toBe("closed_with_gaps");
    });
    it("counts a message of a health mailbox that was not read", async () => {
      await makeWriter(outsider);
      const event = () => run({ kind: "mail_event", local_time: null });
      await db.admin.query("delete from ops.run where kind = 'mail_event'");
      await db.admin.query("update source.coverage set open_failures = 0 where mode = 'event'");
      await db.admin.query("update source.connection set health_subject_id = $1 where connection_id = $2", [
        db.seed.subjects["S-A3"],
        id("SRC-A-GMAIL"),
      ]);
      await db.admin.query(
        "update source.coverage set open_failures = 1 where connection_id = $1 and folder_class = 'inbox'",
        [id("SRC-A-GMAIL")],
      );
      expect((await write(outsider, "close_run", event())).data.state).toBe("closed_with_gaps");
      await db.admin.query("delete from ops.run where kind = 'mail_event'");
      await db.admin.query("update source.coverage set open_failures = 0 where mode = 'event'");
      expect((await write(outsider, "close_run", event())).data.state).toBe("closed");
    });
  });
  it("asks nothing about a source that the same account has in another workspace", async () => {
    await db.admin.query("delete from ops.run where slot_local_time = '08:00'");
    await db.admin.query("update source.coverage set listing = null where folder_class = 'calendar'");
    const b = db.seed.actors["U-B1"] as Actor;
    await db.admin.query("begin");
    await db.admin.query("set local session_replication_role = replica"); // the account is no member there
    for (const [table, key] of [
      ["source.connection", "owner_account_id"],
      ["source.coverage", ""],
    ] as const) {
      const { rows } = await db.admin.query(`select to_jsonb(x) as row from ${table} x where connection_id = $1`, [
        id("SRC-A-OUTLOOK"),
      ]);
      for (const { row } of rows) {
        const other = { ...row, tenant_id: b.tenant, connection_id: idOf(b.tenant, "elsewhere") };
        if (key) expect(other[key]).toBe(a.account);
        else other.verified_through = null;
        await db.admin.query(`insert into ${table} select * from jsonb_populate_record(null::${table}, $1::jsonb)`, [
          JSON.stringify(other),
        ]);
      }
    }
    await db.admin.query("commit");
    for (const folder of ["inbox", "sent", "junk"]) await write(operator, "report_coverage", at0800(folder));
    await write(operator, "report_calendar", calendar0800());
    const { data } = await write(operator, "close_run", run());
    for (const table of ["source.coverage", "source.connection"])
      await db.admin.query(`delete from ${table} where connection_id = $1`, [idOf(b.tenant, "elsewhere")]);
    expect(data.state).toBe("closed");
  });
  it("closes a slot with gaps when the last range left a hole before it", async () => {
    await db.admin.query("delete from ops.run where slot_local_time = '08:00'");
    await db.admin.query("update source.coverage set listing = null where folder_class = 'calendar'");
    for (const folder of ["inbox", "sent", "junk"]) await write(operator, "report_coverage", at0800(folder));
    await write(operator, "report_calendar", calendar0800());
    await db.admin.query(
      "update source.coverage set verified_through = '2027-02-12T07:00:00-05:00' where connection_id = $1 and folder_class = 'junk'",
      [id("SRC-A-OUTLOOK")],
    );
    expect((await write(operator, "close_run", run())).data.state).toBe("closed_with_gaps");
  });
  it("closes a brief with gaps as long as Aidar holds no edition", async () => {
    const stamp = "2027-02-12T06:05:00-05:00";
    const evidence = { requested_at: stamp, accepted_at: stamp, delivered_at: stamp, archived_at: stamp };
    const input = {
      ...run({ kind: "morning_brief", local_time: "06:00" }),
      evidence: { ...evidence, verified_at: stamp },
    };
    expect((await write(operator, "close_run", input)).data.state).toBe("closed_with_gaps");
  });
  it("refuses a run that cannot have happened", async () => {
    for (const change of [
      { local_time: "10:00" },
      { local_time: "07:00" },
      { local_time: null },
      { local_date: "2027-02-13" },
    ])
      expect(await write(operator, "close_run", run(change))).toMatchObject({ outcome: "invalid" });
  });
});

describe("get_receipt", () => {
  it("finds a write by its key or its receipt, for the client that made it only", async () => {
    const input = messageReport("m-9", "completed");
    const { data } = await write(operator, "report_coverage", input);
    const byKey = await read(operator, "get_receipt", { lookup: { request_key: input.request_key } });
    expect(byKey.data).toMatchObject({
      ...{ receipt_id: data.receipt_id, request_key: input.request_key, operation: "report_coverage" },
      ...{ code: "COMMITTED", result: { source_alias: GMAIL, last_outcome: "completed" } },
    });
    const byId = { lookup: { receipt_id: data.receipt_id } };
    expect((await read(operator, "get_receipt", byId)).data).toEqual(byKey.data);
    for (const verifier of [reader, second, stranger])
      expect(await read(verifier, "get_receipt", byId)).toEqual({ outcome: "not_found" });
    for (const lookup of [{ request_key: "never" }, { receipt_id: randomUUID() }, { receipt_id: "not-an-id" }])
      expect(await read(operator, "get_receipt", { lookup })).toEqual({ outcome: "not_found" });
  });
});
