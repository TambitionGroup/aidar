// PA-01: a person answers about a file of the Inbox (API contract 05B, Data Design 08, rules 3, 4, 6 and 12), and the list.
import { beforeAll, describe, expect, it } from "vitest";
import { CHILD, HEALTH, hex, INBOX, inbox, minutes, RECEIPTS, START, type Who } from "./inbox-run.ts";
import { callApi, useDatabase } from "./suite.ts";
import { file } from "./sweeper.ts";

const db = useDatabase("inbox_decisions");
let box: Awaited<ReturnType<typeof inbox>>;
let member: Who;
beforeAll(async () => {
  box = await inbox(db);
  member = ["user", box.member.session];
});
const sort = (subject: string | undefined, health: boolean | undefined, expected_version = 1) => ({
  ...{ answer: "sort", expected_version },
  ...(subject && { subject }),
  ...(health !== undefined && { health }),
});
const item = async (ref: string, who?: Who, group?: string) => {
  const { intake_id } = await box.entry(ref);
  return (await box.list(who, group)).data.items.find((x: { intake_id: string }) => x.intake_id === intake_id);
};

describe("sorting a file", () => {
  it("as being about nobody's health shows it to every member and lets it wait for the reading", async () => {
    await box.place("plain");
    const { intake_id } = await box.entry("plain");
    expect(await box.decide(intake_id, sort(box.person("U-A1"), false))).toMatchObject({
      outcome: "committed",
      data: { intake_id, row_version: 2, disposition: "sorted", state: "received", concerns_health_of: null },
    });
    expect(await box.entry("plain")).toMatchObject({
      ...{ state: "waiting_for_processor", subject_id: box.person("U-A1"), owner_account_id: null, item_owner: null },
      evidence_owner: [null],
    });
    expect(await item("plain", member)).toMatchObject({ unsorted: false, private: false });
  });

  it("as being about the health of a person marks the file, its evidence and its entry", async () => {
    await box.place("result");
    const { intake_id } = await box.entry("result");
    expect(await box.decide(intake_id, sort(box.person("S-A3"), true))).toMatchObject({
      outcome: "committed",
      data: { concerns_health_of: box.person("S-A3"), state: "received" },
    });
    expect(await box.entry("result")).toMatchObject({
      ...{ health_subject_id: box.person("S-A3"), item_person: box.person("S-A3"), item_owner: null },
      evidence_person: [box.person("S-A3")],
    });
    expect(await item("result", member)).toBeUndefined();
  });

  it("needs both parts of the answer", async () => {
    await box.place("half");
    const { intake_id } = await box.entry("half");
    const missing = (path: string) => ({
      outcome: "invalid",
      issues: [{ path: [path], reason: "issue.owner_needed" }],
    });
    expect(await box.decide(intake_id, sort(box.person("U-A1"), undefined))).toEqual(missing("health"));
    expect(await box.decide(intake_id, sort(undefined, false))).toEqual(missing("subject"));
  });

  it("about the health of a person needs both rights for that person", async () => {
    await box.place("no-right");
    const { intake_id } = await box.entry("no-right");
    expect(await box.decide(intake_id, sort(box.person("S-A4"), true))).toEqual({ outcome: "denied" });
    expect(await box.entry("no-right")).toMatchObject({ row_version: 1, item_person: null, item_owner: box.a.account });
  });

  it("is not for another member, for whom the file is not there", async () => {
    await box.place("other-member");
    const { intake_id } = await box.entry("other-member");
    expect(await box.decide(intake_id, sort(box.person("U-A1"), false), { who: member })).toEqual({
      outcome: "not_found",
    });
  });

  it("takes an answer once, and refuses one that was given for an older version", async () => {
    await box.place("twice");
    const { intake_id } = await box.entry("twice");
    const key = hex();
    const first = await box.decide(intake_id, sort(box.person("U-A1"), false), { key });
    expect(await box.decide(intake_id, sort(box.person("U-A1"), false), { key })).toEqual({
      ...first,
      outcome: "replay",
    });
    expect(await box.decide(intake_id, sort(box.person("U-A1"), true), { key })).toEqual({ outcome: "conflict_key" });
    expect(await box.decide(intake_id, sort(box.person("U-A1"), true))).toMatchObject({
      outcome: "stale_version",
      current: { row_version: 2 },
    });
  });

  it("can be changed: what was no health is health, and the other way round", async () => {
    await box.place("changes");
    const { intake_id } = await box.entry("changes");
    await box.decide(intake_id, sort(box.person("U-A1"), false));
    await box.decide(intake_id, sort(box.person("U-A1"), true, 2));
    expect(await box.entry("changes")).toMatchObject({ row_version: 3, item_person: box.person("U-A1") });
    await box.decide(intake_id, sort(box.person("U-A1"), false, 3));
    expect(await box.entry("changes")).toMatchObject({
      item_person: null,
      health_subject_id: null,
      evidence_person: [null],
    });
  });

  it("holds for the next revision too", async () => {
    await box.place("next");
    const { intake_id } = await box.entry("next");
    await box.decide(intake_id, sort(box.person("U-A1"), false));
    await box.place("next", { revision: "r2", now: minutes(5) });
    expect(await box.entry("next")).toMatchObject({
      ...{ revision_ref: "r2", state: "waiting_for_processor", subject_id: box.person("U-A1"), owner_account_id: null },
      item_owner: null,
    });
  });
});

