import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "../../src/db/schema";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import { callsHeOrShe, declarationsWithoutGuesses, natureWithoutGuesses, summaryWithoutGuesses, withGuessedPronouns, type PapersSay } from "./guessed-pronouns";
import { nights } from "./nights.fixture";

const HE = { he: true, she: false };
const SHE = { he: false, she: true };
/** A made-up summary: a line for each agenda item, with why it was decided. */
const summary = (overview: string, why: Record<number, string>, cy?: string): MeetingSummaryContent => ({
  overviewEn: overview,
  overviewCy: cy ?? overview,
  items: Object.entries(why).map(([id, text]) => ({
    agendaItemId: Number(id),
    headlineEn: "Mill Bridge",
    headlineCy: "Mill Bridge",
    decidedEn: "The repairs were approved.",
    decidedCy: "The repairs were approved.",
    whyEn: text,
    whyCy: cy ?? text,
    sources: [],
  })),
});

describe("callsHeOrShe", () => {
  it("looks at the overview and at every line", () => {
    expect(callsHeOrShe(summary("She thanked officers.", {}))).toBe(true);
    expect(callsHeOrShe(summary("Cabinet agreed.", { 1: "The bridge was unsafe.", 2: "He said it was unsafe." }))).toBe(true);
    expect(callsHeOrShe(summary("Cabinet agreed.", { 1: "The bridge was unsafe." }))).toBe(false);
  });
});

describe("summaryWithoutGuesses", () => {
  const whys = (s: MeetingSummaryContent) => s.items.map((i) => i.whyEn);

  it("goes by the papers of each item: what one says of an officer tells nothing of another's councillor", () => {
    const papers: PapersSay = new Map([[1, SHE]]);
    const s = summaryWithoutGuesses(summary("She thanked officers. He seconded it.", { 1: "She said the bridge was unsafe.", 2: "She said the road was unsafe." }), papers);
    expect(whys(s)).toEqual(["She said the bridge was unsafe.", "They said the road was unsafe."]);
    expect(s.overviewEn).toBe("She thanked officers. They seconded it.");
  });

  it("takes a paper of the whole meeting for each of its items", () => {
    expect(whys(summaryWithoutGuesses(summary("Cabinet agreed.", { 1: "He said the bridge was unsafe." }), new Map([[null, HE]])))).toEqual(["He said the bridge was unsafe."]);
  });

  it("changes the English copy that stands for a second language, and leaves a Welsh council's Welsh", () => {
    const english = summaryWithoutGuesses(summary("She thanked officers.", { 1: "He was thanked." }), new Map());
    expect([english.overviewCy, english.items[0].whyCy]).toEqual(["They thanked officers.", "They were thanked."]);
    const welsh = summaryWithoutGuesses(summary("She thanked officers.", { 1: "He was thanked." }, "Diolchodd i swyddogion."), new Map());
    expect([welsh.overviewEn, welsh.overviewCy, welsh.items[0].whyEn, welsh.items[0].whyCy]).toEqual(["They thanked officers.", "Diolchodd i swyddogion.", "They were thanked.", "Diolchodd i swyddogion."]);
  });

  it("gives a preview's proposal the same, and adds no proposal to a line that has none", () => {
    const [line] = summary("", { 1: "" }).items;
    const s = { ...summary("Cabinet will decide.", {}), items: [{ ...line, proposedEn: "She asks for £2m.", proposedCy: "She asks for £2m." }, { ...line, whyEn: "He asked." }] };
    const [first, second] = summaryWithoutGuesses(s, new Map()).items;
    expect([first.proposedEn, first.proposedCy]).toEqual(["They ask for £2m.", "They ask for £2m."]);
    expect("proposedEn" in second).toBe(false);
  });
});

