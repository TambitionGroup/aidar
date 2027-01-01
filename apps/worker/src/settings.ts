// The settings of the scheduled handler. Without them it does nothing and calls nothing. No schedule is configured in
// this repository: a production schedule needs the Owner's authorization.

export type SweepEnv = {
  AIDAR_DATABASE_URL?: string;
  /** The access list, as the fetch handler reads it. No job of a person who is not on it runs. */
  ALLOWED_USERS?: string;
  /** The service credential that may claim jobs: 32 random bytes, base64url. The database knows its SHA-256 only. */
  AIDAR_JOB_CREDENTIAL?: string;
  /** The IANA zones in use, separated by commas. Not a secret, and never read from the database (TA 16, JOB-05). */
  AIDAR_ACTIVE_ZONES?: string;
  /** The address of a simulated drive. Tests only. */
  AIDAR_SIMULATED_DRIVE?: string;
};
export type SweepSettings = { database: string; credential: string; zones: string[]; drive: string | null };

const OPENS = 6;
const CLOSES = 23;

const localHour = (at: Date, zone: string) =>
  Number(new Intl.DateTimeFormat("en-CA", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(at));

/** A sweep may wake the database only from 06:00 to 23:00 of a zone in use. */
export const isActive = (at: Date, zones: string[]) =>
  zones.some((zone) => {
    const hour = localHour(at, zone);
    return hour >= OPENS && hour < CLOSES;
  });

/** The run that also does what is done once a day: the first one of the day in the first zone. */
export const isFirstHour = (at: Date, [zone]: string[]) => !!zone && localHour(at, zone) === OPENS;

const isZone = (zone: string) => {
  try {
    return localHour(new Date(0), zone) >= 0;
  } catch {
    return false;
  }
};
/** RFC 6761 keeps .test free of real hosts. Real drives need a token for each connection, and no step stores one yet. */
export const isSimulator = (text: string) =>
  URL.canParse(text) && new URL(text).origin === text && /^https:\/\/[a-z0-9.-]+\.test$/.test(text);

/** Null while the handler is switched off. A malformed setting is an error that names only the setting. */
export function readSettings(env: SweepEnv): SweepSettings | null {
  if (!env.AIDAR_JOB_CREDENTIAL || !env.AIDAR_ACTIVE_ZONES) return null;
  const check = (name: keyof SweepEnv, valid: boolean) => {
    if (!valid) throw new Error(name);
  };
  const zones = env.AIDAR_ACTIVE_ZONES.split(",").map((zone) => zone.trim());
  check("AIDAR_DATABASE_URL", !!env.AIDAR_DATABASE_URL);
  check("AIDAR_JOB_CREDENTIAL", /^[\w-]{43}$/.test(env.AIDAR_JOB_CREDENTIAL));
  check("AIDAR_ACTIVE_ZONES", zones.every(isZone));
  check("AIDAR_SIMULATED_DRIVE", !env.AIDAR_SIMULATED_DRIVE || isSimulator(env.AIDAR_SIMULATED_DRIVE));
  return {
    ...{ database: env.AIDAR_DATABASE_URL as string, credential: env.AIDAR_JOB_CREDENTIAL, zones },
    drive: env.AIDAR_SIMULATED_DRIVE || null,
  };
}
