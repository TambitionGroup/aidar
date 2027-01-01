// What a form holds while a person types in it. It is compared with the version that it was filled from, never with one
// that came later: otherwise a second "Save" would write old values over newer ones (note D24).
import { useState } from "react";

export type Values = Readonly<Record<string, string>>;
/** The fields that say one thing together. Without the first of them the others say nothing. */
export type Part = readonly [first: string, ...rest: string[]];

const isTyped = ([first, ...rest]: Part, form: Values, known: Values) => {
  const differs = (name: string) => (form[name] ?? "").trim() !== (known[name] ?? "");
  return differs(first) || ((form[first] ?? "").trim() !== "" && rest.some(differs));
};
/** What the person typed, over a newer version of everything else. */
const over = (parts: readonly Part[], form: Values, known: Values, newer: Values): Values => {
  const kept = parts.filter((part) => isTyped(part, form, known)).flatMap((part) => [...part]);
  return { ...newer, ...Object.fromEntries(kept.map((name) => [name, form[name] ?? ""])) };
};

export type Draft = {
  form: Values;
  put: (name: string) => (value: string) => void;
  /** Whether the person changed the part that begins with this field. */
  typed: (first: string) => boolean;
};
export function useDraft(version: number, now: Values, parts: readonly Part[]): Draft {
  const [filled, setFilled] = useState({ version, known: now, form: now });
  if (filled.version !== version) setFilled({ version, known: now, form: over(parts, filled.form, filled.known, now) });
  const { form, known } = filled;
  return {
    form,
    put: (name) => (value) => setFilled((last) => ({ ...last, form: { ...last.form, [name]: value } })),
    typed: (first) => parts.some((part) => part[0] === first && isTyped(part, form, known)),
  };
}
