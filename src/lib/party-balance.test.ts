import { describe, expect, it } from "vitest";
import { registerEntry } from "@data/curated/councils";
import { ELECTED_MAYORS } from "@data/curated/elected-mayors";
import { isNeutral } from "./parties";
import { cabinetParties, heldSeats, partyBalance, wardSeats, type BalanceInput, type OwnLine } from "./party-balance";

const line = (label: string | null, partyId: string | null, seats: number, ward: string | null = "abbey"): OwnLine => ({ ward, label, partyId, seats });
const yearly = (parties: [string, string | null, number][], seats = parties.reduce((n, p) => n + p[2], 0), control: string | null = null) => ({
  year: 2026,
  seats,
  control,
  parties: parties.map(([label, partyId, n]) => ({ label, partyId, seats: n })),
});
const MAY = yearly([
  ["Labour Party", "lab", 29],
  ["Green Party (E&W)", "green", 22],
  ["Liberal Democrats", "ld", 12],
]);
const input = (over: Partial<BalanceInput>): BalanceInput => ({ council: { id: "southwark", mayor: false }, own: [], ownReadOn: "2026-12-23", yearly: MAY, ...over });

describe("partyBalance", () => {
  it("counts the council's own list, and says how many seats it gives no party for", () => {
    const b = partyBalance(input({ own: [line("Labour", "lab", 28), line("Green", "green", 21), line("Liberal Democrats", "ld", 12), line("Unaffiliated", null, 1)] }))!;
    expect(b).toMatchObject({ source: "council", readOn: "2026-12-23", year: null, seats: 63, notGiven: 1, majority: null, mayor: null });
    expect(b.parties.map((p) => [p.party, p.partyId, p.seats])).toEqual([
      ["Labour", "lab", 28],
      ["Green", "green", 21],
      ["Liberal Democrat", "ld", 12],
      ["Independent", "ind", 1],
    ]);
    // What May's elections left is kept beside it.
    expect(b.yearly).toMatchObject({ year: 2026, seats: 63, notGiven: 0, majority: null });
    expect(b.yearly.parties[0]).toEqual({ party: "Labour", partyId: "lab", seats: 29 });
  });

  it("falls back to the yearly count when the list is too long, too short, too old or gives too few parties", () => {
    const both = [line("Labour", "lab", 50), line("Conservative", "con", 49)]; // two councils on one site
    const partial = [line("Labour", "lab", 28), line("Green", "green", 20)];
    const blank = [line("Labour", "lab", 28), line("Green", "green", 21), line("Liberal Democrats", "ld", 6), line(null, null, 8)];
    const full = [line("Labour", "lab", 28), line("Green", "green", 22), line("Liberal Democrats", "ld", 13)];
    for (const own of [[], both, partial, blank]) expect(partyBalance(input({ own }))).toMatchObject({ source: "open-council-data", readOn: null, year: 2026, seats: 63 });
    expect(partyBalance(input({ own: full, ownReadOn: "2026-04-30" }))).toMatchObject({ source: "open-council-data" });
    expect(partyBalance(input({ own: full }))).toMatchObject({ source: "council" });
  });

  it("shows nothing for a council with no yearly count to check its list against", () => {
    expect(partyBalance(input({ own: [line("Labour", "lab", 63)], yearly: null }))).toBeNull();
  });

  it("calls it a majority only above half of all the seats, and never for independents", () => {
    const may = yearly([["Labour Party", "lab", 32], ["Conservative and Unionist", "con", 30]]);
    const half = partyBalance(input({ yearly: may, own: [line("Labour", "lab", 31), line("Conservative", "con", 31)] }))!;
    expect([half.majority, half.yearly.majority]).toEqual([null, "Labour"]);
    // An empty seat still counts towards the total.
    expect(partyBalance(input({ yearly: may, own: [line("Labour", "lab", 31), line("Conservative", "con", 30)] }))!.majority).toBeNull();
    const islands = yearly([["Independent / Other", "ind", 20], ["Green Party", "green", 1]]);
    expect(partyBalance(input({ yearly: islands }))).toMatchObject({ majority: null, parties: [{ party: "Independent or other", seats: 20 }, { party: "Green" }] });
    const group = yearly([["Ashfield Independents", null, 30], ["Reform UK", "reform", 5]]);
    expect(partyBalance(input({ yearly: group }))!.majority).toBe("Ashfield Independents");
  });

  it("keeps a directly elected mayor apart from the ward seats", () => {
    const may = yearly([["Liberal Democrats", "ld", 32], ["Labour Party", "lab", 4]], 36, "LD Mayor");
    const own = [line("Liberal Democrats", "ld", 32), line("Labour", "lab", 4), line("Liberal Democrats", "ld", 1, "all")];
    const b = partyBalance(input({ council: { id: "watford", mayor: true }, yearly: may, own }))!;
    expect(b).toMatchObject({ source: "council", seats: 36, notGiven: 0, majority: "Liberal Democrat", mayor: { party: "Liberal Democrat", partyId: "ld" } });
    expect(b.parties[0].seats).toBe(32);
    // The same list for a council with no such mayor holds one person too many.
    expect(partyBalance(input({ yearly: may, own }))).toMatchObject({ source: "open-council-data", mayor: null });
  });

  it("takes the mayor's party from the yearly file where the council's list leaves the mayor out", () => {
    const newham = (control: string | null) => partyBalance(input({ council: { id: "newham", mayor: true }, yearly: yearly([["Labour Party", "lab", 26], ["Newham Independents Party", null, 24]], 66, control) }))!.mayor;
    expect(newham("LAB Mayor")).toEqual({ party: "Labour", partyId: "lab" });
    expect(newham("Aspire Mayor")).toEqual({ party: "Aspire", partyId: null });
    expect(newham("LAB min")).toBeNull();
  });
});

