import "server-only";
import { isSharedSiteCouncil } from "@data/curated/shared-sites";
import { DIED, personName } from "@/lib/cabinet";
import { liveCouncil } from "@/lib/councils";
import { registerEntry } from "@/lib/register";
import { HOLDS_SEAT, IS_ELECTED_MAYOR } from "@/lib/seats-query";
import { hasName, isWholeName, namePattern, typedName } from "@/lib/typed-name";
import { isWard } from "@/lib/whole-area";
import { rows, sql } from "./db";

export interface NamedCouncillor {
  councilId: string;
  id: number;
  name: string;
  partyId: string | null;
  partyLabel: string | null;
  /** The ward they sit for: null for an elected mayor. */
  wardEn: string | null;
  wardCy: string | null;
  mayor: boolean;
}

export interface NamedWard {
  councilId: string;
  slug: string;
  nameEn: string;
  nameCy: string | null;
}

export interface Named {
  councillors: NamedCouncillor[];
  wards: NamedWard[];
}

const NOBODY: Named = { councillors: [], wards: [] };

const collator = new Intl.Collator("en-GB");
const short = (councilId: string) => registerEntry(councilId)?.short ?? councilId;

/** Those with exactly the name typed, then the rest, each by name and then by council. */
function inOrder<T extends { councilId: string }>(list: T[], words: string[], name: (x: T) => string): T[] {
  const whole = new Set(list.filter((x) => isWholeName(words, name(x))));
  return list.sort((a, b) => Number(whole.has(b)) - Number(whole.has(a)) || collator.compare(name(a), name(b)) || collator.compare(short(a.councilId), short(b.councilId)));
}

/**
 * The councillors serving now and the wards that have the words typed in their names, in one council or all of them.
 * Null when they couldn't be read, which isn't the same as nobody having the name.
 */
export async function findNamed(typed: string, council?: string): Promise<Named | null> {
  const words = typedName(typed);
  if (!words.length) return NOBODY;
  const pattern = namePattern(words);
  const read = await Promise.all([
    rows<NamedCouncillor & { wardSlug: string | null }>(sql`
      select p.council_id as "councilId", p.id, p.name, p.party_id as "partyId", p.party_label as "partyLabel", p.ward_slug as "wardSlug",
        w.name_en as "wardEn", w.name_cy as "wardCy", ${IS_ELECTED_MAYOR} as mayor
      from councillors p left join wards w on w.council_id = p.council_id and w.slug = p.ward_slug
      where p.current and (${HOLDS_SEAT} or ${IS_ELECTED_MAYOR}) and p.name ~ ${pattern} ${council ? sql`and p.council_id = ${council}` : sql``}
    `),
    rows<NamedWard & { served: boolean }>(sql`
      select w.council_id as "councilId", w.slug, w.name_en as "nameEn", w.name_cy as "nameCy",
        exists (select 1 from councillors x where x.council_id = w.council_id and x.ward_slug = w.slug and x.current) as served
      from wards w
      where (w.name_en ~ ${pattern} or w.name_cy ~ ${pattern}) ${council ? sql`and w.council_id = ${council}` : sql``}
    `),
  ]).catch((error: { code?: string; cause?: { code?: string } } | null) => {
    // The fault's code alone: the question to the database holds what a reader typed.
    console.error("Names couldn't be read:", error?.cause?.code ?? error?.code ?? "no code given");
    return null;
  });
  if (!read) return null;
  const [people, wards] = read;
  return {
    councillors: inOrder(
      people
        // Nobody who has died holds a seat, but a mayor who has can still be on the council's list.
        .filter((p) => liveCouncil(p.councilId) && !DIED.test(p.name))
        .map(({ wardSlug, ...p }) => ({ ...p, name: personName(p.name), ...(p.mayor || !isWard(wardSlug, p.councilId) ? { wardEn: null, wardCy: null } : {}) }))
        .filter((p) => hasName(words, p.name, short(p.councilId))),
      words,
      (p) => p.name,
    ),
    wards: inOrder(
      wards
        // Councils that share a site hold each other's wards too: only the council whose councillors serve there has it.
        .filter((w) => liveCouncil(w.councilId) && isWard(w.slug, w.councilId) && (w.served || !isSharedSiteCouncil(w.councilId)))
        .map((w) => ({ councilId: w.councilId, slug: w.slug, nameEn: w.nameEn, nameCy: w.nameCy }))
        .filter((w) => [w.nameEn, w.nameCy].some((n) => n && hasName(words, n, short(w.councilId)))),
      words,
      (w) => w.nameEn,
    ),
  };
}
