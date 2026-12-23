/**
 * What the public planning guide (planning.edau.uk) is given about each council, worked out from the applications and
 * refusal reasons held. Records are shown as the councils publish them, addresses included (Owen, 23 December 2026).
 */
import { policiesIn, reasonKinds } from "../../pipeline/sources/decision-notice";
import { planningTheme, type PlanningTheme } from "../../pipeline/lib/planning-themes";
import { planningStatus } from "./planning-status";

/** The councils whose decisions and refusal reasons the guide reads. Cumberland is left out: its register covers part of its area. */
export const GUIDE_COUNCILS = ["anglesey", "ashford", "bracknell-forest", "bromley", "burnley", "epping-forest", "erewash", "folkestone-and-hythe", "haringey", "havant", "manchester", "reading", "rochdale", "salford", "wrexham"] as const;
export type GuideCouncil = (typeof GUIDE_COUNCILS)[number];
/** Applications received from this day on are held for every council in the guide. */
export const GUIDE_FROM = "2026-06-15";

export type GuideApp = { reference: string; description: string | null; type: string | null; state: string | null; start: string | null; decided: string | null; decision: string | null; ward: string | null; address: string | null; url: string | null };
export type Reasons = Record<string, { reasons: string[] } | undefined>;

/** A decision as shown: type, description, address, reference, day decided, ward and the council's own page. */
export type Shown = { t: PlanningTheme; d: string; a?: string; ref: string; on?: string; w?: string; u?: string };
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

/** References of records taken off the guide because the person asked. They are still counted. */
const TAKEN_OFF = new Set<string>([]);

const DAY = 86_400_000;
const HOMES: PlanningTheme[] = ["extension", "loft", "outbuilding", "access", "windows-doors"];
const APPROVED_SHOWN: PlanningTheme[] = ["extension", "loft", "outbuilding", "new-homes", "change-of-use"];

const cut = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s\S*$/, "")}…`);
const tally = (lists: string[][]): [string, number][] => {
  const n = new Map<string, number>();
  for (const l of lists) for (const k of new Set(l)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/** "Hallam Fields (Historical)" and "Whitegate/Whitegate" as people would say them. */
export const wardName = (w: string | null): string => {
  const [a, b, ...more] = (w ?? "").replace(/\s*\(historical\)/i, "").replace(/ Ward$/, "").trim().split("/");
  return b !== undefined && !more.length && a.trim() === b.trim() ? a.trim() : [a, ...(b === undefined ? [] : [b]), ...more].join("/");
};

export function councilGuide(apps: GuideApp[], reasons: Reasons, read: string, takenOff: ReadonlySet<string> = TAKEN_OFF): CouncilGuide {
  const rows = apps.map((a) => ({
    ...a,
    theme: planningTheme(a.description, a.reference, a.type),
    // "Not lawful" was once read as an approval, and records saved then still say so.
    status: /not lawful/i.test(a.decision ?? "") ? ("refused" as const) : planningStatus({ appState: a.state, decidedDate: a.decided, decision: a.decision }),
    days: a.start && a.decided && a.decided >= a.start ? Math.round((Date.parse(a.decided) - Date.parse(a.start)) / DAY) : null,
    // One of Erewash's layouts runs the pointer to its reasons into the first of them.
    why: (reasons[a.reference]?.reasons ?? []).map((x) => x.replace(/^\W*(?:are )?set out in part \d below\.?\s*(?:part \d:\s*)?(?:reasons?\(s\) for refusal:?)?\s*/i, "")),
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
    // Some registers leave out the day of many decisions. Those left would mislead, so no time is given.
    const told = mine.filter((r) => r.status === "approved" || r.status === "refused");
    if (told.filter((r) => r.days === null).length > told.length / 7) days.length = 0;
    const median = days.length ? days[Math.ceil(days.length / 2) - 1] : null;
    themes[t] = { received: mine.length, approved: count("approved"), refused: count("refused"), speedBase: days.length, median: median === null || median === Infinity ? null : median };
  }

  const newest = rows.filter((r) => r.decided || r.status === "refused").sort((a, b) => (b.decided ?? "").localeCompare(a.decided ?? "") || a.reference.localeCompare(b.reference));
  const tidy = (t: string) => t.replace(/\s+/g, " ").trim();
  const show = (r: (typeof rows)[number]): Shown => ({
    t: r.theme,
    d: cut(tidy(r.description ?? ""), 220),
    a: tidy(r.address ?? "") || undefined,
    ref: r.reference,
    on: r.decided ?? undefined,
    w: wardName(r.ward) || undefined,
    u: r.url ?? undefined,
  });
  const refusal = (r: (typeof rows)[number]): ShownRefusal => {
    const all = r.why.join(" ");
    return { ...show(r), k: reasonKinds(all), l: policiesIn(all).local, r: r.why.map((x) => cut(tidy(x), 700)) };
  };
  const refused = newest.filter((r) => r.status === "refused" && r.theme !== "trees");
  const about = (list: typeof refused): Tally => {
    const told = list.filter((r) => r.why.length).map((r) => r.why.join(" "));
    return { refused: list.length, read: told.length, kinds: tally(told.map(reasonKinds)), policies: tally(told.map((x) => policiesIn(x).local)) };
  };
  const fit = refused.filter((r) => r.why.length && !takenOff.has(r.reference));
  const seen: Partial<Record<PlanningTheme, number>> = {};
  return {
    read,
    total: rows.length,
    themes,
    homes: about(refused.filter((r) => HOMES.includes(r.theme))),
    others: about(refused.filter((r) => !HOMES.includes(r.theme))),
    homeRefusals: ["extension", "loft", "outbuilding"].flatMap((t) => fit.filter((r) => r.theme === t).slice(0, 4).map(refusal)),
    refusals: fit.filter((r) => !HOMES.includes(r.theme)).map(refusal),
    approvals: newest
      .filter((r) => r.status === "approved" && r.days !== null && APPROVED_SHOWN.includes(r.theme) && (r.description ?? "").length > 25 && !takenOff.has(r.reference))
      .filter((r) => (seen[r.theme] = (seen[r.theme] ?? 0) + 1) <= 4)
      .map((r) => ({ ...show(r), days: r.days! })),
  };
}
