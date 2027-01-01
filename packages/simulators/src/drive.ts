// A local stand-in for two services that list files. Google Drive v3: files.get for one item and files.list for the
// children of a folder, with the fields, the page token and the error form of the published discovery document (revision
// 20261215). Microsoft Graph v1.0: driveItem and its children below /me/drive/items, as documented on 1 January 2027.
// Both show the same files, each in its own way. Google Drive also takes a new file in pieces, as its page about resumable
// uploads says (read on 1 January 2027). It is not evidence about the real services.
import { createHash, randomUUID } from "node:crypto";
import type { SimulatedRequest, SimulatedResponse } from "./identity.ts";

const ORIGIN = "https://drive.aidar.test";
const FOLDER = "application/vnd.google-apps.folder";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const GRAPH = "/v1.0/me/drive/items/";
const UPLOAD = "/upload/drive/v3/files";
const PIECE = 256 * 1024; // every piece but the last is a multiple of it

export type SimulatedFile = {
  id: string;
  parent: string | null;
  name: string;
  revision: string;
  modified: string;
  mimeType?: string;
  trashed?: boolean;
  /** In bytes. */
  size?: number;
  /** The shared drive in which the file resides. Such a file is found only by a caller that says it knows shared drives. */
  driveId?: string;
  /** The name of a special folder. Only Microsoft Graph has such a mark. */
  special?: string;
};
export type SimulatedAccount = {
  /** Without a parent the folder lies directly in the drive, whose own reference is main. */
  addFolder(id: string, parent?: string, special?: string): void;
  /** Adds a file, or a new revision of one that is there. */
  put(file: SimulatedFile): void;
  /** Puts a file or a folder, with everything below it, somewhere else. */
  move(id: string, parent: string): void;
  /** Into the bin or back. Whatever lies below goes along, and keeps its parent. */
  trash(id: string, trashed?: boolean): void;
  /** Deletes it for good, with everything below it. */
  remove(id: string): void;
  /** The listing of one folder, or any question about one file, is refused from now on. Null: answered again. */
  refuse(id: string, status: number | null): void;
};
export type SimulatedDrive = SimulatedAccount & {
  origin: string;
  serves(url: string): boolean;
  handle(request: SimulatedRequest): SimulatedResponse;
  /** The files of the account that a token opens. Any token without an account of its own opens the first one. */
  account(token: string): SimulatedAccount;
  /** One request, after so many that still succeed, is answered with this status instead. */
  fail(status: number, reason?: string, after?: number): void;
  /** Addresses for an upload that were handed out stop working. */
  expireUploads(): void;
  /** Page tokens that were handed out stop working. */
  expireTokens(): void;
  /** The service may return fewer files than were asked for. */
  limitPages(size: number): void;
  requests(): number;
  /** The address of every request, so that a test can show what was never asked for. */
  trace(): string[];
};

const json = (value: unknown, status = 200): SimulatedResponse => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});
const googleProblem = (code: number, reason: string) =>
  json({ error: { code, message: "simulated", errors: [{ domain: "global", reason, message: "simulated" }] } }, code);
const graphProblem = (status: number, code: string) => json({ error: { code, message: "simulated" } }, status);

