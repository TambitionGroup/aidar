// The Inbox: where a file goes, what came in, what each state means, and the question that only a person answers
// (UX 21.1; BOX-01, BOX-03 to BOX-05, PUB-03). The answers are laid over the service and read as the contract says
// (synthetic; evidence class simulation).
import { randomUUID } from "node:crypto";
import { Inbox as InboxData, IntakeDecisionInput } from "@aidar/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { Home, Inbox } from "../src/types.ts";
import { alert, button, field, lines } from "./case-page.ts";
import { accessibility, newPerson, overflow, pathOf, settled, smallTargets, textOf, usePhone } from "./phone.ts";

const stack = useStack("web_inbox");
const phone = usePhone(stack);
let a: Browser;
beforeAll(async () => {
  await pinClock(stack, "2027-02-12T07:10:00-05:00");
  a = (await newPerson(stack)).browser;
});

type Data = Inbox["data"];
type Item = Data["items"][number];
type Folder = Data["bindings"][number];
const at = (time: string, day = "2027-02-12") => `${day}T${time}:00-05:00`;
const folder = (folder_binding_id: string, more: Partial<Folder> = {}): Folder => ({
  ...{ folder_binding_id, row_version: 1, label: "Inbox", source_alias: "Drive A", provider: "google_drive" },
  ...{ destination: "personal", person: null, state: "active", stopped_by: null, unverified_since: null },
  ...{ last_check: { at: at("07:09"), outcome: "completed", new_files: 0 }, upload: "available", open_uploads: 0 },
  ...more,
});
const PERSONAL = folder("f-personal");
const CAR = folder("f-car", { destination: "vehicle", label: "Car papers" });
const HEALTH = folder("f-health", { destination: "health", person: "p-2", label: "Reports" });
const item = (name: string, more: Partial<Item> = {}): Item => ({
  ...{
    intake_id: `i-${name.split(".")[0]?.replaceAll(" ", "-")}`,
    row_version: 3,
    name,
    folder_binding_id: "f-personal",
  },
  ...{ destination: "personal", person: null, unsorted: false, private: false, state: "received", held_reason: null },
  ...{ next_step: "ask_assistant", question: null, evidence: "ev-1", revision: 1, duplicate_of: null, filed_as: null },
  ...{ received_at: at("06:30"), ...more },
});
const ASKED = item("scan.pdf", {
  ...{ folder_binding_id: null, destination: null, unsorted: true, private: true, state: "needs_answer" },
  ...{ held_reason: "owner_needed", next_step: "answer" },
  question: { kind: "whose", named_by: "Assistant One", named_at: at("06:55") },
});
const inbox = (more: Partial<Data> = {}): Data => ({
  ...{ group: "open", items: [], bindings: [PERSONAL, CAR, HEALTH] },
  period_counts: {
    ...{ from: "2027-02-06", to: "2027-02-12" },
    counts: { received: 2, processing: 0, needs_answer: 1, partly_read: 0, failed: 0, complete: 4 },
  },
  ...more,
});
type Answer = { status?: number; json: object };
const receipt = (disposition: string, state: string): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), committed_at: at("07:10"), intake_id: "i-scan", row_version: 4 },
      ...{ disposition, state, concerns_health_of: null },
    },
  },
});
async function opened(
  one: (query: URLSearchParams) => Data,
  options: Parameters<typeof phone>[1] = {},
  sent?: () => Answer,
) {
  const made = await phone(a, options);
  const asked: string[] = [];
  const answers: unknown[] = [];
  await made.context.route("**/api/v1/session", async (route) => {
    const real = (await (await a.fetch("/api/v1/session")).json()) as { data: object };
    const person = (id: string, name: string, write: boolean) => ({
      ...{ id, name, kind: id === "p-1" ? "self" : "dependent", health: { read: true, write } },
    });
    const subjects = [person("p-1", "Ada", true), person("p-2", "Ben", true), person("p-3", "Cleo", false)];
    await route.fulfill({ json: { ...real, data: { ...real.data, subjects } } });
  });
  await made.context.route(/\/api\/v1\/inbox\?/, async (route) => {
    const { search, searchParams } = new URL(route.request().url());
    asked.push(search);
    const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
    await route.fulfill({ json: { ...home, data: InboxData.parse(one(searchParams)), next_cursor: null } });
  });
  await made.context.route("**/api/v1/intake/*/decisions", async (route) => {
    answers.push(IntakeDecisionInput.parse(route.request().postDataJSON()));
    const { status = 200, json } = sent?.() ?? receipt("sorted", "received");
    await route.fulfill({ status, json });
  });
  return { ...made, asked, answers };
}

