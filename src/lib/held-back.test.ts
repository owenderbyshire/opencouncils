import { describe, expect, it } from "vitest";
import type { WardRow } from "@/data/wards";
import type { WardResult } from "../../pipeline/sources/dc-results";
import type { ByElection } from "./by-elections";
import { byElectionsShown, byElectionsUnavailable, earlierShown, holdBack, isHeldBack, linkShown, NAME_WITHHELD, namesTakenOut, readHeldBack, toStore, UNAVAILABLE } from "./held-back";
import type { EarlierResult } from "./past-results";

const stood = (people: [string, string, number | null, boolean?][]) => people.map(([name, party, votes, elected = false]) => ({ name, party, partyId: "PP1", votes, elected }));
const row = (more: Partial<WardRow> = {}): WardRow => ({
  council: "testshire",
  councilName: "Testshire",
  ward: "mill-hill",
  name: "Mill Hill",
  gss: "E05000001",
  seats: 1,
  lastVoted: "2026-05-07",
  uncontested: false,
  boundariesChanged: false,
  ballotListed: true,
  turnout: 38.2,
  electorate: 5400,
  turnoutWithheld: null,
  elected: ["Labour Party"],
  candidates: stood([["Ann Archer", "Labour Party", 812, true], ["Bill Baker", "Green Party", 746]]),
  voting: "most-votes",
  votesFrom: null,
  decidingStage: null,
  resultSource: "https://testshire.example/results",
  byElections: [{ date: "2026-10-16", seats: 1, turnout: 24.1, turnoutWithheld: null, boundariesChanged: false, elected: ["Reform UK"], candidates: stood([["Fay Fisher", "Reform UK", 510, true], ["Bill Baker", "Green Party", 490]]), resultSource: "https://testshire.example/october" }],
  census: { owned: 61 },
  censusBestFit: false,
  censusWard: null,
  unavailable: null,
  byElectionsUnavailable: [],
  seatsNext: null,
  areaNext: null,
  formerWards: [],
  ...more,
});
const names = (w: WardRow) => [w, ...w.byElections].flatMap((c) => c.candidates.map((x) => x.name));

describe("the setting", () => {
  it("takes a council, a ward, one election there or a name in it, by line or by semicolon, and a page's address as it is copied", () => {
    expect(readHeldBack("testshire/mill-hill\n\n https://edau.uk/intelligence/Testshire/harbour/2026-05-07 : Fay Fisher, Jr. ; elsewhere; testshire/harbour/2026-05-07\n")).toEqual([
      { council: "testshire", ward: "mill-hill", date: null, name: null },
      { council: "testshire", ward: "harbour", date: "2026-05-07", name: "Fay Fisher, Jr." },
      { council: "elsewhere", ward: null, date: null, name: null },
      { council: "testshire", ward: "harbour", date: "2026-05-07", name: null },
    ]);
    expect([readHeldBack(undefined), readHeldBack(" \n ")]).toEqual([[], []]);
  });

  it.each([
    "testshire, mill hill",
    "testshire/mill-hill Fay Fisher",
    "testshire: Fay Fisher",
    // A name without its election's day, a day there never was, and one without its ward.
    "testshire/mill-hill: Fay Fisher",
    "testshire/mill-hill/2026-02-30: Fay Fisher",
    "testshire/mill-hill/7-5-2026: Fay Fisher",
    "testshire/2026-05-07",
    "testshire/mill-hill/brief",
  ])("stops over an entry it can't read, and never repeats it: %s", (entry) => {
    let said = "";
    try {
      readHeldBack(`testshire/harbour\n${entry}`);
    } catch (e) {
      said = String(e);
    }
    expect(said).toContain("entry 2 can't be read");
    expect(said).not.toMatch(/fisher|testshire|mill/i);
  });
});

const MAY = "testshire/mill-hill/2026-05-07";
const OCTOBER = "testshire/mill-hill/2026-10-16";

