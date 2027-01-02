// A word of the health vocabulary in the title or the place of an entry counts like the answer yes of the client (Data
// Design 08, Reading a calendar, rule 9, and Reading a task list). The client alone could say no to a dentist.
import { namesHealth } from "@aidar/contracts";

const words = (value: unknown) => typeof value === "string" && namesHealth(value);

/** The same report, in which each entry or task with such a word says yes, wherever it stands in the report. */
export function withHealthWords<Value>(value: Value): Value {
  if (Array.isArray(value)) return value.map(withHealthWords) as Value;
  if (value === null || typeof value !== "object") return value;
  const same = Object.fromEntries(Object.entries(value).map(([key, part]) => [key, withHealthWords(part)]));
  return (
    "about_health" in same && (words(same.title) || words(same.place)) ? { ...same, about_health: "yes" } : same
  ) as Value;
}
