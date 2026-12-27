import type { NextConfig } from "next";
import { EDAU_UK_WEEK_SIGNUP } from "./src/lib/edau-uk";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  // HTTPS only, for two years, once the site is served on its own domain.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // A content security policy that blocks plugins, framing by other sites,
  // <base> tag hijacking and forms posting elsewhere, and upgrades any stray
  // http:// request. Scripts and styles are left to the defaults because the
  // framework uses inline code; pages show no
  // user-written HTML.
  // form-action names the hosts a form's post, or the page its answer
  // redirects to, may reach, and nothing else. Stripe's checkout and customer
  // portal: the payment and billing buttons post to this site, which answers
  // with a redirect to one or the other. A host left out fails silently: the
  // button does nothing. tests/payment-forms.test.ts holds them. Edau UK: the
  // footer's Monday email form posts straight to its sign-up (src/lib/edau-uk.ts).
  {
    key: "Content-Security-Policy",
    value: `object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self' https://checkout.stripe.com https://billing.stripe.com ${new URL(EDAU_UK_WEEK_SIGNUP).origin}; upgrade-insecure-requests`,
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

/**
 * Crawlers that get the page's metadata (title, canonical, hreflang, robots) in
 * the <head> of the first HTML, before the body streams. Next's own list covers
 * Bingbot and most others but leaves out Googlebot, which then got canonical
 * and hreflang tags at the end of the <body> on pages rendered on demand
 * (measured on the Open sites, 19 December 2026). Google ignores a canonical in
 * the body. Waiting for the metadata also lets a missing record answer 404
 * instead of 200 with noindex. Bluesky, Mastodon and the readers behind AI
 * search, also missing from Next's list, got the title and picture of a meeting's
 * page 100 KB down in the same way (27 December 2026); the parliament sites have
 * the same names. Next's default list is copied from
 * next/dist/shared/lib/router/utils/html-bots.js (16.4); tests/seo.test.ts
 * checks it still covers every crawler on that list.
 */
export const SEARCH_BOTS =
  /[\w-]+-Google|Google-[\w-]+|Googlebot|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Bluesky|Mastodon|Iframely|Embedly|OAI-SearchBot|ChatGPT-User|PerplexityBot|Perplexity-User|Claude-SearchBot|Claude-User/i;

const nextConfig: NextConfig = {
  // Share-picture fonts, read from disk by src/lib/og/card.tsx, and the planning guide's pages (src/app/planning-guide/files.ts).
  outputFileTracingIncludes: { "/**": ["./assets/og/*.ttf"], "/planning-guide": ["./src/planning-guide/*.{html,css}"], "/planning-guide/council/*": ["./src/planning-guide/*.{html,css}"] },
  cacheComponents: true,
  htmlLimitedBots: SEARCH_BOTS,
  // Data the pipeline writes. Pages refresh when the pipeline revalidates the
  // data's tags (only for what changed), so the clock is a safety net and a
  // week is enough. Every regeneration is an ISR write, which Vercel bills.
  // Anything that depends on today's date keeps "days" or "hours".
  cacheLife: {
    pipeline: {
      stale: 300,
      revalidate: 60 * 60 * 24 * 7,
      expire: 60 * 60 * 24 * 30,
    },
  },
  partialPrefetching: true,
  // The compiler's saved work between builds is off. On 20 December 2026 the production build of 12b68b1 restored it,
  // compiled in under a second and served the previous commit's stylesheet: a rule added to globals.css in that commit
  // was missing from the live CSS, while a clean build of the same commit had it. Every build now compiles from the
  // sources. tests/build-cache.test.ts holds this line.
  //
  // Next also puts a second copy of its data in every page made on request, so that opening the same page again from a
  // link needs no request. That was about a third of each meeting, councillor and ward page (measured on the live site,
  // 24 December 2026), sent to every reader. Off, such a link asks the server again; the browser's back and forward
  // buttons still need nothing.
  experimental: {
    turbopackFileSystemCacheForBuild: false,
    cachedNavigations: false,
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
