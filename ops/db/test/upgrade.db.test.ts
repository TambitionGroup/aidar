// PA-02, Data Design 09, "The case and the event of an open item": a database of the release before keeps what its open items
// belong to. The release before let an item name the event of a case, as it names the event of a document.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, it } from "vitest";
import { bootstrap } from "../src/bootstrap.ts";
import { connection, withClient } from "../src/connect.ts";
import { migrate, readMigrations } from "../src/migrate.ts";
import { createPlatformDatabase } from "../src/test-stack.ts";
import { itemCalls } from "./item-calls.ts";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";
import { keepSessions, useDatabase } from "./suite.ts";

const upgrade = (database: string, until = "9999") =>
  withClient(connection("aidar_migrator", database), (client) =>
    migrate(
      client,
      readMigrations().filter((file) => file.name < until),
    ),
  );
/** A database as the release before this step left it. */
async function releaseBefore(label: string): Promise<string> {
  const database = `t_${label}_${randomBytes(4).toString("hex")}`;
  await createPlatformDatabase(database);
  await withClient(connection("aidar_owner", database), bootstrap);
  await upgrade(database, "0056");
  const clock = readFileSync(join(import.meta.dirname, "clock.sql"), "utf8");
  await withClient(connection("postgres", database), (client) =>
    client.query(`begin; set local role aidar_ddl; ${clock}; commit`),
  );
  return database;
}

const db = useDatabase("upgrade", releaseBefore);
const { send } = itemCalls(db);
const ids: Record<string, string> = {};
const events: Record<string, string> = {};
const reminders: Record<string, string> = {};

beforeAll(async () => {
  const { tenant, account } = db.seed.actors["U-A1"] as Actor;
  const person = db.seed.subjects["S-A3"] as string;
  const rows = new Rows(db.admin, { tenant_id: tenant, actor: account });
  const event = async (name: string, values: Row) => {
    const { event_id } = await rows.make("life.event", { state: "active", ...values });
    await rows.make("life.event_version", { event_id, version_no: 1, title: name, state: "active", fields: "{}" });
    events[name] = event_id as string;
    return event_id as string;
  };
  const item = async (title: string, event_id: string, values: Row = {}) => {
    const row = { title, event_id, state: "open", due_on: "2027-04-01", ...values };
    ids[title] = (await rows.make("life.obligation", row)).obligation_id as string;
  };
  const move = await event("Move", { kind: "case" });
  await rows.make("knowledge.case", { case_id: move });
  await item("Hire a van", move, { created_at: "2027-01-01T12:00:00Z" });
  await item("Give notice", move, { kind: "decision", created_at: "2027-01-02T12:00:00Z" });
  await item("Order boxes", move, { created_at: "2027-01-03T12:00:00Z", state: "done" });
  const clinic = await event("Clinic", { kind: "case", health_subject_id: person });
  await rows.make("knowledge.case", { case_id: clinic, health_subject_id: person });
  await item("Call the clinic", clinic, { health_subject_id: person });
  await item("Ask for the letter", await event("Without its case", { kind: "case" }));
  const bill = await event("Bill", { kind: "invoice" });
  await item("Pay the bill", bill, { created_at: "2027-01-01T12:00:00Z" });
  await item("Keep the bill", bill, { kind: "decision", created_at: "2027-01-02T12:00:00Z" });
  const remind = async (name: string, of: Row, remind_on: string, state = "active") => {
    reminders[name] = (await rows.make("life.reminder", { ...of, remind_on, state })).reminder_id as string;
  };
  await remind("a week before", { obligation_id: ids["Hire a van"] }, "2027-03-25");
  await remind("the same day again", { obligation_id: ids["Hire a van"] }, "2027-03-25", "cancelled");
  await remind("after its day", { obligation_id: ids["Give notice"] }, "2027-04-05");
  await remind("later after its day", { obligation_id: ids["Give notice"] }, "2027-04-07");
  // 03:30 UTC of 11 May is still 10 May in the zone of the workspace.
  await db.admin.query("update life.event_version set starts_at = '2027-05-11T03:30:00Z' where event_id = $1", [move]);
  await remind("of the event", { event_id: move }, "2027-05-08");
  await remind("of an event without a day", { event_id: bill }, "2027-05-08");
  for (const [name, health_subject_id] of [["Clinic lease", person] as const, ["Parking", null] as const]) {
    const { contract_id } = await rows.make("life.contract", { counterparty: name, health_subject_id });
    await rows.make("life.invoice", { counterparty: name, contract_id, health_subject_id: person });
  }
  const evidence = await rows.make("source.evidence", { kind: "user_statement", stated_by: account });
  for (const [title, health_subject_id] of [["Results", person] as const, ["Dentures", null] as const]) {
    const { proposal_id } = await rows.make("life.proposal", { state: "proposed", health_subject_id });
    await rows.make("life.proposal_revision", { proposal_id, title, content: {}, evidence_id: evidence.evidence_id });
  }
  await keepSessions(db.admin);
  await upgrade(db.database);
}, 120_000);

