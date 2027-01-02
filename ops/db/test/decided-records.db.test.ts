// PA-02, where the proposals meet the records that a person enters: what the page of a proposal says about a record beside an
// open item, and that an approval writes it by the same function and with the same questions as its own page.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { DAY } from "./item-calls.ts";
import { type Given, proposalRows } from "./proposal-calls.ts";
import { recordCalls } from "./record-calls.ts";
import type { Row } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("decided_records");
const calls = recordCalls(db);
const as = { as: "owner" };
let owner: Actor;
let made: ReturnType<typeof proposalRows>;
beforeAll(async () => {
  owner = await newWorkspace(db.admin);
  db.seed.actors.owner = owner;
  made = proposalRows(db.admin, owner);
});

// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely here, and its contract is checked over HTTP.
type Sent = { outcome: string; data: any; issues: any; current: any };
const rowsOf = async (text: string, ...values: unknown[]): Promise<Row[]> => (await db.admin.query(text, values)).rows;
async function call(route: string, name: string, body: Row, mode: "read" | "write") {
  await keepSessions(db.admin);
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return callApi<Sent>(
    db.app,
    ["user", owner.session, `rest:${route}`],
    `api.${name}`,
    { request_key: randomUUID(), fingerprint, ...body },
    { now: `${DAY}T12:00:00-05:00`, mode },
  );
}
const decide = (id: string, decision: string, more: Row = {}) =>
  call("decideProposal", "decide_proposal", { id, decision, revision: 1, ...more }, "write");
const pageOf = async (id: string) => (await call("getProposal", "get_proposal", { id }, "read")).data;
const enter = (kind: string, fields: Row) => calls.entered(kind, fields, {}, as);
const said = (entry_type: string, fields: Row, more: Given = {}) =>
  made.proposal({ kind: "entry", entry_type, title: "Sample entry", content: { fields }, ...more });
const versionOf = async (kind: string, id: string) => (await calls.page(kind, id, as)).data.row_version;
const change = async (kind: string, id: string, action: string, fields: Row = {}, before: Row = {}) =>
  made.proposal({
    ...{ kind: "entry", entry_type: "change", title: "Sample change" },
    content: { record: { kind, id, version: await versionOf(kind, id) }, action, fields, before },
  });
const asks = (because: string, more: Row) => ({
  outcome: "stale_version",
  current: expect.objectContaining({ fields: expect.objectContaining({ because, ...more }) }),
});
const expense = (what: string, amount: string, on = "2027-03-01") => ({
  ...{ what, on },
  amount: { amount, currency: "CAD" },
});

