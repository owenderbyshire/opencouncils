import { afterEach, describe, expect, it, vi } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import PLATFORMS from "../../data/curated/platforms.json";
import { RECORDS_SITES } from "../../data/curated/records-sites";
import { findSystems, guesses, isOwnAddress, moderngovBaseOf, pickWebsite } from "./census";

describe("census", () => {
  it("takes the ModernGov base from a page link", () => {
    expect(moderngovBaseOf("https://democracy.woking.gov.uk/mgListCommittees.aspx?bcr=1")).toBe("https://democracy.woking.gov.uk");
    expect(moderngovBaseOf("https://www.example.gov.uk/moderngov/ieListMeetings.aspx?CId=1")).toBe("https://www.example.gov.uk/moderngov");
    expect(moderngovBaseOf("https://www.example.gov.uk/council/meetings")).toBeNull();
  });

  it("finds committee systems among a home page's links", () => {
    const html = `<a href="https://democracy.example.gov.uk/mgCalendarMonthView.aspx">Meetings</a>
      <a href="/cmis5/Meetings.aspx">Old meetings</a> <a href="https://committees.other.gov.uk/">Committees</a>`;
    const s = findSystems(html, "https://www.example.gov.uk/");
    expect(s.moderngov).toContain("https://democracy.example.gov.uk");
    expect(s.cmis).toEqual(["https://www.example.gov.uk/cmis5"]);
    expect(s.democracy).toContain("https://committees.other.gov.uk");
  });

  it("guesses the usual ModernGov addresses", () => {
    const g = guesses("https://www.woking.gov.uk", { short: "Woking" } as never);
    expect(g).toContain("https://democracy.woking.gov.uk");
    expect(g).toContain("https://woking.moderngov.co.uk");
  });

  it("picks the district's own website when GOV.UK lists the county first", () => {
    const html = `<a href="https://www.kent.gov.uk/">Go to Kent County Council website</a>
      <a href="https://www.maidstone.gov.uk/">Go to Maidstone Borough Council website</a>`;
    expect(pickWebsite(html, { short: "Maidstone", name: "Maidstone Borough Council" })).toBe("https://www.maidstone.gov.uk");
    expect(pickWebsite(html, { short: "Kent", name: "Kent County Council" })).toBe("https://www.kent.gov.uk");
  });
});

describe("pickWebsite whole words", () => {
  it("doesn't give Stafford the county's link", () => {
    const html = `<a href="https://www.staffordshire.gov.uk">Go to Staffordshire County Council website</a>
      <a href="https://www.staffordbc.gov.uk">Go to Stafford Borough Council website</a>`;
    expect(pickWebsite(html, { short: "Stafford", name: "Stafford Borough Council" })).toBe("https://www.staffordbc.gov.uk");
    expect(pickWebsite(html, { short: "Staffordshire", name: "Staffordshire County Council" })).toBe("https://www.staffordshire.gov.uk");
  });
});

describe("censusOne keeps a working address", () => {
  it("keeps a ModernGov base that worked before when nothing else is found", async () => {
    const { censusOne } = await import("./census");
    const known = { platform: "moderngov" as const, base: "https://example.invalid", website: null, feedOk: true, via: "homepage", note: null, checked: "2026-11-13" };
    // No GOV.UK slug, and the address can't answer: nothing is found, so the old base is kept, marked as not answering.
    const r = await censusOne({ id: "x", name: "X Council", short: "X", govUkSlug: null } as never, known);
    expect(r.base).toBe("https://example.invalid");
    expect(r.platform).toBe("moderngov");
    expect(r.feedOk).toBe(false);
  }, 60_000);
});

