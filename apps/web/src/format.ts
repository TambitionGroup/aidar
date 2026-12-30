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
/** The local calendar date as YYYY-MM-DD. */
export function dayOf(value: string, zone: string): string {
  if (isDay(value)) return value;
  return new Intl.DateTimeFormat("en-CA", {
    ...{ timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" },
  }).format(new Date(value));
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
