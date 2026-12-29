import { describe, expect, it, vi } from "vitest";
import { councilMessages } from "@/i18n/messages/council";
import { COUNCILS, inAreas, inText } from "./councils";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

describe("the areas that elect a council's councillors", () => {
  const t = councilMessages.en;
  it("are divisions in a county, whose districts have wards of their own", () => {
    expect(inAreas("kent", t.ward.title).replace("{ward}", "Sample Ward Hill")).toBe("Sample Ward Hill division");
    expect(inAreas("kent", t.overview.facts)).toBe("{councillors} councillors represent {wards} divisions.");
    expect(inAreas("kent", t.councillors.lede)).toBe("The {count} councillors of {name}, by division: the area each was elected to represent.");
    expect(inAreas("kent", t.councillors.byWard)).toBe("By division");
    expect(inAreas("kent", t.councillor.wardLabel)).toBe("Division");
    expect(inAreas("kent", t.ward.empty)).toContain("for this division");
  });
  it("are wards everywhere else", () => {
    for (const id of ["dover", "manchester", "cardiff", "highland", "camden", "wiltshire"]) expect(inAreas(id, t.ward.title), id).toBe("{ward} ward");
  });
});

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
    expect(odd).toEqual(["Comhairle nan Eilean Siar", "Cyngor Gwynedd"]);
  });
});
