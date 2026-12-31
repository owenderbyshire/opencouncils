/**
 * Links in emails. Opening one shows a page with one button, because mail scanners open links and would otherwise
 * confirm or stop on someone's behalf; the button posts back here. A mail program's own stop button posts straight here
 * and is answered without a redirect, as its rules ask (RFC 8058, section 3.1). The signed token must match either way.
 */
import type { NextRequest } from "next/server";
import { getDb } from "@/db";
import { followMessages } from "@/i18n/messages/follow";
import { afterResponse } from "@/lib/after-response";
import { confirmReader, stopReader } from "@/lib/email/readers";
import { checkEmailToken, emailToken } from "@/lib/email/token";
import { pageAfterStop, tellAfterOneClick } from "@/lib/monitors/after-stop";

type Purpose = "confirm" | "digest";

function read(request: NextRequest, purpose: Purpose) {
  const p = request.nextUrl.searchParams;
  const id = p.get("u") ?? "";
  const lang = p.get("lang") === "cy" ? ("cy" as const) : ("en" as const);
  const ok = Boolean(id) && id.length <= 100 && checkEmailToken(purpose, id, p.get("t") ?? "");
  return { id, lang, ok };
}

/** Whether the request came from a mail program's own stop button, not from the button on our page. */
async function fromMailProgram(request: NextRequest): Promise<boolean> {
  const form = await request.formData().catch(() => null);
  return form?.get("List-Unsubscribe") === "One-Click";
}

export async function act(request: NextRequest, purpose: Purpose): Promise<Response> {
  const { id, lang, ok } = read(request, purpose);
  const oneClick = purpose === "digest" && (await fromMailProgram(request));
  const saved = !ok ? "unknown" : purpose === "confirm" ? await confirmReader(getDb(), id) : await stopReader(getDb(), id);
  if (oneClick) {
    if (saved === "failed") return new Response("Not stopped. Please try again.", { status: 503 });
    if (saved === "saved") afterResponse(() => tellAfterOneClick(id));
    return ok ? new Response("Stopped.") : new Response("That link didn't work.", { status: 404 });
  }
  // Once confirmed, the reader lands on their own page, where a monitor or a briefing can be bought. The link that proved the
  // address was sent to it alone, as the one in every email is. A reader we no longer hold gets no emails, so for them the
  // emails have stopped.
  const confirmed = `u=${encodeURIComponent(id)}&t=${emailToken("manage", id)}&confirmed=1`;
  const outcome =
    saved === "failed" ? "error=save"
    : purpose === "digest" && ok ? await pageAfterStop(id)
    : saved === "saved" ? confirmed
    : saved === "full" ? `${confirmed}&full=1`
    : "error=link";
  return Response.redirect(new URL(`${lang === "cy" ? "/cy/follow" : "/follow"}?${outcome}`, request.nextUrl.origin), 303);
}

export function page(request: NextRequest, purpose: Purpose): Response {
  const { lang } = read(request, purpose);
  const t = followMessages[lang][purpose === "confirm" ? "confirmPage" : "stopPage"];
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const action = request.nextUrl.pathname + request.nextUrl.search;
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(t.title)}</title>
<style>body{font-family:system-ui,sans-serif;color:#1c2630;background:#fff;max-width:32rem;margin:4rem auto;padding:0 16px;line-height:1.5}h1{font-family:Georgia,serif;font-weight:600;line-height:1.2}.name{font-family:Georgia,serif;font-weight:600;border-bottom:1px solid #dce2e7;padding-bottom:.75rem}button{font:inherit;font-weight:600;min-height:44px;padding:.6rem 1rem;border:0;border-radius:4px;background:#1c2630;color:#fff;cursor:pointer}button:focus-visible{outline:3px solid #e8b708;outline-offset:2px}</style></head>
<body><p class="name">OpenCouncils</p><main><h1>${esc(t.title)}</h1><p>${esc(t.body)}</p>
<form method="post" action="${esc(action)}"><button type="submit">${esc(t.button)}</button></form></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
