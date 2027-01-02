// XO-01: what a run learns from Aidar before it reads, and when a boundary or a closure may be believed (Data Design 05
// "Write without read" rule 6, 08 "Who writes a coverage row", API 07 get_context, report_coverage and close_run).
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { emptyList } from "./calendar-run.ts";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import { callApi, connectClient, everybody, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("run_protocol");
const AT = "2027-02-12T09:10:00-05:00";
const THROUGH = "2027-02-12T08:00:00-05:00";
const BEGAN = "2027-02-10T12:00:00-05:00"; // the source was connected
const GMAIL = "Gmail • Personal";
const OUTLOOK = "Outlook • Personal";
const CALENDAR = "Outlook calendar • Personal primary";
let a: Actor;
let operator: Buffer;
const id = (name: string) => idOf(a.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
const context = async (verifier = operator, now = AT) =>
  (await callApi<Any>(db.app, ["client", verifier, "mcp:get_context"], "api.get_context", {}, { now })).data;
function write(tool: string, input: { request_key: string; [name: string]: unknown }, now = AT, verifier = operator) {
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const args = { request_key: input.request_key, fingerprint, input };
  return callApi<Any>(db.app, ["client", verifier, `mcp:${tool}`], `api.${tool}`, args, { now, mode: "write" });
}
const NONE = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
const message = (ref: string, attempt: number, outcome: string, now = AT) =>
  write(
    "report_coverage",
    {
      ...{
        request_key: randomUUID(),
        source_alias: GMAIL,
        folder_class: "inbox",
        interval: null,
        counts: NONE,
        outcome,
      },
      ...{ trigger: { event_ref: `n-${ref}` }, read_at: now, report: { mode: "message", message_ref: ref, attempt } },
    },
    now,
  );
/** A completed report of one folder for the slot of 09:00. */
const range = (start: string | null, change: object = {}) =>
  write("report_coverage", {
    ...{ request_key: randomUUID(), source_alias: OUTLOOK, folder_class: "inbox", counts: NONE, outcome: "completed" },
    trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } },
    read_at: "2027-02-12T09:05:00-05:00",
    interval: { start, end: "2027-02-12T09:05:00-05:00" },
    report: { mode: "range", start_position: null, end_position: "p-1" },
    ...change,
  });
/** The calendar was listed to its end for the slot of 09:00. */
const calendar = () => write("report_calendar", emptyList(id("SRC-A-CAL"), "2027-02-12", "09"));
const close = (kind = "mail_slot", local_time: string | null = "09:00") =>
  write("close_run", {
    request_key: randomUUID(),
    run: { kind, local_date: "2027-02-12", local_time },
    evidence: { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null },
  });
const boundary = async (alias: string, folder = "inbox") =>
  (await context()).boundaries.find((x: Any) => x.source_alias === alias && x.folder_class === folder);
const set = (rule: string, source = "SRC-A-OUTLOOK", folder = "inbox") =>
  db.admin.query(`update source.coverage set ${rule} where connection_id = $1 and folder_class = $2`, [
    id(source),
    folder,
  ]);
const instant = (text: string) => Date.parse(text);

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor };
  await seedSources(db.admin, places, THROUGH);
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write", "aidar.brief.write"]);
});
beforeEach(async () => {
  await db.admin.query("delete from ops.exception");
  await db.admin.query("delete from ops.run where origin = 'operator'");
  await db.admin.query(
    `update source.coverage set verified_through = case mode when 'slot' then $1::timestamptz end, range_marker = case folder_class when 'calendar' then 'c-0' end,
       last_outcome = case when mode in ('slot', 'event') then 'completed' end, last_outcome_at = $1, open_failures = 0,
       listing = null, slots_from = $2, moved_mail_unknown = false, unbroken_since = null where folder_class not like 'drive%'`,
    [THROUGH, BEGAN],
  );
});

