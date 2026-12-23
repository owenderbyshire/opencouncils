/**
 * Census figures for every ward in England and Wales (2021, pipeline/sources/
 * nomis-census.ts) and Scotland (2022, scotland-census.ts), kept as one `pipeline_state` entry, "ward-profiles", by
 * the ward's 2022 GSS code. Ward results carry each ward's GSS code on next
 * election day's boundaries; a ward redrawn since 2022 has a new code and no
 * census figures, which is shown as a gap.
 *
 * The census does not change, so this is run by hand:
 *
 *   pnpm pipeline ward-profiles [--dry]   (--dry reads and counts, and stores nothing)
 */
import { fetchBytes } from "../lib/http";
import type { Job } from "../lib/job";
import { CENSUS_MEASURES, readTable, share } from "../sources/nomis-census";
import { SCOTLAND_CENSUS_DAY, SCOTLAND_INDEX_URL, SCOTLAND_TABLES_URL, SCOTTISH_MEASURES, scottishWards } from "../sources/scotland-census";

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
  /** Scotland's census was a year later and has its own tables. Absent before 23 December 2026. */
  scotland?: { census: typeof SCOTLAND_CENSUS_DAY; tables: Record<string, string> };
  wards: Record<string, WardProfile>;
}

export const wardProfilesJob: Job = {
  name: "ward-profiles",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-profiles'", expr: "value->>'readAt'" }] }],
  description: "Census figures for every ward in England, Wales and Scotland, from Nomis and Scotland's Census",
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
    const [tablesZip, indexZip] = [await fetchBytes(SCOTLAND_TABLES_URL), await fetchBytes(SCOTLAND_INDEX_URL)];
    if (!tablesZip.ok || !indexZip.ok) {
      ctx.warn(`Scotland's census could not be read (${!tablesZip.ok ? tablesZip.error : !indexZip.ok ? indexZip.error : ""}); keeping what was held`);
      return;
    }
    const scottish = scottishWards(tablesZip.bytes, indexZip.bytes);
    const scottishCount = Object.keys(scottish).length;
    if (scottishCount < 350) throw new Error(`only ${scottishCount} Scottish wards came back; nothing changed`);
    ctx.count("Scottish wards", scottishCount);
    Object.assign(wards, scottish);
    const n = Object.keys(wards).length;
    const before = await ctx.getState<WardProfilesState>("ward-profiles");
    if (n < 7000 || (before && n < Object.keys(before.wards).length * 0.9)) throw new Error(`only ${n} wards came back; nothing changed`);
    if (ctx.args.dry === true) {
      for (const code of ["S13002835", "S13002836"]) ctx.log(`${code} ${JSON.stringify(scottish[code] ?? null)}`);
      ctx.count("wards read, nothing stored", n);
      return;
    }
    await ctx.setState("ward-profiles", { readAt: new Date().toISOString(), census: "2021-03-21", tables, scotland: { census: SCOTLAND_CENSUS_DAY, tables: Object.fromEntries(SCOTTISH_MEASURES.map((m) => [m.key, m.table])) }, wards } satisfies WardProfilesState);
    ctx.count("wards", n);
  },
};
