import { describe, expect, it } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import { COMMUNITY_ORDERS, NEXT_MAPS, SPELT_TWICE, WARDS_OF_2021 } from "../../data/curated/next-wards";
import { councilResults } from "../../pipeline/jobs/ward-results";
import { wardKey } from "../../pipeline/lib/ward-codes";
import inUse from "../../pipeline/fixtures/next-wards/wards-in-use.json";
import type { WardResult } from "../../pipeline/sources/dc-results";
import type { DivisionSet } from "../../pipeline/sources/every-election";
import { codesKept, joinedWards, nameToday, nextFacts, nextId, nextMap, underNextNames } from "./next-wards";

const councils = inUse.councils as Record<string, Record<string, string>>;
const START = "2027-05-06";
const facts = (council: string, ward: string) => nextFacts(council, ward, START, null, councils[council]);

describe("the list of wards to come", () => {
  // The councillors and wards that each order gives in all.
  it.each([["caerphilly", 30, 68], ["carmarthenshire", 47, 74], ["vale-of-glamorgan", 26, 59]])("has every ward of %s, with the order's number of councillors", (council, wards, councillors) => {
    const all = Object.values(NEXT_MAPS[council].wards);
    expect([all.length, all.reduce((n, w) => n + w.councillors, 0)]).toEqual([wards, councillors]);
  });

  it("takes each ward from one in use now, by its official name, and none from two places", () => {
    const left: string[] = [];
    for (const [council, map] of Object.entries(NEXT_MAPS)) {
      const now = new Map(Object.values(councils[council]).map((name) => [wardKey(name), name]));
      const used = Object.entries(map.wards).flatMap(([id, w]) => (w.was === null ? [] : [w.was ?? now.get(wardKey(id)) ?? `${council}/${id} is on no list`].flat()));
      expect(used.filter((name) => ![...now.values()].includes(name))).toEqual([]);
      expect(new Set(used).size).toBe(used.length);
      left.push(...[...now.values()].filter((name) => !used.includes(name)));
    }
    // Most of it goes into a new ward with a part of another.
    expect(left).toEqual(["Plymouth"]);
  });

  it("gives no ward an id that another ward of the council has had until now", () => {
    for (const [council, map] of Object.entries(NEXT_MAPS)) {
      const before = Object.keys(map.wards).filter((id) => nextId(council, id) !== id);
      expect(before).toEqual([]);
    }
  });

  it("says how many voters move only where that is a part of the ward", () => {
    for (const map of Object.values(NEXT_MAPS)) for (const w of Object.values(map.wards)) if (Array.isArray(w.moves)) expect(w.moves[0] > 0 && w.moves[0] < w.moves[1]).toBe(true);
  });
});

describe("a ward that an order gives another name", () => {
  it("goes by its next id from now on, and any other ward by its own", () => {
    expect(["st-cattwg", "sant-catwg", "nelson", "risca-east"].map((w) => nextId("caerphilly", w))).toEqual(["sant-catwg", "sant-catwg", "nelson", "risca-east"]);
    expect([nextId("carmarthenshire", "st-clears-and-llansteffan"), nextId("vale-of-glamorgan", "rhoose"), nextId("rhondda-cynon-taf", "tafs-well"), nextId("cardiff", "st-cattwg")]).toEqual(["llansteffan-sancler", "y-rhws", "taffs-well", "st-cattwg"]);
    expect(Object.keys(SPELT_TWICE["rhondda-cynon-taf"])).toEqual(["tafs-well"]);
  });

  it("is the same ward where its name is only written with & instead of and", () => {
    const english = Object.entries(SPELT_TWICE).filter(([council]) => council !== "rhondda-cynon-taf");
    const pairs = english.flatMap(([, ids]) => Object.entries(ids));
    expect(pairs.length).toBe(13);
    // The two ids differ by that word alone.
    for (const [until, next] of pairs) expect(until.replace("-and-", "-")).toBe(next);
    const w = { ward: "hesket-and-lazonby", name: "Hesket and Lazonby", date: "2022-05-05" } as unknown as WardResult;
    const out = underNextNames("westmorland-and-furness", new Map([[w.ward, [w]]]), { "hesket-lazonby": "Hesket & Lazonby" });
    expect([...out]).toEqual([["hesket-lazonby", [{ ...w, ward: "hesket-lazonby", name: "Hesket & Lazonby" }]]]);
    // Its council's order isn't held, so what the new map does to it isn't known.
    expect(nextFacts("westmorland-and-furness", "hesket-lazonby", START, { date: "2022-05-05", seats: 2 })).toEqual({ seatsNext: null, areaNext: null, formerWards: [] });
  });

  it("keeps the last result it had under the old one", () => {
    const w = (ward: string, name: string, date = "2022-05-05") => ({ ward, name, date, seats: 1, ballot: `local.x.${ward}.${date}`, candidates: [] }) as unknown as WardResult;
    const held = new Map([["betws", [w("betws", "Betws")]], ["saron", [w("saron", "Saron")]], ["hendy", [w("hendy", "Hendy")]], ["tycroes", [w("tycroes", "Tycroes")]]]);
    const set: DivisionSet = { start: START, end: null, title: "x", legislation: null, codes: {}, names: { "y-betws": "Y Betws", saron: "Saron", "ty-croes-yr-hendy": "Tŷ-croes Yr Hendy" } };
    const c = councilResults(`local.carmarthenshire.${START}`, ["saron", "ty-croes-yr-hendy", "y-betws"], underNextNames("carmarthenshire", held, set.names), "t", set);
    expect(c.wards.map((r) => [r.ward, r.name, r.ballot])).toEqual([["saron", "Saron", "local.x.saron.2022-05-05"], ["y-betws", "Y Betws", "local.x.betws.2022-05-05"]]);
    // Two wards joined are another ward, so it has no last result.
    expect(c.newWards).toEqual(["ty-croes-yr-hendy"]);
    // What was read stays as it was.
    expect(held.get("betws")![0].ward).toBe("betws");
  });

  it("has its results of both names together, newest first, once it has voted again", () => {
    const w = (ward: string, date: string) => ({ ward, name: ward, date }) as unknown as WardResult;
    const all = underNextNames("carmarthenshire", new Map([["betws", [w("betws", "2022-05-05")]], ["y-betws", [w("y-betws", START)]]]));
    expect([...all].map(([ward, list]) => [ward, list.map((r) => `${r.ward} ${r.date}`)])).toEqual([["y-betws", [`y-betws ${START}`, "y-betws 2022-05-05"]]]);
  });

  it("goes by its old name on the council's own list until the map begins", () => {
    const row = { name: "Y Betws", ...facts("carmarthenshire", "y-betws") };
    expect([nameToday(row, START, "2026-12-28"), nameToday(row, START, START), nameToday(row, null, "2026-12-28")]).toEqual(["Betws", "Y Betws", "Y Betws"]);
    expect(nameToday({ name: "Risca", ...facts("caerphilly", "risca") }, START, "2026-12-28")).toBe("Risca");
  });
});

