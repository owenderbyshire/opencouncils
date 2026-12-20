/**
 * What the regulators publish about each council, read from their own pages.
 *
 * - The Care Quality Commission's ratings of how each English council with
 *   social care duties meets them for adults (its list of local authority
 *   assessment reports, twenty to a page).
 * - The Government's Best Value Notices to English councils (its collection
 *   on gov.uk, read through gov.uk's content API).
 *
 * Every entry keeps the regulator's own words and the address of its page.
 * A name that does not match exactly one council is left out and counted.
 */
import { fetchText } from "../lib/http";

export const CQC_LIST = "https://www.cqc.org.uk/search/content/7263";
const CQC = "https://www.cqc.org.uk";

/** The four ratings the regulators use, best first. */
export const RATINGS = ["outstanding", "good", "requires improvement", "inadequate"] as const;
export type Rating = (typeof RATINGS)[number];

export interface RatedEntry {
  /** The council's name as the regulator writes it. */
  name: string;
  rating: Rating;
  url: string;
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;/g, "'").replace(/\s+/g, " ").trim();

/** One page of the CQC's list: "Barnsley Metropolitan Borough Council: rated requires improvement". Pilot reports and other links are skipped. */
export function parseCqcList(html: string): { entries: RatedEntry[]; next: boolean } {
  const entries: RatedEntry[] = [];
  for (const m of html.matchAll(/<a href="(\/care-services\/local-authority-assessment-reports\/[^"]+)"[^>]*>([^<]+?):\s*rated\s+([a-z ]+?)\s*<\/a>/gi)) {
    const rating = m[3].toLowerCase() as Rating;
    if (!RATINGS.includes(rating)) continue;
    entries.push({ name: decode(m[2]), rating, url: `${CQC}${m[1]}` });
  }
  return { entries, next: /rel="next"/.test(html) };
}

/** Every council on the CQC's list, page by page. */
export async function readCqc(): Promise<{ ok: true; entries: RatedEntry[] } | { ok: false; error: string }> {
  const all = new Map<string, RatedEntry>();
  for (let page = 0; page < 20; page += 1) {
    const r = await fetchText(`${CQC_LIST}${page ? `?page=${page}` : ""}`, { fresh: true });
    if (!r.ok) return { ok: false, error: r.error };
    const { entries, next } = parseCqcList(r.text);
    for (const e of entries) all.set(e.url, e);
    if (!next || !entries.length) break;
  }
  return all.size ? { ok: true, entries: [...all.values()] } : { ok: false, error: "no ratings found on the list" };
}

export const BEST_VALUE = "https://www.gov.uk/api/content/government/collections/best-value-notices-for-local-authorities";

export interface Notice {
  /** The council's name as the title gives it. */
  name: string;
  title: string;
  url: string;
  /** The day gov.uk last changed the notice's page. */
  updated: string;
}

interface GovukCollection {
  details?: { collection_groups?: { title?: string; documents?: string[] }[] };
  links?: { documents?: { content_id?: string; title?: string; base_path?: string; public_updated_at?: string; withdrawn?: boolean }[] };
}

/**
 * The notices in force, from gov.uk's collection. The collection keeps two groups, "Best Value Notices" and "Best
 * Value Notices no longer in effect": only the first is read, and a collection without those groups gives nothing
 * rather than every notice ever issued. Each is titled "Ashfield District Council: Best Value Notice".
 */
export function parseBestValue(body: unknown): Notice[] {
  const b = body as GovukCollection;
  const groups = b?.details?.collection_groups;
  const docs = b?.links?.documents;
  if (!Array.isArray(groups) || !Array.isArray(docs)) return [];
  if (!groups.some((g) => /no longer in effect/i.test(g.title ?? ""))) return [];
  const inForce = new Set(groups.filter((g) => !/no longer|expired|withdrawn|previous/i.test(g.title ?? "")).flatMap((g) => g.documents ?? []));
  const out: Notice[] = [];
  for (const d of docs) {
    const m = /^(.+?):\s*Best Value Notice\b/i.exec(d.title ?? "");
    if (!m || !d.content_id || !inForce.has(d.content_id) || !d.base_path || !d.public_updated_at || d.withdrawn) continue;
    out.push({ name: decode(m[1]), title: decode(d.title!), url: `https://www.gov.uk${d.base_path}`, updated: d.public_updated_at.slice(0, 10) });
  }
  return out.sort((a, b) => b.updated.localeCompare(a.updated) || a.name.localeCompare(b.name));
}

export const INTERVENTIONS = "https://www.gov.uk/api/content/government/collections/statutory-best-value-inspections-and-interventions-in-england";

export interface Intervention {
  /** The council's name as the title gives it. */
  name: string;
  /** "intervention": the Government has sent people in or given directions. "inspection": it has ordered an inspection. */
  kind: "intervention" | "inspection";
  title: string;
  url: string;
  /** The day gov.uk last changed the page. */
  updated: string;
}

/**
 * Councils under statutory intervention or inspection now, from gov.uk's collection. Only the groups titled
 * "Current statutory interventions" and "Current statutory inspections" are read; a collection without the first
 * gives nothing rather than every intervention there has been. Titles run "Statutory intervention: Bedford
 * Borough Council", "Intervention at Slough Borough Council", "Best Value Inspection: Tees Valley Combined Authority".
 */
