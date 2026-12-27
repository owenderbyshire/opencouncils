import { describe, expect, it } from "vitest";
import { briefOrder, largestFact, outOfStep, seatsFact } from "./council-briefs";

describe("seatsFact", () => {
  it("counts by party, as the chamber diagram does, and names empty seats", () => {
    expect(
      seatsFact(
        "Rhondda Cynon Taf",
        [
          { partyId: "lab", label: null, seats: 55 },
          { partyId: "pc", label: null, seats: 8 },
          { partyId: "ind", label: null, seats: 8 },
          { partyId: "con", label: null, seats: 2 },
          { partyId: "green", label: null, seats: 1 },
        ],
        75,
      ),
    ).toBe("Rhondda Cynon Taf Council has 75 seats. By party or group: Labour 55, Plaid Cymru 8, Green 1, Independent 8, Conservative 2. 1 seat has no councillor listed.");
  });
  it("keeps a local group's own name", () => {
    expect(
      seatsFact(
        "Merthyr Tydfil",
        [
          { partyId: "lab", label: null, seats: 15 },
          { partyId: "ind", label: null, seats: 13 },
          { partyId: null, label: "Dowlais and Pant Community Independents", seats: 2 },
        ],
        30,
      ),
    ).toBe("Merthyr Tydfil Council has 30 seats. By party or group: Labour 15, Independent 13, Dowlais and Pant Community Independents 2.");
  });
  it("says so when the council's list gives no parties", () => {
    expect(seatsFact("Wrexham", [{ partyId: null, label: "No party recorded", seats: 56 }], 56)).toBe(
      "Wrexham Council lists 56 councillors. Its list gives no party for them.",
    );
  });
});

describe("largestFact", () => {
  it("says who has a majority of the seats, the empty ones too", () => {
    expect(largestFact([{ partyId: "lab", label: null, seats: 55 }, { partyId: "con", label: null, seats: 20 }])).toBe("Labour has a majority, with 55 of the 75 seats.");
    expect(largestFact([{ partyId: "con", label: null, seats: 28 }, { partyId: "lab", label: null, seats: 27 }], 56)).toBe("The Conservatives are the largest group, with 28 of the 56 seats and no majority.");
  });
  it("says when the largest group has no majority", () => {
    expect(largestFact([{ partyId: "ind", label: null, seats: 20 }, { partyId: "con", label: null, seats: 18 }, { partyId: "ld", label: null, seats: 10 }])).toBe(
      "Independent councillors are the largest group, with 20 of the 48 seats and no majority.",
    );
  });
  it("names two groups that are level", () => {
    expect(largestFact([{ partyId: "lab", label: null, seats: 20 }, { partyId: "con", label: null, seats: 20 }, { partyId: "green", label: null, seats: 1 }])).toBe(
      "Labour and the Conservatives are level as the largest groups, with 20 of the 41 seats each.",
    );
  });
  it("calls no group the largest where the council gives most councillors no party", () => {
    expect(largestFact([{ partyId: "lab", label: null, seats: 7 }, { partyId: null, label: "No party recorded", seats: 118 }])).toBe("The council's own list gives no party for 118 of its 125 councillors.");
  });
});

describe("briefOrder", () => {
  it("writes councils with no overview first, then the oldest, the busiest first among equals", () => {
    expect(
      briefOrder([
        { id: "a", records: 90, last: "2026-12" },
        { id: "b", records: 10, last: null },
        { id: "c", records: 40, last: "2026-11" },
        { id: "d", records: 30, last: null },
        { id: "e", records: 60, last: "2026-11" },
      ]),
    ).toEqual(["d", "b", "e", "c", "a"]);
  });
  it("puts one whose seats have changed before all of them", () => {
    expect(
      briefOrder([
        { id: "a", records: 90, last: null },
        { id: "b", records: 10, last: "2026-12", stale: true },
        { id: "c", records: 40, last: "2026-11" },
      ]),
    ).toEqual(["b", "a", "c"]);
  });
});

describe("outOfStep", () => {
  const today = "Exampleton Council has 46 seats. By party or group: Conservative 14, Labour 12, Liberal Democrat 20. The Liberal Democrats are the largest group, with 20 of the 46 seats and no majority.";
  it("sees that a seat has changed hands since the overview was written", () => {
    expect(outOfStep(today, "Any words.", today)).toBe(false);
    expect(outOfStep(today.replace("Labour 12", "Labour 13"), "Any words.", today)).toBe(true);
  });
  it("goes by the figures in an overview from before that was kept", () => {
    expect(outOfStep(undefined, "The Liberal Democrats are the largest group with 20 of 46 seats.", today)).toBe(false);
    expect(outOfStep(undefined, "The Liberal Democrats are the largest group with 21 of the 47 seats.", today)).toBe(true);
    expect(outOfStep(undefined, "On 2 December 3 councillors joined a group.", today)).toBe(false);
  });
  it("leaves an overview alone on a night when the council's list can't be counted", () => {
    expect(outOfStep(today, null, "")).toBe(false);
  });
});
