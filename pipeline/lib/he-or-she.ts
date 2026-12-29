/**
 * Whether a text says "he" or "she" of someone, and how it reads with "they" in its place. Our own texts are turned
 * only where the grammar is sure: a verb that goes with the "he" changes with it ("She was elected" becomes "They were
 * elected"), and a sentence with another verb that might go with it too stays as it is.
 */
import { splitSentences } from "../../src/lib/summary";

/** Which of the two a text says of someone. */
export interface HeOrShe {
  he: boolean;
  she: boolean;
}

/** "His Majesty's Inspectorate" is a name, "his Worship the Mayor" a title. */
const TITLE = "(?!\\s+(?:[Mm]ajesty|[Rr]oyal|[Hh]onour\\M|[Ww]orship|[Ee]xcellency))";
/** "He or she", "his/her" and "(s)he" are of nobody in particular, so they tell nothing and guess nothing. */
const beside = (other: string) => [`(?<!\\m(?:${other})(?: or |/))(?<!\\([Ss]\\))(?<!\\m[Ss]/)`, `(?!(?: or |/)(?:${other})\\M)`] as const;
function pronoun(own: string, itsOwn: string, other: string): string {
  const [before, after] = beside(other);
  return `${before}\\m(?:(?:${own})\\M|${itsOwn}\\M${TITLE})${after}`;
}
const HIM = "[Hh]e|[Hh]im|[Hh]imself";
const HER = "[Ss]he|[Hh]ers|[Hh]erself";
/** The words themselves, whoever they are of. Postgres rules a text out by these 17 times as fast as by the two below. */
export const ANY = `\\m(?:${HIM}|[Hh]is|${HER}|[Hh]er)\\M`;
/** Read alike by Postgres and, with its own mark for the edge of a word, by JavaScript. */
export const HE = pronoun(HIM, "[Hh]is", `${HER}|[Hh]er`);
export const SHE = pronoun(HER, "[Hh]er", `${HIM}|[Hh]is`);
const js = (pattern: string, flags = "") => new RegExp(pattern.replace(/\\[mM]/g, "\\b"), flags);
const OF_HIM = js(HE);
const OF_HER = js(SHE);

/** What a text says of people. */
export const heOrShe = (text: string): HeOrShe => ({ he: OF_HIM.test(text), she: OF_HER.test(text) });
const either = (s: HeOrShe) => s.he || s.she;

/** Our own words before a name say which: "Mr Example said he would write". */
const MAN = /\b(?:Mr|Sir|Lord|Baron|Father|King|Prince|Duke)\b/;
const WOMAN = /\b(?:Mrs|Miss|Ms|Dame|Lady|Baroness|Madam|Queen|Princess|Duchess)\b/;

/** What a sentence says that neither the papers nor the words up to its end tell. */
function guessIn(sentence: string, upToHere: string, papers: HeOrShe): HeOrShe {
  const said = heOrShe(sentence);
  return { he: said.he && !papers.he && !MAN.test(upToHere), she: said.she && !papers.she && !WOMAN.test(upToHere) };
}

/* -------------------------------------------------------------------------- */
/* "They" in its place                                                        */
/* -------------------------------------------------------------------------- */

/** Words that can stand between "he" and its verb: "He therefore believes", "He no longer supports". */
const ADVERBS = `(?:(?:${"afterwards again already also always besides both either even ever first further however indeed instead just later likewise long moreover neither never nevertheless nonetheless now often once otherwise perhaps rather sometimes soon still then therefore thus today too".split(" ").join("|")}|no\\s+longer|[a-z]+ly)\\s+)*`;
/** Verbs that change with "they" in a way of their own. */
const AGREE: Record<string, string> = { was: "were", is: "are", has: "have", does: "do", "wasn't": "weren't", "isn't": "aren't", "hasn't": "haven't", "doesn't": "don't", focuses: "focus", lies: "lie", dies: "die", ties: "tie", vies: "vie" };
/**
 * What reads the same after "they": verbs in the past, "would" and its like, and the "and" of "He and the Vice-Chair". A
 * past in -ed is told by its ending. After any other word the verb can't be told, and the sentence stays.
 */
const SAME = new Set(
  `and or nor had did would could should might must will can may shall ought beat became began bore bought bound broke brought built came chose cut dealt
  drew drove fell felt forgot fought found gave got grew heard held hid hit kept knew laid led learnt left lent let lost made meant met overcame oversaw paid
  put quit ran rang read rose said sat saw sent set shook shot slept sold sought spent spoke stood struck stuck swore taught thought threw told took
  understood undertook upheld went withdrew withheld woke won wore wrote`.split(/\s+/),
);
/** Words in s that aren't verbs. */
const NOT_VERBS = new Set(["as", "his", "hers", "its", "this", "plus", "towards", "whereas", "yes"]);
/** Verbs of the present that no noun is mistaken for, or hardly any. */
const PRESENT = "accepts|agrees|asks|believes|becomes|considers|continues|expects|feels|finds|gets|gives|goes|holds|hopes|intends|keeps|knows|lives|makes|opposes|owns|remains|says|sees|seeks|serves|sits|supports|takes|thinks|understands|wants|wishes";
/** What stands before a verb in its plain form: "had he known", "suggested that she write". */
const PLAIN_AFTER = /\b(?:had|did|would|could|should|might|must|will|can|may|were|(?:ask|demand|insist|propos|recommend|request|requir|suggest)[a-z]*(?:\s+that)?)\s+$/i;
/** A verb further on that "he" still governs: "He took the chair and was thanked". After a verb in the present any word in s may be another. */
const SECOND = new RegExp(`\\b(?:and|but|or|nor|then|yet)\\s+${ADVERBS}(?:not\\s+)?(?:was|is|has|does|wasn't|isn't|hasn't|doesn't|${PRESENT})\\b`);
const SECOND_PRESENT = new RegExp(`(?:\\b(?:and|but|or|nor|then|yet)|,)\\s+${ADVERBS}[a-z]+s\\b`);

