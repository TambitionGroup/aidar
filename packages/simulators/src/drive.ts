// A local stand-in for the file listing of Google Drive v3: files.get for the root and files.list for its children, with
// the fields, the page token and the error form of the published discovery document (revision 20261215). It is not
// evidence about the real service.
import { createHash, randomUUID } from "node:crypto";
import type { SimulatedRequest, SimulatedResponse } from "./identity.ts";

const ORIGIN = "https://drive.aidar.test";
const FOLDER = "application/vnd.google-apps.folder";

export type SimulatedFile = {
  id: string;
  parent: string;
  name: string;
  revision: string;
  modified: string;
  mimeType?: string;
  trashed?: boolean;
};
export type SimulatedDrive = {
  origin: string;
  serves(url: string): boolean;
  handle(request: SimulatedRequest): SimulatedResponse;
  addFolder(id: string, parent?: string): void;
  /** Adds a file, or a new revision of one that is there. */
  put(file: SimulatedFile): void;
  /** One request, after so many that still succeed, is answered with this status instead. */
  fail(status: number, reason?: string, after?: number): void;
  /** Page tokens that were handed out stop working. */
  expireTokens(): void;
  /** The service may return fewer files than were asked for. */
  limitPages(size: number): void;
  requests(): number;
};

const json = (value: unknown, status = 200): SimulatedResponse => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});
const problem = (code: number, reason: string) =>
  json({ error: { code, message: "simulated", errors: [{ domain: "global", reason, message: "simulated" }] } }, code);

export function createSimulatedDrive(): SimulatedDrive {
  const files = new Map<string, SimulatedFile>();
  const tokens = new Map<string, { query: string; from: number }>();
  let failure: { status: number; reason: string; after: number } | null = null;
  let limit = 1000;
  let requests = 0;

  const resource = ({
    id,
    parent,
    name,
    revision,
    modified,
    mimeType = "application/pdf",
    trashed = false,
  }: SimulatedFile) => ({
    ...{ id, name, mimeType, trashed, parents: [parent], modifiedTime: modified },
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

  function list(query: URLSearchParams): SimulatedResponse {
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
      requests += 1;
      if (failure && failure.after-- === 0) {
        const { status, reason } = failure;
        failure = null;
        return problem(status, reason);
      }
      if (!headers.get("authorization")?.startsWith("Bearer ")) return problem(401, "authError");
      const { pathname, searchParams } = new URL(url);
      if (method !== "GET") return problem(405, "methodNotAllowed");
      if (pathname === "/drive/v3/files") return list(searchParams);
      const file = files.get(decodeURIComponent(pathname.replace("/drive/v3/files/", "")));
      return file ? json(resource(file)) : problem(404, "notFound");
    },
    addFolder: (id, parent = "root") =>
      void files.set(id, {
        id,
        parent,
        name: id,
        revision: "",
        modified: "2027-01-04T09:00:00-05:00",
        mimeType: FOLDER,
      }),
    put: (file) => void files.set(file.id, file),
    fail: (status, reason = "backendError", after = 0) => {
      failure = { status, reason, after };
    },
    expireTokens: () => tokens.clear(),
    limitPages: (size) => {
      limit = size;
    },
    requests: () => requests,
  };
}
