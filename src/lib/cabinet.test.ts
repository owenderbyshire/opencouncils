import { describe, expect, it } from "vitest";
import {
  buildCabinet,
  isExecutivePost,
  isMainCabinet,
  leadersOnList,
  namesPortfolio,
  officeHolderName,
  officeInName,
  personName,
  pickCabinet,
  roleInName,
  saysDeputyLeader,
  saysDeputyMayor,
  saysElectedMayor,
  saysLeader,
  saysSharedLeader,
  shownPost,
  sitsOnCabinet,
} from "./cabinet";

/* Every line below is a council's own wording, as its ModernGov service gave it in November and December 2026. */

describe("the leader of the council", () => {
  it.each([
    "Leader of the Council",
    "Leader of Council",
    "Council Leader",
    "Leader",
    "Leader of the Council/Cabinet Member Corporate Resources",
    "Leader and Cabinet Member for People, Performance and Partnerships",
    "Leader of the Council and Cabinet Member for Finance",
    "Cabinet Member - Economy, Finance and Strategy (Leader)",
    "Cabinet Member for Community and Strategic Leadership (Leader)",
    "Leader of the Council and Cabinet Member for Democratic Services, Policy, Performance and People and Organisation",
    "Leader/Executive Member - Corporate Services",
    "Executive Leader and Cabinet Member for Performance and Resources",
    "Leader of the County Council",
    "Leader of Flintshire County Council",
    "Arweinydd y Cyngor",
    // A portfolio set off by a colon or brackets (Wolverhampton, Southend).
    "Leader: Thriving City",
    "Leader of the Council (Cabinet Member for Regeneration and Devolution)",
    // Cambridge sets each post off with "|".
    "Leader of the Council | Cabinet Member for Planning and Transport | Leader of the Labour Group",
    // A group's post beside it, before or after (Calderdale, Hertsmere, Redbridge).
    "Leader of the Council - Leader of the Reform UK Group",
    "Leader of the Labour & Co-operative Group, Leader of the Council",
    "Leader of the Council and Labour Group",
    "Council Co-Leader",
    "Co-Leader and Cabinet Member for Finance and Property",
    "Acting Leader of the Council",
  ])("%s", (text) => {
    expect(saysLeader(text)).toBe(true);
    expect(isExecutivePost(text)).toBe(true);
  });

  it.each([
    "Leader of the Conservative Group",
    "Leader of the Liberal Democrat Group",
    "Leader of the Opposition",
    "Leader of the Opposition Group (Labour)",
    "Leader of the Gwynedd yn Gyntaf Group",
    "Leader of Plaid Cymru",
    "Leader of the RCT Welsh Conservative Group",
    "Leader of the Independent Group/Chair - Children, Young People & Families Scrutiny Committee",
    "Leader of Welsh Liberal Democrats Group and Cabinet Member for Adult Social Care",
    "Leader of the Labour Group, Deputy Leader of Council, Cabinet Member Education and Regeneration",
    "Deputy Leader",
    "Deputy Leader of the Council/Cabinet Member Neighbourhood & Environment Services",
    "Labour Group Leader",
    "Leader of the Independent Alliance on the Council",
    "Executive Member for Strategic Leadership",
    "Chair of the Council",
    "Dirprwy Arweinydd",
    // The group named after a mark, or in front of "Co-Leader" (Hertfordshire, Exeter, Croydon).
    "Leader, Conservative Group",
    "Leader, Reform UK",
    "Leader (Labour Group)",
    "Deputy Lord Mayor and Equity Independent Group Co-Leader",
    "Leader for Liberal Democrats Group",
    "Leader of Largest Opposition",
    "Shadow Leader of the Council",
  ])("not the leader: %s", (text) => {
    expect(saysLeader(text)).toBe(false);
  });

  it("knows a shared post from one person's", () => {
    for (const text of ["Co-Leader of the Council", "Council Co-Leader", "Joint Leader of the Council"]) expect(saysSharedLeader(text), text).toBe(true);
    for (const text of ["Leader of the Council", "Leader of the Council and Joint Leader of the Labour Group", "Co-Leader of the Green Group"]) expect(saysSharedLeader(text), text).toBe(false);
  });
});

