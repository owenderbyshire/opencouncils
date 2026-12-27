import { describe, expect, it } from "vitest";
import { AGREED_READS, agreementFor } from "../../data/curated/agreed-reads";
import { ACTIVE_COUNCILS, CMIS_COUNCILS, councilConfig } from "../../data/curated/councils";
import { webServiceUrl, welshCommitteeListUrl } from "../../src/lib/official-urls";
import { exportUrl } from "../sources/dc-results";
import { execPostsUrl, execPostUrl, forthcomingKeyUrl, forthcomingUrl, issueUrl } from "../sources/moderngov-pages";
import { applicsUrl } from "../sources/planit";

const PERIOD = { from: "2025-12-24", to: "2028-06-26" };
const base = (id: string) => councilConfig(id)!.moderngovBase!;
const covered = (url: string) => agreementFor(url) !== null;
/** The councils Owen agreed to go on reading while they are asked for access. */
const RECORDS_ONLY = ["bedford", "city-of-london", "cornwall", "east-sussex", "gravesham", "herefordshire", "hinckley-and-bosworth", "hounslow", "isles-of-scilly", "kirklees", "liverpool", "monmouthshire", "pembrokeshire", "redbridge", "southwark", "stoke-on-trent", "swindon", "stratford-on-avon"];
const PAGES_TOO = ["conwy", "merthyr-tydfil"];
const CMIS = ["birmingham", "castle-point", "midlothian", "moray", "south-derbyshire", "west-dunbartonshire"];

describe("what was agreed", () => {
  it("covers the records we read each night at the councils Owen named, and those councils alone", () => {
    const reads = (id: string) =>
      [webServiceUrl(base(id), "GetCommittees"), webServiceUrl(base(id), "GetCouncillorsByWard"), webServiceUrl(base(id), "GetMeeting", { lMeetingId: 1 }), `${base(id)}/mgConvert2PDF.aspx?ID=1`, `${base(id)}/documents/s1/Report.pdf`].every(covered);
    expect(ACTIVE_COUNCILS.filter((c) => reads(c.id)).map((c) => c.id).sort()).toEqual([...RECORDS_ONLY, ...PAGES_TOO].sort());
    for (const id of ["monmouthshire", "pembrokeshire"]) expect(covered(welshCommitteeListUrl(councilConfig(id)!)!), id).toBe(true);
    // Stoke-on-Trent's documents have an address of their own.
    expect(covered("http://www.moderngov.stoke.gov.uk/mgConvert2PDF.aspx?ID=1")).toBe(true);
  });

  it("covers executive posts and planned decisions at two of them, and never the longer list", () => {
    const pages = (id: string) => [execPostsUrl(base(id)), execPostUrl(base(id), 1), forthcomingUrl(base(id)), forthcomingKeyUrl(base(id)), issueUrl(base(id), 1)];
    for (const id of PAGES_TOO) expect(pages(id).map(covered), id).toEqual([true, true, true, true, true]);
    for (const id of RECORDS_ONLY) expect(pages(id).map(covered), id).toEqual([false, false, false, false, false]);
    for (const id of [...PAGES_TOO, ...RECORDS_ONLY]) expect([forthcomingUrl(base(id), PERIOD), forthcomingKeyUrl(base(id), PERIOD), `${base(id)}/ieListDocuments.aspx?MId=1`].map(covered), id).toEqual([false, false, false]);
  });

  it("covers lists, committees and councillors on six CMIS sites, and nothing we didn't read before", () => {
    const at = (id: string, page: string) => new URL(page, councilConfig(id)!.recordsUrl!).toString();
    const read = ["/live/", "/live/Committees.aspx", "/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx?gridMeetingsChangePage=2", "/live/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/1/ScreenMode/Alphabetical/Default.aspx"];
    const not = ["/live/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx?gridMembersElectedChangePage=2", "/live/Meetingscalendar/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/1/Committee/1/Default.aspx", "/live/Document.ashx?czJKcaeAi5tUFL1DTL2UE4zNRBcoShgo=1"];
    for (const c of CMIS_COUNCILS) {
      expect(read.map((p) => covered(at(c.id, p))), c.id).toEqual(read.map(() => CMIS.includes(c.id)));
      expect(not.map((p) => covered(at(c.id, p))), c.id).toEqual(not.map(() => false));
    }
  });

  it("covers three other sites' data, and no other page of theirs", () => {
    for (const url of [exportUrl("2026-05-07"), applicsUrl("Leeds", { page: 1 }), "https://www.planit.org.uk/api/areas/json?pg_sz=1000", "https://opencouncil.wales/api/v1/planning?authority=cardiff&page=1"]) expect(covered(url), url).toBe(true);
    for (const url of ["https://candidates.democracyclub.org.uk/person/1/", "https://www.planit.org.uk/planapplic/Leeds/1/", "https://opencouncil.wales/api/v1/meetings", "https://www.nomisweb.co.uk/api/v01/dataset/NM_1_1.data.csv", "https://www.cqc.org.uk/search/content/7263"]) expect(covered(url), url).toBe(false);
  });

  it("names who agreed to each, and when", () => {
    expect(new Set(AGREED_READS.map((a) => a.name)).size).toBe(AGREED_READS.length);
    for (const a of AGREED_READS) expect(a.agreed, a.name).toMatch(/\b(?:Owen|Claude 1)\b.*\b20\d\d\b/);
  });
});
