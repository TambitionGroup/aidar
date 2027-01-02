// PA-02: what rests on a source is ended by a role that can do nothing else (Data Design 04, aidar_closer, rules 1 to 5).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { beginClosing, newWorkspace } from "./closing.ts";
import { type Actor, idOf, put } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, connectClient, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("closer");
let a: Actor;
let b: Actor;
const AT = "2027-02-28T08:00:00-05:00";
type Who = [kind: string, verifier: Buffer, route: string];
const id = (name: string, actor = a) => idOf(actor.tenant, name);
const owner = (actor = a): Who => ["user", actor.session, "rest:sources"];

/** A workspace of its own with the sources of FX-SCOPE, a file with evidence and an open upload in the Inbox of GD1. */
async function workspace() {
  const actor = await newWorkspace(db.admin);
  await seedSources(db.admin, { "WS-A": actor, "WS-B": b }, AT);
  const [item, revision, evidence, upload] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const own = { tenant_id: actor.tenant, connection_id: id("SRC-A-GD1", actor) };
  await put(db.admin, "source.drive_item", {
    ...{ ...own, drive_item_id: item, drive_binding_id: id("SRC-A-GD1/Inbox", actor), drive_ref: "main" },
    ...{ native_item_ref: `file-${item}`, kind: "file", parent_ref: "SRC-A-GD1.Inbox", last_seen_at: AT },
  });
  await put(db.admin, "source.item_revision", {
    ...{ tenant_id: actor.tenant, item_revision_id: revision, drive_item_id: item, revision_no: 1 },
    ...{ revision_ref: "r1", name_label: "Receipt.pdf" },
  });
  await put(db.admin, "source.evidence", {
    ...{ ...own, evidence_id: evidence, kind: "item_revision", item_revision_id: revision, availability: "available" },
  });
  await put(db.admin, "source.upload", {
    ...{ tenant_id: actor.tenant, upload_id: upload, account_id: actor.account, mime_type: "application/pdf" },
    ...{ folder_binding_id: id("SRC-A-GD1/Inbox/personal", actor), size: 10, state: "open", key_no: 1 },
    ...{ encrypted_address: Buffer.from("address"), started_at: AT, expires_at: "2027-03-01T04:00:00-05:00" },
  });
  const one = async (sql: string, key: unknown) => Object.values((await db.admin.query(sql, [key])).rows[0])[0];
  return {
    actor,
    /** What is left of it: the evidence, the sight of the file, the upload with its address, the folder and its class. */
    left: async () => ({
      evidence: await one("select availability from source.evidence where evidence_id = $1", evidence),
      seen: await one("select last_seen_at is not null from source.drive_item where drive_item_id = $1", item),
      upload: await one(
        "select state || (encrypted_address is not null) from source.upload where upload_id = $1",
        upload,
      ),
      folder: await one(
        "select state from source.drive_binding where drive_binding_id = $1",
        id("SRC-A-GD1/Inbox", actor),
      ),
      other: await one(
        "select state from source.drive_binding where drive_binding_id = $1",
        id("SRC-A-GD2/Inbox", actor),
      ),
      inbox: await one(
        "select mode from source.coverage where connection_id = $1 and folder_class = 'drive_inbox'",
        own.connection_id,
      ),
    }),
  };
}
const WHOLE = {
  evidence: "available",
  seen: true,
  upload: "opentrue",
  folder: "active",
  other: "active",
  inbox: "slot",
};
const ENDED = { evidence: "revoked", seen: false, upload: "expiredfalse", folder: "removed", other: "active" };

beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, AT);
});

describe("every end, with an open upload", () => {
  it.each([
    ["the source is disconnected", "connection", "SRC-A-GD1", "disconnected", { ...ENDED, inbox: "not_connected" }],
    ["the source is removed", "connection", "SRC-A-GD1", "removed", { ...ENDED, inbox: "not_connected" }],
    ["the folder is removed", "drive_binding", "SRC-A-GD1/Inbox", "removed", { ...ENDED, upload: "opentrue" }],
    [
      "the folder is an Inbox no more",
      "folder_binding",
      "SRC-A-GD1/Inbox/personal",
      "removed",
      { upload: "expiredfalse" },
    ],
  ])("when %s", async (_what, table, key, state, left) => {
    const made = await workspace();
    expect(await made.left()).toEqual(WHOLE);
    await asPrincipal(
      db.app,
      owner(made.actor),
      () => db.app.query(`update source.${table} set state = $2 where ${table}_id = $1`, [id(key, made.actor), state]),
      "commit",
    );
    expect(await made.left()).toMatchObject(left);
  });

  it("when the workspace closes: the upload ends at once, and the sources go with the rows", async () => {
    const made = await workspace();
    const closing = await beginClosing(db.admin, made.actor, { state: "requested" });
    const begun = () => db.app.query("select access.begin_closure() as begun").then(({ rows }) => rows[0].begun);
    expect(await asPrincipal(db.app, ["job", closing.lease, "job:closure"], begun, "commit", [])).toBe(true);
    expect(await made.left()).toEqual({ ...WHOLE, upload: "expiredfalse" });
  });
});

