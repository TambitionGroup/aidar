// The health marker of a submission (Data Design 05, "Health content outside the health tables"): what arrives from a
// source of somebody's health carries the marker of that person in every row, and a caller without health access learns
// nothing of it. The database refuses an unmarked row behind a marked source, and a row about a marked event takes the
// marker, whatever function writes it.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Document, type Places, seedDocument, seedRenewal, seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, connectClient, errorOf as errorIn, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("marker");
const AT = "2027-02-12T07:00:00-05:00";
let a: Actor;
let health: Buffer;
let writer: Buffer; // health.write without health.read
let reader: Buffer; // no health access
const id = (name: string) => idOf(a.tenant, name);

type Result = {
  outcome: string;
  data: { receipt_id: string; event_id: string; row_version: number; disposition: string };
};
type Input = { key?: string; binding?: string; message?: string; policy: string; quote?: string; at?: string };
const submit = async (input: Input, verifier = health) => {
  const mail = (input.binding ?? "MAIL-HEALTH") !== "SRC-A-GD1";
  const body = {
    ...{ schema: "aidar.event.v1", request_key: input.key ?? randomUUID() },
    source: {
      ...{
        binding: id(input.binding ?? "MAIL-HEALTH"),
        message_ref: input.message ?? `m-${randomUUID()}`,
        revision: "1",
      },
      ...(mail && { received_at: input.at ?? "2027-02-11T09:00:00-05:00" }),
    },
    event: {
      ...{ kind: "policy_renewal", instance_ref: input.policy, term_end: "2027-04-12", state: "proposed" },
      quote: { amount: input.quote ?? "210.00", currency: "CAD" },
    },
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const args = { request_key: body.request_key, fingerprint, input: body };
  // One designated writer per function stands in front of this. Here the rows are tested, for more than one client.
  const role =
    "update access.writer_role set client_grant_id = (select client_grant_id from access.client_token where verifier = $1)";
  await db.admin.query(role, [verifier]);
  return callApi<Result>(db.app, ["client", verifier, "mcp:submit_event"], "api.submit_event", args, {
    now: AT,
    mode: "write",
  });
};
const errorOf = async (sql: string, values: unknown[]) => {
  await db.admin.query("begin");
  const error = await errorIn(db.admin, sql, values);
  await db.admin.query("rollback");
  return error;
};
const rows = async (sql: string, values: unknown[]) => (await db.admin.query(sql, values)).rows;
/** The marker of every row that one submission left. */
const marks = async ({ data }: Result, key: string) => {
  const found = await rows(
    `select 'event' as "of", health_subject_id as mark from life.event where event_id = $1
     union all select 'item', health_subject_id from life.obligation where event_id = $1
     union all select 'log', health_subject_id from report.daily_log where object_id = $1
     union all select 'source event', health_subject_id from source.source_event where event_id = $1
     union all select 'evidence', s.health_subject_id from life.event_evidence x join source.evidence s using (evidence_id) where x.event_id = $1
     union all select 'audit', health_subject_id from ops.audit_event where object_id = $1
     union all select 'receipt', health_subject_id from ops.receipt where request_key = $2`,
    [data.event_id, key],
  );
  return Object.fromEntries(found.map((row) => [row.of, row.mark]));
};
const EVERY = ["event", "item", "log", "source event", "evidence", "audit", "receipt"];

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor };
  await seedSources(db.admin, places, AT);
  await seedRenewal(db.admin, places);
  await put(db.admin, "source.connection", {
    ...{
      tenant_id: a.tenant,
      connection_id: id("MAIL-HEALTH"),
      kind: "mail",
      provider: "gmail",
      account_alias: "Clinic mail",
    },
    ...{ owner_account_id: a.account, state: "active", state_since: AT, health_subject_id: a.self },
  });
  await put(db.admin, "source.coverage", {
    ...{ tenant_id: a.tenant, connection_id: id("MAIL-HEALTH"), folder_class: "inbox", mode: "event" },
    health_subject_id: a.self,
  });
  const file: Document = { id: "DOC-HEALTH", kind: "drive_file", source: "SRC-A-GD1", folder: "Insurance" };
  await seedDocument(db.admin, a, file, a.self, AT);
  await keepSessions(db.admin);
  const scopes = ["aidar.context", "aidar.events.write"];
  health = await connectClient(db.admin, a, [...scopes, "aidar.health.read", "aidar.health.write"], {
    read: [a.self],
    add: [a.self],
  });
  writer = await connectClient(db.admin, a, [...scopes, "aidar.health.write"], { add: [a.self] });
  reader = await connectClient(db.admin, a, ["aidar.context", "aidar.search", "aidar.events.write"]);
});

