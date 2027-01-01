// The interface in a real Chromium with the measures of the Owner's phone, against the built Worker (evidence class
// simulation). A physical iPhone is a separate evidence class.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";
import type { Place } from "@aidar/db/testing";
import { type BrowserContext, type Browser as Chromium, chromium, type Page, type Request } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { Browser, listedPerson, placeOf, type Stack } from "../../api/test/stack.ts";
import { ORIGIN, type TestWorker } from "../../api/test/worker.ts";

const { source: AXE } = createRequire(import.meta.url)("axe-core") as { source: string };
const LOCAL = "/opt/pw-browsers/chromium";
/** The screen of an installed app on the phone, with its two bands that the system keeps (UX 02). */
export const SCREEN = { width: 390, height: 844 };
export const SAFE = { top: 47, bottom: 34 };

export type Options = {
  locale?: string;
  scheme?: "light" | "dark";
  type?: number;
  /** A face of the device other than the usual one. A wider one shows what has no room to spare. */
  face?: string;
  worker?: TestWorker;
  chosen?: string;
};
export type Phone = {
  context: BrowserContext;
  page: Page;
  open(path: string): Promise<void>;
  /** Signs in with the buttons of the page. The provider is simulated in place of its own site. */
  /** Returns the address at which the provider was asked. */
  signInWithGoogle(subject: string): Promise<string>;
};

export function usePhone(stack: Stack) {
  const started = new Map<number, Chromium>();
  const contexts: BrowserContext[] = [];
  const problems: string[] = [];
  const browserFor = async ({ port }: TestWorker) => {
    const known = started.get(port);
    if (known) return known;
    const chromiumBrowser = await chromium.launch({
      ...(existsSync(LOCAL) && { executablePath: LOCAL }),
      args: [
        `--host-resolver-rules=MAP aidar.test 127.0.0.1:${port}, MAP * ~NOTFOUND`,
        "--ignore-certificate-errors",
        "--no-proxy-server",
      ],
    });
    started.set(port, chromiumBrowser);
    return chromiumBrowser;
  };
  beforeAll(async () => {
    await browserFor(stack.worker);
  });
  afterEach(async () => {
    await Promise.all(contexts.splice(0).map((context) => context.close()));
    // An exception, or anything that the content security policy stopped, fails the test that caused it.
    expect(problems.splice(0)).toEqual([]);
  });
  afterAll(async () => {
    await Promise.all([...started.values()].map((browser) => browser.close()));
  });

  /** A phone on which this person is signed in, or nobody. */
  return async (person: Browser | null, options: Options = {}): Promise<Phone> => {
    const { locale = "en-CA", scheme = "light", type = 1, face, worker = stack.worker, chosen } = options;
    const browser = await browserFor(worker);
    const context = await browser.newContext({
      ...{ viewport: SCREEN, isMobile: true, hasTouch: true, locale, colorScheme: scheme },
      ...{ timezoneId: "America/Toronto", reducedMotion: "reduce", ignoreHTTPSErrors: true },
    });
    contexts.push(context);
    context.on("page", follow);
    context.setDefaultTimeout(8000);
    if (person) await become(context, person);
    if (chosen) await context.addInitScript((locale) => localStorage.setItem("aidar.language", locale), chosen);
    await context.addInitScript(
      ([top, bottom, factor, sans]) => {
        const dress = () => {
          const { style } = document.documentElement;
          style.setProperty("--safe-top", `${top}px`);
          style.setProperty("--safe-bottom", `${bottom}px`);
          if (factor !== 1) style.fontSize = `${(factor as number) * 100}%`;
          if (sans) style.setProperty("--sans", `"${sans}", sans-serif`);
        };
        // The script runs before the page has an element.
        const watch = new MutationObserver(() => {
          if (!document.documentElement) return;
          watch.disconnect();
          dress();
        });
        watch.observe(document, { childList: true });
      },
      [SAFE.top, SAFE.bottom, type, face],
    );
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(`${error}`));
    page.on("console", (message) => {
      // Chromium writes a line for each answer of 400 and above, also for an expected one.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
        problems.push(message.text());
    });
    const open = async (path: string) => {
      await page.goto(ORIGIN + path);
      await settled(page);
    };
    const signInWithGoogle = async (subject: string) => {
      await context.route("https://accounts.google.com/**", (route) => {
        const location = stack.providers.google.approve(route.request().url(), { subject });
        return route.fulfill({ status: 302, headers: { location } });
      });
      // A route sees the start of a redirect and never its next address, which ends at a host that does not exist here.
      const left = page.waitForEvent("requestfailed", (request) =>
        request.url().startsWith("https://accounts.google.com/"),
      );
      await page.getByRole("link", { name: "Continue with Google" }).tap();
      const asked = (await left).url();
      await page.waitForURL(/^chrome-error:/, { waitUntil: "commit" });
      await page.goto(asked);
      await page.locator("nav.tabs, .panel[role=alert], .line, .account").first().waitFor();
      await settled(page);
      return asked;
    };
    return { context, page, open, signInWithGoogle };
  };
}

/** Puts the session of this person into the jar of the phone. */
export async function become(context: BrowserContext, person: Browser): Promise<void> {
  await context.clearCookies();
  await context.addCookies(
    [...person.cookies].map(([name, value]) => ({
      ...{ name, value, url: ORIGIN, secure: true, httpOnly: true, sameSite: "Lax" as const },
    })),
  );
}

