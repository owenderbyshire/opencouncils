/**
 * The planning guide's pages, as planning.edau.uk serves them: the front page, a page for each council and national
 * park, and the two files search engines read. All of it is made on the server from figures already held, so a search
 * engine sees what a reader sees. Only counts go into these pages. Single applications, with their addresses, are
 * fetched when a reader opens a council's figures, so they stay out of search results.
 */
import type { PlanningAppeals } from "../../pipeline/jobs/planning-appeals";
import type { NationFigures, PlanningFigures } from "../../pipeline/jobs/planning-figures";
import type { PlanningPlans } from "../../pipeline/jobs/planning-plans";
import type { AuthorityFigures, Pair } from "../../pipeline/sources/planning-figures";
import type { PlanningTheme } from "../../pipeline/lib/planning-themes";
import { formatDate, formatNumber } from "@/i18n/format";
import { GENERAL, GUIDANCE, POLICIES } from "@/planning-guide/guidance";
import { GUIDE_FROM, type CouncilGuide } from "./planning-guide";
import { bodyName, byGroup, NATION_NAMES, nearby, PARKS, theName, whereName, type GuidePlace, type NationKey } from "./planning-places";
import { councilPath, registerEntry, type Nation } from "./register";
import { SITE } from "./site";

export const GUIDE_URL = "https://planning.edau.uk";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (url: string, text: string) => (/^(https?:|\/|#|mailto:)/.test(url) ? `<a href="${esc(url)}">${text}</a>` : text);
const n = (x: number) => formatNumber("en", x);
const day = (iso: string) => formatDate("en", iso);
const month = (iso: string) => formatDate("en", iso, "month");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (x: string[]) => (x.length < 2 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x.at(-1)}`);
const sum = (x: Pair) => x[0] + x[1];
/** Never says "100%" or "0%" where there is an exception. */
const share = (part: number, all: number) => {
  const r = Math.round((part / all) * 100);
  return r === 100 && part < all ? "over 99%" : r === 0 && part > 0 ? "under 1%" : `${r}%`;
};
const approved = (x: Pair) => share(x[0], sum(x));

/** Fills a page's {{slots}}. A slot with nothing to put in it, or nowhere to go, is a mistake in the page. */
export function fill(page: string, slots: Record<string, string>): string {
  const used = new Set<string>();
  const out = page.replace(/\{\{([a-z]+)\}\}/g, (_, k: string) => {
    if (slots[k] === undefined) throw new Error(`Nothing to put in {{${k}}}`);
    used.add(k);
    return slots[k];
  });
  const left = Object.keys(slots).filter((k) => !used.has(k));
  if (left.length) throw new Error(`The page has no place for ${left.join(", ")}`);
  return out;
}

/** JSON inside a script: "<" is escaped so no council's text can end it. */
const json = (x: unknown) => JSON.stringify(x).replace(/</g, "\\u003c");

function head({ title, description, path, css, data, indexed = true }: { title: string; description: string; path: string; css: string; data?: unknown; indexed?: boolean }): string {
  const url = `${GUIDE_URL}${path}`;
  return [
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    ...(indexed ? [`<link rel="canonical" href="${url}">`] : ['<meta name="robots" content="noindex">']),
    '<link rel="icon" href="/planning-guide/icon.svg" type="image/svg+xml">',
    `<meta property="og:type" content="website"><meta property="og:site_name" content="Planning guide"><meta property="og:locale" content="en_GB">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${GUIDE_URL}/planning-guide/share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Planning guide: what gets planning permission near you, and what gets turned down">`,
    '<meta name="twitter:card" content="summary_large_image">',
    ...(data ? [`<script type="application/ld+json">${json(data)}</script>`] : []),
    `<style>\n${css}</style>`,
  ].join("\n");
}

/** What a place's page shows, as the page itself puts it and as the council's page on OpenCouncils does. */
const shows = (place: GuidePlace, total: Pair | null, decisions: boolean) =>
  list([
    total ? "what gets approved" : "what has been approved and refused since June 2026",
    ...(place.nation === "england" || decisions ? ["how long it takes"] : []),
    ...(decisions && place.reasons ? ["why applications are refused"] : []),
    ...(place.nation === "england" ? ["what it costs", "what to do first"] : []),
  ]);

