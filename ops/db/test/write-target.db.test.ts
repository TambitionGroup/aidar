// XO-05: in which calendar and in which task lists Aidar may have something written (Data Design 09, Carrying out an
// approved change, rule 1; API contract 03, PUT /sources/{id}/write-target).
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Any, calendarRun, emptyCalendar, entry, LIST } from "./calendar-run.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("write_target");
let a: Actor;
let a2: Actor;
let operator: Buffer;
const run = calendarRun(
  db,
  () => a,
  () => operator,
);
const DAY = "2027-04-12";
const NOW = run.at(DAY, "12");
const sql = async (text: string, values: unknown[] = []): Promise<Any[]> => (await db.admin.query(text, values)).rows;
const invalid = (reason: string) => ({ outcome: "invalid", issues: [{ path: ["on"], reason }] });
/** Another source of this account, with the same rights and its own list. */
const addSource = async (kind: "calendar" | "tasks", change: object = {}): Promise<string> => {
  const id = randomUUID();
  const row = { connection_id: id, kind, account_alias: `${kind} ${id.slice(0, 4)}`, list_ref: id, list_name: "Other" };
  await sql(
    "insert into source.connection select (jsonb_populate_record(c, $2)).* from source.connection c where c.connection_id = $1",
    [run.binding(), JSON.stringify({ ...row, ...change })],
  );
  await sql(
    `insert into source.coverage (tenant_id, connection_id, folder_class, mode, slot_times, slots_from, verified_through, near_until, last_outcome, last_outcome_at)
     values ($1, $2, $3, 'slot', '{08:00}', '2027-04-01T00:00:00-04:00', $4, $5, 'completed', $4)`,
    [
      (change as Partial<{ tenant_id: string }>).tenant_id ?? a.tenant,
      id,
      kind,
      run.at(DAY, "08"),
      kind === "calendar" ? DAY : null,
    ],
  );
  return id;
};
async function put(on: boolean, change: Record<string, unknown> = {}, who = a, client = db.app): Promise<Any> {
  const id = (change.id as string) ?? run.binding();
  const [row] = await sql("select row_version from source.connection where connection_id::text = $1", [id]);
  return callApi<Any>(
    client,
    ["user", who.session, "rest:setWriteTarget"],
    "api.set_write_target",
    {
      ...{ id, on, expected_version: row?.row_version ?? 1, request_key: randomUUID(), fingerprint: "a".repeat(64) },
      ...change,
    },
    { now: NOW, mode: "write" },
  );
}
const allowed = async (id = run.binding()) =>
  (await sql("select write_allowed from source.connection where connection_id = $1", [id]))[0].write_allowed;
const journal = async () =>
  (await sql("select object_id, new_state from ops.revocation_journal where new_state = 'write_off'")).map(
    (x) => x.object_id,
  );

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  a2 = db.seed.actors["U-A2"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-04-12T08:30:00-04:00");
  await keepSessions(db.admin);
  operator = await connectClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
});
beforeEach(async () => {
  await sql(
    "delete from source.coverage where connection_id in (select connection_id from source.connection where list_name = 'Other')",
  );
  await sql("delete from source.connection where list_name = 'Other'");
  await sql("update source.connection set state = 'active', write_allowed = false where kind = 'calendar'");
  await sql("delete from ops.revocation_journal where new_state = 'write_off'");
  await emptyCalendar(db.admin);
});

