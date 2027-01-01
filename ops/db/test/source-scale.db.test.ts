// KD-01 and KD-03: a choice and a sweep for an account with many files (API contract 05C, Data Design section 08). Each
// has to end within the time that one statement gets, and leave room for a slower machine.
import { beforeAll, expect, it } from "vitest";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, useDatabase } from "./suite.ts";
import { type Any, pageOf, sweeper } from "./sweeper.ts";

const db = useDatabase("source_scale");
let a: Actor;
const { only, run } = sweeper(db, () => a.tenant);
const LONGEST_MS = 4_000;
/** Runs it in the role of the application, under the limit of the data access. */
async function timed<T>(work: () => Promise<T>): Promise<T> {
  await db.app.query("set statement_timeout = '8s'"); // STATEMENT_TIMEOUT_MS of the data access
  const start = Date.now();
  const result = await work();
  expect(Date.now() - start).toBeLessThan(LONGEST_MS);
  return result;
}
const available = async () =>
  (
    await db.admin.query(
      `select count(*) filter (where availability = 'available')::int as available,
         (select count(*) filter (where last_seen_at is not null)::int from source.drive_item) as seen
       from source.evidence where item_revision_id is not null`,
    )
  ).rows[0];

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-02-28T08:00:00-05:00");
  // 500 folders below Receipts, the first 100 at the top, and 39 files in each.
  await db.admin.query(
    `with i as (
       insert into source.drive_item (tenant_id, connection_id, drive_binding_id, drive_ref, native_item_ref, kind, parent_ref)
       select $1, $2, $3, 'main', 'f' || n, case when n <= 500 then 'folder' else 'file' end,
         case when n <= 100 then 'SRC-A-GD1.Receipts' when n <= 500 then 'f' || (1 + n % 100) else 'f' || (1 + n % 500) end
       from generate_series(1, 20000) n returning *
     ), r as (
       insert into source.item_revision (tenant_id, drive_item_id, revision_no, revision_ref, name_label)
       select $1, drive_item_id, 1, 'r', 'x' from i where kind = 'file' returning *
     )
     insert into source.evidence (tenant_id, kind, connection_id, item_revision_id)
     select $1, 'item_revision', $2, item_revision_id from r`,
    [a.tenant, idOf(a.tenant, "SRC-A-GD1"), idOf(a.tenant, "SRC-A-GD1/Receipts")],
  );
  await db.admin.query("analyze source.drive_item, source.item_revision, source.evidence");
});

const choice = (...excluded: number[]) => ({
  state: "active",
  folders: ["Inbox", "Insurance", "Receipts"].map((label) => ({
    ...{ root_ref: `SRC-A-GD1.${label}`, drive_ref: "main", label, knowledge: label !== "Inbox" },
    ...{ destination: label === "Inbox" ? "personal" : null, subject_id: null },
  })),
  exclusions: excluded.map((n) => ({
    ...{ target_ref: `f${n}`, drive_ref: "main", reason: "private", note: null },
  })),
  allowed_locations: [],
});
const call = (name: string, args: object) =>
  callApi<Any>(
    db.app,
    ["user", a.session, name === "preview_source" ? "rest:previewSource" : "rest:changeSource"],
    `api.${name}`,
    { id: idOf(a.tenant, "SRC-A-GD1"), found: [], ...args },
    { mode: "write" },
  );
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

it("takes as many exclusions as a request may have for 20,000 items", async () => {
  const { data } = await timed(() => call("preview_source", { choice: choice(...range(401, 500)) }));
  // 39 files in each of the excluded folders.
  expect(data.withdraws).toBe(3_900);
}, 60_000);

it("takes half of 20,000 items away when a person excludes the folders above them", async () => {
  // As after the first sweep of a large folder, before the database has counted its rows again.
  await db.admin.query("update source.drive_item set last_seen_at = '2027-03-01T07:00:00-05:00'");
  // Each of the first hundred folders holds 39 files, and the four folders in it as many.
  const wanted = choice(...range(1, 50));
  const { data } = await call("preview_source", { choice: wanted });
  expect(data.withdraws).toBe(50 * 5 * 39);
  const answer = await timed(() =>
    call("change_source", {
      ...{ choice: wanted, digest: data.digest, expected_version: data.row_version },
      confirmed: data.to_confirm.map((x: Any) => x.code),
      ...{ request_key: "1".repeat(64), fingerprint: "2".repeat(64) },
    }),
  );
  expect(answer).toMatchObject({ outcome: "committed", data: { evidence_withdrawn: 9_750 } });
  expect(await available()).toMatchObject({ available: 9_750 });
}, 60_000);

it("asks about the first twenty folders of 10,000 items that no listing showed, and settles them", async () => {
  const now = "2027-03-01T08:04:00-05:00";
  const lease = await only("SRC-A-GD1/Receipts", now);
  await run(lease, "begin_sweep", now);
  const answer = await timed(() => run(lease, "record_page", now, pageOf(["SRC-A-GD1.Receipts"])));
  expect(answer.outcome).toBe("ask");
  expect(answer.ask.map((question: Any) => question.below.length)).toEqual(Array(20).fill(20));
  const answers = answer.ask.map(({ ref, below }: Any) => ({
    ...{ ref, gone: true, below: below.map((inner: string) => ({ ref: inner, gone: true })) },
  }));
  const next = await timed(() => run(lease, "record_answers", now, { answers }));
  expect(next.outcome).toBe("ask");
  expect(await available()).toMatchObject({ available: 9_750 - 20 * 5 * 39 });
  await run(lease, "pause_sweep", now, { error: null, untouched: false });
}, 60_000);

it("takes everything away when the selected folder is in the trash", async () => {
  await db.admin.query("update source.scope_rule set ended_at = now() where kind = 'exclude' and ended_at is null");
  await db.admin.query("update source.drive_item set removed_at = null, last_seen_at = '2027-03-01T09:00:00-05:00'");
  await db.admin.query("update source.evidence set availability = 'available' where item_revision_id is not null");
  const now = "2027-03-02T08:04:00-05:00";
  const lease = await only("SRC-A-GD1/Receipts", now);
  await run(lease, "begin_sweep", now);
  await timed(() => run(lease, "stop_sweep", now, { reason: "root_gone" }));
  const { rows } = await db.admin.query(
    `select count(*)::int as n from source.evidence e join source.item_revision r using (item_revision_id) join source.drive_item i using (drive_item_id)
     where i.drive_binding_id = $1 and (e.availability = 'available' or i.last_seen_at is not null)`,
    [idOf(a.tenant, "SRC-A-GD1/Receipts")],
  );
  expect(rows).toEqual([{ n: 0 }]);
}, 60_000);
