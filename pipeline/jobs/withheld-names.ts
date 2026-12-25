/**
 * Takes the names withheld on request (RESULTS_HELD_BACK, src/lib/held-back.ts) out of the results already stored, and
 * Democracy Club's id for each of those people. `ward-results` and `ward-by-elections` leave them out of what they read,
 * but the first reads once a week, and neither reads again after a refusal. This asks no other site for anything.
 *
 * The website withholds the names whatever is stored here. Run logs are public, so this one never says what it found: an
 * entry that matches nobody takes the ward's results down on the website, which is where to look.
 *
 *   pnpm pipeline withheld-names
 */
import { namesTakenOut, readHeldBack } from "../../src/lib/held-back";
import type { Job } from "../lib/job";
import type { WardByElectionsState, WardResult } from "../sources/dc-results";
import type { CouncilWardResults } from "./ward-results";

export const withheldNamesJob: Job = {
  name: "withheld-names",
  description: "Takes names withheld on request out of the results held",
  async run(ctx) {
    const list = readHeldBack(process.env.RESULTS_HELD_BACK).filter((e) => e.name);
    if (!list.length) return;
    /** The results without the names, or null where none of them was there. */
    const without = <W extends WardResult>(held: W[], council: (w: W) => string): W[] | null => {
      const now = held.map((w) => namesTakenOut(w, council(w), list));
      return now.some((w, i) => w !== held[i]) ? now : null;
    };
    for (const council of new Set(list.map((e) => e.council))) {
      const key = `ward-results:${council}`;
      const held = await ctx.getState<CouncilWardResults>(key);
      const wards = held && without(held.wards, () => council);
      if (wards) await ctx.setState(key, { ...held, wards });
    }
    const held = await ctx.getState<WardByElectionsState>("ward-by-elections");
    const changed = Object.entries(held?.days ?? {}).flatMap(([date, day]) => {
      const results = without(day.results, (w) => w.council);
      return results ? [[date, { ...day, results }] as const] : [];
    });
    if (held && changed.length) await ctx.setState("ward-by-elections", { ...held, days: { ...held.days, ...Object.fromEntries(changed) } });
  },
};
