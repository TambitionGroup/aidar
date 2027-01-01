// The page of an original at its provider. The address is made at the moment of opening and is stored nowhere. It
// carries no credential: the provider asks for its own sign-in.
import { providerRef } from "@aidar/contracts";

const PAGES: Record<string, (ref: string) => string> = {
  google_drive: (ref) => `https://drive.google.com/open?id=${ref}`,
  onedrive: (ref) => `https://onedrive.live.com/?id=${ref}`,
  gmail: (ref) => `https://mail.google.com/mail/#all/${ref}`,
  outlook: (ref) => `https://outlook.office365.com/owa/?ItemID=${ref}&exvsurl=1&viewmodel=ReadMessageItem`,
};
const MAIL = ["gmail", "outlook"];

export const originalAddress = (provider: string, ref: string): string | null =>
  Object.hasOwn(PAGES, provider)
    ? (PAGES[provider]?.(encodeURIComponent(MAIL.includes(provider) ? providerRef(ref) : ref)) ?? null)
    : null;
