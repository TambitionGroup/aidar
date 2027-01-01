// The settings of one deployment. The values are secrets or belong to the deployment, so the repository names only
// the keys. A deployment with a missing or malformed setting serves nothing.
import { createNeonDataAccess, type DataAccess } from "@aidar/data-access";
import { isSimulator, type SweepEnv } from "@aidar/worker";
import { type AuthorizationStore, createDatabaseStore } from "./authorization-store.ts";
import { createDocumentReader, type DocumentReader } from "./client-document.ts";
import { type Client, isRedirectAddress } from "./client-identity.ts";
import { createVault, type Vault } from "./credential.ts";
import { createProviders, type Providers } from "./identity.ts";

export type Env = SweepEnv & {
  AIDAR_ORIGIN?: string;
  AIDAR_DATABASE_URL?: string;
  /** 32 random bytes or more, base64url. */
  AIDAR_CREDENTIAL_KEY?: string;
  /** Open accounts up to which a new person may register. Missing or 0 keeps registration closed (OD-A7). */
  AIDAR_ACCOUNT_LIMIT?: string;
  /** Pre-registered external AI clients: [{"id", "name", "address", "redirect_uris": [], "source", "checked_on"}] */
  AIDAR_MCP_CLIENTS?: string;
  /** Microsoft tenants whose accounts may sign in, separated by commas. The default is personal accounts only. */
  AIDAR_MICROSOFT_TENANTS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  MICROSOFT_CLIENT_ID?: string;
  MICROSOFT_CLIENT_SECRET?: string;
};
export type App = {
  origin: string;
  /** The canonical address of the MCP resource, and the audience of every access token. */
  resource: string;
  vault: Vault;
  data: DataAccess;
  providers: Providers;
  authorizations: AuthorizationStore;
  clients: ReadonlyMap<string, Client>;
  readDocument: DocumentReader;
  accountLimit: number;
  /** The simulated drive of the tests, or null: no real drive is connected yet. */
  drive: string | null;
};

const PERSONAL_ACCOUNTS = "9188040d-6c67-4c5b-b112-36a304b66dad"; // published tenant of personal Microsoft accounts
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export class ConfigurationError extends Error {}
const fail = (name: string): never => {
  throw new ConfigurationError(name);
};
const isWebAddress = (text: unknown): text is string =>
  typeof text === "string" &&
  text.length <= 500 &&
  URL.canParse(text) &&
  text.startsWith("https://") &&
  !text.includes("#");
const isDate = (text: unknown): boolean =>
  typeof text === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  !Number.isNaN(Date.parse(text)) &&
  new Date(text).toISOString().startsWith(text);

/** A client stands here only when the official documentation of its publisher states its addresses. The entry names that
 *  source and the day of the check, so that both can be read again. */
function readClients(text: string): Map<string, Client> {
  const list: unknown = JSON.parse(text);
  if (!Array.isArray(list)) return fail("AIDAR_MCP_CLIENTS");
  const clients = new Map<string, Client>();
  for (const { id, name, address, redirect_uris, source, checked_on } of list as Record<string, unknown>[]) {
    const valid =
      typeof id === "string" &&
      /^[\x21-\x7e]{1,200}$/.test(id) &&
      typeof name === "string" &&
      name.length > 0 &&
      name.length <= 80 &&
      isWebAddress(address) &&
      address.length <= 200 &&
      isWebAddress(source) &&
      isDate(checked_on) &&
      Array.isArray(redirect_uris) &&
      redirect_uris.length > 0 &&
      redirect_uris.every(isRedirectAddress);
    if (!valid || clients.has(id)) return fail("AIDAR_MCP_CLIENTS");
    clients.set(id, { id, name, address, identifiedBy: "registered", redirectUris: redirect_uris });
  }
  return clients;
}

export async function createApp(env: Env): Promise<App> {
  const text = (name: keyof Env): string => env[name] || fail(name);
  const origin = text("AIDAR_ORIGIN");
  if (!isWebAddress(origin) || new URL(origin).origin !== origin) return fail("AIDAR_ORIGIN");
  const accountLimit = Number(env.AIDAR_ACCOUNT_LIMIT || 0);
  if (!Number.isSafeInteger(accountLimit) || accountLimit < 0) return fail("AIDAR_ACCOUNT_LIMIT");
  const tenants = (env.AIDAR_MICROSOFT_TENANTS || PERSONAL_ACCOUNTS).split(",").map((tenant) => tenant.trim());
  if (!tenants.every((tenant) => GUID.test(tenant))) return fail("AIDAR_MICROSOFT_TENANTS");
  if (env.AIDAR_SIMULATED_DRIVE && !isSimulator(env.AIDAR_SIMULATED_DRIVE)) return fail("AIDAR_SIMULATED_DRIVE");
  const data = createNeonDataAccess(text("AIDAR_DATABASE_URL"));
  return {
    origin,
    resource: `${origin}/mcp`,
    vault: await createVault(text("AIDAR_CREDENTIAL_KEY"), origin),
    data,
    providers: createProviders({
      google: { id: text("GOOGLE_CLIENT_ID"), secret: text("GOOGLE_CLIENT_SECRET") },
      microsoft: { id: text("MICROSOFT_CLIENT_ID"), secret: text("MICROSOFT_CLIENT_SECRET"), tenants },
    }),
    authorizations: createDatabaseStore(data),
    clients: readClients(env.AIDAR_MCP_CLIENTS || "[]"),
    readDocument: createDocumentReader(),
    accountLimit,
    drive: env.AIDAR_SIMULATED_DRIVE || null,
  };
}
