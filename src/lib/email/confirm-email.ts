/** The email that asks someone to confirm. It names what they chose, but never repeats the words they typed, so the form can't carry someone else's text into an inbox. */
import { EN_ORIGIN, type Locale } from "@/i18n/config";
import { followMessages } from "@/i18n/messages/follow";
import { monitorMessages } from "@/i18n/messages/monitors";
import { councilConfig, councilShort } from "@/lib/councils";
import { PUBLISHED_BY } from "@/lib/site";
import { topicName } from "@/lib/topics";
import type { Choices } from "./choices";
import { senderAddress } from "./send";
import { emailToken } from "./token";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `needsMonitor`: same-day alerts are part of a council monitor (sameDayNeedsMonitor in src/data/monitors.ts). */
export function confirmEmail(locale: Locale, id: string, { councils, topics, keywords, instant }: Choices, needsMonitor: boolean) {
  const t = followMessages[locale].confirmEmail;
  const contacts = followMessages[locale].contacts.replace("{sender}", senderAddress());
  const link = `${EN_ORIGIN}/api/email/confirm?u=${encodeURIComponent(id)}&t=${emailToken("confirm", id) ?? ""}&lang=${locale}`;
  const names = [
    ...councils.map((c) => councilShort(locale, councilConfig(c)!)),
    ...topics.map((s) => topicName(locale, s)),
    ...(keywords.length ? [t.keywordCount.replace("{n}", String(keywords.length))] : []),
    ...(instant ? [needsMonitor ? monitorMessages[locale].signUp.instant : t.instant] : []),
  ];
  const text = [t.intro, "", ...names.map((n) => `- ${n}`), "", `${t.button}: ${link}`, "", t.ignore, "", contacts, "", PUBLISHED_BY].join("\n");
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;padding:24px 12px;background:#e9edf1;font-family:'IBM Plex Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1c2630">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#fff;border-radius:10px"><tr><td style="padding:28px 28px 24px">
<p style="margin:0;font-family:Georgia,serif;font-size:17px;font-weight:600">OpenCouncils</p>
<p style="margin:18px 0 8px;font-size:15px;line-height:1.5">${esc(t.intro)}</p>
<ul style="margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6">${names.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
<p style="margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#1c2630;color:#fff;text-decoration:none;padding:10px 16px;border-radius:4px;font-weight:600">${esc(t.button)}</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#5f6c79">${esc(t.ignore)}</p>
<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:#5f6c79">${esc(contacts)}</p>
<p style="margin:14px 0 0;font-size:12px;line-height:1.5;color:#5f6c79">${esc(PUBLISHED_BY)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject: t.subject, html, text };
}
