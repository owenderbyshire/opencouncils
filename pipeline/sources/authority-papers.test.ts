import { describe, expect, it } from "vitest";
import { actionColumn, hullMeeting, hullShelf, paperItems, teesValleyCommittees, teesValleyMeetings, teesValleyName } from "./authority-papers";

// Set out as the two sites and their minutes are, with made-up words and people.
const TV = "https://example.org/meetings/";
const HULL = "https://example.org/directory/1/meetings";

describe("Tees Valley's pages", () => {
  it("lists the committees, without the archive", () => {
    const html = `<a href="${TV}cabinet-meetings-and-papers/">Cabinet</a><a href="/meetings/audit-governance-committee-meetings-and-papers/">Audit</a><a href="${TV}archive-2019/">Old</a><a href="/news/">News</a>`;
    expect(teesValleyCommittees(html, TV).map((c) => teesValleyName(c.slug))).toEqual(["Cabinet", "Audit and Governance Committee"]);
  });

  it("reads a day's papers, and leaves out the last meeting's minutes", () => {
    const html = `
      <div class="accordion__item"><h3 class="accordion__item-title">Friday 27 November 2026 at 10.00am</h3>
        <a href="/a.pdf">Agenda (153KB)</a><a href="/old.pdf">Minutes for Meeting 25 September 2026</a><a href="/new.pdf">Minutes</a><a href="https://www.youtube.com/watch?v=x">Watch</a></div>
      <div class="accordion__item"><h3 class="accordion__item-title">Papers to come</h3></div>`;
    const [m, ...rest] = teesValleyMeetings(html, `${TV}cabinet/`, 7);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ date: "2026-11-27", agenda: true, status: null, recordingUrl: "https://www.youtube.com/watch?v=x" });
    expect(m.documents.map((d) => d.title)).toEqual(["Agenda", "Minutes"]);
    expect(m.minutes.map((d) => d.url)).toEqual(["https://example.org/new.pdf"]);
  });
});

describe("Hull and East Yorkshire's directory", () => {
  it("tells a year from a committee, and a meeting from both", () => {
    const html = `<a href="/directory/1/meetings/category/12">Executive Board</a><a href="/directory/1/meetings/category/13">2026/27</a><a href="/directory-record/55/2026-11-27-executive-board">2026.11.27 - Executive Board</a>`;
    const s = hullShelf(html, HULL);
    expect(s.shelves.map((x) => [x.id, x.year])).toEqual([[12, false], [13, true]]);
    expect(s.records.map((r) => [r.id, r.date])).toEqual([[55, "2026-11-27"]]);
  });

  it("reads a meeting's page", () => {
    const html = `<dl><dt>Committee</dt><dd>Executive Board</dd><dt>Date</dt><dd>2026.09.02</dd><dt>Venue</dt><dd>The Guildhall</dd>
      <dt>Agenda</dt><dd><a href="/a.pdf">Agenda</a></dd><dt>Minutes</dt><dd><a href="/m1.pdf">2026.07.17 minutes</a><a href="/m2.pdf">2026.09.02 minutes</a><a href="/s.pdf">2026.09.02 - Executive Board Decision Sheet (171KB)</a></dd></dl>`;
    expect(hullMeeting(html, HULL, 55)).toMatchObject({ date: "2026-09-02", location: "The Guildhall", agenda: true, decisions: true, minutes: [{ url: "https://example.org/m2.pdf" }] });
    expect(hullMeeting("<p>Not found</p>", HULL, 55)).toBeNull();
  });
});

