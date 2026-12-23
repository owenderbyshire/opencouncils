/** Recognises the systems that run councils' planning registers, from their addresses, and finds one on a council's page. */
import type { HTMLElement } from "node-html-parser";

export type RegisterKind = "idox" | "arcus" | "northgate" | "ocella" | "tascomi" | "agile" | "planning-register" | "swift" | "civica" | "ni";

const KINDS: Array<[RegisterKind, RegExp]> = [
  ["ni", /planningregister\.planningsystemni\.gov\.uk/i],
  ["idox", /online-applications|\/(publicaccess[^/]*|[a-z]*pa|eplanning|planning-publicaccess)\/(search|applicationDetails|simpleSearch|weeklyList)[^/]*\.do|\/search\.do\?|https?:\/\/(publicaccess|pa|planningpublicaccess)[^/]*\/?$/i],
  ["arcus", /\/s\/(be-)?register-view|arcus_be|\.my\.site\.com\/(pr|en)|arcusbe\./i],
  ["northgate", /planningexplorer|\/northgate\/|\/Presentation\/Planning\//i],
  ["ocella", /ocella/i],
  ["tascomi", /tascomi|\/planning\/index\.html\?fa=/i],
  ["agile", /agileapplications/i],
  ["planning-register", /planning-register\.co\.uk|\/Search\/Planning\/Advanced|\/Planning\/Display|\/Disclaimer\?returnUrl/i],
  ["swift", /swiftlg|wphappcriteria|swift\/apas/i],
  ["civica", /civica(?!epay)|w2webparts|\/planningpages/i],
];

export const registerKind = (url: string): RegisterKind | null => KINDS.find(([, re]) => re.test(url))?.[0] ?? null;

/** The register a council's page links to, or else the page most likely to lead there. */
export function registerLinks(page: HTMLElement, base: string): { register: string | null; next: string | null } {
  let next: string | null = null;
  for (const a of page.querySelectorAll("a[href]")) {
    let url: URL;
    try {
      url = new URL(a.getAttribute("href")!, base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (registerKind(url.href)) return { register: url.href, next: null };
    const text = a.text.replace(/\s+/g, " ").trim();
    url.hash = "";
    if (!next && url.href !== base && /(search|view|find|see|look|track|comment|register|public access|online).{0,40}planning|planning.{0,30}(search|register|portal|online|public access)/i.test(text)) next = url.href;
  }
  return { register: null, next };
}

/** The addresses a reader would need, first the one to open. */
export function pagesToRead(kind: RegisterKind, url: string): string[] {
  const u = new URL(url);
  if (kind === "idox") {
    const folder = u.pathname.match(/^\/[^/.]+(?=\/|$)/)?.[0] ?? "/online-applications";
    const base = `${u.origin}${folder}`;
    return [`${base}/search.do?action=weeklyList&searchType=Application`, `${base}/weeklyListResults.do?action=firstPage`, `${base}/applicationDetails.do?activeTab=summary&keyVal=X`];
  }
  if (kind === "arcus") return [url, `${u.origin}${u.pathname.replace(/\/s\/.*$/, "")}/s/sfsites/aura`];
  return [url];
}
