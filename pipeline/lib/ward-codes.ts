/**
 * Official (GSS) codes for wards whose boundary set comes without them, from the census's own list of 2022 wards.
 * The statistics office numbers a council's wards one after another, so a ward's name picks out its code once the
 * council's stretch of numbers is known: a code is kept only when it is the one ward of that exact name in it.
 */

/** The census's wards are those in force on this day. A later map's wards are other places, whatever their names. */
export const CENSUS_WARDS_DAY = "2022-05-05";

const NATION: Record<string, string> = { England: "E", Wales: "W", Scotland: "S" };
/** A ward's name with nothing but its letters and numbers, so that "St Mary's & Quay" and "St. Marys and Quay" match. */
export const wardKey = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const num = (code: string) => Number(code.slice(1));

/** Ward id → code for the wards named, or nothing unless most of them are found together. */
export function codesByName(names: Record<string, string>, census: Record<string, { name: string }>, nation: string): Record<string, string> {
  const letter = NATION[nation];
  const wards = Object.entries(names);
  if (!letter || !wards.length) return {};
  const byName = new Map<string, string[]>();
  for (const [code, w] of Object.entries(census)) if (code[0] === letter) byName.set(wardKey(w.name), [...(byName.get(wardKey(w.name)) ?? []), code]);
  const only = wards.flatMap(([, name]) => (byName.get(wardKey(name))?.length === 1 ? byName.get(wardKey(name))! : [])).sort((a, b) => num(a) - num(b));
  if (!only.length) return {};
  // Codes further from the middle one than the council has wards (and a few retired numbers) belong to a ward elsewhere.
  const middle = num(only[Math.floor(only.length / 2)]);
  const near = (code: string) => Math.abs(num(code) - middle) <= wards.length + 10;
  const out: Record<string, string> = {};
  for (const [id, name] of wards) {
    const here = (byName.get(wardKey(name)) ?? []).filter(near);
    if (here.length === 1) out[id] = here[0];
  }
  return Object.keys(out).length >= wards.length * 0.8 ? out : {};
}
