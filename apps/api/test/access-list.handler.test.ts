// Step F-05, evidence class simulation: who is not on the access list gets nothing, at the sign-in and at every later
// call (AIDAR-ACS-1.0-RC1). What the list decides for each kind of credential is tested in the database suite.
import { randomUUID } from "node:crypto";
import { type SignInNoticeData, schemas } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { AiClient, Browser, listedPerson, pinClock, useStack } from "./stack.ts";
import { ORIGIN, type TestWorker } from "./worker.ts";

const stack = useStack("api_access_list");
const WORK = "11111111-2222-4333-8444-555555555555";
const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad";
const accounts = async () => (await stack.admin.query("select count(*)::integer as n from access.account")).rows[0].n;
// 12 February in UTC, and still the 11th where the two people live.
beforeAll(() => pinClock(stack, "2027-02-11T22:00:00-05:00"));

describe("an account that is not on the list", () => {
  it.each([
    ["google", { subject: randomUUID() }, (subject: string) => `google:${subject}`],
    ["microsoft", { subject: randomUUID() }, (subject: string) => `microsoft:${PERSONAL}:${subject}`],
    ["microsoft", { subject: "AbC_d-1", tenant: WORK }, (subject: string) => `microsoft:${WORK}:${subject}`],
  ] as const)("of %s leaves no row and learns its own entry only", async (provider, person, entryOf) => {
    const one = new Browser(stack.worker);
    const before = await accounts();
    const callback = await one.leaveFor(stack, provider, person);
    let location = "";
    let cookies: string[] = [];
    const requests = await stack.databaseRequests(async () => {
      const response = await one.fetch(callback);
      expect([response.status, response.headers.get("cache-control")]).toEqual([302, "no-store"]);
      location = response.headers.get("location") ?? "";
      cookies = response.headers.getSetCookie();
    });
    expect([requests, await accounts()]).toEqual([0, before]);
    const [address, entry, mark] = /^([^#]*)#(.*)\.([\w-]{43})$/.exec(location)?.slice(1) ?? [];
    expect([address, entry]).toEqual([`${ORIGIN}/?sign_in=not_listed&provider=${provider}`, entryOf(person.subject)]);
    // The page compares the mark of the address with the one of this cookie, so a prepared link shows no entry.
    expect(cookies.sort()).toEqual([
      "__Host-aidar_login=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
      `__Host-aidar_refused=${mark}; Path=/; Max-Age=300; Secure; SameSite=Lax`,
    ]);
  });

  it("is told nothing to copy when no entry can name it", async () => {
    const one = new Browser(stack.worker);
    const response = await one.fetch(await one.leaveFor(stack, "google", { subject: "a:b" }));
    expect(response.headers.get("location")).toBe(`${ORIGIN}/?sign_in=not_listed&provider=google`);
    expect(one.cookies.size).toBe(0);
  });

  it("keeps the session that the browser holds", async () => {
    const one = new Browser(stack.worker);
    await one.signIn(stack);
    await one.fetch(await one.leaveFor(stack, "google", { subject: randomUUID() }));
    expect((await one.fetch("/api/v1/session")).status).toBe(200);
  });
});

describe("the list of a deployment", () => {
  it("lets an account of an organization in when its entry stands there", async () => {
    const person = { subject: "AbC_d-2", tenant: WORK };
    const one = new Browser(await stack.another({ ALLOWED_USERS: ` microsoft:${WORK}:${person.subject} ;no entry` }));
    await one.fetch(await one.leaveFor(stack, "microsoft", person));
    expect((await one.fetch("/api/v1/session")).status).toBe(200);
  });

  it("lets nobody in while it is missing", async () => {
    const one = new Browser(await stack.another({ ALLOWED_USERS: "" }));
    const response = await one.signIn(stack);
    expect(response.headers.get("location")).toContain("/?sign_in=not_listed&");
    expect(one.cookies.has("__Host-aidar_session")).toBe(false);
  });

  it("ends every way in at the next call when an entry is removed, and for nobody else", async () => {
    const [removed, stays] = [listedPerson(), listedPerson()];
    const [a, b] = [new Browser(stack.worker), new Browser(stack.worker)];
    await a.signIn(stack, "google", removed);
    await b.signIn(stack, "google", stays);
    const ai = new AiClient(stack.worker);
    const issued = (await (await ai.exchange(await ai.approvedCode(a))).json()) as Record<string, string>;
    const code = await ai.approvedCode(a);
    const shorter = await stack.another({ ALLOWED_USERS: `google:${stays.subject}` });

    const sessionAt = (worker: TestWorker, { cookies }: Browser) => {
      const one = new Browser(worker);
      for (const [name, value] of cookies) one.cookies.set(name, value);
      return one.fetch("/api/v1/session");
    };
    const toolsAt = (worker: TestWorker) => new AiClient(worker).mcp(issued.access_token);
    expect([(await sessionAt(shorter, a)).status, (await sessionAt(shorter, b)).status]).toEqual([401, 200]);
    expect((await toolsAt(shorter)).status).toBe(401);
    const there = new AiClient(shorter);
    Object.assign(there, { proof: ai.proof });
    for (const answer of [await there.exchange(code), await there.refresh(issued.refresh_token as string)])
      expect([answer.status, ((await answer.json()) as { error: string }).error]).toEqual([400, "invalid_grant"]);

    // Back on the list, everything that has not ended by itself works again.
    expect([(await sessionAt(stack.worker, a)).status, (await toolsAt(stack.worker)).status]).toEqual([200, 200]);
    expect((await ai.refresh(issued.refresh_token as string)).status).toBe(200);
  });
});

describe("the notice on the end of the client secret", () => {
  const [first, second] = [listedPerson(), listedPerson()];
  const ALLOWED_USERS = `google:${first.subject}\ngoogle:${second.subject}`;
  const read = async (expires: string, person = first) => {
    const one = new Browser(await stack.another({ ALLOWED_USERS, MICROSOFT_SECRET_EXPIRES: expires }));
    await one.fetch(await one.leaveFor(stack, "google", person, {}, "?zone=America/Toronto"));
    const response = await one.fetch("/api/v1/home");
    const { snapshot, data } = (await response.json()) as { snapshot: string; data: unknown };
    type Page = { sign_in_notice?: SignInNoticeData };
    const home = schemas.Home.parse(data) as Page & { counts: object };
    const list = await one.fetch(`/api/v1/attention?${new URLSearchParams({ snapshot, bucket: "overdue" })}`);
    const attention = schemas.Attention.parse(((await list.json()) as { data: unknown }).data) as Page & {
      total: number;
    };
    return { home, attention, etag: response.headers.get("etag") };
  };

  it("stands on both pages from 30 days before the day, counted in the zone of the person", async () => {
    const notice = { provider: "microsoft", days_left: 30, level: "attention" };
    const { home, attention } = await read("2027-03-13");
    expect([home.sign_in_notice, attention.sign_in_notice]).toEqual([notice, notice]);
    // It is no item and in no count.
    const without = await read("2099-12-31");
    for (const page of [without.home, without.attention]) expect(page).not.toHaveProperty("sign_in_notice");
    expect([home.counts, attention.total]).toEqual([without.home.counts, 0]);
  });
  it("stands on Home only before that, and changes the version of the page", async () => {
    const { home, attention, etag } = await read("2027-03-14");
    expect(home.sign_in_notice).toEqual({ provider: "microsoft", days_left: 31, level: "note" });
    expect(attention).not.toHaveProperty("sign_in_notice");
    expect(etag).not.toBe((await read("2027-03-15")).etag);
  });
  it("is shown when the date is not known, and never to another person", async () => {
    const unknown = { provider: "microsoft", days_left: null, level: "attention" };
    expect((await read("")).home.sign_in_notice).toEqual(unknown);
    const { home, attention } = await read("", second);
    for (const page of [home, attention]) expect(page).not.toHaveProperty("sign_in_notice");
  });
});
