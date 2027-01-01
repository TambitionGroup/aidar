// What a form holds after a newer version arrived (MF-1 of the reviews of PR 24): only what the person typed stays.
import { describe, expect, it } from "vitest";
import { over, type Part } from "../src/draft.ts";

const MONEY: Part = ["amount", "currency"];
const TIMES: Part = ["day", "from", "until"];
const known = { amount: "38.50", currency: "CAD", day: "2027-03-19", from: "09:00", until: "10:00" };

describe("a newer version under a form that is being filled", () => {
  it.each([
    ["currency", { currency: "USD" }, { amount: "83.50" }, { amount: "83.50", currency: "USD" }],
    ["amount", { amount: "40" }, { currency: "EUR" }, { amount: "40", currency: "EUR" }],
    ["start", { from: "09:30" }, { day: "2027-03-25" }, { day: "2027-03-25", from: "09:30", until: "10:00" }],
    [
      "day",
      { day: "2027-03-22" },
      { from: "14:00", until: "15:00" },
      { day: "2027-03-22", from: "14:00", until: "15:00" },
    ],
    ["nothing", {}, { amount: "83.50", until: "11:00" }, { amount: "83.50", until: "11:00" }],
    ["a value that was taken out", { amount: "" }, { amount: "83.50" }, { amount: "" }],
  ])("keeps the field that was typed and no other: %s", (_name, typed, newer, then) => {
    expect(over([MONEY, TIMES], { ...known, ...typed }, known, { ...known, ...newer }).form).toMatchObject(then);
  });

  it("keeps the defaults that the person saw beside a value that they gave first", () => {
    const empty = { every: "", unit: "month", from: "due" };
    const newer = { every: "2", unit: "week", from: "done" };
    const parts: Part[] = [["every", "unit", "from"]];
    expect(over(parts, { ...empty, every: "3" }, empty, newer).form).toEqual({
      every: "3",
      unit: "month",
      from: "due",
    });
    expect(over(parts, { ...empty, unit: "year" }, empty, newer).form).toEqual(newer); // without a number it says nothing
  });

  it("names the parts that were typed here and changed elsewhere", () => {
    const clash = (typed: object, newer: object) =>
      over([MONEY, TIMES], { ...known, ...typed }, known, { ...known, ...newer }).clash;
    expect(clash({ amount: "40" }, { currency: "EUR" })).toEqual(["amount"]);
    expect(clash({ amount: "40" }, { day: "2027-03-25" })).toEqual([]);
    expect(clash({}, { amount: "83.50" })).toEqual([]);
    expect(clash({ amount: "83.50" }, { amount: "83.50" })).toEqual([]); // both say the same
  });
});
