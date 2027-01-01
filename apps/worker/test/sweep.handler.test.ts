// The scheduled handler of the built Worker against the real database and a simulated drive (steps W-04, KD-03 and KD-04,
// DOC-QUOTE of FX-RENEWAL). Simulation: no schedule is configured and no provider is called.
import { createHash, randomBytes } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeAll, describe, expect, it } from "vitest";
import { idOf } from "../../../ops/db/test/seed.ts";
import { type Place, type Renewal, seedSources } from "../../../ops/db/test/slice-seed.ts";
import { Browser, placeOf, useStack } from "../../api/test/stack.ts";
import type { TestWorker } from "../../api/test/worker.ts";

const drive = createSimulatedDrive();
const stack = useStack("sweep", { simulators: [drive] });
const EVENING = "2027-02-11T18:04:00-05:00";
const MORNING = "2027-02-12T08:04:00-05:00";
let worker: TestWorker;
let settings: Record<string, string>;
let a: Place;

const quote = (loadFixtures().get("FX-RENEWAL") as unknown as Renewal).sources.find((doc) => doc.id === "DOC-QUOTE");
const deposit = (no: 1 | 2) => {
  const revision = quote?.revisions?.find(({ rev }) => rev === no);
  drive.put({
    ...{ id: "DOC-QUOTE", parent: "SRC-A-GD1.Insurance", name: quote?.name as string },
    ...{ revision: `head-${no}`, modified: revision?.modified as string },
  });
};
const accountOf = (place: Place, source: string) => drive.account(`simulated.${idOf(place.tenant, source)}`);
/** Makes this folder due at that time, and lets the schedule run once. */
const sweepOf = async (folder: string, at: string) => {
  await stack.admin.query("update ops.job set due_at = $2 where object_id = $1", [idOf(a.tenant, folder), at]);
  return run(at.replace(":00:00", ":04:00"));
};
/** Every run of the schedule from one hour to another, as it comes. */
const hours = async (from: string, count: number) => {
  for (let i = 0; i < count; i += 1) await run(new Date(Date.parse(from) + i * 3_600_000).toISOString());
};
const describeItem = async (folder: string, ref: string) => {
  const { rows } = await stack.admin.query(
    `select b.state, b.stopped_by, (select e.availability from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
       join source.evidence e using (tenant_id, item_revision_id) where i.native_item_ref = $2) as item
     from source.drive_binding b where b.drive_binding_id = $1`,
    [idOf(a.tenant, folder), ref],
  );
  return rows[0];
};
const run = async (at: string) => {
  const before = { drive: drive.requests(), database: stack.neon.requests() };
  stack.neon.setClock(at);
  await worker.scheduled(at);
  return { drive: drive.requests() - before.drive, database: stack.neon.requests() - before.database };
};
const revisions = async () =>
  (
    await stack.admin.query(
      `select r.revision_no as no, r.revision_ref as ref, r.name_label as name,
              (select count(*)::int from ops.receipt x where x.result ->> 'item_revision_id' = r.item_revision_id::text) as receipts,
              (select count(*)::int from source.evidence e where e.item_revision_id = r.item_revision_id) as evidence
       from source.item_revision r join source.drive_item i using (tenant_id, drive_item_id)
       where i.native_item_ref = 'DOC-QUOTE' order by 1`,
    )
  ).rows;

beforeAll(async () => {
  const [first, second] = [new Browser(stack.worker), new Browser(stack.worker)];
  await first.signIn(stack);
  await second.signIn(stack);
  a = await placeOf(first);
  const b = await placeOf(second);
  await seedSources(stack.admin, { "WS-A": a, "WS-B": b }, "2027-02-11T17:00:00-05:00");
  await stack.admin.query("update ops.job set due_at = $1", [EVENING]);
  const secret = randomBytes(32).toString("base64url");
  await stack.admin.query(
    "insert into access.service_credential (kind, session_role, verifier) values ('job_service', 'aidar_app', $1)",
    [createHash("sha256").update(secret).digest()],
  );
  for (const root of ["Receipts", "Insurance", "Inbox"]) drive.addFolder(`SRC-A-GD1.${root}`);
  accountOf(a, "SRC-A-GD2").addFolder("SRC-A-GD2.Inbox");
  for (const root of ["Policies", "Travel"]) accountOf(a, "SRC-A-OD1").addFolder(`SRC-A-OD1.${root}`);
  accountOf(b, "SRC-B-OD1").addFolder("SRC-B-OD1.Insurance");
  settings = {
    ...{ AIDAR_JOB_CREDENTIAL: secret, AIDAR_ACTIVE_ZONES: "America/Toronto", AIDAR_SIMULATED_DRIVE: drive.origin },
  };
  worker = await stack.another(settings);
});

