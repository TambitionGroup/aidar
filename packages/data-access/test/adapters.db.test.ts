import { cloneDatabase, dropDatabase } from "@aidar/db/testing";
import { type NeonHttpServer, startNeonHttp } from "@aidar/simulators/neon-http";
import { afterAll, beforeAll, expect, it } from "vitest";
import { connection, withClient } from "../../../ops/db/src/connect.ts";
import { createNeonDataAccess, principalOperation } from "../src/index.ts";
import { createPgDataAccess } from "../src/pg.ts";
import { type ConformanceUser, installConformance } from "./conformance/install.ts";
import { describeConformance } from "./conformance/suite.ts";

let database: string;
let users: [ConformanceUser, ConformanceUser];
const allowed = () => users.map((user) => user.entry);
const closing: (() => Promise<void>)[] = [];

beforeAll(async () => {
  database = await cloneDatabase("port");
  users = await withClient(connection("aidar_migrator", database), installConformance);
});
afterAll(async () => {
  for (const close of closing) await close();
  await dropDatabase(database);
});

describeConformance("test adapter, PostgreSQL container", async () => {
  const make = (options = {}, port?: number) => {
    const config = connection("aidar_app", database);
    const data = createPgDataAccess(
      { ...config, max: 3, ...(port ? { port } : {}) },
      { allowed: allowed(), ...options },
    );
    closing.push(data.close);
    return data;
  };
  return {
    data: make(),
    impatient: make({ statementTimeoutMs: 300 }),
    unreachable: make({}, 9),
    closed: make({ allowed: [] }),
    users,
  };
});

const neon = (emulator: NeonHttpServer, options = {}, endpoint = emulator.endpoint) =>
  createNeonDataAccess(`postgresql://aidar_app@db.aidar.test/${database}`, {
    allowed: allowed(),
    ...options,
    endpoint,
  });
const startEmulator = async () => {
  const emulator = await startNeonHttp((url) => ({ ...connection(url.username, url.pathname.slice(1)), max: 3 }));
  closing.push(emulator.close);
  return emulator;
};

describeConformance("Neon adapter, local protocol emulator", async () => {
  const emulator = await startEmulator();
  return {
    data: neon(emulator),
    impatient: neon(emulator, { statementTimeoutMs: 300 }),
    unreachable: neon(emulator, {}, "http://127.0.0.1:9/sql"),
    closed: neon(emulator, { allowed: [] }),
    users,
  };
});

it("the Neon adapter sends one HTTP request for one call", async () => {
  const emulator = await startEmulator();
  await neon(emulator).call(users[0], principalOperation("conformance.probe", "read"), {});
  expect(emulator.requests()).toBe(1);
});
