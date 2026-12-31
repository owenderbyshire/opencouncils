import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { LATE_KEY, type LateMinutes } from "../lib/late-minutes";
import { nights } from "../lib/nights.fixture";
import { parseValeIndex, VALE_AGENDAS, VALE_BASE } from "../sources/vale";
import { valeId, valeJob, valePaperId } from "./vale";

/** What the council's site answers: its pages, and the words of its minutes, by address. Anything else can't be read. */
const site = vi.hoisted(() => new Map<string, string>());
/** What it is asked for, and how long we wait for each page that it doesn't give. */
const asked = vi.hoisted(() => ({ urls: [] as string[], waitMs: 0 }));
vi.mock("../lib/http", () => {
  const ask = (url: string) => {
    asked.urls.push(url);
    if (site.has(url)) return { ok: true, status: 200, url };
    if (asked.waitMs) vi.setSystemTime(Date.now() + asked.waitMs);
    return { ok: false, status: 500, url, error: "HTTP 500" };
  };
  return {
    fetchText: async (url: string) => ({ ...ask(url), text: site.get(url) }),
    fetchBytes: async (url: string) => ({ ...ask(url), bytes: Buffer.from(url) }),
  };
});
vi.mock("../lib/pdf", async (original) => ({ ...(await original<typeof import("../lib/pdf")>()), pdfText: async (bytes: Buffer) => site.get(bytes.toString()) ?? "" }));

