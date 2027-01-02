// Every value that a function of the database writes into a run, an exception, a receipt or an audit row has a word for the
// person who opens Activity (API 05A, GET /activity). The functions are read and not run, so a rare one counts as well.
import { CloseRunInput, HELD_REASONS, MARKED_KINDS, MESSAGES, ReportCoverageInput } from "@aidar/contracts";
import { useDatabase } from "@aidar/db/testing";
import { beforeAll, describe, expect, it } from "vitest";

const db = useDatabase("words");
type Code = { name: string; source: string };
let functions: Code[] = [];
beforeAll(async () => {
  const { rows } = await db.admin.query<Code>(
    `select p.oid::regproc::text as name, p.prosrc as source from pg_proc p
     where p.pronamespace::regnamespace::text in ('access', 'api', 'health', 'knowledge', 'life', 'ops', 'report', 'source')`,
  );
  // An operation that is named once at the top of its function stands at each place where it is used.
  functions = rows.map(({ name, source }) => {
    const plain = source.replace(/--[^\n]*/g, "");
    const operation = /c_operation constant text := ('\w+')/.exec(plain)?.[1];
    return { name, source: operation ? plain.replaceAll("c_operation", operation) : plain };
  });
});

/** The parts between the commas of one level, up to the end of the brackets or to the word that ends the list. */
function parts(source: string, from: number, ends = /^\)/): string[] {
  const found = [""];
  for (let i = from, depth = 0, quoted = false; i < source.length; i++) {
    const char = source[i] as string;
    if (char === "'") quoted = !quoted;
    if (!quoted && depth === 0 && ends.test(source.slice(i, i + 6))) break;
    if (!quoted && "([".includes(char)) depth++;
    if (!quoted && ")]".includes(char)) depth--;
    if (!quoted && depth === 0 && char === ",") found.push("");
    else found[found.length - 1] += char;
  }
  return found.map((part) => part.trim().replace(/\s+/g, " "));
}
type Call = { in: string; args: string[] };
const callsOf = (name: string): Call[] =>
  functions.flatMap(({ name: of, source }) =>
    [...source.matchAll(new RegExp(`(?<![\\w.])${name.replace(".", "\\.")}\\(`, "g"))].map((match) => ({
      in: of,
      args: parts(source, match.index + match[0].length),
    })),
  );
/** What each insert into a table gives for one of its columns. */
const inserted = (table: string, column: string): Call[] =>
  functions.flatMap(({ name, source }) =>
    [...source.matchAll(new RegExp(`insert into ${table.replace(".", "\\.")}(?: as \\w+)? \\(`, "g"))].flatMap(
      (match) => {
        const from = match.index + match[0].length;
        const at = parts(source, from).indexOf(column);
        const list = /\)\s*(values \(|select )/g;
        list.lastIndex = from;
        const start = list.exec(source);
        if (at < 0 || !start) return [];
        const given = parts(source, list.lastIndex, start[1] === "select " ? /^\s(from|where)\b/ : undefined)[at];
        return [{ in: name, args: [given ?? "null"] }];
      },
    ),
  );

