import { describe, expect, it } from "vitest";
import { COVERED_REGISTERS } from "../data/curated/planning-coverage";
import { ARCUS_AUTHORITIES } from "../pipeline/jobs/arcus";
import { councilConfig } from "../src/lib/councils";
import { authorityInfo } from "../src/lib/planning-coverage";
import { planningRouted } from "../src/lib/planning-routes";

describe("councils covered for planning", () => {
  it("lists only councils the pipeline reads, at the address it reads", () => {
    for (const r of COVERED_REGISTERS) {
      const a = ARCUS_AUTHORITIES.find((x) => x.id === r.id && x.country === "england");
      expect(a, r.id).toBeTruthy();
      expect(r.register).toBe(`${a!.site}${a!.page}`);
      expect(councilConfig(r.id), r.id).toBeTruthy();
    }
  });

  it("leaves out the registers that gave the pipeline no answer", () => {
    for (const id of ["bracknell-forest", "bromley", "erewash", "milton-keynes"]) expect(COVERED_REGISTERS.some((r) => r.id === id)).toBe(false);
  });

  it("serves the index, an application and a covered council's list", () => {
    for (const p of ["/planning", "/planning/application/12", "/manchester/planning", "/planning/folkestone-and-hythe"]) expect(planningRouted(p), p).toBe(true);
  });

  it("serves nothing else under planning", () => {
    for (const p of ["/planning/map", "/planning/league", "/planning/plans", "/planning/plans/cardiff", "/cardiff/planning", "/leeds/planning", "/planning/gwynedd", "/manchester/planning/x"])
      expect(planningRouted(p), p).toBe(false);
  });

  it("sends a council with full pages to its own planning page, and one without to the authority page", () => {
    expect(authorityInfo("en", "manchester")).toMatchObject({ nation: "england", path: "/manchester/planning" });
    expect(authorityInfo("en", "folkestone-and-hythe")).toMatchObject({ nation: "england", path: "/planning/folkestone-and-hythe" });
    expect(authorityInfo("en", "eryri")).toMatchObject({ nation: "wales", path: "/planning/eryri" });
    expect(authorityInfo("en", "nowhere")).toBeNull();
  });
});