describe("the calendar that Aidar may have written", () => {
  it("is set by its owner after a complete list has named it", async () => {
    expect(await put(true)).toEqual(invalid("issue.list_unknown"));
    await run.list(DAY, [entry("e-1", DAY)], { outcome: "partial" });
    expect(await put(true)).toEqual(invalid("issue.list_unknown"));
    await run.list(DAY, [entry("e-1", DAY)], { hour: "10" });
    const before = (
      await sql("select row_version from source.connection where connection_id = $1", [run.binding()])
    )[0];
    const answer = await put(true);
    expect(answer).toMatchObject({
      outcome: "committed",
      data: { source_id: run.binding(), write_allowed: true, row_version: before.row_version + 1 },
    });
    expect(await allowed()).toBe(true);
    const [{ source }] = await sql(
      "select source.describe_source(c, $2) as source from source.connection c where connection_id = $1",
      [run.binding(), NOW],
    );
    expect(source.write_target).toEqual({ list_name: LIST.list_name, write_allowed: true });
  });
  it("is one of an account, and task lists are as many as the person wants", async () => {
    await run.list(DAY, [entry("e-1", DAY)]);
    const other = await addSource("calendar");
    const lists = [await addSource("tasks"), await addSource("tasks")];
    expect((await put(true)).outcome).toBe("committed");
    expect(await put(true, { id: other })).toEqual(invalid("issue.other_calendar"));
    for (const id of lists) expect((await put(true, { id })).outcome).toBe("committed");
    const theirs = await addSource("calendar", { tenant_id: a2.tenant, owner_account_id: a2.account });
    expect((await put(true, { id: theirs }, a2)).outcome).toBe("committed");
    expect((await put(false)).outcome).toBe("committed");
    expect((await put(true, { id: other })).outcome).toBe("committed");
  });
  it("is set once when two calendars are chosen at the same time", async () => {
    const second = await db.connect("aidar_app");
    const two = [await addSource("calendar"), await addSource("calendar")];
    const answers = await Promise.all(two.map((id, n) => put(true, { id }, a, n ? second : db.app)));
    expect(answers.map((x) => x.outcome).sort()).toEqual(["committed", "invalid"]);
  });
  it("is set for no other kind of source, and by nobody else", async () => {
    const mail = idOf(a.tenant, "SRC-A-OUTLOOK");
    expect(await put(true, { id: mail })).toEqual(invalid("issue.not_allowed"));
    await run.list(DAY, [entry("e-1", DAY)]);
    expect(await put(true, {}, a2)).toEqual({ outcome: "not_found" });
    expect(await put(true, { id: "nonsense" })).toEqual({ outcome: "not_found" });
    expect(await put(true, { expected_version: 999 })).toMatchObject({ outcome: "stale_version" });
    expect(await allowed()).toBe(false);
  });
  it("answers a repeated call as before, and the same key with another body not at all", async () => {
    await run.list(DAY, [entry("e-1", DAY)]);
    const [{ row_version: expected_version }] = await sql(
      "select row_version from source.connection where connection_id = $1",
      [run.binding()],
    );
    const same = { request_key: randomUUID(), expected_version };
    const first = await put(true, same);
    expect(await put(true, same)).toEqual({ ...first, outcome: "replay" });
    expect(await put(false, { ...same, fingerprint: "b".repeat(64) })).toEqual({ outcome: "conflict_key" });
  });
});

describe("the end of it", () => {
  it("is written into the journal of what became narrower, whoever ends it", async () => {
    await run.list(DAY, [entry("e-1", DAY)]);
    await put(true);
    expect(await journal()).toEqual([]);
    await put(false);
    expect(await journal()).toEqual([run.binding()]);
    await put(false);
    expect(await journal()).toHaveLength(1);
  });
  it("comes with the end of the connection, and a new connection does not bring it back", async () => {
    await run.list(DAY, [entry("e-1", DAY)]);
    await put(true);
    const target = () =>
      asPrincipal(db.app, ["user", a.session, "rest:setWriteTarget"], async () => {
        const { rows } = await db.app.query("select source.write_target($1) as ok", [run.binding()]);
        return rows[0].ok;
      });
    const state = (now: string) =>
      sql("update source.connection set state = $2 where connection_id = $1", [run.binding(), now]);
    expect(await target()).toBe(true);
    await state("paused");
    expect([await target(), await allowed()]).toEqual([false, true]);
    await state("active");
    expect(await target()).toBe(true);
    await state("disconnected");
    await state("active");
    expect([await target(), await allowed()]).toEqual([false, false]);
    expect(await journal()).toEqual([run.binding()]);
  });
});
