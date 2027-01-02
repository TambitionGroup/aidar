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

describe("the page of a record and its next version", () => {
  const page = async (kind: string, id: string, browser = a) => {
    const response = await browser.fetch(`${RECORDS}/${kind}/${id}`);
    const body: Body = await response.json();
    expect(
      (response.status === 200 ? readBody("RecordDetail") : schemas.ErrorResult).safeParse(body).error,
    ).toBeUndefined();
    return { status: response.status, body };
  };
  const change = (kind: string, id: string, body: object, asked?: Asked) =>
    post(writeBody("RecordReceipt"), `${RECORDS}/${kind}/${id}/versions`, body, asked);
  const values = {
    ...{ expense: { what: "Two lamps", on: "2027-03-02", amount: cad("48.5"), tax: "5.58", paid_by: "me" } },
    points_balance: {
      ...{ program: "Sample Air", balance: "1200.5", unit: "miles", as_of: "2027-03-01" },
      expiries: [{ amount: "200", on: "2027-12-31" }],
    },
    membership: { issuer: "Sample Museum", program: "Friends", renews_on: "2027-11-01", fee: cad("99") },
    contact: { name: "Sample Friend", birthday: { month: 2, day: 29 }, keep_in_touch: true, telephone: "416" },
    contract: { counterparty: "Sample Cleaner", starts_on: "2027-01-01", rate: cad("30"), signed: "not_said" },
    invoice: { counterparty: "Sample Plumber", number: "17", issued_on: "2027-04-02", amount: cad("200"), tax: "26" },
    vehicle: { make: "Sample", model: "Wagon", year: 2019, tag: "the blue one" },
    event: { what: "Painted the fence", when: "2027-04-01", note: "Two coats" },
  };

  it("shows every kind as the contract names it, with what the person said", async () => {
    for (const [kind, fields] of Object.entries(values)) {
      const made = await enter(kind, fields);
      expect([kind, made.status, made.body.issues]).toEqual([kind, 201, undefined]);
      const { id } = made.body.data;
      const { status, body } = await page(kind, id);
      expect([kind, status, body.data?.state, body.data?.fact_state]).toEqual([kind, 200, "entered", "stated"]);
      const filled = body.data.fields.filter((one: Body) => one.value).map((one: Body) => one.field);
      expect(filled).toEqual(expect.arrayContaining(Object.keys(fields)));
      expect(body.data.versions).toMatchObject([{ action: "entered", actor: "user", self: true }]);
    }
  });

  it("names the vehicle of a reading, and says when two readings do not fit", async () => {
    const vehicle = (await enter("vehicle", { make: "Sample", model: "Coupe", tag: "the red one" })).body.data.id;
    const read = (km: string, on: string) => enter("odometer", { vehicle, km, on });
    const first = (await read("1000", "2027-01-05")).body.data.id;
    await read("900", "2027-02-05");
    expect((await page("odometer", first)).body.data).toMatchObject({
      conflict: true,
      fields: [
        { field: "vehicle", value: { record: { kind: "vehicle", id: vehicle } } },
        { field: "km", value: { number: "1000", unit: "km" } },
        { field: "on", value: { on: "2027-01-05" } },
      ],
    });
  });

  it("is corrected and withdrawn with its version, and nobody else finds it", async () => {
    const { id } = (await enter("membership", { issuer: "Sample Zoo", program: "Keepers", renews_on: "2027-10-01" }))
      .body.data;
    const correct = { action: "correct", changes: { kind: "membership", fields: { renews_on: "2027-10-15" } } };
    const key = randomUUID();
    const first = await change("membership", id, { ...correct, expected_version: 1 }, { key });
    expect(first).toMatchObject({
      status: 201,
      body: {
        ...{ code: "COMMITTED", readback: { href: `${RECORDS}/membership/${id}` } },
        data: { disposition: "corrected", row_version: 2, dates: [{ type: "bill", due: "2027-10-15" }] },
      },
    });
    const again = await change("membership", id, { ...correct, expected_version: 1 }, { key });
    expect([again.status, again.body]).toEqual([200, { ...first.body, code: "REPLAY" }]);
    expect(await change("membership", id, { ...correct, expected_version: 1 })).toMatchObject({
      ...{ status: 412, body: { code: "STALE_VERSION", current: { row_version: 2 } } },
    });
    const wrong = { kind: "membership", fields: { issuer: null } };
    expect((await change("membership", id, { action: "correct", expected_version: 2, changes: wrong })).status).toBe(
      422,
    );
    const other = { kind: "contact", fields: { name: "x" } };
    expect(await change("membership", id, { action: "correct", expected_version: 2, changes: other })).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["changes", "kind"], reason: "issue.not_allowed" }] } },
    });
    const withdraw = { action: "withdraw", expected_version: 2, reason: "Entered twice" };
    expect((await change("membership", id, withdraw, { browser: b })).status).toBe(404);
    expect((await page("membership", id, b)).status).toBe(404);
    expect((await change("membership", id, withdraw)).body.data).toMatchObject({ disposition: "withdrawn" });
    expect((await page("membership", id)).body.data).toMatchObject({
      ...{ state: "withdrawn", steps: { correct: false, withdraw: false, confirm: false } },
      versions: [{ action: "withdrawn", reason: "Entered twice" }, { action: "corrected" }, { action: "entered" }],
    });
  });

  it("finds nothing under another kind or an unknown number", async () => {
    const { id } = (await enter("contact", { name: "Sample Uncle" })).body.data;
    expect((await page("membership", id)).status).toBe(404);
    expect((await page("contact", randomUUID())).status).toBe(404);
    expect((await change("vehicle", id, { action: "withdraw", expected_version: 1, reason: "x" })).status).toBe(404);
  });
});

