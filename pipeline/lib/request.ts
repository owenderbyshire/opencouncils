/**
 * One request to a site, as the pipeline makes every one: directly, under our own name, with the cookies the site itself
 * set sent back to it, and its redirects followed by hand. Only http.ts and robots.ts use it. Everything else asks
 * through http.ts, which waits its turn at each site and stays out where the site's robots.txt says so.
 */
import { AUTHORITIES, siteOf } from "../../data/curated/authorities";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";

export const USER_AGENT =
  process.env.PIPELINE_USER_AGENT ??
  `OpenCouncilBot/1.0 (+${process.env.SITE_URL || "https://www.datblygu.cymru"}; feedback@datblygu.cymru)`;

/** Offline mode (development only): the network is never touched. */
export const OFFLINE = process.env.PIPELINE_OFFLINE === "1";

export interface RequestOptions {
  accept?: string;
  acceptLanguage?: string;
  method?: "GET" | "POST";
  body?: string;
  headers?: Record<string, string>;
}

/**
 * Session cookies per host. Some ModernGov pages (registers of
 * interests) set a session cookie and redirect to themselves; without the
 * cookie the redirect never ends, so redirects are followed by hand and
 * cookies are sent back to the host that set them.
 */
const cookieJar = new Map<string, Map<string, string>>();

function storeCookies(host: string, res: Response) {
  const set =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : [];
  if (!set.length) return;
  const jar = cookieJar.get(host) ?? new Map<string, string>();
  for (const c of set) {
    const [pair] = c.split(";");
    const i = pair.indexOf("=");
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  cookieJar.set(host, jar);
}

/**
 * Council ModernGov sites serve everything over HTTPS, but some of their web
 * services hand back document links starting http://, which can redirect in a
 * loop. Those links are read over HTTPS from the start.
 */
const HTTPS_HOSTS = new Set(
  [...ACTIVE_COUNCILS.flatMap((c) => [c.moderngovBase, c.welshBase]), ...AUTHORITIES.flatMap((a) => a.sources.map(siteOf))].flatMap((u) => {
    if (!u) return [];
    try {
      return [new URL(u).host];
    } catch {
      return [];
    }
  }),
);

export function preferHttps(url: string): string {
  if (!url.startsWith("http://")) return url;
  const u = new URL(url);
  if (!HTTPS_HOSTS.has(u.host)) return url;
  u.protocol = "https:";
  return u.toString();
}

/** Asks for a page and follows where it leads. `check` is asked about each address it leads to before that is asked for, and stops it by throwing. */
export async function request(
  url: string,
  opts: RequestOptions,
  signal: AbortSignal,
  check?: (url: string) => Promise<void>,
): Promise<Response> {
  if (OFFLINE) throw new Error("offline");
  let current = preferHttps(url);
  let method = opts.method ?? "GET";
  let body = opts.body;
  for (let hop = 0; hop < 10; hop++) {
    const host = new URL(current).host;
    const jar = cookieJar.get(host);
    const res = await fetch(current, {
      method,
      body,
      signal,
      redirect: "manual",
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          opts.accept ??
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": opts.acceptLanguage ?? "en-GB,en;q=0.9,cy;q=0.8",
        ...(jar?.size
          ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") }
          : {}),
        ...(opts.headers ?? {}),
      },
    });
    storeCookies(host, res);
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      current = new URL(location, current).toString();
      await check?.(current);
      if (res.status !== 307 && res.status !== 308) {
        method = "GET";
        body = undefined;
      }
      continue;
    }
    return res;
  }
  throw new Error(`Too many redirects from ${url}`);
}
