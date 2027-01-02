// Reads folders of Google Drive v3 and of OneDrive, one request for each call. Metadata only: no file content is
// requested, and what a browser uploads does not pass here. Google Drive follows its published discovery document (revision 20261215), OneDrive the pages of Microsoft
// Graph v1.0 about driveItem, its children, paging and errors (read on 1 January 2027). Proven against a simulator, not
// against the real services.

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
  /** The same for a file or a folder that Aidar knows already. One in the bin, or below a folder there, is missing. */
  readItem(ref: string): Promise<DriveFolder>;
  /** A page of the direct children of a folder that was verified in this run. */
  readPage(folder: string, cursor: string | null): Promise<DrivePage>;
};
export type NewFile = {
  name: string;
  mime_type: string;
  size: number;
  /** The address of the page that will send the bytes. */
  origin: string;
};
/** One file as a listing gives it, with the folder that it lies in directly and its type at the provider. */
export type PlacedFile = DriveItem & { parent: string | null; mime_type: string };
/** A drive that also takes a file from a browser. */
export type UploadDrive = DriveReader & {
  /** An address for the bytes of one new file in this folder. Whoever holds it can write that file, so it is a secret. */
  openUpload(folder: string, file: NewFile): Promise<string>;
  /** One file of the account itself. One in the bin is missing, and so is a folder. */
  readFile(ref: string): Promise<PlacedFile>;
};
type Init = {
  headers: Record<string, string>;
  signal: AbortSignal;
  redirect: "manual";
  method?: string;
  body?: string;
};
export type Send = (url: string, init: Init) => Promise<Response>;

const PAGE_SIZE = 100;
const ANSWER_WITHIN_MS = 10_000;

type FailureOf = (status: number, body: unknown) => DriveFailure;

