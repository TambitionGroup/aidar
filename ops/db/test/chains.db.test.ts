// DD-02: a chain has one head and no cycle (Data Design 12, Version chain and the current row). A record that another one
// replaced has no current value. Two records that replaced each other would therefore both disappear.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { type Row, Rows, statement } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { asPrincipal, errorOf, grantClient, useDatabase, waitingForChain } from "./suite.ts";

const db = useDatabase("chains");
let a: Actor;
let rows: Rows;
beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  rows = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
});
const CYCLE = "23514";

/** Tables in which a record names the one that stands in its place. Each has versions, except the last two. */
const REPLACED: [table: string, key: string, pointer: string][] = [
  ["health.allergies_intolerances", "allergy_id", "superseded_by"],
  ["health.lab_results", "result_id", "superseded_by"],
  ["health.topic", "topic_id", "superseded_by"],
  ["health.topic", "topic_id", "merged_into"],
  ["family.family_members", "member_id", "superseded_by"],
  ["family.family_change_log", "change_id", "superseded_by"],
  ["life.contact", "contact_id", "merged_into"],
  ["ops.source_ledger", "source_ledger_id", "duplicate_of"],
];
const SCOPE: Record<string, () => Row> = {
  health: () => ({ subject_id: a.self }),
  ops: () => ({ subject_id: a.self }),
  family: () => ({}),
  life: () => ({}),
};
let space: unknown;
/** A new record, and a further version of it that names another record. */
function records(table: string, key: string, pointer: string) {
  const schema = table.split(".")[0] as string;
  const versioned = schema === "health" || schema === "family";
  const state = pointer === "merged_into" && versioned ? { state: "merged" } : {};
  const scope = () => ({ ...SCOPE[schema]?.(), ...(schema === "family" ? { space_id: space } : {}) });
  const first = async () => {
    if (schema === "family") space ??= (await rows.make("family.shared_space")).space_id;
    const own = randomUUID();
    return rows.make(table, {
      ...scope(),
      [key]: own,
      ...(versioned ? { legacy_id: own, legacy_instance: "aidar" } : {}),
    });
  };
  const point = async (row: Row, to: Row | null, row_version = 2, client: pg.Client = db.admin): Promise<Row> => {
    const target = to?.[key];
    if (!versioned) {
      await client.query(`update ${table} set ${pointer} = $2 where ${key} = $1`, [row[key], target]);
      return row;
    }
    const copy = Object.fromEntries(
      Object.entries(row).filter(([name]) => !["recorded_at", "changed_at", "row_xid"].includes(name)),
    );
    const next: Row = {
      ...{ ...copy, ...(target ? state : {}), row_version, [pointer]: target },
      ...(schema === "family" ? {} : { [key]: randomUUID() }),
    };
    const names = Object.keys(next);
    await client.query(
      `insert into ${table} (${names.join(", ")}) select ${names.join(", ")} from jsonb_populate_record(null::${table}, $1)`,
      [JSON.stringify(next)],
    );
    return next;
  };
  return { first, point, versioned };
}
const failure = async (work: () => Promise<unknown>) => {
  try {
    await work();
  } catch (error) {
    return (error as pg.DatabaseError).code;
  }
  return "no error";
};

describe.each(REPLACED)("a record of %s, by %s and %s,", (table, key, pointer) => {
  const { first, point, versioned } = records(table, key, pointer);

  it("is replaced by others in one direction only", async () => {
    const [one, two, three] = [await first(), await first(), await first()];
    await point(one, two);
    expect(await failure(() => point(two, one))).toBe(CYCLE);
    await point(two, three);
    expect(await failure(() => point(three, one))).toBe(CYCLE);
    expect(await failure(() => point(three, two))).toBe(CYCLE);
    await point(three, await first());
  });

  it("is free for the other direction once it stands for itself again", async () => {
    const [one, two] = [await first(), await first()];
    await point(one, two);
    await point(one, null, 3);
    await point(two, one);
  });

  if (versioned)
    it("counts with its latest version, whatever an earlier one says", async () => {
      const [one, two] = [await first(), await first()];
      // Loaded in any order: version 3 stands for itself before version 2, which named the other one, arrives.
      await point(two, one);
      await point(one, null, 3);
      await point(one, two, 2);
      // A later version of the same record is not another record.
      const own = await first();
      const second = await point(own, null, 2);
      expect(await failure(() => point(own, second, 3))).toBe(CYCLE);
    });

  it("is not replaced in both directions by two people at the same time", async () => {
    const [one, two] = [await first(), await first()];
    const [left, right] = [await db.connect("postgres"), await db.connect("postgres")];
    await left.query("begin");
    await right.query("begin");
    await point(one, two, 2, left);
    const other = failure(() => point(two, one, 2, right));
    // The second one waits for the first, and then sees what the first one did.
    await expect.poll(() => waitingForChain(db.admin)).toBe(1);
    await left.query("commit");
    expect(await other).toBe(CYCLE);
    await right.query("rollback");
  });
});

it("every table whose rows name a replacement has the guard", async () => {
  const { rows: found } = await db.admin.query(
    `select c.oid::regclass::text as table, a.attname as pointer from pg_class c join pg_attribute a on a.attrelid = c.oid
     where c.relkind = 'r' and a.attname in ('superseded_by', 'merged_into', 'duplicate_of') and not a.attisdropped
       and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgfoid = 'ops.guard_chain()'::regprocedure
         and t.tgenabled = 'O' and split_part(encode(t.tgargs, 'escape'), '\\000', 1) = a.attname)`,
  );
  expect(found).toEqual([]);
});

