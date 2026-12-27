import { describe, expect, it } from "vitest";
import { agendaAmong, agendaItems, itemsFromPapers, namesItem, paperKey, parseCmisAttendance, parseCmisMeetingPage, placePapers } from "./cmis-papers";

const NORWICH = "https://cmis.norwich.gov.uk/live/Meetingscalendar/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/1800/Committee/1/Default.aspx";
const WARWICK = "https://estates10.warwickdc.gov.uk/cmis/MeetingDates/tabid/149/ctl/ViewMeetingPublic/mid/637/Meeting/5300/Committee/20/Default.aspx";

const link = (key: string, title: string, cls = "TitleLink") => `<a class="${cls}" href="/live/Document.ashx?czJKcaeAi5tUFL1DTL2UE4zNRBcoShgo=${key}%3d&amp;rUzwRPf%2bZ3zd4E7Ikn8Lyw%3d%3d=x">\n${title}\n</a>`;
const url = (site: string, key: string) => `${site}/live/Document.ashx?czJKcaeAi5tUFL1DTL2UE4zNRBcoShgo=${key}%3d&rUzwRPf%2bZ3zd4E7Ikn8Lyw%3d%3d=x`;
const listed = (key: string, title: string, appendices = "") =>
  `<li class="DocumentListItem">${link(key, title)}<span class="TitleText"></span><span class="FileSize">(99Kb)</span>${appendices && `<div class="CmisDocumentAppendiciesList"><ol class="Appendicies">${appendices}</ol></div>`}</li>`;
const appendix = (key: string, title: string) => `<li class="Appendix">${link(key, title)}<span class="FileSize">(1Mb)</span></li>`;
const item = (number: string, title: string, details = "", reports = "") =>
  `<div class="Item"><div class="Title"><span class="Number">\n${number}\n</span>\n${title}\n<span class="FileSize"></span></div><div class="Details">${details}</div><div class="Appendicies"></div>
   <div class="Reports"><div class="CmisDocumentList">${reports && `<ol class="DocumentList">${reports}</ol>`}</div></div><div class="Minute"><div class="Number"></div><div class="MinuteDetails"></div></div></div>`;
const section = (name: string, items: string) => `<div class="Section"><div class="Name">${name}</div><div class="Items">${items}</div></div>`;
const person = (id: number, reason = "") => `<tr class="rgRow"><td><a href="/live/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/${id}/Default.aspx">Councillor Ann Example ${id}</a></td>${reason && `<td>${reason}</td>`}</tr>`;
const table = (grid: string, rows: string) => `<table id="dnn_ctr397_ViewMeetingPublic_${grid}_ctl00" class="rgMasterTable"><tbody>${rows || `<tr class="rgNoRecords"><td><div class="NoItems">No attendance information has been recorded for the meeting.</div></td></tr>`}</tbody></table>`;
const page = (committee: string, when: string, documents: string, attendance = "") =>
  `<html><body><div class="SummaryPanel"><div class="Value Committee">\n${committee}\n</div><div class="Value DateTime">\n${when}\n</div><div class="Value Venue">Occurred</div></div>
   <div class="rmpView DocumentsTab"><h2>Documents</h2>${documents}</div>${attendance}</body></html>`;