describe("a file that moved into a health folder", () => {
  it("is about the health of the person of that folder when a person says so", async () => {
    await box.place("moved", { binding: RECEIPTS });
    await box.place("moved", { binding: CHILD, now: minutes(5) });
    const shown = await item("moved");
    expect(shown).toMatchObject({
      ...{ state: "needs_answer", next_step: "answer" },
      question: { kind: "moved", to_folder: "Child", to_person: box.person("S-A3") },
    });
    await box.decide(shown.intake_id, sort(box.person("S-A3"), true, shown.row_version));
    expect(await box.entry("moved")).toMatchObject({
      state: "waiting_for_processor",
      question: null,
      item_person: box.person("S-A3"),
    });
    await box.place("moved", { revision: "r2", now: minutes(10) });
    expect(await box.entry("moved")).toMatchObject({ revision_ref: "r2", state: "waiting_for_processor" });
  });

  it("is not asked about again after the answer that it is about nobody's health", async () => {
    await box.place("stays", { binding: RECEIPTS });
    await box.place("stays", { binding: HEALTH, now: minutes(5) });
    const { intake_id, row_version } = await box.entry("stays");
    await box.decide(intake_id, sort(box.person("U-A1"), false, row_version));
    await box.place("stays", { revision: "r2", now: minutes(10) });
    expect(await box.entry("stays")).toMatchObject({
      revision_ref: "r2",
      state: "waiting_for_processor",
      question: null,
      item_person: null,
    });
  });
});

describe("the other answers", () => {
  it("not to read ends the entry, and the file stays private", async () => {
    await box.place("unwanted");
    const { intake_id } = await box.entry("unwanted");
    expect(await box.decide(intake_id, { answer: "not_to_read", expected_version: 1 })).toMatchObject({
      outcome: "committed",
      data: { disposition: "not_to_read", state: "complete" },
    });
    expect(await box.entry("unwanted")).toMatchObject({
      state: "closed",
      closed_as: "skipped",
      item_owner: box.a.account,
    });
    await box.sweep(INBOX, minutes(5));
    expect((await box.entry("unwanted")).state).toBe("closed");
  });

  it("original is for a file that Aidar or an assistant made", async () => {
    await box.place("no-question");
    const { intake_id } = await box.entry("no-question");
    expect(await box.decide(intake_id, { answer: "original", expected_version: 1 })).toEqual({
      outcome: "invalid",
      issues: [{ path: ["answer"], reason: "issue.no_question" }],
    });
    await box.place("made");
    const made = await box.entry("made");
    await db.admin.query(
      "update source.intake set state = 'hold', held_reason = 'generated_file', question = 'original' where intake_id = $1",
      [made.intake_id],
    );
    expect(await box.decide(made.intake_id, { answer: "original", expected_version: 1 })).toMatchObject({
      data: { disposition: "original", state: "received" },
    });
  });
});

