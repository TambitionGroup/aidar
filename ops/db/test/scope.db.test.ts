// KD-01: what may be read of an account, on the drives of FX-SCOPE. A denied folder leaves no row, count or name, a
// change of the policy counts at once, and nothing comes back by itself (SCOPE-01 to 04, SKIP-01 to 05, AT-52 to 56).
import { beforeAll, describe, expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { dropDatabase } from "../src/test-stack.ts";
import { readCopy, restore, restrict } from "./drill.ts";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, errorOf as refusal, useDatabase } from "./suite.ts";
import { type Any, errorOf, file, pageOf, sweeper, verifier } from "./sweeper.ts";

const db = useDatabase("scope");
let a: Actor;
let b: Actor;
const id = (name: string) => idOf(a.tenant, name);
const { claim, run, jobOf, only, read, record } = sweeper(db, () => a.tenant);
const RECEIPTS = "SRC-A-GD1/Receipts";
const ROOT = "SRC-A-GD1.Receipts";
const day = (n: number, time = "08:04") => `2027-03-${String(n).padStart(2, "0")}T${time}:00-05:00`;

/** What the owner of the account does. The route that will do it is not part of this file. */
const owner = <T>(work: () => Promise<T>) => asPrincipal(db.app, ["user", a.session, "rest:sources"], work, "commit");
const rule = (kind: string, target: string, reason: string | null = null, source = "SRC-A-GD1") =>
  owner(() =>
    db.app.query(
      `insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason)
       values ($1, $2, $3, 'main', $4, $5)`,
      [a.tenant, id(source), kind, target, reason],
    ),
  );
const exclude = (source: string, target: string, reason = "private") => rule("exclude", target, reason, source);
const exclusions = async (source: string) =>
  (
    await db.admin.query(
      `select target_ref, reason from source.scope_rule
       where connection_id = $1 and kind = 'exclude' and reason = 'former_folder' and ended_at is null`,
      [id(source)],
    )
  ).rows;
const lift = (target: string) =>
  owner(() =>
    db.app.query("update source.scope_rule set ended_at = ops.clock_now() where target_ref = $1 and kind = 'exclude'", [
      target,
    ]),
  );
const select = (source: string, root: string, knowledge = true, marker: string | null = null) =>
  owner(() =>
    db.app.query(
      `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled, health_subject_id)
       values ($1, $2, $3, 'main', $4, $4, $5, $6)`,
      [a.tenant, id(root), id(source), root, knowledge, marker],
    ),
  );
const availability = async (ref: string) =>
  (
    await db.admin.query(
      `select e.availability from source.evidence e join source.item_revision r using (tenant_id, item_revision_id)
       join source.drive_item i using (tenant_id, drive_item_id) where i.native_item_ref = $1 order by r.revision_no`,
      [ref],
    )
  ).rows.map((row) => row.availability);
const binding = async (name: string) =>
  (await db.admin.query("select * from source.drive_binding where drive_binding_id = $1", [id(name)])).rows[0];
const epoch = async () =>
  Number(
    (await db.admin.query("select grant_epoch from access.tenant where tenant_id = $1", [a.tenant])).rows[0]
      .grant_epoch,
  );
const coverage = async (source: string) =>
  Object.fromEntries(
    (
      await db.admin.query("select folder_class, mode, last_outcome from source.coverage where connection_id = $1", [
        id(source),
      ])
    ).rows.map((row) => [row.folder_class, [row.mode, row.last_outcome]]),
  );
/** Every exported row of the database that holds the text, except the rule that names it. */
async function traces(text: string) {
  const copy = await readCopy(db.database, db.seed.exportVerifier, day(28));
  return [...copy].flatMap(([table, rows]) =>
    table === "source.scope_rule" ? [] : rows.filter((row) => JSON.stringify(row).includes(text)).map(() => table),
  );
}

/** A sweep that has begun and stored nothing yet. */
const begun = async (now: string) => {
  const lease = await only(RECEIPTS, now);
  await run(lease, "begin_sweep", now);
  return lease;
};

beforeAll(async () => {
  [a, b] = [db.seed.actors["U-A1"] as Actor, db.seed.actors["U-B1"] as Actor];
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, "2027-02-28T08:00:00-05:00");
  await db.admin.query(
    "update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'",
  );
});

