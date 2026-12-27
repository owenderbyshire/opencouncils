/**
 * The number to dial, from a phone as a council writes it: "020 7946 0000 (office hours)", "01632 960000/07700 900000".
 * Only the first number given. Null where there is none to dial ("Extension 1234"), so the text isn't made a link.
 */
export function dialled(text: string): string | null {
  const run = text.replace(/\+44\s*\(0\)/, "+44").match(/\+?\d[\d\s().-]*/)?.[0] ?? "";
  const number = run.replace(/[^\d+]/g, "");
  // Two numbers with only a space between them: ours have eleven digits.
  const first = /^0\d{13,}$/.test(number) ? number.slice(0, 11) : number;
  return /^\+?\d{10,13}$/.test(first) ? first : null;
}
