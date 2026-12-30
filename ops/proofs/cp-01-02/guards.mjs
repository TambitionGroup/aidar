// Checks that must hold before anything is created. Pure functions, unit tested.

/** The token must reach exactly one account, and its label must match the repository name. */
export function chooseAccount(accounts, repository) {
  const expected = repository.split("/").pop().toLowerCase();
  if (accounts.length !== 1) throw new Error(`token reaches ${accounts.length} accounts, expected exactly 1`);
  if (!accounts[0].name.toLowerCase().includes(expected)) {
    throw new Error("the account label does not match this repository; nothing was created");
  }
  return accounts[0];
}

/** An account that already runs other products is not the designated one. */
export function refuseForeignWorkers(scriptNames, prefix = "aidar") {
  const foreign = scriptNames.filter((n) => !n.startsWith(prefix));
  if (foreign.length) throw new Error(`${foreign.length} Worker(s) of other products in this account; nothing was created`);
}

/**
 * Workers Free rejects an upload that sets limits.cpu_ms. A rejection that names the free plan is
 * the evidence for Free. Any other outcome stops the run.
 */
export function planFromLimitProbe({ ok, errors }) {
  if (!ok && errors.some((e) => /free plan/i.test(e.message ?? ""))) return "FREE";
  return ok ? "NOT_FREE" : "UNKNOWN";
}

/** The project ID in Neon's refusal to a project-scoped key. A key that is not refused reaches too much. */
export function projectFromScopeRefusal(message) {
  const id = /project this key is scoped to; subject_project_id:"([a-z0-9-]+)"/.exec(message)?.[1];
  if (!id) throw new Error("the Neon key is not limited to one project; nothing was changed");
  return id;
}

/** Removes every known private value and anything that looks like an identifier or an address. */
export function redact(text, secrets = []) {
  let out = String(text);
  for (const s of secrets.filter((s) => s && s.length > 3)) out = out.replaceAll(s, "[redacted]");
  return out
    .replace(/postgres(ql)?:\/\/\S+/gi, "[redacted-url]")
    .replace(/[a-z0-9.-]+\.(workers\.dev|neon\.tech)/gi, "[redacted-host]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[redacted-email]")
    .replace(/\b[0-9a-f]{32}\b/gi, "[redacted-id]")
    .replace(/\b(?:[a-z]+-){2,3}[a-z]*\d[a-z0-9]{5,}\b/g, "[redacted-id]"); // Neon project, branch, endpoint, organization
}
