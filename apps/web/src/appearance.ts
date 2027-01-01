// The look of UX sections 07 and 08: three themes and three densities. It is a choice of the device, like the language,
// and says nothing about the person. A default is not stored, so that a phone without a choice keeps nothing.
export const THEMES = ["classical", "grace", "winter"] as const;
export type Theme = (typeof THEMES)[number];
export const DENSITIES = ["compact", "standard", "comfortable"] as const;
export type Density = (typeof DENSITIES)[number];
export type Look = { theme: Theme; density: Density };
export const PLAIN: Look = { theme: "classical", density: "standard" };
/** The colour of the header, for the band of the system. The same value stands in the style sheet. */
const BRAND: Record<Theme, string> = { classical: "#163C34", grace: "#263D63", winter: "#244963" };

export const knownTheme = (value: string | null): Theme => THEMES.find((theme) => theme === value) ?? PLAIN.theme;
export const knownDensity = (value: string | null): Density =>
  DENSITIES.find((density) => density === value) ?? PLAIN.density;

export const KEYS = { theme: "aidar.theme", density: "aidar.density", language: "aidar.language" } as const;
/** A device that lets nothing be read has no choice. */
export function kept(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** Null forgets the choice. False when the device did not take it. */
export function keep(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export const readLook = (): Look => ({
  theme: knownTheme(kept(KEYS.theme)),
  density: knownDensity(kept(KEYS.density)),
});
/** Both parts or, when the device is full, none of the new ones. */
export function keepLook(look: Look): boolean {
  const before = readLook();
  const write = (next: Look) =>
    (["theme", "density"] as const).every((part) => keep(KEYS[part], next[part] === PLAIN[part] ? null : next[part]));
  if (write(look)) return true;
  write(before);
  return false;
}

export function applyLook({ theme, density }: Look): void {
  const { dataset } = document.documentElement;
  dataset.theme = theme;
  dataset.density = density;
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", BRAND[theme]);
}
