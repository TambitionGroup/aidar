// PA-01: the shapes of the one Inbox, of the answers that a person gives about a file, and of the lease and the findings
// of an AI client.
import { describe, expect, it } from "vitest";
import { PENDING, REST, schemas, TOOLS, toolOutput } from "../src/index.ts";

const ID = "7b0d1a52-3c55-4f0e-9a53-2f4f5f7c1e11";
const AT = "2027-03-13T09:04:00-05:00";
const ok = (name: keyof typeof schemas, value: unknown) => schemas[name].safeParse(value).success;

const item = {
  ...{ intake_id: ID, row_version: 1, name: "Renewal.pdf", folder_binding_id: ID, destination: "personal" },
  ...{ person: null, unsorted: true, private: true, state: "received", held_reason: null, next_step: "ask_assistant" },
  ...{ question: null, evidence: ID, revision: 1, duplicate_of: null, filed_as: null, received_at: AT },
};
const folder = {
  ...{ folder_binding_id: ID, row_version: 1, label: "Inbox", source_alias: "Drive A", provider: "google_drive" },
  ...{ destination: "personal", person: null, state: "active", stopped_by: null, unverified_since: null },
  ...{ last_check: { at: AT, outcome: "completed", new_files: 2 }, upload: "available", open_uploads: 0 },
};
const inbox = {
  group: "open",
  items: [item],
  period_counts: {
    ...{ from: "2027-03-07", to: "2027-03-13" },
    counts: { received: 1, processing: 0, needs_answer: 0, partly_read: 0, failed: 0, complete: 4 },
  },
  bindings: [folder],
};

describe("GET /inbox", () => {
  it("has an item, the counts of a stated period and the folders that take a file", () => {
    expect(ok("Inbox", inbox)).toBe(true);
    const { complete, ...others } = inbox.period_counts.counts;
    expect(complete).toBe(4);
    expect(ok("Inbox", { ...inbox, period_counts: { ...inbox.period_counts, counts: others } })).toBe(false);
  });
  it("gives the reason why a folder takes no upload now", () => {
    for (const upload of ["available", "provider", "not_proven", "stopped", "paused", "no_health_right"])
      expect([upload, ok("Inbox", { ...inbox, bindings: [{ ...folder, upload }] })]).toEqual([upload, true]);
    expect(ok("Inbox", { ...inbox, bindings: [{ ...folder, upload: "no" }] })).toBe(false);
  });
  it("asks one of three questions about a file", () => {
    const named = { named_by: "Assistant One", named_at: AT };
    const moved = { to_folder: "Health of User One", to_person: ID };
    for (const question of [
      { kind: "whose", ...named },
      { kind: "whose", named_by: null, named_at: null },
      { kind: "moved", ...moved },
      { kind: "original" },
    ])
      expect([question, ok("Inbox", { ...inbox, items: [{ ...item, question }] })]).toEqual([question, true]);
    expect(ok("Inbox", { ...inbox, items: [{ ...item, question: { kind: "moved" } }] })).toBe(false);
  });
  it("holds no reference of the provider and no number that says that something was left out", () => {
    for (const extra of [{ provider_ref: "x" }, { digest: "x" }])
      expect(ok("Inbox", { ...inbox, items: [{ ...item, ...extra }] })).toBe(false);
    for (const extra of [{ left_out: 1 }, { root_ref: "x" }]) expect(ok("Inbox", { ...inbox, ...extra })).toBe(false);
  });
});

describe("the answer of a person about a file", () => {
  it("is whose it is with health yes or no, not to read, or that it is an original", () => {
    for (const body of [
      { expected_version: 1, answer: "sort", subject: ID, health: false },
      { expected_version: 1, answer: "sort", subject: ID }, // refused by the service with owner_needed
      { expected_version: 1, answer: "not_to_read" },
      { expected_version: 1, answer: "original" },
    ])
      expect([body, ok("IntakeDecisionInput", body)]).toEqual([body, true]);
    for (const body of [
      { answer: "not_to_read" },
      { expected_version: 1, answer: "not_to_read", subject: ID },
      { expected_version: 1, answer: "read" },
    ])
      expect([body, ok("IntakeDecisionInput", body)]).toEqual([body, false]);
  });
  it("is a route for a person only, as is the check of a folder", () => {
    for (const [id, path] of [
      ["getInbox", "/api/v1/inbox"],
      ["checkInbox", "/api/v1/inbox/{id}/check"],
      ["openInbox", "/api/v1/inbox/{id}/open"],
      ["decideIntake", "/api/v1/intake/{id}/decisions"],
    ])
      expect(REST.find((route) => route.id === id)).toMatchObject({ path, principal: "user" });
  });
});

