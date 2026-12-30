// Production adapter: the HTTP transaction of the Neon serverless driver. One call is one HTTP request.
import { neon, neonConfig } from "@neondatabase/serverless";
import { createDataAccess, type DataAccess, type DataAccessOptions } from "./port.ts";

export type NeonOptions = DataAccessOptions & {
  /** Only for the local protocol emulator. The driver derives the real address from the connection string. */
  endpoint?: string;
};

// The driver keeps the address as one global setting. The host name selects the emulator, so that adapters with
// different addresses can live in one process and a real host is never redirected.
const endpoints = new Map<string, string>();
const deriveEndpoint = neonConfig.fetchEndpoint as (host: string, port: number | string, options?: object) => string;
neonConfig.fetchEndpoint = (host, port, options) => endpoints.get(host) ?? deriveEndpoint(host, port, options);

let emulators = 0;

export function createNeonDataAccess(connectionString: string, options: NeonOptions = {}): DataAccess {
  let address = connectionString;
  if (options.endpoint) {
    const url = new URL(connectionString);
    url.hostname = `emulator-${++emulators}.aidar.test`;
    endpoints.set(url.hostname, options.endpoint);
    address = url.href;
  }
  const sql = neon(address, { disableWarningInBrowsers: true });
  return createDataAccess(
    (plan, answerWithinMs) =>
      sql.transaction(
        plan.statements.map(({ text, params }) => sql.query(text, params)),
        {
          isolationLevel: plan.isolation,
          readOnly: false, // a read turns read-only by itself, after begin_request
          fetchOptions: { signal: AbortSignal.timeout(answerWithinMs) },
        },
      ) as Promise<Record<string, unknown>[][]>,
    options,
  );
}
