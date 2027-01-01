/**
 * What the public planning guide (planning.edau.uk) is given about each council, worked out from the applications and
 * refusal reasons held. Records are shown as the councils publish them, addresses included (Owen, 23 December 2026).
 */
import { policiesIn, reasonKinds } from "../../pipeline/sources/decision-notice";
import { applicationCode, HOMES, planningTheme, type PlanningTheme } from "../../pipeline/lib/planning-themes";
import { planningStatus, type PlanningStatus } from "./planning-status";

/** The councils whose decisions and refusal reasons the guide reads. Cumberland is left out: its register covers part of its area. */
export const GUIDE_COUNCILS = ["anglesey", "ashford", "bracknell-forest", "bromley", "burnley", "epping-forest", "erewash", "folkestone-and-hythe", "haringey", "havant", "manchester", "reading", "rochdale", "salford", "wrexham"] as const;
export type GuideCouncil = (typeof GUIDE_COUNCILS)[number];
/** Applications received from this day on are held for every council in the guide. */
export const GUIDE_FROM = "2026-06-15";

/**
 * The other councils and national parks whose decisions the guide shows, by id, with the day last read. Their records
 * come from UK PlanIt, which holds outcomes and dates and never the reasons for a refusal. Kept in pipeline_state under
 * `planning-guide-more` by pipeline/lib/planning-ready.ts, so a council joins once its records pass `fitToShow`.
 */
export type GuideMore = Record<string, { read: string }>;

/** Days an application is given before it counts towards how long decisions take. */
const SETTLED = 91;
/** Days after which nearly every application should have an outcome. */
export const OLD = 140;

/** What is held of the applications a council received between GUIDE_FROM and OLD days before the last read. */
export type Older = {
  received: number;
  /** Decided, withdrawn or sent elsewhere. */
  outcome: number;
  /** Undecided, and lately looked at again: PlanIt's share when the council was read right through, of those undecided now. Null: not known. */
  checked: number | null;
  /** Decisions the council would make in as many days, going by its official yearly figure. Null: we hold none. */
  official: number | null;
};

/**
 * Whether records gathered by someone else are sound enough to show. Whole registers list more applications than the
 * official count of decisions (Anglesey, 0.93 times, was the lowest), and Cumberland's, which covers part of its area,
 * 0.37 times.
 *
 * PlanIt goes back to most councils for the outcome of each application, but seldom to some, and what it still calls
 * undecided there may have been decided long ago. Where we know how many of those it has lately looked at, that counts
 * most. On 27 December 2026 the older applications with neither an outcome nor a late look were at most 10 in 100 at 39
 * of the 43 councils we knew it for, but 27 at Bristol, 29 at Barnet and 56 at Bradford. The guide would have said that
 * half of Barnet's home extensions take over 13 weeks, beside an official 68% of decisions within the normal 8 or 13.
 *
 * Where we don't know, or they are fewer than ten (West Dunbartonshire, 8 of 36), the share with an outcome has to do:
 * on 23 December the registers we read ourselves had one for 65% to 100%, Highland 81%, Glasgow 50% and Edinburgh 4%.
 */
export function fitToShow(x: Older): "yes" | "too few" | "part missing" | "out of date" {
  if (x.received < 20) return "too few";
  if (x.official !== null && x.received < x.official * 0.9) return "part missing";
  const unseen = x.checked === null ? null : x.received - x.outcome - x.checked;
  if (unseen !== null && unseen <= x.received * 0.15) return "yes";
  return (unseen === null || unseen < 10) && x.outcome >= x.received * 0.6 ? "yes" : "out of date";
}

export type GuideApp = { reference: string; description: string | null; type: string | null; state: string | null; start: string | null; decided: string | null; decision: string | null; ward: string | null; address: string | null; url: string | null };
export type Reasons = Record<string, { reasons: string[] } | undefined>;

