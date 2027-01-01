// DD-02, Data Design 07, Stale edit (rows A-89 and N231): what a change of no row answers. Not there or not visible is
// NOT_FOUND, another version is STALE_VERSION with the present values, the right version in a state that forbids the
// change is INVALID with the reason, and a row that the caller may read and not change is DENIED. Nothing is changed.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Row, Rows } from "./rows.ts";
import { type Actor, grantHealth } from "./seed.ts";
import { asPrincipal, callApi, errorOf, grantClient, useDatabase } from "./suite.ts";

const db = useDatabase("stale_edit");
let a: Actor;
let b: Actor;
let mine: Rows;
let theirs: Rows;
const person = (id: string) => db.seed.subjects[id] as string;
beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  mine = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  theirs = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
});

type Any = Record<string, never> & { [name: string]: unknown };
const send = (route: string, name: string, args: object) =>
  callApi<Any>(
    db.app,
    ["user", a.session, `rest:${route}`],
    `api.${name}`,
    {
      ...{ request_key: randomUUID(), fingerprint: createHash("sha256").update(JSON.stringify(args)).digest("hex") },
      ...args,
    },
    { mode: "write" },
  );
const one = async (table: string, key: string, id: unknown): Promise<Row> =>
  (await db.admin.query(`select * from ${table} where ${key} = $1`, [id])).rows[0];
const receipts = async () => Number((await db.admin.query("select count(*) as n from ops.receipt")).rows[0].n);
const denials = async () =>
  (
    await db.admin.query(
      `select action, object_kind, object_id, outcome, reason_code, health_subject_id from ops.audit_event
       where outcome = 'denied' order by occurred_at desc, audit_id limit 1`,
    )
  ).rows[0];

type Target = {
  table: string;
  key: string;
  operation: string;
  kind: string;
  make: (rows: Rows, mark?: Row) => Promise<Row>;
  change: (id: unknown, expected_version: number, more?: object) => Promise<Any>;
  /** The state that lets nobody change the row, and what is said about it. */
  ended: Row;
  refusal: { path: string[]; reason: string };
  present: object;
};
const LINE: Target = {
  ...{ table: "ops.exception", key: "exception_id", operation: "close_exception", kind: "exception" },
  make: (rows, mark = {}) =>
    rows.make("ops.exception", { kind: "failed_read", object_kind: "message", owner_account_id: null, ...mark }),
  change: (id, expected_version, more = {}) =>
    send("closeException", "close_exception", { id, expected_version, reason: "handled_elsewhere", ...more }),
  ended: { state: "resolved", closed_at: "2027-01-04T12:00:00Z", closed_reason: "replaced" },
  refusal: { path: ["id"], reason: "issue.not_allowed" },
  present: { state: "open", reason: null, note: null },
};
const CLAIM: Target = {
  ...{ table: "life.meeting_claim", key: "claim_id", operation: "review_claim", kind: "claim" },
  make: async (rows, mark = {}) => {
    // The claim takes its marker from the binding of its note.
    const marker = { health_subject_id: mark.health_subject_id ?? null };
    const binding = await rows.make("source.meeting_binding", marker);
    const evidence = await rows.make("source.evidence", { kind: "meeting_note_revision", ...marker });
    const note = await rows.make("source.meeting_revision", {
      ...{ evidence_id: evidence.evidence_id, meeting_binding_id: binding.meeting_binding_id, ...marker },
    });
    return rows.make("life.meeting_claim", {
      ...{ kind: "action", state: "proposed", meeting_revision_id: note.meeting_revision_id },
      ...mark,
    });
  },
  change: (claim_id, expected_version, more = {}) =>
    send("reviewClaim", "review_claim", { claim_id, expected_version, disposition: "accept", ...more }),
  ended: { state: "superseded" },
  refusal: { path: ["disposition"], reason: "issue.not_allowed" },
  present: { state: "proposed", disposition: null, decided_at: null },
};

