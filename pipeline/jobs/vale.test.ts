import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { LATE_KEY, type LateMinutes } from "../lib/late-minutes";
import { nights } from "../lib/nights.fixture";
import { VALE_AGENDAS } from "../sources/vale";
import { valeId, valeJob, valePaperId } from "./vale";

/** What the council's site answers: its pages, and the words of its minutes, by address. Anything else can't be read. */
const site = vi.hoisted(() => new Map<string, string>());
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => (site.has(url) ? { ok: true, status: 200, url, text: site.get(url) } : { ok: false, status: 500, url, error: "HTTP 500" }),
  fetchBytes: async (url: string) => (site.has(url) ? { ok: true, status: 200, url, bytes: Buffer.from(url) } : { ok: false, status: 500, url, error: "HTTP 500" }),
}));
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
});
