// W-02 over HTTP: the counts and the lists behind them, one record, its original, one examination and the two writes
// (FX-HOME-0412, FX-RENEWAL, FX-EXAM, AT-02). Every body is compared with the published contract.
import { randomUUID } from "node:crypto";
import { MESSAGES, messageKeys, readBody, type SchemaName, schemas, writeBody } from "@aidar/contracts";
import { idOf, put, seedExaminations, seedHome0412 } from "@aidar/db/testing";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { reconnect } from "../../../ops/db/test/slice-seed.ts";
import { Browser, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_slice");
const home = loadFixtures().get("FX-HOME-0412") as unknown as {
  clock: { as_of: string };
  expected: { counts: Record<string, number>; sets: Record<string, string[]> };
};
let a: Browser;
let b: Browser;
let tenant: string;
let self: string;
const id = (name: string) => idOf(tenant, name);

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Body = any;
const keys = new Set<string>();
/** Every localization key in a body, wherever it stands. */
function collect(value: unknown): void {
  if (
    typeof value === "string" &&
    /^(title|why|action|fact|event|item|proposal|claim|knowledge|next|scope|unfiled)\.[a-z_]+$/.test(value)
  )
    keys.add(value);
  else if (value && typeof value === "object") for (const inner of Object.values(value)) collect(inner);
}
async function read(name: SchemaName, path: string, browser = a): Promise<Body> {
  const response = await browser.fetch(path);
  const body: Body = await response.json();
  expect([response.status, readBody(name).safeParse(body).error]).toEqual([200, undefined]);
  collect(body);
  return body;
}
async function refused(browser: Browser, path: string, init?: Parameters<Browser["fetch"]>[1]) {
  const response = await browser.fetch(path, init);
  const body: Body = await response.json();
  expect(schemas.ErrorResult.safeParse(body).error).toBeUndefined();
  return { status: response.status, code: body.code as string, body };
}
const event = (request_key: string, change: Record<string, unknown> = {}) => ({
  schema: "aidar.event.v1",
  request_key,
  source: { binding: id("SRC-A-GMAIL"), message_ref: `m-${request_key}`, revision: "1" },
  event: {
    ...{ kind: "policy_renewal", instance_ref: "policy-new", term_end: "2027-09-01", state: "proposed" },
    ...{ quote: { amount: "100.00", currency: "CAD" }, ...change },
  },
});
async function submit(body: ReturnType<typeof event>, browser = a): Promise<{ status: number; body: Body }> {
  const response = await browser.post("/api/v1/events", body, { "idempotency-key": body.request_key });
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  await pinClock(stack, home.clock.as_of);
  a = new Browser(stack.worker);
  b = new Browser(stack.worker);
  await a.signIn(stack);
  await b.signIn(stack);
  const place = await placeOf(a);
  ({ tenant, self } = place);
  await seedHome0412(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) });
  await seedExaminations(stack.admin, place, ["EX-A0", "EX-A1"]);
});

