// An AI client that names itself by the address of its document, on a simulated host. Every name is synthetic.
import { randomUUID } from "node:crypto";
import type { Page, Route } from "playwright-core";
import { AiClient, type Browser, type ClientData, type Simulator } from "../../api/test/stack.ts";
import type { TestWorker } from "../../api/test/worker.ts";

const known = new Map<string, ClientData>();
export const documents: Simulator = {
  serves: (url) => known.has(url),
  async handle({ url }) {
    const { id, name, redirect } = known.get(url) as ClientData;
    const body = JSON.stringify({ client_id: id, client_name: name, redirect_uris: [redirect] });
    return { status: 200, headers: { "content-type": "application/json" }, body };
  },
};
type Named = { name?: string; host?: string; path?: string; redirect?: string };
export function assistant({ name = "Assistant C", host = "assistant-c.example.com", path, redirect }: Named = {}) {
  const id = `https://${host}/${path ?? `${randomUUID()}.json`}`;
  const client = { id, name, redirect: redirect ?? `https://${host}/callback` };
  known.set(id, client);
  return client;
}
/** The address that the assistant opens in the browser of the person, as Aidar passes it on to the page. */
export async function requestOf(worker: TestWorker, client: ClientData, scopes: string[]) {
  const ai = new AiClient(worker, client);
  return { ai, path: `/connect?request=${await ai.request({ scope: scopes.join(" ") })}` };
}
/** Waits until the browser is back at the assistant, and gives what the assistant is told. */
export async function backAt(page: Page, { redirect }: ClientData, act: () => Promise<void>): Promise<URLSearchParams> {
  await page.context().route(`${new URL(redirect).origin}/**`, (route) => route.fulfill({ status: 200, body: "back" }));
  await act();
  await page.waitForURL(`${redirect}?**`);
  return new URL(page.url()).searchParams;
}
/** Brings a request of the page to the service. Playwright itself cannot: it does not know the host of the test. */
export function deliver(route: Route, person: Browser) {
  const { origin, cookie, ...headers } = route.request().headers();
  const body = route.request().postData();
  const { pathname } = new URL(route.request().url());
  return person.fetch(pathname, { method: route.request().method(), ...(body !== null && { body }), headers });
}
