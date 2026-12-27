/**
 * The emails the law asks for when someone buys a council monitor, a topic watch or briefing credits (what they bought,
 * the price, how to stop, the right to cancel, the seller and the full terms of sale), and when anyone cancels a plan,
 * from our Cancel button or from Stripe's billing page. The words are built here, free of server imports, so they can be
 * tested; `plan-send.ts` sends each once.
 */
import type { Locale } from "@/i18n/config";
import { formatDate, formatMoney } from "@/i18n/format";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { SITE } from "@/lib/site";
import type { MonitorPlanId } from "./plans";
import { cancelUntil } from "./rights";

export type PlainEmail = { subject: string; text: string; html: string };

export function money(locale: Locale, pence: number): string {
  return formatMoney(locale, pence / 100, pence % 100 === 0 ? 0 : 2);
}

function fill(s: string, v: Record<string, string>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const termsUrl = (part: "monitors" | "briefings") => `${SITE.url}/follow/terms#${part}`;

/** The terms of sale for one part, as plain text, so the email carries them in full and not only a link. */
export function termsText(locale: Locale, part: "monitors" | "briefings"): string {
  const t = saleTermsMessages[locale];
  const sections = part === "monitors" ? t.monitors : t.briefings;
  const title = `${t.title}: ${part === "monitors" ? t.monitorsTitle : t.briefingsTitle}`;
  return [title, t.updated, ...sections.flatMap((s) => [`\n${s.h}`, ...s.p])].join("\n\n");
}

/** Plain text and the same in simple HTML: paragraphs split on blank lines, line breaks kept. */
function both(subject: string, text: string): PlainEmail {
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;font-family:'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1c2630;font-size:15px;line-height:1.5"><div style="max-width:600px;margin:0 auto">${text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${esc(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("")}</div></body></html>`;
  return { subject, text, html };
}

export function welcomeEmail(
  locale: Locale,
  p: { plan: MonitorPlanId; covers: string[]; pricePence: number; paidAt: Date; manage: string },
): PlainEmail {
  const t = saleTermsMessages[locale];
  const v = {
    covers: p.covers.join(", "),
    price: money(locale, p.pricePence),
    manage: p.manage,
    date: formatDate(locale, cancelUntil(p.paidAt)),
    terms: termsUrl("monitors"),
  };
  const lead = p.plan === "topic" ? t.welcomeTopic : p.plan === "five" ? t.welcomeFive : t.welcomeOne;
  const parts = [lead, ...t.welcomeMonth, t.contract, t.termsBelow].map((s) => fill(s, v));
  return both(t.welcomeSubject, `${parts.join("\n\n")}\n\n\n${termsText(locale, "monitors")}\n\n${SITE.name}`);
}

/** "council monitor" or "topic watch". */
export function planName(locale: Locale, plan: string): string {
  const t = saleTermsMessages[locale];
  return plan === "topic" ? t.planTopic : plan === "five" ? t.planFive : t.planOne;
}

export function cancelEmail(locale: Locale, p: { plan: string; endsOn: string; manage: string }): PlainEmail {
  const t = saleTermsMessages[locale];
  const v = {
    date: formatDate(locale, p.endsOn),
    manage: p.manage,
    plan: planName(locale, p.plan),
  };
  return both(fill(t.cancelSubject, v), `${t.cancelBody.map((s) => fill(s, v)).join("\n\n")}\n\n${SITE.name}`);
}

/** To someone whose mail program stopped our emails while a plan of theirs is still being paid for. */
export function stillRunningEmail(locale: Locale, p: { plan: string; manage: string }): PlainEmail {
  const t = saleTermsMessages[locale];
  const v = { plan: planName(locale, p.plan), manage: p.manage };
  return both(fill(t.runningSubject, v), `${t.runningBody.map((s) => fill(s, v)).join("\n\n")}\n\n${SITE.name}`);
}

export function creditEmail(locale: Locale, p: { credits: number; amountPence: number; paidAt: Date; manage: string }): PlainEmail {
  const t = saleTermsMessages[locale];
  const body = fill(t.creditBody, {
    n: String(p.credits),
    credits: p.credits === 1 ? t.creditOne : t.creditMany,
    price: money(locale, p.amountPence),
    date: formatDate(locale, cancelUntil(p.paidAt)),
  });
  const parts = [body, fill(t.orderBriefings, { manage: p.manage }), t.contract, fill(t.termsBelow, { terms: termsUrl("briefings") })];
  return both(t.creditSubject, `${parts.join("\n\n")}\n\n\n${termsText(locale, "briefings")}\n\n${SITE.name}`);
}

/**
 * The reply when someone cancels by email, phone or post within the 14 days: the plan has ended at once and is refunded.
 * Written for the person handling it to send, since the refund is made by hand (docs/monitors.md).
 */
export function refundEmail(locale: Locale, p: { plan: string; endedOn: string; amount: string; refundBy: string }): PlainEmail {
  const t = saleTermsMessages[locale];
  const body = fill(t.refundBody, { plan: planName(locale, p.plan), date: formatDate(locale, p.endedOn), amount: p.amount, refundBy: formatDate(locale, p.refundBy) });
  return both(t.refundSubject, `${body}\n\n${SITE.name}`);
}
