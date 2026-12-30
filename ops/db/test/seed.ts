// Synthetic people and workspaces of FX-TENANTS, written by the container superuser. Test support only.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";

export const verifierOf = (raw: string | Buffer) => createHash("sha256").update(raw).digest();

export type Actor = { account: string; tenant: string; self: string; session: Buffer; sessionId: string };
export type Seed = {
  actors: Record<string, Actor>;
  subjects: Record<string, string>;
  exportVerifier: Buffer;
  jobService: Buffer;
};

type Workspace = { id: string; owner: string; zone: string; locale: string; second_locale?: string; currency: string };
type Person = { id: string; display_name: string; sign_in: string | null; workspace: string };

export async function seedTenants(admin: pg.ClientBase): Promise<Seed> {
  const fixture = loadFixtures().get("FX-TENANTS") as unknown as { workspaces: Workspace[]; people: Person[] };
  const actors: Record<string, Actor> = {};
  const subjects: Record<string, string> = {};
  for (const workspace of fixture.workspaces) {
    const actor: Actor = {
      account: randomUUID(),
      tenant: randomUUID(),
      self: randomUUID(),
      session: verifierOf(randomBytes(32)),
      sessionId: randomUUID(),
    };
    actors[workspace.owner] = actor;
    await admin.query("insert into access.account (account_id) values ($1)", [actor.account]);
    await admin.query(
      `insert into access.tenant (tenant_id, owner_account_id, zone, locale, second_locale, currency) values ($1, $2, $3, $4, $5, $6)`,
      [
        actor.tenant,
        actor.account,
        workspace.zone,
        workspace.locale,
        workspace.second_locale ?? null,
        workspace.currency,
      ],
    );
    await admin.query("insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'owner')", [
      actor.tenant,
      actor.account,
    ]);
    await admin.query("insert into ops.tenant_clock (tenant_id) values ($1)", [actor.tenant]);
    for (const person of fixture.people) {
      if (person.id === workspace.owner) {
        await admin.query(
          `insert into access.subject (tenant_id, subject_id, kind, display_alias, managed_by_account_id) values ($1, $2, 'self', $3, $4)`,
          [actor.tenant, actor.self, person.display_name, actor.account],
        );
        subjects[person.id] = actor.self;
      } else if (person.workspace === workspace.id && person.sign_in === null) {
        subjects[person.id] = randomUUID();
        await admin.query(
          `insert into access.subject (tenant_id, subject_id, kind, display_alias) values ($1, $2, 'dependent', $3)`,
          [actor.tenant, subjects[person.id], person.display_name],
        );
      }
    }
    await admin.query(
      `insert into access.session (tenant_id, session_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, $4, now() + interval '7 days', now() + interval '30 days')`,
      [actor.tenant, actor.sessionId, actor.account, actor.session],
    );
  }
  // S-A3 is managed by U-A1 under a delegate grant. S-A4 has none.
  const delegate = actors["U-A1"] as Actor;
  await grantHealth(admin, delegate, delegate, subjects["S-A3"] as string, "health.read");
  await grantHealth(admin, delegate, delegate, subjects["S-A3"] as string, "health.write");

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
