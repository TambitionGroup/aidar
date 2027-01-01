// The designated writer of a function (Data Design 06, rows A-38 and A-39): who writes for the mail, the brief and the
// approved changes of one account, how a person moves it, and what a run of the earlier writer becomes.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedSources } from "./slice-seed.ts";
import {
  approvalOf,
  asPrincipal,
  callApi,
  callListed,
  everybody,
  grantClient,
  type Holder,
  keepSessions,
  useDatabase,
} from "./suite.ts";

const db = useDatabase("writers");
const AT = "2027-02-12T09:10:00-05:00"; // inside the 09:00 slot
const THROUGH = "2027-02-12T08:00:00-05:00";
const OUTLOOK = "Outlook • Personal";
const FUNCTIONS = ["mail_event", "mail_slot", "mail_request", "morning_brief", "effects"];
const MAIL = ["aidar.context", "aidar.events.write"];
const ALL = [...MAIL, "aidar.brief.write", "aidar.effects"];
let a: Actor;
let b: Actor;

// biome-ignore lint/suspicious/noExplicitAny: the shape of an answer is compared with the contract in the L3 suite.
type Any = any;
type Client = { id: string; verifier: Buffer };
const repeatable = (input: object) => ({
  request_key: randomUUID(),
  fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
});
/** A client that has just connected, as access.issue_tokens leaves it. */
const connect = async (person: Holder, scopes = ALL): Promise<Client> => {
  const client = await grantClient(db.admin, person, scopes);
  await db.admin.query("select access.assign_writer($1, $2)", [person.tenant, client.id]);
  return client;
};
const user = <T = Any>(route: string, name: string, args: object, who: Actor = a, mode: "read" | "write" = "write") =>
  callApi<T>(db.app, ["user", who.session, `rest:${route}`], name, args, { mode });
const clients = async (who?: Actor) => (await user("listClients", "api.list_clients", {}, who, "read")).data;
const writers = async (who?: Actor): Promise<Any[]> => (await clients(who)).writers;
const writerOf = async (name: string, who?: Actor) => (await writers(who)).find((one) => one.function === name);
/** In the order of FUNCTIONS. No connection ever takes the readings on request: a person names their client (mail-reading). */
const names = async (who?: Actor) => (await writers(who)).map((one) => one.client);
const move = async (name: string, client: string | null, change: object = {}, who?: Actor) => {
  const input = { function: name, client, expected_version: (await writerOf(name, who)).version, ...change };
  return user("setWriter", "api.set_writer", { ...repeatable(input), ...input }, who);
};
const end = (id: string, who?: Actor) =>
  user("revokeClient", "api.revoke_client", { ...repeatable({ id }), id }, who).then(({ outcome }) => outcome);
const tool = (client: Client, name: string, input: object, on = db.app) =>
  callApi<Any>(
    on,
    ["client", client.verifier, `mcp:${name}`],
    `api.${name}`,
    { ...repeatable(input), input },
    {
      now: AT,
      mode: "write",
    },
  );
const context = async (client: Client) =>
  (await callApi<Any>(db.app, ["client", client.verifier, "mcp:get_context"], "api.get_context", {}, { now: AT })).data;
const report = (change: object = {}) => ({
  source_alias: OUTLOOK,
  folder_class: "inbox",
  trigger: { slot: { local_date: "2027-02-12", local_time: "09:00" } },
  read_at: "2027-02-12T09:05:00-05:00",
  interval: { start: THROUGH, end: "2027-02-12T09:05:00-05:00" },
  report: { mode: "range", start_position: null, end_position: "p-1" },
  counts: { filed_record: 0, open_item: 0, event_entry: 0, no_action: 2 },
  outcome: "completed",
  ...change,
});
const NO_EVIDENCE = { requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null };
const run = (kind: string, local_time: string | null = null) => ({
  run: { kind, local_date: "2027-02-12", local_time },
  evidence: NO_EVIDENCE,
});
const mail = (binding: string) => ({
  source: { binding, message_ref: `m-${randomUUID()}`, revision: "1", received_at: THROUGH },
  event: { kind: "policy_renewal", instance_ref: `p-${randomUUID()}`, term_end: "2027-09-01", state: "proposed" },
});
/** Ends every access and starts with functions that nobody holds. */
const fresh = async () => {
  await db.admin.query("update access.client_grant set revoked_at = now() where revoked_at is null");
  await db.admin.query("update access.writer_role set left_open = false");
  await db.admin.query("delete from ops.run");
};

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  b = db.seed.actors["U-B1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": b };
  await seedSources(db.admin, places, THROUGH);
  await keepSessions(db.admin);
});

