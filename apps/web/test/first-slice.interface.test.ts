// W-07: the ten steps of FX-FIRST-SLICE, integrated slice, in one run on one day and the next morning. The phone, the
// interface of the service, an AI client over MCP and the hourly job work on one database, which is then restored from a
// copy (FX-MEETING, FX-NORTHWIND, FX-DAY-0212). Evidence class simulation: providers, operator, drive and phone are
// simulated, and the evening and the morning are set on the clock of the test database.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  type Copy,
  claimId,
  dayScene,
  digests,
  dropDatabase,
  idOf,
  northwind,
  type Place,
  type Query,
  readCopy,
  restore,
  restrict,
  revokeCredentials,
  seedAfternoon,
  seedMorning,
  seedNotes,
} from "@aidar/db/testing";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connection, withClient } from "../../../ops/db/src/connect.ts";
import { AiClient, Browser, listedPerson, placeOf, type Tokens, useStack } from "../../api/test/stack.ts";
import type { TestWorker } from "../../api/test/worker.ts";
import { pathOf, settled, tap, textOf, usePhone } from "./phone.ts";

const drive = createSimulatedDrive();
const stack = useStack("first_slice", { simulators: [drive] });
const phone = usePhone(stack);
const at = (day: number, time: string) => stack.neon.setClock(`2027-02-${day}T${time}:00-05:00`);
const NIGHT = "2027-02-12T23:00:00-05:00";
const FAULT = "2027-02-13T11:00:00-05:00";
const PREDICATE = "weekly_review_day";
const { queries_brd, side_effects_expected: effects, variants } = northwind();
const withdrawn = variants.note_revoked_no_independent_support;
const SUBJECTS = { a: listedPerson().subject, b: listedPerson().subject };
/** Every word by which the withdrawn note could still be recognized. */
const TRACE = /Monday|NOTE-NW-0212|revised schedule|Book a room/;

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely. The suites of the service check its contract.
type Body = any;
/** One person at one Worker: the browser session, and the token of the AI client that the person connected. */
type Side = { worker: TestWorker; browser: Browser; tokens: Tokens };
let place: Place;
let a: Side;
let b: Side;
let job: TestWorker;
let copy: Copy;
let restored = "";
const id = (name: string) => idOf(place.tenant, name);
const project = () => `/wiki/${id("ENT-NORTHWIND")}`;
const meeting = () => `/meeting/${id("EV-NW-0212")}`;

async function side(worker: TestWorker, subject: string): Promise<Side> {
  const browser = new Browser(worker);
  const query = "?zone=America/Toronto&locale=en";
  await browser.fetch(await browser.leaveFor(stack, "google", { subject }, undefined, query));
  return { worker, browser, tokens: await new AiClient(worker).connect(browser, ["aidar.context", "aidar.search"]) };
}
async function jobWorker(database: string): Promise<TestWorker> {
  const secret = randomBytes(32).toString("base64url");
  const verifier = createHash("sha256").update(secret).digest();
  await onDatabase(
    database,
    "insert into access.service_credential (kind, session_role, verifier) values ('job_service', 'aidar_app', $1)",
    [verifier],
  );
  return stack.another({
    ...(database && { AIDAR_DATABASE_URL: urlOf(database) }),
    ...{ AIDAR_JOB_CREDENTIAL: secret, AIDAR_ACTIVE_ZONES: "America/Toronto", AIDAR_SIMULATED_DRIVE: drive.origin },
  });
}
const source = () => new URL(stack.bindings.AIDAR_DATABASE_URL as string).pathname.slice(1);
const urlOf = (database: string) => {
  const url = new URL(stack.bindings.AIDAR_DATABASE_URL as string);
  url.pathname = database;
  return url.href;
};
async function onDatabase(database: string, text: string, values: unknown[] = []): Promise<Body[]> {
  return withClient(connection("postgres", database), async (client) => (await client.query(text, values)).rows);
}

/** The status and the body of one request, without what differs between two equal answers. */
const plain = async (response: { status: number; text(): Promise<string> }) => {
  const text = await response.text();
  return [response.status, text ? withoutRun(JSON.parse(text)) : null] as [number, Body];
};
const withoutRun = ({ trace_id: _, as_of: __, snapshot: ___, ...body }: Body) => body;
const read = async ({ browser }: Side, path: string, body?: object) =>
  plain(await (body ? browser.post(path, body) : browser.fetch(path)));
