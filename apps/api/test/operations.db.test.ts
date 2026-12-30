// The functions that the Worker calls, against the migrated database.
import { useDatabase } from "@aidar/db/testing";
import { expect, it } from "vitest";
import { OPERATIONS } from "../src/operations.ts";

const suite = useDatabase("operations");

it.each(Object.values(OPERATIONS))("$name exists as the Worker calls it", async ({ name, mode, access }) => {
  const { rows } = await suite.admin.query(
    `select p.provolatile as volatility, p.prosecdef as definer, has_function_privilege('aidar_app', p.oid, 'execute') as callable,
            pg_get_function_arguments(p.oid) as arguments, pg_get_function_result(p.oid) as result
     from pg_proc p where p.oid = to_regprocedure($1)`,
    [`${name}(jsonb)`],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ callable: true, arguments: "p jsonb", result: "jsonb" });
  expect(rows[0].volatility).toBe(mode === "read" ? "s" : "v");
  // Only what makes or ends a credential runs without a context, and it lives apart from the api functions.
  expect(name.startsWith("api.")).toBe(access === "principal");
});

it("names every function that the application role may call without a context", async () => {
  const { rows } = await suite.admin.query(
    `select p.oid::regproc::text as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('access', 'api') and has_function_privilege('aidar_app', p.oid, 'execute')
       and pg_get_function_arguments(p.oid) = 'p jsonb' order by 1`,
  );
  expect(rows.map((row) => row.name)).toEqual(
    Object.values(OPERATIONS)
      .map((operation) => operation.name)
      .sort(),
  );
});
