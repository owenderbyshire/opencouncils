/** Words in a council's full title that its short name leaves out, so "Bristol City Council" finds Bristol. */
const TITLE = new Set(["council", "city", "borough", "county", "district", "royal", "metropolitan", "of", "the", "and"]);

const wordsIn = (s: string) => s.normalize("NFD").replace(/[\p{M}'’]/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Whether a council's name fits what has been typed so far: each word typed starts a word of the name. */
export function fitsName(name: string, typed: string): boolean {
  const asked = wordsIn(typed);
  const telling = asked.filter((w) => !TITLE.has(w));
  const held = wordsIn(name);
  return (telling.length ? telling : asked).every((w) => held.some((h) => h.startsWith(w)));
}
