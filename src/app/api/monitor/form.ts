import "server-only";
import { NextResponse } from "next/server";
import { papersHeld } from "@/data/council";
import { getSubscriber } from "@/data/subscribers";
import { href, isLocale, type Locale } from "@/i18n/config";
import { checkEmailToken } from "@/lib/email/token";
import { LIVE_COUNCILS } from "@/lib/councils";

const LIVE = new Set(LIVE_COUNCILS.map((c) => c.id));

/**
 * Reads a monitor or briefing form posted from /follow. The reader is known only by the
 * signed link from their emails (no accounts), so every request carries the
 * subscriber id and its "manage" token.
 */
export async function monitorForm(req: Request, area: "monitor" | "briefing" = "monitor") {
  const anchor = area === "monitor" ? "monitor" : "briefings";
  const form = await req.formData();
  const l = String(form.get("lang") ?? "en");
  const locale: Locale = isLocale(l) ? l : "en";
  const origin = new URL(req.url).origin;
  const u = String(form.get("u") ?? "");
  const t = String(form.get("t") ?? "");
  const ok = u.length > 0 && u.length <= 100 && checkEmailToken("manage", u, t);
  const page = ok ? `${origin}${href(locale, "/follow")}?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}` : `${origin}${href(locale, "/follow")}?error=link`;
  const back = (status?: string) => NextResponse.redirect(ok && status ? `${page}&${area}=${status}#${anchor}` : `${page}#${anchor}`, 303);
  const reader = ok ? await getSubscriber(u) : null;
  const active = reader?.status === "active" ? reader : null;
  /** Ticked councils the reader follows and whose agendas and minutes we hold, in the order ticked: nobody pays for a council we can't read. */
  const held = await papersHeld();
  const councils = [...new Set(form.getAll("council").map(String))].filter((c) => LIVE.has(c) && held[c]?.agendas && held[c]?.minutes && (active?.councils ?? []).includes(c));
  /** Anyone with a valid link, active or not: cancelling and the billing page must work after they stop our emails. */
  return { form, locale, origin, reader: active, holder: reader, back, councils };
}