describe("wardSeats", () => {
  it("finds the mayor by the ward the council gives them", () => {
    for (const ward of ["no-ward", "all", "citywide", "all-wards-directly-elected-mayor-for-the-city-of-salford", "salford", null])
      expect(wardSeats([line("Labour", "lab", 1, ward), line("Labour", "lab", 33)], { id: "salford", mayor: true })).toEqual({ lines: [line("Labour", "lab", 33)], mayor: line("Labour", "lab", 1, ward) });
  });

  it("leaves out people with neither a ward nor a party, and keeps a councillor whose ward is blank", () => {
    const { lines, mayor } = wardSeats([line(null, null, 2, "no-ward"), line("Labour", "lab", 1, "no-ward"), line(null, null, 1, "newtown-north")], { id: "cornwall", mayor: false });
    expect(lines).toEqual([line("Labour", "lab", 1, "no-ward"), line(null, null, 1, "newtown-north")]);
    expect(mayor).toBeNull();
  });

  it("knows every council run by an elected mayor by its id on the register", () => {
    for (const id of ELECTED_MAYORS) expect(registerEntry(id)?.current, id).toBe(true);
  });
});

describe("labels", () => {
  it("counts people in no group as independents, and local groups under their own name", () => {
    for (const s of ["Independent", "Unaffiliated", "Not a member of any political group", "Non-Aligned Member", "Heb ei Alinio / Non-aligned", "The Independent Group (Not a political party)"]) expect(isNeutral(s), s).toBe(true);
    for (const s of ["Ashfield Independents", "Aspire", "Residents for Uttlesford", "Swale Independents Alliance", "Social Democratic Party", ""]) expect(isNeutral(s), s).toBe(false);
  });

  it("adds up the ways one party is written, and leaves out what gives no party", () => {
    const lines = [["Labour", "lab", 7], ["Labour & Co-operative", "lab", 23], ["Independent.", null, 1], ["(Independent)", null, 1], ["(Restore Britain)", null, 1], ["No Party Indicated", null, 1], [null, null, 1]] as const;
    expect(heldSeats(lines.map(([label, partyId, seats]) => ({ label, partyId, seats })))).toEqual([
      { party: "Labour", partyId: "lab", seats: 30 },
      { party: "Independent", partyId: "ind", seats: 2 },
      { party: "Restore Britain", partyId: null, seats: 1 },
    ]);
  });
});

describe("cabinetParties", () => {
  const of = (...n: [string, string, number][]) => n.flatMap(([label, partyId, k]) => Array.from({ length: k }, () => ({ label, partyId })));
  it("counts the parties on a Cabinet, unless the list holds more people than a Cabinet can", () => {
    expect(cabinetParties(of(["Green", "green", 7], ["Liberal Democrats", "ld", 3]))!.map((p) => [p.party, p.seats])).toEqual([["Green", 7], ["Liberal Democrat", 3]]);
    expect(cabinetParties(of(["Labour", "lab", 14], ["Reform UK", "reform", 2]))).toBeNull();
    expect(cabinetParties(of(["Labour", "lab", 12]))!.map((p) => p.seats)).toEqual([12]);
    expect(cabinetParties([])).toBeNull();
  });
});
