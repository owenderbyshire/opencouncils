/** What a reader sees of a council that has said no to us: its records as last read, with the day, and nothing said to be on its way. Made-up meetings and people. */
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { committees, councillors, meetings } from "@/db/schema";
import { formatDate, ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

const { NoLongerRead } = await import("@/components/no-longer-read");
const { mainMeetingsAhead, weekAheadAcross, weekDayCounts } = await import("@/data/search");
const { councilConfig } = await import("@/lib/councils");
const { GET } = await import("@/app/feeds/[file]/route");

describe.skipIf(!process.env.TEST_DATABASE_URL)("a council that has said no to us", () => {
  const held = nights("no_longer_read_test");
  const today = ukToday();
  const councils = ["cornwall", "oldham"];
  const line = async (id: string) => renderToStaticMarkup(await NoLongerRead({ locale: "en", council: councilConfig(id)! }));
  const calendar = async (id: string) => (await (await GET(new NextRequest(`https://example.org/feeds/${id}.ics`), { params: Promise.resolve({ file: `${id}.ics` }) })).text()).replace(/\r\n /g, "");

  beforeEach(async () => {
    site.db = held.db();
    await held.clear();
    await held.db().delete(councillors);
    for (const councilId of councils) {
      await held.db().insert(councillors).values({ councilId, id: 1, name: "Alex Example" });
      await held.db().insert(committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" });
      await held.db().insert(meetings).values({ councilId, id: 1, committeeId: 1, date: addDays(today, 2), startTime: "10:00", status: "Confirmed" });
    }
  });

  it("has a line on its pages with the day it was last read and where to find anything newer", async () => {
    const html = await line("cornwall");
    expect(html).toContain(`as we last read them, on ${formatDate("en", today)}`);
    expect(html).toContain('href="https://democracy.cornwall.gov.uk"');
    expect(await line("oldham")).toBe("");
  });

  it("keeps the dates it gave us on its own pages, and out of every list with other councils'", async () => {
    const only = [{ councilId: "oldham" }];
    expect(await weekAheadAcross()).toMatchObject(only);
    expect((await weekDayCounts()).reduce((n, d) => n + d.n, 0)).toBe(1);
    expect((await mainMeetingsAhead(28, { page: 1 })).rows).toMatchObject(only);
    expect((await mainMeetingsAhead(28, { council: "cornwall", page: 1 })).total).toBe(1);
  });

  it("says on each date in its calendar when we last read it", async () => {
    const said = `As we last read the council's own calendar\\, on ${formatDate("en", today)}.`;
    expect(await calendar("cornwall")).toContain(said);
    expect(await calendar("oldham")).not.toContain("last read");
  });
});
