// KD-03 and KD-04: where a file lies decides whether it counts (Data Design section 08, folder rules 8, 9 and 14 to 16).
// The sweep itself runs here, against the real database and a simulated drive. Simulation: no provider is called. The same
// cases run for both providers, each from a file of its own with its own database.
import { createSimulatedDrive, type SimulatedAccount } from "@aidar/simulators/drive";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Actor, idOf, put } from "../../../ops/db/test/seed.ts";
import { seedSources } from "../../../ops/db/test/slice-seed.ts";
import { asPrincipal, callApi, useDatabase } from "../../../ops/db/test/suite.ts";
import { type Any, type Lease, sweeper } from "../../../ops/db/test/sweeper.ts";
import { googleDrive, oneDrive } from "../src/drive.ts";
import { sweep } from "../src/sweep.ts";

const PROVIDERS = {
  google_drive: { read: googleDrive, items: "/drive/v3/files/" },
  onedrive: { read: oneDrive, items: "/v1.0/me/drive/items/" },
};
type Provider = keyof typeof PROVIDERS;

export function placementCases(provider: Provider) {
  const db = useDatabase(`placement_${provider}`);
  const SOURCE = "SRC-A-GD1";
  const [RECEIPTS, INSURANCE, INBOX] = ["Receipts", "Insurance", "Inbox"].map((name) => `${SOURCE}.${name}`) as [
    string,
    string,
    string,
  ];
  const HOUR = 3_600_000;
  let a: Actor;
  let simulator = createSimulatedDrive();
  let drive: SimulatedAccount;
  /** Called before each request to the provider, with its number. */
  let during: (request: number) => void = () => {};
  let now = Date.parse("2027-03-01T08:04:00-05:00");

  const id = (name: string) => idOf(a.tenant, name);
  const bindingOf = (root: string) => id(root.replace(".", "/"));
  const { claim, run } = sweeper(db, () => a.tenant);
  const time = () => new Date(now).toISOString();
  const query = async (text: string, values: unknown[] = []): Promise<Any[]> =>
    (await db.admin.query(text, values)).rows;

  /** One run of the schedule, as the Worker does it. */
  function hour(limit?: number) {
    const as = (name: string) => (job: Lease, args: object) => run(job, name, time(), args);
    return sweep({
      claim: (most) => claim(time(), limit ?? most) as Any,
      begin: (job) => run(job as Lease, "begin_sweep", time()),
      open: (scan) =>
        PROVIDERS[scan.provider as Provider].read(
          async (url, init) => {
            during(simulator.requests());
            const request = { method: "GET", url, headers: new Headers(init.headers), body: "" };
            const { status, body, headers } = simulator.handle(request);
            return new Response(body, { status, headers });
          },
          simulator.origin,
          scan.connection_id,
        ),
      record: as("record_page") as Any,
      answer: (job, answers) => run(job as Lease, "record_answers", time(), { answers }),
      resume: (job, path) => run(job as Lease, "resume_sweep", time(), { path }),
      stop: as("stop_sweep") as Any,
      pause: (job, error, untouched = false) => run(job as Lease, "pause_sweep", time(), { error, untouched }),
    });
  }
  /** Makes these folders due now, and no other. */
  const due = (...roots: string[]) =>
    query(
      "update ops.job set due_at = case when object_id = any ($1::uuid[]) then $2::timestamptz else 'infinity' end",
      [...[roots.map(bindingOf), time()]],
    );
  /** Sweeps these folders, one after the other. */
  async function swept(...roots: string[]) {
    for (const root of roots) {
      now += HOUR;
      await due(root);
      await hour();
    }
  }
  /** The following hours as they come, until so many have passed. */
  async function pass(hours: number) {
    for (const end = now + hours * HOUR; now < end; now += HOUR) {
      const open = await query("select 1 from ops.job where due_at <= $1 and kind = 'drive_sweep' limit 1", [time()]);
      if (open.length > 0) await hour();
    }
  }
  const availability = async (...refs: string[]) => {
    const rows = await query(
      `select i.native_item_ref as ref, min(e.availability) as first, max(e.availability) as last from source.drive_item i
     join source.item_revision r using (tenant_id, drive_item_id) join source.evidence e using (tenant_id, item_revision_id)
     where i.native_item_ref = any ($1) group by 1`,
      [refs],
    );
    return refs.map((ref) => {
      const row = rows.find((row) => row.ref === ref);
      return row?.first === row?.last ? (row?.first ?? null) : "mixed";
    });
  };
  const file = (ref: string, parent: string, revision = "1") =>
    drive.put({ ...{ id: ref, parent, name: `${ref}.pdf`, revision }, modified: "2027-02-28T10:00:00-05:00" });
  const owner = (text: string, values: unknown[]) =>
    asPrincipal(db.app, ["user", a.session, "rest:sources"], () => db.app.query(text, values), "commit");
  const exclude = (ref: string) =>
    owner(
      `insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason) values ($1, $2, 'exclude', 'main', $3, 'private')`,
      [a.tenant, id(SOURCE), ref],
    );
  const lift = (ref: string) =>
    owner("update source.scope_rule set ended_at = ops.clock_now() where target_ref = $1 and kind = 'exclude'", [ref]);
  const describeRoot = async (root: string) =>
    (
      await query(
        `select b.state, b.stopped_by, k.last_outcome, k.not_listed from source.drive_binding b
       join source.scan_checkpoint k using (tenant_id, drive_binding_id) where b.drive_binding_id = $1`,
        [bindingOf(root)],
      )
    )[0];

  beforeAll(async () => {
    a = db.seed.actors["U-A1"] as Actor;
    await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-02-28T08:00:00-05:00");
    await query("update source.connection set provider = $2 where connection_id = $1", [id(SOURCE), provider]);
    await query("update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'");
  });
  beforeEach(async () => {
    // A new drive and an empty memory of it. The selected folders stay.
    simulator = createSimulatedDrive();
    drive = simulator;
    during = () => {};
    for (const root of [RECEIPTS, INSURANCE, INBOX]) drive.addFolder(root);
    drive.addFolder("ELSEWHERE");
    await query("truncate source.drive_item cascade");
    await query("update source.scope_rule set ended_at = now() where kind = 'exclude' and ended_at is null");
    await query(
      "update source.scan_checkpoint set run_id = null, not_listed = null, last_outcome = null, turn_at = null",
    );
    await query(
      `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null, attempt = 0, due_at = 'infinity'`,
    );
    await query(
      "update source.drive_binding set state = 'active', root_gone_at = null, root_chain = '{}' where connection_id = $1 and state <> 'removed'",
      [id(SOURCE)],
    );
  });

  /** A folder of processed files, two levels deep. */
  async function filled(root = RECEIPTS) {
    drive.addFolder("YEAR", root);
    drive.addFolder("MONTH", "YEAR");
    file("TOP", root);
    file("IN-YEAR", "YEAR");
    file("IN-MONTH", "MONTH");
    await swept(root);
    expect(await availability("TOP", "IN-YEAR", "IN-MONTH")).toEqual(["available", "available", "available"]);
  }
  const ALL = ["TOP", "IN-YEAR", "IN-MONTH"];

  describe("a file or a folder that is no longer where it was", () => {
    it.each([
      [
        "a file in the trash",
        () => drive.trash("TOP"),
        () => drive.trash("TOP", false),
        ["revoked", "available", "available"],
      ],
      [
        "a folder in the trash",
        () => drive.trash("YEAR"),
        () => drive.trash("YEAR", false),
        ["available", "revoked", "revoked"],
      ],
      [
        "a folder moved to one that is not selected",
        () => drive.move("YEAR", "ELSEWHERE"),
        () => drive.move("YEAR", RECEIPTS),
        ["available", "revoked", "revoked"],
      ],
      [
        "a file moved to one that is not selected",
        () => drive.move("TOP", "ELSEWHERE"),
        () => drive.move("TOP", INSURANCE),
        ["revoked", "available", "available"],
      ],
    ])("counts no more after the next sweep, and again when it is back: %s", async (_, away, back, expected) => {
      await filled();
      away();
      await swept(RECEIPTS);
      expect(await availability(...ALL)).toEqual(expected);
      expect(await describeRoot(RECEIPTS)).toMatchObject({ state: "active", last_outcome: "completed", not_listed: 0 });
      back();
      await swept(RECEIPTS, INSURANCE);
      expect(await availability(...ALL)).toEqual(["available", "available", "available"]);
    });

    // OneDrive has no such answer, and a case that is left out would count as not run.
    if (provider === "google_drive")
      it("is found in the trash although the provider still answers for it with its old folder", async () => {
        await filled();
        drive.trash("YEAR");
        const answer = simulator.handle({
          ...{ method: "GET", url: `${simulator.origin}/drive/v3/files/IN-MONTH`, body: "" },
          headers: new Headers({ authorization: "Bearer token" }),
        });
        expect(JSON.parse(answer.body as string)).toMatchObject({ parents: ["MONTH"], trashed: true });
        await swept(RECEIPTS);
        expect(await availability("IN-MONTH")).toEqual(["revoked"]);
      });

    it("is deleted for good", async () => {
      await filled();
      drive.remove("YEAR");
      await swept(RECEIPTS);
      expect(await availability(...ALL)).toEqual(["available", "revoked", "revoked"]);
    });

    it("is moved into an excluded folder", async () => {
      await filled();
      drive.addFolder("SECRET", RECEIPTS);
      await exclude("SECRET");
      drive.move("YEAR", "SECRET");
      await swept(RECEIPTS);
      expect(await availability(...ALL)).toEqual(["available", "revoked", "revoked"]);
      expect(simulator.trace().some((url) => url.includes("SECRET"))).toBe(false);
    });

    it.each([
      ["the old folder first", [RECEIPTS, INSURANCE]],
      ["the new folder first", [INSURANCE, RECEIPTS]],
    ])("keeps counting when it is moved to another selected folder, %s", async (_, order) => {
      await filled();
      const before = await query("select drive_item_id, native_item_ref from source.drive_item order by 2");
      drive.move("YEAR", INSURANCE);
      drive.move("TOP", INSURANCE);
      for (const root of order) {
        await swept(root);
        expect(await availability(...ALL), root).toEqual(["available", "available", "available"]);
      }
      const after = await query("select drive_item_id, native_item_ref from source.drive_item order by 2");
      expect(after, "the same items, and no new ones").toEqual(before);
      const [{ n }] = (await query("select count(*)::int as n from source.item_revision")) as [Any];
      expect(n).toBe(3);
    });

    it("is not asked about a second time", async () => {
      await filled();
      drive.trash("YEAR");
      await swept(RECEIPTS);
      const before = simulator.trace().length;
      await swept(RECEIPTS);
      expect(simulator.trace().slice(before).join()).not.toMatch(/YEAR|MONTH/);
    });

    it("does not hold its old folder up when another sweep has found it in the meantime", async () => {
      await filled();
      drive.move("TOP", INSURANCE);
      drive.refuse("TOP", 401);
      await swept(RECEIPTS); // it broke off with the question
      drive.refuse("TOP", null);
      const open = async () =>
        (await query("select asking from source.scan_checkpoint where drive_binding_id = $1", [bindingOf(RECEIPTS)]))[0]
          .asking;
      expect(await open()).toBe(true);
      await swept(INSURANCE);
      file("NEW", RECEIPTS);
      await swept(RECEIPTS);
      expect(await open()).toBe(false);
      expect((await describeRoot(RECEIPTS)).last_outcome).toBe("completed");
      await swept(RECEIPTS);
      expect(await availability("NEW", ...ALL)).toEqual(["available", "available", "available", "available"]);
    });

    it("changes nothing while the provider does not answer", async () => {
      await filled();
      drive.trash("YEAR");
      for (const ref of [RECEIPTS, "YEAR", "MONTH"]) drive.refuse(ref, 503);
      await swept(RECEIPTS, RECEIPTS);
      expect(await availability(...ALL)).toEqual(["available", "available", "available"]);
    });

    it("takes the evidence of every revision away, and brings every one back", async () => {
      file("TWICE", RECEIPTS, "1");
      await swept(RECEIPTS);
      file("TWICE", RECEIPTS, "2");
      await swept(RECEIPTS);
      drive.trash("TWICE");
      await swept(RECEIPTS);
      expect(await availability("TWICE")).toEqual(["revoked"]);
      file("TWICE", RECEIPTS, "3");
      await swept(RECEIPTS);
      expect(await availability("TWICE")).toEqual(["available"]);
      const [{ n }] = (await query("select count(*)::int as n from source.item_revision")) as [Any];
      expect(n).toBe(3);
    });
  });

  describe("a folder that was deleted after its files were moved out", () => {
    const files = (count: number) => Array.from({ length: count }, (_, i) => `F-${String(i).padStart(2, "0")}`);
    async function emptied(count: number) {
      drive.addFolder("OLD", RECEIPTS);
      for (const ref of files(count)) file(ref, "OLD");
      await swept(RECEIPTS);
      for (const ref of files(count)) drive.move(ref, INSURANCE);
      drive.remove("OLD");
    }

    it("hides none of up to twenty files", async () => {
      await emptied(20);
      await swept(RECEIPTS);
      await pass(3);
      expect(new Set(await availability(...files(20)))).toEqual(new Set(["available"]));
      const [{ seen }] = (await query(
        "select count(*) filter (where removed_at is null and last_seen_at is not null)::int as seen from source.drive_item where kind = 'file'",
      )) as [Any];
      expect(seen).toBe(20);
    });

    it("has the rest of them back after the next hourly sweep, although the other folder was not due", async () => {
      await emptied(24);
      await swept(RECEIPTS);
      const [{ due_at }] = (await query("select due_at from ops.job where object_id = $1", [bindingOf(INSURANCE)])) as [
        Any,
      ];
      expect(due_at, "a folder that is not due for a long time keeps its time in this test").not.toBeNull();
      now += HOUR;
      await hour();
      expect(new Set(await availability(...files(24)))).toEqual(new Set(["available"]));
    });

    it("removes a subfolder that was not found with its folder, and not before", async () => {
      await filled();
      const removed = async () =>
        (
          await query("select native_item_ref as ref from source.drive_item where removed_at is not null order by 1")
        ).map((row) => row.ref);
      drive.remove("YEAR");
      drive.refuse("MONTH", 404);
      await swept(RECEIPTS);
      expect(await removed()).toEqual(["IN-MONTH", "IN-YEAR", "MONTH", "YEAR"]);
    });
  });

  describe("a folder that cannot be listed", () => {
    it("keeps what lies behind it, while everything else is settled and the class is a gap", async () => {
      await filled();
      drive.addFolder("SHUT", RECEIPTS);
      file("BEHIND", "SHUT");
      await swept(RECEIPTS);
      drive.refuse("SHUT", 503);
      drive.remove("BEHIND");
      drive.trash("YEAR");
      await swept(RECEIPTS);
      await pass(3);
      expect(await availability("BEHIND", ...ALL)).toEqual(["available", "available", "revoked", "revoked"]);
      expect(await describeRoot(RECEIPTS)).toEqual({
        ...{ state: "active", stopped_by: null, last_outcome: "partial", not_listed: 1 },
      });
      drive.refuse("SHUT", null);
      await swept(RECEIPTS);
      expect(await availability("BEHIND")).toEqual(["revoked"]);
      expect(await describeRoot(RECEIPTS)).toMatchObject({ last_outcome: "completed", not_listed: 0 });
    });

    it("is not the same as one item about which the provider gives no answer", async () => {
      await filled();
      drive.remove("YEAR");
      drive.move("TOP", "ELSEWHERE");
      drive.refuse("TOP", 503);
      await swept(RECEIPTS);
      expect(await availability(...ALL)).toEqual(["available", "revoked", "revoked"]);
      expect((await describeRoot(RECEIPTS)).last_outcome).toBe("partial");
      drive.refuse("TOP", null);
      await swept(RECEIPTS);
      expect(await availability("TOP")).toEqual(["revoked"]);
    });
  });

  describe("a selected folder that was stopped", () => {
    it.each([
      [
        "root_gone",
        "is put in the trash and restored",
        () => drive.trash(RECEIPTS),
        () => drive.trash(RECEIPTS, false),
      ],
      [
        "excluded",
        "is moved into an excluded folder and back",
        () => drive.move(RECEIPTS, "ELSEWHERE"),
        () => drive.move(RECEIPTS, "main"),
      ],
    ])("has the reason %s when it %s, and its files are back with it", async (reason, _, away, back) => {
      await filled();
      await exclude("ELSEWHERE");
      away();
      await swept(RECEIPTS);
      expect(await describeRoot(RECEIPTS)).toMatchObject({ state: "unverified", stopped_by: reason });
      expect(await availability(...ALL)).toEqual(["revoked", "revoked", "revoked"]);
      const before = simulator.trace().length;
      /** What was asked about the folder since then. */
      const asked = () =>
        simulator
          .trace()
          .slice(before)
          .filter((url) => url.includes(RECEIPTS));
      await pass(24);
      expect(asked(), "nothing before a day has passed").toEqual([]);
      await pass(2);
      expect((await describeRoot(RECEIPTS)).stopped_by).toBe(reason);
      expect(asked().map((url) => new URL(url).pathname)).toEqual([`${PROVIDERS[provider].items}${RECEIPTS}`]);
      back();
      await pass(26);
      expect(await describeRoot(RECEIPTS)).toMatchObject({
        state: "active",
        stopped_by: null,
        last_outcome: "completed",
      });
      expect(await availability(...ALL)).toEqual(["available", "available", "available"]);
    });
  });

  describe("a selected folder in a folder that left another selected folder", () => {
    /** Selects a folder in GROUP, moves GROUP out of the folder that is selected above it, and sweeps both. */
    async function left(nested: string) {
      await filled();
      drive.addFolder("GROUP", RECEIPTS);
      drive.addFolder(nested, "GROUP");
      file("KEPT", nested);
      file("LEFT", "GROUP");
      await owner(
        `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled)
         values ($1, $2, $3, 'main', $4, $4, true)`,
        [a.tenant, id(nested), id(SOURCE), nested],
      );
      await swept(RECEIPTS, nested);
      expect(await availability("KEPT", "LEFT")).toEqual(["available", "available"]);
      drive.move("GROUP", "ELSEWHERE");
      await swept(RECEIPTS);
      expect(await availability("KEPT", "LEFT"), "only what lies outside is hidden").toEqual(["available", "revoked"]);
      await swept(nested);
    }
    const end = (nested: string) =>
      owner("update source.drive_binding set state = 'removed' where drive_binding_id = $1", [id(nested)]);

    it("stays counted through an unrelated removal", async () => {
      await left("NESTED-1");
      drive.trash("TOP");
      await swept(RECEIPTS);
      expect(await availability("KEPT", ...ALL)).toEqual(["available", "revoked", "available", "available"]);
      await end("NESTED-1");
    });

    it("stays counted when the folder that it left is excluded, and not when the one around it is", async () => {
      await left("NESTED-2");
      await exclude(RECEIPTS);
      expect(await availability("KEPT", ...ALL)).toEqual(["available", "revoked", "revoked", "revoked"]);
      await exclude("ELSEWHERE");
      expect(await availability("KEPT")).toEqual(["revoked"]);
      await end("NESTED-2");
    });
  });

  describe("what rests on a file", () => {
    const evidence = async (ref: string) =>
      (
        await query(
          `select e.evidence_id from source.evidence e join source.item_revision r using (tenant_id, item_revision_id)
         join source.drive_item i using (tenant_id, drive_item_id) where i.native_item_ref = $1`,
          [ref],
        )
      )[0].evidence_id as string;
    /** A proposal with one revision for each file. */
    async function propose(name: string, ...files: string[]) {
      const key = { tenant_id: a.tenant, proposal_id: id(name) };
      const first_proposed_at = "2027-02-28T10:00:00-05:00";
      await put(db.admin, "life.proposal", {
        ...{
          ...key,
          kind: "calendar_move",
          changes_provider: true,
          first_proposed_at,
          current_revision_no: files.length,
        },
      });
      for (const [no, ref] of files.entries())
        await put(db.admin, "life.proposal_revision", {
          ...{ ...key, revision_no: no + 1, title: name, content: "{}", digest: Buffer.alloc(32), made_by: a.account },
          ...{ made_at: first_proposed_at, evidence_id: await evidence(ref) },
        });
    }
    const person = (name: string, args: object = {}) =>
      callApi<Any>(db.app, ["user", a.session, "rest:getEvent"], name, args, { now: time() });
    /** What the person sees of these: on a list of today, and when it is opened. */
    const shown = async (...names: string[]) => {
      const { rows } = await owner(
        "select object_id from life.bucket_members($1, 'America/Toronto') where object_kind = 'proposal'",
        [time()],
      );
      const result: unknown[] = [];
      for (const name of names) {
        const listed = rows.some((row) => row.object_id === id(name));
        const opened = (await person("api.get_event", { id: id(name) })).outcome !== "not_found";
        result.push(listed === opened ? listed : "different");
      }
      return result;
    };
    const stored = () =>
      query("select proposal_id, state, row_version, current_revision_no from life.proposal order by 1");

    it("is on hold with it, in no list and never found, and back as it was", async () => {
      await filled();
      await propose("ONE", "TOP");
      await propose("TWO", "TOP", "IN-YEAR");
      await propose("APPROVED", "TOP");
      const [receipt] = await query("select receipt_id from ops.receipt where tenant_id = $1 limit 1", [a.tenant]);
      await put(db.admin, "life.proposal_decision", {
        ...{ tenant_id: a.tenant, proposal_id: id("APPROVED"), decision_no: 1, revision_no: 1, decision: "approve" },
        ...{ actor: a.account, actor_kind: "user", receipt_id: receipt.receipt_id },
      });
      await put(db.admin, "life.obligation", {
        ...{ tenant_id: a.tenant, obligation_id: id("DEADLINE"), domain: "personal", kind: "task", title: "Renew" },
        ...{ state: "open", due_on: "2027-03-01", closure_evidence_id: await evidence("TOP") },
      });
      const open = async () =>
        (
          await owner("select bucket from life.bucket_members($1, 'America/Toronto') where object_id = $2", [
            time(),
            id("DEADLINE"),
          ])
        ).rows.length;
      const before = [await stored(), await open()];
      expect(await shown("ONE", "TWO", "APPROVED")).toEqual([true, true, true]);
      drive.trash("TOP");
      await swept(RECEIPTS);
      expect(await shown("ONE", "TWO", "APPROVED")).toEqual([false, true, true]);
      expect([await stored(), await open()], "nothing of it was changed").toEqual(before);
      drive.trash("YEAR");
      await swept(RECEIPTS);
      expect(await shown("ONE", "TWO", "APPROVED")).toEqual([false, false, true]);
      drive.trash("TOP", false);
      await swept(RECEIPTS);
      expect(await shown("ONE", "TWO", "APPROVED")).toEqual([true, true, true]);
      expect([await stored(), await open()]).toEqual(before);
    });

    it("is ended only by a person who withdraws the source, and not while another source may come back", async () => {
      await filled();
      await propose("ONE", "TOP");
      await propose("TWO", "TOP", "IN-YEAR");
      drive.trash("YEAR");
      await swept(RECEIPTS);
      await query("update source.evidence set availability = 'suppressed' where evidence_id = $1", [
        await evidence("TOP"),
      ]);
      const states = async () =>
        (
          await query(
            "select r.title, p.state from life.proposal p join life.proposal_revision r using (proposal_id) where r.revision_no = 1 order by 1",
          )
        ).map((row) => row.state);
      expect(await states()).toEqual(["withdrawn", "proposed"]);
      expect(await shown("ONE", "TWO")).toEqual([false, false]);
      drive.trash("YEAR", false);
      drive.trash("TOP");
      await swept(RECEIPTS);
      drive.trash("TOP", false);
      await swept(RECEIPTS);
      expect(await shown("ONE", "TWO")).toEqual([false, true]);
      expect(await availability("TOP"), "a sweep never gives back what a person withdrew").toEqual(["suppressed"]);
    });
  });

  describe("the boundaries", () => {
    const B = () => db.seed.actors["U-B1"] as Actor;

    it("leaves an equal file of another household alone", async () => {
      await filled();
      const [other] = await query(
        "select connection_id, drive_binding_id, root_item_ref as root from source.drive_binding where tenant_id = $1",
        [B().tenant],
      );
      const theirs = simulator.account(other.connection_id);
      theirs.addFolder(other.root);
      theirs.put({ id: "TOP", parent: other.root, name: "theirs.pdf", revision: "1", modified: time() });
      now += HOUR;
      await query("update ops.job set due_at = $2 where object_id = $1", [other.drive_binding_id, time()]);
      await hour();
      drive.trash("TOP");
      await swept(RECEIPTS);
      const rows = await query(
        `select i.tenant_id = $1 as ours, e.availability from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
       join source.evidence e using (tenant_id, item_revision_id) where i.native_item_ref = 'TOP' order by 1`,
        [a.tenant],
      );
      expect(rows).toEqual([
        { ours: false, availability: "available" },
        { ours: true, availability: "revoked" },
      ]);
    });

    it("holds a file that moved into the health folder of a person, and changes nothing of it", async () => {
      await filled();
      drive.addFolder("CLINIC");
      await owner(
        `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled, health_subject_id)
       values ($1, $2, $3, 'main', 'CLINIC', 'CLINIC', true, $4)`,
        [a.tenant, id("CLINIC"), id(SOURCE), a.self],
      );
      drive.move("TOP", "CLINIC");
      file("TOP", "CLINIC", "2");
      const state = () =>
        query(
          "select i.health_subject_id, i.parent_ref, count(*)::int as revisions from source.drive_item i join source.item_revision r using (drive_item_id) where i.native_item_ref = 'TOP' group by 1, 2",
        );
      const before = await state();
      await swept(RECEIPTS);
      now += HOUR;
      await query("update ops.job set due_at = $2 where object_id = $1", [id("CLINIC"), time()]);
      await hour();
      expect(await availability("TOP")).toEqual(["available"]);
      expect(await state()).toEqual(before);
      const runs = await query(
        "select status, coverage ->> 'held' as held from ops.run where kind = 'drive_sweep' order by started_at desc limit 2",
      );
      expect(runs).toEqual([
        { status: "partial", held: "1" },
        { status: "partial", held: "1" },
      ]);
      await owner("update source.drive_binding set state = 'removed' where drive_binding_id = $1", [id("CLINIC")]);
    });
  });

  describe("the turn of each folder", () => {
    it("comes for a knowledge folder although nine Inbox folders are due in every hour", async () => {
      const names = Array.from({ length: 9 }, (_, i) => `BOX-${i}`);
      for (const name of names) {
        drive.addFolder(name);
        for (let i = 0; i < 30; i += 1) file(`${name}-${i}`, name);
        await owner(
          `insert into source.drive_binding (tenant_id, drive_binding_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled)
         values ($1, $2, $3, 'main', $4, $4, false)`,
          [a.tenant, id(name), id(SOURCE), name],
        );
        await owner(
          "insert into source.folder_binding (tenant_id, connection_id, drive_binding_id, logical_destination) values ($1, $2, $3, 'personal')",
          [a.tenant, id(SOURCE), id(name)],
        );
      }
      const bindings = names.map(id);
      const all = () =>
        query(
          "update ops.job set due_at = case when object_id = any ($1::uuid[]) then $2::timestamptz else 'infinity' end",
          [[...bindings, bindingOf(RECEIPTS), bindingOf(INSURANCE)], time()],
        );
      const order = async () => {
        const jobs = await claim(time(), 50);
        const rows = await query("select job_id, object_id from ops.job");
        await query("update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null");
        const object = jobs.map(({ job_id }) => rows.find((row) => row.job_id === job_id)?.object_id);
        return object.map((binding) => [RECEIPTS, INSURANCE].find((root) => bindingOf(root) === binding) ?? "inbox");
      };
      file("ONE", RECEIPTS);
      file("TWO", INSURANCE);
      await swept(RECEIPTS);
      now += HOUR;
      await all();
      const boxes = names.map(() => "inbox");
      expect(await order(), "the one that was never read, then the Inbox folders").toEqual([
        INSURANCE,
        ...boxes,
        RECEIPTS,
      ]);
      await hour();
      expect(await availability("TWO")).toEqual(["available"]);
      file("NEW", RECEIPTS);
      now += HOUR;
      await all();
      expect((await order())[0], "the longest wait counts from the last page").toBe(RECEIPTS);
      await hour();
      expect(await availability("NEW")).toEqual(["available"]);
      // A stopped folder is only tested, and that comes last.
      drive.trash(INSURANCE);
      await swept(INSURANCE);
      now += HOUR;
      await all();
      expect(await order()).toEqual([RECEIPTS, ...boxes, INSURANCE]);
      for (const name of names)
        await owner("update source.drive_binding set state = 'removed' where drive_binding_id = $1", [id(name)]);
    });

    it("keeps the class of a failed folder open after another one succeeded", async () => {
      const coverage = async () =>
        (
          await query(
            "select last_outcome, verified_through from source.coverage where connection_id = $1 and folder_class = 'drive_knowledge'",
            [id(SOURCE)],
          )
        )[0];
      await swept(RECEIPTS, INSURANCE);
      const before = await coverage();
      expect(before.last_outcome).toBe("completed");
      drive.trash(RECEIPTS);
      await swept(RECEIPTS, INSURANCE);
      expect(await coverage()).toEqual({ last_outcome: "failed", verified_through: before.verified_through });
    });
  });

  /** The same kinds of random numbers in every run, from one seed. */
  function numbers(seed: number) {
    let state = seed;
    return (below: number) => {
      state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
      return Math.floor((state / 0x80000000) * below);
    };
  }

  describe("any history of a drive", () => {
    /** What rule 9 says, computed from the drive itself. */
    type Node = { parent: string; trashed: boolean; folder: boolean };
    const ROOTS = [RECEIPTS, INSURANCE, INBOX];
    function counts(tree: Map<string, Node>, denied: Set<string>, ref: string) {
      let root = false;
      for (let at = ref; at !== "main"; ) {
        const node = tree.get(at);
        if (!node || node.trashed || denied.has(at)) return false;
        root ||= at !== ref && ROOTS.includes(at);
        at = node.parent;
      }
      return root;
    }

    it.each(Array.from({ length: Number(process.env.AIDAR_HISTORIES ?? 12) }, (_, i) => i + 1))(
      "ends with every file counted that lies in a selected folder, and no other (%i)",
      async (seed) => {
        const random = numbers(seed * 7919);
        const pick = <T>(list: T[]) => list[random(list.length)] as T;
        const tree = new Map<string, Node>();
        const denied = new Set<string>();
        const folders = () => [...tree].filter(([, node]) => node.folder).map(([ref]) => ref);
        const inside = (ref: string, above: string): boolean =>
          ref === above || (tree.has(ref) && inside((tree.get(ref) as Node).parent, above));
        const add = (ref: string, parent: string, folder: boolean) => {
          tree.set(ref, { parent, trashed: false, folder });
          if (folder) drive.addFolder(ref, parent);
          else file(ref, parent);
        };
        for (const ref of [...ROOTS, "ELSEWHERE", "AWAY"]) add(ref, "main", true);
        for (let i = 0; i < 6; i += 1) add(`D${i}`, pick(folders()), true);
        for (let i = 0; i < 14; i += 1) add(`F${i}`, pick(folders()), false);
        const log: string[] = [];
        /** What a person does to the drive. It can happen in the middle of a sweep. */
        const change = () => {
          const [ref, node] = pick([...tree]);
          const what = random(10);
          if (what < 6) {
            const to = pick([...folders(), "main"]);
            if (to !== "main" && inside(to, ref)) return;
            if (!node.folder && to === "main") return;
            node.parent = to;
            drive.move(ref, to);
            log.push(`${ref} to ${to}`);
          } else if (what < 9) {
            node.trashed = !node.trashed;
            drive.trash(ref, node.trashed);
            log.push(`${ref} ${node.trashed ? "in the trash" : "restored"}`);
          } else if (!ROOTS.includes(ref)) {
            for (const below of [...tree.keys()].filter((other) => inside(other, ref))) tree.delete(below);
            drive.remove(ref);
            log.push(`${ref} deleted`);
          }
        };
        const decide = async () => {
          const ref = pick(["D0", "D1", "D2", "ELSEWHERE"]);
          log.push(`${ref} ${denied.has(ref) ? "allowed" : "excluded"}`);
          if (denied.delete(ref)) await lift(ref);
          else {
            denied.add(ref);
            await exclude(ref);
          }
        };
        await due(...ROOTS);
        await pass(2);
        for (let step = 0; step < 8; step += 1) {
          if (random(4) === 0) await decide();
          const at = simulator.requests() + random(12);
          let left = 1 + random(3);
          during = (request) => {
            if (request >= at && left > 0) {
              left -= 1;
              change();
            }
          };
          await pass(1 + random(30));
          log.push("|");
        }
        during = () => {};
        await pass(24 * 4);
        const files = [...tree].filter(([, node]) => !node.folder).map(([ref]) => ref);
        const expected = files.filter((ref) => counts(tree, denied, ref)).sort();
        const found = await query(
          `select distinct i.native_item_ref as ref from source.drive_item i join source.item_revision r using (tenant_id, drive_item_id)
         join source.evidence e using (tenant_id, item_revision_id) where e.availability = 'available' order by 1`,
        );
        expect(found.map((row) => row.ref).sort(), log.join(", ")).toEqual(expected);
        for (const ref of ROOTS) {
          const whole = counts(new Map([...tree, ["X", { parent: ref, trashed: false, folder: false }]]), denied, "X");
          expect((await describeRoot(ref)).state, `${ref}: ${log.join(", ")}`).toBe(whole ? "active" : "unverified");
        }
      },
    );
  });
}