describe("who may end what rests on a source", () => {
  const calls = [
    "select source.withdraw(access.ctx_tenant(), $1)",
    "select source.end_folders(access.ctx_tenant(), $1)",
    "select source.count_evidence($1, '{available}')",
  ];
  const answers = (who: Who, connection = id("SRC-A-GD1"), allowed?: Buffer[]) =>
    asPrincipal(
      db.app,
      who,
      async () => {
        const all: string[] = [];
        for (const sql of calls) all.push(await errorOf(db.app, sql, [connection]));
        return [...new Set(all)];
      },
      "rollback",
      ...(allowed ? [allowed] : []),
    );

  it("its owner, the sweep of a folder and the closure", async () => {
    expect(await answers(owner())).toEqual(["no error"]);
    for (const kind of ["drive_sweep", "closure"]) {
      const other = await newWorkspace(db.admin);
      const { lease } = await beginClosing(db.admin, other, {
        kind,
        ...(kind === "closure" && { state: "requested" }),
      });
      const source = randomUUID();
      await put(db.admin, "source.connection", {
        ...{ tenant_id: other.tenant, connection_id: source, owner_account_id: other.account, kind: "drive" },
        ...{ provider: "google", account_alias: `Drive ${kind}`, state: "active" },
      });
      const who: Who = ["job", lease, `job:${kind}`];
      // The closure goes on for a person who is not on the access list any more.
      expect([kind, await answers(who, source, kind === "closure" ? [] : undefined)]).toEqual([kind, ["no error"]]);
    }
  });

  it("nobody else: another member, another workspace, a client, another job, and no context", async () => {
    const strange = id("SRC-A-GD1");
    await db.admin.query("update source.connection set owner_account_id = $2 where connection_id = $1", [
      ...[strange, (db.seed.actors["U-A2"] as Actor).account],
    ]);
    expect(await answers(owner())).toEqual(["42501"]);
    await db.admin.query("update source.connection set owner_account_id = $2 where connection_id = $1", [
      ...[strange, a.account],
    ]);
    expect(await answers(owner(b))).toEqual(["42501"]);
    const client = await connectClient(db.admin, a, ["aidar.source.read", "aidar.events.write"]);
    expect(await answers(["client", client, "mcp:start_run"])).toEqual(["42501"]);
    const { lease } = await beginClosing(db.admin, await newWorkspace(db.admin), { kind: "rebuild" });
    expect(await answers(["job", lease, "job:rebuild"])).toEqual(["42501"]);
    await db.app.query("begin");
    for (const sql of calls)
      expect(await errorOf(db.app, sql.replace("access.ctx_tenant()", `'${a.tenant}'`), [strange])).toBe("42501");
    await db.app.query("rollback");
  });

  it("a login that is not the application ends nothing by itself, as in a restore", async () => {
    const made = await workspace();
    await db.admin.query("update source.connection set state = 'removed' where connection_id = $1", [
      id("SRC-A-GD1", made.actor),
    ]);
    expect(await made.left()).toEqual(WHOLE);
  });
});

