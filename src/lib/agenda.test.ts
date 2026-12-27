import { describe, expect, it } from "vitest";
import { agreesMinutes, inTwo, isRoutineItem, opening, tidyMinute, tidyTitle } from "./agenda";

describe("agenda items", () => {
  it("leaves out routine items", () => {
    for (const t of [
      "Simultaneous Translation",
      "DECLARATIONS OF PERSONAL INTEREST",
      "TO SIGN AS A CORRECT RECORD THE DECISION RECORD OF THE MEETING HELD ON THE 21ST SEPTEMBER 2026",
      "PART A",
      "Chairs Announcements",
      "ELECT CHAIR",
      "VICE-CHAIR",
      "URGENT BUSINESS",
      "Attendance and Apologies / Croeso ac Ymddiheuriadau",
      "Action Sheet / Taflen Weithredu",
      "Live Event",
      "To Consider items from the Cabinet Forward Work Programme",
      "1. Apologies for absence",
      "Part 3",
      "PART 4",
      "Agenda.",
      "Public Open Forum.",
      "Agenda Part 1 (Public)",
      "Agenda - Part I",
      "Absence of Members (if any)",
      "Confirmation of Minutes - 17 November 2026",
      "Public Notice",
      "Forward Plan",
      "The Decision Planner",
      "Referrals",
      "Matters referred by Scrutiny Committees",
      "Items Recommended to Cabinet via Cabinet Members",
      "Recommendations to Council",
      "Cabinet Key Decisions",
      "Questions from Members of the Public to Cabinet",
      "Any items which the Chair has decided are urgent (Part I)",
      "To receive declarations of interest and the nature of such interests under the Council's Code of Conduct",
    ])
      expect(isRoutineItem(t), t).toBe(true);
    for (const t of [
      "TACKLING POVERTY SUPPORT FUND 2026/27",
      "Bulky Waste Collection Charges",
      "Capital Programme 2027/28",
      "Forward Plan for Housing Delivery",
      "Public Notice of Proposed Parking Charges",
      "Blaenau Gwent Local Development Plan Annual Monitoring Report 2025-26",
      "QUESTION FROM COUNCILLOR TYSSUL EVANS TO COUNCILLOR LINDA EVANS, LEADER OF THE COUNCIL",
      "Renewal of a Sexual Entertainment Venue Licence - Playhouse Gentlemen's Club, 32 St Mary Street",
    ])
      expect(isRoutineItem(t), t).toBe(false);
  });

  it("leaves out the routine items that other councils name in their own way, as whole titles only", () => {
    for (const t of [
      "Petitions",
      "Deputations and Petitions",
      "Members’ Questions",
      "Public Participation (15 minutes)",
      "Questions from Councillors",
      "Order of Business",
      "Dates of Future Meetings",
      "Thought for the Day",
      "Prayers",
      "Appointment of a Chair",
      "Lord Mayor's Announcements",
      "Leader's Announcements",
      "Scrutiny Work Plan",
      "Committee Work Programme",
      "To receive apologies for absence",
    ])
      expect(isRoutineItem(t), t).toBe(true);
    for (const t of ["Petition: a crossing for Sample Lane", "Questions and answers on the leisure contract", "Appointment of Chairs and Deputy Chairs of the area panels", "Work Plan for Sample Park", "Deputation from Friends of Sample Wood"])
      expect(isRoutineItem(t), t).toBe(false);
  });

  it("leaves out a committee's own list of what is to come, whatever the council calls it", () => {
    for (const t of [
      "Overview and Scrutiny Work Programme 2026/27",
      "Audit Committee Work Plan",
      "Scrutiny Committee Workplan",
      "CORPORATE OVERVIEW AND SCRUTINY COMMITTEE - WORK PROGRAMME 2026/27.",
      "Executive’s Forward Plan of Key and Non-Key Decisions:",
      "Forward Plan of Executive Decisions",
      "Forward Plan relating to the Committee's Terms of Reference",
      "To review the Forward Work Programmes",
      "Work Plan 2026-27",
      "Draft Committee Work Plan",
    ])
      expect(isRoutineItem(t), t).toBe(true);
    for (const t of ["Highways Work Programme for Sample Road", "Carriageway Work Programme 2027/28", "Forward Programme of Key Procurements", "Pension Board Training and Work Plan", "Five-year Housing Work Plan"])
      expect(isRoutineItem(t), t).toBe(false);
  });

  it("leaves out going into private, in the ways councils put it", () => {
    for (const t of [
      "Items Likely to be Taken in Private",
      "Private Business",
      "Restricted Items",
      "Reports Containing Exempt or Confidential Information",
      "Reports Not for Publication",
      "To consider passing the following resolution to exclude the press and public",
      "To resolve that the public and press be excluded from the meeting for the following items",
      "Matters from which the public may be excluded",
      "Public and Press",
      "Exemption of the Press and Public",
    ])
      expect(isRoutineItem(t), t).toBe(true);
    for (const t of ["Private Rented Housing Strategy", "Restricted Byway 12, Sample Lane", "Exempt Accommodation Oversight", "Press and Public Relations Review", "Exemptions from Contract Procedure Rules", "Confidential Reporting Review"])
      expect(isRoutineItem(t), t).toBe(false);
  });

  it("keeps business that starts with a routine word", () => {
    for (const t of [
      "Introduction of Weekly Food Waste Collections",
      "INTRODUCTION OF A FEE FOR CHANGE OF USE ENQUIRIES",
      "Exclusions and Suspensions 2025-26 - Annual Update",
      "Urgent Care Performance Report",
      "Urgent Item - Household Energy Payment Policy 2027",
      "Urgent Item - Election of Leader of the Council",
      "Urgent decision relating to the Sample Theatre contract",
      "Matters referred to Cabinet by the Overview and Scrutiny Committee - Sample Village - Award of Contracts",
      "EXEMPT - SAMPLE WAREHOUSE LEASE",
      "Election of Leader of the Council",
      "Election of the Lord Mayor 2027/28",
      "To receive, consider and adopt the recommendations set out in the Minutes of the Meetings of the Cabinet",
    ])
      expect(isRoutineItem(t), t).toBe(false);
    for (const t of ["Introduction", "Introductions and Apologies", "Urgent Business - To consider any item which the Chair decides is urgent", "Urgent Items: None", "Matters referred from Scrutiny or Council (if any)", "Election of Vice-Chair", "Urgent Decisions Taken"])
      expect(isRoutineItem(t), t).toBe(true);
  });

  it("tells a meeting agreeing the last minutes from other business", () => {
    for (const t of [
      "Minutes",
      "3. MINUTES",
      "Minutes of the meeting held on Thursday 24 September 2026",
      "Unrestricted Minutes",
      "To approve and sign as a correct record the minutes of the Council meeting held on 11 November 2026",
      "Confirmation of the Minutes of the Previous Meeting",
      "Minute of Meeting of 3 November 2026",
      "Cofnodion y cyfarfod blaenorol",
    ])
      expect(agreesMinutes(t), t).toBe(true);
    for (const t of ["20 Minute Neighbourhoods", "Minute's Silence", "Public Question Time (15 minutes)", "New School (Minute for Confirmation)", "Budget 2027/28"])
      expect(agreesMinutes(t), t).toBe(false);
  });

  it("turns shouted titles into sentences", () => {
    expect(tidyTitle("TACKLING POVERTY SUPPORT FUND 2026/27")).toBe("Tackling Poverty Support Fund 2026/27");
    expect(tidyTitle("QUESTION FROM COUNCILLOR TYSSUL EVANS TO COUNCILLOR LINDA EVANS, LEADER OF THE COUNCIL")).toBe(
      "Question from Councillor Tyssul Evans to Councillor Linda Evans, Leader of the Council",
    );
    expect(tidyTitle("BRING YOUR OWN DEVICE (BYOD) POLICY")).toBe("Bring Your Own Device (BYOD) Policy");
    expect(tidyTitle("APPOINTMENT OF LA GOVERNORS")).toBe("Appointment of LA Governors");
    expect(tidyTitle("NHS DENTISTRY IN ST EXAMPLE'S WARD")).toBe("NHS Dentistry in St Example's Ward");
    expect(tidyTitle("HMO LICENSING AND THE SEND STRATEGY: EXAMPLE LETTINGS LTD")).toBe("HMO Licensing and the SEND Strategy: Example Lettings Ltd");
    expect(tidyTitle("EXAMPLETON (OAK ROAD AND BURY LANE) (PROHIBITION OF WAITING) ORDER 2025")).toBe("Exampleton (Oak Road and Bury Lane) (Prohibition of Waiting) Order 2025");
    expect(tidyTitle("MODERNISING EDUCATION PROGRAMME - TO CONSIDER A CONSULTATION DOCUMENT ON YSGOL BLAENAU")).toBe(
      "Modernising Education Programme - to Consider a Consultation Document on Ysgol Blaenau",
    );
    expect(tidyTitle("3. Bulky Waste Collection Charges")).toBe("Bulky Waste Collection Charges");
    expect(tidyTitle("CCTV")).toBe("CCTV");
    expect(tidyTitle("Public Open Forum.")).toBe("Public Open Forum");
    expect(tidyTitle("25/02001/FUL LAND AT EXAMPLE ROAD")).toBe("25/02001/FUL Land at Example Road");
    expect(tidyTitle("2026-27 BUDGET MONITORING REPORT")).toBe("2026-27 Budget Monitoring Report");
    expect(tidyTitle("2027/28 Budget")).toBe("2027/28 Budget");
    expect(tidyTitle("10-12 High Street, Newtown")).toBe("10-12 High Street, Newtown");
    expect(tidyTitle("4. Budget update")).toBe("Budget update");
    expect(tidyTitle("12a) Budget update")).toBe("Budget update");
    expect(tidyTitle("Item 4 - Budget update")).toBe("Budget update");
    expect(tidyTitle("7 - Budget update")).toBe("Budget update");
    expect(tidyTitle("Report of the Director, Children's Services etc.")).toBe("Report of the Director, Children's Services etc");
    expect(tidyTitle("Update from U.K.")).toBe("Update from U.K.");
  });

  it("takes off an item's place on the agenda, where the council marks it as one", () => {
    for (const t of ["4. Budget update", "4.Budget update", "4: Budget update", "4) Budget update", "4a) Budget update", "4(a) Budget update", "4.10 Budget update", "4.1 - Budget update", "4.1Budget update", "7 - Budget update", "Item 4 Budget update", "Item 4: Budget update", "Agenda Item 9 -Budget update", "ITEM 12b – Budget update"])
      expect(tidyTitle(t), t).toBe("Budget update");
    expect(tidyTitle("Item 4 15-17 Example Street - New premises licence")).toBe("15-17 Example Street - New premises licence");
    expect(tidyTitle("2.1 - 26/500000/FULL - Land at Example Farm")).toBe("26/500000/FULL - Land at Example Farm");
    expect(tidyTitle("9. 21st Century Schools")).toBe("21st Century Schools");
    // Nothing else to show.
    for (const t of ["5.1", "Item 4", "7."]) expect(tidyTitle(t).length, t).toBeGreaterThan(0);
  });

  it("keeps a number that belongs to the title", () => {
    for (const t of [
      "16 Example Terrace, Exampleton",
      "15A Example Street, Exampleton",
      "2F1, 12 Example Road - Change of use",
      "27, 27a Example Street",
      "10 - 12 Example Street",
      "694 - Example Wood",
      "30 September 2026",
      "28 December - 1 January 2027 - Temporary Event Notice",
      "02.12.2026 Amendment Sheet",
      "2nd Quarter Finance Update",
      "50th Anniversary of the Example Bus Company",
      "20mph Speed Limit Policy",
      "5G masts",
      "3 Year Plan",
      "5-Year Monitor",
      "6 Month Review of Seats on Committees",
      "16+ Supported Accommodation",
      "9.40 am",
      "10:45 AM",
      "6.30 - 7.30pm - Informal marketplace",
      "7.5 tonne weight limit, Example Bridge",
      "Item 9 and 10 - Question responses",
    ])
      expect(tidyTitle(t), t).toBe(t);
    expect(tidyTitle("22ND OCTOBER, 2026")).toBe("22nd October, 2026");
    expect(tidyTitle("10-YEAR VISION DEVELOPMENT")).toBe("10-Year Vision Development");
    expect(tidyTitle("1A EXAMPLE HIGH STREET, LONDON")).toBe("1A Example High Street, London");
    expect(tidyTitle("BUDGET MONITORING (AS AT 30TH NOVEMBER 2026)")).toBe("Budget Monitoring (as at 30th November 2026)");
    // The kind of item is still told from its words.
    expect(isRoutineItem("5 Apologies for absence")).toBe(true);
  });

  it("takes off a council's own report number, and never a planning application's", () => {
    expect(tidyTitle("CAB/26/046 - Budget Monitoring Report 2026-2027")).toBe("Budget Monitoring Report 2026-2027");
    expect(tidyTitle("AUD/26/019 Statement of Accounts 2025-26")).toBe("Statement of Accounts 2025-26");
    expect(tidyTitle("CEEEP/26/005 - Climate Action Update")).toBe("Climate Action Update");
    expect(tidyTitle("COU/26/025 - POLITICAL PROPORTIONALITY")).toBe("Political Proportionality");
    for (const t of ["LW/23/0018 - Example Centre", "APP/25/01685 - Example Hall", "WKS/26/123 - Example Farm", "OUT/352888/24 - Example Mill", "CAB/26/0461 - Example Yard"]) {
      expect(tidyTitle(t)).toBe(t);
    }
    expect(tidyTitle("CAB/26/046")).toBe("CAB/26/046");
    expect(isRoutineItem("SCR/26/011 Minutes")).toBe(true);
  });

  it("gives a letter after an apostrophe a capital only in a name", () => {
    expect(tidyTitle("ANNUAL UPDATES TO THE COUNCIL'S CONSTITUTION")).toBe("Annual Updates to the Council's Constitution");
    expect(tidyTitle("CHILDREN’S SERVICES IMPROVEMENT PLAN")).toBe("Children’s Services Improvement Plan");
    expect(tidyTitle("MOTION FROM COUNCILLOR O'BRIEN AND COUNCILLOR D’ARCY")).toBe("Motion from Councillor O'Brien and Councillor D’Arcy");
    expect(tidyTitle("LOCAL GOVERNMENT REORGANISATION: 'MINDED-TO' DECISION")).toBe("Local Government Reorganisation: 'Minded-To' Decision");
    expect(tidyTitle("CYFLWYNIAD I'R PWYLLGOR")).toBe("Cyflwyniad I'r Pwyllgor");
  });

  it("joins letters spaced out for emphasis", () => {
    expect(tidyMinute("RESOLVED – (1) T H A T the report be noted")).toBe("RESOLVED – (1) THAT the report be noted");
    expect(tidyMinute("Item A and B were noted")).toBe("Item A and B were noted");
  });
});

