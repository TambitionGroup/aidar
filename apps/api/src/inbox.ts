// The Inbox beyond one call of the database: a folder that is read at the provider inside the request, and a file that an AI
// client names and Aidar has never seen (API contract 05B, and 07, One named original). Metadata only.
import { namesHealth } from "@aidar/contracts";
import type { Principal } from "@aidar/data-access";
import { DriveError, openUploadDrive, sweepOne } from "@aidar/worker";
import { notBuilt } from "./caller.ts";
import type { App } from "./config.ts";
import type { UserCall } from "./handlers.ts";
import { type AboutFile, Refusal } from "./http.ts";
import { type ClaimAnswer, type FoundFile, type LookForFile, OPERATIONS, type Repeatable } from "./operations.ts";

/** Workers Free allows 50 outgoing requests for one invocation, and two of them go to the database. Twenty folders may lie
 *  between a file and the selected one, and twenty above that. Each account that shows the file asks the database once more. */
const READS = 45;

export async function checkInbox(call: UserCall) {
  const { app, person, repeatable } = call;
  if (app.drive === null) return notBuilt(app, { ...person, route: "rest:checkOnly" });
  const input = { ...repeatable, id: call.params.id as string };
  const { result } = await app.data.call(person, OPERATIONS.startCheck, input);
  if (result.outcome !== "lease") return result;
  const { job, since, known } = result;
  const report = await sweepOne(app.data, app.drive, job);
  const ended = report.complete ? "complete" : report.failed || report.stopped ? "failed" : "open";
  return (await app.data.call(person, OPERATIONS.finishCheck, { ...input, since, known, ended })).result;
}

/** Looks for a file in one account after the other. A file that is shared shows itself in more than one, and only one of them
 *  may hold it in a selected folder. Returns false when one of the accounts could not say whether it has the file. */
async function* lookForFile(
  app: App,
  ref: string,
  { connections }: LookForFile,
): AsyncGenerator<FoundFile, boolean, void> {
  let left = READS;
  let complete = true;
  for (const { connection_id, provider } of connections) {
    const chain: string[] = [];
    let found: FoundFile;
    try {
      // Only Google Drive tells one file of an account so far. Any other drive counts as not read.
      const reader = openUploadDrive(app.drive, { connection_id, provider });
      const spend = () => {
        if (left <= 0) throw new DriveError("unavailable");
        left -= 1;
      };
      spend();
      const { parent, mime_type: _, ...file } = await reader.readFile(ref);
      for (let next = parent; next !== null; ) {
        if (chain.includes(next)) throw new DriveError("unavailable");
        chain.push(next);
        spend();
        next = (await reader.readFolder(next)).parent;
      }
      const drive_ref = chain.at(-1);
      if (!drive_ref) continue;
      found = { connection_id, drive_ref, chain, file };
    } catch (error) {
      if (!(error instanceof DriveError)) throw error;
      const isElsewhere = chain.length === 0 && ["missing", "shortcut", "shared_drive"].includes(error.reason);
      if (!isElsewhere) complete = false;
      continue;
    }
    yield found;
    left -= 1;
  }
  return complete;
}

/** The answer of a claim, without what only the Worker needed. */
export async function claimIntake(
  app: App,
  client: Principal,
  input: { provider_ref?: string },
  repeatable: Repeatable,
): Promise<Exclude<ClaimAnswer, LookForFile | { outcome: "not_found" | "invalid" }>> {
  const claim = async (found?: FoundFile | null) =>
    (
      await app.data.call(client, OPERATIONS.claimIntake, {
        ...repeatable,
        input,
        ...(found !== undefined && { found }),
      })
    ).result;
  let result = await claim();
  let complete = true;
  if (result.outcome === "look") {
    const looking = lookForFile(app, input.provider_ref as string, result);
    let step = await looking.next();
    if (step.done) result = await claim(null);
    for (; !step.done; step = await looking.next()) {
      result = await claim(step.value);
      if (result.outcome !== "not_found") break;
    }
    if (step.done) complete = step.value;
  }
  if (result.outcome === "look") throw new Refusal("UNAVAILABLE");
  if (result.outcome === "not_found") {
    const about: AboutFile = result.incomplete || !complete ? { not_every_source_read: true } : {};
    throw new Refusal("NOT_FOUND", undefined, undefined, about);
  }
  if (result.outcome === "invalid") {
    const { issues, candidates } = result;
    throw new Refusal("INVALID", issues, undefined, candidates ? { candidates } : {});
  }
  return result;
}

/** The findings, counted from 0, whose title has a word about health. The database then asks a person. */
export const healthWords = (findings: { kind: string; document?: { title: string } }[]): number[] =>
  findings.flatMap(({ document }, place) => (document && namesHealth(document.title) ? [place] : []));
