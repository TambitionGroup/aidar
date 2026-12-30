// The provider client alone, with a simulated provider in place of the network.
import { randomUUID } from "node:crypto";
import { createIdentityProvider } from "@aidar/simulators/identity";
import { afterEach, expect, it, vi } from "vitest";
import { randomText } from "../src/credential.ts";
import { createProviders } from "../src/identity.ts";

const PERSONAL = "9188040d-6c67-4c5b-b112-36a304b66dad";
const OTHER = "11111111-2222-4333-8444-555555555555";
const CALLBACK = "https://aidar.test/callback";
afterEach(() => vi.unstubAllGlobals());

async function start(keyIssuer?: string) {
  const [id, secret] = ["sim-app", randomUUID()];
  const simulator = await createIdentityProvider("microsoft", { id, secret }, keyIssuer);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const request = {
      method: init.method ?? "GET",
      url: String(url),
      headers: new Headers(),
      body: `${init.body ?? ""}`,
    };
    const { status, headers, body } = await simulator.handle(request);
    return new Response(body, { status, headers });
  });
  const { microsoft } = createProviders({ google: { id, secret }, microsoft: { id, secret, tenants: [PERSONAL] } });
  const signIn = async () => {
    const attempt = { state: randomText(), nonce: randomText(), verifier: randomText() };
    const callback = simulator.approve(await microsoft.authorizationUrl(attempt, CALLBACK), { subject: "s-1" });
    return microsoft.identify(new URL(callback).searchParams, attempt, CALLBACK);
  };
  return { signIn, simulator };
}

it.each([
  ["the published template", undefined],
  ["the tenant of the token", `https://login.microsoftonline.com/${PERSONAL}/v2.0`],
])("accepts a Microsoft key that belongs to %s", async (_name, keyIssuer) => {
  const { signIn } = await start(keyIssuer);
  expect(await signIn()).toEqual({ issuer: `https://login.microsoftonline.com/${PERSONAL}/v2.0`, subject: "s-1" });
});

it("refuses a token signed with the key of another Microsoft tenant", async () => {
  const { signIn } = await start(`https://login.microsoftonline.com/${OTHER}/v2.0`);
  await expect(signIn()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});

it("asks for the discovery document and the keys once, not at every sign-in", async () => {
  const { signIn, simulator } = await start();
  await signIn();
  expect(simulator.requests()).toBe(3); // discovery, token, keys
  await signIn();
  expect(simulator.requests()).toBe(4);
});
