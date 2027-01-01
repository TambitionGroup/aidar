// The Inbox with its real service and a simulated drive (UX 21.1; BOX-01, BOX-02, BOX-04, JOB-06, PUB-03): a file goes from
// the phone to the drive in pieces, is interrupted and goes on, and a person says whose it is. Synthetic people and files,
// evidence class simulation: no real browser has sent a file to the real provider yet (N240).
import { createSimulatedDrive } from "@aidar/simulators/drive";
import type { Page } from "playwright-core";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { seedSources } from "../../../ops/db/test/slice-seed.ts";
import { Browser, pinClock, placeOf, useStack } from "../../api/test/stack.ts";
import type { TestWorker } from "../../api/test/worker.ts";
import { button, field, lines } from "./case-page.ts";
import { settled, textOf, usePhone } from "./phone.ts";

const MB = 1024 * 1024;
const drive = createSimulatedDrive();
const stack = useStack("web_inbox_service", { simulators: [drive] });
const phone = usePhone(stack);
/** The place of the real provider, which the page alone may reach. The drive behind it is the simulated one. */
const PROVIDER = "https://www.googleapis.com";
const ROOT = "SRC-A-GD1.Inbox";
let worker: TestWorker;
let a: Browser;
let tenant: string;

beforeAll(async () => {
  await pinClock(stack, "2027-03-01T09:30:00-05:00");
  worker = await stack.another({ AIDAR_SIMULATED_DRIVE: drive.origin });
  a = new Browser(worker);
  await a.signIn(stack);
  const b = new Browser(worker);
  await b.signIn(stack);
  const place = await placeOf(a);
  tenant = place.tenant;
  await seedSources(stack.admin, { "WS-A": place, "WS-B": await placeOf(b) }, "2027-03-01T08:00:00-05:00");
  for (const root of [ROOT, "SRC-A-GD1.Receipts", "SRC-A-GD1.Insurance", "SRC-A-GD2.Inbox"]) drive.addFolder(root);
});

type Put = { range: string; status: number };
let puts: Put[];
/** What happens to the next pieces: it is lost on the way, or the phone waits for the test. */
let lose: number;
beforeEach(() => {
  puts = [];
  lose = 0;
});
async function opened() {
  const made = await phone(a, { worker });
  // The address of the upload names the simulated drive. The page gets it at the place that its policy allows.
  await made.context.route("**/api/v1/uploads", async (route) => {
    const request = route.request();
    const response = await a.post("/api/v1/uploads", request.postDataJSON(), {
      "idempotency-key": (await request.headerValue("idempotency-key")) ?? "",
    });
    const body = (await response.text()).replaceAll(drive.origin, PROVIDER);
    await route.fulfill({ status: response.status, body, contentType: "application/json" });
  });
  await made.context.route(`${PROVIDER}/**`, async (route) => {
    const request = route.request();
    const range = (await request.headerValue("content-range")) ?? "";
    expect(await request.headerValue("authorization")).toBeNull();
    expect(await request.headerValue("cookie")).toBeNull();
    if (lose > 0 && !range.startsWith("bytes */")) {
      lose -= 1;
      puts.push({ range, status: 0 });
      return route.abort("connectionreset");
    }
    // The body of a piece is a part of a file, which the browser does not hand over. Its range says how long it is.
    const [, from, to] = /^bytes (\d+)-(\d+)\//.exec(range) ?? [];
    const answer = drive.handle({
      ...{ method: "PUT", url: request.url().replace(PROVIDER, drive.origin) },
      ...{ headers: new Headers({ "content-range": range }), body: "x".repeat(to ? Number(to) - Number(from) + 1 : 0) },
    });
    puts.push({ range, status: answer.status });
    const headers = { "access-control-allow-origin": "*", "access-control-expose-headers": "range", ...answer.headers };
    await route.fulfill({ status: answer.status, headers, body: answer.body });
  });
  await made.open("/inbox");
  return made;
}
const choose = (page: Page, name: string, bytes: number, mimeType = "application/pdf") =>
  page.locator("input[type=file]").setInputFiles({
    ...{ name, mimeType, buffer: Buffer.alloc(bytes, "x") },
  });
const waiting = async (page: Page) => (await lines(page, "Files that wait")).map(([file]) => file);

describe("opening the Inbox", () => {
  it("reads the own folders at once, and a file that came meanwhile stands in the list", async () => {
    drive.put({
      ...{ id: "came", parent: ROOT, name: "came.pdf", revision: "r1", modified: "2027-03-01T09:00:00-05:00", size: 9 },
      mimeType: "application/pdf",
    });
    const { page } = await opened();
    await page.getByRole("link", { name: "came.pdf" }).waitFor();
    expect(await waiting(page)).toEqual(["came.pdf Personal Only you see it"]);
    const facts = await lines(page, "Where a file goes");
    expect(facts.at(-1)).toEqual(["Last looked at", "today 14:30"]);
    const before = drive.requests();
    await page.reload();
    await settled(page);
    expect(drive.requests()).toBe(before);
    await button(page, "Check now").tap();
    await settled(page);
    expect(await page.getByRole("status").first().innerText()).toBe("No new file.");
    expect(drive.requests()).toBeGreaterThan(before);
  });
});

