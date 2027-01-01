// KD-02: a file from the browser (Data Design section 08, source.upload; API contract 05C, An upload from the browser).
// The address at the provider is a secret of one person, and the file is stored once, whoever finds it first.
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readCopy } from "./drill.ts";
import { type Actor, idOf, put } from "./seed.ts";
import { reconnect, seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, errorOf as refusalOf, useDatabase } from "./suite.ts";
import { type Any, file, pageOf, sweeper } from "./sweeper.ts";

const db = useDatabase("upload");
let a: Actor;
let b: Actor;
const id = (name: string) => idOf(a.tenant, name);
const { only, read, run, record } = sweeper(db, () => a.tenant);
const NOW = "2027-03-01T09:30:00-05:00";
const at = (hours: number) => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString();
const hex = () => randomBytes(32).toString("hex");
const INBOX = "SRC-A-GD1/Inbox/personal";
const ROOT = "SRC-A-GD1.Inbox";
const ADDRESS = Buffer.from("encrypted address").toString("hex");

type Call = { now?: string; actor?: Actor; client?: typeof db.app };
const call = (name: string, route: string, args: object, { now = NOW, actor = a, client = db.app }: Call = {}) =>
  callApi<Any>(client, ["user", actor.session, `rest:${route}`], `api.${name}`, args, { now, mode: "write" });
const wanted = (more: object = {}) => ({
  ...{ folder_binding_id: id(INBOX), name: "Receipt.pdf", mime_type: "application/pdf", size: 1024 },
  ...more,
});
const open = (input: object = {}, { key = hex(), fingerprint = hex(), ...more }: Call & Record<string, Any> = {}) =>
  call("open_upload", "openUpload", { request_key: key, fingerprint, input: wanted(input) }, more);
const keep = (upload_id: string, more: object = {}, options: Call = {}) =>
  call("keep_upload", "openUpload", { upload_id, chain: [], address: ADDRESS, key_no: 1, ...more }, options);
/** An upload with its address, ready for the bytes. */
async function opened(input: object = {}, options: Call = {}): Promise<string> {
  const { outcome, data } = await open(input, options);
  expect(outcome).toBe("look");
  await keep(data.upload_id, {}, options);
  return data.upload_id;
}
/** What the Worker read at the provider. */
const placed = (ref: string, more: object = {}) => ({
  ...{ ...file(ref, "r1", "2027-03-01T09:31:00-05:00", "Receipt.pdf"), parent: ROOT, mime_type: "application/pdf" },
  ...more,
});
const complete = (upload: string, ref: string, found?: object, options: Call = {}) =>
  call("complete_upload", "completeUpload", { id: upload, provider_ref: ref, ...(found && { found }) }, options);
const finish = (upload: string, ref: string, more: object = {}, options: Call = {}) =>
  complete(upload, ref, { chain: [], file: placed(ref, more) }, options);
const reasons = (answer: Any) => [
  answer.outcome,
  ...(answer.issues ?? []).map((x: Any) => [x.path.join("."), x.reason]),
];
const rowOf = async (upload: string) =>
  (await db.admin.query("select * from source.upload where upload_id = $1", [upload])).rows[0];
const stored = async (ref: string) =>
  (
    await db.admin.query(
      `select r.revision_ref, r.revision_no, i.current_revision_id = r.item_revision_id as current, i.parent_ref,
         (select count(*)::int from source.evidence e where e.item_revision_id = r.item_revision_id) as evidence,
         (select count(*)::int from ops.receipt x where x.operation = 'register_revision' and x.request_key = r.item_revision_id::text) as receipts
       from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id) where i.native_item_ref = $1 order by 2`,
      [ref],
    )
  ).rows;
const ONCE = { revision_ref: "r1", revision_no: 1, current: true, parent_ref: ROOT, evidence: 1, receipts: 1 };
/** What the owner of the source does. */
const end = (table: string, key: string, state: string) =>
  asPrincipal(
    db.app,
    ["user", a.session, "rest:changeSource"],
    () => db.app.query(`update source.${table} set state = $2 where ${table}_id = $1`, [id(key), state]),
    "commit",
  );

beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, "2027-02-28T08:00:00-05:00");
  await db.admin.query(
    "update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'",
  );
});
beforeEach(() => db.admin.query("delete from source.upload"));

