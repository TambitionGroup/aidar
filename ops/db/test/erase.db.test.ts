// DD-04, Data Design 04, 06 and 14: what a closure deletes, in which order, and what stays.
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { beginClosing, type Closing, countRows, fillWorkspace, newWorkspace } from "./closing.ts";
import { Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { asPrincipal, useDatabase } from "./suite.ts";

const db = useDatabase("erase");
const who = (id: string) => db.seed.actors[id] as Actor;
type Part = { removed: number; state: string; left: boolean };

const erase = (closing: Closing, route = "job:closure") =>
  asPrincipal(
    db.app,
    ["job", closing.lease, route],
    async () => (await db.app.query("select access.erase_workspace() as part")).rows[0].part as Part,
    "commit",
  );
/** Calls until the closure is done, with a limit so that a test never runs on. */
async function eraseAll(closing: Closing, limit = 80): Promise<Part[]> {
  const parts: Part[] = [];
  while (parts.length < limit && parts.at(-1)?.state !== "done") parts.push(await erase(closing));
  return parts;
}
const one = async (text: string, values: unknown[] = []) => (await db.admin.query(text, values)).rows[0];
const STAYS = ["access.closure_request", "access.tenant", "ops.revocation_journal"];

describe("the register of what a closure deletes", () => {
  it("names every table: with the closure, or the reason why it stays", async () => {
    const { rows } = await db.admin.query(
      `select table_name::text as name, erase, exists (select 1 from pg_attribute a where a.attrelid = table_name
         and a.attname in ('tenant_id', 'space_id') and not a.attisdropped) as owned from ops.export_object order by 1`,
    );
    expect(rows.filter((row) => row.erase === "closure" && !row.owned)).toEqual([]);
    expect(rows.filter((row) => row.erase !== "closure" && row.erase.length < 15)).toEqual([]);
    expect(rows.filter((row) => row.erase !== "closure" && row.owned).map((row) => row.name)).toEqual(STAYS);
  });

  it("puts every table before the tables that it refers to, and a pair that refers to each other together", async () => {
    const { rows } = await db.admin.query(
      `select place, table_name::text as name, partner::text as partner from ops.erase_order() order by place, 2`,
    );
    const place = new Map<string, number>();
    for (const row of rows) for (const name of [row.name, row.partner]) if (name) place.set(name, row.place);
    const closure = await db.admin.query(
      "select table_name::text as name from ops.export_object where erase = 'closure'",
    );
    expect([...place.keys()].sort()).toEqual(closure.rows.map((row) => row.name).sort());
    expect(rows.filter((row) => row.partner).map((row) => `${row.name} ${row.partner}`)).toEqual([
      "health.diagnostic_reports health.report_revision",
      "source.drive_item source.item_revision",
    ]);
    const links = await db.admin.query(
      `select distinct conrelid::regclass::text as child, confrelid::regclass::text as parent from pg_constraint
       where contype = 'f' and conrelid <> confrelid`,
    );
    const wrong = links.rows.filter(({ child, parent }) => {
      const [a, b] = [place.get(child), place.get(parent)];
      const pair = rows.some(
        (row) => [row.name, row.partner].includes(child) && [row.name, row.partner].includes(parent),
      );
      return b !== undefined && !pair && (a === undefined || a >= b);
    });
    expect(wrong).toEqual([]);
  });
});

describe("a closure", () => {
  const [gone, other] = ["U-A1", "U-B1"];
  let closing: Closing;
  let before: Record<string, number>;
  let space: string;
  let kept: string;
  const digest = (tenant: string) => contentOf(db.admin, tenant);

  beforeAll(async () => {
    closing = await beginClosing(db.admin, who(gone));
    space = await fillWorkspace(db.admin, who(gone), closing.request);
    kept = await fillWorkspace(db.admin, who(other));
    before = await countRows(db.admin, who(gone).tenant);
  });

  it("begins with a row in every table that it empties", () => {
    const empty = Object.entries(before).filter(([name, n]) => n === 0 && !STAYS.includes(name));
    expect(empty).toEqual([]);
  });

  it("leaves no row of its workspace, keeps the account and the dates, and touches no other workspace", async () => {
    const others = await digest(who(other).tenant);
    const parts = await eraseAll(closing);
    expect(parts.at(-1)).toMatchObject({ state: "done", left: false });
    expect(parts.every((part) => part.removed <= 1000)).toBe(true);
    const after = await countRows(db.admin, who(gone).tenant);
    const left = Object.entries(after).filter(([, n]) => n > 0);
    expect(left.map(([name]) => name)).toEqual(STAYS.filter((name) => (before[name] ?? 0) > 0));
    expect(await digest(who(other).tenant)).toEqual(others);
    expect(await one("select state from access.closure_request where request_id = $1", [closing.request])).toEqual({
      state: "done",
    });
    expect(
      await one("select count(*)::int as n from access.account where account_id = $1", [who(gone).account]),
    ).toEqual({ n: 1 });
  });

  it("takes the family space that ended with it, and no other", async () => {
    const { rows } = await db.admin.query("select space_id from family.shared_space where space_id = any ($1)", [
      [space, kept],
    ]);
    expect(rows).toEqual([{ space_id: kept }]);
    const members = await db.admin.query("select distinct space_id from family.family_members");
    expect(members.rows).toEqual([{ space_id: kept }]);
  });

  it("leaves a tombstone for each exported row, so a restore knows that it was deleted", async () => {
    const row = await one(
      `select count(*)::int as n from ops.tombstone where table_name = 'life.event' and row_key ->> 'tenant_id' = $1`,
      [who(gone).tenant],
    );
    expect(row.n).toBe(before["life.event"]);
  });
});

describe("a large workspace", () => {
  let person: Actor;
  const actor = () => person;
  let closing: Closing;
  beforeAll(async () => {
    person = await newWorkspace(db.admin);
    closing = await beginClosing(db.admin, person);
  });
  const count = async (table: string) =>
    (await one(`select count(*)::int as n from ${table} where tenant_id = $1`, [actor().tenant])).n as number;

  it("deletes a file with all its revisions in one call, also more than 1,000", async () => {
    const rows = new Rows(db.admin, { tenant_id: actor().tenant, actor: actor().account });
    const first = await rows.make("source.item_revision");
    await db.admin.query(
      `insert into source.item_revision select (jsonb_populate_record(r, jsonb_build_object('item_revision_id', gen_random_uuid(),
         'revision_ref', 'sample-' || n, 'revision_no', n + 1000))).* from source.item_revision r, generate_series(1, 1500) n
       where r.tenant_id = $1 and r.item_revision_id = $2`,
      [actor().tenant, first.item_revision_id],
    );
    await db.admin.query("update source.drive_item set current_revision_id = $2 where tenant_id = $1", [
      actor().tenant,
      first.item_revision_id,
    ]);
    const parts: Part[] = [];
    while ((await count("source.drive_item")) > 0 && parts.length < 10) {
      parts.push(await erase(closing));
      expect([0, 1501]).toContain(await count("source.item_revision"));
    }
    expect(await count("source.item_revision")).toBe(0);
  });

  it("takes at most 1,000 rows in a call, a file and its revisions counted together", async () => {
    const fresh = await newWorkspace(db.admin);
    const begun = await beginClosing(db.admin, fresh);
    const rows = new Rows(db.admin, { tenant_id: fresh.tenant, actor: fresh.account });
    await rows.make("source.item_revision");
    const copy = (table: string, from: string, keys: string) =>
      db.admin.query(
        `insert into ${table} select (jsonb_populate_record(r, jsonb_build_object(${keys}))).* from ${table} r, ${from} where r.tenant_id = $1`,
        [fresh.tenant],
      );
    // 600 files with two revisions each: 1,800 rows, and the first 1,000 end inside a file.
    await copy(
      "source.drive_item",
      "generate_series(1, 600) n",
      `'drive_item_id', gen_random_uuid(), 'native_item_ref', 'file-' || n`,
    );
    await copy(
      "source.item_revision",
      "(select drive_item_id from source.drive_item where native_item_ref like 'file-%') f, generate_series(1, 2) n",
      `'item_revision_id', gen_random_uuid(), 'drive_item_id', f.drive_item_id, 'revision_ref', 'sample-' || n, 'revision_no', n`,
    );
    const parts = await eraseAll(begun);
    expect(parts.at(-1)?.state).toBe("done");
    expect(parts.reduce((sum, part) => sum + part.removed, 0)).toBeGreaterThan(1800);
    expect(parts.filter((part) => part.removed > 1000)).toEqual([]);
  });

  it("works through long chains and a ring of rows that refer to each other", async () => {
    const fresh = await newWorkspace(db.admin);
    const begun = await beginClosing(db.admin, fresh);
    const rows = new Rows(db.admin, { tenant_id: fresh.tenant, actor: fresh.account });
    const contact = await rows.make("life.contact");
    await db.admin.query(
      `insert into life.contact select (jsonb_populate_record(c, jsonb_build_object('contact_id', gen_random_uuid()))).*
       from life.contact c, generate_series(1, 2400) where c.contact_id = $1`,
      [contact.contact_id],
    );
    // 30 chains of 40 rows, 900 rows that were merged into one, and one ring of 60.
    // No write of Aidar makes a ring: a trigger refuses it. Rows from elsewhere could hold one.
    await db.admin.query("set session_replication_role = replica");
    await db.admin.query(
      `with n as (select contact_id, row_number() over (order by contact_id) - 1 as i from life.contact where tenant_id = $1)
       update life.contact c set merged_into = t.contact_id from n join n t on t.i = case
           when n.i < 1200 then case when n.i % 40 < 39 then n.i + 1 end
           when n.i < 2100 then 2200
           when n.i < 2160 then 2100 + (n.i - 2099) % 60 end
       where c.contact_id = n.contact_id and c.tenant_id = $1`,
      [fresh.tenant],
    );
    await db.admin.query("reset session_replication_role");
    const parts = await eraseAll(begun);
    expect(parts.at(-1)?.state).toBe("done");
    expect(parts.length).toBeLessThan(12);
    expect(parts.filter((part) => part.removed > 1000)).toEqual([]);
    expect((await one("select count(*)::int as n from life.contact where tenant_id = $1", [fresh.tenant])).n).toBe(0);
  });

  it("ends also when a ring is larger than one call", async () => {
    const fresh = await newWorkspace(db.admin);
    const begun = await beginClosing(db.admin, fresh);
    const rows = new Rows(db.admin, { tenant_id: fresh.tenant, actor: fresh.account });
    const contact = await rows.make("life.contact");
    await db.admin.query(
      `insert into life.contact select (jsonb_populate_record(c, jsonb_build_object('contact_id', gen_random_uuid()))).*
       from life.contact c, generate_series(1, 1200) where c.contact_id = $1`,
      [contact.contact_id],
    );
    await db.admin.query("set session_replication_role = replica");
    await db.admin.query(
      `with n as (select contact_id, row_number() over (order by contact_id) as i, count(*) over () as all_rows from life.contact where tenant_id = $1)
       update life.contact c set merged_into = t.contact_id from n join n t on t.i = n.i % n.all_rows + 1
       where c.contact_id = n.contact_id and c.tenant_id = $1`,
      [fresh.tenant],
    );
    await db.admin.query("reset session_replication_role");
    const parts = await eraseAll(begun, 8);
    expect(parts.at(-1)?.state).toBe("done");
  });
});

describe("who may delete", () => {
  it("does nothing unless the closure of this workspace is running", async () => {
    const actor = await newWorkspace(db.admin);
    const closing = await beginClosing(db.admin, actor, { state: "requested" });
    const before = await countRows(db.admin, actor.tenant);
    await expect(erase(closing)).rejects.toMatchObject({ code: "42501" });
    expect(await countRows(db.admin, actor.tenant)).toEqual(before);
  });

  it("refuses a person, and every job but the one of the closure, also while the closure is running", async () => {
    const actor = await newWorkspace(db.admin);
    const sweep = await beginClosing(db.admin, actor, { kind: "drive_sweep" });
    const before = await countRows(db.admin, actor.tenant);
    await expect(erase(sweep, "job:drive_sweep")).rejects.toMatchObject({ code: "42501" });
    const person = ["user", actor.session, "job:closure"] as [string, Buffer, string];
    await expect(
      asPrincipal(db.app, person, () => db.app.query("select access.erase_workspace()"), "commit"),
    ).rejects.toMatchObject({ code: "42501" });
    expect(await countRows(db.admin, actor.tenant)).toEqual(before);
  });

  it("keeps its job until the last writes from before the closure can have ended", async () => {
    const actor = await newWorkspace(db.admin);
    const closing = await beginClosing(db.admin, actor, { begun: "9 minutes" });
    const part = await erase(closing);
    expect(part).toMatchObject({ state: "running", left: false });
    expect(await one("select state from ops.job where job_id = $1", [closing.job])).toEqual({ state: "leased" });
    expect(await one("select state from access.closure_request where request_id = $1", [closing.request])).toEqual({
      state: "running",
    });
  });

  it("gives the runtime role no other way to the rights of the eraser", async () => {
    await expect(db.app.query("set role aidar_eraser")).rejects.toMatchObject({ code: "42501" });
    const session = ["user", who("U-B1").session, "rest:home"] as [string, Buffer, string];
    await expect(
      asPrincipal(db.app, session, () => db.app.query("select access.erase_workspace()")),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      asPrincipal(db.app, session, () => db.app.query("select * from ops.erase_part('life.event', null, null, 10)")),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

async function contentOf(client: pg.Client, tenant: string): Promise<Record<string, string>> {
  const names = Object.keys(await countRows(client, tenant));
  const result: Record<string, string> = {};
  for (const name of names) {
    const { rows } = await client.query(
      `select md5(coalesce(string_agg(to_jsonb(t)::text, '|' order by to_jsonb(t)::text), '')) as digest
       from ${name} t where tenant_id = $1`,
      [tenant],
    );
    result[name] = rows[0].digest;
  }
  return result;
}
