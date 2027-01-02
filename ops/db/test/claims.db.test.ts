// W-06: the claims of a meeting note and the answers of a person to them. Claims and expected effects come from FX-MEETING,
// FX-NORTHWIND and FX-DAY-0212 as they are published.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { claimId, northwind, noteId, seedMeetings, seedReviewDay } from "./northwind-seed.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, keepSessions, useDatabase } from "./suite.ts";

const T2 = "2027-02-12T16:20:00-05:00";
type Claim = {
  claim_id: string;
  kind: string;
  text: string;
  owner: string | null;
  due_on: string | null;
  value: string | null;
  effective_on: string | null;
  state: string;
  row_version: number;
  review_on: string | null;
  latest: { disposition: string; corrected: object | null } | null;
  undo_available: boolean;
  became: { kind: string; id: string; version: string | number } | null;
  confirmed: { version_id: string; value: { text: string } } | null;
  note: { revision_id: string; revision_no: number };
  meeting: { event_id: string } | null;
  locator: { position: string } | null;
};
type Effects = Record<string, number>;
type Reviewed = {
  outcome: string;
  data: {
    claim_id: string;
    state: string;
    row_version: number;
    review_on: string | null;
    undo_available: boolean;
    became: Claim["became"];
    effects: Effects;
    receipt_id: string;
  };
  issues?: { path: string[]; reason: string }[];
  current?: { row_version: number; fields: Record<string, unknown> };
};
/** The right version in a state that does not take this answer (Data Design 07, Stale edit). */
const FORBIDDEN = { outcome: "invalid", issues: [{ path: ["disposition"], reason: "issue.not_allowed" }] };
const NOTHING: Effects = {
  decisions_recorded: 0,
  knowledge_versions: 0,
  proposals_created: 0,
  tasks_created: 0,
  calendar_occurrences_moved: 0,
  earlier_briefs_changed: 0,
};

/** One workspace after the meeting of 12 February, with note revision 2 read. */
function useMeeting(label: string, last = 2) {
  const db = useDatabase(label);
  const owner = () => db.seed.actors["U-A1"] as Actor;
  const id = (name: string) => idOf(owner().tenant, name);
  const claim = (name: string, revision = 2) => claimId(owner(), name, revision);
  beforeAll(async () => {
    const places = { "WS-A": owner(), "WS-B": db.seed.actors["U-B1"] as Actor };
    await seedSources(db.admin, places, "2027-02-12T07:00:00-05:00");
    await seedReviewDay(db.admin, owner());
    await seedMeetings(db.admin, owner(), last);
  });
  const call = async <Out>(
    route: string,
    name: string,
    args: object,
    now: string,
    person = owner(),
    client = db.app,
  ) => {
    await keepSessions(db.admin);
    const mode = name === "api.review_claim" ? "write" : "read";
    return callApi<Out>(client, ["user", person.session, `rest:${route}`], name, args, { now, mode });
  };
  const list = async (filter: object = {}, now = T2, person = owner()) =>
    (await call<{ data: { claims: Claim[] } }>("listClaims", "api.list_claims", filter, now, person)).data.claims;
  const review = (
    body: { claim_id: string; expected_version: number; disposition: string; [field: string]: unknown },
    now = T2,
    {
      person = owner(),
      key = randomUUID() as string,
      client = db.app,
    }: { person?: Actor; key?: string; client?: pg.Client } = {},
  ) => {
    const fingerprint = createHash("sha256").update(JSON.stringify(body)).digest("hex");
    return call<Reviewed>(
      "reviewClaim",
      "api.review_claim",
      { ...body, request_key: key, fingerprint },
      now,
      person,
      client,
    );
  };
  /** The daily answer of FX-NORTHWIND: Monday, a correction of what was known, from 8 February. */
  const monday = (more: object = {}) => ({
    ...{ claim_id: claim("CLAIM-DAY"), expected_version: 1, disposition: "accept", change_kind: "correction" },
    ...{ expected_fact_version: id("NW-V1"), ...more },
  });
  /** The version that is shown for one day, as the list gives it beside a claim. */
  const current = async (at: string) => {
    const args = { entity_id: id("ENT-NORTHWIND"), predicate: "weekly_review_day", effective_at: at };
    return (
      await call<{ data: { version_id: string } }>("getHistory", "api.get_history", args, "2027-02-14T09:00:00-05:00")
    ).data.version_id;
  };
  const count = async (table: string, where = "true") =>
    (
      await db.admin.query(`select count(*)::int as n from ${table} where tenant_id = $1 and ${where}`, [
        owner().tenant,
      ])
    ).rows[0].n;
  const today = async (now: string) => {
    const home = await call<{ data: { counts: Record<string, { value: number }> }; snapshot: string }>(
      "getHome",
      "api.home",
      {},
      now,
    );
    const open = async (bucket: string) =>
      (
        await call<{ data: { rows: { record_id: string; title: { text: string }; next_action: { kind: string } }[] } }>(
          ...(["listAttention", "api.list_attention", { snapshot: home.snapshot, bucket }, now] as const),
        )
      ).data.rows;
    return { counts: home.data.counts, open };
  };
  return { db, owner, id, claim, call, list, review, monday, current, count, today };
}

