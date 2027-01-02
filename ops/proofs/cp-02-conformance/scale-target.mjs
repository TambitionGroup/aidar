// What the scale case gets instead of the local stack: the logins of one temporary branch. Nothing here runs elsewhere.
// It also writes down how long each function of schema api took, seen from the runner, network included.
import { appendFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const pg = createRequire(join(process.cwd(), "package.json"))("pg");
const LOGINS = {
  postgres: process.env.SCALE_OWNER_URL, // for the seed: on Neon the project default owner bypasses row security
  aidar_app: process.env.SCALE_APP_URL,
};
export const connection = (user) => ({ connectionString: LOGINS[user] });

/** The same as in the module that this one replaces. Only cases that are left out use it. */
export async function withClient(config, work) {
  const client = new pg.Client(config);
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

const send = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  const name = typeof args[0] === "string" && /^select (api\.\w+)\(/.exec(args[0])?.[1];
  const answer = send.apply(this, args);
  if (!name) return answer;
  const start = performance.now();
  const note = (error) =>
    appendFileSync(
      process.env.SCALE_TIMES,
      `${name} ${Math.round(performance.now() - start)} ${error?.code ?? "ok"}\n`,
    );
  answer.then(() => note(), note);
  return answer;
};

/** The pinnable clock, and the rights that a superuser of the local stack has by itself. */
export async function cloneDatabase() {
  const owner = new pg.Client(connection("postgres"));
  const migrator = new pg.Client({ connectionString: process.env.AIDAR_DB_URL });
  await owner.connect();
  await migrator.connect();
  try {
    const me = pg.escapeIdentifier((await owner.query("select current_user as me")).rows[0].me);
    await migrator.query("begin");
    await migrator.query(readFileSync(join(process.cwd(), "ops/db/test/clock.sql"), "utf8"));
    await migrator.query("set local role aidar_ddl");
    await migrator.query(
      `grant maintain on source.drive_item, source.item_revision, source.evidence, report.event_index to ${me}`,
    );
    // aidar_marker and aidar_closer own functions since 0057 and 0059.
    const owners = await migrator.query(
      `select distinct pg_get_userbyid(proowner) as role from pg_proc
       where proowner in (select oid from pg_roles where rolname in ('aidar_ddl', 'aidar_ctx', 'aidar_marker', 'aidar_closer'))`,
    );
    for (const { role } of owners.rows) {
      await migrator.query(`set local role ${role}`);
      // Triggers and column defaults call functions in the name of the one who writes.
      const { rows } = await migrator.query(
        "select oid::regprocedure::text as f from pg_proc where proowner = current_user::regrole and prokind = 'f'",
      );
      for (const { f } of rows) await migrator.query(`grant execute on function ${f} to ${me}`);
    }
    await migrator.query("commit");
  } finally {
    await owner.end();
    await migrator.end();
  }
  return "the temporary branch";
}
export const dropDatabase = async () => {}; // the branch expires by itself