describe("a sweep below the selected folder", () => {
  it("reads one folder after the other and is complete with the last one", async () => {
    const lease = await only(RECEIPTS, day(1));
    expect(await run(lease, "begin_sweep", day(1))).toMatchObject({ folder: ROOT, cursor: null });
    const page = (args: Any) => record(lease, day(1), args);
    const top = pageOf([ROOT], { items: [file("SC-01", "r1", day(1))], folders: ["2026", "2027"] });
    expect(await page(top)).toEqual({ outcome: "continue", registered: 1, folder: "2026", cursor: null });
    expect(
      await page(pageOf(["2026", ROOT], { items: [file("T-1", "r1", day(1))], folders: ["05"], next: "p2" })),
    ).toEqual({
      ...{ outcome: "continue", registered: 1, folder: "2026", cursor: "p2" },
    });
    expect(await page(pageOf(["2026", ROOT], { cursor: "p2", items: [file("T-2", "r1", day(1))] }))).toMatchObject({
      folder: "2027",
    });
    expect(await page(pageOf(["2027", ROOT]))).toMatchObject({ outcome: "continue", folder: "05", cursor: null });
    expect(await page(pageOf(["05", "2026", ROOT], { items: [file("T-3", "r1", day(1))] }))).toEqual({
      ...{ outcome: "complete", registered: 1 },
    });
    const { rows } = await db.admin.query(
      "select native_item_ref as ref, parent_ref as parent from source.drive_item where kind = 'file' order by 1",
    );
    expect(rows).toEqual([
      { ref: "SC-01", parent: ROOT },
      { ref: "T-1", parent: "2026" },
      { ref: "T-2", parent: "2026" },
      { ref: "T-3", parent: "05" },
    ]);
  });

  it("keeps the folders that wait when another run takes over", async () => {
    const first = await only(RECEIPTS, day(2));
    await run(first, "begin_sweep", day(2));
    await record(first, day(2), pageOf([ROOT], { folders: ["2026", "2027"] }));
    const [second] = await claim(day(2, "09:04"));
    expect(await run(second as Any, "begin_sweep", day(2, "09:04"))).toMatchObject({ folder: "2026", cursor: null });
    // A page of the folder before is not stored twice.
    expect(await record(second as Any, day(2, "09:04"), pageOf([ROOT], { folders: ["2026"] }))).toEqual({
      outcome: "stale_cursor",
    });
  });

  it("goes on without a folder that is gone, and takes away what lay in it", async () => {
    const answer = await read(
      RECEIPTS,
      day(3),
      ...[pageOf(["2026", ROOT]), { folder: "2027", cursor: null, skipped: true }],
    );
    expect(answer).toMatchObject({ outcome: "complete" });
    const kept = { items: [file("SC-01", "r1", day(1))], folders: ["2026"] };
    await read(RECEIPTS, day(4), pageOf([ROOT], kept), { folder: "2026", cursor: null, skipped: true });
    expect([await availability("T-1"), await availability("T-3"), await availability("SC-01")]).toEqual([
      ...[["revoked"], ["revoked"], ["available"]],
    ]);
    // It comes back when it is found again, with the same revisions.
    const files = [file("T-1", "r1", day(1)), file("T-2", "r1", day(1))];
    const pages = [pageOf([ROOT], kept), pageOf(["2026", ROOT], { items: files, folders: ["05"] })];
    await read(RECEIPTS, day(5), ...pages, pageOf(["05", "2026", ROOT], { items: [file("T-3", "r1", day(1))] }));
    expect([await availability("T-1"), await availability("T-3")]).toEqual([["available"], ["available"]]);
  });

  it("passes a folder that moved into another selected one, and takes nothing away", async () => {
    const now = day(5, "09:04");
    const lease = await only(RECEIPTS, now);
    await run(lease, "begin_sweep", now);
    await record(lease, now, pageOf([ROOT], { items: [file("SC-01", "r1", day(1))], folders: ["2026"] }));
    const skipped = { folder: "2026", cursor: null, skipped: true };
    const moved = { "2026": { path: ["2026", "SRC-A-GD1.Insurance"] } };
    expect(await record(lease, now, skipped, moved)).toMatchObject({ outcome: "complete" });
    expect([await availability("T-1"), await availability("T-3")]).toEqual([["available"], ["available"]]);
    await record(await begun(now), now, pageOf([ROOT], { items: [file("SC-01", "r1", day(1))] }));
    expect(await availability("T-1"), "what lies elsewhere is no matter of this folder").toEqual(["available"]);
    await db.admin.query(
      "update source.drive_item set parent_ref = $1, drive_binding_id = $2 where native_item_ref = '2026'",
      [ROOT, id(RECEIPTS)],
    );
  });

  it("hands a job back that it did not begin, before those that had their turn", async () => {
    const lease = await only(RECEIPTS, day(5, "10:04"));
    await run(lease, "pause_sweep", day(5, "10:05"), { error: null, untouched: true });
    expect((await jobOf(RECEIPTS)).due_at).toEqual(new Date(day(5, "10:04")));
  });
});