describe("censusOne and a site that stops answering", () => {
  const entry = { id: "oldham", name: "Oldham Council", short: "Oldham", govUkSlug: null } as never;
  const known = { platform: "moderngov" as const, base: "https://committees.oldham.example", website: "https://www.oldham.example", feedOk: true, via: "homepage", note: null, checked: "2026-12-07" };
  const reply = (ok: boolean, text = "") => (ok ? { ok, status: 200, url: "https://www.oldham.example/", text } : { ok, status: null, url: "", error: "TypeError: fetch failed" });
  const closed = { ok: false, status: null, url: "", error: "closed by the robots.txt of committees.oldham.example", closed: true };
  const load = async (answers: (url: string) => ReturnType<typeof reply> | typeof closed) => {
    vi.resetModules();
    vi.doMock("../lib/http", async (original) => ({ ...(await original<typeof import("../lib/http")>()), fetchText: async (url: string) => answers(url) }));
    return (await import("./census")).censusOne;
  };
  afterEach(() => {
    vi.doUnmock("../lib/http");
    vi.resetModules();
  });

  it("keeps the ModernGov address when the home page still links to it but it does not answer", async () => {
    const censusOne = await load((url) => reply(url === "https://www.oldham.example", '<a href="https://committees.oldham.example/">Committees</a>'));
    const r = await censusOne(entry, known);
    expect(r).toMatchObject({ platform: "moderngov", base: known.base, feedOk: false, checked: "2026-12-07" });
    expect(r.note).toContain("last worked 2026-12-07");
  });

  it("counts it as working again once it answers", async () => {
    const censusOne = await load((url) => reply(url.startsWith(known.base), "<councillorsbyward></councillorsbyward>"));
    const r = await censusOne(entry, { ...known, feedOk: false, note: "not answering" });
    expect(r).toMatchObject({ platform: "moderngov", base: known.base, feedOk: true, note: null });
    expect(r.checked).not.toBe("2026-12-07");
  });

  it("keeps the address of a site whose robots.txt closes it, and looks for no other way in", async () => {
    const asked: string[] = [];
    const censusOne = await load((url) => (asked.push(url), closed));
    expect(await censusOne(entry, known)).toMatchObject({ platform: "moderngov", base: known.base, feedOk: false, note: "its robots.txt closes the data service" });
    expect(asked).toHaveLength(1);
    // The same for one the council's home page leads to.
    const fresh = await load((url) => (url === "https://www.oldham.example" ? reply(true, `<a href="${known.base}/mgListCommittees.aspx">Meetings</a>`) : closed));
    expect(await fresh(entry, { ...known, platform: "unknown", base: null })).toMatchObject({ platform: "moderngov", base: known.base, feedOk: false, note: "its robots.txt closes the data service" });
  });

  it("tries no other address once the council's own website has said no", async () => {
    const asked: string[] = [];
    const answers = (url: string) => (asked.push(url), { ok: false as const, status: 403, url, error: "HTTP 403: Just a moment..." });
    const blank = { ...known, platform: "unknown" as const, base: null };
    expect(await (await load(answers as never))(entry, blank)).toMatchObject({ platform: "unknown", base: null, feedOk: false, note: "its website says no (bot-check)" });
    expect(asked).toEqual(["https://www.oldham.example"]);
    // An address that worked before is kept.
    const kept = await (await load(answers as never))(entry, known);
    expect(kept).toMatchObject({ platform: "moderngov", base: known.base, feedOk: false, checked: "2026-12-07" });
    // Too many requests, or a fault, is not a no: it goes on to the usual addresses.
    asked.length = 0;
    await (await load(((url: string) => (asked.push(url), { ok: false, status: 429, url, error: "HTTP 429: Request limit exceeded." })) as never))(entry, blank);
    expect(asked.length).toBeGreaterThan(5);
  });

  it("still follows a council that moves to CMIS", async () => {
    const censusOne = await load((url) => reply(url === "https://www.oldham.example", '<a href="/cmis5/Meetings.aspx">Meetings</a>'));
    expect((await censusOne(entry, known)).platform).toBe("cmis");
  });

  it("keeps a CMIS address too when the council's home page misses a check", async () => {
    const censusOne = await load(() => reply(false));
    const cmis = { ...known, platform: "cmis" as const, base: "https://cmis.oldham.example" };
    expect(await censusOne(entry, cmis)).toMatchObject({ platform: "cmis", base: cmis.base });
  });

  it("does not take the county's site when a district's own misses a check (Rushmoor, 14 December 2026)", async () => {
    const county = "https://democracy.county.example";
    const censusOne = await load((url) => {
      if (url === "https://www.oldham.example") return reply(true, `<a href="${county}/mgMemberIndex.aspx">Your county councillors</a>`);
      return reply(url.startsWith(county), "<councillorsbyward></councillorsbyward>");
    });
    const kept = await censusOne(entry, known);
    expect(kept).toMatchObject({ platform: "moderngov", base: known.base, feedOk: false });
    // With no address of its own known, it is left without one, and the note says what was passed over.
    const none = await censusOne(entry, { ...known, platform: "unknown", base: null });
    expect(none).toMatchObject({ platform: "unknown", base: null });
    expect(none.note).toContain(county);
  });

  it("does not take a site another council holds, its county's included", async () => {
    const base = "https://records.oldham.example";
    const censusOne = await load((url) => (url === "https://www.oldham.example" ? reply(true, `<a href="${base}/mgListCommittees.aspx">Meetings</a>`) : reply(url.startsWith(base), "<councillorsbyward></councillorsbyward>")));
    const district = { ...(entry as object), county: "lancashire" } as never;
    const blank = { ...known, platform: "unknown" as const, base: null };
    expect(await censusOne(district, blank)).toMatchObject({ base });
    expect(await censusOne(district, blank, new Map([[base, "lancashire"]]))).toMatchObject({ base: null });
  });
});