describe("opening the Inbox", () => {
  it("shows first what Aidar holds, and looks into each own folder whose last look is two minutes old", async () => {
    const looked = (time: string) => ({ last_check: { at: at(time), outcome: "completed" as const, new_files: 0 } });
    const folders = [
      folder("f-old", looked("07:08")),
      folder("f-new", { ...looked("07:09"), destination: "vehicle" }),
      folder("f-never", { last_check: null }),
      folder("f-paused", { ...looked("07:00"), state: "paused", upload: "paused" }),
      folder("f-other", { ...looked("07:00"), source_alias: null, label: null, upload: "provider" }),
    ];
    const { page, context, open, asked } = await opened(() => inbox({ items: [item("a.pdf")], bindings: folders }));
    const checked: string[] = [];
    let go = () => {};
    const until = new Promise<void>((done) => {
      go = done;
    });
    await context.route("**/api/v1/inbox/*/check", async (route) => {
      checked.push(new URL(route.request().url()).pathname.split("/")[4] ?? "");
      await until;
      await route.fulfill({ status: 503, json: {} });
    });
    const opening = open("/inbox"); // it ends when every look has its answer
    await page.getByText("a.pdf").first().waitFor();
    expect(asked).toHaveLength(1);
    go();
    await opening;
    await expect.poll(() => asked.length).toBe(2);
    expect(checked).toEqual(["f-old", "f-never"]);
  });
});

