import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cqcSlug, ofstedFile, parseBestValue, parseCqcReport, parseInterventions, parseOfsted, parseSiteMap, usualCqcSlug } from "./regulators";

const watchdog = (name: string) => readFileSync(new URL(`../fixtures/watchdogs/${name}`, import.meta.url), "utf8");

describe("the Care Quality Commission's site map", () => {
  it("gives its parts, with the day each was drawn up", () => {
    expect(parseSiteMap(watchdog("cqc-sitemap.xml"))).toEqual([
      { url: "https://cqc.org.uk/sitemap.xml?page=1", changed: "2026-12-17" },
      { url: "https://cqc.org.uk/sitemap.xml?page=2", changed: "2026-12-17" },
    ]);
    expect(parseSiteMap("<p>not a map</p>")).toEqual([]);
  });
  it("gives each council's report, with the day it changed, and no other page", () => {
    const pages = parseSiteMap(watchdog("cqc-sitemap-part.xml"));
    expect(pages).toHaveLength(6);
    expect(pages[0]).toEqual({ url: "https://cqc.org.uk/", changed: null });
    expect(pages.flatMap((p) => (cqcSlug(p.url) ? [[cqcSlug(p.url), p.changed]] : []))).toEqual([
      ["wirral-council", "2026-11-04"],
      ["wiltshire-council", "2026-09-10"],
      ["bath-north-east-somerset", "2026-09-10"],
    ]);
    expect(cqcSlug("https://www.cqc.org.uk/care-services/local-authority-assessment-reports/birmingham-pilot")).toBeNull();
    expect(cqcSlug("https://www.cqc.org.uk/care-services/local-authority-assessment-reports")).toBeNull();
  });
  it("knows what the Commission would usually call a council", () => {
    expect(["Northumberland", "Brighton and Hove", "King's Lynn"].map(usualCqcSlug)).toEqual(["northumberland-council", "brighton-and-hove-council", "kings-lynn-council"]);
  });
});

describe("parseCqcReport", () => {
  const page = watchdog("cqc-report.html");
  it("reads the rating in the Commission's words, and the day the report came out", () => {
    expect(parseCqcReport(page)).toEqual({ name: "Barnsley Metropolitan Borough Council", rating: "requires improvement", published: "2026-07-01" });
  });
  it("reads the reports kept as another kind of page, which the site map leaves out", () => {
    const other = '<header  class="book_articles">\n    <h1>Cumberland Council: rated requires improvement </h1>\n  </header><h2>Overview</h2><p>Latest assessment published: 29 January 2026</p>';
    expect(parseCqcReport(other)).toEqual({ name: "Cumberland Council", rating: "requires improvement", published: "2026-01-29" });
  });
  it("gives nothing where the heading gives no rating, or the box below gives another", () => {
    expect(parseCqcReport(page.replace(": rated requires improvement", ""))).toBeNull();
    expect(parseCqcReport(page.replace("rated requires improvement", "rated good"))).toBeNull();
    expect(parseCqcReport("<h1>Page not found</h1>")).toBeNull();
  });
  it("does without the day where the page doesn't give one", () => {
    expect(parseCqcReport("<h1>Kent County Council: rated good</h1>")).toEqual({ name: "Kent County Council", rating: "good", published: null });
  });
});

describe("parseBestValue", () => {
  const body = JSON.parse(watchdog("best-value-notices.json"));
  const notices = parseBestValue(body);
  it("reads only the notices in force", () => {
    expect(notices.map((n) => n.name)).toEqual([
      "Ashfield District Council",
      "Cheshire East Council",
      "Basildon Borough Council",
      "London Borough of Hillingdon Council",
      "Shropshire Council",
      "Somerset Council",
      "Tees Valley Combined Authority",
    ]);
    expect(notices[0]).toEqual({
      name: "Ashfield District Council",
      title: "Ashfield District Council: Best Value Notice",
      url: "https://www.gov.uk/government/publications/ashfield-district-council-best-value-notice",
      updated: "2026-12-09",
    });
  });
  it("gives nothing when the collection no longer says which notices have lapsed", () => {
    expect(parseBestValue({ ...body, details: { collection_groups: [{ title: "Notices", documents: body.details.collection_groups.flatMap((g: { documents: string[] }) => g.documents) }] } })).toEqual([]);
    expect(parseBestValue(null)).toEqual([]);
  });
});

