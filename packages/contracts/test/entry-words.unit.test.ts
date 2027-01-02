// The fixed lists that hold back what is said in an AI client (Data Design 09, An entry that starts in an AI client, rule 12).
import { describe, expect, test } from "vitest";
import { entryWords } from "../src/index.ts";

const NONE = { health: false, amount: false, completion_rule_or_calendar: false };
const found = (fields: unknown) => entryWords(fields);

describe("what an entry says in words", () => {
  test.each([
    ...[
      "Renew the library card",
      "Return the jacket to the shop",
      "Call the plumber about the tap",
      "Warranty of the kettle",
    ],
    ...[
      "Birthday of Robin",
      "Passport 2027",
      "Pay the club fee",
      "Insurance policy",
      "Notebook",
      "12 boxes",
      "Unit 80",
    ],
    ...["续借图书馆的书", "护照到期", "给水管工打电话", "罗宾的生日", "元旦", "单元 12", "退回外套", "保修", ""],
  ])("finds nothing in %s", (what) => expect(found({ what })).toEqual(NONE));

  test.each([
    ...[
      "The club fee of 80 dollars",
      "$80",
      "80$",
      "C$ 1,200.50",
      "€20",
      "20 EUR",
      "CAD 15",
      "15 cad",
      "eighty dollars",
      "a few bucks",
    ],
    ...[
      "five pounds",
      "50 cents",
      "80元",
      "八十块",
      "两千圆",
      "一百塊錢",
      "20 美元",
      "人民币",
      "￥30",
      "３０元",
      "80 加幣",
      "3.5万元",
    ],
  ])("finds an amount in %s", (what) => expect(found({ what })).toEqual({ ...NONE, amount: true }));

  test.each([
    ...[
      "The form is done",
      "Form submitted",
      "I paid the bill",
      "The form is complete",
      "No longer needed",
      "CANCELLED",
      "Cancel the gym",
    ],
    ...[
      "From now on, remind me earlier",
      "Never on a Monday",
      "Always ask",
      "Every two years",
      "weekly",
      "Each week",
      "Don't remind me",
    ],
    ...[
      "Move the dinner",
      "Reschedule lunch",
      "Put it in my calendar",
      "Meeting with Robin",
      "Book the room",
      "Invitation to Alex",
    ],
    ...[
      "表格交了",
      "已提交",
      "办完了",
      "取消",
      "不用了",
      "以后都早点提醒",
      "從現在起",
      "每两年",
      "一律",
      "改到周五",
      "日程",
      "預約",
      "开会",
      "延後",
    ],
  ])("finds completion, a rule or the calendar in %s", (what) =>
    expect(found({ what })).toEqual({ ...NONE, completion_rule_or_calendar: true }),
  );

  test("finds a word of health", () => expect(found({ what: "Dentist" })).toEqual({ ...NONE, health: true }));

  test("looks into every text of the entry, and not at the names of the fields", () => {
    const calendar = { what: "Library card", done: null, note: { lines: ["", "move it"] } };
    expect(found(calendar)).toEqual({ ...NONE, completion_rule_or_calendar: true });
    expect(found({ what: "Library card", amount: null, calendar: "", due: "2027-03-01" })).toEqual(NONE);
  });

  test("finds a word with accents, wide letters and characters that nobody sees", () => {
    expect(found({ what: "ｄｏｎｅ" }).completion_rule_or_calendar).toBe(true);
    expect(found({ what: "can\u200bcelled" }).completion_rule_or_calendar).toBe(true);
    expect(found({ what: "80\u200b 元" }).amount).toBe(true);
  });
});
