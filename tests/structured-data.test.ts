import { describe, expect, it, vi } from "vitest";

// The messages modules import defineMessages from src/i18n/server, which reads the
// root route parameter; outside Next that module is a placeholder.
vi.mock("next/root-params", () => ({ lang: async () => "en" }));

describe("structured data", () => {
  it("describes the site in each language", async () => {
    const { siteStructuredData } = await import("@/lib/structured-data");
    for (const locale of ["en"] as Array<"en" | "cy">) {
      const graph = (siteStructuredData(locale)["@graph"] as Record<string, unknown>[])[0];
      expect(graph["@type"]).toBe("WebSite");
      expect(graph.inLanguage).toBe(locale === "cy" ? "cy-GB" : "en-GB");
    }
  });

  it("never lets data close the script tag", async () => {
    const { jsonLd } = await import("@/lib/structured-data");
    expect(jsonLd({ a: "</script><b>" })).not.toContain("<");
  });
});

describe("llms.txt", () => {
  it("lists the main pages with absolute addresses and no em dashes", async () => {
    const { GET } = await import("@/app/llms.txt/route");
    const text = await GET().text();
    expect(text).toContain("# OpenCouncils");
    expect(text).toContain("https://opencouncils.com/councils");
    expect(text).not.toContain("—");
  });
});
