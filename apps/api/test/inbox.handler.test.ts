// PA-01 over HTTP: the Inbox of a person, a folder that is read now, the answers about a file, and an AI client that reads one
// (API contract 05B, and 07, One named original). The drives are simulated. Synthetic people only.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeAll, describe, expect, it } from "vitest";
import { idOf } from "../../../ops/db/test/seed.ts";
import { seedSources } from "../../../ops/db/test/slice-seed.ts";
import { connect, type Operator } from "./mcp-client.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const drive = createSimulatedDrive();
const stack = useStack("api_inbox", { simulators: [drive] });
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
let a: Browser;
let b: Browser;
let undriven: Browser; // the same person at a Worker without a drive
let client: Operator;
let tenant: string;
const id = (name: string) => idOf(tenant, name);
const FOLDER = "SRC-A-GD1/Inbox/personal";
const ROOT = "SRC-A-GD1.Inbox";
const put = (name: string, parent = ROOT, revision = "r1") =>
  drive.put({
    ...{ id: name, parent, name: `${name}.pdf`, revision, modified: "2027-02-28T10:00:00-05:00", size: 9 },
    mimeType: "application/pdf",
  });

const list = async (browser = a, group = "open") => {
  const response = await browser.fetch(`/api/v1/inbox?group=${group}`);
  const answer: Any = await response.json();
  expect(readBody("Inbox").safeParse(answer).error).toBeUndefined();
  return answer.data;
};
const named = async (name: string, group?: string) =>
  (await list(a, group)).items.find((x: Any) => x.name === `${name}.pdf`);
async function post(path: string, schema: SchemaName, body?: object, { browser = a, key = randomUUID() } = {}) {
  const response = await browser.post(path, body, { "idempotency-key": key });
  const answer: Any = await response.json();
  const shape = response.status < 300 ? writeBody(schema) : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, ...answer };
}
const check = (sent = {}, folder = FOLDER) => post(`/api/v1/inbox/${id(folder)}/check`, "InboxCheck", undefined, sent);
const claim = (which: object, key: string = randomUUID()) =>
  client.tool("claim_intake", { request_key: key.padEnd(64, "0"), ...which });
const findings = (lease: Any, more: object = {}, key: string = randomUUID()) =>
  client.tool("submit_findings", {
    ...{ request_key: key.padEnd(64, "0"), intake_id: lease.intake_id, lease: lease.lease },
    ...{ expected_revision: lease.expected_revision, pages: { total: 1, read: 1 }, findings: [], ...more },
  });
const document = (title = "Warranty of the washing machine") => ({
  ...{ kind: "document", locator: { page: 1 } },
  document: { title, domain: "shopping", on: "2027-02-01", precision: "day" },
});

beforeAll(async () => {
  await pinClock(stack, "2027-03-01T09:30:00-05:00");
  const worker = await stack.another({ AIDAR_SIMULATED_DRIVE: drive.origin });
  [a, b] = [new Browser(worker), new Browser(worker)];
  await a.signIn(stack);
  await b.signIn(stack);
  undriven = new Browser(stack.worker);
  for (const [name, value] of a.cookies) undriven.cookies.set(name, value);
  const place = await placeOf(a);
  tenant = place.tenant;
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-03-01T08:00:00-05:00");
  // The source that no simulator of this suite answers for would be a gap in every look.
  for (const root of [ROOT, "SRC-A-GD1.Receipts", "SRC-A-GD1.Insurance", "ELSEWHERE"]) drive.addFolder(root);
  const scopes = ["aidar.context", "aidar.intake"];
  const { access_token } = await new AiClient(worker).connect(a, scopes);
  client = await connect({ ...stack, worker }, access_token);
});

