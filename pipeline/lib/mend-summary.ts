/**
 * Puts a written summary right without writing it again: no AI and no cost.
 *
 * - The minutes held may be of a meeting's routine items alone, or a form nobody has filled in (src/lib/minuted.ts).
 *   Such a summary can say what was proposed, never what was decided.
 * - What the model says about its papers goes: "No minutes have been published for this meeting." We know only what we
 *   hold, and those minutes were on the council's website, as a document. A sentence that tells the reader where a
 *   decision is ("set out in an appendix…") stays.
 * - An overview whose first sentence the check removed (pipeline/lib/grounding.ts) began with its second: "It also
 *   approved…", or "The choice followed a staff poll". That first sentence held the main point, so it gets one from the
 *   summary's own lines, which the check has passed.
 *
 * The same rules make a new summary (buildContent) and mend the stored ones. Applied twice, they change nothing more.
 */
import { agreesMinutes, isRoutineItem, opening, tidyTitle } from "../../src/lib/agenda";
import { businessMinuted, isAside, isBlankForm, type ItemMinute } from "../../src/lib/minuted";
import { saysNone, saysOnlyNone, splitSentences, type MeetingSummaryContent } from "../../src/lib/summary";
import { isPlainOpening, startsMidThought } from "./openings";

interface Both {
  en: string;
  cy: string;
}

type Line = MeetingSummaryContent["items"][number];

/* -------------------------------------------------------------------------- */
/* What the model says about its papers                                       */
/* -------------------------------------------------------------------------- */

const PAPER = String.raw`(?:minutes?|reports?|papers?|documents?|text|material|copy)`;
const GIVEN = String.raw`(?:provided|supplied|available (?:to|for) this summary|available here|(?:among|in|included in|part of|set out in) the ${PAPER} (?:provided|supplied|available))`;
/** That minutes or reports aren't out. The model can't know. */
const UNPUBLISHED = [
  new RegExp(String.raw`\bno (?:\w+ ){0,2}?${PAPER}\b[^.;]*?\b(?:been|were|was|is|are) (?:yet )?(?:published|produced)\b`, "i"),
  new RegExp(String.raw`\b${PAPER}\b[^.;]*?\b(?:has|have|had) not (?:yet )?been published\b`, "i"),
  /\b(?:has|have) not yet published (?:its |the |any )?minutes\b/i,
];
/** That the model wasn't given a paper, or a recommendation, in the words it has for it. */
const NOT_GIVEN = [
  new RegExp(String.raw`\bno (?:\w+ ){0,3}?(?:${PAPER}|recommendations?|proposal)\b(?:(?!because\b)[^.;])*?\b(?:${GIVEN}|available)\b`, "i"),
  new RegExp(String.raw`\b(?:${PAPER}|recommendations?)\b(?: itself| themselves)?(?:[\w' ]{0,60}?)(?:, (?:which|but (?:it|they|that|those)) )? ?\b(?:is|are|was|were) not (?:\w+ )?${GIVEN}`, "i"),
  new RegExp(String.raw`\b${PAPER} provided (?:do(?:es)? not|gives? no)\b[^.;]*\brecommendations?\b`, "i"),
  /\b(?:given in the input|available for this summary)\b/i,
  new RegExp(String.raw`^(?:which )?(?:is|are|was|were) not (?:\w+ )?${GIVEN}`, "i"),
];
/** That a paper stops short. It is we who cut the longest before the model reads them. */
const CUT_SHORT = new RegExp(
  String.raw`\b${PAPER} (?:(?:provided|supplied|available) )?(?:(?:stops?|ends?) (?:part|mid|before|abruptly|short|at item)|breaks? off|cuts? off|(?:is|are|was|were) cut (?:short|off))|\b${PAPER} (?:provided|supplied|available) covers? (?:only )?items\b`,
  "i",
);
/** What the model left out of its own summary. The page lists the meeting's whole agenda. */
const OWN_WORK = /\b(?:this summary|(?:so|but|and) (?:it|they|these|those|that \w+(?: \w+)?) (?:is|are) left out|not (?:summarised|described|covered) here|items? (?:is|are) not summarised)\b/i;
/** Where the reader can look for what is missing, or why it can't be seen. That is worth saying. */
const ELSEWHERE = /\b(?:appendi(?:x|ces)|annex(?:es)?|schedule|attached|decision notice|exempt|restricted|confidential|private|part b)\b/i;

