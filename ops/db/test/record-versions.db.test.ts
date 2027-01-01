// DD-02: the commands that write a version (Data Design 09, Correcting and withdrawing, and 12, Version chain and the
// current row). The routes come with OP-01 and PA-02. Here the functions are called as the runtime role calls them.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { type Row, Rows } from "./rows.ts";
import { type Actor, grantHealth } from "./seed.ts";
import { asPrincipal, grantClient, useDatabase, waitingForChain } from "./suite.ts";

const db = useDatabase("record_versions");
let a: Actor;
let b: Actor;
let rows: Rows;
let theirs: Rows;
const person = (id: string) => db.seed.subjects[id] as string;
beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  rows = new Rows(db.admin, { tenant_id: a.tenant, actor: a.account });
  theirs = new Rows(db.admin, { tenant_id: b.tenant, actor: b.account });
});

const OPERATION = "change_sample";
type Caller = [kind: string, verifier: Buffer, route: string];
const owner = (): Caller => ["user", a.session, "rest:submitEvent"];
// biome-ignore lint/suspicious/noExplicitAny: the answer of each function is compared in full.
type Any = any;
const call = (text: string, values: unknown[], caller = owner(), client: pg.Client = db.app): Promise<Any> =>
  asPrincipal(
    client,
    caller,
    async () =>
      (
        await client.query(
          `select ${text} as result`,
          values.map((x) => (x?.constructor === Object ? JSON.stringify(x) : x)),
        )
      ).rows[0].result,
    "commit",
  );
const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error: pg.DatabaseError) => error.code,
  );
const all = async (text: string, values: unknown[]): Promise<Row[]> => (await db.admin.query(text, values)).rows;
const audits = async (id: unknown) =>
  all(
    `select action, object_kind, outcome, reason_code, health_subject_id from ops.audit_event
     where object_id is not distinct from $1 and action = '${OPERATION}' order by occurred_at, audit_id`,
    [id],
  );
const statement = async (health_subject_id: string | null = null) =>
  (await rows.make("source.evidence", { kind: "user_statement", stated_by: a.account, health_subject_id })).evidence_id;
const ready = (evidence: unknown, availability: string) =>
  db.admin.query("update source.evidence set availability = $2 where evidence_id = $1", [evidence, availability]);

const revoke = (right: string) =>
  db.admin.query("update access.grant set state = 'revoked' where grant_id = $1", [right]);

