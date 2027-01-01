// PA-02, Data Design 08, folder rule 16: the words of an open item whose sources are all gone are in no reading. Its type, its
// date and its place in every list and count stay. An event without a source is in no list.
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("item_words");
const who = (id: string) => db.seed.actors[id] as Actor;
const { session, run, make, change, send } = itemCalls(db);
let rows: Rows;
let client: ReturnType<typeof session>;
beforeAll(async () => {
  await keepSessions(db.admin);
  rows = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
  const verifier = await connectClient(db.admin, who("U-A1"), ["aidar.events.write"]);
  client = ["client", verifier, "mcp:report_tasks"];
});

const NOON = "2027-03-10T12:00:00-05:00";
const WORDS = ["Renewal of the home policy", "Synthetic Insurance", "412.55"];
const GONE = { neutral_key: "title.source_unavailable" };
const revoke = (evidence: unknown, availability = "revoked") =>
  db.admin.query("update source.evidence set availability = $2 where evidence_id = $1", [evidence, availability]);
const ask = async <T = Row>(route: string, name: string, args: Row = {}): Promise<T> => {
  await keepSessions(db.admin);
  return callApi<T>(db.app, ["user", who("U-A1").session, `rest:${route}`], `api.${name}`, args, { now: NOON });
};
type Listed = { data: { numbers: Record<string, number>; rows: (Row & { id: string })[] } };
type Told = { data: { outcomes: { outcome: string; items: (Row & { record_id: string })[] }[]; entries: Row[] } };
const listed = async (group?: string) => (await ask<Listed>("listTasks", "list_tasks", { group })).data;

/** An entry that a mail gave, with the mail. */
async function entry(values: Row = {}, version: Row = {}): Promise<{ event: string; mail: unknown }> {
  const { event_id } = await rows.make("life.event", { kind: "document", state: "confirmed", ...values });
  await rows.make("life.event_version", {
    ...{ event_id, version_no: 1, title: WORDS[0], state: "confirmed", fields: "{}", actor_kind: "job" },
    ...version,
  });
  const { evidence_id } = await rows.make("source.evidence", {});
  await rows.make("life.event_evidence", {
    ...{ event_id, evidence_id, role: "support", amount: "412.55", currency: "CAD" },
  });
  return { event: event_id as string, mail: evidence_id };
}
let policies = 100;
/** The open item that Aidar made for it. */
async function waiting(values: Row = {}): Promise<{ id: string; event: string; mail: unknown }> {
  const given = await entry(
    { kind: "policy_renewal", issuer: WORDS[1], instance_ref: `SYN-${++policies}`, term_end: "2027-03-10" },
    { due_on: "2027-03-10" },
  );
  const { obligation_id } = await rows.make("life.obligation", {
    ...{ event_id: given.event, title: WORDS[0], kind: "bill", state: "waiting", due_on: "2027-03-10" },
    ...{ waiting_on: WORDS[1], waiting_since: "2027-03-01", amount: "412.55", currency: "CAD", ...values },
  });
  return { id: obligation_id as string, ...given };
}
/** What every reading says about an item, one text for each of them. */
async function readings({ id, event }: { id: string; event: string }): Promise<Record<string, unknown>> {
  const day = (await ask<Told>("getDailyLog", "daily_log", { date: null, kind: null, cursor: null })).data;
  const home = (await ask<{ data: { next_items: Row[] } }>("getHome", "home")).data;
  return {
    list: [...(await listed()).rows, ...(await listed("closed")).rows].find((row) => row.id === id),
    page: (await ask<{ data: Row }>("getTask", "get_task", { id })).data,
    home: home.next_items.find((item) => item.record_id === id),
    outcomes: day.outcomes.flatMap((group) => group.items).find((item) => item.record_id === id),
    log: day.entries.filter((line) => line.record_id === id),
    record: (await ask<{ data: Row }>("getEvent", "get_event", { id })).data,
    event: (await ask<{ data: Row }>("getEvent", "get_event", { id: event })).data,
    search: await run(
      "report.found_json('obligation', $1, '{}', ops.clock_now(), ops.clock_now(), 'America/Toronto')",
      [id],
      { receipt: false },
    ),
  };
}
const tells = (reading: unknown) => WORDS.filter((word) => (JSON.stringify(reading) ?? "").includes(word));

