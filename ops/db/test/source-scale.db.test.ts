// KD-01: a choice for an account with many files (API contract 05C). It has to end within the time that one statement gets.
import { beforeAll, expect, it } from "vitest";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, useDatabase } from "./suite.ts";
import type { Any } from "./sweeper.ts";

const db = useDatabase("source_scale");
let a: Actor;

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

it("takes as many exclusions as a request may have for 20,000 items within the time of one statement", async () => {
  await db.app.query("set statement_timeout = '8s'"); // STATEMENT_TIMEOUT_MS of the data access
  const choice = {
    state: "active",
    folders: ["Inbox", "Insurance", "Receipts"].map((label) => ({
      ...{ root_ref: `SRC-A-GD1.${label}`, drive_ref: "main", label, knowledge: label !== "Inbox" },
      ...{ destination: label === "Inbox" ? "personal" : null, subject_id: null },
    })),
    exclusions: Array.from({ length: 100 }, (_, n) => ({
      ...{ target_ref: `f${n + 401}`, drive_ref: "main", reason: "private", note: null },
    })),
    allowed_locations: [],
  };
  const start = Date.now();
  const { data } = await callApi<Any>(
    db.app,
    ["user", a.session, "rest:previewSource"],
    "api.preview_source",
    { id: idOf(a.tenant, "SRC-A-GD1"), choice, found: [] },
    { mode: "write" },
  );
  // 39 files in each of the excluded folders.
  expect(data.withdraws).toBe(3_900);
  expect(Date.now() - start).toBeLessThan(4_000); // and leaves room for a slower machine
}, 60_000);
