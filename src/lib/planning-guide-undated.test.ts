import { describe, expect, it } from "vitest";
import { comesFirst, councilGuide, decidedElsewhere, fitToShow, outcome, wardName, type GuideApp } from "./planning-guide";

const app = (n: number, x: Partial<GuideApp>): GuideApp => ({ reference: `PA/${n}`, description: "Single storey rear extension to the house", type: "Full", state: "Permitted", start: "2026-07-01", decided: "2026-08-20", decision: "Approve", ward: null, address: null, url: null, ...x });

describe("a register that leaves out decision dates", () => {
  const apps = [...Array(12)].map((_, i) => app(i, { decided: null })).concat(app(20, { state: "Rejected", decision: "Refuse", decided: null }));
  const g = councilGuide(apps, { "PA/20": { reasons: ["It would harm the character of the street scene."] } }, "2026-12-23");
  it("still counts and shows its refusals", () => {
    expect(g.homes).toMatchObject({ refused: 1, read: 1 });
    expect(g.homeRefusals[0].on).toBeUndefined();
  });
  it("gives no typical time, and says that the dates are missing", () => expect(g.themes.extension).toMatchObject({ approved: 12, refused: 1, speedBase: 0, median: null, gaps: true }));
});

describe("why there is no typical time", () => {
  const extensions = (...apps: GuideApp[]) => councilGuide(apps, null, "2026-12-23").themes.extension!;
  const dated = (n: number) => [...Array(n)].map((_, i) => app(i, {}));
  it("tells outcomes left out, as PlanIt has them for Kirklees and Newham, from too few decisions", () => {
    const blank = [30, 31, 32].map((n) => app(n, { state: null, decided: null, decision: null }));
    expect(extensions(...dated(10), ...blank)).toMatchObject({ approved: 10, speedBase: 0, median: null, gaps: true });
    expect(extensions(...dated(10), blank[0])).toMatchObject({ speedBase: 10, median: 50 });
    expect(extensions(...dated(10), blank[0]).gaps).toBeUndefined();
  });
  it("says there are too few where there would be, whatever the records leave out", () => {
    expect(extensions(...dated(4), app(9, { decided: null }))).toMatchObject({ approved: 5, speedBase: 0, median: null });
    expect(extensions(...dated(4), app(9, { decided: null })).gaps).toBeUndefined();
    expect(extensions(...dated(9)).gaps).toBeUndefined();
  });
});

it("counts \"Not Lawful\" as a refusal even where an old record says permitted", () => {
  // The extension it was asked for wasn't refused permission: the council wouldn't certify that it needs none.
  expect(councilGuide([app(1, { decision: "Not Lawful" })], {}, "2026-12-23")).toMatchObject({ themes: { certificate: { approved: 0, refused: 1 } }, homes: { refused: 0 }, others: { refused: 1 } });
});

it("tidies ward names and a pointer left at the start of a reason", () => {
  expect(["Hallam Fields (Historical)", "Whitegate/Whitegate", "Coedpoeth/Coed-poeth", "Abbey Ward", "Not Specified", null].map(wardName)).toEqual(["Hallam Fields", "Whitegate", "Coedpoeth/Coed-poeth", "Abbey", "", ""]);
  const g = councilGuide([app(1, { state: "Rejected", decision: "Refuse" })], { "PA/1": { reasons: ["are set out in Part 3 below. Part 3: Reason(s) for Refusal Planning permission granted consent for less."] } }, "2026-12-23");
  expect(g.homeRefusals[0].r).toEqual(["Planning permission granted consent for less."]);
});

it("counts shared houses and conversions among the changes of use, and still tells shared houses apart", () => {
  const g = councilGuide([
    app(1, { description: "Change of use from shop to restaurant" }),
    app(2, { description: "Conversion of office to 3 flats", state: "Rejected", decision: "Refuse" }),
    app(3, { description: "Change of use from a dwelling to a 6 bed HMO", state: "Rejected", decision: "Refuse" }),
    app(4, { description: "Loft conversion with rear dormer" }),
  ], null, "2026-12-23");
  expect(g.uses).toMatchObject({ received: 3, approved: 1, refused: 2 });
  expect(g.themes["shared-house"]).toMatchObject({ approved: 0, refused: 1 });
  expect(councilGuide([app(1, {})], null, "2026-12-23").uses).toBeNull();
});