describe("natureWithoutGuesses", () => {
  const items = [{ id: 1, title: "Declarations of Interest" }, { id: 2, title: "Mill Bridge" }];
  it("goes by the minute of the declarations item, which it was written from", () => {
    const say = (papers: PapersSay) => natureWithoutGuesses("She is a trustee of the Mill Society.", null, items, papers);
    expect(say(new Map([[2, SHE]]))).toEqual({ en: "They are a trustee of the Mill Society.", cy: "" });
    expect(say(new Map([[1, SHE]]))).toEqual({ en: "She is a trustee of the Mill Society.", cy: "" });
  });
});

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("what is held", () => {
  const { db, clear } = nights("guessed_pronouns_test");
  const councilId = "oldham";
  /** An agenda item with the number of its meeting, or with one of its own. */
  const item = (meetingId: number, minutes: string | null, more: { id?: number; title?: string; report?: string; decision?: string } = {}) => {
    const id = more.id ?? meetingId;
    return Promise.all([
      db().insert(schema.agendaItems).values({ councilId, id, meetingId, seq: id, title: more.title ?? "Mill Bridge", minutes }),
      more.report && db().insert(schema.documents).values({ councilId, id, meetingId, agendaItemId: id, title: "Report", url: "https://example.org/report.pdf", text: more.report }),
      more.decision && db().insert(schema.decisions).values({ councilId, meetingId, agendaItemId: id, text: more.decision }),
    ]);
  };
  const declared = (meetingId: number, natureEn: string, natureCy: string | null = null) =>
    db().insert(schema.declarations).values({ councilId, meetingId, nameAsRecorded: "Alex Example", kind: "personal", natureEn, natureCy, source: "minutes-ai" });

  beforeEach(async () => {
    await clear();
    await db().delete(schema.declarations);
  });

  it("finds a summary that says he or she where the item's papers don't say it", async () => {
    await item(1, "Councillor Alex Example presented the report.");
    await item(2, "Councillor Alex Example presented her report.");
    await item(3, "Councillor Alex Example presented the report.", { report: "The ward councillor says he supports the repairs." });
    await item(4, "His Majesty's Inspectorate had reported on the bridge.");
    await item(5, "Councillor Alex Example presented the report.", { report: "The ward councillor says she supports the repairs." });
    await item(6, null, { decision: "That the Leader be asked to write to her." });
    await item(7, "Councillor Alex Example presented the report.");
    await item(7, "Councillor Sam Sample said she was content.", { id: 70, title: "Mill Road" });
    const held = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ meetingId: id, content: summary("Cabinet agreed.", { [id]: "She took the chair and was thanked." }) }));
    expect(await withGuessedPronouns(db(), councilId, held)).toEqual(new Set([1, 3, 4, 7]));
    expect(await withGuessedPronouns(db(), "essex", [])).toEqual(new Set());
  });

  it("finds one in a declaration of interest, and leaves a summary that says neither", async () => {
    await item(1, "Councillor Alex Example declared an interest as a member of the Mill Society.", { title: "Declarations of Interest" });
    await item(2, "Councillor Alex Example presented the report.");
    await declared(1, "He is a member of the Mill Society.");
    const held = [1, 2].map((id) => ({ meetingId: id, content: summary("Cabinet agreed.", { [id]: "The bridge was unsafe." }) }));
    expect(await withGuessedPronouns(db(), councilId, held)).toEqual(new Set([1]));
  });

  it("gives the declarations whose words change, with what they said", async () => {
    await item(1, "Councillor Alex Example declared an interest as a member of the Mill Society.", { title: "Declarations of Interest" });
    await item(2, "Councillor Alex Example declared an interest, as he is a member of the Mill Society.", { title: "Declarations of Interest" });
    await declared(1, "He is a member of the Mill Society.");
    await declared(1, "Member of the Mill Society.");
    await declared(2, "He is a member of the Mill Society.", "He is a member of the Mill Society.");
    expect(await declarationsWithoutGuesses(db(), councilId, null)).toEqual([
      { id: expect.any(Number), meeting: 1, was: "He is a member of the Mill Society.", en: "They are a member of the Mill Society.", cy: null },
    ]);
  });
});
