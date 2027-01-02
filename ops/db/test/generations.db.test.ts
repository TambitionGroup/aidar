// DD-03: a projection is rebuilt from facts into a new generation, checked, and switched in one transaction (Data Design 16,
// TA RET-08 and POL-03). The first projection is the event index of GET /series: one row per verified event.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insert, type Row, Rows, statement } from "./rows.ts";
import { type Actor, grantHealth } from "./seed.ts";
import { asPrincipal, callApi, errorOf, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("generations");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const session = (id: string): [string, Buffer, string] => ["user", who(id).session, "rest:session"];

/** Runs the work in one request of this principal, on the connection that it is given. */
const inRequest = <T>(
  client: pg.Client,
  principal: [string, Buffer, string],
  work: (client: pg.Client) => Promise<T>,
  end?: "commit",
) => asPrincipal(client, principal, () => work(client), end);

type State = { state: string; complete: boolean; behind: boolean; built_at: string | null };
type Result = { outcome: string; reason?: string; generation: number; counts: Row };
const call = async <T>(client: pg.Client, text: string, values: unknown[] = []): Promise<T> =>
  (await client.query(`select ${text} as x`, values)).rows[0].x;
const rebuilt = (client: pg.Client) => call<Result>(client, "report.rebuild('event_index')");
const stateOf = (client: pg.Client) => call<State>(client, "report.projection_state('event_index')");
const shown = async (client: pg.Client): Promise<string[]> =>
  (await client.query("select event_id from report.event_index_live")).rows.map((row) => row.event_id).sort();
const rebuild = (id = "U-A1") => inRequest(db.app, session(id), rebuilt, "commit");
const look = (id = "U-A1") =>
  inRequest(db.app, session(id), async (client) => ({ events: await shown(client), ...(await stateOf(client)) }));

let mine: Rows;
let theirs: Rows;
/** An event in its present version, with one piece of evidence for each of the given states. */
async function event(sources: string[], { rows = mine, ...given }: Row & { rows?: Rows } = {}): Promise<string> {
  const mark = { health_subject_id: given.health_subject_id ?? null, health_also: given.health_also ?? null };
  const { starts_at = null, due_on = null, source_zone = null, ...own } = given;
  const made = await rows.make("life.event", { domain: "personal", kind: "appointment", state: "confirmed", ...own });
  await rows.make("life.event_version", {
    ...{ event_id: made.event_id, version_no: 1, title: "Sample", state: made.state, starts_at, due_on, source_zone },
  });
  for (const availability of sources) {
    const { evidence_id } = await rows.make("source.evidence", { availability, ...mark });
    await rows.make("life.event_evidence", { event_id: made.event_id, evidence_id });
  }
  return made.event_id as string;
}
const generations = async (state?: string) =>
  (
    await db.admin.query(
      "select * from report.generation where tenant_id = $1 and ($2::text is null or state = $2) order by generation, generation_id",
      [who("U-A1").tenant, state],
    )
  ).rows;
const history = async () =>
  (
    await db.admin.query(
      "select * from report.projection_history where tenant_id = $1 and kind = 'event_index' order by recorded_at, health_subject_id",
      [who("U-A1").tenant],
    )
  ).rows;
const business = (client: pg.Client) =>
  client.query("select ops.audit('sample', 'event', null, 'committed', null, null)");

const known = {} as Record<"plain" | "twice" | "health" | "refused", string>;
beforeAll(async () => {
  const [a, b] = [who("U-A1"), who("U-B1")];
  mine = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  theirs = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
  known.plain = await event(["available"]);
  known.twice = await event(["available", "available", "revoked"]);
  known.health = await event(["available"], { domain: "health", health_subject_id: person("S-A3") });
  known.refused = await event(["available"], { domain: "health", health_subject_id: person("S-A4") });
  await event(["available"], { rows: theirs });
});

// These tests build more often than a day allows, so the daily run comes before each of them.
beforeEach(async () => {
  await callApi(
    db.app,
    ["job_service", db.seed.jobService, "service:expire"],
    "api.expire_rows",
    {},
    { mode: "write" },
  );
});

describe("what is in a generation", () => {
  it("is not there before the first rebuild, and says so", async () => {
    expect(await look()).toMatchObject({ events: [], state: "not_built", complete: false, built_at: null });
  });

  it("is one row per verified event, whatever the number of its sources", async () => {
    const result = await rebuild();
    expect(result).toMatchObject({ outcome: "switched", generation: 1, counts: { events: 3 } });
    expect(await look()).toMatchObject({
      events: [known.plain, known.twice, known.health].sort(),
      ...{ state: "ready", complete: true, behind: false },
    });
    const { rows } = await db.admin.query("select sources from report.event_index where event_id = $1", [known.twice]);
    expect(rows).toEqual([{ sources: 2 }]);
  });

  it("leaves out what is withdrawn, and what has no source that can be read", async () => {
    const out = [
      await event(["available"], { state: "withdrawn" }),
      ...[await event([]), await event(["revoked"]), await event(["suppressed"]), await event(["unverified"])],
    ];
    expect(await rebuild()).toMatchObject({ outcome: "switched", counts: { events: 3 } });
    const { events } = await look();
    expect(events.filter((id) => out.includes(id))).toEqual([]);
  });

  it("names the day of the event in its own zone, and no day when none is known", async () => {
    const at = { starts_at: "2027-03-02T03:30:00Z" };
    const days = {
      there: await event(["available"], { ...at, source_zone: "Asia/Tokyo" }),
      here: await event(["available"], at), // the workspace is in Toronto
      unreadable: await event(["available"], { ...at, source_zone: "Sample/Nowhere" }),
      due: await event(["available"], { due_on: "2027-04-01" }),
      none: await event(["available"]),
    };
    await inRequest(db.app, session("U-A1"), async (client) => {
      await rebuilt(client);
      const { rows } = await client.query(
        "select event_id, business_date::text as day from report.event_index_live where event_id = any ($1)",
        [Object.values(days)],
      );
      const found = Object.fromEntries(rows.map((row) => [row.event_id, row.day]));
      expect(Object.entries(days).map(([name, id]) => [name, found[id]])).toEqual([
        ...[["there", "2027-03-02"] as const, ["here", "2027-03-01"] as const],
        ...[["unreadable", "2027-03-01"] as const, ["due", "2027-04-01"] as const, ["none", null] as const],
      ]);
    });
  });
});

describe("who sees a generation", () => {
  it("keeps the records of each person in a part of their own", async () => {
    await rebuild();
    const { rows } = await db.admin.query(
      `select distinct g.health_subject_id from report.generation g where g.tenant_id = $1 and g.state = 'live'`,
      [who("U-A1").tenant],
    );
    expect(rows.map((row) => row.health_subject_id).sort()).toEqual([person("S-A3"), person("U-A1"), null].sort());
    const { rows: refused } = await db.admin.query("select 1 from report.event_index where event_id = $1", [
      known.refused,
    ]);
    expect(refused).toEqual([]);
  });

  it("shows another workspace nothing of it", async () => {
    await rebuild("U-B1");
    const { events } = await look("U-B1");
    expect(events).toHaveLength(1);
    expect(events).not.toContain(known.plain);
  });

  const asClient = async <T>(scopes: string[], read: string[], work: (client: pg.Client) => Promise<T>) => {
    const { verifier } = await grantClient(db.admin, who("U-A1"), scopes, { read });
    return inRequest(db.app, ["client", verifier, "mcp:tool"], work);
  };
  it("shows a client without the right to health only the part about nobody", async () => {
    await rebuild();
    const seen = await asClient(["aidar.search"], [], shown);
    expect(seen).toContain(known.plain);
    expect(seen).not.toContain(known.health);
  });

  it("is never wider than what it was made from: reports alone do not open it", async () => {
    await rebuild();
    const seen = await asClient(["aidar.brief.write"], [], async (client) => ({
      events: await shown(client),
      ...(await stateOf(client)),
    }));
    expect(seen).toMatchObject({ events: [], state: "not_available" });
  });

  it("is built only by who may read its facts and write reports", async () => {
    for (const scopes of [["aidar.search"], ["aidar.brief.write"]]) {
      expect(await asClient(scopes, [], (client) => errorOf(client, "select report.rebuild('event_index')"))).toBe(
        "42501",
      );
    }
  });

  it("leaves the part of a person alone when the builder has no right to that person", async () => {
    await rebuild();
    const before = (await generations("live")).find((row) => row.health_subject_id === person("S-A3"));
    const { verifier } = await grantClient(db.admin, who("U-A1"), ["aidar.events.write", "aidar.brief.write"]);
    const result = await inRequest(db.app, ["client", verifier, "mcp:tool"], rebuilt, "commit");
    expect(result.outcome).toBe("switched");
    const live = await generations("live");
    expect(live.find((row) => row.health_subject_id === person("S-A3"))).toEqual(before);
    expect(live.find((row) => row.health_subject_id === null).generation).toBe(String(result.generation));
    expect((await look()).events).toContain(known.health);
  });

  it("says that it is not complete while a part that the caller may read is not built", async () => {
    await rebuild();
    // A person whose records the builder may read and not write stays out, and does not stop the other parts.
    await grantHealth(db.admin, who("U-A1"), who("U-A1"), person("S-A4"), "health.read");
    expect(await rebuild()).toMatchObject({ outcome: "switched" });
    expect(await look()).toMatchObject({ state: "ready", complete: false });
    await db.admin.query("update access.grant set state = 'revoked' where subject_id = $1", [person("S-A4")]);
  });

  it("no longer shows an event that was withdrawn, before any rebuild", async () => {
    const id = await event(["available"]);
    await rebuild();
    expect((await look()).events).toContain(id);
    await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [id]);
    expect((await look()).events).not.toContain(id);
  });

  // A sweep that finds a folder gone ends the availability of its files and raises neither the grant epoch nor the change
  // number, so only the reading itself can know it (Data Design 08, rule 16).
  it("no longer shows an event while none of its sources is available, before any rebuild", async () => {
    const [once, twice] = [await event(["available"]), await event(["available", "available"])];
    const turn = (id: string, from: string, to: string, most = 9) =>
      db.admin.query(
        `update source.evidence set availability = $3 where evidence_id in (select x.evidence_id from life.event_evidence x
           join source.evidence a using (tenant_id, evidence_id) where x.event_id = $1 and a.availability = $2 limit $4)`,
        [id, from, to, most],
      );
    await rebuild();
    await turn(once, "available", "revoked");
    await turn(twice, "available", "revoked", 1);
    const held = (await look()).events;
    expect([held.includes(once), held.includes(twice)]).toEqual([false, true]);
    await turn(twice, "available", "revoked");
    expect((await look()).events).not.toContain(twice);
    await turn(once, "revoked", "available");
    expect((await look()).events).toContain(once);
  });

  it("no longer shows an event whose marker changed, before any rebuild", async () => {
    const id = await event(["available"]);
    await rebuild();
    expect((await look()).events).toContain(id);
    await db.admin.query("update life.event set health_subject_id = $2 where event_id = $1", [id, person("S-A3")]);
    expect((await look()).events).not.toContain(id);
    await db.admin.query("update life.event set state = 'withdrawn' where event_id = $1", [id]);
  });
});

