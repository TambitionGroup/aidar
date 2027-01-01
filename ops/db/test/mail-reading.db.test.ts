// XO-08: a reading of mail on request (Operator Contracts R10; Data Design 08, source.read_request and rules 9 to 11; API
// 05C and 07). A press stores one request, the run of the external task claims it, and nothing that the run does hides a
// gap. Simulated clients only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readCopy } from "./drill.ts";
import { type ReadingState, seedMailRead } from "./mail-read.ts";
import { type Actor, idOf, put, verifierOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, connectClient, errorOf, grantClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("mail_reading");
const AT = "2027-02-12T09:10:00-05:00"; // a press, ten minutes after the slot of 09:00
const THROUGH = "2027-02-12T08:00:00-05:00"; // what every source is verified through
const BEGAN = "2027-02-05T12:00:00-05:00"; // the sources were connected seven days ago
const GMAIL = "Gmail • Personal";
const OUTLOOK = "Outlook • Personal";
const TOKEN = Buffer.from("encrypted token").toString("hex");
const TASK = "trig_SampleTask0001";
let a: Actor;
let b: Actor;
let operator: Buffer; // the writer of the slots and of the events
let task: { id: string; verifier: Buffer }; // the client of the task that a press starts
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const after = (minutes: number, from = AT) => new Date(Date.parse(from) + minutes * 60_000).toISOString();
const instant = (text: string | null) => (text === null ? null : Date.parse(text));
const repeatable = (input: object, request_key: string = randomUUID()) => ({
  request_key,
  fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
});
type Options = { now?: string; who?: { session: Buffer }; on?: typeof db.app; key?: string };
const person = (route: string, name: string, args: object, { now = AT, who = a, on = db.app }: Options = {}) =>
  callApi<Any>(on, ["user", who.session, `rest:${route}`], `api.${name}`, args, { now, mode: "write" });
const press = (provider = "microsoft", options: Options = {}) =>
  person(
    "createMailRead",
    "request_mail_read",
    { ...repeatable({ provider }, options.key), input: { provider } },
    options,
  );
const started = (id: string, state = "sent", more: object = {}, options: Options = {}) =>
  person("createMailRead", "record_mail_start", { id, state, reason: null, run_url: null, ...more }, options);
/** A press whose start was accepted. */
async function pressed(provider = "microsoft", options: Options = {}): Promise<string> {
  const { start, data } = await press(provider, options);
  expect(start).toBeDefined();
  await started(data.request_id, "sent", {}, options);
  return data.request_id;
}
const readRequest = (id: string, options: Options = {}) =>
  callApi<Any>(
    db.app,
    ["user", (options.who ?? a).session, "rest:getMailRead"],
    "api.get_mail_read",
    { id },
    { now: options.now ?? AT },
  );
const stateOf = async (id: string, now = AT) => (await readRequest(id, { now })).data.state;
const home = async (now = AT, who: { session: Buffer } = a) =>
  (await callApi<Any>(db.app, ["user", who.session, "rest:getHome"], "api.home", {}, { now })).data.mail_buttons;
const reader = async (who: { session: Buffer } = a) =>
  (await callApi<Any>(db.app, ["user", who.session, "rest:listSources"], "api.list_sources", {}, { now: AT })).data
    .mail_reader;
const setReader = (client: string, more: object = {}, options: Options = {}) => {
  const input = { task_ref: TASK, token: TOKEN, key_no: 1, client, ...more };
  return person("setMailReader", "set_mail_reader", { ...repeatable(input, options.key), ...input }, options);
};
const removeReader = (options: Options = {}) =>
  person("removeMailReader", "remove_mail_reader", repeatable({}, options.key), options);

type Input = { request_key?: string; [name: string]: unknown };
function write(tool: string, input: Input, now = AT, verifier = task.verifier, on = db.app) {
  const whole = { request_key: randomUUID(), ...input };
  const args = { ...repeatable(whole, whole.request_key), input: whole };
  return callApi<Any>(on, ["client", verifier, `mcp:${tool}`], `api.${tool}`, args, { now, mode: "write" });
}
const claim = (now = AT, input: Input = {}, verifier = task.verifier, on = db.app) =>
  write("claim_mail_read", input, now, verifier, on);
const context = async (verifier = operator, now = AT) =>
  (await callApi<Any>(db.app, ["client", verifier, "mcp:get_context"], "api.get_context", {}, { now })).data;
const boundary = async (alias: string, folder = "inbox") =>
  (await context()).boundaries.find((x: Any) => x.source_alias === alias && x.folder_class === folder);

const NONE = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
/** What a run reports about one folder class: a complete range from the stored boundary unless told otherwise. */
const report = (read_request_id: string, more: Input = {}, now = after(2), verifier = task.verifier) =>
  write(
    "report_coverage",
    {
      ...{ source_alias: OUTLOOK, folder_class: "inbox", trigger: { event_ref: read_request_id }, read_at: now },
      ...{ interval: { start: THROUGH, end: now }, counts: { ...NONE, no_action: 3 }, outcome: "completed" },
      ...{ report: { mode: "range", start_position: null, end_position: "p-1" }, read_request_id, ...more },
    },
    now,
    verifier,
  );
const again = (read_request_id: string, ref: string, attempt: number, outcome: string, more: Input = {}) =>
  report(read_request_id, {
    ...{ source_alias: GMAIL, interval: null, report: { mode: "message", message_ref: ref, attempt } },
    ...{ counts: { ...NONE, no_action: 1 }, outcome, ...more },
  });
/** The report of the slot of 09:00, by the operator of the slots. */
const slot = (folder_class = "inbox", more: Input = {}, now = after(0)) =>
  write(
    "report_coverage",
    {
      ...{ source_alias: OUTLOOK, folder_class, counts: NONE, outcome: "completed", read_at: now },
      ...{ trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } } },
      ...{ interval: { start: THROUGH, end: now } },
      ...{ report: { mode: "range", start_position: null, end_position: "s-1" }, ...more },
    },
    now,
    operator,
  );
