// Long numbers in free text (Data Design 09, Numbers in words). The Worker runs this over every free text of a tool or a
// route before the digest of the request is made, so such a number reaches no table, receipt, digest or log. It is the last
// net: an assistant is told to leave these numbers out.
import * as z from "zod";
import { textKind } from "./base.ts";

export const MASK_REMOVED = "[removed]";

/** One character for one, so that a place in the folded text is the same place in the text. */
const fold = (text: string): string =>
  text
    .replace(/[\uff10-\uff19]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/[\t\u00a0\u2000-\u200b\u202f\u205f\u2060\u3000\ufeff]/g, " ")
    .replace(/[\u00ad\u2010-\u2015\u2212\ufe63\uff0d]/g, "-");

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const YEAR = "(?:19|20)\\d\\d";
const DAY = "(?:0?[1-9]|[12]\\d|3[01])";
const MONTH_NUMBER = "(?:0?[1-9]|1[0-2])";
const AMOUNT = "(?:[1-9]\\d{0,2}(?:[ ,.]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?";
const CURRENCY = "(?:[$€£¥]|(?:cad|usd|eur|gbp|cny|rmb|jpy|hkd|dollars?|euros?)(?![a-z])|元|加元|美元)";
const PHONE = "(?:tel|telephone|phone|call|cell|mobile|fax|电话|手机|传真|致电)";
const all = (...parts: string[]) => new RegExp(parts.join("|"), "gi");

/** Never a number of an account: an address, an ID of Aidar, a date and a time. */
const FIXED = all(
  "\\b[a-z][a-z0-9+.-]{1,20}:\\/\\/[^\\s<>\"']+",
  "\\bwww\\.[^\\s<>\"']+",
  "(?<![0-9a-f])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![0-9a-f])",
  `(?<![\\d-])${YEAR}-${MONTH_NUMBER}-${DAY}(?!\\d)`,
  `(?<![\\d-])${DAY}-${DAY}-${YEAR}(?!\\d)`,
  `(?<!\\d)${YEAR} ?- ?${YEAR}(?!\\d)`,
  `(?<![a-z])${MONTH} ${DAY}(?:st|nd|rd|th)?,? ${YEAR}(?!\\d)`,
  `(?<!\\d)${DAY}(?:st|nd|rd|th)? ${MONTH},? ${YEAR}(?!\\d)`,
  "(?<!\\d)\\d{1,2}:\\d\\d(?::\\d\\d)?(?!\\d)",
);
/** An amount and a telephone number. They are looked for after the government numbers. */
const COUNTED = all(
  `${CURRENCY} ?${AMOUNT}(?! ?-?\\d)`,
  `(?<![\\d.,-])(?<!\\d )${AMOUNT} ?${CURRENCY}(?! ?\\d)`,
  "(?<![\\d.,-])(?<!\\d )[1-9]\\d{0,2}(?: \\d{3})+[.,]\\d\\d(?!\\d)",
  "\\+\\d{1,3}(?:[ .()-]{0,3}\\d){6,12}(?![ -]?\\d)",
  `(?<![a-z])${PHONE}[^\\d\\n]{0,12}(?:1[ -])?\\(?\\d{3}\\)?[ .-]{0,2}\\d{3}[ .-]?\\d{4}(?![ -]?\\d)`,
  `(?<!\\d)(?<!\\d[ -])(?:1[ -])?\\(?\\d{3}\\)?[ .-]{0,2}\\d{3}[ .-]?\\d{4}(?= {0,2}\\(?${PHONE})`,
);

const OF_A_NUMBER = "(?:\\s|[:：#(.,-]|number|num|no|nr|numéro|id|is|was|号码|号|是|为)";
const GOVERNMENT = "(?:sin|ssn|nas|itin|social (?:insurance|security)|assurance sociale|社会保险|社会安全|社保|工卡)";
const PRIVATE =
  "(?:account|acct|a\\/c|card|policy|member(?:ship)?|client|customer|passport|compte|carte|police|membre|passeport|" +
  "账号|账户|帐号|帐户|银行卡|信用卡|卡号|保单|会员|客户|护照)";
const DIGITS = "\\d(?:[ .-]{0,2}\\d){3,20}";
const beside = (word: string, number: string, more: string) =>
  new RegExp(
    `(?<=(?<![a-z])${word}${OF_A_NUMBER}{0,12}(?:[a-z]{1,3} )?)${number}|${number}(?= {0,2}(?:\\(${word}|is (?:the |my |your |their )?${more}))`,
    "gi",
  );
const TOKEN = "[a-z]{0,12}\\d[a-z0-9]{0,40}";
const NEAR_GOVERNMENT = beside(GOVERNMENT, `(?<!\\d)${DIGITS}(?![a-z0-9])`, GOVERNMENT);
const NEAR_PRIVATE = beside(PRIVATE, `(?<![a-z0-9])(?:[a-z]{1,5}-)?${TOKEN}(?:[ -]${TOKEN}){0,8}(?![a-z0-9])`, PRIVATE);
const THREE_TIMES_THREE = /(?<![a-z0-9])\d{3}([ .-]{0,2})\d{3}\1\d{3}(?![a-z0-9])/gi;
const NINE = /(?<![a-z0-9])(?<!\d[ .-])\d(?:[ .-]?\d){8}(?![a-z0-9])(?![ .-]\d)/gi;
const GROUPS = /(?<!\d)(?<!\d[ -])\d(?:[ -]{0,2}\d){7,60}[a-z0-9]{0,10}/gi;

