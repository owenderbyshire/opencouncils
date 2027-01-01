/**
 * Request proxy (Next.js 16's replacement for middleware). Copied from Open
 * Senedd without its sign-in routes.
 *
 * Locale routing: internally every page sits under app/[lang].
 * - English pages live at the root of the English domain: unprefixed requests
 *   are rewritten to /en/..., and any /en/... URL is redirected to its
 *   unprefixed form.
 * - Welsh pages live under /cy. When the Welsh site has its own domain
 *   (NEXT_PUBLIC_CY_SITE_URL), they live at that domain's
 *   root instead: requests there are rewritten to /cy/..., and /cy/... on
 *   either domain is redirected to the Welsh domain's unprefixed form.
 */
import { NextResponse, type NextRequest } from "next/server";
import { CY_ORIGIN, EN_ORIGIN } from "@/i18n/config";
import { councilRedirect } from "@/lib/council-address";
import { withoutEndMark } from "@/lib/end-mark";
import { isUnfilteredList } from "@/lib/lists";
import { answerAt, PLANNING_HOST } from "@/lib/planning-host";
import { WALES_ONLY } from "@/lib/wales-only";

const CY_HOST = CY_ORIGIN ? new URL(CY_ORIGIN).host : null;

/** The guide's old address: each page leads to its place on this site. */
function planningGuide(req: NextRequest): NextResponse {
  const { pathname, search } = req.nextUrl;
  const answer = answerAt(pathname);
  if ("robots" in answer) return new NextResponse(answer.robots, { headers: { "content-type": "text/plain; charset=utf-8" } });
  if ("to" in answer) return NextResponse.redirect(`${EN_ORIGIN}${answer.to}${search}`, 308);
  const url = req.nextUrl.clone();
  url.pathname = answer.from;
  return NextResponse.rewrite(url);
}

export function proxy(req: NextRequest): NextResponse {
  const { pathname, search } = req.nextUrl;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase().replace(/\.$/, "");
  // The port is there only when this is tried out on a machine of our own.
  if (host.replace(/:\d+$/, "") === PLANNING_HOST) return planningGuide(req);
  if (pathname.startsWith("/api/") && !WALES_ONLY.test(pathname)) return NextResponse.next();
  // A link that took in the full stop after it: "opencouncils.com/elections.", or "www.opencouncils.com." alone. Neither found a page.
  const meant = withoutEndMark(pathname);
  const dotted = req.nextUrl.hostname.endsWith(".");
  if (meant || dotted) return NextResponse.redirect(`${dotted ? EN_ORIGIN : req.nextUrl.origin}${meant ?? pathname}${search}`, 308);
  // OpenCouncils is English only: any Welsh address goes to its English page.
  if (pathname === "/cy" || pathname.startsWith("/cy/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }
  if (pathname === "/en" || pathname.startsWith("/en/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }
  // A council's name in another form, or at the other of its two places: "/Sheffield", "/bristol", "/leeds", "/leeds/planning".
  const council = councilRedirect(pathname);
  if (council) {
    const url = req.nextUrl.clone();
    url.pathname = council.to;
    return NextResponse.redirect(url, council.permanent ? 308 : 307);
  }
  if (WALES_ONLY.test(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/en/not-covered";
    return NextResponse.rewrite(url);
  }
  const isCyHost = CY_HOST !== null && host === CY_HOST;
  const cyPrefixed = pathname === "/cy" || pathname.startsWith("/cy/");

  if (CY_HOST) {
    if (cyPrefixed) return NextResponse.redirect(`${CY_ORIGIN}${pathname.slice(3) || "/"}${search}`, 308);
    if (isCyHost) {
      const url = req.nextUrl.clone();
      url.pathname = pathname === "/" ? "/cy" : `/cy${pathname}`;
      return NextResponse.rewrite(url);
    }
  } else if (cyPrefixed) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = pathname === "/" ? "/en" : `/en${pathname}${isUnfilteredList(pathname, search) ? "/unfiltered" : ""}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    // Pages: everything except Next internals and files with an extension.
    "/((?!_next/|.*\\.[a-zA-Z0-9]+$).*)",
    // The planning guide's old address has its own files for search engines. At any other address these are this site's.
    { source: "/robots.txt", has: [{ type: "host", value: "planning.edau.uk" }] },
    { source: "/sitemap.xml", has: [{ type: "host", value: "planning.edau.uk" }] },
  ],
};
