import { describe, expect, it } from "vitest";
import { isSharedSiteCouncil, sharedFilter } from "./shared-sites";

describe("shared ModernGov sites", () => {
  it("knows the councils that share a site", () => {
    expect(isSharedSiteCouncil("lewes")).toBe(true);
    expect(isSharedSiteCouncil("cardiff")).toBe(false);
    expect(sharedFilter("cardiff")).toBeNull();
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