describe("the review after the meeting of 12 February", () => {
  const w = useMeeting("claims");
  const expected = northwind().side_effects_expected;
  let accepted: Reviewed;
  const key = randomUUID();

  it("lists what waits, with the confirmed state beside a claim that would change it", async () => {
    const waiting = await w.list();
    expect(waiting.map((c) => [c.text, c.kind, c.state]).sort()).toEqual([
      ["Book a room for Mondays", "action", "proposed"],
      ["Send the revised schedule", "action", "proposed"],
      ["Weekly review moves to Monday, effective 2027-02-08", "decision", "proposed"],
      ["Who sends the vendor summary?", "question", "proposed"],
    ]);
    const day = waiting.find((c) => c.kind === "decision");
    expect(day).toMatchObject({
      ...{ claim_id: w.claim("CLAIM-DAY"), value: "Monday", effective_on: "2027-02-08", row_version: 1, became: null },
      confirmed: { version_id: w.id("NW-V1"), value: { text: "Friday" } },
      note: { revision_id: noteId(w.owner(), "NOTE-NW-0212", 2), revision_no: 2 },
      meeting: { event_id: w.id("EV-NW-0212") },
      locator: { position: "item 3" },
      fact: { entity_id: w.id("ENT-NORTHWIND"), predicate: "weekly_review_day", label_key: "fact.weekly_review_day" },
    });
    const action = waiting.find((c) => c.claim_id === w.claim("CLAIM-ACT-1"));
    expect(action, "nothing is invented").toMatchObject({ owner: null, due_on: null, confirmed: null, fact: null });
  });

  it("lists the claims of the note that holds one claim, and nothing for a claim that cannot be read", async () => {
    const revision = await w.list({ note_revision_id: noteId(w.owner(), "NOTE-NW-0212", 2) });
    expect(revision).toHaveLength(3);
    for (const name of ["CLAIM-DAY", "CLAIM-ACT-1"])
      expect(await w.list({ claim_id: w.claim(name) })).toEqual(revision);
    expect(await w.list({ claim_id: randomUUID() })).toEqual([]);
    expect(await w.list({ claim_id: w.claim("CLAIM-DAY") }, T2, w.db.seed.actors["U-B1"] as Actor)).toEqual([]);
  });

  it("asks whether a decision corrects what was known, and what it was compared with", async () => {
    const { change_kind: _, ...unanswered } = w.monday();
    expect(await w.review(unanswered)).toEqual({
      outcome: "invalid",
      issues: [{ path: ["change_kind"], reason: "issue.missing" }],
    });
    const other = await w.review(w.monday({ expected_fact_version: null }));
    expect(other).toMatchObject({
      outcome: "stale_version",
      current: { fields: { fact_version: w.id("NW-V1"), fact_value: "Friday" } },
    });
    const older = await w.review(w.monday({ expected_version: 7 }));
    expect(older).toMatchObject({ outcome: "stale_version", current: { row_version: 1 } });
    expect(await w.count("life.claim_decision")).toBe(0);
    expect(await w.count("knowledge.decision")).toBe(0);
    expect(await w.count("ops.receipt")).toBe(0);
  });

  it("a confirmed decision has the published side effects and no other", async () => {
    const before = await w.count("life.event_version");
    accepted = await w.review(w.monday(), T2, { key });
    expect(accepted).toMatchObject({
      outcome: "committed",
      data: { claim_id: w.claim("CLAIM-DAY"), state: "confirmed", undo_available: false, became: { kind: "edge" } },
    });
    expect(accepted.data.effects).toEqual({
      ...NOTHING,
      decisions_recorded: expected.decisions_recorded,
      knowledge_versions: 2,
      proposals_created: expected.calendar_proposals_created,
      tasks_created: expected.tasks_created_by_the_confirmation,
      calendar_occurrences_moved: expected.calendar_occurrences_moved,
    });
    expect(await w.count("knowledge.decision")).toBe(1);
    expect(await w.count("ops.receipt")).toBe(1);
    expect(await w.count("life.obligation")).toBe(0);
    expect(await w.count("life.event_version")).toBe(before);
    const { rows } = await w.db.admin.query(
      `select p.state, p.changes_provider, r.title, r.evidence_id from life.proposal p join life.proposal_revision r using (tenant_id, proposal_id)`,
    );
    expect(rows).toEqual([
      {
        ...{ state: expected.calendar_proposal.state, title: expected.calendar_proposal.text },
        ...{ changes_provider: true, evidence_id: w.id("evidence/NW-S2") },
      },
    ]);
  });

  it("a repeated answer gives the first receipt and writes nothing", async () => {
    const again = await w.review(w.monday(), "2027-02-12T16:25:00-05:00", { key });
    expect(again).toEqual({ outcome: "replay", data: accepted.data });
    expect(await w.count("knowledge.decision")).toBe(1);
    expect(await w.count("life.proposal")).toBe(1);
    expect((await w.review(w.monday({ reason: "x" }), T2, { key })).outcome).toBe("conflict_key");
  });

  it("an accepted claim cannot be answered again and has no undo", async () => {
    for (const disposition of ["accept", "reject", "defer", "undo"]) {
      const answer = (expected_version: number) =>
        w.review(w.monday({ disposition, expected_version, expected_fact_version: null }));
      expect(await answer(2), disposition).toEqual(FORBIDDEN);
      expect(await answer(1), disposition).toMatchObject({
        outcome: "stale_version",
        current: { row_version: 2, fields: { state: "confirmed", disposition: "accept" } },
      });
      expect((await answer(1)).current?.fields.decided_at).toBeTruthy();
    }
  });

  it("a rejected claim leaves the list, and one undo brings it back once", async () => {
    const body = { claim_id: w.claim("CLAIM-ACT-2"), expected_version: 1, disposition: "reject" };
    const rejected = await w.review(body);
    expect(rejected.data).toMatchObject({ state: "declined", undo_available: true, became: null, effects: NOTHING });
    expect((await w.list()).map((c) => c.claim_id)).not.toContain(body.claim_id);
    expect(await w.count("knowledge.suppression", "lifted_at is null")).toBe(1);

    const back = await w.review({ ...body, expected_version: 2, disposition: "undo" });
    expect(back.data).toMatchObject({ state: "proposed", undo_available: false, effects: NOTHING });
    expect((await w.list()).filter((c) => c.claim_id === body.claim_id)).toHaveLength(1);
    expect(await w.count("knowledge.suppression", "lifted_at is null")).toBe(0);
    expect(await w.review({ ...body, expected_version: 3, disposition: "undo" })).toEqual(FORBIDDEN);

    await w.review({ ...body, expected_version: 3 });
    const all = await w.list({ note_revision_id: noteId(w.owner(), "NOTE-NW-0212", 2) });
    expect(all.map((c) => [c.text, c.state, c.latest?.disposition ?? null, c.undo_available])).toEqual([
      ["Send the revised schedule", "proposed", null, false],
      ["Book a room for Mondays", "declined", "reject", true],
      ["Weekly review moves to Monday, effective 2027-02-08", "confirmed", "accept", false],
    ]);
    expect(all[2]?.became).toEqual(accepted.data.became);
  });

  it("after the review Today has one follow-up, and it enters no count (FX-DAY-0212 DAY-06, DAY-07)", async () => {
    for (const now of ["2027-02-12T21:00:00-05:00", "2027-02-13T07:30:00-05:00"]) {
      const { counts, open } = await w.today(now);
      const [proposal] = await open("approval_needed");
      expect(proposal?.title.text).toBe(expected.calendar_proposal.text);
      expect([counts.approval_needed?.value, counts.pending_writeback?.value]).toEqual([1, 1]);
      expect(counts.needs_attention?.value, "the proposal alone").toBe(1);
      const undated = await open("open_undated");
      expect(undated.map((r) => [r.record_id, r.title.text, r.next_action.kind])).toEqual([
        [w.claim("CLAIM-ACT-1"), "Send the revised schedule", "review_claim"],
      ]);
    }
  });

  it("another workspace sees no claim, and an answer from there finds none", async () => {
    const person = w.db.seed.actors["U-B1"] as Actor;
    expect(await w.list({}, T2, person)).toEqual([]);
    expect(await w.list({ event_id: w.id("EV-NW-0212") }, T2, person)).toEqual([]);
    const body = { claim_id: w.claim("CLAIM-ACT-1"), expected_version: 1, disposition: "accept" };
    expect(await w.review(body, T2, { person })).toEqual({ outcome: "not_found" });
    expect(await w.review({ ...body, claim_id: "no-id" })).toEqual({ outcome: "not_found" });
  });

  it("without its note nothing tells that there was a claim, a decision or a proposal", async () => {
    await w.db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = $1", [
      w.id("evidence/NW-S2"),
    ]);
    await w.db.admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", [
      w.owner().tenant,
    ]);
    const now = "2027-02-13T09:00:00-05:00";
    expect((await w.list({}, now)).map((c) => c.text)).toEqual(["Who sends the vendor summary?"]);
    const rest = await w.list({ event_id: w.id("EV-NW-0212") }, now);
    expect(rest.map((c) => [c.note.revision_no, c.kind, c.state])).toEqual([
      [1, "action", "superseded"],
      [1, "action", "superseded"],
    ]);
    const { counts, open } = await w.today(now);
    expect(counts.approval_needed?.value).toBe(0);
    expect(await open("open_undated")).toEqual([]);
    const proposal = (await w.db.admin.query("select proposal_id, state from life.proposal")).rows[0];
    expect(proposal.state, "on hold, which is stored nowhere").toBe("proposed");
    const opened = await w.call<{ outcome?: string }>("getEvent", "api.get_event", { id: proposal.proposal_id }, now);
    expect(opened.outcome).toBe("not_found");
    const body = { claim_id: w.claim("CLAIM-ACT-1"), expected_version: 1, disposition: "accept" };
    expect(await w.review(body, now)).toEqual({ outcome: "not_found" });
  });

  it("with its note back the claim and the proposal wait again as they were, and a note that was forgotten ends them", async () => {
    const set = async (availability: string) => {
      await w.db.admin.query("update source.evidence set availability = $2 where evidence_id = $1", [
        ...[w.id("evidence/NW-S2"), availability],
      ]);
      await w.db.admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", [
        w.owner().tenant,
      ]);
    };
    const stored = async () =>
      (await w.db.admin.query("select proposal_id, state, row_version::int as version from life.proposal")).rows[0];
    const now = "2027-02-13T10:00:00-05:00";
    const before = await stored();
    await set("available");
    const { counts, open } = await w.today(now);
    expect(counts.approval_needed?.value).toBe(1);
    expect((await open("approval_needed"))[0]?.record_id).toBe(before.proposal_id);
    expect((await open("open_undated")).map((r) => r.record_id)).toEqual([w.claim("CLAIM-ACT-1")]);
    expect(await stored()).toEqual(before);
    await set("suppressed");
    expect((await w.today(now)).counts.approval_needed?.value).toBe(0);
    expect(await stored()).toEqual({ ...before, state: "withdrawn", version: before.version + 1 });
    await set("available");
    expect((await w.today(now)).counts.approval_needed?.value, "never opened again").toBe(0);
  });
});

