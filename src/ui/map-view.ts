import { feature } from "topojson-client";
import type { ProcessedCusumRecord } from "../core";
import { countyAtlas, matchCountyAreas } from "../results/county-match";

const counties = feature(countyAtlas, countyAtlas.objects.counties).features;

/** Alert status per area, using each series' latest period up to endDate. */
export function areaAlertStatus(
  records: readonly ProcessedCusumRecord[],
  riskGroups: readonly string[],
  endDate: string,
): Map<string, boolean> {
  const latest = new Map<string, ProcessedCusumRecord>();
  for (const record of records) {
    if (record.risk_group !== undefined && !riskGroups.includes(record.risk_group)) continue;
    if (endDate !== "" && record.date > endDate) continue;
    const key = JSON.stringify([record.area, record.risk_group]);
    const previous = latest.get(key);
    if (previous === undefined || record.date > previous.date) latest.set(key, record);
  }
  const status = new Map<string, boolean>();
  for (const { area, is_alert } of latest.values()) status.set(area, is_alert || status.get(area) === true);
  return status;
}

/** Draws the states present in the data. Hides the section if areas are not counties. */
export function renderMapView(
  section: HTMLElement,
  records: readonly ProcessedCusumRecord[],
  riskGroups: readonly string[],
  endDate: string,
): void {
  const svg = section.querySelector("svg")!;
  const warning = section.querySelector<HTMLElement>("#county-map-warning");
  const { matches, unmatched } = matchCountyAreas([...new Set(records.map((record) => record.area))]);
  section.hidden = records.length === 0;
  svg.toggleAttribute("hidden", matches.size === 0);
  const legend = section.querySelector<HTMLElement>(".county-legend");
  if (legend) legend.hidden = matches.size === 0;
  if (warning) {
    warning.hidden = unmatched.length === 0;
    warning.textContent = matches.size === 0
      ? `No county names could be matched. Check the area values: ${unmatched.slice(0, 8).join(", ")}${unmatched.length > 8 ? `, and ${unmatched.length - 8} more` : ""}.`
      : `The map includes ${matches.size} matched area${matches.size === 1 ? "" : "s"}. ${unmatched.length === 1 ? "This area value" : "These area values"} could not be matched and are omitted: ${unmatched.slice(0, 8).join(", ")}${unmatched.length > 8 ? `, and ${unmatched.length - 8} more` : ""}.`;
  }
  if (matches.size === 0) {
    svg.replaceChildren();
    return;
  }

  const status = new Map<string, boolean>();
  for (const [area, alert] of areaAlertStatus(records, riskGroups, endDate)) {
    const id = matches.get(area);
    if (id === undefined) continue;
    status.set(id, alert || status.get(id) === true);
  }
  const dataStates = new Set([...matches.values()].map((id) => id.slice(0, 2)));
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const paths = counties.filter((county) => dataStates.has(String(county.id).slice(0, 2))).map((county) => {
    const geometry = county.geometry;
    const rings = geometry.type === "Polygon" ? geometry.coordinates
      : geometry.type === "MultiPolygon" ? geometry.coordinates.flat() : [];
    for (const [x, y] of rings.flat() as [number, number][]) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", rings.map((ring) => `M${ring.map((point) => point.join(",")).join("L")}Z`).join(""));
    const alert = status.get(String(county.id));
    path.setAttribute("class", alert === undefined ? "county-no-data" : alert ? "county-alert" : "county-no-alert");
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = `${county.properties.name} (${county.id}): ` +
      (alert === undefined ? "no data" : alert ? "alert" : "no alert");
    path.append(title);
    return path;
  });
  svg.setAttribute("viewBox", `${left - 2} ${top - 2} ${right - left + 4} ${bottom - top + 4}`);
  svg.replaceChildren(...paths);
}
