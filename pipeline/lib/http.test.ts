import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CLOSED = "User-agent: *\nDisallow: /";
/** Made-up sites, and what each gives for an address. Anything else isn't found. */
let sites: Record<string, { status?: number; text?: string; to?: string }>;
const asked: string[] = [];

/** The module afresh, as each run of the pipeline has it: no robots.txt read yet, nothing counted. */
async function afresh() {
  vi.resetModules();
  return import("./http");
}

beforeEach(() => {
  asked.length = 0;
  vi.stubEnv("PIPELINE_HOST_SPACING_MS", "0");
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const { status, text, to } = sites[url] ?? { status: 404 };
    return new Response(text ?? "", { status: to ? 302 : (status ?? 200), headers: to ? { location: to } : {} });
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
    expect(readingReport()).toEqual({ agreed: [], closed: ["a.example: 2 pages"] });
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
    expect(readingReport()).toEqual({ agreed: ["councils read while we ask for access: 2 pages at 1 site"], closed: ["councillorsupport.bedford.gov.uk: 1 page"] });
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