describe("the neutral title of a marked event", () => {
  // Finding N10 of the slice review: a policy renewal from a health source was called an appointment.
  it("says appointment for a calendar entry only, on Home, in a list and in the detail", async () => {
    const titles: Record<string, unknown[]> = {};
    for (const kind of ["calendar_entry", "policy_renewal"]) {
      const event = id(`neutral/${kind}`);
      const own = { tenant_id: a.tenant, event_id: event };
      await put(db.admin, "life.event", {
        ...{ ...own, domain: "health", kind, state: "confirmed", health_subject_id: a.self },
      });
      await put(db.admin, "life.event_version", {
        ...{ ...own, version_no: 1, title: "Synthetic words", state: "confirmed", change_key: "event.created" },
        ...{ starts_at: "2027-02-12T09:00:00-05:00", actor: a.account, actor_kind: "user" },
      });
      const user = (route: string, name: string, args: object = {}) =>
        callApi<{ snapshot: string; data: Record<string, never> & { rows: { record_id: string; title: unknown }[] } }>(
          db.app,
          ["user", a.session, `rest:${route}`],
          `api.${name}`,
          args,
          { now: AT },
        );
      const home = await user("getHome", "home");
      const list = await user("listAttention", "list_attention", { snapshot: home.snapshot, bucket: "agenda_today" });
      titles[kind] = [
        list.data.rows.find((row) => row.record_id === event)?.title,
        (home.data.next_appointment as { title: unknown } | undefined)?.title,
        (await user("getEvent", "get_event", { id: event })).data.title,
      ];
      await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [event]);
    }
    expect(titles).toEqual({
      calendar_entry: Array(3).fill({ neutral_key: "title.health_appointment" }),
      policy_renewal: Array(3).fill({ neutral_key: "title.health_follow_up" }),
    });
  });
});