describe("a mayor voters choose directly", () => {
  const at = (shortEn: string) => ({ nameEn: `${shortEn} Council`, shortEn });
  it.each([
    ["Bedford", "Mayor & Portfolio Holder for Democratic Services, Asset Management & Rural Communities"],
    ["Croydon", "Executive Mayor"],
    ["Doncaster", "Mayor of Doncaster, leading on Budget, Policy and Economic Development"],
    ["Hackney", "Mayor of Hackney"],
    ["Leicester", "City Mayor"],
    ["Middlesbrough", "Elected Mayor/ Group Leader"],
    ["Salford", "City Mayor and Lead for Housing and Anti-Poverty"],
    ["Tower Hamlets", "(Executive Mayor)"],
  ])("%s: %s", (place, text) => {
    expect(saysElectedMayor(text, at(place))).toBe(true);
    expect(isExecutivePost(text, at(place))).toBe(true);
  });
  it.each([
    ["Croydon", "Civic Mayor"],
    ["Croydon", "Deputy Mayor (Statutory) and Cabinet Member for Homes"],
    ["Leicester", "Assistant City Mayor - Adult Social Care"],
    ["Salford", "Ceremonial Mayor"],
    ["Bedford", "Deputy Mayor"],
    ["Hackney", "Mayor of London's Air Quality Champion"],
  ])("not %s's: %s", (place, text) => expect(saysElectedMayor(text, at(place))).toBe(false));
  it("tells the mayor's deputies from a civic mayor's", () => {
    for (const text of ["Deputy Mayor", "Deputy Mayor (Non-Statutory) and Cabinet Member for Finance", "Statutory Deputy Mayor and Cabinet Member for Housing", "Deputy City Mayor - Housing, Economy, and Neighbourhoods"]) expect(saysDeputyMayor(text), text).toBe(true);
    for (const text of ["Deputy Civic Mayor", "Deputy Ceremonial Mayor", "Deputy Lord Mayor", "Executive Mayor"]) expect(saysDeputyMayor(text), text).toBe(false);
  });
  it("does not take the title for a portfolio", () => {
    for (const text of ["Mayor of Hackney", "Executive Mayor", "Elected Mayor", "Deputy Mayor (Statutory)"]) expect(namesPortfolio(text), text).toBe(false);
    expect(namesPortfolio("Mayor of Doncaster, leading on Budget, Policy and Economic Development")).toBe(true);
  });
});

describe("deputy leaders of the council", () => {
  it.each([
    "Deputy Leader",
    "Deputy Leader & Cabinet Member for Education",
    "Deputy Leader of the Council/Cabinet Member Neighbourhood & Environment Services",
    "Deputy Leader and Cabinet Member",
    "Deputy Leader and Cabinet Member for Children and Supporting Families",
    "Deputy Leader with Portfolio for Climate Change and Communities",
    "Cabinet Member for Planning and Economic Development and Deputy Leader",
    "Deputy Leader / Cabinet Member for Environment, Roads and Infrastructure",
    "Leader of the Labour Group, Deputy Leader of Council, Cabinet Member Education and Regeneration",
    "Cabinet Member - Transformation (Joint Deputy Leader)",
    "Cabinet Member for Housing and Community Safety (Deputy Leader)",
    "Deputy Leader/Executive Member - Environment",
    "Dirprwy Arweinydd",
    "Co Deputy Leader",
    "Deputy Executive Leader",
    "Joint Depute Leader",
    "Deputy Leader (Statutory) and Adult Social Care Portfolio Holder",
    "Deputy Leader Place and Growth and Cabinet Member - Environment and Waste",
  ])("%s", (text) => {
    expect(saysDeputyLeader(text)).toBe(true);
    expect(isExecutivePost(text)).toBe(true);
  });

  it.each([
    "Deputy Leader of the Independent Group/Chair - Governance & Resources Scrutiny Committee",
    "Deputy Leader of the Opposition / Chair of Aspirational Merthyr Tydfil Scrutiny",
    "Deputy Leader of Welsh Liberal Democrats Group",
    "Deputy Leader for Plaid Cymru",
    "Deputy Leader of the Opposition Group (Labour)",
    "Deputy Presiding Member",
    "Deputy Lord Mayor",
    "Deputy Leader, Reform UK, Vice Chair of Overview & Scrutiny Committee",
    "Deputy Leader of the Conservatives and Chair of Licensing",
    "Deputy Leader of Our West Lancashire (OWL)",
  ])("not a deputy leader of the council: %s", (text) => {
    expect(saysDeputyLeader(text)).toBe(false);
    expect(isExecutivePost(text)).toBe(false);
  });
});

describe("Cabinet seats", () => {
  it.each([
    "Cabinet Member for Housing & Communities (Housing & Homelessness, Cabinet Member Job Share)",
    "Cabinet Member with Portfolio for Social Care, Health & Youth Participation",
    "Cabinet Member - Adults & Communities",
    "Cabinet Member Children, Young People & Families",
    "Cabinet Member",
    "Joint Cabinet Member for Communities",
    "Executive Member for Waste and Sustainability",
    "Cabinet Member Rural Affairs, Communities, and Welsh Language",
    "Aelod Cabinet,Oedolion, Iechyd a Llesiant",
    "Lead Member for Resources and Climate Resilience",
    "Lead Member Health and Wellbeing",
    "Lead Councillor for Planning",
    "Executive Councillor for Housing and Licensing",
    "Executive Lead Member for Governance",
    "Cabinet Lead for Housing",
    "Portfolio Holder for Housing",
    "First Deputy (Population Health and Wellbeing)",
  ])("%s", (text) => expect(isExecutivePost(text)).toBe(true));

  it.each([
    "Chair of Planning and Licensing Committees",
    "Vice-Chair of Council",
    "Armed Forces Champion",
    "Presiding Member & Chair of Education O&S Committee",
    "Shadow Cabinet Member for Finance",
    "Assistant Cabinet Member for Housing",
    "Deputy Cabinet Member for Education",
    "Cabinet Support Member for Highways, Transport and Connectivity",
    "Assistant Executive Member",
    "Executive Support Member",
    "Deputy Portfolio Holder for Finance",
    "Opposition Lead Member for Children",
    "First Deputy Mayor",
    "Council Appointed Governor - Maes Ebbw Special School",
    "",
  ])("not a Cabinet seat: %s", (text) => expect(isExecutivePost(text)).toBe(false));

  it("tells a named portfolio from a bare seat", () => {
    expect(namesPortfolio("Cabinet Member for Education")).toBe(true);
    expect(namesPortfolio("Executive Member for Strategic Leadership")).toBe(true);
    expect(namesPortfolio("Cabinet Member - Community (Job Share)")).toBe(true);
    expect(namesPortfolio("Leader of the Council/Cabinet Member Corporate Resources")).toBe(true);
    expect(namesPortfolio("Cabinet Member")).toBe(false);
    expect(namesPortfolio("Deputy Leader and Cabinet Member")).toBe(false);
    expect(namesPortfolio("Leader of the Council")).toBe(false);
    expect(namesPortfolio("Council Leader")).toBe(false);
    expect(namesPortfolio("Deputy Leader")).toBe(false);
    // A group's leadership is not a portfolio.
    expect(namesPortfolio("Leader of the Labour Group, Deputy Leader of Council")).toBe(false);
  });
});

