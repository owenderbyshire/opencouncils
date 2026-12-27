import { describe, expect, it } from "vitest";
import { dayIn, likeness, minutesHead, readDecisionPaper, readMinutesPaper, resolvedPart, timeIn } from "./minutes-paper";

/** Norwich's layout: the committee and the day at the head, numbers that run on through the year, and the page's name at the right of each page. */
const NORWICH = [
  `                                                                              MINUTES

                                        Cabinet

18:30 to 19:45                                      Wednesday, 14 October 2026

Present:            Councillors Example (Leader of the Council), Sample (Deputy
                    Leader and Cabinet Member for Example Homes) and Pattern

Apologies:          None

In attendance       Councillor Specimen, Chair of the Scrutiny Committee

  41.      Declarations of interest

  41.1 There were no declarations of interest.

  42.      Minutes

  42.1 RESOLVED, to confirm the minutes, excluding the exempt minutes, of the
       meeting held on 9 September 2026.
`,
  `                                                              Cabinet: 14 October 2026

43.    CAB/26/101 – Corporate strategy and the example performance report for the first
       half of the year

43.1 The Leader of the Council introduced the report. The strategy had been out for
     consultation over the summer and most replies had been in favour of it.

43.2 Members asked about:

     1. The cost of the example works.

     2. The time the example works would take.

43.3 RESOLVED to:

          1) Approve the Corporate Strategy at Appendix A to the report, which sets
             out the council's priorities for the next four years.

          2) Note that a report on the works at Example Park would come back to
`,
  `                                                              Cabinet: 14 October 2026

             the Cabinet in March 2027.

44.    Exclusion of the public

44.1 RESOLVED, to exclude the public from the meeting during consideration of the
     item below.

45.    CAB/26/102 – Example Lane depot (Item 6)

45.1   (An exempt minute exists for this item).

45.2 RESOLVED that the recommendations were approved as set out in the report.

CHAIR
                                   Cabinet
                            14 October 2026
                  Questions to cabinet members

Question 1

Councillor Specimen to ask the cabinet member for example homes the following
question:
`,
].join("\f");
const NORWICH_TITLES = ["Apologies", "Declarations of interest", "Minutes", "CAB/26/101 - Corporate strategy and the example performance report for the first half of the year", "Exclusion of the public", "CAB/26/102 - Example Lane depot"];

/** Warwick's layout: the day in a sentence, decisions in a narrow column at the right, and the page's number at its foot. */
const WARWICK = [
  `                                 Cabinet
Minutes of the meeting held on Wednesday, 14 October 2026 at the Town Hall,
Example Street, at 6.00pm.

Present: Councillors Example (Leader), Sample, Pattern and Specimen.

71.   Apologies for Absence

      Apologies for absence were received from Councillor Template.

72.   Minutes

      The minutes of the Cabinet meeting held on 9 September 2026 were
      approved and signed by the Chair as a correct record.

                                     Part 1
               (Items upon which a decision by the Council was required)

73.   Fees and Charges 2027/28

      The Cabinet considered a report from Finance which set out the proposed
      fees and charges for the next year.

                                     Item 3 / Page 1`,
  `                                Recommended to Council that

                                (1)    the fees and charges at Appendix 1 to
                                       the report be approved; and

                                (2)    the Head of Finance be given authority to
                                       round them.

(The Portfolio Holder for this item was Councillor Sample.)
Forward Plan Reference 1,234

                                     Part 2
             (Items upon which a decision by the Council was not required)

74.   Example Park Improvements

      Having read the report, Councillor Sample proposed the report as laid out.

                                     Resolved that the works at Example Park be
                                     approved.

                                     Item 3 / Page 2`,
  `75.   Public and Press

                                     Resolved that the public and press be excluded
                                     from the meeting for the following item.

      (The meeting ended at 7.05pm)


                                                                     CHAIR
                                                                     9 December 2026

                                     Item 3 / Page 3`,
].join("\f");
const WARWICK_TITLES = ["Apologies for Absence", "Declarations of Interest", "Minutes", "Fees and Charges 2027/28", "Example Park Improvements", "Public and Press"];

