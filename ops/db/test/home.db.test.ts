// W-02: the counts of one instant and exactly the records behind them (FX-HOME-0412, FX-MORNING-SEED, Data Design 05 and 09).
import { randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "./seed.ts";
import { type Places, seedHome0412 } from "./slice-seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const db = useDatabase("home");
const fixture = loadFixtures().get("FX-HOME-0412") as unknown as {
  clock: { as_of: string };
  expected: Expected;
  variants: { life_scope_without_health_scope: { expected: Expected & { agenda_ids: string[] } } };
};
type Expected = { counts: Record<string, number>; sets: Record<string, string[]>; top_three: string[] };
const AT = fixture.clock.as_of;
let a: Actor;
const id = (name: string) => idOf(a.tenant, name);

type Count = { value: number | null; verified: boolean; at_least?: boolean; gap_refs: string[] };
type Item = Record<string, unknown> & {
  record_id: string;
  rank: number;
  title: { text?: string; neutral_key?: string };
};
type Frame<Data> = {
  outcome?: string;
  as_of: string;
  snapshot: string;
  change_seq: number;
  valid_until: string;
  coverage: { complete: boolean; gaps: Record<string, unknown>[]; sources_verified: number; sources_total: number };
  data: Data;
  next_cursor: string | null;
};
type Home = {
  counts: Record<string, Count>;
  next_items: Item[];
  next_appointment: Record<string, unknown> | null;
  unfiled_urgent?: Record<string, unknown>[];
};
type List = { total: number; rows: Item[]; counted_in_attention: boolean; unfiled_urgent?: unknown[] };

const home = (who: Actor = a, now = AT) =>
  callApi<Frame<Home>>(db.app, ["user", who.session, "rest:getHome"], "api.home", {}, { now });
const list = (snapshot: string, bucket: string, cursor: string | null = null, now = AT, who: Actor = a) =>
  callApi<Frame<List>>(
    db.app,
    ["user", who.session, "rest:listAttention"],
    "api.list_attention",
    { snapshot, bucket, cursor },
    { now },
  );
const values = (frame: Frame<Home>) =>
  Object.fromEntries(Object.entries(frame.data.counts).map(([bucket, count]) => [bucket, count.value]));
const names = (rows: Item[]) => {
  const known = new Map(["A", "B", "C", "D", "E", "EV-1", "EV-2", "EV-3", "EV-4"].map((name) => [id(name), name]));
  return rows.map((row) => known.get(row.record_id));
};
/** Changes rows as the superuser, runs the work, and puts them back. */
async function having(change: [string, unknown[]][], work: () => Promise<void>, back: [string, unknown[]][]) {
  try {
    for (const [text, args] of change) await db.admin.query(text, args);
    await work();
  } finally {
    for (const [text, args] of back) await db.admin.query(text, args);
  }
}

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  const places: Places = { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor };
  await seedHome0412(db.admin, places);
  await keepSessions(db.admin);
});