describe("GET /home and /attention", () => {
  it("shows 5 from 7 memberships, and behind every count the counted set", async () => {
    const body = await read("Home", "/api/v1/home");
    const { counts } = body.data;
    expect(Object.fromEntries(Object.entries<Body>(counts).map(([name, count]) => [name, count.value]))).toEqual(
      home.expected.counts,
    );
    for (const [bucket, count] of Object.entries<Body>(counts)) {
      const list = await read("Attention", `/api/v1/attention?snapshot=${body.snapshot}&bucket=${bucket}`);
      expect([bucket, list.data.total, list.data.rows.length]).toEqual([bucket, count.value, count.value]);
      expect(list.snapshot).toBe(body.snapshot);
      const members = home.expected.sets[bucket];
      if (members) expect(list.data.rows.map((r: Body) => r.record_id).sort()).toEqual(members.map(id).sort());
    }
    expect(
      (await read("Attention", `/api/v1/attention?snapshot=${body.snapshot}&bucket=open_undated`)).data.total,
    ).toBe(0);
  });
  it("answers an unchanged Home with 304 and no body", async () => {
    const first = await a.fetch("/api/v1/home");
    const etag = first.headers.get("etag") as string;
    expect(etag).toMatch(/^"[\w-]+"$/);
    const again = await a.fetch("/api/v1/home", { headers: { "if-none-match": `"other", W/${etag}` } });
    expect([again.status, await again.text(), again.headers.get("etag")]).toEqual([304, "", etag]);
    expect(again.headers.get("cache-control")).toBe("no-store");
    expect((await b.fetch("/api/v1/home", { headers: { "if-none-match": etag } })).status).toBe(200);
  });
  it("answers in full when the day changes, although no record did", async () => {
    const etag = (await a.fetch("/api/v1/home")).headers.get("etag") as string;
    const again = () => a.fetch("/api/v1/home", { headers: { "if-none-match": etag } });
    /** A connection keeps the clock that it started with, so the idle ones are ended. */
    const move = async (at: string) => {
      await pinClock(stack, at);
      await stack.admin.query(
        "select pg_terminate_backend(pid) from pg_stat_activity where usename = 'aidar_app' and datname = current_database()",
      );
    };
    try {
      await move("2027-04-13T08:30:00-04:00");
      const body = await vi.waitFor(async () => {
        const next = await again();
        expect([next.status, next.headers.get("etag") === etag]).toEqual([200, false]);
        return (await next.json()) as Body;
      });
      expect(body.data.counts.overdue.value).toBeGreaterThan(home.expected.counts.overdue as number);
    } finally {
      await move(home.clock.as_of);
    }
    await vi.waitFor(async () => expect((await again()).status).toBe(304));
  });
  it("validates the query before the database", async () => {
    const requests = await stack.databaseRequests(async () => {
      for (const [query, issue] of [
        ["bucket=overdue", { path: ["snapshot"], reason: "issue.missing" }],
        ["snapshot=x&bucket=everything", { path: ["bucket"], reason: "issue.not_allowed" }],
        ["snapshot=x&bucket=overdue&bucket=due_today", { path: ["bucket"], reason: "issue.not_allowed" }],
        ["snapshot=x&bucket=overdue&tenant=t", { path: ["tenant"], reason: "issue.unknown_property" }],
      ] as const)
        expect((await refused(a, `/api/v1/attention?${query}`)).body).toMatchObject({
          code: "INVALID",
          issues: [issue],
        });
    });
    expect(requests).toBe(0);
    expect(await refused(a, "/api/v1/attention?snapshot=old&bucket=overdue")).toMatchObject({
      status: 409,
      code: "STALE_CURSOR",
    });
  });
});

describe("one record", () => {
  it("comes with its version as ETag", async () => {
    const path = `/api/v1/events/${id("EVT-RENEWAL-2027")}`;
    const body = await read("EventDetail", path);
    expect(body.data.comparison[0]).toMatchObject({ difference: { amount: "80.00", percent: "5.8" } });
    expect((await a.fetch(path)).headers.get("etag")).toBe('"5"');
    // Its version says nothing about a deadline that passed or a source that was lost, so it is always read again.
    expect((await a.fetch(path, { headers: { "if-none-match": '"5"' } })).status).toBe(200);
    for (const name of ["A", "B", "C", "E", "EV-2", "EV-3"]) await read("EventDetail", `/api/v1/events/${id(name)}`);
  });
  it("leads to the page of the provider and never shows the address in a body", async () => {
    const response = await a.fetch(`/api/v1/evidence/${id("evidence/DOC-QUOTE/2")}/open`);
    expect([response.status, await response.text()]).toEqual([302, ""]);
    expect(response.headers.get("location")).toBe("https://drive.google.com/open?id=DOC-QUOTE");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    for (const name of ["DOC-NOTICE/1", "DOC-POLICY-PRIOR/1"]) {
      const { status, headers } = await a.fetch(`/api/v1/evidence/${id(`evidence/${name}`)}/open`);
      expect([status, new URL(headers.get("location") as string).protocol]).toEqual([302, "https:"]);
    }
  });
  it.each([
    [
      "disconnected",
      503,
      "source.connection set state = 'disconnected'",
      "state = 'active'",
      "connection_id",
      "SRC-A-GD1",
    ],
    ["moved", 503, "source.drive_item set removed_at = now()", "removed_at = null", "drive_item_id", "DOC-QUOTE"],
    [
      ...["no_permission", 403, "source.evidence set availability = 'revoked'", "availability = 'available'"],
      ...["evidence_id", "evidence/DOC-QUOTE/2"],
    ],
  ] as [string, number, string, string, string, string][])("says that an original is %s", async (...row) => {
    const [reason, status, change, back, column, name] = row;
    await stack.admin.query(`update ${change} where ${column} = $1`, [id(name)]);
    const response = await a.fetch(`/api/v1/evidence/${id("evidence/DOC-QUOTE/2")}/open`);
    const body: Body = await response.json();
    await stack.admin.query(`update ${change.split(" set ")[0]} set ${back} where ${column} = $1`, [id(name)]);
    if (reason === "disconnected") await reconnect(stack.admin, id(name));
    expect(schemas.OpenOriginalFailure.safeParse(body).error).toBeUndefined();
    expect([response.status, body.reason, body.message_key]).toEqual([status, reason, `original.${reason}`]);
  });
  it("shows the rows of an examination", async () => {
    const path = `/api/v1/health/${self}/examinations/${id("EX-A1")}`;
    const body = await read("Examination", path);
    expect([body.data.total_rows, body.data.report.revision]).toEqual([9, 3]);
    expect(await refused(a, `${path}?cursor=old`)).toMatchObject({ status: 409, code: "STALE_CURSOR" });
  });
});

