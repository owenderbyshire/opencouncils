/**
 * Census figures from the census's bulk files (pipeline/sources/census-areas.ts, and scotland-census.ts for Scotland), kept
 * as the `pipeline_state` entry "census-areas", by official (GSS) code:
 *
 * - wards of England and Wales drawn since the census's own ward tables, added up from its smallest areas. They stay
 *   apart from "ward-profiles", which codesByName reads as the census's own list of wards, where a second ward of the same
 *   name would hide the first;
 * - wards that an order makes by joining whole wards (data/curated/next-wards.ts), which have no code until the new map
 *   starts. They are kept by "<council>/<ward>";
 * - councils as they are now, and England, Wales and Scotland as a whole.
 *
 * The same sums are first done for every ward the census has figures for. Nothing is stored unless they agree.
 *
 * Run by hand after ward-profiles, and again when the statistics office's next list of wards is out (AREA_LIST) or an order
 * joins more wards:
 *
 *   pnpm pipeline census-areas [--dry]   (--dry reads and checks, and stores nothing)
 */
import { REGISTER } from "../../data/curated/councils";
import { joinedWards } from "../../src/lib/next-wards";
import { fetchBytes, fetchText } from "../lib/http";
import type { Job, JobContext } from "../lib/job";
import { addAreas, AREA_LIST, areaListUrl, AREA_MEASURES, AREA_TABLES, AREAS, areaTableUrl, columnsOf, gapsFrom, NATION_CODES, readAreaPage, sharesOf, tableCsv, tablesOf, together, putOwnCounts, wardsByCouncil, type AreaList, type Gap, type PlaceCounts } from "../sources/census-areas";
import { SCOTLAND_INDEX_URL, SCOTLAND_TABLES_URL, scottishCouncils } from "../sources/scotland-census";
import type { WardProfile, WardProfilesState } from "./ward-profiles";

/** 99 wards in 100 must come within this many percentage points of the census's own figure, on every measure. */
const WITHIN = 1;
/** Fewer wards than this on both lists is no check. Welsh speakers are counted in Wales alone. */
const enough = (measure: string) => (measure === "speaksWelsh" ? 250 : 2_500);

export interface CensusAreasState {
  readAt: string;
  /** The list that says which ward and council each output area is in, and the day they were in force. */
  list: { title: string; day: string };
  /** Measure key → the census tables it comes from in England and Wales. */
  tables: Record<string, string>;
  /** How the same sums compare with the census's own ward figures. */
  checked: Gap[];
  /** By official code. Wards still to come that join whole wards are by "<council>/<ward>". */
  wards: Record<string, WardProfile>;
  /** The wards each council uses now: council → ward → name. A map that starts later has no official codes until it does. */
  wardsNow: Record<string, Record<string, string>>;
  councils: Record<string, WardProfile>;
  nations: Record<string, WardProfile>;
}

/**
 * Scotland's councils and Scotland as a whole, or what we hold of them when their files can't be read: on 29 December
 * 2026 the robots file of National Records of Scotland closed the list of which council each area is in. It is asked
 * first, so that nothing is fetched for nothing.
 */
export async function scotlandFigures(ctx: Pick<JobContext, "warn">, held: CensusAreasState | null): Promise<{ councils: Record<string, WardProfile>; nation: WardProfile | null }> {
  const index = await fetchBytes(SCOTLAND_INDEX_URL);
  const tables = index.ok ? await fetchBytes(SCOTLAND_TABLES_URL) : null;
  if (index.ok && tables?.ok) {
    const { councils, nation } = scottishCouncils(tables.bytes, index.bytes);
    if (Object.keys(councils).length !== 32) throw new Error(`${Object.keys(councils).length} Scottish councils came back, not 32; nothing changed`);
    return { councils, nation: { name: "Scotland", figures: nation } };
  }
  const councils = Object.fromEntries(Object.entries(held?.councils ?? {}).filter(([code]) => code.startsWith("S")));
  ctx.warn(`Scotland's census could not be read (${!index.ok ? index.error : tables && !tables.ok ? tables.error : ""}); keeping the ${Object.keys(councils).length} councils held`);
  return { councils, nation: held?.nations[NATION_CODES.S] ?? null };
}

