import { describe, expect, it } from "vitest";
import { asOfToday, type CouncilBriefContent } from "./council-brief";

const brief = (watch: Array<{ en: string; sources: string[] }>): CouncilBriefContent => ({
  summary: null,
  priorities: [],
  recent: [],
  watch: watch.map((w) => ({ ...w, cy: w.en })),
  recordsFrom: "2026-08-07",
  sources: [
    { id: "u1", kind: "upcoming", title: "Agenda item", url: null, meetingId: 1, date: "2026-11-10" },
    { id: "u2", kind: "upcoming", title: "Agenda item", url: null, meetingId: 2, date: "2026-12-03" },
    { id: "r1", kind: "record", title: "Minutes", url: null, meetingId: 3, date: "2026-09-24" },
  ],
});

describe("an overview as it reads on a later day", () => {
  const written = "2026-10-20";
  const left = (en: string, sources: string[], today: string) => asOfToday(brief([{ en, sources }]), today, written).watch.length;

  it("drops a point to watch once its meetings have passed", () => {
    expect(left("The committee is due to look at parking.", ["u1"], "2026-11-12")).toBe(0);
    expect(left("The committee is due to look at parking.", ["u1", "r1"], "2026-11-12")).toBe(0);
  });
  it("keeps it while a meeting is today or still to come", () => {
    expect(left("The committee is due to look at parking.", ["u1"], "2026-11-10")).toBe(1);
    expect(left("The committee is due to look at parking.", ["u1", "u2"], "2026-11-12")).toBe(1);
  });
  it("goes by the days its words name too, whatever it cites", () => {
    const point = "The consultation on the new library runs until 22 January 2027.";
    expect(left(point, ["r1"], "2027-01-22")).toBe(1);
    expect(left(point, ["r1"], "2027-01-23")).toBe(0);
    expect(left("The committee looks at the budget on 10 November, and the council sets it in March.", ["u1", "r1"], "2026-11-12")).toBe(1);
  });
  it("keeps a point with no day still to come when it was written", () => {
    expect(left("Auditors said in May 2026 that the plan to close the gap was unclear.", ["r1"], "2027-02-01")).toBe(1);
    expect(left("A new leader is to be chosen.", ["r1"], "2027-02-01")).toBe(1);
  });
  it("drops a point that leans on one that has gone", () => {
    const c = brief([
      { en: "The Cabinet meets on 10 November to set fees.", sources: ["u1"] },
      { en: "The same meeting looks at a new school.", sources: ["r1"] },
      { en: "The council's plan for housing is due in March.", sources: ["r1"] },
    ]);
    expect(asOfToday(c, "2026-11-01", written).watch).toHaveLength(3);
    expect(asOfToday(c, "2026-11-12", written).watch.map((p) => p.en)).toEqual(["The council's plan for housing is due in March."]);
  });
});
