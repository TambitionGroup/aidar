import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type CredentialKind, createVault } from "../src/credential.ts";

const key = randomBytes(32).toString("base64url");
const vault = await createVault(key, "https://aidar.test");
const KINDS: CredentialKind[] = ["session", "access", "refresh", "code", "widget", "device"];

describe("credentials", () => {
  it.each(KINDS)(
    "a %s credential is read back as its own kind only, with the verifier that was issued",
    async (kind) => {
      const { text, verifier } = await vault.issue(kind);
      expect(text).toMatch(/^aidar1\.[a-z]\.[\w-]{43}\.[\w-]{43}$/);
      expect(await vault.read(kind, text)).toEqual(verifier);
      for (const other of KINDS.filter((candidate) => candidate !== kind))
        expect(await vault.read(other, text)).toBeNull();
    },
  );

  it("the verifier is a SHA-256 of the value, so the stored form opens nothing", async () => {
    const { text, verifier } = await vault.issue("session");
    const body = text.slice(0, text.lastIndexOf("."));
    expect(Buffer.from(verifier)).toEqual(createHash("sha256").update(body).digest());
    expect(await vault.read("session", Buffer.from(verifier).toString("base64url"))).toBeNull();
  });

  it("never repeats a value", async () => {
    const issued = await Promise.all(Array.from({ length: 100 }, () => vault.issue("access")));
    expect(new Set(issued.map((credential) => credential.text)).size).toBe(100);
  });

  it("does not accept the credential of another key or another deployment", async () => {
    const otherKey = await createVault(randomBytes(32).toString("base64url"), "https://aidar.test");
    const otherOrigin = await createVault(key, "https://other.test");
    for (const other of [otherKey, otherOrigin]) {
      expect(await vault.read("access", (await other.issue("access")).text)).toBeNull();
    }
  });

  it("refuses a key of fewer than 32 bytes", async () => {
    await expect(createVault(randomBytes(31).toString("base64url"), "https://aidar.test")).rejects.toThrow();
    await expect(createVault("", "https://aidar.test")).rejects.toThrow();
    await expect(createVault("not base64url !", "https://aidar.test")).rejects.toThrow();
  });
});

describe("signed values", () => {
  const at = 1_800_000_000_000;
  it("come back unchanged until they expire", async () => {
    const sealed = await vault.seal("login", { state: "s", 名: "值" }, 600, at);
    expect(sealed).toMatch(/^[\w-]+\.[\w-]{43}$/);
    expect(await vault.open("login", sealed, at + 599_000)).toEqual({ state: "s", 名: "值" });
    expect(await vault.open("login", sealed, at + 600_000)).toBeNull();
  });

  it("tell an ended value from a forged one, and have one digest however the tag is written", async () => {
    const sealed = await vault.seal("connection", "v", 600, at);
    const unsealed = await vault.unseal("connection", sealed, at + 1);
    expect(unsealed).toMatchObject({ value: "v", ended: false });
    expect(await vault.unseal("connection", sealed, at + 600_000)).toEqual({ ...unsealed, ended: true });
    expect(await vault.unseal("connection", `x${sealed}`, at)).toBeNull();
    // The last character of a tag carries two bits that no byte holds, so four texts stand for one tag.
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const same = `${sealed.slice(0, -1)}${letters[letters.indexOf(sealed.slice(-1)) ^ 1]}`;
    expect(await vault.unseal("connection", same, at + 1)).toEqual(unsealed);
    expect((await vault.unseal("connection", await vault.seal("connection", "w", 600, at), at))?.digest).not.toEqual(
      unsealed?.digest,
    );
  });

  it("are refused when changed, cut, or used for another purpose", async () => {
    const sealed = await vault.seal("login", { state: "s" }, 600, at);
    const [body = "", tag = ""] = sealed.split(".");
    const forged = Buffer.from(JSON.stringify({ state: "x" })).toString("base64url");
    for (const text of ["", ".", body, `${forged}.${tag}`, `${body}.${"A".repeat(43)}`, `${sealed}.x`]) {
      expect(await vault.open("login", text, at)).toBeNull();
    }
    expect(await vault.open("connection", sealed, at)).toBeNull();
  });
});

describe("a secret that the database keeps", () => {
  const address = "https://drive.aidar.test/upload/drive/v3/files?upload_id=1";
  it("is read back for the row that it was written for, and no two writes look alike", async () => {
    const [one, two] = [await vault.encrypt("upload:1", address), await vault.encrypt("upload:1", address)];
    expect(await vault.decrypt("upload:1", one)).toBe(address);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(false);
    expect(Buffer.from(one).includes("upload_id")).toBe(false);
  });
  it("opens for no other row, key or deployment, and not when a byte was changed", async () => {
    const kept = await vault.encrypt("upload:1", address);
    const others = [
      await createVault(randomBytes(32).toString("base64url"), "https://aidar.test"),
      await createVault(key, "https://other.test"),
    ];
    for (const other of others) await expect(other.decrypt("upload:1", kept)).rejects.toThrow();
    await expect(vault.decrypt("upload:2", kept)).rejects.toThrow();
    const changed = Uint8Array.from(kept, (byte, i) => (i === kept.length - 1 ? byte ^ 1 : byte));
    await expect(vault.decrypt("upload:1", changed)).rejects.toThrow();
  });
});
