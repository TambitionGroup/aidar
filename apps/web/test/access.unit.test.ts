// SCR-ALLOW and the clients in SCR-SOURCES (UX 21.2, 21.8): what a client gets, counted from the switches. Synthetic data.
import { SCOPES } from "@aidar/contracts";
import { describe, expect, it } from "vitest";
import { AREAS, accessOf, addressOf, NOTHING_CHOSEN, type OpenOffer } from "../src/access.ts";
import { UI } from "../src/text.ts";

const [ME, RILEY] = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
const GRANT = "00000000-0000-4000-8000-00000000000a";
const HEALTH = ["aidar.health.read", "aidar.health.write", "aidar.review"];
type Present = OpenOffer["present"][number];
const offer = (asked: string[], more: Partial<OpenOffer> = {}): OpenOffer => ({
  state: "open",
  client: {
    ...{ name: "Assistant C", name_checked: false, address: "https://assistant-c.example.com/client.json" },
    ...{ address_checked: true, identified_by: "metadata_document", mark: "verified" },
  },
  receives_answer: { host: "assistant-c.example.com", only_this_device: false },
  account: { id: ME, name: "Avery Chen" },
  scopes: ["aidar.context", ...asked].map((key) => ({
    ...{
      key: key as OpenOffer["scopes"][number]["key"],
      health: HEALTH.includes(key),
      always_on: key === "aidar.context",
    },
  })),
  people: [],
  present: [],
  ends_at: "2027-02-12T12:20:00Z",
  ...more,
});
const person = (id: string, may_give_read: boolean, may_give_add: boolean) => ({
  ...{ person: { id, kind: "self" as const, name: `Person ${id.slice(-1)}` }, may_give_read, may_give_add },
});
const present = (more: Partial<Present>): Present => ({
  ...{ id: GRANT, connected_at: "2027-02-08T12:00:00Z", last_used_at: null, scopes: ["aidar.context"], health: [] },
  ...{ may_carry_over: true, ...more },
});
const NAMES = new Map([[RILEY, { name: "Riley Chen", kind: "dependent" as const }]]);

describe("the areas", () => {
  it("cover every scope of the contract but the two of the person's health, each with its words", () => {
    const known = [...AREAS.map((area) => area.scope), "aidar.health.read", "aidar.health.write", "aidar.review"];
    expect(known.toSorted()).toEqual([...SCOPES].sort());
    for (const { key } of AREAS)
      for (const words of [UI.en, UI["zh-CN"]] as Record<string, string>[])
        expect([key, !!words[`area_${key}`], !!words[`area_${key}_what`]]).toEqual([key, true, true]);
  });
});

describe("a first request", () => {
  it("has every area on that is asked for, and no health", () => {
    const { areas, people, decision, health } = accessOf(
      offer(["aidar.search", "aidar.health.read", "aidar.health.write"], { people: [person(ME, true, false)] }),
      ...[NOTHING_CHOSEN, NAMES],
    );
    expect(areas.map((area) => [area.key, area.state])).toEqual([
      ["context", "always"],
      ["search", "on"],
    ]);
    expect(people.map((one) => [one.id, one.read, one.add])).toEqual([[ME, "off", "none"]]);
    expect(health).toBe(false);
    expect(decision).toEqual({ decision: "approve", scopes: ["aidar.context", "aidar.search"], health: [] });
  });
  it("sends what was switched, and an area that was switched off does not go along", () => {
    const { decision, health } = accessOf(
      offer(["aidar.search", "aidar.intake", "aidar.health.read"], { people: [person(ME, true, false)] }),
      { off: ["aidar.intake"], health: [`read ${ME}`], review: false },
      NAMES,
    );
    expect(health).toBe(true);
    expect(decision).toEqual({
      ...{ decision: "approve", scopes: ["aidar.context", "aidar.search"] },
      health: [{ person: ME, read: true, add: false }],
    });
  });
  it("gives a medical review only together with reading for somebody", () => {
    const asked = offer(["aidar.health.read", "aidar.review"], { people: [person(ME, true, false)] });
    const without = accessOf(asked, { off: [], health: [], review: true }, NAMES);
    expect([without.review, without.decision.scopes]).toEqual(["blocked", ["aidar.context"]]);
    const both = accessOf(asked, { off: [], health: [`read ${ME}`], review: true }, NAMES);
    expect([both.review, both.decision.scopes]).toEqual(["on", ["aidar.context", "aidar.review"]]);
    expect(accessOf(offer(["aidar.health.read"]), NOTHING_CHOSEN, NAMES).review).toBe("none");
  });
  it("never sends a person who may no longer be given", () => {
    const { decision } = accessOf(
      offer(["aidar.health.read"]),
      { off: [], health: [`read ${ME}`], review: false },
      NAMES,
    );
    expect(decision.health).toEqual([]);
  });
});

