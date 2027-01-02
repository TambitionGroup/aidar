// XO-01: the operator packs are made from one source, agree with the contract and hold nothing private.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findForbidden } from "../../../ops/checks/forbidden-content.ts";
import { differences, packRoot, packs } from "../src/generate.ts";
import {
  KEYS,
  PACK_VERSION,
  PENDING,
  ROLES,
  requestKey,
  SCOPES,
  schemas,
  TOOLS,
  WriterFunction,
} from "../src/index.ts";

const BINDING = "7b0d1a52-3c55-4f0e-9a53-2f4f5f7c1e11";
const DIGEST = "ab".repeat(32);

describe("a request key", () => {
  const slot = { role: "R2", binding: BINDING, folder_class: "inbox", policy: DIGEST, date: "2027-03-13", hour: "09" };
  it("is the same for the same thing, and differs with each of its parts", () => {
    expect(requestKey("slot_coverage", slot)).toBe(`R2/coverage/${BINDING}/inbox/${DIGEST.slice(-16)}/2027-03-13/09`);
    for (const [part, other] of Object.entries({ folder_class: "sent", date: "2027-03-14", hour: "10", policy: "cd" }))
      expect(requestKey("slot_coverage", { ...slot, [part]: other })).not.toBe(requestKey("slot_coverage", slot));
  });
  it("writes a tilde for what a key does not allow in the reference of a provider", () => {
    const parts = { role: "R2", binding: BINDING, reference: "AAMk/bs+IAAA==", attachment: "a@b", revision: 1 };
    expect(requestKey("mail_event", parts)).toBe(`R2/event/${BINDING}/AAMk~bs~IAAA~~/a~b/1`);
  });
  it("differs for each attempt at one message", () => {
    const at = (attempt: number) =>
      requestKey("event_coverage", { role: "R1", binding: BINDING, folder_class: "inbox", reference: "m-1", attempt });
    expect([at(1), at(2)]).toEqual([`R1/coverage/${BINDING}/inbox/m-1/1`, `R1/coverage/${BINDING}/inbox/m-1/2`]);
  });
  it("takes the end of a reference that is too long, where the references of one mailbox differ", () => {
    const reference = (end: string) => "A".repeat(180) + end;
    const key = (end: string) =>
      requestKey("mail_event", {
        role: "R2",
        binding: BINDING,
        reference: reference(end),
        attachment: "-",
        revision: 1,
      });
    expect(key("x")).not.toBe(key("y"));
    expect(schemas.GetReceiptInput.safeParse({ lookup: { request_key: key("x") } }).success).toBe(true);
  });
  it("is never longer than the contract allows", () => {
    for (const name of Object.keys(KEYS) as (keyof typeof KEYS)[]) {
      const parts = Object.fromEntries([...KEYS[name].pattern.matchAll(/\{(\w+)\}/g)].map(([, part]) => [part, "x"]));
      const long = { binding: BINDING, policy: DIGEST, reference: "r".repeat(200), attachment: "a".repeat(200) };
      const event = { event_ref: "e".repeat(200), digest: DIGEST, folder_class: "drive_knowledge", role: "R10" };
      const longest = Object.fromEntries(
        Object.entries(parts).map(([part]) => [part, { ...long, ...event }[part] ?? "2027-03-13"]),
      );
      expect([name, requestKey(name, longest).length <= 200]).toEqual([name, true]);
    }
  });
  it("is refused when a part is missing or could be read as two parts", () => {
    expect(() => requestKey("slot_coverage", { ...slot, hour: undefined as never })).toThrow("hour");
    expect(() => requestKey("event_coverage", { ...slot, reference: "", attempt: 1 })).toThrow("reference");
    expect(() => requestKey("slot_coverage", { ...slot, folder_class: "inbox/sent" })).toThrow("folder_class");
  });
});

describe("the roles", () => {
  const ready = ROLES.filter((role) => role.waits_for === null);
  it("are the ten of the contract, and those that can run now", () => {
    expect(ROLES.map((role) => role.id)).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10"]);
    expect(ready.map((role) => role.id)).toEqual(["R1", "R2", "R3", "R4", "R10"]);
  });
  it("name scopes, keys and stop conditions, each tool once, and only what the contract has", () => {
    const built = new Set(TOOLS.map((tool) => tool.name));
    for (const role of ROLES) {
      for (const list of [role.scopes, role.tools, role.stop, role.steps, role.report])
        expect([role.id, list.length > 0, new Set(list).size]).toEqual([role.id, true, list.length]);
      for (const key of role.keys) expect(KEYS[key]).toBeDefined();
      if (role.function !== null && role.waits_for === null)
        expect(WriterFunction.safeParse(role.function).success).toBe(true);
    }
    for (const role of ready) {
      for (const scope of role.scopes) expect(SCOPES).toContain(scope);
      for (const name of role.tools) {
        expect([role.id, name, built.has(name)]).toEqual([role.id, name, true]);
        const tool = TOOLS.find((known) => known.name === name);
        expect(tool?.scopes.some((scope) => role.scopes.includes(scope))).toBe(true);
      }
    }
  });
  it("wait for their step as long as one of their tools is not built", () => {
    const pending = new Set(PENDING.tools.map((tool) => tool.name));
    for (const role of ROLES)
      if (role.tools.some((name) => pending.has(name))) expect([role.id, role.waits_for]).not.toEqual([role.id, null]);
  });
});

describe("a pack", () => {
  const files = packs();
  it("is written for each role and in step with its source", () => {
    expect(files.size).toBe(ROLES.length + 1);
    expect(differences(files, packRoot)).toEqual([]);
  });
  it("states version, tools, scopes, keys, stop conditions and the words of the report", () => {
    for (const role of ROLES) {
      const text = readFileSync(join(packRoot, role.file), "utf8");
      expect(text).toContain(`Pack version ${PACK_VERSION}`);
      for (const word of [...role.scopes, ...role.tools, ...role.stop, ...role.steps, ...role.report, role.first ?? ""])
        expect(text).toContain(word);
      for (const key of role.keys) expect(text).toContain(KEYS[key].pattern);
      if (role.waits_for !== null)
        expect(text).toContain(`Do not install this pack yet. It waits for ${role.waits_for}`);
    }
  });
  it("end a range where nothing unread can lie before its end", () => {
    const steps = (id: string) => ROLES.find((role) => role.id === id)?.steps.join("\n") ?? "";
    // A message of open_messages can be newer than mail that is still unread, so it never sets the end (B22).
    expect(steps("R10")).toContain("the newest message that you read as new mail in any folder");
    expect(steps("R10")).toContain("One that you only read again does not count");
    for (const id of ["R1", "R2", "R10"]) expect(steps(id), id).toContain("Before you read the first message");
  });
  it("shows each role a closing key of its own kind of run", () => {
    for (const [file, key] of [
      ["R1-gmail-event-operator.md", "R1/close/mail_event/2027-03-13/n-8"],
      ["R2-outlook-slot-operator.md", "R2/close/mail_slot/2027-03-13/09"],
      ["R3-brief-author.md", "R3/close/morning_brief/2027-03-13/original"],
      ["R10-mail-reading-on-request.md", "R10/close/mail_request/2027-03-13/q-2"],
    ] as const)
      expect(files.get(file)).toContain(key);
  });
  it("holds no address, number or credential", () => {
    for (const [name, text] of files) expect([name, findForbidden(text)]).toEqual([name, []]);
  });
});