describe("an excluded folder", () => {
  it("leaves no row, number or name of anything in it", async () => {
    await exclude("SRC-A-GD1", "DENIED");
    const lease = await only(RECEIPTS, day(6));
    expect(await run(lease, "begin_sweep", day(6))).toMatchObject({ denied: ["DENIED"] });
    const page = pageOf([ROOT], {
      items: [file("SC-01", "r1", day(1)), file("DENIED", "r1", day(6), "DENIED")],
      folders: ["DENIED"],
    });
    expect(await record(lease, day(6), page)).toEqual({ outcome: "complete", registered: 0 });
    expect(await traces("DENIED")).toEqual([]);
    const { rows } = await db.admin.query(
      "select coverage from ops.run where kind = 'drive_sweep' order by started_at desc limit 1",
    );
    expect(rows[0].coverage).toEqual({ pages: 1, seen: 1, registered: 0, held: 0 });
  });

  it("wins over a selected folder inside it (SC-05), and over a page that somebody sends all the same", async () => {
    const lease = await only(RECEIPTS, day(7));
    await run(lease, "begin_sweep", day(7));
    const inside = pageOf([ROOT, "DENIED"], { items: [file("SC-05", "r1", day(7))] });
    expect(await record(lease, day(7), inside)).toEqual({ outcome: "out_of_scope" });
    expect(await traces("SC-05")).toEqual([]);
  });

  it.each([
    ["does not begin at the folder", (p: Any) => ({ ...p, path: ["2026", ROOT, "main"] })],
    ["does not reach the selected folder", (p: Any) => ({ ...p, path: [ROOT.toLowerCase(), "main"] })],
    ["ends in another drive", (p: Any) => ({ ...p, path: [ROOT, "shared"] })],
    ["is missing", ({ path: _, ...p }: Any) => p],
  ])("is never assumed away: nothing is stored when the way up %s", async (_, change) => {
    const lease = await only(RECEIPTS, day(7, "10:04"));
    await run(lease, "begin_sweep", day(7, "10:04"));
    const page = change(pageOf([ROOT], { items: [file("NO-WAY", "r1", day(7))] }));
    expect(await record(lease, day(7, "10:04"), page)).toEqual({ outcome: "out_of_scope" });
    expect(await traces("NO-WAY")).toEqual([]);
  });

  it("takes everything below it away in the same transaction, and ends the running sweep", async () => {
    const lease = await begun(day(8));
    const before = [await epoch(), Number((await binding(RECEIPTS)).policy_epoch)] as const;
    await exclude("SRC-A-GD1", "2026");
    expect(await epoch()).toBeGreaterThan(before[0]);
    expect(Number((await binding(RECEIPTS)).policy_epoch)).toBeGreaterThan(before[1]);
    for (const ref of ["T-1", "T-2", "T-3"]) expect(await availability(ref)).toEqual(["revoked"]);
    expect(await availability("SC-01")).toEqual(["available"]);
    expect(await errorOf(record(lease, day(8), pageOf([ROOT])))).toBe("no context");
    const { rows } = await db.admin.query(
      `select count(*)::int as n from ops.revocation_journal j join source.scope_rule r on r.scope_rule_id = j.object_id
       where j.new_state = 'excluded' and r.target_ref = '2026'`,
    );
    expect(rows[0].n).toBe(1);
  });

  it("gives nothing back when it ends, until a sweep finds the same file again", async () => {
    await db.admin.query(
      `update source.evidence e set availability = 'suppressed' from source.item_revision r, source.drive_item i
       where r.item_revision_id = e.item_revision_id and i.drive_item_id = r.drive_item_id and i.native_item_ref = 'T-2'`,
    );
    await lift("2026");
    expect([await availability("T-1"), await availability("T-2")]).toEqual([["revoked"], ["suppressed"]]);
    const files = [file("T-1", "r1", day(1)), file("T-2", "r1", day(1))];
    await read(RECEIPTS, day(9), pageOf([ROOT], { folders: ["2026"] }), pageOf(["2026", ROOT], { items: files }));
    // What a person withdrew stays withdrawn.
    expect([await availability("T-1"), await availability("T-2")]).toEqual([["available"], ["suppressed"]]);
  });

  it("counts for the folder above the selected one as well", async () => {
    await read(RECEIPTS, day(10), pageOf([ROOT, "ABOVE"], { items: [file("SC-01", "r1", day(1))] }));
    await exclude("SRC-A-GD1", "ABOVE");
    expect(await availability("SC-01")).toEqual(["revoked"]);
    await lift("ABOVE");
  });

  it("can never be ended or changed when it is the Personal Vault", async () => {
    await exclude("SRC-A-OD1", "VAULT", "personal_vault");
    await expect(lift("VAULT")).rejects.toMatchObject({ code: "23514" });
    await owner(async () => {
      for (const change of ["update source.scope_rule set reason = 'other'", "delete from source.scope_rule"])
        expect(await refusal(db.app, `${change} where target_ref = 'VAULT'`)).toBe("42501");
    });
  });

  it("belongs to its account and its household only", async () => {
    await asPrincipal(db.app, ["user", b.session, "rest:sources"], async () => {
      expect((await db.app.query("select 1 from source.scope_rule where kind = 'exclude'")).rowCount).toBe(0);
    });
    const lease = await only("SRC-A-GD2/Inbox", day(10));
    expect(await run(lease, "begin_sweep", day(10))).toMatchObject({ denied: [], selected: [] });
  });
});