describe("the messages that were not read", () => {
  it("come back with the number of the next attempt, those first whose last attempt is the longest ago", async () => {
    await message("m-1", 1, "failed", "2027-02-12T09:01:00-05:00");
    await message("m-2", 1, "partial", "2027-02-12T09:02:00-05:00");
    await message("m-1", 2, "held", "2027-02-12T09:03:00-05:00");
    const { open_messages } = await boundary(GMAIL);
    expect(open_messages.total).toBe(2);
    expect(open_messages.messages.map((x: Any) => [x.message_ref, x.next_attempt])).toEqual([
      ["m-2", 2],
      ["m-1", 3],
    ]);
    expect(instant(open_messages.messages[1].first_seen)).toBe(instant("2027-02-12T09:01:00-05:00"));
    expect(instant(open_messages.messages[1].last_attempt_at)).toBe(instant("2027-02-12T09:03:00-05:00"));
  });
  it("leave the list when they are read, and when a person closes the line", async () => {
    await message("m-1", 1, "failed");
    await message("m-2", 1, "failed");
    expect((await message("m-1", 2, "completed")).data.open_failures).toBe(1);
    expect((await boundary(GMAIL)).open_messages.messages.map((x: Any) => x.message_ref)).toEqual(["m-2"]);
    const { rows } = await db.admin.query("select exception_id, row_version from ops.exception where state = 'open'");
    const args = {
      ...{ request_key: randomUUID(), fingerprint: "00".repeat(32), id: rows[0].exception_id },
      ...{ expected_version: rows[0].row_version, reason: "handled_elsewhere" },
    };
    const route: [string, Buffer, string] = ["user", a.session, "rest:closeException"];
    await callApi(db.app, route, "api.close_exception", args, { now: AT, mode: "write" });
    expect((await boundary(GMAIL)).open_messages).toEqual({ total: 0, messages: [] });
  });
  it("stay open when the report of an earlier attempt arrives late", async () => {
    await message("m-1", 2, "failed");
    expect((await message("m-1", 1, "completed")).data.open_failures).toBe(1);
    await message("m-1", 1, "held");
    expect((await boundary(GMAIL)).open_messages.messages[0].next_attempt).toBe(3);
    expect((await message("m-1", 3, "completed")).data.open_failures).toBe(0);
  });
  it("do not open again when the failure of an earlier attempt arrives after the message was read", async () => {
    await message("m-1", 1, "failed");
    await message("m-1", 3, "completed");
    expect((await message("m-1", 2, "failed")).data.open_failures).toBe(0);
    expect((await message("m-1", 4, "failed")).data.open_failures).toBe(1);
  });
  it("are at most 50 in one answer, and the number names all", async () => {
    await db.admin.query(
      `insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, next_action, last_attempt, last_seen)
       select $1, 'failed_read', 'inbox', $2, 'm-' || n, 'read_again', 1, $3::timestamptz + make_interval(secs => n)
       from generate_series(1, 53) n`,
      [a.tenant, id("SRC-A-GMAIL"), THROUGH],
    );
    const { open_messages } = await boundary(GMAIL);
    expect([open_messages.total, open_messages.messages.length]).toEqual([53, 50]);
    expect(open_messages.messages[0].message_ref).toBe("m-1");
  });
  it("are named for an event source only, and change no digest", async () => {
    const before = await context();
    await message("m-1", 1, "failed");
    const after = await context();
    expect(after.policy_digest).toBe(before.policy_digest);
    const named = after.boundaries.filter((x: Any) => x.open_messages !== null);
    expect(named.map((x: Any) => x.source_alias)).toEqual(Array(named.length).fill(GMAIL));
    expect((await boundary(OUTLOOK)).open_messages).toBeNull();
  });
});

describe("a boundary in get_context", () => {
  it("carries the last outcome of its folder", async () => {
    expect(await boundary(OUTLOOK)).toMatchObject({ last_outcome: "completed" });
    await range(THROUGH, { outcome: "failed", interval: null });
    expect(await boundary(OUTLOOK)).toMatchObject({ last_outcome: "failed" });
    expect(await boundary(GMAIL, "sent")).toMatchObject({ last_outcome: null });
  });
  it("comes with the zone of the workspace, also for a client without a slot", async () => {
    expect((await context(await connectClient(db.admin, a, ["aidar.context"]))).zone).toBe("America/Toronto");
  });
  it("names where the first range starts, as long as nothing was verified", async () => {
    expect((await boundary(OUTLOOK)).start_from).toBeNull();
    await set("verified_through = null");
    expect(instant((await boundary(OUTLOOK)).start_from)).toBe(instant(BEGAN));
    expect(instant((await boundary(GMAIL)).start_from)).toBe(instant(BEGAN));
  });
});

