import { describe, expect, it } from "vitest";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import { firstSentence, mendSummary, type MeetingForSummary } from "./mend-summary";
import { openingFor } from "./openings";

type Line = MeetingSummaryContent["items"][number];

const line = (agendaItemId: number, headline: string, decided = "", why = "", proposed?: string): Line => ({
  agendaItemId,
  headlineEn: headline,
  headlineCy: headline,
  decidedEn: decided,
  decidedCy: decided,
  whyEn: why,
  whyCy: why,
  ...(proposed === undefined ? {} : { proposedEn: proposed, proposedCy: proposed }),
  sources: [],
});
const summary = (overview: string, items: Line[], mode: "minutes" | "preview" = "minutes"): MeetingSummaryContent => ({ mode, overviewEn: overview, overviewCy: overview, items });

const opened = openingFor("Cabinet", null, "2026-11-10").en;
const AGENDA = [
  { id: 1, title: "Apologies", minutes: "None were received." },
  { id: 2, title: "Leisure Centre Contract", minutes: "RESOLVED that the contract be awarded." },
  { id: 3, title: "Winter Gritting Plan", minutes: "RESOLVED that the plan be approved." },
  { id: 4, title: "Library Opening Hours", minutes: "The report was noted." },
];
const meeting = (items: MeetingForSummary["items"] = AGENDA): MeetingForSummary => ({ items, opening: { en: opened, cy: opened } });
/** As where the council publishes its minutes as a document, and its system holds the routine items alone. */
const ROUTINE_ONLY = AGENDA.map((i) => (i.id === 1 ? i : { ...i, minutes: null }));

const CONTRACT = line(2, "Contract for the leisure centre", "Cabinet awarded a ten-year contract to run Sampleton leisure centre.", "The present contract ends in March.");
const GRITTING = line(3, "Winter gritting plan", "Cabinet approved the winter gritting plan for 2026/27.");
const LIBRARIES = line(4, "Library opening hours", "Cabinet noted a report on library opening hours.");
const LINES = [CONTRACT, GRITTING, LIBRARIES];

/** Mended, and mended again: the second time never changes a word. */
function mended(s: MeetingSummaryContent, m: MeetingForSummary = meeting()): MeetingSummaryContent {
  const once = mendSummary(s, m);
  expect(mendSummary(once, m)).toEqual(once);
  return once;
}
const overview = (text: string, items = LINES, m = meeting()) => mended(summary(text, items), m).overviewEn;

describe("a summary with nothing wrong", () => {
  it("is left as it was written", () => {
    const fine = summary("Cabinet awarded the leisure centre contract. It also approved the winter gritting plan.", LINES);
    expect(mended(fine)).toEqual(fine);
  });
});

describe("a meeting whose business we hold no minutes for", () => {
  const proposed = line(2, "Contract for the leisure centre", "No decision was recorded.", "The present contract ends in March.", "The report recommends a ten-year contract.");
  it("says what was proposed, never what was decided", () => {
    const out = mended(summary("Cabinet considered a contract for the leisure centre.", [line(1, "Apologies", "None were received."), proposed]), meeting(ROUTINE_ONLY));
    expect(out.mode).toBe("preview");
    expect(out.items).toEqual([{ ...proposed, decidedEn: "", decidedCy: "" }]);
  });
  it("drops a line that has only its name left: the agenda below has that", () => {
    expect(mended(summary("Cabinet considered a contract.", [proposed, line(3, "Winter gritting plan", "The minutes record no decision.")]), meeting(ROUTINE_ONLY)).items.map((i) => i.agendaItemId)).toEqual([2]);
  });
  it("names its items where nothing else is left to say", () => {
    expect(overview("", [proposed], meeting(ROUTINE_ONLY))).toBe(`${opened} On the agenda: Contract for the leisure centre; Winter Gritting Plan; Library Opening Hours.`);
  });
  it("is told from one whose minutes we hold for some items: only the others lose what they say was decided", () => {
    const items = AGENDA.map((i) => (i.id === 3 ? { ...i, minutes: "RESOLVED that XXXX be approved." } : i));
    const out = mended(summary("Cabinet awarded the leisure centre contract.", [CONTRACT, { ...GRITTING, whyEn: "The plan covers 400 km of road.", whyCy: "The plan covers 400 km of road." }]), meeting(items));
    expect(out.mode).toBe("minutes");
    expect(out.items.map((i) => i.decidedEn)).toEqual([CONTRACT.decidedEn, ""]);
  });
  it("leaves a preview a preview", () => {
    const preview = summary("Cabinet will consider a contract for the leisure centre.", [{ ...proposed, decidedEn: "", decidedCy: "" }], "preview");
    expect(mended(preview, meeting(AGENDA.map((i) => ({ ...i, minutes: null }))))).toEqual(preview);
  });
});

