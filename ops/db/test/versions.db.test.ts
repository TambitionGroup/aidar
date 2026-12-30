import { expect, it } from "vitest";
import { connection, withClient } from "../src/connect.ts";
import { RECORDED_VERSIONS } from "../src/versions.ts";

it("the container is PostgreSQL 18 and offers the recorded extension versions", async () => {
  const found = await withClient(connection("postgres", "postgres"), async (client) => {
    const server = await client.query("select current_setting('server_version_num')::int / 10000 as major");
    const extensions = await client.query(
      "select name, default_version from pg_available_extensions where name = any ($1) order by name",
      [Object.keys(RECORDED_VERSIONS.extensions)],
    );
    return {
      major: server.rows[0].major,
      extensions: Object.fromEntries(extensions.rows.map((row) => [row.name, row.default_version])),
    };
  });
  expect(found).toEqual({ major: RECORDED_VERSIONS.serverMajor, extensions: RECORDED_VERSIONS.extensions });
});
