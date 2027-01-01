// W-06 over HTTP and MCP: the claims of a note, one answer to each, and the history of a fact with two clocks
// (FX-NORTHWIND, FX-MEETING). Every body is compared with the published contract. The note is simulated.
import { randomUUID } from "node:crypto";
import {
  MESSAGES,
  messageKeys,
  readBody,
  type SchemaName,
  schemas,
  TOOLS,
  toolOutput,
  writeBody,
} from "@aidar/contracts";
import { claimId, idOf, northwind, noteId, seedMeetings, seedReviewDay, seedSources } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_knowledge");
const fixture = northwind();
const T2 = "2027-02-12T16:20:00-05:00";
const AFTER = "2027-02-14T09:00:00-05:00";
const HISTORY = "/api/v1/knowledge/history";
const CLAIMS = "/api/v1/meetings/claims";
let a: Browser;
let b: Browser;
let place: Awaited<ReturnType<typeof placeOf>>;
let tokens: Record<"search" | "context" | "other", string>;

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
const id = (name: string) => idOf(place.tenant, name);
const claim = (name: string) => claimId(place, name, 2);
const fact = (more: object = {}) => ({ entity_id: id("ENT-NORTHWIND"), predicate: "weekly_review_day", ...more });

async function read(name: SchemaName, response: Response | Awaited<ReturnType<Browser["fetch"]>>): Promise<Body> {
  const body: Body = await response.json();
  expect([response.status, readBody(name).safeParse(body).error]).toEqual([200, undefined]);
  return body;
}
const claims = async (query: object = {}, browser = a) =>
  (await read("Claims", await browser.fetch(`${CLAIMS}?${new URLSearchParams(query as Record<string, string>)}`))).data
    .claims as Body[];
const history = async (body: object, browser = a) => read("HistoryAnswer", await browser.post(HISTORY, body));
async function review(body: object, key: string = randomUUID(), browser = a): Promise<{ status: number; body: Body }> {
  const response = await browser.post(`${CLAIMS}/review`, body, { "idempotency-key": key });
  const answer: Body = await response.json();
  const shape = response.status < 300 ? writeBody("ClaimReceipt") : schemas.ErrorResult;
  expect(shape.safeParse(answer).error).toBeUndefined();
  return { status: response.status, body: answer };
}
async function tool(token: string, args: object): Promise<Body> {
  const call = { name: "get_history", arguments: args };
  const response = await new AiClient(stack.worker).rpc(token, {
    ...{ jsonrpc: "2.0", id: 1, method: "tools/call", params: call },
  });
  const { result } = (await response.json()) as Body;
  expect(toolOutput("HistoryAnswer", false).safeParse(result.structuredContent).error).toBeUndefined();
  return result.structuredContent;
}
const monday = (more: object = {}) => ({
  ...{ claim_id: claim("CLAIM-DAY"), expected_version: 1, disposition: "accept", change_kind: "correction" },
  ...{ expected_fact_version: id("NW-V1"), ...more },
});

