// Step F-04, the database side of sign-in and of the connection of an external AI client (TA IAM-01, IAM-02, MCP-04).
// The Worker tests in apps/api cover the same paths from outside. Here: concurrency, rights and what is stored.
import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import type { Actor } from "./seed.ts";
import { asPrincipal, errorOf, useDatabase } from "./suite.ts";

const db = useDatabase("signin");
const hex = () => randomBytes(32).toString("hex");
const call = async (client: pg.Client, name: string, args: object) =>
  (await client.query(`select ${name}($1) as result`, [JSON.stringify(args)])).rows[0].result;
const signIn = (more: object = {}, client = db.app) =>
  call(client, "access.complete_sign_in", {
    issuer: "https://accounts.google.com",
    subject: randomUUID(),
    session: hex(),
    account_limit: 1000,
    zone: "America/Toronto",
    locale: "en",
    currency: "CAD",
    ...more,
  });
const resolve = (session: string, client = db.app) =>
  asPrincipal(client, ["user", Buffer.from(session, "hex"), "rest:getSession"], async (context) => context);

describe("first sign-in", () => {
  it("creates one private workspace that only its owner sees", async () => {
    const [one, two] = [hex(), hex()];
    expect(await signIn({ session: one })).toEqual({ outcome: "signed_in", created: true });
    await signIn({ session: two });
    const contexts = [await resolve(one), await resolve(two)];
    expect(contexts[0]).toMatchObject({ kind: "user", role: "owner" });
    expect(contexts[0]?.tenant).not.toBe(contexts[1]?.tenant);
    for (const [session, context] of [
      [one, contexts[0]],
      [two, contexts[1]],
    ] as const) {
      await asPrincipal(db.app, ["user", Buffer.from(session, "hex"), "rest:getSession"], async () => {
        const { rows } = await db.app.query("select tenant_id, kind from access.subject");
        expect(rows).toEqual([{ tenant_id: context?.tenant, kind: "self" }]);
      });
    }
  });

  it("finds the same account again by issuer and subject, and never by subject alone", async () => {
    const subject = randomUUID();
    const sessions = [hex(), hex(), hex()] as [string, string, string];
    await signIn({ subject, session: sessions[0] });
    expect(await signIn({ subject, session: sessions[1] })).toEqual({ outcome: "signed_in", created: false });
    await signIn({ subject, session: sessions[2], issuer: "https://login.microsoftonline.com/x/v2.0" });
    const [a, b, c] = [await resolve(sessions[0]), await resolve(sessions[1]), await resolve(sessions[2])];
    expect(b?.actor).toBe(a?.actor);
    expect(c?.actor).not.toBe(a?.actor);
  });

  it("makes one account when the same person signs in twice at the same moment", async () => {
    const subject = randomUUID();
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app"), await db.connect("aidar_app")];
    const results = await Promise.all(clients.map((client) => signIn({ subject }, client)));
    expect(results.filter((result) => result.created)).toHaveLength(1);
    const { rows } = await db.admin.query("select count(*)::int as n from access.identity where subject = $1", [
      subject,
    ]);
    expect(rows[0].n).toBe(1);
  });

  it("stores nothing for a new person while registration is closed, and still lets a known person in", async () => {
    const subject = randomUUID();
    await signIn({ subject });
    const count = async () =>
      (await db.admin.query("select count(*)::int as n from access.account")).rows[0].n as number;
    const before = await count();
    expect(await signIn({ account_limit: 0 })).toEqual({ outcome: "registration_closed" });
    expect(await signIn({ account_limit: before })).toEqual({ outcome: "registration_closed" });
    expect(await count()).toBe(before);
    expect(await signIn({ subject, account_limit: 0 })).toEqual({ outcome: "signed_in", created: false });
    expect(await signIn({ account_limit: before + 1 })).toMatchObject({ created: true });
  });

  it("never passes the limit when several people arrive at the same moment", async () => {
    const { rows } = await db.admin.query("select count(*)::int as n from access.account");
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app"), await db.connect("aidar_app")];
    const results = await Promise.all(clients.map((client) => signIn({ account_limit: rows[0].n + 1 }, client)));
    expect(results.map((result) => result.outcome).sort()).toEqual([
      "registration_closed",
      "registration_closed",
      "signed_in",
    ]);
  });

  it("refuses a suspended account", async () => {
    const [subject, session] = [randomUUID(), hex()];
    await signIn({ subject, session });
    const context = await resolve(session);
    await db.admin.query("update access.account set state = 'suspended' where account_id = $1", [context?.actor]);
    expect(await signIn({ subject })).toEqual({ outcome: "not_active" });
  });

  it("ends the session that the browser held before, and no session of another browser", async () => {
    const subject = randomUUID();
    const [phone, before, after] = [hex(), hex(), hex()];
    await signIn({ subject, session: phone });
    await signIn({ subject, session: before });
    await signIn({ subject, session: after, previous: before });
    expect(await resolve(before)).toBeNull();
    expect(await resolve(phone)).not.toBeNull();
    expect(await resolve(after)).not.toBeNull();
  });

  it("writes an audit row with identifiers only", async () => {
    const session = hex();
    await signIn({ session });
    const context = await resolve(session);
    const { rows } = await db.admin.query(
      "select action, principal_kind, outcome, reason_code from ops.audit_event where actor = $1",
      [context?.actor],
    );
    expect(rows).toEqual([
      { action: "sign_in", principal_kind: "user", outcome: "committed", reason_code: "account_created" },
    ]);
  });
});