/** Tables in which a new row names the one before it. */
const FOLLOWING: [table: string, key: string, pointer: string, more: () => Row][] = [
  ["health.review", "review_id", "supersedes_review_id", () => ({ subject_id: a.self })],
  ["health.report_edition", "edition_id", "previous_edition_id", () => ({ subject_id: a.self })],
  ["report.kept_edition", "kept_edition_id", "previous_edition_id", () => ({})],
  ["report.daily_log", "log_id", "supersedes", () => ({ object_id: randomUUID() })],
];
describe.each(FOLLOWING)("a row of %s", (table, key, pointer, more) => {
  const make = (given: Row = {}) => rows.make(table, { ...more(), ...given });

  it("has one successor at most, so that the line has one end", async () => {
    const one = await make();
    const two = await make({ [pointer]: one[key] });
    expect(await failure(() => make({ [pointer]: one[key] }))).toBe("23505");
    await make({ [pointer]: two[key] });
  });

  it("follows neither itself nor a row that follows it", async () => {
    const [own, other] = [randomUUID(), randomUUID()];
    expect(await failure(() => make({ [key]: own, [pointer]: own }))).toBe(CYCLE);
    const values = [
      await rows.values(table, { ...more(), [key]: own, [pointer]: other }),
      await rows.values(table, { ...more(), [key]: other, [pointer]: own }),
    ];
    const names = [...new Set(values.flatMap(Object.keys))];
    const both = `insert into ${table} (${names.join(", ")}) select ${names.join(", ")} from jsonb_populate_recordset(null::${table}, $1)`;
    expect(await failure(() => db.admin.query(both, [JSON.stringify(values)]))).toBe(CYCLE);
  });
});

it("a report revision follows neither itself nor a later one", async () => {
  const first = await rows.make("health.report_revision", { subject_id: a.self });
  const own = randomUUID();
  const next = { subject_id: a.self, report_id: first.report_id, revision_no: 2, report_revision_id: own };
  expect(await failure(() => rows.make("health.report_revision", { ...next, supersedes_revision_id: own }))).toBe(
    CYCLE,
  );
  const second = await rows.make("health.report_revision", {
    ...next,
    supersedes_revision_id: first.report_revision_id,
  });
  expect(
    await failure(() =>
      db.admin.query("update health.report_revision set supersedes_revision_id = $2 where report_revision_id = $1", [
        ...[first.report_revision_id, second.report_revision_id],
      ]),
    ),
  ).toBe(CYCLE);
});

it("a loader that defers the guards can load rows in any order, and a cycle is still refused at its end", async () => {
  const load = async (cycle: boolean) => {
    const { first, point } = records("health.allergies_intolerances", "allergy_id", "superseded_by");
    const [one, two] = [await first(), await first()];
    const loader = await db.connect("postgres");
    await loader.query("begin");
    await loader.query("set constraints all deferred");
    await point(one, two, 2, loader);
    await point(two, one, 2, loader);
    if (!cycle) await point(two, null, 3, loader);
    return failure(() => loader.query("commit"));
  };
  expect(await load(false)).toBe("no error");
  expect(await load(true)).toBe(CYCLE);
});

it("a caller that may not read a health record does not say what replaces it", async () => {
  const { first } = records("health.allergies_intolerances", "allergy_id", "superseded_by");
  const [one, two] = [await first(), await first()];
  const { verifier } = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write", "aidar.health.write"], {
    add: [a.self],
  });
  const own = randomUUID();
  const next = await rows.values("health.allergies_intolerances", {
    ...{ allergy_id: own, legacy_id: own, subject_id: a.self, legacy_instance: one.legacy_instance },
    primary_source_id: one.primary_source_id,
  });
  await asPrincipal(db.app, ["client", verifier, "mcp:tool"], async () => {
    const add = async (superseded_by: unknown) => {
      const { text, values } = statement("health.allergies_intolerances", { ...next, superseded_by });
      return errorOf(db.app, text, values);
    };
    expect([await add(null), await add(two.allergy_id)]).toEqual(["no error", "42501"]);
  });
});

it("a new edition follows one that its writer may not read", async () => {
  const before = await rows.make("report.kept_edition", { health_subject_id: db.seed.subjects["S-A4"] });
  const next = await rows.values("report.kept_edition", { previous_edition_id: before.kept_edition_id });
  await asPrincipal(db.app, ["user", a.session, "rest:submitEvent"], async () => {
    const { text, values } = statement("report.kept_edition", next);
    expect(await errorOf(db.app, text, values)).toBe("no error");
  });
});

it("the runtime role can do no more: a replacement that it cannot read is refused", async () => {
  const contacts = [
    await rows.make("life.contact"),
    await rows.make("life.contact", { health_subject_id: db.seed.subjects["S-A4"] }),
  ];
  await asPrincipal(db.app, ["user", a.session, "rest:submitEvent"], async () => {
    const merge = "update life.contact set merged_into = $2 where contact_id = $1";
    expect(
      await errorOf(
        db.app,
        merge,
        contacts.map((contact) => contact.contact_id),
      ),
    ).toBe("42501");
  });
});
