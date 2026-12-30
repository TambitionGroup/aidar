import { expect, it } from "vitest";
import { useStack } from "./stack.ts";

const stack = useStack("api_unknown");

it("answers an unknown route with NOT_FOUND in the common envelope and forbids caching", async () => {
  const response = await stack.worker.fetch("/api/v1/nothing-here");
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ contract: "aidar.v1", code: "NOT_FOUND" });
});

it("runs on the pinned compatibility date", () => {
  expect(stack.worker.compatibilityDate).toBe("2026-12-01");
});