describe("a submission from a health source", () => {
  it.each([
    ["a mail connection", "MAIL-HEALTH", "clinic-message-1"],
    ["a file in a drive", "SRC-A-GD1", "DOC-HEALTH"],
  ])("marks every row that it writes: %s", async (_name, binding, message) => {
    const key = randomUUID();
    const result = await submit({ key, binding, message, policy: `health-plan-${binding}` });
    expect(result).toMatchObject({ outcome: "committed", data: { disposition: "created" } });
    expect(await marks(result, key)).toEqual(Object.fromEntries(EVERY.map((name) => [name, a.self])));

    const detail = (verifier: Buffer) =>
      callApi<{ outcome?: string; data?: unknown }>(
        db.app,
        ["client", verifier, "mcp:get_event"],
        "api.get_event",
        { id: result.data.event_id },
        { now: AT },
      );
    expect(await detail(reader)).toEqual({ outcome: "not_found" });
    expect((await detail(health)).data).toMatchObject({ title: { neutral_key: "title.health_follow_up" } });
    await asPrincipal(db.app, ["client", reader, "mcp:get_event"], async () => {
      const seen = await db.app.query(
        `select (select count(*)::int from life.event where event_id = $1) as events,
           (select count(*)::int from life.event_version where event_id = $1) as versions,
           (select count(*)::int from life.event_evidence where event_id = $1) as quotes,
           (select count(*)::int from life.obligation where event_id = $1) as items,
           (select count(*)::int from source.evidence where message_ref = $2) as messages,
           (select count(*)::int from source.source_event where message_ref = $2) as sources,
           (select count(*)::int from report.daily_log where object_id = $1) as log`,
        [result.data.event_id, message],
      );
      expect(new Set(Object.values(seen.rows[0]))).toEqual(new Set([0]));
    });
  });
  it("never joins the event of an ordinary source, in either order", async () => {
    const plain = { binding: "SRC-A-GMAIL", policy: "policy-of-both" };
    const first = await submit({ ...plain, quote: "100.00" });
    const marked = await submit({ policy: "policy-of-both", quote: "120.00", at: "2027-02-11T10:00:00-05:00" });
    const again = await submit({ ...plain, quote: "100.00", at: "2027-02-11T11:00:00-05:00" });
    expect(marked.data).toMatchObject({ row_version: 1, disposition: "created" });
    expect(marked.data.event_id).not.toBe(first.data.event_id);
    expect(again.data).toMatchObject({ event_id: first.data.event_id, disposition: "unchanged" });
    const found = await rows(
      "select health_subject_id as mark from life.event where instance_ref = 'policy-of-both'",
      [],
    );
    expect(found.map(({ mark }) => mark).toSorted()).toEqual([a.self, null].toSorted());
  });
  it("finds its own event again without a right to read", async () => {
    const policy = "policy-write-only";
    const first = await submit({ policy }, writer);
    const second = await submit({ policy, quote: "215.00", at: "2027-02-11T10:00:00-05:00" }, writer);
    expect(second.data).toMatchObject({ event_id: first.data.event_id, row_version: 2, disposition: "revised" });
  });
  it("marks the line, the receipt and the audit row of a write that is not carried out", async () => {
    const policy = "policy-refused";
    const [key, held] = [randomUUID(), randomUUID()];
    const message = { policy, message: "clinic-message-2" };
    await submit({ ...message, key });
    expect(await submit({ ...message, key, quote: "1.00" })).toEqual({ outcome: "conflict_key" });
    expect((await submit({ ...message, key: held, quote: "2.00" })).outcome).toBe("held");
    const lines = () =>
      rows(
        `select kind, source_ref, state, health_subject_id as mark from ops.exception where source_ref = any ($1)
         order by kind desc`,
        [[key, message.message]],
      );
    expect(await lines()).toEqual([
      { kind: "refused_write", source_ref: key, state: "open", mark: a.self },
      { kind: "held_message", source_ref: message.message, state: "open", mark: a.self },
    ]);
    expect(await rows("select health_subject_id as mark from ops.receipt where request_key = $1", [held])).toEqual([
      { mark: a.self },
    ]);
    const audit =
      "select distinct health_subject_id as mark from ops.audit_event where action = 'submit_event' and reason_code = any ($1)";
    expect(await rows(audit, [["other_amount_in_message", "conflict_key"]])).toEqual([{ mark: a.self }]);
    // An ordinary submission about the same policy settles its own lines only. What a message asks stays with that message.
    await submit({ binding: "SRC-A-GMAIL", policy });
    expect((await lines()).map(({ state }) => state)).toEqual(["open", "open"]);
    await submit({ policy, at: "2027-02-11T12:00:00-05:00" });
    expect((await lines()).map(({ state }) => state)).toEqual(["resolved", "open"]);
  });
  it("shows an amount that waits to who may see the health of that person, and to nobody else", async () => {
    // A second member of the workspace, without a right to this person's health.
    const other = db.seed.actors["U-A2"] as Actor;
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
    const session = Buffer.from(randomUUID().replaceAll("-", "").repeat(2), "hex");
    await put(db.admin, "access.session", {
      ...{ tenant_id: a.tenant, account_id: other.account, verifier: session },
      ...{ idle_expires_at: "2030-01-01Z", absolute_expires_at: "2030-01-01Z" },
    });
    type Row = { record_id: string; title: object; reason: object; next_action: object };
    type Frame = { snapshot: string; data: { counts: Record<string, { value: number }>; next_items: Row[] } };
    const home = async (who: Buffer) => {
      const frame = await callApi<Frame>(db.app, ["user", who, "rest:getHome"], "api.home", {}, { now: AT });
      const failures = Object.entries(frame.data.counts).find(([key]) => /failure/.test(key))?.[1].value as number;
      return { failures, frame };
    };
    const before = { self: await home(a.session), other: await home(session) };
    const policy = "policy-waits";
    const first = await submit({ policy, quote: "300.00" });
    const second = await submit({ policy, quote: "310.00", at: "2027-02-11T09:00:00-05:00" }); // the same second
    expect(second).toMatchObject({ outcome: "held", data: { event_id: first.data.event_id, reason: "order_unknown" } });
    expect((await home(a.session)).failures).toBe(before.self.failures + 1);
    const seen = await home(session);
    expect(seen.failures).toBe(before.other.failures);
    expect(seen.frame.data).toEqual(before.other.frame.data);
    const item = (
      await rows("select obligation_id from life.obligation where event_id = $1", [first.data.event_id])
    )[0];
    const { snapshot } = (await home(a.session)).frame;
    const page = { snapshot, bucket: "processing_failures" };
    const route = ["user", a.session, "rest:listAttention"] as [string, Buffer, string];
    const list = await callApi<{ data: { rows: Row[] } }>(db.app, route, "api.list_attention", page, { now: AT });
    const row = list.data.rows.find((one) => one.record_id === item?.obligation_id);
    // Home says nothing of the content. The page of the event, which needs the right, leads to the choice.
    expect(row).toMatchObject({
      title: { neutral_key: "title.health_follow_up" },
      next_action: { label_key: "action.open_in_health" },
    });
  });
  it("does not exist for a client without health access", async () => {
    expect(await submit({ policy: "policy-none" }, reader)).toEqual({ outcome: "not_found" });
  });
});

