// The Inbox of a person, file by file: a small drive whose files can be added, changed, moved and deleted, and the calls of a
// person and of an AI client. For tests of the database only.
import { createHash, randomBytes } from "node:crypto";
import { type Actor, idOf, put, verifierOf } from "./seed.ts";
import { seedSources } from "./slice-seed.ts";
import { callApi, grantClient, type Suite } from "./suite.ts";
import { type Any, file, type Places, pageOf, sweeper } from "./sweeper.ts";

export const INBOX = "SRC-A-GD1/Inbox";
export const RECEIPTS = "SRC-A-GD1/Receipts"; // read for knowledge, and no Inbox
export const HEALTH = "SRC-A-GD1/Health"; // the Inbox for the health of U-A1
export const CHILD = "SRC-A-GD1/Child"; // the Inbox for the health of S-A3
export const START = "2027-03-01T09:00:00-05:00";
export const minutes = (count: number) => new Date(Date.parse(START) + count * 60_000).toISOString();
export const hex = () => randomBytes(32).toString("hex");
const rootOf = (binding: string) => binding.replace("/", ".");

export type Who = ["user" | "client", Buffer];

export async function inbox(db: Suite) {
  const a = db.seed.actors["U-A1"] as Actor;
  const b = db.seed.actors["U-B1"] as Actor;
  const person = (name: string) => db.seed.subjects[name] as string;
  const id = (name: string) => idOf(a.tenant, name);
  await seedSources(db.admin, { "WS-A": a, "WS-B": b }, "2027-02-28T08:00:00-05:00");
  for (const [binding, subject] of [
    [HEALTH, person("U-A1")],
    [CHILD, person("S-A3")],
  ] as const) {
    const of = { tenant_id: a.tenant, connection_id: id("SRC-A-GD1"), drive_binding_id: id(binding) };
    await put(db.admin, "source.drive_binding", {
      ...{ ...of, drive_ref: "main", root_item_ref: rootOf(binding), label: binding.split("/")[1] },
      ...{ knowledge_enabled: false, health_subject_id: subject },
    });
    await put(db.admin, "source.folder_binding", {
      ...{ ...of, folder_binding_id: id(`${binding}/health`), logical_destination: "health" },
      ...{ subject_id: subject, health_subject_id: subject },
    });
  }
  // A second member who holds the same purposes, so that only the condition of the owner can keep a file from them.
  const member = {
    tenant: a.tenant,
    account: (db.seed.actors["U-A2"] as Actor).account,
    session: verifierOf(randomBytes(32)),
  };
  await put(db.admin, "access.membership", { tenant_id: a.tenant, account_id: member.account, role: "owner" });
  await db.admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, '2030-01-01Z', '2030-01-01Z')`,
    [a.tenant, member.account, member.session],
  );
  await db.admin.query(
    "update access.session set idle_expires_at = '2030-01-01Z', absolute_expires_at = '2030-01-01Z'",
  );

  const steps = sweeper(db, () => a.tenant);
  const drive = new Map<string, { binding: string; file: ReturnType<typeof file> }>();
  /** One sweep of a folder as the drive is now. */
  async function sweep(binding: string, now = START) {
    const places: Places = {};
    for (const [ref, x] of drive) places[ref] = { path: [ref, rootOf(x.binding), "main"] };
    const items = [...drive.values()].filter((x) => x.binding === binding).map((x) => x.file);
    const lease = await steps.only(binding, now);
    const begun = await steps.run(lease, "begin_sweep", now);
    if (begun.outcome !== "scan") throw new Error(`the sweep did not begin: ${JSON.stringify(begun)}`);
    return steps.record(lease, now, pageOf([rootOf(binding)], { items }), places);
  }
  /** Puts a file into a folder, or changes or moves it there, and reads the folder. */
  async function place(
    ref: string,
    more: Partial<{ binding: string; revision: string; name: string; digest: string; now: string }> = {},
  ) {
    const was = drive.get(ref);
    const { binding = was?.binding ?? INBOX, revision = was?.file.revision ?? "r1", now = START } = more;
    const name = more.name ?? was?.file.name ?? `${ref}.pdf`;
    const digest = more.digest ?? (was?.file.revision === revision ? was.file.digest : `digest-${ref}-${revision}`);
    drive.set(ref, { binding, file: { ...file(ref, revision, "2027-02-27T10:00:00-05:00", name), digest } });
    return sweep(binding, now);
  }
  async function remove(ref: string, now = START) {
    const { binding } = drive.get(ref) as { binding: string };
    drive.delete(ref);
    return sweep(binding, now);
  }

  /** The newest entry of a file, as it is stored. */
  const entry = async (ref: string): Promise<Any> =>
    (
      await db.admin.query(
        `select i.*, r.revision_ref, d.health_subject_id as item_person, d.owner_account_id as item_owner, d.drive_item_id,
           (select array_agg(distinct e.owner_account_id) from source.evidence e join source.item_revision x using (tenant_id, item_revision_id)
            where x.drive_item_id = d.drive_item_id) as evidence_owner,
           (select array_agg(distinct e.health_subject_id) from source.evidence e join source.item_revision x using (tenant_id, item_revision_id)
            where x.drive_item_id = d.drive_item_id) as evidence_person
         from source.intake i join source.item_revision r using (tenant_id, item_revision_id) join source.drive_item d using (tenant_id, drive_item_id)
         where d.native_item_ref = $1 order by r.revision_no desc limit 1`,
        [ref],
      )
    ).rows[0];
  const entries = async (ref: string): Promise<Any[]> =>
    (
      await db.admin.query(
        `select r.revision_ref, i.state, i.closed_as from source.intake i join source.item_revision r using (tenant_id, item_revision_id)
         join source.drive_item d using (tenant_id, drive_item_id) where d.native_item_ref = $1 order by r.revision_no`,
        [ref],
      )
    ).rows;

  const call = (who: Who, route: string, name: string, args: object, now: string) =>
    callApi<Any>(db.app, [...who, route], `api.${name}`, args, { now, mode: "write" });
  const user: Who = ["user", a.session];
  /** An AI client with the scope of the Inbox, and with these rights for the health of these people. */
  const client = async (health: { read?: string[]; add?: string[] } = {}): Promise<Who> => {
    const scopes = ["aidar.context", "aidar.intake", ...(health.read ? ["aidar.health.read"] : [])];
    const all = [...scopes, ...(health.add ? ["aidar.health.write"] : [])];
    return ["client", (await grantClient(db.admin, a, all, health)).verifier];
  };
  type Options = { now?: string; key?: string; who?: Who };
  const keyed = (input: object, key: string) => ({
    ...{ request_key: key, input },
    fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
  });
  const claim = (who: Who, input: object, { now = START, key = hex() }: Options = {}, found?: object | null) =>
    call(who, "mcp:claim_intake", "claim_intake", { ...keyed(input, key), ...(found !== undefined && { found }) }, now);
  const submit = (
    who: Who,
    leased: Any,
    more: object = {},
    { now = START, key = hex(), words = [] as number[] } = {},
  ) =>
    call(
      who,
      "mcp:submit_findings",
      "submit_findings",
      {
        ...keyed(
          {
            ...{ intake_id: leased.intake_id, lease: leased.lease, expected_revision: leased.expected_revision },
            ...{ pages: { total: 1, read: 1 }, findings: [], ...more },
          },
          key,
        ),
        health_words: words,
      },
      now,
    );
  const decide = (intake_id: string, input: object, { now = START, key = hex(), who = user }: Options = {}) =>
    call(who, "rest:decideIntake", "decide_intake", { ...keyed(input, key), id: intake_id }, now);
  const list = (who: Who = user, group = "open", now = START, cursor: string | null = null): Promise<Any> =>
    callApi<Any>(db.app, [...who, "rest:getInbox"], "api.get_inbox", { group, cursor }, { now });
  return {
    a,
    b,
    member,
    person,
    id,
    drive,
    sweep,
    place,
    remove,
    entry,
    entries,
    user,
    client,
    claim,
    submit,
    decide,
    list,
    steps,
  };
}