describe("an open item whose sources are all gone", () => {
  it("keeps its type, its date and its place in every list, and shows no word of them anywhere", async () => {
    const item = await waiting();
    const before = await readings(item);
    for (const name of ["list", "page", "home", "outcomes", "record", "event", "search"])
      expect([name, tells(before[name])]).not.toEqual([name, []]);
    const counts = (await listed()).numbers;

    await revoke(item.mail);
    const after = await readings(item);
    for (const [name, reading] of Object.entries(after)) expect([name, tells(reading)]).toEqual([name, []]);
    for (const name of ["list", "home", "outcomes", "record", "event", "search"])
      expect([name, after[name]]).toEqual([name, expect.objectContaining({ title: GONE })]);
    expect((await listed()).numbers).toEqual(counts);
    expect(after.list).toMatchObject({
      ...{ type: "bill", due: "2027-03-10", state: "waiting", amount: null, next_action: { kind: "check_response" } },
      waiting: { on: null, since: "2027-03-01" },
    });
    expect(after.home).toMatchObject({ deadline: "2027-03-10", status: "due_today", waiting_party: null });
    expect(after.outcomes).toMatchObject({ next: { key: "next.waits" } });
    expect(after.record).toMatchObject({ due: "2027-03-10" });

    await revoke(item.mail, "available");
    expect(await readings(item)).toEqual(before);
  });

  it("stays without them when a person gives it a priority or says whom it waits for, and is done without them", async () => {
    const item = await waiting();
    await revoke(item.mail);
    await send(item.id, { action: "correct", changes: { priority: "high" } });
    await send(item.id, { action: "correct", changes: { waiting: { on: "The broker next door" } } });
    const read = await readings(item);
    for (const [name, reading] of Object.entries(read)) expect([name, tells(reading)]).toEqual([name, []]);
    // What the person wrote is no word of the source.
    expect(read.list).toMatchObject({ title: GONE, priority: "high", waiting: { on: "The broker next door" } });
    expect(read.home).toMatchObject({ waiting_party: "The broker next door" });
    expect(read.search).toMatchObject({ waiting_on: "The broker next door" });
    expect((read.page as { versions: Row[] }).versions.map((v) => v.change)).toEqual(
      ["item.waiting", "item.priority_changed", "item.recorded"].map((key) => ({ key })),
    );

    await send(item.id, { action: "done", note: "Paid at the counter" });
    const done = await readings(item);
    for (const [name, reading] of Object.entries(done)) expect([name, tells(reading)]).toEqual([name, []]);
    expect(done.list).toMatchObject({
      title: GONE,
      state: "done",
      closed: { by: "user", reason: "Paid at the counter" },
    });
    const lines = done.log as Row[];
    expect(lines.map((line) => line.change)).toContainEqual(expect.objectContaining({ key: "item.done" }));
    for (const line of lines) expect(line).toMatchObject({ title: GONE });
    expect(done.outcomes).toMatchObject({ title: GONE });
    expect(done.page).toMatchObject({
      versions: [{ change: { key: "item.done" }, reason: "Paid at the counter" }, {}, {}, {}],
    });
  });

  it("says why it is in the list without naming anybody, and names nobody that a later report brought", async () => {
    const item = await waiting();
    const why = (bucket: string) =>
      run<Row>(
        "life.describe_record('obligation', $1, array[$2], 1, $3, 'America/Toronto') -> 'reason'",
        [item.id, bucket, NOON],
        { receipt: false },
      );
    expect(await why("overdue")).toEqual({ key: "why.overdue_waiting", params: { party: WORDS[1] } });
    expect(await why("waiting_on_others")).toEqual({ key: "why.waiting_on", params: { party: WORDS[1] } });
    await revoke(item.mail);
    expect(await why("overdue")).toEqual({ key: "why.overdue" });
    expect(await why("waiting_on_others")).toEqual({ key: "why.waiting" });

    const party = async () => (await listed()).rows.find((row) => row.id === item.id)?.waiting;
    await send(item.id, { action: "correct", changes: { waiting: { on: "The broker next door" } } });
    expect(await party()).toMatchObject({ on: "The broker next door" });
    await db.admin.query("update life.obligation set waiting_on = $2 where obligation_id = $1", [item.id, WORDS[1]]);
    expect(await party()).toMatchObject({ on: null });
  });

  it("keeps its words while one source is there, also one that nobody has checked yet", async () => {
    const item = await waiting();
    await revoke(item.mail, "unverified");
    expect((await listed()).rows.find((row) => row.id === item.id)).toMatchObject({ title: { text: WORDS[0] } });
  });

  it("has its words when a person corrected the record, and neutral ones when it is about somebody's health", async () => {
    const item = await waiting();
    await revoke(item.mail);
    await db.admin.query("update life.obligation set health_subject_id = $2 where obligation_id = $1", [
      ...[item.id, who("U-A1").self],
    ]);
    const row = async () => (await listed()).rows.find((x) => x.id === item.id);
    expect(await row()).toMatchObject({ title: { neutral_key: "title.health_follow_up" }, waiting: { on: null } });
    await db.admin.query("update life.obligation set health_subject_id = null where obligation_id = $1", [item.id]);
    await rows.make("life.event_version", {
      ...{ event_id: item.event, version_no: 2, title: WORDS[0], state: "confirmed", fields: "{}" },
      change_key: "event.classified",
    });
    expect(await row()).toMatchObject({ title: GONE });
    await db.admin.query("update life.event_version set change_key = 'event.corrected' where event_id = $1", [
      item.event,
    ]);
    expect(await row()).toMatchObject({ title: { text: WORDS[0] }, waiting: { on: WORDS[1] } });
  });

  it("does not show the reason of a report, nor what a report changed", async () => {
    const report = async () => (await rows.make("source.evidence", { kind: "operator_readback" })).evidence_id;
    const first = await report();
    const id = await make({ title: "Call the plumber" }, { by: client, evidence: first });
    await change(
      id,
      { title: WORDS[0], waiting_on: WORDS[1], amount: 412.55, currency: "CAD", due_on: "2027-03-20" },
      { by: client },
    );
    await run(
      "life.end_item($1, 'cancelled', null, $2, null, $receipt, 'reportTasks', true)",
      [id, "Synthetic Insurance said no"],
      { by: client },
    );
    const page = async () => (await ask<{ data: Row }>("getTask", "get_task", { id })).data;
    // The page of a record without an event.
    const record = async () => (await ask<{ data: Row }>("getEvent", "get_event", { id })).data;
    expect(tells(await page())).toEqual(WORDS);
    expect(tells(await record())).toEqual(WORDS.slice(0, 2));
    await revoke(first);
    expect(tells(await page())).toEqual([]);
    expect(tells(await record())).toEqual([]);
    expect(await page()).toMatchObject({
      row: { title: GONE, closed: { by: "client", reason: null } },
      versions: [{ reason: null }, { fields: [{ label_key: "fact.due", after: "2027-03-20" }, {}, {}] }, {}],
    });
  });

  it("is not corrected by a person who only ended the one before it, or joined it with another", async () => {
    const report = async () => (await rows.make("source.evidence", { kind: "operator_readback" })).evidence_id;
    const evidence = await report();
    const kept = await make({ title: WORDS[0] }, { by: client, evidence });
    const ended = await make({ title: "The same once more", priority: "high" }, { by: client, evidence });
    await run("life.replace_item($1, $2, null, $receipt, 'changeItem')", [ended, kept]);
    await revoke(evidence);
    const row = (await listed()).rows.find((x) => x.id === kept);
    expect(row).toMatchObject({ title: GONE, priority: "high" });
  });
});