describe("claim_intake", () => {
  const tool = TOOLS.find(({ name }) => name === "claim_intake");
  it("takes one destination, one intake, one reference or one name", () => {
    const key = { request_key: "k-1" };
    for (const which of [{ destination: ID }, { intake_id: ID }, { provider_ref: "ref-1" }, { name: "Renewal.pdf" }])
      expect([which, ok("ClaimIntakeInput", { ...key, ...which })]).toEqual([which, true]);
    expect(ok("ClaimIntakeInput", key)).toBe(false);
    expect(ok("ClaimIntakeInput", { ...key, destination: ID, name: "Renewal.pdf" })).toBe(false);
  });
  it("answers with a lease, with a question that waits, or with nothing to do", () => {
    expect(tool).toMatchObject({ kind: "write", scopes: ["aidar.intake"], output: "IntakeClaim", empty: "NoIntake" });
    const common = { receipt_id: ID, committed_at: AT, intake_id: ID };
    const lease = {
      ...{ disposition: "leased", lease: "a".repeat(64), lease_generation: 1, lease_until: AT },
      ...{ expected_revision: "rev-1", source_id: ID, provider_ref: "ref-1", filed_as: null },
    };
    expect(ok("IntakeClaim", { ...common, ...lease })).toBe(true);
    expect(ok("IntakeClaim", { ...common, ...lease, name: "Renewal.pdf", folder: "Inbox" })).toBe(true);
    const held = { disposition: "held", reason: "owner_needed", address: "/inbox/x" };
    expect(ok("IntakeClaim", { ...common, ...held })).toBe(true);
    expect(ok("IntakeClaim", { ...common, ...held, lease: "a".repeat(64) })).toBe(false);
    expect(ok("NoIntake", { intake_id: null, because: "nothing_waits", filed_as: null })).toBe(true);
    expect(ok("NoIntake", { intake_id: ID, because: "already_filed", filed_as: ID })).toBe(true);
  });
  it("names at most five files that carry the same name, and the sources that could not be read", () => {
    const output = toolOutput("IntakeClaim", true, "NoIntake");
    const error = { contract: "aidar.v1", code: "INVALID", message_key: "code.INVALID" };
    const issues = [{ path: ["name"], reason: "issue.several_items" }];
    const candidate = { intake_id: null, provider_ref: "ref-1", name: "Renewal.pdf", folder_class: "drive_inbox" };
    const answer = (n: number) => ({ ...error, issues, candidates: Array(n).fill(candidate) });
    expect(output.safeParse(answer(5)).success).toBe(true);
    expect(output.safeParse(answer(6)).success).toBe(false);
    const missing = { contract: "aidar.v1", code: "NOT_FOUND", message_key: "code.NOT_FOUND" };
    expect(output.safeParse({ ...missing, not_every_source_read: true }).success).toBe(true);
  });
});

describe("submit_findings", () => {
  const locator = { page: 1 };
  const event = { kind: "policy_renewal", instance_ref: "POL-1", term_end: "2027-05-01", state: "proposed" };
  const document = { title: "Renewal notice", domain: "housing_utility", on: "2027-03-01", precision: "day" };
  const mark = { kind: "critical_result", source_words: "CRITICAL", locator };
  const input = {
    ...{ request_key: "k-2", intake_id: ID, lease: "a".repeat(64), expected_revision: "rev-1" },
    pages: { total: 2, read: 2 },
    findings: [
      { kind: "document", locator, document },
      { kind: "event", locator, event },
    ],
  };
  it("takes typed findings, each with its place in the file", () => {
    expect(ok("SubmitFindingsInput", input)).toBe(true);
    expect(ok("SubmitFindingsInput", { ...input, findings: [] })).toBe(true);
    expect(ok("SubmitFindingsInput", { ...input, findings: [{ kind: "document", document }] })).toBe(false);
    expect(ok("SubmitFindingsInput", { ...input, findings: [{ kind: "urgent_mark", urgent_mark: mark }] })).toBe(true);
    const marked = { kind: "event", locator, event, urgent_mark: mark };
    expect(ok("SubmitFindingsInput", { ...input, findings: [marked] })).toBe(true);
  });
  it("has no field for the text of the file", () => {
    for (const name of ["text", "body", "content", "summary"])
      expect([name, ok("SubmitFindingsInput", { ...input, [name]: "x" })]).toEqual([name, false]);
  });
  it("holds one document at most and never more pages read than there are", () => {
    const two = [input.findings[0], input.findings[0]];
    expect(ok("SubmitFindingsInput", { ...input, findings: two })).toBe(false);
    expect(ok("SubmitFindingsInput", { ...input, pages: { total: 2, read: 3 } })).toBe(false);
    expect(ok("SubmitFindingsInput", { ...input, pages: { total: null, read: 3 } })).toBe(true);
  });
  it("does not take a file without a page, which would pass for one that was read", () => {
    expect(ok("SubmitFindingsInput", { ...input, findings: [], pages: { total: 0, read: 0 } })).toBe(false);
  });
  it("can say that the file is about health, and that it could not be read", () => {
    expect(ok("SubmitFindingsInput", { ...input, findings: [], health_found: true })).toBe(true);
    const unread = { ...input, findings: [], pages: { total: null, read: 0 } };
    for (const cannot_read of ["protected", "damaged", "unsupported", "no_access"])
      expect(ok("SubmitFindingsInput", { ...unread, cannot_read })).toBe(true);
    expect(ok("SubmitFindingsInput", { ...input, cannot_read: "damaged" })).toBe(false);
  });
  it("is answered with a result for each finding", () => {
    const receipt = {
      ...{ receipt_id: ID, committed_at: AT, intake_id: ID, row_version: 3, disposition: "filed" },
      results: [
        { kind: "document", disposition: "filed", id: ID },
        { kind: "event", disposition: "held", id: ID, reason: "decided" },
      ],
    };
    expect(ok("FindingsReceipt", receipt)).toBe(true);
    for (const reason of ["pages_missing", "cannot_read", "no_health_right", "owner_needed", "source_unavailable"])
      expect([reason, ok("FindingsReceipt", { ...receipt, disposition: "held", reason, results: [] })]).toEqual([
        reason,
        true,
      ]);
  });
});

it("nothing of the Inbox is pending any more", () => {
  const names = [...PENDING.tools, ...PENDING.routes].map(({ name }) => name);
  for (const name of ["claim_intake", "submit_findings", "get /api/v1/inbox"]) expect(names).not.toContain(name);
});
