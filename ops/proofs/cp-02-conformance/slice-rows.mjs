// The rows of an upgrade. "add" writes the project's own synthetic slice (FX-TENANTS, FX-FIRST-SLICE) with the old version
// and keeps a copy of every row. "compare" reads all of them again after the new migrations. Only on a temporary branch.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const pg = createRequire(join(process.cwd(), "package.json"))("pg");
const load = (path) => import(pathToFileURL(join(process.cwd(), path)).href);
// Registers that describe the version itself. Every migration may change them.
const REGISTERS = ["ops.schema_migration", "ops.export_object"];
// The values that a migration changes on purpose. `was` is the old value of a row that changes, empty if it is not named.
// `since` is the column that the migration brings along: with it in the old rows already, nothing changes any more.
// 0034 gives a start to each connected mail and calendar source. 0045 says of a verified entry who vouches for it.
// 0056 lets an open item of a case, and a second one of an event, no longer name the event. 0060 counts the days of a reminder.
const FILLED = {
  "source.coverage": {
    column: "slots_from",
    value: (row, before) => {
      const source = before["source.connection"].find(
        (x) => x.tenant_id === row.tenant_id && x.connection_id === row.connection_id,
      );
      return row.mode !== "not_connected" && ["mail", "calendar"].includes(source?.kind) ? source.state_since : null;
    },
  },
  "report.daily_log": {
    column: "certainty",
    was: "verified",
    value: (row) => (row.provenance === "user" ? "stated" : "evidenced"),
  },
  "life.obligation": { column: "event_id", since: "case_id", value: (row, before) => eventOf(row, before) },
  "life.reminder": { column: "lead_days", since: "for_date", value: (row, before) => leadOf(row, before) },
};
const OPEN = ["open", "waiting", "pending_approval"];
const same = (row, other, ...columns) => ["tenant_id", ...columns].every((name) => row[name] === other[name]);

function eventOf(row, before) {
  const isCase = (one) => before["life.event"].some((e) => same(e, one, "event_id") && e.kind === "case");
  if (row.event_id === null || isCase(row)) return null;
  const order = (x) => [new Date(x.created_at).toISOString(), x.obligation_id].join();
  const open = before["life.obligation"]
    .filter((x) => same(x, row, "event_id") && OPEN.includes(x.state))
    .sort((a, b) => (order(a) < order(b) ? -1 : 1));
  return open.findIndex((x) => x.obligation_id === row.obligation_id) > 0 ? null : row.event_id;
}

/** The day of a reminder and the day it is about, both in the zone of the workspace. */
function daysOf(row, before) {
  const { zone } = before["access.tenant"].find((t) => same(t, row));
  const local = (at) => at && new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(at));
  const item = before["life.obligation"].find((o) => same(o, row, "obligation_id"));
  const event = before["life.event"].find((e) => same(e, row, "event_id"));
  const version = before["life.event_version"].find(
    (v) => event && same(v, event, "event_id") && v.version_no === event.row_version,
  );
  const due = item ? (item.due_on ?? local(item.due_at)) : (version?.due_on ?? local(version?.starts_at));
  return { day: row.remind_on ?? local(row.remind_at), due: due ?? null };
}
function leadOf(row, before) {
  const { day, due } = daysOf(row, before);
  const key = (r) => JSON.stringify([r.obligation_id, r.event_id, daysOf(r, before)]);
  const order = (r) => [r.state, r.reminder_id].join();
  const first = before["life.reminder"]
    .filter((r) => same(r, row) && key(r) === key(row))
    .sort((a, b) => (order(a) < order(b) ? -1 : 1))[0];
  if (due === null || first.reminder_id !== row.reminder_id) return row.lead_days;
  return due >= day ? (Date.parse(due) - Date.parse(day)) / 86_400_000 : null;
}

/** An item that lost its event names it as its case or as the event it stands beside. */
const lostItems = (before, after) =>
  before["life.obligation"].filter((row) => {
    const now = after["life.obligation"].find((x) => same(x, row, "obligation_id"));
    return row.event_id !== (now?.event_id ?? now?.case_id ?? now?.beside_event_id ?? null);
  }).length;

// The rows that a migration adds on purpose: 0044 gives each active workspace the job that builds its projections.
const ADDED = { "ops.job": { kind: "rebuild", each: "access.tenant" } };
// A route that a migration opens for writing: 0066 the one that takes a file out of the Inbox.
const ROUTES = ["mcp:claim_intake"];

