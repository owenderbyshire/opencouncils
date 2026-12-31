import { describe, expect, it, vi } from "vitest";
import type { Section } from "../lib/letter";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { issueFor, plannedSection, stoppedSection, weeklyLetter } = await import("./digest");

type Parts = Parameters<typeof weeklyLetter>[4];
const week = (parts: Partial<Parts>) => weeklyLetter("en", "r1", "2026-12-06", "2026-12-12", { words: [], councils: [], watched: [], topics: [], ...parts });
const section = (title: string, head: string): Section => ({ title, total: 1, entries: [{ order: 1, label: "Decided", head, url: "https://example.org/1" }] });
const quiet = { decided: "nothing new", coming: "nothing new" } as const;
const plan = { councilId: "leeds", title: "Library opening hours", due: "2027-01-14", monthOnly: false, makers: "Cabinet", isKey: true, url: "https://example.org/issue/1" };

describe("the weekly email", () => {
  it("is not sent when there is nothing in it", () => {
    expect(week({ councils: [{ id: "leeds", ...quiet }], words: [{ name: "damp", part: "nothing new" }] })).toBeNull();
  });

  it("puts watched words first, then each council, then subjects", () => {
    const m = week({
      words: [{ name: "damp", part: section("“damp”", "Damp homes") }],
      councils: [
        { id: "leeds", decided: section("Decided", "Executive"), coming: section("Coming up", "Planning Panel") },
        { id: "oldham", decided: section("Decided", "Council"), coming: "nothing new" },
      ],
      topics: [{ name: "Housing", part: section("Housing", "Private landlords") }],
    })!;
    const order = ["“damp”", "LEEDS", "Executive", "Planning Panel", "OLDHAM", "YOUR SUBJECTS", "Private landlords"].map((s) => m.text.indexOf(s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
    expect(m.subject).toBe("Your councils: 6 to 12 December");
  });

  it("names both months when the week runs over the end of one", () => {
    const topics = [{ name: "Housing", part: section("Housing", "Private landlords") }];
    expect(weeklyLetter("en", "r1", "2026-11-29", "2026-12-05", { words: [], councils: [], watched: [], topics })?.subject).toBe("What you're watching for: 29 November to 5 December");
  });

  it("takes its title from the council when there is only one, and from the words and subjects when there is none", () => {
    expect(week({ councils: [{ id: "leeds", decided: section("Decided", "Executive"), coming: "nothing new" }] })?.subject).toBe("Leeds: 6 to 12 December");
    expect(week({ topics: [{ name: "Housing", part: section("Housing", "Private landlords") }] })?.subject).toBe("What you're watching for: 6 to 12 December");
  });

  it("says in one line what had nothing new, leaving out what is in the email under another heading", () => {
    const m = week({
      words: [{ name: "damp", part: section("“damp”", "Damp homes") }, { name: "zebra", part: "nothing new" }],
      councils: [{ id: "leeds", ...quiet }, { id: "oldham", ...quiet }],
      topics: [{ name: "Housing", part: "in the email already" }, { name: "Planning", part: "nothing new" }],
    })!;
    expect(m.text).toContain("Nothing new this week: “zebra”, Leeds, Oldham, Planning.");
  });
});

describe("a council that has said no to us", () => {
  it("is named once to those who follow it, with where to look instead", () => {
    const told = new Set<string>();
    const m = week({ councils: [{ id: "cornwall", decided: stoppedSection("en", "cornwall", told)!, coming: "nothing new" }, { id: "leeds", ...quiet }] })!;
    expect(m.text).toContain("CORNWALL");
    expect(m.text).toContain("We no longer read this council");
    expect(m.text).toContain("https://democracy.cornwall.gov.uk");
    expect(m.text).toContain("Nothing new this week: Leeds.");
    for (const key of m.shown) told.add(key);
    expect(stoppedSection("en", "cornwall", told)).toBeNull();
  });
});

describe("the weekly email's planned decisions", () => {
  const monitored = (list: (typeof plan)[]) => week({ councils: [{ id: "leeds", ...quiet, planned: plannedSection("en", { council: "leeds" }, list) }] })!;

  it("lists a monitored council's, with who decides and when", () => {
    const m = monitored([plan, { ...plan, title: "Bus shelters", due: "2027-02-01", monthOnly: true, isKey: false }]);
    expect(m.text).toMatch(/decisions planned/i);
    expect(m.text).toContain("Library opening hours");
    expect(m.text).toContain("Due Thursday 14 January. Decided by Cabinet. Key decision");
    expect(m.text).toMatch(/Due February 2027/);
    expect(m.text).toContain("two or more wards");
  });

  it("explains a key decision only when there is one", () => {
    expect(monitored([{ ...plan, isKey: false }]).text).not.toContain("two or more wards");
  });

  it("lists a watched subject's from every council, up to 25, with where to see the rest", () => {
    const list = Array.from({ length: 30 }, (_, n) => ({ ...plan, title: `Homes at site ${n + 1}` }));
    const m = week({ watched: [plannedSection("en", { topic: "housing" }, list)] })!;
    expect(m.text).toContain("HOUSING: DECISIONS PLANNED ACROSS THE UK");
    expect(m.text).toContain("Leeds. Due Thursday 14 January");
    expect(m.text).toContain("Homes at site 25\n");
    expect(m.text).not.toContain("Homes at site 26\n");
    expect(m.text).toContain("And 5 more.");
    expect(m.text).toContain("/forward-plans?topic=housing&makers=all");
  });
});

describe("the day the weekly email goes out", () => {
  it("is Saturday", () => {
    expect(issueFor("2026-12-19", "2026-12-12")).toBe("2026-12-19");
    expect(issueFor("2026-12-18", "2026-12-12")).toBeNull();
  });
  it("is Sunday or Monday when Saturday's haven't all gone, or its run never came", () => {
    expect(issueFor("2026-12-20", "2026-12-12")).toBe("2026-12-19");
    expect(issueFor("2026-12-21", "2026-12-12")).toBe("2026-12-19");
    expect(issueFor("2026-12-22", "2026-12-12")).toBeNull();
  });
  it("is over once they all have", () => {
    for (const day of ["2026-12-19", "2026-12-20", "2026-12-21"]) expect(issueFor(day, "2026-12-19")).toBeNull();
  });
});
