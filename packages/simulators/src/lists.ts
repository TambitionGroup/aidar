// The part of the slot operator that reports a whole list, a calendar or a task list: in parts, with the look-up of what
// Aidar holds and the list did not have (pack R2).
import type { Run } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
const MOST = 100;

/** What a simulated provider lists: nothing at all, or the entries, all of them or the first ones only. */
export type Listed<Item> = { state: "signed_out" | "down" } | { state: "complete" | "slow"; items: Item[] };
type Whole = {
  folder_class: "calendar" | "tasks";
  tool: "report_calendar" | "report_tasks";
  /** The field of a part that holds the entries, and the count that they add to. */
  items: "entries" | "tasks";
  count: "event_entry" | "open_item";
  provider: { list_ref: string; list_name: string };
  list: () => Listed<object>;
  /** Further fields of every part, and of the last one. */
  part: object;
  last: object;
  /** The fields that name one missing entry, and its look-up by its own reference. */
  names: string[];
  find: (missing: Any) => object | string;
};

export async function readWhole(
  run: Run,
  { binding, source_alias }: Any,
  local_time: string,
  Stop: new (why: string) => Error,
  { folder_class, tool, items, count, provider, list, part: further, last: ending, names, find }: Whole,
) {
  const common = { binding, policy: run.context.policy_digest, date: run.date, hour: run.hour };
  const failed = run.key("slot_coverage", { ...common, folder_class });
  // A list that an earlier start of this slot began is not continued. The next slot reads the whole list again.
  if ((await run.known(run.key(folder_class, { ...common, mode: "list", part: 1 }))) || (await run.known(failed)))
    return;

  const slot = { local_date: run.date, local_time };
  const read_started_at = run.setting.now();
  const listed = list();
  if (listed.state === "signed_out") throw new Stop("signed_out");
  const counts = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
  const folder = { source_alias, folder_class, outcome: "failed" as "completed" | "partial" | "failed", counts };
  run.report.folders.push(folder);
  if (!("items" in listed)) {
    const report = { mode: "range", start_position: null, end_position: null, read_started_at };
    const { code } = await run.write("report_coverage", {
      ...{ request_key: failed, source_alias, folder_class, trigger: { slot }, read_at: read_started_at },
      ...{ interval: null, report, counts, outcome: "failed" },
    } as { request_key: string });
    if (!["COMMITTED", "REPLAY"].includes(code)) run.problem(code);
    return;
  }

  const all = listed.items;
  const outcome = listed.state === "complete" ? "completed" : "partial";
  const named = { binding, list_ref: provider.list_ref, list_name: provider.list_name, slot };
  const parts = Math.max(1, Math.ceil(all.length / MOST));
  const send = async (mode: "list" | "check", part: number, report: object) => {
    const request_key = run.key(folder_class, { ...common, mode, part });
    const answer = await run.repeat(tool, { request_key, ...named, report: { mode, ...report } });
    if (["COMMITTED", "REPLAY"].includes(answer.code)) return answer.data;
    run.problem(answer.code);
    return null;
  };
  let answer: Any = null;
  for (let part = 1; part <= parts; part++) {
    const last = part === parts ? { total: all.length, outcome, ...ending } : null;
    const some = all.slice((part - 1) * MOST, part * MOST);
    answer = await send("list", part, { ...further, read_started_at, part, [items]: some, last });
    if (!answer) return;
    counts[count] += some.length - answer.held.length;
  }
  folder.outcome = outcome;
  const missing = answer.missing?.[items] ?? [];
  if (missing.length === 0) return;
  const answers = missing.map((one: Any) => {
    const found = find(one);
    if (found === "signed_out") throw new Stop("signed_out");
    return { ...Object.fromEntries(names.map((name) => [name, one[name]])), found };
  });
  await send("check", 1, { read_started_at, answers });
}