/** One request with the sign-in of the account. failureOf says what a refusal means, from its status and its body. */
async function ask<Answer>(
  send: Send,
  url: string,
  token: string,
  failureOf: FailureOf,
  read: (response: Response) => Answer | Promise<Answer>,
  { headers, ...rest }: Partial<Init> = {},
): Promise<Answer> {
  try {
    const response = await send(url, {
      headers: { ...headers, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
      redirect: "manual",
      ...rest,
    });
    if (response.ok) return await read(response);
    throw new DriveError(failureOf(response.status, await response.json()));
  } catch (error) {
    if (error instanceof DriveError) throw error;
    throw new DriveError("unavailable");
  }
}
const getJson = <Answer>(send: Send, url: string, token: string, failureOf: FailureOf): Promise<Answer> =>
  ask(send, url, token, failureOf, (response) => response.json() as Promise<Answer>);

// Google Drive

const NATIVE = "application/vnd.google-apps.";
const SHORTCUT = `${NATIVE}shortcut`;
const FIELDS = "id,name,mimeType,trashed,parents,headRevisionId,modifiedTime,size,md5Checksum";
/** Where the service takes the bytes of a file. The page may connect to this path and to no other of the service. */
const UPLOAD = "/upload/drive/v3/files";
const LONGEST_ADDRESS = 2000;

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
const itemOf = (file: File): DriveItem => ({
  ref: file.id,
  // Documents of Google itself have no head revision, so the time of the change stands for it.
  revision: file.headRevisionId ?? file.modifiedTime,
  name: file.name,
  modified_at: file.modifiedTime,
  size: file.size === undefined ? null : Number(file.size),
  digest: file.md5Checksum ?? null,
});
/** What a refusal of Google means. Too many requests and a full drive say nothing about the folder. */
function googleFailure(status: number, body: unknown): DriveFailure {
  if (status === 404) return "missing";
  if (status === 401) return "not_permitted";
  const reason = (body as { error?: { errors?: { reason?: string }[] } }).error?.errors?.[0]?.reason;
  return status === 403 && !/ratelimit|quota/i.test(reason ?? "") ? "not_readable" : "unavailable";
}

export function googleDrive(send: Send, origin: string, token: string): UploadDrive {
  async function get<Answer>(path: string, query: Record<string, string>): Promise<Answer> {
    const url = new URL(`${origin}/drive/v3/files${path}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    // A token that is refused for any reason is given up, and the listing starts again (discovery, nextPageToken).
    return getJson(send, url.href, token, (status, body) =>
      status === 400 && query.pageToken ? "cursor_expired" : googleFailure(status, body),
    );
  }

  /** One file or folder of the account itself that is not in the bin. */
  async function readOne(ref: string, fields: string): Promise<File> {
    const file = await get<File>(`/${encodeURIComponent(ref)}`, {
      fields,
      supportsAllDrives: "true", // otherwise a folder of a shared drive would look like one that is gone
    });
    if (file.driveId) throw new DriveError("shared_drive");
    // trashed is also true for whatever lies below a folder in the bin, although its parent stays the same.
    if (file.trashed) throw new DriveError("missing");
    if (file.mimeType === SHORTCUT) throw new DriveError("shortcut");
    return file;
  }
  const parentOf = ({ parents }: File) => (parents?.length === 1 ? (parents[0] as string) : null);

  async function placeOf(ref: string, folderOnly: boolean): Promise<DriveFolder> {
    const file = await readOne(ref, "id,mimeType,trashed,parents,driveId");
    if (folderOnly && !isFolder(file)) throw new DriveError("missing");
    return { parent: parentOf(file), special: null };
  }

  return {
    readFolder: (ref) => placeOf(ref, true),
    readItem: (ref) => placeOf(ref, false),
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
        items: children.filter(isDocument).map(itemOf),
        next: page.nextPageToken ?? null,
      };
    },
    async readFile(ref) {
      const file = await readOne(ref, `${FIELDS},driveId`);
      if (isFolder(file)) throw new DriveError("missing");
      return { ...itemOf(file), parent: parentOf(file), mime_type: file.mimeType };
    },
    async openUpload(folder, { name, mime_type, size, origin: page }) {
      // The published pages do not say what a browser on another address needs. The origin of the page goes along,
      // because the service answers a browser for the origin that the session was asked for with (N240, CP-07).
      const headers = {
        ...{ "content-type": "application/json; charset=UTF-8", origin: page },
        ...{ "x-upload-content-type": mime_type, "x-upload-content-length": String(size) },
      };
      const body = JSON.stringify({ name, mimeType: mime_type, parents: [folder] });
      // Otherwise the administrator of a company could have every new file shown to all of it.
      const query = "uploadType=resumable&ignoreDefaultVisibility=true&fields=id";
      const address = await ask(
        ...([send, `${origin}${UPLOAD}?${query}`, token, googleFailure] as const),
        (response) => response.headers.get("location"),
        { method: "POST", headers, body },
      );
      const isOurs = address?.startsWith(`${origin}${UPLOAD}?`) && address.length <= LONGEST_ADDRESS;
      if (!address || !isOurs) throw new DriveError("unavailable");
      return address;
    },
  };
}

// OneDrive

const GRAPH = "/v1.0/me/drive/items";
const PLACE_FIELDS = "id,folder,package,root,remoteItem,deleted,specialFolder,parentReference";
const PAGE_FIELDS = `${PLACE_FIELDS},bundle,name,size,lastModifiedDateTime,cTag,eTag,file`;
/** Special folders that hold ordinary files. Any other one, also one that Aidar does not know, is for a person to judge. */
const ORDINARY = ["approot", "documents", "music"];
const LONGEST_POSITION = 4000; // characters that the database takes

type Item = {
  id: string;
  name: string;
  size?: number;
  lastModifiedDateTime: string;
  cTag?: string;
  eTag?: string;
  parentReference?: { id?: string };
  file?: { hashes?: { quickXorHash?: string } };
  specialFolder?: { name?: string };
} & Partial<Record<"folder" | "package" | "bundle" | "root" | "remoteItem" | "deleted", object>>;
type ItemList = { value: Item[]; "@odata.nextLink"?: string };

/** A package, such as a notebook, is one document, although it can have children. */
const isPlain = (item: Item) => item.folder !== undefined && item.package === undefined;
const specialOf = ({ specialFolder }: Item) => {
  const name = specialFolder && (specialFolder.name ?? "unnamed").toLowerCase();
  return name === undefined || ORDINARY.includes(name) ? null : name;
};

export function oneDrive(send: Send, origin: string, token: string): DriveReader {
  const get = <Answer>(url: string, goesOn: boolean): Promise<Answer> =>
    getJson(send, url, token, (status, body) => {
      if (status === 404) return "missing";
      if ((status === 400 || status === 410) && goesOn) return "cursor_expired";
      if (status === 401) return "not_permitted";
      const code = (body as { error?: { code?: string } }).error?.code;
      return status === 403 && code === "accessDenied" ? "not_readable" : "unavailable";
    });
  const addressOf = (ref: string, query: string) => `${origin}${GRAPH}/${encodeURIComponent(ref)}${query}`;
  /** The next page has an address of its own, to be used as it is. It gets the sign-in only at the service itself. */
  const isOurs = (address: unknown): address is string =>
    typeof address === "string" && address.length <= LONGEST_POSITION && address.startsWith(`${origin}/v1.0/`);

  async function placeOf(ref: string, folderOnly: boolean): Promise<DriveFolder> {
    const item = await get<Item>(addressOf(ref, `?$select=${PLACE_FIELDS}`), false);
    // An item in the recycle bin is not found. OneDrive Personal can name one, and then says so.
    if (item.deleted) throw new DriveError("missing");
    if (item.remoteItem) throw new DriveError("shortcut");
    if (folderOnly && !isPlain(item)) throw new DriveError("missing");
    return { parent: item.root ? null : (item.parentReference?.id ?? null), special: specialOf(item) };
  }

  return {
    readFolder: (ref) => placeOf(ref, true),
    readItem: (ref) => placeOf(ref, false),
    async readPage(folder, cursor) {
      if (cursor !== null && !isOurs(cursor)) throw new DriveError("cursor_expired");
      const first = addressOf(folder, `/children?$select=${PAGE_FIELDS}&$top=${PAGE_SIZE}`);
      const page = await get<ItemList>(cursor ?? first, cursor !== null);
      const next = page["@odata.nextLink"] ?? null;
      // A child that does not name the folder as its parent could not be told from one that lies outside. Nothing is
      // left out without a word, so the whole page counts as not read.
      const isWhole = Array.isArray(page.value) && page.value.every((item) => item.parentReference?.id === folder);
      if (!isWhole || (next !== null && !isOurs(next))) throw new DriveError("unavailable");
      const children = page.value.filter((item) => !item.deleted && !item.remoteItem && !item.bundle);
      return {
        folders: children.filter(isPlain).map((item) => ({ ref: item.id, special: specialOf(item) })),
        items: children
          .filter((item) => !isPlain(item))
          .map((item) => ({
            ref: item.id,
            // cTag changes with the content only, and not every item has one.
            revision: item.cTag ?? item.eTag ?? item.lastModifiedDateTime,
            name: item.name,
            modified_at: item.lastModifiedDateTime,
            size: item.size ?? null,
            digest: item.file?.hashes?.quickXorHash ?? null, // the only one that both kinds of OneDrive have
          })),
        next,
      };
    },
  };
}

const READERS: Record<string, (send: Send, origin: string, token: string) => DriveReader> = {
  google_drive: googleDrive,
  onedrive: oneDrive,
};

type Account = { provider: string; connection_id: string };
const overNetwork: Send = (url, init) => fetch(url, init);
const simulatedToken = ({ connection_id }: Account) => `simulated.${connection_id}`;

/** The reader of one account, only against a simulator. Any other drive stays visible as a gap. */
export function openDrive(simulator: string | null, account: Account): DriveReader {
  const reader = READERS[account.provider];
  if (simulator === null || !reader) throw new DriveError("not_connected");
  return reader(overNetwork, simulator, simulatedToken(account));
}
/** The same for a file from a browser, which only Google Drive takes in this version (INB-01). */
export function openUploadDrive(simulator: string | null, account: Account): UploadDrive {
  if (simulator === null || account.provider !== "google_drive") throw new DriveError("not_connected");
  return googleDrive(overNetwork, simulator, simulatedToken(account));
}
