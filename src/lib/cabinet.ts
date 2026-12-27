/**
 * Who holds what at a council: the leader, deputy leaders and Cabinet members
 * with their portfolios, worked out from the council's own records.
 *
 * Three records are read, all the council's own:
 * - who sits on its Cabinet (its committee membership);
 * - each councillor's "key posts", a line of text the council keeps on its
 *   list of councillors ("Deputy Leader & Cabinet Member for Education");
 * - its executive posts pages, where it lists each post and who holds it.
 *
 * Nothing here guesses. A councillor is listed only if the council's
 * membership puts them on the Cabinet. A portfolio is shown only in the
 * council's own words, and only when one of those records gives it. The
 * leader is named only when exactly one Cabinet member's wording says so, or
 * when the wording says the post is shared ("Co-Leader"). Where the council
 * has a directly elected mayor, the mayor leads it.
 *
 * The pipeline and the website both use this file, so it imports nothing that only one of them has.
 */
import { withoutOwnName, type OwnName } from "./own-name";

/* -------------------------------------------------------------------------- */
/* The council's wording                                                       */
/* -------------------------------------------------------------------------- */

/** What can stand before or after a role inside a longer line: "Leader / Cabinet Member", "(Leader)", "X and Deputy Leader", "Leader | Cabinet Member". */
const BEFORE = String.raw`(?:^|[\/\\,;.&(|–—-]|\band|\bwith)\s*`;
const AFTER = String.raw`\s*(?=$|[\/\\,;&)|–—-]|and\b|with\b|cabinet\b|executive\b)`;
/** "of the Council", "of Council", "of the County Council", "of Powys County Council": never a group, party or the opposition. */
const OF_COUNCIL = String.raw`(?:\s+of\s+(?:the\s+)?(?:(?!group\b|opposition\b|party\b|alliance\b|on\b|in\b|at\b|within\b)[\p{L}'’-]+\s+){0,4}council\b)?`;
/** What a council can put in front of the post: "Joint Leader", "Co-Leader", "Executive Leader", "Acting Leader", "Statutory Deputy Leader", "Council Leader". */
const KIND_OF = String.raw`(?:(?:co|joint|executive|council|acting|interim|statutory|non-statutory)[\s-]+)*`;
/** A portfolio set off by a colon or brackets: "Leader: Thriving City", "Leader of the Council (Regeneration)". */
const ENDS = String.raw`(?:${AFTER}|\s*[:(])`;

const LEADER = new RegExp(`${BEFORE}(?:the\\s+)?${KIND_OF}leader${OF_COUNCIL}${ENDS}`, "iu");
/** A deputy's portfolio can follow with no mark at all: "Deputy Leader Place and Growth". */
const DEPUTY = new RegExp(`${BEFORE}(?:the\\s+)?${KIND_OF}deput[ye]\\s+${KIND_OF}leader(?:${OF_COUNCIL}${ENDS}|\\s+(?!(?:of|for|to|on|in)\\b)(?=\\p{L}))`, "iu");
/** "Co-Leader of the Council", "Joint Leader": the post is shared. */
const SHARED = /\b(?:co|joint)[\s-]+leader\b/iu;
/** "Arweinydd y Cyngor", "Dirprwy Arweinydd": the same in Welsh. */
const LEADER_CY = new RegExp(`${BEFORE}arweinydd(?:\\s+y\\s+cyngor)?${AFTER}`, "iu");
const DEPUTY_CY = new RegExp(`${BEFORE}dirprwy\\s+arweinydd(?:\\s+y\\s+cyngor)?${AFTER}`, "iu");

/**
 * A Cabinet or executive seat: "Cabinet Member for…", "Executive Member…", "Portfolio Holder…", "Lead Member for…" (Kensington
 * and Chelsea, Slough), "Lead Councillor for…" (Guildford), "Executive Councillor for…" (High Peak), "Cabinet Lead for…"
 * (Havant), "First Deputy (Population Health)" (Tameside), "Aelod Cabinet…".
 */