describe("a post as the site shows it", () => {
  it("leaves out a group's post whole, with the word in front of Leader", () => {
    expect(shownPost("Cabinet Member for Communities and Health and Co-Leader of the Example Independents")).toBe("Cabinet Member for Communities and Health");
    expect(shownPost("Cabinet Member for Climate and Co-Deputy Leader of the Green Group")).toBe("Cabinet Member for Climate");
    expect(shownPost("Joint Leader of the Labour Group and Cabinet Member for Housing")).toBe("Cabinet Member for Housing");
    expect(shownPost("Leader of the Council / Leader of the Labour Group")).toBe("Leader of the Council");
  });
  it("leaves the council's own post whole beside a group's", () => {
    expect(shownPost("Leader of the Council - Leader of the Reform UK Group")).toBe("Leader of the Council");
    expect(shownPost("Leader of the Council and Group Leader (Reform UK)")).toBe("Leader of the Council");
    expect(shownPost("Leader of the Council and Labour Group")).toBe("Leader of the Council");
    expect(shownPost("Leader of the Labour & Co-operative Group, Leader of the Council")).toBe("Leader of the Council");
    expect(shownPost("Leader of the Council, Leader of the Labour Group, Cabinet Member for Partnership Working")).toBe("Leader of the Council, Cabinet Member for Partnership Working");
    expect(shownPost("Cabinet Member for Finance and Transport - Liberal Democrat Group Leader")).toBe("Cabinet Member for Finance and Transport");
    expect(shownPost("Portfolio Holder and Group Leader")).toBe("Portfolio Holder");
    expect(shownPost("(Leader of the Council, Co-Chair of Sheffield Health and Wellbeing Board)")).toBe("Leader of the Council, Co-Chair of Sheffield Health and Wellbeing Board");
  });
  it("leaves out a group's name after its post, and a group's lesser posts", () => {
    expect(shownPost("Cabinet Member for Transport, Deputy Group Leader - Liberal Democrat Group")).toBe("Cabinet Member for Transport");
    expect(shownPost("Group Leader - Liberal Democrat Group.  Leader - Shropshire Council")).toBe("Leader - Shropshire Council");
    expect(shownPost("Cabinet Member for Housing, Group Secretary")).toBe("Cabinet Member for Housing");
    expect(shownPost("Cabinet Member for Housing and Lead Spokesperson for the Example Independent Group")).toBe("Cabinet Member for Housing");
    expect(shownPost("Leader of the Council and Group Leader of the Example Community Party")).toBe("Leader of the Council");
  });
  it("leaves out the holder's own name, and capitals throughout", () => {
    expect(shownPost("Cllr Ann Example - Leader of the Council")).toBe("Leader of the Council");
    expect(shownPost("LEADER OF THE COUNCIL")).toBe("Leader of the Council");
    expect(shownPost("PORTFOLIO HOLDER FOR HR, IT AND ADULTS' CARE")).toBe("Portfolio Holder for HR, IT and Adults' Care");
    expect(shownPost("Cabinet Member for SEND")).toBe("Cabinet Member for SEND");
    expect(shownPost("NHS")).toBe("NHS");
  });
  it("keeps the council's own joint and deputy posts", () => {
    expect(shownPost("Cabinet Member for Climate and Co-Deputy Leader")).toBe("Cabinet Member for Climate and Co-Deputy Leader");
    expect(shownPost("Joint Leader of the Council")).toBe("Joint Leader of the Council");
    expect(saysLeader("Co-Leader of the Council")).toBe(true);
    expect(saysDeputyLeader("Joint Deputy Leader of the Council")).toBe(true);
  });
});