describe("an unmarked row behind health content", () => {
  it.each([
    [
      "evidence of a marked connection",
      "source.evidence",
      { kind: "mail_reference", connection_id: "MAIL-HEALTH", message_ref: "x", message_revision: "1" },
    ],
    [
      "a source event of a marked connection",
      "source.source_event",
      { connection_id: "MAIL-HEALTH", message_ref: "x", message_revision: "1" },
    ],
    [
      "a source event of a marked event",
      "source.source_event",
      { connection_id: "SRC-A-GMAIL", message_ref: "x", message_revision: "1", event_id: "EVENT" },
    ],
    [
      "an item of a marked event",
      "life.obligation",
      { event_id: "EVENT", domain: "personal", kind: "follow_up", title: "x", state: "open" },
    ],
    [
      "a proposal about a marked event",
      "life.proposal",
      { event_id: "EVENT", kind: "calendar_move", changes_provider: true },
    ],
    [
      ...(["a log entry about a marked event", "report.daily_log"] as const),
      {
        object_kind: "event",
        object_id: "EVENT",
        material_revision: 1,
        change_type: "event.created",
        occurred_at: AT,
        business_date: "2027-02-12",
        zone: "America/Toronto",
        provenance: "operator",
        certainty: "evidenced",
      },
    ],
  ])("is refused, or takes the marker: %s", async (_name, table, values) => {
    await put(db.admin, "life.event", {
      ...{ tenant_id: a.tenant, event_id: id("EVENT"), domain: "personal", kind: "policy_renewal", state: "proposed" },
      health_subject_id: a.self,
    });
    const row = Object.entries({
      ...values,
      ...(table === "report.daily_log" && { actor: a.account }),
    }).map(([name, value]) => [
      name,
      ["MAIL-HEALTH", "SRC-A-GMAIL", "EVENT"].includes(`${value}`) ? id(`${value}`) : value,
    ]);
    const insert = async (more: [string, unknown][]) => {
      const all = [["tenant_id", a.tenant], ...row, ...more];
      const sql = `insert into ${table} (${all.map(([name]) => name)}) values (${all.map((_, n) => `$${n + 1}`)})
        returning health_subject_id`;
      await db.admin.query("begin");
      const made = await db.admin
        .query(
          sql,
          all.map(([, value]) => value),
        )
        .then(({ rows }) => rows[0].health_subject_id)
        .catch((error) => error.code);
      await db.admin.query("rollback");
      return made;
    };
    expect(await insert([])).toBe(table.startsWith("source.") ? "23514" : a.self);
    expect(await insert([["health_subject_id", a.self]])).toBe(a.self);
  });
  it("is refused as the event of marked evidence", async () => {
    const values = [a.tenant, id("EVT-RENEWAL-2027"), id("evidence/DOC-HEALTH/1")];
    const link =
      "insert into life.event_evidence (tenant_id, event_id, evidence_id, role) values ($1, $2, $3, 'support')";
    expect(await errorOf(link, values)).toBe("23514");
  });
});
