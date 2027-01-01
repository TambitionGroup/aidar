import { describe, expect, it } from "vitest";
import { anonymousOperation, principalOperation } from "../src/index.ts";
import { planCall } from "../src/plan.ts";

const verifier = new Uint8Array(32).fill(1);
const ALLOWED = [new Uint8Array(32).fill(2), new Uint8Array(32).fill(255)];
const LIST = `{"\\\\x${"02".repeat(32)}","\\\\x${"ff".repeat(32)}"}`;
const principal = { kind: "user", route: "rest:home", verifier } as const;

describe("the statements of one call", () => {
  it("a read sets the limit, resolves the credential, turns read-only and calls one function", () => {
    const operation = principalOperation("api.home", "read");
    expect(planCall(operation, { zone: "UTC" }, principal, 8000, ALLOWED)).toEqual({
      isolation: "RepeatableRead",
      statements: [
        { text: "set local statement_timeout = 8000", params: [] },
        {
          text: "select access.begin_request($1, $2::bytea, $3, $4::bytea[]) as context",
          params: ["user", `\\x${"01".repeat(32)}`, "rest:home", LIST],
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
    const operation = anonymousOperation("access.revoke_token", "write");
    expect(planCall(operation, {}, null, 8000, ALLOWED)).toEqual({
      isolation: "ReadCommitted",
      statements: [
        { text: "set local statement_timeout = 8000", params: [] },
        { text: "select access.revoke_token($1::jsonb) as result", params: ["{}"] },
      ],
    });
  });

  it("hands the access list to a function that asks for it, and an empty one as an empty list", () => {
    const signIn = anonymousOperation("access.complete_sign_in", "write", { takesList: true });
    expect(planCall(signIn, {}, null, 8000, ALLOWED).statements.at(-1)).toEqual({
      text: "select access.complete_sign_in($1::jsonb, $2::bytea[]) as result",
      params: ["{}", LIST],
    });
    const claim = principalOperation("api.claim_jobs", "write", { takesList: true });
    const plan = planCall(claim, {}, principal, 8000, []);
    expect(plan.statements[1]?.params[3]).toBe("{}");
    expect(plan.statements[2]?.params).toEqual(["{}", "{}"]);
    expect(() => planCall(signIn, {}, null, 8000, [new Uint8Array(31)])).toThrow(/32 bytes/);
  });

  it("refuses a function name that is not schema.name, a verifier of another length and a limit that is no number", () => {
    for (const name of ["home", "api.home()", "public.x", 'api."x"', "api.home; select 1"]) {
      expect(() => principalOperation(name, "read")).toThrow(/operation name/);
    }
    const operation = principalOperation("api.home", "read");
    expect(() => planCall(operation, {}, { ...principal, verifier: new Uint8Array(31) }, 8000, [])).toThrow(/32 bytes/);
    expect(() => planCall(operation, {}, principal, Number.NaN, [])).toThrow(/statement limit/);
  });
});