const counts = Object.keys(ReportCoverageInput.shape.counts.shape);
/** What an expression can give that is not one plain text. A new expression fails until it stands here or gives plain texts. */
const KNOWN: Record<string, readonly string[]> = {
  "v_outcome || '_read'": ["failed_read", "held_read", "partial_read"],
  "v.folder_class": ["inbox", "sent", "junk", "drafts", "archive", "other", "calendar"],
  "new.kind": ["drive_sweep", "rebuild"],
  "p_kind || '_reused'": ["code_reused", "refresh_reused"],
  "api.close_run: v_kind": CloseRunInput.shape.run.shape.kind.options,
  "life.ask_person: v_kind": ["event", "message"],
  "life.record_mark: v_reason": ["owner_needed", "no_health_right"],
  "api.set_health_marker: v_kind": MARKED_KINDS,
  "life.clear_records: w ->> 'kind'": MARKED_KINDS,
  "life.keep_marked: v_kind": MARKED_KINDS,
  "life.kind_word(p_kind)": MARKED_KINDS,
  "life.kind_word(c_kind)": MARKED_KINDS,
  "life.link_statement: c_word": MARKED_KINDS,
  "life.refuse_record_change: c_word": MARKED_KINDS,
  "life.refuse_event_change: v_word": MARKED_KINDS,
  "'review.' || v_reason": ["review.owner_needed", "review.no_health_right"],
  "coalesce(v_reason, 'urgent_mark')": ["muted_sender", "urgent_mark"],
};
/** The texts that an expression can give: a plain one, those of a case, or those that are known. Null for a parameter. */
function valuesOf(expression: string, name: string): readonly string[] | null {
  const known = KNOWN[expression] ?? KNOWN[`${name}: ${expression}`];
  if (known) return known;
  const text = /^'([^']*)'$/.exec(expression)?.[1];
  if (text !== undefined) return [text];
  if (expression === "null") return [];
  const answers = [...expression.matchAll(/\b(?:then|else) ('[^']*'|[\w.]+)/g)].map((match) => match[1] as string);
  if (!/^case\b/.test(expression) || answers.length === 0) return null;
  return answers.flatMap((answer) => valuesOf(answer, name) ?? [`?${answer}`]);
}
const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
function missing(prefix: string, calls: Call[], at = 0): string[] {
  const without: string[] = [];
  expect(calls.length).toBeGreaterThan(0);
  for (const { in: name, args } of calls) {
    const values = valuesOf(args[at] ?? "null", name);
    // A function that hands on its own parameter is checked where it is called.
    if (!values && !/^(p_\w+|a\.\w+)$/.test(args[at] ?? "")) without.push(`${name}: ${args[at]}`);
    for (const value of values ?? [])
      for (const texts of Object.values(MESSAGES))
        if (!Object.hasOwn(texts, `${prefix}.${snake(value)}`)) without.push(`${name}: ${prefix}.${snake(value)}`);
  }
  return [...new Set(without)];
}

describe("there is a word for", () => {
  it("every kind and area of a run, and every figure", () => {
    expect(missing("run_kind", inserted("ops.run", "kind"))).toEqual([]);
    expect(missing("domain", inserted("ops.run", "domain"))).toEqual([]);
    // The reports of a day count themselves, and a sweep counts what it saw. An inherited run has the figures of Data Design 14.
    const swept = [
      ...functions
        .map(({ source }) => source)
        .join("\n")
        .matchAll(/update ops\.run[^;]*coverage = ([^;]*?) where/g),
    ]
      .flatMap((match) => [...(match[1] as string).matchAll(/'([a-z_]+)', coalesce\(\(r\.coverage/g)])
      .map((match) => match[1] as string);
    expect(new Set(swept)).toEqual(new Set(["pages", "seen", "registered", "held"]));
    const inherited = ["inbox_items", "files_processed", "open_items_changed", "exceptions"];
    for (const stage of [...counts, "reports", ...swept.filter((one) => one !== "pages"), ...inherited])
      for (const texts of Object.values(MESSAGES)) expect(texts).toHaveProperty([`stage.${stage}`]);
  });

  it("every kind of an exception, its object, its reason, its next step and its end", () => {
    expect(missing("exception", inserted("ops.exception", "kind"))).toEqual([]);
    expect(missing("object", inserted("ops.exception", "object_kind"))).toEqual([]);
    expect(missing("reason", inserted("ops.exception", "reason"))).toEqual([]);
    expect(missing("object", callsOf("ops.refuse_write"))).toEqual([]);
    expect(missing("reason", callsOf("ops.refuse_write"), 2)).toEqual([]);
    const ends = functions.flatMap(({ name, source }) =>
      [...source.matchAll(/closed_reason = ('\w+')/g)].map((match) => ({ in: name, args: [match[1] as string] })),
    );
    expect(missing("reason", ends)).toEqual([]);
    const steps = inserted("ops.exception", "next_action").filter(
      ({ args }) => !/^'review\.' \|\| p_reason$/.test(args[0] ?? ""),
    );
    for (const { in: name, args } of steps)
      for (const step of valuesOf(args[0] ?? "", name) ?? [`?${args[0]}`])
        for (const texts of Object.values(MESSAGES))
          expect(texts).toHaveProperty([step.includes(".") ? step : `next.${step}`]);
    for (const reason of [...HELD_REASONS, "conflict_key"])
      for (const texts of Object.values(MESSAGES))
        for (const prefix of ["reason", "review"]) expect(texts).toHaveProperty([`${prefix}.${reason}`]);
  });

  it("every operation of a receipt", () => {
    const kept = [...callsOf("ops.keep_receipt"), ...callsOf("access.keep_receipt"), ...callsOf("ops.keep_rule")];
    expect(
      missing(
        "operation",
        kept.filter(({ args }) => args[0] !== "p ->> 'operation'"),
      ),
    ).toEqual([]);
  });

  it("every action of an audit row, its object, its outcome, and the reason of a refusal", () => {
    const noted = callsOf("ops.audit").filter(({ args }) => args[0] !== "p ->> 'operation'");
    const refused = callsOf("ops.not_changeable");
    const rows = (column: string) => inserted("ops.audit_event", column);
    expect(
      missing("audit", [
        ...noted,
        ...refused,
        ...callsOf("ops.refuse_write"),
        ...callsOf("ops.write_rule"),
        ...rows("action"),
      ]),
    ).toEqual([]);
    expect(
      missing(
        "audit",
        callsOf("access.audit_token").filter(({ args }) => args[1] !== "'token_issued'"),
        1,
      ),
    ).toEqual([]);
    const plain = ({ args }: Call) => args[1] !== "c_name" && !args[1]?.startsWith("(select relname");
    expect(missing("object", [...noted, ...refused].filter(plain), 1)).toEqual([]);
    expect(
      missing(
        "object",
        rows("object_kind").filter(({ in: name }) => name !== "api.record_denial"),
      ),
    ).toEqual([]);
    expect(
      missing(
        "outcome_of",
        [...noted, ...rows("outcome").map(({ in: of, args }) => ({ in: of, args: ["", "", "", ...args] }))],
        3,
      ),
    ).toEqual([]);
    expect(
      missing(
        "reason",
        noted.filter(({ args }) => args[3] === "'denied'"),
        4,
      ),
    ).toEqual([]);
    expect(missing("reason", callsOf("access.end_client_grant"), 3)).toEqual([]);
    for (const reason of ["forbidden", "code", "refresh", "not_changeable"])
      for (const texts of Object.values(MESSAGES)) expect(texts).toHaveProperty([`reason.${reason}`]);
  });
});