const aboutThePapers = (s: string): boolean =>
  OWN_WORK.test(s) || CUT_SHORT.test(s) || UNPUBLISHED.some((re) => re.test(s)) || (!ELSEWHERE.test(s) && NOT_GIVEN.some((re) => re.test(s)));

/** What is left says it as the pages do: "the minutes provided" were given to the model, and to a reader they are the ones we hold. */
const PROVIDED = {
  en: new RegExp(String.raw`\b(the ${PAPER}) (?:provided|supplied|available)(?=[.,;:)]|$| (?:records?|do(?:es)?|gives?|says?|names?|contains?|includes?|shows?|lists?|is|are)\b)`, "gi"),
  cy: /\b((?:cofnod(?:ion)?|papurau|dogfennau|adroddiad(?:au)?|deunydd|testun|copi)) a ddarparwyd\b/gi,
};
const asHeld = (text: Both): Both => ({ en: text.en.replace(PROVIDED.en, "$1 we hold"), cy: text.cy.replace(PROVIDED.en, "$1 we hold").replace(PROVIDED.cy, "$1 sydd gennym") });

const wordCount = (s: string) => s.trim().split(/\s+/).length;
const CLAUSE = /[,;] (?=(?:and|but|so|because|as|although|though|which|while)\b)/g;

/** A sentence without its talk of papers: the part before it where that says something, otherwise null. */
function withoutPapers(sentence: string): string | null {
  if (!aboutThePapers(sentence)) return sentence;
  const starts = [...sentence.matchAll(CLAUSE)].map((m) => m.index).reverse();
  const at = starts.find((i) => !aboutThePapers(sentence.slice(0, i)));
  return at !== undefined && wordCount(sentence.slice(0, at)) >= 4 ? `${sentence.slice(0, at)}.` : null;
}

/**
 * Outside Wales the second language is the English again. For a Welsh council the two run sentence for sentence, so one
 * goes from both, whole: what is left of a cut sentence couldn't be matched in the Welsh.
 */
function tidied(text: Both): Both {
  const en = splitSentences(text.en);
  if (text.cy.trim() === text.en.trim()) {
    const kept = en.map(withoutPapers).filter(Boolean).join(" ");
    return asHeld({ en: kept, cy: kept });
  }
  const cy = splitSentences(text.cy);
  if (en.length !== cy.length) return text;
  const stay = en.map((s) => !aboutThePapers(s));
  return asHeld({ en: en.filter((_, i) => stay[i]).join(" "), cy: cy.filter((_, i) => stay[i]).join(" ") });
}

/* -------------------------------------------------------------------------- */
/* An overview that lost its first sentence                                   */
/* -------------------------------------------------------------------------- */

const SHORT_FORMS = /\b(?:No|Nos|St|Dr|Mr|Mrs|Ms|Cllrs?|Rev|Ltd|para|paras|App|ref|e\.g|i\.e|vs|p|pp)\.$/i;

/** The first sentence, whole: "Order 2026 No. 01 was confirmed." isn't two. */
export function firstSentence(text: string): string {
  const parts = splitSentences(text);
  let out = parts[0] ?? "";
  for (const next of parts.slice(1)) {
    if (!SHORT_FORMS.test(out) && !/^[a-z0-9]/.test(next)) break;
    out += ` ${next}`;
  }
  return out;
}

