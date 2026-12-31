import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  areValeMinutesOf,
  joinLines,
  matchValeMinutes,
  matchValeName,
  parseValeCommittee,
  parseValeCouncillors,
  parseValeIndex,
  parseValeMeeting,
  parseValeProfile,
  valeAttendance,
  valeCommitteeKey,
  splitValeMinutes,
  valeCommitteeName,
  valeDateTime,
  valeDecisions,
  type ValeItem,
} from "./vale";

const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/vale", name), "utf8");

/** A meeting's page as the council sets it out, with made-up business. "PDF" stands for the address of its own papers. */
const page = (body: string, date = "26-06-24") =>
  `<div id="Main-Content-Container"><p>Notice of Meeting: SAMPLE COMMITTEE</p><p>Date and time</p><p>of Meeting: WEDNESDAY, 24TH JUNE, 2026 AT 10.00 A.M.</p><p>Venue: COMMITTEE ROOM</p><p>Agenda</p>${body.replaceAll("PDF", `/Documents/Sample/2026/${date}`)}</div>`;

describe("Vale of Glamorgan pages", () => {
  it("lists committee pages from the index", () => {
    const list = parseValeIndex(fixture("index.html"));
    expect(list.length).toBeGreaterThanOrEqual(25);
    expect(list.some((c) => c.url.endsWith("/agendas/cabinet/Cabinet-Agendas.aspx"))).toBe(true);
    expect(list.some((c) => /Historic/.test(c.url))).toBe(false);
    expect(valeCommitteeName(fixture("committee-cabinet.html"))).toBe("Cabinet");
  });

  it("lists a committee's meetings from page names", () => {
    const list = parseValeCommittee(fixture("committee-council.html"));
    const oct = list.find((m) => m.date === "2026-10-05")!;
    expect(oct.url).toBe(
      "https://www.valeofglamorgan.gov.uk/en/our_council/Council-Structure/minutes,_agendas_and_reports/agendas/council/2026/26-10-05.aspx",
    );
    expect(oct.recording).toContain("youtube.com");
    const specials = list.filter((m) => m.date === "2026-01-12");
    expect(specials.map((m) => m.time)).toEqual(["18:00", "18:15", "18:30", "18:45"]);
    expect(specials[0].decisionNotice).toMatch(/Decision-Notice-Special-6\.00pm\.pdf$/);
  });

  it("reads a meeting's details and agenda", () => {
    const m = parseValeMeeting(fixture("meeting-council-26-10-05.html"));
    expect(m).toMatchObject({ committee: "Council", date: "2026-10-05", time: "18:00" });
    expect(m.venue).toContain("Hybrid");
    expect(m.minutes).toMatch(/2026\/26-10-05\/Minutes\.pdf$/);
    expect(m.urlCy).toMatch(/^https:\/\/www\.valeofglamorgan\.gov\.uk\/cy\//);
    expect(m.items.map((i) => i.number).slice(0, 16)).toEqual(
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16"],
    );
    const constitution = m.items.find((i) => i.number === "6")!;
    expect(constitution.title).toContain("Amendments to the Council");
    expect(constitution.documents[0].url).toMatch(/Amendments-to-the-Council-Constitution\.pdf$/);
  });

  it("reads a Cabinet page, whose details are paragraphs", () => {
    const m = parseValeMeeting(fixture("meeting-cabinet-26-09-24.html"));
    expect(m).toMatchObject({ committee: "CABINET", date: "2026-09-24", time: "14:00" });
    expect(m.venue).toMatch(/^HYBRID MEETING/);
    expect(m.items).toHaveLength(21);
    expect(m.items[8].title).toBe("Capital Monitoring Quarter 1 2026/27 - 1st April to 30th June 2026.");
  });

  // The council's own markup, with made-up places and names.
  it("reads a planning agenda set out as a table, with an entry for each application", () => {
    const m = parseValeMeeting(fixture("meeting-planning-26-12-10.html"));
    expect(m).toMatchObject({ committee: "PLANNING COMMITTEE", date: "2026-12-10", time: "16:00", venue: "HYBRID MEETING [EASYCONF / CHAMBER]" });
    expect(m.items.map((i) => [i.number, i.title])).toEqual([
      ["1", "Apologies for absence."],
      ["2", "Accept declarations of interest and the nature of such interests under the Council's Code of Conduct."],
      ["3", "Minutes of the Meeting held on Thursday, 12th November 2026."],
      ["4", "Site Inspections."],
      ["5", "Building regulations applications and other building control matters determined by the Director under delegated powers."],
      ["6", "Planning applications determined by the Director under delegated powers."],
      ["7", "Appeals."],
      ["8", "Trees"],
      ["9", "General Planning Matters."],
      ["10", "Planning Applications"],
      [null, "2025/00111/FUL: Tŷ Mawr, High Street, Sample Town"],
      [null, "2026/00222/FUL: Land at Sample Farm"],
      [null, "2026/00333/OUT: The Old Sample Works"],
      ["11", "Any items which the Chair has decided are urgent (Part I)."],
      ["12", "Any items which the Chair has decided are urgent (Part II)."],
    ]);
    expect(m.items[8].text).toBe("(a) Planning Annual Performance Report 2025/26.\n(b) Expiry of the Vale of Glamorgan Local Development Plan 2011-2026.");
    // The last item keeps clear of the officer who signs the agenda and the committee's members.
    expect(m.items.at(-1)!.text).toBeNull();
    // Reports on several items in one file go with the meeting. The minutes of the meeting before stay with that meeting.
    expect(m.papers.map((d) => d.title)).toEqual(["Planning Reports", "Matters Arising"]);
    expect(m.items.flatMap((i) => i.documents.map((d) => d.title))).toEqual(["Site Inspections"]);
  });

  it("finds minutes linked as Minutes, and keeps a paper that only has the word in its name", () => {
    const m = parseValeMeeting(
      page(`<p>1. Apologies for absence.</p><p>[<a href="PDF/Minutes-E.pdf">Minutes</a>]</p>
        <p>2. Minutes of the meeting held on <a href="/Documents/Sample/2026/26-05-01/Minutes-and-DN.pdf">1st May, 2026</a>.</p><p><a href="PDF/Minutes-E.pdf">Minutes</a></p>
        <p>3. <a href="PDF/Forum-Minutes-9-Apr.pdf">Local Access Forum</a> – 9th April, 2026. [<a href="PDF/Appendix.pdf">View Appendix A</a>]</p>`),
    );
    expect(m.minutes).toMatch(/26-06-24\/Minutes-E\.pdf$/);
    expect(m.items.map((i) => [i.title, i.text, i.documents.map((d) => d.title)])).toEqual([
      ["Apologies for absence.", null, []],
      ["Minutes of the meeting held on 1st May, 2026.", null, []],
      ["Local Access Forum – 9th April, 2026.", null, ["Local Access Forum", "Appendix A"]],
    ]);
  });

  it("takes this meeting's minutes, not the last meeting's that the agenda approves", () => {
    const agenda = (link: string) =>
      parseValeMeeting(page(`<p>1. Apologies for absence.</p><p>2. <a href="/Documents/Sample/2026/26-05-01/Minutes.pdf" title="Minutes">Minutes</a>.</p><p>${link}</p><p>3. Annual Report.</p>`));
    expect(agenda('[<a href="PDF/Minutes.pdf">View Minute</a>]').minutes).toMatch(/26-06-24\/Minutes\.pdf$/);
    const other = agenda('<a href="PDF/Minutes.pdf" title="Minutes">View Cabinet</a>');
    expect(other.minutes).toMatch(/26-06-24\/Minutes\.pdf$/);
    expect(other.items.map((i) => [i.title, i.text])).toEqual([["Apologies for absence.", null], ["Minutes.", null], ["Annual Report.", null]]);
    // An address without the day still counts where the page calls it the minutes. The last meeting's alone does not.
    expect(agenda('<a href="/Documents/Sample/June/Minutes.pdf">View Minute</a>').minutes).toMatch(/June\/Minutes\.pdf$/);
    expect(agenda("").minutes).toBeNull();
  });

  it("carries on past a number typed with two dots", () => {
    const m = parseValeMeeting(page("<p>1. Apologies for absence.</p><p>2.. Minutes.</p><p>3. Annual Report.</p>"));
    expect(m.items.map((i) => i.title)).toEqual(["Apologies for absence.", "Minutes.", "Annual Report."]);
  });

  it("reads Vale dates", () => {
    expect(valeDateTime("THURSDAY 24TH SEPTEMBER 2026 AT 2.00 PM")).toEqual({ date: "2026-09-24", time: "14:00" });
    expect(valeDateTime("Monday, 5th October 2026 – 6.00pm")).toEqual({ date: "2026-10-05", time: "18:00" });
  });
});

describe("Vale minutes", () => {
  const text = fixture("minutes-council-26-10-05.txt");
  it("splits the minutes at each minute", () => {
    const { list } = splitValeMinutes(text);
    expect(list.map((m) => m.number).slice(0, 8)).toEqual(["270", "271", "272", "273", "274", "275", "276", "277"]);
    expect(list[7].title).toBe("REVIEW OF SECTION 19 OF THE CONSTITUTION: STANDARDS OF CONDUCT FRAMEWORK (MO/HLDS)");
    expect(list[6].text).toMatch(/^The Leader presented the report/);
    expect(list[6].text).toContain("RESOLVED");
    expect(list.some((m) => /TRIM/.test(m.text))).toBe(false);
  });

  it("matches minutes to agenda items", () => {
    const meeting = parseValeMeeting(fixture("meeting-council-26-10-05.html"));
    const { minutes } = matchValeMinutes(meeting.items, splitValeMinutes(text).list);
    expect(minutes.get("1")).toMatch(/This was received from/);
    expect(minutes.get("6")).toMatch(/amendments to the Council’s Constitution/);
    expect(minutes.get("7")).toMatch(/Standards Committee Procedures Working Group/);
    expect(minutes.get("10")).toMatch(/reference from Cabinet of 23rd July/);
    expect(minutes.get("14")).toContain("CASH MANAGEMENT");
  });

  const headings = (t: string) => splitValeMinutes(t).list.map((m) => [m.number, m.title]);

  it("reads Cabinet's numbers, and leaves out what is printed on every page", () => {
    const cabinet = `                                        No. 41

TRIM – Cabinet 2026
May 14 Minutes and DN (AR/JLT)

CABINET

C31       APOLOGY FOR ABSENCE –

This was received from Councillor A. Sample.

C32       ANNUAL REPORT ON THE UPKEEP OF PARKS AND OPEN SPACES – SECOND
STAGE (NBS) (SCRUTINY – PLACE) –

The Leader presented the report.
\f                                        No. 42

TRIM – Cabinet 2026
May 14 Minutes and DN (AR/JLT)

RESOLVED – T H A T the report of
   th    th
12 and 13 May 2026 be noted.
`;
    expect(headings(cabinet)).toEqual([
      ["C31", "APOLOGY FOR ABSENCE"],
      ["C32", "ANNUAL REPORT ON THE UPKEEP OF PARKS AND OPEN SPACES – SECOND STAGE (NBS) (SCRUTINY – PLACE)"],
    ]);
    expect(splitValeMinutes(cabinet).list[1].text).toBe("The Leader presented the report.\n\nRESOLVED – T H A T the report of\n12 and 13 May 2026 be noted.");
  });

  it("reads minutes numbered 538a, 538b and so on", () => {
    expect(headings("538a     ANNOUNCEMENT –\n\nThe statement was read.\n\n538b     MINUTES –\n\nRESOLVED – T H A T the minutes be approved.\n")).toEqual([
      ["538a", "ANNOUNCEMENT"],
      ["538b", "MINUTES"],
    ]);
  });

  it("reads numbers with a full stop or set in from the edge, and leaves a minute's own list in capitals alone", () => {
    const minutes = (list: string) => `20.      APOLOGY FOR ABSENCE –\n\nNone.\n\n  21     SAMPLE PLAN –\n\n${list}\n\n22.      ANY OTHER BUSINESS –\n\nNone.\n`;
    expect(headings(minutes("The report set out:\n\n1.       PARKS AND OPEN SPACES –\n\n2.       LIBRARIES –"))).toEqual([
      ["20", "APOLOGY FOR ABSENCE"],
      ["21", "SAMPLE PLAN"],
      ["22", "ANY OTHER BUSINESS"],
    ]);
  });

  it("knows another meeting's minutes by the day at their head, when their address doesn't give this one's", () => {
    const head = "SAMPLE COMMITTEE\n\nMinutes of a Hybrid Meeting held on 1st May, 2026.";
    const own = (minutes: string, top = head) => areValeMinutesOf({ minutes, date: "2026-06-24" }, top);
    expect(own("https://example.org/2026/26-05-01/Minutes.pdf")).toBe(false);
    expect(own("https://example.org/June/Minutes.pdf")).toBe(false);
    // The day in the address wins over a slip in the minutes, and minutes that give no day are taken as they are.
    expect(own("https://example.org/2026/26-06-24/Minutes.pdf")).toBe(true);
    expect(own("https://example.org/June/Minutes.pdf", "SAMPLE COMMITTEE")).toBe(true);
    expect(own("https://example.org/June/Minutes.pdf", "Minutes of a Meeting held on 24th June, 2026.")).toBe(true);
    // A meeting put off to another day: its page is filed under the day it went on.
    const put = (page: string) => areValeMinutesOf({ minutes: "https://example.org/2026/26-05-01/Minutes.pdf", date: "2026-04-20" }, head, page);
    expect(put("https://example.org/agendas/Sample/2026/26-05-01-Reconvened.aspx")).toBe(true);
    expect(put("https://example.org/agendas/Sample/2026/26-04-20.aspx")).toBe(false);
  });

  it("reads minutes with letters, whose own lists have letters too", () => {
    const panel = `(a)   Appointment of Chair –

RESOLVED – T H A T Councillor A. Sample be elected Chair.

(b)   Licensing Act 2003 – Review of Premises Licence – Sample Stores, 1 High
Street, Sample Town –

The panel considered:

(a)   the application; and

(b)   what the police said.

RESOLVED – T H A T the licence continue.

(c)   Any other business –

None.
`;
    expect(headings(panel)).toEqual([
      ["a", "Appointment of Chair"],
      ["b", "Licensing Act 2003 – Review of Premises Licence – Sample Stores, 1 High Street, Sample Town"],
      ["c", "Any other business"],
    ]);
  });

  it("reads minutes headed by a title alone, and takes no decision for a heading", () => {
    expect(headings("APOLOGIES FOR ABSENCE –\n\nNone.\n\nSAMPLE PLAN 2026 –\n\nThe plan was presented.\n\nRESOLVED –\n\n(1)   T H A T the plan be agreed.\n\nFORWARD WORK PROGRAMME –\n\nNoted.\n")).toEqual([
      ["", "APOLOGIES FOR ABSENCE"],
      ["", "SAMPLE PLAN 2026"],
      ["", "FORWARD WORK PROGRAMME"],
    ]);
  });

  it("places business taken out of turn, and says which minutes fit no item", () => {
    const items = ["Apologies for absence.", "Declarations of interest.", "Minutes of the last meeting.", "Annual Report on Parks.", "Leisure Centres Update."].map((title, i) => ({
      key: String(i + 1),
      number: String(i + 1),
      title,
      text: null,
      documents: [],
    }));
    const titles = ["ANNOUNCEMENT", "APOLOGIES FOR ABSENCE", "LEISURE CENTRES UPDATE (NBS)", "MINUTES", "DECLARATIONS OF INTEREST", "ANNUAL REPORT ON PARKS (NBS)", "LATE BUSINESS ABOUT ROADS"];
    const { minutes, unplaced } = matchValeMinutes(items, titles.map((title, i) => ({ number: String(i), title, text: title.toLowerCase() })));
    expect(Object.fromEntries(minutes)).toEqual({
      "1": "apologies for absence",
      "2": "declarations of interest",
      "3": "minutes",
      "4": "annual report on parks (nbs)",
      "5": "leisure centres update (nbs)",
    });
    expect(unplaced.map((m) => m.title)).toEqual(["LATE BUSINESS ABOUT ROADS"]);
  });

  const agenda = (...titles: string[]): ValeItem[] => titles.map((title, i) => ({ key: String(i + 1), number: String(i + 1), title, text: null, documents: [] }));
  const minuted = (...titles: string[]) => titles.map((title, i) => ({ number: String(i), title, text: title.toLowerCase() }));

  it("knows an item that the agenda calls by fewer words than the minutes, or by one", () => {
    const items = agenda("Minutes.", "Reporting Minutes of Joint Committees", "Pay Policy Statement", "Enforcement", "Cabinet Quarterly Work Programme");
    const titles = [
      "MINUTES",
      "CABINET QUARTERLY REPORT ON MINUTES OF JOINT AND PARTICIPATING COMMITTEES (REF)",
      "PAY POLICY 2026/27 (EL/PR) (SCRUTINY – RESOURCES)",
      "ENFORCEMENT ACTION (HSD)",
      "CABINET QUARTERLY WORK PROGRAMMES – OCTOBER TO DECEMBER 2026 AND JANUARY TO MARCH 2027 (EL/PR)",
    ];
    const { minutes, unplaced } = matchValeMinutes(items, minuted(...titles));
    expect(unplaced).toEqual([]);
    expect([...minutes]).toEqual(titles.map((title, i) => [String(i + 1), title.toLowerCase()]));
  });

  it("puts a vote to meet in private, or to hear urgent business, with the business it led to", () => {
    const items = agenda("Annual Report on Parks.", "Any items which the Chair has decided are urgent (Part I).", "Sale of Land at Sample Farm", "Any items which the Chair has decided are urgent (Part II).");
    items[1].documents.push({ title: "Sample Bridge Repairs", url: "https://example.org/bridge.pdf" });
    const { minutes, before, unplaced } = matchValeMinutes(
      items,
      minuted(
        "ANNUAL REPORT ON PARKS (NBS)",
        "MATTER WHICH THE CHAIR HAD DECIDED WAS URGENT",
        "SAMPLE BRIDGE REPAIRS (DEH)",
        "EXCLUSION OF PRESS AND PUBLIC",
        "SALE OF LAND AT SAMPLE FARM (EXEMPT INFORMATION – PARAGRAPHS 12, 13 AND 14)",
      ),
      "3",
    );
    expect(unplaced).toEqual([]);
    expect([...minutes.keys()]).toEqual(["1", "2", "3"]);
    expect(Object.fromEntries(before)).toEqual({ "2": "matter which the chair had decided was urgent", "3": "exclusion of press and public" });
  });

  it("puts a vote to meet in private under the agenda's own notice when nothing after it was minuted", () => {
    const items = agenda("Annual Report on Parks.", "A matter about staff");
    const minutes = minuted("ANNUAL REPORT ON PARKS (NBS)", "EXCLUSION OF PRESS AND PUBLIC");
    expect(Object.fromEntries(matchValeMinutes(items, minutes, "2").before)).toEqual({ "2": "exclusion of press and public" });
    expect(matchValeMinutes(items, minutes).unplaced.map((m) => m.title)).toEqual(["EXCLUSION OF PRESS AND PUBLIC"]);
    const read = parseValeMeeting(
      page("<p>1. Annual Report.</p><p>PART II</p><p>THE PUBLIC AND PRESS MAY BE EXCLUDED FROM THE MEETING DURING CONSIDERATION OF THE FOLLOWING ITEM(S).</p><p>2. A matter about staff.</p><p>3. Another.</p>"),
    );
    expect([read.privateFrom, read.items.map((i) => i.text)]).toEqual(["2", [null, null, null]]);
  });

  it("gives each planning application its own minute and decision", () => {
    const { items } = parseValeMeeting(fixture("meeting-planning-26-12-10.html"));
    const { list } = splitValeMinutes(`519      SITE INSPECTIONS (CX) –

RESOLVED – T H A T the attendance of the following Councillors be noted.

520      TREES (HSD) –

RESOLVED – T H A T the report be noted.

521      PLANNING APPLICATIONS (HSD) –

Having considered the applications for planning permission,

RESOLVED – T H A T in pursuance of the powers delegated to the Committee, the
following applications be determined as indicated.

2025/00111/FUL Received on 25 June 2025
(P78)
APPLICANT: A. Sample

Tŷ Mawr, High Street, Sample Town

Proposed extension.

REFUSED the application.

Reasons for Refusal:

It is too tall.

2026/00222/FUL Received on 2 March 2026
(P128)

Land at Sample Farm

RESOLVED – T H A T subject to a legal agreement:

APPROVED subject to the following condition(s):

1.       The development shall begin no later than five years from the date of this
         decision.

2.       It shall be built as shown.

Reason for decision

It fits the plan.

2026/00333/OUT Received on 9 April 2026

The Old Sample Works

DEFERRED – For a site visit.
`);
    const { minutes, unplaced } = matchValeMinutes(items, list);
    expect(unplaced).toEqual([]);
    expect([...minutes.keys()]).toEqual(["4", "8", "10 2025/00111/FUL", "10 2026/00222/FUL", "10 2026/00333/OUT", "10"]);
    expect(minutes.get("10")).not.toContain("Received on");
    // The item that lists them has no decision of its own, and a permission's conditions stay in its minute.
    expect(valeDecisions(items, minutes)).toEqual([
      { key: "4", text: "RESOLVED – T H A T the attendance of the following Councillors be noted." },
      { key: "8", text: "RESOLVED – T H A T the report be noted." },
      { key: "10 2025/00111/FUL", text: "REFUSED the application.\n\nReasons for Refusal:\n\nIt is too tall." },
      {
        key: "10 2026/00222/FUL",
        text: "RESOLVED – T H A T subject to a legal agreement:\n\nAPPROVED subject to the following condition(s):\n[…]\n\nReason for decision\n\nIt fits the plan.",
      },
      { key: "10 2026/00333/OUT", text: "DEFERRED – For a site visit." },
    ]);
    expect(minutes.get("10 2026/00222/FUL")).toContain("It shall be built as shown.");
  });
  it("reads what a scrutiny committee asks the Cabinet for, and not the approval of the last minutes", () => {
    const item = (key: string, title: string): ValeItem => ({ key, number: key, title, text: null, documents: [] });
    const items = [item("2", "Minutes of the Meeting held on 4 March 2026"), item("5", "Sample Strategy 2026 to 2030")];
    const minutes = new Map([
      ["2", "RECOMMENDED – T H A T the minutes of the meeting held on 4 March 2026 be approved as a correct record."],
      ["5", "The Officer presented the report.\n\nRECOMMENDED –\n\n(1) T H A T Cabinet be asked to look again at the opening hours.\n\n(2) T H A T the report be noted."],
    ]);
    expect(valeDecisions(items, minutes)).toEqual([
      { key: "5", text: "RECOMMENDED –\n\n(1) T H A T Cabinet be asked to look again at the opening hours.\n\n(2) T H A T the report be noted." },
    ]);
  });
});

describe("lines the PDF broke at the edge of its page", () => {
  it("are joined into sentences, and a list keeps a line for each entry", () => {
    expect(
      joinLines(`The report sought approval for a new set of opening hours at the four libraries that
the council runs, and gave the replies of the people who use them.

RESOLVED –

(1)    T H A T the new opening hours be approved for one year from 1st April 2027 and
be looked at again after that.
(2)    T H A T the Head of Service be thanked.
•      Sample Road: £12,500 towards the crossing, with a quarter of it to be paid when
the works start.
•      Sample Street: nothing.`),
    ).toBe(`The report sought approval for a new set of opening hours at the four libraries that the council runs, and gave the replies of the people who use them.

RESOLVED –

(1)    T H A T the new opening hours be approved for one year from 1st April 2027 and be looked at again after that.
(2)    T H A T the Head of Service be thanked.
•      Sample Road: £12,500 towards the crossing, with a quarter of it to be paid when the works start.
•      Sample Street: nothing.`);
  });
  it("go on over the page, where the next page starts in the middle of a sentence", () => {
    const sentence = "The report sought the committee's instructions on the offers that had come in from third";
    expect(joinLines(`${sentence}\n\n\nparties to buy the land.`)).toBe(`${sentence} parties to buy the land.`);
    expect(joinLines(`${sentence}\n\nThe officer went on.`)).toBe(`${sentence}\n\nThe officer went on.`);
  });
  it("stay apart after a heading in capitals, and in a list of drawings", () => {
    const heading = "SAMPLE COUNCIL ANNUAL PLAN FOR IMPROVEMENT AND ITS TARGETS 2026-27 (REF)\nThe committee looked at the plan.";
    expect(joinLines(heading)).toBe(heading);
    const drawings = "900100-ABC-XX-ZZ-HT1-A-2100 P2 House Type One - Elevations - Brick and Stone\n900100-ABC-XX-ZZ-HT1-A-2101 P2 House Type One - Floor Plans";
    expect(joinLines(drawings)).toBe(drawings);
  });
  it("stay as they are in a table and where they were short", () => {
    const table = " Councillor                      Agenda Item No.        Nature of the interest\n A. Sample                       Agenda Item 8 –        The councillor has a relative who\n                                 Application No.        works at the school.";
    expect(joinLines(table)).toBe(table);
    expect(joinLines("Applicant: A Sample\nAgent: B Sample\nLand at Sample Farm")).toBe("Applicant: A Sample\nAgent: B Sample\nLand at Sample Farm");
    // The marks of Word's own fonts, which a reader would see as empty boxes, are the bullets of a list, each on its own line.
    const list = (a: string, b: string, c: string) => `The committee heard that the works at the four libraries had now been finished and\n  ${a}   the new hours would start in the week after the one in which the report was\n      agreed;\n  ${b}   a notice would go up.\n  ${c}    a leaflet would follow. See § 106 and Ø 50 mm.`;
    expect(joinLines(list("\uf0b7", "\uf0a7", "Ø"))).toBe(joinLines(list("•", "•", "•")));
    expect(joinLines("§ 106 agreement\n\uf02d a dash")).toBe("§ 106 agreement\n- a dash");
  });
  it("change nothing but white space", () => {
    const pdf = "The committee heard that the works at the two schools would end in the autumn of 2027,\n  subject to the weather.\n\n(a)  It asked for an update.\nx";
    expect(joinLines(pdf).replace(/\s+/g, "")).toBe(pdf.replace(/\s+/g, ""));
  });
});

describe("Vale councillors and attendance", () => {
  const list = parseValeCouncillors(fixture("councillors.html"));
  it("reads the councillor cards", () => {
    expect(list).toHaveLength(9);
    expect(list[0]).toMatchObject({ name: "Anne Asbrey", party: "Plaid Cymru - The Party of Wales", ward: "Dinas Powys" });
    expect(list.find((c) => c.surname === "Brooks")?.name).toBe("Bronwen Brooks");
  });
  it("reads who was present and who sent apologies, and matches them", () => {
    const attended = valeAttendance(splitValeMinutes(fixture("minutes-council-26-10-05.txt")));
    const present = attended.filter((a) => a.status === "present").map((a) => a.name);
    expect(present[0]).toBe("Carys Stallard");
    expect(present).toContain("Shirley Hodges");
    expect(present).toContain("Dr. Ian Johnson");
    expect(present).toHaveLength(51);
    expect(present.map((n) => matchValeName(n, list)?.name).filter(Boolean)).toEqual([
      "Carys Stallard",
      "Anne Asbrey",
      "Bronwen Brooks",
      "Nic Hodges",
      "Shirley Hodges",
      "Ian J. Johnson",
      "Neil C. Thomas",
    ]);
    expect(matchValeName("Neil Thomas", list)?.url).toMatch(/Thomas-Neil-C/);
    expect(attended.filter((a) => a.status === "apologies").map((a) => a.name)).toEqual(["N.J. Wood"]);
    expect(matchValeName("N.J. Wood", list)?.surname).toBe("Wood");
    // Someone else with a councillor's surname.
    expect(matchValeName("P. Wood", list)).toBeNull();
  });

  const who = (top: string, apologies = "None.") =>
    valeAttendance(splitValeMinutes(`${top}\n\n10       ANNOUNCEMENT –\n\nRead.\n\n11       APOLOGIES FOR ABSENCE –\n\n${apologies}\n`)).map((a) => [a.name, a.status, a.role]);

  it("reads the chair, a substitute and those who came as guests", () => {
    expect(
      who(
        `SAMPLE COMMITTEE

Present: Councillor A.B. Jones (Chair); Councillor B. Evans (Vice-Chair); Councillors: C. Rees,
Dr. D. Pugh (Substitute for Councillor E. Lloyd) and F. Morgan; and Mr. G. Price (Lay Member).

Co-opted members: H. Sample (Church in Wales).

Also present: Councillors I. Owen (Cabinet Member for Parks, Sport and
Leisure) and J. Parry; and K. Sample (Licence Holder).`,
        "These were received from Councillors E. Lloyd, L.\nHughes and Mrs. M.N. Price.",
      ),
    ).toEqual([
      ["A.B. Jones", "present", "Chair"],
      ["B. Evans", "present", "Vice-Chair"],
      ["C. Rees", "present", null],
      ["Dr. D. Pugh", "substitute", null],
      ["F. Morgan", "present", null],
      ["I. Owen", "in_attendance", null],
      ["J. Parry", "in_attendance", null],
      ["E. Lloyd", "apologies", null],
      ["L. Hughes", "apologies", null],
      ["Mrs. M.N. Price", "apologies", null],
    ]);
  });

  it("goes on past a semicolon after which the title isn't given again", () => {
    expect(
      who(`Present: Councillor A. Jones (Chair); Councillors B. Evans (Vice-Chair); C. Rees; D. Pugh, Dr. E. Lloyd and F. Morgan; G. Price (Sample Trust); and
Mrs. H. Hughes and I. Sample.

Also present: J. Parry (Executive Leader and Cabinet Member for Performance) and K. Owen (Cabinet Member for Leisure, Sport
and Parks); L. Sample (Head of Service); and M. Sample.`),
    ).toEqual([
      ["A. Jones", "present", "Chair"],
      ["B. Evans", "present", "Vice-Chair"],
      ["C. Rees", "present", null],
      ["D. Pugh", "present", null],
      ["Dr. E. Lloyd", "present", null],
      ["F. Morgan", "present", null],
      ["J. Parry", "in_attendance", null],
      ["K. Owen", "in_attendance", null],
    ]);
  });

  it("takes only the councillors on a forum of the public, whoever chairs it", () => {
    expect(who("Present: A. Jones (Chair); B. Evans (Vice-Chair); C. Rees, D. Pugh and Councillor E. Lloyd.\n\nAlso present: F. Morgan (Secretary) and G. Price (Sample Trust).")).toEqual([["E. Lloyd", "present", null]]);
  });

  it("knows a councillor by a short name, where nobody else has the surname", () => {
    const people = [
      { name: "Amelia Sample", first: "Amelia", surname: "Sample" },
      { name: "Robert Price", first: "Robert", surname: "Price" },
      { name: "Beth Price", first: "Beth", surname: "Price" },
    ];
    expect(matchValeName("Millie Sample", people)?.name).toBe("Amelia Sample");
    expect(matchValeName("Bob Price", people)?.name).toBe("Robert Price");
    expect(matchValeName("Molly Sample", people)).toBeNull();
  });

  it("takes only the council's own councillors where others are listed too", () => {
    expect(
      who("Present: Councillor A. Jones (Chair); Councillors B. Evans and C. Rees. Representing Town and Community Councils: Councillors D. Pugh (Sample Town Council) and E. Lloyd (Sample Community Council)."),
    ).toEqual([
      ["A. Jones", "present", "Chair"],
      ["B. Evans", "present", null],
      ["C. Rees", "present", null],
    ]);
    // A joint committee lists members council by council, and its apologies don't say whose they are.
    expect(
      who(
        "Representing Sample County Borough Council – Councillor A. Jones (Substitute for Councillor B. Jones) and C. Jones.\n\nRepresenting the Vale of Glamorgan Council – Councillors D. Pugh and E. Lloyd.",
        "This was received from Councillor F. Morgan.",
      ),
    ).toEqual([
      ["D. Pugh", "present", null],
      ["E. Lloyd", "present", null],
    ]);
  });

  it("reads a councillor's own page", () => {
    const p = parseValeProfile(fixture("councillor-perry.html"));
    expect(p.email).toBe("ianperry@valeofglamorgan.gov.uk");
    expect(p.phone).toBe("07927 588943");
    expect(p.roles).toEqual([
      { name: "Discretionary Housing Payments Review Committee", until: "13 July" },
      { name: "Equalities Consultative Forum", until: null },
      { name: "Place Scrutiny Committee", until: null },
      { name: "Planning Committee", until: null },
    ]);
    expect(valeCommitteeKey("Scrutiny (Place)")).toBe(valeCommitteeKey("Place Scrutiny Committee"));
    expect(valeCommitteeKey("Discretionary Housing Payments Review")).toBe(valeCommitteeKey("Discretionary Housing Payments Review Committee"));
    expect(p.attendance?.period).toBe("from the Annual Meeting on 13 May 2026 to the Annual Meeting on 24 May 2027");
    expect(p.attendance?.rows).toEqual([
      { name: "Council (including Annual Meeting)", url: expect.stringMatching(/\/agendas\/council\/council\.aspx$/), held: 2, attended: 2, apologies: null },
      { name: "Discretionary Housing Payments Review", url: expect.stringMatching(/Discretionary-Housing-Payments-Review\.aspx$/), held: null, attended: null, apologies: null },
      { name: "Planning", url: expect.stringMatching(/\/planning\/planning\.aspx$/), held: 4, attended: 4, apologies: null },
      { name: "Scrutiny (Place)", url: expect.stringMatching(/Scrutiny-Place\.aspx$/), held: 3, attended: 3, apologies: null },
    ]);
    const a = parseValeProfile(fixture("councillor-asbrey.html"));
    expect(a.email).toBe("aasbrey@valeofglamorgan.gov.uk");
    expect(a.roles).toContainEqual({ name: "Start Well Scrutiny Committee", until: null });
    expect(a.attendance?.rows.length).toBeGreaterThanOrEqual(3);
  });
});