describe("a ward in the open list", () => {
  const { council, councilName, ward, name, gss, boundariesChanged, ballotListed, voting, census, censusBestFit, censusWard, seatsNext, areaNext, formerWards } = row();
  const kept = { council, councilName, ward, name, gss, boundariesChanged, ballotListed, voting, census, censusBestFit, censusWard, seatsNext, areaNext, formerWards };
  const none = { seats: 0, lastVoted: null, uncontested: false, turnout: null, electorate: null, turnoutWithheld: null, elected: [], candidates: [], votesFrom: null, decidingStage: null, resultSource: null, unavailable: "This result is temporarily unavailable." };

  it("is left as it is when nothing there is held back", () => {
    const w = row();
    expect(holdBack(w, readHeldBack("testshire/harbour; elsewhere; elsewhere/mill-hill/2026-05-07: Ann Archer"))).toBe(w);
  });

  it("has nothing left of its results when it is taken down, by-elections included, and says so", () => {
    for (const setting of ["testshire/mill-hill", "testshire"]) expect(holdBack(row(), readHeldBack(setting))).toEqual({ ...kept, ...none, byElections: [], byElectionsUnavailable: ["2026-10-16"] });
    expect(UNAVAILABLE).toBe("This result is temporarily unavailable.");
  });

  it("loses the result of one day alone, where the entry has its day", () => {
    expect(holdBack(row(), readHeldBack(MAY))).toEqual({ ...kept, ...none, byElections: row().byElections, byElectionsUnavailable: [] });
    expect(holdBack(row(), readHeldBack(OCTOBER))).toEqual({ ...row(), byElections: [], byElectionsUnavailable: ["2026-10-16"] });
  });

  it("gives a name withheld as that in the result of its day, and keeps the party and the votes", () => {
    const w = holdBack(row(), readHeldBack(`${MAY}: bill  BAKER`));
    expect(names(w)).toEqual(["Ann Archer", NAME_WITHHELD, "Fay Fisher", "Bill Baker"]);
    expect(w.candidates[1]).toEqual({ name: "Name withheld", party: "Green Party", partyId: "PP1", votes: 746, elected: false });
    expect(w).toMatchObject({ seats: 1, turnout: 38.2, elected: ["Labour Party"], unavailable: null, byElectionsUnavailable: [] });
    expect(names(holdBack(row(), readHeldBack(`${MAY}: Bill Baker; ${OCTOBER}: Bill Baker`)))).toEqual(["Ann Archer", NAME_WITHHELD, "Fay Fisher", NAME_WITHHELD]);
  });

  it("finds a name however its accents, marks and capitals are typed, and keeps no place that would hint at it", () => {
    const candidates = stood([["Siân O'Neil-Jones", "Labour Party", null], ["Zed Zane", "Labour Party", null], ["Zoe Zimmer", "Labour Party", null]]);
    expect(names(holdBack(row({ candidates, byElections: [] }), readHeldBack(`${MAY}: Sian O’Neil Jones`)))).toEqual([NAME_WITHHELD, "Zed Zane", "Zoe Zimmer"]);
    expect(names(holdBack(row({ candidates, byElections: [] }), readHeldBack(`${MAY}: Zoe Zimmer`)))).toEqual([NAME_WITHHELD, "Siân O'Neil-Jones", "Zed Zane"]);
  });

  it("withholds one name and no other that only looks like it", () => {
    const candidates = stood([["Candidate 1", "Labour Party", 30], ["Candidate 2", "Labour Party", 20], ["Ann Archer-Lee", "Labour Party", 10], ["Ann Archer", "Green Party", 5]]);
    expect(names(holdBack(row({ candidates, byElections: [] }), readHeldBack(`${MAY}: Candidate 2; ${MAY}: Ann Archer`)))).toEqual(["Candidate 1", NAME_WITHHELD, "Ann Archer-Lee", NAME_WITHHELD]);
  });

  it("takes that day's result down, and no other, when nobody there goes by the name, so that a slip never leaves one up", () => {
    const slip = readHeldBack(`${MAY}: Ann Archer; ${MAY}: Bil Baker`);
    expect(holdBack(row(), slip)).toEqual({ ...kept, ...none, byElections: row().byElections, byElectionsUnavailable: [] });
    expect(holdBack(row(), readHeldBack(`${OCTOBER}: Fey Fisher`))).toEqual({ ...row(), byElections: [], byElectionsUnavailable: ["2026-10-16"] });
    // One the pipeline has taken out already is no slip, but a second name typed wrongly beside it is.
    const stored = holdBack(row(), readHeldBack(`${MAY}: Ann Archer`));
    expect(holdBack(stored, readHeldBack(`${MAY}: Ann Archer`))).toEqual(stored);
    expect(holdBack(stored, slip)).toMatchObject({ unavailable: UNAVAILABLE });
  });

  it("shows a newer result in full once it has taken the old one's place, whoever stands in it", () => {
    const next = row({ lastVoted: "2027-05-06", byElections: [], candidates: stood([["Cat Cooper", "Reform UK", 900, true], ["Bill Baker", "Green Party", 640]]) });
    // The name withheld in 2026 doesn't stand again, stands again, was typed wrongly, or the whole of that result was down.
    for (const old of [`${MAY}: Ann Archer`, `${MAY}: Bill Baker`, `${MAY}: Bil Baker`, MAY, `${OCTOBER}: Fay Fisher`, OCTOBER]) expect(holdBack(next, readHeldBack(old))).toEqual(next);
  });

  it("loses a link with the name in it from that day's result, in every list", () => {
    const list = readHeldBack(`${OCTOBER}: Fay Fisher`);
    const named = "https://news.example/fay-fisher-wins";
    expect([
      linkShown(list, "testshire", "mill-hill", "2026-10-16", named),
      linkShown(list, "testshire", "harbour", "2026-10-16", named),
      linkShown(list, "testshire", "mill-hill", "2026-05-07", named),
      linkShown(list, "testshire", "mill-hill", "2026-10-16", "https://testshire.example/october"),
      linkShown(list, "testshire", "mill-hill", "2026-10-16", null),
    ]).toEqual([null, named, named, "https://testshire.example/october", null]);
    expect(holdBack(row({ byElections: [{ ...row().byElections[0], resultSource: named }] }), list).byElections[0].resultSource).toBeNull();
  });
});

