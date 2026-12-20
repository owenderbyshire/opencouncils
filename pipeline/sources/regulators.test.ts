import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBestValue, parseCqcList, parseInterventions } from "./regulators";

const cqc = readFileSync(new URL("../fixtures/watchdogs/cqc-list.html", import.meta.url), "utf8");

describe("parseCqcList", () => {
  const { entries, next } = parseCqcList(cqc);
  it("reads each council's rating in the regulator's words, with its page", () => {
    expect(entries).toHaveLength(20);
    expect(entries[0]).toEqual({
      name: "Barnsley Metropolitan Borough Council",
      rating: "requires improvement",
      url: "https://www.cqc.org.uk/care-services/local-authority-assessment-reports/barnsley-council",
    });
    expect(entries.find((e) => e.name.startsWith("Bournemouth"))?.rating).toBe("requires improvement");
    expect(entries.find((e) => e.name === "Birmingham City Council")?.rating).toBe("good");
  });
  it("knows when there is another page", () => {
    expect(next).toBe(true);
    expect(parseCqcList("<p>nothing</p>")).toEqual({ entries: [], next: false });
  });
});

describe("parseBestValue", () => {
  const body = JSON.parse(readFileSync(new URL("../fixtures/watchdogs/best-value-notices.json", import.meta.url), "utf8"));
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
  const body = JSON.parse(readFileSync(new URL("../fixtures/watchdogs/statutory-interventions.json", import.meta.url), "utf8"));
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
