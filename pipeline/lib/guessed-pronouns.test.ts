import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "../../src/db/schema";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import { callsHeOrShe, withGuessedPronouns } from "./guessed-pronouns";
import { nights } from "./nights.fixture";

describe("callsHeOrShe", () => {
  it("knows the words for a man or a woman, and a name that only looks like one", () => {
    for (const text of ["She said the bridge would open in May.", "Members thanked him.", "The Leader set out her priorities."]) expect(callsHeOrShe(text), text).toBe(true);
    for (const text of ["They said the bridge would open in May.", "His Majesty's Inspectorate reported in May.", "The report covers Herne and Hinxworth."]) expect(callsHeOrShe(text), text).toBe(false);
  });
});

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("withGuessedPronouns", () => {
  const { db, clear } = nights("guessed_pronouns_test");
  const councilId = "oldham";
  const summary = (why: string): MeetingSummaryContent => ({
    overviewEn: "Cabinet agreed to mend the bridge.",
    overviewCy: "",
    items: [{ agendaItemId: 1, headlineEn: "Mill Bridge", headlineCy: "", decidedEn: "The repairs were approved.", decidedCy: "", whyEn: why, whyCy: "", sources: [] }],
  });
  const papers = async (meetingId: number, minutes: string, report: string | null = null) => {
    await db().insert(schema.agendaItems).values({ councilId, id: meetingId, meetingId, seq: 1, title: "Mill Bridge", minutes });
    if (report) await db().insert(schema.documents).values({ councilId, id: meetingId, meetingId, title: "Report", url: "https://example.org/report.pdf", text: report });
  };

  beforeEach(async () => {
    await clear();
    await db().delete(schema.declarations);
  });

  it("finds a summary that says he or she where no paper of the meeting does", async () => {
    await papers(1, "Councillor Alex Example presented the report.");
    await papers(2, "Councillor Alex Example presented her report.");
    await papers(3, "Councillor Alex Example presented the report.", "The ward councillor says he supports the repairs.");
    await papers(4, "His Majesty's Inspectorate had reported on the bridge.");
    const held = [1, 2, 3, 4].map((meetingId) => ({ meetingId, content: summary("She said the bridge was unsafe.") }));
    expect(await withGuessedPronouns(db(), councilId, held)).toEqual(new Set([1, 4]));
  });

  it("finds one in a declaration of interest, and leaves a summary that says neither", async () => {
    await papers(1, "Councillor Alex Example declared an interest as a member of the Mill Society.");
    await papers(2, "Councillor Alex Example presented the report.");
    await db().insert(schema.declarations).values({ councilId, meetingId: 1, nameAsRecorded: "Alex Example", kind: "personal", natureEn: "He is a member of the Mill Society.", source: "minutes-ai" });
    const held = [1, 2].map((meetingId) => ({ meetingId, content: summary("The bridge was unsafe.") }));
    expect(await withGuessedPronouns(db(), councilId, held)).toEqual(new Set([1]));
    expect(await withGuessedPronouns(db(), "essex", held)).toEqual(new Set());
  });
});