describe("a folder that is read now", () => {
  it("brings in what lies there, and says how many files are new", async () => {
    for (const name of ["one", "two"]) put(name);
    const first = await check();
    expect([first.status, first.code, first.data.outcome, first.data.new_files]).toEqual([
      201,
      "COMMITTED",
      "completed",
      2,
    ]);
    expect(await named("one")).toMatchObject({ state: "received", next_step: "ask_assistant", private: true });
    expect((await check()).data).toMatchObject({ outcome: "completed", new_files: 0 });
  });

  it("is read once for one key", async () => {
    const key = randomUUID();
    const first = await check({ key });
    const before = drive.requests();
    expect(await check({ key })).toMatchObject({ status: 200, code: "REPLAY", data: first.data });
    expect(drive.requests()).toBe(before);
  });

  it("says when the drive did not answer, and the next press reads it", async () => {
    put("late");
    drive.fail(401);
    expect((await check()).data).toMatchObject({ outcome: "failed", new_files: 0 });
    drive.refuse(ROOT, 503);
    expect((await check()).data).toMatchObject({ outcome: "partial", new_files: 0 });
    drive.refuse(ROOT, null);
    expect((await check()).data).toMatchObject({ outcome: "completed", new_files: 1 });
  });

  it("is not read twice at once", async () => {
    await stack.admin.query(
      `update ops.job set state = 'leased', lease_verifier = sha256('other'), lease_expires_at = '2027-03-01T09:34:00-05:00' where object_id = $1 and kind = 'drive_sweep'`,
      [id("SRC-A-GD1/Inbox")],
    );
    const before = drive.requests();
    expect((await check()).data).toMatchObject({ outcome: "running", new_files: 0 });
    expect(drive.requests()).toBe(before);
    await stack.admin.query(
      `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null where object_id = $1 and kind = 'drive_sweep'`,
      [id("SRC-A-GD1/Inbox")],
    );
  });

  it("is there for the owner of the source only, and not while the source is paused", async () => {
    expect(await check({ browser: b })).toMatchObject({ status: 404, code: "NOT_FOUND" });
    const pause = (state: string) =>
      stack.admin.query("update source.connection set state = $2 where connection_id = $1", [id("SRC-A-GD1"), state]);
    await pause("paused");
    expect((await check()).issues).toEqual([{ path: ["id"], reason: "issue.folder_not_ready" }]);
    await pause("active");
  });

  it("is read by nobody, and takes no file, while no drive is connected", async () => {
    expect(await check({ browser: undriven })).toMatchObject({ status: 403, code: "CAPABILITY_BLOCKED" });
    const uploads = async (browser: Browser) =>
      (await list(browser)).bindings.find((x: Any) => x.folder_binding_id === id(FOLDER)).upload;
    expect([await uploads(a), await uploads(undriven)]).toEqual(["available", "not_proven"]);
  });
});

describe("one file, and one folder at its provider", () => {
  const one = async (intake_id: string, browser = a) => {
    const response = await browser.fetch(`/api/v1/inbox?intake_id=${intake_id}`);
    const answer: Any = await response.json();
    return response.status === 200 ? [answer.data.items.map((x: Any) => x.name), answer.next_cursor] : answer.code;
  };
  it("is read by its entry, whether it waits or has ended, and by nobody who may not see it", async () => {
    for (const name of ["alone", "beside"]) put(name);
    await check();
    const { intake_id, row_version } = await named("alone");
    expect(await one(intake_id)).toEqual([["alone.pdf"], null]);
    expect(await one(intake_id, b)).toEqual([[], null]);
    await post(`/api/v1/intake/${intake_id}/decisions`, "IntakeReceipt", {
      answer: "not_to_read",
      expected_version: row_version,
    });
    expect(await one(intake_id)).toEqual([["alone.pdf"], null]);
    expect(await one("no-such-entry")).toEqual([[], null]);
  });

  it("opens at the provider for the owner of the source alone", async () => {
    const open = async (browser: Browser, folder = id(FOLDER)) => {
      const { status, headers } = await browser.fetch(`/api/v1/inbox/${folder}/open`, {
        ...{ redirect: "manual", headers: { "sec-fetch-mode": "navigate" } },
      });
      return [status, headers.get("location")];
    };
    expect(await open(a)).toEqual([302, `https://drive.google.com/open?id=${ROOT}`]);
    const [status, missing] = await open(b);
    expect([status, missing]).toEqual(await open(a, randomUUID()));
    expect(missing).toMatch(/reason=not_found$/);
  });
});

