// The moment of the Morning Brief as its author carries it from get_context to publish_brief (Data Design 14, rule 1). The
// database makes the value and checks it again. Sealed here, no client can read it or build one.
import type { App } from "./config.ts";
import { fromBase64Url, toBase64Url } from "./credential.ts";

const PLACE = "brief-cutoff";

export const sealCutoff = async ({ vault }: App, cutoff: string): Promise<string> =>
  toBase64Url(await vault.encrypt(PLACE, cutoff));
/** Empty for a value that Aidar did not make, which the database refuses like one of another day. */
export async function openCutoff({ vault }: App, sealed: string): Promise<string> {
  try {
    return await vault.decrypt(PLACE, fromBase64Url(sealed));
  } catch {
    return "";
  }
}
