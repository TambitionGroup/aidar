// W-05: the interface is served as static files beside the service. The rules of apps/api/wrangler.jsonc and of
// apps/web/public/_headers are used as they are released.
import { schemas } from "@aidar/contracts";
import { describe, expect, it } from "vitest";
import { useStack } from "./stack.ts";

const stack = useStack("api_assets");
const navigation = { "sec-fetch-mode": "navigate", accept: "text/html" };
/** Every answer is read to its end. The Worker waits with its stop until no answer is left unread, here 22 seconds and more. */
async function read(path: string, headers: Record<string, string> = {}) {
  const answer = await stack.worker.fetch(path, { headers });
  const body = await answer.text();
  return { status: answer.status, headers: answer.headers, text: () => body, json: (): unknown => JSON.parse(body) };
}
const open = (path: string) => read(path, navigation);

describe("the static files of the interface", () => {
  it.each(["/", "/attention?bucket=overdue", "/item/any-id/evidence", "/unknown"])(
    "gives the same shell for %s, with no word about what the address leads to",
    async (path) => {
      const [answer, shell] = [await open(path), await open("/")];
      expect([answer.status, answer.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
      expect(answer.text()).toBe(shell.text());
    },
  );

  it("allows no code, frame or connection of another origin, and gives no address away", async () => {
    const { headers } = await open("/item/any-id");
    const policy = Object.fromEntries(
      (headers.get("content-security-policy") ?? "").split("; ").map((part) => part.split(/ (.*)/)),
    );
    expect(policy).toMatchObject({
      ...{
        "default-src": "'none'",
        "script-src": "'self'",
        "connect-src": "'self' https://www.googleapis.com/upload/drive/v3/files",
        "style-src": "'self'",
      },
      ...{ "frame-ancestors": "'none'", "base-uri": "'none'", "form-action": "'self'" },
    });
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("holds no code in the page itself, so that the policy can refuse every such code", async () => {
    const page = (await open("/")).text();
    expect(page.match(/<script(?![^>]* src=)[^>]*>|<style|\sstyle=|\son\w+=/g)).toBeNull();
  });

  it("keeps a file with a version in its name for good, and asks again for the shell and the service worker", async () => {
    const page = (await open("/")).text();
    const script = /src="(\/assets\/[^"]+\.js)"/.exec(page)?.[1] ?? "none";
    const cache = async (path: string) => (await read(path)).headers.get("cache-control");
    expect(await cache(script)).toContain("immutable");
    for (const path of ["/", "/sw.js"]) expect(await cache(path)).toBe("public, max-age=0, must-revalidate");
  });

  it("can be installed: the manifest and every icon it names are there", async () => {
    const manifest = (await read("/manifest.webmanifest")).json() as {
      display: string;
      start_url: string;
      icons: { src: string }[];
    };
    expect(manifest).toMatchObject({ display: "standalone", start_url: "/" });
    for (const src of ["/icon-180.png", ...manifest.icons.map((icon) => icon.src)])
      expect([src, (await read(src)).headers.get("content-type")]).toEqual([src, "image/png"]);
  });
});

describe("the addresses of the service", () => {
  it("reach the Worker also when the browser opens them as a page", async () => {
    const start = await open("/api/v1/auth/google/start");
    expect([start.status, new URL(start.headers.get("location") ?? "").host]).toEqual([302, "accounts.google.com"]);
    // Microsoft compares this address with the registered one. Without its rule the shell would answer.
    const callback = await open("/auth/google/callback?error=access_denied");
    expect(callback.status).toBe(302);
    const metadata = await open("/.well-known/oauth-authorization-server");
    expect([metadata.status, metadata.headers.get("content-type")]).toEqual([200, "application/json"]);
    for (const path of ["/oauth/authorize", "/mcp"])
      expect((await open(path)).headers.get("content-type") ?? "").not.toContain("text/html");
  });

  it("answer with the contract, never with the shell", async () => {
    for (const [path, status] of [
      ["/api/v1/home", 401],
      ["/api/v1/nothing", 404],
      ["/api/v1/auth/google/callback", 404], // the former address of the callback
      ["/auth/google/other", 404],
    ] as const) {
      const answer = await open(path);
      expect([path, answer.status]).toEqual([path, status]);
      expect(schemas.ErrorResult.safeParse(answer.json()).error).toBeUndefined();
    }
  });
});