describe("a meeting's page on CMIS", () => {
  const norwich = page(
    "Cabinet",
    "14 Oct 2026 - 18:30",
    `<div class="Preview"><div class="Agenda"><div class="Documents"><ol class="DocumentList">${listed("contents", "Agenda Contents")}${listed("pack", "Agenda Document Pack - Cabinet - 14/10/2026")}</ol></div>
     <div class="Sections"><h3 id="dnn_ctr397_ViewMeetingPublic_agendaHeading">Agenda</h3>
     ${section(
       "Standard Items",
       [
         item("1", "Apologies", "<p>To receive apologies for absence</p>"),
         item("2", "Minutes", "<p>To confirm the minutes of the meeting held on 9 September 2026.</p>"),
         item("", link("last", "Minutes of Cabinet meeting held on 9 September 2026", "")),
         item("3", `<a href="/live/Decisions/tabid/67/ctl/ViewCMIS_DecisionDetails/mid/391/Id/b86df3ca/Default.aspx">CAB/26/101 - Corporate&nbsp;strategy</a>`, "<strong>Purpose</strong><ul><li>- To consider the strategy.</li><li>To note the plan.</li></ul>", listed("strategy", "Corporate_strategy.pdf", appendix("map", "Appendix A (EQ Impact Report)") + `<li class="Appendix"><span class="TitleText">Appendix B</span><span class="ExemptFlag">This report is not for publication</span></li>`)),
         item("4a", "Motion on example lanes"),
         item("4b", "Motion on example parks"),
       ].join(""),
     )}
     ${section("Private Items", [item("5", "Exclusion of the public", "<p>To consider exclusion of the public.</p>"), item("*6", "CAB/26/102 - Example Lane depot", "<p>This report is not for publication because it would disclose exempt information.</p>"), item("", "Exempt Minutes of Cabinet meeting held on 9 September 2026")].join(""))}
     <h3 id="dnn_ctr397_ViewMeetingPublic_supplementaryHeading">Supplementary Agenda</h3>
     ${section("Standard Items", item("3", link("late", "Corporate strategy - Appendix C - Comments", "")))}
     </div></div></div>
     <div class="AdditionalDocuments"><ol class="DocumentList">${listed("notice", "Public Cabinet Decision Notice - 14-10-2026")}${listed("amend", "Motion 4b - Example parks amendment")}${listed("late", "Corporate strategy - Appendix C - Comments")}</ol></div>`,
    table("gridAttended", person(11) + person(12)) + table("gridOthersAttended", person(13)) + table("gridApology", person(14, "Illness")) + table("gridAbsent", ""),
  );

  it("reads an agenda typed into the system, with the papers of each item", () => {
    const read = parseCmisMeetingPage(norwich, NORWICH)!;
    expect(read).toMatchObject({ committee: "Cabinet", date: "2026-10-14", time: "18:30" });
    expect(read.items.map((i) => [i.number, i.title, i.text])).toEqual([
      ["1", "Apologies", "To receive apologies for absence"],
      ["2", "Minutes", "To confirm the minutes of the meeting held on 9 September 2026."],
      ["3", "CAB/26/101 - Corporate strategy", "To consider the strategy.\nTo note the plan."],
      ["4a", "Motion on example lanes", null],
      ["4b", "Motion on example parks", null],
      ["5", "Exclusion of the public", "To consider exclusion of the public."],
      ["6", "CAB/26/102 - Example Lane depot", "This report is not for publication because it would disclose exempt information."],
    ]);
    expect(read.items.map((i) => i.papers.map((p) => p.title))).toEqual([[], ["Minutes of Cabinet meeting held on 9 September 2026"], ["Corporate strategy", "Appendix A (EQ Impact Report)", "Corporate strategy - Appendix C - Comments"], [], [], [], []]);
    expect(read.items[2].papers[0]).toEqual({ title: "Corporate strategy", url: url("https://cmis.norwich.gov.uk", "strategy"), key: "strategy=" });
    expect(read.papers.map((p) => p.title)).toEqual(["Agenda Contents", "Agenda Document Pack - Cabinet - 14/10/2026", "Public Cabinet Decision Notice - 14-10-2026", "Motion 4b - Example parks amendment"]);
  });

  it("reads who came by number, and never why someone didn't", () => {
    const { attendance, more } = parseCmisMeetingPage(norwich, NORWICH)!;
    expect(attendance).toEqual([
      { id: 11, status: "present" },
      { id: 12, status: "present" },
      { id: 13, status: "in_attendance" },
      { id: 14, status: "apologies" },
    ]);
    expect(more).toEqual([]);
  });

  it("finds the later pages of a list of who came", () => {
    const here = `<a class="rgCurrentPage" href="javascript:__doPostBack('x','')"><span>1</span></a>`;
    const pager = (n: number) => `<a href="${NORWICH}?dnn_ctr397_ViewMeetingPublic_gridAttendedChangePage=${n}"><span>${n}</span></a>`;
    const { attendance, more } = parseCmisAttendance(table("gridAttended", `${person(11)}<tr class="rgPager"><td>${here}${pager(2)}${pager(3)}</td></tr>`), NORWICH);
    expect(attendance).toHaveLength(1);
    expect(more.map((m) => [m.status, m.page, m.url.split("?")[1]])).toEqual([
      ["present", 2, "dnn_ctr397_ViewMeetingPublic_gridAttendedChangePage=2"],
      ["present", 3, "dnn_ctr397_ViewMeetingPublic_gridAttendedChangePage=3"],
    ]);
  });

  it("tells an agenda not out yet from a page that isn't a meeting's", () => {
    expect(parseCmisMeetingPage(page("Planning applications committee", "14 Jan 2027 - 10:00", `<div class="NoMeetingDocuments">No documents</div>`), NORWICH)).toMatchObject({ committee: "Planning applications committee", date: "2027-01-14", items: [], papers: [], attendance: [] });
    expect(parseCmisMeetingPage("<html><body><h1>Error</h1></body></html>", NORWICH)).toBeNull();
  });

  it("names a paper by the first thing in its address", () => {
    expect(paperKey(url("https://cmis.norwich.gov.uk", "strategy"))).toBe("strategy=");
    expect(paperKey("https://example.org/report.pdf")).toBe("https://example.org/report.pdf");
  });
});

