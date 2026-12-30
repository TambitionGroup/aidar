// Data Design 05, "Write without read": health.write alone appends and never sees what is stored. Here the context, the
// routes and the row policies are tested on a small marked table. W-03 and OP-02 repeat it with the real functions.
import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, grantHealth, verifierOf } from "./seed.ts";
import { asPrincipal, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("writeonly");
const SCOPES = ["aidar.context", "aidar.events.write", "aidar.health.write"];
let owner: Actor;
let relative: Buffer;
let client: Buffer;
let subject: string;

const FUNCTION = "language plpgsql volatile set search_path = pg_catalog, api, pg_temp as";
beforeAll(async () => {
  owner = db.seed.actors["U-A1"] as Actor;
  const other = db.seed.actors["U-A2"] as Actor;
  subject = db.seed.subjects["S-A4"] as string;
  await db.admin.query(`
    begin; set local role aidar_ddl;
    create table life.probe (tenant_id uuid not null, probe_id uuid not null default gen_random_uuid(), row_version int not null,
      value text not null, health_subject_id uuid, row_xid xid8 not null, primary key (tenant_id, probe_id));
    select ops.register_table('life.probe', 'exported', p_restricting => '{health_subject_id}');
    select ops.add_root_policies('life.probe', 'life', true, false);
    grant select, insert on life.probe to aidar_app;
    create function api.probe_read(p_args jsonb) returns jsonb ${FUNCTION} $$ begin
      perform access.require_route('mcp:get_event', 'rest:getEvent');
      return (select coalesce(jsonb_agg(value), '[]') from life.probe);
    end $$;
    create function api.probe_append(p_args jsonb) returns jsonb ${FUNCTION} $$
    declare v int; begin
      perform access.require_route('mcp:submit_event', 'rest:submitEvent');
      select coalesce(max(row_version), 0) + 1 into v from life.probe where health_subject_id = (p_args ->> 'subject')::uuid;
      insert into life.probe (tenant_id, row_version, value, health_subject_id)
        values (access.ctx_tenant(), v, p_args ->> 'value', (p_args ->> 'subject')::uuid);
      return jsonb_build_object('row_version', v);
    end $$;
    grant execute on function api.probe_read(jsonb), api.probe_append(jsonb) to aidar_app;
    commit`);

  // The holder of the workspace granted one client health.write for S-A4, and holds no read right for S-A4 herself.
  await grantHealth(db.admin, owner, owner, subject, "health.write");
  client = verifierOf(randomBytes(32));
  const grant = await db.admin.query(
    `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes, health_subject_ids)
     values ($1, $2, 'sim', 'Simulated client', $3, $4) returning client_grant_id`,
    [owner.tenant, owner.account, SCOPES, [subject]],
  );
  await db.admin.query(
    `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
     values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, now() + interval '1 hour')`,
    [owner.tenant, grant.rows[0].client_grant_id, client],
  );
  // A relative with an own account and the same single right.
  relative = verifierOf(randomBytes(32));
  await db.admin.query("insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'viewer')", [
    owner.tenant,
    other.account,
  ]);
  await grantHealth(db.admin, owner, other, subject, "health.write");
  await db.admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`,
    [owner.tenant, other.account, relative],
  );
});

const append = (value: string) =>
  db.app.query("select api.probe_append($1) as result", [JSON.stringify({ subject, value })]);
const read = () => db.app.query("select api.probe_read('{}') as result");

describe("a caller with health.write alone", () => {
  it.each([
    ["a client", () => ["client", client, "mcp:submit_event", "mcp:get_event"] as const],
    ["a relative", () => ["user", relative, "rest:submitEvent", "rest:getEvent"] as const],
  ])("%s finds the earlier row on a write route only, named in write_only", async (_name, caller) => {
    const [kind, verifier, write, readRoute] = caller();
    await asPrincipal(db.app, [kind, verifier, write], async (context) => {
      expect(context).toMatchObject({
        route: write,
        write_only: [subject],
        subjects: { "health.read": [subject], "health.write": [subject] },
      });
    });
    await asPrincipal(db.app, [kind, verifier, readRoute], async (context) => {
      expect(context).toMatchObject({ route: readRoute, subjects: { "health.read": [], "health.write": [subject] } });
      expect(context).not.toHaveProperty("write_only");
    });
  });

  it("appends the next version under a write route and reads nothing under a read route", async () => {
    await asPrincipal(
      db.app,
      ["client", client, "mcp:submit_event"],
      async () => {
        expect((await append("first")).rows[0].result).toEqual({ row_version: 1 });
        expect((await append("second")).rows[0].result).toEqual({ row_version: 2 });
      },
      "commit",
    );
    await asPrincipal(db.app, ["client", client, "mcp:get_event"], async () => {
      expect((await read()).rows[0].result).toEqual([]);
      expect((await db.app.query("select * from life.probe")).rows).toEqual([]);
    });
  });

  it("a function called under a route that it does not serve ends with a denial", async () => {
    await asPrincipal(db.app, ["client", client, "mcp:submit_event"], async () =>
      expect(await errorOf(db.app, "select api.probe_read('{}')")).toBe("42501"),
    );
    await asPrincipal(db.app, ["client", client, "mcp:get_event"], async () =>
      expect(await errorOf(db.app, "select api.probe_append($1)", [JSON.stringify({ subject, value: "x" })])).toBe(
        "42501",
      ),
    );
  });

  it("a changed route breaks the signature, so the function finds no context", async () => {
    await asPrincipal(db.app, ["client", client, "mcp:submit_event"], async () => {
      await db.app.query(
        "select set_config('aidar.ctx', replace(current_setting('aidar.ctx'), 'mcp:submit_event', 'mcp:get_event'), true)",
      );
      expect(await errorOf(db.app, "select api.probe_read('{}')")).toBe("AD001");
    });
  });

  it("finds the receipt of its own write under a read route, as long as it holds the right, and nobody else does", async () => {
    const receipts = (principal: readonly [string, Buffer, string]) =>
      asPrincipal(db.app, [...principal], async () =>
        (await db.app.query("select request_key from ops.receipt where health_subject_id = $1", [subject])).rows.map(
          (row) => row.request_key,
        ),
      );
    const keep = `insert into ops.receipt (tenant_id, principal_kind, principal_id, operation, request_key, fingerprint,
        outcome, result, health_subject_id)
      values (access.ctx_tenant(), access.ctx_kind(), access.ctx_principal(), 'submitEvent', $1, sha256('x'), 'committed',
        '{}', $2)`;
    await asPrincipal(
      db.app,
      ["client", client, "mcp:submit_event"],
      () => db.app.query(keep, ["of-client", subject]),
      "commit",
    );
    await asPrincipal(
      db.app,
      ["user", owner.session, "rest:submitEvent"],
      () => db.app.query(keep, ["of-person", subject]),
      "commit",
    );
    expect(await receipts(["client", client, "mcp:get_receipt"])).toEqual(["of-client"]);
    expect(await receipts(["user", owner.session, "rest:getEvent"])).toEqual(["of-person"]);

    const withdraw = (state: string) =>
      db.admin.query("update access.grant set state = $1 where subject_id = $2 and grantee_account_id = $3", [
        state,
        subject,
        owner.account,
      ]);
    await withdraw("revoked");
    expect(await receipts(["client", client, "mcp:get_receipt"])).toEqual([]);
    expect(await receipts(["user", owner.session, "rest:getEvent"])).toEqual([]);
    await withdraw("active");
  });

  it("cannot hand the wider list to a job that outlives the transaction", async () => {
    const job = (scope: object) =>
      errorOf(
        db.app,
        `insert into ops.job (tenant_id, kind, scope, due_at, grant_epoch)
         values (access.ctx_tenant(), 'probe', $1, now(), access.ctx_epoch())`,
        [JSON.stringify(scope)],
      );
    await asPrincipal(db.app, ["client", client, "mcp:submit_event"], async () => {
      expect(await job({ purposes: [], subjects: { "health.write": [subject] } })).toBe("no error");
      expect(await job({ purposes: [], subjects: { "health.read": [subject] } })).toBe("42501");
    });
  });
});

describe("other callers", () => {
  it("a caller with both rights is not in write_only and reads the value", async () => {
    const other = db.seed.subjects["S-A3"] as string;
    await asPrincipal(db.app, ["user", owner.session, "rest:submitEvent"], async (context) => {
      expect((context as { write_only: string[] }).write_only).toEqual([subject]);
      expect((context as { subjects: Record<string, string[]> }).subjects["health.read"]).toContain(other);
      await db.app.query("select api.probe_append($1)", [JSON.stringify({ subject: other, value: "known" })]);
      expect((await db.app.query("select value from life.probe where health_subject_id = $1", [other])).rows).toEqual([
        { value: "known" },
      ]);
    });
  });

  it("a health scope that the client does not hold adds nothing on a write route", async () => {
    const verifier = verifierOf(randomBytes(32));
    const { rows } = await db.admin.query(
      `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes)
       values ($1, $2, 'sim', 'Simulated client', '{aidar.events.write}') returning client_grant_id`,
      [owner.tenant, owner.account],
    );
    await db.admin.query(
      `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
       values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, now() + interval '1 hour')`,
      [owner.tenant, rows[0].client_grant_id, verifier],
    );
    await asPrincipal(db.app, ["client", verifier, "mcp:submit_event"], async (context) =>
      expect(context).toMatchObject({ write_only: [], subjects: { "health.read": [], "health.write": [] } }),
    );
  });

  it("the write routes are exactly those of the design, and the runtime role cannot read or change them", async () => {
    const { rows } = await db.admin.query("select route from access.write_route order by route");
    expect(rows.map((row) => row.route)).toEqual([
      "mcp:submit_event",
      "mcp:submit_findings",
      "mcp:submit_health_revision",
      "rest:recordUrgentNotice",
      "rest:submitEvent",
    ]);
    await asPrincipal(db.app, ["user", owner.session, "rest:submitEvent"], async () => {
      expect(await errorOf(db.app, "select * from access.write_route")).toBe("42501");
      expect(await errorOf(db.app, "insert into access.write_route values ('mcp:get_event')")).toBe("42501");
    });
  });
});
