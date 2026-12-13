import { describe, expect, it } from "vitest";
import { changedMoment, cursorOf, cutPage, EXPORT_PAGE, EXPORT_PAGE_MAX, exportSize, parseCursor } from "@/lib/meetings-export";

describe("the bulk list of meetings", () => {
  it("reads a cursor and refuses anything that is not one", () => {
    expect(parseCursor("cardiff/1234")).toEqual({ council: "cardiff", id: 1234 });
    expect(parseCursor(cursorOf({ council: "newcastle-upon-tyne", id: 7 }))).toEqual({ council: "newcastle-upon-tyne", id: 7 });
    for (const bad of [null, undefined, "", "cardiff", "cardiff/", "/12", "cardiff/12a", "Cardiff/12", "cardiff/12/3", "cardiff/1; drop table meetings"]) {
      expect(parseCursor(bad)).toBeNull();
    }
  });

  it("keeps the page size inside its limits", () => {
    expect(exportSize(null)).toBe(EXPORT_PAGE);
    expect(exportSize("0")).toBe(EXPORT_PAGE);
    expect(exportSize("abc")).toBe(EXPORT_PAGE);
    expect(exportSize("25")).toBe(25);
    expect(exportSize("100000")).toBe(EXPORT_PAGE_MAX);
  });

  it("says the list goes on when the query filled its page", () => {
    const found = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(cutPage(found, 3)).toEqual({ rows: found, more: true });
    expect(cutPage(found, 4)).toEqual({ rows: found, more: false });
    expect(cutPage([], 4)).toEqual({ rows: [], more: false });
  });

  it("cuts a heavy page short, never below one meeting, and says more follows", () => {
    const heavy = (id: number) => ({ id, minute: "x".repeat(1000) });
    const found = [heavy(1), heavy(2), heavy(3)];
    const two = cutPage(found, 10, 2100);
    expect(two.rows.map((r) => r.id)).toEqual([1, 2]);
    expect(two.more).toBe(true);
    const one = cutPage(found, 10, 10);
    expect(one.rows.map((r) => r.id)).toEqual([1]);
    expect(one.more).toBe(true);
  });

  it("reads a moment to ask for changes from, and nothing else", () => {
    expect(changedMoment("2026-12-01T05:00:00Z")).toBe("2026-12-01T05:00:00.000Z");
    expect(changedMoment("2026-12-01T05:00:00.123+01:00")).toBe("2026-12-01T04:00:00.123Z");
    expect(changedMoment("2026-12-01")).toBe("2026-12-01T00:00:00.000Z");
    for (const bad of [null, undefined, "", "yesterday", "2026-13-01", "2026-12-01T25:00:00Z", "1999-12-31", "2026-12-01'; drop table meetings"]) {
      expect(changedMoment(bad)).toBeNull();
    }
  });
});
