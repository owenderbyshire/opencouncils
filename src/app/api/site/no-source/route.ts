import { href, isLocale } from "@/i18n/config";
import { firstSourceMessages } from "@/i18n/messages/first-source";
import { OPTED_OUT, SOURCE_COOKIE } from "@/lib/first-source";

/**
 * The opt-out from the first-source cookie (src/lib/first-source.ts), linked from the About page: sets the cookie to
 * `none` for 400 days, which the proxy never replaces and nothing reads as a source, and answers with a short page in
 * the reader's language. Changes nothing else and is never cached.
 */
export async function GET(req: Request) {
  const l = new URL(req.url).searchParams.get("lang") ?? "en";
  const locale = isLocale(l) ? l : "en";
  const t = firstSourceMessages[locale];
  const back = `${href(locale, "/about")}#source`;
  const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t.title}</title></head>
<body style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#1c2630;line-height:1.5;max-width:34rem;margin:0 auto;padding:48px 16px">
<h1 style="font-size:1.6rem;margin:0 0 12px">${t.title}</h1><p>${t.body}</p><p><a href="${back}">${t.back}</a></p></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": `${SOURCE_COOKIE}=${OPTED_OUT}; Max-Age=${400 * 86_400}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