describe("a selected folder inside another one", () => {
  it("is not entered by the outer sweep, also when it belongs to somebody's health", async () => {
    await select("SRC-A-GD1", "LABS", true, a.self);
    const lease = await only(RECEIPTS, day(11));
    const begun = await run(lease, "begin_sweep", day(11));
    expect(begun.selected).toContain("LABS");
    const visible = await asPrincipal(db.app, ["job", verifier(lease), "job:drive_sweep"], () =>
      db.app.query("select 1 from source.drive_binding where root_item_ref = 'LABS'"),
    );
    expect(visible.rowCount).toBe(0);
    expect(await record(lease, day(11), pageOf([ROOT], { folders: ["LABS"] }))).toMatchObject({
      outcome: "complete",
    });
    const again = await only(RECEIPTS, day(11, "10:04"));
    await run(again, "begin_sweep", day(11, "10:04"));
    await db.admin.query("update source.scan_checkpoint set folder_ref = 'LABS' where drive_binding_id = $1", [
      id(RECEIPTS),
    ]);
    const inner = pageOf(["LABS", ROOT], { items: [file("LAB-1", "r1", day(11))] });
    expect(await record(again, day(11, "10:04"), inner)).toEqual({ outcome: "out_of_scope" });
  });

  it("stays closed to the outer one when it is no longer selected", async () => {
    await owner(() => db.app.query("update source.drive_binding set state = 'removed' where root_item_ref = 'LABS'"));
    expect(await exclusions("SRC-A-GD1")).toContainEqual({ target_ref: "LABS", reason: "former_folder" });
    await db.admin.query("update source.scan_checkpoint set folder_ref = null where drive_binding_id = $1", [
      id(RECEIPTS),
    ]);
    const answer = await read(RECEIPTS, day(12), pageOf([ROOT], { folders: ["LABS"] }));
    expect(answer).toEqual({ outcome: "complete", registered: 0 });
    // The person can end this exclusion. The folder keeps the marker, so it is still not read, and the sweep says so.
    await lift("LABS");
    await read(RECEIPTS, day(12, "10:04"), pageOf([ROOT], { folders: ["LABS"] }));
    expect((await coverage("SRC-A-GD1")).drive_knowledge).toEqual(["slot", "partial"]);
  });

  it("leaves no exclusion behind when it does not lie in another selected folder", async () => {
    await db.admin.query("update source.connection set state = 'active' where connection_id = $1", [id("SRC-A-OD2")]);
    await select("SRC-A-OD2", "OUTER");
    await select("SRC-A-OD2", "BESIDE");
    await select("SRC-A-OD2", "INNER");
    await read("BESIDE", day(12), pageOf(["BESIDE", "OTHER"]));
    await read("INNER", day(12), pageOf(["INNER", "MIDDLE", "OUTER", "TOP"]));
    expect((await binding("INNER")).root_chain).toEqual(["MIDDLE", "OUTER", "TOP"]);
    for (const root of ["BESIDE", "INNER"])
      await owner(() =>
        db.app.query("update source.drive_binding set state = 'removed' where root_item_ref = $1", [root]),
      );
    expect(await exclusions("SRC-A-OD2")).toEqual([{ target_ref: "INNER", reason: "former_folder" }]);
    await owner(() => db.app.query("update source.drive_binding set state = 'removed' where root_item_ref = 'OUTER'"));
  });

  it("can be selected again, also for another purpose", async () => {
    await owner(() =>
      db.app.query(
        `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label)
         values ($1, $2, $3, 'main', 'BESIDE', 'Again')`,
        [a.tenant, id("again"), id("SRC-A-OD2")],
      ),
    );
    await expect(select("SRC-A-OD2", "BESIDE")).rejects.toMatchObject({ code: "23505" });
    await owner(() => db.app.query("update source.drive_binding set state = 'removed' where label = 'Again'"));
  });
});