describe("a file from the phone", () => {
  it("goes to the drive in pieces, is verified there and waits in the list", async () => {
    const { page } = await opened();
    await choose(page, "Long report.pdf", 9 * MB);
    await button(page, "Upload").tap();
    await page.getByText("arrived and was verified").waitFor();
    await settled(page);
    expect(puts).toEqual([
      { range: `bytes */${9 * MB}`, status: 308 },
      { range: `bytes 0-${8 * MB - 1}/${9 * MB}`, status: 308 },
      { range: `bytes ${8 * MB}-${9 * MB - 1}/${9 * MB}`, status: 200 },
    ]);
    expect(await textOf(page)).toContain("Long report.pdf arrived and was verified.");
    expect(await waiting(page)).toContain("Long report.pdf Personal Only you see it");
    const open = page.getByRole("link", { name: "Open the file" });
    await open.tap();
    await settled(page);
    expect(await page.locator("h1").innerText()).toBe("Long report.pdf");
  });

  it("goes on behind the last byte that arrived after an interruption", async () => {
    const { page } = await opened();
    await choose(page, "Interrupted.pdf", 17 * MB);
    lose = 0;
    const first = page.waitForResponse((response) => response.url().startsWith(PROVIDER) && response.status() === 308);
    await button(page, "Upload").tap();
    await first; // the state was asked
    await page.waitForResponse((response) => response.url().startsWith(PROVIDER) && response.status() === 308);
    lose = 1;
    await page.getByText("Interrupted.pdf was interrupted").waitFor();
    const sent = puts.filter(({ status }) => status === 308).length;
    await button(page, "Continue").tap();
    await page.getByText("arrived and was verified").waitFor();
    const after = puts.slice(puts.findIndex(({ status }) => status === 0) + 1);
    expect(after[0]?.range).toBe(`bytes */${17 * MB}`);
    // Nothing that had arrived is sent again.
    expect(after[1]?.range).toBe(`bytes ${(sent - 1) * 8 * MB}-${Math.min(sent * 8, 17) * MB - 1}/${17 * MB}`);
  });

  it("takes nothing away that the person types meanwhile", async () => {
    const { context, page } = await opened();
    let go = () => {};
    const until = new Promise<void>((done) => {
      go = done;
    });
    await context.route("**/api/v1/uploads/*/complete", async (route) => {
      await until;
      await route.continue();
    });
    await choose(page, "Meanwhile.pdf", 700);
    await button(page, "Upload").tap();
    await page.getByText("Aidar checks that it arrived").waitFor();
    await button(page, "Add a record").tap();
    await field(page, "What is it?").selectOption({ label: "Expense" });
    await field(page, "What").fill("Winter tyres");
    const arrived = page.waitForResponse((response) => response.url().endsWith("/complete"));
    go();
    await arrived;
    await page.getByText("arrived and was verified").waitFor({ state: "attached" });
    await settled(page);
    expect(await field(page, "What").inputValue()).toBe("Winter tyres");
    expect(await waiting(page)).toContain("Meanwhile.pdf Personal Only you see it");
  });

  it("is gone with the session: nothing of it stays for the next person of this phone", async () => {
    const { page } = await opened();
    lose = 1;
    await choose(page, "Private.pdf", 1000);
    await button(page, "Upload").tap();
    await page.getByText("Private.pdf was interrupted").waitFor();
    await page.context().clearCookies();
    await button(page, "Check now").tap();
    await page.getByRole("heading", { name: "Inbox" }).waitFor({ state: "detached" });
    expect(await textOf(page)).not.toContain("Private.pdf");
    const before = puts.length;
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await settled(page);
    expect(puts.length).toBe(before);
  });

  it("is still there after another page of Aidar, and is forgotten when the person gives up", async () => {
    const { page } = await opened();
    lose = 1;
    await choose(page, "Left.pdf", 1000);
    await button(page, "Upload").tap();
    await page.getByText("Left.pdf was interrupted").waitFor();
    await page.getByRole("link", { name: "Agenda" }).tap();
    await settled(page);
    await page.getByRole("link", { name: "Inbox" }).last().tap();
    await settled(page);
    expect(await textOf(page)).toContain("Left.pdf was interrupted. What arrived is kept.");
    await button(page, "Give up").tap();
    expect(await textOf(page)).not.toContain("Left.pdf");
  });

  it("says why it was not taken", async () => {
    const { page } = await opened();
    await choose(page, "tool.exe", 10, "application/x-msdownload");
    await button(page, "Upload").tap();
    await page.getByRole("alert").waitFor();
    expect(await page.getByRole("alert").innerText()).toContain("Files of this type cannot be uploaded here.");
    expect(puts).toEqual([]);
  });

  it("is asked for again at the service when only its last answer was lost", async () => {
    const { context, page } = await opened();
    let lost = 1;
    await context.route("**/api/v1/uploads/*/complete", async (route) => {
      if (lost-- > 0) return route.abort("connectionreset");
      await route.continue();
    });
    await choose(page, "Receipt.pdf", 500);
    await button(page, "Upload").tap();
    await page.getByText("Receipt.pdf was interrupted").waitFor();
    const before = puts.length;
    await button(page, "Continue").tap();
    await page.getByText("arrived and was verified").waitFor();
    expect(puts.length).toBe(before);
  });
});

describe("whose a file is", () => {
  it("is said by a person, and the file is then no longer private", async () => {
    const { page } = await opened();
    await page.getByRole("link", { name: "came.pdf" }).tap();
    await settled(page);
    expect(await textOf(page)).toContain("Only you see it");
    await button(page, "Say whose it is").tap();
    await field(page, "Whose is it?").selectOption({ index: 1 });
    await button(page, "No").tap();
    await button(page, "Save").tap();
    await settled(page);
    expect(await textOf(page)).toContain("Saved. The file waits for your assistant.");
    expect(await textOf(page)).toContain("Every member of the workspace");
    const { rows } = await stack.admin.query(
      "select count(*)::int as n from source.intake where tenant_id = $1 and subject_id is not null and owner_account_id is null",
      [tenant],
    );
    expect(rows[0].n).toBe(1);
  });
});
