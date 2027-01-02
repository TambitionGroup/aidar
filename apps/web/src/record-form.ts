// The fields of a record that a person enters or corrects, one list for each kind (UX 14.1, 16.4). The pages that enter a
// record and the correction of a proposal draw the same form, with record-fields.tsx.
import type { Draft, Part, Settle, Values } from "./draft.ts";
import { dayOf, formatTime, instantOf } from "./format.ts";
import type { TextKey } from "./text.ts";
import type { FieldValue, ProposedField as Given } from "./types.ts";

export type Shape =
  | ("text" | "long" | "day" | "moment" | "number" | "year" | "money" | "yes" | "person" | "service" | "record")
  | ("case_part" | "type" | "signed" | "class" | "repeats" | "birthday" | "triggers" | "expiries");
export type Line = readonly [name: string, shape: Shape, needed?: "needed"];
const LOG: readonly Line[] = [
  ...([
    ["what", "text", "needed"],
    ["when", "moment"],
    ["person", "person"],
  ] as const),
  ...([
    ["service", "service"],
    ["note", "text"],
  ] as const),
];
const IN_CASE: readonly Line[] = [...LOG, ["case", "record"], ["case_part", "case_part"]];
/** As recordFields of the contract. apps/web/test/record-form.unit.test.ts compares the two. */
export const FORMS = {
  event: IN_CASE,
  decision: IN_CASE,
  review: IN_CASE,
  experience: IN_CASE,
  case: LOG,
  case_experience: [
    ...([
      ["case", "record", "needed"],
      ["procedure", "long"],
      ["lead_times", "long"],
      ["lessons", "long"],
    ] as const),
    ...([
      ["warnings", "long"],
      ["triggers", "triggers"],
      ["re_verify_on", "day"],
    ] as const),
  ],
  deadline: [
    ...([
      ["what", "text", "needed"],
      ["type", "type"],
      ["due", "day"],
      ["person", "person"],
    ] as const),
    ...([
      ["remind_on", "day"],
      ["amount", "money"],
      ["case", "record"],
      ["repeats", "repeats"],
    ] as const),
  ],
  expense: [
    ...([
      ["what", "text", "needed"],
      ["on", "day", "needed"],
      ["amount", "money", "needed"],
    ] as const),
    ...([
      ["tax", "number"],
      ["paid_by", "text"],
      ["service", "service"],
      ["case", "record"],
    ] as const),
  ],
  odometer: [["vehicle", "record", "needed"] as const, ["km", "number", "needed"], ["on", "day", "needed"]],
  points_balance: [
    ...([
      ["program", "text", "needed"],
      ["holder", "text"],
      ["balance", "number", "needed"],
    ] as const),
    ...([
      ["unit", "text", "needed"],
      ["as_of", "day", "needed"],
      ["tier", "text"],
    ] as const),
    ...([
      ["reference", "text"],
      ["expiries", "expiries"],
    ] as const),
  ],
  membership: [
    ...([
      ["issuer", "text", "needed"],
      ["program", "text", "needed"],
      ["holder", "text"],
    ] as const),
    ...([
      ["category", "text"],
      ["tier", "text"],
      ["fee", "money"],
      ["renews_on", "day"],
    ] as const),
    ...([
      ["expires_on", "day"],
      ["how_to_cancel", "text"],
      ["reference", "text"],
    ] as const),
  ],
  contact: [
    ...([
      ["name", "text", "needed"],
      ["relation", "text"],
      ["birthday", "birthday"],
    ] as const),
    ...([
      ["keep_in_touch", "yes"],
      ["telephone", "text"],
      ["mail", "text"],
    ] as const),
  ],
  contract: [
    ...([
      ["counterparty", "text", "needed"],
      ["what", "text"],
      ["starts_on", "day"],
      ["ends_on", "day"],
    ] as const),
    ...([
      ["rate", "money"],
      ["notice_period", "text"],
      ["signed", "signed"],
    ] as const),
  ],
  invoice: [
    ...([
      ["counterparty", "text", "needed"],
      ["number", "text"],
      ["issued_on", "day", "needed"],
    ] as const),
    ...([
      ["due_on", "day"],
      ["amount", "money", "needed"],
      ["tax", "number"],
      ["contract", "record"],
    ] as const),
  ],
  vehicle: [
    ...([
      ["make", "text", "needed"],
      ["model", "text", "needed"],
      ["year", "year"],
      ["tag", "text"],
    ] as const),
  ],
  trip_purpose: [["trip", "record", "needed"] as const, ["purpose", "text", "needed"], ["class", "class", "needed"]],
} as const satisfies Record<string, readonly Line[]>;
export type FormKind = keyof typeof FORMS;
export const hasForm = (kind: string): kind is FormKind => kind in FORMS;

