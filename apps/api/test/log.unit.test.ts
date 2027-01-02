// What the Worker writes to its log about the access list: how many entries there are, and never one of them.
import { randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../src/config.ts";

afterEach(() => vi.restoreAllMocks());

it("says how many entries count and how many are malformed, and names none", async () => {
  const lines: unknown[][] = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const)
    vi.spyOn(console, level).mockImplementation((...line) => void lines.push(line));
  await createApp({
    AIDAR_ORIGIN: "https://aidar.test",
    AIDAR_DATABASE_URL: "postgresql://aidar_app@db.aidar.test/aidar",
    AIDAR_CREDENTIAL_KEY: randomBytes(32).toString("base64url"),
    ...{ GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", MICROSOFT_CLIENT_ID: "m", MICROSOFT_CLIENT_SECRET: "m" },
    ALLOWED_USERS: "google:subject-1\ngoogle:subject-2\nperson@example.test",
  });
  expect(lines).toEqual([[JSON.stringify({ access_list: { valid: 2, invalid: 1 } })]]);
});
