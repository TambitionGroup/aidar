// W-01: the tables of the first slice. The seed is repeatable, and every new table denies whoever may not see it.
import { randomBytes } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAnswers, seedMeetings, seedReviewDay } from "./northwind-seed.ts";
import { type Actor, idOf, seedTenants, verifierOf } from "./seed.ts";
import { type ExamFixture, type Places, rowsOf, seedHome0412, seedSlice } from "./slice-seed.ts";
import { asPrincipal, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("slice");
const who = (id: string) => db.seed.actors[id] as Actor;
const places = (): Places => ({ "WS-A": who("U-A1"), "WS-B": who("U-B1") });
const user = (id: string): [string, Buffer, string] => ["user", who(id).session, "rest:listEvents"];

type Table = { name: string; root: boolean; marked: boolean };
let tables: Table[];
const count = async (client: pg.ClientBase, text: string, values: unknown[] = []) =>
  Number((await client.query(`select count(*) as n from ${text}`, values)).rows[0].n);

/** Every row of every slice table without its change stamp, in a stable order. */
async function contents(): Promise<Record<string, unknown[]>> {
  const all: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    const { rows } = await db.admin.query(`select to_jsonb(t) - 'row_xid' as row from ${name} t order by 1`);
    all[name] = rows.map((row) => row.row);
  }
  return all;
}

let once: Record<string, unknown[]>;
beforeAll(async () => {
  tables = (
    await db.admin.query(`select n.nspname || '.' || c.relname as name,
        exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 't_read') as root,
        exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'health_subject_id') as marked
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('source', 'life', 'health', 'report', 'knowledge') and c.relkind = 'r' order by 1`)
  ).rows;
  await seedSlice(db.admin, places());
  once = await contents();
});

describe("the seed of the slice", () => {
  it("covers the tables that the slice needs", () => {
    expect(tables.map((table) => table.name)).toEqual([
      "health.diagnostic_reports",
      "health.examination",
      "health.lab_results",
      "health.panel",
      "health.report_revision",
      "knowledge.decision",
      "knowledge.edge_basis",
      "knowledge.edge_version",
      "knowledge.node",
      "knowledge.node_version",
      "knowledge.suppression",
      "knowledge.typed_edge",
      "life.claim_decision",
      "life.event",
      "life.event_evidence",
      "life.event_version",
      "life.meeting_claim",
      "life.obligation",
      "life.proposal",
      "life.proposal_revision",
      "life.reminder",
      "report.daily_log",
      "source.connection",
      "source.coverage",
      "source.drive_binding",
      "source.drive_item",
      "source.evidence",
      "source.item_revision",
      "source.locator",
      "source.meeting_binding",
      "source.meeting_revision",
      "source.scan_checkpoint",
      "source.source_event",
    ]);
  });

  it("gives the same rows when it runs twice, the people included", async () => {
    const { actors } = await seedTenants(db.admin);
    expect(await count(db.admin, "access.subject")).toBe(Object.keys(db.seed.subjects).length);
    await seedSlice(db.admin, { "WS-A": actors["U-A1"] as Actor, "WS-B": actors["U-B1"] as Actor });
    expect(await contents()).toEqual(once);
  });

  it("holds as many rows as the fixtures publish", async () => {
    const sources = (loadFixtures().get("FX-TENANTS") as unknown as { sources: { workspace: string }[] }).sources;
    const renewal = loadFixtures().get("FX-RENEWAL") as unknown as {
      sources: { kind: string; revisions?: unknown[] }[];
    };
    const files = renewal.sources.filter((source) => source.kind === "drive_file");
    const revisions = files.reduce((sum, file) => sum + (file.revisions?.length ?? 1), 0);
    const exam = (loadFixtures().get("FX-EXAM") as unknown as ExamFixture).examinations.find((e) => e.id === "EX-A1");
    const reports = exam?.reports[0]?.revisions ?? [];
    const rows = reports.flatMap((revision) => rowsOf(reports, revision));
    expect({
      sourcesOfA: await count(db.admin, "source.connection where tenant_id = $1", [who("U-A1").tenant]),
      sourcesOfB: await count(db.admin, "source.connection where tenant_id = $1", [who("U-B1").tenant]),
      files: await count(db.admin, "source.drive_item where health_subject_id is null"),
      revisions: await count(
        db.admin,
        "source.item_revision r join source.drive_item i using (tenant_id, drive_item_id) where i.health_subject_id is null",
      ),
      workItems: await count(db.admin, "life.obligation"),
      renewals: await count(db.admin, "life.event where kind = 'policy_renewal'"),
      examinations: await count(db.admin, "health.examination"),
      reportRevisions: await count(db.admin, "health.report_revision"),
      results: await count(db.admin, "health.lab_results"),
    }).toEqual({
      sourcesOfA: sources.filter((source) => source.workspace === "WS-A").length,
      sourcesOfB: sources.filter((source) => source.workspace === "WS-B").length,
      files: files.length,
      revisions,
      workItems: 1,
      renewals: 1,
      examinations: 1,
      reportRevisions: 3,
      results: rows.length,
    });
    expect(rows.length).toBe(2 + 9 + 9);
  });
});

