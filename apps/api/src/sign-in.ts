// Sign-in and sign-out (API contract 04). The state of a started sign-in travels in a signed cookie of ten minutes, so
// that nothing reaches the database before the provider has confirmed the person.
import { Locale, REST, Zone } from "@aidar/contracts";
import { entryOf, identityDigest } from "@aidar/data-access";
import type { App } from "./config.ts";
import { type Issued, randomText, toHex } from "./credential.ts";
import { cookie, openCookie, Refusal, readCookie, redirect } from "./http.ts";
import type { Attempt, Identity, ProviderName } from "./identity.ts";
import { OPERATIONS } from "./operations.ts";

export const SESSION_COOKIE = "__Host-aidar_session";
const LOGIN_COOKIE = "__Host-aidar_login";
const LOGIN_SECONDS = 600;
const REFUSED_COOKIE = "__Host-aidar_refused";
const REFUSED_SECONDS = 300;
const SESSION_SECONDS = 30 * 24 * 3600; // the database ends an idle session after 7 days
const CURRENCY = "CAD"; // of a new workspace. The person changes it in the settings.

type Started = Attempt & { provider: ProviderName; returnTo: string; zone: string; locale: string };

const callbackPath = REST.find((operation) => operation.id === "completeSignIn")?.path as string;
const callbackUrl = (app: App, provider: string) => app.origin + callbackPath.replace("{provider}", provider);

/** Room for the signed request of an AI client. The place travels in the cookie of the sign-in, which holds 4096 bytes. */
const MAX_PLACE = 2400;
/** Only a place inside Aidar, always written with its own origin. Anything else becomes the first screen. */
function localPath(app: App, wanted: string | null): string {
  if (!wanted?.startsWith("/") || wanted.length > MAX_PLACE || !URL.canParse(wanted, app.origin)) return "/";
  const url = new URL(wanted, app.origin);
  return url.origin === app.origin ? url.pathname + url.search + url.hash : "/";
}
function knownZone(wanted: string | null): string {
  try {
    const zone = Zone.parse(wanted);
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

export async function startSignIn(app: App, url: URL, provider: ProviderName): Promise<Response> {
  const query = url.searchParams;
  const locale = Locale.safeParse(query.get("locale"));
  const started: Started = {
    provider,
    state: randomText(),
    nonce: randomText(),
    verifier: randomText(),
    returnTo: localPath(app, query.get("return_to")),
    zone: knownZone(query.get("zone")),
    locale: locale.success ? locale.data : "en",
  };
  const choose = query.get("choose") === "account";
  const address = await app.providers[provider].authorizationUrl(started, callbackUrl(app, provider), choose);
  const response = redirect(address);
  const sealed = await app.vault.seal("login", started, LOGIN_SECONDS);
  response.headers.append("set-cookie", cookie(LOGIN_COOKIE, sealed, LOGIN_SECONDS));
  return response;
}

async function isListed({ accessList }: App, { issuer, subject }: Identity): Promise<boolean> {
  const digest = toHex(await identityDigest(issuer, subject));
  return accessList.digests.some((one) => toHex(one) === digest);
}
/** The page shows the person the own entry, so that they can send it to the Owner. It travels behind the #, which no
 *  browser sends to a server. The page shows it only when the mark beside it is the one of the cookie, because anybody
 *  can write an address. */
function notListed(app: App, { issuer, subject }: Identity, provider: ProviderName): Response {
  const page = `${app.origin}/?${new URLSearchParams({ sign_in: "not_listed", provider })}`;
  const entry = entryOf(issuer, subject);
  if (!entry) return redirect(page);
  const mark = randomText();
  const response = redirect(`${page}#${entry}.${mark}`);
  response.headers.append("set-cookie", openCookie(REFUSED_COOKIE, mark, REFUSED_SECONDS));
  return response;
}

export async function completeSignIn(app: App, request: Request, url: URL, provider: ProviderName): Promise<Response> {
  const started = (await app.vault.open("login", readCookie(request, LOGIN_COOKIE))) as Started | null;
  if (started?.provider !== provider) throw new Refusal("UNAUTHENTICATED");
  const identity = await app.providers[provider].identify(url.searchParams, started, callbackUrl(app, provider));
  if (!(await isListed(app, identity))) return notListed(app, identity, provider);
  const session: Issued = await app.vault.issue("session");
  const previous = await app.vault.read("session", readCookie(request, SESSION_COOKIE));
  const { outcome } = await app.data.callAnonymous(OPERATIONS.completeSignIn, {
    ...identity,
    session: toHex(session.verifier),
    previous: previous && toHex(previous),
    zone: started.zone,
    locale: started.locale,
    currency: CURRENCY,
  });
  if (outcome !== "signed_in") throw new Refusal("DENIED");
  const response = redirect(app.origin + started.returnTo);
  response.headers.append("set-cookie", cookie(SESSION_COOKIE, session.text, SESSION_SECONDS));
  return response;
}

/** Why a sign-in ended without a session, as the sign-in page of the interface words it. */
export function signInProblem(app: App, url: URL, provider: ProviderName, { code }: Refusal): Response {
  const stopped = code === "UNAUTHENTICATED" || url.searchParams.get("error") === "access_denied";
  const reason = stopped ? "stopped" : code === "DENIED" ? "refused" : "unavailable";
  return redirect(`${app.origin}/?${new URLSearchParams({ sign_in: reason, provider })}`);
}

/** A started sign-in ends with its callback, whatever the result was. */
export const forgetSignIn = (response: Response) => {
  response.headers.append("set-cookie", cookie(LOGIN_COOKIE, "", 0));
};
export const forgetSession = (response: Response) => {
  response.headers.append("set-cookie", cookie(SESSION_COOKIE, "", 0));
  response.headers.set("clear-site-data", '"cache"');
};