describe("a health record", () => {
  const TABLE = "health.allergies_intolerances";
  const refuse = (id: unknown, expected: number, changes: Row, subject = a.self, caller = owner(), client = db.app) =>
    call(
      "health.refuse_version($1, $2, $3, $4, $5, $6)",
      [TABLE, subject, id, expected, changes, OPERATION],
      caller,
      client,
    );
  const append = (id: unknown, expected: number | null, changes: Row, table = TABLE) =>
    call("health.append_version($1, $2, $3, $4, $5, $6)", [table, a.self, id, expected, changes, OPERATION]);
  const document = async () =>
    (await rows.make("source.evidence", { kind: "operator_readback", health_subject_id: a.self })).evidence_id;
  const stated = async () => ({ statement_evidence_id: await statement(a.self) });
  const current = async (id: unknown, table = TABLE) =>
    (
      await all(
        `select c.* from ${table}_current c join ${table} r using (tenant_id, subject_id, legacy_instance, legacy_id)
       where r.allergy_id = $1`,
        [id],
      )
    )[0];
  const versions = (id: unknown) =>
    all(
      `select v.* from ${TABLE} v join ${TABLE} r using (tenant_id, subject_id, legacy_instance, legacy_id)
       where r.allergy_id = $1 order by v.row_version`,
      [id],
    );
  const make = async (given: Row = {}): Promise<Row> => {
    const own = randomUUID();
    return rows.make(TABLE, {
      ...{ allergy_id: own, legacy_id: own, subject_id: a.self, primary_source_id: await document() },
      ...{ substance: "Penicillin", reaction: "Rash", ...given },
    });
  };

  it("starts with version 1 of its own identity and needs a source", async () => {
    const primary_source_id = await statement(a.self);
    const made = await append(null, null, {
      substance: "Latex",
      primary_source_id,
      verification_status: "reported_by_member",
    });
    expect(made).toEqual({ record_id: expect.any(String), row_version: 1 });
    expect(await versions(made.record_id)).toMatchObject([
      { legacy_instance: "aidar", legacy_id: made.record_id, row_version: 1, substance: "Latex", as_printed: {} },
    ]);
    expect(await audits(made.record_id)).toEqual([
      ...[{ action: OPERATION, object_kind: "allergies_intolerances", outcome: "committed", reason_code: null }].map(
        (row) => ({ ...row, health_subject_id: a.self }),
      ),
    ]);
    expect(await codeOf(append(null, null, { substance: "Latex" }))).toBe("23502");
  });

  it("takes a correction as its next version, and keeps the earlier one and all that was not changed", async () => {
    const run = await rows.make("ops.run");
    const first = await make({
      ...{ noted_on: "2020-04-01", noted_on_precision: "month", run_id: run.run_id, severity_recorded: "mild" },
      ...{
        as_printed: { noted_on: "spring 2020", substance: "PENICILLIN" },
        assistant_fields: ["reaction", "category"],
      },
    });
    const changes = { reaction: "Swelling", noted_on: "2020-05-03", noted_on_precision: "day", ...(await stated()) };
    expect(await refuse(first.allergy_id, 1, changes)).toBeNull();
    const next = await append(first.allergy_id, 1, changes);
    expect(next.row_version).toBe(2);
    const [before, after] = (await versions(first.allergy_id)) as [Row, Row];
    expect(before).toEqual(first);
    const { recorded_at, row_xid, as_printed, assistant_fields, ...kept } = first;
    expect(after).toMatchObject({
      ...{ ...kept, allergy_id: next.record_id, row_version: 2, reaction: "Swelling", noted_on_precision: "day" },
      ...{ noted_on: after.noted_on, statement_evidence_id: changes.statement_evidence_id, run_id: null },
    });
    // The words of the source for a field that a person changed are no longer about it, nor did an assistant write it.
    expect([after.as_printed, after.assistant_fields]).toEqual([{ substance: "PENICILLIN" }, ["category"]]);
    expect(await current(first.allergy_id)).toMatchObject({ row_version: 2, reaction: "Swelling" });
    // Either version names the record.
    for (const id of [first.allergy_id, next.record_id]) expect(await refuse(id, 2, changes)).toBeNull();
  });

  it("loses the words of the source for a date when only its precision is corrected", async () => {
    const first = await make({
      ...{ noted_on: "2020-04-01", noted_on_precision: "month", assistant_fields: ["noted_on"] },
      as_printed: { noted_on: "spring 2020" },
    });
    await append(first.allergy_id, 1, { noted_on_precision: "year", ...(await stated()) });
    const now = (await current(first.allergy_id)) as Row;
    expect([now.noted_on, now.as_printed, now.assistant_fields]).toEqual([first.noted_on, {}, []]);
  });

  it("whose latest version is wrong, replaced or without its source takes a change only when the change settles that", async () => {
    const change = { reaction: "None", ...(await stated()) };
    const wrong = await make();
    await append(wrong.allergy_id, 1, { verification_status: "entered_in_error", ...(await stated()) });
    expect(await current(wrong.allergy_id)).toBeUndefined();
    const other = await make();
    const replaced = await make();
    await append(replaced.allergy_id, 1, { superseded_by: other.allergy_id, ...(await stated()) });
    const lost = await make();
    await ready(lost.primary_source_id, "revoked");
    for (const [row, version, reason, settled] of [
      [wrong, 2, "issue.not_allowed", { verification_status: "source_supported" }],
      [replaced, 2, "issue.not_allowed", { superseded_by: null }],
      [lost, 1, "issue.source_unavailable", { primary_source_id: await document() }],
    ] as const) {
      expect(await refuse(row.allergy_id, version, change)).toEqual({
        outcome: "invalid",
        issues: [{ path: ["id"], reason }],
      });
      expect(await codeOf(append(row.allergy_id, version, change))).toBe("55000");
      const back = {
        substance: "Penicillin",
        ...settled,
        ...(reason === "issue.source_unavailable" ? {} : await stated()),
      };
      expect(await refuse(row.allergy_id, version, back)).toBeNull();
      await append(row.allergy_id, version, back);
      expect(await current(row.allergy_id)).toMatchObject({ row_version: version + 1, substance: "Penicillin" });
    }
    // The words of an earlier version are never given in an answer once it has no value of its own.
    expect(await refuse(replaced.allergy_id, 1, change)).toMatchObject({ current: { fields: { reaction: "Rash" } } });
  });

  it("is built whole from a new reading, which takes nothing over from the one before", async () => {
    const first = await make({ severity_recorded: "severe", assistant_fields: [] });
    await append(first.allergy_id, 1, { reaction: "Swelling", ...(await stated()) });
    const primary_source_id = await document();
    await append(first.allergy_id, 2, { substance: "Amoxicillin", primary_source_id });
    expect(await current(first.allergy_id)).toMatchObject({
      ...{ row_version: 3, substance: "Amoxicillin", primary_source_id, statement_evidence_id: null },
      ...{ reaction: null, severity_recorded: null, assistant_fields: null, verification_status: "source_supported" },
      ...{ legacy_id: first.legacy_id },
    });
  });

  it("is refused with the one answer that fits, and nothing is written", async () => {
    const changes = { reaction: "None", ...(await stated()) };
    const mine = await make();
    const away = person("S-A4");
    const hidden = await make({ subject_id: away });
    const foreign = await theirs.make(TABLE, { subject_id: b.self });
    const before = await all(`select count(*)::int as n from ${TABLE}`, []);
    for (const [id, subject] of [
      [randomUUID(), a.self],
      [hidden.allergy_id, away],
      [hidden.allergy_id, a.self],
      [foreign.allergy_id, b.self],
      [foreign.allergy_id, a.self],
    ])
      expect(await refuse(id, 1, changes, subject as string)).toEqual({ outcome: "not_found" });
    expect(await refuse(mine.allergy_id, 2, changes)).toEqual({
      ...{ outcome: "stale_version", current: { row_version: 1, fields: { reaction: "Rash" } } },
    });
    await ready(mine.primary_source_id, "revoked");
    expect(await refuse(mine.allergy_id, 2, changes)).toEqual({
      ...{ outcome: "stale_version", current: { row_version: 1, fields: {} } },
    });
    const right = await grantHealth(db.admin, a, a, away, "health.read");
    for (const version of [1, 2])
      expect(await refuse(hidden.allergy_id, version, changes, away)).toEqual({ outcome: "denied" });
    expect((await audits(null)).at(-1)).toEqual({
      ...{ action: OPERATION, object_kind: "allergies_intolerances", outcome: "denied", reason_code: "not_changeable" },
      health_subject_id: null,
    });
    expect(await all(`select count(*)::int as n from ${TABLE}`, [])).toEqual(before);
    await revoke(right);
  });

  it("tells a caller that may only add no value, only the version", async () => {
    const row = await make();
    const { verifier } = await grantClient(db.admin, a, ["aidar.context", "aidar.events.write", "aidar.health.write"], {
      add: [a.self],
    });
    const client: Caller = ["client", verifier, "mcp:submit_event"];
    expect(await refuse(row.allergy_id, 4, { reaction: "None" }, a.self, client)).toEqual({
      ...{ outcome: "stale_version", current: { row_version: 1, fields: {} } },
    });
  });

  it("takes one of two corrections that are made at the same time, and the other one learns the new version", async () => {
    const row = await make();
    const [left, right] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const change = async (reaction: string) => ({ reaction, ...(await stated()) });
    const [mine, other] = [await change("Swelling"), await change("None")];
    let late: Promise<Any> = Promise.resolve();
    await asPrincipal(
      left,
      owner(),
      async () => {
        const args = [TABLE, a.self, row.allergy_id, 1, JSON.stringify(mine), OPERATION];
        await left.query("select health.refuse_version($1, $2, $3, $4, $5, $6)", args);
        late = refuse(row.allergy_id, 1, other, a.self, owner(), right);
        await expect.poll(() => waitingForChain(db.admin)).toBe(1);
        await left.query("select health.append_version($1, $2, $3, $4, $5, $6)", args);
      },
      "commit",
    );
    expect(await late).toEqual({
      ...{ outcome: "stale_version", current: { row_version: 2, fields: { reaction: "Swelling" } } },
    });
  });

  it("takes no column that does not exist or that Aidar fills itself, and no correction without a statement", async () => {
    const row = await make();
    for (const wrong of [
      { colour: "red" },
      { row_version: 9 },
      { legacy_id: "x" },
      { subject_id: person("S-A4") },
      { tenant_id: b.tenant },
    ])
      expect(await codeOf(append(row.allergy_id, 1, { ...wrong, ...(await stated()) }))).toBe("22023");
    expect(await codeOf(append(row.allergy_id, 1, { reaction: "None" }))).toBe("22023");
    expect(await versions(row.allergy_id)).toHaveLength(1);
  });

  it("works for every versioned table, with every column", async () => {
    const tables = await all(
      `select c.oid::regclass::text as name, a.attname as key from pg_class c join pg_index i on i.indrelid = c.oid and i.indisprimary
         join pg_attribute a on a.attrelid = c.oid and a.attnum = i.indkey[1]
       where c.relnamespace = 'health'::regnamespace and c.relkind = 'r' and exists (select 1 from pg_attribute x
         where x.attrelid = c.oid and x.attname = 'superseded_by')`,
      [],
    );
    expect(tables.length).toBeGreaterThan(40);
    for (const { name, key } of tables as { name: string; key: string }[]) {
      const own = randomUUID();
      const first = await rows.make(name, { subject_id: a.self, [key]: own, legacy_id: own, legacy_instance: "aidar" });
      const evidence = { statement_evidence_id: await statement(a.self) };
      await ready(first.primary_source_id, "available");
      const next = await append(own, 1, { verification_status: "uncertain_reading", ...evidence }, name);
      const [found] = (await all(`select * from ${name}_current where ${key} = $1`, [next.record_id])) as [Row];
      const same = Object.keys(first).filter(
        (x) =>
          ![key, "row_version", "statement_evidence_id", "verification_status", "recorded_at", "row_xid"].includes(x),
      );
      expect([name, Object.fromEntries(same.map((x) => [x, found[x]]))]).toEqual([
        ...[name, Object.fromEntries(same.map((x) => [x, x === "run_id" ? null : first[x]]))],
      ]);
    }
  });
});

