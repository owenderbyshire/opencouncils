/**
 * What a search result or a shared link shows of a page, where nobody sees the council's name at the top.
 * Until 24 December 2026 every meeting was called "Planning Committee, 9 December 2026", with no council.
 */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { councillorAbout, meetingTitle, onTheAgenda } = await import("@/lib/page-titles");

describe("meetings", () => {
  it("name the council", () => {
    expect(meetingTitle("en", "Bolton", "Planning Committee", "2026-12-09")).toBe("Planning Committee, Bolton, 9 December 2026");
  });

  it("don't say it twice", () => {
    expect(meetingTitle("en", "Dartford", "Dartford Planning Committee", "2026-12-17")).toBe("Dartford Planning Committee, 17 December 2026");
  });

  it("with no summary are described by their business, without what every meeting has", () => {
    expect(onTheAgenda("en", ["Apologies for absence", "Budget 2027-28", "Minutes of the previous meeting", "Bus shelters", "Budget 2027-28"])).toBe(
      "On the agenda: Budget 2027-28; Bus shelters",
    );
    expect(onTheAgenda("en", ["Apologies for absence"])).toBeNull();
  });
});

describe("councillors", () => {
  const p = { current: true, mayor: false, partyId: null, partyLabel: "Made-up Party" };

  it("have their ward and party", () => {
    expect(councillorAbout("en", p, "Hill")).toMatch(/^Councillor for Hill \(Made-up Party\)\. The committees/);
  });

  it("leave out what the council doesn't give", () => {
    expect(councillorAbout("en", { ...p, partyLabel: null }, "")).toMatch(/^Councillor\. The committees/);
  });

  it("are former once they have gone, and a mayor is a mayor", () => {
    expect(councillorAbout("en", { ...p, current: false }, "Hill")).toMatch(/^Former councillor for Hill/);
    expect(councillorAbout("en", { ...p, mayor: true }, "")).toMatch(/^Elected mayor \(Made-up Party\)\./);
  });
});

describe("every page", () => {
  const app = join(__dirname, "..", "src/app/[lang]");
  const pages = globSync("**/page.tsx", { cwd: app }).map((file) => [file, readFileSync(join(app, file), "utf8")] as const);
  const calls = pages.flatMap(([file, text]) => [...text.matchAll(/return pageMetadata\(\{[\s\S]*?\}\);/g)].map((m) => [file, m[0]] as const));

  it("is read by this test", () => expect(calls.length).toBeGreaterThan(30));

  it.each(calls)("%s says what it holds", (_, call) => expect(call).toMatch(/\bdescription\b/));
});
