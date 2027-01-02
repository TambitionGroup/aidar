// One call to the service of this origin. The session is in a cookie that no script can read.
export type FailureCode = "OFFLINE" | "UNAUTHENTICATED" | "NOT_FOUND" | "STALE_CURSOR" | "DENIED" | (string & {});
/** What is wrong with a change: the field, and the reason as a key of the contract. */
export type Issue = { path: (string | number)[]; reason: string };
export class Failure extends Error {
  readonly code: FailureCode;
  readonly issues: Issue[];
  /** What stands in the service now, when the change was built on an older state. */
  readonly current: Record<string, unknown>;
  constructor(code: FailureCode, current: Record<string, unknown> = {}, issues: Issue[] = []) {
    super(code);
    this.code = code;
    this.current = current;
    this.issues = issues;
  }
}
type Answer = { body: unknown; etag: string | null };

async function send(path: string, init: RequestInit): Promise<Answer | null> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(path, {
      ...{ credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000) },
      ...init,
    });
    text = await response.text();
  } catch (error) {
    throw new Failure(error instanceof DOMException && error.name === "TimeoutError" ? "UNAVAILABLE" : "OFFLINE");
  }
  if (response.status === 304) return null;
  let body: { code?: string; current?: { fields?: Record<string, unknown> }; issues?: Issue[] };
  try {
    body = JSON.parse(text);
  } catch {
    throw new Failure("UNAVAILABLE"); // not an answer of Aidar
  }
  if (!response.ok) throw new Failure(body.code ?? "UNAVAILABLE", body.current?.fields, body.issues);
  return { body, etag: response.headers.get("etag") };
}

/** Reads. The answer is null when the caller already holds this version. */
export const read = (path: string, etag?: string | null): Promise<Answer | null> =>
  send(path, etag ? { headers: { "if-none-match": etag } } : {});
export type Method = "POST" | "PUT" | "PATCH" | "DELETE";
/** A change whose version the service reads beside the body (If-Match). */
export type Versioned = { method: Method; version: number };
const post = (path: string, body: object | undefined, headers: Record<string, string>, method: Method = "POST") =>
  send(path, {
    ...{
      method,
      headers: { "x-aidar-request": "1", ...headers, ...(body && { "content-type": "application/json" }) },
    },
    ...(body && { body: JSON.stringify(body) }),
  });
/** A question that needs a body. It changes nothing. */
export const ask = (path: string, body: object): Promise<Answer | null> => post(path, body, {});
/** A change. The same key makes a repeated request count once. */
export const write = (
  path: string,
  body?: object,
  key: string = crypto.randomUUID(),
  way?: Method | Versioned,
): Promise<Answer | null> => {
  const { method, version } = typeof way === "object" ? way : { method: way, version: null };
  return post(path, body, { "idempotency-key": key, ...(version && { "if-match": `"${version}"` }) }, method);
};
