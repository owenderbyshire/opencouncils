import { describe, expect, it } from "vitest";
import { councilConfig } from "../../data/curated/councils";
import { splitSentences, summaryMismatches, type MeetingSummaryContent } from "../../src/lib/summary";
import { buildContent, failedBefore, inputHashes, meetingText, recentWindow, RECENT_ONLY, skipFailed, toNumber, roomLeftPence, summaryBudgetPence, spendingNote, SPENT_BEFORE_LEDGER_PENCE, withOurNumbers } from "./summaries";
import { openingFor } from "../lib/openings";

const papers = `Meeting: Planning Committee, Cardiff Council, 2026-10-07

Item 4: 4 Applications
Minute:
RESOLVED - that applications 25/01234/FUL, 25/01300/FUL and 25/01455/HSE be approved subject to conditions.
Item 7: 7 Work Programme
Minute:
RESOLVED - that the work programme for 2026/27 be agreed.`;

/** A reply like the one behind Cardiff's English summary that read only "It also agreed its work programme for 2026/27." */
const reply = {
  overview_en: "The Planning Committee approved three planning applications, subject to conditions. It also agreed its work programme for 2026/27.",
  overview_cy: "Cymeradwyodd y Pwyllgor Cynllunio dair cais cynllunio, yn amodol ar amodau. Cytunodd hefyd ar ei raglen waith ar gyfer 2026/27.",
  items: [
    {
      item: 4,
      headline_en: "Three applications approved",
      headline_cy: "Tri chais wedi'u cymeradwyo",
      decided_en: "The Planning Committee approved applications 25/01234/FUL, 25/01300/FUL and 25/01455/HSE, subject to conditions.",
      decided_cy: "Cymeradwyodd y Pwyllgor Cynllunio geisiadau 25/01234/FUL, 25/01300/FUL a 25/01455/HSE, yn amodol ar amodau.",
      proposed_en: "",
      proposed_cy: "",
      why_en: "The minute gives no reasons.",
      why_cy: "Nid yw'r cofnod yn rhoi rhesymau.",
      sources: [],
    },
    {
      item: 7,
      headline_en: "Work programme agreed",
      headline_cy: "Cytuno ar y rhaglen waith",
      decided_en: "The Planning Committee agreed its work programme for 2026/27.",
      decided_cy: "Cytunodd y Pwyllgor Cynllunio ar ei raglen waith ar gyfer 2026/27.",
      proposed_en: "",
      proposed_cy: "",
      why_en: "",
      why_cy: "",
      sources: [],
    },
  ],
  declarations: [],
};

const items = new Map([
  [4, { id: 104, minutes: "RESOLVED - approved" }],
  [7, { id: 107, minutes: "RESOLVED - agreed" }],
]);

describe("summary content", () => {
  it("keeps every English sentence the Welsh has, and the reverse", () => {
    const c = buildContent(reply, papers, items, new Set(), true);
    expect(summaryMismatches(c)).toEqual([]);
    expect(splitSentences(c.overviewEn)).toHaveLength(2);
    expect(c.overviewEn.startsWith("The Planning Committee approved three planning applications")).toBe(true);
    expect(c.items.map((i) => i.decidedEn)).toEqual([reply.items[0].decided_en, reply.items[1].decided_en]);
  });
  it("corrects known Welsh slips", () => {
    const c = buildContent(reply, papers, items, new Set(), true);
    expect(c.overviewCy).toContain("dri chais cynllunio");
    const slip = buildContent({ ...reply, overview_cy: "Cymeradwyodd tair cais. Cytunodd ar raglen 2026/27." }, papers, items, new Set(), true);
    expect(slip.overviewCy).toBe("Cymeradwyodd tri chais. Cytunodd ar raglen 2026/27.");
  });
  it("reports a summary whose English has lost a sentence", () => {
    const stored: MeetingSummaryContent = {
      overviewEn: "It also agreed its work programme for 2026/27.",
      overviewCy: "Cymeradwyodd y Pwyllgor Cynllunio dri chais. Cytunodd hefyd ar ei raglen waith ar gyfer 2026/27.",
      items: [
        { agendaItemId: 104, headlineEn: "", headlineCy: "Tri chais", decidedEn: "", decidedCy: "Cymeradwyodd dri chais.", whyEn: "", whyCy: "", sources: [] },
      ],
    };
    expect(summaryMismatches(stored).map((m) => m.field)).toEqual(["overview", "headline:104", "decided:104"]);
  });
});