describe("a councillor's name in the directory", () => {
  it("reads the role Torfaen writes after the name, and leaves it off the name", () => {
    expect(roleInName("Anthony Hunt (Leader)")).toBe("Leader");
    expect(roleInName("Richard Clark (Deputy Leader)")).toBe("Deputy Leader");
    expect(officeHolderName("Anthony Hunt (Leader)")).toBe("Anthony Hunt");
  });
  it("leaves other brackets alone", () => {
    expect(roleInName("Siân Jones (Sian)")).toBeNull();
    expect(officeHolderName("Siân Jones (Sian)")).toBe("Siân Jones (Sian)");
    expect(roleInName("Peter Black CBE")).toBeNull();
  });
  it("drops a form of address and puts the first name first", () => {
    // Monmouthshire and Pembrokeshire write "County Councillor" before every name; Powys writes the surname first.
    expect(officeHolderName("County Councillor Mary Ann Brocklesby")).toBe("Mary Ann Brocklesby");
    expect(officeHolderName("County Councillor Dr Simon Hancock")).toBe("Dr Simon Hancock");
    expect(officeHolderName("Berriman, Jake")).toBe("Jake Berriman");
    expect(officeHolderName("Jones, Gareth D")).toBe("Gareth D Jones");
    expect(officeHolderName("Maureen Webber BEM")).toBe("Maureen Webber BEM");
    expect(officeHolderName("Chris Weaver")).toBe("Chris Weaver");
  });
  it("takes a civic office written beside a name off it, and keeps it as a post", () => {
    // Guildford, Belfast, Rotherham, the City of London and Hackney write theirs in these ways. The names are made up.
    for (const [written, name, office] of [
      ["The Mayor, Councillor Ann Example", "Ann Example", "Mayor"],
      ["The Deputy Mayor, Councillor Ann Example", "Ann Example", "Deputy Mayor"],
      ["the Lord Mayor, Councillor Ann Example", "Ann Example", "Lord Mayor"],
      ["The High Sheriff, Alderman Ann Example", "Alderman Ann Example", "High Sheriff"],
      ["The Mayor of Sample (Councillor Ann Example)", "Ann Example", "Mayor of Sample"],
      ["The Lord Mayor, Ann Example (Alderwoman)", "Ann Example (Alderwoman)", "Lord Mayor"],
      ["Ann Example, Statutory Deputy Mayor", "Ann Example", "Statutory Deputy Mayor"],
      ["Ann Example (Deputy Leader)", "Ann Example", "Deputy Leader"],
    ]) {
      expect(personName(written), written).toBe(name);
      expect(officeInName(written), written).toBe(office);
    }
    for (const n of ["Ann Example", "Mayor, Ann", "Ann Mayor", "Example, Ann", "Ann Example, MBE"]) expect(officeInName(n), n).toBeNull();
  });
  it("shows someone who has died by their name alone", () => {
    expect(personName("Ann Example (Deceased)")).toBe("Ann Example");
    expect(personName("Ann Example (Deceased) MBE")).toBe(personName("Ann Example MBE"));
  });
  it("drops an elected mayor's title, which the page gives beside the name", () => {
    // How councils wrote theirs in December 2026. The names are made up.
    for (const n of ["Mayor Ann Example", "The Mayor Ann Example", "Elected Mayor Ann Example", "Ann Example - Elected Mayor", "Ann Example (Elected Mayor)", "Ann Example, Executive Mayor"]) expect(officeHolderName(n), n).toBe("Ann Example");
    // A civic mayor's title is another thing, and Mayor is a surname too.
    for (const n of ["Ann Mayor", "Lord Mayor Ann Example", "Deputy Mayor Ann Example"]) expect(officeHolderName(n), n).toBe(n);
    expect(officeHolderName("Mayor, Ann")).toBe("Ann Mayor");
  });
  it("keeps letters after a name after it", () => {
    // Kent writes an honour after a comma, where other councils write the first name.
    expect(officeHolderName("Ann Example, MBE")).toBe("Ann Example MBE");
    expect(officeHolderName("Example, Ann, OBE")).toBe("Ann Example OBE");
    expect(officeHolderName("Dr Ann Example, CBE DL")).toBe("Dr Ann Example CBE DL");
    expect(officeHolderName("Ann Example, MA (Hons), JP")).toBe("Ann Example MA (Hons) JP");
    expect(officeHolderName("Ann Example, M.A Ed.")).toBe("Ann Example M.A Ed.");
    // One word before the comma is a surname, so what follows is a first name, whatever its letters.
    expect(officeHolderName("Example, JP")).toBe("JP Example");
    expect(officeHolderName("Example Person, Ma")).toBe("Ma Example Person");
  });
});

