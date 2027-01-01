// A simulated author of the Morning Brief that follows the pack R3, with public pages that a test fills. It sorts records
// and writes short texts from their titles. It has no model and is not evidence about a real AI client.
import { type Desk, guarded, type Report, Run, Stop } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
/** What a public page shows, or why it gives nothing. */
export type Page = { value: string; unit: string; published_at: string } | "nothing_published" | "not_readable";
export type AuthorDesk = Desk & { pages: Record<string, Page> };
export type BriefReport = Report & { receipt: Any; edition: Any };

const SECTIONS = Array.from({ length: 12 }, (_, i) => `MB-${String(i + 1).padStart(2, "0")}`);
const DAY = 86_400_000;
const nothing = { state: "nothing" };
/** Where a general record is told. The first line that fits counts. */
const PLACE: [string, (row: Any) => boolean][] = [
  ["MB-11", (row) => row.record.kind === "proposal"],
  ["MB-05", (row) => ["claim", "exception"].includes(row.record.kind)],
  ["MB-03", (row) => row.starts_at !== null],
  ["MB-02", (row) => row.buckets.includes("overdue") || row.buckets.includes("due_today")],
  ["MB-10", () => true],
];
const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

/** Operator R3: one edition of today, read back and closed. */
export async function runBrief(desk: AuthorDesk): Promise<BriefReport> {
  const run = new Run("R3", desk);
  const made: { receipt: Any; edition: Any } = { receipt: null, edition: null };
  const report = await guarded(run, async () => {
    await run.start();
    const { brief, scopes, subjects } = run.context;
    if (!brief) throw new Stop("writer_role");
    if (brief.state !== "open") throw new Stop(brief.state);
    const date = brief.local_date;
    const rows = new Map<string, Any>();
    const gather = async (filter: object) => {
      let cursor: string | undefined;
      do {
        const answer = await run.ask("search_records", { filter: { kind: "records", ...filter }, cursor });
        if (answer.code !== "OK") throw new Stop(answer.code);
        for (const row of answer.data.rows) rows.set(`${row.record.kind}/${row.record.id}`, row);
        cursor = answer.next_cursor;
      } while (cursor);
    };
    const may = (person: string) => scopes.includes("aidar.health.write") && subjects.includes(person);
    const compose = async () => {
      rows.clear();
      await gather({ to: plusDays(date, 30) });
      await gather({ changed_since: new Date(Date.parse(brief.due_at) - DAY).toISOString() });
      const all = [...rows.values()];
      const part = (found: Any[]) => {
        if (found.length === 0) return nothing;
        const items = found.slice(0, 50).map(({ title, record }) => ({
          ...{ text: title.text ?? title.key, mark: "observed", records: [record] },
        }));
        return { state: "written", text: null, records: [], items };
      };
      const general = all.filter((row) => row.people.length === 0);
      const placed = Map.groupBy(general, (row) => PLACE.find(([, fits]) => fits(row))?.[0]);
      const people = [...new Set(all.flatMap((row) => row.people))].filter(may);
      const about = (person: string) => all.filter((row) => row.people.length === 1 && row.people[0] === person);
      const first = placed.get("MB-02")?.[0];
      return {
        ...{ request_key: run.key("brief", { scope: "personal", date, edition: "original" }), local_date: date },
        ...{ scope: "personal", edition: "original", cutoff: brief.cutoff, coverage: [] },
        lead: first ? { text: `First: ${first.title.text ?? first.title.key}`, records: [first.record] } : null,
        sections: SECTIONS.map((code) => ({
          code,
          // Nobody reads GitHub for this author, and it says so.
          general: code === "MB-06" ? { state: "gap", reason: "GitHub was not read" } : part(placed.get(code) ?? []),
          health: code === "MB-10" ? people.map((person) => ({ person, part: part(about(person)) })) : [],
        })),
        monitors: brief.monitors.map(({ monitor_id, items }: Any) => ({
          monitor_id,
          readings: items.map((item: Any) => reading(item, desk.pages[item.source_address], desk.now())),
        })),
      };
    };
    let edition = await compose();
    let answer = await run.write("publish_brief", edition);
    // A record was withdrawn or marked since it was read. Nothing is stored, so the corrected edition has the same key.
    if (answer.code === "INVALID") {
      run.problem("INVALID");
      edition = await compose();
      answer = await run.write("publish_brief", edition);
    }
    if (!["COMMITTED", "REPLAY"].includes(answer.code)) {
      run.problem(answer.code);
      return;
    }
    made.receipt = answer.data;
    const { data } = await run.ask(answer.readback.tool, answer.readback.arguments);
    made.edition = data.brief;
    const masked = new Set<string>((answer.masked ?? []).map((path: Any) => path.join("/")));
    const exact =
      data.state === "published" && edition.sections.every((sent, i) => same(sent, data.brief.sections[i], i, masked));
    if (!exact) run.problem("READBACK");
    await run.close("morning_brief", "06:00", "original", { verified_at: exact ? desk.now() : null });
  });
  return Object.assign(report, made);
}

function reading(item: Any, page: Page = "not_readable", observed_at: string) {
  const at = { item: item.item, observed_at };
  if (typeof page === "string") return { ...at, value: null, missing_reason: page };
  return { ...at, ...page, source_address: item.source_address, verified: page.unit === item.unit };
}
/** Compares the words, the marks and the records of a section that was sent with what Aidar holds. A text in which Aidar
 *  masked a number differs, and that is no error. */
function same(sent: Any, held: Any, at: number, masked: Set<string>): boolean {
  const place = (i: number) => `sections/${at}/${i === 0 ? "general" : `health/${i - 1}/part`}`;
  const unless = (path: string, text: string | undefined) => (masked.has(path) ? "masked" : (text ?? null));
  const words = (part: Any, i: number) => [
    ...[part.state, unless(`${place(i)}/text`, part.text), unless(`${place(i)}/reason`, part.reason)],
    (part.items ?? []).map((item: Any, n: number) => [
      ...[
        unless(`${place(i)}/items/${n}/text`, item.text),
        item.mark,
        item.records.map(({ kind, id, version }: Any) => [kind, id, version]),
      ],
    ]),
  ];
  const parts = [sent.general, ...sent.health.map((one: Any) => one.part)];
  return sent.code === held.code && JSON.stringify(parts.map(words)) === JSON.stringify(held.parts.map(words));
}