const MORE: Partial<Record<Shape, readonly string[]>> = {
  ...{ moment: ["time"], money: ["currency"], repeats: ["unit", "from"], birthday: ["day", "year"] },
};
export const more = (name: string, rest: string) => `${name}.${rest}`;
const partOf = ([name, shape]: Line): Part => [name, ...(MORE[shape] ?? []).map((rest) => more(name, rest))];

export type Row = { words?: string; amount?: string; on: string };
export const rowsOf = (packed: string | undefined): Row[] => (packed ? JSON.parse(packed) : []);
const sameRow = (one: Row, other: Row) =>
  (["words", "amount", "on"] as const).every((name) => (one[name] ?? "").trim() === (other[name] ?? "").trim());
/** The lines of a newer version, without those that the person took away and with those that the person added. */
function mergeRows(form?: string, known?: string, newer?: string): string {
  const [mine, old, late] = [rowsOf(form), rowsOf(known), rowsOf(newer)];
  const without = (rows: Row[], others: Row[]) => rows.filter((row) => !others.some((other) => sameRow(row, other)));
  const gone = without(old, mine);
  return packed([...without(late, gone), ...without(without(mine, old), late)]);
}
export const packed = (rows: Row[]) => (rows.length > 0 ? JSON.stringify(rows) : "");

/** What the form holds for the value of a field. */
function held(name: string, shape: Shape, value: FieldValue | null, zone: string): Values {
  const first = (text: string) => ({ [name]: text });
  if (value === null) return shape === "repeats" ? { ...first(""), ...UNSAID(name) } : first("");
  if ("text" in value) return first(value.text);
  if ("word" in value) return first(value.word);
  if ("service" in value) return first(value.service);
  if ("on" in value) return first(value.on);
  if ("at" in value) return { ...first(dayOf(value.at, zone)), [more(name, "time")]: formatTime(value.at, zone, "en") };
  if ("amount" in value) return { ...first(value.amount), [more(name, "currency")]: value.currency ?? "" };
  if ("number" in value) return first(value.number);
  if ("yes" in value) return first(value.yes ? "yes" : "no");
  if ("record" in value) return first(value.record.id);
  if ("birthday" in value) {
    const { month, day, year } = value.birthday;
    return {
      ...first(`${month}`),
      [more(name, "day")]: `${day}`,
      [more(name, "year")]: year === null ? "" : `${year}`,
    };
  }
  if ("repeats" in value) {
    const { every, unit, from } = value.repeats;
    return { ...first(`${every}`), [more(name, "unit")]: unit, [more(name, "from")]: from };
  }
  return first(
    packed(
      value.rows.map(({ text, amount, on }) => ({
        ...(text && { words: text }),
        ...(amount && { amount }),
        on: on ?? "",
      })),
    ),
  );
}
const UNSAID = (name: string): Values => ({ [more(name, "unit")]: "month", [more(name, "from")]: "due" });

/** Of the number of an account, a card or a membership Aidar keeps no more characters than this (PUB-04). */
const KEPT = 3;
const NUMBER = /^-?\d{1,18}(\.\d{1,9})?$/;
/** What keeps a field from being sent, as a key and the field that it names. */
export type Problem = { key: TextKey; field: string };
type Read = { value: unknown } | { problem: TextKey };
function read(name: string, shape: Shape, form: Values, zone: string): Read {
  const get = (rest: string) => (form[more(name, rest)] ?? "").trim();
  const first = (form[name] ?? "").trim();
  if (!first) return { value: null };
  if (name === "reference" && first.length > KEPT) return { problem: "add_three" };
  switch (shape) {
    case "moment":
      return { value: get("time") ? instantOf(first, get("time"), zone) : first };
    case "number":
      return NUMBER.test(first) ? { value: first } : { problem: "pro_give_number" };
    case "year":
      return /^\d{4}$/.test(first) ? { value: Number(first) } : { problem: "pro_give_number" };
    case "money": {
      const currency = get("currency").toUpperCase();
      // A comma is a decimal sign for one person and groups thousands for another, so that nothing is guessed.
      if (!NUMBER.test(first) || !/^[A-Z]{3}$/.test(currency)) return { problem: "task_give_amount" };
      return { value: { amount: first, currency } };
    }
    case "yes":
      return { value: first === "yes" };
    case "birthday": {
      const [month, day, year] = [Number(first), Number(get("day")), get("year")];
      const real = new Date(Date.UTC(2000, month - 1, day));
      const fits = real.getUTCMonth() === month - 1 && real.getUTCDate() === day && day > 0;
      if (!fits || (year && !/^\d{4}$/.test(year))) return { problem: "pro_give_birthday" };
      return { value: { month, day, ...(year && { year: Number(year) }) } };
    }
    case "repeats":
      if (!/^[1-9]\d?$/.test(first)) return { problem: "task_give_every" };
      return { value: { every: Number(first), unit: get("unit"), from: get("from") } };
    case "triggers": {
      const rows = rowsOf(first).filter(({ words, on }) => words?.trim() || on);
      if (rows.some(({ words }) => !words?.trim())) return { problem: "pro_give" };
      return { value: rows.map(({ words, on }) => ({ words: words?.trim(), ...(on && { on }) })) };
    }
    case "expiries": {
      const rows = rowsOf(first).filter(({ amount, on }) => amount?.trim() || on);
      if (rows.some(({ amount, on }) => !NUMBER.test(amount?.trim() ?? "") || !on)) return { problem: "pro_give" };
      return { value: rows.map(({ amount, on }) => ({ amount: amount?.trim(), on })) };
    }
    default:
      return { value: first };
  }
}

