/**
 * What to call a web page or a document that a written overview rests on.
 *
 * A page gives its title. A document gives the search its first words: often a
 * letterhead, a page number, or the name, telephone number and email address of
 * the officer to ask. What its file is called mostly says what it is. So a
 * document goes by its first words only where they read as its name, and by its
 * file otherwise. Nobody's contact details are ever the words of a link.
 */
import { formatDate } from "@/i18n/format";

/** Words that say what a document is. */
const KIND =
  /\b(?:accounts|appendix|assessment|audit(?! (?:and|&|committee))|balances|budget(?:ing|s)?|constitution|framework|handbook|minutes|monitoring|mtf[ps]|outturn|plans?|polic(?:y|ies)(?! and)|priorities|programme|proposals|prospectus|reports?|reserves|review|risk register|scheme|statement|strateg(?:y|ies)|summary)\b/i;

/** An email address, a telephone number however it is set out ("020 7000 0000", "(01000) 000000", "+44 1000 000000"), an extension or a postcode. A date and a version, "06.05.26 10.00" and "v0.4 2026-2031", are none of these. */
const CONTACT = new RegExp(
  [
    "@",
    String.raw`(?:\+44|(?<!\d|\d[./-]|\bv)(?!\d\d[ ./-]\d\d[ ./-](?:20)?\d\d(?!\d))\(?0)(?:[ ()./–-]{0,3}\d){9,13}(?!\d)`,
    String.raw`\bext(?:n|ension)?\.? ?\d{2,6}\b`,
    String.raw`\bx\d{3,5}\b|(?<!\d )\bx (?!(?:19|20)\d\d\b)\d{4,5}\b`,
    String.raw`\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b`,
  ].join("|"),
  "i",
);

/** Whom to ask, who wrote it or whom it is about: a name follows, unless it is the auditors'. */
const OFFICER =
  /\b(?:ask for|report by(?! the\b)|(?:approved|completed|prepared|presented|produced|written) by(?! (?:accounts commission|audit|cipfa|grant thornton|the)\b)|(?:case|contact|lead|report(?:ing)?|responsible) (?:author|officer|person)|officer contact|report (?:author|owner))\b|\b(?:agent|applicant|author|by|complainant|contact|director|from|holder|landlord|lead|licensee|manager|member|name|objector|officer|owner|petitioner|sponsor)s?(?:\([^)]*\))?\s*:/i;