const open = new WeakMap<Page, Set<Request>>();
function follow(page: Page): void {
  const requests = new Set<Request>();
  let next: Request | undefined;
  open.set(page, requests);
  // The icon of the tab is asked for by the browser itself, and its end is not told when another page opens meanwhile.
  page.on("request", (request) => {
    if (!request.url().endsWith("/icon.svg")) requests.add(request);
    if (request.isNavigationRequest()) next = request;
  });
  // The browser does not tell the end of what the page before still loaded when it was left. Nobody waits for that.
  page.on("framenavigated", (frame) => {
    if (!next || frame !== page.mainFrame()) return; // an address that the page only wrote itself
    for (const request of requests) if (request !== next) requests.delete(request);
    next = undefined;
  });
  page.on("requestfinished", (request) => requests.delete(request));
  page.on("requestfailed", (request) => requests.delete(request));
}
/** Waits until the page shows an answer, and until no request was open for a tenth of a second. */
export async function settled(page: Page): Promise<void> {
  await page.locator("main").waitFor();
  const requests = open.get(page);
  const limit = Date.now() + 8000;
  for (let quiet = 0; quiet < 5; quiet += 1) {
    if (requests?.size) quiet = -1;
    if (Date.now() > limit) throw new Error(`the page waits for ${[...(requests ?? [])].map((one) => one.url())}`);
    await pause(20);
  }
  // A page can load two parts at the same time, and a locator that waits may match only one.
  await page.locator("[aria-busy=true]").first().waitFor({ state: "detached" });
}

/** A new person, signed in, with an empty workspace. */
export async function newPerson(stack: Stack): Promise<{ browser: Browser; place: Place }> {
  const browser = new Browser(stack.worker);
  const query = "?zone=America/Toronto&locale=en";
  await browser.fetch(await browser.leaveFor(stack, "google", listedPerson(), undefined, query));
  return { browser, place: await placeOf(browser) };
}
export const tap = async (page: Page, selector: string) => {
  await page.locator(selector).first().tap();
  await settled(page);
};
export const pathOf = (page: Page) => new URL(page.url()).pathname;
export const textOf = (page: Page): Promise<string> => page.locator("body").innerText();

type Finding = { rule: string; targets: string[]; summary: string };
/** The automatic part of WCAG 2.2 AA, with the target size of the design. It cannot replace a reading by a person. */
export async function accessibility(page: Page): Promise<Finding[]> {
  await page.evaluate(AXE);
  return page.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: the library puts itself on the window of the page.
    const { violations } = await (globalThis as any).axe.run(document, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    });
    return violations.map((violation: { id: string; nodes: { target: string[]; failureSummary: string }[] }) => ({
      rule: violation.id,
      targets: violation.nodes.map(({ target }) => target.join(" ")),
      summary: violation.nodes[0]?.failureSummary ?? "",
    }));
  });
}

/** What runs over the edge of the screen, text that is cut off, a word that breaks without a hyphen, a broken figure. */
export const overflow = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const found: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      if (element.closest(".visually-hidden, .skip, .art, svg *")) continue;
      // At the largest sizes the heads of a table are only there for a screen reader: each value carries its own.
      const head = element.closest("thead");
      if (head && getComputedStyle(head).clipPath !== "none") continue;
      // The number of an account is no figure and no word. It takes as many lines as it needs.
      const breaks = element.closest(".account") !== null;
      const { left, right, width } = element.getBoundingClientRect();
      const name = `${element.tagName.toLowerCase()}.${element.className}: ${element.textContent?.slice(0, 40)}`;
      if (width > 0 && (left < -1 || right > wide + 1) && !element.closest(".filters")) found.push(`edge ${name}`);
      // A word may break with a hyphen where the element asks for it. A figure never breaks: its parts read as numbers.
      const words = getComputedStyle(element).hyphens === "auto" ? /\d[\d.,:]*\d/g : /[A-Za-z]{2,}|\d[\d.,:]*\d/g;
      for (const node of element.childNodes)
        for (const word of (node.nodeType === 3 && node.textContent?.matchAll(words)) || []) {
          if (breaks) break;
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const boxes = [...range.getClientRects()];
          // Behind a soft hyphen the first box is the hyphen that the browser drew at the end of the line before.
          if (boxes.length > 1 && node.textContent?.[word.index - 1] === "\u00ad") boxes.shift();
          if (new Set(boxes.map(({ top }) => Math.round(top))).size > 1) found.push(`broken ${word[0]} in ${name}`);
        }
      const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim());
      const { overflowX } = getComputedStyle(element);
      if (own && overflowX !== "visible" && element.scrollWidth > element.clientWidth + 1) found.push(`cut ${name}`);
    }
    return found;
  });

/** What a finger may miss: a target whose middle does not own 44 by 44 points. */
export const smallTargets = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    const sheet = document.querySelector("dialog[open]");
    for (const target of (sheet ?? document).querySelectorAll<HTMLElement>("a, button, input")) {
      if (target.closest(".skip, [hidden]")) continue;
      target.scrollIntoView({ block: "center" });
      const { left, top, width, height } = target.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + height / 2];
      const hits = [
        ...[
          [x - 21, y],
          [x + 21, y],
          [x, y - 21],
          [x, y + 21],
        ],
      ].every(([px, py]) => target.contains(document.elementFromPoint(px as number, py as number)));
      if (!hits) found.push(`${target.textContent?.trim().slice(0, 30)} ${Math.round(width)}x${Math.round(height)}`);
    }
    return found;
  });
