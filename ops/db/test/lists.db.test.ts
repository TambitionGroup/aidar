// PA-02, Data Design 09, "A list", "Ending a change" and the standing write-back obligation: what a run may place in a list, what
// never comes twice, and what becomes of the items that a person left out. Nothing of it reaches a provider here.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { itemCalls } from "./item-calls.ts";
import { standIns } from "./part-b.ts";
import { proposalRows } from "./proposal-calls.ts";
import type { Row } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { asPrincipal, callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("lists");
const calls = itemCalls(db);
const DAY = "2027-03-10";
let owner: Actor;
let member: Actor;
type Who = { by: ["user", Buffer, string]; on?: string };
const as = (actor: Actor, on = DAY): Who => ({ by: ["user", actor.session, "rest:changeItem"], on });
const rowsOf = async (text: string, ...values: unknown[]): Promise<Row[]> => (await db.admin.query(text, values)).rows;

/** A workspace of its own for each group of cases, so that no list of another case waits in it. */
async function place() {
  owner = await newWorkspace(db.admin);
  member = (await seedMember(db.admin, owner, {})) as Actor;
  Object.assign(db.seed.actors, { owner, member });
  await keepSessions(db.admin);
}
beforeAll(async () => {
  await standIns(db.admin);
});

type Built = { lists: { proposal: string; revision: number }[]; skipped: { place: number; because: string }[] };
const build = (items: Row[], when: Who = as(owner)) =>
  calls.run<Built>("life.build_lists($1, $receipt)", [JSON.stringify(items)], when);
const file = (ref: string, more: Row = {}): Row => ({
  ...{ writeback_kind: "original_copy", object_kind: "file", object_ref: ref, waiting_since: "2027-03-01" },
  ...{ content: { title: `Copy of ${ref}` }, ...more },
});
/** What a run read long ago. The list takes the value that the record has now. */
const STALE = {
  content: { title: "The date in the list of contracts", carries: ["due_on"], set: { due_on: "1999-01-01" } },
};
const record = (object_id: string, more: Row = {}): Row => ({
  ...{ writeback_kind: "living_file_update", object_kind: "deadline", object_id },
  ...{ content: { title: "The date in the list of contracts", carries: ["due_on"] }, ...more },
});
/** number, object and carried day of each item of one revision */
const itemsOf = async (proposal: string, revision?: number) =>
  (
    await rowsOf(
      `select i.* from life.proposal_item i join life.proposal p using (tenant_id, proposal_id)
       where i.proposal_id = $1 and i.revision_no = coalesce($2, p.current_revision_no) order by i.item_no`,
      proposal,
      revision ?? null,
    )
  ).map((i) => `${i.item_no} ${i.object_ref ?? (i.content as { set: Row }).set.due_on}`);
const stateOf = async (proposal: string) =>
  (
    await rowsOf("select state, current_revision_no as revision from life.proposal where proposal_id = $1", proposal)
  )[0];
const logOf = async (id: string) =>
  (await rowsOf("select change_type from report.daily_log where object_id = $1 order by material_revision", id)).map(
    (l) => l.change_type,
  );
// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely here, and its contract is checked over HTTP.
type Sent = { outcome: string; data: any; issues: any; current: any };
async function decide(id: string, decision: string, more: Row = {}, actor = owner) {
  const revision = (await stateOf(id))?.revision;
  const body = { id, decision, revision, ...more };
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  await keepSessions(db.admin);
  return callApi<Sent>(
    db.app,
    ["user", actor.session, "rest:decideProposal"],
    "api.decide_proposal",
    { request_key: randomUUID(), fingerprint, ...body },
    { now: `${DAY}T12:00:00-05:00`, mode: "write" },
  );
}
const only = (built: Built) => {
  expect(built.lists).toHaveLength(1);
  return built.lists[0] as Built["lists"][number];
};
/** The items of an approved list take the state that a report would give them. */
const report = (proposal: string, item: number, state: string, error: string | null = null) =>
  rowsOf(
    "update life.effect set state = $3, error_class = $4, provider_readback = case $3 when 'verified' then '{}'::jsonb end where proposal_id = $1 and item_no = $2",
    proposal,
    item,
    state,
    error,
  );

describe("the list that waits for a person", () => {
  beforeAll(place);
  let list: string;
  let contract: string;

  it("takes what one run found, a record with its present value and version", async () => {
    contract = await calls.make({ title: "End of the contract", due_on: "2027-06-30" }, as(owner));
    const built = await build([file("a.pdf"), record(contract, STALE)]);
    expect(built.skipped).toEqual([]);
    list = only(built).proposal;
    expect(await itemsOf(list)).toEqual(["1 a.pdf", "2 2027-06-30"]);
    expect(
      (await rowsOf("select * from life.proposal_item where proposal_id = $1 and item_no = 2", list))[0],
    ).toMatchObject({
      record_version: 1,
      waiting_since: new Date(`${DAY}T00:00:00Z`),
    });
    expect((await rowsOf("select * from life.proposal where proposal_id = $1", list))[0]).toMatchObject({
      ...{
        kind: "writeback_list",
        state: "proposed",
        changes_provider: true,
        expires_at: null,
        health_subject_id: null,
      },
    });
    expect(await logOf(list)).toEqual(["proposal.proposed"]);
  });
  it("gets a next revision for what a later run finds, and each item keeps its number", async () => {
    const built = await build([file("a.pdf"), file("b.pdf"), file("b.pdf", { waiting_since: "2027-03-02" })]);
    expect(only(built)).toEqual({ proposal: list, revision: 2 });
    expect(built.skipped).toEqual([{ place: 1, because: "listed" }]);
    expect(await itemsOf(list)).toEqual(["1 a.pdf", "2 2027-06-30", "3 b.pdf"]);
    expect(await itemsOf(list, 1)).toEqual(["1 a.pdf", "2 2027-06-30"]);
    expect(await logOf(list)).toEqual(["proposal.proposed", "proposal.extended"]);
  });
  it("stays as it is when nothing new was found", async () => {
    const built = await build([file("a.pdf"), file("b.pdf"), record(contract)]);
    expect(built.lists).toEqual([]);
    expect(built.skipped.map((s) => s.because)).toEqual(["listed", "listed", "listed"]);
    expect(await stateOf(list)).toEqual({ state: "proposed", revision: 2 });
  });
  it("carries the value of today after the record was corrected, under the same number", async () => {
    await calls.change(contract, { due_on: "2027-07-31" }, as(owner));
    expect((await decide(list, "approve")).current.fields).toMatchObject({ because: "record_changed", items: [2] });
    expect(only(await build([record(contract)]))).toEqual({ proposal: list, revision: 3 });
    expect(await itemsOf(list)).toEqual(["1 a.pdf", "2 2027-07-31", "3 b.pdf"]);
  });
  it("leaves the list alone when a field changed that the change does not carry", async () => {
    await calls.change(contract, { title: "End of the long contract" }, as(owner));
    expect((await build([record(contract)])).skipped).toEqual([{ place: 1, because: "listed" }]);
  });
  it("does not take back what the person left out while it waits for them", async () => {
    expect((await decide(list, "correct", { changes: { left_out: [1] } })).outcome).toBe("committed");
    expect((await build([file("a.pdf")])).skipped).toEqual([{ place: 1, because: "left_out" }]);
    expect(only(await build([file("c.pdf")])).proposal).toBe(list);
    expect(await itemsOf(list)).toEqual(["2 2027-07-31", "3 b.pdf", "4 c.pdf"]);
  });
  it("is closed for new items by the approval, and what was left out is the next list", async () => {
    expect((await decide(list, "approve")).outcome).toBe("committed");
    const lists = await rowsOf(
      "select proposal_id as id, state from life.proposal where tenant_id = $1 order by first_proposed_at, state",
      owner.tenant,
    );
    expect(lists.map((l) => l.state)).toEqual(["approved", "proposed"]);
    const next = lists[1]?.id as string;
    expect(await itemsOf(next)).toEqual(["1 a.pdf"]);
    expect(only(await build([file("d.pdf")])).proposal).toBe(next);
    expect(await itemsOf(next)).toEqual(["1 a.pdf", "2 d.pdf"]);
    expect(await itemsOf(list)).toEqual(["2 2027-07-31", "3 b.pdf", "4 c.pdf"]);
  });
});

describe("what never comes twice", () => {
  beforeAll(place);

  it("waits while an approved change is open, and may come again when it was written", async () => {
    const list = only(await build([file("a"), file("b"), file("c"), file("d")])).proposal;
    await decide(list, "approve");
    await report(list, 1, "failed", "provider_refused");
    await report(list, 2, "uncertain");
    await report(list, 3, "hold", "not_connected");
    const again = ["a", "b", "c", "d"].map((ref) => file(ref));
    expect((await build(again)).skipped.map((s) => s.because)).toEqual(["waits", "waits", "waits", "waits"]);
    await report(list, 4, "verified");
    const built = await build(again);
    expect(built.skipped.map((s) => s.place)).toEqual([1, 2, 3]);
    expect(await itemsOf(only(built).proposal)).toEqual(["1 d"]);
  });
  it("is not proposed again in the version that the person did not want", async () => {
    const id = await calls.make({ title: "Renew the pass", due_on: "2027-05-01" }, as(owner));
    const list = only(await build([file("e"), file("f"), record(id)])).proposal;
    const numbers = (
      await rowsOf(
        "select item_no as no from life.proposal_item where proposal_id = $1 and revision_no = 2 and item_no > 1 order by 1",
        list,
      )
    ).map((r) => r.no as number);
    await decide(list, "approve");
    expect((await decide(list, "withdraw", { items: [numbers[0], numbers[2]] })).outcome).toBe("committed");
    await report(list, numbers[1] as number, "failed", "provider_refused");
    expect((await decide(list, "close", { items: [numbers[1]] })).outcome).toBe("committed");
    const built = await build([file("e"), file("f"), record(id)]);
    expect(built.skipped).toEqual([
      { place: 1, because: "not_wanted" },
      { place: 3, because: "not_wanted" },
    ]);
    const next = only(built).proposal;
    expect(await itemsOf(next)).toEqual(["1 f"]);
    await calls.change(id, { due_on: "2027-05-08" }, as(owner));
    expect(only(await build([record(id)])).proposal).toBe(next);
    expect(await itemsOf(next)).toEqual(["1 f", "2 2027-05-08"]);
  });
  it("is not proposed again after the whole list was rejected, and what was left out before is", async () => {
    await place();
    const list = only(await build([file("g"), file("h")])).proposal;
    await decide(list, "correct", { changes: { left_out: [2] } });
    expect((await decide(list, "reject")).outcome).toBe("committed");
    const built = await build([file("g"), file("h")]);
    expect(built).toEqual({
      lists: [],
      skipped: [
        { place: 1, because: "not_wanted" },
        { place: 2, because: "listed" },
      ],
    });
  });
  it("waits while a provider may hold what was withdrawn", async () => {
    const list = only(await build([file("k")])).proposal;
    const no = (await rowsOf("select max(item_no) as no from life.proposal_item where proposal_id = $1", list))[0]
      ?.no as number;
    await decide(list, "approve");
    await decide(list, "withdraw", { items: [no] });
    await rowsOf(
      "update life.effect set late_open = true, state = 'uncertain' where proposal_id = $1 and item_no = $2",
      list,
      no,
    );
    expect((await build([file("k")])).skipped).toEqual([{ place: 1, because: "waits" }]);
  });
});

describe("records", () => {
  beforeAll(place);

  it("has a list for each marker, and only with the records that the caller may read", async () => {
    const plain = await calls.make({ title: "A" }, as(owner));
    const mine = await calls.make({ title: "B" }, { ...as(owner), marker: [owner.self] });
    const gone = await calls.make({ title: "C" }, as(owner));
    const why = { reason: "Entered twice" };
    await calls.run("life.change_open_item($1, 1, 'withdraw', $2, $receipt, 'changeItem')", [gone, why], as(owner));
    const found = [
      record(plain),
      record(mine),
      record(gone),
      record(randomUUID()),
      file("x", { persons: [owner.self] }),
    ];
    const built = await build(found);
    expect(built.skipped).toEqual([
      { place: 3, because: "withdrawn" },
      { place: 4, because: "not_found" },
    ]);
    const marked = await Promise.all(
      built.lists.map(
        async ({ proposal }) =>
          (
            await rowsOf(
              "select health_subject_id as who, (select count(*)::integer from life.proposal_item i where i.proposal_id = p.proposal_id) as items from life.proposal p where proposal_id = $1",
              proposal,
            )
          )[0],
      ),
    );
    expect(marked).toEqual([
      { who: null, items: 1 },
      { who: owner.self, items: 2 },
    ]);
    // What a later run finds goes into the waiting list of its own marker.
    const later = await build([file("y", { persons: [owner.self] }), file("z")]);
    expect(later.lists.map(({ proposal }) => proposal).sort()).toEqual(
      built.lists.map(({ proposal }) => proposal).sort(),
    );
    const [open, hidden] = built.lists.map(({ proposal }) => proposal) as [string, string];
    expect((await itemsOf(open)).at(-1)).toBe("2 z");
    expect((await itemsOf(hidden)).at(-1)).toBe("3 y");
    const other = await calls.make({ title: "D" }, { ...as(owner), marker: [owner.self] });
    expect(await build([record(other)], as(member))).toEqual({
      lists: [],
      skipped: [{ place: 1, because: "not_found" }],
    });
  });
  it("leaves out a record that changed since the run read it, when the change does not say what it carries", async () => {
    const id = await calls.make({ title: "E" }, as(owner));
    await calls.change(id, { title: "F" }, as(owner));
    const found = record(id, { content: { title: "E" } });
    expect((await build([{ ...found, record_version: 1 }])).skipped).toEqual([{ place: 1, because: "out_of_date" }]);
    expect((await build([{ ...found, record_version: 2 }])).lists).toHaveLength(1);
  });
  it("begins another list after 200 items, because one decision names no more", async () => {
    await place();
    const built = await build(Array.from({ length: 203 }, (_, i) => file(`n-${i}`)));
    const counts = await Promise.all(built.lists.map(async (l) => (await itemsOf(l.proposal)).length));
    expect(counts).toEqual([200, 3]);
    expect(only(await build([file("one more")])).proposal).toBe(built.lists[1]?.proposal);
  });
});

describe("a target that somebody else changed", () => {
  beforeAll(place);

  it("moves the item into the next list, where it counts once, and ends its change here", async () => {
    const list = only(await build([file("a"), file("b")])).proposal;
    await decide(list, "approve");
    await report(list, 1, "verified");
    await report(list, 2, "failed", "target_changed");
    const [effect] = await rowsOf(
      "select effect_id as id from life.effect where proposal_id = $1 and item_no = 2",
      list,
    );
    const move = (id: unknown) =>
      calls.run<Built | null>("life.move_change($1, $2, $receipt)", [id, { title: "Another copy" }], as(owner));
    const next = only((await move(effect?.id)) as Built).proposal;
    expect(next).not.toBe(list);
    expect((await rowsOf("select content from life.proposal_item where proposal_id = $1", next))[0]?.content).toEqual({
      title: "Copy of b",
      found: { title: "Another copy" },
    });
    expect((await rowsOf("select ended_as, state from life.effect where effect_id = $1", effect?.id))[0]).toEqual({
      ended_as: "moved",
      state: "failed",
    });
    expect((await stateOf(list))?.state).toBe("approved");
    expect(await move(effect?.id)).toBeNull();
    const stages = await calls.run<{ stage: string; part: string }[]>(
      "(select jsonb_agg(jsonb_build_object('stage', s.stage, 'part', s.part) order by s.stage) from life.proposal_states(ops.clock_now()) s)",
      [],
      { ...as(owner), receipt: false } as Who,
    );
    expect(stages).toEqual([
      { stage: "awaits_you", part: "waiting" },
      { stage: "confirmed", part: "closed" },
    ]);
  });
});

describe("the standing item", () => {
  beforeAll(place);
  const waiting = async (on = DAY) => {
    await keepSessions(db.admin);
    const body = { group: null, cursor: null };
    const answer = await callApi<Sent>(db.app, ["user", owner.session, "rest:listTasks"], "api.list_tasks", body, {
      now: `${on}T12:00:00-05:00`,
    });
    return answer.data;
  };

  it("is one row, which no list, no search and no count holds", async () => {
    const list = only(await build([file("a"), file("b")])).proposal;
    await build([file("c")]);
    const rows = await rowsOf("select * from life.obligation where tenant_id = $1", owner.tenant);
    expect(rows.map((r) => [r.kind, r.state])).toEqual([["writeback", "open"]]);
    expect((await waiting()).writeback).toBeNull();
    expect((await waiting()).rows).toEqual([]);
    const found = await calls.run<number>(
      "(select count(*)::integer from report.candidates(ops.clock_now(), 'America/Toronto', null, null) c where c.kind = 'obligation')",
      [],
      { ...as(owner), receipt: false } as Who,
    );
    expect(found).toBe(0);
    await decide(list, "approve");
    expect((await waiting()).writeback).toEqual({ count: 3, oldest_on: DAY, priority: null });
  });
  it("has high priority when the oldest change waits for more than seven days", async () => {
    expect((await waiting("2027-03-17")).writeback.priority).toBeNull();
    expect((await waiting("2027-03-18")).writeback.priority).toBe("high");
  });
  it("cannot be made twice", async () => {
    await expect(calls.make({ title: "A second one", kind: "writeback" }, as(owner))).rejects.toThrow(
      /obligation_writeback/,
    );
  });
  it("keeps a second run waiting until the first one has placed its items", async () => {
    const second = await db.connect("aidar_app");
    const text = "select life.build_lists($1, gen_random_uuid())";
    let ended = false;
    await asPrincipal(
      db.app,
      ["user", owner.session, "rest:changeItem"],
      async () => {
        await db.app.query("select life.hold_lists()");
        const run = asPrincipal(second, ["user", owner.session, "rest:changeItem"], async () => {
          await second.query(text, [JSON.stringify([file("z")])]);
          ended = true;
        });
        await new Promise((done) => setTimeout(done, 300));
        expect(ended).toBe(false);
        return () => run;
      },
      "commit",
    ).then((run) => (run as () => Promise<void>)());
    expect(ended).toBe(true);
  });
});

describe("an appointment that nobody confirmed", () => {
  it("is dropped with one line in the log by the next run that ends, and stays dropped from its last moment", async () => {
    await place();
    const made = proposalRows(db.admin, owner);
    const expires_at = "2027-03-09T10:00:00-05:00";
    const late = await made.proposal({ kind: "appointment", title: "Dentist", expires_at });
    const open = await made.proposal({
      kind: "appointment",
      title: "Optician",
      expires_at: "2027-03-11T10:00:00-05:00",
    });
    const private_ = await made.proposal({ kind: "appointment", expires_at, health_subject_id: owner.self });
    const drop = (actor: Actor) => calls.run<number>("life.drop_expired($receipt)", [], as(actor));
    expect(await drop(member)).toBe(1);
    expect(await stateOf(private_)).toMatchObject({ state: "proposed" });
    expect(await drop(owner)).toBe(1);
    expect(await drop(owner)).toBe(0);
    expect([(await stateOf(late))?.state, (await stateOf(open))?.state]).toEqual(["dropped", "proposed"]);
    expect(await logOf(late)).toEqual(["proposal.dropped"]);
    expect(
      await rowsOf("select decision, actor_kind, reason from life.proposal_decision where proposal_id = $1", late),
    ).toEqual([{ decision: "drop", actor_kind: "user", reason: null }]);
    const [closed] = await calls.run<Row[]>(
      "(select jsonb_agg(jsonb_build_object('stage', s.stage, 'at', s.closed_at)) from life.proposal_states(ops.clock_now(), array[$1::uuid]) s)",
      [late],
      { ...as(owner), receipt: false } as Who,
    );
    expect(closed?.stage).toBe("dropped");
    expect(Date.parse(closed?.at as string)).toBe(Date.parse(expires_at));
  });
});