describe("Home on 12 April", () => {
  it("counts what the fixture counts, and 5 distinct items from 7 memberships", async () => {
    const frame = await home();
    expect(values(frame)).toEqual(fixture.expected.counts);
    expect(Object.values(frame.data.counts).every((count) => count.verified)).toBe(true);
    expect(frame.coverage).toMatchObject({ complete: true, gaps: [], sources_verified: 6, sources_total: 6 });
    expect(new Date(frame.as_of)).toEqual(new Date(AT));
  });
  it("returns behind each count exactly the counted set", async () => {
    const { snapshot } = await home();
    for (const [bucket, members] of Object.entries(fixture.expected.sets)) {
      const { data } = await list(snapshot, bucket);
      expect(names(data.rows).sort(), bucket).toEqual(members);
      expect(data.total, bucket).toBe(members.length);
      expect(data.rows.map((row) => row.rank)).toEqual(members.map((_, index) => index + 1));
    }
    expect(names((await list(snapshot, "agenda_today")).data.rows)).toEqual(["EV-1", "EV-2", "EV-3", "EV-4"]);
  });
  it("orders by risk, deadline and waiting time, and names reason and next step", async () => {
    const { snapshot, data } = await home();
    expect(names((await list(snapshot, "needs_attention")).data.rows)).toEqual(["A", "B", "C", "E", "D"]);
    expect(names(data.next_items)).toEqual(fixture.expected.top_three);
    expect(data.next_items[0]).toMatchObject({
      status: "overdue",
      buckets: ["overdue", "waiting_on_others", "active_reminders"],
      service: "SVC-03",
      deadline: "2027-04-12T12:00:00+00:00",
      remind_on: "2027-04-12",
      reason: { key: "why.overdue_waiting", params: { party: "Issuing bank" } },
      next_action: { label_key: "action.check_response" },
      waiting_party: "Issuing bank",
    });
    expect(data.next_items[1]).toMatchObject({
      status: "due_today",
      deadline: "2027-04-12",
      reason: { key: "why.due_today_approval" },
      next_action: { label_key: "action.compare_and_decide" },
      evidence_count: 4,
    });
  });
  it("shows a health item as one neutral line", async () => {
    const { data } = await home();
    expect(data.next_items[2]).toMatchObject({
      title: { neutral_key: "title.health_follow_up" },
      waiting_party: null,
      next_action: { label_key: "action.open_in_health" },
    });
    expect(JSON.stringify(data)).not.toMatch(/clinic/i);
  });
  it("names the next appointment of the day and says until when the answer holds", async () => {
    const frame = await home();
    expect(frame.data.next_appointment).toMatchObject({
      record_id: id("EV-2"),
      starts_at: "2027-04-12T15:30:00+00:00",
      title: { neutral_key: "title.health_appointment" },
      conflict: null,
    });
    // The hourly check of 09:00 is expected before 10:00. Nothing else changes earlier by itself.
    expect(frame.valid_until).toBe("2027-04-12T14:00:00+00:00");
    expect((await home(a, "2027-04-12T07:50:00-04:00")).valid_until).toBe("2027-04-12T12:00:00.000001+00:00");
  });
  it("shows nothing of it to the other household", async () => {
    const frame = await home(db.seed.actors["U-B1"] as Actor);
    expect(frame.data.next_items).toEqual([]);
    expect(frame.data.counts.needs_attention?.value).toBe(0);
    expect(frame.data.counts.agenda_today).toEqual({ value: null, verified: false, gap_refs: ["none.calendar"] });
    const { snapshot } = await home();
    expect(await list(snapshot, "needs_attention", null, AT, db.seed.actors["U-B1"] as Actor)).toEqual({
      outcome: "stale_cursor",
    });
  });
});