describe("denial on every new table", () => {
  // The table names come from the catalog, so a new table of these schemas is tested without a change here.
  beforeAll(async () => {
    await seedHome0412(db.admin, places()); // adds proposals and reminders, so that no table is empty
    await seedReviewDay(db.admin, who("U-A1"));
    await seedMeetings(db.admin, who("U-A1"));
    await seedAnswers(db.admin, who("U-A1"));
  });

  it("another household, and a connection without a context, sees no row", async () => {
    const [a, b] = [who("U-A1").tenant, who("U-B1").tenant];
    for (const { name } of tables) {
      expect(`${name} ${(await count(db.admin, `${name} where tenant_id = $1`, [a])) > 0}`).toBe(`${name} true`);
      expect(`${name} ${await count(db.app, name)}`).toBe(`${name} 0`);
    }
    await asPrincipal(db.app, user("U-B1"), async () => {
      for (const { name } of tables) {
        expect(`${name} ${await count(db.app, `${name} where tenant_id <> $1`, [b])}`).toBe(`${name} 0`);
      }
      expect(await count(db.app, "source.item_revision")).toBe(1); // its own file with the same name
    });
  });

  it("the owner reads every row", async () => {
    const actor = who("U-A1");
    await asPrincipal(db.app, user("U-A1"), async () => {
      for (const { name } of tables) {
        const all = await count(db.admin, `${name} where tenant_id = $1`, [actor.tenant]);
        expect(`${name} ${await count(db.app, name)}`).toBe(`${name} ${all}`);
      }
    });
  });

  it("nobody writes into the workspace of another household or changes its rows", async () => {
    const a = who("U-A1").tenant;
    await asPrincipal(db.app, user("U-B1"), async () => {
      for (const { name } of tables) {
        const { rows } = await db.admin.query(
          `select array_agg(a.attname::text) filter (where has_column_privilege('aidar_app', a.attrelid, a.attnum, 'INSERT')) as ins,
             array_agg(a.attname::text) filter (where has_column_privilege('aidar_app', a.attrelid, a.attnum, 'UPDATE')) as upd
           from pg_attribute a where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped`,
          [name],
        );
        const insert = (rows[0].ins as string[]).join(", ");
        const row = (await db.admin.query(`select to_jsonb(t) as row from ${name} t where tenant_id = $1 limit 1`, [a]))
          .rows[0].row;
        const text = `insert into ${name} (${insert}) select ${insert} from jsonb_populate_record(null::${name}, $1)`;
        expect(`${name} ${await errorOf(db.app, text, [row])}`).toBe(`${name} 42501`);
        for (const column of (rows[0].upd as string[] | null) ?? []) {
          const changed = await db.app.query(`update ${name} set ${column} = ${column}`);
          const own = await count(db.admin, `${name} where tenant_id = $1`, [who("U-B1").tenant]);
          expect(`${name}.${column} ${changed.rowCount}`).toBe(`${name}.${column} ${own}`);
        }
        expect(`${name} ${await errorOf(db.app, `delete from ${name}`)}`).toBe(`${name} 42501`);
      }
    });
  });

  // The same connection marks every row as health content of one person, then becomes the application role.
  const marked = async (subject: string, work: (read: (name: string) => Promise<number>) => Promise<void>) => {
    const actor = who("U-A1");
    await db.admin.query("begin");
    try {
      for (const { name, marked: hasMarker } of tables) {
        if (hasMarker) {
          await db.admin.query(`update ${name} set health_subject_id = $2 where tenant_id = $1`, [
            actor.tenant,
            subject,
          ]);
        }
      }
      await db.admin.query("set local session authorization aidar_app");
      await db.admin.query("select access.begin_request($1, $2, $3)", user("U-A1"));
      await work((name) => count(db.admin, name));
    } finally {
      await db.admin.query("rollback");
    }
  };

  it("a row that is marked as the health of a person, and every row under it, needs access to this person", async () => {
    const life = tables.filter(({ name }) => !name.startsWith("health."));
    expect(life.filter(({ root }) => root).every(({ marked: hasMarker }) => hasMarker)).toBe(true);
    await marked(db.seed.subjects["S-A4"] as string, async (read) => {
      for (const { name } of life) expect(`${name} ${await read(name)}`).toBe(`${name} 0`);
    });
    await marked(db.seed.subjects["S-A3"] as string, async (read) => {
      for (const { name } of life) expect(`${name} ${(await read(name)) > 0}`).toBe(`${name} true`);
    });
  });

  it("an AI client with the life scopes and no health scope sees no health row and nothing that hangs on one", async () => {
    const actor = who("U-A1");
    const client = async (scopes: string, subjects: string[]): Promise<[string, Buffer, string]> => {
      const verifier = verifierOf(randomBytes(32));
      const { rows } = await db.admin.query(
        `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
         values ($1, $2, 'sim', 'Simulated client', $3, $4) returning client_grant_id`,
        [actor.tenant, actor.account, scopes, subjects],
      );
      await db.admin.query(
        `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
         values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, now() + interval '1 hour')`,
        [actor.tenant, rows[0].client_grant_id, verifier],
      );
      return ["client", verifier, "mcp:search"];
    };
    const { rows: ids } = await db.admin.query(
      "select evidence_id from source.evidence where tenant_id = $1 and health_subject_id is not null",
      [actor.tenant],
    );
    const marked = ids.map((row) => `'${row.evidence_id}'`).join(", ");
    const seen = async (credential: [string, Buffer, string]) =>
      asPrincipal(db.app, credential, async () => ({
        results: await count(db.app, "health.lab_results_current"),
        states: await count(db.app, "health.lab_results_state"),
        markedItems: await count(db.app, "life.obligation where health_subject_id is not null"),
        marksInSources: await count(db.app, "source.evidence where health_subject_id is not null"),
        locators: await count(db.app, `source.locator where evidence_id in (${marked})`),
        items: await count(db.app, "life.obligation"),
      }));
    expect(await seen(await client("{aidar.context,aidar.search}", []))).toEqual({
      results: 0,
      states: 0,
      markedItems: 0,
      marksInSources: 0,
      locators: 0,
      items: 4,
    });
    expect(await seen(await client("{aidar.context,aidar.search,aidar.health.read}", [actor.self]))).toEqual({
      results: 20,
      states: 20,
      markedItems: 1,
      marksInSources: 3,
      locators: 20,
      items: 5,
    });
    // A client that may only read health finds the evidence of a result, or no current row could ever stand.
    expect(await seen(await client("{aidar.health.read}", [actor.self]))).toMatchObject({ results: 20, items: 0 });
  });
});