describe("minutes published as a document", () => {
  it.each([
    ["Wednesday, 14 October 2026", "2026-10-14"],
    ["held on 9th December 2026", "2026-12-09"],
    ["3 Sept 2026", null],
    ["3 Sep 2026", "2026-09-03"],
    ["no day here, 14 of them in 2026", null],
  ])("finds the day in %s", (text, day) => expect(dayIn(text)).toBe(day));

  it.each([
    ["18:30 to 19:45", "18:30"],
    ["at 6.00pm.", "18:00"],
    ["at 10.30 a.m.", "10:30"],
    ["at 12.15pm", "12:15"],
    ["9 December 2026", null],
  ])("finds the time in %s", (text, time) => expect(timeIn(text)).toBe(time));

  it("reads whose minutes they are from what stands above the names", () => {
    expect(minutesHead(NORWICH)).toEqual({ words: "MINUTES Cabinet 18:30 to 19:45 Wednesday, 14 October 2026", date: "2026-10-14", time: "18:30" });
    expect(minutesHead(WARWICK)).toEqual({ words: "Cabinet Minutes of the meeting held on Wednesday, 14 October 2026 at the Town Hall, Example Street, at 6.00pm.", date: "2026-10-14", time: "18:00" });
  });

  it("cuts Norwich's minutes at their headings, without the head of each page and the questions at the end", () => {
    expect(readMinutesPaper(NORWICH, NORWICH_TITLES)).toEqual([
      { number: "41", title: "Declarations of interest", text: "41.1 There were no declarations of interest." },
      { number: "42", title: "Minutes", text: "42.1 RESOLVED, to confirm the minutes, excluding the exempt minutes, of the meeting held on 9 September 2026." },
      {
        number: "43",
        title: "CAB/26/101 – Corporate strategy and the example performance report for the first half of the year",
        text: [
          "43.1 The Leader of the Council introduced the report. The strategy had been out for consultation over the summer and most replies had been in favour of it.",
          "43.2 Members asked about:",
          "1. The cost of the example works.",
          "2. The time the example works would take.",
          "43.3 RESOLVED to:",
          "1) Approve the Corporate Strategy at Appendix A to the report, which sets out the council's priorities for the next four years.",
          "2) Note that a report on the works at Example Park would come back to the Cabinet in March 2027.",
        ].join("\n\n"),
      },
      { number: "44", title: "Exclusion of the public", text: "44.1 RESOLVED, to exclude the public from the meeting during consideration of the item below." },
      { number: "45", title: "CAB/26/102 – Example Lane depot (Item 6)", text: "45.1 (An exempt minute exists for this item).\n\n45.2 RESOLVED that the recommendations were approved as set out in the report." },
    ]);
  });

  it("finds the same headings when the agenda has gone, though a list in a minute is numbered as they are", () => {
    expect(readMinutesPaper(NORWICH, []).map((m) => m.number)).toEqual(["41", "42", "43", "44", "45"]);
  });

  it("cuts Warwick's minutes at their headings, without the parts of the meeting and the page numbers", () => {
    const list = readMinutesPaper(WARWICK, WARWICK_TITLES);
    expect(list.map((m) => `${m.number} ${m.title}`)).toEqual(["71 Apologies for Absence", "72 Minutes", "73 Fees and Charges 2027/28", "74 Example Park Improvements", "75 Public and Press"]);
    expect(list[1].text).toBe("The minutes of the Cabinet meeting held on 9 September 2026 were approved and signed by the Chair as a correct record.");
    expect(list[4].text).toBe("Resolved that the public and press be excluded from the meeting for the following item.");
    expect(list.map((m) => resolvedPart(m.text))).toEqual([
      null,
      null,
      "Recommended to Council that\n\n(1) the fees and charges at Appendix 1 to the report be approved; and\n\n(2) the Head of Finance be given authority to round them.",
      "Resolved that the works at Example Park be approved.",
      "Resolved that the public and press be excluded from the meeting for the following item.",
    ]);
  });

  it("keeps a planning decision without its pages of conditions", () => {
    const minute = [
      "The Committee considered an application from Example Homes for ten houses.",
      "Resolved W/26/0999 be granted, subject to the following conditions:",
      "",
      "No. Condition",
      "(1) the development shall begin within three years of the date of this permission. Reason: to comply with the Act;",
      "(2) no development shall start until a tree plan has been approved. Reason: to protect the trees.",
    ].join("\n");
    expect(resolvedPart(minute)).toBe("Resolved W/26/0999 be granted, subject to the following conditions:\n[…]");
    expect(resolvedPart("The issue was resolved by officers before the meeting.")).toBeNull();
  });

  it("reads Norwich's notice of what its Cabinet decided", () => {
    const notice = `                   Norwich City Council – Decisions Notice
                     Cabinet Meeting – 14 October 2026

These decisions were taken by Cabinet in open session.

 Item 5.

CAB/26/101 – Corporate strategy

KEY DECISION

RESOLVED to:

1) approve the Corporate Strategy at Appendix A to the report, which sets out the council's
priorities; and

2) note the report.

Purpose:

To consider the corporate strategy.

Reason for Decision:

The council needs a strategy.

 Item 6.

CAB/26/102 – Example Lane depot

This item was deferred.
`;
    expect(readDecisionPaper(notice, [])).toEqual([{ title: "CAB/26/101 – Corporate strategy", text: "RESOLVED to:\n\n1) approve the Corporate Strategy at Appendix A to the report, which sets out the council's priorities; and\n\n2) note the report." }]);
  });

  it("reads Warwick's summary of decisions, but for the items it leaves to the minutes", () => {
    const summary = `                                              Cabinet
                           Wednesday 14 October 2026

This is a summary of the decisions and not the formal minutes of the Cabinet. It is
intended to give early notice of the decisions taken.

1.   Apologies for Absence – These will be recorded in the minutes.

2.   Declarations of Interest – These will be recorded in the minutes.

3.   Minutes – These will be recorded in the minutes.

                                     Part 1
               (Items upon which a decision by Council is required)

4.   Fees and Charges 2027/28

     The recommendations in the report were approved.

                                     Part 2
               (Items upon which a decision by Council is not required)

5.   Example Park Improvements

     The recommendations in the report, and the additional recommendations as
     circulated, were approved.
                                      1 of 1
`;
    expect(readDecisionPaper(summary, ["Apologies for Absence", "Declarations of Interest", "Minutes", "Fees and Charges 2027/28", "Example Park Improvements"])).toEqual([
      { title: "Fees and Charges 2027/28", text: "The recommendations in the report were approved." },
      { title: "Example Park Improvements", text: "The recommendations in the report, and the additional recommendations as circulated, were approved." },
    ]);
  });

  it("reads nothing where there is nothing to read", () => {
    expect(readMinutesPaper("", ["Minutes"])).toEqual([]);
    expect(readDecisionPaper("A page of words with no items.", ["Minutes"])).toEqual([]);
    expect(minutesHead("")).toEqual({ words: "", date: null, time: null });
  });

  it("measures how much of a title is in another", () => {
    expect(likeness("Audit Committee", ["MINUTES Audit Committee 16:30"])).toBe(1);
    expect(likeness("Licensing and Regulatory Committee", ["Licensing & Regulatory Panel held on 3 December"])).toBeCloseTo(2 / 3);
    expect(likeness("", ["anything"])).toBe(0);
  });
});