describe("what the order says of a ward", () => {
  it("gives its councillors, what happens to its area, and the ward or wards it was", () => {
    expect(facts("carmarthenshire", "y-betws")).toEqual({ seatsNext: 1, areaNext: "same", formerWards: [{ ward: "betws", name: "Betws", gss: "W05001179" }] });
    // 71 of 5,469 voters change ward.
    expect(facts("caerphilly", "sant-catwg")).toEqual({ seatsNext: 3, areaNext: "nearly", formerWards: [{ ward: "st-cattwg", name: "St Cattwg", gss: "W05001673" }] });
    // 278 of 1,937.
    expect(facts("caerphilly", "maesycwmwr").areaNext).toBe("changed");
    expect(facts("caerphilly", "aber-valley")).toEqual({ seatsNext: 3, areaNext: "same", formerWards: [] });
    expect(facts("vale-of-glamorgan", "cowbridge")).toEqual({ seatsNext: 2, areaNext: "changed", formerWards: [] });
    expect(facts("vale-of-glamorgan", "pen-llin")).toEqual({ seatsNext: 1, areaNext: "changed", formerWards: [] });
    const risca = facts("caerphilly", "risca");
    expect([risca.areaNext, risca.formerWards.map((w) => w.name)]).toEqual(["changed", ["Risca East", "Risca West"]]);
  });

  const unknown = { seatsNext: null, areaNext: null, formerWards: [] };
  const last = { date: "2022-05-05", seats: 2 };

  it("is not known for a council whose order isn't held, or one that votes on another map", () => {
    expect(nextFacts("wiltshire", "calne-central", START, last)).toEqual(unknown);
    expect(nextFacts("conwy", "tudno", START, last)).toEqual({ ...unknown, seatsNext: 2 });
    expect(nextFacts("caerphilly", "sant-catwg", "2022-05-05", null)).toEqual(unknown);
    expect(nextFacts("caerphilly", "sant-catwg", null, null)).toEqual(unknown);
  });

  it("is the same area where the council votes on the map it last voted on", () => {
    expect(nextFacts("wiltshire", "calne-central", "2021-05-06", { date: "2025-05-01", seats: 1 })).toEqual({ ...unknown, areaNext: "same" });
    expect(nextFacts("cardiff", "canton", "2022-05-05", last)).toEqual({ ...unknown, seatsNext: 2, areaNext: "same" });
    expect(nextFacts("cardiff", "canton", null, last).areaNext).toBeNull();
  });

  it("gives every other Welsh ward as many councillors as in 2022, but for the two that an order changes", () => {
    expect(nextFacts("ceredigion", "aberystwyth-penparcau", START, last).seatsNext).toBe(2);
    expect(nextFacts("ceredigion", "aberystwyth-morfa-a-glais", START, last).seatsNext).toBe(3);
    expect(["llanwern", "rogerstone-east"].map((ward) => nextFacts("newport", ward, START, { date: "2022-05-05", seats: 1 }).seatsNext)).toEqual([2, 1]);
    // No result held, or one from the election that these numbers are for: the next orders aren't known.
    expect(nextFacts("rhondda-cynon-taf", "taffs-well", START, null).seatsNext).toBeNull();
    expect(nextFacts("ceredigion", "aberystwyth-morfa-a-glais", START, { date: START, seats: 3 }).seatsNext).toBeNull();
    // Every Welsh council is on one of the two lists, and none on both.
    const welsh = REGISTER.filter((c) => c.nation === "Wales").map((c) => c.id);
    expect([...Object.keys(NEXT_MAPS), ...Object.keys(WARDS_OF_2021.councils)].sort()).toEqual(welsh.sort());
  });
});

