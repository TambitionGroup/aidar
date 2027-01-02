// KD-02 over HTTP: a file from the browser into a Google Drive Inbox (API contract 05C, An upload from the browser). The
// drive is simulated, and the browser sends the bytes to it without Aidar. Synthetic people only.
import { randomUUID } from "node:crypto";
import { type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeAll, describe, expect, it } from "vitest";
import { idOf } from "../../../ops/db/test/seed.ts";
import { type Place, seedSources } from "../../../ops/db/test/slice-seed.ts";
import { Browser, pinClock, placeOf, useStack } from "./stack.ts";

const drive = createSimulatedDrive();
const stack = useStack("api_uploads", { simulators: [drive] });
const ROOT = "SRC-A-GD1.Inbox";
let a: Browser;
let b: Browser;
let place: Place;
const id = (name: string) => idOf(place.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
type Sent = { browser?: Browser; key?: string };
async function post(path: string, schema: SchemaName, body: object, { browser = a, key = randomUUID() }: Sent = {}) {
  const response = await browser.fetch(path, { method: "POST", body, headers: { "idempotency-key": key } });
  const answer: Any = await response.json();
  const shape = response.status < 300 ? writeBody(schema) : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, code: answer.code, data: answer.data, issues: answer.issues };
}
const wanted = (change: object = {}) => ({
  ...{ folder_binding_id: id("SRC-A-GD1/Inbox/personal"), name: "Receipt.pdf", mime_type: "application/pdf", size: 9 },
  ...change,
});
const open = (change: object = {}, sent: Sent = {}) => post("/api/v1/uploads", "UploadReceipt", wanted(change), sent);
const complete = (upload: string, provider_ref: string, sent: Sent = {}) =>
  post(`/api/v1/uploads/${upload}/complete`, "UploadedItem", { provider_ref }, sent);
/** What the browser does with the address. The provider answers with the ID of the file. */
function bytes(address: string, body = "%PDF-1.7\n"): string {
  const answer = drive.handle({ method: "PUT", url: address, headers: new Headers(), body });
  expect(answer.status).toBe(200);
  return JSON.parse(answer.body).id;
}
const why = ({ status, code, issues }: Any) => [
  ...[status, code],
  ...(issues ?? []).map((x: Any) => [x.path.join("."), x.reason]),
];
/** How many addresses the service was asked for. */
const asked = () => drive.trace().filter((url) => url.includes("/upload/")).length;

beforeAll(async () => {
  await pinClock(stack, "2027-03-01T09:30:00-05:00");
  const worker = await stack.another({ AIDAR_SIMULATED_DRIVE: drive.origin });
  [a, b] = [new Browser(worker), new Browser(worker)];
  await a.signIn(stack);
  await b.signIn(stack);
  place = await placeOf(a);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-03-01T08:00:00-05:00");
  drive.addFolder("ABOVE");
  drive.addFolder(ROOT, "ABOVE");
  drive.addFolder("ELSEWHERE");
});

