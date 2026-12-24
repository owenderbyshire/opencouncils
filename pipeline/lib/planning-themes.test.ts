import { describe, expect, it } from "vitest";
import { planningTheme } from "./planning-themes";

const sorted = (theme: string, descriptions: string[]) => {
  for (const d of descriptions) expect([d, planningTheme(d)]).toEqual([d, theme]);
};

// Worded as councils word them, December 2026, with names and numbers changed.
describe("what an application is for", () => {
  it("names the main kinds from the description", () => {
    expect(planningTheme("Single storey rear extension with roof lantern")).toBe("extension");
    expect(planningTheme("Proposed loft conversion with two side roof lights")).toBe("loft");
    expect(planningTheme("Certificate of lawful development for a proposed rear extension")).toBe("certificate");
    expect(planningTheme("Discharge of conditions 4 and 5")).toBe("conditions");
    expect(planningTheme("Removal of condition 2 of planning permission 24/1/2 (change of use to a 6 bed HMO)")).toBe("amendment");
    expect(planningTheme("Application under section 42 to develop land without compliance with conditions 1a and 1b to create 2 no. dwelling houses")).toBe("amendment");
    expect(planningTheme("T1 Oak - crown reduce by 2m", "OTH/2026/1", "Trees")).toBe("trees");
    expect(planningTheme("Installation of air source heat pump")).toBe("energy");
  });
  it("puts a change of use or a conversion before what is built to go with it", () => {
    sorted("change-of-use", [
      "Change of use from church to shop including alterations and erection of extension",
      "Erection of 2 storey rear extension and first floor conversion into self contained flat.",
      "Partial change of use of the rear ground floor from commercial to residential, second-floor rear extension with dormer",
      "Conversion of office to 3 flats",
      "Conversion of dwelling into two flats with external staircase",
      "Use of residential flat for short-term letting for a period not exceeding 90 days in total in any calendar year.",
      "Agricultural barn conversion to residential accommodation.",
      "Conversion of existing warehouse into a single dwelling",
      "Conversion of a barn to a single dwelling, with associated parking and landscaping",
      "Change of use of outbuilding to independent dwelling",
      "Amalgamation of 2 no. flats",
      "Splitting a house into two flats",
      "Change  of use\nfrom garage to commercial unit",
      "Conversion of redundant agricultural barn to a single family dwelling.",
      "Conversion of outbuilding for use as a hair salon (retrospective).",
    ]);
    sorted("shared-house", ["Change of use from a dwelling (C3) to a 6 person House in Multiple Occupation", "Rear dormer and change of use to a 7 bed HMO", "Use of property as a house in multiple occupation (use class C4)."]);
  });
  it("leaves a loft, a garage or a garden building being converted as work on a home", () => {
    sorted("loft", ["Loft conversion with dormer to rear of dwelling house", "Conversion of the loft to form two bedrooms", "Attic conversion with dormer", "Rear dormer roof extension to house"]);
    sorted("outbuilding", ["Conversion of garage to habitable space, elevational alterations", "Garage conversion to granny annexe.", "Use of garage as habitable space and associated external alterations.", "Partial conversion of existing integral garage to habitable accommodation."]);
  });
  it("tells new homes from what is built beside one", () => {
    sorted("new-homes", [
      "Erection of 28no. residential units with access",
      "Erection of 6 no. flats",
      "Demolition of house and erection of 2 no. houses",
      "Erection of house and garage",
      "Erection of a rural enterprise dwelling, detached garage and associated works",
      "Two storey detached dwelling with integrated rear access bridge",
      "Proposed replacement dwelling",
      "Outline application with all matters reserved except access for a new dwelling with detached garage.",
      "Demolition of the existing dwelling house and the reconstruction of a new dwelling house in its place.",
      "Erection of two storey rear extension containing 3 houses and 4 flats with parking",
      "Internal alterations to form 2 no. 1 bedroom flats.",
    ]);
    sorted("outbuilding", ["Erection of garage and alterations to house and driveway", "Erection of rear outbuilding ancillary to main dwelling house.", "Erection of a new outbuilding for use as a home gym / workshop", "Erection of domestic garage to side of dwellinghouse and formation of roof connecting to house"]);
    sorted("access", ["Formation of driveway to front of dwelling", "Retention of boundary wall and gates to Mill House"]);
    expect(planningTheme("Erection of a 60 bed care home")).toBe("other");
  });
  it("keeps farms, shops, schools and flat roofs out of the home projects", () => {
    sorted("farm", ["Erection of an agricultural storage shed", "Erection of a hay and implement shed", "Access track for agricultural purposes", "Erection of stables", "Erection of agricultural storage building for growing fruit beside new homes", "Extension to existing agricultural building", "Extension of forestry track"]);
    sorted("other", ["Extension to existing warehouse", "Installation of septic tank and extension to car park", "Two classroom extension to primary school", "Lateral extension to Mill Quarry", "Extension to existing electricity substation", "Proposed cemetery extension", "Replacement of flat roof with new mono pitched roof"]);
    sorted("extension", ["Single-storey flat roof extension and internal alterations", "Erection of a side extension to ground floor flat", "Single storey extension to School House", "Renovation and extension of the lodge, which is at the entrance to the cemetery", "Side extension to house near Mill Quarry", "Extension to farmhouse and new cattle shed"]);
    expect(planningTheme("Replacement of rear windows to the ground floor flat")).toBe("windows-doors");
  });
  it("knows a certificate and a phone mast by how the council files them, where the description names only the work", () => {
    const filed = (reference: string, type: string | null = null) => planningTheme("Single storey rear extension", reference, type);
    for (const r of ["26/00123/CLP", "26/00123/CLPUD", "LDP/000123/26", "P/26/0123/CPL", "26/01234/PLU", "26/00123/LWP", "2026/0123/LAW"]) expect([r, filed(r)]).toEqual([r, "certificate"]);
    // Letters at the front can name an area, and class Q is a barn becoming homes.
    for (const r of ["26/00123/FUL", "CL/26/00123/HOU", "26/0123/CLQ", "LAW/26/0123/PP", ""]) expect([r, filed(r)]).toEqual([r, "extension"]);
    expect(planningTheme("Telecoms cabinet extension", "26/00123/TEL", "Telecoms")).toBe("phone-mast");
  });
  it("says when it doesn't know", () => {
    expect(planningTheme(null)).toBe("other");
    expect(planningTheme("Works to the building")).toBe("other");
  });
  it("is quick on odd text", () => {
    const start = Date.now();
    for (const x of ["1".repeat(4000), "a ".repeat(4000), "erection of ".repeat(800), "to form 1 x 2 bed ".repeat(400), "conversion of ".repeat(600), "( - , x ".repeat(800)]) planningTheme(x);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