describe("the opening of a long text", () => {
  it("leaves a short text alone", () => {
    expect(opening("The report was noted.")).toBe("The report was noted.");
    expect(opening("x".repeat(400))).toBe("x".repeat(400));
  });
  it("cuts at the end of a word and says there is more", () => {
    expect(opening("The Cabinet agreed the budget", 15)).toBe("The Cabinet…");
    expect(opening("The Cabinet agreed the budget", 11)).toBe("The Cabinet…");
    expect(opening("The Cabinet\n\nagreed the budget", 13)).toBe("The Cabinet…");
  });
  it("cuts a text with no spaces at the length asked for", () => {
    expect(opening("x".repeat(500), 20)).toBe(`${"x".repeat(20)}…`);
  });
  it("never gives more than was asked for, and one mark", () => {
    const long = "word ".repeat(10_000);
    expect(opening(long).length).toBeLessThanOrEqual(401);
  });
});

describe("a long text in two parts", () => {
  const line = "The Cabinet agreed the report. ";
  it("leaves a text alone that would hardly gain", () => {
    expect(inTwo("That the budget be approved.")).toEqual(["That the budget be approved.", null]);
    expect(inTwo("x".repeat(1800))).toEqual(["x".repeat(1800), null]);
  });
  it("parts it where a line ends", () => {
    const [start, rest] = inTwo(`${"1. That the budget be approved.\n".repeat(90)}End`);
    expect(start.length).toBeLessThanOrEqual(1200);
    expect(start.endsWith("approved.")).toBe(true);
    expect(rest!.startsWith("1. That")).toBe(true);
    expect(rest!.endsWith("End")).toBe(true);
  });
  it("parts it where a sentence ends when there are no lines, or none near", () => {
    expect(inTwo(line.repeat(100))[0].endsWith("report.")).toBe(true);
    expect(inTwo(`Agreed\n${line.repeat(100)}`)[0].endsWith("report.")).toBe(true);
  });
  it("keeps a line that introduces the next one with it", () => {
    const [start, rest] = inTwo(`${line.repeat(30)}\n\nThe reasons are:\n\n${line.repeat(60)}`);
    expect(start.endsWith("report.")).toBe(true);
    expect(rest!.startsWith("The reasons are:")).toBe(true);
  });
  it("loses nothing, whatever the text", () => {
    for (const text of [line.repeat(100), "x".repeat(5000), `${"word ".repeat(100)}\n\n${"word ".repeat(900)}`, `${"The reasons are:\n".repeat(200)}`]) {
      const [start, rest] = inTwo(text);
      expect(`${start}${rest}`.replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
    }
  });
});