describe("when rights or facts change", () => {
  it("shows nothing of an earlier epoch until it is rebuilt", async () => {
    await rebuild();
    await grantHealth(db.admin, who("U-A1"), who("U-B1"), person("U-A1"), "health.read");
    expect(await look()).toMatchObject({ events: [], state: "not_built", complete: false });
    await rebuild();
    expect(await look()).toMatchObject({ state: "ready", complete: true });
  });

  it("says that something was written since it was built", async () => {
    await rebuild();
    await inRequest(db.app, session("U-A1"), business, "commit");
    expect(await look()).toMatchObject({ state: "ready", behind: true });
    await rebuild();
    expect(await look()).toMatchObject({ state: "ready", behind: false });
  });

  it("does not switch to what was built before a later change", async () => {
    const number = await inRequest(
      ...([db.app, session("U-A1")] as const),
      async (client) => {
        const n = await call<string>(client, "report.open_generation('event_index')");
        await client.query("select report.fill_generation('event_index', $1)", [n]);
        return n;
      },
      "commit",
    );
    const before = await generations("live");
    await inRequest(db.app, session("U-A1"), business, "commit");
    const result = await inRequest(
      ...([db.app, session("U-A1")] as const),
      (client) => call<Result>(client, "report.switch_generation('event_index', $1)", [number]),
      "commit",
    );
    expect(result).toMatchObject({ outcome: "refused", reason: "changed" });
    expect(await generations("live")).toEqual(before);
  });

  it("does not switch to what was built before rights changed", async () => {
    const open = (client: pg.Client) => call<string>(client, "report.open_generation('event_index')");
    const number = await inRequest(db.app, session("U-A1"), open, "commit");
    await grantHealth(db.admin, who("U-A1"), who("U-B1"), person("U-A1"), "health.read");
    const result = await inRequest(db.app, session("U-A1"), (client) =>
      call<Result>(client, "report.switch_generation('event_index', $1)", [number]),
    );
    expect(result).toMatchObject({ outcome: "refused", reason: "changed" });
  });

  it("does not start with rights that have changed since the request began", async () => {
    await inRequest(db.app, session("U-A1"), async (client) => {
      await grantHealth(db.admin, who("U-A1"), who("U-B1"), person("U-A1"), "health.read");
      expect(await errorOf(client, "select report.rebuild('event_index')")).toBe("40001");
    });
  });

  it("does not go back to an older generation", async () => {
    await inRequest(db.app, session("U-A1"), async (client) => {
      const older = await call<string>(client, "report.open_generation('event_index')");
      await client.query("select report.fill_generation('event_index', $1)", [older]);
      const newer = await rebuilt(client);
      expect(newer.generation).toBe(Number(older) + 1);
      const late = await call<Result>(client, "report.switch_generation('event_index', $1)", [older]);
      expect(late).toMatchObject({ outcome: "refused", reason: "older" });
      expect((await stateOf(client)).state).toBe("ready");
    });
  });

  it("switches a generation once", async () => {
    await inRequest(db.app, session("U-A1"), async (client) => {
      const { generation } = await rebuilt(client);
      const again = "select report.switch_generation('event_index', $1)";
      expect(await errorOf(client, again, [generation])).toBe("55000");
      expect(await errorOf(client, again, [generation + 1])).toBe("55000");
    });
  });
});