describe("the first range of a source", () => {
  const verified = async () => (await boundary(OUTLOOK)).verified_through;
  beforeEach(() => set("verified_through = null, last_outcome = null"));

  it("moves nothing when it starts after the source was connected, and the slot closes with gaps", async () => {
    const { data } = await range("2027-02-12T08:00:00-05:00");
    expect([data.verified_through, data.last_outcome]).toEqual([null, "completed"]);
    expect(await verified()).toBeNull();
    for (const folder_class of ["sent", "junk"]) await range(THROUGH, { folder_class });
    await calendar();
    expect((await close()).data).toMatchObject({
      state: "closed_with_gaps",
      missing: [{ source_alias: OUTLOOK, folder_class: "inbox" }],
    });
  });
  it("does not store the position of such a range, which would let the next one hide the hole", async () => {
    await range("2027-02-12T08:00:00-05:00");
    await range("2027-02-12T09:05:00-05:00", { report: { mode: "range", start_position: "p-1", end_position: "p-2" } });
    expect(await verified()).toBeNull();
  });
  it.each([BEGAN, "2027-02-09T00:00:00-05:00"])("moves the boundary when it starts at %s", async (start) => {
    await range(start);
    expect(instant((await verified()) as string)).toBe(instant("2027-02-12T09:05:00-05:00"));
    expect((await boundary(OUTLOOK)).start_from).toBeNull();
  });
  it("moves nothing while the start of the source is not known", async () => {
    await db.admin.query(
      `update source.coverage set slots_from = null where connection_id = $1 and folder_class = 'inbox'`,
      [id("SRC-A-GMAIL")],
    );
    await range("2020-01-01T00:00:00Z", { source_alias: GMAIL, trigger: { event_ref: "n-1" } });
    expect((await boundary(GMAIL)).verified_through).toBeNull();
  });
});

describe("a later range", () => {
  const moved = async (alias: string, folder = "inbox") =>
    instant((await boundary(alias, folder)).verified_through) > instant(THROUGH);

  it("of a mail folder moves the boundary without a position when it starts in time at the boundary", async () => {
    await set("range_marker = 'expired'");
    await range(THROUGH);
    expect(await boundary(OUTLOOK)).toMatchObject({ position: "p-1" });
    expect(await moved(OUTLOOK)).toBe(true);
  });
  it("leaves no position behind when the provider gave none, so the next one is read by time", async () => {
    await set("range_marker = 'p-0'");
    await range(THROUGH, { report: { mode: "range", start_position: null, end_position: null } });
    const now = await boundary(OUTLOOK);
    expect([instant(now.verified_through), now.position]).toEqual([instant("2027-02-12T09:05:00-05:00"), null]);
  });
  it("moves nothing when it starts after the boundary or at another position", async () => {
    await set("range_marker = 'p-0'");
    await range("2027-02-12T08:30:00-05:00");
    await range(THROUGH, { report: { mode: "range", start_position: "p-9", end_position: "p-10" } });
    expect([await moved(OUTLOOK), (await boundary(OUTLOOK)).position]).toEqual([false, "p-0"]);
  });
});

