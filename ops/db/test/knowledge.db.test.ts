// W-06: one fact on two clocks. Expected answers come from FX-NORTHWIND and FX-TWO-CLOCK-CONFLICT as they are published.
import { createHash, randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import {
  type Edge,
  normalized,
  northwind,
  type Query,
  seedEvidence,
  seedRecording,
  seedReviewDay,
  type Version,
} from "./northwind-seed.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, errorOf, keepSessions, type Suite, useDatabase } from "./suite.ts";

const LATER = "2027-03-24T12:00:00-04:00"; // after everything that the fixtures record
const instant = (value: string | null) => (value === null ? null : new Date(value).toISOString());
const REVIEW_DAY: Edge = { predicate: "weekly_review_day", single: true };

type Assertion = { value: string; from: string | null; to?: string | null; polarity?: boolean; evidence?: string[] };
type Correction = {
  at: string;
  predicate: string;
  expected: string | null;
  assertions: Assertion[];
  evidence?: string[];
};
type Committed = { decision_id: string; receipt_id: string };
type Result =
  { outcome: "committed"; data: Committed } | { outcome: "stale_version"; current_fact: { version_id: string } | null };
type Answer = {
  answer_state: string;
  value: { text: string } | null;
  version_id: string | null;
  effective: { from: string | null; to: string | null; precision: string } | null;
  known: { recorded_at: string; superseded_at: string | null } | null;
  support: ({ evidence: string; kind: string } | { decision: string })[];
  contrary: { evidence: string }[];
  clocks_used: { effective_at: string; known_at: string };
  values?: { text: string; version_id: string }[];
  versions: { value: { text: string }; version_id: string; holds: boolean }[];
};

/** One workspace with the project Northwind, and the calls that the tests make in it. */
function useNorthwind(label: string) {
  const db: Suite = useDatabase(label);
  const owner = () => db.seed.actors["U-A1"] as Actor;
  const id = (name: string) => idOf(owner().tenant, name);
  const as = (person: Actor, route: string): [string, Buffer, string] => ["user", person.session, route];
  beforeAll(async () => {
    await keepSessions(db.admin);
    await seedSources(
      db.admin,
      { "WS-A": owner(), "WS-B": db.seed.actors["U-B1"] as Actor },
      "2027-02-12T07:00:00-05:00",
    );
    await seedReviewDay(db.admin, owner());
  });

  /** One call at a pinned instant. A test moves over months, so the idle time of the session starts again each time. */
  const call = async <Out>(...[client, credential, name, args, options]: Parameters<typeof callApi>) => {
    await keepSessions(db.admin);
    return callApi<Out>(client, credential, name, args, options);
  };
  const confirm = (client: pg.Client, { at, predicate, expected, assertions, evidence = [] }: Correction) =>
    call<Result>(
      client,
      as(owner(), "rest:reviewClaim"),
      "knowledge.confirm_correction",
      {
        operation: "review_claim",
        request_key: randomUUID(),
        fingerprint: createHash("sha256").update(at).digest("hex"),
        result: {},
        node_id: id("ENT-NORTHWIND"),
        predicate,
        expected_version_id: expected,
        change_kind: "correction",
        evidence: evidence.map((evidence_id) => ({ evidence_id })),
        assertions: assertions.map(({ value, from, to = null, polarity = true, evidence: own = [] }) => ({
          value_text: value,
          value_norm: normalized(value),
          valid_from: from,
          valid_to: to,
          polarity,
          evidence: own.map((evidence_id) => ({ evidence_id })),
        })),
      },
      { now: at, mode: "write" },
    );
  const ask = async (
    predicate: string,
    clocks: { effective_at?: string; known_at?: string } = {},
    person = owner(),
    now = LATER,
  ): Promise<Answer> => {
    const args = { entity_id: id("ENT-NORTHWIND"), predicate, ...clocks };
    const { data } = await call<{ data: Answer }>(db.app, as(person, "rest:getHistory"), "api.get_history", args, {
      now,
    });
    return data;
  };
  const revoke = (source: string, state = "revoked") =>
    db.admin.query("update source.evidence set availability = $3 where tenant_id = $1 and evidence_id = $2", [
      owner().tenant,
      id(`evidence/${source}`),
      state,
    ]);
  /** Stored rows, or the rows of the replay, without the references that no fixture names. */
  const rows = async (table: "stored" | "replay", predicate: string) => {
    const columns = `value_text, polarity, valid_from, valid_to, recorded_at, superseded_at`;
    const from =
      table === "stored"
        ? `(select ${columns}, coalesce(origin_version_id, edge_version_id) as origin from knowledge.edge_version
            where edge_id = $1 and state = 'confirmed') x`
        : `(select ${columns}, origin_version_id as origin from knowledge.history($1, 'infinity')) x`;
    const { rows: found } = await db.admin.query(
      `select ${columns}, origin from ${from} order by recorded_at, value_text, valid_from nulls first, polarity`,
      [id(`edge/${predicate}`)],
    );
    return found;
  };
  return { db, owner, id, as, call, confirm, ask, revoke, rows };
}

/** The rows as a fixture publishes them. */
const published = (versions: Version[]) =>
  versions
    .map((v) => ({
      value: v.value,
      polarity: v.polarity ?? true,
      from: instant(v.valid_from),
      to: instant(v.valid_to),
      recorded: instant(v.recorded_at),
      superseded: instant(v.superseded_at),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const plain = (
  found: {
    value_text: string;
    polarity: boolean;
    valid_from: Date | null;
    valid_to: Date | null;
    recorded_at: Date;
    superseded_at: Date | null;
  }[],
) =>
  found
    .map((row) => ({
      value: row.value_text,
      polarity: row.polarity,
      from: row.valid_from?.toISOString() ?? null,
      to: row.valid_to?.toISOString() ?? null,
      recorded: row.recorded_at.toISOString(),
      superseded: row.superseded_at?.toISOString() ?? null,
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

const T2 = "2027-02-12T16:20:00-05:00";
const T3 = "2027-02-19T10:00:00-05:00";
const FEB = (day: number) => `2027-02-${String(day).padStart(2, "0")}T00:00:00-05:00`;

describe("FX-NORTHWIND, one correction and what follows from a withdrawn source", () => {
  const w = useNorthwind("northwind");
  const source = northwind();
  const decisions: Record<string, string> = {};

  /** Asks every published query and compares value, support and the row that answers. */
  async function check(queries: Query[], versions: Version[]) {
    const named = new Map<string, string>([
      ...["NW-S1", "NW-S2", "NW-S3", "NW-S4"].map((s) => [w.id(`evidence/${s}`), s] as const),
      ...Object.entries(decisions).map(([name, decision]) => [decision, name] as const),
    ]);
    for (const query of queries) {
      const { effective_at, known_at } = query;
      const label = `${effective_at} as known ${known_at}`;
      const answer = await w.ask(REVIEW_DAY.predicate, { effective_at, known_at });
      const support = answer.support.map((s) => named.get("evidence" in s ? s.evidence : s.decision));
      expect([label, answer.value?.text ?? "not recorded", support]).toEqual([
        label,
        query.expected_answer,
        query.expected_support,
      ]);
      expect(answer.answer_state).toBe(query.expected_version === null ? "not_recorded" : "resolved");
      expect(answer.clocks_used).toEqual({ effective_at: expect.any(String), known_at: expect.any(String) });
      const version = versions.find((v) => v.id === query.expected_version);
      expect(answer.known && { ...answer.known }).toEqual(
        version
          ? { recorded_at: expect.any(String), superseded_at: version.superseded_at && expect.any(String) }
          : null,
      );
      if (!version || !answer.known) continue;
      expect(instant(answer.known.recorded_at)).toBe(instant(version.recorded_at));
      expect(instant(answer.known.superseded_at)).toBe(instant(version.superseded_at));
      expect(answer.effective).toEqual({
        from: version.valid_from.slice(0, 10),
        to: version.valid_to?.slice(0, 10) ?? null,
        precision: "day",
      });
    }
  }

  it("answers with the only record before anything was corrected", async () => {
    const answer = await w.ask(REVIEW_DAY.predicate, {}, w.owner(), "2027-02-11T12:00:00-05:00");
    expect([answer.value?.text, answer.version_id]).toEqual(["Friday", w.id("NW-V1")]);
  });

  it("writes the rows that the fixture publishes, all at one instant, with one decision and one receipt", async () => {
    await seedEvidence(w.db.admin, w.owner(), {
      ...{ id: "NW-S2", kind: "meeting_note_revision", source: "SRC-A-NOTES" },
      observed_at: "2027-02-12T14:10:00-05:00",
    });
    const result = await w.confirm(w.db.app, {
      at: T2,
      predicate: REVIEW_DAY.predicate,
      expected: w.id("NW-V1"),
      assertions: [{ value: "Monday", from: FEB(8) }],
      evidence: [w.id("evidence/NW-S2")],
    });
    if (result.outcome !== "committed") throw new Error(JSON.stringify(result));
    decisions["NW-D1"] = result.data.decision_id;
    expect(plain(await w.rows("stored", REVIEW_DAY.predicate))).toEqual(published(source.versions));
    const { rows } = await w.db.admin.query(
      `select (select count(*)::int from knowledge.decision) as decisions, (select count(*)::int from ops.receipt) as receipts,
         (select count(*)::int from ops.outbox where object_kind = 'edge') as invalidations,
         (select count(*)::int from ops.audit_event where action = 'review_claim' and outcome = 'committed') as audited,
         (select array_agg(change_type) from report.daily_log) as logged,
         (select count(*)::int from life.obligation) + (select count(*)::int from life.proposal) as others`,
    );
    expect(rows[0]).toEqual({
      ...{ decisions: 1, receipts: 1, invalidations: 1, audited: 1, others: 0 },
      logged: ["knowledge.corrected"],
    });
  });

  it("returns the ten published answers", async () => {
    const queries = [...source.queries_brd, ...source.queries_boundary];
    expect(queries).toHaveLength(10);
    await check(queries, source.versions);
  });

  it("names the stored row of an answer", async () => {
    const answer = await w.ask(REVIEW_DAY.predicate, { effective_at: "2027-02-05T12:00:00-05:00" });
    const { rows } = await w.db.admin.query(
      "select value_text, valid_to, origin_version_id from knowledge.edge_version where edge_version_id = $1",
      [answer.version_id],
    );
    expect(rows).toEqual([{ value_text: "Friday", valid_to: new Date(FEB(8)), origin_version_id: w.id("NW-V1") }]);
  });

  it("refuses an overlapping confirmed version, whoever writes it, and lets a disputed one stand beside", async () => {
    const overlapping = `insert into knowledge.edge_version (tenant_id, edge_id, single_valued, state, value_text, valid_from, actor_id,
        rule_version, grant_epoch, receipt_id) values ($1, $2, true, $3, 'Sunday', $4, $5, 'kg-1', 1, $6)`;
    const values = (state: string) => [
      ...[w.owner().tenant, w.id(`edge/${REVIEW_DAY.predicate}`), state, FEB(20), w.owner().account, randomUUID()],
    ];
    await asPrincipal(w.db.app, w.as(w.owner(), "rest:reviewClaim"), async () => {
      expect(await errorOf(w.db.app, overlapping, values("confirmed"))).toBe("23P01");
      expect(await errorOf(w.db.app, overlapping, values("disputed"))).toBe("no error");
    });
  });

  it("the stored rows equal the replay of the assertions", async () => {
    expect(await w.rows("stored", REVIEW_DAY.predicate)).toEqual(await w.rows("replay", REVIEW_DAY.predicate));
  });

  it("another household, and a member without the right, get the answer of a fact that does not exist", async () => {
    const nothing = await w.ask("no_such_predicate");
    expect(nothing).toMatchObject({ answer_state: "not_recorded", value: null, version_id: null, versions: [] });
    const { clocks_used, ...shape } = nothing;
    for (const query of [...source.queries_brd, ...source.queries_boundary]) {
      const { clocks_used: _, ...denied } = await w.ask(REVIEW_DAY.predicate, query, w.db.seed.actors["U-B1"]);
      expect(denied).toEqual(shape);
    }
  });

  it("variant note_revoked: nothing of the correction is left, in no answer and in no list", async () => {
    const variant = source.variants.note_revoked_no_independent_support;
    await w.revoke("NW-S2");
    await check(variant.queries, variant.visible_versions_after_rebuild);
    expect(plain(await w.rows("replay", REVIEW_DAY.predicate))).toEqual(
      published(variant.visible_versions_after_rebuild),
    );
    const answer = await w.ask(REVIEW_DAY.predicate);
    const text = JSON.stringify(answer);
    expect(answer.versions.map((v) => v.value.text)).toEqual(["Friday"]);
    for (const secret of ["Monday", w.id("evidence/NW-S2"), decisions["NW-D1"] as string])
      expect(text).not.toContain(secret);
  });

  it("variant independent_evidence: the correction stands on the mail alone", async () => {
    await seedEvidence(w.db.admin, w.owner(), source.sources[2] as (typeof source.sources)[number]);
    await w.db.admin.query(
      `insert into knowledge.edge_basis (tenant_id, decision_id, evidence_id, role) values ($1, $2, $3, 'supports')`,
      [w.owner().tenant, decisions["NW-D1"], w.id("evidence/NW-S3")],
    );
    await check(source.variants.independent_evidence.queries, source.versions);
    expect(JSON.stringify(await w.ask(REVIEW_DAY.predicate))).not.toContain(w.id("evidence/NW-S2"));
    await w.db.admin.query("delete from knowledge.edge_basis where evidence_id = $1", [w.id("evidence/NW-S3")]);
    await w.revoke("NW-S2", "available");
  });

  it("variant chained_correction: each source withdrawn in turn gives one row for each query", async () => {
    const chain = source.variants.chained_correction_first_source_revoked;
    await seedEvidence(w.db.admin, w.owner(), chain.sources_added[0] as (typeof source.sources)[number]);
    const current = await w.ask(REVIEW_DAY.predicate, { effective_at: "2027-02-22T12:00:00-05:00" });
    const result = await w.confirm(w.db.app, {
      at: T3,
      predicate: REVIEW_DAY.predicate,
      expected: current.version_id,
      assertions: [{ value: "Tuesday", from: FEB(15) }],
      evidence: [w.id("evidence/NW-S4")],
    });
    if (result.outcome !== "committed") throw new Error(JSON.stringify(result));
    decisions["NW-D2"] = result.data.decision_id;
    expect(plain(await w.rows("stored", REVIEW_DAY.predicate))).toEqual(published(chain.versions_before_revocation));
    expect(await w.rows("stored", REVIEW_DAY.predicate)).toEqual(await w.rows("replay", REVIEW_DAY.predicate));
    await check(chain.queries_before_revocation, chain.versions_before_revocation);

    for (const variant of [chain, ...chain.other_revocations]) {
      await w.revoke(variant.revoked_source);
      expect(plain(await w.rows("replay", REVIEW_DAY.predicate))).toEqual(
        published(variant.visible_versions_after_rebuild),
      );
      await check(variant.queries, variant.visible_versions_after_rebuild);
      await w.revoke(variant.revoked_source, "available");
    }
  });

  it("a person can correct what is visible after a withdrawal", async () => {
    await w.revoke("NW-S2");
    const visible = await w.ask(REVIEW_DAY.predicate, { effective_at: "2027-02-10T12:00:00-05:00" });
    expect(visible.value?.text).toBe("Friday");
    const result = await w.confirm(w.db.app, {
      at: "2027-02-23T12:00:00-05:00",
      predicate: REVIEW_DAY.predicate,
      expected: visible.version_id,
      assertions: [{ value: "Wednesday", from: FEB(9), to: FEB(12) }],
    });
    expect(result.outcome).toBe("committed");
    const on = async (day: number) =>
      (await w.ask(REVIEW_DAY.predicate, { effective_at: `2027-02-${day}T12:00:00-05:00` })).value?.text;
    expect([await on(10), await on(13), await on(22)]).toEqual(["Wednesday", "Friday", "Tuesday"]);
  });

  it("a correction without a source rests on the statement of the person", async () => {
    const { support } = await w.ask(REVIEW_DAY.predicate, { effective_at: "2027-02-10T12:00:00-05:00" });
    expect(support).toEqual([
      { evidence: expect.any(String), kind: "user_statement", locator: null },
      { decision: expect.any(String) },
    ]);
  });
});

describe("FX-NORTHWIND, a fact with several values", () => {
  const w = useNorthwind("channels");
  const variant = northwind().variants.multi_valued_value_replaced;
  const { predicate } = variant.fact_key;
  const from = FEB(1);
  const at = "2027-02-01T09:00:00-05:00";

  async function check(
    expected: (query: (typeof variant.queries)[number]) => string[] | undefined,
    queries = variant.queries,
  ) {
    for (const query of queries) {
      const answer = await w.ask(predicate, query);
      const label = `${query.effective_at} as known ${query.known_at}`;
      expect([label, answer.values?.map((value) => value.text)]).toEqual([label, expected(query)]);
    }
  }

  it("replacing one value removes it from the corrected day on and keeps the others", async () => {
    for (const [name, value] of [
      ["MV-V1", "Phone"],
      ["MV-V2", "Email"],
    ] as const) {
      await seedRecording(w.db.admin, w.owner(), { predicate, single: false }, { id: name, value, from, at }, [
        w.id("evidence/NW-S1"),
      ]);
    }
    await seedEvidence(w.db.admin, w.owner(), variant.sources_added[0] as (typeof variant.sources_added)[number]);
    const result = await w.confirm(w.db.app, {
      at: T2,
      predicate,
      expected: w.id("MV-V1"),
      assertions: [{ value: "Video", from: FEB(8) }],
      evidence: [w.id("evidence/MV-S2")],
    });
    expect(result.outcome).toBe("committed");
    expect(plain(await w.rows("stored", predicate))).toEqual(published(variant.versions_before_revocation));
    expect(await w.rows("stored", predicate)).toEqual(await w.rows("replay", predicate));
    await check((query) => query.expected_values);
  });

  it("the old value stands again when the only source of the correction is withdrawn", async () => {
    await w.revoke("MV-S2");
    await check((query) => query.expected_values_after_revocation);
    expect(JSON.stringify(await w.ask(predicate))).not.toContain("Video");
    await w.revoke("MV-S2", "available");
  });

  it("a correction to a value that is already there gives this value once", async () => {
    await seedEvidence(w.db.admin, w.owner(), {
      ...{ id: "MV-S3", kind: "mail_reference", source: "SRC-A-OUTLOOK", observed_at: "2027-02-19T09:30:00-05:00" },
    });
    const { values } = await w.ask(predicate, { effective_at: "2027-02-16T12:00:00-05:00" });
    const result = await w.confirm(w.db.app, {
      at: T3,
      predicate,
      expected: values?.find((value) => value.text === "Video")?.version_id ?? null,
      assertions: [{ value: "Email", from: FEB(15) }],
      evidence: [w.id("evidence/MV-S3")],
    });
    expect(result.outcome).toBe("committed");
    await check((query) => query.expected_values, variant.second_correction.queries);
    expect(await w.rows("stored", predicate)).toEqual(await w.rows("replay", predicate));
  });
});

type Conflict = {
  base: { value: string; valid_from: string; recorded_at: string };
  sequential_case: {
    versions_after: Version[];
    queries: Omit<Query, "expected_support">[];
    expected_counts: { confirmed_versions_current_in_knowledge_time: number; decisions_recorded: number };
  };
  reverse_order_case: { versions_after: Version[]; queries: Omit<Query, "expected_support">[] };
};

describe("FX-TWO-CLOCK-CONFLICT", () => {
  const w = useNorthwind("conflict");
  const fixture = loadFixtures().get("FX-TWO-CLOCK-CONFLICT") as unknown as Conflict;
  const edge: Edge = { predicate: "status_report_day", single: true };
  const correct = (client: pg.Client, at: string, expected: string | null, value: string) =>
    w.confirm(client, {
      ...{ at, predicate: edge.predicate, expected },
      assertions: [{ value, from: "2027-03-08T00:00:00-05:00" }],
    });
  const base = (name: string, value = edge) =>
    seedRecording(
      w.db.admin,
      w.owner(),
      value,
      { id: name, value: fixture.base.value, from: fixture.base.valid_from, at: fixture.base.recorded_at },
      [w.id("evidence/NW-S1")],
    );
  const answers = async (predicate: string, queries: Omit<Query, "expected_support">[]) => {
    for (const { expected_answer, ...query } of queries) {
      const { value } = await w.ask(predicate, { effective_at: query.effective_at, known_at: query.known_at });
      expect([query.effective_at, query.known_at, value?.text ?? "not recorded"]).toEqual([
        ...[query.effective_at, query.known_at, expected_answer],
      ]);
    }
  };

  it("a correction against an older version is refused with the current one and writes nothing", async () => {
    await base("TC-V1");
    const first = await correct(w.db.app, "2027-03-09T11:00:00-05:00", w.id("TC-V1"), "Thursday");
    expect(first.outcome).toBe("committed");
    const before = await w.rows("stored", edge.predicate);
    const second = await correct(w.db.app, "2027-03-09T11:00:05-05:00", w.id("TC-V1"), "Tuesday");
    if (second.outcome !== "stale_version") throw new Error(second.outcome);
    expect(second.current_fact).toMatchObject({ value: { text: "Thursday", normalized: { weekday: 4 } } });
    expect(await w.rows("stored", edge.predicate)).toEqual(before);
    const third = await correct(
      w.db.app,
      "2027-03-09T11:05:00-05:00",
      second.current_fact?.version_id ?? null,
      "Tuesday",
    );
    expect(third.outcome).toBe("committed");
    expect(plain(await w.rows("stored", edge.predicate))).toEqual(published(fixture.sequential_case.versions_after));
    const { rows } = await w.db.admin.query(
      `select count(*)::int as decisions, (select count(*)::int from knowledge.edge_version
         where edge_id = $1 and superseded_at is null) as current from knowledge.decision`,
      [w.id(`edge/${edge.predicate}`)],
    );
    expect(rows[0]).toEqual({
      decisions: fixture.sequential_case.expected_counts.decisions_recorded,
      current: fixture.sequential_case.expected_counts.confirmed_versions_current_in_knowledge_time,
    });
    await answers(edge.predicate, fixture.sequential_case.queries);
  });

  it("one decision can set two periods of a fact that is already recorded", async () => {
    const predicate = "two_periods";
    await base("TC-P1", { predicate, single: true });
    const result = await w.confirm(w.db.app, {
      ...{ at: "2027-03-09T11:00:00-05:00", predicate, expected: w.id("TC-P1") },
      assertions: [
        { value: "Thursday", from: "2027-03-08T00:00:00-05:00", to: "2027-03-15T00:00:00-04:00" },
        { value: "Tuesday", from: "2027-03-22T00:00:00-04:00" },
      ],
    });
    expect(result.outcome).toBe("committed");
    const stored = await w.rows("stored", predicate);
    expect(stored.map((row) => row.value_text)).toEqual(["Wednesday", "Thursday", "Tuesday", "Wednesday", "Wednesday"]);
    expect(stored).toEqual(await w.rows("replay", predicate));
  });

  it("an earlier version of the fact is not the current one of the corrected days", async () => {
    // Wednesday until 8 March is still current, and nothing that a person sees for the days from 8 March on.
    const { version_id } = await w.ask(edge.predicate, { effective_at: "2027-03-05T12:00:00-05:00" });
    const result = await correct(w.db.app, "2027-03-09T12:00:00-05:00", version_id, "Friday");
    expect(result).toMatchObject({ outcome: "stale_version", current_fact: { value: { text: "Tuesday" } } });
  });

  it("of two corrections at the same moment exactly one commits, ten times in a row", async () => {
    const other = await w.db.connect("aidar_app");
    for (let round = 1; round <= 10; round += 1) {
      const predicate = `round_${"x".repeat(round)}`;
      await base(`TC-R${round}`, { predicate, single: true });
      const at = `2027-03-09T11:00:${String(round).padStart(2, "0")}-05:00`;
      const send = (client: pg.Client, value: string) =>
        w.confirm(client, {
          ...{ at, predicate, expected: w.id(`TC-R${round}`) },
          assertions: [{ value, from: "2027-03-08T00:00:00-05:00" }],
        });
      const results = await Promise.all([send(w.db.app, "Thursday"), send(other, "Tuesday")]);
      expect(results.map((result) => result.outcome).sort()).toEqual(["committed", "stale_version"]);
      const winner = results[0]?.outcome === "committed" ? "Thursday" : "Tuesday";
      expect(results.find((result) => result.outcome === "stale_version")).toMatchObject({
        current_fact: { value: { text: winner } },
      });
      expect((await w.rows("stored", predicate)).map((row) => row.value_text).sort()).toEqual(
        [winner, "Wednesday", "Wednesday"].sort(),
      );
    }
  });

  it("of two first records of one fact exactly one commits", async () => {
    const other = await w.db.connect("aidar_app");
    const send = (client: pg.Client, value: string) =>
      w.confirm(client, {
        ...{ at: "2027-03-09T11:00:00-05:00", predicate: "steering_room", expected: null },
        assertions: [{ value, from: "2027-03-08T00:00:00-05:00" }],
      });
    const results = await Promise.all([send(w.db.app, "Room 1"), send(other, "Room 2")]);
    expect(results.map((result) => result.outcome).sort()).toEqual(["committed", "stale_version"]);
  });

  it("two reports in the wrong order stay disputed until one review sets both dates", async () => {
    const steering: Edge = { predicate: "steering_meeting_day", single: true };
    const reports = [
      { id: "RO-LATE", value: "Thursday", from: null, at: "2027-03-22T09:00:00-04:00", observed: "2027-03-20" },
      {
        id: "RO-EARLY",
        value: "Wednesday",
        from: "2027-03-08T00:00:00-05:00",
        at: "2027-03-22T09:05:00-04:00",
        observed: "2027-03-10",
      },
    ];
    for (const report of reports) {
      const evidence = await seedEvidence(w.db.admin, w.owner(), {
        ...{ id: report.id, kind: "mail_reference", source: "SRC-A-OUTLOOK" },
        observed_at: `${report.observed}T12:00:00-05:00`,
      });
      await seedRecording(w.db.admin, w.owner(), steering, report, [evidence], {
        state: "disputed",
        valid_from_state: report.from === null ? "unknown" : "known",
      });
    }
    const before = await w.ask(steering.predicate, {}, w.owner(), "2027-03-22T12:00:00-04:00");
    expect(before.answer_state).toBe("not_recorded");
    expect(before.contrary.map((report) => report.evidence).sort()).toEqual(
      ["RO-LATE", "RO-EARLY"].map((name) => w.id(`evidence/${name}`)).sort(),
    );
    const result = await w.confirm(w.db.app, {
      ...{ at: "2027-03-23T10:00:00-04:00", predicate: steering.predicate, expected: null },
      assertions: [
        {
          value: "Wednesday",
          from: "2027-03-08T00:00:00-05:00",
          to: "2027-03-22T00:00:00-04:00",
          evidence: [w.id("evidence/RO-EARLY")],
        },
        { value: "Thursday", from: "2027-03-22T00:00:00-04:00", evidence: [w.id("evidence/RO-LATE")] },
      ],
    });
    expect(result.outcome).toBe("committed");
    const confirmed = await w.rows("stored", steering.predicate);
    expect(plain(confirmed)).toEqual(published(fixture.reverse_order_case.versions_after));
    expect(confirmed).toEqual(await w.rows("replay", steering.predicate));
    await answers(steering.predicate, fixture.reverse_order_case.queries);
  });
});

describe("the rows of a fact", () => {
  const w = useNorthwind("rows");
  const user = () => w.as(w.owner(), "rest:reviewClaim");

  it("a version is closed once, at the instant of its decision, and nothing else of it can change", async () => {
    const result = await w.confirm(w.db.app, {
      ...{ at: T2, predicate: REVIEW_DAY.predicate, expected: w.id("NW-V1") },
      assertions: [{ value: "Monday", from: FEB(8) }],
    });
    if (result.outcome !== "committed") throw new Error();
    await asPrincipal(w.db.app, user(), async () => {
      const change = (column: string, value: string) =>
        errorOf(w.db.app, `update knowledge.edge_version set ${column} = $1 where edge_id = $2`, [
          ...[value, w.id(`edge/${REVIEW_DAY.predicate}`)],
        ]);
      for (const column of ["value_text", "valid_from", "valid_to", "recorded_at", "superseded_at", "state"]) {
        expect([column, await change(column, T3)]).toEqual([column, "42501"]);
      }
      expect(await change("closed_by_decision", result.data.decision_id)).toBe("23514");
    });
    for (const [table, key] of [
      ["edge_version", "edge_id"],
      ["decision", "decision_id"],
      ["typed_edge", "edge_id"],
    ]) {
      await asPrincipal(w.db.app, user(), async () => {
        expect(await errorOf(w.db.app, `delete from knowledge.${table} where ${key} is not null`)).toBe("42501");
      });
    }
  });

  it("a value or an entity about somebody's health never hangs on a fact without the marker", async () => {
    const node = randomUUID();
    const { tenant, self, account } = w.owner();
    await w.db.admin.query(
      "insert into knowledge.node (tenant_id, node_id, kind, health_subject_id) values ($1, $2, 'condition', $3)",
      [tenant, node, self],
    );
    const edge = `insert into knowledge.typed_edge (tenant_id, from_node_id, predicate, single_valued, to_node_id)
      values ($1, $2, 'related_to', false, $3) returning health_subject_id`;
    for (const ends of [
      [node, w.id("ENT-NORTHWIND")],
      [w.id("ENT-NORTHWIND"), node],
    ]) {
      const { rows } = await w.db.admin.query(edge, [tenant, ...ends]);
      expect(rows[0].health_subject_id).toBe(self);
    }
    const version = `insert into knowledge.edge_version (tenant_id, edge_id, single_valued, state, object_node_id, valid_from, actor_id,
      rule_version, grant_epoch, receipt_id) values ($1, $2, true, 'disputed', $3, now(), $4, 'kg-1', 1, $5)`;
    await expect(
      w.db.admin.query(version, [tenant, w.id(`edge/${REVIEW_DAY.predicate}`), node, account, randomUUID()]),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("an unknown start is reported as indeterminate, never as an answer", async () => {
    const edge: Edge = { predicate: "contact_room", single: true };
    const [known, unsure] = ["NW-S1", "NW-S5"].map((name) => w.id(`evidence/${name}`)) as [string, string];
    await seedEvidence(w.db.admin, w.owner(), {
      ...{ id: "NW-S5", kind: "user_statement", observed_at: "2027-02-10T09:00:00-05:00" },
    });
    await seedRecording(
      w.db.admin,
      w.owner(),
      edge,
      { id: "CR-1", value: "Room 1", from: FEB(1), at: "2027-02-01T09:00:00-05:00" },
      [known],
    );
    await seedRecording(
      w.db.admin,
      w.owner(),
      edge,
      { id: "CR-2", value: "Room 2", from: null, to: FEB(20), at: "2027-02-10T09:00:00-05:00" },
      [unsure],
      { valid_from_state: "unknown" },
    );
    const state = async (effective_at: string, known_at = LATER) => {
      const answer = await w.ask(edge.predicate, { effective_at, known_at });
      return [answer.answer_state, answer.value?.text, answer.contrary.length];
    };
    expect(await state("2027-02-11T12:00:00-05:00")).toEqual(["indeterminate", "Room 1", 1]);
    expect(await state("2027-02-21T12:00:00-05:00")).toEqual(["resolved", "Room 1", 0]); // after the known end
    expect(await state("2027-02-11T12:00:00-05:00", "2027-02-09T12:00:00-05:00")).toEqual(["resolved", "Room 1", 0]);
    await w.revoke("NW-S5");
    expect(await state("2027-02-11T12:00:00-05:00")).toEqual(["resolved", "Room 1", 0]);
  });

  it("evidence against the answer is reported as a conflict", async () => {
    await seedEvidence(w.db.admin, w.owner(), {
      ...{ id: "NW-S6", kind: "mail_reference", source: "SRC-A-OUTLOOK", observed_at: "2027-02-10T09:00:00-05:00" },
    });
    await w.db.admin.query(
      `insert into knowledge.edge_basis (tenant_id, edge_id, edge_version_id, evidence_id, role)
       values ($1, $2, $3, $4, 'contradicts')`,
      [w.owner().tenant, w.id("edge/contact_room"), w.id("CR-1"), w.id("evidence/NW-S6")],
    );
    const answer = await w.ask("contact_room", { effective_at: "2027-02-11T12:00:00-05:00" });
    expect(answer).toMatchObject({ answer_state: "conflicting", value: { text: "Room 1" } });
    expect(answer.contrary).toEqual([{ evidence: w.id("evidence/NW-S6"), kind: "mail_reference", locator: null }]);
  });

  it("nothing is known of the future: a later knowledge date is answered with what is known now", async () => {
    const answer = await w.ask("contact_room", { known_at: "2030-01-01T00:00:00Z" });
    expect(instant(answer.clocks_used.known_at)).toBe(instant(LATER));
  });

  it("gives the versions page by page, and refuses a page of an earlier state", async () => {
    const predicate = "many_versions";
    let expected: string | null = null;
    for (let i = 0; i < 27; i += 1) {
      const at = new Date(Date.UTC(2027, 1, 13, 12, i)).toISOString();
      const from = new Date(Date.UTC(2027, 1, 1 + i, 5)).toISOString();
      const result = await w.confirm(w.db.app, {
        ...{ at, predicate, expected },
        assertions: [{ value: `Value ${i}`, from }],
      });
      expect(result.outcome).toBe("committed");
      expected = (await w.ask(predicate, { effective_at: "2027-03-10T12:00:00-05:00" })).version_id;
    }
    type Page = { outcome?: string; data: Answer; next_cursor: string | null };
    const page = (cursor?: string | null) =>
      w.call<Page>(
        w.db.app,
        w.as(w.owner(), "rest:getHistory"),
        "api.get_history",
        {
          ...{ entity_id: w.id("ENT-NORTHWIND"), predicate, cursor },
        },
        { now: LATER },
      );
    const first = await page();
    const second = await page(first.next_cursor);
    expect([first.data.versions.length, second.data.versions.length, second.next_cursor]).toEqual([50, 3, null]);
    const all = [...first.data.versions, ...second.data.versions];
    expect(new Set(all.map((v) => JSON.stringify(v))).size).toBe(53);
    await w.confirm(w.db.app, {
      ...{ at: "2027-02-14T12:00:00Z", predicate, expected },
      assertions: [{ value: "Last", from: "2027-03-20T00:00:00-04:00" }],
    });
    expect((await page(first.next_cursor)).outcome).toBe("stale_cursor");
    expect((await page("nonsense")).outcome).toBe("stale_cursor");
  });
});

/** Mulberry32: the same numbers in every run, and the seed is part of a failure. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("generated facts with withdrawn sources", () => {
  const w = useNorthwind("generated");
  const SEED = 20270212;
  const FACTS = 60;

  it("give at most one row for each value, the one that an independent rule names", async () => {
    const next = random(SEED);
    const pick = (n: number) => Math.floor(next() * n);
    const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n, 5)).toISOString();
    type Known = {
      key: string;
      value: string;
      polarity: boolean;
      from: string;
      to: string | null;
      at: string;
      source: string;
    };
    let checked = 0;
    for (let f = 0; f < FACTS; f += 1) {
      const single = f % 2 === 0;
      const predicate = `fact_${String.fromCharCode(97 + Math.floor(f / 26), 97 + (f % 26))}`;
      const values = ["A", "B", "C", "D"];
      const assertions: Known[] = [];
      const record = async (value: string, from: number, to: number | null, at: string) => {
        const source = await seedEvidence(w.db.admin, w.owner(), {
          ...{ id: `G/${f}/${assertions.length}`, kind: "user_statement", observed_at: at },
        });
        return { value, from: day(from), to: to === null ? null : day(to), at, source };
      };
      const first = await record("A", 0, null, day(0));
      await seedRecording(w.db.admin, w.owner(), { predicate, single }, { id: `G/${f}`, ...first }, [first.source]);
      assertions.push({ ...first, key: single ? "" : "A", polarity: true });

      for (let c = 1, corrections = 1 + pick(5); c <= corrections; c += 1) {
        const at = day(c);
        const start = pick(40);
        const made = await record(values[pick(4)] as string, start, next() < 0.5 ? null : start + 1 + pick(15), at);
        const middle = new Date((Date.parse(made.from) + Date.parse(made.to ?? day(start + 1))) / 2).toISOString();
        const now = await w.ask(predicate, { effective_at: middle, known_at: at }, w.owner(), at);
        const seen = single
          ? now.version_id
            ? [{ version_id: now.version_id, text: now.value?.text }]
            : []
          : (now.values ?? []);
        const old = seen.length > 0 ? seen[pick(seen.length)] : undefined;
        const result = await w.confirm(w.db.app, {
          ...{ at, predicate, expected: old?.version_id ?? null },
          assertions: [{ value: made.value, from: made.from, to: made.to }],
          evidence: [made.source],
        });
        if (result.outcome !== "committed") {
          // Another version covers a part of the days that were corrected. A person would look at it first.
          expect([SEED, f, c, old]).toEqual([SEED, f, c, undefined]);
          continue;
        }
        if (!single && old && old.text !== made.value) {
          assertions.push({ ...made, key: old.text as string, value: old.text as string, polarity: false });
        }
        assertions.push({ ...made, key: single ? "" : made.value, polarity: true });
      }
      expect([f, await w.rows("stored", predicate)]).toEqual([f, await w.rows("replay", predicate)]);

      const revoked = new Set(assertions.filter(() => next() < 0.33).map((a) => a.source));
      await w.db.admin.query("update source.evidence set availability = 'revoked' where evidence_id = any ($1)", [
        [...revoked],
      ]);
      for (let q = 0; q < 15; q += 1) {
        const [effective, known] = [day(pick(45) + 0.5), day(pick(8) + 0.5)];
        // The rule, written without any segment: for each value the latest supported assertion that covers the day.
        const latest = new Map<string, Known>();
        for (const a of assertions) {
          const covers = a.from <= effective && (a.to === null || effective < a.to);
          if (!revoked.has(a.source) && a.at <= known && covers) latest.set(a.key, a);
        }
        const expected = [...latest.values()]
          .filter((a) => a.polarity)
          .map((a) => a.value)
          .sort();
        const { rows } = await w.db.admin.query(
          "select value_text from knowledge.resolve($1, $2, $3) order by value_text",
          [w.id(`edge/${predicate}`), effective, known],
        );
        expect([SEED, f, effective, known, rows.map((row) => row.value_text)]).toEqual([
          SEED,
          f,
          effective,
          known,
          expected,
        ]);
        checked += 1;
      }
    }
    expect(checked).toBe(FACTS * 15);
  }, 60_000);
});
