// PA-02 over HTTP: the records that a person enters. Every body is compared with the published contract. All of it is
// made up.
import { randomUUID } from "node:crypto";
import { readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, pinClock, useStack } from "./stack.ts";

const stack = useStack("api_records");
const RECORDS = "/api/v1/records";
// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
let a: Browser;
let b: Browser;

async function post(
  shape: { safeParse: (body: unknown) => { error?: unknown } },
  path: string,
  body: object,
  { key = randomUUID() as string, browser = a } = {},
): Promise<{ status: number; body: Body }> {
  const response = await browser.post(path, body, { "idempotency-key": key });
  const answer: Body = await response.json();
  expect((response.status < 300 ? shape : schemas.ErrorResult).safeParse(answer).error).toBeUndefined();
  return { status: response.status, body: answer };
}
type Asked = Parameters<typeof post>[3];
const enter = (kind: string, fields: object, more: object = {}, asked?: Asked) =>
  post(writeBody("RecordReceipt"), RECORDS, { kind, fields, ...more }, asked);
const ask = (name: SchemaName, path: string, body: object, browser = a) =>
  post(readBody(name), `${RECORDS}/${path}`, body, { browser });
const cad = (amount: string) => ({ amount, currency: "CAD" });

beforeAll(async () => {
  await pinClock(stack, "2027-04-12T09:00:00-04:00");
  [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
  for (const one of [a, b])
    await one.fetch(await one.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
});

describe("entering a record", () => {
  it("answers with a receipt and where to read it, and the same request again with the same answer", async () => {
    const key = randomUUID();
    const fields = { issuer: "Sample Library", program: "Sample Card", renews_on: "2027-12-01", fee: cad("20") };
    const first = await enter("membership", fields, {}, { key });
    expect(first).toMatchObject({
      status: 201,
      body: {
        ...{ code: "COMMITTED", readback: { href: `${RECORDS}/membership/${first.body.data.id}` } },
        data: {
          ...{ kind: "membership", row_version: 1, disposition: "created", differs: [] },
          dates: [{ type: "bill", due: "2027-12-01", made: true }],
        },
      },
    });
    const again = await enter("membership", fields, {}, { key });
    expect([again.status, again.body]).toEqual([200, { ...first.body, code: "REPLAY" }]);
    expect(await enter("membership", { ...fields, tier: "Gold" }, {}, { key })).toMatchObject({ status: 409 });
  });

  it("leads to the page of the record for each way of reading one", async () => {
    const href = async (kind: string, fields: object) => {
      const { body } = await enter(kind, fields);
      return [body.data.kind, body.readback.href.replace(body.data.id, "ID")];
    };
    expect(await href("decision", { what: "Keep the piano" })).toEqual(["event", "/api/v1/events/ID"]);
    expect(await href("case", { what: "Sample flood" })).toEqual(["case", "/api/v1/events/ID"]);
    expect(await href("deadline", { what: "Water the fern" })).toEqual(["deadline", "/api/v1/tasks/ID"]);
  });

  it("shows what may be the same first, and adds the statement there when the person says so", async () => {
    const fields = { what: "Garden table", on: "2027-04-01", amount: cad("120") };
    const { id } = (await enter("expense", fields)).body.data;
    expect((await ask("SimilarRecords", "similar", { kind: "expense", fields })).body.data.similar).toMatchObject([
      { kind: "expense", id, title: { text: "Garden table" }, evidence: "statement" },
    ]);
    const again = { ...fields, what: "A table for the garden" };
    expect(await enter("expense", again)).toMatchObject({
      ...{ status: 412, body: { code: "STALE_VERSION", current: { fields: { similar: [{ id }] } } } },
    });
    expect((await enter("expense", again, { similar_seen: [id], link_to: id })).body.data).toMatchObject({
      ...{ id, row_version: 2, disposition: "linked", differs: ["what"] },
    });
  });

  it("is refused with the field that is wrong, and with a body that the contract does not know", async () => {
    expect(await enter("expense", { what: "x", on: "2027-04-01", amount: cad("7"), service: "SVC-05" })).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["fields", "service"], reason: "issue.person_needed" }] } },
    });
    expect(await enter("expense", { what: "x", on: "2027-04-01" })).toMatchObject({ status: 422 });
    expect(await enter("vehicle", { make: "A", model: "B", plate: "x" })).toMatchObject({ status: 422 });
  });
});

describe("the records that a field can name", () => {
  it("come with their state and day, found by words, and never those of another person", async () => {
    await enter("contract", { counterparty: "Sample Garage", starts_on: "2026-01-01", ends_on: "2027-01-31" });
    await enter("contract", { counterparty: "Sample Gym", starts_on: "2026-06-01" });
    const all = (await ask("RecordChoices", "choices", { kind: "contract" })).body.data;
    expect(all).toMatchObject({
      choices: [
        { title: { text: "Sample Gym" }, state: "open", date: "2026-06-01", about_health: false },
        { title: { text: "Sample Garage" }, state: "closed" },
      ],
      more: false,
    });
    const found = (await ask("RecordChoices", "choices", { kind: "contract", search: "garage" })).body.data;
    expect(found.choices).toHaveLength(1);
    expect((await ask("RecordChoices", "choices", { kind: "contract" }, b)).body.data.choices).toEqual([]);
    expect((await ask("RecordChoices", "choices", { kind: "membership" })).status).toBe(422);
  });
});
