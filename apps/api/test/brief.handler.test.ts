// W-07 over HTTP: the brief before a meeting and the page of a project (FX-MEETING, FX-WIKI). Every body is compared with
// the published contract. The sources are simulated.
import { randomUUID } from "node:crypto";
import { MESSAGES, messageKeys, readBody, type SchemaName, schemas } from "@aidar/contracts";
import { idOf, seedMorning } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_brief");
const NOW = "2027-02-12T09:50:00-05:00";
const BRIEF = "/api/v1/meetings/brief";
const PAGE = "/api/v1/wiki/resolve";
let a: Browser;
let b: Browser;
let tenant: string;
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
const id = (name: string) => idOf(tenant, name);

async function read(name: SchemaName, path: string, body: object): Promise<Body> {
  const response = await a.post(path, body);
  const answer: Body = await response.json();
  expect([response.status, readBody(name).safeParse(answer).error]).toEqual([200, undefined]);
  expect(response.headers.get("cache-control")).toContain("no-store");
  return answer;
}
async function refusal(path: string, body: object, browser = a): Promise<[number, Body]> {
  const response = await browser.post(path, body);
  const answer: Body = await response.json();
  expect(schemas.ErrorResult.safeParse(answer).error).toBeUndefined();
  return [response.status, answer];
}

beforeAll(async () => {
  await pinClock(stack, NOW);
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  for (const one of [a, b])
    await one.fetch(await one.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  const place = await placeOf(a);
  tenant = place.tenant;
  await seedMorning(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) });
});

describe("the brief and the page", () => {
  it("answers the brief in the published shape", async () => {
    const { data, coverage } = await read("MeetingBrief", BRIEF, { event_id: id("EV-NW-0212") });
    expect(data.last_meeting.event_id).toBe(id("EV-NW-0205"));
    expect(data.counts).toEqual({ decision: 1, obligation: 1, waiting: 1, question: 1, document: 1, people: 2 });
    expect(coverage.sources_total).toBeGreaterThan(0);
    const keys = data.suggestions.flatMap((s: Body) => [s.text.key, s.reason.key]);
    for (const key of [...keys, "fact.weekly_review_day", "fact.relation"]) expect(messageKeys).toContain(key);
  });
  it("answers the page in the published shape", async () => {
    const { data } = await read("WikiPage", PAGE, { entity_id: id("ENT-NORTHWIND") });
    expect(data.subject.name).toBe("Northwind");
    expect(data.statements[0]).toMatchObject({ value: { text: "Friday" }, label: "source_confirmed" });
  });
  it("takes both clocks, and never a knowledge time in the future", async () => {
    const at = { effective_at: "2027-02-09T12:00:00-05:00", known_at: "2028-01-01T00:00:00Z" };
    const { data } = await read("WikiPage", PAGE, { entity_id: id("ENT-NORTHWIND"), ...at });
    expect(new Date(data.clocks_used.known_at).toISOString()).toBe(new Date(NOW).toISOString());
    expect(new Date(data.clocks_used.effective_at).toISOString()).toBe(new Date(at.effective_at).toISOString());
  });
  it.each([
    [BRIEF, "event_id", "EV-NW-0212"],
    [PAGE, "entity_id", "ENT-NORTHWIND"],
  ])("answers %s of somebody else exactly as one that never existed", async (path, field, name) => {
    const other = await refusal(path, { [field]: id(name) }, b);
    const none = await refusal(path, { [field]: randomUUID() }, b);
    expect(other).toEqual(none);
    expect(other).toMatchObject([404, { code: "NOT_FOUND" }]);
  });
  it.each([
    [BRIEF, {}],
    [BRIEF, { event_id: "x", people: [] }],
    [PAGE, { entity_id: "x", known_at: "yesterday" }],
    [PAGE, { entity_id: "x", effective_at: "2027-02-09T12:00:00" }],
  ])("refuses %s with the body %j", async (path, body) => {
    expect(await refusal(path, body)).toMatchObject([422, { code: "INVALID" }]);
  });
  it.each([BRIEF, PAGE])("opens %s to a signed-in person only", async (path) => {
    expect((await refusal(path, { event_id: "x", entity_id: "x" }, new Browser(stack.worker)))[0]).toBe(401);
  });
  it("has every text in both languages", () => {
    for (const key of messageKeys.filter((k) => /^(suggest|fact)\./.test(k)))
      expect(Object.values(MESSAGES).every((texts) => (texts as Record<string, string>)[key])).toBe(true);
  });
});
