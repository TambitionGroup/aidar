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

it("lets a person correct the item of a case after the upgrade", async () => {
  for (const title of ["Hire a van", "Give notice"]) {
    const answer = await send(ids[title] as string, { action: "correct", changes: { due: "2027-04-09" } });
    expect([title, answer.outcome, answer.issues]).toEqual([title, "committed", undefined]);
  }
});
