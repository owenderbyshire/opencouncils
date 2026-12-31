import { describe, expect, it } from "vitest";
import { cmisCategoryLinks, cmisMeetingPages, cmisPeopleLinks, cmisRoot, isPlainName, parseCmisCommittees, parseCmisMeetings, parseCmisMembers, parseCmisPeople, parseCmisProfile, parseCmisWhen } from "./cmis";

const N = "https://cmis.norwich.gov.uk/live/Committees.aspx";

describe("cmis parsers", () => {
  it("finds the site root from a recorded address", () => {
    expect(cmisRoot("https://birmingham.cmis.uk.com/Birmingham/Portals/_default/Containers/CMIS_5_2_0")).toBe("https://birmingham.cmis.uk.com/Birmingham");
    expect(cmisRoot("https://midlothian.cmis.uk.com/live/DesktopModules/CMIS_Search")).toBe("https://midlothian.cmis.uk.com/live");
    expect(cmisRoot("https://cmis.norwich.gov.uk/live/")).toBe("https://cmis.norwich.gov.uk/live");
  });

  it("reads committees and their ids", () => {
    const html = `<ul><li><a href="https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/5/Default.aspx">Audit committee</a></li>
      <li><a href="/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx">Cabinet</a></li>
      <li><a href="/live/Councillors.aspx">Councillors</a></li></ul>`;
    expect(parseCmisCommittees(html, N)).toEqual([
      { id: 5, name: "Audit committee", url: "https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/5/Default.aspx" },
      { id: 1, name: "Cabinet", url: "https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx" },
    ]);
  });

  it("finds category pages and skips archives", () => {
    const html = `<a href="http://birmingham.cmis.uk.com/birmingham/Committee/Executive.aspx">Executive</a>
      <a href="http://birmingham.cmis.uk.com/birmingham/Committees-OLD/Executive(OLD).aspx">Executive (OLD)</a>
      <a href="http://birmingham.cmis.uk.com/birmingham/Committee.aspx">Committee</a>`;
    expect(cmisCategoryLinks(html, "http://birmingham.cmis.uk.com/birmingham/Committee.aspx")).toEqual(["http://birmingham.cmis.uk.com/birmingham/Committee/Executive.aspx"]);
  });

  it("reads dates and times", () => {
    expect(parseCmisWhen("11 March 2026 - 17:30 : TBC")).toEqual({ date: "2026-03-11", time: "17:30" });
    expect(parseCmisWhen("2 Dec 2026")).toEqual({ date: "2026-12-02", time: null });
    expect(parseCmisWhen("nothing")).toBeNull();
  });

  it("reads a committee's meetings with venue and status", () => {
    const html = `<table><tr><th>Meeting Date</th><th>Venue</th><th>Status</th></tr>
      <tr><td><a href="https://cmis.norwich.gov.uk/live/Meetingscalendar/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/1530/Committee/1/Default.aspx">11 March 2026 - 17:30 : TBC</a></td>
        <td><a href="https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/MeetingVenueDetails/mid/381/VenueID/1/Default.aspx">Council chamber</a></td><td>Occurred</td></tr>
      <tr><td><a href="https://cmis.norwich.gov.uk/live/Meetingscalendar/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/1699/Committee/1/Default.aspx">15 July 2026 - 17:30 : TBC</a></td>
        <td><a href="https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/MeetingVenueDetails/mid/381/VenueID/-1/Default.aspx">This meeting will not be convened</a></td><td>Scheduled</td></tr></table>`;
    const rows = parseCmisMeetings(html, N);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 1530, committeeId: 1, date: "2026-03-11", startTime: "17:30", venue: "Council chamber", status: "Occurred", cancelled: false });
    expect(rows[1]).toMatchObject({ id: 1699, date: "2026-07-15", cancelled: true });
  });

  it("finds the other pages of a committee's meetings, and which one this is", () => {
    const link = (n: number) => `<a href="/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx?dnn_ctr381_ViewCommitteeDetails_gridMeetingsChangePage=${n}"><span>${n}</span></a>`;
    const here = (n: number) => `<a class="rgCurrentPage" href="javascript:__doPostBack('x','')"><span>${n}</span></a>`;
    const members = `<table><tr class="rgPager"><td>${here(1)}<a href="Default.aspx?gridMembersElectedChangePage=2">2</a></td></tr></table>`;
    const html = `<div>${members}<table><tr class="rgPager"><td><div class="rgNumPart">${link(5)}${here(6)}${link(7)}</div></td></tr></table></div>`;
    const found = cmisMeetingPages(html, N);
    expect([found.at, [...found.others.keys()]]).toEqual([6, [5, 7]]);
    expect(found.others.get(7)).toBe("https://cmis.norwich.gov.uk/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx?dnn_ctr381_ViewCommitteeDetails_gridMeetingsChangePage=7");
    expect(cmisMeetingPages(members, N)).toEqual({ at: null, others: new Map() });
  });

  it("reads councillors and strips the title", () => {
    const html = `<a href="https://birmingham.cmis.uk.com/birmingham/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/80/ScreenMode/Alphabetical/Default.aspx">Councillor Deirdre Alden</a>
      <a href="https://birmingham.cmis.uk.com/birmingham/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/80/ScreenMode/Alphabetical/Default.aspx"><img alt=""></a>`;
    expect(parseCmisPeople(html, "https://birmingham.cmis.uk.com/birmingham/Councillors.aspx")).toEqual([
      { id: 80, name: "Deirdre Alden", url: "https://birmingham.cmis.uk.com/birmingham/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/80/ScreenMode/Alphabetical/Default.aspx" },
    ]);
  });

  it("reads party and ward from a councillor's page", () => {
    const html = `<div>Elected: 06 May 1999 First Elected 06 May 1999 Party: Conservative Ward: Edgbaston Email: <a href="mailto:x@y">x@y</a> Biography: Contact Details</div>`;
    expect(parseCmisProfile(html)).toEqual({ party: "Conservative", ward: "Edgbaston", unread: false });
    expect(parseCmisProfile("<p>nothing here</p>")).toEqual({ party: null, ward: null, unread: false });
  });

  // The people and places below are made up: this repository is public.
  it("keeps an address out of the ward's name", () => {
    const page = (after: string) => `<div class="Details"><span>Party:</span> <span>Labour Party</span><br/><span>Ward:</span>
      <span>Bishop&#39;s Example</span><br/>${after}</div>`;
    const read = { party: "Labour Party", ward: "Bishop's Example", unread: false };
    expect(parseCmisProfile(page(`<span>Address:</span><span>1 Made Up Street<br/>Example Town<br/>AB1 2CD</span>`))).toEqual(read);
    expect(parseCmisProfile(page(`<span>Home Address:</span> 1 Made Up Street, Example Town`))).toEqual(read);
    expect(parseCmisProfile(page(`<span>Council Address : 1 Made Up Street</span>`))).toEqual(read);
    expect(parseCmisProfile(page(`<a href="mailto:a@b.example">a@b.example</a>`))).toEqual(read);
    // An address with no label in front of it is a piece of its own.
    expect(parseCmisProfile(page(`<span>1 Made Up Street, Example Town, AB1 2CD</span>`))).toEqual(read);
  });

  it("reads a ward's number and dash, and a ward left empty", () => {
    expect(parseCmisProfile("<p>Party: Scottish National Party Ward: Ward 1 - Example Address: 1 Made Up Street</p>")).toEqual({ party: "Scottish National Party", ward: "Ward 1 - Example", unread: false });
    expect(parseCmisProfile("<p>Party:</p><p>Independent</p><p>Ward:</p><p>Address:</p><p>1 Made Up Street</p>")).toEqual({ party: "Independent", ward: null, unread: false });
  });

  // Nottinghamshire's pages, read on 29 December 2026.
  it("reads a county councillor's division as the ward", () => {
    const page = (label: string) => `<div><span>Elected:</span> <span>01 May 2025</span><br/><span>Party:</span> <span>Example Party</span><br/><span>${label}:</span>
      <span>Example East</span><br/><span>Address:</span> <span>1 Made Up Street</span><br/><span>Job Title:</span> <span>Councillor</span></div>`;
    for (const label of ["Division", "Electoral Division"]) expect(parseCmisProfile(page(label)), label).toEqual({ party: "Example Party", ward: "Example East", unread: false });
  });

  it("leaves out text that can't be a name, and says so", () => {
    expect(parseCmisProfile("<p>Party: Independent Ward: Example 1 Made Up Street AB1 2CD</p>")).toEqual({ party: "Independent", ward: null, unread: true });
    for (const name of ["Bishop's Example", "Ward 1 - Example", "St. Mary's & Example", "Example (North)", "Fochabers Lhanbryde", "Sutton Reddicap"]) expect(isPlainName(name), name).toBe(true);
    for (const text of ["Example 1 Made Up Street AB1 2CD", "Example a@b.example", "Example Address: 1", "Example c/o Civic Centre", "Example ".repeat(12)]) expect(isPlainName(text), text).toBe(false);
  });

  it("finds the councillors page the menu names, the usual one first", () => {
    const at = "https://council.example/cmis/Committees.aspx";
    const menu = (...hrefs: string[]) => hrefs.map((h) => `<a href="${h}">x</a>`).join("");
    expect(cmisPeopleLinks(menu("/cmis/CouncillorsAtoZ.aspx", "/cmis/Committees.aspx"), at)).toEqual(["https://council.example/cmis/CouncillorsAtoZ.aspx"]);
    expect(cmisPeopleLinks(menu("/cmis/CouncillorsByWard.aspx", "/cmis/Councillors.aspx?a=1"), at)).toEqual(["https://council.example/cmis/Councillors.aspx?a=1", "https://council.example/cmis/CouncillorsByWard.aspx"]);
    expect(cmisPeopleLinks(menu("https://elsewhere.example/Councillors.aspx", "/cmis/Councillors/tabid/1/ctl/ViewCMIS_Person/id/3/Default.aspx"), at)).toEqual([]);
  });
});

