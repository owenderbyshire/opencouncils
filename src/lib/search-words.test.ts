import { describe, expect, it } from "vitest";
import { asked, leavesOut, typedForms, typedQuery, typedWords } from "./search-words";

describe("the words of a search", () => {
  it("counts a word in its plural or singular, and no other form", () => {
    // Postgres's stems join "parking" to "park" and "housing" to "house".
    expect(typedForms("parking")).toEqual(["parking", "parkings"]);
    expect(typedForms("Potholes")).toEqual(["potholes", "pothole"]);
    expect(typedForms("policy")).toEqual(["policy", "policies"]);
    expect(typedForms("libraries")).toEqual(["libraries", "library"]);
    expect(typedForms("buses")).toEqual(["buses", "bus", "buse"]);
    expect(typedForms("access")).toEqual(["access", "accesses"]);
    // Numbers, short words and words with other letters stand as they are.
    expect(typedForms("20mph")).toEqual(["20mph"]);
    expect(typedForms("tŷ")).toEqual(["tŷ"]);
  });

  it("leaves out joining words at either end, and words marked with a minus", () => {
    expect(typedWords("the cost of living in the")).toEqual(["cost", "of", "living"]);
    expect(typedWords('housing -association -"revenue account"')).toEqual(["housing"]);
    expect(typedWords('"council tax"')).toEqual(["council", "tax"]);
  });

  it("puts no word first when any of them will do, or none is left", () => {
    expect(typedWords("potholes or resurfacing")).toEqual([]);
    expect(typedWords("of the")).toEqual([]);
    expect(typedWords("% & (")).toEqual([]);
  });

  it("writes them in Postgres's syntax, whatever is typed", () => {
    expect(typedQuery(typedWords("parking permits"))).toBe("('parking' | 'parkings') & ('permits' | 'permit')");
    expect(typedQuery(typedWords("St Mary’s Road"))).toBe("('st') & ('mary' | 'maries') & ('road' | 'roads')");
    expect(typedQuery(typedWords("it's (a) 'quoted' & | ! <-> thing:*"))).toBe("('quoted' | 'quoteds') & ('thing' | 'things')");
    expect(typedQuery([])).toBe("");
  });
});

describe("a search as Postgres reads it", () => {
  it("doesn't take a dash between words for a minus", () => {
    expect(asked("Reference from Cabinet - Local Council Tax Support Scheme")).toBe("Reference from Cabinet Local Council Tax Support Scheme");
    expect(asked("parking -- permits -")).toBe("parking permits");
    expect(asked("Stoke-on-Trent self-build")).toBe("Stoke-on-Trent self-build");
  });

  it("keeps a minus that leaves a word out, unless that is the whole search", () => {
    expect(asked("housing -association")).toBe("housing -association");
    expect(asked("-housing")).toBe("");
    expect(asked('-"council tax" -base')).toBe("");
    expect(asked("%")).toBe("");
    expect(leavesOut("housing -association")).toBe(true);
    expect(leavesOut("Stoke-on-Trent")).toBe(false);
  });
});
