// What one call sends to the database. Both adapters send exactly these statements, in one transaction.
import type { CallMode, Operation, Principal } from "./port.ts";

export type Statement = { text: string; params: (string | null)[] };
export type Plan = { isolation: "RepeatableRead" | "ReadCommitted"; statements: Statement[] };

const hex = (bytes: Uint8Array) => {
  if (bytes.length !== 32) throw new Error("a verifier and a digest have 32 bytes");
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export function planCall(
  operation: Operation<never, unknown>,
  args: unknown,
  principal: Principal | null,
  statementTimeoutMs: number,
  allowed: readonly Uint8Array[],
): Plan {
  if (!Number.isInteger(statementTimeoutMs) || statementTimeoutMs < 1) throw new Error("statement limit");
  const statements: Statement[] = [{ text: `set local statement_timeout = ${statementTimeoutMs}`, params: [] }];
  const list = `{${allowed.map((digest) => `"\\\\x${hex(digest)}"`).join(",")}}`; // an array of bytea as text
  if (principal) {
    statements.push({
      text: "select access.begin_request($1, $2::bytea, $3, $4::bytea[]) as context",
      params: [principal.kind, `\\x${hex(principal.verifier)}`, principal.route, list],
    });
  }
  // Read-only starts after begin_request, because that function may move the time of last use.
  if (operation.mode === "read") statements.push({ text: "set transaction read only", params: [] });
  // The statements of an HTTP transaction are sent together, so the caller cannot stop after a refused credential.
  // The condition stops the database: without a context the function is not called and no row returns.
  statements.push({
    text: `select ${operation.name}($1::jsonb${operation.takesList ? ", $2::bytea[]" : ""}) as result${principal ? " where access.ctx_kind() is not null" : ""}`,
    params: operation.takesList ? [JSON.stringify(args), list] : [JSON.stringify(args)],
  });
  return { isolation: isolationOf(operation.mode), statements };
}

const isolationOf = (mode: CallMode) => (mode === "read" ? "RepeatableRead" : "ReadCommitted");
