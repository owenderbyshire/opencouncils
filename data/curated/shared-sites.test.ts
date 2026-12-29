import { describe, expect, it } from "vitest";
import { councilConfig } from "./councils";
import { isSharedSiteCouncil, sharedFilter, sharesSiteWith } from "./shared-sites";

describe("shared ModernGov sites", () => {
  it("knows the councils that share a site", () => {
    expect(isSharedSiteCouncil("lewes")).toBe(true);
    expect(isSharedSiteCouncil("cardiff")).toBe(false);
    expect(sharedFilter("cardiff")).toBeNull();
  });

  it("names the neighbour, which is a council with pages of its own", () => {
    expect(sharesSiteWith("worthing")).toEqual(["adur"]);
    expect(sharesSiteWith("adur")).toEqual(["worthing"]);
    expect(sharesSiteWith("cardiff")).toEqual([]);
    for (const id of ["adur", "broadland", "eastbourne", "high-peak"]) {
      for (const neighbour of sharesSiteWith(id)) expect(councilConfig(neighbour)?.active, neighbour).toBe(true);
    }
  });

  it("gives each council its own committees and joint ones to both", () => {
    const eastbourne = sharedFilter("eastbourne")!;
    const lewes = sharedFilter("lewes")!;
    const own = "Eastbourne Borough Council Audit and Governance Committee";
    expect(eastbourne.committee(own)).toBe(true);
    expect(lewes.committee(own)).toBe(false);
    const joint = "Joint Transformation Programme Committee";
    expect(eastbourne.committee(joint)).toBe(true);
    expect(lewes.committee(joint)).toBe(true);
  });

  it("matches councillors by work address and drops unclear ones", () => {
    const lewes = sharedFilter("lewes")!;
    const eastbourne = sharedFilter("eastbourne")!;
    const address = "Lewes District Council, 6 High Street, Lewes, East Sussex";
    expect(lewes.councillor(address)).toBe(true);
    expect(eastbourne.councillor(address)).toBe(false);
    expect(lewes.councillor("")).toBe(false);
    expect(lewes.councillor("Lewes District Council and Eastbourne Borough Council")).toBe(false);
  });

  it("tells South Norfolk from Broadland", () => {
    expect(sharedFilter("south-norfolk")!.councillor("South Norfolk Council, Cygnet Court")).toBe(true);
    expect(sharedFilter("broadland")!.councillor("South Norfolk Council, Cygnet Court")).toBe(false);
  });
});

describe("High Peak and Staffordshire Moorlands", () => {
  const highPeak = sharedFilter("high-peak")!;
  const moorlands = sharedFilter("staffordshire-moorlands")!;

  it("splits the committees by the category each council's are listed under", () => {
    const [peak, moors] = ["High Peak Borough Council Committees Audit & Regulatory Committee", "Staffordshire Moorlands District Council Committees Audit & Accounts Committee"];
    expect([highPeak.committee(peak), highPeak.committee(moors)]).toEqual([true, false]);
    expect([moorlands.committee(peak), moorlands.committee(moors)]).toEqual([false, true]);
  });

  it("does not take the county councils for either", () => {
    expect(moorlands.councillor("Staffordshire County Council, Stafford")).toBe(false);
    expect(highPeak.councillor("Derbyshire County Council, Matlock")).toBe(false);
  });
});

describe("sharedFilter vote", () => {
  it("places a councillor by the committees that name one council", () => {
    const worthing = sharedFilter("worthing")!;
    const adur = sharedFilter("adur")!;
    const texts = ["Worthing Borough Council Planning Committee", "Joint Strategic Committee", "Worthing Licensing"];
    expect(worthing.vote(texts)).toBe("own");
    expect(adur.vote(texts)).toBe("other");
    expect(adur.vote(["Joint Strategic Committee", ""])).toBe("unknown");
  });
});

describe("Babergh and Mid Suffolk", () => {
  const babergh = sharedFilter("babergh")!;
  const midSuffolk = sharedFilter("mid-suffolk")!;
  const whose = (title: string) => [babergh.committee(title), midSuffolk.committee(title)];

  it("splits the committees by the council they name, in full or by its initials", () => {
    expect(whose("Babergh Cabinet")).toEqual([true, false]);
    expect(whose("Mid Suffolk Council")).toEqual([false, true]);
    expect(whose("BDC Community Governance Review Working Group")).toEqual([true, false]);
    expect(whose("MSDC Regulatory Sub-Committee")).toEqual([false, true]);
  });

  it("gives a joint committee to both", () => {
    expect(whose("Joint Audit and Standards Committee")).toEqual([true, true]);
    expect(whose("Babergh and Mid Suffolk Joint Scrutiny Committee")).toEqual([true, true]);
  });
});
