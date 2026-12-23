/**
 * What the public planning guide (planning.edau.uk) is given about each council, worked out from the applications and
 * refusal reasons held. Home projects leave out the reference, ward, exact day and link, so an entry can't be followed
 * back to a household from here. Other schemes keep them. Every text goes through planning-privacy.ts.
 */
import { policiesIn, reasonKinds } from "../../pipeline/sources/decision-notice";
import { planningTheme, type PlanningTheme } from "../../pipeline/lib/planning-themes";
import { aboutAHome, mayShow, withoutAddresses } from "./planning-privacy";
import { planningStatus } from "./planning-status";

export const GUIDE_COUNCILS = ["ashford", "epping-forest", "reading"] as const;
export type GuideCouncil = (typeof GUIDE_COUNCILS)[number];
/** Applications received from this day on are held for every council in the guide. */
export const GUIDE_FROM = "2026-06-15";

export type GuideApp = { reference: string; description: string | null; type: string | null; state: string | null; start: string | null; decided: string | null; decision: string | null; ward: string | null; url: string | null };
export type Reasons = Record<string, { reasons: string[] } | undefined>;

/** A refusal shown word for word. `ref`, `on`, `w` and `u` are left out for a home project, which has a month instead. */
export type Shown = { t: PlanningTheme; d: string; month: string | null; ref?: string; on?: string; w?: string; u?: string };
export type ShownRefusal = Shown & { k: string[]; l: string[]; r: string[] };
type Tally = { refused: number; read: number; kinds: [string, number][]; policies: [string, number][] };
export type CouncilGuide = {
  /** Day the register was last read. */
  read: string;
  total: number;
  /** By type: received, approved, refused, applications old enough to judge speed on, median days (null: over half undecided). */
  themes: Partial<Record<PlanningTheme, { received: number; approved: number; refused: number; speedBase: number; median: number | null }>>;
  homes: Tally;
  others: Tally;
  homeRefusals: ShownRefusal[];
  refusals: ShownRefusal[];
  approvals: (Shown & { days: number })[];
};

const DAY = 86_400_000;
const HOMES: PlanningTheme[] = ["extension", "loft", "outbuilding", "access", "windows-doors"];
/** Types that are never about one existing home, whatever words the description uses. */
const SCHEMES: PlanningTheme[] = ["new-homes", "flats", "change-of-use", "shared-house", "adverts", "phone-mast", "energy"];
const APPROVED_SHOWN: PlanningTheme[] = ["extension", "loft", "outbuilding", "new-homes", "change-of-use"];

const cut = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s\S*$/, "")}…`);
const REFERENCE = /\b[A-Z]{2,4}\/[\w/.-]*\d[\w/.-]*/g;
const tally = (lists: string[][]): [string, number][] => {
  const n = new Map<string, number>();
  for (const l of lists) for (const k of new Set(l)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

export function councilGuide(apps: GuideApp[], reasons: Reasons, read: string): CouncilGuide {
  const rows = apps.map((a) => ({
    ...a,
    theme: planningTheme(a.description, a.reference, a.type),
    status: planningStatus({ appState: a.state, decidedDate: a.decided, decision: a.decision }),
    days: a.start && a.decided && a.decided >= a.start ? Math.round((Date.parse(a.decided) - Date.parse(a.start)) / DAY) : null,
    why: reasons[a.reference]?.reasons ?? [],
  }));
  const oldEnough = new Date(Date.parse(read) - 91 * DAY).toISOString().slice(0, 10);

  const themes: CouncilGuide["themes"] = {};
  for (const t of new Set(rows.map((r) => r.theme))) {
    const mine = rows.filter((r) => r.theme === t);
    const count = (s: string) => mine.filter((r) => r.status === s).length;
    // Speed is judged only on applications received at least 91 days before the last read, undecided ones included.
    const days = mine
      .filter((r) => r.start && r.start <= oldEnough && !["withdrawn", "unknown", "referred"].includes(r.status))
      .map((r) => (r.status === "waiting" ? Infinity : (r.days ?? NaN)))
      .filter((d) => !Number.isNaN(d))
      .sort((a, b) => a - b);
    const median = days.length ? days[Math.ceil(days.length / 2) - 1] : null;
    themes[t] = { received: mine.length, approved: count("approved"), refused: count("refused"), speedBase: days.length, median: median === null || median === Infinity ? null : median };
  }

  const newest = rows.filter((r) => r.decided).sort((a, b) => b.decided!.localeCompare(a.decided!) || a.reference.localeCompare(b.reference));
  // Listed building work is usually on somebody's house, and rarely says so, so it is treated as one.
  const isHome = (r: (typeof rows)[number]) => r.theme === "listed" || HOMES.includes(r.theme) || (!SCHEMES.includes(r.theme) && aboutAHome(r.description ?? ""));
  const show = (r: (typeof rows)[number]): Shown => {
    const home = isHome(r);
    const text = withoutAddresses(r.description ?? "");
    return {
      t: r.theme,
      d: cut(home ? text.replace(REFERENCE, "[reference removed]") : text, 220),
      month: r.decided?.slice(0, 7) ?? null,
      ...(home ? {} : { ref: r.reference, on: r.decided ?? undefined, w: r.ward?.replace(/ Ward$/, "") || undefined, u: r.url ?? undefined }),
    };
  };
  const refusal = (r: (typeof rows)[number]): ShownRefusal => {
    const all = r.why.join(" ");
    return { ...show(r), k: reasonKinds(all), l: policiesIn(all).local, r: r.why.map((x) => cut(isHome(r) ? withoutAddresses(x).replace(REFERENCE, "[reference removed]") : withoutAddresses(x), 700)) };
  };
  const refused = newest.filter((r) => r.status === "refused" && r.theme !== "trees");
  const about = (list: typeof refused): Tally => {
    const told = list.filter((r) => r.why.length).map((r) => r.why.join(" "));
    return { refused: list.length, read: told.length, kinds: tally(told.map(reasonKinds)), policies: tally(told.map((x) => policiesIn(x).local)) };
  };
  const fit = refused.filter((r) => r.why.length && mayShow([r.description, ...r.why].join(" ")));
  const seen: Partial<Record<PlanningTheme, number>> = {};
  return {
    read,
    total: rows.length,
    themes,
    homes: about(refused.filter((r) => HOMES.includes(r.theme))),
    others: about(refused.filter((r) => !HOMES.includes(r.theme))),
    homeRefusals: ["extension", "loft", "outbuilding"].flatMap((t) => fit.filter((r) => r.theme === t).slice(0, 4).map(refusal)),
    refusals: fit.filter((r) => !isHome(r)).map(refusal),
    approvals: newest
      .filter((r) => r.status === "approved" && r.days !== null && APPROVED_SHOWN.includes(r.theme) && (r.description ?? "").length > 25 && mayShow(r.description ?? ""))
      .filter((r) => (seen[r.theme] = (seen[r.theme] ?? 0) + 1) <= 4)
      .map((r) => ({ ...show(r), days: r.days! })),
  };
}