describe("the correction of an entry of the log", () => {
  const patch = async (id: string, version: string | null, body: object) => {
    const headers = { "idempotency-key": randomUUID(), ...(version && { "if-match": version }) };
    const response = await a.fetch(`/api/v1/events/${id}`, { method: "PATCH", body: JSON.stringify(body), headers });
    const answer: Body = await response.json();
    const shape = response.status < 300 ? writeBody("CorrectionReceipt") : schemas.ErrorResult;
    expect(shape.safeParse(answer).error).toBeUndefined();
    return { status: response.status, body: answer };
  };

  it("names the version that the page showed, and answers with the next one", async () => {
    const { id } = (await enter("event", { what: "Repaired the gate", when: "2027-04-03" })).body.data;
    const body = {
      reason: "It was the door",
      changes: { what: "Repaired the door", when: "2027-04-04T10:00:00-04:00" },
    };
    expect((await patch(id, null, body)).body.issues).toEqual([{ path: ["if-match"], reason: "issue.missing" }]);
    expect(await patch(id, '"1"', body)).toMatchObject({
      status: 201,
      body: {
        ...{ code: "COMMITTED", readback: { href: `/api/v1/events/${id}` } },
        data: { event_id: id, row_version: 2, disposition: "revised", due: null, next_reminder: null },
      },
    });
    expect(await patch(id, '"1"', body)).toMatchObject({
      ...{ status: 412, body: { code: "STALE_VERSION", current: { row_version: 2 } } },
    });
    expect(await patch(id, '"2"', { ...body, changes: { due: "2027-05-01" } })).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["changes", "due"], reason: "issue.not_allowed" }] } },
    });
    for (const wrong of [{ changes: body.changes }, { reason: "x", changes: {} }, { ...body, changes: { what: null } }])
      expect((await patch(id, '"2"', wrong)).status).toBe(422);
  });
});