/** One tool of the AI client, which renews its access token when the hour is over, as a real client does. */
const tool = async (one: Side, name: string, args: object): Promise<Body> => {
  const client = new AiClient(one.worker);
  const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } };
  let response = await client.rpc(one.tokens.access_token, message);
  if (response.status === 401) {
    const renewed = await client.refresh(one.tokens.refresh_token);
    expect(renewed.status).toBe(200);
    one.tokens = (await renewed.json()) as Tokens;
    response = await client.rpc(one.tokens.access_token, message);
  }
  expect(response.status).toBe(200);
  return withoutRun(((await response.json()) as Body).result.structuredContent);
};
const HISTORY = "/api/v1/knowledge/history";
const question = ({ effective_at, known_at }: Pick<Query, "effective_at" | "known_at">, entity = "ENT-NORTHWIND") => ({
  ...{ entity_id: id(entity), predicate: PREDICATE, effective_at, known_at },
});

/** What a person can open or ask in this path, on the phone and over the interface of the service. */
const screens = () => [
  ...["/", "/attention?bucket=open_undated", "/attention?bucket=approval_needed", meeting(), `${meeting()}/claims`],
  ...[`/claim/${claimId(place, "CLAIM-ACT-1", 2)}`, project(), `${project()}/history/${PREDICATE}`],
  ...[`${project()}/history/${PREDICATE}?on=2027-02-09&known=2027-02-11`, `/item/${id("EV-NW-0212")}`],
  `/item/${id("M3")}`,
];
const requests = (): [string, object?][] => [
  ...queries_brd.map((query) => [HISTORY, question(query)] as [string, object]),
  ["/api/v1/wiki/resolve", { entity_id: id("ENT-NORTHWIND") }],
  ["/api/v1/meetings/brief", { event_id: id("EV-NW-0212") }],
  [`/api/v1/meetings/claims?event_id=${id("EV-NW-0212")}`],
  [`/api/v1/meetings/claims?claim_id=${claimId(place, "CLAIM-ACT-1", 2)}`],
  ...["EV-NW-0212", "EV-NW-0205", "M3", "M4"].map((name) => [`/api/v1/events/${id(name)}`] as [string]),
];
const calls = (): [string, object][] => [
  ...queries_brd.map((query) => ["get_history", question(query)] as [string, object]),
  ["get_event", { event_id: id("EV-NW-0212") }],
];

