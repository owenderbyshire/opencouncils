/**
 * Matches a council's name as a regulator or government page writes it
 * ("Barnsley Metropolitan Borough Council", "London Borough of Hillingdon
 * Council") to the register. Only an exact match on the name without its
 * titles counts, and a name that fits two councils fits none: a wrong match
 * would put one council's inspection on another's page.
 */
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";

/** A council's name without its titles: "London Borough of Hillingdon Council" and "Hillingdon" both give "hillingdon". */
export function bareName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/['’]/g, "")
    .replace(/&amp;|&/g, " and ")
    .replace(/\b(the|council|london borough of|royal borough of|london borough|royal borough|city of|metropolitan borough|metropolitan district|borough|county|district|city|of)\b/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Matcher = (name: string) => RegisterEntry | null;

/** A matcher over some of the register (England's councils, say). */
export function councilMatcher(councils: RegisterEntry[] = REGISTER.filter((c) => c.current)): Matcher {
  const by = new Map<string, RegisterEntry | null>();
  for (const c of councils) {
    for (const key of new Set([c.name, c.short, c.also ?? ""].map(bareName))) {
      if (!key) continue;
      const had = by.get(key);
      by.set(key, had === undefined || had?.id === c.id ? c : null);
    }
  }
  return (name) => by.get(bareName(name)) ?? null;
}
