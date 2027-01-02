// L0 forbidden-content scan: the gate against private data and secrets (docs/development/Private-Data-Gate.md).
// The repository and its Actions logs are public. This file holds general patterns only. A real private value is never
// listed here, because the list itself would publish it. Output names the place and the rule, never the value.
//   node ops/checks/forbidden-content.ts                        files of the working tree
//   node ops/checks/forbidden-content.ts --commits <revisions>  every line and message that these commits add
//   node ops/checks/forbidden-content.ts --text <file> <name>   one text, such as the description of a pull request
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type Finding = { rule: string; line: number };
type Place = { rule: string; file: string; commit?: string | undefined };

const reservedMail =
  /@(?:[a-z0-9-]+\.)*(?:example|test|invalid|localhost)$|@example\.(?:com|org|net)$|^noreply@|@users\.noreply\.github\.com$/i;

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const digitsOf = (text: string) => text.replace(/\D/g, "");

// Values that tests and examples may use: one repeated digit, a run such as 1234567, and published test cards.
const TEST_CARDS = ["4111111111111111", "4242424242424242", "5555555555554444", "378282246310005"];
const isSampleNumber = (digits: string) =>
  /^(\d)\1*$/.test(digits) ||
  "01234567890123456789".includes(digits) ||
  "98765432109876543210".includes(digits) ||
  ["4111", "4242", ...TEST_CARDS].includes(digits);
const isYear = (digits: string) => /^(?:19|20)\d\d$/.test(digits);

// The tenant that Microsoft publishes for all personal accounts is no secret.
const PUBLIC_UUID = ["9188040d-6c67-4c5b-b112-36a304b66dad"];
const isSampleUuid = (uuid: string) =>
  PUBLIC_UUID.includes(uuid.toLowerCase()) || new Set(uuid.slice(0, 8).toLowerCase()).size <= 2;

const ACCOUNT_WORD = /\b(?:card|visa|mastercard|amex|acct|account|bank|chequing|checking|savings|loan|mortgage)\b/i;
const BANK =
  /\b(?:RBC|Royal Bank|CIBC|BMO|Bank of Montreal|Scotiabank|TD (?:Bank|Canada Trust)|Tangerine|Simplii|EQ Bank|Desjardins|National Bank|HSBC|Wealthsimple|Questrade|Sun Life|Manulife|Canada Life|American Express|Amex|Mastercard|Visa)\b|(?:工商|建设|农业|招商|交通|中国)银行/;
const SYSTEM_WORD =
  /\b(?:version|deploy(?:ment|ed)?|workers?|tenant|directory|client[ _-]?id|app(?:lication)?[ _-]?id|zone|hyperdrive|namespace|database[ _-]?id|subscription|entra|azure|cloudflare|federation|service[ _-]?account|workspace)\b/i;
const PRODUCTION_WORD = /\b(?:production|prod|live (?:system|database))\b|生产|正式环境/i;

type Rule = {
  rule: string;
  pattern: RegExp;
  accept?: (match: string, line: string, groups: string[]) => boolean;
  proseOnly?: true;
};

