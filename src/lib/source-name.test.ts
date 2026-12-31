import { describe, expect, it } from "vitest";
import { siteOf, sourceName } from "./source-name";

const meetings = "https://democracy.exampleton.gov.uk/documents";
const name = (title: string, url: string) => sourceName({ title, url });

describe("sourceName", () => {
  it("calls a page by its title", () => {
    expect(name("Corporate Plan 2024 to 2028", "https://www.exampleton.gov.uk/corporateplan")).toBe("Corporate Plan 2024 to 2028");
    expect(name(" Public libraries -\u200b House of  Commons Library ", "https://commonslibrary.parliament.uk/public-libraries")).toBe("Public libraries - House of Commons Library");
    expect(name("Council tax enquiries: report of the Mayor", "https://www.exampleton.gov.uk/news")).toBe("Council tax enquiries: report of the Mayor");
    expect(name("Page 3 - * All policies, strategies and reviews *", "https://www.exampleton.gov.uk/directory/3")).toBe("All policies, strategies and reviews");
    expect(name("Have your say on the budget - exampleton.gov.uk", "https://www.exampleton.gov.uk/news/1")).toBe("Have your say on the budget");
    expect(name("Introduction", "https://www.exampleton.gov.uk/corporate-plan")).toBe("Corporate plan");
  });

  it("calls a document by its first words where they name it, without what is printed on every page", () => {
    expect(name("1 Exampleton Council Corporate Plan 2026 - 2031", "https://media.exampleton.gov.uk/documents/GD002833_Plan_v17.pdf")).toBe("Exampleton Council Corporate Plan 2026 - 2031");
    expect(name("Page 1 of 16 Exampleton Council Financial Plan 2026", "https://www.exampleton.gov.uk/f.pdf")).toBe("Exampleton Council Financial Plan 2026");
    expect(name("Exampleton Council Plan 2023-2027 www.exampleton.gov.uk", "https://www.exampleton.gov.uk/4497517.pdf")).toBe("Exampleton Council Plan 2023-2027");
    expect(name("OFFICIAL Exampleton Council External Assurance Review May 2026 A Report by: Somebody", "https://assets.publishing.service.gov.uk/media/1/Review.pdf")).toBe("Exampleton Council External Assurance Review May 2026");
    expect(name("92 Statement of Accounts 2025/26", "https://www.exampleton.gov.uk/f.pdf")).toBe("Statement of Accounts 2025/26");
    expect(name("PUBLIC Exampleton Council Plan 2026", "https://www.exampleton.gov.uk/f.pdf")).toBe("Exampleton Council Plan 2026");
    expect(name("PUBLIC [Unrestricted] CORPORATE PLAN 2026", "https://www.exampleton.gov.uk/f.pdf")).toBe("CORPORATE PLAN 2026");
    expect(name("Temporary accommodation: the front door to more settled futures", "https://audit.example.org/5432A2026_exampleton_homelessness_report.pdf")).toBe("Temporary accommodation: the front door to more settled futures");
  });

  it("leaves a number or a word that belongs to the title", () => {
    for (const title of ["30 Year HRA Business Plan", "10 Point Plan for Growth", "20 mph Speed Limit Policy", "16 to 19 Transport Policy Statement", "PUBLIC HEALTH ANNUAL REPORT 2025", "PUBLIC SPACES PROTECTION ORDER REVIEW", "Public Health Annual Report"])
      expect(name(title, "https://www.exampleton.gov.uk/f.pdf")).toBe(title);
  });

  it("calls it by its file where the first words are only a letterhead, a page number or a form", () => {
    expect(name("1", "https://www.exampleton.gov.uk/media/2025-26-budget-reference-document.pdf")).toBe("2025-26 budget reference document");
    expect(name("Exampleton", "https://www.exampleton.gov.uk/media/statement-of-accounts-2025-26")).toBe("Statement of accounts 2025-26");
    expect(name("REPORT FOR:", `${meetings}/s1/Draft%20Budget%202027-28%20-%20FINAL.pdf`)).toBe("Draft Budget 2027-28");
    expect(name("1 Reason for Decision", `${meetings}/s2/3.%20Revenue%20Budget%20Report%20202627.pdf`)).toBe("Revenue Budget Report 2026-27");
    expect(name("Agenda Item: 9 1 Meeting of: Cabinet Date of Meeting:", "https://www.exampleton.gov.uk/Documents/Draft-Budget-and-MTFP_v2.pdf")).toBe("Draft Budget and MTFP");
    expect(name("Narrative Report by the Finance Officer S t a t e m e n t o f", "https://www.exampleton.gov.uk/draft_accounts_2025-26.pdf")).toBe("Draft accounts 2025-26");
    expect(name("Report to: Cabinet Date: 15 April 2026 Subject: Corporate Plan 2026/27", `${meetings}/s3/Report.pdf`)).toBe("Corporate Plan 2026/27");
    expect(name("1 SUBJECT: Community Plan Performance Update MEETING:", `${meetings}/s4/Report.pdf`)).toBe("Community Plan Performance Update");
  });

  it("keeps what tells two files apart: a year in front, an appendix's number behind", () => {
    const file = (f: string) => name("1", `https://www.exampleton.gov.uk/media/${f}.pdf`);
    expect(file("2024-statement-of-accounts")).toBe("2024 statement of accounts");
    expect(file("2025-26-statement-of-accounts")).toBe("2025-26 statement of accounts");
    expect(file("Budget%20Report%20Appendix%201")).toBe("Budget Report Appendix 1");
    expect(file("budget-report-part-2-final")).toBe("Budget report part 2");
    // A copy's number and the council's own number say nothing to a reader.
    expect(file("budget-report-2")).toBe("Budget report");
    expect(file("2600016%20-%20Hardship%20Fund%20Plan")).toBe("Hardship Fund Plan");
  });

  it("names a meeting's papers by who met and when", () => {
    const pack = "Public%20reports%20pack%2022nd-Oct-2026%2018.00%20Policy%20and%20Resources%20Committee.pdf";
    expect(name("Exampleton Council Civic Centre Example Road Exampleton", `${meetings}/g1/${pack}`)).toBe("Policy and Resources Committee, 22 October 2026 (papers)");
    expect(name("Somebody MBA, BA(Hons) Chief Executive", `${meetings}/g2/Public+reports+pack+Thursday+05-Feb-2026+18.30+Scrutiny+Commission.pdf?T=10`)).toBe("Scrutiny Commission, 5 February 2026 (papers)");
    expect(name("(Public Pack)Agenda Document for Communities, Housing and Environment Committee, 02/06/2026 18:00", `${meetings}/g3/cut.pdf`)).toBe("Communities, Housing and Environment Committee, 2 June 2026 (papers)");
    expect(name("Exampleton Council Minutes", `${meetings}/g4/Printed%20minutes%2016th-Sep-2026%2014.00%20Executive.pdf`)).toBe("Executive, 16 September 2026 (minutes)");
    // The council's software cuts a long file name off, so the last word may be half of one.
    const long = "Public reports pack 02nd-Jun-2026 18.00 Communities Regeneration and Environment Overview and Scru.pdf";
    expect(name("1", `${meetings}/g5/${encodeURIComponent(long)}`)).toBe("Communities Regeneration and Environment Overview and Scru…, 2 June 2026 (papers)");
  });

  it("never shows whom to write to or ring", () => {
    const contact = [
      "Council Contact Officer: A Person Tel: 0100 000 0000 e-mail:",
      "Direct Dial/Ext: 01000 000000 e-mail: a.person@exampleton.gov.uk Ask for:",
      "Civic Centre, Example Street, Exampleton ZZ1 1ZZ",
      "Agenda For enquiries on this agenda, please contact:",
      // However a number is set out.
      ...["020 7000 0000", "(01000) 000000", "(020) 7000 0000", "+44 1000 000000", "+44 (0)20 7000 0000", "01000 000 000", "01000-000000", "01000.000.000", "0044 1000 000000", "01000 - 000000", "01000–000000", "01000/000000", "Tel.01000 000000", "x4000", "x 4000", "extn 4000", "ext. 12"].map((n) => `Exampleton Budget Report ${n}`),
      // Whom to ask and who wrote it are people's names.
      "Please ask for: A Person Exampleton Budget Report",
      "Lead Officer: A Person, Head of Finance Budget Report",
      "Report Author: A Person Exampleton Budget Report",
      "Budget Report 2026 Prepared by A Person",
      ...["Author", "AUTHOR", "Author(s)", "Authors –", "Author -"].map((w) => `Exampleton Budget Report 2026 ${w} A Person`),
      "EXAMPLETON BUDGET REPORT AUTHOR A PERSON",
      "Exampleton Budget Report Author Élodie Person",
      ...["Case Officer", "Approved by", "Completed by", "Report by"].map((w) => `Exampleton Budget Report 2026 ${w} A Person`),
      "Licensing Report Applicant: Mr A Person 12 Example Road",
      "Subject: Lead officer A Person, 01000 000000",
      "Exampleton Budget Report Director: A Person",
    ];
    for (const title of contact) {
      expect(name(title, `${meetings}/s1/2600016%20-%20Hardship%20Fund%20Delivery%20Plan%2006th-May-2026%2010.00%20Cabinet.pdf`)).toBe("Hardship Fund Delivery Plan, 6 May 2026");
      expect(name(title, "https://democracy.exampleton.gov.uk/mgConvert2PDF.aspx?ID=1")).toBe("A document on democracy.exampleton.gov.uk");
      expect(name(title, `${meetings}/s1/D459056801771181.pdf`)).toBe("A document on democracy.exampleton.gov.uk");
    }
    expect(name("Write to a.person@exampleton.gov.uk", "https://www.exampleton.gov.uk/12")).toBe("A page on exampleton.gov.uk");
    // Papers come at addresses without a file's name too.
    for (const at of ["Document.ashx?czJKcaeAi5tUFL1DTL2UE4zNRBcoShgo=1", "file/1234/", "document/1234", "downloads/file/12/plan", "download?id=1", "getmedia/1/plan", "docs/1", "report.odt"])
      expect(name("Report Author: A Person Exampleton Budget Report", `https://www.exampleton.gov.uk/${at}`)).toBe("A document on exampleton.gov.uk");
    // A file's name can hold them as well.
    for (const file of ["Contact A Person 01000 000000", "Report author A Person", "budget-a.person@exampleton.gov.uk"])
      expect(name("1", `https://www.exampleton.gov.uk/media/${encodeURIComponent(file)}.pdf`)).toBe("A document on exampleton.gov.uk");
    // Dates and auditors are neither.
    for (const title of ["Budget Report 01.04.2026 to 31.03.2027", "Budget Report 06.05.26 10.00", "Accounts 01.04.26-31.03.27", "Plan v0.4 2026-2031", "Budget Report Appendix X 2026/27", "Waste Plan 3 x 240 litre bins", "Library Author Talks Programme", "Budget Report by the Chief Executive"])
      expect(name(title, "https://www.exampleton.gov.uk/f.pdf")).toBe(title);
    expect(name("1", "https://www.exampleton.gov.uk/media/Budget%20Report%2006-05-2026%2010.00.pdf")).toBe("Budget Report 06-05-2026 10.00");
    expect(name("Best Value Exampleton Council Prepared by Audit Scotland March 2026", "https://www.exampleton.gov.uk/f.pdf")).toBe("Best Value Exampleton Council Prepared by Audit Scotland March 2026");
  });

  it("keeps what a document gives where nothing better is known, and what comes with no address", () => {
    expect(name("EXAMPLETON BOROUGH COUNCIL DECISION NO. 1820", `${meetings}/D459056801771181.pdf`)).toBe("EXAMPLETON BOROUGH COUNCIL DECISION NO. 1820");
    expect(sourceName({ title: "Corporate Plan", url: null })).toBe("Corporate Plan");
    expect(name("Corporate Plan", "not an address")).toBe("Corporate Plan");
    expect(name("Introduction 1.", `${meetings}/%E0%A4%A.pdf`)).toBe("A document on democracy.exampleton.gov.uk");
  });
});

describe("siteOf", () => {
  it("says whose site it is", () => {
    expect(siteOf("https://www.exampleton.gov.uk/a/b.pdf")).toBe("exampleton.gov.uk");
    expect(siteOf(null)).toBeNull();
    expect(siteOf("not an address")).toBeNull();
  });
});