describe("our count of the items and the council's", () => {
  // Our item 3 is the council's item 2, because the heading before it has no number.
  const agenda = [
    { id: 201, seq: 1, number: "1", title: "Apologies", minutes: "None were received.", agendaText: null },
    { id: 202, seq: 2, number: null, title: "Leader", minutes: null, agendaText: null },
    {
      id: 203,
      seq: 3,
      number: "2.",
      title: "Corporate Plan Performance, Quarter 2",
      minutes: "RESOLVED - that the performance measures in the Corporate Plan at the end of the second quarter be noted, with the actions for those behind target.",
      agendaText: null,
    },
    { id: 204, seq: 4, number: "3", title: "Winter Maintenance", minutes: "RESOLVED - that the gritting routes be approved.", agendaText: null },
  ];
  const meta = { committee: "Executive Board", council: "Blackburn with Darwen Council", date: "2026-12-10" };
  const line = (item: number, headline: string, decided: string) => ({
    ...reply.items[0]!,
    item,
    headline_en: headline,
    headline_cy: headline,
    decided_en: decided,
    decided_cy: decided,
    why_en: "",
    why_cy: "",
  });
  const plan = line(2, "Corporate Plan performance, second quarter", "The Executive Board noted the performance measures in the Corporate Plan at the end of the second quarter, and the actions for those behind target.");
  const declared = (item: number) => ({ name: "A Member", item, kind: "personal" as const, nature_en: "", nature_cy: "" });

  it("keeps the text a summary's fingerprint comes from: a word changed here would have every meeting read again summarised again", () => {
    expect(meetingText(meta, agenda.slice(0, 3), [])).toBe(`Meeting: Executive Board, Blackburn with Darwen Council, 2026-12-10


Item 1: 1 Apologies
Minute:
None were received.

Item 2: Leader
Minute: none published

Item 3: 2. Corporate Plan Performance, Quarter 2
Minute:
RESOLVED - that the performance measures in the Corporate Plan at the end of the second quarter be noted, with the actions for those behind target.`);
  });
  it("knows papers it has read under the name a council had before", () => {
    const met = { committee: "Cabinet", date: "2026-12-10" };
    const marks = (id: string, nameEn: string) => inputHashes({ id, nameEn }, met, agenda, []);
    // The names they had, letter for letter: the first is as the register had it, with two spaces.
    const names = {
      "north-somerset": "North Somerset  Council",
      "milton-keynes": "Milton Keynes Council",
      "southend-on-sea": "Southend-on-Sea Borough Council",
      gwynedd: "Gwynedd Council",
      "kings-lynn-and-west-norfolk": "Borough Council of Kings Lynn and West Norfolk",
    };
    for (const [id, old] of Object.entries(names)) {
      const [now, before] = marks(id, councilConfig(id)!.nameEn);
      expect([id, before]).toEqual([id, marks("testshire", old)[0]]);
      expect([id, now]).not.toEqual([id, before]);
    }
    expect(marks("testshire", "Testshire Council")).toHaveLength(1);
  });
  it("tells the model that we hold no minute, never that none is published: we can't know", () => {
    const copy = meetingText(meta, agenda, [], true);
    expect(copy).toContain("Item 2: Leader\nMinute: none held");
    expect(copy).not.toMatch(/none published/);
  });
  it("tells the model where no one met, and leaves the fingerprint as it was", () => {
    const alone = { ...meta, committee: "Cabinet Member Decisions" };
    expect(meetingText(alone, agenda, [], true)).toContain("This entry is not a meeting.");
    expect(meetingText(alone, agenda, [])).not.toContain("not a meeting");
    expect(meetingText(meta, agenda, [], true)).not.toContain("not a meeting");
  });
  it("tells the model the council's number in words, and only where it isn't ours", () => {
    expect(meetingText(meta, agenda, [], true).split("\n").filter((l) => l.startsWith("Item "))).toEqual([
      "Item 1: Apologies",
      "Item 2: Leader",
      "Item 3: Corporate Plan Performance, Quarter 2 (number 2 in the council's papers)",
      "Item 4: Winter Maintenance (number 3 in the council's papers)",
    ]);
  });
  it("puts a reply that used the council's numbers under the right items, decisions and all", () => {
    const { data, moved } = withOurNumbers({ ...reply, items: [plan] }, toNumber(agenda, []));
    expect(moved).toBe(1);
    const c = buildContent(data, meetingText(meta, agenda, []), new Map(agenda.map((i) => [i.seq, i])), new Set(), true);
    expect(c.items.map((i) => [i.agendaItemId, i.decidedEn])).toEqual([[203, plan.decided_en]]);
  });
  it("gives a declaration no item where such a reply leaves two possible", () => {
    const items = (data: { declarations: { item: number }[] }) => data.declarations.map((d) => d.item);
    // Item 4 is on our count alone, so there is nothing to mistake it for.
    const declarations = [declared(2), declared(4), declared(0)];
    expect(items(withOurNumbers({ ...reply, items: [plan], declarations }, toNumber(agenda, [])).data)).toEqual([0, 4, 0]);
    expect(items(withOurNumbers({ ...reply, items: [{ ...plan, item: 3 }], declarations }, toNumber(agenda, [])).data)).toEqual([2, 4, 0]);
  });
  it("knows an item by its report until it has a minute", () => {
    const unminuted = agenda.map((i) => ({ ...i, minutes: null }));
    const docs = [
      { id: 1, agendaItemId: 203, title: "Appendix", text: null },
      { id: 2, agendaItemId: 203, title: "Report", text: agenda[2]!.minutes },
    ];
    expect(toNumber(unminuted, docs).map((i) => i.text)).toEqual([null, null, agenda[2]!.minutes, null]);
    expect(withOurNumbers({ ...reply, items: [plan] }, toNumber(unminuted, docs)).data.items.map((i) => i.item)).toEqual([3]);
  });
  it("leaves a reply alone where the two counts agree", () => {
    const same = [{ id: 104, seq: 4, number: "4", title: "Applications", text: "RESOLVED" }, { id: 107, seq: 7, number: "7", title: "Work Programme", text: "RESOLVED" }];
    expect(withOurNumbers(reply, same)).toEqual({ data: reply, moved: 0 });
  });
});

