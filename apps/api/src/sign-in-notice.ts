// The client secret of the Microsoft registration ends on a fixed day, and then nobody can sign in with Microsoft. The
// first account of the access list is told in time (AIDAR-ACS-1.0-RC1, section 03). No job, table or mail serves this.
import type { SignInNoticeData } from "@aidar/contracts";
import { isDate } from "./config.ts";

const DAY_MS = 24 * 3600 * 1000;
const NOTE_FROM = 60;
const ATTENTION_FROM = 30;

/** today: the local date of the first account, and undefined for every other caller. */
export function signInNotice(today: string | undefined, expires: string | undefined): SignInNoticeData | null {
  if (!today) return null;
  if (!isDate(expires)) return { provider: "microsoft", days_left: null, level: "attention" };
  const days_left = (Date.parse(expires) - Date.parse(today)) / DAY_MS;
  if (days_left > NOTE_FROM) return null;
  const level = days_left < 0 ? "ended" : days_left <= ATTENTION_FROM ? "attention" : "note";
  return { provider: "microsoft", days_left, level };
}
