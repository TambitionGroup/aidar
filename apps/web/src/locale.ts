export type Locale = "en" | "zh-CN";
export const LOCALES: Locale[] = ["en", "zh-CN"];

function known(tag: string | null | undefined): Locale | null {
  const language = tag?.toLowerCase().split("-")[0];
  return language === "en" ? "en" : language === "zh" ? "zh-CN" : null;
}
export const bestLocale = (chosen: string | null, account: string | null, browser: readonly string[]): Locale =>
  known(chosen) ?? known(account) ?? browser.map(known).find((locale) => locale !== null) ?? "en";
