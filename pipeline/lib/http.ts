/**
 * Polite HTTP client for the pipeline.
 *
 * - Identifies itself honestly with a User-Agent that links to the data page.
 * - Asks every site directly. A site that refuses us is never read another way (Owen, 22 December 2026).
 * - Asks for no page that the site's robots.txt closes, unless someone agreed
 *   to it (data/curated/agreed-reads.ts). That holds for every job.
 * - Limits concurrency and spaces requests per host so we never hammer the
 *   councils' servers.
 * - Retries transient failures (network errors, 429, 5xx) with backoff.
 * - Optionally caches responses on disk (PIPELINE_HTTP_CACHE=1) so parsers can
 *   be re-run during development without re-fetching.
 *
 * A failed fetch returns a typed error result. Callers must treat "failed to
 * fetch" as unknown, never as evidence that the upstream record is missing.
 */
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { agreedAt, type AgreedRead } from "../../data/curated/agreed-reads";
import { OFFLINE, preferHttps, request, type RequestOptions } from "./request";
import { robotsFor, verdict } from "./robots";

export type FetchResult =
  /** `fetchedAt` is when the page was read from the source: now, or when the cached copy was saved. */
  | {
      ok: true;
      status: number;
      url: string;
      text: string;
      fromCache: boolean;
      fetchedAt: Date;
    }
  /** `closed`: the page was not asked for, because the site's robots.txt closes it. */
  | { ok: false; status: number | null; url: string; error: string; closed?: true };

interface HostState {
  active: number;
  queue: Array<() => void>;
  lastStart: number;
}

const hosts = new Map<string, HostState>();

const DEFAULT_CONCURRENCY = Number(process.env.PIPELINE_HOST_CONCURRENCY ?? 2);
const DEFAULT_SPACING_MS = Number(process.env.PIPELINE_HOST_SPACING_MS ?? 400);
const CACHE_DIR = process.env.PIPELINE_HTTP_CACHE_DIR ?? ".cache/http";
/** In offline mode (development only), cache misses are appended to .cache/missing-urls.txt so they can be fetched some other way. */
const CACHE_ON = process.env.PIPELINE_HTTP_CACHE === "1" || OFFLINE;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

const LONGEST_PAUSE_MS = 10_000;

/**
 * How long to leave between two requests to a site. One whose robots.txt says no, and that we read because somebody
 * agreed to it, gets the pause that file asks for, up to ten seconds.
 */
async function pauseFor(url: string): Promise<number> {
  const { host, origin } = new URL(preferHttps(url));
  if (!agreedAt(host)) return DEFAULT_SPACING_MS;
  const { crawlDelay } = await robotsFor(origin);
  return Math.max(DEFAULT_SPACING_MS, Math.min((crawlDelay ?? 0) * 1000, LONGEST_PAUSE_MS));
}

/** Waits for a turn at a site. One that asks for a longer pause is asked for one page at a time. */
async function acquire(host: string, pause: number): Promise<() => void> {
  let st = hosts.get(host);
  if (!st) {
    st = { active: 0, queue: [], lastStart: 0 };
    hosts.set(host, st);
  }
  const state = st;
  if (state.active >= (pause > DEFAULT_SPACING_MS ? 1 : DEFAULT_CONCURRENCY)) {
    await new Promise<void>((resolve) => state.queue.push(resolve));
  }
  state.active++;
  const wait = state.lastStart + pause - Date.now();
  if (wait > 0) await sleep(wait);
  state.lastStart = Date.now();
  return () => {
    state.active--;
    const next = state.queue.shift();
    if (next) next();
  };
}

export function cachePath(url: string) {
  const h = createHash("sha1").update(url).digest("hex");
  return path.join(CACHE_DIR, h.slice(0, 2), `${h}.txt`);
}

export interface FetchOptions extends RequestOptions {
  timeoutMs?: number;
  retries?: number;
  /** Bypass the dev disk cache for this request. */
  fresh?: boolean;
}

class ClosedByRobots extends Error {}

/**
 * Throws where a page's robots.txt closes it and nobody has agreed to it, and gives the agreement where one was needed. A
 * site whose robots.txt can't be read is not refusing.
 */
async function mayAsk(url: string, opts: FetchOptions): Promise<AgreedRead | null> {
  // A feed that gave us a key has said yes.
  if (opts.headers?.Authorization) return null;
  const { may, agreed } = await verdict(url);
  if (may === "closed") throw new ClosedByRobots(`closed by the robots.txt of ${new URL(url).host}`);
  return agreed;
}

/** What the run has asked for under each agreement, and what it left alone, as pages at each site. */
const agreedPages = new Map<string, Map<string, number>>();
const closedPages = new Map<string, number>();
const addOne = (pages: Map<string, number>, host: string) => pages.set(host, (pages.get(host) ?? 0) + 1);