/** A decision as shown: type, description, address, reference, day decided, ward and the council's own page. */
export type Shown = { t: PlanningTheme; d: string; a?: string; ref: string; on?: string; w?: string; u?: string };
export type ShownRefusal = Shown & { k: string[]; l: string[]; r: string[] };
/**
 * Received, approved, refused, undecided, withdrawn, applications old enough to judge speed on, median days (null: over half undecided).
 * `gaps` where there are enough old ones, but the records leave out the outcome or the date of too many to judge by.
 */
type Counts = { received: number; approved: number; refused: number; waiting: number; withdrawn: number; speedBase: number; median: number | null; gaps?: boolean };
type Tally = { refused: number; read: number; kinds: [string, number][]; policies: [string, number][] };
export type CouncilGuide = {
  /** Day the register was last read. */
  read: string;
  total: number;
  /** False where the records come from UK PlanIt, which has no reasons for refusal. */
  why: boolean;
  /** By type. */
  themes: Partial<Record<PlanningTheme, Counts>>;
  /** Every change of use, shared houses among them. Null where there are none. */
  uses: Counts | null;
  homes: Tally;
  others: Tally;
  homeRefusals: ShownRefusal[];
  refusals: ShownRefusal[];
  approvals: (Shown & { days: number })[];
};

/** References of records taken off the guide because the person asked. They are still counted. */
const TAKEN_OFF = new Set<string>([]);

const DAY = 86_400_000;
const APPROVED_SHOWN: PlanningTheme[] = ["extension", "loft", "outbuilding", "new-homes", "change-of-use"];

