/** A council whose own records we have never read: its pages say so and send the reader where they are, and never count to nought. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NoRecords, noRecordsLede, type RecordsPage } from "@/components/no-records";
import { liveCouncil } from "@/lib/councils";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const held = vi.hoisted(() => ({ paths: { meetings: [] as Array<{ id: number; changed: string | null; empty: boolean }>, committees: [] as number[], councillors: [] as number[], wards: [] as string[] } }));
vi.mock("@/data/sitemap", () => ({ councilSitemapPaths: async () => held.paths }));
vi.mock("@/data/planning-guide", () => ({ planningPlaces: async () => [] }));

const PAGES: RecordsPage[] = ["meetings", "councillors", "committees", "cabinet"];
const bridgend = liveCouncil("bridgend")!;

describe("a page of records we don't hold", () => {
  it("says that they are missing here, in both languages", () => {
    expect(noRecordsLede("en", bridgend, "councillors")).toBe("We haven't been able to read Bridgend's own records, so its councillors are missing here.");
    for (const page of PAGES) for (const locale of ["en", "cy"] as const) expect(noRecordsLede(locale, bridgend, page)).not.toMatch(/[{}\d]/);
  });

  const links = (id: string, page: RecordsPage) =>
    [...renderToStaticMarkup(createElement(NoRecords, { locale: "en", council: liveCouncil(id)!, page })).matchAll(/href="([^"]+)"[^>]*>([^<]+)/g)].map((m) => [m[1], m[2].replace(/&#x27;/g, "'")]);

  it("sends a reader in Wales to the same page of OpenCouncil, then to the council", () => {
    const sister = { meetings: "/bridgend/meetings", councillors: "/bridgend/councillors", committees: "/bridgend/committees", cabinet: "/cabinets?council=bridgend" };
    for (const page of PAGES)
      expect(links("bridgend", page)).toEqual([
        [`https://opencouncil.wales${sister[page]}`, `Bridgend's ${page === "cabinet" ? "Cabinet" : page} on OpenCouncil, our site for Wales`],
        [bridgend.recordsUrl, "The council's own meetings website"],
      ]);
  });

  it("sends anyone else to the council alone", () => {
    expect(links("kent", "meetings")).toEqual([[liveCouncil("kent")!.recordsUrl, "The council's own meetings website"]]);
  });

  it("opens Norwich's list of committees, because the front page of its site gives an error", () => {
    expect(links("norwich", "meetings")).toEqual([["https://cmis.norwich.gov.uk/live/Committees.aspx", "The council's own meetings website"]]);
  });
});

describe("the sitemap of a council", () => {
  const paths = async () => {
    const { default: sitemap } = await import("@/app/sitemaps/sitemap");
    return (await sitemap({ id: Promise.resolve("bridgend") })).map((e) => new URL(e.url).pathname);
  };
  beforeEach(() => {
    held.paths = { meetings: [], committees: [], councillors: [], wards: [] };
  });

  it("lists only its front page where we hold nothing else", async () => {
    expect(await paths()).toEqual(["/bridgend"]);
  });

  it("lists a page of records once there are some", async () => {
    held.paths = { meetings: [{ id: 7, changed: null, empty: false }, { id: 8, changed: null, empty: true }], committees: [], councillors: [3], wards: ["hill"] };
    expect(await paths()).toEqual(["/bridgend", "/bridgend/meetings", "/bridgend/councillors", "/bridgend/councillors/3", "/bridgend/wards/hill", "/bridgend/meetings/7"]);
  });
});