describe("which committee is the Cabinet", () => {
  it("knows it by the names a few councils use, and behind the council's own name", () => {
    for (const name of ["Executive Cabinet", "Public Cabinet", "Mayor and Cabinet", "Council Executive", "Leadership Team"]) expect(isMainCabinet(name), name).toBe(true);
    for (const name of ["Shadow Cabinet", "Youth Cabinet", "Cabinet Committee", "Joint Cabinet Committee", "Executive Member Decisions - Environment", "Cabinet - Decommissioned 18.05.2022"]) expect(isMainCabinet(name), name).toBe(false);
    const lewes = { nameEn: "Lewes District Council", shortEn: "Lewes" };
    expect(isMainCabinet("Lewes District Council Cabinet", lewes)).toBe(true);
    expect(isMainCabinet("Lewes Cabinet", lewes)).toBe(true);
    // Two councils that share a website: the other one's Cabinet is not this one's.
    expect(isMainCabinet("Eastbourne Borough Council Cabinet", lewes)).toBe(false);
  });
  it("knows the body from its offshoots", () => {
    for (const name of ["Cabinet", "The Cabinet", "Executive", "The Executive", "Executive Board"]) expect(isMainCabinet(name)).toBe(true);
    for (const name of [
      "Cabinet (Trustee Maindy Park Trust)",
      "Cabinet Trust Committee",
      "Briefing - Cabinet",
      "Cabinet Member for Education",
      "Cardiff Capital Region City Deal Joint Cabinet",
      "Informal Cabinet",
      "Cabinet - Urgency Action",
      "Welsh Language Cabinet Sub Committee",
      "Individual Cabinet Member Decisions",
      "Cabinet - Appendices Index",
    ])
      expect(isMainCabinet(name)).toBe(false);
  });
  it("picks the one that meets, where two carry the name", () => {
    // Newport lists an old "Executive" beside its Cabinet.
    const picked = pickCabinet([
      { id: 197, nameEn: "Executive", members: 3, lastMeeting: "2012-03-01" },
      { id: 139, nameEn: "Cabinet", members: 10, lastMeeting: "2026-11-04" },
      { id: 442, nameEn: "Capital Region City Deal Joint Cabinet", members: 1, lastMeeting: "2026-10-20" },
    ]);
    expect(picked?.id).toBe(139);
  });
  it("gives none rather than guess", () => {
    expect(pickCabinet([{ id: 1, nameEn: "Cabinet", members: 0, lastMeeting: "2026-11-04" }])).toBeNull();
    expect(
      pickCabinet([
        { id: 1, nameEn: "Cabinet", members: 8, lastMeeting: "2026-11-04" },
        { id: 2, nameEn: "Executive", members: 8, lastMeeting: "2026-11-04" },
      ]),
    ).toBeNull();
    expect(pickCabinet([{ id: 3, nameEn: "Cabinet Sub Committee", members: 4, lastMeeting: "2026-11-04" }])).toBeNull();
  });
  it("leaves out people invited to the Cabinet who do not sit on it", () => {
    expect(sitsOnCabinet("member", "Committee Member")).toBe(true);
    expect(sitsOnCabinet("chair", "Chair")).toBe(true);
    expect(sitsOnCabinet("member", "Leader")).toBe(true);
    // Neath Port Talbot lists scrutiny chairs with its Cabinet as "Invitees".
    expect(sitsOnCabinet("member", "Invitees")).toBe(false);
    expect(sitsOnCabinet("observer", "Observer")).toBe(false);
    expect(sitsOnCabinet("substitute", "Substitute")).toBe(false);
    // Telford and Wrekin, Hertsmere, Bolton, Stoke-on-Trent, Bassetlaw and Hillingdon.
    for (const role of ["Guest", "Guest (inc Pt2)", "Spokesperson", "Cabinet Support Member", "Liaison Non-Voting Member", "Attendee of the Cabinet meeting as Chief Whip - non-voting"]) expect(sitsOnCabinet("member", role), role).toBe(false);
  });
});