describe.each([
  ["a line of the exceptions", LINE],
  ["a claim of a meeting note", CLAIM],
] as [string, Target][])("a change of %s", (_, t) => {
  const unchanged = async (row: Row, work: () => Promise<Any>) => {
    const [before, kept] = [await one(t.table, t.key, row[t.key]), await receipts()];
    const answer = await work();
    expect(await one(t.table, t.key, row[t.key])).toEqual(before);
    expect(await receipts()).toBe(kept);
    return answer;
  };

  it("of another workspace, of a person that the caller may not read, or of nothing says that nothing was found", async () => {
    for (const row of [
      await t.make(theirs),
      await t.make(mine, { health_subject_id: person("S-A4") }),
      { [t.key]: randomUUID() },
      { [t.key]: "00000000-0000-0000-0000-00000000000x" },
    ]) {
      const target = row[t.key] as string;
      if (target.endsWith("x")) expect(await t.change(target, 1)).toEqual({ outcome: "not_found" });
      else expect(await unchanged(row, () => t.change(target, 1))).toEqual({ outcome: "not_found" });
    }
  });

  it("of a person whose health record left the reach of the caller says the same", async () => {
    const [read, write] = [
      await grantHealth(db.admin, a, a, person("S-A4"), "health.read"),
      await grantHealth(db.admin, a, a, person("S-A4"), "health.write"),
    ];
    const row = await t.make(mine, { health_subject_id: person("S-A4") });
    expect(await unchanged(row, () => t.change(row[t.key], 9))).toMatchObject({ outcome: "stale_version" });
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = any ($1)", [[read, write]]);
    expect(await unchanged(row, () => t.change(row[t.key], 1))).toEqual({ outcome: "not_found" });
    expect(await unchanged(row, () => t.change(row[t.key], 9))).toEqual({ outcome: "not_found" });
  });

  it("with another version gives the present version and values", async () => {
    const row = await t.make(mine);
    for (const version of [0, 2, 99])
      expect(await unchanged(row, () => t.change(row[t.key], version))).toEqual({
        outcome: "stale_version",
        current: { row_version: 1, fields: t.present },
      });
  });

  it("with the right version in a state that forbids it names the reason, and with another version the version", async () => {
    const row = await t.make(mine, t.ended);
    expect(await unchanged(row, () => t.change(row[t.key], 1))).toEqual({ outcome: "invalid", issues: [t.refusal] });
    expect(await unchanged(row, () => t.change(row[t.key], 2))).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 1, fields: { state: t.ended.state } },
    });
  });

  it("that the caller may read and not change is denied, whatever the version, with an audit row", async () => {
    const read = await grantHealth(db.admin, a, a, person("S-A4"), "health.read");
    const row = await t.make(mine, { health_subject_id: person("S-A4") });
    for (const version of [1, 9])
      expect(await unchanged(row, () => t.change(row[t.key], version))).toEqual({ outcome: "denied" });
    // The audit row names no object, as every refusal for a missing right.
    expect(await denials()).toEqual({
      ...{ action: t.operation, object_kind: t.kind, object_id: null, outcome: "denied" },
      ...{ reason_code: "not_changeable", health_subject_id: null },
    });
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = $1", [read]);
  });
});

describe("a change of the folders of a source", () => {
  const choice = { state: "active", folders: [], exclusions: [], allowed_locations: [] };
  const look = (id: unknown) => send("previewSource", "preview_source", { id, choice });
  const change = (id: unknown) =>
    send("changeSource", "change_source", { id, choice, expected_version: 1, digest: "", confirmed: [] });
  const source = (mark: Row) => mine.make("source.connection", { kind: "drive", ...mark });

  it("is denied for a person whose record the caller only reads, and finds nothing without that right", async () => {
    const row = await source({ health_subject_id: person("S-A4") });
    for (const ask of [look, change]) expect(await ask(row.connection_id)).toEqual({ outcome: "not_found" });
    const read = await grantHealth(db.admin, a, a, person("S-A4"), "health.read");
    const count = async () =>
      (await db.admin.query("select count(*)::int as n from ops.audit_event where outcome = 'denied'")).rows[0].n;
    const before = await count();
    expect(await look(row.connection_id)).toEqual({ outcome: "denied" });
    expect(await count()).toBe(before); // a look changes nothing, so it leaves no refused write
    expect(await change(row.connection_id)).toEqual({ outcome: "denied" });
    expect(await denials()).toMatchObject({
      ...{ action: "change_source", object_kind: "connection", object_id: null, reason_code: "not_changeable" },
    });
    await db.admin.query("update access.grant set state = 'revoked' where grant_id = $1", [read]);
    for (const gone of [{ state: "removed" }, { owner_account_id: b.account }]) {
      const { connection_id } = await source(gone);
      for (const ask of [look, change]) expect(await ask(connection_id)).toEqual({ outcome: "not_found" });
    }
  });
});