describe("a case and what it taught", () => {
  const CASES = `${RECORDS}/case`;
  const step = (id: string, body: object, asked?: Asked) =>
    post(writeBody("CaseReceipt"), `${CASES}/${id}/versions`, body, asked);
  const change = (id: string, body: object, asked?: Asked) =>
    post(writeBody("ExperienceReceipt"), `${RECORDS}/case_experience/${id}/versions`, body, asked);
  const detail = async (id: string): Promise<Body> => {
    const body = await (await a.fetch(`/api/v1/events/${id}`)).json();
    expect(readBody("EventDetail").safeParse(body).error).toBeUndefined();
    return (body as Body).data;
  };

  it("is closed with its outcome, teaches something, and is opened again", async () => {
    const id = (await enter("case", { what: "Sample leak", when: "2027-03-01" })).body.data.id;
    const ending = { closed_on: "2027-04-11", result: "reached", outcome: "The pipe was replaced." };
    const close = { action: "close", expected_version: 1, ...ending, open_items_seen: [] };
    expect(await step(id, { ...close, closed_on: "2027-04-13" })).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["closed_on"], reason: "issue.date_in_future" }] } },
    });
    expect(await step(id, close)).toMatchObject({
      status: 201,
      body: {
        ...{ code: "COMMITTED", readback: { href: `/api/v1/events/${id}` } },
        data: { id, row_version: 2, disposition: "closed", experience: null },
      },
    });
    const lesson = { case: id, lessons: "Call the plumber first.", triggers: [{ words: "Check the pipe" }] };
    const made = await enter("case_experience", lesson);
    expect(made).toMatchObject({
      status: 201,
      body: { readback: { href: `/api/v1/events/${id}` }, data: { kind: "case_experience", row_version: 1 } },
    });
    const experience = made.body.data.id;
    expect((await detail(id)).case).toMatchObject({
      ...{ state: "closed", closed: { on: ending.closed_on, result: "reached", outcome: ending.outcome } },
      experience: { id: experience, row_version: 1, triggers: [{ words: "Check the pipe" }], mark: null },
      open_items: [{ title: { text: "Check the pipe" }, state: "open", due: null }],
    });
    const text = { action: "correct", expected_version: 1, changes: { lessons: "Call the plumber at once." } };
    expect(await change(experience, text)).toMatchObject({
      status: 201,
      body: {
        readback: { href: `/api/v1/events/${id}` },
        data: { id: experience, row_version: 2, disposition: "corrected" },
      },
    });
    expect((await change(experience, text)).status).toBe(412);
    const { row_version } = await detail(id);
    expect((await step(id, { action: "reopen", expected_version: row_version, reason: "It leaks again" })).status).toBe(
      201,
    );
    expect((await detail(id)).case).toMatchObject({ state: "open", experience: { mark: "case_reopened" } });
    const gone = { action: "withdraw", expected_version: 2, reason: "It was wrong" };
    expect((await change(experience, gone, { browser: b })).status).toBe(404);
    expect((await change(experience, gone)).body.data.disposition).toBe("withdrawn");
    expect((await detail(id)).case).toMatchObject({ experience: null, open_items: [] });
  });

  it("names the open items that the page did not show, and is withdrawn as an entry", async () => {
    const id = (await enter("case", { what: "Sample refund" })).body.data.id;
    const item = (await enter("deadline", { what: "Send the receipt", case: id })).body.data.id;
    const { row_version } = await detail(id);
    const close = { action: "close", expected_version: row_version, closed_on: "2027-04-12", open_items_seen: [] };
    expect(await step(id, { ...close, result: "partly", outcome: "Half was paid." })).toMatchObject({
      status: 412,
      body: {
        current: { fields: { because: "open_items", open_items: [{ id: item, title: { text: "Send the receipt" } }] } },
      },
    });
    const body = { action: "withdraw", expected_version: row_version, reason: "Entered twice" };
    expect(await post(writeBody("RecordReceipt"), `${RECORDS}/event/${id}/versions`, body)).toMatchObject({
      status: 201,
    });
    expect((await detail(id)).case).toMatchObject({ state: "withdrawn", steps: { close: false } });
  });
});
