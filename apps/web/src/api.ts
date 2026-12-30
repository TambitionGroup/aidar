// One call to the service of this origin. The session is in a cookie that no script can read.
export type FailureCode = "OFFLINE" | "UNAUTHENTICATED" | "NOT_FOUND" | "STALE_CURSOR" | "DENIED" | (string & {});
export class Failure extends Error {
  readonly code: FailureCode;
  constructor(code: FailureCode) {
    super(code);
    this.code = code;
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
  let body: { code?: string };
  try {
    body = JSON.parse(text);
  } catch {
    throw new Failure("UNAVAILABLE"); // not an answer of Aidar
  }
  if (!response.ok) throw new Failure(body.code ?? "UNAVAILABLE");
  return { body, etag: response.headers.get("etag") };
}

/** Reads. The answer is null when the caller already holds this version. */
export const read = (path: string, etag?: string | null): Promise<Answer | null> =>
  send(path, etag ? { headers: { "if-none-match": etag } } : {});
export const write = (path: string): Promise<Answer | null> =>
  send(path, { method: "POST", headers: { "x-aidar-request": "1", "idempotency-key": crypto.randomUUID() } });
