/**
 * Census 2021 figures for every ward in England and Wales (pipeline/sources/
 * nomis-census.ts), kept as one `pipeline_state` entry, "ward-profiles", by
 * the ward's 2022 GSS code. Ward results carry each ward's GSS code on next
 * election day's boundaries; a ward redrawn since 2022 has a new code and no
 * census figures, which is shown as a gap.
 *
 * The census does not change, so this is run by hand:
 *
 *   pnpm pipeline ward-profiles
 */
import type { Job } from "../lib/job";
import { CENSUS_MEASURES, readTable, share } from "../sources/nomis-census";

export interface WardProfile {
  name: string;
  /** Per cent, by measure key; a figure Nomis does not give stays out. */
  figures: Record<string, number>;
}

export interface WardProfilesState {
  readAt: string;
  census: "2021-03-21";
  /** Measure key → the census table it comes from. */
  tables: Record<string, string>;
  wards: Record<string, WardProfile>;
}

export const wardProfilesJob: Job = {
  name: "ward-profiles",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-profiles'", expr: "value->>'readAt'" }] }],
  description: "Census 2021 figures for every ward in England and Wales, from Nomis",
  async run(ctx) {
    const wards: Record<string, WardProfile> = {};
    const tables: Record<string, string> = {};
    const byTable = new Map<string, typeof CENSUS_MEASURES[number][]>();
    for (const m of CENSUS_MEASURES) byTable.set(m.dataset, [...(byTable.get(m.dataset) ?? []), m]);
    for (const [dataset, measures] of byTable) {
      const dim = measures[0].dim;
      const r = await readTable(dataset, dim, [...new Set(measures.flatMap((m) => m.codes))]);
      if (!r.ok) {
        ctx.warn(`${dataset} could not be read (${r.error}); keeping what was held`);
        return;
      }
      for (const [code, counts] of r.counts) {
        const w = (wards[code] ??= { name: r.names.get(code) ?? code, figures: {} });
        for (const m of measures) {
          if (m.walesOnly && !code.startsWith("W")) continue;
          const v = share(counts, m);
          if (v !== null) w.figures[m.key] = v;
        }
      }
      for (const m of measures) tables[m.key] = m.table;
      ctx.count(`${dataset} wards`, r.counts.size);
    }
    const n = Object.keys(wards).length;
    const before = await ctx.getState<WardProfilesState>("ward-profiles");
    if (n < 7000 || (before && n < Object.keys(before.wards).length * 0.9)) throw new Error(`only ${n} wards came back; nothing changed`);
    await ctx.setState("ward-profiles", { readAt: new Date().toISOString(), census: "2021-03-21", tables, wards } satisfies WardProfilesState);
    ctx.count("wards", n);
  },
};