describe("an answer about a file", () => {
  it("is stored once, and a page that is older gets the present version", async () => {
    put("mine");
    await check();
    const { intake_id, row_version } = await named("mine");
    const path = `/api/v1/intake/${intake_id}/decisions`;
    const answer = { answer: "not_to_read", expected_version: row_version };
    const stored = await post(path, "IntakeReceipt", answer);
    expect([stored.status, stored.data.disposition, stored.readback.href]).toEqual([
      201,
      "not_to_read",
      "/api/v1/inbox",
    ]);
    expect(await post(path, "IntakeReceipt", answer)).toMatchObject({
      ...{ status: 412, code: "STALE_VERSION", current: { row_version: row_version + 1 } },
    });
    expect(await named("mine", "recent")).toMatchObject({ state: "complete" });
    expect(await post(path, "IntakeReceipt", answer, { browser: b })).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("an AI client", () => {
  it("takes the file that waits longest, and its findings file it", async () => {
    const { code, data } = await claim({ destination: id(FOLDER) });
    expect([code, data.disposition, "name" in data]).toEqual(["COMMITTED", "leased", false]);
    const filed = await findings(data, { findings: [document()] });
    expect([filed.code, filed.data.disposition]).toEqual(["COMMITTED", "filed"]);
  });

  it("sends the same findings again with the lease that a repeated claim gave", async () => {
    put("again");
    await check();
    const key = randomUUID();
    const { intake_id } = await named("again");
    const first = (await claim({ intake_id }, key)).data;
    const second = await claim({ intake_id }, key);
    expect([second.code, second.data.lease === first.lease]).toEqual(["REPLAY", false]);
    const report = randomUUID();
    expect((await findings(second.data, { findings: [document()] }, report)).code).toBe("COMMITTED");
    expect((await findings(first, { findings: [document()] }, report)).code).toBe("REPLAY");
  });

  it("is asked nothing more when a title names health: the file waits for its person", async () => {
    put("result");
    await check();
    const { intake_id } = await named("result");
    const { data } = await claim({ intake_id });
    const held = await findings(data, { findings: [document("Blood test of March")] });
    expect([held.code, held.data.disposition]).toEqual(["HELD", "held"]);
    expect(await named("result")).toMatchObject({ state: "needs_answer", question: { kind: "whose" } });
  });

  it("names a file that no sweep has seen, and Aidar looks at the provider", async () => {
    drive.addFolder("DEEP", ROOT);
    put("unseen", "DEEP");
    const leased = await claim({ provider_ref: "unseen" });
    expect(leased).toMatchObject({ code: "COMMITTED" });
    expect([leased.code, leased.data.disposition, leased.data.provider_ref]).toEqual(["COMMITTED", "leased", "unseen"]);
    put("kept", "SRC-A-GD1.Receipts");
    const held = await claim({ provider_ref: "kept" });
    expect([held.code, held.data.reason]).toEqual(["HELD", "owner_needed"]);
    expect(held.data.address).toMatch(/^\/inbox\//);
  });

  it("learns that a file is not there, and whether every drive could say so", async () => {
    // One more account of this person is of a kind that tells no single file, so the answer stays open.
    expect(await claim({ provider_ref: "nowhere" })).toMatchObject({ code: "NOT_FOUND", not_every_source_read: true });
    await stack.admin.query("update source.connection set state = 'removed' where connection_id = $1", [
      id("SRC-A-OD1"),
    ]);
    const answer = await claim({ provider_ref: "nowhere" });
    expect([answer.code, "not_every_source_read" in answer]).toEqual(["NOT_FOUND", false]);
    put("outside", "ELSEWHERE"); // in a folder that nobody selected
    expect("not_every_source_read" in (await claim({ provider_ref: "outside" }))).toBe(false);
    drive.refuse("outside", 503);
    expect(await claim({ provider_ref: "outside" })).toMatchObject({ not_every_source_read: true });
  });

  it("has to ask when several files carry the name", async () => {
    for (const ref of ["twin-1", "twin-2"]) {
      put(ref);
      drive.put({
        ...{ id: ref, parent: ROOT, name: "Twin.pdf", revision: "r1", modified: "2027-02-28T10:00:00-05:00" },
        ...{ size: ref.length, mimeType: "application/pdf" },
      });
    }
    await check();
    const answer = await claim({ name: "twin" });
    expect([answer.code, answer.candidates.map((x: Any) => x.provider_ref)]).toEqual(["INVALID", ["twin-1", "twin-2"]]);
    expect(answer.issues).toEqual([{ path: ["name"], reason: "issue.several_items" }]);
    expect(schemas.ErrorResult.safeParse(answer).error).toBeUndefined();
  });
});
