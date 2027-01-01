// A local stand-in for the HTTP endpoint that the Neon serverless driver 1.2.2 calls, backed by the test container.
// It follows what the client code of the driver sends and reads. It is not evidence about the real service: that is
// step CP-02, evidence class "real provider".
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";

type Query = { query: string; params: (string | null)[] };
const ISOLATION: Record<string, string> = {
  ReadUncommitted: "read uncommitted",
  ReadCommitted: "read committed",
  RepeatableRead: "repeatable read",
  Serializable: "serializable",
};
const RAW = { getTypeParser: () => (value: unknown) => value } as unknown as pg.CustomTypesConfig;

export type NeonHttp = {
  /** Requests received so far. One application request must cost at most one. */
  requests(): number;
  /** Sets the clock of the test database for the transactions that follow. */
  setClock(at: string): void;
  handle(headers: Headers, body: string): Promise<{ status: number; body: string }>;
  close(): Promise<void>;
};

export function createNeonHttp(target: (connectionString: URL) => pg.PoolConfig): NeonHttp {
  const pools = new Map<string, pg.Pool>();
  let requests = 0;
  let clock: string | null = null;
  const poolFor = (connectionString: string) => {
    const url = new URL(connectionString);
    const key = `${url.username}@${url.pathname}`;
    let pool = pools.get(key);
    if (!pool) {
      pool = new pg.Pool(target(url));
      pool.on("error", () => {});
      // A connection that a test ends while it is at work fails its query. Its own event must not end the process.
      pool.on("connect", (client) => client.on("error", () => {}));
      pools.set(key, pool);
    }
    return pool;
  };
  const run = async (client: pg.PoolClient, { query, params }: Query) => {
    const result = await client.query({ text: query, values: params, rowMode: "array", types: RAW });
    const { command, rowCount, rows, fields } = result;
    return { command, rowCount, rows, fields, rowAsArray: true };
  };
  return {
    requests: () => requests,
    setClock: (at) => {
      clock = at;
    },
    async handle(headers, body) {
      requests += 1;
      const connectionString = headers.get("neon-connection-string");
      if (!connectionString) return { status: 400, body: JSON.stringify({ message: "no connection string" }) };
      const client = await poolFor(connectionString).connect();
      try {
        const request = JSON.parse(body) as Query | { queries: Query[] };
        if (!("queries" in request)) return { status: 200, body: JSON.stringify(await run(client, request)) };
        const isolation = ISOLATION[headers.get("neon-batch-isolation-level") ?? "ReadCommitted"];
        const access = headers.get("neon-batch-read-only") === "true" ? "read only" : "read write";
        await client.query(`begin isolation level ${isolation} ${access}`);
        if (clock !== null) await client.query("select set_config('aidar_test.now', $1, true)", [clock]);
        const results = [];
        for (const query of request.queries) results.push(await run(client, query));
        await client.query("commit");
        return { status: 200, body: JSON.stringify({ results }) };
      } catch (error) {
        await client.query("rollback");
        const { message, code, severity, detail, hint, schema, table, column, constraint } = error as pg.DatabaseError;
        return {
          status: 400,
          body: JSON.stringify({ message, code, severity, detail, hint, schema, table, column, constraint }),
        };
      } finally {
        client.release();
      }
    },
    close: async () => {
      await Promise.all([...pools.values()].map((pool) => pool.end()));
    },
  };
}

export type NeonHttpServer = NeonHttp & { endpoint: string };

/** The same stand-in behind a local port, for callers that run in Node. */
export async function startNeonHttp(target: (connectionString: URL) => pg.PoolConfig): Promise<NeonHttpServer> {
  const neon = createNeonHttp(target);
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", async () => {
      const headers = new Headers(request.headers as Record<string, string>);
      const answer = await neon.handle(headers, Buffer.concat(chunks).toString("utf8"));
      response.writeHead(answer.status, { "content-type": "application/json" }).end(answer.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    ...neon,
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/sql`,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await neon.close();
    },
  };
}
