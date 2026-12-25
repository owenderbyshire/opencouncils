import { describe, expect, it } from "vitest";
import { deedOf, mentionsIn, nameParts, namePattern } from "./mentions";

// The forms are the councils' own, from agendas read on 25 December 2026. The names and subjects are made up.
const named = (first: string, surname: string, more: { mayor?: boolean; shared?: boolean } = {}) =>
  new RegExp(namePattern({ given: first.split(" "), surname, mayor: false, shared: false, ...more }), "iu");
const ann = named("Ann", "Example");
const kinds = (title: string, ...lines: string[]) => mentionsIn({ title, lines }, ann).map((m) => m.kind);

describe("namePattern", () => {
  const whole = (first: string, surname: string, words: string, more = {}) => new RegExp(`(?:${named(first, surname, more).source})(?![\\p{L}\\p{N}])`, "iu").test(words);
  it("finds the ways papers name a councillor", () => {
    for (const words of ["Councillor Example", "Councillor Ann Example", "Cllr. Example", "Cllr A Example", "COUNCILLOR A.EXAMPLE", "Councillor A. B. Example", "Councillor AB Example", "Cynghorydd Example", "Councillors Example, Sample and Test"])
      expect(whole("Ann", "Example", words), words).toBe(true);
  });
  it("isn't misled by a longer surname, another first name or someone with no title", () => {
    for (const words of ["Councillor Examples", "Councillor Counterexample", "Councillor Beth Example", "Ann Example, Head of Finance", "Councillor Seexample"]) expect(whole("Ann", "Example", words), words).toBe(false);
  });
  it("needs the first name or initial where another councillor has the surname", () => {
    expect(whole("Ann", "Example", "Councillor Example", { shared: true })).toBe(false);
    expect(whole("Ann", "Example", "Councillor A Example", { shared: true })).toBe(true);
    expect(whole("Ann", "Example", "Councillor B Example", { shared: true })).toBe(false);
  });
  it("knows an elected mayor by that title", () => {
    expect(whole("Ann", "Example", "proposed by Mayor Example and seconded by Councillor Sample", { mayor: true })).toBe(true);
    expect(whole("Ann", "Example", "Councillor Example", { mayor: true })).toBe(false);
  });
  it("finds the second and third of several councillors", () => {
    for (const words of ["Councillors Sample and Example", "COUNCILLORS BEN SAMPLE AND ANN EXAMPLE", "Cllrs Sample, Test and A Example", "Cynghorwyr Sample a Example"]) expect(whole("Ann", "Example", words), words).toBe(true);
    for (const words of ["Councillors Sample and Test met Ann Example", "Councillors Sample and Counterexample", "Councillors: Ann Example, Head of Finance"]) expect(whole("Ann", "Example", words), words).toBe(false);
  });
  it("finds someone with more than two names, however many of them the papers give", () => {
    for (const words of ["Councillor Mary Ann Example", "Councillor Mary Example", "Cllr M A Example", "Councillor M. Ann Example"]) expect(whole("Mary Ann", "Example", words), words).toBe(true);
    for (const words of ["Councillor De La Example", "Cllr Ann De La Example", "Councillor Example"]) expect(whole("Ann De La", "Example", words), words).toBe(true);
    expect(whole("Mary Ann", "Example", "Councillor Mary Ann Example", { shared: true })).toBe(true);
    expect(whole("Mary Ann", "Example", "Councillor Ann Example", { shared: true })).toBe(false);
  });
  it("finds a surname with an apostrophe, however it is written", () => {
    for (const words of ["Councillor O'Example", "Councillor O’Example", "Cllr Ann O`Example", "Councillor OExample"]) expect(whole("Ann", "O'Example", words), words).toBe(true);
  });
  it("ends at a surname with an accent", () => {
    expect(whole("Zoë", "Émilé", "Cllr Zoë Émilé to the Mayor")).toBe(true);
  });
});

describe("nameParts", () => {
  it("leaves out titles, honours and brackets, and keeps every name", () => {
    expect(nameParts("Ann Example")).toEqual({ given: ["Ann"], surname: "Example" });
    expect(nameParts("Dr Mary Ann Example CBE")).toEqual({ given: ["Mary", "Ann"], surname: "Example" });
    expect(nameParts("Alderman Ann O’Example (Lady)")).toEqual({ given: ["Ann"], surname: "O'Example" });
    expect(nameParts("Vacancy")).toBeNull();
  });
});

