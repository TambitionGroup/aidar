// Who calls, and what a failure of the call means. The routes for people, AI clients, widgets and devices share this.
import type { OUTCOMES } from "@aidar/contracts";
import { DataAccessError, type Principal } from "@aidar/data-access";
import type { App } from "./config.ts";
import { type CredentialKind, sha256, toHex } from "./credential.ts";
import { Refusal } from "./http.ts";
import { OPERATIONS } from "./operations.ts";

export async function resolve(app: App, kind: CredentialKind, text: string): Promise<Uint8Array> {
  const verifier = text && (await app.vault.read(kind, text));
  if (!verifier) throw new Refusal("UNAUTHENTICATED");
  return verifier;
}

/** The credential is proven, so that a route answers alike before and after its function arrives. */
export async function notBuilt(app: App, principal: Principal): Promise<never> {
  await app.data.call(principal, OPERATIONS.checkCredential, {});
  throw new Refusal("CAPABILITY_BLOCKED");
}

/** The same content gives the same text, whatever the order of the properties was. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
export const fingerprint = async (content: unknown): Promise<string> => toHex(await sha256(canonical(content)));

/**
 * A known caller without the right leaves an audit line. The refusal ended its own transaction, so the line needs a
 * second call, in this case only. The caller gets the same answer when the line cannot be written.
 */
export async function auditDenial(app: App, principal: Principal, action: string, error: unknown): Promise<void> {
  if (!(error instanceof DataAccessError) || error.kind !== "forbidden") return;
  await app.data.call(principal, OPERATIONS.recordDenial, { action }).catch(logFailure);
}

const BY_KIND = {
  unauthenticated: "UNAUTHENTICATED",
  forbidden: "DENIED",
  rejected: "INVALID",
  conflict: "UNAVAILABLE",
  retry: "UNAVAILABLE",
  timeout: "UNAVAILABLE",
  unavailable: "UNAVAILABLE",
  internal: "UNAVAILABLE",
} as const satisfies Record<DataAccessError["kind"], keyof typeof OUTCOMES>;

export function toRefusal(error: unknown): Refusal {
  if (error instanceof Refusal) return error;
  const known = error instanceof DataAccessError;
  if (!known || error.kind !== "unauthenticated") logFailure(error);
  return new Refusal(known ? BY_KIND[error.kind] : "UNAVAILABLE");
}

/** Neither a value nor a message: only what kind of failure it was. */
function logFailure(error: unknown): void {
  const known = error instanceof DataAccessError;
  console.error(
    JSON.stringify({ failure: known ? error.kind : "unexpected", sqlstate: known ? error.sqlstate : null }),
  );
}