describe("POST /events", () => {
  it("stores once, replays the receipt and refuses other content under the key", async () => {
    const key = randomUUID();
    const first = await submit(event(key));
    expect(writeBody("EventReceipt").safeParse(first.body).error).toBeUndefined();
    expect([first.status, first.body.code, first.body.data.disposition]).toEqual([201, "COMMITTED", "created"]);
    const again = await submit(event(key));
    expect(again).toEqual({ status: 200, body: { ...first.body, code: "REPLAY" } });
    const detail = await read("EventDetail", first.body.readback.href);
    expect(detail.data).toMatchObject({ row_version: 1, receipt_id: first.body.data.receipt_id });
    expect(await submit(event(key, { state: "awaiting_decision" }))).toMatchObject({
      status: 409,
      body: { code: "CONFLICT_KEY" },
    });
  });
  it("creates one event from two first submissions at the same moment", async () => {
    const change = { instance_ref: "policy-race" };
    const results = await Promise.all([1, 2].map(() => submit(event(randomUUID(), change))));
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(new Set(results.map((r) => r.body.data.event_id)).size).toBe(1);
    const { rows } = await stack.admin.query("select 1 from life.event where instance_ref = 'policy-race'");
    expect(rows).toHaveLength(1);
  });
  it("says why a submission is held, and where it waits", async () => {
    const { rows } = await stack.admin.query(
      "update life.event set state = 'confirmed' where instance_ref = 'policy-race' returning event_id",
    );
    const href = `/api/v1/events/${rows[0].event_id}`;
    const held = await submit(event(randomUUID(), { instance_ref: "policy-race" }));
    expect(writeBody("EventReceipt").safeParse(held.body).error).toBeUndefined();
    expect(held).toMatchObject({ status: 202, body: { code: "HELD", readback: { href } } });
    expect(held.body.data).toMatchObject({ reason: "decided", resend: null });
  });
  it("needs one key, a source of the caller and an active one", async () => {
    const body = event(randomUUID());
    const other = await a.post("/api/v1/events", body, { "idempotency-key": randomUUID() });
    expect([other.status, await other.json()]).toMatchObject([422, { issues: [{ path: ["request_key"] }] }]);
    expect(await submit(event(randomUUID()), b)).toMatchObject({ status: 404, body: { code: "NOT_FOUND" } });
    await stack.admin.query("update source.connection set state = 'paused' where connection_id = $1", [
      id("SRC-A-GMAIL"),
    ]);
    const denied = await submit(event(randomUUID()));
    await stack.admin.query("update source.connection set state = 'active' where connection_id = $1", [
      id("SRC-A-GMAIL"),
    ]);
    expect(denied).toMatchObject({ status: 403, body: { code: "DENIED" } });
    const calendar = event(randomUUID());
    calendar.source.binding = id("SRC-A-CAL");
    expect(await submit(calendar)).toMatchObject({ status: 422, body: { issues: [{ path: ["source", "binding"] }] } });
  });
});

