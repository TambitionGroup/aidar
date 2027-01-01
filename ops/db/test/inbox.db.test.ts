// PA-01: a file that waits in an Inbox (Data Design 08, A file that waits in a general Inbox, and Folders, rule 12). How it
// comes in, and who sees it.
import { beforeAll, describe, expect, it } from "vitest";
import { CHILD, HEALTH, INBOX, inbox, minutes, RECEIPTS } from "./inbox-run.ts";
import { asPrincipal, useDatabase } from "./suite.ts";

const db = useDatabase("inbox");
let box: Awaited<ReturnType<typeof inbox>>;
beforeAll(async () => {
  box = await inbox(db);
});

/** What a principal finds of one file in each of the four tables. */
const finds = async (session: Buffer, ref: string) => {
  let found: number[] = [];
  await asPrincipal(db.app, ["user", session, "rest:getInbox"], async () => {
    const one = async (text: string) => (await db.app.query(`select count(*)::int as n from ${text}`, [ref])).rows[0].n;
    const items = "(select drive_item_id from source.drive_item where native_item_ref = $1)";
    const { rows } = await db.app.query("select count(*)::int as n from source.item_revision where name_label = $1", [
      `${ref}.pdf`,
    ]);
    found = [
      await one("source.drive_item where native_item_ref = $1"),
      rows[0].n,
      await one(
        `source.evidence e join source.item_revision r using (tenant_id, item_revision_id) where r.drive_item_id in ${items}`,
      ),
      await one(
        `source.intake i join source.item_revision r using (tenant_id, item_revision_id) where r.drive_item_id in ${items}`,
      ),
    ];
  });
  return found;
};

describe("a file that arrives in an Inbox", () => {
  it("waits there once, however often the folder is read", async () => {
    await box.place("new");
    await box.sweep(INBOX, minutes(5));
    expect(await box.entries("new")).toEqual([{ revision_ref: "r1", state: "waiting_for_processor", closed_as: null }]);
    expect(await box.entry("new")).toMatchObject({
      ...{ folder_binding_id: box.id(`${INBOX}/personal`), owner_account_id: box.a.account, item_owner: box.a.account },
      ...{ evidence_owner: [box.a.account], health_subject_id: null, row_version: 1, held_reason: null },
    });
  });

  it("is seen by the owner of the source alone while nobody has sorted it", async () => {
    await box.place("private");
    expect(await finds(box.a.session, "private")).toEqual([1, 1, 1, 1]);
    expect(await finds(box.member.session, "private")).toEqual([0, 0, 0, 0]);
  });

  it("has the marker of a health folder from the start, and no owner", async () => {
    await box.place("result", { binding: HEALTH });
    expect(await box.entry("result")).toMatchObject({
      ...{ health_subject_id: box.person("U-A1"), item_person: box.person("U-A1"), state: "waiting_for_processor" },
      ...{ owner_account_id: null, item_owner: null, evidence_owner: [null] },
    });
  });

  it("waits nowhere when the folder is read for knowledge only, and every member finds it", async () => {
    await box.place("receipt", { binding: RECEIPTS });
    expect(await box.entry("receipt")).toBeUndefined();
    expect(await finds(box.member.session, "receipt")).toEqual([1, 1, 1, 0]);
  });
});

describe("a file that changes while it waits", () => {
  it("has one entry that waits, for its newest revision", async () => {
    await box.place("changed");
    await box.place("changed", { revision: "r2", now: minutes(5) });
    expect(await box.entries("changed")).toEqual([
      { revision_ref: "r1", state: "closed", closed_as: "skipped" },
      { revision_ref: "r2", state: "waiting_for_processor", closed_as: null },
    ]);
    expect(await finds(box.member.session, "changed")).toEqual([0, 0, 0, 0]);
  });
});

describe("a file that moves", () => {
  it("into another Inbox waits there", async () => {
    await box.place("moves", { binding: RECEIPTS });
    await box.place("moves", { binding: INBOX, now: minutes(5) });
    expect(await box.entry("moves")).toMatchObject({ state: "waiting_for_processor", item_owner: box.a.account });
  });

  it("out of the Inbox into a folder for knowledge waits no longer and is private no longer", async () => {
    await box.place("leaves");
    await box.place("leaves", { binding: RECEIPTS, now: minutes(5) });
    expect(await box.entry("leaves")).toMatchObject({
      ...{ state: "closed", closed_as: "skipped", owner_account_id: null, item_owner: null, evidence_owner: [null] },
    });
  });

  it("into a health folder is held for a person, keeps its classification, and the sweep goes on", async () => {
    await box.place("known", { binding: RECEIPTS });
    const swept = await box.place("known", { binding: HEALTH, revision: "r2", now: minutes(5) });
    expect(swept.outcome).toBe("complete");
    await box.sweep(HEALTH, minutes(10));
    expect(await box.entries("known")).toEqual([{ revision_ref: "r1", state: "hold", closed_as: null }]);
    expect(await box.entry("known")).toMatchObject({
      ...{ held_reason: "owner_needed", question: "moved", moved_to: box.id(`${HEALTH}/health`) },
      ...{ item_person: null, evidence_person: [null] },
    });
  });

  it("from the health folder of one person into that of another is held too, with the marker that it had", async () => {
    await box.place("other", { binding: HEALTH });
    await box.place("other", { binding: CHILD, now: minutes(5) });
    expect(await box.entry("other")).toMatchObject({
      ...{ state: "hold", question: "moved", moved_to: box.id(`${CHILD}/health`) },
      ...{ health_subject_id: box.person("U-A1"), item_person: box.person("U-A1") },
    });
  });

  it("out of a health folder into a general Inbox keeps its marker, also for a new revision", async () => {
    await box.place("marked", { binding: HEALTH });
    await box.place("marked", { binding: INBOX, revision: "r2", now: minutes(5) });
    expect(await box.entry("marked")).toMatchObject({
      ...{ state: "waiting_for_processor", revision_ref: "r2", folder_binding_id: box.id(`${INBOX}/personal`) },
      ...{
        health_subject_id: box.person("U-A1"),
        item_person: box.person("U-A1"),
        evidence_person: [box.person("U-A1")],
      },
      ...{ owner_account_id: null },
    });
  });
});

describe("what a file is from the start", () => {
  it("is held when it is an archive, because nobody unpacks it", async () => {
    await box.place("packed", { name: "Papers.ZIP" });
    expect(await box.entry("packed")).toMatchObject({ state: "hold", held_reason: "archive", question: null });
  });

  it("waits again when it comes back into the Inbox", async () => {
    await box.place("returns");
    await box.place("returns", { binding: RECEIPTS, now: minutes(5) });
    await box.place("returns", { binding: INBOX, now: minutes(10) });
    expect(await box.entry("returns")).toMatchObject({
      ...{
        state: "waiting_for_processor",
        closed_as: null,
        owner_account_id: box.a.account,
        item_owner: box.a.account,
      },
    });
  });

  it("does not become a duplicate of a file that still waits, so that one of the two is read in any case", async () => {
    await box.place("copy-1", { digest: "same" });
    await box.place("copy-2", { digest: "same", now: minutes(5) });
    expect((await box.entry("copy-2")).state).toBe("waiting_for_processor");
  });
});
