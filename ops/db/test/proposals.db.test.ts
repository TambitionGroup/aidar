// PA-02, Data Design 09, "Proposals, revisions and lists" and "Ending a change": where a proposal stands, what each change of
// it came to, and the two counts of Home.
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { type Given, proposalRows } from "./proposal-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { asPrincipal, connectClient, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("proposals");
const NOON = "2027-03-10T12:00:00-05:00";
let owner: Actor;
let made: ReturnType<typeof proposalRows>;
beforeAll(async () => {
  owner = await newWorkspace(db.admin);
  made = proposalRows(db.admin, owner);
  await keepSessions(db.admin);
});

/** One statement as this person, at noon of the day. */
async function read<T = Row>(text: string, values: unknown[] = [], actor = owner): Promise<T[]> {
  await db.app.query("select set_config('aidar_test.now', $1, false)", [NOON]);
  return asPrincipal(
    db.app,
    ["user", actor.session, "rest:getHome"],
    async () => (await db.app.query(text, values)).rows,
  );
}
const stateOf = async (id: string, actor = owner) =>
  (await read("select * from life.proposal_states($1, array[$2]::uuid[])", [NOON, id], actor))[0];
const bucketsOf = async (id: string) =>
  (
    await read<{ bucket: string }>(
      "select bucket from life.record_buckets($1, 'America/Toronto') where object_kind = 'proposal' and object_id = $2 order by 1",
      [NOON, id],
    )
  ).map(({ bucket }) => bucket);

