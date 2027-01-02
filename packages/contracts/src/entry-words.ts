// The fixed lists in English and Chinese for what is said in an AI client (Data Design 09, An entry that starts in an AI
// client, rule 12). They are a second net beside the typed fields: a hit lets an entry wait for the person, and no hit
// proves nothing. So a doubtful word is in the list.
import { namesHealth, readable } from "./health-words.ts";

// A word or a sign that says money alone, and one that says it only beside a number.
const MONEY =
  /[$€£¥₩₹₽฿₫₱₿]|(?<![a-z])(?:dollars?|bucks?|euros?|yuan|renminbi|rmb|loonies?|toonies?)(?![a-z])|[美加欧歐日港台澳][元幣币圆圓]|人民[币幣]|英[镑鎊]|台[币幣]/;
const NUMBER =
  "(?:[0-9][0-9.,' ]*|(?:a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|million|few|couple of) )";
const CODE =
  "(?:cad|usd|cny|eur|gbp|jpy|hkd|twd|aud|nzd|chf|sgd|krw|inr|mxn|pounds?|quid|cents?|pence|yen|francs?|won|pesos?|rupees?)";
const BESIDE = new RegExp(
  `(?<![a-z0-9])${NUMBER}[- ]?${CODE}(?![a-z])|(?<![a-z])${CODE}[ :]*[0-9]|[0-9零〇一二两兩三四五六七八九十百千万萬亿億几幾半][ ,.]*(?:[元圆圓块塊镑鎊]|[毛角分][钱錢]|刀(?!具))`,
);

const LATIN = new RegExp(
  `(?<![a-z])(?:${[
    // Completion, and the end of something.
    "done|finished|completed|completion|(?:is|are|was|were|now|all|already) complete|paid|submitted|filed|sent|mailed|signed",
    "returned|renewed|resolved|settled|handled|closed|cancel[a-z]*|took care of|taken care of|picked up|dropped off|no longer",
    "not needed|(?:don't|do not|doesn't|does not) need|already|withdraw[a-z]*|withdrew",
    // Rules, and what comes again.
    "from now on|from today|from then on|going forward|in (?:the )?future|always|never|whenever|every|each (?:time|day|week|month|year)",
    "every ?time|every ?day|daily|weekly|biweekly|monthly|quarterly|yearly|annually|by default|as a rule|rules?",
    "(?:stop|don't|do not|no more) remind[a-z]*",
    // The calendar.
    "calendars?|agenda|appointments?|meetings?|(?:re)?schedul[a-z]*|postpon[a-z]*|move|moved|push(?:ed)? back|br(?:ing|ought) forward",
    "put(?:ting)? off|invit[a-z]*|book (?:a|an|the|my|our|us)|booked|bookings?|reserv[a-z]*",
  ].join("|")})(?![a-z])`,
);
const HAN = new RegExp(
  [
    "完成|[办辦做弄搞][完好定妥]|完了|好了|已|[交付缴繳寄签簽发發还還买買办辦做]了|取消|[结結]束|[关關][闭閉]|撤[销銷回]|作[废廢]|不用了|不需要|不必|不再|不要了|解[决決]了|了[结結]",
    "[从從](?:现在|現在|今天|今|此)|以[后後]|今[后後]|往[后後]|每|[总總]是|一律|一直|永[远遠]|[从從]不|[规規][则則]|默[认認]|[别別]再|(?:不要|[别別]|不用)提醒",
    "日[历曆]|日程|行程|[预預][约約订訂定]|[约約][会會]|[会會][议議]|[开開][会會]|改[期到至在成]|[挪移][到至动動]|推[迟遲]|延[期后後迟遲]|提前[到至]|邀[请請约約]|安排|[订訂][位房座]",
  ].join("|"),
);

export type EntryWords = { health: boolean; amount: boolean; completion_rule_or_calendar: boolean };

const texts = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : value !== null && typeof value === "object"
      ? Object.values(value).flatMap(texts)
      : [];

/** What the fixed lists find in the texts of an entry. The texts go nowhere. */
export function entryWords(fields: unknown): EntryWords {
  const said = texts(fields);
  const any = (test: (wide: string, plain: string) => boolean) =>
    said.some((text) => {
      const { wide, plain } = readable(text);
      return test(wide, plain.replaceAll("\u2019", "'"));
    });
  return {
    health: said.some(namesHealth),
    amount: any((_, plain) => MONEY.test(plain) || BESIDE.test(plain)),
    completion_rule_or_calendar: any((wide, plain) => LATIN.test(plain) || HAN.test(wide)),
  };
}
