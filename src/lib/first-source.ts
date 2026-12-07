/**
 * Where a visitor first came from, so adverts can be judged by the sign-ups and payments they bring rather than by
 * visits, which are mostly scripts (Owen, 7 December 2026; copied from Edau's src/lib/first-source.ts, never imported).
 * The proxy keeps it in one first-party cookie: the UTM tags of the address the visitor arrived on (source, medium,
 * campaign, content), the host name of the site that sent them, the path they landed on and the day. It is set only on a
 * visit that has tags or comes from another site, never replaced (the first wins), and holds nothing about the person.
 * src/data/acquisition.ts saves it with each sign-up to the weekly email, checkout and payment.
 *
 * Owen agreed the cookie, with a note on the privacy page and a one-click opt-out, on 7 December 2026. SOURCE_COOKIE=0
 * stops new cookies being set. Someone who opts out (/api/site/no-source) gets the cookie set to `none`, which is never
 * read as a source and never replaced. Safe to import anywhere.
 */

export const SOURCE_COOKIE = "oc_src";
/** How long the first source is remembered on that browser. */
export const SOURCE_DAYS = 90;
/** The value that says this browser asked not to be counted. */
export const OPTED_OUT = "none";

export type FirstSource = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  referrerHost: string | null;
  landingPath: string | null;
  /** YYYY-MM-DD, UK day. */
  firstSeen: string | null;
};

export const NO_SOURCE: FirstSource = {
  utmSource: null,
  utmMedium: null,
  utmCampaign: null,
  utmContent: null,
  referrerHost: null,
  landingPath: null,
  firstSeen: null,
};

/** Whether the proxy sets the cookie: on unless SOURCE_COOKIE is "0". */
export function sourceCookieOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.SOURCE_COOKIE !== "0";
}

/** A tag value as kept: letters, digits and . _ ~ + - and spaces, at most 100 long; anything else gone. Null when empty. */
export function cleanTag(raw: string | null | undefined): string | null {
  const s = String(raw ?? "")
    .replace(/[^A-Za-z0-9 ._~+-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return s || null;
}

/** A host name as kept: lower case, `www.` dropped, at most 100 long. Null when it cannot be one. */
export function cleanHost(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim().toLowerCase().replace(/^www\./, "");
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(s) && s.length <= 100 ? s : null;
}

/** A landing path as kept: the path alone, no query or fragment, at most 200 long. */
function cleanPath(raw: string): string | null {
  const s = raw.split(/[?#]/)[0].replace(/[^A-Za-z0-9/._~-]/g, "").slice(0, 200);
  return s.startsWith("/") ? s : null;
}

/** The host of a referring address, or null when there is none, it cannot be read, or it is one of `ownHosts`. */
export function referrerHostOf(referer: string | null | undefined, ownHosts: readonly string[]): string | null {
  if (!referer) return null;
  let host: string;
  try {
    host = new URL(referer).hostname;
  } catch {
    return null;
  }
  const clean = cleanHost(host);
  if (!clean) return null;
  const own = ownHosts.map((h) => cleanHost(h)).filter(Boolean) as string[];
  // The site itself and any of its subdomains are not a source.
  if (own.some((h) => clean === h || clean.endsWith(`.${h}`))) return null;
  return clean;
}

/** The UK day of an instant, YYYY-MM-DD. */
export function ukDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/**
 * The first source of a visit, from the address it arrived on and its Referer header, or null when the visit has no tags
 * and comes from no other site (nothing to remember, so no cookie is set).
 */
export function sourceOfVisit(url: URL, referer: string | null | undefined, ownHosts: readonly string[], at = new Date()): FirstSource | null {
  const q = url.searchParams;
  const s: FirstSource = {
    utmSource: cleanTag(q.get("utm_source")),
    utmMedium: cleanTag(q.get("utm_medium")),
    utmCampaign: cleanTag(q.get("utm_campaign")),
    utmContent: cleanTag(q.get("utm_content")),
    referrerHost: referrerHostOf(referer, ownHosts),
    landingPath: cleanPath(url.pathname),
    firstSeen: ukDay(at),
  };
  return s.utmSource || s.utmMedium || s.utmCampaign || s.utmContent || s.referrerHost ? s : null;
}

const KEYS = [
  ["s", "utmSource"],
  ["m", "utmMedium"],
  ["c", "utmCampaign"],
  ["t", "utmContent"],
  ["r", "referrerHost"],
  ["p", "landingPath"],
  ["d", "firstSeen"],
] as const;

/** base64url, so the value needs no further encoding wherever a cookie is written or read. The text is ASCII. */
const toB64 = (t: string) => btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (t: string) => atob(t.replace(/-/g, "+").replace(/_/g, "/"));

/** The cookie's value for a source: its fields as a query string, in base64url. */
export function writeSource(s: FirstSource): string {
  const q = new URLSearchParams();
  for (const [k, f] of KEYS) if (s[f]) q.set(k, s[f]!);
  return toB64(q.toString());
}

/** A source read back from the cookie's value, cleaned again; null for no cookie, the opt-out, or nothing usable. */
export function readSource(raw: string | null | undefined): FirstSource | null {
  if (!raw || raw === OPTED_OUT || !/^[A-Za-z0-9_-]{1,1200}$/.test(raw)) return null;
  let q: URLSearchParams;
  try {
    q = new URLSearchParams(fromB64(raw));
  } catch {
    return null;
  }
  const day = q.get("d");
  const s: FirstSource = {
    utmSource: cleanTag(q.get("s")),
    utmMedium: cleanTag(q.get("m")),
    utmCampaign: cleanTag(q.get("c")),
    utmContent: cleanTag(q.get("t")),
    referrerHost: cleanHost(q.get("r")),
    landingPath: q.get("p") ? cleanPath(q.get("p")!) : null,
    firstSeen: day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
  };
  return s.utmSource || s.utmMedium || s.utmCampaign || s.utmContent || s.referrerHost ? s : null;
}

/** One cookie's value from a Cookie header. */
export function cookieValue(header: string | null | undefined, name: string): string | null {
  for (const part of String(header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      try {
        return decodeURIComponent(v.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * The two properties a custom event on Vercel Web Analytics may carry on the Pro plan: where the visitor came from (the
 * UTM source, else the referring site, else "direct") and the campaign ("none" without one). Tags only, never a person.
 */
export function eventProps(s: FirstSource | null): { source: string; campaign: string } {
  return { source: s?.utmSource ?? s?.referrerHost ?? "direct", campaign: s?.utmCampaign ?? "none" };
}