describe("POST /events/{id}/waiting-amounts", () => {
  const NAME = "policy-waits";
  const quote = (amount: string, received_at?: string) => {
    const body = event(randomUUID(), { instance_ref: NAME, quote: { amount, currency: "CAD" } });
    return { ...body, source: { ...body.source, message_ref: randomUUID(), ...(received_at && { received_at }) } };
  };
  it("takes the answer of a person once, and shows what stands to one who comes late", async () => {
    await submit(quote("100.00", "2027-04-10T08:00:00-04:00"));
    const held = await submit(quote("110.00"));
    expect(held.body.data).toMatchObject({ reason: "order_unknown", resend: "with_received_at" });
    const page = held.body.readback.href;
    const before = await read("EventDetail", page);
    const [waiting] = before.data.comparison[0].waiting;
    expect(waiting).toMatchObject({ amount: "110.00", reason: "order_unknown", choices: ["use", "keep"] });

    const path = `${page}/waiting-amounts`;
    const body = { evidence: waiting.evidence, answer: "use", expected_version: before.data.row_version };
    const key = { "idempotency-key": randomUUID() };
    const response = await a.post(path, body, key);
    const answer: Body = await response.json();
    expect(writeBody("AmountReceipt").safeParse(answer).error).toBeUndefined();
    expect([response.status, answer.data.disposition, answer.readback.href]).toEqual([201, "used", page]);
    expect(await (await a.post(path, body, key)).json()).toEqual({ ...answer, code: "REPLAY" });
    const { data } = await read("EventDetail", page);
    expect(data.comparison[0]).toMatchObject({
      waiting: [],
      lines: expect.arrayContaining([expect.objectContaining({ amount: "110.00", current: true })]),
    });
    expect(await refused(a, path, { method: "POST", body })).toMatchObject({
      status: 412,
      body: {
        code: "STALE_VERSION",
        current: { row_version: 2, fields: { amounts: [{ amount: "110.00", currency: "CAD", state: "current" }] } },
      },
    });
    const again = { ...body, expected_version: 2 };
    expect(await refused(a, path, { method: "POST", body: again })).toMatchObject({
      ...{ status: 422, body: { issues: [{ path: ["evidence"], reason: "issue.not_waiting" }] } },
    });
    expect(await refused(b, path, { method: "POST", body })).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });
});

