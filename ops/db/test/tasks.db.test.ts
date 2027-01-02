// PA-02, API 05A, GET /tasks and GET /tasks/{id}, with Data Design 09, "State of an open item", and 17: the open items and the
// dated rows that a person sees, in the order and with the counts of the page.
import { randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("tasks");
const who = (id: string) => db.seed.actors[id] as Actor;
const person = (id: string) => db.seed.subjects[id] as string;
const { session, run, said, make, change, end, reopen } = itemCalls(db);
const made: Record<string, Rows> = {};
beforeAll(async () => {
  await keepSessions(db.admin);
  for (const id of ["U-A1", "U-A2", "U-B1"]) {
    made[id] = new Rows(db.admin, { tenant_id: who(id).tenant, actor: who(id).account });
  }
});
const rowsOf = (id = "U-A1") => made[id] as Rows;

type TaskRow = Row & { id: string; title: { text?: string; neutral_key?: string } };
type List = {
  next_cursor: string | null;
  data: { group: string; numbers: Record<string, number>; writeback: Row | null; rows: TaskRow[] };
};
type Page = {
  outcome?: string;
  data: { row: TaskRow; steps: Row; versions: Row[]; earlier: Row | null; next: Row | null };
};
const NOON = "2027-03-10T12:00:00-05:00";
type Asked = { as?: string; now?: string; cursor?: string };
const list = async (group?: string, { as = "U-A1", now = NOON, cursor }: Asked = {}) => {
  await keepSessions(db.admin);
  return callApi<List>(
    db.app,
    ["user", who(as).session, "rest:listTasks"],
    "api.list_tasks",
    { group, cursor },
    { now },
  );
};
const task = async (id: string, { as = "U-A1", now = NOON }: Asked = {}) => {
  await keepSessions(db.admin);
  return callApi<Page>(db.app, ["user", who(as).session, "rest:getTask"], "api.get_task", { id }, { now });
};
const rowOf = async (id: string, asked?: Asked) => (await task(id, asked)).data.row;
const titles = ({ data }: List) => data.rows.map((row) => row.title.text ?? row.title.neutral_key);

/** An entry with its version, as a document or a calendar gives it. */
async function entry(values: Row, version: Row = {}, as = "U-A1"): Promise<string> {
  const { event_id } = await rowsOf(as).make("life.event", { kind: "appointment", state: "confirmed", ...values });
  await rowsOf(as).make("life.event_version", {
    ...{ event_id, version_no: 1, title: "Sample entry", state: values.state ?? "confirmed", fields: "{}" },
    ...version,
  });
  return event_id as string;
}
const remind = (event_id: string, remind_on: string, more: Row = {}, as = "U-A1") =>
  rowsOf(as).make("life.reminder", { event_id, remind_on, ...more });

describe("the dated rows of FX-DATES", () => {
  type Dated = Row & {
    id: string;
    date: string;
    label: string;
    reminders: string[];
    lead_days: number[];
    amount?: string;
  };
  const fixture = loadFixtures().get("FX-DATES") as unknown as { as_of: string; rows: Dated[] };
  const KINDS: Record<string, string> = { "annual fee": "bill", "membership renewal": "bill" };
  const ids = new Map<string, string>();
  const at = (day: string) => ({ as: "U-B1", now: `${day}T12:00:00-04:00` });
  beforeAll(async () => {
    const by = session("U-B1");
    for (const row of fixture.rows) {
      const kind = KINDS[row.type as string] ?? (row.type as string).replaceAll(" ", "_");
      const values = {
        title: row.label,
        kind,
        due_on: row.date,
        ...(row.amount && { amount: row.amount, currency: "CAD" }),
      };
      const id = await make(values, { by, on: "2027-03-01", marker: kind === "health" ? [who("U-B1").self] : null });
      for (const [i, remind_on] of row.reminders.entries()) {
        await rowsOf("U-B1").make("life.reminder", {
          ...{ obligation_id: id, event_id: null, remind_on, for_date: row.date, lead_days: row.lead_days[i] },
        });
      }
      if (row.status === "done") await end(id, "done", { by, on: "2027-03-12" });
      ids.set(row.id, id);
    }
  });

  it("have the published flags on the day of the fixture", async () => {
    for (const row of fixture.rows) {
      const read = await rowOf(ids.get(row.id) as string, at(fixture.as_of));
      expect([row.id, read.days_left, read.in_lead_window, read.due_within_30_days, read.overdue]).toEqual([
        ...[row.id, row.days_left, row.inside_lead_window, row.due_within_30_days, row.overdue],
      ]);
      expect([row.id, read.date_state, read.due]).toEqual([row.id, row.status, row.date]);
      if (row.status !== "done") {
        expect([row.id, read.remind_on]).toEqual([row.id, row.reminders.find((day) => day >= fixture.as_of)]);
      }
      if (row.amount) expect(read.amount).toEqual({ amount: row.amount, currency: "CAD" });
    }
  });

  it("stand in the list with the nearest date first, and count in every group", async () => {
    const all = await list(undefined, at(fixture.as_of));
    const open = fixture.rows.filter((row) => row.status !== "done");
    expect(all.data.rows.map((row) => row.due)).toEqual(open.map((row) => row.date).sort());
    const soon = open.filter((row) => row.due_within_30_days);
    expect(all.data.numbers).toEqual({
      ...{ all: open.length, due_30: soon.length, overdue: 0, waiting: 0, closed: fixture.rows.length - open.length },
    });
    expect((await list("due_30", at(fixture.as_of))).data.rows.map((row) => row.id)).toEqual(
      soon.map((row) => ids.get(row.id)),
    );
    expect((await list("closed", at(fixture.as_of))).data.rows.map((row) => row.date_state)).toEqual(["done"]);
  });

  it("go into their lead time on the day of the first reminder, and are over after the date and never done by it", async () => {
    const id = ids.get("DT-22") as string;
    expect((await rowOf(id, at("2027-03-20"))).date_state).toBe("watching");
    expect(await rowOf(id, at("2027-03-21"))).toMatchObject({ date_state: "reminder", remind_on: "2027-03-21" });
    expect(await rowOf(id, at("2027-04-14"))).toMatchObject({ date_state: "reminder", in_lead_window: true });
    expect(await rowOf(id, at("2027-04-20"))).toMatchObject({ date_state: "reminder", overdue: false, days_left: 0 });
    expect(await rowOf(id, at("2027-04-21"))).toMatchObject({
      ...{ date_state: "lapsed", overdue: true, state: "open", in_lead_window: false, days_left: -1 },
    });
  });
});

describe("the list", () => {
  it("puts the day first, then the priority, the time and the age, and what has no date last", async () => {
    const as = "U-A2";
    const by = session(as);
    for (const [title, values] of Object.entries({
      "no date, high": { priority: "high" },
      "no date": {},
      "the 20th, low": { due_on: "2027-03-20", priority: "low" },
      "the 20th, none": { due_on: "2027-03-20" },
      "the 20th, medium at 16": { due_at: "2027-03-20T16:00:00-04:00", priority: "medium" },
      "the 20th, medium at 9": { due_at: "2027-03-20T09:00:00-04:00", priority: "medium" },
      "the 20th, high": { due_on: "2027-03-20", priority: "high" },
      "at 23:30 on the 19th": { due_at: "2027-03-19T23:30:00-04:00", priority: "low" },
      "past, and waits": { due_on: "2027-03-01", waiting_on: "The shop", next_review_on: "2027-03-12" },
    })) {
      await make({ title, ...values }, { by });
    }
    const all = await list(undefined, { as });
    expect(titles(all)).toEqual([
      ...[
        "past, and waits",
        "at 23:30 on the 19th",
        "the 20th, high",
        "the 20th, medium at 9",
        "the 20th, medium at 16",
      ],
      ...["the 20th, none", "the 20th, low", "no date, high", "no date"],
    ]);
    expect(all.data).toMatchObject({ group: "all", writeback: null });
    expect(all.data.numbers).toEqual({ all: 9, due_30: 6, overdue: 1, waiting: 1, closed: 0 });
    expect(titles(await list("overdue", { as }))).toEqual(["past, and waits"]);
    expect((await list("waiting", { as })).data.rows[0]).toMatchObject({
      waiting: { on: "The shop", since: "2027-03-10", next_review_on: "2027-03-12", last_check_at: null },
      ...{ state: "waiting", overdue: true, next_action: { kind: "check_response" }, store: "open_item", type: null },
    });
    // A day later the time of the afternoon has passed.
    const late = await list("overdue", { as, now: "2027-03-20T12:00:00-04:00" });
    expect(titles(late)).toEqual(["past, and waits", "at 23:30 on the 19th", "the 20th, medium at 9"]);
  });

  it("shows 50 rows at a time, and the place of a row that is gone is stale", async () => {
    const as = "U-A2";
    const by = session(as);
    const before = (await list(undefined, { as })).data.numbers.all as number;
    const ids: string[] = [];
    for (let i = 0; i < 52; i++) {
      ids.push(await make({ title: `Page ${i}`, due_on: `2028-01-${String((i % 28) + 1).padStart(2, "0")}` }, { by }));
    }
    const first = await list(undefined, { as });
    expect([first.data.rows.length, first.data.numbers.all]).toEqual([50, before + 52]);
    const second = await list(undefined, { as, cursor: first.next_cursor as string });
    expect([second.data.rows.length, second.next_cursor]).toEqual([before + 2, null]);
    const seen = new Set([...first.data.rows, ...second.data.rows].map((row) => row.id));
    expect(seen.size).toBe(before + 52);
    const last = first.data.rows.at(-1) as TaskRow;
    await end(last.id, "done", { by });
    expect(await list(undefined, { as, cursor: first.next_cursor as string })).toEqual({ outcome: "stale_cursor" });
    expect(await list(undefined, { as, cursor: "t1.nothing" })).toEqual({ outcome: "stale_cursor" });
  });

  it("names what was closed with the newest first, who did it and why", async () => {
    const as = "U-B1";
    const by = session(as);
    const now = "2027-05-10T12:00:00-04:00";
    const on = (day: string) => ({ by, on: `${day}T09:00:00-04:00` });
    const paid = await make({ title: "Paid" }, on("2027-05-01"));
    const gone = await make({ title: "Not needed", due_on: "2027-05-30" }, on("2027-05-01"));
    const wrong = await make({ title: "Twice" }, on("2027-05-01"));
    await end(paid, "done", { ...on("2027-05-09"), day: "2027-05-03" });
    await run(
      "life.end_item($1, 'cancelled', null, 'The trip is off', null, $receipt, 'change_item', true)",
      [gone],
      on("2027-05-08"),
    );
    await run("life.withdraw_item($1, 'Entered twice', null, $receipt, 'change_item')", [wrong], on("2027-05-09"));
    const { data } = await list("closed", { as, now });
    expect(data.rows.slice(0, 2)).toMatchObject([
      {
        ...{ title: { text: "Not needed" }, state: "cancelled", date_state: "retired", next_action: null },
        closed: { on: "2027-05-08", by: "user", self: true, reason: "The trip is off", evidence: null },
      },
      { title: { text: "Paid" }, state: "done", closed: { on: "2027-05-03", by: "user", self: true, reason: null } },
    ]);
    expect(data.rows.every((row) => !("opens" in row))).toBe(true);
    for (const group of ["all", "closed"]) expect(titles(await list(group, { as, now }))).not.toContain("Twice");
  });

  it("is that of one workspace, and only for who is signed in there", async () => {
    const id = await make({ title: "Mine" });
    expect(titles(await list(undefined, { as: "U-B1" }))).not.toContain("Mine");
    expect(await task(id, { as: "U-B1" })).toEqual({ outcome: "not_found" });
    expect(await task(randomUUID())).toEqual({ outcome: "not_found" });
    expect(await task("no id")).toEqual({ outcome: "not_found" });
  });
});

describe("an item about somebody's health", () => {
  it("has neutral words for who may read it, and is not there for others", async () => {
    const values = {
      title: "Ask about the dose",
      due_on: "2027-03-18",
      amount: 20,
      currency: "CAD",
      waiting_on: "The clinic",
    };
    const id = await make(values, { marker: [who("U-A1").self, person("S-A3")] });
    await run("life.end_item($1, 'cancelled', null, 'The dose is settled', null, $receipt, 'change_item', true)", [id]);
    const closed = await task(id);
    expect(closed.data.row).toMatchObject({ state: "cancelled", closed: { reason: null, self: true } });
    expect(JSON.stringify([closed, await list("closed")])).not.toMatch(/dose|clinic/i);
    await reopen(id);
    await change(id, { waiting_on: "The clinic" });
    const { data } = await task(id);
    expect(data.row).toMatchObject({
      title: { neutral_key: "title.health_follow_up" },
      ...{ type: "health", amount: null, waiting: { on: null }, next_action: { kind: "open_in_health" } },
      opens: { kind: "item", id },
    });
    expect((data.row.person as string).split(", ")).toHaveLength(2);
    expect(JSON.stringify(data)).not.toMatch(/dose|clinic/i);
    expect(data.versions.map((version) => (version.change as Row).key)).toEqual([
      ...["item.corrected", "item.reopened", "item.cancelled", "item.entered"],
    ]);

    // Somebody who sees one of the two persons sees nothing of it.
    for (const [name, persons] of Object.entries({ one: [person("S-A3")], both: [person("S-A3"), who("U-A1").self] }))
      db.seed.actors[name] = (await seedMember(db.admin, who("U-A1"), { "health.read": persons })) as Actor;
    expect(await task(id, { as: "one" })).toEqual({ outcome: "not_found" });
    const { data: seen } = await task(id, { as: "both" });
    expect(seen.row.id).toBe(id);
    // Reading without writing allows no step.
    expect(JSON.stringify(seen.steps)).not.toContain("true");
  });
});

describe("a dated row without an open item", () => {
  it("is an entry with a date or a reminder that no item stands for", async () => {
    const warranty = await entry(
      { kind: "document", subject_id: null },
      { title: "Warranty of the boiler", due_on: "2027-03-25" },
    );
    await remind(warranty, "2027-03-15", { for_date: "2027-03-25", lead_days: 10 });
    const row = (await list()).data.rows.find((one) => one.id === warranty);
    expect(row).toMatchObject({
      ...{ kind: "date", store: "date", state: null, date_state: "watching", due: "2027-03-25", days_left: 15 },
      ...{ title: { text: "Warranty of the boiler" }, remind_on: "2027-03-15", record_id: warranty, overdue: false },
      ...{ next_action: null, closed: null, due_within_30_days: true, priority: null },
    });
    const page = await task(warranty);
    expect(page.data).toMatchObject({
      versions: [],
      earlier: null,
      next: null,
      row: { id: warranty },
      made_from: null,
    });
    expect(JSON.stringify(page.data.steps)).not.toContain("true");
    expect(page.data.steps).toMatchObject({ repeat: { allowed: false } });

    // With an item it is a row of that item, also when it was done.
    const id = await make({ title: "Book the service", event_id: warranty, due_on: "2027-03-20" });
    const open = (await list()).data.rows;
    expect([open.some((one) => one.id === warranty), open.some((one) => one.id === id)]).toEqual([false, true]);
    expect((await task(warranty)).data.row).toMatchObject({ id, kind: "item", record_id: warranty, store: "record" });
    await end(id);
    expect((await list()).data.rows.some((one) => one.id === warranty)).toBe(false);
    expect((await task(warranty)).data.row).toMatchObject({ id, state: "done" });

    // A withdrawn item stands for nothing.
    await run("life.withdraw_item($1, 'Test', null, $receipt, 'change_item')", [id]);
    expect((await task(warranty)).data.row).toMatchObject({ id: warranty, kind: "date" });
  });

  it("is none without both, and none for an entry that is over, cancelled, withdrawn, a case, or made for an item", async () => {
    const now = "2027-03-10T12:00:00-05:00";
    const shown = {
      "ends today at 13": await entry(
        {},
        { starts_at: "2027-03-10T10:00:00-05:00", ends_at: "2027-03-10T13:00:00-05:00" },
      ),
      "whole days until today": await entry(
        { kind: "calendar_entry" },
        { fields: JSON.stringify({ first: "2027-03-08", last: "2027-03-10" }) },
      ),
      "was due 30 days ago": await entry({ kind: "document" }, { due_on: "2027-02-08" }),
    };
    const hidden = {
      "ended at 11": await entry({}, { starts_at: "2027-03-10T10:00:00-05:00", ends_at: "2027-03-10T11:00:00-05:00" }),
      "whole days until yesterday": await entry(
        { kind: "calendar_entry" },
        { fields: JSON.stringify({ first: "2027-03-08", last: "2027-03-09" }) },
      ),
      "was due 31 days ago": await entry({ kind: "document" }, { due_on: "2027-02-07" }),
      cancelled: await entry({ state: "cancelled" }, { due_on: "2027-03-20" }),
      withdrawn: await entry({ state: "withdrawn" }, { due_on: "2027-03-20" }),
      case: await entry({ kind: "case", state: "active" }, { due_on: "2027-03-20" }),
    };
    for (const id of Object.values({ ...shown, ...hidden })) await remind(id, "2027-03-01");
    const plain = await entry({}, { starts_at: "2027-03-12T10:00:00-05:00" });
    const item = await make({ title: "With an event of its own", due_on: "2027-03-20" });
    const own = await run("life.item_event($1, null, $receipt)", [item]);
    const seen = new Set((await list(undefined, { now })).data.rows.map((row) => row.id));
    for (const [name, id] of Object.entries(shown)) expect([name, seen.has(id)]).toEqual([name, true]);
    for (const [name, id] of Object.entries({ ...hidden, plain, own }))
      expect([name, seen.has(id)]).toEqual([name, false]);
    expect((await rowOf(shown["was due 30 days ago"])).date_state).toBe("lapsed");
    expect(await rowOf(shown["whole days until today"])).toMatchObject({ due: "2027-03-08", type: "appointment" });
    expect((await rowOf(own)).id).toBe(item);
    expect(await task(plain)).toEqual({ outcome: "not_found" });
  });
});

describe("what a row says besides", () => {
  it("names the case, the repetition with its ground, and the task at a provider", async () => {
    const case_id = await entry({ kind: "case", state: "active" }, { title: "Moving house" });
    await rowsOf().make("knowledge.case", { case_id });
    const statement = await said("U-A1", "2027-03-02T23:30:00-05:00");
    const id = await make({
      ...{ title: "Change the filter", due_on: "2027-04-01", case_id, repeat_every: 3, repeat_unit: "month" },
      ...{ repeat_from: "done", repeat_evidence_id: statement },
    });
    const event = await run("life.item_event($1, null, $receipt)", [id]);
    const { connection_id } = await rowsOf().make("source.connection", {
      ...{ kind: "tasks", provider: "google", account_alias: "Synthetic Tasks" },
    });
    await rowsOf().make("life.external_target", {
      ...{ event_id: event, purpose: "task", provider: "google", target_ref: connection_id, state: "active" },
    });
    expect(await rowOf(id)).toMatchObject({
      case: { id: case_id, title: { text: "Moving house" } },
      repeats: { every: 3, unit: "month", from: "done", stated: { by: "person", on: "2027-03-02" } },
      provider: { source_alias: "Synthetic Tasks", task_open: true, last_read_at: null },
      ...{ store: "case", record_id: null, possibly_same: null, said_through: null, difference_open: false },
    });
  });

  it("takes the one amount of its record when it has none of its own", async () => {
    const event_id = await entry({ kind: "document" }, { due_on: "2027-04-02" });
    const amount = async (value: string, currency = "CAD") => {
      const { evidence_id } = await rowsOf().make("source.evidence", {});
      await rowsOf().make("life.event_evidence", {
        event_id,
        evidence_id,
        role: "support",
        amount: value,
        currency,
      });
    };
    await amount("1284.00");
    const id = await make({ event_id, due_on: "2027-04-02" });
    expect((await rowOf(id)).amount).toEqual({ amount: "1284.00", currency: "CAD" });
    await change(id, { amount: 1300, currency: "CAD" });
    expect((await rowOf(id)).amount).toEqual({ amount: "1300.00", currency: "CAD" });
    await change(id, { amount: null, currency: null });
    await amount("99.00", "USD");
    expect((await rowOf(id)).amount).toBeNull();
  });

  it("says that another open item may be the same one when the number of the contract is missing on one side", async () => {
    const policy = { kind: "policy_renewal", issuer: "Synthetic Insurance" };
    const first = await entry({ ...policy, instance_ref: "SYN-1" }, { title: "Renewal 2027", due_on: "2027-03-05" });
    const repeats = { repeat_every: 12, repeat_unit: "month", repeat_from: "due", repeat_evidence_id: await said() };
    const item = await make({ title: "Renew", event_id: first, due_on: "2027-03-05", ...repeats });
    const { next_item } = await end(item);
    const same = async (values: Row, due_on: string) => {
      const event_id = await entry({ ...policy, ...values }, { title: "Renewal 2028", due_on });
      return rowOf(await make({ title: "Renewal 2028", event_id, due_on }));
    };
    expect((await same({}, "2028-03-10")).possibly_same).toEqual({ id: next_item?.id, title: { text: "Renew" } });
    expect((await same({ instance_ref: "SYN-2" }, "2028-03-10")).possibly_same).toBeNull();
    expect((await same({ issuer: "Another one" }, "2028-03-10")).possibly_same).toBeNull();
    expect((await same({}, "2028-06-10")).possibly_same).toBeNull();
    expect((await rowOf(next_item?.id as string)).possibly_same).toBeNull();
  });
});

describe("changes that no provider has yet", () => {
  it("are one row above the list, with the age of the oldest and the priority that the person gave", async () => {
    const as = "U-B1";
    const proposal = async (state: string, recorded_at: string, more: Row = {}) => {
      const { proposal_id } = await rowsOf(as).make("life.proposal", {
        kind: "calendar",
        state: "approved",
        changes_provider: true,
      });
      await rowsOf(as).make("life.proposal_revision", { proposal_id, revision_no: 1 });
      await rowsOf(as).make("life.proposal_decision", {
        ...{ proposal_id, decision_no: 1, revision_no: 1, decision: "approve", actor_kind: "user" },
      });
      const attempt = (attempt_no: number, state: string, more: Row) =>
        rowsOf(as).make("life.effect", {
          ...{
            proposal_id,
            revision_no: 1,
            item_no: 0,
            attempt_no,
            state,
            recorded_at,
            external_target_id: null,
            writeback_kind: "original_copy",
            ...more,
          },
          ...(state === "failed" && { error_class: "provider" }),
          ...(state === "verified" && { provider_readback: "{}" }),
        });
      await attempt(1, state, more);
      return { proposal_id, attempt };
    };
    await proposal("prepared", "2027-03-08T23:30:00-05:00");
    await proposal("verified", "2027-03-01T10:00:00-05:00");
    await proposal("prepared", "2027-03-02T10:00:00-05:00", {
      ended_at: "2027-03-03T10:00:00-05:00",
      ended_as: "withdrawn",
    });
    const failed = await proposal("failed", "2027-03-07T10:00:00-05:00");
    await failed.attempt(2, "uncertain", { recorded_at: "2027-03-09T10:00:00-05:00" });
    const settled = await proposal("uncertain", "2027-03-06T10:00:00-05:00");
    await settled.attempt(2, "verified", { recorded_at: "2027-03-09T10:00:00-05:00" });
    expect((await list(undefined, { as })).data.writeback).toEqual({
      count: 2,
      oldest_on: "2027-03-07",
      priority: null,
    });
    const standing = await rowsOf(as).make("life.obligation", {
      ...{
        kind: "writeback",
        domain: "personal",
        title: "Waiting changes",
        state: "open",
        priority: "high",
        event_id: null,
      },
    });
    const { data } = await list(undefined, { as });
    expect(data.writeback).toEqual({ count: 2, oldest_on: "2027-03-07", priority: "high" });
    expect(data.rows.some((row) => row.id === standing.obligation_id)).toBe(false);
    expect((await task(standing.obligation_id as string, { as })).data.steps).toMatchObject({
      ...{ correct: { allowed: false }, priority: { allowed: true }, waiting: { allowed: false } },
      ...{
        done: { allowed: false, needs: "pending_writeback" },
        cancel: { allowed: false },
        withdraw: { allowed: false },
      },
    });
  });
});

describe("one item", () => {
  it("has its versions with what changed from one to the next, and the items before and after it", async () => {
    const case_id = await entry({ kind: "case", state: "active" }, { title: "The garden" });
    await rowsOf().make("knowledge.case", { case_id });
    const id = await make({ title: "Cut the hedge", due_on: "2027-03-12", remind_on: "2027-03-11" });
    await change(id, {
      ...{ title: "Cut the hedges", kind: "contract", due_on: "2027-03-13", amount: 118.4, currency: "CAD", case_id },
      ...{ repeat_every: 2, repeat_unit: "week", repeat_from: "due", repeat_evidence_id: await said() },
    });
    await change(
      id,
      { waiting_on: "The neighbour", next_review_on: "2027-03-17", priority: "low" },
      undefined,
      "waiting",
    );
    const { next_item } = await end(id, "done", { day: "2027-03-10" });
    const { data } = await task(id);
    const fields = (version: Row) =>
      (version.fields as { label_key: string; before: string | null; after: string | null }[]).map(
        (field) => `${field.label_key.slice(5)}: ${field.before} > ${field.after}`,
      );
    expect(
      data.versions.map((one) => [one.row_version, (one.change as Row).key, one.actor, one.self, fields(one)]),
    ).toEqual([
      [
        4,
        "item.done",
        "user",
        true,
        ["reminder: 2027-03-12 > null", "state: waiting > done", "done_on: null > 2027-03-10"],
      ],
      [
        ...[3, "item.waiting", "user", true],
        [
          ...["priority: null > low", "waiting_on: null > The neighbour", "waiting_since: null > 2027-03-10"],
          ...["next_review: null > 2027-03-17", "state: open > waiting"],
        ],
      ],
      [
        ...[2, "item.corrected", "user", true],
        [
          ...["title: Cut the hedge > Cut the hedges", "type: null > contract", "due: 2027-03-12 > 2027-03-13"],
          ...[
            "reminder: 2027-03-11 > 2027-03-12",
            "amount: null > 118.40 CAD",
            "repeats: null > 2 week due",
            "case: null > The garden",
          ],
        ],
      ],
      [1, "item.entered", "user", true, []],
    ]);
    expect([data.earlier, data.next]).toEqual([null, { id: next_item?.id, due: "2027-03-27" }]);
    expect((await task(next_item?.id as string)).data).toMatchObject({
      earlier: { id, due: "2027-03-13" },
      next: null,
    });
  });

  it("shows what it said before its first change as the way it was recorded, by nobody", async () => {
    const seeded = await rowsOf().make("life.obligation", {
      ...{ title: "From a document", state: "open", kind: "follow_up", domain: "personal", due_on: "2027-04-01" },
      ...{ event_id: null, created_at: "2027-02-01T10:00:00-05:00" },
    });
    const id = seeded.obligation_id as string;
    const recorded = {
      row_version: 1,
      actor: "job",
      self: false,
      change: { key: "item.recorded" },
      fields: [],
      reason: null,
    };
    const before = (await task(id)).data.versions;
    expect(before).toMatchObject([recorded]);
    await change(id, { priority: "high" }, undefined, "priority_changed");
    const after = (await task(id)).data.versions;
    expect(after).toMatchObject([{ row_version: 2, change: { key: "item.priority_changed" } }, recorded]);
    expect(Date.parse(after[1]?.recorded_at as string)).toBe(Date.parse("2027-02-01T10:00:00-05:00"));
  });

  it("offers the steps that its state and its record allow", async () => {
    const steps = async (id: string) => {
      const all = (await task(id)).data.steps as Record<string, Row>;
      return Object.entries(all)
        .flatMap(([name, step]) => (step.allowed ? [name] : []))
        .sort()
        .join(" ");
    };
    const own = await make({ due_on: "2027-03-20" });
    expect(await steps(own)).toBe("cancel correct done priority repeat waiting withdraw");
    await end(own);
    expect(await steps(own)).toBe("reopen withdraw");
    await run("life.withdraw_item($1, 'Entered twice', null, $receipt, 'change_item')", [own]);
    expect(await steps(own)).toBe("");
    expect((await rowOf(own)).closed).toMatchObject({ reason: "Entered twice", self: true });
    const event_id = await entry({ kind: "document" }, { due_on: "2027-03-20" });
    expect(await steps(await make({ event_id }))).toBe("cancel done priority waiting"); // no date, so nothing can repeat
    const dated = await entry({ kind: "document" }, { due_on: "2027-03-20" });
    expect(await steps(await make({ event_id: dated, due_on: "2027-03-20", kind: "bill" }))).toContain("repeat");
    const bought = await make({
      kind: "invoice",
      repeat_every: 1,
      repeat_unit: "month",
      repeat_from: "due",
      repeat_evidence_id: await said(),
      due_on: "2027-03-20",
    });
    expect(await steps(bought)).toBe("cancel correct priority repeat waiting withdraw");
    expect((await task(bought)).data.steps).toMatchObject({
      ...{ done: { needs: "settlement" }, cancel: { scope_needed: true } },
    });
    const asks = await rowsOf().make("life.obligation", {
      ...{ title: "Renew or not", state: "pending_approval", kind: "follow_up", domain: "personal", event_id: null },
    });
    expect(await steps(asks.obligation_id as string)).toBe("correct priority");
    expect(await rowOf(asks.obligation_id as string)).toMatchObject({ state: "open", next_action: { kind: "decide" } });
  });
});