describe("answers other than accept", () => {
  const w = useMeeting("claim_answers");
  const act = () => w.claim("CLAIM-ACT-1");

  it("a deferred claim is on no list and in no count until its day, and creates nothing", async () => {
    const deferred = await w.review({ claim_id: act(), expected_version: 1, disposition: "defer" });
    expect(deferred.data).toMatchObject({
      state: "proposed",
      review_on: "2027-02-19",
      undo_available: true,
      effects: NOTHING,
    });
    for (const [now, there] of [
      ["2027-02-18T23:59:00-05:00", false],
      ["2027-02-19T00:01:00-05:00", true],
    ] as const) {
      expect(
        (await w.list({}, now)).some((c) => c.claim_id === act()),
        now,
      ).toBe(there);
      expect(
        (await (await w.today(now)).open("open_undated")).some((r) => r.record_id === act()),
        now,
      ).toBe(there);
    }
    const [shown] = (await w.list({ event_id: w.id("EV-NW-0212") })).filter((c) => c.claim_id === act());
    expect(shown).toMatchObject({ review_on: "2027-02-19", latest: { disposition: "defer" }, undo_available: true });
    expect(await w.count("life.obligation")).toBe(0);
  });

  it("the review day is a later day, and undo brings the claim back at once", async () => {
    const early = await w.review({
      claim_id: act(),
      expected_version: 2,
      disposition: "defer",
      review_on: "2027-02-12",
    });
    expect(early).toEqual({ outcome: "invalid", issues: [{ path: ["review_on"], reason: "issue.out_of_range" }] });
    const chosen = await w.review({
      claim_id: act(),
      expected_version: 2,
      disposition: "defer",
      review_on: "2027-03-01",
    });
    expect(chosen.data.review_on).toBe("2027-03-01");
    const back = await w.review({ claim_id: act(), expected_version: 3, disposition: "undo" });
    expect(back.data).toMatchObject({ review_on: null, undo_available: false });
    expect((await w.list()).some((c) => c.claim_id === act())).toBe(true);
  });

  it("an accepted action becomes one open item without an owner or a date", async () => {
    const done = await w.review({ claim_id: act(), expected_version: 4, disposition: "accept" });
    expect(done.data).toMatchObject({
      state: "confirmed",
      became: { kind: "deadline", version: 1 },
      effects: { ...NOTHING, tasks_created: 1 },
    });
    const { rows } = await w.db.admin.query(
      "select title, state, waiting_on, due_on, due_at from life.obligation where obligation_id = $1",
      [done.data.became?.id],
    );
    expect(rows).toEqual([
      { title: "Send the revised schedule", state: "open", waiting_on: null, due_on: null, due_at: null },
    ]);
    const undated = await (await w.today(T2)).open("open_undated");
    expect(
      undated.map((r) => r.record_id),
      "the item, and no longer the claim",
    ).toEqual([w.claim("CLAIM-ACT-2"), done.data.became?.id]);
  });

  it("a corrected action keeps the words of the note beside the changed ones", async () => {
    const corrected = { statement: "Book room 4 for Mondays", owner: "Mei", due_on: "2027-02-14" };
    const done = await w.review({
      claim_id: w.claim("CLAIM-ACT-2"),
      expected_version: 1,
      disposition: "correct",
      corrected,
    });
    const { rows } = await w.db.admin.query(
      "select title, state, waiting_on, due_on::text from life.obligation where obligation_id = $1",
      [done.data.became?.id],
    );
    expect(rows).toEqual([
      { title: "Book room 4 for Mondays", state: "waiting", waiting_on: "Mei", due_on: "2027-02-14" },
    ]);
    const [shown] = (await w.list({ event_id: w.id("EV-NW-0212") })).filter(
      (c) => c.claim_id === w.claim("CLAIM-ACT-2"),
    );
    expect(shown).toMatchObject({
      text: "Book a room for Mondays",
      owner: null,
      latest: { disposition: "correct", corrected },
    });
  });

  it("a corrected decision records the value and the day of the person, as a later change", async () => {
    const wrong = await w.review(w.monday({ disposition: "correct", corrected: { value: "Someday" } }));
    expect(wrong).toEqual({
      outcome: "invalid",
      issues: [{ path: ["corrected", "value"], reason: "issue.bad_format" }],
    });
    const body = {
      disposition: "correct",
      change_kind: "later_change",
      effective_on: "2027-03-01",
      corrected: { value: "Tuesday" },
    };
    const done = await w.review(w.monday(body));
    expect(done.data.effects).toMatchObject({ decisions_recorded: 1, proposals_created: 1 });
    const { rows } = await w.db.admin.query(
      "select value_text, value_norm, (valid_from at time zone 'America/Toronto')::text as from from knowledge.edge_version where edge_version_id = $1",
      [done.data.became?.version],
    );
    expect(rows).toEqual([{ value_text: "Tuesday", value_norm: { weekday: 2 }, from: "2027-03-01 00:00:00" }]);
    const titles = await w.db.admin.query("select title from life.proposal_revision");
    expect(titles.rows).toEqual([{ title: "Move the weekly review series to Tuesdays from 2027-03-02" }]);
  });

  it("an answered question creates nothing", async () => {
    const done = await w.review({ claim_id: w.claim("CLAIM-Q-1", 1), expected_version: 1, disposition: "accept" });
    expect(done.data).toMatchObject({ state: "confirmed", became: null, effects: NOTHING });
  });

  it("of two answers at the same moment one is kept, ten times in a row", async () => {
    const other = await w.db.connect("aidar_app");
    const { rows } = await w.db.admin.query(
      `insert into life.meeting_claim (tenant_id, meeting_revision_id, claim_key, claim_no, kind, statement)
       select $1, $2, 'CLAIM-X-' || n, 10 + n, 'question', 'Question ' || n from generate_series(1, 10) n returning claim_id`,
      [w.owner().tenant, noteId(w.owner(), "NOTE-NW-0205", 1)],
    );
    for (const { claim_id } of rows) {
      const answer = (client: pg.Client, disposition: string) =>
        callApi<Reviewed>(
          client,
          ["user", w.owner().session, "rest:reviewClaim"],
          "api.review_claim",
          { claim_id, expected_version: 1, disposition, request_key: randomUUID(), fingerprint: "00".repeat(32) },
          { now: T2, mode: "write" },
        );
      const answers = await Promise.all([answer(w.db.app, "reject"), answer(other, "defer")]);
      expect(answers.map((a) => a.outcome).sort()).toEqual(["committed", "stale_version"]);
    }
  });

  it("every answer is one row that nobody changes, and one line in the log", async () => {
    const { rows } = await w.db.admin.query(
      `select c.claim_key, array_agg(d.disposition order by d.decision_no) as answers from life.claim_decision d
       join life.meeting_claim c using (tenant_id, claim_id) where c.claim_key = 'CLAIM-ACT-1' group by 1`,
    );
    expect(rows).toEqual([{ claim_key: "CLAIM-ACT-1", answers: ["defer", "defer", "undo", "accept"] }]);
    const log = await w.db.admin.query(
      "select change_type, count(*)::int as n from report.daily_log group by 1 order by 1",
    );
    expect(Object.fromEntries(log.rows.map((r) => [r.change_type, r.n]))).toMatchObject({
      "claim.accepted": 2,
      "claim.corrected": 1,
    });
  });
});

