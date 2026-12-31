import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { LATE_KEY, type LateMinutes } from "../lib/late-minutes";
import { nights } from "../lib/nights.fixture";
import { addDays } from "../lib/util";
import { parseValeIndex, VALE_AGENDAS, VALE_BASE } from "../sources/vale";
import { valeId, valeJob, valePaperId } from "./vale";

/** What the council's site answers: its pages, and the words of its minutes, by address. Anything else can't be read. */
const site = vi.hoisted(() => new Map<string, string>());
/**
 * What it is asked for, and how long we wait for each page that it doesn't give; those that it refuses; and, for a site that counts, how many
 * pages it gives before it asks us to wait ten minutes, until when, and how often we have sat that out.
 */
const calm = vi.hoisted(() => () => ({ urls: [] as string[], waitMs: 0, refused: [] as string[], gives: Infinity, until: 0, waits: 0 }));
const asked = vi.hoisted(() => calm());
vi.mock("../lib/http", () => {
  const ask = (url: string) => {
    if (asked.until > Date.now()) return { ok: false, status: null, url, error: "asked to wait", until: new Date(asked.until) };
    asked.urls.push(url);
    if (asked.urls.length % asked.gives === 0) {
      asked.until = Date.now() + 600_000;
      return { ok: false, status: 429, url, error: "HTTP 429", until: new Date(asked.until) };
    }
    if (asked.refused.includes(url)) return { ok: false, status: 403, url, error: "HTTP 403" };
    if (site.has(url)) return { ok: true, status: 200, url };
    if (asked.waitMs) vi.setSystemTime(Date.now() + asked.waitMs);
    return { ok: false, status: 500, url, error: "HTTP 500" };
  };
  return {
    fetchText: async (url: string) => ({ ...ask(url), text: site.get(url) }),
    fetchBytes: async (url: string) => ({ ...ask(url), bytes: Buffer.from(url) }),
    waitUntil: async (until: Date) => {
      asked.waits++;
      if (until.getTime() > Date.now()) vi.setSystemTime(until);
    },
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
  const night = (n: number, args?: Record<string, boolean>) => {
    site.set(MEETING, sample("meeting-council-26-10-05.html").replace("</body>", `<!-- ${n} --></body>`));
    return changedBy(valeJob, args);
  };
  /** Months later, the day of the week that is this meeting's turn while it still has no minutes. */
  const ITS_TURN = "2027-01-19";

  const on = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00Z`));
  /** The meetings that the emails are told of, though they met months ago. */
  const listed = () => Object.keys((state.get(LATE_KEY) as LateMinutes | undefined)?.found ?? {});

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    on("2026-11-10");
    await clear();
    site.clear();
    Object.assign(asked, calm());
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
  ])("%s", async (_, readBefore, news) => {
    await night(1);
    if (readBefore) await db().update(schema.meetings).set({ detailHash: readBefore });
    const [minutes] = await db().select({ url: schema.documents.url }).from(schema.documents).where(eq(schema.documents.title, "Minutes"));
    site.set(minutes.url, sample("minutes-council-26-10-05.txt"));
    on(ITS_TURN);
    expect(await night(2)).toEqual([ID]);
    expect(listed()).toEqual(news);
  });

  describe("on a night when the site all but stops answering", () => {
    const OWN_PAGES = `${VALE_BASE}/en/our_council/Council-Structure/councillors`;
    const isOwnPage = (url: string) => url.startsWith(`${OWN_PAGES}/`);
    /** Its list of councillors, five times over, as the job takes no list of fewer than forty. */
    const fortyFive = () => [1, 2, 3, 4, 5].map((n) => sample("councillors.html").replaceAll(/href='([^']*\/)([^']+)'/g, `href='$1${n}-$2'`)).join("");
    /** Four minutes for every page that doesn't come, as it was on 30 December 2026. */
    const slowly = async (args?: Record<string, string>) => {
      site.delete(MEETING);
      Object.assign(asked, { urls: [], waitMs: 240_000 });
      const started = Date.now();
      expect(await changedBy(valeJob, args)).toEqual([]);
      return (Date.now() - started) / 60_000;
    };
    const held = () => db().select({ items: schema.agendaItems.id }).from(schema.agendaItems).where(eq(schema.agendaItems.meetingId, ID));

    beforeEach(async () => {
      site.set(OWN_PAGES, fortyFive());
      await night(1);
    });

    it("stops when its time is up, and keeps what it holds", async () => {
      const before = await held();
      expect(before.length).toBeGreaterThan(0);
      expect(await slowly()).toBe(40);
      // The two lists, the council's own meetings and ten pages that didn't come.
      expect(asked.urls).toHaveLength(13);
      expect(await held()).toEqual(before);
      expect(await slowly({ minutes: "60" })).toBe(60);
    });

    it("gives its time to its meetings before the councillors' own pages", async () => {
      expect(asked.urls.filter(isOwnPage)).toHaveLength(7);
      for (const { url } of parseValeIndex(sample("index.html"))) if (!site.has(url)) site.set(url, "<h1>A Made-up Committee</h1>");
      expect(await slowly()).toBe(40);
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
      await night(1, { force: true });
      for (const url of asked.urls.filter(isOwnPage)) site.set(url, sample("councillor-asbrey.html"));
      await night(2, { force: true });
      const places = () => db().select({ committee: schema.committeeMembers.committeeId, who: schema.committeeMembers.councillorId }).from(schema.committeeMembers).orderBy(schema.committeeMembers.committeeId, schema.committeeMembers.councillorId);
      const before = await places();
      expect(new Set(before.map((p) => p.committee)).size).toBeGreaterThan(1);
      const silent = listOf().find((l) => valeId(l.url) === before[0].committee)!.url;
      site.delete(silent);
      await night(3, { force: true });
      expect(await places()).toEqual(before);
      site.set(`${VALE_AGENDAS}/minutes,_agendas_and_reports.aspx`, sample("index.html").replaceAll(silent.replace(VALE_BASE, ""), "#"));
      await night(4, { force: true });
      expect(await places()).toEqual(before.filter((p) => p.committee !== before[0].committee));
    });

    /** Months after it met a meeting's minutes are out, and every page comes but its reports. Gives the reports' addresses. */
    const minutesOutLate = async () => {
      const papers = await db().select({ url: schema.documents.url, title: schema.documents.title, item: schema.documents.agendaItemId }).from(schema.documents).where(eq(schema.documents.meetingId, ID));
      site.set(papers.find((d) => d.title === "Minutes")!.url, sample("minutes-council-26-10-05.txt"));
      answerForAll();
      for (const { url } of await db().select({ url: schema.meetings.sourceUrl }).from(schema.meetings)) if (!site.has(url!)) site.set(url!, "<h1>A Made-up Meeting</h1>");
      on(ITS_TURN);
      return papers.filter((d) => d.item !== null).map((d) => d.url);
    };
    const documentsHeld = () => db().select({ title: schema.documents.title, text: schema.documents.text }).from(schema.documents).where(eq(schema.documents.meetingId, ID));
    const reportsRead = async () => (await documentsHeld()).filter((d) => d.text).length;

    it("saves an older meeting's new minutes at once, and reads its reports the night after", async () => {
      const reports = await minutesOutLate();
      // The first report takes all the time there is.
      Object.assign(asked, { urls: [], waitMs: 2_400_000 });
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

    it("asks again the next night for an older meeting's minutes that didn't come, and then waits for its turn", async () => {
      await minutesOutLate();
      const [{ url }] = await db().select({ url: schema.documents.url }).from(schema.documents).where(eq(schema.documents.title, "Minutes"));
      const minutes = site.get(url)!;
      site.delete(url);
      const nightly = async () => {
        asked.urls = [];
        const changed = (await changedBy(valeJob)).includes(ID);
        return [changed, asked.urls.includes(url)];
      };
      expect(await nightly()).toEqual([false, true]);
      on("2027-01-20");
      expect(await nightly()).toEqual([false, true]);
      on("2027-01-21");
      expect(await nightly()).toEqual([false, false]);
      site.set(url, minutes);
      on("2027-01-26");
      expect(await nightly()).toEqual([true, true]);
    });

    it("puts minutes on the emails' list when they come the night after their address did", async () => {
      await minutesOutLate();
      const [{ url }] = await db().select({ url: schema.documents.url }).from(schema.documents).where(eq(schema.documents.title, "Minutes"));
      const minutes = site.get(url)!;
      site.delete(url);
      await changedBy(valeJob);
      expect(listed()).toEqual([]);
      site.set(url, minutes);
      on("2027-01-20");
      expect(await changedBy(valeJob)).toContain(ID);
      expect(listed()).toEqual([`vale-of-glamorgan:${ID}`]);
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

    it("sits out the ten minutes that the site asks for, and goes on with the page it refused", async () => {
      answerForAll();
      /** What a first night asks for. */
      const firstNight = async (gives: number) => {
        await clear();
        const { urls } = Object.assign(asked, calm(), { gives });
        await changedBy(valeJob);
        return urls;
      };
      const all = await firstNight(Infinity);
      const started = Date.now();
      const urls = await firstNight(30);
      expect(asked.waits).toBeGreaterThan(1);
      expect((Date.now() - started) / 600_000).toBe(Math.floor(urls.length / 30));
      expect(new Set(urls)).toEqual(new Set(all));
      // One more for each time that it turned us away.
      expect(urls).toHaveLength(all.length + Math.floor(urls.length / 30));
    });

    it("asks for nothing more when the site asks for a longer wait than there is time for", async () => {
      const before = await held();
      Object.assign(asked, calm(), { gives: 25 });
      expect(await changedBy(valeJob, { minutes: "10" })).toEqual([]);
      expect(asked.urls).toHaveLength(25);
      expect(asked.waits).toBe(0);
      expect(await held()).toEqual(before);
    });

    it("goes round the councillors' own pages in a week, a missed night made up", async () => {
      const own = asked.urls.filter(isOwnPage);
      const nightly = async (args?: Record<string, string>) => {
        asked.urls = [];
        await changedBy(valeJob, args);
        own.push(...asked.urls.filter(isOwnPage));
      };
      await nightly({ minutes: "0" });
      expect(own).toHaveLength(7);
      for (let n = 0; n < 6; n++) await nightly();
      expect(own).toHaveLength(49);
      expect(new Set(own).size).toBe(45);
      expect(own.slice(45)).toEqual(own.slice(0, 4));
    });
  });

  it("isn't asked for every night when its page is refused and was never read", async () => {
    const REFUSED = `${VALE_AGENDAS}/agendas/council/2026/26-03-09.aspx`;
    asked.refused = [REFUSED];
    await night(1);
    expect(asked.urls).toContain(REFUSED);
    asked.urls = [];
    await night(2);
    expect(asked.urls).not.toContain(REFUSED);
    // On its turn weeks later the site gives it: what it holds has been out for months, so the emails aren't told.
    asked.refused = [];
    site.set(REFUSED, sample("meeting-council-26-10-05.html"));
    on(addDays("2026-01-01", 330 + (valeId(REFUSED) % 30)));
    expect(await night(3)).toEqual([valeId(REFUSED)]);
    expect(listed()).toEqual([]);
  });

  it("is asked for once a week when six weeks have gone by without its minutes, and every night until then", async () => {
    site.set(MEETING, sample("meeting-council-26-10-05.html").replaceAll(/<a title="Minutes"[^>]*>[^<]*<\/a>/g, ""));
    await changedBy(valeJob);
    /** Those of the days on which it is asked for. */
    const askedOn = async (...days: string[]) => {
      const found: string[] = [];
      for (const day of days) {
        on(day);
        asked.urls = [];
        await changedBy(valeJob);
        if (asked.urls.includes(MEETING)) found.push(day);
      }
      return found;
    };
    const nightly = ["2026-11-16", "2026-11-17", "2026-11-18"];
    expect(await askedOn(...nightly)).toEqual(nightly);
    expect(await askedOn("2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26")).toEqual(["2026-11-24"]);
    expect(await askedOn("2027-01-18", ITS_TURN, "2027-01-20")).toEqual([ITS_TURN]);
  });
});
