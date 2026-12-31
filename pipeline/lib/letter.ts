/**
 * How our emails look and read: a dark band with the title, then groups of entries. The weekly email and the same-day
 * alerts are both made of these parts, and the plain-text copy is written from the same entries as the designed one.
 */
import { absUrl, EN_ORIGIN } from "../../src/i18n/config";
import { formatNumber } from "../../src/i18n/format";
import { emailToken } from "../../src/lib/email/token";
import { PUBLISHED_BY } from "../../src/lib/site";

export type Lang = "en" | "cy";

export type Entry = {
  /** Kept in the log once sent, so that the reader is never shown it again. */
  key?: string;
  /** Its place among those shown. The list itself runs from the most important, so a shorter email keeps those. */
  order: number;
  label: string;
  head: string;
  url: string;
  body?: string[];
  /** Whether AI wrote the head or the body. The label says so. */
  ai?: boolean;
};

export type Section = {
  title: string;
  url?: string;
  note?: string;
  entries: Entry[];
  /** How many there are in all, shown or not. */
  total: number;
  /** Where to see the rest. */
  more?: { url: string; text: string };
  /** One line for each entry: its label, then its name, with anything more about it in small letters underneath. */
  lines?: boolean;
  /** What the reader is watching for, shown in bold where an entry has it. */
  mark?: RegExp;
};

export type Group = { title?: string; url?: string; note?: string; sections: Section[] };

export type Letter = { subject: string; html: string; text: string; unsubscribe: string; shown: string[] };

const L = {
  en: {
    ai: "AI summary",
    aiNote: "AI summaries are written from each council's own papers and can contain mistakes. Every entry links to the record.",
    more: (n: string) => `And ${n} more.`,
    all: (n: string) => `${n} new.`,
    meetings: (n: string) => `${n} in the next fortnight.`,
    foot: "OpenCouncils is independent and free. It isn't run by any council.",
    why: "You get this because you asked for it on OpenCouncils.",
    change: "Change what you get",
    stop: "Stop all emails",
  },
  cy: {
    ai: "crynodeb AI",
    aiNote: "Mae crynodebau AI yn cael eu hysgrifennu o bapurau pob cyngor ei hun a gallant gynnwys camgymeriadau. Mae pob eitem yn cysylltu â'r cofnod.",
    more: (n: string) => `A ${n} arall.`,
    all: (n: string) => `${n} newydd.`,
    meetings: (n: string) => `${n} yn y pythefnos nesaf.`,
    foot: "Mae OpenCouncils yn annibynnol ac am ddim. Nid yw'n cael ei redeg gan unrhyw gyngor.",
    why: "Rydych chi'n cael hwn am i chi ofyn amdano ar OpenCouncils.",
    change: "Newid beth rydych chi'n ei gael",
    stop: "Stopio pob e-bost",
  },
} as const;

/** The site's own colours (src/app/globals.css). */
const C = { ink: "#1c2630", ink2: "#475563", ink3: "#5f6c79", rule: "#dce2e7", ground: "#e9edf1", accent: "#e8b708" };
const SANS = "'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const link = (url: string, text: string, style = "") => `<a href="${esc(url)}" style="color:${C.ink};${style}">${esc(text)}</a>`;
/** The text with every match in bold: splitting on a pattern in brackets puts the matches at the odd places. */
const marked = (text: string, mark: RegExp | undefined) =>
  mark ? text.split(new RegExp(`(${mark.source})`, mark.flags)).map((part, n) => (n % 2 ? `<strong style="color:${C.ink}">${esc(part)}</strong>` : esc(part))).join("") : esc(text);