describe("the check before the switch", () => {
  /** Builds a generation, does something wrong to it, and asks for the switch. */
  const spoiled = (spoil: (client: pg.Client, generation: string) => Promise<unknown>) =>
    inRequest(
      ...([db.app, session("U-A1")] as const),
      async (client) => {
        const before = await shown(client);
        const n = await call<string>(client, "report.open_generation('event_index')");
        await client.query("select report.fill_generation('event_index', $1)", [n]);
        await spoil(client, n);
        const result = await call<Result>(client, "report.switch_generation('event_index', $1)", [n]);
        expect(await shown(client)).toEqual(before);
        return result;
      },
      "commit",
    );
  /** Adds a row that fits its event in every other respect. */
  const add = async (client: pg.Client, generation: string, row: Row) => {
    const { rows: found } = await db.admin.query(
      "select row_version as event_version, domain, kind, service_code from life.event where event_id = $1",
      [row.event_id],
    );
    return insert(client, "report.event_index", {
      ...{ tenant_id: who("U-A1").tenant, generation, event_version: 1, domain: "personal", kind: "appointment" },
      ...{ ...found[0], sources: 1, ...row },
    });
  };

  it("refuses a generation without one of its events, and keeps the earlier one", async () => {
    await rebuild();
    const live = await generations("live");
    // The fact comes between the filling and the check, in the same transaction, so the change number is the same.
    const result = await spoiled(() => event(["available"]));
    expect(result).toMatchObject({ outcome: "refused", reason: "count_mismatch" });
    expect(await generations("live")).toEqual(live);
    expect((await history()).at(-1)).toMatchObject({ validation_result: "count_mismatch" });
    expect((await generations("refused")).at(-1)).toMatchObject({
      ...{ generation: String(result.generation), validation_result: "count_mismatch", ended_at: expect.any(Date) },
    });
  });

  it("keeps no line for the good parts of a refused generation", async () => {
    await rebuild();
    await event(["available"], { domain: "health", health_subject_id: person("S-A3") });
    const { generation } = await spoiled(() => event(["available"]));
    const lines = (await history()).filter((row) => row.generation === String(generation));
    expect(lines.map((row) => [row.health_subject_id, row.validation_result])).toEqual([[null, "count_mismatch"]]);
  });

  const denied: [name: string, make: () => Promise<Row>][] = [
    ["an event of another workspace", async () => ({ event_id: await event(["available"], { rows: theirs }) })],
    [
      "an event of a person without a right",
      async () => ({ event_id: await event(["available"], { health_subject_id: person("S-A4") }) }),
    ],
    [
      "a marked event in the part about nobody",
      async () => ({ event_id: await event(["available"], { health_subject_id: person("S-A3") }) }),
    ],
    [
      "an event about nobody in the part of a person",
      async () => ({ event_id: await event(["revoked"]), health_subject_id: person("S-A3") }),
    ],
    [
      "a second person who is not in the event",
      async () => ({ event_id: known.health, health_subject_id: person("S-A3"), health_also: [person("U-A1")] }),
    ],
    ["a withdrawn event", async () => ({ event_id: await event(["available"], { state: "withdrawn" }) })],
    ["an event whose source is withdrawn", async () => ({ event_id: await event(["suppressed"]) })],
    ["an event whose source is out of scope", async () => ({ event_id: await event(["revoked"]) })],
    ["an event that does not exist", async () => ({ event_id: randomUUID() })],
  ];
  it.each(denied)("refuses a generation with %s", async (_, make) => {
    await rebuild();
    const row = await make();
    const result = await spoiled((client, n) => add(client, n, row));
    expect(result).toMatchObject({ outcome: "refused", reason: "denied_row" });
  });

  it.each([
    ["in a version that is not its present one", "row_version = 2"],
    ["that looks different now", "kind = 'visit'"],
  ])("refuses an event %s", async (_, change) => {
    const id = await event(["available"]);
    await rebuild();
    const result = await spoiled(() => db.admin.query(`update life.event set ${change} where event_id = $1`, [id]));
    expect(result).toMatchObject({ outcome: "refused", reason: "denied_row" });
    await db.admin.query("update life.event set row_version = 1 where event_id = $1", [id]);
  });

  it("switches every part or none", async () => {
    await rebuild();
    const live = await generations("live");
    await spoiled(async (client, n) =>
      add(client, n, { event_id: await event(["revoked"]), health_subject_id: person("S-A3") }),
    );
    expect(await generations("live")).toEqual(live);
  });
});

