/**
 * Census figures for the wards of England and Wales drawn since the census's own ward tables, added up from its
 * smallest areas (pipeline/sources/census-areas.ts). Kept as the `pipeline_state` entry "ward-profiles-newer", by GSS
 * code. They stay apart from "ward-profiles", which codesByName reads as the census's own list of wards, where a second
 * ward of the same name would hide the first.
 *
 * The same sums are first done for every ward the census has figures for. Nothing is stored unless they agree.
 *
 * Run by hand after ward-profiles, and again when the statistics office's next list of wards is out (AREA_LIST):
 *
 *   pnpm pipeline ward-profiles-newer [--dry]   (--dry reads and checks, and stores nothing)
 */
import { fetchBytes, fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { addAreas, areaCsv, AREA_LIST, areaListUrl, AREA_MEASURES, AREA_TABLES, AREAS, areaTableUrl, columnsOf, gapsFrom, readAreaPage, sharesOf, tablesOf, type AreaList, type Gap, type WardCounts } from "../sources/census-areas";
import type { WardProfile, WardProfilesState } from "./ward-profiles";

/** 99 wards in 100 must come within this many percentage points of the census's own figure, on every measure. */
const WITHIN = 1;
/** Fewer wards than this on both lists is no check. */
const ENOUGH = 2_500;

export interface NewerWardsState {
  readAt: string;
  census: "2021-03-21";
  /** The list that says which ward each output area is in, and the day its wards were in force. */
  list: { title: string; day: string };
  /** Measure key → the census tables it comes from. */
  tables: Record<string, string>;
  /** How the same sums compare with the census's own ward figures. */
  checked: Gap[];
  wards: Record<string, WardProfile>;
}

export const wardProfilesNewerJob: Job = {
  name: "ward-profiles-newer",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-profiles-newer'", expr: "value->>'readAt'" }] }],
  description: "Census figures for wards in England and Wales drawn since the census's own, added up from its smallest areas",
  async run(ctx) {
    const census = (await ctx.getState<WardProfilesState>("ward-profiles"))?.wards ?? {};
    const list: AreaList = { wardOf: new Map(), names: new Map() };
    for (let offset = 0, more = true; more; ) {
      const r = await fetchText(areaListUrl(offset), { accept: "application/json" });
      if (!r.ok) return ctx.warn(`the list of output areas could not be read (${r.error}); keeping what was held`);
      const page = readAreaPage(JSON.parse(r.text), list);
      offset += page.rows;
      more = page.more && page.rows > 0;
    }
    if (list.wardOf.size !== AREAS) throw new Error(`${list.wardOf.size} output areas came back, not ${AREAS}; nothing changed`);

    const counts: WardCounts = new Map();
    for (const t of AREA_TABLES) {
      const zip = await fetchBytes(areaTableUrl(t.file));
      if (!zip.ok) return ctx.warn(`${t.name} could not be read (${zip.error}); keeping what was held`);
      addAreas(areaCsv(zip.bytes), list.wardOf, columnsOf(t.begins), counts);
      ctx.log(`${t.name}: ${AREAS} output areas added up`);
    }
    const shares = Object.fromEntries([...counts].map(([ward, c]) => [ward, sharesOf(c)]));

    const checked = gapsFrom(census, shares);
    for (const g of checked) ctx.log(`${g.key}: ${g.wards} wards compared with the census's own figures, middle difference ${g.middle}, 99 in 100 within ${g.most}, largest ${g.largest}`);
    const off = checked.filter((g) => g.wards < ENOUGH || !(g.most <= WITHIN));
    if (off.length) throw new Error(`the sums do not agree with the census's own figures (${off.map((g) => g.key).join(", ")}); nothing changed`);

    const wards = Object.fromEntries(Object.entries(shares).filter(([ward]) => !census[ward]).map(([ward, figures]) => [ward, { name: list.names.get(ward) ?? ward, figures }]));
    ctx.count(ctx.args.dry === true ? "newer wards read, nothing stored" : "newer wards", Object.keys(wards).length);
    if (ctx.args.dry === true) return;
    await ctx.setState("ward-profiles-newer", {
      readAt: new Date().toISOString(),
      census: "2021-03-21",
      list: { title: AREA_LIST.title, day: AREA_LIST.day },
      tables: Object.fromEntries(AREA_MEASURES.map((m) => [m.key, tablesOf(m)])),
      checked,
      wards,
    } satisfies NewerWardsState);
  },
};
