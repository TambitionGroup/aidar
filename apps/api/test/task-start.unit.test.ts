// XO-08: what the one call to the vendor of a task means when nothing or only half an answer arrives.
import { afterEach, expect, it, vi } from "vitest";
import type { App } from "../src/config.ts";
import { USER, type UserCall } from "../src/handlers.ts";
import { askVendor } from "../src/task-start.ts";

const TASK = "trig_SampleTask0001";
const calls: [string, RequestInit][] = [];
const answerWith = (work: (init: RequestInit) => Promise<Response>) =>
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return work(init);
  });
/** Waits until the caller gives up. */
const silence = ({ signal }: RequestInit) =>
  new Promise<never>((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason));
  });
afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});

it("is unknown after the time limit, and nothing is asked again", async () => {
  answerWith(silence);
  expect(await askVendor(TASK, "sample", 20)).toEqual({ state: "unknown", reason: "no_answer", run_url: null });
  expect(calls).toHaveLength(1);
});
it("is unknown when the connection fails", async () => {
  answerWith(() => Promise.reject(new TypeError("fetch failed")));
  expect(await askVendor(TASK, "sample")).toEqual({ state: "unknown", reason: "no_answer", run_url: null });
  expect(calls).toHaveLength(1);
});
it("is a start when the vendor has said yes, and the rest of its answer never arrives", async () => {
  answerWith(async (init) => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"type":'));
        init.signal?.addEventListener("abort", () => controller.error(init.signal?.reason));
      },
    });
    return new Response(body, { status: 200 });
  });
  expect(await askVendor(TASK, "sample", 20)).toEqual({ state: "sent", reason: null, run_url: null });
});
it("goes to the one host, follows nothing and has a limit", async () => {
  answerWith(async () => new Response(null, { status: 401 }));
  expect(await askVendor(TASK, "sample")).toEqual({ state: "refused", reason: "http_401", run_url: null });
  const [[url, init] = ["", {}]] = calls;
  expect(url).toBe(`https://api.anthropic.com/v1/claude_code/routines/${TASK}/fire`);
  expect([init.redirect, init.signal instanceof AbortSignal]).toEqual(["manual", true]);
});

it("belongs to work that the runtime lets end, also when the phone has gone away", async () => {
  // The local runtime goes on without it as well, so only the hand-over can be shown here. The reason is the page about
  // the context of Workers: without waitUntil the work of a request can end when its caller leaves.
  const kept: Promise<unknown>[] = [];
  const app = { data: { call: () => Promise.reject(new Error("no database")) } } as unknown as App;
  const call = { app, body: { provider: "google" }, keep: (work) => void kept.push(work) } as Partial<UserCall>;
  await expect(USER.createMailRead?.(call as UserCall)).rejects.toThrow("no database");
  expect(kept).toHaveLength(1);
  await expect(kept[0]).resolves.toBeUndefined(); // the failure is told once, to the caller
});
