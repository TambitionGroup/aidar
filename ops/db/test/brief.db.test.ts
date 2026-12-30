// W-07: the brief before a meeting and the page of a project, computed from the records of FX-MEETING, FX-NORTHWIND,
// FX-WIKI and FX-MORNING-SEED. No text is stored for either, and no model is called.
import { createHash, randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { seedMorning } from "./day-seed.ts";
import { claimId, meeting, seedMeetings } from "./northwind-seed.ts";
import { type Actor, idOf } from "./seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const BEFORE = "2027-02-12T09:50:00-05:00";
const REVIEW = "2027-02-12T16:20:00-05:00";
const AFTER = "2027-02-13T12:00:00-05:00";
type Item = {
  kind: string;
  record_id: string | null;
  fact: { predicate: string; label_key: string } | null;
  text: string | null;
  state: string;
  since: string | null;
  party: string | null;
  due: string | null;
  review_on: string | null;
  sources: Source[];
};
type Source = {
  kind: string;
  evidence: string | null;
  source_alias: string | null;
  revision: number | null;
  at: string;
};
type Person = { entity_id: string; name: string; role: string; distinguishing_fact: string | null };
type Brief = {
  occurrence: {
    event_id: string;
    title: string;
    starts_at: string;
    project: { entity_id: string; name: string } | null;
  };
  prepared_at: string;
  last_meeting: { event_id: string; starts_at: string } | null;
  counts: Record<string, number>;
  items: Item[];
  people: Person[];
  coverage: {
    kind: string;
    source_alias: string;
    folder: string | null;
    state: string;
    first_readable_on: string | null;
    read_through: string | null;
    failure: string | null;
  }[];
  suggestions: {
    text: { key: string; params?: object };
    reason: { key: string; params?: object };
    record_id: string;
  }[];
};
type Statement = {
  predicate: string;
  label_key: string;
  value: { text: string };
  effective: { from: string | null; to: string | null; precision: string };
  known: { recorded_at: string; superseded_at: string | null };
  label: string;
  current: { text: string } | null;
  sources: Source[];
  decided_at: string | null;
  version_id: string;
};
type Page = {
  subject: { entity_id: string; kind: string; name: string; aliases: string[] };
  clocks_used: { effective_at: string; known_at: string };
  evidence_through: string | null;
  statements: Statement[];
  what_changed: {
    predicate: string;
    before: { text: string };
    after: { text: string };
    change: string;
    decided_at: string;
    effective_from: string;
  } | null;
  items: Item[];
  proposals: { proposal_id: string; title: string; state: string }[];
  upcoming: { event_id: string; starts_at: string } | null;
  people: Person[];
};
type Answer<Data> = { outcome?: string; data: Data; coverage: { complete: boolean } };

const db = useDatabase("brief");
const owner = () => db.seed.actors["U-A1"] as Actor;
const id = (name: string) => idOf(owner().tenant, name);
beforeAll(() => seedMorning(db.admin, { "WS-A": owner(), "WS-B": db.seed.actors["U-B1"] as Actor }));

const call = async <Out>(route: string, name: string, args: object, now: string, person = owner(), write = false) => {
  await keepSessions(db.admin);
  const mode = write ? "write" : "read";
  return callApi<Out>(db.app, ["user", person.session, `rest:${route}`], name, args, { now, mode });
};
const brief = (now = BEFORE, args: object = {}, person = owner()) =>
  call<Answer<Brief>>("prepareBrief", "api.meeting_brief", { event_id: id("EV-NW-0212"), ...args }, now, person);
const page = (now = AFTER, args: object = {}, person = owner()) =>
  call<Answer<Page>>("resolvePage", "api.resolve_page", { entity_id: id("ENT-NORTHWIND"), ...args }, now, person);
const of = (items: Item[], kind: string) => items.filter((i) => i.kind === kind);
const day = (at: string | null | undefined) => at?.slice(0, 10);
const accept = (body: object = {}, now = REVIEW) => {
  const args = {
    ...{ claim_id: claimId(owner(), "CLAIM-DAY", 2), expected_version: 1, disposition: "accept" },
    ...{ change_kind: "correction", expected_fact_version: id("NW-V1"), ...body },
  };
  const fingerprint = createHash("sha256").update(JSON.stringify(args)).digest("hex");
  const key = { request_key: randomUUID(), fingerprint };
  return call<{ outcome: string }>("reviewClaim", "api.review_claim", { ...args, ...key }, now, owner(), true);
};
/** Runs the work on changed rows and puts everything back. */
async function changed<Out>(statement: string, values: unknown[], work: () => Promise<Out>): Promise<Out> {
  const table = /^update (\S+)/.exec(statement)?.[1] as string;
  await db.admin.query(`create temp table if not exists kept as select * from ${table} where false`);
  await db.admin.query(`insert into kept select * from ${table}`);
  try {
    await db.admin.query(statement, values);
    return await work();
  } finally {
    const columns = await db.admin.query(
      `select string_agg(format('%1$I = k.%1$I', attname), ', ') as list,
         (select string_agg(format('t.%1$I = k.%1$I', a.attname), ' and ') from pg_index i
          join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
          where i.indrelid = $1::regclass and i.indisprimary) as key
       from pg_attribute where attrelid = $1::regclass and attnum > 0 and not attisdropped`,
      [table],
    );
    await db.admin.query("set session_replication_role = replica");
    await db.admin.query(`update ${table} t set ${columns.rows[0].list} from kept k where ${columns.rows[0].key}`);
    await db.admin.query("set session_replication_role = origin");
    await db.admin.query("drop table kept");
  }
}

describe("the brief for EV-NW-0212 at 09:50 (FX-MEETING, expected)", () => {
  it("names the last meeting and the project", async () => {
    const { data } = await brief();
    expect(data.last_meeting?.event_id).toBe(id("EV-NW-0205"));
    expect(day(data.last_meeting?.starts_at)).toBe("2027-02-05");
    expect(data.occurrence).toMatchObject({
      ...{ event_id: id("EV-NW-0212"), title: "Northwind weekly review" },
      project: { entity_id: id("ENT-NORTHWIND"), name: "Northwind" },
    });
    expect(new Date(data.prepared_at).toISOString()).toBe(new Date(BEFORE).toISOString());
  });
  it("lists the decision, the obligation, what is awaited, the question and the changed document", async () => {
    const { data } = await brief();
    expect(data.counts).toEqual({ decision: 1, obligation: 1, waiting: 1, question: 1, document: 1, people: 2 });
    const [decision] = of(data.items, "decision");
    // The day from which it holds, in the zone of the person, and not the day before.
    expect(decision).toMatchObject({ text: "Friday", state: "confirmed", since: "2027-02-01" });
    expect(decision?.fact).toEqual({
      ...{ entity_id: id("ENT-NORTHWIND"), predicate: "weekly_review_day", label_key: "fact.weekly_review_day" },
    });
    expect(decision?.sources).toMatchObject([{ kind: "user_statement", evidence: id("evidence/NW-S1") }]);
    expect(of(data.items, "obligation")).toMatchObject([
      { record_id: id("M3"), text: "Send the revised scope summary", state: "open", due: null, party: null },
    ]);
    expect(of(data.items, "waiting")).toMatchObject([
      { record_id: id("M4"), state: "waiting", party: "Dana Lopez", since: "2027-02-10", review_on: "2027-02-17" },
    ]);
    const claim = meeting().notes[0]?.claims?.[0];
    expect(of(data.items, "question")).toMatchObject([{ text: claim?.text, state: "unresolved" }]);
    expect(of(data.items, "document")).toMatchObject([
      {
        text: "Scope summary draft",
        state: "changed",
        sources: [{ revision: 2, source_alias: "OneDrive • Personal" }],
      },
    ]);
  });
  it("names the people with their role here and with what tells them apart", async () => {
    const { data } = await brief();
    expect(data.people.map(({ name, role, distinguishing_fact }) => [name, role, distinguishing_fact])).toEqual([
      ["Dana Lopez", "organizer", "Northwind meeting organizer"],
      ["Jordan Patel", "attendee", "Colleague on the Northwind project"],
    ]);
  });
  it("says from which day on the notes could be read, and what it read of each source", async () => {
    const { data } = await brief();
    const range = (loadFixtures().get("FX-MEETING") as unknown as { readable_range: { from: string } }).readable_range;
    expect(data.coverage.find((c) => c.kind === "notes")).toMatchObject({
      ...{ source_alias: "Granola • Personal workspace", folder: "Northwind", state: "partial" },
      ...{ first_readable_on: range.from, failure: null },
    });
    expect(data.coverage.filter((c) => c.kind !== "notes").map((c) => c.source_alias)).toEqual([
      "Gmail • Personal",
      "Outlook • Personal",
      "Outlook calendar • Personal primary",
      ...["Google Drive • Household", "Google Drive • Intake", "OneDrive • Personal"],
    ]);
  });
  it("keeps the suggestions apart from the facts, each with its reason", async () => {
    const { data } = await brief();
    expect(data.suggestions).toEqual([
      {
        ...{ record_id: id("M4"), text: { key: "suggest.ask_before", params: { party: "Dana Lopez" } } },
        reason: { key: "suggest.since", params: { since: "2027-02-10" } },
      },
      {
        ...{
          record_id: id("M3"),
          text: { key: "suggest.set_date", params: { title: "Send the revised scope summary" } },
        },
        reason: { key: "suggest.no_date" },
      },
    ]);
  });
  it("is announced on Today for the next appointment that belongs to a series, and only for one", async () => {
    const next = async (now: string) =>
      (
        await call<{ data: { next_appointment: { record_id: string; meeting_brief_available: boolean } } }>(
          ...(["getHome", "api.home", {}, now] as const),
        )
      ).data.next_appointment;
    expect(await next("2027-02-12T09:50:00-05:00")).toMatchObject({
      ...{ record_id: id("EV-NW-0212"), meeting_brief_available: true },
    });
    expect(await next("2027-02-12T10:30:00-05:00")).toMatchObject({ meeting_brief_available: false });
  });
  it("writes nothing", async () => {
    const seq = async () =>
      (await db.admin.query("select change_seq from ops.tenant_clock where tenant_id = $1", [owner().tenant])).rows[0];
    const before = await seq();
    await brief();
    expect(await seq()).toEqual(before);
  });
  it("answers an earlier knowledge time with what was known then", async () => {
    const { data } = await brief(BEFORE, { known_at: "2027-02-04T12:00:00-05:00" });
    expect(data.counts).toMatchObject({ decision: 1, obligation: 0, waiting: 0, question: 0, document: 0 });
    const nothing = await brief(BEFORE, { known_at: "2027-01-31T12:00:00-05:00" });
    expect(nothing.data.items).toEqual([]);
  });
  it.each(["2027-02-12T09:49:00-05:00", "2027-02-12T18:00:00-05:00"])(
    "never lists its own notes: at %s",
    async (now) => {
      await seedMeetings(db.admin, owner(), 1);
      const { data } = await brief(now);
      expect(of(data.items, "question")).toHaveLength(1);
      expect(of(data.items, "obligation")).toHaveLength(1);
    },
  );
});

describe("what a brief may not tell", () => {
  const refused = [
    ["a stranger", () => brief(BEFORE, {}, db.seed.actors["U-B1"] as Actor)],
    ["an unknown record", () => brief(BEFORE, { event_id: randomUUID() })],
    ["a text that is no identifier", () => brief(BEFORE, { event_id: "SER-NW" })],
    ["a record that is no meeting", () => brief(BEFORE, { event_id: id("EVT-RENEWAL-2027") })],
    ["a project of nobody", () => brief(BEFORE, { project_id: randomUUID() })],
    ["a person in the place of a project", () => brief(BEFORE, { project_id: id("C-A-DL") })],
  ] as const;
  it.each(refused)("answers %s with the same refusal", async (_, ask) => {
    expect(await ask()).toEqual({ outcome: "not_found" });
  });
  it("lists no health item and no health meeting", async () => {
    await changed(
      "update life.obligation set health_subject_id = $2, domain = 'health' where tenant_id = $1 and title like 'Send%'",
      [owner().tenant, owner().self],
      async () => expect((await brief()).data.counts.obligation).toBe(0),
    );
    await changed(
      "update life.event set health_subject_id = $2, domain = 'health' where event_id = $1",
      [id("EV-NW-0212"), owner().self],
      async () => expect(await brief()).toEqual({ outcome: "not_found" }),
    );
  });
  it.each(["suspended", "unverified", "paused"])(
    "reads no note of a folder that is %s, and keeps the rest",
    async (state) => {
      await changed(
        "update source.meeting_binding set state = $2 where tenant_id = $1",
        [owner().tenant, state],
        async () => {
          const { data } = await brief();
          expect(data.counts).toMatchObject({ decision: 1, obligation: 1, waiting: 1, question: 0 });
          expect(data.coverage.find((c) => c.kind === "notes")).toMatchObject({
            ...{ state: "unverified", failure: state === "paused" ? null : "binding_changed", first_readable_on: null },
          });
        },
      );
    },
  );
  it("reads no note that was read before the folder was selected again", async () => {
    await changed("update source.meeting_binding set epoch = 2 where tenant_id = $1", [owner().tenant], async () =>
      expect((await brief()).data.counts.question).toBe(0),
    );
  });
  it("says that the last meeting is outside the readable days, without a title or a number", async () => {
    await changed(
      "update source.meeting_binding set earliest_accessible_date = '2027-02-08' where tenant_id = $1",
      [owner().tenant],
      async () => {
        const notes = (await brief()).data.coverage.find((c) => c.kind === "notes");
        expect(notes).toMatchObject({ state: "partial", failure: "outside_window", first_readable_on: "2027-02-08" });
      },
    );
  });
  it("names no folder that was removed", async () => {
    await changed(
      "update source.meeting_binding set state = 'removed' where tenant_id = $1",
      [owner().tenant],
      async () => expect((await brief()).data.coverage.filter((c) => c.kind === "notes")).toEqual([]),
    );
  });
});

describe("the page of the project (FX-WIKI)", () => {
  type View = { choice: string; at?: string; effective_at?: string; known_at?: string; weekly_review_day: string };
  const views = (loadFixtures().get("FX-WIKI") as unknown as { "views_of_ENT-NORTHWIND": View[] })[
    "views_of_ENT-NORTHWIND"
  ];
  const reviewDay = (data: Page) => data.statements.find((s) => s.predicate === "weekly_review_day") as Statement;
  beforeAll(async () => {
    await seedMeetings(db.admin, owner(), 2);
    expect(await page("2027-02-12T09:00:00-05:00").then(({ data }) => data.what_changed)).toBeNull();
    expect(await accept()).toMatchObject({ outcome: "committed" });
  });

  it.each(views)("answers the view $choice", async ({ effective_at, known_at, weekly_review_day }) => {
    const { data } = await page(AFTER, { ...(effective_at && { effective_at }), ...(known_at && { known_at }) });
    expect(reviewDay(data).value.text).toBe(weekly_review_day);
    expect(reviewDay(data).current?.text).toBe("Monday");
  });
  it("names the subject with its aliases, and the sources and both dates of a statement", async () => {
    const { data } = await page();
    expect(data.subject).toEqual({
      ...{ entity_id: id("ENT-NORTHWIND"), kind: "project", name: "Northwind" },
      aliases: ["Northwind", "Northwind project", "北风项目"],
    });
    const statement = reviewDay(data);
    expect(statement).toMatchObject({
      ...{ label: "source_confirmed", label_key: "fact.weekly_review_day" },
      ...{ effective: { from: "2027-02-08", to: null, precision: "day" }, known: { superseded_at: null } },
      sources: [{ kind: "meeting_note_revision", revision: 2, source_alias: "Granola • Personal workspace" }],
    });
    expect(new Date(statement.known.recorded_at).toISOString()).toBe(new Date(REVIEW).toISOString());
    expect(statement.decided_at).toBe(statement.known.recorded_at);
    expect(new Date(data.evidence_through as string).toISOString()).toBe(
      new Date("2027-02-12T14:10-05:00").toISOString(),
    );
  });
  it("says what changed, and what is open, awaited, proposed and next", async () => {
    const { data } = await page();
    expect(data.what_changed).toMatchObject({
      ...{ predicate: "weekly_review_day", before: { text: "Friday" }, after: { text: "Monday" } },
      ...{ change: "correction", effective_from: "2027-02-08" },
    });
    expect(data.items.map((i) => [i.kind, i.text, i.state])).toEqual([
      ["obligation", "Send the revised scope summary", "open"],
      ["waiting", "Waiting for the organizer's agenda", "waiting"],
      ["claim", "Send the revised schedule", "pending_review"],
      ["claim", "Book a room for Mondays", "pending_review"],
      ["claim", "Who sends the vendor summary?", "pending_review"],
      ["document", "Scope summary draft", "changed"],
    ]);
    expect(data.proposals).toMatchObject([
      { title: "Move the weekly review series to Mondays from 2027-02-15", state: "proposed" },
    ]);
    expect(data.upcoming).toBeNull();
    expect((await page(BEFORE)).data.upcoming).toMatchObject({ event_id: id("EV-NW-0212") });
    expect(data.people.map((p) => p.name)).toEqual(["Dana Lopez", "Jordan Patel"]);
  });
  it("keeps two people with one name on two pages", async () => {
    const relation = async (name: string) =>
      (await page(AFTER, { entity_id: id(name) })).data.statements.map((s) => [s.predicate, s.value.text]);
    expect(await relation("C-A-JP1")).toEqual([["relation", "Colleague on the Northwind project"]]);
    expect(await relation("C-A-JP2")).toEqual([["relation", "Roofing contractor"]]);
  });
  it("answers a stranger, an unknown subject and a wrong identifier alike", async () => {
    const no = { outcome: "not_found" };
    expect(await page(AFTER, {}, db.seed.actors["U-B1"] as Actor)).toEqual(no);
    expect(await page(AFTER, { entity_id: randomUUID() })).toEqual(no);
    expect(await page(AFTER, { entity_id: "Northwind" })).toEqual(no);
  });
  it("carries no health item, proposal or claim", async () => {
    const mine = [owner().tenant, owner().self];
    await changed("update life.proposal set health_subject_id = $2 where tenant_id = $1", mine, async () =>
      expect((await page()).data.proposals).toEqual([]),
    );
    await changed("update life.meeting_claim set health_subject_id = $2 where tenant_id = $1", mine, async () =>
      expect(of((await page()).data.items, "claim")).toEqual([]),
    );
  });
  it("shows the changed day in the next brief", async () => {
    const { data } = await brief("2027-02-12T17:00:00-05:00");
    expect(of(data.items, "decision")).toMatchObject([{ text: "Monday" }]);
  });
  it("is silent about a correction whose source was withdrawn", async () => {
    await changed(
      "update source.evidence set availability = 'revoked' where evidence_id = $1",
      [id("evidence/NW-S2")],
      async () => {
        const { data } = await page();
        expect(reviewDay(data)).toMatchObject({
          value: { text: "Friday" },
          current: { text: "Friday" },
          decided_at: null,
        });
        expect(reviewDay(data).effective).toEqual({ from: "2027-02-01", to: null, precision: "day" });
        expect(data.what_changed).toBeNull();
        expect(of(data.items, "claim").map((i) => i.text)).toEqual(["Who sends the vendor summary?"]);
        expect(data.proposals).toEqual([]);
        expect(JSON.stringify(data)).not.toMatch(/Monday|0212\/|NW-S2/);
        expect(day(data.evidence_through)).toBe("2027-02-10");
      },
    );
  });
});