describe("a rebuild is no business write", () => {
  const exported = async () => {
    const { rows } = await db.admin.query(
      "select table_name::text as name from ops.export_object where treatment = 'exported' order by 1",
    );
    const sums: Record<string, string> = {};
    for (const { name } of rows) {
      const { rows: sum } = await db.admin.query(
        `select count(*) || ' ' || coalesce(md5(string_agg(t::text, ',' order by t::text)), '') as x from ${name} t`,
      );
      sums[name] = sum[0].x;
    }
    return sums;
  };

  it("changes no exported row but its own history, twice in a row", async () => {
    await rebuild();
    const before = await exported();
    const events = (await look()).events;
    const lines = (await history()).length;
    const first = await rebuild();
    const second = await rebuild();
    expect(second).toEqual({ ...first, generation: first.generation + 1 });
    expect((await look()).events).toEqual(events);
    expect(await exported()).toEqual(before);
    expect(await history()).toHaveLength(lines);
  });

  it("keeps a line of history when a count changed, with the marker of its part", async () => {
    await rebuild();
    const lines = await history();
    await event(["available"], { domain: "health", health_subject_id: person("S-A3") });
    const { generation } = await rebuild();
    const added = (await history()).slice(lines.length);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      ...{ scope_key: "workspace", generation: String(generation), health_subject_id: person("S-A3") },
      ...{ counts: { events: expect.any(Number) }, coverage_complete: false, validation_result: "valid" },
    });
  });

  it("gives a number after every number of the history, also when the generations are gone", async () => {
    const { generation } = await rebuild();
    await db.admin.query("begin");
    await db.admin.query("delete from report.event_index");
    await db.admin.query("delete from report.generation");
    await db.admin.query(
      "update report.projection_history set generation = $2 where tenant_id = $1 and health_subject_id is null",
      [who("U-A1").tenant, generation + 5],
    );
    await db.admin.query("commit");
    expect((await rebuild()).generation).toBe(generation + 6);
  });
});

