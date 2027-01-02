// Data Design 04 rules 6 to 8 and section 17: the fail-closed bootstrap.
// Roles belong to a cluster, so these tests use the second container and clean it before each case.
import { beforeEach, describe, expect, it } from "vitest";
import { addEraser, addMarkerCloser, bootstrap } from "../src/bootstrap.ts";
import { connection, withClient } from "../src/connect.ts";
import { findViolations } from "../src/deployment-check.ts";
import { migrate } from "../src/migrate.ts";
import { createPlatformDatabase, dropDatabase } from "../src/test-stack.ts";

const DATABASE = "aidar"; // the platform names its administrator after it: aidar_owner
const admin = <T>(work: Parameters<typeof withClient<T>>[1]) =>
  withClient(connection("postgres", DATABASE, "bootstrap"), work);
const owner = <T>(work: Parameters<typeof withClient<T>>[1]) =>
  withClient(connection("aidar_owner", DATABASE, "bootstrap"), work);

const designRoles = async () =>
  admin(async (client) => {
    const { rows } = await client.query(
      `select rolname from pg_roles where rolname like 'aidar\\_%' and rolname <> 'aidar_owner' order by 1`,
    );
    return rows.map((row) => row.rolname);
  });
const aidarSchemas = async () =>
  admin(async (client) => {
    const { rows } = await client.query("select nspname from pg_namespace where nspname in ('ops', 'access', 'api')");
    return rows.map((row) => row.nspname);
  });

beforeEach(async () => {
  await dropDatabase(DATABASE, "bootstrap");
  await withClient(connection("postgres", "postgres", "bootstrap"), async (client) => {
    const { rows } = await client.query(
      `select rolname from pg_roles where rolname like 'aidar\\_%' or rolname in ('stranger', 'between_role')
       order by rolname = 'aidar_owner'`,
    );
    for (const { rolname } of rows) await client.query(`drop role ${rolname}`);
    await client.query("drop role if exists neon_superuser");
  });
  await createPlatformDatabase(DATABASE, "bootstrap");
});

describe("bootstrap", () => {
  it("creates the nine design roles, and the platform owner named after the database owns no Aidar object", async () => {
    await owner(bootstrap);
    expect(await designRoles()).toEqual([
      "aidar_app",
      "aidar_census",
      "aidar_closer",
      "aidar_ctx",
      "aidar_ddl",
      "aidar_eraser",
      "aidar_export",
      "aidar_marker",
      "aidar_migrator",
    ]);
    await withClient(connection("aidar_migrator", DATABASE, "bootstrap"), (client) => migrate(client));
    const owned = await admin(async (client) => {
      const { rows } = await client.query(
        `select n.nspname from pg_namespace n where n.nspname <> 'ext' and pg_get_userbyid(n.nspowner) = 'aidar_owner'
         union all
         select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname <> 'ext' and pg_get_userbyid(c.relowner) = 'aidar_owner'
         union all
         select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname <> 'ext' and pg_get_userbyid(p.proowner) = 'aidar_owner'`,
      );
      return rows;
    });
    expect(owned).toEqual([]);
  });

  it("lets only the migrator act as the six roles without login, and nobody act as a login role", async () => {
    await owner(bootstrap);
    const { rows } = await admin((client) =>
      client.query(
        `select r.rolname as holder, d.rolname as role from pg_roles r, pg_roles d
         where not r.rolsuper and r.oid <> d.oid and d.rolname like 'aidar\\_%' and pg_has_role(r.oid, d.oid, 'SET')
         order by 1, 2`,
      ),
    );
    expect(rows).toEqual([
      { holder: "aidar_migrator", role: "aidar_census" },
      { holder: "aidar_migrator", role: "aidar_closer" },
      { holder: "aidar_migrator", role: "aidar_ctx" },
      { holder: "aidar_migrator", role: "aidar_ddl" },
      { holder: "aidar_migrator", role: "aidar_eraser" },
      { holder: "aidar_migrator", role: "aidar_marker" },
    ]);
  });

  it("changes nothing when it runs again on a matching database", async () => {
    await owner(bootstrap);
    await owner(bootstrap);
    expect(await admin((client) => findViolations(client, "bootstrap"))).toEqual([]);
  });

  it("changes nothing when it runs again after every migration, as in an upgrade", async () => {
    await owner(bootstrap);
    await withClient(connection("aidar_migrator", DATABASE, "bootstrap"), (client) => migrate(client));
    await owner(bootstrap);
    expect(await admin((client) => findViolations(client, "bootstrap"))).toEqual([]);
  });

  it.each([
    ["bypasses row security", "create role aidar_ddl nologin bypassrls"],
    ["can log in", "create role aidar_ctx login"],
    ["is a superuser", "create role aidar_census nologin superuser"],
    ["can create roles", "create role aidar_ddl nologin createrole"],
    ["deletes rows and can log in", "create role aidar_eraser login"],
    ["inherits where it must not", "create role aidar_app login inherit"],
    ["belongs to the platform administrators", "create role aidar_app login noinherit in role neon_superuser"],
    [
      "belongs to a role that reads everything, through another role",
      "create role between_role in role pg_read_all_data; create role aidar_export login noinherit in role between_role",
    ],
    [
      "can be assumed by a login role",
      "create role stranger login; create role aidar_ddl nologin; grant aidar_ddl to stranger",
    ],
    [
      "carries a setting of its own",
      "create role aidar_app login noinherit; alter role aidar_app set search_path = evil",
    ],
    ["is the loader and can log in", "create role aidar_loader login"],
  ])("aborts and creates nothing when a design role already exists and %s", async (_case, statement) => {
    await withClient(connection("postgres", "postgres", "bootstrap"), async (client) => {
      await client.query(statement);
    });
    const before = await designRoles();
    await expect(owner(bootstrap)).rejects.toThrow(/bootstrap refused/);
    expect(await designRoles()).toEqual(before);
    expect(await aidarSchemas()).toEqual([]);
  });

  it("aborts when schema ops already belongs to somebody else", async () => {
    await owner((client) => client.query("create schema ops"));
    await expect(owner(bootstrap)).rejects.toThrow();
    expect(await designRoles()).toEqual([]);
  });

  it("aborts when schema ext holds an object that is not part of an extension", async () => {
    await owner((client) => client.query("create function ext.hmac(text) returns text language sql as 'select $1'"));
    await expect(owner(bootstrap)).rejects.toThrow(/extension-schema/);
    expect(await designRoles()).toEqual([]);
  });

  it("refuses to run as a design role", async () => {
    await owner(bootstrap);
    await expect(withClient(connection("aidar_migrator", DATABASE, "bootstrap"), bootstrap)).rejects.toThrow(
      /project default owner/,
    );
  });
});

