// Synthetic people and workspaces of FX-TENANTS, written by the container superuser. Test support only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";

export const verifierOf = (raw: string | Buffer) => createHash("sha256").update(raw).digest();

/** A stable UUID (version 8) for a fixture ID inside one workspace. */
export function idOf(scope: string, key: string): string {
  const hash = createHash("sha256").update(`${scope}/${key}`).digest();
  hash[6] = ((hash[6] as number) & 0x0f) | 0x80;
  hash[8] = ((hash[8] as number) & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

type Row = Record<string, unknown>;

/** Inserts one row and leaves an existing one as it is. */
export async function put(admin: pg.ClientBase, table: string, row: Row): Promise<void> {
  const columns = Object.keys(row);
  await admin.query(
    `insert into ${table} (${columns.join(", ")}) values (${columns.map((_, i) => `$${i + 1}`).join(", ")})
     on conflict do nothing`,
    Object.values(row),
  );
}

/** The simulated provider where the people of FX-TENANTS have their accounts. */
export const ISSUER = "https://idp.aidar.test";

export type Actor = { account: string; tenant: string; self: string; session: Buffer; sessionId: string };
export type Seed = {
  actors: Record<string, Actor>;
  subjects: Record<string, string>;
  exportVerifier: Buffer;
  jobService: Buffer;
};

type Workspace = { id: string; owner: string; zone: string; locale: string; second_locale?: string; currency: string };
type Person = { id: string; display_name: string; sign_in: string | null; workspace: string };

/** Two runs give the same people and workspaces. Only the credentials are new each time. */
export async function seedTenants(admin: pg.ClientBase): Promise<Seed> {
  const fixture = loadFixtures().get("FX-TENANTS") as unknown as { workspaces: Workspace[]; people: Person[] };
  const actors: Record<string, Actor> = {};
  const subjects: Record<string, string> = {};
  const key = (name: string) => idOf("FX-TENANTS", name);
  for (const workspace of fixture.workspaces) {
    const actor: Actor = {
      account: key(workspace.owner),
      tenant: key(workspace.id),
      self: key(`subject/${workspace.owner}`),
      session: verifierOf(randomBytes(32)),
      sessionId: randomUUID(),
    };
    actors[workspace.owner] = actor;
    await put(admin, "access.account", { account_id: actor.account });
    await put(admin, "access.identity", { issuer: ISSUER, subject: workspace.owner, account_id: actor.account });
    await put(admin, "access.tenant", {
      tenant_id: actor.tenant,
      owner_account_id: actor.account,
      zone: workspace.zone,
      locale: workspace.locale,
      second_locale: workspace.second_locale ?? null,
      currency: workspace.currency,
    });
    await put(admin, "access.membership", { tenant_id: actor.tenant, account_id: actor.account, role: "owner" });
    await put(admin, "ops.tenant_clock", { tenant_id: actor.tenant });
    for (const person of fixture.people.filter((p) => p.workspace === workspace.id)) {
      if (person.id !== workspace.owner && person.sign_in !== null) continue;
      const self = person.id === workspace.owner;
      subjects[person.id] = key(`subject/${person.id}`);
      await put(admin, "access.subject", {
        tenant_id: actor.tenant,
        subject_id: subjects[person.id],
        kind: self ? "self" : "dependent",
        display_alias: person.display_name,
        managed_by_account_id: self ? actor.account : null,
      });
    }
    await admin.query(
      `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, $4, now() + interval '7 days', now() + interval '30 days')`,
      [actor.tenant, actor.sessionId, actor.account, actor.session],
    );
  }
  // S-A3 is managed by U-A1 under a delegate grant. S-A4 has none.
  const delegate = actors["U-A1"] as Actor;
  for (const purpose of ["health.read", "health.write"]) {
    await put(admin, "access.grant", {
      tenant_id: delegate.tenant,
      grant_id: key(`grant/S-A3/${purpose}`),
      grantor_account_id: delegate.account,
      grantee_account_id: delegate.account,
      subject_id: subjects["S-A3"],
      purpose,
    });
  }

  // Each workspace came with a job that builds its projections. The tests of that job make it themselves, and every other
  // test claims exactly the jobs that it knows.
  await admin.query("delete from ops.job where kind = 'rebuild'");

  const exportVerifier = verifierOf(randomBytes(32));
  const jobService = verifierOf(randomBytes(32));
  await admin.query(
    `insert into access.service_credential (kind, verifier, session_role)
     values ('export', $1, 'aidar_export'), ('job_service', $2, 'aidar_app')`,
    [exportVerifier, jobService],
  );
  return { actors, subjects, exportVerifier, jobService };
}

export async function grantHealth(
  admin: pg.ClientBase,
  owner: Actor,
  grantee: Actor,
  subject: string,
  purpose: "health.read" | "health.write",
): Promise<string> {
  const { rows } = await admin.query(
    `insert into access.grant (tenant_id, grantor_account_id, grantee_account_id, subject_id, purpose)
     values ($1, $2, $3, $4, $5) returning grant_id`,
    [owner.tenant, owner.account, grantee.account, subject, purpose],
  );
  return rows[0].grant_id;
}

/** Another account with a place in the workspace of the owner, and with rights to the health of these persons. */
export async function seedMember(
  admin: pg.ClientBase,
  owner: Actor,
  rights: Partial<Record<"health.read" | "health.write", string[]>>,
): Promise<Pick<Actor, "account" | "tenant" | "session">> {
  const member = { account: randomUUID(), tenant: owner.tenant, session: verifierOf(randomBytes(32)) };
  const account_id = member.account;
  await put(admin, "access.account", { account_id });
  await put(admin, "access.identity", { issuer: ISSUER, subject: account_id, account_id });
  await put(admin, "access.membership", { tenant_id: owner.tenant, account_id, role: "owner" });
  await admin.query(
    `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
     values ($1, $2, $3, now() + interval '1 day', now() + interval '1 day')`,
    [owner.tenant, account_id, member.session],
  );
  for (const [purpose, subjects] of Object.entries(rights))
    for (const subject of subjects)
      await grantHealth(admin, owner, member as Actor, subject, purpose as "health.read" | "health.write");
  return member;
}
