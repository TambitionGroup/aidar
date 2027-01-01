import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeEach, describe, expect, it } from "vitest";
import { type DrivePage, googleDrive } from "../src/drive.ts";

let simulator: ReturnType<typeof createSimulatedDrive>;
const send = async (url: string, init: { headers: Record<string, string> }) => {
  const { status, body, headers } = simulator.handle({
    method: "GET",
    url,
    headers: new Headers(init.headers),
    body: "",
  });
  return new Response(body, { status, headers });
};
const drive = () => googleDrive(send, simulator.origin, "token");
const read = (cursor: string | null = null, root = "ROOT"): Promise<DrivePage> => drive().readPage(root, cursor);
const NOW = "2027-02-11T17:05:00-05:00";
const put = (id: string, more: object = {}) =>
  simulator.put({ ...{ id, parent: "ROOT", name: `${id}.pdf`, revision: "r1", modified: NOW }, ...more });

beforeEach(() => {
  simulator = createSimulatedDrive();
  simulator.addFolder("ROOT");
});

describe("a page of a Google Drive folder", () => {
  it("holds the files of the folder with revision, size and digest", async () => {
    put("A");
    expect(await read()).toEqual({
      next: null,
      folders: [],
      items: [
        {
          ...{ ref: "A", revision: "r1", name: "A.pdf", modified_at: NOW, size: 2048 },
          digest: expect.stringMatching(/^[0-9a-f]{32}$/),
        },
      ],
    });
  });

  it("names the folders in it apart from the files, by reference only", async () => {
    simulator.addFolder("SUB", "ROOT");
    simulator.addFolder("OTHER", "SUB");
    expect(await read()).toEqual({ items: [], folders: [{ ref: "SUB", special: null }], next: null });
  });

  it("leaves out shortcuts, whatever is in the bin and files of other folders", async () => {
    put("LINK", { mimeType: "application/vnd.google-apps.shortcut" });
    put("OLD", { trashed: true, mimeType: "application/vnd.google-apps.folder" });
    put("BIN", { trashed: true });
    put("ELSEWHERE", { parent: "OTHER" });
    expect(await read()).toEqual({ items: [], folders: [], next: null });
  });

  it("takes the time of the change as the revision of a document that has no head revision", async () => {
    put("DOC", { mimeType: "application/vnd.google-apps.document" });
    expect((await read()).items).toEqual([
      { ref: "DOC", revision: NOW, name: "DOC.pdf", modified_at: NOW, size: null, digest: null },
    ]);
  });

  it("goes on at the position of the provider, with one request for each page", async () => {
    for (const id of ["A", "B", "C"]) put(id);
    simulator.limitPages(2);
    const first = await read();
    expect([first.items.length, simulator.requests()]).toEqual([2, 1]);
    const second = await read(first.next);
    expect([second.items.map((item) => item.ref), second.next, simulator.requests()]).toEqual([["C"], null, 2]);
  });

  it("finds a folder whose reference holds a quotation mark", async () => {
    simulator.addFolder("it's\\here");
    put("Q", { parent: "it's\\here" });
    expect((await read(null, "it's\\here")).items).toHaveLength(1);
  });

  it("tells a lost position from a refusal and from a service that does not answer", async () => {
    for (const id of ["A", "B", "C"]) put(id);
    simulator.limitPages(2);
    const { next } = await read();
    simulator.expireTokens();
    await expect(read(next)).rejects.toMatchObject({ reason: "cursor_expired" });
    for (const [status, detail, reason] of [
      [401, "authError", "not_permitted"],
      [403, "insufficientFilePermissions", "not_readable"],
      [403, "userRateLimitExceeded", "unavailable"],
      [429, "rateLimitExceeded", "unavailable"],
      [500, "backendError", "unavailable"],
    ] as const) {
      simulator.fail(status, detail);
      await expect(read()).rejects.toMatchObject({ reason });
    }
    const broken = googleDrive(() => Promise.reject(new TypeError("network")), simulator.origin, "token");
    await expect(broken.readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
    const garbled = googleDrive(async () => new Response("<html>"), simulator.origin, "token");
    await expect(garbled.readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("does not take a page as whole that the service calls incomplete", async () => {
    const partial = googleDrive(
      async (url) => {
        const response = await send(url, { headers: { authorization: "Bearer token" } });
        return new Response((await response.text()).replace('"incompleteSearch":false', '"incompleteSearch":true'));
      },
      simulator.origin,
      "token",
    );
    await expect(partial.readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
  });
});

describe("the place of a Google Drive folder", () => {
  it("is known by its parent, with one request", async () => {
    simulator.addFolder("SUB", "ROOT");
    expect(await drive().readFolder("SUB")).toEqual({ parent: "ROOT", special: null });
    expect(simulator.requests()).toBe(1);
  });

  it("is not known for a file, a folder in the bin or one that is gone", async () => {
    put("A");
    put("OLD", { trashed: true, mimeType: "application/vnd.google-apps.folder" });
    for (const ref of ["A", "OLD", "MISSING"])
      await expect(drive().readFolder(ref)).rejects.toMatchObject({ reason: "missing" });
  });

  it("is refused by its own name for a shortcut and for a folder of a shared drive", async () => {
    put("LINK", { mimeType: "application/vnd.google-apps.shortcut" });
    put("TEAM", { mimeType: "application/vnd.google-apps.folder", driveId: "TEAM-DRIVE" });
    await expect(drive().readFolder("LINK")).rejects.toMatchObject({ reason: "shortcut" });
    await expect(drive().readFolder("TEAM")).rejects.toMatchObject({ reason: "shared_drive" });
  });

  it("has no parent when the service names none or more than one", async () => {
    expect(await drive().readFolder("main")).toEqual({ parent: null, special: null });
    const twice = googleDrive(
      async () => Response.json({ id: "X", mimeType: "application/vnd.google-apps.folder", parents: ["A", "B"] }),
      simulator.origin,
      "token",
    );
    expect(await twice.readFolder("X")).toEqual({ parent: null, special: null });
  });

  it("is known for a file and a folder alike when Aidar knows the item already", async () => {
    simulator.addFolder("SUB", "ROOT");
    put("A", { parent: "SUB" });
    expect(await drive().readItem("SUB")).toEqual({ parent: "ROOT", special: null });
    expect(await drive().readItem("A")).toEqual({ parent: "SUB", special: null });
    expect(simulator.requests()).toBe(2);
  });

  it("is missing for an item in the trash and below a folder there, and refused outside the drive", async () => {
    simulator.addFolder("OLD", "ROOT");
    put("BELOW", { parent: "OLD" });
    put("BIN", { trashed: true });
    simulator.trash("OLD");
    for (const ref of ["OLD", "BELOW", "BIN", "NEVER"])
      await expect(drive().readItem(ref)).rejects.toMatchObject({ reason: "missing" });
    put("LINK", { mimeType: "application/vnd.google-apps.shortcut" });
    await expect(drive().readItem("LINK")).rejects.toMatchObject({ reason: "shortcut" });
    put("TEAM", { driveId: "TEAM-DRIVE" });
    await expect(drive().readItem("TEAM")).rejects.toMatchObject({ reason: "shared_drive" });
  });

  it("belongs to one account: the same reference in another one is another folder", async () => {
    simulator.account("second").addFolder("ROOT", "ELSEWHERE");
    expect(await drive().readFolder("ROOT")).toMatchObject({ parent: "main" });
    expect(await googleDrive(send, simulator.origin, "second").readFolder("ROOT")).toMatchObject({
      parent: "ELSEWHERE",
    });
  });
});
