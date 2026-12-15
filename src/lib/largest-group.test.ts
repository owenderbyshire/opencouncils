import { describe, expect, it } from "vitest";
import { largestGroup } from "./largest-group";
import { NO_PARTY } from "./seats";

const row = (partyId: string | null, seats: number, label: string | null = null) => ({ partyId, label, seats });

describe("largestGroup", () => {
  it("says a majority only when the group has more than half the councillors listed", () => {
    expect(largestGroup([row("lab", 64), row("green", 20), row("reform", 7), row("ld", 4), row("ind", 1)])).toEqual({
      partyId: "lab",
      label: null,
      seats: 64,
      total: 96,
      majority: true,
    });
    expect(largestGroup([row("lab", 5), row("con", 4), row("ld", 1)])?.majority).toBe(false);
    expect(largestGroup([row("lab", 5), row("con", 5)])).toBeNull();
  });

  it("keeps a local group's own name and counts each group by itself", () => {
    expect(largestGroup([row(null, 12, "Residents Association"), row("con", 8), row("ind", 4)])).toMatchObject({
      partyId: null,
      label: "Residents Association",
      seats: 12,
      total: 24,
      majority: false,
    });
  });

  it("says nothing when no party is recorded for anyone", () => {
    expect(largestGroup([row(null, 56, NO_PARTY)])).toBeNull();
    expect(largestGroup([])).toBeNull();
  });
});
