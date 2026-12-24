/**
 * Which agenda item each line of an AI summary is about.
 *
 * We count a meeting's items ourselves, from 1. The council prints numbers of
 * its own, and headings without one ("Adult Social Care & Health") put the two
 * out of step: our item 10 is then the council's item 9. A reply is asked for
 * our numbers, and nearly always gives them. Of 1,476 meetings read on
 * 24 December 2026, one had twelve of its thirteen lines under the wrong item,
 * because the reply had used the council's numbers. Four of the decisions it
 * had found were dropped too: the item they landed on had no minute.
 *
 * So a line whose number could mean either of two items goes to the one its
 * words fit. The bar is high: of 2,006 such lines read that day, only those
 * twelve pass it. In a reply that has slipped once, the bar is lower for the
 * other lines, and one that fits neither item better is left out.
 */

export interface NumberedItem {
  id: number;
  /** Our own count, from 1. */
  seq: number;
  /** The council's number, as printed: "9", "9.", "A9", "4.2", or none. */
  number: string | null;
  title: string;
  /** What the papers say about it: its minute, or its report until there is one. */
  text: string | null;
}

/** The council's number for an item, when it is a plain one ("9", "9.", "(9)", "A9"). "4.2" and "25/01234/FUL" are not. */
export function printedNumber(number: string | null): number | null {
  const m = /^\D{0,2}(\d+)\D{0,2}$/.exec((number ?? "").trim());
  return m ? Number(m[1]) : null;
}

/** The words of a text that can tell one item from another: four letters or more, without common endings. */
function wordsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []) out.add(w.length > 5 ? w.replace(/(?:ing|ed|es|s|ments?|ly)$/, "") : w);
  return out;
}

/** How much of an item's text is read: enough to know it by. */
export const TEXT_CHARS = 3000;
const itemWords = (item: NumberedItem) => wordsOf(`${item.title} ${(item.text ?? "").slice(0, TEXT_CHARS)}`);

/** The two items a number could mean: the one we count as N, and the one other item the council numbers N. */
export function readings(n: number, items: readonly NumberedItem[]): { ours: NumberedItem | null; printed: NumberedItem | null } {
  const ours = items.find((i) => Number(i.seq) === n) ?? null;
  const printed = items.filter((i) => i !== ours && printedNumber(i.number) === n);
  return { ours, printed: printed.length === 1 ? printed[0]! : null };
}

/** How many of a line's words only one of two items has. */
function fit(line: string, ours: NumberedItem, printed: NumberedItem): { ours: number; printed: number } {
  const a = itemWords(ours);
  const b = itemWords(printed);
  const only = { ours: 0, printed: 0 };
  for (const w of wordsOf(line)) {
    if (a.has(w) && !b.has(w)) only.ours++;
    if (b.has(w) && !a.has(w)) only.printed++;
  }
  return only;
}

/** Whether a line under one item is plainly about the other. */
const plainlyPrinted = (f: { ours: number; printed: number }) => f.printed >= 8 && f.printed >= 3 * (f.ours + 1);

/**
 * The item each line belongs to, by its number and its words. null where the
 * number matches no item, or where a reply that has used the council's numbers
 * leaves a line that could be either. `moved` counts the lines that were not
 * where their number put them.
 */
export function placeLines(
  lines: readonly { item: number; text: string }[],
  items: readonly NumberedItem[],
): { items: (NumberedItem | null)[]; moved: number; slipped: boolean } {
  const read = lines.map((l) => {
    const r = readings(l.item, items);
    return { ...r, fit: r.ours && r.printed ? fit(l.text, r.ours, r.printed) : null };
  });
  const slipped = read.some((r) => r.fit && plainlyPrinted(r.fit));
  let moved = 0;
  const placed = read.map((r) => {
    if (!r.fit) {
      // One reading at most: a council that numbers its items on through the year has no item we count as 45.
      if (!r.ours && r.printed) moved++;
      return r.ours ?? r.printed;
    }
    if (!slipped || r.fit.ours > r.fit.printed) return r.ours;
    if (r.fit.ours === r.fit.printed) return null;
    moved++;
    return r.printed;
  });
  return { items: placed, moved, slipped };
}

/** The stored lines of a summary that are plainly about another item than the one they sit under. */
export function misplacedLines(lines: readonly { itemId: number; text: string }[], items: readonly NumberedItem[]): number {
  const seqOf = new Map(items.map((i) => [Number(i.id), Number(i.seq)]));
  return lines.filter((l) => {
    const seq = seqOf.get(Number(l.itemId));
    if (seq === undefined) return false;
    const { ours, printed } = readings(seq, items);
    return !!ours && !!printed && plainlyPrinted(fit(l.text, ours, printed));
  }).length;
}