describe("what aidar_ctx keeps", () => {
  /** The functions of aidar_ctx and, with them, every function without a role of its own that they call. */
  const SOURCES = `with recursive f as (
      select p.oid, p.oid::regprocedure::text as name, p.prosrc from pg_proc p where p.prosecdef and p.proowner = 'aidar_ctx'::regrole
      union
      select p.oid, p.oid::regprocedure::text, p.prosrc from f join pg_proc p on not p.prosecdef and p.proowner in ('aidar_ctx'::regrole, 'aidar_ddl'::regrole)
        join pg_namespace n on n.oid = p.pronamespace and f.prosrc ~ ('\\m' || n.nspname || '\\.' || p.proname || '\\('))`;
  const TABLES = `select c.oid, n.nspname || '.' || c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname in ('source', 'life', 'knowledge', 'report', 'health', 'ops')`;

  it("is a right on each table that its functions name, and on no other", async () => {
    const { rows } = await db.admin.query(
      `${SOURCES}, t as (${TABLES}) select t.name, has_any_column_privilege('aidar_ctx', t.oid, 'SELECT, INSERT, UPDATE') as held,
         exists (select 1 from f where f.prosrc ~ ('\\m' || replace(t.name, '.', '\\.') || '\\M(?!\\()')) as named from t order by t.name`,
    );
    // A trigger of evidence reads whom its record concerns, as the role that writes the evidence. And the view of the open
    // changes reads which revision was approved.
    const unnamed = ["life.event", "life.proposal_decision"];
    expect(rows.filter(({ held, named }) => held !== named).map(({ name }) => name)).toEqual(unnamed);
    expect(rows.filter(({ held }) => held).length).toBeGreaterThan(10);
  });

  it("serves these functions and no other", async () => {
    const { rows } = await db.admin.query(
      `${SOURCES} select distinct name, (select array_agg(distinct m[1] order by m[1]) from regexp_matches(f.prosrc,
           '\\m((?:source|life|knowledge|health)\\.[a-z_]+|ops\\.(?:run|exception))\\M(?!\\()', 'g') m where to_regclass(m[1]) is not null) as tables
       from f order by 1`,
    );
    expect(
      Object.fromEntries(rows.filter((row) => row.tables).map((row) => [row.name.split("(")[0], row.tables])),
    ).toEqual({
      "access.coming_target": ["life.effect", "life.external_target"],
      "access.entry_is_hidden": ["life.external_target"],
      "access.event_is_named": [
        "knowledge.case_link",
        "life.obligation",
        "life.proposal",
        "source.meeting_revision",
        "source.source_event",
      ],
      "access.job_listed": ["source.connection", "source.drive_binding"],
      "access.pending_changes": [
        "life.effect",
        "life.effect_check",
        "life.external_target",
        "life.open_change",
        "life.proposal",
        "life.proposal_revision",
        "source.connection",
      ],
      "access.run_gaps": ["source.connection", "source.coverage"],
      "access.take_effect_report": ["life.effect", "life.effect_check", "life.external_target", "source.connection"],
      "ops.claim_jobs": ["source.folder_binding"],
      "ops.lease_sweep": ["source.connection", "source.drive_binding"],
      "ops.follow_job": ["ops.exception"],
      "source.answer_entry": ["source.filing", "source.folder_binding", "source.intake", "source.item_revision"],
      "source.classes_of": ["source.folder_binding"],
      "source.end_entries": ["source.intake", "source.item_revision"],
      "source.end_reading": ["source.intake", "source.item_revision"],
      "source.end_uploads": ["source.upload"],
      "source.enter_file": [
        "life.event_evidence",
        "source.connection",
        "source.drive_item",
        "source.evidence",
        "source.filing",
        "source.intake",
        "source.item_revision",
      ],
      "source.event_from_file": ["source.evidence", "source.intake", "source.item_revision"],
      "source.expire_uploads": ["source.upload"],
      "source.holds_lease": ["source.intake"],
      "source.is_filed": ["life.event_evidence", "source.evidence", "source.filing", "source.item_revision"],
      "source.knows_file": ["source.connection", "source.drive_item"],
      "source.lease_intake": ["source.intake", "source.item_revision"],
      "source.name_file": [
        "life.event_evidence",
        "source.connection",
        "source.drive_item",
        "source.evidence",
        "source.filing",
        "source.folder_binding",
        "source.intake",
        "source.item_revision",
      ],
      "source.named_question": ["source.connection", "source.drive_item", "source.intake", "source.item_revision"],
      "source.own_file": ["source.drive_item", "source.evidence", "source.intake", "source.item_revision"],
      "source.read_before": ["source.drive_item", "source.intake", "source.item_revision"],
      "source.register_beside": [
        "source.connection",
        "source.drive_item",
        "source.evidence",
        "source.folder_binding",
        "source.intake",
        "source.item_revision",
        "source.registered",
      ],
      "source.register_named": [
        "source.connection",
        "source.drive_item",
        "source.evidence",
        "source.intake",
        "source.item_revision",
      ],
      "source.renew_lease": ["source.intake"],
      "source.upload_address": ["source.upload"],
      "source.waits_since": ["source.connection", "source.drive_binding", "source.scan_checkpoint"],
    });
  });

  it("lets each of its functions run under every kind of context", async () => {
    const { rows } = await db.admin.query(
      `select p.oid::regproc::text as name, (select string_agg('null::' || format_type(t, null), ', ' order by n) from unnest(p.proargtypes) with ordinality x (t, n)) as args
       from pg_proc p where p.prosecdef and p.proowner = 'aidar_ctx'::regrole and p.prorettype <> 'trigger'::regtype
         and has_function_privilege('aidar_app', p.oid, 'EXECUTE') order by 1`,
    );
    expect(rows.length).toBeGreaterThan(30);
    const client = await connectClient(db.admin, a, ["aidar.source.read", "aidar.events.write"]);
    const { lease } = await beginClosing(db.admin, await newWorkspace(db.admin), { kind: "drive_sweep" });
    const contexts: Who[] = [
      owner(),
      ["client", client, "mcp:start_run"],
      ["job", lease, "job:drive_sweep"],
      ["job_service", db.seed.jobService, "service:claim_jobs"],
    ];
    const refused: string[] = [];
    for (const who of contexts)
      for (const { name, args } of rows)
        await asPrincipal(db.app, who, async () => {
          await db.app.query("savepoint one");
          await db.app.query(`select * from ${name}(${args ?? ""})`).catch((error: Error) => {
            if (/^permission denied for/.test(error.message)) refused.push(`${who[0]} ${name}: ${error.message}`);
          });
          await db.app.query("rollback to savepoint one");
        });
    expect(refused).toEqual([]);
  });
});
