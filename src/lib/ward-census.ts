import { wardKey } from "../../pipeline/lib/ward-codes";

/** Census figures by a ward's official code, as the ward-profiles and census-areas jobs keep them. */
export type CensusByWard = Record<string, { figures: Record<string, number> }>;

/**
 * A ward's census shares: the census's own where it has them. Otherwise, for a ward drawn since, those added up from the
 * census's smallest areas, marked as best fit. A ward with neither, or with no official code, has none.
 */
export function censusOf(code: string | null, own: CensusByWard, newer: CensusByWard): { census: Record<string, number>; censusBestFit: boolean } {
  const held = code ? own[code]?.figures : undefined;
  if (held) return { census: held, censusBestFit: false };
  const added = code ? newer[code]?.figures : undefined;
  return { census: added ?? {}, censusBestFit: !!added };
}

/** The share of a council's ward names that a new map must keep for each ward to stand for the one it replaces. */
const KEPT = 0.9;

/**
 * For a council's next ward map, which has no official codes until it is in force: each ward's id → the code of the ward of
 * the same name in use now. Nothing where fewer than nine in ten names are kept, on either map.
 *
 * Measured on the maps redrawn from 2022 to 2026. In the 26 councils that kept as many names, 95 in 100 census shares of a
 * redrawn ward were within 1 point of the ward it replaced, and none was more than 6 away. In the other 93, a ward of the
 * same name was up to 33 points away, so those stay a gap.
 */
export function wardsKept(next: Record<string, string>, now: Record<string, string> = {}): Record<string, string> {
  const byName = new Map<string, string[]>();
  for (const [code, name] of Object.entries(now)) byName.set(wardKey(name), [...(byName.get(wardKey(name)) ?? []), code]);
  const kept = Object.entries(next).flatMap(([ward, name]) => {
    const same = byName.get(wardKey(name)) ?? [];
    return same.length === 1 ? [[ward, same[0]] as const] : [];
  });
  return kept.length && kept.length >= KEPT * Math.max(Object.keys(next).length, Object.keys(now).length) ? Object.fromEntries(kept) : {};
}