describe("the functions of a person", () => {
  it("are listed before any client exists, with nobody who writes", async () => {
    expect(await writers()).toEqual(
      FUNCTIONS.map((name) => ({
        ...{ function: name, client: null, left_open: false, since: null, version: 0, can_write: [] },
      })),
    );
  });

  it("go to the first client that covers them, and a later one takes only what is free", async () => {
    await fresh();
    const first = await connect(a, MAIL);
    const second = await connect(a);
    expect(await names()).toEqual([first.id, first.id, null, second.id, second.id]);
    const list = await writers();
    expect(list.map((one) => one.can_write)).toEqual([
      [first.id, second.id].sort(),
      [first.id, second.id].sort(),
      [first.id, second.id].sort(),
      [second.id],
      [second.id],
    ]);
    const taken = list.filter((one) => one.function !== "mail_request");
    expect(taken.every((one) => one.version > 0 && one.since && !one.left_open)).toBe(true);
    expect((await context(first)).writer_roles).toEqual(["mail_event", "mail_slot"]);
    expect((await context(second)).writer_roles).toEqual(["effects", "morning_brief"]);
  });

  it("are free again in the moment in which the access of the writer ends, and nobody moves up", async () => {
    await fresh();
    const first = await connect(a);
    const second = await connect(a);
    const { version } = await writerOf("mail_slot");
    expect(await end(first.id)).toBe("revoked");
    expect(await names()).toEqual([null, null, null, null, null]);
    expect(await writerOf("mail_slot")).toMatchObject({ left_open: false, version: version + 1 });
    expect((await context(second)).writer_roles).toEqual([]);
    const third = await connect(a, MAIL);
    expect(await names()).toEqual([third.id, third.id, null, null, null]);
  });

  it("belong to one account: another member of the workspace has writers of its own", async () => {
    await fresh();
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: b.account, role: "owner" });
    const mine = await connect(a);
    const theirs = await connect({ tenant: a.tenant, account: b.account });
    expect(await names()).toEqual([mine.id, mine.id, null, mine.id, mine.id]);
    const { rows } = await db.admin.query(
      "select distinct client_grant_id as id from access.writer_role where tenant_id = $1 and account_id = $2",
      [a.tenant, b.account],
    );
    expect(rows).toEqual([{ id: theirs.id }]);
    // Its client is the writer for its own sources, and learns nothing of the sources of the first member.
    const other = await context(theirs);
    expect([other.writer_roles.length, other.boundaries, other.expected_slots]).toEqual([4, [], []]);
    expect(await tool(theirs, "report_coverage", report())).toEqual({ outcome: "not_found" });
    const source = idOf(a.tenant, "SRC-A-GMAIL");
    expect(await tool(theirs, "submit_event", mail(source))).toEqual({ outcome: "not_found" });
    expect((await tool(mine, "submit_event", mail(source))).outcome).toBe("committed");
    expect(await move("effects", theirs.id)).toEqual({ outcome: "not_found" });
    // Neither the slots nor the failures of the first member's sources say anything about its runs.
    expect(await tool(theirs, "close_run", run("mail_slot", "09:00"))).toEqual({
      outcome: "invalid",
      issues: [{ path: ["run", "local_time"], reason: "issue.not_allowed" }],
    });
    await db.admin.query("update source.coverage set open_failures = 1 where tenant_id = $1 and mode = 'event'", [
      a.tenant,
    ]);
    expect((await tool(theirs, "close_run", run("mail_event"))).data.state).toBe("closed");
    expect((await tool(mine, "close_run", run("mail_event"))).data.state).toBe("closed_with_gaps");
    await db.admin.query("update source.coverage set open_failures = 0 where tenant_id = $1", [a.tenant]);
  });
});

