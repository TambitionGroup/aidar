import { afterAll, beforeAll, expect, it } from "vitest";
import { startWorker, type TestWorker } from "./worker.ts";

let worker: TestWorker;
beforeAll(async () => {
  worker = await startWorker();
});
afterAll(() => worker.stop());

it("answers an unknown route with NOT_FOUND in the common envelope and forbids caching", async () => {
  const response = await worker.fetch("/api/v1/nothing-here");
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ contract: "aidar.v1", code: "NOT_FOUND" });
});

it("runs on the pinned compatibility date", () => {
  expect(worker.compatibilityDate).toBe("2026-12-01");
});