describe("sign-out", () => {
  const signOut = (session: string, more: object = {}, client = db.app) =>
    asPrincipal(
      client,
      ["user", Buffer.from(session, "hex"), "rest:logout"],
      () => call(client, "api.sign_out", { request_key: "same-key", fingerprint: "ab".repeat(32), ...more }),
      "commit",
    );

  it("ends the session also when the request key was used before, each with a receipt of its own", async () => {
    const subject = randomUUID();
    const sessions = [hex(), hex()] as [string, string];
    for (const session of sessions) await signIn({ subject, session });
    const [one, two] = [await signOut(sessions[0]), await signOut(sessions[1])];
    expect(await resolve(sessions[0])).toBeNull();
    expect(await resolve(sessions[1])).toBeNull();
    expect(two.receipt_id).not.toBe(one.receipt_id);
  });

  it("answers two sign-outs of one session at the same moment alike", async () => {
    const session = hex();
    await signIn({ session });
    const [first, second] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const begin = (client: pg.Client) =>
      client
        .query("begin")
        .then(() =>
          client.query("select access.begin_request('user', $1, 'rest:logout')", [Buffer.from(session, "hex")]),
        );
    await begin(first);
    await begin(second);
    const args = { request_key: "k", fingerprint: hex() };
    const one = await call(first, "api.sign_out", args);
    const waiting = call(second, "api.sign_out", args);
    await first.query("commit");
    expect(await waiting).toEqual(one);
    await second.query("commit");
  });
});

describe("the change sequence of the tenant", () => {
  it("moves by one with every committed write, and not with a read or a repetition", async () => {
    const [subject, session, phone] = [randomUUID(), hex(), hex()];
    await signIn({ subject, session });
    const tenant = (await resolve(session))?.tenant;
    const sequence = async () =>
      Number(
        (await db.admin.query("select change_seq from ops.tenant_clock where tenant_id = $1", [tenant])).rows[0]
          .change_seq,
      );
    const step = async (work: () => Promise<unknown>) => {
      const before = await sequence();
      const result = await work();
      return [(await sequence()) - before, result] as const;
    };
    const as = (route: string, name: string, args: object, credential = session) =>
      asPrincipal(
        db.app,
        ["user", Buffer.from(credential, "hex"), `rest:${route}`],
        () => call(db.app, name, args),
        "commit",
      );
    const code = {
      code: hex(),
      client_ref: "sim",
      redirect_uri: "https://client.test/cb",
      code_challenge: "c".repeat(43),
      resource: "https://aidar.test/mcp",
    };
    const [approve, revoke] = [randomUUID(), randomUUID()].map((request_key) => ({ request_key, fingerprint: hex() }));

    expect((await step(() => signIn({ subject, session: phone })))[0]).toBe(1);
    expect((await step(() => as("getSession", "api.get_session", {})))[0]).toBe(0);
    const approval = { ...code, ...approve, client_name: "Sim", scopes: ["aidar.context"], health_subjects: [] };
    expect((await step(() => as("decideConnection", "api.approve_connection", approval)))[0]).toBe(1);
    const { rows } = await db.admin.query(
      "select client_grant_id as id from access.client_grant where tenant_id = $1",
      [tenant],
    );
    const end = () => as("revokeClient", "api.revoke_client", { ...revoke, id: rows[0].id });
    expect((await step(end))[0]).toBe(1);
    expect((await step(end))[0]).toBe(0);
    expect((await step(() => as("logout", "api.sign_out", { request_key: "k", fingerprint: hex() }, phone)))[0]).toBe(
      1,
    );
  });
});