export const censusAreasJob: Job = {
  name: "census-areas",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'census-areas'", expr: "value->>'readAt'" }] }],
  description: "Census figures for wards drawn since the census, for each council and for each nation",
  async run(ctx) {
    const census = (await ctx.getState<WardProfilesState>("ward-profiles"))?.wards ?? {};
    const list: AreaList = { placesOf: new Map(), names: new Map() };
    for (let offset = 0, more = true; more; ) {
      const r = await fetchText(areaListUrl(offset), { accept: "application/json" });
      if (!r.ok) return ctx.warn(`the list of output areas could not be read (${r.error}); keeping what was held`);
      const page = readAreaPage(JSON.parse(r.text), list);
      offset += page.rows;
      more = page.more && page.rows > 0;
    }
    if (list.placesOf.size !== AREAS) throw new Error(`${list.placesOf.size} output areas came back, not ${AREAS}; nothing changed`);

    const counts: PlaceCounts = new Map();
    for (const t of AREA_TABLES) {
      const zip = await fetchBytes(areaTableUrl(t.file));
      if (!zip.ok) return ctx.warn(`${t.name} could not be read (${zip.error}); keeping what was held`);
      const areas = t.only ? new Map([...list.placesOf].filter(([area]) => area.startsWith(t.only!))) : list.placesOf;
      const columns = columnsOf(t.begins);
      addAreas(tableCsv(zip.bytes, "oa"), areas, columns, counts);
      for (const level of ["ltla", "ctry"] as const) putOwnCounts(tableCsv(zip.bytes, level), columns, counts);
      ctx.log(`${t.name}: ${areas.size} output areas added up`);
    }
    const shares = Object.fromEntries([...counts].map(([code, c]) => [code, sharesOf(c)]));

    const checked = gapsFrom(census, shares);
    for (const g of checked) ctx.log(`${g.key}: ${g.wards} wards compared with the census's own figures, middle difference ${g.middle}, 99 in 100 within ${g.most}, largest ${g.largest}`);
    const off = checked.filter((g) => g.wards < enough(g.key) || !(g.most <= WITHIN));
    if (off.length) throw new Error(`the sums do not agree with the census's own figures (${off.map((g) => g.key).join(", ")}); nothing changed`);

    const scotland = await scotlandFigures(ctx, await ctx.getState<CensusAreasState>("census-areas"));

    const some = (keep: (code: string) => boolean) => Object.fromEntries(Object.entries(shares).filter(([code]) => keep(code)).map(([code, figures]) => [code, { name: list.names.get(code) ?? code, figures }]));
    const wardsNow = wardsByCouncil(list);
    const gss = new Map(REGISTER.map((c) => [c.id, c.gss]));
    const joined = Object.fromEntries(
      joinedWards((council) => wardsNow[gss.get(council) ?? ""] ?? {}).map(({ ward, codes }) => [ward, { name: codes.map((c) => list.names.get(c)).join(" and "), figures: sharesOf(together(codes.map((c) => counts.get(c)!))) }]),
    );
    const state: CensusAreasState = {
      readAt: new Date().toISOString(),
      list: { title: AREA_LIST.title, day: AREA_LIST.day },
      tables: Object.fromEntries(AREA_MEASURES.map((m) => [m.key, tablesOf(m)])),
      checked,
      wards: { ...some((code) => /^[EW]05/.test(code) && !census[code]), ...joined },
      wardsNow,
      councils: { ...some((code) => /^[EW]0[6-9]/.test(code)), ...scotland.councils },
      nations: {
        [NATION_CODES.E]: { name: "England", figures: shares[NATION_CODES.E] },
        [NATION_CODES.W]: { name: "Wales", figures: shares[NATION_CODES.W] },
        ...(scotland.nation ? { [NATION_CODES.S]: scotland.nation } : {}),
      },
    };
    for (const n of Object.values(state.nations)) ctx.log(`${n.name}: ${JSON.stringify(n.figures)}`);
    ctx.count("wards drawn since the census", Object.keys(state.wards).length);
    ctx.count("of them still to come, made by joining whole wards", Object.keys(joined).length);
    ctx.count("councils", Object.keys(state.councils).length);
    if (ctx.args.dry === true) return ctx.log("dry run: nothing stored");
    await ctx.setState("census-areas", state);
  },
};