describe("GET /daily-log and PATCH /settings", () => {
  const settings = (body: object, browser = a, key: string = randomUUID()) =>
    browser.fetch("/api/v1/settings", { method: "PATCH", body, headers: { "idempotency-key": key } });
  it("shows the day page by page, with the entry of a message that was just recorded", async () => {
    const sent = await submit(event(randomUUID(), { instance_ref: "policy-logged" }));
    const day = await read("DailyLog", "/api/v1/daily-log");
    const entry = day.data.entries.find((e: Body) => e.record_id === sent.body.data.event_id);
    expect(entry).toMatchObject({ actor: "user", self: true, change: { key: "event.created" } });
    expect(day.data).toMatchObject({ date: "2027-04-12", later: null });
    expect(day.data.outcomes).toHaveLength(6);
    const other = await read("DailyLog", "/api/v1/daily-log?date=2027-04-11&kind=decision");
    expect(other.data).toMatchObject({ date: "2027-04-11", entries: [], outcomes: null, later: "2027-04-12" });
    expect((await read("DailyLog", "/api/v1/daily-log", b)).data).toMatchObject({ total: 0, entries: [] });
  });
  it("refuses a wrong day, a wrong kind and a cursor of another list", async () => {
    for (const [query, issue] of [
      ["date=2027-02-30", { path: ["date"], reason: "issue.bad_format" }],
      ["kind=mail", { path: ["kind"], reason: "issue.not_allowed" }],
    ] as const)
      expect((await refused(a, `/api/v1/daily-log?${query}`)).body).toMatchObject({ code: "INVALID", issues: [issue] });
    expect(await refused(a, "/api/v1/daily-log?cursor=x")).toMatchObject({ status: 409, code: "STALE_CURSOR" });
  });
  it("moves the last visit to the Home that was shown, and lists what changed since then", async () => {
    const shown = await read("Home", "/api/v1/home?device_class=phone");
    expect(shown.data.changes).toEqual({ last_visit_at: null, since_last_visit: { total: 0, rows: [] } });
    expect(shown.data.log_summary.date).toBe("2027-04-12");
    const body = { device_class: "phone", last_seen: shown.snapshot };
    const key = randomUUID();
    const response = await settings(body, a, key);
    const answer: Body = await response.json();
    expect(writeBody("SettingsReceipt").safeParse(answer).error).toBeUndefined();
    expect([response.status, answer.readback.href]).toEqual([201, "/api/v1/home"]);
    expect(await (await settings(body, a, key)).json()).toEqual({ ...answer, code: "REPLAY" });
    const { changes } = (await read("Home", "/api/v1/home?device_class=phone")).data;
    expect(Date.parse(changes.last_visit_at)).toBe(Date.parse(shown.as_of));
    expect((await read("Home", "/api/v1/home?device_class=desktop")).data.changes.last_visit_at).toBeNull();
    expect((await read("DailyLog", "/api/v1/daily-log")).data.counts).toEqual([
      { at: expect.any(String), counts: shown.data.counts, coverage_complete: shown.coverage.complete },
    ]);
    const wrong = await refused(a, "/api/v1/settings", { method: "PATCH", body: { ...body, last_seen: "x" } });
    expect(wrong).toMatchObject({ status: 422, body: { issues: [{ path: ["last_seen"] }] } });
  });
});

describe("GET /activity", () => {
  it("shows each of the four groups, and only to the person of the workspace", async () => {
    const exception = randomUUID();
    await put(stack.admin, "ops.exception", {
      ...{ tenant_id: tenant, exception_id: exception, kind: "failed_read", object_kind: "message" },
    });
    const sent = await submit(event(randomUUID(), { instance_ref: "policy-in-activity" }));
    const groups: Record<string, Body> = {};
    for (const group of ["runs", "exceptions", "receipts", "audit"]) {
      const shown = await read("Activity", `/api/v1/activity?group=${group}`);
      expect(shown.data.group).toBe(group);
      groups[group] = shown.data;
    }
    const ids = groups.exceptions?.rows.map((one: Body) => one.id);
    expect(ids).toContain(exception);
    // The clock stands still here, so the receipts of this file have one time and their order says nothing.
    const receipt = groups.receipts?.rows.find((one: Body) => one.id === sent.body.data.receipt_id);
    expect(receipt).toMatchObject({ operation: "submit_event" });
    const other = await read("Activity", "/api/v1/activity?group=exceptions", b);
    expect(other.data.rows.map((one: Body) => one.id)).not.toContain(exception);
  });
  it("refuses a missing or unknown group, a wrong day and a cursor of another list", async () => {
    for (const query of ["", "?group=mail", "?group=runs&until=2027-02-30"])
      expect(await refused(a, `/api/v1/activity${query}`)).toMatchObject({ status: 422, code: "INVALID" });
    const stale = await refused(a, "/api/v1/activity?group=runs&cursor=x");
    expect(stale).toMatchObject({ status: 409, code: "STALE_CURSOR" });
  });
});

