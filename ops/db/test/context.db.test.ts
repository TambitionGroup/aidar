// Data Design 05 and 17: a request context that is missing, forged, copied or left over opens nothing (IAM-07).
import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type Actor, grantHealth, verifierOf } from "./seed.ts";
import { asPrincipal, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("context");
const who = (id: string) => db.seed.actors[id] as Actor;
const user = (id: string): [string, Buffer, string] => ["user", who(id).session, "rest:session"];

// Every table of the design that aidar_app can read at all, with rows of every workspace in it.
const visible = async (client = db.app) => {
  const { rows } = await client.query(
    `select 'subject' as t, tenant_id from access.subject union all select 'clock', tenant_id from ops.tenant_clock`,
  );
  return rows as { t: string; tenant_id: string }[];
};

const healthSubjects = (context: Record<string, unknown> | null) =>
  (context as { subjects: Record<string, string[]> }).subjects["health.read"];

describe("denied by default", () => {
  it("returns no row without begin_request", async () => {
    expect(await visible()).toEqual([]);
  });

  it("returns no row for an unknown credential", async () => {
    await asPrincipal(db.app, ["user", randomBytes(32), "rest:session"], async (context) => {
      expect(context).toBeNull();
      expect(await visible()).toEqual([]);
    });
  });

  it.each([
    ["an empty signature", async () => ({ ctx: JSON.stringify({ kid: 1, kind: "user" }), sig: "" })],
    [
      "a signature made with another key",
      async () => ({ ctx: JSON.stringify({ kid: 1, kind: "user" }), sig: "00".repeat(32) }),
    ],
    ["a payload that is not JSON", async () => ({ ctx: "not json", sig: "00" })],
    ["a key number that is not a number", async () => ({ ctx: '{"kid":"x"}', sig: "00" })],
    ["a key number that does not exist", async () => ({ ctx: '{"kid":77}', sig: "00" })],
  ])("returns no row for a context forged with %s", async (_name, forge) => {
    const { ctx, sig } = await forge();
    await db.app.query("begin");
    const forged = {
      tenant: who("U-A1").tenant,
      purposes: ["access.read"],
      ...(ctx.startsWith("{") ? JSON.parse(ctx) : {}),
    };
    await db.app.query("select set_config('aidar.ctx', $1, true), set_config('aidar.sig', $2, true)", [
      ctx.startsWith("{") ? JSON.stringify(forged) : ctx,
      sig,
    ]);
    expect(await visible()).toEqual([]);
    await db.app.query("rollback");
  });

  it("returns no row when a true context is changed after it was signed", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => {
      await db.app.query("select set_config('aidar.ctx', replace(current_setting('aidar.ctx'), $1, $2), true)", [
        who("U-A1").tenant,
        who("U-B1").tenant,
      ]);
      expect(await visible()).toEqual([]);
    });
  });

  it("returns no row for a context copied into another transaction of the same connection", async () => {
    const copy = await asPrincipal(db.app, user("U-A1"), async () => {
      expect(await visible()).not.toEqual([]);
      return (await db.app.query("select current_setting('aidar.ctx') as ctx, current_setting('aidar.sig') as sig"))
        .rows[0];
    });
    await db.app.query("begin");
    await db.app.query("select set_config('aidar.ctx', $1, true), set_config('aidar.sig', $2, true)", [
      copy.ctx,
      copy.sig,
    ]);
    expect(await visible()).toEqual([]);
    await db.app.query("rollback");
  });

  it("returns no row for a context copied into another connection", async () => {
    const other = await db.connect("aidar_app");
    await asPrincipal(db.app, user("U-A1"), async () => {
      const { rows } = await db.app.query(
        "select current_setting('aidar.ctx') as ctx, current_setting('aidar.sig') as sig",
      );
      await other.query("begin");
      await other.query("select set_config('aidar.ctx', $1, true), set_config('aidar.sig', $2, true)", [
        rows[0].ctx,
        rows[0].sig,
      ]);
      expect(await visible(other)).toEqual([]);
      await other.query("rollback");
    });
  });

  it("returns no row for a context of another server process, even with the right key and transaction time", async () => {
    const { rows } = await db.admin.query("select secret from access.signing_key where key_id = 1");
    for (const [shift, open] of [
      [0, true], // the control: the same payload with the own process number is accepted
      [1, false],
    ] as const) {
      await db.app.query("begin");
      const now = await db.app.query(
        "select pg_backend_pid() as pid, (extract(epoch from transaction_timestamp()) * 1000000)::bigint::text as xts",
      );
      const { pid, xts } = now.rows[0];
      const tenant = who("U-A1").tenant;
      const payload = `{"kid": 1, "kind": "user", "tenant": "${tenant}", "pid": ${pid + shift}, "xts": ${xts}}`;
      const sig = createHmac("sha256", rows[0].secret).update(payload).digest("hex");
      await db.app.query("select set_config('aidar.ctx', $1, true), set_config('aidar.sig', $2, true)", [payload, sig]);
      expect((await visible()).length > 0).toBe(open);
      await db.app.query("rollback");
    }
  });

  it("leaves nothing on a pooled connection for the next user", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => expect(await visible()).not.toEqual([]), "commit");
    expect(await visible()).toEqual([]);
    await asPrincipal(db.app, user("U-B1"), async () => {
      expect(new Set((await visible()).map((row) => row.tenant_id))).toEqual(new Set([who("U-B1").tenant]));
    });
  });

  it("ends a context when its credential expires during the transaction", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => {
      await db.app.query("select set_config('aidar_test.now', (now() + interval '31 days')::text, true)");
      expect(await visible()).toEqual([]);
    });
  });
});

