import { describe, expect, it } from "vitest";
import { TOPICS, topicsFor } from "./topics";

/** Each title is one that a council could publish, with every topic it belongs under and no other. Names of people and firms are made up. */
const filed = (cases: Array<[title: string, ...topics: string[]]>) => {
  for (const [title, ...topics] of cases) expect({ title, topics: topicsFor(title).sort() }).toEqual({ title, topics: topics.sort() });
};

describe("topicsFor", () => {
  it("files items under the right topics", () => {
    filed([
      ["Budget Proposals 2027/28", "budget"],
      ["Council Tax Base 2027/28", "budget"],
      ["Homelessness Strategy", "housing"],
      ["School Organisation Proposal: Ysgol Gymraeg Treganna", "schools"],
      ["Planning application 25/01234/MJR, land at Llanishen", "planning"],
      ["20mph speed limit review", "transport"],
      ["Recycling Strategy", "waste"],
      ["Local Flood Risk Management Strategy", "climate"],
      ["Pride in Place: Ten-Year Plan", "economy"],
      ["Library Strategy 2026-2030", "leisure-culture"],
      ["Corporate Parenting Annual Report", "social-care"],
      ["Review of Polling Districts and Polling Places", "council-running"],
    ]);
  });

  it("knows the words and initials of all four nations", () => {
    filed([
      ["Medium Term Financial Strategy (MTFS) update", "budget"],
      ["Provisional Outturn Quarter 2", "budget"],
      ["HRA Business Plan", "housing"],
      ["Right to Buy receipts", "housing"],
      ["SEND Improvement Plan", "schools"],
      ["ALN Reform Update", "schools"],
      ["Submission of the Local Plan for Examination", "planning"],
      ["Replacement LDP: Delivery Agreement", "planning"],
      ["IJB Annual Performance Report", "social-care"],
      ["Families First Partnership Programme", "social-care"],
      ["LEVI Charging Fund", "transport"],
      ["Public Space Protection Order: dog fouling", "community-safety"],
      ["Visitor Levy Consultation", "economy"],
      ["Gaelic Language Plan", "leisure-culture"],
    ]);
  });

  it("leaves procedural items alone", () => {
    filed([
      ["Apologies for absence"],
      ["Declarations of Interest"],
      ["Disclosure of personal and prejudicial interests under the Code of Conduct"],
      ["Minutes of the previous meeting"],
      ["Minutes of the Planning Committee held on 4 November 2026"],
      ["Exclusion of the press and public"],
      ["Overview and Scrutiny Committee Work Programme"],
      ["Date and time of next meeting"],
    ]);
    // A numbered minute carried forward is about whatever it names.
    filed([["Minute 330 - Options for Reducing Fly-tipping", "waste"]]);
  });

  it("doesn't match words inside other words", () => {
    filed([["Part B report"], ["Carpark lease"], ["To send a letter to the Minister"]]);
  });

  // Where something is, or who wrote the report, is not what the item is about. These were most of the wrong filings until December 2026.
  it("is not misled by an address", () => {
    filed([
      ["Lease of 12 Station Road"],
      ["Disposal of land at Park Lane"],
      ["Sale of the former Mill Lane School site"],
      ["Units 4 and 5, Riverside Business Park: new lease"],
      ["Traffic order: School Lane", "transport"],
      ["111 Constitution Street: change of use", "planning"],
    ]);
  });

  it("is not misled by who wrote it or where it went", () => {
    filed([
      ["Report of the Director of Housing, Planning and Education on emergency planning", "community-safety"],
      ["Referral from the Housing and Homelessness Scrutiny Committee: Street Lighting", "transport"],
      ["Quarter 2 Budget Monitoring - Planning Policy Committee", "budget"],
      ["Appointment of the Director of Adult Social Care and Health", "council-running"],
    ]);
    // Unless the office is all there is to go by.
    filed([
      ["Update from the Cabinet Member for Housing", "housing"],
      ["Questions to the Executive Councillor for Waste, Parks, Leisure and Licensing"],
    ]);
  });

  it("tells one meaning of a word from another", () => {
    filed([
      ["Multi-storey car parks: opening hours", "transport"],
      ["Friends of the Country Park: annual report", "climate"],
      ["Workforce Planning Update"],
      ["Community Planning Partnership Update"],
      ["Fire and Rescue Local Plan", "community-safety"],
      ["Carbon Budget Progress Report", "climate"],
      ["Wildlife and Countryside Act 1981: addition of a footpath", "transport"],
      ["Pavement Licence Fees", "community-safety"],
      ["Licence to occupy a room at the Town Hall"],
      ["Selective Licensing of Private Rented Homes", "housing"],
      ["House in Multiple Occupation Licence (Renewal): 5 Albany Terrace", "housing"],
      ["Amendments to the Constitution: Contract Procedure Rules", "council-running"],
      ["Questions under Standing Order 8 in accordance with the Constitution"],
      ["Suicide Audit"],
    ]);
  });

  it("gives the staff pension fund no topic", () => {
    filed([["Pension Fund Annual Accounts and Audit Plan"], ["LGPS Governance Review"]]);
  });

  it("gives one person's case no topic", () => {
    for (const title of [
      "School Transport Appeal (Pre-16) – QZ",
      "Home to School Transport Appeal - QZ & ZQ",
      "Application for Private Hire Driver’s Licence – A Person",
      "Review of a Combined Hackney Carriage / Private Hire Drivers Licence",
      "To consider the renewal of a hackney carriage driver (HCD) licence (QZ)",
      "Private Hire Vehicle Licence (Renewal) - A Person",
      "Hearing to consider private hire driver application",
      "Fit and proper person determination",
    ])
      expect(topicsFor(title)).toEqual([]);
    for (const [title, topic] of [
      ["Hackney Carriage and Private Hire Driver Licence Fees 2027/28", "community-safety"],
      ["Taxi and Private Hire Licensing Policy", "community-safety"],
      ["School Transport Appeals: changes to the process", "transport"],
      ["School transport appeal process review", "transport"],
    ])
      expect(topicsFor(title)).toContain(topic);
  });

  it("takes a planning application for what it is, not for what comes with any building", () => {
    filed([
      ["26/00430/FULMAJ - Erection of 53 homes with parking, landscaping, cycle storage and open space", "planning"],
      ["LA04/2026/0030/F - Residential development, land north of St Mary's Primary School", "planning"],
      ["DM/26/0454 - Refuse transfer station and recycling centre", "planning", "waste"],
      ["Application No. 26/01676/FUL - Riverside Leisure Centre", "leisure-culture", "planning"],
    ]);
  });

  it("takes an application for a licence for what it is, not for the name of the place", () => {
    filed([
      ["Application for a Premises Licence: The Old Library, High Street", "community-safety"],
      ["Variation of premises licence: Park Primary School", "community-safety"],
      ["Temporary Event Notice Application: Bowling Club", "community-safety"],
    ]);
  });

  it("goes by the committee where the title is only an address", () => {
    const address = "68 Harbour Street, AB1 2CD";
    expect(topicsFor(address)).toEqual([]);
    expect(topicsFor(address, null, { kind: "planning", name: "Development Management Committee" })).toEqual(["planning"]);
    expect(topicsFor(address, null, { kind: "regulatory", name: "Licensing Sub-Committee" })).toEqual(["community-safety"]);
    expect(topicsFor(address, null, { kind: "cabinet", name: "Cabinet" })).toEqual([]);
    expect(topicsFor("26/P/00893 - Riverside Lido", null, { kind: "planning", name: "Planning Committee" }).sort()).toEqual(["leisure-culture", "planning"]);
    // A year is not an application's number, and routine business is routine there too.
    expect(topicsFor("Work plan 2026/2027", null, { kind: "planning", name: "Planning Committee" })).toEqual([]);
    expect(topicsFor("Minutes of the last meeting", null, { kind: "planning", name: "Planning Committee" })).toEqual([]);
  });

  it("reads the headline of our summary as well as the title", () => {
    expect(topicsFor("Notice of Motion 3")).toEqual([]);
    expect(topicsFor("Notice of Motion 3", "Motion on bus fares for young people passed")).toEqual(["transport"]);
  });

  it("gives every topic a name, a note and an address of its own", () => {
    expect(new Set(TOPICS.map((t) => t.slug)).size).toBe(TOPICS.length);
    for (const t of TOPICS) for (const text of [t.en, t.cy, t.noteEn, t.noteCy]) expect(text.trim()).not.toBe("");
  });
});
