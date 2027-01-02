// A person closes the workspace through the Worker (API contract 05D): asking, the notice, cancelling, and the end.
import { randomUUID } from "node:crypto";
import { acceptedBody, readBody, schemas } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, listedPerson, useStack } from "./stack.ts";

// biome-ignore lint/suspicious/noExplicitAny: an answer is read freely after its schema accepted it.
type Any = any;
const stack = useStack("api_closure");
const PATH = "/api/v1/account/closure";
const ask = (from: Browser, word: unknown = "CLOSE", key: string = randomUUID()) =>
  from.post(PATH, { word }, { "idempotency-key": key });
const cancel = (from: Browser) => from.fetch(PATH, { method: "DELETE" });
const session = async (from: Browser): Promise<Any> => {
  const response = await from.fetch("/api/v1/session");
  const body = (await response.json()) as Any;
  expect(readBody("Session").safeParse(body).error).toBeUndefined();
  return body;
};
const accepted = async (response: { json(): Promise<unknown> }): Promise<Any> => {
  const body = (await response.json()) as Any;
  expect(acceptedBody("ClosureReceipt").safeParse(body).error).toBeUndefined();
  return body;
};
const refused = async (response: { json(): Promise<unknown> }): Promise<Any> => {
  const body = (await response.json()) as Any;
  expect(schemas.ErrorResult.safeParse(body).error).toBeUndefined();
  return body;
};

describe("closing the account", () => {
  const person = listedPerson();
  let phone: Browser;
  let laptop: Browser;
  beforeAll(async () => {
    [phone, laptop] = [new Browser(stack.worker), new Browser(stack.worker)];
    await phone.signIn(stack, "google", person);
    await laptop.signIn(stack, "google", person);
  });

  it("needs the word that the page shows, in either language", async () => {
    for (const word of ["close", "CLOSE ", null, 1]) {
      const response = await ask(phone, word);
      expect(response.status).toBe(422);
      expect((await refused(response)).issues[0].path).toEqual(["word"]);
    }
    expect((await session(phone)).data.closure).toBeNull();
  });

  it("is accepted once, and the notice is on the second device too", async () => {
    const before = await session(laptop);
    const key = randomUUID();
    const first = await ask(phone, "关闭", key);
    expect(first.status).toBe(202);
    const body = await accepted(first);
    expect(body).toMatchObject({ code: "ACCEPTED", data: { closure: { state: "requested", may_cancel: true } } });
    const again = await ask(phone, "关闭", key);
    expect(again.status).toBe(200);
    expect(await accepted(again)).toMatchObject({ code: "REPLAY", data: { receipt_id: body.data.receipt_id } });
    const seen = await session(laptop);
    expect(seen.data.closure).toEqual(body.data.closure);
    expect(seen.valid_until).toBe(body.data.closure.cancel_until);
    expect(seen.change_seq).toBeGreaterThan(before.change_seq);
  });

  it("is cancelled from either device until the last moment", async () => {
    expect(await accepted(await cancel(laptop))).toMatchObject({ code: "ACCEPTED", data: { closure: null } });
    expect((await session(phone)).data.closure).toBeNull();
    const { data } = await accepted(await ask(phone));
    stack.neon.setClock(new Date(Date.parse(data.closure.cancel_until) + 1).toISOString());
    await stack.admin.query("update access.session set idle_expires_at = 'infinity', absolute_expires_at = 'infinity'");
    const response = await cancel(laptop);
    expect(response.status).toBe(422);
    expect(await refused(response)).toMatchObject({
      code: "INVALID",
      issues: [{ path: [], reason: "issue.cancel_ended" }],
    });
  });
});