/** What a council's own page on OpenCouncils says of its planning. */
export type CouncilPlanning = {
  /** Its page in the guide, and what that shows. */
  url: string;
  where: string;
  shows: string;
  /** Its decisions in the official year, beside its nation's. Null where no official figures are held. */
  year: { to: string; approved: number; refused: number; share: string; nation: Nation; nationShare: string; page: string; source: string } | null;
};

export function councilPlanning(place: GuidePlace, figures: PlanningFigures): CouncilPlanning {
  const f = place.nation === "scotland" ? undefined : figures[place.nation];
  const all = f?.authorities.find((x) => x.id === place.id)?.all;
  const total = all && sum(all) > 0 ? all : null;
  return {
    url: `${GUIDE_URL}/${place.id}`,
    where: whereName(place.name),
    shows: shows(place, total, place.decisions),
    year:
      f && total
        ? { to: f.to, approved: total[0], refused: total[1], share: approved(total), nation: NATION_NAMES[place.nation], nationShare: approved(f.total.all), page: f.page, source: FIGURES_FROM[place.nation as Exclude<NationKey, "scotland">] }
        : null,
  };
}

type Slice = [count: number, colour: string, label: string];
const YES = "--yes";
const NO = "--no";
const bar = (slices: Slice[]) => `<div class="bar" aria-hidden="true">${slices.filter((s) => s[0]).map((s) => `<i style="flex:${s[0]} 1 0;background:var(${s[1]})"></i>`).join("")}</div>`;
const key = (slices: Slice[], said: (x: number) => string = n) => `<ul class="key">${slices.map((s) => `<li style="--c:var(${s[1]})">${s[2]}: ${said(s[0])}</li>`).join("")}</ul>`;
const outcomes = (x: Pair): Slice[] => [[x[0], YES, "Approved"], [x[1], NO, "Refused"]];
const line = (label: string, width: number, value: string) => `<div class="hb"><span>${label}</span><i style="width:${width.toFixed(1)}%"></i><b>${value}</b></div>`;

/** Bands of the page, white and grey by turns. The page's header is white, so the first is grey. */
const bands = (sections: string[], first = 0) => sections.map((s, i) => `<section class="band${(i + first) % 2 ? "" : " wash"}">${s}</section>`).join("\n");
const two = (...cols: string[]) => (cols.length > 1 ? `<div class="two">${cols.map((c) => `<div>${c}</div>`).join("")}</div>` : `<div class="one"><div>${cols[0]}</div></div>`);
const note = (html: string) => `<p class="note"><span>${html}</span></p>`;

/** What a refusal can be about, as the guide names it. */
export const REASONS: Record<string, string> = {
  character: "Look and size",
  neighbours: "Effect on neighbours",
  greenBelt: "Green Belt",
  heritage: "Historic buildings and areas",
  information: "Not enough information",
  nature: "Trees and wildlife",
  traffic: "Parking and roads",
  water: "Flooding and drainage",
  living: "Living space and gardens",
  location: "Wrong place to build",
  rules: "Outside the permitted development rules",
  change: "Too big a change to an approval",
  contributions: "No legal agreement or affordable homes",
};
type Tally = Pick<CouncilGuide["homes"], "refused" | "read" | "kinds">;
const reasonLines = (x: Tally) => x.kinds.slice(0, 6).map(([k, v]) => line(REASONS[k] ?? k, (v / x.read) * 100, n(v))).join("");
const SORTED = "We sort reasons by the words the council used, so a few will be in the wrong group. A refusal can give more than one.";

/** The page the official figures of each nation are on, and the words for it. */
const FIGURES_FROM: Record<Exclude<NationKey, "scotland">, string> = {
  england: "the Government’s planning statistics",
  wales: "the Welsh Government’s survey",
  ni: "the Department for Infrastructure’s data",
};
const span = (f: { from: string; to: string }) => `${day(f.from)} to ${day(f.to)}`;
const LIMIT = "The normal limit is 8 weeks, or 13 for large schemes.";
const timing = (t: [number, number, number]): Slice[] => [[t[0], YES, "Within the normal limit"], [t[1], "--yes2", "Within a longer deadline agreed with the applicant"], [t[2], NO, "Late"]];