describe("the list", () => {
  it("shows a waiting file to its owner with what comes next", async () => {
    await box.place("listed", { name: "Letter.pdf" });
    expect(await item("listed")).toEqual({
      ...{ intake_id: (await box.entry("listed")).intake_id, row_version: 1, name: "Letter.pdf" },
      ...{
        folder_binding_id: box.id(`${INBOX}/personal`),
        destination: "personal",
        person: null,
        unsorted: true,
        private: true,
      },
      ...{
        state: "received",
        held_reason: null,
        next_step: "ask_assistant",
        question: null,
        evidence: expect.any(String),
      },
      ...{ revision: 1, duplicate_of: null, filed_as: null, received_at: expect.any(String) },
    });
  });

  it("counts nothing for a member who may not see it", async () => {
    const before = await box.list(member);
    await box.place("uncounted");
    const after = await box.list(member);
    expect(after.data).toEqual(before.data);
  });

  it("shows one entry for a file, the newest, and the ended ones in the other group", async () => {
    await box.place("newest");
    await box.place("newest", { revision: "r2", now: minutes(5) });
    const names = (await box.list()).data.items.filter((x: { name: string }) => x.name === "newest.pdf");
    expect(names).toHaveLength(1);
    expect(await item("unwanted")).toBeUndefined();
    expect(await item("unwanted", undefined, "recent")).toMatchObject({ state: "complete", next_step: "none" });
  });

  it("comes in pages, and a file that was answered meanwhile moves no other one", async () => {
    const two = [...Array(60).keys()].map((n) => `many-${n}`);
    for (const ref of two)
      box.drive.set(ref, { binding: INBOX, file: file(ref, "r1", "2027-02-27T10:00:00-05:00", `${ref}.pdf`) });
    await box.sweep(INBOX, minutes(40));
    const first = await box.list(box.user, "open", minutes(41));
    expect([first.data.items.length, first.next_cursor]).toEqual([50, `i1.${first.data.items[49].intake_id}`]);
    const last = first.data.items[49];
    await box.decide(
      last.intake_id,
      { answer: "not_to_read", expected_version: last.row_version },
      { now: minutes(42) },
    );
    const next = await box.list(box.user, "open", minutes(43), first.next_cursor);
    expect(next.next_cursor).toBeNull();
    const all = [...first.data.items, ...next.data.items].map((x: { name: string }) => x.name);
    expect(new Set(all).size).toBe(all.length);
    expect(two.filter((ref) => !all.includes(`${ref}.pdf`))).toEqual([]);
    expect(await box.list(box.user, "open", minutes(43), "i1.unknown")).toEqual({ outcome: "stale_cursor" });
  });

  it("no longer shows a file that was deleted", async () => {
    await box.place("deleted");
    await box.remove("deleted", minutes(30));
    expect(await item("deleted")).toBeUndefined();
  });

  it("names the folders into which a person can put a file", async () => {
    const { bindings } = (await box.list()).data;
    expect(
      bindings.find((x: { folder_binding_id: string }) => x.folder_binding_id === box.id(`${INBOX}/personal`)),
    ).toMatchObject({
      ...{ destination: "personal", person: null, state: "active", stopped_by: null, unverified_since: null },
      ...{ upload: "available", open_uploads: 0, last_check: { outcome: "completed" } },
    });
    const ofMember = (await box.list(member)).data.bindings;
    expect(ofMember.every((x: { label: null; upload: string }) => x.label === null && x.upload === "provider")).toBe(
      true,
    );
  });
});

describe("opening a folder at the provider", () => {
  const openInbox = (folder: string, who: Who = box.user) =>
    callApi(db.app, [...who, "rest:openInbox"], "api.open_inbox", { id: folder }, { now: START, mode: "write" });
  /** The rows of the audit that the last opening wrote. */
  const noted = async (act: () => Promise<unknown>) => {
    const { rows: before } = await db.admin.query("select audit_id from ops.audit_event");
    const answer = await act();
    const { rows } = await db.admin.query(
      `select object_id, outcome, reason_code, health_subject_id from ops.audit_event
       where action = 'open_inbox' and audit_id <> all ($1)`,
      [before.map(({ audit_id }) => audit_id)],
    );
    return { answer, rows };
  };
  const refused = (reason_code: string, object_id: string | null = null) => ({
    ...{ object_id, outcome: "denied", reason_code, health_subject_id: null },
  });

  it("is noted once, and so is every refusal", async () => {
    const folder = box.id(`${INBOX}/personal`);
    expect(await noted(() => openInbox(folder))).toEqual({
      answer: { outcome: "open", provider: "google_drive", ref: "SRC-A-GD1.Inbox" },
      rows: [{ object_id: folder, outcome: "committed", reason_code: null, health_subject_id: null }],
    });
    for (const [id, who] of [
      [folder, member],
      ["no-folder", box.user],
    ] as const)
      expect(await noted(() => openInbox(id, who))).toEqual({
        answer: { outcome: "not_found" },
        rows: [refused("not_found")],
      });
    const binding = [box.a.tenant, box.id(INBOX)];
    const stop = (reason: string | null) =>
      db.admin.query(
        "update source.drive_binding set stopped_by = $3, state = case when $3::text is null then 'active' else 'unverified' end where tenant_id = $1 and drive_binding_id = $2",
        [...binding, reason],
      );
    await stop("root_gone");
    expect(await noted(() => openInbox(folder))).toEqual({
      answer: { outcome: "moved" },
      rows: [refused("moved", folder)],
    });
    await stop(null);
  });

  it("needs the right to the health of the person of a health folder", async () => {
    const child = box.id(`${CHILD}/health`);
    const person = box.person("S-A3");
    expect(await noted(() => openInbox(child))).toMatchObject({
      answer: { outcome: "open" },
      rows: [{ object_id: child, outcome: "committed", health_subject_id: person }],
    });
    const end = (purpose: string) =>
      db.admin.query("update access.\"grant\" set state = 'revoked' where subject_id = $1 and purpose = $2", [
        person,
        purpose,
      ]);
    // Who may only read opens it too. The row then names no folder, because this person adds nothing to that health.
    await end("health.write");
    expect(await noted(() => openInbox(child))).toMatchObject({
      answer: { outcome: "open" },
      rows: [{ object_id: null, outcome: "committed", health_subject_id: null }],
    });
    await end("health.read");
    expect(await noted(() => openInbox(child))).toEqual({
      answer: { outcome: "not_found" },
      rows: [refused("not_found")],
    });
  });
});