const SEAT = /\b(?:cabinet|executive)\s+(?:board\s+)?(?:lead|member|councillor|portfolio)\b|\bportfolio\s+holder\b|\bwith\s+portfolio\b|\blead\s+(?:member|councillor)\b|^first\s+deputy\s*(?:\(|$)|\baelod\s+(?:o'r\s+)?(?:cabinet|gweithredol)|\baelod\s+o'r\s+(?:bwrdd|pwyllgor)\s+gw(?:eithredol|aith)/iu;
/** Posts that sound like Cabinet seats and are not: assistants and deputies to a Cabinet member, and an opposition's shadow cabinet. */
const NOT_A_SEAT = /\b(?:assistant|deputy|support|shadow|junior|associate|opposition)\s+(?:to\s+(?:the\s+)?)?(?:(?:cabinet|executive|lead)\s+(?:board\s+)?(?:member|councillor|lead)|portfolio\s+holder)|\bshadow\s+(?:cabinet|executive)\b|\b(?:cabinet|executive)\s+(?:support|assistant|advis[eo]r)\b/iu;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * A political group's or the opposition's own posts, which are not the council's: "Leader of the Labour Group", "Deputy
 * Leader of the Opposition", "Leader of Plaid Cymru", "Leader, Conservative Group", "Leader (Labour Group)", "Reform UK
 * Group Leader (interim)". They go whole: in "Co-Leader of the Green Group", what stands before "Leader" is part of the
 * group's post. A party's name with no "group" or "party" counts only where the post ends with it, so "…for Independent
 * Living" is left alone. Nothing here reaches past a mark into the next post: "Leader of the Council - Leader of the
 * Reform UK Group" keeps its first half.
 */
const POST = String.raw`(?:\b(?:co|joint|deput[ye]|interim|acting)[\s-]+)*\bleader`;
const PARTY = "plaid cymru|labour|conservatives?|liberal democrat(?:s|ics)?|independents?|reform(?: uk)?|greens?";
const ENDS_POST = String.raw`(?=$|[,/;|)]|(?:&|and\b)(?!\s*co-?op))`;
const GROUP = String.raw`\b(?:group|opposition(?:\s+party)?|party)\b(?:\s+group)?(?:\s*\([^)]*\))?`;
/** A group's name can hold "&" or "and" only in "Labour & Co-operative". */
const ITS_NAME = String.raw`(?:(?!\bleader\b|\band\b(?!\s+co-?op)|\s[–—-]\s)(?:[^,/;&|()]|&(?=\s*co-?op)))*?`;
const NOT_ITS_NAME = String.raw`\b(?:cabinet|executive|portfolio|member|lead|chair|council|leader|for|with|and(?!\s+co-?op))\b`;
/** A group's name after its post: "Deputy Group Leader - Liberal Democrat Group" (Cornwall), "Group Leader of … Community Party". */
const NAMED_AFTER = String.raw`(?:\s*(?:[–—:-]|\bof\b)\s*(?:(?!\b(?:leader|cabinet|executive|portfolio|member|council)\b)[^,/;|.()])*?\b(?:group|party)\b(?:\s+group\b)?)?`;
const GROUP_POSTS = [
  // "Labour Group Leader", "…for Finance - Liberal Democrat Group Leader", "Equity Independent Group Co-Leader"
  new RegExp(String.raw`(?:^|[,;/&|–—-]|\band\b)\s*(?:labour (?:and|&) co-?op(?:erative)?\s+)?(?:(?!\band\b)[\p{L}'’+ ])*\bgroup\s+(?:(?:co|joint|deput[ye]|interim|acting)[\s-]+)*leader\b(?!\s+of\s+the\s+council)(?:\s*\([^)]*\))?${NAMED_AFTER}`, "giu"),
  // "Lead Spokesperson for the … Independent Group", "Group Secretary"
  new RegExp(String.raw`(?:\b(?:lead|chief|deputy|group)\s+)*\b(?:spokes(?:person|man|woman)|whip)\s+(?:of|for)\s+(?:the\s+)?(?:(?!\b(?:leader|cabinet|executive|portfolio|member|chair|committees?)\b)[^,/;|()])*?${GROUP}`, "giu"),
  /(?:^|[,;/&|–—-]|\band\b)\s*group\s+(?:secretary|whip|treasurer)\b/giu,
  // "Leader of the Labour Group", "Leader for Green Group", "Leader of Reform UK"
  new RegExp(`${POST}\\s+(?:of|for)\\s+(?:the\\s+)?${ITS_NAME}(?:${GROUP}|\\b(?:${PARTY})\\s*${ENDS_POST})`, "giu"),
  // "Leader, Conservative Group", "Leader (Labour Group)", "Deputy Leader, Reform UK"
  new RegExp(`${POST}\\s*(?:[,(:]|\\s[–—-])\\s*(?:the\\s+)?(?:(?:(?!${NOT_ITS_NAME})[\\p{L}'’&+-]+\\s+){0,5}${GROUP}|(?:${PARTY})\\s*${ENDS_POST})\\)?`, "giu"),
];
/** One post for both: "Leader of the Council and Labour Group". */
const AND_GROUP = new RegExp(String.raw`(\bleader\s+of\s+(?:the\s+)?council)\s+(?:and|&)\s+(?:of\s+)?(?:the\s+)?(?:(?!\b(?:cabinet|executive|portfolio|member|lead|chair|leader|working|task|and)\b)[\p{L}'’-]+\s+){1,6}group\b`, "giu");

/** A line of wording without any political group's own posts in it. */
export function withoutGroupRoles(text: string): string {
  const rest = GROUP_POSTS.reduce((t, post) => t.replace(post, " "), text.replace(AND_GROUP, "$1"));
  return clean(rest).replace(/\s+([,;])/g, "$1").replace(/([,;])(?:\s*[,;])+/g, "$1");
}

/**
 * An executive post as the site shows it: the council's wording without any
 * political group's post written into the same line ("Leader of the Council /
 * Leader of the Labour Group" shows as "Leader of the Council"), and without
 * brackets round the whole of it.
 */
export function shownPost(text: string): string {
  return withoutCapitals(
    withoutGroupRoles(text)
      .replace(/^(?:[\s\/,;.&|–—-]|and\b)+/iu, "")
      .replace(/(?:[\s\/,;&|–—-]|\band)+$/iu, "")
      .replace(/^\(([^()]*)\)$/, "$1")
      // Telford and Wrekin names the holder in the post itself: "Cllr Ann Example - Leader of the Council".
      .replace(/^(?:cllr|councillor)\b\.?\s[^–—-]+\s[–—-]\s+(?=\S)/iu, "")
      .trim(),
  );
}

const SMALL_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "or", "the", "to", "with"]);
/** Letters that stay capitals in a line put back into ordinary letters. */
const INITIALS = new Set(["HR", "ICT", "IT", "LGR", "SEND", "UK"]);

