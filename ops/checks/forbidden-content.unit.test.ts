import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findForbidden, findInPath, isAccepted, parseAccepted } from "./forbidden-content.ts";

// Every sample is assembled at run time, so that this file itself passes the scan.
const j = (...parts: string[]) => parts.join("");
const rules = (text: string, file?: string) => findForbidden(text, file).map((f) => f.rule);

describe("forbidden-content scan", () => {
  it.each([
    ["mail address outside the reserved example domains", j("jane.roe", "@", "mailhost.ca"), "mail-address"],
    ["government number with a valid check digit, spaced", j("046", " 454", " 286"), "government-id"],
    ["government number with dashes", j("046", "-454-", "286"), "government-id"],
    ["private key block", j("-----BEGIN ", "PRIVATE KEY-----"), "private-key"],
    ["GitHub token", j("ghp_", "a1B2c3D4e5F6g7H8i9J0a1B2c3D4e5F6g7H8"), "access-token"],
    ["Neon API key", j("napi_", "a1b2c3d4e5f6g7h8i9j0a1b2c3d4e5f6"), "access-token"],
    ["Neon host", j("ep-quiet-lake-a1b2c3d4", ".us-east-2.aws.", "neon.tech"), "provider-host"],
    ["workers.dev host", j("aidar-test.someone", ".workers", ".dev"), "provider-host"],
    [
      "database address with a password",
      j("postgres", "://aidar_app:", "s3cretvalue", "@db.internal/aidar"),
      "database-password",
    ],
    ["32 digit hexadecimal account ID", j("account_id: ", "0123456789abcdef", "0123456789abcdef"), "account-id"],
    ["Google Drive link", j("https://drive.google", ".com/file/d/1AbCdEfGhIjKlMnOpQrStUv"), "private-link"],
  ])("finds: %s", (_name, text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it.each([
    ["reserved example address", "alex@example.com and mia@home.example"],
    ["commit co-author address", "noreply@anthropic.com"],
    ["nine digits that fail the check digit", "046 454 287"],
    ["local database address without a password", "postgres://aidar_app@127.0.0.1:54318/aidar"],
    ["package scope", "@aidar/contracts@0.0.0"],
    ["SHA-256 digest", "sha256:ab49524d18df7200b74ac9a475e1db6297fc1eb57da4c214c63d10ecc4b754fa"],
    ["git commit", "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"],
  ])("accepts: %s", (_name, text) => {
    expect(rules(text)).toEqual([]);
  });

  it("reports the line but never the value", () => {
    const secret = j("ghp_", "a1B2c3D4e5F6g7H8i9J0a1B2c3D4e5F6g7H8");
    const [finding] = findForbidden(`first\nsecond ${secret}`);
    expect(finding).toEqual({ rule: "access-token", line: 2 });
  });
});

// Every value below is invented. None belongs to a person, an account or a deployment.
describe("personal and financial values", () => {
  it.each([
    ["last four digits of a card", j("Visa ending in ", "5", "827"), "account-ending"],
    ["last four digits after a mask", j("chequing ****", "5", "827"), "account-ending"],
    ["last four digits in data", j('"last4": "', "5", '827"'), "account-ending"],
    ["last four digits in a sentence", j("the last 4 digits of the card are ", "5", "827"), "account-ending"],
    ["last four digits in Chinese", j("\u5c3e\u53f7", "5", "827"), "account-ending"],
    ["last four digits that look like a year", j("card ending ", "20", "31"), "account-ending"],
    ["masked digits that look like a year", j("Visa ****", "20", "31"), "account-ending"],
    ["short account label", j("savings ", "5", "827"), "account-ending"],
    ["whole card number", j("4539 1488", " 0343 6467"), "card-number"],
    ["Mastercard number of the 2-series", j("2223 0031", " 2200 3222"), "card-number"],
    ["account number with a label", j("Account number: ", "00482", "-7719365"), "account-number"],
    ["policy number with a label", j("policy no. ", "GX", "7719365"), "account-number"],
    ["health card number", j("5584", "-486-", "674", "-YM"), "health-card"],
    ["telephone number", j("(416) ", "967", "-1111"), "phone-number"],
    ["telephone number without separators", j("+1204", "967", "1111"), "phone-number"],
    ["Chinese mobile number", j("138", "1234", "7719"), "phone-number"],
    ["Canadian postal code", j("M4B", " 1B3"), "postal-code"],
    ["postal code without the space", j("M4B", "1B3"), "postal-code"],
    ["bank beside an amount", j("RB", "C balance $", "12,345.67"), "bank-with-figure"],
  ])("finds: %s", (_name, text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it.each([
    ["reserved endings for tests", "Card ending 1234, record ending 0000, xxxx-1111, card 4111"],
    ["a year after the word ends", "the plan ends 2031 and the lease ending 2029"],
    ["a range of migration numbers", "steps ending in 0080–0082"],
    ["bold year", "**2027** and ***2027***"],
    ["published test card number", "4111 1111 1111 1111"],
    ["largest safe integer", "9007199254740991"],
    ["ascending account number", "account number: 12-3456-7"],
    ["fictional telephone number", "416-555-0142, +1 (416) 555-0123 and +14165550123"],
    ["mobile number known as a sample", "+86 138 0013 8000"],
    ["sample postal code", "A1A 1A1 and A1A1A1"],
    ["hexadecimal colour", "#C6D9E6"],
    ["bank without a figure", "Statements of RBC are read from the mailbox"],
    ["date and time", "2027-01-02T17:37:19Z 2027-01-02 17:37"],
  ])("accepts: %s", (_name, text) => {
    expect(rules(text, "docs/a.md")).toEqual([]);
  });
});

describe("identifiers of the running system", () => {
  const uuid = j("3f0c9a7e", "-52d1-4b8e-", "9c46-a1d27be0", "5f93");
  it.each([
    ["Neon branch", j("br-", "winter-field-", "k7x2m9qd"), "provider-id"],
    ["Neon endpoint without its host", j("ep-", "winter-field-", "k7x2m9qd"), "provider-id"],
    ["Neon project", j("winter-field-", "48", "213977"), "provider-id"],
    ["Claude Console identifier", j("wrkspc", "_01AbCdEfGhIjKlMn"), "provider-id"],
    ["Worker version", `Current Version ID: ${uuid}`, "deployment-id"],
    ["Microsoft tenant", `tenant = "${uuid}"`, "deployment-id"],
    ["short Worker version", j("version ", "3f0c9a7e"), "deployment-id"],
  ])("finds: %s", (_name, text, rule) => {
    expect(rules(text, "a.ts")).toContain(rule);
  });

  it("finds any unexplained UUID in a document, and not in code", () => {
    expect(rules(`| live | ${uuid} |`, "docs/a.md")).toContain("deployment-id");
    expect(rules(`const requestKey = "${uuid}";`, "a.ts")).toEqual([]);
  });

  it.each([
    ["sample identifiers", "ep-sample-hill-a1b2c3d4 br-sample-hill-a1b2c3d4 sample-shadow-12345678"],
    ["published address of the Neon API", "https://console.neon.tech/api/v2"],
    ["name with a date", "aidar-release-20270102"],
    ["invented tenant", 'tenant: "11111111-2222-4333-8444-5555555555ab"'],
    ["Microsoft's published tenant of personal accounts", "tenant 9188040d-6c67-4c5b-b112-36a304b66dad"],
  ])("accepts: %s", (_name, text) => {
    expect(rules(text, "docs/a.md")).toEqual([]);
  });
});

describe("secrets without a known form", () => {
  it.each([
    ["assigned secret", j("client_secret: ", "'aZ8q", "L0vR3tY7uW1xC5nB'"), "assigned-secret"],
    [
      "Microsoft Entra client secret",
      j("client_secret=aB3", "8Q~", "xY7.kLmN2pQrS4tUvW6zAbC8dEfG0hJkLm"),
      "access-token",
    ],
    ["JSON web token", j("eyJhbGciOiJIUzI1NiJ9", ".eyJzdWIiOiIxMjM0NTY3ODkwIn0", ".c2lnbmF0dXJl"), "access-token"],
  ])("finds: %s", (_name, text, rule) => {
    expect(rules(text)).toContain(rule);
  });

  it.each([
    ["name of a variable", "token = request.headers.authorization"],
    ["reference to a stored secret", j("ANTHROPIC_WORKSPACE_ID: $", "{{ secrets.ANTHROPIC_WORKSPACE_ID }}")],
    ["words", 'secret: "inside_exclusion_of_the_folder"'],
  ])("accepts: %s", (_name, text) => {
    expect(rules(text)).toEqual([]);
  });
});

describe("state of production in prose", () => {
  it.each([
    ["backup result", "The production backup of last night failed."],
    ["record count", "Production now holds 1,204 transactions."],
    ["incident", "Production incident on 2027-03-04: sign-in was down."],
    ["backup result in Chinese", "\u751f\u4ea7\u5907\u4efd\u5df2\u6210\u529f"],
  ])("finds: %s", (_name, text) => {
    expect(rules(text, "docs/handover.md")).toContain("production-status");
  });

  it("accepts a limit and a plan", () => {
    expect(rules("Unverified production client: capped above 100 users.", "docs/a.md")).toEqual([]);
    expect(rules("It needs more than 50 records, before live data.", "docs/a.md")).toEqual([]);
  });

  it("accepts a rule about production, and the same words in code", () => {
    expect(rules("Production deployment needs the yes of the Owner.", "docs/a.md")).toEqual([]);
    expect(rules("// production holds 1,204 transactions", "a.ts")).toEqual([]);
  });
});

describe("kinds of files", () => {
  it.each([
    "a/statement.xlsx",
    "mail.eml",
    "run.log",
    "contacts.vcf",
    "photo.HEIC",
    "x/.env",
    ".dev.vars.test",
    "k.p12",
  ])("finds: %s", (file) => expect(findInPath(file)).toContain("private-file-type"));
  it("finds a private value in a file name", () => {
    expect(findInPath(j("docs/Visa ending ", "5", "827.md"))).toContain("account-ending");
  });
  it.each(["docs/a.md", "apps/web/src/a.tsx", "ops/db/migrations/0001.sql", "keys.pub.pem", "environment.ts"])(
    "accepts: %s",
    (file) => expect(findInPath(file)).toEqual([]),
  );
});

describe("accepted findings", () => {
  const list = parseAccepted(
    [
      "# comment",
      "",
      "binary-file | docs/rc5/*.pdf | * | published design",
      "mail-address | docs/a.md | abc1234 | old",
    ].join("\n"),
  );
  it("accepts only the named rule, path and commit", () => {
    expect(isAccepted(list, { rule: "binary-file", file: "docs/rc5/a.pdf" })).toBe(true);
    expect(isAccepted(list, { rule: "binary-file", file: "docs/rc5/x/a.pdf" })).toBe(false);
    expect(isAccepted(list, { rule: "card-number", file: "docs/rc5/a.pdf" })).toBe(false);
    expect(isAccepted(list, { rule: "mail-address", file: "docs/a.md", commit: "abc1234def" })).toBe(true);
    expect(isAccepted(list, { rule: "mail-address", file: "docs/a.md", commit: "fff1234def" })).toBe(false);
    expect(isAccepted(list, { rule: "mail-address", file: "docs/a.md" })).toBe(false);
  });
  it.each([
    "binary-file | docs/a.pdf | *",
    "binary-file | docs/a.pdf | * | ",
    "mail-address | docs/a.md | abc | short",
  ])("refuses an incomplete line: %s", (line) => expect(() => parseAccepted(line)).toThrow());
});

describe("command line", () => {
  const script = fileURLToPath(new URL("./forbidden-content.ts", import.meta.url));
  const phone = j("(416) ", "967", "-1111");
  let dir = "";
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args],
      {
        cwd: dir,
        encoding: "utf8",
      },
    ).trim();
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", message);
    return git("rev-parse", "HEAD");
  };
  const scan = (...args: string[]) => {
    try {
      return { code: 0, out: execFileSync(process.execPath, [script, ...args], { cwd: dir, encoding: "utf8" }) };
    } catch (error) {
      const { status, stdout } = error as { status: number; stdout: string };
      return { code: status, out: stdout };
    }
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "scan-"));
    git("init", "-q", "-b", "main");
    writeFileSync(join(dir, "a.md"), "first\n");
    commit("start");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("passes clean files", () => {
    expect(scan().code).toBe(0);
    expect(scan("--commits", "HEAD").code).toBe(0);
  });

  it("finds a value that a later commit removed, and names commit, file and line only", () => {
    const base = git("rev-parse", "HEAD");
    writeFileSync(join(dir, "a.md"), `first\nsecond\ncall ${phone}\n`);
    const bad = commit("add");
    writeFileSync(join(dir, "a.md"), "first\n");
    commit("remove");
    expect(scan().code).toBe(0);
    const { code, out } = scan("--commits", "HEAD", "--not", base);
    expect(code).toBe(1);
    expect(out).toContain(`${bad.slice(0, 10)} a.md:3 phone-number`);
    expect(out).not.toContain("967");
  });

  it("finds a value in a commit message", () => {
    commit(`note\n\ncall ${phone}`);
    const { code, out } = scan("--commits", "HEAD", "--not", "HEAD~1");
    expect(code).toBe(1);
    expect(out).toContain("(commit message):3 phone-number");
  });

  it("finds a value that only the resolution of a merge adds", () => {
    git("checkout", "-q", "-b", "side");
    writeFileSync(join(dir, "b.md"), "side\n");
    commit("side");
    git("checkout", "-q", "main");
    writeFileSync(join(dir, "c.md"), "main\n");
    commit("main");
    git("merge", "-q", "--no-commit", "--no-ff", "side");
    writeFileSync(join(dir, "b.md"), `side\n${phone}\n`);
    commit("merge");
    expect(scan("--commits", "HEAD", "--not", "main~1", "side").out).toContain("b.md:2 phone-number");
  });

  it("names the right file when a commit changes several", () => {
    writeFileSync(join(dir, "a.md"), "changed\n");
    writeFileSync(join(dir, "b é.md"), `${phone}\n`);
    writeFileSync(join(dir, "c.md"), "diff --git a/x b/x\n");
    commit("several");
    const { out } = scan("--commits", "HEAD", "--not", "HEAD~1");
    expect(out).toContain("b é.md:1 phone-number");
    expect(out).toContain("1 finding(s)");
  });

  it("does not take an added line that looks like a file header for one", () => {
    writeFileSync(join(dir, "a.md"), `first\n++ b/other.md\n${phone}\n`);
    commit("header");
    expect(scan("--commits", "HEAD", "--not", "HEAD~1").out).toContain("a.md:3 phone-number");
  });

  it("finds a file that it cannot read, until the list accepts it", () => {
    writeFileSync(join(dir, "picture.png"), Buffer.from([137, 80, 78, 71, 0, 1, 2]));
    commit("picture");
    expect(scan().out).toContain("picture.png binary-file");
    expect(scan("--commits", "HEAD").out).toContain("picture.png binary-file");
    execFileSync("mkdir", ["-p", join(dir, "ops/checks")]);
    writeFileSync(join(dir, "ops/checks/accepted-findings.txt"), "binary-file | *.png | * | drawn for the test\n");
    expect(scan().code).toBe(0);
    expect(scan("--commits", "HEAD").code).toBe(0);
  });

  it("does not repeat a private file name", () => {
    writeFileSync(join(dir, j("Visa ending ", "5", "827.md")), "x\n");
    commit("name");
    const { code, out } = scan();
    expect(code).toBe(1);
    expect(out).not.toContain(j("5", "827"));
    expect(scan("--commits", "HEAD").out).not.toContain(j("5", "827"));
  });

  it("does not repeat a private folder name", () => {
    const folder = j("jane.roe", "@", "mailhost.ca");
    execFileSync("mkdir", ["-p", join(dir, "mail", folder)]);
    writeFileSync(join(dir, "mail", folder, "notes.md"), "x\n");
    const { code, out } = scan();
    expect(code).toBe(1);
    expect(out).toContain("mail/(private name)/notes.md mail-address");
    expect(out).not.toContain("jane");
  });

  it("finds a private mail address of the author of a commit", () => {
    git("config", "user.name", "t");
    git("commit", "-q", "--allow-empty", "--author", `t <${j("jane.roe", "@", "mailhost.ca")}>`, "-m", "x");
    expect(scan("--commits", "HEAD", "--not", "HEAD~1").out).toContain("(commit author):1 mail-address");
  });

  it("reads a commit that turns a file into a link", () => {
    rmSync(join(dir, "a.md"));
    symlinkSync("elsewhere", join(dir, "a.md"));
    writeFileSync(join(dir, "b.md"), `${phone}\n`);
    commit("type");
    expect(scan("--commits", "HEAD", "--not", "HEAD~1").out).toContain("b.md:1 phone-number");
  });

  it("scans a text given as a file, such as the description of a pull request", () => {
    writeFileSync(join(dir, "body"), `title\n${phone}\n`);
    const { code, out } = scan("--text", "body", "pull request text");
    expect(code).toBe(1);
    expect(out).toContain("(pull request text):2 phone-number");
  });

  it("passes over a link to a folder", () => {
    symlinkSync(tmpdir(), join(dir, "link"));
    commit("link");
    expect(scan().code).toBe(0);
  });

  it("fails when git cannot read the commits", () => {
    expect(scan("--commits", "no-such-branch").code).not.toBe(0);
    expect(scan("--unknown").code).not.toBe(0);
  });
});