const options = (places: GuidePlace[]) => {
  const option = (p: GuidePlace) => `<option value="${p.id}">${esc(p.name)}</option>`;
  const nations = (["england", "scotland", "wales", "ni"] as NationKey[]).map((k) => [NATION_NAMES[k], places.filter((p) => p.nation === k && !p.reasons)] as const);
  return [["Decisions and refusal reasons", places.filter((p) => p.reasons)] as const, ...nations].map(([label, l]) => (l.length ? `<optgroup label="${label}">${l.map(option).join("")}</optgroup>` : "")).join("");
};

export type FrontFacts = { figures: PlanningFigures; appeals: PlanningAppeals | null; reasons: { homes: Tally; others: Tally }[] };

/** The front page: national figures, why councils refuse, and a link to every council's own page. */
export function frontPage(page: string, css: string, facts: FrontFacts, places: GuidePlace[]): string {
  const england = facts.figures.england!;
  const { total } = england;
  const t = total.time!;
  const all = t[0] + t[1] + t[2];
  const reading = places.filter((p) => p.reasons);
  const official = places.filter((p) => p.official).length;

  const forEngland =
    "<h2>How it goes across England</h2>" +
    two(
      `<p class="big">${approved(total.all)}</p><p>of decisions were approvals: ${n(total.all[0])} out of ${n(sum(total.all))}.</p>${bar(outcomes(total.all))}${key(outcomes(total.all))}<p class="note">Decisions from ${span(england)}. ${LIMIT} From the ${link(england.page, "Government’s planning statistics")}. They leave out applications that were withdrawn.</p>`,
      `<h3>Share approved, by type</h3>${([["Home extensions and alterations", total.hh], ["Ten homes or more", total.mj], ["Changes of use", total.cu!], ["One to nine homes", total.nh]] as [string, Pair][]).map(([w, x]) => line(w, (x[0] / sum(x)) * 100, approved(x))).join("")}<h3 class="next">Were they on time?</h3>${bar(timing(t))}${key(timing(t), (x) => share(x, all))}`,
    );

  const nation = (k: "wales" | "ni", f: NationFigures) =>
    `<h3>${NATION_NAMES[k]}</h3><p>${approved(f.total.all)} of decisions were approvals: ${n(f.total.all[0])} out of ${n(sum(f.total.all))}. For home extensions and alterations it was ${approved(f.total.hh)}.</p><p class="note">Decisions from ${span(f)}. ${link(f.page, k === "wales" ? "Welsh Government survey" : "Department for Infrastructure data")}.${f.gaps.length ? ` ${esc(list(f.gaps.map((g) => g.replace(/ (CC|CBC|NPA)$/, ""))))} ${f.gaps.length > 1 ? "are" : "is"} missing from the survey.` : ""}</p>`;
  const others = (["wales", "ni"] as const).flatMap((k) => (facts.figures[k] ? [nation(k, facts.figures[k]!)] : []));
  const scots = places.filter((p) => p.nation === "scotland");
  const scottish = `We don’t hold Scotland’s official figures.${scots.length ? ` We do have recent decisions for ${scots.length < 6 ? list(scots.map((p) => link(`/${p.id}`, esc(p.name)))) : `${scots.length} Scottish councils`}.` : ""}`;
  const forNations = others.length ? `<h2>Wales and Northern Ireland</h2>${two(...others)}${note(`Each nation counts its applications in its own way and over its own year, so these figures can’t be set against each other or against England’s. ${scottish}`)}` : "";

  const add = (k: "homes" | "others"): Tally => {
    const kinds = new Map<string, number>();
    for (const x of facts.reasons) for (const [reason, v] of x[k].kinds) kinds.set(reason, (kinds.get(reason) ?? 0) + v);
    const over = (f: "refused" | "read") => facts.reasons.reduce((s, x) => s + x[k][f], 0);
    return { refused: over("refused"), read: over("read"), kinds: [...kinds].sort((x, y) => y[1] - x[1]) };
  };
  const [homes, rest] = [add("homes"), add("others")];
  const ap = facts.appeals;
  const forReasons = reading.length
    ? `<h2>Why councils say no</h2><p><span>We read the decision notices of ${reading.length} councils, for applications received since ${day(GUIDE_FROM)}. They refused ${n(homes.refused)} home projects, and we could read the reasons for ${n(homes.read)}. They refused ${n(rest.refused)} other applications, leaving out tree work, and we could read ${n(rest.read)}.</span></p>${two(`<h3>Home projects</h3>${reasonLines(homes)}`, `<h3>Everything else</h3>${reasonLines(rest)}`)}${note(SORTED)}` +
      (ap
        ? `<h3 class="next">What happens on appeal</h3><p><span>If the council refuses, you can ask a planning inspector to look again. In England inspectors allowed ${approved(ap.england.homes)} of the ${n(sum(ap.england.homes))} appeals about home projects decided from ${span(ap)}, and ${approved(ap.england.others)} of the ${n(sum(ap.england.others))} about other planning applications. Split decisions are left out. These are ${link(ap.page, "the Planning Inspectorate’s records")}.</span></p>`
        : "")
    : "";

  const groups = byGroup(places)
    .map(([g, l]) => `<details><summary>${g} (${l.length})</summary><ul class="cols">${l.map((p) => `<li>${link(`/${p.id}`, esc(p.name))}</li>`).join("")}</ul></details>`)
    .join("");
  const forPlaces = `<h2 id="all">Every council and national park</h2><p><span>Each has a page of its own, with what it approves and how long it takes. They are listed by name, never ranked.</span></p>${groups}`;

  const title = "What gets planning permission near you, and what gets refused";
  const description = `See what your council approves and refuses, how long it takes and why it says no. Official planning figures for ${official} councils and national parks, with fees and steps for England.`;
  return fill(page, {
    head: head({
      title,
      description,
      path: "/",
      css,
      data: { "@context": "https://schema.org", "@type": "WebSite", name: "Planning guide", url: `${GUIDE_URL}/`, publisher: { "@type": "Organization", name: SITE.publisher.tradingName, legalName: SITE.publisher.legalName, url: SITE.publisher.url } },
    }),
    options: options(places),
    reading: n(reading.length),
    coverage: `We hold official figures for ${official} councils and national parks in England, Wales and Northern Ireland, and recent decisions for ${places.filter((p) => p.decisions).length}. For ${reading.length} of those, ${list(reading.map((p) => esc(p.name)))}, we also read the reasons for refusal.`,
    sections: bands([forEngland, forNations, forReasons, forPlaces].filter(Boolean)),
    contact: SITE.contactEmail,
  });
}

