import { describe, expect, it } from "vitest";
import { isRedirectAddress } from "../src/config.ts";

describe("the redirect address of an AI client", () => {
  it.each([
    "https://client.test/callback",
    "http://localhost/callback",
    "http://localhost:8123/callback",
    "http://127.0.0.1:33418/",
    "http://[::1]:9000/callback",
  ])("may be %s", (address) => {
    expect(isRedirectAddress(address)).toBe(true);
  });
  it.each([
    "http://client.test/callback",
    "http://localhost.client.test/callback",
    "http://127.0.0.2/callback",
    "http://user@localhost/callback",
    "http://localhost@client.test/callback",
    "https://user:word@client.test/callback",
    "https://client.test/callback#part",
    "https://client.test/callback#",
    "app://callback",
    "javascript:alert(1)",
    "/callback",
    "",
    7,
  ])("may not be %s", (address) => {
    expect(isRedirectAddress(address)).toBe(false);
  });
});
