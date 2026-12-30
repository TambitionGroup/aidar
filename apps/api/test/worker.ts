// Runs the built Worker bundle in the local Workers runtime (workerd) through Miniflare.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  convertV4MiniflareOptions,
  type Request as MfRequest,
  Response as MfResponse,
  Miniflare,
  type RequestInit,
} from "miniflare";

const root = resolve(import.meta.dirname, "../../..");
export const ORIGIN = "https://aidar.test";

export type TestWorker = {
  fetch(path: string, init?: RequestInit): Promise<MfResponse>;
  /** Runs the scheduled handler as the hourly trigger would at this instant. */
  scheduled(at: string): Promise<void>;
  compatibilityDate: string;
  stop(): Promise<void>;
};

function configuration(): { compatibility_date: string } {
  const text = readFileSync(resolve(root, "apps/api/wrangler.jsonc"), "utf8");
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
}

export type Outbound = (request: MfRequest) => Promise<MfResponse | null>;

export async function startWorker(bindings: Record<string, string> = {}, outbound?: Outbound): Promise<TestWorker> {
  const { compatibility_date } = configuration();
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: resolve(root, "dist/api/index.js"),
      compatibilityDate: compatibility_date,
      bindings,
      // Nothing leaves the machine from a test. A simulator answers for the host that it stands for.
      outboundService: async (request) =>
        (await outbound?.(request)) ?? new MfResponse("no outbound access in tests", { status: 502 }),
    }),
  );
  await miniflare.ready;
  return {
    fetch: (path, init) => miniflare.dispatchFetch(new URL(path, ORIGIN).href, { redirect: "manual", ...init }),
    scheduled: async (at) => {
      const { outcome } = await (await miniflare.getWorker()).scheduled({
        ...{ scheduledTime: new Date(at), cron: "4 * * * *" },
      });
      if (outcome !== "ok") throw new Error(`the scheduled handler ended with ${outcome}`);
    },
    compatibilityDate: compatibility_date,
    stop: () => miniflare.dispose(),
  };
}
