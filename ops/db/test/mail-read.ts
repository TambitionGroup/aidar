// A reading of mail on request in each state that a person can see, for the suites of the phone and of the service. The
// states are computed from these columns when they are read, so the time is given: `now` is the clock of the reader.
import { randomUUID } from "node:crypto";
import type pg from "pg";

export type ReadingState =
  "asked" | "uncertain" | "not_begun" | "reading" | "not_finished" | "done" | "done_with_gaps" | "not_started";
type Options = {
  now: string;
  provider?: "google" | "microsoft";
  reason?: "refused" | "limited" | "unavailable"; // of not_started
  counts?: { read?: number; entries?: number; held?: number; more?: boolean }; // of a run that has reported
};
// Minutes from the press to now. An open request waits 15 minutes for its run, and a run has 30.
const SINCE = { asked: 2, uncertain: 2, not_begun: 20, reading: 3, not_finished: 45 } as const;

/**
 * Stores one request of the person in the state, over the person's mail connections at the provider, and returns its ID.
 * A state with a run needs a connected client of the workspace. Only one request for each provider can be open at a time
 * (asked, uncertain, not_begun, reading and not_finished), which is what the database enforces for everybody.
 */
export async function seedMailRead(
  admin: pg.ClientBase,
  { tenant, account }: { tenant: string; account: string },
  state: ReadingState,
  { now, provider = "microsoft", reason = "unavailable", counts = {} }: Options,
): Promise<string> {
  const before = (minutes: number) => new Date(Date.parse(now) - minutes * 60_000).toISOString();
  const { rows } = await admin.query<{ connection: string; folder: string }>(
    `select c.connection_id as connection, v.connection_id || '/' || v.folder_class as folder
     from source.connection c left join lateral source.read_folders(array[c.connection_id]) v on true
     where c.tenant_id = $1 and c.owner_account_id = $2 and c.kind = 'mail' and c.state = 'active' and c.provider = $3
     order by c.account_alias, v.folder_class`,
    [tenant, account, provider === "google" ? "gmail" : "outlook"],
  );
  const ended = state === "done" || state === "done_with_gaps";
  const claimed = ended || state === "reading" || state === "not_finished";
  const since = state in SINCE ? SINCE[state as keyof typeof SINCE] : 5;
  let client: string | null = null;
  if (claimed) {
    const grants = await admin.query<{ id: string }>(
      "select client_grant_id as id from access.client_grant where tenant_id = $1 and account_id = $2 order by 1 limit 1",
      [tenant, account],
    );
    if (!grants.rows[0]) throw new Error("A run needs a connected client: call grantClient or connectClient first");
    client = grants.rows[0].id;
  }

  const { read = 12, entries = 3, held = 1, more = false } = counts;
  const names = rows.flatMap(({ folder }) => folder ?? []);
  const folders = names.map((name, index) => {
    const missing = state === "done_with_gaps" && index === 0;
    const report = { outcome: missing ? "failed" : "completed", read: index === names.length - 1 ? read : 0 };
    return [
      name,
      {
        ...{ position: null, start_from: before(600), through: missing || !ended ? before(600) : before(since) },
        ...{ read: 0, complete: ended && !missing, ...(ended && report), more: ended && index === 0 && more },
      },
    ];
  });
  const marks = (count: number) => Array.from({ length: count }, (_, index) => index.toString(16).padStart(32, "0"));
  const read_request_id = randomUUID();
  const row: Record<string, unknown> = {
    ...{ tenant_id: tenant, read_request_id, account_id: account, provider },
    connection_ids: [...new Set(rows.map(({ connection }) => connection))],
    asked_at: before(since),
    start_state: state === "not_started" ? reason : state === "uncertain" ? "unknown" : "sent",
    start_reason: state === "not_started" ? "http_503" : state === "uncertain" ? "no_answer" : null,
    run_url: state === "not_started" || state === "uncertain" ? null : "https://claude.ai/code/session_sample",
    ...(claimed && {
      ...{ claimed_by: client, claimed_at: before(since - 1), lease_until: before(since - 31) },
      folders: JSON.stringify(Object.fromEntries(folders)),
    }),
    ...(ended && {
      ...{ closed_at: before(1), outcome: state === "done" ? "closed" : "closed_with_gaps" },
      counts: JSON.stringify({ entries: marks(entries), held: marks(held), again: [] }),
    }),
    ...(state === "not_started" && { closed_at: before(since), outcome: "not_started" }),
  };
  const columns = Object.keys(row);
  const values = columns.map((_, index) => `$${index + 1}`);
  await admin.query(`insert into source.read_request (${columns}) values (${values})`, Object.values(row));
  return read_request_id;
}
