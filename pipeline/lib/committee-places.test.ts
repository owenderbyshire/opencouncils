import { describe, expect, it } from "vitest";
import { everyoneIsDue, listsOf, type PlacesRead } from "./committee-places";

const person = (id: number, more: Partial<{ partyLabel: string; groupLabel: string; keyPosts: string[] }> = {}) => ({ id, partyLabel: "Labour", groupLabel: "", keyPosts: [], ...more });

describe("listsOf", () => {
  const as = listsOf([person(1), person(2)], [10, 11]);

  it("doesn't mind the order councillors and committees come in", () => {
    expect(listsOf([person(2), person(1)], new Set([11, 10]))).toBe(as);
  });

  it("changes when somebody comes or goes, takes a post or changes party, and when a committee does", () => {
    const others = [
      listsOf([person(1)], [10, 11]),
      listsOf([person(1), person(2), person(3)], [10, 11]),
      listsOf([person(1), person(2, { keyPosts: ["Leader of the Council"] })], [10, 11]),
      listsOf([person(1), person(2, { partyLabel: "Independent" })], [10, 11]),
      listsOf([person(1), person(2, { groupLabel: "Example Alliance" })], [10, 11]),
      listsOf([person(1), person(2)], [10, 11, 12]),
      listsOf([person(1), person(2)], [10]),
    ];
    expect(others).not.toContain(as);
    expect(new Set(others).size).toBe(others.length);
  });
});

describe("everyoneIsDue", () => {
  const last: PlacesRead = { day: "2027-03-09", lists: "as they were", unread: [] };
  const tonight = { day: "2027-03-10", lists: "as they were", itsTurn: false };

  it("leaves a council alone between its turns", () => {
    expect(everyoneIsDue(last, tonight)).toBe(false);
    expect(everyoneIsDue(last, { ...tonight, day: "2027-03-11" })).toBe(false);
  });

  it("asks on its turn, when its lists have changed, and after a turn that was missed", () => {
    expect(everyoneIsDue(last, { ...tonight, itsTurn: true })).toBe(true);
    expect(everyoneIsDue(last, { ...tonight, lists: "changed" })).toBe(true);
    expect(everyoneIsDue(last, { ...tonight, day: "2027-03-12" })).toBe(true);
  });

  it("asks every night until it has gone well once", () => {
    expect(everyoneIsDue(null, tonight)).toBe(true);
    expect(everyoneIsDue({ ...last, day: null }, tonight)).toBe(true);
  });
});
