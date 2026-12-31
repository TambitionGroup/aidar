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
/** Class H tables of the Mapping and of Aidar, with every version of a record as a row of its own. */
const VERSIONED = [
  ...["allergies_intolerances", "assessments", "conditions", "encounters", "immunizations", "medical_devices"],
  ...["observations", "procedures", "subject_attributes", "medications", "medication_use", "prescriptions"],
  ...["dispensations", "interaction_check", "providers", "organizations", "affiliations", "contacts", "appointments"],
  ...["appointment_events", "care_plans", "inbound_messages", "orders_referrals", "tasks", "dental_findings"],
  ...["dental_tooth_register", "dental_treatment_events", "dental_expense_links", "rehab_sessions"],
  ...["vision_measurements", "coverage_plans", "benefits", "expenses", "claims", "payments", "tax_claim_selections"],
  ...["record_links", "label_equivalence", "absence_statement", "tracked_test", "topic", "topic_page"],
  ...["question_sheet", "family_exclusion"],
].map((name) => `health.${name}`);
/** The other class H tables: one person in subject_id, and no row without that person's rights. */
const HEALTH = [
  ...VERSIONED,
  ...["health.report_edition", "health.review", "health.review_result", "health.sync_slot", "health.health_batch"],
  ...["health.health_sample", "health.health_period", "health.historical_evidence"],
];
/** Class S tables: a row belongs to a family space, not to a workspace. Every version is a row. */
const FAMILY = ["family.family_members", "family.family_relationships", "family.family_medical_history"];
const SPACE = [...FAMILY, "family.family_change_log", "family.shared_space", "family.visibility"];
/** Tables that the runtime role cannot even read. Only the functions of the design reach them. */
const CLOSED = ["family.join_link"];
/** Loaded once. The runtime role writes nothing there. */
const READ_ONLY = ["health.historical_evidence"];
/** Tables of this step that only grow. */
const GROW_ONLY = [
  ...[...VERSIONED, ...SPACE, ...CLOSED],
  ...["health.report_edition", "health.health_sample", "health.health_period", "health.historical_evidence"],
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
/** What the database itself answers to a row, whoever writes it. */
async function answerTo(table: string, row: Row): Promise<string> {
  const { text, values } = statement(table, row);
  await db.admin.query("begin");
  const answer = await errorOf(db.admin, text, values);
  await db.admin.query("rollback");
  return `${table} ${answer}`;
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
    const named = [...SLICE_TABLES, ...ROOTS, ...Object.keys(CHILDREN), ...HEALTH, ...SPACE, ...CLOSED];
    expect(rows.map((row) => row.name).filter((name) => !named.includes(name))).toEqual([]);
  });

  it("has a register row, forced row security and an index for each foreign key", async () => {
    const wanted = [...ROOTS, ...Object.keys(CHILDREN), ...HEALTH, ...SPACE, ...CLOSED].sort();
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
        expect(await answerTo(table, await mine.values(table, { ...markOf(table, mark), ...mark }))).toBe(
          `${table} 23514`,
        );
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

describe("a table of the health record", () => {
  it.each(HEALTH)("%s shows and takes a row only with the rights for its person", async (table) => {
    const columns = await keyColumns(table);
    const of = (id: string) => ({ subject_id: person(id) });
    const key = async (rows: Rows, id: string) => keysOf([await rows.make(table, of(id))], columns)[0] as string;
    const [shown, refused, foreign] = [await key(mine, "S-A3"), await key(mine, "S-A4"), await key(theirs, "U-B1")];
    const [good, bad, other] = [
      statement(table, await mine.values(table, of("S-A3"))),
      statement(table, await mine.values(table, of("S-A4"))),
      statement(table, await theirs.values(table, of("U-B1"))),
    ];
    await asPrincipal(db.app, session("U-A1"), async () => {
      const rows = await seen(db.app, table);
      expect(rows).toContain(shown);
      for (const hidden of [refused, foreign]) expect(rows).not.toContain(hidden);
      expect(await errorOf(db.app, good.text, good.values)).toBe(READ_ONLY.includes(table) ? "42501" : "no error");
      expect(await errorOf(db.app, bad.text, bad.values)).toBe("42501");
      expect(await errorOf(db.app, other.text, other.values)).toBe("42501");
    });
    // Every purpose but health, and the right to write without the right to read.
    for (const [scopes, people] of [
      [["aidar.context", "aidar.events.write"], {}],
      [["aidar.context", "aidar.health.write"], { add: [person("S-A3")] }],
    ] as const) {
      const client = await grantClient(db.admin, who("U-A1"), [...scopes], people);
      await asPrincipal(db.app, ["client", client.verifier, "mcp:tool"], async () => {
        expect(await seen(db.app, table)).toEqual([]);
      });
    }
  });

  it.each(VERSIONED)("%s shows its highest version, and never an earlier one instead", async (table) => {
    const base = { subject_id: person("S-A3"), legacy_instance: "test" };
    const row = (legacy_id: string, row_version: number, more: Row = {}) =>
      mine.make(table, { ...base, legacy_id, row_version, ...more });
    const revoked = async () => (await mine.make("source.evidence", { availability: "revoked" })).evidence_id;
    await row("corrected", 1);
    await row("corrected", 3, { verification_status: "uncertain_reading" });
    await row("reported", 1, { verification_status: "reported_by_member" });
    await row("wrong", 1);
    await row("wrong", 2, { verification_status: "entered_in_error" });
    const key = (await keyColumns(table))[1] as string;
    const other = await row("other", 1);
    await row("replaced", 1);
    await row("replaced", 2, { superseded_by: other[key] });
    await row("lost", 1);
    await row("lost", 2, { primary_source_id: await revoked() });
    await row("statement_lost", 1);
    await row("statement_lost", 2, { statement_evidence_id: await revoked() });
    await mine.make(table, { ...base, subject_id: person("S-A4"), legacy_id: "refused" });
    await asPrincipal(db.app, session("U-A1"), async () => {
      const read = async (view: string, columns: string) =>
        (
          await db.app.query(
            `select ${columns} from ${table}_${view} where legacy_instance = 'test' order by legacy_id collate "C"`,
          )
        ).rows.map((x) => Object.values(x).join(" "));
      expect(await read("current", "legacy_id, row_version")).toEqual(["corrected 3", "other 1", "reported 1"]);
      expect(await read("state", "legacy_id, row_version, state, reason")).toEqual([
        "corrected 3 uncertain ",
        "lost 2 no_current_value source_unavailable",
        ...["other 1 valid ", "replaced 2 no_current_value replaced", "reported 1 valid "],
        "statement_lost 2 no_current_value source_unavailable",
        "wrong 2 no_current_value entered_in_error",
      ]);
    });
    const twice = await mine.values(table, { ...base, legacy_id: "corrected", row_version: 3 });
    expect(await answerTo(table, twice)).toBe(`${table} 23505`);
  });

  it("keeps a record under its own person", async () => {
    const other = await mine.make("health.conditions", { subject_id: person("S-A4") });
    const binding = await mine.make("access.device_binding", { subject_id: person("S-A4") });
    const report = await mine.make("health.report_revision", { subject_id: person("S-A4") });
    for (const [table, row] of [
      ["health.conditions", { superseded_by: other.condition_id }],
      ["health.sync_slot", { binding_id: binding.binding_id }],
      ["health.health_batch", { binding_id: binding.binding_id }],
      ["health.observations", { report_revision_id: report.report_revision_id }],
    ] as [string, Row][]) {
      const values = { ...(await mine.values(table, { subject_id: person("S-A3") })), ...row };
      expect(await answerTo(table, values)).toBe(`${table} 23503`);
    }
  });

  it.each([
    ["health.tax_claim_selections", { choice: "use" }],
    ["health.tax_claim_selections", { choice: "do_not_use", claimed_tax_year: 2026 }],
    ["health.benefits", { used_stated: 10, used_currency: "CAD" }],
    ["health.topic", { state: "merged" }],
    ["health.topic_page", { pieces: JSON.stringify(Array(21).fill({})) }],
    ["health.interaction_check", { checked_by: "assistant" }],
    ["health.conditions", { onset_on: "2020-01-01" }],
    ["health.conditions", { onset_on_precision: "year" }],
    ["health.observations", { verification_status: "verified" }],
    [
      "health.medication_use",
      {
        ...{ started_on: "2026-05-17", started_on_precision: "day" },
        ...{ stopped_on: "2026-05-16", stopped_on_precision: "day" },
      },
    ],
    ["health.review_result", { section_code: "MR-13" }],
    ["health.report_edition", { kind: "translation" }],
  ] as [string, Row][])("%s refuses %o", async (table, row) => {
    expect(await answerTo(table, await mine.values(table, { subject_id: person("S-A3"), ...row }))).toBe(
      `${table} 23514`,
    );
  });
});

describe("the shared family record", () => {
  const [a, b] = ["U-A1", "U-B1"];
  /** A space in which each named person holds an open row of visibility. */
  async function space(members: Record<string, Row>, more: Row = {}): Promise<string> {
    const { space_id } = await mine.make("family.shared_space", more);
    for (const [id, row] of Object.entries(members))
      await mine.make("family.visibility", { space_id, account_id: who(id).account, role: "editor", ...row });
    return space_id as string;
  }
  const spacesOf = (id: string) =>
    asPrincipal(
      db.app,
      session(id),
      async () => (await db.app.query("select access.ctx_spaces()::text[] as s")).rows[0].s,
    );

  it.each(SPACE)("%s opens with the space and not with the workspace", async (table) => {
    const [joined, foreign] = [
      await space({ [a]: {}, [b]: {} }),
      await space({ [b]: {} }, { owner_tenant_id: who(a).tenant }),
    ];
    const row = async (space_id: string) =>
      (table === "family.shared_space" || table === "family.visibility") && space_id
        ? (await db.admin.query(`select * from ${table} where space_id = $1 limit 1`, [space_id])).rows[0]
        : mine.make(table, { space_id });
    const columns = await keyColumns(table);
    const [open, closed] = [keysOf([await row(joined)], columns)[0], keysOf([await row(foreign)], columns)[0]];
    await asPrincipal(db.app, session(a), async () => {
      const rows = await seen(db.app, table);
      expect(rows).toContain(open);
      expect(rows).not.toContain(closed);
    });
    await asPrincipal(db.app, session(b), async () => {
      expect(await seen(db.app, table)).toEqual(expect.arrayContaining([open, closed]));
    });
    const client = await grantClient(db.admin, who(a), ["aidar.context", "aidar.events.write"]); // it opens no space yet
    await asPrincipal(db.app, ["client", client.verifier, "mcp:tool"], async () => {
      expect(await seen(db.app, table)).toEqual([]);
    });
  });

  it.each([...FAMILY, "family.family_change_log"])("%s takes a row from an editor of the space only", async (table) => {
    const answers: Record<string, string> = {};
    const spaces: Record<string, string> = {
      editor: await space({ [a]: {} }),
      viewer: await space({ [a]: { role: "viewer" } }),
      limited: await space({ [a]: { role_limit: "viewer" } }),
      outside: await space({ [b]: {} }, { owner_tenant_id: who(a).tenant }),
    };
    const rows: Record<string, Row> = {};
    for (const [name, space_id] of Object.entries(spaces))
      rows[name] = await mine.values(table, { space_id, written_by_account_id: who(a).account });
    rows.other_name = { ...(rows.editor as Row), written_by_account_id: who(b).account };
    rows.no_name = await mine.values(table, { space_id: spaces.editor });
    await asPrincipal(db.app, session(a), async () => {
      for (const [name, row] of Object.entries(rows)) {
        const { text, values } = statement(table, row);
        answers[name] = await errorOf(db.app, text, values);
      }
    });
    expect(answers).toEqual({
      ...{ editor: "no error", viewer: "42501", limited: "42501", outside: "42501" },
      ...{ other_name: "42501", no_name: "42501" },
    });
  });

  it.each(FAMILY)("%s shows its highest version, and never an earlier one instead", async (table) => {
    const space_id = await space({ [a]: {} });
    const key = (await keyColumns(table))[1] as string;
    const chain = async (last: Row) => {
      const row = await mine.make(table, { space_id });
      return (await mine.make(table, { space_id, [key]: row[key], row_version: 2, ...last }))[key];
    };
    const good = await chain({});
    for (const last of [
      { state: "withdrawn" },
      { state: "revoked" },
      { verification_status: "entered_in_error" },
      { superseded_by: good },
    ])
      await chain(last);
    await asPrincipal(db.app, session(a), async () => {
      const { rows } = await db.app.query(
        `select ${key} as id, row_version from ${table}_current where space_id = $1`,
        [space_id],
      );
      expect(rows).toEqual([{ id: good, row_version: 2 }]);
    });
  });

  it("puts only an access that counts now into the context", async () => {
    const minutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
    const by = async (row: Row, more: Row = {}) => space({ [a]: { valid_from: minutes(-600), ...row } }, more);
    const good = [
      await by({}),
      await by({ way: "link", valid_to: minutes(5) }),
      await by({ way: "folder", checked_at: minutes(-59) }),
    ];
    const bad = [
      await by({ way: "folder", checked_at: minutes(-60) }),
      await by({ ended_at: minutes(-1), ended_as: "left" }),
      await by({ valid_to: minutes(-1) }),
      await by({ valid_from: minutes(1) }),
      await by({ suspended: true }),
      await by({}, { dropped_at: minutes(-1) }),
    ];
    const spaces = await spacesOf(a);
    expect(spaces).toEqual(expect.arrayContaining(good));
    for (const one of bad) expect(spaces).not.toContain(one);
  });

  it("holds one open access of an account to a space, and one space on a folder", async () => {
    const space_id = await space({ [a]: { ended_at: "2027-01-05T00:00:00Z", ended_as: "left" } });
    const row = () => mine.values("family.visibility", { space_id, account_id: who(a).account });
    await insert(db.admin, "family.visibility", await row());
    expect(await answerTo("family.visibility", await row())).toBe("family.visibility 23505");
    const folder = { folder_provider: "google", folder_ref: "sample-folder" };
    await space({}, { ...folder, dropped_at: "2027-01-05T00:00:00Z" });
    await space({}, folder);
    const second = await mine.values("family.shared_space", folder);
    expect(await answerTo("family.shared_space", second)).toBe("family.shared_space 23505");
  });

  it("journals what takes a right away, under the workspace that holds the space", async () => {
    const tenant = who(a).tenant;
    const space_id = await space({ [a]: {}, [b]: {} }, { owner_tenant_id: tenant });
    const visibility = async (id: string, change: string) =>
      (
        await db.admin.query(
          `update family.visibility set ${change} where space_id = $1 and account_id = $2 returning visibility_id as id`,
          [space_id, who(id).account],
        )
      ).rows[0].id;
    const viewer = await visibility(b, "role = 'viewer'");
    await visibility(b, "role = 'editor', shown_as = 'Another name', checked_at = now()"); // nothing is taken away
    const limited = await visibility(b, "role_limit = 'viewer'");
    const ended = await visibility(b, "ended_at = now(), ended_as = 'ended_by_holder'");
    const { member_id } = await mine.make("family.family_members", { space_id });
    await mine.make("family.family_members", { space_id, member_id, row_version: 2, state: "withdrawn" });
    await db.admin.query("update family.shared_space set dropped_at = now() where space_id = $1", [space_id]);
    await db.admin.query("update family.shared_space set owner_tenant_id = null where space_id = $1", [space_id]);
    const { rows } = await db.admin.query(
      "select tenant_id, object_kind, object_id, new_state from ops.revocation_journal where object_id = any ($1) order by object_kind, new_state",
      [[viewer, limited, ended, member_id, space_id]],
    );
    expect(rows.map((x) => [x.tenant_id, x.object_kind, x.object_id, x.new_state])).toEqual([
      [tenant, "family_members", member_id, "withdrawn"],
      [tenant, "shared_space", space_id, "dropped"],
      [null, "shared_space", space_id, "holder_changed"],
      [tenant, "visibility", ended, "ended"],
      ...[viewer, limited].map((id) => [tenant, "visibility", id, "role_lowered"]),
    ]);
  });
});

describe("a table that no caller reads", () => {
  it.each(CLOSED)("%s refuses the runtime role", async (table) => {
    await asPrincipal(db.app, session("U-A1"), async () => {
      for (const text of [`select 1 from ${table}`, `insert into ${table} default values`])
        expect(await errorOf(db.app, text)).toBe("42501");
    });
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
    const nobody = await mine.values("life.proposal", { kind: "rule" });
    expect(await answerTo("life.proposal", nobody)).toBe("life.proposal 23514");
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
    for (const wrong of [{ kind: "vehicle_safety", health_subject_id: person("S-A3") }, { kind: "reported_symptom" }]) {
      const row = await mine.values("life.urgent_notice", wrong);
      expect(await answerTo("life.urgent_notice", row)).toBe("life.urgent_notice 23514");
    }
  });
});