/** Words that say little of what a line is about: the small ones, the council's own bodies, and what every meeting does. */
const COMMON = new Set(
  "that this with from which were have been their they them also than then into over under between about after before other others council councils committee committees cabinet board panel executive member councillor noted note agreed agree approved approve approval resolved decided recommended recommend endorsed considered received report meeting year 2024 2025 2026 2027 2028".split(" "),
);
const telling = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\d][\p{L}\d'’/-]{3,}/gu) ?? [])
      .map((w) => w.replace(/['’]s?$/, "").replace(/ies$/, "y").replace(/([^s])s$/, "$1"))
      .filter((w) => !COMMON.has(w)),
  );
/** Whether a text's telling words are mostly in another. */
function saidIn(text: string, by: string): boolean {
  const words = [...telling(text)];
  const there = telling(by);
  return words.filter((w) => there.has(w)).length >= words.length / 2;
}

/** What a committee does with most reports, and with any minutes: never the meeting's main point while it decided something. */
const ONLY_HEARD = /^(?:the |a |an )?(?:[\w&'’-]+ ){0,6}?(?:noted|received|considered|thanked|welcomed|heard|discussed|acknowledged|reviewed|gave)\b|\bthe minutes of\b/i;
/** "The Committee raised no issues", "identified no recommendations". */
const NOTHING_CAME = /\b(?:identified|made|raised|had|recorded|took|offered) no\b/i;

/*
 * What a sentence leans on. "It approved…" needs only the committee's name before it, and "It also approved…" one more
 * decision. The others make sense only once the reader knows what the meeting was about.
 */
const COMMITTEE = "cabinet|council|committee|sub-?committee|board|panel|executive|commission|forum|group|authority|partnership|members?|councillors?|officers?|chair\\w*|leader|mayor|meeting";
/** "It approved most of these", "Both reports were noted". */
const OF_SEVERAL = /\b(?:these|those|both|each|all (?:of them|were|was)|most of|them|the (?:two|three|four|five|six|seven|eight|nine|other|others|remaining|rest))\b/i;
const OF_ONE = [
  // "Members are minded to refuse it", "It plans for 4,500 homes".
  /\b(?:it|him|her|his|its)\b/i,
  // "The choice followed a recent staff poll".
  new RegExp(String.raw`^(?:The|This|That) (?!(?:[\w&'’-]+ ){0,5}?(?:${COMMITTEE})\b)`),
  // "Councillors approved the draft document after noting that the plan had passed": which plan?
  /\bthe (?:application|appeal|grant|licence|motion|plan|policy|proposals?|report|review|scheme|strategy)\b(?! (?:of|on|for|from|by|to|at|about|setting|with|that|which|in|under|as)\b)/i,
];
/** "A call-in is a request that…", "Scrutiny committees review…": the explanation of a word that has gone. */
const EXPLAINS = /^(?:An? )?[A-Z][\w' -]{1,40}? (?:is|are|means?) (?:an?|the|when|where|money|spending)\b|^Scrutiny committees\b/;
/** "It approved…", "and it set…": the committee, whose name comes first. */
const ITS_ACT = /\b(?:it|they) (?=(?:also |then |too |further |again |unanimously |formally |jointly )*(?:[a-z]+(?:ed|t|ld)|did|took|made|gave|heard|began|chose|said|saw|was told)\b)/gi;

const NAME_LETTERS = 120;
const POINT_LETTERS = 340;
/** "Voting was unanimous." isn't the meeting's main point. */
const POINT_WORDS = 6;
const NAMED = 4;

const lower = (s: string) => s.replace(/^(The|It|A|An|This|These|Members|Councillors|Officers)\b/, (w) => w.toLowerCase());
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const named = (s: string) => opening(s.trim().replace(/[.:;]+$/, ""), NAME_LETTERS);

interface Point {
  /** The item, in a few words. */
  name: Both;
  /** What was decided on it: the line's own sentence, and as it stands in an overview, after the item's name where it doesn't say what it is about. */
  decided: { said: string; text: Both } | null;
}

/** A line's first sentence, up to its list where it has one: "Cabinet approved the sale of four sites, with conditions: (1)…". */
function pointSentence(text: string): string {
  const s = firstSentence(text);
  return s.length <= POINT_LETTERS || !s.includes(": ") ? s : `${s.slice(0, s.indexOf(": "))}.`;
}

function pointOf(line: Line | undefined, title: string): Point {
  const name = { en: named(line?.headlineEn || title), cy: named(line?.headlineCy || line?.headlineEn || title) };
  const en = pointSentence(line?.decidedEn ?? "");
  const cy = pointSentence(line?.decidedCy ?? "");
  if (!en || !cy || saysNone(en) || NOTHING_CAME.test(en) || en.length > POINT_LETTERS || wordCount(en) < POINT_WORDS) return { name, decided: null };
  if (saidIn(line?.headlineEn || title, en)) return { name, decided: { said: en, text: { en, cy } } };
  const after = (n: string, sentence: string, low: string) => (/[:?!]/.test(n) ? `${n}. ${sentence}` : `${n}: ${low}`);
  const text = after(name.en, en, lower(en));
  // Outside Wales the second language is the English again.
  return { name, decided: { said: en, text: { en: text, cy: en === cy ? text : after(name.cy, cy, lowerFirst(cy)) } } };
}

const AGENDA = { en: "On the agenda: ", cy: "Ar yr agenda: " };
const OTHERS = { en: "and others", cy: "ac eraill" };
/** The meeting's items by name, the first few of them. No count: an item can have no line in the summary. */
function onTheAgenda(points: readonly Point[], welsh: boolean): Both {
  const list = (lang: "en" | "cy") => {
    const few = points.slice(0, points.length === NAMED + 1 ? NAMED + 1 : NAMED).map((p) => p.name[lang]);
    const text = `${AGENDA[lang]}${few.join("; ")}${points.length > few.length ? `; ${OTHERS[lang]}` : ""}`;
    return text.endsWith("…") ? text : `${text}.`;
  };
  const en = list("en");
  return { en, cy: welsh ? list("cy") : en };
}

const ALSO = { en: /^(It|They) (?:also|then|too) /, cy: / hefyd\b/ };

/**
 * An overview that begins with the plain opening, or mid-thought, given what it lost. That is the first decision of
 * the meeting that the rest of it doesn't mention or, where the rest leans on something already named, the names of the
 * meeting's items.
 */
function withMainPoint(o: Both, points: readonly Point[], plain: Both, lostFirst: boolean): Both {
  const en = splitSentences(o.en);
  const cy = splitSentences(o.cy);
  if (en.length !== cy.length) return o;
  const opens = en.length > 0 && isPlainOpening(en[0]);
  if (en.length && !opens && !lostFirst && !startsMidThought(o.en)) return o;
  const rest = { en: en.slice(opens ? 1 : 0), cy: cy.slice(opens ? 1 : 0) };
  const said = rest.en.join(" ");
  const start = rest.en[0] ?? "";
  const after = { en: said, cy: rest.cy.join(" ") };
  const whole = (added: Both | null, then: Both = after) => ({
    en: [plain.en, added?.en, then.en].filter(Boolean).join(" "),
    cy: [plain.cy, added?.cy, then.cy].filter(Boolean).join(" "),
  });
  // Mended before, or it names the agenda itself.
  if (/^(?:On the agenda: |The agenda )/.test(said) || points.some((p) => p.decided && said.startsWith(p.decided.text.en))) return whole(null);

  const decided = points.filter((p) => p.decided);
  const real = decided.filter((p) => !ONLY_HEARD.test(p.decided!.said));
  const isFresh = (p: Point) => !saidIn(p.name.en, said) && !saidIn(p.decided!.said.split(" ").slice(0, 14).join(" "), said);
  if (!start) return whole(real[0]?.decided?.text ?? (points.length ? onTheAgenda(points, plain.cy !== plain.en) : null));

  const bare = start.replace(ITS_ACT, "");
  const leansOnOne = OF_ONE.some((re) => re.test(bare));
  if (leansOnOne || OF_SEVERAL.test(bare) || EXPLAINS.test(start)) {
    // The one decision it can be about.
    const about = OF_SEVERAL.test(bare) || EXPLAINS.test(start) ? [] : points.length === 1 && real.length === 1 && !saidIn(start, real[0].decided!.said) ? real : real.filter(isFresh);
    return whole(about.length === 1 ? about[0].decided!.text : points.length ? onTheAgenda(points, plain.cy !== plain.en) : null);
  }
  const lost = real.find(isFresh) ?? (ALSO.en.test(start) ? decided.find(isFresh) : undefined);
  if (lost) return whole(lost.decided!.text);
  if (!ALSO.en.test(start)) return whole(null);
  // Nothing came before it after all.
  const alone = said.replace(ALSO.en, "$1 ");
  return whole(null, { en: alone, cy: o.cy === o.en ? alone : after.cy.replace(ALSO.cy, "") });
}

/* -------------------------------------------------------------------------- */

export interface MeetingForSummary {
  items: readonly (ItemMinute & { id: number })[];
  /** The plain first sentence (openingFor). */
  opening: Both;
}

/** A summary as it should read, from what we hold of the meeting. */
export function mendSummary(summary: MeetingSummaryContent, meeting: MeetingForSummary): MeetingSummaryContent {
  const { items } = meeting;
  const itemOf = new Map(items.map((i) => [Number(i.id), i]));
  const titleOf = new Map(items.map((i) => [Number(i.id), tidyTitle(i.title)]));
  const wasMinutes = summary.mode !== "preview";
  const minutes = wasMinutes && businessMinuted(items);
  const lines = (summary.items ?? []).flatMap((line): Line[] => {
    const item = itemOf.get(Number(line.agendaItemId));
    const held = !!item?.minutes && !isBlankForm(item.minutes);
    const why = tidied({ en: line.whyEn ?? "", cy: line.whyCy ?? "" });
    const proposed = tidied({ en: line.proposedEn ?? "", cy: line.proposedCy ?? "" });
    const decided = saysOnlyNone(line.decidedEn) ? { en: "", cy: "" } : asHeld({ en: line.decidedEn ?? "", cy: line.decidedCy ?? "" });
    const known = minutes && held;
    // Written from the minutes of a routine item: nothing was proposed under it.
    if (wasMinutes && !minutes && (!item || isAside(item.title))) return [];
    // Nothing known of it but its name, which the agenda has: no minute, or the check took out all that was said.
    if (wasMinutes && !(known && decided.en) && !why.en && !proposed.en) return [];
    return [
      {
        ...line,
        decidedEn: known || !wasMinutes ? decided.en : "",
        decidedCy: known || !wasMinutes ? decided.cy : "",
        whyEn: why.en,
        whyCy: why.cy,
        ...(line.proposedEn === undefined ? {} : { proposedEn: proposed.en, proposedCy: proposed.cy }),
      },
    ];
  });
  const was = { en: summary.overviewEn ?? "", cy: summary.overviewCy ?? "" };
  const overview = tidied(was);
  const isBusiness = (title: string) => !isRoutineItem(title) && !agreesMinutes(title);
  const lineOf = new Map<number, Line>();
  // An item can have two lines, one of them empty.
  for (const l of lines) if (!lineOf.get(Number(l.agendaItemId))?.decidedEn) lineOf.set(Number(l.agendaItemId), l);
  // A summary's lines are the model's choice of what mattered. One that has lost some of them has the agenda's own items.
  const titled = items.map((i) => ({ line: lineOf.get(Number(i.id)), title: titleOf.get(Number(i.id)) ?? "" })).filter((i) => isBusiness(i.title));
  const covered = titled.filter((i) => i.line);
  const points = (covered.length && !(wasMinutes && !minutes) ? covered : titled.filter((i) => i.line || !isAside(i.title))).map((i) => pointOf(i.line, i.title));
  const lostFirst = splitSentences(was.en)[0] !== splitSentences(overview.en)[0];
  const mended = withMainPoint(overview, points, meeting.opening, lostFirst);
  return { ...summary, mode: minutes ? "minutes" : wasMinutes ? "preview" : summary.mode, overviewEn: mended.en, overviewCy: mended.cy, items: lines };
}