/** Warwick's agenda, which is a PDF. */
const AGENDA = `                                                                                Cabinet
                                                         Wednesday, 14 October 2026

A meeting of the Cabinet will be held at the Town Hall, Example Street, on
Wednesday, 14 October 2026, at 6.00pm.

                                Councillor A Example (Chair)

                                           Agenda
1.   Apologies for Absence

2.   Declarations of Interest

     Members to declare the existence and nature of interests in items on the agenda in
     accordance with the adopted Code of Conduct.

3.   Minutes

     To confirm the Minutes of the Cabinet meeting held on 9 September 2026.
                                    (Pages 1 to 12 and Appendices A to C and 1 to 2)

                                              Part 1
                    (Items upon which a decision by Council is required)

4.   Fees and Charges 2027/28

     To consider a report from Finance.
                                                                                (To Follow)
5.   Example Park Improvements and Example Park Strategy Update and Works
     for the Next Four Years

     To consider a report from Neighbourhood Services.                 (Pages 1 to 9)

     1.   The works.
     2.   The cost.

6.   Public and Press

     To consider resolving that the public and press be excluded from the meeting for the
     following items.
      Item         Paragraph      Reason
      Numbers      Numbers
      7            3              Information relating to the financial or business affairs of
                                  any particular person

7.   Confidential Example Report

     To consider a confidential report from the Chief Executive.
                                                                            (Pages 1 to 7)
                                                                      (Not for publication)

Published Tuesday 6 October 2026

General Enquiries: Please contact Example Council, Example Street.
1.   Large print
`;

