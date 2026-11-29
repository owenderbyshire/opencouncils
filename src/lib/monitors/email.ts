/**
 * The email sent once when a reader's monitor starts. Stripe sends the
 * receipt; this says what the monitor covers and links to where it is
 * changed or cancelled.
 */
import type { Locale } from "@/i18n/config";
import { monitorMessages } from "@/i18n/messages/monitors";
import { emailToken } from "@/lib/email/token";
import { SITE } from "@/lib/site";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function manageLink(subscriberId: string): string {
  return `${SITE.url}/follow?u=${encodeURIComponent(subscriberId)}&t=${emailToken("manage", subscriberId) ?? ""}#monitor`;
}

export function monitorStartedEmail(locale: Locale, subscriberId: string, councilNames: string[]) {
  const m = monitorMessages[locale];
  const t = m.email;
  const link = manageLink(subscriberId);
  const help = t.help.replace("{contact}", SITE.contactEmail);
  const text = [t.intro, "", ...councilNames.map((n) => `- ${n}`), "", t.gets, "", ...m.gets.map((g) => `- ${g}`), "", `${t.manage}: ${link}`, "", help].join("\n");
  const list = (items: readonly string[]) =>
    `<ul style="margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6">${items.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px 12px;background:#e9edf1;font-family:'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1c2630">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#fff;border-radius:10px"><tr><td style="padding:28px 28px 24px">
<p style="margin:0;font-family:Georgia,serif;font-size:17px;font-weight:600">${esc(SITE.name)}</p>
<p style="margin:18px 0 8px;font-size:15px;line-height:1.5">${esc(t.intro)}</p>
${list(councilNames)}
<p style="margin:0 0 8px;font-size:15px;line-height:1.5">${esc(t.gets)}</p>
${list(m.gets)}
<p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#1c2630;color:#fff;text-decoration:none;padding:10px 16px;border-radius:4px;font-weight:600">${esc(t.manage)}</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#5f6c79">${esc(help)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject: t.subject, html, text };
}