const list = (...attempts: NonNullable<Given["attempts"]>): Given => ({
  ...{ state: "approved", approved: 1, items: attempts.map(() => ({})) },
  attempts: attempts.map((attempt, i) => ({ item: i + 1, ...attempt })),
});
describe("PA-02 the stage of a proposal, and its count on Home", () => {
  const stages: [name: string, given: Given, stage: string, part: string, buckets: string[]][] = [
    ["a list that waits", { items: [{}] }, "awaits_you", "waiting", ["approval_needed", "pending_writeback"]],
    ["an appointment that waits", { kind: "appointment" }, "awaits_you", "waiting", ["approval_needed"]],
    ["one past its day", { kind: "appointment", expires_at: NOON }, "dropped", "closed", []],
    ["one that the job dropped", { kind: "appointment", state: "dropped" }, "dropped", "closed", []],
    ["a rejected one", { kind: "task", state: "rejected" }, "rejected", "closed", []],
    ["a declined one", { kind: "appointment", state: "declined" }, "declined", "closed", []],
    ["one item failed", list({ state: "verified" }, { state: "failed" }), "failed", "failed", ["processing_failures"]],
    [
      "failed before unknown",
      list({ state: "uncertain" }, { state: "failed" }),
      ...(["failed", "failed", ["processing_failures"]] as [string, string, string[]]),
    ],
    [
      "nobody knows",
      list({ state: "uncertain" }, { state: "prepared" }),
      "outcome_unknown",
      "waiting",
      ["pending_writeback"],
    ],
    ["on hold", list({ state: "hold" }), "cannot_be_written", "waiting", ["pending_writeback"]],
    ["all written", list({ state: "verified" }, { state: "verified", wrote: false }), "confirmed", "closed", []],
    [
      "the failed one was closed",
      list({ state: "verified" }, { state: "failed", ended: "closed" }),
      ...(["confirmed", "closed", []] as [string, string, string[]]),
    ],
    [
      "withdrawn, and written all the same",
      { ...list({ state: "verified", ended: "withdrawn", late: true }), state: "withdrawn" },
      ...(["written_late", "failed", ["processing_failures"]] as [string, string, string[]]),
    ],
    [
      "withdrawn",
      { ...list({ state: "prepared", ended: "withdrawn" }), state: "withdrawn" },
      ...(["withdrawn", "closed", []] as [string, string, string[]]),
    ],
    ["an approved entry", { kind: "entry", state: "approved", approved: 1 }, "recorded", "closed", []],
    [
      "an entry that a switch let through",
      { kind: "entry", state: "approved", approved: 1, by: "client" },
      ...(["counted_at_once", "closed", []] as [string, string, string[]]),
    ],
  ];
  it.each(stages)("%s", async (_, given, stage, part, buckets) => {
    const id = await made.proposal(given);
    expect(await stateOf(id)).toMatchObject({ stage, part });
    expect(await bucketsOf(id)).toEqual(buckets);
  });

  it("counts only the latest attempt, and only of the revision that was approved last", async () => {
    const id = await made.proposal({ ...list({ state: "failed" }), revisions: 2 });
    await made.attemptOf(id, { item: 1, attempt: 2, state: "prepared" });
    expect(await bucketsOf(id)).toEqual(["pending_writeback"]);
    // The correction that waits is a proposal again, and the change of revision 1 counts nowhere.
    await db.admin.query("update life.proposal set state = 'proposed' where proposal_id = $1", [id]);
    expect(await stateOf(id)).toMatchObject({ stage: "correction_waits", part: "waiting", drops_at: null });
    expect(await bucketsOf(id)).toEqual(["approval_needed", "pending_writeback"]);
    await made.rows.make("life.proposal_decision", {
      ...{ proposal_id: id, decision_no: 2, revision_no: 2, decision: "approve", actor_kind: "user" },
    });
    await db.admin.query("update life.proposal set state = 'approved' where proposal_id = $1", [id]);
    await made.attemptOf(id, { item: 1, revision: 2, state: "verified" });
    expect(await stateOf(id)).toMatchObject({ stage: "confirmed" });
    expect(await bucketsOf(id)).toEqual([]);
    expect(await read("select * from life.open_change where proposal_id = $1", [id])).toEqual([]);
  });

  it("tells what each item came to", async () => {
    const id = await made.proposal(
      list(
        ...[
          { state: "prepared" as const },
          { state: "verified" as const },
          { state: "verified" as const, wrote: false },
        ],
        ...[
          { state: "hold" as const },
          { state: "failed" as const },
          { state: "uncertain" as const, check: "absent" as const },
        ],
        ...[
          { state: "failed" as const, ended: "moved" as const },
          { state: "hold" as const, ended: "withdrawn" as const },
        ],
        { state: "uncertain", ended: "closed", late: true },
      ),
    );
    const items = await read(
      "select item_no, result, outcome from life.approved_change where proposal_id = $1 order by 1",
      [id],
    );
    expect(items.map(({ result }) => result)).toEqual([
      ...["waiting", "written", "already_done", "blocked", "blocked", "outcome_unknown"],
      ...["needs_approval", "withdrawn", "written_late"],
    ]);
    expect(items.map(({ outcome }) => outcome)).toEqual([null, null, null, null, null, "absent", null, null, null]);
    // What was written or ended is open no more, also while the provider may hold it.
    const open = await read("select item_no from life.open_change where proposal_id = $1 order by 1", [id]);
    expect(open.map(({ item_no }) => item_no)).toEqual([1, 4, 5, 6]);
  });
});

