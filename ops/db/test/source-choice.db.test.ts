// KD-01: a choice of folders in the database, where the provider was asked already (Data Design section 08, Folders,
// exclusions and what a sweep may read; API contract 05C). What is kept stays available, and nothing is done by a preview.
import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { type Actor, idOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { asPrincipal, callApi, useDatabase } from "./suite.ts";
import { type Any, file, pageOf, sweeper } from "./sweeper.ts";

const db = useDatabase("source_choice");
let a: Actor;
const id = (name: string) => idOf(a.tenant, name);
const { claim, only, read, run } = sweeper(db, () => a.tenant);
const day = (n: number, time = "08:04") => `2027-03-${String(n).padStart(2, "0")}T${time}:00-05:00`;
const hex = () => randomBytes(32).toString("hex");

const call = (name: string, args: object, mode: "read" | "write" = "write", client = db.app) =>
  callApi<Any>(
    client,
    ["user", a.session, `rest:${name.replace(/_(.)/g, (_, x) => x.toUpperCase())}`],
    `api.${name}`,
    args,
    {
      mode,
    },
  );
const source = async (name: string): Promise<Any> =>
  (await call("list_sources", {}, "read")).data.sources.find((x: Any) => x.source_id === id(name));
const pick = (row: Any, ...names: string[]) => Object.fromEntries(names.map((name) => [name, row[name]]));
const choiceOf = (one: Any): Any => ({
  state: one.state,
  folders: one.folders.map((x: Any) =>
    pick(x, "root_ref", "drive_ref", "label", "knowledge", "destination", "subject_id"),
  ),
  exclusions: one.exclusions
    .filter((x: Any) => x.exclusion_id)
    .map((x: Any) => pick(x, "target_ref", "drive_ref", "reason", "note")),
  allowed_locations: one.allowed_locations.map((x: Any) => pick(x, "target_ref", "drive_ref")),
});
const folder = (root_ref: string, more: object = {}) => ({
  ...{ root_ref, drive_ref: "main", label: root_ref, knowledge: true, destination: null, subject_id: null },
  ...more,
});
const exclusion = (target_ref: string, reason = "private", note: string | null = null) => ({
  ...{ target_ref, drive_ref: "main", reason, note },
});
/** What the Worker says after it asked the provider. */
const at = (root_ref: string, ...chain: string[]) => ({ root_ref, drive_ref: "main", chain, failure: null });

const preview = async (name: string, choice: Any, found: Any[] = []) =>
  call("preview_source", { id: id(name), choice, found });
async function send(name: string, choice: Any, found: Any[] = [], more: object = {}, client = db.app) {
  const { data } = await preview(name, choice, found);
  const args = {
    ...{ id: id(name), choice, found, digest: data.digest, expected_version: data.row_version },
    confirmed: data.to_confirm.map((x: Any) => x.code),
    ...{ request_key: hex(), fingerprint: hex() },
  };
  return { seen: data, args, answer: await call("change_source", { ...args, ...more }, "write", client) };
}
async function save(name: string, edit: (choice: Any) => void, found: Any[] = []) {
  const choice = choiceOf(await source(name));
  edit(choice);
  const { seen, answer } = await send(name, choice, found);
  expect(answer).toMatchObject({ outcome: "committed", data: { evidence_withdrawn: seen.withdraws } });
  return { ...answer.data, seen };
}
const find = (choice: Any, root: string) => choice.folders.find((x: Any) => x.root_ref === root);
const without = (choice: Any, ...roots: string[]) => {
  choice.folders = choice.folders.filter((x: Any) => !roots.includes(x.root_ref));
};
const availability = async (ref: string) =>
  (
    await db.admin.query(
      `select e.availability from source.evidence e join source.item_revision r using (tenant_id, item_revision_id)
       join source.drive_item i using (tenant_id, drive_item_id) where i.native_item_ref = $1`,
      [ref],
    )
  ).rows.map((row) => row.availability);
const bindingOf = async (root: string) =>
  (
    await db.admin.query(
      "select * from source.drive_binding where root_item_ref = $1 and state <> 'removed' and tenant_id = $2",
      [root, a.tenant],
    )
  ).rows[0];
/** One sweep of a folder that was selected by a choice, with one file in it. */
async function fill(root: string, ref: string, n: number, folders: string[] = []) {
  const { drive_binding_id } = await bindingOf(root);
  const now = day(n);
  await db.admin.query(
    `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null, attempt = 0,
       due_at = case when object_id = $1 then $2::timestamptz else 'infinity' end`,
    [drive_binding_id, now],
  );
  const [lease] = await claim(now);
  await run(lease as Any, "begin_sweep", now);
  const path = [root, ...((await bindingOf(root)).root_chain ?? [])];
  return run(lease as Any, "record_page", now, pageOf(path, { items: [file(ref, "r1", now)], folders }));
}

beforeAll(async () => {
  a = db.seed.actors["U-A1"] as Actor;
  await seedSources(db.admin, { "WS-A": a, "WS-B": db.seed.actors["U-B1"] as Actor }, "2027-02-28T08:00:00-05:00");
  await db.admin.query(
    "update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'",
  );
});

describe("what a choice keeps", () => {
  it("is not withdrawn when the purpose of a folder changes to the other one", async () => {
    await read("SRC-A-GD1/Receipts", day(1), pageOf(["SRC-A-GD1.Receipts"], { items: [file("R-1", "r1", day(1))] }));
    const swap = (knowledge: boolean, destination: string | null) => (choice: Any) =>
      Object.assign(find(choice, "SRC-A-GD1.Receipts"), { knowledge, destination });
    for (const [knowledge, destination] of [
      [false, "personal"],
      [false, "vehicle"],
      [true, null],
    ] as const) {
      const { evidence_withdrawn } = await save("SRC-A-GD1", swap(knowledge, destination));
      expect([evidence_withdrawn, await availability("R-1")]).toEqual([0, ["available"]]);
      expect(find(choiceOf(await source("SRC-A-GD1")), "SRC-A-GD1.Receipts")).toMatchObject({ knowledge, destination });
    }
  });

  it("keeps the verified past of the Inbox class when the one Inbox gets another destination", async () => {
    const past = async () =>
      (await source("SRC-A-GD2")).folder_classes.find((x: Any) => x.folder_class === "drive_inbox");
    const { verified_through } = await past();
    await save("SRC-A-GD2", (choice) => Object.assign(choice.folders[0], { destination: "vehicle" }));
    expect(await past()).toMatchObject({ mode: "slot", verified_through, last_outcome: null });
  });

  it("raises the version by one for a new label, and by none for a choice that changes nothing", async () => {
    const { row_version } = await source("SRC-A-GD1");
    const label = (text: string) => (choice: Any) => {
      find(choice, "SRC-A-GD1.Receipts").label = text;
    };
    expect((await save("SRC-A-GD1", label("Bills"))).row_version).toBe(row_version + 1);
    expect((await save("SRC-A-GD1", label("Bills"))).row_version).toBe(row_version + 1);
    expect((await source("SRC-A-GD1")).folders.map((x: Any) => x.label)).toContain("Bills");
  });

  it("does not touch a folder inside one that starts anew for somebody's health", async () => {
    await save("SRC-A-GD1", (choice) => choice.folders.push(folder("OUT"), folder("IN")), [at("OUT"), at("IN", "OUT")]);
    await fill("OUT", "O-1", 2, ["IN"]);
    await fill("IN", "I-1", 2);
    const before = (await bindingOf("OUT")).drive_binding_id;
    const { evidence_withdrawn, seen } = await save("SRC-A-GD1", (choice) =>
      Object.assign(find(choice, "OUT"), { knowledge: false, destination: "health", subject_id: a.self }),
    );
    expect([evidence_withdrawn, await availability("O-1"), await availability("I-1")]).toEqual([
      ...[1, ["revoked"], ["available"]],
    ]);
    expect(seen.removed).toEqual({ folders: [], exclusions: [], allowed_locations: [], former_folders: [] });
    const after = await bindingOf("OUT");
    expect(after.drive_binding_id).not.toBe(before);
    expect(after).toMatchObject({ health_subject_id: a.self, state: "active", root_chain: [] });
  });
});

describe("a folder that ends", () => {
  it("is excluded inside every folder that is left or new, and not when the outer one ends with it", async () => {
    const both = choiceOf(await source("SRC-A-GD1"));
    without(both, "OUT", "IN");
    expect((await preview("SRC-A-GD1", both)).data.removed).toMatchObject({
      folders: [{ root_ref: "IN" }, { root_ref: "OUT" }],
      former_folders: [],
    });
    const inner = choiceOf(await source("SRC-A-GD1"));
    without(inner, "IN");
    const wider = { ...inner, folders: [...inner.folders, folder("OVER")] };
    without(wider, "OUT");
    await db.admin.query("update source.drive_binding set root_chain = '{OUT,OVER}' where root_item_ref = 'IN'");
    for (const [choice, found] of [
      [inner, []],
      [wider, [at("OVER")]],
    ] as const)
      expect((await preview("SRC-A-GD1", choice, [...found])).data.removed.former_folders).toEqual([
        { target_ref: "IN", drive_ref: "main" },
      ]);
    await save("SRC-A-GD1", (choice) => without(choice, "OUT", "IN"));
  });

  it("can be selected again with the same choice only when the exclusion for it ends", async () => {
    await save("SRC-A-GD1", (choice) => choice.folders.push(folder("OUT"), folder("IN")), [at("OUT"), at("IN", "OUT")]);
    await save("SRC-A-GD1", (choice) => without(choice, "IN"));
    const again = choiceOf(await source("SRC-A-GD1"));
    again.folders.push(folder("IN"));
    const reasonOf = async (choice: Any) => (await preview("SRC-A-GD1", choice, [at("IN")])).data.folders.at(-1).reason;
    expect(await reasonOf(again)).toBe("inside_exclusion");
    again.exclusions = [];
    expect(await reasonOf(again)).toBe(null);
  });
});

describe("a rule", () => {
  it("that gets another reason or note is not named as removed, and the Personal Vault keeps both", async () => {
    await save("SRC-A-GD1", (choice) => choice.exclusions.push(exclusion("X-1"), exclusion("X-2", "personal_vault")));
    const { seen } = await save("SRC-A-GD1", (choice) =>
      Object.assign(
        choice.exclusions.find((x: Any) => x.target_ref === "X-1"),
        { reason: "other", note: "Old" },
      ),
    );
    expect([seen.removed.exclusions, seen.to_confirm]).toEqual([[], []]);
    const choice = choiceOf(await source("SRC-A-GD1"));
    expect(choice.exclusions).toContainEqual(exclusion("X-1", "other", "Old"));
    choice.exclusions.find((x: Any) => x.target_ref === "X-2").reason = "other";
    expect((await send("SRC-A-GD1", choice)).answer).toEqual({
      ...{ outcome: "invalid", issues: [{ path: ["exclusions"], reason: "issue.mandatory" }] },
    });
  });

  it("does not both exclude and allow one location", async () => {
    const choice = choiceOf(await source("SRC-A-GD1"));
    choice.allowed_locations.push({ target_ref: "X-1", drive_ref: "main" });
    expect(await preview("SRC-A-GD1", choice)).toEqual({
      ...{ outcome: "invalid", issues: [{ path: ["allowed_locations", 0], reason: "issue.not_allowed" }] },
    });
  });
});

describe("a folder that the caller may not decide on", () => {
  const other = () => db.seed.subjects["S-A3"] as string;
  const suspended = (purposes: string[], work: () => Promise<void>) => async () => {
    const values = [other(), purposes];
    await db.admin.query(
      `update access."grant" set state = 'suspended' where subject_id = $1 and purpose = any ($2)`,
      values,
    );
    try {
      await work();
    } finally {
      await db.admin.query(
        `update access."grant" set state = 'active' where subject_id = $1 and purpose = any ($2)`,
        values,
      );
    }
  };

  it("is not selected twice and not named when the right to read it is gone", async () => {
    await save(
      "SRC-A-GD1",
      (choice) => choice.folders.push(folder("CARE", { knowledge: false, destination: "health", subject_id: other() })),
      [at("CARE")],
    );
    await suspended(["health.read", "health.write"], async () => {
      const choice = choiceOf(await source("SRC-A-GD1"));
      expect(JSON.stringify(choice)).not.toContain("CARE");
      const seen = await preview("SRC-A-GD1", { ...choice, folders: [...choice.folders, folder("CARE")] }, [
        at("CARE"),
      ]);
      expect(seen.data.folders.at(-1)).toMatchObject({ result: "refused", reason: "health_not_allowed" });
    })();
  });

  it("does not seem to end or to change while it stays", async () => {
    await suspended(["health.write"], async () => {
      const choice = choiceOf(await source("SRC-A-GD1"));
      const changed = structuredClone(choice);
      find(changed, "CARE").label = "Other";
      expect((await preview("SRC-A-GD1", choice)).data.folders.map((x: Any) => x.reason)).not.toContain(
        "health_not_allowed",
      );
      expect(find((await preview("SRC-A-GD1", changed)).data, "CARE").reason).toBe("health_not_allowed");
      without(choice, "CARE");
      expect((await send("SRC-A-GD1", choice)).answer).toEqual({
        ...{ outcome: "invalid", issues: [{ path: ["folders"], reason: "issue.not_allowed" }] },
      });
    })();
  });

  // Rules 4, 9 and 10 of section 08: what the owner of the source ends is ended, also where the owner cannot look any more.
  it("loses its files with an exclusion above it, although the caller sees neither the folder nor the files", async () => {
    await db.admin.query("update source.drive_binding set root_chain = '{ABOVE}' where root_item_ref = 'CARE'");
    await fill("CARE", "CARE-1", 21);
    expect(await availability("CARE-1")).toEqual(["available"]);
    await suspended(["health.read", "health.write"], async () => {
      const done = await save("SRC-A-GD1", (choice) => choice.exclusions.push(exclusion("ABOVE")));
      expect(done.evidence_withdrawn).toBe(1);
      expect(await availability("CARE-1")).toEqual(["revoked"]);
      expect(JSON.stringify(done)).not.toContain("CARE");
    })();
    await save("SRC-A-GD1", (choice) => {
      choice.exclusions = choice.exclusions.filter((x: Any) => x.target_ref !== "ABOVE");
    });
    expect(await availability("CARE-1")).toEqual(["revoked"]);
    await fill("CARE", "CARE-1", 22);
    expect(await availability("CARE-1")).toEqual(["available"]);
  });

  it.each([
    ["write", ["health.write"]],
    ["read and write", ["health.read", "health.write"]],
  ])("ends with the whole source when the right to %s is gone", async (name, purposes) => {
    const [alias, root, slip] = [`Shared ${name}`, `HEALTH ${name}`, `SLIP ${name}`];
    await db.admin.query(
      `insert into source.connection (tenant_id, connection_id, kind, provider, account_alias, owner_account_id)
       values ($1, $2, 'drive', 'google_drive', $3, $4)`,
      [a.tenant, id(alias), alias, a.account],
    );
    const health = { knowledge: false, destination: "health", subject_id: other() };
    await save(alias, (choice) => choice.folders.push(folder(root, health), folder(`PLAIN ${name}`)), [
      ...[at(root), at(`PLAIN ${name}`)],
    ]);
    await fill(root, slip, 23);
    expect(await availability(slip)).toEqual(["available"]);
    await suspended(purposes, async () => {
      const done = await save(alias, (choice) => {
        choice.state = "disconnected";
      });
      expect(done.evidence_withdrawn).toBe(1);
      expect((await source(alias)).cleanup).toEqual({ evidence_withdrawn: 1, derived_to_remove: 0 });
    })();
    expect(await availability(slip)).toEqual(["revoked"]);
    expect(await source(alias)).toMatchObject({ state: "disconnected", folders: [], exclusions: [], uses: [] });
    const { rows } = await db.admin.query(
      `select (select count(*)::int from source.folder_binding f where f.connection_id = $1 and f.state = 'active') as purposes,
         (select count(*)::int from source.scope_rule r where r.connection_id = $1 and r.ended_at is null) as rules,
         (select count(*)::int from source.coverage v where v.connection_id = $1 and v.mode = 'slot') as slots`,
      [id(alias)],
    );
    expect(rows).toEqual([{ purposes: 0, rules: 0, slots: 0 }]);
  });
});

describe("a folder that a sweep stopped", () => {
  const stop = (name: string) =>
    db.admin.query("update source.drive_binding set state = 'unverified' where drive_binding_id = $1", [id(name)]);
  const state = async () => (await source("SRC-A-GD2")).folders[0].state;

  it("is asked for again, starts when its way up is in order, and otherwise keeps nothing else from being done", async () => {
    await stop("SRC-A-GD2/Inbox");
    const choice = choiceOf(await source("SRC-A-GD2"));
    const root = choice.folders[0].root_ref;
    expect(await call("preview_source", { id: id("SRC-A-GD2"), choice })).toMatchObject({
      ...{ outcome: "look", provider: "google_drive", folders: [{ root_ref: root, new: false, known: true }] },
    });
    const failed = { ...at(root), failure: "not_checked" };
    await save("SRC-A-GD2", (x) => x.exclusions.push(exclusion("Y-1")), [failed]);
    expect(await state()).toBe("unverified");
    await save("SRC-A-GD2", () => {}, [at(root, "UP")]);
    expect([await state(), (await bindingOf(root)).root_chain]).toEqual(["active", ["UP"]]);
  });

  it("is refused below an excluded folder until that exclusion ends", async () => {
    const choice = choiceOf(await source("SRC-A-GD2"));
    choice.exclusions.push(exclusion("UP"));
    expect((await preview("SRC-A-GD2", choice)).data.folders[0]).toMatchObject({ reason: "inside_exclusion" });
  });
});

describe("the state of a source", () => {
  it("that was suspended or has expired is not changed by a choice, and it can be disconnected", async () => {
    const set = (state: string) =>
      db.admin.query("update source.connection set state = $1 where connection_id = $2", [state, id("SRC-A-GD2")]);
    const choice = choiceOf(await source("SRC-A-GD2"));
    for (const state of ["suspended", "expired", "unverified"]) {
      await set(state);
      const issues = [{ path: ["state"], reason: "issue.reconnect_needed" }];
      expect(await preview("SRC-A-GD2", { ...choice, state: "paused" })).toEqual({ outcome: "invalid", issues });
      expect((await send("SRC-A-GD2", { ...choice, state: "active" })).answer.outcome).toBe("committed");
      expect((await source("SRC-A-GD2")).state).toBe(state);
      expect((await preview("SRC-A-GD2", { ...choice, state: "disconnected" })).data.removed.folders).toHaveLength(1);
    }
    await set("active");
  });

  it("asks for private folders of an account whose provider marks no Personal Vault", async () => {
    const choice = choiceOf(await source("SRC-A-OD1"));
    choice.folders.push(folder("Letters"));
    const { to_confirm } = (await preview("SRC-A-OD1", choice, [at("Letters")])).data;
    expect(to_confirm.map((x: Any) => x.code)).toEqual(["private_folders"]);
  });
});

describe("one change", () => {
  it("is stored once for its key, refused for another request under that key, and stale for the second of two", async () => {
    const choice = { ...choiceOf(await source("SRC-A-GD2")), alias: "Drive two" };
    const { args, answer } = await send("SRC-A-GD2", choice);
    expect(await call("change_source", args)).toEqual({ outcome: "replay", data: answer.data });
    expect(await call("change_source", { ...args, fingerprint: hex() })).toEqual({ outcome: "conflict_key" });

    const { data } = await preview("SRC-A-GD2", { ...choice, alias: "Drive 2" });
    const second = {
      ...args,
      choice: { ...choice, alias: "Drive 2" },
      ...{ digest: data.digest, expected_version: data.row_version },
    };
    const clients = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const outcomes = await Promise.all(
      clients.map((client) =>
        call("change_source", { ...second, request_key: hex(), fingerprint: hex() }, "write", client),
      ),
    );
    expect(outcomes.map((x) => x.outcome).sort()).toEqual(["committed", "stale_version"]);
  });

  it("does not block a sweep that stores a page at the same time", async () => {
    const lease = await only("SRC-A-GD2/Inbox", day(20));
    await run(lease, "begin_sweep", day(20));
    const [person, job] = [await db.connect("aidar_app"), await db.connect("aidar_app")];
    const choice = choiceOf(await source("SRC-A-GD2"));
    const { data } = await preview("SRC-A-GD2", { ...choice, exclusions: [...choice.exclusions, exclusion("Z-1")] });
    const root = choice.folders[0].root_ref;
    let page: Promise<unknown> = Promise.resolve();
    const answer = await asPrincipal(
      person,
      ["user", a.session, "rest:changeSource"],
      async () => {
        await person.query("select 1 from source.connection where connection_id = $1 for update", [id("SRC-A-GD2")]);
        page = run(
          lease,
          "record_page",
          day(20),
          pageOf([root, "UP"], { items: [file("Z-2", "r1", day(20))] }),
          job,
        ).catch((e) => e.code);
        await new Promise((done) => setTimeout(done, 300));
        const { rows } = await person.query("select api.change_source($1::jsonb) as result", [
          JSON.stringify({
            ...{ id: id("SRC-A-GD2"), choice: { ...choice, exclusions: [...choice.exclusions, exclusion("Z-1")] } },
            ...{ found: [], digest: data.digest, expected_version: data.row_version, confirmed: [] },
            ...{ request_key: hex(), fingerprint: hex() },
          }),
        ]);
        return rows[0].result;
      },
      "commit",
    );
    expect(answer.outcome).toBe("committed");
    expect(await page).not.toBe("40P01");
  });
});

it("claims the other folder that waited longest, then the folders of an Inbox, then the rest", async () => {
  await db.admin.query(
    `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null,
       due_at = case when object_id in (select b.drive_binding_id from source.drive_binding b where b.tenant_id = $1 and b.state <> 'removed')
         then '2027-03-25T08:00:00-05:00'::timestamptz else 'infinity' end`,
    [a.tenant],
  );
  await db.admin.query("update ops.job set due_at = due_at + interval '30 minutes' where object_id = any ($1)", [
    [id("SRC-A-GD1/Inbox"), id("SRC-A-GD2/Inbox")],
  ]);
  const jobs = await claim(day(25, "09:04"), 5);
  const { rows } = await db.admin.query(
    "select b.root_item_ref as root from unnest($1::uuid[]) with ordinality j (job_id, n) join ops.job q using (job_id) join source.drive_binding b on b.drive_binding_id = q.object_id order by j.n",
    [jobs.map((job) => job.job_id)],
  );
  expect(new Set(rows.map((row) => row.root)).size).toBe(5);
  expect(rows.map((row) => /Inbox|CARE/.test(row.root))).toEqual([false, true, true, true, false]);
});