describe("rules that the tables hold themselves", () => {
  it("health content is never stored without its marker", async () => {
    const { tenant } = who("U-A1");
    const obligation = `insert into life.obligation (tenant_id, domain, kind, service_code, title, state) values ($1, $2, 'test', $3, 'x', 'open')`;
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await errorOf(db.app, obligation, [tenant, "health", null])).toBe("23514");
      expect(await errorOf(db.app, obligation, [tenant, "personal", "SVC-05"])).toBe("23514");
      expect(await errorOf(db.app, obligation, [tenant, "personal", "SVC-04"])).toBe("no error");
    });
  });

  it("one business key names one event, also when the issuer is not known", async () => {
    const { tenant } = who("U-A1");
    const event = `insert into life.event (tenant_id, domain, kind, instance_ref, term_end, state)
      values ($1, 'personal', 'policy_renewal', 'policy-1', '2027-05-01', 'proposed')`;
    await asPrincipal(db.app, user("U-A1"), async () => {
      await db.app.query(event, [tenant]);
      expect(await errorOf(db.app, event, [tenant])).toBe("23505");
    });
  });

  it("a health row never hangs under the record of another person", async () => {
    const actor = who("U-A1");
    const report = `insert into health.diagnostic_reports (tenant_id, subject_id, examination_id) values ($1, $2, $3)`;
    await asPrincipal(db.app, user("U-A1"), async () => {
      const exam = idOf(actor.tenant, "EX-A1");
      expect(await errorOf(db.app, report, [actor.tenant, db.seed.subjects["S-A3"], exam])).toBe("23503");
      expect(await errorOf(db.app, report, [actor.tenant, db.seed.subjects["S-A4"], exam])).toBe("42501");
      expect(await errorOf(db.app, report, [actor.tenant, actor.self, exam])).toBe("no error");
    });
  });

  it("a withdrawn result has no current value, and the earlier one never comes back", async () => {
    const actor = who("U-A1");
    const row = idOf(actor.tenant, "EX-A1-02/3");
    const state = async () => {
      const values = [actor.tenant, row];
      const current = await db.app.query(
        "select value_text from health.lab_results_current where tenant_id = $1 and legacy_id = $2",
        values,
      );
      const { rows } = await db.app.query(
        "select state, reason from health.lab_results_state where tenant_id = $1 and legacy_id = $2",
        values,
      );
      return [current.rows[0]?.value_text ?? null, rows[0].state, rows[0].reason];
    };
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await state()).toEqual(["3.60", "valid", null]);
      await db.app.query(
        `insert into health.lab_results (tenant_id, subject_id, legacy_id, row_version, primary_source_id, verification_status,
           report_revision_id, seq, test_label, value_kind, value_text, value_num)
         select tenant_id, subject_id, legacy_id, 2, primary_source_id, 'entered_in_error', report_revision_id, seq, test_label,
           value_kind, value_text, value_num from health.lab_results where tenant_id = $1 and result_id = $2`,
        [actor.tenant, row],
      );
      expect(await state()).toEqual([null, "no_current_value", "entered_in_error"]);
    });
    await asPrincipal(db.app, user("U-A1"), async () => {
      await db.app.query(
        "update source.evidence set availability = 'revoked' where tenant_id = $1 and evidence_id = $2",
        [actor.tenant, idOf(actor.tenant, "evidence/R-A1/3")],
      );
      expect(await state()).toEqual([null, "no_current_value", "source_unavailable"]);
    });
  });

  it("losing a source is written to the revocation journal", async () => {
    const actor = who("U-A1");
    const entries = () =>
      count(db.admin, "ops.revocation_journal where object_kind in ('connection', 'evidence', 'drive_binding')");
    const before = await entries();
    await asPrincipal(
      db.app,
      user("U-B1"),
      async () => {
        await db.app.query("update source.connection set state = 'expired'");
        await db.app.query("update source.evidence set availability = 'unverified'");
        await db.app.query("update source.drive_binding set knowledge_enabled = false");
      },
      "commit",
    );
    expect((await entries()) - before).toBe(3);
    expect(await count(db.admin, "source.connection where tenant_id = $1 and state = 'expired'", [actor.tenant])).toBe(
      0,
    );
  });

  it("nobody writes a version, a proposal or a log entry in the name of another person", async () => {
    const [actor, other] = [who("U-A1"), who("U-A2")];
    await asPrincipal(db.app, user("U-A1"), async () => {
      const version = `insert into life.event_version (tenant_id, event_id, version_no, title, state, change_key, actor, actor_kind)
        values ($1, $2, 90, 'x', 'proposed', 'event.created', $3, $4)`;
      const event = idOf(actor.tenant, "EVT-RENEWAL-2027");
      expect(await errorOf(db.app, version, [actor.tenant, event, other.account, "user"])).toBe("42501");
      expect(await errorOf(db.app, version, [actor.tenant, event, actor.account, "client"])).toBe("42501");
      expect(await errorOf(db.app, version, [actor.tenant, event, actor.account, "user"])).toBe("no error");
      const log = `insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at,
          business_date, zone, actor, provenance) values ($1, 'event', $2, 90, 'event.created', now(), now(), 'UTC', $3, 'user')`;
      expect(await errorOf(db.app, log, [actor.tenant, event, other.account])).toBe("42501");
      expect(await errorOf(db.app, log, [actor.tenant, event, actor.account])).toBe("no error");
    });
  });
});
