// The page of a case with answers laid over the service, each of them read as the contract says (synthetic).
import { randomUUID } from "node:crypto";
import { ChangeCaseInput, ChangeExperienceInput, CreateRecordInput, EventDetail } from "@aidar/contracts";
import type { Page, Route } from "playwright-core";
import { beforeAll } from "vitest";
import { type Browser, pinClock, useStack } from "../../api/test/stack.ts";
import type { CaseDetail, Detail, Home } from "../src/types.ts";
import { newPerson, usePhone } from "./phone.ts";

export const entry = (title: string, part: string, on: string | null, more: object = {}) =>
  ({ id: randomUUID(), kind: "event", part, title: { text: title }, on, late: false, ...more }) as never;
export const item = (title: string, due: string | null = null, state: "open" | "waiting" = "open") => ({
  ...{ id: randomUUID(), title: { text: title }, state, due },
});
export const BILL = item("Send the bill to the insurer", "2027-03-20");
export const TEST = item("Test the pump after two weeks");
export const open_case = (more: Partial<CaseDetail> = {}): CaseDetail => ({
  ...{ state: "open", opened_on: "2027-02-02", closed: null, open_items: [BILL, TEST], experience: null },
  entries: [
    entry("Pump makes a noise", "timeline", "2027-02-02"),
    entry("Spare part not in stock", "obstacle", "2027-02-09"),
    entry("Does the warranty cover the pump?", "open_question", null),
  ],
  steps: { close: true, correct: false, reopen: false, add_experience: false },
  ...more,
});
export const CLOSED = { on: "2027-03-12", result: "reached", outcome: "The pump was replaced." } as const;
export const closed_case = (more: Partial<CaseDetail> = {}) =>
  open_case({
    ...{ state: "closed", closed: CLOSED, open_items: [BILL] },
    steps: { close: false, correct: true, reopen: true, add_experience: true },
    ...more,
  });

// biome-ignore lint/suspicious/noExplicitAny: the body of a change, read by its field.
type Body = any;
type Answer = { status?: number; json: object };
export const ID = "case-1";
export const TAUGHT = "taught-1";
/** What the service answers when a step was done. */
export const done = (disposition: string, more: object = {}): Answer => ({
  json: {
    ...{ contract: "aidar.v1", code: "COMMITTED" },
    data: {
      ...{ receipt_id: randomUUID(), id: ID, row_version: 5, disposition, experience: null },
      ...{ committed_at: "2027-03-13T14:00:00Z", ...more },
    },
  },
});
/** What the service answers when an entry of the case was saved. */
const entered = (): Answer =>
  done("created", { kind: "event", id: "entry-1", row_version: 1, differs: [], conflict: false, ended_changes: [] });
type Given = { one: () => { version: number; case: CaseDetail }; sent?: (body: Body) => Answer };
type Options = NonNullable<Parameters<ReturnType<typeof usePhone>>[1]>;
export function useCasePage(name: string) {
  const stack = useStack(name);
  const phone = usePhone(stack);
  let a: Browser;
  beforeAll(async () => {
    await pinClock(stack, "2027-03-13T09:00:00-05:00");
    a = (await newPerson(stack)).browser;
  });
  return async function opened({ one, sent }: Given, options: Options = {}) {
    const made = await phone(a, options);
    const changes: Body[] = [];
    await made.context.route(`**/api/v1/events/${ID}`, async (route) => {
      const home = (await (await a.fetch("/api/v1/home")).json()) as Home;
      const now = one();
      const data = EventDetail.parse({
        ...{
          event_id: ID,
          row_version: now.version,
          kind: "case",
          service: null,
          title: { text: "Dishwasher repair" },
        },
        ...{ state: now.case.state, due: null, next_reminder: null, facts: [], comparison: [], evidence: [] },
        ...{ history: [], receipt_id: null, case: now.case },
      });
      await route.fulfill({ json: { ...home, data, next_cursor: null } as Detail });
    });
    const answer = async (route: Route, body: Body, usual: Answer) => {
      changes.push(body);
      const { status = 200, json } = sent?.(body) ?? usual;
      await route.fulfill({ status, json });
    };
    const asSent = (route: Route) => route.request().postDataJSON();
    await made.context.route(`**/api/v1/records/case/${ID}/versions`, (route) => {
      const body = ChangeCaseInput.parse(asSent(route));
      return answer(route, body, done({ close: "closed", correct: "corrected", reopen: "reopened" }[body.action]));
    });
    await made.context.route(`**/api/v1/records/case_experience/${TAUGHT}/versions`, (route) => {
      const body = ChangeExperienceInput.parse(asSent(route));
      return answer(route, body, done(body.action === "correct" ? "corrected" : "withdrawn"));
    });
    await made.context.route("**/api/v1/records", (route) =>
      answer(route, CreateRecordInput.parse(asSent(route)), entered()),
    );
    await made.open(`/item/${ID}`);
    return { ...made, changes };
  };
}
export const stale = (fields: object) => ({
  status: 409,
  json: {
    ...{ contract: "aidar.v1", code: "STALE_VERSION", message_key: "code.STALE_VERSION" },
    current: { row_version: 5, fields },
  },
});
export const lines = (page: Page, table: string): Promise<string[][]> =>
  page
    .getByRole("table", { name: table, exact: true })
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.map((row) =>
        // biome-ignore lint/performance/useDomNodeTextContent: the breaks between the lines of a cell count.
        [...(row as HTMLTableRowElement).cells].map((cell) => cell.innerText.replace(/\s+/g, " ").trim()),
      ),
    );
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
export const alert = async (page: Page) => (await page.getByRole("alert").innerText()).replace(/\s+/g, " ").trim();