describe("the IDs of the Vale's papers", () => {
  const meeting = { url: "https://www.valeofglamorgan.gov.uk/agendas/cabinet/2026/26-11-19.aspx", date: "2026-11-19" };

  it("come from the address alone for a meeting's own papers and for those with no date in their address", () => {
    for (const url of ["https://www.valeofglamorgan.gov.uk/Documents/Cabinet/2026/26-11-19/Budget.pdf", "https://www.valeofglamorgan.gov.uk/Documents/Constitution/Section-4.pdf"])
      expect(valePaperId(url, meeting)).toBe(valeId(url));
  });

  it("keep a paper at both of the meetings that link it", () => {
    const url = "https://www.valeofglamorgan.gov.uk/Documents/Scrutiny-Place/2026/26-11-17/Local-Plan.pdf";
    const scrutiny = { url: "https://www.valeofglamorgan.gov.uk/agendas/Scrutiny-Place/2026/26-11-17.aspx", date: "2026-11-17" };
    expect(valePaperId(url, scrutiny)).toBe(valeId(url));
    expect(valePaperId(url, meeting)).not.toBe(valeId(url));
    expect(valePaperId(url, meeting)).toBe(valePaperId(url, { ...meeting }));
  });
});

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub.
describe.skipIf(!process.env.TEST_DATABASE_URL)("a meeting's record counts as changed", () => {
  const sample = (name: string) => readFileSync(path.join(import.meta.dirname, "../fixtures/vale", name), "utf8");
  const MEETING = `${VALE_AGENDAS}/agendas/council/2026/26-10-05.aspx`;
  const ID = valeId(MEETING);
  const { db, clear, changedBy, state } = nights("vale_test");
  /** The council's site puts something new in the code of its pages each time. */
  const night = (n: number) => {
    site.set(MEETING, sample("meeting-council-26-10-05.html").replace("</body>", `<!-- ${n} --></body>`));
    return changedBy(valeJob);
  };

  const on = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    on("2026-11-10");
    await clear();
    site.clear();
    Object.assign(asked, { urls: [], waitMs: 0 });
    site.set(`${VALE_AGENDAS}/minutes,_agendas_and_reports.aspx`, sample("index.html"));
    site.set(`${VALE_AGENDAS}/agendas/council/council.aspx`, sample("committee-council.html"));
  });

  it("when its minutes come out, and not when it is read again with nothing new on its page", async () => {
    expect(await night(1)).toEqual([ID]);
    expect(await night(2)).toEqual([]);
    const [minutes] = await db().select({ url: schema.documents.url }).from(schema.documents).where(eq(schema.documents.title, "Minutes"));
    site.set(minutes.url, sample("minutes-council-26-10-05.txt"));
    expect(await night(3)).toEqual([ID]);
    expect(await night(4)).toEqual([]);
    const [held] = await db().select({ minutes: schema.meetings.minutesPublished }).from(schema.meetings).where(eq(schema.meetings.id, ID));
    expect(held.minutes).toBe(true);
  });

  it.each([
    ["is on the emails' list when its minutes come out months late", null, [`vale-of-glamorgan:${ID}`]],
    ["isn't on it when they are found because our reader has changed", "v0-read-by-an-earlier-one", []],
  ])("%s", async (_, readBefore, listed) => {
    await night(1);
    if (readBefore) await db().update(schema.meetings).set({ detailHash: readBefore });
    const [minutes] = await db().select({ url: schema.documents.url }).from(schema.documents).where(eq(schema.documents.title, "Minutes"));
    site.set(minutes.url, sample("minutes-council-26-10-05.txt"));
    on("2027-01-20");
    expect(await night(2)).toEqual([ID]);
    expect(Object.keys((state.get(LATE_KEY) as LateMinutes | undefined)?.found ?? {})).toEqual(listed);
  });

  describe("on a night when the site all but stops answering", () => {
    const OWN_PAGES = `${VALE_BASE}/en/our_council/Council-Structure/councillors`;
    const isOwnPage = (url: string) => url.startsWith(`${OWN_PAGES}/`);
    /** Its list of councillors, five times over, as the job takes no list of fewer than forty. */
    const fortyFive = () => [1, 2, 3, 4, 5].map((n) => sample("councillors.html").replaceAll(/href='([^']*\/)([^']+)'/g, `href='$1${n}-$2'`)).join("");
    /** Three minutes for every page that doesn't come, as it was on 30 December 2026. */
    const slowly = async (args?: Record<string, string>) => {
      site.delete(MEETING);
      Object.assign(asked, { urls: [], waitMs: 180_000 });
      const started = Date.now();
      expect(await changedBy(valeJob, args)).toEqual([]);
      return (Date.now() - started) / 60_000;
    };
    const held = () => db().select({ items: schema.agendaItems.id }).from(schema.agendaItems).where(eq(schema.agendaItems.meetingId, ID));

    beforeEach(async () => {
      site.set(OWN_PAGES, fortyFive());
      await night(1);
    });

    it("stops after half an hour, and keeps what it holds", async () => {
      const before = await held();
      expect(before.length).toBeGreaterThan(0);
      expect(await slowly()).toBe(30);
      // The two lists, the council's own meetings and ten pages that didn't come.
      expect(asked.urls).toHaveLength(13);
      expect(await held()).toEqual(before);
      expect(await slowly({ minutes: "60" })).toBe(60);
    });

    it("gives the half hour to its meetings before the councillors' own pages", async () => {
      expect(asked.urls.filter(isOwnPage)).toHaveLength(45);
      for (const { url } of parseValeIndex(sample("index.html"))) if (!site.has(url)) site.set(url, "<h1>A Made-up Committee</h1>");
      expect(await slowly()).toBe(30);
      expect(asked.urls.filter((url) => /\/agendas\/council\/\d{4}\//.test(url))).toHaveLength(10);
      expect(asked.urls.filter(isOwnPage)).toEqual([]);
    });

    /** Every committee's page but one comes, with nothing on it. */
    const listOf = () => parseValeIndex(sample("index.html"));
    const answerForAll = () => {
      for (const { url } of listOf()) if (!site.has(url)) site.set(url, "<h1>A Made-up Committee</h1>");
    };

    it("keeps the members of a committee whose own page doesn't come, until the council's list leaves it out", async () => {
      answerForAll();
      for (const url of asked.urls.filter(isOwnPage)) site.set(url, sample("councillor-asbrey.html"));
      await night(2);
      const places = () => db().select({ committee: schema.committeeMembers.committeeId, who: schema.committeeMembers.councillorId }).from(schema.committeeMembers).orderBy(schema.committeeMembers.committeeId, schema.committeeMembers.councillorId);
      const before = await places();
      expect(new Set(before.map((p) => p.committee)).size).toBeGreaterThan(1);
      const silent = listOf().find((l) => valeId(l.url) === before[0].committee)!.url;
      site.delete(silent);
      await night(3);
      expect(await places()).toEqual(before);
      site.set(`${VALE_AGENDAS}/minutes,_agendas_and_reports.aspx`, sample("index.html").replaceAll(silent.replace(VALE_BASE, ""), "#"));
      await night(4);
      expect(await places()).toEqual(before.filter((p) => p.committee !== before[0].committee));
    });

    /** Months after it met a meeting's minutes are out, and every page comes but its reports. Gives the reports' addresses. */
    const minutesOutLate = async () => {
      const papers = await db().select({ url: schema.documents.url, title: schema.documents.title, item: schema.documents.agendaItemId }).from(schema.documents).where(eq(schema.documents.meetingId, ID));
      site.set(papers.find((d) => d.title === "Minutes")!.url, sample("minutes-council-26-10-05.txt"));
      answerForAll();
      for (const { url } of await db().select({ url: schema.meetings.sourceUrl }).from(schema.meetings)) if (!site.has(url!)) site.set(url!, "<h1>A Made-up Meeting</h1>");
      on("2027-01-20");
      return papers.filter((d) => d.item !== null).map((d) => d.url);
    };
    const documentsHeld = () => db().select({ title: schema.documents.title, text: schema.documents.text }).from(schema.documents).where(eq(schema.documents.meetingId, ID));
    const reportsRead = async () => (await documentsHeld()).filter((d) => d.text).length;

    it("saves an older meeting's new minutes at once, and reads its reports the night after", async () => {
      const reports = await minutesOutLate();
      // The first report takes the whole half hour.
      Object.assign(asked, { urls: [], waitMs: 1_800_000 });
      expect(await changedBy(valeJob)).toContain(ID);
      expect(asked.urls.filter((url) => reports.includes(url))).toHaveLength(1);
      for (const url of reports) site.set(url, "The words of a report");
      Object.assign(asked, { urls: [], waitMs: 0 });
      expect(await changedBy(valeJob)).toContain(ID);
      expect(await reportsRead()).toBe(reports.length);
      asked.urls = [];
      expect(await changedBy(valeJob)).toEqual([]);
      expect(asked.urls).not.toContain(MEETING);
    });

    it("asks for reports that don't come on one more night and no more, and calls nothing changed by it", async () => {
      const reports = await minutesOutLate();
      const nightly = async () => {
        asked.urls = [];
        const changed = (await changedBy(valeJob)).includes(ID);
        return [changed, asked.urls.filter((url) => reports.includes(url)).length];
      };
      expect(await nightly()).toEqual([true, reports.length]);
      expect(await nightly()).toEqual([false, reports.length]);
      expect(await nightly()).toEqual([false, 0]);
    });

    it("keeps a meeting's decision notice, and reads its reports, when its committee's own page doesn't come", async () => {
      const LIST = `${VALE_AGENDAS}/agendas/council/council.aspx`;
      const notices = async () => (await documentsHeld()).filter((d) => d.title === "Decision notice").length;
      site.set(LIST, sample("committee-council.html").replace(/(26-10-05\.aspx">[^<]*<\/a>\])/, `$1 [<a href="/Documents/Council/2026/26-10-05/Notice.pdf">View Decision Notice</a>]`));
      await night(2);
      expect(await notices()).toBe(1);
      const reports = await minutesOutLate();
      for (const url of reports) site.set(url, "The words of a report");
      site.delete(LIST);
      expect(await changedBy(valeJob)).toContain(ID);
      expect(await notices()).toBe(1);
      expect(await reportsRead()).toBe(reports.length);
    });
  });
});
