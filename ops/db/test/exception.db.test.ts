// Data Design 09, Exceptions of one source owner: a line with an owner exists for that account only, one line stands for
// one revision of one source item, and only a person closes it.
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put, verifierOf } from "./seed.ts";
import { asPrincipal, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("exception");
let owner: Actor;
let member: { account: string; session: Buffer };
let connection: string;
let client: Buffer;

beforeAll(async () => {
  owner = db.seed.actors["U-A1"] as Actor;
  // A second member who holds the same purposes, so that only the owner condition can keep a line from them.
  member = { account: (db.seed.actors["U-A2"] as Actor).account, session: verifierOf(randomBytes(32)) };
  await put(db.admin, "access.membership", { tenant_id: owner.tenant, account_id: member.account, role: "owner" });
  await db.admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`,
    [owner.tenant, member.account, member.session],
  );
  client = verifierOf(randomBytes(32));
  const { rows } = await db.admin.query(
    `insert into access.client_grant (tenant_id, account_id, client_ref, client_name, scopes)
     values ($1, $2, 'sim', 'Simulated client', '{aidar.events.write}') returning client_grant_id`,
    [owner.tenant, owner.account],
  );
  await db.admin.query(
    `insert into access.client_token (tenant_id, client_grant_id, kind, verifier, resource, grant_epoch, expires_at)
     values ($1, $2, 'access', $3, 'https://aidar.test/mcp', 1, now() + interval '1 hour')`,
    [owner.tenant, rows[0].client_grant_id, client],
  );
  connection = idOf(owner.tenant, "mail");
  await put(db.admin, "source.connection", {
    tenant_id: owner.tenant,
    connection_id: connection,
    kind: "mail",
    provider: "outlook",
    account_alias: "Mail A",
    owner_account_id: owner.account,
  });
  for (const [ref, revision] of [
    ["m-1", "1"],
    ["m-2", "2"],
    ["m-3", "1"],
  ] as const)
    await put(db.admin, "source.evidence", {
      ...{ tenant_id: owner.tenant, evidence_id: idOf(owner.tenant, `${ref}/${revision}`), kind: "mail_reference" },
      ...{ connection_id: connection, message_ref: ref, message_revision: revision },
    });
});

const COLUMNS =
  "(tenant_id, exception_id, kind, object_kind, connection_id, source_ref, source_revision, owner_account_id, evidence_id)";
const urgent = (revision: string, ref = "m-1", account: string | null = owner.account): [string, unknown[]] => [
  `insert into ops.exception ${COLUMNS} values ($1, $2, 'marked_urgent_unplaced', 'message', $3, $4, $5, $6, $7)`,
  [owner.tenant, randomUUID(), connection, ref, revision, account, idOf(owner.tenant, `${ref}/${revision}`)],
];
const asOwner = (work: () => Promise<unknown>) =>
  asPrincipal(db.app, ["user", owner.session, "rest:closeException"], work);
const asMember = (work: () => Promise<unknown>) =>
  asPrincipal(db.app, ["user", member.session, "rest:closeException"], work);
const lines = async () => (await db.app.query("select source_revision, state from ops.exception order by 1")).rows;
const close = (reason: string): [string, unknown[]] => [
  `update ops.exception set state = 'resolved', closed_at = ops.clock_now(), closed_by = access.ctx_actor(),
       closed_reason = $1 where state = 'open'`,
  [reason],
];

describe("a line with an owner", () => {
  it("is seen and changed by that account only, and a line without an owner by every member", async () => {
    await db.admin.query(...urgent("1"));
    await db.admin.query(...urgent("2", "m-2", null));
    await asOwner(async () => expect((await lines()).map((l) => l.source_revision)).toEqual(["1", "2"]));
    await asMember(async () => {
      expect((await lines()).map((l) => l.source_revision)).toEqual(["2"]);
      expect((await db.app.query(...close("not_urgent"))).rowCount).toBe(1);
    });
  });

  it("can be written by a principal of another account, because the source decides the owner", async () => {
    await asMember(async () => expect(await errorOf(db.app, ...urgent("1", "m-3"))).toBe("no error"));
  });

  it("is still exported and counted by the census", async () => {
    const census = await db.connect("aidar_export");
    await asPrincipal(census, ["export", db.seed.exportVerifier, "service:export"], async () => {
      const { rows } = await census.query(
        "select row_count from ops.export_census('0') where table_name = 'ops.exception'",
      );
      const stored = await db.admin.query("select count(*) as n from ops.exception");
      expect(rows[0].row_count).toBe(stored.rows[0].n);
      expect((await census.query("select exception_id from ops.exception")).rowCount).toBe(Number(rows[0].row_count));
    });
  });
});

describe("one line for one revision", () => {
  it("stays the only one, also after it was closed, and is never opened again", async () => {
    await asOwner(async () => {
      expect(await errorOf(db.app, ...urgent("1"))).toBe("23505");
      await db.app.query(...close("filed_by_hand"));
      expect(await errorOf(db.app, ...urgent("1"))).toBe("23505");
      expect(
        await errorOf(
          db.app,
          "update ops.exception set state = 'open', closed_at = null, closed_by = null, closed_reason = null",
        ),
      ).toBe("23514");
    });
  });

  it("a failure of another kind may come back after it was resolved, but is open only once", async () => {
    const failure = (): [string, unknown[]] => [
      `insert into ops.exception ${COLUMNS} values ($1, $2, 'failed_read', 'message', $3, 'm-9', null, null, null)`,
      [owner.tenant, randomUUID(), connection],
    ];
    await asOwner(async () => {
      await db.app.query(...failure());
      expect(await errorOf(db.app, ...failure())).toBe("23505");
      await db.app.query(...close("filed"));
      expect(await errorOf(db.app, ...failure())).toBe("no error");
    });
  });
});

it("an urgent line cannot be stored without the reference that opens the original", async () => {
  const [text, values] = urgent("1", "m-3");
  await asOwner(async () => expect(await errorOf(db.app, text, [...values.slice(0, 6), null])).toBe("23514"));
});

describe("closing", () => {
  it("raises the version by itself, and nobody can set it", async () => {
    await asOwner(async () => {
      const versions = async () =>
        (await db.app.query("select distinct row_version from ops.exception")).rows.map((r) => r.row_version);
      expect(await versions()).toEqual([1]);
      expect(await errorOf(db.app, "update ops.exception set row_version = 7")).toBe("42501");
      await db.app.query("update ops.exception set last_seen = ops.clock_now()");
      expect(await versions()).toEqual([1]);
      await db.app.query(...close("not_urgent"));
      expect(await versions()).toEqual([2]);
    });
  });

  it("needs a time and a reason, and keeps the reason as it was given", async () => {
    await asOwner(async () => {
      expect(await errorOf(db.app, "update ops.exception set state = 'resolved'")).toBe("23514");
      expect(await errorOf(db.app, "update ops.exception set closed_reason = 'not_urgent'")).toBe("23514");
      expect(await errorOf(db.app, ...close("Not a key"))).toBe("23514");
      expect(await errorOf(db.app, ...close("no_mark_in_source"))).toBe("no error");
    });
  });

  it("belongs to a person: a client closes an urgent line only when it files the item or a newer revision came", async () => {
    await asPrincipal(db.app, ["client", client, "mcp:submit_event"], async () => {
      expect(await errorOf(db.app, ...close("not_urgent"))).toBe("42501");
      expect(await errorOf(db.app, ...close("filed"))).toBe("no error");
      expect(await errorOf(db.app, ...close("replaced"))).toBe("no error");
    });
  });
});
