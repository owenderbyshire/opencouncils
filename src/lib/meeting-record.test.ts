import { describe, expect, it, vi } from "vitest";
import { councilMessages } from "@/i18n/messages/council";
import { engageMessages } from "@/i18n/messages/engage";
import { adviceAfter, adviceBefore, AWAITED_DAYS, decidedGap, decidedOn, decidedSomething, declarationsPart, lineOutcome, papersUnread } from "./meeting-record";

// The messages modules import defineMessages from src/i18n/server, which reads the root route parameter.
vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const READS = { agendas: true, minutes: true };
const NO_MINUTES = { agendas: true, minutes: false };
const NOTHING = { agendas: false, minutes: false };

const item = (minutes: string | null = null, title = "Budget") => ({ id: 1, number: null, title, agendaText: null, minutes, decision: null, documents: [] });
const summary = (mode: "minutes" | "preview" = "minutes") => ({ mode, overviewEn: "", overviewCy: "", items: [] });
const declaration = { councillorId: null, name: "A. Person", kind: "personal", natureEn: null, natureCy: null, agendaItemId: null, item: null };

describe("a meeting we hold no papers for", () => {
  it("is one whose council's papers we can't read, whatever its date", () => {
    expect(papersUnread({ items: [], summary: null }, NOTHING)).toBe(true);
    expect(papersUnread({ items: [], summary: null }, NO_MINUTES)).toBe(false);
    expect(papersUnread({ items: [item()], summary: null }, NOTHING)).toBe(false);
  });
});

describe("what was decided", () => {
  it("lists the items with a decision, and not what the meeting settles about itself", () => {
    const items = [
      { title: "Election of Chair", decision: "RESOLVED that Councillor Sample be elected Chair." },
      { title: "Minutes", decision: "RESOLVED that the minutes be approved." },
      { title: "Budget 2027/28", decision: "RESOLVED that the budget be approved." },
      { title: "Sample Road", decision: null },
      { title: "Work Programme", decision: "RESOLVED that the work programme be noted." },
      { title: "Exempt Business", decision: "RESOLVED that the public be excluded from the meeting." },
    ];
    expect(items.filter(decidedOn).map((i) => i.title)).toEqual(["Budget 2027/28"]);
  });
});

describe("a line of a summary that gives no decision", () => {
  const budget = { title: "Budget 2027/28", decision: null as string | null, minutes: null as string | null };
  it("says that none was found only where we hold the item's minute", () => {
    expect(lineOutcome("", { ...budget, minutes: "The Leader introduced the report. Members discussed it." })).toBe("notFound");
    expect(lineOutcome("", budget)).toBe("noMinute");
    expect(lineOutcome("", undefined)).toBe("noMinute");
    // The council's form, with nothing filled in.
    expect(lineOutcome("", { ...budget, minutes: "RESOLVED that XXXX be approved." })).toBe("noMinute");
  });
  it("gives the council's own decision where we hold that", () => {
    expect(lineOutcome("", { ...budget, decision: "RESOLVED that the budget be approved." })).toBe("recorded");
    expect(lineOutcome("", { title: "Work Programme", decision: "RESOLVED that it be noted.", minutes: "RESOLVED that it be noted." })).toBe("recorded");
    expect(lineOutcome("", { title: "Minutes", decision: "RESOLVED that the minutes be approved.", minutes: "RESOLVED that the minutes be approved." })).toBe("notFound");
  });
  it("keeps the summary's own words where it has them", () => {
    expect(lineOutcome("Cabinet approved the budget.", budget)).toBe("written");
  });
});

describe("whether a meeting decided something", () => {
  it("goes by what its summary says was decided, and by the council's own decisions", () => {
    expect(decidedSomething(["", "Cabinet approved the budget."], [])).toBe(true);
    expect(decidedSomething(["", null], ["Budget 2027/28"])).toBe(true);
  });
  it("isn't so for a meeting that agreed its last minutes and went into private", () => {
    expect(decidedSomething([], ["Minutes", "Exclusion of the press and public"])).toBe(false);
    expect(decidedSomething(["No decision was recorded.", "The minute does not record a decision."], [])).toBe(false);
    expect(decidedSomething([], [])).toBe(false);
  });
});