describe("a deep folder", () => {
  it("is read down to twenty levels below the selected one. What lies deeper is a gap", async () => {
    const way = (depth: number) => [...Array.from({ length: depth }, (_, i) => `L${depth - i}`), ROOT];
    const pages = Array.from({ length: 21 }, (_, depth) => pageOf(way(depth), { folders: [`L${depth + 1}`] }));
    expect(await read(RECEIPTS, day(13, "09:04"), ...pages)).toMatchObject({ outcome: "complete" });
    expect((await coverage("SRC-A-GD1")).drive_knowledge).toEqual(["slot", "partial"]);
    expect(await traces("L21")).toEqual([]);
    await read(RECEIPTS, day(13, "10:04"), pageOf([ROOT]));
  });
});

describe("a folder that cannot be verified", () => {
  const open = async () =>
    (
      await db.admin.query(
        "select kind, source_ref, owner_account_id from ops.exception where state = 'open' and object_id = $1",
        [id(RECEIPTS)],
      )
    ).rows;
  const activate = () =>
    owner(() =>
      db.app.query("update source.drive_binding set state = 'active' where drive_binding_id = $1", [id(RECEIPTS)]),
    );
  const stop = async (now: string, args: object) => {
    const lease = await only(RECEIPTS, now);
    await run(lease, "begin_sweep", now);
    expect(await run(lease, "stop_sweep", now, args)).toEqual({ outcome: "stopped" });
    expect((await binding(RECEIPTS)).state).toBe("unverified");
    expect((await coverage("SRC-A-GD1")).drive_knowledge).toEqual(["slot", "failed"]);
    const next = await only(RECEIPTS, now.replace("T08", "T09"));
    // The way up is tested again. Only an unknown location waits for the person.
    const outcome = "location" in args ? "not_active" : "check";
    expect(await run(next, "begin_sweep", now.replace("T08", "T09"))).toMatchObject({ outcome });
  };

  it("stops when the way up cannot be followed. What was read before stays, with the gap", async () => {
    await read(RECEIPTS, day(13, "11:04"), pageOf([ROOT], { items: [file("SC-01", "r1", day(1))] }));
    await stop(day(14), { reason: "incomplete_ancestry" });
    expect(await availability("SC-01")).toEqual(["available"]);
    expect(await open()).toEqual([]);
    await activate();
  });

  it("stops and takes everything away when the folder itself is deleted, until a sweep has seen the files again", async () => {
    await stop(day(14, "10:04"), { reason: "root_gone" });
    expect(await availability("SC-01")).toEqual(["revoked"]);
    await activate();
    expect(await availability("SC-01")).toEqual(["revoked"]);
    await read(RECEIPTS, day(14, "12:04"), pageOf([ROOT], { items: [file("SC-01", "r1", day(1))] }));
    await exclude("SRC-A-GD1", "ELSEWHERE");
    expect(await availability("SC-01")).toEqual(["available"]);
    await lift("ELSEWHERE");
  });

  it("stops and takes everything away when it was moved into an excluded folder", async () => {
    await exclude("SRC-A-GD1", "CLOSED");
    await stop(day(15), { reason: "excluded", path: [ROOT, "CLOSED"] });
    expect(await availability("SC-01")).toEqual(["revoked"]);
    await lift("CLOSED");
    await activate();
  });

  it("stops at an unknown location and asks the owner of the source, who excludes it or allows it", async () => {
    await stop(day(16), { reason: "unknown_location", location: "CAMERA" });
    expect(await open()).toEqual([{ kind: "unknown_location", source_ref: "CAMERA", owner_account_id: a.account }]);
    const { rows } = await db.admin.query(
      "select exception_id, row_version from ops.exception where source_ref = 'CAMERA'",
    );
    const counted = await owner(() =>
      db.app.query("select bucket from life.bucket_members(ops.clock_now(), 'America/Toronto') where object_id = $1", [
        rows[0].exception_id,
      ]),
    );
    expect(counted.rows).toEqual([{ bucket: "processing_failures" }]);
    // The line is answered with a rule and never closed by hand.
    const closing = { id: rows[0].exception_id, expected_version: rows[0].row_version, reason: "resolved_outside" };
    const answer = await callApi<Any>(
      db.app,
      ["user", a.session, "rest:closeException"],
      "api.close_exception",
      { ...closing, request_key: "close-1", fingerprint: "00" },
      { mode: "write" },
    );
    expect(answer).toMatchObject({ outcome: "invalid" });
    await rule("include", "CAMERA");
    expect(await open()).toEqual([]);
    const lease = await only(RECEIPTS, day(17));
    expect(await run(lease, "begin_sweep", day(17))).toMatchObject({ outcome: "scan", allowed: ["CAMERA"] });
    // An allowed location is ended like an exclusion, and the location then stops the folder again.
    await owner(() =>
      db.app.query("update source.scope_rule set ended_at = ops.clock_now() where target_ref = 'CAMERA'"),
    );
    expect(await errorOf(record(lease, day(17), pageOf([ROOT])))).toBe("no context");
    await stop(day(18), { reason: "unknown_location", location: "CAMERA" });
    await exclude("SRC-A-GD1", "CAMERA", "photo_collection");
    expect(await open()).toEqual([]);
    expect((await binding(RECEIPTS)).state).toBe("active");
  });

  it("is never a whole drive", async () => {
    await expect(select("SRC-A-GD1", "main")).rejects.toMatchObject({ code: "23514" });
  });
});