const sourceOf = (evidence: string) => ["NW-S1", "NW-S2"].find((name) => id(`evidence/${name}`) === evidence);
/** The published questions on the phone, over the interface and over MCP. Each surface gives the published answer. */
async function answers(one: Side, queries: Query[]) {
  const { page, open } = await phone(one.browser, { worker: one.worker });
  for (const query of queries) {
    const expected = [query.label, query.expected_answer];
    const [status, { data }] = await read(one, HISTORY, question(query));
    expect([status, query.label, data.value.text]).toEqual([200, ...expected]);
    const support = data.support.map((one: Body) => ("decision" in one ? "NW-D1" : sourceOf(one.evidence)));
    expect([query.label, support]).toEqual([query.label, query.expected_support]);
    expect([query.label, (await tool(one, "get_history", question(query))).data.value.text]).toEqual(expected);
    const [on, known] = [query.effective_at, query.known_at].map((instant) => instant.slice(0, 10));
    await open(`${project()}/history/${PREDICATE}?on=${on}&known=${known}`);
    expect([query.label, await page.locator(".lead h2").innerText()]).toEqual(expected);
  }
}
/** The identifiers of the withdrawn source and of all that came from it. */
const withdrawnIds: string[] = [];
const trace = (text: string) => text.match(TRACE)?.[0] ?? withdrawnIds.find((one) => text.includes(one)) ?? null;
/** Everything that the person can open after the withdrawal, on every surface. */
async function noTrace(one: Side) {
  const { page, open } = await phone(one.browser, { worker: one.worker });
  for (const path of screens()) {
    await open(path);
    expect([path, trace(`${await textOf(page)} ${await page.content()}`)]).toEqual([path, null]);
  }
  for (const [path, body] of [...requests(), ["/api/v1/home"], ["/api/v1/attention"]] as [string, object?][])
    expect([path, trace(JSON.stringify(await read(one, path, body)))]).toEqual([path, null]);
  for (const [name, args] of calls())
    expect([name, trace(JSON.stringify(await tool(one, name, args)))]).toEqual([name, null]);
  await answers(one, withdrawn.queries);
}
/** The other household asks for each identifier and gets what an identifier gives that nobody has. */
async function noHint(one: Side) {
  const own = [id("ENT-NORTHWIND"), ...["EV-NW-0212", "EV-NW-0205", "M3", "M4"].map(id)];
  const known = [...own, id("evidence/NW-S1"), claimId(place, "CLAIM-ACT-1", 2)];
  const other = Object.fromEntries(known.map((value) => [value, randomUUID()]));
  const unknown = <T>(value: T): T =>
    JSON.parse(known.reduce((text, one) => text.replaceAll(one, other[one] as string), JSON.stringify(value)));
  const opened: [string] = [`/api/v1/evidence/${id("evidence/NW-S1")}/open`];
  for (const [path, body] of [...requests(), opened]) {
    const [asked, nobody] = [
      await read(one, path, body),
      await read(one, ...unknown([path, body] as [string, object?])),
    ];
    expect([path, unknown(asked)]).toEqual([path, nobody]);
  }
  for (const [name, args] of calls())
    expect([name, unknown(await tool(one, name, args))]).toEqual([name, await tool(one, name, unknown(args))]);
  const { page, open } = await phone(one.browser, { worker: one.worker });
  // Today names the last visit of this person from the second one on.
  await open("/");
  const visit = async () => (await read(one, "/api/v1/home?device_class=phone"))[1].data.changes?.last_visit_at;
  await expect.poll(visit).toBeTruthy();
  for (const path of screens()) {
    await open(path);
    const said = await textOf(page);
    expect([path, said.match(/Northwind|Friday|Monday|Dana/)]).toEqual([path, null]);
    await open(unknown(path));
    expect([path, said]).toEqual([path, await textOf(page)]);
  }
}
const card = (page: Page, claim: string) => page.locator(`section[data-claim='${claimId(place, claim, 2)}']`);
const press = async (page: Page, claim: string, name: string) => {
  await card(page, claim).getByRole("button", { name, exact: true }).tap();
  await settled(page);
};
const occurrences = async () => {
  const asked = ["EV-NW-0205", "EV-NW-0212"].map((event) => read(a, `/api/v1/events/${id(event)}`));
  return (await Promise.all(asked)).map(([status, { data }]) => [status, data]);
};
const files = (database: string) =>
  onDatabase(
    database,
    `select i.tenant_id as tenant, i.native_item_ref as file, r.revision_ref as revision from source.item_revision r
     join source.drive_item i using (tenant_id, drive_item_id) where i.native_item_ref like 'N-%' order by 2, 3`,
  );

beforeAll(async () => {
  at(12, "07:10");
  [a, b] = [await side(stack.worker, SUBJECTS.a), await side(stack.worker, SUBJECTS.b)];
  place = await placeOf(a.browser);
  await seedMorning(stack.admin, { "WS-A": place, "WS-B": await placeOf(b.browser) }, 0);
  // Only the root of the insurance folder is due. The simulated drive stands for one provider account of household A.
  await stack.admin.query(
    "update ops.job set due_at = case when object_id = $1 then $2::timestamptz else 'infinity' end",
    [...[id("SRC-A-GD1/Insurance"), "2027-02-12T12:00:00-05:00"]],
  );
  for (const root of ["Receipts", "Insurance", "Inbox"]) drive.addFolder(`SRC-A-GD1.${root}`);
  job = await jobWorker(source());
});
afterAll(async () => {
  if (restored) await dropDatabase(restored);
});

