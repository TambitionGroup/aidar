import { createSimulatedDrive } from "@aidar/simulators/drive";
import { beforeEach, describe, expect, it } from "vitest";
import { type DrivePage, oneDrive, type Send } from "../src/drive.ts";

let simulator: ReturnType<typeof createSimulatedDrive>;
const send: Send = async (url, init) => {
  const { status, body, headers } = simulator.handle({
    ...{ method: "GET", url, headers: new Headers(init.headers), body: "" },
  });
  return new Response(body, { status, headers });
};
const drive = (through: Send = send) => oneDrive(through, simulator.origin, "token");
/** The same service, with something changed in every answer. */
const altered = (change: (answer: Record<string, unknown>) => object) =>
  drive(async (url, init) => Response.json(change(await (await send(url, init)).json())));
const read = (cursor: string | null = null): Promise<DrivePage> => drive().readPage("ROOT", cursor);
const NOW = "2027-02-11T17:05:00-05:00";
const put = (id: string, more: object = {}) =>
  simulator.put({ ...{ id, parent: "ROOT", name: `${id}.pdf`, revision: "r1", modified: NOW }, ...more });
const [SHORTCUT, NOTEBOOK] = ["application/vnd.google-apps.shortcut", "application/vnd.google-apps.document"];

beforeEach(() => {
  simulator = createSimulatedDrive();
  simulator.addFolder("ROOT");
});