describe("a line that says only that there was no decision", () => {
  it("is left empty, so that the page can say which it is, or give the council's own decision", () => {
    const none = { ...LIBRARIES, decidedEn: "No decision was recorded.", decidedCy: "No decision was recorded.", whyEn: "The library opens on four days a week.", whyCy: "The library opens on four days a week." };
    expect(mended(summary("Cabinet awarded the leisure centre contract.", [CONTRACT, none])).items[1]).toMatchObject({ decidedEn: "", decidedCy: "", whyEn: none.whyEn });
  });
  it("keeps what follows it", () => {
    const asked = { ...LIBRARIES, decidedEn: "No decision was recorded. Members asked for a report in March.", decidedCy: "No decision was recorded. Members asked for a report in March." };
    expect(mended(summary("Cabinet awarded the leisure centre contract.", [CONTRACT, asked])).items[1].decidedEn).toBe(asked.decidedEn);
  });
});

describe("what the model says about its papers", () => {
  it("goes: we know only what we hold, never what a council has published", () => {
    for (const s of [
      "No minutes have been published for the other items.",
      "The minutes have not yet been published.",
      "The report on libraries was not available for this summary.",
      "No report was provided for this item.",
      "The minute was cut short in the text provided, so it is left out here.",
      "The minutes supplied stop partway through item 18, so later items are not summarised.",
      "The report's recommendations are not included in the papers provided.",
    ])
      expect(overview(`Cabinet awarded the leisure centre contract. ${s}`), s).toBe("Cabinet awarded the leisure centre contract.");
  });
  it("leaves the part of a sentence that says something", () => {
    const [why] = mended(summary("Cabinet awarded the contract.", [{ ...CONTRACT, whyEn: "The present contract ends in March, but the report was not provided.", whyCy: "The present contract ends in March, but the report was not provided." }])).items;
    expect(why).toMatchObject({ whyEn: "The present contract ends in March.", whyCy: "The present contract ends in March." });
  });
  it("stays where it tells a reader where to look, or why they can't", () => {
    for (const s of ["The full list of routes is in an appendix that was not provided.", "The report was exempt, so its reasons were not published.", "Cabinet noted that no bids had been received.", "The report provided figures for each route."])
      expect(overview(`Cabinet awarded the leisure centre contract. ${s}`), s).toBe(`Cabinet awarded the leisure centre contract. ${s}`);
  });
  it("speaks of the papers we hold, not of those the model was given", () => {
    const appendix = { ...CONTRACT, decidedEn: "Each decision is in an appendix that is not in the papers provided.", decidedCy: "Mae pob penderfyniad mewn atodiad nad yw yn y papurau a ddarparwyd." };
    const [decided] = mended(summary("Cabinet awarded the leisure centre contract.", [appendix])).items;
    expect(decided).toMatchObject({ decidedEn: "Each decision is in an appendix that is not in the papers we hold.", decidedCy: "Mae pob penderfyniad mewn atodiad nad yw yn y papurau sydd gennym." });
    expect(overview("Cabinet awarded the leisure centre contract. The minutes provided record no vote.")).toBe("Cabinet awarded the leisure centre contract. The minutes we hold record no vote.");
  });
});

