// Installs the support functions and two unrelated synthetic users. It needs only the login role aidar_migrator, so it
// works on the local container and on the managed test project alike. Never run it on a database with real data.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClientBase } from "pg";
import type { Principal } from "../../src/index.ts";

/** entry: the digest that stands for the user in the access list. */
export type ConformanceUser = Principal & { tenant: string; account: string; entry: Uint8Array };

export async function installConformance(migrator: ClientBase): Promise<[ConformanceUser, ConformanceUser]> {
  const users: ConformanceUser[] = [];
  await migrator.query("begin");
  await migrator.query("set local role aidar_ddl");
  await migrator.query("drop schema if exists conformance cascade");
  await migrator.query(readFileSync(join(import.meta.dirname, "support.sql"), "utf8"));
  await migrator.query("set local role aidar_ctx");
  for (let i = 0; i < 2; i++) {
    const [account, tenant] = [randomUUID(), randomUUID()];
    const verifier = createHash("sha256").update(randomBytes(32)).digest();
    await migrator.query("insert into access.account (account_id) values ($1)", [account]);
    const { rows } = await migrator.query(
      "insert into access.identity (issuer, subject, account_id) values ('https://idp.aidar.test', $1, $2) returning digest",
      [account, account],
    );
    await migrator.query(
      "insert into access.tenant (tenant_id, owner_account_id, zone, locale, currency) values ($1, $2, 'UTC', 'en', 'CAD')",
      [tenant, account],
    );
    await migrator.query("insert into access.membership (tenant_id, account_id, role) values ($1, $2, 'owner')", [
      tenant,
      account,
    ]);
    await migrator.query("insert into ops.tenant_clock (tenant_id) values ($1)", [tenant]);
    await migrator.query(
      `insert into access.session (tenant_id, account_id, verifier, idle_expires_at, absolute_expires_at)
       values ($1, $2, $3, now() + interval '1 hour', now() + interval '1 hour')`,
      [tenant, account, verifier],
    );
    users.push({ kind: "user", route: "rest:conformance", verifier, tenant, account, entry: rows[0].digest });
  }
  await migrator.query("commit");
  return users as [ConformanceUser, ConformanceUser];
}