describe("parseInterventions", () => {
  const body = JSON.parse(watchdog("statutory-interventions.json"));
  const list = parseInterventions(body);
  it("reads only what is in force now, with its kind", () => {
    expect(list).toHaveLength(12);
    expect(list.filter((i) => i.kind === "inspection").map((i) => i.name)).toEqual(["Tees Valley Combined Authority", "West Midlands Fire and Rescue Authority"]);
    expect(list.find((i) => i.name === "Slough Borough Council")).toEqual({
      name: "Slough Borough Council",
      kind: "intervention",
      title: "Intervention at Slough Borough Council",
      url: "https://www.gov.uk/government/collections/intervention-at-slough-borough-council",
      updated: "2026-11-25",
    });
    expect(list.some((i) => /Liverpool|Northamptonshire|Rotherham/.test(i.name))).toBe(false);
  });
  it("gives nothing when the collection has lost its current group", () => {
    const groups = body.details.collection_groups.filter((g: { title: string }) => !/^Current statutory interventions$/.test(g.title));
    expect(parseInterventions({ ...body, details: { collection_groups: groups } })).toEqual([]);
  });
});

describe("parseOfsted", () => {
  const head = ["Web link", "Local authority area code", "Local authority name", "Ofsted region", "Inspection date", "Publication date", "Overall effectiveness", "The impact of leaders on practice with children and families"];
  const sheets = [
    { name: "Notes", rows: [["Notes"]] },
    {
      name: "Inspections_as_at_31_March",
      rows: [
        ["Local authority inspection judgements as at 31 March 2026"],
        ["This worksheet contains one table with no blank rows or columns."],
        head,
        ["Ofsted Local Authority Webpage", "E09000002", "Barking and Dagenham", "London", "10/07/2023", "04/09/2023", "Requires improvement to be good", "Requires improvement to be good"],
        ["Ofsted Local Authority Webpage", "E09000003", "Barnet", "London", "10/06/2024", "23/07/2024", "Good", "Good"],
        ["Ofsted Local Authority Webpage", "E08000038", "Barnsley", "North East, Yorkshire and the Humber", "11/09/2023", "27/10/2023", "Good", "Good"],
        ["Ofsted Local Authority Webpage", "", "England", "", "", "", "", ""],
        ["Ofsted Local Authority Webpage", "E06000099", "Somewhere", "London", "01/02/2024", "", "Not yet inspected", ""],
      ],
      links: { "3:0": "https://reports.ofsted.gov.uk/provider/44/80423", "4:0": "https://example.org/not-ofsted" },
    },
  ];
  const { asAt, entries } = parseOfsted(sheets);
  it("reads each council's judgement in Ofsted's words, by area code", () => {
    expect(asAt).toBe("2026-03-31");
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({
      code: "E09000002",
      name: "Barking and Dagenham",
      judgement: "Requires improvement to be good",
      rating: "requires improvement",
      inspected: "2023-07-10",
      published: "2023-09-04",
      url: "https://reports.ofsted.gov.uk/provider/44/80423",
    });
    expect(entries[1].url).toBeNull();
  });
  it("gives nothing when the sheet or its headings are missing", () => {
    expect(parseOfsted([{ name: "Notes", rows: [["Notes"]] }]).entries).toEqual([]);
    expect(parseOfsted([{ name: "Inspections_as_at_31_March", rows: [["A", "B"]] }]).entries).toEqual([]);
  });
  it("finds the spreadsheet on gov.uk's record of the page", () => {
    const body = { details: { attachments: [{ url: "https://assets.publishing.service.gov.uk/media/1/charts.ods" }, { url: "https://assets.publishing.service.gov.uk/media/2/outcomes_underlying_data.ods" }] } };
    expect(ofstedFile(body)).toBe("https://assets.publishing.service.gov.uk/media/2/outcomes_underlying_data.ods");
    expect(ofstedFile({})).toBeNull();
  });
});
