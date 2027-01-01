// The access list ALLOWED_USERS: who may use Aidar, by provider and stable subject and never by mail address
// (AIDAR-ACS-1.0-RC1). The database gets digests only. An entry and a digest are never logged and never returned,
// except the own entry to the person whom it describes.

/** In the order of the list. invalid: how many entries let nobody in because of their form. */
export type AccessList = { digests: readonly Uint8Array[]; invalid: number };

const GOOGLE = "https://accounts.google.com";
const MICROSOFT = "https://login.microsoftonline.com";
const SUBJECT = "[A-Za-z0-9_-]{1,255}";
const GUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const ENTRY = new RegExp(
  `^(?:google|microsoft:(?<tenant>${GUID.replaceAll("a-f", "a-fA-F")})):(?<subject>${SUBJECT})$`,
);
const MICROSOFT_ISSUER = new RegExp(`^${MICROSOFT}/(${GUID})/v2\\.0$`);

/** Issuer and subject are the identity of an account (TA IAM-01). access.set_digest computes the same. */
export const identityDigest = async (issuer: string, subject: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${issuer}\n${subject}`)));

export async function readAccessList(text: string | undefined): Promise<AccessList> {
  const entries = (text ?? "").split(/[\n,;]/).map((entry) => entry.trim());
  const digests: Uint8Array[] = [];
  let invalid = 0;
  for (const entry of entries.filter(Boolean)) {
    const { tenant, subject } = ENTRY.exec(entry)?.groups ?? {};
    if (!subject) invalid += 1;
    else digests.push(await identityDigest(tenant ? `${MICROSOFT}/${tenant.toLowerCase()}/v2.0` : GOOGLE, subject));
  }
  return { digests, invalid };
}

/** The line that lets this identity in, or null when no line can. */
export function entryOf(issuer: string, subject: string): string | null {
  const tenant = MICROSOFT_ISSUER.exec(issuer)?.[1];
  const entry = issuer === GOOGLE ? `google:${subject}` : `microsoft:${tenant}:${subject}`;
  return ENTRY.test(entry) ? entry : null;
}
