// KD-01 over HTTP: the sources of a person, what a choice of folders would do, and the choice itself (API contract 05C,
// Sources and folders). The drive is simulated. Synthetic people only.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeAll, describe, expect, it } from "vitest";
import { idOf } from "../../../ops/db/test/seed.ts";
import { type Place, seedSources } from "../../../ops/db/test/slice-seed.ts";
import { AiClient, Browser, pinClock, placeOf, useStack } from "./stack.ts";

const NOW = "2027-03-01T09:30:00-05:00";
const FOLDER = "application/vnd.google-apps.folder";
const drive = createSimulatedDrive();
const stack = useStack("api_sources", { simulators: [drive] });
let a: Browser;
let b: Browser;
let place: Place;
const id = (name: string) => idOf(place.tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;

async function sources(browser = a): Promise<Any[]> {
  const response = await browser.fetch("/api/v1/sources");
  const body: Any = await response.json();
  expect([response.status, readBody("Sources").safeParse(body).error]).toEqual([200, undefined]);
  return body.data.sources;
}
const source = async (name: string): Promise<Any> =>
  (await sources()).find(({ source_id }) => source_id === id(name)) as Any;

/** The complete choice, as the page builds it from the answer. */
function choiceOf(one: Any): Any {
  const pick = (row: Any, ...names: string[]) => Object.fromEntries(names.map((name) => [name, row[name]]));
  return {
    state: one.state,
    ...(one.kind === "drive" && {
      folders: one.folders.map((x: Any) =>
        pick(x, "root_ref", "drive_ref", "label", "knowledge", "destination", "subject_id"),
      ),
      exclusions: one.exclusions
        .filter((x: Any) => x.exclusion_id !== null)
        .map((x: Any) => pick(x, "target_ref", "drive_ref", "reason", "note")),
      allowed_locations: one.allowed_locations.map((x: Any) => pick(x, "target_ref", "drive_ref")),
    }),
  };
}
const folder = (root_ref: string, change: object = {}) => ({
  ...{ root_ref, drive_ref: "main", label: root_ref, knowledge: true, destination: null, subject_id: null },
  ...change,
});
const exclusion = (target_ref: string, reason = "private") => ({ target_ref, drive_ref: "main", reason, note: null });

async function preview(name: string, choice: Any): Promise<Any> {
  const response = await a.post(`/api/v1/sources/${id(name)}/preview`, choice);
  const body: Any = await response.json();
  expect([response.status, readBody("SourcePreview").safeParse(body).error]).toEqual([200, undefined]);
  return body.data;
}
type Sent = { version: number; key?: string; browser?: Browser };
async function change(name: string, body: Any, { version, key = randomUUID(), browser = a }: Sent) {
  const response = await browser.fetch(`/api/v1/sources/${id(name)}/policy`, {
    ...{ method: "PATCH", body, headers: { "if-match": `"${version}"`, "idempotency-key": key } },
  });
  const answer: Any = await response.json();
  const shape = (schema: SchemaName) => schemas[schema].safeParse(answer).error;
  if (response.status < 300) expect(writeBody("SourceReceipt").safeParse(answer).error).toBeUndefined();
  else expect(answer.preview ? shape("StaleSource") : shape("ErrorResult")).toBeUndefined();
  return { status: response.status, body: answer };
}
/** The change that the person confirms as the preview showed it. */
async function save(name: string, edit: (choice: Any) => void): Promise<Any> {
  const choice = choiceOf(await source(name));
  edit(choice);
  const seen = await preview(name, choice);
  const confirmed = [...new Set(seen.to_confirm.map(({ code }: Any) => code))];
  const { status, body } = await change(
    name,
    { ...choice, confirmed, digest: seen.digest },
    { version: seen.row_version },
  );
  expect([status, body.code]).toEqual([201, "COMMITTED"]);
  return { ...body.data, seen };
}
const refused = async (response: { status: number; json(): Promise<unknown> }) => {
  const body = (await response.json()) as Any;
  expect(schemas.ErrorResult.safeParse(body).error).toBeUndefined();
  return [response.status, body.code, ...(body.issues ?? []).map((x: Any) => [x.path.join("."), x.reason])];
};
/** One document that a sweep has stored below a folder. */
async function store(name: string, root: string, ref: string, parent: string) {
  const { rows } = await stack.admin.query(
    `with i as (insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref)
       values ($1, $2, $3, 'main', $4, 'file', $5) returning drive_item_id),
     r as (insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, name_label)
       select $1, drive_item_id, 1, 'r1', 'document.pdf' from i returning item_revision_id, drive_item_id)
     insert into source.evidence (tenant_id, kind, connection_id, item_revision_id) select $1, 'item_revision', $2, item_revision_id from r
     returning evidence_id`,
    [place.tenant, id(name), id(root), ref, parent],
  );
  return rows[0].evidence_id as string;
}
const availability = async (evidence: string) =>
  (await stack.admin.query("select availability from source.evidence where evidence_id = $1", [evidence])).rows[0]
    .availability;

beforeAll(async () => {
  await pinClock(stack, NOW);
  const worker = await stack.another({ AIDAR_SIMULATED_DRIVE: drive.origin });
  [a, b] = [new Browser(worker), new Browser(worker)];
  await a.signIn(stack);
  await b.signIn(stack);
  place = await placeOf(a);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-03-01T08:00:00-05:00");
  for (const root of ["Receipts", "Insurance", "Inbox"]) drive.addFolder(`SRC-A-GD1.${root}`);
});

describe("the list of sources", () => {
  it("has the accounts of the caller with their folders, and nothing of another person", async () => {
    const own = await sources();
    const { rows } = await stack.admin.query(
      "select connection_id::text as id from source.connection where owner_account_id = $1 and state <> 'removed' order by account_alias",
      [place.account],
    );
    expect(own.map(({ source_id }) => source_id)).toEqual(rows.map((row) => row.id));
    const one = own.find(({ source_id }) => source_id === id("SRC-A-GD1"));
    expect(one).toMatchObject({ kind: "drive", provider: "google_drive", state: "active", concerns: null });
    expect([one.uses, one.limited, one.backlog, one.question, one.cleanup]).toEqual([
      ["knowledge", "inbox"],
      false,
      null,
      null,
      null,
    ]);
    expect(one.folders.map((x: Any) => [x.root_ref, x.knowledge, x.destination, x.state])).toEqual([
      ["SRC-A-GD1.Inbox", false, "personal", "active"],
      ["SRC-A-GD1.Insurance", true, null, "active"],
      ["SRC-A-GD1.Receipts", true, null, "active"],
    ]);
    expect(one.folder_classes.find((x: Any) => x.folder_class === "drive_inbox")).toMatchObject({
      ...{ mode: "slot", last_outcome: "completed", open_failures: 0 },
    });
    expect(Date.parse(one.folder_classes[0].next_slot)).toBe(Date.parse("2027-03-01T10:00:00-05:00"));
    expect(await source("SRC-A-GD2")).toMatchObject({ uses: ["inbox"], limited: true });
    expect((await sources(b)).map(({ source_id }) => source_id)).not.toContain(id("SRC-A-GD1"));
  });

  it("says for every OneDrive account what is done about the Personal Vault, and claims no more", async () => {
    const fixed = { exclusion_id: null, target_ref: null, drive_ref: null, note: null, since: null };
    expect((await source("SRC-A-OD1")).exclusions).toEqual([{ ...fixed, reason: "personal_vault", mandatory: true }]);
    expect((await source("SRC-A-GD1")).exclusions).toEqual([]);
  });

  it("is open to a signed-in person only, and a source of somebody else is not there", async () => {
    const choice = choiceOf(await source("SRC-A-GD1"));
    const path = `/api/v1/sources/${id("SRC-A-GD1")}`;
    expect(await refused(await b.post(`${path}/preview`, choice))).toEqual([404, "NOT_FOUND"]);
    const digest = "0".repeat(64);
    const answer = await change("SRC-A-GD1", { ...choice, confirmed: [], digest }, { version: 1, browser: b });
    expect([answer.status, answer.body.code]).toEqual([404, "NOT_FOUND"]);
    const client = new AiClient(a.worker);
    const { access_token } = await client.connect(a);
    const headers = { authorization: `Bearer ${access_token}` };
    expect((await a.worker.fetch("/api/v1/sources", { headers })).status).toBe(401);
    // A second member of the workspace sees that the source exists elsewhere, but its choice belongs to its owner.
    const other = await placeOf(b);
    const own = (account: string) =>
      stack.admin.query("update source.connection set owner_account_id = $1 where connection_id = $2", [
        account,
        id("SRC-A-GD2"),
      ]);
    await own(other.account);
    expect(await source("SRC-A-GD2")).toBeUndefined();
    expect(await refused(await a.post(`/api/v1/sources/${id("SRC-A-GD2")}/preview`, choice))).toEqual([
      ...[404, "NOT_FOUND"],
    ]);
    await own(place.account);
  });
});

describe("a choice of folders", () => {
  it("does nothing when it is sent back as it was, and asks the provider for nothing", async () => {
    const requests = drive.requests();
    const one = await source("SRC-A-GD1");
    const seen = await preview("SRC-A-GD1", choiceOf(one));
    expect(seen).toMatchObject({ row_version: one.row_version, overlaps: [], withdraws: 0, to_confirm: [] });
    expect(seen.folders.map((x: Any) => x.result)).toEqual(["accepted", "accepted", "accepted"]);
    expect(seen.removed).toEqual({ folders: [], exclusions: [], allowed_locations: [], former_folders: [] });
    expect(drive.requests()).toBe(requests);
  });

  it("takes a new folder after its way up was read and the person confirmed what Google does not mark", async () => {
    drive.addFolder("top");
    drive.addFolder("taxes", "top");
    const before = drive.requests();
    const one = await source("SRC-A-GD1");
    const choice = choiceOf(one);
    choice.folders.push(folder("taxes", { label: "Taxes" }));
    const seen = await preview("SRC-A-GD1", choice);
    const about = { root_ref: "taxes", drive_ref: "main" };
    expect(seen.to_confirm).toEqual([
      { code: "mobile_sync", folder: about },
      { code: "photo_collections", folder: about },
    ]);
    // Two folders were asked for, and none was listed.
    expect(
      drive
        .trace()
        .slice(before)
        .map((url) => new URL(url).pathname),
    ).toEqual(["/drive/v3/files/taxes", "/drive/v3/files/top"]);
    expect(await source("SRC-A-GD1")).toEqual(one);

    const version = seen.row_version;
    const body = { ...choice, confirmed: ["photo_collections"], digest: seen.digest };
    const missing = await change("SRC-A-GD1", body, { version });
    expect([missing.status, missing.body.issues]).toEqual([
      422,
      [{ path: ["confirmed"], reason: "issue.not_confirmed" }],
    ]);
    body.confirmed.push("mobile_sync");
    const key = randomUUID();
    const done = await change("SRC-A-GD1", body, { version, key });
    expect([done.status, done.body.data]).toMatchObject([
      201,
      { source_id: id("SRC-A-GD1"), row_version: version + 1, evidence_withdrawn: 0 },
    ]);
    expect(await change("SRC-A-GD1", body, { version, key })).toMatchObject({
      ...{ status: 200, body: { code: "REPLAY", data: done.body.data } },
    });
    const after = (await source("SRC-A-GD1")).folders.find((x: Any) => x.root_ref === "taxes");
    expect(after).toMatchObject({ label: "Taxes", knowledge: true, destination: null, state: "active" });
    const { rows } = await stack.admin.query(
      "select root_chain from source.drive_binding where root_item_ref = 'taxes'",
    );
    expect(rows).toEqual([{ root_chain: ["top"] }]);
  });

  it("names why a folder is refused, and asks for nothing in an excluded one", async () => {
    drive.addFolder("secret");
    drive.addFolder("in-secret", "secret");
    drive.put({ id: "alone", parent: null, name: "alone", revision: "", modified: NOW, mimeType: FOLDER });
    const link = "application/vnd.google-apps.shortcut";
    drive.put({ id: "link", parent: "main", name: "link", revision: "", modified: NOW, mimeType: link });
    drive.put({
      ...{ id: "team", parent: "team-drive", name: "team", revision: "", modified: NOW },
      ...{ mimeType: FOLDER, driveId: "team-drive" },
    });
    const from = drive.requests();
    const choice = choiceOf(await source("SRC-A-GD1"));
    choice.exclusions.push(exclusion("secret"), exclusion("vault", "personal_vault"));
    const refs = ["secret", "in-secret", "vault", "main", "alone", "link", "team", "nowhere"];
    choice.folders.push(...refs.map((ref) => folder(ref)));
    choice.folders.push(folder("top", { destination: "health", subject_id: randomUUID() }));
    const seen = await preview("SRC-A-GD1", choice);
    const reasons = Object.fromEntries(seen.folders.map((x: Any) => [x.root_ref, x.reason]));
    expect(reasons).toMatchObject({
      ...{ secret: "inside_exclusion", "in-secret": "inside_exclusion", vault: "protected", main: "whole_drive" },
      ...{ alone: "incomplete_ancestry", link: "shortcut", team: "shared_drive", nowhere: "not_found" },
      ...{ top: "health_not_allowed", taxes: null },
    });
    const asked = drive.trace().slice(from).join(" ");
    expect(asked).not.toMatch(/files\/(secret|vault|main)\b/);
    const confirmed = ["removed", "photo_collections", "mobile_sync"];
    const answer = await change(
      "SRC-A-GD1",
      { ...choice, confirmed, digest: seen.digest },
      { version: seen.row_version },
    );
    expect([answer.status, answer.body.issues[0]]).toEqual([
      422,
      { path: ["folders", 4], reason: "issue.folder_refused" },
    ]);
  });

  it("stays below the requests of one call and says which folders it did not check", async () => {
    const choice = choiceOf(await source("SRC-A-GD2"));
    const account = drive.account(`simulated.${id("SRC-A-GD2")}`);
    for (const branch of ["x", "y", "z"])
      for (let level = 1; level <= 18; level += 1)
        account.addFolder(`${branch}${level}`, level === 1 ? "main" : `${branch}${level - 1}`);
    choice.folders.push(...["x18", "y18", "z18"].map((ref) => folder(ref)));
    const before = drive.requests();
    const seen = await preview("SRC-A-GD2", choice);
    expect(seen.folders.map((x: Any) => x.reason)).toEqual([null, null, null, "not_checked"]);
    expect(drive.requests() - before).toBeLessThanOrEqual(40);
  });

  it("stores nothing when the provider does not answer", async () => {
    const one = await source("SRC-A-GD1");
    const choice = choiceOf(one);
    choice.folders.push(folder("top"));
    drive.fail(500);
    const response = await a.post(`/api/v1/sources/${id("SRC-A-GD1")}/preview`, choice);
    expect(await refused(response)).toEqual([503, "UNAVAILABLE"]);
    expect(await source("SRC-A-GD1")).toEqual(one);
  });

  it("shows folders inside folders, and excludes an inner one that ends", async () => {
    const { seen } = await save("SRC-A-GD1", (choice) => choice.folders.push(folder("top", { knowledge: true })));
    expect(seen.overlaps).toEqual([{ drive_ref: "main", outer: "top", inner: "taxes" }]);
    const ended = await save("SRC-A-GD1", (choice) => {
      choice.folders = choice.folders.filter((x: Any) => x.root_ref !== "taxes");
    });
    expect(ended.seen.removed).toEqual({
      ...{ folders: [{ root_ref: "taxes", drive_ref: "main", label: "Taxes" }], exclusions: [] },
      ...{ allowed_locations: [], former_folders: [{ target_ref: "taxes", drive_ref: "main" }] },
    });
    expect(ended.seen.to_confirm).toEqual([{ code: "removed", folder: null }]);
    expect((await source("SRC-A-GD1")).exclusions).toMatchObject([
      { target_ref: "taxes", reason: "former_folder", mandatory: false },
    ]);
  });
});

describe("the way up of a folder", () => {
  const reasonOf = async (choice: Any, name = "SRC-A-GD2") => (await preview(name, choice)).folders.at(-1).reason;
  const withFolder = async (...args: Parameters<typeof folder>) => {
    const choice = choiceOf(await source("SRC-A-GD2"));
    choice.folders.push(folder(...args));
    return choice;
  };
  const account = () => drive.account(`simulated.${id("SRC-A-GD2")}`);

  it("may have as many steps as a sweep follows, and not one more", async () => {
    for (let level = 1; level <= 21; level += 1)
      account().addFolder(`deep${level}`, level === 1 ? "main" : `deep${level - 1}`);
    expect(await reasonOf(await withFolder("deep20"))).toBe(null);
    expect(await reasonOf(await withFolder("deep21"))).toBe("incomplete_ancestry");
  });

  it("ends at the root of the drive and not at a folder that the request calls so", async () => {
    account().addFolder("hidden");
    account().addFolder("hidden-child", "hidden");
    const choice = await withFolder("hidden-child", { drive_ref: "hidden" });
    choice.exclusions.push(exclusion("hidden"));
    expect(await reasonOf(choice)).toBe("incomplete_ancestry");
  });

  it("is refused when it leads through a shared drive or a folder that is gone", async () => {
    account().put({
      ...{ id: "team", parent: "team-drive", name: "team", revision: "", modified: NOW, mimeType: FOLDER },
      driveId: "team-drive",
    });
    account().addFolder("in-team", "team");
    account().addFolder("orphan", "nowhere");
    expect(await reasonOf(await withFolder("in-team"))).toBe("shared_drive");
    expect(await reasonOf(await withFolder("orphan"))).toBe("incomplete_ancestry");
  });

  it("is not needed for an exclusion, also when a folder was stopped and the provider is away", async () => {
    const set = (state: string) =>
      stack.admin.query("update source.drive_binding set state = $1 where drive_binding_id = $2", [
        ...[state, id("SRC-A-GD2/Inbox")],
      ]);
    await set("unverified");
    const choice = choiceOf(await source("SRC-A-GD2"));
    choice.exclusions.push(exclusion("letters"));
    drive.fail(500);
    const before = drive.requests();
    expect((await preview("SRC-A-GD2", choice)).folders).toMatchObject([{ result: "accepted" }]);
    expect(drive.requests()).toBe(before + 1);
    account().addFolder("SRC-A-GD2.Inbox");
    await save("SRC-A-GD2", () => {});
    expect((await source("SRC-A-GD2")).folders[0].state).toBe("active");
  });

  it("is read at OneDrive too, and a folder that the provider marks as one of photos cannot be chosen", async () => {
    const one = drive.account(`simulated.${id("SRC-A-OD1")}`);
    one.addFolder("od-letters");
    one.addFolder("od-phone", "main", "cameraRoll");
    const choice = choiceOf(await source("SRC-A-OD1"));
    expect((await preview("SRC-A-OD1", choice)).withdraws).toBe(0);
    choice.folders.push(folder("od-letters"), folder("od-phone"));
    const { folders, to_confirm } = await preview("SRC-A-OD1", choice);
    expect(folders.map((row: Any) => [row.root_ref, row.result, row.reason]).slice(-2)).toEqual([
      ["od-letters", "accepted", null],
      ["od-phone", "refused", "unknown_location"],
    ]);
    expect(to_confirm.map((row: Any) => row.code)).toContain("private_folders");
  });
});

describe("a change that takes something away", () => {
  it("counts what an exclusion withdraws before and after, and the original does not open any more", async () => {
    const root = "SRC-A-GD1.Insurance";
    const kept = await store("SRC-A-GD1", "SRC-A-GD1/Insurance", "KEEP-1", root);
    const gone = await store("SRC-A-GD1", "SRC-A-GD1/Insurance", "GONE-1", "private-folder");
    await stack.admin.query(
      `insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref)
       values ($1, $2, $3, 'main', 'private-folder', 'folder', $4)`,
      [place.tenant, id("SRC-A-GD1"), id("SRC-A-GD1/Insurance"), root],
    );
    const choice = choiceOf(await source("SRC-A-GD1"));
    choice.exclusions.push({ ...exclusion("private-folder"), note: "Letters" });
    expect((await preview("SRC-A-GD1", choice)).withdraws).toBe(1);
    expect(await availability(gone)).toBe("available");
    const done = await save("SRC-A-GD1", (x) => x.exclusions.push({ ...exclusion("private-folder"), note: "Letters" }));
    expect(done.evidence_withdrawn).toBe(1);
    expect([await availability(gone), await availability(kept)]).toEqual(["revoked", "available"]);
    expect((await a.fetch(`/api/v1/evidence/${gone}/open`)).status).toBe(403);
    expect((await source("SRC-A-GD1")).cleanup).toEqual({ evidence_withdrawn: 1, derived_to_remove: 0 });
  });

  it("ends an exclusion only when that is confirmed, and one that is mandatory never", async () => {
    await save("SRC-A-GD1", (choice) => choice.exclusions.push(exclusion("vault", "personal_vault")));
    const choice = choiceOf(await source("SRC-A-GD1"));
    choice.exclusions = choice.exclusions.filter((x: Any) => x.target_ref !== "private-folder");
    const seen = await preview("SRC-A-GD1", choice);
    expect(seen.removed.exclusions).toEqual([{ ...exclusion("private-folder"), note: "Letters" }]);
    expect(seen.mandatory).toEqual([exclusion("vault", "personal_vault")]);
    const send = (confirmed: string[], body = choice, digest = seen.digest) =>
      change("SRC-A-GD1", { ...body, confirmed, digest }, { version: seen.row_version });
    expect((await send([])).body.issues).toEqual([{ path: ["confirmed"], reason: "issue.not_confirmed" }]);

    const without = { ...choice, exclusions: choice.exclusions.filter((x: Any) => x.target_ref !== "vault") };
    const other = await preview("SRC-A-GD1", without);
    expect(other.mandatory).toEqual([exclusion("vault", "personal_vault")]);
    expect(other.removed.exclusions).toHaveLength(1);
    const answer = await send(["removed"], without, other.digest);
    expect([answer.status, answer.body.issues]).toEqual([422, [{ path: ["exclusions"], reason: "issue.mandatory" }]]);

    expect((await send(["removed"])).status).toBe(201);
    const left = (await source("SRC-A-GD1")).exclusions.map((x: Any) => x.target_ref);
    expect(left.sort()).toEqual(["taxes", "vault"]);
  });

  it("answers with what would happen now when the source or the result has changed", async () => {
    const choice = { ...choiceOf(await source("SRC-A-GD1")), alias: "Drive one" };
    const seen = await preview("SRC-A-GD1", choice);
    const body = { ...choice, confirmed: [], digest: seen.digest };
    const old = await change("SRC-A-GD1", body, { version: seen.row_version - 1 });
    expect([old.status, old.body.code, old.body.preview]).toEqual([412, "STALE_VERSION", seen]);
    const digest = "0".repeat(64);
    const other = await change("SRC-A-GD1", { ...body, digest }, { version: seen.row_version });
    expect([other.status, other.body.current]).toEqual([412, { row_version: seen.row_version, fields: {} }]);
    expect((await change("SRC-A-GD1", body, { version: seen.row_version })).status).toBe(201);
    expect((await source("SRC-A-GD1")).alias).toBe("Drive one");
    const path = `/api/v1/sources/${id("SRC-A-GD1")}/policy`;
    const bare = await a.fetch(path, { method: "PATCH", body });
    expect(await refused(bare)).toEqual([422, "INVALID", ["if-match", "issue.missing"]]);
    for (const version of ["*", "0", 'W/"1"', '"1", "2"']) {
      const odd = await a.fetch(path, { method: "PATCH", body, headers: { "if-match": version } });
      expect(await refused(odd)).toEqual([422, "INVALID", ["if-match", "issue.bad_format"]]);
    }
  });
});

describe("an unknown location", () => {
  it("is answered with the choice, which closes its line and reads the folder again", async () => {
    const root = id("SRC-A-GD1/Receipts");
    const ask = async () => {
      await stack.admin.query("update source.drive_binding set state = 'unverified' where drive_binding_id = $1", [
        root,
      ]);
      const { rows } = await stack.admin.query(
        `insert into ops.exception (tenant_id, kind, object_kind, object_id, connection_id, source_ref, next_action, owner_account_id)
         values ($1, 'unknown_location', 'drive_binding', $2, $3, 'camera', 'review.source_folder', $4) returning exception_id, row_version`,
        [place.tenant, root, id("SRC-A-GD1"), place.account],
      );
      return rows[0] as { exception_id: string; row_version: number };
    };
    const { exception_id, row_version } = await ask();
    expect((await source("SRC-A-GD1")).question).toBe(exception_id);
    const closed = await a.post(`/api/v1/exceptions/${exception_id}/closure`, {
      ...{ expected_version: row_version, reason: "not_needed" },
    });
    expect((await refused(closed)).slice(0, 2)).toEqual([422, "INVALID"]);

    await save("SRC-A-GD1", (x) => x.allowed_locations.push({ target_ref: "camera", drive_ref: "main" }));
    const one = await source("SRC-A-GD1");
    expect([one.question, one.allowed_locations.map((x: Any) => x.target_ref)]).toEqual([null, ["camera"]]);
    expect(one.folders.find((x: Any) => x.root_ref === "SRC-A-GD1.Receipts").state).toBe("active");
    const ended = await save("SRC-A-GD1", (x) => {
      x.allowed_locations = [];
    });
    expect(ended.seen.removed.allowed_locations).toEqual([{ target_ref: "camera", drive_ref: "main" }]);
    expect(ended.seen.to_confirm).toEqual([]);
  });
});

describe("a folder about the health of a person", () => {
  it("is taken for a person whom the caller may read and write for, and is marked", async () => {
    await save("SRC-A-GD1", (x) =>
      x.folders.push(folder("clinic", { knowledge: false, destination: "health", subject_id: place.self })),
    ).catch(() => {});
    drive.addFolder("clinic");
    const { seen } = await save("SRC-A-GD1", (x) =>
      x.folders.push(folder("clinic", { knowledge: false, destination: "health", subject_id: place.self })),
    );
    expect(seen.folders.at(-1)).toMatchObject({ root_ref: "clinic", result: "accepted" });
    const one = await source("SRC-A-GD1");
    expect(one.uses).toEqual(["knowledge", "inbox", "health"]);
    expect(one.folders.find((x: Any) => x.root_ref === "clinic")).toMatchObject({
      ...{ destination: "health", subject_id: place.self },
    });
    const { rows } = await stack.admin.query(
      "select health_subject_id from source.drive_binding where root_item_ref = 'clinic' and state <> 'removed'",
    );
    expect(rows).toEqual([{ health_subject_id: place.self }]);
  });

  it("is a folder of its own when the destination changes, so that no older file changes its mark", async () => {
    const done = await save("SRC-A-GD1", (x) => {
      Object.assign(
        x.folders.find((one: Any) => one.root_ref === "clinic"),
        { destination: "personal", subject_id: null },
      );
    });
    expect(done.seen.folders.every((x: Any) => x.result === "accepted")).toBe(true);
    const one = await source("SRC-A-GD1");
    expect(one.folders.filter((x: Any) => x.root_ref === "clinic")).toMatchObject([{ destination: "personal" }]);
    expect(one.exclusions.map((x: Any) => x.target_ref)).not.toContain("clinic");
  });

  it("needs a person, and no other destination takes one", async () => {
    const send = async (more: object) => {
      const choice = choiceOf(await source("SRC-A-GD1"));
      choice.folders = [folder("clinic", more)];
      return refused(await a.post(`/api/v1/sources/${id("SRC-A-GD1")}/preview`, choice));
    };
    expect(await send({ destination: "health" })).toEqual([
      ...[422, "INVALID", ["folders.0.subject_id", "issue.missing"]],
    ]);
    expect(await send({ destination: "personal", subject_id: place.self })).toEqual([
      ...[422, "INVALID", ["folders.0.subject_id", "issue.not_allowed"]],
    ]);
  });
});

describe("the state of a source", () => {
  it("changes for a mail account with its name only", async () => {
    const mail = await source("SRC-A-GMAIL");
    expect([mail.uses, mail.folders]).toEqual([["mail"], []]);
    const path = `/api/v1/sources/${id("SRC-A-GMAIL")}/preview`;
    expect(await refused(await a.post(path, { state: "active", folders: [] }))).toEqual([
      ...[422, "INVALID", ["folders", "issue.not_allowed"]],
    ]);
    const { row_version } = await save("SRC-A-GMAIL", (x) => Object.assign(x, { alias: "Mail one", state: "paused" }));
    expect(await source("SRC-A-GMAIL")).toMatchObject({ alias: "Mail one", state: "paused", row_version });
    const drivePath = `/api/v1/sources/${id("SRC-A-GD1")}/preview`;
    expect(await refused(await a.post(drivePath, { state: "active" }))).toEqual([
      ...[422, "INVALID", ["folders", "issue.missing"]],
      ...[["exclusions", "issue.missing"]],
      ...[["allowed_locations", "issue.missing"]],
    ]);
  });

  it("refuses the same folder, exclusion or name twice", async () => {
    const choice = choiceOf(await source("SRC-A-GD1"));
    choice.folders.push(choice.folders[0]);
    choice.exclusions.push(choice.exclusions[0], exclusion("main"));
    const path = `/api/v1/sources/${id("SRC-A-GD1")}/preview`;
    expect(await refused(await a.post(path, choice))).toEqual([
      ...[422, "INVALID", [`folders.${choice.folders.length - 1}`, "issue.not_allowed"]],
      ...[[`exclusions.${choice.exclusions.length - 2}`, "issue.not_allowed"]],
      ...[[`exclusions.${choice.exclusions.length - 1}`, "issue.not_allowed"]],
    ]);
    const alias = { ...choiceOf(await source("SRC-A-GD1")), alias: "Mail one" };
    expect(await refused(await a.post(path, alias))).toEqual([422, "INVALID", ["alias", "issue.not_allowed"]]);
  });

  it("keeps everything while it is paused, and withdraws everything when it is disconnected", async () => {
    const { rows } = await stack.admin.query(
      "select evidence_id from source.evidence where connection_id = $1 and availability = 'available'",
      [id("SRC-A-GD1")],
    );
    expect(rows.length).toBeGreaterThan(0);
    const paused = await save("SRC-A-GD1", (x) => Object.assign(x, { state: "paused" }));
    expect(paused.evidence_withdrawn).toBe(0);
    const ended = await save("SRC-A-GD1", (x) => Object.assign(x, { state: "disconnected" }));
    expect(ended.evidence_withdrawn).toBe(rows.length);
    expect(ended.seen.to_confirm).toEqual([{ code: "removed", folder: null }]);
    const one = await source("SRC-A-GD1");
    expect([one.state, one.folders, one.exclusions.length > 0]).toEqual(["disconnected", [], true]);
    // The exclusions can still be changed. The account itself has to be connected at the provider.
    await save("SRC-A-GD1", (x) => x.exclusions.push(exclusion("later")));
    const path = `/api/v1/sources/${id("SRC-A-GD1")}/preview`;
    expect(await refused(await a.post(path, { ...choiceOf(one), state: "active" }))).toEqual([
      ...[422, "INVALID", ["state", "issue.reconnect_needed"]],
    ]);
  });
});

it("leaves no reference or label of the provider in receipts, audit rows and log entries", async () => {
  const { rows } = await stack.admin.query(
    `select r.result::text as text from ops.receipt r where r.operation = 'change_source'
     union all select to_jsonb(e)::text from ops.audit_event e where e.action = 'change_source'`,
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const { text } of rows) expect(text).not.toMatch(/taxes|top|vault|clinic|private-folder|Letters|SRC-/);
});
