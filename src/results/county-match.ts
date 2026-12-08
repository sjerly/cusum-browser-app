import type { GeometryCollection, Point, Topology } from "topojson-specification";
import atlas from "us-atlas/counties-albers-10m.json";

type Named = Point<{ name: string }>;

export const countyAtlas = atlas as unknown as Topology<{
  counties: GeometryCollection<{ name: string }>;
  states: GeometryCollection<{ name: string }>;
}>;

const STATE_ABBREVIATIONS = ("01AL 02AK 04AZ 05AR 06CA 08CO 09CT 10DE 11DC 12FL 13GA 15HI 16ID 17IL 18IN 19IA 20KS 21KY " +
  "22LA 23ME 24MD 25MA 26MI 27MN 28MS 29MO 30MT 31NE 32NV 33NH 34NJ 35NM 36NY 37NC 38ND 39OH 40OK 41OR 42PA 44RI " +
  "45SC 46SD 47TN 48TX 49UT 50VT 51VA 53WA 54WV 55WI 56WY").split(" ");

function normalize(name: string): string {
  let value = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  // Accept common county labels used in spreadsheets and public-health files:
  // "King County", "King Co.", "King Co", and "County of King".
  value = value.replace(/^(?:county|parish)\s+of\s+/, "")
    .replace(/\s+(?:county|co\.?|parish|borough|census area|municipality|city and borough)\s*$/, "");
  return value.replace(/\bsaint\b/g, "st").replace(/\bsainte\b/g, "ste")
    .replace(/[^a-z0-9]/g, "");
}

const named = (collection: GeometryCollection<{ name: string }>) =>
  collection.geometries as unknown as Named[];

const states = new Map<string, string>();
for (const code of STATE_ABBREVIATIONS) states.set(code.slice(2).toLowerCase(), code.slice(0, 2));
for (const state of named(countyAtlas.objects.states)) {
  states.set(normalize(state.properties!.name), String(state.id));
}

const ids = new Set<string>();
const byName = new Map<string, string[]>();
for (const county of named(countyAtlas.objects.counties)) {
  const id = String(county.id);
  ids.add(id);
  // Independent cities can share a name with a neighboring county.
  const independentCity = id === "24510" || id === "29510" || (id.startsWith("51") && id.slice(2) >= "500");
  const key = normalize(county.properties!.name + (independentCity ? " city" : ""));
  byName.set(key, [...byName.get(key) ?? [], id]);
  // A city with no same-named county can also be written without "city".
  if (independentCity) {
    const short = normalize(county.properties!.name);
    const sharesName = named(countyAtlas.objects.counties).some((other) =>
      String(other.id) !== id && String(other.id).slice(0, 2) === id.slice(0, 2) &&
      normalize(other.properties!.name) === short);
    if (!sharesName) byName.set(short, [...byName.get(short) ?? [], id]);
  }
}

/**
 * Resolve county-like area labels to county FIPS codes. Unmatched or ambiguous
 * values are reported separately so one unexpected label does not suppress
 * an otherwise useful map.
 */
export function matchCountyAreas(areas: readonly string[]): {
  matches: Map<string, string>;
  unmatched: string[];
} {
  const matches = new Map<string, string>();
  const unmatched: string[] = [];
  const unqualified: { area: string; candidates: string[] }[] = [];

  for (const area of areas) {
    const value = area.trim();
    if (/^\d{4,5}$/.test(value)) {
      // Spreadsheets often drop the leading zero of a FIPS code.
      const id = value.padStart(5, "0");
      if (ids.has(id)) matches.set(area, id);
      else unmatched.push(area);
      continue;
    }

    // Accept state qualifiers after a comma or in parentheses, with optional
    // trailing country text (e.g. "King Co., Washington, USA").
    const commaParts = value.split(",").map((part) => part.trim()).filter(Boolean);
    let countyLabel = value;
    let stateLabel: string | undefined;
    if (commaParts.length >= 2) {
      countyLabel = commaParts[0]!;
      const tail = commaParts.slice(1).filter((part) => !/^(usa|u\.?s\.?a?\.?|united states(?: of america)?)$/i.test(part));
      stateLabel = tail.at(-1);
    } else {
      const parenthetical = /^(.*?)\s*\(([^()]*)\)$/.exec(value);
      if (parenthetical) {
        countyLabel = parenthetical[1]!.trim();
        stateLabel = parenthetical[2]!.trim();
      }
    }

    if (stateLabel !== undefined) {
      const normalizedState = normalize(stateLabel);
      const state = states.get(normalizedState) ?? states.get(normalizedState.replace(/state$/, ""));
      const found = state === undefined ? [] : (byName.get(normalize(countyLabel)) ?? [])
        .filter((id) => id.slice(0, 2) === state);
      if (found.length === 1) matches.set(area, found[0]!);
      else unmatched.push(area);
      continue;
    }

    const candidates = byName.get(normalize(value));
    if (candidates === undefined) unmatched.push(area);
    else unqualified.push({ area, candidates });
  }

  // If a bare county name occurs in multiple states, infer a state only when
  // all ambiguous bare names share exactly one possible state.
  const hasAmbiguous = unqualified.some(({ candidates }) => candidates.length > 1);
  let shared: string[] = [];
  if (hasAmbiguous && unqualified.length > 0) {
    // Include unique names too: a unique county such as Snohomish can provide
    // the state context needed to resolve an ambiguous name such as King.
    shared = [...new Set(unqualified[0]!.candidates.map((id) => id.slice(0, 2)))]
      .filter((state) => unqualified.every(({ candidates }) => candidates.some((id) => id.startsWith(state))));
  }

  for (const { area, candidates } of unqualified) {
    const found = candidates.length === 1
      ? candidates
      : shared.length === 1 ? candidates.filter((id) => id.startsWith(shared[0]!)) : [];
    if (found.length === 1) matches.set(area, found[0]!);
    else unmatched.push(area);
  }

  return { matches, unmatched };
}

/**
 * Strict matcher retained for callers that require every area to resolve.
 * Returns null if any value is unmatched or ambiguous.
 */
export function matchCounties(areas: readonly string[]): Map<string, string> | null {
  const result = matchCountyAreas(areas);
  return result.matches.size > 0 && result.unmatched.length === 0 ? result.matches : null;
}