describe("failedBefore", () => {
  it("skips a meeting only while its input is the one it failed on", () => {
    const failed = { "4189": "abc" };
    expect(failedBefore(failed, 4189, "abc")).toBe(true);
    expect(failedBefore(failed, 4189, "changed")).toBe(false);
    expect(failedBefore(failed, 4298, "abc")).toBe(false);
  });
  it("is skipped by every run, a repair included, unless it asks for that meeting or for retries", () => {
    const failed = { "4189": "abc" };
    expect(skipFailed(failed, 4189, "abc", { retryFailed: false })).toBe(true);
    expect(skipFailed(failed, 4189, "changed", { retryFailed: false })).toBe(false);
    expect(skipFailed(failed, 4189, "abc", { only: 4189, retryFailed: false })).toBe(false);
    expect(skipFailed(failed, 4189, "abc", { retryFailed: true })).toBe(false);
  });
});

describe("an overview whose opening the check removes", () => {
  // As behind Cardiff's "It granted one driver's application…": the English opening names
  // something the papers don't, so it goes; the Welsh opening has no figure and stays.
  const opening = openingFor("Planning Committee", "Pwyllgor Cynllunio", "2026-10-07");
  const unsupported = {
    ...reply,
    overview_en: "Councillor Jane Doe chaired the Planning Committee. It approved three planning applications, subject to conditions. It also agreed its work programme for 2026/27.",
    overview_cy: "Cadeiriwyd y Pwyllgor Cynllunio gan gynghorydd. Cymeradwyodd dri chais cynllunio, yn amodol ar amodau. Cytunodd hefyd ar ei raglen waith ar gyfer 2026/27.",
  };
  it("starts both languages with a plain opening and keeps them in step", () => {
    const c = buildContent(unsupported, papers, items, new Set(), true, () => {}, () => {}, opening);
    expect(c.overviewEn).toBe("The Planning Committee met in October 2026. It approved three planning applications, subject to conditions. It also agreed its work programme for 2026/27.");
    expect(c.overviewCy).toBe("Cyfarfu'r Pwyllgor Cynllunio ym mis Hydref 2026. Cymeradwyodd dri chais cynllunio, yn amodol ar amodau. Cytunodd hefyd ar ei raglen waith ar gyfer 2026/27.");
    expect(summaryMismatches(c).filter((m) => m.field === "overview")).toEqual([]);
  });
  it("leaves an overview whose opening was kept as it was written", () => {
    const c = buildContent(reply, papers, items, new Set(), true, () => {}, () => {}, opening);
    expect(c.overviewEn.startsWith("The Planning Committee approved three planning applications")).toBe(true);
  });
});

