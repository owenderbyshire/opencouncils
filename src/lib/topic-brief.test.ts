import { describe, expect, it } from "vitest";
import { withoutOrphans } from "./topic-brief";

const p = (en: string) => ({ en, cy: en, sources: ["r1"] });

describe("withoutOrphans", () => {
  const plan = p("The council's plan sets out ten aims.");
  const same = p("The same plan lists 99 milestones.");
  const also = p("It also names housing as a priority.");
  const other = p("Its budget has a gap of £4m.");

  it("keeps a point that leans on the one before it", () => {
    expect(withoutOrphans([plan, same, also, other])).toEqual([plan, same, also, other]);
  });
  it("drops every point that leans on one left out", () => {
    expect(withoutOrphans([null, same, also, other])).toEqual([other]);
    expect(withoutOrphans([other, null, same, plan, also])).toEqual([other, plan, also]);
  });
  it("drops one that opens a list", () => {
    expect(withoutOrphans([same, other])).toEqual([other]);
    expect(withoutOrphans([])).toEqual([]);
  });
});
