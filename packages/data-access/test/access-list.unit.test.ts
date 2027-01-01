// The setting ALLOWED_USERS (AIDAR-ACS-1.0-RC1, How the list is read). Synthetic subjects only.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { entryOf, readAccessList } from "../src/index.ts";

const TENANT = "11111111-2222-4333-8444-5555555555ab";
const GOOGLE = "https://accounts.google.com";
const microsoft = (tenant: string) => `https://login.microsoftonline.com/${tenant}/v2.0`;
const digest = (issuer: string, subject: string) => createHash("sha256").update(`${issuer}\n${subject}`).digest("hex");
const read = async (text: string | undefined) => {
  const { digests, invalid } = await readAccessList(text);
  return { digests: digests.map((one) => Buffer.from(one).toString("hex")), invalid };
};

describe("the access list", () => {
  it("keeps the digest of issuer, line feed and subject for each entry, in the order of the list", async () => {
    expect(await read(`google:1234567890\nmicrosoft:${TENANT}:Ab_c-9`)).toEqual({
      digests: [digest(GOOGLE, "1234567890"), digest(microsoft(TENANT), "Ab_c-9")],
      invalid: 0,
    });
  });
  it("separates entries by a line break, a comma or a semicolon, and ignores spaces around them", async () => {
    const all = ["a", "b", "c", "d", "e"].map((subject) => digest(GOOGLE, subject));
    expect(await read(" google:a , google:b;\tgoogle:c\r\ngoogle:d\n\n;, google:e \n")).toEqual({
      digests: all,
      invalid: 0,
    });
  });
  it("compares the tenant in lower case and the subject exactly", async () => {
    const { digests } = await read(`microsoft:${TENANT.toUpperCase()}:aB`);
    expect(digests).toEqual([digest(microsoft(TENANT), "aB")]);
  });
  it.each([undefined, "", " \n ", ",;\n"])("lets nobody in when it is %j", async (text) => {
    expect(await read(text)).toEqual({ digests: [], invalid: 0 });
  });
  it.each([
    "none",
    "*",
    "google:*",
    "google:",
    "google: a",
    "Google:a",
    "google:person@example.test",
    "person@example.test",
    "google:a b",
    "google:a:b",
    "google:é",
    `google:${"a".repeat(256)}`,
    "microsoft:a",
    "microsoft:common:a",
    `microsoft:${TENANT}`,
    `microsoft:${TENANT}:`,
    `microsoft:${TENANT}:a.b`,
    `microsoft:${TENANT}0:a`,
    "https://accounts.google.com:a",
    "apple:a",
  ])("lets nobody in for the malformed entry %j, and keeps the others", async (entry) => {
    expect(await read(`google:first\n${entry}\ngoogle:last`)).toEqual({
      digests: [digest(GOOGLE, "first"), digest(GOOGLE, "last")],
      invalid: 1,
    });
  });
  it("takes the longest subject", async () => {
    expect((await read(`google:${"a".repeat(255)}`)).digests).toHaveLength(1);
  });
});

describe("the entry of an identity", () => {
  it.each([
    [GOOGLE, "1234567890", "google:1234567890"],
    [microsoft(TENANT), "Ab_c-9", `microsoft:${TENANT}:Ab_c-9`],
  ])("of %s is the line that lets it in", async (issuer, subject, entry) => {
    expect(entryOf(issuer, subject)).toBe(entry);
    expect((await read(entry)).digests).toEqual([digest(issuer, subject)]);
  });
  it.each([
    ["https://other.test", "a"],
    [GOOGLE, "a b"],
    [GOOGLE, ""],
    [microsoft("common"), "a"],
  ])("of %s and %j does not exist", (issuer, subject) => {
    expect(entryOf(issuer, subject)).toBeNull();
  });
});