describe("the summaries' cap", () => {
  it("is £60 a month for OpenCouncils (Owen, 13 November 2026)", () => {
    expect(summaryBudgetPence("2026-11")).toBe(6000);
    expect(summaryBudgetPence("2026-12")).toBe(6000);
    expect(summaryBudgetPence("2027-01")).toBe(6000);
  });
  it("counts real spending: the ledger and what came before it, or the summaries held if that is more", () => {
    // £40 before the ledger, £3 on it, £30 recorded on summaries held: £12 left, less the reserve.
    expect(roomLeftPence(5500, 300, 4000, 3000, 0)).toBe(1200);
    expect(roomLeftPence(5500, 300, 4000, 3000)).toBe(1176);
    // The summaries held never count for less than they record.
    expect(roomLeftPence(3000, 500, 0, 800, 0)).toBe(2200);
    expect(roomLeftPence(3000, 2995, 0, 0)).toBeLessThan(0);
  });
  it("counts November 2026's spending from before the ledger, and nothing for later months", () => {
    expect(SPENT_BEFORE_LEDGER_PENCE["2026-11"]).toBeUndefined();
    expect(SPENT_BEFORE_LEDGER_PENCE["2026-12"]).toBeUndefined();
  });
  it("says in the log how spending stands", () => {
    expect(spendingNote("2026-11", { ledger: 250, before: 4470, held: 2900 })).toBe(
      "2026-11: cap £60.00, about £12.80 left (£44.70 spent before the ledger, £2.50 on it; the summaries held record £29.00)",
    );
    expect(spendingNote("2026-12", { ledger: 6100, before: 0, held: 2900 })).toContain("about £0.00 left");
  });
});

describe("the recent-only window", () => {
  it("covers the last 120 days until 1 December 2026, then lapses", () => {
    expect(RECENT_ONLY).toEqual({ days: 120, until: "2026-12-01" });
    expect(recentWindow("2026-11-09")?.days).toBe(120);
    expect(recentWindow("2026-11-30")?.days).toBe(120);
    expect(recentWindow("2026-12-01")).toBeNull();
    expect(recentWindow("2027-01-15")).toBeNull();
  });
  it("is off without a setting", () => {
    expect(recentWindow("2026-11-09", null)).toBeNull();
  });
});

describe("English-only summaries", () => {
  it("drops every Welsh field from the schema and the prompt", async () => {
    const { SCHEMA_EN, SYSTEM_EN } = await import("./summaries");
    expect(JSON.stringify(SCHEMA_EN)).not.toMatch(/_cy/);
    expect(SYSTEM_EN).not.toMatch(/Welsh/);
    expect(SYSTEM_EN).toMatch(/Begin with the substance/);
  });
  it("fills the Welsh fields with the English", async () => {
    const { withEnglishAsWelsh } = await import("./summaries");
    expect(withEnglishAsWelsh({ overview_en: "A", items: [{ item: 1, why_en: "B" }] })).toEqual({
      overview_en: "A",
      overview_cy: "A",
      items: [{ item: 1, why_en: "B", why_cy: "B" }],
    });
  });
});