describe("PA-02 a proposal about a record beside an open item", () => {
  it("shows an entry what is similar, which is what the approval asks about", async () => {
    const first = await enter("expense", expense("Sample lamp", "41.00"));
    const id = await said("expense", expense("Lamp for the sample room", "41.00", "2027-03-02"));
    const page = await pageOf(id);
    expect(page.similar).toMatchObject([{ kind: "expense", id: first }]);
    expect(page.row.similar).toBe(1);
    expect(await decide(id, "approve")).toMatchObject(asks("similar_exists", { similar: page.similar }));
    expect((await decide(id, "approve", { similar_seen: [first] })).data.became.kind).toBe("expense");
    // Without what makes two of its kind the same, nothing is compared.
    expect((await pageOf(await said("expense", { what: "Sample lamp" }))).similar).toEqual([]);
    expect((await pageOf(await said("event", { person: owner.self }))).similar).toEqual([]);
  });

  it("shows what the record holds now beside what was said", async () => {
    const spent = await enter("expense", expense("Sample chair", "90.00"));
    const contact = await enter("contact", { name: "Sample Neighbour", telephone: "555-0100" });
    const event = await enter("event", { what: "Sample visit to the library", when: "2027-03-02" });
    const fieldOf = async (id: string, field: string) => (await pageOf(id)).fields.find((f: Row) => f.field === field);
    expect(await fieldOf(await change("expense", spent, "correct", { what: "Sample stool" }), "what")).toEqual({
      ...{ field: "what", value: { text: "Sample stool" } },
      now: { text: "Sample chair" },
    });
    expect(
      await fieldOf(await change("contact", contact, "correct", { telephone: "555-0101" }), "telephone"),
    ).toMatchObject({ now: { text: "555-0100" } });
    expect(await fieldOf(await change("event", event, "correct", { when: "2027-03-03" }), "when")).toMatchObject({
      now: { on: "2027-03-02" },
    });
    expect(await fieldOf(await change("event", event, "withdraw"), "state")).toMatchObject({
      now: expect.not.objectContaining({ word: "withdrawn" }),
    });
  });

  it("corrects and withdraws an entry of the log, and a case", async () => {
    const event = await enter("event", { what: "Sample walk in the park", when: "2027-03-04" });
    const corrected = await decide(await change("event", event, "correct", { when: "2027-03-05" }), "approve");
    expect(corrected).toMatchObject({ outcome: "committed", data: { became: { kind: "event", id: event } } });
    expect((await calls.page("event", event, as)).data).toMatchObject({ row_version: 2, state: "entered" });
    expect((await decide(await change("event", event, "withdraw"), "approve")).outcome).toBe("committed");
    expect((await calls.page("event", event, as)).data.state).toBe("withdrawn");

    const open = await enter("case", { what: "Sample leak in the kitchen", when: "2027-03-01" });
    const named = await change("case", open, "correct", { what: "Sample leak in the bathroom" });
    expect((await decide(named, "approve")).outcome).toBe("committed");
    expect((await calls.page("case", open, as)).data.title).toEqual({ text: "Sample leak in the bathroom" });
    expect((await decide(await change("case", open, "withdraw"), "approve")).outcome).toBe("committed");
    expect((await calls.page("case", open, as)).data.state).toBe("withdrawn");
  });

  it("closes a case with its outcome after the person saw what stays open, and corrects the outcome", async () => {
    const id = await enter("case", { what: "Sample claim for the bicycle", when: "2027-03-01" });
    const item = await enter("deadline", { what: "Send the sample photos", due: "2027-04-20", case: id });
    const close = await change("case", id, "close", {
      closed_on: DAY,
      result: "reached",
      outcome: "The sample claim was paid",
      open_items_seen: [item], // what a proposal may not answer for the person
    });
    const short = await change("case", id, "close", { result: "reached" });
    expect((await pageOf(short)).row.missing).toEqual(["closed_on", "outcome"]);
    expect(await decide(short, "approve")).toMatchObject({ outcome: "invalid", issues: [{}, {}] });
    expect(await decide(close, "approve")).toMatchObject(
      asks("open_items", { open_items: [expect.objectContaining({ id: item })] }),
    );
    expect((await decide(close, "approve", { open_items_seen: [item] })).outcome).toBe("committed");
    const stateOf = async () =>
      (await rowsOf('select state, outcome from knowledge."case" where case_id = $1', id))[0] as Row;
    expect(await stateOf()).toEqual({ state: "closed", outcome: "The sample claim was paid" });
    const other = await change("case", id, "correct", { outcome: "The sample claim was paid in part" });
    expect((await pageOf(other)).fields).toMatchObject([
      { field: "outcome", now: { text: "The sample claim was paid" } },
    ]);
    expect((await decide(other, "approve")).outcome).toBe("committed");
    expect(await stateOf()).toEqual({ state: "closed", outcome: "The sample claim was paid in part" });
    expect(await rowsOf("select state from life.obligation where obligation_id = $1", item)).toEqual([
      { state: "open" },
    ]);
  });

  it("asks when a correction would make two records the same", async () => {
    const first = await enter("expense", expense("Sample kettle", "35.00"));
    const second = await enter("expense", expense("Sample toaster", "53.00"));
    const id = await change("expense", second, "correct", { amount: { amount: "35.00", currency: "CAD" } });
    const similar = [expect.objectContaining({ id: first })];
    expect((await pageOf(id)).similar).toEqual(similar);
    expect(await decide(id, "approve")).toMatchObject(asks("similar_exists", { similar }));
    expect((await calls.page("expense", second, as)).data.row_version).toBe(1);
    expect((await decide(id, "approve", { similar_seen: [first] })).data.became.row_version).toBe(2);

    const day = { person: owner.self, when: "2027-03-06" };
    const one = await enter("event", { what: "Sample concert", ...day });
    const two = await enter("event", { what: "Sample concert", person: owner.self, when: "2027-03-07" });
    const moved = await change("event", two, "correct", { when: day.when });
    expect(await decide(moved, "approve")).toMatchObject(
      asks("similar_exists", { similar: [expect.objectContaining({ id: one })] }),
    );
  });

  it("waits for another entry of its kind, and then sees it", async () => {
    const holder = await db.connect("aidar_app");
    await holder.query("begin");
    await holder.query(
      "select pg_advisory_xact_lock(hashtextextended(jsonb_build_array('records', $1::uuid, 'expense')::text, 0))",
      [owner.tenant],
    );
    const waits = async () =>
      (
        await rowsOf(
          "select 1 from pg_locks where locktype = 'advisory' and not granted and database = (select oid from pg_database where datname = current_database())",
        )
      ).length;
    const answer = decide(await said("expense", expense("Sample printer", "210.00")), "approve");
    await expect.poll(waits, { timeout: 5000 }).toBe(1);
    await holder.query("commit");
    expect((await answer).outcome).toBe("committed");
    const second = await said("expense", expense("Sample printer", "210.00"));
    expect((await decide(second, "approve")).outcome).toBe("stale_version");
  });
});
