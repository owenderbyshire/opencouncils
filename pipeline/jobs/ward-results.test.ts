import { describe, expect, it } from "vitest";
import { NEXT_WARDS_CHECKED } from "../../data/curated/next-wards";
import type { JobContext } from "../lib/job";
import { READ_EVERY_DAYS, wardResultsJob } from "./ward-results";

/** Runs the job over what is held. The source has refused us, so a run that would read stops there and asks nobody. */
async function run(summary: object | null) {
  const state = new Map<string, unknown>([
    ["election-day", { councils: { testshire: { id: "local.testshire.2027-05-06" } } }],
    ["ward-by-elections", { readAt: "2026-12-24T18:00:00Z", days: {}, refusedAt: "2026-12-24T18:00:00Z" }],
    ["ward-results", summary],
  ]);
  const said: string[] = [];
  await wardResultsJob.run({
    args: {},
    getState: async (key: string) => state.get(key) ?? null,
    setState: async () => {
      throw new Error("nothing is to be stored");
    },
    log: (m: string) => void said.push(m),
    warn: (m: string) => void said.push(m),
    count: () => {},
  } as unknown as JobContext);
  return said.join(" ");
}
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const reads = /the source refused us/;

describe("when the nightly run reads the results again", () => {
  it("is a week after the last time", async () => {
    expect(await run({ readAt: daysAgo(READ_EVERY_DAYS - 1), nextWards: NEXT_WARDS_CHECKED })).toMatch(/next read after/);
    expect(await run({ readAt: daysAgo(READ_EVERY_DAYS + 1), nextWards: NEXT_WARDS_CHECKED })).toMatch(reads);
  });

  it("is the same day where the list of renamed wards has changed, because we keep no result of a ward under its old name", async () => {
    expect(await run({ readAt: daysAgo(1), nextWards: "2026-01-01" })).toMatch(reads);
    // As stored before the list was there.
    expect(await run({ readAt: daysAgo(1) })).toMatch(reads);
    expect(await run(null)).toMatch(reads);
  });
});
