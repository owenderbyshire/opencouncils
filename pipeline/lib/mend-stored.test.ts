import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "../../src/db/schema";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import type { Job } from "./job";
import { beforeMendingKey, mendStored } from "./mend-stored";
import { nights } from "./nights.fixture";

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. A made-up meeting at each council.
describe.skipIf(!process.env.TEST_DATABASE_URL)("mendStored", () => {
  const { db, clear, state, changedBy } = nights("mend_stored_test");
  const councils = [
    { id: "oldham", nation: "England" },
    { id: "powys", nation: "Wales" },
  ];
  const mend = (dry = false): Job => ({ name: "mend", description: "", run: (ctx) => mendStored(ctx, councils, dry) });
  const written = (why: string, whyCy = why): MeetingSummaryContent => ({
    mode: "minutes",
    overviewEn: "Cabinet agreed to mend Mill Bridge.",
    overviewCy: "Cabinet agreed to mend Mill Bridge.",
    items: [{ agendaItemId: 1, headlineEn: "Mill Bridge", headlineCy: "Mill Bridge", decidedEn: "The repairs were approved.", decidedCy: "The repairs were approved.", whyEn: why, whyCy, sources: [] }],
  });
  const hold = async (councilId: string, content: MeetingSummaryContent, minutes: string) => {
    await db().insert(schema.committees).values({ councilId, id: 1, nameEn: "Cabinet" });
    await db().insert(schema.meetings).values({ councilId, id: 1, committeeId: 1, date: "2026-11-10", detailFetchedAt: new Date("2026-11-20T06:00:00Z") });
    await db().insert(schema.agendaItems).values({ councilId, id: 1, meetingId: 1, seq: 1, title: "Mill Bridge", minutes });
    await db().insert(schema.summaries).values({ councilId, meetingId: 1, promptVersion: "test", inputHash: "", model: "", content });
  };
  const why = async (councilId: string) => {
    const [held] = await db().select().from(schema.summaries).where(eq(schema.summaries.councilId, councilId));
    const [line] = (held.content as MeetingSummaryContent).items;
    return [line.whyEn, line.whyCy];
  };

  beforeEach(async () => {
    await clear();
    await db().delete(schema.summaries);
    await db().delete(schema.declarations);
    await hold("oldham", written("She said the bridge was unsafe."), "Councillor Alex Example presented the report. RESOLVED that the repairs be approved.");
    await hold("powys", written("He said the bridge was unsafe.", "Dywedodd fod y bont yn beryglus."), "The Leader presented his report. RESOLVED that the repairs be approved.");
    await db().insert(schema.declarations).values({ councilId: "oldham", meetingId: 1, nameAsRecorded: "Alex Example", kind: "personal", natureEn: "She has a house on Mill Road.", natureCy: "She has a house on Mill Road.", source: "minutes-ai" });
  });

  it("takes a guess out of the summaries and declarations held, and keeps what they said", async () => {
    // The council's record hasn't changed, so no email treats the meeting as news.
    expect(await changedBy(mend())).toEqual([]);
    expect(await why("oldham")).toEqual(["They said the bridge was unsafe.", "They said the bridge was unsafe."]);
    expect(await why("powys")).toEqual(["He said the bridge was unsafe.", "Dywedodd fod y bont yn beryglus."]);
    const [declared] = await db().select().from(schema.declarations);
    expect([declared.natureEn, declared.natureCy]).toEqual(["They have a house on Mill Road.", "They have a house on Mill Road."]);
    const [kept] = await db().select().from(schema.pipelineState).where(eq(schema.pipelineState.key, beforeMendingKey("oldham")));
    expect(kept.value).toMatchObject([{ meeting: 1, was: { items: [{ whyEn: "She said the bridge was unsafe." }] } }, { meeting: 1, declaration: "She has a house on Mill Road." }]);
  });

  it("looks again only at meetings read since", async () => {
    await changedBy(mend());
    const done = state.get("summaries:mended");
    await db().update(schema.summaries).set({ content: written("She said the bridge was unsafe.") }).where(eq(schema.summaries.councilId, "oldham"));
    await changedBy(mend());
    expect(await why("oldham")).toEqual(["She said the bridge was unsafe.", "She said the bridge was unsafe."]);
    expect(done).toMatchObject({ oldham: { rules: expect.any(Number) }, powys: { rules: expect.any(Number) } });
  });

  it("only counts when asked to look", async () => {
    await changedBy(mend(true));
    expect(await why("oldham")).toEqual(["She said the bridge was unsafe.", "She said the bridge was unsafe."]);
    expect(state.size).toBe(0);
  });
});