describe("an upload that is opened", () => {
  it("says where the file goes, and gives the kept address again for the same key", async () => {
    const request = { key: hex(), fingerprint: hex() };
    const first = await open({}, request);
    const upload = first.data.upload_id;
    expect(first).toEqual({
      ...{ outcome: "look", receipt: "committed", provider: "google_drive", connection_id: id("SRC-A-GD1") },
      ...{ root_ref: ROOT, drive_ref: "main", denied: [] },
      data: { upload_id: upload, receipt_id: expect.any(String), committed_at: expect.any(String) },
    });
    expect(await rowOf(upload)).toMatchObject({
      ...{ state: "opening", account_id: a.account, mime_type: "application/pdf", size: "1024" },
      ...{ encrypted_address: null, key_no: null, ended_at: null },
    });
    const kept = await keep(upload);
    expect(kept).toEqual({ outcome: "kept", address: ADDRESS, key_no: 1, expires_at: expect.any(String) });
    expect(new Date(kept.expires_at).toISOString()).toBe(at(24));
    const again = await open({}, { ...request, now: at(3) });
    expect(again).toEqual({
      outcome: "replay",
      data: first.data,
      address: ADDRESS,
      key_no: 1,
      expires_at: kept.expires_at,
    });
    expect(await open({}, { ...request, fingerprint: hex() })).toEqual({ outcome: "conflict_key" });
  });

  it("goes on with the same row when the Worker ended before it had an address, for a new day from then on", async () => {
    const request = { key: hex(), fingerprint: hex() };
    const first = await open({}, request);
    const again = await open({}, { ...request, now: at(2) });
    expect(again).toMatchObject({ outcome: "look", receipt: "replay", data: first.data });
    expect(new Date((await keep(first.data.upload_id, {}, { now: at(2) })).expires_at).toISOString()).toBe(at(26));
  });

  it("keeps the first address when one key is pressed twice at once", async () => {
    const { data } = await open();
    await keep(data.upload_id);
    const other = Buffer.from("another address").toString("hex");
    expect(await keep(data.upload_id, { address: other })).toMatchObject({ address: ADDRESS });
  });

  it("has no address any more for the same key once it has ended", async () => {
    const request = { key: hex(), fingerprint: hex() };
    const { data } = await open({}, request);
    await keep(data.upload_id);
    expect(await open({}, { ...request, now: at(24) })).toMatchObject({ outcome: "replay", address: null });
    expect(await rowOf(data.upload_id)).toMatchObject({ state: "expired", encrypted_address: null, key_no: null });
    expect((await rowOf(data.upload_id)).ended_at.toISOString()).toBe(at(24)); // the end is the expiry, not the look at it
  });

  it("is refused for what does not belong into an Inbox", async () => {
    const refused = async (input: object) => reasons(await open(input));
    for (const [input, path, reason] of [
      [{ mime_type: "application/zip" }, "mime_type", "type_not_allowed"],
      [{ mime_type: "application/vnd.ms-excel.sheet.macroenabled.12" }, "mime_type", "type_not_allowed"],
      [{ name: "Receipt.exe" }, "name", "not_allowed"],
      [{ name: ".pdf" }, "name", "not_allowed"],
      [{ name: "photo.pdf", mime_type: "image/jpeg" }, "name", "not_allowed"],
      [{ size: 0 }, "size", "out_of_range"],
      [{ size: 100 * 1024 * 1024 + 1 }, "size", "out_of_range"],
    ] as const)
      expect([input, await refused(input)]).toEqual([input, ["invalid", [path, `issue.${reason}`]]]);
    for (const input of [
      { name: "Scan.JPEG", mime_type: "image/jpeg" },
      { name: "a.b.xlsx", mime_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
      { size: 100 * 1024 * 1024 },
    ])
      expect((await open(input)).outcome).toBe("look");
  });

  it("follows the limits of the workspace where it has some", async () => {
    const limits = { "upload.max_bytes": 2000, "upload.max_open": 1, "upload.types": ["text/csv"] };
    for (const [key, value] of Object.entries(limits))
      await put(db.admin, "ops.config", { tenant_id: a.tenant, key, value: JSON.stringify(value) });
    const csv = { name: "list.csv", mime_type: "text/csv" };
    expect(reasons(await open())).toEqual(["invalid", ["mime_type", "issue.type_not_allowed"]]);
    expect(reasons(await open({ ...csv, size: 2001 }))).toEqual(["invalid", ["size", "issue.out_of_range"]]);
    expect((await open(csv)).outcome).toBe("look");
    expect(reasons(await open(csv))).toEqual(["invalid", ["", "issue.too_many_open"]]);
    await db.admin.query("delete from ops.config where key like 'upload.%'");
  });

  it("is one of twenty at most for an account, also when they are asked for at the same moment", async () => {
    for (let i = 0; i < 19; i += 1) await opened();
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app"), await db.connect("aidar_app")];
    const answers = await Promise.all(clients.map((client) => open({}, { client })));
    expect(answers.map(({ outcome }) => outcome).sort()).toEqual(["invalid", "invalid", "look"]);
    // One that never got an address counts for ten minutes only, and one that has expired not at all.
    expect((await open({}, { now: at(0.2) })).outcome).toBe("look");
    expect((await open({}, { now: at(24) })).outcome).toBe("look");
  });

  it("is refused for a folder that is not read at the moment", async () => {
    const answer = async () => reasons(await open());
    const notReady = ["invalid", ["folder_binding_id", "issue.folder_not_ready"]];
    for (const [table, key, state] of [
      ["connection", "SRC-A-GD1", "paused"],
      ["drive_binding", "SRC-A-GD1/Inbox", "paused"],
    ] as const) {
      await end(table, key, state);
      expect([table, await answer()]).toEqual([table, notReady]);
      await end(table, key, "active");
    }
    await put(db.admin, "source.scope_rule", {
      ...{ tenant_id: a.tenant, connection_id: id("SRC-A-GD1"), kind: "exclude", drive_ref: "main" },
      ...{ target_ref: "ABOVE", reason: "private" },
    });
    expect((await open()).denied).toEqual([{ target_ref: "ABOVE", drive_ref: "main" }]);
    const { data } = await open();
    expect(reasons(await keep(data.upload_id, { chain: ["ABOVE"] }))).toEqual(notReady);
    expect(await rowOf(data.upload_id)).toMatchObject({ state: "opening", encrypted_address: null });
    await db.admin.query("update source.scope_rule set ended_at = now() where target_ref = 'ABOVE'");
  });

  it("is not there for anybody but the owner of the source, and blocked for OneDrive", async () => {
    expect(await open({}, { actor: b })).toEqual({ outcome: "not_found" });
    expect(await open({ folder_binding_id: randomUUID() })).toEqual({ outcome: "not_found" });
    const upload = await opened();
    expect(await complete(upload, "U-X", undefined, { actor: b })).toEqual({ outcome: "not_found" });
    await expect(keep(upload, {}, { actor: b })).rejects.toThrow();
    // Another account of the same workspace.
    await db.admin.query("update source.connection set owner_account_id = $1 where connection_id = $2", [
      b.account,
      id("SRC-A-GD2"),
    ]);
    expect(await open({ folder_binding_id: id("SRC-A-GD2/Inbox/personal") })).toEqual({ outcome: "not_found" });
    await db.admin.query("update source.connection set owner_account_id = $1 where connection_id = $2", [
      a.account,
      id("SRC-A-GD2"),
    ]);
    const { rows } = await db.admin.query(
      `insert into source.folder_binding (tenant_id, connection_id, drive_binding_id, logical_destination)
       select tenant_id, connection_id, drive_binding_id, 'personal' from source.drive_binding where connection_id = $1 limit 1
       returning folder_binding_id`,
      [id("SRC-A-OD1")],
    );
    expect(await open({ folder_binding_id: rows[0].folder_binding_id })).toEqual({ outcome: "blocked" });
  });

  it("never goes into the folder for validated envelopes", async () => {
    const other = idOf(a.tenant, "exchange");
    await db.admin.query("update source.folder_binding set state = 'removed' where folder_binding_id = $1", [
      id(INBOX),
    ]);
    await db.admin.query(
      `insert into source.folder_binding (tenant_id, folder_binding_id, connection_id, drive_binding_id, logical_destination)
       values ($1, $2, $3, $4, 'exchange_b')`,
      [a.tenant, other, id("SRC-A-GD1"), id("SRC-A-GD1/Inbox")],
    );
    expect(reasons(await open({ folder_binding_id: other }))).toEqual([
      "invalid",
      ["folder_binding_id", "issue.not_allowed"],
    ]);
    await db.admin.query("delete from source.folder_binding where folder_binding_id = $1", [other]);
    await end("folder_binding", INBOX, "active");
  });
});

describe("an upload to the health folder of a person", () => {
  const folderOf = async (subject: string) => {
    const [root, folder] = [randomUUID(), randomUUID()];
    await db.admin.query(
      `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, health_subject_id)
       values ($1, $2, $3, 'main', $4, 'Health', $5)`,
      [a.tenant, root, id("SRC-A-GD1"), `HEALTH-${root}`, subject],
    );
    await db.admin.query(
      `insert into source.folder_binding (tenant_id, folder_binding_id, connection_id, drive_binding_id, logical_destination, subject_id, health_subject_id)
       values ($1, $2, $3, $4, 'health', $5, $5)`,
      [a.tenant, folder, id("SRC-A-GD1"), root, subject],
    );
    return { folder_binding_id: folder, root: `HEALTH-${root}` };
  };

  it("needs the right to write for that person, and carries the mark of that person everywhere", async () => {
    const { folder_binding_id, root } = await folderOf(db.seed.subjects["S-A3"] as string);
    const upload = await opened({ folder_binding_id });
    expect(await finish(upload, "H-1", { parent: root })).toMatchObject({ outcome: "committed" });
    const { rows } = await db.admin.query(
      `select u.health_subject_id = $2 and r.health_subject_id = $2 and e.health_subject_id = $2 and i.health_subject_id = $2 as marked
       from source.upload u join source.evidence e using (tenant_id, item_revision_id) join source.item_revision v using (tenant_id, item_revision_id)
       join source.drive_item i using (tenant_id, drive_item_id) join ops.receipt r on r.request_key = u.item_revision_id::text
       where u.upload_id = $1`,
      [upload, db.seed.subjects["S-A3"]],
    );
    expect(rows).toEqual([{ marked: true }]);
    const closed = await folderOf(db.seed.subjects["S-A4"] as string);
    expect(await open({ folder_binding_id: closed.folder_binding_id })).toEqual({ outcome: "not_found" });
  });

  it("is refused with the right to read alone", async () => {
    const { folder_binding_id } = await folderOf(db.seed.subjects["S-A3"] as string);
    const { rows } = await db.admin.query(
      "update access.grant set state = 'suspended' where subject_id = $1 and purpose = 'health.write' returning grant_id",
      [db.seed.subjects["S-A3"]],
    );
    expect(await open({ folder_binding_id })).toEqual({ outcome: "denied" });
    await db.admin.query("update access.grant set state = 'active' where grant_id = $1", [rows[0].grant_id]);
  });

  it("ends with its folder, also when whoever ends it has no right for that person", async () => {
    const { folder_binding_id } = await folderOf(db.seed.subjects["S-A3"] as string);
    const upload = await opened({ folder_binding_id });
    await db.admin.query("update source.upload set health_subject_id = $2 where upload_id = $1", [
      upload,
      db.seed.subjects["S-A4"],
    ]);
    await asPrincipal(
      db.app,
      ["user", a.session, "rest:sources"],
      () =>
        db.app.query("update source.folder_binding set state = 'removed' where folder_binding_id = $1", [
          folder_binding_id,
        ]),
      "commit",
    );
    expect(await rowOf(upload)).toMatchObject({ state: "expired", encrypted_address: null, key_no: null });
  });
});

describe("an upload that is completed", () => {
  it("is stored after the file was read at the provider, and once for every repetition", async () => {
    const upload = await opened();
    expect(await complete(upload, "U-1")).toEqual({
      ...{ outcome: "look", provider: "google_drive", connection_id: id("SRC-A-GD1"), root_ref: ROOT },
      ...{ drive_ref: "main", denied: expect.any(Array) },
    });
    const done = await finish(upload, "U-1");
    expect(done).toEqual({
      outcome: "committed",
      data: {
        ...{
          item_id: expect.any(String),
          item_revision_id: expect.any(String),
          revision_no: 1,
          intake_id: expect.any(String),
        },
        ...{ receipt_id: expect.any(String), committed_at: expect.any(String) },
      },
    });
    expect(await stored("U-1")).toEqual([ONCE]);
    expect(await rowOf(upload)).toMatchObject({
      ...{ state: "completed", encrypted_address: null, key_no: null, item_revision_id: done.data.item_revision_id },
    });
    expect((await rowOf(upload)).ended_at.toISOString()).toBe(at(0));
    expect(await complete(upload, "U-1")).toEqual({ ...done, outcome: "replay" });
    expect(await finish(upload, "U-1", {}, { now: at(30) })).toEqual({ ...done, outcome: "replay" });
    expect(reasons(await complete(upload, "U-2"))).toEqual(["invalid", ["provider_ref", "issue.not_allowed"]]);
  });

  it("stores nothing and stays open when the file is not the one that was announced", async () => {
    const upload = await opened();
    const answer = async (found: object) => reasons(await complete(upload, "U-3", { chain: [], ...found }));
    for (const [found, path, reason] of [
      [{ file: placed("U-3", { parent: "SRC-A-GD1.Insurance" }) }, "provider_ref", "not_in_folder"],
      [{ file: placed("U-3", { parent: null }) }, "provider_ref", "not_in_folder"],
      [{ file: null }, "provider_ref", "not_in_folder"],
      [{ file: placed("U-4") }, "provider_ref", "not_in_folder"],
      [{ file: placed("U-3", { size: 1023 }) }, "provider_ref", "size_differs"],
      [{ file: placed("U-3", { size: null }) }, "provider_ref", "size_differs"],
      [{ file: placed("U-3", { mime_type: "application/zip" }) }, "provider_ref", "type_not_allowed"],
      [{ file: placed("U-3"), chain: ["ABOVE-2"] }, "id", "folder_not_ready"],
      [{ file: placed("U-3"), failure: "incomplete_ancestry" }, "id", "folder_not_ready"],
    ] as const) {
      if ("chain" in found)
        await put(db.admin, "source.scope_rule", {
          ...{ tenant_id: a.tenant, connection_id: id("SRC-A-GD1"), kind: "exclude", drive_ref: "main" },
          ...{ target_ref: "ABOVE-2", reason: "private" },
        });
      expect([found, await answer(found)]).toEqual([found, ["invalid", [path, `issue.${reason}`]]]);
    }
    await end("connection", "SRC-A-GD1", "paused");
    expect(await answer({ file: placed("U-3") })).toEqual(["invalid", ["id", "issue.folder_not_ready"]]);
    await end("connection", "SRC-A-GD1", "active");
    expect(await stored("U-3")).toEqual([]);
    expect(await rowOf(upload)).toMatchObject({ state: "open", key_no: 1 });
    expect(await finish(upload, "U-3")).toMatchObject({ outcome: "committed" });
  });

  it("takes no file that a person has excluded", async () => {
    await put(db.admin, "source.scope_rule", {
      ...{ tenant_id: a.tenant, connection_id: id("SRC-A-GD1"), kind: "exclude", drive_ref: "main" },
      ...{ target_ref: "U-PRIVATE", reason: "private" },
    });
    expect(reasons(await finish(await opened(), "U-PRIVATE"))).toEqual([
      "invalid",
      ["provider_ref", "issue.not_in_folder"],
    ]);
  });

  it("is over after a day, and leaves the file to the sweep", async () => {
    const upload = await opened();
    expect(reasons(await finish(upload, "U-5", {}, { now: at(24) }))).toEqual([
      "invalid",
      ["id", "issue.upload_ended"],
    ]);
    expect(await stored("U-5")).toEqual([]);
  });

  it("gives the revision that a sweep has stored before, and the sweep adds nothing later", async () => {
    const [before, later] = [await opened(), await opened()];
    await read("SRC-A-GD1/Inbox", "2027-03-01T09:40:00-05:00", pageOf([ROOT], { items: [placed("U-6")] }));
    const done = await finish(before, "U-6", {}, { now: at(1) });
    expect(done).toMatchObject({ outcome: "committed", data: { revision_no: 1 } });
    expect(await stored("U-6")).toEqual([ONCE]);
    const { rows } = await db.admin.query("select receipt_id, principal_kind from ops.receipt where receipt_id = $1", [
      done.data.receipt_id,
    ]);
    expect(rows).toEqual([{ receipt_id: done.data.receipt_id, principal_kind: "job" }]);
    await finish(later, "U-7", {}, { now: at(1) });
    const items = [placed("U-6"), placed("U-7")];
    expect(await read("SRC-A-GD1/Inbox", "2027-03-01T12:10:00-05:00", pageOf([ROOT], { items }))).toMatchObject({
      registered: 0,
    });
    expect(await stored("U-7")).toEqual([ONCE]);
  });

  it("is stored once when the sweep meets it at the same moment", async () => {
    for (let i = 0; i < 5; i += 1) {
      const [upload, ref, now] = [await opened(), `U-RACE-${i}`, `2027-03-0${2 + i}T09:40:00-05:00`];
      const lease = await only("SRC-A-GD1/Inbox", now);
      await run(lease, "begin_sweep", now);
      const client = await db.connect("aidar_app");
      const [page, done] = await Promise.all([
        record(lease, now, pageOf([ROOT], { items: [placed(ref)] })),
        finish(upload, ref, {}, { client }),
      ]);
      expect([page.outcome, done.outcome]).toEqual(["complete", "committed"]);
      expect(await stored(ref)).toEqual([ONCE]);
    }
  });
});

describe("the rows of uploads", () => {
  const insert = (account: string, subject: string | null) => [
    `insert into source.upload (tenant_id, account_id, folder_binding_id, mime_type, size, started_at, expires_at, health_subject_id)
     values ($1, $2, $3, 'application/pdf', 1, now(), now() + interval '1 hour', $4)`,
    [a.tenant, account, id(INBOX), subject],
  ];
  it("are seen and written by their own account only, and with the rights for the person whom they concern", async () => {
    const own = await opened();
    for (const [account, subject] of [
      [b.account, null],
      [a.account, db.seed.subjects["S-A4"]],
    ])
      await db.admin.query(...(insert(account as string, subject as string | null) as [string, unknown[]]));
    await asPrincipal(db.app, ["user", a.session, "rest:openUpload"], async () => {
      expect((await db.app.query("select upload_id from source.upload")).rows).toEqual([{ upload_id: own }]);
      const write = (account: string, subject: string | null) =>
        refusalOf(db.app, ...(insert(account, subject) as [string, unknown[]]));
      expect(await write(a.account, null)).toBe("no error");
      expect(await write(b.account, null)).toBe("42501");
      expect(await write(a.account, db.seed.subjects["S-A4"] as string)).toBe("42501");
    });
    await asPrincipal(db.app, ["user", b.session, "rest:openUpload"], async () => {
      expect((await db.app.query("select upload_id from source.upload")).rows).toEqual([]);
    });
  });
});

describe("the address of an upload", () => {
  const secret = Buffer.from(ADDRESS, "hex");
  it("stands in no receipt, audit row or export, and the runtime role cannot read it", async () => {
    const upload = await opened();
    expect((await rowOf(upload)).encrypted_address.equals(secret)).toBe(true);
    for (const table of ["ops.receipt", "ops.audit_event", "ops.exception", "ops.outbox"]) {
      const { rows } = await db.admin.query(`select count(*)::int as n from ${table} x where x::text like $1`, [
        `%${ADDRESS}%`,
      ]);
      expect([table, rows[0].n]).toEqual([table, 0]);
    }
    const copy = await readCopy(db.database, db.seed.exportVerifier, NOW);
    expect(copy.has("source.upload")).toBe(false);
    await asPrincipal(db.app, ["user", a.session, "rest:openUpload"], async () => {
      expect(await refusalOf(db.app, "select encrypted_address from source.upload")).toBe("42501");
      expect(await refusalOf(db.app, "select upload_id from source.upload")).toBe("no error");
    });
  });

  it.each([
    ["the folder is no Inbox any more", "folder_binding", INBOX, "removed"],
    ["the source is disconnected", "connection", "SRC-A-GD1", "disconnected"],
  ])("is emptied in the same transaction when %s", async (_why, table, key, state) => {
    const [upload, other] = [await opened(), await opened({ folder_binding_id: id("SRC-A-GD2/Inbox/personal") })];
    await end(table, key, state);
    expect(await rowOf(upload)).toMatchObject({ state: "expired", encrypted_address: null, key_no: null });
    expect((await rowOf(upload)).ended_at).not.toBeNull();
    expect(await rowOf(other)).toMatchObject({ state: "open", key_no: 1 });
    await reconnect(db.admin, id("SRC-A-GD1"));
  });

  it("stays through a pause, and is emptied when the workspace closes", async () => {
    const upload = await opened();
    await end("connection", "SRC-A-GD1", "paused");
    expect(await rowOf(upload)).toMatchObject({ state: "open" });
    await end("connection", "SRC-A-GD1", "active");
    const state = (to: string) =>
      db.admin.query("update access.tenant set state = $2 where tenant_id = $1", [a.tenant, to]);
    await state("closed");
    expect(await rowOf(upload)).toMatchObject({ state: "expired", encrypted_address: null });
    await state("active");
  });
});