describe("an overview that lost its first sentence", () => {
  it("gets the first decision that the rest of it doesn't mention", () => {
    const whole = `${opened} Cabinet awarded a ten-year contract to run Sampleton leisure centre. It also approved the winter gritting plan.`;
    expect(overview("It also approved the winter gritting plan.")).toBe(whole);
    expect(overview(`${opened} It also approved the winter gritting plan.`)).toBe(whole);
  });
  it("names the item where a decision doesn't say what it is about", () => {
    const vague = line(2, "Contract for the leisure centre", "Cabinet agreed to award it for ten years from April.");
    expect(overview("It also approved the winter gritting plan.", [vague, GRITTING])).toBe(
      `${opened} Contract for the leisure centre: Cabinet agreed to award it for ten years from April. It also approved the winter gritting plan.`,
    );
  });
  it("names the meeting's items where what is left leans on something that has gone", () => {
    const named = `${opened} On the agenda: Contract for the leisure centre; Winter gritting plan; Library opening hours.`;
    for (const s of ["Both reports were noted.", "The choice followed a staff poll.", "Members voted to refuse it by nine votes to two."]) expect(overview(`${opened} ${s}`), s).toBe(`${named} ${s}`);
  });
  it("names four of them at most, and never says how many there were", () => {
    const many = [CONTRACT, GRITTING, LIBRARIES, line(5, "Fleet"), line(6, "Allotments"), line(7, "Market stalls")];
    const items = [...AGENDA, ...["Fleet", "Allotments", "Market Stalls"].map((title, i) => ({ id: 5 + i, title, minutes: "The report was noted at length." }))];
    const kept = many.map((l) => (l.decidedEn ? l : { ...l, decidedEn: "Cabinet noted the report." }));
    expect(overview(`${opened} Both reports were noted.`, kept, meeting(items))).toBe(`${opened} On the agenda: Contract for the leisure centre; Winter gritting plan; Library opening hours; Fleet; and others. Both reports were noted.`);
  });
  it("takes the one decision there was where that is what the rest is about", () => {
    const items = [AGENDA[0], { id: 2, title: "Name of the New School", minutes: "RESOLVED that the name be Sampleton Park." }];
    expect(overview(`${opened} The choice followed a staff poll.`, [line(2, "Name for the new school", "Cabinet chose Sampleton Park as the new school's name.")], meeting(items))).toBe(
      `${opened} Cabinet chose Sampleton Park as the new school's name. The choice followed a staff poll.`,
    );
  });
  it("loses its “also” where nothing came before it", () => {
    expect(overview("It also noted a report on library opening hours.", [LIBRARIES], meeting([AGENDA[0], AGENDA[3]]))).toBe(`${opened} It noted a report on library opening hours.`);
  });
  it("is given one where the check took it all", () => {
    expect(overview("")).toBe(`${opened} Cabinet awarded a ten-year contract to run Sampleton leisure centre.`);
  });
  it("finds the decision of an item that has two lines, one of them empty", () => {
    expect(overview(opened, [line(2, "Contract for the leisure centre"), CONTRACT])).toBe(`${opened} Cabinet awarded a ten-year contract to run Sampleton leisure centre.`);
  });
});

describe("a Welsh council's summary", () => {
  const welsh: MeetingSummaryContent = {
    mode: "minutes",
    overviewEn: "It also approved the winter gritting plan. No minutes have been published for the other items.",
    overviewCy: "Cymeradwyodd hefyd y cynllun graeanu dros y gaeaf. Nid oes cofnodion wedi'u cyhoeddi ar gyfer yr eitemau eraill.",
    items: [
      { ...CONTRACT, headlineCy: "Contract y ganolfan hamdden", decidedCy: "Dyfarnodd y Cabinet gontract deng mlynedd i redeg canolfan hamdden Sampleton." },
      { ...GRITTING, headlineCy: "Cynllun graeanu", decidedCy: "Cymeradwyodd y Cabinet y cynllun graeanu ar gyfer 2026/27." },
    ],
  };
  const both: MeetingForSummary = { items: AGENDA, opening: openingFor("Cabinet", "Cabinet", "2026-11-10") };
  it("is mended in both languages, sentence for sentence", () => {
    expect(mended(welsh, both)).toMatchObject({
      overviewEn: "The Cabinet met in November 2026. Cabinet awarded a ten-year contract to run Sampleton leisure centre. It also approved the winter gritting plan.",
      overviewCy: "Cyfarfu'r Cabinet ym mis Tachwedd 2026. Dyfarnodd y Cabinet gontract deng mlynedd i redeg canolfan hamdden Sampleton. Cymeradwyodd hefyd y cynllun graeanu dros y gaeaf.",
    });
  });
  it("is left alone where the two don't run side by side", () => {
    const uneven = { ...welsh, overviewCy: "Cymeradwyodd hefyd y cynllun graeanu dros y gaeaf." };
    expect(mended(uneven, both)).toEqual(uneven);
  });
});

describe("the first sentence", () => {
  it("doesn't end at a short form", () => {
    expect(firstSentence("Order 2026 No. 01 was confirmed. It takes effect in May.")).toBe("Order 2026 No. 01 was confirmed.");
    expect(firstSentence("Cabinet met at St. Sample's Hall. It agreed the plan.")).toBe("Cabinet met at St. Sample's Hall.");
    expect(firstSentence("The budget was agreed. It takes effect in April.")).toBe("The budget was agreed.");
    expect(firstSentence("")).toBe("");
  });
});
