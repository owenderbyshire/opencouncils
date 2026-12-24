import { describe, expect, it } from "vitest";
import { misplacedLines, placeLines, printedNumber, readings, type NumberedItem } from "./item-numbers";

/** Part of a real agenda (Blackburn with Darwen's Executive Board, 10 December 2026): headings with no number put the council's count behind ours. */
const agenda: NumberedItem[] = [
  { id: 101, seq: 1, number: "1", title: "Welcome and Apologies", text: "Apologies were received from one member." },
  { id: 102, seq: 2, number: null, title: "Leader", text: null },
  {
    id: 103,
    seq: 3,
    number: "2",
    title: "Corporate Plan Performance, Quarter 2 2026/27",
    text: "RESOLVED – That the Executive Board notes the performance measures in the Corporate Plan at the end of the second quarter, and the actions for those behind target.",
  },
  {
    id: 104,
    seq: 4,
    number: "3",
    title: "Tour de France 2027",
    text: "RESOLVED – That the Executive Board approves the plans for the Grand Depart, including road closures, volunteers and a cultural programme for schools.",
  },
  { id: 105, seq: 5, number: null, title: "Digital & Customer Services", text: null },
  {
    id: 106,
    seq: 6,
    number: "4",
    title: "Wireless Infrastructure Update",
    text: "RESOLVED – That the completion of the wireless network upgrade across council buildings is noted, together with the saving on maintenance.",
  },
];

const performance = "Corporate Plan performance at the end of Quarter 2. The Executive Board noted the performance measures and the actions for those behind target.";
const tour = "Preparations for the Tour de France 2027 Grand Depart. The Executive Board approved the plans, including road closures, volunteers and a cultural programme for schools.";
const wireless = "Council wireless network upgrade completed. The Board noted the completion of the upgrade across council buildings and the saving on maintenance.";

const ids = (lines: { item: number; text: string }[], items = agenda) => placeLines(lines, items).items.map((i) => i?.id ?? null);

describe("the council's own number for an item", () => {
  it("is read when it is a plain one", () => {
    expect(["9", "9.", "(9)", "A9", " 12 "].map(printedNumber)).toEqual([9, 9, 9, 9, 12]);
  });
  it("is not taken from a sub-number, an application's reference or nothing", () => {
    expect(["4.2", "25/01234/FUL", "", null, "i"].map(printedNumber)).toEqual([null, null, null, null, null]);
  });
  it("gives no second reading when two items share it", () => {
    const twice = [...agenda, { id: 107, seq: 7, number: "2a", title: "Annex", text: null }];
    expect(readings(2, agenda).printed?.id).toBe(103);
    expect(readings(2, twice).printed).toBeNull();
  });
});

describe("placing a reply's lines", () => {
  it("leaves lines that use our numbers where they are", () => {
    const p = placeLines([{ item: 3, text: performance }, { item: 4, text: tour }, { item: 6, text: wireless }], agenda);
    expect(p).toMatchObject({ moved: 0, slipped: false });
    expect(p.items.map((i) => i?.id)).toEqual([103, 104, 106]);
  });
  it("moves lines that used the council's numbers to the items they are about", () => {
    const p = placeLines([{ item: 2, text: performance }, { item: 3, text: tour }, { item: 4, text: wireless }], agenda);
    expect(p).toMatchObject({ moved: 3, slipped: true });
    expect(p.items.map((i) => i?.id)).toEqual([103, 104, 106]);
  });
  it("keeps a line of the same reply that used our number", () => {
    expect(ids([{ item: 2, text: performance }, { item: 3, text: tour }, { item: 6, text: wireless }])).toEqual([103, 104, 106]);
  });
  it("needs less to move a short line once the reply has slipped, and leaves out one that fits neither", () => {
    const short = "Wireless upgrade noted.";
    expect(ids([{ item: 4, text: short }])).toEqual([104]);
    expect(ids([{ item: 3, text: tour }, { item: 4, text: short }])).toEqual([104, 106]);
    expect(ids([{ item: 3, text: tour }, { item: 4, text: "Left for another day." }])).toEqual([104, null]);
  });
  it("doesn't move a line on a few shared words", () => {
    expect(placeLines([{ item: 3, text: "Performance noted. The plans are behind target in schools." }], agenda)).toMatchObject({ moved: 0, slipped: false });
  });
  it("finds an item by the council's number when we count none that high", () => {
    const runsOn = agenda.map((i, n) => ({ ...i, number: String(45 + n) }));
    expect(ids([{ item: 47, text: performance }, { item: 48, text: tour }], runsOn)).toEqual([103, 104]);
  });
  it("gives nothing for a number that is on neither count", () => {
    expect(ids([{ item: 30, text: tour }])).toEqual([null]);
  });
});

describe("stored summaries", () => {
  it("counts the lines that are plainly about another item", () => {
    expect(misplacedLines([{ itemId: 102, text: performance }, { itemId: 103, text: tour }, { itemId: 106, text: wireless }], agenda)).toBe(2);
    expect(misplacedLines([{ itemId: 103, text: performance }, { itemId: 104, text: tour }, { itemId: 999, text: tour }], agenda)).toBe(0);
  });
});
