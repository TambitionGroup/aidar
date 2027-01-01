// A local stand-in for the file listing of Google Drive v3: files.get for one folder and files.list for its children,
// with the fields, the page token and the error form of the published discovery document (revision 20261215). It is not
// evidence about the real service.
import { createHash, randomUUID } from "node:crypto";
import type { SimulatedRequest, SimulatedResponse } from "./identity.ts";

const ORIGIN = "https://drive.aidar.test";
const FOLDER = "application/vnd.google-apps.folder";

export type SimulatedFile = {
  id: string;
  parent: string | null;
  name: string;
  revision: string;
  modified: string;
  mimeType?: string;
  trashed?: boolean;
  /** The shared drive in which the file resides. Such a file is found only by a caller that says it knows shared drives. */
  driveId?: string;
};
export type SimulatedAccount = {
  /** Without a parent the folder lies directly in the drive, whose own reference is main. */
  addFolder(id: string, parent?: string): void;
  /** Adds a file, or a new revision of one that is there. */
  put(file: SimulatedFile): void;
};
export type SimulatedDrive = SimulatedAccount & {
  origin: string;
  serves(url: string): boolean;
  handle(request: SimulatedRequest): SimulatedResponse;
  /** The files of the account that a token opens. Any token without an account of its own opens the first one. */
  account(token: string): SimulatedAccount;
  /** One request, after so many that still succeed, is answered with this status instead. */
  fail(status: number, reason?: string, after?: number): void;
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
const problem = (code: number, reason: string) =>
  json({ error: { code, message: "simulated", errors: [{ domain: "global", reason, message: "simulated" }] } }, code);

export function createSimulatedDrive(): SimulatedDrive {
  type Files = Map<string, SimulatedFile>;
  const folder = (id: string, parent: string | null): SimulatedFile => ({
    ...{ id, parent, name: id, revision: "", modified: "2027-01-04T09:00:00-05:00", mimeType: FOLDER },
  });
  const empty = (): Files => new Map([["main", folder("main", null)]]);
  const first = empty();
  const accounts = new Map<string, Files>();
  const accountOf = (files: Files): SimulatedAccount => ({
    addFolder: (id, parent = "main") => void files.set(id, folder(id, parent)),
    put: (file) => void files.set(file.id, file),
  });
  const tokens = new Map<string, { query: string; from: number }>();
  let failure: { status: number; reason: string; after: number } | null = null;
  let limit = 1000;
  const trace: string[] = [];

  const resource = ({
    id,
    parent,
    name,
    revision,
    modified,
    mimeType = "application/pdf",
    trashed = false,
    driveId,
  }: SimulatedFile) => ({
    ...{ id, name, mimeType, trashed, ...(parent && { parents: [parent] }), modifiedTime: modified },
    ...(driveId && { driveId }),
    ...(!mimeType.startsWith("application/vnd.google-apps.") && {
      ...{
        headRevisionId: revision,
        size: "2048",
        md5Checksum: createHash("md5")
          .update(id + revision)
          .digest("hex"),
      },
    }),
  });

  function list(files: Files, query: URLSearchParams): SimulatedResponse {
    const q = query.get("q") ?? "";
    const parent = /^'((?:[^'\\]|\\.)+)' in parents and trashed = false$/.exec(q)?.[1]?.replace(/\\(.)/g, "$1");
    if (!parent) return problem(400, "invalid");
    if (!files.has(parent)) return problem(404, "notFound");
    const token = query.get("pageToken");
    const position = token === null ? { query: q, from: 0 } : tokens.get(token);
    if (position?.query !== q) return problem(400, "invalid");
    const children = [...files.values()].filter((file) => file.parent === parent && !file.trashed);
    const to = position.from + Math.min(Number(query.get("pageSize") ?? 100), limit);
    const next = to < children.length ? randomUUID() : undefined;
    if (next) tokens.set(next, { query: q, from: to });
    return json({
      ...{ kind: "drive#fileList", incompleteSearch: false, files: children.slice(position.from, to).map(resource) },
      ...(next && { nextPageToken: next }),
    });
  }

  return {
    origin: ORIGIN,
    serves: (url) => new URL(url).origin === ORIGIN,
    handle({ method, url, headers }) {
      trace.push(url);
      if (failure && failure.after-- === 0) {
        const { status, reason } = failure;
        failure = null;
        return problem(status, reason);
      }
      const token = /^Bearer (.+)$/.exec(headers.get("authorization") ?? "")?.[1];
      if (!token) return problem(401, "authError");
      const files = accounts.get(token) ?? first;
      const { pathname, searchParams } = new URL(url);
      if (method !== "GET") return problem(405, "methodNotAllowed");
      if (pathname === "/drive/v3/files") return list(files, searchParams);
      const file = files.get(decodeURIComponent(pathname.replace("/drive/v3/files/", "")));
      const hidden = file?.driveId && searchParams.get("supportsAllDrives") !== "true";
      return file && !hidden ? json(resource(file)) : problem(404, "notFound");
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
    expireTokens: () => tokens.clear(),
    limitPages: (size) => {
      limit = size;
    },
    requests: () => trace.length,
    trace: () => [...trace],
  };
}