describe("PA-02 who would write it", () => {
  it("says why a change would not be written now, before the approval too", async () => {
    const waiting = await made.proposal({ kind: "calendar_change" });
    const approved = await made.proposal(list({ state: "prepared" }));
    const held = async () => [(await stateOf(waiting))?.held_by, (await stateOf(approved))?.stage];
    expect(await held()).toEqual(["no_writer", "cannot_be_written"]);
    const verifier = await connectClient(db.admin, owner, ["aidar.effects", "aidar.events.read"]);
    const { client_grant_id } = (
      await db.admin.query("select client_grant_id from access.client_token where verifier = $1", [verifier])
    ).rows[0];
    await db.admin.query(
      `insert into access.writer_role (tenant_id, account_id, function, client_grant_id, set_at, set_by) values ($1, $2, 'effects', $3, now(), 'person')
       on conflict (tenant_id, account_id, function) do update set client_grant_id = excluded.client_grant_id`,
      [owner.tenant, owner.account, client_grant_id],
    );
    expect(await held()).toEqual([null, "approved"]);
    const marked = await made.proposal({ kind: "calendar_change", health_subject_id: owner.self });
    expect(await stateOf(marked)).toMatchObject({ held_by: "no_health_right", private: true, private_entry: false });
    const grant = (read: boolean, write: boolean, effects = true) =>
      db.admin.query(
        "update access.client_grant set scopes = $2, health_read_subject_ids = $3, health_write_subject_ids = $4 where client_grant_id = $1",
        [
          client_grant_id,
          [
            ...["aidar.events.read", ...(effects ? ["aidar.effects"] : [])],
            ...[...(read ? ["aidar.health.read"] : []), ...(write ? ["aidar.health.write"] : [])],
          ],
          ...[read ? [owner.self] : [], write ? [owner.self] : []],
        ],
      );
    await grant(true, false);
    expect(await stateOf(marked)).toMatchObject({ held_by: "no_health_right" });
    await grant(true, true);
    expect(await stateOf(marked)).toMatchObject({ held_by: null });
    await grant(false, false, false);
    expect(await held()).toEqual(["client_paused", "cannot_be_written"]);
    await grant(false, false);
    expect(await held()).toEqual([null, "approved"]);
    await db.admin.query("update access.client_grant set revoked_at = now() where client_grant_id = $1", [
      client_grant_id,
    ]);
    // The role of a client that is gone is empty.
    expect(await held()).toEqual(["no_writer", "cannot_be_written"]);
  });

  it("holds a text that was written before the record was marked", async () => {
    const id = await made.proposal({ kind: "calendar_change" });
    await db.admin.query("update life.proposal set health_subject_id = $2 where proposal_id = $1", [id, owner.self]);
    expect(await stateOf(id)).toMatchObject({ held_by: "text_needed" });
  });
});

describe("PA-02 whose proposal it is", () => {
  it("shows an entry to the account that said it only, and says that it was said", async () => {
    const verifier = await connectClient(db.admin, owner, ["aidar.statements.write"]);
    const { client_grant_id } = (
      await db.admin.query("select client_grant_id from access.client_token where verifier = $1", [verifier])
    ).rows[0];
    const said = await made.proposal({ kind: "entry", evidence: await made.told(client_grant_id) });
    const own = await made.proposal({ kind: "task", evidence: await made.told(null) });
    expect([(await stateOf(said))?.said, (await stateOf(own))?.said]).toEqual([true, false]);
    // Another member sees a task that was said, but it is nothing that they said themselves.
    const task = await made.proposal({ kind: "task", evidence: await made.told(client_grant_id) });
    const member = (await seedMember(db.admin, owner, {})) as Actor;
    await keepSessions(db.admin);
    expect([(await stateOf(task))?.said, (await stateOf(task, member))?.said]).toEqual([true, false]);
    await db.admin.query("update life.proposal set owner_account_id = $2 where proposal_id = $1", [
      said,
      (db.seed.actors["U-B1"] as Actor).account,
    ]);
    expect(await stateOf(said)).toBeUndefined();
    expect(await bucketsOf(said)).toEqual([]);
  });

  it("gives no words of one whose sources are gone, unless a person approved it", async () => {
    const evidence = async () => {
      const { evidence_id } = await made.rows.make("source.evidence", {
        kind: "operator_readback",
        availability: "revoked",
      });
      return evidence_id as string;
    };
    const rejected = await made.proposal({ kind: "task", state: "rejected", evidence: await evidence() });
    const approved = await made.proposal({ kind: "task", state: "approved", approved: 1, evidence: await evidence() });
    expect([await stateOf(rejected), (await stateOf(approved))?.stage]).toEqual([undefined, "recorded"]);
  });
});