describe("minutes", () => {
  it("reads a number below the title", () => {
    const text = `TVCA   APOLOGIES FOR ABSENCE\n 55/26\n       None were received.\n\nTVCA   A NEW BUS ROUTE\n 56/26\n       The report was heard.\n       RESOLVED that the route be run.\n\nTVCA   CLOSE\n 57/26\n       The Chair closed the meeting.`;
    expect(paperItems(text).map((i) => [i.number, i.title])).toEqual([["55/26", "APOLOGIES FOR ABSENCE"], ["56/26", "A NEW BUS ROUTE"], ["57/26", "CLOSE"]]);
    expect(paperItems(text)[1].minutes).toContain("RESOLVED that the route be run.");
  });

  it("reads a number beside the title, with a long title going on below", () => {
    const text = `15/26   APOLOGIES\n        None.\n16/26   REVIEW OF THE HOUSING\n        PLAN\n        Agreed – that the plan be kept.\n17/26   ANY OTHER BUSINESS\n        None.`;
    expect(paperItems(text).map((i) => i.title)).toEqual(["APOLOGIES", "REVIEW OF THE HOUSING PLAN", "ANY OTHER BUSINESS"]);
  });

  it("reads a heading one blank from its number, and leaves out what is stamped on the page", () => {
    const text = `15/26   APOLOGIES\n        None.\n        [DRAFT MINUTES]\n16/26 EXCLUSION OF THE PRESS AND PUBLIC\n        Agreed.\n17/26   ANY OTHER BUSINESS\n        None.\n Published – 9 November 2026`;
    expect(paperItems(text).map((i) => [i.title, i.minutes])).toEqual([["APOLOGIES", "None."], ["EXCLUSION OF THE PRESS AND PUBLIC", "Agreed."], ["ANY OTHER BUSINESS", "None."]]);
  });

  it("finds where Hull's column of who is to do what starts", () => {
    const word = (x: number, y: number, w: string) => `    <word xMin="${x}.250000" yMin="${y}.100000" xMax="${x + 20}.0" yMax="${y + 12}.0">${w}</word>`;
    const page = [word(92, 300, "Minute"), word(214, 300, "Description/Decision"), word(441, 300, "Action"), word(425, 312, "By/Deadline")];
    // Where more words happen to start, but others run across: the middle column.
    const body = [380, 390, 397, 397, 397, 397].map((x, n) => word(x, 500 + n, "plan"));
    const cells = [...body, word(395, 400, "in"), word(418, 400, "Interim"), word(418, 412, "Director"), word(120, 412, "principle")];
    const found = actionColumn([...page, ...cells].join("\n"));
    expect(found.edge).toBeCloseTo(417, 0);
    expect(found.cuts).toBe(0);
    // A minute set across both columns: the edge would cut a word in two, which the job takes for a layout we don't know.
    expect(actionColumn([...page, ...cells, word(410, 430, "councils")].join("\n")).cuts).toBe(1);
    // Nothing to do in the whole document: the heading's own start.
    expect(actionColumn(page.join("\n")).edge).toBeCloseTo(424, 0);
    expect(actionColumn([word(92, 300, "Minute"), word(418, 400, "Interim")].join("\n"))).toEqual({ edge: null, cuts: 0 });
  });

  it("leaves out the notice of when decisions take effect, under the last minute", () => {
    const text = `1. APOLOGIES\n   None.\n2. A NEW BUS ROUTE\n   Agreed – that the route be run.\n3. OTHER BUSINESS\n   Agreed – that the plan be kept.\n\nThe above Executive Decisions will come into force after five working days.`;
    expect(paperItems(text).at(-1)?.minutes).toBe("Agreed – that the plan be kept.");
    // Items that come after it are kept.
    expect(paperItems(`${text}\n4. PRIVATE BUSINESS\n   Agreed – that the site be bought.`)).toHaveLength(4);
  });

  it("keeps an answer that is only No", () => {
    const text = `Minute     Description/Decision\n No.\n1. APOLOGIES\n   None.\n2. A QUESTION\n   Was the plan kept?\n\n   No.\n3. OTHER BUSINESS\n   None.`;
    expect(paperItems(text).map((i) => i.minutes)).toEqual(["None.", expect.stringMatching(/kept\?\s+No\.$/), "None."]);
  });

  it("gives nothing for a layout it doesn't know", () => {
    expect(paperItems("Notes of the board\n1. We met.\n2. We talked at some length of buses.\nEverybody went home.")).toEqual([]);
    expect(paperItems("")).toEqual([]);
  });
});
