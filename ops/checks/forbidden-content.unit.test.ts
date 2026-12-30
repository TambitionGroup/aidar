import { describe, expect, it } from "vitest";
import { findForbidden } from "./forbidden-content.ts";

// Every sample is assembled at run time, so that this file itself passes the scan.
const j = (...parts: string[]) => parts.join("");
const rules = (text: string) => findForbidden(text).map((f) => f.rule);

describe("forbidden-content scan", () => {
  it.each([
    ["mail address outside the reserved example domains", j("jane.roe", "@", "mailhost.ca"), "mail-address"],
    ["government number with a valid check digit, spaced", j("046", " 454", " 286"), "government-id"],
    ["government number with dashes", j("046", "-454-", "286"), "government-id"],
    ["private key block", j("-----BEGIN ", "PRIVATE KEY-----"), "private-key"],
    ["GitHub token", j("ghp_", "a1B2c3D4e5F6g7H8i9J0a1B2c3D4e5F6g7H8"), "access-token"],
    ["Neon API key", j("napi_", "a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6"), "access-token"],
    ["Neon host", j("ep-quiet-lake-a1b2c3d4", ".us-east-2.aws.", "neon.tech"), "provider-host"],
    ["workers.dev host", j("aidar-test.someone", ".workers", ".dev"), "provider-host"],
    [
      "database address with a password",
      j("postgres", "://aidar_app:", "s3cretvalue", "@db.internal/aidar"),
      "database-password",
    ],
    ["32 digit hexadecimal account ID", j("account_id: ", "0123456789abcdef", "0123456789abcdef"), "account-id"],
    ["Google Drive link", j("https://drive.google", ".com/file/d/1AbCdEfGhIjKlMnOpQrStUv"), "private-link"],
  ])("finds: %s", (_name, text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it.each([
    ["reserved example address", "alex@example.com and mia@home.example"],
    ["commit co-author address", "noreply@anthropic.com"],
    ["nine digits that fail the check digit", "046 454 287"],
    ["local database address without a password", "postgres://aidar_app@127.0.0.1:54318/aidar"],
    ["package scope", "@aidar/contracts@0.0.0"],
    ["SHA-256 digest", "sha256:ab49524d18df7200b74ac9a475e1db6297fc1eb57da4c214c63d10ecc4b754fa"],
    ["git commit", "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"],
  ])("accepts: %s", (_name, text) => {
    expect(rules(text)).toEqual([]);
  });

  it("reports the line but never the value", () => {
    const secret = j("ghp_", "a1B2c3D4e5F6g7H8i9J0a1B2c3D4e5F6g7H8");
    const [finding] = findForbidden(`first\nsecond ${secret}`);
    expect(finding).toEqual({ rule: "access-token", line: 2 });
  });
});
