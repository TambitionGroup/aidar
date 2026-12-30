// Reads the Client ID Metadata Document of an AI client (API contract 06, rule 8). It is read only after the person has
// signed in, from the address that isDocumentAddress has accepted, and no redirect is followed. The timeout covers the
// whole body. Only a good document is kept in memory, for as long as its host allows and one day at most.
import { type Client, parseDocument } from "./client-identity.ts";

const MAX_BYTES = 5 * 1024;
const MAX_MILLISECONDS = 3000;
const MAX_SECONDS_KEPT = 86_400;
const MAX_KEPT = 50;

export type DocumentReader = (address: string) => Promise<Client | null>;

/** The number of seconds that a shared or private copy may live. No header means that nothing is kept. */
export function secondsToKeep(cacheControl: string | null): number {
  const directives = (cacheControl ?? "").toLowerCase().split(",");
  const parts = directives.map((part) => part.trim());
  if (parts.some((part) => /^no-(store|cache)\b/.test(part))) return 0;
  const age = parts.map((part) => /^max-age="?(\d{1,10})"?$/.exec(part)?.[1]).find((found) => found !== undefined);
  return Math.min(Number(age ?? 0), MAX_SECONDS_KEPT);
}

async function readLimited(body: ReadableStream<Uint8Array> | null): Promise<string | null> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let [text, size] = ["", 0];
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null; // leaving the loop cancels the rest
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

export function createDocumentReader(): DocumentReader {
  const kept = new Map<string, { client: Client; until: number }>();
  return async (address) => {
    const known = kept.get(address);
    if (known && Date.now() < known.until) return known.client;
    kept.delete(address);
    try {
      const response = await fetch(address, {
        ...{ redirect: "manual", signal: AbortSignal.timeout(MAX_MILLISECONDS) },
        headers: { accept: "application/json" },
      });
      const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
      if (response.status !== 200 || !/^application\/([\w.-]+\+)?json$/.test(type)) {
        await response.body?.cancel();
        return null;
      }
      const text = await readLimited(response.body);
      const client = text === null ? null : parseDocument(text, address);
      const seconds = secondsToKeep(response.headers.get("cache-control"));
      if (client && seconds > 0) {
        if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value as string);
        kept.set(address, { client, until: Date.now() + seconds * 1000 });
      }
      return client;
    } catch {
      return null; // no answer in time, no connection, or no text: the client cannot be checked
    }
  };
}
