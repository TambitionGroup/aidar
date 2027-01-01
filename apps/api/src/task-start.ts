// The one start of an external task by a press on a mail button (API contract 05C, Mail reading on request). Everything
// that depends on the vendor stands here: the host, the version, the headers and what its answers mean (read on 1 January
// 2027: code.claude.com/docs/en/routines and platform.claude.com/docs/en/api/claude-code/routines-fire). The interface is
// a research preview, so each of them can change.
import { TASK_ADDRESS } from "@aidar/contracts";
import type { App } from "./config.ts";
import { ENCRYPTION_KEY_NO, fromHex, toHex } from "./credential.ts";

const addressOf = (task_ref: string) => `https://api.anthropic.com/v1/claude_code/routines/${task_ref}/fire`;
const HEADERS = {
  "anthropic-version": "2026-10-21",
  "anthropic-beta": "experimental-cc-routine-2026-04-01",
  "content-type": "application/json",
};
/** It goes to every task and says nothing about the person. The run learns the rest from Aidar. */
const SENTENCE = "Someone has pressed a mail button in Aidar. Follow your operator pack and claim the request.";
const RUN_ADDRESS = /^https:\/\/claude\.ai\/[\x21-\x7e]{1,500}$/;
const MAX_MILLISECONDS = 10_000;

export type KeptTask = { task_ref: string; token: string; key_no: number };
/** reason: a class for a later look at the row, never the text of the vendor. */
export type StartResult = {
  state: "sent" | "refused" | "limited" | "unavailable" | "unknown";
  reason: string | null;
  run_url: string | null;
};

const placeOf = (task_ref: string) => `mail-reader:${task_ref}`;
export const taskOf = (address: string) => TASK_ADDRESS.exec(address)?.[1] as string;
export const keepTask = async ({ vault }: App, address: string, token: string): Promise<KeptTask> => {
  const task_ref = taskOf(address);
  return { task_ref, token: toHex(await vault.encrypt(placeOf(task_ref), token)), key_no: ENCRYPTION_KEY_NO };
};

/** Where the run can be seen. Anything else than an address at the vendor's own site is left out. */
async function runAddress(response: Response): Promise<string | null> {
  try {
    const answer = (await response.json()) as { claude_code_session_url?: unknown } | null;
    const address = answer?.claude_code_session_url;
    return typeof address === "string" && RUN_ADDRESS.test(address) ? address : null;
  } catch {
    return null; // the task has started all the same
  }
}

/** Asks once. No answer is ever a reason to ask again, because the vendor knows no key for a repeated start. */
export async function askVendor(task_ref: string, token: string, limit = MAX_MILLISECONDS): Promise<StartResult> {
  let response: Response;
  try {
    response = await fetch(addressOf(task_ref), {
      ...{ method: "POST", redirect: "manual", signal: AbortSignal.timeout(limit) },
      headers: { ...HEADERS, authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: SENTENCE }),
    });
  } catch {
    return { state: "unknown", reason: "no_answer", run_url: null };
  }
  const { status } = response;
  if (status >= 200 && status < 300) return { state: "sent", reason: null, run_url: await runAddress(response) };
  await response.body?.cancel().catch(() => {});
  const reason = `http_${status}`;
  if (status === 429) return { state: "limited", reason, run_url: null };
  if (status === 503 || status === 529) return { state: "unavailable", reason, run_url: null };
  // A redirect is a refusal too: the token goes to this host only. After any other 5xx the run can have begun.
  return { state: status < 500 ? "refused" : "unknown", reason, run_url: null };
}

export async function startTask({ vault }: App, { task_ref, token }: KeptTask): Promise<StartResult> {
  let opened: string;
  try {
    opened = await vault.decrypt(placeOf(task_ref), fromHex(token));
  } catch {
    return { state: "refused", reason: "token_unreadable", run_url: null };
  }
  return askVendor(task_ref, opened);
}
