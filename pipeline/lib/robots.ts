/**
 * robots.txt, honoured for everything the pipeline reads: http.ts asks here
 * before it asks a site for anything. A page a site's robots.txt closes to us
 * is not read, unless someone agreed to it (data/curated/agreed-reads.ts).
 *
 * Rules follow RFC 9309: the group naming our crawler is used if there is
 * one, otherwise the group for every crawler ("*"); the longest matching
 * path wins, and Allow wins a tie. "*" matches any run of characters and
 * "$" the end of the address.
 */
import { agreementFor, type AgreedRead } from "../../data/curated/agreed-reads";
import { toldNo } from "../../data/curated/councils";
import { preferHttps, request, USER_AGENT } from "./request";

/** The name councils would use for us in a robots.txt group: the first word of the User-Agent. */
export const ROBOTS_AGENT = USER_AGENT.split("/")[0].trim() || "OpenCouncilBot";

interface Rule {
  allow: boolean;
  pattern: string;
}

export interface RobotsRules {
  /** Whether a path (with its query string) may be read. */
  allows(pathAndQuery: string): boolean;
  /** Seconds the site asks crawlers to leave between requests, if it says. */
  crawlDelay: number | null;
  /** The site's robots.txt could not be read, so nothing is known about what it allows. */
  unknown?: true;
}

const ALLOW_ALL: RobotsRules = { allows: () => true, crawlDelay: null };
const NOT_KNOWN: RobotsRules = { allows: () => false, crawlDelay: null, unknown: true };
const CLOSED: RobotsRules = { allows: () => false, crawlDelay: null };

/**
 * The rules a reply to a request for robots.txt gives. No robots.txt (a 4xx
 * answer, or a web page where the file should be) closes nothing. A site that
 * cannot say (no answer, or a server error) is marked as not known, so that
 * nobody is told its robots.txt closes it. That is a fault and not a no
 * (Owen, 22 December 2026): http.ts goes on, and the jobs that read more than
 * a council's records ask here first and leave it for another day.
 */
export function rulesFromReply(reply: { ok: true; text: string } | { ok: false; status: number | null }): RobotsRules {
  if (reply.ok) return /^\s*</.test(reply.text) ? ALLOW_ALL : parseRobots(reply.text);
  return reply.status !== null && reply.status >= 400 && reply.status < 500 ? ALLOW_ALL : NOT_KNOWN;
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`).test(path);
}

/** How specific a rule is: its length without wildcards, as crawlers compare them. */
const weight = (pattern: string) => pattern.replace(/\*/g, "").length;

export function parseRobots(text: string, agent = ROBOTS_AGENT): RobotsRules {
  const groups: Array<{ agents: string[]; rules: Rule[]; crawlDelay: number | null }> = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const field = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (field === "user-agent") {
      // Consecutive User-agent lines share one group of rules.
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      // "Disallow:" with nothing after it closes nothing.
      if (value) current.rules.push({ allow: field === "allow", pattern: value.startsWith("/") || value.startsWith("*") ? value : `/${value}` });
    } else if (field === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }
  const name = agent.toLowerCase();
  const named = groups.filter((g) => g.agents.some((a) => a !== "*" && name.includes(a)));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  if (!chosen.length) return ALLOW_ALL;
  const rules = chosen.flatMap((g) => g.rules);
  const crawlDelay = chosen.map((g) => g.crawlDelay).find((d) => d !== null) ?? null;
  return {
    crawlDelay,
    allows(pathAndQuery: string) {
      let best: Rule | null = null;
      for (const r of rules) {
        if (!matches(r.pattern, pathAndQuery)) continue;
        if (!best || weight(r.pattern) > weight(best.pattern) || (weight(r.pattern) === weight(best.pattern) && r.allow && !best.allow)) best = r;
      }
      return best ? best.allow : true;
    },
  };
}

/** Reads a site's robots.txt, trying once more if nothing comes. It is one small file a run, so it doesn't wait its turn as pages do. */
async function readRules(origin: string): Promise<RobotsRules> {
  let status: number | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await request(`${origin}/robots.txt`, { accept: "text/plain,*/*;q=0.5" }, AbortSignal.timeout(20_000));
      if (res.ok) return rulesFromReply({ ok: true, text: await res.text() });
      await res.body?.cancel();
      status = res.status;
      if (status !== 429 && status < 500) break;
    } catch (err) {
      status = null;
      // There is no such site: asking again won't find one.
      if ((err as { cause?: { code?: string } }).cause?.code === "ENOTFOUND") break;
    }
  }
  return rulesFromReply({ ok: false, status });
}

const cache = new Map<string, Promise<RobotsRules>>();

/** A site's rules, read once per run. One whose council told us no is closed whole, and isn't asked even for these. */
export function robotsFor(origin: string): Promise<RobotsRules> {
  if (toldNo(origin)) return Promise.resolve(CLOSED);
  let rules = cache.get(origin);
  if (!rules) {
    rules = readRules(origin);
    cache.set(origin, rules);
  }
  return rules;
}

/**
 * - allowed: the page may be read
 * - closed: the site's robots.txt asks the pipeline to stay out
 * - unknown: its robots.txt could not be read, so nothing is known about what it allows
 */
export type Permission = "allowed" | "closed" | "unknown";

/** What a site's own robots.txt says of a page, whatever has been agreed. */
export async function robotsSay(url: string): Promise<Permission> {
  const u = new URL(preferHttps(url));
  const rules = await robotsFor(u.origin);
  if (rules.unknown) return "unknown";
  return rules.allows(`${u.pathname}${u.search}`) ? "allowed" : "closed";
}

/** Whether a page may be read, and the agreement it is read under where its site's robots.txt doesn't say yes. */
export async function verdict(url: string): Promise<{ may: Permission; agreed: AgreedRead | null }> {
  const says = await robotsSay(url);
  const agreed = says === "allowed" ? null : agreementFor(url);
  return { may: agreed ? "allowed" : says, agreed };
}

export async function permission(url: string): Promise<Permission> {
  return (await verdict(url)).may;
}

/** Whether the pipeline may read a page. */
export async function mayRead(url: string): Promise<boolean> {
  return (await permission(url)) === "allowed";
}
