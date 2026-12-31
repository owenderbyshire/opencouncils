import { describe, expect, it } from "vitest";
import { hasName, isWholeName, namePattern, typedName } from "./typed-name";

const fits = (typed: string, name: string, council = "Bolton") => hasName(typedName(typed), name, council);

describe("a councillor's or a ward's name typed by a reader", () => {
  it("is the same with or without accents, apostrophes, capitals and titles, in either order", () => {
    for (const typed of ["Siân O'Sample", "sian osample", "SIAN O’SAMPLE", "Cllr Sian O Sample", "O'Sample, Siân", "Councillor O'Sample", "sample"])
      expect(fits(typed, "Siân O'Sample"), typed).toBe(true);
    expect(fits("Pen y Sampl", "Pen-y-Sampl")).toBe(true);
    for (const typed of ["Mayor Ann Example", "the Mayor, Ann Example", "Cllr Prof. Example", "Professor Dame Ann Example"]) expect(fits(typed, "Ann Example"), typed).toBe(true);
    expect(typedName("Mayor")).toEqual(["mayor"]); // some people are called that
    expect(typedName("Ann Mayor")).toEqual(["ann", "mayor"]);
  });

  it("needs every word typed, whole", () => {
    expect(fits("ann sample", "Ann Example")).toBe(false);
    expect(fits("exam", "Ann Example")).toBe(false); // one word can also be a subject: "green" isn't Greenwood
    expect(fits("ann exam", "Ann Example")).toBe(false); // nor is Ann Smith Ann Smithson
    expect(fits("an example", "Ann Example")).toBe(false);
    expect(fits("a example", "Ann Example")).toBe(true); // an initial
  });

  it("can say which council is meant", () => {
    expect(fits("ann example bolton", "Ann Example")).toBe(true);
    expect(fits("ann example leeds", "Ann Example")).toBe(false);
    expect(fits("bolton", "Ann Example")).toBe(false); // the council's name alone names no councillor
    expect(fits("ann bolton council", "Ann Example")).toBe(true);
    expect(fits("council house", "Example House")).toBe(false);
  });

  it("is nothing for a letter, small words, a word left out, or a sentence", () => {
    for (const typed of ["", "a", "the", "ward", "\"", "-example", "councillor", "council", "the library in our town is due to close in march"]) expect(typedName(typed), typed).toEqual([]);
    expect(typedName("example -leeds")).toEqual(["example"]);
  });

  it("knows a name that is exactly what was typed", () => {
    expect(isWholeName(typedName("example"), "Example")).toBe(true);
    expect(isWholeName(typedName("example"), "Example Park")).toBe(false);
    expect(isWholeName(typedName("park example"), "Example & Park")).toBe(true);
    expect(isWholeName(typedName("ann example"), "Dr Ann Example MBE")).toBe(true);
    expect(isWholeName(typedName("ann example"), "Professor Ann Example")).toBe(true);
  });

  it("asks Postgres for names with any of the words, and never for part of a word", () => {
    // Written so that JavaScript reads it too, but for the name Postgres gives to letters and digits.
    const found = (typed: string, name: string) => new RegExp(namePattern(typedName(typed)).replaceAll("[^[:alnum:]]", "[^\\p{L}\\p{N}]"), "u").test(name);
    for (const [typed, name] of [["sian", "Siân Sample"], ["elodie", "Élodie Example"], ["osample", "Ann O'Sample"], ["o sample", "Ann O'Sample"], ["b example", "Ben Example"], ["sample leeds", "Councillor Sample"]])
      expect(found(typed, name), `${typed}: ${name}`).toBe(true);
    for (const [typed, name] of [["exam", "Ann Example"], ["ample", "Ann Sample"], ["ann exam", "Ben Example"], ["ann b", "Ben Example"]]) expect(found(typed, name), `${typed}: ${name}`).toBe(false);
  });
});