describe("isOwnAddress", () => {
  it("accepts the council's own domain, and its name on a supplier's", () => {
    const rushmoor = { short: "Rushmoor" };
    expect(isOwnAddress("https://democracy.rushmoor.gov.uk", "http://www.rushmoor.gov.uk", rushmoor)).toBe(true);
    expect(isOwnAddress("https://rushmoor.moderngov.co.uk", null, rushmoor)).toBe(true);
    expect(isOwnAddress("https://easthants.moderngov.co.uk", "http://www.easthants.gov.uk", { short: "East Hampshire" })).toBe(true);
    expect(isOwnAddress("https://birmingham.cmis.uk.com/Birmingham", "https://www.birmingham.gov.uk", { short: "Birmingham" })).toBe(true);
    expect(isOwnAddress("https://www.shropshire.gov.uk/committee-services", "https://next.shropshire.gov.uk", { short: "Shropshire" })).toBe(true);
  });

  it("refuses another council's, however close the name", () => {
    expect(isOwnAddress("https://democracy.hants.gov.uk", "http://www.rushmoor.gov.uk", { short: "Rushmoor" })).toBe(false);
    expect(isOwnAddress("https://council.lancashire.gov.uk", "https://www.rossendale.gov.uk", { short: "Rossendale" })).toBe(false);
    expect(isOwnAddress("https://derbyshire.moderngov.co.uk", "https://www.derby.gov.uk", { short: "Derby" })).toBe(false);
    expect(isOwnAddress("https://derby.moderngov.co.uk", "https://www.derbyshire.gov.uk", { short: "Derbyshire" })).toBe(false);
  });

  it("holds for every address in platforms.json but the ones checked by hand", () => {
    const names = new Map(REGISTER.map((c) => [c.id, c]));
    const other = Object.entries(PLATFORMS.councils as Record<string, { base: string | null; website: string | null }>)
      .filter(([id, p]) => p.base && !RECORDS_SITES[id] && !isOwnAddress(p.base, p.website, names.get(id)!))
      .map(([id]) => id);
    expect(other).toEqual(["rutland", "south-derbyshire"]);
  });
});

describe("the census and platforms.json", () => {
  it("goes by the committed file where the stored address differs", async () => {
    vi.resetModules();
    const own = (PLATFORMS.councils as Record<string, { base: string | null }>).rushmoor.base!;
    vi.doMock("../lib/http", async (original) => ({
      ...(await original<typeof import("../lib/http")>()),
      fetchText: async (url: string) => (url.startsWith(own) ? { ok: true, status: 200, url, text: "<councillorsbyward></councillorsbyward>" } : { ok: false, status: null, url, error: "down" }),
    }));
    const { censusJob } = await import("./census");
    const wrong = { platform: "moderngov", base: "https://democracy.hants.gov.uk", website: null, feedOk: true, via: "homepage", note: null, checked: "2026-12-21" };
    let saved: Record<string, { base: string | null }> = {};
    await censusJob.run({
      args: { council: "rushmoor" },
      stats: {},
      count: () => {},
      log: () => {},
      warn: () => {},
      getState: async () => ({ rushmoor: { ...wrong } }),
      setState: async (_key: string, value: unknown) => void (saved = value as typeof saved),
    } as never);
    expect(saved.rushmoor.base).toBe(own);
    vi.doUnmock("../lib/http");
    vi.resetModules();
  });
});

