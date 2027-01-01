import { expect, it } from "vitest";
import { signInNotice } from "../src/sign-in-notice.ts";

const TODAY = "2027-02-11";

it.each([
  ["2027-04-13", 61, null],
  ["2027-04-12", 60, "note"],
  ["2027-03-14", 31, "note"],
  ["2027-03-13", 30, "attention"],
  ["2027-02-12", 1, "attention"],
  ["2027-02-11", 0, "attention"],
  ["2027-02-10", -1, "ended"],
])("a secret that ends on %s has %i days left and the level %s", (expires, days_left, level) => {
  expect(signInNotice(TODAY, expires)).toEqual(level && { provider: "microsoft", days_left, level });
});
it.each([undefined, "", "soon", "2027-02-30", "13/03/2027"])("the date %j is not known", (expires) => {
  expect(signInNotice(TODAY, expires)).toEqual({ provider: "microsoft", days_left: null, level: "attention" });
});
it("is for the first account of the list only", () => {
  expect(signInNotice(undefined, "2027-02-10")).toBeNull();
});