describe("a note that was edited after the confirmation", () => {
  const w = useMeeting("claims_revised", 1);

  it("shows the changed claim beside the confirmed Monday, and changes nothing before its review", async () => {
    // Revision 1 is answered in part, then revision 2 and 3 arrive.
    await w.review({ claim_id: w.claim("CLAIM-ACT-1", 1), expected_version: 1, disposition: "defer" });
    await w.review({ claim_id: w.claim("CLAIM-ACT-2", 1), expected_version: 1, disposition: "reject" });
    await seedMeetings(w.db.admin, w.owner(), 2);
    const first = await w.list({ note_revision_id: noteId(w.owner(), "NOTE-NW-0212", 1) });
    expect(
      first.map((c) => [c.state, c.undo_available]),
      "a newer note ends the deferral and the undo",
    ).toEqual([
      ["superseded", false],
      ["declined", false],
    ]);
    const undone = await w.review({ claim_id: w.claim("CLAIM-ACT-2", 1), expected_version: 2, disposition: "undo" });
    expect(undone).toEqual(FORBIDDEN);
    const monday = await w.review(w.monday());

    await seedMeetings(w.db.admin, w.owner(), 3);
    const now = "2027-02-13T10:30:00-05:00";
    const [tuesday] = (await w.list({}, now)).filter((c) => c.kind === "decision");
    expect(tuesday).toMatchObject({
      ...{ text: "Weekly review moves to Tuesday", value: "Tuesday", effective_on: null },
      confirmed: { version_id: monday.data.became?.version, value: { text: "Monday" } },
    });
    expect(await w.count("knowledge.decision")).toBe(1);
    expect((await w.list({}, now)).filter((c) => c.text === "Send the revised schedule")).toHaveLength(1);

    const body = {
      claim_id: tuesday?.claim_id as string,
      expected_version: 1,
      disposition: "accept",
      change_kind: "later_change",
    };
    const expected_fact_version = tuesday?.confirmed?.version_id;
    const undated = await w.review({ ...body, expected_fact_version }, now);
    expect(undated, "no date is invented").toEqual({
      outcome: "invalid",
      issues: [{ path: ["effective_on"], reason: "issue.missing" }],
    });
    await w.review({ ...body, expected_fact_version, effective_on: "2027-02-22" }, now);
    const { rows } = await w.db.admin.query(
      "select title, state from life.proposal join life.proposal_revision using (tenant_id, proposal_id) order by made_at",
    );
    expect(rows, "one open proposal for one series").toEqual([
      { title: "Move the weekly review series to Mondays from 2027-02-15", state: "withdrawn" },
      { title: "Move the weekly review series to Tuesdays from 2027-02-23", state: "proposed" },
    ]);
  });

  it("a day that the calendar already has withdraws the open proposal and makes no new one", async () => {
    const day = w.claim("CLAIM-DAY-R3", 3);
    await w.db.admin.query(
      "update life.meeting_claim set state = 'proposed', became_kind = null, became_id = null, became_version = null where claim_id = $1",
      [day],
    );
    const [shown] = (await w.list({}, "2027-02-14T09:00:00-05:00")).filter((c) => c.claim_id === day);
    const body = {
      claim_id: day,
      expected_version: shown?.row_version as number,
      disposition: "correct",
      change_kind: "correction",
    };
    const back = await w.review(
      {
        ...body,
        corrected: { value: "周五" },
        effective_on: "2027-02-22",
        expected_fact_version: await w.current("2027-02-22T00:00:00-05:00"),
      },
      "2027-02-14T09:00:00-05:00",
    );
    expect(back.data.effects).toMatchObject({ decisions_recorded: 1, proposals_created: 0 });
    expect(await w.count("life.proposal", "state = 'proposed'")).toBe(0);
  });
});

