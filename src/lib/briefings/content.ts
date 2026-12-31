/**
 * A written briefing, as stored on its order and sent by email. Every point
 * cites the records it rests on; the email lists those records with links.
 */
import { PUBLISHED_BY, SITE } from "../site";
import type { BriefingKind } from "./config";

export interface BriefingPoint {
  text: string;
  /** Ids of the sources this point rests on (r…, u…, p…). */
  sources: string[];
}

export interface BriefingSource {
  id: string;
  kind: "record" | "upcoming" | "planned";
  title: string;
  /** The meeting's page here, or the council's forward plan entry. */
  url: string | null;
  date: string | null;
  council: string;
}

export interface BriefingContent {
  kind: BriefingKind;
  /** The council's or subject's name, as shown. */
  subject: string;
  question: string | null;
  /** The records cover `from` to `to`; the agenda and forward plans run to `until`. */
  from: string;
  to: string;
  until: string;
  summary: BriefingPoint | null;
  decided: BriefingPoint[];
  coming: BriefingPoint[];
  /** Points that answer the reader's question, where the records do. */
  answer: BriefingPoint[];
  sources: BriefingSource[];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const C = { ink: "#1c2630", ink2: "#475563", ink3: "#5f6c79", rule: "#dde3e8", bg: "#e9edf1", link: "#355d91" };
const SANS = "'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));

/** Source numbers as the reader sees them: 1, 2, 3 in the order listed. */
function numbering(c: BriefingContent): Map<string, number> {
  return new Map(c.sources.map((s, i) => [s.id, i + 1]));
}

export function briefingEmail(c: BriefingContent, ref: string, manageLink: string) {
  const n = numbering(c);
  const marks = (p: BriefingPoint) => p.sources.map((id) => n.get(id)).filter((x): x is number => x !== undefined);
  const subject = `Your briefing: ${c.subject}`;
  const scope =
    c.kind === "topic"
      ? `What councils across the UK decided on ${c.subject} from ${day(c.from)} to ${day(c.to)}, and what is coming up to ${day(c.until)}.`
      : `What ${c.subject} decided from ${day(c.from)} to ${day(c.to)}, and what is coming up to ${day(c.until)}.`;
  const sections: Array<{ title: string; points: BriefingPoint[] }> = [
    ...(c.question ? [{ title: "Your question", points: c.answer }] : []),
    { title: "What was decided", points: c.decided },
    { title: "Coming up", points: c.coming },
  ];
  const ai = "Written by AI from the council records listed at the end. Each point gives the numbers of the records it rests on. Check anything important against the council's own papers.";
  const noAnswer = "The records we hold don't answer this.";

  const textLines = [
    subject,
    `Reference ${ref}`,
    "",
    scope,
    ai,
    "",
    ...(c.summary ? [c.summary.text, ""] : []),
    ...sections.flatMap((s) => [
      s.title,
      ...(s.title === "Your question" ? [c.question ?? ""] : []),
      ...(s.points.length ? s.points.map((p) => `- ${p.text} [${marks(p).join(", ")}]`) : [s.title === "Your question" ? noAnswer : "Nothing in the records for this period."]),
      "",
    ]),
    "Sources",
    ...c.sources.map((s, i) => `${i + 1}. ${s.title}${s.date ? ` (${day(s.date)})` : ""}${s.url ? ` ${s.url}` : ""}`),
    "",
    `Your briefings and credits: ${manageLink}`,
    `Questions or a problem with this briefing: ${SITE.contactEmail}, quoting ${ref}.`,
    "",
    PUBLISHED_BY,
  ];

  const point = (p: BriefingPoint) =>
    `<li style="margin:0 0 10px">${esc(p.text)} <span style="color:${C.ink3};font-size:13px">[${marks(p).join(", ")}]</span></li>`;
  const section = (s: { title: string; points: BriefingPoint[] }) =>
    `<h2 style="margin:26px 0 8px;font-family:${SERIF};font-size:20px;font-weight:600">${esc(s.title)}</h2>` +
    (s.title === "Your question" && c.question ? `<p style="margin:0 0 10px;font-style:italic;color:${C.ink2}">${esc(c.question)}</p>` : "") +
    (s.points.length
      ? `<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.6">${s.points.map(point).join("")}</ul>`
      : `<p style="margin:0;font-size:15px;color:${C.ink2}">${esc(s.title === "Your question" ? noAnswer : "Nothing in the records for this period.")}</p>`);
  const source = (s: BriefingSource, i: number) =>
    `<li value="${i + 1}" style="margin:0 0 6px">${s.url ? `<a href="${esc(s.url)}" style="color:${C.link}">${esc(s.title)}</a>` : esc(s.title)}${s.date ? ` <span style="color:${C.ink3}">(${esc(day(s.date))})</span>` : ""}</li>`;

  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:${C.bg};font-family:${SANS};color:${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border-radius:10px"><tr><td style="padding:28px 28px 24px">
<p style="margin:0;font-family:${SERIF};font-size:17px;font-weight:600">${esc(SITE.name)}</p>
<h1 style="margin:18px 0 4px;font-family:${SERIF};font-size:26px;line-height:1.2;font-weight:600">${esc(c.subject)}</h1>
<p style="margin:0 0 4px;font-size:15px;line-height:1.5;color:${C.ink2}">${esc(scope)}</p>
<p style="margin:0 0 16px;font-size:13px;color:${C.ink3}">Reference ${esc(ref)}</p>
<p style="margin:0 0 16px;padding:10px 12px;border:1px solid ${C.rule};border-radius:6px;font-size:13px;line-height:1.5;color:${C.ink2}">${esc(ai)}</p>
${c.summary ? `<p style="margin:0;font-size:16px;line-height:1.6">${esc(c.summary.text)} <span style="color:${C.ink3};font-size:13px">[${marks(c.summary).join(", ")}]</span></p>` : ""}
${sections.map(section).join("\n")}
<h2 style="margin:28px 0 8px;font-family:${SERIF};font-size:18px;font-weight:600">Sources</h2>
<ol style="margin:0;padding-left:22px;font-size:14px;line-height:1.5">${c.sources.map(source).join("")}</ol>
<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:${C.ink3}"><a href="${esc(manageLink)}" style="color:${C.link}">Your briefings and credits</a>. Questions or a problem with this briefing: ${esc(SITE.contactEmail)}, quoting ${esc(ref)}.</p>
<p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:${C.ink3}">${esc(PUBLISHED_BY)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text: textLines.join("\n") };
}

/** The email sent when a briefing couldn't be written: the credit is back. */
export function briefingFailedEmail(subjectName: string, ref: string, manageLink: string) {
  const subject = `We couldn't write your briefing: ${subjectName}`;
  const body = [
    `We couldn't write your briefing on ${subjectName} (reference ${ref}). Your credit has been returned, so you can order again.`,
    `This usually means we hold too few records on the subject for the period. If it happens again, write to ${SITE.contactEmail} quoting ${ref}.`,
  ];
  const text = [...body, "", `Your briefings and credits: ${manageLink}`, PUBLISHED_BY].join("\n\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:${C.bg};font-family:${SANS};color:${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#fff;border-radius:10px"><tr><td style="padding:28px">
<p style="margin:0;font-family:${SERIF};font-size:17px;font-weight:600">${esc(SITE.name)}</p>
${body.map((b) => `<p style="margin:16px 0 0;font-size:15px;line-height:1.5">${esc(b)}</p>`).join("")}
<p style="margin:20px 0 0"><a href="${esc(manageLink)}" style="color:${C.link}">Your briefings and credits</a></p>
<p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:${C.ink3}">${esc(PUBLISHED_BY)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text };
}
