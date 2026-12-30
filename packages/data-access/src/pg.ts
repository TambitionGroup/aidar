// Test adapter: the standard wire protocol against the container. A Worker never imports this file.
import pg from "pg";
import { createDataAccess, type DataAccess, type DataAccessOptions } from "./port.ts";

const ISOLATION = { RepeatableRead: "repeatable read", ReadCommitted: "read committed" } as const;

export function createPgDataAccess(
  config: pg.PoolConfig,
  options: DataAccessOptions = {},
): DataAccess & { close(): Promise<void> } {
  const pool = new pg.Pool(config);
  pool.on("error", () => {}); // an idle connection that the server closed is replaced by the pool
  const data = createDataAccess(async (plan) => {
    const client = await pool.connect();
    let broken = false;
    try {
      const rows: Record<string, unknown>[][] = [];
      await client.query(`begin isolation level ${ISOLATION[plan.isolation]} read write`);
      for (const { text, params } of plan.statements) rows.push((await client.query(text, params)).rows);
      await client.query("commit");
      return rows;
    } catch (error) {
      await client.query("rollback").catch(() => {
        broken = true;
      });
      throw error;
    } finally {
      client.release(broken);
    }
  }, options);
  return { ...data, close: () => pool.end() };
}
