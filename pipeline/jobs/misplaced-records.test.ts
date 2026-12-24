import { describe, expect, it } from "vitest";
import { COPIED_FROM, copiesOf, servingBoth, type Held } from "./misplaced-records";

const person = (id: number, name: string, ward: string, current = true, attended: number[] = []) => ({ id, name, ward, current, attended });

describe("records read from another council's site (Rushmoor)", () => {
  const county: Held = {
    committees: [
      { id: 134, name: "Cabinet", category: "Cabinet" },
      { id: 700, name: "Pension Fund Panel", category: "Other" },
    ],
    meetings: [
      { id: 9001, date: "2026-12-01", committeeId: 134 },
      { id: 9002, date: "2026-12-02", committeeId: 700 },
    ],
    councillors: [person(900, "Ann Avery", "winchester-east"), person(901, "Ben Bond", "itchen-valley")],
    wards: ["winchester-east", "itchen-valley", "aldershot-north"],
  };
  // The district after its own list has been read again: its committee 134 has its own name back.
  const district: Held = {
    committees: [
      { id: 134, name: "Council", category: "Council" },
      { id: 700, name: "Pension Fund Panel", category: "Other" },
      { id: 255, name: "Overview and Scrutiny Committee", category: null },
    ],
    meetings: [
      { id: 1674, date: "2026-12-03", committeeId: 134 },
      { id: 9001, date: "2026-12-01", committeeId: 134 },
      { id: 9002, date: "2026-12-02", committeeId: 700 },
      { id: 1669, date: "2026-12-10", committeeId: 255 },
    ],
    councillors: [
      person(292, "Cara Cole", "aldershot-park"),
      person(227, "Dev Dale", "aldershot-park", false),
      person(900, "Ann Avery", "winchester-east", false),
      person(901, "Ben Bond", "itchen-valley", false),
    ],
    wards: ["aldershot-park", "winchester-east", "itchen-valley", "fernhill"],
  };

  it("takes the county's records and leaves every one of the district's", () => {
    expect(copiesOf("rushmoor", district, county)).toEqual({ committees: [700], meetings: [9001, 9002], councillors: [900, 901], wards: ["winchester-east", "itchen-valley"] });
    expect(servingBoth(district, county)).toBe(0);
  });

  it("leaves a committee that still carries the county's name while the district's own meetings are under it", () => {
    const before = { ...district, committees: county.committees, councillors: district.councillors.map((p) => ({ ...p, current: p.id >= 900 })) };
    expect(copiesOf("rushmoor", before, county).committees).toEqual([700]);
    // Until the district's own list is read again the county's people show as serving, and --remove stops.
    expect(servingBoth(before, county)).toBe(2);
  });

  it("leaves what the county does not hold", () => {
    const gap = { ...county, meetings: county.meetings.slice(0, 1), councillors: county.councillors.slice(0, 1) };
    const found = copiesOf("rushmoor", district, gap);
    expect(found.meetings).toEqual([9001]);
    expect(found.councillors).toEqual([900]);
    expect(found.committees).toEqual([]);
  });
});

describe("records of two councils that share a site (High Peak and Staffordshire Moorlands)", () => {
  const site = {
    committees: [
      { id: 143, name: "Audit Committee", category: "High Peak Borough Council Committees" },
      { id: 200, name: "Audit Committee", category: "Staffordshire Moorlands District Council Committees" },
      { id: 300, name: "Joint Appointments Panel", category: "Joint Committees" },
    ],
    meetings: [
      { id: 1, date: "2026-12-01", committeeId: 143 },
      { id: 2, date: "2026-12-02", committeeId: 200 },
      { id: 3, date: "2026-12-03", committeeId: 300 },
    ],
    wards: ["corbar", "cheadle-west", "endon"],
  };
  const people = (serving: string[]) => [
    person(10, "Eve Ellis", "corbar", serving.includes("corbar")),
    person(20, "Finn Ford", "cheadle-west", serving.includes("cheadle-west")),
    person(21, "Gwen Gray", "endon", serving.includes("endon")),
    person(22, "Hal Hope", "endon", false),
  ];
  const highPeak: Held = { ...site, councillors: people(["corbar"]) };
  const moorlands: Held = { ...site, councillors: people(["cheadle-west", "endon"]) };

  it("splits them by committee name, keeps a joint committee for both and places a former councillor by ward", () => {
    expect(copiesOf("high-peak", highPeak, moorlands)).toEqual({ committees: [200], meetings: [2], councillors: [20, 21, 22], wards: ["cheadle-west", "endon"] });
    expect(copiesOf("staffordshire-moorlands", moorlands, highPeak)).toEqual({ committees: [143], meetings: [1], councillors: [10], wards: ["corbar"] });
  });

  it("keeps someone from the other council who attended a meeting that stays", () => {
    const [eve, finn, ...rest] = highPeak.councillors;
    const seen = (attended: number[]) => copiesOf("high-peak", { ...highPeak, councillors: [eve, { ...finn, attended }, ...rest] }, moorlands);
    // Meeting 2 goes with the other council's committee; meeting 3 is a joint committee's.
    expect(seen([2]).councillors).toEqual([20, 21, 22]);
    expect(seen([2, 3])).toMatchObject({ councillors: [21, 22], wards: ["endon"] });
  });

  it("finds the same share for the second council after the first has been put right", () => {
    const { committees, meetings, councillors, wards } = copiesOf("high-peak", highPeak, moorlands);
    const done: Held = {
      committees: highPeak.committees.filter((c) => !committees.includes(c.id)),
      meetings: highPeak.meetings.filter((m) => !meetings.includes(m.id)),
      councillors: highPeak.councillors.filter((p) => !councillors.includes(p.id)),
      wards: highPeak.wards.filter((w) => !wards.includes(w)),
    };
    expect(copiesOf("staffordshire-moorlands", moorlands, done)).toEqual(copiesOf("staffordshire-moorlands", moorlands, highPeak));
    expect(copiesOf("high-peak", done, moorlands)).toEqual({ committees: [], meetings: [], councillors: [], wards: [] });
  });
});

it("names only councils and never a council as its own source", () => {
  for (const [council, from] of Object.entries(COPIED_FROM)) expect(council).not.toBe(from);
});
