import { describe, expect, it } from "vitest";
import { ELECTORAL_AREAS } from "@data/curated/electoral-areas";
import { WARD_SPELLINGS } from "@data/curated/ward-spellings";
import { LIVE_COUNCILS } from "./councils";
import { registerEntry } from "./register";
import { officialLetters, wardLetters, wardNamed } from "./ward-names";

const wards = (...names: string[]) => names.map((nameEn) => ({ nameEn }));
const found = (council: string, official: string, ...own: string[]) => wardNamed(council, official, wards(...own))?.nameEn ?? null;

describe("a council's name for a ward", () => {
  it.each([
    ["St Andrew's", "St. Andrews"],
    ["Pen-y-graig", "Penygraig"],
    ["Llangefni a’r Cylch", "Llangefni a'r Cylch"],
    ["Penrhyn-coch", "Penrhyn Coch"],
    ["Charlemont & Grove Vale", "Charlemont with Grove Vale"],
    ["Kilgetty and Begelly", "Kilgetty/Begelly"],
    ["Almond", "Ward 1 - Almond"],
    ["Bonnyrigg", "2 Bonnyrigg"],
    ["Ossett", "Ossett - Ward 11"],
    ["Watling", "Watling (33)"],
    ["Aylsham", "Aylsham (BDC)"],
    ["Central", "(Central Ward)"],
    ["Penenden Heath", "Penenden Heath Ward"],
    ["Manor", "Manor Ward, Lancing"],
    ["Lansdown & Park", "Cheltenham: Lansdown and Park"],
    ["Baird & Ore", "Hastings - Baird and Ore"],
    ["Ward End", "Ward End"],
    ["Wardle", "Wardle"],
  ])("%s is %s", (official, own) => {
    expect(found("testshire", official, "Elsewhere", own)).toBe(own);
  });

  it("goes before what follows a place, which can be another ward's name", () => {
    expect(found("testshire", "Sutton North West", "Sutton - North West", "Newton - Sutton North West")).toBe("Sutton - North West");
  });

  it("is never matched by likeness, or where two wards fit", () => {
    expect(found("testshire", "Collin Glen", "Collin")).toBeNull();
    expect(found("testshire", "Ashby West", "Ashby East")).toBeNull();
    expect(found("testshire", "St John", "St Johns")).toBeNull();
    expect(found("testshire", "Abbey", "Newtown: Abbey", "Oldtown: Abbey")).toBeNull();
    expect(found("testshire", "", "Abbey")).toBeNull();
  });

  it("can be put right by hand, for that council alone", () => {
    expect(found("cardiff", "Radyr", "Radyr and Morganstown")).toBe("Radyr and Morganstown");
    expect(officialLetters("cardiff", "Radyr and Morganstown")).toBe("radyr");
    expect(found("aberdeen-city", "George St/Harbour", "Torry/ Ferryhill", "George Street/ Harbour")).toBe("George Street/ Harbour");
    expect(found("testshire", "Radyr", "Radyr and Morganstown")).toBeNull();
  });
});

describe("a ward in Northern Ireland", () => {
  const own = Object.keys(ELECTORAL_AREAS.belfast);
  it("is looked up by the electoral area it is in, never by its own name", () => {
    expect(found("belfast", "Collin Glen", ...own)).toBe("Black Mountain");
    expect(found("belfast", "Shaw’s Road", ...own)).toBe("Black Mountain");
    expect(found("belfast", "Central", ...own)).toBe("Botanic");
    expect(found("belfast", "Castle", ...own)).toBeNull();
  });
  it("is in one area only", () => {
    for (const areas of Object.values(ELECTORAL_AREAS)) {
      const all = Object.values(areas).flat().map(wardLetters);
      expect(new Set(all).size).toBe(all.length);
    }
    expect(Object.values(ELECTORAL_AREAS.belfast).flat()).toHaveLength(60);
  });
  it("has its area listed for every council whose councillors we read", () => {
    const read = LIVE_COUNCILS.filter((c) => registerEntry(c.id)?.nation === "Northern Ireland").map((c) => c.id);
    expect(Object.keys(ELECTORAL_AREAS).sort()).toEqual(read.sort());
  });
});

it("a spelling put right by hand is for a council in the register, and no rule would find it", () => {
  for (const [council, names] of Object.entries(WARD_SPELLINGS)) {
    expect(registerEntry(council), council).toBeTruthy();
    for (const [official, own] of Object.entries(names)) expect(found("testshire", official, own), `${council}: ${official}`).toBeNull();
  }
});
