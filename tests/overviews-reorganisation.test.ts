/** An overview that says what is to become of its council: not shown, written again first, and not written that way again (src/lib/reorg-claims.ts). */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CouncilBrief } from "@/components/council-brief";
import { councilBriefs, committees, searchItems } from "@/db/schema";
import type { CouncilBriefContent } from "@/lib/council-brief";
import { councilBriefsJob } from "../pipeline/jobs/council-briefs";
import type { JobContext } from "../pipeline/lib/job";
import { nights } from "../pipeline/lib/nights.fixture";

const ai = vi.hoisted(() => ({ asked: [] as string[], reply: {} as object }));
const shown = vi.hoisted(() => ({ content: null as unknown }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/briefs", () => ({ councilBrief: async () => ({ month: "2026-12", createdAt: "2026-12-28 16:57:41+00", content: shown.content }) }));
/** Stands in for the AI service: one web page found, then the overview set in `ai.reply`. */
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      create: async () => ({
        usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: "text", citations: [{ type: "web_search_result_location", url: "https://www.example.org/plan", title: "Our plan", cited_text: "The council has five priorities. It will cease in name." }] }],
      }),
      stream: (asked: { messages: { content: string }[] }) => {
        ai.asked.push(asked.messages[0].content);
        return { finalMessage: async () => ({ usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(ai.reply) }] }) };
      },
    };
  },
}));

const LEAD = "Labour is the largest group on the council.";
const CLAIM = "The council will cease in name under local government reorganisation.";
const point = (en: string, ...sources: string[]) => ({ en, cy: en, sources });
const content: CouncilBriefContent = {
  summary: point(`${LEAD} ${CLAIM}`, "w1"),
  priorities: [point("The council has five priorities.", "w1")],
  recent: [],
  watch: [point(CLAIM, "w1")],
  sources: [{ id: "w1", kind: "web", title: "Our plan", url: "https://www.example.org/plan", meetingId: null, date: null }],
  recordsFrom: "2026-09-29",
};

describe("an overview held from before", () => {
  it("is shown without what it says is to become of the council", async () => {
    shown.content = content;
    const words = renderToStaticMarkup((await CouncilBrief({ locale: "en", councilId: "preston" }))!).replace(/<[^>]+>/g, "");
    expect(words).toContain(LEAD);
    expect(words).toContain("The council has five priorities.");
    expect(words).not.toContain("cease in name");
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("the job that writes them", () => {
  const site = nights("overviews_reorg_test");
  const month = new Date().toISOString().slice(0, 7);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  async function run(args: JobContext["args"] = {}) {
    const stats: Record<string, number> = {};
    const said: string[] = [];
    const state = new Map<string, unknown>();
    await councilBriefsJob.run({
      db: site.db(),
      args,
      stats,
      touched: new Set<string>(),
      log: (m: string) => void said.push(m),
      warn: (m: string) => void said.push(m),
      count: (k: string, n = 1) => void (stats[k] = (stats[k] ?? 0) + n),
      getState: async (k: string) => state.get(k) ?? null,
      setState: async (k: string, v: unknown) => void state.set(k, v),
    } as unknown as JobContext);
    return { stats, said };
  }

  beforeEach(async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "made-up");
    ai.asked = [];
    ai.reply = { summary: content.summary, priorities: content.priorities, recent: [point("On this day Cabinet agreed the example scheme.", "r1")], watch: content.watch };
    await site.db().delete(councilBriefs);
    await site.db().delete(searchItems);
    await site.db().delete(committees);
    for (const councilId of ["preston", "gateshead", "cornwall"]) {
      await site.db().insert(committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" });
      await site.db().insert(searchItems).values([1, 2, 3].map((n) => ({ councilId, agendaItemId: n, meetingId: n, committeeId: 1, committeeKind: "cabinet" as const, date: yesterday, title: `Example scheme ${n}`, decidedEn: "Cabinet agreed the example scheme." })));
      await site.db().insert(councilBriefs).values({ councilId, month, content, model: "made-up" });
    }
  });

  it("writes it again the same month, and leaves alone a council that isn't being reorganised", async () => {
    const { stats, said } = await run({ dry: true });
    expect(stats).toMatchObject({ saysItsFuture: 1, seatsChanged: 0, waiting: 1, alreadyWritten: 1 });
    expect(said.filter((m) => m.endsWith("nothing sent")).map((m) => m.split(":")[0])).toEqual(["preston"]);
  });

  it("asks for an overview without it, and takes out what comes back all the same", async () => {
    const { stats } = await run();
    expect(stats).toMatchObject({ written: 1, futureLeftOut: 1 });
    expect(ai.asked[0]).toContain("never say whether, when or into what the council will be replaced");
    const [now] = (await site.db().select().from(councilBriefs)).filter((b) => b.councilId === "preston");
    const stored = now.content as CouncilBriefContent;
    expect(stored.summary?.en).toBe(LEAD);
    expect(stored.recent).toHaveLength(1);
    expect(stored.watch).toEqual([]);
    // So the next night leaves it alone.
    expect((await run()).stats).toMatchObject({ saysItsFuture: 0, waiting: 0 });
  });

  it("writes none for a council that has said no to us, since part of one comes from its website", async () => {
    expect((await run({ council: "cornwall", force: true })).stats).toMatchObject({ waiting: 0 });
    expect(ai.asked).toEqual([]);
  });

  it("asks nothing of the kind for the others", async () => {
    await run({ council: "gateshead", force: true });
    expect(ai.asked[0]).not.toContain("reorganisation may mean");
  });
});