describe("a note about somebody's health", () => {
  const w = useMeeting("claims_health");
  const mark = async (person: string) => {
    for (const table of [
      "source.evidence",
      "source.meeting_revision",
      "source.meeting_binding",
      "life.meeting_claim",
    ]) {
      const which = table === "source.evidence" ? "kind = 'meeting_note_revision'" : "true";
      await w.db.admin.query(`update ${table} set health_subject_id = $1 where ${which}`, [w.db.seed.subjects[person]]);
    }
  };

  it("is on no list of a person without the right, and an answer finds nothing", async () => {
    await mark("S-A4");
    expect(await w.list()).toEqual([]);
    expect(await (await w.today(T2)).open("open_undated")).toEqual([]);
    expect(await w.review(w.monday())).toEqual({ outcome: "not_found" });
  });

  it("never becomes a fact that a reader without the right can see, and an item keeps the marker", async () => {
    await mark("S-A3");
    expect(await w.review(w.monday())).toEqual({ outcome: "not_found" });
    expect(await w.count("knowledge.decision")).toBe(0);
    const [row] = await (await w.today(T2)).open("open_undated");
    expect(row?.title).toEqual({ neutral_key: "title.health_follow_up" });
    await w.review({ claim_id: w.claim("CLAIM-ACT-1"), expected_version: 1, disposition: "accept" });
    const { rows } = await w.db.admin.query("select domain, health_subject_id from life.obligation");
    expect(rows).toEqual([{ domain: "health", health_subject_id: w.db.seed.subjects["S-A3"] }]);
  });
});