describe("the Cabinet as the council's records give it", () => {
  const member = (councillorId: number, name: string, keyPosts: string[] = [], role = "member", roleRaw: string | null = "Committee Member") => ({ councillorId, name, role, roleRaw, keyPosts });

  it("uses key posts where they name the portfolio (Gwynedd), not an older executive post page", () => {
    const r = buildCabinet({
      members: [
        member(46, "Nia Wyn Jeffreys", ["Council Leader"]),
        member(1223, "Menna Trenholme", ["Deputy Leader and Cabinet Member for Children and Supporting Families"]),
        member(1076, "June Jones", ["Cabinet Member for Highways, Engineering and Ymgynghoriaeth Gwynedd Consultancy"]),
      ],
      posts: [
        { postId: 172, title: "Leader", councillorId: 46 },
        { postId: 358, title: "Deputy Leader", councillorId: 1223 },
        { postId: 395, title: "Cabinet Member for Children and Young People", councillorId: 1223 },
        { postId: 399, title: "Cabinet Member for Highways and Municipal", councillorId: 1076 },
      ],
    });
    expect(r.leaderKnown).toBe(true);
    expect(r.seats.map((s) => [s.councillorId, s.role, s.posts, s.source])).toEqual([
      [46, "leader", ["Leader"], "executive-posts"],
      [1223, "deputy", ["Deputy Leader and Cabinet Member for Children and Supporting Families"], "key-posts"],
      [1076, "member", ["Cabinet Member for Highways, Engineering and Ymgynghoriaeth Gwynedd Consultancy"], "key-posts"],
    ]);
  });

  it("uses executive posts where key posts name only the seat (Carmarthenshire, Swansea)", () => {
    const r = buildCabinet({
      members: [
        member(150, "Linda Evans", ["Leader of the Council"]),
        member(122, "Hazel Evans", ["Deputy Leader and Cabinet Member"]),
        member(138, "Glynog Davies", ["Cabinet Member"]),
        member(630, "Cyril Anderson"),
        member(2192, "Rebecca Fogarty"),
      ],
      posts: [
        { postId: 357, title: "Leader of the Council", councillorId: 150 },
        { postId: 364, title: "Deputy Leader and Cabinet Member for Regeneration, Leisure, Culture & Tourism", councillorId: 122 },
        { postId: 361, title: "Cabinet Member for Education", councillorId: 138 },
        { postId: 572, title: "Cabinet Member - Community (Job Share)", councillorId: 630 },
        { postId: 572, title: "Cabinet Member - Community (Job Share)", councillorId: 2192 },
      ],
    });
    expect(r.seats.map((s) => [s.councillorId, s.role, s.posts, s.source, s.postIds])).toEqual([
      [150, "leader", ["Leader of the Council"], "executive-posts", [357]],
      [122, "deputy", ["Deputy Leader and Cabinet Member for Regeneration, Leisure, Culture & Tourism"], "executive-posts", [364]],
      [138, "member", ["Cabinet Member for Education"], "executive-posts", [361]],
      [630, "member", ["Cabinet Member - Community (Job Share)"], "executive-posts", [572]],
      [2192, "member", ["Cabinet Member - Community (Job Share)"], "executive-posts", [572]],
    ]);
  });

  it("leaves a group's posts out and keeps the council's (Neath Port Talbot)", () => {
    const r = buildCabinet({
      members: [member(57, "Scott Jones"), member(70, "Alun Llewelyn"), member(1112, "Charlotte Galsworthy", [], "member", "Invitees")],
      posts: [
        { postId: 195, title: "Leader", councillorId: 57 },
        { postId: 328, title: "Cabinet Member for Community and Strategic Leadership (Leader)", councillorId: 57 },
        { postId: 342, title: "Leader of Plaid Cymru", councillorId: 70 },
        { postId: 444, title: "Deputy Leader", councillorId: 70 },
        { postId: 511, title: "Cabinet Member for Housing and Community Safety (Deputy Leader)", councillorId: 70 },
      ],
    });
    expect(r.leaderKnown).toBe(true);
    expect(r.seats).toEqual([
      { councillorId: 57, role: "leader", posts: ["Cabinet Member for Community and Strategic Leadership (Leader)"], source: "executive-posts", postIds: [328] },
      { councillorId: 70, role: "deputy", posts: ["Cabinet Member for Housing and Community Safety (Deputy Leader)"], source: "executive-posts", postIds: [511] },
    ]);
  });

  it("lists a member with no portfolio when the records give none (Ceredigion)", () => {
    const r = buildCabinet({
      members: [member(146, "Bryan Davies", ["Leader of the Council"], "chair", "Chair"), member(117, "Alun Williams", [], "vice-chair", "Vice-Chair")],
      posts: [],
    });
    expect(r.seats).toEqual([
      { councillorId: 146, role: "leader", posts: ["Leader of the Council"], source: "key-posts", postIds: [] },
      { councillorId: 117, role: "member", posts: [], source: null, postIds: [] },
    ]);
  });

  describe("people on the council's list for its Cabinet who have no post on it", () => {
    const cabinet = [member(1, "A", ["Leader of the Council"], "chair", "Chair"), member(2, "B", ["Cabinet Member for Housing"]), member(3, "C", ["Cabinet Member for Finance"])];
    const ids = (r: ReturnType<typeof buildCabinet>) => [r.seats.map((s) => s.councillorId), r.alsoListed.map((a) => a.councillorId)];

    it("names the leader of another group apart, where everyone else has a post (Solihull, Chesterfield, Blackburn with Darwen)", () => {
      const r = buildCabinet({ members: [...cabinet, member(4, "D", ["Leader of the Reform UK Group"]), member(5, "E", ["Leader of the Opposition"]), member(6, "F", ["Leader of 4 BwD"])], posts: [] });
      expect(ids(r)).toEqual([
        [1, 2, 3],
        [4, 5, 6],
      ]);
      expect(r.alsoListed[0].posts).toEqual(["Leader of the Reform UK Group"]);
    });

    it("counts them where the council gives other members no post either: they may be in a coalition (Broxtowe)", () => {
      const r = buildCabinet({ members: [...cabinet, member(4, "D"), member(5, "E", ["Leader of the Example Independent Group"])], posts: [] });
      expect(ids(r)).toEqual([[1, 2, 3, 4, 5], []]);
    });

    it("counts them where the list gives them an office, or another of its records a portfolio (Rother)", () => {
      const r = buildCabinet({
        members: [...cabinet, member(4, "D", ["Labour Group Leader"], "member", "Deputy Leader"), member(5, "E", ["Leader of the Green Group"])],
        posts: [{ postId: 9, title: "Cabinet Member for Climate", councillorId: 5 }],
      });
      expect(ids(r)[1]).toEqual([]);
      expect(r.seats.find((s) => s.councillorId === 4)?.role).toBe("deputy");
    });

    it("names those who assist a member apart (High Peak, Hackney, Staffordshire)", () => {
      const r = buildCabinet({ members: [...cabinet, member(4, "D"), member(5, "E", ["Assistant Executive Member"]), member(6, "F", ["Deputy Cabinet Member for SEND Support"])], posts: [] });
      expect(ids(r)).toEqual([
        [1, 2, 3, 4],
        [5, 6],
      ]);
      // One with a seat of their own as well sits on it.
      expect(buildCabinet({ members: [...cabinet, member(5, "E", ["Deputy Cabinet Member for Finance", "Cabinet Member for Parks"])], posts: [] }).alsoListed).toEqual([]);
    });

    it("leaves out Wigan's Lead Members, and not a Cabinet that calls all its members that", () => {
      const lead = [member(4, "D", ["Lead Member - Town Centres"], "member", "Lead Member"), member(5, "E", ["Lead Member - Armed Forces"], "member", "Lead Member")];
      expect(ids(buildCabinet({ members: [...cabinet, ...lead], posts: [] }))).toEqual([[1, 2, 3], []]);
      expect(ids(buildCabinet({ members: [cabinet[0], ...lead], posts: [] }))[0]).toEqual([1, 4, 5]);
    });
  });

  it("takes the portfolio from the Cabinet's own list where nothing else gives one (Norwich, Castle Point)", () => {
    const r = buildCabinet({
      members: [
        member(1, "A", [], "member", "Portfolio Holder for Housing"),
        member(2, "B", [], "member", "Leader of the council (chair of cabinet)"),
        member(3, "C", ["Cabinet Member for Waste"], "member", "Cabinet Member"),
        member(4, "D", [], "member", "Cabinet Member"),
        member(5, "E", [], "vice-chair", "Deputy Leader / Vice-Chair"),
      ],
      posts: [],
    });
    expect(r.seats).toEqual([
      { councillorId: 2, role: "leader", posts: ["Leader of the council (chair of cabinet)"], source: "committee-list", postIds: [] },
      { councillorId: 5, role: "deputy", posts: ["Deputy Leader / Vice-Chair"], source: "committee-list", postIds: [] },
      { councillorId: 1, role: "member", posts: ["Portfolio Holder for Housing"], source: "committee-list", postIds: [] },
      { councillorId: 3, role: "member", posts: ["Cabinet Member for Waste"], source: "key-posts", postIds: [] },
      // "Cabinet Member" says no more than that they sit on it.
      { councillorId: 4, role: "member", posts: [], source: null, postIds: [] },
    ]);
  });

  it("reads the leader from the name or the Cabinet's own list where that is where the council writes it", () => {
    // Torfaen writes it after the name; Conwy gives it as the role on the Cabinet.
    const torfaen = buildCabinet({
      members: [member(49, "Anthony Hunt (Leader)", ["Executive Member for Strategic Leadership"]), member(10, "Richard Clark (Deputy Leader)", ["Executive Member for Children, Families & Education"])],
      posts: [],
    });
    expect(torfaen.seats.map((s) => s.role)).toEqual(["leader", "deputy"]);
    const conwy = buildCabinet({ members: [member(2364, "Julie Fallon", [], "member", "Leader")], posts: [] });
    expect(conwy.seats[0]).toMatchObject({ role: "leader", posts: ["Leader"], source: "committee-list" });
    // The name can be the only place that says it.
    const named = buildCabinet({ members: [member(1, "Ann Example (Leader)"), member(2, "B")], posts: [] });
    expect(named.seats[0]).toMatchObject({ role: "leader", posts: ["Leader"] });
  });

  it("takes a portfolio table's bare names as they are (the Vale of Glamorgan)", () => {
    const r = buildCabinet({
      members: [member(1, "Lis Burnett", [], "member", null), member(2, "Rhiannon Birch", [], "member", null)],
      posts: [
        { postId: 11, title: "Executive Leader and Cabinet Member for Performance and Resources", councillorId: 1 },
        { postId: 12, title: "Education, Arts and the Welsh Language", councillorId: 2 },
      ],
    });
    expect(r.seats).toEqual([
      { councillorId: 1, role: "leader", posts: ["Executive Leader and Cabinet Member for Performance and Resources"], source: "executive-posts", postIds: [11] },
      { councillorId: 2, role: "member", posts: ["Education, Arts and the Welsh Language"], source: "executive-posts", postIds: [12] },
    ]);
  });

  it("names no leader when two members' wording says so", () => {
    const r = buildCabinet({ members: [member(1, "A", ["Leader of the Council"]), member(2, "B", ["Leader"])], posts: [] });
    expect(r.leaderKnown).toBe(false);
    expect(r.leaderAmbiguous).toBe(true);
    expect(r.seats.every((s) => s.role === "member")).toBe(true);
  });

  it("names two people who share the post, and nobody when nothing says it is shared", () => {
    // Basingstoke and Deane's list says "Leader" for one and "Co-Leader" for the other.
    const r = buildCabinet({ members: [member(1, "A", ["Cabinet Member for Homes"]), member(2, "B", ["Leader"]), member(3, "C", ["Co-Leader and Cabinet Member for Finance and Property"])], posts: [] });
    expect(r.leaderKnown).toBe(true);
    expect(r.seats.map((s) => [s.councillorId, s.role])).toEqual([
      [2, "leader"],
      [3, "leader"],
      [1, "member"],
    ]);
  });

  it("takes the directly elected mayor for the leader, and no group's leader", () => {
    const hackney = { nameEn: "London Borough of Hackney", shortEn: "Hackney" };
    const r = buildCabinet({
      members: [member(1, "A", ["Leader"]), member(2, "B", ["Deputy Mayor and Cabinet Member for Housing"]), member(3, "C", ["Mayor of Hackney"])],
      posts: [],
      electedMayor: hackney,
    });
    expect(r.seats).toMatchObject([
      { councillorId: 3, role: "leader", posts: ["Mayor of Hackney"] },
      { councillorId: 2, role: "deputy", posts: ["Deputy Mayor and Cabinet Member for Housing"] },
      { councillorId: 1, role: "member", posts: [] },
    ]);
    // The title can be in the name and nowhere else.
    expect(buildCabinet({ members: [member(1, "Mayor Ann Example"), member(2, "B")], posts: [], electedMayor: hackney }).seats[0]).toMatchObject({ councillorId: 1, role: "leader" });
    // Anywhere else the mayor chairs the council's meetings.
    expect(buildCabinet({ members: [member(1, "Mayor Ann Example", ["Mayor"]), member(2, "B")], posts: [] }).leaderKnown).toBe(false);
  });

  it("says who chairs the Cabinet, for a page that can't name its leader", () => {
    const r = buildCabinet({ members: [member(1, "A"), member(2, "B", [], "chair", "Chair"), member(3, "C", [], "vice-chair", "Vice-Chair")], posts: [] });
    expect([r.leaderKnown, r.chairId]).toEqual([false, 2]);
    expect(buildCabinet({ members: [member(1, "A"), member(2, "B")], posts: [] }).chairId).toBeNull();
  });

  it("does not call an opposition group leader on a shared Cabinet the leader (Pembrokeshire)", () => {
    const r = buildCabinet({
      members: [
        member(542, "Tessa Hodgson", ["Leader of Council"]),
        member(549, "Paul Miller", ["Leader of the Labour Group, Deputy Leader of Council, Cabinet Member Education and Regeneration"]),
        member(877, "Alistair Cameron", ["Leader of Welsh Liberal Democrats Group and Cabinet Member for Adult Social Care"]),
      ],
      posts: [],
    });
    expect(r.seats.map((s) => [s.councillorId, s.role])).toEqual([
      [542, "leader"],
      [549, "deputy"],
      [877, "member"],
    ]);
  });
});

