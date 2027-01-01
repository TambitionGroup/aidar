import {
  BODY_LIMIT_BYTES,
  CONTRACT,
  type ErrorBody,
  type ErrorCode,
  OUTCOMES,
  type Schema,
  type SchemaIssue,
} from "@aidar/contracts";

export type Current = Extract<ErrorBody, { code: "STALE_VERSION" }>["current"];
type Plain = Extract<ErrorBody, { issues?: unknown }>;
export type Issues = Plain["issues"];
/** What a refusal about a file that was named can add. */
export type AboutFile = Pick<Plain, "candidates" | "not_every_source_read">;

/** A refusal with one code of the outcome catalogue. It carries no text for the caller. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  readonly issues: Issues;
  /** The present values, for STALE_VERSION. */
  readonly current: Current | undefined;
  readonly aboutFile: AboutFile;
  constructor(code: ErrorCode, issues?: Issues, current?: Current, aboutFile: AboutFile = {}) {
    super(code);
    this.code = code;
    this.issues = issues;
    this.current = current;
    this.aboutFile = aboutFile;
  }
}
export const invalid = (path: (string | number)[], reason: NonNullable<Issues>[number]["reason"]) =>
  new Refusal("INVALID", [{ path, reason }]);

/** The version that a change is based on, as the ETag form or as the bare number. */
export function readVersion(request: Request): number {
  const text = request.headers.get("if-match");
  if (text === null) throw invalid(["if-match"], "issue.missing");
  const version = Number(/^(?:"(\d{1,9})"|(\d{1,9}))$/.exec(text)?.slice(1).join("") || Number.NaN);
  if (!(version >= 1)) throw invalid(["if-match"], "issue.bad_format");
  return version;
}

const COMMON = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
type HeaderList = Record<string, string>;

export const json = (body: unknown, status = 200, headers: HeaderList = {}): Response =>
  Response.json(body, { status, headers: { ...COMMON, ...headers } });
/** A read with its version as ETag, or 304 when the caller already holds that version. */
export function versioned(request: Request, version: string, body: unknown): Response {
  const etag = `"${version}"`;
  const known = (request.headers.get("if-none-match") ?? "").split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  if (known.includes(etag)) return new Response(null, { status: 304, headers: { ...COMMON, etag } });
  return json(body, 200, { etag });
}
export const redirect = (location: string): Response =>
  new Response(null, { status: 302, headers: { ...COMMON, location } });
/** The browser itself opened this address, so that a refusal has to lead to a page and not to a body. */
export const isNavigation = (request: Request): boolean => request.headers.get("sec-fetch-mode") === "navigate";
export const errorBody = ({ code, issues, current, aboutFile }: Refusal) => ({
  ...{ contract: CONTRACT, code, message_key: `code.${code}` },
  ...(issues && { issues }),
  ...(current && { current }),
  ...aboutFile,
});
export const refusal = (refused: Refusal): Response => json(errorBody(refused), OUTCOMES[refused.code].http);

// Cookies: the __Host- prefix makes the browser refuse one that another host or a plain connection has set.
export const cookie = (name: string, value: string, maxAge: number): string =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
/** One that the page reads. Never for a credential. */
export const openCookie = (name: string, value: string, maxAge: number): string =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`;
export function readCookie(request: Request, name: string): string {
  const pairs = (request.headers.get("cookie") ?? "").split(/; */).filter((pair) => pair.startsWith(`${name}=`));
  return pairs.length === 1 ? (pairs[0] as string).slice(name.length + 1) : "";
}
export const readBearer = (request: Request): string =>
  /^Bearer ([\x21-\x7e]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";

/** The body as text, or null when it is larger than the limit of the contract. */
async function readText(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for await (const chunk of request.body as ReadableStream<Uint8Array>) {
    size += chunk.byteLength;
    if (size > BODY_LIMIT_BYTES) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

const isMediaType = (request: Request, type: string) =>
  request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() === type;

export async function readForm(request: Request): Promise<Map<string, string> | null> {
  if (!isMediaType(request, "application/x-www-form-urlencoded")) return null;
  const text = await readText(request);
  return text === null ? null : single(new URLSearchParams(text));
}
/** RFC 6749 forbids a repeated parameter, because two readers could take different ones. */
export function single(parameters: URLSearchParams): Map<string, string> | null {
  const map = new Map(parameters);
  return map.size === [...parameters].length ? map : null;
}

export async function readJson(request: Request): Promise<unknown> {
  if (!isMediaType(request, "application/json")) throw invalid([], "issue.not_json");
  const text = await readText(request);
  if (text === null) throw invalid([], "issue.out_of_range");
  try {
    return JSON.parse(text);
  } catch {
    throw invalid([], "issue.not_json");
  }
}
export const readBody = async (request: Request, schema: Schema): Promise<unknown> =>
  check(schema, await readJson(request));

export function check<Out>(schema: Schema<Out>, value: unknown, at: string[] = []): Out {
  const result = schema.safeParse(value, { reportInput: true });
  if (result.success) return result.data;
  throw new Refusal("INVALID", result.error.issues.flatMap((issue) => describe(issue, at)).slice(0, 20));
}

function describe(issue: SchemaIssue, at: string[]): NonNullable<Issues> {
  const path = [...at, ...issue.path]
    .slice(0, 20)
    .map((step) => (typeof step === "number" ? step : String(step).slice(0, 100)));
  if (issue.code === "unrecognized_keys") {
    return issue.keys.map((key) => ({
      path: [...path, key.slice(0, 100)].slice(0, 20),
      reason: "issue.unknown_property",
    }));
  }
  const missing = issue.input === undefined && issue.code !== "invalid_union";
  return [{ path, reason: missing ? "issue.missing" : REASONS[issue.code] }];
}
const REASONS = {
  invalid_type: "issue.wrong_type",
  too_big: "issue.out_of_range",
  too_small: "issue.out_of_range",
  not_multiple_of: "issue.out_of_range",
  invalid_format: "issue.bad_format",
  invalid_value: "issue.not_allowed",
  invalid_union: "issue.not_allowed",
  invalid_key: "issue.bad_format",
  invalid_element: "issue.not_allowed",
  custom: "issue.not_allowed",
} as const satisfies Record<Exclude<SchemaIssue["code"], "unrecognized_keys">, NonNullable<Issues>[number]["reason"]>;