describe("why a meeting has no summary", () => {
  it("says so when we hold the minutes and none was written", () => {
    expect(decidedGap({ items: [item(), item("The report was noted.")], status: "minuted", daysAgo: 30 }, READS)).toBe("unsummarised");
  });
  it("says that we can't read a council's minutes, not that they are on their way", () => {
    for (const status of ["awaiting", "minuted", "decided", "none", "upcoming"] as const) {
      expect(decidedGap({ items: [item()], status, daysAgo: 30 }, NO_MINUTES)).toBe("unread");
      expect(decidedGap({ items: [], status, daysAgo: 30 }, NOTHING)).toBe("unread");
    }
  });
  it("doesn't take the minutes of a meeting's routine items for the minutes of its business", () => {
    const routine = [item("None were received.", "Apologies"), item()];
    expect(decidedGap({ items: routine, status: "minuted", daysAgo: 30 }, READS)).toBe("asDocument");
    expect(decidedGap({ items: [item("RESOLVED that XXXX be approved.")], status: "awaiting", daysAgo: 30 }, READS)).toBe("awaited");
  });
  it("tells minutes published as a document from minutes still to come", () => {
    expect(decidedGap({ items: [item()], status: "minuted", daysAgo: 30 }, READS)).toBe("asDocument");
    expect(decidedGap({ items: [item()], status: "awaiting", daysAgo: 30 }, READS)).toBe("awaited");
    expect(decidedGap({ items: [item()], status: "decided", daysAgo: 5 }, READS)).toBe("awaited");
    expect(decidedGap({ items: [item()], status: "upcoming", daysAgo: -3 }, READS)).toBe("awaited");
  });
  it("promises nothing for a meeting held long ago, its decisions published or not", () => {
    expect(decidedGap({ items: [item()], status: "none", daysAgo: AWAITED_DAYS }, READS)).toBe("none");
    expect(decidedGap({ items: [item()], status: "decided", daysAgo: AWAITED_DAYS }, READS)).toBe("none");
  });
});

describe("a meeting of a council we no longer read", () => {
  it("promises no minutes to come, and says what we hold as before", () => {
    expect(decidedGap({ items: [item()], status: "awaiting", daysAgo: 5 }, READS, false)).toBe("none");
    expect(decidedGap({ items: [item()], status: "upcoming", daysAgo: -3 }, READS, false)).toBe("none");
    expect(decidedGap({ items: [item()], status: "minuted", daysAgo: 5 }, READS, false)).toBe("asDocument");
  });
});

describe("declarations of interest", () => {
  const minuted = [item("Councillor A. Person declared an interest.", "Declarations of interest")];
  it("shows those read from the minutes", () => {
    expect(declarationsPart({ items: minuted, summary: summary(), declarations: [declaration], hasDeclarationsMinute: true })).toBe("list");
  });
  it("says there were none only when the minutes were read and have an entry for them", () => {
    expect(declarationsPart({ items: minuted, summary: summary(), declarations: [], hasDeclarationsMinute: true })).toBe("none");
    expect(declarationsPart({ items: [item("Noted.")], summary: summary(), declarations: [], hasDeclarationsMinute: false })).toBe("noEntry");
    expect(declarationsPart({ items: minuted, summary: null, declarations: [], hasDeclarationsMinute: true })).toBe("unsummarised");
    expect(declarationsPart({ items: minuted, summary: summary("preview"), declarations: [], hasDeclarationsMinute: true })).toBe("unsummarised");
  });
  it("doesn't say that there were none where the business has no minutes", () => {
    expect(declarationsPart({ items: [...minuted, item()], summary: summary("preview"), declarations: [], hasDeclarationsMinute: true })).toBeNull();
  });
  it("is left out without the minutes", () => {
    expect(declarationsPart({ items: [item()], summary: null, declarations: [], hasDeclarationsMinute: false })).toBeNull();
    expect(declarationsPart({ items: [item()], summary: summary("preview"), declarations: [], hasDeclarationsMinute: false })).toBeNull();
  });
});

describe("advice", () => {
  const held = { kind: "other" as const, minutesPublished: false, daysAgo: 5, metSince: false };
  it("before a meeting is about the meeting", () => {
    expect(adviceBefore("planning")).toEqual(["watch", "speakPlanning", "tellCouncillor"]);
    expect(adviceBefore("council")).toEqual(["watch", "question", "tellCouncillor"]);
    expect(adviceBefore("cabinet")).toEqual(["watch", "tellCouncillor"]);
  });
  it("afterwards never tells anyone to act before the meeting", () => {
    expect(adviceAfter(held)).toEqual(["followUp"]);
  });
  it("offers call-in only while a Cabinet decision can still be called in", () => {
    expect(adviceAfter({ ...held, kind: "cabinet", daysAgo: 28 })).toEqual(["callIn", "followUp"]);
    expect(adviceAfter({ ...held, kind: "cabinet", daysAgo: 29 })).toEqual(["followUp"]);
    expect(adviceAfter({ ...held, kind: "scrutiny" })).toEqual(["followUp"]);
  });
  it("offers a correction to the minutes only until the committee meets again", () => {
    expect(adviceAfter({ ...held, minutesPublished: true })).toEqual(["minutes", "followUp"]);
    expect(adviceAfter({ ...held, minutesPublished: true, metSince: true })).toEqual(["followUp"]);
  });
});

describe("the wording", () => {
  const strings = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
  it("never says that a council hasn't published or recorded something: we only know what we hold", () => {
    const wrong = [...strings(councilMessages.en), ...strings(engageMessages.en)].filter((s) => /council (hasn't|has not) (yet )?(published|recorded)|no meetings are scheduled/i.test(s));
    expect(wrong).toEqual([]);
  });
  it("links the council's own page wherever we can't show its papers", () => {
    const { gaps, unread, agendaNone } = councilMessages.en.meeting;
    for (const s of [gaps.unread, gaps.asDocument, gaps.none, unread, agendaNone, councilMessages.en.unread.minutes, councilMessages.en.unread.agendas]) expect(s).toMatch(/\]\(official\)/);
  });
});
