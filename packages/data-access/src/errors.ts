export type DataAccessErrorKind =
  | "unauthenticated" // no valid context: unknown, expired or revoked credential, or a wrong route
  | "forbidden"
  | "conflict" // a unique key exists already
  | "rejected" // a value or a reference was refused by the schema
  | "retry" // the transaction lost a race and changed nothing
  | "timeout"
  | "unavailable"
  | "internal";

/** Never carries a message, detail or value of the database. The SQLSTATE is safe to log. */
export class DataAccessError extends Error {
  readonly kind: DataAccessErrorKind;
  readonly sqlstate: string | null;
  /** "unknown": the answer was lost, so a write may have happened. Look up its request key before any repetition. */
  readonly committed: "no" | "unknown";

  constructor(kind: DataAccessErrorKind, committed: "no" | "unknown", sqlstate: string | null = null) {
    super(`data access: ${kind}${sqlstate ? ` (${sqlstate})` : ""}`);
    this.name = "DataAccessError";
    this.kind = kind;
    this.sqlstate = sqlstate;
    this.committed = committed;
  }
}

const EXACT: Record<string, DataAccessErrorKind> = {
  AD001: "unauthenticated",
  "42501": "forbidden",
  "23505": "conflict",
  "23P01": "conflict",
  "40001": "retry",
  "40P01": "retry",
  "55P03": "retry",
  "57014": "timeout",
};
const BY_CLASS: Record<string, DataAccessErrorKind> = {
  "08": "unavailable",
  "22": "rejected",
  "23": "rejected",
  "53": "unavailable",
  "57": "unavailable",
};

/** An error with a SQLSTATE is an answer of the server: the transaction ended without a change. */
export function toDataAccessError(error: unknown): DataAccessError {
  if (error instanceof DataAccessError) return error;
  const sqlstate = (error as { code?: unknown } | null)?.code;
  if (typeof sqlstate === "string" && /^[0-9A-Z]{5}$/.test(sqlstate)) {
    // Class 08 is reported when the connection broke, so the answer itself was lost.
    const committed = sqlstate.startsWith("08") ? "unknown" : "no";
    return new DataAccessError(EXACT[sqlstate] ?? BY_CLASS[sqlstate.slice(0, 2)] ?? "internal", committed, sqlstate);
  }
  const cause = (error as { sourceError?: unknown } | null)?.sourceError ?? error;
  const timedOut = (cause as { name?: unknown } | null)?.name === "TimeoutError";
  return new DataAccessError(timedOut ? "timeout" : "unavailable", "unknown");
}
