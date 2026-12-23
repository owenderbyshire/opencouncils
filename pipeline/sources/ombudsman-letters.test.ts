import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import { keptFrom, welshCouncil } from "../jobs/ombudsman-wales";
import { crossCheck, parseLetterLinks, readLetter } from "./ombudsman-letters";

const file = (name: string) => readFileSync(new URL(`../fixtures/ombudsman-letters/${name}`, import.meta.url), "utf8");
/** Real letters, as pdftotext -layout read them on 21 November 2026. */
const letter = (code: string) => JSON.parse(file(`${code}-2025-26.json`)) as { body: string; year: string; pages: string[] };
const read = (code: string) => readLetter(letter(code).pages, letter(code).body);

describe("the ombudsman's letters to Welsh councils", () => {
  it("lists one letter for each of the 22 councils, each matching one council in the register", () => {
    const links = parseLetterLinks(file("list.html")).filter((l) => l.year === "2025-26");
    const match = welshCouncil(REGISTER.filter((c) => c.current && c.nation === "Wales"));
    const ids = links.flatMap((l) => match(l.council)?.id ?? []);
    expect(ids).toHaveLength(22);
    expect(new Set(ids).size).toBe(22);
  });

  it("reads Cardiff's figures as the letter prints them", () => {
    const k = keptFrom(read("W06000015"), []);
    expect(k.marked).toBe(true);
    expect(k.interventions).toEqual({ council: { interventions: 52, closures: 304, percent: 17 }, wales: { interventions: 157, closures: 1707, percent: 9 } });
    expect(k.received).toMatchObject({ council: { complaints: 290, per1000: 0.76 }, wales: { complaints: 1704, per1000: 0.53 }, walesRates: "agree" });
    expect(k.recommendations).toEqual({ made: 164, due: 136, compliedPercent: 85 });
    expect(k.subjects?.reduce((n, s) => n + s.count, 0)).toBe(290);
  });

  it("reads a council where nothing fell due", () => {
    expect(keptFrom(read("W06000019"), [])).toMatchObject({ received: { council: { complaints: 24 } }, recommendations: { made: 0, due: 0, compliedPercent: null } });
  });

  it("leaves out a part that does not add up, or that another letter of the year contradicts", () => {
    const l = letter("W06000015");
    const wrong = l.pages.map((p) => p.replace(/(Cardiff Council\*\s+)290/, "$1291"));
    const f = readLetter(wrong, l.body);
    expect(f.received.ok).toBe(false);
    expect(keptFrom(f, []).received).toBeNull();
    const agree = crossCheck([{ year: "2025-26", figures: read("W06000015") }, { year: "2025-26", figures: read("W06000019") }]);
    expect(agree.size).toBe(0);
    expect(keptFrom(read("W06000015"), ["interventions"]).interventions).toBeNull();
  });
});
