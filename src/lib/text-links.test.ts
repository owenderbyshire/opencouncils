import { describe, expect, it } from "vitest";
import { linkParts } from "./text-links";

const links = (text: string) => linkParts(text).flatMap((p) => (p.href ? [p.href] : []));

describe("linkParts", () => {
  it("makes each address a link and keeps every word as published", () => {
    const text = "The strategy is at https://www.example.gov.uk/strategy-2026. The figures are at www.example.gov.uk/figures, updated each month.";
    expect(linkParts(text)).toEqual([
      { text: "The strategy is at " },
      { text: "https://www.example.gov.uk/strategy-2026", href: "https://www.example.gov.uk/strategy-2026" },
      { text: ". The figures are at " },
      { text: "www.example.gov.uk/figures", href: "https://www.example.gov.uk/figures" },
      { text: ", updated each month." },
    ]);
    expect(linkParts(text).map((p) => p.text).join("")).toBe(text);
  });

  it("leaves a text with no address whole", () => {
    expect(linkParts("The report was noted.")).toEqual([{ text: "The report was noted." }]);
    expect(linkParts("")).toEqual([]);
  });

  it("leaves out the bracket or quotation mark round an address, and keeps one the address opened", () => {
    expect(links("The plan is on the council's site (https://www.example.org/petitions/1).")).toEqual(["https://www.example.org/petitions/1"]);
    expect(links("The guide [https://www.example.org/guide], and “https://www.example.org/form”")).toEqual([
      "https://www.example.org/guide",
      "https://www.example.org/form",
    ]);
    expect(links("See https://www.example.org/wiki/Harbour_(ship).")).toEqual(["https://www.example.org/wiki/Harbour_(ship)"]);
  });

  it("reads two addresses that run together as two", () => {
    expect(links("https://www.example.org/a;https://www.example.org/b")).toEqual(["https://www.example.org/a", "https://www.example.org/b"]);
  });

  it("leaves what isn't an address, or hides where it leads, as plain text", () => {
    expect(links("Write to www. or http:// for help, or to help@example.org.")).toEqual([]);
    expect(links("https://www.example.gov.uk@example.org/form")).toEqual([]);
    expect(links("https://localhost/form")).toEqual([]);
  });
});
