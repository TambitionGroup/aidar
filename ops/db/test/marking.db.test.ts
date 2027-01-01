// PA-02, Data Design 05, "When a marker is set later", and 17: a record that is marked as somebody's health takes every row
// with it that holds its words. The first tests are generated from the register, so a new kind of row without a rule fails.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { given as needs } from "./closing.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, grantHealth, put, verifierOf } from "./seed.ts";
import { asPrincipal, connectClient, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("marking");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const session = (id = "U-A1"): [string, Buffer, string] => ["user", who(id).session, "rest:setHealthMarker"];

let made: Rows;
beforeAll(() => {
  made = new Rows(db.admin, { tenant_id: who("U-A1").tenant, actor: who("U-A1").account });
});

type Answer = { outcome: string; persons?: string[]; rows?: { table: string; id: string }[]; by?: string[] };
const ask = async (client: pg.Client, text: string, values: unknown[]): Promise<Answer> =>
  (await client.query(`select ${text} as answer`, values)).rows[0].answer;
const mark = (table: string, id: unknown, whom: string, { by = session(), instead = false } = {}) =>
  asPrincipal(
    db.app,
    by,
    () => ask(db.app, "ops.mark_health($1, $2, $3, $4)", [table, id, person(whom), instead]),
    "commit",
  );

const clear = (table: string, id: unknown, whom: string, by = session()) =>
  asPrincipal(db.app, by, () => ask(db.app, "ops.clear_health($1, $2, $3)", [table, id, person(whom)]), "commit");

type Path = { form: string; refs?: string[]; parent?: Record<string, string>; by?: string };
type Line = { name: string; keys: string[]; path: Path; targets: Record<string, string> };
const register = async (): Promise<Line[]> =>
  (
    await db.admin.query(
      `select ops.full_name(o.table_name) as name, o.key_columns as keys, o.marker_path as path,
         coalesce((select jsonb_object_agg(a.attname, ops.full_name(k.confrelid)) from pg_constraint k
           join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey) and a.attname <> 'tenant_id'
           where k.conrelid = o.table_name and k.contype = 'f'), '{}') as targets
       from ops.export_object o where o.marker_path ->> 'form' <> 'none' order by 1`,
    )
  ).rows;
const markerOf = async (table: string, keys: Row): Promise<string[]> => {
  const condition = Object.keys(keys).map((name, i) => `${name} = $${i + 1}`);
  const { rows } = await db.admin.query(
    `select ops.marker_key(health_subject_id, health_also) as persons from ${table} where ${condition.join(" and ")}`,
    Object.values(keys),
  );
  return rows[0].persons;
};

/** A case with one entry that a person wrote. */
async function makeCase(more: Row = {}) {
  const { event_id: case_id } = await made.make("life.event", { kind: "case", state: "active", ...more });
  await made.make("knowledge.case", { case_id });
  const entry = await made.make("life.event", { kind: "appointment", person_wrote: true });
  await made.make("knowledge.case_link", { case_id, event_id: entry.event_id, part: "timeline", evidence_id: null });
  return { case_id: case_id as string, entry: entry.event_id as string };
}

const statement = (written_for: unknown, more: Row = {}) =>
  made.make("source.evidence", { kind: "user_statement", stated_by: who("U-A1").account, written_for, ...more });

describe("every way in that the register names", () => {
  /** What a row of this kind needs beside the column that names the record. */
  const given = (table: string, ref: string, id: unknown, { connection, notice }: Row): Row => {
    const lists: Record<string, Row> = {
      "life.proposal_revision": { content: { target: id } },
      "ops.receipt": { result: { event_id: id } },
      "report.brief_section": { items: JSON.stringify([{ record_id: id }]) },
      "report.kept_edition": { records: JSON.stringify([id]) },
      "report.period_summary": { cited: JSON.stringify([id]) },
    };
    if (ref === "names") return lists[table] ?? {};
    const more: Record<string, Row> = {
      "source.evidence.written_for": { kind: "user_statement", stated_by: who("U-A1").account },
      "source.evidence.item_revision_id": { kind: "item_revision", connection_id: connection },
      "life.proposal.record_id": { kind: "entry", record_kind: "expense", owner_account_id: who("U-A1").account },
      "life.obligation.repeat_evidence_id": {
        repeat_unit: "month",
        repeat_every: 1,
        repeat_from: "due",
        repeat_anchor: "2027-03-01",
      },
      "life.urgent_notice.record_id": { kind: "critical_result", health_subject_id: who("U-A1").self },
      "life.urgent_notice.evidence_id": { kind: "critical_result", health_subject_id: who("U-A1").self },
      "life.urgent_notice_event.evidence_id": { notice_id: notice },
      "knowledge.case_link.event_id": { evidence_id: null, part: "timeline" },
    };
    return { [ref]: ref.endsWith("_ids") ? [id] : id, ...more[`${table}.${ref}`] };
  };
  /** Things of their own, which no case takes with it: the vehicle of a trip, the file of a statement. */
  const OWN: Record<string, string> = {
    "life.vehicle": "vehicle_id",
    "life.contract": "contract_id",
    "knowledge.node": "node_id",
    "source.drive_item": "drive_item_id",
    "ops.rules": "rule_id",
  };

  type Way = { way: string; table: string; keys: Row };
  /** One row for every column of the register that names a record. */
  async function everyWay(named: Record<string, unknown>, more: Row): Promise<{ found: Way[]; failed: string[] }> {
    const lines = await register();
    const found: Way[] = [];
    const failed: string[] = [];
    for (const { name, keys, path, targets } of lines) {
      if (path.form === "own" || path.by) continue;
      for (const ref of path.refs ?? []) {
        const target = targets[ref] ?? (ref === "expected_version_id" ? "knowledge.edge_version" : "knowledge.case");
        const parents = Object.entries(path.parent ?? { "": "" });
        for (const [parent, column] of parents) {
          const way = `${name}.${ref}${parents.length > 1 ? ` of ${parent}` : ""}`;
          try {
            const row = await made.make(name, {
              ...(await needs(made, who("U-A1"), name)),
              ...given(name, ref, named[target], more),
            });
            const above = lines.find((line) => line.name === parent);
            const keyOf = (key: string) => (key === "tenant_id" ? row.tenant_id : row[column]);
            found.push({
              way,
              table: parent || name,
              keys: Object.fromEntries(
                above ? above.keys.map((key) => [key, keyOf(key)]) : keys.map((key) => [key, row[key]]),
              ),
            });
          } catch (error) {
            failed.push(`${way}: ${(error as Error).message}`);
          }
        }
      }
    }
    return { found, failed };
  }
  const without = async (found: Way[], whom: string) => {
    const out: string[] = [];
    for (const { way, table, keys } of found) if (!(await markerOf(table, keys)).includes(person(whom))) out.push(way);
    return out;
  };

  /** One record of every kind that another one can name: a case, what stands in it, and things of their own. */
  async function things() {
    const { case_id, entry } = await makeCase();
    const item = await made.make("life.obligation", { case_id });
    const said = await statement(entry);
    const edge = await made.make("knowledge.typed_edge");
    const version = await made.make("knowledge.edge_version", {
      ...{ edge_id: edge.edge_id, single_valued: edge.single_valued },
      ...{ value_text: "Sample", valid_from: "2027-01-04T05:00:00Z" },
    });
    await made.make("knowledge.edge_basis", {
      ...{ edge_id: edge.edge_id, edge_version_id: version.edge_version_id, decision_id: null },
      ...{ evidence_id: said.evidence_id, role: "supports" },
    });
    const { connection_id: connection } = await made.make("source.connection");
    const { notice_id: notice } = await made.make("life.urgent_notice", {
      ...{ kind: "critical_result", health_subject_id: who("U-A1").self },
    });
    const own: Record<string, unknown> = {};
    for (const [table, column] of Object.entries(OWN)) own[table] = (await made.make(table))[column];
    const revision = await made.make("source.item_revision", { drive_item_id: own["source.drive_item"] });
    const named: Record<string, unknown> = {
      ...own,
      ...{ "life.event": entry, "knowledge.case": case_id, "life.obligation": item.obligation_id },
      ...{ "source.evidence": said.evidence_id, "source.item_revision": revision.item_revision_id },
      "knowledge.edge_version": version.edge_version_id,
    };
    return { case_id, own, named, more: { connection, notice } };
  }

  it("is taken when its case is marked, and the rest when the thing that it names is marked", async () => {
    const { case_id, own, named, more } = await things();
    const { found, failed } = await everyWay(named, more);
    expect(failed).toEqual([]);
    expect((await without(found, "S-A3")).length).toBe(found.length);
    expect(await mark("life.event", case_id, "S-A3")).toMatchObject({ outcome: "done", persons: [person("S-A3")] });
    // A thing of its own has its own marker, and what names only such a thing has the marker of that.
    expect(await without(found, "S-A3")).toEqual([
      ...["knowledge.wiki_subject.node_id", "life.expense.vehicle_id", "life.invoice.contract_id"],
      ...["life.maintenance.vehicle_id", "life.odometer_reading.vehicle_id", "life.trip.vehicle_id"],
      ...["life.vehicle_notice.vehicle_id", "report.kept_edition.vehicle_id", "report.monitor_result.rule_id"],
      "source.evidence.item_revision_id",
    ]);
    for (const [table, id] of Object.entries(own)) expect((await mark(table, id, "S-A3")).outcome).toBe("done");
    expect(await without(found, "S-A3")).toEqual([]);
  });

  it("gives a row that is made after the marking the person from the start", async () => {
    const { case_id, own, named, more } = await things();
    for (const [table, id] of Object.entries({ ...own, "life.event": case_id })) await mark(table, id, "S-A3");
    const { found, failed } = await everyWay(named, more);
    // These four hold identifiers only, and their writer passes the first person.
    expect(await without(found, "S-A3")).toEqual([
      ...["ops.audit_event.object_id", "ops.outbox.object_id", "ops.receipt.names", "ops.version_history.record_id"],
    ]);
    // A child cannot give its parent a person, so it is refused.
    expect(failed.filter((line) => !/names a record with a health marker that \S+ does not have$/.test(line))).toEqual(
      [],
    );
    const children = (await register()).filter(({ path }) => path.form === "child").map(({ name }) => name);
    expect(failed.filter((line) => !children.some((name) => line.startsWith(`${name}.`)))).toEqual([]);
  });
});

describe("a record of every kind that a person can mark", () => {
  const LEFT_OUT: Record<string, string> = {
    "source.read_request": "never about a person, and a rule of its table says so",
    "source.scan_checkpoint": "a trigger makes it together with its folder",
  };
  it("is marked and cleared again, and a kind that nobody marks is refused", async () => {
    const answers: Record<string, unknown> = {};
    const refused: string[] = [];
    for (const { name, keys, path } of await register()) {
      if (keys.length > 2 || name in LEFT_OUT) continue;
      const column = keys.find((key) => key !== "tenant_id") as string;
      const row = await made.make(name, {
        ...(await needs(made, who("U-A1"), name)),
        ...(name === "life.urgent_notice" && { kind: "critical_result", health_subject_id: who("U-A1").self }),
      });
      const before = await mark(name, row[column], "S-A3").catch((error) => error);
      if (before instanceof Error) {
        expect([name, (before as pg.DatabaseError).code, before.message]).toEqual([
          ...[name, "22023", `nobody marks a row of ${name.replace("ops.", "")} by itself`],
        ]);
        expect(path.form === "child" || path.form === "part" || "last" in path).toBe(true);
        refused.push(name);
        continue;
      }
      if (name === "life.urgent_notice") continue;
      const own = Object.fromEntries(keys.map((key) => [key, row[key]]));
      const marked = before.outcome === "done" && (await markerOf(name, own));
      const after = await clear(name, row[column], "S-A3");
      const left = await markerOf(name, own);
      if (!marked || marked[0] !== person("S-A3") || after.outcome !== "done" || left.length)
        answers[name] = { before, marked, after, left };
    }
    expect(answers).toEqual({});
    expect(refused).toContain("ops.receipt");
    expect(refused).not.toContain("life.expense");
  });
});

/** Another account with a place in the first workspace, and with rights to the health of these persons. */
async function member(rights: Partial<Record<"health.read" | "health.write", string[]>>) {
  const account = randomUUID();
  const verifier = verifierOf(randomBytes(32));
  const owner = who("U-A1");
  await put(db.admin, "access.account", { account_id: account });
  await put(db.admin, "access.identity", { issuer: "https://idp.aidar.test", subject: account, account_id: account });
  await put(db.admin, "access.membership", { tenant_id: owner.tenant, account_id: account, role: "owner" });
  await db.admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`,
    [owner.tenant, account, verifier],
  );
  for (const [purpose, persons] of Object.entries(rights))
    for (const id of persons)
      await grantHealth(db.admin, owner, { account } as Actor, person(id), purpose as "health.read");
  return ["user", verifier, "rest:setHealthMarker"] as [string, Buffer, string];
}
type Named = [table: string, id: unknown];
const idOf = async (table: string) => {
  const { rows } = await db.admin.query(
    "select ops.id_column(key_columns) as name from ops.export_object where table_name = $1::regclass",
    [table],
  );
  return rows[0].name as string;
};
/** Which of these rows a principal sees as the runtime role. */
const seen = async (by: [string, Buffer, string], named: Named[]) => {
  const columns = new Map<string, string>();
  for (const [table] of named) columns.set(table, await idOf(table));
  return asPrincipal(db.app, by, async () => {
    const out: string[] = [];
    for (const [table, id] of named)
      if ((await db.app.query(`select 1 from ${table} where ${columns.get(table)} = $1`, [id])).rowCount)
        out.push(table);
    return out;
  });
};
const marks = async (named: Named[]) => {
  const out: Record<string, string[]> = {};
  for (const [table, id] of named) out[table] = await markerOf(table, { [await idOf(table)]: id });
  return out;
};
const both = () => [person("U-A1"), person("S-A3")].sort();

describe("two persons", () => {
  it("stand on every row that was made from it before or after, and who may read one of them sees none", async () => {
    const { case_id, entry } = await makeCase();
    await mark("life.event", case_id, "U-A1");
    const make = async (material_revision: number) => {
      const item = await made.make("life.obligation", { case_id });
      const log = await made.make("report.daily_log", {
        ...{ object_kind: "event", object_id: entry, material_revision },
      });
      const proposal = await made.make("life.proposal", { event_id: entry });
      const summary = await made.make("report.period_summary", { cited: JSON.stringify([entry]) });
      const section = await made.make("report.brief_section", { items: JSON.stringify([{ record_id: entry }]) });
      return [
        ["life.obligation", item.obligation_id],
        ["report.daily_log", log.log_id],
        ["life.proposal", proposal.proposal_id],
        ["report.period_summary", summary.period_summary_id],
        ["report.brief_section", section.section_id],
      ] as Named[];
    };
    const before = await make(1);
    expect(new Set(Object.values(await marks(before)).map(String))).toEqual(new Set([person("U-A1")]));
    expect(await mark("life.event", case_id, "S-A3")).toMatchObject({
      ...{ outcome: "done", persons: [person("U-A1"), person("S-A3")] },
    });
    const after = (await make(2)).concat([["life.event", entry]]);
    for (const rows of [before, after]) {
      expect(new Set(Object.values(await marks(rows)).map(String))).toEqual(new Set([String(both())]));
      expect(await seen(session(), rows)).toEqual(rows.map(([table]) => table));
      expect(await seen(await member({ "health.read": ["S-A3"] }), rows)).toEqual([]);
      expect(await seen(await member({ "health.read": ["U-A1"] }), rows)).toEqual([]);
    }
  });
});

describe("a marker of its own", () => {
  it("stays on a deadline, an expense and an entry of another person, and the link of the entry names both", async () => {
    const { case_id } = await makeCase();
    const marked = { health_subject_id: person("S-A3") };
    const item = await made.make("life.obligation", { case_id, ...marked });
    const expense = await made.make("life.expense", { case_id, ...marked });
    const entry = await made.make("life.event", { kind: "appointment", person_wrote: true, ...marked });
    const link = await made.make("knowledge.case_link", {
      ...{ case_id, event_id: entry.event_id, part: "timeline", evidence_id: null },
    });
    const plain = await made.make("life.expense", { case_id });
    await mark("life.event", case_id, "U-A1");
    const own: Named[] = [
      ["life.obligation", item.obligation_id],
      ["life.expense", expense.expense_id],
      ["life.event", entry.event_id],
    ];
    expect(await marks(own)).toEqual(Object.fromEntries(own.map(([table]) => [table, [person("S-A3")]])));
    expect(await markerOf("knowledge.case_link", { case_link_id: link.case_link_id })).toEqual(both());
    const theirs = await member({ "health.read": ["S-A3"] });
    expect(await seen(theirs, [...own, ["life.event", case_id]])).toEqual(own.map(([table]) => table));
    // What took its marker holds words of the case, so a second person comes in.
    await mark("life.event", case_id, "S-A3");
    expect(await markerOf("life.expense", { expense_id: plain.expense_id })).toEqual(both());
    // One that is made in the marked case can hold words of it.
    const { case_id: other } = await makeCase();
    await mark("life.event", other, "U-A1");
    const late = await made.make("life.obligation", { case_id: other, ...marked });
    expect(await markerOf("life.obligation", { obligation_id: late.obligation_id })).toEqual(both());
    expect(late.health_taken).toBe(true);
  });
  it("is no longer its own when the person of the case is corrected, and the person clears the wrong one", async () => {
    const { case_id, entry } = await makeCase();
    await mark("life.event", case_id, "U-A1");
    const expense = await made.make("life.expense", { case_id });
    await mark("life.expense", expense.expense_id, "U-A1");
    expect(await mark("life.event", case_id, "S-A3", { instead: true })).toMatchObject({ persons: [person("S-A3")] });
    expect(await markerOf("life.event", { event_id: case_id })).toEqual([person("S-A3")]);
    expect(await markerOf("knowledge.case", { case_id })).toEqual([person("S-A3")]);
    expect(await markerOf("life.event", { event_id: entry })).toEqual(both());
    expect(await markerOf("life.expense", { expense_id: expense.expense_id })).toEqual(both());
    expect(await clear("life.event", entry, "U-A1")).toMatchObject({ outcome: "done", persons: [person("S-A3")] });
  });
  it("is not taken through a mail or a document in the case, whose link alone takes the person", async () => {
    const { case_id } = await makeCase();
    const mail = await made.make("life.event", { kind: "appointment" });
    const link = await made.make("knowledge.case_link", {
      ...{ case_id, event_id: mail.event_id, part: "timeline", evidence_id: null },
    });
    await mark("life.event", case_id, "S-A3");
    expect(await markerOf("life.event", { event_id: mail.event_id })).toEqual([]);
    expect(await markerOf("knowledge.case_link", { case_link_id: link.case_link_id })).toEqual([person("S-A3")]);
  });
});

describe("who may mark", () => {
  const sequence = async () =>
    (await db.admin.query("select marked_seq from ops.tenant_clock where tenant_id = $1", [who("U-A1").tenant])).rows[0]
      .marked_seq;
  it("needs both rights for the new person and for every person of the row, and answers a hidden row like no row", async () => {
    const { case_id } = await makeCase();
    const theirs = await made.make("life.event", { health_subject_id: person("S-A3") });
    const before = await sequence();
    const denied = { outcome: "denied" };
    const none = { outcome: "not_found" };
    expect(await mark("life.event", case_id, "S-A4")).toEqual(denied);
    const reads = await member({ "health.read": ["U-A1", "S-A3"], "health.write": ["U-A1"] });
    expect(await mark("life.event", case_id, "S-A3", { by: reads })).toEqual(denied);
    expect(await mark("life.event", theirs.event_id, "U-A1", { by: reads })).toEqual(denied);
    expect(await clear("life.event", theirs.event_id, "S-A3", reads)).toEqual(denied);
    const blind = await member({ "health.read": ["U-A1"], "health.write": ["U-A1"] });
    const account = who("U-B1").account;
    const private_one = await made.make("life.proposal", { kind: "entry", owner_account_id: account });
    expect(await mark("life.event", theirs.event_id, "U-A1", { by: blind })).toEqual(none);
    expect(await mark("life.event", randomUUID(), "U-A1", { by: blind })).toEqual(none);
    expect(await mark("life.proposal", private_one.proposal_id, "U-A1", { by: blind })).toEqual(none);
    expect(await clear("life.event", theirs.event_id, "U-A1", blind)).toEqual(none);
    expect(await mark("life.event", case_id, "U-A1", { by: ["user", who("U-B1").session, session()[2]] })).toEqual(
      none,
    );
    expect(await sequence()).toBe(before);
    expect(await markerOf("life.event", { event_id: case_id })).toEqual([]);
    expect(await markerOf("life.event", { event_id: theirs.event_id })).toEqual([person("S-A3")]);
  });
  it("lets a client with both rights mark and not clear, and one that only writes do neither", async () => {
    const { case_id } = await makeCase();
    const scopes = ["aidar.context", "aidar.events.write", "aidar.health.write"];
    const self = [person("U-A1")];
    const writer = await connectClient(db.admin, who("U-A1"), scopes, { add: self });
    const full = await connectClient(db.admin, who("U-A1"), [...scopes, "aidar.health.read"], {
      add: self,
      read: self,
    });
    const as = (verifier: Buffer) => ["client", verifier, "mcp:submit_event"] as [string, Buffer, string];
    expect(await mark("life.event", case_id, "U-A1", { by: as(writer) })).toEqual({ outcome: "denied" });
    expect(await mark("life.event", case_id, "U-A1", { by: as(full) })).toMatchObject({ outcome: "done" });
    expect(await clear("life.event", case_id, "U-A1", as(full))).toEqual({ outcome: "denied" });
  });
  it("is nobody beside the two functions, and their role reads no word", async () => {
    const { case_id } = await makeCase();
    const refused = await asPrincipal(db.app, session(), async () => [
      await errorOf(db.app, "update life.event set health_subject_id = null where event_id = $1", [case_id]),
      await errorOf(db.app, "update life.event set health_taken = false where event_id = $1", [case_id]),
      await errorOf(db.app, "select ops.set_marker('life.event', $1, '{}', false)", [case_id]),
      await errorOf(db.app, "select ops.spread_marker(array[$1::uuid], $2, '{}', true)", [case_id, person("S-A3")]),
      await errorOf(db.app, "select ops.level_parts(array[$1::uuid])", [case_id]),
    ]);
    expect(refused).toEqual(Array(5).fill("42501"));
    await db.admin.query("begin");
    await db.admin.query("set local role aidar_marker");
    const role = [
      await errorOf(db.admin, "select title from life.event_version"),
      await errorOf(db.admin, "select content from life.proposal_revision"),
      await errorOf(db.admin, "select body from report.brief_section"),
      await errorOf(db.admin, "delete from life.event"),
      await errorOf(db.admin, "update life.event set state = 'withdrawn'"),
      await errorOf(db.admin, "insert into life.event default values"),
    ];
    await db.admin.query("rollback");
    expect(role).toEqual(Array(6).fill("42501"));
  });
});

describe("clearing", () => {
  it("is refused while a record that it names carries the person, and names what took the person from it", async () => {
    const { case_id, entry } = await makeCase();
    await mark("life.event", case_id, "U-A1");
    await mark("life.event", case_id, "S-A3");
    expect(await clear("life.event", entry, "U-A1")).toEqual({ outcome: "still_named", by: [case_id] });
    const after = await clear("life.event", case_id, "U-A1");
    // The other person moves to the first place, and the parts of the case follow.
    expect(after).toMatchObject({ outcome: "done", persons: [person("S-A3")] });
    expect(after.rows?.map((row) => row.table)).toContain("life.event");
    expect(after.rows?.map((row) => row.id)).toContain(entry);
    const { rows } = await db.admin.query("select health_subject_id, health_also from life.event where event_id = $1", [
      case_id,
    ]);
    expect(rows).toEqual([{ health_subject_id: person("S-A3"), health_also: null }]);
    expect(await markerOf("knowledge.case", { case_id })).toEqual([person("S-A3")]);
    expect(await markerOf("life.event", { event_id: entry })).toEqual(both());
    // Inside the case of S-A3 the entry keeps that person when the other one leaves.
    expect(await clear("life.event", entry, "U-A1")).toMatchObject({ outcome: "done", persons: [person("S-A3")] });
    expect(await clear("life.event", entry, "U-A1")).toEqual({ outcome: "not_marked" });
  });
  it("gives an entry with a marker of its own the person of its case when its own one leaves", async () => {
    const { case_id } = await makeCase();
    const entry = await made.make("life.event", {
      ...{ kind: "appointment", person_wrote: true, health_subject_id: person("S-A3") },
    });
    const said = await statement(entry.event_id);
    await made.make("knowledge.case_link", {
      ...{ case_id, event_id: entry.event_id, part: "timeline", evidence_id: null },
    });
    await mark("life.event", case_id, "U-A1");
    expect(await clear("life.event", entry.event_id, "S-A3")).toMatchObject({ persons: [person("U-A1")] });
    expect(await markerOf("life.event", { event_id: entry.event_id })).toEqual([person("U-A1")]);
    expect(await markerOf("source.evidence", { evidence_id: said.evidence_id })).toEqual([person("U-A1")]);
  });
  it("of the event that was made for an open item is that of the item", async () => {
    const item = await made.make("life.obligation", {});
    const event = await made.make("life.event", { for_item_id: item.obligation_id });
    await mark("life.event", event.event_id, "S-A3");
    const rows: Named[] = [
      ["life.obligation", item.obligation_id],
      ["life.event", event.event_id],
    ];
    expect(await marks(rows)).toEqual({ "life.obligation": [person("S-A3")], "life.event": [person("S-A3")] });
    await clear("life.event", event.event_id, "S-A3");
    expect(await marks(rows)).toEqual({ "life.obligation": [], "life.event": [] });
  });
});

describe("marking beside writing", () => {
  const waits = async () =>
    (
      await db.admin.query(
        `select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted
         and database = (select oid from pg_database where datname = current_database())`,
      )
    ).rows[0].n;
  const untilWaiting = async () => {
    for (let i = 0; i < 200 && (await waits()) === 0; i++) await new Promise((done) => setTimeout(done, 10));
    expect(await waits()).toBe(1);
  };
  it("leaves no row unmarked, whichever of the two comes first", async () => {
    const other = await db.connect("aidar_app");
    const route: [string, Buffer, string] = ["user", who("U-A1").session, "rest:updateObligation"];
    const write = (client: pg.Client, case_id: string, wait: Promise<unknown>) =>
      asPrincipal(
        client,
        route,
        async () => {
          await client.query("select access.require_route('rest:updateObligation')");
          const { rows } = await client.query(
            `insert into life.obligation (tenant_id, case_id, domain, kind, title, state) values ($1, $2, 'family', 'open_item', 'Sample', 'open')
             returning obligation_id`,
            [who("U-A1").tenant, case_id],
          );
          await wait;
          return rows[0].obligation_id as string;
        },
        "commit",
      );
    const first = await makeCase();
    let free = () => {};
    const open = new Promise<void>((done) => {
      free = done;
    });
    const writing = write(other, first.case_id, open);
    const writes = `select 1 from pg_locks where locktype = 'advisory' and granted and mode = 'ShareLock'
      and database = (select oid from pg_database where datname = current_database())`;
    while ((await db.admin.query(writes)).rowCount === 0) await new Promise((done) => setTimeout(done, 5));
    const marking = mark("life.event", first.case_id, "S-A3");
    await untilWaiting();
    free();
    const item = await writing;
    expect((await marking).rows).toContainEqual({ table: "life.obligation", id: item });
    expect(await markerOf("life.obligation", { obligation_id: item })).toEqual([person("S-A3")]);

    const second = await makeCase();
    let late: Promise<string> | undefined;
    await asPrincipal(
      db.app,
      session(),
      async () => {
        await ask(db.app, "ops.mark_health('life.event', $1, $2)", [second.case_id, person("S-A3")]);
        late = write(other, second.case_id, Promise.resolve());
        await untilWaiting();
      },
      "commit",
    );
    expect(await markerOf("life.obligation", { obligation_id: await late })).toEqual([person("S-A3")]);
  });
});

describe("one business key", () => {
  const vehicle = (tag: string, more: Row = {}) => made.make("life.vehicle", { tag, state: "entered", ...more });
  const codeOf = (work: Promise<unknown>) =>
    work.then(
      () => "made",
      (error) => error.code,
    );
  it("stops a second row without a marker, with one person, and with two in either order, and no other marker", async () => {
    const key = `car-${randomUUID()}`;
    const [x, y] = [person("U-A1"), person("S-A3")];
    const markers: Row[] = [{}, { health_subject_id: x }, { health_subject_id: x, health_also: [y] }];
    for (const marker of markers) expect(await codeOf(vehicle(key, marker))).toBe("made");
    for (const marker of [...markers, { health_subject_id: y, health_also: [x] }])
      expect(await codeOf(vehicle(key, marker))).toBe("23505");
  });
  it("never stops a marking, and a new row without the marker stands beside a marked one", async () => {
    const key = `car-${randomUUID()}`;
    const first = await vehicle(key, { health_subject_id: person("S-A3") });
    const second = await vehicle(key);
    expect((await mark("life.vehicle", second.vehicle_id, "S-A3")).outcome).toBe("done");
    expect(await codeOf(vehicle(key))).toBe("made");
    expect(await markerOf("life.vehicle", { vehicle_id: first.vehicle_id })).toEqual([person("S-A3")]);
    expect(await markerOf("life.vehicle", { vehicle_id: second.vehicle_id })).toEqual([person("S-A3")]);
  });
});

describe("the routes that mark", () => {
  it("are all in access.marking_routes, which take the marker lock alone", async () => {
    const { rows } = await db.admin.query(
      `select p.oid::regprocedure::text as name, access.marking_routes() as routes, p.prosrc as body from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('api', 'life', 'knowledge', 'source', 'report') and p.prosrc ~ 'ops\\.(mark|clear)_health\\('`,
    );
    const missing = rows.filter(
      ({ body, routes }) =>
        !(body.match(/require_route\(([^)]*)\)/)?.[1] ?? "")
          .match(/[a-z]+:[A-Za-z_]+/g)
          ?.every((route: string) => routes.includes(route)),
    );
    expect(missing.map((row) => row.name)).toEqual([]);
  });
});