/** "Author A Person", "AUTHOR(S) – A PERSON": a name without a colon. Not "Library Author Talks". */
const AUTHOR = /\b(?:[Aa]uthor|AUTHOR)(?:s|S|\([sS]\))?[\s–-]+(?!(?:Events?|Talks?|Visits?)\b)(?:\p{Lu}[\p{L}.'’-]*\s+)+\p{Lu}/u;

/** The name of a part, which says nothing of the whole. */
const PART = /^(?:contents|foreword|introduction|section)\b[\s\d.]*$/i;

/** The boxes at the head of a report, and whom it says to ask. */
const FORM =
  /\b(?:contact officer|direct dial|e-?mail|enquiries|ext|phone|tel|telephone)\b|\b(?:agenda item|date|meeting|meeting of|report (?:for|of|to)|time|title|to|venue)\s*:|\b(?:date of meeting|report title|reason for decision|version control|for information only|notice of meeting|template)\b/i;

/** Whether a document's words, or its file's, can be the words of a link: no contact details, and nobody's name after "Lead officer". */
const showable = (text: string): boolean => !CONTACT.test(text) && !OFFICER.test(text) && !AUTHOR.test(text);

/** Letters set apart, as some covers are read: "S t a t e m e n t". */
const SPACED = /(?:(?<!\p{L})\p{L} ){4,}/u;

/** Words of a council's or a committee's name, which its papers open with. */
const LETTERHEAD = /\b(?:borough|chief executive|committee|council|county)\b/i;

const readable = (text: string): boolean => /\p{L}{3}/u.test(text);

const spaced = (text: string): string => text.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim();

/** A page's title without its place in a list of them, "Page 3 - * All policies *", or the site's address, which stands beside it. */
const pageTitle = (title: string): string =>
  title
    .replace(/^page \d+(?: of \d+)? - /i, "")
    .replace(/\s+[-–|] (?:www\.)?[\w-]+(?:\.[\w-]+)*\.gov\.(?:uk|wales|scot)$/i, "")
    .replace(/^[\s*]+|[\s*]+$/g, "");

/** What a number at the front counts, where it isn't the page's: "30 Year HRA Business Plan", "20 mph limits". */
const COUNTED = String.raw`(?:days?|hours?|key|miles?|minutes?|months?|mph|per|point|priorities|steps?|things|to|ways|weeks?|years?|yrs?)\b`;
const PAGE_NUMBER = new RegExp(String.raw`^(?:page \d+(?: of \d+)?(?: -)?|p a g e|more info|\d{1,3}(?= \p{L})(?! ${COUNTED}))\s*`, "iu");

/** How secret a document is: "OFFICIAL [Sensitive]". "PUBLIC" is one too, but not in "PUBLIC HEALTH ANNUAL REPORT" or "Public libraries". */
const MARKING = /^(?:OFFICIAL\b#?(?: \[[^\]]*\]| \d+)?|PUBLIC\b(?:#| \[[^\]]*\]| \d+|(?= \p{Lu}?\p{Ll})))\s+/u;

/** First words without what stands on every page: its number, how secret it is, the council's web address. */
const firstWords = (title: string): string =>
  title
    .replace(/^\(Public Pack\)\s*/i, "")
    .replace(/^[Tt]his (?:report is|document was classified as:?) /, "")
    .replace(MARKING, "")
    .replace(PAGE_NUMBER, "")
    .replace(/(?:https?:\/\/)?(?:www\.)?[\w-]+(?:\.[\w-]+)*\.(?:gov|llyw|nhs|org|parliament)\.(?:uk|cymru|wales|scot)\b/gi, "")
    .replace(/\s+(?:a report by:.*|(?:\d+ )*(?:contents|foreword)(?: introduction)?|page \d+(?: of \d+)?|\d\.)$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s*:+–-]+|[\s*:–-]+$/g, "");

/** What the "Subject:" box of a report says, as far as the next box. */
const subject = (title: string): string => /\bsubject:\s*(.+?)(?=\s+(?:author|contact|date|from|meeting|portfolio|purpose|report|to|wards?)\b[\p{L} ]*:|$)/iu.exec(title)?.[1]?.trim() ?? "";

const day = (year: string, month: string, date: string): string => formatDate("en", `${year}-${month}-${date}`);

/** A meeting's papers, as ModernGov heads them. */
const PACK = /^\(Public Pack\)\s*Agenda Document for (.+), (\d\d)\/(\d\d)\/(20\d\d)\b/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** How ModernGov ends a file's name: the meeting's day, its time and who met. It cuts a name off at about a hundred letters. */
const MEETING = /\s*(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day )?(\d\d)(?:st|nd|rd|th)?-([a-z]{3})-(20\d\d)(?: \d\d\.\d\d)?(?: (.+))?$/i;
const CUT = 95;

/** A file's name as words, or nothing where it holds none. */
function fileWords(url: URL): string {
  let name = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
  try {
    name = decodeURIComponent(name.replace(/\+/g, " "));
  } catch {
    // A name that can't be read back stays as it is.
  }
  if (/\.aspx?$/i.test(name)) return "";
  name = name.replace(/\.(?:pdf|docx?|od[pst]|pptx?|rtf|xlsx?|html?)$/i, "");
  const cut = name.length >= CUT;
  if (!name.includes(" ")) name = name.replace(/(?<!\d)-|-(?!\d)/g, " ");
  name = name.replace(/(?<=\d\d)_(?=\d\d)/g, "-").replace(/_/g, " ");
  const met = MEETING.exec(name);
  const month = met ? MONTHS.indexOf(met[2].toLowerCase()) + 1 : 0;
  if (met && month) {
    const on = day(met[3], String(month).padStart(2, "0"), met[1]);
    const paper = name.slice(0, met.index).trim();
    const body = met[4] ? `${met[4].trim()}${cut ? "…" : ""}` : "";
    if (body && /^(?:public|agenda) reports pack$/i.test(paper)) return `${body}, ${on} (papers)`;
    if (body && /^(?:printed )?minutes$/i.test(paper)) return `${body}, ${on} (minutes)`;
    name = `${paper}, ${on}`;
  }
  name = name
    // The council's own number in front, "2600016 - " or "3. ", and what an editor adds behind, "FINAL", "v2". A year in
    // front and the number of an appendix or a part stay: without them two documents would have one name.
    .replace(/^(?:\d{1,2}\. ?|(?!(?:19|20)\d\d(?:-\d\d(?:\d\d)?)? )(?=\S*\d{4})[A-Z\d.]+(?: -)? +)(?=[\p{L}\d])/u, "")
    .replace(/(?:\s+(?:accessible|eng|english|final|web|v\d+(?:\.\d+)?|(?<!\b(?:annexe?|app(?:endix|x)?|area|book|chapter|item|no|number|option|part|period|phase|quarter|schedule|section|sheet|stage|table|tier|vol(?:ume)?|zone) )\d|-))+$/i, "")
    .replace(/\b20(\d\d)(?:20)?(\d\d)\b/g, (years, a: string, b: string) => (Number(b) === Number(a) + 1 ? `20${a}-${b}` : years))
    .replace(/\s+/g, " ")
    .trim();
  return readable(name.replace(/\S*\d\S*/g, "")) && name.includes(" ") ? name[0].toUpperCase() + name.slice(1) : "";
}

/** The site a page or a document is on: "gov.uk", "democracy.example.gov.uk". */
export const siteOf = (url: string | null): string | null => (url && URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : null);

export function sourceName({ title, url }: { title: string; url: string | null }): string {
  const given = spaced(title);
  if (!url || !URL.canParse(url)) return pageTitle(given);
  const at = new URL(url);
  const called = fileWords(at);
  const file = showable(called) ? called : "";
  const document = /\.(?:pdf|docx?|od[pst]|pptx?|rtf|xlsx?|as[ph]x)$|\/(?:assets|docs|documents?|downloads?|files?|getmedia|media)\/|\/download$/i.test(at.pathname);
  const clear = readable(given) && !CONTACT.test(given) && !PART.test(given);
  if (!document) return clear ? pageTitle(given) : file || `A page on ${siteOf(url)}`;

  const pack = PACK.exec(given);
  if (pack) return `${pack[1]}, ${day(pack[4], pack[3], pack[2])} (papers)`;
  const briefing = /\bcommonslibrary\.parliament\.uk Research Briefing,? (\d{1,2} \p{L}+ 20\d\d)/u.exec(given);
  if (briefing) return `House of Commons Library briefing, ${briefing[1]}`;

  if (/\((?:papers|minutes)\)$/.test(file)) return file;
  const about = subject(given);
  if (about && showable(about)) return about;

  const words = firstWords(given);
  const usable = clear && showable(words) && readable(words) && !PART.test(words) && !FORM.test(given) && !SPACED.test(given);
  if (usable && (KIND.test(words) || (words.split(" ").length >= 4 && !LETTERHEAD.test(words)))) return words;
  if (file && (!usable || KIND.test(file))) return file;
  return usable ? words : `A document on ${siteOf(url)}`;
}
