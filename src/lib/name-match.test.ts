import { describe, expect, it } from "vitest";
import { fitsName } from "./name-match";

describe("finding a council by typing", () => {
  it("takes the start of any word, in any case", () => {
    expect(fitsName("Newcastle upon Tyne", "tyne")).toBe(true);
    expect(fitsName("Newcastle upon Tyne", "New Ty")).toBe(true);
    expect(fitsName("Oldham", "ham")).toBe(false);
  });
  it("takes a council's full title", () => {
    expect(fitsName("Bristol", "Bristol City Council")).toBe(true);
    expect(fitsName("Windsor and Maidenhead", "Royal Borough of Windsor & Maidenhead")).toBe(true);
    expect(fitsName("County Durham", "county d")).toBe(true);
  });
  it("doesn't mind hyphens, accents or apostrophes", () => {
    expect(fitsName("Stockton-on-Tees", "stockton on tees")).toBe(true);
    expect(fitsName("King's Lynn and West Norfolk", "kings lynn")).toBe(true);
    expect(fitsName("Ynys Môn", "ynys mon")).toBe(true);
  });
  it("shows every council until something is typed", () => {
    expect(fitsName("Oldham", " ")).toBe(true);
    expect(fitsName("Oldham", "council")).toBe(false);
  });
});