/** "LEADER OF THE COUNCIL" (Lincolnshire, Maldon) as "Leader of the Council". A line with any small letters is left as it is. */
function withoutCapitals(line: string): string {
  if (/\p{Ll}/u.test(line) || !/\p{Lu}{4}/u.test(line)) return line;
  return line.replace(/[\p{L}'’]+/gu, (word, at: number) => {
    if (INITIALS.has(word)) return word;
    const lower = word.toLowerCase();
    return at > 0 && SMALL_WORDS.has(lower) ? lower : lower[0].toUpperCase() + lower.slice(1);
  });
}

/** Whether a line of the council's wording names its leader ("Leader of the Council", "Council Leader", "(Leader)"): never a group's or the opposition's leader. */
export function saysLeader(text: string): boolean {
  const t = withoutGroupRoles(text);
  return LEADER.test(t) || LEADER_CY.test(t);
}

/** Whether a line says the leader's post is shared: "Co-Leader of the Council", "Joint Leader". */
export function saysSharedLeader(text: string): boolean {
  return saysLeader(text) && SHARED.test(withoutGroupRoles(text));
}

/**
 * Whether a line names a council's directly elected mayor: "Elected Mayor", "Executive Mayor", "City Mayor and Lead for
 * Housing", "Mayor of Hackney", "Mayor & Portfolio Holder for…". Never a deputy, an assistant or a civic mayor. Only for
 * councils that have one: anywhere else the mayor chairs the council's meetings and runs nothing.
 */
