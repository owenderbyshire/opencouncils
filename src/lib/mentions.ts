/**
 * What an agenda says of a councillor: that they asked a question, put a motion or seconded one, or only their name.
 *
 * Councils lay this out in many ways, and often the line that names someone says nothing of the subject: "Proposer: Cllr
 * Example", "(iii) By Councillor Example to Councillor Sample, Cabinet Member for Finance:". So a councillor's page shows
 * the item's title, and under it those words with what follows them. Lines are read one at a time, and nobody is said to
 * have asked or moved something unless the words beside their name say so.
 */
import { isRoutineItem, opening, stripNumber } from "./agenda";

export type MentionKind = "question" | "motion" | "seconded" | "other";

export interface Mention {
  kind: MentionKind;
  /** The words that name them, and what they asked or moved where that comes next. Null where they add nothing to the title. */
  words: string | null;
}

/** Honours and titles that stand before or after a councillor's name and aren't part of it. */
const NAME_EXTRAS = /^(?:cbe|obe|mbe|bem|jp|dl|ms|am|mp|kc|qc|dr|cllr|councillor|cynghorydd|alderman|alderwoman|deputy|mr|mrs|ms|miss|mx|prof|professor|rev|sir|dame|lord|lady|baroness)\.?$/i;

/** A name's surname and the names before it: "Ann De Example CBE" is Ann and De, then Example. Null for a single word. */
export function nameParts(name: string): { given: string[]; surname: string } | null {
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .replace(/[’‘`´]/g, "'")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{M}'-]/gu, ""))
    .filter((w) => w && !NAME_EXTRAS.test(w));
  return words.length < 2 ? null : { given: words.slice(0, -1), surname: words[words.length - 1] };
}

/** One word of a name as a pattern: papers write the apostrophe in "O'Example" in several ways, or leave it out. */
const word = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’‘`´]?");

/**
 * A councillor as papers name them: "Councillor Example", "Cllr. A Example", "Mayor Ann Example". Where another
 * councillor has the surname, the first name or initial has to be there. It ends where the surname does, which each
 * engine writes in its own way: "\M" in the database, a look ahead here.
 */
export function namePattern(who: { given: string[]; surname: string; mayor: boolean; shared: boolean }): string {
  // In "Councillors Sample and Example" the title stands once, before the first of them.
  const list = "(?:councillors|cllrs|cynghorwyr)\\s+(?:[^\\n,;:()]{2,30}(?:,|\\s+(?:and|a|&))\\s+){1,3}";
  const title = who.mayor ? "mayor,?\\s*" : `(?:${list}|(?:councillors?|cllrs?\\.?|cynghorwyr|(?:y )?cynghorydd|alderm[ae]n|alderwom[ae]n)\\s*(?:dr\\.?\\s+)?)`;
  const [first] = who.given;
  const gap = "(?:\\.\\s*|\\s+)";
  const others = `(?:(?:${[...who.given.map(word), "[a-z]{1,2}"].join("|")})${gap})*`;
  return `${title}${who.shared ? `(?:${word(first)}|${word(first[0])}[a-z]?)${gap}` : ""}${others}${word(who.surname)}`;
}

/** Titles a name can run on from, where a text has lost the space between them: "CllrExample". */
const RUN_ON = ["councillor", "councillors", "cllr", "cllrs", "cynghorwyr", "cynghorydd", "alderman", "aldermen", "alderwoman", "alderwomen", "mayor"];

/**
 * The words that every text `namePattern` can match has to hold, for the index of words in agendas: the surname, with its
 * apostrophe or without it, on its own or run on from a title. Written as `websearch_to_tsquery` reads it.
 */
export function surnameSearch(surname: string): string {
  const ways = [...new Set([surname, surname.replace(/'/g, "")])];
  return ["", ...RUN_ON].flatMap((title) => ways.map((way) => `"${title}${way}"`)).join(" or ");
}

/** Anyone's name after a councillor's title, for telling whether a line says more than who was there. */
const PEOPLE = /(?:[Cc]ouncillors?|COUNCILLORS?|[Cc]llrs?\.?|CLLRS?\.?|[Cc]ynghorydd|[Cc]ynghorwyr|[Aa]lderman|ALDERMAN|[Mm]ayor|MAYOR)\s+(?:Dr\.?\s+)?(?:\p{Lu}[\p{L}\p{M}'’.-]*\s*){1,4}/gu;
/** What only introduces: "written notice of which has been given by", "in accordance with Council Procedure Rule 16.1". */
const INTRODUCES = /\b(?:in accordance with|under|pursuant to) [^:.]*(?:rules?|orders?|constitution|paragraph)\b[^:]*/gi;
const EMPTY_WORDS =
  /\b(?:proposed|proposer|propose|moved?|mover|second(?:ed|er)?|submitted|asked|put|tabled|introduced|given|signed|questions?|motions?|amendment|notices?|the|following|has|been|have|will|to|be|is|by|from|and|or|of|on|a|an|that|this|which|it|consider|receive|debate|written|chair|vice|deputy|leader|county|local|members?|present|in|attendance|at|for|with|gan|cwestiwn|cynnig|cynigiwyd|eiliwyd|proposing|seconding|notified|item|number|no)\b/gi;

/** Whether a line says something once the names, the numbering and the words that only introduce are taken out. */
export function saysMore(line: string, name: RegExp): boolean {
  const left = line
    .replace(new RegExp(name.source, "giu"), " ")
    .replace(PEOPLE, " ")
    .replace(INTRODUCES, " ")
    .replace(EMPTY_WORDS, " ")
    .replace(/[^\p{L}]/gu, "");
  return left.length >= 4;
}

/** The numbering and bullets in front of a line: "(iii) ", "7.5 ", "e) ", "• ". */
const unnumbered = (line: string) =>
  stripNumber(
    line
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^(?:[·•▪◦*–-]\s*|\((?:\d{1,3}|[a-z]|[ivx]{1,5})\)\s*|(?:[a-z]|[ivx]{1,5})[).]\s+)+/i, ""),
  );

const OFFICE = "(?:cabinet|leader|(?:deputy )?mayor|deputy|executive|portfolio|lead|chair|vice|convener|committee|relevant|provost|cllrs?\\.?|councillors?|county councillor|cynghorydd|aelod|arweinydd)\\b";

/** What the line says that this councillor did. `title` is the item's: a line may only say "Proposed by", under "Motions". */
export function deedOf(line: string, title: string, name: RegExp): MentionKind {
  const N = `(?:county\\s+)?(?:${name.source})(?![\\p{L}\\p{N}])`;
  const says = (pattern: string) => new RegExp(pattern, "iu").test(line);
  const motion = /\b(?:motions?|cynnig|cynigion|rhybudd)\b/i.test(`${title} ${line}`);
  const asking = /\b(?:questions?|cwestiwn|cwestiynau)\b/i.test(title);
  if (says(`(?<![\\p{L}])(?:proposed|moved|proposer|mover|submitted|tabled|put(?: forward)?|given|cynigiwyd|cyflwynwyd|cynigydd)\\s*(?:by|gan)?\\s*[:–-]?\\s*${N}`) || says(`${N},?\\s+(?:will|to)\\s+(?:move|propose)(?![\\p{L}])`) || says(`(?<![\\p{L}])(?:motion|cynnig)\\s*(?:\\d+\\s*)?(?:by|from|gan)\\s+${N}`)) {
    if (motion && !says(`(?<![\\p{L}])(?:question|cwestiwn)(?![\\p{L}])`)) return "motion";
  }
  if (motion && (says(`(?<![\\p{L}])(?:second(?:ed|er|ing)?|eiliwyd|eilydd)\\s*(?:by|gan)?\\s*[:–-]?\\s*${N}`) || says(`${N},?\\s+(?:will|to)\\s+second(?![\\p{L}])`))) return "seconded";
  // "Notice of motion on swift bricks from Councillor Example": the whole line is the motion's heading.
  if (says(`^(?:notice of )?(?:motion|cynnig)(?![\\p{L}])[^\\n]{0,160}\\s(?:from|by|gan)\\s+${N}(?:\\s*\\([^)]*\\))?[.:]?$`)) return "motion";
  if (says(`(?<![\\p{L}])(?:question|cwestiwn)(?![\\p{L}])[^\\n]{0,60}?(?<![\\p{L}])(?:from|by|gan)\\s+${N}`)) return "question";
  // "From Cllr Example to the Cabinet Member for Housing", "Councillor Example to ask the Leader of the Council".
  if (says(`^(?:(?:from|by|gan)\\s+)?${N}(?:\\s*\\([^)]{0,40}\\))?,?\\s+(?:to|i|i'r)\\s+(?:ask\\s+)?(?:the\\s+)?${OFFICE}`)) return "question";
  if (asking && says(`^(?:(?:asked|put|submitted)\\s+)?(?:from|by|gan)\\s+${N}`)) return "question";
  return "other";
}

/** Lines that begin the next question or motion, or another part of this one, rather than saying what this one is. */
const NEXT_ONE = /^(?:\(?(?:\d{1,2}(?:\.\d+)?|[a-z]|[ivx]{1,4})[).]\s|second(?:ed|er)\b|proposed\b|moved\b|question\b|motion\b|from\b|by\b|answer\b|response\b|reply\b|https?:)|\b(?:councillor|cllr)\b/i;

/** A list of who sits on a body, printed on its agendas. */
const WHO_SITS = /^(?:(?:[\w&'-]+ ){0,4}(?:membership(?: of .*)?|members|chair(?:man)?|attendance)|appointment of (?:the )?(?:chair|committee|panel)\b.*)$/i;

/**
 * What one item says of a councillor. `lines` are the lines of its agenda that name them, each with the line after it
 * ("\n" between the two). A question or motion is given each time; their name alone at most once, and not at all where
 * the item is one that every meeting has or a list of who sits on a body.
 */
export function mentionsIn(item: { title: string; lines: readonly string[] }, name: RegExp): Mention[] {
  const title = unnumbered(item.title);
  const names = new RegExp(`(?:${name.source})(?![\\p{L}\\p{N}])`, "iu");
  if (names.test(title)) {
    const kind = deedOf(title, title, name);
    // A title that is only a name is the line of a list whose heading we can't see.
    return kind === "other" && (!saysMore(title, name) || isRoutineItem(title)) ? [] : [{ kind, words: null }];
  }
  const found: Mention[] = [];
  let bare: Mention | null = null;
  for (const pair of item.lines) {
    const all = pair.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    all.forEach((raw, i) => {
      const line = unnumbered(raw);
      if (!names.test(line)) return;
      const kind = deedOf(line, title, name);
      const more = saysMore(line, name);
      if (kind === "other") {
        bare ??= isRoutineItem(title) || (!more && WHO_SITS.test(title)) ? null : { kind, words: more ? opening(line, 300) : null };
        return;
      }
      const after = all[i + 1] && !NEXT_ONE.test(all[i + 1]) ? all[i + 1] : null;
      const heading = /[:–-]\s*$/.test(line) || (kind === "question" && !/[?.]\s*$/.test(line));
      const words = !more ? after : after && heading ? `${line.replace(/[\s:–-]+$/, "")}: ${after}` : line;
      found.push({ kind, words: words && opening(words, 300) });
    });
  }
  return found.length ? found : bare ? [bare] : [];
}