describe("two at the same time", () => {
  it("lets a second rebuild wait for the first and take the next number", async () => {
    const other = await db.connect("aidar_app");
    let second: Promise<Result> | undefined;
    const first = await inRequest(
      ...([db.app, session("U-A1")] as const),
      async (client) => {
        const result = await rebuilt(client);
        second = inRequest(other, session("U-A1"), rebuilt, "commit");
        await expect.poll(waiting).toBe(1);
        return result;
      },
      "commit",
    );
    expect(await second).toMatchObject({ outcome: "switched", generation: first.generation + 1 });
    const live = await generations("live");
    expect(new Set(live.map((row) => row.health_subject_id)).size).toBe(live.length);
  });

  it("lets a write wait, so that it is never half in a generation", async () => {
    const other = await db.connect("aidar_app");
    let write: Promise<unknown> | undefined;
    await inRequest(
      ...([db.app, session("U-A1")] as const),
      async (client) => {
        await rebuilt(client);
        write = inRequest(other, session("U-A1"), business, "commit");
        await expect.poll(waiting).toBe(1);
      },
      "commit",
    );
    await write;
    expect(await look()).toMatchObject({ state: "ready", behind: true });
  });

  const waiting = async () =>
    (
      await db.admin.query(
        "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
      )
    ).rows[0].n;
});

