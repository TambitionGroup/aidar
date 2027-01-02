// How many rows a sign-in has left, and nothing about whom. Runs as aidar_migrator. The transaction is always rolled back.
import { createRequire } from "node:module";
import { join } from "node:path";

const pg = createRequire(join(process.cwd(), "package.json"))("pg");
const TABLES = ["access.account", "access.identity", "access.tenant", "access.session", "ops.audit_event"];
// The tenant that Microsoft publishes for all personal accounts.
const PERSONAL = "https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0";

const c = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
try {
  await c.connect();
  await c.query("begin; set local lock_timeout = '3s'; set local role aidar_ddl");
  // The owner of the tables sees no row under forced row security.
  for (const name of TABLES) await c.query(`alter table ${name} no force row level security`);
  const { rows } = await c.query(
    `select (select count(*) from access.account)::int as accounts,
            (select count(*) from access.tenant)::int as workspaces,
            (select count(*) from access.identity where issuer = 'https://accounts.google.com')::int as google,
            (select count(*) from access.identity where issuer = $1)::int as microsoft_personal,
            (select count(*) from access.identity where issuer like 'https://login.microsoftonline.com/%' and issuer <> $1)::int
              as microsoft_organization,
            (select count(*) from access.session)::int as sessions,
            (select count(*) from access.session where revoked_at is null)::int as sessions_open`,
    [PERSONAL],
  );
  const audit = await c.query(
    `select action || ' ' || outcome || coalesce(' ' || reason_code, '') as name, count(*)::int as n
     from ops.audit_event group by 1 order by 1`,
  );
  const times = await c.query(
    `select to_char(a.occurred_at at time zone 'UTC', 'HH24:MI:SS') || ' ' || a.action || ' ' ||
            case when i.issuer = 'https://accounts.google.com' then 'google' else 'microsoft' end as line
     from ops.audit_event a join access.identity i on i.account_id = a.actor
     where a.action in ('sign_in', 'sign_out') order by a.occurred_at desc limit 12`,
  );
  const said = [...Object.entries(rows[0]), ...audit.rows.map((row) => [`audit ${row.name}`, row.n])];
  console.log(said.map(([name, n]) => `${name} ${n}`).join(", "));
  console.log(`UTC: ${times.rows.map((row) => row.line).join(", ")}`);
} catch (error) {
  console.log(`database error ${error.code ?? "without a code"}`);
  process.exitCode = 1;
} finally {
  await c.query("rollback").catch(() => {});
  await c.end().catch(() => {});
}