describe("a notification that names no message", () => {
  const notice = (trigger_ref: string, now = "2027-02-12T09:02:00-05:00", change: object = {}) =>
    write(
      "report_coverage",
      {
        ...{ request_key: randomUUID(), source_alias: GMAIL, folder_class: "inbox", interval: null, counts: NONE },
        ...{ outcome: "held", trigger: { event_ref: trigger_ref }, read_at: now },
        ...{ report: { mode: "message", trigger_ref }, ...change },
      },
      now,
    );
  /** A completed range of the mailbox with events, read from 09:04 on. */
  const covers = (start_position: string | null, end_position: string | null, at = "09:04", change: object = {}) =>
    range(BEGAN, {
      ...{ source_alias: GMAIL, trigger: { event_ref: "h-100" }, read_at: `2027-02-12T${at}:30-05:00` },
      interval: { start: BEGAN, end: `2027-02-12T${at}:00-05:00` },
      report: { mode: "range", start_position, end_position, read_started_at: `2027-02-12T${at}:00-05:00` },
      ...change,
    });
  const left = async () => (await boundary(GMAIL)).open_triggers;

  it("stays a gap of its own through the next good message, and is no message to read again", async () => {
    const before = (await context()).policy_digest;
    expect((await notice("h-100")).data.open_failures).toBe(1);
    expect((await notice("h-100", "2027-02-12T09:03:00-05:00")).data.open_failures).toBe(1);
    expect((await message("m-1", 1, "completed")).data.open_failures).toBe(1);
    expect(await boundary(GMAIL)).toMatchObject({ open_messages: { total: 0, messages: [] }, open_triggers: 1 });
    expect((await boundary(OUTLOOK)).open_triggers).toBeNull();
    expect((await context()).policy_digest).toBe(before);
    const closed = await close("mail_event", null);
    expect(closed.data).toMatchObject({ state: "closed_with_gaps", missing: [{ message_ref: null }] });
  });
  it("ends with the range from the stored position that was read after it came", async () => {
    await set("range_marker = 'h-90'", "SRC-A-GMAIL");
    await notice("h-100");
    await notice("h-120", "2027-02-12T09:06:00-05:00");
    expect((await covers("h-90", "h-110")).data.open_failures).toBe(1);
    expect((await covers("h-110", "h-130", "09:08")).data.open_failures).toBe(0);
    expect((await notice("h-120", "2027-02-12T09:09:00-05:00")).data.open_failures).toBe(0);
    expect((await close("mail_event", null)).data).toMatchObject({ state: "closed", missing: [] });
  });
  it("does not end with a range that failed, or that started at another position", async () => {
    await set("range_marker = 'h-90'", "SRC-A-GMAIL");
    await notice("h-100");
    await covers("h-90", "h-110", "09:04", { outcome: "partial" });
    await covers("h-80", "h-110");
    expect(await left()).toBe(1);
  });
  it("does not end with a range by time, nor with the next one from the new position", async () => {
    await set("range_marker = 'expired'", "SRC-A-GMAIL");
    await notice("h-100");
    await covers(null, "h-110");
    await covers("h-110", "h-130", "09:08");
    expect([await left(), (await boundary(GMAIL)).position]).toEqual([1, "h-130"]);
    await notice("h-140", "2027-02-12T09:09:00-05:00");
    await covers("h-130", "h-150", "09:10", { read_at: "2027-02-12T09:10:00-05:00" });
    expect(await left()).toBe(1);
  });
  it("ends when a person closes its line", async () => {
    await notice("h-100");
    const { rows } = await db.admin.query(
      "select exception_id, row_version, source_ref from ops.exception where trigger_ref = 'h-100' and state = 'open'",
    );
    expect(rows).toMatchObject([{ source_ref: null }]);
    const args = {
      ...{ request_key: randomUUID(), fingerprint: "00".repeat(32), id: rows[0].exception_id },
      ...{ expected_version: rows[0].row_version, reason: "handled_elsewhere" },
    };
    const route: [string, Buffer, string] = ["user", a.session, "rest:closeException"];
    await callApi(db.app, route, "api.close_exception", args, { now: AT, mode: "write" });
    expect(await left()).toBe(0);
    expect((await message("m-1", 1, "completed")).data.open_failures).toBe(0);
  });
  it.each([
    ["of a source with slots", { source_alias: OUTLOOK }, ["report", "trigger_ref"]],
    ["with an outcome that claims a reading", { outcome: "completed" }, ["outcome"]],
  ])("is refused %s", async (_, change, path) => {
    const answer = await notice("h-100", undefined, change);
    expect([answer.outcome, answer.issues?.[0].path]).toEqual(["invalid", path]);
  });
});