const notified = (ref: string, attempt: number, outcome: string) =>
  write(
    "report_coverage",
    {
      ...{ source_alias: GMAIL, folder_class: "inbox", counts: NONE, outcome, read_at: AT, interval: null },
      ...{ trigger: { event_ref: `n-${ref}` }, report: { mode: "message", message_ref: ref, attempt } },
    },
    AT,
    operator,
  );
const EVIDENCE = { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null };
const close = (read_request_id: string, now = after(3), more: Input = {}) =>
  write(
    "close_run",
    {
      ...{ run: { kind: "mail_request", local_date: "2027-02-12", local_time: null }, evidence: EVIDENCE },
      ...{ read_request_id, ...more },
    },
    now,
  );
const closeSlot = () =>
  write(
    "close_run",
    { run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "09:00" }, evidence: EVIDENCE },
    after(5),
    operator,
  );
type Message = { source?: string; message?: string; revision?: string; instance?: string; quote?: string } & {
  received?: string;
};
/** One renewal that a message names. */
const submit = (message: Message, read_request_id?: string, now = after(1), verifier = task.verifier) =>
  write(
    "submit_event",
    {
      schema: "aidar.event.v1",
      source: {
        ...{ binding: id(message.source ?? "SRC-A-OUTLOOK"), message_ref: message.message ?? "m-1" },
        ...{ revision: message.revision ?? "1", received_at: message.received },
      },
      event: {
        ...{ kind: "policy_renewal", instance_ref: message.instance ?? "policy-1", term_end: "2027-04-12" },
        ...{ state: "proposed", ...(message.quote && { quote: { amount: message.quote, currency: "CAD" } }) },
      },
      ...(read_request_id && { read_request_id }),
    },
    now,
    verifier,
  );
const refused = (answer: Any) => [
  answer.outcome,
  ...(answer.issues ?? []).map((x: Any) => [x.path.join("."), x.reason]),
];
const ENDED = ["invalid", ["read_request_id", "issue.read_request_ended"]];
const TABLES = ["life.event", "life.event_version", "life.event_evidence", "life.obligation", "source.evidence"].concat(
  ...["source.source_event", "report.daily_log", "ops.receipt", "ops.exception"],
);
const counted = async () =>
  (await db.admin.query(`select ${TABLES.map((t) => `(select count(*)::int from ${t}) as "${t}"`)}`)).rows[0];
const set = (rule: string, source = "SRC-A-OUTLOOK", folder = "%") =>
  db.admin.query(`update source.coverage set ${rule} where connection_id = $1 and folder_class like $2`, [
    id(source),
    folder,
  ]);
const connection = (source: string, rule: string) =>
  db.admin.query(`update source.connection set ${rule} where connection_id = $1`, [id(source)]);
const rowOf = async (request: string) =>
  (await db.admin.query("select * from source.read_request where read_request_id = $1", [request])).rows[0];
