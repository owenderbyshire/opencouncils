import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SEARCH_BOTS } from "../next.config";

/**
 * Search engine safeguards (audit of 19 December 2026). Each test pins a fault
 * measured on the live Open sites.
 */

const require = createRequire(import.meta.url);

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pageFiles(full);
    return name === "page.tsx" ? [full] : [];
  });
}

describe("crawlers get metadata in the head", () => {
  const ua = {
    googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    googlebotSmartphone:
      "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    chrome:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };

  it("includes Googlebot and Bingbot, and not ordinary browsers", () => {
    expect(SEARCH_BOTS.test(ua.googlebot)).toBe(true);
    expect(SEARCH_BOTS.test(ua.googlebotSmartphone)).toBe(true);
    expect(SEARCH_BOTS.test(ua.bingbot)).toBe(true);
    expect(SEARCH_BOTS.test(ua.chrome)).toBe(false);
  });

  it("includes what draws the preview of a link on Bluesky and Mastodon", () => {
    expect(SEARCH_BOTS.test("Bluesky Cardyb/1.1; +mailto:support@bsky.app")).toBe(true);
    expect(SEARCH_BOTS.test("Mastodon/4.3.0 (http.rb/5.2.0; +https://mastodon.social/)")).toBe(true);
  });

  it("keeps every crawler on Next's own list", () => {
    const { HTML_LIMITED_BOT_UA_RE } = require("next/dist/shared/lib/router/utils/html-bots") as {
      HTML_LIMITED_BOT_UA_RE: RegExp;
    };
    const ours = new Set(SEARCH_BOTS.source.split("|"));
    for (const bot of HTML_LIMITED_BOT_UA_RE.source.split("|")) expect(ours).toContain(bot);
  });
});

describe("missing records answer 404", () => {
  // generateMetadata runs before the page streams for crawlers, so calling
  // notFound() there is what sets the 404 status. Returning empty or
  // "Not found" metadata instead served 200 with noindex (a soft 404).
  it("no page's metadata hides a missing record instead of calling notFound()", () => {
    const hides = /if \(.*\) return (\{ title: common\[locale\]\.notFound\.title \}|\{\}|pageMetadata\(\{[^}]*noindex: true \}\));/;
    const offenders = pageFiles(path.resolve(import.meta.dirname, "../src/app")).filter((f) =>
      hides.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("the site's own address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is www for readers and search engines, and the short one in the open data", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.resetModules();
    const { absUrl } = await import("../src/i18n/config");
    const { SITE } = await import("../src/lib/site");
    expect(absUrl("en", "/topics/housing")).toBe("https://www.opencouncils.com/topics/housing");
    // Edau keeps this address with each record it copies.
    expect(SITE.url).toBe("https://opencouncils.com");
  });

  it("is never the reader's one in the open data", () => {
    for (const f of ["src/data/open-data.ts", "src/data/compare-decisions.ts", "src/data/party-balance.ts", "src/app/api/v1/[[...path]]/route.ts"]) {
      expect(readFileSync(path.resolve(import.meta.dirname, "..", f), "utf8"), f).not.toMatch(/absUrl|EN_ORIGIN/);
    }
  });
});

describe("the logo where an SVG won't do", () => {
  const icon = (name: string) => readFileSync(path.resolve(import.meta.dirname, "../src/app", name));

  it("is there for a phone's home screen and for whatever asks for /favicon.ico (scripts/build-icons.mjs)", () => {
    const phone = icon("apple-icon.png");
    expect([phone.readUInt32BE(16), phone.readUInt32BE(20)]).toEqual([180, 180]);
    const old = icon("favicon.ico");
    expect([old.readUInt16LE(2), old.readUInt16LE(4), old.readUInt8(6), old.readUInt8(22)]).toEqual([1, 2, 32, 48]);
  });
});
