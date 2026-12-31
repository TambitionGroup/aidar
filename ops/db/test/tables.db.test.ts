// DD-01, Data Design 05, 09, 11 to 15: every table of the design with its class, its rows and what each class refuses.
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { insert, type Row, Rows, statement } from "./rows.ts";
import { type Actor, idOf } from "./seed.ts";
import { SLICE_TABLES } from "./slice-seed.ts";
import { asPrincipal, errorOf, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("tables");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;

/** Class T tables that carry the health marker themselves. */
const ROOTS = [
  ...["life.external_target", "life.membership_plan", "life.offer", "life.reward_statement", "life.contract"],
  ...[
    "life.invoice",
    "life.contact",
    "life.household",
    "life.vehicle",
    "life.trip",
    "life.expense",
    "life.maintenance",
  ],
  ...["life.vehicle_notice", "life.odometer_reading", "life.record_version", "life.urgent_notice"],
  ...["knowledge.case", "knowledge.case_link", "knowledge.experience", "knowledge.important_memory", "knowledge.issue"],
  ...[
    "knowledge.pin",
    "knowledge.wiki_subject",
    "knowledge.memory_entry",
    "knowledge.search_document",
    "knowledge.vector",
  ],
];
/** Class T tables that are seen through their root row. */
const CHILDREN: Record<string, string> = {
  "life.proposal_item": "life.proposal",
  "life.proposal_decision": "life.proposal",
  "life.effect": "life.external_target",
  "life.effect_check": "life.effect",
  "life.urgent_notice_event": "life.urgent_notice",
  "knowledge.wiki_authored_section": "knowledge.wiki_subject",
  "knowledge.wiki_evidence": "knowledge.wiki_subject",
};
/** Tables of this step that only grow. */
const GROW_ONLY = [
  ...["life.proposal_item", "life.proposal_decision", "life.record_version", "life.urgent_notice_event"],
  "knowledge.wiki_authored_section",
];

let mine: Rows;
let theirs: Rows;
beforeAll(async () => {
  const [a, b] = [who("U-A1"), who("U-B1")];
  mine = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  theirs = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
});

const session = (id: string): [string, Buffer, string] => ["user", who(id).session, "rest:session"];
/** The rows of a table that a query of the runtime role returns, by change to the superuser's own list. */
const keysOf = (rows: Row[], columns: string[]) =>
  rows.map((row) => columns.map((name) => String(row[name])).join("/")).sort();
async function keyColumns(table: string): Promise<string[]> {
  const { rows } = await db.admin.query("select key_columns from ops.export_object where table_name = $1::regclass", [
    table,
  ]);
  return rows[0].key_columns;
}
async function seen(client: pg.Client, table: string): Promise<string[]> {
  const columns = await keyColumns(table);
  return keysOf((await client.query(`select ${columns.join(", ")} from ${table}`)).rows, columns);
}
/** One row each for nobody, for a person with rights, for one without, and for both together. */
const MARKS = (): Record<string, Row> => ({
  nobody: {},
  permitted: { health_subject_id: person("S-A3") },
  two_permitted: { health_subject_id: person("S-A3"), health_also: [person("U-A1")] },
  refused: { health_subject_id: person("S-A4") },
  one_of_two: { health_subject_id: person("S-A3"), health_also: [person("S-A4")] },
});
const markOf = (table: string, mark: Row): Row =>
  table === "life.urgent_notice"
    ? { ...mark, kind: mark.health_subject_id ? "critical_result" : "vehicle_safety" }
    : mark;

describe("every table of the design", () => {
  it("is named in a denial test", async () => {
    const { rows } = await db.admin.query(
      `select n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname in ('source', 'life', 'health', 'report', 'knowledge', 'family') and c.relkind = 'r'`,
    );
    const named = [...SLICE_TABLES, ...ROOTS, ...Object.keys(CHILDREN)];
    expect(rows.map((row) => row.name).filter((name) => !named.includes(name))).toEqual([]);
  });

  it("has a register row, forced row security and an index for each foreign key", async () => {
    const wanted = [...ROOTS, ...Object.keys(CHILDREN)].sort();
    const { rows } = await db.admin.query(
      `select t as name, c.relforcerowsecurity as forced, exists (select 1 from ops.export_object o where o.table_name = c.oid) as registered
       from unnest($1::text[]) t left join pg_class c on c.oid = to_regclass(t) order by t collate "C"`,
      [wanted],
    );
    expect(rows).toEqual(wanted.map((name) => ({ name, forced: true, registered: true })));
    const bare = await db.admin.query(
      `select c.conrelid::regclass::text || ' ' || c.conname as key from pg_constraint c
       where c.contype = 'f' and c.conrelid::regclass::text = any ($1) and c.confrelid <> 'access.tenant'::regclass and not exists (
         select 1 from pg_index i where i.indrelid = c.conrelid and i.indisvalid
           and (select array_agg(k order by k) from unnest((i.indkey::int2[])[0:cardinality(c.conkey) - 1]) k)
             = (select array_agg(k order by k) from unnest(c.conkey) k)) order by 1`,
      [wanted],
    );
    expect(bare.rows.map((row) => row.key)).toEqual([]);
  });

  it("lets the runtime role change nothing in a table that only grows", async () => {
    for (const table of GROW_ONLY) {
      await asPrincipal(db.app, session("U-A1"), async () => {
        const [column] = await keyColumns(table);
        expect(`${table} ${await errorOf(db.app, `update ${table} set ${column} = ${column}`)}`).toBe(`${table} 42501`);
        expect(`${table} ${await errorOf(db.app, `delete from ${table}`)}`).toBe(`${table} 42501`);
      });
    }
  });
});

describe("a table with a health marker", () => {
  it.each(ROOTS)(
    "%s shows a row only with the workspace, the purpose and every person of its marker",
    async (table) => {
      const columns = await keyColumns(table);
      const made: Record<string, string> = {};
      for (const [name, mark] of Object.entries(MARKS())) {
        made[name] = keysOf([await mine.make(table, markOf(table, mark))], columns)[0] as string;
      }
      const foreign = keysOf([await theirs.make(table, markOf(table, {}))], columns)[0];
      const { nobody, permitted, two_permitted, refused, one_of_two } = made;
      await asPrincipal(db.app, session("U-A1"), async () => {
        const rows = await seen(db.app, table);
        expect(rows).toEqual(expect.arrayContaining([nobody, permitted, two_permitted]));
        for (const hidden of [refused, one_of_two, foreign]) expect(rows).not.toContain(hidden);
      });
      const none = await grantClient(db.admin, who("U-A1"), ["aidar.health.read"], { read: [person("S-A3")] });
      await asPrincipal(db.app, ["client", none.verifier, "mcp:tool"], async () => {
        const rows = await seen(db.app, table);
        expect(rows).toEqual(table === "life.urgent_notice" ? [permitted] : []); // the subject lists decide there alone
      });
    },
  );

  it.each(ROOTS)("%s takes a row only for people that the caller may write for", async (table) => {
    const base = await mine.values(table, markOf(table, {}));
    const other = await theirs.values(table, markOf(table, {}));
    await asPrincipal(db.app, session("U-A1"), async () => {
      const answers: Record<string, string> = {};
      for (const [name, mark] of Object.entries(MARKS())) {
        const { text, values } = statement(table, { ...base, ...markOf(table, mark) });
        answers[name] = await errorOf(db.app, text, values);
      }
      const { text, values } = statement(table, other);
      answers.other_workspace = await errorOf(db.app, text, values);
      expect(answers).toEqual({
        ...{ nobody: "no error", permitted: "no error", two_permitted: "no error" },
        ...{ refused: "42501", one_of_two: "42501", other_workspace: "42501" },
      });
    });
  });

  it("refuses a second person without a first, an empty list and one person twice", async () => {
    const [a3, a4] = [person("S-A3"), person("S-A4")];
    for (const table of ROOTS) {
      for (const mark of [
        { health_also: [a3] },
        { health_subject_id: a3, health_also: [] },
        { health_subject_id: a3, health_also: [a4, a3] },
      ]) {
        const { text, values } = statement(table, await mine.values(table, { ...markOf(table, mark), ...mark }));
        await db.admin.query("begin");
        expect(`${table} ${await errorOf(db.admin, text, values)}`).toBe(`${table} 23514`);
        await db.admin.query("rollback");
      }
    }
  });

  it("gives the runtime role no right to change a marker", async () => {
    const { rows } = await db.admin.query(
      `select t || ' ' || c as held from unnest($1::text[]) t, unnest(array['health_subject_id', 'health_also', 'tenant_id']) c
       where has_column_privilege('aidar_app', t, c, 'UPDATE')`,
      [ROOTS],
    );
    expect(rows).toEqual([]);
  });

  it("names every person of a marker once and in one order", async () => {
    const [x, y] = [idOf("t", "x"), idOf("t", "y")].sort() as [string, string];
    const key = async (subject: string | null, also: string[] | null) =>
      (await db.admin.query("select ops.marker_key($1, $2)::text[] as key", [subject, also])).rows[0].key;
    expect([await key(null, null), await key(null, []), await key(x, null)]).toEqual([[], [], [x]]);
    expect([await key(y, [x]), await key(x, [y])]).toEqual([
      [x, y],
      [x, y],
    ]);
  });
});

describe("a row under a root row", () => {
  it.each(Object.entries(CHILDREN))("%s follows %s", async (table, root) => {
    const columns = await keyColumns(table);
    const owner = root === "life.effect" ? "life.external_target" : root;
    const under = async (rows: Rows, mark: Row): Promise<Row> => {
      const top = await rows.make(owner, markOf(owner, mark));
      if (owner !== root)
        return { effect_id: (await rows.make(root, { external_target_id: top.external_target_id })).effect_id };
      const key = (await keyColumns(owner))[1] as string;
      return { [key]: top[key] };
    };
    const [open, closed] = [{ health_subject_id: person("S-A3") }, { health_subject_id: person("S-A4") }];
    const shown = keysOf([await mine.make(table, await under(mine, open))], columns)[0];
    const hidden = [
      keysOf([await mine.make(table, await under(mine, closed))], columns)[0],
      keysOf([await theirs.make(table, await under(theirs, {}))], columns)[0],
    ];
    const writable = await mine.values(table, await under(mine, open));
    const refused = await mine.values(table, await under(mine, closed));
    await asPrincipal(db.app, session("U-A1"), async () => {
      const rows = await seen(db.app, table);
      expect(rows).toContain(shown);
      for (const row of hidden) expect(rows).not.toContain(row);
      const [good, bad] = [statement(table, writable), statement(table, refused)];
      expect(await errorOf(db.app, good.text, good.values)).toBe("no error");
      expect(await errorOf(db.app, bad.text, bad.values)).toBe("42501");
    });
  });

  it("shows an effect only when both its target and its proposal may be seen", async () => {
    const pair = async (target: Row, proposal: Row) => {
      const revision = await mine.make("life.proposal_revision", {
        proposal_id: (await mine.make("life.proposal", proposal)).proposal_id,
      });
      return mine.make("life.effect", {
        external_target_id: (await mine.make("life.external_target", target)).external_target_id,
        proposal_id: revision.proposal_id,
        revision_no: revision.revision_no,
      });
    };
    const refused = { health_subject_id: person("S-A4") };
    const [both, first, second] = [await pair({}, {}), await pair(refused, {}), await pair({}, refused)];
    await asPrincipal(db.app, session("U-A1"), async () => {
      const { rows } = await db.app.query("select effect_id from life.effect where effect_id = any ($1)", [
        [both.effect_id, first.effect_id, second.effect_id],
      ]);
      expect(rows).toEqual([{ effect_id: both.effect_id }]);
    });
  });

  it("shows an entry from a conversation to the account that said it only", async () => {
    const entry = (owner: string) => mine.make("life.proposal", { kind: "entry", owner_account_id: owner });
    const [own, other] = [await entry(who("U-A1").account), await entry(who("U-B1").account)];
    await asPrincipal(db.app, session("U-A1"), async () => {
      const { rows } = await db.app.query("select proposal_id from life.proposal where kind = 'entry'");
      expect(rows).toEqual([{ proposal_id: own.proposal_id }]);
      const change = "update life.proposal set state = 'approved' where proposal_id = $1";
      expect((await db.app.query(change, [other.proposal_id])).rowCount).toBe(0);
    });
    await db.admin.query("begin");
    const nobody = statement("life.proposal", await mine.values("life.proposal", { kind: "rule" }));
    expect(await errorOf(db.admin, nobody.text, nobody.values)).toBe("23514");
    await db.admin.query("rollback");
  });
});

describe("a business key", () => {
  it("holds one plan for each marker and lets no caller learn of a marked one", async () => {
    const plan = { issuer: "Sample issuer", program: "Sample plan", holder: "Sample holder", account_instance: "A" };
    const row = (mark: Row) => mine.values("life.membership_plan", { ...plan, ...mark });
    await insert(db.admin, "life.membership_plan", await row({ health_subject_id: person("S-A4") }));
    await asPrincipal(db.app, session("U-A1"), async () => {
      const { text, values } = statement("life.membership_plan", await row({}));
      await db.app.query(text, values);
      expect(await errorOf(db.app, text, values)).toBe("23505");
    });
  });
});

describe("an urgent notice", () => {
  it("names a person exactly when it is not about a vehicle", async () => {
    await db.admin.query("begin");
    for (const wrong of [{ kind: "vehicle_safety", health_subject_id: person("S-A3") }, { kind: "reported_symptom" }]) {
      const { text, values } = statement("life.urgent_notice", await mine.values("life.urgent_notice", wrong));
      expect(await errorOf(db.admin, text, values)).toBe("23514");
    }
    await db.admin.query("rollback");
  });
});
