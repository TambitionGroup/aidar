// PA-01: what an AI client read in a file (API contract 07, Fields of the findings; Data Design 08, A file that waits in a
// general Inbox, rules 3, 4 and 7).
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { HEALTH, hex, INBOX, inbox, minutes, START, type Who } from "./inbox-run.ts";
import { idOf } from "./seed.ts";
import { callApi, useDatabase } from "./suite.ts";
import type { Any } from "./sweeper.ts";

const db = useDatabase("inbox_findings");
let box: Awaited<ReturnType<typeof inbox>>;
let plain: Who;
let doctor: Who;
beforeAll(async () => {
  box = await inbox(db);
  plain = await box.client();
  const both = [box.person("U-A1"), box.person("S-A3")];
  doctor = await box.client({ read: both, add: both });
});
const document = (more: object = {}) => ({
  ...{ kind: "document", locator: { page: 1 } },
  document: { title: "Warranty", domain: "shopping", on: "2027-02-01", precision: "day", ...more },
});
const renewal = (instance_ref: string, more: object = {}) => ({
  ...{ kind: "event", locator: { page: 1 } },
  event: { kind: "policy_renewal", instance_ref, term_end: "2027-06-01", state: "proposed", ...more },
});
const mark = { kind: "critical_result", source_words: "CRITICAL", locator: { page: 1 } };
/** Puts a file into a folder and claims it. */
async function claimed(ref: string, { who = plain, ...more }: Any = {}): Promise<Any> {
  await box.place(ref, more);
  const { data } = await box.claim(who, { intake_id: (await box.entry(ref)).intake_id });
  if (data.disposition !== "leased") throw new Error(JSON.stringify(data));
  return data;
}
const filings = async (ref: string) =>
  (
    await db.admin.query(
      `select f.filing_id, f.title_label, f.domain_class, f.health_subject_id, r.revision_ref from source.filing f
       join source.item_revision r using (tenant_id, item_revision_id) join source.drive_item d using (tenant_id, drive_item_id)
       where d.native_item_ref = $1 order by r.revision_no`,
      [ref],
    )
  ).rows;

describe("a file that was read", () => {
  it("is filed as a document, and every member sees it from then on", async () => {
    const lease = await claimed("warranty");
    const answer = await box.submit(plain, lease, { findings: [document()] });
    const [filed] = await filings("warranty");
    expect(answer).toEqual({
      outcome: "committed",
      data: {
        ...{
          receipt_id: expect.any(String),
          committed_at: expect.any(String),
          intake_id: lease.intake_id,
          row_version: 3,
        },
        ...{ disposition: "filed", results: [{ kind: "document", disposition: "filed", id: filed.filing_id }] },
      },
    });
    expect(filed).toMatchObject({ title_label: "Warranty", domain_class: "shopping", health_subject_id: null });
    expect(await box.entry("warranty")).toMatchObject({
      ...{ state: "closed", closed_as: "filed", item_owner: null, evidence_owner: [null], lease_verifier: null },
    });
    expect(await box.claim(plain, { intake_id: lease.intake_id })).toMatchObject({
      data: { because: "already_filed", filed_as: filed.filing_id },
    });
  });

  it("makes an event when it names one", async () => {
    const lease = await claimed("renewal");
    const { data } = await box.submit(plain, lease, {
      findings: [renewal(randomUUID(), { quote: { amount: "1200.00", currency: "CAD" } })],
    });
    expect(data).toMatchObject({
      disposition: "filed",
      results: [{ kind: "event", disposition: "created", id: expect.any(String) }],
    });
    expect(await box.entry("renewal")).toMatchObject({ state: "closed", closed_as: "event_entry", item_owner: null });
    const shown = (await box.list(undefined, "recent")).data.items.find((x: Any) => x.intake_id === lease.intake_id);
    expect(shown.filed_as).toEqual({ kind: "event", id: data.results[0].id });
  });

  it("says nothing to record, and stays private", async () => {
    const lease = await claimed("nothing");
    expect((await box.submit(plain, lease)).data).toMatchObject({ disposition: "nothing_to_record", results: [] });
    expect(await box.entry("nothing")).toMatchObject({
      state: "closed",
      closed_as: "no_action",
      item_owner: box.a.account,
    });
    expect(await box.claim(plain, { intake_id: lease.intake_id })).toMatchObject({ data: { because: "closed" } });
  });

  it("is filed as the next revision of the same record when a new revision was read", async () => {
    await box.submit(plain, await claimed("grows"), { findings: [document()] });
    const [first] = await filings("grows");
    const lease = await claimed("grows", { revision: "r2", now: minutes(5) });
    expect(lease.filed_as).toBe(first.filing_id);
    const { data } = await box.submit(plain, lease, { findings: [document({ title: "Longer warranty" })] });
    expect(data.results).toMatchObject([{ kind: "document", disposition: "revised" }]);
    expect((await filings("grows")).map((x: Any) => [x.revision_ref, x.title_label])).toEqual([
      ["r1", "Warranty"],
      ["r2", "Longer warranty"],
    ]);
  });

  it("in a health folder is filed with the marker of its person", async () => {
    const lease = await claimed("blood", { binding: HEALTH, who: doctor });
    await box.submit(
      doctor,
      lease,
      { findings: [document({ title: "Blood test", domain: "health" })], health_found: true },
      { words: [0] },
    );
    expect(await filings("blood")).toMatchObject([{ domain_class: "health", health_subject_id: box.person("U-A1") }]);
  });
});