describe("the tables", () => {
  it("hold one live generation for each part", async () => {
    await rebuild();
    const [live] = await generations("live");
    const { generation_id, ...row } = live;
    const values = { ...row, generation: Number(row.generation) + 100 };
    await db.admin.query("begin");
    const names = Object.keys(values);
    const code = await errorOf(
      db.admin,
      `insert into report.generation (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")})`,
      Object.values(values),
    );
    await db.admin.query("rollback");
    expect([code, generation_id === undefined]).toEqual(["23505", false]);
  });

  it("hold an event once in a part, and an end only for what has ended", async () => {
    await rebuild();
    const [row] = (await db.admin.query("select * from report.event_index order by generation desc limit 1")).rows;
    const [live] = await generations("live");
    const again = statement("report.event_index", { ...row, event_index_id: randomUUID() });
    await db.admin.query("begin");
    expect(await errorOf(db.admin, again.text, again.values)).toBe("23505");
    const end = "update report.generation set ended_at = now() where generation_id = $1";
    expect(await errorOf(db.admin, end, [live.generation_id])).toBe("23514");
    await db.admin.query("rollback");
  });

  it("know no other projection", async () => {
    const error = await inRequest(db.app, session("U-A1"), (client) =>
      errorOf(client, "select report.rebuild('sample')"),
    );
    expect(error).toBe("22023");
  });
});

describe("an event of two persons", () => {
  const marks = async () =>
    (await generations("live"))
      .map((row) => [row.health_subject_id, ...(row.health_also ?? [])].filter(Boolean).sort())
      .filter((row) => row.length > 1);
  beforeAll(async () => {
    await rebuild();
  });

  it("gets a part of its own with the next build, and the page says that it is not complete until then", async () => {
    expect(await marks()).toEqual([]);
    const id = await event(["available"], { health_subject_id: person("S-A3"), health_also: [person("U-A1")] });
    // The same two persons in the other order belong to the same part.
    const turned = await event(["available"], { health_subject_id: person("U-A1"), health_also: [person("S-A3")] });
    const before = await look();
    expect(before.complete).toBe(false);
    expect(before.events).not.toContain(id);
    expect(await rebuild()).toMatchObject({ outcome: "switched" });
    expect(await marks()).toEqual([[person("S-A3"), person("U-A1")].sort()]);
    const after = await look();
    expect(after).toMatchObject({ state: "ready", complete: true, behind: false });
    expect(after.events).toEqual(expect.arrayContaining([id, turned]));
    const [line] = (await history()).filter((row) => row.health_also !== null);
    expect(line).toMatchObject({ counts: { events: 2 }, validation_result: "valid" });
  });

  it("is in no part, number or sign for a builder and a reader without the right to one of them", async () => {
    const hidden = await event(["available"], { health_subject_id: person("S-A3"), health_also: [person("S-A4")] });
    const before = await look();
    expect(before.complete).toBe(true);
    const result = await rebuild();
    expect(result.outcome).toBe("switched");
    expect((await marks()).flat()).not.toContain(person("S-A4"));
    expect((await look()).events).not.toContain(hidden);
  });

  it("leaves the page at once when it takes the second person, and stands in the part of the two after it", async () => {
    const id = await event(["available"], { health_subject_id: person("S-A3") });
    await rebuild();
    expect((await look()).events).toContain(id);
    await db.admin.query("update life.event set health_also = $2 where event_id = $1", [id, [person("U-A1")]]);
    expect((await look()).events).not.toContain(id);
    await rebuild();
    expect((await look()).events).toContain(id);
  });
});
