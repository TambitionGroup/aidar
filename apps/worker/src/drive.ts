// Reads folders of Google Drive v3, one request for each call. Metadata only: no file content is requested. The request
// and the answer follow the published discovery document (revision 20261215). Proven against a simulator, not the real service.

export type DriveItem = {
  ref: string;
  revision: string;
  name: string;
  modified_at: string;
  size: number | null;
  digest: string | null;
};
/** special: the name that the provider gives to a location of its own, such as the photos of a phone. */
export type DrivePage = { items: DriveItem[]; folders: { ref: string; special: string | null }[]; next: string | null };
/** parent: null for the root of a drive, and for a folder without exactly one parent. */
export type DriveFolder = { parent: string | null; special: string | null };
export type DriveFailure =
  | "unavailable"
  | "not_permitted"
  | "not_readable"
  | "missing"
  | "shortcut"
  | "shared_drive"
  | "cursor_expired"
  | "not_connected"
  | "out_of_scope";
export class DriveError extends Error {
  readonly reason: DriveFailure;
  constructor(reason: DriveFailure) {
    super(`drive: ${reason}`);
    this.reason = reason;
  }
}
export type DriveReader = {
  /** The place of an ordinary folder of the account itself. A file and a folder in the bin are missing. */
  readFolder(ref: string): Promise<DriveFolder>;
  /** A page of the direct children of a folder that was verified in this run. */
  readPage(folder: string, cursor: string | null): Promise<DrivePage>;
};
export type Send = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; redirect: "manual" },
) => Promise<Response>;

const PAGE_SIZE = 100;
const ANSWER_WITHIN_MS = 10_000;
const NATIVE = "application/vnd.google-apps.";
const SHORTCUT = `${NATIVE}shortcut`;
const FIELDS = "id,name,mimeType,trashed,parents,headRevisionId,modifiedTime,size,md5Checksum";

type File = {
  id: string;
  name: string;
  mimeType: string;
  trashed?: boolean;
  parents?: string[];
  driveId?: string;
  headRevisionId?: string;
  modifiedTime: string;
  size?: string;
  md5Checksum?: string;
};
type FileList = { files: File[]; nextPageToken?: string; incompleteSearch?: boolean };

const isFolder = ({ mimeType }: File) => mimeType === `${NATIVE}folder`;
/** A shortcut points somewhere else. It is never followed. */
const isDocument = (file: File) => !isFolder(file) && file.mimeType !== SHORTCUT;

export function googleDrive(send: Send, origin: string, token: string): DriveReader {
  async function get<Answer>(path: string, query: Record<string, string>): Promise<Answer> {
    const url = new URL(`${origin}/drive/v3/files${path}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    try {
      const response = await send(url.href, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
        redirect: "manual",
      });
      if (response.ok) return (await response.json()) as Answer;
      const { status } = response;
      const reason = ((await response.json()) as { error?: { errors?: { reason?: string }[] } }).error?.errors?.[0]
        ?.reason;
      if (status === 404) throw new DriveError("missing");
      // A token that is refused for any reason is given up, and the listing starts again (discovery, nextPageToken).
      if (status === 400 && query.pageToken) throw new DriveError("cursor_expired");
      if (status === 401) throw new DriveError("not_permitted");
      if (status === 403 && !/ratelimit/i.test(reason ?? "")) throw new DriveError("not_readable");
      throw new DriveError("unavailable");
    } catch (error) {
      if (error instanceof DriveError) throw error;
      throw new DriveError("unavailable");
    }
  }

  return {
    async readFolder(ref) {
      const file = await get<File>(`/${encodeURIComponent(ref)}`, {
        fields: "id,mimeType,trashed,parents,driveId",
        supportsAllDrives: "true", // otherwise a folder of a shared drive would look like one that is gone
      });
      if (file.driveId) throw new DriveError("shared_drive");
      if (file.mimeType === SHORTCUT && !file.trashed) throw new DriveError("shortcut");
      if (file.trashed || !isFolder(file)) throw new DriveError("missing");
      return { parent: file.parents?.length === 1 ? (file.parents[0] as string) : null, special: null };
    },
    async readPage(folder, cursor) {
      const page = await get<FileList>("", {
        q: `'${folder.replace(/[\\']/g, "\\$&")}' in parents and trashed = false`,
        pageSize: String(PAGE_SIZE),
        fields: `nextPageToken,incompleteSearch,files(${FIELDS})`,
        ...(cursor !== null && { pageToken: cursor }),
      });
      if (!Array.isArray(page.files) || page.incompleteSearch) throw new DriveError("unavailable");
      // The provider filtered already. The parent is checked again, because nothing outside the folder may be stored.
      const children = page.files.filter((file) => !file.trashed && file.parents?.includes(folder));
      return {
        folders: children.filter(isFolder).map(({ id }) => ({ ref: id, special: null })),
        items: children.filter(isDocument).map((file) => ({
          ref: file.id,
          // Documents of Google itself have no head revision, so the time of the change stands for it.
          revision: file.headRevisionId ?? file.modifiedTime,
          name: file.name,
          modified_at: file.modifiedTime,
          size: file.size === undefined ? null : Number(file.size),
          digest: file.md5Checksum ?? null,
        })),
        next: page.nextPageToken ?? null,
      };
    },
  };
}

/** The reader of one account. Only one is built, and only against a simulator. Any other drive stays visible as a gap. */
export function openDrive(simulator: string | null, account: { provider: string; connection_id: string }): DriveReader {
  if (simulator === null || account.provider !== "google_drive") throw new DriveError("not_connected");
  return googleDrive((url, init) => fetch(url, init), simulator, `simulated.${account.connection_id}`);
}
