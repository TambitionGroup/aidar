// Outcome codes of the API contract, section 03. The order matters: HELD and everything before it is not an error.
export const OUTCOMES = {
  OK: { http: 200, error: false },
  COMMITTED: { http: 201, error: false },
  REPLAY: { http: 200, error: false },
  HELD: { http: 202, error: false },
  ACCEPTED: { http: 202, error: false },
  UNAUTHENTICATED: { http: 401, error: true },
  DENIED: { http: 403, error: true },
  CAPABILITY_BLOCKED: { http: 403, error: true },
  NOT_FOUND: { http: 404, error: true },
  CONFLICT_KEY: { http: 409, error: true },
  STALE_VERSION: { http: 412, error: true },
  STALE_CURSOR: { http: 409, error: true },
  INVALID: { http: 422, error: true },
  RATE_LIMITED: { http: 429, error: true },
  DEFERRED: { http: 503, error: true },
  UNAVAILABLE: { http: 503, error: true },
} as const satisfies Record<string, { http: number; error: boolean }>;

export type Code = keyof typeof OUTCOMES;
export type ErrorCode = { [C in Code]: (typeof OUTCOMES)[C]["error"] extends true ? C : never }[Code];

export const isErrorCode = (code: Code): code is ErrorCode => OUTCOMES[code].error;
export const errorCodes = (Object.keys(OUTCOMES) as Code[]).filter(isErrorCode) as [ErrorCode, ...ErrorCode[]];
