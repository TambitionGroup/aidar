// L0 forbidden-content scan. The repository and its Actions logs are public.
// It holds general patterns only. A real private value is never listed here, because the list itself would publish it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type Finding = { rule: string; line: number };

const reservedMail = /@(?:[a-z0-9-]+\.)*(?:example|test|invalid|localhost)$|@example\.(?:com|org|net)$|^noreply@/i;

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

type Rule = { rule: string; pattern: RegExp; accept?: (match: string, line: string) => boolean };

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
  { rule: "private-key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  {
    rule: "access-token",
    pattern:
      /\b(?:gh[opsur]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|napi_[a-z0-9]{20,}|sk-[A-Za-z0-9_-]{24,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|GOCSPX-[\w-]{20,}|ya29\.[\w-]{20,})/g,
  },
  { rule: "provider-host", pattern: /\b(?:[\w-]+\.)+(?:neon\.tech|workers\.dev)\b/gi },
  { rule: "database-password", pattern: /\bpostgres(?:ql)?:\/\/[^\s:/@"'`]+:[^\s@"'`]+@/gi },
  { rule: "account-id", pattern: /(?<![0-9a-z])(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{32}(?![0-9a-z])/gi },
  {
    rule: "private-link",
    pattern:
      /\b(?:drive|docs)\.google\.com\/[\w/]*(?:d|folders)\/[\w-]{10,}|\b1drv\.ms\/[\w/!-]{8,}|\bnotes\.granola\.ai\/\S{8,}/gi,
  },
];

export function findForbidden(text: string): Finding[] {
  const findings: Finding[] = [];
  text.split("\n").forEach((line, index) => {
    for (const { rule, pattern, accept } of RULES) {
      for (const match of line.matchAll(pattern)) {
        if (!accept?.(match[0], line)) findings.push({ rule, line: index + 1 });
      }
    }
  });
  return findings;
}

const BINARY = /\.(?:zip|pdf|png|jpe?g|gif|ico|woff2?)$/i;

function main() {
  const list = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  });
  const files = [...new Set(list.split("\0").filter(Boolean))];
  const skipped = files.filter((f) => BINARY.test(f));
  let failures = 0;
  for (const file of files) {
    if (BINARY.test(file)) continue;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue; // deleted in the working tree
    }
    for (const { rule, line } of findForbidden(text)) {
      failures++;
      console.log(`${file}:${line} ${rule}`); // never the value
    }
  }
  console.log(`scanned ${files.length - skipped.length} text files, ${skipped.length} binary files not scanned`);
  if (failures > 0) {
    console.log(`${failures} finding(s)`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
