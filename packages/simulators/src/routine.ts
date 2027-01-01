// A local stand-in for the start of one scheduled task at its vendor, as the two pages about it say (read on 1 January
// 2027: code.claude.com/docs/en/routines and platform.claude.com/docs/en/api/claude-code/routines-fire). It starts
// nothing and is not evidence about the real service.
import { randomUUID } from "node:crypto";
import type { SimulatedRequest, SimulatedResponse } from "./identity.ts";

const ADDRESS = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/(trig_[A-Za-z0-9]+)\/fire$/;
const ERRORS: Record<number, string> = {
  ...{ 400: "invalid_request_error", 401: "authentication_error", 403: "permission_error", 404: "not_found_error" },
  ...{ 429: "rate_limit_error", 500: "api_error", 503: "overloaded_error" },
};
export type TaskStart = { task_ref: string; token: string; headers: Headers; body: string };
export type SimulatedRoutines = {
  /** Another task, or a new token for one that exists. */
  register(task_ref: string, token: string): void;
  serves(url: string): boolean;
  handle(request: SimulatedRequest): Promise<SimulatedResponse>;
  /** The next starts are answered like this. Null: as the vendor does when everything is right. */
  answerWith(answer: Partial<SimulatedResponse> | null): void;
  /** Something that happens while the vendor is asked, before its answer leaves. */
  meanwhile(work: (() => Promise<unknown>) | null): void;
  /** Every request that arrived, also a refused one. */
  asked(): TaskStart[];
  /** How many runs have begun. */
  started(): number;
};

export function createSimulatedRoutines(): SimulatedRoutines {
  const tokens = new Map<string, string>();
  const asked: TaskStart[] = [];
  let started = 0;
  let given: Partial<SimulatedResponse> | null = null;
  let work: (() => Promise<unknown>) | null = null;
  const json = (status: number, value: unknown): SimulatedResponse => ({
    ...{ status, headers: { "content-type": "application/json" }, body: JSON.stringify(value) },
  });
  const error = (status: number, message: string) =>
    json(status, { type: "error", error: { type: ERRORS[status], message } });

  function answer(request: SimulatedRequest, { task_ref, token, headers, body }: TaskStart): SimulatedResponse {
    if (request.method !== "POST") return error(400, "The method is not allowed");
    if (!headers.get("anthropic-version")) return error(400, "anthropic-version is required");
    if (!tokens.has(task_ref)) return error(404, `No routine ${task_ref}`);
    if (tokens.get(task_ref) !== token) return error(401, `This token cannot start ${task_ref}`);
    if (body !== "") {
      if (headers.get("content-type") !== "application/json") return error(400, "The content type is wrong");
      const { text = "", ...rest } = JSON.parse(body) as { text?: unknown };
      if (typeof text !== "string" || text.length > 65_536 || Object.keys(rest).length) return error(400, "Bad body");
    }
    started++;
    const session = `session_${randomUUID().replaceAll("-", "")}`;
    const claude_code_session_url = `https://claude.ai/code/${session}`;
    return json(200, { type: "routine_fire", claude_code_session_id: session, claude_code_session_url });
  }

  return {
    register: (task_ref, token) => void tokens.set(task_ref, token),
    serves: (url) => new URL(url).origin === "https://api.anthropic.com",
    async handle(request) {
      const [, task_ref] = ADDRESS.exec(request.url) ?? [];
      if (!task_ref) return error(404, "Not found");
      const [, token = ""] = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "") ?? [];
      const start = { task_ref, token, headers: request.headers, body: request.body };
      asked.push(start);
      await work?.();
      if (!given) return answer(request, start);
      const { status = 200, headers = {}, body } = given;
      return body === undefined && status >= 400 ? error(status, "Simulated") : { status, headers, body: body ?? "" };
    },
    answerWith: (next) => {
      given = next;
    },
    meanwhile: (next) => {
      work = next;
    },
    asked: () => asked,
    started: () => started,
  };
}