describe("a file about health that nobody has sorted", () => {
  const held = async (ref: string, who: Who, reason: string, more: object, words: number[] = []) => {
    const lease = await claimed(ref, { who });
    const answer = await box.submit(who, lease, more, { words });
    expect(answer).toMatchObject({
      outcome: "held",
      data: { intake_id: lease.intake_id, disposition: "held", reason },
    });
    expect(await filings(ref)).toEqual([]);
    expect(await box.entry(ref)).toMatchObject({
      ...{ state: "hold", held_reason: "owner_needed", question: "whose", lease_verifier: null },
      ...{
        item_person: box.person("U-A1"),
        health_subject_id: box.person("U-A1"),
        evidence_person: [box.person("U-A1")],
      },
    });
    return answer.data;
  };
  it("waits for its person, whichever way the reading says it, and nothing of it is stored", async () => {
    const data = await held("found", plain, "no_health_right", { findings: [document()], health_found: true });
    expect(data.results).toEqual([{ kind: "document", disposition: "held", id: null, reason: "no_health_right" }]);
    await held("found-2", doctor, "owner_needed", { findings: [document()], health_found: true });
    await held("domain", doctor, "owner_needed", { findings: [document({ domain: "health" })] });
    await held("title", plain, "no_health_right", { findings: [document({ title: "Blood test" })] }, [0]);
    const { rows } = await db.admin.query("select 1 from ops.receipt where result::text ~* 'blood|warranty'");
    expect(rows).toEqual([]);
  });

  it("is not asked about again after the answer that it is about nobody's health", async () => {
    await box.place("sorted");
    const { intake_id } = await box.entry("sorted");
    await box.decide(intake_id, { answer: "sort", subject: box.person("U-A1"), health: false, expected_version: 1 });
    const lease = (await box.claim(plain, { intake_id })).data;
    expect(await box.submit(plain, lease, { findings: [document({ domain: "health" })] })).toEqual({
      outcome: "invalid",
      issues: [{ path: ["findings", 0, "document", "domain"], reason: "issue.sorted_by_person" }],
    });
    const answer = await box.submit(
      plain,
      lease,
      { findings: [document({ title: "Blood test" })], health_found: true },
      { words: [0] },
    );
    expect(answer.data.disposition).toBe("filed");
  });

  it("is read on by a client with the right after the person said whose it is", async () => {
    await box.place("for-child");
    const { intake_id } = await box.entry("for-child");
    await box.decide(intake_id, { answer: "sort", subject: box.person("S-A3"), health: true, expected_version: 1 });
    const lease = (await box.claim(doctor, { intake_id })).data;
    await box.submit(doctor, lease, { findings: [document({ domain: "health" })], health_found: true });
    expect(await filings("for-child")).toMatchObject([{ health_subject_id: box.person("S-A3") }]);
  });
});

