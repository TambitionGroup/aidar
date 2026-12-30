// Runs the built Worker bundle in the local Workers runtime (workerd) through Miniflare.
import { resolve } from "node:path";
import {
  convertV4MiniflareOptions,
  type Request as MfRequest,
  Response as MfResponse,
  Miniflare,
  type RequestInit,
} from "miniflare";
import { unstable_getMiniflareWorkerOptions } from "wrangler";

const root = resolve(import.meta.dirname, "../../..");
export const ORIGIN = "https://aidar.test";

export type TestWorker = {
  fetch(path: string, init?: RequestInit): Promise<MfResponse>;
  /** Runs the scheduled handler as the hourly trigger would at this instant. */
  scheduled(at: string): Promise<void>;
  compatibilityDate: string;
  /** The port of a browser test, with a certificate of its own. */
  port: number;
  stop(): Promise<void>;
};

/** The configuration of the release: its date, and which addresses the static files answer. */
function configuration() {
  const { workerOptions } = unstable_getMiniflareWorkerOptions(resolve(root, "apps/api/wrangler.jsonc"));
  const { compatibilityDate, assets } = workerOptions;
  if (!compatibilityDate || !assets) throw new Error("wrangler.jsonc names no date or no static files");
  return { compatibilityDate, assets } as { compatibilityDate: string; assets: { directory: string } };
}

export type Outbound = (request: MfRequest) => Promise<MfResponse | null>;

export async function startWorker(bindings: Record<string, string> = {}, outbound?: Outbound): Promise<TestWorker> {
  const { compatibilityDate, assets } = configuration();
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: resolve(root, "dist/api/index.js"),
      compatibilityDate,
      assets,
      https: true,
      bindings,
      // Nothing leaves the machine from a test. A simulator answers for the host that it stands for.
      outboundService: async (request) =>
        (await outbound?.(request)) ?? new MfResponse("no outbound access in tests", { status: 502 }),
    }),
  );
  const { port } = await miniflare.ready;
  return {
    fetch: (path, init) => miniflare.dispatchFetch(new URL(path, ORIGIN).href, { redirect: "manual", ...init }),
    scheduled: async (at) => {
      const { outcome } = await (await miniflare.getWorker()).scheduled({
        ...{ scheduledTime: new Date(at), cron: "4 * * * *" },
      });
      if (outcome !== "ok") throw new Error(`the scheduled handler ended with ${outcome}`);
    },
    compatibilityDate,
    port: Number(port),
    stop: () => miniflare.dispose(),
  };
}