describe("the end of a range", () => {
  const SLOT_END = "2027-02-12T09:05:00-05:00";
  const at = (read_started_at: string) =>
    range(THROUGH, { report: { mode: "range", start_position: null, end_position: "p-1", read_started_at } });
  it("is taken before the reading: a later end is refused and moves nothing", async () => {
    const answer = await at("2027-02-12T09:04:59-05:00");
    expect([answer.outcome, answer.issues?.[0].path]).toEqual(["invalid", ["interval", "end"]]);
    expect(instant((await boundary(OUTLOOK)).verified_through)).toBe(instant(THROUGH));
    expect((await at(SLOT_END)).outcome).toBe("committed");
  });
  it("belongs to a reading that began before it was reported", async () => {
    const answer = await at("2027-02-12T09:05:01-05:00");
    expect([answer.outcome, answer.issues?.[0].path]).toEqual(["invalid", ["report", "read_started_at"]]);
  });
});

describe("the mark that moved older mail may be missing", () => {
  const marked = async () => {
    const route: [string, Buffer, string] = ["user", a.session, "rest:listSources"];
    const { data } = await callApi<Any>(db.app, route, "api.list_sources", {}, { now: AT });
    const source = data.sources.find((one: Any) => one.alias === OUTLOOK);
    return source.folder_classes.find((one: Any) => one.folder_class === "inbox").moved_mail_unknown;
  };
  const from = (start_position: string | null, end_position: string | null) =>
    range(THROUGH, { report: { mode: "range", start_position, end_position } });

  it("comes with the range by time after a lost position, and ends with the next one from a stored position", async () => {
    await set("range_marker = 'expired'");
    await from(null, "p-1");
    expect(await marked()).toBe(true);
    await from("p-9", "p-10");
    expect(await marked()).toBe(true);
    await from("p-1", "p-2");
    expect(await marked()).toBe(false);
  });
  it("comes with a range that leaves no position behind", async () => {
    await set("range_marker = 'p-0'");
    await from("p-0", null);
    expect(await marked()).toBe(true);
    await from(null, "p-1");
    expect(await marked()).toBe(true);
  });
  it("does not come with the first position of a source, and comes when the first range leaves none", async () => {
    await from(null, "p-1");
    expect(await marked()).toBe(false);
    await set("range_marker = null");
    await from(null, null);
    expect(await marked()).toBe(true);
    // The next range can begin at no stored position either, so the mark stays until one does.
    await set("slot_outcome = null");
    await from(null, "p-1");
    expect(await marked()).toBe(true);
  });
});

