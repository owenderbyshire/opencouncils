import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

import { ukMessages } from "@/i18n/messages/uk";
import { CURRENT_COUNCILS, councilsIn, kindLines, NATIONS, REGISTER, registerEntry } from "./register";

const t = ukMessages.en;

describe("what kind of council it is", () => {
  it("has a plain name and an explanation for every council on the list", () => {
    for (const c of CURRENT_COUNCILS) {
      expect(t.kindOne[c.kind], c.id).toMatch(/^[A-Z][a-z ]+$/);
      expect(kindLines(t, c.kind, c.nation), c.id).toMatch(/\.$/);
    }
  });

  it("never says an English council's work is a Northern Ireland council's", () => {
    expect(kindLines(t, "district", "Northern Ireland")).toBe(t.districtNI);
    expect(kindLines(t, "district", "England")).toBe(t.kindExplain.district);
    expect(kindLines(t, "district")).toBe(`${t.kindExplain.district} ${t.districtNI}`);
    // Its line on districts is the only one that could mislead: every other kind is in Great Britain alone.
    expect(new Set(councilsIn("Northern Ireland").map((c) => c.kind))).toEqual(new Set(["district"]));
  });

  it("explains the one kind of council in Scotland, Wales and Northern Ireland", () => {
    for (const nation of NATIONS.filter((n) => n !== "England")) expect(new Set(councilsIn(nation).map((c) => c.kind)).size, nation).toBe(1);
  });
});

describe("the day a council began", () => {
  it("leaves out the days in 2005 that the register gives for councils that are much older", () => {
    expect(REGISTER.filter((c) => c.startDate?.startsWith("2005-")).map((c) => c.id)).toEqual([]);
    for (const id of ["leeds", "glasgow-city", "birmingham"]) expect(registerEntry(id)?.startDate, id).toBeNull();
  });

  it("keeps the others", () => {
    expect(registerEntry("dorset-council")?.startDate).toBe("2019-04-01");
    expect(registerEntry("belfast")?.startDate).toBe("2015-04-01");
  });
});
