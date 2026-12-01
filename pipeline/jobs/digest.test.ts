import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { compose } = await import("./digest");

const base = { id: "kent", name: "Kent", decided: [], coming: [] };
const plan = { title: "Library opening hours", due: "2027-01-14", monthOnly: false, makers: "Cabinet", isKey: true, url: "https://example.org/issue/1" };

describe("digest forward plan", () => {
  it("lists planned decisions for a monitored council", () => {
    const m = compose("en", "r1", "2026-12-06", "2026-12-12", [{ ...base, planned: [plan, { ...plan, title: "Bus shelters", due: "2027-02-01", monthOnly: true, isKey: false }] }], []);
    expect(m.text).toContain("Decisions planned");
    expect(m.text).toContain("Library opening hours");
    expect(m.text).toContain("Due Thursday 14 January. Decided by Cabinet. Key decision");
    expect(m.text).toMatch(/Due February 2027/);
    expect(m.text).toContain("two or more wards");
  });

  it("leaves the section out without a monitor or when the plan is empty", () => {
    expect(compose("en", "r1", "2026-12-06", "2026-12-12", [base], []).text).not.toContain("Decisions planned");
    expect(compose("en", "r1", "2026-12-06", "2026-12-12", [{ ...base, planned: [] }], []).text).not.toContain("Decisions planned");
  });
});

describe("digest topic watch", () => {
  it("lists planned decisions on the subject from every council", () => {
    const m = compose("en", "r1", "2026-12-06", "2026-12-12", [], [], null, [], [], [{ name: "Housing", planned: [{ ...plan, councilName: "Leeds City Council" }] }]);
    expect(m.text).toContain("HOUSING: DECISIONS PLANNED ACROSS THE UK");
    expect(m.text).toContain("Leeds City Council. Due Thursday 14 January");
  });
  it("leaves an empty watch out", () => {
    expect(compose("en", "r1", "2026-12-06", "2026-12-12", [], [], null, [], [], [{ name: "Housing", planned: [] }]).text).not.toContain("HOUSING");
  });
});