describe("where a file goes", () => {
  it("shows the account, the folder and the person before anything is sent", async () => {
    const { page, open } = await opened(() => inbox());
    await open("/inbox");
    const facts = () => lines(page, "Where a file goes");
    expect(await facts()).toEqual([
      ["Account", "Drive A"],
      ["Folder", "Inbox"],
      ["About", "Nobody's health"],
      ["Last looked at", "today 07:09"],
    ]);
    await button(page, "Health, Ben").tap();
    expect((await facts()).slice(1, 3)).toEqual([
      ["Folder", "Reports"],
      ["About", "The health of Ben"],
    ]);
    const link = page.getByRole("link", { name: "Open Drive Inbox" });
    expect(await link.getAttribute("href")).toBe("/api/v1/inbox/f-health/open");
  });

  it("keeps the chosen file and says why it cannot be sent there", async () => {
    const bindings = [
      PERSONAL,
      folder("f-1", { label: "One", upload: "provider", provider: "onedrive" }),
      folder("f-2", { label: "Two", upload: "not_proven" }),
      folder("f-3", { label: "Three", upload: "stopped", state: "suspended", stopped_by: "root_gone" }),
      folder("f-4", { label: "Four", upload: "paused", state: "paused" }),
      folder("f-5", { label: "Five", destination: "health", person: "p-3", upload: "no_health_right" }),
    ];
    const { page, open } = await opened(() => inbox({ bindings }));
    await open("/inbox");
    await page.locator("input[type=file]").setInputFiles({
      ...{ name: "Invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("x".repeat(2048)) },
    });
    const upload = button(page, "Upload");
    expect(await textOf(page)).toContain("Invoice.pdf, 2 KB");
    expect(await upload.getAttribute("aria-disabled")).toBeNull();
    for (const [name, why] of [
      ["Personal, One", "Aidar cannot send a file to this drive. Open the folder there and put the file in."],
      ["Personal, Two", "Sending a file from here is not proven yet. Open the folder and put the file in there."],
      ["Personal, Three", "This folder is stopped. The folder is no longer at the provider."],
      ["Personal, Four", "This folder is paused. Turn it on again in Sources."],
      ["Health, Cleo", "You may not add health records of this person."],
    ] as const) {
      await button(page, name).tap();
      const text = await textOf(page);
      expect([name, text.includes(why), text.includes("Invoice.pdf, 2 KB")]).toEqual([name, true, true]);
      expect(await upload.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("names a drive that was not read as planned, and since when", async () => {
    const gone = { state: "suspended", upload: "stopped", unverified_since: at("18:00", "2027-02-10") } as const;
    const late = folder("f-late", { source_alias: "Drive B", unverified_since: at("20:00", "2027-02-11") });
    const { page, open } = await opened(() => inbox({ bindings: [folder("f-gone", gone), late] }));
    await open("/inbox");
    const text = await textOf(page);
    expect(text).toContain("Drive A is not verified since Wed 10 Feb 18:00. New files there are not seen.");
    expect(text).toContain(
      "Drive B is not verified since Thu 11 Feb 20:00. New files there may be missing. A file that you upload here still arrives.",
    );
  });

  it("says that an upload did not finish, and that there is no folder at all", async () => {
    let bindings = [folder("f-personal", { open_uploads: 1 })];
    const { page, open } = await opened(() => inbox({ bindings }));
    await open("/inbox");
    expect(await textOf(page)).toContain("1 upload there did not finish. Choose the file again to send it.");
    bindings = [];
    await open("/inbox");
    expect(await textOf(page)).toContain("No folder takes files yet.");
    expect(await page.getByRole("link", { name: "Choose folders in Sources" }).getAttribute("href")).toBe("/sources");
    expect(await button(page, "Upload").count()).toBe(0);
    // What a person knows needs no folder.
    expect(await button(page, "Add a record").count()).toBe(1);
  });
});

describe("what came in", () => {
  it("counts the week by state and says what each state means", async () => {
    const { page, open } = await opened(() => inbox());
    await open("/inbox");
    const bar = page.getByRole("img", { name: /^Files of the last 7 days/ });
    expect(await bar.getAttribute("aria-label")).toBe(
      "Files of the last 7 days: Received 2, Needs your answer 1, Complete 4",
    );
    expect(await lines(page, "What each state means")).toEqual([
      ["Received", "It waits for your assistant to read it."],
      ["Being read", "An assistant reads it now."],
      ["Needs your answer", "Only you can answer. Nobody reads it before that."],
      ["Partly read", "Some pages are missing. Nothing from it is called complete."],
      ["Failed", "It could not be read. The reason stands beside it."],
      ["Complete", "It was read and filed, or there is nothing to record from it."],
    ]);
  });

  it("lists each open file with its place, its state and what comes next", async () => {
    const items = [
      ASKED,
      item("bill.pdf", { private: true, unsorted: true }),
      item("report.pdf", {
        ...{ folder_binding_id: "f-health", destination: "health", person: "p-2", state: "partly_read" },
        ...{ next_step: "read_rest" },
      }),
      item("locked.pdf", { state: "failed", held_reason: "protected", next_step: "open_file" }),
      item("old.zip", { state: "failed", held_reason: "archive", next_step: "open_file" }),
      item("lost.pdf", { next_step: "source", evidence: null }),
    ];
    const { page, open, asked } = await opened(() => inbox({ items }));
    await open("/inbox");
    expect(asked[0]).toBe("?group=open");
    expect(await lines(page, "Files that wait")).toEqual([
      ["scan.pdf In no folder for files Only you see it", "Needs your answer Say whose it is Answer"],
      ["bill.pdf Personal Only you see it", "Received Ask your assistant to read the Inbox"],
      ["report.pdf Health, Ben", "Partly read Ask your assistant to read the rest"],
      ["locked.pdf Personal", "Failed It is protected with a password Open the original"],
      ["old.zip Personal", "Failed It is an archive. Put the files in one by one Open the original"],
      ["lost.pdf Personal", "Received Connect the source again"],
    ]);
    expect(await page.getByRole("link", { name: "Answer" }).getAttribute("href")).toBe("/inbox/i-scan");
    const original = page.getByRole("link", { name: "Open the original" }).first();
    expect(await original.getAttribute("href")).toBe("/api/v1/evidence/ev-1/open");
  });

  it("shows what ended this week, what it became, and a copy beside its first file", async () => {
    const done = { state: "complete", next_step: "none" } as const;
    const items = [
      item("policy.pdf", { ...done, filed_as: { kind: "event", id: "event-1" } }),
      item("letter.pdf", { ...done, filed_as: { kind: "document", id: "doc-1" } }),
      item("copy.pdf", { ...done, duplicate_of: { intake_id: "i-letter", name: "letter.pdf" } }),
      item("note.pdf", done),
    ];
    const { page, open, asked } = await opened((query) =>
      inbox(query.get("group") === "recent" ? { group: "recent", items } : {}),
    );
    await open("/inbox");
    expect(await textOf(page)).toContain("No file waits.");
    await button(page, "Ended this week").tap();
    await settled(page);
    expect(asked.at(-1)).toBe("?group=recent");
    expect(await lines(page, "Ended this week")).toEqual([
      ["policy.pdf Personal", "Complete Open the record"],
      ["letter.pdf Personal", "Complete Filed as a document"],
      ["copy.pdf Personal", "Complete Same file as letter.pdf"],
      ["note.pdf Personal", "Complete Nothing to record from it"],
    ]);
    expect(await page.getByRole("link", { name: "letter.pdf" }).last().getAttribute("href")).toBe("/inbox/i-letter");
    expect(await page.getByRole("link", { name: "Open the record" }).getAttribute("href")).toBe("/item/event-1");
  });
});

describe("a question about a file", () => {
  it("is asked with who named it and when, and nobody is chosen at the start", async () => {
    let now = ASKED;
    const { page, open, asked, answers } = await opened(
      () => inbox({ items: [now] }),
      {},
      () => {
        now = {
          ...ASKED,
          row_version: 4,
          state: "received",
          question: null,
          held_reason: null,
          next_step: "ask_assistant",
        };
        return receipt("sorted", "received");
      },
    );
    await open("/inbox/i-scan");
    expect(asked[0]).toBe("?intake_id=i-scan");
    expect(await page.locator("h1").innerText()).toBe("scan.pdf");
    const text = await textOf(page);
    expect(text).toContain(
      "Assistant One named this file today 06:55. It lies in no folder for files, so nobody reads it yet.",
    );
    expect(text).toContain("Only you see it");
    expect(await field(page, "Whose is it?").inputValue()).toBe("");
    const read = button(page, "Let it be read");
    expect(await read.getAttribute("aria-disabled")).toBe("true");
    await field(page, "Whose is it?").selectOption({ label: "Ben" });
    expect(await read.getAttribute("aria-disabled")).toBe("true");
    await button(page, "Yes").tap();
    expect(await textOf(page)).toContain("It then belongs to the health records of Ben and is in no other view.");
    await read.tap();
    await settled(page);
    expect(answers).toEqual([{ answer: "sort", expected_version: 3, subject: "p-2", health: true }]);
    expect(await page.getByRole("status").innerText()).toContain("Saved. The file waits for your assistant.");
    expect(await field(page, "Whose is it?").count()).toBe(0);
  });

  it("is not about the health of a person whose records are closed to the one who answers", async () => {
    const { page, open } = await opened(() => inbox({ items: [ASKED] }));
    await open("/inbox/i-scan");
    await field(page, "Whose is it?").selectOption({ label: "Cleo" });
    await button(page, "Yes").tap();
    expect(await textOf(page)).toContain("You may not add health records of this person.");
    expect(await button(page, "Let it be read").getAttribute("aria-disabled")).toBe("true");
    await button(page, "No").tap();
    expect(await button(page, "Let it be read").getAttribute("aria-disabled")).toBeNull();
  });

  it("can end with a file that nobody reads", async () => {
    const { page, open, answers } = await opened(
      () => inbox({ items: [ASKED] }),
      {},
      () => receipt("not_to_read", "complete"),
    );
    await open("/inbox/i-scan");
    await button(page, "Do not read it").tap();
    await settled(page);
    expect(answers).toEqual([{ answer: "not_to_read", expected_version: 3 }]);
    expect(await page.getByRole("status").innerText()).toContain("Saved. Nobody reads this file.");
  });

  it("names the health folder into which a known file moved", async () => {
    const moved = { ...ASKED, destination: "health", folder_binding_id: "f-health", person: null } as const;
    const question = { kind: "moved", to_folder: "Reports", to_person: "p-2" } as const;
    const { page, open } = await opened(() => inbox({ items: [{ ...moved, question }] }));
    await open("/inbox/i-scan");
    expect(await textOf(page)).toContain("It lies now in the folder Reports for the health records of Ben.");
    expect(await field(page, "Whose is it?").inputValue()).toBe("");
  });

  it("asks whether a file that an assistant made is an original", async () => {
    const made = item("scan.pdf", {
      ...{ state: "needs_answer", held_reason: "generated_file", next_step: "answer", question: { kind: "original" } },
    });
    const { page, open, answers } = await opened(
      () => inbox({ items: [made] }),
      {},
      () => receipt("original", "received"),
    );
    await open("/inbox/i-scan");
    expect(await textOf(page)).toContain("Aidar or an assistant made this file.");
    await button(page, "It is an original").tap();
    await settled(page);
    expect(answers).toEqual([{ answer: "original", expected_version: 3 }]);
  });

  it("shows the newer state when somebody answered in the meantime, and keeps what was chosen", async () => {
    let now = ASKED;
    const { page, open } = await opened(
      () => inbox({ items: [now] }),
      {},
      () => {
        now = { ...ASKED, row_version: 5 };
        const current = { row_version: 5, fields: {} };
        return {
          status: 409,
          json: { contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION", current },
        };
      },
    );
    await open("/inbox/i-scan");
    await field(page, "Whose is it?").selectOption({ label: "Ada" });
    await button(page, "No").tap();
    await button(page, "Let it be read").tap();
    await settled(page);
    expect(await alert(page)).toContain("Not saved.");
    expect(await field(page, "Whose is it?").inputValue()).toBe("p-1");
  });

  it("can be answered again for a file that is sorted already", async () => {
    const { page, open, answers } = await opened(() => inbox({ items: [item("scan.pdf")] }));
    await open("/inbox/i-scan");
    expect(await field(page, "Whose is it?").count()).toBe(0);
    await button(page, "Change whose it is").tap();
    await field(page, "Whose is it?").selectOption({ label: "Ada" });
    await button(page, "No").tap();
    await button(page, "Save").tap();
    await settled(page);
    expect(answers).toEqual([{ answer: "sort", expected_version: 3, subject: "p-1", health: false }]);
  });

  it("is not there for a person who may not see the file", async () => {
    const { page, open } = await opened(() => inbox());
    await open("/inbox/i-scan");
    expect(pathOf(page)).toBe("/inbox/i-scan");
    expect(await page.locator("h1").innerText()).toBe("Not found");
  });
});

describe("the layout", () => {
  for (const [name, options] of [
    ["the usual size", {}],
    ["a wider face", { type: 1.35, face: "DejaVu Sans" }],
    ["the largest size", { type: 3.1 }],
    ["Chinese", { chosen: "zh-CN" }],
  ] as const)
    it(`has room for every word with ${name}`, async () => {
      const items = [
        ASKED,
        item("A very long name of a scanned warranty certificate 2027-02-11.pdf", { private: true, unsorted: true }),
        item("old.zip", { state: "failed", held_reason: "archive", next_step: "open_file" }),
      ];
      const late = folder("f-late", { source_alias: "Drive B", unverified_since: at("20:00", "2027-02-11") });
      const { page, open } = await opened(() => inbox({ items, bindings: [PERSONAL, CAR, HEALTH, late] }), options);
      for (const path of ["/inbox", "/inbox/i-scan"]) {
        await open(path);
        expect(await overflow(page)).toEqual([]);
        expect(await smallTargets(page)).toEqual([]);
        expect(await accessibility(page)).toEqual([]);
      }
    });
});