describe("a record that a person entered", () => {
  const refuse = (kind: string, id: unknown, expected: number, changes: Row, action = "corrected", caller = owner()) =>
    call(
      "life.refuse_change($1, $2, $3, $4, $5, $6, $7)",
      [`life.${kind}`, kind, id, expected, changes, action, OPERATION],
      caller,
    );
  const write = async (
    ...[kind, id, expected, changes, action, reason, evidence]: [
      string,
      unknown,
      number | null,
      Row,
      string,
      string | null,
      unknown,
    ]
  ) =>
    call("life.write_version($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)", [
      ...[`life.${kind}`, kind, id, expected, changes, action, reason, evidence, null, OPERATION],
    ]);
  const history = (id: unknown) =>
    all("select * from life.record_version where record_id = $1 order by version_no", [id]);
  const one = async (kind: string, id: unknown) =>
    (await all(`select * from life.${kind} where ${kind}_id = $1`, [id]))[0] as Row;
  const INVALID = (path: string, reason: string) => ({ outcome: "invalid", issues: [{ path: [path], reason }] });

  it("is entered, corrected and withdrawn, and keeps every version with its statement", async () => {
    const [id, said, again, last] = [randomUUID(), await statement(), await statement(), await statement()];
    expect(await write("contact", id, null, { name: "Sample Person", phone: "555-0100" }, "entered", null, said)).toBe(
      1,
    );
    expect(await refuse("contact", id, 1, { phone: "555-0101" })).toBeNull();
    expect(await write("contact", id, 1, { phone: "555-0101" }, "corrected", "Typing error", again)).toBe(2);
    expect(await one("contact", id)).toMatchObject({
      ...{ name: "Sample Person", phone: "555-0101", state: "entered", row_version: 2, evidence_id: again },
    });
    expect(await refuse("contact", id, 2, {}, "withdrawn")).toBeNull();
    expect(await write("contact", id, 2, {}, "withdrawn", "Entered twice", last)).toBe(3);
    expect(await one("contact", id)).toMatchObject({ state: "withdrawn", row_version: 3, evidence_id: last });
    const actor = {
      record_kind: "contact",
      actor: a.account,
      actor_kind: "user",
      health_subject_id: null,
      receipt_id: null,
    };
    expect(await history(id)).toMatchObject([
      {
        ...actor,
        version_no: 1,
        action: "entered",
        evidence_id: said,
        fields: { name: "Sample Person", phone: "555-0100" },
      },
      {
        ...actor,
        version_no: 2,
        action: "corrected",
        evidence_id: again,
        reason: "Typing error",
        fields: { phone: "555-0101" },
      },
      {
        ...actor,
        version_no: 3,
        action: "withdrawn",
        evidence_id: last,
        reason: "Entered twice",
        fields: { state: "withdrawn" },
      },
    ]);
    expect((await audits(id)).map((row) => [row.outcome, row.reason_code])).toEqual([
      ...[
        ["committed", "entered"],
        ["committed", "corrected"],
        ["committed", "withdrawn"],
      ],
    ]);
    // A withdrawal is final.
    expect(await refuse("contact", id, 3, { phone: "555-0102" })).toEqual(INVALID("id", "issue.withdrawn"));
    expect(await codeOf(write("contact", id, 3, { phone: "555-0102" }, "corrected", null, last))).toBe("55000");
  });

  it("keeps the statement of every version also when its table names none, as for a deadline", async () => {
    const [id, said, again, done] = [randomUUID(), await statement(), await statement(), await statement()];
    const deadline = { domain: "personal", kind: "sample", title: "Sample deadline", state: "open" };
    expect(await write("obligation", id, null, { ...deadline, due_on: "2027-05-01" }, "entered", null, said)).toBe(1);
    expect(await write("obligation", id, 1, { due_on: "2027-05-08" }, "corrected", null, again)).toBe(2);
    expect(await write("obligation", id, 2, { state: "done" }, "corrected", null, done)).toBe(3);
    const versions = await history(id);
    expect(versions.map((row) => [row.version_no, row.evidence_id])).toEqual([
      ...[
        [1, said],
        [2, again],
        [3, done],
      ],
    ]);
    expect(versions.map((row) => row.fields)).toMatchObject([
      { due_on: "2027-05-01", state: "open" },
      { due_on: "2027-05-08", state: "open" },
      { due_on: "2027-05-08", state: "done" },
    ]);
    // No version tells how a marker came, and that the item stands beside an event.
    const silent = ["health_taken", "person_wrote", "key_row", "beside_event_id"];
    expect(versions.flatMap((row) => Object.keys(row.fields as object)).filter((key) => silent.includes(key))).toEqual(
      [],
    );
    // What the record said before its first change came without a statement, and says so.
    const earlier = await rows.make("life.obligation", deadline);
    await write("obligation", earlier.obligation_id, 1, { state: "done" }, "corrected", null, done);
    expect((await history(earlier.obligation_id)).map((row) => [row.action, row.evidence_id])).toEqual([
      ...[
        ["found", null],
        ["corrected", done],
      ],
    ]);
  });

  it("that was made without a version keeps what it said before its first change", async () => {
    const contact = await rows.make("life.contact", { name: "Before", evidence_id: await statement() });
    await write("contact", contact.contact_id, 1, { name: "After" }, "corrected", null, await statement());
    expect(await history(contact.contact_id)).toMatchObject([
      { version_no: 1, action: "found", fields: { name: "Before" }, evidence_id: contact.evidence_id },
      { version_no: 2, action: "corrected", fields: { name: "After" } },
    ]);
  });

  it("does not change a field that a document supports, and is then not withdrawn", async () => {
    const document = (await rows.make("source.evidence")).evidence_id;
    const contract = await rows.make("life.contract", { support: { ends_on: document }, fact_state: "supported" });
    const id = contract.contract_id;
    expect(await refuse("contract", id, 1, { ends_on: "2028-01-01", notice_period: "P1M" })).toEqual(
      INVALID("ends_on", "issue.document_linked"),
    );
    expect(await refuse("contract", id, 1, {}, "withdrawn")).toEqual(INVALID("id", "issue.document_linked"));
    expect(await refuse("contract", id, 1, { counterparty: "Sample" })).toBeNull();
    // A receipt carries the whole expense, apart from who paid and the service.
    const expense = await rows.make("life.expense", { evidence_status: "unverified", amount: 5, currency: "CAD" });
    const spent = (changes: Row, action?: string) => refuse("expense", expense.expense_id, 1, changes, action);
    expect(await spent({ payer: "Sample", service_code: "SVC-13" })).toBeNull();
    expect(await spent({ payer: "Sample", amount: 6 })).toEqual(INVALID("amount", "issue.document_linked"));
    expect(await spent({}, "withdrawn")).toEqual(INVALID("id", "issue.document_linked"));
    for (const [kind, row, changes] of [
      ["contract", contract, { ends_on: "2028-01-01" }],
      ["expense", expense, { amount: 6 }],
    ] as const)
      expect(await codeOf(write(kind, row[`${kind}_id`], 1, changes, "corrected", null, await statement()))).toBe(
        "55000",
      );
  });

  it("is refused with the one answer that fits, and nothing is written", async () => {
    const away = person("S-A4");
    const row = await rows.make("life.contact", { name: "Sample", evidence_id: await statement() });
    const hidden = await rows.make("life.contact", { health_subject_id: away });
    const foreign = await theirs.make("life.contact");
    const change = { name: "Other" };
    for (const id of [randomUUID(), hidden.contact_id, foreign.contact_id])
      expect(await refuse("contact", id, 1, change)).toEqual({ outcome: "not_found" });
    expect(await refuse("contact", row.contact_id, 2, change)).toEqual({
      ...{ outcome: "stale_version", current: { row_version: 1, fields: { state: "entered", name: "Sample" } } },
    });
    const right = await grantHealth(db.admin, a, a, away, "health.read");
    await ready(hidden.evidence_id, "available");
    for (const version of [1, 2])
      expect(await refuse("contact", hidden.contact_id, version, change)).toEqual({ outcome: "denied" });
    expect(await codeOf(write("contact", row.contact_id, 2, change, "corrected", null, row.evidence_id))).toBe("55000");
    expect(await one("contact", row.contact_id)).toEqual(row);
    expect(await history(row.contact_id)).toEqual([]);
    await revoke(right);
  });

  it("is not there while all its sources are revoked, and comes back with any of them", async () => {
    const [said, document] = [await statement(), (await rows.make("source.evidence")).evidence_id];
    const row = await rows.make("life.contact", { evidence_id: said, support: { phone: document }, name: "Sample" });
    const ask = () => refuse("contact", row.contact_id, 1, { name: "Other" });
    await ready(said, "suppressed");
    expect(await ask()).toBeNull();
    await ready(document, "revoked");
    expect(await ask()).toEqual({ outcome: "not_found" });
    await ready(document, "unverified");
    expect(await ask()).toBeNull();
  });

  it("tells a caller that may only add about one of its people no value, only the version", async () => {
    const [self, other] = [a.self, person("S-A3")];
    const row = await rows.make("life.contact", {
      ...{ health_subject_id: self, health_also: [other], name: "Sample", evidence_id: await statement() },
    });
    const ask = async (read: string[]) => {
      const scopes = ["aidar.context", "aidar.events.write", "aidar.health.read", "aidar.health.write"];
      const { verifier } = await grantClient(db.admin, a, scopes, { read, add: [self, other] });
      const client: Caller = ["client", verifier, "mcp:submit_event"];
      return refuse("contact", row.contact_id, 4, { name: "Other" }, "corrected", client);
    };
    const shown = { state: "entered", name: "Sample" };
    for (const [read, fields] of [
      [[self, other], shown],
      [[self], {}],
      [[other], {}],
    ] as [string[], object][])
      expect(await ask(read)).toEqual({ outcome: "stale_version", current: { row_version: 1, fields } });
  });

  it("gives the marks of both its people to every version", async () => {
    const both = { health_subject_id: a.self, health_also: [person("S-A3")] };
    const row = await rows.make("life.contact", { ...both, evidence_id: await statement() });
    await write("contact", row.contact_id, 1, { name: "Other" }, "corrected", null, await statement());
    expect(await history(row.contact_id)).toMatchObject([both, both]);
  });

  it("takes no column that does not exist or that Aidar fills itself", async () => {
    const row = await rows.make("life.contact", { evidence_id: await statement() });
    for (const wrong of [
      { colour: "red" },
      { row_version: 9 },
      { evidence_id: randomUUID() },
      { health_subject_id: a.self },
    ])
      expect(await codeOf(write("contact", row.contact_id, 1, wrong, "corrected", null, row.evidence_id))).toBe(
        "22023",
      );
  });
});
