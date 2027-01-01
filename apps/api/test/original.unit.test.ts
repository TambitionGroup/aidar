// The address of an original at its provider. A mail reference in Aidar has ~ where the provider has = (operator packs).
import { providerRef, storedRef } from "@aidar/contracts";
import { expect, it } from "vitest";
import { originalAddress } from "../src/original.ts";

const OUTLOOK = "AAMkAGE1M2_bs-IAAA=="; // the form of an Outlook message

it("opens a mail by the reference that its provider gave", () => {
  expect(storedRef(OUTLOOK)).toBe("AAMkAGE1M2_bs-IAAA~~");
  expect(providerRef(storedRef(OUTLOOK))).toBe(OUTLOOK);
  expect(originalAddress("outlook", storedRef(OUTLOOK))).toContain("?ItemID=AAMkAGE1M2_bs-IAAA%3D%3D&");
  expect(originalAddress("gmail", "18c0f2a7b1d3e4f5")).toBe("https://mail.google.com/mail/#all/18c0f2a7b1d3e4f5");
});

it("leaves the reference of a file as it is, and knows no other provider", () => {
  expect(originalAddress("google_drive", "a~b")).toBe("https://drive.google.com/open?id=a~b");
  expect(originalAddress("toString", "a")).toBeNull();
});
