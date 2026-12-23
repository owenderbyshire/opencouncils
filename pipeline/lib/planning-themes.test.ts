import { describe, expect, it } from "vitest";
import { planningTheme } from "./planning-themes";

describe("what an application is for", () => {
  it("names the main kinds from the description", () => {
    expect(planningTheme("Single storey rear extension with roof lantern")).toBe("extension");
    expect(planningTheme("Proposed loft conversion with two side roof lights")).toBe("loft");
    expect(planningTheme("Change of use from a dwelling (C3) to a 6 person House in Multiple Occupation")).toBe("shared-house");
    expect(planningTheme("Erection of 28no. residential units with access")).toBe("new-homes");
    expect(planningTheme("Certificate of lawful development for a proposed rear extension")).toBe("certificate");
    expect(planningTheme("Discharge of conditions 4 and 5")).toBe("conditions");
    expect(planningTheme("T1 Oak - crown reduce by 2m", "OTH/2026/1", "Trees")).toBe("trees");
    expect(planningTheme("Installation of air source heat pump")).toBe("energy");
  });
  it("says when it doesn't know", () => {
    expect(planningTheme(null)).toBe("other");
    expect(planningTheme("Works to the building")).toBe("other");
  });
});
