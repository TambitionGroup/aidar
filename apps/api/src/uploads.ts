// A file from the browser into a Google Drive Inbox (API contract 05C, An upload from the browser). The bytes never pass
// here. What passes is the address of the session at the provider: a secret, which goes to the person and, encrypted, to
// the database, and into no message, log or error.
import { DriveError, openUploadDrive, type PlacedFile } from "@aidar/worker";
import { notBuilt } from "./caller.ts";
import type { App } from "./config.ts";
import { ENCRYPTION_KEY_NO, fromHex, toHex } from "./credential.ts";
import type { UserCall } from "./handlers.ts";
import { invalid, Refusal } from "./http.ts";
import { type KeptAddress, type LookAtInbox, OPERATIONS, type Stored, type UploadData } from "./operations.ts";
import { findFolders } from "./source-folders.ts";

/** A multiple of 256 KiB, as Google Drive asks for. A piece that is lost on a mobile network is sent again. */
const CHUNK_BYTES = 8 * 1024 * 1024;
const placeOf = (upload_id: string) => `upload:${upload_id}`;
const notReady = () => invalid(["folder_binding_id"], "issue.folder_not_ready");

/** Until the browser path is proven at the real provider there is no drive that takes a file (TA 09). */
const whileUnproven = ({ app, person }: UserCall) => notBuilt(app, { ...person, route: "rest:checkOnly" });

/** The folders above the Inbox as they are now. */
async function wayUp(app: App, { root_ref, drive_ref, ...look }: LookAtInbox) {
  const folders = [{ root_ref, drive_ref, new: true, known: true }];
  const [found] = await findFolders(app, { ...look, folders });
  return { chain: found?.chain ?? [], failure: found ? found.failure : "not_checked" };
}

/** The answer of the provider, or null when it says no. When it says nothing, the person tries again. */
async function orNull<Result>(work: Promise<Result>, no: DriveError["reason"][]): Promise<Result | null> {
  try {
    return await work;
  } catch (error) {
    if (!(error instanceof DriveError)) throw error;
    if (no.includes(error.reason)) return null;
    throw new Refusal("UNAVAILABLE");
  }
}

export async function openUpload(call: UserCall) {
  const { app, person, repeatable } = call;
  if (app.drive === null) return whileUnproven(call);
  const input = call.body as { folder_binding_id: string; name: string; mime_type: string; size: number };
  const { result } = await app.data.call(person, OPERATIONS.openUpload, { ...repeatable, input });
  if (result.outcome === "blocked") throw new Refusal("CAPABILITY_BLOCKED");
  if (result.outcome !== "look" && result.outcome !== "replay") return result;

  const answer = async (
    outcome: "committed" | "replay",
    data: UploadData,
    kept: KeptAddress | null,
    expires: string,
  ) => {
    const upload_url = kept && (await app.vault.decrypt(placeOf(data.upload_id), fromHex(kept.address)));
    const expires_at = new Date(expires).toISOString();
    return { outcome, data: { ...data, upload_url, expires_at, chunk_bytes: CHUNK_BYTES } } satisfies Stored<object>;
  };
  if (result.outcome === "replay") {
    const { data, address, key_no, expires_at } = result;
    const kept = address !== null && key_no !== null ? { address, key_no, expires_at } : null;
    return answer("replay", data, kept, expires_at);
  }

  const { chain, failure } = await wayUp(app, result);
  const { root_ref, drive_ref, denied, data } = result;
  if (failure || denied.some((x) => x.drive_ref === drive_ref && chain.includes(x.target_ref))) throw notReady();
  const { folder_binding_id, ...file } = input;
  const opening = openUploadDrive(app.drive, result).openUpload(root_ref, { ...file, origin: app.origin });
  const url = await orNull(opening, ["missing", "not_readable"]);
  if (url === null) throw notReady();
  const address = toHex(await app.vault.encrypt(placeOf(data.upload_id), url));
  const keep = { upload_id: data.upload_id, chain, address, key_no: ENCRYPTION_KEY_NO };
  const kept = (await app.data.call(person, OPERATIONS.keepUpload, keep)).result;
  return kept.outcome === "kept" ? answer(result.receipt, data, kept, kept.expires_at) : kept;
}

export async function completeUpload(call: UserCall) {
  const { app, person } = call;
  if (app.drive === null) return whileUnproven(call);
  const { provider_ref } = call.body as { provider_ref: string };
  const input = { id: call.params.id as string, provider_ref };
  const first = (await app.data.call(person, OPERATIONS.completeUpload, input)).result;
  if (first.outcome !== "look") return first;
  const way = await wayUp(app, first);
  const reading: Promise<PlacedFile> = openUploadDrive(app.drive, first).readFile(provider_ref);
  const file = await orNull(reading, ["missing", "not_readable", "shortcut", "shared_drive"]);
  const found = { file, ...way };
  const { result } = await app.data.call(person, OPERATIONS.completeUpload, { ...input, found });
  if (result.outcome === "look") throw new Refusal("UNAVAILABLE");
  return result;
}
