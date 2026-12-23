/**
 * Finds planning application references in committee papers. The same reference is written in more than one way
 * ("PA/2026/0739", "PA.2026.0739", "PA20260739"), so both sides are compared by letters and digits alone.
 */

/** A reference as letters and digits only, or null where it is too short, or has too few digits, to be told from other text. */
export function refKey(reference: string): string | null {
  const key = reference.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return key.length >= 6 && (key.match(/\d/g)?.length ?? 0) >= 5 ? key : null;
}

const SEP = "\\s?[/\\-_.\\s]\\s?";
const PATTERNS = [
  // "Corporate Plan 2026-2031" is a span of years, so ordinary words are left out. PA/2026/0739, HGY/2026/2421, PLA-2026-000312, PA20260739
  `(?<![A-Z])(?!PLAN|AND|THE|FOR|FROM)([A-Z]{2,4}\\d?)(?:${SEP})?(20\\d\\d)(?:${SEP})?(\\d{4,6})(?!\\d)`,
  // EPF/0052/26
  `(?<![A-Z])(EPF)${SEP}(\\d{4})${SEP}(\\d\\d)(?!\\d)`,
  // APP/25/00162, PL/26/0573, PL260783
  `(?<![A-Z])(APP|PL)(?:${SEP})?(\\d\\d)(?:${SEP})?(\\d{4,5})(?!\\d)`,
  // 145243/FO/2026
  `(?<!\\d)(\\d{5,6})${SEP}([A-Z]{2,4})${SEP}(20\\d\\d)(?!\\d)`,
  // 25/00405/FUL, 21/01933/AS, 26/0952/FH/CON
  `(?<![\\dA-Z/])(\\d\\d)[/\\-_](\\d{4,5})[/\\-_]([A-Z]{2,4}(?:/[A-Z]{2,5}\\d*)?)(?![A-Z])`,
  // 26/0177
  `(?<![\\dA-Z/.])(\\d\\d)/(\\d{4,5})(?![\\d/])`,
].map((p) => new RegExp(p, "g"));

/** Every application reference a text names, its parts joined with "/". */
export function refsIn(text: string): string[] {
  let rest = text.toUpperCase();
  const out: string[] = [];
  for (const p of PATTERNS)
    rest = rest.replace(p, (whole, ...groups) => {
      const parts = groups.slice(0, 3).filter((g): g is string => typeof g === "string");
      // "07/2026" is a month, not a reference.
      if (parts.length === 2 && Number(parts[0]) <= 12 && /^20\d\d$/.test(parts[1])) return whole;
      out.push(parts.join("/"));
      return " ; ";
    });
  return [...new Set(out)];
}