describe("the first integrated slice", () => {
  let before: Body;

  it("1 prepares the recurring meeting from Today", async () => {
    at(12, "09:50");
    before = await occurrences();
    const { page, open } = await phone(a.browser);
    await open("/");
    await tap(page, ".appointment a.row");
    expect(pathOf(page)).toBe(meeting());
    const text = await textOf(page);
    expect(text).toContain("The last meeting was Fri 5 Feb 2027.");
    expect(text).toContain("Partial note history");
    const [, { data }] = await read(a, "/api/v1/meetings/brief", { event_id: id("EV-NW-0212") });
    expect(data.counts).toEqual({ decision: 1, obligation: 1, waiting: 1, question: 1, document: 1, people: 2 });
  });

  it("2 shows the previous decision with its source, on the phone and to the AI client", async () => {
    const { page, open } = await phone(a.browser);
    await open(meeting());
    await tap(page, `a[href='${project()}/history/${PREDICATE}']`);
    expect(await page.locator(".lead h2").innerText()).toBe("Friday");
    const { data } = await tool(a, "get_history", { entity_id: id("ENT-NORTHWIND"), predicate: PREDICATE });
    expect([data.value.text, data.support.map((s: Body) => s.evidence)]).toEqual(["Friday", [id("evidence/NW-S1")]]);
  });

  it("3 opens the claims of note revision 2 after the meeting", async () => {
    await seedAfternoon(stack.admin, place);
    drive.put({
      ...{ id: "N-1", parent: "SRC-A-GD1.Insurance", name: "Notice.pdf", revision: "1" },
      modified: "2027-02-12T11:00:00-05:00",
    });
    at(12, "12:04");
    await job.scheduled("2027-02-12T12:04:00-05:00");
    expect(await files(source())).toEqual([{ tenant: place.tenant, file: "N-1", revision: "1" }]);
    await seedNotes(stack.admin, place, 0, 2);
    at(12, "16:20");
    const { page, open } = await phone(a.browser);
    await open(meeting());
    await tap(page, `a[href='${meeting()}/claims']`);
    expect(await page.locator("header p").innerText()).toContain("note revision 2, read today 14:10");
    expect(await page.locator("section[data-claim]").count()).toBe(3);
    const known = await tool(a, "get_history", { entity_id: id("ENT-NORTHWIND"), predicate: PREDICATE });
    expect(known.data.value.text).toBe("Friday"); // a claim is no fact before a person accepts it
  });

  it("4 confirms the retroactive change and rejects one claim", async () => {
    const { page, open } = await phone(a.browser);
    await open(`${meeting()}/claims`);
    await press(page, "CLAIM-ACT-2", "Reject");
    await card(page, "CLAIM-DAY").getByRole("button", { name: "Corrects earlier knowledge" }).tap();
    await press(page, "CLAIM-DAY", "Accept");
    expect(await card(page, "CLAIM-DAY").locator(".chip").innerText()).toBe("Accepted today 16:20");
    expect(await card(page, "CLAIM-ACT-2").locator(".chip").innerText()).toBe("Rejected today 16:20");
    expect(await card(page, "CLAIM-ACT-1").locator(".chip").innerText()).toBe("Pending");
  });

  it("5 shows both states on the page of the project", async () => {
    const { page, open } = await phone(a.browser);
    await open(meeting());
    await tap(page, `a[href='${project()}']`);
    expect(await page.locator(".lead h2").innerText()).toBe("Weekly review day: Monday");
    const both = page.getByRole("table", { name: "Then and now" }).locator("tbody td, tbody th");
    expect(await both.allInnerTexts()).toEqual(["Before today 16:20", "Friday", "Current", "Monday"]);
    at(12, "23:00");
    copy = await copyOf(source(), NIGHT);
  });

  it("6 gives the published answers on the phone, over the interface and over MCP", async () => {
    at(13, "12:00");
    await answers(a, queries_brd);
    const [, { data }] = await read(a, HISTORY, question(queries_brd[1] as Query));
    withdrawnIds.push(id("evidence/NW-S2"), data.version_id, data.support.find((one: Body) => one.decision).decision);
    withdrawnIds.push(claimId(place, "CLAIM-DAY", 2), claimId(place, "CLAIM-ACT-2", 2));
    expect(trace(JSON.stringify(data))).not.toBeNull();
  });

  it("7 carries the open claim over once", async () => {
    at(13, "07:30");
    const scene = dayScene("DAY-07");
    const [, home] = await read(a, "/api/v1/home");
    const counts = Object.entries<Body>(home.data.counts).map(([name, { value }]) => [name, value]);
    expect(Object.fromEntries(counts)).toMatchObject(scene.counts as object);
    const { page, open } = await phone(a.browser);
    const seen: string[] = [];
    for (const bucket of ["open_undated", "waiting_on_others", "approval_needed", "processing_failures", "due_today"]) {
      await open(`/attention?bucket=${bucket}`);
      seen.push(
        ...(await page
          .locator("main .list a.row")
          .evaluateAll((all) => all.map((one) => one.getAttribute("href") ?? ""))),
      );
    }
    const times = (path: string) => seen.filter((one) => one === path).length;
    expect(times(`/claim/${claimId(place, "CLAIM-ACT-1", 2)}`)).toBe(1);
    expect([times(`/item/${id("M3")}`), times(`/item/${id("M1")}`)]).toEqual([1, 0]);
    expect(seen.filter((one) => one.startsWith("/claim/"))).toHaveLength(1);
  });

  it("8 moved no appointment, created one proposal and no task", async () => {
    const [, { data }] = await read(a, HISTORY, { entity_id: id("ENT-NORTHWIND"), predicate: PREDICATE });
    expect(data.effects).toHaveLength(effects.decisions_recorded);
    expect(data.effects[0].counts).toMatchObject({
      ...{ decisions_recorded: effects.decisions_recorded, proposals_created: effects.calendar_proposals_created },
      ...{ calendar_occurrences_moved: effects.calendar_occurrences_moved, earlier_briefs_changed: 0 },
      tasks_created: effects.tasks_created_by_the_confirmation,
    });
    expect(await occurrences()).toEqual(before);
    const { page, open } = await phone(a.browser);
    await open("/attention?bucket=approval_needed");
    const rows = page.locator("main .list a.row");
    expect([await rows.count(), await rows.innerText()]).toEqual([
      1,
      expect.stringContaining(effects.calendar_proposal.text),
    ]);
    const found = await onDatabase(source(), "select state from life.proposal where kind <> 'task_move'");
    expect(found).toEqual([{ state: effects.calendar_proposal.state }]);
  });

  it("9 answers without the note after its withdrawal, and so does a restored copy from the night before", async () => {
    at(13, "09:00");
    // The step that lets a person withdraw a source is KD-03. Here the availability of the evidence is set directly.
    await stack.admin.query(
      `update source.evidence e set availability = 'revoked' from source.meeting_revision r
       where r.tenant_id = e.tenant_id and r.evidence_id = e.evidence_id and r.note_ref = 'NOTE-NW-0212'`,
    );
    await stack.admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", [
      place.tenant,
    ]);
    at(13, "12:00");
    await noTrace(a);

    const capture = await copyOf(source(), FAULT);
    restored = await restore(copy, "first_slice_restored");
    expect(digests(await copyOf(restored, NIGHT))).toEqual(digests(copy));
    await restrict(restored, capture);
    await revokeCredentials(restored, FAULT);
    const worker = await stack.another({ AIDAR_DATABASE_URL: urlOf(restored) });
    // The cookie, the token and the credential of the job were valid in the copy or before it. None of them opens anything.
    const old = new Browser(worker);
    for (const [name, value] of a.browser.cookies) old.cookies.set(name, value);
    expect((await old.fetch("/api/v1/home")).status).toBe(401);
    expect((await new AiClient(worker).mcp(a.tokens.access_token)).status).toBe(401);
    expect((await new AiClient(worker).refresh(a.tokens.refresh_token)).status).toBe(400);

    const again = await side(worker, SUBJECTS.a);
    expect((await placeOf(again.browser)).tenant).toBe(place.tenant);
    await noTrace(again);
    // Its row is on hold by folder rule 16 (A-85): kept as it was, and shown by no reading, as the lines above say.
    expect(await onDatabase(restored, "select state from life.proposal where kind <> 'task_move'")).toEqual([
      { state: "proposed" },
    ]);
    // The job goes on from the state of the copy and registers the new file once.
    drive.put({
      ...{ id: "N-2", parent: "SRC-A-GD1.Insurance", name: "Letter.pdf", revision: "1" },
      modified: "2027-02-13T11:30:00-05:00",
    });
    await onDatabase(restored, "update ops.job set due_at = $2 where object_id = $1", [
      ...[id("SRC-A-GD1/Insurance"), "2027-02-13T12:00:00-05:00"],
    ]);
    const next = await jobWorker(restored);
    at(13, "12:04");
    await next.scheduled("2027-02-13T12:04:00-05:00");
    expect((await files(restored)).map(({ tenant, file }) => [tenant, file])).toEqual([
      [place.tenant, "N-1"],
      [place.tenant, "N-2"],
    ]);
    // No model is called at any time: a Worker speaks to its database, the sign-in providers and the drive only.
    const allowed = [
      "api.aidar.test",
      new URL(drive.origin).hostname,
      "accounts.google.com",
      "oauth2.googleapis.com",
      "www.googleapis.com",
    ];
    expect(stack.hosts).toContain(new URL(drive.origin).hostname);
    expect([...stack.hosts].filter((host) => !allowed.includes(host))).toEqual([]);
  });

  it("10 shows the other person nothing, before and after the restore", async () => {
    at(13, "12:10");
    await noHint(b);
    await noHint(await side(await stack.another({ AIDAR_DATABASE_URL: urlOf(restored) }), SUBJECTS.b));
  });
});

/** A copy read with an export credential of this moment. */
async function copyOf(database: string, now: string): Promise<Copy> {
  const verifier = randomBytes(32);
  await onDatabase(
    database,
    "insert into access.service_credential (kind, session_role, verifier) values ('export', 'aidar_export', $1)",
    [verifier],
  );
  return readCopy(database, verifier, now);
}
