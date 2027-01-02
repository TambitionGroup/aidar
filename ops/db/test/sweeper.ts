// What the scheduled handler does with one selected folder, call by call. For tests of the database only.
import { createHash } from "node:crypto";
import { idOf } from "./seed.ts";
import { callApi, type Suite } from "./suite.ts";

// biome-ignore lint/suspicious/noExplicitAny: internal answers without a published schema.
export type Any = any;
export type Lease = { job_id: string; kind: string; lease_secret: string };
/** What the provider says about an item that it is asked for. */
export type Places = Record<string, { path: string[] } | { failed: true }>;
export const verifier = (lease: Lease) => createHash("sha256").update(Buffer.from(lease.lease_secret, "hex")).digest();

export const file = (ref: string, revision: string, modified: string, name = `${ref}.pdf`) => ({
  ...{ ref, revision, name, modified_at: modified, size: 1024, digest: `digest-${revision}` },
});
/** A page of a folder. The path leads from the folder up to the root of the drive, which is called main. */
export const pageOf = (
  path: string[],
  {
    items = [],
    folders = [],
    cursor = null,
    next = null,
  }: Partial<Record<"items" | "folders", unknown[]>> & {
    cursor?: string | null;
    next?: string | null;
  } = {},
) => ({ folder: path[0], path: [...path, "main"], cursor, items, folders, next });

export const errorOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error: Any) => error.code ?? error.message,
  );

export function sweeper(db: Suite, tenant: () => string) {
  const claim = (now: string, limit = 50, client = db.app) =>
    callApi<Any>(
      client,
      ["job_service", db.seed.jobService, "service:claim_jobs"],
      "api.claim_jobs",
      { limit, lease_seconds: 120 },
      { now, mode: "write" },
    ).then((answer) => answer.jobs as Lease[]);
  const run = (lease: Lease, name: string, now: string, args: object = {}, client = db.app) =>
    callApi<Any>(client, ["job", verifier(lease), "job:drive_sweep"], `api.${name}`, args, { now, mode: "write" });
  const jobOf = async (binding: string) =>
    (await db.admin.query("select * from ops.job where object_id = $1", [idOf(tenant(), binding)])).rows[0];
  /** Leaves one root due and moves every other job away, so that a test claims exactly its own. */
  async function only(binding: string, now: string): Promise<Lease> {
    await db.admin.query(
      `update ops.job set state = 'queued', lease_verifier = null, lease_expires_at = null, attempt = 0,
         due_at = case when object_id = $1 then $2::timestamptz else 'infinity' end`,
      [idOf(tenant(), binding), now],
    );
    const leases = await claim(now);
    if (leases.length !== 1) throw new Error(`${leases.length} jobs instead of one`);
    return leases[0] as Lease;
  }
  /**
   * Stores a page and answers every question that follows from it. A question about an item that `places` does not name
   * finds nothing. registered counts the revisions of the whole call.
   */
  async function record(lease: Lease, now: string, page: object, places: Places = {}, client = db.app): Promise<Any> {
    let answer = await run(lease, "record_page", now, page, client);
    for (const { registered } = answer; answer.outcome === "ask"; )
      answer = { ...(await answers(lease, now, answer.ask, places, client)), registered };
    return answer;
  }
  const answers = (lease: Lease, now: string, ask: Any[], places: Places = {}, client = db.app) => {
    const answered = ask.map(({ ref, below }) => ({
      ...{ ref, ...(places[ref] ?? { gone: true }) },
      ...(!places[ref] && {
        below: below.map((inner: string) => ({ ref: inner, ...(places[inner] ?? { gone: true }) })),
      }),
    }));
    return run(lease, "record_answers", now, { answers: answered }, client);
  };
  /** Begins a sweep and stores the given pages. The last answer is returned. */
  async function read(binding: string, now: string, ...pages: object[]): Promise<Any> {
    const lease = await only(binding, now);
    let answer = await run(lease, "begin_sweep", now);
    for (const page of pages) answer = await record(lease, now, page);
    return answer;
  }
  return { claim, run, jobOf, only, read, record, answers };
}
