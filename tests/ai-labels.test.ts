/** Lists mix lines from our AI summaries with the councils' own words. Whoever reads one can tell which is which. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ItemRow } from "@/data/search";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
const listed = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/data/search", () => ({ latestItems: async () => ({ ...listed, more: false, total: null }), newestMatches: async () => listed.rows, upcomingAcrossWales: async () => [] }));
vi.mock("@/data/forward-plans", () => ({ plannedDecisions: async () => [] }));

import { GET } from "@/app/feeds/[file]/route";
import { ItemRowView } from "@/components/item-row";

const council: ItemRow = {
  councilId: "kent", agendaItemId: 3, meetingId: 7, date: "2026-12-10", committeeEn: "Cabinet", committeeCy: null, committeeKind: "cabinet", title: "4. 20mph zones",
  headlineEn: null, headlineCy: null, decidedEn: null, decidedCy: null, decision: "RESOLVED that the zones be approved.", topics: [],
};
const summarised: ItemRow = { ...council, headlineEn: "New 20mph zones", decidedEn: "The Cabinet approved six new 20mph zones." };

describe("a row in a list of council business", () => {
  const words = (row: ItemRow, more: { locale?: "en" | "cy"; aiNoted?: boolean } = {}) =>
    renderToStaticMarkup(createElement(ItemRowView, { locale: "en", row, ...more })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("says so when it shows the AI's words", () => {
    expect(words(summarised)).toContain("10 December 2026 . AI summary New 20mph zones Decided: The Cabinet approved six new 20mph zones.");
    expect(words({ ...council, snippet: "approved six new [[20mph]] zones", snippetByAi: true })).toContain("AI summary");
    expect(words(summarised, { locale: "cy" })).toContain("Crynodeb AI");
  });

  it("doesn't when every word is the council's", () => {
    expect(words(council)).not.toContain("AI");
    expect(words({ ...council, snippet: "RESOLVED that the [[20mph]] zones be approved", snippetByAi: false })).not.toContain("AI");
  });

  it("leaves it to the line above the list, on the pages that have one", () => {
    expect(words(summarised, { aiNoted: true })).not.toContain("AI");
    const pages = (readdirSync(join(process.cwd(), "src"), { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !f.endsWith("item-row.tsx"));
    const noted = pages.map((f) => readFileSync(join(process.cwd(), "src", f), "utf8")).filter((s) => /\baiNoted\b/.test(s));
    expect(noted.length).toBeGreaterThan(0);
    for (const s of noted) expect(s).toMatch(/recentAi/);
  });
});

describe("a feed", () => {
  const feed = async (row: ItemRow) => {
    listed.rows = [row];
    const url = "https://www.opencouncils.com/feeds/kent.xml";
    return (await GET({ nextUrl: new URL(url), url } as never, { params: Promise.resolve({ file: "kent.xml" }) } as never)).text();
  };

  it("says which decisions are in the AI's words", async () => {
    const ai = await feed(summarised);
    expect(ai).toContain("<title>New 20mph zones</title>");
    expect(ai).toContain("Kent County Council, Cabinet. AI summary: The Cabinet approved six new 20mph zones.");
    const own = await feed({ ...council, headlineEn: "New 20mph zones" });
    expect(own).toContain("<title>20mph zones</title>");
    expect(own).toContain("Kent County Council, Cabinet. RESOLVED that the zones be approved.");
  });
});