/** The owner of the tables sees no row under forced row security, so it is lifted inside this transaction only. */
async function lift(c) {
  await c.query("begin; set local role aidar_ddl");
  const { rows } = await c.query(
    `select format('%I.%I', n.nspname, r.relname) as name, r.relforcerowsecurity as forced
     from pg_class r join pg_namespace n on n.oid = r.relnamespace
     where r.relkind = 'r' and r.relowner = 'aidar_ddl'::regrole and n.nspname <> 'conformance' order by 1`,
  );
  const forced = rows.filter((t) => t.forced).map((t) => t.name);
  for (const name of forced) await c.query(`alter table ${name} no force row level security`);
  return { tables: rows.map((t) => t.name).filter((name) => !REGISTERS.includes(name)), forced };
}

/** Since 0031 a trigger of the folders calls a function that only aidar_app may run. The seed gets it inside its transaction only. */
async function mayWithdraw(c, yes) {
  // aidar_ctx owns it, and aidar_closer since 0059.
  const { rows } = await c.query(
    "select pg_get_userbyid(proowner) as owner from pg_proc where oid = to_regprocedure('source.withdraw(uuid,uuid)')",
  );
  if (rows.length === 0) return;
  const change = yes
    ? "grant execute on function source.withdraw(uuid, uuid) to"
    : "revoke execute on function source.withdraw(uuid, uuid) from";
  await c.query(`set local role ${rows[0].owner}; ${change} aidar_ddl; set local role aidar_ddl`);
}

async function contents(c, tables) {
  const all = {};
  for (const name of tables)
    all[name] = (await c.query(`select to_jsonb(t) - 'row_xid' as row from ${name} t`)).rows.map((r) => r.row);
  return all;
}
const sizes = (all) => {
  const filled = Object.values(all).filter((rows) => rows.length > 0);
  return `${filled.reduce((n, rows) => n + rows.length, 0)} rows in ${filled.length} tables`;
};
/** One text for a row with the columns of the old version, whatever their order. */
const textOf = (row, columns) => JSON.stringify(columns.map((name) => (name in row ? row[name] : "column is gone")));

async function add(c, file) {
  const { seedTenants } = await load("ops/db/test/seed.ts");
  const seeds = await load("ops/db/test/slice-seed.ts");
  const { seedHome0412, seedSlice } = seeds;
  // A version before PA-02 has no seed of the briefs and rules, so there it comes from the new version.
  const { seedKept } = seeds.seedKept
    ? seeds
    : await import(pathToFileURL(join(process.env.CURRENT_DIR, "ops/db/test/slice-seed.ts")).href);
  const { seedAnswers, seedMeetings, seedReviewDay } = await load("ops/db/test/northwind-seed.ts");
  const { forced } = await lift(c);
  await mayWithdraw(c, true);
  const { actors } = await seedTenants(c);
  const owner = actors["U-A1"];
  const places = { "WS-A": owner, "WS-B": actors["U-B1"] };
  await seedSlice(c, places);
  await seedKept(c, owner);
  await seedHome0412(c, places);
  await seedReviewDay(c, owner);
  await seedMeetings(c, owner);
  await seedAnswers(c, owner);
  // 0033 computes a digest for each identity, and the seeds make none.
  for (const [name, actor] of Object.entries(actors))
    await c.query(
      "insert into access.identity (issuer, subject, account_id) values ('https://issuer.example', $1, $2)",
      [name, actor.account],
    );
  // 0025 adds columns to runs, and the seeds make none.
  await c.query(
    `insert into ops.run (tenant_id, owner_account_id, domain, kind, trigger, origin, zone, ended_at, status)
     values ($1, $2, 'mail', 'mail_slot', 'manual', 'synthetic', 'America/Toronto', now(), 'complete')`,
    [owner.tenant, owner.account],
  );
  await c.query("set constraints all immediate");
  await mayWithdraw(c, false);
  for (const name of forced) await c.query(`alter table ${name} force row level security`);
  await c.query("commit");
  const { tables } = await lift(c);
  const all = await contents(c, tables);
  await c.query("rollback");
  writeFileSync(file, JSON.stringify(all));
  return `${sizes(all)}: ${Object.keys(all)
    .filter((name) => all[name].length > 0)
    .join(", ")}`;
}