/** What the guide holds about one place. */
export type PlaceFacts = {
  /** Its nation's figures, and its own where they are published. */
  figures: (Pick<NationFigures, "from" | "to" | "page" | "total"> & { own: AuthorityFigures | null }) | null;
  appeals: (Pick<PlanningAppeals, "from" | "to" | "page" | "england"> & { own: PlanningAppeals["councils"][string] | null }) | null;
  plans: (Pick<PlanningPlans, "page" | "readAt"> & { own: PlanningPlans["councils"][string] | null }) | null;
  decisions: CouncilGuide | null;
};

/** The types of application each nation counts, as the guide words them. */
const KINDS: Record<Exclude<NationKey, "scotland">, [keyof AuthorityFigures & ("hh" | "nh" | "mj" | "cu"), string][]> = {
  england: [["hh", "Home extensions and alterations"], ["nh", "One to nine homes"], ["mj", "Ten homes or more"], ["cu", "Changes of use"]],
  wales: [["hh", "Home extensions and alterations"], ["nh", "One to nine homes"], ["mj", "Ten homes or more"]],
  ni: [["hh", "Home extensions and alterations"], ["nh", "New homes, leaving out major schemes"], ["mj", "Major housing schemes"], ["cu", "Changes of use"]],
};

/** The projects the guide opens, with the address of each inside a council's page. */
const PROJECTS: [PlanningTheme, string, string][] = [
  ["extension", "Home extensions", "home/extension"],
  ["loft", "Lofts and dormers", "home/loft"],
  ["outbuilding", "Garden buildings", "home/outbuilding"],
  ["new-homes", "New homes", "devel/new-homes"],
  ["change-of-use", "Changes of use", "devel/change-of-use"],
];