/** Another account that belongs to the same workspace. */
async function member(): Promise<{ account: string; session: Buffer }> {
  const session = verifierOf(randomBytes(32));
  const { account } = db.seed.actors["U-B1"] as Actor;
  await db.admin.query(
    "insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'editor') on conflict do nothing",
    [a.tenant, account],
  );
  await db.admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, '2030-01-01Z', '2030-01-01Z')`,
    [a.tenant, account, session],
  );
  return { account, session };
}

beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, THROUGH);
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
  task = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});
beforeEach(async () => {
  for (const table of ["ops.exception", "source.read_request", "access.operator_task"])
    await db.admin.query(`delete from ${table}`);
  await db.admin.query("delete from ops.run where origin = 'operator'");
  await db.admin.query(
    `update source.coverage set verified_through = case when mode in ('slot', 'event') then $1::timestamptz end, range_marker = null,
       last_outcome = case when mode in ('slot', 'event') then 'completed' end, last_outcome_at = $1, last_event_at = null,
       slot_outcome = case mode when 'slot' then 'completed' end, slot_outcome_at = case mode when 'slot' then $1::timestamptz end,
       open_failures = 0, slots_from = $2 where folder_class not like 'drive%'`,
    [THROUGH, BEGAN],
  );
  await db.admin.query("update source.connection set state = 'active', health_subject_id = null where kind = 'mail'");
  expect((await setReader(task.id)).outcome).toBe("committed");
});

describe("the task that a press starts", () => {
  it("is set up by one answer of the person, which also names its client as the writer", async () => {
    await db.admin.query("delete from access.operator_task");
    await db.admin.query("delete from access.writer_role where function = 'mail_request'");
    expect(await reader()).toBeNull();
    const { outcome, data } = await setReader(task.id);
    expect(outcome).toBe("committed");
    expect(data).toMatchObject({ mail_reader: { client_id: task.id, last_start: null } });
    expect(instant(data.mail_reader.set_up_at)).toBe(instant(AT));
    expect(await reader()).toEqual(data.mail_reader);
    const { rows } = await db.admin.query(
      "select client_grant_id, row_version, left_open, set_by from access.writer_role where function = 'mail_request'",
    );
    expect(rows).toEqual([{ client_grant_id: task.id, row_version: 1, left_open: false, set_by: "person" }]);
  });
  it("is replaced as a whole, and the last start of the earlier one is forgotten", async () => {
    await pressed();
    expect(await reader()).toMatchObject({ last_start: { state: "sent" } });
    await setReader(task.id, { task_ref: "trig_SampleTask0002", token: "aabb", key_no: 2 }, { now: after(1) });
    expect(await reader()).toMatchObject({ last_start: null });
    const { start } = await press("google", { now: after(2) });
    expect(start).toEqual({ task_ref: "trig_SampleTask0002", token: "aabb", key_no: 2 });
  });
  it("keeps its address, its token and its last start when only the client changes", async () => {
    await pressed();
    const other = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    const { outcome, data } = await setReader(other.id, { task_ref: null, token: null, key_no: null });
    expect(outcome).toBe("committed");
    expect(data.mail_reader).toMatchObject({ client_id: other.id, last_start: { state: "sent" } });
    expect((await press("google")).start).toEqual({ task_ref: TASK, token: TOKEN, key_no: 1 });
    await removeReader();
    expect(refused(await setReader(task.id, { task_ref: null, token: null, key_no: null }))).toEqual([
      ...["invalid", ["address", "issue.set_up_needed"]],
    ]);
  });
  it("takes only a connected client of the same person that may write events", async () => {
    await db.admin.query("delete from access.operator_task");
    const other = await grantClient(db.admin, b, ["aidar.context", "aidar.events.write"]);
    const weak = await grantClient(db.admin, a, ["aidar.context"]);
    const ended = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    await db.admin.query("update access.client_grant set revoked_at = now() where client_grant_id = $1", [ended.id]);
    for (const client of [other.id, weak.id, ended.id, randomUUID(), "nobody"])
      expect(refused(await setReader(client))).toEqual(["invalid", ["client", "issue.scope_missing"]]);
    expect(await reader()).toBeNull();
  });
  it("answers a repeated write with the stored receipt, and another one under the same key with a conflict", async () => {
    const key = randomUUID();
    const first = await setReader(task.id, {}, { key });
    const second = await setReader(task.id, {}, { key, now: after(1) });
    expect([second.outcome, second.data.receipt_id]).toEqual(["replay", first.data.receipt_id]);
    expect((await setReader(task.id, { task_ref: "trig_SampleTask0009" }, { key })).outcome).toBe("conflict_key");
  });
  it("is removed with its token, and the name of its client stays", async () => {
    const key = randomUUID();
    const first = await removeReader({ key });
    expect([first.outcome, first.data.mail_reader]).toEqual(["committed", null]);
    expect((await db.admin.query("select 1 from access.operator_task")).rowCount).toBe(0);
    expect(await reader()).toBeNull();
    expect((await removeReader({ key })).outcome).toBe("replay");
    expect((await removeReader()).outcome).toBe("committed");
    const { rows } = await db.admin.query(
      "select client_grant_id as id from access.writer_role where function = 'mail_request'",
    );
    expect(rows).toEqual([{ id: task.id }]);
  });
  it("keeps its token out of every answer, receipt, audit row and export, and away from every other request", async () => {
    const other = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    await pressed();
    const places = await db.admin.query(
      `select (select string_agg(result::text, '') from ops.receipt) || (select string_agg(x::text, '') from ops.audit_event x)
         || (select string_agg(x::text, '') from source.read_request x) as text`,
    );
    const shown = [places.rows[0].text, JSON.stringify([await reader(), await home()])].join();
    for (const secret of [TOKEN, TOKEN.toUpperCase(), TASK]) expect(shown).not.toContain(secret);
    const copy = await readCopy(db.database, db.seed.exportVerifier, AT);
    expect([...copy.keys()]).not.toContain("access.operator_task");
    for (const one of [
      ["user", a.session, "rest:getHome"],
      ["user", a.session, "rest:listSources"],
      ["user", b.session, "rest:createMailRead"],
      ["client", other, "mcp:get_context"],
      ["client", task.verifier, "mcp:claim_mail_read"],
    ] as [string, Buffer, string][])
      await asPrincipal(db.app, one, async () => {
        expect((await db.app.query("select access.mail_task() as x")).rows).toEqual([{ x: null }]);
        expect(await errorOf(db.app, "select * from access.operator_task")).toBe("42501");
      });
  });
});

describe("a press", () => {
  it.each([
    ["google", ["SRC-A-GMAIL"]],
    ["microsoft", ["SRC-A-OUTLOOK"]],
  ])("at %s makes one request for the own mail there and one start", async (provider, sources) => {
    const { outcome, data, start } = await press(provider);
    expect(outcome).toBe("committed");
    expect(start).toEqual({ task_ref: TASK, token: TOKEN, key_no: 1 });
    expect(data).toMatchObject({
      ...{ provider, state: "uncertain", reason: null, run_url: null, result: null, already_open: false },
    });
    expect(Object.keys(data).sort()).toEqual(
      ["already_open", "asked_at", "committed_at", "provider", "reason", "receipt_id", "request_id"].concat(
        ...["result", "run_url", "state"],
      ),
    );
    const row = await rowOf(data.request_id);
    expect([row.connection_ids, row.account_id, row.start_state]).toEqual([sources.map(id), a.account, "sending"]);
  });
  it.each([
    ["sent", "asked", null],
    ["unknown", "uncertain", null],
    ["refused", "not_started", "refused"],
    ["limited", "not_started", "limited"],
    ["unavailable", "not_started", "unavailable"],
  ])("whose start is %s is shown as %s", async (start, state, reason) => {
    const { data } = await press();
    const run_url = start === "sent" ? "https://claude.ai/code/session_sample" : null;
    const answer = await started(data.request_id, start, { reason: "http_000", run_url });
    expect(answer.data).toMatchObject({ request_id: data.request_id, state, reason, run_url });
    expect((await readRequest(data.request_id)).data).toMatchObject({ state, reason, run_url });
    expect((await rowOf(data.request_id)).outcome).toBe(state === "not_started" ? "not_started" : null);
    expect(await reader()).toMatchObject({ last_start: { state: start } });
    expect((await press()).data.already_open).toBe(state !== "not_started");
  });
  it("stores what became of the start once", async () => {
    const { data } = await press();
    await started(data.request_id, "sent");
    await started(data.request_id, "refused");
    expect(await stateOf(data.request_id)).toBe("asked");
  });
  it("takes no address of a run outside claude.ai", async () => {
    const { data } = await press();
    await expect(started(data.request_id, "sent", { run_url: "https://claude.ai.test/x" })).rejects.toMatchObject({
      code: "23514",
    });
  });
  it("with the same key starts nothing again, and shows the request as it stands", async () => {
    const key = randomUUID();
    const first = await press("microsoft", { key });
    const lost = await press("microsoft", { key });
    expect([lost.outcome, lost.start, lost.data.state]).toEqual(["replay", undefined, "uncertain"]);
    await started(first.data.request_id);
    const second = await press("microsoft", { key, now: after(20) });
    expect(second.data).toEqual({ ...first.data, state: "not_begun" });
    expect((await press("google", { key })).outcome).toBe("conflict_key");
  });
  it("while a request is open shows that one, and repeats this answer for its key", async () => {
    const open = await pressed();
    const key = randomUUID();
    for (const outcome of ["committed", "replay"]) {
      const answer = await press("microsoft", { key, now: after(14) });
      expect([answer.outcome, answer.start]).toEqual([outcome, undefined]);
      expect(answer.data).toMatchObject({ request_id: open, already_open: true, state: "asked" });
    }
    expect((await press("google", { now: after(14) })).data.already_open).toBe(false);
  });
  it("at the same moment as another one makes one request and one start", async () => {
    const other = await db.connect("aidar_app");
    const answers = await Promise.all([press(), press("microsoft", { on: other })]);
    await other.end();
    expect(answers.filter(({ start }) => start)).toHaveLength(1);
    expect(answers[0]?.data.request_id).toBe(answers[1]?.data.request_id);
    expect(answers.map(({ data }) => data.already_open).sort()).toEqual([false, true]);
  });
  it("names what is missing, in this order", async () => {
    const provider = (reason: string) => ["invalid", ["provider", `issue.${reason}`]];
    await db.admin.query("update access.writer_role set client_grant_id = null where function = 'mail_request'");
    expect(refused(await press())).toEqual(provider("no_reader"));
    await removeReader();
    expect(refused(await press())).toEqual(provider("set_up_needed"));
    await connection("SRC-A-OUTLOOK", "state = 'paused'");
    expect(refused(await press())).toEqual(provider("no_mail_connection"));
    expect(refused(await press("google", { who: b }))).toEqual(provider("no_mail_connection"));
    expect((await db.admin.query("select 1 from source.read_request")).rowCount).toBe(0);
  });
  it("is refused after 20 in one local day, and possible again on the next", async () => {
    const midnight = "2027-02-13T00:00:00-05:00";
    for (let n = 0; n < 20; n++) await pressed("microsoft", { now: after(-300 + 15 * n, midnight) });
    expect((await press("google", { now: after(-1, midnight) })).outcome).toBe("rate_limited");
    expect((await press("google", { now: midnight })).outcome).toBe("committed");
  });
  it("is private to its person, also inside one workspace", async () => {
    const other = await member();
    const request = await pressed();
    for (const who of [b, other]) expect((await readRequest(request, { who })).outcome).toBe("not_found");
    expect(refused(await press("microsoft", { who: other }))[1]).toEqual(["provider", "issue.no_mail_connection"]);
    expect([await home(AT, other), await home(AT, b)]).toEqual([undefined, undefined]);
    await started(request, "refused", {}, { who: other }).catch(() => null);
    expect(await stateOf(request)).toBe("asked");
  });
  it("replaces an earlier one only when that one can no longer be working", async () => {
    const waiting = await pressed();
    expect((await press("microsoft", { now: after(14.9) })).data.request_id).toBe(waiting);
    const second = await pressed("microsoft", { now: after(15) });
    expect(second).not.toBe(waiting);
    expect([(await rowOf(waiting)).outcome, await stateOf(waiting, after(15))]).toEqual(["replaced", "not_begun"]);
    expect((await claim(after(16))).data.read_request_id).toBe(second);
    expect((await press("microsoft", { now: after(45.9) })).data.request_id).toBe(second);
    expect(await stateOf(second, after(46))).toBe("not_finished");
    await pressed("microsoft", { now: after(46) });
    expect([(await rowOf(second)).outcome, await stateOf(second, after(46))]).toEqual(["replaced", "not_finished"]);
  });
});

describe("the two buttons", () => {
  const shown = async (now = AT) => {
    const buttons = await home(now);
    return [buttons?.google?.state, buttons?.microsoft?.state];
  };
  it("stand for the providers at which the person has mail, with the latest request", async () => {
    expect(await home()).toEqual({ google: { state: "ready", last: null }, microsoft: { state: "ready", last: null } });
    const request = await pressed();
    expect(await shown()).toEqual(["ready", "busy"]);
    expect((await home()).microsoft.last).toEqual((await readRequest(request)).data);
    await connection("SRC-A-GMAIL", "state = 'paused'");
    expect(Object.keys(await home())).toEqual(["microsoft"]);
    await connection("SRC-A-OUTLOOK", "state = 'disconnected'");
    expect(await home()).toBeUndefined();
  });
  it("are free again when the request can be replaced", async () => {
    await pressed();
    expect([(await shown(after(14)))[1], (await shown(after(15)))[1]]).toEqual(["busy", "ready"]);
    await claim(after(20));
    expect([(await shown(after(49)))[1], (await shown(after(50)))[1]]).toEqual(["busy", "ready"]);
  });
  it("ask for the setup when the task or its client is missing", async () => {
    await db.admin.query("update access.writer_role set client_grant_id = null where function = 'mail_request'");
    expect(await shown()).toEqual(["set_up_needed", "set_up_needed"]);
    await setReader(task.id);
    await removeReader();
    expect(await shown()).toEqual(["set_up_needed", "set_up_needed"]);
  });
  it("end the answer of Home when one of them changes", async () => {
    const until = async (now: string) =>
      instant(
        (await callApi<Any>(db.app, ["user", a.session, "rest:getHome"], "api.home", {}, { now })).valid_until,
      ) as number;
    await pressed();
    expect(await until(after(1))).toBe(instant(after(15)));
    await claim(after(2));
    expect(await until(after(3))).toBeLessThanOrEqual(instant(after(32)) as number);
  });
});

describe("the run that claims a request", () => {
  it("learns what to read: every class of a source with slots", async () => {
    await set("range_marker = 'p-0'", "SRC-A-OUTLOOK", "inbox");
    const request = await pressed();
    const { outcome, data } = await claim(after(1));
    expect(outcome).toBe("committed");
    expect(data).toMatchObject({ read_request_id: request, max_messages: 50, left_out: [] });
    expect(instant(data.lease_until)).toBe(instant(after(31)));
    expect(data.folders.map((x: Any) => [x.binding, x.source_alias, x.folder_class, x.position])).toEqual([
      [id("SRC-A-OUTLOOK"), OUTLOOK, "inbox", "p-0"],
      [id("SRC-A-OUTLOOK"), OUTLOOK, "junk", null],
      [id("SRC-A-OUTLOOK"), OUTLOOK, "sent", null],
    ]);
    for (const folder of data.folders)
      expect([instant(folder.start_from), folder.open_messages]).toEqual([instant(THROUGH), null]);
    expect(await stateOf(request, after(2))).toBe("reading");
  });
  it("learns what to read: the inbox of a source with events, and its messages that are open", async () => {
    await notified("m-9", 1, "failed");
    await pressed("google");
    const { data } = await claim();
    expect(data.folders).toHaveLength(1);
    expect(data.folders[0]).toMatchObject({ source_alias: GMAIL, folder_class: "inbox", position: null });
    expect(data.folders[0].open_messages).toMatchObject({
      total: 1,
      messages: [{ message_ref: "m-9", next_attempt: 2 }],
    });
  });
  it.each([
    ["microsoft", "SRC-A-OUTLOOK"],
    ["google", "SRC-A-GMAIL"],
  ])("at %s starts where the source was connected, or three days before the press", async (provider, source) => {
    await set("verified_through = null, last_outcome = null", source);
    await pressed(provider);
    const first = await claim();
    for (const one of first.data.folders) expect(instant(one.start_from)).toBe(instant(BEGAN));
    await set(`slots_from = '${after(-60)}'`, source);
    await pressed(provider, { now: after(40) });
    const { folders } = (await claim(after(41))).data;
    for (const one of folders) expect(instant(one.start_from)).toBe(instant(after(40 - 3 * 24 * 60)));
  });
  it("gets the oldest open request, each once, and then none", async () => {
    const first = await pressed("google");
    const second = await pressed("microsoft", { now: after(1) });
    const ids = [];
    for (const n of [2, 3, 4]) ids.push((await claim(after(n))).data.read_request_id);
    expect(ids).toEqual([first, second, null]);
  });
  it("gets nothing when nobody has pressed, and leaves no trace", async () => {
    const before = await counted();
    const answer = await claim();
    expect([answer.outcome, answer.data]).toEqual([undefined, { read_request_id: null }]);
    expect(answer).toMatchObject({ coverage: { complete: true, gaps: [] } });
    expect(await counted()).toEqual(before);
  });
  it("gets the same answer for the same key, also when nothing is open any more", async () => {
    await pressed();
    const request_key = randomUUID();
    const first = await claim(AT, { request_key });
    const second = await claim(after(1), { request_key });
    expect(second).toEqual({ outcome: "replay", data: first.data });
  });
  it("shares no request with a second run at the same moment", async () => {
    await pressed();
    const other = await db.connect("aidar_app");
    const answers = await Promise.all([claim(), claim(AT, {}, task.verifier, other)]);
    await other.end();
    expect(answers.filter(({ data }) => data.read_request_id !== null)).toHaveLength(1);
  });
  it("gets no request that is older than an hour, was not started or was replaced", async () => {
    await pressed();
    expect((await claim(after(60))).data.read_request_id).toBeNull();
    const { data } = await press("google", { now: after(61) });
    await started(data.request_id, "refused", {}, { now: after(61) });
    expect((await claim(after(62))).data.read_request_id).toBeNull();
  });
  it("is the client that the person named, and no other", async () => {
    await pressed();
    const foreign = await grantClient(db.admin, b, ["aidar.context", "aidar.events.write"]);
    for (const verifier of [operator, foreign.verifier]) expect((await claim(AT, {}, verifier)).outcome).toBe("denied");
    expect((await claim()).data.read_request_id).not.toBeNull();
  });
  it("learns which connections it may not read, and ends with gaps", async () => {
    await connection("SRC-A-OUTLOOK", `health_subject_id = '${db.seed.subjects["S-A3"]}'`);
    const request = await pressed();
    const { data } = await claim();
    expect([data.folders, data.left_out]).toEqual([[], [id("SRC-A-OUTLOOK")]]);
    const closed = await close(request);
    expect(closed.data).toMatchObject({ state: "closed_with_gaps", missing: [] });
    expect(await stateOf(request, after(4))).toBe("done_with_gaps");
  });
});

describe("the writes of a run", () => {
  let request: string;
  const begin = async (provider = "microsoft") => {
    request = await pressed(provider);
    await claim();
  };
  beforeEach(() => begin());

  it("need the request, because this client writes nothing else", async () => {
    const before = await counted();
    expect((await submit({})).outcome).toBe("denied");
    expect((await report(request, { read_request_id: undefined })).outcome).toBe("denied");
    expect(
      (await close(request, after(3), { run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "09:00" } }))
        .outcome,
    ).toBe("denied");
    expect(await counted()).toEqual(before);
  });
  it("are refused to a client that holds other work, and for a request that it has not claimed", async () => {
    expect((await submit({}, request, after(1), operator)).outcome).toBe("denied");
    expect((await report(request, {}, after(1), operator)).outcome).toBe("denied");
    const waiting = await pressed("google", { now: after(1) });
    for (const other of [waiting, randomUUID(), "q-1"]) {
      expect(refused(await submit({}, other, after(2)))).toEqual(ENDED);
      expect(refused(await report(other))).toEqual(ENDED);
      expect(refused(await close(other))).toEqual(ENDED);
    }
  });
  it("store a message, and count what is new", async () => {
    const first = await submit({ message: "m-10", instance: "policy-10", quote: "100.00" }, request);
    expect(first).toMatchObject({ outcome: "committed", data: { disposition: "created" } });
    await submit({ message: "m-11", instance: "policy-11" }, request);
    await submit({ message: "m-12", instance: "policy-10" }, request);
    await report(request, { counts: { ...NONE, event_entry: 2, no_action: 5 } });
    expect((await readRequest(request, { now: after(3) })).data.result).toMatchObject({ read: 7, entries: 2, held: 0 });
  });
  it.each([
    ["slot", "SRC-A-OUTLOOK"],
    ["event", "SRC-A-GMAIL"],
  ])("add nothing for a message that a %s has already brought", async (kind, source) => {
    if (kind === "event") {
      await close(request);
      request = await pressed("google", { now: after(4) });
      await claim(after(4));
    }
    const message = { source, message: `m-${kind}`, instance: `policy-${kind}`, quote: "250.00" };
    const first = await submit(message, undefined, AT, operator);
    expect(first.data.disposition).toBe("created");
    const before = await counted();
    const second = await submit(message, request, after(5));
    expect(second).toMatchObject({ outcome: "committed", data: { disposition: "unchanged" } });
    expect([second.data.event_id, second.data.row_version]).toEqual([first.data.event_id, first.data.row_version]);
    expect(await counted()).toEqual({ ...before, "ops.receipt": before["ops.receipt"] + 1 });
    expect((await rowOf(request)).counts).toEqual({ entries: [], held: [], again: [] });
  });
  it("count a held entry until it takes effect", async () => {
    const message = { message: "m-20", instance: "policy-20", quote: "100.00" };
    await submit({ ...message, received: after(-30) }, request);
    const other = { message: "m-21", instance: "policy-20", quote: "200.00" };
    expect((await submit(other, request)).outcome).toBe("held");
    expect((await submit(other, request)).outcome).toBe("held");
    const result = async () => (await readRequest(request, { now: after(3) })).data.result;
    expect(await result()).toMatchObject({ entries: 1, held: 1 });
    expect((await submit({ ...other, revision: "2", received: after(-20) }, request)).outcome).toBe("committed");
    expect(await result()).toMatchObject({ entries: 1, held: 0 });
  });
  it("go to the sources of the request only", async () => {
    const source = ["invalid", ["source.binding", "issue.not_allowed"]];
    expect(refused(await submit({ source: "SRC-A-GMAIL" }, request))).toEqual(source);
    expect(refused(await report(request, { source_alias: GMAIL }))).toEqual([
      ...["invalid", ["source_alias", "issue.not_allowed"]],
    ]);
    expect(refused(await report(request, { folder_class: "archive" }))).toEqual([
      ...["invalid", ["folder_class", "issue.not_allowed"]],
    ]);
  });
  it("end with the time limit: nothing is stored after it, but a stored answer is given again", async () => {
    const request_key = randomUUID();
    const stored = await report(request, { request_key }, after(29));
    const before = await counted();
    expect(refused(await submit({}, request, after(30)))).toEqual(ENDED);
    expect(refused(await report(request, {}, after(30)))).toEqual(ENDED);
    expect(refused(await close(request, after(30)))).toEqual(ENDED);
    expect(await counted()).toEqual(before);
    const again = await report(
      request,
      { request_key, read_at: after(29), interval: { start: THROUGH, end: after(29) } },
      after(40),
    );
    expect(again).toEqual({ outcome: "replay", data: stored.data });
  });
  it("end when the person has pressed again", async () => {
    await pressed("microsoft", { now: after(30) });
    const before = await counted();
    expect(refused(await submit({}, request, after(31)))).toEqual(ENDED);
    expect(await counted()).toEqual(before);
  });
});

describe("a report of a run", () => {
  let request: string;
  const begin = async (provider = "microsoft") => {
    request = await pressed(provider);
    await claim();
  };
  const result = async () => (await readRequest(request, { now: after(4) })).data.result;
  const all = async () => {
    for (const folder_class of ["inbox", "sent", "junk"]) await report(request, { folder_class });
  };

  it("moves the boundary of a source with slots, and the next slot goes on from there", async () => {
    await begin();
    const { data } = await report(request);
    expect(data).toMatchObject({ source_alias: OUTLOOK, folder_class: "inbox", last_outcome: "completed" });
    const now = await boundary(OUTLOOK);
    expect([instant(now.verified_through), now.position]).toEqual([instant(after(2)), "p-1"]);
  });
  it("moves the boundary of a source with events, opens no line there and is no event", async () => {
    await begin("google");
    await report(request, { source_alias: GMAIL });
    expect(instant((await boundary(GMAIL)).verified_through)).toBe(instant(after(2)));
    const failed = await report(request, { source_alias: GMAIL, outcome: "failed", interval: null }, after(3));
    expect(failed.data).toMatchObject({ last_outcome: "failed", open_failures: 0 });
    const { rows } = await db.admin.query(
      "select last_event_at from source.coverage where connection_id = $1 and folder_class = 'inbox'",
      [id("SRC-A-GMAIL")],
    );
    expect(rows).toEqual([{ last_event_at: null }]);
    expect((await db.admin.query("select 1 from ops.exception")).rowCount).toBe(0);
  });
  it("counts a class that is read again from the same start once", async () => {
    await begin();
    const from = (start: string, n: number) => ({
      ...{ interval: { start, end: after(1) }, counts: { ...NONE, no_action: n } },
    });
    await report(request, { ...from(THROUGH, 10), outcome: "partial" });
    await report(request, from(THROUGH, 12));
    expect((await result()).read).toBe(12);
    await report(request, from(after(1), 2));
    await report(request, { folder_class: "sent", ...from(THROUGH, 5) });
    expect((await result()).read).toBe(19);
  });
  it("is no slot and closes none", async () => {
    await begin();
    await all();
    expect((await close(request)).data).toMatchObject({ state: "closed", missing: [] });
    expect((await db.admin.query("select 1 from ops.run where origin = 'operator'")).rowCount).toBe(0);
    const { data } = await closeSlot();
    expect(data.state).toBe("closed_with_gaps");
    expect(data.missing.filter((x: Any) => x.source_alias === OUTLOOK)).toHaveLength(3);
  });
  it("closes no slot of a source that belongs to one person's health either", async () => {
    const health = db.seed.subjects["S-A3"] as string;
    await connection("SRC-A-OUTLOOK", `health_subject_id = '${health}'`);
    await db.admin.query(
      `update access.client_grant set scopes = scopes || '{aidar.health.read,aidar.health.write}', health_read_subject_ids = $1,
         health_write_subject_ids = $1`,
      [[health]],
    );
    await db.admin.query(
      "update source.coverage set mode = 'on_request', slot_times = '{}' where folder_class = 'calendar'",
    );
    await begin();
    await all();
    const reading = await close(request);
    const { data } = await closeSlot();
    await db.admin.query("delete from ops.run where origin = 'operator'");
    for (const folder_class of ["inbox", "sent", "junk"]) await slot(folder_class);
    const kept = await closeSlot();
    await db.admin.query(
      `update source.coverage set mode = 'slot', slot_times = (select slot_times from source.coverage where connection_id = $1
         and folder_class = 'inbox') where folder_class = 'calendar'`,
      [id("SRC-A-OUTLOOK")],
    );
    await db.admin.query(
      `update access.client_grant set scopes = scopes[1:2], health_read_subject_ids = '{}', health_write_subject_ids = '{}'
       where 'aidar.events.write' = any (scopes)`,
    );
    expect([reading.data.state, data.state, kept.data.state]).toEqual(["closed", "closed_with_gaps", "closed"]);
  });
  it("with more mail left ends at the last message, and the next reading includes that instant", async () => {
    await begin();
    const last = after(-20);
    const more = { interval: { start: THROUGH, end: last }, more_left: true };
    const half = {
      report: { mode: "range", start_position: null, end_position: null },
      counts: { ...NONE, no_action: 50 },
    };
    await report(request, { ...more, ...half });
    for (const folder_class of ["sent", "junk"]) await report(request, { folder_class });
    const closed = await close(request);
    expect(closed.data).toMatchObject({ state: "closed_with_gaps", missing: [{ folder_class: "inbox" }] });
    const { read, more: left, covered } = await result();
    expect([read, left]).toEqual([56, true]);
    expect(covered).toEqual([{ connection_id: id("SRC-A-OUTLOOK"), alias: OUTLOOK, through: expect.any(String) }]);
    expect(instant(covered[0].through)).toBe(instant(last));
    const next = await pressed("microsoft", { now: after(5) });
    const { folders } = (await claim(after(5))).data;
    expect([instant(folders[0].start_from), folders[0].position]).toEqual([instant(last), null]);
    await report(next, { interval: { start: last, end: after(6) } }, after(6));
    expect(instant((await boundary(OUTLOOK)).verified_through)).toBe(instant(after(6)));
  });
  it("with more mail left moves nothing when its last message is older than the boundary", async () => {
    await set("range_marker = 'p-0'", "SRC-A-OUTLOOK", "inbox");
    await begin();
    const old = { start: after(-600), end: after(-300) };
    await report(request, {
      ...{ interval: old, more_left: true },
      report: { mode: "range", start_position: "p-0", end_position: null },
    });
    const now = await boundary(OUTLOOK);
    expect([instant(now.verified_through), now.position]).toEqual([instant(THROUGH), "p-0"]);
  });
  it("says so when more is left, and only then, and names no position with it", async () => {
    await begin();
    const more_left = ["invalid", ["more_left", "issue.not_allowed"]];
    expect(refused(await report(request, { more_left: true }))).toEqual([
      ...["invalid", ["report.end_position", "issue.not_allowed"]],
    ]);
    expect(refused(await slot("inbox", { more_left: true }))).toEqual(more_left);
    await begin("google");
    expect(refused(await again(request, "m-1", 1, "completed", { more_left: true }))).toEqual(more_left);
  });
  it("moves nothing when a slot was faster, and the next reading shows that nothing is missing", async () => {
    await set("range_marker = 'p-0'");
    await begin();
    const from = (start: string | null, end: string) => ({
      report: { mode: "range", start_position: start, end_position: end },
    });
    await slot("inbox", from("p-0", "s-1"), after(1));
    for (const folder_class of ["inbox", "sent", "junk"])
      await report(request, { folder_class, ...from("p-0", "p-1") });
    expect((await boundary(OUTLOOK)).position).toBe("s-1");
    const { data } = await close(request);
    expect(data).toMatchObject({ state: "closed_with_gaps", missing: [{ folder_class: "inbox" }] });
    request = await pressed("microsoft", { now: after(5) });
    const { folders } = (await claim(after(5))).data;
    for (const { folder_class, position } of folders)
      await report(request, { folder_class, ...from(position, "q-1") }, after(6));
    expect((await close(request, after(7))).data).toMatchObject({ state: "closed", missing: [] });
  });
  it("that never came leaves the boundary, and the next slot goes on from there", async () => {
    await begin();
    await report(request);
    expect(await stateOf(request, after(30))).toBe("not_finished");
    expect((await readRequest(request, { now: after(31) })).data.result).toMatchObject({ read: 3, more: false });
    expect(instant((await boundary(OUTLOOK, "sent")).verified_through)).toBe(instant(THROUGH));
    await slot("sent", {}, after(51));
    expect(instant((await boundary(OUTLOOK, "sent")).verified_through)).toBe(instant(after(51)));
    expect(instant((await boundary(OUTLOOK, "inbox")).verified_through)).toBe(instant(after(2)));
  });
  it("names its request and no slot, and a single message only of a source with events", async () => {
    await begin();
    const trigger = ["invalid", ["trigger", "issue.not_allowed"]];
    const at = { slot: { local_date: "2027-02-12", local_time: "09:00" } };
    expect(refused(await report(request, { trigger: at }))).toEqual(trigger);
    expect(refused(await report(request, { trigger: { event_ref: "n-1" } }))).toEqual(trigger);
    const single = { mode: "message", message_ref: "m-1", attempt: 1 };
    expect(refused(await report(request, { report: single }))).toEqual([
      ...["invalid", ["report.mode", "issue.not_allowed"]],
    ]);
  });
  it("reads the messages that were open, and a line that stays open leaves a gap", async () => {
    for (const ref of ["m-1", "m-2"]) await notified(ref, 1, "failed");
    await begin("google");
    await again(request, "m-1", 2, "completed");
    await again(request, "m-2", 2, "failed");
    expect(refused(await again(request, null as unknown as string, 1, "failed"))).toEqual([
      ...["invalid", ["report.message_ref", "issue.missing"]],
    ]);
    await report(request, { source_alias: GMAIL });
    expect((await result()).read).toBe(4);
    const { data } = await close(request);
    expect(data).toMatchObject({ state: "closed_with_gaps", missing: [{ source_alias: GMAIL, message_ref: "m-2" }] });
    expect((await boundary(GMAIL)).open_messages.messages).toMatchObject([{ message_ref: "m-2", next_attempt: 3 }]);
  });
});

describe("the end of a run", () => {
  let request: string;
  beforeEach(async () => {
    request = await pressed();
    await claim();
  });
  it("names each class that was not read, and the source that stopped meanwhile", async () => {
    await report(request);
    await report(request, { folder_class: "sent", outcome: "partial" });
    await connection("SRC-A-OUTLOOK", "state = 'expired'");
    const { data } = await close(request);
    expect([data.run_id, data.state]).toEqual([request, "closed_with_gaps"]);
    expect(data.missing.map((x: Any) => [x.binding, x.folder_class, x.message_ref])).toEqual([
      [id("SRC-A-OUTLOOK"), "junk", null],
      [id("SRC-A-OUTLOOK"), "sent", null],
    ]);
  });
  it("comes once: the same key gives the same answer, and another one finds the request ended", async () => {
    const request_key = randomUUID();
    const first = await close(request, after(3), { request_key });
    expect(await close(request, after(50), { request_key })).toEqual({ outcome: "replay", data: first.data });
    expect(refused(await close(request, after(4)))).toEqual(ENDED);
    expect(refused(await report(request, {}, after(4)))).toEqual(ENDED);
    expect(await stateOf(request, after(50))).toBe("done_with_gaps");
  });
  it("belongs to the request, and to no other kind of run", async () => {
    expect(refused(await close(request, after(3), { read_request_id: undefined }))).toEqual([
      ...["invalid", ["read_request_id", "issue.missing"]],
    ]);
    const slot = { run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "09:00" } };
    const mixed = { ...slot, evidence: EVIDENCE, read_request_id: request };
    expect(refused(await write("close_run", mixed, after(3), operator))).toEqual([
      ...["invalid", ["run.kind", "issue.not_allowed"]],
    ]);
  });
  it("frees the button", async () => {
    for (const folder_class of ["inbox", "sent", "junk"]) await report(request, { folder_class });
    await close(request);
    const { microsoft } = await home(after(4));
    expect(microsoft).toMatchObject({ state: "ready", last: { request_id: request, state: "done" } });
    expect(microsoft.last.result).toMatchObject({ read: 9, entries: 0, held: 0, more: false });
  });
});

describe("the context of the client behind the buttons", () => {
  it("offers the claim and the three writes, and no boundary, because the claim names what to read", async () => {
    const { writer_roles, capabilities, boundaries, expected_slots } = await context(task.verifier);
    expect([writer_roles, boundaries, expected_slots]).toEqual([["mail_request"], [], []]);
    const tools = ["claim_mail_read", "submit_event", "report_coverage", "close_run"];
    expect(tools.map((tool) => capabilities[tool])).toEqual(tools.map(() => "available"));
    expect((await context()).capabilities.claim_mail_read).toBe("blocked");
  });
  it("is never given to a client by its connection", async () => {
    await db.admin.query("delete from access.writer_role where function = 'mail_request'");
    await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    const { rows } = await db.admin.query("select 1 from access.writer_role where function = 'mail_request'");
    expect(rows).toEqual([]);
  });
});

describe("the rows of a request", () => {
  it("are in an export, with the account that pressed", async () => {
    const request = await pressed();
    const copy = await readCopy(db.database, db.seed.exportVerifier, AT);
    expect(copy.get("source.read_request")).toMatchObject([{ read_request_id: request, account_id: a.account }]);
  });
  it("are closed to every other account of the workspace, also in the table", async () => {
    const other = await member();
    await pressed();
    const count = (who: { session: Buffer }) =>
      asPrincipal(
        db.app,
        ["user", who.session, "rest:getMailRead"],
        async () => (await db.app.query("select count(*)::int as n from source.read_request")).rows[0].n,
      );
    expect([await count(a), await count(other), await count(b)]).toEqual([1, 0, 0]);
  });
  it("are not written for another account", async () => {
    const row = { tenant_id: a.tenant, account_id: b.account, provider: "google", connection_ids: [id("SRC-A-GMAIL")] };
    await asPrincipal(db.app, ["user", a.session, "rest:createMailRead"], async () => {
      const text = `insert into source.read_request (${Object.keys(row)}) values ($1, $2, $3, $4)`;
      expect(await errorOf(db.app, text, Object.values(row))).toBe("42501");
    });
    await expect(put(db.admin, "source.read_request", { ...row, connection_ids: [] })).rejects.toMatchObject({
      code: "23514",
    });
  });
});

describe("the sample of a request for other suites", () => {
  const states: ReadingState[] = [
    "asked",
    "uncertain",
    "not_begun",
    "reading",
    "not_finished",
    "done",
    "done_with_gaps",
  ];
  it.each([...states, "not_started" as const])("is read as %s", async (state) => {
    const request = await seedMailRead(db.admin, a, state, { now: AT });
    const { data } = await readRequest(request);
    expect(data).toMatchObject({ request_id: request, provider: "microsoft", state });
    expect(data.reason).toBe(state === "not_started" ? "unavailable" : null);
    const open = ["asked", "uncertain", "reading"].includes(state);
    expect((await home()).microsoft).toMatchObject({ state: open ? "busy" : "ready", last: data });
  });
  it("shows what its run has read, and that an account is not covered to its end", async () => {
    const counts = { read: 50, entries: 4, held: 2, more: true };
    const whole = await seedMailRead(db.admin, a, "done", { now: AT, counts });
    const through = new Date(Date.parse(AT) - 5 * 60_000).toISOString();
    const { result } = (await readRequest(whole)).data;
    expect({ ...result, covered: null }).toEqual({ ...counts, covered: null });
    expect(result.covered).toMatchObject([{ alias: OUTLOOK }]);
    expect(instant(result.covered[0].through)).toBe(instant(through));
    const partly = await seedMailRead(db.admin, a, "done_with_gaps", { now: AT, provider: "google" });
    const gap = (await readRequest(partly)).data.result.covered[0];
    expect(instant(gap.through)).toBeLessThan(instant(through) as number);
  });
  it("allows one open request for each provider, as a press does", async () => {
    await seedMailRead(db.admin, a, "asked", { now: AT });
    await expect(seedMailRead(db.admin, a, "reading", { now: AT })).rejects.toMatchObject({ code: "23505" });
    await seedMailRead(db.admin, a, "reading", { now: AT, provider: "google" });
  });
});