describe("a ward's earlier results", () => {
  const earlier = (date: string, resultSource: string | null = null): EarlierResult => ({ date, byElection: false, seats: 1, turnout: 30, turnoutWithheld: null, uncontested: false, parties: [{ party: "Labour Party", partyId: "PP53", stood: 1, elected: 1, votes: 900, topVotes: 900 }], resultSource });
  const results = [earlier("2024-05-02", "https://news.example/fay-fisher-wins"), earlier("2023-05-04"), earlier("2022-05-05")];
  const shown = (setting: string) => earlierShown(results, readHeldBack(setting), "testshire", "mill-hill");

  it("are left out by the day, and the days given, so that a gap shows as one", () => {
    expect(shown("testshire/mill-hill/2023-05-04")).toEqual({ results: [results[0], results[2]], resultsUnavailable: ["2023-05-04"] });
    for (const setting of ["testshire", "testshire/mill-hill"]) expect(shown(setting)).toEqual({ results: [], resultsUnavailable: ["2024-05-02", "2023-05-04", "2022-05-05"] });
    for (const setting of ["", "testshire/harbour/2023-05-04", "elsewhere", `${MAY}: Ann Archer`]) expect(shown(setting)).toEqual({ results, resultsUnavailable: [] });
  });

  it("lose a link with a name withheld in it", () => {
    expect(shown("testshire/mill-hill/2024-05-02: Fay Fisher").results.map((r) => r.resultSource)).toEqual([null, null, null]);
    expect(shown("testshire/mill-hill/2022-05-05: Fay Fisher")).toEqual({ results, resultsUnavailable: [] });
  });
});