describe("POST /exceptions/{id}/closure", () => {
  it("closes a line, names what stands there to a late caller, and takes another reason from one who saw it", async () => {
    const exception = randomUUID();
    await put(stack.admin, "ops.exception", {
      ...{ tenant_id: tenant, exception_id: exception, kind: "failed_read", object_kind: "message" },
    });
    const path = `/api/v1/exceptions/${exception}/closure`;
    const body = { expected_version: 1, reason: "handled_elsewhere" };
    await read("Home", "/api/v1/home");
    const response = await a.post(path, body);
    const answer: Body = await response.json();
    expect(writeBody("ExceptionReceipt").safeParse(answer).error).toBeUndefined();
    expect([response.status, answer.data.disposition, answer.readback.href]).toEqual([201, "closed", "/api/v1/home"]);
    const late = await refused(a, path, { method: "POST", body });
    expect(late).toMatchObject({
      status: 412,
      code: "STALE_VERSION",
      body: { current: { row_version: 2, fields: { state: "resolved", reason: "handled_elsewhere", note: null } } },
    });
    const other = await a.post(path, { expected_version: 2, reason: "not_needed", note: "It was an advertisement" });
    expect([other.status, ((await other.json()) as Body).data.row_version]).toEqual([201, 3]);
    expect(await refused(b, path, { method: "POST", body })).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });
  it("refuses a line that has an answer of its own", async () => {
    const exception = randomUUID();
    await put(stack.admin, "ops.exception", {
      ...{ tenant_id: tenant, exception_id: exception, kind: "unknown_location", object_kind: "connection" },
    });
    const body = { expected_version: 1, reason: "not_needed" };
    expect(await refused(a, `/api/v1/exceptions/${exception}/closure`, { method: "POST", body })).toMatchObject({
      ...{ status: 422, code: "INVALID", body: { issues: [{ path: ["id"], reason: "issue.other_way" }] } },
    });
  });
});

describe("the other household", () => {
  it("gets NOT_FOUND for every identifier of the first, exactly as for an unknown one", async () => {
    const { rows } = await stack.admin.query(
      `select event_id as id from life.event where tenant_id = $1 union select obligation_id from life.obligation where tenant_id = $1
       union select proposal_id from life.proposal where tenant_id = $1 union select evidence_id from source.evidence where tenant_id = $1
       union select examination_id from health.examination where tenant_id = $1 union select connection_id from source.connection where tenant_id = $1`,
      [tenant],
    );
    const unknown = await refused(b, `/api/v1/events/${randomUUID()}`);
    for (const { id: record } of rows)
      for (const path of [
        ...[`/api/v1/events/${record}`, `/api/v1/evidence/${record}/open`],
        `/api/v1/health/${self}/examinations/${record}`,
      ])
        expect(await refused(b, path)).toEqual(unknown);
    expect(unknown).toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(rows.length).toBeGreaterThan(20);
    const body = await read("Home", "/api/v1/home", b);
    expect([body.data.next_items, body.data.next_appointment]).toEqual([[], null]);
  });
});

it("reaches the database once for each request (ARC-11)", async () => {
  const { snapshot } = await read("Home", "/api/v1/home");
  for (const path of [
    ...["/api/v1/home", "/api/v1/daily-log", `/api/v1/attention?snapshot=${snapshot}&bucket=needs_attention`],
    ...[`/api/v1/events/${id("B")}`, `/api/v1/evidence/${id("evidence/DOC-QUOTE/2")}/open`],
    `/api/v1/health/${self}/examinations/${id("EX-A1")}`,
  ])
    expect([path, await stack.databaseRequests(() => a.fetch(path))]).toEqual([path, 1]);
  expect(await stack.databaseRequests(() => submit(event(randomUUID())))).toBe(1);
  const closure = `/api/v1/exceptions/${randomUUID()}/closure`;
  expect(await stack.databaseRequests(() => a.post(closure, { expected_version: 1, reason: "not_needed" }))).toBe(1);
});

it("needs a session and the own interface", async () => {
  const stranger = new Browser(stack.worker);
  expect(await refused(stranger, "/api/v1/home")).toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
  const foreign = await a.post("/api/v1/events", event(randomUUID()), { origin: "https://other.test" });
  expect(foreign.status).toBe(403);
});

it("uses only keys that both languages have", () => {
  expect([...keys].filter((key) => !(messageKeys as string[]).includes(key))).toEqual([]);
  expect(keys.size).toBeGreaterThan(20);
  expect(Object.keys(MESSAGES)).toEqual(["en", "zh-CN"]);
});
