// Rows of AI clients for the upgrade from d0685fc: migrations 0018 and 0019 rewrite them, and the conformance suite writes none.
// "add" runs with the old version, "look" after the migrations. Synthetic values only, on a temporary branch.
import { createRequire } from "node:module";
import { join } from "node:path";

const pg = createRequire(join(process.cwd(), "package.json"))("pg");

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ACCOUNT, TENANT, PERSON] = [id(1), id(2), id(3)];
// name, scopes, people, where the code went, an access token exists, the function it writes
const CLIENTS = [
  [
    id(11),
    "keeps",
    ["aidar.context", "aidar.health.read"],
    [PERSON],
    "https://client.example/callback",
    true,
    "mail_event",
  ],
  [
    id(12),
    "breaks a rule",
    ["aidar.context", "aidar.health.read"],
    [],
    "https://other.example/callback",
    true,
    "mail_slot",
  ],
  [id(13), "this device", ["aidar.context"], [], "http://localhost:4000/callback", false, "morning_brief"],
];
const EXPECTED = [
  "keeps|active|{aidar.context,aidar.health.read}|registered|https://client.example|false|1 to read, 0 to write|connected|writes mail_event",
  "breaks a rule|ended|{aidar.context}|registered|https://other.example|false|0 to read, 0 to write|connected|writes nothing",
  "this device|active|{aidar.context}|registered|https://localhost:4000|true|0 to read, 0 to write|not connected|writes morning_brief",
];

// The suite of the old version left rows of its own. Both steps say how many, and nothing runs between them but the migrations.
const memberships = async (c) => (await c.query("select count(*)::int as n from access.membership")).rows[0].n;

async function add(c) {
  await c.query("insert into access.account (account_id) values ($1)", [ACCOUNT]);
  await c.query(
    "insert into access.tenant (tenant_id, owner_account_id, zone, locale, currency) values ($1, $2, 'America/Toronto', 'en-CA', 'CAD')",
    [TENANT, ACCOUNT],
  );
  await c.query("insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'owner')", [
    TENANT,
    ACCOUNT,
  ]);
  for (const [grant, name, scopes, people, redirect, connected, fn] of CLIENTS) {
    await c.query(
      `insert into access.client_grant (tenant_id, client_grant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
       values ($1, $2, $3, $4, $4, $5, $6)`,
      [TENANT, grant, ACCOUNT, name, scopes, people],
    );
    const token = `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, redirect_uri, code_challenge, expires_at)
       values ($1, $2, $3, sha256(convert_to($4, 'UTF8')), 'https://aidar.example/mcp', 1, $5, $6, now() + interval '1 hour')`;
    await c.query(token, [TENANT, grant, "code", `${name} code`, redirect, "synthetic"]);
    if (connected) await c.query(token, [TENANT, grant, "access", `${name} access`, null, null]);
    await c.query("insert into access.writer_role (tenant_id, role, client_grant_id) values ($1, $2, $3)", [
      TENANT,
      fn,
      grant,
    ]);
  }
  return `${CLIENTS.length} clients with their tokens and functions added, ${await memberships(c)} memberships in all`;
}

async function look(c) {
  const { rows } = await c.query(
    `select concat_ws('|', g.client_name, case when g.revoked_at is null then 'active' else 'ended' end, g.scopes::text, g.identified_by,
       g.client_address, g.only_this_device::text,
       cardinality(g.health_read_subject_ids) || ' to read, ' || cardinality(g.health_write_subject_ids) || ' to write',
       case when g.connected_at is null then 'not connected' else 'connected' end,
       'writes ' || coalesce((select string_agg(w.function, ',') from access.writer_role w
                              where w.tenant_id = g.tenant_id and w.account_id = g.account_id and w.client_grant_id = g.client_grant_id), 'nothing')) as line
     from access.client_grant g where g.tenant_id = $1 order by g.client_grant_id`,
    [TENANT],
  );
  const { rows: count } = await c.query(
    `select (select count(*) from access.client_token where tenant_id = $1)::int as tokens,
       (select count(*) from access.writer_role where tenant_id = $1 and account_id = $2)::int as functions`,
    [TENANT, ACCOUNT],
  );
  const wrong = EXPECTED.filter((line, i) => rows[i]?.line !== line);
  if (rows.length !== EXPECTED.length || wrong.length || count[0].tokens !== 5 || count[0].functions !== 3) {
    process.exitCode = 1;
    return `not as expected: ${rows.map((r) => r.line).join(" ; ")} ; ${JSON.stringify(count[0])}`;
  }
  return `3 clients, 5 tokens and 3 functions as expected, ${await memberships(c)} memberships in all: ${rows.map((r) => r.line).join(" ; ")}`;
}

const c = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
try {
  await c.connect();
  await c.query("begin; set local role aidar_ctx");
  const said = await { add, look }[process.argv[2]](c);
  await c.query("commit");
  console.log(said);
} catch (e) {
  console.log(`database error ${e.code ?? "unknown"}: ${e.message}`);
  process.exitCode = 1;
} finally {
  await c.end().catch(() => {});
}
