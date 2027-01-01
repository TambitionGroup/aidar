// The form of each kind of record has the fields of the contract, and sends only what was typed.
import { describe, expect, it } from "vitest";
import { recordFields } from "../../../packages/contracts/src/core/records.ts";
import type { Draft, Values } from "../src/draft.ts";
import { FORMS, type FormKind, recordForm } from "../src/record-form.ts";

const ZONE = "America/Toronto";
/** A draft in which exactly these fields were typed. */
const draft = (now: Values, typed: Values): Draft => ({
  form: { ...now, ...typed },
  put: () => () => {},
  clash: [],
  typed: (first) => Object.keys(typed).some((name) => name.split(".")[0] === first),
});

describe("the form of a record", () => {
  it.each(Object.keys(recordFields) as FormKind[])(
    "has the fields of the contract, and says what is needed: %s",
    (kind) => {
      const shape = Object.entries(recordFields[kind].shape as Record<string, { isOptional: () => boolean }>);
      expect(FORMS[kind].map(([name]) => name).sort()).toEqual(shape.map(([name]) => name).sort());
      const needed = FORMS[kind].flatMap(([name, , must]) => (must ? [name] : []));
      expect(needed.sort()).toEqual(shape.flatMap(([name, field]) => (field.isOptional() ? [] : [name])).sort());
    },
  );
  const SENT: [FormKind, Values, object][] = [
    ["event", { when: "2027-03-12", "when.time": "09:30" }, { when: "2027-03-12T14:30:00.000Z" }],
    ["event", { when: "2027-03-12", case_part: "fix" }, { when: "2027-03-12", case_part: "fix" }],
    [
      "expense",
      { amount: "38.50", "amount.currency": "cad", tax: "" },
      { amount: { amount: "38.50", currency: "CAD" }, tax: null },
    ],
    ["contact", { birthday: "2", "birthday.day": "29" }, { birthday: { month: 2, day: 29 } }],
    ["contact", { keep_in_touch: "no" }, { keep_in_touch: false }],
    [
      "deadline",
      { repeats: "3", "repeats.unit": "month", "repeats.from": "due" },
      { repeats: { every: 3, unit: "month", from: "due" } },
    ],
    [
      "points_balance",
      { expiries: '[{"amount":"1200","on":"2027-12-31"}]' },
      { expiries: [{ amount: "1200", on: "2027-12-31" }] },
    ],
    [
      "case_experience",
      { triggers: '[{"words":"A new contract","on":""}]' },
      { triggers: [{ words: "A new contract" }] },
    ],
    ["vehicle", { year: "2021" }, { year: 2021 }],
  ];
  it.each(SENT)("sends what was typed as the contract has it: %s %j", (kind, typed, sent) => {
    const { now, typed: read } = recordForm(kind, [], ZONE);
    const found = read(draft(now, typed));
    expect(found).toEqual({ fields: sent });
    const fields = (recordFields[kind] as { shape: Record<string, { parse: (value: unknown) => unknown }> }).shape;
    for (const [name, value] of Object.entries(sent)) if (value !== null) fields[name]?.parse(value);
  });
  it.each([
    ["expense", { amount: "38,50", "amount.currency": "CAD" }, { key: "task_give_amount", field: "amount" }],
    ["expense", { what: " " }, { key: "pro_give", field: "what" }],
    ["contact", { birthday: "2", "birthday.day": "30" }, { key: "pro_give_birthday", field: "birthday" }],
    ["odometer", { km: "48 210" }, { key: "pro_give_number", field: "km" }],
    ["points_balance", { expiries: '[{"amount":"1200","on":""}]' }, { key: "pro_give", field: "expiries" }],
  ] as [FormKind, Values, object][])("names the field that cannot be sent: %s %j", (kind, typed, problem) => {
    const { now, typed: read } = recordForm(kind, [], ZONE);
    expect(read(draft(now, typed))).toEqual({ problem });
  });
  it("keeps the lines of a newer version that the person did not touch, and adds and removes what the person did", () => {
    const list = (...rows: [string, string][]) => JSON.stringify(rows.map(([amount, on]) => ({ amount, on })));
    const known = list(["1200", "2027-12-31"], ["300", "2027-06-30"]);
    const typed = JSON.stringify([
      { amount: "1200", on: "2027-12-31" },
      { on: "2028-01-31", amount: "50" }, // typed in the other order; the line of 300 was taken away
    ]);
    const newer = list(["1200", "2027-12-31"], ["300", "2027-06-30"], ["75", "2027-09-30"]);
    const { settle } = recordForm("points_balance", [], ZONE);
    const values = (expiries: string) => ({ balance: "1", expiries });
    const merge = (form: string, later: string) =>
      JSON.parse(settle(values(form), values(form), values(known), values(later)).expiries ?? "[]");
    expect(merge(typed, newer)).toEqual([
      ...[
        { amount: "1200", on: "2027-12-31" },
        { amount: "75", on: "2027-09-30" },
        { on: "2028-01-31", amount: "50" },
      ],
    ]);
    expect(merge(known, newer)).toEqual(JSON.parse(newer));
    expect(merge(typed, typed)).toEqual(JSON.parse(typed));
  });
  it("holds the present values, and for a change only the fields that it names", () => {
    const given = [
      { field: "when", value: { at: "2027-03-12T14:30:00Z" } },
      { field: "what", value: { text: "Call" } },
    ];
    expect(recordForm("event", given, ZONE).now).toMatchObject({
      what: "Call",
      when: "2027-03-12",
      "when.time": "09:30",
      note: "",
    });
    expect(recordForm("event", given, ZONE, true).lines.map(([name]) => name)).toEqual(["what", "when"]);
  });
});
