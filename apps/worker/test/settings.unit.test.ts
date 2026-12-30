import { describe, expect, it } from "vitest";
import { isActive, readSettings } from "../src/settings.ts";

const at = (text: string) => new Date(text);

describe("the active window", () => {
  const TORONTO = ["America/Toronto"];
  it("runs from 06:00 to 23:00 of a zone in use", () => {
    expect(isActive(at("2027-02-11T05:59:59-05:00"), TORONTO)).toBe(false);
    expect(isActive(at("2027-02-11T06:00:00-05:00"), TORONTO)).toBe(true);
    expect(isActive(at("2027-02-11T22:59:59-05:00"), TORONTO)).toBe(true);
    expect(isActive(at("2027-02-11T23:00:00-05:00"), TORONTO)).toBe(false);
  });
  it("follows the local time when the clocks change", () => {
    expect(isActive(at("2027-03-13T10:30:00Z"), TORONTO)).toBe(false); // 05:30, before the change
    expect(isActive(at("2027-03-14T10:30:00Z"), TORONTO)).toBe(true); // 06:30, after it
  });
  it("is open while it is open in any zone, and never without a zone", () => {
    expect(isActive(at("2027-02-11T03:00:00-05:00"), [...TORONTO, "Asia/Shanghai"])).toBe(true);
    expect(isActive(at("2027-02-11T12:00:00-05:00"), [])).toBe(false);
  });
});

describe("the settings of the scheduled handler", () => {
  const whole = {
    AIDAR_DATABASE_URL: "postgresql://db.aidar.test/aidar",
    AIDAR_JOB_CREDENTIAL: "A".repeat(43),
    AIDAR_ACTIVE_ZONES: "America/Toronto, Asia/Shanghai",
  };
  it("are off until the credential and the zones are set", () => {
    expect(readSettings({})).toBeNull();
    expect(readSettings({ ...whole, AIDAR_JOB_CREDENTIAL: "" })).toBeNull();
    expect(readSettings({ ...whole, AIDAR_ACTIVE_ZONES: "" })).toBeNull();
    expect(readSettings(whole)).toMatchObject({ zones: ["America/Toronto", "Asia/Shanghai"], drive: null });
  });
  it.each([
    ["AIDAR_DATABASE_URL", ""],
    ["AIDAR_JOB_CREDENTIAL", "short"],
    ["AIDAR_ACTIVE_ZONES", "Mars/Base"],
    // Until a connection holds a token of its own, only a simulator on a reserved test name can stand in.
    ["AIDAR_SIMULATED_DRIVE", "https://www.googleapis.com"],
    ["AIDAR_SIMULATED_DRIVE", "http://drive.aidar.test"],
  ])("are refused with a wrong %s", (name, value) => {
    expect(() => readSettings({ ...whole, [name]: value })).toThrow(name);
  });
});
