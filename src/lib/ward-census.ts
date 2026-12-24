/** Census figures by a ward's official code, as the ward-profiles and ward-profiles-newer jobs keep them. */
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
