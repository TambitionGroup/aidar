// PA-01: an AI client takes a file to read it (API contract 07, One named original; Data Design 08, A file that waits in a
// general Inbox, rules 2, 5 and 7).
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { CHILD, HEALTH, hex, INBOX, inbox, minutes, RECEIPTS, type Who } from "./inbox-run.ts";
import { idOf, put } from "./seed.ts";
import { useDatabase } from "./suite.ts";

const db = useDatabase("inbox_claim");
let box: Awaited<ReturnType<typeof inbox>>;
let plain: Who; // no right for anybody's health
let doctor: Who; // both rights for the owner and the child
beforeAll(async () => {
  box = await inbox(db);
  plain = await box.client();
  const both = [box.person("U-A1"), box.person("S-A3")];
  doctor = await box.client({ read: both, add: both });
});
const into = (binding: string, destination: string) => ({ destination: box.id(`${binding}/${destination}`) });
const notFound = { outcome: "not_found", incomplete: false };
const nothing = (because: string, more: object = {}) => ({ data: { because, filed_as: null, ...more } });

describe("the file that waits longest", () => {
  it("is leased for half an hour, and its name stays in Aidar for a client without the right to read health", async () => {
    await box.place("first");
    await box.place("second", { now: minutes(1) });
    const answer = await box.claim(plain, into(INBOX, "personal"), { now: minutes(2) });
    const { intake_id, item_revision_id } = await box.entry("first");
    expect(answer).toEqual({
      outcome: "committed",
      data: {
        ...{ receipt_id: expect.any(String), committed_at: expect.any(String), intake_id, disposition: "leased" },
        ...{ lease: expect.stringMatching(/^[0-9a-f]{64}$/), lease_generation: 1, expected_revision: item_revision_id },
        ...{ lease_until: expect.any(String), source_id: box.id("SRC-A-GD1"), provider_ref: "first", filed_as: null },
      },
    });
    expect(new Date(answer.data.lease_until).toISOString()).toBe(minutes(32));
    const row = await box.entry("first");
    expect(row.state).toBe("claimed");
    expect(row.lease_verifier).toEqual(createHash("sha256").update(answer.data.lease).digest());
  });

  it("is the next one for the next call, and then nothing waits", async () => {
    expect((await box.claim(plain, into(INBOX, "personal"), { now: minutes(3) })).data.provider_ref).toBe("second");
    expect(await box.claim(plain, into(INBOX, "personal"), { now: minutes(4) })).toMatchObject(
      nothing("nothing_waits", { intake_id: null }),
    );
  });

  it("comes after the files that nobody has claimed when its lease ended without an answer", async () => {
    await box.place("third", { now: minutes(5) });
    const next = async () => (await box.claim(doctor, into(INBOX, "personal"), { now: minutes(40) })).data;
    expect((await next()).provider_ref).toBe("third");
    expect(await next()).toMatchObject({
      provider_ref: "first",
      lease_generation: 2,
      name: "first.pdf",
      folder: "Inbox",
    });
  });

  it("is given in a health folder only to a client that may write for the person", async () => {
    await box.place("result", { binding: HEALTH });
    const reader = await box.client({ read: [box.person("U-A1")] });
    const writer = await box.client({ add: [box.person("U-A1")] });
    expect(await box.claim(plain, into(HEALTH, "health"))).toEqual(notFound);
    expect(await box.claim(reader, into(HEALTH, "health"))).toEqual({ outcome: "denied" });
    const answer = await box.claim(writer, into(HEALTH, "health"));
    expect(answer.data).toMatchObject({ disposition: "leased", provider_ref: "result" });
    expect(answer.data).not.toHaveProperty("name");
  });

  it("is not given to a client of another member, whose connector cannot open it", async () => {
    await box.place("mine");
    const { grantClient } = await import("./suite.ts");
    const other = await grantClient(db.admin, { ...box.a, ...box.member }, ["aidar.intake"]);
    expect(await box.claim(["client", other.verifier], into(INBOX, "personal"))).toEqual(notFound);
  });
});

describe("the same call again", () => {
  it("gets a new lease for the same reading, and the lease stands in no receipt", async () => {
    await box.place("again");
    const { intake_id } = await box.entry("again");
    const key = hex();
    const first = (await box.claim(plain, { intake_id }, { key })).data;
    const second = await box.claim(plain, { intake_id }, { key, now: minutes(1) });
    expect(second).toMatchObject({
      outcome: "replay",
      data: { intake_id, lease_generation: 1, receipt_id: first.receipt_id },
    });
    expect(second.data.lease).not.toBe(first.lease);
    const { rows } = await db.admin.query("select result::text from ops.receipt where operation = 'claim_intake'");
    for (const { result } of rows)
      for (const lease of [first.lease, second.data.lease]) expect(result).not.toContain(lease);
    expect(await box.claim(plain, { intake_id }, { key, now: minutes(45) })).toEqual({
      outcome: "invalid",
      issues: [{ path: ["request_key"], reason: "issue.lease_ended" }],
    });
  });

  it("with other content is refused", async () => {
    const key = hex();
    await box.claim(plain, { name: "nowhere.pdf" }, { key });
    await box.place("keyed");
    await box.claim(plain, { provider_ref: "keyed" }, { key });
    expect(await box.claim(plain, { provider_ref: "again" }, { key })).toEqual({ outcome: "conflict_key" });
  });
});

