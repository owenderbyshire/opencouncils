import { describe, expect, it } from "vitest";
import { codesByName } from "./ward-codes";

const names = { abererch: "Abererch", "bethel-ar-felinheli": "Bethel a'r Felinheli", menai: "Menai", "y-groeslon": "Y Groeslon", nefyn: "Nefyn" };
const census = {
  W05001500: { name: "Abererch" },
  W05001501: { name: "Bethel a’r Felinheli" },
  W05001503: { name: "Menai" },
  W05001504: { name: "Nefyn" },
  W05001505: { name: "Y Groeslon" },
  W05000900: { name: "Menai" },
  E05000001: { name: "Nefyn" },
};

describe("ward codes by name", () => {
  it("finds each ward in the council's own stretch of codes", () => {
    expect(codesByName(names, census, "Wales")).toEqual({ abererch: "W05001500", "bethel-ar-felinheli": "W05001501", menai: "W05001503", "y-groeslon": "W05001505", nefyn: "W05001504" });
  });
  it("leaves out a ward with no match, and never borrows one from another council", () => {
    const without = Object.fromEntries(Object.entries(census).filter(([code]) => code !== "W05001503"));
    expect(codesByName(names, without, "Wales")).toEqual({ abererch: "W05001500", "bethel-ar-felinheli": "W05001501", "y-groeslon": "W05001505", nefyn: "W05001504" });
  });
  it("gives nothing when too few names are found together", () => {
    expect(codesByName({ ...names, a: "New ward", b: "Another", c: "A third" }, census, "Wales")).toEqual({});
    expect(codesByName(names, census, "Northern Ireland")).toEqual({});
    expect(codesByName({}, census, "Wales")).toEqual({});
  });
});