describe("councils read from UK PlanIt", () => {
  it("shows their refusals without a reason, and says it has none", () => {
    const g = councilGuide([app(1, { state: "Rejected", decision: "Refuse" }), app(2, {}), app(3, { state: "Undecided", decided: null, decision: null })], null, "2026-12-23");
    expect(g).toMatchObject({ why: false, homes: { refused: 1, read: 0 }, themes: { extension: { received: 3, approved: 1, refused: 1, waiting: 1 } } });
    expect(g.homeRefusals).toMatchObject([{ ref: "PA/1", k: [], r: [] }]);
  });
  it("counts an application listed twice once, by the copy that has its decision", () => {
    const twice = [app(1, { state: "Undecided", decided: null, decision: null }), app(1, { state: "Rejected", decision: "Refuse" }), app(1, { state: "Undecided", decided: null, decision: null })];
    expect(councilGuide(twice, null, "2026-12-23")).toMatchObject({ total: 1, themes: { extension: { received: 1, refused: 1, waiting: 0 } }, homeRefusals: [{ ref: "PA/1" }] });
  });
  // Figures held on 23 December 2026.
  it("lets in only whole and current records", () => {
    const fit = (received: number, outcome: number, official: number | null, checked: number | null = null) => fitToShow({ received, outcome, official, checked });
    expect(fit(371, 302, null)).toBe("yes"); // Highland
    expect(fit(107, 67, 69)).toBe("yes"); // Bridgend, slow but rising with age
    expect(fit(671, 27, null)).toBe("out of date"); // Edinburgh
    expect(fit(300, 149, null)).toBe("out of date"); // Glasgow
    expect(fit(300, 149, null, 120)).toBe("yes"); // the same, had PlanIt just looked at the rest
    expect(fit(59, 46, 159)).toBe("part missing"); // Cumberland
    expect(fit(12, 0, 71)).toBe("too few"); // Ceredigion
  });
  // Figures held on 27 December 2026.
  it("leaves out a council that PlanIt seldom goes back to, however many outcomes it has", () => {
    const fit = (received: number, outcome: number, checked: number | null, official: number | null) => fitToShow({ received, outcome, official, checked });
    expect(fit(829, 568, 20, 360)).toBe("out of date"); // Barnet
    expect(fit(773, 541, 23, 327)).toBe("out of date"); // Bristol
    expect(fit(829, 568, 200, 360)).toBe("yes"); // Barnet, had PlanIt lately looked at most of the rest
    expect(fit(829, 568, null, 360)).toBe("yes"); // and had we no way of knowing
    expect(fit(36, 28, 0, null)).toBe("yes"); // West Dunbartonshire: eight applications say too little
    expect(fit(24, 8, 8, null)).toBe("out of date"); // as few, but with few outcomes either
  });
});

