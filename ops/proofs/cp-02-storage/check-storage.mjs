// Reads which branches the Neon test project has and how much storage it uses. Only GET calls: it creates, changes and
// deletes nothing, and it opens no database. The logs of a public repository are public, so no ID or host is printed.
import { projectFromScopeRefusal, redact } from "../cp-01-02/guards.mjs";

const key = process.env.NEON_KEY;
const hidden = [key].filter(Boolean);
const mib = (n) => (n == null ? "not stated" : `${(n / 1048576).toFixed(1)} MiB`);

async function get(path) {
  const r = await fetch(`https://console.neon.tech/api/v2${path}`, {
    headers: { authorization: `Bearer ${key}`, accept: "application/json" },
  });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Neon ${r.status}: ${answer.message ?? ""}`);
  return answer;
}

async function main() {
  const refusal = await get("/projects?limit=100").then(
    () => "",
    (e) => e.message,
  );
  const id = projectFromScopeRefusal(refusal);
  hidden.push(id);
  console.log(`::add-mask::${id}`);
  const { project } = await get(`/projects/${id}`);
  if (project.name !== "aidar-test") throw new Error("the key is scoped to another project");
  const { branches } = await get(`/projects/${id}/branches?limit=100`);
  console.log(`checked at ${new Date().toISOString()}`);
  console.log(`storage of the project: ${mib(project.synthetic_storage_size)}`);
  console.log(`limit of one branch: ${mib(project.branch_logical_size_limit_bytes)}`);
  console.log(`data written in the period: ${mib(project.written_data_bytes)}`);
  console.log(`period: ${project.consumption_period_start} to ${project.consumption_period_end}`);
  console.log(`history kept: ${project.history_retention_seconds} s`);
  console.log(`branches: ${branches.length}`);
  for (const b of branches)
    console.log(
      `branch ${b.name} | ${b.default ? "default" : b.parent_id ? "child" : "root"} | ${b.current_state} | size ${mib(b.logical_size)} | created ${b.created_at} | expires ${b.expires_at ?? "never"}`,
    );
}

main().catch((e) => {
  console.log(`FAILED ${redact(e.message, hidden)}`);
  process.exitCode = 1;
});
