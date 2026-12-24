/**
 * The words a search asks for, as someone typed them.
 *
 * Postgres matches English words by their stem, so "school" finds "schools". Some stems join different words: "parking"
 * and "park" are both "park", and "housing" and "House" are both "hous". So a search puts the words as typed, or their
 * plural or singular, before their other forms (src/data/search.ts).
 *
 * STOP_WORDS, typedForms, typedWords and typedQuery are the parliament sites' (openwestminster, packages/engine/src/search.ts),
 * and the first two came there from Edau UK, so the same search finds the same words on each site.
 */

/** The words Postgres leaves out of an English search, because nearly every text has them. */
const STOP_WORDS = new Set(
  (
    "i me my myself we our ours ourselves you your yours yourself yourselves he him his himself she her hers herself it its itself they them their theirs themselves " +
    "what which who whom this that these those am is are was were be been being have has had having do does did doing a an the and but if or because as until while " +
    "of at by for with about against between into through during before after above below to from up down in out on off over under again further then once here there " +
    "when where why how all any both each few more most other some such no nor not only own same so than too very s t can will just don should now"
  ).split(" "),
);

/** A word and its plural or singular. A form that is no word matches nothing, so it does no harm. */
export function typedForms(word: string): string[] {
  const w = word.toLowerCase();
  if (!/^[a-z]+$/.test(w) || w.length < 3) return [w];
  if (w.endsWith("ies") && w.length > 4) return [w, `${w.slice(0, -3)}y`];
  if (/(s|x|z|ch|sh)es$/.test(w)) return [w, w.slice(0, -2), w.slice(0, -1)];
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return [w, w.slice(0, -1)];
  if (/[^aeiou]y$/.test(w)) return [w, `${w.slice(0, -1)}ies`];
  if (/(s|x|z|ch|sh)$/.test(w)) return [w, `${w}es`];
  return [w, `${w}s`];
}

/**
 * The words a search asks for, in the order typed, from the first that Postgres looks for to the last. A word left out
 * with a minus is not among them. Empty where the search says "or": any of its words will do, so none leads.
 */
export function typedWords(q: string): string[] {
  if (/\sor\s/i.test(q)) return [];
  const words = q.replace(/(^|\s)-(?:"[^"]*"?|\S+)/g, " ").match(/[\p{L}\p{N}]+(?:['’&-][\p{L}\p{N}]+)*/gu) ?? [];
  const lookedFor = words.map((w) => !STOP_WORDS.has(w.toLowerCase()));
  return lookedFor.includes(true) ? words.slice(lookedFor.indexOf(true), lookedFor.lastIndexOf(true) + 1) : [];
}

/** The words as typed, in Postgres's own search syntax without stemming. Empty where there are none to look for. */
export function typedQuery(words: string[]): string {
  const parts = words.flatMap((w) => w.split(/['’&-]/)).filter((w) => w.length > 1 && !STOP_WORDS.has(w.toLowerCase()));
  return parts.map((w) => `(${typedForms(w).map((x) => `'${x}'`).join(" | ")})`).join(" & ");
}

/** Whether a search leaves something out with a minus. */
export const leavesOut = (q: string): boolean => /(^|\s)-\S/.test(q);

/**
 * A search as Postgres should read it. It takes a dash with spaces round it for a minus, so a pasted title ("Local Plan -
 * Update") would leave out its own second half. Empty where every word is left out: that would find nearly everything.
 */
export function asked(q: string): string {
  const kept = q.replace(/(^|\s)-+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  return /[\p{L}\p{N}]/u.test(kept.replace(/(^|\s)-(?:"[^"]*"?|\S+)/g, " ")) ? kept : "";
}
