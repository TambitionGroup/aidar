// The service worker. It stores the static files of one build and nothing else: no answer of the service, no address
// that a person opened (TA section on apps/web, PUB-03).
import { answerFrom, SHELL } from "./static-files.ts";

// The browser types of this project know no service worker. These are the parts in use.
type Extendable = Event & { waitUntil(work: Promise<unknown>): void };
type Fetching = Extendable & { request: Request; respondWith(answer: Promise<Response>): void };
const worker = self as unknown as {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", listener: (event: Extendable) => void): void;
  addEventListener(type: "fetch", listener: (event: Fetching) => void): void;
};

const BUILD = "__AIDAR_BUILD__" as unknown as { files: string[]; version: string };
const STORE = `aidar-static-${BUILD.version}`;

worker.addEventListener("install", (event) => {
  const fresh = BUILD.files.map((file) => new Request(file, { cache: "reload", credentials: "omit" }));
  event.waitUntil(
    caches
      .open(STORE)
      .then((store) => store.addAll(fresh))
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener("activate", (event) => {
  const remove = async () => {
    for (const name of await caches.keys()) if (name !== STORE) await caches.delete(name);
    await worker.clients.claim();
  };
  event.waitUntil(remove());
});

const stored = async (path: string) => (await caches.open(STORE)).match(path);
worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const from = answerFrom(request, worker.location.origin, BUILD.files);
  if (from === "leave") return;
  if (from === "store") {
    event.respondWith(stored(new URL(request.url).pathname).then((answer) => answer ?? fetch(request)));
    return;
  }
  event.respondWith(fetch(request).catch(async (error) => (await stored(SHELL)) ?? Promise.reject(error)));
});