const RULES: Rule[] = [
  {
    rule: "mail-address",
    pattern: /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi,
    accept: (match) => reservedMail.test(match),
  },
  {
    rule: "government-id",
    pattern: /(?<![\d-])\d{3}([ -])\d{3}\1\d{3}(?![\d-])/g,
    accept: (match) => !luhn(digitsOf(match)),
  },
  {
    rule: "government-id",
    pattern: /(?<![\w-])\d{9}(?![\w-])/g,
    accept: (match, line) => !(/\bSIN\b|social insurance/i.test(line) && luhn(match)),
  },
  {
    rule: "account-ending",
    pattern:
      /(?:\blast[ _-]?(?:4|four)(?:[ _-]?digits?)?(?: (?:of|is|are|the|his|her|their|my|card|account)){0,6}|尾号|末四位|后四位|(?<![a-z0-9])x{2,}|\*{3,}|•{2,})[\s:=#"'`(为是-]{0,5}(\d{4})(?!\d)/gi,
    accept: (match, line, [digits = ""]) =>
      isSampleNumber(digits) || (/^\*/.test(match) && isYear(digits) && !ACCOUNT_WORD.test(line)), // a year in bold
  },
  {
    rule: "account-ending",
    pattern: /\b(?:ending|ends)(?: (?:in|with|on))?[\s:#]{1,3}(\d{4})(?![\d–-])/gi,
    accept: (_match, line, [digits = ""]) => isSampleNumber(digits) || (isYear(digits) && !ACCOUNT_WORD.test(line)),
  },
  {
    rule: "account-ending",
    pattern:
      /(?<![a-z])(?:card|acct|account|chequing|checking|savings|visa|mastercard|amex|loan|mortgage)(?: ?(?:no\.?|number|#))?[ :#(]{1,3}(\d{4})(?![\d-])/gi,
    accept: (_match, _line, [digits = ""]) => isSampleNumber(digits) || isYear(digits),
  },
  {
    rule: "card-number",
    pattern: /(?<![\w.-])(?:[3-6]\d{3}|2[2-7]\d{2})([ -]?)\d{4,6}\1\d{4,5}(?:\1\d{1,4})?(?![\w-])/g,
    accept: (match) => {
      const digits = digitsOf(match);
      return digits.length < 14 || digits.length > 19 || !luhn(digits) || isSampleNumber(digits);
    },
  },
  {
    rule: "account-number",
    pattern:
      /(?:\b(?:account|acct|policy|transit|member(?:ship)?|card|certificate|loan|mortgage|claim|passport|licen[cs]e|health card)[ _-]?(?:no\b\.?|number|num\b|#)|账号|帐号|卡号|保单号)["'`]?\s*[:=#]?\s*["'`]?([A-Z]{0,3}-?\d(?:[ -]?\d){4,})/gi,
    accept: (_match, _line, [value = ""]) => isSampleNumber(digitsOf(value)),
  },
  {
    rule: "health-card",
    pattern: /(?<![\w-])\d{4}([ -])\d{3}\1\d{3}(?:[ -]?[A-Z]{2})?(?![\w-])/g,
    accept: (match) => isSampleNumber(digitsOf(match)),
  },
  {
    rule: "phone-number",
    pattern: /(?<![\w.-])(?:\+?1[ .-]?)?(?:\([2-9]\d{2}\) ?|[2-9]\d{2}[ .-])([2-9]\d{2})[ .-]\d{4}(?![\w-])/g,
    accept: (_match, _line, [exchange]) => exchange === "555",
  },
  {
    rule: "phone-number",
    pattern: /(?<![\w.-])\+1[2-9]\d{2}([2-9]\d{2})\d{4}(?![\w-])/g,
    accept: (_match, _line, [exchange]) => exchange === "555",
  },
  {
    rule: "phone-number",
    pattern: /(?<![\w.+-])(?:\+?86[ -]?)?1[3-9]\d([ -]?)\d{4}\1\d{4}(?![\w-])/g,
    accept: (match) => digitsOf(match).endsWith("13800138000"),
  },
  {
    rule: "postal-code",
    pattern: /(?<![\w#])[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d(?!\w)/g,
    accept: (match) => /^A1A.?1A1$/.test(match),
  },
  {
    rule: "bank-with-figure",
    pattern: /(?:\$|\b(?:CAD|USD|CNY|RMB)|[¥￥])\s?\d[\d,]*(?:\.\d\d)?|\b\d[\d,]*\.\d\d\b|\d 元/g,
    accept: (_match, line) => !BANK.test(line),
  },
  { rule: "private-key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  {
    rule: "access-token",
    pattern:
      /\b(?:gh[opsur]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|napi_[a-z0-9]{20,}|sk-[A-Za-z0-9_-]{24,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|GOCSPX-[\w-]{20,}|ya29\.[\w-]{20,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{5,}|hooks\.slack\.com\/services\/\w+)/g,
  },
  { rule: "access-token", pattern: /(?<![\w.~-])[\w.~-]{3}\dQ~[\w.~-]{31,34}/g }, // client secret of Microsoft Entra
  {
    rule: "assigned-secret",
    pattern:
      /(?:api[_-]?key|secret|token|passw(?:or)?d|credential)["'`]?\s*[:=]\s*["'`]?([A-Za-z0-9_/+=-]{20,})(?![\w.(])/gi,
    accept: (_match, _line, [value = ""]) => digitsOf(value).length < 3 || new Set(value).size < 12,
  },
  {
    rule: "provider-host",
    pattern: /\b(?:[\w-]+\.)+(?:neon\.tech|workers\.dev)\b/gi,
    accept: (match) => match === "console.neon.tech", // the same for every customer
  },
  {
    rule: "provider-id",
    pattern: /(?<![\w-])(?:br|ep)-[a-z]+-[a-z]+-([a-z0-9]{8,})(?![a-z0-9])/g,
    accept: (_match, _line, [id]) => id === "a1b2c3d4",
  },
  {
    rule: "provider-id",
    pattern: /(?<![\w-])[a-z]{3,}-[a-z]{3,}-(\d{8})(?![\w-])/g,
    accept: (_match, _line, [id = ""]) => isSampleNumber(id) || /^20\d\d[01]\d[0-3]\d$/.test(id),
  },
  { rule: "provider-id", pattern: /\b(?:fdrl|svac|wrkspc)_[A-Za-z0-9]{12,}/g },
  {
    rule: "deployment-id",
    pattern: /(?<![\w-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\w-])/gi,
    accept: (match, line) => isSampleUuid(match) || !SYSTEM_WORD.test(line),
  },
  {
    rule: "deployment-id",
    pattern: /(?<![\w-])[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\w-])/gi,
    accept: (match, line) => isSampleUuid(match) || SYSTEM_WORD.test(line), // found by the rule above
    proseOnly: true,
  },
  {
    rule: "deployment-id",
    pattern: /\b(?:version|deployment)(?: id)?[ :=`"]{1,4}(?=[0-9]*[a-f])(?=[a-f]*[0-9])[0-9a-f]{8}(?![\w-])/gi,
  },
  { rule: "database-password", pattern: /\bpostgres(?:ql)?:\/\/[^\s:/@"'`]+:[^\s@"'`]+@/gi },
  { rule: "account-id", pattern: /(?<![0-9a-z])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{32}(?![0-9a-z])/gi },
  {
    rule: "private-link",
    pattern:
      /\b(?:drive|docs)\.google\.com\/[\w/]*(?:d|folders)\/[\w-]{10,}|\b1drv\.ms\/[\w/!-]{8,}|\bnotes\.granola\.ai\/\S{8,}/gi,
  },
  {
    rule: "production-status",
    pattern:
      /\b(?:backups?|restores?)\b[^.|]{0,60}\b(?:succeeded|passed|failed|completed|verified|successful)\b|(?<!\b(?:above|below|over|under|than|most|least|to|of) )\b[1-9][\d,]* (?:rows?|records?|users?|accounts?|transactions?|documents?|statements?|households?)\b|\b(?:incident|outage|data loss)\b[^|]{0,60}\b20\d\d-\d\d|备份[^。|]{0,20}(?:成功|失败|通过|完成)|[1-9]\d* ?(?:条|笔)(?:记录|数据|交易)|事故/gi,
    accept: (_match, line) => !PRODUCTION_WORD.test(line),
    proseOnly: true,
  },
];

const PROSE = /(?:\.(?:md|txt|csv|log|html?)|^\([^)]*\))$/i;

/** `file` decides only whether the rules for prose apply. Without it they do not. */
export function findForbidden(text: string, file = ""): Finding[] {
  const prose = PROSE.test(file);
  const findings: Finding[] = [];
  text.split("\n").forEach((line, index) => {
    for (const { rule, pattern, accept, proseOnly } of RULES) {
      if (proseOnly && !prose) continue;
      for (const match of line.matchAll(pattern)) {
        if (!accept?.(match[0], line, match.slice(1))) findings.push({ rule, line: index + 1 });
      }
    }
  });
  return findings;
}

// Exports, mail, recordings, databases and key files hold real data by their nature, whatever a pattern finds in them.
const PRIVATE_TYPE =
  /\.(?:eml|msg|mbox|pst|ics|vcf|xlsx?|xlsm|docx?|pptx?|ofx|qfx|qbo|heic|mov|mp[34]|m4a|wav|har|log|sqlite3?|db|dump|bak|key|p12|pfx|jks|tfstate)$|(?:^|\/)(?:\.env|\.dev\.vars)(?:\.[^/]*)?$/i;
const BINARY = /\.(?:zip|gz|7z|pdf|png|jpe?g|gif|webp|ico|woff2?)$/i;

/** Rules broken by the name of a file. */
export function findInPath(file: string): string[] {
  const rules = findForbidden(file).map(({ rule }) => rule);
  return PRIVATE_TYPE.test(file) ? [...rules, "private-file-type"] : rules;
}

type Accepted = { rule: string; path: RegExp; commit: string };

/** Lines of `rule | path | commit or * | reason`. In a path, * stands for a part of one folder level, ** for any. */
export function parseAccepted(text: string): Accepted[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const [rule, path, commit, reason] = line.split("|").map((part) => part.trim());
      if (!rule || !path || !commit || !reason || !/^(?:\*|[0-9a-f]{7,40})$/.test(commit)) {
        throw new Error("accepted-findings.txt: a line needs rule | path | commit or * | reason");
      }
      const source = path
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*|\*/g, (star) => (star === "**" ? ".*" : "[^/]*"));
      return { rule, path: new RegExp(`^${source}$`), commit };
    });
}

export function isAccepted(list: Accepted[], { rule, file, commit }: Place): boolean {
  return list.some(
    (entry) =>
      entry.rule === rule && entry.path.test(file) && (entry.commit === "*" || commit?.startsWith(entry.commit)),
  );
}

const ACCEPTED_FILE = "ops/checks/accepted-findings.txt";

/** The list of the scanned version, and the list beside this script, which can come from another version. */
function readAccepted(): Accepted[] {
  const files = [ACCEPTED_FILE, join(dirname(fileURLToPath(import.meta.url)), "accepted-findings.txt")];
  return files.filter((file) => existsSync(file)).flatMap((file) => parseAccepted(readFileSync(file, "utf8")));
}

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "core.quotepath=off", ...args], { encoding: "utf8", maxBuffer: 2 ** 29 });

const accepted: Accepted[] = [];
let failures = 0;

/** A name of a file or folder can itself be private. */
function printable(file: string): string {
  const clean = file
    .split("/")
    .map((name) => (findForbidden(name).length > 0 ? "(private name)" : name))
    .join("/");
  return findForbidden(clean).length > 0 ? "(private name)" : clean;
}

function report(place: Place, line?: number) {
  if (isAccepted(accepted, place)) return;
  failures++;
  const file = printable(place.file);
  const commit = place.commit ? `${place.commit.slice(0, 10)} ` : "";
  console.log(`${commit}${file}${line ? `:${line}` : ""} ${place.rule}`);
}

function reportText(text: string, file: string, commit?: string, firstLine = 1) {
  for (const { rule, line } of findForbidden(text, file)) report({ rule, file, commit }, firstLine + line - 1);
}

function scanFiles() {
  const files = [
    ...new Set(git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean)),
  ].filter((file) => lstatSync(file, { throwIfNoEntry: false })?.isFile()); // not deleted, and no link
  for (const file of files) {
    for (const rule of findInPath(file)) report({ rule, file });
    const content = readFileSync(file);
    if (BINARY.test(file) || content.includes(0)) report({ rule: "binary-file", file });
    else reportText(content.toString("utf8"), file);
  }
  console.log(`scanned ${files.length} files`);
}

function scanCommits(revisions: string[]) {
  const commits = git("rev-list", ...revisions, "--")
    .split("\n")
    .filter(Boolean);
  for (const commit of commits) {
    reportText(git("show", "-s", "--format=%B", commit), "(commit message)", commit);
    reportText(git("show", "-s", "--format=%ae%n%ce", commit), "(commit author)", commit);
    // --remerge-diff: of a merge, only what its resolution changed. The merged commits are scanned themselves.
    const show = (...args: string[]) =>
      git("show", "--format=", "--remerge-diff", "--no-renames", "--diff-filter=d", ...args, commit);
    const status = show("--name-status", "-z").split("\0").filter(Boolean);
    // Status and name take turns. A change of type (T) stands twice in the patch: the old file goes, the new one comes.
    const files = status.flatMap((name, i) => (i % 2 === 0 ? [] : status[i - 1] === "T" ? [name, name] : [name]));
    if (files.length === 0) continue;
    for (const file of new Set(files)) for (const rule of findInPath(file)) report({ rule, file, commit });
    scanPatch(show("--no-color", "--no-ext-diff", "--no-textconv", "--unified=0"), files, commit);
  }
  console.log(`scanned ${commits.length} commits`);
}

/** Added lines of one commit. Hunk headers say how many lines follow, so no content is taken for a header. */
function scanPatch(patch: string, files: string[], commit: string) {
  const lines = patch.split("\n");
  let position = -1; // git lists the names in the order of the patch
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.startsWith("diff --git ")) {
      position++;
      const file = files[position] ?? "";
      if (BINARY.test(file)) report({ rule: "binary-file", file, commit });
    }
    const file = files[position] ?? "";
    if (/^Binary files .* differ$/.test(line) && !BINARY.test(file)) report({ rule: "binary-file", file, commit });
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk) continue;
    let left = Number(hunk[1] ?? 1) + Number(hunk[3] ?? 1);
    const added: string[] = [];
    while (left > 0 && i + 1 < lines.length) {
      const next = lines[++i] ?? "";
      if (next.startsWith("\\")) continue; // "\ No newline at end of file"
      left--;
      if (next.startsWith("+")) added.push(next.slice(1));
    }
    if (!BINARY.test(file)) reportText(added.join("\n"), file, commit, Number(hunk[2]));
  }
  if (position !== files.length - 1) throw new Error(`${commit}: the patch does not match its list of files`);
}

function main([mode, ...args]: string[]) {
  accepted.push(...readAccepted());
  if (mode === undefined) scanFiles();
  else if (mode === "--commits" && args.length > 0) scanCommits(args);
  else if (mode === "--text" && args.length === 2) reportText(readFileSync(args[0] ?? "", "utf8"), `(${args[1]})`);
  else throw new Error("use no argument, --commits <revisions> or --text <file> <name>");
  if (failures > 0) {
    console.log(`${failures} finding(s)`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href)
  main(process.argv.slice(2));