/** The check digit of a Canadian social insurance number. */
function passes(number: string): boolean {
  let sum = 0;
  [...number.replace(/\D/g, "")].forEach((digit, at) => {
    const value = Number(digit) * (at % 2 === 1 ? 2 : 1);
    sum += value > 9 ? value - 9 : value;
  });
  return sum % 10 === 0;
}

const SEEN = "\u0000";

export function maskText(text: string): string {
  if (!/\d/.test(fold(text))) return text;
  let folded = fold(text);
  const cuts: { from: number; to: number; word: string }[] = [];
  /** Takes a find out of the folded text, so that no later rule looks at it again. */
  const take = (pattern: RegExp, word: (found: string) => string | null) => {
    folded = folded.replace(pattern, (found, ...rest) => {
      const from = rest.find((part) => typeof part === "number") as number;
      const made = word(found);
      if (made === null) return found;
      if (made !== "") cuts.push({ from, to: from + found.length, word: made });
      return SEEN.repeat(found.length);
    });
  };
  const count = (found: string, kind: RegExp) => found.match(kind)?.length ?? 0;
  const shorten = (found: string) => `...${found.slice(-3)}`;

  take(FIXED, () => "");
  take(NEAR_GOVERNMENT, () => MASK_REMOVED);
  take(COUNTED, () => "");
  take(THREE_TIMES_THREE, (found) => (passes(found) ? MASK_REMOVED : null));
  take(NINE, (found) => (passes(found) ? MASK_REMOVED : null));
  take(GROUPS, (found) => (/\d[ -]+\d/.test(found) ? shorten(found) : null));
  take(NEAR_PRIVATE, (found) => (count(found, /[a-z0-9]/gi) >= 6 && count(found, /\d/g) >= 4 ? shorten(found) : null));

  let masked = text;
  for (const { from, to, word } of cuts.sort((a, b) => b.from - a.from))
    masked = masked.slice(0, from) + word + masked.slice(to);
  return masked;
}

type Path = (string | number)[];
// biome-ignore lint/suspicious/noExplicitAny: the inner shapes of a schema are read by their type.
const inside = (schema: z.ZodType): any => (schema as any)._zod.def;
/** What lies in a schema that only wraps another one. */
const inner = (schema: z.ZodType): z.ZodType | undefined => inside(schema).innerType ?? inside(schema).in;

/** The value with its free texts masked, and the path of each one that changed. The value has passed the schema. */
export function maskFreeText<Out>(schema: z.ZodType<Out>, value: Out): { value: Out; masked: Path[] } {
  const masked: Path[] = [];
  const walk = (at: z.ZodType, given: unknown, path: Path): unknown => {
    if (given === null || given === undefined) return given;
    const def = inside(at);
    if (def.type === "string") {
      if (textKind.get(at)?.kind !== "free") return given;
      const limit = (at as z.ZodString).maxLength ?? Number.POSITIVE_INFINITY;
      const text = maskText(given as string).slice(0, limit);
      if (text !== given) masked.push(path);
      return text;
    }
    if (def.type === "object") {
      const parts = Object.entries(given as object).map(([name, part]) => [
        ...[name, def.shape[name] ? walk(def.shape[name], part, [...path, name]) : part],
      ]);
      return Object.fromEntries(parts);
    }
    if (def.type === "array") return (given as unknown[]).map((part, n) => walk(def.element, part, [...path, n]));
    if (def.type === "union") {
      const option = (def.options as z.ZodType[]).find((one) => one.safeParse(given).success);
      return option ? walk(option, given, path) : given;
    }
    const next = inner(at);
    return next ? walk(next, given, path) : given;
  };
  return { value: walk(schema, value, []) as Out, masked };
}

/** The texts of a schema that are neither free, nor typed by a mark, a pattern or a format. There may be none. */
export function unmarkedText(schema: z.ZodType): string[] {
  const found = new Set<string>();
  const walk = (at: z.ZodType, path: string): void => {
    const def = inside(at);
    if (def.type === "string") {
      const { pattern, format } = z.toJSONSchema(at, { unrepresentable: "any" });
      if (!textKind.get(at) && !pattern && !format) found.add(path);
    } else if (def.type === "object") {
      for (const [name, part] of Object.entries(def.shape)) walk(part as z.ZodType, path ? `${path}.${name}` : name);
    } else if (def.type === "array") walk(def.element, `${path}[]`);
    else if (def.type === "union") for (const option of def.options) walk(option, path);
    else {
      const next = inner(at);
      if (next) walk(next, path);
    }
  };
  walk(schema, "");
  return [...found];
}