export function saysElectedMayor(text: string, council: OwnName): boolean {
  const place = council.shortEn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${BEFORE}(?:the\\s+)?(?:(?:directly[\\s-]+)?elected\\s+|executive\\s+|city\\s+)?mayor(?:\\s+of\\s+${place}\\b|${AFTER})`, "iu").test(clean(text));
}

/** Whether a line at such a council names a deputy the mayor has chosen: "Deputy Mayor", "Statutory Deputy Mayor", "Deputy City Mayor". Never the deputy of a civic or ceremonial mayor. */
export function saysDeputyMayor(text: string): boolean {
  return new RegExp(`${BEFORE}(?:the\\s+)?${KIND_OF}deput[ye]\\s+(?:(?:elected|executive|city)\\s+)?mayor${ENDS}`, "iu").test(clean(text));
}

/** Whether a line names a deputy leader of the council. */
export function saysDeputyLeader(text: string): boolean {
  const t = withoutGroupRoles(text);
  return DEPUTY.test(t) || DEPUTY_CY.test(t);
}

/** Whether a line names a Cabinet seat. */
const namesSeat = (t: string) => SEAT.test(t) && !NOT_A_SEAT.test(t);

/** Whether a line names an executive post at all: the leader, a deputy leader or a Cabinet seat. Where voters choose the mayor directly, the mayor and their deputies stand in for the leader and theirs. */
export function isExecutivePost(text: string, electedMayor?: OwnName | null): boolean {
  const t = clean(text);
  if (!t) return false;
  return namesSeat(t) || (electedMayor ? saysElectedMayor(t, electedMayor) || saysDeputyMayor(t) : saysLeader(t) || saysDeputyLeader(t));
}

/**
 * Whether an executive post's wording names a portfolio, not just the seat:
 * "Cabinet Member for Education" does, "Cabinet Member", "Deputy Leader" and
 * "Mayor of Hackney" do not. What is left after the role words are taken
 * away decides it.
 */
export function namesPortfolio(text: string): boolean {
  const rest = withoutGroupRoles(text)
    .replace(/\([^)]*\)/g, " ")
    .replace(/\bmayor\s+of\s+(?:(?!and\b|with\b|leading\b)[\p{L}'’-]+\s*)+/giu, " ")
    .replace(/\b(?:the|co|joint|statutory|non|acting|interim|directly|elected|mayor|executive|council|county|borough|city|deput[ye]|leader|of|cabinet|board|member|portfolio|holder|with|for|and|job|share|aelod|arweinydd|dirprwy|dros|y|a|ac)\b/giu, " ")
    .replace(/[^\p{L}]+/gu, " ")
    .trim();
  return rest.length >= 3;
}

/** "(Leader)" or "(Deputy Leader)" after a councillor's name, where a council writes it there. */
export function roleInName(name: string): string | null {
  const m = name.match(/\(([^)]*)\)\s*$/);
  return m && (saysLeader(m[1]) || saysDeputyLeader(m[1])) ? clean(m[1]) : null;
}

/** "Mayor Jane Smith", "Jane Smith (Elected Mayor)": the title where a council writes its elected mayor's into the name. */
function mayorInName(name: string): string[] {
  const s = clean(name);
  const title = s.match(/^(?:(?:the|elected|executive|city)\s+)*mayor(?=\s)/iu)?.[0];
  const after = s.match(/\(([^)]*\bmayor\b[^)]*)\)\s*$/iu)?.[1];
  return [title, after].filter((x): x is string => Boolean(x));
}

const CIVIC_OFFICE = "(?:the\\s+)?(?:(?:statutory|deputy|lord|vice)\\s+)*(?:mayor|high\\s+sheriff|provost)(?:\\s+of\\s+[\\p{L}' -]+?)?";
const BEFORE_NAME = new RegExp(`^(${CIVIC_OFFICE})(?:\\s*,\\s*(.+)|\\s*\\((.+)\\))$`, "iu");
const AFTER_NAME = new RegExp(`^(\\S+\\s.*?)\\s*,\\s*(${CIVIC_OFFICE})$`, "iu");

/**
 * The office a council writes beside a councillor's name, and the name alone: "The Mayor, Councillor Ann Example", "The
 * Mayor of Sample (Councillor Ann Example)", "Ann Example, Statutory Deputy Mayor". Mayor is a surname too, so "Mayor,
 * Ann" is a name.
 */
function besideName(name: string): { name: string; office: string | null } {
  const s = clean(name);
  const before = s.match(BEFORE_NAME);
  const rest = before?.[2] ?? before?.[3];
  if (before && rest && (/^the\s/i.test(s) || /^(?:councillor|cllr|alderman|alderwoman)\b/i.test(rest))) return { name: rest, office: before[1] };
  const after = s.match(AFTER_NAME);
  return after ? { name: after[1], office: after[2] } : { name: s, office: null };
}

/** The office written with a councillor's name, as one of their posts: "Lord Mayor", "Leader". Null where the name is only a name. */
export function officeInName(name: string): string | null {
  const office = besideName(name).office?.replace(/^the\s+/i, "") ?? roleInName(name);
  return office && office[0].toUpperCase() + office.slice(1);
}

/** Honours, offices and degrees written as letters after a name. */
const LETTERS = new Set(
  "GBE KBE DBE CBE OBE MBE BEM CB CMG CVO LVO MVO CH OM GC GM KG LG DSO DSC MC DFC AFC QGM KPM QPM KFSM QFSM KAM QAM TD VR VD RD JP DL KC QC MP MS MSP MLA MEP AM FRSA FRS FRSE FRGS FRICS MRICS RIBA FCA ACA FCCA FRCP FRCS FRCN RGN RN PHD DPHIL MD EDD MPHIL MSC MA MBA MED BA BSC BED BENG LLB LLM PGCE PHCM HONS".split(" "),
);
/** "MBE", "MA (Hons)", "Ph.D": never a first name that happens to share the letters ("Ma"). */
const isLetters = (s: string) =>
  s.split(/[\s()]+/).filter(Boolean).every((w) => {
    const bare = w.replace(/\./g, "");
    // "DBE (Alderwoman)": the City of London writes the office after the letters.
    return /^(?:Alder(?:man|woman|person)|Hons|Ed)$/.test(bare) || (LETTERS.has(bare.toUpperCase()) && /[A-Z].*[A-Z]/.test(bare));
  });

/**
 * A councillor's name as a directory shows it: without a role written after
 * it ("Anthony Hunt (Leader)"), without a form of address in front ("County
 * Councillor Mary Ann Brocklesby") and first name first ("Berriman, Jake"),
 * with any letters after it still after it ("Ann Example, MBE"). An elected
 * mayor's title goes too: the page says beside the name what they are.
 */
export function officeHolderName(name: string): string {
  let s = besideName(roleInName(name) ? name.replace(/\([^)]*\)\s*$/, "") : name).name;
  s = clean(s)
    .replace(/^(?:County Borough Councillor|County Councillor|Councillor|Cllr\.?|Y Cynghorydd|Cynghorydd)\s+/i, "")
    .replace(/^(?:(?:the|elected|executive|city)\s+)*mayor\s+(?=\p{L})/iu, "")
    .replace(/\s*(?:[-–—,]\s*|\()(?:the\s+)?(?:directly[\s-]+)?(?:elected|executive|city)\s+mayor\)?$/iu, "");
  // Letters after a name can follow a comma as a first name does: "Ann Example, MBE" beside "Example, Ann". They stay last.
  const parts = s.split(",").map(clean).filter(Boolean);
  const letters: string[] = [];
  while (parts.length > 1 && isLetters(parts[parts.length - 1]) && (parts.length > 2 || /\S\s+\S/.test(parts[0]))) letters.unshift(parts.pop()!);
  const whole = parts.length === 2 ? `${parts[1]} ${parts[0]}` : parts.join(", ");
  return clean([whole, ...letters].join(" "));
}

/** What some councils write after the name of a councillor who has died. */
export const DIED = /\s*\(deceased\)\s*$/i;

/** A councillor's name as every page shows it. The open data and Edau keep the council's own form. */
export const personName = (name: string) => officeHolderName(name.replace(DIED, ""));

/* -------------------------------------------------------------------------- */
/* The Cabinet                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The names councils give the body itself, without the council's own name in front: "Executive Cabinet" (Chorley and
 * Tameside), "Public Cabinet" (Bexley), "Mayor and Cabinet" (Lewisham), "Council Executive" (Erewash), "Leadership Team"
 * (Kensington and Chelsea). Sub-committees, briefings, joint cabinets and single-member decision meetings are not it.
 */
const MAIN_CABINET = /^(?:the )?(?:(?:executive |public |mayor (?:and|&) )?cabinet|(?:council )?executive(?: board| committee)?|leadership team)$/i;

export function isMainCabinet(nameEn: string, council?: OwnName): boolean {
  return MAIN_CABINET.test(withoutOwnName(nameEn, council));
}

/** People listed with the Cabinet who do not sit on it: guests, invited scrutiny chairs, other parties' spokespeople, officers, advisers, members who support one of its own. */
const NOT_A_MEMBER = /invite|guest|in attendance|attendee|officer|advis|observer|non[- ]?voting|co-?opt|substitute|reserve|deputy for|spokes(?:person|man|woman)|\bsupport\b|\bassistant\b/i;

export function sitsOnCabinet(role: string, roleRaw: string | null | undefined): boolean {
  if (role === "substitute" || role === "observer") return false;
  return !NOT_A_MEMBER.test(roleRaw ?? "");
}

/** The word a list gives everyone with no office on the body. */
const PLAIN_ROLE = /^(?:committee |cabinet |executive )?member$/i;
/** Leads something that is not the council: a group, a party, the opposition. */
const leadsOthers = (post: string) => clean(post) !== "" && (withoutGroupRoles(post) === "" || (/\bleader\s+of\s/i.test(post) && !saysLeader(post)));

export interface CabinetCandidate {
  id: number;
  nameEn: string;
  /** How many councillors the council lists as sitting on it. */
  members: number;
  /** Its latest meeting on record, or null. */
  lastMeeting: string | null;
}

/**
 * The council's Cabinet among its committees: the one named as the body
 * itself. Where two are (an old "Executive" beside the Cabinet), the one that
 * has met most recently and has members. Null when none can be told apart.
 */
export function pickCabinet<T extends CabinetCandidate>(candidates: T[], council?: OwnName): T | null {
  const named = candidates.filter((c) => isMainCabinet(c.nameEn, council) && c.members > 0);
  if (!named.length) return null;
  const sorted = [...named].sort((a, b) => (b.lastMeeting ?? "").localeCompare(a.lastMeeting ?? "") || b.members - a.members);
  if (sorted.length > 1 && (sorted[0].lastMeeting ?? "") === (sorted[1].lastMeeting ?? "") && sorted[0].members === sorted[1].members) return null;
  return sorted[0];
}

export type ExecutiveRole = "leader" | "deputy" | "member";
export type PostSource = "key-posts" | "executive-posts" | "committee-list";

export interface CabinetSeat {
  councillorId: number;
  role: ExecutiveRole;
  /** The portfolio or post in the council's own words; empty when its records give none. */
  posts: string[];
  /** Which of the council's records the wording comes from. */
  source: PostSource | null;
  /** The executive post pages the wording comes from, where it does. */
  postIds: number[];
}

export interface CabinetInput {
  /** Councillors the council lists on its Cabinet, with their role there. */
  members: Array<{ councillorId: number; name: string; role: string; roleRaw: string | null; keyPosts: string[] }>;
  /** The council's executive posts and who holds each: only posts its pages list as executive (pipeline/jobs/executive-posts.ts). */
  posts: Array<{ postId: number; title: string; councillorId: number }>;
  /** The council's names, when voters choose its mayor directly (data/curated/elected-mayors.ts). */
  electedMayor?: OwnName | null;
}

export interface CabinetResult {
  seats: CabinetSeat[];
  /** Whether the wording says who leads: one member, or two or three who share the post. */
  leaderKnown: boolean;
  /** More than one Cabinet member's wording says "leader" and none says the post is shared: none is shown as leader. */
  leaderAmbiguous: boolean;
  /** The one member the council lists as chairing the Cabinet, or null. */
  chairId: number | null;
  /**
   * People on the council's list for its Cabinet whose own posts say they do not sit on it, with those posts: a
   * "Cabinet Support Member", the leader of another party's group. They are not counted among its members.
   */
  alsoListed: Array<{ councillorId: number; posts: string[] }>;
}

const dedupe = (list: string[]) => {
  const seen = new Set<string>();
  return list.filter((s) => {
    const k = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Whether any of the wording about a councillor, or their name, says they lead the council. Where there is an elected mayor only the mayor does: a councillor called leader there leads a political group. */
function saysWhoLeads(said: string[], name: string, mayor: OwnName | null): boolean {
  return mayor ? [...said, ...mayorInName(name)].some((s) => saysElectedMayor(s, mayor)) : said.some(saysLeader);
}

/**
 * Who leads the council by its list of councillors alone, for a council whose
 * Cabinet can't be told or names nobody: the one councillor whose own entry
 * says so, or two or three whose entries say they share the post. Nobody when
 * the entries disagree.
 */
export function leadersOnList<T extends { name: string; keyPosts: string[] | null }>(councillors: T[], electedMayor: OwnName | null = null): T[] {
  const said = (c: T) => [...(c.keyPosts ?? []), roleInName(c.name) ?? ""].filter(Boolean);
  const leaders = councillors.filter((c) => saysWhoLeads(said(c), c.name, electedMayor));
  const shared = leaders.length > 1 && leaders.length < 4 && leaders.some((c) => said(c).some(saysSharedLeader));
  return leaders.length === 1 || shared ? leaders : [];
}

/**
 * The Cabinet as the council's records give it. For each member, the wording
 * shown is their key posts where those name a portfolio; otherwise the
 * executive posts they hold; otherwise the portfolio its list of the Cabinet
 * gives beside their name; otherwise a key post that names only the seat;
 * otherwise, for a leader or a deputy, whatever that list calls them.
 */
export function buildCabinet(input: CabinetInput): CabinetResult {
  const seats: Array<CabinetSeat & { leaderSaid: boolean; sharedSaid: boolean; deputySaid: boolean }> = [];
  const mayor = input.electedMayor ?? null;
  // Wigan lists eight "Lead Members" beside the "Committee Members" of its Cabinet, and its own page says they are not on it.
  const plainRole = (m: CabinetInput["members"][number]) => m.role === "member" && (!m.roleRaw || PLAIN_ROLE.test(m.roleRaw));
  const apart = input.members.some((m) => m.roleRaw && plainRole(m)) ? /^lead members?$/i : /^$/;
  const listed = input.members.filter((m) => sitsOnCabinet(m.role, m.roleRaw) && !apart.test(m.roleRaw ?? "none"));
  /** A post that puts a member on the Cabinet, in any of the council's records. */
  const seated = (m: CabinetInput["members"][number]) =>
    !plainRole(m) || [...m.keyPosts, roleInName(m.name) ?? ""].some((k) => isExecutivePost(k, mayor)) || input.posts.some((p) => p.councillorId === m.councillorId && !NOT_A_SEAT.test(p.title));
  // Someone whose posts all assist a member of the Cabinet does not sit on it. Neither does the leader of a party's group who
  // has no post on it, but that is only plain at a council that names a post for each of the others.
  const assists = listed.filter((m) => !seated(m) && m.keyPosts.some((k) => NOT_A_SEAT.test(k)));
  const otherLeaders = listed.filter((m) => !seated(m) && !assists.includes(m) && m.keyPosts.some(leadsOthers));
  const outside = new Set([...assists, ...(listed.every((m) => seated(m) || assists.includes(m) || otherLeaders.includes(m)) ? otherLeaders : [])]);
  for (const m of listed) {
    if (outside.has(m)) continue;
    const key = m.keyPosts.map(clean).filter((k) => isExecutivePost(k, mayor));
    // Posts held are executive posts already (the pipeline keeps no others); a political group's own post is still left out.
    const held = input.posts.filter((p) => p.councillorId === m.councillorId && withoutGroupRoles(p.title) !== "" && !NOT_A_SEAT.test(p.title));
    const heldTitles = held.map((p) => clean(p.title));
    const inName = roleInName(m.name);
    // Everything the council says about this councillor's executive role, for telling who the leader is.
    const said = [...key, ...heldTitles, ...(inName ? [inName] : []), m.roleRaw ?? ""];
    const leaderSaid = saysWhoLeads(said, m.name, mayor);
    const deputySaid = !leaderSaid && said.some(mayor ? saysDeputyMayor : saysDeputyLeader);

    let posts: string[] = [];
    let source: PostSource | null = null;
    let postIds: number[] = [];
    if (key.some(namesPortfolio)) {
      posts = key;
      source = "key-posts";
    } else if (heldTitles.length) {
      // A bare "Leader" or "Deputy Leader" post adds nothing beside a post that names the portfolio as well.
      const withPortfolio = held.filter((p) => namesPortfolio(p.title));
      const use = withPortfolio.length ? withPortfolio : held;
      posts = use.map((p) => clean(p.title));
      postIds = use.map((p) => p.postId);
      source = "executive-posts";
    } else if (m.roleRaw && isExecutivePost(m.roleRaw, mayor) && namesPortfolio(m.roleRaw)) {
      posts = [m.roleRaw];
      source = "committee-list";
    } else if (key.length) {
      posts = key;
      source = "key-posts";
    } else if (leaderSaid || deputySaid) {
      // Nothing else gives their post: it is in the words beside their name on the list of the Cabinet, or after the name itself.
      const beside = [m.roleRaw ?? "", inName ?? ""].filter((s) => (mayor ? saysElectedMayor(s, mayor) || saysDeputyMayor(s) : saysLeader(s) || saysDeputyLeader(s)));
      posts = beside.slice(0, 1);
      source = posts.length ? "committee-list" : null;
    }
    seats.push({ councillorId: m.councillorId, role: "member", posts: dedupe(posts.map(shownPost).filter(Boolean)), source, postIds: [...new Set(postIds)], leaderSaid, sharedSaid: leaderSaid && said.some(saysSharedLeader), deputySaid });
  }
  const leaders = seats.filter((s) => s.leaderSaid);
  const leaderKnown = leaders.length === 1 || (leaders.length > 1 && leaders.length < 4 && leaders.some((s) => s.sharedSaid));
  for (const s of seats) {
    if (leaderKnown && s.leaderSaid) s.role = "leader";
    else if (s.deputySaid) s.role = "deputy";
  }
  const chairs = input.members.filter((m) => m.role === "chair" && sitsOnCabinet(m.role, m.roleRaw));
  const order: Record<ExecutiveRole, number> = { leader: 0, deputy: 1, member: 2 };
  return {
    seats: seats.sort((a, b) => order[a.role] - order[b.role]).map((s) => ({ councillorId: s.councillorId, role: s.role, posts: s.posts, source: s.source, postIds: s.postIds })),
    leaderKnown,
    leaderAmbiguous: leaders.length > 1 && !leaderKnown,
    chairId: chairs.length === 1 ? chairs[0].councillorId : null,
    alsoListed: [...outside].map((m) => ({ councillorId: m.councillorId, posts: dedupe(m.keyPosts.map(clean)) })),
  };
}
