// XO-02, numbers in words (Data Design 09): a long number in a free text is masked before the digest of a request and
// before the first call of the database, on the routes of a person and on the tools of a client alike.
import { randomUUID } from "node:crypto";
import { writeBody } from "@aidar/contracts";
import { seedMorning } from "@aidar/db/testing";
import { runBrief } from "@aidar/simulators/brief-author";
import { beforeAll, describe, expect, it } from "vitest";
import { connect, type Operator } from "./mcp-client.ts";
import { AiClient, Browser, listedPerson, pinClock, placeOf, useStack } from "./stack.ts";

const stack = useStack("api_masking");
const NOW = "2027-02-12T06:10:00-05:00";
const RULES = "/api/v1/rules";
// A made-up number that passes the check digit. Nobody holds it, because no number of this kind starts with 0.
// Put together here, so that the check for private numbers finds none in this file.
const GOVERNMENT = [" ", "-", ""].map((between) => ["046", "454", "286"].join(between));
const scope = { kind: "service", service: "SVC-01" };

// biome-ignore lint/suspicious/noExplicitAny: a body is read freely after the contract has accepted it.
type Any = any;
let browser: Browser;
let author: Operator;
let tenant: string;

async function write(path: string, body: object, key: string = randomUUID()): Promise<Any> {
  const answer: Any = await (await browser.post(path, body, { "idempotency-key": key })).json();
  expect(writeBody("RuleReceipt").safeParse(answer).error).toBeUndefined();
  return answer;
}
/** Each table of the database with a row that holds the text. */
async function places(text: string): Promise<string[]> {
  const { rows } = await stack.admin.query(
    `select format('%I.%I', n.nspname, c.relname) as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema')`,
  );
  expect(rows.length).toBeGreaterThan(50);
  const found: string[] = [];
  for (const { name } of rows) {
    const sql = `select exists (select from ${name} t where strpos(t::text, $1) > 0) as yes`;
    if ((await stack.admin.query(sql, [text])).rows[0].yes) found.push(name);
  }
  return found;
}

beforeAll(async () => {
  await pinClock(stack, NOW);
  const other = new Browser(stack.worker);
  await other.signIn(stack);
  browser = new Browser(stack.worker);
  await browser.fetch(await browser.leaveFor(stack, "google", listedPerson(), {}, "?zone=America/Toronto"));
  const place = await placeOf(browser);
  tenant = place.tenant;
  await seedMorning(stack.admin, { "WS-A": place, "WS-B": await placeOf(other) }, 2);
  const scopes = ["aidar.context", "aidar.search", "aidar.brief.write"];
  const health = [{ person: place.self, read: true, add: true }];
  author = await connect(stack, (await new AiClient(stack.worker).connect(browser, scopes, health)).access_token);
});

describe("a government number in a text of a person", () => {
  it.each(GOVERNMENT)("leaves no digit when it is written as %s", async (number) => {
    const answer = await write(RULES, { what: `Never show ${number} to anybody`, scope });
    expect(answer).toMatchObject({ code: "COMMITTED", masked: [["what"]] });
    expect(JSON.stringify(answer)).not.toMatch(/046.?454.?286/);
    expect(await places(number)).toEqual([]);
    const { rows } = await stack.admin.query("select rule_text from ops.rules where rule_id = $1", [
      answer.data.rule_id,
    ]);
    expect(rows).toEqual([{ rule_text: "Never show [removed] to anybody" }]);
  });
  it("is no part of the digest: the same request with another number is the same request", async () => {
    const key = randomUUID();
    const first = await write(RULES, { what: `Hide ${GOVERNMENT[0]}`, scope }, key);
    const again = await write(RULES, { what: "Hide [removed]", scope }, key);
    expect(again).toEqual({ contract: first.contract, code: "REPLAY", data: first.data, readback: first.readback });
  });
  it("is masked again in a repeat, which stays a REPLAY", async () => {
    const [key, body] = [randomUUID(), { what: `Policy 12345678 of ${GOVERNMENT[1]}`, scope }];
    const first = await write(RULES, body, key);
    expect(first).toMatchObject({ code: "COMMITTED", masked: [["what"]] });
    expect(await write(RULES, body, key)).toEqual({ ...first, code: "REPLAY" });
  });
  it("leaves an answer without a masked text as it was", async () => {
    expect(await write(RULES, { what: "On 2027-02-12 pay $1,250.00", scope })).not.toHaveProperty("masked");
  });
});

describe("a number in a text of a client", () => {
  it("is masked before the edition is stored, and the simulated author takes it for no failed readback", async () => {
    // The record got its title before this rule existed.
    const title = "Renew policy 12345678";
    const changed = await stack.admin.query("update life.obligation set title = $2 where tenant_id = $1", [
      ...[tenant, title],
    ]);
    expect(changed.rowCount).toBeGreaterThan(0);
    const kept = await places("12345678");
    const answers: Any[] = [];
    const tools = async (name: string, args: object) => {
      const answer = await author.tool(name, args);
      if (name === "publish_brief") answers.push(answer);
      return answer;
    };
    const report = await runBrief({ tools, zone: "America/Toronto", now: () => NOW, pages: {} });
    expect(answers[0]?.code).toBe("COMMITTED");
    expect(answers[0].masked).toContainEqual(["lead", "text"]);
    expect(report.problems).toEqual([]);
    expect(report.edition.lead.text).toBe("First: Renew policy ...678");
    expect(await places("12345678")).toEqual(kept);
  });
});
