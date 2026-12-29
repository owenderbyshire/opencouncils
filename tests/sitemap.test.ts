import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { councilSitemapIds, entries, pagesPaths } from "../src/lib/sitemap";
import { TOPICS } from "../src/lib/topics";
import { WALES_ONLY } from "../src/lib/wales-only";

const APP = path.resolve(import.meta.dirname, "../src/app/[lang]");

/** Whether a page file answers this path: fixed names first, then a [parameter] folder. */
function hasPage(p: string): boolean {
  let dir = APP;
  for (const part of p.split("/").filter(Boolean)) {
    const next = existsSync(path.join(dir, part)) ? part : readdirSync(dir).find((d) => /^\[[^.\]]+\]$/.test(d));
    if (!next) return false;
    dir = path.join(dir, next);
  }
  return existsSync(path.join(dir, "page.tsx"));
}

describe("sections kept from opencouncil.wales", () => {
  it("are not served, but every topic page is", () => {
    for (const p of ["/planning/map", "/planning/application/1", "/api/planning/live", "/api/planning/live/1", "/cardiff/planning", "/cardiff/money", "/elections/2027", "/compare/x"]) expect(WALES_ONLY.test(p), p).toBe(true);
    for (const p of ["/planning", "/planning/cardiff", "/planning/dartmoor-national-park", "/api/planning/cardiff", "/elections", "/elections/opengraph-image"]) expect(WALES_ONLY.test(p), p).toBe(false);
    expect(TOPICS.map((t) => `/topics/${t.slug}`).filter((p) => WALES_ONLY.test(p))).toEqual([]);
  });
});

describe("sitemap", () => {
  it("lists only pages this site serves, each once", () => {
    const paths = pagesPaths();
    expect(paths.filter((p) => WALES_ONLY.test(p))).toEqual([]);
    expect(paths.filter((p) => !hasPage(p))).toEqual([]);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("gives a register page only to councils without full pages", () => {
    const live = new Set(councilSitemapIds());
    const registered = pagesPaths().filter((p) => p.startsWith("/councils/")).map((p) => p.slice("/councils/".length));
    expect(registered.length).toBeGreaterThan(100);
    expect(registered.filter((id) => live.has(id))).toEqual([]);
  });

  it("drops unrouted sections and never lists a Welsh address", () => {
    const urls = entries(["/cardiff", "/cardiff/meetings", "/cardiff/planning", "/cardiff/money", "/planning/application/1", "/elections/2027"]).map((e) => e.url);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/cardiff", "/cardiff/meetings"]);
    expect(entries(pagesPaths()).filter((e) => /\/cy(\/|$)/.test(e.url))).toEqual([]);
  });
});