beforeAll(async () => {
  await pinClock(stack, T2);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  // A day begins at midnight in the zone of the workspace, so the zone is that of the fixture.
  for (const one of [a, b])
    await one.fetch(await one.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  place = await placeOf(a);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-02-12T07:00:00-05:00");
  await seedReviewDay(stack.admin, place);
  await seedMeetings(stack.admin, place, 2);
  const token = async (browser: Browser, scopes: string[]) =>
    (await new AiClient(stack.worker).connect(browser, scopes)).access_token;
  tokens = {
    search: await token(a, ["aidar.context", "aidar.search"]),
    context: await token(a, ["aidar.context"]),
    other: await token(b, ["aidar.context", "aidar.search"]),
  };
});

describe("the review of a note", () => {
  it("lists the claims with the confirmed value beside a changed one, for the household only", async () => {
    const waiting = await claims();
    const day = waiting.find((row) => row.claim_id === claim("CLAIM-DAY"));
    expect(day).toMatchObject({ kind: "decision", value: "Monday", state: "proposed", row_version: 1, became: null });
    expect(day.confirmed).toMatchObject({ version_id: id("NW-V1"), value: { text: "Friday" } });
    const note = noteId(place, "NOTE-NW-0212", 2);
    expect(await claims({ note_revision_id: note })).toEqual(waiting.filter((row) => row.note.revision_id === note));
    expect(await claims({}, b)).toEqual([]);
    expect(await claims({ note_revision_id: day.note.revision_id }, b)).toEqual([]);
  });

  it("shows an action that waits among the open items, with a text for every key", async () => {
    const home = (await (await a.fetch("/api/v1/home")).json()) as Body;
    const path = `/api/v1/attention?snapshot=${home.snapshot}&bucket=open_undated`;
    const { data } = await read("Attention", await a.fetch(path));
    const row = data.rows.find((item: Body) => item.record_id === claim("CLAIM-ACT-1"));
    expect(row.next_action.kind).toBe("review_claim");
    for (const key of [row.reason.key, row.next_action.label_key]) expect(messageKeys).toContain(key);
  });

  it("tells what is missing, what is unknown and what has changed in the meantime", async () => {
    const { change_kind: _, ...without } = monday();
    expect(await review(without)).toMatchObject({
      ...{ status: 422, body: { code: "INVALID", issues: [{ path: ["change_kind"], reason: "issue.missing" }] } },
    });
    expect(await review(monday({ expected_version: 9 }))).toMatchObject({
      ...{ status: 412, body: { current: { row_version: 1, fields: { state: "proposed" } } } },
    });
    expect(await review(monday({ expected_fact_version: randomUUID() }))).toMatchObject({
      ...{ status: 412, body: { current: { fields: { fact_version: id("NW-V1"), fact_value: "Friday" } } } },
    });
    expect((await review(monday({ surprise: true }))).body.issues[0].reason).toBe("issue.unknown_property");
    expect((await review(monday(), randomUUID(), b)).status).toBe(404);
  });

  it("confirms the correction once, however often it is sent, and says exactly what it did", async () => {
    const key = randomUUID();
    const first = await review(monday(), key);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ state: "confirmed", became: { kind: "edge" }, undo_available: false });
    const expected = fixture.side_effects_expected;
    expect(first.body.data.effects).toMatchObject({
      decisions_recorded: expected.decisions_recorded,
      proposals_created: expected.calendar_proposals_created,
      tasks_created: expected.tasks_created_by_the_confirmation,
      calendar_occurrences_moved: expected.calendar_occurrences_moved,
    });
    const again = await review(monday(), key);
    expect(again).toEqual({ status: 200, body: { ...first.body, code: "REPLAY" } });
    expect((await review(monday({ reason: "Other" }), key)).body.code).toBe("CONFLICT_KEY");
    const { href } = first.body.readback;
    const rows = (await read("Claims", await a.fetch(href))).data.claims as Body[];
    expect(rows.find((row) => row.claim_id === claim("CLAIM-DAY")).latest.disposition).toBe("accept");
  });

  it("takes back a refusal", async () => {
    const one = { claim_id: claim("CLAIM-ACT-1") };
    const no = await review({ ...one, expected_version: 1, disposition: "reject", reason: "Done already" });
    expect(no.body.data).toMatchObject({ state: "declined", undo_available: true, became: null });
    const back = await review({ ...one, expected_version: 2, disposition: "undo" });
    expect(back.body.data).toMatchObject({ state: "proposed", row_version: 3 });
  });
});

describe("the history of the review day", () => {
  beforeAll(() => pinClock(stack, AFTER));

  it.each([...fixture.queries_brd, ...fixture.queries_boundary])(
    "answers $effective_at as known at $known_at",
    async (query) => {
      const asked = fact({ effective_at: query.effective_at, known_at: query.known_at });
      const { data } = await history(asked);
      expect(data.value?.text ?? data.answer_state.replace("_", " ")).toBe(query.expected_answer);
      expect((await tool(tokens.search, asked)).data).toEqual(data);
    },
  );

  it("keeps both versions and counts what the correction did", async () => {
    const { data } = await history(fact());
    expect(data.versions.map((version: Body) => version.value.text)).toContain("Friday");
    expect(data.versions[0]).toMatchObject({ value: { text: "Monday" }, change: "correction" });
    expect(data.effects).toHaveLength(1);
    expect(data.effects[0].counts).toMatchObject({ decisions_recorded: 1, proposals_created: 1 });
    expect(data).not.toHaveProperty("values");
  });

  it("gives another household and an unknown entity one answer, and no hint", async () => {
    const at = { effective_at: "2027-02-09T12:00:00-05:00", known_at: "2027-02-13T12:00:00-05:00" };
    const foreign = (await history(fact(at), b)).data;
    expect(foreign).toEqual((await history({ ...fact(at), entity_id: randomUUID() }, b)).data);
    expect(foreign).toMatchObject({ answer_state: "not_recorded", versions: [], effects: [], value: null });
    expect((await tool(tokens.other, fact(at))).data).toEqual(foreign);
  });

  it("refuses a client without the scope, a wrong cursor and an unknown field", async () => {
    expect((await tool(tokens.context, fact())).code).toBe("DENIED");
    const stale = await a.post(HISTORY, fact({ cursor: "h1.none" }));
    expect([stale.status, ((await stale.json()) as Body).code]).toEqual([409, "STALE_CURSOR"]);
    expect((await a.post(HISTORY, fact({ surprise: 1 }))).status).toBe(422);
  });
});

it("every new text exists in both languages", () => {
  for (const texts of Object.values(MESSAGES)) expect(texts["why.claim"] && texts["action.review_claim"]).toBeTruthy();
  expect(TOOLS.map((known) => known.name)).toContain("get_history");
});