const places = async () => {
  const { rows } = await db.admin.query(
    `select title, case_id, event_id, beside_event_id, health_taken from life.obligation where obligation_id = any ($1)`,
    [Object.values(ids)],
  );
  const name = (id: string | null) => Object.keys(events).find((key) => events[key] === id) ?? null;
  return Object.fromEntries(
    rows.map((row) => [
      row.title,
      {
        case: name(row.case_id),
        event: name(row.event_id),
        beside: name(row.beside_event_id),
        taken: row.health_taken,
      },
    ]),
  );
};

it("moves every open item of a case from the event to the case, and a second item of a document stands beside it", async () => {
  const of = (place: "case" | "event" | "beside", name: string, taken = false) => ({
    ...{ case: null, event: null, beside: null, taken },
    [place]: name,
  });
  expect(await places()).toEqual({
    "Hire a van": of("case", "Move"),
    "Give notice": of("case", "Move"),
    "Order boxes": of("case", "Move"),
    "Call the clinic": of("case", "Clinic", true),
    "Ask for the letter": of("beside", "Without its case"),
    "Pay the bill": of("event", "Bill"),
    "Keep the bill": of("beside", "Bill"),
  });
});

it("says of every reminder for which day it is, so that it moves with that day", async () => {
  const of = async (name: string) => {
    const { rows } = await db.admin.query(
      "select for_date::text, lead_days, remind_on::text from life.reminder where reminder_id = $1",
      [reminders[name]],
    );
    return Object.values(rows[0]);
  };
  expect(await of("a week before")).toEqual(["2027-04-01", 7, "2027-03-25"]);
  expect(await of("the same day again")).toEqual([null, null, "2027-03-25"]);
  expect(await of("after its day")).toEqual(["2027-04-01", null, "2027-04-05"]);
  expect(await of("later after its day")).toEqual([null, null, "2027-04-07"]);
  expect(await of("of the event")).toEqual(["2027-05-10", 2, "2027-05-08"]);
  expect(await of("of an event without a day")).toEqual([null, null, "2027-05-08"]);
  const answer = await send(ids["Hire a van"] as string, { action: "correct", changes: { due: "2027-04-20" } });
  expect(answer.outcome).toBe("committed");
  const { rows } = await db.admin.query(
    "select for_date::text, lead_days, remind_on::text from life.reminder where obligation_id = $1 and state = 'active'",
    [ids["Hire a van"]],
  );
  expect(rows).toEqual([{ for_date: "2027-04-20", lead_days: 7, remind_on: "2027-04-13" }]);
});

it("knows which invoice took the health marker from its contract", async () => {
  const { rows } = await db.admin.query(
    "select counterparty, health_taken from life.invoice where counterparty in ('Clinic lease', 'Parking') order by 1",
  );
  expect(rows).toEqual([
    { counterparty: "Clinic lease", health_taken: true },
    { counterparty: "Parking", health_taken: false },
  ]);
});

it("lets a person correct the item of a case after the upgrade", async () => {
  for (const title of ["Hire a van", "Give notice"]) {
    const answer = await send(ids[title] as string, { action: "correct", changes: { due: "2027-04-09" } });
    expect([title, answer.outcome, answer.issues]).toEqual([title, "committed", undefined]);
  }
});

it("knows for whom the words of a proposal were written, so that an approval after a marking is asked for again", async () => {
  const { rows } = await db.admin.query(
    "select title, made_under from life.proposal_revision where title in ('Results', 'Dentures') order by 1",
  );
  expect(rows).toEqual([
    { title: "Dentures", made_under: [] },
    { title: "Results", made_under: [db.seed.subjects["S-A3"]] },
  ]);
  expect((await db.admin.query("select distinct reported_through from source.evidence")).rows).toEqual([
    { reported_through: null },
  ]);
});