describe("a person", () => {
  it("moves a function to another client, once for each request", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    const { version } = await writerOf("mail_slot");
    const input = { function: "mail_slot", client: second.id, expected_version: version };
    const args = { ...repeatable(input), ...input };
    const moved = await user("setWriter", "api.set_writer", args);
    expect(moved).toMatchObject({
      outcome: "committed",
      data: { function: "mail_slot", client: second.id, version: version + 1 },
    });
    expect(await user("setWriter", "api.set_writer", args)).toEqual({ ...moved, outcome: "replay" });
    const other = await user("setWriter", "api.set_writer", { ...args, fingerprint: "00".repeat(32) });
    expect(other).toEqual({ outcome: "conflict_key" });
    expect(await names()).toEqual([first.id, second.id, null, first.id, first.id]);
    const { rows } = await db.admin.query(
      `select actor, principal_kind, object_kind, object_id, outcome, reason_code from ops.audit_event
       where action = 'writer_set' and object_id = $1`,
      [second.id],
    );
    expect(rows).toEqual([
      {
        ...{ actor: a.account, principal_kind: "user", object_kind: "client_grant", object_id: second.id },
        ...{ outcome: "committed", reason_code: "mail_slot" },
      },
    ]);
  });

  it("leaves a function open, and no client that connects later takes it", async () => {
    await fresh();
    await connect(a);
    expect((await move("effects", null)).data).toMatchObject({ function: "effects", client: null });
    expect(await writerOf("effects")).toMatchObject({ client: null, left_open: true });
    const later = await connect(a);
    expect(await writerOf("effects")).toMatchObject({ client: null, left_open: true });
    expect((await move("effects", later.id)).outcome).toBe("committed");
    expect(await writerOf("effects")).toMatchObject({ client: later.id, left_open: false });
  });

  it("can leave a function open before any client had it", async () => {
    await db.admin.query("delete from access.writer_role where account_id = $1 and tenant_id = $2", [
      b.account,
      b.tenant,
    ]);
    expect((await move("mail_event", null, {}, b)).data).toMatchObject({ version: 1 });
    const client = await connect(b, MAIL);
    expect(await names(b)).toEqual([null, client.id, null, null, null]);
    expect(await end(client.id, b)).toBe("revoked");
  });

  it("decides on what the page showed: another version changes nothing", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    const { version } = await writerOf("mail_event");
    expect(await move("mail_event", second.id, { expected_version: version - 1 })).toEqual({
      outcome: "stale_version",
      current: { row_version: version, fields: { client: first.id } },
    });
    expect((await writerOf("mail_event")).client).toBe(first.id);
  });

  it("cannot name a client without the scope, nor one that is not a connected client of the account", async () => {
    await fresh();
    const [writer, reader] = [await connect(a), await connect(a, ["aidar.context"])];
    const [foreign, ended] = [await connect(b), await connect(a)];
    await end(ended.id);
    const unconnected = await grantClient(db.admin, a, ALL);
    await db.admin.query("update access.client_grant set connected_at = null where client_grant_id = $1", [
      unconnected.id,
    ]);
    const before = await writers();
    expect(await move("mail_event", reader.id)).toEqual({
      outcome: "invalid",
      issues: [{ path: ["client"], reason: "issue.scope_missing" }],
    });
    for (const id of [foreign.id, ended.id, unconnected.id, randomUUID()])
      expect(await move("mail_event", id)).toEqual({ outcome: "not_found" });
    expect(await writers()).toEqual(before);
    expect((await writerOf("mail_event")).client).toBe(writer.id);
    await end(foreign.id, b);
  });
});