describe("a client that has access", () => {
  const had = present({
    scopes: ["aidar.context", "aidar.search", "aidar.health.read"],
    health: [{ person: RILEY, read: true, add: false }],
  });
  it("keeps what it has and starts with the additions on, but not with health", () => {
    const asked = offer(["aidar.meetings.write", "aidar.health.read", "aidar.health.write"], {
      ...{ present: [had], people: [person(ME, true, true), person(RILEY, true, true)] },
    });
    const { areas, people, decision, kept, added } = accessOf(asked, NOTHING_CHOSEN, NAMES);
    expect(kept?.id).toBe(GRANT);
    expect(added).toBe(true);
    expect(areas.map((area) => [area.key, area.state])).toEqual([
      ["context", "kept"],
      ["search", "kept"],
      ["meetings", "on"],
    ]);
    expect(people.map((one) => [one.id, one.read, one.add])).toEqual([
      [ME, "off", "off"],
      [RILEY, "kept", "off"],
    ]);
    expect(decision).toEqual({
      ...{ decision: "approve", replaces: GRANT, scopes: ["aidar.context", "aidar.search", "aidar.meetings.write"] },
      health: [{ person: RILEY, read: true, add: false }],
    });
  });
  it("shows a person whom it reads also when it did not ask for health again", () => {
    const { people, decision } = accessOf(offer(["aidar.search"], { present: [had] }), NOTHING_CHOSEN, NAMES);
    expect(people).toEqual([{ id: RILEY, name: "Riley Chen", kind: "dependent", read: "kept", add: "none" }]);
    expect(decision.health).toEqual([{ person: RILEY, read: true, add: false }]);
  });
  it("is told from a request that adds nothing", () => {
    expect(accessOf(offer(["aidar.search"], { present: [had] }), NOTHING_CHOSEN, NAMES).added).toBe(false);
  });
  it("keeps nothing when Aidar cannot recognize it", () => {
    const asked = offer(["aidar.search"], { present: [{ ...had, may_carry_over: false }] });
    const { kept, areas, people, decision } = accessOf(asked, NOTHING_CHOSEN, NAMES);
    expect([kept, people]).toEqual([null, []]);
    expect(areas.map((area) => area.state)).toEqual(["always", "on"]);
    expect(decision).not.toHaveProperty("replaces");
  });
  it("replaces the access that was used last when there are several", () => {
    const later = present({ id: RILEY, connected_at: "2027-02-01T12:00:00Z", last_used_at: "2027-02-10T12:00:00Z" });
    expect(accessOf(offer([], { present: [had, later] }), NOTHING_CHOSEN, NAMES).kept?.id).toBe(RILEY);
  });
});

describe("an address", () => {
  it("shows its domain apart and as a whole", () => {
    expect(addressOf("https://assistant-c.example.com/client.json")).toEqual({
      ...{ domain: "assistant-c.example.com", rest: "/client.json" },
    });
    expect(addressOf("https://client.test")).toEqual({ domain: "client.test", rest: "" });
  });
  it.each([
    ["a domain that was cut", `https://assistant.example.com.${"a".repeat(40)}…`],
    ["a name before the domain", "https://assistant.example.com@other-owner.test/"],
    ["no address of the web", "assistant.example.com"],
    ["nothing", null],
  ])("with %s has no domain to show", (_name, address) => {
    expect(addressOf(address)).toBeNull();
  });
});
