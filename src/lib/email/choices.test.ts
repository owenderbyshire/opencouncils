import { describe, expect, it } from "vitest";
import { addTo, readChoices, tooShort, webAddress } from "./choices";

const known = { council: (id: string) => id !== "atlantis", topic: (t: string) => t === "housing" };
function form(fields: Record<string, string | string[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x);
  return readChoices(f, known);
}

describe("the choices in a form", () => {
  it("are tidied, with no repeats and nothing the site doesn't know", () => {
    const { choices, wrong } = form({ council: ["oldham", "oldham", "atlantis"], topic: ["housing", "ufos"], keywords: " School   closure\nschool closure, 20mph;\n\n", instant: "on" });
    expect(choices).toEqual({ councils: ["oldham"], topics: ["housing"], keywords: ["School closure", "20mph"], instant: true });
    expect(wrong).toBeNull();
  });
  it("need one thing at least, and say when there are too many", () => {
    expect(form({}).wrong).toBe("nothing chosen");
    expect(form({ council: "atlantis", instant: "on" }).wrong).toBe("nothing chosen");
    const many = (n: number, of: string) => Array.from({ length: n }, (_, i) => `${of} number ${i}`);
    expect(form({ council: many(51, "council") }).wrong).toBe("too many councils");
    expect(form({ keywords: many(11, "word").join("\n") }).wrong).toBe("too many words");
    expect(form({ council: many(50, "council"), keywords: many(10, "word").join("\n") }).wrong).toBeNull();
  });
});

describe("a word to watch for", () => {
  it("can be a phrase, a road, a year or initials in capitals", () => {
    for (const w of ["damp", "by-election", "20mph", "M4", "A48(M)", "2027", "AI", "SEND"]) expect(tooShort(w), w).toBe(false);
  });
  it("can't be so short that it finds nearly everything", () => {
    for (const w of ["ai", "of", "a", "7", "-", "Ai"]) expect(tooShort(w), w).toBe(true);
  });
  it("can't be a web address", () => {
    for (const w of ["https://example.test/x", "www.example.test", "example.test/win"]) expect(webAddress(w), w).toBe(true);
    for (const w of ["gov.uk", "St. Mary's Road", "A1/A2 junction"]) expect(webAddress(w), w).toBe(false);
    expect(form({ keywords: "damp\nhttps://example.test/x" }).wrong).toBe("a word we can't watch for");
  });
});

describe("adding to what someone follows", () => {
  it("keeps everything held and stops at the limit", () => {
    expect(addTo(["a", "b"], ["b", "c", "d"], 3)).toEqual(["a", "b", "c"]);
    expect(addTo(["a", "b", "c"], ["d"], 2)).toEqual(["a", "b", "c"]);
    expect(addTo(["a"], null, 3)).toEqual(["a"]);
  });
});