describe("answers filed as permissions", () => {
  // As the councils worded them, December 2026. PlanIt or the register gave each the state "Permitted" or "Conditions".
  const said = (decision: string, state = "Permitted") => outcome({ state, decided: "2026-08-20", decision });
  it("keeps real permissions", () => {
    for (const d of ["Application Permitted", "Approve with Conditions", "Prior Approval Not Required", "Telecom PA NOT Required", "Not Required", "PRIOR APPROVAL IS REQUIRED AND GRANTED", "Prior Approval Required and Approved", "Z10 Prior Approval Required/Approved", "Planning permission not required", "Part Discharged", "NO PRIOR APPROVAL REQUIRED", "PRIOR APPROVAL REQUIRED AND TO APPROVE WITH CONDITIONS", "Prior Approval Required and Given", "Prior Approval No Jurisdiction (GPDO)", "No Objection PA Not Required", "Approved BNG Not Required", "Permission not required"]) expect([d, said(d)]).toEqual([d, "approved"]);
  });
  it("sets aside answers that permit nothing", () => {
    for (const d of ["Prior Approval IS required", "AGR Planning Permission Required", "No Objection", "Raise No Objection", "Screening Application EIA not required", "Z20 EIA-Development not requiring ES", "Scoping Opinion", "Advice Given", "Fringe Comments", "Response sent", "Response Issued", "Response Given", "NOTED", "Opinion Issued", "Scope agreed", "LPA resp. to Notification - No Comment", "National Park Call In", "Cancelled", "No observations (OBS)", "INSUFFICIENT INFORMATION - PRIOR APPROVAL CRITERIA NOT MET", "Prior Approval Requires Permission", "Replied", "Letter-Replied/Responded to", "Enquiry Answered", "Telecoms notification acknowledged", "Commented on Proposal", "Response"]) expect([d, said(d)]).toEqual([d, "answered"]);
  });
  it("keeps Manchester's go-ahead for a larger home extension, which it words as no objection", () => {
    const answer = (description: string) => outcome({ state: "Permitted", decided: "2026-08-20", decision: "No Objection", description });
    expect(answer("Prior approval for a rear extension: depth 6 metres, maximum height 3 metres, height to eaves 2.8 metres")).toBe("approved");
    expect(answer("Consultation from a neighbouring council about 40 homes")).toBe("answered");
  });
  it("counts refusals that PlanIt or the register files as something else", () => {
    // Hounslow's, of a certificate and of a notice.
    expect(["LAWFNOTGRANT", "PRIOR APPROVAL DOES NOT COMPLY"].map((d) => said(d))).toEqual(["refused", "refused"]);
    // Another council's words for a notice outside the rules, which its return to the Government doesn't count as refused.
    expect(["Does Not Comply", "Prior Approval Does Not Comply"].map((d) => said(d))).toEqual(["answered", "answered"]);
    // Manchester's, of a notice. Its register gives these no state, or still "Undecided".
    const away = (state: string | null, description: string) => outcome({ state, decided: "2026-08-10", decision: "Turn Away", description });
    const larger = "Prior notification of proposed larger home extension projecting 5m to the rear with a maximum height of 3.6m and a height at eaves of 2.5m.";
    expect([away(null, larger), away("Undecided", larger), away(null, "Erection of a dwelling")]).toEqual(["refused", "refused", "decided"]);
  });
  it("counts a refusal as one, and a split decision as neither", () => {
    expect(["Discharge of Planning Condition Refused", "Not Lawful"].map((d) => said(d, "Conditions"))).toEqual(["refused", "refused"]);
    expect(["Part Refused_Part Approved", "Split Decision with Conditions", "Part-Approved / Part Refused"].map((d) => said(d, "Conditions"))).toEqual(["decided", "decided", "decided"]);
    expect([said("Condition Application Decided", "Conditions"), said("DETERMINED")]).toEqual(["decided", "decided"]);
    expect(said("Required and Not Granted Prior Approval")).toBe("refused");
    expect(outcome({ state: "Undecided", decided: null, decision: null })).toBe("waiting");
  });
  it("tells an objection to somebody else's application from a refusal", () => {
    expect(["Objection", "Raise Objections"].map((d) => said(d, "Rejected"))).toEqual(["answered", "answered"]);
    expect(said("Objection PA Required Permission Refused", "Rejected")).toBe("refused");
    expect(outcome({ state: "Rejected", decided: "2026-08-20", decision: "Objection", description: "Rear extension: depth 6 metres, height to eaves 2.8 metres" })).toBe("refused");
  });
  it("reads Dumfries and Galloway's own yes or no to a change it is asked for", () => {
    const answer = (reference: string, state: string, decision: string) => outcome({ reference, state, decided: "2026-08-20", decision, description: "Non material variation request relating to planning permission 25/0123/FUL" });
    expect(["26/0123/NMV", "26/0124/OBL"].map((r) => [answer(r, "Permitted", "Raise No Objections"), answer(r, "Rejected", "Raise Objections")])).toEqual([["approved", "refused"], ["approved", "refused"]]);
    // A telephone company's notice, on which it only comments.
    expect([answer("26/0125/UTL", "Permitted", "Raise No Objections"), answer("26/0125/UTL", "Rejected", "Raise Objections")]).toEqual(["answered", "answered"]);
  });
});

describe("England's permission in principle", () => {
  // As registers word them, December 2026, with places and numbers changed.
  const asked: Array<Partial<GuideApp>> = [
    { reference: "PA26/01234", description: "Application for Permission in Principle for the construction of up to 4 dwellings (minimum of 2, maximum of 4)" },
    { reference: "2026/91234", description: "PERMISSION IN PRINCIPLE APPLICATION FOR ERECTION OF UP TO 9 NO. DWELLINGS" },
    { reference: "PL/26/01234/PIP", description: "Permission in principle for a minimum of nine and a maximum of nine dwellings." },
    { reference: "DM/26/01234/PIP", description: "Conversion of former agricultural storage building to 1no residential dwelling." },
    { reference: "P/PIP/2026/01234", description: "Erect 1no. dwelling" },
    { reference: "26/01234", description: "Residential development for erection of 2no. dwellinghouses (Permission in Principle)" },
    { reference: "263456PIP", description: "Application for Permission in Principle under Part 2A of the Town and Country Planning (Permission in Principle) Order 2017 for erection of three dwellings" },
  ];
  const full: Array<Partial<GuideApp>> = [
    { reference: "26/01234/TDC", description: "Technical Details Consent for the erection of 5 dwellings relating to Permission in Principle 26/00123/PIP" },
    { reference: "26/01235/FUL", description: "Erection of 1 dwelling (Stage 2 Technical Details Consent following Stage One Permission In Principle 25/00123/PIP)" },
    { reference: "26/01236/FUL", description: "Erection of two dwellings following the grant of permission in principle 25/00124/PIP" },
  ];
  const themes = (list: Array<Partial<GuideApp>>, england: boolean) => councilGuide(list.map((x, i) => app(i, { type: "Outline", ...x, ...(i ? { state: "Rejected", decision: "Refuse" } : {}) })), null, "2026-12-23", undefined, england).themes;
  it("is counted apart from the new homes", () => {
    const all = themes([...asked, ...full], true);
    expect(all["in-principle"]).toMatchObject({ received: 7, approved: 1, refused: 6 });
    expect(all["new-homes"]).toMatchObject({ received: 3, refused: 3 });
  });
  it("means an outline application in Scotland", () => {
    const words = { reference: "26/1234/PIP", description: "PLANNING PERMISSION IN PRINCIPLE FOR THE ERECTION OF DWELLINGHOUSE AND FORMATION OF ACCESS" };
    expect(themes([words], false)["new-homes"]).toMatchObject({ received: 1 });
    expect(themes([words], false)["in-principle"]).toBeUndefined();
  });
});

