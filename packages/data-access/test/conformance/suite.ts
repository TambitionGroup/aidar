// TEST-07: one suite for the data-access port. It runs on the test adapter and on the Neon adapter (local protocol
// emulator), and in step CP-02 on the Neon adapter against the managed test project.
import { randomBytes, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { anonymousOperation, type DataAccess, DataAccessError, principalOperation } from "../../src/index.ts";
import type { ConformanceUser } from "./install.ts";

type Json = Record<string, unknown>;
const read = (name: string) => principalOperation<Json, Json>(`conformance.${name}`, "read");
const write = (name: string) => principalOperation<Json, Json>(`conformance.${name}`, "write");
const open = (name: string) => anonymousOperation<Json, Json>(`conformance.${name}`, "read");

export type ConformanceTarget = {
  data: DataAccess;
  /** The same adapter with a server limit of 300 ms for one statement. */
  impatient: DataAccess;
  /** The same adapter with an address where nothing answers. */
  unreachable: DataAccess;
  /** The same adapter without an access list. */
  closed: DataAccess;
  users: [ConformanceUser, ConformanceUser];
};

export function describeConformance(name: string, setUp: () => Promise<ConformanceTarget>) {
  describe(`data-access port: ${name}`, () => {
    let t: ConformanceTarget;
    beforeAll(async () => {
      t = await setUp();
    });
    const failure = async (work: Promise<unknown>): Promise<DataAccessError> => {
      const error = await work.then(
        () => new Error("no error"),
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(DataAccessError);
      return error as DataAccessError;
    };

    it("runs the context and the operation in one transaction, as the runtime role", async () => {
      // access.ctx() returns a context only inside the transaction that signed it.
      const [user] = t.users;
      const { context, result } = await t.data.call(user, read("probe"), {});
      expect(result).toMatchObject({ login: "aidar_app", kind: "user", tenant: user.tenant, actor: user.account });
      expect(context).toMatchObject({ kind: "user", tenant: user.tenant, actor: user.account, role: "owner" });
    });

    it("reads from one read-only snapshot and writes at read committed", async () => {
      const reading = await t.data.call(t.users[0], read("probe"), {});
      expect(reading.result).toMatchObject({ isolation: "repeatable read", read_only: "on" });
      const writing = await t.data.call(t.users[0], write("probe"), {});
      expect(writing.result).toMatchObject({ isolation: "read committed", read_only: "off" });
    });

    it("keeps two users apart on reused connections, and leaves no context behind", async () => {
      for (let i = 0; i < 5; i++) {
        for (const user of t.users) {
          expect((await t.data.call(user, read("probe"), {})).result.tenant).toBe(user.tenant);
        }
        const after = await t.data.callAnonymous(open("probe"), {});
        expect(after).toMatchObject({ kind: null, tenant: null, raw_context: "" });
      }
      const mixed = await Promise.all(
        Array.from({ length: 20 }, async (_, i) => {
          const user = t.users[i % 2] as ConformanceUser;
          return (await t.data.call(user, read("probe"), {})).result.tenant === user.tenant;
        }),
      );
      expect(mixed).not.toContain(false);
    });

    it("does not run the operation for an unknown credential or a wrong route", async () => {
      const marker = randomUUID();
      const [user] = t.users;
      for (const principal of [
        { ...user, verifier: randomBytes(32) },
        { ...user, route: "mcp:get_context" },
        { ...user, kind: "client" as const },
      ]) {
        // The operation would raise P0001 if it ran.
        const error = await failure(t.data.call(principal, write("write"), { marker, sqlstate: "P0001" }));
        expect(error).toMatchObject({ kind: "unauthenticated", committed: "no" });
      }
      expect((await t.data.call(user, read("find"), { marker })).result).toEqual({ rows: 0 });
    });

    it("opens nothing for a person without the access list", async () => {
      const marker = randomUUID();
      const error = await failure(t.closed.call(t.users[0], write("write"), { marker }));
      expect(error).toMatchObject({ kind: "unauthenticated", committed: "no" });
      expect((await t.data.call(t.users[0], read("find"), { marker })).result).toEqual({ rows: 0 });
    });

    it("commits a write once, and only the own workspace sees it", async () => {
      const marker = randomUUID();
      const first = await t.data.call(t.users[0], write("write"), { marker });
      const second = await t.data.call(t.users[0], write("write"), { marker });
      expect(Number(second.result.seq)).toBe(Number(first.result.seq) + 1);
      expect((await t.data.call(t.users[0], read("find"), { marker })).result).toEqual({ rows: 2 });
      expect((await t.data.call(t.users[1], read("find"), { marker })).result).toEqual({ rows: 0 });
    });

    it("leaves nothing of a write that fails", async () => {
      const marker = randomUUID();
      expect(await failure(t.data.call(t.users[0], write("write"), { marker, sqlstate: "23505" }))).toMatchObject({
        kind: "conflict",
        committed: "no",
      });
      expect((await t.data.call(t.users[0], read("find"), { marker })).result).toEqual({ rows: 0 });
    });

    it("refuses a write inside a read operation", async () => {
      const marker = randomUUID();
      expect(await failure(t.data.call(t.users[0], read("write"), { marker }))).toMatchObject({
        kind: "internal",
        sqlstate: "25006",
      });
    });

    it.each([
      ["AD001", "unauthenticated"],
      ["40001", "retry"],
      ["40P01", "retry"],
      ["55P03", "retry"],
      ["23505", "conflict"],
      ["23514", "rejected"],
      ["23503", "rejected"],
      ["22P02", "rejected"],
      ["57014", "timeout"],
      ["53300", "unavailable"],
      ["57P01", "unavailable"],
      ["42501", "forbidden"],
      ["P0001", "internal"],
      ["XX000", "internal"],
    ])("maps SQLSTATE %s to %s and hides the text of the database", async (sqlstate, kind) => {
      const error = await failure(t.data.call(t.users[0], write("fail"), { sqlstate }));
      expect(error).toMatchObject({ kind, sqlstate, committed: "no" });
      expect(`${error.message} ${JSON.stringify(error)}`).not.toMatch(/private detail/);
    });

    it("ends a statement that takes too long", async () => {
      const started = Date.now();
      const error = await failure(t.impatient.call(t.users[0], write("wait"), { seconds: 5 }));
      expect(error).toMatchObject({ kind: "timeout", committed: "no" });
      expect(Date.now() - started).toBeLessThan(3_000);
    });

    it("reports a database that does not answer, and that a write may or may not have happened", async () => {
      const error = await failure(t.unreachable.call(t.users[0], write("write"), { marker: "x" }));
      expect(["unavailable", "timeout"]).toContain(error.kind);
      expect(error.committed).toBe("unknown");
    });

    it("returns every value shape that the handlers rely on", async () => {
      expect((await t.data.call(t.users[0], read("shapes"), {})).result).toEqual({
        text: '家庭 café "quoted" \\ back',
        nothing: null,
        yes: true,
        integer: 42,
        negative: -1.5,
        big_integer: "9007199254740993", // integers beyond 2^53 and exact decimals travel as text
        exact_decimal: "123456789012345678.90",
        date: "2027-04-12",
        instant: "2027-04-12T12:35:00",
        uuid: "00000000-0000-4000-8000-000000000001",
        bytes: "00ff10",
        empty_list: [],
        list: ["b", "a"],
        nested: { empty: {} },
      });
      expect((await t.data.call(t.users[0], read("nothing"), {})).result).toBeNull();
    });

    it("passes arguments unchanged", async () => {
      const args = {
        text: "'; drop table x; -- 中文 \\",
        list: [1, "a", null, true],
        nested: { deep: { deeper: [] } },
      };
      expect((await t.data.call(t.users[0], read("echo"), args)).result).toEqual(args);
    });
  });
}