describe("one named file", () => {
  it("is being read while another reading has it", async () => {
    await box.place("busy");
    const { intake_id } = await box.entry("busy");
    await box.claim(plain, { intake_id });
    expect(await box.claim(doctor, { provider_ref: "busy" })).toMatchObject(nothing("being_read", { intake_id }));
  });

  it("is found by its name, in capitals or not and without its ending, among the files that the client may see", async () => {
    await box.place("letter", { name: "Warranty Letter.pdf" });
    await box.place("secret", { name: "Secret Letter.pdf", binding: HEALTH });
    expect((await box.claim(plain, { name: "warranty letter" })).data.provider_ref).toBe("letter");
    expect(await box.claim(plain, { name: "Secret Letter.pdf" })).toEqual(notFound);
    const writer = await box.client({ add: [box.person("U-A1")] });
    expect(await box.claim(writer, { name: "Secret Letter.pdf" })).toEqual(notFound);
    expect((await box.claim(doctor, { name: "Secret Letter.pdf" })).data.provider_ref).toBe("secret");
  });

  it("is asked about when several have the name", async () => {
    await box.place("same-1", { name: "Bill.pdf" });
    await box.place("same-2", { name: "bill.pdf", binding: RECEIPTS });
    const answer = await box.claim(plain, { name: "Bill.pdf" });
    expect(answer).toMatchObject({ outcome: "invalid", issues: [{ path: ["name"], reason: "issue.several_items" }] });
    expect(answer.candidates).toHaveLength(2);
    expect(answer.candidates[0]).toEqual({
      ...{
        intake_id: (await box.entry("same-1")).intake_id,
        provider_ref: "same-1",
        name: "Bill.pdf",
        folder_class: "drive_inbox",
      },
    });
  });

  it("waits for its person while a question is open", async () => {
    await box.place("moved", { binding: RECEIPTS });
    await box.place("moved", { binding: CHILD, now: minutes(5) });
    const { intake_id } = await box.entry("moved");
    expect(await box.claim(doctor, { intake_id })).toMatchObject({
      outcome: "held",
      data: { intake_id, disposition: "held", reason: "owner_needed", address: `/inbox/${intake_id}` },
    });
    await box.place("packed", { name: "All.zip" });
    expect((await box.claim(plain, { provider_ref: "packed" })).data).toMatchObject({
      disposition: "held",
      reason: "archive",
    });
  });

  it("that a person declined is closed, and nobody reads it", async () => {
    await box.place("declined");
    const { intake_id } = await box.entry("declined");
    await box.decide(intake_id, { answer: "not_to_read", expected_version: 1 });
    expect(await box.claim(plain, { intake_id })).toMatchObject(nothing("closed", { intake_id }));
  });

  it("that lies in a folder for knowledge waits until its person says whose it is", async () => {
    await box.place("known", { binding: RECEIPTS });
    const held = await box.claim(plain, { provider_ref: "known" });
    expect(held).toMatchObject({ outcome: "held", data: { reason: "owner_needed" } });
    const { intake_id } = held.data;
    expect(await box.entry("known")).toMatchObject({
      ...{
        intake_id,
        state: "hold",
        question: "whose",
        folder_binding_id: null,
        health_subject_id: box.person("U-A1"),
        item_person: null,
      },
    });
    expect((await box.claim(plain, { intake_id })).data).toMatchObject({ intake_id, reason: "owner_needed" });
    const { data } = await box.list();
    const shown = data.items.find((x: { intake_id: string }) => x.intake_id === intake_id);
    expect(shown.question).toMatchObject({ kind: "whose", named_by: "Simulated client" });
    await box.decide(intake_id, {
      ...{ answer: "sort", subject: box.person("U-A1") },
      health: false,
      expected_version: shown.row_version,
    });
    expect((await box.claim(plain, { provider_ref: "known" })).data).toMatchObject({ disposition: "leased" });
  });
});

it("a known file gets the person whom the answer names, and nobody else", async () => {
  await box.place("of-the-child", { binding: RECEIPTS });
  const { intake_id } = (await box.claim(plain, { provider_ref: "of-the-child" })).data;
  const child = box.person("S-A3");
  expect(
    (await box.decide(intake_id, { answer: "sort", subject: child, health: true, expected_version: 1 })).data,
  ).toMatchObject({ state: "received", concerns_health_of: child });
  expect(await box.entry("of-the-child")).toMatchObject({
    ...{ item_person: child, evidence_person: [child], health_subject_id: child, health_also: null },
  });
  expect((await box.claim(doctor, { intake_id })).data.disposition).toBe("leased");
});