describe("a file from the browser", () => {
  it("goes to the drive of the person without Aidar, and is stored after Aidar has read it there", async () => {
    const opened = await open();
    expect([opened.status, opened.code]).toEqual([201, "COMMITTED"]);
    expect(opened.data.upload_url.startsWith(`${drive.origin}/upload/drive/v3/files?`)).toBe(true);
    expect([opened.data.chunk_bytes % (256 * 1024), opened.data.expires_at]).toEqual([0, "2027-03-02T14:30:00.000Z"]);
    const ref = bytes(opened.data.upload_url);
    const done = await complete(opened.data.upload_id, ref);
    expect([done.status, done.code, done.data.revision_no]).toEqual([201, "COMMITTED", 1]);
    const inbox = await (await a.fetch("/api/v1/inbox")).json(); // the page finds the same file in its list
    expect(JSON.stringify(inbox)).toContain(done.data.intake_id);
    const again = await complete(opened.data.upload_id, ref);
    expect([again.status, again.code, again.data]).toEqual([200, "REPLAY", done.data]);
  });

  it("goes on at the same address after the page was loaded again", async () => {
    const key = randomUUID();
    const first = await open({}, { key });
    const again = await open({}, { key });
    expect([again.status, again.code, again.data]).toEqual([200, "REPLAY", first.data]);
    expect(why(await open({ size: 10 }, { key }))).toEqual([409, "CONFLICT_KEY"]);
    const ref = bytes(first.data.upload_url);
    await complete(first.data.upload_id, ref);
    const ended = await open({}, { key });
    expect([ended.code, ended.data]).toEqual(["REPLAY", { ...first.data, upload_url: null }]);
  });

  it("has one address for a key that is pressed twice at once", async () => {
    const key = randomUUID();
    const [one, other] = await Promise.all([open({}, { key }), open({}, { key })]);
    expect(one.data).toEqual(other.data);
  });

  it("gets a new address for the same key when the service did not answer the first time", async () => {
    const key = randomUUID();
    drive.fail(500, "backendError");
    expect(why(await open({}, { key }))).toEqual([503, "UNAVAILABLE"]);
    drive.fail(403, "storageQuotaExceeded", 2); // the two folders are read, and then the address is refused
    expect(why(await open({}, { key }))).toEqual([503, "UNAVAILABLE"]);
    const later = await open({}, { key });
    expect([later.code, typeof later.data.upload_url]).toEqual(["REPLAY", "string"]);
  });

  it("keeps the address encrypted, for this deployment and this upload only", async () => {
    const { data } = await open();
    const { rows } = await stack.admin.query(
      "select encode(encrypted_address, 'escape') as kept, key_no from source.upload where upload_id = $1",
      [data.upload_id],
    );
    expect(rows).toEqual([{ kept: expect.any(String), key_no: 1 }]);
    expect(rows[0].kept).not.toContain("upload");
    const { rows: receipts } = await stack.admin.query(
      "select result from ops.receipt where result ->> 'upload_id' = $1",
      [data.upload_id],
    );
    expect(receipts).toEqual([{ result: { upload_id: data.upload_id } }]);
  });
});

