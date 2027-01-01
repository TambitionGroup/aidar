// What a form holds while a person types in it. It is compared with the version that it was filled from, never with one
// that came later: otherwise a second "Save" would write old values over newer ones (note D24).
import { useState } from "react";

export type Values = Readonly<Record<string, string>>;
/** The fields that say one thing together. Without the first of them the others say nothing. */
export type Part = readonly [first: string, ...rest: string[]];

const at = (form: Values, name: string) => (form[name] ?? "").trim();
const isTyped = ([first, ...rest]: Part, form: Values, known: Values) => {
  const differs = (name: string) => at(form, name) !== (known[name] ?? "");
  return differs(first) || (at(form, first) !== "" && rest.some(differs));
};

/**
 * A newer version under a form. Each field that the person typed stays, and every other one takes the newer value, also
 * beside a typed field of the same part. Where there was no value before, what stood beside the typed one was seen with it.
 * `clash` names the parts that were typed here and changed elsewhere.
 */
export function over(parts: readonly Part[], form: Values, known: Values, newer: Values) {
  const next: Record<string, string> = { ...newer };
  const clash: string[] = [];
  for (const part of parts) {
    if (!isTyped(part, form, known)) continue;
    const fresh = !known[part[0]];
    for (const name of part)
      if (at(form, name) !== (known[name] ?? "") || (fresh && at(form, name))) next[name] = form[name] ?? "";
    const differ = (one: Values, other: Values) => part.some((name) => at(one, name) !== at(other, name));
    if (differ(newer, known) && differ(newer, next)) clash.push(part[0]);
  }
  return { form: next as Values, clash };
}

export type Draft = {
  form: Values;
  put: (name: string) => (value: string) => void;
  /** Whether the person changed the part that begins with this field. */
  typed: (first: string) => boolean;
  /** The parts that the person typed while they changed elsewhere, by their first field. */
  clash: readonly string[];
};
/** `settle` has the last word on a newer version, for fields that stand in a relation of their own. */
export type Settle = (next: Values, form: Values, known: Values, newer: Values) => Values;
export function useDraft(version: number, now: Values, parts: readonly Part[], settle?: Settle): Draft {
  const [filled, setFilled] = useState({ version, known: now, form: now, clash: [] as readonly string[] });
  if (filled.version !== version) {
    const { form, clash } = over(parts, filled.form, filled.known, now);
    const next = settle ? settle(form, filled.form, filled.known, now) : form;
    setFilled({ version, known: now, form: next, clash });
  }
  const { form, known, clash } = filled;
  return {
    ...{ form, clash },
    put: (name) => (value) => setFilled((last) => ({ ...last, form: { ...last.form, [name]: value } })),
    typed: (first) => parts.some((part) => part[0] === first && isTyped(part, form, known)),
  };
}

/** A form for something new. What was typed stays while another kind, with other fields, is chosen. */
export function useEntry(now: Values, parts: readonly Part[]): Draft {
  const [own, setOwn] = useState<Values>({});
  const form = { ...now, ...own };
  return {
    ...{ form, clash: [] },
    put: (name) => (value) => setOwn((last) => ({ ...last, [name]: value })),
    typed: (first) => parts.some((part) => part[0] === first && isTyped(part, form, now)),
  };
}