/** What follows "her" where it stands for the person: "with her about it", "the complaint against her was". Before any other word it means "belonging to her". */
const AFTER_HER = new Set(
  "a about above after against all an and any as at because before behind below both but by directly during each either every except for from if in including instead into like near not of off on once onto or out outside over personally separately since so than that the there these this those through throughout to today together toward towards under unless until up upon via well when where whether which while who whom why with within without was were is are has had did does would could should".split(" "),
);

/** The verb as "they" takes it, or null where it can't be told. */
export function agreeing(verb: string): string | null {
  if (AGREE[verb]) return AGREE[verb];
  if (verb.endsWith("ed") || SAME.has(verb) || /^(?:had|did|would|could|should|might|must|wo|ca)n't$/.test(verb)) return verb;
  if (!/[a-z]s$/.test(verb) || verb.endsWith("ss") || NOT_VERBS.has(verb)) return null;
  if (verb.endsWith("ies")) return `${verb.slice(0, -3)}y`;
  // "Passes", "teaches" and "goes" lose two letters. "Proposes", "uses" and "organizes" lose one.
  return /(?:ss|sh|ch|x|zz|o)es$/.test(verb) ? verb.slice(0, -2) : verb.slice(0, -1);
}

const cased = (as: string, word: string) => (/^[A-Z]/.test(as) ? word[0].toUpperCase() + word.slice(1) : word);

/** A sentence with "they" for the "he" or "she" that was guessed, or null where that would leave the wrong form of a verb. */
function withThey(sentence: string, guess: HeOrShe): string | null {
  const words = js([guess.he && HE, guess.she && SHE].filter(Boolean).join("|"), "g");
  let out = "";
  let at = 0;
  for (const m of sentence.matchAll(words)) {
    const [word] = m;
    const after = sentence.slice(m.index + word.length);
    let they: string;
    let end = m.index + word.length;
    switch (word.toLowerCase()) {
      case "he":
      case "she": {
        they = "they";
        const before = sentence.slice(0, m.index);
        // "Nor was he told": the verb that goes with it stands before.
        if (/\b(?:was|is|has|does)(?:n['’]t)?\s+$/i.test(before)) return null;
        if (/^['’](?:d|ll)\b/.test(after)) break;
        const next = after.match(new RegExp(`^\\s+${ADVERBS}`));
        const verb = next && after.slice(next[0].length).match(/^[a-z]+(?:n['’]t)?(?![a-z'’-])/);
        if (!next || !verb) return null;
        const plain = PLAIN_AFTER.test(before) && !verb[0].endsWith("s");
        const theirs = plain ? verb[0] : (agreeing(verb[0].replace("’", "'"))?.replace("'", verb[0].includes("’") ? "’" : "'") ?? null);
        const rest = after.slice(next[0].length + verb[0].length);
        if (theirs === null || SECOND.test(rest.replace(/’/g, "'"))) return null;
        const present = theirs !== verb[0] && !verb[0].startsWith("was");
        if (present && SECOND_PRESENT.test(rest)) return null;
        they += next[0] + theirs;
        end += next[0].length + verb[0].length;
        break;
      }
      case "him":
        they = "them";
        break;
      case "himself":
      case "herself":
        they = "themselves";
        break;
      case "hers":
        they = "theirs";
        break;
      case "his":
        they = /^\s+(?!(?:and|or|but|who|whom|which|that|was|is|has|had|were|are)\b)\S/.test(after) ? "their" : "theirs";
        break;
      default: {
        const next = /^\s+(?:in laws?|near (?:neighbour|relative)s?|well being)\b/i.test(after) ? "own" : after.match(/^\s+([\w’'-]+)/)?.[1]?.toLowerCase();
        they = !next || AFTER_HER.has(next) || /\bwish(?:ed|es|ing)?\s+$/i.test(sentence.slice(0, m.index)) ? "them" : "their";
      }
    }
    out += sentence.slice(at, m.index) + cased(word, they);
    at = end;
  }
  return out + sentence.slice(at);
}

/** A text with every guess turned into "they" that can be. */
export function withoutGuesses(text: string, papers: HeOrShe): string {
  if (!either(heOrShe(text))) return text;
  let out = text;
  let upTo = "";
  for (const sentence of splitSentences(text)) {
    upTo += ` ${sentence}`;
    const guess = guessIn(sentence, upTo, papers);
    const they = either(guess) ? withThey(sentence, guess) : null;
    if (they) out = out.replace(sentence, () => they);
  }
  return out;
}

/** Whether a text still guesses. */
export function guesses(text: string, papers: HeOrShe): boolean {
  let upTo = "";
  return splitSentences(text).some((sentence) => {
    upTo += ` ${sentence}`;
    return either(guessIn(sentence, upTo, papers));
  });
}