describe("what somebody else decides", () => {
  // As registers word them, December 2026, with places and numbers changed.
  const theirs: Array<Partial<GuideApp>> = [
    { reference: "A/26/123456/NLA", description: "Outline planning application for the erection of up to 100 dwellings", decision: "Replied" },
    { reference: "26/00123/S36", description: "Section 36 Consultation: an offshore wind farm", state: "Rejected", decision: "Raise Objections" },
    { reference: "APP/2026/0123", description: "Consultation under Section 37 of The Electricity Act 1989 for 400kV overhead lines", state: "Rejected", decision: "Objection" },
    { reference: "26/00124", description: "Consultation from a neighbouring council about 40 homes", state: "Undecided", decided: null, decision: null },
    { reference: "26/00125/CAA", description: "Consultation with adjoining authority - Full planning permission for 100 dwellings", decision: "Response" },
  ];
  it("is left out, whatever the council said of it", () => {
    for (const x of theirs) expect([x.reference, decidedElsewhere(app(1, x))]).toEqual([x.reference, true]);
    const g = councilGuide([app(1, {}), ...theirs.map((x, i) => app(i + 2, x))], null, "2026-12-23");
    expect(g).toMatchObject({ total: 1, others: { refused: 0 }, refusals: [] });
    expect(g.themes["new-homes"]).toBeUndefined();
  });
  it("is not confused with the council's own", () => {
    for (const description of ["Consultation room at the side of the surgery", "Substation for a wind farm approved under section 36", "36 dwellings with access from the main road", "S73 application to vary condition 2"])
      expect([description, decidedElsewhere(app(1, { description }))]).toEqual([description, false]);
  });
});

describe("what is asked before an application", () => {
  // As registers and PlanIt word them, December 2026, with names and numbers changed.
  const before: Array<Partial<GuideApp>> = [
    { reference: "2026/1234/PRE", type: "Other", description: "(Pre-application) Single storey side extension", decision: "Negative" },
    { reference: "26/00123/PAN", type: null, description: "Residential development and associated infrastructure", decision: "PAN Agreed" },
    { reference: "0123/PAC/26", type: "Outline", description: "Proposal of application notice for residential development", decision: "PAC - response issued" },
    { reference: "ENQ/2026/0123", type: null, description: "Residential development and open space", decision: "PAC Agreed as Specified in Notice" },
    { reference: "26/0123/PREAPP", type: "Outline", description: "Residential development", decision: "Approved with Conditions" },
    { reference: "26/00123/SCRSCO", type: "Outline", description: "Screening and scoping request for residential development", decision: null },
    { reference: "26/0123", type: "Outline", description: "EIA screening opinion for residential development", state: "Undecided", decided: null, decision: null },
  ];
  it("is left out, whatever the council answered", () => {
    for (const x of before) expect([x.reference, comesFirst(app(1, x))]).toEqual([x.reference, true]);
    const g = councilGuide([app(1, {}), ...before.map((x, i) => app(i + 2, x))], null, "2026-12-23");
    expect(g.total).toBe(1);
    expect(g.themes).toMatchObject({ extension: { received: 1, approved: 1, waiting: 0 } });
    expect(g.themes["new-homes"]).toBeUndefined();
  });
  it("is not confused with an application that mentions advice, a notice or a screen", () => {
    for (const x of [
      { description: "Rear dormer with roof terrace and privacy screening" },
      { type: "Other", description: "Erection of 3 dwellings (amended after pre-application advice 25/0123)" },
      { type: null, reference: "26/0123/PN", description: "Prior notification for a farm building", decision: "Prior Approval Not Required" },
      { type: "Outline", description: "Residential development, with an environmental impact assessment" },
      { reference: "PRE/26/0123/FUL", description: "Two storey side extension" },
    ]) expect([x.description, comesFirst(app(1, x))]).toEqual([x.description, false]);
  });
});