describe("a council that keeps its wards, where an order on communities moves some of their edges", () => {
  const last = { date: "2022-05-05", seats: 1 };
  const area = (council: string, ward: string, start: string | null = START) => nextFacts(council, ward, start, last).areaNext;
  /** The id a ward has in the list, or any other id where the list leaves it out. */
  const listed = (council: string, name: string) => Object.keys(COMMUNITY_ORDERS[council].moves).find((id) => wardKey(id) === wardKey(name)) ?? wardKey(name);

  it("is listed with wards that it has, and a part of each one's voters", () => {
    for (const [council, { moves }] of Object.entries(COMMUNITY_ORDERS)) {
      const now = new Set(Object.values(councils[council]).map(wardKey));
      expect(Object.keys(moves).filter((id) => !now.has(wardKey(id)))).toEqual([]);
      for (const m of Object.values(moves)) if (m) expect(m[0] > 0 && m[0] < m[1]).toBe(true);
      // Its wards elect as many councillors as they did, so it is on the other list too.
      expect(WARDS_OF_2021.councils).toHaveProperty(council);
    }
  });

  it.each([["ceredigion", 3, 26, 4, 1], ["pembrokeshire", 29, 25, 2, 3], ["rhondda-cynon-taf", 41, 1, 4, 0], ["swansea", 7, 23, 2, 0]])(
    "says of each of %s's wards whether it keeps its area",
    (council, same, nearly, changed, open) => {
      const areas = Object.values(councils[council]).map((name) => area(council, listed(council, name)));
      expect(["same", "nearly", "changed", null].map((a) => areas.filter((x) => x === a).length)).toEqual([same, nearly, changed, open]);
    },
  );

  it("goes by the voters who change ward, and leaves a ward open where the report does", () => {
    // Nobody, 24 of 1,354, 40 of 1,799, and a count that can't be read.
    expect([area("swansea", "castle"), area("pembrokeshire", "solva"), area("ceredigion", "teifi"), area("pembrokeshire", "boncath-and-clydau")]).toEqual(["same", "nearly", "changed", null]);
    expect(area("rhondda-cynon-taf", "taffs-well")).toBe("same");
    // The order says nothing of another map.
    expect([area("swansea", "castle", null), area("swansea", "castle", "2031-05-01")]).toEqual([null, null]);
  });
});

describe("census figures on the next map", () => {
  const kept = (council: string) => codesKept(nextMap(council, START)!, councils[council]);
  it("are those of the ward it is now, where at least 49 in 50 of its voters stay", () => {
    expect(["caerphilly", "carmarthenshire", "vale-of-glamorgan"].map((c) => Object.keys(kept(c)).length)).toEqual([23, 43, 6]);
    expect(kept("caerphilly")).toMatchObject({ "sant-catwg": "W05001673", "aber-valley": "W05001648" });
    expect(Object.keys(kept("vale-of-glamorgan")).sort()).toEqual(["cornerswell", "st-athan", "st-augustines", "st-brides-major", "stanwell", "y-rhws"]);
    // 82 of Gibbonsdown's 3,968 voters move, just over 1 in 50.
    for (const ward of ["risca", "hengoed", "gilfach"]) expect(kept("caerphilly")).not.toHaveProperty(ward);
    expect(kept("vale-of-glamorgan")).not.toHaveProperty("gibbonsdown");
  });

  it("are added up from every one of the wards joined, or not given", () => {
    const joined = joinedWards((c) => councils[c]);
    expect(joined.map((j) => [j.ward, j.codes.length])).toEqual([
      ["caerphilly/risca", 2],
      ["carmarthenshire/aberbythych-gors-las", 2],
      ["carmarthenshire/bynea-llwynhendy", 2],
      ["carmarthenshire/llandybie-pen-y-groes", 2],
      ["carmarthenshire/ty-croes-yr-hendy", 2],
    ]);
    expect(joined[0].codes.map((c) => councils.caerphilly[c])).toEqual(["Risca East", "Risca West"]);
    expect(joinedWards((c): Record<string, string> => (c === "caerphilly" ? { W05001671: "Risca East" } : {}))).toEqual([]);
  });
});
