/**
 * UK PlanIt (planit.org.uk): planning applications gathered from every UK
 * planning authority's own register. Its terms allow any reuse without
 * attribution; it asks for no more than about one request a minute and 300 a
 * day, run overnight, from a user agent that carries an email address.
 *
 *   GET /api/areas/json            the authorities PlanIt covers
 *   GET /api/applics/json?auth=... applications, newest first, up to 5,000 a page
 */
import { PLANNING_AUTHORITIES, type PlanningAuthority } from "../../data/curated/planning-authorities";

export const PLANIT = "https://www.planit.org.uk";

export interface PlanitArea {
  area_id: number;
  area_name: string;
  long_name?: string | null;
  area_type?: string | null;
  scraper_type?: string | null;
  max_date?: string | null;
}

export interface Application {
  name: string;
  authority: string;
  reference: string | null;
  address: string | null;
  postcode: string | null;
  description: string | null;
  appType: string | null;
  appState: string | null;
  appSize: string | null;
  startDate: string | null;
  consultedDate: string | null;
  decidedDate: string | null;
  targetDate: string | null;
  decision: string | null;
  decidedBy: string | null;
  ward: string | null;
  homes: number | null;
  lat: number | null;
  lng: number | null;
  url: string | null;
  docsUrl: string | null;
  commentUrl: string | null;
  planitLink: string | null;
  lastChanged: Date | null;
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Matches each of our authorities to its PlanIt area: by PlanIt's number, or failing that by name. */
export function matchAreas(areas: PlanitArea[]): Map<string, PlanitArea> {
  const out = new Map<string, PlanitArea>();
  for (const a of PLANNING_AUTHORITIES) {
    const wanted = new Set(a.planit.map(fold));
    const hit =
      areas.find((x) => x.area_id === a.planitId) ??
      areas.find((x) => /welsh|national park/i.test(x.area_type ?? "") && (wanted.has(fold(x.area_name)) || wanted.has(fold(x.long_name ?? ""))));
    if (hit) out.set(a.id, hit);
  }
  return out;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

export interface Bounds {
  lat: [number, number];
  lng: [number, number];
}
/** Wales and its borders. */
const WALES: Bounds = { lat: [51.3, 53.5], lng: [-5.5, -2.6] };
export const UK: Bounds = { lat: [49.8, 61], lng: [-8.7, 1.9] };

/** One PlanIt record as an application of ours. Records without a name are dropped. */
export function toApplication(authority: Pick<PlanningAuthority, "id">, r: Record<string, unknown>, within: Bounds = WALES): Application | null {
  const name = str(r.name);
  if (!name) return null;
  const other = (r.other_fields && typeof r.other_fields === "object" ? r.other_fields : {}) as Record<string, unknown>;
  const loc = r.location as { coordinates?: [number, number] } | null | undefined;
  const lng = num(r.location_x) ?? num(loc?.coordinates?.[0]);
  const lat = num(r.location_y) ?? num(loc?.coordinates?.[1]);
  const changed = str(r.last_changed);
  return {
    name,
    authority: authority.id,
    reference: str(r.reference) ?? str(r.uid),
    address: str(r.address),
    postcode: str(r.postcode),
    description: str(r.description),
    appType: str(r.app_type),
    appState: str(r.app_state),
    appSize: str(r.app_size),
    startDate: day(r.start_date),
    consultedDate: day(r.consulted_date),
    decidedDate: day(r.decided_date),
    targetDate: day(other.target_decision_date),
    decision: str(other.decision),
    decidedBy: str(other.decided_by),
    ward: str(other.ward_name),
    homes: num(other.n_dwellings),
    // Only places inside the nation read.
    lat: lat !== null && lat > within.lat[0] && lat < within.lat[1] ? lat : null,
    lng: lng !== null && lng > within.lng[0] && lng < within.lng[1] ? lng : null,
    url: str(r.url),
    docsUrl: str(other.docs_url),
    commentUrl: str(other.comment_url),
    planitLink: str(r.link),
    lastChanged: changed && !Number.isNaN(Date.parse(changed)) ? new Date(changed) : null,
  };
}

/** Applications per page: small enough for PlanIt's 1,000 kB reply limit and 45-second query limit. */
export const PAGE = 200;

export function applicsUrl(area: string, params: Record<string, string | number>): string {
  const q = new URLSearchParams({ auth: area, pg_sz: String(PAGE), select: "*", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  return `${PLANIT}/api/applics/json?${q}`;
}

/** What we keep of a record: asking for these alone lets PlanIt send bigger pages. */
const KEPT = "name,uid,reference,address,postcode,description,app_type,app_state,app_size,start_date,decided_date,last_changed,url,location_x,location_y,other_fields";
/** 300 a page works; PlanIt refused 1,000 (measured 20 December 2026). */
export const UK_PAGE = 300;

export function receivedUrl(area: string, from: string, to: string, page: number): string {
  return `${PLANIT}/api/applics/json?${new URLSearchParams({ auth: area, start_date: from, end_date: to, pg_sz: String(UK_PAGE), page: String(page), select: KEPT })}`;
}

/** Minutes past midnight in London. */
const londonMinutes = (at: Date): number => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at).split(":").map(Number);
  return h * 60 + m;
};
/**
 * PlanIt asks to be read between 18:00 and 06:00, a minute or more apart. opencouncil.wales reads it from 18:45 UTC and
 * again after midnight, and agreed to us having the evening, so we read from 19:30 to 22:00, once its run is over.
 */
export const mayRead = (at: Date) => londonMinutes(at) >= 19 * 60 + 30 && londonMinutes(at) < 22 * 60;

/** Calendar months from one day to another, as [first, last] days. */
export function months(from: string, to: string): [string, string][] {
  const out: [string, string][] = [];
  for (let start = from; start <= to; ) {
    const [y, m] = start.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push([start, last < to ? last : to]);
    start = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  return out;
}
