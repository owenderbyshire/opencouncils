/**
 * Some councils share one ModernGov site (a district pair run by one team). The site lists both councils'
 * committees and councillors together, so each council takes its own share:
 *
 * - A committee belongs to a council when its category or title names that council. One that names neither
 *   council (a joint committee) belongs to both. One that names only the other council is left out.
 * - A councillor belongs to a council when the council's name is in their work address (the first lines of
 *   it, never the email or phone). A councillor whose address names neither, or both, is left out and counted
 *   in the log.
 */

const NAMES: Record<string, RegExp> = {
  adur: /\badur\b/i,
  worthing: /\bworthing\b/i,
  broadland: /\bbroadland\b/i,
  "south-norfolk": /\bsouth\s+norfolk\b/i,
  eastbourne: /\beastbourne\b/i,
  lewes: /\blewes\b/i,
};

/** Councils that share a site, by the group they share it with. */
const GROUPS: string[][] = [
  ["adur", "worthing"],
  ["broadland", "south-norfolk"],
  ["eastbourne", "lewes"],
];

export interface SharedFilter {
  committee(text: string): boolean;
  councillor(text: string): boolean;
}

export function isSharedSiteCouncil(id: string): boolean {
  return GROUPS.some((g) => g.includes(id));
}

export function sharedFilter(id: string): SharedFilter | null {
  const group = GROUPS.find((g) => g.includes(id));
  if (!group) return null;
  const own = NAMES[id];
  const others = group.filter((g) => g !== id).map((g) => NAMES[g]);
  return {
    committee: (text) => own.test(text) || !others.some((o) => o.test(text)),
    councillor: (text) => own.test(text) && !others.some((o) => o.test(text)),
  };
}
