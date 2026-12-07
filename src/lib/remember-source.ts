import { NextResponse, type NextRequest } from "next/server";
import { SOURCE_COOKIE, SOURCE_DAYS, sourceCookieOn, sourceOfVisit, writeSource } from "./first-source";
import { SITE } from "./site";

const bareHost = (h: string) => h.toLowerCase().split(":")[0].replace(/^www\./, "");

/**
 * Remembers where this browser first came from (src/lib/first-source.ts), unless SOURCE_COOKIE=0: on a page of
 * opencouncils itself, asked for by a browser without the cookie, whose address carries UTM tags or which another site
 * sent. Never on the API, never replaced, and never for a browser that opted out (its cookie says `none`).
 */
export function rememberFirstSource(req: NextRequest, res: Response): void {
  if (!sourceCookieOn() || !(res instanceof NextResponse)) return;
  if (req.method !== "GET" || req.cookies.has(SOURCE_COOKIE)) return;
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/")) return;
  // A prefetch or an in-page navigation is never a first arrival.
  if (req.headers.get("next-router-prefetch") || req.headers.get("rsc")) return;
  const site = bareHost(new URL(SITE.url).hostname);
  const host = bareHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host);
  if (host !== site && host !== "localhost") return;
  const source = sourceOfVisit(req.nextUrl, req.headers.get("referer"), [site]);
  if (!source) return;
  res.cookies.set(SOURCE_COOKIE, writeSource(source), {
    maxAge: SOURCE_DAYS * 86_400,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });
}

