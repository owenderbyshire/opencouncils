import { describe, expect, it } from "vitest";
import { balanceOf } from "./largest-group";
import { NO_PARTY } from "./seats";

const row = (partyId: string | null, seats: number, label: string | null = null) => ({ partyId, label, seats });

describe("balanceOf", () => {
  it("says a majority only when the group has more than half the councillors listed", () => {
    expect(balanceOf([row("lab", 64), row("green", 20), row("reform", 7), row("ld", 4), row("ind", 1)])).toEqual({
      kind: "largest",
      partyId: "lab",
      label: null,
      seats: 64,
      total: 96,
      majority: true,
    });
    expect(balanceOf([row("lab", 5), row("con", 4), row("ld", 1)])).toMatchObject({ kind: "largest", partyId: "lab", majority: false });
  });

  it("counts a majority of all the seats, the empty ones too", () => {
    // 28 of the 55 councillors listed is more than half of them, and exactly half of a council of 56.
    const rows = [row("lab", 28), row("con", 27)];
    expect(balanceOf(rows)).toMatchObject({ seats: 28, total: 55, majority: true });
    expect(balanceOf(rows, 56)).toMatchObject({ kind: "largest", seats: 28, total: 56, majority: false });
    // A size smaller than the list is out of date, and is passed over.
    expect(balanceOf(rows, 50)).toMatchObject({ total: 55, majority: true });
  });

  it("keeps a local group's own name and counts each group by itself", () => {
    expect(balanceOf([row(null, 12, "Residents Association"), row("con", 8), row("ind", 4)])).toMatchObject({
      kind: "largest",
      partyId: null,
      label: "Residents Association",
      seats: 12,
      total: 24,
      majority: false,
    });
  });

  it("never takes councillors in no group for one", () => {
    // Pembrokeshire lists 15 as "Not affiliated to any group": were they more than any group, they still wouldn't be the largest.
    expect(balanceOf([row("ind", 18), row(null, 25, "Not affiliated to any group"), row("con", 13)])).toMatchObject({ kind: "largest", partyId: "ind", seats: 18, total: 56 });
    expect(balanceOf([row("con", 7), row("lab", 7), row(null, 9, "Non-aligned")])).toMatchObject({ kind: "level", seats: 7, total: 23 });
    expect(balanceOf([row(null, 9, "Ungrouped")])).toBeNull();
  });

  it("names the groups that are level at the top", () => {
    // Barnet, December 2026.
    expect(balanceOf([row("lab", 31), row("green", 1), row("con", 31)])).toEqual({
      kind: "level",
      groups: [
        { partyId: "lab", label: null },
        { partyId: "con", label: null },
      ],
      seats: 31,
      total: 63,
    });
    // Independents aren't a group, so they can't be level with one.
    expect(balanceOf([row("ind", 10), row("con", 10), row("ld", 4)])).toBeNull();
  });

  it("calls no group the largest when councillors listed without a party could change it", () => {
    // The City of London and West Lancashire, December 2026.
    expect(balanceOf([row("lab", 7), row(null, 118, NO_PARTY)])).toEqual({ kind: "unrecorded", seats: 118, total: 125 });
    expect(balanceOf([row("lab", 12), row("con", 12), row(null, 11, "Our West Lancashire Party"), row("reform", 7), row("ind", 1), row(null, 1, NO_PARTY)])).toBeNull();
    // One such councillor makes no difference to a lead of eight.
    expect(balanceOf([row("lab", 16), row("con", 8), row("reform", 8), row(null, 1, NO_PARTY)])).toMatchObject({ kind: "largest", partyId: "lab" });
  });

  it("says nothing when no party is recorded for anyone", () => {
    expect(balanceOf([row(null, 56, NO_PARTY)])).toBeNull();
    expect(balanceOf([])).toBeNull();
  });
});
