// One file on its way from this browser to an Inbox folder of a drive (UX 21.1; BOX-02). The bytes go to the provider and
// never to Aidar. The address of the upload is a secret: it stays in the memory of the open page and ends with the session.
import type { Refused } from "./sheet.tsx";
import { isUnsure, type Store } from "./store.ts";
import type { UploadedItem, UploadReceipt } from "./types.ts";

/** The types that an Inbox takes, by the ending of the name. A phone does not always tell the type of a file. */
const TYPES: Record<string, string> = {
  ...{ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic" },
  ...{ webp: "image/webp", tif: "image/tiff", tiff: "image/tiff", txt: "text/plain", csv: "text/csv" },
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const ACCEPTED = Object.keys(TYPES)
  .map((ending) => `.${ending}`)
  .join();
const typeOf = ({ name, type }: { name: string; type: string }): string =>
  TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ??
  (type.split(";")[0]?.toLowerCase() || "application/octet-stream");

export type Upload = {
  folder: string;
  file: File;
  /** stopped: it did not go on, and it can. refused: the service said why it does not take the file. */
  phase: "opening" | "sending" | "checking" | "stopped" | "refused" | "arrived";
  sent: number;
  refused: Refused | null;
  receipt: UploadedItem | null;
};
type Session = { id: string; url: string; piece: number };
type Reply = { status: number; range: string | null; body: string };

/** How much of the file the provider holds, as its answer to a piece says. Without the header it holds nothing. */
const heldBy = (range: string | null): number => {
  const last = /^bytes=0-(\d+)$/.exec(range ?? "")?.[1];
  return last === undefined ? 0 : Number(last) + 1;
};

export function createUploads(store: Store) {
  let upload: Upload | null = null;
  let session: Session | null = null;
  let held: number | null = null; // what the provider holds. Null: it has to be asked first
  let reference: string | null = null; // the file at the provider, once its last byte arrived
  let request: XMLHttpRequest | null = null;
  const listeners = new Set<() => void>();
  const set = (change: Partial<Upload>) => {
    if (upload) upload = { ...upload, ...change };
    for (const listener of listeners) listener();
  };
  const forget = () => {
    request?.abort();
    [upload, session, held, reference, request] = [null, null, null, null, null];
    set({});
  };

  function put(url: string, range: string, body: Blob | null, moved: (bytes: number) => void): Promise<Reply> {
    return new Promise((done, fail) => {
      const sending = new XMLHttpRequest();
      request = sending;
      sending.open("PUT", url);
      sending.setRequestHeader("content-range", range);
      sending.timeout = 300_000;
      sending.upload.onprogress = ({ loaded }) => moved(loaded);
      sending.onload = () =>
        done({ status: sending.status, range: sending.getResponseHeader("range"), body: sending.responseText });
      for (const end of ["onerror", "ontimeout", "onabort"] as const) sending[end] = () => fail(new Error(end));
      sending.send(body);
    });
  }

  /** Every step asks whether the upload is still the one that it began with: the person may have left. */
  async function run(): Promise<void> {
    const own = upload;
    if (!own) return;
    const { file, folder } = own;
    const gone = () => upload?.file !== file;
    if (!session) {
      set({ phase: "opening", sent: 0, refused: null });
      const input = { folder_binding_id: folder, name: file.name, mime_type: typeOf(file), size: file.size };
      const opened = await store.change<{ data: UploadReceipt }>("/api/v1/uploads", input);
      if (gone() || !opened) return;
      if ("failure" in opened) return stopWith(opened);
      const { upload_id: id, upload_url: url, chunk_bytes: piece } = opened.value.data;
      if (url === null) return set({ phase: "stopped" }); // it ended. The next attempt opens another one
      session = { id, url, piece };
      held = null;
    }
    while (reference === null) {
      const { url, piece } = session;
      const from = held;
      const to = from === null ? 0 : Math.min(from + piece, file.size);
      const range = from === null ? `bytes */${file.size}` : `bytes ${from}-${to - 1}/${file.size}`;
      set({ phase: "sending", refused: null, ...(from !== null && { sent: from }) });
      let reply: Reply;
      try {
        reply = await put(url, range, from === null ? null : file.slice(from, to), (bytes) => {
          if (!gone() && from !== null) set({ sent: Math.min(from + bytes, to) });
        });
      } catch {
        held = null;
        return gone() ? undefined : set({ phase: "stopped" });
      }
      if (gone()) return;
      if (reply.status === 200 || reply.status === 201) {
        reference = idIn(reply.body);
        if (reference === null) return set({ phase: "stopped" });
      } else if (reply.status === 308) {
        const now = heldBy(reply.range);
        // A provider that took nothing of a piece would be sent the same piece for ever.
        if (from !== null && now <= from) {
          held = null;
          return set({ phase: "stopped", sent: now });
        }
        held = now;
      } else {
        // The provider no longer knows this upload. What arrived of it counts for nothing.
        if (reply.status === 404 || reply.status === 410) [session, held] = [null, null];
        else held = null;
        return set({ phase: "stopped" });
      }
    }
    set({ phase: "checking", sent: file.size, refused: null });
    const path = `/api/v1/uploads/${encodeURIComponent(session.id)}/complete`;
    // No screen asked for this answer, so it takes none away: the person may be typing on one of them.
    const stored = await store.change<{ data: UploadedItem }>(path, { provider_ref: reference }, "POST");
    if (gone() || !stored) return;
    if ("failure" in stored) return stopWith(stored);
    [session, held, reference] = [null, null, null];
    set({ phase: "arrived", receipt: stored.value.data });
  }
  function stopWith(refused: Refused): void {
    const again = isUnsure(refused.failure);
    if (!again) [session, held, reference] = [null, null, null];
    set({ phase: again ? "stopped" : "refused", refused: again ? null : refused });
  }

  const resume = () => {
    if (upload?.phase === "stopped") void run();
  };
  // The phone found its network again. Nobody has to press for that.
  addEventListener("online", resume);
  store.subscribe(() => {
    if (upload && store.get().phase !== "in") forget();
  });
  return {
    get: () => upload,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start(folder: string, file: File) {
      forget();
      upload = { folder, file, phase: "opening", sent: 0, refused: null, receipt: null };
      void run();
    },
    resume,
    forget,
  };
}
export type Uploads = ReturnType<typeof createUploads>;

function idIn(body: string): string | null {
  try {
    const { id } = JSON.parse(body) as { id?: unknown };
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}