const cut = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s\S*$/, "")}…`);
const tally = (lists: string[][]): [string, number][] => {
  const n = new Map<string, number>();
  for (const l of lists) for (const k of new Set(l)) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

/** "Hallam Fields (Historical)" and "Whitegate/Whitegate" as people would say them, and nothing for "Not Specified". */
export const wardName = (w: string | null): string => {
  const [a, b, ...more] = (w ?? "").replace(/\s*\(historical\)|^\s*not specified\s*$/i, "").replace(/ Ward$/, "").trim().split("/");
  return b !== undefined && !more.length && a.trim() === b.trim() ? a.trim() : [a, ...(b === undefined ? [] : [b]), ...more].join("/");
};

const FIRST = /^(?:PAN|POAN|PRE|PREAPP|ENQ|(?:EIA)?SC(?:R|RE|RN|REEN|RSCO|O|OP|OPE|P|N))$/i;

/**
 * What registers keep beside the applications and is asked before one is made: advice on a draft, the notice Scotland
 * wants before a large scheme (a "proposal of application notice"), and whether a scheme needs an environmental report.
 * Councils answer "Agreed", "Negative" or even "Approved", and none of that decides an application. In December 2026
 * Swansea's were 45 of the 169 approvals the guide showed for its projects.
 */
export const comesFirst = (a: Pick<GuideApp, "reference" | "description" | "type" | "decision">): boolean =>
  FIRST.test(applicationCode(a.reference)) ||
  /\bPA[NC]\b|pre-?application|proposal of application/i.test(a.decision ?? "") ||
  // An application itself can mention the advice, or the environmental question, that came before it.
  (a.type !== "Full" && /^\W*(?:pre[- ]?app(?:lication)?|proposal of application)\b|\b(?:screening|scoping)\W+(?:opinion|request|report|direction)\b/i.test(a.description ?? ""));

/**
 * Applications that somebody else decides, on which the council only gives its view: a neighbouring council's, which
 * Wigan numbers "NLA", and large energy schemes and overhead lines, which go to ministers under sections 36 and 37 of the
 * Electricity Act. On 28 December 2026 an outline for 310 homes in Bolton stood among Wigan's approvals, and a wind farm
 * at sea among Argyll and Bute's refusals. Sunderland's only new homes "approved" were a neighbour's too, on 31 December.
 */
export const decidedElsewhere = (a: Pick<GuideApp, "reference" | "description">): boolean =>
  applicationCode(a.reference) === "NLA" || /^\W*(?:consultation (?:by|for|from|on|under|with)\b|(?:section |s)3[67]\b)/i.test(a.description ?? "");

/**
 * England's permission in principle: a first request that settles only whether land can have homes on it, and how many. The Government
 * counts it apart from other new homes, and in the year to September 2026 councils refused 47% of these and 25% of schemes
 * of one to nine homes. Until December 2026 we counted both together: 17 of Cornwall's 21 refusals were these. The second
 * request, for the details, is told by its own words and stays with the new homes. Ask this of England's alone: in
 * Scotland the same words, and the same letters, mean an outline application.
 */
export const inPrinciple = (a: Pick<GuideApp, "reference" | "description">): boolean =>
  /^PIP$/i.test(applicationCode(a.reference)) ||
  /^(?!.*\btechnical details?\b)(?:\W*(?:(?:an?|proposed|planning) )*(?:application (?:for|seeking) )?(?:(?:proposed|planning) )*permission in principle\b|.*\(\W*permission in principle\W*\)\W*$)/i.test((a.description ?? "").replace(/\s+/g, " "));

/**
 * What became of an application. Registers, and PlanIt after them, file as permissions some answers that are not one:
 * comments on another body's application, advice, whether an environmental report is needed, a notice that prior approval
 * will be needed ("answered"), and a few refusals. An objection to another body's application is filed as a refusal.
 */
export function outcome(a: Pick<GuideApp, "state" | "decided" | "decision"> & { reference?: string; description?: string | null }): PlanningStatus | "answered" {
  const said = a.decision ?? "";
  // "Not lawful" was once read as an approval, and records saved then still say so. PlanIt calls two of Hounslow's refusals
  // permitted: "LAWFNOTGRANT", of a certificate, and this answer to a notice, which its return to the Government has as refused.
  if (/not lawful|lawfnotgrant/i.test(said) || said === "PRIOR APPROVAL DOES NOT COMPLY") return "refused";
  // Notice of a larger home extension gives its depth, height and eaves. Manchester answers "No Objection" when it may go
  // ahead and "Turn Away" when it may not.
  const larger = /\beaves\b/i.test(a.description ?? "");
  if (larger && /^turn away$/i.test(said)) return "refused";
  const status = planningStatus({ appState: a.state, decidedDate: a.decided, decision: said });
  // Dumfries and Galloway's own yes or no to a change in a permission (NMV) or an obligation (OBL) is "Raise No Objections" or an objection.
  const own = /^(?:NMV|OBL)$/i.test(applicationCode(a.reference ?? ""));
  if (status === "refused" && /\bobject/i.test(said) && !/refus/i.test(said) && !larger && !own) return "answered";
  if (status !== "approved") return status;
  // Enfield's go-ahead for a larger extension is "No Objection PA Not Required".
  if (/no objection/i.test(said) && (larger || own || /\bPA not required/i.test(said))) return "approved";
  if (/no (objection|observation)|\bobs\b|observations|\bcomment(s|ed)?\b|^response$|response (sent|issued|given)|\bnoted\b|\b(acknowledged|answered|replied)\b|advice|screening|\bscop(e|ing)\b|\bopinion\b|\beia\b|environmental|\bcall(ed)? in\b|\bcancelled\b/i.test(said)) return "answered";
  // Sheffield and Bristol say only that they have decided a request to agree details, not how, and North Yorkshire "Determined".
  if (/split|part.*refus|refus.*part|^condition application decided|^determined$/i.test(said)) return "decided";
  // East Riding of Yorkshire's "Required and Not Granted Prior Approval".
  if (/refus|\bnot (granted|approved|given)\b/i.test(said)) return "refused";
  // A notice that doesn't fit the rules for building without full permission: Birmingham's "Out of scope" and "Insufficient
  // information", and what East Riding of Yorkshire says does not comply. Their returns don't count these as refusals.
  if (/criteria not met|does not comply/i.test(said)) return "answered";
  // Birmingham writes "No prior approval required" where most councils write "Prior approval not required", and Cheshire
  // West and Chester "Prior Approval Requires Permission" where the work needs full permission.
  return /require[ds]\b/i.test(said) && !/not req|no prior approval|grant|given|approve\b|approved/i.test(said) ? "answered" : "approved";
}

/** `reasons` is null for a council read from UK PlanIt: its refusals are then shown without any. `england` is needed for `inPrinciple`. */
export function councilGuide(apps: GuideApp[], reasons: Reasons | null, read: string, takenOff: ReadonlySet<string> = TAKEN_OFF, england = false): CouncilGuide {
  // UK PlanIt lists a few applications twice, and may have gone back for the decision on one copy only.
  const once = new Map<string, GuideApp>();
  for (const a of apps) if (!comesFirst(a) && !decidedElsewhere(a) && (!once.has(a.reference) || (a.decided && !once.get(a.reference)!.decided))) once.set(a.reference, a);
  const rows = [...once.values()].map((a) => ({
    ...a,
    theme: england && inPrinciple(a) ? "in-principle" : planningTheme(a.description, a.reference, a.type, a.decision),
    status: outcome(a),
    days: a.start && a.decided && a.decided >= a.start ? Math.round((Date.parse(a.decided) - Date.parse(a.start)) / DAY) : null,
    // One of Erewash's layouts runs the pointer to its reasons into the first of them.
    why: (reasons?.[a.reference]?.reasons ?? []).map((x) => x.replace(/^\W*(?:are )?set out in part \d below\.?\s*(?:part \d:\s*)?(?:reasons?\(s\) for refusal:?)?\s*/i, "")),
  }));
  const oldEnough = new Date(Date.parse(read) - SETTLED * DAY).toISOString().slice(0, 10);

  const counts = (mine: typeof rows): Counts => {
    const count = (s: string) => mine.filter((r) => r.status === s).length;
    // Speed is judged only on applications received at least 91 days before the last read, undecided ones included.
    const old = mine.filter((r) => r.start && r.start <= oldEnough && !["withdrawn", "referred", "answered"].includes(r.status));
    const days = old
      .map((r) => (r.status === "waiting" ? Infinity : r.status === "unknown" ? NaN : (r.days ?? NaN)))
      .filter((d) => !Number.isNaN(d))
      .sort((a, b) => a - b);
    // Some registers leave out the day of many decisions, or whether there has been one. Those left would mislead, so no time is given.
    const told = mine.filter((r) => r.status === "approved" || r.status === "refused");
    const gaps = told.filter((r) => r.days === null).length > told.length / 7 || old.filter((r) => r.status === "unknown").length > old.length / 7;
    if (gaps) days.length = 0;
    const median = days.length ? days[Math.ceil(days.length / 2) - 1] : null;
    return { received: mine.length, approved: count("approved"), refused: count("refused"), waiting: count("waiting"), withdrawn: count("withdrawn"), speedBase: days.length, median: median === null || median === Infinity ? null : median, ...(gaps && old.length >= 10 && { gaps }) };
  };
  const themes: CouncilGuide["themes"] = {};
  for (const t of new Set(rows.map((r) => r.theme))) themes[t] = counts(rows.filter((r) => r.theme === t));
  const uses = rows.filter((r) => r.theme === "change-of-use" || r.theme === "shared-house");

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
  const fit = refused.filter((r) => (r.why.length || !reasons) && !takenOff.has(r.reference));
  const seen: Partial<Record<PlanningTheme, number>> = {};
  return {
    read,
    total: rows.length,
    why: !!reasons,
    themes,
    uses: uses.length ? counts(uses) : null,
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
