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
    sorted("access", ["Formation of driveway to front of dwelling", "Retention of boundary wall and gates to Mill House", "Proposed extension to existing dropped kerb", "To lower (extend ) the existing kerb and footway", "Drop Kerb extension"]);
    sorted("extension", ["Two storey side extension and extension of the dropped kerb", "Extension to dwelling and new vehicular crossover", "Extension to existing cottage with crossover", "Front extension, dropped kerb and driveway"]);
    expect(planningTheme("Erection of a 60 bed care home")).toBe("other");
  });
  it("counts a notice of a larger home extension apart from the applications, by its measurements or the answer to it", () => {
    const said = (description: string, type: string | null, decision: string | null = null) => planningTheme(description, "26/00123", type, decision);
    const sizes = "Erection of 6 metre deep single storey rear extension. Maximum height 3 metres, eaves height 3 metres";
    expect(said(sizes, "Outline", "NO PRIOR APPROVAL REQUIRED")).toBe("notice");
    expect(said(sizes, "Outline")).toBe("notice");
    expect(said("Prior approval for a larger home extension for a single storey rear extension", null, "Prior Approval: REFUSED")).toBe("notice");
    for (const answer of ["Not Required", "Prior Approval Not Required", "P D Householder not required", "PD - App with Conditions Larger Homes Ex", "Approval is required and is Approved", "No Objection PA Not Required"])
      expect([answer, said("Single storey rear extension", "Other", answer)]).toEqual([answer, "notice"]);
    // Some councils file them as full applications, and some answer with a plain yes or no.
    expect(said("Erection of a single storey rear extension, which would extend beyond the rear wall of the original house by 4.00 metres, for which the maximum height would be 3.34 metres, and for which the height of the eaves would be 3 metres", "Full")).toBe("notice");
    expect(said("5.00m single storey rear extension, 3.60m to ridge height and 2.50m to eaves", "Full", "Refused")).toBe("notice");
    for (const answer of ["Objection PA Required Permission Refused", "GPD Conditional Approval (No Objections)", "Gen Permitted Development (Conditional)"]) expect([answer, said("Rear extension", "Full", answer)]).toEqual([answer, "notice"]);
    for (const reference of ["26/04791/PRH", "PALHE/2026/0123", "26/06508/DHH", "26/02937/GPDO", "NOT/2026/0546"]) expect([reference, planningTheme("Single storey rear extension", reference, "Full", "Refused")]).toEqual([reference, "notice"]);
    // An application may mention the eaves too, and other work has notices of its own.
    expect(said("First floor extension, raising the eaves and ridge height", "Full")).toBe("extension");
    expect(said("Two storey side extension with eaves to match, 1m from the boundary", "Full", "Approve with Conditions")).toBe("extension");
    for (const reference of ["26/00123/HOU", "26/00123/HH", "HPA/26/00123", "PA/26/00123", "26/00123/FULH"]) expect([reference, planningTheme("Single storey rear extension", reference, "Full", "Refused")]).toEqual([reference, "extension"]);
    expect(said("Single storey rear extension", "Other", "Approve")).toBe("extension");
    expect(said("Prior notification for the erection of an agricultural building", "Outline", "Prior Approval Not Required")).toBe("farm");
    expect(said("Loft conversion with rear dormer", "Outline", "Not Required")).toBe("loft");
    // The notice is for a single storey. Elsewhere its words can stand for something else.
    expect(said("Two storey side and rear extension, eaves height 5 metres, ridge height 7.5 metres", "Full", "Approved")).toBe("extension");
    expect(said("Two storey rear extension (resubmission; prior approval granted for ground floor)", "Full", "Approved")).toBe("extension");
    expect(said("Single storey rear extension to two storey house, 4 metres deep, 3 metres high, 2.8 metres to the eaves", "Outline")).toBe("notice");
    // County Durham answers applications like this where nothing has to be done for wildlife.
    for (const answer of ["Approved BNG Not Required", "Permission not required", "Formal Application Not Required"]) expect([answer, said("Single storey rear extension", "Full", answer)]).toEqual([answer, "extension"]);
    // Another storey has the time limit of an application.
    expect(said("Upward extension to provide one additional storey (maximum height of the extended dwellinghouse 5.8m)", "Other", "PRIOR APPROVAL IS REQUIRED AND REFUSED")).toBe("extension");
  });
  it("takes another storey on a house for an extension, and one that makes homes for new homes", () => {
    sorted("extension", ["Prior approval application for construction of a single additional storey above the existing two-storey dwellinghouse.", "Prior Approval for additional storey over the principal part of the dwelling with materials to match existing.", "Application for prior approval under class AA for the enlargement of a dwellinghouse by construction of additional storey"]);
    sorted("new-homes", ["Prior approval for the enlargement of a block of flats by construction of an additional storey to form two apartments", "Erection of an additional storey to provide 1 new dwelling", "Alterations including the erection of an additional storey to create 8 residential units"]);
    sorted("farm", ["Prior notification for farm related building works (non residential) - erection of extension to agricultural building"]);
  });
  it("counts a housing scheme as new homes however its size and the drawings still to come are put", () => {
    sorted("new-homes", [
      "Outline planning application for up to 110no dwellings including public open space, with all matters reserved except for means of access",
      "Outline planning application (with all matters reserved except for vehicle and cycle accesses into the site from the existing highway) for up to 250 residential dwellings (Class C3)",
      "Outline planning application (with all matters reserved except access and layout) for 46 Use Class C3 residential dwellings",
      "Outline application for demolition of equestrian buildings and up to 95 dwellings, with hard standing",
      "Outline application for 1.no detached dwelling and associated parking",
      "Outline consent for a dwelling house",
      "Permission in principle for up to 2no. dwellings.",
      "Planning permission for three residential townhouses.",
      "2 x two-bedroom starter homes",
      "Demolition of existing bungalow and replacement with 2x semi-detached dwellings",
      "Replace dwelling with 2-bed bungalow",
      "Housing led mixed use development",
      "Rural Enterprise Dwelling",
    ]);
    sorted("windows-doors", ["Replacement of windows with new double glazed units to the house", "Replace the flat's doors with timber ones"]);
    sorted("extension", ["Replacement of conservatory with single storey extension to dwelling"]);
    sorted("amendment", ["Variation of condition 2 of outline planning permission for up to 437 dwellings"]);
    sorted("outbuilding", ["Erection of single storey detached garden building", "Erect two domestic out buildings", "Replacement garden log cabin"]);
  });
  it("keeps farms, shops, schools and flat roofs out of the home projects", () => {
    sorted("farm", ["Erection of an agricultural storage shed", "Erection of a hay and implement shed", "Access track for agricultural purposes", "Erection of stables", "Erection of agricultural storage building for growing fruit beside new homes", "Erection of a stock shed", "Erection of a calf rearing shed", "Erection of a storage shed for straw", "Erection of a fodder store", "Extension to existing agricultural building", "Extension of forestry track"]);
    sorted("other", ["Extension to existing warehouse", "Installation of septic tank and extension to car park", "Two classroom extension to primary school", "Lateral extension to Mill Quarry", "Extension to existing electricity substation", "Proposed cemetery extension", "Replacement of flat roof with new mono pitched roof"]);
    sorted("extension", ["Single-storey flat roof extension and internal alterations", "Erection of a side extension to ground floor flat", "Single storey extension to School House", "Renovation and extension of the lodge, which is at the entrance to the cemetery", "Side extension to house near Mill Quarry", "Extension to farmhouse and new cattle shed"]);
    expect(planningTheme("Replacement of rear windows to the ground floor flat")).toBe("windows-doors");
  });
  it("knows a certificate and a phone mast by how the council files them, where the description names only the work", () => {
    const filed = (reference: string, type: string | null = null) => planningTheme("Single storey rear extension", reference, type);
    for (const r of ["26/00123/CLP", "26/00123/CLPUD", "LDP/000123/26", "P/26/0123/CPL", "26/01234/PLU", "26/00123/LWP", "2026/0123/LAW"]) expect([r, filed(r)]).toEqual([r, "certificate"]);
    // Letters at the front can name an area, and class Q is a barn becoming homes.
    for (const r of ["26/00123/FUL", "CL/26/00123/HOU", "26/0123/CLQ", "LAW/26/0123/PP", ""]) expect([r, filed(r)]).toEqual([r, "extension"]);
    // Croydon, Enfield, County Durham, Ealing, Rhondda Cynon Taf, Swansea, Shetland, Nottingham and Somerset, in that order.
    for (const r of ["26/00123/LP", "26/00123/LE", "26/00123/CEA", "26/00123/CEU", "DM/26/00123/CPO", "260123CPE", "26/0123/CPRO", "2026/0123/ELD", "2026/0123/PLD", "2026/123/CLUP", "26/00123/PCLO", "26/00123/COL"]) expect([r, filed(r)]).toEqual([r, "certificate"]);
    for (const r of ["LP/26/00123", "LE/26/00123/HOU", "COL/26/0123", "26/00123/HELP"]) expect([r, filed(r)]).toEqual([r, "extension"]);
    expect(planningTheme("Telecoms cabinet extension", "26/00123/TEL", "Telecoms")).toBe("phone-mast");
  });
  it("goes by the words where UK PlanIt calls a certificate or a change of use an amendment", () => {
    const amendment = (description: string, reference = "26/00123") => planningTheme(description, reference, "Amendment");
    expect(amendment("Certificate of lawfulness for existing use of flat as short term let", "0123/CLU/26")).toBe("certificate");
    expect(amendment("Application for a Lawful Development Certificate for an existing use as a small HMO (Use Class C4)")).toBe("certificate");
    expect(amendment("Confirmation that development pursuant to planning permission 23/01234/FUL was lawfully commenced")).toBe("certificate");
    expect(amendment("Use of premises as five self-contained flats", "26/00123/CEU")).toBe("certificate");
    for (const d of ["Use of property as a short term let", "The existing use of the apartment as a short term let.", "Continued use as a self contained dwelling.", "Erection of garden building (existing)"]) expect([d, amendment(d)]).toEqual([d, "certificate"]);
    expect(planningTheme("Use of property as a short term let", "26/00123", "Full")).toBe("change-of-use");
    expect(amendment("Use of fourth floor offices (Use Class E) as a place of worship (Use Class F1)")).toBe("change-of-use");
    expect(amendment("Change the use of agricultural land to a wellness retreat", "26/0123/COU")).toBe("change-of-use");
    for (const ref of ["26/00123/PNMA", "P/NMA/2026/01234", "NMA/000123/26", "26/00123/S73A2", "26/00123/VAR3"]) expect([ref, amendment("Side porch and new door", ref)]).toEqual([ref, "amendment"]);
    expect(amendment("Prior approval for change of use from existing use as offices to a flat under the General Permitted Development Order 2015 (as amended)")).toBe("change-of-use");
    expect(amendment("Prior approval for change of use from commercial (Class E) to 2no. flats (Class C3)", "26/00123/3MACOU")).toBe("change-of-use");
    expect(amendment("Alterations and extensions to dwelling with replacement garage. (partly in retrospect)", "26/0123/PA")).toBe("extension");
  });
  it("keeps an amendment that says what was approved, or is filed as one", () => {
    const kept: Array<[string, string]> = [
      ["Non material amendment to change of use to a 6 bed HMO", "26/00123"],
      ["Enlargement and alterations to rear dormer previously approved", "LA04/2026/1234/F"],
      ["Change from pitched roof to flat roof on the two storey extension, planning permission 25/01234/FUL", "26/00123"],
      ["Change in external facing materials.", "PA/2026/0123"],
      ["Second floor rear extension with solar panels to roof", "26/9/00123/MOD"],
      ["Air source heat pumps to be provided to the rear gardens of each property", "26/00123/NMA"],
      ["Change of use of agricultural land to form extension to garden ground", "26/0123/S42"],
      ["Certificate of proposed lawful development for a rear extension: non material amendment to 26/01234/CLP", "26/9/00123/MOD"],
    ];
    for (const [d, r] of kept) expect([d, planningTheme(d, r, "Amendment")]).toEqual([d, "amendment"]);
  });
  it("tells Newham's notice of a larger extension from details that a condition asks for", () => {
    expect(planningTheme("Prior notification application for the construction of a single-storey ground floor rear extension. The details submitted are as follows: 6 metres deep")).toBe("notice");
    sorted("conditions", ["Details submitted pursuant to reference 25/01234/FUL: drainage (4) in respect of single storey rear extension", "Details submitted in pursuance of condition 3"]);
  });
  it("says when it doesn't know", () => {
    expect(planningTheme(null)).toBe("other");
    expect(planningTheme("Works to the building")).toBe("other");
  });
  it("is quick on odd text", () => {
    const start = Date.now();
    for (const x of ["1".repeat(4000), "a ".repeat(4000), "erection of ".repeat(800), "to form 1 x 2 bed ".repeat(400), "conversion of ".repeat(600), "( - , x ".repeat(800), "extension of ".repeat(400), "extend " + "a".repeat(4000), "extend the existing ".repeat(300), "up to " + "a. ".repeat(2000), "consent for " + "no.3 ".repeat(1000)]) planningTheme(x);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it("goes by the council's decision where that names a certificate", () => {
    const decided = (description: string, decision: string, reference = "26/00123") => planningTheme(description, reference, "Full", decision);
    for (const said of ["Is Lawful (proposed)", "Not Lawful", "SECTION 191 / 192 REQUIRED (CERTIFICATE REFUSED)", "Lawful Dev. Cert. Granted (proposed)", "Issue Cert. of Lawfulness", "Permitted Development", "CLOPUD - Approval", "CLEUD - Refusal"]) expect([said, decided("Loft conversion with rear dormer", said)]).toEqual([said, "certificate"]);
    // None of these is about a certificate: two notices of a larger extension, and one of a farm building.
    expect(decided("Single storey rear extension", "Prior Approval Unlawful and Refused")).toBe("notice");
    expect(decided("Rear extension: depth 6 metres, maximum height 3 metres, height to eaves 2.8 metres", "Permitted Development")).toBe("notice");
    expect(decided("Erection of agricultural storage building", "AGR Permitted Development")).toBe("farm");
    expect(decided("Loft conversion with rear dormer", "Approved")).toBe("loft");
  });

  it("takes a register's word that it is a certificate, whatever the work or the number", () => {
    expect(planningTheme("Single storey rear extension", "APP/2026/0001", "Certificate")).toBe("certificate");
    expect(planningTheme("Use of garage as a hair salon", "2026/92546", "Certificate", "Approve")).toBe("certificate");
  });

  it("knows Manchester's certificates, which only the register's kind of application tells from the rest", () => {
    const at = (reference: string, type: string) => planningTheme("Erection of a single-storey rear extension.", reference, type);
    expect([at("PLA-2026-000001", "Other"), at("PLA-2026-000001", "Full"), at("NOT-2026-000001", "Other"), at("PL/2026/0001", "Other")]).toEqual(["certificate", "extension", "notice", "extension"]);
  });
});
