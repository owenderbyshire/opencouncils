/**
 * The councils, national parks and development corporations in the planning guide: each has a page of its own at
 * /planning/<id>. A council joins by itself once the guide holds official figures or fit records for it.
 */
import type { PlanningFigures } from "../../pipeline/jobs/planning-figures";
import { PLANNING_AUTHORITIES } from "../../data/curated/planning-authorities";
import { GUIDE_COUNCILS, type GuideMore } from "./planning-guide";
import { registerEntry, type Nation } from "./register";

export type NationKey = "england" | "scotland" | "wales" | "ni";
export const NATION_NAMES: Record<NationKey, Nation> = { england: "England", scotland: "Scotland", wales: "Wales", ni: "Northern Ireland" };

export type GuidePlace = {
  id: string;
  /** As people look for it in a list: "Bristol", "Forest of Dean", "Dartmoor National Park". */
  name: string;
  nation: NationKey;
  /** The part of the country it is listed under, or its kind where it isn't a council. */
  group: string;
  /** What the guide holds for it: official figures, decisions since June 2026, and the reasons for any refusal. */
  official: boolean;
  decisions: boolean;
  reasons: boolean;
  /** We read the council's own register. Other places' decisions come from UK PlanIt. */
  register: boolean;
  /** The day what is shown was last read. */
  read: string;
  /** Latitude and longitude of its middle, to find what is near it. */
  middle: [number, number] | null;
};

export const PARKS = "National parks";
const CORPORATIONS = "Development corporations";

/** Rough middles of the authorities that aren't councils, used only to choose the links to places nearby. */
const MIDDLES: Record<string, [number, number]> = {
  "bannau-brycheiniog": [51.88, -3.44],
  "dartmoor-national-park": [50.57, -3.92],
  "ebbsfleet-development-corporation": [51.44, 0.32],
  eryri: [52.92, -3.9],
  "exmoor-national-park": [51.14, -3.64],
  "hartlepool-development-corporation": [54.69, -1.21],
  "lake-district-national-park": [54.46, -3.09],
  "middlesbrough-development-corporation": [54.58, -1.23],
  "new-forest-national-park": [50.86, -1.63],
  "north-york-moors-national-park": [54.39, -0.88],
  "northumberland-national-park": [55.3, -2.25],
  "old-oak-and-park-royal-development-corporation": [51.53, -0.25],
  "peak-district-national-park": [53.35, -1.83],
  "pembrokeshire-coast": [51.85, -5.1],
  "south-downs-national-park": [50.92, -0.5],
  "the-broads-authority": [52.62, 1.53],
  "yorkshire-dales-national-park": [54.23, -2.1],
};

const SAID: Record<string, string> = { "Kings Lynn and West Norfolk": "King’s Lynn and West Norfolk", "Kingston upon Hull": "Hull", "Isle of Anglesey": "Anglesey", "Dorset Council": "Dorset", "The Broads Authority": "The Broads" };

/** A council's name as people say it. The register files Bristol under "City of Bristol". */
export function saidName(name: string): string {
  const n = name.trim();
  return SAID[n] ?? n.replace(/^City of (?!London)|^The /, "").replace(/^(Aberdeen|Dundee|Glasgow) City$/, "$1");
}

const WITH_THE = /^(Vale|Forest|City) of |^(East Riding of Yorkshire|Derbyshire Dales|New Forest|Scottish Borders|Orkney Islands|Shetland Islands)$|^(Lake District|New Forest|North York Moors|Peak District|South Downs|Yorkshire Dales|Pembrokeshire Coast) National Park$|^Isles? of /;

/** The authority in a sentence: "Ashford", "the Forest of Dean", "the Broads Authority". */
export const theName = (name: string): string => (name === "The Broads" ? "the Broads Authority" : WITH_THE.test(name) ? `the ${name}` : name);

/** Where it is: "in Ashford", "in the Forest of Dean", "on the Isle of Wight". */
export function whereName(name: string): string {
  if (name === "The Broads") return "in the Broads";
  if (/Development Corporation$/.test(name)) return `in the ${name} area`;
  return `${/^Isles? of |^Anglesey$/.test(name) ? "on" : "in"} ${theName(name)}`;
}

