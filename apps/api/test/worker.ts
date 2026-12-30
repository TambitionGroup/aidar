// Runs the built Worker bundle in the local Workers runtime (workerd) through Miniflare.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { convertV4MiniflareOptions, Response as MfResponse, Miniflare, type RequestInit } from "miniflare";

const root = resolve(import.meta.dirname, "../../..");
export const ORIGIN = "https://aidar.test";

export type TestWorker = {
  fetch(path: string, init?: RequestInit): Promise<MfResponse>;
  compatibilityDate: string;
  stop(): Promise<void>;
};

function configuration(): { compatibility_date: string } {
  const text = readFileSync(resolve(root, "apps/api/wrangler.jsonc"), "utf8");
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
}

export async function startWorker(): Promise<TestWorker> {
  const { compatibility_date } = configuration();
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: resolve(root, "dist/api/index.js"),
      compatibilityDate: compatibility_date,
      // Nothing leaves the machine from a test. Simulators are added here by name.
      outboundService: () => new MfResponse("no outbound access in tests", { status: 502 }),
    }),
  );
  await miniflare.ready;
  return {
    fetch: (path, init) => miniflare.dispatchFetch(new URL(path, ORIGIN).href, { redirect: "manual", ...init }),
    compatibilityDate: compatibility_date,
    stop: () => miniflare.dispose(),
  };
}
