import { describe, expect, it } from "vitest";
import { evening, matchAreas, mayRead, stretches, toApplication, UK } from "./planit";
import { planningAuthority } from "../../data/curated/planning-authorities";

describe("planit", () => {
  it("matches authorities by PlanIt's number, whatever the name", () => {
    const m = matchAreas([
      { area_id: 408, area_name: "Neath", long_name: "Neath & Port Talbot County Borough Council", area_type: "Welsh Principal Area" },
      { area_id: 417, area_name: "Newport", long_name: "Newport City Council", area_type: "Welsh Principal Area" },
    ]);
    expect(m.get("neath-port-talbot")?.area_id).toBe(408);
    expect(m.get("newport")?.area_id).toBe(417);
    expect(m.has("cardiff")).toBe(false);
  });
  it("reads a record, keeping only places in Wales", () => {
    const a = toApplication(planningAuthority("cardiff")!, {
      name: "Cardiff/26/01234/FUL",
      uid: "26/01234/FUL",
      start_date: "2026-10-20",
      app_state: "Undecided",
      location_x: -3.17,
      location_y: 51.48,
      other_fields: { n_dwellings: 3, comment_url: "https://example.org/c" },
    });
    expect(a).toMatchObject({ reference: "26/01234/FUL", startDate: "2026-10-20", homes: 3, lat: 51.48, commentUrl: "https://example.org/c" });
    expect(toApplication(planningAuthority("cardiff")!, { name: "x", location_x: 0.1, location_y: 51.5 })?.lng).toBeNull();
  });
});

describe("the kind of application", () => {
  const read = (app_type: string, other_fields: Record<string, unknown>) => toApplication({ id: "highland" }, { name: "Highland/1", app_type, other_fields }, UK)?.appType;
  it("is a certificate where the council's own register says so, whatever PlanIt files it under", () => {
    expect(read("Full", { application_type: "Certificate of Lawfulness (Proposed)" })).toBe("Certificate");
    expect(read("Amendment", { application_type: "Lawful Development Certificate - Existing" })).toBe("Certificate");
    expect(read("Other", { application_type: "CLP", development_type: "Certificates of Lawful Development" })).toBe("Certificate");
  });
  it("is PlanIt's otherwise", () => {
    expect(read("Full", { application_type: "Householder" })).toBe("Full");
    expect(read("Other", { application_type: "Prior Notification" })).toBe("Other");
    expect(read("Amendment", {})).toBe("Amendment");
  });
});

describe("reading the rest of the UK", () => {
  it("keeps to the evening, in London's time", () => {
    expect(mayRead(new Date("2026-12-23T17:59:00Z"))).toBe(false);
    expect(mayRead(new Date("2026-12-23T18:00:00Z"))).toBe(true);
    expect(mayRead(new Date("2026-12-23T22:00:00Z"))).toBe(false);
    expect(mayRead(new Date("2027-07-01T17:00:00Z"))).toBe(true);
    expect(mayRead(new Date("2027-07-01T21:10:00Z"))).toBe(false);
  });
  it("splits the days into stretches that leave none out", () => {
    expect(stretches("2026-06-15", "2026-12-23")).toEqual([["2026-06-15", "2026-07-31"], ["2026-08-01", "2026-09-30"], ["2026-10-01", "2026-11-30"], ["2026-12-01", "2026-12-23"]]);
    expect(stretches("2026-12-31", "2027-02-03")).toEqual([["2026-12-31", "2027-01-31"], ["2027-02-01", "2027-02-03"]]);
    expect(stretches("2026-06-15", "2027-06-10", 12)).toEqual([["2026-06-15", "2027-05-31"], ["2027-06-01", "2027-06-10"]]);
    expect(stretches("2026-12-25", "2026-12-24")).toEqual([]);
  });
  it("plans an evening: updates for the guide's councils, then new ones, then another look at the unfit", () => {
    const state = {
      read: { highland: "2026-12-23T20:13:00Z", leeds: "2026-12-24T19:00:00Z", "city-of-edinburgh": "2026-12-23T19:57:00Z" },
      updated: { leeds: "2026-12-30T19:00:00Z" },
      failed: { fife: "2026-12-24T19:00:00Z" },
    };
    const all = ["fife", "highland", "city-of-edinburgh", "leeds", "belfast"];
    expect(evening(all, state, ["highland", "leeds"], "2026-12-31")).toEqual([{ id: "belfast", since: null }, { id: "fife", since: null }]);
    expect(evening(all, state, ["highland", "leeds"], "2027-02-10")).toEqual([
      { id: "highland", since: "2026-12-22" },
      { id: "leeds", since: "2026-12-29" },
      { id: "belfast", since: null },
      { id: "fife", since: null },
      { id: "city-of-edinburgh", since: null },
    ]);
  });
  it("keeps places across the UK", () => {
    expect(toApplication({ id: "highland" }, { name: "Highland/1", location_x: -4.2, location_y: 57.5 }, UK)).toMatchObject({ authority: "highland", lat: 57.5, lng: -4.2 });
  });
});