describe("the version of a source", () => {
  const version = async () =>
    (await db.admin.query("select row_version from source.connection where connection_id = $1", [id("SRC-A-GD1")]))
      .rows[0].row_version;

  it("rises by one with every change of its policy, however many rows it writes, and not with a sweep", async () => {
    const before = await version();
    await owner(async () => {
      await db.app.query("update source.connection set account_alias = 'Renamed' where connection_id = $1", [
        id("SRC-A-GD1"),
      ]);
      for (const target of ["V-1", "V-2"])
        await db.app.query(
          `insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason) values ($1, $2, 'exclude', 'main', $3, 'other')`,
          [a.tenant, id("SRC-A-GD1"), target],
        );
    });
    expect(await version()).toBe(before + 1);
    await read(RECEIPTS, day(18, "10:04"), pageOf([ROOT]));
    expect(await version()).toBe(before + 1);
    await lift("V-1");
    expect(await version()).toBe(before + 2);
  });

  it("does not wait for the next change to count: an exclusion raises the epoch of every folder of the account", async () => {
    const epochs = async () =>
      (
        await db.admin.query(
          "select policy_epoch from source.drive_binding where connection_id = $1 and state <> 'removed' order by 1",
          [id("SRC-A-GD1")],
        )
      ).rows.reduce((sum, row) => sum + Number(row.policy_epoch), 0);
    const [count, before] = [
      (
        await db.admin.query("select 1 from source.drive_binding where connection_id = $1 and state <> 'removed'", [
          id("SRC-A-GD1"),
        ])
      ).rowCount ?? 0,
      await epochs(),
    ];
    await lift("V-2");
    expect(await epochs()).toBe(before + count);
  });
});