/** The same in words, for the end of the run's log. */
export function readingReport(): { agreed: string[]; closed: string[] } {
  return {
    agreed: [...agreedPages].map(([name, sites]) => `${name}: ${[...sites.values()].reduce((a, b) => a + b, 0)} pages at ${sites.size} ${sites.size === 1 ? "site" : "sites"}`),
    closed: [...closedPages].map(([host, n]) => `${host}: ${n} ${n === 1 ? "page" : "pages"}`),
  };
}

type Answer<T> = { ok: true; status: number; url: string; fetchedAt: Date; body: T } | Extract<FetchResult, { ok: false }>;

/** Asks for a page, and up to `retries` times more where the fault may pass: rate limiting, a server error or no answer. */
async function ask<T>(url: string, opts: FetchOptions, read: (res: Response) => Promise<T>): Promise<Answer<T>> {
  const host = new URL(url).host;
  const closed = (err: ClosedByRobots) => {
    addOne(closedPages, host);
    return { ok: false as const, status: null, url, error: err.message, closed: true as const };
  };
  try {
    const agreed = await mayAsk(preferHttps(url), opts);
    if (agreed) {
      if (!agreedPages.has(agreed.name)) agreedPages.set(agreed.name, new Map());
      addOne(agreedPages.get(agreed.name)!, host);
    }
  } catch (err) {
    if (err instanceof ClosedByRobots) return closed(err);
    throw err;
  }
  const pause = await pauseFor(url);
  const retries = opts.retries ?? 3;
  let lastError = "";
  let lastStatus: number | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const release = await acquire(host, pause);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      opts.timeoutMs ?? 45_000,
    );
    try {
      const res = await request(url, opts, controller.signal, async (next) => void (await mayAsk(next, opts)));
      lastStatus = res.status;
      if (res.ok) return { ok: true, status: res.status, url: res.url || url, fetchedAt: new Date(), body: await read(res) };
      // Keep the start of the reply: a refusal usually says why.
      const why = (await res.text().catch(() => "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
      lastError = why ? `HTTP ${res.status}: ${why}` : `HTTP ${res.status}`;
      // Client errors other than rate limiting are not worth retrying.
      if (res.status !== 429 && res.status < 500) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0)
        await sleep(Math.min(retryAfter, 60) * 1000);
    } catch (err) {
      if (err instanceof ClosedByRobots) return closed(err);
      lastError =
        err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    } finally {
      clearTimeout(timer);
      release();
    }
    if (attempt < retries)
      await sleep(1000 * 2 ** attempt + Math.random() * 500);
  }
  return { ok: false, status: lastStatus, url, error: lastError || "unknown error" };
}

/** Keeps a reply on disk in development. */
async function keep(cacheKey: string, body: string | Uint8Array) {
  if (!CACHE_ON) return;
  const p = cachePath(cacheKey);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, body);
}

export async function fetchText(
  url: string,
  opts: FetchOptions = {},
): Promise<FetchResult> {
  const cacheKey = opts.method === "POST" ? `${url}#${opts.body ?? ""}` : url;
  if (CACHE_ON && !opts.fresh) {
    try {
      const file = cachePath(cacheKey);
      const text = await readFile(file, "utf8");
      const { mtime } = await stat(file);
      return {
        ok: true,
        status: 200,
        url,
        text,
        fromCache: true,
        fetchedAt: mtime,
      };
    } catch {
      /* not cached */
    }
  }

  if (OFFLINE) {
    await mkdir(CACHE_DIR, { recursive: true });
    await appendFile(
      path.join(CACHE_DIR, "..", "missing-urls.txt"),
      `${cacheKey}\n`,
      "utf8",
    );
    return { ok: false, status: null, url, error: "offline: not in cache" };
  }

  const r = await ask(url, opts, (res) => res.text());
  if (!r.ok) return r;
  await keep(cacheKey, r.body);
  return { ok: true, status: r.status, url: r.url, text: r.body, fromCache: false, fetchedAt: r.fetchedAt };
}

export async function fetchJson<T = unknown>(
  url: string,
  opts: FetchOptions = {},
): Promise<
  { ok: true; data: T } | { ok: false; error: string; status: number | null }
> {
  const r = await fetchText(url, { accept: "application/json", ...opts });
  if (!r.ok) return { ok: false, error: r.error, status: r.status };
  try {
    return { ok: true, data: JSON.parse(r.text) as T };
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${(err as Error).message}`,
      status: r.status,
    };
  }
}

/** Downloads a binary file (a spreadsheet, say). Cached like text in development. */
export async function fetchBytes(
  url: string,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: string }> {
  const cacheKey = `${url}#bytes`;
  if (CACHE_ON) {
    try {
      return {
        ok: true,
        bytes: new Uint8Array(await readFile(cachePath(cacheKey))),
      };
    } catch {
      /* not cached */
    }
  }
  if (OFFLINE) return { ok: false, error: "offline: not in cache" };
  const r = await ask(url, { accept: "*/*", timeoutMs: 120_000 }, async (res) => new Uint8Array(await res.arrayBuffer()));
  if (!r.ok) return { ok: false, error: r.error };
  await keep(cacheKey, r.body);
  return { ok: true, bytes: r.body };
}
