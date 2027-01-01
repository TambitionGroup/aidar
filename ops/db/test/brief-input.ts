// What a simulated author sends to publish_brief (Operator Contracts R3). Synthetic texts only. Test support only.
import { createHash, randomUUID } from "node:crypto";

export const CODES = Array.from({ length: 12 }, (_, i) => `MB-${String(i + 1).padStart(2, "0")}`);
export type Ref = { kind: string; id: string; version: number | null };
export type Item = { text: string; mark: string; records: Ref[] };
export type Part =
  | { state: "nothing" }
  | { state: "gap"; reason: string }
  | { state: "written"; text: string | null; records: Ref[]; items: Item[] };
export type Section = { code: string; general: Part; health: { person: string; part: Part }[] };
export type Edition = {
  request_key: string;
  local_date: string;
  scope: "personal";
  edition: "original";
  cutoff: string;
  lead: { text: string; records: Ref[] } | null;
  coverage: { name: string; outcome: string; read_through: string | null }[];
  sections: Section[];
  monitors?: object[];
};

export const nothing: Part = { state: "nothing" };
export const ref = (kind: string, id: string, version: number | null = 1): Ref => ({ kind, id, version });
export const item = (text: string, ...records: Ref[]): Item => ({
  ...{ text, mark: records.length === 0 ? "not_verified" : "observed", records },
});
/** A written part. Its text names the same records as its items, unless told otherwise. */
export const written = (items: Item[], text: string | null = "Text of the part.", records?: Ref[]): Part => ({
  ...{ state: "written", text, items },
  records: text === null ? [] : (records ?? items.flatMap((i) => i.records)),
});

/** The edition of one day. What is not given was looked at, and there was nothing. */
export const editionOf = (
  cutoff: string,
  parts: Record<string, Partial<Omit<Section, "code">>> = {},
  more: Partial<Edition> = {},
): Edition => ({
  ...{ request_key: `R3/brief/${randomUUID()}`, local_date: "2027-02-12", scope: "personal", edition: "original" },
  ...{ cutoff, lead: null, coverage: [{ name: "Exchange rates", outcome: "completed", read_through: null }] },
  sections: CODES.map((code) => ({ code, general: nothing, health: [], ...parts[code] })),
  ...more,
});

/** The frame of a write, as the Worker hands it to the database. */
export const framed = <Input extends { request_key: string }>(input: Input) => ({
  request_key: input.request_key,
  fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
  input,
});