/** The digest that 0033 adds to each identity. It is a new column, so the comparison of the old ones does not see it. */
async function checkDigests(c) {
  const { rows } = await c.query(
    "select 1 from pg_attribute where attrelid = 'access.identity'::regclass and attname = 'digest' and not attisdropped",
  );
  if (rows.length === 0) return null;
  const counted = await c.query(
    `select count(*)::int as n,
       (count(*) filter (where digest is distinct from sha256(convert_to(issuer || chr(10) || subject, 'UTF8'))))::int as wrong
     from access.identity`,
  );
  const { n, wrong } = counted.rows[0];
  return { wrong: wrong > 0 || n === 0, text: `the new digest is right in ${n} identities` };
}

/** The rows as they should stand after the upgrade, when the new version holds the filled value at all. */
function expected(name, before, after, said) {
  const rule = FILLED[name];
  if (!rule) return before[name];
  const was = rule.was ?? null;
  const has = (rows) => rule.since in (rows?.[0] ?? {});
  if (rule.since && (has(before[name]) || !has(after[name]))) return before[name];
  const filled = before[name].map((row) =>
    rule.since || row[rule.column] === was ? { ...row, [rule.column]: rule.value(row, before) } : row,
  );
  const count = filled.filter((row, i) => row[rule.column] !== before[name][i][rule.column]).length;
  const left = (rows) => rows.filter((row) => row[rule.column] === was).length;
  if (count === 0 || (!rule.since && left(after[name] ?? []) === left(before[name]))) return before[name];
  said.push(`${name}.${rule.column} changed as intended in ${count} rows`);
  return filled;
}

/** The rows of a table without the intended new ones. They have to be one for each active row of the table that `each` names. */
function without(name, before, after, said) {
  if (name === "access.write_route") {
    const has = (route) => before[name].some((row) => row.route === route);
    const opened = after[name].map((row) => row.route).filter((route) => ROUTES.includes(route) && !has(route));
    if (opened.length > 0) said.push(`new rows in ${name} as intended: ${opened.join(", ")}`);
    return after[name].filter((row) => !opened.includes(row.route));
  }
  const rule = ADDED[name];
  const is = (row) => row.kind === rule?.kind;
  if (!rule || before[name].some(is) || !after[name].some(is)) return after[name] ?? [];
  const places = (rows) => rows.map((row) => row.tenant_id).sort();
  const added = places(after[name].filter(is));
  if (added.join() !== places(before[rule.each].filter((row) => row.state === "active")).join()) return after[name];
  said.push(`${added.length} new rows in ${name} of kind ${rule.kind}, one for each active ${rule.each} as intended`);
  return after[name].filter((row) => !is(row));
}

async function compare(c, file) {
  const before = JSON.parse(readFileSync(file, "utf8"));
  const said = [];
  const { tables } = await lift(c);
  const after = await contents(c, tables);
  const digests = await checkDigests(c);
  await c.query("rollback");
  if (digests) said.push(digests.text);
  for (const [name, old] of Object.entries(before)) {
    if (old.length === 0) continue;
    for (const column of Object.keys(after[name]?.[0] ?? {}).filter((x) => !(x in old[0]))) {
      const filled = after[name].filter((row) => row[column] !== null).length;
      said.push(`new column ${name}.${column} holds a value in ${filled} of ${after[name].length} rows`);
    }
  }
  const changed = Object.keys(before).filter((name) => {
    const old = expected(name, before, after, said);
    const kept = without(name, before, after, said);
    if (old.length !== kept.length) return true;
    const columns = Object.keys(old[0] ?? {});
    const now = kept.map((row) => textOf(row, columns)).sort();
    return old
      .map((row) => textOf(row, columns))
      .sort()
      .some((text, i) => text !== now[i]);
  });
  if (digests?.wrong) changed.push("access.identity.digest");
  if (lostItems(before, after) > 0) changed.push("life.obligation lost what it belongs to");
  if (changed.length > 0) process.exitCode = 1;
  return changed.length > 0 ? `changed: ${changed.join(", ")}` : [`${sizes(before)} are unchanged`, ...said].join("; ");
}

const c = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
try {
  await c.connect();
  console.log(await { add, compare }[process.argv[2]](c, process.argv[3]));
} catch (e) {
  console.log(`error ${e.code ?? ""} ${e.message}`);
  process.exitCode = 1;
} finally {
  await c.end().catch(() => {});
}
