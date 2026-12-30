// Connections to the local and CI container stack (compose.yaml). Never a cloud database.
import pg from "pg";

export const STACK = {
  main: Number(process.env.AIDAR_TEST_DB_PORT ?? 54318),
  bootstrap: Number(process.env.AIDAR_TEST_BOOTSTRAP_PORT ?? 54319),
} as const;

export type StackName = keyof typeof STACK;

export function connection(user: string, database: string, stack: StackName = "main"): pg.ClientConfig {
  return { host: "127.0.0.1", port: STACK[stack], user, database, password: "", connectionTimeoutMillis: 5_000 };
}

export async function withClient<T>(config: pg.ClientConfig, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client(config);
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
