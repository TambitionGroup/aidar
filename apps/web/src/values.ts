// The values of a field and of a calendar entry in words (UX 16.4, 16.5). A value is never left out: what this page cannot
// name is said to be there, because the person decides on it.
import { dayOf, formatDate, formatDay, formatMoney, formatShort, formatTime } from "./format.ts";
import { useApp } from "./parts.tsx";
import { type TextKey, UI } from "./text.ts";
import type { FieldValue, Times } from "./types.ts";

const isKey = (key: string): key is TextKey => key in UI.en;
/** The fields whose words have a list of their own */
const WORDS: Readonly<Record<string, string>> = {
  ...{ type: "date_type_", case_part: "part_", signed: "signed_", class: "class_", scope: "scope_" },
  ...{ priority: "priority_", result: "result_", what: "what_" },
};
/** A state is the one of an event, an open item, a case or a record that a person entered, whichever knows the word. */
const STATES = ["state_", "task_", "case_s_", "rec_a_"];

export function useValues() {
  const { text, place } = useApp();
  const { t } = text;
  const day = (value: string, zone = place.zone): string =>
    formatDate(value, zone, place.locale, dayOf(value, zone).slice(0, 4) !== place.today.slice(0, 4));
  const known = (key: string): string | null => (isKey(key) ? t(key) : null);

  function word(field: string, value: string): string {
    const lists = field === "state" ? STATES : [WORDS[field] ?? "state_"];
    return lists.map((list) => known(`${list}${value}`)).find((found) => found !== null) ?? t("pro_unnameable");
  }
  function birthday({ month, day: date, year }: { month: number; day: number; year: number | null }): string {
    const two = (number: number) => `${number}`.padStart(2, "0");
    const name = formatShort(`2000-${two(month)}-${two(date)}`, place.locale);
    return year === null ? name : t("day_of_year", { day: name, year: `${year}` });
  }
  function value(field: string, given: FieldValue): string {
    if ("text" in given) return field === "zone" ? zone(given.text) : given.text;
    if ("word" in given) return word(field, given.word);
    if ("service" in given) return text.service(given.service);
    if ("on" in given) return day(given.on);
    if ("at" in given) return `${day(given.at)} ${formatTime(given.at, place.zone, place.locale)}`;
    if ("birthday" in given) return birthday(given.birthday);
    if ("amount" in given) return [formatMoney(given.amount), given.currency].filter(Boolean).join(" ");
    if ("number" in given) return [formatMoney(given.number), given.unit].filter(Boolean).join(" ");
    if ("yes" in given) return t(given.yes ? "pro_yes" : "pro_no");
    if ("repeats" in given) {
      const { every, unit, from } = given.repeats;
      const often = every === 1 ? t(`every_one_${unit}`) : t(`every_${unit}`, { every });
      return `${often}, ${t("task_from").toLocaleLowerCase()}: ${t(`from_${from}`).toLocaleLowerCase()}`;
    }
    if ("record" in given) return text.title(given.record.title);
    return given.rows
      .map(({ text: words, amount, on }) => [words, amount && formatMoney(amount), on && day(on)].filter(Boolean))
      .map((parts) => parts.join(", "))
      .join("; ");
  }

  /** The place that gives a zone its name. The days and times of an entry are those of its own zone. */
  const zone = (name: string): string => t("zone_of", { place: (name.split("/").at(-1) ?? name).replaceAll("_", " ") });
  const zoneOf = (times: Times): string => times.zone ?? place.zone;
  function dayOfTimes(times: Times): string {
    const own = zoneOf(times);
    if (!times.start) return t("task_no_date");
    const last = times.end && dayOf(times.end, own) !== dayOf(times.start, own) ? times.end : null;
    return last ? t("time_to", { from: day(times.start, own), to: day(last, own) }) : day(times.start, own);
  }
  function timeOfTimes(times: Times, withZone = zoneOf(times) !== place.zone): string {
    const own = zoneOf(times);
    if (!times.start || times.start.length === 10) return t("whole_day");
    const from = formatTime(times.start, own, place.locale);
    const to = times.end && times.end.length > 10 ? formatTime(times.end, own, place.locale) : null;
    return `${to ? t("time_to", { from, to }) : from}${withZone ? ` ${zone(own)}` : ""}`;
  }
  return {
    ...{ value, day, zone, zoneOf, dayOfTimes, timeOfTimes },
    times: (times: Times, withZone = false): string =>
      times.start && times.start.length > 10
        ? `${dayOfTimes(times)}, ${timeOfTimes(times, withZone || undefined)}`
        : dayOfTimes(times),
    moment: (instant: string): string => formatDay(instant, place),
  };
}
