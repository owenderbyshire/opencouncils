/** A web address printed in a text: up to a space, a quotation mark, an angle bracket or the start of the next address. */
const ADDRESS = /\b(?:https?:\/\/|www\.)(?:(?!https?:\/\/)[^\s<>"“”‘’])+/gi;

/** Without the full stop, comma or bracket that belongs to the sentence round it. A bracket the address opened itself stays. */
function withoutEnd(address: string): string {
  let a = address;
  for (;;) {
    const last = a.at(-1) ?? "";
    const opens = last === ")" ? "(" : last === "]" ? "[" : null;
    const unopened = opens !== null && a.split(last).length > a.split(opens).length;
    if (!/[.,;:!?'…]/.test(last) && !unopened) return a;
    a = a.slice(0, -1);
  }
}

/** Where an address leads, or null for one that no reader could open. */
function hrefOf(address: string): string | null {
  const href = /^www\./i.test(address) ? `https://${address}` : address;
  if (!URL.canParse(href)) return null;
  const { hostname, username } = new URL(href);
  return !username && /^[^.]+(\.[^.]+)+$/.test(hostname) && hostname !== "www" ? href : null;
}

export interface TextPart {
  text: string;
  href?: string;
}

/**
 * A council's own words cut up where they print a web address, so that a page can make each address a link. Every word
 * stays as published. The parliament sites use the same rule (packages/engine/src/text-links.ts there).
 */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const m of text.matchAll(ADDRESS)) {
    const address = withoutEnd(m[0]);
    const href = hrefOf(address);
    if (!href) continue;
    if (m.index > from) parts.push({ text: text.slice(from, m.index) });
    parts.push({ text: address, href });
    from = m.index + address.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
