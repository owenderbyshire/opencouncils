/** The first sentence of a summary's overview: a plain one where the check removed the model's own, and a mended one where what is left starts mid-thought. */
import { formatDate } from "../../src/i18n/format";
import { welshCommitteeName } from "../../src/lib/committees";
import { splitSentences } from "../../src/lib/summary";

/** Names of bodies that meet, as against "Licensing", or one person's decisions. */
const BODY = /\b(?:assembly|association|authority|board|body|cabinet|commission|committees?|conference|council|court|executive|forum|group|network|panel|partnership|sub-?committee|team|trust|bwrdd|cabinet|cyd-?bwyllgor|cyngor|fforwm|gr[wŵ]p|panel|pwyllgor|is-?bwyllgor)\b/iu;
/** A person's decisions, or a procedure's: "Cabinet Member for Housing", "Portfolio Holder Decisions", "Urgency procedure". */
const NOT_A_MEETING = /\b(?:cabinet members?|executive members?|portfolio holders?|lead members?|leader|decisions?|decision[- ]making|delegated|urgency|officers?)\b/i;

/**
 * The plain first sentence an overview gets when the check removes its own:
 * "The Planning Committee met in October 2026." and "Cyfarfu'r Pwyllgor
 * Cynllunio ym mis Hydref 2026." Only the year is a figure, and the
 * committee's name is in the papers' header, so the sentence passes the
 * check if it is run again. Where the council files decisions made by one
 * person, or gives a name that isn't a body's ("Licensing"), the sentence
 * leaves the name out: the page has it as its heading.
 */
export function openingFor(committeeEn: string, committeeCy: string | null, date: string): { en: string; cy: string } {
  const month = { en: formatDate("en", date, "month"), cy: formatDate("cy", date, "month") };
  if (NOT_A_MEETING.test(committeeEn) && !/\b(?:committee|panel|board|sub-?committee)\b/i.test(committeeEn))
    return { en: `These decisions were made in ${month.en}.`, cy: `Gwnaed y penderfyniadau hyn ym mis ${month.cy}.` };
  if (!BODY.test(committeeEn)) return { en: `This meeting was held in ${month.en}.`, cy: `Cynhaliwyd y cyfarfod hwn ym mis ${month.cy}.` };
  const en = committeeEn.trim().replace(/^the\s+/i, "");
  // The council's Welsh name, or the standard one for a committee every council has ("Council" is "Cyngor llawn").
  const cy = (committeeCy?.trim() || welshCommitteeName(committeeEn) || committeeEn.trim()).replace(/^(y|yr|the)\s+/i, "");
  return { en: `The ${en} met in ${month.en}.`, cy: `Cyfarfu'r ${cy} ym mis ${month.cy}.` };
}

/** Whether an English sentence is one of the plain openings above. */
export const isPlainOpening = (sentence: string): boolean =>
  /^(?:The .{3,160} met|These decisions were made|This meeting was held) in [A-Z][a-z]+ \d{4}\.$/.test(sentence);

/**
 * English openings that plainly lean on a sentence before them: "It also…",
 * "They then…", "It granted…", "The other two…", "However, …". Kept narrow so
 * an overview that could stand on its own is never touched: impersonal uses
 * such as "It was agreed…" or "It seemed…" don't count, nor does "Its…".
 */
const MID_THOUGHT = [
  /^(It|They)\s+(also|then|too|further|again|additionally|subsequently)\b/,
  /^(It|They)\s+(?!(?:seemed|appeared|emerged|followed|remained|transpired|needed)\b)[a-z]+ed\b/,
  /^The others?\b/,
  /^(Also|However|Then|Furthermore|Additionally|In addition|Meanwhile),\s/,
];

/**
 * A Welsh plain opening written with the committee's English name before
 * openingFor looked up the standard Welsh one ("Cyfarfu'r Council ym mis Medi
 * 2026."), with the Welsh name put in. Anything else is left as it is.
 */
export function withWelshOpeningName(cy: string, committeeEn: string, opening: { cy: string }): string {
  const wrong = `Cyfarfu'r ${committeeEn.trim().replace(/^(y|yr|the)\s+/i, "")} ym mis `;
  const at = opening.cy.indexOf(" ym mis ");
  const right = at === -1 ? "" : opening.cy.slice(0, at + " ym mis ".length);
  if (!right || right === wrong || !cy.startsWith(wrong)) return cy;
  return right + cy.slice(wrong.length);
}

/** Whether an English overview's first sentence plainly depends on one before it. */
export function startsMidThought(en: string): boolean {
  const first = splitSentences(en)[0]?.trim() ?? "";
  return MID_THOUGHT.some((re) => re.test(first));
}

/**
 * Mends a stored overview that starts mid-thought, written before the job
 * replaced removed openings (withStandAloneOpening). The English decides:
 * when it plainly starts mid-thought, both languages get the plain opening.
 * Where the Welsh kept a first sentence the English lost (it has one sentence
 * more), that sentence goes, so the two stay in step. Applied twice, it
 * changes nothing the second time.
 */
export function withOpeningIfMidThought(
  o: { en: string; cy: string },
  opening: { en: string; cy: string },
): { en: string; cy: string; added: boolean } {
  if (!startsMidThought(o.en)) return { ...o, added: false };
  const e = splitSentences(o.en);
  const c = splitSentences(o.cy);
  const cy = c.length === e.length + 1 ? c.slice(1) : c;
  return { en: [opening.en, ...e].join(" "), cy: cy.length ? [opening.cy, ...cy].join(" ") : o.cy, added: true };
}
