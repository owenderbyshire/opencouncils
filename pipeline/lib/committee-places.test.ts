import { describe, expect, it } from "vitest";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { everyoneIsDue, itsTurn, listsOf, placesLine, TURN_DAYS, type PlacesRead } from "./committee-places";
import { addDays } from "./util";

const person = (id: number, more: Partial<{ name: string; partyLabel: string; groupLabel: string; keyPosts: string[] }> = {}) => ({
  id,
  name: `Councillor Example Person${id}`,
  partyLabel: "Labour",
  groupLabel: "",
  keyPosts: [],
  ...more,
});

describe("listsOf", () => {
  const as = listsOf([person(1), person(2)], [10, 11]);

  it("doesn't mind the order councillors and committees come in", () => {
    expect(listsOf([person(2), person(1)], new Set([11, 10]))).toBe(as);
  });

  it("changes when somebody comes or goes, takes a post, is named otherwise or changes party, and when a committee does", () => {
    const others = [
      listsOf([person(1)], [10, 11]),
      listsOf([person(1), person(2), person(3)], [10, 11]),
      listsOf([person(1), person(2, { keyPosts: ["Leader of the Council"] })], [10, 11]),
      listsOf([person(1), person(2, { name: "Councillor Example Person2 (Leader)" })], [10, 11]),
      listsOf([person(1), person(2, { partyLabel: "Independent" })], [10, 11]),
      listsOf([person(1), person(2, { groupLabel: "Example Alliance" })], [10, 11]),
      listsOf([person(1), person(2)], [10, 11, 12]),
      listsOf([person(1), person(2)], [10]),
    ];
    expect(others).not.toContain(as);
    expect(new Set(others).size).toBe(others.length);
  });
});

describe("placesLine", () => {
  it("minds a committee and a role, and neither the order nor a committee given twice", () => {
    const as = placesLine([
      { committeeId: 10, roleRaw: "Leader" },
      { committeeId: 11, roleRaw: "Member" },
    ]);
    expect(
      placesLine([
        { committeeId: 11, roleRaw: "Member" },
        { committeeId: 10, roleRaw: "Leader" },
        { committeeId: 10, roleRaw: "Member" },
      ]),
    ).toBe(as);
    expect(placesLine([{ committeeId: 10, roleRaw: "Leader" }])).not.toBe(as);
    expect(
      placesLine([
        { committeeId: 10, roleRaw: "Member" },
        { committeeId: 11, roleRaw: "Member" },
      ]),
    ).not.toBe(as);
  });
});

describe("itsTurn", () => {
  it("comes one night in three for every council, with about a third of them each night", () => {
    const nights = [0, 1, 2].map((n) => addDays("2027-01-01", n));
    for (const c of ACTIVE_COUNCILS) expect(nights.filter((day) => itsTurn(c.id, day))).toHaveLength(1);
    for (const day of nights) {
      const share = ACTIVE_COUNCILS.filter((c) => itsTurn(c.id, day)).length / ACTIVE_COUNCILS.length;
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.42);
    }
  });
});

describe("everyoneIsDue", () => {
  const council = "bolton";
  const turn = [0, 1, 2].map((n) => addDays("2027-03-10", n)).find((day) => itsTurn(council, day))!;
  const last: PlacesRead = { day: turn, lists: "as they were", again: false, unread: [] };
  const on = (n: number, lists = "as they were") => ({ council, day: addDays(turn, n), lists });

  it("leaves a council's ordinary places alone between its turns", () => {
    expect([1, 2, 3].map((n) => everyoneIsDue(last, on(n)))).toEqual([false, false, true]);
  });

  it("asks when its lists have changed, once more after a change, and on the first night", () => {
    expect(everyoneIsDue(last, on(1, "changed"))).toBe(true);
    expect(everyoneIsDue({ ...last, again: true }, on(1))).toBe(true);
    expect(everyoneIsDue(null, on(1))).toBe(true);
  });

  it("makes up a turn that was missed", () => {
    expect(everyoneIsDue(last, on(TURN_DAYS + 1))).toBe(true);
    // Two nights after everyone was asked about, and three, on a night that isn't the council's turn.
    expect(everyoneIsDue({ ...last, day: addDays(turn, -1) }, on(1))).toBe(false);
    expect(everyoneIsDue({ ...last, day: addDays(turn, -2) }, on(1))).toBe(true);
  });
});