describe("a caller without health access", () => {
  // The own person has a health right by itself, so the right is withdrawn for this case.
  it("sees no health row and no sign that one exists", async () => {
    const expected = fixture.variants.life_scope_without_health_scope.expected;
    const other = db.seed.actors["U-A2"] as Actor;
    await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: other.account, role: "owner" });
    const session = Buffer.from(randomUUID().replaceAll("-", "").repeat(2), "hex");
    await db.admin.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, '2030-01-01Z', '2030-01-01Z')`,
      [a.tenant, other.account, session],
    );
    const member = { ...other, tenant: a.tenant, session };
    const frame = await home(member);
    expect(values(frame)).toEqual(expected.counts);
    expect(names(frame.data.next_items)).toEqual(expected.top_three);
    expect(frame.data.next_appointment).toMatchObject({
      record_id: id("EV-3"),
      starts_at: "2027-04-12T18:00:00+00:00",
    });
    expect(frame.coverage).toMatchObject({ complete: true, gaps: [] });
    for (const [bucket, members] of Object.entries(expected.sets)) {
      const { data } = await list(frame.snapshot, bucket, null, AT, member);
      expect(names(data.rows).sort(), bucket).toEqual(members);
    }
    expect(JSON.stringify(frame)).not.toMatch(/health/);
  });
});

describe("the state of the sources", () => {
  const mail = () => id("SRC-A-OUTLOOK");
  const setState = (state: string): [string, unknown[]] => [
    "update source.connection set state = $2, state_since = '2027-04-12T10:00:00Z' where connection_id = $1",
    [mail(), state],
  ];
  it.each(["disconnected", "expired", "paused"])(
    "shows unknown and never 0 when a mail source is %s",
    async (state) => {
      await having([setState(state)], async () => {
        const { data, coverage } = await home();
        expect(data.counts.processing_failures).toEqual({ value: null, verified: false, gap_refs: [mail()] });
        expect(data.counts.needs_attention).toEqual({ value: 5, verified: false, at_least: true, gap_refs: [mail()] });
        expect(data.counts.overdue).toEqual({ value: 1, verified: true, gap_refs: [] });
        expect(coverage.complete).toBe(false);
        expect(coverage.gaps).toEqual([
          expect.objectContaining({
            ref: mail(),
            source_alias: "Outlook • Personal",
            state,
            unverified_since: "2027-04-12T10:00:00+00:00",
          }),
        ]);
      }, [setState("active")]);
    },
  );
  it("tests every folder class of a source against the last slot whose grace has ended", async () => {
    // Verified through 08:30. The slot of 09:00 has its grace until 10:00.
    expect((await home(a, "2027-04-12T09:59:00-04:00")).coverage.complete).toBe(true);
    const late = await home(a, "2027-04-12T10:00:00-04:00");
    expect(late.coverage.gaps.map((gap) => gap.state)).toEqual(Array(late.coverage.gaps.length).fill("delayed"));
    // Not the event-driven mail source, and not the drives that are read once a day.
    expect(late.coverage.gaps.map((gap) => gap.source_alias)).toEqual([
      "Google Drive • Household",
      "Google Drive • Intake",
      "Outlook calendar • Personal primary",
      "Outlook • Personal",
    ]);
    expect(late.data.counts.agenda_today).toMatchObject({ value: 4, at_least: true });
  });
  it("ignores a folder class that is read on request, and takes one failed class for the whole source", async () => {
    const junk = "where connection_id = $1 and folder_class = 'junk'";
    await having(
      [[`update source.coverage set last_outcome = 'failed' ${junk}`, [mail()]]],
      async () => expect((await home()).coverage.gaps).toHaveLength(1),
      [[`update source.coverage set last_outcome = 'completed' ${junk}`, [mail()]]],
    );
    await having(
      [[`update source.coverage set last_outcome = 'failed' ${junk}`, [id("SRC-A-GMAIL")]]],
      async () => expect((await home()).coverage.complete).toBe(true),
      [[`update source.coverage set last_outcome = null ${junk}`, [id("SRC-A-GMAIL")]]],
    );
  });
  it("judges the mail and the calendar of one source apart, and the whole only when both were read", async () => {
    const row = "connection_id = $1 and folder_class = 'calendar'";
    await put(db.admin, "source.coverage", {
      ...{ tenant_id: a.tenant, connection_id: mail(), folder_class: "calendar", mode: "slot" },
      ...{ slot_times: ["08:00"], slots_from: "2027-01-04T09:00:00-05:00" },
    });
    const unread = await home();
    expect(unread.data.counts).toMatchObject({
      processing_failures: { verified: true, gap_refs: [] },
      needs_attention: { value: 5, verified: true, gap_refs: [] },
      agenda_today: { value: 4, verified: false, at_least: true, gap_refs: [mail()] },
    });
    expect(unread.data.next_appointment?.verified_at).toBeNull();
    expect(unread.coverage).toMatchObject({ complete: false, sources_total: 6, sources_verified: 5 });
    expect(unread.coverage.gaps).toEqual([
      {
        ...{ ref: mail(), source_alias: "Outlook • Personal", state: "never_checked", unverified_since: null },
        affects: ["agenda_today", "next_appointment"],
      },
    ]);
    await db.admin.query(
      `update source.coverage set verified_through = '2027-04-12T08:10:00-04:00', last_outcome = 'completed', near_until = '2027-05-12' where ${row}`,
      [mail()],
    );
    const whole = await home();
    expect(whole.coverage.complete).toBe(true);
    expect(whole.data.next_appointment?.verified_at).toBe("2027-04-12T12:10:00+00:00"); // the earlier of the two
    const junk = "where connection_id = $1 and folder_class = 'junk'";
    await having([[`update source.coverage set last_outcome = 'failed' ${junk}`, [mail()]]], async () => {
      const { data, coverage } = await home();
      expect(data.counts.agenda_today).toMatchObject({ value: 4, verified: true, gap_refs: [] });
      expect(data.counts.processing_failures).toEqual({ value: null, verified: false, gap_refs: [mail()] });
      expect(coverage.gaps[0]).toMatchObject({ affects: ["processing_failures", "needs_attention", "mail"] });
    }, [[`update source.coverage set last_outcome = 'completed' ${junk}`, [mail()]]]);
    await db.admin.query(`delete from source.coverage where ${row}`, [mail()]);
  });
  it("never calls the coverage of a workspace without any source complete", async () => {
    const frame = await home(db.seed.actors["U-A2"] as Actor);
    expect(frame.coverage).toMatchObject({ complete: false, sources_total: 0 });
    expect(frame.data.counts.processing_failures).toEqual({ value: null, verified: false, gap_refs: ["none.mail"] });
    expect(frame.data.counts.overdue).toEqual({ value: 0, verified: true, gap_refs: [] });
  });
});

describe("a snapshot", () => {
  it("holds for its own bucket, change number and day only", async () => {
    const { snapshot } = await home();
    const later = "2027-04-12T09:20:00-04:00";
    // The due time of nothing has passed for the snapshot, although the clock went on.
    expect(names((await list(snapshot, "due_today", null, later)).data.rows)).toEqual(["B", "C"]);
    expect((await list(snapshot, "due_today", null, later)).as_of).toBe((await home()).as_of);
    for (const [ref, now] of [
      [snapshot, "2027-04-13T08:36:00-04:00"],
      [snapshot, "2027-04-12T08:34:00-04:00"],
      ["opaque", AT],
      [snapshot.replace(/\.\d+\./, ".99."), AT],
    ] as const)
      expect(await list(ref, "due_today", null, now), ref).toEqual({ outcome: "stale_cursor" });
    await db.admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", [a.tenant]);
    expect(await list(snapshot, "due_today")).toEqual({ outcome: "stale_cursor" });
  });
  it("pages without a gap or a repetition, and refuses a cursor of another list", async () => {
    const extra = Array.from({ length: 60 }, (_, index) => id(`undated/${index}`));
    for (const obligation_id of extra)
      await put(db.admin, "life.obligation", {
        ...{ tenant_id: a.tenant, obligation_id, domain: "personal", kind: "follow_up", title: "Undated item" },
        state: "open",
      });
    const { snapshot, data } = await home();
    expect(data.counts.needs_attention?.value).toBe(5);
    const first = await list(snapshot, "open_undated");
    expect([first.data.total, first.data.rows.length, first.data.counted_in_attention]).toEqual([60, 50, false]);
    const second = await list(snapshot, "open_undated", first.next_cursor);
    expect([second.data.rows.length, second.next_cursor]).toEqual([10, null]);
    expect(new Set([...first.data.rows, ...second.data.rows].map((row) => row.record_id)).size).toBe(60);
    expect(second.data.rows[0]?.rank).toBe(51);
    expect(await list(snapshot, "due_today", first.next_cursor)).toEqual({ outcome: "stale_cursor" });
    expect(await list(snapshot, "open_undated", "nonsense")).toEqual({ outcome: "stale_cursor" });
    await db.admin.query("delete from life.obligation where obligation_id = any ($1)", [extra]);
  });
});

describe("what enters and leaves a bucket", () => {
  it("counts a deferred reminder from its day on only", async () => {
    const at = "2027-04-12T09:00:00-04:00";
    await having([
      [
        "update life.reminder set remind_at = null, remind_on = '2027-04-13' where reminder_id = $1",
        [id("reminder/A")],
      ],
    ], async () => {
      expect(values(await home(a, at)).active_reminders).toBe(2);
      expect(values(await home(a, "2027-04-13T00:00:00-04:00")).active_reminders).toBe(3);
    }, [["update life.reminder set remind_at = $2, remind_on = null where reminder_id = $1", [id("reminder/A"), at]]]);
  });
  it("drops an expired proposal, a cancelled event and a closed item", async () => {
    await having(
      [
        ["update life.proposal set expires_at = $2 where proposal_id = $1", [id("E"), AT]],
        ["update life.event set state = 'cancelled' where event_id = $1", [id("EV-4")]],
        ["update life.obligation set state = 'done' where obligation_id = $1", [id("A")]],
      ],
      async () =>
        expect(values(await home())).toMatchObject({
          ...{ needs_attention: 3, overdue: 0, approval_needed: 1, pending_writeback: 0 },
          ...{ active_reminders: 2, agenda_today: 3 },
        }),
      [
        ["update life.proposal set expires_at = null where proposal_id = $1", [id("E")]],
        ["update life.event set state = 'confirmed' where event_id = $1", [id("EV-4")]],
        ["update life.obligation set state = 'waiting' where obligation_id = $1", [id("A")]],
      ],
    );
  });
  it("gives the time of the calendar only while every calendar source is verified", async () => {
    const verified = async (now = AT) => (await home(a, now)).data.next_appointment?.verified_at;
    expect(await verified()).toBe("2027-04-12T12:30:00+00:00");
    // The checks of 09:00 and 10:00 are overdue. What the calendar held at 08:30 says nothing about now.
    expect(await verified("2027-04-12T11:05:00-04:00")).toBeNull();
    const calendar = { tenant_id: a.tenant, connection_id: id("SRC-A-CAL2"), kind: "calendar", provider: "google" };
    await put(db.admin, "source.connection", {
      ...{ ...calendar, account_alias: "Second calendar", owner_account_id: a.account, state: "active" },
      state_since: "2027-01-04T09:00:00-05:00",
    });
    expect(await verified()).toBeNull(); // the second calendar was never read
    await db.admin.query("update source.connection set state = 'removed' where connection_id = $1", [id("SRC-A-CAL2")]);
    expect(await verified()).toBe("2027-04-12T12:30:00+00:00");
  });
  it("names the appointment that overlaps the next one, with the part that overlaps", async () => {
    const at = (event: string, start: string, end: string): [string, unknown[]] => [
      "update life.event_version set starts_at = $2, ends_at = $3 where event_id = $1",
      [id(event), `2027-04-12T${start}-04:00`, `2027-04-12T${end}-04:00`],
    ];
    await having(
      [at("EV-2", "11:30:00", "12:30:00"), at("EV-3", "12:15:00", "13:00:00")],
      async () =>
        expect((await home()).data.next_appointment?.conflict).toEqual({
          ...{ record_id: id("EV-3"), title: { text: expect.any(String) }, overlap_minutes: 15 },
          ...{ starts_at: "2027-04-12T16:15:00+00:00", ends_at: "2027-04-12T16:30:00+00:00" },
        }),
      [
        [
          "update life.event_version set starts_at = '2027-04-12T11:30-04', ends_at = null where event_id = $1",
          [id("EV-2")],
        ],
        [
          "update life.event_version set starts_at = '2027-04-12T14:00-04', ends_at = null where event_id = $1",
          [id("EV-3")],
        ],
      ],
    );
  });
  it("counts a processing failure once, a refused write never, and puts an urgent line before every row", async () => {
    const line = (kind: string, more: Record<string, unknown> = {}) =>
      put(db.admin, "ops.exception", {
        ...{ tenant_id: a.tenant, exception_id: id(`x/${kind}`), kind, object_kind: "message" },
        ...more,
      });
    await line("failed_read");
    await line("refused_write");
    const notice = { connection_id: id("SRC-A-GMAIL"), source_ref: "DOC-NOTICE", source_revision: "1" };
    const evidence_id = id("evidence/DOC-NOTICE/1");
    await line("marked_urgent_unplaced", { ...notice, evidence_id, owner_account_id: a.account });
    const { snapshot, data } = await home();
    expect(data.counts.processing_failures?.value).toBe(2);
    expect(data.counts.needs_attention?.value).toBe(7);
    expect(data.unfiled_urgent).toEqual([
      expect.objectContaining({
        ...{ exception_id: id("x/marked_urgent_unplaced"), row_version: 1, text_key: "unfiled.marked_urgent" },
        ...{ source_alias: "Gmail • Personal", evidence: evidence_id, counted_as: "processing_failure" },
      }),
    ]);
    const failures = (await list(snapshot, "processing_failures")).data;
    expect([failures.total, failures.rows.length, failures.unfiled_urgent?.length]).toEqual([2, 1, 1]);
    expect(failures.rows[0]).toMatchObject({ title: { neutral_key: "title.processing_failure" }, status: "failed" });
    expect((await list(snapshot, "due_today")).data).not.toHaveProperty("unfiled_urgent");
    await db.admin.query("delete from ops.exception where tenant_id = $1", [a.tenant]);
  });
});