describe("a long list of claims", () => {
  const w = useMeeting("claims_long");

  it("comes in pages, and an answer in between loses no claim", async () => {
    await w.db.admin.query(
      `insert into life.meeting_claim (tenant_id, meeting_revision_id, claim_key, claim_no, kind, statement)
       select $1, $2, 'CLAIM-X-' || n, 10 + n, 'question', 'Question ' || n from generate_series(1, 60) n`,
      [w.owner().tenant, noteId(w.owner(), "NOTE-NW-0212", 2)],
    );
    type Page = { outcome?: string; data: { claims: Claim[] }; next_cursor: string | null };
    const page = (cursor?: string) => w.call<Page>("listClaims", "api.list_claims", cursor ? { cursor } : {}, T2);
    const first = await page();
    const last = first.data.claims.at(-1) as Claim;
    await w.review({ claim_id: last.claim_id, expected_version: 1, disposition: "reject" });
    const second = await page(first.next_cursor as string);
    const seen = [...first.data.claims, ...second.data.claims].map((c) => c.claim_id);
    expect([first.data.claims.length, second.data.claims.length, new Set(seen).size, second.next_cursor]).toEqual([
      50,
      14,
      64,
      null,
    ]);
    expect((await page("c1.other")).outcome).toBe("stale_cursor");
  });
});
