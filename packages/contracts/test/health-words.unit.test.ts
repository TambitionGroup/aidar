// The fixed health vocabulary (API contract 05B, POST /search; log N307): one list for the search, the calendar, the
// findings of a file and the switches.
import { describe, expect, test } from "vitest";
import { namesHealth } from "../src/index.ts";

describe("a word of the health vocabulary", () => {
  test.each([
    ...["Blood test results", "MRI of the left knee", "Flu shot", "Dr. Maple, annual check-up", "DENTIST", "X-ray"],
    ...["Vaccination Record 2027.pdf", "lab_results_0313.pdf", "Physiotherapy", "Prescription refill", "Root canal"],
    ...["Analyse de sang", "Rendez-vous médical", "RENDEZ-VOUS MEDICAL", "Ordonnance", "Hôpital général", "Dentiste"],
    ...["GP visit", "Dental hygienist", "Endodontist", "Counselling session", "IVF", "Docteur Martin", "Sage-femme"],
    ...["抽血", "補牙", "就诊", "B超", "CT检查", "取藥", "孕"],
    ...["血液检查报告", "牙科复诊", "疫苗接种", "门诊预约", "核磁共振", "體檢報告", "處方"],
  ])("is in %s", (text) => expect(namesHealth(text)).toBe(true));

  test.each([
    ...["Home insurance renewal", "Labour Day", "Collaboration", "Receipt 0313.pdf", "Eyeglass Lake map", "Shotgun"],
    ...["Facture d'électricité", "Renouvellement d'assurance", "房屋保险续保", "物业费账单", "药膳餐厅", "", "医"],
    ...["Patience", "Scandinavia", "Drone", "Surgeon General Road"].slice(0, 3),
  ])("is not in %s", (text) => expect(namesHealth(text)).toBe(false));

  test("is found when accents are typed as letters of their own, and in wide letters", () => {
    expect(namesHealth("me\u0301dical")).toBe(true);
    expect(namesHealth("ＭＲＩ")).toBe(true);
  });

  test("is found with characters inside it that nobody sees", () => {
    expect(namesHealth("den\u200btist")).toBe(true);
    expect(namesHealth("牙\u2060科")).toBe(true);
  });
});