describe("a council that puts up documents alone", () => {
  const warwick = parseCmisMeetingPage(
    page(
      "Cabinet",
      "14 Oct 2026 - 18:00 to 19:10",
      `<div class="AdditionalDocuments"><ol class="DocumentList">
        ${listed("agenda", "Cabinet Agenda - 14 October 2026")}
        ${listed("minutes", "Item 03 - Public Minutes of 9 September 2026 Cabinet Meeting", appendix("m1", "Item 03 - Minute Number 65 - Appendix A - Example map"))}
        ${listed("fees", "Item 04 - Fees and Charges 2027/28", appendix("f1", "Item 04 - Appendix 1 - Schedule"))}
        ${listed("park", "Item 05 - Appendix 1 - Park plan")}
        ${listed("parkreport", "Item 05 - Example Park Improvements")}
        ${listed("add", "Addendum for Item 05")}
        ${listed("pre", "14 October 2026 - Cabinet Agenda Pre-Meeting Questions & Answers PUBLIC")}
        ${listed("sum", "Summary of Decisions 14 October 2026")}
      </ol></div>`,
    ),
    WARWICK,
  )!;

  it("has no items until its agenda is read", () => {
    expect(warwick).toMatchObject({ date: "2026-10-14", time: "18:00", items: [] });
    expect(agendaAmong(warwick.papers)?.title).toBe("Cabinet Agenda - 14 October 2026");
    expect(agendaAmong(warwick.papers.slice(1))).toBeNull();
  });

  it("puts each paper with the item its title names", () => {
    const items = agendaItems(AGENDA);
    const placed = placePapers(items, warwick.papers);
    expect(placed.items.map((i) => [i.number, i.papers.map((p) => p.title)])).toEqual([
      ["1", []],
      ["2", []],
      ["3", ["Public Minutes of 9 September 2026 Cabinet Meeting", "Minute Number 65 - Appendix A - Example map"]],
      ["4", ["Fees and Charges 2027/28", "Appendix 1 - Schedule"]],
      ["5", ["Appendix 1 - Park plan", "Example Park Improvements", "Addendum for Item 05"]],
      ["6", []],
      ["7", []],
    ]);
    expect(placed.papers.map((p) => p.title)).toEqual(["Cabinet Agenda - 14 October 2026", "14 October 2026 - Cabinet Agenda Pre-Meeting Questions & Answers PUBLIC", "Summary of Decisions 14 October 2026"]);
  });

  it("makes the items from the papers' titles when the agenda can't be read", () => {
    expect(itemsFromPapers(warwick.papers).map((i) => [i.number, i.title])).toEqual([
      ["3", "Public Minutes of 9 September 2026 Cabinet Meeting"],
      ["4", "Fees and Charges 2027/28"],
      ["5", "Example Park Improvements"],
    ]);
  });

  it("reads the items of an agenda that is a PDF", () => {
    expect(agendaItems(AGENDA).map((i) => [i.number, i.title, i.text])).toEqual([
      ["1", "Apologies for Absence", null],
      ["2", "Declarations of Interest", "Members to declare the existence and nature of interests in items on the agenda in accordance with the adopted Code of Conduct."],
      ["3", "Minutes", "To confirm the Minutes of the Cabinet meeting held on 9 September 2026."],
      ["4", "Fees and Charges 2027/28", "To consider a report from Finance."],
      ["5", "Example Park Improvements and Example Park Strategy Update and Works for the Next Four Years", "To consider a report from Neighbourhood Services.\n\n1. The works.\n2. The cost."],
      ["6", "Public and Press", "To consider resolving that the public and press be excluded from the meeting for the following items."],
      ["7", "Confidential Example Report", "To consider a confidential report from the Chief Executive. (Not for publication)"],
    ]);
    expect(agendaItems("Minutes of a meeting, with no agenda in it")).toEqual([]);
  });

  it.each([
    ["Item 04a - Planning Committee Minutes - 3 December 2026", "4", "a", "Planning Committee Minutes - 3 December 2026"],
    ["Item 05 - W260999 - Example Farm", "5", "", "W260999 - Example Farm"],
    ["Item 6: Example", "6", "", "Example"],
    ["Addendum for Item 10", "10", "", "Addendum for Item 10"],
    ["Motion 16b - Example amendment", "16", "b", "Motion 16b - Example amendment"],
    ["Item 12", "12", "", "Item 12"],
  ])("finds the item in %s", (title, number, letter, rest) => expect(namesItem(title)).toEqual({ number, letter, rest }));

  it("doesn't take a date or a count for an item", () => {
    for (const title of ["Items 4/5 report", "Motions to Council", "Itemised costs 2026", "Summary of Decisions 14 October 2026"]) expect(namesItem(title)).toBeNull();
  });

  it("follows an appendix's own title when it names another item", () => {
    const items = ["1", "2"].map((number) => ({ number, title: `Example ${number}`, text: null, papers: [] }));
    const report = { title: "Item 1 - Report", url: "https://example.org/a?x=1", key: "1", appendices: [{ title: "Item 2 - Another report", url: "https://example.org/b?x=2", key: "2" }] };
    expect(placePapers(items, [report]).items.map((i) => i.papers.map((p) => p.title))).toEqual([["Report"], ["Another report"]]);
  });
});