// A role that comes later has a change set of its own (Data Design 04 rule 7). The database of a former version is one that
// has the other roles and not these.
describe.each([
  ["DD-04", addEraser, ["aidar_eraser", "aidar_marker", "aidar_closer"]],
  ["PA-02", addMarkerCloser, ["aidar_marker", "aidar_closer"]],
] as const)("the change set of step %s", (_step, changeSet, later) => {
  const formerVersion = async () => {
    await owner(bootstrap);
    await admin((client) => client.query(`drop role ${later.join(", ")}`));
  };

  it("gives a database of the former version the later roles, and the bootstrap then finds nothing to do", async () => {
    await formerVersion();
    await expect(owner(bootstrap)).rejects.toThrow(/aidar_migrator does not hold exactly SET/);
    await owner(changeSet);
    expect(await designRoles()).toEqual(expect.arrayContaining([...later]));
    await owner(bootstrap);
    expect(await admin((client) => findViolations(client, "bootstrap"))).toEqual([]);
  });

  it("changes nothing when it runs again", async () => {
    await owner(bootstrap);
    await owner(changeSet);
    expect(await admin((client) => findViolations(client, "bootstrap"))).toEqual([]);
  });

  it.each([
    ["a former role has changed", "alter role aidar_ctx login"],
    ["a former role is missing", "drop role aidar_census"],
    ["somebody else may act as a former role", "create role stranger login; grant aidar_ctx to stranger"],
    ["a later role is there with other attributes", "create role aidar_closer login"],
    ["a later role is there and nobody may act as it", "create role aidar_marker nologin"],
  ])("refuses and creates nothing when %s", async (_case, statement) => {
    await formerVersion();
    await admin((client) => client.query(statement));
    const before = await designRoles();
    await expect(owner(changeSet)).rejects.toThrow(/change set refused/);
    expect(await designRoles()).toEqual(before);
  });

  it("refuses to run as a design role", async () => {
    await formerVersion();
    await expect(withClient(connection("aidar_migrator", DATABASE, "bootstrap"), changeSet)).rejects.toThrow(
      /project default owner/,
    );
  });
});

it("refuses the change set of step PA-02 for a database that has no aidar_eraser", async () => {
  await owner(bootstrap);
  await admin((client) => client.query("drop role aidar_eraser, aidar_marker, aidar_closer"));
  await expect(owner(addMarkerCloser)).rejects.toThrow(/aidar_eraser does not exist/);
});
