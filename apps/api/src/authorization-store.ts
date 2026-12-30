// Where the state of the connections of external AI clients lives. Owner decision OD-A4 is open: the database is the
// default, and another store would take the place of createDatabaseStore without a change to the endpoints.
import type { DataAccess, Principal } from "@aidar/data-access";
import { type Decided, type Decision, type Issue, OPERATIONS } from "./operations.ts";

/** Every code and token crosses this interface as the hexadecimal SHA-256 verifier, never as the value itself. */
export interface AuthorizationStore {
  /** The one answer of a person to one request. The first one wins. */
  decide(person: Principal, decision: Decision): Promise<Decided>;
  /** Uses the code up. A second use ends the connection with all its tokens. */
  exchangeCode(
    exchange: Record<
      "code" | "client_ref" | "redirect_uri" | "code_challenge" | "resource" | "access" | "refresh",
      string
    >,
  ): Promise<Issue>;
  /** Replaces the refresh token by the next one. A second use ends the connection with all its tokens. */
  rotateRefresh(rotation: Record<"refresh" | "client_ref" | "resource" | "access" | "next", string>): Promise<Issue>;
  revoke(token: string, clientRef: string): Promise<void>;
}

export const createDatabaseStore = (data: DataAccess): AuthorizationStore => ({
  decide: async (person, decision) => (await data.call(person, OPERATIONS.approveConnection, decision)).result,
  exchangeCode: (exchange) => data.callAnonymous(OPERATIONS.exchangeCode, exchange),
  rotateRefresh: (rotation) => data.callAnonymous(OPERATIONS.rotateRefresh, rotation),
  async revoke(token, client_ref) {
    await data.callAnonymous(OPERATIONS.revokeToken, { token, client_ref });
  },
});
