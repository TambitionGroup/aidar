// Days on two clocks: the addresses of the four screens around a meeting, the instants behind a day and the chart.
import { describe, expect, it } from "vitest";
import { type KeptVersion, twoClocks } from "../src/clocks.ts";
import { addDays, dayOf, endOfDay, instantOf } from "../src/format.ts";
import { historyPath, parseRoute, reviewPath } from "../src/route.ts";

const ID = "77afe33e-b717-8949-9a8b-ef38df8a7eba";
const at = (path: string) => parseRoute(new URL(path, "https://aidar.example"));

describe("the addresses", () => {
  it("name the meeting, the claim, the page and the fact", () => {
    expect(at(`/meeting/${ID}`)).toEqual({ screen: "brief", id: ID });
    expect(at(reviewPath("event", ID))).toEqual({ screen: "claims", by: "event", id: ID });
    expect(at(reviewPath("claim", ID))).toEqual({ screen: "claims", by: "claim", id: ID });
    expect(at(`/wiki/${ID}`)).toEqual({ screen: "wiki", id: ID });
    const fact = { entity_id: ID, predicate: "weekly_review_day" };
    expect(at(historyPath(fact))).toEqual({
      screen: "history",
      id: ID,
      predicate: fact.predicate,
      on: null,
      known: null,
    });
    expect(at(historyPath(fact, "2027-02-09", "2027-02-11"))).toMatchObject({ on: "2027-02-09", known: "2027-02-11" });
  });
  it("drop a day that does not exist, and open nothing for another form", () => {
    expect(at(`/wiki/${ID}/history/x?on=2027-02-30&known=tomorrow`)).toMatchObject({ on: null, known: null });
    for (const path of [`/wiki/${ID}/history`, `/wiki/${ID}/history/A-B`, "/meeting/", `/meeting/${ID}/other`])
      expect(at(path)).toEqual({ screen: "notFound" });
  });
});

describe("a day of the person", () => {
  it.each([
    ["2027-02-09", "12:00", "America/Toronto", "2027-02-09T17:00:00.000Z"],
    ["2027-07-09", "12:00", "America/Toronto", "2027-07-09T16:00:00.000Z"],
    ["2027-03-14", "12:00", "America/Toronto", "2027-03-14T16:00:00.000Z"], // the clocks went forward at 02:00
    ["2027-03-14", "00:00", "America/Toronto", "2027-03-14T05:00:00.000Z"],
    ["2027-11-07", "12:00", "America/Toronto", "2027-11-07T17:00:00.000Z"],
    ["2027-02-09", "12:00", "Asia/Kolkata", "2027-02-09T06:30:00.000Z"],
    ["2027-02-09", "00:00", "Pacific/Auckland", "2027-02-08T11:00:00.000Z"],
  ])("%s %s in %s", (day, time, zone, instant) => expect(instantOf(day, time, zone)).toBe(instant));
  it("ends in the same day in every zone, also when it is 23 or 25 hours long", () => {
    for (const zone of ["America/Toronto", "Asia/Shanghai", "Pacific/Auckland", "America/Santiago", "UTC"])
      for (let day = "2027-01-01"; day < "2028-01-01"; day = addDays(day, 1))
        expect([zone, day, dayOf(endOfDay(day, zone), zone)]).toEqual([zone, day, day]);
  });
  it("counts days over the end of a month and a year", () => {
    expect([addDays("2027-02-28", 1), addDays("2028-01-01", -1)]).toEqual(["2027-03-01", "2027-12-31"]);
  });
});

describe("the chart of the two clocks", () => {
  const version = (text: string, from: string | null, to: string | null, recorded: string, superseded: string | null) =>
    ({
      ...{ version_id: `${text} ${recorded}`, value: { text }, holds: true, actor: null, change: "recorded" },
      effective: { from, to, precision: "day" },
      known: { recorded_at: recorded, superseded_at: superseded },
    }) as unknown as KeptVersion;
  const [first, second] = ["2027-02-01T14:00:00Z", "2027-02-12T21:20:00Z"];
  const kept = [
    version("Monday", "2027-02-08", null, second, null),
    version("Friday", "2027-02-01", "2027-02-08", second, null),
    version("Friday", "2027-02-01", null, first, second),
  ];
  const zone = "America/Toronto";

  it("has one row for each period of knowledge, and the same colour for the same value", () => {
    const chart = twoClocks(kept, "2027-02-13", zone);
    expect(chart?.rows.map(({ from, to }) => [from, to])).toEqual([
      [first, second],
      [second, null],
    ]);
    expect(chart?.rows.map(({ segments }) => segments.map(({ text, from, to }) => [text, from, to]))).toEqual([
      [["Friday", "2027-02-01", null]],
      [
        ["Friday", "2027-02-01", "2027-02-08"],
        ["Monday", "2027-02-08", null],
      ],
    ]);
    expect(chart?.values).toEqual(["Friday", "Monday"]);
  });
  it("places a day on the axis between the first day and today", () => {
    const chart = twoClocks(kept, "2027-02-13", zone);
    expect([chart?.first, chart?.last]).toEqual(["2027-02-01", "2027-02-14"]);
    expect(chart?.share("2027-02-01")).toBe(0);
    expect(chart?.share("2027-02-14")).toBe(1);
    expect(chart?.share("2027-02-08")).toBeCloseTo(7 / 13);
    expect([chart?.share("2020-01-01"), chart?.share("2040-01-01")]).toEqual([0, 1]);
  });
  it("draws nothing for one version or for values that hold side by side", () => {
    expect(twoClocks([], "2027-02-13", zone)).toBeNull();
    const both = [version("A", "2027-02-01", null, first, null), version("B", "2027-02-03", null, first, null)];
    expect(twoClocks(both, "2027-02-13", zone)).toBeNull();
  });
  it("keeps a period without a value as an empty row", () => {
    const ended = { ...version("Friday", "2027-02-01", null, second, null), holds: false };
    const chart = twoClocks([ended, version("Friday", "2027-02-01", null, first, second)], "2027-02-13", zone);
    expect(chart?.rows.map(({ segments }) => segments.length)).toEqual([1, 0]);
  });
});
