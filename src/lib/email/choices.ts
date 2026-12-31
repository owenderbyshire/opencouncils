/**
 * What a reader may ask to hear about, and how a form's choices are read. No database or server imports, so the website,
 * the pipeline and the tests can all use it. Follows the parliament sites (openwestminster, packages/engine/src/follow/choices.ts),
 * which don't take two-letter initials.
 */
export const LIMITS = { councils: 50, topics: 12, keywords: 10 } as const;

export const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

export type Choices = { councils: string[]; topics: string[]; keywords: string[]; instant: boolean };

/** What is wrong with a form's choices, or null. */
export type Wrong = "nothing chosen" | "too many councils" | "too many words" | "a word we can't watch for" | null;

/** The words and phrases a reader typed: one per line or separated by commas, tidied, no repeats. */
export function readKeywords(raw: string): string[] {
  const seen = new Set<string>();
  return raw
    .split(/[\n,;]+/)
    .map((w) => w.replace(/\s+/g, " ").trim().slice(0, 60))
    .filter((w) => w && !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()));
}

/** Two to five capitals, such as AI or SEND. They are looked for in capitals only (pipeline/lib/alerts.ts), so two are enough. */
export const isInitials = (word: string): boolean => /^[A-Z]{2,5}$/.test(word);

/** A word too short to watch for: it would match far too much. A road or a year ("M4", "2027") is fine. */
export function tooShort(word: string): boolean {
  const letters = word.match(/\p{L}/gu)?.length ?? 0;
  const digits = word.match(/\d/g)?.length ?? 0;
  return letters < 3 && digits < 2 && !(letters && digits) && !isInitials(word);
}

/** A web address, which no agenda is about. Every sign-up by a spam program on our sites in December 2026 held one ("gov.uk" is fine). */
export function webAddress(word: string): boolean {
  return /:\/\/|\bwww\.|\w\.[a-z]{2,}\//i.test(word);
}

/** The choices in a submitted form, keeping only the councils and topics the site knows. */
export function readChoices(form: FormData, known: { council: (id: string) => boolean; topic: (slug: string) => boolean }): { choices: Choices; wrong: Wrong } {
  const ticked = (name: string, ok: (value: string) => boolean) => [...new Set(form.getAll(name).map(String).filter(ok))];
  const choices = {
    councils: ticked("council", known.council),
    topics: ticked("topic", known.topic),
    keywords: readKeywords(String(form.get("keywords") ?? "")),
    instant: form.get("instant") === "on",
  };
  const { councils, topics, keywords } = choices;
  const wrong =
    keywords.some((w) => tooShort(w) || webAddress(w)) ? "a word we can't watch for"
    : keywords.length > LIMITS.keywords ? "too many words"
    : councils.length > LIMITS.councils ? "too many councils"
    : councils.length || topics.length || keywords.length ? null
    : "nothing chosen";
  return { choices, wrong };
}

/** What someone follows with new choices after it, no repeats, up to the limit. Nothing already followed is dropped. */
export function addTo(held: readonly string[], more: readonly string[] | null, limit: number): string[] {
  return [...new Set([...held, ...(more ?? [])])].slice(0, Math.max(limit, held.length));
}

/** Whether `addTo` had no room for something that was asked for. */
export const noRoom = (asked: readonly string[] | null, list: readonly string[]): boolean => Boolean(asked?.some((x) => !list.includes(x)));
