// UX-01: themes and densities. The tokens are read from the style sheet itself, so that a changed colour is measured.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DENSITIES, knownDensity, knownTheme, THEMES } from "../src/appearance.ts";
import { parseRoute } from "../src/route.ts";
import { ENTRIES, HEALTH, KNOWLEDGE, SURFACES } from "../src/surfaces.ts";
import { createText } from "../src/text.ts";

const css = readFileSync(resolve(import.meta.dirname, "../src/style.css"), "utf8");
/** The custom properties that the rules with exactly this selector set. */
function tokens(selector: string): Record<string, string> {
  const rules = [...css.matchAll(/(?:^|\n)([^\s@/][^{}]*)\{([^}]*)\}/g)].filter(
    ([, name]) => name?.trim() === selector,
  );
  return Object.fromEntries(
    rules.flatMap(([, , body]) =>
      [...(body ?? "").matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]),
    ),
  );
}
const base = tokens(":root");
const themes = Object.fromEntries(
  THEMES.map((theme) => [theme, { ...base, ...(theme === "classical" ? {} : tokens(`:root[data-theme="${theme}"]`)) }]),
) as Record<(typeof THEMES)[number], Record<string, string>>;

const channel = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    channel(Number.parseInt(hex.slice(at, at + 2), 16) / 255),
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (a: string, b: string) => {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((one, two) => one - two);
  return (high + 0.05) / (low + 0.05);
};

describe("a theme", () => {
  it("is one of the three of the design, and anything else is the first", () => {
    expect(THEMES).toEqual(["classical", "grace", "winter"]);
    expect([knownTheme("winter"), knownTheme("dark"), knownTheme(null)]).toEqual(["winter", "classical", "classical"]);
  });
  // The colours of UX 07.1.
  it.each([
    ["classical", "#163c34", "#f4ebdd", "#735419", "14px", "8px"],
    ["grace", "#263d63", "#fff9eb", "#76560f", "18px", "10px"],
    ["winter", "#244963", "#f2f8fd", "#1f5a82", "12px", "6px"],
  ] as const)("%s has the tokens of the design", (theme, brand, bg, link, radius, small) => {
    const own = themes[theme];
    expect([own["--brand"], own["--bg"], own["--accent-ink"], own["--radius"], own["--radius-small"]]).toEqual([
      ...[brand, bg, link, radius, small],
    ]);
  });
  it.each(THEMES)("%s keeps every pair of text and surface readable", (theme) => {
    const own = themes[theme];
    const pair = (text: string, surface: string, least: number) => ({
      pair: `${text} on ${surface}`,
      enough: contrast(own[`--${text}`] as string, own[`--${surface}`] as string) >= least,
    });
    const surfaces = ["bg", "panel", "panel2"];
    const states = ["red", "amber", "blue", "violet", "green", "gray"];
    const pairs = [
      ...surfaces.flatMap((surface) => [
        ...["ink", "ink2", "accent-ink", ...states].map((text) => pair(text, surface, 4.5)),
        ...["line2", "series", "series-2", "series-3"].map((line) => pair(line, surface, 3)),
      ]),
      ...states.map((state) => pair(state, `${state}-bg`, 4.5)),
      ...["brand", "brand2"].flatMap((surface) => [pair("on-brand", surface, 4.5), pair("on-brand2", surface, 4.5)]),
      ...[pair("accent", "brand", 4.5), pair("accent", "brand2", 3)],
    ];
    expect(pairs.filter(({ enough }) => !enough)).toEqual([]);
  });
});

describe("a density", () => {
  it("is one of three, and anything else is the standard", () => {
    expect(DENSITIES).toEqual(["compact", "standard", "comfortable"]);
    expect([knownDensity("compact"), knownDensity(""), knownDensity(null)]).toEqual([
      "compact",
      "standard",
      "standard",
    ]);
  });
  it("changes spacing and optional lines only, never a size of type", () => {
    const own = ["compact", "comfortable"].map((density) => tokens(`:root[data-density="${density}"]`));
    expect(
      [own[0], tokens(":root"), own[1]].map((set) => [set?.["--row"], set?.["--gap"], set?.["--pad"], set?.["--cell"]]),
    ).toEqual([
      ["44px", "8px", "10px", "50px"],
      ["48px", "10px", "12px", "54px"],
      ["52px", "12px", "14px", "58px"],
    ]);
    for (const set of own)
      expect(Object.keys(set).sort()).toEqual(expect.not.arrayContaining(["--u", "--serif", "--sans"]));
  });
});

describe("the map of the surfaces", () => {
  it("gives every surface one address that opens it, and a name and one sentence in both languages", () => {
    const names = Object.keys(SURFACES) as (keyof typeof SURFACES)[];
    expect(new Set(names.map((name) => SURFACES[name].path)).size).toBe(names.length);
    for (const name of names) {
      const route = parseRoute(new URL(SURFACES[name].path, "https://aidar.test"));
      expect([name, route]).not.toEqual([name, { screen: "notFound" }]);
      if (!SURFACES[name].built) expect(route).toEqual({ screen: "later", surface: name });
      for (const locale of ["en", "zh-CN"] as const) {
        const { t } = createText(locale, "America/Toronto");
        expect([name, t(`s_${name}`).length > 0, t(`about_${name}`).length > 0]).toEqual([name, true, true]);
      }
    }
  });
  it("puts each of them into one list", () => {
    const listed = [...ENTRIES, ...KNOWLEDGE, ...HEALTH];
    expect(new Set(listed).size).toBe(listed.length);
    expect(Object.keys(SURFACES).sort()).toEqual([...listed].sort());
  });
});
