import { describe, expect, it } from "vitest";
import { COUNCILS, inText } from "./councils";

describe("a council's name in a sentence", () => {
  it("takes \"the\" where it begins with what the council is", () => {
    // Barnet's page said "The 63 councillors of London Borough of Barnet" until 25 December 2026.
    expect(inText("London Borough of Barnet")).toBe("the London Borough of Barnet");
    expect(inText("Royal Borough of Kensington and Chelsea")).toBe("the Royal Borough of Kensington and Chelsea");
    expect(inText("City of Edinburgh Council")).toBe("the City of Edinburgh Council");
    expect(inText("Borough Council of King's Lynn and West Norfolk")).toBe("the Borough Council of King's Lynn and West Norfolk");
    expect(inText("Council of the Isles of Scilly")).toBe("the Council of the Isles of Scilly");
    expect(inText("The Highland Council")).toBe("the Highland Council");
  });

  it("stands alone where it begins with a place", () => {
    for (const name of ["Kent County Council", "Isle of Wight Council", "Vale of White Horse District Council", "Comhairle nan Eilean Siar"]) expect(inText(name)).toBe(name);
  });

  it("is settled for every council: any new kind of name shows up here", () => {
    const odd = COUNCILS.map((c) => inText(c.nameEn)).filter((n) => !/^the /.test(n) && !/ Council$/.test(n));
    expect(odd).toEqual(["Comhairle nan Eilean Siar"]);
  });
});