/** The plan in force and the one on the way: typed in where we have read the council's pages, else the Government's list. */
export function planHtml(place: GuidePlace, plans: PlaceFacts["plans"]): string {
  const typed = GUIDANCE[place.id]?.plan;
  if (typed) return typed;
  const x = plans?.own;
  if (!plans || !x) return `<p>Look on the council’s website for the plan in force, and for any new plan on the way.</p>`;
  type Plan = (typeof x.adopted)[number];
  const name = (q: Plan) => (q.url ? link(q.url, esc(q.name)) : esc(q.name));
  const until = (q: Plan) => (q.until ? `, covering the years to ${q.until}` : "");
  const older = x.adopted.length - 3;
  return [
    x.adopted.length ? `<p><strong>In force:</strong></p><ul class="plain">${x.adopted.slice(0, 3).map((q) => `<li>${name(q)}, adopted on ${day(q.adopted!)}${until(q)}</li>`).join("")}</ul>` : "<p>The Government’s list names no plan in force for this area. Some councils share one with their neighbours, so ask the council which applies.</p>",
    older > 0 ? `<p>The list has ${older} more, ${older === 1 ? "which is" : "all"} older.</p>` : "",
    x.coming ? `<p><strong>On the way:</strong> ${name(x.coming)}${until(x.coming)}.</p>` : "",
    `<p>This comes from ${link(plans.page, "the Government’s list of local plans")}, read on ${day(plans.readAt.slice(0, 10))}. The list is still being filled in, so check the council’s website for anything newer.</p>`,
  ].join("");
}

const FEE_TABLE = "https://assets.publishing.service.gov.uk/media/6af1a985bdaa07fdf9470e18/Planning_fees_national_increases_from_8_December_2026.pdf";

/** Where each nation explains its own rules. The permission check, fees and steps in the guide are England's. */
const ELSEWHERE: Record<Exclude<NationKey, "england">, string> = {
  wales: `The Welsh Government explains ${link("https://gov.wales/planning-permission-extensions", "when an extension needs permission")} and ${link("https://gov.wales/planning-permission-common-projects", "other common projects")}.`,
  scotland: `The Scottish Government’s advice site explains ${link("https://www.mygov.scot/add-extension-house", "when an extension needs permission")} and ${link("https://www.mygov.scot/planning-permission/how-to-apply", "how to apply")}.`,
  ni: `The Northern Ireland government website explains ${link("https://www.nidirect.gov.uk/articles/planning-permission-when-to-apply", "when you need permission")}.`,
};

/** Where the recent decisions come from. */
const registerOf = (d: CouncilGuide) => (d.why ? "the council’s own register" : `${link("https://www.planit.org.uk", "UK PlanIt")}, which collects them from councils’ registers`);