describe("a file that Aidar does not know yet", () => {
  const found = (ref: string, chain: string[], more: object = {}) => ({
    connection_id: box.id("SRC-A-GD1"),
    drive_ref: "main",
    chain,
    file: {
      ...{ ref, revision: "r1", name: `${ref}.pdf`, size: 10, digest: `digest-${ref}`, modified_at: minutes(-60) },
      ...more,
    },
  });

  it("is looked for at the provider", async () => {
    const answer = await box.claim(plain, { provider_ref: "unseen" });
    expect(answer).toMatchObject({
      outcome: "look",
      connections: expect.arrayContaining([{ connection_id: box.id("SRC-A-GD1"), provider: "google_drive" }]),
    });
    expect(await box.claim(plain, { provider_ref: "unseen" }, {}, null)).toEqual(notFound);
  });

  it("is registered and leased when it lies in an Inbox", async () => {
    const answer = await box.claim(plain, { provider_ref: "fresh" }, {}, found("fresh", ["SRC-A-GD1.Inbox", "main"]));
    expect(answer.data).toMatchObject({ disposition: "leased", provider_ref: "fresh" });
    expect(await box.entry("fresh")).toMatchObject({ state: "claimed", item_owner: box.a.account });
  });

  it("is registered on hold and hidden when it lies in a folder that is no Inbox", async () => {
    const key = hex();
    const where = found("named", ["sub", "SRC-A-GD1.Receipts", "main"]);
    const answer = await box.claim(plain, { provider_ref: "named" }, { key }, where);
    expect(answer).toMatchObject({ outcome: "held", data: { reason: "owner_needed" } });
    expect(await box.entry("named")).toMatchObject({
      ...{ state: "hold", question: "whose", item_person: box.person("U-A1"), item_owner: box.a.account },
      evidence_person: [box.person("U-A1")],
    });
    expect((await box.claim(plain, { provider_ref: "named" }, { key })).outcome).toBe("replay");
    expect((await box.claim(plain, { provider_ref: "named" })).data).toMatchObject({ reason: "owner_needed" });
    const { intake_id } = answer.data;
    await box.decide(intake_id, { answer: "sort", subject: box.person("U-A1"), health: true, expected_version: 1 });
    expect(await box.claim(plain, { provider_ref: "named" })).toEqual(notFound);
    expect((await box.claim(doctor, { provider_ref: "named" })).data).toMatchObject({ disposition: "leased" });
  });

  it("is not found where Aidar may not read, and nothing is registered", async () => {
    await put(db.admin, "source.scope_rule", {
      ...{ tenant_id: box.a.tenant, connection_id: box.id("SRC-A-GD1"), kind: "exclude", drive_ref: "main" },
      ...{ target_ref: "PRIVATE", reason: "private" },
    });
    for (const [ref, chain] of [
      ["outside", ["somewhere", "main"]],
      ["excluded", ["PRIVATE", "SRC-A-GD1.Inbox", "main"]],
      ["of-child", ["SRC-A-GD1.Child", "SRC-A-GD1.Inbox", "main"]],
    ] as const) {
      expect([ref, await box.claim(plain, { provider_ref: ref }, {}, found(ref, [...chain]))]).toEqual([ref, notFound]);
      expect(await box.entry(ref)).toBeUndefined();
    }
  });

  it("is perhaps not seen while a source cannot be read", async () => {
    const set = (state: string) =>
      db.admin.query("update source.connection set state = $2 where connection_id = $1", [
        idOf(box.a.tenant, "SRC-A-GD1"),
        state,
      ]);
    await set("expired");
    expect(await box.claim(plain, { provider_ref: "unseen" }, {}, null)).toEqual({
      outcome: "not_found",
      incomplete: true,
    });
    await box.place("waits-behind").catch(() => undefined);
    const { intake_id } = await box.entry("mine");
    expect((await box.claim(plain, { intake_id })).data).toMatchObject({
      disposition: "held",
      reason: "source_unavailable",
    });
    await set("active");
  });
});

it("a second copy is read only while the first is not recorded", async () => {
  await box.place("copy-1", { digest: "twin" });
  await box.place("copy-2", { digest: "twin" });
  const first = (await box.claim(plain, { provider_ref: "copy-1" })).data;
  await box.submit(plain, first, {});
  const { intake_id } = await box.entry("copy-2");
  expect(await box.claim(plain, { intake_id })).toMatchObject(nothing("already_filed", { intake_id }));
  expect(await box.entry("copy-2")).toMatchObject({ state: "closed", closed_as: "duplicate" });
});
