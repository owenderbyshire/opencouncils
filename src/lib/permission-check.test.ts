import { describe, expect, it } from "vitest";
import { applicationFee, permissionCheck, type Project } from "./permission-check";

const small: Project = { house: "semi", work: "rear", depth: 3, back: 9, width: 45, volume: 35, height: 3.5, near: false, front: false, protected: false, listed: false, removed: false };
const says = (change: Partial<Project>) => permissionCheck({ ...small, ...change }).title;

const FREE = "You probably don't need permission";
const NEEDED = "You will probably need permission";
const NEIGHBOURS = "You need a neighbour check first";

// The limits are those of the Government's technical guidance, read on 24 December 2026.
describe("whether a home project needs permission", () => {
  it("allows a rear extension up to its limit, asks the neighbours up to twice as far, then wants an application", () => {
    expect([3, 3.1, 6, 6.1].map((depth) => says({ depth }))).toEqual([FREE, NEIGHBOURS, NEIGHBOURS, NEEDED]);
    expect([4, 4.1, 8, 8.1].map((depth) => says({ house: "detached", depth }))).toEqual([FREE, NEIGHBOURS, NEIGHBOURS, NEEDED]);
    expect([3, 3.1].map((depth) => says({ depth, protected: true }))).toEqual([FREE, NEEDED]);
    expect(says({ height: 4.1 })).toBe(NEEDED);
  });
  it("holds two storeys to 3 metres, 7 from the back boundary", () => {
    const two = { work: "rear-two" } as const;
    expect([{ depth: 3, back: 7 }, { depth: 3.1, back: 7 }, { depth: 3, back: 6.9 }, { depth: 3, back: 7, protected: true }].map((x) => says({ ...two, ...x }))).toEqual([FREE, NEEDED, NEEDED, NEEDED]);
  });
  it("holds a side extension to half the house, and none in a protected area", () => {
    expect([{ width: 50 }, { width: 51 }, { protected: true }, { front: true }].map((x) => says({ work: "side", ...x }))).toEqual([FREE, NEEDED, NEEDED, NEEDED]);
  });
  it("holds a loft to 40 cubic metres in a terrace and 50 elsewhere", () => {
    expect([40, 41].map((volume) => says({ work: "loft", house: "terraced", volume }))).toEqual([FREE, NEEDED]);
    expect([50, 51].map((volume) => says({ work: "loft", volume }))).toEqual([FREE, NEEDED]);
  });
  it("holds a garden building to 2.5 metres near a boundary, and allows none by a listed building", () => {
    expect([{ near: true, height: 2.5 }, { near: true, height: 2.6 }, { height: 4 }, { height: 4.1 }, { height: 2, listed: true }].map((x) => says({ work: "outbuilding", ...x }))).toEqual([FREE, NEEDED, FREE, NEEDED, NEEDED]);
  });
  it("gives a flat, or a house whose rights were removed, no such rights", () => {
    expect([{ house: "flat" } as const, { removed: true }].map(says)).toEqual([NEEDED, NEEDED]);
  });
  it("sends the owner of a listed house to whoever decides, by its name", () => {
    expect(permissionCheck({ ...small, listed: true }, "park authority").title).toBe("Speak to the park authority first");
  });
  it("gives no answer until every size it asks for is filled in", () => {
    expect(says({ depth: NaN })).toBe("Fill in the sizes");
    expect(says({ volume: NaN })).toBe(FREE);
  });
});

it("works out the fee for new homes as the table of 8 December 2026 does", () => {
  expect([1, 9, 10, 49, 50, 100].map(applicationFee)).toEqual([752, 6_768, 8_180, 40_082, 40_318, 52_118]);
  expect(applicationFee(5000)).toBe(513_512);
});
