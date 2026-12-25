/**
 * Agenda items as people want to see them: without the routine items every
 * meeting has, and without titles shouted in capitals.
 */

const ROUTINE =
  /^(apolog|to receive (any )?declarations?\b|any (other )?items? (of business )?(that|which) the chair|ymddiheur|attendance and apologies|attendance by reserve members|declaration|disclosures? of|whipping declarations?|datgan|minutes?\b|previous minutes\b|cofnod|to (approve|confirm|receive|sign)\b(?!.*\brecommendations?\b).*\b(minutes|record)|urgent\b(?! (care|treatment)\b)|any other business|exclusion\b|gwahardd|announcements?|cyhoeddiadau|chair'?s?\b|(vice[- ]?)?chair(man|person)?\b|is-?gadeirydd|cadeirydd|elect(ion of)?\b(?! (?:the |a )?(?:new )?(?:council )?(?:leader|(?:lord )?mayor|provost)\b)|forward work ?programme|work ?programme|rhaglen waith|date of (the )?next|matters arising|welcome|croeso|introductions?\b(?! (?:of|to)\b)|items? (for|of) (urgent|information|deferral|withdrawal)|part (\d+|[a-d]|[ivx]+)\b|rhan (\d+|[a-d])\b|access to meetings|simultaneous translation|cyfieithu|live event|webcast|livestream|presenoldeb|action (sheet|log|tracker)|housekeeping|exempt\b(?! accommodation\b)|exemption of (the )?(press|public)|confidential\b(?! reporting\b)|to note the|scrutiny adviser|questions? (from|by) (the )?public\b|public questions?|public (open )?forum|agenda\.?$|agenda (and|&) (reports|papers)$|agenda[\s-]+part\b|confirmation of (the )?minutes|absence of members|public notice$|forward plan( of key decisions)?$|(the )?decision planner$|referrals?$|matters referred\b|items recommended to\b|recommendations to (full )?council$|(cabinet )?key decisions$|questions from members\b|termination of (the )?meeting|order of proceedings|outstanding minutes list|admission of the (public|press)|(public and press|press and public)$)/i;

/** The same, under the names other councils give them. Only as the whole title: "Petition: a crossing for School Lane" is business. */
const ROUTINE_ALONE =
  /^(petitions?|deputations?|(petitions?|deputations?) (and|&) (petitions?|deputations?)|(public|member'?s?|members'|councillors?'?) (participation|speaking|statements?|questions?|question time)|questions?( time)?|questions (by|from) (members|councillors)|order of business|(date|dates)( and times?)? of (the )?(next|future) meetings?|thought for the day|prayers?|appointment of (a |the )?(convener|chair(man|person)?)|(the )?(lord mayor|mayor|leader|provost|convener|official|civic)('?s)? (announcements?|communications?)|((overview (and|&) )?scrutiny|cabinet|committee|forward)? ?(committee )?(work|forward) (plan|programme)|to receive (any )?apologies.*|to consider any "?call[- ]?ins"?|forthcoming items)( \(.*\))?\.?$/i;

/** A committee's list of what it means to look at, whatever the council calls it. The highways team's own work programme is business. */
const LOOKING_AHEAD =
  /^(?!.*\b(?:strategy|training)\b)(?:to (?:review|consider|note|agree|approve|receive) )?(?:the )?(?:(?:[\w'&,/-]+ ){0,6}(?:committee|commission|panel|board|scrutiny|select|cabinet|executive|council)(?:'s|s'|s)?(?: [\w'&,/-]+){0,3} )?(?:draft |latest |current )?(?:(?:forward )?work ?(?:programme|plan)s?|forward (?:work |decisions? )?(?:plan|programme)s?)\b(?: (?:of (?:executive|cabinet|forthcoming|key (?:and non-key )?decisions)|relating to the committee|for (?:the )?(?:\d|future|audit|overview|scrutiny)|action|update|report|and|[-–—(]|\d)|[-–—:,(]|\.?$)/i;

const ROUTINE_ANYWHERE =
  /\b(declarations? of (personal|prejudicial )?(and prejudicial )?interests?|to (approve|confirm|sign)( as a correct record)? the (minutes|decision record)|approval of (the )?minutes|exclusion of (the )?(press and )?public|exclude the (press|public)\b|(press|public) (and|&) (press|public) (be|are to be) excluded|the public may be excluded|(containing|consideration of) (exempt|confidential)|(taken|held|considered) in private|not for publication|urgent (items|business|matters)|forward work ?programme)\b|^(private|restricted) (business|items?|session)\b/i;

/**
 * A label that every meeting has, with a subject after it: "Urgent Item - Household Energy Payment Policy 2027". The
 * label alone is routine. The subject is business, unless it only says what the label is for.
 */
const LABELLED =
  /^(?:urgent\b[^-–—:]{0,40}?|matters referred\b[^-–—:]{0,80}?|exempt|items? for information)\s*(?: [-–—] |: | (?:relating to|regarding|concerning|on) )\s*(?!(?:to|any|if|items?|none|nil|such|part|by|local government|section|appendix|access|minutes?|update|report of|these|there|the (?:chair|mayor|council|committee)|none)\b|\d)(?=\S+ \S+)/i;

/**
 * The number a council gives its own report, by the committee it goes to:
 * Norwich's "CAB/26/046 - Budget monitoring". It tells a reader nothing, and
 * it hid what the item was about. The committees are named here because a
 * planning application's number can look the same, and people look those up.
 */
const REPORT_NUMBER = /^(CAB|COU|AUD|SCR|CEEEP)\/\d{2}\/\d{3}(?!\d)\s*[-–:]?\s+(?=\S)/;

/** Strips "1.", "Item 4 -", "4a)" and a council's own report number from the front of a title. */
export function stripNumber(title: string): string {
  return title
    .trim()
    // Not the start of a reference such as "25/02001/FUL", a year such as
    // "2026-27 Budget" or an address such as "10-12 High Street".
    .replace(/^(item\s+)?\d{1,3}[a-z]?(\.\d+)?(?![\d/])(?!\s*[-–/]\s*\d)[.):]?\s*[-–:]?\s*/i, "")
    .replace(REPORT_NUMBER, "")
    .trim();
}

/** Routine items that every meeting has and that don't tell anyone what the meeting is about. */
export function isRoutineItem(title: string): boolean {
  const t = stripNumber(title).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
  if (!t) return true;
  if (LABELLED.test(t)) return false;
  return ROUTINE.test(t) || ROUTINE_ANYWHERE.test(t) || ROUTINE_ALONE.test(t) || LOOKING_AHEAD.test(t);
}

const LAST_MINUTES =
  /^(?:(?:exempt|restricted|unrestricted|confidential|open|closed|draft|public|private|non-exempt|the)[\s/&-]*)*(?:minutes\b|minute(?: of\b|\.?$)|cofnodion\b)|\b(?:take|receive|consider|agree|sign|approve|confirm|note)\b[^.]{0,30}\bthe (?:\w+ ){0,2}minutes\b|\b(?:confirmation|approval|consideration) of (?:\w+ ){0,3}minutes?\b/i;

/** A meeting agreeing the minutes of the one before it: "Minutes", "To approve the minutes of 3 June", Scotland's "Minute of meeting". */
export const agreesMinutes = (title: string): boolean => LAST_MINUTES.test(stripNumber(title));

const SMALL = new Set("a an and as at by for from in into of on or the to with via under over per vs".split(" "));

/**
 * A word in capitals given a capital where a word or part of one begins:
 * "MID-TERM" to "Mid-Term", "'MINDED" to "'Minded". After an apostrophe only
 * in a name such as O'Brien or D'Arcy, so "COUNCIL'S" becomes "Council's".
 */
function titleWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/(^|[-(/])(['‘]?)([a-z])/g, (_, before: string, quote: string, letter: string) => before + quote + letter.toUpperCase())
    .replace(/(^|[-(/'‘])([DLMO]['’])([a-z])(?=[a-z])/g, (_, before: string, initial: string, letter: string) => before + initial + letter.toUpperCase());
}

/**
 * A title in capitals given ordinary capitals ("QUESTION FROM COUNCILLOR
 * TYSSUL EVANS" to "Question from Councillor Tyssul Evans"). Each word gets a
 * capital so names stay right; small words don't; two-letter words and short
 * words in brackets stay in capitals, as they are usually abbreviations.
 * Mixed-case titles are left alone.
 */
export function tidyTitle(title: string): string {
  // A lone full stop at the end ("Public Open Forum.") reads badly when titles are joined.
  const t = stripNumber(title)
    .replace(/\s+/g, " ")
    .replace(/(?<![.\s][A-Za-z])\.$/, "");
  const letters = t.replace(/[^A-Za-z]/g, "");
  if (letters.length < 6 || letters !== letters.toUpperCase()) return t;
  let inBrackets = false;
  return t
    .split(" ")
    .map((w, i) => {
      const opens = w.startsWith("(");
      if (opens) inBrackets = true;
      const bare = w.replace(/[^A-Za-z]/g, "");
      let out: string;
      // References and codes ("25/02001/FUL", "2026/27") stay as written.
      if (/\d/.test(w)) out = w;
      else if (bare.length === 2 && !/['’]/.test(w) && !SMALL.has(bare.toLowerCase()) && !/^(IS|IT|BE|WE|HE|NO|SO|UP|US|MY|DO|GO|IF)$/.test(bare)) out = w;
      else if (inBrackets && bare.length <= 5) out = w;
      else if (i > 0 && SMALL.has(bare.toLowerCase())) out = w.toLowerCase();
      else out = titleWord(w);
      if (w.endsWith(")")) inBrackets = false;
      return out;
    })
    .join(" ");
}

/**
 * Raw minute text made easier to read: letters spaced out for emphasis
 * ("T H A T") joined up again. Nothing else changes.
 */
export function tidyMinute(text: string): string {
  return text.replace(/\b[A-Z](?: [A-Z]){2,}\b/g, (m) => m.replace(/ /g, ""));
}

/**
 * The opening of a long text, cut at the end of a word, for a list that shows a few lines of it. Styling alone hides
 * the rest from the eye, but the page still carries every letter: one council's minute, 52,000 letters long, came to
 * 160 KB on a page that showed three lines of it.
 */
export function opening(text: string, letters = 400): string {
  if (text.length <= letters) return text;
  const cut = text.slice(0, letters + 1);
  const end = cut.search(/\s\S*$/);
  return `${(end > 0 ? cut.slice(0, end) : cut.slice(0, letters)).trimEnd()}…`;
}

/**
 * A long text in two parts, for a page that shows the first and keeps the second for a reader who asks. Nothing is left
 * out, and the first part ends where a line does, or else a sentence.
 */
export function inTwo(text: string, letters = 1200): [string, string | null] {
  if (text.length <= letters * 1.5) return [text, null];
  const start = text.slice(0, letters);
  const line = start.lastIndexOf("\n");
  const sentence = start.lastIndexOf(". ") + 1;
  let at = line > letters / 3 ? line : sentence > 0 ? sentence : letters;
  // A line that introduces the next one goes with it: "The reasons are:".
  const intro = text.slice(0, at).search(/\n[^\n]+:\s*$/);
  if (intro > letters / 3) at = intro;
  return [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
}