describe("two unrelated users", () => {
  it("each see their own workspace and nothing of the other", async () => {
    for (const id of ["U-A1", "U-A2", "U-B1"]) {
      await asPrincipal(db.app, user(id), async (context) => {
        expect(context).toMatchObject({ kind: "user", tenant: who(id).tenant, actor: who(id).account, role: "owner" });
        expect(new Set((await visible()).map((row) => row.tenant_id))).toEqual(new Set([who(id).tenant]));
      });
    }
  });

  it("cannot write into the other workspace", async () => {
    await asPrincipal(db.app, user("U-A1"), async () => {
      expect(
        await errorOf(
          db.app,
          "insert into access.subject (tenant_id, kind, display_alias) values ($1, 'relative', 'X')",
          [who("U-B1").tenant],
        ),
      ).toBe("42501");
      const { rowCount } = await db.app.query("update access.subject set display_alias = 'X' where tenant_id = $1", [
        who("U-B1").tenant,
      ]);
      expect(rowCount).toBe(0);
    });
  });
});

describe("what a credential resolves to", () => {
  it.each([
    ["user", "mcp:get_event"],
    ["user", "widget:summary"],
    ["user", "device:batches"],
    ["user", "service:export"],
    ["client", "rest:session"],
    ["widget", "rest:home"],
    ["device", "rest:home"],
    ["job", "rest:home"],
    ["migration", "rest:home"],
  ])("a %s credential opens nothing on route %s", async (kind, route) => {
    await asPrincipal(db.app, [kind, who("U-A1").session, route], async (context) => expect(context).toBeNull());
  });

  it("a session verifier presented as another kind opens nothing", async () => {
    for (const [kind, route] of [
      ["client", "mcp:get_event"],
      ["widget", "widget:summary"],
      ["device", "device:batches"],
      ["job", "job:run"],
    ] as const) {
      await asPrincipal(db.app, [kind, who("U-A1").session, route], async (context) => expect(context).toBeNull());
    }
  });

  it.each([
    ["the session is revoked", "update access.session set revoked_at = now() where session_id = $1", "sessionId"],
    [
      "the idle limit has passed",
      "update access.session set idle_expires_at = now() where session_id = $1",
      "sessionId",
    ],
    [
      "the absolute limit has passed",
      "update access.session set absolute_expires_at = now() where session_id = $1",
      "sessionId",
    ],
    ["the account is closed", "update access.account set state = 'closed' where account_id = $1", "account"],
    ["the workspace is suspended", "update access.tenant set state = 'suspended' where tenant_id = $1", "tenant"],
    [
      "the membership is suspended",
      "update access.membership set state = 'suspended' where account_id = $1",
      "account",
    ],
  ])("a session opens nothing when %s", async (_case, statement, key) => {
    const actor = who("U-A2");
    await db.admin.query("begin");
    await db.admin.query(statement, [actor[key as keyof Actor]]);
    await db.admin.query("commit");
    await asPrincipal(db.app, user("U-A2"), async (context) => expect(context).toBeNull());
    await db.admin.query(
      "update access.session set revoked_at = null, idle_expires_at = now() + interval '7 days', absolute_expires_at = now() + interval '30 days' where session_id = $1",
      [actor.sessionId],
    );
    await db.admin.query("update access.account set state = 'active' where account_id = $1", [actor.account]);
    await db.admin.query("update access.tenant set state = 'active' where tenant_id = $1", [actor.tenant]);
    await db.admin.query("update access.membership set state = 'active' where account_id = $1", [actor.account]);
    await asPrincipal(db.app, user("U-A2"), async (context) => expect(context).not.toBeNull());
  });

  it("health subjects: the own subject and the subject of an active grant, no one else", async () => {
    await asPrincipal(db.app, user("U-A1"), async (context) => {
      const subjects = context?.subjects as Record<string, string[]>;
      const expected = [who("U-A1").self, db.seed.subjects["S-A3"]].sort();
      expect([...(subjects["health.read"] ?? [])].sort()).toEqual(expected);
      expect([...(subjects["health.write"] ?? [])].sort()).toEqual(expected);
    });
  });

  it.each([
    ["is revoked", "state = 'revoked'"],
    ["is suspended", "state = 'suspended'"],
    ["has ended", "valid_to = now()"],
    ["has not started", "valid_from = now() + interval '1 day'"],
    ["covers only some record types", "record_types = '{lab_results}'"],
  ])("a grant that %s opens no subject", async (_case, change) => {
    const subject = db.seed.subjects["S-A4"] as string;
    const grant = await grantHealth(db.admin, who("U-A1"), who("U-A1"), subject, "health.read");
    await asPrincipal(db.app, user("U-A1"), async (context) => expect(healthSubjects(context)).toContain(subject));
    await db.admin.query(`update access.grant set ${change} where grant_id = $1`, [grant]);
    await asPrincipal(db.app, user("U-A1"), async (context) => expect(healthSubjects(context)).not.toContain(subject));
    await db.admin.query("delete from access.grant where grant_id = $1", [grant]);
  });

  it("the two rights stay as granted: a grant to append health facts does not open them for reading", async () => {
    const subject = db.seed.subjects["S-A4"] as string;
    const grant = await grantHealth(db.admin, who("U-A1"), who("U-A1"), subject, "health.write");
    await asPrincipal(db.app, user("U-A1"), async (context) => {
      const subjects = context?.subjects as Record<string, string[]>;
      expect(subjects["health.write"]).toContain(subject);
      expect(subjects["health.read"]).not.toContain(subject);
    });
    await db.admin.query("delete from access.grant where grant_id = $1", [grant]);
  });

  it("every change of a grant raises the grant epoch", async () => {
    const epoch = () => asPrincipal(db.app, user("U-A1"), async (context) => context?.epoch as number);
    const before = await epoch();
    const grant = await grantHealth(
      db.admin,
      who("U-A1"),
      who("U-A1"),
      db.seed.subjects["S-A4"] as string,
      "health.read",
    );
    expect(await epoch()).toBe(before + 1);
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = $1", [grant]);
    expect(await epoch()).toBe(before + 2);
  });

  it("a member who is not the owner holds no namespace of the workspace yet", async () => {
    const { rows } = await db.admin.query(
      "insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'viewer') returning tenant_id",
      [who("U-A1").tenant, who("U-A2").account],
    );
    const verifier = verifierOf(randomBytes(32));
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`,
      [rows[0].tenant_id, who("U-A2").account, verifier],
    );
    await asPrincipal(db.app, ["user", verifier, "rest:session"], async (context) => {
      expect(context).toMatchObject({
        role: "viewer",
        purposes: [],
        subjects: { "health.read": [], "health.write": [] },
      });
      expect((await visible()).filter((row) => row.t === "subject")).toEqual([]);
    });
  });
});

describe("client, widget and device credentials", () => {
  // Over HTTP every request gets a new connection, so no plan of an earlier credential kind may be needed.
  const fresh = () => db.connect("aidar_app");
  const client = async (scopes: string[], subjects: string[] = []) => {
    const verifier = verifierOf(randomBytes(32));
    const actor = who("U-A1");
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
    return { verifier, id: rows[0].client_grant_id as string };
  };

  it("a client holds the purposes of its scopes, and no health subject without a health scope", async () => {
    const { verifier } = await client(["aidar.context"], [who("U-A1").self]);
    await asPrincipal(await fresh(), ["client", verifier, "mcp:get_context"], async (context) =>
      expect(context).toMatchObject({
        kind: "client",
        purposes: ["life.read", "ops.read"],
        subjects: { "health.read": [], "health.write": [] },
      }),
    );
  });

  it("a client with a health scope reaches only the named subjects that the user still holds", async () => {
    const named = [who("U-A1").self, db.seed.subjects["S-A4"] as string, who("U-B1").self];
    const { verifier } = await client(["aidar.context", "aidar.health.read"], named);
    await asPrincipal(db.app, ["client", verifier, "mcp:get_context"], async (context) =>
      expect(context?.subjects).toEqual({ "health.read": [who("U-A1").self], "health.write": [] }),
    );
  });

  it("a scope change or a revocation of the client grant ends its tokens at once", async () => {
    const { verifier, id } = await client(["aidar.context"]);
    const resolves = () =>
      asPrincipal(db.app, ["client", verifier, "mcp:get_context"], async (context) => context !== null);
    expect(await resolves()).toBe(true);
    await db.admin.query("update access.client_grant set epoch = epoch + 1 where client_grant_id = $1", [id]);
    expect(await resolves()).toBe(false);
    await db.admin.query("update access.client_grant set epoch = 1, revoked_at = now() where client_grant_id = $1", [
      id,
    ]);
    expect(await resolves()).toBe(false);
  });

  it("a widget reads no row at all, and names a health subject only while its user may read it", async () => {
    const verifier = verifierOf(randomBytes(32));
    const actor = who("U-A1");
    await db.admin.query(
      `insert into access.widget_grant (tenant_id, account_id, session_id, verifier, health_subject_id, expires_at)
       values ($1, $2, $3, $4, $5, now() + interval '1 day')`,
      [actor.tenant, actor.account, actor.sessionId, verifier, db.seed.subjects["S-A3"]],
    );
    await asPrincipal(await fresh(), ["widget", verifier, "widget:summary"], async (context) => {
      expect(context).toMatchObject({
        purposes: ["life.count", "health.due_count"],
        subjects: { "health.due_count": [db.seed.subjects["S-A3"]] },
      });
      expect((await visible()).filter((row) => row.t === "subject")).toEqual([]);
    });
    await db.admin.query("update access.grant set state = 'revoked' where subject_id = $1", [db.seed.subjects["S-A3"]]);
    await asPrincipal(db.app, ["widget", verifier, "widget:summary"], async (context) =>
      expect(context).toMatchObject({ purposes: ["life.count"], subjects: {} }),
    );
    await db.admin.query("update access.grant set state = 'active' where subject_id = $1", [db.seed.subjects["S-A3"]]);
  });

  it("a device holds one subject and one purpose, and nothing when its user loses the right", async () => {
    const verifier = verifierOf(randomBytes(32));
    const actor = who("U-A1");
    const subject = db.seed.subjects["S-A3"];
    await db.admin.query(
      `insert into access.device_binding (tenant_id, account_id, subject_id, verifier, zone, paired_session_id, expires_at)
       values ($1, $2, $3, $4, 'America/Toronto', $5, now() + interval '1 day')`,
      [actor.tenant, actor.account, subject, verifier, actor.sessionId],
    );
    await asPrincipal(await fresh(), ["device", verifier, "device:batches"], async (context) =>
      expect(context).toMatchObject({ purposes: ["health.batch"], subjects: { "health.batch": [subject] } }),
    );
    await db.admin.query("update access.grant set state = 'revoked' where subject_id = $1", [subject]);
    await asPrincipal(db.app, ["device", verifier, "device:batches"], async (context) => expect(context).toBeNull());
    await db.admin.query("update access.grant set state = 'active' where subject_id = $1", [subject]);
  });
});

describe("last use", () => {
  it("moves at most every five minutes, and a repeatable read that loses the race still succeeds", async () => {
    const actor = who("U-B1");
    const lastUsed = async () =>
      (await db.admin.query("select last_used_at from access.session where session_id = $1", [actor.sessionId])).rows[0]
        .last_used_at as Date;
    const start = await lastUsed();
    await asPrincipal(db.app, user("U-B1"), async () => undefined, "commit");
    expect(await lastUsed()).toEqual(start);

    await db.admin.query(
      "update access.session set last_used_at = now() - interval '10 minutes' where session_id = $1",
      [actor.sessionId],
    );
    const [first, second] = [db.app, await db.connect("aidar_app")];
    for (const client of [first, second]) {
      await client.query("begin isolation level repeatable read");
      await client.query("select 1 from pg_class limit 1"); // takes the snapshot
    }
    const begin = "select access.begin_request('user', $1, 'rest:session') is not null as ok";
    expect((await first.query(begin, [actor.session])).rows[0].ok).toBe(true);
    await first.query("commit");
    expect((await second.query(begin, [actor.session])).rows[0].ok).toBe(true);
    await second.query("set transaction read only");
    expect((await visible(second)).length).toBeGreaterThan(0);
    await second.query("commit");
    expect((await lastUsed()).getTime()).toBeGreaterThan(start.getTime());
  });
});