describe("the leader on the list of councillors alone", () => {
  const listed = (name: string, ...keyPosts: string[]) => ({ name, keyPosts });
  it("is the one councillor whose own entry says so", () => {
    const list = [listed("Ann Example", "Leader of the Council & Chair of the Strategy and Resources Committee"), listed("Ben Example", "Leader, Reform Group"), listed("Cat Example", "Deputy Leader of the Council"), { name: "Dan Example", keyPosts: null }];
    expect(leadersOnList(list).map((l) => l.name)).toEqual(["Ann Example"]);
    expect(leadersOnList([listed("Ann Example (Leader)")]).map((l) => l.name)).toEqual(["Ann Example (Leader)"]);
  });
  it("is everyone who shares it, and nobody when the entries disagree", () => {
    const co = ["Ann Example", "Ben Example", "Cat Example"].map((n) => listed(n, "Co-Leader of the Council"));
    expect(leadersOnList(co)).toHaveLength(3);
    expect(leadersOnList([listed("Ann Example", "Leader"), listed("Ben Example", "Leader")])).toEqual([]);
    expect(leadersOnList([])).toEqual([]);
  });
  it("is the mayor where voters choose one", () => {
    const leicester = { nameEn: "Leicester City Council", shortEn: "Leicester" };
    const list = [listed("Ann Example", "City Mayor"), listed("Ben Example", "Assistant City Mayor - Adult Social Care"), listed("Cat Example", "Leader")];
    expect(leadersOnList(list, leicester).map((l) => l.name)).toEqual(["Ann Example"]);
  });
});

describe("posts as shown", () => {
  it("leaves out a political group's post written into the same line (Flintshire, Blaenau Gwent, as their lists gave them on 11 November 2026)", () => {
    expect(shownPost("Leader of the Council / Leader of the Labour Group")).toBe("Leader of the Council");
    expect(shownPost("Leader of the Labour Group, Deputy Leader of Council, Cabinet Member Education and Regeneration")).toBe("Deputy Leader of Council, Cabinet Member Education and Regeneration");
    expect(shownPost("Leader of Welsh Liberal Democrats Group and Cabinet Member for Adult Social Care")).toBe("Cabinet Member for Adult Social Care");
    expect(shownPost("Cabinet Member for Housing and Communities")).toBe("Cabinet Member for Housing and Communities");
  });

  it("shows the cleaned wording in the Cabinet", () => {
    const r = buildCabinet({
      members: [{ councillorId: 1, name: "A", role: "member", roleRaw: null, keyPosts: ["Leader of the Council / Leader of the Labour Group"] }],
      posts: [],
    });
    expect(r.seats[0]).toMatchObject({ role: "leader", posts: ["Leader of the Council"] });
  });
});
