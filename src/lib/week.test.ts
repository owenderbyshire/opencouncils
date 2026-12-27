import { describe, expect, it } from "vitest";
import { pickForWeek, type Due } from "./week";

const due = (councilId: string, date: string, n: number, startTime: string | null = "10:00"): Due => ({ councilId, date, startTime, n, items: Array.from({ length: n }, (_, i) => `Item ${i + 1}`) });
const ids = (list: Due[]) => list.map((m) => m.councilId);

describe("the week's main meetings on the front page", () => {
  it("fills a quiet week with meetings that have nothing to show yet", () => {
    const week = [due("dover", "2026-12-29", 0), due("kent", "2026-12-28", 3), due("bury", "2026-12-28", 0), due("hull", "2026-12-31", 0, null)];
    expect(ids(pickForWeek(week, 8))).toEqual(["bury", "kent", "dover", "hull"]);
  });

  it("covers every day of a full week, each day's fullest agenda first", () => {
    const monday = ["a1", "a2", "a3", "a4", "a5"].map((id, i) => due(id, "2026-01-12", 5 - i));
    const tuesday = ["b1", "b2", "b3"].map((id, i) => due(id, "2026-01-13", 9 - i));
    const later = [due("c1", "2026-01-14", 1), due("d1", "2026-01-15", 1), due("e1", "2026-01-16", 1), due("f1", "2026-01-17", 1)];
    expect(ids(pickForWeek([...tuesday, ...later, ...monday], 8))).toEqual(["a1", "a2", "b1", "b2", "c1", "d1", "e1", "f1"]);
  });

  it("lists a council's other meetings only where there is room", () => {
    const week = [due("kent", "2026-12-28", 0, "09:00"), due("kent", "2026-12-29", 4), due("kent", "2026-12-30", 1), due("bury", "2026-12-28", 0)];
    expect(pickForWeek(week, 2).map((m) => [m.councilId, m.date])).toEqual([["bury", "2026-12-28"], ["kent", "2026-12-29"]]);
    expect(pickForWeek(week, 8)).toHaveLength(4);
  });

  it("takes business before a bare name, whatever the day", () => {
    const week = [due("bare", "2026-01-12", 0), due("x", "2026-01-13", 1), due("y", "2026-01-13", 2)];
    expect(ids(pickForWeek(week, 2))).toEqual(["x", "y"]);
  });
});
