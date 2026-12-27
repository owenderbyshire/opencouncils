/**
 * Look only: how a public page or a document is laid out, with its words masked (pipeline/lib/outline.ts), so that a
 * reader can be written against a council's real pages without printing who is on them. Stores nothing.
 *
 *   pnpm pipeline page-outline --urls <address>[,<address>] [--within "#main"] [--lines 400]
 *   pnpm pipeline page-outline --urls <address> --follow summary-of-decisions,minutes   # and up to five papers it links to with those words in their title
 */
import { parse } from "node-html-parser";
import { fetchBytes } from "../lib/http";
import type { Job } from "../lib/job";
import { maskWords, pageOutline, textOutline } from "../lib/outline";
import { pdfText } from "../lib/pdf";
import { decodeEntities } from "../lib/text";
import { argNumber, argString } from "../lib/util";

const FOLLOWED = 5;

/** The addresses a page links to under a text that has any of the words, hyphens standing for spaces. */
export function linksNamed(html: string, pageUrl: string, words: string[]): Array<{ text: string; url: string }> {
  const out = new Map<string, string>();
  for (const a of parse(html).querySelectorAll("a[href]")) {
    const text = decodeEntities(a.text).replace(/\s+/g, " ").trim();
    if (!words.some((w) => text.toLowerCase().includes(w.toLowerCase().replaceAll("-", " ")))) continue;
    const url = URL.parse(decodeEntities(a.getAttribute("href")!), pageUrl);
    if (url?.protocol.startsWith("http") && !out.has(url.href)) out.set(url.href, text);
  }
  return [...out].map(([url, text]) => ({ url, text }));
}

export const pageOutlineJob: Job = {
  name: "page-outline",
  description: "Look only: how the given pages and documents are laid out, their words masked",
  async run(ctx) {
    const urls = (argString(ctx.args, "urls") ?? "").split(",").filter(Boolean);
    const within = argString(ctx.args, "within");
    const most = argNumber(ctx.args, "lines") ?? 400;
    const follow = (argString(ctx.args, "follow") ?? "").split(",").filter(Boolean);
    /** Shows one address, and gives back the page's own HTML where it is a page. */
    const show = async (name: string, url: string): Promise<string | null> => {
      const r = await fetchBytes(url);
      if (!r.ok) {
        ctx.log(`${name}: ${r.error}`);
        return null;
      }
      const text = new TextDecoder().decode(r.bytes);
      const pdf = text.startsWith("%PDF");
      const lines = pdf ? textOutline(await pdfText(r.bytes)) : pageOutline(text, within);
      ctx.log(`${name}: ${pdf ? "a PDF" : "a page"} of ${r.bytes.length} bytes, ${lines.length} lines\n${lines.slice(0, most).join("\n")}`);
      return pdf ? null : text;
    };
    for (const [i, url] of urls.entries()) {
      const page = await show(`page ${i + 1}`, url);
      for (const link of page && follow.length ? linksNamed(page, url, follow).slice(0, FOLLOWED) : []) await show(`page ${i + 1}, "${maskWords(link.text)}"`, link.url);
    }
  },
};
