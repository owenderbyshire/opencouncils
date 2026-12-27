import { describe, expect, it } from "vitest";
import { COMMITTEE_COUNCILS } from "@data/curated/committee-councils";
import { byWeight, cabinetOf, isPolicyCommittee, runByCommittees, shownKind, shownKinds } from "./main-committees";
import { COUNCILS } from "./councils";

/** Councils whose names for their committees don't show which are the main ones: every name here is the council's own, December 2026. */
const NAMED: Record<string, { main: string[]; not: string[] }> = {
  "city-of-bristol": { main: ["Transport & Connectivity Policy Committee"], not: ["Housing Task Group", "Escalation Panel"] },
  gosport: { main: ["Policy and Organisation Board", "Housing Board"], not: ["Regulatory Board", "Standards and Governance Committee"] },
  "ribble-valley": { main: ["Policy and Finance", "Health and Housing", "Community Services"], not: ["Planning and Development", "Personnel", "Economic Development"] },
  "derbyshire-dales": { main: ["Governance & Resources Committee", "Community & Environment Committee"], not: ["Licensing & Appeals Committee"] },
  stroud: { main: ["Community Services and Licensing Committee", "Environment Committee"], not: ["Audit and Standards Committee"] },
  runnymede: { main: ["Corporate Management Committee"], not: ["Regulatory Committee", "Englefield Green Committee"] },
  rochford: { main: ["Strategy, Finance, Policy & Economic Development", "Environment Committee"], not: ["Development Committee"] },
  "st-albans": { main: ["Planning Policy & Climate Committee", "Public Realm Committee"], not: ["Planning Development Management Committee"] },
  reading: { main: ["Policy Committee", "Strategic Environment, Planning and Transport Committee", "Adult Social Care, Children's Services and Education Committee"], not: ["Planning Applications Committee"] },
  "malvern-hills": { main: ["Executive Committee"], not: ["Overview and Scrutiny Committee"] },
  "north-warwickshire": { main: ["Executive Board", "Resources Board"], not: ["Planning and Development Board"] },
};

describe("councils run by committees", () => {
  it("have their main committees named by hand where the names don't show them", () => {
    const byHand = Object.keys(COMMITTEE_COUNCILS).filter((id) => COMMITTEE_COUNCILS[id].main);
    expect(Object.keys(NAMED).concat("sheffield").sort()).toEqual(byHand.sort());
    for (const [id, { main, not }] of Object.entries(NAMED)) {
      // Whatever kind each is filed under.
      for (const n of main) for (const kind of ["other", "planning", "cabinet"]) expect(isPolicyCommittee(id, kind, n), `${id}: ${n}`).toBe(true);
      for (const n of not) expect(isPolicyCommittee(id, "other", n), `${id}: ${n}`).toBe(false);
    }
  });
  it("have no Cabinet, whatever a main committee is called", () => {
    const met = { members: 9, lastMeeting: "2026-12-01" };
    expect(cabinetOf({ id: "malvern-hills", nameEn: "Malvern Hills District Council", shortEn: "Malvern Hills" }, [{ id: 1, nameEn: "Executive Committee", ...met }])).toBeNull();
    // The same name is a Cabinet where the council has one (Scottish Borders).
    expect(cabinetOf({ id: "scottish-borders", nameEn: "Scottish Borders Council", shortEn: "Scottish Borders" }, [{ id: 1, nameEn: "Executive Committee", ...met }])?.id).toBe(1);
    // A council on the list that changes to a Cabinet is shown with it.
    expect(cabinetOf({ id: "arun", nameEn: "Arun District Council", shortEn: "Arun" }, [{ id: 1, nameEn: "Cabinet", ...met }])?.id).toBe(1);
  });
  it("are councils we know, each with a page and the day it was checked", () => {
    for (const [id, { source, checked }] of Object.entries(COMMITTEE_COUNCILS)) {
      expect(COUNCILS.some((c) => c.id === id), id).toBe(true);
      expect(source, id).toMatch(/^https:\/\/\S+$/);
      expect(checked, id).toMatch(/^20\d\d-\d\d-\d\d$/);
    }
  });
  it("tells their main committees from the rest by name", () => {
    // Each is the name a council on the list uses: Wirral, East Dunbartonshire and Kingston among them.
    const main = [
      "Policy and Resources Committee",
      "Policy Committee",
      "Economy, Employment and Skills Committee",
      "Local Plan Committee",
      "Environment, Climate Emergency and Transport Committee",
      "Place Neighbourhood & Corporate Assets Committee",
      "Finance and Management Committee",
    ];
    const minor = [
      "Central Local Area Committee",
      "Appeals and Collective Disputes Committee",
      "Employment Committee",
      "Senior Officer Employment Sub-Committee",
      "Charity Trustee Sub-Committee",
      "Housing Panel",
      "Joint Health Scrutiny Committee",
      "Neighbourhood Committee North",
      "Climate Working Group",
      "Urgent Business Committee",
      "Health and Wellbeing Board",
      "Emergency Committee",
      "Shareholder Committee",
      "General Purposes Committee",
    ];
    for (const n of main) expect(isPolicyCommittee("wirral", "other", n), n).toBe(true);
    for (const n of minor) expect(isPolicyCommittee("wirral", "other", n), n).toBe(false);
  });
  it("leaves every other council's committees as they are", () => {
    expect(runByCommittees("leeds")).toBe(false);
    expect(isPolicyCommittee("leeds", "other", "Housing Committee")).toBe(false);
    expect(shownKind("leeds", "other", "Housing Committee")).toBe("other");
    expect(shownKind("sheffield", "other", "Housing Policy Committee")).toBe("policy");
    // A committee with its own kind keeps it.
    expect(shownKind("sheffield", "planning", "Planning and Highways Committee")).toBe("planning");
    expect(shownKind("sheffield", "regulatory", "Audit and Standards Committee")).toBe("regulatory");
  });
  it("lists them where other councils have their Cabinet", () => {
    expect(shownKinds("sheffield")).toEqual(["council", "policy", "scrutiny", "planning", "regulatory", "other"]);
    expect(shownKinds("leeds")).toEqual(["council", "cabinet", "scrutiny", "planning", "regulatory", "other"]);
  });
  it("puts what isn't a meeting on its own, whatever kind the council files it under", () => {
    expect(shownKind("leeds", "cabinet", "Individual Cabinet Member Decisions")).toBe("papers");
    expect(shownKind("leeds", "council", "Constitution of the Council")).toBe("papers");
    expect(shownKind("sheffield", "other", "Officer Decisions")).toBe("papers");
    expect(shownKind("leeds", "cabinet", "Cabinet")).toBe("cabinet");
    // Listed last, and only where the council has any.
    expect(shownKinds("leeds", true)).toEqual([...shownKinds("leeds"), "papers"]);
  });
  it("puts the one that sets overall policy first, then goes by name", () => {
    const sorted = (names: string[]) => names.map((nameEn) => ({ nameEn })).sort(byWeight).map((n) => n.nameEn);
    expect(sorted(["Transport Policy Committee", "Housing Policy Committee", "Strategy and Resources Policy Committee"])).toEqual(["Strategy and Resources Policy Committee", "Housing Policy Committee", "Transport Policy Committee"]);
    expect(sorted(["Environment Committee", "Policy & Resources Committee"])[0]).toBe("Policy & Resources Committee");
    expect(sorted(["Housing, Neighbourhoods and Leisure Committee", "Policy Committee"])[0]).toBe("Policy Committee");
  });
});
