/**
 * Parsers for a council's ModernGov web service
 * (https://<council>.moderngov.co.uk/mgWebService.asmx), the official source
 * for councillors, wards, committees, committee membership, meetings, agenda
 * items, agenda documents, minutes and attendance.
 *
 * Copied from OpenSenedd's pipeline/sources/moderngov.ts (the Senedd runs the
 * same software) and adapted for councils. The two codebases are separate:
 * change this file here, never there.
 *
 * Every ModernGov ID (councillor UID, committee, meeting, agenda item,
 * attachment) is unique only within one council's site.
 */
import { XMLParser } from "fast-xml-parser";
import { parse } from "node-html-parser";
import type { AttendanceStatus, CommitteeKind } from "../../src/db/schema";
import { withoutOwnName, type OwnName } from "../../src/lib/own-name";
import { tidyParty } from "../../src/lib/parties";
import { decodeEntities, htmlToText, oneLine, slugify } from "../lib/text";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  parseTagValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: false,
});

const arr = <T>(v: T | T[] | undefined | null): T[] =>
  Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v];
const str = (v: unknown): string =>
  typeof v === "string" ? decodeEntities(v).trim() : typeof v === "number" ? String(v) : "";
const int = (v: unknown): number | null => {
  const n = Number.parseInt(str(v), 10);
  return Number.isFinite(n) ? n : null;
};
const bool = (v: unknown): boolean => str(v) === "True";