describe("a file that is not taken", () => {
  it("is refused before the drive is asked anything", async () => {
    const before = drive.requests();
    expect(why(await open({ mime_type: "application/zip" }))).toEqual([
      ...[422, "INVALID"],
      ["mime_type", "issue.type_not_allowed"],
    ]);
    expect(why(await open({ name: "a/b.pdf" }))).toEqual([422, "INVALID", ["name", expect.any(String)]]);
    expect(why(await open({ name: "a\u0007.pdf" }))).toEqual([422, "INVALID", ["name", expect.any(String)]]);
    expect(why(await open({ size: 0 }))).toEqual([422, "INVALID", ["size", expect.any(String)]]);
    expect(why(await open({}, { browser: b }))).toEqual([404, "NOT_FOUND"]);
    expect(drive.requests()).toBe(before);
  });

  it("opens nothing when the folder is not where it may be read", async () => {
    const notReady = [422, "INVALID", ["folder_binding_id", "issue.folder_not_ready"]];
    const before = asked();
    drive.trash("ABOVE");
    expect(why(await open())).toEqual(notReady);
    drive.trash("ABOVE", false);
    await stack.admin.query(
      `insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason) values ($1, $2, 'exclude', 'main', 'ABOVE', 'private')`,
      [place.tenant, id("SRC-A-GD1")],
    );
    expect(why(await open())).toEqual(notReady);
    await stack.admin.query("update source.scope_rule set ended_at = now() where target_ref = 'ABOVE'");
    expect(asked()).toBe(before);
    // Readable, but this account may not write in it. Only the service knows that.
    drive.refuse(ROOT, 403);
    expect(why(await open())).toEqual(notReady);
    drive.refuse(ROOT, null);
  });

  it("is not stored when the provider says something else about it, and the upload stays open", async () => {
    const { data } = await open();
    const file = { name: "Receipt.pdf", revision: "r1", modified: "2027-03-01T14:31:00.000Z", size: 9 };
    drive.put({ ...file, id: "OUTSIDE", parent: "ELSEWHERE", mimeType: "application/pdf" });
    drive.put({ ...file, id: "LONGER", parent: ROOT, mimeType: "application/pdf", size: 10 });
    drive.put({ ...file, id: "ARCHIVE", parent: ROOT, mimeType: "application/zip" });
    drive.put({ ...file, id: "BINNED", parent: ROOT, mimeType: "application/pdf", trashed: true });
    drive.put({ ...file, id: "RIGHT", parent: ROOT, mimeType: "application/pdf" });
    for (const [ref, reason] of [
      ["OUTSIDE", "not_in_folder"],
      ["LONGER", "size_differs"],
      ["ARCHIVE", "type_not_allowed"],
      ["BINNED", "not_in_folder"],
      ["NOBODY", "not_in_folder"],
    ] as const)
      expect([ref, why(await complete(data.upload_id, ref))]).toEqual([
        ref,
        [422, "INVALID", ["provider_ref", `issue.${reason}`]],
      ]);
    drive.trash("ABOVE");
    expect(why(await complete(data.upload_id, "RIGHT"))).toEqual([422, "INVALID", ["id", "issue.folder_not_ready"]]);
    drive.trash("ABOVE", false);
    drive.fail(500, "backendError");
    expect(why(await complete(data.upload_id, "RIGHT"))).toEqual([503, "UNAVAILABLE"]);
    expect(why(await complete(data.upload_id, "RIGHT", { browser: b }))).toEqual([404, "NOT_FOUND"]);
    expect((await complete(data.upload_id, "RIGHT")).code).toBe("COMMITTED");
  });

  it("answers CAPABILITY_BLOCKED for OneDrive, and for every folder while no drive is connected", async () => {
    const { rows } = await stack.admin.query(
      `insert into source.folder_binding (tenant_id, connection_id, drive_binding_id, logical_destination)
       select tenant_id, connection_id, drive_binding_id, 'personal' from source.drive_binding where connection_id = $1 limit 1
       returning folder_binding_id`,
      [id("SRC-A-OD1")],
    );
    expect(why(await open({ folder_binding_id: rows[0].folder_binding_id }))).toEqual([403, "CAPABILITY_BLOCKED"]);
    const plain = new Browser(stack.worker);
    await plain.signIn(stack);
    expect(why(await open({}, { browser: plain }))).toEqual([403, "CAPABILITY_BLOCKED"]);
    expect(why(await complete(randomUUID(), "X", { browser: plain }))).toEqual([403, "CAPABILITY_BLOCKED"]);
  });

  it("has no address any more from the moment on in which the person takes the folder out of the choice", async () => {
    const key = randomUUID();
    const { data } = await open({}, { key });
    const body = (await (await a.fetch("/api/v1/sources")).json()) as Any;
    const one = body.data.sources.find((x: Any) => x.source_id === id("SRC-A-GD1"));
    const pick = (row: Any, ...names: string[]) => Object.fromEntries(names.map((name) => [name, row[name]]));
    const choice = {
      state: "active",
      folders: one.folders
        .filter((x: Any) => x.root_ref !== ROOT)
        .map((x: Any) => pick(x, "root_ref", "drive_ref", "label", "knowledge", "destination", "subject_id")),
      exclusions: one.exclusions.map((x: Any) => pick(x, "target_ref", "drive_ref", "reason", "note")),
      allowed_locations: one.allowed_locations.map((x: Any) => pick(x, "target_ref", "drive_ref")),
    };
    const address = `/api/v1/sources/${id("SRC-A-GD1")}`;
    const { data: seen } = (await (await a.post(`${address}/preview`, choice)).json()) as Any;
    expect((await open({}, { key })).data).toEqual(data); // a preview ends nothing
    const headers = { "if-match": `"${seen.row_version}"`, "idempotency-key": randomUUID() };
    const sent = { ...choice, digest: seen.digest, confirmed: ["removed"] };
    expect((await a.fetch(`${address}/policy`, { method: "PATCH", body: sent, headers })).status).toBe(201);
    expect((await open({}, { key })).data).toEqual({ ...data, upload_url: null });
    expect(why(await complete(data.upload_id, bytes(data.upload_url)))).toEqual([
      ...[422, "INVALID"],
      ["id", "issue.upload_ended"],
    ]);
    const { rows } = await stack.admin.query(
      "select state, encrypted_address from source.upload where upload_id = $1",
      [data.upload_id],
    );
    expect(rows).toEqual([{ state: "expired", encrypted_address: null }]);
  });
});
