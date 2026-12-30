// Reads one page of one folder of Google Drive v3. Metadata only: no file content is requested. The request and the
// answer follow the published discovery document (revision 20261215). Proven against a simulator, not the real service.

export type DriveItem = {
  ref: string;
  revision: string;
  name: string;
  modified_at: string;
  size: number | null;
  digest: string | null;
};
export type DrivePage = { items: DriveItem[]; next: string | null };
export type DriveFailure = "unavailable" | "not_permitted" | "root_missing" | "cursor_expired" | "not_connected";
export class DriveError extends Error {
  readonly reason: DriveFailure;
  constructor(reason: DriveFailure) {
    super(`drive: ${reason}`);
    this.reason = reason;
  }
}
export type DriveReader = { readPage(root: string, cursor: string | null): Promise<DrivePage> };
export type Send = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; redirect: "manual" },
) => Promise<Response>;

const PAGE_SIZE = 100;
const ANSWER_WITHIN_MS = 10_000;
const NATIVE = "application/vnd.google-apps.";
const FIELDS = "id,name,mimeType,trashed,parents,headRevisionId,modifiedTime,size,md5Checksum";

type File = {
  id: string;
  name: string;
  mimeType: string;
  trashed?: boolean;
  parents?: string[];
  headRevisionId?: string;
  modifiedTime: string;
  size?: string;
  md5Checksum?: string;
};
type FileList = { files: File[]; nextPageToken?: string; incompleteSearch?: boolean };

/** A folder is read again as its own root, and a shortcut points somewhere else. Neither is a document. */
const isDocument = ({ mimeType }: File) => mimeType !== `${NATIVE}folder` && mimeType !== `${NATIVE}shortcut`;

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
      if (status === 404) throw new DriveError("root_missing");
      // A token that is refused for any reason is given up, and the listing starts again (discovery, nextPageToken).
      if (status === 400 && query.pageToken) throw new DriveError("cursor_expired");
      if (status === 401 || (status === 403 && !/ratelimit/i.test(reason ?? ""))) throw new DriveError("not_permitted");
      throw new DriveError("unavailable");
    } catch (error) {
      if (error instanceof DriveError) throw error;
      throw new DriveError("unavailable");
    }
  }

  return {
    async readPage(root, cursor) {
      if (cursor === null) {
        // The listing of a folder in the bin is empty. That must not count as a folder that was read.
        const folder = await get<File>(`/${encodeURIComponent(root)}`, { fields: "id,mimeType,trashed" });
        if (folder.trashed || folder.mimeType !== `${NATIVE}folder`) throw new DriveError("root_missing");
      }
      const page = await get<FileList>("", {
        q: `'${root.replace(/[\\']/g, "\\$&")}' in parents and trashed = false`,
        pageSize: String(PAGE_SIZE),
        fields: `nextPageToken,incompleteSearch,files(${FIELDS})`,
        ...(cursor !== null && { pageToken: cursor }),
      });
      if (!Array.isArray(page.files) || page.incompleteSearch) throw new DriveError("unavailable");
      return {
        // The provider filtered already. The parent is checked again, because nothing outside the root may be stored.
        items: page.files
          .filter((file) => isDocument(file) && !file.trashed && file.parents?.includes(root))
          .map((file) => ({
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
