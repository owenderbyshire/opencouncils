/**
 * How planning appeals went for each English council, for the planning guide. Run by hand when the Planning
 * Inspectorate puts out a new month: change DATABASE and the year it covers. Kept in pipeline_state under
 * `planning-appeals`.
 *
 *   pnpm pipeline planning-appeals [--look]
 */
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes } from "../lib/http";
import type { Job } from "../lib/job";
import { readXlsx } from "../lib/xlsx";
import { appealTable, countAppeals, excelDay, type AppealPair } from "../sources/planning-appeals";

const DATABASE = "https://assets.publishing.service.gov.uk/media/6afc62401ac98ad124e088e3/Casework_Database_-_2611.xlsx";
const FROM = "2025-11-01";
const TO = "2026-10-31";
const PAGE = "https://www.gov.uk/government/statistics/planning-inspectorate-appeals-database";

/**
 * The national parks by the file's own code for each. By name they can't be told apart: "New Forest" there is the park,
 * and the council is "New Forest District Council".
 */
const PARKS: Record<string, string> = {
  E26000001: "dartmoor-national-park",
  E26000002: "exmoor-national-park",
  E26000004: "northumberland-national-park",
  E26000005: "north-york-moors-national-park",
  E26000006: "peak-district-national-park",
  E26000007: "the-broads-authority",
  E26000009: "new-forest-national-park",
  E26000010: "south-downs-national-park",
  E26000011: "lake-district-national-park",
  E26000012: "yorkshire-dales-national-park",
};

const planners = (c: RegisterEntry) => c.nation === "England" && c.kind !== "combined" && c.kind !== "county";
const byName = councilMatcher(REGISTER.filter((c) => c.current && planners(c)));
const byCode = new Map(REGISTER.filter((c) => c.gss && planners(c)).map((c) => [c.gss!, c]));

/**
 * The guide's id for an authority in the file, by its official code, and by its name where the code is blank or unknown.
 * Appeals from before a merger count for the council that took over, as long as there is only one. Null where nobody in
 * the guide fits, or where the code and the name say different councils.
 */
export function appealAuthority({ name, code }: { name: string; code: string }): string | null {
  if (PARKS[code]) return PARKS[code];
  const coded = byCode.get(code);
  const id = !coded ? null : coded.current ? coded.id : coded.replacedBy.length === 1 ? coded.replacedBy[0] : null;
  const named = byName(name)?.id ?? null;
  if (id && named && id !== named) return null;
  if (id ?? named) return id ?? named;
  return /development corporation$/i.test(name) ? name.toLowerCase().replace("middlesborough", "middlesbrough").replace(/[^a-z]+/g, "-") : null;
}

export type PlanningAppeals = { readAt: string; from: string; to: string; page: string; england: { homes: AppealPair; others: AppealPair }; councils: Record<string, { homes: AppealPair; others: AppealPair }> };

export const planningAppealsJob: Job = {
  name: "planning-appeals",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'planning-appeals'", expr: "value::text" }] }],
  description: "Planning appeals allowed and dismissed by council in England, from the Planning Inspectorate",
  async run(ctx) {
    const file = await fetchBytes(DATABASE);
    if (!file.ok) throw new Error(file.error);
    const sheets = readXlsx(file.bytes);
    if (ctx.args.look === true) {
      // The file's own words for each kind and outcome in the year, as counts.
      const { head, rows } = appealTable(sheets);
      const day = head.indexOf("Decision Date");
      const year = rows.filter((r) => (excelDay(r[day] ?? "") ?? "") >= FROM);
      ctx.log(`LOOK ${rows.length} rows, ${year.length} since ${FROM}, newest ${year.map((r) => excelDay(r[day])!).sort().at(-1)}; columns ${head.join(" | ")}`);
      for (const pair of [["Type of Casework", "Decision"], ["Type of Casework", "Type - Detail"], ["Appeal Type Reason"], ["Link Status"]]) {
        const n = new Map<string, number>();
        for (const r of year) n.set(pair.map((p) => r[head.indexOf(p)] ?? "").join(" / "), (n.get(pair.map((p) => r[head.indexOf(p)] ?? "").join(" / ")) ?? 0) + 1);
        for (const [k, v] of [...n].sort((a, b) => b[1] - a[1]).slice(0, 30)) ctx.log(`LOOK ${v} ${k}`);
      }
      return;
    }
    const counted = countAppeals(sheets, FROM, TO);
    const next: PlanningAppeals = { readAt: new Date().toISOString(), from: FROM, to: TO, page: PAGE, england: { homes: [0, 0], others: [0, 0] }, councils: {} };
    const add = (to: AppealPair, n: AppealPair) => {
      to[0] += n[0];
      to[1] += n[1];
    };
    for (const a of counted) {
      add(next.england.homes, a.homes);
      add(next.england.others, a.others);
      const id = appealAuthority(a);
      if (!id) {
        ctx.log(`nobody in the guide for "${a.name}" (${a.code}): ${a.homes.join("/")} home, ${a.others.join("/")} other`);
        continue;
      }
      const mine = (next.councils[id] ??= { homes: [0, 0], others: [0, 0] });
      add(mine.homes, a.homes);
      add(mine.others, a.others);
    }
    const total = next.england.homes[0] + next.england.homes[1] + next.england.others[0] + next.england.others[1];
    if (Object.keys(next.councils).length < 250 || total < 5000) throw new Error(`only ${total} appeals in ${Object.keys(next.councils).length} councils: the file may have changed, so what was held stays`);
    ctx.log(`APPEALS ${JSON.stringify(next.england)} in ${Object.keys(next.councils).length} councils`);
    if (ctx.args.print === true) ctx.log(`HOLD ${JSON.stringify(next)}`);
    await ctx.setState("planning-appeals", next);
  },
};
