// The functions that the Worker calls, against the migrated database.
import { TOOLS } from "@aidar/contracts";
import { useDatabase } from "@aidar/db/testing";
import { JOB_OPERATIONS } from "@aidar/worker";
import { expect, it } from "vitest";
import { TOOL_CALLS } from "../src/mcp.ts";
import { OPERATIONS } from "../src/operations.ts";

const ALL = [...Object.values(OPERATIONS), ...Object.values(JOB_OPERATIONS)];
const suite = useDatabase("operations");

it.each(ALL)("$name exists as the Worker calls it", async ({ name, mode, access, takesList }) => {
  const { rows } = await suite.admin.query(
    `select p.provolatile as volatility, p.prosecdef as definer, has_function_privilege('aidar_app', p.oid, 'execute') as callable,
            pg_get_function_arguments(p.oid) as arguments, pg_get_function_result(p.oid) as result
     from pg_proc p where p.oid = to_regprocedure($1)`,
    [`${name}(${takesList ? "jsonb, bytea[]" : "jsonb"})`],
  );
  expect(rows).toHaveLength(1);
  const list = takesList ? ", p_allowed bytea[] DEFAULT NULL::bytea[]" : "";
  expect(rows[0]).toMatchObject({ callable: true, arguments: `p jsonb${list}`, result: "jsonb" });
  expect(rows[0].volatility).toBe(mode === "read" ? "s" : "v");
  // Only what makes or ends a credential runs without a context, and it lives apart from the api functions.
  expect(name.startsWith("api.")).toBe(access === "principal");
});

it("names every function that the application role may call without a context", async () => {
  const { rows } = await suite.admin.query(
    `select p.oid::regproc::text as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('access', 'api') and has_function_privilege('aidar_app', p.oid, 'execute')
       and pg_get_function_arguments(p.oid) like 'p jsonb%' order by p.oid::regproc::text collate "C"`,
  );
  expect(rows.map((row) => row.name)).toEqual(ALL.map((operation) => operation.name).sort());
});

it("knows every tool of the contract with the same scope, and says which are ready", async () => {
  const { rows } = await suite.admin.query("select * from access.tools()");
  for (const { name, scopes, kind } of TOOLS) {
    const ready = Object.hasOwn(TOOL_CALLS, name);
    expect(rows.filter((row) => row.tool === name)).toEqual(
      scopes.map((scope) => ({ tool: name, scope, writes: kind === "write", ready })),
    );
  }
  const ready = new Set(rows.filter((row) => row.ready).map((row) => row.tool));
  expect([...ready].sort()).toEqual(Object.keys(TOOL_CALLS).sort());
});
