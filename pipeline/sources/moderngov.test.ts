/**
 * The fixtures come from the Senedd's ModernGov site, which runs the same
 * software as the councils and returns the same XML. Add council fixtures
 * (Cardiff first) under pipeline/fixtures/moderngov/ as they are collected.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decisionOf } from "../lib/decided";
import {
  attendanceStatus,
  committeeKind,
  committeeRole,
  isDeclarationsItem,
  isDeletedMeeting,
  isProceduralItem,
  parseCommittees,
  isCommitteeList,
  parseCommitteesByUser,
  parseCouncillorsByWard,
  parseMeeting,
  parseMeetings,
  partyIdFor,
  resolvedText,
  splitHonorific,
  startTime,
} from "./moderngov";

const fixture = (name: string) =>
  readFileSync(path.join(import.meta.dirname, "../fixtures/moderngov", name), "utf8");

describe("parseCouncillorsByWard", () => {
  const rows = parseCouncillorsByWard(fixture("mg-councillors-by-ward.xml"));
  it("reads every councillor with a ward and slug", () => {
    expect(rows.length).toBeGreaterThan(50);
    for (const r of rows) {
      expect(r.id).toBeGreaterThan(0);
      expect(r.ward).not.toBe("");
      expect(r.wardSlug).toMatch(/^[a-z0-9-]+$/);
    }
  });
  // Made-up people, as the service lists them.
  const one = (fullusername: string, keyposts = "") =>
    parseCouncillorsByWard(
      `<councillorsbyward><wards><ward><wardtitle>Example</wardtitle><councillors><councillor><councillorid>1</councillorid><fullusername>${fullusername}</fullusername><keyposts>${keyposts}</keyposts></councillor></councillors></ward></wards></councillorsbyward>`,
    );
  it("leaves out an empty seat, and a councillor marked as having died", () => {
    for (const name of ["Vacancy", "Vacant", "Councillor Vacancy", "Councillor Ann Example (Deceased)"]) expect(one(name), name).toEqual([]);
    expect(one("Councillor Ann Example")).toHaveLength(1);
  });
  it("splits a councillor's posts, and drops an empty one", () => {
    // How Oxford's service wrote its leader's posts on 24 December 2026.
    const posts = (keyposts: string) => one("Councillor Ann Example", keyposts)[0].keyPosts;
    expect(posts("Leader of the Council, , Cabinet Member for Partnership Working")).toEqual(["Leader of the Council, Cabinet Member for Partnership Working"]);
    expect(posts("Cabinet Member for Housing, Parks and Leisure; ; Mayor's Deputy")).toEqual(["Cabinet Member for Housing, Parks and Leisure", "Mayor's Deputy"]);
    expect(posts("")).toEqual([]);
  });
});

describe("splitHonorific", () => {
  it("drops Councillor and plain titles, keeps academic ones", () => {
    expect(splitHonorific("Councillor Jane Jones")).toEqual({ name: "Jane Jones", honorific: null });
    expect(splitHonorific("Cllr Dr Jane Jones")).toEqual({ name: "Jane Jones", honorific: "Dr" });
    expect(splitHonorific("Councillor Mrs Ann Hughes")).toEqual({ name: "Ann Hughes", honorific: null });
    expect(splitHonorific("Y Cynghorydd Huw Thomas")).toEqual({ name: "Huw Thomas", honorific: null });
  });
});

describe("parseCommittees", () => {
  it("reads IDs, titles and expiry", () => {
    const rows = parseCommittees(fixture("mg-committees.xml"));
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.every((r) => r.id > 0 && r.title)).toBe(true);
    expect(rows.some((r) => r.expired)).toBe(true);
  });
});

describe("isCommitteeList", () => {
  it("knows a list of committees, an empty one too, from a page of the site's own", () => {
    expect(isCommitteeList(fixture("mg-committees-by-user-426.xml"))).toBe(true);
    expect(isCommitteeList(fixture("mg-committees.xml"))).toBe(true);
    expect(isCommitteeList('<?xml version="1.0" encoding="utf-8"?><committees><committeescount> 0</committeescount></committees>')).toBe(true);
    expect(isCommitteeList('<?xml version="1.0" encoding="utf-8"?><committees/>')).toBe(true);
    expect(isCommitteeList("<!DOCTYPE html><html><body><h1>Committees: down for maintenance</h1></body></html>")).toBe(false);
    expect(isCommitteeList("")).toBe(false);
  });
});

describe("parseCommitteesByUser", () => {
  it("reads committee IDs and roles", () => {
    const rows = parseCommitteesByUser(fixture("mg-committees-by-user-426.xml"));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].committeeId).toBeGreaterThan(0);
  });
});

describe("parseMeetings", () => {
  it("reads meeting IDs, dates and times", () => {
    const rows = parseMeetings(fixture("mg-meetings-908-2026-10.xml"));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (r.time) expect(r.time).toMatch(/^\d{2}:\d{2}$/);
    }
  });
});

describe("startTime", () => {
  // The forms found in 189 councils' calendars on 25 December 2026, the commonest first.
  it.each([
    ["6.30 pm", "18:30"],
    ["10.00 am", "10:00"],
    ["9.30 am", "09:30"],
    ["7.00 p.m.", "19:00"],
    ["7:30 pm", "19:30"],
    ["10:00am", "10:00"],
    ["12.30 pm", "12:30"],
    ["12.00 pm", "12:00"],
    ["11.00 a.m.", "11:00"],
    ["6:30pm", "18:30"],
    ["18.30", "18:30"],
    ["09.30", "09:30"],
    ["1400 hrs", "14:00"],
    ["7 pm", "19:00"],
    ["12 noon", "12:00"],
    ["12.00 noon", "12:00"],
    ["Noon", "12:00"],
    ["10.00 am - 12.30 pm", "10:00"],
    ["5.45 pm or on the rising of Cabinet", "17:45"],
    ["14.00 pm", "14:00"],
  ])("reads %s", (words, time) => {
    expect(startTime(words)).toBe(time);
  });

  it.each(["", "TBC", "On the rising of Council", "6.30", "10", "100", "12.30 am", "0.00 am", "00.00", "24.00", "8.75 pm"])("gives no time for %j: it isn't one, or it could be either end of the day", (words) => {
    expect(startTime(words)).toBeNull();
  });
});

describe("parseMeeting", () => {
  const m = parseMeeting(fixture("mg-meeting-16304.xml"))!;
  it("reads the meeting, its items in order and attendees", () => {
    expect(m.meetingId).toBe(16304);
    expect(m.date).toBe("2026-10-19");
    // When it was called for, not the minute it began (13.31).
    expect(m.time).toBe("13:30");
    expect(m.items.length).toBeGreaterThan(3);
    expect(m.items.map((i) => i.seq)).toEqual(m.items.map((_, i) => i + 1));
    expect(m.attendees.length).toBeGreaterThan(3);
    expect(m.attendees.find((a) => a.name === "Cristiana Emsley")?.role).toBe("Chair");
  });
  it("keeps documents with their URLs", () => {
    const docs = m.items.flatMap((i) => i.documents);
    for (const d of docs) expect(d.url).toMatch(/^https:\/\//);
  });
  it("puts back the slash that one council's service leaves out of its documents' addresses", () => {
    const document = (url: string) => `<linkeddoc><attachmentid>24399</attachmentid><title>Report</title><url>${url}</url></linkeddoc>`;
    const meeting = (...urls: string[]) => parseMeeting(`<meeting><meetingid>1</meetingid><agendaitems><agendaitem><agendaitemid>1</agendaitemid><agendaitemtitle>Budget</agendaitemtitle><linkeddocuments>${urls.map(document).join("")}</linkeddocuments></agendaitem></agendaitems></meeting>`)!;
    const urls = meeting("https://democracy.hyndburnbc.gov.ukmgConvert2PDF.aspx?ID=24399", "https://democracy.example.gov.uk/mgConvert2PDF.aspx?ID=24399", "https://democracy.example.gov.uk/documents/s1/mgReport.aspx.pdf").items[0].documents.map((d) => d.url);
    expect(urls).toEqual(["https://democracy.hyndburnbc.gov.uk/mgConvert2PDF.aspx?ID=24399", "https://democracy.example.gov.uk/mgConvert2PDF.aspx?ID=24399", "https://democracy.example.gov.uk/documents/s1/mgReport.aspx.pdf"]);
  });
  it("reads a title, a place and a document's name without the web page's codes and tags", () => {
    const typed = parseMeeting(
      `<meeting><meetingid>1</meetingid><meetinglocation>Town Hall, and &lt;a href="https://www.youtube.com/user/Example"&gt; YouTube &lt;/a&gt;</meetinglocation>
        <agendaitems><agendaitem><agendaitemid>1</agendaitemid><agendaitemtitle>Example Road,&lt;br/&gt;Exampleton</agendaitemtitle><minutesnonemptyhtmlbody>&lt;p&gt;Agreed:&lt;/p&gt;&lt;p&gt;&amp;Oslash;&amp;nbsp; to keep it at 20&amp;deg;C&lt;/p&gt;</minutesnonemptyhtmlbody>
        <linkeddocuments><linkeddoc><attachmentid>2</attachmentid><title>Appendix&amp;nbsp;A</title><url>https://democracy.example.gov.uk/s2/a.pdf</url></linkeddoc></linkeddocuments></agendaitem></agendaitems></meeting>`,
    )!;
    expect(typed.location).toBe("Town Hall, and YouTube");
    expect(typed.items.map((i) => [i.title, i.minutes, i.documents[0].title])).toEqual([["Example Road, Exampleton", "Agreed:\n\n• to keep it at 20°C", "Appendix A"]]);
  });
  it("reads the decisions a council publishes before its minutes", () => {
    const early = parseMeeting(fixture("mg-meeting-decisions.xml"))!;
    expect([early.decisionsPublished, early.minutesPublished]).toEqual([true, false]);
    expect(early.items.map((i) => i.minutes)).toEqual([null, null, null, null]);
    expect(early.items[1].decision).toBeNull();
    expect(early.items[2].decision).toBe(
      "(1) That Cabinet approved the opening hours in Appendix 1 from 1 April 2027; and\n\n(2) That a report on how the libraries are used come back in the autumn.",
    );
    // "Minutes" and going into private are no decisions about the area.
    expect(early.items.map((i) => decisionOf(i) !== null)).toEqual([false, false, true, false]);
  });
});

describe("isDeletedMeeting", () => {
  // Edinburgh's reply for a meeting it had deleted, 22 December 2026.
  const deleted = fixture("mg-meeting-deleted-8118.xml");

  it("knows a meeting the council has deleted", () => {
    expect(isDeletedMeeting(deleted, 8118)).toBe(true);
    expect(parseMeeting(deleted)).toBeNull();
  });

  it("does not take another meeting's reply, a live meeting or an error for a deleted one", () => {
    expect(isDeletedMeeting(deleted, 8439)).toBe(false);
    expect(isDeletedMeeting(fixture("mg-meeting-16304.xml"), 16304)).toBe(false);
    expect(isDeletedMeeting("<html><body>Error</body></html>", 8118)).toBe(false);
    expect(isDeletedMeeting("", 8118)).toBe(false);
  });
});

describe("committeeKind", () => {
  it("classifies council bodies by title", () => {
    expect(committeeKind("Council")).toBe("council");
    expect(committeeKind("County Council")).toBe("council");
    expect(committeeKind("Cabinet")).toBe("cabinet");
    expect(committeeKind("Economy & Culture Scrutiny Committee")).toBe("scrutiny");
    expect(committeeKind("Planning Committee")).toBe("planning");
    expect(committeeKind("Weekly Planning Lists")).toBe("other");
    expect(committeeKind("Public Protection Committee")).toBe("other");
    expect(committeeKind("Governance and Audit Committee")).toBe("regulatory");
    expect(committeeKind("Licensing Sub Committee")).toBe("regulatory");
    expect(committeeKind("Ordinary Meeting of the Council")).toBe("council");
    expect(committeeKind("Flintshire County Council")).toBe("council");
    expect(committeeKind("The Executive")).toBe("cabinet");
    expect(committeeKind("Executive Board")).toBe("cabinet");
    expect(committeeKind("Cabinet Scrutiny Committee")).toBe("scrutiny");
    expect(committeeKind("Pwyllgor Cynllunio")).toBe("planning");
    expect(committeeKind("Cyngor")).toBe("council");
  });
  it("knows full Council by the names councils give it", () => {
    for (const t of ["Full Council", "Annual Council", "Annual Council / Mayor Making", "Council - Annual Meeting", "Extraordinary Council", "Special Meeting of Council", "Budget Council", "Council Assembly", "Court of Common Council", "Borough Council"]) expect(committeeKind(t), t).toBe("council");
    for (const t of ["Council Tax Setting Committee", "Youth Council", "Council Housing Board", "Council Tax Resolution Committee", "Constitution of Surrey Heath Borough Council"]) expect(committeeKind(t), t).not.toBe("council");
  });
  it("reads past the council's own name", () => {
    const cornwall = { nameEn: "Cornwall Council", shortEn: "Cornwall" };
    const adur = { nameEn: "Adur District Council", shortEn: "Adur" };
    expect(committeeKind("Cornwall Council", cornwall)).toBe("council");
    expect(committeeKind("Adur Council", adur)).toBe("council");
    expect(committeeKind("Adur Cabinet", adur)).toBe("cabinet");
    expect(committeeKind("Adur Planning Committee", adur)).toBe("planning");
  });
  it("reads past either of a council's two names", () => {
    const edinburgh = { nameEn: "City of Edinburgh Council", shortEn: "Edinburgh", also: "City of Edinburgh" };
    expect(committeeKind("The City of Edinburgh Council", edinburgh)).toBe("council");
    expect(committeeKind("Edinburgh Council", edinburgh)).toBe("council");
    const lynn = { nameEn: "Borough Council of King's Lynn and West Norfolk", shortEn: "King's Lynn and West Norfolk", also: "Kings Lynn and West Norfolk" };
    for (const t of ["King's Lynn and West Norfolk Borough Council Cabinet", "Kings Lynn & West Norfolk Borough Council Cabinet", "King’s Lynn and West Norfolk Cabinet"]) expect(committeeKind(t, lynn), t).toBe("cabinet");
  });
  it("knows a planning committee by its other names, and what only sounds like one", () => {
    for (const t of ["Development Control Committee", "Development Management Committee", "Strategic Development Committee", "Plans Committee"]) expect(committeeKind(t), t).toBe("planning");
    for (const t of ["Community Planning Partnership Board", "Emergency Planning Committee", "Transport Planning Group", "Economic Development Committee"]) expect(committeeKind(t), t).toBe("other");
  });
  it("knows a Cabinet by its other names", () => {
    for (const t of ["Executive Committee", "Council Executive", "Leadership Team", "Public Cabinet", "Mayor and Cabinet"]) expect(committeeKind(t), t).toBe("cabinet");
    expect(committeeKind("Youth Cabinet")).toBe("other");
  });
});

describe("committeeRole", () => {
  it("separates chairs, vice-chairs and substitutes", () => {
    expect(committeeRole("Chair")).toBe("chair");
    expect(committeeRole("Vice-Chair")).toBe("vice-chair");
    expect(committeeRole("Deputy Chair")).toBe("vice-chair");
    expect(committeeRole("Substitute")).toBe("substitute");
    expect(committeeRole("Committee Member")).toBe("member");
    expect(committeeRole("Leader of Opposition Observer")).toBe("observer");
    expect(committeeRole("Co-opted Member")).toBe("observer");
    // Scotland.
    for (const chair of ["Convener", "Convenor"]) expect(committeeRole(chair)).toBe("chair");
    for (const vice of ["Vice-Convener", "Depute Convener", "Depute Chair"]) expect(committeeRole(vice)).toBe("vice-chair");
  });
  it("counts those who share the chair as chairs, and stand-ins and people with no vote as neither", () => {
    for (const chair of ["Co-Chair", "Joint Chair", "Presiding Member", "in the Chair", "Adur Chair", "Worthing Chair"]) expect(committeeRole(chair)).toBe("chair");
    for (const vice of ["Deputy Presiding Member", "Worthing Vice-Chair"]) expect(committeeRole(vice)).toBe("vice-chair");
    for (const other of ["Standing Deputy", "Reserve", "Substitute Member", "Substitutes", "Conservative Deputy", "Independent Group Deputy"]) expect(committeeRole(other)).toBe("substitute");
    for (const other of ["Guest", "Co-Optee", "Non-voting Member", "Officer", "Advisory Member", "Attendee"]) expect(committeeRole(other)).toBe("observer");
    // Members with an office elsewhere sit and vote like the others.
    for (const member of ["Mayor", "Leader of the Council", "ex-Officio", "Spokesperson", "Deputy Leader", "Deputy", "Adur Member", "Shadow Chairman"]) expect(committeeRole(member)).toBe("member");
  });
});

describe("attendanceStatus", () => {
  it("normalises ModernGov wording", () => {
    expect(attendanceStatus("Present, as expected")).toBe("present");
    expect(attendanceStatus("Present, as substitute")).toBe("substitute");
    expect(attendanceStatus("Apologies")).toBe("apologies");
    expect(attendanceStatus("Apologies, sent representative")).toBe("sent_substitute");
    expect(attendanceStatus("Expected")).toBe("expected");
    expect(attendanceStatus("In attendance")).toBe("in_attendance");
  });
});

describe("partyIdFor", () => {
  it("reads Northern Irish and Scottish parties, SDLP before Labour", () => {
    expect(partyIdFor("Social Democratic and Labour Party")).toBe("sdlp");
    expect(partyIdFor("Sinn Fein")).toBe("sf");
    expect(partyIdFor("Democratic Unionist Party")).toBe("dup");
    expect(partyIdFor("Alliance Party")).toBe("alliance");
    expect(partyIdFor("Ulster Unionist Party")).toBe("uup");
    expect(partyIdFor("Traditional Unionist Voice")).toBe("tuv");
    expect(partyIdFor("People Before Profit Alliance")).toBe("pbp");
    expect(partyIdFor("Scottish National Party")).toBe("snp");
    expect(partyIdFor("Scottish Labour")).toBe("lab");
  });

  it("reads the names Open Council Data and councils really use", () => {
    expect(partyIdFor("SDLP (Social Democratic & Labour Party)")).toBe("sdlp");
    expect(partyIdFor("Labour & Co-operative")).toBe("lab");
    expect(partyIdFor("(Reform UK)")).toBe("reform");
    expect(partyIdFor("Reform")).toBe("reform");
    expect(partyIdFor("ReformUK")).toBe("reform");
    expect(partyIdFor("Reform-UK")).toBe("reform");
    expect(partyIdFor("Reform UK Wales Group")).toBe("reform");
    expect(partyIdFor("(Green)")).toBe("green");
    expect(partyIdFor("Lewisham Green Party Group")).toBe("green");
    expect(partyIdFor("Wales Green Party")).toBe("green");
  });

  it("leaves local groups whose name only sounds like a party", () => {
    expect(partyIdFor("Guildford Greenbelt Group")).toBeNull();
    expect(partyIdFor("New Chartist Reform Group")).toBeNull();
  });

  it("tells the Greens from Plaid Cymru", () => {
    expect(partyIdFor("Green Party / Plaid Werdd")).toBe("green");
    expect(partyIdFor("Wales Green Party / Plaid Werdd Cymru")).toBe("green");
    expect(partyIdFor("Plaid Cymru a'r Blaid Werdd")).toBeNull();
    expect(partyIdFor("Plaid Cymru, Green Party, Common Ground")).toBeNull();
    expect(partyIdFor("Plaid Cymru - The Party of Wales")).toBe("pc");
  });
  it("gives a party no seat of a group it shares with others", () => {
    // Worthing's, Ribble Valley's, Westmorland and Furness's, Rochford's, Shropshire's and Sutton's lists, 1 January 2027.
    for (const group of ["Green and Independent Alliance", "Green & Progressive Liberal Group", "Independent/Green", "Liberal Democrats & Independents", "Green and Progressive Independent", "Labour Coop and Independent"]) expect(partyIdFor(group), group).toBeNull();
    // Nobody's today: two parties in one group, in either order.
    for (const group of ["Labour and Liberal Democrat Group", "Liberal Democrat/Labour", "Conservatives, Reform UK", "Plaid Cymru ac Annibynwyr", "Liberal Democrats and Residents"]) expect(partyIdFor(group), group).toBeNull();
    // Brackets can give the one member's party.
    expect(partyIdFor("Green and Independent Alliance (Green Party)")).toBe("green");
    expect(partyIdFor("Green Party (Member of the Independent Spelthorne Group)")).toBe("green");
    expect(partyIdFor("Non-aligned (Reform UK)")).toBe("reform");
    expect(partyIdFor("Conservative (Unaligned)")).toBe("con");
    expect(partyIdFor("Independent (formerly Labour)")).toBe("ind");
  });

  it("leaves someone outside a party out of it, though their label has its name", () => {
    expect(partyIdFor("Independent Conservative")).toBeNull();
    expect(partyIdFor("Scottish Green Party Aligned Independent")).toBeNull();
    // In the party, and not in its group on the council.
    for (const [label, id] of [["Ungrouped Green Party Member", "green"], ["Unaffiliated - Green Party", "green"], ["Conservative - Non Aligned", "con"], ["Local Conservatives", "con"]]) expect(partyIdFor(label), label).toBe(id);
  });

  it("takes no group or small party for one whose name it shares a word with", () => {
    for (const name of ["Alliance of Independent Councillors", "Alliance for Democracy and Freedom", "Alliance to Liberate Scotland", "Socialist Labour Party", "Cross-Community Labour Alternative", "Albany Residents"]) expect(partyIdFor(name), name).toBeNull();
    for (const name of ["Alliance", "Alliance Party", "Alliance Party of Northern Ireland", "Alliance - Alliance Party of Northern Ireland"]) expect(partyIdFor(name), name).toBe("alliance");
    expect(partyIdFor("Alba Party")).toBe("alba");
  });

  it("keeps a party's longer names", () => {
    for (const [id, ...names] of [
      ["lab", "Labour and Co-operative Party", "Labour or Labour & Co-Operative", "Labour and Co-operative Party / Llafur a'r Blaid Gydweithredol", "Welsh Labour/Llafur Cymru", "City Mayor - Labour"],
      ["con", "Conservative and Unionist Party", "Scottish Conservative and Unionists", "Ceidwadwyr Cymreig / Welsh Conservatives"],
      ["ld", "Welsh Liberal Democrats / Democratiaid Rhyddfrydol Cymru", "Scottish Liberal Democrats", "Lib Dem"],
      ["reform", "Reform Derby and Reform UK"],
      ["snp", "Scottish National Party (SNP)"],
      ["ind", "Independent Group", "Independent (not affiliated with any political party)", "Independent / Annibynnol"],
    ]) for (const name of names) expect(partyIdFor(name), name).toBe(id);
  });

  it("maps national parties and leaves local groups alone", () => {
    expect(partyIdFor("Welsh Labour")).toBe("lab");
    expect(partyIdFor("Plaid Cymru")).toBe("pc");
    expect(partyIdFor("Welsh Conservative Party")).toBe("con");
    expect(partyIdFor("Welsh Liberal Democrats")).toBe("ld");
    expect(partyIdFor("Independent")).toBe("ind");
    expect(partyIdFor("Propel")).toBeNull();
    // Hertfordshire's list and Gedling's.
    expect(partyIdFor("(Independent)")).toBe("ind");
    expect(partyIdFor("Independent.")).toBe("ind");
  });
});

describe("resolvedText", () => {
  it("returns the resolution word for word", () => {
    const minute = "The Cabinet considered a report on the budget.\n\nRESOLVED: that the budget proposals be approved.";
    expect(resolvedText(minute)).toBe("RESOLVED: that the budget proposals be approved.");
  });
  it("returns null when nothing was resolved", () => {
    expect(resolvedText("The report was noted.")).toBeNull();
    expect(resolvedText(null)).toBeNull();
  });
});

describe("isDeclarationsItem", () => {
  it("spots the declarations item in either language", () => {
    expect(isDeclarationsItem("Declarations of Interest")).toBe(true);
    expect(isDeclarationsItem("Datganiadau o Fuddiant")).toBe(true);
    expect(isDeclarationsItem("Minutes")).toBe(false);
  });
});

describe("decisions in minutes", () => {
  it("finds resolutions however the council writes them", () => {
    expect(resolvedText("The Cabinet considered the report. RESOLVED that the plan be approved.")).toMatch(/^RESOLVED/);
    expect(resolvedText("Resolved that: 1) the PSPO be renewed for three years.")).toMatch(/^Resolved that/);
    expect(resolvedText("After discussion it was resolved to note the report and its appendices.")).toMatch(/^it was resolved/);
    expect(resolvedText("Penderfynwyd cymeradwyo'r adroddiad a'r argymhellion.")).toBeNull();
    expect(resolvedText("PENDERFYNWYD cymeradwyo'r adroddiad a'r argymhellion.")).toMatch(/^PENDERFYNWYD/);
    expect(resolvedText("Members agreed to note the update from officers.")).toBeNull();
  });
  it("leaves routine items out", () => {
    expect(isProceduralItem("Disclosure of Personal & Prejudicial Interests")).toBe(true);
    expect(isProceduralItem("TO SIGN AS A CORRECT RECORD THE MINUTES OF THE MEETING")).toBe(true);
    expect(isProceduralItem("Apologies for Absence")).toBe(true);
    expect(isProceduralItem("Public Spaces Protection Order")).toBe(false);
  });
  it("files appointment panels apart from planning", () => {
    expect(committeeKind("Appointments Committee - Assistant Director Planning and Transportation")).toBe("regulatory");
    expect(committeeKind("Planning Committee")).toBe("planning");
  });
});