describe("a page of a OneDrive folder", () => {
  it("holds the files of the folder with revision, size and digest, with one request", async () => {
    put("A");
    expect(await read()).toEqual({
      next: null,
      folders: [],
      items: [
        {
          ...{ ref: "A", revision: '"c:{A},r1"', name: "A.pdf", modified_at: "2027-02-11T22:05:00.000Z", size: 2048 },
          digest: expect.stringMatching(/^[0-9A-Za-z+/]+=*$/),
        },
      ],
    });
    expect(simulator.requests()).toBe(1);
  });

  it("names the folders in it apart from the files, with the mark of a special one", async () => {
    simulator.addFolder("SUB", "ROOT");
    simulator.addFolder("OTHER", "SUB");
    simulator.addFolder("PHONE", "ROOT", "cameraRoll");
    simulator.addFolder("PAPERS", "ROOT", "documents");
    expect(await read()).toEqual({
      ...{ items: [], next: null },
      folders: [
        { ref: "SUB", special: null },
        { ref: "PHONE", special: "cameraroll" },
        { ref: "PAPERS", special: null },
      ],
    });
  });

  it("leaves out what belongs to another drive, albums and whatever is in the recycle bin", async () => {
    put("LINK", { mimeType: SHORTCUT });
    put("BIN", { trashed: true });
    expect(await read()).toEqual({ items: [], folders: [], next: null });
    put("A");
    for (const mark of ["bundle", "deleted"]) {
      const marked = altered(({ value }) => ({ value: (value as object[]).map((item) => ({ ...item, [mark]: {} })) }));
      expect(await marked.readPage("ROOT", null), mark).toEqual({ items: [], folders: [], next: null });
    }
  });

  it("takes a notebook as one document and never looks into it", async () => {
    put("NOTES", { mimeType: NOTEBOOK });
    const both = altered(({ value }) => ({ value: (value as object[]).map((item) => ({ ...item, folder: {} })) }));
    for (const reader of [drive(), both])
      expect(await reader.readPage("ROOT", null)).toMatchObject({
        ...{ folders: [], items: [{ ref: "NOTES", revision: expect.stringContaining("{NOTES}"), digest: null }] },
      });
    const single = altered((item) => ({ ...item, folder: {} }));
    await expect(single.readFolder("NOTES")).rejects.toMatchObject({ reason: "missing" });
  });

  it("goes on at the address that the provider gave, as it is", async () => {
    for (const id of ["A", "B", "C"]) put(id);
    simulator.limitPages(2);
    const first = await read();
    expect([first.items.length, simulator.requests()]).toEqual([2, 1]);
    const second = await read(first.next);
    expect([second.items.map((item) => item.ref), second.next]).toEqual([["C"], null]);
    expect(simulator.trace()[1]).toBe(first.next);
  });

  it("never sends the sign-in to another address, whatever the stored position or the answer says", async () => {
    for (const cursor of ["https://elsewhere.test/v1.0/me/drive/items/ROOT/children", "token", `${simulator.origin}/x`])
      await expect(read(cursor)).rejects.toMatchObject({ reason: "cursor_expired" });
    expect(simulator.requests()).toBe(0);
    for (const link of ["https://elsewhere.test/v1.0/x", `${simulator.origin}/v1.0/${"x".repeat(4000)}`, 7]) {
      const lead = altered((answer) => ({ ...answer, "@odata.nextLink": link }));
      await expect(lead.readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
    }
  });

  it("does not take a page for whole when a child does not say that it lies in the folder", async () => {
    put("A");
    for (const parentReference of [undefined, {}, { id: "OTHER" }]) {
      const vague = altered(({ value }) => ({
        value: (value as object[]).map((item) => ({ ...item, parentReference })),
      }));
      await expect(vague.readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
    }
    await expect(altered(() => ({})).readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("tells a lost position from a refusal and from a service that does not answer", async () => {
    for (const id of ["A", "B", "C"]) put(id);
    simulator.limitPages(2);
    const { next } = await read();
    for (const [status, code, cursor, reason] of [
      [410, "resyncRequired", next, "cursor_expired"],
      [410, "gone", null, "unavailable"],
      [400, "invalidRequest", null, "unavailable"],
      [401, "InvalidAuthenticationToken", null, "not_permitted"],
      [403, "accessDenied", null, "not_readable"],
      [403, "activityLimitReached", null, "unavailable"],
      [404, "itemNotFound", next, "missing"],
      [423, "resourceLocked", null, "unavailable"],
      [429, "activityLimitReached", null, "unavailable"],
      [503, "serviceNotAvailable", null, "unavailable"],
    ] as const) {
      simulator.fail(status, code);
      await expect(read(cursor), `${status} ${code}`).rejects.toMatchObject({ reason });
    }
    simulator.expireTokens();
    await expect(read(next)).rejects.toMatchObject({ reason: "cursor_expired" });
    for (const broken of [() => Promise.reject(new TypeError("network")), async () => new Response("<html>")])
      await expect(drive(broken).readPage("ROOT", null)).rejects.toMatchObject({ reason: "unavailable" });
  });
});

describe("the place of a OneDrive item", () => {
  it("is known by its parent, with one request and nothing about its content", async () => {
    simulator.addFolder("SUB", "ROOT");
    put("A", { parent: "SUB" });
    expect(await drive().readFolder("SUB")).toEqual({ parent: "ROOT", special: null });
    expect(await drive().readItem("SUB")).toEqual({ parent: "ROOT", special: null });
    expect(await drive().readItem("A")).toEqual({ parent: "SUB", special: null });
    expect(simulator.requests()).toBe(3);
    expect(simulator.trace().join()).not.toMatch(/name|content|download/i);
  });

  it("names a special folder, and one with a mark that Aidar does not know", async () => {
    for (const [name, special] of [
      ["photos", "photos"],
      ["cameraRoll", "cameraroll"],
      ["somethingNew", "somethingnew"],
      ["documents", null],
      ["music", null],
      ["appRoot", null],
    ] as const) {
      simulator.addFolder("S", "ROOT", name);
      expect(await drive().readFolder("S")).toEqual({ parent: "ROOT", special });
    }
  });

  it("has no parent at the root of the drive", async () => {
    expect(await drive().readFolder("main")).toEqual({ parent: null, special: null });
  });

  it("is missing in the recycle bin, below a folder there, after deletion, and for a file taken as a folder", async () => {
    simulator.addFolder("OLD", "ROOT");
    put("BELOW", { parent: "OLD" });
    put("A");
    simulator.trash("OLD");
    for (const ref of ["OLD", "BELOW", "NEVER"]) {
      await expect(drive().readItem(ref)).rejects.toMatchObject({ reason: "missing" });
      await expect(drive().readFolder(ref)).rejects.toMatchObject({ reason: "missing" });
    }
    await expect(drive().readFolder("A")).rejects.toMatchObject({ reason: "missing" });
    // OneDrive Personal can name a deleted item when it is asked for one.
    const marked = altered((item) => ({ ...item, deleted: { state: "deleted" } }));
    await expect(marked.readItem("A")).rejects.toMatchObject({ reason: "missing" });
  });

  it("is refused for something that lies in another drive", async () => {
    put("LINK", { mimeType: SHORTCUT });
    await expect(drive().readFolder("LINK")).rejects.toMatchObject({ reason: "shortcut" });
    await expect(drive().readItem("LINK")).rejects.toMatchObject({ reason: "shortcut" });
  });

  it("is asked for by a reference that cannot leave its place in the address", async () => {
    await expect(drive().readItem("../../users?x=/")).rejects.toMatchObject({ reason: "missing" });
    expect(new URL(simulator.trace()[0] as string).pathname).toBe("/v1.0/me/drive/items/..%2F..%2Fusers%3Fx%3D%2F");
  });
});
