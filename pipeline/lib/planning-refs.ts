/**
 * Finds planning application references in the text of committee papers. Councils write the same reference in more
 * than one way ("24/01234/FUL", "24 / 01234 / FUL", "P-2024-01234"), so both sides are compared by letters and digits alone.
 */

/** A reference as letters and digits only, or null where it is too short, or has too few digits, to be told from other text. */
export function refKey(reference: string): string | null {
  const key = reference.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return key.length >= 6 && (key.match(/\d/g)?.length ?? 0) >= 4 ? key : null;
}

/** The pattern of a reference: "24/01234/FUL" is "9/9/A". Used to see how each council writes its own. */
export function refShape(reference: string): string {
  return reference.toUpperCase().trim().replace(/\d+/g, "9").replace(/[A-Z]+/g, "A").replace(/\s+/g, " ");
}

const TOKEN = /[A-Z0-9]+(?:\s?[/\-_.]\s?[A-Z0-9]+)+|[A-Z]{1,5}\d{5,}|\d{5,}[A-Z]{1,5}/g;
const DATE = /^(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}|\d{4}[/\-]\d{2,4})$/;

/** Everything in a text that is written like a reference: joined parts with at least five digits, dates left out. */
export function refTokens(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.toUpperCase().matchAll(TOKEN)) {
    const t = m[0].replace(/\s+/g, "");
    if (DATE.test(t) || (t.match(/\d/g)?.length ?? 0) < 5) continue;
    out.add(t);
  }
  return [...out];
}

/** The held references a text names, given held references by key. A run of joined parts also matches on its leading parts. */
export function namedRefs<T>(text: string, held: ReadonlyMap<string, T>): T[] {
  const out = new Set<T>();
  for (const token of refTokens(text)) {
    const parts = token.split(/[/\-_.]/);
    for (let from = 0; from < parts.length; from++)
      for (let to = parts.length; to > from; to--) {
        const hit = held.get(parts.slice(from, to).join(""));
        if (hit !== undefined) {
          out.add(hit);
          break;
        }
      }
  }
  return [...out];
}
