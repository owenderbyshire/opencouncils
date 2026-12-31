import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { isNotAMeeting, isTestEntry, notAMeeting, testEntry, whatItHolds } from "./not-meetings";

describe("what a council files among its meetings that isn't one", () => {
  const not = (names: string[]) => {
    for (const n of names) expect(isNotAMeeting(n), n).toBe(true);
  };
  const is = (names: string[]) => {
    for (const n of names) expect(isNotAMeeting(n), n).toBe(false);
  };

  it("knows decisions made by one person", () => {
    not([
      "Officer Decisions",
      "Delegated Decisions",
      "Individual Cabinet Member Decisions - Housing",
      "The Executive - Individual Executive Decisions",
      "Executive Member Decisions - Children, Families & Education",
      "Portfolio Holder Decisions/Leader Decisions",
      "Assistant Director - Housing Key Delegated Decisions",
      "Assistant Director Law Governance and People-Key Decisions",
      "Leader's Decisions",
      "Mayor's Executive Decision Making",
      "Executive Leader (Delegated Decision)",
      "Cabinet Urgency procedure - Leader's Action",
      "Urgent Decisions",
      "Decision Notices",
    ]);
  });

  it("keeps the meetings where one Cabinet member decides in public", () => {
    is([
      "Individual Decision Day",
      "Cabinet Member for Good Homes Decision Day",
      "Executive Lead Member for Universal Services Decision Day & Executive Member for Highways and Passenger Transport Decision Day",
      "CPH Housing Decision Session",
      "Cabinet Member Decision Meeting",
      "Member Decisions Meeting for Housing (Pre May 2022)",
      "Leader Decision Making Session",
      "Cabinet Member for Housing",
      "Portfolio Holder Decision Meeting",
    ]);
  });

  it("keeps a forum where councillors put their questions in person", () => {
    is(["Member Forum - Questions & Statements from Councillors"]);
    not(["City Council Meeting Questions and Answers"]);
  });

  it("knows documents, notices and lists", () => {
    not([
      "Constitution",
      "Constitution of The Council",
      "Current Version, Anytown City Council Constitution",
      "Constitution (Not a Meeting)",
      "Planning Members Updates (Not a Meeting)",
      "Councillors' Information Bulletin",
      "Notice of Key Decisions and Private Meetings",
      "Notice of Exempt Cabinet Meetings",
      "General Exception and Special Urgency Notices",
      "Forward Plan",
      "Weekly Planning Lists",
      "Council Minute Book",
      "Electronic Motions Book",
      "Members' briefing pack",
      "Members Allowance Scheme",
      "Annual Programme of Meetings",
      "Formal Council Questions and Responses",
      "Questions at Any Time to Heads of Service",
      "Election Results",
      "Reserved",
    ]);
  });

  it("keeps the people who meet about those", () => {
    is([
      "Constitution Working Group",
      "Constitution and Governance Committee",
      "Governance and Constitution Review Committee",
      "Selection & Constitutional Review Committee",
      "Penalty Notice Hearing Panel",
      "Forward Plan Select Committee",
      "Urgent Decisions Committee",
      "Assets of Community Value and Local Heritage List Committee",
      "Members' Allowances Scheme Panel",
      "Corporate Parenting Panel - now an Advisory Group (Executive Decision)",
      "Local Plan Committee",
      "Appointments and Shortlisting Sub-Committee",
      "Council",
      "Cabinet",
      "Planning, Taxi Licensing and Rights of Way Committee",
    ]);
  });

  it("knows a council trying the system out, and leaves Test Valley alone", () => {
    for (const n of ["zzTestCommittee (please do not delete)", "zzzMigration Test 2", "Z TEST - Scrutiny", "Test Meeting", "Testing"]) {
      expect(isTestEntry(n), n).toBe(true);
      expect(isNotAMeeting(n), n).toBe(true);
    }
    for (const n of ["Test Valley Association of Parish and Town Councils", "Constitution", "Zoo Sub-Committee"]) expect(isTestEntry(n), n).toBe(false);
    is(["Test Valley Association of Parish and Town Councils"]);
  });

  it("gives a query the same words, with Postgres's mark for the edge of a word", () => {
    // In Postgres \b is a backspace, so a \b left in would match nothing.
    const dialect = new PgDialect();
    for (const rule of [notAMeeting(sql`c`), testEntry(sql`c`)]) {
      const { sql: text, params } = dialect.sqlToQuery(rule);
      expect(text).toBe("(c.name_en ~* $1)");
      expect(String(params[0])).toContain("\\y");
      expect(String(params[0])).not.toContain("\\b");
      // Postgres takes a look ahead, as here, and nothing of what differs between the two.
      expect(String(params[0])).not.toMatch(/\(\?<|\\d|\\p/);
    }
  });
});

describe("what one holds, for a list of them", () => {
  it("gives the titles of what is in it, without the routine ones", () => {
    expect(whatItHolds("Executive Decisions of the Cabinet Members", ["Declarations of Interest", "Exclusion of the Public and Press", "Extension of the Sampleton cleaning contract"])).toEqual({
      titles: ["Extension of the Sampleton cleaning contract"],
      more: 0,
    });
  });
  it("doesn't say its own name again", () => {
    expect(whatItHolds("Notice of Exempt Cabinet Meetings", ["Notice of Exempt Cabinet Meeting"])).toEqual({ titles: [], more: 0 });
    expect(whatItHolds("Notice of Key Decisions", ["Notice of Key Decisions: November 2026 onwards"]).titles).toEqual(["Notice of Key Decisions: November 2026 onwards"]);
  });
  it("counts the ones it leaves out, and never leaves out only one", () => {
    const titles = ["Repairs to Sample Street", "A crossing on Example Road", "Sampleton Library opening hours", "Grants for village halls"];
    expect(whatItHolds("Decision Notices", titles)).toEqual({ titles: titles.slice(0, 2), more: 2 });
    expect(whatItHolds("Decision Notices", titles.slice(0, 3))).toEqual({ titles: titles.slice(0, 3), more: 0 });
  });
  it("tidies a title in capitals and gives one said twice once", () => {
    expect(whatItHolds("Officer Decisions", ["1. REPAIRS TO SAMPLE STREET", "Repairs to Sample Street"])).toEqual({ titles: ["Repairs to Sample Street"], more: 0 });
  });
  it("says nothing where it holds nothing", () => {
    expect(whatItHolds("Officer Decisions", [])).toEqual({ titles: [], more: 0 });
  });
});
