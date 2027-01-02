// Capability probe only. It holds no application feature, schema or personal data.
// Every request without the per-run key gets the same 404 and never reaches the database.
import { neon } from "@neondatabase/serverless";

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function sign(key, text) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env) {
    const given = request.headers.get("x-probe-key");
    if (!env.PROBE_KEY || given !== env.PROBE_KEY) return json({ error: "not_found" }, 404);

    const path = new URL(request.url).pathname;
    if (path === "/plain") {
      return json({ ok: true, mac: await sign(env.PROBE_KEY, "synthetic") });
    }
    if (path === "/db" && env.DATABASE_URL) {
      // One round trip, one transaction, context set inside it: the shape Data Design section 05 uses.
      const sql = neon(env.DATABASE_URL);
      const [, rows] = await sql.transaction([
        sql`select set_config('cp02.tenant', 'synthetic', true)`,
        sql`select current_setting('cp02.tenant', true) as tenant,
                   (select rolbypassrls from pg_roles where rolname = current_user) as bypassrls,
                   (select count(*)::int from pg_auth_members m join pg_roles g on g.oid = m.roleid
                     join pg_roles u on u.oid = m.member
                     where u.rolname = current_user and g.rolname = 'neon_superuser') as superuser_memberships`,
      ]);
      const [after] = await sql`select nullif(current_setting('cp02.tenant', true), '') as tenant`;
      return json({ ok: true, inside: rows[0], contextAfterTransaction: after.tenant });
    }
    return json({ error: "not_found" }, 404);
  },
};
