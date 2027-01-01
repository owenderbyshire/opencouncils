import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { EN_ORIGIN } from "@/i18n/config";
import { withoutEndMark } from "@/lib/end-mark";
import { config, proxy } from "@/proxy";
import { SITE } from "@/lib/site";

const HOST = new URL(SITE.url).host;
const ask = (path: string, host = HOST) => {
  const res = proxy(new NextRequest(new URL(path, `https://${host}`), { headers: { host } }));
  const to = res.headers.get("location");
  return { status: res.status, to: to && to.replace(`https://${host}`, "") };
};

describe("addresses that name a council", () => {
  it("lead to its page", () => {
    expect(ask("/leeds")).toEqual({ status: 307, to: "/councils/leeds" });
    expect(ask("/Sheffield/meetings?kind=policy")).toEqual({ status: 308, to: "/sheffield/meetings?kind=policy" });
    expect(ask("/edinburgh")).toEqual({ status: 308, to: "/city-of-edinburgh" });
  });
  it("stay as they are when they are right, or name no council", () => {
    for (const p of ["/", "/sheffield", "/sheffield/meetings/123", "/councils/leeds", "/councils", "/find", "/nowhere"]) expect(ask(p), p).toEqual({ status: 200, to: null });
  });
});

describe("a link that took in the mark after it, as some mail apps make them", () => {
  it("leads to the page it means", () => {
    for (const end of [".", ",", ")", ").", "...", "/)", "%2E", "%2c", "%29"]) expect(ask(`/elections${end}`), end).toEqual({ status: 308, to: "/elections" });
    expect(ask("/sheffield/meetings/123.")).toEqual({ status: 308, to: "/sheffield/meetings/123" });
    expect(ask("/find.?postcode=x")).toEqual({ status: 308, to: "/find?postcode=x" });
    expect(ask("/)")).toEqual({ status: 308, to: "/" });
    expect(ask("/feeds/search.xml.")).toEqual({ status: 308, to: "/feeds/search.xml" });
  });
  it("leads to the page it means when the mark is on the site's own name", () => {
    for (const [asked, to] of [["/", "/"], ["/elections", "/elections"], ["/elections.", "/elections"], ["/search?q=x", "/search?q=x"]])
      expect(ask(asked, `${HOST}.`), asked).toEqual({ status: 308, to: `${EN_ORIGIN}${to}` });
    expect(ask("/", "planning.edau.uk.")).toEqual({ status: 308, to: `${EN_ORIGIN}/planning` });
  });
  it("leaves every other address as it is, and never leads to another site", () => {
    for (const p of ["/a.b/c", "/a,b", "/(a)b", "/search?q=st.", "/api/v1/councils."]) expect(ask(p), p).toEqual({ status: 200, to: null });
    expect(withoutEndMark("//example.com.")).toBeNull();
  });
  it("is asked for at all: the proxy's list of addresses lets these through", () => {
    const pages = new RegExp(`^${config.matcher[0]}$`);
    for (const p of ["/", "/elections", "/elections.", "/elections)", "/feeds/search.xml."]) expect(pages.test(p), p).toBe(true);
    for (const p of ["/feeds/search.xml", "/robots.txt", "/_next/static/a.js"]) expect(pages.test(p), p).toBe(false);
  });
});

describe("addresses in the planning guide", () => {
  it("stay as they are when they are right", () => {
    for (const p of ["/planning", "/planning/leeds", "/planning/city-of-bristol", "/planning/dartmoor-national-park"]) expect(ask(p), p).toEqual({ status: 200, to: null });
  });
  it("lead to a council by any of its names", () => {
    expect(ask("/planning/Leeds")).toEqual({ status: 308, to: "/planning/leeds" });
    expect(ask("/planning/bristol")).toEqual({ status: 308, to: "/planning/city-of-bristol" });
    expect(ask("/leeds/planning")).toEqual({ status: 307, to: "/planning/leeds" });
  });
});

describe("planning.edau.uk, where the guide used to be", () => {
  const old = (path: string) => {
    const res = proxy(new NextRequest(new URL(path, "https://planning.edau.uk"), { headers: { host: "planning.edau.uk" } }));
    return [res.status, res.headers.get("location") ?? new URL(res.headers.get("x-middleware-rewrite") ?? "https://none").pathname];
  };
  const here = (path: string) => [308, `${EN_ORIGIN}${path}`];
  it("leads each of its pages to the same page here", () => {
    expect(old("/")).toEqual(here("/planning"));
    expect(old("/ashford")).toEqual(here("/planning/ashford"));
    expect(old("/Ashford?ref=x")).toEqual(here("/planning/ashford?ref=x"));
    expect(old("/sitemap.xml")).toEqual(here("/sitemap.xml"));
    expect(old("/no/such/page")).toEqual(here("/planning"));
  });
  it("still gives a page opened before the move the decisions it asks for", () => {
    expect(old("/planning-guide/ashford")).toEqual([200, "/api/planning/ashford"]);
  });
  it("lets search engines follow it here, and keeps the decisions, which hold addresses, closed", async () => {
    const res = proxy(new NextRequest("https://planning.edau.uk/robots.txt", { headers: { host: "planning.edau.uk" } }));
    expect(await res.text()).toBe(`User-agent: *\nAllow: /\nDisallow: /planning-guide/\n\nSitemap: ${EN_ORIGIN}/sitemap.xml\n`);
  });
});
