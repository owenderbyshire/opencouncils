/** The shape of a meeting summary as stored in `summaries.content`. Shared by the pipeline and the site. */
export interface MeetingSummaryContent {
  /** "preview": written from the agenda reports before the minutes are out, so it says what is proposed, not decided. */
  mode?: "minutes" | "preview";
  overviewEn: string;
  overviewCy: string;
  items: Array<{
    agendaItemId: number;
    headlineEn: string;
    headlineCy: string;
    /** Empty when the minute records no decision. */
    decidedEn: string;
    decidedCy: string;
    whyEn: string;
    whyCy: string;
    /** What the reports recommend, in a preview. */
    proposedEn?: string;
    proposedCy?: string;
    /** Document (attachment) IDs this item rests on. */
    sources: number[];
  }>;
}

/** A text split into sentences at full stops, question marks and exclamation marks. */
export function splitSentences(text: string | null | undefined): string[] {
  const t = (text ?? "").trim();
  return t ? t.split(/(?<=[.!?])\s+/) : [];
}

/** Ends of short forms, which don't end a sentence: "Order 2026 No.", "St.", "e.g.". */
const SHORT_FORMS = /\b(?:No|Nos|St|Dr|Mr|Mrs|Ms|Cllrs?|Rev|Ltd|para|paras|App|ref|e\.g|i\.e|vs|p|pp)\.$/i;

/** The same for showing, each one whole: "Order 2026 No. 01 was confirmed." isn't two. */
function wholeSentences(text: string | null | undefined): string[] {
  const out: string[] = [];
  for (const s of splitSentences(text)) {
    const last = out[out.length - 1];
    if (last !== undefined && (SHORT_FORMS.test(last) || /^[a-z0-9]/.test(s))) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

/** The first sentence of a text. */
export const firstSentence = (text: string | null | undefined): string => wholeSentences(text)[0] ?? "";

/** The start of a text for a list: its first sentence, and those after it while they fit in so many letters. */
export function firstSentences(text: string | null | undefined, letters = 260): string {
  const [first = "", ...rest] = wholeSentences(text);
  let out = first;
  for (const s of rest) {
    if (out.length + 1 + s.length > letters) break;
    out += ` ${s}`;
  }
  return out;
}

const SAYS_NONE =
  "^(no (formal |recorded |specific |substantive )?(decisions?|resolutions?|recommendations?)\\b|the minutes? (records? no|do(es)? not (record|give|state))\\b)";
const saysNoneAt = new RegExp(SAYS_NONE, "i");
/** The same, for Postgres: `i.decided_en !~* ${SAYS_NONE_SQL}`. */
export const SAYS_NONE_SQL = SAYS_NONE.replaceAll("\\b", "\\y");

/**
 * The model's way of saying that a line has no decision in it: "No formal decision is recorded. Members asked for…",
 * "The minute does not record…". Worth reading on the meeting's page, and nothing to list as a decision.
 */
export const saysNone = (decided: string | null | undefined): boolean => saysNoneAt.test((decided ?? "").trim());

const ONLY_NOTES =
  "^(?!.*\\b(approved|agreed|resolved|decided|granted|refused|adopted|authorised|awarded|appointed|delegated|voted|accepted|rejected|recommended|instructed)\\b)" +
  "(\\S+ ){0,6}?(noted|received|considered)\\b";
/** For Postgres: a decision that only takes note of something ("Cabinet noted the report."). A list can put what was decided before it. */
export const ONLY_NOTES_SQL = ONLY_NOTES.replaceAll("\\b", "\\y");

/** The same with nothing after it: "The minute records no resolution." An empty line says as much, and the page says it better. */
export const saysOnlyNone = (decided: string | null | undefined): boolean =>
  saysNone(decided) &&
  /^[^.!?]*\b(?:decision|resolution|recommendation|vote)s?(?: (?:is|are|was|were))?(?: (?:recorded|taken|made|given))?(?: (?:on|for|under) (?:this|the) item| in the minutes?)?\.?$/i.test((decided ?? "").trim());

export interface SummaryMismatch {
  /** "overview", or the field and agenda item: "decided:1234". */
  field: string;
  en: number;
  cy: number;
}

/**
 * Places where a summary's English and Welsh don't carry the same number of
 * sentences. The two are written as translations of each other, so any
 * difference means one language has lost or gained something.
 */
export function summaryMismatches(s: MeetingSummaryContent): SummaryMismatch[] {
  const out: SummaryMismatch[] = [];
  const check = (field: string, en: string | null | undefined, cy: string | null | undefined) => {
    const e = splitSentences(en).length;
    const c = splitSentences(cy).length;
    if (e !== c) out.push({ field, en: e, cy: c });
  };
  check("overview", s.overviewEn, s.overviewCy);
  for (const it of s.items ?? []) {
    check(`headline:${it.agendaItemId}`, it.headlineEn ? "x." : "", it.headlineCy ? "x." : "");
    check(`decided:${it.agendaItemId}`, it.decidedEn, it.decidedCy);
    check(`why:${it.agendaItemId}`, it.whyEn, it.whyCy);
    check(`proposed:${it.agendaItemId}`, it.proposedEn, it.proposedCy);
  }
  return out;
}
