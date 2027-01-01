import { DataAccessError, toDataAccessError } from "./errors.ts";
import { type Plan, planCall } from "./plan.ts";

export type PrincipalKind = "user" | "client" | "widget" | "device" | "job" | "job_service";
/** The verifier is the SHA-256 of the presented credential. The credential itself never reaches this package. */
export type Principal = { kind: PrincipalKind; verifier: Uint8Array; route: string };

/** What the database decided about the caller. Nothing in a request can change it. */
export type RequestContext = {
  kind: PrincipalKind;
  tenant?: string;
  actor?: string;
  principal?: string;
  client?: string;
  role?: "owner" | "editor" | "viewer";
  purposes: string[];
  subjects: Record<string, string[]>;
  spaces: string[];
  scopes?: string[];
  epoch?: number;
  expires?: string;
  credential?: string;
  /** Only for the first account of the access list: its local date, for the notice on the end of the client secret. */
  first_listed?: string;
};

export type CallMode = "read" | "write";
/** One database function that takes its arguments as jsonb and returns jsonb. "anonymous" runs without a request context. */
export type Operation<Args, Result, A extends Access = Access> = {
  readonly name: string;
  readonly mode: CallMode;
  readonly access: A;
  /** The function makes or claims something for a person, so it takes the access list as its second argument. */
  readonly takesList: boolean;
  readonly types?: (args: Args) => Result; // carries the types only, never set
};

type Access = "principal" | "anonymous";
const define = <Args, Result, A extends Access>(
  name: string,
  mode: CallMode,
  access: A,
  { takesList = false }: { takesList?: boolean } = {},
): Operation<Args, Result, A> => {
  if (!/^(api|access|ops|conformance)\.[a-z][a-z_]*$/.test(name)) throw new Error("operation name");
  return Object.freeze({ name, mode, access, takesList });
};
export const principalOperation = <Args = unknown, Result = unknown>(
  name: string,
  mode: CallMode,
  options?: { takesList: boolean },
) => define<Args, Result, "principal">(name, mode, "principal", options);
export const anonymousOperation = <Args = unknown, Result = unknown>(
  name: string,
  mode: CallMode,
  options?: { takesList: boolean },
) => define<Args, Result, "anonymous">(name, mode, "anonymous", options);

export interface DataAccess {
  /** One request, one transaction: resolve the credential, then call one function. */
  call<Args, Result>(
    principal: Principal,
    operation: Operation<Args, Result, "principal">,
    args: Args,
  ): Promise<{ context: RequestContext; result: Result }>;
  /** For the few functions that make or end a credential, before a context can exist. */
  callAnonymous<Args, Result>(operation: Operation<Args, Result, "anonymous">, args: Args): Promise<Result>;
}

export type DataAccessOptions = {
  statementTimeoutMs?: number;
  /** The digests of the access list, in its order. It goes with every call. Without it no person gets a context. */
  allowed?: readonly Uint8Array[];
};
/** An adapter runs the statements in one transaction and returns the rows of each. */
export type RunPlan = (plan: Plan, answerWithinMs: number) => Promise<Record<string, unknown>[][]>;

const STATEMENT_TIMEOUT_MS = 8_000;
const MARGIN_MS = 4_000; // connection, transfer and a cold start of the database

export function createDataAccess(run: RunPlan, options: DataAccessOptions = {}): DataAccess {
  const limit = options.statementTimeoutMs ?? STATEMENT_TIMEOUT_MS;
  const execute = async (operation: Operation<never, unknown>, args: unknown, principal: Principal | null) => {
    const plan = planCall(operation, args, principal, limit, options.allowed ?? []);
    try {
      return await run(plan, limit + MARGIN_MS);
    } catch (error) {
      throw toDataAccessError(error);
    }
  };
  return {
    async call(principal, operation, args) {
      const rows = await execute(operation as Operation<never, unknown>, args, principal);
      const context = rows[1]?.[0]?.context as RequestContext | null | undefined;
      const answer = rows.at(-1)?.[0];
      if (!context || !answer) throw new DataAccessError("unauthenticated", "no");
      return { context, result: answer.result as never };
    },
    async callAnonymous(operation, args) {
      const rows = await execute(operation as Operation<never, unknown>, args, null);
      return rows.at(-1)?.[0]?.result as never;
    },
  };
}