describe("a move", () => {
  it("is complete when it is answered: the earlier client is refused and keeps its read tools", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    expect((await tool(first, "report_coverage", report())).outcome).toBe("committed");
    await move("mail_slot", second.id);
    expect(await tool(first, "report_coverage", report())).toEqual({ outcome: "denied" });
    expect(await tool(first, "close_run", run("mail_slot", "09:00"))).toEqual({ outcome: "denied" });
    expect((await context(first)).writer_roles).toEqual(["effects", "mail_event", "morning_brief"]);
    // The function of the other source did not move.
    expect((await tool(first, "submit_event", mail(idOf(a.tenant, "SRC-A-GMAIL")))).outcome).toBe("committed");
    expect(await tool(second, "submit_event", mail(idOf(a.tenant, "SRC-A-GMAIL")))).toEqual({ outcome: "denied" });
  });

  it.each([
    ["report_coverage", report()],
    ["close_run", run("mail_slot", "09:00")],
    ["submit_event", mail("SRC-A-OUTLOOK")],
  ])("waits for a write that %s has begun", async (name, input: Any) => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    if (input.source) input.source.binding = idOf(a.tenant, "SRC-A-OUTLOOK");
    const client = await db.connect("aidar_app");
    let moved = false;
    await client.query("begin");
    await client.query("select set_config('aidar_test.now', $1, true)", [AT]);
    await client.query("select access.begin_request('client', $1, $2, $3)", [
      ...[first.verifier, `mcp:${name}`],
      await everybody(),
    ]);
    const { rows } = await client.query(`select api.${name}($1) as result`, [
      JSON.stringify({ ...repeatable(input), input }),
    ]);
    expect(rows[0].result.outcome).toBe("committed");
    const moving = move("mail_slot", second.id).then((result) => {
      moved = true;
      return result;
    });
    await new Promise((done) => setTimeout(done, 150));
    expect(moved).toBe(false);
    await client.query("commit");
    expect((await moving).outcome).toBe("committed");
  });

  it("wins over a write that arrives while it is made", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    const { version } = await writerOf("mail_slot");
    const person = await db.connect("aidar_app");
    const input = { function: "mail_slot", client: second.id, expected_version: version };
    let writing: Promise<Any> | undefined;
    await asPrincipal(
      person,
      ["user", a.session, "rest:setWriter"],
      async () => {
        await person.query("select api.set_writer($1)", [JSON.stringify({ ...repeatable(input), ...input })]);
        writing = tool(first, "report_coverage", report());
        await new Promise((done) => setTimeout(done, 150));
      },
      "commit",
    );
    expect(await writing).toEqual({ outcome: "denied" });
  });

  it("never gives a function to a client whose access is ending at that moment", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    const person = await db.connect("aidar_app");
    let moving: Promise<Any> | undefined;
    await asPrincipal(
      person,
      ["user", a.session, "rest:revokeClient"],
      async () => {
        await person.query("select api.revoke_client($1)", [
          JSON.stringify({ ...repeatable({ id: second.id }), id: second.id }),
        ]);
        moving = move("mail_slot", second.id);
        await new Promise((done) => setTimeout(done, 150));
      },
      "commit",
    );
    expect(await moving).toEqual({ outcome: "not_found" });
    expect((await writerOf("mail_slot")).client).toBe(first.id);
  });

  it("sees also an end that no route made, such as a replacement or a restore", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    await db.admin.query("begin");
    await db.admin.query("update access.client_grant set revoked_at = now() where client_grant_id = $1", [second.id]);
    const moving = move("mail_slot", second.id);
    await new Promise((done) => setTimeout(done, 150));
    await db.admin.query("commit");
    expect(await moving).toEqual({ outcome: "not_found" });
    expect((await writerOf("mail_slot")).client).toBe(first.id);
  });

  it("leaves the slot that the earlier client began without closure, and the new one has a run of its own", async () => {
    await fresh();
    const [first, second] = [await connect(a), await connect(a)];
    await tool(first, "report_coverage", report());
    await move("mail_slot", second.id);
    expect(await tool(second, "close_run", run("mail_slot", "09:00"))).toEqual({ outcome: "not_found" });
    await tool(second, "report_coverage", report({ read_at: "2027-02-12T09:06:00-05:00" }));
    expect((await tool(second, "close_run", run("mail_slot", "09:00"))).outcome).toBe("committed");
    const { rows } = await db.admin.query(
      "select client_grant_id as id, status, ended_at is not null as ended from ops.run order by ended_at nulls first",
    );
    expect(rows).toEqual([
      { id: first.id, status: "running", ended: false },
      { id: second.id, status: "partial", ended: true },
    ]);
  });
});

