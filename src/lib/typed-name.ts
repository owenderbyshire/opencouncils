/**
 * Finding a councillor or a ward by name, on /find and at the top of a search. Readers type "sian oneill", "O Neill" or
 * "Cllr O'Neill" and mean the same person as the council's "Siân O'Neill".
 */

/** What readers and councils write around a name. */
const AROUND = new Set("mr mrs ms miss mx dr sir dame obe mbe cbe bem cllr cllrs councillor councillors councilor cynghorydd ward division the of and".split(" "));

/** Titles that are people's names too, so only those in front of another word are left out: "Mayor Example". */
const IN_FRONT = new Set(["mayor", "prof", "professor"]);
const untitled = (words: string[]): string[] => (words.length > 1 && IN_FRONT.has(words[0]) ? untitled(words.slice(1)) : words);

/** More words than this aren't a name. The longest names of wards have eight. */
const MOST_WORDS = 8;

const APOSTROPHES = /['’‘`]/g;

/** Small letters without accents: "Siân" and "SIAN" are sian. */
const plain = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/ł/g, "l");

const split = (s: string): string[] => s.match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words of a name that was typed, or none where it can't be one. */
export function typedName(typed: string): string[] {
  // A word with a minus in front is one the search leaves out.
  const all = split(plain(typed.replace(/(^|\s)-\S+/g, " ")).replace(APOSTROPHES, ""));
  // "Leeds council" is Leeds, but "council house" isn't a name.
  const words = untitled(all.filter((w, i) => !AROUND.has(w) && !(w === "council" && i === all.length - 1)));
  // One letter begins too many names to mean one of them.
  return words.length > MOST_WORDS || !words.some((w) => w.length > 1) ? [] : words;
}

/** A name's own words. "O'Neill" is oneill, and also o and neill. */
const wordsOf = (name: string): Set<string> => new Set([...split(plain(name).replace(APOSTROPHES, "")), ...split(plain(name).replace(APOSTROPHES, " "))]);

/**
 * Whether a name has every word typed, whole. A single letter is an initial. A word can also say which council is meant:
 * "ann example leeds". At least one has to be in the name itself.
 */
export function hasName(words: string[], name: string, council: string): boolean {
  const own = wordsOf(name);
  const place = wordsOf(council);
  const inName = words.map((w) => own.has(w) || (w.length === 1 && [...own].some((n) => n.startsWith(w))));
  return inName.some(Boolean) && words.every((w, i) => inName[i] || place.has(w));
}

/** Whether the name is what was typed and nothing more, whatever the order. */
export function isWholeName(words: string[], name: string): boolean {
  const own = untitled(split(plain(name).replace(APOSTROPHES, "")).filter((w) => !AROUND.has(w)));
  return own.length === words.length && own.every((w) => words.includes(w));
}

/** The letters a plain one can stand for, in both cases, because Postgres may not know that É is a capital é. */
const FORMS: Record<string, string> = { a: "àáâãäå", c: "ç", e: "èéêë", i: "ìíîï", l: "ł", n: "ñ", o: "òóôõöø", s: "š", u: "ùúûü", w: "ŵẁẃẅ", y: "ýÿŷỳ", z: "ž" };
const letter = (l: string) => {
  const all = l + (FORMS[l] ?? "");
  return `[${all}${all.toUpperCase()}]`;
};

/** What stands between the words of a name. */
const BETWEEN = "[^[:alnum:]]";

/**
 * A regular expression for Postgres that finds every name with any of the words in it. It is there to read few rows:
 * `hasName` then says which of them are meant.
 */
export function namePattern(words: string[]): string {
  const parts = words.filter((w) => w.length > 1).map((w) => [...w].map(letter).join("['’‘`]?"));
  return `(?:^|${BETWEEN})(?:${parts.join("|")})(?:$|${BETWEEN})`;
}