describe("the scheduled handler", () => {
  it("calls nothing outside the active window, and nothing without its settings", async () => {
    expect(await run("2027-02-11T05:04:00-05:00")).toEqual({ drive: 0, database: 0 });
    const before = stack.neon.requests();
    await stack.worker.scheduled(EVENING);
    expect(stack.neon.requests()).toBe(before);
  });

  it("claims nothing for a person who is not on the access list, and the job waits as it was", async () => {
    const jobs = async () => (await stack.admin.query("select * from ops.job order by job_id")).rows;
    const before = await jobs();
    const calls = drive.requests();
    const closed = await stack.another({ ...settings, ALLOWED_USERS: "" });
    stack.neon.setClock(EVENING);
    await closed.scheduled(EVENING);
    expect([drive.requests(), await jobs()]).toEqual([calls, before]);
  });

  it("registers both revisions of DOC-QUOTE once, inside the request limit", async () => {
    deposit(1);
    const evening = await run(EVENING);
    expect(evening.drive).toBeGreaterThan(0);
    expect(evening.drive + evening.database).toBeLessThanOrEqual(40);
    deposit(2);
    await run(MORNING);
    await run("2027-02-13T08:04:00-05:00");
    expect(await revisions()).toEqual([
      { no: 1, ref: "head-1", name: quote?.name, receipts: 1, evidence: 1 },
      { no: 2, ref: "head-2", name: quote?.name, receipts: 1, evidence: 1 },
    ]);
  });

  it("goes on in the next hour at the stored position after the provider stopped for the whole account", async () => {
    for (let i = 0; i < 5; i += 1) {
      drive.put({
        ...{ id: `N-${i}`, parent: "SRC-A-GD1.Insurance", name: `${i}.pdf`, revision: "1" },
        modified: "2027-02-13T12:00:00-05:00",
      });
    }
    drive.limitPages(2);
    const insurance = idOf(a.tenant, "SRC-A-GD1/Insurance");
    await stack.admin.query(
      "update ops.job set due_at = case when object_id = $1 then $2::timestamptz else 'infinity' end",
      [insurance, "2027-02-14T08:00:00-05:00"],
    );
    drive.fail(401, "authError", 3);
    await run("2027-02-14T08:04:00-05:00");
    const count = async () =>
      (await stack.admin.query("select count(*)::int as n from source.drive_item where native_item_ref like 'N-%'"))
        .rows[0].n;
    const partly = await count();
    expect(partly).toBeGreaterThan(0);
    expect(partly).toBeLessThan(5);
    await run("2027-02-14T09:04:00-05:00");
    expect(await count()).toBe(5);
    const { rows } = await stack.admin.query(
      "select count(*)::int as receipts from ops.receipt where operation = 'register_revision'",
    );
    expect(rows).toEqual([{ receipts: 7 }]);
  });

  it("reads the folders below a selected one, and never asks for anything in an excluded one", async () => {
    drive.limitPages(100);
    const [insurance, connection] = [idOf(a.tenant, "SRC-A-GD1/Insurance"), idOf(a.tenant, "SRC-A-GD1")];
    for (const [ref, parent] of [
      ["OPEN", "SRC-A-GD1.Insurance"],
      ["DEEP", "OPEN"],
      ["DENIED", "OPEN"],
      ["DENIED-BELOW", "DENIED"],
    ] as const) {
      drive.addFolder(ref, parent);
      drive.put({
        id: `IN-${ref}`,
        parent: ref,
        name: `${ref}.pdf`,
        revision: "1",
        modified: "2027-02-14T10:00:00-05:00",
      });
    }
    await stack.admin.query(
      `insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason)
       values ($1, $2, 'exclude', 'main', 'DENIED', 'private')`,
      [a.tenant, connection],
    );
    await stack.admin.query("update ops.job set due_at = $2 where object_id = $1", [
      insurance,
      "2027-02-15T08:00:00-05:00",
    ]);
    const before = drive.trace().length;
    await run("2027-02-15T08:04:00-05:00");
    const { rows } = await stack.admin.query(
      "select native_item_ref as ref from source.drive_item where native_item_ref like 'IN-%' order by 1",
    );
    expect(rows.map((row) => row.ref)).toEqual(["IN-DEEP", "IN-OPEN"]);
    const trace = drive.trace().slice(before);
    expect(trace.some((url) => url.includes("DEEP"))).toBe(true);
    expect(trace.filter((url) => url.includes("DENIED"))).toEqual([]);
  });

  it("asks each account with its own token, so that an equal identity stays two folders", async () => {
    accountOf(a, "SRC-A-GD2").put({
      ...{
        id: "IN-OPEN",
        parent: "SRC-A-GD2.Inbox",
        name: "other.pdf",
        revision: "1",
        modified: "2027-02-14T10:00:00-05:00",
      },
    });
    await stack.admin.query("update ops.job set due_at = $2 where object_id = $1", [
      ...[idOf(a.tenant, "SRC-A-GD2/Inbox"), "2027-02-16T08:00:00-05:00"],
    ]);
    await run("2027-02-16T08:04:00-05:00");
    const { rows } = await stack.admin.query(
      `select r.name_label as name from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
       where i.native_item_ref = 'IN-OPEN' order by 1`,
    );
    expect(rows.map((row) => row.name)).toEqual(["OPEN.pdf", "other.pdf"]);
  });

  it("takes a file or a folder in the trash away, and gives it back after it returned", async () => {
    const put = (id: string, parent: string) =>
      drive.put({ ...{ id, parent, name: `${id}.pdf`, revision: "1" }, modified: "2027-02-16T10:00:00-05:00" });
    drive.addFolder("SLIPS", "SRC-A-GD1.Receipts");
    put("SLIP", "SRC-A-GD1.Receipts");
    put("IN-SLIPS", "SLIPS");
    const items = async () => [
      (await describeItem("SRC-A-GD1/Receipts", "SLIP")).item,
      (await describeItem("SRC-A-GD1/Receipts", "IN-SLIPS")).item,
    ];
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T08:00:00-05:00");
    expect(await items()).toEqual(["available", "available"]);
    drive.trash("SLIP");
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T09:00:00-05:00");
    expect(await items()).toEqual(["revoked", "available"]);
    drive.trash("SLIP", false);
    drive.trash("SLIPS");
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T10:00:00-05:00");
    expect(await items()).toEqual(["available", "revoked"]);
    drive.trash("SLIPS", false);
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T11:00:00-05:00");
    expect(await items()).toEqual(["available", "available"]);
  });

  it("takes the files of a selected folder in the trash away, and brings them back by itself after it was restored", async () => {
    const receipts = () => describeItem("SRC-A-GD1/Receipts", "SLIP");
    drive.fail(503, "backendError");
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T12:00:00-05:00");
    expect(await receipts()).toEqual({ state: "active", stopped_by: null, item: "available" });
    drive.trash("SRC-A-GD1.Receipts");
    await sweepOf("SRC-A-GD1/Receipts", "2027-02-17T14:00:00-05:00");
    expect(await receipts()).toEqual({ state: "unverified", stopped_by: "root_gone", item: "revoked" });
    drive.trash("SRC-A-GD1.Receipts", false);
    await hours("2027-02-17T15:04:00-05:00", 26);
    expect(await receipts()).toEqual({ state: "active", stopped_by: null, item: "available" });
  });

  it("finds a file once that was placed in an Inbox while nobody had Aidar open", async () => {
    drive.put({
      ...{ id: "PLACED", parent: "SRC-A-GD1.Inbox", name: "placed.pdf", revision: "1" },
      modified: "2027-02-18T19:30:00-05:00",
    });
    await hours("2027-02-18T20:04:00-05:00", 14);
    const { rows } = await stack.admin.query(
      `select count(distinct i.drive_item_id)::int as items, count(distinct r.item_revision_id)::int as revisions,
         count(distinct e.evidence_id)::int as evidence from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
       join source.evidence e using (tenant_id, item_revision_id) where i.native_item_ref = 'PLACED'`,
    );
    expect(rows).toEqual([{ items: 1, revisions: 1, evidence: 1 }]);
  });

  it("reads OneDrive in the same way, and stops at a folder that the provider marks as one of photos", async () => {
    const one = accountOf(a, "SRC-A-OD1");
    const put = (id: string, parent: string) =>
      one.put({ ...{ id, parent, name: `${id}.pdf`, revision: "1" }, modified: "2027-02-18T10:00:00-05:00" });
    one.addFolder("OD-SUB", "SRC-A-OD1.Policies");
    put("POLICY", "OD-SUB");
    await sweepOf("SRC-A-OD1/Policies", "2027-02-19T12:00:00-05:00");
    expect(await describeItem("SRC-A-OD1/Policies", "POLICY")).toMatchObject({ state: "active", item: "available" });
    one.trash("OD-SUB");
    await sweepOf("SRC-A-OD1/Policies", "2027-02-19T14:00:00-05:00");
    expect(await describeItem("SRC-A-OD1/Policies", "POLICY")).toMatchObject({ state: "active", item: "revoked" });
    one.trash("OD-SUB", false);
    one.addFolder("PHONE", "OD-SUB", "cameraRoll");
    put("PICTURE", "PHONE");
    await sweepOf("SRC-A-OD1/Policies", "2027-02-19T16:00:00-05:00");
    expect(await describeItem("SRC-A-OD1/Policies", "PICTURE")).toEqual({
      ...{ state: "unverified", stopped_by: "unknown_location", item: null },
    });
  });

  it("shows a drive that it cannot reach as a gap, never as read", async () => {
    worker = await stack.another({ ...settings, AIDAR_SIMULATED_DRIVE: "" });
    const before = drive.requests();
    await sweepOf("SRC-A-OD1/Travel", "2027-02-20T12:00:00-05:00");
    expect(drive.requests()).toBe(before);
    const { rows } = await stack.admin.query(
      "select v.last_outcome from source.coverage v where v.connection_id = $1 and v.folder_class = 'drive_knowledge'",
      [idOf(a.tenant, "SRC-A-OD1")],
    );
    expect(rows).toEqual([{ last_outcome: "failed" }]);
  });
});