describe("close_run", () => {
  const state = (source: string, to: string) =>
    db.admin.query("update source.connection set state = $2 where connection_id = $1", [id(source), to]);
  const all = async () => {
    for (const folder_class of ["inbox", "sent", "junk"]) await range(THROUGH, { folder_class });
    await calendar();
  };
  it("names nothing when nothing is missing", async () => {
    await all();
    expect((await close()).data).toMatchObject({ state: "closed", missing: [] });
  });
  it("names each folder that failed or was not read", async () => {
    await range(THROUGH);
    await range(THROUGH, { folder_class: "sent", outcome: "partial" });
    const { data } = await close();
    expect(data.state).toBe("closed_with_gaps");
    expect(data.missing).toEqual([
      { binding: id("SRC-A-CAL"), source_alias: CALENDAR, folder_class: "calendar", message_ref: null },
      { binding: id("SRC-A-OUTLOOK"), source_alias: OUTLOOK, folder_class: "junk", message_ref: null },
      { binding: id("SRC-A-OUTLOOK"), source_alias: OUTLOOK, folder_class: "sent", message_ref: null },
    ]);
  });
  it("names each message that is open, and closes after the next attempt has read it", async () => {
    await message("m-1", 1, "failed");
    const gaps = await close("mail_event", null);
    expect(gaps.data).toMatchObject({
      state: "closed_with_gaps",
      missing: [{ binding: id("SRC-A-GMAIL"), source_alias: GMAIL, folder_class: "inbox", message_ref: "m-1" }],
    });
    await message("m-1", 2, "completed");
    expect((await close("mail_event", null)).data).toMatchObject({ state: "closed", missing: [] });
  });
  it.each(["expired", "paused", "suspended", "unverified"])("names a source that is %s", async (to) => {
    for (const [source, kind, time] of [
      ["SRC-A-CAL", "mail_slot", "09:00"],
      ["SRC-A-GMAIL", "mail_event", null],
    ] as const) {
      for (const folder_class of ["inbox", "sent", "junk"]) await range(THROUGH, { folder_class });
      await calendar();
      await state(source, to);
      const { data } = await close(kind, time);
      await state(source, "active");
      expect([data.state, data.missing.map((x: Any) => x.binding)]).toEqual(["closed_with_gaps", [id(source)]]);
    }
  });
  it("closes a slot once", async () => {
    await close();
    expect((await close()).outcome).toBe("conflict_key");
  });
  it("does not expect a source that was disconnected", async () => {
    await message("m-1", 1, "failed");
    await state("SRC-A-GMAIL", "disconnected");
    const { data } = await close("mail_event", null);
    await state("SRC-A-GMAIL", "active");
    expect(data).toMatchObject({ state: "closed", missing: [] });
  });
  it("gives the same list when it is asked again with the same key", async () => {
    await range(THROUGH);
    const input = {
      request_key: randomUUID(),
      run: { kind: "mail_slot", local_date: "2027-02-12", local_time: "09:00" },
      evidence: { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null },
    };
    const first = await write("close_run", input);
    await calendar();
    const second = await write("close_run", input);
    expect(first.data.missing).toHaveLength(3);
    expect([second.outcome, second.data.missing]).toEqual(["replay", first.data.missing]);
  });
  it("does not wait for the mail of another account of the household, and does not name it", async () => {
    const other = db.seed.actors["U-B1"] as Actor;
    const mailbox = id("SRC-OTHER-MAIL");
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
    await put(db.admin, "source.connection", {
      ...{ tenant_id: a.tenant, connection_id: mailbox, kind: "mail", provider: "outlook" },
      ...{ account_alias: "Outlook • Other", owner_account_id: other.account, state: "active" },
    });
    await db.admin.query(
      `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, verified_through, last_outcome, last_outcome_at, slots_from)
       select tenant_id, $2, folder_class, mode, slot_times, $3, 'failed', $3, slots_from from source.coverage
       where connection_id = $1 and folder_class = 'inbox'`,
      [id("SRC-A-OUTLOOK"), mailbox, THROUGH],
    );
    await all();
    const { data } = await close();
    await db.admin.query("delete from source.coverage where connection_id = $1", [mailbox]);
    await db.admin.query("delete from source.connection where connection_id = $1", [mailbox]);
    await db.admin.query("delete from access.membership where tenant_id = $1 and account_id = $2", [
      a.tenant,
      other.account,
    ]);
    expect(data).toMatchObject({ state: "closed", missing: [] });
  });
  it("closes with gaps and names no source that carries a health marker, because the receipt carries none", async () => {
    await db.admin.query("update source.connection set health_subject_id = $1 where connection_id = $2", [
      db.seed.subjects["S-A3"],
      id("SRC-A-CAL"),
    ]);
    for (const folder_class of ["inbox", "sent", "junk"]) await range(THROUGH, { folder_class });
    const { data } = await close();
    await db.admin.query("update source.connection set health_subject_id = null where connection_id = $1", [
      id("SRC-A-CAL"),
    ]);
    expect([data.state, data.missing]).toEqual(["closed_with_gaps", []]);
  });
});