export function createSimulatedDrive(): SimulatedDrive {
  type Files = Map<string, SimulatedFile>;
  const folder = (id: string, parent: string | null): SimulatedFile => ({
    ...{ id, parent, name: id, revision: "", modified: "2027-01-04T09:00:00-05:00", mimeType: FOLDER },
  });
  const empty = (): Files => new Map([["main", folder("main", null)]]);
  const first = empty();
  const accounts = new Map<string, Files>();
  const refused = new Map<string, number>();
  const accountOf = (files: Files): SimulatedAccount => {
    const change = (id: string, to: Partial<SimulatedFile>) => {
      const file = files.get(id);
      if (!file) throw new Error(`no file ${id}`);
      files.set(id, { ...file, ...to });
    };
    const remove = (id: string) => {
      files.delete(id);
      for (const file of [...files.values()]) if (file.parent === id) remove(file.id);
    };
    return {
      ...{
        remove,
        addFolder: (id, parent = "main", special) =>
          void files.set(id, { ...folder(id, parent), ...(special && { special }) }),
      },
      put: (file) => void files.set(file.id, file),
      move: (id, parent) => change(id, { parent }),
      trash: (id, trashed = true) => change(id, { trashed }),
      refuse: (id, status) => void (status === null ? refused.delete(id) : refused.set(id, status)),
    };
  };
  /** In the bin itself, or below a folder that is. */
  const inBin = (files: Files, file: SimulatedFile | undefined): boolean =>
    file !== undefined && (file.trashed === true || inBin(files, files.get(file.parent ?? "")));
  const tokens = new Map<string, { query: string; from: number }>();
  type Upload = { files: Files; parent: string; name: string; mimeType: string; received: number; id: string | null };
  const uploads = new Map<string, Upload>();
  let failure: { status: number; reason: string; after: number } | null = null;
  let limit = 1000;
  const trace: string[] = [];

  const googleFile = (files: Files, file: SimulatedFile) => {
    const { id, parent, name, revision, modified, mimeType = "application/pdf", driveId, size = 2048 } = file;
    return {
      ...{
        id,
        name,
        mimeType,
        trashed: inBin(files, file),
        ...(parent && { parents: [parent] }),
        modifiedTime: modified,
      },
      ...(driveId && { driveId }),
      ...(!mimeType.startsWith("application/vnd.google-apps.") && {
        ...{ headRevisionId: revision, size: String(size) },
        md5Checksum: createHash("md5")
          .update(id + revision)
          .digest("hex"),
      }),
    };
  };

  function googleList(files: Files, query: URLSearchParams): SimulatedResponse {
    const q = query.get("q") ?? "";
    const parent = /^'((?:[^'\\]|\\.)+)' in parents and trashed = false$/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    if (!parent) return googleProblem(400, "invalid");
    if (!files.has(parent)) return googleProblem(404, "notFound");
    const status = refused.get(parent);
    if (status) return googleProblem(status, "backendError");
    const token = query.get("pageToken");
    const position = token === null ? { query: q, from: 0 } : tokens.get(token);
    if (position?.query !== q) return googleProblem(400, "invalid");
    const children = [...files.values()].filter((file) => file.parent === parent && !inBin(files, file));
    const to = position.from + Math.min(Number(query.get("pageSize") ?? 100), limit);
    const next = to < children.length ? randomUUID() : undefined;
    if (next) tokens.set(next, { query: q, from: to });
    return json({
      ...{
        kind: "drive#fileList",
        incompleteSearch: false,
        files: children.slice(position.from, to).map((file) => googleFile(files, file)),
      },
      ...(next && { nextPageToken: next }),
    });
  }

  /** Opens an address for one new file. The bytes come later, from whoever holds the address. */
  function openUpload(files: Files, query: URLSearchParams, body: string): SimulatedResponse {
    if (query.get("uploadType") !== "resumable") return googleProblem(400, "badRequest");
    const { name, mimeType, parents = ["main"] } = JSON.parse(body) as Record<string, string> & { parents?: string[] };
    const [parent = ""] = parents;
    const folderThere = files.get(parent);
    if (parents.length !== 1 || !name || !mimeType) return googleProblem(400, "invalid");
    if (folderThere?.mimeType !== FOLDER || inBin(files, folderThere)) return googleProblem(404, "notFound");
    if (refused.has(parent)) return googleProblem(refused.get(parent) as number, "insufficientFilePermissions");
    const upload = randomUUID();
    uploads.set(upload, { files, parent, name, mimeType, received: 0, id: null });
    const location = `${ORIGIN}${UPLOAD}?uploadType=resumable&upload_id=${upload}`;
    return { status: 200, headers: { location, "content-length": "0" }, body: "" };
  }
  /** A piece of a file, or the question how much has arrived. It asks for no sign-in. */
  function takePiece(upload: Upload | undefined, range: string | null, body: string): SimulatedResponse {
    if (!upload) return googleProblem(404, "notFound");
    const done = () => json({ id: upload.id });
    const { received } = upload;
    const more = (): SimulatedResponse => ({
      ...{ status: 308, body: "" },
      headers: upload.received === 0 ? {} : { range: `bytes=0-${upload.received - 1}` },
    });
    if (upload.id !== null) return done();
    const size = Buffer.byteLength(body);
    const [, from = "0", to = String(size - 1), total = String(size)] =
      /^bytes (?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(range ?? "") ?? [];
    if (range?.startsWith("bytes */") || Number(from) !== received) return more();
    const isLast = Number(to) + 1 === Number(total);
    if (Number(to) + 1 - received !== size || (!isLast && size % PIECE !== 0)) return googleProblem(400, "badRequest");
    upload.received += size;
    if (!isLast) return more();
    upload.id = randomUUID();
    const { files, parent, name, mimeType, id } = upload;
    const modified = new Date().toISOString();
    files.set(id, { id, parent, name, mimeType, modified, revision: randomUUID(), size: upload.received });
    return done();
  }

  /** What Graph says about an item. Nothing in the bin is found, so the reader never learns that it is there. */
  const graphItem = (files: Files, file: SimulatedFile, query: URLSearchParams) => {
    const { id, parent, name, revision, modified, mimeType = "application/pdf", special, size = 2048 } = file;
    const isNotebook = mimeType.startsWith("application/vnd.google-apps.") && ![FOLDER, SHORTCUT].includes(mimeType);
    const children = [...files.values()].filter((other) => other.parent === id && !inBin(files, other));
    const all: Record<string, unknown> = {
      ...{
        id,
        name,
        size,
        lastModifiedDateTime: new Date(modified).toISOString(),
        eTag: `"{${id}},${modified}"`,
      },
      parentReference: { driveId: "simulated", driveType: "personal", ...(parent && { id: parent }) },
      ...(parent === null && { root: {} }),
      ...(mimeType === FOLDER && { folder: { childCount: children.length } }),
      ...(mimeType === SHORTCUT && { remoteItem: { id: `${id}-elsewhere`, folder: {} } }),
      ...(isNotebook && { package: { type: "oneNote" } }),
      ...(special && { specialFolder: { name: special } }),
      ...(![FOLDER, SHORTCUT].includes(mimeType) &&
        !isNotebook && {
          cTag: `"c:{${id}},${revision}"`,
          file: {
            mimeType,
            hashes: {
              quickXorHash: createHash("sha1")
                .update(id + revision)
                .digest("base64"),
            },
          },
        }),
    };
    const chosen = query.get("$select")?.split(",");
    return chosen ? Object.fromEntries(Object.entries(all).filter(([name]) => chosen.includes(name))) : all;
  };

  function graph(files: Files, path: string, query: URLSearchParams): SimulatedResponse {
    const [, ref = "", list] = /^([^/]+)(\/children)?$/.exec(path) ?? [];
    const file = files.get(decodeURIComponent(ref));
    if (!file || file.driveId || inBin(files, file)) return graphProblem(404, "itemNotFound");
    const status = refused.get(file.id);
    if (status && (list || file.mimeType !== FOLDER))
      return graphProblem(status, status === 403 ? "accessDenied" : "serviceNotAvailable");
    if (!list) return json(graphItem(files, file, query));
    const token = query.get("$skiptoken");
    const position = token === null ? { query: ref, from: 0 } : tokens.get(token);
    if (position?.query !== ref) return graphProblem(400, "invalidRequest");
    const children = [...files.values()].filter(
      (other) => other.parent === file.id && !other.driveId && !inBin(files, other),
    );
    const to = position.from + Math.min(Number(query.get("$top") ?? 200), limit);
    const more = new URL(`${ORIGIN}${GRAPH}${path}?${query}`);
    if (to < children.length) {
      const next = randomUUID();
      tokens.set(next, { query: ref, from: to });
      more.searchParams.set("$skiptoken", next);
    }
    return json({
      value: children.slice(position.from, to).map((child) => graphItem(files, child, query)),
      ...(to < children.length && { "@odata.nextLink": more.href }),
    });
  }

  return {
    origin: ORIGIN,
    serves: (url) => new URL(url).origin === ORIGIN,
    handle({ method, url, headers, body }) {
      trace.push(url);
      const { pathname, searchParams } = new URL(url);
      const problem = pathname.startsWith(GRAPH) ? graphProblem : googleProblem;
      if (failure && failure.after-- === 0) {
        const { status, reason } = failure;
        failure = null;
        return problem(status, reason);
      }
      if (method === "PUT" && pathname === UPLOAD)
        return takePiece(uploads.get(searchParams.get("upload_id") ?? ""), headers.get("content-range"), body);
      const token = /^Bearer (.+)$/.exec(headers.get("authorization") ?? "")?.[1];
      if (!token) return problem(401, "authError");
      const files = accounts.get(token) ?? first;
      if (method === "POST" && pathname === UPLOAD) return openUpload(files, searchParams, body);
      if (method !== "GET") return problem(405, "methodNotAllowed");
      if (pathname.startsWith(GRAPH)) return graph(files, pathname.slice(GRAPH.length), searchParams);
      if (pathname === "/drive/v3/files") return googleList(files, searchParams);
      const file = files.get(decodeURIComponent(pathname.replace("/drive/v3/files/", "")));
      const status = refused.get(file?.id ?? "");
      if (status && file?.mimeType !== FOLDER) return problem(status, "backendError");
      const hidden = file?.driveId && searchParams.get("supportsAllDrives") !== "true";
      return file && !hidden ? json(googleFile(files, file)) : problem(404, "notFound");
    },
    ...accountOf(first),
    account: (token) => {
      const files = accounts.get(token) ?? empty();
      accounts.set(token, files);
      return accountOf(files);
    },
    fail: (status, reason = "backendError", after = 0) => {
      failure = { status, reason, after };
    },
    expireUploads: () => uploads.clear(),
    expireTokens: () => tokens.clear(),
    limitPages: (size) => {
      limit = size;
    },
    requests: () => trace.length,
    trace: () => [...trace],
  };
}
