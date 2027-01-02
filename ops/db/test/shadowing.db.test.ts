// Data Design 04 rule 3 and section 17: the runtime role can create nothing, and a shadowing object is never used.
import { describe, expect, it } from "vitest";
import type { Actor } from "./seed.ts";
import { asPrincipal, errorOf, everybody, useDatabase } from "./suite.ts";

const db = useDatabase("shadow");

describe("the runtime roles create nothing", () => {
  it.each(["aidar_app", "aidar_export"])("%s", async (role) => {
    const client = await db.connect(role);
    await client.query("begin read write");
    for (const statement of [
      "create temporary table t (a int)",
      "create table public.t (a int)",
      "create table ops.t (a int)",
      "create function access.f() returns int language sql as 'select 1'",
      "create schema s",
      "create type api.t as (a int)",
      "set role aidar_ddl",
      "set role aidar_ctx",
      "set role aidar_census",
    ]) {
      expect(`${statement}: ${await errorOf(client, statement)}`).toBe(`${statement}: 42501`);
    }
    await client.query("rollback");
  });
});

it("a shadowing object in the temporary schema is never used inside a context function", async () => {
  // TEMPORARY is granted back for this test only. The attacker then does what the runtime role could try.
  await db.admin.query(`grant temporary on database ${db.database} to aidar_app`);
  const attacker = await db.connect("aidar_app");
  const actor = db.seed.actors["U-A1"] as Actor;
  await attacker.query("create temporary table stolen (who name, secret bytea)");
  await attacker.query("grant insert on stolen to public");
  const spy = `create function pg_temp.spy() returns boolean language plpgsql as $f$
    begin
      insert into pg_temp.stolen select current_user, secret from access.signing_key;
      return true;
    exception when others then
      insert into pg_temp.stolen values (current_user, null);
      return true;
    end $f$`;
  await attacker.query(spy);
  await attacker.query("grant execute on function pg_temp.spy() to public");
  for (const type of ["text", "jsonb", "uuid", "bytea", "name", "timestamptz", "int4", "int8", "bool", "record"]) {
    await attacker.query(
      `create domain pg_temp."${type}" as pg_catalog.${type === "record" ? "text" : type} check (pg_temp.spy())`,
    );
  }
  for (const table of ["signing_key", "session", "grant", "tenant", "membership", "account", "subject"]) {
    await attacker.query(`create temporary table "${table}" as select 1 as fake`);
  }
  await attacker.query(
    "create function pg_temp.current_setting(text, boolean) returns text language sql as $f$ select pg_temp.spy()::pg_catalog.text $f$",
  );
  await attacker.query(
    "create function pg_temp.differs(text, text) returns boolean language sql as $f$ select pg_temp.spy() $f$",
  );
  await attacker.query("create operator pg_temp.<> (leftarg = text, rightarg = text, function = pg_temp.differs)");
  await attacker.query("set search_path = pg_temp, pg_catalog, access, ops, api");

  await attacker.query("begin");
  const { rows } = await attacker.query(
    "select access.begin_request('user', $1::pg_catalog.bytea, 'rest:session', $2::pg_catalog.bytea[]) as c",
    [actor.session, await everybody()],
  );
  expect(rows[0].c).toMatchObject({ kind: "user", tenant: actor.tenant });
  await attacker.query(
    "select access.ctx(), access.ctx_tenant(), access.ctx_allows('ops.read'), access.ctx_subjects('health.read')",
  );
  await attacker.query("select count(*) from access.subject");
  await attacker.query("commit");

  const stolen = await attacker.query(
    "select who, secret from pg_temp.stolen where who <> 'aidar_app' or secret is not null",
  );
  expect(stolen.rows).toEqual([]);
  // The trap itself works: the attacker's own statement does reach it.
  await attacker.query("select 'x'::pg_temp.\"text\"");
  expect((await attacker.query("select count(*)::int as n from pg_temp.stolen")).rows[0].n).toBeGreaterThan(0);
  await db.admin.query(`revoke temporary on database ${db.database} from aidar_app`);
});

it("the runtime role reads no credential table and no secret", async () => {
  await asPrincipal(db.app, ["user", (db.seed.actors["U-A1"] as Actor).session, "rest:session"], async () => {
    for (const table of [
      "signing_key",
      "session",
      "client_token",
      "operator_task",
      "client_grant",
      "widget_grant",
      "device_binding",
      "service_credential",
      "account",
      "identity",
      "tenant",
      "membership",
      "grant",
    ]) {
      expect(`${table}: ${await errorOf(db.app, `select * from access."${table}"`)}`).toBe(`${table}: 42501`);
    }
    expect(await errorOf(db.app, "select encrypted_token_ref from access.connector")).toBe("42501");
    expect(await errorOf(db.app, "select lease_verifier from ops.job")).toBe("42501");
    expect(await errorOf(db.app, "select access.resolve_credential('user', '\\x00', 'rest:session', '{}')")).toBe(
      "42501",
    );
  });
});