/** The words of the guide's sentences that differ from place to place: src/i18n/messages/planning-guide.ts says what each stands for. */
export type PlaceWords = { council: string; the: string; The: string; where: string; Where: string; nation: Nation };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function placeWords(p: Pick<GuidePlace, "name" | "group" | "nation">): PlaceWords {
  const [the, where] = [theName(p.name), whereName(p.name)];
  // An authority that isn't a council is called what it is.
  const council = p.group === CORPORATIONS ? "corporation" : p.group !== PARKS ? "council" : p.name === "The Broads" ? "Broads Authority" : "park authority";
  return { council, the, The: capital(the), where, Where: capital(where), nation: NATION_NAMES[p.nation] };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.replace(/^The /, "").localeCompare(b.name.replace(/^The /, ""));

/** The councils whose own register we read: the day it was last read, and whether it has given the reasons for any refusal. */
export type OwnRegisters = Record<string, { day: string; reasons: boolean }>;

/** Whether a council is England's, where permission in principle is a request of its own (`inPrinciple`). */
export const inEngland = (id: string): boolean => registerEntry(id)?.nation === "England";

/** Every place with a page, by name. */
export function guidePlaces(figures: PlanningFigures, more: GuideMore, own: OwnRegisters): GuidePlace[] {
  const places = new Map<string, GuidePlace>();
  const add = (id: string, name: string, nation: NationKey, official: boolean, day: string) => {
    const council = registerEntry(id);
    places.set(id, {
      id,
      name: saidName(name),
      nation,
      group: council ? (council.region ?? council.nation) : /Development Corporation$/.test(name) ? CORPORATIONS : PARKS,
      official,
      decisions: !!own[id] || !!more[id],
      reasons: !!own[id]?.reasons,
      register: !!own[id],
      read: [day, own[id]?.day, more[id]?.read].filter(Boolean).sort().at(-1)!,
      middle: council?.lat != null && council.lng != null ? [council.lat, council.lng] : (MIDDLES[id] ?? null),
    });
  };
  for (const nation of ["england", "wales", "ni"] as const) for (const x of figures[nation]?.authorities ?? []) if (x.id) add(x.id, x.name, nation, true, figures[nation]!.readAt.slice(0, 10));
  for (const id of [...GUIDE_COUNCILS.filter((c) => own[c]), ...Object.keys(more)]) {
    if (places.has(id)) continue;
    const council = registerEntry(id);
    const name = council?.short ?? PLANNING_AUTHORITIES.find((p) => p.id === id)?.nameEn;
    const nation = (Object.keys(NATION_NAMES) as NationKey[]).find((k) => NATION_NAMES[k] === (council?.nation ?? "Wales"))!;
    if (name) add(id, name, nation, false, "");
  }
  return [...places.values()].sort(byName);
}

/**
 * The places nearest to one, by name: up to eight whose middles are within 100 kilometres. Distance is only a guide to
 * what is close, and nothing is near across the Irish Sea.
 */
export function nearby(place: GuidePlace, places: GuidePlace[]): GuidePlace[] {
  if (!place.middle) return [];
  const [lat, lng] = place.middle;
  const squeeze = Math.cos((lat * Math.PI) / 180);
  const far = (p: GuidePlace) => Math.hypot(p.middle![0] - lat, (p.middle![1] - lng) * squeeze) * 111;
  return places
    .filter((p) => p.middle && p.id !== place.id && (p.nation === "ni") === (place.nation === "ni") && far(p) < 100)
    .sort((a, b) => far(a) - far(b))
    .slice(0, 8)
    .sort(byName);
}

/** The places by part of the country: the nine English regions, the other nations, then parks and corporations. */
export function byGroup(places: GuidePlace[]): [string, GuidePlace[]][] {
  const last = ["Northern Ireland", "Scotland", "Wales", PARKS, CORPORATIONS];
  const groups = [...new Set(places.map((p) => p.group))].sort((a, b) => last.indexOf(a) - last.indexOf(b) || a.localeCompare(b));
  return groups.map((g) => [g.replace("The Humber", "the Humber"), places.filter((p) => p.group === g)]);
}

/** Another way someone may write a place's address: "bristol" for "city-of-bristol". */
export const placeSaid = (word: string, places: GuidePlace[]): GuidePlace | undefined =>
  places.find((p) => p.name.toLowerCase().replace(/[^a-z]+/g, "-") === word);