describe("the purposes of a folder", () => {
  it("are kept apart: with knowledge off an Inbox still works, and with neither nothing is read", async () => {
    await read(RECEIPTS, day(16), pageOf([ROOT], { items: [file("SC-01", "r1", day(1))] }));
    await owner(async () => {
      await db.app.query(
        `insert into source.folder_binding (tenant_id, folder_binding_id, connection_id, drive_binding_id, logical_destination)
         values ($1, $2, $3, $4, 'vehicle')`,
        [a.tenant, id("vehicle"), id("SRC-A-GD1"), id(RECEIPTS)],
      );
      await db.app.query("update source.drive_binding set knowledge_enabled = false where drive_binding_id = $1", [
        id(RECEIPTS),
      ]);
    });
    expect(await availability("SC-01")).toEqual(["available"]);
    expect(await read(RECEIPTS, day(17), pageOf([ROOT]))).toMatchObject({ outcome: "complete" });
    await owner(() =>
      db.app.query("update source.folder_binding set state = 'removed' where folder_binding_id = $1", [id("vehicle")]),
    );
    expect(await availability("SC-01")).toEqual(["revoked"]);
    const lease = await only(RECEIPTS, day(18));
    expect(await run(lease, "begin_sweep", day(18))).toEqual({ outcome: "not_active" });
  });

  it("make a source a gap until a new folder was read (section 08, rule 1)", async () => {
    expect(await coverage("SRC-A-OD2")).toEqual({ drive_knowledge: ["not_connected", null] });
    await select("SRC-A-OD2", "CONTRACTS");
    expect(await coverage("SRC-A-OD2")).toEqual({ drive_knowledge: ["slot", null] });
    await read("CONTRACTS", day(18), pageOf(["CONTRACTS"]));
    expect(await coverage("SRC-A-OD2")).toEqual({ drive_knowledge: ["slot", "completed"] });
    await select("SRC-A-OD2", "MANUALS");
    expect(await coverage("SRC-A-OD2")).toEqual({ drive_knowledge: ["slot", null] });
    await owner(() =>
      db.app.query("update source.drive_binding set state = 'removed' where connection_id = $1", [id("SRC-A-OD2")]),
    );
    expect(await coverage("SRC-A-OD2")).toEqual({ drive_knowledge: ["not_connected", null] });
  });
});

describe("an account", () => {
  const [ONE, TWO] = ["SRC-A-GD1/Insurance", "SRC-A-GD2/Inbox"];

  it("has files of its own, also when another account uses the same identity (SC-11)", async () => {
    await read(ONE, day(19), pageOf(["SRC-A-GD1.Insurance"], { items: [file("SAME", "r1", day(19), "one.pdf")] }));
    await read(TWO, day(19), pageOf(["SRC-A-GD2.Inbox"], { items: [file("SAME", "r1", day(19), "two.pdf")] }));
    const { rows } = await db.admin.query(
      `select r.name_label as name from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
       where i.native_item_ref = 'SAME' order by 1`,
    );
    expect(rows).toEqual([{ name: "one.pdf" }, { name: "two.pdf" }]);
  });

  it("loses everything when it is disconnected, and starts with no folder when it is connected again (SC-09)", async () => {
    const copy = await readCopy(db.database, db.seed.exportVerifier, day(20));
    const state = (name: string) =>
      owner(() =>
        db.app.query("update source.connection set state = $2 where connection_id = $1", [id("SRC-A-GD1"), name]),
      );
    await exclude("SRC-A-GD1", "LATER");
    await state("disconnected");
    expect((await availability("SAME")).sort()).toEqual(["available", "revoked"]);
    await state("active");
    const { rows } = await db.admin.query(
      `select count(*) filter (where state <> 'removed' or knowledge_enabled)::int as folders from source.drive_binding where connection_id = $1`,
      [id("SRC-A-GD1")],
    );
    expect(rows).toEqual([{ folders: 0 }]);
    expect((await availability("SAME")).sort()).toEqual(["available", "revoked"]);

    // The restore of the copy from before does not undo any of it.
    const restored = await restore(copy, "scope_restored");
    try {
      await restrict(restored, await readCopy(db.database, db.seed.exportVerifier, day(21)));
      await withClient(connection("postgres", restored), async (client) => {
        const of = async (text: string) => (await client.query(text, [id("SRC-A-GD1")])).rows[0].n;
        expect(
          await of(
            "select count(*)::int as n from source.scope_rule where connection_id = $1 and target_ref = 'LATER' and ended_at is null",
          ),
        ).toBe(1);
        expect(
          await of(
            "select count(*)::int as n from source.drive_binding where connection_id = $1 and (state <> 'removed' or knowledge_enabled)",
          ),
        ).toBe(0);
        expect(
          await of(
            "select count(*)::int as n from source.evidence where connection_id = $1 and availability = 'available'",
          ),
        ).toBe(0);
      });
    } finally {
      await dropDatabase(restored);
    }
  });
});
