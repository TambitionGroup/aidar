// The mail buttons on the phone against the service itself (MAIL-07): each state as the service computes it, and the whole
// way from the setup over the press to the result. The vendor of the task, the run and the mailboxes are simulated.
import { randomUUID } from "node:crypto";
import { idOf, seedMailRead, seedSources } from "@aidar/db/testing";
import { createMailbox, runReading, type Tools } from "@aidar/simulators/operator";
import { createSimulatedRoutines } from "@aidar/simulators/routine";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { connect } from "../../api/test/mcp-client.ts";
import { AiClient, pinClock, useStack } from "../../api/test/stack.ts";
import { newPerson, pathOf, settled, textOf, usePhone } from "./phone.ts";

const vendor = createSimulatedRoutines();
const stack = useStack("web_mail_service", { simulators: [vendor] });
const phone = usePhone(stack);
const NOW = "2027-02-12T09:20:00-05:00";
beforeAll(() => pinClock(stack, NOW));

/** A person with the sources of FX-TENANTS and one connected AI client. */
async function household() {
  const { browser, place } = await newPerson(stack);
  await seedSources(stack.admin, { "WS-A": place, "WS-B": place }, "2027-02-12T08:00:00-05:00");
  const scopes = ["aidar.context", "aidar.events.write"];
  const own = await connect(stack, (await new AiClient(stack.worker).connect(browser, scopes)).access_token);
  const tools: Tools = (name, args) => own.tool(name, args);
  return { browser, place, tools };
}
const outlook = (page: Page) => page.locator(".mail-row .mail").filter({ hasText: "Read Outlook" });
const press = async (page: Page, name: string | RegExp) => {
  await page.getByRole("button", { name }).first().tap();
  await settled(page);
};
/** Sets the task up on the phone, as a person does. */
async function setUp(page: Page) {
  const [task, token] = [`trig_${randomUUID().replaceAll("-", "")}`, randomUUID().repeat(2)];
  vendor.register(task, token);
  const fields = page.locator("form input");
  await fields.nth(0).fill(`https://api.anthropic.com/v1/claude_code/routines/${task}/fire`);
  await fields.nth(1).fill(token);
  await press(page, "Save");
}

describe("the mail buttons and the service", () => {
  it("go from the setup over one press to the result of the run", async () => {
    const { browser, place, tools } = await household();
    const { page, open } = await phone(browser);
    await open("/");
    expect(await outlook(page).innerText()).toContain("Set up first");
    await outlook(page).tap();
    await settled(page);
    await setUp(page);
    expect(await textOf(page)).toContain("Saved. Your first press shows whether it works.");

    const before = vendor.started();
    await open("/");
    expect(await outlook(page).innerText()).toContain("Not read yet");
    await outlook(page).tap();
    await settled(page);
    expect(await outlook(page).innerText()).toContain("Asked 09:20");
    expect(vendor.started()).toBe(before + 1);

    const mailbox = createMailbox();
    const inbox = mailbox.folder(idOf(place.tenant, "SRC-A-OUTLOOK"), "inbox");
    inbox.deliver({ ref: "one", at: "2027-02-12T08:20:00-05:00" });
    inbox.deliver({ ref: "two", at: "2027-02-12T08:40:00-05:00" });
    const zone = "America/Toronto";
    await runReading({ tools, mailbox, zone, now: () => NOW }, randomUUID());
    await open("/");
    expect(await outlook(page).innerText()).toContain("09:20 · 2 mails");
  });

  it("says why nothing began when the plan is at its limit, and starts nothing twice", async () => {
    const { page, open } = await phone((await household()).browser);
    await open("/");
    await outlook(page).tap();
    await settled(page);
    await setUp(page);
    vendor.answerWith({ status: 429 });
    const before = vendor.asked().length;
    await open("/");
    await outlook(page).tap();
    await settled(page);
    vendor.answerWith(null);
    expect(vendor.asked()).toHaveLength(before + 1);
    expect(pathOf(page)).not.toBe("/");
    expect(await page.getByRole("alert").innerText()).toContain("The limit of your AI plan is reached.");
  });

  it.each([
    ["asked", "Asked 09:18"],
    ["uncertain", "Not certain, 09:18"],
    ["not_begun", "Not begun, 09:00"],
    ["reading", "Reading now"],
    ["not_finished", "Stopped, 08:35"],
    ["not_started", "Not started, 09:15"],
  ] as const)("show the state %s as the service gives it", async (state, words) => {
    const { browser, place } = await household();
    const { page, open } = await phone(browser);
    await open("/");
    await outlook(page).tap();
    await settled(page);
    await setUp(page);
    await seedMailRead(stack.admin, place, state, { now: NOW, reason: "refused" });
    await open("/");
    expect(await outlook(page).innerText()).toContain(words);
  });
});
