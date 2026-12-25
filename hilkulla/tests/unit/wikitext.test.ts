/** The readers that turn Wikipedia infoboxes into figures. The texts here are made up. */
import { describe, expect, it } from "vitest";
import { parseGross } from "../../scripts/data/films.ts";
import { infoboxMeasure } from "../../scripts/data/wikipedia.ts";

describe("infobox measurements", () => {
  it("reads plain and converted figures into metres", () => {
    expect(infoboxMeasure("| elevation_m = 1234 <ref>x</ref>", ["elevation_m"])).toBe(1234);
    expect(infoboxMeasure("| elevation_ft = 1000", ["elevation_m", "elevation_ft"])).toBeCloseTo(304.8);
    expect(infoboxMeasure("| length = {{convert|1,200|km|mi|abbr=on}}", ["length"])).toBe(1_200_000);
    expect(infoboxMeasure("| length = 250&nbsp;km (155 mi)", ["length"])).toBe(250_000);
    expect(infoboxMeasure("| area = {{cvt|12|km2|sqmi}}", ["area_km2", "area"])).toBe(12_000_000);
  });

  it("gives nothing rather than guessing", () => {
    expect(infoboxMeasure("| length = see text", ["length"])).toBeNull();
    expect(infoboxMeasure("| elevation_m =\n| prominence_m = 900", ["elevation_m"])).toBeNull();
    expect(infoboxMeasure("", ["length"])).toBeNull();
  });
});

describe("film grosses", () => {
  it("reads millions, billions and ranges", () => {
    expect(parseGross("| gross = $763&nbsp;million<ref name=a />")).toEqual([763e6, 763e6]);
    expect(parseGross("| gross          = $1.5 billion<ref>x</ref>")).toEqual([1.5e9, 1.5e9]);
    expect(parseGross("| gross = $250–291 million")).toEqual([250e6, 291e6]);
    expect(parseGross("| gross = {{US$|12,345,678}}")).toEqual([12_345_678, 12_345_678]);
  });

  it("gives nothing when there is no dollar figure", () => {
    expect(parseGross("| gross = €5 million")).toBeNull();
    expect(parseGross("| budget = $5 million")).toBeNull();
  });
});
