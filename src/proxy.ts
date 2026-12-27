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
import { CY_ORIGIN } from "@/i18n/config";
import { councilRedirect } from "@/lib/council-address";
import { isUnfilteredList } from "@/lib/lists";
import { rememberFirstSource } from "@/lib/remember-source";
import { WALES_ONLY } from "@/lib/wales-only";

const CY_HOST = CY_ORIGIN ? new URL(CY_ORIGIN).host : null;

const PLANNING_HOST = "planning.edau.uk";
const PLANNING_GUIDE = "/planning-guide";
/** The planning guide's own requests for one council's decisions. */
const GUIDE_DATA = /^\/planning-guide\/[a-z-]+$/;
const GUIDE_FILES: Record<string, string> = { "/": "", "/robots.txt": "/robots", "/sitemap.xml": "/sitemap" };

/** planning.edau.uk is the planning guide and nothing else of this site: a front page, and a page for each council at /<id>. */
function planningGuide(req: NextRequest): NextResponse {
  const { pathname, search } = req.nextUrl;
  if (GUIDE_DATA.test(pathname)) return NextResponse.next();
  if (/^\/[a-zA-Z-]+$/.test(pathname) && pathname !== pathname.toLowerCase()) return NextResponse.redirect(new URL(`${pathname.toLowerCase()}${search}`, `https://${PLANNING_HOST}`), 308);
  const url = req.nextUrl.clone();
  // "-" is nobody's id, so any other address gets the guide's "We can't find that page".
  url.pathname = PLANNING_GUIDE + (GUIDE_FILES[pathname] ?? `/council/${/^\/[a-z-]+$/.test(pathname) ? pathname.slice(1) : "-"}`);
  return NextResponse.rewrite(url);
}

export function proxy(req: NextRequest): NextResponse {
  const res = route(req);
  rememberFirstSource(req, res);
  return res;
}

function route(req: NextRequest): NextResponse {
  const { pathname, search } = req.nextUrl;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase();
  // The port is there only when the guide is tried out on a machine of our own.
  if (host.replace(/:\d+$/, "") === PLANNING_HOST) return planningGuide(req);
  // Test builds show the guide at its own path. On the live site that path is not found.
  if (pathname.startsWith(PLANNING_GUIDE) && process.env.VERCEL_ENV !== "production") return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.next();
  // OpenCouncils is English only: any Welsh address goes to its English page.
  if (pathname === "/cy" || pathname.startsWith("/cy/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }
  if (WALES_ONLY.test(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/en/not-covered";
    return NextResponse.rewrite(url);
  }
  const isCyHost = CY_HOST !== null && host === CY_HOST;
  const cyPrefixed = pathname === "/cy" || pathname.startsWith("/cy/");

  if (pathname === "/en" || pathname.startsWith("/en/")) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(3) || "/";
    return NextResponse.redirect(url, 308);
  }

  if (CY_HOST) {
    if (cyPrefixed) return NextResponse.redirect(`${CY_ORIGIN}${pathname.slice(3) || "/"}${search}`, 308);
    if (isCyHost) {
      const url = req.nextUrl.clone();
      url.pathname = pathname === "/" ? "/cy" : `/cy${pathname}`;
      return NextResponse.rewrite(url);
    }
  } else if (cyPrefixed) return NextResponse.next();

  // A council's name in another form, or at the other of its two places: "/Sheffield", "/bristol", "/leeds".
  const council = councilRedirect(pathname);
  if (council) {
    const url = req.nextUrl.clone();
    url.pathname = council.to;
    return NextResponse.redirect(url, council.permanent ? 308 : 307);
  }

  const url = req.nextUrl.clone();
  url.pathname = pathname === "/" ? "/en" : `/en${pathname}${isUnfilteredList(pathname, search) ? "/unfiltered" : ""}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    // Pages: everything except Next internals and files with an extension.
    "/((?!_next/|.*\\.[a-zA-Z0-9]+$).*)",
    // The planning guide has its own files for search engines. At any other address these are this site's.
    { source: "/robots.txt", has: [{ type: "host", value: "planning.edau.uk" }] },
    { source: "/sitemap.xml", has: [{ type: "host", value: "planning.edau.uk" }] },
  ],
};
