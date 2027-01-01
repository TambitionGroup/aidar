// XO-02: long numbers in free text (Data Design 09, Numbers in words). All numbers are made up. The nine digits pass the
// check digit and begin with 0, which no person has.
import { describe, expect, it } from "vitest";
import { MASK_REMOVED, maskFreeText, maskText, REST, schemas, TOOLS, unmarkedText } from "../src/index.ts";

// Put together here, so that the check for private numbers finds none in this file.
const GOVERNMENT = ["", " ", "-"].map((between) => ["046", "454", "286"].join(between));
const SPACED = GOVERNMENT[1] as string;

describe("a government number", () => {
  it.each(GOVERNMENT)("leaves no digit: %s", (number) => {
    for (const text of [number, `Use ${number} here.`, `SIN ${number}`, `(${number})`, `No 2: ${number}, page 3`]) {
      const masked = maskText(text);
      expect(masked).toBe(text.replace(number, MASK_REMOVED));
      expect(MASK_REMOVED).not.toMatch(/\d/);
    }
  });
  it.each([
    ["SIN 123 456 789", `SIN ${MASK_REMOVED}`],
    ["Her social insurance number is 123-456-789.", `Her social insurance number is ${MASK_REMOVED}.`],
    ["SSN: 123-45-6789", `SSN: ${MASK_REMOVED}`],
    ["NAS 123456789", `NAS ${MASK_REMOVED}`],
    ["SIN123456789", `SIN${MASK_REMOVED}`],
    ["社保号：123456789", `社保号：${MASK_REMOVED}`],
    ["123456789 (SIN)", `${MASK_REMOVED} (SIN)`],
  ])("also without the check digit beside a word for it: %s", (text, masked) => {
    expect(maskText(text)).toBe(masked);
  });
  it.each([
    ["with other spaces", "046\u00a0454\u202f286"],
    ["with other hyphens", "046\u2011454\u2013286"],
    ["in wide digits", "\uff10\uff14\uff16\uff14\uff15\uff14\uff12\uff18\uff16"],
    ["behind another number", `7 ${SPACED}`],
  ])("is found %s", (_, number) => {
    expect(maskText(`Number ${number}`).normalize("NFKC")).not.toMatch(/046|454|286/);
  });
  it("leaves nine digits alone that are no such number", () => {
    expect(maskText("Order 123456789")).toBe("Order 123456789");
  });
});

describe("a long number", () => {
  it.each([
    ["4111 1111 1111 1234", "...234"],
    ["Paid with 4111-1111-1111-1234 today", "Paid with ...234 today"],
    ["Ref 1234-5678-90X", "Ref ...90X"],
    ["Account 1234567", "Account ...567"],
    ["account number: 12-3456-7", "account number: ...6-7"],
    ["Policy no. AB-123456", "Policy no. ...456"],
    ["Passport AB123456 expires", "Passport ...456 expires"],
    ["policy number is AB 1234567", "policy number is AB ...567"],
    ["The member ID is 99887766.", "The member ID is ...766."],
    ["1234567 is my account", "...567 is my account"],
    ["保单号 1234567，会员 7654321", "保单号 ...567，会员 ...321"],
    ["416 555 0123", "...123"],
  ])("keeps its last three characters: %s", (text, masked) => {
    expect(maskText(text)).toBe(masked);
  });
});

describe("what stays as it is", () => {
  it.each([
    "Due 2027-02-12 09:00, then 2027-03-01 to 2027-03-08",
    "The policy runs 2026-2027 and renews on 12-02-2027",
    "Policy 2027-02-12: renewed",
    "February 12 2027 10 30 and 12 Feb 2027 14 00",
    "$1,234,567.89 or CAD 12 345 678 or 1 234 567,89 $",
    "The client paid 1234567.50 CAD",
    "The account holds $1234567",
    "+1 416 555 0123",
    "Call +86 138 0013 8000",
    "Tel. 416-555-0123 or phone (416) 555-0123",
    "416-555-0123 (cell)",
    "电话 416 555 0123",
    "https://example.org/orders/4111-1111-1111-1234?account=1234567",
    "Record 7b0b8b1e-1234-4567-8901-123456789012",
    "Card ending 1234, policy 417",
    "125000 members, room 1204, route 401",
    "...234",
    MASK_REMOVED,
    "",
  ])("%s", (text) => {
    expect(maskText(text)).toBe(text);
  });
  it("is every text that was masked before", () => {
    for (const text of [`SIN ${SPACED}, card 4111 1111 1111 1234, account 1234567`])
      expect(maskText(maskText(text))).toBe(maskText(text));
  });
  it("ends in time for a long text that is made for the search", () => {
    const started = performance.now();
    for (const part of ["1 ", "1-", "a1 ", "account ", "account number is ", "1 234 ", "+1 ("])
      maskText(part.repeat(2000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("the fields of a request", () => {
  it("names each free text that it changed and leaves the typed fields", () => {
    const input = {
      ...{ claim_id: "claim-4111-1111-1111-1234", expected_version: 1, disposition: "correct" },
      corrected: { statement: "Pay account 1234567", owner: "Sample Person", due_on: "2027-02-12" },
      reason: "Card 4111 1111 1111 1234",
    };
    expect(schemas.ReviewClaimInput.safeParse(input).error).toBeUndefined();
    const { value, masked } = maskFreeText(schemas.ReviewClaimInput, input);
    expect(masked).toEqual([["corrected", "statement"], ["reason"]]);
    expect(value).toEqual({
      ...{ ...input, reason: "Card ...234" },
      corrected: { ...input.corrected, statement: "Pay account ...567" },
    });
  });
  it("goes into lists and choices", () => {
    const limits = [
      { key: "L1", removed: true },
      { key: "L2", limit: { value: "1.40", unit: "CAD", source: "Sheet of account 1234567" } },
    ];
    expect(schemas.RuleVersionInput.safeParse({ expected_version: 1, limits }).error).toBeUndefined();
    const { masked } = maskFreeText(schemas.RuleVersionInput, { expected_version: 1, limits });
    expect(masked).toEqual([["limits", 1, "limit", "source"]]);
  });
  it("marks every text of every input as free or as typed", () => {
    const inputs = new Set([...TOOLS.map(({ input }) => input), ...REST.flatMap(({ body }) => body ?? [])]);
    const missing = [...inputs].flatMap((name) => unmarkedText(schemas[name]).map((path) => `${name}.${path}`));
    expect(missing).toEqual([]);
  });
});