describe("a file that was not read to its end", () => {
  /** What the destination offers once every lease has run out, file by file. */
  async function offered() {
    const files: string[] = [];
    for (;;) {
      const { data } = await box.claim(plain, { destination: box.id(`${INBOX}/personal`) }, { now: minutes(50) });
      if (data.because === "nothing_waits") return files;
      files.push(data.provider_ref);
    }
  }
  it("files nothing, is not offered again, and is given to somebody who names it", async () => {
    const lease = await claimed("half");
    const answer = await box.submit(plain, lease, { pages: { total: 9, read: 4 }, findings: [document()] });
    expect(answer).toMatchObject({
      outcome: "held",
      data: { reason: "pages_missing", results: [{ kind: "document", disposition: "held", reason: "pages_missing" }] },
    });
    expect(await filings("half")).toEqual([]);
    expect(await box.entry("half")).toMatchObject({ state: "partial", page_coverage: { total: 9, read: 4 } });
    expect(await offered()).not.toContain("half");
    expect((await box.claim(plain, { provider_ref: "half" })).data.disposition).toBe("leased");
  });

  it("of which no page is counted is not read either, and is not closed with nothing to record", async () => {
    const lease = await claimed("uncounted");
    const answer = await box.submit(plain, lease, { pages: { total: 0, read: 0 }, findings: [] });
    expect(answer).toMatchObject({ outcome: "held", data: { reason: "pages_missing" } });
    expect(await box.entry("uncounted")).toMatchObject({ state: "partial" });
    expect((await box.claim(plain, { provider_ref: "uncounted" })).data.disposition).toBe("leased");
  });

  it("is kept with the reason when nothing could be read", async () => {
    const lease = await claimed("locked");
    const answer = await box.submit(plain, lease, { pages: { total: null, read: 0 }, cannot_read: "protected" });
    expect(answer).toMatchObject({ outcome: "held", data: { reason: "cannot_read", results: [] } });
    expect(await box.entry("locked")).toMatchObject({ state: "hold", held_reason: "protected", question: null });
    expect(await offered()).not.toContain("locked");
    expect((await box.claim(plain, { provider_ref: "locked" })).data.disposition).toBe("leased");
  });
});

describe("an urgent mark", () => {
  it("has a line of its own and is taken also when pages are missing", async () => {
    const lease = await claimed("urgent", { binding: HEALTH, who: doctor });
    const { data } = await box.submit(doctor, lease, {
      ...{ pages: { total: 3, read: 1 }, findings: [{ ...document({ domain: "health" }), urgent_mark: mark }] },
    });
    expect(data.results).toMatchObject([
      { kind: "urgent_mark", disposition: "noted", notice_id: expect.any(String) },
      { kind: "document", disposition: "held", reason: "pages_missing" },
    ]);
  });

  it("without a person waits by itself, and the file waits for its person", async () => {
    const lease = await claimed("whose-mark");
    const { data } = await box.submit(plain, lease, {
      findings: [{ kind: "urgent_mark", urgent_mark: mark }],
      health_found: true,
    });
    expect(data).toMatchObject({
      reason: "no_health_right",
      results: [{ kind: "urgent_mark", disposition: "held", reason: "no_health_right" }],
    });
    const { rows } = await db.admin.query(
      "select 1 from ops.exception where kind = 'marked_urgent_unplaced' and source_ref = 'whose-mark'",
    );
    expect(rows).toHaveLength(1);
  });

  it("that is wrong refuses everything, so that nothing is stored in part", async () => {
    const lease = await claimed("wrong-mark", { binding: HEALTH, who: doctor });
    const wrong = { ...mark, locator: {} };
    expect(
      await box.submit(doctor, lease, { findings: [document(), { kind: "urgent_mark", urgent_mark: wrong }] }),
    ).toEqual({
      outcome: "invalid",
      issues: [{ path: ["findings", 1, "urgent_mark", "locator"], reason: "issue.missing" }],
    });
    expect((await box.entry("wrong-mark")).state).toBe("claimed");
  });
});