describe("a line that is closed", () => {
  const close = (id: unknown, version: number, reason: string, note?: string) =>
    LINE.change(id, version, { reason, ...(note === undefined ? {} : { note }) });

  it("takes another reason and another note from a person who saw it, and stays closed since the first time", async () => {
    const { exception_id } = await LINE.make(mine);
    expect(await close(exception_id, 1, "handled_elsewhere", "Seen in the mailbox")).toMatchObject({
      data: { row_version: 2, disposition: "closed" },
    });
    const first = await one("ops.exception", "exception_id", exception_id);
    expect(await close(exception_id, 1, "not_needed")).toEqual({
      outcome: "stale_version",
      current: {
        row_version: 2,
        fields: { state: "resolved", reason: "handled_elsewhere", note: "Seen in the mailbox" },
      },
    });
    expect(await close(exception_id, 2, "not_needed")).toMatchObject({
      outcome: "committed",
      data: { exception_id, row_version: 3, disposition: "closed" },
    });
    const { row_xid: _, ...second } = await one("ops.exception", "exception_id", exception_id);
    const { row_xid: __, ...before } = first;
    expect(second).toEqual({ ...before, row_version: 3, closed_reason: "not_needed", closed_note: null });
    const { rows } = await db.admin.query(
      "select outcome, reason_code from ops.audit_event where object_id = $1 order by occurred_at, reason_code",
      [exception_id],
    );
    expect(rows.map((row) => `${row.outcome} ${row.reason_code}`).sort()).toEqual([
      "committed handled_elsewhere",
      "committed not_needed",
    ]);
  });

  it("keeps its version when the same reason and note are sent again", async () => {
    const { exception_id } = await LINE.make(mine);
    await close(exception_id, 1, "not_urgent", "Read");
    expect(await close(exception_id, 2, "not_urgent", "Read")).toMatchObject({
      outcome: "committed",
      data: { row_version: 2, disposition: "closed" },
    });
    expect(await one("ops.exception", "exception_id", exception_id)).toMatchObject({ row_version: 2 });
  });

  it("takes another reason from another member, and never from an AI client", async () => {
    const member = db.seed.actors["U-A2"] as Actor;
    const { exception_id } = await LINE.make(mine, {
      ...{ ...LINE.ended, closed_reason: "not_urgent", closed_by: member.account },
    });
    expect(await close(exception_id, 1, "not_needed")).toMatchObject({ outcome: "committed" });
    expect(await one("ops.exception", "exception_id", exception_id)).toMatchObject({
      ...{ closed_by: member.account, closed_reason: "not_needed", row_version: 2 },
    });
    const { verifier } = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write"]);
    const change = "update ops.exception set closed_reason = 'not_urgent' where exception_id = $1";
    await asPrincipal(db.app, ["client", verifier, "mcp:submit_event"], async () => {
      expect(await errorOf(db.app, change, [exception_id])).toBe("42501");
    });
    await asPrincipal(db.app, ["user", a.session, "rest:closeException"], async () => {
      expect(await errorOf(db.app, change, [exception_id])).toBe("no error");
    });
  });

  it("by Aidar itself, by the filing or by a newer message keeps that reason, whoever asks", async () => {
    for (const closed of [
      { closed_reason: "filed", closed_by: a.account },
      { closed_reason: "replaced", closed_by: a.account },
      { closed_reason: "completed_later", closed_by: null },
    ]) {
      const row = await LINE.make(mine, { ...LINE.ended, ...closed });
      expect(await close(row.exception_id, 1, "not_needed")).toEqual({
        outcome: "invalid",
        issues: [{ path: ["id"], reason: "issue.not_allowed" }],
      });
      const change = "update ops.exception set closed_reason = 'not_needed' where exception_id = $1";
      await expect(db.admin.query(change, [row.exception_id])).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("about an amount that waits, or an unknown place, is answered in another way", async () => {
    for (const more of [
      { kind: "held_message", object_kind: "event", object_id: randomUUID() },
      { kind: "unknown_location", object_kind: "folder" },
    ]) {
      const { exception_id } = await LINE.make(mine, more);
      expect(await close(exception_id, 1, "not_needed")).toEqual({
        outcome: "invalid",
        issues: [{ path: ["id"], reason: "issue.other_way" }],
      });
    }
    const { exception_id } = await LINE.make(mine, { kind: "held_message", object_kind: "message" });
    expect(await close(exception_id, 1, "not_needed")).toMatchObject({ outcome: "committed" });
  });
});

describe("the line of a write that was refused", () => {
  it("names the reason in a column of its own, and the newest reason when the same request is refused again", async () => {
    const scopes = ["aidar.context", "aidar.events.write"];
    const client = await grantClient(db.admin, a, scopes);
    const request_key = randomUUID();
    const refuse = async (reason: string) => {
      await db.app.query("begin");
      const { rows } = await db.admin.query("select array_agg(digest) as list from access.identity");
      await db.app.query("select access.begin_request('client', $1, 'mcp:submit_event', $2)", [
        client.verifier,
        rows[0].list,
      ]);
      await db.app.query("select ops.refuse_write('submit_event', $1, $2, $3)", [{ request_key }, reason, null]);
      await db.app.query("commit");
    };
    const line = async () =>
      (
        await db.admin.query(
          "select reason, next_action from ops.exception where kind = 'refused_write' and source_ref = $1",
          [request_key],
        )
      ).rows;
    await refuse("conflict");
    expect(await line()).toEqual([{ reason: "conflict", next_action: "review.conflict" }]);
    await refuse("stale_version");
    expect(await line()).toEqual([{ reason: "stale_version", next_action: "review.stale_version" }]);
  });
});