describe("more access for the writer", () => {
  const replaceBy = async (scopes: string[]) => {
    await fresh();
    const old = await connect(a);
    const watcher = await connect(a);
    const approval = approvalOf({ scopes, asked: ALL, replaces: old.id });
    expect(await user("decideConnection", "api.approve_connection", approval)).toEqual({ outcome: "approved" });
    expect(await names()).toEqual([old.id, old.id, null, old.id, old.id]); // not before the exchange
    const { code, redirect_uri, code_challenge, resource } = approval;
    const tokens = { access: "11".repeat(32), refresh: "22".repeat(32) };
    await db.admin.query("delete from access.client_token where verifier in (decode($1, 'hex'), decode($2, 'hex'))", [
      tokens.access,
      tokens.refresh,
    ]);
    const args = { code, redirect_uri, code_challenge, resource, client_ref: "sim", ...tokens };
    expect(await callListed(db.app, "access.exchange_code", args)).toMatchObject({ outcome: "issued" });
    const { clients: list } = await clients();
    const next = list.find((one: Any) => ![old.id, watcher.id].includes(one.id)).id;
    return { next };
  };
  it("the new grant takes what it covers in the exchange", async () => {
    const { next } = await replaceBy(ALL);
    expect(await names()).toEqual([next, next, null, next, next]);
  });
  it("what it does not cover has nobody, also with another client that could write", async () => {
    const { next } = await replaceBy(MAIL);
    expect(await names()).toEqual([next, next, null, null, null]);
  });
});

describe("the scope of close_run follows the run", () => {
  it("a client for the mail closes its runs and no brief, and one for the brief the other way round", async () => {
    await fresh();
    const [mailer, author] = [await connect(a, MAIL), await connect(a, ["aidar.context", "aidar.brief.write"])];
    await tool(mailer, "report_coverage", report());
    expect(await tool(author, "close_run", run("mail_slot", "09:00"))).toEqual({ outcome: "denied" });
    expect(await tool(mailer, "close_run", run("morning_brief"))).toEqual({ outcome: "denied" });
    expect((await tool(mailer, "close_run", run("mail_slot", "09:00"))).outcome).toBe("committed");
    expect((await tool(author, "close_run", run("morning_brief"))).outcome).toBe("committed");
    for (const one of [mailer, author]) expect((await context(one)).capabilities.close_run).toBe("available");
  });
  it("a client for approved changes closes no run", async () => {
    await fresh();
    const client = await connect(a, ["aidar.context", "aidar.effects"]);
    const { writer_roles, capabilities } = await context(client);
    expect([writer_roles, capabilities.close_run, capabilities.list_pending_actions]).toEqual([
      ["effects"],
      "blocked",
      "available",
    ]);
    const second = await context(await connect(a, ["aidar.context", "aidar.effects"]));
    expect(second.capabilities).toMatchObject({ list_pending_actions: "blocked", report_effect: "available" });
    await expect(tool(client, "close_run", run("mail_event"))).rejects.toMatchObject({ code: "42501" });
    // Nor does one that may write for the mail but has only the approved changes.
    const other = await connect(a);
    expect((await move("effects", other.id)).outcome).toBe("committed");
    for (const name of ["mail_event", "mail_slot", "morning_brief"]) await move(name, null);
    const { capabilities: now, writer_roles: left } = await context(other);
    expect([left, now.close_run]).toEqual([["effects"], "blocked"]);
  });
});

it("no client names, moves or empties a function", async () => {
  await fresh();
  const client = await connect(a);
  const input = { function: "effects", client: null, expected_version: 1 };
  const route: [string, Buffer, string] = ["client", client.verifier, "rest:setWriter"];
  await expect(
    callApi(db.app, route, "api.set_writer", { ...repeatable(input), ...input }, { mode: "write" }),
  ).rejects.toThrow("no context");
  const other: [string, Buffer, string] = ["client", client.verifier, "mcp:get_context"];
  await expect(
    callApi(db.app, other, "api.set_writer", { ...repeatable(input), ...input }, { mode: "write" }),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(db.app.query("update access.writer_role set left_open = true")).rejects.toMatchObject({ code: "42501" });
});