/** "08/05/2026" → "2026-05-08" */
export function ukDate(v: unknown): string | null {
  const m = str(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function isoToUk(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/**
 * When a meeting starts, as a 24-hour clock shows it. Councils type the time themselves: "10.00 am", "7:30pm", "2.00 p.m.",
 * "18.30", "1400 hrs", "12 noon", "10.00 am - 12.30 pm" (the first is the start). Until December 2026 only "18.30" was read,
 * so nearly every council's meetings showed no time. Where the council doesn't say morning or evening ("6.30"), or says what
 * can't be so ("12.30 am"), we show no time and leave the reader to the council's own page.
 */
export function startTime(v: unknown): string | null {
  const t = str(v).toLowerCase().replace(/\s+/g, " ").trim();
  if (/^(?:12(?:[.:]00)? ?)?(?:noon|midday)\b/.test(t)) return "12:00";
  const m = /^(\d{1,2})(?: ?[.:] ?(\d{2})|(\d{2})(?!\d))? ?(a\.?m\b|p\.?m\b|noon\b)?/.exec(t);
  if (!m) return null;
  const [, h, afterStop, together, half] = m;
  const minutes = afterStop ?? together ?? "00";
  let hour = Number(h);
  if (Number(minutes) > 59 || hour > 23) return null;
  if (half) {
    if (hour > 12 || hour === 0) return half[0] === "p" && hour > 12 ? `${hour}:${minutes}` : null;
    if (half[0] === "a" && hour === 12) return null;
    if (half[0] === "p" && hour < 12) hour += 12;
  } else {
    // A bare number is no time, and "6.30" could be either end of the day. "09.30" and "10.30" can't.
    if (!afterStop && !together) return null;
    if (h.length === 1 || hour === 0) return null;
  }
  return `${String(hour).padStart(2, "0")}:${minutes}`;
}

/** People a name can have beside a party's who aren't in it: "Green and Independent Alliance", "Liberal Democrats & Independents", "Independent Conservative". */
const AND_OTHERS = /\bindependents?\b|annibyn|\bprogressive\b|\bresidents\b|\bliberals?\b(?! democrat)/;

/**
 * Maps a council's party label to a party ID used for colours and names.
 * Local groups and anything unrecognised return null and keep their own label. So do a group that a party shares with
 * others or with another party, and someone outside the party whose label has its name in it: a seat is a party's only
 * when the label says so.
 */
export function partyIdFor(label: string | null | undefined): string | null {
  const t = tidyParty(label ?? "").toLowerCase().replace(/&/g, " and ").replace(/\s+/g, " ").trim();
  // Brackets say more of one member: "Green and Independent Alliance (Green Party)", "Green Party (Member of the Independent Spelthorne Group)".
  const [, name, more] = /^([^(]+?) ?\((.+)\)$/.exec(t) ?? [t, t, ""];
  const joint = (part: string) => AND_OTHERS.test(part) || new Set(part.split(/ and |[/,+]/).map(partyIn).filter(Boolean)).size > 1;
  const alone = (part: string) => (joint(part) ? null : partyIn(part));
  if (!partyIn(name) && (name === "independent" || name === "ind" || name.startsWith("independent "))) return "ind";
  return alone(name) ?? alone(more);
}

/** The party whose name a label has in it, whoever else it names. */
function partyIn(t: string): string | null {
  // "Plaid Werdd" is the Green Party in Welsh: test for the Greens first. Joint Plaid and Green groups keep their own label.
  // Whole words, so a local group such as the Guildford Greenbelt Group is not taken for the Greens.
  const green = /\bgreens?\b|werdd|gwyrdd/.test(t);
  if (green && t.includes("plaid cymru")) return null;
  if (green) return "green";
  if (t.includes("plaid")) return "pc";
  // Northern Ireland and Scotland (OpenCouncils). SDLP before Labour: its name contains "Labour".
  if (t.includes("social democratic and labour") || t === "sdlp") return "sdlp";
  if (/sinn f[eé]in/.test(t)) return "sf";
  if (t.includes("democratic unionist") || t === "dup") return "dup";
  if (t.includes("traditional unionist") || t === "tuv") return "tuv";
  if (t.includes("ulster unionist") || t === "uup") return "uup";
  if (t.includes("people before profit")) return "pbp";
  // By its whole name: Medway's Alliance of Independent Councillors is a local group.
  if (/^(the )?alliance( party)?( group)?$|\balliance party of northern ireland\b/.test(t)) return "alliance";
  if (t.includes("scottish national") || t === "snp") return "snp";
  if (/^alba\b/.test(t)) return "alba";
  // Reform UK by name: Sheffield's New Chartist Reform Group is a local group.
  if (/\breform[ -]?(uk|party)\b/.test(t) || /^\W*reform( group)?\W*$/.test(t)) return "reform";
  if (t.includes("conservative")) return "con";
  // The Socialist Labour Party and Labour Alternative are parties of their own.
  if (t.includes("labour") && !/socialist labour|labour alternative/.test(t)) return "lab";
  if (t.includes("liberal democrat") || t === "lib dem" || t === "libdem") return "ld";
  return null;
}

/* -------------------------------------------------------------------------- */
/* Councillors and wards                                                       */
/* -------------------------------------------------------------------------- */

export interface CouncillorRow {
  id: number;
  name: string;
  honorific: string | null;
  ward: string;
  wardSlug: string;
  partyLabel: string;
  partyId: string | null;
  groupLabel: string;
  photoUrl: string | null;
  email: string | null;
  phone: string | null;
  /** The lines of the work address (no email or phone): used to tell councils on a shared site apart. */
  workAddress: string;
  keyPosts: string[];
  termStart: string | null;
}

/** "Councillor Dr Jane Jones" → { name: "Jane Jones", honorific: "Dr" } */
export function splitHonorific(full: string): { name: string; honorific: string | null } {
  let s = full
    .replace(/\s+(MS|AS|MP|AC|AM)$/u, "")
    .replace(/^(Councillor|Cllr\.?|Cynghorydd|Y Cynghorydd|Cyng\.?)\s+/i, "")
    .trim();
  const m = s.match(/^((?:The\s+)?(?:Rt\.?\s*)?Hon\.?|Dr\.?|Prof\.?|Professor|Mr\.?|Mrs\.?|Ms\.?|Miss)\s+/i);
  let honorific: string | null = null;
  if (m) {
    honorific = m[1].trim();
    s = s.slice(m[0].length).trim();
  }
  // Titles such as "Mr" and "Mrs" aren't shown; academic and parliamentary ones are.
  if (honorific && /^(mr|mrs|ms|miss)\.?$/i.test(honorific)) honorific = null;
  return { name: s, honorific };
}

export function parseCouncillorsByWard(xml: string): CouncillorRow[] {
  const doc = parser.parse(xml);
  const out: CouncillorRow[] = [];
  for (const w of arr(doc?.councillorsbyward?.wards?.ward)) {
    const ward = str(w.wardtitle).replace(/\s+/g, " ");
    for (const c of arr(w?.councillors?.councillor)) {
      const id = int(c.councillorid);
      if (!id) continue;
      const { name, honorific } = splitHonorific(str(c.fullusername));
      // An empty seat is listed as a councillor named "Vacancy", and one whose councillor has died can keep the name for a while.
      if (/^vacan(cy|t)\b|\(deceased\)/i.test(name)) continue;
      const starts = arr(c?.termsofoffice?.termofoffice)
        .map((t: Record<string, unknown>) => ukDate(t.startdate))
        .filter(Boolean) as string[];
      out.push({
        id,
        name,
        honorific,
        ward,
        wardSlug: slugify(ward),
        partyLabel: tidyParty(str(c.politicalpartytitle)),
        partyId: partyIdFor(str(c.politicalpartytitle)),
        groupLabel: str(c.politicalgrouptitle),
        photoUrl: str(c.photobigurl) || null,
        email: str(c?.workaddress?.email) || null,
        phone: str(c?.workaddress?.phone) || null,
        workAddress: [1, 2, 3, 4].map((n) => str(c?.workaddress?.[`line${n}`])).filter(Boolean).join(", "),
        keyPosts: str(c.keyposts)
          .split(/\s*[;\n]\s*/)
          // Oxford's leader has an empty post between two commas: "Leader of the Council, , Cabinet Member for…".
          .map((s) => s.replace(/,(?:\s*,)+/g, ",").trim())
          .filter(Boolean),
        termStart: starts.sort().at(-1) ?? null,
      });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Committees                                                                  */
/* -------------------------------------------------------------------------- */

export interface CommitteeRow {
  id: number;
  title: string;
  expired: boolean;
  deleted: boolean;
  category: string | null;
}

export function parseCommittees(xml: string): CommitteeRow[] {
  const doc = parser.parse(xml);
  return arr(doc?.committees?.committee)
    .map((c: Record<string, unknown>) => ({
      id: int(c.committeeid) ?? 0,
      title: str(c.committeetitle).replace(/\s+/g, " "),
      expired: bool(c.committeeexpired),
      deleted: bool(c.committeedeleted),
      category: str(c.committeecategory).replace(/\s+/g, " ") || null,
    }))
    .filter((c) => c.id > 0);
}

/** What a council adds to "Council" for one kind of meeting: "Council - Annual Meeting", "Annual Council / Mayor Making". */
const OCCASION = "(?:ordinary|special|extraordinary|additional|statutory|annual|annual general|budget|mayor making|meeting)";
/** The meeting of every councillor, by the names councils give it, and by the ones only one or two use. */
const FULL_COUNCIL = new RegExp(
  `^(?:the )?(?:${OCCASION} )*(?:of (?:the )?)?(?:(?:full|county borough|county|city|borough|district) )*council(?: assembly)?(?:[ /–-]+${OCCASION})*$` +
    "|^(?:court of common council|general assembly of the council(?: \\(budget\\))?|council forum|(?:finance|policy) council|annual general meeting and mayor['’]s installation)$" +
    "|^(?:y )?cyngor(?: llawn| sir)?$",
);

/**
 * What kind of body a committee is, from its title. Full council, cabinet,
 * scrutiny and planning meetings get plain-language summaries. Some councils
 * put their own name in front ("Cornwall Council", "Adur Cabinet"), so the
 * council is given too.
 */
export function committeeKind(title: string, council?: OwnName): CommitteeKind {
  const t = withoutOwnName(title, council).toLowerCase();
  const isCommittee = /committee|panel|board|forum|group|pwyllgor|sub-|is-/.test(t);
  // Appointment panels often name the post ("Assistant Director Planning"): decide them first.
  if (/appointment|penodi/.test(t)) return "regulatory";
  // Weekly lists of applications and lists of officers' decisions are calendar entries, not meetings.
  if (/\b(weekly|lists?|delegated (decisions?|powers)|decision notices?|officer decisions?)\b/.test(t)) return "other";
  // Kept as calendar entries, not meetings: "Constitution of Surrey Heath Borough Council", "Planning Members Updates (Not a Meeting)".
  if (/^(the )?constitution( of .*)?$|\bconstitution$|\(not a meeting\)/.test(t)) return "other";
  if (FULL_COUNCIL.test(t) || (/(county|county borough|city|borough) council$/.test(t) && !isCommittee)) return "council";
  if (/scrutiny|craffu/.test(t)) return "scrutiny";
  if (/\byouth cabinet\b/.test(t)) return "other";
  // "Leadership Team" is what Kensington and Chelsea calls its Cabinet, and "Council Executive" what Erewash does.
  if (/\bcabinet\b|^(the )?(council )?executive( board| committee)?$|^leadership team$|^bwrdd gweithredol|pwyllgor gwaith/.test(t)) return "cabinet";
  // Many councils' planning committee is "Development Control" or "Development Management", a few's "Development", "Plans" or
  // "Strategic Applications". Community planning (Scotland's joint work with the NHS and police), emergency planning and
  // transport planning decide no planning applications.
  if (/planning|cynllunio|\bdevelopment (control|management)\b|^((strategic )?development|plans|strategic applications sub) committee$/.test(t) && !/\b(community|emergency|transport) planning\b/.test(t)) return "planning";
  if (/licensing|audit|governance|standards|appeals|appointments|regulatory|democratic services|democracy services|pension|trwyddedu|archwilio|safonau|llywodraethu/.test(t))
    return "regulatory";
  return "other";
}

export const SUMMARISED_KINDS: ReadonlySet<CommitteeKind> = new Set(["council", "cabinet", "scrutiny", "planning"]);

export interface UserCommittee {
  committeeId: number;
  title: string;
  expired: boolean;
  role: string;
}

export function parseCommitteesByUser(xml: string): UserCommittee[] {
  const doc = parser.parse(xml);
  return arr(doc?.committees?.committee)
    .map((c: Record<string, unknown>) => ({
      committeeId: int(c.committeeid) ?? 0,
      title: str(c.committeetitle),
      expired: bool(c.committeeexpired),
      role: str(c.userrole) || "Member",
    }))
    .filter((c) => c.committeeId > 0);
}

/**
 * A councillor's place on a committee, from the role the council's committee system gives. Scottish councils call a chair a
 * convener, and a council whose mayor isn't its chair can have a presiding member.
 */
export function committeeRole(userRole: string): "chair" | "vice-chair" | "member" | "substitute" | "observer" {
  const t = userRole.toLowerCase().replace(/\s+/g, " ").trim();
  // Observers, co-opted and advisory members, guests and officers aren't full voting members of the committee.
  if (/observer|co-?opt|advis|in attendance|\battendees?\b|\bguest\b|\binvitee\b|non-?voting|^officer$|sylwedydd|cyfetholedig/.test(t)) return "observer";
  // Adur and Worthing's joint committees have a chair and a vice-chair from each council.
  const post = t.replace(/^(adur|worthing) /, "");
  if (/^(vice|deput[ye])[ -]?(chair|conven[eo]r|presiding)/.test(post)) return "vice-chair";
  if (/^(non-active )?(co[ -]?|joint )?(chair(man|person|woman)?|conven[eo]r)$|^presiding (member|officer)$|^in the chair$/.test(post)) return "chair";
  // Hampshire names each party's stand-ins: "Conservative Deputy", "Independent Group Deputy".
  if (/\bsubstitutes?\b|\breserves?\b|^(standing|conservative|labour|liberal democrat|green|reform uk|independent|.+ group) deputy$/.test(t)) return "substitute";
  return "member";
}

/** Welsh committee names, from the council's committee list page in Welsh. */
export function parseWelshCommitteeNames(html: string): Array<{ id: number; nameCy: string }> {
  const root = parse(html);
  const out = new Map<number, string>();
  for (const a of root.querySelectorAll("a")) {
    const m = (a.getAttribute("href") ?? "").match(/(?:mgCommitteeDetails\.aspx\?ID|ieListMeetings\.aspx\?CId)=(\d+)/i);
    if (!m) continue;
    const name = decodeEntities(a.text).replace(/\s+/g, " ").trim();
    if (name) out.set(Number(m[1]), name);
  }
  return [...out.entries()].map(([id, nameCy]) => ({ id, nameCy }));
}

/* -------------------------------------------------------------------------- */
/* Meetings                                                                    */
/* -------------------------------------------------------------------------- */

export interface MeetingSummary {
  meetingId: number;
  committeeId: number;
  committeeTitle: string;
  date: string;
  time: string | null;
  /** The time in the council's own words. */
  timeWords: string;
  status: string;
}

/** Whether this is the calendar we asked for. A site that is closed for maintenance, or checks for robots, answers with a page of its own. */
export const isCalendar = (answer: string): boolean => /<getmeetings[\s/>]/i.test(answer);

/** The same for a list of committees: a council's, or those of one councillor, who may sit on none. */
export const isCommitteeList = (answer: string): boolean => /<committees[\s/>]/i.test(answer);

export function parseMeetings(xml: string): MeetingSummary[] {
  const doc = parser.parse(xml);
  const out: MeetingSummary[] = [];
  for (const c of arr(doc?.getmeetings?.committee)) {
    const committeeId = int(c.committeeid) ?? 0;
    const committeeTitle = str(c.committeetitle);
    for (const m of arr(c?.committeemeetings?.meeting)) {
      const date = ukDate(m.meetingdate);
      const meetingId = int(m.meetingid);
      if (!date || !meetingId) continue;
      out.push({ meetingId, committeeId, committeeTitle, date, time: startTime(m.meetingtime), timeWords: str(m.meetingtime), status: str(m.meetingstatus) });
    }
  }
  return out;
}

export interface MeetingDocument {
  id: number;
  title: string;
  url: string;
  published: string | null;
  isDecisionAttachment: boolean;
}

export interface MeetingItem {
  id: number;
  seq: number;
  number: string;
  title: string;
  isDecision: boolean;
  isRestricted: boolean;
  declarationCount: number;
  agendaText: string | null;
  minutes: string | null;
  /** The decision as the council published it on its own, days after the meeting and often weeks before the minutes. */
  decision: string | null;
  documents: MeetingDocument[];
}

export interface MeetingAttendee {
  councillorId: number;
  name: string;
  role: string;
  attendance: string;
}

export interface MeetingDetail {
  meetingId: number;
  date: string | null;
  time: string | null;
  status: string;
  location: string | null;
  agendaPublished: boolean;
  minutesPublished: boolean;
  decisionsPublished: boolean;
  items: MeetingItem[];
  attendees: MeetingAttendee[];
}

/** A document's address with the slash after the site's name, which Hyndburn's service leaves out ("https://democracy.hyndburnbc.gov.ukmgConvert2PDF.aspx?ID=1"). */
const withSlash = (url: string) => url.replace(/^(https?:\/\/[^/?#]+?)((?:mg|ie)[a-z0-9]*\.aspx)/i, "$1/$2");

function docs(a: Record<string, unknown>): MeetingDocument[] {
  const linked = (a?.linkeddocuments as Record<string, unknown> | undefined)?.linkeddoc;
  return arr(linked as Record<string, unknown> | Record<string, unknown>[])
    .filter((d) => !bool(d.isrestricted) && !bool(d.isurl))
    .map((d) => ({
      id: int(d.attachmentid) ?? 0,
      title: oneLine(str(d.title)),
      url: withSlash(str(d.url)),
      published: ukDate(d.publicationdate),
      isDecisionAttachment: bool(d.isdecisionattachment),
    }))
    .filter((d) => d.id > 0 && d.url.startsWith("http"));
}

export function parseMeeting(xml: string): MeetingDetail | null {
  const doc = parser.parse(xml);
  const m = doc?.meeting;
  if (!m) return null;
  const meetingId = int(m.meetingid);
  if (!meetingId) return null;
  const items: MeetingItem[] = arr(m?.agendaitems?.agendaitem)
    .map((a: Record<string, unknown>, i: number) => {
      // Line breaks in ModernGov's HTML source are not meaningful; <br> and <p> are.
      const minuteHtml = str(a.minutesnonemptyhtmlbody).replace(/\r?\n/g, " ");
      const agendaHtml = str(a.agendatext).replace(/\r?\n/g, " ");
      // ModernGov puts the minute in the item text once minutes are published.
      // When there is no minute, the item text is used only if it records a resolution: otherwise it is the
      // agenda's own wording ("To consider and approve..."), which isn't what happened.
      const agendaAsMinute = bool(a.isminutepublished) ? htmlToText(agendaHtml) : "";
      const minutes = htmlToText(minuteHtml) || (resolvedText(agendaAsMinute) ? agendaAsMinute : "");
      const number = [str(a.agendaitemnumber), str(a.agendaitemsubnumber).replace(/[()\s]/g, "")]
        .filter((x) => x && x !== "0")
        .join(".");
      return {
        id: int(a.agendaitemid) ?? 0,
        seq: i + 1,
        number,
        title: oneLine(str(a.agendaitemtitle)),
        isDecision: bool(a.isdecision),
        isRestricted: bool(a.isrestricted),
        declarationCount: int(a.declarationcount) ?? 0,
        agendaText: bool(a.isminutepublished) && !minuteHtml ? null : htmlToText(agendaHtml) || null,
        minutes: minutes || null,
        decision: htmlToText(str(a.decisionnonemptyhtmlbody).replace(/\r?\n/g, " ")) || null,
        documents: docs(a),
      };
    })
    .filter((a) => a.id > 0 && a.title);
  const attendees = arr(m?.attendees?.attendee)
    .map((a: Record<string, unknown>) => ({
      councillorId: int(a["@memberid"]) ?? 0,
      name: splitHonorific(str(a["@name"])).name,
      role: str(a["@roledescription"]),
      attendance: str(a["@attendance"]),
    }))
    .filter((a) => a.councillorId > 0);
  return {
    meetingId,
    date: ukDate(m.meetingdate),
    time: startTime(m.meetingtime) ?? startTime(m.meetingactualstarttime),
    status: str(m.meetingstatus),
    location: oneLine(str(m.meetinglocation)) || null,
    agendaPublished: bool(m.agendapublished),
    minutesPublished: bool(m.minutepublished),
    decisionsPublished: bool(m.decisionpublished),
    items,
    attendees,
  };
}

/**
 * Whether the reply to GetMeeting for `meetingId` says the council has deleted
 * the meeting. ModernGov then answers with meeting 0 and the status "Deleted",
 * and names the meeting asked for only in agendaid (Edinburgh, 22 December 2026).
 */
export function isDeletedMeeting(xml: string, meetingId: number): boolean {
  const m = parser.parse(xml)?.meeting;
  return Boolean(m) && !int(m.meetingid) && int(m.agendaid) === meetingId && /^deleted\b/i.test(str(m.meetingstatus).trim());
}

/**
 * Normalises ModernGov attendance wording to a small, stable vocabulary.
 *
 * - "Present, as expected" (and ", virtual") → present
 * - "Present, as substitute" → substitute: attended in place of another member
 * - "Apologies" → apologies
 * - "Apologies, sent representative" → sent_substitute: gave apologies and a
 *   substitute attended instead. Counted as apologies, never as attendance.
 * - "Absent" → absent; "Expected" → expected (not recorded yet);
 *   "In attendance" → in_attendance (officers, guests, non-members)
 */
export function attendanceStatus(raw: string): AttendanceStatus | "expected" {
  const t = raw.toLowerCase().replace(/\s+/g, " ").trim();
  if (t.startsWith("present")) return /\bsubstitute\b/.test(t) ? "substitute" : "present";
  if (t.includes("apolog")) return /\b(sent|substitute|representative)\b/.test(t) ? "sent_substitute" : "apologies";
  if (t.includes("substitute")) return "substitute";
  if (t.includes("absent")) return "absent";
  if (t === "expected") return "expected";
  if (t.includes("in attendance")) return "in_attendance";
  return "other";
}

/* -------------------------------------------------------------------------- */
/* Decisions and declarations in minutes                                       */
/* -------------------------------------------------------------------------- */

/**
 * The decision part of a minute, word for word: from "RESOLVED" (or
 * "PENDERFYNWYD") to the end. Null when the minute records no resolution.
 */
export function resolvedText(minutes: string | null | undefined): string | null {
  if (!minutes) return null;
  // "RESOLVED", "Resolved that", "It was resolved", "AGREED", "Agreed:", and the Welsh forms.
  // Lower-case "agreed" in a sentence ("Members agreed to note") is not a resolution.
  const m = minutes.match(
    /(\b(RESOLVED|AGREED|PENDERFYNWYD|CYTUNWYD)\b|\b(Resolved|Agreed|Penderfynwyd|Cytunwyd)(?=\s*(that\b|:|-|–|y\b|bod\b))|\b[Ii]t was resolved\b)[\s\S]*$/,
  );
  if (!m) return null;
  const text = m[0].trim();
  return text.length >= 12 ? text : null;
}

/**
 * Routine items that don't decide anything about the area: apologies,
 * declarations of interest, approving the last meeting's minutes, the chair's
 * announcements, urgent business and excluding the public. Their "resolved"
 * text isn't counted as a decision.
 */
export function isProceduralItem(title: string): boolean {
  return /\b(apologies|ymddiheuriadau|declarations? of (personal|prejudicial )?(and prejudicial )?interests?|disclosures? of (personal|prejudicial)|datgan(iadau)? (o )?fuddiant|minutes of (the )?(previous|last)|to (approve|confirm|sign)( as a correct record)? the minutes|approval of (the )?minutes|confirmation of (the )?minutes|cofnodion|chair'?s announcements|announcements|cyhoeddiadau|urgent (items|business|matters)|exclusion of (the )?(press and )?public|gwahardd y cyhoedd|vice-?chair|is-gadeirydd|appointment of (a )?chair|ethol cadeirydd)\b/i.test(
    title,
  );
}

/** Whether an agenda item is the meeting's declarations of interest item. */
export function isDeclarationsItem(title: string): boolean {
  return /declarations? of interest|datganiadau o fuddiant|datgan buddiant/i.test(title);
}
