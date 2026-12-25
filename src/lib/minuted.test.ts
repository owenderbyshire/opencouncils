import { describe, expect, it } from "vitest";
import { businessMinuted, isAside, isBlankForm } from "./minuted";

const FORM = "RESOLVED that the minutes of the meeting of XXXX held on XXXX be agreed and signed as a correct record.";
const item = (title: string, minutes: string | null = null) => ({ title, minutes });

describe("a form nobody has filled in", () => {
  it("is told by its blanks", () => {
    expect(isBlankForm(FORM)).toBe(true);
    expect(isBlankForm("Councillor … was appointed Convener.")).toBe(true);
    expect(isBlankForm("The licence was granted for [xx] months.")).toBe(true);
  });
  it("isn't a minute with words in it, however short", () => {
    expect(isBlankForm("The report was noted.")).toBe(false);
    // A quotation cut short, and a road's number.
    expect(isBlankForm("Members asked about “the crossing…” and the A6XX.")).toBe(false);
  });
  it("isn't a long minute that kept one blank", () => {
    expect(isBlankForm(`${"The Committee heard from three residents and agreed to visit the site. ".repeat(8)}The visit is on XX March.`)).toBe(false);
  });
});

describe("whether a meeting's business was minuted", () => {
  it("takes a minute under any item of business", () => {
    expect(businessMinuted([item("Apologies", "None."), item("Budget 2027/28", "RESOLVED that the budget be approved."), item("Winter plan")])).toBe(true);
  });
  it("doesn't take the routine items alone, or the public's questions", () => {
    expect(businessMinuted([item("Apologies for absence", "There were none."), item("Declarations of interest", "None were made."), item("Budget 2027/28")])).toBe(false);
    expect(businessMinuted([item("Public Questions and Statements", "A resident asked about the airport."), item("Budget 2027/28")])).toBe(false);
    expect(businessMinuted([item("Decision Records from the last meeting", "Noted."), item("Winter plan")])).toBe(false);
  });
  it("doesn't take a blank form for a minute", () => {
    expect(businessMinuted([item("Minutes of the last meeting", FORM), item("Work programme")])).toBe(false);
    expect(businessMinuted([item("Budget 2027/28", "RESOLVED that XXXX be approved.")])).toBe(false);
  });
  it("counts a meeting with nothing but routine business as minuted once that is", () => {
    const routine = [item("Appointment of Chairman", "Councillor A. Sample was elected."), item("Declarations of interest"), item("Exclusion of the press and public", "RESOLVED that the public be excluded.")];
    expect(businessMinuted(routine)).toBe(true);
    expect(businessMinuted(routine.map((i) => item(i.title)))).toBe(false);
  });
  it("knows the whole meeting's minutes entered under its first item", () => {
    expect(businessMinuted([item("Apologies", "The Board discussed the town deal and agreed the next steps. ".repeat(40)), item("Town deal")])).toBe(true);
  });
  it("holds nothing where there are no items or no words", () => {
    expect(businessMinuted([])).toBe(false);
    expect(businessMinuted([item("Budget"), item("Petitions")])).toBe(false);
  });
});

describe("what a meeting hears and what it does about itself", () => {
  it.each([
    "Petitions",
    "Petition: a crossing for Sample Lane",
    "Deputations",
    "Statement of the Leader of the Council",
    "Statements from Members",
    "Leader's Announcements",
    "Questions from Councillors",
    "Decision Notice",
    "Resolution to consider in private",
    "Local Review Body: outline procedure",
    "Item 3: Public participation",
  ])("is %s", (title) => expect(isAside(title)).toBe(true));
  it.each([
    "Budget 2027/28",
    "Petitions Scheme",
    "Statement of Accounts 2025/26",
    "Statement of Community Involvement",
    "Appointment of Chairs and Deputy Chairs of the area panels",
    "Planning statement for Sample Road",
    "Local Review Body: 12 Sample Road",
  ])("isn't %s", (title) => expect(isAside(title)).toBe(false));
});