describe("the destinations that a client may claim from", () => {
  const folder = (source: string) => id(`${source}/health`);
  let person: string;
  const client = (scopes: string[], people = {}) =>
    connectClient(db.admin, a, ["aidar.context", ...scopes], people as Any);
  const kinds = async (verifier: Buffer) =>
    (await context(verifier)).destinations.map((x: Any) => [x.id, x.kind, x.person]);
  let general: string[];
  beforeAll(async () => {
    person = db.seed.subjects["S-A3"] as string;
    for (const [source, subject] of [
      ["SRC-A-GD1", person],
      ["SRC-A-GD2", a.self],
    ] as const) {
      await db.admin.query(
        `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, health_subject_id)
         values ($1, $2, $3, 'main', 'health-root', 'Health', $4)`,
        [a.tenant, id(`${source}/Health`), id(source), subject],
      );
      await db.admin.query(
        `insert into source.folder_binding (tenant_id, folder_binding_id, connection_id, drive_binding_id, logical_destination, subject_id, health_subject_id)
         values ($1, $2, $3, $4, 'health', $5, $5)`,
        [a.tenant, folder(source), id(source), id(`${source}/Health`), subject],
      );
    }
    const { rows } = await db.admin.query(
      `select folder_binding_id as id from source.folder_binding
       where tenant_id = $1 and logical_destination = 'personal' and state = 'active' order by 1`,
      [a.tenant],
    );
    general = rows.map((row) => row.id);
    expect(general.length).toBeGreaterThan(0);
  });
  const plain = () => general.map((x) => [x, "personal", null]);

  it("hold no health folder without a right for that person", async () => {
    expect((await kinds(await client(["aidar.intake"]))).sort()).toEqual(plain());
  });
  it("hold the folder of the person for whom the client may only write, and nothing else about it", async () => {
    const writer = await client(["aidar.intake", "aidar.health.write"], { add: [person] });
    const { destinations } = await context(writer);
    expect(destinations).toContainEqual({ id: folder("SRC-A-GD1"), kind: "health", person });
    expect(destinations).toHaveLength(general.length + 1);
  });
  it("leave out the folder of a person whose health the client may only read", async () => {
    const reading = await client(["aidar.intake", "aidar.health.read"], { read: [person] });
    expect((await kinds(reading)).sort()).toEqual(plain());
  });
  it("leave out a folder that was removed", async () => {
    const writer = await client(["aidar.intake", "aidar.health.write"], { add: [person] });
    const state = (to: string) =>
      db.admin.query("update source.folder_binding set state = $2 where folder_binding_id = $1", [
        folder("SRC-A-GD1"),
        to,
      ]);
    await state("removed");
    expect((await kinds(writer)).sort()).toEqual(plain());
    await state("active");
  });
  it("leave out the folder of another member, and of a source that is paused", async () => {
    const reader = await client(["aidar.intake"]);
    const set = (column: string, value: string) =>
      db.admin.query(`update source.connection set ${column} = $2 where connection_id = $1`, [id("SRC-A-GD2"), value]);
    const others = plain().filter(([x]) => x !== id("SRC-A-GD2/Inbox/personal"));
    expect(others).toHaveLength(general.length - 1);
    await db.admin.query("insert into access.account (account_id) values ($1)", [id("another member")]);
    await set("owner_account_id", id("another member"));
    expect((await kinds(reader)).sort()).toEqual(others);
    await set("owner_account_id", a.account);
    await set("state", "paused");
    expect((await kinds(reader)).sort()).toEqual(others);
    await set("state", "active");
  });
  it("are empty for a client without the scope for the Inbox", async () => {
    for (const verifier of [operator, await client(["aidar.health.write"], { add: [person] })])
      expect((await context(verifier)).destinations).toEqual([]);
  });
  it("open the folder row to the client by this one policy, and no other row of the source", async () => {
    const writer = await client(["aidar.intake", "aidar.health.write"], { add: [person] });
    await db.app.query("begin");
    await db.app.query("select set_config('aidar_test.now', $1, true)", [AT]);
    const begin = "select access.begin_request('client', $1, 'mcp:get_context', $2)";
    await db.app.query(begin, [writer, await everybody()]);
    const count = async (table: string) =>
      (await db.app.query(`select count(*)::int as n from ${table} where health_subject_id is not null`)).rows[0].n;
    expect([await count("source.folder_binding"), await count("source.drive_binding")]).toEqual([1, 0]);
    await db.app.query("rollback");
  });
});
