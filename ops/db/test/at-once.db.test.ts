// PA-02, API 04, PUT /clients/{id}/entry-switches, and Data Design 09, "An entry that starts in an AI client", rules 1 to 5, 11
// and 12: what a person says in a client waits, and counts at once only with a switch and only when every condition holds.
import { createHash, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { newWorkspace } from "./closing.ts";
import { type By, itemCalls } from "./item-calls.ts";
import { standIns } from "./part-b.ts";
import { type Row, Rows } from "./rows.ts";
import { type Actor, seedMember } from "./seed.ts";
import { asPrincipal, callApi, connectClient, errorOf, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("at_once");
const calls = itemCalls(db);
const DAY = "2027-03-10";
const SCOPES = ["aidar.context", "aidar.search", "aidar.events.write"];
type Client = { id: string; verifier: Buffer };
let owner: Actor;
let member: Actor;
let made: Rows;
let assistant: Client;
let other: Client;
let blind: Client;

const rowsOf = async (text: string, ...values: unknown[]): Promise<Row[]> => (await db.admin.query(text, values)).rows;
async function connect(person: Actor, scopes: string[], health = {}): Promise<Client> {
  const verifier = await connectClient(db.admin, person, scopes, health);
  const [row] = await rowsOf(
    "select client_grant_id as id from access.client_grant where account_id = $1 order by connected_at desc, client_grant_id",
    person.account,
  );
  const ids = (
    await rowsOf("select client_grant_id as id from access.client_grant where account_id = $1", person.account)
  )
    .map((r) => r.id as string)
    .filter((id) => !known.has(id));
  expect(ids).toHaveLength(1);
  const id = (ids[0] ?? row?.id) as string;
  known.add(id);
  return { id, verifier };
}
const known = new Set<string>();

beforeAll(async () => {
  owner = await newWorkspace(db.admin);
  member = (await seedMember(db.admin, owner, {})) as Actor;
  Object.assign(db.seed.actors, { owner, member });
  made = new Rows(db.admin, { tenant_id: owner.tenant, actor: owner.account });
  await standIns(db.admin);
  await keepSessions(db.admin);
  assistant = await connect(owner, SCOPES);
  other = await connect(owner, SCOPES);
  blind = await connect(owner, ["aidar.context", "aidar.events.write"]);
});

// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely here, and its contract is checked over HTTP.
type Sent = { outcome: string; data: any; issues: any; current: any };
type Asked = { as?: Actor; on?: string; key?: string };
async function call(
  mode: "read" | "write",
  route: string,
  name: string,
  body: Row,
  { as = owner, on = DAY, key = randomUUID() }: Asked = {},
) {
  await keepSessions(db.admin);
  const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return callApi<Sent>(
    db.app,
    ["user", as.session, route],
    name,
    mode === "read" ? body : { request_key: key, fingerprint, ...body },
    { now: on.includes("T") ? on : `${on}T12:00:00-05:00`, mode },
  );
}
const turn = (client: string, kind: string, on: boolean, expected_version = 0, asked?: Asked) =>
  call("write", "rest:setEntrySwitch", "api.set_entry_switch", { client, kind, on, expected_version }, asked);
const clients = async (as = owner) =>
  (await call("read", "rest:listClients", "api.list_clients", {}, { as })).data.clients as Row[];
const clientOf = async (id: string) => (await clients()).find((c) => c.id === id) as Row & { entry_switches: Row };
const task = async (id: string) => {
  const { row, steps } = (await call("read", "rest:getTask", "api.get_task", { id })).data;
  return { ...row, steps };
};
const counted = async (more: Row = {}, as = owner) =>
  (
    await call(
      "read",
      "rest:getActivity",
      "api.activity",
      { group: "counted_at_once", until: null, cursor: null, client: null, ...more },
      { as },
    )
  ).data.rows as Row[];

/** The mark that the client sends, and what the fixed lists found in the words. */
const PLAIN = {
  about_health: "no",
  own_words: true,
  words: { health: false, amount: false, completion_rule_or_calendar: false },
};
type Said = {
  outcome: string;
  proposal: string;
  revision: number;
  became?: { kind: string; id: string; row_version: number };
};
const say = (fields: Row, more: Row = {}, { client = assistant, entry = "deadline", on = DAY } = {}): Promise<Said> => {
  const by: By = ["client", client.verifier, "mcp:submit_event"];
  return calls.run("life.say_entry($1, $receipt, 'propose_entry')", [{ ...PLAIN, entry, fields, ...more }], { by, on });
};
const proposalOf = async (id: string) =>
  (await rowsOf("select * from life.proposal where proposal_id = $1", id))[0] as Row;
const waits = async (fields: Row, more?: Row, asked?: Parameters<typeof say>[2]) => {
  const said = await say(fields, more, asked);
  expect(said).toEqual({ outcome: "held", proposal: expect.any(String), revision: expect.any(Number) });
  const row = await proposalOf(said.proposal);
  expect(row).toMatchObject({ state: "proposed", record_kind: null, record_id: null, owner_account_id: owner.account });
  return row.waits_because;
};
const items = async () =>
  Number((await rowsOf("select count(*) as n from life.obligation where tenant_id = $1", owner.tenant))[0]?.n);
const invalid = (path: (string | number)[], reason: string) => ({
  outcome: "invalid",
  issues: [{ path, reason: `issue.${reason}` }],
});

describe("the switches", () => {
  it("are off for every new client, and say who may not have one", async () => {
    const off = { on: false, version: 0, since: null };
    expect(await clientOf(assistant.id)).toMatchObject({
      entry_switches: { available: true, fact: off, date: off, open_item: off },
      counted: 0,
    });
    expect((await clientOf(blind.id)).entry_switches.available).toBe(false);
    expect(await clients(member)).toEqual([]);
  });

  it("go on and off for one kind and one client, with a version and the day", async () => {
    const mine = await connect(owner, SCOPES);
    const key = randomUUID();
    const on = await turn(mine.id, "date", true, 0, { key });
    expect(on).toMatchObject({ outcome: "committed", data: { client: mine.id, kind: "date", on: true, version: 1 } });
    expect(await turn(mine.id, "date", true, 0, { key })).toMatchObject({ outcome: "replay", data: on.data });
    expect(await turn(mine.id, "date", false, 0, { key })).toEqual({ outcome: "conflict_key" });
    const since = (await clientOf(mine.id)).entry_switches.date;
    expect(since).toMatchObject({ on: true, version: 1, since: expect.stringContaining("2027-03-10") });
    expect((await clientOf(mine.id)).entry_switches.open_item).toMatchObject({ on: false, version: 0 });
    expect((await clientOf(other.id)).entry_switches.date).toMatchObject({ on: false, version: 0 });
    expect(await turn(mine.id, "date", false, 0)).toEqual({
      outcome: "stale_version",
      current: { row_version: 1, fields: { on: true } },
    });
    expect(await turn(mine.id, "date", false, 1)).toMatchObject({ data: { on: false, version: 2 } });
    expect((await clientOf(mine.id)).entry_switches.date).toEqual({ on: false, version: 2, since: null });
    expect(
      (
        await rowsOf(
          "select action, reason_code from ops.audit_event where object_id = $1 and action = 'set_entry_switch' order by audit_id",
          mine.id,
        )
      )
        .map((a) => a.reason_code)
        .sort(),
    ).toEqual(["date_off", "date_on"]);
    const journal = await rowsOf(
      "select j.new_state from ops.revocation_journal j join ops.config c on c.config_id = j.object_id where c.scope_ref = $1",
      mine.id,
    );
    expect(journal).toEqual([{ new_state: "off" }]);
  });

  it("refuses a client that may not search, one whose access has ended, and one of somebody else", async () => {
    expect(await turn(blind.id, "date", true)).toEqual(invalid(["on"], "search_needed"));
    expect(await turn(assistant.id, "date", true, 0, { as: member })).toEqual({ outcome: "not_found" });
    expect(await turn("nothing", "date", true)).toEqual({ outcome: "not_found" });
    const gone = await connect(owner, SCOPES);
    await db.admin.query("update access.client_grant set revoked_at = now() where client_grant_id = $1", [gone.id]);
    expect(await turn(gone.id, "date", true)).toEqual(invalid(["id"], "client_ended"));
  });

  it("are written by the signed-in person alone", async () => {
    const row = `insert into ops.config (tenant_id, account_id, key, scope_ref, value) values (access.ctx_tenant(), $1, 'entry.fact.enabled', $2, 'true')`;
    const writeAs = (by: By, account: string, scope: string) =>
      asPrincipal(db.app, by, () => errorOf(db.app, row, [account, scope]), "rollback");
    const client: By = ["client", assistant.verifier, "mcp:submit_event"];
    const user: By = ["user", owner.session, "rest:setEntrySwitch"];
    expect(await writeAs(client, owner.account, other.id)).toBe("42501");
    expect(await writeAs(user, member.account, other.id)).toBe("42501");
    expect(await writeAs(user, owner.account, other.id)).toBe("no error");
    await turn(other.id, "fact", true);
    const change = "update ops.config set value = 'false' where scope_ref = $1";
    const changed = (by: By) =>
      asPrincipal(db.app, by, async () => (await db.app.query(change, [other.id])).rowCount, "rollback");
    expect(await changed(client)).toBe(0);
    expect(await changed(user)).toBe(1);
  });

  it("knows three kinds and no general key", async () => {
    const values = (key: string) =>
      made.values("ops.config", { key, value: "true", account_id: owner.account, scope_ref: other.id });
    for (const key of ["entry.expense.enabled", "entry.becomes_record", "entry.date"]) {
      const { rows } = await db.admin
        .query("select 1")
        .then(async () => ({ rows: [await made.make("ops.config", await values(key)).catch((e) => e.code)] }));
      expect(rows).toEqual(["23514"]);
    }
  });
});

describe("what a person says in a client", () => {
  it("waits without a switch: a typed proposal, its evidence, and no record", async () => {
    const before = await items();
    const said = await say({ what: "Renew the library card", due: "2027-06-30", remind_on: null });
    expect(said).toEqual({ outcome: "held", proposal: expect.any(String), revision: 1 });
    expect(await proposalOf(said.proposal)).toMatchObject({
      ...{
        kind: "entry",
        entry_type: "deadline",
        state: "proposed",
        waits_because: null,
        owner_account_id: owner.account,
      },
      ...{ changes_provider: false, health_subject_id: null },
    });
    const [revision] = await rowsOf(
      `select r.title, r.content, e.kind, e.stated_by, e.reported_through from life.proposal_revision r join source.evidence e using (evidence_id) where r.proposal_id = $1`,
      said.proposal,
    );
    expect(revision).toEqual({
      ...{
        title: "Renew the library card",
        content: { fields: { what: "Renew the library card", due: "2027-06-30" } },
      },
      ...{ kind: "user_statement", stated_by: owner.account, reported_through: assistant.id },
    });
    expect(await items()).toBe(before);
    expect(await counted()).toEqual([]);
  });

  it("takes a correction in the chat as the next revision, from the same client only", async () => {
    const first = await say({ what: "Renew the parking permit", due: "2027-07-01" });
    const next = { what: "Renew the parking permit", due: "2027-08-01" };
    const replaces = { replaces: first.proposal };
    expect(await say(next, replaces)).toEqual({ outcome: "held", proposal: first.proposal, revision: 2 });
    expect(await proposalOf(first.proposal)).toMatchObject({ current_revision_no: 2, state: "proposed" });
    expect(await say(next, replaces, { client: other })).toEqual({ outcome: "not_found" });
    expect(await say(next, replaces, { entry: "expense" })).toEqual({ outcome: "not_found" });
    expect(await say(next, { replaces: randomUUID() })).toEqual({ outcome: "not_found" });
    // After the person marked it, unmarked words do not go into it.
    const marked = (subject: string | null) =>
      db.admin.query("update life.proposal set health_subject_id = $2 where proposal_id = $1", [
        first.proposal,
        subject,
      ]);
    await marked(owner.self);
    expect(await say(next, replaces)).toEqual({ outcome: "not_found" });
    // Also not from a client that may see it.
    const scopes = [...SCOPES, "aidar.health.read", "aidar.health.write"];
    const trusted = await connect(owner, scopes, { read: [owner.self], add: [owner.self] });
    const seen = await say({ what: "Renew the locker", due: "2027-07-01" }, {}, { client: trusted });
    await db.admin.query("update life.proposal set health_subject_id = $2 where proposal_id = $1", [
      ...[seen.proposal, owner.self],
    ]);
    const unmarked = { what: "Renew the locker", due: "2027-08-01" };
    expect(await say(unmarked, { replaces: seen.proposal }, { client: trusted })).toEqual({ outcome: "not_found" });
    await marked(null);
    await db.admin.query("update life.proposal set state = 'rejected' where proposal_id = $1", [first.proposal]);
    expect(await say(next, replaces)).toEqual({ outcome: "not_found" });
  });

  it("counts a date at once with the switch for dates, as stated through the client", async () => {
    await turn(assistant.id, "date", true);
    const said = await say({ what: "Return the borrowed ladder", due: "2027-04-02" });
    expect(said).toEqual({
      ...{ outcome: "committed", proposal: expect.any(String), revision: 1 },
      became: { kind: "deadline", id: expect.any(String), row_version: 1 },
    });
    const id = said.became?.id as string;
    expect(await proposalOf(said.proposal)).toMatchObject({
      ...{ state: "approved", waits_because: null, record_kind: "deadline", record_id: id },
    });
    expect(
      await rowsOf(
        "select decision, actor, actor_kind, reason from life.proposal_decision where proposal_id = $1",
        said.proposal,
      ),
    ).toEqual([{ decision: "approve", actor: owner.account, actor_kind: "client", reason: "entry.date.enabled/1" }]);
    expect(await task(id)).toMatchObject({
      ...{ state: "open", due: "2027-04-02", said_through: expect.any(String) },
      steps: { confirm: { allowed: true }, correct: { allowed: true }, withdraw: { allowed: true } },
    });
    const log = await rowsOf("select object_kind, change_type from report.daily_log where object_id = any ($1)", [
      id,
      said.proposal,
    ]);
    expect(log).toEqual([{ object_kind: "obligation", change_type: "item.recorded" }]);
    const day = (await call("read", "rest:getDailyLog", "api.daily_log", { date: DAY, kind: null, cursor: null })).data;
    const line = (day.entries as Row[]).find((e) => e.record_id === id);
    expect(line).toMatchObject({ origin: { kind: "through_client", name: expect.any(String) }, certainty: "reported" });
    // The switch for dates says nothing about an item without a date, and the one of this client nothing about another.
    expect(await waits({ what: "Oil the garden gate" })).toBeNull();
    expect(await waits({ what: "Sharpen the kitchen knives", due: "2027-05-05" }, {}, { client: other })).toBeNull();
    await turn(assistant.id, "open_item", true);
    expect(await say({ what: "Oil the garden gate today" })).toMatchObject({ outcome: "committed" });
  });
});

describe("with the switches on", () => {
  const date = (what: string, more: Row = {}) => ({ what, due: "2027-09-01", ...more });
  const word = (name: string) => ({ words: { ...PLAIN.words, [name]: true } });
  const without = (name: string) => ({ words: { ...PLAIN.words, [name]: undefined } });
  it.each([
    ["a case", date("Order spare hinges", { case: randomUUID() }), {}, "changes_record"],
    ["health", date("Book the yearly visit"), { about_health: "yes" }, "health"],
    ["no word about health", date("Book the second visit"), { about_health: "not_said" }, "health"],
    ["nothing said about health", date("Book the third visit"), { about_health: undefined }, "health"],
    ["a word of the health list", date("Book the fourth visit"), word("health"), "health"],
    ["an amount", date("Settle the club fee", { amount: { value: "80.00", currency: "CAD" } }), {}, "amount"],
    ["an amount in words", date("Settle the second fee"), word("amount"), "amount"],
    [
      "a word of completion",
      date("File the signed form"),
      word("completion_rule_or_calendar"),
      "completion_rule_or_calendar",
    ],
    ["a repetition", date("Clean the gutters", { repeats: { every: 1, unit: "year" } }), {}, "repeats"],
    ["no name", { due: "2027-09-01" }, {}, "missing_field"],
    ["other evidence", date("Collect the parcel"), { own_words: false }, "missing_field"],
    ["a field that the sheet refuses", { what: "Collect the old parcel", due: "1999-01-01" }, {}, "missing_field"],
    ["another type", date("Answer the tax office", { type: "tax" }), {}, "not_covered"],
    ["lists that nobody asked", date("Collect the third parcel"), { words: undefined }, "health"],
    ["a list of amounts that nobody asked", date("Collect the fourth parcel"), without("amount"), "amount"],
    [
      "a list of completion that nobody asked",
      date("Collect the fifth parcel"),
      without("completion_rule_or_calendar"),
      "completion_rule_or_calendar",
    ],
  ] as [string, Row, Row, string][])("waits for %s", async (_, fields, more, because) => {
    const before = await items();
    expect(await waits(fields, more)).toBe(because);
    expect(await items()).toBe(before);
  });

  it("waits for a correction of something that waits", async () => {
    const first = await say(date("Repair the bicycle", { type: "tax" }));
    expect(await waits(date("Repair the bicycle"), { replaces: first.proposal })).toBe("changes_record");
  });

  it("counts the five types that are covered", async () => {
    const TYPES = {
      identity_document: "Passport of the cat",
      warranty: "Kettle guarantee",
      return: "Blue jacket",
      birthday: "Aunt Mirabel",
      contact: "Write to the choir",
    };
    for (const [type, what] of Object.entries(TYPES))
      expect(await say(date(what, { type }))).toMatchObject({ outcome: "committed" });
  });

  it("waits for something that Aidar knows already, whatever its state and day are", async () => {
    expect(await say(date("Replace the smoke alarm"))).toMatchObject({ outcome: "committed" });
    expect(await waits({ what: "Replace the smoke alarm", due: "2031-01-01" })).toBe("similar");
    const done = (await say(date("Varnish the front bench"))).became?.id as string;
    await calls.end(done, "done", { by: ["user", owner.session, "rest:changeItem"] });
    expect(await waits(date("Varnish the front bench"))).toBe("similar");
    const withdrawn = (await say(date("Paint the back fence"))).became?.id as string;
    await call("write", "rest:changeItem", "api.change_item", {
      id: withdrawn,
      action: "withdraw",
      reason: "Said twice",
      expected_version: 1,
    });
    expect(await say(date("Paint the back fence"))).toMatchObject({ outcome: "committed" });
    await made.make("life.contact", { name: "Plumber Okonkwo" });
    expect(await waits(date("Plumber Okonkwo"))).toBe("similar");
  });

  it("does not say that something hidden is alike, and shows it to the person", async () => {
    const by: By = ["user", owner.session, "rest:changeItem"];
    await calls.make({ title: "Clinic Birchwood", due_on: "2027-09-01" }, { marker: [owner.self], by });
    const said = await say(date("Clinic Birchwood"));
    expect(said).toMatchObject({ outcome: "committed" });
    expect((await counted()).find((r) => r.id === said.proposal)?.similar).toMatchObject({
      ...{ kind: "deadline", title: { neutral_key: expect.any(String) } },
    });
  });

  it("stops when the switch is off, and leaves what counted", async () => {
    const kept = (await say(date("Prune the cherry tree"))).became?.id as string;
    await turn(assistant.id, "date", false, 1);
    expect(await waits(date("Prune the apple hedge"))).toBeNull();
    expect(await task(kept)).toMatchObject({ state: "open", said_through: expect.any(String) });
    await turn(assistant.id, "date", true, 2);
  });
});

describe("what counted", () => {
  const act = (id: string, body: Row) =>
    call("write", "rest:changeItem", "api.change_item", { id, expected_version: 1, ...body });
  /** The name of the client beside one item, in each answer that lists it. A list that leaves the item out fails the test. */
  const readHome = (on: string) =>
    call("read", "rest:getHome", "api.home", { device_class: "phone" }, { on, as: member });
  const marks = async (id: string, on: string) => {
    const at = `${on}T12:00:00-05:00`;
    const { snapshot, data: home } = (await readHome(on)) as Sent & { snapshot: string };
    const bucket = { snapshot, bucket: "due_today", cursor: null };
    const attention = (await call("read", "rest:listAttention", "api.list_attention", bucket, { on, as: member })).data;
    const log = (
      await call("read", "rest:getDailyLog", "api.daily_log", { date: on, kind: null, cursor: null }, { on })
    ).data;
    const filter = { kind: "records", kinds: ["obligation"], from: on, to: on };
    const found = await callApi<Sent>(
      db.app,
      ["client", assistant.verifier, "mcp:search_records"],
      "api.search_records",
      { filter },
      { now: at, mode: "read" },
    );
    const lists: Record<string, Row[]> = {
      home: home.next_items,
      attention: attention.rows,
      changes: home.changes.since_last_visit.rows,
      outcomes: log.outcomes.flatMap((g: Row) => g.items as Row[]),
      search: found.data.rows.map((r: Row) => ({ ...r, record_id: (r.record as Row).id })),
    };
    return Object.fromEntries(
      Object.entries(lists).map(([name, rows]) => {
        const row = rows.find((r) => r.record_id === id);
        return [name, row ? (row.said_through ?? "no mark") : "not listed"];
      }),
    );
  };

  it("names the client in every list until the person confirms it", async () => {
    // What a person's own client recorded is no news for that person, so the changes are read by another member.
    const { snapshot } = (await readHome(DAY)) as unknown as { snapshot: string };
    const visit = { device_class: "phone", last_seen: snapshot };
    await call("write", "rest:changeSettings", "api.change_settings", visit, { as: member });
    const id = (await say({ what: "Hand in the locker key", due: "2027-03-11" }, {}, { on: "2027-03-11" })).became
      ?.id as string;
    const { said_through: name } = await task(id);
    expect(name).toEqual(expect.any(String));
    const everywhere = (mark: unknown) => ({
      ...{ home: mark, attention: mark, changes: mark, outcomes: mark, search: mark },
    });
    expect(await marks(id, "2027-03-11")).toEqual(everywhere(name));
    expect(await act(id, { action: "confirm" })).toMatchObject({ outcome: "committed" });
    expect(await marks(id, "2027-03-11")).toEqual(everywhere("no mark"));
  });
  it("is the person's own after a confirmation, which changes no value", async () => {
    const id = (await say({ what: "Water the office plants", due: "2027-04-09" })).became?.id as string;
    const before = await task(id);
    expect(await act(id, { action: "confirm" })).toMatchObject({
      outcome: "committed",
      data: { id, row_version: 2, disposition: "confirmed" },
    });
    const after = await task(id);
    expect(after).toMatchObject({
      said_through: null,
      due: before.due,
      title: before.title,
      steps: { confirm: { allowed: false } },
    });
    expect(await act(id, { action: "confirm", expected_version: 2 })).toEqual(invalid(["action"], "not_allowed"));
    const versions = await rowsOf(
      `select v.action, v.actor_kind, e.kind, e.reported_through is not null as reported from life.record_version v join source.evidence e using (evidence_id) where v.record_id = $1 order by v.version_no`,
      id,
    );
    expect(versions).toEqual([
      { action: "recorded", actor_kind: "client", kind: "user_statement", reported: true },
      { action: "confirmed", actor_kind: "user", kind: "user_statement", reported: false },
    ]);
  });

  it("stands in a list for the person, by client, with its state and what is alike", async () => {
    const client = await connect(owner, SCOPES);
    for (const kind of ["date", "open_item"]) await turn(client.id, kind, true);
    const names = ["Tune the piano", "Wash the curtains", "Mend the umbrella", "Label the jam jars"];
    const ids: string[] = [];
    for (const [i, what] of names.entries()) {
      const said = await say(
        { what, ...(i ? { due: "2027-05-01" } : {}) },
        {},
        { client, on: `${DAY}T13:0${i}:00-05:00` },
      );
      ids.push(said.became?.id as string);
    }
    await act(ids[1] as string, { action: "correct", changes: { due: "2027-05-02" } });
    await act(ids[2] as string, { action: "withdraw", reason: "Not mine" });
    await act(ids[3] as string, { action: "confirm" });
    await calls.make(
      { title: "Tune the piano", due_on: "2027-06-01" },
      { by: ["user", owner.session, "rest:changeItem"] },
    );
    const late = { on: `${DAY}T14:00:00-05:00` };
    const all = await call(
      "read",
      "rest:getActivity",
      "api.activity",
      { group: "counted_at_once", until: null, cursor: null, client: client.id },
      late,
    );
    expect((all.data.rows as Row[]).map((r) => [(r.title as Row).text, r.kind, r.value, r.state])).toEqual([
      ["Label the jam jars", "date", "2027-05-01", "confirmed"],
      ["Mend the umbrella", "date", "2027-05-01", "withdrawn"],
      ["Wash the curtains", "date", "2027-05-02", "corrected"],
      ["Tune the piano", "open_item", null, "not_verified"],
    ]);
    expect(all.data.rows[3]).toMatchObject({
      ...{ record: { kind: "deadline", id: ids[0], row_version: 1 }, said: { through: expect.any(String) } },
      similar: { kind: "deadline", title: { text: "Tune the piano" }, date: "2027-06-01" },
    });
    expect((await clientOf(client.id)).counted).toBe(4);
    expect((await counted({ client: randomUUID() })).length).toBe(0);
    expect(await counted({}, member)).toEqual([]);
  });

  it("is hidden as a whole when its item is marked for health later", async () => {
    const said = await say({ what: "Collect the grey box", due: "2027-05-20" });
    await asPrincipal(
      db.app,
      ["user", owner.session, "rest:setHealthMarker"],
      () => db.app.query("select ops.mark_health('life.obligation', $1, $2)", [said.became?.id, owner.self]),
      "commit",
    );
    const marker = { health_subject_id: owner.self };
    expect(await proposalOf(said.proposal)).toMatchObject(marker);
    expect(
      await rowsOf(
        "select e.health_subject_id from source.evidence e join life.proposal_revision r using (evidence_id) where r.proposal_id = $1",
        said.proposal,
      ),
    ).toEqual([marker]);
    const row = (await counted()).find((r) => r.id === said.proposal);
    expect(row).toMatchObject({ title: { neutral_key: expect.any(String) }, value: null });
  });
});
