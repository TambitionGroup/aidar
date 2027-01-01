// The address of an original at its provider, built from the reference as the provider gave it.
import { expect, it } from "vitest";
import { originalAddress } from "../src/original.ts";

it("opens a mail by the reference that its provider gave", () => {
  expect(originalAddress("outlook", "AAMkAGE1M2/bs+IAAA==")).toContain("?ItemID=AAMkAGE1M2%2Fbs%2BIAAA%3D%3D&");
  expect(originalAddress("gmail", "18c0f2a7b1d3e4f5")).toBe("https://mail.google.com/mail/#all/18c0f2a7b1d3e4f5");
});

it("leaves the reference of a file as it is, and knows no other provider", () => {
  expect(originalAddress("google_drive", "a~b")).toBe("https://drive.google.com/open?id=a~b");
  expect(originalAddress("toString", "a")).toBeNull();
});
