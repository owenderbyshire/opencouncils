import { ELECTORAL_AREAS } from "@data/curated/electoral-areas";
import { WARD_SPELLINGS } from "@data/curated/ward-spellings";

/*
 * When a council's own name for a ward and the official one mean the same ward. The two are often written differently:
 * "St. Andrews" for St Andrew's, "Penygraig" for Pen-y-graig, "Watling (33)", "Cheltenham: Lansdown and Park", "Manor
 * Ward, Lancing". They are matched by rule, or by hand where no rule fits (data/curated/ward-spellings.ts), and never by
 * likeness: a ward's name can hold another's. Until 27 December 2026 a postcode in Belfast's Collin Glen was given the
 * councillors for Collin, the area next door.
 */

/** A name's letters and numbers, without the words that join two places: "Kilgetty/Begelly" is "Kilgetty and Begelly". */
export const wardLetters = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’‘.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:and|with)\b/g, "")
    .replaceAll(" ", "");

/** The name without what some councils add to it: a number, the word "Ward", the town after it, or a note in brackets. */
const plain = (name: string) =>
  name
    .replace(/^\((.*)\)$/, "$1")
    .replace(/\s*\([^()]*\)$/, "")
    .replace(/\s+-\s+ward\s+\d+$/i, "")
    .replace(/^(?:ward\s+)?\d+\s*[-–:.]?\s+/i, "")
    .replace(/\s+ward(?:,.*)?$/i, "");

/** What follows the place some counties put first: "Gloucester: Abbey", "Hastings - Baird and Ore". */
const afterPlace = (name: string) => name.replace(/^.+?(?::|\s[-–])\s+/, "");

const spelt = new Map(Object.entries(WARD_SPELLINGS).map(([id, names]) => [id, Object.entries(names).map(([official, own]) => ({ official: wardLetters(official), own: wardLetters(own) }))]));
const areas = new Map(Object.entries(ELECTORAL_AREAS).map(([id, list]) => [id, new Map(Object.entries(list).flatMap(([area, wards]) => wards.map((w) => [wardLetters(w), wardLetters(area)] as const)))]));

/** A ward named in a council's own list, written as the official lists have it, letters and numbers alone. */
export function officialLetters(councilId: string, name: string): string {
  const own = wardLetters(plain(name));
  return spelt.get(councilId)?.find((s) => s.own === own)?.official ?? own;
}

/**
 * The ways an official list may write a ward on a council's own list. One of them can be its name after the place that the council puts
 * first. No council that does so has two wards of one name after it (counted on 31 December 2026, at the five of the 241 we read that do).
 */
export const officialWays = (councilId: string, name: string): string[] => [officialLetters(councilId, name), wardLetters(name), wardLetters(afterPlace(plain(name)))];

/**
 * The one of a council's own wards that an official ward name means, or null. In Northern Ireland it is the electoral area
 * the ward is in, and a ward that is on no area's list has none.
 */
export function wardNamed<W extends { nameEn: string }>(councilId: string, official: string, wards: W[]): W | null {
  const inArea = areas.get(councilId);
  const wanted = inArea ? inArea.get(wardLetters(official)) : wardLetters(official);
  if (!wanted) return null;
  for (const read of [(w: W) => officialLetters(councilId, w.nameEn), (w: W) => wardLetters(afterPlace(plain(w.nameEn)))]) {
    const same = wards.filter((w) => read(w) === wanted);
    if (same.length) return same.length === 1 ? same[0] : null;
  }
  return null;
}