/** One council's or park's page. */
export function placePage(page: string, css: string, place: GuidePlace, facts: PlaceFacts, places: GuidePlace[]): string {
  const { figures: f, appeals: ap, decisions: d } = facts;
  const england = place.nation === "england";
  const [the, where] = [esc(theName(place.name)), esc(whereName(place.name))];
  const own = f?.own ?? null;
  const total = own && sum(own.all) > 0 ? own.all : null;

  const said = !total ? "" : `approved ${total[1] === 0 ? "all" : total[0] === 0 ? "none" : approved(total)} of ${total[1] === 0 || total[0] === 0 ? "them" : ""}`.trim();
  const decided = total && f ? `${capital(the)} decided ${n(sum(total))} planning ${sum(total) === 1 ? "application" : "applications"} in the year to ${month(f.to)} and ${said}${/them$/.test(said) ? "" : " them"}.` : "";
  const see = shows(place, total, !!d);
  const told = !!d && place.reasons;
  const lead = `${decided ? `${decided} ` : ""}See ${see}${where && !decided ? ` ${where}` : ""}, before you pay for drawings or buy a site.`;

  const forApproval = () => {
    if (!f || !own || !total) return "";
    const kinds = KINDS[place.nation as Exclude<NationKey, "scotland">].filter(([k]) => own[k]);
    const row = (label: string, x: Pair, nation: Pair) => `<tr><th scope="row">${label}</th>${sum(x) ? `<td>${n(x[0])} of ${n(sum(x))}</td><td>${approved(x)}</td>` : '<td colspan="2">None decided</td>'}<td>${approved(nation)}</td></tr>`;
    const few = kinds.some(([k]) => sum(own[k]!) > 0 && sum(own[k]!) < 30);
    return (
      `<h2>What gets approved ${where}</h2>` +
      two(
        `<p class="big">${approved(total)}</p><p>of decisions were approvals: ${n(total[0])} out of ${n(sum(total))}. Across ${NATION_NAMES[place.nation]} it was ${approved(f.total.all)}.</p>${bar(outcomes(total))}${key(outcomes(total))}`,
        `<table><thead><tr><th scope="col">Type of application</th><th scope="col">Approved</th><th scope="col">Share</th><th scope="col">Across ${NATION_NAMES[place.nation]}</th></tr></thead><tbody>${kinds.map(([k, label]) => row(label, own[k]!, f.total[k]!)).join("")}</tbody></table>`,
      ) +
      note(`Decisions from ${span(f)}, from ${link(f.page, FIGURES_FROM[place.nation as Exclude<NationKey, "scotland">])}. They leave out applications that were withdrawn.${few ? " Where there are fewer than 30 decisions, one or two can change the share a lot." : ""}`)
    );
  };

  const forTime = () => {
    const t = own?.time;
    const all = t ? t[0] + t[1] + t[2] : 0;
    const official = t && all ? `<h2>How long decisions take</h2><p>Whether the ${n(all)} decisions ${where} in the year came on time. ${LIMIT}</p>${bar(timing(t))}${key(timing(t), (x) => share(x, all))}` : "";
    if (!d) return official ? two(official, `<h3>Be ready for a longer wait</h3><p>Councils often ask for more time. ${capital(the)} agreed a longer deadline for ${share(t![1], all)} of the applications it decided. Across England it was ${share(f!.total.time![1], f!.total.time!.reduce((s, x) => s + x, 0))}.</p><p>We have not read ${the}’s decisions one by one, so we can’t give a typical time in days.</p>`) : "";
    const counts = (k: PlanningTheme) => (k === "change-of-use" ? d.uses : d.themes[k]);
    const time = (c: ReturnType<typeof counts>) => (!c || c.speedBase < 10 ? "Too few to say" : c.median === null ? "Over 13 weeks" : `${c.median} days`);
    const table = `<h2>Decided since June 2026</h2><table><thead><tr><th scope="col">Project</th><th scope="col">Approved</th><th scope="col">Refused</th><th scope="col">Half decided within</th></tr></thead><tbody>${PROJECTS.map(([k, label, at]) => `<tr><th scope="row">${link(`#${at}`, label)}</th><td>${n(counts(k)?.approved ?? 0)}</td><td>${n(counts(k)?.refused ?? 0)}</td><td>${time(counts(k))}</td></tr>`).join("")}</tbody></table><p class="note">Applications received from ${day(GUIDE_FROM)}, from ${registerOf(d)}, last read on ${day(d.read)}. We sort them by the words in their description, so a few will be in the wrong group.${place.nation === "scotland" ? " Refusals often take longer than approvals, so more may follow." : ""}</p>`;
    return official ? two(official, table) : two(table);
  };

  const forReasons = () => {
    if (!d?.why) return "";
    if (!told) {
      const refused = d.homes.refused + d.others.refused;
      return refused ? `<h2>Why applications are refused ${where}</h2><p><span>${capital(the)} has refused ${n(refused)} of the applications it received since ${day(GUIDE_FROM)}, leaving out tree work. We could not find the decision notices on its register, so we can’t say why.</span></p>` : "";
    }
    const tell = (x: Tally, what: string) =>
      x.refused === 0 ? `<p>None refused so far.</p>` : `<p>${n(x.refused)} ${what} refused. ${x.read === 0 ? "We could not find the decision notices, so we can’t say why." : `We could read the reasons for ${x.read === x.refused ? (x.refused === 1 ? "it" : "all of them") : n(x.read)}.`}</p>${reasonLines(x)}`;
    return (
      `<h2>Why applications are refused ${where}</h2><p><span>From the council’s own decision notices, for applications received since ${day(GUIDE_FROM)}.</span></p>` +
      two(`<h3>Home projects</h3>${tell(d.homes, d.homes.refused === 1 ? "home project was" : "home projects were")}`, `<h3>Everything else</h3>${tell(d.others, d.others.refused === 1 ? "other application was" : "other applications were")}`) +
      note(`${SORTED} Tree work is left out.`)
    );
  };

  const guidance = england ? (GUIDANCE[place.id] ?? GENERAL) : null;
  const forStart = () =>
    guidance
      ? `<h2>Before you apply</h2>${two(
          `<h3>Do you need permission?</h3><p>Many small home projects are allowed without an application.${place.group === PARKS ? ` The limits are tighter ${place.name === "The Broads" ? where : "in a national park"}.` : ""} ${link("#check", "Check yours")}.</p><h3 class="next">What it costs</h3><p>The national fee is £575 for changes to one house, and £752 for each home on schemes of one to nine. It is £818 for each home up to 49, then £236 for each one after that. ${link(FEE_TABLE, "Fees from 8 December 2026")}.</p>`,
          `<h3>Ask the council first</h3><p>${guidance.advice.home} ${link(guidance.advice.url, guidance.advice.link)}.</p><p>${guidance.advice.small === guidance.advice.home ? "" : `${guidance.advice.small} `}The advice does not bind the council.</p>`,
        )}`
      : `<h2>Before you apply</h2><p><span>${NATION_NAMES[place.nation]} has its own planning rules. ${ELSEWHERE[place.nation as Exclude<NationKey, "england">]} Ask the council before you pay for drawings.</span></p>`;

  const forPlan = () => {
    if (!england) return "";
    const said = (x: Pair, what: string) =>
      sum(x) === 0 ? `no appeals about ${what} were decided` : sum(x) === 1 ? `the one appeal about ${what} was ${x[0] ? "allowed" : "dismissed"}` : `${n(x[0])} of ${n(sum(x))} appeals about ${what} were allowed`;
    const appeals = ap
      ? `<h2>If you appeal a refusal</h2><p>A planning inspector can overturn the council’s decision. ${ap.own ? `${capital(where)}, ${said(ap.own.homes, "home projects")}, and ${said(ap.own.others, "other planning applications")}` : `We found no decided appeals ${where}`} in the year. Across England inspectors allowed ${approved(ap.england.homes)} and ${approved(ap.england.others)}.</p><p class="note">Appeals decided from ${span(ap)}, from ${link(ap.page, "the Planning Inspectorate’s records")}. Split decisions are left out. Only some people who are refused appeal, so this is not the chance that yours would succeed.</p>`
      : "";
    const plan = `<h2>${capital(the)}’s local plan</h2><p>A local plan says where building can go and what it should be like. Decisions start from it.</p><div id="plan">${planHtml(place, facts.plans)}</div>`;
    return appeals ? two(plan, appeals) : two(plan);
  };

  const council = registerEntry(place.id);
  const near = nearby(place, places);
  const forNear = `<h2>${near.length ? "Nearby councils and national parks" : "Other councils and national parks"}</h2>${near.length ? `<ul class="cols">${near.map((p) => `<li>${link(`/${p.id}`, esc(p.name))}</li>`).join("")}</ul>` : ""}<p>${link("/#all", "See every council and national park")}.${council ? ` ${link(`${SITE.url}${councilPath(place.id)}`, "OpenCouncils")} shows who runs the council and what it is deciding.` : ""}</p>`;

  const bullets = (x: (string | false)[]) => `<ul>${x.filter(Boolean).map((t) => `<li>${t}</li>`).join("")}</ul>`;
  const start =
    `<div><h2>My own home</h2>${bullets(["See how often home projects are approved", told && "Read why others were refused", !!d && !told && "See recent decisions, with a link to each record", england && "Check if you need permission at all", england && "Follow each step, with the current fee"])}<a class="more go" href="#home">Start with my home</a></div>` +
    `<div><h2>A development</h2>${bullets(["See approval rates for new homes and changes of use", told && "Search refusals by reason and by policy", !!d?.refusals.length && !told && "Search the refusals", england && "Work out the application fee", england && "See the local plan and what is replacing it"])}<a class="more go" href="#devel">Start with a development</a></div>`;

  const title = `Planning permission ${whereName(place.name)}: ${!total ? "recent decisions and how long they take" : england || d ? "approval rates and decision times" : "approval rates"}`;
  const description = `${decided ? `${capital(theName(place.name))} ${said} ${/them$/.test(said) ? "its" : ""} planning applications in the year to ${month(f!.to)}.`.replace(/of them\s+its/, "of its").replace(/ {2,}/g, " ") : ""} See ${see}.`.trim();

  const html = fill(page, {
    head: head({
      title,
      description,
      path: `/${place.id}`,
      css,
      data: { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Planning guide", item: `${GUIDE_URL}/` }, { "@type": "ListItem", position: 2, name: place.name, item: `${GUIDE_URL}/${place.id}` }] },
    }),
    id: place.id,
    name: esc(place.name),
    where,
    lead,
    start,
    sections: bands([forApproval(), forTime(), forReasons(), forStart(), forPlan(), forNear].filter(Boolean)),
    options: options(places),
    sources: sources(place, facts),
    contact: SITE.contactEmail,
    data: json({
      id: place.id,
      name: place.name,
      the: theName(place.name),
      where: whereName(place.name),
      nation: place.nation,
      park: place.group === PARKS,
      figures: f,
      appeals: england ? ap : null,
      guidance: guidance && { ...guidance, plan: undefined },
      policies: POLICIES[place.id] ?? null,
      reasons: REASONS,
      reading: places.filter((p) => p.reasons).length,
      held: place.decisions,
    }),
  });
  const body = bodyName(place);
  return body ? html.replace(/\b([Tt]he|[Tt]his) council\b/g, `$1 ${body}`) : html;
}

function sources(place: GuidePlace, { figures: f, appeals, plans }: PlaceFacts): string {
  const from: Record<string, string> = { england: "Government planning application statistics", wales: "Welsh Government development management survey", ni: "Northern Ireland planning statistics" };
  const items = [
    f && link(f.page, `${from[place.nation]}, year to ${month(f.to)}`),
    ...(place.nation === "england"
      ? [
          appeals && link(appeals.page, "Planning Inspectorate appeals records"),
          plans && link(plans.page, "Government list of local plans"),
          link("https://www.gov.uk/guidance/determining-a-planning-application", "Government guidance on decision times"),
          link(FEE_TABLE, "Planning fees from 8 December 2026"),
          link("https://www.legislation.gov.uk/uksi/2026/854", "Who decides applications, in force 31 October 2026"),
        ]
      : []),
    place.register && `The council’s public planning register${place.reasons ? ", and the decision notices on it" : ", for recent decisions"}`,
    place.decisions && !place.register && `${link("https://www.planit.org.uk", "UK PlanIt")}, for recent decisions`,
    GUIDANCE[place.id] && "The council’s own planning pages, linked where we use them",
  ];
  return items.filter(Boolean).map((x) => `<li>${x}</li>`).join("");
}

/** Said where there is no page. */
export function missingPage(css: string): string {
  return `<!DOCTYPE html>\n<html lang="en-GB"><head>${head({ title: "Page not found: planning guide", description: "There is no page at this address in the planning guide.", path: "/", css, indexed: false })}</head><body><main class="band"><h1>We can’t find that page</h1><p>The address may have a mistake in it, or we may not hold figures for that council yet.</p><p>${link("/", "Choose your council from the planning guide’s front page")}.</p></main></body></html>`;
}

/** Search engines may read every page. The data the pages fetch holds single applications with their addresses, so it is closed. */
export const ROBOTS = `User-agent: *\nAllow: /\nAllow: /planning-guide/*.\nDisallow: /planning-guide/\n\nSitemap: ${GUIDE_URL}/sitemap.xml\n`;

/** Every page, with the day what it shows was last read. */
export function sitemap(places: GuidePlace[]): string {
  const newest = places.map((p) => p.read).sort().at(-1);
  const url = (path: string, read?: string) => `  <url><loc>${GUIDE_URL}${path}</loc>${read ? `<lastmod>${read}</lastmod>` : ""}</url>`;
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', url("/", newest), ...places.map((p) => url(`/${p.id}`, p.read)), "</urlset>", ""].join("\n");
}
