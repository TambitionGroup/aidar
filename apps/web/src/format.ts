// Dates, times and amounts (UX rules L4 and L5). An amount stays text: a floating-point number would lose digits.
import type { Locale } from "./locale.ts";

const isDay = (value: string) => value.length === 10;
type Fields = Partial<Record<Intl.DateTimeFormatPartTypes, string>>;

const formatters = new Map<string, Intl.DateTimeFormat>();
function fieldsOf(value: string, zone: string, language: string): Fields {
  // A date without a time belongs to no zone.
  const timeZone = isDay(value) ? "UTC" : zone;
  const key = `${language} ${timeZone}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, {
      ...{ timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" },
      ...{ weekday: "short", year: "numeric", month: language === "en" ? "short" : "numeric", day: "numeric" },
    });
    formatters.set(key, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(new Date(value)).map(({ type, value }) => [type, value]));
}

export function formatTime(instant: string, zone: string, locale: Locale): string {
  const { hour = "", minute = "" } = fieldsOf(instant, zone, locale);
  return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}
/** Hours since local midnight, for a time axis. */
export function hourOf(instant: string, zone: string): number {
  const { hour, minute } = fieldsOf(instant, zone, "en");
  return Number(hour) + Number(minute) / 60;
}
export function formatDate(value: string, zone: string, locale: Locale, withYear = true): string {
  const { weekday, year, month, day } = fieldsOf(value, zone, locale);
  if (locale === "en") return `${weekday} ${day} ${month}${withYear ? ` ${year}` : ""}`;
  return `${withYear ? `${year}年` : ""}${month}月${day}日 ${weekday}`;
}
/** A day under an axis: without its weekday. */
export function formatShort(day: string, locale: Locale): string {
  const { month, day: date } = fieldsOf(day, "UTC", locale);
  return locale === "en" ? `${date} ${month}` : `${month}月${date}日`;
}
/** The local calendar date as YYYY-MM-DD. */
export function dayOf(value: string, zone: string): string {
  if (isDay(value)) return value;
  return new Intl.DateTimeFormat("en-CA", {
    ...{ timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" },
  }).format(new Date(value));
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
/** The instant at which the clocks of the zone show this day and time. */
export function instantOf(day: string, time: string, zone: string): string {
  const wanted = Date.parse(`${day}T${time}Z`);
  let instant = wanted;
  // The second step is for a day on which the clocks change.
  for (let step = 0; step < 2; step += 1) {
    const shown = new Date(instant).toISOString();
    instant += wanted - Date.parse(`${dayOf(shown, zone)}T${formatTime(shown, zone, "en")}Z`);
  }
  return new Date(instant).toISOString();
}
/** The last moment of a day. */
export function endOfDay(day: string, zone: string): string {
  return new Date(Date.parse(instantOf(addDays(day, 1), "00:00", zone)) - 1).toISOString();
}

export type Place = { today: string; zone: string; locale: Locale };
/** "today 08:00", "Mon 5 Apr 09:00", or with the year when it is another one. */
export function formatDay(value: string, { today, zone, locale }: Place): string {
  const day = dayOf(value, zone);
  const name =
    day === today
      ? locale === "en"
        ? "today"
        : "今天"
      : formatDate(value, zone, locale, day.slice(0, 4) !== today.slice(0, 4));
  return isDay(value) ? name : `${name} ${formatTime(value, zone, locale)}`;
}
/** For a narrow place: the time alone today, the day of the week in the last days, otherwise the date. */
export function formatNear(instant: string, { today, zone, locale }: Place): string {
  const day = dayOf(instant, zone);
  const time = formatTime(instant, zone, locale);
  if (day === today) return time;
  const near = day < today && day > addDays(today, -7);
  const date = formatShort(day, locale);
  if (near) return `${fieldsOf(day, "UTC", locale).weekday} ${time}`;
  if (day.slice(0, 4) === today.slice(0, 4)) return `${date} ${time}`;
  return locale === "en" ? `${date} ${day.slice(0, 4)}` : `${day.slice(0, 4)}年${date}`;
}
export function zoneName(instant: string, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "short" }).formatToParts(
    new Date(instant),
  );
  return parts.find(({ type }) => type === "timeZoneName")?.value ?? zone;
}

export function formatMoney(amount: string, signed = false): string {
  const [whole = "", fraction] = amount.replace("-", "").split(".");
  const text = whole.replace(/\B(?=(\d{3})+$)/g, ",") + (fraction === undefined ? "" : `.${fraction}`);
  if (amount.startsWith("-")) return `−${text}`;
  return signed && /[1-9]/.test(amount) ? `+${text}` : text;
}
export const formatPercent = (percent: string): string => `${formatMoney(percent, true)}%`;