describe("a connected client", () => {
  const owner = () => db.seed.actors["U-A1"] as Actor;
  const RESOURCE = "https://aidar.test/mcp";
  const connect = async (more: object = {}) => {
    const code = {
      code: hex(),
      client_ref: "sim",
      redirect_uri: "https://client.test/cb",
      code_challenge: "c".repeat(43),
    };
    const answer = await asPrincipal(
      db.app,
      ["user", owner().session, "rest:decideConnection"],
      () =>
        call(db.app, "api.approve_connection", {
          ...code,
          client_name: "Simulated client",
          scopes: ["aidar.context"],
          health_subjects: [],
          resource: RESOURCE,
          request_key: randomUUID(),
          fingerprint: hex(),
          ...more,
        }),
      "commit",
    );
    return { ...code, answer };
  };
  const exchange = (code: object, client = db.app, more: object = {}) => {
    const tokens = { access: hex(), refresh: hex() };
    return call(client, "access.exchange_code", { ...code, resource: RESOURCE, ...tokens, ...more }).then((result) => ({
      ...tokens,
      result,
    }));
  };
  const opens = (access: string) =>
    asPrincipal(db.app, ["client", Buffer.from(access, "hex"), "mcp:get_context"], async (context) => context !== null);

  it("gets tokens once for a code, and a second use of the code ends the grant", async () => {
    const code = await connect();
    const first = await exchange(code);
    expect(first.result).toEqual({ outcome: "issued", scopes: ["aidar.context"] });
    expect(await opens(first.access)).toBe(true);
    expect((await exchange(code)).result).toEqual({ outcome: "invalid_grant" });
    expect(await opens(first.access)).toBe(false);
  });

  it("has one live code: an approval that is sent again ends the code of the lost answer", async () => {
    const same = { request_key: randomUUID(), fingerprint: hex() };
    const [lost, code] = [await connect(same), await connect(same)];
    expect([lost.answer, code.answer]).toEqual([{ outcome: "approved" }, { outcome: "approved" }]);
    const early = await exchange(lost);
    expect(early.result).toEqual({ outcome: "invalid_grant" });
    const tokens = await exchange(code);
    expect(tokens.result).toMatchObject({ outcome: "issued" });
    expect(await opens(tokens.access)).toBe(true);
  });

  it("leaves an audit line for each token that is issued, refused or revoked, and moves no snapshot", async () => {
    const { tenant } = owner();
    const lines = async () => {
      const { rows } = await db.admin.query(
        `select action, outcome, reason_code from ops.audit_event
         where tenant_id = $1 and action like 'token_%' order by audit_id`,
        [tenant],
      );
      return rows.map((row) => Object.values(row).join(" ")).sort();
    };
    const sequence = async () =>
      (await db.admin.query("select change_seq from ops.tenant_clock where tenant_id = $1", [tenant])).rows[0]
        .change_seq;
    const code = await connect();
    const [before, start] = [await lines(), await sequence()];
    const added = async () => {
      const left = [...before];
      return (await lines()).filter((line) => {
        const at = left.indexOf(line);
        if (at >= 0) left.splice(at, 1);
        return at < 0;
      });
    };
    await exchange(code, db.app, { redirect_uri: "https://client.test/other" });
    expect(await added()).toEqual(["token_refused denied code"]);
    const second = await exchange(await connect());
    const changed = await sequence();
    await call(db.app, "access.revoke_token", { token: second.access, client_ref: "sim" });
    await call(db.app, "access.revoke_token", { token: second.access, client_ref: "sim" });
    expect(await added()).toEqual([
      "token_issued committed code",
      "token_refused denied code",
      "token_revoked committed access",
    ]);
    // Only the second connection is a change that a person sees.
    expect([Number(changed) - Number(start), await sequence()]).toEqual([1, changed]);
  });

  it("rotates a refresh token, and of two uses at the same moment at most one is served", async () => {
    const first = await exchange(await connect());
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const uses = await Promise.all(
      clients.map(async (client) => {
        const tokens = { access: hex(), next: hex() };
        const result = await call(client, "access.rotate_refresh", {
          refresh: first.refresh,
          client_ref: "sim",
          resource: RESOURCE,
          ...tokens,
        });
        return { ...tokens, result };
      }),
    );
    expect(uses.map((use) => use.result.outcome).sort()).toEqual(["invalid_grant", "issued"]);
    for (const use of uses) expect(await opens(use.access)).toBe(false); // the second use ended the grant
  });

  it("cannot receive a health right that the approving person does not hold", async () => {
    const [own, managed, foreign] = [owner().self, db.seed.subjects["S-A4"], (db.seed.actors["U-B1"] as Actor).self];
    const outcome = async (scopes: string[], health_subjects: unknown[]) =>
      (await connect({ scopes, health_subjects })).answer.outcome;
    expect(await outcome(["aidar.context", "aidar.health.read"], [own])).toBe("approved");
    expect(await outcome(["aidar.context", "aidar.health.read"], [own, managed])).toBe("denied");
    expect(await outcome(["aidar.context", "aidar.health.write"], [foreign])).toBe("denied");
    expect(await outcome(["aidar.context", "aidar.health.read"], [])).toBe("invalid");
    expect(await outcome(["aidar.context"], [own])).toBe("invalid");
  });

  it("the functions behind the rows are closed to the runtime role", async () => {
    await asPrincipal(db.app, ["user", owner().session, "rest:getSession"], async () => {
      for (const table of ["account", "identity", "tenant", "session", "client_grant", "client_token"]) {
        expect([table, await errorOf(db.app, `select * from access.${table}`)]).toEqual([table, "42501"]);
      }
      expect(await errorOf(db.app, "select access.end_client_grant($1, $1, $1, 'x')", [randomUUID()])).toBe("42501");
    });
  });
});
