import { describe, expect, it } from "vitest";
import { isExecutiveMaker, partsOnPage, withoutAddress } from "./forward-plan";

describe("the lead member's name and post", () => {
  it.each([
    ["Councillor A. N. Other, Cabinet Member for Housing a.other@example.gov.uk", "Councillor A. N. Other, Cabinet Member for Housing"],
    ["Cllr One, Leader one@example.gov.uk, Cllr Two, Schools and Libraries cllr.two@example.gov.uk", "Cllr One, Leader, Cllr Two, Schools and Libraries"],
    ["Leader of the Council (Email: leader@example.gov.uk)", "Leader of the Council"],
    ["Cabinet Member for Finance and Strategic Planning", "Cabinet Member for Finance and Strategic Planning"],
    ["someone@example.gov.uk", ""],
  ])("keeps no email address: %s", (stored, shown) => expect(withoutAddress(stored)).toBe(shown));
});

/* Decision makers as Swansea, Carmarthenshire, Conwy and Gwynedd publish them. */
describe("whether a decision is the Cabinet's", () => {
  it.each([
    "Cabinet",
    "The Cabinet",
    "Executive",
    "Executive Board",
    "Council, Economy and Place Overview and Scrutiny Committee, Cabinet",
    "Finance and Resources Overview and Scrutiny Committee, Cabinet, Council",
    "Cabinet, Social Care and Health Overview and Scrutiny Committee",
    "Cabinet Member for Education",
    "Individual Cabinet Member Decisions",
    "Cabinet Member - Leader",
    "Leader",
    "Deputy Leader",
    "Portfolio Holder for Finance",
  ])("%s", (makers) => expect(isExecutiveMaker(makers)).toBe(true));

  it.each([
    "Council",
    "Governance and Audit Committee",
    "Education and Skills Overview and Scrutiny Committee",
    "Members' Brief",
    "Welsh Language Cabinet Sub Committee",
    "Cabinet Trust Committee",
    "Joint Meeting of the Education and Skills and Social Care and Health Overview and Scrutiny Committee",
    "Shadow Cabinet Member for Finance",
    "Democratic Services Committee",
    "",
  ])("not the Cabinet's: %s", (makers) => expect(isExecutiveMaker(makers)).toBe(false));

  it("copes with nothing", () => {
    expect(isExecutiveMaker(null)).toBe(false);
    expect(isExecutiveMaker(undefined)).toBe(false);
  });
});

describe("a page of a list in parts", () => {
  const parts = [
    { key: "soon", rows: [1, 2, 3] },
    { key: "later", rows: [] as number[] },
    { key: "undated", rows: [4, 5, 6, 7] },
  ];

  it("gives each part's own rows, and how many it has in all", () => {
    expect(partsOnPage(parts, 1, 5)).toEqual([
      { key: "soon", total: 3, rows: [1, 2, 3] },
      { key: "undated", total: 4, rows: [4, 5] },
    ]);
    expect(partsOnPage(parts, 2, 5)).toEqual([{ key: "undated", total: 4, rows: [6, 7] }]);
  });

  it("holds every row once, whatever the size of a page", () => {
    for (const size of [1, 2, 3, 4, 7, 30]) {
      const pages = Array.from({ length: Math.ceil(7 / size) }, (_, i) => partsOnPage(parts, i + 1, size));
      expect(pages.flat().flatMap((p) => p.rows)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it("is empty past the end", () => expect(partsOnPage(parts, 9, 5)).toEqual([]));
});