describe("sites settled by hand", () => {
  afterEach(() => {
    vi.doUnmock("../lib/http");
    vi.resetModules();
  });
  const load = async (answer: (url: string) => unknown) => {
    vi.resetModules();
    const asked: string[] = [];
    vi.doMock("../lib/http", async (original) => ({ ...(await original<typeof import("../lib/http")>()), fetchText: async (url: string) => (asked.push(url), answer(url)) }));
    return { asked, ...(await import("./census")) };
  };
  const down = (url: string) => ({ ok: false, status: null, url, error: "TypeError: fetch failed" });
  const site = { system: "moderngov" as const, url: "https://meetings.example.gov.uk", asked: "2026-12-27" };

  it("asks nothing of one that said no", async () => {
    const { askSettled, asked } = await load(down);
    for (const answer of ["robots", "bot-check", "forbidden"] as const)
      expect(await askSettled({ ...site, answer })).toMatchObject({ platform: "moderngov", base: site.url, feedOk: false, note: `said no (${answer})`, checked: "2026-12-27", via: "manual" });
    expect(asked).toEqual([]);
  });

  it("asks a silent one for its records alone, and says when it answers", async () => {
    const silent = await load(down);
    expect(await silent.askSettled({ ...site, answer: "no-answer" })).toMatchObject({ base: site.url, feedOk: false, note: expect.stringContaining("not answering") });
    expect(silent.asked).toEqual([`${site.url}/mgWebService.asmx/GetCouncillorsByWard`]);
    const back = await load((url) => ({ ok: true, status: 200, url, text: "<councillorsbyward></councillorsbyward>" }));
    expect(await back.askSettled({ ...site, answer: "no-answer" })).toMatchObject({ feedOk: true, note: null });
  });

  it("knows a CMIS site by its list of committees", async () => {
    const list = '<a href="/cmis/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/5/Default.aspx">Cabinet</a>';
    const { askSettled, asked } = await load((url) => ({ ok: true, status: 200, url, text: list }));
    expect(await askSettled({ ...site, system: "cmis", answer: "no-answer", list: "All.aspx" })).toMatchObject({ platform: "cmis", feedOk: true });
    expect(asked).toEqual([`${site.url}/All.aspx`]);
  });

  it("leaves a whole run's refusals alone", async () => {
    const { censusJob, asked } = await load(down);
    const log: string[] = [];
    const run = (council: string) =>
      censusJob.run({ args: { council }, stats: {}, count: () => {}, log: (m: string) => log.push(m), warn: () => {}, getState: async () => ({}), setState: async () => {} } as never);
    // Leeds's meetings site refused us, and Essex's own website did.
    await run("leeds");
    await run("essex");
    expect(asked).toEqual([]);
    expect(log.join()).toContain("1 councils whose own website turned us away");
  });

  it("goes on looking where a council has a system of its own", async () => {
    const { censusJob, asked } = await load(down);
    let kept: Record<string, unknown> = {};
    await censusJob.run({
      args: { council: "suffolk" }, stats: {}, count: () => {}, log: () => {}, warn: () => {}, getState: async () => ({}), setState: async (_: string, v: typeof kept) => void (kept = v),
    } as never);
    expect(asked.length).toBeGreaterThan(0);
    // What stands in records-sites.ts is the page a reader is sent to, and not a site to ask for records.
    expect(asked).not.toContain("https://committeeminutes.suffolk.gov.uk/mgWebService.asmx/GetCouncillorsByWard");
    expect(kept).toMatchObject({ suffolk: { feedOk: false } });
  });
});

describe("homepageFromApi", () => {
  it("reads GOV.UK's local authority data", async () => {
    const { homepageFromApi } = await import("./census");
    expect(homepageFromApi('{"local_authority":{"name":"Kent County Council","homepage_url":"http://www.kent.gov.uk/","tier":"county","slug":"kent"}}')).toBe("http://www.kent.gov.uk");
    expect(homepageFromApi("<html>")).toBeNull();
  });
});
