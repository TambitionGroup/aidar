// The whole schedule of the built Worker against the real database (step DD-04): the daily run, the projections of each
// workspace, and a closure from the request of a person to the empty workspace of a new sign-in. Simulation: no schedule is
// configured and no provider is called.
import { createHash, randomBytes } from "node:crypto";
import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeAll, describe, expect, it } from "vitest";
import { type Place, seedSources } from "../../../ops/db/test/slice-seed.ts";
import { Browser, listedPerson, placeOf, useStack } from "../../api/test/stack.ts";
import type { TestWorker } from "../../api/test/worker.ts";

const drive = createSimulatedDrive();
const stack = useStack("run", { simulators: [drive] });
const HOUR = 3_600_000;
const [leaving, staying] = [listedPerson(), listedPerson()];
let worker: TestWorker;
let settings: Record<string, string>;
let phone: Browser;
let a: Place;
let b: Place;

/** One run of the schedule at an hour of Toronto after a number of days. */
const at = (days: number, hour: string) => {
  const day = new Date(Date.now() + days * 24 * HOUR).toISOString().slice(0, 10);
  return new Date(`${day}T${hour}:04:00-05:00`).toISOString();
};
const run = async (time: string, by = worker) => {
  const before = drive.requests() + stack.neon.requests();
  stack.neon.setClock(time);
  await by.scheduled(time);
  return drive.requests() + stack.neon.requests() - before;
};
const rows = async (text: string, values: unknown[] = []) => (await stack.admin.query(text, values)).rows;
/** How many rows each table holds of a workspace. */
async function held(tenant: string): Promise<Record<string, number>> {
  const tables = await rows(
    `select o.table_name::text as name from ops.export_object o join pg_attribute a on a.attrelid = o.table_name
     where a.attname = 'tenant_id' and not a.attisdropped`,
  );
  const found: Record<string, number> = {};
  for (const { name } of tables) {
    const [{ n }] = await rows(`select count(*)::int as n from ${name} where tenant_id = $1`, [tenant]);
    if (n > 0) found[name] = n;
  }
  return found;
}

beforeAll(async () => {
  phone = new Browser(stack.worker);
  const other = new Browser(stack.worker);
  await phone.signIn(stack, "google", leaving);
  await other.signIn(stack, "google", staying);
  [a, b] = [await placeOf(phone), await placeOf(other)];
  await seedSources(stack.admin, { "WS-A": a, "WS-B": b }, new Date().toISOString());
  const secret = randomBytes(32).toString("base64url");
  await stack.admin.query(
    "insert into access.service_credential (kind, session_role, verifier) values ('job_service', 'aidar_app', $1)",
    [createHash("sha256").update(secret).digest()],
  );
  settings = {
    ...{ AIDAR_JOB_CREDENTIAL: secret, AIDAR_ACTIVE_ZONES: "America/Toronto", AIDAR_SIMULATED_DRIVE: drive.origin },
  };
  worker = await stack.another(settings);
});

describe("the schedule", () => {
  it("builds the projections of a new workspace at the next run, beside its folders", async () => {
    await run(at(1, "09"));
    const live = await rows(
      "select tenant_id from report.generation where state = 'live' and health_subject_id is null order by tenant_id",
    );
    expect(live.map((row) => row.tenant_id)).toEqual([a.tenant, b.tenant].sort());
    expect(await rows("select 1 from ops.job where kind = 'drive_sweep' and lease_generation > 0")).not.toEqual([]);
  });

  it("removes what is past its time in the first run of a day, and in no other one", async () => {
    const old = async () =>
      (await rows("select count(*)::int as n from ops.outbox where tenant_id = $1", [b.tenant]))[0].n;
    await stack.admin.query(
      `insert into ops.outbox (tenant_id, kind, object_kind, object_id, state, ended_at)
       values ($1, 'invalidate', 'edge', gen_random_uuid(), 'done', now() - interval '40 days')`,
      [b.tenant],
    );
    await run(at(1, "10"));
    expect(await old()).toBe(1);
    await run(at(2, "06"));
    expect(await old()).toBe(0);
  });

  it("ends a closure after its fourteen days and not before, and touches no other workspace", async () => {
    stack.neon.setClock(at(0, "12"));
    expect((await phone.post("/api/v1/account/closure", { word: "CLOSE" })).status).toBe(202);
    await run(at(13, "22"));
    expect((await rows("select state from access.closure_request"))[0].state).toBe("requested");
    const [mine, theirs] = [await held(a.tenant), await held(b.tenant)];
    expect(Object.keys(mine).length).toBeGreaterThan(10);

    // The list does not count for a closure: whoever left it still gets the end that they asked for.
    const unlisted = await stack.another({ ...settings, ALLOWED_USERS: `google:${staying.subject}` });
    await stack.admin.query("update ops.job set due_at = 'infinity' where kind <> 'closure'");
    for (let hour = 0; hour < 17; hour += 1) {
      const time = new Date(Date.parse(at(15, "06")) + hour * HOUR).toISOString();
      expect(await run(time, unlisted)).toBeLessThanOrEqual(40);
    }
    expect((await rows("select state from access.closure_request"))[0].state).toBe("done");
    expect(Object.keys(await held(a.tenant)).sort()).toEqual([
      ...["access.closure_request", "access.tenant", "ops.revocation_journal"],
    ]);
    expect(await held(b.tenant)).toEqual(theirs);
  });

  it("gives the same person a new and empty workspace at the next sign-in", async () => {
    stack.neon.setClock(at(16, "09"));
    const again = new Browser(stack.worker);
    await again.signIn(stack, "google", leaving);
    const place = await placeOf(again);
    expect(place.tenant).not.toBe(a.tenant);
    expect(place.account).not.toBe(a.account);
    expect(await held(place.tenant)).not.toHaveProperty(["life.event"]);
    expect(
      (await rows("select count(*)::int as n from source.connection where tenant_id = $1", [place.tenant]))[0].n,
    ).toBe(0);
  });
});