describe("the lease", () => {
  const ended = { outcome: "invalid", issues: [{ path: ["lease"], reason: "issue.lease_ended" }] };
  it("is needed, and only the newest of the client counts, until its time is over", async () => {
    const key = hex();
    await box.place("leased");
    const { intake_id } = await box.entry("leased");
    const old = (await box.claim(plain, { intake_id }, { key })).data;
    const lease = (await box.claim(plain, { intake_id }, { key })).data;
    expect(await box.submit(plain, old, {})).toEqual(ended);
    expect(await box.submit(doctor, lease, {})).toEqual(ended);
    expect(await box.submit(plain, lease, {}, { now: minutes(31) })).toEqual(ended);
    expect((await box.submit(plain, lease, {}, { now: minutes(29) })).outcome).toBe("committed");
  });

  it("ends when the file changes or its person answers", async () => {
    const lease = await claimed("overtaken");
    await box.place("overtaken", { revision: "r2", now: minutes(5) });
    expect(await box.submit(plain, lease, {})).toEqual(ended);
    const second = (await box.claim(plain, { provider_ref: "overtaken" })).data;
    const { row_version } = await box.entry("overtaken");
    await box.decide(second.intake_id, {
      answer: "sort",
      subject: box.person("U-A1"),
      health: false,
      expected_version: row_version,
    });
    expect(await box.submit(plain, second, {})).toEqual(ended);
  });

  it("lets the same findings come twice, and stores them once", async () => {
    const lease = await claimed("twice");
    const key = hex();
    const first = await box.submit(plain, lease, { findings: [document()] }, { key });
    expect(await box.submit(plain, lease, { findings: [document()] }, { key })).toEqual({
      ...first,
      outcome: "replay",
    });
    expect(await box.submit(plain, lease, { findings: [] }, { key })).toEqual({ outcome: "conflict_key" });
    expect(await filings("twice")).toHaveLength(1);
  });
});

it("an event that comes from a file by another way ends its entry", async () => {
  await box.place("other-way");
  const input = {
    schema: "aidar.event.v1",
    request_key: hex(),
    source: { binding: box.id("SRC-A-GD1"), message_ref: "other-way", revision: "r1" },
    event: renewal(randomUUID()).event,
  };
  const answer = await callApi<Any>(
    db.app,
    [...box.user, "rest:submitEvent"],
    "api.submit_event",
    { request_key: input.request_key, fingerprint: hex(), input },
    { now: START, mode: "write" },
  );
  expect(answer.outcome).toBe("committed");
  expect(await box.entry("other-way")).toMatchObject({ state: "closed", closed_as: "event_entry", item_owner: null });
});

it("a source that is stopped meanwhile keeps the file as it is", async () => {
  const lease = await claimed("stopped");
  const set = (state: string) =>
    db.admin.query("update source.connection set state = $2 where connection_id = $1", [
      idOf(box.a.tenant, "SRC-A-GD1"),
      state,
    ]);
  await set("paused");
  expect(await box.submit(plain, lease, { findings: [document()] })).toMatchObject({
    outcome: "held",
    data: { reason: "source_unavailable", results: [{ disposition: "held", reason: "source_unavailable" }] },
  });
  await set("active");
  expect((await box.submit(plain, lease, { findings: [document()] })).data.disposition).toBe("filed");
});
