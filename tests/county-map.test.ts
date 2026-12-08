import { describe, expect, it } from "vitest";
import { matchCounties, matchCountyAreas } from "../src/results/county-match";
import { areaAlertStatus } from "../src/ui/map-view";

const ids = (areas: string[]) => { const m = matchCounties(areas); return m && [...m.values()]; };

describe("county matching", () => {
  it("accepts FIPS codes, including a dropped leading zero", () => {
    expect(ids(["06037", "6059", "48201"])).toEqual(["06037", "06059", "48201"]);
  });
  it("accepts state-qualified names and common county abbreviations", () => {
    expect(ids(["Orange, CA", "Orange County, Florida", "Washington (OR)"])).toEqual(["06059", "12095", "41067"]);
    expect(ids(["King Co., WA", "Orange Co. (Florida)", "Los Angeles County, CA"])).toEqual(["53033", "12095", "06037"]);
    expect(ids(["Snohomish Co.", "King Co."])).toEqual(["53061", "53033"]);
    expect(ids(["County of King, Washington, USA"])).toEqual(["53033"]);
  });
  it("keeps matched counties available when another area label is unknown", () => {
    const result = matchCountyAreas(["King Co.", "Not A County"]);
    expect([...result.matches.values()]).toEqual(["53033"]);
    expect(result.unmatched).toEqual(["Not A County"]);
  });
  it("infers the state only when it is the single possibility", () => {
    expect(ids(["Los Angeles", "Orange"])).toEqual(["06037", "06059"]);
    expect(ids(["Orange"])).toBeNull();
    expect(ids(["Washington", "Franklin"])).toBeNull();
  });
  it("separates independent cities from counties", () => {
    expect(ids(["Baltimore, MD", "Baltimore city, MD"])).toEqual(["24005", "24510"]);
    expect(ids(["Alexandria, VA"])).toEqual(["51510"]);
  });
  it("returns null if any area is not a county", () => {
    expect(ids(["06037", "North District"])).toBeNull();
    expect(ids(["Area A"])).toBeNull();
    expect(ids(["99999"])).toBeNull();
  });
});

describe("area alert status", () => {
  const record = (date: string, risk_group: string, is_alert: boolean) =>
    ({ area: "06037", date, risk_group, is_alert }) as Parameters<typeof areaAlertStatus>[0][number];
  const records = [record("2026-01-01", "a", true), record("2026-02-01", "a", false), record("2026-02-01", "b", true)];

  it("uses the latest period up to the end date for the selected strata", () => {
    expect(areaAlertStatus(records, ["a"], "").get("06037")).toBe(false);
    expect(areaAlertStatus(records, ["a"], "2026-01-31").get("06037")).toBe(true);
    expect(areaAlertStatus(records, ["a", "b"], "").get("06037")).toBe(true);
  });
});
