import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CLOSED = "User-agent: *\nDisallow: /";
/** Made-up sites, and what each gives for an address. Anything else isn't found. */
let sites: Record<string, { status?: number; text?: string; to?: string; retryAfter?: string }>;
const asked: string[] = [];
/** When each was asked for something, by the clock of the test. */
const askedAt: number[] = [];

/** The module afresh, as each run of the pipeline has it: no robots.txt read yet, nothing counted. */
async function afresh() {
  vi.resetModules();
  return import("./http");
}

beforeEach(() => {
  asked.length = askedAt.length = 0;
  vi.stubEnv("PIPELINE_HOST_SPACING_MS", "0");
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    askedAt.push(Date.now());
    const { status, text, to, retryAfter } = sites[url] ?? { status: 404 };
    return new Response(text ?? "", { status: to ? 302 : (status ?? 200), headers: { ...(to ? { location: to } : {}), ...(retryAfter ? { "retry-after": retryAfter } : {}) } });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("asking a site for a page", () => {
  it("asks its robots.txt first, once a run, and stays out of what that closes", async () => {
    sites = { "https://a.example/robots.txt": { text: "User-agent: *\nDisallow: /private" }, "https://a.example/open": { text: "hello" }, "https://a.example/data.json": { text: '{"n":1}' } };
    const { fetchText, fetchJson, fetchBytes, readingReport } = await afresh();
    expect(await fetchText("https://a.example/open")).toMatchObject({ ok: true, text: "hello" });
    expect(await fetchJson("https://a.example/data.json")).toEqual({ ok: true, data: { n: 1 } });
    expect(await fetchText("https://a.example/private/1")).toEqual({ ok: false, status: null, url: "https://a.example/private/1", error: "closed by the robots.txt of a.example", closed: true });
    expect(await fetchBytes("https://a.example/private/2.pdf")).toEqual({ ok: false, error: "closed by the robots.txt of a.example" });
    expect(asked).toEqual(["https://a.example/robots.txt", "https://a.example/open", "https://a.example/data.json"]);
    expect(readingReport()).toEqual({ agreed: [], closed: ["a.example: 2 pages"], waits: [] });
  });

  it("doesn't follow a page to somewhere closed, on the same site or another", async () => {
    sites = {
      "https://a.example/robots.txt": { text: "User-agent: *\nDisallow: /private" },
      "https://a.example/moved": { to: "/private/1" },
      "https://a.example/elsewhere": { to: "https://b.example/page" },
      "https://b.example/robots.txt": { text: CLOSED },
    };
    const { fetchText } = await afresh();
    expect(await fetchText("https://a.example/moved")).toMatchObject({ ok: false, closed: true, error: "closed by the robots.txt of a.example" });
    expect(await fetchText("https://a.example/elsewhere")).toMatchObject({ ok: false, closed: true, error: "closed by the robots.txt of b.example" });
    expect(asked.filter((u) => /private|page/.test(u))).toEqual([]);
  });

  it("goes on where the robots.txt is missing or can't be read, which is not a no", async () => {
    sites = { "https://none.example/page": { text: "one" }, "https://broken.example/robots.txt": { status: 503 }, "https://broken.example/page": { text: "two" } };
    const { fetchText } = await afresh();
    expect(await fetchText("https://none.example/page")).toMatchObject({ ok: true, text: "one" });
    expect(await fetchText("https://broken.example/page")).toMatchObject({ ok: true, text: "two" });
  });

  it("reads what was agreed at a closed site, nothing else there, and says how much", async () => {
    const at = "https://councillorsupport.bedford.gov.uk";
    const page = `${at}/mgWebService.asmx/GetCommittees`;
    sites = { [`${at}/robots.txt`]: { text: CLOSED }, [page]: { text: "<committees/>" } };
    const { fetchText, readingReport } = await afresh();
    expect(await fetchText(page)).toMatchObject({ ok: true });
    expect(await fetchText(page)).toMatchObject({ ok: true });
    expect(await fetchText(`${at}/mgListCommittees.aspx`)).toMatchObject({ ok: false, closed: true });
    expect(readingReport()).toEqual({ agreed: ["councils read while we ask for access: 2 pages at 1 site"], closed: ["councillorsupport.bedford.gov.uk: 1 page"], waits: [] });
  });

  it("asks nothing of a site whose council told us no, not even its robots.txt", async () => {
    sites = { "https://a.example/page": { to: "https://www.cornwall.gov.uk/page" } };
    const { fetchText, fetchJson, fetchBytes } = await afresh();
    const feed = "https://democracy.cornwall.gov.uk/mgWebService.asmx/GetCommittees";
    expect(await fetchText(feed)).toMatchObject({ ok: false, status: null, closed: true });
    expect(await fetchJson(feed.replace("https", "http"))).toMatchObject({ ok: false });
    expect(await fetchBytes("https://democracy.cornwall.gov.uk/documents/s1/a.pdf")).toMatchObject({ ok: false });
    expect(await fetchText("https://a.example/page")).toMatchObject({ ok: false, closed: true });
    expect(asked).toEqual(["https://a.example/robots.txt", "https://a.example/page"]);
  });

  it("needs no robots.txt to agree where the site gave us a key", async () => {
    sites = { "https://a.example/robots.txt": { text: CLOSED }, "https://a.example/feed": { text: "[]" } };
    const { fetchJson } = await afresh();
    expect(await fetchJson("https://a.example/feed", { headers: { Authorization: "Bearer made-up" } })).toEqual({ ok: true, data: [] });
    expect(asked).toEqual(["https://a.example/feed"]);
  });

  it("leaves a site read by agreement the pause its robots.txt asks for, one page at a time", async () => {
    const slow = "https://councillorsupport.bedford.gov.uk";
    const page = (site: string, n: number) => `${site}/mgWebService.asmx/GetCommittees?${n}`;
    const robots = { text: "User-agent: *\nCrawl-delay: 0.1\nDisallow: /mgWebService.asmx" };
    sites = { [`${slow}/robots.txt`]: robots };
    for (const n of [1, 2, 3]) for (const site of [slow, "https://quick.example"]) sites[page(site, n)] = { text: String(n) };
    const { fetchText } = await afresh();
    const took = async (site: string) => {
      const from = Date.now();
      expect(await Promise.all([1, 2, 3].map(async (n) => (await fetchText(page(site, n))).ok))).toEqual([true, true, true]);
      return Date.now() - from;
    };
    expect(await took(slow)).toBeGreaterThanOrEqual(195);
    expect(await took("https://quick.example")).toBeLessThan(90);
  });

  it("asks again after a passing fault, and not after a refusal", async () => {
    sites = { "https://a.example/busy": { status: 503 }, "https://a.example/no": { status: 403, text: "<h1>Forbidden</h1>" } };
    const { fetchText } = await afresh();
    expect(await fetchText("https://a.example/no")).toEqual({ ok: false, status: 403, url: "https://a.example/no", error: "HTTP 403: Forbidden" });
    expect(await fetchText("https://a.example/busy", { retries: 1 })).toMatchObject({ ok: false, status: 503, error: "HTTP 503" });
    expect(asked.map((u) => u.replace("https://a.example", ""))).toEqual(["/robots.txt", "/no", "/busy", "/busy"]);
  });
});

describe("a site that asks us to wait", () => {
  const TOO_MANY = "Rate limit exceeded. Please wait 10 minutes before retrying.";
  const pages = () => asked.filter((url) => !url.endsWith("/robots.txt"));
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T14:31:00Z") }));
  afterEach(() => void vi.useRealTimers());

  it("is left alone until then, whichever page is wanted, and others are not", async () => {
    sites = { "https://busy.example/1": { text: "one" }, "https://busy.example/2": { status: 429, text: TOO_MANY }, "https://busy.example/3": { text: "three" }, "https://calm.example/1": { text: "calm" } };
    const { fetchText, fetchBytes, readingReport } = await afresh();
    expect(await fetchText("https://busy.example/1")).toMatchObject({ ok: true });
    const until = new Date("2026-12-31T14:41:00Z");
    expect(await fetchText("https://busy.example/2")).toEqual({ ok: false, status: 429, url: "https://busy.example/2", error: `HTTP 429: ${TOO_MANY}`, until });
    vi.setSystemTime(new Date("2026-12-31T14:40:59Z"));
    expect(await fetchText("https://busy.example/3")).toEqual({ ok: false, status: null, url: "https://busy.example/3", error: "busy.example has asked us to wait, so the page was not asked for", until });
    expect(await fetchBytes("https://busy.example/3")).toMatchObject({ ok: false, until });
    expect(await fetchText("https://calm.example/1")).toMatchObject({ ok: true, text: "calm" });
    expect(pages()).toEqual(["https://busy.example/1", "https://busy.example/2", "https://calm.example/1"]);
    vi.setSystemTime(until);
    expect(await fetchText("https://busy.example/3")).toMatchObject({ ok: true, text: "three" });
    expect(readingReport().waits).toEqual(["busy.example: 10 minutes, at request 2"]);
  });

  it("isn't asked again by those that were waiting their turn", async () => {
    sites = Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`https://busy.example/${n}`, { status: 429, retryAfter: "600" }]));
    const { fetchText } = await afresh();
    const answers = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => fetchText(`https://busy.example/${n}`)));
    expect(answers.every((r) => !r.ok && r.until)).toBe(true);
    // Two at a time, so two were on their way when it said so.
    expect(pages()).toHaveLength(2);
  });

  /** The seconds between the requests for three pages of a site that are wanted at once. */
  const pauses = async (fetchText: (url: string) => Promise<unknown>, origin: string) => {
    asked.length = askedAt.length = 0;
    const all = Promise.all([1, 2, 3].map((n) => fetchText(`${origin}/${n}`)));
    await vi.advanceTimersByTimeAsync(120_000);
    await all;
    const at = askedAt.filter((_, i) => !asked[i].endsWith("/robots.txt"));
    return [(at[1] - at[0]) / 1000, (at[2] - at[1]) / 1000];
  };

  it("is then asked for one page at a time, at twice the pause", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    vi.stubEnv("PIPELINE_HOST_SPACING_MS", "2000");
    sites = { "https://busy.example/0": { status: 429, retryAfter: "600" } };
    const { fetchText, waitUntil } = await afresh();
    const r = (await fetchText("https://busy.example/0")) as { until?: Date };
    const waited = waitUntil(r.until!);
    await vi.advanceTimersByTimeAsync(601_000);
    await waited;
    expect(await pauses(fetchText, "https://busy.example")).toEqual([4, 4]);
  });

  it("is slowed down once, however often it says so, and a page that isn't asked for takes no time", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    vi.stubEnv("PIPELINE_HOST_SPACING_MS", "2000");
    sites = { "https://busy.example/0": { status: 429, retryAfter: "600" } };
    const { fetchText } = await afresh();
    for (let n = 0; n < 3; n++) {
      const refused = fetchText("https://busy.example/0");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await refused).toMatchObject({ ok: false, status: 429 });
      // No clock moves here, so a pause for any of them would never end.
      const unasked = await Promise.all(Array.from({ length: 20 }, (_, i) => fetchText(`https://busy.example/${i + 1}`)));
      expect(unasked.every((r) => !r.ok && r.until)).toBe(true);
      await vi.advanceTimersByTimeAsync(600_000);
    }
    expect(await pauses(fetchText, "https://busy.example")).toEqual([4, 4]);
  });

  it("is given a wait of a few minutes by every request, and no page is lost by it", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    let times = 0;
    sites = Object.fromEntries([1, 2, 3, 4].map((n) => [`https://busy.example/${n}`, { text: String(n) }]));
    sites["https://busy.example/1"] = { get status() { return times++ ? 200 : 429; }, retryAfter: "90" };
    const { fetchText, readingReport } = await afresh();
    const all = Promise.all([1, 2, 3, 4].map((n) => fetchText(`https://busy.example/${n}`)));
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await all).map((r) => r.ok)).toEqual([true, true, true, true]);
    const after = askedAt.filter((_, i) => !asked[i].endsWith("/robots.txt")).map((at, _, [first]) => (at - first) / 1000);
    // Two were on their way when it said so.
    expect(after).toHaveLength(5);
    expect(after.slice(0, 2)).toEqual([0, 0]);
    expect(Math.min(...after.slice(2))).toBeGreaterThanOrEqual(90);
    expect(readingReport().waits).toEqual([]);
  });

  it("is sat out when a fault came first, which asked for no wait", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    const answers = [{ status: 503 }, { status: 429, retryAfter: "120" }, { text: "one" }];
    sites = new Proxy({}, { get: (_, url: string) => (url.endsWith("/robots.txt") ? undefined : answers.shift()) });
    const { fetchText, readingReport } = await afresh();
    const page = fetchText("https://busy.example/1");
    await vi.advanceTimersByTimeAsync(130_000);
    expect(await page).toMatchObject({ ok: true, text: "one" });
    expect(readingReport().waits).toEqual([]);
  });

  it("is left alone when it says so again straight after such a wait", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    sites = { "https://busy.example/1": { status: 429, retryAfter: "90" } };
    const { fetchText } = await afresh();
    const refused = fetchText("https://busy.example/1");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await refused).toMatchObject({ ok: false, status: 429, until: expect.any(Date) });
    expect(pages()).toHaveLength(2);
  });

  it("keeps the pause that the Vale of Glamorgan's site needs from the start", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T14:31:00Z") });
    sites = {};
    const { fetchText } = await afresh();
    expect(await pauses(fetchText, "https://www.valeofglamorgan.gov.uk")).toEqual([25, 25]);
  });

  it.each([
    ["600", "", 600_000],
    ["Thu, 31 Dec 2026 14:36:00 GMT", "", 300_000],
    ["Thu, 31 Dec 2026 14:00:00 GMT", "", 0],
    [null, TOO_MANY, 600_000],
    [null, "Too many requests. Try again in 30 seconds.", 30_000],
    [null, "Please retry after 1 hour", 3_600_000],
    ["5", TOO_MANY, 600_000],
    ["600, 600", "", 600_000],
    [null, "Please wait for at least 10 mins.", 600_000],
    [null, "Slow down: retry in 90s", 90_000],
    [null, "Too many requests, retry after 500ms", 0],
    [null, "Wait 3 months", 0],
    ["99999999999", "", 86_400_000],
    [null, "Service unavailable", 0],
    ["soon", "10 minutes ago", 0],
  ])("says how long in its Retry-After (%s) or its words (%s)", async (header, words, ms) => {
    const { waitAskedFor } = await afresh();
    expect(waitAskedFor(header, words)).toBe(ms);
  });
});
