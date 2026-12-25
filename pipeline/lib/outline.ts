/**
 * How a page or a document is laid out, with its words masked: for writing a reader against a council's real page without
 * printing who is on it, because the pipeline's logs are public. A letter becomes "x" and a figure "9". The words that a
 * committee system uses for its own parts are left as they are.
 */
import { type HTMLElement, NodeType, parse } from "node-html-parser";
import { decodeEntities } from "./text";

/** None of these is anyone's name. Months are left out, because three of them are. */
const KEPT = new Set(
  `a additional absent agenda agendas and any apologies appendix appendices as at attached attendance attended attendees be been by cabinet called call cancelled committee
  confidential confirm consider contents council councillor councillors date decided decision decisions declaration declarations details document documents exempt extraordinary for from
  following held in information interest interests is item items kb mb meeting meetings members minute minutes motion motions no noted none not note notice notices of on open or
  other pack part paper papers paragraph pdf present previous private proposed public publication published purpose reason reasons receive recommend recommendation
  recommendations recommended recorded refused report reports resolved restricted schedule section start status sub summary supplement supplementary taken that the time title to
  type update urgent venue view visitor visitors vote voting was were with withdrawn yet approved agreed appendice`.split(/\s+/),
);

/** The same text with its words masked: "Item 4 - Fees for Jo Bloggs" is "Item 9 - Xxxx for Xx Xxxxxx". */
export function maskWords(text: string): string {
  return text.replace(/[\p{L}\p{M}\p{N}]+/gu, (word) => (KEPT.has(word.toLowerCase()) ? word : word.replace(/\p{Lu}/gu, "X").replace(/\p{N}/gu, "9").replace(/[^X9]/gu, "x")));
}

const SHOWN = 160;
const cut = (s: string) => (s.length > SHOWN ? `${s.slice(0, SHOWN)}… (${s.length})` : s);

/** Where a link goes, without what identifies the paper or the person: "/live/Document.ashx?(9)". */
function address(href: string): string {
  if (/^\s*(?:javascript|mailto|tel):/i.test(href)) return href.trim().split(":")[0];
  const [path, query] = decodeEntities(href)
    .replace(/^https?:\/\/[^/]+/i, "")
    .split("?");
  return path.replace(/\d{3,}/g, "999") + (query ? `?(${query.split("&").length})` : "");
}

function describe(el: HTMLElement): string {
  const id = el.getAttribute("id");
  const classes = (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  const href = el.getAttribute("href");
  // The page itself has no name, where the parser finds no body in it.
  return `${el.rawTagName?.toLowerCase() ?? "page"}${id ? `#${id}` : ""}${classes.map((c) => `.${c}`).join("")}${href ? ` -> ${address(href)}` : ""}`;
}

const LEFT_OUT = /^(?:script|style|noscript|svg|head|input|select|link|meta|iframe|br|hr|img)$/i;

/**
 * A page as a list of its parts, one to a line and indented by what they stand in, with the text of each. `within` is the
 * CSS selector of the part to show. An element that holds only another one shares its line.
 */
export function pageOutline(html: string, within?: string): string[] {
  const page = parse(html, { comment: false });
  const roots = within ? page.querySelectorAll(within) : [page.querySelector("body") ?? page];
  const lines: string[] = [];
  const walk = (el: HTMLElement, depth: number, before = "") => {
    const parts = el.childNodes.flatMap((n): Array<string | HTMLElement> => {
      if (n.nodeType === NodeType.ELEMENT_NODE) return LEFT_OUT.test((n as HTMLElement).rawTagName ?? "") ? [] : [n as HTMLElement];
      const text = decodeEntities(n.rawText).replace(/\s+/g, " ").trim();
      return n.nodeType === NodeType.TEXT_NODE && text ? [text] : [];
    });
    const name = `${before}${describe(el)}`;
    if (parts.length === 1 && typeof parts[0] !== "string") return walk(parts[0], depth, `${name} > `);
    const only = parts.length === 1 ? (parts[0] as string) : null;
    // An empty element says something only where it has a name of its own.
    if (parts.length || /[#.]/.test(describe(el))) lines.push(`${"  ".repeat(depth)}${name}${only ? `: ${cut(maskWords(only))}` : ""}`);
    if (only) return;
    for (const p of parts) {
      if (typeof p === "string") lines.push(`${"  ".repeat(depth + 1)}"${cut(maskWords(p))}"`);
      else walk(p, depth + 1);
    }
  };
  for (const root of roots) walk(root, 0);
  return lines;
}

/** A document's text line by line, as it is set out, with its words masked. */
export const textOutline = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => cut(maskWords(l.trimEnd())))
    .filter((l, i, all) => l || all[i - 1]);