describe("who sits on a committee", () => {
  const PAGE = "https://council.example/cmis/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx";
  /** One row as the committee page sets it out. The people are made up. */
  const row = (id: number, role: string, served: string, i = 0) => `<tr class="${i % 2 ? "rgAltRow" : "rgRow"}">
    <td class="PartyColumn"><div class="PartyColour"></div><div class="PartyName">Example Party</div></td>
    <td class="NameColumn"><a href="/cmis/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/${id}/ScreenMode/Alphabetical/Default.aspx">Councillor Ann Example</a></td>
    <td class="RoleColumn">${role}</td><td class="DatesColumn">${served}</td></tr>`;
  const grid = (name: string, body: string) => `<div class="RadGrid"><table class="rgMasterTable" id="dnn_ctr381_ViewCommitteeDetails_gridMembers${name}_ctl00"><tbody>${body}</tbody></table></div>`;
  const read = (html: string) => parseCmisMembers(html, PAGE, "2026-12-24");

  it("reads each councillor's place, and nobody from the tables of substitutes and appointees", () => {
    const html = grid("Elected", row(80, "Portfolio Holder for Housing &amp; Homelessness", "20/05/2026 - current") + row(81, " Chair ", "20/05/2026 - 19/05/2027", 1)) + grid("Substitutes", row(82, "Substitute", "20/05/2026 - current"));
    expect(read(html)).toEqual({ members: [{ id: 80, role: "Portfolio Holder for Housing & Homelessness" }, { id: 81, role: "Chair" }], more: [], whole: true });
  });

  it("leaves out places that have ended or not begun", () => {
    const html = grid("Elected", row(80, "Member", "20/05/2024 - 14/05/2025") + row(81, "Member", "05/01/2027 - current") + row(82, "Member", "24/12/2026 - 24/12/2026") + row(83, "Member", "to be confirmed"));
    expect(read(html)?.members.map((m) => m.id)).toEqual([82]);
  });

  it("tells a table with nobody in it from a page with no table", () => {
    expect(read(grid("Elected", `<tr class="rgNoRecords"><td>No records to display.</td></tr>`))).toEqual({ members: [], more: [], whole: true });
    expect(read(`<h1>Error</h1>${grid("Substitutes", row(82, "Substitute", "20/05/2026 - current"))}`)).toBeNull();
  });

  it("finds the rest of a long table, and says when it can't be asked for", () => {
    const pager = (...links: string[]) => `<tr class="rgPager"><td>${links.join("")}</td></tr>`;
    const at = (n: number) => `<a href="Default.aspx?dnn_ctr381_ViewCommitteeDetails_gridMembersElectedChangePage=${n}&amp;x=1">${n}</a>`;
    const body = row(80, "Member", "20/05/2026 - current");
    const found = read(grid("Elected", body + pager(`<a href="javascript:__doPostBack('x','')" class="rgCurrentPage"><span>1</span></a>`, at(2), at(3))));
    expect(found?.whole).toBe(true);
    expect(found?.more.map((m) => m.page)).toEqual([2, 3]);
    expect(found?.more[0].url).toBe("https://council.example/cmis/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx?dnn_ctr381_ViewCommitteeDetails_gridMembersElectedChangePage=2&x=1");
    expect(read(grid("Elected", body + pager(`<a href="javascript:__doPostBack('x','')">2</a>`)))?.whole).toBe(false);
  });
});

describe("cmisCategoryLinks on the plural folder", () => {
  it("follows Committees/ pages and skips earlier terms", async () => {
    const { cmisCategoryLinks } = await import("./cmis");
    const html = [
      "/Committees/CurrentCommittees.aspx",
      "/Committees/HistoricalCommittees.aspx",
      "/Committees/May2022-Present.aspx",
      "/Committees/May2017-April2022.aspx",
      "/Committee/CityCouncil.aspx",
    ]
      .map((h) => `<a href="${h}">x</a>`)
      .join("");
    const links = cmisCategoryLinks(html, "https://example.org/cmis/Committees.aspx").map((u) => new URL(u).pathname);
    expect(links).toEqual(["/Committees/CurrentCommittees.aspx", "/Committees/May2022-Present.aspx", "/Committee/CityCouncil.aspx"]);
  });
});