describe("deedOf", () => {
  it.each([
    ["Motions on notice", "Bus hub at the station (Proposed by Cllr Ann Example, Seconded by Cllr Ben Sample)", "motion"],
    ["Motions on notice", "Bus hub at the station (Proposed by Cllr Ben Sample, Seconded by Cllr Ann Example)", "seconded"],
    ["Notices of Motion", "Proposer: Cllr Example", "motion"],
    ["Notices of Motion", "SECONDED BY: COUNCILLOR ANN EXAMPLE", "seconded"],
    ["Notices of Motion", "Councillor Ann Example will move and Councillor Ben Sample will second:", "motion"],
    ["Notices of Motion", "Councillor Ben Sample will move and Councillor Ann Example will second:", "seconded"],
    ["Notices of Motion", "The Motion will be seconded by Councillor Ann Example.", "seconded"],
    ["Council", "(1) Motion to be proposed by Councillor Example, seconded by Councillor Sample:", "motion"],
    ["Council", "To consider the following Motion, written notice of which has been given by Councillor Ann Example and Seconded by Councillor Ben Sample, in accordance with Council Procedure Rule 16.1:-", "motion"],
    ["Notices of Motion", "To consider the following Notice of Motion (2/24), submitted by Councillor Example:", "motion"],
    ["Notice of Motion: buses", "In accordance with Council Procedure Rule 13, the Leader of the Council, Councillor Ann Example to propose, and Councillor Ben Sample to second:", "motion"],
    ["Questions", "(a) Question from Councillor A Example to the Executive member for Planning:", "question"],
    ["Questions", "Question submitted by Councillor Example.", "question"],
    ["Questions Submitted Under Council Procedure Rule 10", "By Councillor Example to Councillor Sample, Cabinet Member for Finance:", "question"],
    ["Questions from Members of the Council", "From Cllr Example to the Cabinet Member for Housing", "question"],
    ["Council", "County Councillor Ann Example to County Councillor Ben Sample, Deputy Leader", "question"],
    ["Questions", "From Councillor Ann Example", "question"],
    ["Item", "A QUESTION FROM COUNCILLOR A.EXAMPLE REGARDING BUSES", "question"],
    ["Council", "Motion on swift bricks from Councillor Ann Example", "motion"],
    ["Council", "NOTICE OF MOTION SUBMITTED BY COUNCILLORS BEN SAMPLE AND ANN EXAMPLE", "motion"],
    ["Council", "Notice of Motion: late buses, by Cllr Example (Sample Party)", "motion"],
    ["Council", "Motion to be proposed by Councillor Ben Sample, seconded by Councillor Ann Example:", "seconded"],
  ])("%s | %s", (title, line, kind) => {
    expect(deedOf(line, title, ann)).toBe(kind);
  });

  it("says no more than the words do", () => {
    for (const [title, line] of [
      ["Questions", "By Councillor Sample to Councillor Example, Cabinet Member for Finance:"],
      ["Notices of Motion", "Council notes Cllr Example’s motion passed in October 2018"],
      ["Notices of Motion", "This motion follows a letter from Councillor Example about the pool"],
      ["Notices of Motion", "Proposed by Councillor Sample and supported by Councillor Example"],
      ["Appointments", "To agree a change to the group's representative from Councillor Ann Example to Councillor Ben Sample."],
      ["Chair's report", "a verbal update from Councillor Example, Chair"],
      ["Appointment of Chair", "Proposed by Councillor Example"],
      ["Planning application", "LOCAL MEMBER: Councillor Ann Example"],
    ])
      expect(deedOf(line, title, ann), line).toBe("other");
  });
});

describe("mentionsIn", () => {
  it("gives what they asked, from the line after the one that names them", () => {
    expect(
      mentionsIn(
        { title: "Questions from Members of the Council", lines: ["7.5 From Cllr Example to the Cabinet Member for Housing\nHow many homes will be built on Sample Street?"] },
        ann,
      ),
    ).toEqual([{ kind: "question", words: "From Cllr Example to the Cabinet Member for Housing: How many homes will be built on Sample Street?" }]);
  });

  it("leaves out a line that only introduces, and gives what follows it", () => {
    expect(mentionsIn({ title: "Notices of Motion", lines: ["Proposed by Councillor Example, seconded by Councillor Ben Sample:-\nThis Council asks for a crossing on Sample Street."] }, ann)).toEqual([
      { kind: "motion", words: "This Council asks for a crossing on Sample Street." },
    ]);
    expect(mentionsIn({ title: "Motion: a crossing on Sample Street", lines: ["Proposer: Cllr Example\nSeconder: Cllr Sample"] }, ann)).toEqual([{ kind: "motion", words: null }]);
  });

  it("gives each question and motion of an item", () => {
    expect(kinds("Motions on notice", "a) Buses (proposed by Cllr Example, seconded by Cllr Sample)\nb) Trees (proposed by Cllr Test, seconded by Cllr Example)")).toEqual(["motion", "seconded"]);
    expect(kinds("Questions", "1. Question from Councillor Example to the Leader", "2. Question from Councillor Example to the Mayor")).toEqual(["question", "question"]);
  });

  it("names them once where the item only names them", () => {
    expect(mentionsIn({ title: "Appointments to outside bodies", lines: ["· Councillor Example is appointed to the Sample Pension Board.", "· Councillor Example is appointed to the Test Trust."] }, ann)).toEqual([
      { kind: "other", words: "Councillor Example is appointed to the Sample Pension Board." },
    ]);
    expect(mentionsIn({ title: "Notice of Motion relating to Sample Street", lines: ["Councillor Ann Example"] }, ann)).toEqual([{ kind: "other", words: null }]);
  });

  it("leaves out lists of who sits on a body and the items every meeting has", () => {
    expect(kinds("Committee Membership", "Cllr Example")).toEqual([]);
    expect(kinds("Apologies for absence", "Apologies have been received from Councillor Example")).toEqual([]);
    expect(kinds("Disclosure of personal / prejudicial interests", "Councillor Ann Example")).toEqual([]);
    expect(kinds("Public Questions", "Recently a post was placed by Councillor Example about the park")).toEqual([]);
  });

  it("reads a title that names them", () => {
    expect(mentionsIn({ title: "5. Councillor Ann Example", lines: [] }, ann)).toEqual([]);
    expect(mentionsIn({ title: "Question from Councillor Example about buses", lines: ["Councillor Example"] }, ann)).toEqual([{ kind: "question", words: null }]);
    expect(mentionsIn({ title: "Report by Councillor Ann Example, Portfolio Holder for Housing", lines: [] }, ann)).toEqual([{ kind: "other", words: null }]);
  });

  it("cuts a long question at the end of a word", () => {
    const [m] = mentionsIn({ title: "Questions", lines: [`Question from Councillor Example:\n${"Will the council say how many buses run? ".repeat(12)}`] }, ann);
    expect(m.words!.length).toBeLessThanOrEqual(301);
    expect(m.words).toMatch(/…$/);
  });
});