/** What was typed as a page shows it. `named` has the titles behind the identifiers of a person and of a record. */
function seen(shape: Shape, value: unknown, named: (id: string) => string): FieldValue {
  const text = `${value}`;
  switch (shape) {
    case "day":
      return { on: text };
    case "moment":
      return text.length === 10 ? { on: text } : { at: text };
    case "number":
      return { number: text, unit: null };
    case "money":
      return value as { amount: string; currency: string };
    case "yes":
      return { yes: value === true };
    case "person":
    case "record":
      return { record: { kind: shape, id: text, title: { text: named(text) } } };
    case "service":
      return { service: text } as FieldValue;
    case "type":
    case "signed":
    case "class":
    case "case_part":
      return { word: text };
    case "repeats":
      return { repeats: value } as FieldValue;
    case "birthday": {
      const { month, day, year } = value as { month: number; day: number; year?: number };
      return { birthday: { month, day, year: year ?? null } };
    }
    case "triggers":
    case "expiries":
      return {
        rows: (value as { words?: string; amount?: string; on?: string }[]).map(({ words, amount, on }) => ({
          ...{ text: words ?? null, amount: amount ?? null, on: on ?? null },
        })),
      };
    default:
      return { text };
  }
}

/** The form of one kind: what it holds at first, which fields belong together, and what was typed as the contract has it. */
export function recordForm(kind: FormKind, given: readonly Given[], zone: string, only = false) {
  const named = new Map(given.map(({ field, value }) => [field, value]));
  const lines = (FORMS[kind] as readonly Line[]).filter(([name]) => !only || named.has(name));
  const lists = lines.filter(([, shape]) => shape === "triggers" || shape === "expiries").map(([name]) => name);
  const settle: Settle = (next, form, known, newer) => ({
    ...next,
    ...Object.fromEntries(lists.map((name) => [name, mergeRows(form[name], known[name], newer[name])])),
  });
  const now: Values = Object.assign(
    {},
    ...lines.map(([name, shape]) => held(name, shape, named.get(name) ?? null, zone)),
  );
  return {
    ...{ lines, settle, now },
    parts: lines.map(partOf),
    /** What a new record still lacks: a field that is needed, or the first one of a part whose others were filled. */
    lacks({ form }: Draft): Problem | null {
      const given = (name: string) => (form[name] ?? "").trim();
      for (const line of lines) {
        const [name, , needed] = line;
        if (given(name)) continue;
        if (needed) return { key: "pro_give", field: name };
        if (partOf(line).some((part) => given(part) !== (now[part] ?? ""))) return { key: "add_alone", field: name };
      }
      return null;
    },
    /** The fields that were typed, each as it will stand. One that is not complete yet is left out. */
    changes({ form, typed }: Draft, title: (id: string) => string): { field: string; value: FieldValue | null }[] {
      return lines.flatMap(([name, shape]) => {
        const found = typed(name) ? read(name, shape, form, zone) : null;
        if (!found || "problem" in found) return [];
        return [{ field: name, value: found.value === null ? null : seen(shape, found.value, title) }];
      });
    },
    typed({ form, typed }: Draft): { fields: Record<string, unknown> } | { problem: Problem } {
      const fields: Record<string, unknown> = {};
      for (const [name, shape, needed] of lines.filter(([name]) => typed(name))) {
        const found = read(name, shape, form, zone);
        if ("problem" in found) return { problem: { key: found.problem, field: name } };
        if (found.value === null && needed) return { problem: { key: "pro_give", field: name } };
        fields[name] = found.value;
      }
      return { fields };
    },
  };
}