export function parseInterventions(body: unknown): Intervention[] {
  const b = body as GovukCollection;
  const groups = b?.details?.collection_groups;
  const docs = b?.links?.documents;
  if (!Array.isArray(groups) || !Array.isArray(docs)) return [];
  const kindOf = new Map<string, Intervention["kind"]>();
  for (const g of groups) {
    const m = /^current statutory (intervention|inspection)s$/i.exec((g.title ?? "").trim());
    if (m) for (const id of g.documents ?? []) kindOf.set(id, m[1].toLowerCase() as Intervention["kind"]);
  }
  if (![...kindOf.values()].includes("intervention")) return [];
  const out: Intervention[] = [];
  for (const d of docs) {
    const kind = d.content_id ? kindOf.get(d.content_id) : undefined;
    const m = /^(?:Statutory intervention:|Intervention at|Best Value Inspection:)\s*(.+)$/i.exec((d.title ?? "").trim());
    if (!kind || !m || !d.base_path || !d.public_updated_at || d.withdrawn) continue;
    out.push({ name: decode(m[1]), kind, title: decode(d.title!), url: `https://www.gov.uk${d.base_path}`, updated: d.public_updated_at.slice(0, 10) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Ofsted's judgement of each English council's children's services, from its yearly statistics "Local authority
 * inspection outcomes" (a spreadsheet on gov.uk, published each August). The address names the year: when the next
 * one is out, change it here.
 */
export const OFSTED_PAGE = "https://www.gov.uk/government/statistics/local-authority-inspection-outcomes-as-at-31-march-2026";
export const OFSTED_API = OFSTED_PAGE.replace("https://www.gov.uk/", "https://www.gov.uk/api/content/");

export interface OfstedEntry {
  /** The council's area code (ONS), which the register holds too. */
  code: string;
  name: string;
  /** Ofsted's own words: "Requires improvement to be good". */
  judgement: string;
  rating: Rating;
  inspected: string;
  published: string | null;
  /** Ofsted's page of reports on the council, when the sheet links one. */
  url: string | null;
}

/** The spreadsheet's address, from gov.uk's record of the statistics page: the file of underlying data. */
export function ofstedFile(body: unknown): string | null {
  const urls = [...JSON.stringify(body ?? "").matchAll(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"\\]+?\.ods/g)].map((m) => m[0]);
  return urls.find((u) => /underlying_data/i.test(u)) ?? urls[0] ?? null;
}

const isoDay = (s: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

/** "Requires improvement to be good" is Ofsted's name for the third step. */
function ofstedRating(judgement: string): Rating | null {
  const j = judgement.trim().toLowerCase();
  if (j.startsWith("requires improvement")) return "requires improvement";
  return (RATINGS as readonly string[]).includes(j) ? (j as Rating) : null;
}

/**
 * The sheet of latest judgements ("Inspections_as_at_31_March"), found by its column headings. A row without an area
 * code, a day or one of Ofsted's four judgements is left out. Gives the day the list is "as at" from the sheet's title.
 */
export function parseOfsted(sheets: { name: string; rows: string[][]; links?: Record<string, string> }[]): { asAt: string | null; entries: OfstedEntry[] } {
  const sheet = sheets.find((s) => /^inspections[_ ]as[_ ]at/i.test(s.name));
  if (!sheet) return { asAt: null, entries: [] };
  const head = sheet.rows.findIndex((r) => r.some((c) => /^local authority area code$/i.test(c.trim())) && r.some((c) => /^overall effectiveness$/i.test(c.trim())));
  if (head < 0) return { asAt: null, entries: [] };
  const col = (re: RegExp) => sheet.rows[head].findIndex((c) => re.test(c.trim()));
  const at = { link: col(/^web link$/i), code: col(/^local authority area code$/i), name: col(/^local authority name$/i), inspected: col(/^inspection date$/i), published: col(/^publication date$/i), overall: col(/^overall effectiveness$/i) };
  const title = /as at (\d{1,2}) (\w+) (\d{4})/i.exec(sheet.rows[0]?.[0] ?? "");
  const month = title ? ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(title[2].toLowerCase()) + 1 : 0;
  const entries: OfstedEntry[] = [];
  sheet.rows.forEach((r, i) => {
    if (i <= head) return;
    const code = (r[at.code] ?? "").trim();
    const judgement = (r[at.overall] ?? "").trim();
    const rating = ofstedRating(judgement);
    const inspected = isoDay(r[at.inspected] ?? "");
    if (!/^E\d{8}$/.test(code) || !rating || !inspected) return;
    const link = at.link >= 0 ? sheet.links?.[`${i}:${at.link}`] : undefined;
    entries.push({ code, name: (r[at.name] ?? "").trim(), judgement, rating, inspected, published: isoDay(r[at.published] ?? ""), url: link && /^https:\/\/[a-z.]*ofsted\.gov\.uk\//.test(link) ? link : null });
  });
  return { asAt: title && month ? `${title[3]}-${String(month).padStart(2, "0")}-${title[1].padStart(2, "0")}` : null, entries };
}