/** "Saturday 19 December", "Sat 19 Dec" when short, or "19 December" without the day of the week. */
export function dayMonth(lang: Lang, iso: string, form: "long" | "short" | "date" = "long"): string {
  const parts = form === "date" ? ({ month: "long" } as const) : { weekday: form, month: form };
  return new Intl.DateTimeFormat(lang === "cy" ? "cy-GB" : "en-GB", { ...parts, day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`)).replace(",", "");
}

/**
 * Where the site itself answers. Its short address sends people on to this one, and a mail program's own stop button
 * must not be sent on (RFC 8058, section 3.1).
 */
const HOME = (process.env.SITE_URL || EN_ORIGIN).replace(/\/$/, "");

/** The address of one of the site's pages in the reader's language. */
export const page = (lang: Lang, path: string) => absUrl(lang, path).replace(EN_ORIGIN, HOME);

/** The link that stops every email to a reader. A mail program's own stop button posts to it. */
export const stopLink = (lang: Lang, readerId: string) => `${HOME}/api/email/stop?u=${encodeURIComponent(readerId)}&t=${emailToken("digest", readerId) ?? ""}&lang=${lang}`;

/** Gmail cuts an email off at 102 KB, and the links to change and stop are at its foot. */
const MOST_BYTES = 100_000;
/** Entries shown in each section, and lines in each list of meetings, tried in turn until the email is short enough. */
const SHORTER = [[8, 8], [6, 6], [4, 4], [3, 3], [2, 2], [1, 1], [1, 0], [0, 0]];

/** Writes an email for one reader. A long one shows fewer entries in each section and says how many more there are. */
export function letter(lang: Lang, readerId: string, parts: { subject: string; title: string; under: string; groups: Group[]; quiet?: string | null }): Letter {
  let written = write(lang, readerId, parts, Infinity, Infinity);
  for (const [entries, lines] of SHORTER) {
    if (Buffer.byteLength(written.html) <= MOST_BYTES) break;
    written = write(lang, readerId, parts, entries, lines);
  }
  return written;
}

function write(lang: Lang, readerId: string, { subject, title, under, groups, quiet }: Parameters<typeof letter>[2], mostEntries: number, mostLines: number): Letter {
  const l = L[lang];
  const unsubscribe = stopLink(lang, readerId);
  const manage = `${page(lang, "/follow")}?u=${encodeURIComponent(readerId)}&t=${emailToken("manage", readerId) ?? ""}`;
  const rows: string[] = [];
  const text = [`OpenCouncils`, `${title}: ${under}`, ""];
  const shown: Entry[] = [];

  const heading = (level: 2 | 3, name: string, url: string | undefined, note: string | undefined) => {
    rows.push(`<tr><td style="padding:${level === 2 ? 30 : 20}px 32px 0"><h${level} style="margin:0;font-family:${SERIF};font-size:${level === 2 ? 22 : 18}px;line-height:1.25;font-weight:600;color:${C.ink}">${url ? link(url, name) : esc(name)}</h${level}>${note ? `<p style="margin:4px 0 0;font-size:13px;line-height:1.5;color:${C.ink3}">${esc(note)}</p>` : ""}</td></tr>`);
    text.push(level === 2 ? name.toUpperCase() : name, ...(note ? [note] : []), "");
  };

  for (const g of groups) {
    if (g.title) heading(2, g.title, g.url, g.note);
    for (const s of g.sections) {
      const kept = s.entries.slice(0, s.lines ? mostLines : mostEntries).sort((a, b) => a.order - b.order);
      const rest = s.total - kept.length;
      shown.push(...kept);
      heading(g.title ? 3 : 2, s.title, s.url, s.note);
      const cells = kept.map((e) => {
        const label = e.ai ? `${e.label} (${l.ai})` : e.label;
        if (s.lines) {
          text.push(`${label}: ${e.head}`, ...(e.body ?? []), e.url, "");
          const more = (e.body ?? []).map((b) => `<span style="display:block;font-size:13px;line-height:1.45;color:${C.ink3}">${esc(b)}</span>`).join("");
          return `<tr><td valign="top" width="128" style="padding:6px 12px 6px 0;font-size:14px;line-height:1.4;color:${C.ink2}">${esc(label)}</td><td valign="top" style="padding:6px 0;font-size:15px;line-height:1.35">${link(e.url, e.head, "font-weight:600")}${more}</td></tr>`;
        }
        text.push(label, e.head, ...(e.body ?? []), e.url, "");
        return `<tr><td style="padding:12px 0 14px;border-bottom:1px solid ${C.rule}"><p style="margin:0;font-size:13px;line-height:1.45;color:${C.ink3}">${esc(label)}</p><p style="margin:2px 0 0;font-size:16px;line-height:1.35">${link(e.url, e.head, "font-weight:600")}</p>${(e.body ?? []).map((b) => `<p style="margin:5px 0 0;font-size:15px;line-height:1.5;color:${C.ink2}">${marked(b, s.mark)}</p>`).join("")}</td></tr>`;
      });
      if (cells.length) rows.push(`<tr><td style="padding:${s.lines ? 6 : 0}px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cells.join("")}</table></td></tr>`);
      if (rest > 0) {
        const count = (kept.length ? l.more : s.lines ? l.meetings : l.all)(formatNumber(lang, rest));
        rows.push(`<tr><td style="padding:10px 32px 0;font-size:14px;line-height:1.5;color:${C.ink2}">${esc(count)}${s.more ? ` ${link(s.more.url, s.more.text)}` : ""}</td></tr>`);
        text.push(count, ...(s.more ? [`${s.more.text}: ${s.more.url}`] : []), "");
      }
    }
  }
  if (quiet) {
    rows.push(`<tr><td style="padding:28px 32px 0;font-size:14px;line-height:1.5;color:${C.ink2}">${esc(quiet)}</td></tr>`);
    text.push(quiet, "");
  }

  const foot = [...(shown.some((e) => e.ai) ? [l.aiNote] : []), l.foot, PUBLISHED_BY];
  rows.push(`<tr><td style="padding:28px 32px 28px;font-size:13px;line-height:1.55;color:${C.ink3}">${foot.map((f) => `<p style="margin:0 0 10px">${esc(f)}</p>`).join("")}<p style="margin:0">${esc(l.why)} ${link(manage, l.change)}. ${link(unsubscribe, l.stop)}.</p></td></tr>`);
  text.push(...foot, "", l.why, `${l.change}: ${manage}`, `${l.stop}: ${unsubscribe}`);

  const first = groups.flatMap((g) => g.sections).flatMap((s) => s.entries)[0];
  const preview = [first?.head, ...(first?.body ?? [])].filter(Boolean).join(". ").slice(0, 140);
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.ground}">
<div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;font-family:${SANS};color:${C.ink}">
<tr><td style="background:${C.ink};border-top:4px solid ${C.accent};padding:20px 32px 22px"><p style="margin:0;font-family:${SERIF};font-size:17px;font-weight:600;color:#ffffff">OpenCouncils</p><h1 style="margin:14px 0 0;font-family:${SERIF};font-size:28px;line-height:1.15;font-weight:600;color:#ffffff">${esc(title)}</h1><p style="margin:6px 0 0;font-size:15px;color:#c9d3dc">${esc(under)}</p></td></tr>
${rows.join("\n")}
</table></td></tr></table></body></html>`;
  return { subject, html, text: text.join("\n"), unsubscribe, shown: shown.flatMap((e) => (e.key ? [e.key] : [])) };
}
