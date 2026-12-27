import { describe, expect, it, vi } from "vitest";
import type { Section } from "../lib/letter";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { alertLetter } = await import("./alerts");

const section = (title: string, total = 1): Section => ({ title, total, entries: [{ order: 1, label: "On the agenda", head: `About ${title}`, url: "https://example.org/1", key: `k:${title}` }] });
const alert = (...sections: Section[][]) => alertLetter("en", "r1", "2026-12-19", sections.map((s, n) => ({ title: `Group ${n}`, sections: s })));

describe("a same-day alert", () => {
  it("is not sent when nothing matches", () => {
    expect(alert([], [])).toBeNull();
  });
  it("names the one thing it is about, or how many and what they are on", () => {
    expect(alert([section("“damp”")])?.subject).toBe("New on OpenCouncils: About “damp”");
    expect(alert([section("“damp”", 3)], [section("Housing")])?.subject).toBe("4 new on OpenCouncils: “damp”, Housing");
    expect(alert(["a", "b", "c", "d"].map((t) => section(t)))?.subject).toBe("4 new on OpenCouncils: a, b, c, and more");
  });
  it("leaves out headings with nothing under them", () => {
    const m = alert([], [section("Housing")])!;
    expect(m.text).not.toContain("GROUP 0");
    expect(m.text).toContain("GROUP 1");
    expect(m.shown).toEqual(["k:Housing"]);
  });
});
