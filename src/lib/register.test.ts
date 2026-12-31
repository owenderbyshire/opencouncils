import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

import combined from "@data/curated/combined-authorities.json";
import { ukMessages } from "@/i18n/messages/uk";
import { combinedAuthorityOf, CURRENT_COUNCILS, councilsIn, kindLines, NATIONS, REGISTER, registerEntry, standingOf } from "./register";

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

describe("a council's full name", () => {
  it("is the one it has today, where the register still gives an older one", () => {
    expect(["colchester", "milton-keynes", "southend-on-sea", "north-somerset"].map((id) => registerEntry(id)?.name)).toEqual([
      "Colchester City Council",
      "Milton Keynes City Council",
      "Southend-on-Sea City Council",
      "North Somerset Council",
    ]);
  });

  it("has no stray spaces", () => {
    expect(REGISTER.filter((c) => [c.name, c.short].some((n) => n !== n.trim() || /\s\s/.test(n))).map((c) => c.id)).toEqual([]);
  });
});

const standing = (id: string) => standingOf(registerEntry(id)!);

describe("where a council stands", () => {
  it("is here today, still to take over, or gone", () => {
    expect(standing("barnsley")).toEqual({ is: "current" });
    expect(standing("west-surrey")).toEqual({ is: "coming", from: "2027-04-01", elected: "2026-05-07" });
    expect(standing("somerset-west-and-taunton")).toMatchObject({ is: "gone", on: "2023-04-01", to: [{ name: "Somerset Council" }] });
  });

  it("gives the day others took over, where the register gives the day before", () => {
    expect(registerEntry("taunton-deane")!.endDate).toBe("2019-03-31");
    expect(standing("taunton-deane")).toMatchObject({ on: "2019-04-01" });
    expect(standing("antrim")).toEqual({ is: "gone", on: "2015-04-01", to: [] });
  });

  it("names only councils the register holds as successors", () => {
    for (const c of REGISTER) for (const id of c.replacedBy) expect(registerEntry(id), `${c.id} → ${id}`).toBeDefined();
    expect(registerEntry("cumbria")!.replacedBy).toEqual(["cumberland", "westmorland-and-furness"]);
  });

  it("has a successor for every council that has gone, but for Northern Ireland's old ones", () => {
    const alone = REGISTER.filter((c) => c.kind !== "combined" && !c.current && !c.shadow && !c.replacedBy.length);
    expect(alone.every((c) => c.nation === "Northern Ireland" && c.endDate === "2015-03-31")).toBe(true);
  });
});

describe("combined authorities", () => {
  it("puts each council in one at most, all of them in England today", () => {
    const ids = combined.authorities.flatMap((a) => a.councils);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(registerEntry(id), id).toMatchObject({ current: true, nation: "England" });
  });

  it("follows the Government's list, not the register's older one", () => {
    expect(combinedAuthorityOf("newcastle-upon-tyne")).toBe("North East Combined Authority");
    expect(combinedAuthorityOf("warrington")).toBe("Cheshire and Warrington Combined Authority");
    expect(combinedAuthorityOf("lambeth")).toBeNull();
  });
});