describe("the list of by-elections", () => {
  const b = (council: string, ward: string, date: string, resultSource: string) => ({ council, ward, date, resultSource, before: { date: "2026-05-07", resultSource } }) as unknown as ByElection;
  const rows = [b("testshire", "mill-hill", "2026-10-16", "https://news.example/fay-fisher-wins"), b("testshire", "harbour", "2026-10-16", "https://testshire.example/harbour"), b("elsewhere", "mill-hill", "2026-10-02", "https://elsewhere.example/r"), b("testshire", "mill-hill", "2026-06-11", "https://testshire.example/june")];

  it("leaves out a result, a ward or a council taken down, and links with a name withheld in them", () => {
    const left = (setting: string) => byElectionsShown(rows, readHeldBack(setting)).map((x) => `${x.council}/${x.ward} ${x.date}`);
    expect(left("")).toEqual(["testshire/mill-hill 2026-10-16", "testshire/harbour 2026-10-16", "elsewhere/mill-hill 2026-10-02", "testshire/mill-hill 2026-06-11"]);
    expect(left(OCTOBER)).toEqual(["testshire/harbour 2026-10-16", "elsewhere/mill-hill 2026-10-02", "testshire/mill-hill 2026-06-11"]);
    expect(left("testshire/mill-hill")).toEqual(["testshire/harbour 2026-10-16", "elsewhere/mill-hill 2026-10-02"]);
    expect(left("testshire")).toEqual(["elsewhere/mill-hill 2026-10-02"]);
    const [first, second] = byElectionsShown(rows, readHeldBack(`${OCTOBER}: Fay Fisher; ${MAY}: Fay Fisher`));
    expect([first.resultSource, first.before?.resultSource, second.resultSource]).toEqual([null, null, "https://testshire.example/harbour"]);
  });

  it("gives a by-election without the earlier result it stands beside, when that is the one taken down", () => {
    expect(byElectionsShown(rows, readHeldBack(MAY)).map((x) => [x.date, x.before === null])).toEqual([["2026-10-16", true], ["2026-10-16", false], ["2026-10-02", false], ["2026-06-11", true]]);
  });

  it("says how many are left out, by polling day", () => {
    expect(byElectionsUnavailable(rows, readHeldBack("testshire"))).toEqual([{ date: "2026-10-16", byElections: 2 }, { date: "2026-06-11", byElections: 1 }]);
    expect(byElectionsUnavailable(rows, readHeldBack(OCTOBER))).toEqual([{ date: "2026-10-16", byElections: 1 }]);
    expect(byElectionsUnavailable(rows, readHeldBack(`${OCTOBER}: Fay Fisher`))).toEqual([]);
  });

  it("tells a whole council from one ward, and a ward from one day", () => {
    const list = readHeldBack(`testshire/harbour; elsewhere; ${MAY}; testshire/quay/2026-05-07: Ann Archer`);
    const held = (council: string, ward: string | null, date: string | null) => isHeldBack(list, council, ward, date);
    expect([held("testshire", null, null), held("testshire", "harbour", null), held("testshire", "harbour", "2022-05-05")]).toEqual([false, true, true]);
    expect([held("testshire", "mill-hill", null), held("testshire", "mill-hill", "2026-05-07"), held("testshire", "mill-hill", "2026-10-16"), held("testshire", "quay", "2026-05-07")]).toEqual([false, true, false, false]);
    expect([held("elsewhere", null, null), held("elsewhere", "any", "2022-05-05")]).toEqual([true, true]);
  });
});

describe("what the pipeline stores", () => {
  const w = { ward: "mill-hill", name: "Mill Hill", date: "2026-05-07", ballot: "local.testshire.mill-hill.2026-05-07", seats: 1, turnout: 38.2, electorate: 5400, spoilt: null, source: "https://testshire.example/results", candidates: stood([["Ann Archer", "Labour Party", 812, true], ["Bill Baker", "Green Party", 746]]).map((c, i) => ({ id: String(i + 1), ...c })) } satisfies WardResult;

  it("has each person's name, party, votes and whether they won, and not the source's id for them", () => {
    expect(toStore(w, "testshire", [])).toEqual({ ...w, candidates: stood([["Ann Archer", "Labour Party", 812, true], ["Bill Baker", "Green Party", 746]]) });
    expect(toStore(w, "testshire", readHeldBack(`${MAY}: Ann Archer`))).toEqual({ ...w, candidates: stood([[NAME_WITHHELD, "Labour Party", 812, true], ["Bill Baker", "Green Party", 746]]) });
  });

  it("has a name withheld taken out of what is held already, with the id beside it", () => {
    expect(namesTakenOut(w, "testshire", readHeldBack(`${MAY}: Ann Archer`))).toEqual({ ...w, candidates: [...stood([[NAME_WITHHELD, "Labour Party", 812, true]]), w.candidates[1]] });
  });

  it("keeps everything else, a result taken down included: that is for the website alone", () => {
    for (const setting of ["", "testshire", "testshire/mill-hill", MAY, `${MAY}: Cat Cooper`, `${OCTOBER}: Ann Archer`, "elsewhere/mill-hill/2026-05-07: Ann Archer"]) expect(namesTakenOut(w, "testshire", readHeldBack(setting))).toBe(w);
  });
});