describe("an event whose sources are all gone", () => {
  it("is in no list and no count, and its page has no word of them", async () => {
    const today = { starts_at: "2027-03-10T15:00:00-05:00", ends_at: "2027-03-10T16:00:00-05:00" };
    const visit = await entry({ kind: "appointment" }, today);
    await rows.make("life.reminder", { event_id: visit.event, remind_on: "2027-03-09" });
    type Home = { data: { next_appointment: Row | null; next_items: Row[] } };
    const home = async () => (await ask<Home>("getHome", "home")).data;
    const buckets = () =>
      run<string[]>(
        "array(select b.bucket from life.record_buckets($2, 'America/Toronto') b where b.object_id = $1 order by 1)",
        [visit.event, NOON],
        { receipt: false },
      );
    const [before, all] = [await home(), (await listed()).numbers.all as number];
    expect(await buckets()).toEqual(["active_reminders", "agenda_today"]);
    expect(before.next_appointment).toMatchObject({ record_id: visit.event });
    await revoke(visit.mail, "unverified");
    expect((await home()).next_appointment).toMatchObject({ record_id: visit.event });
    await revoke(visit.mail);
    const after = await home();
    expect(after.next_appointment).toBeNull();
    expect(after.next_items.map((item) => item.record_id)).not.toContain(visit.event);
    expect(await buckets()).toEqual([]);
    const { numbers, rows: left } = await listed();
    expect([numbers.all, left.some((row) => row.id === visit.event)]).toEqual([all - 1, false]);
    expect(await ask("getTask", "get_task", { id: visit.event })).toEqual({ outcome: "not_found" });
    const page = (await ask<{ data: Row }>("getEvent", "get_event", { id: visit.event })).data;
    expect([page.title, tells(page)]).toEqual([GONE, []]);
  });

  it("withholds them also when a person only stated how the item repeats", async () => {
    const given = await waiting();
    const said = await send(given.id, {
      action: "correct",
      changes: { repeats: { every: 1, unit: "year", from: "due" } },
    });
    expect(said.outcome).toBe("committed");
    await revoke(given.mail);
    for (const [where, reading] of Object.entries(await readings(given)))
      expect([where, tells(reading)]).toEqual([where, []]);
  });
});
