import { describe, expect, it } from "vitest";
import { anonymousOperation, principalOperation } from "../src/index.ts";
import { planCall } from "../src/plan.ts";

const verifier = new Uint8Array(32).fill(1);
const principal = { kind: "user", route: "rest:home", verifier } as const;

describe("the statements of one call", () => {
  it("a read sets the limit, resolves the credential, turns read-only and calls one function", () => {
    const operation = principalOperation("api.home", "read");
    expect(planCall(operation, { zone: "UTC" }, principal, 8000)).toEqual({
      isolation: "RepeatableRead",
      statements: [
        { text: "set local statement_timeout = 8000", params: [] },
        {
          text: "select access.begin_request($1, $2::bytea, $3) as context",
          params: ["user", `\\x${"01".repeat(32)}`, "rest:home"],
        },
        { text: "set transaction read only", params: [] },
        {
          text: "select api.home($1::jsonb) as result where access.ctx_kind() is not null",
          params: ['{"zone":"UTC"}'],
        },
      ],
    });
  });

  it("an operation without a principal resolves no credential", () => {
    const operation = anonymousOperation("access.complete_sign_in", "write");
    expect(planCall(operation, {}, null, 8000)).toEqual({
      isolation: "ReadCommitted",
      statements: [
        { text: "set local statement_timeout = 8000", params: [] },
        { text: "select access.complete_sign_in($1::jsonb) as result", params: ["{}"] },
      ],
    });
  });

  it("refuses a function name that is not schema.name, a verifier of another length and a limit that is no number", () => {
    for (const name of ["home", "api.home()", "public.x", 'api."x"', "api.home; select 1"]) {
      expect(() => principalOperation(name, "read")).toThrow(/operation name/);
    }
    const operation = principalOperation("api.home", "read");
    expect(() => planCall(operation, {}, { ...principal, verifier: new Uint8Array(31) }, 8000)).toThrow(/32 bytes/);
    expect(() => planCall(operation, {}, principal, Number.NaN)).toThrow(/statement limit/);
  });
});
